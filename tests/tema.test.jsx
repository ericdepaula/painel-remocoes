// Botão de tema: parte do tema do sistema, alterna, aplica no <html> e lembra a escolha.
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, vi } from 'vitest'
import BotaoTema, { CHAVE_TEMA } from '../src/ui/BotaoTema.jsx'

afterEach(() => { localStorage.clear(); delete document.documentElement.dataset.theme; vi.unstubAllGlobals() })

test('sem escolha salva segue o sistema e alterna salvando', () => {
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })))
  render(<BotaoTema />)
  const botao = screen.getByRole('button', { name: 'Usar tema claro' })
  fireEvent.click(botao)
  expect(document.documentElement.dataset.theme).toBe('light')
  expect(localStorage.getItem(CHAVE_TEMA)).toBe('light')
  fireEvent.click(screen.getByRole('button', { name: 'Usar tema escuro' }))
  expect(document.documentElement.dataset.theme).toBe('dark')
  expect(localStorage.getItem(CHAVE_TEMA)).toBe('dark')
})

test('escolha já aplicada no <html> manda sobre o sistema', () => {
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })))
  document.documentElement.dataset.theme = 'dark'
  render(<BotaoTema />)
  expect(screen.getByRole('button', { name: 'Usar tema claro' })).toBeInTheDocument()
})
