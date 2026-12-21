// Idade em texto a partir da data de nascimento ('AAAA-MM-DD'), contada no dia de hoje (migration 0014):
// até 29 dias em dias, até 11 meses em meses, de 1 a 2 anos em "1 ano e N meses", depois em anos.
// Data vazia, inválida ou no futuro → ''.
export function idadePorNascimento(nasc, hoje = new Date()) {
  const [a, m, d] = (nasc || '').split('-').map(Number)
  if (!a || !m || !d) return ''
  const n = new Date(a, m - 1, d)
  const h = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())
  if (n > h) return ''
  let meses = (h.getFullYear() - a) * 12 + h.getMonth() - (m - 1)
  if (h.getDate() < d) meses--
  const anos = Math.floor(meses / 12)
  if (anos >= 2) return `${anos} anos`
  const resto = meses % 12
  const txtMeses = `${resto} ${resto === 1 ? 'mês' : 'meses'}`
  if (anos === 1) return resto ? `1 ano e ${txtMeses}` : '1 ano'
  if (meses >= 1) return txtMeses
  const dias = Math.round((h - n) / 864e5)
  return `${dias} ${dias === 1 ? 'dia' : 'dias'}`
}

// 'AAAA-MM-DD' → 'DD/MM/AAAA' (lista, histórico e CSV).
export const dataBR = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v.split('-').reverse().join('/') : v)
