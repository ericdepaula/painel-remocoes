// Testes do formulário por perfil: bloqueios, diff enviado, blocos condicionais, nome obrigatório, trava de 24 h.
import { act, render, screen, waitFor, fireEvent, within } from '@testing-library/react'
import { vi, beforeEach } from 'vitest'

vi.mock('../src/data/api.js', () => ({
  criarSolicitacao: vi.fn(async (c) => ({ id: 'REM-NOVO', ...c })),
  atualizarSolicitacao: vi.fn(async (id, a) => ({ id, ...a })),
  reabrirSolicitacao: vi.fn(async () => ({})),
  buscarHistorico: vi.fn(async () => []),
}))
import * as api from '../src/data/api.js'
import Formulario from '../src/ui/Formulario.jsx'
import Popups from '../src/ui/Popups.jsx'

const destinos = [{ id: 1, nome: 'Hospital A', ativo: true }, { id: 2, nome: 'Hospital B', ativo: false }]
const config = { gestao_edita_prestador: true }
const base = {
  id: 'REM-20261214-01', nome: 'Maria', recurso: 'USB – suporte básico', tipo: 'Transferência', destino_id: 1,
  h_cham: '2026-12-14T12:00:00Z', desf: 'Em andamento', campos_gestao: [], finalizado_em: null,
}
const campo = (c, n) => c.querySelector(`[name="${n}"]`)
const montar = (perfil, solicitacao = base, extra = {}) =>
  render(<><Formulario perfil={perfil} config={config} destinos={destinos} solicitacao={solicitacao} onSalvo={vi.fn()} {...extra} /><Popups /></>)

beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); localStorage.setItem('remocoes-nome', 'Carlos') })

test('upa: h_upa desabilitado e h_cham habilitado', () => {
  const { container } = montar('upa')
  expect(campo(container, 'h_upa')).toBeDisabled()
  expect(campo(container, 'h_cham')).toBeEnabled()
})

test('prestador altera viat: envia só o campo alterado e o nome', async () => {
  const { container } = montar('prestador')
  fireEvent.change(campo(container, 'viat'), { target: { value: 'USA-03' } })
  fireEvent.click(screen.getByRole('button', { name: /Salvar/ }))
  await waitFor(() => expect(api.atualizarSolicitacao).toHaveBeenCalledTimes(1))
  expect(api.atualizarSolicitacao).toHaveBeenCalledWith('REM-20261214-01', { viat: 'USA-03' }, 'Carlos')
})

test('nada alterado: mostra "Nada para salvar"', async () => {
  montar('prestador')
  fireEvent.click(screen.getByRole('button', { name: /Salvar/ }))
  expect(screen.getByText('Nada para salvar')).toBeInTheDocument()
  expect(api.atualizarSolicitacao).not.toHaveBeenCalled()
})

test('realtime: chegada gravada pelo prestador não é apagada pelo salvamento da UPA', async () => {
  const { container, rerender } = montar('upa')
  fireEvent.change(campo(container, 'hd'), { target: { value: 'IAM' } })
  rerender(<Formulario perfil="upa" config={config} destinos={destinos} solicitacao={{ ...base, h_upa: '2026-12-14T13:00:00Z' }} onSalvo={vi.fn()} />)
  expect(campo(container, 'h_upa').value).toBe('2026-12-14T10:00')
  fireEvent.click(screen.getByRole('button', { name: /Salvar/ }))
  await waitFor(() => expect(api.atualizarSolicitacao).toHaveBeenCalled())
  expect(api.atualizarSolicitacao).toHaveBeenCalledWith('REM-20261214-01', { hd: 'IAM' }, 'Carlos')
})

