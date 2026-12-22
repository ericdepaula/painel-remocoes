// Testes do Layout no celular (tela até 640 px): Acompanhamento como início, barra de navegação embaixo
// (sem as abas do topo) e botão "+" que abre o formulário novo e volta à lista ao salvar.
// No computador (ou sem matchMedia) o comportamento é o de sempre.
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

const carga = vi.hoisted(() => ({}))
vi.mock('../src/data/supabase.js', () => ({ supabase: {} }))
vi.mock('../src/ui/Notificacoes.jsx', () => ({ default: () => null }))
vi.mock('../src/data/auth.jsx', () => ({ useAuth: () => ({ sair: vi.fn() }) }))
vi.mock('../src/data/useSolicitacoes.js', () => ({
  useSolicitacoes: () => ({ lista: [], config: null, destinos: [], recarregar: vi.fn(), ...carga }),
}))
vi.mock('../src/ui/AtivarAlertas.jsx', () => ({ default: () => null, alertasAtivos: () => false }))
vi.mock('../src/ui/useAlertaSonoro.js', () => ({ useAlertaSonoro: () => {} }))
vi.mock('../src/ui/Painel.jsx', () => ({ default: ({ onAbrir }) => <><p>lista de acompanhamento</p><button onClick={() => onAbrir({ id: 'REM-9' })}>abrir REM-9</button></> }))
// Formulário falso: "Salvar" avisa em popup e chama onSalvo; "Salvar com erro" só avisa (como o real).
vi.mock('../src/ui/Formulario.jsx', async () => {
  const { popup } = await import('../src/ui/Popups.jsx')
  return { default: ({ solicitacao, onSalvo }) => (
    <div>
      <p>{solicitacao ? `editando ${solicitacao.id}` : 'formulário novo'}</p>
      <input aria-label="campo" />
      <button onClick={() => { popup('REM-1 salva.'); onSalvo?.({ id: 'REM-1' }) }}>Salvar</button>
      <button onClick={() => popup('Informe seu nome', true)}>Salvar com erro</button>
    </div>
  ) }
})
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
  for (const k of Object.keys(carga)) delete carga[k]
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const aba = (nome) => screen.queryByRole('tab', { name: nome })
const barra = () => screen.queryByRole('navigation', { name: 'Seções' })
const secao = (nome) => within(barra()).getByRole('button', { name: nome })
const botaoNova = () => screen.queryByRole('button', { name: 'Nova solicitação' })

test.each([
  ['upa', ['Início', 'Nova solicitação', 'Indicadores']],
  ['gestao', ['Início', 'Indicadores', 'Nova solicitação', 'Atrasos', 'Admin']],
])('celular, %s: abre no Acompanhamento, com a barra embaixo e sem as abas do topo', (perfil, botoes) => {
  simularTela(true)
  render(<Layout perfil={perfil} />)
  expect(screen.queryAllByRole('tab')).toEqual([])
  expect(within(barra()).getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent)).toEqual(botoes)
  expect(secao('Início')).toHaveAttribute('aria-current', 'page')
  expect(screen.getByText('lista de acompanhamento')).toBeInTheDocument()
})

test.each([['celular', true], ['computador', false]])('prestador, %s: só o Acompanhamento, sem abas nem barra', (_nome, celular) => {
  simularTela(celular)
  render(<Layout perfil="prestador" />)
  expect(screen.getByText('lista de acompanhamento')).toBeInTheDocument()
  expect(barra()).toBeNull()
  expect(screen.queryAllByRole('tab')).toEqual([])
  expect(screen.queryByText('Indicadores')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'abrir REM-9' }))
  fireEvent.click(screen.getByRole('button', { name: '← Voltar à lista' }))
  expect(screen.getByText('lista de acompanhamento')).toBeInTheDocument()
})

test('celular: tocar numa seção da barra troca a tela e o destaque', () => {
  simularTela(true)
  render(<Layout perfil="gestao" />)
  fireEvent.click(secao('Atrasos'))
  expect(screen.queryByText('lista de acompanhamento')).toBeNull()
  expect(secao('Atrasos')).toHaveAttribute('aria-current', 'page')
  expect(secao('Início')).not.toHaveAttribute('aria-current')
  fireEvent.click(secao('Início'))
  expect(screen.getByText('lista de acompanhamento')).toBeInTheDocument()
})

test.each(['upa', 'gestao'])('celular, %s: a barra some com uma solicitação aberta e volta com a lista', (perfil) => {
  simularTela(true)
  render(<Layout perfil={perfil} />)
  fireEvent.click(screen.getByRole('button', { name: 'abrir REM-9' }))
  expect(screen.getByText('editando REM-9')).toBeInTheDocument()
  expect(barra()).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '← Voltar à lista' }))
  expect(barra()).toBeInTheDocument()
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
  expect(barra()).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '← Voltar à lista' }))
  expect(screen.getByText('lista de acompanhamento')).toBeInTheDocument()
  expect(botaoNova()).toBeInTheDocument()
})

