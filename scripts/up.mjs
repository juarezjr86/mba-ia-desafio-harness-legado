import { spawn, spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import path from 'node:path'

const root = fs.realpathSync(process.cwd())
const isWin = process.platform === 'win32'
const npmCmd = isWin ? 'npm.cmd' : 'npm'
const npxCmd = isWin ? 'npx.cmd' : 'npx'

const balcaoDir = path.join(root, '.balcao')
const logsDir = path.join(balcaoDir, 'logs')
const uploadsDir = path.join(balcaoDir, 'uploads')
const runtimeFile = path.join(balcaoDir, 'runtime.json')

fs.mkdirSync(logsDir, { recursive: true })
fs.mkdirSync(uploadsDir, { recursive: true })

const copyId = crypto.createHash('sha256').update(root).digest('hex').slice(0, 8)
const pgContainer = `balcao-pg-${copyId}`
const pgVolume = `balcao_pgdata_${copyId}`

function runSync(cmd, args, cwd = root, env = process.env) {
  const res = spawnSync(cmd, args, { cwd, env, stdio: 'inherit', shell: isWin })
  if (res.status !== 0) {
    throw new Error(`Comando falhou (${res.status}): ${cmd} ${args.join(' ')}`)
  }
}

function isPortFree(port) {
  return new Promise((resolve) => {
    const server = net.createServer()
    server.once('error', () => resolve(false))
    server.once('listening', () => {
      server.close(() => resolve(true))
    })
    server.listen(port)
  })
}

async function findFreePort(startPort, exclude = new Set()) {
  let port = startPort
  while (exclude.has(port) || !(await isPortFree(port))) {
    port++
  }
  return port
}

function isPidAlive(pid) {
  if (!pid || typeof pid !== 'number') return false
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

function spawnBg(cmd, args, cwd, logName, extraEnv = {}) {
  const logPath = path.join(logsDir, `${logName}.log`)
  const out = fs.openSync(logPath, 'a')
  const child = spawn(cmd, args, {
    cwd,
    env: { ...process.env, ...extraEnv },
    detached: !isWin,
    stdio: ['ignore', out, out],
    shell: isWin,
  })
  child.unref()
  return child.pid
}

function waitForHttp(url, timeoutMs = 30000) {
  const start = Date.now()
  return new Promise((resolve, reject) => {
    const check = () => {
      const req = http.get(url, (res) => {
        res.resume()
        if (res.statusCode && res.statusCode < 500) {
          resolve()
        } else if (Date.now() - start > timeoutMs) {
          reject(new Error(`Timeout aguardando ${url} (status ${res.statusCode})`))
        } else {
          setTimeout(check, 500)
        }
      })
      req.on('error', () => {
        if (Date.now() - start > timeoutMs) {
          reject(new Error(`Timeout aguardando ${url}`))
        } else {
          setTimeout(check, 500)
        }
      })
    }
    check()
  })
}

function ensureGitHook() {
  spawnSync('git', ['config', 'core.hooksPath', '.githooks'], { cwd: root, stdio: 'ignore' })
  const hookPath = path.join(root, '.githooks', 'pre-commit')
  if (!isWin && fs.existsSync(hookPath) && (fs.statSync(hookPath).mode & 0o111) === 0) {
    fs.chmodSync(hookPath, 0o755)
  }
}

function hasBin(pkgDir, binName) {
  const binPath = path.join(pkgDir, 'node_modules', '.bin', isWin ? `${binName}.cmd` : binName)
  return fs.existsSync(binPath)
}

function ensureDeps() {
  if (!hasBin(root, 'eslint') || !hasBin(root, 'knip')) {
    console.log('Instalando dependências da raiz...')
    runSync(npmCmd, ['ci'])
  }
  if (!hasBin(path.join(root, 'api'), 'tsx')) {
    console.log('Instalando dependências de api/...')
    runSync(npmCmd, ['ci', '--prefix', 'api'])
  }
  if (!hasBin(path.join(root, 'web'), 'vite')) {
    console.log('Instalando dependências de web/...')
    runSync(npmCmd, ['ci', '--prefix', 'web'])
  }
}

function ensurePostgres(pgPort) {
  const inspect = spawnSync('docker', ['inspect', '-f', '{{.State.Running}}', pgContainer], {
    encoding: 'utf8',
  })
  if (inspect.status === 0) {
    if (inspect.stdout.trim() !== 'true') {
      runSync('docker', ['start', pgContainer])
    }
  } else {
    runSync('docker', [
      'run',
      '-d',
      '--name',
      pgContainer,
      '-e',
      'POSTGRES_USER=balcao',
      '-e',
      'POSTGRES_PASSWORD=balcao',
      '-e',
      'POSTGRES_DB=balcao',
      '-p',
      `${pgPort}:5432`,
      '-v',
      `${pgVolume}:/var/lib/postgresql/data`,
      'postgres:16-alpine',
    ])
  }

  for (let i = 0; i < 30; i++) {
    const ready = spawnSync('docker', ['exec', pgContainer, 'pg_isready', '-U', 'balcao', '-d', 'balcao'], {
      stdio: 'ignore',
    })
    if (ready.status === 0) return
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000)
  }
  throw new Error(`Postgres (${pgContainer}) não ficou pronto a tempo.`)
}

function getDockerUsedPorts() {
  const used = new Set()
  const res = spawnSync('docker', ['ps', '--format', '{{.Ports}}'], { encoding: 'utf8' })
  if (res.status === 0 && res.stdout) {
    for (const m of res.stdout.matchAll(/:(\d+)->/g)) {
      used.add(Number(m[1]))
    }
  }
  return used
}

async function main() {
  ensureGitHook()
  ensureDeps()

  const existing = fs.existsSync(runtimeFile)
    ? JSON.parse(fs.readFileSync(runtimeFile, 'utf8'))
    : null

  const usedPorts = getDockerUsedPorts()
  const pgPort = existing?.pgPort || (await findFreePort(5433, usedPorts))
  usedPorts.add(pgPort)
  const apiPort = existing?.apiPort || (await findFreePort(4000, usedPorts))
  usedPorts.add(apiPort)
  const webPort = existing?.webPort || (await findFreePort(5173, usedPorts))

  ensurePostgres(pgPort)

  const databaseUrl = `postgresql://balcao:balcao@localhost:${pgPort}/balcao`
  const apiUrl = `http://localhost:${apiPort}`
  const webUrl = `http://localhost:${webPort}`

  fs.writeFileSync(
    path.join(root, 'api', '.env'),
    [
      `DATABASE_URL=${databaseUrl}`,
      `NODE_ENV=development`,
      `PORT=${apiPort}`,
      `CORS_ORIGIN=${webUrl}`,
      `JWT_SECRET=balcao-dev-secret-${copyId}`,
      `UPLOAD_DIR=${uploadsDir.replace(/\\/g, '/')}`,
      `AI_MODE=fake`,
      `TRIAGE_INTERVAL_MS=1000`,
    ].join('\n') + '\n',
  )

  fs.writeFileSync(
    path.join(root, 'web', '.env.local'),
    [`VITE_API_URL=${apiUrl}`, `VITE_PORT=${webPort}`].join('\n') + '\n',
  )

  const apiDir = path.join(root, 'api')
  const webDir = path.join(root, 'web')
  const apiEnv = { ...process.env, DATABASE_URL: databaseUrl }

  if (!existing || !isPidAlive(existing.pids?.api)) {
    runSync(npxCmd, ['prisma', 'generate'], apiDir, apiEnv)
  }
  runSync(npxCmd, ['prisma', 'migrate', 'deploy'], apiDir, apiEnv)
  runSync(npmCmd, ['run', 'seed'], apiDir, apiEnv)

  const pids = { ...(existing?.pids || {}) }
  if (!isPidAlive(pids.api)) {
    pids.api = spawnBg(npxCmd, ['tsx', '--env-file=.env', 'src/main.ts'], apiDir, 'api')
  }
  if (!isPidAlive(pids.worker)) {
    pids.worker = spawnBg(npxCmd, ['tsx', '--env-file=.env', 'src/jobs/triage-worker.ts'], apiDir, 'worker')
  }
  if (!isPidAlive(pids.web)) {
    pids.web = spawnBg(npxCmd, ['vite', '--port', String(webPort), '--strictPort'], webDir, 'web', {
      VITE_PORT: String(webPort),
      VITE_API_URL: apiUrl,
    })
  }

  fs.writeFileSync(
    runtimeFile,
    JSON.stringify({ copyId, pgContainer, pgPort, apiPort, webPort, uploadsDir, pids }, null, 2),
  )

  await waitForHttp(`${apiUrl}/api/health`)
  await waitForHttp(webUrl)

  console.log('\nBalcão no ar:')
  console.log(`  API:    ${apiUrl}`)
  console.log(`  Front:  ${webUrl}`)
  console.log(`  Banco:  ${databaseUrl}`)
  console.log(`  Anexos: ${uploadsDir}`)
}

main().catch((err) => {
  console.error(err.message || err)
  process.exit(1)
})
