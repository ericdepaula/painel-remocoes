# Arquitetura

## Visão geral

```mermaid
flowchart LR
  subgraph Navegador
    SPA[React SPA<br/>src/ui + src/data]
    SW[Service Worker<br/>public/sw.js]
  end
  subgraph Supabase
    AUTH[Auth]
    REST[PostgREST]
    RT[Realtime]
    subgraph PG[Postgres]
      TR[RLS + triggers<br/>checar_campos, validar, historico]
      RPC[RPCs<br/>confirmar_recebimento, reabrir_*, fechar_*]
      NET[pg_net + Vault]
    end
    EF[Edge Function<br/>notificar-prestador]
  end
  PUSH[Servico de push<br/>do navegador]
  SPA -->|login| AUTH
  SPA -->|insert/update/select/rpc| REST --> TR
  REST --> RPC
  RT -->|mudancas em solicitacoes| SPA
  TR -->|AFTER INSERT/UPDATE| NET -->|POST + x-webhook-secret| EF
  EF -->|Web Push VAPID| PUSH --> SW
```

O frontend fala **direto** com o Supabase (sem servidor próprio). Quem decide o que pode ser
gravado é o banco: um cliente que chame a API sem passar pela tela recebe as mesmas recusas.
O frontend envia só os campos alterados e mostra a mensagem de erro do banco (já em português).

## Tabelas

| Tabela | Colunas principais |
|---|---|
| `perfis` | `user_id` (auth.users), `perfil` (`upa`/`prestador`/`gestao`). Sem linha aqui o usuário não acessa nada. |
| `config` | Linha única `id=1`: `gestao_edita_prestador` (true; só muda pelo SQL Editor, 0011), `franquia` (400), `limite_vaga_zero_min` (30), `limite_vaga_uti_min` (60), `limite_atraso_min` (120, demais), `limite_confirmacao_min` (5). |
| `destinos` | `id`, `nome`, `ativo` (desativa-se, não se apaga). |
| `competencias` | `mes` ('AAAA-MM'), `fechada`, `fechada_em`, `fechada_por_nome`, `franquia` (congelada no 1º fechamento; null = mês aberto, usa `config.franquia`). |
| `historico_competencias` | Fechamentos/reaberturas: `mes`, `acao`, `motivo`, `nome`, `em`. |
| `contador_diario` | `dia`, `n`: só o banco escreve (numeração). |
| `solicitacoes` | `id` (REM-AAAAMMDD-NN), campos da UPA, do prestador, retorno (`h_lig`, `h_cham2`, `h_confirm2`, `viat2`, `h_busca`, `h_sai2`, `h_ret`, `h_lib2`), desfecho (`desf`, `canc_por`, `h_canc`, `mot_canc`, `mot_det`, `obs`), sistema (`criado_em`, `criado_por_nome`, `editado_por_nome`, `finalizado_em`, `competencia`, `campos_gestao`). Todo `h_*` é `timestamptz`. `idade` é **texto** ("8 meses", "67 anos") e `data_nascimento` é `date` (0014). `exame` é texto e `exame_em` é `timestamptz` sem prefixo `h_` de propósito: pode ser no futuro e fica fora das regras de horário (0015). `peso` é `numeric(4,1)` entre 0 e 400, opcional (0016). |
| `historico` | Uma linha por campo alterado: `solicitacao_id`, `campo`, `valor_anterior`, `valor_novo`, `perfil`, `nome`, `em`. |
| `push_inscricoes` | `endpoint`, `p256dh`, `auth`, `user_id`, `modo` (`todas`/`essencial`, padrão `todas`): um aparelho de qualquer perfil por linha. Sem INSERT direto: só pela RPC `registrar_push` (0007). |

"Atendimento cancelado" é `desf = 'Cancelada'` (não existe coluna `cancel`). Toda data/hora é
gravada em `timestamptz` e exibida/digitada em America/Sao_Paulo (`src/lib/tempo.js`).

## Regra → onde está implementada

