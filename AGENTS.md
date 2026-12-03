# AGENTS.md — Balcão

Porta de entrada para agentes trabalhando neste repositório.

## Comandos principais
- Subir cópia isolada (API, worker, front, Postgres, seed, hook): `npm run up`
- Derrubar apenas esta cópia: `npm run down`
- Rodar todos os gates (G1–G12): `npm run gates`

## Contas da seed
- Admin: `admin@balcao.dev` / `Admin@123`
- Atendente: `agente@balcao.dev` / `Agente@123`
- Cliente: `cliente@balcao.dev` / `Cliente@123`

## Regras de camada e invariantes
- `api/src/http/` não importa `@prisma/client` nem `api/src/repositories/` (G4).
- `process.env` só em `api/src/config/`; `import.meta.env` só em `web/src/config/` (G5).
- `api/src/services/` não importa `express`, `multer` nem `api/src/http/` (G6).
- `openai` só é importado em `api/src/integrations/` (G7).
- `web/` não importa arquivos de `api/` (G8).
- Proibido `console.log` em `http/`, `services/`, `repositories/` e `web/src/` (G11).
- Proibido `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck` (G12).

## Onde está o detalhe
- Como rodar, decisões e tabela de gates: `README.md`
- Implementação dos gates: `scripts/gates.mjs`
- Registro de incidentes: `docs/incidentes.md`
