# Painel de Remoções – UPA Zona Noroeste

Sistema web (PWA) em que a **UPA** abre solicitações de remoção, o **prestador** (empresa de
ambulâncias) as recebe em tempo real — com som e notificação no celular (UPA e gestão também recebem avisos; a gestão, por padrão, só os essenciais) — e registra a execução,
e a **gestão** acompanha, mede (franquia, atrasos, indicadores) e fecha a competência mensal.
Toda alteração fica no histórico. Documento de projeto: `docs/superpowers/specs/2026-12-14-painel-remocoes-design.md`.

- Frontend: React 19 + Vite 8, JavaScript puro, hospedado na Cloudflare Pages.
- Backend: Supabase (Auth, Postgres com RLS/triggers/RPCs, Realtime, Edge Function de Web Push).
- As regras que protegem os dados ficam **no banco**; o JS só faz regras de exibição.

Leia a seguir: `docs/ARQUITETURA.md` (como funciona e como mudar) e `docs/OPERACAO.md`
(senhas, fechar mês, backup, publicar em produção).

## Pré-requisitos

- Node 22 ou superior.
- Conta no Supabase e um **token de acesso pessoal** (Dashboard → Account → Access Tokens), usado só pelo `scripts/db.mjs`.
- Para publicar: conta na Cloudflare (Pages) e, opcionalmente, a Supabase CLI (`npx supabase ...`).

## Variáveis do `.env`

Copie `.env.example` para `.env` (o `.env` não vai para o git). Só os **nomes** estão aqui:

| Variável | Para que serve |
|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Frontend: endereço e chave pública do projeto Supabase (Publishable key `sb_publishable_…`; nunca a `sb_secret_…` — o build recusa). No site publicado vêm do `.env.production` (versionado). |
| `VITE_VAPID_PUBLIC_KEY` | Frontend: chave pública do Web Push. |
| `SUPABASE_ACCESS_TOKEN` | Só `scripts/db.mjs`: token pessoal da Management API. Nunca no frontend. |
| `SUPABASE_PROJECT_REF` | Só `db.mjs`: ref do projeto alvo (opcional se `VITE_SUPABASE_URL` estiver preenchida). |
| `SUPABASE_DEV_REF` | Só `db.mjs`: ref do projeto de **desenvolvimento**. `seed` e `test` só rodam se o alvo for este (sem ela, são recusados). |
| `SUPABASE_PROD_REF` | Só `db.mjs`: ref de produção (recusa extra para `seed`/`test`). Use no `.env.producao`. |
| `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `WEBHOOK_SECRET` | Segredos da Edge Function (`supabase secrets set`); `WEBHOOK_SECRET` também vai ao Vault. |
| `NOTIFICAR_PRESTADOR_URL` | URL da Edge Function; vai ao Vault (`vault-set`). |

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | Servidor local do frontend (Vite). |
| `npm test` | Testes do frontend (Vitest, sem rede). |
| `npm run build` | Gera `dist/` com as variáveis do `.env` (desenvolvimento) ou do ambiente (build da Cloudflare). |
| `npm run build:producao` | Gera `dist/` de **produção** a partir do `.env.producao` (`vite build --mode producao`); recusa se faltar alguma `VITE_*` nele ou se apontar para o projeto de dev. |
| `npm run lint` | Oxlint. |
| `npm run db:push` | Aplica no banco do `.env` as migrations ainda não aplicadas. |
| `npm run db:seed` | **SÓ DESENVOLVIMENTO.** Cria usuários e dados fictícios de teste. |
| `npm run db:test` | **SÓ DESENVOLVIMENTO.** Roda os testes pgTAP (`supabase/tests`). |
| `node scripts/db.mjs sql "<consulta>"` | Consulta avulsa; imprime JSON. |
| `node scripts/db.mjs vault-set <nome> <VARIAVEL>` | Grava um segredo no Vault com o valor da variável do `.env` (valor nunca é impresso). |
| `node scripts/gerar-icones.mjs` | Regera os ícones em `public/` (app, iPhone, badge de notificação e `favicon.svg`); cores no topo do script. |

`seed` e `test` só rodam se o projeto alvo for o `SUPABASE_DEV_REF` (falha fechada). Para produção use um arquivo à parte: `node scripts/db.mjs push --env .env.producao` (arquivos `.env.*` são ignorados pelo git; veja `docs/OPERACAO.md`).

### Por que existe o `scripts/db.mjs`

A rede corporativa bloqueia as portas do Postgres (5432/6543) e não há Docker, então a
Supabase CLI (`db push`, `test db`) não alcança o banco. O `db.mjs` faz o mesmo pela Management
API em HTTPS e grava as migrations em `supabase_migrations.schema_migrations`, no formato da CLI.
Em uma rede aberta, a alternativa equivalente é `npx supabase link --project-ref <ref>` +
`npx supabase db push` (e `npx supabase test db` com Docker).

## Mapa das pastas

```
src/lib/        regras puras em JS (campos, alertas, trajetos/franquia, indicadores, CSV, tempo, form)
src/data/       acesso ao Supabase: cliente, login, carga + realtime, gravações/RPCs, push
src/ui/         telas React (Login, Formulario, Painel, Indicadores, Atrasos, Administracao...)
supabase/migrations/   0001 esquema · 0002 permissões · 0003 histórico · 0004 regras/RPCs · 0005 push · 0006 ajustes da revisão final · 0007 push para todos os perfis
                       0008 push do "Recebido" · 0009 avisos pendentes · 0010 franquia por competência · 0011 config só no banco
                       0012 tipo de vaga · 0013 nome da conta · 0014 data de nascimento e idade em texto · 0015 exame · 0016 peso
supabase/tests/        testes pgTAP das migrations
supabase/seed.sql      dados de teste (SÓ desenvolvimento)
supabase/functions/notificar-prestador/   Edge Function que envia o Web Push (`mensagem.ts` monta os textos)
public/         sw.js (notificações), manifest, ícones (rotas da SPA na Cloudflare: wrangler.jsonc)
scripts/        db.mjs (banco via HTTPS), guarda.mjs (trava de produção), gerar-icones.mjs
tests/          testes Vitest
docs/           ARQUITETURA.md, OPERACAO.md, PENDENCIAS.md (decisões e melhorias futuras), spec e plano
```