| Regra | Onde |
|---|---|
| Quem vê o quê (RLS), quem cria solicitação (UPA e gestão), ninguém apaga | `0002_permissoes.sql` (policies; sem policy de delete) + `revoke` na 0003 |
| Permissão por perfil e por campo (UPA, prestador, gestão; gestão só edita campos do prestador se `config.gestao_edita_prestador`) | `0002`: `checar_campos()` (trigger `t1_checar_campos`) e `checar_campos_insert()`; espelho no front em `src/lib/campos.js` (`camposEditaveis`) |
| `campos_gestao` ("preenchido pela gestão"): gestão acrescenta, prestador remove, cliente não controla | `0002`: `checar_campos()` |
| Campos de sistema só mudam via `app.sistema='on'` (RPCs) | `0002` (`checar_campos`) + `0004` (RPCs) |
| Histórico de alterações (linha por campo, `(criada)`, `(reaberta)`) | `0003`: `registrar_historico()`; `(reaberta)` na RPC `reabrir_solicitacao` (0004) |
| Horário no futuro (tolerância 5 min), ordem dos horários, cancelamento exige quem/motivo, ida e volta só finaliza com `h_ret` (exceção abaixo), nome do paciente obrigatório | `0004`: `validar_solicitacao()` (`t2_validar`, `t2_validar_insert`); versão atual na `0006` |
| Ida e volta (Avaliação/Exame) em que o paciente **ficou no destino** (ex.: internado): "Concluída – paciente entregue no destino" finaliza sem `h_ret` **só se** "Observações sobre o desfecho" (`obs`) estiver preenchida; "Negado – retorno à origem" sempre exige `h_ret` (spec 5.9, "desfecho que dispensa retorno") | `0006`: `validar_solicitacao()` (regra 2d); dica no bloco de retorno de `src/ui/Formulario.jsx` |
| `desf` / `finalizado_em` (preenchido ao sair de "Em andamento", zerado ao voltar) | `0004`: `validar_solicitacao()` |
| Trava de 24 h após o desfecho (só gestão destrava, via `reabrir_solicitacao`) | `0004`: `validar_solicitacao()` |
| Competência fechada: não altera, não cria, não reabre solicitação; só fecha mês já encerrado; reabrir competência exige motivo | `0004`: `validar_solicitacao()`, `fechar_competencia`, `reabrir_competencia` |
| "Nova" é só da tela: `desf` "Em andamento" sem `h_confirm` nem campo do prestador; alertas, push e fechamento usam `desf` | `src/lib/situacao.js` |
| Não fecha competência com solicitação "Em andamento" (o alerta do prestador ficaria tocando sem ter como finalizar); a mensagem lista os números | `0006`: `fechar_competencia` (mensagem exibida em `Administracao.jsx`) |
| Numeração `REM-AAAAMMDD-NN` e competência pela data de Brasília | `0001`: `proximo_id()`, `competencia_de()`, trigger `antes_inserir_solicitacao` |
| RPCs (`confirmar_recebimento`, `reabrir_solicitacao`, `fechar_competencia`, `reabrir_competencia`) | `0004`; chamadas em `src/data/api.js` |
| Alertas e criticidade (aguardando / atrasado / crítico: IOT ou vaga zero) | `src/lib/alertas.js` (`estadoAlerta`); recalculado a cada 30 s em `src/ui/Painel.jsx`; som em `useAlertaSonoro.js` |
| Franquia (trajetos com chegada) e atrasos (só a ida, limite pelo tipo de vaga) | `src/lib/trajetos.js` (`contaFranquia`, `limiteAtraso`, `atrasos`) |
| `tipo_vaga` é o que se escolhe; `vaga_zero` é calculada dela e alimenta alertas e push | `0012`: `sincronizar_vaga()` (trigger `t0_sincronizar_vaga`); `tipoVaga` em `src/lib/campos.js` |
| Conta com nome assina sozinha; sem nome vale o "Seu nome" | `0013`: `perfis.nome`, `nome_da_conta()`, trigger `a0_nome_da_conta` (solicitacoes, historico, competencias, historico_competencias); `useNome` em `src/data/useNome.js` |
| Data de nascimento (opcional, nunca no futuro) e idade em texto. Com a data, a tela calcula a idade ("12 dias", "8 meses", "1 ano e 4 meses", "67 anos") e trava o campo Idade; em solicitação já existente o cálculo vai até `criado_em` (idade no dia da remoção). Sem a data, a idade é digitada; só o número vira "N anos" | `0014` (coluna, check da data, `checar_campos`); `src/lib/idade.js` (`idadePorNascimento`, `dataBR`); `Formulario.jsx`; `formParaLinha` em `src/lib/form.js` |
| Exame: no tipo "Exame (ida e volta)" a tela mostra `exame` (texto livre, obrigatório só na solicitação nova) e `exame_em` (opcional, aceita futuro). Trocar o tipo apaga os dois. Aparecem na lista (embaixo do tipo), no CSV, no histórico e no push | `0015` (colunas, `checar_campos`); `ehExame` em `src/lib/campos.js`; `Formulario.jsx`; `Painel.jsx`; `ehData` em `src/lib/form.js` e `src/lib/exportacao.js` |
| Peso (kg), opcional: digitado com vírgula, gravado como número; fora de 0,1–400 a tela pinta de vermelho e o banco recusa. Mostrado com vírgula no formulário, CSV e histórico | `0016` (coluna com `check`, `checar_campos`); `kgBR` em `src/lib/campos.js`; `form.js`; `Formulario.jsx` |
| Depois de salvar, volta ao Acompanhamento (todos os perfis, computador e celular); com erro, fica no formulário. Avisos de ação (salvo, erro, nada para salvar, Administração, "Recebido") são popups no canto: todos somem em 4 s, × fecha, no máximo 4 na tela, o mesmo texto não empilha. Ao salvar, o botão trava ("Salvando…") e os obrigatórios vazios ficam em vermelho. Falha ao carregar a lista mostra um cartão no centro (`src/ui/SemRede.jsx`) | `src/ui/Popups.jsx` (`popup()`, montado no `Layout.jsx`); `voltarAoAcompanhamento` em `src/ui/Layout.jsx` |
| Indicadores da competência | `src/lib/indicadores.js` (tela `Indicadores.jsx`); dados do mês por `src/data/useSolicitacoesDoMes.js` (abaixo) |
| Exportação CSV | `src/lib/exportacao.js`, `csv.js` (tela `Administracao.jsx`) |
| Tempo real e recarga ao reconectar | `src/data/useSolicitacoes.js` |
| Lista do painel (Acompanhamento e alertas) = só "Em andamento" + finalizadas nos últimos **35 dias** (`DIAS_PAINEL`), paginada de 1000 em 1000. O PostgREST corta respostas em 1000 linhas: carregar a tabela inteira truncaria os números em silêncio e pesaria no 4G do prestador | `src/data/useSolicitacoes.js` (`DIAS_PAINEL`), `api.buscarSolicitacoesDoPainel` |
| Indicadores e Atrasos buscam a **competência inteira** no banco (paginado, `api.buscarSolicitacoesDoMes`) e sobrepõem as linhas do mesmo mês da lista do painel (tempo real; a mais nova prevalece) | `src/data/useSolicitacoesDoMes.js` (`mesclarDoMes`) |
| Central de notificações (sino) | `src/lib/avisos.js` (regras), `src/ui/Notificacoes.jsx` (sino), `buscarAvisos` em `src/data/api.js`; sem tabela nova: lê o `historico` |
| Push no celular | `0005_push.sql` (`push_inscricoes`, gatilho `t3_notificar_prestador`), `0006` e `0007_push_todos_perfis.sql` (`modo`, RPC `registrar_push`, `push_evento`; função `notificar_prestador` reescrita), `supabase/functions/notificar-prestador` (`mensagem.ts`, `index.ts`), `src/data/push.js`, `src/ui/AtivarAlertas.jsx`, `public/sw.js` |
| Proteção de rotas por perfil | `src/App.jsx` (`RotaProtegida`) — conveniência; a segurança real é a RLS |
| Leitura do perfil: uma vez por usuário (não a cada renovação do token); falha de rede mantém o perfil e tenta de novo (1 s, 2 s… até 30 s) com aviso na tela; só "consulta ok e sem linha em `perfis`" mostra "Conta sem perfil" + Sair | `src/data/auth.jsx` (`AuthProvider`), `src/App.jsx` (`Carregando`, `SemPerfil`) |

