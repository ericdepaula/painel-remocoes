import { recusaProducao, recusaChaveSecreta, faltamVarsBuild, recusaBuildProducao, lerArquivoEnv, VARS_BUILD } from '../scripts/guarda.mjs'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('seed e test: sem SUPABASE_DEV_REF recusa (falha fechada)', () => {
  expect(recusaProducao('seed', 'abc', undefined, undefined)).toMatch(/SUPABASE_DEV_REF/)
  expect(recusaProducao('test', 'abc', '', undefined)).toMatch(/RECUSADO/)
})

test('seed e test: ref diferente do de dev recusa; igual (sem diferenciar caixa) permite', () => {
  expect(recusaProducao('seed', 'prod', 'dev', undefined)).toMatch(/RECUSADO/)
  expect(recusaProducao('test', 'dev', 'dev', undefined)).toBeNull()
  expect(recusaProducao('seed', 'DEV', 'dev', undefined)).toBeNull()
})

test('SUPABASE_PROD_REF igual ao alvo recusa mesmo se dev igual', () => {
  expect(recusaProducao('seed', 'abc', 'abc', 'ABC')).toMatch(/produção/)
})

test('push, sql e vault-set não são bloqueados', () => {
  expect(recusaProducao('push', 'abc', undefined, 'abc')).toBeNull()
  expect(recusaProducao('sql', 'abc', undefined, undefined)).toBeNull()
  expect(recusaProducao('vault-set', 'abc', undefined, undefined)).toBeNull()
})

// I6: build local de produção (vite build --mode producao) só com as 3 VITE_* no próprio .env.producao
// (senão o Vite completaria com o .env de desenvolvimento) e nunca apontando para o projeto de dev.
const completo = { VITE_SUPABASE_URL: 'https://prodref.supabase.co', VITE_SUPABASE_ANON_KEY: 'k', VITE_VAPID_PUBLIC_KEY: 'v' }

test('build de produção: sem o arquivo .env.producao recusa', () => {
  expect(recusaBuildProducao(null, 'devref')).toMatch(/\.env\.producao/)
})

test('build de produção: cada VITE_* precisa estar no .env.producao', () => {
  expect(VARS_BUILD).toEqual(['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY', 'VITE_VAPID_PUBLIC_KEY'])
  for (const v of VARS_BUILD) {
    expect(recusaBuildProducao({ ...completo, [v]: '' }, 'devref')).toMatch(v)
  }
  expect(recusaBuildProducao(completo, 'devref')).toBeNull()
  expect(recusaBuildProducao(completo, undefined)).toBeNull()
})

test('build de produção: URL do projeto de dev recusa (sem diferenciar caixa)', () => {
  const m = recusaBuildProducao({ ...completo, VITE_SUPABASE_URL: 'https://DEVREF.supabase.co' }, 'devref')
  expect(m).toMatch(/desenvolvimento/)
  expect(m).not.toMatch(/DEVREF/) // não imprime valores
})

test('lerArquivoEnv: chave=valor, aspas, comentários; null se não existe', () => {
  const dir = mkdtempSync(join(tmpdir(), 'guarda-'))
  const arq = join(dir, '.env.teste')
  writeFileSync(arq, '# comentario\nA=1\r\nB = "dois" \nC=\'tres\'\n\nlixo\n')
  expect(lerArquivoEnv(arq)).toEqual({ A: '1', B: 'dois', C: 'tres' })
  expect(lerArquivoEnv(join(dir, 'nao-existe'))).toBeNull()
})

test('chave secreta numa VITE_* (iria para o navegador) é recusada', () => {
  const jwt = (role) => 'x.' + Buffer.from(JSON.stringify({ role })).toString('base64url') + '.y'
  expect(recusaChaveSecreta({ VITE_SUPABASE_ANON_KEY: 'sb_secret_abc' })).toMatch(/VITE_SUPABASE_ANON_KEY/)
  expect(recusaChaveSecreta({ VITE_SUPABASE_ANON_KEY: jwt('service_role') })).toMatch(/secreta/)
  expect(recusaChaveSecreta({ VITE_SUPABASE_ANON_KEY: 'sb_publishable_abc' })).toBeNull()
  expect(recusaChaveSecreta({ VITE_SUPABASE_ANON_KEY: jwt('anon'), OUTRA: 'sb_secret_x' })).toBeNull()
})

test('build sem as VITE_* obrigatórias é recusado (site sairia em branco)', () => {
  expect(faltamVarsBuild({ VITE_SUPABASE_URL: 'https://x.supabase.co' })).toMatch(/VITE_SUPABASE_ANON_KEY.*VITE_VAPID_PUBLIC_KEY/)
  expect(faltamVarsBuild({ VITE_SUPABASE_URL: 'a', VITE_SUPABASE_ANON_KEY: 'b', VITE_VAPID_PUBLIC_KEY: 'c' })).toBeNull()
})
