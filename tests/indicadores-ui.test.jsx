// Testes das telas Indicadores e Atrasos (franquia em trajetos, atraso de 2h10, CSV).
// As telas buscam a competência inteira no banco (paginado) e sobrepõem a lista do painel (tempo real).
import { render, screen, fireEvent } from '@testing-library/react'
import { vi } from 'vitest'

vi.mock('../src/data/api.js', () => ({ buscarSolicitacoesDoMes: vi.fn(), buscarChegadasDoMes: vi.fn(), franquiaDoMes: vi.fn() }))
import { buscarSolicitacoesDoMes, buscarChegadasDoMes, franquiaDoMes } from '../src/data/api.js'
import Indicadores from '../src/ui/Indicadores.jsx'
import Atrasos from '../src/ui/Atrasos.jsx'

const AGORA = new Date('2026-12-14T15:00:00Z')
const config = { franquia: 2, limite_atraso_min: 120, limite_vaga_zero_min: 30, limite_vaga_uti_min: 60, limite_confirmacao_min: 5 }
const base = { desf: 'Concluída – paciente entregue no destino', nome: 'Maria', competencia: '2026-12' }

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] }).setSystemTime(AGORA)
  buscarSolicitacoesDoMes.mockReset().mockResolvedValue([])
  buscarChegadasDoMes.mockReset().mockResolvedValue([])
  franquiaDoMes.mockReset().mockResolvedValue(null)
})
afterEach(() => vi.useRealTimers())

test('franquia em trajetos: 3 de 2, 1 excedentes', () => {
  const lista = [
    { ...base, id: 'A', tipo: 'Avaliação (ida e volta)', h_cham: '2026-12-10T10:00:00Z', h_upa: '2026-12-10T10:10:00Z', h_cham2: '2026-12-10T12:00:00Z', h_busca: '2026-12-10T12:10:00Z' },
    { ...base, id: 'B', tipo: 'Transferência', h_cham: '2026-12-11T10:00:00Z', h_upa: '2026-12-11T10:10:00Z' },
    { ...base, id: 'C', tipo: 'Transferência', competencia: '2026-11', h_cham: '2026-11-11T10:00:00Z', h_upa: '2026-11-11T10:10:00Z' },
  ]
  render(<Indicadores lista={lista} config={config} />)
  expect(screen.getByText(/3 de 2 trajetos/)).toBeInTheDocument()
  expect(screen.getByText(/1 excedentes/)).toBeInTheDocument()
  expect(screen.getByText('150%')).toBeInTheDocument()
  expect(screen.getByLabelText('Competência')).toHaveValue('2026-12')
})

test('atrasos: ida de 130 min aparece como 2h10', () => {
  const lista = [{ ...base, id: 'REM-1', tipo: 'Transferência', h_cham: '2026-12-14T10:00:00Z', h_upa: '2026-12-14T12:10:00Z' }]
  render(<Atrasos lista={lista} config={config} />)
  expect(screen.getByText('2h10')).toBeInTheDocument()
  expect(screen.getByText('Não informado')).toBeInTheDocument()
  expect(screen.getByText('Exportar CSV')).toBeInTheDocument()
})

test('atrasos: mostra o tipo de vaga e o limite de cada solicitação', () => {
  const h = { tipo: 'Transferência', h_cham: '2026-12-14T10:00:00Z', h_upa: '2026-12-14T10:45:00Z' } // 45 min
  render(<Atrasos lista={[{ ...base, ...h, id: 'REM-Z', tipo_vaga: 'Vaga zero' }, { ...base, ...h, id: 'REM-U', tipo_vaga: 'UTI' }]} config={config} />)
  expect(screen.getByText('REM-Z').closest('tr')).toHaveTextContent(/Vaga zero.*30 min.*45 min/)
  expect(screen.queryByText('REM-U')).toBeNull()
})

test('indicadores: cartão fala em "acima do limite"', () => {
  render(<Indicadores lista={[]} config={config} destinos={[]} />)
  expect(screen.getByText('atrasos acima do limite')).toBeInTheDocument()
})

test('atrasos: sem chegada fica em aberto', () => {
  const lista = [{ ...base, id: 'REM-2', desf: 'Em andamento', tipo: 'Transferência', h_cham: '2026-12-14T12:00:00Z' }]
  render(<Atrasos lista={lista} config={config} />)
  expect(screen.getByText(/em aberto/i)).toBeInTheDocument()
})

