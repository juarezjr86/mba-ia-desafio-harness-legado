# Registro de Incidentes — Balcão

## 1. Parser de G3 falhava ao extrair arquivo de teste por códigos ANSI
- **O que aconteceu:** Na execução do `kit-gates/verificar.sh`, a violação `G03-teste-falhando` falhou com `sem o arquivo`, porque a saída do Vitest continha sequências de escape ANSI antes do caminho do arquivo `*.test.ts`.
- **Mudança no harness:** O parser de `G3` em `scripts/gates.mjs` passou a remover códigos ANSI (`replace(/\x1b\[[0-9;]*m/g, '')`) antes de extrair o caminho do arquivo de teste.
- **Commit:** `3c85c60`

## 2. Knip v5 reportava arquivos sem uso em `issue.files` e não em `data.files`
- **O que aconteceu:** Na execução do `kit-gates/verificar.sh`, a violação `G10-a-arquivo-sem-uso` passou despercebida (`NÃO BARRADA`) porque o `knip --reporter json` v5 retorna arquivos sem uso dentro de `issues[].files`, e o gate só lia `data.files`.
- **Mudança no harness:** Atualizado `runG10` em `scripts/gates.mjs` para ler `issue.files` e restringir os resultados aos workspaces `api/` e `web/`.
- **Commit:** `0368300`

## 3. Segunda subida falhava com `EPERM` no `prisma generate`
- **O que aconteceu:** Ao rodar `npm run up` uma segunda vez sem derrubar antes, o `npx prisma generate` tentava sobrescrever a engine já carregada pelo processo da API/worker, falhando com `EPERM`.
- **Mudança no harness:** `scripts/up.mjs` passou a executar `prisma generate` apenas quando a API da cópia não está ativa.
- **Commit:** `33f5d2e`

## 4. Conflito de porta do Postgres entre worktrees no Docker
- **O que aconteceu:** Ao subir a segunda worktree (`copia-b`), a checagem de porta livre não enxergava a porta `5433` já publicada pelo container Docker da primeira cópia, causando falha de bind (`port is already allocated`).
- **Mudança no harness:** `scripts/up.mjs` passou a consultar `docker ps --format "{{.Ports}}"` para excluir portas já publicadas pelo Docker antes de escolher a porta da nova cópia.
- **Commit:** `280325d`

## 5. Dependências da raiz ausentes na subida, falha silenciosa de ESLint/Knip e modo do hook
- **O que aconteceu:** Em um clone limpo, `ensureDeps()` em `scripts/up.mjs` instalava apenas `api/` e `web/`, deixando de fora as `devDependencies` da raiz (`eslint`, `@typescript-eslint/*` e `knip`). Ao rodar `npm run gates`, o ESLint quebrava com `stdout` vazio e `runG2()`/`runG10()` só validavam a saída quando `status !== 0`, permitindo `exit 0` silencioso. Além disso, `.githooks/pre-commit` estava com modo `100644` no Git e `chmodSync` em Linux/macOS sujava `git status`.
- **Mudança no harness:** `scripts/up.mjs` passou a instalar `node_modules` da raiz via `npm ci` quando faltar `eslint` ou `knip` e só executa `chmodSync` no hook quando o bit executável estiver ausente; `.githooks/pre-commit` foi registrado como `100755` no índice do Git e usa `npm exec --no`; `runG2()` e `runG10()` em `scripts/gates.mjs` agora validam o JSON em toda execução e registram `G2 eslint.config.mjs` / `G10 knip.json` mesmo em `exit 0` com saída vazia ou inválida.
- **Commits:** `436066a`, `44a8c2c`