## Regras de ouro (leia antes de mexer)

1. **Grupos de campos em dois lugares.** `CAMPOS_UPA`, `CAMPOS_PRESTADOR` e `CAMPOS_AMBOS` existem em
   `src/lib/campos.js` **e** nas listas de `checar_campos()` / `checar_campos_insert()` (versões atuais:
   `checar_campos` na 0016, `checar_campos_insert` na 0012; copie sempre a versão mais recente). Os rótulos usados nas mensagens de `validar_solicitacao()` (0004) espelham `ROTULOS`.
   Mudou um, mude o outro.
2. **Toda atualização precisa enviar `editado_por_nome`.** `api.js` já faz. O banco não distingue "campo
   omitido" de "campo igual", então sem esse campo `checar_campos` recusa ("Informe seu nome") e o histórico
   perderia o autor. Quem escrever SQL manual em `solicitacoes` deve incluí-lo.
3. **`app.sistema` só com `set_config('app.sistema','on',true)`** (o `true` = local à transação), nunca em nível de
   sessão: o pool de conexões do Supabase vazaria o "modo sistema" para outros clientes. Desligue logo após o update.
4. **Nunca edite uma migration já aplicada.** Crie uma nova (`0006_...`) e use `create or replace function`
   (foi assim que a 0003 corrigiu a função da 0002).
