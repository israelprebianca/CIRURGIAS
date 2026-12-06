import { useCallback, useEffect, useRef, useState } from 'react'
import { LogoClinica } from './Marca'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { supabase } from '../supabase'
import { useApp } from '../app-context'
import type { Notificacao, Papel } from '../types'
import { dataHoraBR, PAPEIS } from '../util'

interface Item { to: string; rotulo: string; icone: string; papeis: Papel[] }

const MENU: Item[] = [
  { to: '/', rotulo: 'Início', icone: '🏠', papeis: ['gestor', 'financeiro', 'secretaria', 'medico'] },
  { to: '/atendimentos', rotulo: 'Atendimentos', icone: '🩺', papeis: ['gestor', 'financeiro', 'secretaria', 'medico'] },
  { to: '/pendencias', rotulo: 'Pendências', icone: '📌', papeis: ['gestor', 'financeiro', 'secretaria', 'medico'] },
  { to: '/marketing', rotulo: 'Leads e marketing', icone: '📣', papeis: ['gestor', 'financeiro', 'secretaria'] },
  { to: '/rastreio', rotulo: 'Rastreio', icone: '🔁', papeis: ['gestor', 'financeiro', 'secretaria', 'medico'] },
  { to: '/planos', rotulo: 'Planos', icone: '📋', papeis: ['gestor', 'financeiro', 'secretaria', 'medico'] },
  { to: '/cirurgias', rotulo: 'Cirurgias', icone: '🏥', papeis: ['gestor', 'financeiro', 'secretaria', 'medico'] },
  { to: '/notas-fiscais', rotulo: 'Notas fiscais', icone: '🧾', papeis: ['gestor', 'financeiro', 'secretaria'] },
  { to: '/mensagens', rotulo: 'Mensagens', icone: '💬', papeis: ['gestor', 'secretaria', 'medico', 'financeiro'] },
  { to: '/caixa', rotulo: 'Caixa do dia', icone: '💵', papeis: ['gestor', 'financeiro', 'secretaria'] },
  { to: '/despesas', rotulo: 'Despesas', icone: '📉', papeis: ['gestor', 'financeiro'] },
  { to: '/configuracoes', rotulo: 'Configurações', icone: '⚙️', papeis: ['gestor'] },
]

function Sino() {
  const { session } = useApp()
  const nav = useNavigate()
  const [itens, setItens] = useState<Notificacao[]>([])
  const [aberto, setAberto] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const uid = session?.user.id

  const carregar = useCallback(async () => {
    if (!uid) return
    const { data } = await supabase.from('notificacoes').select('*').eq('usuario_id', uid)
      .order('created_at', { ascending: false }).limit(30)
    setItens((data as Notificacao[]) || [])
  }, [uid])

  useEffect(() => {
    if (!uid) return
    carregar()
    const t = window.setInterval(carregar, 60000)
    const canal = supabase.channel('notif-' + uid)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notificacoes', filter: `usuario_id=eq.${uid}` },
        () => carregar())
      .subscribe()
    return () => { window.clearInterval(t); supabase.removeChannel(canal) }
  }, [uid, carregar])

  useEffect(() => {
    const fora = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false) }
    document.addEventListener('mousedown', fora)
    return () => document.removeEventListener('mousedown', fora)
  }, [])

  const naoLidas = itens.filter(i => !i.lida).length

  async function abrir(n: Notificacao) {
    setAberto(false)
    if (!n.lida) {
      await supabase.from('notificacoes').update({ lida: true }).eq('id', n.id)
      carregar()
    }
    if (n.link) nav(n.link)
  }
  async function lerTodas() {
    await supabase.from('notificacoes').update({ lida: true }).eq('usuario_id', uid!).eq('lida', false)
    carregar()
  }

  return (
    <div className="sino" ref={ref}>
      <button className="btn-icone sino-btn" aria-label={`Notificações (${naoLidas} novas)`} onClick={() => setAberto(a => !a)}>
        🔔{naoLidas > 0 && <span className="sino-num">{naoLidas > 9 ? '9+' : naoLidas}</span>}
      </button>
      {aberto && (
        <div className="sino-painel">
          <div className="sino-cab">
            <strong>Notificações</strong>
            {naoLidas > 0 && <button className="link" onClick={lerTodas}>Marcar todas como lidas</button>}
          </div>
          {itens.length === 0 && <div className="vazio">Nada por aqui.</div>}
          {itens.map(n => (
            <button key={n.id} className={`sino-item ${n.lida ? '' : 'sino-nova'}`} onClick={() => abrir(n)}>
              <strong>{n.titulo}</strong>
              {n.corpo && <span>{n.corpo}</span>}
              <span className="mudo">{dataHoraBR(n.created_at)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function Layout() {
  const { perfil, papel, cad } = useApp()
  const [menuAberto, setMenuAberto] = useState(false)
  const nav = useNavigate()
  const itens = MENU.filter(i => papel && i.papeis.includes(papel))

  return (
    <div className="app">
      <header className="topo">
        <button className="btn-icone so-celular" aria-label="Menu" onClick={() => setMenuAberto(a => !a)}>☰</button>
        <div className="marca" onClick={() => nav('/')}>
          <LogoClinica logo={cad.config?.logo} className="marca-icone" />
          <div>
            <div className="marca-nome">{cad.config?.nome_clinica || 'Gestão da clínica'}</div>
            <div className="marca-sub">{perfil?.nome} · {papel ? PAPEIS[papel] : ''}</div>
          </div>
        </div>
        <div className="topo-acoes">
          <Sino />
          <NavLink to="/perfil" className="btn-icone" aria-label="Meu perfil">👤</NavLink>
        </div>
      </header>
      <div className="corpo">
        <nav className={`menu ${menuAberto ? 'menu-aberto' : ''}`} onClick={() => setMenuAberto(false)}>
          {itens.map(i => (
            <NavLink key={i.to} to={i.to} end={i.to === '/'} className={({ isActive }) => `menu-item ${isActive ? 'ativo' : ''}`}>
              <span className="menu-icone" aria-hidden>{i.icone}</span>{i.rotulo}
            </NavLink>
          ))}
          {cad.config?.link_controle_cirurgico && papel === 'gestor' && (
            <a className="menu-item" href={cad.config.link_controle_cirurgico} target="_blank" rel="noreferrer">
              <span className="menu-icone" aria-hidden>🔗</span>Controle Cirúrgico ↗
            </a>
          )}
          {perfil?.admin_plataforma && (
            <NavLink to="/plataforma" className={({ isActive }) => `menu-item ${isActive ? 'ativo' : ''}`}>
              <span className="menu-icone" aria-hidden>🛰</span>Plataforma
            </NavLink>
          )}
          <button className="menu-item menu-sair" onClick={() => supabase.auth.signOut()}>
            <span className="menu-icone" aria-hidden>↩</span>Sair
          </button>
        </nav>
        <main className="conteudo"><Outlet /></main>
      </div>
    </div>
  )
}
