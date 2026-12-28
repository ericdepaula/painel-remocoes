// Smoke: sem sessão, o App mostra a tela de login.
import { render, screen } from '@testing-library/react'
import { vi } from 'vitest'

vi.mock('../src/data/supabase.js', () => ({
  supabase: {
    auth: {
      getSession: () => Promise.resolve({ data: { session: null } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    },
  },
}))
import App from '../src/App.jsx'

test('sem sessão renderiza o login', async () => {
  render(<App />)
  expect(await screen.findByRole('button', { name: 'Entrar' })).toBeInTheDocument()
  expect(screen.getByText(/Controle de remoções/)).toBeInTheDocument()
  expect(screen.getByText(/^Versão \d+\.\d+\.\d+$/)).toBeInTheDocument()
})
