import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

const root = fs.realpathSync(process.cwd())
const isWin = process.platform === 'win32'
const npmCmd = isWin ? 'npm.cmd' : 'npm'

const require = createRequire(import.meta.url)
const ts = require(require.resolve('typescript', { paths: [path.join(root, 'api'), root] }))

const violations = new Set()

function toPosix(p) {
  return p.replace(/\\/g, '/')
}

function rel(absPath) {
  return toPosix(path.relative(root, absPath))
}

function addViolation(id, file, extra = '') {
  const line = extra ? `${id} ${toPosix(file)} ${extra}` : `${id} ${toPosix(file)}`
  violations.add(line)
}

function walkFiles(dir, exts) {
  const out = []
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.balcao') continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      out.push(...walkFiles(full, exts))
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full)
    }
  }
  return out
}

function runNpmExec(cwd, args) {
  return spawnSync(npmCmd, ['exec', '--no', '--', ...args], {
    cwd,
    encoding: 'utf8',
    shell: isWin,
  })
}

// G1: TypeScript
function runG1() {
  for (const pkg of ['api', 'web']) {
    const res = runNpmExec(path.join(root, pkg), ['tsc', '--noEmit'])
    if (res.error || res.status !== 0) {
      const output = `${res.stdout || ''}\n${res.stderr || ''}`
      let matched = false
      for (const line of output.split(/\r?\n/)) {
        const m = line.match(/^(.+?)\(\d+,\d+\):\s+error\s+TS\d+:/)
        if (m) {
          matched = true
          const filePath = toPosix(m[1].trim())
          const normalized = filePath.startsWith(`${pkg}/`) ? filePath : `${pkg}/${filePath}`
          addViolation('G1', normalized)
        }
      }
      if (!matched) {
        const detail = (res.stderr || res.error?.message || '').trim()
        if (detail) console.error(`[G1] Erro ao executar tsc em ${pkg}/:\n${detail}`)
        addViolation('G1', `${pkg}/tsconfig.json`)
      }
    }
  }
}

// G2: ESLint
function runG2() {
  const res = runNpmExec(root, [
    'eslint',
    '--max-warnings=0',
    '--format',
    'json',
    'api/src/**/*.ts',
    'web/src/**/*.{ts,tsx}',
  ])
  let parsedOk = false
  let added = false
  const stdout = (res.stdout || '').trim()
  if (stdout) {
    try {
      const results = JSON.parse(stdout)
      if (Array.isArray(results) && results.length > 0) {
        parsedOk = true
        for (const r of results) {
          if ((r.errorCount || 0) > 0 || (r.warningCount || 0) > 0 || (r.fatalErrorCount || 0) > 0) {
            addViolation('G2', rel(r.filePath))
            added = true
          }
        }
      }
    } catch {
      // saída não é JSON válido; tratado pelo fallback abaixo
    }
  }
  if ((res.error || res.status !== 0 || !parsedOk) && !added) {
    const detail = (res.stderr || res.error?.message || '').trim()
    if (detail) console.error(`[G2] Erro ao executar ESLint:\n${detail}`)
    addViolation('G2', 'eslint.config.mjs')
  }
}

// G3: Unit tests
function runG3() {
  const res = spawnSync(npmCmd, ['--prefix', 'api', 'test'], {
    cwd: root,
    encoding: 'utf8',
    shell: isWin,
  })
  if (res.error || res.status !== 0) {
    const output = `${res.stdout || ''}\n${res.stderr || ''}`.replace(/\x1b\[[0-9;]*m/g, '')
    let matched = false
    for (const line of output.split(/\r?\n/)) {
      const m = line.match(/FAIL\s+([^\s]+\.test\.ts)/)
      if (m) {
        matched = true
        const f = toPosix(m[1])
        addViolation('G3', f.startsWith('api/') ? f : `api/${f}`)
      }
    }
    if (!matched) {
      const detail = (res.stderr || res.error?.message || '').trim()
      if (detail) console.error(`[G3] Erro ao executar testes unitários:\n${detail}`)
      addViolation('G3', 'api/src/**/*.test.ts')
    }
  }
}

function resolveImportTarget(fromFile, spec) {
  if (!spec.startsWith('.')) return null
  const base = path.resolve(path.dirname(fromFile), spec)
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx'),
  ]
  for (const c of candidates) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) {
      return fs.realpathSync(c)
    }
  }
  return fs.existsSync(base) ? base : base
}

function extractImports(sourceFile) {
  const specs = []
  function visit(node) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      specs.push(node.moduleSpecifier.text)
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      specs.push(node.moduleSpecifier.text)
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments.length === 1 &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      specs.push(node.arguments[0].text)
    } else if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'require' &&
      node.arguments.length === 1 &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      specs.push(node.arguments[0].text)
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
  return specs
}

