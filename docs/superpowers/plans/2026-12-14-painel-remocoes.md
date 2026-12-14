# Painel de Remoções – UPA Zona Noroeste · Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sistema web em que a UPA abre solicitações de remoção, o prestador as recebe em tempo real e registra a execução, e a gestão acompanha, mede e fecha a competência — com histórico de toda alteração.

**Architecture:** SPA React (Vite, JavaScript) hospedada na Cloudflare Pages, falando direto com o Supabase. Todas as regras de negócio que protegem os dados (quem edita qual campo, histórico, validação de horários, trava de 24 h, competência fechada, numeração) ficam **no Postgres** (RLS + triggers + funções RPC). Regras de exibição (alerta vermelho, franquia, atrasos, indicadores) são funções JS puras e testadas em `src/lib/`.

**Tech Stack:** Vite + React 18 (JavaScript, sem TypeScript), react-router-dom 6, @supabase/supabase-js 2, Vitest + @testing-library/react + jsdom, Supabase CLI (migrations + pgTAP via `supabase test db`), Supabase Edge Function (Deno) com `npm:web-push`, Cloudflare Pages.

**Spec:** `docs/superpowers/specs/2026-12-14-painel-remocoes-design.md`

## Global Constraints

- Somente planos gratuitos. Supabase na região **São Paulo (sa-east-1)**. Frontend na **Cloudflare Pages** (não Vercel Hobby).
- JavaScript puro, sem TypeScript. Visual = CSS do protótipo `docs/Controle de remoções – UPA Zona Noroeste (2).html` (variáveis `--bg --panel --card --ink --mut --line --red --ok --warn`, tema claro/escuro).
- Toda data/hora gravada como `timestamptz`; exibida e digitada em **America/Sao_Paulo**.
- Perfis: `upa`, `prestador`, `gestao` — exatamente estes valores.
- Numeração: `REM-AAAAMMDD-NN` (data de Brasília, NN com 2 dígitos, reinicia por dia), gerada pelo banco.
- Valores padrão em `config`: franquia **400**, limite de atraso **120** min, limite de confirmação **5** min, `gestao_edita_prestador = true`.
- Janela de correção após desfecho: **24 h**.
- Situações (texto exato): `Em andamento`, `Concluída – paciente entregue no destino`, `Negado – retorno à origem`, `Cancelada`.
- Listas fixas (recurso, tipo, motivos de cancelamento) = textos exatos do protótipo.
- Textos de interface em português.
- Nenhum dado de exemplo (REM-EX) em produção.
- **Documentação para manutenção futura (pedido do usuário):** cada arquivo de migration começa com um comentário em português dizendo o que ele cria e por quê; cada arquivo em `src/lib/`, `src/data/` e `src/ui/` começa com um comentário de 1–3 linhas sobre sua responsabilidade; funções SQL e JS exportadas têm comentário curto quando a regra não é óbvia (cite a seção do spec, ex.: `-- spec 5.7`). Task 13 produz `README.md`, `docs/ARQUITETURA.md` e `docs/OPERACAO.md`.

## Review Focus

1. **Solicitação criada às 23:30 de 31/12 em Brasília** (já é 01/01 em UTC) → pertence à competência `AAAA-12` e o número usa a data de Brasília. Teste na Task 2.
2. **UPA salva o formulário enquanto o prestador acabou de gravar a chegada** → o salvamento da UPA não pode apagar o campo do prestador; só os campos alterados são enviados. Teste na Task 8.
3. **Prestador fecha e reabre a aba com solicitações não confirmadas** → contador do título e alerta aparecem já na carga inicial, não só ao chegar evento de tempo real. Teste na Task 9.
4. **Conexão de tempo real cai (Wi-Fi da viatura/UPA)** → ao reconectar, a lista é recarregada inteira. Teste na Task 7.
5. **Campo de data/hora apagado no formulário** → grava `null`, não string vazia (o Postgres rejeitaria e o usuário veria erro genérico). Teste na Task 6.

---

## Estrutura de arquivos

```
package.json, vite.config.js, index.html, .env.example
public/sw.js, public/manifest.webmanifest, public/icon-192.png, public/alerta.mp3, public/alerta-critico.mp3, public/_redirects
src/main.jsx, src/App.jsx                  rotas e guarda por perfil
src/styles.css                             CSS do protótipo
src/lib/campos.js                          grupos de campos, listas fixas, rótulos
src/lib/form.js                            conversão linha <-> formulário, diff
src/lib/alertas.js                         estado de alerta por solicitação
src/lib/trajetos.js                        trajetos, franquia, atrasos
src/lib/indicadores.js                     indicadores da competência
src/lib/csv.js                             exportação CSV
src/lib/tempo.js                           conversão Brasília <-> ISO
src/data/supabase.js                       cliente
src/data/auth.jsx                          AuthProvider, useAuth
src/data/useSolicitacoes.js                carga + realtime
src/data/api.js                            gravações e RPCs
src/data/useNome.js                        "Seu nome" no localStorage
src/ui/Layout.jsx                          cabeçalho + abas (visual do protótipo)
src/ui/Login.jsx
src/ui/Formulario.jsx, src/ui/Historico.jsx
src/ui/Painel.jsx, src/ui/useAlertaSonoro.js
src/ui/Indicadores.jsx, src/ui/Atrasos.jsx
src/ui/Administracao.jsx
src/ui/AtivarAlertas.jsx                   permissão de som + push
supabase/migrations/0001_schema.sql
supabase/migrations/0002_permissoes.sql
supabase/migrations/0003_historico.sql
supabase/migrations/0004_regras.sql
supabase/migrations/0005_push.sql
supabase/seed.sql                          só local: usuários de teste + helpers de teste
supabase/tests/*.sql                       pgTAP
supabase/functions/notificar-prestador/index.ts
tests/*.test.js(x)                         Vitest
```

