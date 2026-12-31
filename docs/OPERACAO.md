# Operação

Guia prático para quem mantém o sistema. Para entender o código, veja `ARQUITETURA.md`.

> **NUNCA rode `db:seed` nem `db:test` contra produção.** Eles criam usuários fictícios e apagam/alteram dados.
> O `db.mjs` só os executa se o projeto alvo for o `SUPABASE_DEV_REF` (ref do projeto de desenvolvimento, definido no `.env` de dev);
> sem essa variável, ou com outro ref, ele recusa (falha fechada). Produção usa o arquivo `.env.producao` (veja abaixo), que **não** deve ter `SUPABASE_DEV_REF`.

## Contas de acesso

São 3 contas compartilhadas, uma por perfil (e-mails de função, ex.: `upa@...`, `prestador@...`, `gestao@...`):

| Perfil | Vê | Pode |
|---|---|---|
| `upa` | tudo | criar solicitações; editar campos da UPA e o desfecho |
| `prestador` | só a tela Acompanhamento (todas as solicitações) | confirmar recebimento ("Recebido"); editar campos do prestador e o desfecho; recebe push (todas as alterações ou só o essencial) |
| `gestao` | tudo | criar; editar campos da UPA e (se ligado) do prestador; reabrir solicitação; fechar/reabrir competência; administração; recebe push (padrão: só o essencial) |

**Nome da conta (migration 0013):** a coluna `perfis.nome` liga um nome a cada login. Conta **com nome**: o painel
mostra "Conectado como …" no lugar de "Seu nome", e o banco grava esse nome em toda alteração (solicitação, histórico,
"Recebido", fechamento e reabertura de competência), mesmo que o aparelho mande outro. Conta **sem nome** (login
compartilhado): cada pessoa informa o **"Seu nome"** ao gravar, como antes. Os logins não conseguem mudar o próprio nome.

**Trocar senha:** Supabase Dashboard → Authentication → Users → o usuário → "Send password recovery" ou
"Update user" (definir nova senha).

**Criar o login de uma pessoa:**
1. Authentication → Users → "Add user" → "Create new user": e-mail e senha, marque "Auto Confirm User".
2. Table Editor → tabela `perfis` → "Insert row": `user_id` = o UID do usuário (copie em Authentication → Users),
   `perfil` = `upa`, `prestador` ou `gestao`, `nome` = nome como deve aparecer no histórico (ex.: `Ana Souza`).

   Ou, no SQL Editor (busca o UID pelo e-mail):
   ```sql
   insert into public.perfis (user_id, perfil, nome)
   select id, 'upa', 'Ana Souza' from auth.users where email = 'ana@exemplo.com';
   ```

**Dar nome a um login que já existe:** Table Editor → `perfis` → clique na célula `nome` da linha e digite; ou
`update public.perfis set nome = 'Ana Souza' where user_id = (select id from auth.users where email = 'ana@exemplo.com');`
Apagar o nome (deixar vazio) volta a conta para "Seu nome". A pessoa vê a mudança ao recarregar o painel.

Sem a linha em `perfis` o usuário entra, mas não enxerga nada. Para remover acesso: apague o usuário em
Authentication (a linha de `perfis` some junto).

## Rotina

- **Fechar a competência** (Administração → Competências → Fechar competência): só meses já encerrados. Depois de
  fechada, nenhuma solicitação do mês pode ser criada, alterada ou reaberta. **Antes de fechar, exporte o backup.**
  O banco **recusa** fechar enquanto houver solicitação do mês "Nova", "Em andamento" ou "Retornando à unidade" e lista os números: abra cada uma e registre
  o desfecho (concluída, negada ou cancelada) antes de fechar. (Sem isso o alerta do prestador tocaria sem fim.)
- **Ida e volta em que o paciente ficou no destino** (ex.: internado após a avaliação): escolha "Concluída – paciente entregue
  no destino" sem preencher o retorno e explique em "Observações sobre o desfecho" (obrigatório nesse caso). "Negado – retorno à
  origem" sempre exige o horário de retorno.
