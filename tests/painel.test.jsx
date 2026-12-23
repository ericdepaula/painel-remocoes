// Testes do Painel: contador no título, alerta crítico, aviso à UPA e botão Recebido do prestador.
import { render, screen, fireEvent, act } from '@testing-library/react'
import { vi } from 'vitest'

vi.mock('../src/data/supabase.js', () => ({ supabase: {} }))
vi.mock('../src/ui/Notificacoes.jsx', () => ({ default: () => null }))
vi.mock('../src/data/api.js', () => ({ confirmarRecebimento: vi.fn().mockResolvedValue({}) }))
import { confirmarRecebimento } from '../src/data/api.js'
import Painel from '../src/ui/Painel.jsx'
import Popups from '../src/ui/Popups.jsx'

const AGORA = new Date('2026-12-14T15:00:00Z')
const config = { limite_confirmacao_min: 5 }
const base = { desf: 'Em andamento', nome: 'Maria', idade: 50, hd: 'IAM', recurso: 'USA – x', tipo: 'Inter-hospitalar', destino_nome: 'Hosp A', sisreg: '1' }
const sol = (id, extra) => ({ ...base, id, criado_em: '2026-12-14T14:58:00Z', h_cham: '2026-12-14T14:58:00Z', ...extra })

beforeEach(() => {
  vi.useFakeTimers().setSystemTime(AGORA)
  localStorage.clear()
  confirmarRecebimento.mockClear()
})
afterEach(() => vi.useRealTimers())


test('iot sem confirmação tem classe crítica', () => {
  render(<Painel perfil="upa" lista={[sol('REM-1', { iot: true })]} config={config} onAbrir={() => {}} />)
  expect(screen.getByText('REM-1').closest('tr')).toHaveClass('critico')
})