**Nomes de colunas de `solicitacoes`** (usados em todas as tasks):
`id text pk, sisreg, nome, idade int, hd, recurso, tipo, destino_id int fk, destino_outro, solic, iot bool, dva bool, dva_qual, acomp bool, pront bool, vaga_zero bool, h_vaga, h_cham, h_confirm, viat, h_upa, h_sai, h_dest, h_lib, h_lig, h_cham2, h_confirm2, viat2, h_busca, h_ret, desf, canc_por, h_canc, mot_canc, mot_det, obs, obs_pre, criado_em, criado_por_nome, editado_por_nome, finalizado_em, competencia text 'AAAA-MM', campos_gestao text[] default '{}'`.
Todos os `h_*` são `timestamptz`. A coluna `cancel` do protótipo **não existe**: "Atendimento cancelado? Sim" equivale a `desf = 'Cancelada'`.

**Grupos de campos** (fonte única em `src/lib/campos.js`, espelhada no SQL da Task 3 — se mudar um, mude o outro):
- `CAMPOS_UPA`: sisreg, nome, idade, hd, recurso, tipo, destino_id, destino_outro, solic, iot, dva, dva_qual, acomp, pront, vaga_zero, h_vaga, h_cham, h_lig, h_cham2
- `CAMPOS_PRESTADOR`: viat, h_upa, h_sai, h_dest, h_lib, obs_pre, viat2, h_busca, h_ret
- `CAMPOS_AMBOS`: desf, canc_por, h_canc, mot_canc, mot_det, obs
- Sistema (ninguém grava direto): id, criado_em, criado_por_nome, finalizado_em, competencia, campos_gestao, h_confirm, h_confirm2. `editado_por_nome` é gravável por todos.

---

### Task 1: Estrutura do projeto

**Files:**
- Create: `package.json`, `vite.config.js`, `index.html`, `.env.example`, `.gitignore`, `src/main.jsx`, `src/App.jsx`, `src/styles.css`, `tests/smoke.test.js`, `supabase/config.toml` (via CLI)