- **Idade e data de nascimento** (migration 0014): com a data de nascimento, a idade é calculada sozinha ("8 meses",
  "67 anos") e fica travada; sem a data (paciente sem documento), digite a idade. A idade gravada é a do dia da remoção e
  não muda depois. Solicitações de antes de 21/12/2026 têm a idade convertida para "N anos" e a data em branco.
- **Exame** (migration 0015): no tipo "Exame (ida e volta)" aparecem "Qual exame?" (texto livre, obrigatório na solicitação
  nova) e "Data e hora do exame" (opcional, pode ser no futuro, não conta no atraso). Os dois aparecem na lista do
  Acompanhamento e no CSV (colunas "Exame" e "Data e hora do exame"). Trocar o tipo apaga os dois. Exames de antes de
  22/12/2026 estão com o exame em branco.
- **Peso (kg)** (migration 0016): opcional, ao lado da Idade. Aceita vírgula (72,5); fora de 0,1 a 400 kg o campo fica
  vermelho e não salva. Aparece no CSV (coluna "Peso (kg)") e no histórico; o prestador vê, mas não altera.
- **Reabrir a competência**: botão Reabrir, motivo obrigatório; fica registrado em `historico_competencias`.
  Feche de novo ao terminar a correção.
- **Backup mensal (CSV):** Administração → Exportação → informe o mês (AAAA-MM) → "Solicitações (CSV)" e "Histórico (CSV)".
  Guarde os dois arquivos fora do computador de trabalho. O plano gratuito do Supabase não garante backups automáticos.
- **Exportação do prestador:** menu ☰ → Exportar → mês → "Solicitações (CSV)" (o mesmo arquivo da gestão; o histórico
  continua só na gestão).
- **Desligar "gestão preenche campos do prestador":** não há opção na tela; só pelo SQL Editor do Supabase:
  `update public.config set gestao_edita_prestador = false where id = 1;` (use `true` para religar). Nenhum login do painel,
  nem o da gestão, consegue mudar (migration 0011). Quem já está com o painel aberto precisa recarregar. Desligada, a gestão
  deixa de poder gravar esses campos (o banco recusa). Campos já preenchidos pela gestão continuam marcados na tela do prestador.
- **Destinos:** Administração → Destinos: adicionar novo, Ativar/Desativar (não se apaga; destinos desativados somem do formulário
  mas continuam nas solicitações antigas). Cadastre os destinos reais logo após publicar.
- **Tipo de vaga e atraso:** a UPA escolhe o tipo de vaga ao criar a solicitação. O limite conta do chamado até a ambulância chegar
  na UPA: Vaga zero 30 min (`limite_vaga_zero_min`), UTI 60 min (`limite_vaga_uti_min`), Enfermaria e Sem vaga 120 min
  (`limite_atraso_min`). Sem tipo informado (solicitações antigas) vale 120 min, ou 30 se estava como vaga zero. Mudar um limite
  recalcula também os meses anteriores. A volta do paciente não conta atraso.
- **Retorno para Unidade** (avaliação, exame e transferência): a UPA abre a solicitação, marca "Sim" e salva; o prestador é avisado e registra viatura,
  chegada ao destino, saída do destino, volta à unidade e liberação da equipe. A volta conta como mais uma remoção na franquia
  (no mês da chegada ao destino para buscar). Na transferência a volta é opcional: não é exigida para finalizar.
- **Franquia e limites** (400 remoções, limites de atraso acima, 5 min de confirmação) ficam na tabela `config`; para mudar, use o SQL Editor:
  `update public.config set franquia = 450 where id = 1;`
  A mudança vale para o mês aberto. Mês fechado guarda a franquia que valia quando foi fechado pela primeira vez
  (`competencias.franquia`, migration 0010). Para corrigir a de um mês fechado: `update public.competencias set franquia = 450 where mes = '2026-11';`

