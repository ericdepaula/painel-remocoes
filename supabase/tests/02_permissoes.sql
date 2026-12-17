-- Testes pgTAP da migration 0002_permissoes: RLS por perfil e o trigger t1_checar_campos
-- (quem altera qual campo, campos de sistema, marca "preenchido pela gestão", nome obrigatório).
-- Cada teste cria sua própria solicitação como dono (postgres) e depois age como um perfil
-- com tests.como(); runtests desfaz tudo ao final de cada teste (não deixa dados).

-- Prestador não cria solicitação; UPA e gestão criam.
create or replace function tests.test_insert_por_perfil() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
begin
  perform tests.como('prestador');
  return next throws_ok(
    $q$ insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste', 'Pedro') $q$,
    '42501', null, 'prestador não pode inserir solicitação');
  perform tests.como('upa');
  return next lives_ok(
    $q$ insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste', 'Ana') $q$,
    'upa insere solicitação');
  perform tests.como('gestao');
  return next lives_ok(
    $q$ insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste', 'Gil') $q$,
    'gestão insere solicitação');
end $$;

-- UPA edita seus campos e os de desfecho, mas não os do prestador.
create or replace function tests.test_upa_campos() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text;
begin
  insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste', 'Teste') returning id into sid;
  perform tests.como('upa');
  return next throws_ok(
    format($q$ update solicitacoes set h_upa = now(), editado_por_nome = 'Ana' where id = %L $q$, sid),
    'P0001', null, 'upa não altera h_upa (campo do prestador)');
  return next lives_ok(
    format($q$ update solicitacoes set h_cham = now(), editado_por_nome = 'Ana' where id = %L $q$, sid),
    'upa altera h_cham');
  return next lives_ok(
    format($q$ update solicitacoes set obs = 'ok', editado_por_nome = 'Ana' where id = %L $q$, sid),
    'upa altera obs (campo de ambos)');
end $$;

-- UPA não pode inserir já com campos do prestador preenchidos.
create or replace function tests.test_upa_insert_sem_campos_prestador() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
begin
  perform tests.como('upa');
  return next throws_ok(
    $q$ insert into solicitacoes (nome, viat, editado_por_nome) values ('Paciente teste', 'V1', 'Ana') $q$,
    'P0001', null, 'upa não insere campo do prestador');
end $$;

-- Prestador edita só os seus campos; não marca campos_gestao.
create or replace function tests.test_prestador_campos() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text;
begin
  insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste', 'Teste') returning id into sid;
  perform tests.como('prestador');
  return next throws_ok(
    format($q$ update solicitacoes set nome = 'Outro', editado_por_nome = 'Pedro' where id = %L $q$, sid),
    'P0001', null, 'prestador não altera nome (campo da UPA)');
  return next lives_ok(
    format($q$ update solicitacoes set h_upa = now(), editado_por_nome = 'Pedro' where id = %L $q$, sid),
    'prestador altera h_upa');
  return next is((select campos_gestao from solicitacoes where id = sid), '{}'::text[],
    'campos_gestao continua vazio após edição do prestador');
end $$;

-- Gestão edita campo do prestador -> marcado; prestador regrava -> desmarcado (spec 5.2).
create or replace function tests.test_gestao_marca_campos_gestao() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text;
begin
  insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste', 'Teste') returning id into sid;
  perform tests.como('gestao');
  return next lives_ok(
    format($q$ update solicitacoes set h_upa = now(), editado_por_nome = 'Gil' where id = %L $q$, sid),
    'gestão altera h_upa');
  return next is((select campos_gestao from solicitacoes where id = sid), '{h_upa}'::text[],
    'h_upa marcado em campos_gestao');
  update solicitacoes set h_upa = now() - interval '1 minute', editado_por_nome = 'Gil' where id = sid;
  return next is((select campos_gestao from solicitacoes where id = sid), '{h_upa}'::text[],
    'nova edição da gestão não duplica a marca');
  update solicitacoes set nome = 'Outro', editado_por_nome = 'Gil' where id = sid;
  return next is((select campos_gestao from solicitacoes where id = sid), '{h_upa}'::text[],
    'gestão alterando campo da UPA não marca nada');
  perform tests.como('prestador');
  update solicitacoes set h_upa = now(), editado_por_nome = 'Pedro' where id = sid;
  return next is((select campos_gestao from solicitacoes where id = sid), '{}'::text[],
    'prestador regravando h_upa remove a marca');
