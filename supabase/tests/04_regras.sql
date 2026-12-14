-- Testes pgTAP da migration 0004_regras: validação de horários (futuro e ordem), desfecho
-- (cancelamento, ida e volta, finalizado_em), trava de 24 h, competência fechada e as RPCs
-- confirmar_recebimento, reabrir_solicitacao, fechar_competencia e reabrir_competencia.
-- Cada teste cria seus próprios dados; runtests desfaz tudo ao final de cada teste.
-- Horários relativos a now() (o relógio do banco), para não depender da data em que rodam.

-- Auxiliar (não é teste): como dono, com app.sistema ligado só nesta transação, coloca
-- finalizado_em da solicitação em now() - p_ha (simula desfecho antigo sem esperar 24 h).
create or replace function tests.finalizar_ha(p_id text, p_ha interval) returns void
language plpgsql set search_path = public, extensions, tests as $$
begin
  perform tests.sair();
  perform set_config('app.sistema', 'on', true);
  update solicitacoes set finalizado_em = now() - p_ha where id = p_id;
  perform set_config('app.sistema', '', true);
end $$;

-- Auxiliar: solicitação cancelada (finalizada agora), criada pelo dono.
create or replace function tests.nova_cancelada() returns text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text;
begin
  insert into solicitacoes (nome, desf, canc_por, mot_canc, editado_por_nome)
  values ('Paciente teste', 'Cancelada', 'UPA', 'Paciente evoluiu a óbito', 'Teste')
  returning id into sid;
  return sid;
end $$;

-- Horário mais de 5 min no futuro é rejeitado; até 5 min (relógios desalinhados) passa.
create or replace function tests.test_regras_horario_futuro() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text;
begin
  insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste', 'Teste') returning id into sid;
  perform tests.como('upa');
  return next throws_ok(
    format($q$ update solicitacoes set h_cham = now() + interval '1 hour', editado_por_nome = 'Ana'
               where id = %L $q$, sid),
    'P0001', 'Horário no futuro: Data e hora da solicitação do chamado', 'h_cham 1 h no futuro falha');
  return next lives_ok(
    format($q$ update solicitacoes set h_cham = now() + interval '4 minutes', editado_por_nome = 'Ana'
               where id = %L $q$, sid),
    'h_cham 4 min no futuro passa (tolerância de 5 min)');
  perform tests.como('prestador');
  return next throws_ok(
    format($q$ update solicitacoes set h_ret = now() + interval '1 day', editado_por_nome = 'Pedro'
               where id = %L $q$, sid),
    'P0001', 'Horário no futuro: Paciente de volta à unidade', 'h_ret no futuro falha');
  perform tests.sair();
  return next throws_ok(
    $q$ insert into solicitacoes (nome, h_vaga, editado_por_nome)
        values ('Paciente teste', now() + interval '1 hour', 'Teste') $q$,
    'P0001', 'Horário no futuro: Liberação da vaga', 'insert com horário no futuro falha');
end $$;

