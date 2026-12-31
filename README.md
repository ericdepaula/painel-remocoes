# Controle de Remoções · UPA Zona Noroeste

**Do pedido da UPA à chegada no destino, cada remoção de paciente acompanhada em tempo real, num só painel.**

A UPA pede a ambulância, a empresa de remoção é avisada na hora no celular, e a gestão acompanha prazos, atrasos e a franquia do mês. Ninguém precisa ligar para saber em que pé está um paciente: está tudo na tela, com o histórico de quem fez cada coisa.

**Versão 2.0.0** · [Abrir o painel](https://painel-remocoes.remocoes-zno.workers.dev)

![Acompanhamento das remoções no computador](docs/imagens/acompanhamento.png)

## Para quem é

| | O que faz no painel |
|---|---|
| **UPA** | Pede a remoção com os dados do paciente, do destino e do tipo de vaga. Acompanha a confirmação do prestador e pede o retorno do paciente quando preciso. |
| **Prestador** (empresa de ambulâncias) | Recebe cada chamado com som e notificação, confirma o recebimento e registra viatura, horários e o desfecho. Baixa a planilha do mês. |
| **Gestão** | Vê tudo, mede atrasos e uso da franquia, corrige registros, cadastra destinos, fecha o mês e exporta o backup. |

## O que o painel resolve

- **Chamado que ninguém viu.** O prestador tem 5 minutos para confirmar. Depois disso, a linha fica vermelha e a UPA é orientada a ligar.
- **Paciente grave sem prioridade.** Paciente em IOT ou vaga zero aparece como crítico desde o início, com alarme mais urgente.
- **Prazo estourado sem registro.** Cada tipo de vaga tem um prazo para a ambulância chegar (30, 60 ou 120 minutos). Os atrasos ficam contados no mês.
- **"Quem mudou isso?"** Toda alteração fica no histórico da solicitação: quando, quem, o valor de antes e o de depois.
- **Dados soltos em planilhas.** Peso, idade, exame marcado, horários e desfecho ficam num lugar só, prontos para exportar em CSV.

| Nova solicitação | O prestador no celular |
|---|---|
| ![Formulário de nova solicitação](docs/imagens/nova-solicitacao.png) | ![Painel do prestador no celular](docs/imagens/prestador-celular.png) |
| Idade calculada pela data de nascimento, peso e tipo de vaga. | Os chamados viram cartões, com a confirmação a um toque. |

![Indicadores do mês](docs/imagens/indicadores.png)

*Indicadores do mês: franquia usada, atrasos e cancelamentos.*

## Destaques

- Funciona no **computador e no celular**, e instala como aplicativo (ícone na tela de início).
- **Avisos em tempo real:** a lista se atualiza sozinha, e as notificações chegam mesmo com o celular bloqueado.
- **Cada perfil edita só a sua parte.** A regra é aplicada no banco de dados, não só na tela.
- **Fechamento mensal:** a gestão fecha a competência e o mês fica protegido contra alterações.
- **Tema claro e escuro.**
- **Sem dados sensíveis nos avisos:** as notificações mostram só o número da solicitação, o recurso e o destino.

## Como é feito

React e Vite no navegador, hospedado na Cloudflare. Supabase para login, banco de dados (Postgres), atualizações em tempo real e envio das notificações.

## Documentação

| Documento | Para quem |
|---|---|
| [docs/DESENVOLVIMENTO.md](docs/DESENVOLVIMENTO.md) | Quem vai rodar o projeto: instalação, variáveis, comandos e mapa das pastas. |
| [docs/ARQUITETURA.md](docs/ARQUITETURA.md) | Quem vai mudar o código: como as partes funcionam. |
| [docs/OPERACAO.md](docs/OPERACAO.md) | Quem cuida do sistema: senhas, fechar o mês, backup, publicar e versões. |
| [docs/PENDENCIAS.md](docs/PENDENCIAS.md) | Decisões tomadas e melhorias futuras. |
| [Documento de projeto](docs/superpowers/specs/2026-12-14-painel-remocoes-design.md) | As regras de negócio originais, com o porquê de cada uma. |

As telas desta página usam pacientes e dados fictícios.
