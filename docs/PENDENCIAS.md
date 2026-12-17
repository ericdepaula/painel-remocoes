# Decisões tomadas e pequenas pendências

Registro do desenvolvimento inicial (branch `painel-remocoes`, dezembro/2026). Nada aqui impede o uso em produção;
são escolhas feitas sem consulta e melhorias pequenas que ficaram para depois.

## Decisões tomadas durante o desenvolvimento (e o custo se estiverem erradas)

| Decisão | Custo se errada |
|---|---|
| React 19 / Vite 8 em vez de React 18 | nenhum |
| Sons de alerta gerados por Web Audio (bipes), sem arquivos mp3 | trocar por arquivos depois |
| "Seu nome" não é pedido em configuração, destinos e exportação (só nas solicitações e no fechar/reabrir competência) | criar auditoria dessas ações depois |
| Banco acessado pela API de gerenciamento do Supabase (`scripts/db.mjs`), porque a rede bloqueia as portas 5432/6543 | nenhum; em rede aberta dá para usar a CLI |
| O nome no histórico depende do app sempre enviar `editado_por_nome` (o banco não distingue "omitido") | histórico com autor errado se outro cliente esquecer o campo |
| Triggers nomeados `t1_…`/`t2_…` para garantir a ordem de execução | renomear quebra a ordem |
| Migration 0004 foi corrigida no lugar no projeto de dev (antes da produção); daqui em diante migrations aplicadas são imutáveis | nenhum |
| Ida e volta "Concluída – paciente entregue no destino" pode ser finalizada sem horário de retorno **se** "Observações sobre o desfecho" estiver preenchido (paciente ficou no destino); "Negado" continua exigindo o retorno | ajustar uma regra na 0006 e a dica do formulário |
| Acompanhamento mostra só solicitações em andamento e finalizadas nos últimos 35 dias (`DIAS_PAINEL` em `src/data/useSolicitacoes.js`); as mais antigas continuam nos Indicadores, Atrasos e CSV | gestão não consegue reabrir pela lista uma solicitação com mais de 35 dias |
| Limite de atraso medido do chamado à chegada da ambulância (2 h) | confirmar com o contrato |

## Pequenas pendências (melhorias futuras)

**Interface**
- Formulário: campo "Outro" do destino não se atualiza por realtime; mensagens vermelhas não somem ao editar; depois de criar, a aba "Nova" mostra a edição em vez de um formulário em branco.
- Histórico mostra booleanos como true/false e o destino como número.
- Linhas do painel sem acesso por teclado (igual ao protótipo); perna de volta sem rótulo "retorno".
- Dois relógios de 30 s (Layout e Painel) podem ficar dessincronizados.
- Rótulo do KPI fixo em "acima de 2 h" (deveria usar o limite configurado).
- CSV sem proteção contra fórmulas (células que começam com `=`); mês 2026-13 aceito no campo; "Arquivo gerado" com zero linhas; ordem do CSV por número e não por data.
- Exclusões (DELETE) não chegam pelo realtime (o sistema não exclui solicitações).

**Banco**
- A janela de 24 h pode ser renovada desfazendo e refazendo o desfecho dentro dela (fica registrado no histórico).
- Solicitações com histórico não podem ser apagadas (chave estrangeira) — intencional.
- RPCs leem a competência sem `FOR SHARE` (corrida mínima com o fechamento).
- Funções de teste (`tests.*`) existem só no dev; nunca carregar os testes em produção.

**Notificações**
- Sem as chaves VAPID a função responde erro 500 genérico.
- Clique na notificação foca a primeira aba aberta.
- Sair do sistema não cancela a inscrição de push do aparelho: de propósito, ele passa a receber só o essencial (`reduzirAoEssencial`). Sem rede no momento de sair, fica no modo anterior até alguém entrar de novo.
- Avisos perdidos offline (0009): o iPhone só busca os perdidos quando chega um push novo (o SW não roda sozinho); até 20 por
  busca, só das últimas 5 h; o primeiro push num aparelho não traz os anteriores.
- `ROTULO_CURTO` (`supabase/functions/notificar-prestador/mensagem.ts`) é cópia manual de `ROTULOS` (`src/lib/campos.js`): campo novo exige atualizar os dois.
- O modo de notificação fica só no aparelho (`localStorage`) e na linha de `push_inscricoes`; não há tela para ver ou forçar o modo de outros aparelhos.
- Três testes pgTAP já falhavam antes desta mudança (`test_config_padrao`, `test_gestao_marca_campos_gestao`, `test_historico_ignora_nome_e_campos_gestao`): o banco de dev está com `gestao_edita_prestador=false` e esses testes assumem `true`. Não têm relação com o push; religar a configuração no dev (ou ajustar os testes) resolve.

**Scripts**
- `--env=arquivo` (com `=`) é ignorado e cai no `.env` de dev; use `--env arquivo`.
