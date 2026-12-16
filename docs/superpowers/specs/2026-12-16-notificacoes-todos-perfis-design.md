# Notificações no celular para todos os perfis — desenho

Data: 2026-12-16 · Status: aprovado pelo responsável de TI (conversa de 16/12/2026)

## Intenção

Hoje só o prestador recebe push, e só em dois casos (solicitação nova e pedido de retorno).
O objetivo é que **UPA, prestador e gestão** possam receber no celular **qualquer alteração
nas solicitações em aberto**, para acompanhar o andamento sem ficar olhando o painel — sem
virar uma enxurrada que faça as pessoas ignorarem o aviso crítico.

## Decisões (do responsável)

1. **Quem altera não é avisado.** O perfil autor da alteração não recebe; os outros dois sim.
   UPA alterou → prestador e gestão. Prestador alterou → UPA e gestão. Gestão alterou → UPA e prestador.
   (Cada perfil é uma conta compartilhada pela equipe; o sistema sabe o perfil, não a pessoa.)
2. **Cada aparelho escolhe o modo** no botão "Ativar alertas", que passa a aparecer para todos os perfis:
   - **Todas as alterações**
   - **Só o essencial**: solicitação nova, críticas (IOT/vaga zero), finalização e pedido de retorno.
   - Padrão ao ativar: **gestão = Só o essencial**; UPA e prestador = Todas as alterações.

## Regras (propostas por Claude, aceitas no desenho)

- **"Ficha aberta"** = solicitação com desfecho `Em andamento` antes da alteração. A alteração que
  finaliza (Concluída / Negado / Cancelada) também avisa; depois disso, mais nada — nem a
  reabertura pela gestão (RPC `reabrir_solicitacao` da 0004), que só abre nova janela de 24 h para
  correções e mantém o desfecho finalizado, nem as correções feitas nessa janela. Se uma correção
  voltar o desfecho para `Em andamento`, isso avisa como essencial (evento `reaberta`; decisão de Claude).
- **Um salvamento = um aviso.** Várias colunas alteradas no mesmo UPDATE viram uma notificação só
  (é um disparo do gatilho por linha).
- **Evento essencial**: INSERT; `h_cham2` de nulo para preenchido (retorno); `iot` ou `vaga_zero`
  passando a verdadeiro; desfecho saindo de `Em andamento`; desfecho voltando a `Em andamento`.
- **Texto** (LGPD, aparece na tela bloqueada): número + o que mudou, **nunca** nome do paciente,
  HD, `destino_outro` nem qualquer *valor* de campo — só nomes amigáveis dos campos alterados.
  Ex.: "REM-20261215-03 · Prestador: chegada à UPA, viatura"; "REM-20261215-03 · Concluída".
  Nova remoção mantém o formato atual (`<id> · <recurso curto> · <destino>`).
- **Apresentação**: essenciais com vibração forte, `requireInteraction` e `renotify`; as demais
  discretas, sem `requireInteraction`, com `tag` = id da ficha (a nova substitui a anterior na bandeja).
- **Alarme sonoro do painel** (repetição a cada 20 s até confirmar) continua **só do prestador**.
- **Clique na notificação** abre o painel do perfil daquele aparelho.
- **Aparelho trocado de conta**: a inscrição passa para a conta que se inscreveu por último
  (hoje ela fica presa à primeira). Sair do sistema não remove a inscrição (comportamento atual mantido).

## Abordagens consideradas

1. **Banco classifica, função de envio filtra (escolhida).** O gatilho calcula a lista de campos
   alterados, o perfil autor e se é essencial, e manda isso (sem valores) à Edge Function, que filtra
   inscrições por perfil ≠ autor e modo. Regras ficam em SQL testável por pgTAP; a função só monta
   texto e envia. Reaproveita o canal atual (Vault + pg_net + `notificar-prestador`).
2. **Supabase Database Webhook com o registro inteiro.** Mais simples de configurar, mas manda o
   registro completo (nome, HD) para fora do banco — descartado pela LGPD.
3. **Notificação disparada pelo frontend de quem salvou.** Perde avisos quando o app falha no meio
   e permite forjar — descartado.

## O que muda

- **Migration 0007**:
  - `push_inscricoes` ganha `modo` (`'todas' | 'essencial'`).
  - Inscrição por **RPC security definer** `registrar_push(endpoint, p256dh, auth, modo)` que faz
    upsert gravando `user_id = auth.uid()` (permite qualquer perfil e troca de conta no aparelho);
    a policy de insert direto restrita ao prestador deixa de ser o caminho.
  - Nova função de classificação (substitui `push_deve_notificar`) e nova versão de
    `notificar_prestador()` com payload: id, recurso, destino_nome, iot, vaga_zero, desf novo,
    perfil autor, lista de campos alterados (exclui `editado_por_nome`, `campos_gestao`), evento
    (`nova` | `retorno` | `critica` | `finalizada` | `reaberta` | `alteracao`) e `essencial`.
  - Ficha já finalizada antes da alteração não gera push (salvo desfecho voltando a `Em andamento`).
  - Ordem de publicação (migration → função → frontend, na mesma sessão, sem sobreposição longa): NÃO é
    sem risco. Com a migration aplicada e a função ainda antiga, só o INSERT chega ao prestador (retornos
    se perdem: o payload novo não traz `h_cham2`) e o frontend antigo não inscreve aparelhos. Função nova
    antes da migration derruba todos os avisos (a função ignora payload sem `evento`); frontend novo antes
    da migration falha (RPC inexistente).
- **Edge Function `notificar-prestador`** (nome mantido para não mexer em Vault/secrets — decisão de
  Claude): monta título/corpo pelo evento e rótulos dos campos; busca inscrições cujo perfil (via
  `perfis`) ≠ autor e (`modo = 'todas'` ou evento essencial); manda `url` do painel do perfil.
- **Frontend**: "Ativar alertas" para todos os perfis com escolha de modo (padrão por perfil);
  som continua só do prestador; `push.js` usa a RPC.
- **Service worker**: respeita `discreta` (sem `requireInteraction`/`renotify`) e `vibrate` nas essenciais.
- **Docs**: ARQUITETURA, OPERACAO (redeploy da função + migration) e PENDENCIAS.

## Não-objetivos

- Identificar a pessoa (contas continuam compartilhadas por perfil).
- Preferência por tipo de campo além dos dois modos; horário de silêncio.
- Avisar sobre fichas já finalizadas ou mudanças em cadastros/configuração.

## Anti-objetivo

Notificação que exponha dado do paciente na tela bloqueada, ou volume que faça a equipe silenciar
o app e perder IOT/vaga zero.

## Deixado para quem implementar

Rótulos amigáveis exatos de cada coluna; forma exata da tela de escolha de modo (seguir o visual atual);
como o `alertasAtivos` do som se separa da inscrição push.