test('CSV de atrasos: valores pré-formatados', async () => {
  const { linhasAtrasosCSV, csvAtrasos } = await import('../src/ui/Atrasos.jsx')
  const l = [{ id: 'REM-1', nome: 'Maria', vaga: 'UTI', limite: 60, chamado: '2026-12-14T13:00:00Z', chegada: '2026-12-14T15:10:00Z', minutos: 130, emAberto: false }]
  expect(linhasAtrasosCSV(l)[0]).toEqual({ id: 'REM-1', nome: 'Maria', vaga: 'UTI', limite: '1h00', chamado: '14/12/2026 10:00', chegada: '14/12/2026 12:10', tempo: '2h10', aberto: 'Não' })
  const linhasCsv = csvAtrasos(l).split('\r\n')
  expect(linhasCsv[0]).toBe('\uFEFFNº;Paciente;Tipo de vaga;Limite;Chamado;Chegada;Tempo;Em aberto')
  expect(linhasCsv[1]).toBe('REM-1;Maria;UTI;1h00;14/12/2026 10:00;14/12/2026 12:10;2h10;Não')
})

// I1: o painel só carrega abertas + recentes; Indicadores/Atrasos precisam do mês inteiro, mesmo > 1000 linhas.
test('indicadores contam todas as linhas do mês vindas do banco (mais de 1000)', async () => {
  const muitas = Array.from({ length: 1500 }, (_, i) => ({ ...base, id: `REM-${i}`, tipo: 'Transferência' }))
  buscarSolicitacoesDoMes.mockResolvedValue(muitas)
  render(<Indicadores lista={[]} config={config} destinos={[]} />)
  await screen.findAllByText('1500')
  expect(screen.getByText('solicitações no mês').previousSibling).toHaveTextContent('1500')
  expect(buscarSolicitacoesDoMes).toHaveBeenCalledWith('2026-12')
})

test('trocar a competência busca o mês escolhido; a lista em tempo real prevalece sobre a busca', async () => {
  buscarSolicitacoesDoMes.mockImplementation(async (mes) => mes === '2026-11'
    ? [{ ...base, id: 'N1', competencia: '2026-11', desf: 'Em andamento', destino_id: 7 }]
    : [])
  const lista = [{ ...base, id: 'N1', competencia: '2026-11', desf: 'Negado – retorno à origem', destino_id: 7 }]
  render(<Indicadores lista={lista} config={config} destinos={[{ id: 7, nome: 'Hosp Sete' }]} />)
  fireEvent.change(screen.getByLabelText('Competência'), { target: { value: '2026-11' } })
  expect(await screen.findByText('Hosp Sete')).toBeInTheDocument() // negado por destino, nome pelo cadastro
  expect(buscarSolicitacoesDoMes).toHaveBeenLastCalledWith('2026-11')
})

test('franquia: trajeto conta no mês da chegada, mesmo de outra competência', async () => {
  // Exame aberto em novembro: ida em 30/11 (conta em novembro), volta em 01/12 (conta em dezembro).
  buscarChegadasDoMes.mockResolvedValue([{ ...base, id: 'X', competencia: '2026-11', tipo: 'Exame (ida e volta)',
    h_cham: '2026-11-30T20:00:00Z', h_upa: '2026-11-30T20:30:00Z', h_cham2: '2026-12-01T12:00:00Z', h_busca: '2026-12-01T12:30:00Z' }])
  render(<Indicadores lista={[]} config={config} destinos={[]} />)
  expect(await screen.findByText(/1 de 2 trajetos executados no mês/)).toBeInTheDocument()
  expect(buscarChegadasDoMes).toHaveBeenCalledWith('2026-12')
})

test('franquia congelada no fechamento prevalece sobre a da config', async () => {
  franquiaDoMes.mockResolvedValue(10)
  render(<Indicadores lista={[]} config={config} destinos={[]} />)
  expect(await screen.findByText(/0 de 10 trajetos.*congelada/)).toBeInTheDocument()
})

test('atrasos usam as linhas do mês vindas do banco', async () => {
  buscarSolicitacoesDoMes.mockResolvedValue([{ ...base, id: 'REM-ANTIGA', tipo: 'Transferência', h_cham: '2026-12-01T10:00:00Z', h_upa: '2026-12-01T12:10:00Z' }])
  render(<Atrasos lista={[]} config={config} destinos={[]} />)
  expect(await screen.findByText('REM-ANTIGA')).toBeInTheDocument()
})
