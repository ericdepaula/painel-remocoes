// Inscrição Web Push do prestador (spec 5.5): pede permissão, inscreve no PushManager com a chave
// VAPID pública e grava a inscrição em push_inscricoes. Tudo protegido contra navegadores sem
// suporte (jsdom, iPhone fora do modo app): nesses casos só devolve 'indisponivel'.
import { supabase } from './supabase.js'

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
// Inscrição com chave VAPID diferente é cancelada e refeita. Grava em push_inscricoes.
// Devolve 'inscrito' | 'negado' | 'indisponivel' | 'pendente'; lança erro só se o push service/banco falhar.
export async function inscreverPush({ silencioso = false } = {}) {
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
  // "on conflict do nothing": a mesma inscrição gravada de novo não gera erro (sem policy de update).
  const { error } = await supabase.from('push_inscricoes')
    .upsert({ endpoint, p256dh: keys.p256dh, auth: keys.auth }, { onConflict: 'endpoint', ignoreDuplicates: true })
  if (error) throw error
  return 'inscrito'
}
