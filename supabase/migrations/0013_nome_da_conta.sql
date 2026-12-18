-- 0013: nome da pessoa vinculado à conta (login).
-- perfis.nome é preenchido pela gestão no painel do Supabase (Table Editor ou SQL Editor); os logins não alteram
-- a própria linha (perfis continua só leitura para authenticated, 0002).
-- Conta COM nome: o banco grava esse nome em toda assinatura, no lugar do que o aparelho mandou
-- (editado_por_nome/criado_por_nome da solicitação, historico, fechamento e reabertura de competência).
-- Conta SEM nome (login compartilhado): nada muda, vale o "Seu nome" digitado.
-- Os gatilhos trocam só o nome; as regras de "nome obrigatório" das funções e triggers anteriores continuam valendo.

alter table public.perfis add column nome text;

-- Nome da conta logada; null quando não há sessão (dono, service_role) ou a conta não tem nome.
create function public.nome_da_conta() returns text
language sql stable security definer set search_path = public
as $$ select nullif(btrim(p.nome), '') from public.perfis p where p.user_id = auth.uid() $$;
revoke execute on function public.nome_da_conta() from public, anon;
grant execute on function public.nome_da_conta() to authenticated;

create function public.assinar_com_nome_da_conta() returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v text := public.nome_da_conta();
begin
  if v is not null then
    if tg_table_name = 'solicitacoes' then
      new.editado_por_nome := v;
    elsif tg_table_name = 'competencias' then
      if new.fechada_por_nome is not null then new.fechada_por_nome := v; end if;
    else -- historico, historico_competencias
      new.nome := v;
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.assinar_com_nome_da_conta() from public, anon, authenticated;

-- Nome "a0_" para rodar antes de todos os BEFORE da solicitação (ordem alfabética): antes_inserir_solicitacao
-- copia editado_por_nome para criado_por_nome e t1/t2 conferem o nome.
create trigger a0_nome_da_conta before insert or update on public.solicitacoes
  for each row execute function public.assinar_com_nome_da_conta();
create trigger a0_nome_da_conta before insert on public.historico
  for each row execute function public.assinar_com_nome_da_conta();
create trigger a0_nome_da_conta before insert or update on public.competencias
  for each row execute function public.assinar_com_nome_da_conta();
create trigger a0_nome_da_conta before insert on public.historico_competencias
  for each row execute function public.assinar_com_nome_da_conta();
