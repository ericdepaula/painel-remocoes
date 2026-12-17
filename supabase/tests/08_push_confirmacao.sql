-- Testes pgTAP da migration 0008_push_confirmacao: "Recebido" (h_confirm / h_confirm2) é essencial.
create or replace function tests.test_push08_confirmada() returns setof text
language plpgsql set search_path = public, extensions, tests as $$
declare
  base jsonb := '{"desf":"Em andamento","iot":false,"vaga_zero":null,"h_cham2":null,"h_confirm":null,
    "h_confirm2":null,"obs":null,"editado_por_nome":"Ana"}';
  r jsonb;
begin
  r := push_evento('UPDATE', base, base || '{"h_confirm":"2026-01-01T10:00:00Z","editado_por_nome":"Bia"}');
  return next is(r ->> 'evento', 'confirmada', 'h_confirm null -> valor = confirmada');
  return next ok((r ->> 'essencial')::boolean, 'confirmada é essencial');
  return next is(r -> 'campos', '["h_confirm"]'::jsonb, 'campos = h_confirm');

  r := push_evento('UPDATE', base || '{"h_cham2":"2026-01-01T09:00:00Z"}',
    base || '{"h_cham2":"2026-01-01T09:00:00Z","h_confirm2":"2026-01-01T10:00:00Z"}');
  return next is(r ->> 'evento', 'confirmada', 'h_confirm2 null -> valor = confirmada');

  r := push_evento('UPDATE', base || '{"h_confirm":"2026-01-01T10:00:00Z"}', base || '{"h_confirm":"2026-01-01T10:05:00Z"}');
  return next is(r ->> 'evento', 'alteracao', 'corrigir h_confirm já preenchido = alteracao');

  r := push_evento('UPDATE', base, base || '{"h_confirm":"2026-01-01T10:00:00Z","desf":"Cancelada"}');
  return next is(r ->> 'evento', 'finalizada', 'finalizar vence a confirmação');
end $$;
