// Rotas por perfil (/login, /upa, /prestador, /gestao) e guarda RotaProtegida.
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './data/auth.jsx'
import Layout from './ui/Layout.jsx'
import Login from './ui/Login.jsx'

export function rotaDoPerfil(perfil) {
  return ['upa', 'prestador', 'gestao'].includes(perfil) ? `/${perfil}` : '/login'
}

// Sem sessão -> /login; perfil diferente do exigido -> rota do perfil logado.
export function RotaProtegida({ perfil, children }) {
  const auth = useAuth()
  if (auth.carregando) return <p>Carregando…</p>
  if (!auth.sessao) return <Navigate to="/login" replace />
  if (auth.perfil !== perfil) return <Navigate to={rotaDoPerfil(auth.perfil)} replace />
  return children
}

function Raiz() {
  const { perfil, carregando } = useAuth()
  return carregando ? <p>Carregando…</p> : <Navigate to={rotaDoPerfil(perfil)} replace />
}

function PaginaLogin() {
  const { perfil, sessao } = useAuth()
  if (sessao && perfil) return <Navigate to={rotaDoPerfil(perfil)} replace />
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
