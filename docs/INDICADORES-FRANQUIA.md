# Franquia contratual nos Indicadores

Como a tela **Indicadores** chega ao número "X de Y trajetos executados no mês" e à porcentagem no centro da barra.

## De onde vêm os dados

| Peça | Onde | O que faz |
|---|---|---|
| Limite do mês aberto (Y) | tabela `config`, coluna `franquia` (padrão 400) | Vale para o mês em curso e para meses ainda não fechados. |
| Limite do mês fechado (Y) | tabela `competencias`, coluna `franquia` (migration 0010) | Gravada pelo gatilho `congelar_franquia` no **primeiro** fechamento do mês; reabrir e fechar de novo não muda. |
| Trajetos do mês | `buscarChegadasDoMes` (`src/data/api.js`) + lista ao vivo, em `src/data/useFranquiaDoMes.js` | Busca toda solicitação com `h_upa`, `h_busca`, `h_dest` ou `h_ret` dentro do mês, **de qualquer competência**. |
| Contagem (X) | `contaFranquia(linhas, mes)` / `trajetos` (`src/lib/trajetos.js`) | Feita no navegador; não há view nem função SQL para isso. |
| Excedentes e % | `calcularIndicadores` (`src/lib/indicadores.js`) e `Indicadores.jsx` | `excedentes = max(0, X − Y)`; `% = arredondar(X ÷ Y × 100)`. |

Os outros números da tela (solicitações, desfechos, tempos, cancelamentos) continuam pela **competência**, que é o mês de
criação da solicitação (gravado pelo banco com `competencia_de(now())`, horário de Brasília).

## A regra

- Cada solicitação tem o trajeto de **ida**. Conta se `h_upa` (chegada da ambulância na unidade) estiver preenchido.
- Tipos "Avaliação (ida e volta)" e "Exame (ida e volta)" têm também a **volta**. Conta se `h_busca` (chegada da ambulância
  ao destino, retorno) estiver preenchido, mesmo que o pedido do retorno (`h_cham2`) não tenha sido anotado.
- Cada trajeto conta **no mês da sua chegada** (Brasília). Um exame aberto em 30/11 com volta em 01/12 conta a ida em
  novembro e a volta em dezembro.
- O desfecho não importa: cancelada **depois** da chegada conta; cancelada antes da chegada não conta.
- "Negado – retorno à origem" em tipo só de ida (Transferência, Alta para casa) conta **2**: a ida e a volta forçada à UPA
  (decisão do Eric, 12/2026). Precisa da chegada à unidade (`h_upa`). Como não há horário próprio da chegada de volta, o
  mês é o de `h_ret`, senão `h_dest`, senão `h_upa`. Esse trajeto não entra nos atrasos. Em Avaliação/Exame a volta já é
  contada pela chegada `h_busca`.

## A barra

A porcentagem fica no centro, numa pílula com fundo próprio para ser legível com a barra vazia, no meio ou cheia. Acima de
100 % a barra fica vermelha (ela para em 100 %, o número continua subindo: 110 %, 125 %…). Em mês fechado aparece
"(franquia congelada no fechamento)".

## Histórico das mudanças (12/2026)

1. A volta só contava com `h_cham2` preenchido; agora conta pela chegada `h_busca`.
2. A franquia contava pelo mês de criação; agora conta pelo mês da chegada de cada trajeto.
3. Mudar `config.franquia` recalculava meses antigos; agora o mês fechado guarda o seu limite.
4. Negado com retorno à origem passou a contar 2 trajetos.

## Publicação

A migration `0010_franquia_por_competencia.sql` precisa ser aplicada no banco de produção
(`node scripts/db.mjs push --env .env.producao`). Sem ela a tela funciona, mas usa `config.franquia` para todos os meses.
Meses que já estavam fechados recebem a franquia da `config` do momento da migration.
