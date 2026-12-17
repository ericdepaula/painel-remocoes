-- Testes pgTAP da migration 0010_franquia_por_competencia: a franquia do mês é congelada no
-- primeiro fechamento e não muda com nova alteração da config nem com reabertura e novo fechamento.

create or replace function tests.test_franquia_congelada_no_fechamento() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  v_mes text := '2001-01';
begin
  perform tests.sair();
  update config set franquia = 300 where id = 1;
  insert into competencias (mes) values (v_mes) on conflict (mes) do update
    set fechada = false, fechada_em = null, fechada_por_nome = null, franquia = null;
  return next ok((select franquia is null from competencias where mes = v_mes), 'mês aberto não tem franquia própria');

  perform tests.como('gestao');
  perform fechar_competencia(v_mes, 'Gil');
  return next is((select franquia from competencias where mes = v_mes), 300, 'fechar grava a franquia da config');

  perform tests.sair();
  update config set franquia = 500 where id = 1;
  perform tests.como('gestao');
  perform reabrir_competencia(v_mes, 'ajuste', 'Gil');
  perform fechar_competencia(v_mes, 'Gil');
  return next is((select franquia from competencias where mes = v_mes), 300, 'reabrir e fechar de novo mantém a franquia');
end $$;
