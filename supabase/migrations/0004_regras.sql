-- 0004_regras: regras de negócio das solicitações e da competência (spec 5.7, 5.8, 5.9, 5.10).
-- Cria:
-- - validar_solicitacao() e os triggers t2_validar (BEFORE UPDATE) e t2_validar_insert
--   (BEFORE INSERT), que rodam depois de t1_checar_campos / t1_checar_campos_insert (ordem
--   alfabética): horários sem futuro e em ordem (5.10), cancelamento com quem/motivo,
--   ida e volta só finaliza com o retorno (5.9), nome do paciente obrigatório,
--   finalizado_em automático, trava de 24 h após o desfecho (5.7) e competência fechada (5.8);
-- - a tabela historico_competencias (fechamentos e reaberturas de cada mês, 5.8);
-- - as RPCs confirmar_recebimento (5.5/5.9), reabrir_solicitacao (5.7), fechar_competencia e
--   reabrir_competencia (5.8).
-- Por quê no banco: a trava, o fechamento e a validação precisam valer para qualquer cliente
-- (inclusive quem chama a API do Supabase direto). Campos de sistema (h_confirm, h_confirm2,
-- finalizado_em) só mudam pelas RPCs, que ligam app.sistema = 'on' SÓ NA TRANSAÇÃO
-- (set_config(..., true)); a trava de 24 h e a de competência fechada não valem com ela ligada.
-- As mensagens de erro aparecem como estão para o usuário: português claro, rótulos da tela.

-- Fechamentos e reaberturas de competência (spec 5.8: "histórico de fechamentos/reaberturas").
-- Sem FK para competencias: o histórico não deve impedir nem sumir com mudanças nessa tabela.
create table public.historico_competencias (
  id bigserial primary key,
  mes text not null check (mes ~ '^\d{4}-\d{2}$'),
  acao text not null check (acao in ('fechada', 'reaberta')),
  motivo text,          -- obrigatório na reabertura
  nome text not null,   -- "Seu nome" de quem fechou/reabriu
  em timestamptz not null default now()
);
create index historico_competencias_mes_idx on public.historico_competencias (mes, em);

-- RLS: quem tem perfil lê; ninguém (cliente) grava — só as RPCs security definer abaixo.
-- O Supabase concede privilégios padrão a tabelas novas: retiramos os de escrita.
alter table public.historico_competencias enable row level security;
create policy historico_competencias_ler on public.historico_competencias
  for select to authenticated using (public.meu_perfil() is not null);
revoke all on public.historico_competencias from anon;
revoke insert, update, delete, truncate on public.historico_competencias from authenticated;
revoke all on sequence public.historico_competencias_id_seq from anon, authenticated;

-- BEFORE INSERT/UPDATE em solicitacoes: validações e travas (spec 5.7, 5.8, 5.9, 5.10).
-- Ordem das checagens:
-- 1. (sem app.sistema) competência fechada -> 'Competência fechada', no update (mês de OLD) e
--    no insert (mês que antes_inserir_solicitacao calculou: não se cria solicitação num mês
--    fechado, que depois ficaria travada); no update, desfecho há mais de 24 h -> trava.
--    Valem para todos os perfis: só a gestão reabre, pelas RPCs.
-- 2. Conteúdo. No update só checa o que a alteração envolve (colunas alteradas), para que um
--    dado antigo não impeça as RPCs nem edições de outros campos:
--    - horário mais de 5 min no futuro (tolerância para relógios desalinhados);
--    - ordem da cadeia h_vaga <= h_cham <= h_upa <= h_sai <= h_dest <= h_lib <= h_lig <=
--      h_cham2 <= h_busca <= h_ret, comparando só os preenchidos (h_confirm*, h_canc fora);
--    - Cancelada exige canc_por e mot_canc; Avaliação/Exame concluída ou negada exige h_ret;
--    - insert exige o nome do paciente.
-- 3. finalizado_em: now() quando o desfecho sai de 'Em andamento' (ou o insert já nasce
--    finalizado), null quando volta para 'Em andamento' (spec 5.7).
create function public.validar_solicitacao() returns trigger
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

  -- 2d. Ida e volta (spec 5.9): concluída/negada só depois do retorno do paciente.
  if new.desf in ('Concluída – paciente entregue no destino', 'Negado – retorno à origem')
     and (new.tipo like 'Avaliação%' or new.tipo like 'Exame%')
     and new.h_ret is null
     and alteradas && array['desf', 'tipo', 'h_ret'] then
    raise exception 'Registre o retorno do paciente antes de finalizar' using errcode = 'P0001';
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
revoke execute on function public.validar_solicitacao() from public, anon, authenticated;

