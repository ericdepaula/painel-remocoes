// Testes da tela de Administração: competências, destinos e exportação.
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react'
import { vi } from 'vitest'

vi.mock('../src/data/supabase.js', () => ({ supabase: {} }))
vi.mock('../src/data/api.js', () => ({
  fecharCompetencia: vi.fn().mockResolvedValue({}),
  reabrirCompetencia: vi.fn().mockResolvedValue({}),
  listarCompetencias: vi.fn().mockResolvedValue([{ mes: '2026-11', fechada: true }, { mes: '2026-12', fechada: false }]),
  adicionarDestino: vi.fn().mockResolvedValue({}),
  alternarDestino: vi.fn().mockResolvedValue({}),
  buscarSolicitacoesDoMes: vi.fn().mockResolvedValue([{ id: 'REM-1', iot: true }]),
  listarHistoricoDoMes: vi.fn().mockResolvedValue([]),
}))
import * as api from '../src/data/api.js'
import Administracao from '../src/ui/Administracao.jsx'
import Popups from '../src/ui/Popups.jsx'

const destinos = [{ id: 1, nome: 'Hosp A', ativo: true }]
const recarregar = vi.fn()
const montar = () => render(<><Administracao destinos={destinos} recarregar={recarregar} /><Popups /></>)

beforeEach(() => { localStorage.clear(); localStorage.setItem('remocoes-nome', 'Gil'); vi.clearAllMocks() })

test('Reabrir sem motivo não chama a API', async () => {
  montar()
  fireEvent.click(await screen.findByRole('button', { name: 'Reabrir 2026-11' }))
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar reabertura' }))
  expect(api.reabrirCompetencia).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'erro de digitação' } })
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar reabertura' }))
  await waitFor(() => expect(api.reabrirCompetencia).toHaveBeenCalledWith('2026-11', 'erro de digitação', 'Gil'))
})

test('Fechar competência pede confirmação inline', async () => {
  montar()
  fireEvent.click(await screen.findByRole('button', { name: 'Fechar competência 2026-12' }))
  expect(screen.getByText('Depois de fechada, nenhuma solicitação deste mês poderá ser alterada.')).toBeTruthy()
  expect(api.fecharCompetencia).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar fechamento' }))
  await waitFor(() => expect(api.fecharCompetencia).toHaveBeenCalledWith('2026-12', 'Gil'))
})

test('sem nome bloqueia a ação', async () => {
  localStorage.clear()
  montar()
  fireEvent.click(await screen.findByRole('button', { name: 'Fechar competência 2026-12' }))
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar fechamento' }))
  expect(api.fecharCompetencia).not.toHaveBeenCalled()
  expect(screen.getByText(/Informe "Seu nome"/)).toBeTruthy()
})

test('não oferece a opção "gestão preenche campos do prestador" (só se muda no banco)', async () => {
  montar()
  await screen.findByRole('button', { name: 'Reabrir 2026-11' })
  expect(screen.queryByRole('checkbox')).toBeNull()
  expect(screen.queryByText(/campos do prestador/)).toBeNull()
})

test('destinos: adicionar e desativar', async () => {
  montar()
  fireEvent.change(screen.getByLabelText('Novo destino'), { target: { value: ' Hosp B ' } })
  fireEvent.click(screen.getByRole('button', { name: 'Adicionar destino' }))
  await waitFor(() => expect(api.adicionarDestino).toHaveBeenCalledWith('Hosp B'))
  fireEvent.click(screen.getByRole('button', { name: 'Desativar Hosp A' }))
  await waitFor(() => expect(api.alternarDestino).toHaveBeenCalledWith(1, false))
})

test('fechar recusado pelo banco (solicitação em andamento) mostra a mensagem', async () => {
  const msg = 'Não é possível fechar 2026-12: há 1 solicitação(ões) em andamento (REM-20261231-01). Registre o desfecho (concluída, negada ou cancelada) antes de fechar.'
  api.fecharCompetencia.mockRejectedValueOnce(new Error(msg))
  montar()
  fireEvent.click(await screen.findByRole('button', { name: 'Fechar competência 2026-12' }))
  expect(screen.getByText(/Só fecha sem solicitação "Nova", "Em andamento" ou "Retornando à unidade"/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar fechamento' }))
  expect(await screen.findByText(msg)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Confirmar fechamento' })).toBeInTheDocument()
})

test('clique duplo em Confirmar fechamento chama a API uma vez e trava os botões', async () => {
  let responde
  api.fecharCompetencia.mockImplementationOnce(() => new Promise((r) => { responde = r }))
  montar()
  fireEvent.click(await screen.findByRole('button', { name: 'Fechar competência 2026-12' }))
  const b = screen.getByRole('button', { name: 'Confirmar fechamento' })
  fireEvent.click(b); fireEvent.click(b)
  expect(api.fecharCompetencia).toHaveBeenCalledTimes(1)
  expect(b).toBeDisabled()
  expect(b).toHaveTextContent('Aguarde…')
  await act(async () => { responde({}) })
  expect(screen.getByRole('button', { name: 'Adicionar destino' })).toBeEnabled()
})
