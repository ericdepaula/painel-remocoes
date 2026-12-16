-- Testes pgTAP da migration 0007_push_todos_perfis: classificação das alterações (push_evento),
-- inscrição de qualquer perfil pela RPC registrar_push (com modo) e o payload novo do gatilho
-- (autor, evento, essencial, campos; nunca nome/HD/destino_outro/valores de campo).
-- runtests desfaz tudo ao final de cada teste: nenhuma requisição enfileirada é enviada.

-- push_evento: regra de classificação, em ordem (INSERT, campos alterados, reabertura, finalização,
-- crítica, retorno, alteração comum).
create or replace function tests.test_push07_evento() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  base jsonb := '{"desf":"Em andamento","iot":false,"vaga_zero":null,"h_cham2":null,"obs":null,
    "viat":null,"h_upa":null,"editado_por_nome":"Ana","campos_gestao":"{}","finalizado_em":null}';
  r jsonb;
begin
  r := push_evento('INSERT', null, base);
  return next is(r ->> 'evento', 'nova', 'INSERT = nova');
  return next ok((r ->> 'essencial')::boolean, 'nova é essencial');
  return next is(r -> 'campos', '[]'::jsonb, 'nova sem campos');

  return next ok(push_evento('UPDATE', base, base || '{"editado_por_nome":"Bia"}') is null,
    'só editado_por_nome mudou: null');

  r := push_evento('UPDATE', base, base || '{"obs":"x"}');
  return next is(r ->> 'evento', 'alteracao', 'obs mudou = alteracao');
  return next ok(not (r ->> 'essencial')::boolean, 'alteracao não é essencial');
  return next is(r -> 'campos', '["obs"]'::jsonb, 'campos = obs');

  r := push_evento('UPDATE', base, base || '{"viat":"V1","h_upa":"2026-01-01T10:00:00Z"}');
  return next is(r -> 'campos', '["h_upa","viat"]'::jsonb, 'campos ordenados');

  r := push_evento('UPDATE', base, base || '{"desf":"Cancelada"}');
  return next is(r ->> 'evento', 'finalizada', 'desf Cancelada = finalizada');
  return next ok((r ->> 'essencial')::boolean, 'finalizada é essencial');

  return next ok(push_evento('UPDATE', base || '{"desf":"Cancelada"}', base || '{"desf":"Cancelada","obs":"y"}') is null,
    'correção em ficha finalizada: null');
  return next ok(push_evento('UPDATE', base || '{"desf":"Cancelada"}',
      base || '{"desf":"Cancelada","finalizado_em":"2026-01-01T10:00:00Z"}') is null,
    'só finalizado_em mudou: null');

  r := push_evento('UPDATE', base || '{"desf":"Cancelada"}', base);
  return next is(r ->> 'evento', 'reaberta', 'Cancelada -> Em andamento = reaberta');
  return next ok((r ->> 'essencial')::boolean, 'reaberta é essencial');

  r := push_evento('UPDATE', base, base || '{"iot":true}');
  return next is(r ->> 'evento', 'critica', 'iot false -> true = critica');
  r := push_evento('UPDATE', base, base || '{"vaga_zero":true}');
  return next is(r ->> 'evento', 'critica', 'vaga_zero null -> true = critica');
  r := push_evento('UPDATE', base, base || '{"h_cham2":"2026-01-01T10:00:00Z"}');
  return next is(r ->> 'evento', 'retorno', 'h_cham2 null -> valor = retorno');
  return next ok((r ->> 'essencial')::boolean, 'retorno é essencial');
end $$;

