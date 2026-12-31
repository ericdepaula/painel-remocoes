// I2: falha momentânea ao ler o perfil não desloga (prestador perderia o som); só "sem linha" é definitivo.
import { render, screen, act } from '@testing-library/react'
import { vi } from 'vitest'

const h = vi.hoisted(() => ({ sessao: null, cb: null, leituras: 0, respostas: [] }))
vi.mock('../src/data/supabase.js', () => ({
  supabase: {
    auth: {
      getSession: () => Promise.resolve({ data: { session: h.sessao } }),
      onAuthStateChange: (cb) => { h.cb = cb; return { data: { subscription: { unsubscribe() {} } } } },
      signOut: vi.fn(),
    },
    from: () => {
      const q = {
        select: () => q, eq: () => q,
        maybeSingle: () => {
          h.leituras++
          const r = h.respostas.shift() ?? { data: { perfil: 'prestador' }, error: null }
          return r instanceof Error ? Promise.reject(r) : Promise.resolve(r)
        },
      }
      return q
    },
  },
}))
import { AuthProvider, useAuth } from '../src/data/auth.jsx'

function Sonda() {
  const a = useAuth()
  return <pre data-testid="s">{JSON.stringify({ perfil: a.perfil, nomeConta: a.nomeConta, carregando: a.carregando, erroPerfil: a.erroPerfil, sessao: !!a.sessao })}</pre>
}
const estado = () => JSON.parse(screen.getByTestId('s').textContent)
const sessao = (id) => ({ user: { id } })
const passar = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms))

beforeEach(() => { vi.useFakeTimers(); h.sessao = sessao('u1'); h.leituras = 0; h.respostas = [] })
afterEach(() => vi.useRealTimers())

test('TOKEN_REFRESHED do mesmo usuário não relê o perfil nem desloga', async () => {
  render(<AuthProvider><Sonda /></AuthProvider>)
  await passar()
  expect(estado()).toMatchObject({ perfil: 'prestador', carregando: false })
  h.respostas.push(new Error('rede caiu'))
  h.cb('TOKEN_REFRESHED', sessao('u1'))
  await passar(5000)
  expect(estado()).toMatchObject({ perfil: 'prestador', carregando: false, sessao: true })
  expect(h.leituras).toBe(1)
})

test('falha na leitura inicial: continua carregando, avisa e tenta de novo', async () => {
  h.respostas.push({ data: null, error: { message: 'Failed to fetch' } })
  render(<AuthProvider><Sonda /></AuthProvider>)
  await passar()
  expect(estado()).toMatchObject({ perfil: null, carregando: true })
  expect(estado().erroPerfil).toMatch(/tentando de novo/i)
  await passar(1000)
  expect(estado()).toMatchObject({ perfil: 'prestador', carregando: false, erroPerfil: null })
  expect(h.leituras).toBe(2)
})

test('exceção de rede também tenta de novo (espera crescente)', async () => {
  h.respostas.push(new Error('offline'), new Error('offline'))
  render(<AuthProvider><Sonda /></AuthProvider>)
  await passar(1000)
  expect(h.leituras).toBe(2)
  expect(estado().carregando).toBe(true)
  await passar(2000)
  expect(h.leituras).toBe(3)
  expect(estado()).toMatchObject({ perfil: 'prestador', carregando: false })
})

test('consulta ok sem linha em perfis: sem perfil (definitivo)', async () => {
  h.respostas.push({ data: null, error: null })
  render(<AuthProvider><Sonda /></AuthProvider>)
  await passar()
  expect(estado()).toMatchObject({ perfil: null, carregando: false, sessao: true, erroPerfil: null })
})

test('troca de usuário relê o perfil; SIGNED_OUT limpa', async () => {
  render(<AuthProvider><Sonda /></AuthProvider>)
  await passar()
  h.respostas.push({ data: { perfil: 'upa' }, error: null })
  h.cb('SIGNED_IN', sessao('u2'))
  await passar()
  expect(estado()).toMatchObject({ perfil: 'upa', carregando: false })
  h.cb('SIGNED_OUT', null)
  await passar()
  expect(estado()).toMatchObject({ perfil: null, carregando: false, sessao: false })
})

test('nome da conta vem de perfis.nome (sem espaços); sem nome fica null', async () => {
  h.respostas = [{ data: { perfil: 'upa', nome: '  Ana Souza ' }, error: null }]
  render(<AuthProvider><Sonda /></AuthProvider>)
  await passar()
  expect(estado()).toMatchObject({ perfil: 'upa', nomeConta: 'Ana Souza' })
})

test('conta sem nome: nomeConta null', async () => {
  render(<AuthProvider><Sonda /></AuthProvider>)
  await passar()
  expect(estado()).toMatchObject({ perfil: 'prestador', nomeConta: null })
})

test('com o perfil carregado, lembra a conta neste aparelho (sem senha)', async () => {
  localStorage.clear()
  h.sessao = { user: { id: 'u9', email: 'Maria@UPA.org' } }
  h.respostas.push({ data: { perfil: 'upa', nome: 'Maria Silva' }, error: null })
  render(<AuthProvider><Sonda /></AuthProvider>)
  await passar()
  expect(JSON.parse(localStorage.getItem('remocoes-contas'))).toMatchObject([{ email: 'maria@upa.org', nome: 'Maria Silva', perfil: 'upa' }])
})
