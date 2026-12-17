// Testes de rotas por perfil: rotaDoPerfil e guarda RotaProtegida.
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { vi } from 'vitest'

vi.mock('../src/data/supabase.js', () => ({ supabase: {} }))
vi.mock('../src/ui/Notificacoes.jsx', () => ({ default: () => null }))
vi.mock('../src/data/auth.jsx', () => ({ useAuth: vi.fn(), AuthProvider: ({ children }) => children }))
vi.mock('../src/data/useSolicitacoes.js', () => ({ useSolicitacoes: () => ({ lista: [], config: null, destinos: [] }) }))
import { useAuth } from '../src/data/auth.jsx'
import { Rotas, rotaDoPerfil } from '../src/App.jsx'
import { ABAS_POR_PERFIL } from '../src/ui/Layout.jsx'

const montar = (rota) => render(<MemoryRouter initialEntries={[rota]}><Rotas /></MemoryRouter>)

test('rotaDoPerfil', () => {
  expect(rotaDoPerfil('prestador')).toBe('/prestador')
  expect(rotaDoPerfil('upa')).toBe('/upa')
  expect(rotaDoPerfil('gestao')).toBe('/gestao')
  expect(rotaDoPerfil(null)).toBe('/login')
})

test('perfil prestador em /upa é redirecionado para /prestador', () => {
  useAuth.mockReturnValue({ sessao: {}, perfil: 'prestador', carregando: false, sair: vi.fn() })
  montar('/upa')
  expect(screen.getByText('Prestador de remoção')).toBeInTheDocument()
  expect(screen.queryByRole('tab', { name: 'Nova solicitação' })).toBeNull()
})

test('sem sessão vai para o login', () => {
  useAuth.mockReturnValue({ sessao: null, perfil: null, carregando: false, entrar: vi.fn() })
  montar('/gestao')
  expect(screen.getByRole('button', { name: 'Entrar' })).toBeInTheDocument()
})

test('abas por perfil', () => {
  expect(ABAS_POR_PERFIL.upa).toHaveLength(3)
  expect(ABAS_POR_PERFIL.prestador).toEqual(['Acompanhamento'])
  expect(ABAS_POR_PERFIL.gestao).toHaveLength(5)
})

test('sessão válida sem perfil: mostra "Conta sem perfil" com Sair (não o login)', () => {
  const sair = vi.fn()
  useAuth.mockReturnValue({ sessao: {}, perfil: null, carregando: false, sair, entrar: vi.fn() })
  montar('/prestador')
  expect(screen.getByText(/Conta sem perfil/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Entrar' })).toBeNull()
  screen.getByRole('button', { name: 'Sair' }).click()
  expect(sair).toHaveBeenCalled()
})

test('carregando com falha de rede mostra o aviso de nova tentativa', () => {
  useAuth.mockReturnValue({ sessao: {}, perfil: null, carregando: true, erroPerfil: 'Sem conexão com o servidor. Tentando de novo…' })
  montar('/prestador')
  expect(screen.getByText(/Tentando de novo/)).toBeInTheDocument()
})
