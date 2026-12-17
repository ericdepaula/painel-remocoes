-- Testes pgTAP da migration 0009_push_pendentes: avisos_pendentes só responde a quem tem endpoint + auth,
-- só para o perfil atual do dono da inscrição, só depois de "desde" e só das últimas 5 h.
create or replace function tests.test_push09_pendentes() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  v_a bigint;
  v_b bigint;
begin
  perform tests.como('upa');
  perform registrar_push('https://push.teste/p', 'k', 'segredo', 'todas');
  perform tests.sair();

  insert into push_enviados (perfis, title, body, tag, criado_em)
    values ('{upa,gestao}', 'Velho', 'x', 't0', now() - interval '6 hours');
  insert into push_enviados (perfis, title, body, tag) values ('{upa,gestao}', 'A', 'x', 'ta') returning id into v_a;
  insert into push_enviados (perfis, title, body, tag) values ('{prestador}', 'Outro perfil', 'x', 'tp');
  insert into push_enviados (perfis, title, body, tag) values ('{upa}', 'B', 'x', 'tb') returning id into v_b;

  return next is((select array_agg(title order by id) from avisos_pendentes('https://push.teste/p', 'segredo', 0)),
    '{A,B}'::text[], 'só do perfil e das últimas 5 h');
  return next is((select array_agg(title) from avisos_pendentes('https://push.teste/p', 'segredo', v_a)),
    '{B}'::text[], 'só depois de desde');
  return next is((select url from avisos_pendentes('https://push.teste/p', 'segredo', v_a)), '/upa', 'url do perfil');
  return next is((select count(*)::int from avisos_pendentes('https://push.teste/p', 'errado', 0)), 0,
    'auth errado: nada');

  perform set_config('role', 'anon', true);
  return next lives_ok($q$ select * from avisos_pendentes('https://push.teste/p', 'segredo', 0) $q$, 'anon chama a RPC');
  return next throws_ok($q$ select * from push_enviados $q$, '42501', null, 'anon não lê a tabela');
  perform tests.sair();
end $$;
