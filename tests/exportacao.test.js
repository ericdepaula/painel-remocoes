// Testes das linhas de exportação (solicitações e histórico) pré-formatadas para o Excel.
import { linhasSolicitacoes, linhasHistorico, COLUNAS_HISTORICO, ROTULOS_HISTORICO } from '../src/lib/exportacao.js'

test('solicitações: Brasília, Sim/Não e nome do destino', () => {
  const [l] = linhasSolicitacoes(
    [{ id: 'REM-1', destino_id: 2, iot: true, dva: false, h_cham: '2026-12-14T15:05:00Z', criado_em: '2026-12-14T15:00:00Z', finalizado_em: null, campos_gestao: ['viat', 'h_sai'] }],
    [{ id: 2, nome: 'Hosp A' }],
  )
  expect(l.destino_id).toBe('Hosp A')
  expect(l.iot).toBe('Sim')
  expect(l.dva).toBe('Não')
  expect(l.h_cham).toBe('14/12/2026 12:05')
  expect(l.criado_em).toBe('14/12/2026 12:00')
  expect(l.finalizado_em).toBe('')
  expect(l.campos_gestao).toBe('viat, h_sai')
})

test('histórico: colunas e rótulos', () => {
  const [l] = linhasHistorico([{ em: '2026-12-14T15:00:00Z', perfil: 'upa', nome: 'Ana', solicitacao_id: 'REM-1', campo: 'iot', valor_anterior: 'false', valor_novo: 'true' }])
  expect(COLUNAS_HISTORICO).toEqual(['em', 'perfil', 'nome', 'solicitacao_id', 'campo', 'valor_anterior', 'valor_novo'])
  expect(ROTULOS_HISTORICO.em).toBe('Quando')
  expect(l).toMatchObject({ em: '14/12/2026 12:00', perfil: 'upa', nome: 'Ana', solicitacao_id: 'REM-1', campo: 'Paciente em IOT?', valor_anterior: 'Não', valor_novo: 'Sim' })
})

test('histórico: datas h_* formatadas e campo desconhecido mantido', () => {
  const [l] = linhasHistorico([{ em: '2026-12-14T15:00:00Z', campo: 'h_sai', valor_anterior: null, valor_novo: '2026-12-14T15:30:00Z' }, ])
  expect(l.valor_anterior).toBe('')
  expect(l.valor_novo).toBe('14/12/2026 12:30')
  expect(linhasHistorico([{ em: null, campo: 'xyz' }])[0].campo).toBe('xyz')
})
