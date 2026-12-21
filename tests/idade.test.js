import { describe, expect, it } from 'vitest'
import { dataBR, idadePorNascimento } from '../src/lib/idade.js'

const hoje = new Date(2026, 11, 21) // 21/12/2026

describe('idadePorNascimento', () => {
  it.each([
    ['2026-12-21', '0 dias'],
    ['2026-12-20', '1 dia'],
    ['2026-11-22', '29 dias'],
    ['2026-11-21', '1 mês'],
    ['2026-04-18', '8 meses'],
    ['2025-12-22', '11 meses'],
    ['2025-12-21', '1 ano'],
    ['2025-08-10', '1 ano e 4 meses'],
    ['2024-12-22', '1 ano e 11 meses'],
    ['2024-12-21', '2 anos'],
    ['1959-06-01', '67 anos'],
  ])('%s → %s', (nasc, esperado) => expect(idadePorNascimento(nasc, hoje)).toBe(esperado))

  it('vazia, inválida ou no futuro dá vazio', () => {
    expect(idadePorNascimento('', hoje)).toBe('')
    expect(idadePorNascimento('abc', hoje)).toBe('')
    expect(idadePorNascimento('2026-12-22', hoje)).toBe('')
  })
})

it('dataBR formata AAAA-MM-DD e deixa o resto como está', () => {
  expect(dataBR('2026-04-18')).toBe('18/04/2026')
  expect(dataBR('67 anos')).toBe('67 anos')
})
