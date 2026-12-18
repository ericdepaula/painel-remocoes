-- Testes pgTAP da migration 0013_nome_da_conta: conta com nome assina sozinha; conta sem nome usa o digitado.

create or replace function tests.test_nome_da_conta() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text;
begin
  -- Sem nome na conta: vale o "Seu nome" digitado (como antes).
  perform tests.como('upa');
  insert into solicitacoes (nome, tipo_vaga, editado_por_nome) values ('Paciente teste', 'UTI', 'Digitado') returning id into sid;
  return next is((select criado_por_nome from solicitacoes where id = sid), 'Digitado', 'conta sem nome: vale o nome digitado');
  return next is(public.nome_da_conta(), null, 'conta sem nome: nome_da_conta() é null');
  update perfis set nome = 'Eu mesmo'; -- RLS de perfis só tem leitura: atinge 0 linhas
  return next is(public.nome_da_conta(), null, 'login não altera o próprio nome');

  perform tests.sair();
  update perfis set nome = '  Ana Souza ' where user_id = '00000000-0000-0000-0000-000000000001';
  update perfis set nome = 'Pedro Lima' where user_id = '00000000-0000-0000-0000-000000000002';
  update perfis set nome = 'Gil Costa' where user_id = '00000000-0000-0000-0000-000000000003';

  perform tests.como('upa');
  return next is(public.nome_da_conta(), 'Ana Souza', 'nome_da_conta() lê a própria linha, sem espaços');
  insert into solicitacoes (nome, tipo_vaga, editado_por_nome) values ('Paciente teste', 'UTI', 'Outro') returning id into sid;
  return next is((select criado_por_nome from solicitacoes where id = sid), 'Ana Souza', 'criação assinada com o nome da conta');
  return next is((select nome from historico where solicitacao_id = sid and campo = '(criada)'), 'Ana Souza', 'histórico da criação com o nome da conta');
  update solicitacoes set hd = 'AVC', editado_por_nome = 'Qualquer' where id = sid;
  return next is((select nome from historico where solicitacao_id = sid and campo = 'hd'), 'Ana Souza', 'alteração assinada com o nome da conta');

  perform tests.como('prestador');
  perform public.confirmar_recebimento(sid, 1, 'Digitado');
  return next is((select editado_por_nome from solicitacoes where id = sid), 'Pedro Lima', '"Recebido" assinado com o nome da conta');

  perform tests.como('gestao');
  perform public.fechar_competencia('2020-01', 'Digitado');
  perform public.reabrir_competencia('2020-01', 'teste', 'Digitado');
  perform tests.sair();
  return next is((select nome from historico_competencias where mes = '2020-01' and acao = 'fechada'), 'Gil Costa', 'fechamento assinado com o nome da conta');
  return next is((select nome from historico_competencias where mes = '2020-01' and acao = 'reaberta'), 'Gil Costa', 'reabertura assinada com o nome da conta');
  perform tests.como('gestao');
  perform public.fechar_competencia('2020-01', 'Digitado');
  perform tests.sair();
  return next is((select fechada_por_nome from competencias where mes = '2020-01'), 'Gil Costa', 'competência fechada com o nome da conta');
  perform tests.sair();
end $$;
