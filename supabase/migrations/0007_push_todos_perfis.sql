-- 0007_push_todos_perfis: push no celular para UPA, prestador e gestão (spec 2026-12-16).
-- As migrations 0001–0006 já foram aplicadas e não se editam: aqui só há alterações novas e
-- `create or replace` da função afetada.
-- - push_inscricoes.modo: cada aparelho escolhe 'todas' (toda alteração) ou 'essencial' (só nova,
--   retorno, crítica, finalizada e reaberta). A Edge Function filtra por ele.
-- - Inscrição para todos os perfis: a policy de insert (só prestador) e o privilégio de insert saem;
--   a inscrição passa pela RPC registrar_push (security definer), que exige perfil, valida o modo e
--   faz upsert por endpoint. O upsert troca o user_id: se o mesmo celular entra com outra conta, a
--   inscrição passa para ela (não duplica nem fica presa à conta anterior, que receberia avisos
--   destinados a outro perfil).
-- - push_evento(op, old, new): classifica a alteração em SQL (imutável, testável) e devolve
--   {evento, essencial, campos} ou null quando não há o que avisar (nada mudou além de
--   editado_por_nome/campos_gestao/finalizado_em, ou correção em ficha já finalizada). Os campos
--   são só NOMES de colunas, nunca valores (LGPD: a notificação aparece na tela bloqueada).
-- - notificar_prestador() (era da 0006): passa a usar push_evento e a mandar autor (perfil de quem
--   gravou; 'sistema' quando não há perfil, ex.: RPC/rotina), evento, essencial e campos. Sem
--   old_record: a função só precisa do evento já classificado. Mesmo destino_nome da 0006
--   (destino_outro nunca vai no payload) e mesmo tratamento de falha (WARNING; a gravação segue).
-- - push_deve_notificar() (0005) fica obsoleta e é removida.

alter table public.push_inscricoes
  add column modo text not null default 'todas' check (modo in ('todas', 'essencial'));

drop policy push_inscricoes_inserir on public.push_inscricoes;
revoke insert on public.push_inscricoes from authenticated;

create function public.registrar_push(p_endpoint text, p_p256dh text, p_auth text, p_modo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.meu_perfil() is null then
    raise exception 'Sem perfil' using errcode = 'P0001';
  end if;
  if p_modo is null or p_modo not in ('todas', 'essencial') then
    raise exception 'Modo de notificação inválido' using errcode = 'P0001';
  end if;
  insert into public.push_inscricoes (endpoint, p256dh, auth, user_id, modo)
  values (p_endpoint, p_p256dh, p_auth, auth.uid(), p_modo)
  on conflict (endpoint) do update
    set p256dh = excluded.p256dh, auth = excluded.auth,
        user_id = auth.uid(), modo = excluded.modo;
end $$;
revoke execute on function public.registrar_push(text, text, text, text) from public, anon;
grant execute on function public.registrar_push(text, text, text, text) to authenticated;

-- Classificação (ordem importa): ver spec. Colunas ignoradas: editado_por_nome, campos_gestao,
-- finalizado_em (mudam sozinhas ao salvar/finalizar/reabrir e não são alteração do usuário).
create function public.push_evento(p_op text, p_old jsonb, p_new jsonb)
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
  else
    return jsonb_build_object('evento', 'alteracao', 'essencial', false, 'campos', to_jsonb(v_campos));
  end if;
  return jsonb_build_object('evento', v_evento, 'essencial', true, 'campos', to_jsonb(v_campos));
end $$;

-- AFTER INSERT/UPDATE em solicitacoes (trigger t3_notificar_prestador da 0005). Ver cabeçalho.
create or replace function public.notificar_prestador() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_segredo text;
  v_destino text;
  v_ev jsonb;
begin
  v_ev := public.push_evento(tg_op,
    case when tg_op = 'UPDATE' then to_jsonb(old) end, to_jsonb(new));
  if v_ev is null then
    return null;
  end if;

  begin
    select decrypted_secret into v_url
      from vault.decrypted_secrets where name = 'notificar_prestador_url';
    select decrypted_secret into v_segredo
      from vault.decrypted_secrets where name = 'notificar_prestador_secret';
    if coalesce(v_url, '') = '' or coalesce(v_segredo, '') = '' then
      raise warning 'notificar_prestador: segredos ausentes no Vault; push não enviado (%)', new.id;
      return null;
    end if;

    select d.nome into v_destino from public.destinos d where d.id = new.destino_id;
    v_destino := coalesce(v_destino,
      case when new.tipo = 'Alta para casa' then 'Domicílio'
           when coalesce(btrim(new.destino_outro), '') <> '' then 'Outro destino' end);

    perform net.http_post(
      url := v_url,
      body := jsonb_build_object(
        'type', tg_op,
        'table', 'solicitacoes',
        'schema', 'public',
        'autor', coalesce(public.meu_perfil(), 'sistema'),
        'evento', v_ev ->> 'evento',
        'essencial', (v_ev ->> 'essencial')::boolean,
        'campos', v_ev -> 'campos',
        'record', jsonb_build_object(
          'id', new.id, 'recurso', new.recurso, 'destino_id', new.destino_id,
          'destino_nome', v_destino,
          'iot', new.iot, 'vaga_zero', new.vaga_zero, 'desf', new.desf)),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-webhook-secret', v_segredo),
      timeout_milliseconds := 10000);
  exception when others then
    raise warning 'notificar_prestador: falha ao enfileirar push (%): %', new.id, sqlerrm;
  end;
  return null;
end $$;

drop function public.push_deve_notificar(text, timestamptz, timestamptz);
