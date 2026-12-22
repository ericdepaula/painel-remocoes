-- 0016_peso: peso do paciente em kg, opcional (pedido do dono, 12/2026).
-- - peso: numérico com uma casa (ex.: 72.5); vazio = não informado. Entre 0 e 400 kg.
-- - A UPA preenche (e a gestão, como os demais da UPA); o prestador vê.
-- - checar_campos() abaixo é cópia da 0015 só com peso na lista da UPA.

alter table public.solicitacoes
  add column peso numeric(4,1) check (peso > 0 and peso <= 400);

-- Igual à 0015, mais peso (UPA).
create or replace function public.checar_campos() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  campos_upa constant text[] := array['sisreg', 'nome', 'idade', 'data_nascimento', 'peso', 'hd', 'recurso', 'tipo', 'exame', 'exame_em',
    'destino_id', 'destino_outro', 'solic', 'iot', 'dva', 'dva_qual', 'acomp', 'pront',
    'tipo_vaga', 'vaga_zero', 'h_vaga', 'h_cham', 'h_lig', 'h_cham2'];
  campos_prestador constant text[] := array['viat', 'h_upa', 'h_sai', 'h_dest', 'h_lib',
    'obs_pre', 'viat2', 'h_busca', 'h_sai2', 'h_ret', 'h_lib2'];
  campos_ambos constant text[] := array['desf', 'canc_por', 'h_canc', 'mot_canc', 'mot_det', 'obs'];
  campos_sistema constant text[] := array['id', 'criado_em', 'criado_por_nome', 'finalizado_em',
    'competencia', 'campos_gestao', 'h_confirm', 'h_confirm2'];
  perfil text := public.meu_perfil();
  permitidos text[];
  campo text;
begin
  if coalesce(btrim(new.editado_por_nome), '') = '' then
    raise exception 'Informe seu nome' using errcode = 'P0001';
  end if;

  if current_setting('app.sistema', true) = 'on' then
    return new;
  end if;

  -- campos_gestao é mantido aqui, nunca pelo cliente.
  new.campos_gestao := old.campos_gestao;

  permitidos := case perfil
    when 'upa' then campos_upa || campos_ambos
    when 'prestador' then campos_prestador || campos_ambos
    when 'gestao' then campos_upa || campos_ambos
      || case when (select c.gestao_edita_prestador from public.config c where c.id = 1)
              then campos_prestador else '{}'::text[] end
    else null  -- sem perfil: só as colunas de sistema são verificadas
  end;

  for campo in
    select n.key from jsonb_each(to_jsonb(new)) n
    where n.value is distinct from (to_jsonb(old) -> n.key)
  loop
    if campo = 'editado_por_nome' then
      continue;
    elsif campo = any (campos_sistema) then
      raise exception 'O campo % é preenchido pelo sistema e não pode ser alterado', campo
        using errcode = 'P0001';
    elsif permitidos is not null and not campo = any (permitidos) then
      raise exception 'O perfil % não pode alterar o campo %', perfil, campo
        using errcode = 'P0001';
    end if;

    if campo = any (campos_prestador) then
      if perfil = 'gestao' and not campo = any (new.campos_gestao) then
        new.campos_gestao := array_append(new.campos_gestao, campo);
      elsif perfil = 'prestador' then
        new.campos_gestao := array_remove(new.campos_gestao, campo);
      end if;
    end if;
  end loop;

  return new;
end $$;