-- Ordem: vaga <= chamado <= chegada UPA <= saída <= destino <= liberação <= ligou <= chamado 2
-- <= busca <= retorno; compara só horários preenchidos (pula os vazios).
create or replace function tests.test_regras_horario_ordem() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text;
begin
  insert into solicitacoes (nome, h_cham, h_upa, editado_por_nome)
  values ('Paciente teste', now() - interval '5 hours', now() - interval '4 hours', 'Teste')
  returning id into sid;
  perform tests.como('prestador');
  return next throws_ok(
    format($q$ update solicitacoes set h_dest = now() - interval '4 hours 30 minutes',
               editado_por_nome = 'Pedro' where id = %L $q$, sid),
    'P0001', 'Horário fora de ordem: Chegada da ambulância na unidade depois de Chegada ao destino',
    'h_dest antes de h_upa falha (mesmo com h_sai vazio)');
  return next lives_ok(
    format($q$ update solicitacoes set h_sai = now() - interval '3 hours 50 minutes',
               h_dest = now() - interval '3 hours', h_lib = now() - interval '3 hours',
               editado_por_nome = 'Pedro' where id = %L $q$, sid),
    'horários em ordem (iguais permitidos) passam');
  perform tests.como('upa');
  return next throws_ok(
    format($q$ update solicitacoes set h_vaga = now() - interval '1 hour', editado_por_nome = 'Ana'
               where id = %L $q$, sid),
    'P0001', 'Horário fora de ordem: Liberação da vaga depois de Data e hora da solicitação do chamado',
    'h_vaga depois de h_cham falha');
  return next throws_ok(
    format($q$ update solicitacoes set h_cham2 = now() - interval '6 hours', editado_por_nome = 'Ana'
               where id = %L $q$, sid),
    'P0001', 'Horário fora de ordem: Equipe liberada no destino depois de Nova solicitação do chamado (retorno)',
    'chamado de retorno antes da liberação falha');
  perform tests.sair();
  return next throws_ok(
    $q$ insert into solicitacoes (nome, h_busca, h_ret, editado_por_nome)
        values ('Paciente teste', now() - interval '1 hour', now() - interval '2 hours', 'Teste') $q$,
    'P0001', 'Horário fora de ordem: Chegada da ambulância ao destino (retorno) depois de Paciente de volta à unidade',
    'insert com retorno antes da busca falha');
  return next lives_ok(
    $q$ insert into solicitacoes (nome, tipo, h_vaga, h_cham, h_upa, h_sai, h_dest, h_lib, h_lig, h_cham2,
                                  h_busca, h_ret, h_confirm, h_canc, editado_por_nome)
        values ('Paciente teste', 'Avaliação (ida e volta)', now() - interval '10 hours',
                now() - interval '9 hours', now() - interval '8 hours', now() - interval '7 hours',
                now() - interval '6 hours', now() - interval '5 hours', now() - interval '4 hours',
                now() - interval '3 hours', now() - interval '2 hours', now() - interval '1 hour',
                null, now() - interval '20 hours', 'Teste') $q$,
    'cadeia completa em ordem passa (h_canc fora da cadeia)');
end $$;

-- Cancelada exige quem cancelou e motivo; com eles grava e preenche finalizado_em.
create or replace function tests.test_regras_cancelada() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text;
begin
  insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste', 'Teste') returning id into sid;
  perform tests.como('upa');
  return next throws_ok(
    format($q$ update solicitacoes set desf = 'Cancelada', editado_por_nome = 'Ana' where id = %L $q$, sid),
    'P0001', 'Informe quem cancelou e o motivo do cancelamento', 'cancelada sem motivo falha');
  return next throws_ok(
    format($q$ update solicitacoes set desf = 'Cancelada', canc_por = 'UPA', mot_canc = '  ',
               editado_por_nome = 'Ana' where id = %L $q$, sid),
    'P0001', 'Informe quem cancelou e o motivo do cancelamento', 'cancelada com motivo em branco falha');
  return next lives_ok(
    format($q$ update solicitacoes set desf = 'Cancelada', canc_por = 'UPA', mot_canc = 'Alta',
               editado_por_nome = 'Ana' where id = %L $q$, sid),
    'cancelada com quem cancelou e motivo passa');
  return next is((select finalizado_em from solicitacoes where id = sid), now(),
    'finalizado_em = now() ao cancelar');
end $$;

-- Insert já com desfecho final: finalizado_em = now() (o trigger da 0001 zera, a 0004 preenche).
create or replace function tests.test_regras_insert_finalizada() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text;
begin
  perform tests.como('upa');
  return next throws_ok(
    $q$ insert into solicitacoes (nome, desf, editado_por_nome) values ('Paciente teste', 'Cancelada', 'Ana') $q$,
    'P0001', 'Informe quem cancelou e o motivo do cancelamento', 'insert cancelada sem motivo falha');
  insert into solicitacoes (nome, desf, canc_por, mot_canc, finalizado_em, editado_por_nome)
  values ('Paciente teste', 'Cancelada', 'UPA', 'Alta', now() - interval '3 days', 'Ana')
  returning id into sid;
  return next is((select finalizado_em from solicitacoes where id = sid), now(),
    'insert cancelada: finalizado_em = now() (valor do cliente ignorado)');
  insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste', 'Ana') returning id into sid;
  return next is((select finalizado_em from solicitacoes where id = sid), null::timestamptz,
    'insert em andamento: finalizado_em nulo');
