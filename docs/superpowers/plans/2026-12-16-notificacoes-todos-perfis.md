# Notificações para todos os perfis — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Push no celular para UPA, prestador e gestão a cada alteração em solicitação em aberto, sem avisar o perfil autor, com modo "Todas as alterações" / "Só o essencial" por aparelho.

**Architecture:** O gatilho em `solicitacoes` classifica a alteração em SQL (`push_evento`) e envia à Edge Function `notificar-prestador` só id, recurso, destino, flags, desfecho, perfil autor, evento, `essencial` e os **nomes** das colunas alteradas. A função monta o texto num módulo puro (`mensagem.ts`, testado no Vitest) e envia às inscrições de perfis ≠ autor cujo modo aceita o evento. O frontend inscreve qualquer perfil pela RPC `registrar_push`.

**Tech Stack:** Supabase (Postgres/pgTAP, Vault, pg_net, Edge Function Deno + npm:web-push), React 19 + Vite 8, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-16-notificacoes-todos-perfis-design.md`

## Global Constraints

- Notificação **nunca** leva nome do paciente, HD, `destino_outro` nem valor de campo algum — só nomes amigáveis de campos (LGPD, tela bloqueada).
- Perfil autor = `coalesce(public.meu_perfil(), 'sistema')`; autor `sistema` → avisa os três perfis.
- Modos: `'todas'` | `'essencial'`. Padrão ao ativar: gestão `'essencial'`, UPA e prestador `'todas'`.
- Eventos: `nova`, `retorno`, `critica`, `finalizada`, `reaberta` (essenciais) e `alteracao` (não essencial).
- Colunas ignoradas na detecção de mudança: `editado_por_nome`, `campos_gestao`, `finalizado_em`.
- Alarme sonoro (useAlertaSonoro) continua só do prestador.
- Nome da Edge Function e dos segredos do Vault (`notificar_prestador_url`, `notificar_prestador_secret`) não mudam.
- Banco só pelo `node scripts/db.mjs` (Management API); `db:test` só roda no projeto de dev. Nunca imprimir segredos do `.env`.
- Comentários e textos em português, no estilo dos arquivos vizinhos (cabeçalho explicando o porquê).
- Commits com arquivos listados explicitamente (nunca `git commit -a`), terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Nunca trocar de branch.

## Review Focus

- Salvar o formulário sem mudar nada (só `editado_por_nome`) → nenhum push.
- Prestador confirma recebimento (RPC `confirmar_recebimento`, autor prestador) → UPA e gestão (modo todas) recebem "Confirmação de recebimento"; prestador não.
- Correção numa ficha finalizada reaberta pela gestão → nenhum push.
- Mesmo celular entra com outra conta → a inscrição passa para a nova conta (não duplica, não fica presa).
- Alteração só de nome/HD do paciente → aviso diz "paciente"/"hipótese diagnóstica", sem o valor.

---

### Task 1: Migration 0007 — classificação, payload e inscrição para todos

**Files:**
- Create: `supabase/migrations/0007_push_todos_perfis.sql`
- Create: `supabase/tests/07_push_todos_perfis.sql`
- Modify: `supabase/tests/05_push.sql` (remover/ajustar o que a 0007 torna obsoleto)

**Interfaces:**
- Produces:
  - coluna `push_inscricoes.modo text not null default 'todas' check (modo in ('todas','essencial'))`
  - `public.registrar_push(p_endpoint text, p_p256dh text, p_auth text, p_modo text) returns void` — security definer; erro `'Sem perfil'` (P0001) se `meu_perfil()` nulo; erro se modo inválido; `insert ... on conflict (endpoint) do update set p256dh, auth, user_id = auth.uid(), modo`. `grant execute to authenticated`, revoke de public/anon.
  - `public.push_evento(p_op text, p_old jsonb, p_new jsonb) returns jsonb` (immutable) — `null` se não notifica; senão `{"evento": text, "essencial": bool, "campos": text[]}`.
  - Payload do gatilho (corpo do POST): `{type, table, schema, autor, evento, essencial, campos, record: {id, recurso, destino_id, destino_nome, iot, vaga_zero, desf}}`. Sem `old_record`.

Regra de `push_evento` (em ordem):
1. `INSERT` → `nova`, essencial, `campos = '{}'`.
2. `campos` = chaves com valor diferente entre old e new, menos as ignoradas (Global Constraints), ordenadas. Vazio → `null`.
3. `old.desf <> 'Em andamento'`: se `new.desf = 'Em andamento'` → `reaberta`; senão `null`.
4. `new.desf <> 'Em andamento'` → `finalizada`.
5. `iot` ou `vaga_zero` de não-true para true → `critica`.
6. `h_cham2` de nulo para preenchido → `retorno`.
7. Senão → `alteracao`, `essencial = false`.

- [ ] **Step 1: Escrever os testes pgTAP em `supabase/tests/07_push_todos_perfis.sql`** (mesmo estilo da 05: `tests.como(...)`, `tests.sair()`, fila `net.http_request_queue`, segredos de teste no Vault). Testes:
  - `test_push07_evento`: casos de `push_evento` — INSERT → `nova`; só `editado_por_nome` mudou → null; `obs` mudou → `alteracao`, não essencial, `campos = {obs}`; `viat`+`h_upa` → `campos = {h_upa,viat}`; desf → `'Cancelada'` → `finalizada`; old finalizada + `obs` → null; old finalizada + `finalizado_em` (reabertura) → null; old `'Cancelada'` → new `'Em andamento'` → `reaberta`; `iot` false→true → `critica`; `vaga_zero` null→true → `critica`; `h_cham2` null→valor → `retorno`.
  - `test_push07_registrar`: upa, prestador e gestão chamam `registrar_push` com sucesso; linha fica com o próprio `user_id` e o modo dado; mesma `endpoint` chamada por outro perfil → `user_id` e `modo` passam a ser do último; modo `'x'` → erro; insert direto em `push_inscricoes` por authenticated → 42501.
  - `test_push07_gatilho`: insert pela UPA enfileira 1 com `autor = 'upa'`, `evento = 'nova'`; update só de `editado_por_nome` não enfileira; update de `obs` pelo prestador enfileira com `autor = 'prestador'`, `evento = 'alteracao'`, `campos = ["obs"]`; o corpo nunca contém o nome, o HD, o `destino_outro` nem o texto de `obs` gravados (use strings marcadoras como 'Sigiloso').
- [ ] **Step 2: Ajustar `05_push.sql`**: remover `test_push_insercao_por_perfil` e `test_push_deve_notificar`; em `test_push_gatilho_enfileira` trocar as expectativas que a 0007 mudou ("UPDATE sem h_cham2 não enfileira" passa a enfileirar; sem `old_record`) — manter as checagens de header, URL do Vault e ausência de dados do paciente; atualizar o cabeçalho do arquivo.
- [ ] **Step 3: Rodar `npm run db:test`** — Esperado: falha nos testes da 07 (função/coluna inexistentes).
- [ ] **Step 4: Escrever a migration 0007**: coluna `modo`; `drop policy push_inscricoes_inserir` e `revoke insert on push_inscricoes from authenticated`; `registrar_push`; `push_evento`; `create or replace function public.notificar_prestador()` (mesmo cálculo de `destino_nome` da 0006, mesmo tratamento de Vault ausente/exceções → WARNING) usando `push_evento(tg_op, case when tg_op='UPDATE' then to_jsonb(old) end, to_jsonb(new))`; `drop function public.push_deve_notificar(text, timestamptz, timestamptz)`. Cabeçalho explicando o porquê de cada item.
- [ ] **Step 5: Aplicar e testar no dev**: `npm run db:push` e `npm run db:test` — Esperado: todos `ok`, nenhum `not ok`. (O projeto de dev é o mesmo do site publicado. Aplicar antes da função nova NÃO é inofensivo: até a função nova subir, os avisos de retorno ao prestador se perdem (a função antiga espera `h_cham2`; só o INSERT chega) e o frontend antigo não consegue inscrever aparelhos. Por isso migration → função → frontend, em sequência, na mesma sessão.)
- [ ] **Step 6: Commit** dos 3 arquivos: `feat(push): classifica alterações e libera inscrição a todos os perfis (0007)`.

### Task 2: Edge Function — texto e destinatários por perfil

**Files:**
- Create: `supabase/functions/notificar-prestador/mensagem.ts`
- Modify: `supabase/functions/notificar-prestador/index.ts`
- Test: `tests/push-mensagem.test.js`

**Interfaces:**
- Consumes: payload da Task 1.
- Produces (em `mensagem.ts`, sem imports de Deno/npm):
  - `perfisDestino(autor: string): string[]` — `['upa','prestador','gestao']` menos o autor.
  - `aceita(modo: string, essencial: boolean): boolean` — `modo === 'todas' || essencial`.
  - `montarMensagem(p): { title: string, body: string, tag: string, discreta: boolean }`, `p` = payload da Task 1 com `destino` já resolvido em `p.record.destino_nome`.
  - `urlDoPerfil(perfil: string): string` — `'/' + perfil`.

Textos (`recurso curto` = parte antes de `' – '`; `destino` = `destino_nome` ou `'—'`):
- `nova`: title `'Nova remoção'` (prefixo `'CRÍTICA – '` se iot ou vaga_zero), body `'<id> · <recurso curto> · <destino>'`.
- `retorno`: title `'Retorno de paciente'` (mesmo prefixo), mesmo body.
- `critica`: title `'CRÍTICA – IOT'` se iot, senão `'CRÍTICA – Vaga zero'`; mesmo body.
- `finalizada`: title `'Remoção finalizada'`, body `'<id> · <desf antes de " – ">'` (ex.: `'REM-1 · Concluída'`).
- `reaberta`: title `'Remoção de volta em andamento'`, body `'<id>'`.
- `alteracao`: title `'Alteração – ' + {upa:'UPA', prestador:'Prestador', gestao:'Gestão', sistema:'Sistema'}[autor]`, body `'<id> · <rótulos>'`: rótulos curtos minúsculos sem repetição, até 3, depois `' +N'` (ex.: `'REM-1 · chegada à unidade, viatura'`). Coluna sem rótulo → `'outros dados'`.
- Rótulos curtos: derive de `ROTULOS` em `src/lib/campos.js` (curtos, minúsculos). Fixos pelos testes: `nome → 'paciente'`, `hd → 'hipótese diagnóstica'`, `viat → 'viatura'`, `h_upa → 'chegada à unidade'`, `obs → 'observações'`, `destino_id` e `destino_outro → 'destino'`.
- `tag`: essencial → `'<id>-<evento>'`; senão `'<id>'`. `discreta = !essencial`.

- [ ] **Step 1: Escrever `tests/push-mensagem.test.js`** importando `../supabase/functions/notificar-prestador/mensagem.ts`: `perfisDestino('upa')` = `['prestador','gestao']`, `perfisDestino('sistema')` tem 3; `aceita('essencial', false)` false, `aceita('essencial', true)` true, `aceita('todas', false)` true; um teste por evento com os textos acima; `alteracao` com 5 campos → 3 rótulos + `' +2'`; `destino_id` + `destino_outro` → `'destino'` uma vez; nenhum texto contém valores (montar `record` com `nome: 'Sigiloso'` não deve aparecer — `montarMensagem` não lê campos fora do payload).
- [ ] **Step 2: Rodar `npx vitest run tests/push-mensagem.test.js`** — Esperado: FAIL (módulo inexistente).
- [ ] **Step 3: Implementar `mensagem.ts`.**
- [ ] **Step 4: Rodar o teste** — Esperado: PASS.
- [ ] **Step 5: Reescrever o fluxo de `index.ts`**: manter autenticação por `x-webhook-secret`, `iguais`, tratamento 404/410/403 e logs. Payload sem `evento` → `200 {ignorado: true}`. Resolver destino como hoje (nunca `destino_outro`). Ler `perfis` (`user_id, perfil`) com `perfil in perfisDestino(autor)`; ler `push_inscricoes` (`endpoint, p256dh, auth, user_id, modo`) desses usuários; filtrar por `aceita`. Mensagem por inscrição: `JSON.stringify({...montarMensagem(p), url: urlDoPerfil(perfil)})`; `urgency: essencial ? 'high' : 'normal'`. Atualizar o cabeçalho (agora avisa todos os perfis).
- [ ] **Step 6: Rodar `npm test`** — Esperado: tudo verde.
- [ ] **Step 7: Commit**: `feat(push): função monta aviso por evento e envia aos outros perfis`.

### Task 3: Service worker — essencial x discreta

**Files:**
- Modify: `public/sw.js`
- Test: `tests/sw.test.js`

**Interfaces:**
- Consumes: mensagem `{title, body, tag, discreta, url}` da Task 2.

- [ ] **Step 1: Escrever `tests/sw.test.js`**: ler `public/sw.js` com `fs`, executar com `new Function('self', código)` passando um `self` falso que guarda os listeners e um `registration.showNotification` espião. Casos: `discreta: true` → `requireInteraction: false`, `renotify: false`, sem `vibrate`; `discreta` ausente/false → `requireInteraction: true`, `renotify: true` (com tag), `vibrate: [300, 100, 300, 100, 300]`; `data.url` = url recebida.
- [ ] **Step 2: Rodar** — Esperado: FAIL nos casos de discreta/vibrate.
- [ ] **Step 3: Ajustar o listener `push`** e o comentário de cabeçalho.
- [ ] **Step 4: Rodar `npm test`** — Esperado: PASS.
- [ ] **Step 5: Commit**: `feat(push): notificações discretas para alterações comuns`.

### Task 4: Frontend — "Ativar notificações" para todos, com modo

**Files:**
- Modify: `src/data/push.js`, `src/ui/AtivarAlertas.jsx`, `src/ui/Layout.jsx`, `src/styles.css`
- Test: `tests/push.test.jsx`

**Interfaces:**
- Consumes: RPC `registrar_push` (Task 1).
- Produces:
  - `push.js`: `CHAVE_MODO = 'remocoes-push-modo'`; `modoPadrao(perfil)` (`'essencial'` para gestão, senão `'todas'`); `modoSalvo(perfil)` (localStorage ou padrão); `inscreverPush({ silencioso = false, modo = 'todas' } = {})` grava via `supabase.rpc('registrar_push', { p_endpoint, p_p256dh, p_auth, p_modo: modo })` e salva o modo no localStorage.
  - `AtivarAlertas({ perfil, onAtivado })`: com `perfil === 'prestador'` mantém tudo que faz hoje (som + push). Outros perfis: botão **"Ativar notificações"** (só push, sem som, sem tocar em `CHAVE_ALERTAS`); com permissão já concedida mostra o seletor em vez do botão. Depois de inscrito (qualquer perfil), um `<select aria-label="Notificações">` com opções "Todas as alterações" (`todas`) e "Só o essencial" (`essencial`), valor inicial `modoSalvo(perfil)`; mudar chama `inscreverPush({ silencioso: true, modo })`. Resincronização ao abrir usa `modoSalvo(perfil)`. Avisos de iPhone/negado/indisponível continuam.
  - `Layout.jsx`: `<AtivarAlertas perfil={perfil} onAtivado={...} />` para todos os perfis; `useAlertaSonoro` continua só do prestador.

- [ ] **Step 1: Atualizar `tests/push.test.jsx`**: mock de `supabase.rpc` no lugar de `from().upsert`; testes existentes passam a esperar `rpc('registrar_push', {...p_modo: 'todas'})` para o prestador. Novos: gestão clica "Ativar notificações" → `p_modo: 'essencial'` e não liga `CHAVE_ALERTAS`; UPA → `'todas'`; trocar o seletor para "Só o essencial" chama a RPC com `'essencial'` e grava `CHAVE_MODO`; com permissão concedida a gestão vê o seletor sem botão; reabrir com `CHAVE_MODO = 'todas'` salvo numa conta de gestão resincroniza com `'todas'`.
- [ ] **Step 2: Rodar `npx vitest run tests/push.test.jsx`** — Esperado: FAIL.
- [ ] **Step 3: Implementar** em `push.js`, `AtivarAlertas.jsx`, `Layout.jsx`; CSS do seletor no cabeçalho escuro (`.perfil select`), legível no celular (≥ 44 px de altura de toque, contraste AA), seguindo os tokens existentes. Atualizar comentários de cabeçalho.
- [ ] **Step 4: Rodar `npm test` e `npm run build`** — Esperado: tudo verde, build OK.
- [ ] **Step 5: Commit**: `feat(push): todos os perfis ativam notificações e escolhem o modo`.

### Task 5: Documentação e publicação

**Files:**
- Modify: `docs/ARQUITETURA.md`, `docs/OPERACAO.md`, `docs/PENDENCIAS.md`, `README.md` (se citar push só do prestador)

- [ ] **Step 1: Atualizar docs**: fluxo novo (eventos, modos, autor não avisado, LGPD), ordem de publicação (migration → função → frontend, na mesma sessão, com as lacunas descritas), e o teste manual (dois celulares de perfis diferentes).
- [ ] **Step 2: Commit**: `docs: notificações para todos os perfis`.
- [ ] **Step 3 (só com o consentimento do usuário): publicar** — redeploy da função `notificar-prestador` (pasta inteira: `index.ts` + `mensagem.ts`; mesmo procedimento da cópia temporária com `--workdir`, `--no-verify-jwt`), logo após a migration e antes do frontend; depois, teste de fumaça (um INSERT e um UPDATE: `net._http_response` e logs da função) e `git push origin painel-remocoes:main` (deploy da Cloudflare).
