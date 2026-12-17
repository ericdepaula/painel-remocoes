// Inscrição Web Push de qualquer perfil (spec 5.5 e notificações para todos): pede permissão,
// inscreve no PushManager com a chave VAPID pública e registra a inscrição pela RPC registrar_push
// (o banco usa o perfil de quem chama; o mesmo aparelho em outra conta passa para a nova conta),
// junto com o modo escolhido: 'todas' (todas as alterações) ou 'essencial'. Tudo protegido contra navegadores sem
// suporte (jsdom, iPhone fora do modo app): nesses casos só devolve 'indisponivel'.
import { supabase } from './supabase.js'

// Prefixo da chave do modo; o modo é guardado por perfil (celular compartilhado entre contas).
export const CHAVE_MODO = 'remocoes-push-modo'
const chaveModo = (perfil) => `${CHAVE_MODO}-${perfil}`
// Gestão começa só com o essencial (muito volume); UPA e prestador recebem tudo.
export const modoPadrao = (perfil) => (perfil === 'gestao' ? 'essencial' : 'todas')
// Modo guardado neste aparelho (a escolha vale por aparelho) ou o padrão do perfil.
export function modoSalvo(perfil) {
  const m = localStorage.getItem(chaveModo(perfil))
  return m === 'todas' || m === 'essencial' ? m : modoPadrao(perfil)
}

// iPhone/iPad fora do modo app (tela de início): o Safari só entrega push a PWAs instalados.
export function iosForaDoApp() {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent || ''
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
  if (!ios) return false
  const standalone = navigator.standalone === true
    || (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches)
  return !standalone
}

// Chave VAPID em base64url -> bytes (formato exigido por applicationServerKey).
function chaveParaBytes(b64url) {
  const b64 = (b64url + '='.repeat((4 - (b64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
}

// Situação do push neste navegador, sem pedir nada: 'indisponivel' | 'negado' | 'concedido' | 'pendente'.
export function situacaoPush() {
  if (!import.meta.env.VITE_VAPID_PUBLIC_KEY || typeof Notification === 'undefined'
      || typeof PushManager === 'undefined' || typeof navigator === 'undefined'
      || !('serviceWorker' in navigator)) {
    return 'indisponivel'
  }
  if (Notification.permission === 'denied') return 'negado'
  return Notification.permission === 'granted' ? 'concedido' : 'pendente'
}

// A inscrição foi feita com esta chave VAPID? (ex.: chaves de dev e de produção na mesma origem).
// Sem options.applicationServerKey (navegador não expõe) não dá para comparar: reaproveita.
function mesmaChave(sub, bytes) {
  const atual = sub.options?.applicationServerKey
  if (!atual) return true
  const a = new Uint8Array(atual)
  return a.length === bytes.length && a.every((b, i) => b === bytes[i])
}

// Pede permissão (dentro do clique: o Safari exige gesto) ou, com { silencioso: true }, só
// prossegue se a permissão já foi concedida — usado para re-sincronizar ao abrir o painel.
// Inscrição com chave VAPID diferente é cancelada e refeita. Registra via registrar_push e guarda o modo.
// Devolve 'inscrito' | 'negado' | 'indisponivel' | 'pendente'; lança erro só se o push service/banco falhar.
export async function inscreverPush({ silencioso = false, modo = 'todas', perfil } = {}) {
  const situacao = situacaoPush()
  if (situacao === 'indisponivel') return situacao
  if (silencioso && situacao !== 'concedido') return situacao
  const permissao = silencioso ? 'granted' : await Notification.requestPermission()
  if (permissao !== 'granted') return 'negado'
  const reg = await navigator.serviceWorker.ready
  if (!reg?.pushManager) return 'indisponivel'
  const chave = chaveParaBytes(import.meta.env.VITE_VAPID_PUBLIC_KEY)
  let sub = await reg.pushManager.getSubscription()
  if (sub && !mesmaChave(sub, chave)) {
    await sub.unsubscribe()
    sub = null
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chave })
  const { endpoint, keys } = sub.toJSON()
  const { error } = await supabase.rpc('registrar_push',
    { p_endpoint: endpoint, p_p256dh: keys.p256dh, p_auth: keys.auth, p_modo: modo })
  if (error) throw error
  if (perfil) localStorage.setItem(chaveModo(perfil), modo)
  return 'inscrito'
}

// Ao sair do sistema: o aparelho continua inscrito, mas passa a receber só o essencial (nova remoção,
// retorno, "Recebido", crítica, finalizada, reaberta). Não grava o modo no aparelho: ao entrar de novo, a
// re-sincronização do painel volta ao modo escolhido pelo perfil. Melhor esforço, no máximo 3 s:
// nunca impede o usuário de sair.
export async function reduzirAoEssencial() {
  try {
    await Promise.race([
      inscreverPush({ silencioso: true, modo: 'essencial' }),
      new Promise((ok) => setTimeout(ok, 3000)),
    ])
  } catch (e) {
    console.warn('Notificações: não foi possível passar ao modo essencial ao sair:', e?.message ?? e)
  }
}
