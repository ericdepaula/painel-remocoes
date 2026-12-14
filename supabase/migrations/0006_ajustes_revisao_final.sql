-- 0006_ajustes_revisao_final: correções da revisão final antes da produção.
-- As migrations 0001–0005 já foram aplicadas e não se editam (ARQUITETURA, regra de ouro 4):
-- aqui só há `create or replace` das funções afetadas, copiadas da versão anterior com a mudança.
-- - validar_solicitacao() (era da 0004), regra 2d — ida e volta (spec 5.9, "desfecho que dispensa
--   retorno"): "Concluída – paciente entregue no destino" pode finalizar SEM h_ret quando o paciente
--   ficou no destino (ex.: internado após a avaliação), desde que "Observações sobre o desfecho" (obs)
--   esteja preenchida explicando isso. "Negado – retorno à origem" continua exigindo h_ret.
-- - fechar_competencia() (era da 0004): recusa fechar o mês enquanto houver solicitação "Em andamento"
--   (depois de fechado nada pode ser alterado, e o alerta do prestador ficaria tocando sem fim).
-- - notificar_prestador() (era da 0005): o push nunca leva destino_outro. Em "Alta para casa" esse
--   campo é o endereço do paciente, e a notificação aparece na tela bloqueada (LGPD, spec 3):
--   vai "Domicílio" (alta para casa) ou "Outro destino" (destino digitado à mão).
-- Privilégios: `create or replace` mantém os grants/revokes feitos na 0004/0005.

-- BEFORE INSERT/UPDATE em solicitacoes (triggers t2_validar e t2_validar_insert da 0004).
-- Igual à 0004, exceto a regra 2d (ver cabeçalho).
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
    "h_ret": "Paciente de volta à unidade",
    "h_canc": "Horário do cancelamento"
  }';
  cadeia constant text[] := array['h_vaga', 'h_cham', 'h_upa', 'h_sai', 'h_dest', 'h_lib',
    'h_lig', 'h_cham2', 'h_busca', 'h_ret'];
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

-- Gestão fecha a competência (spec 5.8). Igual à 0004, mais a recusa com solicitação em andamento.
-- A checagem vem DEPOIS de gravar/travar a linha do mês: um update concorrente que volte uma
-- solicitação para "Em andamento" espera este fechamento (validar_solicitacao lê a competência
-- "for share") ou é visto por ele; ao recusar, a exceção desfaz a gravação da linha.
-- A mensagem lista até 20 números (para a gestão saber o que finalizar).
create or replace function public.fechar_competencia(p_mes text, p_nome text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mes text;
  v_qtd int;
  v_ids text;
begin
  if public.meu_perfil() is distinct from 'gestao' then
    raise exception 'Apenas a gestão pode fechar competências' using errcode = 'P0001';
  end if;
  if coalesce(btrim(p_nome), '') = '' then
    raise exception 'Informe seu nome' using errcode = 'P0001';
  end if;
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    raise exception 'Mês inválido: use o formato AAAA-MM' using errcode = 'P0001';
  end if;
  -- Só meses encerrados (pelo calendário de Brasília): fechar o mês corrente ou um futuro
  -- deixaria as solicitações novas sem poder ser criadas nem alteradas.
  if p_mes >= public.competencia_de(now()) then
    raise exception 'Só é possível fechar competências de meses já encerrados.' using errcode = 'P0001';
  end if;

  insert into public.competencias as c (mes, fechada, fechada_em, fechada_por_nome)
  values (p_mes, true, now(), p_nome)
  on conflict (mes) do update
    set fechada = true, fechada_em = now(), fechada_por_nome = p_nome
    where not c.fechada
  returning c.mes into v_mes;
  if v_mes is null then
    raise exception 'A competência % já está fechada', p_mes using errcode = 'P0001';
  end if;

  -- Solicitação em andamento impede o fechamento (nada mais poderia finalizá-la).
  select count(*) into v_qtd
  from public.solicitacoes s where s.competencia = p_mes and s.desf = 'Em andamento';
  if v_qtd > 0 then
    select string_agg(x.id, ', ' order by x.id) into v_ids
    from (select s.id from public.solicitacoes s
          where s.competencia = p_mes and s.desf = 'Em andamento'
          order by s.id limit 20) x;
    raise exception 'Não é possível fechar %: há % solicitação(ões) em andamento (%). Registre o desfecho (concluída, negada ou cancelada) antes de fechar.',
      p_mes, v_qtd, v_ids || case when v_qtd > 20 then ', …' else '' end
      using errcode = 'P0001';
  end if;

  insert into public.historico_competencias (mes, acao, nome) values (p_mes, 'fechada', p_nome);
end $$;

-- AFTER INSERT/UPDATE em solicitacoes (trigger t3_notificar_prestador da 0005). Igual à 0005,
-- exceto destino_nome: nome do destino cadastrado; senão "Domicílio" (alta para casa) ou
-- "Outro destino" (digitado à mão). destino_outro NUNCA vai no payload (ver cabeçalho).
create or replace function public.notificar_prestador() returns trigger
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
    v_destino := coalesce(v_destino,
      case when new.tipo = 'Alta para casa' then 'Domicílio'
           when coalesce(btrim(new.destino_outro), '') <> '' then 'Outro destino' end);

    perform net.http_post(
      url := v_url,
      body := jsonb_build_object(
        'type', tg_op,
        'table', 'solicitacoes',
        'schema', 'public',
        'record', jsonb_build_object(
          'id', new.id, 'recurso', new.recurso, 'destino_id', new.destino_id,
          'destino_nome', v_destino,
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
