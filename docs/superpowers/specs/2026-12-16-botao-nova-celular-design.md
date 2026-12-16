# Botão "+" para nova solicitação no celular — desenho

Data: 2026-12-16 · Status: aprovado pelo responsável de TI ("pode seguir só no celular")

## Intenção

No celular, o que a UPA e a gestão mais usam é a lista de Acompanhamento; abrir uma solicitação
é uma ação rápida a partir dela. Hoje o painel abre no formulário de nova solicitação.

## Decisões (do responsável)

- Só no celular (tela de até 640 px, o mesmo limite que o layout já usa). Computador fica como está.
- No celular, UPA e gestão abrem no Acompanhamento; a aba "Nova solicitação" some.
- Botão redondo "+" fixo no canto inferior direito abre o formulário de nova solicitação.
- Ao salvar uma nova solicitação, volta para o Acompanhamento.

## Detalhes (propostos por Claude, aceitos com o desenho)

- O "+" tem rótulo acessível "Nova solicitação", tamanho de dedo (≥ 56 px), cores da marca
  (verde com ícone escuro), respeita a área segura do iPhone, e some enquanto um formulário está aberto.
  A lista ganha espaço embaixo para o botão não cobrir o último cartão.
- O formulário aberto pelo "+" tem "← Voltar à lista" no topo, igual ao de uma solicitação existente.
- Depois de salvar, o Acompanhamento mostra "REM-… salva." por alguns segundos (anúncio acessível).
  Erro ao salvar: continua no formulário com a mensagem, como hoje.
- Editar solicitação existente: sem mudança. Prestador: sem mudança (não cria solicitações).
- Se a tela mudar de largura com a aba "Nova solicitação" ativa (ex.: girar o tablet), a aba ativa
  passa a ser a primeira disponível.

## Abordagens

1. **Detectar celular no React com `matchMedia('(max-width:640px)')` (escolhida).** O Layout escolhe
   as abas e mostra o "+" conforme a largura, ouvindo mudanças. Testável no Vitest simulando `matchMedia`.
2. **Só CSS (esconder a aba e mostrar o botão por media query).** Não muda a aba inicial nem o
   comportamento de voltar após salvar — não atende ao pedido.
3. **Rota separada `/upa/nova`.** Mais peças (rotas, voltar do navegador) sem ganho para o pedido.

## Não-objetivos

Mudar o computador; mudar o formulário; mudar o fluxo do prestador.
