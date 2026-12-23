// Rotas por perfil (/login, /upa, /prestador, /gestao) e guarda RotaProtegida.
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './data/auth.jsx'
import Layout from './ui/Layout.jsx'
import Login from './ui/Login.jsx'
import Spin from './ui/Carregando.jsx'

export function rotaDoPerfil(perfil) {
  return ['upa', 'prestador', 'gestao'].includes(perfil) ? `/${perfil}` : '/login'
}

// Enquanto o perfil não foi lido; se a leitura falhou, avisa que está tentando de novo (auth.jsx).
function Carregando() {
  const { erroPerfil } = useAuth()
  return <Spin tela texto={erroPerfil || 'Carregando…'} />
}

// Sessão válida, mas a consulta a perfis funcionou e não há linha para o usuário.
function SemPerfil() {
  const { sair } = useAuth()
  return (
    <main className="wrap">
      <p role="alert">Conta sem perfil: este usuário entrou, mas não tem acesso ao painel. Peça ao responsável pelo sistema para cadastrar o perfil (docs/OPERACAO.md).</p>
      <button onClick={sair}>Sair</button>
    </main>
  )
}

// Sem sessão -> /login; perfil diferente do exigido -> rota do perfil logado.
export function RotaProtegida({ perfil, children }) {
  const auth = useAuth()
  if (auth.carregando) return <Carregando />
  if (!auth.sessao) return <Navigate to="/login" replace />
  if (auth.perfil !== perfil) return <Navigate to={rotaDoPerfil(auth.perfil)} replace />
  return children
}

function Raiz() {
  const { perfil, carregando } = useAuth()
  return carregando ? <Carregando /> : <Navigate to={rotaDoPerfil(perfil)} replace />
}

function PaginaLogin() {
  const { perfil, sessao, carregando } = useAuth()
  if (sessao && carregando) return <Carregando />
  if (sessao && perfil) return <Navigate to={rotaDoPerfil(perfil)} replace />
  if (sessao) return <SemPerfil />
  return <Login />
}

export function Rotas() {
  return (
    <Routes>
      <Route path="/login" element={<PaginaLogin />} />
      {['upa', 'prestador', 'gestao'].map((p) => (
        <Route key={p} path={`/${p}`} element={<RotaProtegida perfil={p}><Layout perfil={p} /></RotaProtegida>} />
      ))}
      <Route path="*" element={<Raiz />} />
    </Routes>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider><Rotas /></AuthProvider>
    </BrowserRouter>
  )
}