## O que aparece no Acompanhamento

"**Nova**" é a solicitação que o prestador ainda não recebeu; vira "Em andamento" sozinha com o "Recebido" (ou quando ele
registra viatura ou horário). Não se escolhe à mão: no formulário e no banco ela já é "Em andamento".
"**Retornando à unidade**" é a solicitação com retorno pedido (ou com a ambulância já no destino para buscar) e o paciente ainda
não registrado de volta à UPA. Também é só da tela: no banco continua "Em andamento".

A aba Acompanhamento mostra as solicitações **novas**, **em andamento** e as **finalizadas nos últimos 35 dias** (o suficiente para a
janela de 24 h, reaberturas e o fechamento do mês anterior). As mais antigas continuam no banco: aparecem em Indicadores e
Atrasos (que sempre leem a competência inteira) e na exportação CSV. Para mudar o prazo, altere `DIAS_PAINEL` em
`src/data/useSolicitacoes.js` e publique de novo.

## Janela de 24 h e reabertura

Depois que o desfecho sai de "Em andamento", há **24 h** para corrigir. Passado esse prazo o banco recusa ("Solicitação encerrada há mais de 24 h").
Dentro da janela, UPA e prestador podem voltar a situação para "Em andamento" e finalizar de novo — isso **renova** o prazo
(`finalizado_em` é refeito) e tudo aparece no histórico. Depois das 24 h só a gestão destrava: abra a solicitação → Reabrir, informando o
motivo (abre nova janela de 24 h). Não funciona em competência fechada: reabra a competência antes.

## Apagar solicitações

Pela tela ninguém apaga. Solicitação com histórico **não pode ser apagada** (chave estrangeira em `historico`). Limpeza excepcional
(ex.: lançamento de teste) exige, no SQL Editor como admin (`postgres`), apagar primeiro o histórico e depois a solicitação:

```sql
delete from public.historico where solicitacao_id = 'REM-AAAAMMDD-NN';
delete from public.solicitacoes where id = 'REM-AAAAMMDD-NN';
```

O número da solicitação não é reaproveitado (o contador diário não volta).

## Notas sobre push / pg_net

- O envio do push é feito pelo gatilho `notificar_prestador` usando a extensão `pg_net`, a partir do Vault. Se parar de notificar,
  confira nesta ordem: (1) os dois segredos existem (`select name from vault.decrypted_secrets;`: `notificar_prestador_url` e
  `notificar_prestador_secret`); (2) o `WEBHOOK_SECRET` da função é igual ao do Vault; (3) respostas da requisição:
  `select * from net._http_response order by id desc limit 5;` (precisa ser o dono/`postgres`); (4) logs da função no Dashboard.
  Log **"push recusado (403) … provável VAPID divergente"**: o par `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` da função não é o
  da `VITE_VAPID_PUBLIC_KEY` usada no build do painel. Acerte os segredos da função (passo 3.3 da publicação) ou o build; a
  inscrição não é apagada nesse caso. Se o log persistir para um aparelho que não é mais usado, apague a linha dele em
  `public.push_inscricoes` no SQL Editor (inscrições expiradas, 404/410, já são apagadas sozinhas).
- Se a extensão `pg_net` for reinstalada ou os privilégios do schema `net` forem alterados, o dono do gatilho (`postgres`) precisa
  continuar podendo executar `net.http_post`. Falhas aparecem como WARNING no log do Postgres e **não** impedem a gravação.
- Todos os perfis recebem push, exceto o que fez a alteração. O aparelho precisa ter aceitado a permissão de notificações: botão
  "Ativar alertas" (som + push) na tela do prestador e "Ativar notificações" (só push) na UPA e na gestão. O seletor "Todas as
  alterações" / "Só o essencial" é por aparelho (padrão: gestão só o essencial; UPA e prestador todas). Se um perfil não recebe,
  confira se a inscrição dele existe e o `modo`: `select user_id, modo from public.push_inscricoes;`. No iPhone o
  push só funciona com o painel instalado na tela de início.
