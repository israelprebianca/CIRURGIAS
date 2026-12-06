import { useState, type FormEvent } from 'react'
import { LogoClinica, useMarcaPublica } from '../components/Marca'
import { supabase, configurado } from '../supabase'
import { Campo, useToast } from '../components/ui'
import { erroMsg } from '../util'

export function Login() {
  const toast = useToast()
  const marca = useMarcaPublica()
  const [modo, setModo] = useState<'entrar' | 'cadastrar' | 'esqueci'>('entrar')
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [nome, setNome] = useState('')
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
        const { data, error } = await supabase.auth.signUp({
          email, password: senha, options: { data: { nome }, emailRedirectTo: window.location.origin },
        })
        if (error) throw error
        if (!data.session) setAviso('Cadastro feito! Confirme pelo link enviado ao seu e-mail e depois entre. O gestor precisa liberar seu acesso.')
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
        <LogoClinica logo={marca?.logo} className="login-marca" />
        <h1>{marca?.nome || 'Gestão da clínica'}</h1>
        <p className="mudo">Sistema de gestão</p>
        {!configurado && (
          <div className="alerta alerta-erro">
            Sistema ainda não conectado ao banco de dados. Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY (veja o LEIA-ME).
          </div>
        )}
        {modo === 'cadastrar' && (
          <Campo rotulo="Nome completo"><input required value={nome} onChange={e => setNome(e.target.value)} autoComplete="name" /></Campo>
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
          {modo === 'entrar' ? 'Entrar' : modo === 'cadastrar' ? 'Criar cadastro' : 'Enviar link'}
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
        <p>Seu cadastro foi recebido. Um gestor da clínica precisa definir seu perfil de acesso em <b>Configurações → Usuários</b>.</p>
        <button className="btn btn-sec" onClick={() => window.location.reload()}>Verificar novamente</button>
        <button className="btn btn-sec" onClick={() => supabase.auth.signOut()}>Sair</button>
      </div>
    </div>
  )
}
