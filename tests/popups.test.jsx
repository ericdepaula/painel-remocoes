// Popups de aviso: sucesso some em 4 s, erro em 8 s, × fecha e o mesmo texto não empilha.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, vi } from 'vitest'
import Popups, { popup } from '../src/ui/Popups.jsx'

afterEach(() => vi.useRealTimers())

test('sucesso some em 4 s; erro fica até 8 s, como alerta', () => {
  vi.useFakeTimers()
  render(<Popups />)
  act(() => { popup('REM-1 salva.'); popup('Falhou', true) })
  expect(screen.getByRole('alert')).toHaveTextContent('Falhou')
  act(() => { vi.advanceTimersByTime(4000) })
  expect(screen.queryByText('REM-1 salva.')).toBeNull()
  expect(screen.getByText('Falhou')).toBeInTheDocument()
  act(() => { vi.advanceTimersByTime(4000) })
  expect(screen.getByRole('status')).toBeEmptyDOMElement()
})

test('× fecha e o mesmo texto repetido aparece uma vez só', () => {
  render(<Popups />)
  act(() => { popup('Informe seu nome', true); popup('Informe seu nome', true) })
  expect(screen.getAllByText('Informe seu nome')).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Fechar aviso' }))
  expect(screen.queryByText('Informe seu nome')).toBeNull()
})
