import { recusaProducao } from '../scripts/guarda.mjs'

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
