import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppProvider, useApp } from './app-context'
import { ToastProvider, Carregando } from './components/ui'
import { Layout } from './components/Layout'
import { Login, Aguardando, SemClinica, Suspensa } from './pages/Login'
import { Plataforma } from './pages/Plataforma'
import { Inicio } from './pages/Inicio'
import { Atendimentos } from './pages/Atendimentos'
import { Pendencias } from './pages/Pendencias'
import { NotasFiscais } from './pages/NotasFiscais'
import { Cirurgias } from './pages/Cirurgias'
import { Mensagens } from './pages/Mensagens'
import { Despesas } from './pages/Despesas'
import { Caixa } from './pages/Caixa'
import { Configuracoes } from './pages/Configuracoes'
import { Perfil } from './pages/Perfil'
import { Planos } from './pages/Planos'
import { Rastreio } from './pages/Rastreio'
import { Marketing } from './pages/Marketing'
import { PesquisaPublica } from './pages/PesquisaPublica'
import type { Papel } from './types'
import type { ReactNode } from 'react'

function Restrito({ papeis, children }: { papeis: Papel[]; children: ReactNode }) {
  const { eh } = useApp()
  return eh(...papeis) ? <>{children}</> : <Navigate to="/" replace />
}

function Rotas() {
  const { session, perfil, clinica, carregando, cad, falha } = useApp()
  if (carregando) return <div className="tela-cheia"><Carregando /></div>
  if (!session) return <Login />
  if (falha) return (
    <div className="tela-cheia">
      <div className="login-caixa">
        <div className="login-marca">⚠️</div>
        <h1>Sem conexão com o servidor</h1>
        <p className="mudo">Verifique a internet e tente novamente.</p>
        <button className="btn" onClick={() => window.location.reload()}>Tentar novamente</button>
      </div>
    </div>
  )
  if (!perfil) return <div className="tela-cheia"><Carregando /></div>
  if (!perfil.clinica_id) return <SemClinica />
  if (clinica && !clinica.ativa) return <Suspensa />
  if (!perfil.ativo || !perfil.papel) return <Aguardando />
  if (!cad.config) return <div className="tela-cheia"><Carregando /></div>
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Inicio />} />
        <Route path="atendimentos" element={<Atendimentos />} />
        <Route path="pendencias" element={<Pendencias />} />
        <Route path="planos" element={<Planos />} />
        <Route path="rastreio" element={<Rastreio />} />
        <Route path="marketing" element={<Restrito papeis={['gestor', 'financeiro', 'secretaria']}><Marketing /></Restrito>} />
        <Route path="cirurgias" element={<Cirurgias />} />
        <Route path="notas-fiscais" element={<Restrito papeis={['gestor', 'financeiro', 'secretaria']}><NotasFiscais /></Restrito>} />
        <Route path="mensagens" element={<Mensagens />} />
        <Route path="caixa" element={<Restrito papeis={['gestor', 'financeiro', 'secretaria']}><Caixa /></Restrito>} />
        <Route path="despesas" element={<Restrito papeis={['gestor', 'financeiro']}><Despesas /></Restrito>} />
        <Route path="configuracoes" element={<Restrito papeis={['gestor']}><Configuracoes /></Restrito>} />
        <Route path="perfil" element={<Perfil />} />
        {perfil.admin_plataforma && <Route path="plataforma" element={<Plataforma />} />}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  // Página pública da pesquisa de satisfação (paciente, sem login)
  const pesquisa = window.location.pathname.match(/^\/pesquisa\/([^/]+)/)
  if (pesquisa) return <ToastProvider><PesquisaPublica token={pesquisa[1]} /></ToastProvider>
  return (
    <BrowserRouter>
      <ToastProvider>
        <AppProvider>
          <Rotas />
        </AppProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}
