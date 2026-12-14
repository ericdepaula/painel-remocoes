-- 0001_schema: esquema base do Painel de Remoções.
-- Cria as tabelas perfis, config (linha única id=1 com os valores padrão), destinos,
-- competencias, contador_diario e solicitacoes; as funções competencia_de() e proximo_id()
-- e o trigger antes_inserir_solicitacao, que gera o número REM-AAAAMMDD-NN e a competência
-- pela data de Brasília (America/Sao_Paulo), não pela de UTC (spec: numeração e competência).
-- Também coloca solicitacoes na publicação supabase_realtime (painel em tempo real).
-- Por quê no banco: numeração e competência não podem depender do relógio/fuso do navegador
-- nem ser forjadas pelo cliente. Permissões (RLS/policies) vêm na 0002, histórico na 0003,
-- regras de edição/RPCs na 0004. Aqui o RLS já fica ligado (nega tudo até a 0002).

-- Perfil de cada usuário do Supabase Auth.
create table public.perfis (
  user_id uuid primary key references auth.users (id) on delete cascade,
  perfil text not null check (perfil in ('upa', 'prestador', 'gestao'))
);

-- Parâmetros do sistema; sempre uma única linha (id = 1).
create table public.config (
  id int primary key default 1 check (id = 1),
  gestao_edita_prestador boolean not null default true,
  franquia int not null default 400,
  limite_atraso_min int not null default 120,
  limite_confirmacao_min int not null default 5
);
insert into public.config (id) values (1) on conflict (id) do nothing;

-- Hospitais/unidades de destino (lista editável pela gestão; desativar em vez de apagar).
create table public.destinos (
  id serial primary key,
  nome text not null unique,
  ativo boolean not null default true
);

-- Competências mensais ('AAAA-MM'); fechada = não aceita mais alterações (regras na 0004).
create table public.competencias (
  mes text primary key check (mes ~ '^\d{4}-\d{2}$'),
  fechada boolean not null default false,
  fechada_em timestamptz,
  fechada_por_nome text
);

-- Último número usado em cada dia (data de Brasília); só o banco escreve aqui.
create table public.contador_diario (
  dia date primary key,
  n int not null
);

create table public.solicitacoes (
  id text primary key,
  -- campos da UPA
  sisreg text,
  nome text,
  idade int,
  hd text,
  recurso text,
  tipo text,
  destino_id int references public.destinos (id),
  destino_outro text,
  solic text,
  iot boolean,
  dva boolean,
  dva_qual text,
  acomp boolean,
  pront boolean,
  vaga_zero boolean,
  h_vaga timestamptz,
  h_cham timestamptz,
  h_confirm timestamptz,
  -- campos do prestador (ida)
  viat text,
  h_upa timestamptz,
  h_sai timestamptz,
  h_dest timestamptz,
  h_lib timestamptz,
  -- retorno (avaliação/exame)
  h_lig timestamptz,
  h_cham2 timestamptz,
  h_confirm2 timestamptz,
  viat2 text,
  h_busca timestamptz,
  h_ret timestamptz,
  -- desfecho (cancelamento = desf 'Cancelada'; não existe coluna "cancel")
  desf text not null default 'Em andamento' check (desf in (
    'Em andamento',
    'Concluída – paciente entregue no destino',
    'Negado – retorno à origem',
    'Cancelada')),
  canc_por text,
  h_canc timestamptz,
  mot_canc text,
  mot_det text,
  obs text,
  obs_pre text,
  -- sistema
  criado_em timestamptz not null default now(),
  criado_por_nome text,
  editado_por_nome text,
  finalizado_em timestamptz,
  competencia text not null,
  campos_gestao text[] not null default '{}'
);
create index solicitacoes_competencia_idx on public.solicitacoes (competencia);
create index solicitacoes_criado_em_idx on public.solicitacoes (criado_em desc);

-- RLS ligado desde já: sem policies ninguém (anon/authenticated) acessa; a 0002 libera por perfil.
alter table public.perfis enable row level security;
alter table public.config enable row level security;
alter table public.destinos enable row level security;
alter table public.competencias enable row level security;
alter table public.contador_diario enable row level security;
alter table public.solicitacoes enable row level security;

-- Competência ('AAAA-MM') de um instante, pelo calendário de Brasília.
-- Ex.: 2026-12-31 23:30-03 (já 01/01 em UTC) -> '2026-12'.
create function public.competencia_de(ts timestamptz) returns text
language sql immutable parallel safe
set search_path = ''
as $$ select to_char(ts at time zone 'America/Sao_Paulo', 'YYYY-MM') $$;

-- Próximo número REM-AAAAMMDD-NN do dia (de Brasília) de ts; NN reinicia a cada dia.
-- Incrementa contador_diario: o "on conflict do update" trava a linha do dia e
-- serializa inserts concorrentes, então não há números repetidos.
-- Acima de 99 no dia o NN cresce para 3 dígitos (nunca trunca).
create function public.proximo_id(ts timestamptz) returns text
language plpgsql volatile
security definer
set search_path = ''
as $$
declare
  d date := (ts at time zone 'America/Sao_Paulo')::date;
  num int;
begin
  insert into public.contador_diario as c (dia, n) values (d, 1)
  on conflict (dia) do update set n = c.n + 1
  returning c.n into num;
  return 'REM-' || to_char(d, 'YYYYMMDD') || '-' || lpad(num::text, greatest(2, length(num::text)), '0');
end $$;
-- Só o trigger (que roda como dono) gera números; clientes não podem "queimar" números.
revoke execute on function public.proximo_id(timestamptz) from public, anon, authenticated;

-- Preenche os campos de sistema de toda nova solicitação (ignora o que o cliente mandar).
create function public.antes_inserir_solicitacao() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.criado_em := now();
  new.id := public.proximo_id(now());
  new.competencia := public.competencia_de(now());
  new.criado_por_nome := new.editado_por_nome;
  new.desf := coalesce(new.desf, 'Em andamento');
  new.campos_gestao := '{}';
  new.finalizado_em := null;
  new.h_confirm := null;
  new.h_confirm2 := null;
  insert into public.competencias (mes) values (new.competencia) on conflict (mes) do nothing;
  return new;
end $$;
revoke execute on function public.antes_inserir_solicitacao() from public, anon, authenticated;

create trigger antes_inserir_solicitacao
before insert on public.solicitacoes
for each row execute function public.antes_inserir_solicitacao();

-- Tempo real: o painel do prestador escuta inserts/updates em solicitacoes.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'solicitacoes') then
    alter publication supabase_realtime add table public.solicitacoes;
  end if;
end $$;