- Sair do sistema deixa o aparelho inscrito, mas só no essencial (nova, retorno, confirmada, crítica, finalizada, reaberta). Para parar de
  vez, bloqueie as notificações do site no navegador/celular ou apague a linha em `push_inscricoes`.
- Migration 0008 (aviso essencial do "Recebido"): aplicar a migration e publicar a função de novo (comando abaixo). Com só a
  migration, o aviso já chega como essencial, mas com o título genérico "Alteração – Prestador"; nada quebra em nenhuma ordem.
- Migration 0009 (avisos perdidos iguais no iPhone e no Android): aplicar e publicar a função de novo. Qualquer ordem funciona:
  sem a tabela, a função só registra "push_enviados falhou" no log e o push sai como antes. A função usa `SUPABASE_ANON_KEY`
  (já existe em toda Edge Function); se o projeto desligar as chaves antigas (anon JWT), a busca de perdidos para de funcionar
  sem quebrar o push.
- O push nunca leva dado de paciente (nem nome, HD, destino "outro" ou valores): só tipo de evento, número da solicitação, destino
  cadastrado e nomes de campos alterados.
- **Ordem de publicação:** migration 0007 → função `notificar-prestador` → frontend (Cloudflare), **na mesma sessão, um logo após o
  outro**. A migration vem primeiro porque a função nova e o frontend novo dependem dela. Lacunas, ditas com honestidade:
  - Depois da migration e **antes** da função nova, os avisos de **retorno** ao prestador se perdem (a função antiga espera
    `h_cham2`, que o payload novo não traz; só o INSERT chega ao prestador), e o frontend antigo, ainda no ar, **não consegue
    inscrever aparelhos** (o INSERT direto em `push_inscricoes` foi revogado).
  - Publicar a função nova **antes** da migration derruba todos os avisos (o payload antigo não traz `evento`, que a função nova
    exige; ela o ignora).
  - Publicar o frontend novo antes da migration falha ao ativar notificações (a RPC de inscrição ainda não existe).
  - O deploy da função deve levar a pasta inteira `supabase/functions/notificar-prestador/` (`index.ts` **e** `mensagem.ts`), com
    `npx supabase functions deploy notificar-prestador --no-verify-jwt`.
  - **Teste de fumaça após o deploy:** crie uma solicitação (INSERT) e edite um campo dela (UPDATE); confira em `net._http_response`
    (`select id, status_code, content from net._http_response order by id desc limit 5;`) e nos logs da função
    (Dashboard > Edge Functions > notificar-prestador > Logs) que as duas chamadas responderam 200 e que o push saiu.

## Versão

Toda atualização enviada para a `main` sobe a versão em `package.json` (e `package-lock.json`) no mesmo envio: `npm version <x.y.z> --no-git-tag-version`, e troque também o número no topo do `README.md`. O número aparece no fim do menu ☰ e na faixa da marca do login. Histórico: 1.2.10 (novidades de dezembro), 1.3.0 (peso, rodinha de carregamento, exportação do prestador e número da versão no site), 1.3.1 (README como apresentação do projeto; parte técnica em `docs/DESENVOLVIMENTO.md`), 2.0.0 (login novo: faixa da marca e até 4 contas salvas por aparelho, que pedem só a senha).

## Publicar em produção

Faça uma vez, na ordem. `<ref>` = ref do projeto de produção (Dashboard → Project Settings → General).

### 1. Projeto Supabase de produção

1. Dashboard → New project, nome `remocoes`, região **South America (São Paulo)**. (O projeto de desenvolvimento está em us-east-1:
   serve apenas para dados fictícios; dados de pacientes só em São Paulo.)