**Interfaces:**
- Produces: scripts `npm test` (vitest run), `npm run dev`, `npm run build`; `src/styles.css` com todo o CSS do protótipo; env `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.

- [ ] **Step 1: Verificar pré-requisitos**
Run: `node --version; npx supabase --version; docker --version`
Expected: Node ≥ 22; Supabase CLI responde; Docker responde. **Se Docker não existir** (máquina corporativa): criar um segundo projeto Supabase gratuito "remocoes-dev" (sa-east-1) e, em todas as tasks de banco, trocar `npx supabase db reset` por `npx supabase db push --db-url "$DEV_DB_URL"` + `psql "$DEV_DB_URL" -f supabase/seed.sql`, e `npx supabase test db` por `npx supabase test db --db-url "$DEV_DB_URL"`.

- [ ] **Step 2: Inicializar** — `git init`; `npm create vite@latest . -- --template react` (JS); `npm i @supabase/supabase-js react-router-dom`; `npm i -D vitest jsdom @testing-library/react @testing-library/jest-dom`; `npx supabase init`. Em `vite.config.js`, `test: { environment: 'jsdom', globals: true }`. `.gitignore` inclui `.env`, `node_modules`, `dist`, `supabase/.temp`.

- [ ] **Step 3: Copiar o CSS** — todo conteúdo dos `<style>` do protótipo para `src/styles.css`, na ordem; fontes Inter / Inter Tight via `<link>` no `index.html` (mesmo do protótipo). `App.jsx` renderiza só um `<header>` com "Controle de remoções".

- [ ] **Step 4: Teste de fumaça**
```js
// tests/smoke.test.js
import { render, screen } from '@testing-library/react'
import App from '../src/App.jsx'
test('renderiza título', () => { render(<App/>); expect(screen.getByText(/Controle de remoções/)).toBeTruthy() })
```
Run: `npm test` → Expected: 1 passed. Run: `npm run build` → sem erros.

- [ ] **Step 5: Commit** — `git add -A && git commit -m "estrutura inicial: vite react + supabase"`

---

### Task 2: Esquema do banco, numeração e competência

**Files:**
- Create: `supabase/migrations/0001_schema.sql`, `supabase/seed.sql`, `supabase/tests/01_schema.sql`

**Interfaces:**
- Produces tabelas: `perfis(user_id uuid pk → auth.users, perfil text check in ('upa','prestador','gestao'))`; `config(id int pk check (id=1), gestao_edita_prestador bool default true, franquia int default 400, limite_atraso_min int default 120, limite_confirmacao_min int default 5)` com a linha 1 inserida; `destinos(id serial pk, nome text unique, ativo bool default true)`; `solicitacoes` (colunas acima); `contador_diario(dia date pk, n int)`; `competencias(mes text pk, fechada bool default false, fechada_em timestamptz, fechada_por_nome text)`; `historico` (Task 4 cria).
- Produces trigger `antes_inserir_solicitacao` (BEFORE INSERT): define `criado_em = now()`, `id`, `competencia = to_char(now() at time zone 'America/Sao_Paulo','YYYY-MM')`, `criado_por_nome = editado_por_nome`, `desf` default `'Em andamento'`, e garante linha em `competencias`.
- Produces `seed.sql` (só local): três usuários em `auth.users` com ids fixos `00000000-0000-0000-0000-00000000000{1,2,3}` (upa, prestador, gestao) + `perfis`; schema `tests` com `tests.como(perfil text)` (define `request.jwt.claims` com o `sub` e `role` = `authenticated`, ambos locais à transação) e `tests.sair()` (`reset role`); destinos de exemplo "Hospital A", "Hospital B".

- [ ] **Step 1: Escrever o teste pgTAP** `supabase/tests/01_schema.sql` com `plan(5)`:
  - `id` da primeira solicitação do dia casa `^REM-\d{8}-01$`; a segunda termina em `-02`.
  - Inserção com `now()` simulado em `'2026-12-31 23:30-03'` (use função `numero_do_dia(ts timestamptz)` para testar a regra sem depender do relógio) → id começa com `REM-20261231-` e `competencia_de('2026-12-31 23:30-03') = '2026-12'`.
  - `competencia_de('2027-01-01 00:10-03') = '2027-01'`.
  - Após um insert, existe linha em `competencias` para o mês, com `fechada = false`.
  - `select franquia, limite_atraso_min, limite_confirmacao_min from config` = `400, 120, 5`.
- [ ] **Step 2: Rodar** — `npx supabase start && npx supabase db reset && npx supabase test db` → FAIL (tabelas não existem).
- [ ] **Step 3: Implementar `0001_schema.sql`** — tabelas acima; funções `competencia_de(ts timestamptz) returns text` e `proximo_id(ts timestamptz) returns text` (incrementa `contador_diario` com `insert ... on conflict (dia) do update set n = contador_diario.n + 1 returning n`, que serializa inserts concorrentes); trigger `antes_inserir_solicitacao` usando-as com `now()`. `alter publication supabase_realtime add table solicitacoes;`
- [ ] **Step 4: Rodar** — `npx supabase db reset && npx supabase test db` → PASS.
- [ ] **Step 5: Commit** — `git commit -am "banco: esquema, numeracao e competencia"` (com `git add supabase`).

---

### Task 3: Permissões (RLS + campos por perfil)

**Files:**
- Create: `supabase/migrations/0002_permissoes.sql`, `supabase/tests/02_permissoes.sql`

**Interfaces:**
- Consumes: tabelas e `tests.como` da Task 2.
- Produces: `meu_perfil() returns text` (stable, security definer, lê `perfis` por `auth.uid()`); RLS em todas as tabelas; trigger `checar_campos` (BEFORE UPDATE em `solicitacoes`); setting de sessão `app.sistema = 'on'` que libera colunas de sistema (usado só por funções security definer das Tasks 5).
- Regras:
  - `select` em `solicitacoes`, `destinos`, `config`, `competencias`, `historico`: qualquer usuário com perfil.
  - `insert` em `solicitacoes`: `upa` e `gestao`. Sem `delete` para ninguém.
  - `update` em `solicitacoes`: os três; o trigger decide as colunas: upa → `CAMPOS_UPA ∪ CAMPOS_AMBOS`; prestador → `CAMPOS_PRESTADOR ∪ CAMPOS_AMBOS`; gestao → `CAMPOS_UPA ∪ CAMPOS_AMBOS ∪ (CAMPOS_PRESTADOR se config.gestao_edita_prestador)`; todos → `editado_por_nome`. Coluna de sistema alterada sem `app.sistema` → erro.
  - Gestão alterando campo de `CAMPOS_PRESTADOR` → nome do campo é acrescentado a `campos_gestao` (sem duplicar). Prestador alterando o campo → removido de `campos_gestao`.
  - `editado_por_nome` vazio/nulo em insert ou update → erro `'Informe seu nome'`.
  - `update` em `config`, `destinos`: só gestão.
  - Mensagens de erro em português; usar `raise exception ... using errcode = 'P0001'`.

- [ ] **Step 1: Teste pgTAP** `02_permissoes.sql`, cada item um assert:
  - prestador `insert` → `throws_ok`.
  - upa altera `h_upa` → throws; upa altera `h_cham` → `lives_ok`.
  - prestador altera `nome` → throws; prestador altera `h_upa` → lives; `campos_gestao` continua `{}`.
  - gestão altera `h_upa` → lives e `campos_gestao = '{h_upa}'`; depois prestador altera `h_upa` → `campos_gestao = '{}'`.
  - `update config set gestao_edita_prestador = false` (como gestão); gestão altera `viat` → throws.
  - qualquer perfil altera `competencia` → throws.
  - update com `editado_por_nome = ''` → throws `'Informe seu nome'`.
  - usuário sem linha em `perfis` → `select count(*) from solicitacoes` = 0.
  - delete como gestão → 0 linhas afetadas.
- [ ] **Step 2: Rodar** `npx supabase db reset && npx supabase test db` → FAIL.
- [ ] **Step 3: Implementar `0002_permissoes.sql`** — comparar OLD/NEW via `to_jsonb(OLD) - to_jsonb` por chave dentro de `checar_campos`; listas de colunas como arrays constantes no topo da função.
- [ ] **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** — `"banco: permissoes por perfil e campo"`

---

### Task 4: Histórico de alterações

**Files:**
- Create: `supabase/migrations/0003_historico.sql`, `supabase/tests/03_historico.sql`

**Interfaces:**
- Produces: `historico(id bigserial pk, solicitacao_id text fk, campo text, valor_anterior text, valor_novo text, perfil text, nome text, em timestamptz default now())`; trigger `registrar_historico` AFTER INSERT/UPDATE em `solicitacoes`. Insert gera uma linha `campo = '(criada)'`. Update gera uma linha por coluna alterada, **ignorando** `editado_por_nome` e `campos_gestao`. `perfil = coalesce(meu_perfil(), 'sistema')`, `nome = NEW.editado_por_nome`. Sem insert/update/delete direto por usuários (só o trigger, security definer).

- [ ] **Step 1: Teste** `03_historico.sql`:
  - insert como upa com nome "Ana" → 1 linha `(criada)`, perfil `upa`, nome `Ana`.
  - prestador "Carlos" altera `viat` e `h_upa` em um update → 2 linhas novas, `valor_anterior` nulo, perfil `prestador`, nome `Carlos`.
  - update que só muda `editado_por_nome` → 0 linhas novas.
  - upa tenta `delete from historico` / `update historico` → 0 linhas afetadas.
- [ ] **Step 2: Rodar** → FAIL. **Step 3: Implementar.** **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** — `"banco: historico de alteracoes"`

---

### Task 5: Regras — horários, desfecho, trava de 24 h, competência, RPCs

**Files:**
- Create: `supabase/migrations/0004_regras.sql`, `supabase/tests/04_regras.sql`

**Interfaces:**
- Produces trigger `validar_solicitacao` (BEFORE INSERT/UPDATE, roda depois de `checar_campos` — nomeie para ordem alfabética, ex.: `t1_checar_campos`, `t2_validar`):
  - **Futuro:** qualquer `h_*` > `now() + interval '5 minutes'` → `'Horário no futuro: <campo>'`.
  - **Ordem** (só compara quando ambos preenchidos; erro `'Horário fora de ordem: <a> depois de <b>'`): `h_vaga ≤ h_cham ≤ h_upa ≤ h_sai ≤ h_dest ≤ h_lib ≤ h_lig ≤ h_cham2 ≤ h_busca ≤ h_ret`. `h_confirm`/`h_confirm2` fora da cadeia.
  - **Cancelada** exige `canc_por` e `mot_canc` → `'Informe quem cancelou e o motivo do cancelamento'`.
  - **Ida e volta** (`tipo` começa com `Avaliação` ou `Exame`): `desf` em Concluída/Negado exige `h_ret` → `'Registre o retorno do paciente antes de finalizar'`.
  - `nome` obrigatório em insert.
  - **finalizado_em:** quando `desf` passa de `Em andamento` para outro → `now()`; volta para `Em andamento` → `null`.
  - **Trava 24 h:** se `OLD.finalizado_em < now() - interval '24 hours'` e não `app.sistema` → `'Solicitação encerrada há mais de 24 h. Peça à gestão para reabrir.'`
  - **Competência fechada:** se `competencias.fechada` para `OLD.competencia` e não `app.sistema` → `'Competência fechada'`.
- Produces RPCs (security definer, `set app.sistema = 'on'` local, gravam `editado_por_nome = p_nome`):
  - `confirmar_recebimento(p_id text, p_perna int, p_nome text) returns timestamptz` — só prestador; `p_perna` 1 → `h_confirm`, 2 → `h_confirm2`; só preenche se nulo (idempotente); retorna o valor gravado. Perna 2 exige `h_cham2`.
  - `reabrir_solicitacao(p_id text, p_motivo text, p_nome text)` — só gestão; motivo obrigatório; falha se competência fechada; define `finalizado_em = now()` (nova janela de 24 h); insere em `historico` linha `campo = '(reaberta)'`, `valor_novo = p_motivo`.
  - `fechar_competencia(p_mes text, p_nome text)` / `reabrir_competencia(p_mes text, p_motivo text, p_nome text)` — só gestão; gravam em `historico_competencias(id bigserial, mes, acao text check in ('fechada','reaberta'), motivo, nome, em timestamptz default now())`.
- Para testar a trava sem esperar 24 h: nos testes, ajuste `finalizado_em` diretamente como superusuário (`tests.sair()`) antes de testar como perfil.

- [ ] **Step 1: Teste** `04_regras.sql` — um assert por regra acima: futuro, cada erro de ordem representativo (`h_dest < h_upa`), ordem válida passa; cancelada sem motivo; avaliação concluída sem `h_ret` falha e com `h_ret` passa; `finalizado_em` preenchido ao concluir; com `finalizado_em = now() - 25h` update falha e com `-23h` passa; `reabrir_solicitacao` como upa falha, como gestão sem motivo falha, com motivo libera e gera `(reaberta)` no histórico; `confirmar_recebimento` como upa falha, como prestador grava, segunda chamada devolve o mesmo horário; competência fechada bloqueia update e `reabrir_solicitacao`; `reabrir_competencia` libera e grava em `historico_competencias`.
- [ ] **Step 2: Rodar** → FAIL. **Step 3: Implementar.** **Step 4: Rodar** → PASS (todos os arquivos de teste).
- [ ] **Step 5: Commit** — `"banco: validacoes, trava, competencia e rpcs"`

---

### Task 6: Biblioteca de regras no navegador

**Files:**
- Create: `src/lib/campos.js`, `src/lib/tempo.js`, `src/lib/form.js`, `src/lib/alertas.js`, `src/lib/trajetos.js`, `src/lib/indicadores.js`, `src/lib/csv.js`
- Test: `tests/form.test.js`, `tests/alertas.test.js`, `tests/trajetos.test.js`, `tests/indicadores.test.js`, `tests/csv.test.js`

**Interfaces (produz):**
- `campos.js`: `CAMPOS_UPA, CAMPOS_PRESTADOR, CAMPOS_AMBOS` (arrays, como acima); `RECURSOS, TIPOS, SITUACOES, MOTIVOS_CANCELAMENTO` (textos do protótipo); `ROTULOS` (coluna → rótulo do protótipo, usado no histórico e CSV); `camposEditaveis(perfil, config) → Set<string>`; `ehIdaVolta(tipo) → boolean`.
- `tempo.js`: `paraInputLocal(iso) → 'AAAA-MM-DDTHH:mm'` em Brasília; `deInputLocal(str) → iso | null` ('' → null); `formatarCurto(iso) → 'dd/mm HH:mm'`. Use `Intl.DateTimeFormat` com `timeZone: 'America/Sao_Paulo'` (Brasil sem horário de verão: offset fixo −03:00 é aceitável em `deInputLocal`).
- `form.js`: `linhaParaForm(linha) → objeto de strings`; `formParaLinha(form) → objeto com tipos do banco` (booleans de 'Sim'/'Não', `idade` int, `h_*` via `deInputLocal`, '' → null); `diferenca(original, atual, editaveis) → objeto só com chaves alteradas e editáveis`.
- `alertas.js`: `estadoAlerta(sol, agoraMs, config) → 'ok' | 'aguardando' | 'atrasado' | 'critico'` — para a perna ativa (perna 2 se `h_cham2` preenchido e `h_confirm2` vazio, senão perna 1): se `desf !== 'Em andamento'` ou confirmação feita → `'ok'`; sem confirmação e (`iot` ou `vaga_zero`) → `'critico'`; sem confirmação há ≥ `limite_confirmacao_min` desde `h_cham` (ou `criado_em` se `h_cham` vazio) → `'atrasado'`; senão `'aguardando'`. `pendentesConfirmacao(sols) → number`.
- `trajetos.js`: `trajetos(sol) → [{perna:'ida'|'volta', chamado, chegada}]` (ida: `h_cham→h_upa`; volta só se ida-e-volta e `h_cham2`: `h_cham2→h_busca`); `contaFranquia(sols) → number` (ida conta com `h_upa`, volta com `h_busca`); `atrasos(sols, agoraMs, limiteMin) → [{id, perna, minutos, emAberto}]` (sem chegada: minutos até agora, `emAberto: true`; ignora canceladas sem chegada).
- `indicadores.js`: `calcularIndicadores(sols, config, agoraMs) → { total, concluidas, negadas, canceladas, andamento, tempos:[{rotulo, minutos}], franquia:{executadas, limite, excedentes}, atrasos:number, negadosPorDestino:{}, cancPorMotivo:{}, cancPorResponsavel:{}, porTipo:{} }` — porte de `renderInd()` do protótipo; tempos médios: `Liberação da vaga → chamado`, `Chamado → confirmação do prestador`, `Chamado → ambulância na unidade`, `Ambulância na unidade → destino`, `Ligação do destino → retorno do paciente`. Agrupamento por destino usa o nome do destino ou `destino_outro`. Os `sols` recebidos já são da competência.
- `csv.js`: `paraCSV(linhas, colunas) → string` — separador `;`, BOM `﻿`, aspas em campos com `;`, `"` ou quebra de linha; cabeçalho com `ROTULOS`.

