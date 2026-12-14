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

// Deve ser chamada dentro do clique (o Safari exige gesto para requestPermission).
// Devolve 'inscrito' | 'negado' | 'indisponivel'; lança erro só se o push service/banco falhar.
export async function inscreverPush() {
  const chave = import.meta.env.VITE_VAPID_PUBLIC_KEY
  if (!chave || typeof Notification === 'undefined' || typeof PushManager === 'undefined'
      || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return 'indisponivel'
  }
  const permissao = await Notification.requestPermission()
  if (permissao !== 'granted') return 'negado'
  const reg = await navigator.serviceWorker.ready
  if (!reg?.pushManager) return 'indisponivel'
  const sub = (await reg.pushManager.getSubscription())
    || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveParaBytes(chave) }))
  const { endpoint, keys } = sub.toJSON()
  // "on conflict do nothing": a mesma inscrição gravada de novo não gera erro (sem policy de update).
  const { error } = await supabase.from('push_inscricoes')
    .upsert({ endpoint, p256dh: keys.p256dh, auth: keys.auth }, { onConflict: 'endpoint', ignoreDuplicates: true })
  if (error) throw error
  return 'inscrito'
}
