-- 0005_push: notificação no celular do prestador (Web Push, spec 5.5).
-- Cria a tabela push_inscricoes (uma linha por aparelho/navegador inscrito: endpoint e chaves
-- da inscrição Web Push) com RLS — só o perfil prestador se inscreve; cada usuário vê/apaga
-- só as próprias — e o gatilho notificar_prestador (AFTER INSERT/UPDATE em solicitacoes) que
-- chama a Edge Function notificar-prestador via pg_net (HTTP assíncrono, enviado após o commit).
-- Por quê no banco: assim o aviso sai mesmo com o painel fechado, sem depender de nenhum
-- navegador aberto, e faz o papel do "Database Webhook" do Dashboard, versionado aqui.
-- A URL da função e o segredo do header x-webhook-secret NÃO ficam neste arquivo: são lidos do
-- Supabase Vault (nomes 'notificar_prestador_url' e 'notificar_prestador_secret'), gravados com
-- `node scripts/db.mjs vault-set <nome> <VARIAVEL_DO_ENV>` (ver docs de operação).

create extension if not exists pg_net with schema extensions;

create table public.push_inscricoes (
  endpoint text primary key,
  p256dh text not null,
  auth text not null,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  criado_em timestamptz not null default now()
);
create index push_inscricoes_user_idx on public.push_inscricoes (user_id);

-- RLS: só o prestador se inscreve, e só em seu próprio nome; cada usuário vê e apaga só as
-- próprias inscrições. Sem policy de update (o frontend usa insert ... on conflict do nothing).
-- A Edge Function lê todas com a service_role (que ignora RLS).
alter table public.push_inscricoes enable row level security;
create policy push_inscricoes_ler on public.push_inscricoes
  for select to authenticated using (user_id = auth.uid());
create policy push_inscricoes_inserir on public.push_inscricoes
  for insert to authenticated
  with check (public.meu_perfil() = 'prestador' and user_id = auth.uid());
create policy push_inscricoes_apagar on public.push_inscricoes
  for delete to authenticated using (user_id = auth.uid());
revoke all on public.push_inscricoes from anon;
revoke update, truncate on public.push_inscricoes from authenticated;

-- Quando avisar o prestador (spec 5.5): solicitação nova (INSERT) ou pedido de retorno do
-- paciente (h_cham2 passou de nulo para preenchido). Separada do gatilho para ser testável.
create function public.push_deve_notificar(p_op text, p_old_h_cham2 timestamptz, p_new_h_cham2 timestamptz)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_op = 'INSERT' or (p_op = 'UPDATE' and p_old_h_cham2 is null and p_new_h_cham2 is not null)
$$;

-- AFTER INSERT/UPDATE em solicitacoes: enfileira POST para a Edge Function com o payload no
-- formato do Database Webhook (type, table, schema, record, old_record). O record leva só o
-- necessário para a notificação — nunca nome do paciente nem HD (spec 5.5). Qualquer falha
-- (segredo ausente no Vault, pg_net indisponível) vira WARNING: a gravação do usuário segue.
create function public.notificar_prestador() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_segredo text;
  v_destino text;
begin
  if not public.push_deve_notificar(tg_op,
       case when tg_op = 'UPDATE' then old.h_cham2 end, new.h_cham2) then
    return null;
  end if;

  begin
    select decrypted_secret into v_url
      from vault.decrypted_secrets where name = 'notificar_prestador_url';
    select decrypted_secret into v_segredo
      from vault.decrypted_secrets where name = 'notificar_prestador_secret';
    if coalesce(v_url, '') = '' or coalesce(v_segredo, '') = '' then
      raise warning 'notificar_prestador: segredos ausentes no Vault; push não enviado (%)', new.id;
      return null;
    end if;

    select d.nome into v_destino from public.destinos d where d.id = new.destino_id;

    perform net.http_post(
      url := v_url,
      body := jsonb_build_object(
        'type', tg_op,
        'table', 'solicitacoes',
        'schema', 'public',
        'record', jsonb_build_object(
          'id', new.id, 'recurso', new.recurso, 'destino_id', new.destino_id,
          'destino_nome', coalesce(v_destino, new.destino_outro),
          'iot', new.iot, 'vaga_zero', new.vaga_zero, 'h_cham2', new.h_cham2),
        'old_record', case when tg_op = 'UPDATE'
          then jsonb_build_object('id', old.id, 'h_cham2', old.h_cham2) end),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-webhook-secret', v_segredo),
      timeout_milliseconds := 10000);
  exception when others then
    raise warning 'notificar_prestador: falha ao enfileirar push (%): %', new.id, sqlerrm;
  end;
  return null;
end $$;
revoke execute on function public.notificar_prestador() from public, anon, authenticated;

create trigger t3_notificar_prestador
  after insert or update on public.solicitacoes
  for each row execute function public.notificar_prestador();
