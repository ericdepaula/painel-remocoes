// Testes do Web Push no botão "Ativar alertas" (spec 5.5): inscrição gravada em push_inscricoes
// com permissão concedida; sem PushManager nada quebra; aviso do iPhone fora do modo app;
// inscrição com outra chave VAPID é refeita; re-sincronização ao abrir; avisos de negado/indisponível.
import { render, screen, fireEvent, act } from '@testing-library/react'
import { vi } from 'vitest'

const upsert = vi.fn()
const from = vi.fn(() => ({ upsert }))
vi.mock('../src/data/supabase.js', () => ({ supabase: { from: (...a) => from(...a) } }))
import AtivarAlertas from '../src/ui/AtivarAlertas.jsx'

const UA_ORIGINAL = navigator.userAgent
const CHAVE = 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U'

const bytesDaChave = (b64url) => Uint8Array.from(atob(b64url.replace(/-/g, '+').replace(/_/g, '/') + '='), (c) => c.charCodeAt(0))

function simularPush({ permissao = 'granted', estado = 'default', existente = null } = {}) {
  const sub = {
    toJSON: () => ({ endpoint: 'https://push.exemplo/abc', keys: { p256dh: 'P256', auth: 'AUTH' } }),
  }
  const pushManager = { getSubscription: vi.fn().mockResolvedValue(existente), subscribe: vi.fn().mockResolvedValue(sub) }
  globalThis.PushManager = function PushManager() {}
  globalThis.Notification = { permission: estado, requestPermission: vi.fn().mockResolvedValue(permissao) }
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true, value: { ready: Promise.resolve({ pushManager }) },
  })
  return pushManager
}

function setUA(ua) {
  Object.defineProperty(navigator, 'userAgent', { configurable: true, get: () => ua })
}

beforeEach(() => {
  localStorage.clear()
  upsert.mockReset().mockResolvedValue({ error: null })
  from.mockClear()
  vi.stubEnv('VITE_VAPID_PUBLIC_KEY', CHAVE)
})
afterEach(() => {
  delete globalThis.PushManager
  delete globalThis.Notification
  delete navigator.serviceWorker
  setUA(UA_ORIGINAL)
  vi.unstubAllEnvs()
})

test('permissão concedida: inscreve e grava a inscrição em push_inscricoes', async () => {
  const pm = simularPush()
  const onAtivado = vi.fn()
  render(<AtivarAlertas onAtivado={onAtivado} />)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ativar alertas' })) })
  expect(onAtivado).toHaveBeenCalled()
  expect(Notification.requestPermission).toHaveBeenCalled()
  expect(pm.subscribe).toHaveBeenCalledWith(expect.objectContaining({ userVisibleOnly: true }))
  const chave = pm.subscribe.mock.calls[0][0].applicationServerKey
  expect(chave).toBeInstanceOf(Uint8Array)
  expect(chave.length).toBe(65)
  expect(from).toHaveBeenCalledWith('push_inscricoes')
  expect(upsert).toHaveBeenCalledWith(
    { endpoint: 'https://push.exemplo/abc', p256dh: 'P256', auth: 'AUTH' },
    expect.objectContaining({ onConflict: 'endpoint' }),
  )
})

test('permissão negada: não inscreve nem grava, e o som continua ativado', async () => {
  const pm = simularPush({ permissao: 'denied' })
  render(<AtivarAlertas />)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ativar alertas' })) })
  expect(pm.subscribe).not.toHaveBeenCalled()
  expect(upsert).not.toHaveBeenCalled()
  expect(localStorage.getItem('remocoes-alertas')).toBe('on')
})

test('sem PushManager (jsdom/navegador antigo): ativar alertas não quebra', async () => {
  const onAtivado = vi.fn()
  render(<AtivarAlertas onAtivado={onAtivado} />)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ativar alertas' })) })
  expect(onAtivado).toHaveBeenCalled()
  expect(localStorage.getItem('remocoes-alertas')).toBe('on')
  expect(upsert).not.toHaveBeenCalled()
})

