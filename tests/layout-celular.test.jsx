// Testes do Layout no celular (tela até 640 px): Acompanhamento como início, sem a aba
// "Nova solicitação" e com o botão "+" que abre o formulário novo e volta à lista ao salvar.
// No computador (ou sem matchMedia) o comportamento é o de sempre.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

vi.mock('../src/data/supabase.js', () => ({ supabase: {} }))
vi.mock('../src/data/auth.jsx', () => ({ useAuth: () => ({ sair: vi.fn() }) }))
vi.mock('../src/data/useSolicitacoes.js', () => ({
  useSolicitacoes: () => ({ lista: [], config: null, destinos: [], recarregar: vi.fn() }),
}))
vi.mock('../src/ui/AtivarAlertas.jsx', () => ({ default: () => null, alertasAtivos: () => false }))
vi.mock('../src/ui/useAlertaSonoro.js', () => ({ useAlertaSonoro: () => {} }))
vi.mock('../src/ui/Painel.jsx', () => ({ default: () => <p>lista de acompanhamento</p> }))
// Formulário falso: "Salvar" grava com sucesso; "Salvar com erro" não chama onSalvo (como no erro real).
vi.mock('../src/ui/Formulario.jsx', () => ({
  default: ({ solicitacao, onSalvo }) => (
    <div>
      <p>{solicitacao ? `editando ${solicitacao.id}` : 'formulário novo'}</p>
      <button onClick={() => onSalvo?.({ id: 'REM-1' })}>Salvar</button>
      <button onClick={() => {}}>Salvar com erro</button>
    </div>
  ),
}))
import Layout from '../src/ui/Layout.jsx'

// matchMedia falso com `change` disparável.
function simularTela(celular) {
  const ouvintes = new Set()
  const mql = {
    matches: celular,
    media: '(max-width:640px)',
    addEventListener: (_t, f) => ouvintes.add(f),
    removeEventListener: (_t, f) => ouvintes.delete(f),
  }
  vi.stubGlobal('matchMedia', vi.fn(() => mql))
  return (novo) => act(() => { mql.matches = novo; ouvintes.forEach((f) => f({ matches: novo })) })
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const aba = (nome) => screen.queryByRole('tab', { name: nome })
const botaoNova = () => screen.queryByRole('button', { name: 'Nova solicitação' })

test.each([
  ['upa', ['Acompanhamento', 'Indicadores']],
  ['gestao', ['Acompanhamento', 'Indicadores', 'Atrasos', 'Administração']],
])('celular, %s: abre no Acompanhamento, sem a aba Nova solicitação, com o botão +', (perfil, abas) => {
  simularTela(true)
  render(<Layout perfil={perfil} />)
  expect(aba('Nova solicitação')).toBeNull()
  expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(abas)
  expect(aba('Acompanhamento')).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByText('lista de acompanhamento')).toBeInTheDocument()
  expect(botaoNova()).toBeInTheDocument()
})

test('celular, prestador: sem botão +', () => {
  simularTela(true)
  render(<Layout perfil="prestador" />)
  expect(botaoNova()).toBeNull()
})

test('computador: aba Nova solicitação como início e sem botão +', () => {
  simularTela(false)
  render(<Layout perfil="upa" />)
  expect(aba('Nova solicitação')).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByText('formulário novo')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Nova solicitação' })).toBeNull()
})

test('sem matchMedia (navegador antigo): comportamento de computador', () => {
  vi.stubGlobal('matchMedia', undefined)
  render(<Layout perfil="upa" />)
  expect(aba('Nova solicitação')).toHaveAttribute('aria-selected', 'true')
})

test('botão + abre o formulário novo com Voltar à lista e some; Voltar retorna à lista', () => {
  simularTela(true)
  render(<Layout perfil="upa" />)
  fireEvent.click(botaoNova())
  expect(screen.getByText('formulário novo')).toBeInTheDocument()
  expect(botaoNova()).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '← Voltar à lista' }))
  expect(screen.getByText('lista de acompanhamento')).toBeInTheDocument()
  expect(botaoNova()).toBeInTheDocument()
})

test('salvar pelo + volta ao Acompanhamento e avisa "REM-1 salva." por 4 s', () => {
  vi.useFakeTimers()
  simularTela(true)
  render(<Layout perfil="upa" />)
  fireEvent.click(botaoNova())
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
  expect(screen.getByText('lista de acompanhamento')).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('REM-1 salva.')
  expect(botaoNova()).toBeInTheDocument()
  act(() => { vi.advanceTimersByTime(4000) })
  expect(screen.queryByRole('status')).toBeNull()
})

test('erro ao salvar pelo +: continua no formulário', () => {
  simularTela(true)
  render(<Layout perfil="upa" />)
  fireEvent.click(botaoNova())
  fireEvent.click(screen.getByRole('button', { name: 'Salvar com erro' }))
  expect(screen.getByText('formulário novo')).toBeInTheDocument()
  expect(screen.queryByRole('status')).toBeNull()
})

test('computador → celular com Nova solicitação ativa: cai no Acompanhamento', () => {
  const mudar = simularTela(false)
  render(<Layout perfil="gestao" />)
  expect(aba('Nova solicitação')).toHaveAttribute('aria-selected', 'true')
  mudar(true)
  expect(aba('Nova solicitação')).toBeNull()
  expect(aba('Acompanhamento')).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByText('lista de acompanhamento')).toBeInTheDocument()
})