test('bloco de retorno em ida e volta e Transferência, não em Alta para casa', () => {
  const { container, rerender } = montar('upa', { ...base, tipo: 'Alta para casa' })
  expect(campo(container, 'h_cham2')).toBeNull()
  rerender(<Formulario perfil="upa" config={config} destinos={destinos} solicitacao={{ ...base, tipo: 'Exame (ida e volta)' }} onSalvo={vi.fn()} />)
  expect(campo(container, 'h_cham2')).not.toBeNull()
})

test('seu nome vazio: não chama a API', async () => {
  localStorage.clear()
  const { container } = montar('prestador')
  fireEvent.change(campo(container, 'viat'), { target: { value: 'X' } })
  fireEvent.click(screen.getByRole('button', { name: /Salvar/ }))
  expect(screen.getByText('Informe seu nome')).toBeInTheDocument()
  expect(api.atualizarSolicitacao).not.toHaveBeenCalled()
})

test('campos_gestao mostra a tag', () => {
  montar('prestador', { ...base, campos_gestao: ['h_upa'] })
  expect(screen.getByText('preenchido pela gestão')).toBeInTheDocument()
})

test('nova solicitação envia os campos preenchidos', async () => {
  const { container } = montar('upa', null)
  fireEvent.change(campo(container, 'nome'), { target: { value: 'João' } })
  fireEvent.change(campo(container, 'idade'), { target: { value: '40' } })
  fireEvent.change(campo(container, 'tipo_vaga'), { target: { value: 'UTI' } })
  fireEvent.click(screen.getByRole('button', { name: /Salvar/ }))
  await waitFor(() => expect(api.criarSolicitacao).toHaveBeenCalled())
  const [campos, nome] = api.criarSolicitacao.mock.calls[0]
  expect(nome).toBe('Carlos')
  expect(campos).toMatchObject({ nome: 'João', idade: '40 anos', tipo_vaga: 'UTI', desf: 'Em andamento' })
  expect(campos).not.toHaveProperty('h_upa')
})

test('data de nascimento preenche a idade, e as duas vão para o banco', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 21, 10))
  const { container } = montar('upa', null)
  fireEvent.change(campo(container, 'nome'), { target: { value: 'Bebê' } })
  fireEvent.change(campo(container, 'data_nascimento'), { target: { value: '2026-04-18' } })
  expect(campo(container, 'idade').value).toBe('8 meses')
  expect(campo(container, 'idade')).toBeDisabled()
  fireEvent.change(campo(container, 'tipo_vaga'), { target: { value: 'UTI' } })
  fireEvent.click(screen.getByRole('button', { name: /Salvar/ }))
  vi.useRealTimers()
  await waitFor(() => expect(api.criarSolicitacao).toHaveBeenCalled())
  expect(api.criarSolicitacao.mock.calls[0][0]).toMatchObject({ data_nascimento: '2026-04-18', idade: '8 meses' })
})

test('corrigir a data numa solicitação antiga calcula a idade no dia da remoção, não hoje', () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2027, 1, 15, 10)) // hoje: 15/02/2027, já seriam 10 meses
  const { container } = montar('upa', { ...base, criado_em: '2026-12-01T12:00:00Z' })
  fireEvent.change(campo(container, 'data_nascimento'), { target: { value: '2026-04-01' } })
  vi.useRealTimers()
  expect(campo(container, 'idade').value).toBe('8 meses')
})

test('sem data de nascimento a idade é digitada; apagar a data libera e limpa a idade', () => {
  const { container } = montar('upa', null)
  expect(campo(container, 'idade')).toBeEnabled()
  fireEvent.change(campo(container, 'data_nascimento'), { target: { value: '1990-01-01' } })
  expect(campo(container, 'idade')).toBeDisabled()
  fireEvent.change(campo(container, 'data_nascimento'), { target: { value: '' } })
  expect(campo(container, 'idade')).toBeEnabled()
  expect(campo(container, 'idade').value).toBe('')
})