test('falha na inscrição não derruba a ativação do som', async () => {
  const pm = simularPush()
  pm.subscribe.mockRejectedValue(new Error('push service indisponível'))
  const erro = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const onAtivado = vi.fn()
  render(<AtivarAlertas onAtivado={onAtivado} />)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ativar alertas' })) })
  expect(onAtivado).toHaveBeenCalled()
  expect(localStorage.getItem('remocoes-alertas')).toBe('on')
  erro.mockRestore()
})

test('iPhone fora do modo app: mostra como receber notificações', () => {
  setUA('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1')
  render(<AtivarAlertas />)
  expect(screen.getByText('No iPhone, adicione este painel à tela de início para receber notificações.')).toBeInTheDocument()
})

test('fora do iPhone: sem o aviso', () => {
  render(<AtivarAlertas />)
  expect(screen.queryByText(/No iPhone/)).toBeNull()
})

test('inscrição existente com outra chave VAPID: cancela e inscreve de novo', async () => {
  const antiga = {
    options: { applicationServerKey: new Uint8Array(65).fill(7).buffer },
    unsubscribe: vi.fn().mockResolvedValue(true),
    toJSON: () => ({ endpoint: 'https://push.exemplo/velha', keys: { p256dh: 'X', auth: 'Y' } }),
  }
  const pm = simularPush({ existente: antiga })
  render(<AtivarAlertas />)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ativar alertas' })) })
  expect(antiga.unsubscribe).toHaveBeenCalled()
  expect(pm.subscribe).toHaveBeenCalled()
  expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ endpoint: 'https://push.exemplo/abc' }), expect.anything())
})

test('inscrição existente com a mesma chave: reaproveita', async () => {
  const atual = {
    options: { applicationServerKey: bytesDaChave(CHAVE).buffer },
    unsubscribe: vi.fn(),
    toJSON: () => ({ endpoint: 'https://push.exemplo/atual', keys: { p256dh: 'P', auth: 'A' } }),
  }
  const pm = simularPush({ existente: atual })
  render(<AtivarAlertas />)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ativar alertas' })) })
  expect(atual.unsubscribe).not.toHaveBeenCalled()
  expect(pm.subscribe).not.toHaveBeenCalled()
  expect(upsert).toHaveBeenCalledWith({ endpoint: 'https://push.exemplo/atual', p256dh: 'P', auth: 'A' }, expect.anything())
})

test('ao abrir com permissão já concedida: regrava a inscrição sem clique e sem pedir permissão', async () => {
  simularPush({ estado: 'granted' })
  await act(async () => { render(<AtivarAlertas />) })
  expect(Notification.requestPermission).not.toHaveBeenCalled()
  expect(upsert).toHaveBeenCalledWith({ endpoint: 'https://push.exemplo/abc', p256dh: 'P256', auth: 'AUTH' }, expect.anything())
})

test('ao abrir com permissão ainda não decidida: não inscreve sozinho', async () => {
  const pm = simularPush()
  await act(async () => { render(<AtivarAlertas />) })
  expect(pm.subscribe).not.toHaveBeenCalled()
  expect(upsert).not.toHaveBeenCalled()
})

test('permissão bloqueada: mostra como liberar', () => {
  simularPush({ estado: 'denied' })
  render(<AtivarAlertas />)
  expect(screen.getByText('Notificações no celular bloqueadas — libere nas configurações do navegador.')).toBeInTheDocument()
})

test('permissão negada no clique: mostra como liberar', async () => {
  simularPush({ permissao: 'denied' })
  render(<AtivarAlertas />)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ativar alertas' })) })
  expect(screen.getByText(/Notificações no celular bloqueadas/)).toBeInTheDocument()
})

test('navegador sem push: avisa após o clique', async () => {
  render(<AtivarAlertas />)
  expect(screen.queryByText('Este navegador não recebe notificações.')).toBeNull()
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ativar alertas' })) })
  expect(screen.getByText('Este navegador não recebe notificações.')).toBeInTheDocument()
})