end $$;

-- Nome do paciente obrigatório no insert.
create or replace function tests.test_regras_nome_paciente() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
begin
  perform tests.como('upa');
  return next throws_ok(
    $q$ insert into solicitacoes (editado_por_nome) values ('Ana') $q$,
    'P0001', 'Informe o nome do paciente', 'insert sem nome do paciente falha');
  return next throws_ok(
    $q$ insert into solicitacoes (nome, editado_por_nome) values ('   ', 'Ana') $q$,
    'P0001', 'Informe o nome do paciente', 'insert com nome em branco falha');
end $$;

-- Ida e volta (Avaliação/Exame): concluir ou negar exige h_ret; cancelar não.
create or replace function tests.test_regras_ida_e_volta() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text;
begin
  insert into solicitacoes (nome, tipo, h_cham, editado_por_nome)
  values ('Paciente teste', 'Avaliação (ida e volta)', now() - interval '5 hours', 'Teste')
  returning id into sid;
  perform tests.como('prestador');
  return next throws_ok(
    format($q$ update solicitacoes set desf = 'Concluída – paciente entregue no destino',
               editado_por_nome = 'Pedro' where id = %L $q$, sid),
    'P0001', 'Registre o retorno do paciente antes de finalizar. Se o paciente ficou no destino, explique em "Observações sobre o desfecho".',
    'avaliação concluída sem h_ret falha (mensagem da 0006)');
  return next throws_ok(
    format($q$ update solicitacoes set desf = 'Negado – retorno à origem',
               editado_por_nome = 'Pedro' where id = %L $q$, sid),
    'P0001', 'Registre o retorno do paciente antes de finalizar', 'avaliação negada sem h_ret falha');
  return next lives_ok(
    format($q$ update solicitacoes set h_ret = now() - interval '1 hour',
               desf = 'Concluída – paciente entregue no destino', editado_por_nome = 'Pedro'
               where id = %L $q$, sid),
    'avaliação concluída com h_ret passa');
  return next is((select finalizado_em from solicitacoes where id = sid), now(),
    'finalizado_em = now() ao concluir');
  return next ok(exists (select 1 from historico where solicitacao_id = sid and campo = 'finalizado_em'
                         and valor_anterior is null and valor_novo is not null),
    'finalizado_em aparece no histórico');

  perform tests.sair();
  insert into solicitacoes (nome, tipo, editado_por_nome)
  values ('Paciente teste', 'Exame (ida e volta)', 'Teste') returning id into sid;
  perform tests.como('upa');
  return next lives_ok(
    format($q$ update solicitacoes set desf = 'Cancelada', canc_por = 'UPA', mot_canc = 'Alta',
               editado_por_nome = 'Ana' where id = %L $q$, sid),
    'exame cancelado sem h_ret passa');

  perform tests.sair();
  insert into solicitacoes (nome, tipo, editado_por_nome)
  values ('Paciente teste', 'Transferência', 'Teste') returning id into sid;
  perform tests.como('upa');
  return next lives_ok(
    format($q$ update solicitacoes set desf = 'Concluída – paciente entregue no destino',
               editado_por_nome = 'Ana' where id = %L $q$, sid),
    'transferência concluída sem h_ret passa');
end $$;

-- Voltar para Em andamento (dentro das 24 h) limpa finalizado_em.
create or replace function tests.test_regras_volta_em_andamento() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text := tests.nova_cancelada();
begin
  perform tests.como('upa');
  update solicitacoes set desf = 'Em andamento', editado_por_nome = 'Ana' where id = sid;
  return next is((select finalizado_em from solicitacoes where id = sid), null::timestamptz,
    'voltar para Em andamento: finalizado_em nulo');
end $$;

-- Trava de 24 h: 25 h após o desfecho ninguém altera; 23 h ainda pode.
create or replace function tests.test_regras_trava_24h() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text := tests.nova_cancelada();
  p text;
