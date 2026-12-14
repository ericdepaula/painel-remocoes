// Guarda de produção do scripts/db.mjs: comandos destrutivos para dados reais (seed e testes
// pgTAP, que criam/apagam usuários e linhas de teste) nunca rodam no projeto de produção.
// SUPABASE_PROD_REF (no .env) é o ref do projeto de produção; se estiver definido e for igual
// ao projeto alvo, o comando é recusado.
export const COMANDOS_SO_DEV = ['seed', 'test']

// Devolve a mensagem de recusa (string) ou null se o comando pode rodar.
export function recusaProducao(cmd, ref, prodRef) {
  if (!COMANDOS_SO_DEV.includes(cmd)) return null
  if (!prodRef || !ref || String(prodRef).trim() !== String(ref).trim()) return null
  return `RECUSADO: "${cmd}" não pode rodar no projeto de produção (${ref}). `
    + 'Use apenas o projeto de desenvolvimento: ajuste SUPABASE_PROJECT_REF / VITE_SUPABASE_URL no .env.'
}
