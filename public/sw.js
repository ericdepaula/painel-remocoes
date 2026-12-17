// Service worker do painel (spec 5.5): só notificações — não faz cache nem intercepta requisições.
// "push": mostra a notificação enviada pela Edge Function notificar-prestador ({title, body, tag, discreta, url}).
// Modo "essencial" (discreta ausente/false): renotifica e vibra; fica na tela até o usuário agir só se "fixa"
// (nova, retorno, crítica). Payload antigo sem "fixa": toda essencial fica fixa, como antes.
// Modo "discreta" (alterações comuns): silenciosa (silent), sem exigir interação, sem renotificar nem vibrar, e
// substitui a anterior da mesma ficha (mesma tag). Não promete sumir sozinha: o sistema decide quando removê-la.
// (silent combinado com renotify ou vibrate lança erro; por isso a discreta nunca usa os dois.)
// "notificationclick": foca uma aba do painel já aberta (levando-a a /prestador) ou abre uma nova.
// "pushsubscriptionchange": refaz a inscrição com as mesmas opções (melhor esforço); a linha em
// push_inscricoes é atualizada pelo painel na próxima abertura (o SW não tem a sessão do usuário).

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  let dados = {}
  try { dados = event.data ? event.data.json() : {} } catch { dados = { body: event.data && event.data.text() } }
  const titulo = dados.title || 'Nova remoção'
  const discreta = dados.discreta === true
  const fixa = typeof dados.fixa === 'boolean' ? dados.fixa : !discreta
  const opcoesModo = discreta ? { silent: true } : { vibrate: [300, 100, 300, 100, 300] }
  event.waitUntil(self.registration.showNotification(titulo, {
    body: dados.body || '',
    tag: dados.tag,
    renotify: !discreta && Boolean(dados.tag),
    requireInteraction: fixa,
    ...opcoesModo,
    icon: '/icon-192.png',
    badge: '/badge-96.png', // branco sobre transparente (barra de notificações do Android)
    data: { url: dados.url || '/prestador' },
  }))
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
