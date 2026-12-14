# Painel de Remoções – UPA Zona Noroeste · Design

Data: 2026-12-14
Base: protótipo `docs/Controle de remoções – UPA Zona Noroeste (2).html`

## 1. Intenção e porquê

Hoje a UPA aciona o prestador de ambulância por um grupo de WhatsApp. O sistema **substitui esse acionamento** e passa a ser a **central de todos os dados das remoções**: a UPA abre a solicitação, o prestador vê e registra a execução, e a gestão acompanha e mede (tempos, franquia contratual, negados, cancelamentos). Os dados servem também de base para cobrança da franquia e de atrasos, então precisam ser confiáveis e rastreáveis.

Quem mantém o sistema: a própria TI (uma pessoa), que conhece JavaScript.

## 2. Objetivos, não-objetivos, anti-objetivos

**Objetivos**
- UPA, prestador e gestão veem as mesmas solicitações, em tempo real.
- Cada perfil edita apenas o que é de sua responsabilidade.
- Toda alteração fica registrada (quando, perfil, nome da pessoa, valor antes/depois).
- O prestador é avisado de solicitação nova sem depender de WhatsApp, e a UPA sabe se ele viu.
- Indicadores do protótipo disponíveis para todos os perfis.
- Custo zero no início.

**Não-objetivos (agora)**
- Conversa/chat dentro da solicitação.
- Avisos por WhatsApp ou SMS.
- Login individual por pessoa (fica possível no futuro sem refazer).
- Backup automático (quando houver orçamento).

**Anti-objetivos** (seria fracasso mesmo funcionando)
- Uma solicitação nova passar despercebida pelo prestador sem que a UPA perceba.
- Dados de pacientes acessíveis sem senha.
- Horários alteráveis sem rastro, ou números de uma competência mudando depois de fechada.
- Um sistema que a TI sozinha não consegue manter.

## 3. Restrições

- Sem orçamento: apenas planos gratuitos.
- Dados de saúde identificáveis (LGPD): banco na região São Paulo, acesso só com login.
- Volume: ~400 remoções/mês, poucos usuários simultâneos.
- Layout: manter o visual do protótipo (o CSS dele é a base).
- Supabase gratuito pausa após 7 dias sem acesso (sem impacto com uso diário).

## 4. Abordagens consideradas

| Abordagem | Prós | Contras |
|---|---|---|
| **A) React (navegador) + Supabase direto** ✅ escolhida | Sem servidor próprio; tempo real e login prontos; permissões no banco (RLS) | Parte das regras em SQL/Postgres |
| B) React + API Node própria + Postgres gratuito | Regras numa linguagem só | Servidores gratuitos "dormem" (30–50 s para acordar), tempo real feito à mão, mais código |
| C) Firebase | Tempo real excelente | Banco não relacional dificulta indicadores, histórico por campo e permissão por campo |

Escolhida **A** pelo usuário: Supabase + React, em JavaScript, mantendo o layout do protótipo.

## 5. Decisões tomadas

### 5.1 Stack e hospedagem
- **Frontend:** React + Vite, **JavaScript** (sem TypeScript), CSS reaproveitado do protótipo (mesmas variáveis, tema claro/escuro, componentes visuais).
- **Backend:** Supabase (Postgres, Auth, Realtime, RLS, triggers), projeto na região **São Paulo (sa-east-1)**.
- **Hospedagem do frontend:** Cloudflare Pages (gratuito, permite uso não pessoal). Não usar Vercel Hobby (termos restringem a uso pessoal não comercial).

### 5.2 Perfis, login e telas
- **Três contas no Supabase Auth**, uma por perfil: UPA, Prestador, Gestão. O perfil fica associado à conta (ex.: tabela `perfis` ou metadados do usuário), e é ele que as regras do banco consultam.
- Sessão **persistente** no aparelho (digita a senha uma vez).
- **Campo "Seu nome"** obrigatório para salvar; lembrado no aparelho (localStorage) e enviado em cada gravação para o histórico.
- **Rotas:** `/upa`, `/prestador`, `/gestao`, cada uma exige login do perfil correspondente.

