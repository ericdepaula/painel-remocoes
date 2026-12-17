-- Testes pgTAP da migration 0012_tipo_de_vaga: tipo_vaga <-> vaga_zero, permissões e ordem dos campos novos do retorno.

create or replace function tests.test_tipo_de_vaga() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text;
  r record;
begin
  perform tests.como('upa');
  insert into solicitacoes (nome, tipo_vaga, editado_por_nome) values ('Paciente teste', 'Vaga zero', 'Ana')
    returning id, vaga_zero into r;
  sid := r.id;
  return next is(r.vaga_zero, true, 'criar com Vaga zero liga vaga_zero');
  update solicitacoes set tipo_vaga = 'UTI', editado_por_nome = 'Ana' where id = sid;
  return next is((select vaga_zero from solicitacoes where id = sid), false, 'UTI desliga vaga_zero');
  update solicitacoes set vaga_zero = true, editado_por_nome = 'Ana' where id = sid;
  return next is((select tipo_vaga from solicitacoes where id = sid), 'Vaga zero', 'painel antigo: vaga_zero define o tipo');
  update solicitacoes set vaga_zero = false, editado_por_nome = 'Ana' where id = sid;
  return next is((select tipo_vaga from solicitacoes where id = sid), null, 'painel antigo: desligar deixa sem tipo');
  return next throws_ok(format($q$ update solicitacoes set tipo_vaga = 'Outra', editado_por_nome = 'Ana' where id = %L $q$, sid),
    '23514', null, 'tipo desconhecido é recusado');
  insert into solicitacoes (nome, vaga_zero, editado_por_nome) values ('Paciente teste', true, 'Ana') returning tipo_vaga into r;
  return next is(r.tipo_vaga, 'Vaga zero', 'painel antigo: criar com vaga_zero define o tipo');
  perform tests.como('prestador');
  return next throws_ok(format($q$ update solicitacoes set tipo_vaga = 'UTI', editado_por_nome = 'Pedro' where id = %L $q$, sid),
    'P0001', null, 'prestador não altera o tipo de vaga');
end $$;

create or replace function tests.test_retorno_campos_novos() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text;
begin
  insert into solicitacoes (nome, tipo, h_cham2, editado_por_nome)
    values ('Paciente teste', 'Exame (ida e volta)', now() - interval '3 hours', 'Teste') returning id into sid;
  perform tests.como('upa');
  return next throws_ok(format($q$ update solicitacoes set h_sai2 = now(), editado_por_nome = 'Ana' where id = %L $q$, sid),
    'P0001', null, 'upa não altera h_sai2');
  perform tests.como('prestador');
  return next lives_ok(format($q$ update solicitacoes set viat2 = 'V2', h_busca = now() - interval '2 hours',
    h_sai2 = now() - interval '90 minutes', h_ret = now() - interval '1 hour', h_lib2 = now() - interval '50 minutes',
    editado_por_nome = 'Pedro' where id = %L $q$, sid), 'prestador registra o retorno completo');
  return next throws_ok(format($q$ update solicitacoes set h_sai2 = now() - interval '150 minutes', editado_por_nome = 'Pedro' where id = %L $q$, sid),
    'P0001', null, 'saída do destino antes da chegada é recusada');
  return next throws_ok(format($q$ update solicitacoes set h_lib2 = now() - interval '70 minutes', editado_por_nome = 'Pedro' where id = %L $q$, sid),
    'P0001', null, 'liberação antes da volta é recusada');
end $$;

create or replace function tests.test_limites_por_vaga() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
begin
  return next results_eq('select limite_vaga_zero_min, limite_vaga_uti_min, limite_atraso_min from config',
    'values (30, 60, 120)', 'limites 30, 60 e 120 min');
  perform tests.como('gestao');
  return next throws_ok('update config set limite_vaga_zero_min = 1', '42501', null, 'login da gestão não muda o limite');
end $$;
