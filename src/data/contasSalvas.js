// Contas que já entraram neste aparelho (tela de login "Quem está no plantão?"): até MAX_CONTAS, a mais recente
// primeiro. Guarda e-mail, nome, perfil e a hora do último acesso. A senha nunca é guardada.
const CHAVE = 'remocoes-contas'
export const MAX_CONTAS = 4

export function lerContas() {
  try {
    const l = JSON.parse(localStorage.getItem(CHAVE))
    return Array.isArray(l) ? l.filter((c) => typeof c?.email === 'string' && c.email) : []
  } catch { return [] }
}

function gravar(l) {
  try { localStorage.setItem(CHAVE, JSON.stringify(l)) } catch { /* modo privado: só não lembra */ }
  return l
}

export function lembrarConta({ email, nome, perfil }, agora = new Date()) {
  if (!email) return lerContas()
  const e = email.trim().toLowerCase()
  const outras = lerContas().filter((c) => c.email !== e)
  return gravar([{ email: e, nome: nome || null, perfil: perfil || null, em: agora.toISOString() }, ...outras].slice(0, MAX_CONTAS))
}

export const esquecerConta = (email) => gravar(lerContas().filter((c) => c.email !== email))
