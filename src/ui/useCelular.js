// Diz se a tela é de celular (até 640 px, o mesmo limite das media queries de styles.css) e
// acompanha mudanças (girar o aparelho, redimensionar a janela). Por quê em JS e não só em CSS:
// no celular o Layout muda de comportamento (aba inicial, botão "+", volta à lista ao salvar).
// Sem matchMedia (navegador antigo, testes em jsdom) vale como computador: nada muda.
import { useEffect, useState } from 'react'

const CONSULTA = '(max-width:640px)'
const consulta = () => (typeof matchMedia === 'function' ? matchMedia(CONSULTA) : null)

export function useCelular() {
  const [celular, setCelular] = useState(() => consulta()?.matches ?? false)
  useEffect(() => {
    const mql = consulta()
    if (!mql?.addEventListener) return undefined
    const mudou = (e) => setCelular(e.matches)
    mql.addEventListener('change', mudou)
    setCelular(mql.matches)
    return () => mql.removeEventListener('change', mudou)
  }, [])
  return celular
}