begin
  perform tests.finalizar_ha(sid, interval '25 hours');
  foreach p in array array['upa', 'prestador', 'gestao'] loop
    perform tests.como(p);
    return next throws_ok(
      format($q$ update solicitacoes set obs = 'correção', editado_por_nome = 'X' where id = %L $q$, sid),
      'P0001', 'Solicitação encerrada há mais de 24 h. Peça à gestão para reabrir.',
      p || ' não altera 25 h após o desfecho');
  end loop;
  perform tests.finalizar_ha(sid, interval '23 hours');
  perform tests.como('upa');
  return next lives_ok(
    format($q$ update solicitacoes set obs = 'correção', editado_por_nome = 'Ana' where id = %L $q$, sid),
    'upa altera 23 h após o desfecho');
end $$;

-- reabrir_solicitacao: só gestão, motivo obrigatório; nova janela de 24 h e linha (reaberta).
create or replace function tests.test_regras_reabrir_solicitacao() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text := tests.nova_cancelada();
  sid2 text;
begin
  perform tests.finalizar_ha(sid, interval '25 hours');
  perform tests.como('upa');
  return next throws_ok(format($q$ select reabrir_solicitacao(%L, 'motivo', 'Ana') $q$, sid),
    'P0001', 'Apenas a gestão pode reabrir solicitações', 'upa não reabre');
  perform tests.como('prestador');
  return next throws_ok(format($q$ select reabrir_solicitacao(%L, 'motivo', 'Pedro') $q$, sid),
    'P0001', 'Apenas a gestão pode reabrir solicitações', 'prestador não reabre');
  perform tests.como('gestao');
  return next throws_ok(format($q$ select reabrir_solicitacao(%L, '  ', 'Gil') $q$, sid),
    'P0001', 'Informe o motivo da reabertura', 'gestão sem motivo falha');
  return next throws_ok(format($q$ select reabrir_solicitacao(%L, 'motivo', '') $q$, sid),
    'P0001', 'Informe seu nome', 'gestão sem nome falha');
  return next throws_ok($q$ select reabrir_solicitacao('REM-INEXISTENTE', 'motivo', 'Gil') $q$,
    'P0001', 'Solicitação não encontrada', 'solicitação inexistente falha');
  return next lives_ok(format($q$ select reabrir_solicitacao(%L, 'Corrigir motivo do cancelamento', 'Gil') $q$, sid),
    'gestão com motivo reabre');
  return next is((select finalizado_em from solicitacoes where id = sid), now(),
    'finalizado_em = now() (nova janela de 24 h)');
  return next is((select editado_por_nome from solicitacoes where id = sid), 'Gil',
    'editado_por_nome = nome informado');
  return next is(
    (select count(*) from historico where solicitacao_id = sid and campo = '(reaberta)'
       and valor_novo = 'Corrigir motivo do cancelamento' and perfil = 'gestao' and nome = 'Gil'),
    1::bigint, 'histórico tem linha (reaberta) com o motivo');
  return next is(current_setting('app.sistema', true), 'off', 'app.sistema desligado após a RPC');
  perform tests.como('upa');
  return next lives_ok(
    format($q$ update solicitacoes set obs = 'corrigido', editado_por_nome = 'Ana' where id = %L $q$, sid),
    'após reabrir, upa altera');

  perform tests.sair();
  insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste', 'Teste') returning id into sid2;
  perform tests.como('gestao');
  return next throws_ok(format($q$ select reabrir_solicitacao(%L, 'motivo', 'Gil') $q$, sid2),
    'P0001', 'A solicitação ainda está em andamento: não há o que reabrir', 'em andamento não reabre');
end $$;

-- confirmar_recebimento: só prestador; grava now() uma vez e devolve sempre o mesmo horário.
create or replace function tests.test_regras_confirmar_recebimento() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text;
  ts timestamptz;
