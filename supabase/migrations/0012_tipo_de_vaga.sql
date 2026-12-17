-- 0012_tipo_de_vaga: limite de atraso por tipo de vaga e retorno com o mesmo fluxo da saída (pedido do dono, 12/2026).
-- - solicitacoes.tipo_vaga substitui a pergunta "Vaga zero?". Limites (chamado -> ambulância na UPA):
--   Vaga zero 30 min, UTI 60 min, Enfermaria e Sem vaga 120 min, na config; só mudam pelo SQL Editor (0011).
-- - vaga_zero continua existindo, calculada: alertas e push críticos dependem dela. O gatilho aceita os dois
--   sentidos para que um painel aberto com a versão antiga siga gravando. Solicitação antiga sem tipo_vaga não
--   é alterada (a tela lê vaga_zero). "Obrigatório em solicitação nova" é só da tela, pelo mesmo motivo.
-- - Retorno: h_sai2 (saída do destino) e h_lib2 (equipe liberada na unidade), preenchidos pelo prestador.
-- - As três funções abaixo são cópias da versão vigente (0002, 0003 e 0006) só com os campos novos.

alter table public.solicitacoes
  add column tipo_vaga text check (tipo_vaga in ('Vaga zero', 'UTI', 'Enfermaria', 'Sem vaga')),
  add column h_sai2 timestamptz,
  add column h_lib2 timestamptz;

-- limite_atraso_min (120) segue valendo para Enfermaria, Sem vaga e solicitação sem tipo informado.
alter table public.config
  add column limite_vaga_zero_min int not null default 30,
  add column limite_vaga_uti_min int not null default 60;

create function public.sincronizar_vaga() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.tipo_vaga is not null then
      new.vaga_zero := new.tipo_vaga = 'Vaga zero';
    elsif new.vaga_zero then
      new.tipo_vaga := 'Vaga zero';
    end if;
  elsif new.tipo_vaga is distinct from old.tipo_vaga then
    new.vaga_zero := new.tipo_vaga = 'Vaga zero';
  elsif new.vaga_zero is distinct from old.vaga_zero then
    new.tipo_vaga := case when new.vaga_zero then 'Vaga zero'
                          when old.tipo_vaga = 'Vaga zero' then null
                          else old.tipo_vaga end;
  end if;
  return new;
end $$;
revoke execute on function public.sincronizar_vaga() from public, anon, authenticated;

-- t0: antes de t1 (permissão por campo) e t2 (validação).
create trigger t0_sincronizar_vaga
before insert or update on public.solicitacoes
for each row execute function public.sincronizar_vaga();

-- Igual à 0002, mais tipo_vaga (UPA) e h_sai2/h_lib2 (prestador).
create or replace function public.checar_campos() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  campos_upa constant text[] := array['sisreg', 'nome', 'idade', 'hd', 'recurso', 'tipo',
    'destino_id', 'destino_outro', 'solic', 'iot', 'dva', 'dva_qual', 'acomp', 'pront',
    'tipo_vaga', 'vaga_zero', 'h_vaga', 'h_cham', 'h_lig', 'h_cham2'];
  campos_prestador constant text[] := array['viat', 'h_upa', 'h_sai', 'h_dest', 'h_lib',
    'obs_pre', 'viat2', 'h_busca', 'h_sai2', 'h_ret', 'h_lib2'];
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

-- Igual à 0003, mais h_sai2/h_lib2.
create or replace function public.checar_campos_insert() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  campos_prestador constant text[] := array['viat', 'h_upa', 'h_sai', 'h_dest', 'h_lib',
    'obs_pre', 'viat2', 'h_busca', 'h_sai2', 'h_ret', 'h_lib2'];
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

-- Igual à 0006, mais h_sai2/h_lib2 nos rótulos e na ordem dos horários.
create or replace function public.validar_solicitacao() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Rótulos da tela (src/lib/campos.js, ROTULOS): a mensagem vai direto para o usuário.
  rotulos constant jsonb := '{
    "h_vaga": "Liberação da vaga",
    "h_cham": "Data e hora da solicitação do chamado",
    "h_confirm": "Confirmação de recebimento",
    "h_upa": "Chegada da ambulância na unidade",
    "h_sai": "Saída da unidade com o paciente",
    "h_dest": "Chegada ao destino",
    "h_lib": "Equipe liberada no destino",
    "h_lig": "Destino ligou para buscar o paciente",
    "h_cham2": "Nova solicitação do chamado (retorno)",
    "h_confirm2": "Confirmação de recebimento (retorno)",
    "h_busca": "Chegada da ambulância ao destino (retorno)",
    "h_sai2": "Saída do destino com o paciente (retorno)",
    "h_ret": "Paciente de volta à unidade",
    "h_lib2": "Equipe liberada na unidade (retorno)",
    "h_canc": "Horário do cancelamento"
  }';
  cadeia constant text[] := array['h_vaga', 'h_cham', 'h_upa', 'h_sai', 'h_dest', 'h_lib',
    'h_lig', 'h_cham2', 'h_busca', 'h_sai2', 'h_ret', 'h_lib2'];
  sistema boolean := current_setting('app.sistema', true) = 'on';
  v_new jsonb := to_jsonb(new);
  v_old jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
  alteradas text[];
  campo text;
  valor timestamptz;
  ant_campo text;
  ant_valor timestamptz;
