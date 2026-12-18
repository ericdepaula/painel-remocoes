// Conta com nome (perfis.nome, migration 0013): o painel não pede "Seu nome" e assina com o nome da conta.
// Conta sem nome continua com "Seu nome" (coberto em formulario/administracao/painel.test).
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { vi, beforeEach } from 'vitest'

vi.mock('../src/data/supabase.js', () => ({ supabase: {} }))
vi.mock('../src/data/auth.jsx', () => ({ useAuth: () => ({ perfil: 'gestao', nomeConta: 'Ana Souza' }) }))
vi.mock('../src/data/api.js', () => ({
  criarSolicitacao: vi.fn(async (c) => ({ id: 'REM-NOVO', ...c })),
  atualizarSolicitacao: vi.fn(async (id, a) => ({ id, ...a })),
  reabrirSolicitacao: vi.fn(async () => ({})),
  buscarHistorico: vi.fn(async () => []),
  fecharCompetencia: vi.fn().mockResolvedValue({}),
  reabrirCompetencia: vi.fn().mockResolvedValue({}),
  listarCompetencias: vi.fn().mockResolvedValue([{ mes: '2026-12', fechada: false }]),
  adicionarDestino: vi.fn(), alternarDestino: vi.fn(),
  buscarSolicitacoesDoMes: vi.fn(), listarHistoricoDoMes: vi.fn(),
}))
import * as api from '../src/data/api.js'
import Formulario from '../src/ui/Formulario.jsx'
import Administracao from '../src/ui/Administracao.jsx'

const sol = { id: 'REM-1', nome: 'Maria', tipo: 'Transferência', destino_id: 1, h_cham: '2026-12-14T12:00:00Z', desf: 'Em andamento', campos_gestao: [], finalizado_em: null }

beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); localStorage.setItem('remocoes-nome', 'Digitado antes') })

test('formulário: sem campo "Seu nome", mostra a conta e assina com o nome dela', async () => {
  const { container } = render(<Formulario perfil="upa" config={{}} destinos={[{ id: 1, nome: 'H', ativo: true }]} solicitacao={sol} onSalvo={vi.fn()} />)
  expect(container.querySelector('[name=seu_nome]')).toBeNull()
  expect(screen.getByText('Ana Souza')).toBeInTheDocument()
  fireEvent.change(container.querySelector('[name=hd]'), { target: { value: 'AVC' } })
  fireEvent.click(screen.getByRole('button', { name: /Salvar/ }))
  await waitFor(() => expect(api.atualizarSolicitacao).toHaveBeenCalled())
  expect(api.atualizarSolicitacao.mock.calls[0][2]).toBe('Ana Souza')
})

test('administração: sem "Seu nome", fecha a competência com o nome da conta', async () => {
  render(<Administracao destinos={[]} recarregar={vi.fn()} />)
  expect(screen.queryByLabelText(/Seu nome/)).toBeNull()
  expect(screen.getByText('Ana Souza')).toBeInTheDocument()
  fireEvent.click(await screen.findByRole('button', { name: 'Fechar competência 2026-12' }))
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar fechamento' }))
  await waitFor(() => expect(api.fecharCompetencia).toHaveBeenCalledWith('2026-12', 'Ana Souza'))
})
