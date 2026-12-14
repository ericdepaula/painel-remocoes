-- Testes pgTAP da migration 0003_historico: trigger registrar_historico (uma linha por
-- campo alterado, '(criada)' no insert, perfil/nome de quem alterou), RLS e privilégios
-- de historico (só leitura para clientes), revokes de truncate/delete e o trigger de
-- insert de solicitacoes falhando fechado sem a linha de config.
-- Cada teste cria seus próprios dados; runtests desfaz tudo ao final de cada teste.

-- Insert como UPA "Ana" -> uma linha '(criada)', perfil upa, nome Ana.
-- Também prova que meu_perfil() (auth.uid()) funciona dentro do trigger security definer.
create or replace function tests.test_historico_criada() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text;
begin
  perform tests.como('upa');
  insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste', 'Ana') returning id into sid;
  return next is((select count(*) from historico where solicitacao_id = sid), 1::bigint,
    'insert gera 1 linha de histórico');
  return next is((select campo from historico where solicitacao_id = sid), '(criada)',
    'campo = (criada)');
  return next is((select perfil from historico where solicitacao_id = sid), 'upa',
    'perfil = upa (meu_perfil() dentro do trigger security definer)');
  return next is((select nome from historico where solicitacao_id = sid), 'Ana', 'nome = Ana');
  return next ok((select em from historico where solicitacao_id = sid) is not null, 'em preenchido');
end $$;

-- Prestador "Carlos" altera viat e h_upa num só update -> 2 linhas, valor_anterior nulo.
create or replace function tests.test_historico_update_prestador() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text;
  n0 bigint;
begin
  insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste', 'Teste') returning id into sid;
  select count(*) into n0 from historico where solicitacao_id = sid;
  perform tests.como('prestador');
  update solicitacoes set viat = 'V1', h_upa = '2026-12-14 10:00-03', editado_por_nome = 'Carlos'
  where id = sid;
  return next is((select count(*) from historico where solicitacao_id = sid) - n0, 2::bigint,
    'update de 2 campos gera 2 linhas');
  return next set_eq(
    format($q$ select campo from historico where solicitacao_id = %L and campo <> '(criada)' $q$, sid),
    array['viat', 'h_upa'], 'linhas para viat e h_upa');
  return next is((select count(*) from historico where solicitacao_id = sid and campo <> '(criada)'
                    and valor_anterior is null and perfil = 'prestador' and nome = 'Carlos'),
    2::bigint, 'valor_anterior nulo, perfil prestador, nome Carlos');
  return next is((select valor_novo from historico where solicitacao_id = sid and campo = 'viat'), 'V1',
    'valor_novo de viat');
  return next ok((select valor_novo::timestamptz from historico where solicitacao_id = sid and campo = 'h_upa')
    = '2026-12-14 10:00-03'::timestamptz, 'valor_novo de h_upa é o instante em texto ISO');
end $$;

-- Update que só muda editado_por_nome não gera linha; campos_gestao nunca gera linha.
create or replace function tests.test_historico_ignora_nome_e_campos_gestao() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text;
  n0 bigint;
begin
  insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste', 'Teste') returning id into sid;
  select count(*) into n0 from historico where solicitacao_id = sid;
  perform tests.como('upa');
  update solicitacoes set editado_por_nome = 'Outro nome' where id = sid;
  return next is((select count(*) from historico where solicitacao_id = sid) - n0, 0::bigint,
    'só editado_por_nome mudou: 0 linhas');
  perform tests.como('gestao');
  update solicitacoes set viat = 'V2', editado_por_nome = 'Gil' where id = sid;
  return next is((select array_agg(campo) from historico where solicitacao_id = sid and campo <> '(criada)'),
    array['viat'], 'gestão grava viat: só viat no histórico (campos_gestao ignorado)');
end $$;

-- Valores em texto: booleanos 'true'/'false'; insert pelo dono (sem perfil) -> 'sistema'.
create or replace function tests.test_historico_valores_e_sistema() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text;
begin
  insert into solicitacoes (nome, iot, editado_por_nome) values ('Paciente teste', false, 'Teste')
  returning id into sid;
  return next is((select perfil from historico where solicitacao_id = sid and campo = '(criada)'), 'sistema',
    'sem perfil: perfil = sistema');
  perform tests.como('upa');
  update solicitacoes set iot = true, editado_por_nome = 'Ana' where id = sid;
  return next is((select valor_anterior || '->' || valor_novo from historico
                  where solicitacao_id = sid and campo = 'iot'), 'false->true',
    'booleano gravado como false/true');
