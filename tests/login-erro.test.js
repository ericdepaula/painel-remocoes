// A tela de login só diz "senha inválida" quando é isso; falha de rede/bloqueio mostra o motivo real.
import { vi } from 'vitest'
vi.mock('../src/data/supabase.js', () => ({ supabase: {} }))
import { mensagemDeLogin } from '../src/data/auth.jsx'

test('credenciais erradas', () => {
  expect(mensagemDeLogin({ status: 400, code: 'invalid_credentials', message: 'Invalid login credentials' }))
    .toBe('E-mail ou senha inválidos')
})
test('falha de rede (servidor inalcançável, bloqueio de firewall/proxy)', () => {
  expect(mensagemDeLogin({ name: 'AuthRetryableFetchError', status: 0, message: 'Failed to fetch' }))
    .toMatch(/^Sem conexão com o servidor/)
})
test('outro erro mostra a mensagem original', () => {
  expect(mensagemDeLogin({ status: 400, code: 'email_not_confirmed', message: 'Email not confirmed' }))
    .toBe('Não foi possível entrar: Email not confirmed')
})
