import { useState } from 'react'
import { supabase } from '../supabase'
import { useApp } from '../app-context'
import { Campo, useToast } from '../components/ui'
import { erroMsg, PAPEIS } from '../util'

export function Perfil() {
  const { perfil, recarregarPerfil, recarregarCadastros } = useApp()
  const toast = useToast()
  const [nome, setNome] = useState(perfil?.nome || '')
  const [tel, setTel] = useState(perfil?.telefone || '')
  const [senha, setSenha] = useState('')

  async function salvar() {
    const { error } = await supabase.from('profiles').update({ nome: nome.trim(), telefone: tel.trim() || null }).eq('id', perfil!.id)
    if (error) { toast(erroMsg(error), 'erro'); return }
    toast('Dados atualizados'); recarregarPerfil(); recarregarCadastros()
  }
  async function trocarSenha() {
    if (senha.length < 8) { toast('A senha precisa ter pelo menos 8 caracteres', 'erro'); return }
    const { error } = await supabase.auth.updateUser({ password: senha })
    if (error) { toast(erroMsg(error), 'erro'); return }
    setSenha(''); toast('Senha alterada')
  }

  return (
    <div>
      <div className="pagina-cab"><h1>Meu perfil</h1></div>
      <div className="cartao" style={{ maxWidth: 560 }}>
        <p className="mudo">{perfil?.email} · {perfil?.papel ? PAPEIS[perfil.papel] : 'sem perfil'}</p>
        <Campo rotulo="Nome"><input value={nome} onChange={e => setNome(e.target.value)} /></Campo>
        <Campo rotulo="Telefone"><input value={tel} onChange={e => setTel(e.target.value)} /></Campo>
        <button className="btn" onClick={salvar}>Salvar</button>
      </div>
      <div className="cartao" style={{ maxWidth: 560, marginTop: 16 }}>
        <Campo rotulo="Nova senha"><input type="password" autoComplete="new-password" value={senha} onChange={e => setSenha(e.target.value)} /></Campo>
        <button className="btn btn-sec" onClick={trocarSenha}>Alterar senha</button>
      </div>
    </div>
  )
}