end $$;

-- Clientes não inserem, alteram, apagam nem truncam historico; as linhas continuam lá.
create or replace function tests.test_historico_imutavel() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text;
  n0 bigint;
  p text;
begin
  insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste', 'Teste') returning id into sid;
  select count(*) into n0 from historico where solicitacao_id = sid;
  foreach p in array array['upa', 'prestador', 'gestao'] loop
    perform tests.como(p);
    return next throws_ok(format($q$ delete from historico where solicitacao_id = %L $q$, sid),
      '42501', null, p || ' não apaga histórico');
    return next throws_ok(format($q$ update historico set nome = 'X' where solicitacao_id = %L $q$, sid),
      '42501', null, p || ' não altera histórico');
    return next throws_ok(
      format($q$ insert into historico (solicitacao_id, campo, nome) values (%L, 'falso', 'X') $q$, sid),
      '42501', null, p || ' não insere histórico');
    return next throws_ok('truncate historico', '42501', null, p || ' não trunca histórico');
  end loop;
  perform tests.sair();
  return next is((select count(*) from historico where solicitacao_id = sid), n0, 'histórico intacto');
  return next is((select count(*) from historico where solicitacao_id = sid and nome = 'X'), 0::bigint,
    'nenhuma linha alterada');
end $$;

-- Leitura: todos com perfil leem; sem perfil não vê; anon sem acesso.
create or replace function tests.test_historico_leitura() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text;
  p text;
begin
  insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste', 'Teste') returning id into sid;
  foreach p in array array['upa', 'prestador', 'gestao'] loop
    perform tests.como(p);
    return next is((select count(*) from historico where solicitacao_id = sid), 1::bigint,
      p || ' lê o histórico');
  end loop;
  perform tests.sair();  -- limpa request.jwt.claim.sub (auth.uid() o lê antes de claims)
  perform set_config('request.jwt.claims',
    json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  return next is((select count(*) from historico), 0::bigint, 'sem perfil: histórico invisível');
  perform tests.sair();
  perform set_config('role', 'anon', true);
  return next throws_ok('select count(*) from public.historico', '42501', null, 'anon não lê historico');
end $$;

-- FK real historico.solicitacao_id -> solicitacoes.id (necessária para o embed do PostgREST).
create or replace function tests.test_historico_fk() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
begin
  return next fk_ok('public', 'historico', 'solicitacao_id', 'public', 'solicitacoes', 'id',
    'historico.solicitacao_id referencia solicitacoes.id');
  return next has_index('public', 'historico', 'historico_solicitacao_em_idx',
    array['solicitacao_id', 'em'], 'índice (solicitacao_id, em)');
end $$;

-- authenticated não tem truncate/delete em nenhuma tabela do app; historico é só leitura.
create or replace function tests.test_sem_truncate_delete() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  t text;
begin
  foreach t in array array['perfis', 'config', 'destinos', 'solicitacoes', 'contador_diario',
                           'competencias', 'historico'] loop
    return next ok(not has_table_privilege('authenticated', 'public.' || t, 'DELETE'),
      'authenticated sem delete em ' || t);
    return next ok(not has_table_privilege('authenticated', 'public.' || t, 'TRUNCATE'),
      'authenticated sem truncate em ' || t);
  end loop;
  return next ok(not has_table_privilege('authenticated', 'public.historico', 'INSERT'),
    'authenticated sem insert em historico');
  return next ok(not has_table_privilege('authenticated', 'public.historico', 'UPDATE'),
    'authenticated sem update em historico');
  return next ok(has_table_privilege('authenticated', 'public.historico', 'SELECT'),
    'authenticated lê historico');
  return next ok(not has_table_privilege('anon', 'public.historico', 'SELECT'),
    'anon sem acesso a historico');
end $$;

-- Sem a linha de config, a gestão não cria solicitação com campo do prestador (falha fechada).
create or replace function tests.test_insert_sem_config_falha_fechado() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
begin
  delete from config;
  perform tests.como('gestao');
  return next throws_ok(
    $q$ insert into solicitacoes (nome, viat, editado_por_nome) values ('Paciente teste', 'V1', 'Gil') $q$,
    'P0001', null, 'sem config: gestão não insere campo do prestador');
  return next lives_ok(
    $q$ insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste', 'Gil') $q$,
    'sem config: gestão ainda insere sem campo do prestador');
end $$;
