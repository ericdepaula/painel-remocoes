-- 0008_push_confirmacao: o "Recebido" do prestador vira aviso essencial (pedido do dono, dez/2026).
-- Antes, preencher h_confirm/h_confirm2 caía em 'alteracao' (discreta): quem estava em "Só o essencial"
-- (padrão da gestão) não sabia que o prestador confirmou. Agora é o evento 'confirmada', essencial,
-- avaliado depois de retorno e antes da alteração comum. O resto da classificação é igual à 0007.

create or replace function public.push_evento(p_op text, p_old jsonb, p_new jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_campos text[];
  v_evento text;
begin
  if p_op = 'INSERT' then
    return jsonb_build_object('evento', 'nova', 'essencial', true, 'campos', '[]'::jsonb);
  end if;

  select coalesce(array_agg(n.key order by n.key), '{}') into v_campos
  from jsonb_each(p_new) n
  where n.value is distinct from (p_old -> n.key)
    and n.key not in ('editado_por_nome', 'campos_gestao', 'finalizado_em');
  if cardinality(v_campos) = 0 then
    return null;
  end if;

  if p_old ->> 'desf' <> 'Em andamento' then
    -- Ficha finalizada: só a reabertura avisa; correções não.
    if p_new ->> 'desf' = 'Em andamento' then
      v_evento := 'reaberta';
    else
      return null;
    end if;
  elsif p_new ->> 'desf' <> 'Em andamento' then
    v_evento := 'finalizada';
  elsif (coalesce((p_old ->> 'iot')::boolean, false) = false and (p_new ->> 'iot')::boolean is true)
     or (coalesce((p_old ->> 'vaga_zero')::boolean, false) = false and (p_new ->> 'vaga_zero')::boolean is true) then
    v_evento := 'critica';
  elsif p_old ->> 'h_cham2' is null and p_new ->> 'h_cham2' is not null then
    v_evento := 'retorno';
  elsif (p_old ->> 'h_confirm' is null and p_new ->> 'h_confirm' is not null)
     or (p_old ->> 'h_confirm2' is null and p_new ->> 'h_confirm2' is not null) then
    v_evento := 'confirmada';
  else
    return jsonb_build_object('evento', 'alteracao', 'essencial', false, 'campos', to_jsonb(v_campos));
  end if;
  return jsonb_build_object('evento', v_evento, 'essencial', true, 'campos', to_jsonb(v_campos));
end $$;
