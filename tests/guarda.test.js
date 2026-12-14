import { recusaProducao } from '../scripts/guarda.mjs'

test('seed e test são recusados no projeto de produção', () => {
  expect(recusaProducao('seed', 'abc', 'abc')).toMatch(/RECUSADO/)
  expect(recusaProducao('test', 'abc', 'abc')).toMatch(/produção/)
})

test('push, sql e vault-set não são bloqueados; outro projeto ou sem SUPABASE_PROD_REF passa', () => {
  expect(recusaProducao('push', 'abc', 'abc')).toBeNull()
  expect(recusaProducao('sql', 'abc', 'abc')).toBeNull()
  expect(recusaProducao('seed', 'dev', 'abc')).toBeNull()
  expect(recusaProducao('seed', 'abc', undefined)).toBeNull()
  expect(recusaProducao('seed', 'abc', '')).toBeNull()
})