**Matriz de acesso**

| Perfil | Formulário UPA | Painel de solicitações | Campos do prestador | Indicadores |
|---|---|---|---|---|
| UPA | cria e edita | vê | só vê | vê |
| Prestador | só vê (não cria) | vê | edita | vê |
| Gestão | cria e edita | vê | **edita, marcado** (desligável) | vê |

- **Gestão editando campos do prestador:** permitido durante a transição. Todo campo do prestador gravado pela gestão recebe marca visível "preenchido pela gestão". Uma **configuração** (linha numa tabela `config`) liga/desliga essa permissão; com ela desligada, a gestão só visualiza esses campos. A regra vale no banco (RLS/trigger), não só na tela.

### 5.3 Responsabilidade por campo (do protótipo)
- **UPA:** `sisreg, nome, idade, hd, recurso, tipo, destino, solic, iot, dva, dvaQual, acomp, pront, hVaga, hCham`, **novo `vaga_zero`**, e no retorno de avaliação/exame `hLig` (destino ligou) e `hCham2` (nova solicitação do retorno).
- **Prestador:** `viat, hUpa, hSai, hDest, hLib, obsPre`; no retorno `viat2, hBusca, hRet`; **novo `hConfirm`** (confirmação de recebimento).
- **Ambos (UPA e prestador):** desfecho: `desf, cancel, cancPor, hCanc, motCanc, motDet, obs`.
- Regras do protótipo mantidas: bloco de retorno só para "Avaliação"/"Exame (ida e volta)"; "Alta para casa" muda rótulo do destino para endereço; cancelada exige `cancPor` e `motCanc`; "Quais drogas vasoativas" só aparece com DVA = Sim; nome do paciente obrigatório.

### 5.4 Situações
- Em andamento · Concluída – paciente entregue no destino · Negado – retorno à origem · Cancelada (como no protótipo).
- Estado derivado para a tela: **"aguardando confirmação do prestador"** enquanto `hConfirm` estiver vazio e a situação for Em andamento.

### 5.5 Aviso ao prestador e confirmação de recebimento
- Painel atualiza em tempo real (Supabase Realtime) para todos os perfis.
- Painel do prestador: **aviso sonoro** e contador no título da aba (ex.: "(2) Remoções") para solicitações não confirmadas; o som se repete até a confirmação.
- **Notificação no celular** (Web Push, gratuito): funciona bem no Android; no iPhone apenas com o painel adicionado à tela inicial (PWA).
- Botão **"Recebido"** no painel do prestador grava `hConfirm` (horário do servidor).
- **Criticidade:**
  - `iot = Sim` **ou** `vaga_zero = Sim` → linha **vermelha imediatamente** para todos, com som diferente e insistente no prestador.
  - Demais → vermelha se não confirmada em **5 minutos** após a abertura, com aviso para a UPA/gestão "acione o prestador por telefone".
  - Droga vasoativa sem IOT **não** é crítica imediata (decisão de Claude, ajustável).
- **Transição:** nas primeiras semanas o grupo de WhatsApp continua só como reserva ("entrou solicitação no sistema"). Fora do sistema.

### 5.6 Armazenamento
- **`solicitacoes`**: uma linha por remoção, com os campos acima, mais `criado_em`, `criado_por_nome`, `finalizado_em`, e marcação de quais campos do prestador foram gravados pela gestão.
- **`historico`**: uma linha por campo alterado: solicitação, campo, valor anterior, valor novo, perfil, nome, horário. Gravada por **trigger no banco** (não pelo frontend), para não poder ser contornada. Visível dentro da solicitação para quem pode abri-la.
- **Número da solicitação** `REM-AAAAMMDD-NN` gerado pelo banco (sem colisão entre usuários).
- **Destinos** em tabela cadastrada (`destinos`), com opção "Outro" + texto. Garante agrupamento correto em "negados por destino".
- **Listas fixas** (recurso, tipo, situação, motivos de cancelamento): as mesmas do protótipo.
- **Horários** gravados como data/hora com fuso (`timestamptz`), exibidos em horário de Brasília.
- **Exportar planilha (CSV/XLSX)** das solicitações e do histórico na tela da gestão, como backup manual.

