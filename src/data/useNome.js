// Guarda o "Seu nome" (assinatura das gravações) no localStorage.
import { useState } from 'react'

const CHAVE = 'remocoes-nome'

export function useNome() {
  const [nome, setNomeEstado] = useState(() => localStorage.getItem(CHAVE) || '')
  const setNome = (v) => { localStorage.setItem(CHAVE, v); setNomeEstado(v) }
  return [nome, setNome]
}
