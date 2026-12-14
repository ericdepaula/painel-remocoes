// Guarda de produção do scripts/db.mjs (FALHA FECHADA): seed e test (que criam/apagam usuários e
// linhas de teste) só rodam se o projeto alvo for exatamente SUPABASE_DEV_REF (lista de permissão).
// Sem SUPABASE_DEV_REF no .env, ou com ref diferente, são recusados. SUPABASE_PROD_REF, se
// definido, é uma recusa extra. Refs comparados sem diferenciar maiúsculas/minúsculas.
export const COMANDOS_SO_DEV = ['seed', 'test']

const norm = (s) => String(s ?? '').trim().toLowerCase()

// Devolve a mensagem de recusa (string) ou null se o comando pode rodar.
export function recusaProducao(cmd, ref, devRef, prodRef) {
  if (!COMANDOS_SO_DEV.includes(cmd)) return null
  if (prodRef && norm(prodRef) === norm(ref)) {
    return `RECUSADO: "${cmd}" não pode rodar no projeto de produção (${ref}).`
  }
  if (!norm(devRef)) {
    return `RECUSADO: "${cmd}" só roda no projeto de desenvolvimento. Defina SUPABASE_DEV_REF no .env de desenvolvimento (ref do projeto de dev).`
  }
  if (norm(devRef) !== norm(ref)) {
    return `RECUSADO: o projeto alvo (${ref}) não é o de desenvolvimento (SUPABASE_DEV_REF). "${cmd}" não será executado.`
  }
  return null
}
