-- 0002_permissoes: quem pode ver e alterar o quê (spec 5.2 e 5.3).
-- Cria meu_perfil() (perfil do usuário logado, lido de perfis), as policies de RLS de todas
-- as tabelas da 0001 e os triggers que decidem, por perfil, quais COLUNAS de solicitacoes
-- podem ser gravadas: t1_checar_campos (BEFORE UPDATE) e t1_checar_campos_insert (BEFORE INSERT).
-- Por quê no banco: RLS só filtra linhas; a regra "UPA não grava campo do prestador",
-- a marca "preenchido pela gestão" e a proteção dos campos de sistema precisam valer
-- mesmo para quem chama a API do Supabase direto, sem passar pela tela.
-- Campos de sistema só mudam com a setting de transação app.sistema = 'on', ligada apenas
-- por funções security definer do próprio banco (RPCs das próximas migrations).
-- O nome do trigger começa com "t1_" porque o Postgres dispara triggers do mesmo evento em
-- ordem alfabética e a 0004 acrescenta t2_validar, que deve rodar depois deste.
-- historico tem RLS própria na 0003.

-- Perfil ('upa' | 'prestador' | 'gestao') do usuário logado; null se não tiver linha em perfis.
create function public.meu_perfil() returns text
language sql stable
security definer
set search_path = ''
as $$ select p.perfil from public.perfis p where p.user_id = auth.uid() $$;
revoke execute on function public.meu_perfil() from public, anon;
grant execute on function public.meu_perfil() to authenticated;

-- anon (não logado) não acessa nenhuma tabela: além de não haver policy para anon,
-- retiramos os privilégios que o Supabase concede por padrão.
revoke all on public.perfis, public.config, public.destinos, public.competencias,
  public.contador_diario, public.solicitacoes from anon;
-- contador_diario é só do banco (proximo_id roda como dono): nenhum cliente acessa.
revoke all on public.contador_diario from authenticated;
-- Ninguém apaga solicitações (spec 5.6: histórico completo): não há policy de delete,
-- então um delete de cliente simplesmente não atinge nenhuma linha.

-- perfis: cada usuário lê só a própria linha (o frontend descobre seu perfil por aqui).
create policy perfis_ler_proprio on public.perfis
  for select to authenticated using (user_id = auth.uid());

-- config: todos com perfil leem; só a gestão altera (spec 5.2: liga/desliga a edição do prestador).
create policy config_ler on public.config
  for select to authenticated using (public.meu_perfil() is not null);
create policy config_alterar_gestao on public.config
  for update to authenticated
  using (public.meu_perfil() = 'gestao') with check (public.meu_perfil() = 'gestao');

-- destinos: todos com perfil leem; só a gestão cadastra e altera (desativa em vez de apagar).
create policy destinos_ler on public.destinos
  for select to authenticated using (public.meu_perfil() is not null);
create policy destinos_inserir_gestao on public.destinos
  for insert to authenticated with check (public.meu_perfil() = 'gestao');
create policy destinos_alterar_gestao on public.destinos
  for update to authenticated
  using (public.meu_perfil() = 'gestao') with check (public.meu_perfil() = 'gestao');

-- competencias: todos com perfil leem; escrita só pelas RPCs de fechar/reabrir (0004).
create policy competencias_ler on public.competencias
  for select to authenticated using (public.meu_perfil() is not null);

-- solicitacoes: todos com perfil leem; UPA e gestão criam (spec 5.2, matriz de acesso);
-- os três alteram, mas as colunas permitidas são decididas pelo trigger t1_checar_campos.
create policy solicitacoes_ler on public.solicitacoes
  for select to authenticated using (public.meu_perfil() is not null);
create policy solicitacoes_inserir on public.solicitacoes
  for insert to authenticated with check (public.meu_perfil() in ('upa', 'gestao'));
create policy solicitacoes_alterar on public.solicitacoes
  for update to authenticated
  using (public.meu_perfil() is not null) with check (public.meu_perfil() is not null);

-- Grupos de campos de solicitacoes por responsável (spec 5.3).
-- MANTER EM SINCRONIA com src/lib/campos.js (CAMPOS_UPA, CAMPOS_PRESTADOR, CAMPOS_AMBOS):
-- se mudar aqui, mude lá, e vice-versa. As listas se repetem nas duas funções abaixo.

