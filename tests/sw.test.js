import { describe, it, expect, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

// Carrega public/sw.js num "self" falso: guarda os listeners registrados e espiona showNotification.
function carregarSw() {
  const codigo = fs.readFileSync(path.resolve(process.cwd(), 'public/sw.js'), 'utf8')
  const listeners = {}
  const registration = { showNotification: vi.fn(() => Promise.resolve()) }
  const self = {
    addEventListener: (tipo, fn) => { listeners[tipo] = fn },
    skipWaiting: () => {},
    clients: { claim: () => Promise.resolve() },
    registration,
    location: { origin: 'https://painel.example' },
  }
  new Function('self', codigo)(self)
  return { listeners, registration }
}

// Dispara um evento "push" com o payload JSON recebido da Edge Function e devolve as opções de showNotification.
async function dispararPush(payload) {
  const { listeners, registration } = carregarSw()
  let pendente
  listeners.push({
    data: { json: () => payload },
    waitUntil: (p) => { pendente = p },
  })
  await pendente
  expect(registration.showNotification).toHaveBeenCalledTimes(1)
  const [titulo, opcoes] = registration.showNotification.mock.calls[0]
  return { titulo, opcoes }
}

describe('service worker: push', () => {
  it('notificação discreta não exige interação, não renotifica e não vibra', async () => {
    const { titulo, opcoes } = await dispararPush({
      title: 'Alteração', body: 'Campo X alterado', tag: 'sol-1', discreta: true, url: '/gestao',
    })
    expect(titulo).toBe('Alteração')
    expect(opcoes.body).toBe('Campo X alterado')
    expect(opcoes.tag).toBe('sol-1')
    expect(opcoes.requireInteraction).toBe(false)
    expect(opcoes.renotify).toBe(false)
    expect(opcoes.silent).toBe(true)
    expect(opcoes).not.toHaveProperty('vibrate')
  })

  it('notificação essencial (discreta ausente) exige interação, renotifica e vibra', async () => {
    const { opcoes } = await dispararPush({ title: 'Nova', body: 'x', tag: 'sol-2', url: '/prestador' })
    expect(opcoes.requireInteraction).toBe(true)
    expect(opcoes.renotify).toBe(true)
    expect(opcoes.silent).toBeFalsy()
    expect(opcoes.vibrate).toEqual([300, 100, 300, 100, 300])
  })

  it('discreta: false também é tratada como essencial', async () => {
    const { opcoes } = await dispararPush({ title: 'Nova', body: 'x', tag: 'sol-3', discreta: false, url: '/' })
    expect(opcoes.requireInteraction).toBe(true)
    expect(opcoes.renotify).toBe(true)
    expect(opcoes.vibrate).toEqual([300, 100, 300, 100, 300])
  })

  it('essencial sem tag não renotifica', async () => {
    const { opcoes } = await dispararPush({ title: 'Nova', body: 'x', url: '/' })
    expect(opcoes.renotify).toBe(false)
    expect(opcoes.tag).toBeUndefined()
  })

  it('data.url recebe a url do payload', async () => {
    const { opcoes } = await dispararPush({ title: 'T', body: 'b', tag: 't', discreta: true, url: '/gestao?sol=9' })
    expect(opcoes.data).toEqual({ url: '/gestao?sol=9' })
  })

  it('sem url no payload, cai em /prestador', async () => {
    const { opcoes } = await dispararPush({ title: 'T', body: 'b' })
    expect(opcoes.data).toEqual({ url: '/prestador' })
  })
})

// Harness com Cache Storage, fetch e pushManager falsos para a busca de avisos perdidos (migration 0009).
function carregarSwComPendentes({ visto = null, lista = [], ok = true } = {}) {
  const codigo = fs.readFileSync(path.resolve(process.cwd(), 'public/sw.js'), 'utf8')
  const listeners = {}
  const guardado = { valor: visto == null ? null : String(visto) }
  const cache = {
    match: vi.fn(async () => (guardado.valor == null ? undefined : new Response(guardado.valor))),
    put: vi.fn(async (_k, resp) => { guardado.valor = await resp.text() }),
  }
  const fetch = vi.fn(async () => ({ ok, json: async () => lista }))
  const registration = {
    showNotification: vi.fn(() => Promise.resolve()),
    pushManager: { getSubscription: async () => ({ toJSON: () => ({ endpoint: 'https://push/x', keys: { auth: 'seg' } }) }) },
  }
  const self = {
    addEventListener: (tipo, fn) => { listeners[tipo] = fn },
    skipWaiting: () => {}, clients: { claim: () => Promise.resolve() },
    registration, caches: { open: async () => cache }, fetch,
    location: { origin: 'https://painel.example' },
  }
  new Function('self', codigo)(self)
  const push = async (payload) => {
    let pendente
    listeners.push({ data: { json: () => payload }, waitUntil: (p) => { pendente = p } })
    await pendente
  }
  return { push, registration, fetch, guardado }
}

const ESSENCIAL = (envio) => ({
  title: `Aviso ${envio}`, body: 'b', tag: `t${envio}`, url: '/upa', envio,
  pendentes: { url: 'https://proj.supabase.co', apikey: 'anon' },
})

describe('service worker: avisos perdidos com o aparelho offline', () => {
  it('primeiro aviso no aparelho: mostra e só marca o ponto de partida', async () => {
    const { push, registration, fetch, guardado } = carregarSwComPendentes()
    await push(ESSENCIAL(5))
    expect(registration.showNotification).toHaveBeenCalledTimes(1)
    expect(fetch).not.toHaveBeenCalled()
    expect(guardado.valor).toBe('5')
  })

  it('mostra os perdidos (menos o próprio) e avança o visto', async () => {
    const lista = [{ id: 3, title: 'Perdido 3', body: 'b', tag: 't3', url: '/upa' },
      { id: 4, title: 'Perdido 4', body: 'b', tag: 't4', url: '/upa' }, { id: 5, title: 'Aviso 5', body: 'b', tag: 't5', url: '/upa' }]
    const { push, registration, fetch, guardado } = carregarSwComPendentes({ visto: 2, lista })
    await push(ESSENCIAL(5))
    const titulos = registration.showNotification.mock.calls.map((c) => c[0])
    expect(titulos).toEqual(['Aviso 5', 'Perdido 3', 'Perdido 4'])
    const corpo = JSON.parse(fetch.mock.calls[0][1].body)
    expect(corpo).toEqual({ p_endpoint: 'https://push/x', p_auth: 'seg', p_desde: 2 })
    expect(fetch.mock.calls[0][0]).toBe('https://proj.supabase.co/rest/v1/rpc/avisos_pendentes')
    expect(guardado.valor).toBe('5')
  })

  it('aviso que já apareceu pela busca: troca em silêncio, sem tocar de novo', async () => {
    const { push, registration } = carregarSwComPendentes({ visto: 7 })
    await push(ESSENCIAL(6))
    const opcoes = registration.showNotification.mock.calls[0][1]
    expect(opcoes.silent).toBe(true)
    expect(opcoes.renotify).toBe(false)
    expect(opcoes).not.toHaveProperty('vibrate')
  })

  it('falha na busca: não avança o visto (o próximo push tenta de novo)', async () => {
    const { push, guardado } = carregarSwComPendentes({ visto: 2, ok: false })
    await push(ESSENCIAL(5))
    expect(guardado.valor).toBe('2')
  })
})

