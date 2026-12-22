// Popups de aviso: todos somem em 4 s, no máximo 4 na tela, × fecha e o mesmo texto não empilha.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, vi } from 'vitest'
import Popups, { popup } from '../src/ui/Popups.jsx'

afterEach(() => vi.useRealTimers())

test('sucesso e erro somem em 4 s', () => {
  vi.useFakeTimers()
  render(<Popups />)
  act(() => { popup('REM-1 salva.'); popup('Falhou', true) })
  act(() => { vi.advanceTimersByTime(3999) })
  expect(screen.getByRole('status')).toHaveTextContent('REM-1 salva.')
  expect(screen.getByRole('status')).toHaveTextContent('Falhou')
  act(() => { vi.advanceTimersByTime(1) })
  expect(screen.getByRole('status')).toBeEmptyDOMElement()
})

test('× fecha e o mesmo texto repetido aparece uma vez só', () => {
  render(<Popups />)
  act(() => { popup('Informe seu nome', true); popup('Informe seu nome', true) })
  expect(screen.getAllByText('Informe seu nome')).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Fechar aviso' }))
  expect(screen.queryByText('Informe seu nome')).toBeNull()
})

test('no máximo 4 na tela: sai o mais antigo', () => {
  render(<Popups />)
  act(() => { for (let i = 1; i <= 6; i++) popup(`erro ${i}`, true) })
  expect(screen.getAllByText(/^erro/).map((e) => e.textContent)).toEqual(['erro 3', 'erro 4', 'erro 5', 'erro 6'])
})
