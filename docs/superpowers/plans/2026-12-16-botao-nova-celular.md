# Botão "+" para nova solicitação no celular — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** No celular, UPA e gestão abrem no Acompanhamento, sem a aba "Nova solicitação", com um botão "+" que abre o formulário novo e volta à lista ao salvar.

**Architecture:** Um hook `useCelular()` (matchMedia `(max-width:640px)`, ouvindo mudanças) decide no `Layout` quais abas mostrar, se o "+" aparece e o que acontece ao salvar uma nova solicitação. Computador e prestador inalterados.

**Tech Stack:** React 19 + Vite, Vitest + Testing Library (jsdom), CSS puro (src/styles.css).

**Spec:** `docs/superpowers/specs/2026-12-16-botao-nova-celular-design.md`

## Global Constraints

- Limite de celular: `(max-width:640px)` — o mesmo das media queries existentes em `src/styles.css`.
- Sem `matchMedia` (jsdom, navegador antigo) = computador: comportamento atual intacto.
- Computador e prestador: nenhuma mudança visível.
- Botão: rótulo acessível "Nova solicitação", ≥ 56 px, cores da marca com contraste AA, respeita `env(safe-area-inset-bottom)`/`-right`.
- Mensagem após salvar: `"<id> salva."`, com `role="status"`, some após ~4 s.
- Textos e comentários em português, no estilo dos arquivos vizinhos (cabeçalho explicando o porquê).
- Commits com arquivos listados explicitamente (nunca `git commit -a`), terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Nunca trocar de branch.

## Review Focus

- Girar o tablet/janela de computador para celular com "Nova solicitação" ativa → cai no Acompanhamento, sem tela em branco.
- Erro ao salvar pelo "+" → continua no formulário com a mensagem (não volta à lista).
- "+" não pode aparecer sobre um formulário aberto (novo ou existente).
- Último cartão da lista não fica escondido atrás do botão.
- Editar solicitação existente no celular continua igual (salvar não fecha o formulário).

---

### Task 1: Acompanhamento como início no celular, com botão "+"

**Files:**
- Create: `src/ui/useCelular.js`
- Modify: `src/ui/Layout.jsx`, `src/styles.css`
- Test: `tests/layout-celular.test.jsx`

**Interfaces:**
- Produces: `useCelular(): boolean` (`src/ui/useCelular.js`) — `true` quando `matchMedia('(max-width:640px)').matches`; reage a `change`; `false` sem `matchMedia`.
- Consumes: `Formulario({ perfil, config, destinos, solicitacao, onSalvo })` — `onSalvo(linha)` é chamado só após gravar com sucesso (`linha.id`).

Comportamento no `Layout` (celular e perfil com "Nova solicitação"):
- Abas = `ABAS_POR_PERFIL[perfil]` sem "Nova solicitação"; aba ativa inválida para a largura atual → primeira aba disponível.
- Estado `criando`: o "+" (`<button className="fab" aria-label="Nova solicitação">`) põe `criando = true`, limpa `aberta`; com `criando`, renderiza "← Voltar à lista" (volta à lista) + `<Formulario solicitacao={null} …>` cujo `onSalvo(linha)` faz `criando = false`, aba "Acompanhamento" e mostra `<p role="status" className="salvo">{linha.id} salva.</p>` por 4 s.
- "+" só aparece com `!aberta && !criando`. Trocar de aba fecha `criando`.
- `ABAS_POR_PERFIL` exportado continua igual (computador).

- [ ] **Step 1: Escrever `tests/layout-celular.test.jsx`** (mocks como em `tests/rotas.test.jsx`; `Formulario` mockado com um botão "Salvar" que chama `onSalvo({ id: 'REM-1' })` e outro que não chama — simula erro; `window.matchMedia` stubado). Testes:
  - celular, upa: sem aba "Nova solicitação"; aba "Acompanhamento" selecionada; botão "Nova solicitação" visível.
  - celular, gestao: idem, abas restantes Acompanhamento, Indicadores, Atrasos, Administração.
  - celular, prestador: sem botão "Nova solicitação".
  - computador (matches false) e sem `matchMedia`: aba "Nova solicitação" presente e selecionada para upa; sem botão "+".
  - clicar "+" → formulário novo e "← Voltar à lista" aparecem, "+" some; "Voltar à lista" retorna à lista.
  - salvar pelo "+" → volta ao Acompanhamento, mostra status "REM-1 salva.", "+" reaparece; com timers falsos, o status some após 4 s.
  - salvar sem sucesso (onSalvo não chamado) → continua no formulário.
  - `change` do matchMedia de computador→celular com "Nova solicitação" ativa → Acompanhamento selecionado.
- [ ] **Step 2: Rodar `npx vitest run tests/layout-celular.test.jsx`** — Esperado: FAIL.
- [ ] **Step 3: Implementar `useCelular.js` e as mudanças no `Layout.jsx`** (comentários de cabeçalho atualizados).
- [ ] **Step 4: CSS em `src/styles.css`**: `.fab` fixo (`right`/`bottom` 16 px + safe-area), 56 px, redondo, verde da marca com "+" escuro (contraste AA), sombra, foco visível; `.salvo` no estilo de aviso existente; no celular, espaço inferior no `main` para o botão não cobrir o último cartão.
- [ ] **Step 5: Rodar `npm test` e `npm run build`** — Esperado: tudo verde, build OK.
- [ ] **Step 6: Commit**: `feat(celular): acompanhamento como início e botão + para nova solicitação`.