begin
  insert into solicitacoes (nome, h_cham, editado_por_nome)
  values ('Paciente teste', now() - interval '10 minutes', 'Teste') returning id into sid;
  perform tests.como('upa');
  return next throws_ok(format($q$ select confirmar_recebimento(%L, 1, 'Ana') $q$, sid),
    'P0001', 'Apenas o prestador pode confirmar o recebimento', 'upa não confirma');
  perform tests.como('gestao');
  return next throws_ok(format($q$ select confirmar_recebimento(%L, 1, 'Gil') $q$, sid),
    'P0001', 'Apenas o prestador pode confirmar o recebimento', 'gestão não confirma');
  perform tests.como('prestador');
  return next throws_ok(format($q$ select confirmar_recebimento(%L, 1, ' ') $q$, sid),
    'P0001', 'Informe seu nome', 'sem nome falha');
  return next throws_ok(format($q$ select confirmar_recebimento(%L, 3, 'Pedro') $q$, sid),
    'P0001', 'Perna inválida: use 1 (ida) ou 2 (retorno)', 'perna 3 falha');
  return next throws_ok($q$ select confirmar_recebimento('REM-INEXISTENTE', 1, 'Pedro') $q$,
    'P0001', 'Solicitação não encontrada', 'solicitação inexistente falha');
  ts := confirmar_recebimento(sid, 1, 'Pedro');
  return next is(ts, now(), 'prestador confirma: devolve now()');
  return next is((select h_confirm from solicitacoes where id = sid), now(), 'h_confirm gravado');
  return next is((select editado_por_nome from solicitacoes where id = sid), 'Pedro', 'editado_por_nome = Pedro');
  return next is(current_setting('app.sistema', true), 'off', 'app.sistema desligado após a RPC');
  return next is(
    (select count(*) from historico where solicitacao_id = sid and campo = 'h_confirm' and perfil = 'prestador'),
    1::bigint, 'h_confirm no histórico como prestador');

  -- Idempotente: com h_confirm já gravado (há 10 min), nova chamada devolve o valor existente.
  perform tests.sair();
  perform set_config('app.sistema', 'on', true);
  update solicitacoes set h_confirm = now() - interval '10 minutes' where id = sid;
  perform set_config('app.sistema', '', true);
  perform tests.como('prestador');
  return next is(confirmar_recebimento(sid, 1, 'Outro'), now() - interval '10 minutes',
    'segunda chamada devolve o mesmo horário');
  return next is((select h_confirm from solicitacoes where id = sid), now() - interval '10 minutes',
    'h_confirm não muda');

  -- Perna 2 exige o chamado de retorno.
  return next throws_ok(format($q$ select confirmar_recebimento(%L, 2, 'Pedro') $q$, sid),
    'P0001', 'O chamado de retorno ainda não foi registrado', 'perna 2 sem h_cham2 falha');
  perform tests.como('upa');
  update solicitacoes set h_cham2 = now() - interval '1 minute', editado_por_nome = 'Ana' where id = sid;
  perform tests.como('prestador');
  return next is(confirmar_recebimento(sid, 2, 'Pedro'), now(), 'perna 2 grava h_confirm2');
  return next is((select h_confirm2 from solicitacoes where id = sid), now(), 'h_confirm2 gravado');
end $$;

-- confirmar_recebimento em solicitação finalizada falha.
create or replace function tests.test_regras_confirmar_finalizada() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text := tests.nova_cancelada();
begin
  perform tests.como('prestador');
  return next throws_ok(format($q$ select confirmar_recebimento(%L, 1, 'Pedro') $q$, sid),
    'P0001', 'Solicitação já finalizada: não há recebimento a confirmar', 'finalizada não confirma');
end $$;

-- Competência fechada: bloqueia alteração, reabertura e confirmação; reabrir libera.
create or replace function tests.test_regras_competencia_fechada() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text;
  sid_canc text := tests.nova_cancelada();
  -- Mês passado distante (só meses encerrados podem ser fechados); as solicitações do teste
  -- são levadas para ele como dono, com app.sistema (competencia é campo de sistema).
  v_mes text := '2000-01';
  n0 bigint;