5. Triggers do mesmo evento disparam em ordem alfabética: `t1_` (permissões) → `t2_` (validação) → `t3_` (push).

## Como adicionar um campo novo (passo a passo)

Exemplo: `placa_apoio` (texto, preenchido pelo prestador).

1. **Migration nova** `supabase/migrations/0006_placa_apoio.sql` com comentário inicial em português:
   `alter table public.solicitacoes add column placa_apoio text;`
2. **`src/lib/campos.js`**: coloque a coluna no grupo certo (`CAMPOS_UPA`, `CAMPOS_PRESTADOR` ou `CAMPOS_AMBOS`)
   e um rótulo em `ROTULOS` (o rótulo alimenta histórico e CSV).
3. **`checar_campos()`**: na mesma migration 0006, reescreva com `create or replace function public.checar_campos()`
   copiando a versão mais recente (hoje a da 0016) e acrescentando a coluna na lista do grupo. Se o campo for do
   prestador, faça o mesmo com `checar_campos_insert()` (copie a versão da 0012). Exemplo completo: a 0016. Sem isso o banco recusa o campo.
4. **Se for campo de horário (`h_...`)**: ele entra na checagem de futuro automaticamente (prefixo `h_`).
   Para entrar na ordem, acrescente-o à `cadeia` e ao `rotulos` de `validar_solicitacao()` (`create or replace`
   na 0006, copiando a da 0004) e confira `src/lib/trajetos.js`/`indicadores.js` se ele afeta cálculos.
5. **Formulário**: adicione o input em `src/ui/Formulario.jsx` (componentes em `src/ui/form/`) e, se for data/hora,
   a conversão em `src/lib/form.js`.
6. **Testes**: pgTAP em `supabase/tests/` (permissão por perfil, validação) e Vitest em `tests/` (formulário/form.js).
   Rode `npm run db:push`, `npm run db:test` (desenvolvimento) e `npm test`.
7. Em produção: `node scripts/db.mjs push --env .env.producao` (nunca altere o `.env` de dev para apontar para produção; veja `docs/OPERACAO.md`, seção "Publicar em produção").

## Push (resumo)

**Quem recebe e por quê.** UPA, prestador e gestão recebem push a cada alteração em solicitação em aberto, **menos o
perfil que fez a alteração** (autor = `coalesce(meu_perfil(), 'sistema')`; autor `sistema`, ex.: job ou SQL manual, avisa os
três). O gatilho `notificar_prestador` (nome mantido; 0005, reescrito na 0007) roda após INSERT/UPDATE e chama
`push_evento(op, old, new)`, que classifica a alteração em SQL:

