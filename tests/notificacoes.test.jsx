// Sino do cabeçalho: contador, abrir a remoção ao tocar, marcar todas como lidas.
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { vi } from 'vitest'

const T1 = new Date(Date.now() - 60000).toISOString()
vi.mock('../src/data/api.js', () => ({
  buscarAvisos: vi.fn(async () => [
    { solicitacao_id: 'REM-1', campo: '(criada)', valor_anterior: null, valor_novo: null, perfil: 'upa', em: T1 },
    { solicitacao_id: 'REM-2', campo: 'viat', valor_anterior: null, valor_novo: 'X', perfil: 'gestao', em: T1 },
  ]),
}))
import Notificacoes from '../src/ui/Notificacoes.jsx'

const lista = [{ id: 'REM-1', recurso: 'USB', desf: 'Em andamento' }, { id: 'REM-2', desf: 'Em andamento' }]

beforeEach(() => localStorage.clear())

test('mostra não lidas, abre a remoção e marca como lida', async () => {
  const onAbrir = vi.fn()
  render(<Notificacoes perfil="prestador" lista={lista} onAbrir={onAbrir} />)
  const sino = await screen.findByRole('button', { name: 'Notificações, 2 não lidas' }, { timeout: 2000 })
  fireEvent.click(sino)
  fireEvent.click(screen.getByRole('button', { name: /Nova remoção/ }))
  expect(onAbrir).toHaveBeenCalledWith(lista[0])
  expect(screen.getByRole('button', { name: 'Notificações, 1 não lida' })).toBeInTheDocument()
})

test('marcar todas como lidas zera o contador e fica salvo no aparelho', async () => {
  render(<Notificacoes perfil="prestador" lista={lista} onAbrir={vi.fn()} />)
  fireEvent.click(await screen.findByRole('button', { name: /2 não lidas/ }, { timeout: 2000 }))
  fireEvent.click(screen.getByRole('button', { name: 'Marcar todas como lidas' }))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Notificações' })).toBeInTheDocument())
  expect(JSON.parse(localStorage.getItem('remocoes-avisos-lidos'))).toHaveLength(2)
})