- [ ] **Step 1: Testes** (asserts exatos):
  - `deInputLocal('') === null`; `deInputLocal('2026-12-31T23:30')` → `'2027-01-01T02:30:00.000Z'`; `paraInputLocal('2027-01-01T02:30:00.000Z') === '2026-12-31T23:30'`.
  - `formParaLinha({iot:'Sim', h_upa:'', idade:'67'})` → `{iot:true, h_upa:null, idade:67}`.
  - `diferenca({viat:'A', nome:'X'}, {viat:'A', nome:'Y'}, new Set(['nome','viat']))` → `{nome:'Y'}`; campo alterado mas não editável é omitido.
  - `camposEditaveis('gestao', {gestao_edita_prestador:false}).has('h_upa') === false`; com `true` → `true`; `camposEditaveis('prestador',…).has('nome') === false`.
  - `estadoAlerta`: `iot:true` sem confirmação → `'critico'` mesmo com 0 min; chamado há 4 min → `'aguardando'`; há 5 min → `'atrasado'`; confirmado → `'ok'`; `h_cham2` sem `h_confirm2` após confirmação da ida → avalia a perna 2.
  - `contaFranquia` de [ida e volta com `h_upa` e `h_busca`, transferência com `h_upa`, cancelada sem `h_upa`] === 3.
  - `atrasos` com limite 120: chegada 121 min após chamado → 1 item `minutos:121`; 120 min → nenhum; sem chegada há 130 min → `emAberto:true`.
  - `calcularIndicadores` com 4 solicitações fixas → contagens e `franquia.excedentes = 0` com limite 400; com limite 2 e 3 trajetos → `excedentes = 1`.
  - `paraCSV([{nome:'a;b'}], ['nome'])` começa com `'﻿'` e contém `'"a;b"'`.
