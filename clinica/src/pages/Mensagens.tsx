import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase'
import { useApp } from '../app-context'
import type { Mensagem } from '../types'
import { Campo, Carregando, Modal, Vazio, confirmar, useToast } from '../components/ui'
import { erroMsg, linkWhatsApp, norm } from '../util'

function Editor({ m, categorias, podeExcluir, onClose, onSalvo }: { m: Partial<Mensagem>; categorias: string[]; podeExcluir: boolean; onClose: () => void; onSalvo: () => void }) {
  const toast = useToast()
  const [f, setF] = useState({ categoria: m.categoria || '', titulo: m.titulo || '', texto: m.texto || '', ordem: m.ordem ?? 0, ativo: m.ativo ?? true })
  async function salvar() {
    if (!f.categoria.trim() || !f.titulo.trim() || !f.texto.trim()) { toast('Preencha categoria, título e texto', 'erro'); return }
    const r = m.id ? await supabase.from('mensagens').update(f).eq('id', m.id) : await supabase.from('mensagens').insert(f)
    if (r.error) { toast(erroMsg(r.error), 'erro'); return }
    toast('Mensagem salva'); onSalvo(); onClose()
  }
  async function excluir() {
    if (!confirmar('Excluir esta mensagem?')) return
    const r = await supabase.from('mensagens').delete().eq('id', m.id!)
    if (r.error) { toast(erroMsg(r.error), 'erro'); return }
    onSalvo(); onClose()
  }
  return (
    <Modal titulo={m.id ? 'Editar mensagem' : 'Nova mensagem'} onClose={onClose} largo
      rodape={<>{m.id && podeExcluir && <button className="btn btn-sec" onClick={excluir}>Excluir</button>}<button className="btn" onClick={salvar}>Salvar</button></>}>
      <div className="grade-2">
        <Campo rotulo="Categoria">
          <input list="cats-msg" value={f.categoria} onChange={e => setF({ ...f, categoria: e.target.value })} />
          <datalist id="cats-msg">{categorias.map(c => <option key={c} value={c} />)}</datalist>
        </Campo>
        <Campo rotulo="Título"><input value={f.titulo} onChange={e => setF({ ...f, titulo: e.target.value })} /></Campo>
        <Campo rotulo="Ordem"><input type="number" value={f.ordem} onChange={e => setF({ ...f, ordem: Number(e.target.value) })} /></Campo>
        <label className="check"><input type="checkbox" checked={f.ativo} onChange={e => setF({ ...f, ativo: e.target.checked })} /> Ativa (aparece para a equipe)</label>
      </div>
      <Campo rotulo="Texto" dica="Use {paciente} onde o nome do paciente deve entrar, {clinica} para o nome da clínica e {medico} para o médico principal. Trechos entre [colchetes] ficam destacados para lembrar de completar." largo>
        <textarea rows={14} value={f.texto} onChange={e => setF({ ...f, texto: e.target.value })} />
      </Campo>
    </Modal>
  )
}

/** Destaca [trechos a preencher] */
function TextoMsg({ texto }: { texto: string }) {
  const partes = texto.split(/(\[[^\]]+\])/g)
  return <div className="msg-texto">{partes.map((p, i) => p.startsWith('[') ? <mark key={i}>{p}</mark> : <span key={i}>{p}</span>)}</div>
}

