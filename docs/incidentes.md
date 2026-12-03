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
