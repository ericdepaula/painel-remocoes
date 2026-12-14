-- Testes pgTAP da migration 0001_schema: numeração REM-AAAAMMDD-NN (data de Brasília),
-- competência pelo fuso America/Sao_Paulo, criação automática da competência e
-- valores padrão de config. Estilo xUnit: cada função tests.test_* é executada por
-- runtests('tests', '^test_') numa subtransação desfeita ao final (não deixa dados).

-- Primeiro número de um dia é -01, o segundo -02 (data fixa distante, sem uso real).
create or replace function tests.test_numeracao_reinicia_no_dia() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
begin
  return next is(proximo_id('2099-01-01 10:00-03'), 'REM-20990101-01', 'primeiro número do dia termina em -01');
  return next is(proximo_id('2099-01-01 18:00-03'), 'REM-20990101-02', 'segundo número do dia termina em -02');
end $$;

-- Inserts seguem o contador do dia de Brasília, sem depender de dados já existentes.
create or replace function tests.test_numeracao_sequencial_no_insert() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  hoje text := to_char(now() at time zone 'America/Sao_Paulo', 'YYYYMMDD');
  n0 int;
  id1 text;
  id2 text;
begin
  select coalesce((select n from contador_diario
                   where dia = (now() at time zone 'America/Sao_Paulo')::date), 0) into n0;
  insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste 1', 'Teste') returning id into id1;
  insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste 2', 'Teste') returning id into id2;
  return next is(id1, 'REM-' || hoje || '-' || lpad((n0 + 1)::text, greatest(2, length((n0 + 1)::text)), '0'),
    'primeiro insert usa o próximo número do dia de Brasília');
  return next is(id2, 'REM-' || hoje || '-' || lpad((n0 + 2)::text, greatest(2, length((n0 + 2)::text)), '0'),
    'segundo insert usa o número seguinte');
end $$;

-- 23:30 de 31/12 em Brasília (já 01/01 em UTC) pertence a 31/12 e à competência 2026-12.
create or replace function tests.test_virada_de_ano_usa_brasilia() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
begin
  delete from contador_diario where dia = date '2026-12-31';
  return next matches(proximo_id('2026-12-31 23:30-03'), '^REM-20261231-01$',
    'id às 23:30 de 31/12 (Brasília) usa a data 20261231');
  return next is(competencia_de('2026-12-31 23:30-03'), '2026-12',
    'competência às 23:30 de 31/12 (Brasília) é 2026-12');
end $$;

create or replace function tests.test_competencia_apos_meia_noite() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
begin
  return next is(competencia_de('2027-01-01 00:10-03'), '2027-01',
    'competência às 00:10 de 01/01 (Brasília) é 2027-01');
end $$;

-- O insert garante a linha da competência do mês, aberta.
create or replace function tests.test_insert_cria_competencia() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  mes text;
begin
  delete from competencias where competencias.mes = competencia_de(now());
  insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste', 'Teste')
    returning competencia into mes;
  return next is(mes, to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM'),
    'solicitação recebe a competência do mês de Brasília');
  return next results_eq(
    format('select fechada from competencias where mes = %L', mes),
    $r$ values (false) $r$,
    'existe linha em competencias para o mês, aberta');
end $$;

-- Demais campos de sistema preenchidos pelo trigger.
create or replace function tests.test_insert_preenche_campos_de_sistema() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  s solicitacoes;
begin
  insert into solicitacoes (id, nome, editado_por_nome, criado_em, criado_por_nome,
                            finalizado_em, h_confirm, h_confirm2, competencia, campos_gestao)
  values ('FORJADO', 'Paciente teste', 'Maria', '2000-01-01', 'Outro',
          '2000-01-01', '2000-01-01', '2000-01-01', '2000-01', '{nome}')
  returning * into s;
  return next is(s.finalizado_em, null, 'finalizado_em do cliente é descartado');
  return next is(s.h_confirm, null, 'h_confirm do cliente é descartado');
  return next is(s.h_confirm2, null, 'h_confirm2 do cliente é descartado');
  return next is(s.competencia, competencia_de(now()), 'competencia do cliente é substituída pela calculada');
  return next matches(s.id, '^REM-\d{8}-\d{2,}$', 'id informado pelo cliente é ignorado');
  return next is(s.criado_em, now(), 'criado_em = now()');
  return next is(s.criado_por_nome, 'Maria', 'criado_por_nome = editado_por_nome');
  return next is(s.desf, 'Em andamento', 'situação padrão é Em andamento');
  return next is(s.campos_gestao, '{}'::text[], 'campos_gestao começa vazio');
end $$;

create or replace function tests.test_config_padrao() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
begin
  return next results_eq(
    'select franquia, limite_atraso_min, limite_confirmacao_min, gestao_edita_prestador from config',
    $r$ values (400, 120, 5, true) $r$,
    'config tem a linha 1 com franquia 400, atraso 120, confirmação 5');
end $$;