create trigger t2_validar
before update on public.solicitacoes
for each row execute function public.validar_solicitacao();

create trigger t2_validar_insert
before insert on public.solicitacoes
for each row execute function public.validar_solicitacao();

-- IMPORTANTE (todas as RPCs abaixo): app.sistema é ligado SEMPRE com
-- set_config('app.sistema', 'on', true) — local à transação — e desligado logo após o update.
-- Nunca em nível de sessão (is_local = false / SET sem LOCAL): as conexões do Supabase são
-- reaproveitadas (pool) e a liberação vazaria para requisições de outros clientes.

-- Prestador confirma o recebimento do chamado (spec 5.5; perna 2 = retorno, spec 5.9).
-- Grava now() em h_confirm (perna 1) ou h_confirm2 (perna 2) só se ainda estiver vazio e
-- devolve o horário gravado: chamar de novo (duplo clique, outra aba) devolve o mesmo valor.
create function public.confirmar_recebimento(p_id text, p_perna int, p_nome text)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.solicitacoes;
  atual timestamptz;
begin
  if public.meu_perfil() is distinct from 'prestador' then
    raise exception 'Apenas o prestador pode confirmar o recebimento' using errcode = 'P0001';
  end if;
  if coalesce(btrim(p_nome), '') = '' then
    raise exception 'Informe seu nome' using errcode = 'P0001';
  end if;
  if p_perna is null or p_perna not in (1, 2) then
    raise exception 'Perna inválida: use 1 (ida) ou 2 (retorno)' using errcode = 'P0001';
  end if;

  select * into s from public.solicitacoes where id = p_id for update;
  if not found then
    raise exception 'Solicitação não encontrada' using errcode = 'P0001';
  end if;

  atual := case p_perna when 1 then s.h_confirm else s.h_confirm2 end;
  if atual is not null then
    return atual;  -- já confirmado: idempotente, nada é gravado
  end if;

  if coalesce((select c.fechada from public.competencias c where c.mes = s.competencia), false) then
    raise exception 'Competência fechada' using errcode = 'P0001';
  end if;
  if s.desf <> 'Em andamento' or s.finalizado_em is not null then
    raise exception 'Solicitação já finalizada: não há recebimento a confirmar' using errcode = 'P0001';
  end if;
  if p_perna = 2 and s.h_cham2 is null then
    raise exception 'O chamado de retorno ainda não foi registrado' using errcode = 'P0001';
  end if;

  perform set_config('app.sistema', 'on', true);  -- só nesta transação (ver nota acima)
  if p_perna = 1 then
    update public.solicitacoes set h_confirm = now(), editado_por_nome = p_nome where id = p_id;
  else
    update public.solicitacoes set h_confirm2 = now(), editado_por_nome = p_nome where id = p_id;
  end if;
  perform set_config('app.sistema', 'off', true);
  return now();
end $$;
revoke execute on function public.confirmar_recebimento(text, int, text) from public, anon;
grant execute on function public.confirmar_recebimento(text, int, text) to authenticated;