- [ ] **Step 2: Rodar** `npm test` → FAIL. **Step 3: Implementar.** **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** — `"regras de tela: campos, alertas, franquia, atrasos, indicadores, csv"`

---

### Task 7: Login, perfis, rotas e dados em tempo real

**Files:**
- Create: `src/data/supabase.js`, `src/data/auth.jsx`, `src/data/useSolicitacoes.js`, `src/data/api.js`, `src/data/useNome.js`, `src/ui/Login.jsx`, `src/ui/Layout.jsx`; Modify: `src/App.jsx`
- Test: `tests/rotas.test.jsx`, `tests/useSolicitacoes.test.jsx`

**Interfaces:**
- `supabase.js`: `export const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY, { auth: { persistSession: true } })`.
- `auth.jsx`: `<AuthProvider>`; `useAuth() → { sessao, perfil: 'upa'|'prestador'|'gestao'|null, carregando, entrar(email, senha), sair() }` (perfil lido de `perfis`).
- `App.jsx`: rotas `/login`, `/upa`, `/prestador`, `/gestao`, `/` → redireciona para `rotaDoPerfil(perfil)`. Exporta `rotaDoPerfil(perfil) → '/upa'|'/prestador'|'/gestao'|'/login'` e `<RotaProtegida perfil="…">` que redireciona para a rota do perfil logado quando diferente, e para `/login` sem sessão.
- Abas por rota (componente `Layout` com o cabeçalho/nav do protótipo): upa → Nova solicitação · Acompanhamento · Indicadores; prestador → Acompanhamento · Indicadores; gestão → Nova solicitação · Acompanhamento · Indicadores · Atrasos · Administração. Cabeçalho mostra perfil e botão Sair (no lugar do seletor de perfil do protótipo).
- `useSolicitacoes(competencia?) → { lista, config, destinos, carregando, erro, recarregar }` — carga inicial (`solicitacoes` ordenadas por `criado_em desc`, + `config`, `destinos`), assina canal realtime `postgres_changes` em `solicitacoes` e aplica insert/update na lista; **ao receber status `SUBSCRIBED` depois de `CHANNEL_ERROR`/`TIMED_OUT`/`CLOSED`, chama `recarregar()`**; também recarrega em `visibilitychange` para visível.
- `api.js`: `criarSolicitacao(campos, nome) → linha`; `atualizarSolicitacao(id, alteracoes, nome) → linha` (envia `{...alteracoes, editado_por_nome: nome}`); `confirmarRecebimento(id, perna, nome)`; `reabrirSolicitacao(id, motivo, nome)`; `fecharCompetencia(mes, nome)`; `reabrirCompetencia(mes, motivo, nome)`; `atualizarConfig(campos)`; `buscarHistorico(id) → linhas`. Todas lançam `Error(mensagem do banco)`.
- `useNome() → [nome, setNome]` com localStorage chave `remocoes-nome`.

