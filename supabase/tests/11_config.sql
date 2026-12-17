-- Testes pgTAP da migration 0011_config_gestao_so_no_banco: nenhum login muda
-- gestao_edita_prestador; só o dono do banco (SQL Editor).

create or replace function tests.test_gestao_edita_prestador_so_no_banco() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  p text;
begin
  foreach p in array array['upa', 'prestador', 'gestao'] loop
    perform tests.como(p);
    return next throws_ok('update config set gestao_edita_prestador = not gestao_edita_prestador where id = 1',
      '42501', null, p || ' não altera gestao_edita_prestador');
  end loop;
  perform tests.sair();
  return next lives_ok('update config set gestao_edita_prestador = not gestao_edita_prestador where id = 1',
    'o dono do banco altera gestao_edita_prestador');
end $$;
