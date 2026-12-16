-- Testes pgTAP da migration 0005_push (spec 5.5), ajustados pela 0007: RLS de push_inscricoes
-- (cada um vê/apaga só as próprias; a inscrição agora é pela RPC registrar_push, testada em
-- 07_push_todos_perfis.sql) e o gatilho que chama a Edge Function notificar-prestador via
-- pg_net (header secreto, URL do Vault, sem dados do paciente). Quando notificar (push_evento)
-- e o payload novo (autor, evento, campos) são testados no 07.
-- runtests desfaz tudo ao final de cada teste: nenhuma requisição enfileirada é enviada
-- (o pg_net só processa a fila após o commit).

-- Prestador não vê nem apaga inscrição de outro usuário; apaga a própria.
create or replace function tests.test_push_so_as_proprias() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
begin
  insert into push_inscricoes (endpoint, p256dh, auth, user_id) values
    ('https://push.teste/de-outro', 'k', 'a', '00000000-0000-0000-0000-000000000003'),
    ('https://push.teste/minha', 'k', 'a', '00000000-0000-0000-0000-000000000002');
  perform tests.como('prestador');
  return next is((select count(*)::int from push_inscricoes where endpoint = 'https://push.teste/de-outro'), 0,
    'prestador não vê inscrição de outro usuário');
  return next is((select count(*)::int from push_inscricoes where endpoint = 'https://push.teste/minha'), 1,
    'prestador vê a própria inscrição');
  delete from push_inscricoes where endpoint in ('https://push.teste/de-outro', 'https://push.teste/minha');
  perform tests.sair();
  return next is((select count(*)::int from push_inscricoes where endpoint = 'https://push.teste/de-outro'), 1,
    'inscrição de outro usuário continua lá');
  return next is((select count(*)::int from push_inscricoes where endpoint = 'https://push.teste/minha'), 0,
    'prestador apagou a própria');
end $$;

-- anon sem acesso; authenticated sem update/truncate.
create or replace function tests.test_push_privilegios() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
begin
  return next ok(not has_table_privilege('anon', 'public.push_inscricoes', 'select'), 'anon não lê');
  return next ok(not has_table_privilege('anon', 'public.push_inscricoes', 'insert'), 'anon não insere');
  return next ok(not has_table_privilege('authenticated', 'public.push_inscricoes', 'truncate'), 'authenticated não trunca');
  return next ok(not has_table_privilege('authenticated', 'public.push_inscricoes', 'update'), 'authenticated não altera');
end $$;

-- O gatilho enfileira a chamada HTTP só quando deve, com o header secreto e sem dados do paciente.
create or replace function tests.test_push_gatilho_enfileira() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text;
  antes bigint;
  v_url text;
  req record;
begin
  -- Garante segredos no Vault durante o teste (desfeitos ao final se foram criados aqui).
  if not exists (select 1 from vault.decrypted_secrets where name = 'notificar_prestador_url') then
    perform vault.create_secret('https://exemplo.invalid/functions/v1/notificar-prestador', 'notificar_prestador_url');
  end if;
  if not exists (select 1 from vault.decrypted_secrets where name = 'notificar_prestador_secret') then
    perform vault.create_secret('segredo-de-teste', 'notificar_prestador_secret');
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'notificar_prestador_url';
  select coalesce(max(id), 0) into antes from net.http_request_queue;

  perform tests.como('upa');
  insert into solicitacoes (nome, hd, recurso, iot, editado_por_nome)
  values ('Paciente Sigiloso', 'Diagnóstico Sigiloso', 'USA – UTI móvel', true, 'Ana') returning id into sid;
  perform tests.sair();  -- a fila do pg_net só é legível pelo dono
  return next is((select count(*)::int from net.http_request_queue where id > antes), 1,
    'INSERT enfileira uma chamada');
  select * into req from net.http_request_queue where id > antes order by id desc limit 1;
  return next is(req.method, 'POST', 'método POST');
  return next is(req.url, v_url, 'URL lida do Vault');
  return next ok(req.headers ? 'x-webhook-secret', 'header x-webhook-secret presente');
  return next is(convert_from(req.body, 'utf8')::jsonb ->> 'type', 'INSERT', 'payload type = INSERT');
  return next is(convert_from(req.body, 'utf8')::jsonb -> 'record' ->> 'id', sid, 'payload record.id');
  return next ok(convert_from(req.body, 'utf8') not like '%Sigiloso%', 'payload sem nome nem HD do paciente');

  perform tests.como('upa');
  update solicitacoes set obs = 'x', editado_por_nome = 'Ana' where id = sid;
  perform tests.sair();
  return next is((select count(*)::int from net.http_request_queue where id > antes), 2,
    'alteração comum (obs) também enfileira (0007)');
  select * into req from net.http_request_queue where id > antes order by id desc limit 1;
  return next is(convert_from(req.body, 'utf8')::jsonb ->> 'type', 'UPDATE', 'payload type = UPDATE');
  return next ok(not convert_from(req.body, 'utf8')::jsonb ? 'old_record', 'payload sem old_record (0007)');
  return next ok(convert_from(req.body, 'utf8') not like '%Sigiloso%', 'UPDATE também sem nome nem HD');
end $$;

-- Sem os segredos no Vault, o gatilho não derruba a gravação do usuário (só pula a chamada).
create or replace function tests.test_push_sem_vault_nao_falha() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  antes bigint;
begin
  delete from vault.secrets where name in ('notificar_prestador_url', 'notificar_prestador_secret');
  select coalesce(max(id), 0) into antes from net.http_request_queue;
  perform tests.como('upa');
  return next lives_ok(
    $q$ insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste', 'Ana') $q$,
    'insert funciona sem segredos no Vault');
  perform tests.sair();
  return next is((select count(*)::int from net.http_request_queue where id > antes), 0,
    'nada enfileirado sem segredos');
end $$;
