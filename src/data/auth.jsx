// AuthProvider/useAuth: sessão do Supabase e perfil (tabela perfis).
// O perfil é lido uma vez por usuário (não a cada TOKEN_REFRESHED, que acontece de hora em hora).
// Falha de rede/servidor na leitura NUNCA vira "sem perfil": mantém o que havia, avisa (erroPerfil) e
// tenta de novo com espera crescente (1 s, 2 s, 4 s… até 30 s). Antes, uma falha momentânea ao acordar o
// celular mandava o prestador para o login e calava os alertas. Só é "sem perfil" quando a consulta
// funciona e não há linha em perfis (a tela mostra "Conta sem perfil").
import { createContext, useContext, useEffect, useState } from 'react'
import { supabase } from './supabase.js'
import { reduzirAoEssencial } from './push.js'
import { lembrarConta } from './contasSalvas.js'

const Ctx = createContext(null)
const ESPERA_MAX = 30000
const AVISO_FALHA = 'Sem conexão com o servidor. Tentando de novo…'

// Devolve { perfil, nome } ou null (sem linha); lança erro se a consulta falhar.
// select('*'): perfis.nome (0013) entra quando existir, sem quebrar a leitura antes da migration.
async function lerPerfil(userId) {
  const { data, error } = await supabase.from('perfis').select('*').eq('user_id', userId).maybeSingle()
  if (error) throw new Error(error.message)
  return data ? { perfil: data.perfil, nome: data.nome?.trim() || null } : null
}

export function AuthProvider({ children }) {
  const [sessao, setSessao] = useState(null)
  const [perfil, setPerfil] = useState(null)
  const [nomeConta, setNomeConta] = useState(null) // perfis.nome: com ele, o painel não pede "Seu nome"
  const [carregando, setCarregando] = useState(true)
  const [erroPerfil, setErroPerfil] = useState(null)

  useEffect(() => {
    let vivo = true
    let usuario = null   // id do usuário da sessão atual
    let lido = null      // id do usuário cujo perfil já foi lido com sucesso
    let lendo = null     // id do usuário com leitura em andamento
    let tentativas = 0
    let timer = null

    async function carregarPerfil(id) {
      clearTimeout(timer)
      lendo = id
      try {
        const p = await lerPerfil(id)
        if (!vivo || usuario !== id) return
        lido = id; tentativas = 0
        setPerfil(p?.perfil ?? null); setNomeConta(p?.nome ?? null); setErroPerfil(null); setCarregando(false)
      } catch {
        if (!vivo || usuario !== id) return
        // Mantém o perfil anterior (se havia) e tenta de novo.
        setErroPerfil(AVISO_FALHA)
        const espera = Math.min(ESPERA_MAX, 1000 * 2 ** tentativas++)
        timer = setTimeout(() => { if (vivo && usuario === id) carregarPerfil(id) }, espera)
      } finally {
        if (lendo === id) lendo = null
      }
    }

    function aplicar(s) {
      if (!vivo) return
      setSessao(s)
      const id = s?.user?.id ?? null
      if (!id) {
        usuario = null; lido = null; tentativas = 0; clearTimeout(timer)
        setPerfil(null); setNomeConta(null); setErroPerfil(null); setCarregando(false)
        return
      }
      if (id === usuario && (lido === id || lendo === id)) return // mesmo usuário (ex.: TOKEN_REFRESHED)
      if (id !== usuario) { // login ou troca de usuário: perfil antigo não vale
        usuario = id; lido = null; tentativas = 0
        setPerfil(null); setNomeConta(null); setErroPerfil(null); setCarregando(true)
      }
      carregarPerfil(id)
    }

    supabase.auth.getSession().then(({ data }) => aplicar(data.session))
    const { data } = supabase.auth.onAuthStateChange((_ev, s) => { setTimeout(() => aplicar(s), 0) })
    return () => { vivo = false; clearTimeout(timer); data.subscription.unsubscribe() }
  }, [])

  // Lembra a conta neste aparelho (tela de login com contas salvas) quando o perfil está carregado.
  const email = sessao?.user?.email
  useEffect(() => { if (email && perfil) lembrarConta({ email, nome: nomeConta, perfil }) }, [email, perfil, nomeConta])

  async function entrar(email, senha) {
    const { error } = await supabase.auth.signInWithPassword({ email, password: senha })
    if (error) throw new Error(mensagemDeLogin(error))
  }
  // Antes de encerrar a sessão (a RPC precisa dela), o aparelho passa a receber só o essencial.
  const sair = async () => { await reduzirAoEssencial(); return supabase.auth.signOut() }

  return <Ctx.Provider value={{ sessao, perfil, nomeConta, carregando, erroPerfil, entrar, sair }}>{children}</Ctx.Provider>
}

export const useAuth = () => useContext(Ctx)

// Texto do erro de login: "senha inválida" só quando é isso; rede/bloqueio e outros erros mostram o motivo real.
export function mensagemDeLogin(error) {
  if (error?.code === 'invalid_credentials' || /invalid login credentials/i.test(error?.message || '')) return 'E-mail ou senha inválidos'
  if (error?.name === 'AuthRetryableFetchError' || error?.status === 0 || /failed to fetch|network/i.test(error?.message || ''))
    return 'Sem conexão com o servidor. Verifique a internet ou se a rede bloqueia o endereço do Supabase.'
  return `Não foi possível entrar: ${error?.message || 'erro desconhecido'}`
}