-- registrar_push: qualquer perfil se inscreve (com modo); mesma endpoint passa para o último.
create or replace function tests.test_push07_registrar() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
begin
  perform tests.como('upa');
  return next lives_ok($q$ select registrar_push('https://push.teste/a', 'k', 'a', 'todas') $q$, 'upa registra');
  perform tests.como('prestador');
  return next lives_ok($q$ select registrar_push('https://push.teste/b', 'k', 'a', 'todas') $q$, 'prestador registra');
  perform tests.como('gestao');
  return next lives_ok($q$ select registrar_push('https://push.teste/c', 'k', 'a', 'essencial') $q$, 'gestão registra');
  return next throws_ok($q$ select registrar_push('https://push.teste/d', 'k', 'a', 'x') $q$,
    null, null, 'modo inválido recusado');
  return next throws_ok(
    $q$ insert into push_inscricoes (endpoint, p256dh, auth) values ('https://push.teste/e', 'k', 'a') $q$,
    '42501', null, 'insert direto recusado');
  perform tests.sair();
  return next is((select user_id from push_inscricoes where endpoint = 'https://push.teste/a'),
    '00000000-0000-0000-0000-000000000001'::uuid, 'user_id da UPA');
  return next is((select user_id from push_inscricoes where endpoint = 'https://push.teste/b'),
    '00000000-0000-0000-0000-000000000002'::uuid, 'user_id do prestador');
  return next is((select modo from push_inscricoes where endpoint = 'https://push.teste/c'), 'essencial',
    'modo gravado');

  -- Mesmo aparelho entra com outra conta: a inscrição passa para a nova conta e o novo modo.
  perform tests.como('gestao');
  perform registrar_push('https://push.teste/a', 'k2', 'a2', 'essencial');
  perform tests.sair();
  return next is((select count(*)::int from push_inscricoes where endpoint = 'https://push.teste/a'), 1,
    'não duplica');
  return next is((select user_id from push_inscricoes where endpoint = 'https://push.teste/a'),
    '00000000-0000-0000-0000-000000000003'::uuid, 'user_id passa para o último');
  return next is((select modo from push_inscricoes where endpoint = 'https://push.teste/a'), 'essencial',
    'modo passa para o último');
end $$;

-- Gatilho: payload novo (autor, evento, campos), update sem mudança real não enfileira, e nada de
-- dados do paciente nem valores de campos no corpo.
create or replace function tests.test_push07_gatilho() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text;
  antes bigint;
  req record;
  corpo jsonb;
  texto text;
begin
  if not exists (select 1 from vault.decrypted_secrets where name = 'notificar_prestador_url') then
    perform vault.create_secret('https://exemplo.invalid/functions/v1/notificar-prestador', 'notificar_prestador_url');
  end if;
  if not exists (select 1 from vault.decrypted_secrets where name = 'notificar_prestador_secret') then
    perform vault.create_secret('segredo-de-teste', 'notificar_prestador_secret');
  end if;
  select coalesce(max(id), 0) into antes from net.http_request_queue;

  perform tests.como('upa');
  insert into solicitacoes (nome, hd, recurso, tipo, destino_outro, editado_por_nome)
  values ('Paciente Sigiloso', 'HD Sigiloso', 'USA – UTI móvel', 'Alta para casa', 'Rua Sigilosa 1', 'Ana')
  returning id into sid;
  perform tests.sair();
  return next is((select count(*)::int from net.http_request_queue where id > antes), 1, 'INSERT enfileira 1');
  select * into req from net.http_request_queue where id > antes order by id desc limit 1;
  corpo := convert_from(req.body, 'utf8')::jsonb;
  return next is(corpo ->> 'autor', 'upa', 'autor upa');
  return next is(corpo ->> 'evento', 'nova', 'evento nova');
  return next is(corpo -> 'record' ->> 'id', sid, 'record.id');
  return next ok(not corpo ? 'old_record', 'sem old_record');
  return next is(corpo -> 'record' ->> 'destino_nome', 'Domicílio', 'destino_nome');

  perform tests.como('upa');
  update solicitacoes set editado_por_nome = 'Bia' where id = sid;
  perform tests.sair();
  return next is((select count(*)::int from net.http_request_queue where id > antes), 1,
    'só editado_por_nome não enfileira');

  perform tests.como('prestador');
  update solicitacoes set viat = 'Sigiloso-VIAT', editado_por_nome = 'Caio' where id = sid;
  perform tests.sair();
  return next is((select count(*)::int from net.http_request_queue where id > antes), 2,
    'alteração do prestador enfileira');
  select * into req from net.http_request_queue where id > antes order by id desc limit 1;
  texto := convert_from(req.body, 'utf8');
  corpo := texto::jsonb;
  return next is(corpo ->> 'autor', 'prestador', 'autor prestador');
  return next is(corpo ->> 'evento', 'alteracao', 'evento alteracao');
  return next is((corpo ->> 'essencial')::boolean, false, 'não essencial');
  return next is(corpo -> 'campos', '["viat"]'::jsonb, 'campos = viat');
  return next ok(texto not like '%Sigiloso%' and texto not like '%Sigilosa%',
    'corpo sem nome, HD, destino_outro nem valor gravado');
end $$;