2. Anote URL, chave `anon` (Project Settings → API) e o ref.
3. Crie o arquivo `.env.producao` na raiz do projeto (copie `.env.example`; ele é ignorado pelo git) e preencha `VITE_SUPABASE_URL`,
   `VITE_SUPABASE_ANON_KEY`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF=<ref>` e `SUPABASE_PROD_REF=<ref>`; deixe `SUPABASE_DEV_REF` vazio.
   O `db.mjs` e o Vite só leem o `.env` (desenvolvimento) por padrão: **todo comando de banco de produção usa `--env .env.producao`**
   (`node scripts/db.mjs <comando> --env .env.producao`) e o build local de produção é **só** `npm run build:producao` (passo 4).
   O build da Cloudflare não lê arquivo nenhum: usa as variáveis cadastradas no painel dela (passo 4). **Não rode `seed` nem `test`.**
4. `node scripts/db.mjs push --env .env.producao` (aplica todas as migrations). Alternativa em rede aberta: `npx supabase link --project-ref <ref>` e `npx supabase db push`.
5. Confirme: `node scripts/db.mjs sql "select count(*) from public.config" --env .env.producao` deve devolver 1.

### 2. Usuários e perfis

1. Dashboard → Authentication → Users → Add user (Auto Confirm), três vezes: e-mails `upa@...`, `prestador@...`, `gestao@...`, senhas fortes.
2. Dashboard → Authentication → Sign In / Providers → Email → desligue **"Allow new users to sign up"** (cadastro público desligado).
3. SQL Editor (troque pelos UUIDs da lista de usuários):

```sql
insert into public.perfis (user_id, perfil) values
  ('<UUID upa>',       'upa'),
  ('<UUID prestador>', 'prestador'),
  ('<UUID gestao>',    'gestao');
```

### 3. Push (chaves VAPID NOVAS)

1. Gere um par **novo** para produção (não reutilize o de desenvolvimento): `npx web-push generate-vapid-keys`.
2. No `.env.producao`: `VITE_VAPID_PUBLIC_KEY` (pública; é o mesmo valor do `VAPID_PUBLIC_KEY` da função, no passo 3), `VAPID_PRIVATE_KEY` (privada), `VAPID_SUBJECT=https://<endereço do site>` (use o endereço do site, **não** `mailto:` — a Apple recusou o `mailto:` com 403 `BadJwtToken` e os iPhones ficaram sem push, enquanto o Android recebia; corrigido em 16/12/2026),
   `WEBHOOK_SECRET=<texto aleatório longo>`, `NOTIFICAR_PRESTADOR_URL=https://<ref>.supabase.co/functions/v1/notificar-prestador`.
3. Segredos da função (Supabase CLI logada: `npx supabase login`; `npx supabase link --project-ref <ref>`):
   `npx supabase secrets set VAPID_PUBLIC_KEY=<pública> VAPID_PRIVATE_KEY=<privada> VAPID_SUBJECT=https://<endereço do site> WEBHOOK_SECRET=<segredo>`
4. `npx supabase functions deploy notificar-prestador --no-verify-jwt` (a autenticação é o header `x-webhook-secret`, não o JWT).
5. Vault (valores lidos do `.env.producao`, nunca impressos):
   `node scripts/db.mjs vault-set notificar_prestador_url NOTIFICAR_PRESTADOR_URL --env .env.producao`
   `node scripts/db.mjs vault-set notificar_prestador_secret WEBHOOK_SECRET --env .env.producao`
   (Não existe "Database Webhook" no Dashboard: o gatilho da migration 0005 faz esse papel.)

### 4. Cloudflare Pages

