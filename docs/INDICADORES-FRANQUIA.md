# Franquia contratual nos Indicadores

Como a tela **Indicadores** chega ao número "X de Y trajetos executados" e à porcentagem no centro da barra.

## De onde vêm os dados

| Peça | Onde | O que faz |
|---|---|---|
| Limite mensal (Y) | tabela `config`, coluna `franquia` (padrão 400, `0001_schema.sql`) | Um número só. Muda com `update public.config set franquia = … where id = 1;` |
| Competência do mês | coluna `solicitacoes.competencia`, preenchida pelo trigger `antes_inserir_solicitacao` com `competencia_de(now())` | Mês da **criação** da solicitação, no fuso de Brasília. Ninguém edita depois. |
| Linhas do mês | `buscarSolicitacoesDoMes` (`src/data/api.js`) + `mesclarDoMes` (`src/data/useSolicitacoesDoMes.js`) | Busca o mês inteiro no banco (paginado) e sobrepõe a lista ao vivo do painel. |
| Contagem (X) | `contaFranquia` / `trajetos` (`src/lib/trajetos.js`) | Feita no navegador; não há view nem função SQL para isso. |
| Excedentes e % | `calcularIndicadores` (`src/lib/indicadores.js`) e `Indicadores.jsx` | `excedentes = max(0, X − Y)`; `% = arredondar(X ÷ Y × 100)`. |

## A regra

- Cada solicitação tem o trajeto de **ida**. Conta se `h_upa` (chegada da ambulância na unidade) estiver preenchido.
- Tipos "Avaliação (ida e volta)" e "Exame (ida e volta)" têm também a **volta**. Conta se `h_busca` (chegada da ambulância ao destino, retorno) estiver preenchido.
- O desfecho não importa: cancelada **depois** da chegada conta; cancelada antes da chegada não conta.

## Correção de 12/2026

Antes, a volta só existia se `h_cham2` (pedido do retorno, campo da UPA) estivesse preenchido. Se o prestador registrasse a
chegada `h_busca` e a UPA não anotasse o `h_cham2`, a volta feita **não entrava** na franquia. Agora a volta conta pela chegada
registrada, como diz o texto da tela. Os atrasos não mudam (sem `h_cham2` não há de onde medir o atraso da volta).

## A barra

A porcentagem fica no centro, numa pílula com fundo próprio para ser legível com a barra vazia, no meio ou cheia. Acima de
100 % a barra fica vermelha (ela para em 100 %, o número continua subindo: 110 %, 125 %…).

## Pontos para a gestão decidir (não mudados)

- **Mês da criação, não da execução.** Um exame criado em 31/01 com volta em 01/02 conta os dois trajetos em janeiro.
- **Franquia atual vale para meses passados.** Se `config.franquia` mudar, meses antigos são recalculados com o novo limite.
- **"Negado – retorno à origem"** conta só a ida; a viagem de volta do paciente à UPA não vira trajeto.
