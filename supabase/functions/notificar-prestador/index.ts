// Edge Function notificar-prestador (spec 5.5): recebe do gatilho t3_notificar_prestador
// (migration 0007, via pg_net) o payload {type, autor, evento, essencial, campos, record} de solicitacoes
// e envia Web Push às inscrições de TODOS os perfis, menos o perfil autor da alteração.
// O texto vem de mensagem.ts (módulo puro, testado no Vitest); cada inscrição só recebe se o
// seu modo ('todas' | 'essencial') aceita o evento. O clique abre o painel do perfil do destinatário.
// Autentica pelo header x-webhook-secret (secret WEBHOOK_SECRET); publicada com --no-verify-jwt.
// A notificação NÃO leva nome do paciente, HD nem valor de campo (aparece na tela bloqueada): só
// "<id> · <recurso curto> · <destino>" ou nomes de campos, e o destino nunca é o destino_outro (em
// "Alta para casa" é o endereço do paciente): vem do cadastro de destinos ou "Domicílio"/"Outro destino".
// Essenciais são gravados em push_enviados (migration 0009) e o payload leva o id ("envio") e onde buscar os
// perdidos ("pendentes": URL do projeto e chave anon, ambas públicas): o service worker mostra o que o
// serviço de push descartou com o aparelho offline (a Apple guarda só o último aviso).
// Inscrições que respondem 404/410 (expiradas) são apagadas; o painel refaz a inscrição ao abrir.
// 403 NÃO apaga: quase sempre é chave VAPID da função diferente da VITE_VAPID_PUBLIC_KEY do painel;
// apagar faria o painel recriar a linha e o push morrer em silêncio. Fica um erro explícito no log.
// Secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, WEBHOOK_SECRET
// (SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já existem em toda Edge Function).
import webpush from 'npm:web-push@3.6.7'
import { createClient } from 'npm:@supabase/supabase-js@2'
import { aceita, montarMensagem, perfisDestino, urlDoPerfil, type Payload } from './mensagem.ts'

const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } })

// Comparação em tempo constante para o segredo do header.
function iguais(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a)
  const eb = new TextEncoder().encode(b)
  let dif = ea.length ^ eb.length
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) dif |= (ea[i] ?? 0) ^ (eb[i] ?? 0)
  return dif === 0
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { erro: 'método não permitido' })
  const segredo = Deno.env.get('WEBHOOK_SECRET') ?? ''
  if (!segredo || !iguais(req.headers.get('x-webhook-secret') ?? '', segredo)) {
    return json(401, { erro: 'não autorizado' })
  }

  let payload: Partial<Payload> & { record?: Payload['record'] & { destino_id?: unknown } }
  try {
    payload = await req.json()
  } catch {
    return json(400, { erro: 'JSON inválido' })
  }
  const rec = payload.record
  if (!rec || !payload.evento || !payload.autor) return json(200, { ok: true, enviados: 0, ignorado: true })
  const essencial = payload.essencial === true

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })

  // Destino: o gatilho já manda destino_nome; payload "cheio" traz só destino_id.
  // Nunca usar destino_outro (endereço do paciente em "Alta para casa": LGPD, tela bloqueada).
  let destino = rec.destino_nome || ''
  if (!destino && rec.destino_id != null) {
    const { data } = await supabase.from('destinos').select('nome').eq('id', rec.destino_id).maybeSingle()
    destino = data?.nome ?? ''
  }
  const msg = montarMensagem({ ...(payload as Payload), essencial, record: { ...rec, destino_nome: destino || null } })

  // Só inscrições de quem ainda tem um perfil destinatário (perfil pode ter mudado depois da inscrição).
  const { data: perfis, error: e1 } = await supabase
    .from('perfis').select('user_id, perfil').in('perfil', perfisDestino(payload.autor))
  if (e1) return json(500, { erro: 'falha ao ler perfis' })
  const perfilDe = new Map((perfis ?? []).map((p) => [p.user_id as string, p.perfil as string]))
  if (!perfilDe.size) return json(200, { ok: true, enviados: 0 })
  const { data: todas, error: e2 } = await supabase
    .from('push_inscricoes').select('endpoint, p256dh, auth, user_id, modo').in('user_id', [...perfilDe.keys()])
  if (e2) return json(500, { erro: 'falha ao ler inscrições' })
  const inscricoes = (todas ?? []).filter((s) => aceita(s.modo ?? 'todas', essencial))
  if (!inscricoes.length) return json(200, { ok: true, enviados: 0 })

  // Registro do essencial para quem estava offline (falha aqui não impede o push).
  let extra: Record<string, unknown> = {}
  if (essencial) {
    const { data: env, error: e3 } = await supabase.from('push_enviados')
      .insert({ perfis: perfisDestino(payload.autor!), title: msg.title, body: msg.body, tag: msg.tag })
      .select('id').single()
    if (e3) console.error('push_enviados falhou', e3.message)
    else extra = { envio: env.id, pendentes: { url: Deno.env.get('SUPABASE_URL'), apikey: Deno.env.get('SUPABASE_ANON_KEY') } }
    await supabase.from('push_enviados').delete().lt('criado_em', new Date(Date.now() - 864e5).toISOString())
  }

  webpush.setVapidDetails(
    Deno.env.get('VAPID_SUBJECT')!,
    Deno.env.get('VAPID_PUBLIC_KEY')!,
    Deno.env.get('VAPID_PRIVATE_KEY')!,
  )

  let enviados = 0
  let recusadas = 0 // 403: chave VAPID não confere (não apaga)
  const expiradas: string[] = []
  await Promise.all(inscricoes.map(async (s) => {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify({ ...msg, ...extra, url: urlDoPerfil(perfilDe.get(s.user_id as string)!) }),
        // Celular sem internet: o serviço de push guarda e entrega quando ele voltar, até 5 h (essencial) ou 1 h.
        { TTL: essencial ? 18000 : 3600, urgency: essencial ? 'high' : 'normal' },
      )
      enviados++
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode
      if (status === 404 || status === 410) expiradas.push(s.endpoint)
      else if (status === 403) recusadas++
      else console.error('push falhou', status ?? (e as Error).message)
    }
  }))
  if (expiradas.length) await supabase.from('push_inscricoes').delete().in('endpoint', expiradas)
  if (recusadas) {
    console.error(`push recusado (403) em ${recusadas} de ${inscricoes.length} inscrição(ões): provável VAPID ` +
      'divergente — confira se VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY da função formam o par da VITE_VAPID_PUBLIC_KEY ' +
      'do painel (docs/OPERACAO.md). Inscrições mantidas.')
  }

  return json(200, { ok: true, enviados, removidas: expiradas.length, recusadas })
})