// G4, G5, G6, G7, G8, G9, G11, G12
function runAstAndArchGates() {
  const apiFiles = walkFiles(path.join(root, 'api', 'src'), ['.ts'])
  const webFiles = walkFiles(path.join(root, 'web', 'src'), ['.ts', '.tsx'])
  const allFiles = [...apiFiles, ...webFiles]

  const graph = new Map()

  for (const absFile of allFiles) {
    const r = rel(absFile)
    const content = fs.readFileSync(absFile, 'utf8')
    const sf = ts.createSourceFile(absFile, content, ts.ScriptTarget.Latest, true)
    const imports = extractImports(sf)

    const deps = []
    for (const spec of imports) {
      const targetAbs = resolveImportTarget(absFile, spec)
      const targetRel = targetAbs ? rel(targetAbs) : null
      if (targetRel && (targetRel.startsWith('api/src/') || targetRel.startsWith('web/src/'))) {
        deps.push(targetRel)
      }

      // G4: api/src/http/ não importa @prisma/client nem api/src/repositories/
      if (r.startsWith('api/src/http/')) {
        if (spec === '@prisma/client' || spec.startsWith('@prisma/client/')) {
          addViolation('G4', r)
        }
        if (targetRel && targetRel.startsWith('api/src/repositories/')) {
          addViolation('G4', r)
        }
      }

      // G6: api/src/services/ não importa express, multer ou api/src/http/ (inclusive import type)
      if (r.startsWith('api/src/services/')) {
        if (spec === 'express' || spec.startsWith('express/') || spec === 'multer' || spec.startsWith('multer/')) {
          addViolation('G6', r)
        }
        if (targetRel && targetRel.startsWith('api/src/http/')) {
          addViolation('G6', r)
        }
      }

      // G7: openai só importado em api/src/integrations/
      if (!r.startsWith('api/src/integrations/')) {
        if (spec === 'openai' || spec.startsWith('openai/')) {
          addViolation('G7', r)
        }
      }

      // G8: web/ não importa arquivos de api/ (inclusive import type)
      if (r.startsWith('web/')) {
        if (targetRel && targetRel.startsWith('api/')) {
          addViolation('G8', r)
        }
      }
    }
    graph.set(r, deps)

    // G5: process.env só em api/src/config/; import.meta.env só em web/src/config/
    if (r.startsWith('api/src/') && !r.startsWith('api/src/config/')) {
      if (/\bprocess\.env\b/.test(content)) {
        addViolation('G5', r)
      }
    }
    if (r.startsWith('web/src/') && !r.startsWith('web/src/config/')) {
      if (/\bimport\.meta\.env\b/.test(content)) {
        addViolation('G5', r)
      }
    }

    // G11 (regra própria): proibido console.log em camadas internas (http, services, repositories, web/src) exceto testes
    if (
      !r.endsWith('.test.ts') &&
      (r.startsWith('api/src/http/') ||
        r.startsWith('api/src/services/') ||
        r.startsWith('api/src/repositories/') ||
        r.startsWith('web/src/'))
    ) {
      if (/\bconsole\.log\s*\(/.test(content)) {
        addViolation('G11', r)
      }
    }

    // G12 (regra própria): proibido comentários de supressão
    if (/(eslint-disable|@ts-ignore|@ts-expect-error|@ts-nocheck)/.test(content)) {
      addViolation('G12', r)
    }
  }

  // G9: Ciclos em api/src/ e web/src/
  const state = new Map() // 0/undefined = unvisited, 1 = visiting, 2 = visited
  const stack = []

  function dfs(node) {
    state.set(node, 1)
    stack.push(node)
    for (const next of graph.get(node) || []) {
      const st = state.get(next)
      if (st === 1) {
        const idx = stack.indexOf(next)
        for (const cycleNode of stack.slice(idx)) {
          addViolation('G9', cycleNode)
        }
      } else if (!st && graph.has(next)) {
        dfs(next)
      }
    }
    stack.pop()
    state.set(node, 2)
  }

  for (const node of graph.keys()) {
    if (!state.get(node)) dfs(node)
  }
}

// G10: Knip (arquivos, exports e dependências sem uso)
function runG10() {
  for (const ws of ['api', 'web']) {
    const res = runNpmExec(root, ['knip', '--workspace', ws, '--reporter', 'json'])
    let parsedOk = false
    let added = false
    const stdout = (res.stdout || '').trim()
    if (stdout) {
      try {
        const data = JSON.parse(stdout)
        if (data && typeof data === 'object' && !Array.isArray(data) && (Array.isArray(data.issues) || Array.isArray(data.files))) {
          parsedOk = true
          for (const file of data.files || []) {
            if (file.startsWith('api/') || file.startsWith('web/')) {
              addViolation('G10', file)
              added = true
            }
          }
          for (const issue of data.issues || []) {
            const file = issue.file
            if (!file || (!file.startsWith('api/') && !file.startsWith('web/'))) continue
            if (
              (issue.files && issue.files.length > 0) ||
              (issue.exports && issue.exports.length > 0) ||
              (issue.types && issue.types.length > 0)
            ) {
              addViolation('G10', file)
              added = true
            }
            for (const dep of issue.dependencies || []) {
              addViolation('G10', file, dep.name)
              added = true
            }
            for (const dep of issue.devDependencies || []) {
              addViolation('G10', file, dep.name)
              added = true
            }
            for (const dep of issue.unlisted || []) {
              addViolation('G10', file, dep.name)
              added = true
            }
          }
        }
      } catch {
        // saída não é JSON válido; tratado pelo fallback abaixo
      }
    }
    if ((res.error || res.status !== 0 || !parsedOk) && !added) {
      const detail = (res.stderr || res.error?.message || '').trim()
      if (detail) console.error(`[G10] Erro ao executar Knip (${ws}):\n${detail}`)
      addViolation('G10', 'knip.json')
    }
  }
}

runG1()
runG2()
runG3()
runAstAndArchGates()
runG10()

const sorted = Array.from(violations).sort()
if (sorted.length > 0) {
  console.log('\nViolações encontradas:')
  for (const v of sorted) {
    console.log(v)
  }
  process.exit(1)
}

console.log('Todos os gates passaram (G1-G12).')
