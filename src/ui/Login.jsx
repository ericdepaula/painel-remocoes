// Tela de login (versão 2.0.0): faixa da marca com o caminho da remoção e, ao lado, "Quem está no plantão?" com as
// contas que já entraram neste aparelho (contasSalvas). Tocar numa conta pede só a senha; "Entrar com outra conta"
// abre e-mail + senha; "Remover contas" tira uma conta só deste aparelho. Sem contas salvas, vai direto a e-mail + senha.
import { useState } from 'react'
import { useAuth } from '../data/auth.jsx'
import { lerContas, esquecerConta } from '../data/contasSalvas.js'
import { formatarCurto } from '../lib/tempo.js'
import BotaoTema from './BotaoTema.jsx'
import { version } from '../../package.json'

const PERFIL = { upa: 'UPA', prestador: 'Prestador', gestao: 'Gestão' }
const iniciais = (c) => (c.nome ? c.nome.trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join('') : c.email.slice(0, 2)).toUpperCase()
const titulo = (c) => c.nome || c.email

function Iniciais({ conta }) {
  return <span className={`conta-ini ${conta.perfil || ''}`} aria-hidden="true">{iniciais(conta)}</span>
}

function CampoSenha({ senha, setSenha }) {
  const [ver, setVer] = useState(false)
  return (
    <label>Senha
      <span className="campo-senha">
        <input type={ver ? 'text' : 'password'} value={senha} onChange={(e) => setSenha(e.target.value)} required autoComplete="current-password" autoFocus />
        <button type="button" onClick={() => setVer(!ver)} aria-pressed={ver}>{ver ? 'Ocultar' : 'Mostrar'}</button>
      </span>
    </label>
  )
}

export default function Login() {
  const { entrar } = useAuth()
  const [contas, setContas] = useState(lerContas)
  const [modo, setModo] = useState(() => (lerContas().length ? 'escolher' : 'outra'))
  const [escolhida, setEscolhida] = useState(null)
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  const ir = (m) => { setModo(m); setErro(''); setSenha('') }

  async function enviar(e) {
    e.preventDefault()
    setEnviando(true); setErro('')
    try { await entrar(modo === 'senha' ? escolhida.email : email, senha) } catch (err) { setErro(err.message) }
    setEnviando(false)
  }

  function remover(c) {
    const l = esquecerConta(c.email)
    setContas(l)
    if (!l.length) ir('outra')
  }

  let corpo
  if (modo === 'escolher' || modo === 'remover') {
    const removendo = modo === 'remover'
    corpo = (
      <>
        <h2>{removendo ? 'Remover contas' : 'Quem está no plantão?'}</h2>
        <p className="entrada-sub">{removendo ? 'A conta sai só deste aparelho. Ela continua funcionando.' : 'Escolha sua conta e digite a senha.'}</p>
        <ul className={`contas${removendo ? ' removendo' : ''}`}>
          {contas.map((c) => {
            const dentro = <><Iniciais conta={c} /><span className="conta-nome-t">{titulo(c)}</span>
              <span className="conta-meta"><b>{PERFIL[c.perfil] || 'Conta'}</b> · último acesso {formatarCurto(c.em)}</span></>
            return (
              <li key={c.email}>
                {removendo
                  ? <div className="conta">{dentro}<button type="button" className="conta-x" onClick={() => remover(c)} aria-label={`Remover ${titulo(c)} deste aparelho`}>×</button></div>
                  : <button type="button" className="conta" onClick={() => { setEscolhida(c); ir('senha') }}>{dentro}</button>}
              </li>
            )
          })}
        </ul>
        <div className="entrada-botoes">
          {removendo
            ? <button type="button" onClick={() => ir('escolher')}>Concluir</button>
            : <><button type="button" onClick={() => { setEmail(''); ir('outra') }}>Entrar com outra conta</button>
              <button type="button" className="entrada-link" onClick={() => ir('remover')}>Remover contas deste aparelho</button></>}
        </div>
      </>
    )
  } else {
    const comConta = modo === 'senha'
    corpo = (
      <>
        {comConta
          ? <div className="conta escolhida"><Iniciais conta={escolhida} /><span className="conta-nome-t">{titulo(escolhida)}</span>
              <span className="conta-meta"><b>{PERFIL[escolhida.perfil] || 'Conta'}</b>{escolhida.nome && <> · {escolhida.email}</>}</span>
              <button type="button" className="entrada-link conta-trocar" onClick={() => ir('escolher')}>Trocar</button></div>
          : <><h2>Entrar</h2><p className="entrada-sub">Use o e-mail e a senha da sua conta.</p></>}
        <form onSubmit={enviar} className="entrada-form">
          {!comConta && <label>E-mail<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" autoFocus /></label>}
          <CampoSenha senha={senha} setSenha={setSenha} />
          {erro && <p role="alert" className="entrada-erro">{erro}</p>}
          <button className="pri" type="submit" disabled={enviando}>{comConta && escolhida.nome ? `Entrar como ${escolhida.nome.trim().split(/\s+/)[0]}` : 'Entrar'}</button>
        </form>
        {!comConta && contas.length > 0 && <div className="entrada-botoes"><button type="button" className="entrada-link" onClick={() => ir('escolher')}>Voltar para as contas salvas</button></div>}
      </>
    )
  }

  return (
    <div className="entrada">
      <aside className="entrada-lado">
        <div className="marca"><span className="marca-sinal" aria-hidden="true" /><div><h1>Controle de remoções</h1><p>UPA Zona Noroeste</p></div></div>
        <div className="entrada-tema"><BotaoTema /></div>
        <p className="entrada-frase">Da solicitação à chegada da ambulância.</p>
        <div className="rota" aria-hidden="true"><span className="rota-linha" /><ol><li>Solicitada</li><li>A caminho</li><li>Chegou</li></ol></div>
        <p className="versao">Versão {version}</p>
      </aside>
      <main className="entrada-conteudo"><div className="entrada-caixa">{corpo}</div></main>
    </div>
  )
}
