// Configuração do Vite + Vitest (jsdom, globais habilitados).
// Build local de produção: `npm run build:producao` (= vite build --mode producao), que lê o .env.producao.
// Nesse modo a guarda abaixo para o build se o .env.producao não tiver as 3 VITE_* ou apontar para o projeto
// de desenvolvimento (scripts/guarda.mjs). O build da Cloudflare (Git) usa `npm run build` e as variáveis
// cadastradas no painel dela; não passa por aqui.
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'
import { faltamVarsBuild, lerArquivoEnv, recusaBuildProducao, recusaChaveSecreta } from './scripts/guarda.mjs'

const raiz = dirname(fileURLToPath(import.meta.url))

export default defineConfig(({ command, mode }) => {
  // Nunca deixa uma chave secreta ir para o navegador (dev, build e build:producao; inclui variáveis do painel da Cloudflare).
  const secreta = recusaChaveSecreta(loadEnv(mode, raiz, 'VITE_'))
  if (secreta) throw new Error(secreta)
  if (command === 'build') {
    const falta = faltamVarsBuild(loadEnv(mode, raiz, 'VITE_'))
    if (falta) throw new Error(falta)
  }
  if (mode === 'producao') {
    const recusa = recusaBuildProducao(
      lerArquivoEnv(join(raiz, '.env.producao')),
      lerArquivoEnv(join(raiz, '.env'))?.SUPABASE_DEV_REF,
    )
    if (recusa) throw new Error(recusa)
  }
  return {
    plugins: [react()],
    test: { environment: 'jsdom', globals: true, setupFiles: ['./tests/setup.js'] },
  }
})
