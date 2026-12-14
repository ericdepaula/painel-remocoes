-- Testes pgTAP da migration 0001_schema: numeração REM-AAAAMMDD-NN (data de Brasília),
-- competência pelo fuso America/Sao_Paulo, criação automática da competência e
-- valores padrão de config. Estilo xUnit: cada função tests.test_* é executada por
-- runtests('tests', '^test_') numa subtransação desfeita ao final (não deixa dados).

-- Primeira solicitação do dia recebe -01, a segunda -02.
create or replace function tests.test_numeracao_sequencial_no_dia() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  id1 text;
  id2 text;
begin
  -- zera o contador do dia (desfeito no fim do teste) para não depender de dados existentes
  delete from contador_diario where dia = (now() at time zone 'America/Sao_Paulo')::date;
  insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste 1', 'Teste') returning id into id1;
  insert into solicitacoes (nome, editado_por_nome) values ('Paciente teste 2', 'Teste') returning id into id2;
  return next matches(id1, '^REM-\d{8}-01$', 'primeira solicitação do dia termina em -01');
  return next matches(id2, '^REM-\d{8}-02$', 'segunda solicitação do dia termina em -02');
  return next is(id1, 'REM-' || to_char(now() at time zone 'America/Sao_Paulo', 'YYYYMMDD') || '-01',
    'número usa a data de Brasília');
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
  insert into solicitacoes (id, nome, editado_por_nome, criado_em, criado_por_nome)
  values ('FORJADO', 'Paciente teste', 'Maria', '2000-01-01', 'Outro')
  returning * into s;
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