export function Mensagens() {
  const { eh, preencher, cad } = useApp()
  const toast = useToast()
  const gestor = eh('gestor')
  const editor = eh('gestor', 'secretaria')
  const [lista, setLista] = useState<Mensagem[] | null>(null)
  const [cat, setCat] = useState('')
  const [busca, setBusca] = useState('')
  const [nome, setNome] = useState('')
  const [tel, setTel] = useState('')
  const [editar, setEditar] = useState<Partial<Mensagem> | null>(null)

  const carregar = useCallback(async () => {
    const { data } = await supabase.from('mensagens').select('*').order('ordem').order('titulo')
    setLista((data as Mensagem[]) || [])
  }, [])
  useEffect(() => { carregar() }, [carregar])

  const visiveis = (lista || []).filter(m => m.ativo || editor)
  const categorias = useMemo(() => [...new Set(visiveis.map(m => m.categoria))], [visiveis])
  const t = norm(busca.trim())
  const filtrada = visiveis.filter(m => (!cat || m.categoria === cat) && (!t || norm(m.titulo + ' ' + m.texto).includes(t)))

  const montar = (m: Mensagem) => {
    const n = nome.trim().split(' ')[0]
    const base = preencher(m.texto)
    if (n) return base.replace(/\{paciente\}/g, n)
    return base
      .replace(/,\s*\{paciente\}/g, '')
      .replace(/\{paciente\},\s*(\S)/g, (_, c: string) => c.toUpperCase())
      .replace(/\{paciente\}/g, '')
  }

  async function usar(m: Mensagem, como: 'copiar' | 'whats') {
    const texto = montar(m)
    if (/\[[^\]]+\]/.test(texto) && !confirmar('Esta mensagem ainda tem trechos entre [colchetes] para preencher. Usar mesmo assim?')) return
    if (como === 'copiar') {
      try { await navigator.clipboard.writeText(texto); toast('Mensagem copiada! Cole no WhatsApp.') }
      catch { toast('Não foi possível copiar automaticamente', 'erro') }
    } else {
      window.open(linkWhatsApp(tel, texto), '_blank')
    }
    supabase.rpc('registrar_uso_mensagem', { mensagem: m.id }).then(() => {})
  }

  return (
    <div>
      <div className="pagina-cab">
        <div>
          <h1>Mensagens de WhatsApp</h1>
          <p className="mudo">Respostas prontas para apresentar {cad.config?.medico_principal || 'o médico'} e responder objeções.{editor && ' Clique em “Editar modelo” para mudar o texto de qualquer mensagem.'}</p>
        </div>
        {editor && <button className="btn" onClick={() => setEditar({ categoria: cat })}>+ Nova mensagem</button>}
      </div>
      <div className="filtros">
        <Campo rotulo="Nome do paciente"><input value={nome} placeholder="Entra no lugar de {paciente}" onChange={e => setNome(e.target.value)} /></Campo>
        <Campo rotulo="WhatsApp do paciente"><input inputMode="tel" value={tel} placeholder="(45) 99999-9999" onChange={e => setTel(e.target.value)} /></Campo>
        <Campo rotulo="Buscar"><input value={busca} placeholder="caro, medo, convênio…" onChange={e => setBusca(e.target.value)} /></Campo>
      </div>
      <div className="chips" style={{ marginBottom: 12 }}>
        <button className={`chip ${cat === '' ? 'chip-on' : ''}`} onClick={() => setCat('')}>Todas</button>
        {categorias.map(c => <button key={c} className={`chip ${cat === c ? 'chip-on' : ''}`} onClick={() => setCat(c)}>{c}</button>)}
      </div>
      {!lista ? <Carregando /> : filtrada.length === 0 ? <Vazio>Nenhuma mensagem encontrada.</Vazio> : (
        <div className="cartoes cartoes-largos">
          {filtrada.map(m => (
            <div key={m.id} className={`cartao ${m.ativo ? '' : 'inativo'}`}>
              <div className="cartao-topo">
                <div><span className="mudo pequeno">{m.categoria}</span><br /><strong>{preencher(m.titulo)}</strong></div>
                {gestor && <span className="mudo pequeno">usada {m.usos}x</span>}
              </div>
              <TextoMsg texto={montar(m)} />
              <div className="linha-botoes">
                <button className="btn btn-sec btn-peq" onClick={() => usar(m, 'copiar')}>📋 Copiar</button>
                <button className="btn btn-ok btn-peq" onClick={() => usar(m, 'whats')}>💬 Abrir no WhatsApp</button>
                {editor && <button className="btn btn-sec btn-peq" onClick={() => setEditar(m)}>✏️ Editar modelo</button>}
              </div>
            </div>
          ))}
        </div>
      )}
      {editar && <Editor m={editar} categorias={categorias} podeExcluir={gestor} onClose={() => setEditar(null)} onSalvo={carregar} />}
    </div>
  )
}