test('nova solicitação sem tipo de vaga: pede o tipo e não grava', () => {
  const { container } = montar('upa', null)
  fireEvent.change(campo(container, 'nome'), { target: { value: 'João' } })
  fireEvent.click(screen.getByRole('button', { name: /Salvar/ }))
  expect(screen.getByText('Informe o tipo de vaga')).toBeInTheDocument()
  expect(api.criarSolicitacao).not.toHaveBeenCalled()
})

test('solicitação antiga com vaga_zero aparece como "Vaga zero" e nada fica por salvar', () => {
  const { container } = montar('upa', { ...base, vaga_zero: true, tipo_vaga: null })
  expect(campo(container, 'tipo_vaga').value).toBe('Vaga zero')
  fireEvent.click(screen.getByRole('button', { name: /Salvar/ }))
  expect(screen.getByText('Nada para salvar')).toBeInTheDocument()
})

test('UPA indica "Retorno para Unidade": grava a hora do pedido; o prestador não muda a indicação', async () => {
  const exame = { ...base, tipo: 'Exame (ida e volta)' }
  const sim = () => screen.getAllByRole('radio', { name: 'Sim' }).find((r) => r.name === 'retorno')
  const { container, unmount } = montar('upa', exame)
  expect(campo(container, 'h_busca')).toBeDisabled()
  fireEvent.click(sim())
  expect(campo(container, 'h_cham2').value).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/)
  fireEvent.click(screen.getByRole('button', { name: /Salvar/ }))
  await waitFor(() => expect(api.atualizarSolicitacao).toHaveBeenCalled())
  const [, campos] = api.atualizarSolicitacao.mock.calls[0]
  expect(Object.keys(campos)).toEqual(['h_cham2'])
  expect(Math.abs(Date.now() - Date.parse(campos.h_cham2))).toBeLessThan(120000)
  unmount()
  const p = montar('prestador', { ...exame, h_cham2: '2026-12-14T15:00:00Z' })
  expect(sim()).toBeChecked()
  expect(sim()).toBeDisabled()
  for (const c of ['viat2', 'h_busca', 'h_sai2', 'h_ret', 'h_lib2']) expect(campo(p.container, c)).toBeEnabled()
})

test('"Retorno para Unidade" também na Transferência, sem a exigência de retorno para finalizar', () => {
  const { container, unmount } = montar('upa', { ...base, tipo: 'Transferência' })
  expect(container.querySelector('#aval')).not.toBeNull()
  expect(screen.getAllByRole('radio', { name: 'Sim' }).some((r) => r.name === 'retorno')).toBe(true)
  expect(screen.queryByText(/sempre exige o retorno/)).toBeNull()
  unmount()
  const nova = montar('upa', null)
  expect(campo(nova.container, 'tipo').value).toBe('Transferência')
  expect(nova.container.querySelector('#aval')).toBeNull()
  nova.unmount()
  const alta = montar('upa', { ...base, tipo: 'Alta para casa' })
  expect(alta.container.querySelector('#aval')).toBeNull()
})