test('salvar pelo + volta ao Acompanhamento e o popup "REM-1 salva." some em 4 s', () => {
  vi.useFakeTimers()
  simularTela(true)
  render(<Layout perfil="upa" />)
  fireEvent.click(botaoNova())
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
  expect(screen.getByText('lista de acompanhamento')).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('REM-1 salva.')
  expect(botaoNova()).toBeInTheDocument()
  act(() => { vi.advanceTimersByTime(4000) })
  expect(screen.getByRole('status')).toBeEmptyDOMElement()
})

test('aviso de salvo: a região role=status já existe antes do texto (leitor de tela anuncia)', () => {
  simularTela(true)
  render(<Layout perfil="upa" />)
  const regiao = screen.getByRole('status')
  expect(regiao).toBeEmptyDOMElement()
  fireEvent.click(botaoNova())
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
  expect(screen.getByRole('status')).toBe(regiao)
  expect(regiao).toHaveTextContent('REM-1 salva.')
})

test('erro ao salvar pelo +: continua no formulário, com popup de erro', () => {
  simularTela(true)
  render(<Layout perfil="upa" />)
  fireEvent.click(botaoNova())
  fireEvent.click(screen.getByRole('button', { name: 'Salvar com erro' }))
  expect(screen.getByText('formulário novo')).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('Informe seu nome')
})

test.each([true, false])('salvar uma solicitação aberta volta ao Acompanhamento (celular: %s)', (celular) => {
  simularTela(celular)
  render(<Layout perfil="upa" />)
  if (!celular) fireEvent.click(aba('Acompanhamento'))
  fireEvent.click(screen.getByRole('button', { name: 'abrir REM-9' }))
  expect(screen.getByText('editando REM-9')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
  expect(screen.getByText('lista de acompanhamento')).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('REM-1 salva.')
})

test('computador: salvar uma nova solicitação vai para a aba Acompanhamento', () => {
  simularTela(false)
  render(<Layout perfil="gestao" />)
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
  expect(aba('Acompanhamento')).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByText('lista de acompanhamento')).toBeInTheDocument()
})

test('computador → celular com Nova solicitação ativa: o formulário continua, com o que foi digitado', () => {
  const mudar = simularTela(false)
  render(<Layout perfil="gestao" />)
  fireEvent.change(screen.getByLabelText('campo'), { target: { value: 'digitado' } })
  mudar(true)
  expect(aba('Nova solicitação')).toBeNull()
  expect(screen.getByLabelText('campo')).toHaveValue('digitado')
  expect(screen.getByRole('button', { name: '← Voltar à lista' })).toBeInTheDocument()
  expect(botaoNova()).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '← Voltar à lista' }))
  expect(secao('Início')).toHaveAttribute('aria-current', 'page')
  expect(screen.getByText('lista de acompanhamento')).toBeInTheDocument()
})

test('girar o celular (vira computador) com o formulário do + aberto: mantém o que foi digitado, nos dois sentidos', () => {
  const mudar = simularTela(true)
  render(<Layout perfil="upa" />)
  fireEvent.click(botaoNova())
  fireEvent.change(screen.getByLabelText('campo'), { target: { value: 'digitado' } })
  mudar(false)
  expect(aba('Nova solicitação')).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByLabelText('campo')).toHaveValue('digitado')
  mudar(true)
  expect(screen.getByLabelText('campo')).toHaveValue('digitado')
})

test('depois de sair do formulário, voltar ao celular não reabre um formulário vazio', () => {
  const mudar = simularTela(true)
  render(<Layout perfil="upa" />)
  fireEvent.click(botaoNova())
  mudar(false)
  fireEvent.click(aba('Acompanhamento'))
  mudar(true)
  expect(screen.getByText('lista de acompanhamento')).toBeInTheDocument()
  expect(botaoNova()).toBeInTheDocument()
})

test('sem rede: aviso no centro com "Tentar de novo", sem cobrir um formulário aberto', () => {
  simularTela(false)
  Object.assign(carga, { erro: 'TypeError: Failed to fetch', recarregar: vi.fn() })
  render(<Layout perfil="prestador" />)
  expect(screen.getByRole('alert')).toHaveTextContent('Sem conexão com a internet')
  fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
  expect(carga.recarregar).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByText('abrir REM-9'))
  expect(screen.queryByRole('alert')).toBeNull()
})

test('erro do servidor (com rede) mostra o motivo; com lista carregada ela continua acessível', () => {
  simularTela(false)
  Object.assign(carga, { erro: 'permission denied', lista: [{ id: 'REM-9' }] })
  const { container } = render(<Layout perfil="prestador" />)
  expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível carregar as remoções')
  expect(screen.getByRole('alert')).toHaveTextContent('permission denied')
  expect(container.querySelector('main')).not.toHaveAttribute('inert')
})
