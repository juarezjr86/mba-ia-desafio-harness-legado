import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const root = fs.realpathSync(process.cwd())
const isWin = process.platform === 'win32'
const runtimeFile = path.join(root, '.balcao', 'runtime.json')

function killPid(pid) {
  if (!pid || typeof pid !== 'number') return
  if (isWin) {
    spawnSync('taskkill', ['/F', '/T', '/PID', String(pid)], { stdio: 'ignore' })
  } else {
    try {
      process.kill(-pid, 'SIGTERM')
    } catch {
      try {
        process.kill(pid, 'SIGTERM')
      } catch {
        // já encerrado
      }
    }
  }
}

if (!fs.existsSync(runtimeFile)) {
  console.log('Nenhuma instância ativa encontrada nesta cópia.')
  process.exit(0)
}

const runtime = JSON.parse(fs.readFileSync(runtimeFile, 'utf8'))
if (runtime.pids) {
  killPid(runtime.pids.web)
  killPid(runtime.pids.worker)
  killPid(runtime.pids.api)
}

if (runtime.pgContainer) {
  spawnSync('docker', ['stop', runtime.pgContainer], { stdio: 'ignore' })
}

fs.rmSync(runtimeFile, { force: true })
console.log(`Instância ${runtime.copyId || ''} encerrada.`)
