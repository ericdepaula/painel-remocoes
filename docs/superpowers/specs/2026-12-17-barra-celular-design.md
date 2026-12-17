# Barra de navegação inferior no celular — desenho

Data: 2026-12-17 · Status: aprovado pelo responsável de TI sobre a prévia ("pode programar com o + verde")

## Intenção

No celular, trocar as abas do topo e o "+" solto no canto por uma barra só, embaixo, em estilo vidro:
cara de aplicativo, ao alcance do polegar, e todas as seções visíveis sem arrastar.

## Decisões

- Só no celular (até 640 px, `useCelular`). Computador não muda.
- Cápsula flutuante de vidro fosco cor de ardósia (o vidro claro sumiria sobre os cartões brancos), ícone + nome.
- "+" verde, maior, no centro e acima da barra. Prestador não tem "+".
- Nomes curtos só na barra: Acompanhamento = "Início", Administração = "Admin".
- Com uma solicitação aberta (nova ou existente) a barra some, para não cobrir os campos nem o botão de salvar;
  "← Voltar à lista" continua.

## Abordagens

1. **Componente próprio (`BarraCelular`) mostrado pelo Layout quando `useCelular` (escolhida).** O estado da seção
   continua no Layout; girar o aparelho segue sem perder o formulário.
2. **Reposicionar as abas atuais só com CSS.** Não permite ícones, nomes curtos nem o "+" no meio.

## Não-objetivos

Mudar o computador, o formulário, o sino ou o menu ☰.