end $$;

-- campos_gestao enviado pelo cliente é ignorado (o trigger o calcula).
create or replace function tests.test_campos_gestao_nao_forjavel() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text;
begin
  insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste', 'Teste') returning id into sid;
  perform tests.como('prestador');
  update solicitacoes set campos_gestao = '{viat}', obs_pre = 'x', editado_por_nome = 'Pedro' where id = sid;
  return next is((select campos_gestao from solicitacoes where id = sid), '{}'::text[],
    'campos_gestao do cliente é descartado');
end $$;

-- Com gestao_edita_prestador = false a gestão só vê os campos do prestador.
create or replace function tests.test_gestao_sem_permissao_prestador() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text;
begin
  insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste', 'Teste') returning id into sid;
  update config set gestao_edita_prestador = false;  -- como dono: cliente não muda (0011)
  perform tests.como('gestao');
  return next throws_ok(
    format($q$ update solicitacoes set viat = 'V9', editado_por_nome = 'Gil' where id = %L $q$, sid),
    'P0001', null, 'gestão não altera viat com a permissão desligada');
  return next lives_ok(
    format($q$ update solicitacoes set nome = 'Outro', editado_por_nome = 'Gil' where id = %L $q$, sid),
    'gestão continua alterando campo da UPA');
end $$;

-- Campos de sistema: ninguém altera direto (sem app.sistema).
create or replace function tests.test_campos_de_sistema() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text;
  p text;
  c text;
begin
  insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste', 'Teste') returning id into sid;
  foreach p in array array['upa', 'prestador', 'gestao'] loop
    perform tests.como(p);
    return next throws_ok(
      format($q$ update solicitacoes set competencia = '2000-01', editado_por_nome = 'X' where id = %L $q$, sid),
      'P0001', null, p || ' não altera competencia');
  end loop;
  perform tests.como('gestao');
  foreach c in array array['h_confirm', 'h_confirm2', 'finalizado_em', 'criado_em'] loop
    return next throws_ok(
      format($q$ update solicitacoes set %I = '2000-01-01 10:00-03', editado_por_nome = 'X' where id = %L $q$, c, sid),
      'P0001', null, 'gestão não altera ' || c);
  end loop;
  return next throws_ok(
    format($q$ update solicitacoes set criado_por_nome = 'Y', editado_por_nome = 'X' where id = %L $q$, sid),
    'P0001', null, 'gestão não altera criado_por_nome');
  return next throws_ok(
    format($q$ update solicitacoes set id = 'REM-X', editado_por_nome = 'X' where id = %L $q$, sid),
    'P0001', null, 'gestão não altera id');
end $$;

-- Com app.sistema = 'on' (funções do sistema) os campos de sistema podem mudar.
create or replace function tests.test_app_sistema_libera() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text;
begin
  insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste', 'Teste') returning id into sid;
  perform tests.como('prestador');
  perform set_config('app.sistema', 'on', true);
  return next lives_ok(
    format($q$ update solicitacoes set h_confirm = now() where id = %L $q$, sid),
    'com app.sistema = on, h_confirm pode ser gravado');
  perform set_config('app.sistema', '', true);
end $$;

