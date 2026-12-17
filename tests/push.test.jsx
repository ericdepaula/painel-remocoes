// Testes do Web Push no botão "Ativar alertas"/"Ativar notificações" (spec 5.5 e notificações para todos
// os perfis): inscrição gravada pela RPC registrar_push, com o modo do aparelho, com permissão concedida; sem PushManager nada quebra; aviso do iPhone fora do modo app;
// inscrição com outra chave VAPID é refeita; re-sincronização ao abrir; avisos de negado/indisponível.
import { render, screen, fireEvent, act } from '@testing-library/react'
import { vi } from 'vitest'

const rpc = vi.fn()
vi.mock('../src/data/supabase.js', () => ({ supabase: { rpc: (...a) => rpc(...a) } }))
import AtivarAlertas from '../src/ui/AtivarAlertas.jsx'
import { reduzirAoEssencial } from '../src/data/push.js'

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
  rpc.mockReset().mockResolvedValue({ error: null })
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
  render(<AtivarAlertas perfil="prestador" onAtivado={onAtivado} />)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ativar alertas' })) })
  expect(onAtivado).toHaveBeenCalled()
  expect(Notification.requestPermission).toHaveBeenCalled()
  expect(pm.subscribe).toHaveBeenCalledWith(expect.objectContaining({ userVisibleOnly: true }))
  const chave = pm.subscribe.mock.calls[0][0].applicationServerKey
  expect(chave).toBeInstanceOf(Uint8Array)
  expect(chave.length).toBe(65)
  expect(rpc).toHaveBeenCalledWith('registrar_push',
    { p_endpoint: 'https://push.exemplo/abc', p_p256dh: 'P256', p_auth: 'AUTH', p_modo: 'todas' })
})

test('permissão negada: não inscreve nem grava, e o som continua ativado', async () => {
  const pm = simularPush({ permissao: 'denied' })
  render(<AtivarAlertas perfil="prestador" />)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ativar alertas' })) })
  expect(pm.subscribe).not.toHaveBeenCalled()
  expect(rpc).not.toHaveBeenCalled()
  expect(localStorage.getItem('remocoes-alertas')).toBe('on')
})

test('sem PushManager (jsdom/navegador antigo): ativar alertas não quebra', async () => {
  const onAtivado = vi.fn()
  render(<AtivarAlertas perfil="prestador" onAtivado={onAtivado} />)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ativar alertas' })) })
  expect(onAtivado).toHaveBeenCalled()
  expect(localStorage.getItem('remocoes-alertas')).toBe('on')
  expect(rpc).not.toHaveBeenCalled()
})

test('falha na inscrição não derruba a ativação do som', async () => {
  const pm = simularPush()
  pm.subscribe.mockRejectedValue(new Error('push service indisponível'))
  const erro = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const onAtivado = vi.fn()
  render(<AtivarAlertas perfil="prestador" onAtivado={onAtivado} />)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ativar alertas' })) })
  expect(onAtivado).toHaveBeenCalled()
  expect(localStorage.getItem('remocoes-alertas')).toBe('on')
  erro.mockRestore()
})

test('iPhone fora do modo app: mostra como receber notificações', () => {
  setUA('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1')
  render(<AtivarAlertas perfil="prestador" />)
  expect(screen.getByText('No iPhone, adicione este painel à tela de início para receber notificações.')).toBeInTheDocument()
})

test('fora do iPhone: sem o aviso', () => {
  render(<AtivarAlertas perfil="prestador" />)
  expect(screen.queryByText(/No iPhone/)).toBeNull()
})

test('inscrição existente com outra chave VAPID: cancela e inscreve de novo', async () => {
  const antiga = {
    options: { applicationServerKey: new Uint8Array(65).fill(7).buffer },
    unsubscribe: vi.fn().mockResolvedValue(true),
    toJSON: () => ({ endpoint: 'https://push.exemplo/velha', keys: { p256dh: 'X', auth: 'Y' } }),
  }
  const pm = simularPush({ existente: antiga })
  render(<AtivarAlertas perfil="prestador" />)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ativar alertas' })) })
  expect(antiga.unsubscribe).toHaveBeenCalled()
  expect(pm.subscribe).toHaveBeenCalled()
  expect(rpc).toHaveBeenCalledWith('registrar_push', expect.objectContaining({ p_endpoint: 'https://push.exemplo/abc' }))
})

test('inscrição existente com a mesma chave: reaproveita', async () => {
  const atual = {
    options: { applicationServerKey: bytesDaChave(CHAVE).buffer },
    unsubscribe: vi.fn(),
    toJSON: () => ({ endpoint: 'https://push.exemplo/atual', keys: { p256dh: 'P', auth: 'A' } }),
  }
  const pm = simularPush({ existente: atual })
  render(<AtivarAlertas perfil="prestador" />)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ativar alertas' })) })
  expect(atual.unsubscribe).not.toHaveBeenCalled()
  expect(pm.subscribe).not.toHaveBeenCalled()
  expect(rpc).toHaveBeenCalledWith('registrar_push', { p_endpoint: 'https://push.exemplo/atual', p_p256dh: 'P', p_auth: 'A', p_modo: 'todas' })
})