begin
  -- 1. Travas.
  if not sistema then
    -- "for share": espera um fechamento em andamento terminar e lê o estado já gravado.
    -- No insert, new.competencia já foi calculada por antes_inserir_solicitacao (0001).
    if coalesce((select c.fechada from public.competencias c
                 where c.mes = case when tg_op = 'UPDATE' then old.competencia else new.competencia end
                 for share), false) then
      raise exception 'Competência fechada' using errcode = 'P0001';
    end if;
    if tg_op = 'UPDATE' and old.finalizado_em < now() - interval '24 hours' then
      raise exception 'Solicitação encerrada há mais de 24 h. Peça à gestão para reabrir.'
        using errcode = 'P0001';
    end if;
  end if;

  -- Colunas que este comando grava (no insert: todas).
  select coalesce(array_agg(n.key), '{}') into alteradas
  from jsonb_each(v_new) n
  where tg_op = 'INSERT' or n.value is distinct from (v_old -> n.key);

  -- 2a. Horário no futuro (spec 5.10).
  for campo in select n.key from jsonb_each(v_new) n
               where n.key = any (alteradas) and n.key like 'h\_%' and n.value <> 'null'::jsonb
  loop
    if (v_new ->> campo)::timestamptz > now() + interval '5 minutes' then
      raise exception 'Horário no futuro: %', coalesce(rotulos ->> campo, campo) using errcode = 'P0001';
    end if;
  end loop;

  -- 2b. Ordem dos horários (spec 5.10): cada preenchido >= o último preenchido antes dele.
  if alteradas && cadeia then
    foreach campo in array cadeia loop
      valor := (v_new ->> campo)::timestamptz;
      continue when valor is null;
      if ant_valor is not null and valor < ant_valor then
        raise exception 'Horário fora de ordem: % depois de %',
          rotulos ->> ant_campo, rotulos ->> campo using errcode = 'P0001';
      end if;
      ant_campo := campo;
      ant_valor := valor;
    end loop;
  end if;

  -- 2c. Cancelamento exige quem cancelou e o motivo.
  if new.desf = 'Cancelada' and alteradas && array['desf', 'canc_por', 'mot_canc']
     and (coalesce(btrim(new.canc_por), '') = '' or coalesce(btrim(new.mot_canc), '') = '') then
    raise exception 'Informe quem cancelou e o motivo do cancelamento' using errcode = 'P0001';
  end if;

  -- 2d. Ida e volta (spec 5.9): concluída/negada só depois do retorno do paciente (h_ret).
  --     Negado: sempre exige h_ret (o paciente volta à origem).
  --     Concluída: dispensa h_ret quando o paciente FICOU no destino, desde que obs (Observações
  --     sobre o desfecho) explique; obs entra nas colunas checadas para que não se apague depois.
  if (new.tipo like 'Avaliação%' or new.tipo like 'Exame%') and new.h_ret is null then
    if new.desf = 'Negado – retorno à origem'
       and alteradas && array['desf', 'tipo', 'h_ret'] then
      raise exception 'Registre o retorno do paciente antes de finalizar' using errcode = 'P0001';
    elsif new.desf = 'Concluída – paciente entregue no destino'
       and alteradas && array['desf', 'tipo', 'h_ret', 'obs']
       and coalesce(btrim(new.obs), '') = '' then
      raise exception 'Registre o retorno do paciente antes de finalizar. Se o paciente ficou no destino, explique em "Observações sobre o desfecho".'
        using errcode = 'P0001';
    end if;
  end if;

  -- 2e. Nome do paciente obrigatório na criação.
  if tg_op = 'INSERT' and coalesce(btrim(new.nome), '') = '' then
    raise exception 'Informe o nome do paciente' using errcode = 'P0001';
  end if;

  -- 3. finalizado_em (spec 5.7). No insert a 0001 já o zerou.
  if tg_op = 'INSERT' then
    if new.desf <> 'Em andamento' then
      new.finalizado_em := now();
    end if;
  elsif old.desf = 'Em andamento' and new.desf <> 'Em andamento' then
    new.finalizado_em := now();
  elsif old.desf <> 'Em andamento' and new.desf = 'Em andamento' then
    new.finalizado_em := null;
  end if;

  return new;
end $$;
