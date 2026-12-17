-- 0008_franquia_por_competencia: a franquia de cada mês fica congelada quando o mês é fechado.
-- Antes, os Indicadores usavam sempre config.franquia: mudar o limite hoje recalculava meses antigos.
-- - competencias.franquia: null enquanto o mês está aberto (a tela usa config.franquia);
--   gravada no primeiro fechamento e mantida em reaberturas e novos fechamentos.
-- - Meses já fechados recebem a franquia atual (o melhor valor disponível hoje).
alter table public.competencias add column franquia int;

create function public.congelar_franquia() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.fechada and new.franquia is null then
    new.franquia := (select c.franquia from public.config c where c.id = 1);
  end if;
  return new;
end $$;
revoke execute on function public.congelar_franquia() from public, anon, authenticated;

create trigger congelar_franquia before insert or update on public.competencias
  for each row execute function public.congelar_franquia();

update public.competencias set franquia = (select c.franquia from public.config c where c.id = 1)
  where fechada and franquia is null;