-- BEFORE UPDATE: aceita só as colunas que o perfil pode alterar e mantém campos_gestao.
-- - upa: CAMPOS_UPA + CAMPOS_AMBOS; prestador: CAMPOS_PRESTADOR + CAMPOS_AMBOS;
--   gestao: CAMPOS_UPA + CAMPOS_AMBOS + (CAMPOS_PRESTADOR se config.gestao_edita_prestador);
--   todos: editado_por_nome (obrigatório, spec 5.2 "Seu nome").
-- - campos_gestao (spec 5.2 "preenchido pela gestão"): o valor enviado pelo cliente é
--   descartado; gestão alterando campo do prestador acrescenta o nome dele, prestador
--   alterando o campo o remove.
-- - Colunas de sistema só mudam com app.sistema = 'on' (RPCs security definer).
-- - Sem perfil (postgres/service_role; clientes sem perfil já são barrados pela RLS):
--   qualquer coluna comum, mas nunca as de sistema.
create function public.checar_campos() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  campos_upa constant text[] := array['sisreg', 'nome', 'idade', 'hd', 'recurso', 'tipo',
    'destino_id', 'destino_outro', 'solic', 'iot', 'dva', 'dva_qual', 'acomp', 'pront',
    'vaga_zero', 'h_vaga', 'h_cham', 'h_lig', 'h_cham2'];
  campos_prestador constant text[] := array['viat', 'h_upa', 'h_sai', 'h_dest', 'h_lib',
    'obs_pre', 'viat2', 'h_busca', 'h_ret'];
  campos_ambos constant text[] := array['desf', 'canc_por', 'h_canc', 'mot_canc', 'mot_det', 'obs'];
  campos_sistema constant text[] := array['id', 'criado_em', 'criado_por_nome', 'finalizado_em',
    'competencia', 'campos_gestao', 'h_confirm', 'h_confirm2'];
  perfil text := public.meu_perfil();
  permitidos text[];
  campo text;
begin
  if coalesce(btrim(new.editado_por_nome), '') = '' then
    raise exception 'Informe seu nome' using errcode = 'P0001';
  end if;

  if current_setting('app.sistema', true) = 'on' then
    return new;
  end if;

  -- campos_gestao é mantido aqui, nunca pelo cliente.
  new.campos_gestao := old.campos_gestao;

  permitidos := case perfil
    when 'upa' then campos_upa || campos_ambos
    when 'prestador' then campos_prestador || campos_ambos
    when 'gestao' then campos_upa || campos_ambos
      || case when (select c.gestao_edita_prestador from public.config c where c.id = 1)
              then campos_prestador else '{}'::text[] end
    else null  -- sem perfil: só as colunas de sistema são verificadas
  end;

  for campo in
    select n.key from jsonb_each(to_jsonb(new)) n
    where n.value is distinct from (to_jsonb(old) -> n.key)
  loop
    if campo = 'editado_por_nome' then
      continue;
    elsif campo = any (campos_sistema) then
      raise exception 'O campo % é preenchido pelo sistema e não pode ser alterado', campo
        using errcode = 'P0001';
    elsif permitidos is not null and not campo = any (permitidos) then
      raise exception 'O perfil % não pode alterar o campo %', perfil, campo
        using errcode = 'P0001';
    end if;

    if campo = any (campos_prestador) then
      if perfil = 'gestao' and not campo = any (new.campos_gestao) then
        new.campos_gestao := array_append(new.campos_gestao, campo);
      elsif perfil = 'prestador' then
        new.campos_gestao := array_remove(new.campos_gestao, campo);
      end if;
    end if;
  end loop;

  return new;
end $$;
revoke execute on function public.checar_campos() from public, anon, authenticated;

create trigger t1_checar_campos
before update on public.solicitacoes
for each row execute function public.checar_campos();

-- BEFORE INSERT (roda depois de antes_inserir_solicitacao, que já forçou os campos de
-- sistema): nome obrigatório; UPA não cria já com campos do prestador; gestão só com
-- config.gestao_edita_prestador, e esses campos entram em campos_gestao (spec 5.2).
create function public.checar_campos_insert() returns trigger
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
    if perfil = 'upa' or (perfil = 'gestao' and not
        (select c.gestao_edita_prestador from public.config c where c.id = 1)) then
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

create trigger t1_checar_campos_insert
before insert on public.solicitacoes
for each row execute function public.checar_campos_insert();
