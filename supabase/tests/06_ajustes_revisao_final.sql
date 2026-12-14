-- Testes pgTAP da migration 0006_ajustes_revisao_final (revisão final antes da produção):
-- - fechar_competencia recusa mês com solicitação "Em andamento" (I3);
-- - ida e volta concluída sem retorno quando o paciente ficou no destino, com observação (I5);
-- - o push nunca leva destino_outro (endereço do paciente em "Alta para casa") (I4).
-- runtests desfaz tudo ao final de cada teste.

-- Competência com solicitação em andamento não fecha; depois do desfecho, fecha.
create or replace function tests.test_ajustes_fechar_com_em_andamento() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  sid text;
  sid_canc text := tests.nova_cancelada();
  v_mes text := '2000-02';
  n0 bigint;
begin
  insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste', 'Teste') returning id into sid;
  perform set_config('app.sistema', 'on', true);
  update solicitacoes set competencia = v_mes where id in (sid, sid_canc);
  perform set_config('app.sistema', '', true);
  insert into competencias (mes) values (v_mes) on conflict (mes) do update
    set fechada = false, fechada_em = null, fechada_por_nome = null;
  select count(*) into n0 from historico_competencias h where h.mes = v_mes;

  perform tests.como('gestao');
  return next throws_ok(format($q$ select fechar_competencia(%L, 'Gil') $q$, v_mes),
    'P0001',
    format('Não é possível fechar %s: há 1 solicitação(ões) em andamento (%s). Registre o desfecho (concluída, negada ou cancelada) antes de fechar.', v_mes, sid),
    'fechar com solicitação em andamento falha, listando o número');
  perform tests.sair();
  return next ok((select not fechada from competencias c where c.mes = v_mes), 'competência continua aberta');
  return next is((select count(*) from historico_competencias h where h.mes = v_mes) - n0, 0::bigint,
    'nada registrado em historico_competencias');

  perform tests.como('upa');
  update solicitacoes set desf = 'Cancelada', canc_por = 'UPA', mot_canc = 'Alta', editado_por_nome = 'Ana'
  where id = sid;
  perform tests.como('gestao');
  return next lives_ok(format($q$ select fechar_competencia(%L, 'Gil') $q$, v_mes),
    'sem solicitação em andamento, fecha');
  perform tests.sair();
  return next ok((select fechada from competencias c where c.mes = v_mes), 'competência fechada');
end $$;

-- Ida e volta: Concluída sem h_ret só com observação (paciente ficou no destino); Negado sempre exige h_ret.
create or replace function tests.test_ajustes_ida_volta_fica_no_destino() returns setof text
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
    'P0001',
    'Registre o retorno do paciente antes de finalizar. Se o paciente ficou no destino, explique em "Observações sobre o desfecho".',
    'concluída sem h_ret e sem observação falha');
  return next throws_ok(
    format($q$ update solicitacoes set desf = 'Negado – retorno à origem', obs = 'Destino negou',
               editado_por_nome = 'Pedro' where id = %L $q$, sid),
    'P0001', 'Registre o retorno do paciente antes de finalizar', 'negado sem h_ret falha mesmo com observação');
  return next lives_ok(
    format($q$ update solicitacoes set desf = 'Concluída – paciente entregue no destino',
               obs = 'Paciente internado no destino após a avaliação', editado_por_nome = 'Pedro' where id = %L $q$, sid),
    'concluída sem h_ret com observação passa (paciente ficou no destino)');
  return next ok((select finalizado_em is not null from solicitacoes where id = sid), 'finalizada');
  return next throws_ok(
    format($q$ update solicitacoes set obs = '  ', editado_por_nome = 'Pedro' where id = %L $q$, sid),
    'P0001',
    'Registre o retorno do paciente antes de finalizar. Se o paciente ficou no destino, explique em "Observações sobre o desfecho".',
    'apagar a observação de concluída sem h_ret falha');

  perform tests.sair();
  insert into solicitacoes (nome, tipo, editado_por_nome)
  values ('Paciente teste', 'Exame (ida e volta)', 'Teste') returning id into sid;
  perform tests.como('upa');
  return next lives_ok(
    format($q$ update solicitacoes set desf = 'Concluída – paciente entregue no destino',
               obs = 'Ficou internado', editado_por_nome = 'Ana' where id = %L $q$, sid),
    'exame concluído sem h_ret com observação passa');
end $$;

-- O push não leva destino_outro: "Alta para casa" vira "Domicílio"; outro destino livre, "Outro destino".
create or replace function tests.test_ajustes_push_sem_destino_outro() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  antes bigint;
  corpo jsonb;
begin
  if not exists (select 1 from vault.decrypted_secrets where name = 'notificar_prestador_url') then
    perform vault.create_secret('https://exemplo.invalid/functions/v1/notificar-prestador', 'notificar_prestador_url');
  end if;
  if not exists (select 1 from vault.decrypted_secrets where name = 'notificar_prestador_secret') then
    perform vault.create_secret('segredo-de-teste', 'notificar_prestador_secret');
  end if;
  select coalesce(max(id), 0) into antes from net.http_request_queue;

  perform tests.como('upa');
  insert into solicitacoes (nome, tipo, destino_outro, editado_por_nome)
  values ('Paciente teste', 'Alta para casa', 'Rua Sigilosa, 123 – apto 4', 'Ana');
  perform tests.sair();
  select convert_from(body, 'utf8')::jsonb into corpo
    from net.http_request_queue where id > antes order by id desc limit 1;
  return next ok(corpo is not null, 'alta para casa enfileira o push');
  return next ok(not (corpo -> 'record' ? 'destino_outro'), 'record sem a chave destino_outro');
  return next ok(corpo::text not like '%Sigilosa%', 'endereço do paciente fora do payload');
  return next is(corpo -> 'record' ->> 'destino_nome', 'Domicílio', 'destino_nome = Domicílio');

  select coalesce(max(id), 0) into antes from net.http_request_queue;
  perform tests.como('upa');
  insert into solicitacoes (nome, tipo, destino_outro, editado_por_nome)
  values ('Paciente teste', 'Transferência', 'Clínica Sigilosa', 'Ana');
  perform tests.sair();
  select convert_from(body, 'utf8')::jsonb into corpo
    from net.http_request_queue where id > antes order by id desc limit 1;
  return next ok(corpo::text not like '%Sigilosa%', 'destino livre fora do payload');
  return next is(corpo -> 'record' ->> 'destino_nome', 'Outro destino', 'destino_nome = Outro destino');
end $$;