-- Nome de quem edita é obrigatório (spec 5.2).
create or replace function tests.test_nome_obrigatorio() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text;
begin
  insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste', 'Teste') returning id into sid;
  perform tests.como('upa');
  return next throws_ok(
    format($q$ update solicitacoes set h_cham = now(), editado_por_nome = '' where id = %L $q$, sid),
    'P0001', 'Informe seu nome', 'update com editado_por_nome vazio falha');
  return next throws_ok(
    format($q$ update solicitacoes set h_cham = now(), editado_por_nome = null where id = %L $q$, sid),
    'P0001', 'Informe seu nome', 'update com editado_por_nome nulo falha');
  return next throws_ok(
    $q$ insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste', '  ') $q$,
    'P0001', 'Informe seu nome', 'insert com editado_por_nome em branco falha');
end $$;

-- Usuário autenticado sem perfil e anon não veem nada.
create or replace function tests.test_sem_perfil_nao_ve() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
begin
  insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste', 'Teste');
  perform set_config('request.jwt.claims',
    json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  return next is((select count(*) from solicitacoes), 0::bigint, 'sem perfil: nenhuma solicitação');
  return next is((select count(*) from config), 0::bigint, 'sem perfil: config invisível');
  return next is((select count(*) from destinos), 0::bigint, 'sem perfil: destinos invisíveis');
  return next is(meu_perfil(), null, 'meu_perfil() nulo sem linha em perfis');
  perform tests.sair();
  perform set_config('role', 'anon', true);
  return next throws_ok('select count(*) from public.solicitacoes', '42501', null,
    'anon não lê solicitacoes');
  return next throws_ok('select count(*) from public.perfis', '42501', null,
    'anon não lê perfis');
end $$;

-- Leitura por perfil: cada um vê o próprio perfil, config, destinos, solicitações.
create or replace function tests.test_leitura_com_perfil() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text;
  p text;
begin
  insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste', 'Teste') returning id into sid;
  foreach p in array array['upa', 'prestador', 'gestao'] loop
    perform tests.como(p);
    return next is(meu_perfil(), p, 'meu_perfil() = ' || p);
    return next is((select count(*) from perfis), 1::bigint, p || ' vê só a própria linha de perfis');
    return next is((select count(*) from solicitacoes where id = sid), 1::bigint, p || ' vê a solicitação');
    return next is((select count(*) from config), 1::bigint, p || ' vê config');
    return next ok((select count(*) from destinos) >= 2, p || ' vê destinos');
    return next lives_ok('select count(*) from competencias', p || ' lê competencias');
    return next throws_ok('select count(*) from contador_diario', '42501', null,
      p || ' não lê contador_diario');
  end loop;
end $$;

-- Sem delete para ninguém (a 0003 também revoga o privilégio de delete: erro 42501).
create or replace function tests.test_sem_delete() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text;
begin
  insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste', 'Teste') returning id into sid;
  perform tests.como('gestao');
  return next throws_ok(format($q$ delete from solicitacoes where id = %L $q$, sid),
    '42501', null, 'gestão não apaga solicitação');
  perform tests.sair();
  return next is((select count(*) from solicitacoes where id = sid), 1::bigint, 'a solicitação continua lá');
end $$;

-- config e destinos: só gestão altera.
create or replace function tests.test_config_destinos_so_gestao() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  n int;
  p text;
begin
  foreach p in array array['upa', 'prestador'] loop
    perform tests.como(p);
    update config set franquia = 1;
    get diagnostics n = row_count;
    return next is(n, 0, p || ' não altera config');
    update destinos set ativo = false;
    get diagnostics n = row_count;
    return next is(n, 0, p || ' não altera destinos');
    return next throws_ok($q$ insert into destinos (nome) values ('Hospital Teste RLS') $q$,
      '42501', null, p || ' não insere destino');
  end loop;
  perform tests.como('gestao');
  update config set franquia = 401;
  get diagnostics n = row_count;
  return next is(n, 1, 'gestão altera config');
  return next lives_ok($q$ insert into destinos (nome) values ('Hospital Teste RLS') $q$,
    'gestão insere destino');
  update destinos set ativo = false where nome = 'Hospital Teste RLS';
  get diagnostics n = row_count;
  return next is(n, 1, 'gestão altera destino');
end $$;
