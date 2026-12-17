-- 0009_push_pendentes: avisos essenciais perdidos chegam a todo aparelho, não só no Android (dez/2026).
-- Problema: com o celular sem internet, o serviço de push da Apple guarda só o ÚLTIMO aviso; o Google guarda todos.
-- Solução: a Edge Function grava cada aviso essencial enviado em push_enviados (mesmo texto do push: sem dado de
-- paciente). Ao receber qualquer push, o service worker chama avisos_pendentes e mostra os que ainda não mostrou.
-- - avisos_pendentes(endpoint, auth, desde): chamada pelo service worker, que não tem sessão (anon). Prova de posse:
--   endpoint + auth da inscrição (o auth é um segredo de 16 bytes que só o aparelho e o banco conhecem). Devolve
--   só avisos das últimas 5 h (mesmo prazo do TTL dos essenciais) para o perfil atual do dono da inscrição, até 20.
-- - push_enviados não é lida por ninguém além dessas funções (RLS ligada, sem policy). A Edge Function apaga as
--   linhas com mais de 1 dia a cada envio.

create table public.push_enviados (
  id bigint generated always as identity primary key,
  criado_em timestamptz not null default now(),
  perfis text[] not null,
  title text not null,
  body text not null,
  tag text not null
);
create index push_enviados_criado_idx on public.push_enviados (criado_em);
alter table public.push_enviados enable row level security;
revoke all on public.push_enviados from anon, authenticated;

create function public.avisos_pendentes(p_endpoint text, p_auth text, p_desde bigint)
returns table (id bigint, title text, body text, tag text, url text)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.title, e.body, e.tag, '/' || p.perfil
  from public.push_inscricoes i
  join public.perfis p on p.user_id = i.user_id
  join public.push_enviados e on p.perfil = any (e.perfis)
  where i.endpoint = p_endpoint and i.auth = p_auth
    and e.id > p_desde and e.criado_em > now() - interval '5 hours'
  order by e.id
  limit 20
$$;
revoke execute on function public.avisos_pendentes(text, text, bigint) from public;
grant execute on function public.avisos_pendentes(text, text, bigint) to anon, authenticated;