begin
  -- Já concluída: desde a 0006, mês com solicitação em andamento não fecha (teste em 06_*).
  insert into solicitacoes (nome, desf, editado_por_nome)
  values ('Paciente teste', 'Concluída – paciente entregue no destino', 'Teste')
  returning id into sid;
  perform set_config('app.sistema', 'on', true);
  update solicitacoes set competencia = v_mes where id in (sid, sid_canc);
  perform set_config('app.sistema', '', true);
  -- Garante o mês aberto no início, sem depender do estado do banco (desfeito ao final).
  insert into competencias (mes) values (v_mes) on conflict (mes) do update
    set fechada = false, fechada_em = null, fechada_por_nome = null;
  select count(*) into n0 from historico_competencias h where h.mes = v_mes;

  perform tests.como('upa');
  return next throws_ok(format($q$ select fechar_competencia(%L, 'Ana') $q$, v_mes),
    'P0001', 'Apenas a gestão pode fechar competências', 'upa não fecha competência');
  perform tests.como('gestao');
  return next throws_ok(format($q$ select fechar_competencia(%L, '') $q$, v_mes),
    'P0001', 'Informe seu nome', 'fechar sem nome falha');
  return next lives_ok(format($q$ select fechar_competencia(%L, 'Gil') $q$, v_mes), 'gestão fecha competência');
  return next ok((select fechada and fechada_em = now() and fechada_por_nome = 'Gil'
                  from competencias c where c.mes = v_mes), 'competência fechada com horário e nome');
  return next throws_ok(format($q$ select fechar_competencia(%L, 'Gil') $q$, v_mes),
    'P0001', format('A competência %s já está fechada', v_mes), 'fechar de novo falha');

  perform tests.como('upa');
  return next throws_ok(
    format($q$ update solicitacoes set obs = 'x', editado_por_nome = 'Ana' where id = %L $q$, sid),
    'P0001', 'Competência fechada', 'upa não altera solicitação de competência fechada');
  perform tests.como('gestao');
  return next throws_ok(
    format($q$ update solicitacoes set obs = 'x', editado_por_nome = 'Gil' where id = %L $q$, sid),
    'P0001', 'Competência fechada', 'gestão não altera solicitação de competência fechada');
  return next throws_ok(format($q$ select reabrir_solicitacao(%L, 'motivo', 'Gil') $q$, sid_canc),
    'P0001', 'Competência fechada: reabra a competência antes de reabrir a solicitação',
    'reabrir_solicitacao falha com competência fechada');
  perform tests.como('prestador');
  return next throws_ok(format($q$ select confirmar_recebimento(%L, 1, 'Pedro') $q$, sid),
    'P0001', 'Competência fechada', 'confirmar_recebimento falha com competência fechada');

  perform tests.como('upa');
  return next throws_ok(format($q$ select reabrir_competencia(%L, 'motivo', 'Ana') $q$, v_mes),
    'P0001', 'Apenas a gestão pode reabrir competências', 'upa não reabre competência');
  perform tests.como('gestao');
  return next throws_ok(format($q$ select reabrir_competencia(%L, '', 'Gil') $q$, v_mes),
    'P0001', 'Informe o motivo da reabertura', 'reabrir competência sem motivo falha');
  return next lives_ok(format($q$ select reabrir_competencia(%L, 'Ajuste de faturamento', 'Gil') $q$, v_mes),
    'gestão reabre competência com motivo');
  return next ok((select not fechada and fechada_em is null and fechada_por_nome is null
                  from competencias c where c.mes = v_mes), 'competência aberta, sem horário/nome de fechamento');
  return next throws_ok(format($q$ select reabrir_competencia(%L, 'motivo', 'Gil') $q$, v_mes),
    'P0001', format('A competência %s não está fechada', v_mes), 'reabrir competência aberta falha');
  return next set_eq(
    format($q$ select acao, motivo, nome from historico_competencias where mes = %L
               order by id desc limit 2 $q$, v_mes),
    $q$ values ('fechada'::text, null::text, 'Gil'::text), ('reaberta', 'Ajuste de faturamento', 'Gil') $q$,
    'historico_competencias registra fechamento e reabertura');
  return next is((select count(*) from historico_competencias h where h.mes = v_mes) - n0, 2::bigint,
    'duas linhas novas em historico_competencias');

  perform tests.como('upa');
  return next lives_ok(
    format($q$ update solicitacoes set obs = 'x', editado_por_nome = 'Ana' where id = %L $q$, sid),
    'após reabrir a competência, upa altera');
end $$;

