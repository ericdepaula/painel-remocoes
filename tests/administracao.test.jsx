// Testes da tela de Administração: competências, interruptor de config, destinos e exportação.
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { vi } from 'vitest'

vi.mock('../src/data/supabase.js', () => ({ supabase: {} }))
vi.mock('../src/data/api.js', () => ({
  fecharCompetencia: vi.fn().mockResolvedValue({}),
  reabrirCompetencia: vi.fn().mockResolvedValue({}),
  atualizarConfig: vi.fn().mockResolvedValue({}),
  listarCompetencias: vi.fn().mockResolvedValue([{ mes: '2026-11', fechada: true }, { mes: '2026-12', fechada: false }]),
  adicionarDestino: vi.fn().mockResolvedValue({}),
  alternarDestino: vi.fn().mockResolvedValue({}),
  buscarSolicitacoesDoMes: vi.fn().mockResolvedValue([{ id: 'REM-1', iot: true }]),
  listarHistoricoDoMes: vi.fn().mockResolvedValue([]),
}))
import * as api from '../src/data/api.js'
import Administracao from '../src/ui/Administracao.jsx'

const config = { gestao_edita_prestador: true }
const destinos = [{ id: 1, nome: 'Hosp A', ativo: true }]
const recarregar = vi.fn()
const montar = () => render(<Administracao config={config} destinos={destinos} recarregar={recarregar} />)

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

test('desligar o interruptor grava a config', async () => {
  montar()
  fireEvent.click(screen.getByRole('checkbox', { name: /Gestão preenche campos do prestador/ }))
  await waitFor(() => expect(api.atualizarConfig).toHaveBeenCalledWith({ gestao_edita_prestador: false }))
  await waitFor(() => expect(recarregar).toHaveBeenCalled())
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
  expect(screen.getByText(/Só fecha sem solicitação "Nova" ou "Em andamento"/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar fechamento' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(msg)
  expect(screen.getByRole('button', { name: 'Confirmar fechamento' })).toBeInTheDocument()
})
