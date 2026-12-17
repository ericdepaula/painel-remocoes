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

  it('essencial com fixa: false vibra e renotifica, mas não exige interação', async () => {
    const { opcoes } = await dispararPush({ title: 'Finalizada', body: 'x', tag: 'sol-4', discreta: false, fixa: false, url: '/' })
    expect(opcoes.requireInteraction).toBe(false)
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