- [ ] **Step 1: Testes**
  - `rotaDoPerfil('prestador') === '/prestador'`, `rotaDoPerfil(null) === '/login'`.
  - Renderizando `/upa` com perfil mockado `prestador` (mock de `useAuth`) → redireciona para `/prestador`.
  - `useSolicitacoes` com cliente supabase mockado (`vi.mock('../src/data/supabase.js')`): ao emitir status `CHANNEL_ERROR` e depois `SUBSCRIBED`, `select` de `solicitacoes` é chamado 2 vezes; evento `UPDATE` substitui a linha de mesmo `id`.
- [ ] **Step 2: Rodar** → FAIL. **Step 3: Implementar** (Login.jsx: e-mail + senha, visual de `fieldset` do protótipo, mensagem "E-mail ou senha inválidos"). **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** — `"login, rotas por perfil e dados em tempo real"`

---

### Task 8: Formulário da solicitação e histórico

**Files:**
- Create: `src/ui/Formulario.jsx`, `src/ui/Historico.jsx`
- Test: `tests/formulario.test.jsx`

**Interfaces:**
- Consumes: `camposEditaveis`, `linhaParaForm`, `formParaLinha`, `diferenca`, `ehIdaVolta`, listas de `campos.js`; `api.criarSolicitacao/atualizarSolicitacao/buscarHistorico`; `useNome`.
- Produces: `<Formulario perfil config destinos solicitacao={linha|null} onSalvo={(linha)=>…} />`; `<Historico solicitacaoId />`.
- Comportamento (porte do `<form id="f">` do protótipo, mesmos fieldsets, legendas e "Preenchimento: …"):
  - Campos fora de `camposEditaveis` aparecem com classe `lock` e `disabled`.
  - Prestador sem solicitação aberta vê o aviso do protótipo (`#aviso`) e não o formulário.
  - Novo campo **Vaga zero?** (Sim/Não) em "Paciente e regulação".
  - Destino: `<select>` de `destinos` ativos + "Outro" → mostra `destino_outro`. "Alta para casa" muda o rótulo para "Destino (endereço do paciente)".
  - Bloco de retorno só para ida e volta; "Quais drogas vasoativas" só com DVA = Sim; bloco de cancelamento só com "Atendimento cancelado? Sim", que também define `desf = 'Cancelada'`.
  - Campo **Seu nome** (obrigatório, pré-preenchido por `useNome`) junto ao botão Salvar.
  - Campo do prestador com nome em `campos_gestao` mostra a tag `preenchido pela gestão` (classe `.tag`).
  - Ao salvar uma existente: envia **apenas** `diferenca(original, atual, editaveis)`; nada alterado → mensagem "Nada para salvar". Erro do banco é exibido em `#msg` em vermelho, texto do banco.
  - Ações extras: gestão vê **Reabrir** (pede motivo) quando `finalizado_em` tem mais de 24 h; ninguém vê Salvar quando travada (mostra "Encerrada — somente a gestão pode reabrir").
  - Abaixo do formulário de uma existente: `<Historico>` — tabela "Quando · Quem · Campo · De → Para", com `ROTULOS` e `formatarCurto`.

- [ ] **Step 1: Testes** (com `api` mockado):
  - Perfil `upa` → input `h_upa` está `disabled`; `h_cham` habilitado.
  - Perfil `prestador`, solicitação existente; muda `viat` para "USA-03" e salva → `atualizarSolicitacao` chamado com `('REM-…', {viat:'USA-03'}, 'Carlos')` — **sem** `nome`, `h_cham` ou outros campos.
  - Tipo "Transferência" → bloco de retorno ausente; "Exame (ida e volta)" → presente.
  - Salvar com "Seu nome" vazio → não chama a API e mostra "Informe seu nome".
  - `campos_gestao: ['h_upa']` → texto "preenchido pela gestão" visível.
