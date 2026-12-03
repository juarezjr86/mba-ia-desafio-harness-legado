# Balcão

Central de chamados com triagem assíncrona por IA (modo `fake` por padrão).

## Como rodar

### Pré-requisitos
- Node.js LTS (>= 22)
- Docker
- Git

### Subir o ambiente
```bash
npm run up
```
A partir de um clone limpo, o comando instala dependências (se necessário), sobe um container Postgres isolado para a cópia atual em porta livre, aplica migrations e seed idempotente, ativa o hook `pre-commit` e inicia API, worker de triagem e front. Ao final, informa:
- URL da API (`http://localhost:<porta>`)
- URL do Front (`http://localhost:<porta>`)
- Endereço do Banco (`postgresql://balcao:balcao@localhost:<porta>/balcao`)
- Pasta de anexos (`.balcao/uploads` da cópia)

### Derrubar o ambiente
```bash
npm run down
```
Encerra apenas os processos (API, worker, front) e o container Postgres desta cópia, sem afetar outras worktrees.

### Rodar os gates
```bash
npm run gates
```

## Contas da seed

| Perfil | E-mail | Senha |
|---|---|---|
| Admin | `admin@balcao.dev` | `Admin@123` |
| Atendente | `agente@balcao.dev` | `Agente@123` |
| Cliente | `cliente@balcao.dev` | `Cliente@123` |

## Gates

| ID | Regra | Ferramenta |
|---|---|---|
| G1 | Zero erro de tipo em `api/` e `web/` | `tsc --noEmit` |
| G2 | Lint sem erro nem warning (`no-explicit-any`, `no-unused-vars`) | ESLint |
| G3 | Testes unitários da API passando | Vitest |
| G4 | `api/src/http/` não importa `@prisma/client` nem `api/src/repositories/` | AST (`scripts/gates.mjs`) |
| G5 | `process.env` só em `api/src/config/`; `import.meta.env` só em `web/src/config/` | AST/regex (`scripts/gates.mjs`) |
| G6 | `api/src/services/` não importa `express`, `multer` nem `api/src/http/` | AST (`scripts/gates.mjs`) |
| G7 | `openai` só importado em `api/src/integrations/` | AST (`scripts/gates.mjs`) |
| G8 | `web/` não importa arquivos de `api/` | AST (`scripts/gates.mjs`) |
| G9 | Sem imports circulares em `api/src/` e `web/src/` | Grafo DFS (`scripts/gates.mjs`) |
| G10 | Sem arquivo, export ou dependência sem uso | Knip |
| G11 | Proibido `console.log` em `http/`, `services/`, `repositories/` e `web/src/` | Regex (`scripts/gates.mjs`) |
| G12 | Proibido `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck` | Regex (`scripts/gates.mjs`) |

### Testando os exemplos de violação das regras próprias
```bash
cp docs/regras-proprias/g11-console-log.modelo api/src/services/teste-g11.ts
npm run gates   # falha acusando G11 api/src/services/teste-g11.ts
rm api/src/services/teste-g11.ts

cp docs/regras-proprias/g12-supressao.modelo api/src/services/teste-g12.ts
npm run gates   # falha acusando G12 api/src/services/teste-g12.ts
rm api/src/services/teste-g12.ts
```

## Decisões
- **Isolamento entre cópias:** cada worktree gera um `copyId` (hash do caminho real), sobe seu próprio container Postgres em porta livre, escolhe portas livres para API e Vite, grava `.balcao/uploads` local e configura `CORS_ORIGIN` e `VITE_API_URL` dinamicamente.
- **Correção das violações legadas:** erros de domínio foram extraídos para `api/src/domain/errors.ts` (`AppError`), rotas HTTP passaram a chamar apenas services (G4/G6/G7), variáveis de ambiente foram centralizadas em `api/src/config/env.ts` e `web/src/config/env.ts` (G5), tipos compartilhados no front foram movidos para `web/src/types/ticket.ts` (G8), o ciclo entre `notification-service` e `ticket-service` foi quebrado (G9) e código/dependências mortas foram removidos (G10).
- **Documentação para agentes:** o `CLAUDE.md` antigo foi substituído por um ponteiro para `AGENTS.md` (<= 60 linhas), mantendo apenas comandos e caminhos verificados.

## Registro de incidentes
- [docs/incidentes.md](./docs/incidentes.md)
