import { useEffect, useState, type FormEvent } from 'react'
import { LogoClinica, NOME_APP } from '../components/Marca'
import { useApp } from '../app-context'
import { supabase, configurado } from '../supabase'
import { Campo, useToast } from '../components/ui'
import { erroMsg } from '../util'

export function Login() {
  const toast = useToast()
  const [modo, setModo] = useState<'entrar' | 'cadastrar' | 'esqueci'>('entrar')
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [nome, setNome] = useState('')
  const [tipo, setTipo] = useState<'convite' | 'clinica'>('convite')
  const [clinica, setClinica] = useState('')
  useEffect(() => { document.title = NOME_APP }, [])
  const [ocupado, setOcupado] = useState(false)
  const [aviso, setAviso] = useState('')

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setOcupado(true)
    setAviso('')
    try {
      if (modo === 'entrar') {
        const { error } = await supabase.auth.signInWithPassword({ email, password: senha })
        if (error) throw error
      } else if (modo === 'cadastrar') {
        if (senha.length < 8) throw new Error('A senha precisa ter pelo menos 8 caracteres.')
        if (tipo === 'clinica' && !clinica.trim()) throw new Error('Informe o nome da clínica.')
        const { data, error } = await supabase.auth.signUp({
          email, password: senha,
          options: { data: { nome, clinica: tipo === 'clinica' ? clinica.trim() : '' }, emailRedirectTo: window.location.origin },
        })
        if (error) throw error
        if (!data.session) setAviso('Cadastro feito! Confirme pelo link enviado ao seu e-mail e depois entre.')
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin + '/perfil' })
        if (error) throw error
        setAviso('Se o e-mail estiver cadastrado, você receberá um link para criar nova senha.')
      }
    } catch (err) {
      toast(erroMsg(err), 'erro')
    } finally {
      setOcupado(false)
    }
  }

  return (
    <div className="login">
      <form className="login-caixa" onSubmit={enviar}>
        <LogoClinica logo={null} className="login-marca" />
        <h1>{NOME_APP}</h1>
        <p className="mudo">Sistema de gestão para clínicas</p>
        {!configurado && (
          <div className="alerta alerta-erro">
            Sistema ainda não conectado ao banco de dados. Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY (veja o LEIA-ME).
          </div>
        )}
        {modo === 'cadastrar' && (
          <>
            <div className="escolha-cadastro" role="radiogroup" aria-label="Tipo de cadastro">
              <label className={tipo === 'convite' ? 'ativo' : ''}>
                <input type="radio" name="tipo" checked={tipo === 'convite'} onChange={() => setTipo('convite')} />
                <b>Fui convidado(a)</b><span>Minha clínica já usa o sistema</span>
              </label>
              <label className={tipo === 'clinica' ? 'ativo' : ''}>
                <input type="radio" name="tipo" checked={tipo === 'clinica'} onChange={() => setTipo('clinica')} />
                <b>Cadastrar minha clínica</b><span>Primeiro acesso da clínica</span>
              </label>
            </div>
            {tipo === 'clinica' && (
              <Campo rotulo="Nome da clínica"><input required value={clinica} onChange={e => setClinica(e.target.value)} /></Campo>
            )}
            <Campo rotulo="Nome completo"><input required value={nome} onChange={e => setNome(e.target.value)} autoComplete="name" /></Campo>
          </>
        )}
        <Campo rotulo="E-mail"><input required type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" /></Campo>
        {modo !== 'esqueci' && (
          <Campo rotulo="Senha">
            <input required type="password" value={senha} onChange={e => setSenha(e.target.value)}
              autoComplete={modo === 'entrar' ? 'current-password' : 'new-password'} />
          </Campo>
        )}
        {aviso && <div className="alerta alerta-ok">{aviso}</div>}
        <button className="btn btn-grande" disabled={ocupado}>
          {modo === 'entrar' ? 'Entrar' : modo === 'cadastrar' ? (tipo === 'clinica' ? 'Cadastrar clínica' : 'Criar cadastro') : 'Enviar link'}
        </button>
        <div className="login-links">
          {modo !== 'entrar' && <button type="button" className="link" onClick={() => setModo('entrar')}>Já tenho cadastro</button>}
          {modo !== 'cadastrar' && <button type="button" className="link" onClick={() => setModo('cadastrar')}>Criar cadastro</button>}
          {modo !== 'esqueci' && <button type="button" className="link" onClick={() => setModo('esqueci')}>Esqueci a senha</button>}
        </div>
      </form>
    </div>
  )
}

