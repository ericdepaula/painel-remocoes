// T9: desbloqueio do som no celular — toque (touchend) e clique retomam o AudioContext, e o estado
// 'interrupted' do iOS (após ligação, por exemplo) é tratado como 'suspended'.
import { render, screen, fireEvent, renderHook } from '@testing-library/react'
import { vi } from 'vitest'

vi.mock('../src/data/supabase.js', () => ({ supabase: {} }))
vi.mock('../src/data/push.js', () => ({
  inscreverPush: vi.fn().mockResolvedValue('ok'), iosForaDoApp: () => false, modoSalvo: () => 'todas', situacaoPush: () => 'indisponivel',
}))

function contexto(state) {
  const no = () => ({ connect: (x) => x, frequency: {}, gain: {}, start() {}, stop() {} })
  const resume = vi.fn().mockResolvedValue(undefined)
  globalThis.AudioContext = class {
    state = state; resume = resume; currentTime = 0; destination = {}
    addEventListener() {}; removeEventListener() {}; createOscillator = no; createGain = no
  }
  return resume
}

beforeEach(() => { vi.resetModules(); localStorage.clear(); localStorage.setItem('remocoes-alertas', 'on') })
afterEach(() => { delete globalThis.AudioContext })

test.each([
  ['suspended', 'touchEnd'],
  ['suspended', 'click'],
  ['interrupted', 'touchEnd'],
  ['interrupted', 'pointerDown'],
])('estado %s: %s em qualquer lugar retoma o som', async (estado, evento) => {
  const resume = contexto(estado)
  const { default: AtivarAlertas } = await import('../src/ui/AtivarAlertas.jsx')
  render(<AtivarAlertas perfil="prestador" />)
  expect(screen.getByRole('button', { name: 'Clique para ativar o som' })).toBeInTheDocument()
  fireEvent[evento](document.body)
  expect(resume).toHaveBeenCalled()
})

test("bipe com o AudioContext 'interrupted' tenta retomar", async () => {
  const resume = contexto('interrupted')
  const { useAlertaSonoro } = await import('../src/ui/useAlertaSonoro.js')
  renderHook(() => useAlertaSonoro({ ativo: true, pendentes: 1, critico: false }))
  expect(resume).toHaveBeenCalled()
})
