import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * Nome do aplicativo instalado (ícone no celular/computador) por clínica.
 * Defina no Netlify: VITE_NOME_APP (ex.: "Clínica da Dor Medianeira") e VITE_NOME_CURTO (ex.: "Clínica da Dor").
 * Dentro do sistema, o nome exibido vem de Configurações → Clínica.
 */
function nomeDoApp(nome: string, curto: string): Plugin {
  return {
    name: 'nome-do-app',
    transformIndexHtml: html => html.replaceAll('__NOME_APP__', nome).replaceAll('__NOME_CURTO__', curto),
    closeBundle() {
      const arq = resolve(__dirname, 'dist/manifest.webmanifest')
      if (!existsSync(arq)) return
      const m = JSON.parse(readFileSync(arq, 'utf8'))
      m.name = nome; m.short_name = curto
      writeFileSync(arq, JSON.stringify(m, null, 2))
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, __dirname, 'VITE_')
  const nome = env.VITE_NOME_APP || 'Gestão da Clínica'
  const curto = env.VITE_NOME_CURTO || nome.slice(0, 20)
  return { plugins: [react(), nomeDoApp(nome, curto)] }
})