test('erro do banco aparece em popup de erro', async () => {
  api.atualizarSolicitacao.mockRejectedValueOnce(new Error('horário inválido'))
  const { container } = montar('prestador')
  fireEvent.change(campo(container, 'viat'), { target: { value: 'X' } })
  fireEvent.click(screen.getByRole('button', { name: /Salvar/ }))
  expect(await screen.findByText('horário inválido')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Salvar solicitação' })).toBeEnabled() // destrava para tentar de novo
})

test('cancelado: Sim define desf e mostra bloco de cancelamento', async () => {
  const { container } = montar('upa')
  expect(campo(container, 'mot_canc')).toBeNull()
  fireEvent.click(screen.getAllByRole('radio', { name: 'Sim' }).find((r) => r.name === 'cancel'))
  expect(campo(container, 'desf').value).toBe('Cancelada')
  expect(campo(container, 'mot_canc')).not.toBeNull()
})

test('prestador sem solicitação vê o aviso', () => {
  const { container } = montar('prestador', null)
  expect(container.querySelector('#aviso')).toBeInTheDocument()
  expect(container.querySelector('form')).toBeNull()
})

test('encerrada há mais de 24 h: upa sem Salvar; gestão reabre com motivo', async () => {
  const antiga = { ...base, desf: 'Concluída – paciente entregue no destino', finalizado_em: new Date(Date.now() - 25 * 3600e3).toISOString() }
  const { unmount } = montar('upa', antiga)
  expect(screen.getByText('Encerrada — somente a gestão pode reabrir')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Salvar/ })).toBeNull()
  unmount()
  montar('gestao', antiga)
  expect(screen.queryByRole('button', { name: /Salvar/ })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Reabrir' }))
  fireEvent.change(screen.getByLabelText('Motivo da reabertura'), { target: { value: 'erro de digitação' } })
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar reabertura' }))
  await waitFor(() => expect(api.reabrirSolicitacao).toHaveBeenCalledWith('REM-20261214-01', 'erro de digitação', 'Carlos'))
})

test('histórico é buscado de novo quando a linha muda ou após salvar', async () => {
  const { container, rerender } = montar('prestador')
  await waitFor(() => expect(api.buscarHistorico).toHaveBeenCalledTimes(1))
  rerender(<Formulario perfil="prestador" config={config} destinos={destinos} solicitacao={{ ...base, viat: 'Z' }} onSalvo={vi.fn()} />)
  await waitFor(() => expect(api.buscarHistorico).toHaveBeenCalledTimes(2))
  fireEvent.change(campo(container, 'obs_pre'), { target: { value: 'ok' } })
  fireEvent.click(screen.getByRole('button', { name: /Salvar/ }))
  await waitFor(() => expect(api.buscarHistorico).toHaveBeenCalledTimes(3))
})

// I5: ida e volta cujo paciente ficou no destino conclui sem retorno, explicando em Observações.
test('ida e volta: dica de concluir sem retorno quando o paciente fica no destino', () => {
  montar('upa', { ...base, tipo: 'Avaliação (ida e volta)' })
  expect(screen.getByText(/Se o paciente ficou no destino.*Observações sobre o desfecho/)).toBeInTheDocument()
  expect(screen.getByText(/Negado – retorno à origem.*exige/)).toBeInTheDocument()
})

test('campos que faltam ficam em vermelho, o foco vai ao primeiro e o vermelho sai ao preencher', () => {
  const { container } = montar('upa', null)
  expect(container.querySelectorAll('.falta')).toHaveLength(0)
  fireEvent.change(campo(container, 'desf'), { target: { value: 'Cancelada' } })
  fireEvent.click(screen.getByRole('button', { name: 'Salvar solicitação' }))
  expect(screen.getByText('Preencha os campos em vermelho.')).toBeInTheDocument()
  expect([...container.querySelectorAll('.falta-tx')].map((e) => e.textContent)).toEqual([
    'Informe o nome do paciente', 'Informe o tipo de vaga', 'Informe quem cancelou', 'Informe o motivo do cancelamento'])
  expect(campo(container, 'nome')).toHaveFocus()
  fireEvent.change(campo(container, 'nome'), { target: { value: 'João' } })
  expect(campo(container, 'nome')).not.toHaveAttribute('aria-invalid')
  expect(campo(container, 'tipo_vaga')).toHaveAttribute('aria-invalid', 'true')
  expect(api.criarSolicitacao).not.toHaveBeenCalled()
})