1. Workers & Pages → Create → Pages → conectar o repositório (caminho recomendado).
2. Build command `npm run build`; output directory `dist`; Node 22 (variável `NODE_VERSION=22`).
3. Variáveis de ambiente (Production): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_VAPID_PUBLIC_KEY` (valores de produção; a chave é a Publishable `sb_publishable_…`, nunca a secret).
   **Alternativa sem Git (build no seu computador):** `npm run build:producao` e depois `npx wrangler pages deploy dist`.
   **Nunca** publique o resultado de `npm run build` feito no seu computador: ele usa o `.env` de desenvolvimento (projeto de dev em
   us-east-1, com contas de teste). O `build:producao` roda `vite build --mode producao`: o Vite lê o `.env` e o `.env.producao`, e o
   segundo prevalece — mas uma variável que faltar no `.env.producao` seria completada com o valor de dev. Por isso o `vite.config.js`
   **para o build** se faltar no `.env.producao` qualquer uma das três `VITE_*` acima, ou se `VITE_SUPABASE_URL` contiver o
   `SUPABASE_DEV_REF` do `.env` (guarda em `scripts/guarda.mjs`). Variáveis `VITE_*` exportadas no terminal também prevalecem sobre
   os arquivos: use um terminal limpo.
4. `wrangler.jsonc` (raiz) publica a pasta `dist` como Worker com `not_found_handling: single-page-application`: é isso que faz
   `/upa`, `/prestador`, `/gestao` funcionarem ao recarregar. O nome em `wrangler.jsonc` deve ser o nome do projeto na Cloudflare.
   As variáveis `VITE_*` do site ficam no arquivo versionado **`.env.production`** (só valores públicos), que o `npm run build` lê:
   a Cloudflare recusa variáveis de build em site estático. Para trocar de projeto Supabase, edite esse arquivo e faça push.
5. Depois do deploy, entre em Administração e cadastre os destinos reais.

### 5. Roteiro de teste manual

Dois aparelhos: computador = UPA; celular Android = prestador (instale o painel e ative os alertas). Cada item deve acontecer (notificações entre perfis: item 11):

1. UPA cria solicitação comum -> aparece no celular em menos de 5 s, com som, título "(1) Remoções" e notificação push.
2. Sem confirmar por 5 min -> linha vermelha na UPA com "Acione o prestador por telefone".
3. Nova solicitação com IOT = Sim -> vermelha imediatamente e som crítico.
4. Prestador clica Recebido -> some o alerta nos dois aparelhos.
5. Prestador grava viatura e chegada; UPA vê sem recarregar; histórico mostra "Prestador (nome)".
6. Gestão grava `h_dest` -> tag "preenchido pela gestão" aparece para o prestador.
7. Horário de chegada no destino anterior à saída -> mensagem "Horário fora de ordem".
8. Exame ida e volta: tentar concluir sem retorno e sem observação -> bloqueado; com retorno -> indicadores contam 2 trajetos;
   (outro) concluir sem retorno com observação "paciente internado no destino" -> aceito.
9. (Pule se ainda não houver mês encerrado.) Fechar a competência -> editar solicitação do mês é recusado; reabrir com motivo libera. (Só fecha mês encerrado: para testar,
   use um mês passado ou aguarde a virada; **solicitações de teste em produção** exigem a limpeza da seção "Apagar solicitações".)
10. Abrir `/gestao` logado como prestador -> volta para `/prestador`. Acessar o site sem login -> tela de login.
11. Notificações entre perfis (dois celulares com perfis diferentes, ex.: UPA e prestador; depois gestão; notificações ativadas em cada um):
    - UPA cria solicitação -> o prestador recebe "nova" (vibra, exige interação); a UPA, autora, **não** recebe.
    - Prestador clica Recebido -> UPA recebe um aviso **discreto** (silencioso) com título "Alteração – Prestador" e corpo
      "REM-… · confirmação de recebimento" (modo todas); o prestador não.
    - Prestador edita um campo (ex.: viatura) -> UPA recebe aviso **discreto** (chega em silêncio: sem som, sem vibrar e sem exigir interação); um segundo
      aviso da mesma solicitação **substitui** o anterior.
    - Gestão em "Só o essencial": não recebe o aviso discreto, mas recebe nova, retorno, confirmada ("Recebido"), crítica, finalizada e reaberta.
      Trocar para "Todas as alterações" e repetir: passa a receber.
    - Salvar o formulário sem mudar nada -> nenhum push. Finalizar o desfecho -> "finalizada" (essencial) para os outros perfis.
    - Gestão reabre uma ficha finalizada (janela de correção de 24 h) e a UPA corrige -> nenhum push.
    - LGPD: com a tela bloqueada, nenhum aviso mostra nome do paciente, HD, endereço ou valor de campo; alterar o nome do paciente
      aparece só como "paciente".
    - Mesmo celular entra com outra conta -> o aviso passa a chegar para a conta nova, sem duplicar.

Ao final, remova as solicitações de teste (seção "Apagar solicitações").

### 6. Encerramento do desenvolvimento

**Revogue o token de acesso do Supabase** usado pelo `db.mjs` (Dashboard → Account → Access Tokens → Revoke) e apague
`SUPABASE_ACCESS_TOKEN` do `.env` e do `.env.producao`. Gere um token novo só quando precisar aplicar uma migration. Guarde as chaves VAPID privadas
e o `WEBHOOK_SECRET` em local seguro (gerenciador de senhas): se perdidos, gere novos, refaça os passos 3.3–3.5 e peça ao prestador para reabrir o painel.

## Situação atual (fase de testes, dezembro/2026)

- Endereço do site: https://painel-remocoes.remocoes-zno.workers.dev (Cloudflare Worker `painel-remocoes`; cada push no `main`
  publica de novo). Se faltar alguma `VITE_*` no `.env.production`, o build para com "RECUSADO: build sem ...".
- Só existe **um** projeto Supabase (`rzbmhyrykhjlmasrdnbw`, us-east-1), usado pelo site no ar e pelo desenvolvimento. Em
  18/12/2026 os dados de remoção de teste foram apagados (backup em `Documentos\Backup painel remocoes 2026-12-18`) e o painel
  passou a ser usado de verdade. Por isso `db:seed`, `db:test` e qualquer `db.mjs push` atingem o site no ar: faça backup antes.
  A seção "Publicar em produção" continua valendo se um dia houver um projeto separado (São Paulo).
- Migration 0014 (data de nascimento e idade em texto) aplicada em 21/12/2026, antes do código novo (o código novo grava
  "8 meses", que a coluna antiga recusaria). Backup das solicitações e do histórico feito antes, em
  `Documentos\Backup painel remocoes 2026-12-21` (contém dados reais de pacientes: guarde com cuidado). A função
  `notificar-prestador` foi publicada de novo (versão 8) para o aviso dizer "data de nascimento".
- Migration 0015 (exame e data e hora do exame) aplicada em 22/12/2026, com backup antes em
  `Documentos\Backup painel remocoes 2026-12-22` (dados reais: guarde com cuidado). A função `notificar-prestador` foi
  publicada de novo para o aviso dizer "exame".
- Migration 0016 (peso) aplicada em 22/12/2026, com backup antes em
  `Documentos\Backup painel remocoes 2026-12-22 peso` (dados reais: guarde com cuidado). A função `notificar-prestador`
  foi publicada de novo para o aviso dizer "peso".
- As contas `upa@teste.local`, `prestador@teste.local` e `gestao@teste.local` tiveram a senha do seed trocada por senhas fortes,
  entregues no arquivo local `SENHAS.txt` (ignorado pelo git). Rodar o seed de novo **não** volta a senha antiga.
- Trocar a senha de uma conta: o e-mail de recuperação não funciona com endereços `.local`. Use a API de administração do Supabase
  (`PUT https://<ref>.supabase.co/auth/v1/admin/users/<uuid>` com a chave secreta, corpo `{"password": "..."}`), rodando num script
  local — **nunca** no navegador nem em variável `VITE_*`.
