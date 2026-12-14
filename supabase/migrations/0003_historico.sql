-- 0003_historico: histórico de alterações das solicitações (spec 5.6).
-- Cria a tabela historico (uma linha por campo alterado: solicitação, campo, valor anterior,
-- valor novo, perfil, nome, horário) e o trigger registrar_historico (AFTER INSERT/UPDATE em
-- solicitacoes), que a preenche. Por quê no banco: o histórico é gravado pelo trigger, não
-- pelo frontend, para não poder ser contornado nem forjado; clientes só leem (RLS + revokes).
-- Insert gera uma linha campo '(criada)'; update gera uma linha por coluna alterada, exceto
-- editado_por_nome e campos_gestao (metadados, não dados da remoção). Valores gravados como
-- texto (to_jsonb ->> coluna): booleanos 'true'/'false', horários em ISO 8601.
-- A 0004 acrescenta linhas '(reaberta)' pela RPC de reabertura.
-- Também: retira truncate/delete de authenticated em todas as tabelas do app e faz o
-- trigger de insert da 0002 (checar_campos_insert) falhar fechado se faltar a linha de config.

create table public.historico (
  id bigserial primary key,
  -- FK real: o frontend faz embed historico -> solicitacoes!inner(competencia) no PostgREST.
  -- Sem "on delete cascade": solicitação com histórico não é apagada (histórico completo).
  solicitacao_id text not null references public.solicitacoes (id) on update cascade,
  campo text not null,
  valor_anterior text,
  valor_novo text,
  perfil text not null,  -- 'upa' | 'prestador' | 'gestao' | 'sistema' (sem perfil: dono/service_role)
  nome text,             -- editado_por_nome no momento da alteração
  em timestamptz not null default now()
);
create index historico_solicitacao_em_idx on public.historico (solicitacao_id, em);

-- RLS: quem tem perfil lê (o histórico aparece dentro da solicitação, que todos os perfis
-- abrem); não há policy de insert/update/delete — só o trigger (security definer) grava.
alter table public.historico enable row level security;
create policy historico_ler on public.historico
  for select to authenticated using (public.meu_perfil() is not null);
revoke all on public.historico from anon;
revoke insert, update, delete, truncate on public.historico from authenticated;
revoke all on sequence public.historico_id_seq from anon, authenticated;

-- Ninguém (cliente) apaga ou trunca nada: além de não haver policy de delete, retiramos os
-- privilégios que o Supabase concede por padrão (truncate nem passa pela RLS).
revoke truncate, delete on public.perfis, public.config, public.destinos, public.solicitacoes,
  public.contador_diario, public.competencias, public.historico from authenticated;

-- AFTER INSERT/UPDATE em solicitacoes: grava o histórico (spec 5.6).
-- perfil = meu_perfil() de quem fez a requisição (auth.uid() continua sendo o do JWT mesmo
-- dentro de security definer); sem perfil = 'sistema'. nome = NEW.editado_por_nome.
create function public.registrar_historico() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_perfil text := coalesce(public.meu_perfil(), 'sistema');
  v_old jsonb;
  v_new jsonb;
begin
  if tg_op = 'INSERT' then
    insert into public.historico (solicitacao_id, campo, perfil, nome)
    values (new.id, '(criada)', v_perfil, new.editado_por_nome);
    return null;
  end if;

  v_old := to_jsonb(old);
  v_new := to_jsonb(new);
  insert into public.historico (solicitacao_id, campo, valor_anterior, valor_novo, perfil, nome)
  select new.id, n.key, v_old ->> n.key, v_new ->> n.key, v_perfil, new.editado_por_nome
  from jsonb_each(v_new) n
  where n.value is distinct from (v_old -> n.key)
    and n.key not in ('editado_por_nome', 'campos_gestao');
  return null;
end $$;
revoke execute on function public.registrar_historico() from public, anon, authenticated;

create trigger registrar_historico
after insert or update on public.solicitacoes
for each row execute function public.registrar_historico();

-- Substitui a função da 0002 (já aplicada): idêntica, exceto que a leitura de
-- config.gestao_edita_prestador usa coalesce(..., false) — sem a linha de config a gestão
-- NÃO pode preencher campos do prestador (falha fechada, spec 5.2).
create or replace function public.checar_campos_insert() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  campos_prestador constant text[] := array['viat', 'h_upa', 'h_sai', 'h_dest', 'h_lib',
    'obs_pre', 'viat2', 'h_busca', 'h_ret'];
  perfil text := public.meu_perfil();
  preenchidos text[];
begin
  if coalesce(btrim(new.editado_por_nome), '') = '' then
    raise exception 'Informe seu nome' using errcode = 'P0001';
  end if;

  if current_setting('app.sistema', true) = 'on' or perfil is null then
    return new;
  end if;

  select coalesce(array_agg(n.key), '{}') into preenchidos
  from jsonb_each(to_jsonb(new)) n
  where n.key = any (campos_prestador) and n.value <> 'null'::jsonb;

  if preenchidos <> '{}' then
    if perfil = 'upa' or (perfil = 'gestao' and not coalesce(
        (select c.gestao_edita_prestador from public.config c where c.id = 1), false)) then
      raise exception 'O perfil % não pode preencher o campo %', perfil, preenchidos[1]
        using errcode = 'P0001';
    end if;
    if perfil = 'gestao' then
      new.campos_gestao := preenchidos;
    end if;
  end if;

  return new;
end $$;
revoke execute on function public.checar_campos_insert() from public, anon, authenticated;