test('ao abrir com permissão já concedida: regrava a inscrição sem clique e sem pedir permissão', async () => {
  simularPush({ estado: 'granted' })
  await act(async () => { render(<AtivarAlertas perfil="prestador" />) })
  expect(Notification.requestPermission).not.toHaveBeenCalled()
  expect(rpc).toHaveBeenCalledWith('registrar_push', { p_endpoint: 'https://push.exemplo/abc', p_p256dh: 'P256', p_auth: 'AUTH', p_modo: 'todas' })
})

test('ao abrir com permissão ainda não decidida: não inscreve sozinho', async () => {
  const pm = simularPush()
  await act(async () => { render(<AtivarAlertas perfil="prestador" />) })
  expect(pm.subscribe).not.toHaveBeenCalled()
  expect(rpc).not.toHaveBeenCalled()
})

test('permissão bloqueada: mostra como liberar', () => {
  simularPush({ estado: 'denied' })
  render(<AtivarAlertas perfil="prestador" />)
  expect(screen.getByText('Notificações no celular bloqueadas — libere nas configurações do navegador.')).toBeInTheDocument()
})

test('permissão negada no clique: mostra como liberar', async () => {
  simularPush({ permissao: 'denied' })
  render(<AtivarAlertas perfil="prestador" />)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ativar alertas' })) })
  expect(screen.getByText(/Notificações no celular bloqueadas/)).toBeInTheDocument()
})

test('navegador sem push: avisa após o clique', async () => {
  render(<AtivarAlertas perfil="prestador" />)
  expect(screen.queryByText('Este navegador não recebe notificações.')).toBeNull()
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ativar alertas' })) })
  expect(screen.getByText('Este navegador não recebe notificações.')).toBeInTheDocument()
})

const REG = (modo) => ({ p_endpoint: 'https://push.exemplo/abc', p_p256dh: 'P256', p_auth: 'AUTH', p_modo: modo })

test('gestão: "Ativar notificações" inscreve em modo essencial e não liga o som', async () => {
  simularPush()
  const onAtivado = vi.fn()
  render(<AtivarAlertas perfil="gestao" onAtivado={onAtivado} />)
  expect(screen.queryByRole('button', { name: 'Ativar alertas' })).toBeNull()
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ativar notificações' })) })
  expect(rpc).toHaveBeenCalledWith('registrar_push', REG('essencial'))
  expect(localStorage.getItem('remocoes-alertas')).toBeNull()
  expect(screen.getByRole('combobox', { name: 'Notificações' })).toHaveValue('essencial')
  expect(screen.queryByRole('button', { name: 'Ativar notificações' })).toBeNull()
})

test('UPA: "Ativar notificações" inscreve em modo todas', async () => {
  simularPush()
  render(<AtivarAlertas perfil="upa" />)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ativar notificações' })) })
  expect(rpc).toHaveBeenCalledWith('registrar_push', REG('todas'))
  expect(localStorage.getItem('remocoes-alertas')).toBeNull()
})

test('trocar o seletor re-inscreve com o novo modo e o guarda no aparelho', async () => {
  simularPush({ estado: 'granted' })
  await act(async () => { render(<AtivarAlertas perfil="gestao" />) })
  rpc.mockClear()
  await act(async () => { fireEvent.change(screen.getByRole('combobox', { name: 'Notificações' }), { target: { value: 'todas' } }) })
  expect(rpc).toHaveBeenCalledWith('registrar_push', REG('todas'))
  expect(localStorage.getItem('remocoes-push-modo-gestao')).toBe('todas')
  await act(async () => { fireEvent.change(screen.getByRole('combobox', { name: 'Notificações' }), { target: { value: 'essencial' } }) })
  expect(rpc).toHaveBeenLastCalledWith('registrar_push', REG('essencial'))
  expect(localStorage.getItem('remocoes-push-modo-gestao')).toBe('essencial')
})

test('permissão já concedida: gestão vê o seletor, sem o botão', async () => {
  simularPush({ estado: 'granted' })
  await act(async () => { render(<AtivarAlertas perfil="gestao" />) })
  expect(screen.queryByRole('button', { name: 'Ativar notificações' })).toBeNull()
  const sel = screen.getByRole('combobox', { name: 'Notificações' })
  expect(sel).toHaveValue('essencial')
  expect(screen.getByRole('option', { name: 'Todas as alterações' })).toHaveValue('todas')
  expect(screen.getByRole('option', { name: 'Só o essencial' })).toHaveValue('essencial')
})

test('reabrir com modo salvo diferente do padrão: resincroniza com o modo salvo', async () => {
  localStorage.setItem('remocoes-push-modo-gestao', 'todas')
  simularPush({ estado: 'granted' })
  await act(async () => { render(<AtivarAlertas perfil="gestao" />) })
  expect(rpc).toHaveBeenCalledWith('registrar_push', REG('todas'))
  expect(screen.getByRole('combobox', { name: 'Notificações' })).toHaveValue('todas')
})