### 5.7 Travamento após desfecho
- Ao virar Concluída, Negada ou Cancelada, registra `finalizado_em`.
- UPA e prestador podem corrigir **até 24 h** depois de `finalizado_em`; depois disso a solicitação trava.
- Só a **gestão reabre**, informando **motivo obrigatório**, que entra no histórico. Regra aplicada no banco.

### 5.8 Competência (mês) e fechamento
- O mês de uma solicitação é definido por **`criado_em`** (abertura no sistema, gravado pelo banco, não editável). Não usar `hCham`.
- A gestão **fecha a competência** com um botão. Fechada, nenhuma solicitação daquele mês pode ser alterada nem reaberta, por nenhum perfil (inclusive a janela de 24 h é cortada pelo fechamento).
- A gestão pode **reabrir a competência** informando motivo obrigatório, registrado em histórico. Precisa de uma tabela de competências com estado (aberta/fechada) e histórico de fechamentos/reaberturas; a checagem é feita no banco.

### 5.9 Ida e volta (Avaliação / Exame)
- O chamado de retorno (`hCham2`) tem **os mesmos avisos** do chamado de ida: som, push, botão "Recebido" com **confirmação própria (`hConfirm2`)**, regra dos 5 min e criticidade. *(decisão de Claude)*
- A solicitação de ida e volta **só pode ser finalizada após o retorno** do paciente (`hRet`), exceto quando cancelada ou quando o desfecho dispensa retorno; assim a trava de 24 h não bloqueia os campos da volta. *(decisão de Claude)*
- **Franquia:** cada trajeto conta como uma remoção. Ida conta com `hUpa` registrado; volta conta com `hBusca` (chegada da ambulância ao destino no retorno) registrado. Ida e volta completas = **2 remoções**.

### 5.10 Atrasos
- Limite contratual: **2 horas**.
- Medido de **solicitação do chamado → chegada da ambulância** (`hCham → hUpa` na ida; `hCham2 → hBusca` na volta). *(decisão de Claude sobre qual intervalo; confirmar com o contrato)*
- Gestão tem uma **lista de atrasos** (trajetos acima de 2 h) por competência, com exportação. Trajeto sem chegada registrada e com mais de 2 h desde o chamado aparece como atraso em aberto.
- **Validação de horários no banco:** sem horário no futuro e em ordem coerente (vaga ≤ chamado ≤ chegada na UPA ≤ saída ≤ chegada ao destino ≤ liberação; idem no retorno). *(decisão de Claude)*

### 5.11 Indicadores
Mesmos do protótipo, por competência (mês): KPIs (total, concluídas, negadas, canceladas, em andamento), tempos médios (vaga→chamado, chamado→chegada, chegada→destino, ligação do destino→retorno) **mais chamado→confirmação**, franquia de **400 trajetos** (regra da 5.9), **quantidade de atrasos** (5.10), negados por destino, desfechos, cancelamentos por motivo e por responsável, solicitações por tipo. Visíveis aos três perfis.

## 6. Deixado para quem constrói
- Estrutura de pastas, componentes e roteamento do React.
- Modelagem exata das tabelas, nomes de colunas, políticas RLS e funções SQL.
- Como guardar e consultar a marcação "preenchido pela gestão".
- Implementação do Web Push/PWA e do som (respeitando o bloqueio de autoplay dos navegadores: exigir um clique inicial para "ativar alertas").
- Cálculo dos indicadores no banco (views/funções) ou no navegador.
- Como o frontend envia o "Seu nome" ao banco para o trigger do histórico.
- Valor de franquia (400), limite de atraso (2 h) e tempo de 5 min configuráveis ou fixos.
- Dados de exemplo (REM-EX) do protótipo não vão para produção.
