// Nome que assina as gravações. Conta com nome (perfis.nome, migration 0013): é ele, fixo, e o banco também o
// impõe. Conta sem nome (login compartilhado): o "Seu nome" digitado, guardado no localStorage do aparelho.
// Devolve [nome, setNome, fixo]; com `fixo`, a tela mostra "Conectado como …" no lugar do campo.
import { useState } from 'react'
import { useAuth } from './auth.jsx'

const CHAVE = 'remocoes-nome'
const nada = () => {}

export function useNome() {
  const conta = useAuth()?.nomeConta || ''
  const [nome, setNomeEstado] = useState(() => localStorage.getItem(CHAVE) || '')
  const setNome = (v) => { localStorage.setItem(CHAVE, v); setNomeEstado(v) }
  return conta ? [conta, nada, true] : [nome, setNome, false]
}