-- Gestão reabre uma solicitação finalizada (spec 5.7): motivo obrigatório; finalizado_em
-- passa a now(), abrindo nova janela de 24 h para correções; o motivo entra no histórico
-- (linha campo '(reaberta)', além da linha de finalizado_em gravada pelo registrar_historico).
-- Competência fechada impede (spec 5.8: reabra a competência primeiro).
create function public.reabrir_solicitacao(p_id text, p_motivo text, p_nome text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.solicitacoes;
begin
  if public.meu_perfil() is distinct from 'gestao' then
    raise exception 'Apenas a gestão pode reabrir solicitações' using errcode = 'P0001';
  end if;
  if coalesce(btrim(p_nome), '') = '' then
    raise exception 'Informe seu nome' using errcode = 'P0001';
  end if;
  if coalesce(btrim(p_motivo), '') = '' then
    raise exception 'Informe o motivo da reabertura' using errcode = 'P0001';
  end if;

  select * into s from public.solicitacoes where id = p_id for update;
  if not found then
    raise exception 'Solicitação não encontrada' using errcode = 'P0001';
  end if;
  if coalesce((select c.fechada from public.competencias c where c.mes = s.competencia), false) then
    raise exception 'Competência fechada: reabra a competência antes de reabrir a solicitação'
      using errcode = 'P0001';
  end if;
  if s.desf = 'Em andamento' then
    raise exception 'A solicitação ainda está em andamento: não há o que reabrir' using errcode = 'P0001';
  end if;

  perform set_config('app.sistema', 'on', true);  -- só nesta transação (ver nota acima)
  update public.solicitacoes set finalizado_em = now(), editado_por_nome = p_nome where id = p_id;
  perform set_config('app.sistema', 'off', true);

  insert into public.historico (solicitacao_id, campo, valor_novo, perfil, nome)
  values (p_id, '(reaberta)', btrim(p_motivo), 'gestao', p_nome);
end $$;
revoke execute on function public.reabrir_solicitacao(text, text, text) from public, anon;
grant execute on function public.reabrir_solicitacao(text, text, text) to authenticated;

-- Gestão fecha a competência (spec 5.8): nenhuma solicitação do mês pode mais ser criada,
-- alterada nem reaberta. Só meses já encerrados. Cria a linha do mês se ainda não existir;
-- falha se já estiver fechada.
create function public.fechar_competencia(p_mes text, p_nome text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mes text;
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

  insert into public.historico_competencias (mes, acao, nome) values (p_mes, 'fechada', p_nome);
end $$;
revoke execute on function public.fechar_competencia(text, text) from public, anon;
grant execute on function public.fechar_competencia(text, text) to authenticated;

-- Gestão reabre a competência (spec 5.8): motivo obrigatório, registrado em
-- historico_competencias; falha se a competência não estiver fechada.
create function public.reabrir_competencia(p_mes text, p_motivo text, p_nome text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mes text;
begin
  if public.meu_perfil() is distinct from 'gestao' then
    raise exception 'Apenas a gestão pode reabrir competências' using errcode = 'P0001';
  end if;
  if coalesce(btrim(p_nome), '') = '' then
    raise exception 'Informe seu nome' using errcode = 'P0001';
  end if;
  if coalesce(btrim(p_motivo), '') = '' then
    raise exception 'Informe o motivo da reabertura' using errcode = 'P0001';
  end if;

  update public.competencias c
  set fechada = false, fechada_em = null, fechada_por_nome = null
  where c.mes = p_mes and c.fechada
  returning c.mes into v_mes;
  if v_mes is null then
    raise exception 'A competência % não está fechada', p_mes using errcode = 'P0001';
  end if;

  insert into public.historico_competencias (mes, acao, motivo, nome)
  values (p_mes, 'reaberta', btrim(p_motivo), p_nome);
end $$;
revoke execute on function public.reabrir_competencia(text, text, text) from public, anon;
grant execute on function public.reabrir_competencia(text, text, text) to authenticated;
