import { useEffect, useRef, useState } from 'react'
import { supabase } from '../supabase'
import type { Paciente } from '../types'
import { useApp } from '../app-context'
import { Campo, useToast } from './ui'
import { erroMsg, fmtTel, norm, soDigitos } from '../util'

/**
 * Busca de paciente com cadastro rápido.
 * No cadastro novo, pede a ORIGEM (como conheceu a clínica) — obrigatório.
 */
export function PacienteBusca({ valor, onChange, autoFocus }: {
  valor: Paciente | null
  onChange: (p: Paciente | null) => void
  autoFocus?: boolean
}) {
  const { cad } = useApp()
  const toast = useToast()
  const [texto, setTexto] = useState('')
  const [res, setRes] = useState<Paciente[]>([])
  const [aberto, setAberto] = useState(false)
  const [novo, setNovo] = useState(false)
  const [form, setForm] = useState({ nome: '', telefone: '', cpf: '', nascimento: '', origem_id: '', indicado_por: '' })
  const [salvando, setSalvando] = useState(false)
  const timer = useRef<number>(0)

  useEffect(() => {
    window.clearTimeout(timer.current)
    const t = texto.trim()
    if (t.length < 2) { setRes([]); return }
    timer.current = window.setTimeout(async () => {
      const dig = t.replace(/\D/g, '')
      let q = supabase.from('pacientes').select('*').limit(8)
      q = dig.length >= 4
        ? q.or(`telefone.ilike.%${dig}%,cpf.ilike.%${dig}%`)
        : q.ilike('nome', `%${t.replace(/[%_,()]/g, ' ')}%`)
      const { data } = await q.order('nome')
      setRes((data as Paciente[]) || [])
      setAberto(true)
    }, 250)
  }, [texto])

  const origens = cad.origens.filter(o => o.ativo)
  const origemSel = origens.find(o => o.id === form.origem_id)
  const nomeOrigem = (id: string | null) => cad.origens.find(o => o.id === id)?.nome

  async function salvarNovo() {
    if (!form.nome.trim()) { toast('Informe o nome do paciente', 'erro'); return }
    if (!form.origem_id) { toast('Informe como o paciente conheceu a clínica', 'erro'); return }
    setSalvando(true)
    const { data, error } = await supabase.from('pacientes').insert({
      nome: form.nome.trim(),
      telefone: soDigitos(form.telefone) || null,
      cpf: soDigitos(form.cpf) || null,
      data_nascimento: form.nascimento || null,
      situacao_lead: 'agendou',
      origem_id: form.origem_id,
      indicado_por: origemSel?.pede_quem ? form.indicado_por.trim() || null : null,
    }).select().single()
    setSalvando(false)
    if (error) { toast(erroMsg(error), 'erro'); return }
    onChange(data as Paciente)
    setNovo(false)
    setTexto('')
  }

  if (valor) {
    return (
      <div className="paciente-sel">
        <div>
          <strong>{valor.nome}</strong>
          {valor.telefone && <span className="mudo"> · {fmtTel(valor.telefone)}</span>}
        </div>
        <button type="button" className="btn btn-sec btn-peq" onClick={() => onChange(null)}>Trocar</button>
      </div>
    )
  }

  if (novo) {
    return (
      <div className="caixa-destaque">
        <div className="grade-2">
          <Campo rotulo="Nome do paciente *"><input autoFocus value={form.nome} onChange={e => setForm({ ...form, nome: e.target.value })} /></Campo>
          <Campo rotulo="Telefone / WhatsApp"><input inputMode="tel" value={form.telefone} onChange={e => setForm({ ...form, telefone: e.target.value })} /></Campo>
          <Campo rotulo="CPF"><input inputMode="numeric" value={form.cpf} onChange={e => setForm({ ...form, cpf: e.target.value })} /></Campo>
          <Campo rotulo="Data de nascimento" dica="Para a mensagem de aniversário"><input type="date" value={form.nascimento} max={new Date().toISOString().slice(0, 10)} onChange={e => setForm({ ...form, nascimento: e.target.value })} /></Campo>
        </div>
        <div className="campo-rotulo" style={{ marginTop: 8 }}>Como conheceu a clínica? *</div>
        <div className="chips">
          {origens.map(o => (
            <button type="button" key={o.id} className={`chip ${form.origem_id === o.id ? 'chip-on' : ''}`}
              onClick={() => setForm({ ...form, origem_id: o.id })}>{o.nome}</button>
          ))}
        </div>
        {origemSel?.pede_quem && (
          <Campo rotulo="Quem indicou?">
            <input value={form.indicado_por} placeholder="Nome do paciente ou médico que indicou"
              onChange={e => setForm({ ...form, indicado_por: e.target.value })} />
          </Campo>
        )}
        <div className="linha-botoes" style={{ marginTop: 10 }}>
          <button type="button" className="btn" disabled={salvando} onClick={salvarNovo}>Cadastrar paciente</button>
          <button type="button" className="btn btn-sec" onClick={() => setNovo(false)}>Cancelar</button>
        </div>
      </div>
    )
  }

  return (
    <div className="busca">
      <input
        autoFocus={autoFocus}
        placeholder="Buscar paciente por nome, telefone ou CPF…"
        value={texto}
        onChange={e => setTexto(e.target.value)}
        onFocus={() => res.length && setAberto(true)}
        onBlur={() => setTimeout(() => setAberto(false), 150)}
      />
      {aberto && texto.trim().length >= 2 && (
        <div className="busca-lista">
          {res.map(p => (
            <button type="button" key={p.id} className="busca-item" onMouseDown={() => { onChange(p); setTexto('') }}>
              <strong>{p.nome}</strong>
              <span className="mudo">{[fmtTel(p.telefone), p.cpf, nomeOrigem(p.origem_id) && `veio por ${nomeOrigem(p.origem_id)}`].filter(Boolean).join(' · ')}</span>
            </button>
          ))}
          <button type="button" className="busca-item busca-novo" onMouseDown={() => {
            const t = texto.trim()
            const pareceNumero = /^\d[\d\s().-]*$/.test(t)
            setForm({ nome: pareceNumero ? '' : t, telefone: pareceNumero ? t : '', cpf: '', nascimento: '', origem_id: '', indicado_por: '' })
            setNovo(true)
          }}>
            + Cadastrar novo paciente {res.some(p => norm(p.nome) === norm(texto.trim())) ? '(homônimo)' : `"${texto.trim()}"`}
          </button>
        </div>
      )}
    </div>
  )
}