| Evento | Quando | Essencial? |
|---|---|---|
| `nova` | solicitação criada | sim |
| `retorno` | `h_cham2` passou de vazio a preenchido (prestador acionado para a volta) | sim |
| `confirmada` | `h_confirm` ou `h_confirm2` passou de vazio a preenchido ("Recebido" do prestador; 0008) | sim |
| `critica` | passou a ter IOT ou vaga zero | sim |
| `finalizada` | `desf` saiu de "Em andamento" | sim |
| `reaberta` | `desf` voltou a "Em andamento" | sim |
| `alteracao` | qualquer outra mudança de coluna | não (discreta) |

Colunas ignoradas na detecção: `editado_por_nome`, `campos_gestao`, `finalizado_em` (salvar o formulário sem mudar nada não
notifica). Ficha já finalizada não notifica: a RPC `reabrir_solicitacao` da gestão só reabre a janela de correção de 24 h e
mantém `desf`, então não há push, a menos que `desf` volte a "Em andamento" (evento `reaberta`).

**Payload e LGPD.** O gatilho envia só `autor`, `evento`, `essencial`, `campos` (**nomes** das colunas alteradas, nunca
valores) e `record` = `{id, recurso, destino_id, destino_nome, iot, vaga_zero, desf}`. Nome do paciente, HD, `destino_outro`
(em "Alta para casa" é o endereço) e valor de campo algum **nunca** vão no push: a tela bloqueada não mostra dado de
paciente. Alteração de nome/HD aparece como "paciente" / "hipótese diagnóstica", sem o valor. O destino mostrado é o nome
cadastrado, ou "Domicílio"/"Outro destino".

**Envio.** O gatilho lê a URL e o segredo do **Vault** (`notificar_prestador_url`, `notificar_prestador_secret`) e faz POST
via `pg_net` (assíncrono, depois do commit). A Edge Function valida `x-webhook-secret`, monta os textos em `mensagem.ts`
(função pura, testada em `tests/push-mensagem.test.js`) e envia às inscrições de perfis ≠ autor cujo `modo` aceita o evento
(`todas` recebe tudo; `essencial` só os eventos essenciais). `ROTULO_CURTO` em `mensagem.ts` espelha `ROTULOS` de
`src/lib/campos.js`: **mantenha os dois em sincronia** (campo novo = rótulo nos dois). A `url` do clique é `/<perfil>` e a
urgência é alta nos essenciais. TTL: 5 h nos essenciais, 1 h nos discretos (celular sem internet recebe ao voltar, com o
painel fechado). Qualquer falha no gatilho vira WARNING: a gravação do usuário nunca é bloqueada.

**Inscrição.** `registrar_push(p_endpoint, p_p256dh, p_auth, p_modo)` serve a qualquer perfil e **move** a linha para quem
chamou (o mesmo celular entrando com outra conta não duplica nem fica preso à conta antiga). No frontend (`AtivarAlertas`):
UPA e gestão têm "Ativar notificações" (só push); o prestador mantém "Ativar alertas" (som + push). Seletor "Todas as
alterações" / "Só o essencial"; padrão gestão `essencial`, demais `todas`; escolha salva por perfil no aparelho
(`localStorage`, chave `remocoes-push-modo-<perfil>`). O alarme sonoro (`useAlertaSonoro`) continua só do prestador.

**Service worker (`public/sw.js`).** `alteracao` é discreta: silenciosa (`silent: true`), sem `requireInteraction`, `renotify` nem vibração, com `tag` = id
da solicitação (substitui a anterior em vez de empilhar). Essenciais vibram `[300,100,300,100,300]` e exigem interação (ficam na tela até o toque, de propósito: a gestão
acompanha por elas o que foi finalizado ou cancelado).

