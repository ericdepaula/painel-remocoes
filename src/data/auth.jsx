// AuthProvider/useAuth: sessão do Supabase e perfil (tabela perfis).
import { createContext, useContext, useEffect, useState } from 'react'
import { supabase } from './supabase.js'

const Ctx = createContext(null)

async function lerPerfil(userId) {
  const { data } = await supabase.from('perfis').select('perfil').eq('user_id', userId).maybeSingle()
  return data?.perfil ?? null
}

export function AuthProvider({ children }) {
  const [sessao, setSessao] = useState(null)
  const [perfil, setPerfil] = useState(null)
  const [carregando, setCarregando] = useState(true)

  useEffect(() => {
    let vivo = true
    async function aplicar(s) {
      const p = s ? await lerPerfil(s.user.id) : null
      if (!vivo) return
      setSessao(s); setPerfil(p); setCarregando(false)
    }
    supabase.auth.getSession().then(({ data }) => aplicar(data.session))
    const { data } = supabase.auth.onAuthStateChange((_ev, s) => { setTimeout(() => aplicar(s), 0) })
    return () => { vivo = false; data.subscription.unsubscribe() }
  }, [])

  async function entrar(email, senha) {
    const { error } = await supabase.auth.signInWithPassword({ email, password: senha })
    if (error) throw new Error('E-mail ou senha inválidos')
  }
  const sair = () => supabase.auth.signOut()

  return <Ctx.Provider value={{ sessao, perfil, carregando, entrar, sair }}>{children}</Ctx.Provider>
}

export const useAuth = () => useContext(Ctx)
