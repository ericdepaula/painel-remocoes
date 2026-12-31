// Login 2.0.0: contas salvas no aparelho (até 4, a mais recente primeiro) e a tela "Quem está no plantão?".
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { vi, beforeEach } from 'vitest'
import { lerContas, lembrarConta, esquecerConta, MAX_CONTAS } from '../src/data/contasSalvas.js'

const entrar = vi.fn()
vi.mock('../src/data/auth.jsx', () => ({ useAuth: () => ({ entrar }) }))
import Login from '../src/ui/Login.jsx'

beforeEach(() => { localStorage.clear(); entrar.mockReset().mockResolvedValue() })

test('guarda até 4 contas, a mais recente primeiro, sem repetir e sem senha', () => {
  for (let i = 1; i <= 5; i++) lembrarConta({ email: `p${i}@x.org`, nome: `Pessoa ${i}`, perfil: 'upa' })
  lembrarConta({ email: ' P3@X.org ', nome: 'Pessoa 3', perfil: 'upa' })
  const l = lerContas()
  expect(l.map((c) => c.email)).toEqual(['p3@x.org', 'p5@x.org', 'p4@x.org', 'p2@x.org'])
  expect(l).toHaveLength(MAX_CONTAS)
  expect(Object.keys(l[0]).sort()).toEqual(['em', 'email', 'nome', 'perfil'])
  expect(esquecerConta('p5@x.org').map((c) => c.email)).toEqual(['p3@x.org', 'p4@x.org', 'p2@x.org'])
})

test('lista corrompida no aparelho vira lista vazia', () => {
  localStorage.setItem('remocoes-contas', '{nao é json')
  expect(lerContas()).toEqual([])
})

test('sem contas salvas abre direto e-mail e senha', () => {
  render(<Login />)
  expect(screen.getByLabelText('E-mail')).toBeInTheDocument()
  expect(screen.queryByText('Voltar para as contas salvas')).toBeNull()
})

test('tocar na conta pede só a senha e entra com o e-mail salvo', async () => {
  lembrarConta({ email: 'joao@prestador.com', nome: 'João Pereira', perfil: 'prestador' })
  render(<Login />)
  expect(screen.getByRole('heading', { name: 'Quem está no plantão?' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /João Pereira/ }))
  expect(screen.queryByLabelText('E-mail')).toBeNull()
  fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'segredo' } })
  fireEvent.click(screen.getByRole('button', { name: 'Entrar como João' }))
  await waitFor(() => expect(entrar).toHaveBeenCalledWith('joao@prestador.com', 'segredo'))
})

test('remover a última conta volta para e-mail e senha', () => {
  lembrarConta({ email: 'ana@insaude.org', nome: 'Ana Costa', perfil: 'gestao' })
  render(<Login />)
  fireEvent.click(screen.getByRole('button', { name: 'Remover contas deste aparelho' }))
  fireEvent.click(screen.getByRole('button', { name: 'Remover Ana Costa deste aparelho' }))
  expect(lerContas()).toEqual([])
  expect(screen.getByLabelText('E-mail')).toBeInTheDocument()
})