-- fechar_competencia funciona para mês ainda sem linha em competencias; mês inválido falha.
create or replace function tests.test_regras_fechar_mes_sem_linha() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
begin
  perform tests.como('gestao');
  return next throws_ok($q$ select fechar_competencia('2026-13x', 'Gil') $q$,
    'P0001', 'Mês inválido: use o formato AAAA-MM', 'mês inválido falha');
  perform tests.sair();
  if exists (select 1 from competencias where mes = '1999-01') then
    return next skip('competência 1999-01 já existe no banco', 2);
    return;
  end if;
  perform tests.como('gestao');
  return next lives_ok($q$ select fechar_competencia('1999-01', 'Gil') $q$, 'fecha mês sem linha');
  return next ok((select fechada from competencias where mes = '1999-01'), 'linha criada já fechada');
end $$;

-- historico_competencias: RLS ligada, só leitura para clientes; RPCs só para authenticated.
create or replace function tests.test_regras_privilegios() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  f text;
  priv text;
begin
  return next ok((select relrowsecurity from pg_class where oid = 'public.historico_competencias'::regclass),
    'RLS ligada em historico_competencias');
  return next ok(has_table_privilege('authenticated', 'public.historico_competencias', 'SELECT'),
    'authenticated lê historico_competencias');
  foreach priv in array array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE'] loop
    return next ok(not has_table_privilege('authenticated', 'public.historico_competencias', priv),
      'authenticated sem ' || priv || ' em historico_competencias');
  end loop;
  return next ok(not has_table_privilege('anon', 'public.historico_competencias', 'SELECT'),
    'anon sem acesso a historico_competencias');
  foreach f in array array['public.confirmar_recebimento(text, int, text)',
                           'public.reabrir_solicitacao(text, text, text)',
                           'public.fechar_competencia(text, text)',
                           'public.reabrir_competencia(text, text, text)'] loop
    return next ok(has_function_privilege('authenticated', f, 'EXECUTE'), 'authenticated executa ' || f);
    return next ok(not has_function_privilege('anon', f, 'EXECUTE'), 'anon não executa ' || f);
  end loop;
  return next ok(not has_function_privilege('authenticated', 'public.validar_solicitacao()', 'EXECUTE'),
    'authenticated não executa validar_solicitacao()');
  perform tests.como('upa');
  return next lives_ok('select count(*) from public.historico_competencias', 'upa lê historico_competencias');
  return next throws_ok(
    $q$ insert into public.historico_competencias (mes, acao, nome) values ('1999-02', 'fechada', 'X') $q$,
    '42501', null, 'upa não insere em historico_competencias');
end $$;

-- Só meses encerrados podem ser fechados: o corrente e os futuros são recusados.
create or replace function tests.test_regras_fechar_so_mes_encerrado() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  atual text := competencia_de(now());
  futuro text := competencia_de(now() + interval '40 days');
begin
  perform tests.como('gestao');
  return next throws_ok(format($q$ select fechar_competencia(%L, 'Gil') $q$, atual),
    'P0001', 'Só é possível fechar competências de meses já encerrados.', 'fechar o mês corrente falha');
  return next throws_ok(format($q$ select fechar_competencia(%L, 'Gil') $q$, futuro),
    'P0001', 'Só é possível fechar competências de meses já encerrados.', 'fechar o mês seguinte falha');
  return next throws_ok($q$ select fechar_competencia('2099-01', 'Gil') $q$,
    'P0001', 'Só é possível fechar competências de meses já encerrados.', 'fechar 2099-01 falha');
end $$;

-- Não se cria solicitação num mês fechado (simulado: o dono fecha direto o mês corrente).
create or replace function tests.test_regras_insert_competencia_fechada() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
begin
  perform tests.sair();
  insert into competencias (mes, fechada) values (competencia_de(now()), true)
  on conflict (mes) do update set fechada = true;
  perform tests.como('upa');
  return next throws_ok(
    $q$ insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste', 'Ana') $q$,
    'P0001', 'Competência fechada', 'upa não cria solicitação em competência fechada');
  perform tests.como('gestao');
  return next throws_ok(
    $q$ insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste', 'Gil') $q$,
    'P0001', 'Competência fechada', 'gestão não cria solicitação em competência fechada');
end $$;
