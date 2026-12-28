// Tela de login (e-mail + senha) no visual de fieldset do protótipo.
import { useState } from 'react'
import { useAuth } from '../data/auth.jsx'
import BotaoTema from './BotaoTema.jsx'
import { version } from '../../package.json'

export default function Login() {
  const { entrar } = useAuth()
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function enviar(e) {
    e.preventDefault()
    setEnviando(true); setErro('')
    try { await entrar(email, senha) } catch (err) { setErro(err.message) }
    setEnviando(false)
  }

  return (
    <>
      <header className="topo"><div className="wrap topo-linha"><div className="marca"><span className="marca-sinal" aria-hidden="true" /><div><h1>Controle de remoções</h1><p>UPA Zona Noroeste</p></div></div><div className="perfil"><BotaoTema /></div></div></header>
      <main className="wrap login">
        <form onSubmit={enviar}>
          <fieldset>
            <legend>Entrar</legend>
            <label>E-mail<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" /></label>
            <label>Senha<input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} required autoComplete="current-password" /></label>
            {erro && <p role="alert" className="wide">{erro}</p>}
            <button className="pri wide" type="submit" disabled={enviando}>Entrar</button>
          </fieldset>
        </form>
        <p className="versao">Versão {version}</p>
      </main>
    </>
  )
}
