// Service worker do painel (spec 5.5): só notificações — não faz cache nem intercepta requisições.
// "push": mostra a notificação enviada pela Edge Function notificar-prestador ({title, body, tag, discreta, url}).
// Modo "essencial" (discreta ausente/false): fica na tela até o usuário agir, renotifica e vibra.
// Modo "discreta" (alterações comuns): silenciosa (silent), sem exigir interação, sem renotificar nem vibrar, e
// substitui a anterior da mesma ficha (mesma tag). Não promete sumir sozinha: o sistema decide quando removê-la.
// (silent combinado com renotify ou vibrate lança erro; por isso a discreta nunca usa os dois.)
// Essencial com "envio" (id em push_enviados): depois de mostrá-lo, busca os essenciais perdidos com o aparelho
// offline e mostra os que este aparelho ainda não mostrou (mesmo resultado no Android e no iPhone).
// "notificationclick": foca uma aba do painel já aberta (levando-a a /prestador) ou abre uma nova.
// "pushsubscriptionchange": refaz a inscrição com as mesmas opções (melhor esforço); a linha em
// push_inscricoes é atualizada pelo painel na próxima abertura (o SW não tem a sessão do usuário).

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

const VIBRAR = [300, 100, 300, 100, 300]
const CHAVE_VISTO = '/__ultimo-aviso-visto'

// repetida: aviso essencial que já foi mostrado pela busca de pendentes (troca o da mesma tag, sem tocar de novo).
function mostrar(titulo, dados, repetida) {
  const discreta = dados.discreta === true
  const quieta = discreta || repetida
  return self.registration.showNotification(titulo, {
    body: dados.body || '',
    tag: dados.tag,
    renotify: !quieta && Boolean(dados.tag),
    requireInteraction: !discreta,
    ...(quieta ? { silent: true } : { vibrate: VIBRAR }),
    icon: '/icon-192.png',
    badge: '/badge-96.png', // branco sobre transparente (barra de notificações do Android)
    data: { url: dados.url || '/prestador' },
  })
}

// Maior id de push_enviados já mostrado neste aparelho (Cache Storage: o SW não tem localStorage).
async function lerVisto() {
  try {
    const r = await (await self.caches.open('remocoes-sw')).match(CHAVE_VISTO)
    return r ? Number(await r.text()) : null
  } catch { return null }
}
async function gravarVisto(id) {
  try { await (await self.caches.open('remocoes-sw')).put(CHAVE_VISTO, new Response(String(id))) } catch { /* melhor esforço */ }
}

// Avisos essenciais que o serviço de push descartou com o aparelho offline (a Apple guarda só o último):
// busca em avisos_pendentes (migration 0009) os ids depois do último visto e mostra cada um.
// Primeiro aviso neste aparelho: só marca o ponto de partida (não despeja avisos antigos).
async function mostrarPendentes(dados, visto) {
  let maior = Math.max(visto ?? 0, dados.envio)
  try {
    const sub = visto != null && dados.pendentes && await self.registration.pushManager.getSubscription()
    const insc = sub && sub.toJSON()
    if (insc) {
      const r = await self.fetch(`${dados.pendentes.url}/rest/v1/rpc/avisos_pendentes`, {
        method: 'POST',
        headers: { apikey: dados.pendentes.apikey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_endpoint: insc.endpoint, p_auth: insc.keys.auth, p_desde: visto }),
      })
      if (!r.ok) return
      for (const a of await r.json()) {
        if (a.id === dados.envio) continue
        await mostrar(a.title, a, false)
        maior = Math.max(maior, a.id)
      }
    }
  } catch { return } // sem rede: não avança o "visto"; o próximo push busca de novo
  await gravarVisto(maior)
}

self.addEventListener('push', (event) => {
  let dados = {}
  try { dados = event.data ? event.data.json() : {} } catch { dados = { body: event.data && event.data.text() } }
  const titulo = dados.title || 'Nova remoção'
  event.waitUntil((async () => {
    if (typeof dados.envio !== 'number') return mostrar(titulo, dados, false)
    const visto = await lerVisto()
    await mostrar(titulo, dados, visto != null && dados.envio <= visto)
    await mostrarPendentes(dados, visto)
  })())
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const alvo = new URL((event.notification.data && event.notification.data.url) || '/prestador', self.location.origin).href
  event.waitUntil((async () => {
    const abas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const aba of abas) {
      if (new URL(aba.url).origin !== self.location.origin) continue
      await aba.focus()
      if (aba.url !== alvo && 'navigate' in aba) await aba.navigate(alvo).catch(() => {})
      return
    }
    await self.clients.openWindow(alvo)
  })())
})

self.addEventListener('pushsubscriptionchange', (event) => {
  const opcoes = event.oldSubscription && event.oldSubscription.options
  if (!opcoes || !opcoes.applicationServerKey) return
  event.waitUntil(self.registration.pushManager.subscribe({
    userVisibleOnly: true, applicationServerKey: opcoes.applicationServerKey,
  }).catch(() => {}))
})