test('clique duplo grava uma vez: o botão trava com "Salvando…"; quem já saiu da ficha não é levado à lista', async () => {
  let responde
  api.criarSolicitacao.mockImplementationOnce(() => new Promise((r) => { responde = r }))
  const onSalvo = vi.fn()
  const { container, unmount } = montar('upa', null, { onSalvo })
  fireEvent.change(campo(container, 'nome'), { target: { value: 'João' } })
  fireEvent.change(campo(container, 'tipo_vaga'), { target: { value: 'Vaga zero' } })
  const b = screen.getByRole('button', { name: 'Salvar solicitação' })
  fireEvent.click(b); fireEvent.click(b); fireEvent.submit(container.querySelector('form'))
  expect(b).toBeDisabled()
  expect(b).toHaveTextContent('Salvando…')
  expect(api.criarSolicitacao).toHaveBeenCalledTimes(1)
  unmount()
  await act(async () => { responde({ id: 'REM-1' }) })
  expect(onSalvo).not.toHaveBeenCalled()
})

test('exame: campos só no tipo Exame, "Qual exame?" obrigatório na nova, e somem do banco ao trocar o tipo', async () => {
  const { container } = montar('upa', null)
  expect(campo(container, 'exame')).toBeNull()
  fireEvent.change(campo(container, 'nome'), { target: { value: 'João' } })
  fireEvent.change(campo(container, 'tipo_vaga'), { target: { value: 'Sem vaga' } })
  fireEvent.change(campo(container, 'tipo'), { target: { value: 'Exame (ida e volta)' } })
  fireEvent.click(screen.getByRole('button', { name: 'Salvar solicitação' }))
  expect(campo(container, 'exame')).toHaveAttribute('aria-invalid', 'true')
  expect(api.criarSolicitacao).not.toHaveBeenCalled()
  fireEvent.change(campo(container, 'exame'), { target: { value: 'Tomografia de crânio' } })
  fireEvent.change(campo(container, 'exame_em'), { target: { value: '2026-12-23T14:00' } })
  fireEvent.click(screen.getByRole('button', { name: 'Salvar solicitação' }))
  await waitFor(() => expect(api.criarSolicitacao).toHaveBeenCalled())
  expect(api.criarSolicitacao.mock.calls[0][0]).toMatchObject({ exame: 'Tomografia de crânio', exame_em: '2026-12-23T17:00:00.000Z' })

  const r = montar('upa', { ...base, tipo: 'Exame (ida e volta)', exame: 'Raio-x', exame_em: '2026-12-23T17:00:00Z' })
  fireEvent.change(campo(r.container, 'tipo'), { target: { value: 'Transferência' } })
  expect(campo(r.container, 'exame')).toBeNull()
  fireEvent.click(within(r.container).getByRole('button', { name: /Salvar/ }))
  await waitFor(() => expect(api.atualizarSolicitacao).toHaveBeenCalled())
  expect(api.atualizarSolicitacao.mock.calls[0][1]).toEqual({ tipo: 'Transferência', exame: null, exame_em: null })
})

test('peso: opcional; aceita vírgula, recusa fora de 0,1–400 e volta com vírgula', async () => {
  const { container } = montar('upa', null)
  fireEvent.change(campo(container, 'nome'), { target: { value: 'João' } })
  fireEvent.change(campo(container, 'tipo_vaga'), { target: { value: 'Sem vaga' } })
  fireEvent.change(campo(container, 'peso'), { target: { value: '500' } })
  fireEvent.click(screen.getByRole('button', { name: 'Salvar solicitação' }))
  expect(campo(container, 'peso')).toHaveAttribute('aria-invalid', 'true')
  expect(api.criarSolicitacao).not.toHaveBeenCalled()
  fireEvent.change(campo(container, 'peso'), { target: { value: '72,5' } })
  fireEvent.click(screen.getByRole('button', { name: 'Salvar solicitação' }))
  await waitFor(() => expect(api.criarSolicitacao).toHaveBeenCalled())
  expect(api.criarSolicitacao.mock.calls[0][0]).toMatchObject({ peso: 72.5 })

  const r = montar('upa', { ...base, peso: 72.5 })
  expect(campo(r.container, 'peso')).toHaveValue('72,5')
})