test('upa: chamado há 6 min vê aviso de telefone e não vê Recebido', () => {
  const s = sol('REM-1', { h_cham: '2026-12-14T14:54:00Z' })
  render(<Painel perfil="upa" lista={[s]} config={config} onAbrir={() => {}} />)
  expect(screen.getByText(/Acione o prestador por telefone/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Recebido' })).toBeNull()
})

test('prestador: Recebido confirma sem abrir a linha', () => {
  localStorage.setItem('remocoes-nome', 'Carlos')
  const onAbrir = vi.fn()
  render(<Painel perfil="prestador" lista={[sol('REM-1')]} config={config} onAbrir={onAbrir} />)
  fireEvent.click(screen.getByRole('button', { name: 'Recebido' }))
  expect(confirmarRecebimento).toHaveBeenCalledWith('REM-1', 1, 'Carlos')
  expect(onAbrir).not.toHaveBeenCalled()
})

test('perna 2 pendente confirma perna 2; clique na linha abre', () => {
  localStorage.setItem('remocoes-nome', 'Carlos')
  const onAbrir = vi.fn()
  const s = sol('REM-1', { h_confirm: '2026-12-14T14:59:00Z', h_cham2: '2026-12-14T14:59:30Z' })
  render(<Painel perfil="prestador" lista={[s]} config={config} onAbrir={onAbrir} />)
  fireEvent.click(screen.getByRole('button', { name: 'Recebido' }))
  expect(confirmarRecebimento).toHaveBeenCalledWith('REM-1', 2, 'Carlos')
  fireEvent.click(screen.getByText('REM-1'))
  expect(onAbrir).toHaveBeenCalledWith(s)
})

test('filtro por situação e busca', () => {
  const lista = [sol('REM-1'), sol('REM-2', { desf: 'Cancelada', nome: 'Joao' })]
  render(<Painel perfil="gestao" lista={lista} config={config} onAbrir={() => {}} />)
  fireEvent.change(screen.getByLabelText('Filtrar por situação'), { target: { value: 'Cancelada' } })
  expect(screen.queryByText('REM-1')).toBeNull()
  expect(screen.getByText('REM-2')).toBeInTheDocument()
})

test('Nova até o prestador receber: etiqueta e filtros separados de Em andamento', () => {
  const lista = [sol('REM-1'), sol('REM-2', { h_confirm: '2026-12-14T14:59:00Z' })]
  render(<Painel perfil="gestao" lista={lista} config={config} onAbrir={() => {}} />)
  const etiqueta = (id) => screen.getByText(id).closest('tr').querySelector('.st')
  expect(etiqueta('REM-1')).toHaveTextContent('Nova')
  expect(etiqueta('REM-1')).toHaveClass('nova')
  expect(etiqueta('REM-2')).toHaveTextContent('Em andamento')
  const filtro = screen.getByLabelText('Filtrar por situação')
  fireEvent.change(filtro, { target: { value: 'Nova' } })
  expect(screen.getByText('REM-1')).toBeInTheDocument()
  expect(screen.queryByText('REM-2')).toBeNull()
  fireEvent.change(filtro, { target: { value: 'Em andamento' } })
  expect(screen.queryByText('REM-1')).toBeNull()
  expect(screen.getByText('REM-2')).toBeInTheDocument()
})

test('recalcula estados a cada 30 s', () => {
  render(<Painel perfil="upa" lista={[sol('REM-1', { h_cham: '2026-12-14T14:56:00Z' })]} config={config} onAbrir={() => {}} />)
  expect(screen.queryByText(/Acione o prestador/)).toBeNull()
  act(() => { vi.advanceTimersByTime(90000) })
  expect(screen.getByText(/Acione o prestador/)).toBeInTheDocument()
})

// Layout: o título conta pendências já na carga inicial, só para o prestador.
const mockLista = vi.hoisted(() => ({ v: [] }))
vi.mock('../src/data/auth.jsx', () => ({ useAuth: () => ({ sair: vi.fn() }) }))
vi.mock('../src/data/useSolicitacoes.js', () => ({
  useSolicitacoes: () => ({ lista: mockLista.v, config: { limite_confirmacao_min: 5 }, destinos: [] }),
}))
import Layout from '../src/ui/Layout.jsx'

test('Layout prestador: título (2) Remoções já no primeiro render', () => {
  mockLista.v = [sol('REM-1'), sol('REM-2')]
  render(<Layout perfil="prestador" />)
  expect(document.title).toBe('(2) Remoções')
  // Ajustes ficam no menu ☰; o ponto avisa que os alertas estão desligados.
  const menu = screen.getByRole('button', { name: 'Menu, alertas desligados' })
  expect(screen.queryByRole('button', { name: 'Ativar alertas' })).toBeNull()
  fireEvent.click(menu)
  expect(menu).toHaveAttribute('aria-expanded', 'true')
  expect(screen.getByRole('button', { name: 'Ativar alertas' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Sair' })).toBeInTheDocument()
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(screen.queryByRole('button', { name: 'Sair' })).toBeNull()
  expect(menu).toHaveFocus()
})

test('Layout upa: sem contador no título', () => {
  document.title = 'Remoções'
  mockLista.v = [sol('REM-1')]
  render(<Layout perfil="upa" />)
  expect(document.title).toBe('Remoções')
})

// Correções da rodada 1: som após recarregar, erro/duplo clique e nome vazio.

test('após recarregar, AudioContext suspenso: botão visível e pointerdown retoma', () => {
  const resume = vi.fn().mockResolvedValue(undefined)
  globalThis.AudioContext = class { state = 'suspended'; resume = resume; addEventListener() {}; removeEventListener() {} }
  vi.resetModules()
  localStorage.setItem('remocoes-alertas', 'on')
  return import('../src/ui/AtivarAlertas.jsx').then(({ default: A }) => {
    render(<A perfil="prestador" />)
    expect(screen.getByRole('button', { name: 'Clique para ativar o som' })).toBeInTheDocument()
    fireEvent.pointerDown(document.body)
    expect(resume).toHaveBeenCalled()
    delete globalThis.AudioContext
  })
})

test('Recebido com falha mostra erro; duplo clique chama uma vez', async () => {
  vi.useRealTimers()
  localStorage.setItem('remocoes-nome', 'Carlos')
  let rejeita
  confirmarRecebimento.mockImplementationOnce(() => new Promise((_, rej) => { rejeita = rej }))
  render(<><Painel perfil="prestador" lista={[sol('REM-1')]} config={config} onAbrir={() => {}} /><Popups /></>)
  const b = screen.getByRole('button', { name: 'Recebido' })
  fireEvent.click(b); fireEvent.click(b)
  expect(confirmarRecebimento).toHaveBeenCalledTimes(1)
  expect(b).toBeDisabled()
  await act(async () => { rejeita(new Error('Sem permissão')) })
  expect(await screen.findByText('Sem permissão')).toBeInTheDocument()
  expect(b).not.toBeDisabled()
})

test('nome vazio: não chama RPC e pede o nome', () => {
  render(<Painel perfil="prestador" lista={[sol('REM-1')]} config={config} onAbrir={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: 'Recebido' }))
  expect(confirmarRecebimento).not.toHaveBeenCalled()
  expect(screen.getByLabelText('Seu nome')).toBeInTheDocument()
})

test('nome digitado por completo é enviado e o campo some após confirmar', async () => {
  vi.useRealTimers()
  render(<Painel perfil="prestador" lista={[sol('REM-1')]} config={config} onAbrir={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: 'Recebido' }))
  fireEvent.change(screen.getByLabelText('Seu nome'), { target: { value: 'C' } })
  expect(screen.getByLabelText('Seu nome')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Seu nome'), { target: { value: 'Carlos' } })
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Recebido' })) })
  expect(confirmarRecebimento).toHaveBeenCalledWith('REM-1', 1, 'Carlos')
  expect(screen.queryByLabelText('Seu nome')).toBeNull()
})

test('lista vazia: rodinha enquanto carrega, "Nenhuma solicitação." só depois', () => {
  const { rerender } = render(<Painel perfil="upa" lista={[]} config={config} carregando onAbrir={() => {}} />)
  expect(screen.getByRole('status')).toHaveTextContent('Carregando solicitações…')
  expect(screen.queryByText('Nenhuma solicitação.')).toBeNull()
  rerender(<Painel perfil="upa" lista={[]} config={config} carregando={false} onAbrir={() => {}} />)
  expect(screen.getByText('Nenhuma solicitação.')).toBeInTheDocument()
})