- [ ] **Step 2: Rodar** → FAIL. **Step 3: Implementar.** **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** — `"formulario por perfil e historico"`

---

### Task 9: Painel de acompanhamento, confirmação e alerta sonoro

**Files:**
- Create: `src/ui/Painel.jsx`, `src/ui/useAlertaSonoro.js`, `src/ui/AtivarAlertas.jsx`, `public/alerta.mp3`, `public/alerta-critico.mp3`
- Test: `tests/painel.test.jsx`

**Interfaces:**
- Consumes: `estadoAlerta`, `pendentesConfirmacao`, `formatarCurto`, `api.confirmarRecebimento`, `useNome`.
- Produces: `<Painel perfil lista config onAbrir={(linha)=>…} />`; `useAlertaSonoro({ ativo, pendentes, critico })` — toca `alerta-critico.mp3` se `critico`, senão `alerta.mp3`, a cada 20 s enquanto `pendentes > 0`; define `document.title = pendentes ? \`(${pendentes}) Remoções\` : 'Remoções'`; `<AtivarAlertas onAtivado>` — botão "Ativar alertas" (necessário para o navegador permitir som), guarda em localStorage `remocoes-alertas=on`.
- Comportamento: tabela/colunas e filtros (busca + situação) do protótipo; recalcula estados a cada 30 s (`setInterval`). Linha `critico`/`atrasado` com borda/fundo vermelho e texto "aguardando confirmação do prestador · N min"; `atrasado` também mostra "Acione o prestador por telefone" (visível para upa e gestão). Prestador vê botão **Recebido** na linha pendente (perna 1 ou 2), que chama `confirmarRecebimento` sem abrir a solicitação. Som e contador só no perfil prestador. Clique na linha → `onAbrir`.

- [ ] **Step 1: Testes** (com relógio fixo `vi.useFakeTimers().setSystemTime(...)`):
  - Lista inicial com 2 solicitações sem confirmação → `document.title === '(2) Remoções'` já no primeiro render, perfil prestador.
  - Linha com `iot:true` sem confirmação tem classe de alerta crítico.
  - Perfil upa, chamado há 6 min sem confirmação → texto "Acione o prestador por telefone" presente; perfil upa não tem botão "Recebido".
  - Clique em "Recebido" (prestador) → `confirmarRecebimento('REM-…', 1, 'Carlos')`.
- [ ] **Step 2: Rodar** → FAIL. **Step 3: Implementar** (sons curtos livres de direitos ou gerados; ≤ 50 KB cada). **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** — `"painel com confirmacao e alertas"`

---

### Task 10: Indicadores e atrasos

**Files:**
- Create: `src/ui/Indicadores.jsx`, `src/ui/Atrasos.jsx`
- Test: `tests/indicadores-ui.test.jsx`

**Interfaces:**
- Consumes: `calcularIndicadores`, `atrasos`, `paraCSV`, `formatarCurto`.
- Produces: `<Indicadores lista config />` — seletor "Competência" (mês, padrão o atual), filtra `lista` por `competencia`, layout de KPIs/barras/franquia do protótipo (`.kpis`, `.box`, `.brow`, `.franq`), com KPI extra "atrasos acima de 2 h" e franquia em **trajetos** ("N de 400 trajetos executados na competência · X excedentes"; texto explicativo: "Cada trajeto conta como uma remoção: ida e volta conta 2."). `<Atrasos lista config />` (só gestão) — tabela Nº · Paciente · Trajeto (ida/volta) · Chamado · Chegada · Tempo, com "em aberto" destacado, e botão "Exportar CSV" (`remocoes-atrasos-AAAA-MM.csv`).

- [ ] **Step 1: Testes** — com 3 trajetos e `config.franquia = 2` → texto "3 de 2 trajetos" e "1 excedentes"; Atrasos com uma ida de 130 min → linha com "2h10".
- [ ] **Step 2: Rodar** → FAIL. **Step 3: Implementar.** **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** — `"indicadores e lista de atrasos"`

---

### Task 11: Administração (gestão)

**Files:**
- Create: `src/ui/Administracao.jsx`
- Test: `tests/administracao.test.jsx`

**Interfaces:**
- Consumes: `api.fecharCompetencia/reabrirCompetencia/atualizarConfig`, `paraCSV`, `ROTULOS`, `supabase` (para buscar `competencias`, `historico` do mês e cadastrar `destinos`).
- Produces: `<Administracao config destinos />` com quatro blocos:
  1. **Competências** — lista meses com estado; "Fechar competência" (confirmação "Depois de fechada, nenhuma solicitação deste mês poderá ser alterada.") e "Reabrir" (motivo obrigatório).
  2. **Gestão preenche campos do prestador** — interruptor ligado a `config.gestao_edita_prestador`.
  3. **Destinos** — adicionar nome, ativar/desativar (sem excluir).
  4. **Exportar** — mês + "Solicitações (CSV)" e "Histórico (CSV)", arquivos `remocoes-AAAA-MM.csv` / `historico-AAAA-MM.csv`.

- [ ] **Step 1: Testes** — "Reabrir" sem motivo não chama `reabrirCompetencia`; desligar o interruptor chama `atualizarConfig({gestao_edita_prestador:false})`.
- [ ] **Step 2: Rodar** → FAIL. **Step 3: Implementar.** **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** — `"administracao: competencias, config, destinos, exportacao"`

---

### Task 12: Notificação no celular (Web Push + PWA)

**Files:**
- Create: `supabase/migrations/0005_push.sql`, `supabase/functions/notificar-prestador/index.ts`, `public/sw.js`, `public/manifest.webmanifest`, `public/icon-192.png`, `supabase/tests/05_push.sql`; Modify: `src/ui/AtivarAlertas.jsx`, `index.html` (link do manifest), `src/main.jsx` (registrar `sw.js`)

