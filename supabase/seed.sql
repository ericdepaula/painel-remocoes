-- seed.sql: SÓ para desenvolvimento/testes (nunca rodar em produção).
-- Cria três usuários de teste (um por perfil), destinos de exemplo, a extensão pgTAP e
-- o schema "tests" com os helpers tests.como(perfil) / tests.sair() usados pelos testes
-- de permissão. Idempotente: pode ser rodado várias vezes (on conflict / create or replace).
-- Senha dos usuários de teste: senha123 (e-mails upa@teste.local, prestador@teste.local, gestao@teste.local).

create extension if not exists pgtap with schema extensions;
create schema if not exists tests;

-- Usuários de teste com ids fixos: ...001 = upa, ...002 = prestador, ...003 = gestao.
-- Colunas de token como '' (o GoTrue falha ao ler NULL nelas) para permitir login real.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  email_change_token_current, phone_change, phone_change_token, reauthentication_token
)
select
  '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
  extensions.crypt('senha123', extensions.gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(),
  '', '', '', '', '', '', '', ''
from (values
  ('00000000-0000-0000-0000-000000000001'::uuid, 'upa@teste.local'),
  ('00000000-0000-0000-0000-000000000002'::uuid, 'prestador@teste.local'),
  ('00000000-0000-0000-0000-000000000003'::uuid, 'gestao@teste.local')
) as u (id, email)
on conflict (id) do nothing;

insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at, last_sign_in_at)
select u.id::text, u.id, jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
       'email', now(), now(), now()
from auth.users u
where u.id in ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002',
               '00000000-0000-0000-0000-000000000003')
on conflict do nothing;

insert into public.perfis (user_id, perfil) values
  ('00000000-0000-0000-0000-000000000001', 'upa'),
  ('00000000-0000-0000-0000-000000000002', 'prestador'),
  ('00000000-0000-0000-0000-000000000003', 'gestao')
on conflict (user_id) do nothing;

insert into public.destinos (nome) values ('Hospital A'), ('Hospital B')
on conflict (nome) do nothing;

-- Passa a agir como o usuário de teste do perfil, até o fim da transação (ou tests.sair()):
-- define request.jwt.claims (sub + role) para auth.uid() e troca o papel para authenticated.
create or replace function tests.como(p text) returns void
language plpgsql as $$
declare
  uid uuid := case p
    when 'upa' then '00000000-0000-0000-0000-000000000001'::uuid
    when 'prestador' then '00000000-0000-0000-0000-000000000002'::uuid
    when 'gestao' then '00000000-0000-0000-0000-000000000003'::uuid
  end;
begin
  if uid is null then
    raise exception 'perfil de teste desconhecido: %', p;
  end if;
  perform set_config('request.jwt.claims',
    json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', uid::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

-- Volta ao papel original da sessão (postgres) e limpa as claims.
create or replace function tests.sair() returns void
language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
end $$;

grant usage on schema tests to authenticated, anon;
grant execute on all functions in schema tests to authenticated, anon;
