// Testes das telas Indicadores e Atrasos (franquia em trajetos, atraso de 2h10, CSV).
import { render, screen, fireEvent } from '@testing-library/react'
import { vi } from 'vitest'
import Indicadores from '../src/ui/Indicadores.jsx'
import Atrasos from '../src/ui/Atrasos.jsx'

const AGORA = new Date('2026-12-14T15:00:00Z')
const config = { franquia: 2, limite_atraso_min: 120, limite_confirmacao_min: 5 }
const base = { desf: 'Concluída – paciente entregue no destino', nome: 'Maria', competencia: '2026-12' }

beforeEach(() => vi.useFakeTimers().setSystemTime(AGORA))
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
  expect(screen.getByLabelText('Competência')).toHaveValue('2026-12')
})

test('atrasos: ida de 130 min aparece como 2h10', () => {
  const lista = [{ ...base, id: 'REM-1', tipo: 'Transferência', h_cham: '2026-12-14T10:00:00Z', h_upa: '2026-12-14T12:10:00Z' }]
  render(<Atrasos lista={lista} config={config} />)
  expect(screen.getByText('2h10')).toBeInTheDocument()
  expect(screen.getByText('ida')).toBeInTheDocument()
  expect(screen.getByText('Exportar CSV')).toBeInTheDocument()
})

test('atrasos: sem chegada fica em aberto', () => {
  const lista = [{ ...base, id: 'REM-2', desf: 'Em andamento', tipo: 'Transferência', h_cham: '2026-12-14T12:00:00Z' }]
  render(<Atrasos lista={lista} config={config} />)
  expect(screen.getByText(/em aberto/i)).toBeInTheDocument()
})

test('CSV de atrasos: valores pré-formatados', async () => {
  const { linhasAtrasosCSV, csvAtrasos } = await import('../src/ui/Atrasos.jsx')
  const l = [{ id: 'REM-1', nome: 'Maria', perna: 'ida', chamado: '2026-12-14T13:00:00Z', chegada: '2026-12-14T15:10:00Z', minutos: 130, emAberto: false }]
  expect(linhasAtrasosCSV(l)[0]).toEqual({ id: 'REM-1', nome: 'Maria', trajeto: 'ida', chamado: '14/12/2026 10:00', chegada: '14/12/2026 12:10', tempo: '2h10', aberto: 'Não' })
  const linhasCsv = csvAtrasos(l).split('\r\n')
  expect(linhasCsv[0]).toBe('\uFEFFNº;Paciente;Trajeto;Chamado;Chegada;Tempo;Em aberto')
  expect(linhasCsv[1]).toBe('REM-1;Maria;ida;14/12/2026 10:00;14/12/2026 12:10;2h10;Não')
})