test('prestador inscrito também vê o seletor', async () => {
  simularPush()
  render(<AtivarAlertas perfil="prestador" />)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ativar alertas' })) })
  expect(screen.getByRole('combobox', { name: 'Notificações' })).toHaveValue('todas')
})

test('falha da RPC ao trocar o seletor: volta ao valor anterior e não grava o modo', async () => {
  simularPush({ estado: 'granted' })
  await act(async () => { render(<AtivarAlertas perfil="gestao" />) })
  const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {})
  rpc.mockResolvedValue({ error: { message: 'falhou' } })
  localStorage.removeItem('remocoes-push-modo-gestao')
  await act(async () => { fireEvent.change(screen.getByRole('combobox', { name: 'Notificações' }), { target: { value: 'todas' } }) })
  expect(screen.getByRole('combobox', { name: 'Notificações' })).toHaveValue('essencial')
  expect(localStorage.getItem('remocoes-push-modo-gestao')).toBeNull()
  aviso.mockRestore()
})

test('permissão revogada ao trocar o seletor: volta ao valor anterior e avisa', async () => {
  simularPush({ estado: 'granted' })
  await act(async () => { render(<AtivarAlertas perfil="gestao" />) })
  Notification.permission = 'denied'
  await act(async () => { fireEvent.change(screen.getByRole('combobox', { name: 'Notificações' }), { target: { value: 'todas' } }) })
  expect(screen.getByText(/Notificações no celular bloqueadas/)).toBeInTheDocument()
  expect(localStorage.getItem('remocoes-push-modo-gestao')).toBe('essencial')
})

test('celular compartilhado: modo salvo da gestão não vale para o prestador', async () => {
  localStorage.setItem('remocoes-push-modo-gestao', 'essencial')
  simularPush({ estado: 'granted' })
  await act(async () => { render(<AtivarAlertas perfil="prestador" />) })
  expect(rpc).toHaveBeenCalledWith('registrar_push', REG('todas'))
  expect(screen.getByRole('combobox', { name: 'Notificações' })).toHaveValue('todas')
})

test.each(['upa', 'gestao'])('%s nunca cria AudioContext (ativação só de push, sem som)', async (perfil) => {
  const criar = vi.fn()
  vi.stubGlobal('AudioContext', function AudioContext() { criar() })
  simularPush({ estado: 'granted' })
  await act(async () => { render(<AtivarAlertas perfil={perfil} />) })
  expect(screen.getByRole('combobox', { name: 'Notificações' })).toBeInTheDocument()
  expect(criar).not.toHaveBeenCalled()
  vi.unstubAllGlobals()
})

test('falha da RPC ao ativar: avisa na tela e não mostra o seletor', async () => {
  simularPush()
  rpc.mockResolvedValue({ error: new Error('rede') })
  const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {})
  render(<AtivarAlertas perfil="upa" />)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ativar notificações' })) })
  expect(screen.getByText(/Não foi possível ativar as notificações/)).toBeInTheDocument()
  expect(screen.queryByRole('combobox', { name: 'Notificações' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Ativar notificações' })).toBeInTheDocument()
  aviso.mockRestore()
})

test('falha na re-sincronização ao abrir: avisa e esconde o seletor', async () => {
  simularPush({ estado: 'granted' })
  rpc.mockResolvedValue({ error: new Error('rede') })
  const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {})
  await act(async () => { render(<AtivarAlertas perfil="gestao" />) })
  expect(screen.getByText(/Não foi possível ativar as notificações/)).toBeInTheDocument()
  expect(screen.queryByRole('combobox', { name: 'Notificações' })).not.toBeInTheDocument()
  aviso.mockRestore()
})

test('prestador com som ativo e falha no push: "Tentar de novo" refaz a inscrição', async () => {
  simularPush({ estado: 'granted' })
  localStorage.setItem('remocoes-alertas', 'on')
  rpc.mockResolvedValueOnce({ error: new Error('rede') })
  const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {})
  await act(async () => { render(<AtivarAlertas perfil="prestador" />) })
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' })) })
  expect(rpc).toHaveBeenCalledTimes(2)
  expect(screen.queryByText(/Não foi possível ativar/)).not.toBeInTheDocument()
  expect(screen.getByRole('combobox', { name: 'Notificações' })).toBeInTheDocument()
  aviso.mockRestore()
})

test('ao sair: regrava a inscrição em modo essencial sem mudar o modo salvo do perfil', async () => {
  simularPush({ estado: 'granted' })
  localStorage.setItem('remocoes-push-modo-upa', 'todas')
  await reduzirAoEssencial()
  expect(rpc).toHaveBeenCalledWith('registrar_push', expect.objectContaining({ p_modo: 'essencial' }))
  expect(localStorage.getItem('remocoes-push-modo-upa')).toBe('todas')
})

test('ao sair sem permissão de notificação: não chama o servidor', async () => {
  simularPush({ estado: 'default' })
  await reduzirAoEssencial()
  expect(rpc).not.toHaveBeenCalled()
})
