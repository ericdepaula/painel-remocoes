// "Exportar" no menu da conta: só o prestador vê; baixa as solicitações do mês escolhido.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { vi } from 'vitest'

const api = vi.hoisted(() => ({ buscarSolicitacoesDoMes: vi.fn(async () => [{ id: 'REM-1', nome: 'Ana', destino_id: 1 }]) }))
const csv = vi.hoisted(() => ({ baixarCSV: vi.fn() }))
vi.mock('../src/data/supabase.js', () => ({ supabase: {} }))
vi.mock('../src/data/api.js', () => api)
vi.mock('../src/lib/csv.js', async (orig) => ({ ...(await orig()), baixarCSV: csv.baixarCSV }))
vi.mock('../src/data/useSolicitacoes.js', () => ({
  useSolicitacoes: () => ({ lista: [], config: null, destinos: [{ id: 1, nome: 'Hospital X' }], recarregar: vi.fn() }),
}))
vi.mock('../src/ui/Notificacoes.jsx', () => ({ default: () => null }))
vi.mock('../src/data/auth.jsx', () => ({ useAuth: () => ({ sair: vi.fn() }) }))
vi.mock('../src/ui/AtivarAlertas.jsx', () => ({ default: () => null, alertasAtivos: () => false }))
vi.mock('../src/ui/useAlertaSonoro.js', () => ({ useAlertaSonoro: () => {} }))
vi.mock('../src/ui/Painel.jsx', () => ({ default: () => <p>lista</p> }))
const { default: Layout } = await import('../src/ui/Layout.jsx')

test('prestador baixa as solicitações do mês pelo menu; UPA e gestão não têm o item', async () => {
  const { unmount } = render(<Layout perfil="prestador" />)
  fireEvent.change(screen.getByLabelText('Mês'), { target: { value: '2026-11' } })
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Solicitações (CSV)', hidden: true })) })
  expect(api.buscarSolicitacoesDoMes).toHaveBeenCalledWith('2026-11')
  const [arquivo, texto] = csv.baixarCSV.mock.calls[0]
  expect(arquivo).toBe('remocoes-2026-11.csv')
  expect(texto).toContain('Hospital X')
  unmount()
  for (const perfil of ['upa', 'gestao']) {
    const r = render(<Layout perfil={perfil} />)
    expect(screen.queryByRole('button', { name: 'Solicitações (CSV)', hidden: true })).toBeNull()
    r.unmount()
  }
})