**Avisos perdidos com o aparelho offline (0009).** O TTL guarda o push no serviço do Google/Apple, mas a Apple entrega só o
**último** aviso quando o iPhone volta à rede (o Google entrega todos). Para todo aparelho ter o mesmo resultado, a Edge
Function grava cada aviso essencial em `push_enviados` (`perfis` destino, `title`, `body`, `tag`; o mesmo texto do push, sem
dado de paciente; linhas com mais de 1 dia são apagadas a cada envio) e manda no payload `envio` (id) e `pendentes`
(`SUPABASE_URL` e `SUPABASE_ANON_KEY`, públicas). O service worker mostra o aviso recebido e chama a RPC
`avisos_pendentes(endpoint, auth, desde)` (anon; prova de posse = `endpoint` + `auth` da inscrição), que devolve até 20
essenciais das últimas 5 h para o perfil atual do dono, com id maior que o último já mostrado neste aparelho (guardado no
Cache Storage do SW). Mostra cada um; o que chegar depois pelo próprio push (Android) troca o da mesma tag em silêncio.
Primeiro push no aparelho só marca o ponto de partida. Falha na busca não avança o "visto": o próximo push tenta de novo.

**Ao sair do sistema.** `sair()` (`src/data/auth.jsx`) chama `reduzirAoEssencial()` (`src/data/push.js`) antes de encerrar a
sessão: se o aparelho tem permissão concedida, regrava a inscrição com `modo = 'essencial'` pela `registrar_push` (que precisa
da sessão). O aparelho continua recebendo nova remoção, retorno, "Recebido", crítica, finalizada e reaberta, nunca as alterações comuns.
O modo salvo do perfil no aparelho (`localStorage`) não muda: ao entrar de novo, a re-sincronização do painel volta ao modo
escolhido. É melhor esforço com limite de 3 s: sem rede, a pessoa sai mesmo assim e a inscrição fica no modo anterior.

**Falha ao ativar.** Erro do push service ou da RPC (ao clicar ou na re-sincronização ao abrir) aparece na tela: "Não foi
possível ativar as notificações…". O seletor de modo some (permissão concedida não prova que o aparelho está inscrito) e
volta o botão de ativar; o prestador com som já ativo ganha "Tentar de novo".

Inscrições expiradas (404/410) são apagadas. Resposta 403 **não** apaga a inscrição (apagar faria o painel recriá-la e o
push morreria em silêncio): a função registra no log "push recusado (403) … provável VAPID divergente". Veja OPERACAO,
"Notas sobre push".

## Central de notificações (sino)

O sino no cabeçalho mostra, para qualquer perfil, os avisos dos últimos `DIAS_AVISOS` (3) dias, com contador de não
lidas, "Marcar todas como lidas" e toque no aviso para abrir a remoção. Funciona mesmo sem push ativado.

**De onde vem.** Não há tabela nova nem migration: os avisos são montados no navegador a partir do `historico`
(0003), que todo perfil já lê. `buscarAvisos` traz até 500 linhas recentes de **outros** perfis (quem alterou não é
avisado, como no push). `src/lib/avisos.js` agrupa as linhas de um mesmo salvamento (mesma ficha, mesmo `em`, mesmo
perfil) num aviso só e classifica com as mesmas regras de `push_evento` (nova, crítica, retorno, confirmada ("Recebido"
do prestador), finalizada, reaberta, alteração; correção em ficha já finalizada não avisa). O texto é o `montarMensagem` da Edge Function, importado direto,
para o sino e o celular dizerem a mesma coisa. Se mudar as regras do push, mude também `classificar` em `avisos.js`
(testes em `tests/avisos.test.js`).

**Atualização.** O sino relê o histórico sempre que a lista do painel muda pelo tempo real (com 0,8 s de espera para
juntar rajadas), então não abre canal próprio.

**Lido / não lido.** Fica no aparelho (`localStorage`, chave `remocoes-avisos-lidos`), porque cada perfil é uma conta
compartilhada pela equipe: o que um aparelho leu não some do sino de outro. Só ficam guardadas as chaves que ainda
aparecem no sino. Avisos de fichas fora da lista do painel (finalizadas há mais de `DIAS_PAINEL` dias) aparecem, mas
tocar neles não abre nada.
