// Guarda de produção do scripts/db.mjs (FALHA FECHADA): seed e test (que criam/apagam usuários e
// linhas de teste) só rodam se o projeto alvo for exatamente SUPABASE_DEV_REF (lista de permissão).
// Sem SUPABASE_DEV_REF no .env, ou com ref diferente, são recusados. SUPABASE_PROD_REF, se
// definido, é uma recusa extra. Refs comparados sem diferenciar maiúsculas/minúsculas.
// Também guarda o build local de produção (recusaBuildProducao, no fim do arquivo).
import { existsSync, readFileSync } from 'node:fs'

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

// ---- Guarda do build local de produção (usada pelo vite.config.js com --mode producao) ----
// `vite build --mode producao` lê o .env E o .env.producao (este prevalece). Se faltar alguma VITE_* no
// .env.producao, o Vite completaria com o valor de DESENVOLVIMENTO do .env: dados reais iriam para o projeto
// de dev (us-east-1, contas de teste). Por isso as 3 variáveis precisam estar no próprio .env.producao, e a
// URL não pode conter o SUPABASE_DEV_REF. As mensagens citam só nomes de variáveis, nunca valores.
export const VARS_BUILD = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY', 'VITE_VAPID_PUBLIC_KEY']

// Lê um arquivo KEY=valor (mesmo formato aceito pelo db.mjs: sem comentário na linha do valor). null se não existe.
export function lerArquivoEnv(caminho) {
  if (!existsSync(caminho)) return null
  const vars = {}
  for (const linha of readFileSync(caminho, 'utf8').split(/\r?\n/)) {
    const m = linha.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/)
    if (!m) continue
    let v = m[2]
    if (/^(['"]).*\1$/.test(v)) v = v.slice(1, -1)
    vars[m[1]] = v
  }
  return vars
}

// varsProducao: conteúdo do .env.producao (ou null); devRef: SUPABASE_DEV_REF do .env de dev.
// Devolve a mensagem de recusa (string) ou null se o build pode seguir.
export function recusaBuildProducao(varsProducao, devRef) {
  if (!varsProducao) {
    return 'RECUSADO: build de produção sem o arquivo .env.producao na raiz do projeto (veja docs/OPERACAO.md, passo 1.3).'
  }
  const faltam = VARS_BUILD.filter((v) => !String(varsProducao[v] ?? '').trim())
  if (faltam.length) {
    return `RECUSADO: faltam no .env.producao: ${faltam.join(', ')}. Sem elas o build usaria os valores de desenvolvimento do .env.`
  }
  if (norm(devRef) && norm(varsProducao.VITE_SUPABASE_URL).includes(norm(devRef))) {
    return 'RECUSADO: VITE_SUPABASE_URL do .env.producao aponta para o projeto de desenvolvimento (SUPABASE_DEV_REF).'
  }
  return null
}

// Chave secreta (sb_secret_… ou JWT service_role) numa variável VITE_* vai parar no navegador de todo mundo
// e ignora as permissões do banco. Usada pelo vite.config.js em todo modo (dev, build, build:producao).
export function recusaChaveSecreta(vars) {
  for (const [nome, valor] of Object.entries(vars || {})) {
    if (!nome.startsWith('VITE_') || typeof valor !== 'string') continue
    let secreta = valor.startsWith('sb_secret_')
    const partes = valor.split('.')
    if (!secreta && partes.length === 3) {
      try { secreta = JSON.parse(Buffer.from(partes[1], 'base64url').toString()).role === 'service_role' } catch { /* não é JWT */ }
    }
    if (secreta) return `RECUSADO: ${nome} contém uma chave secreta do Supabase. Use a chave pública (Publishable key, sb_publishable_…) em Project Settings > API Keys.`
  }
  return null
}

// Build sem as variáveis do frontend gera um site em branco ("supabaseUrl is required"). Na Cloudflare elas são
// variáveis de BUILD (Settings → Build → Variables and secrets), não variáveis do Worker.
export function faltamVarsBuild(vars) {
  const faltam = VARS_BUILD.filter((n) => !vars?.[n])
  return faltam.length ? `RECUSADO: build sem ${faltam.join(', ')}. Na Cloudflare, cadastre em Settings → Build → Variables and secrets.` : null
}