**Interfaces:**
- `push_inscricoes(endpoint text pk, p256dh text, auth text, user_id uuid default auth.uid(), criado_em timestamptz default now())`; RLS: o usuário insere/apaga só as próprias; só perfil prestador pode inserir.
- Edge Function `notificar-prestador`: recebe o payload de **Database Webhook** (Supabase Dashboard → Database → Webhooks) em `solicitacoes` INSERT e UPDATE; envia push quando é INSERT, ou UPDATE em que `h_cham2` passou de nulo para preenchido. Corpo da notificação: título `Nova remoção` (ou `Retorno de paciente`), texto `"<id> · <recurso curto> · <destino>"`; se `iot` ou `vaga_zero`: título prefixado `CRÍTICA – `. **Não incluir nome do paciente nem HD na notificação** (aparece na tela bloqueada). Usa `npm:web-push` com secrets `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`; apaga inscrições que retornarem 404/410. Valida um header secreto `x-webhook-secret` = secret `WEBHOOK_SECRET`.
- `sw.js`: evento `push` → `showNotification`; `notificationclick` → abre/foca `/prestador`.
- `AtivarAlertas`: além de liberar o som, pede `Notification.requestPermission()`, faz `pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: VITE_VAPID_PUBLIC_KEY })` e grava em `push_inscricoes`. No iPhone fora do modo app, mostra "No iPhone, adicione este painel à tela de início para receber notificações."

- [ ] **Step 1: Teste pgTAP** `05_push.sql` — upa insere em `push_inscricoes` → throws; prestador insere → lives; prestador não vê inscrição de outro usuário.
- [ ] **Step 2: Rodar** → FAIL. **Step 3: Implementar** migration, SW, manifest e função. Gerar chaves: `npx web-push generate-vapid-keys`.
- [ ] **Step 4: Verificar** — `npx supabase test db` → PASS; `npx supabase functions serve notificar-prestador` e `curl` com payload INSERT de exemplo e header correto → 200; sem header → 401.
- [ ] **Step 5: Commit** — `"notificacao push para o prestador"`

---

### Task 13: Publicação e teste de ponta a ponta

**Files:**
- Create: `public/_redirects` (`/* /index.html 200`), `docs/OPERACAO.md` (como criar/trocar senhas, fechar competência, exportar backup, desligar edição da gestão), `README.md` (o que é o sistema, pré-requisitos, como rodar local, rodar testes, publicar, mapa das pastas), `docs/ARQUITETURA.md` (visão geral com diagrama em texto/mermaid: navegador ↔ Supabase ↔ Edge Function; tabelas e colunas principais; tabela "regra → onde está implementada" cobrindo permissões, histórico, validações, trava 24 h, competência, numeração, alertas, franquia, atrasos; como adicionar um campo novo passo a passo — migration, `campos.js`, lista no trigger `checar_campos`, `ROTULOS`, formulário, teste)

- [ ] **Step 0: Escrever `README.md`, `docs/ARQUITETURA.md`, `docs/OPERACAO.md`** lendo o código real (não o plano) para que reflitam o que foi construído.

- [ ] **Step 1: Projeto Supabase de produção** — criar projeto "remocoes" na região **South America (São Paulo)**; `npx supabase link --project-ref <ref>`; `npx supabase db push` (migrations; **não** rodar `seed.sql`). Inserir destinos reais pela tela de Administração depois.
- [ ] **Step 2: Usuários** — Dashboard → Authentication: criar 3 usuários (e-mails de perfil, ex.: `upa@…`, `prestador@…`, `gestao@…`), desativar cadastro público (Auth → Providers → Email → "Allow new users to sign up" off); `insert into perfis` com os três `user_id`.
- [ ] **Step 3: Push** — `npx supabase secrets set VAPID_PUBLIC_KEY=… VAPID_PRIVATE_KEY=… VAPID_SUBJECT=mailto:… WEBHOOK_SECRET=…`; `npx supabase functions deploy notificar-prestador --no-verify-jwt`; criar Database Webhook em `solicitacoes` (INSERT, UPDATE) → URL da função, header `x-webhook-secret`.
- [ ] **Step 4: Cloudflare Pages** — conectar o repositório (ou `npx wrangler pages deploy dist`), build `npm run build`, saída `dist`, variáveis `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_VAPID_PUBLIC_KEY`.
- [ ] **Step 5: Roteiro manual** (dois aparelhos: computador = UPA, celular Android = prestador). Cada item deve acontecer:
  1. UPA cria solicitação comum → aparece no celular em < 5 s, com som, título "(1) Remoções" e notificação push.
  2. Sem confirmar por 5 min → linha vermelha na UPA com "Acione o prestador por telefone".
  3. Nova solicitação com IOT = Sim → vermelha imediatamente e som crítico.
  4. Prestador clica Recebido → some o alerta nos dois aparelhos.
  5. Prestador grava viatura e chegada; UPA vê sem recarregar; histórico mostra "Prestador (nome)".
  6. Gestão grava `h_dest` → tag "preenchido pela gestão" aparece para o prestador.
  7. Horário de chegada no destino anterior à saída → mensagem "Horário fora de ordem".
  8. Exame ida e volta: tentar concluir sem retorno → bloqueado; com retorno → indicadores contam 2 trajetos.
  9. Fechar a competência → editar solicitação do mês é recusado; reabrir com motivo libera.
  10. Abrir `/gestao` logado como prestador → volta para `/prestador`. Acessar o site sem login → tela de login.
- [ ] **Step 6: Commit** — `"publicacao e guia de operacao"`