export function Aguardando() {
  return (
    <div className="login">
      <div className="login-caixa">
        <div className="login-marca">⏳</div>
        <h1>Aguardando liberação</h1>
        <p>Seu acesso ainda não foi liberado. Um gestor da clínica precisa definir seu perfil e marcar <b>Ativo</b> em <b>Configurações → Usuários</b>.</p>
        <button className="btn btn-sec" onClick={() => window.location.reload()}>Verificar novamente</button>
        <button className="btn btn-sec" onClick={() => supabase.auth.signOut()}>Sair</button>
      </div>
    </div>
  )
}

/** Clínica suspensa pelo administrador da plataforma */
export function Suspensa() {
  const { clinica } = useApp()
  return (
    <div className="login">
      <div className="login-caixa">
        <div className="login-marca">⏸</div>
        <h1>Acesso suspenso</h1>
        <p>O acesso da <b>{clinica?.nome || 'clínica'}</b> está suspenso. Os dados continuam guardados. Fale com o suporte do sistema para reativar.</p>
        <button className="btn btn-sec" onClick={() => window.location.reload()}>Verificar novamente</button>
        <button className="btn btn-sec" onClick={() => supabase.auth.signOut()}>Sair</button>
      </div>
    </div>
  )
}

/** Login sem clínica: aceita o convite (se houver) ou cadastra a própria clínica */
export function SemClinica() {
  const { perfil, recarregarTudo } = useApp()
  const toast = useToast()
  const [nomeClinica, setNomeClinica] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [procurou, setProcurou] = useState(false)

  async function procurarConvite(avisar: boolean) {
    setOcupado(true)
    const { data, error } = await supabase.rpc('aceitar_convite')
    setOcupado(false); setProcurou(true)
    if (error) { toast(erroMsg(error), 'erro'); return }
    if (data) { await recarregarTudo(); return }
    if (avisar) toast('Ainda não há convite para ' + (perfil?.email || 'este e-mail'), 'erro')
  }
  useEffect(() => { procurarConvite(false) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function criar(e: FormEvent) {
    e.preventDefault()
    if (!nomeClinica.trim()) return
    setOcupado(true)
    const { error } = await supabase.rpc('criar_minha_clinica', { nome: nomeClinica.trim() })
    setOcupado(false)
    if (error) { toast(erroMsg(error), 'erro'); return }
    await recarregarTudo()
  }

  if (!procurou) return <div className="login"><div className="login-caixa"><p className="mudo">Procurando seu convite…</p></div></div>
  return (
    <div className="login">
      <form className="login-caixa" onSubmit={criar}>
        <div className="login-marca">👋</div>
        <h1>Quase lá, {perfil?.nome?.split(' ')[0]}</h1>
        <p>O e-mail <b>{perfil?.email}</b> ainda não está ligado a nenhuma clínica.</p>
        <p className="mudo pequeno"><b>Trabalha numa clínica que já usa o sistema?</b> Peça ao gestor para te convidar em Configurações → Usuários, com este e-mail, e depois clique abaixo.</p>
        <button type="button" className="btn btn-sec" disabled={ocupado} onClick={() => procurarConvite(true)}>Já fui convidado(a)</button>
        <hr />
        <p className="mudo pequeno"><b>É o responsável por uma clínica nova?</b> Cadastre a clínica e você entra como gestor.</p>
        <Campo rotulo="Nome da clínica"><input value={nomeClinica} onChange={e => setNomeClinica(e.target.value)} /></Campo>
        <button className="btn" disabled={ocupado || !nomeClinica.trim()}>Cadastrar minha clínica</button>
        <div className="login-links"><button type="button" className="link" onClick={() => supabase.auth.signOut()}>Sair</button></div>
      </form>
    </div>
  )
}
