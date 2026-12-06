import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { erroMsg } from '../util'
import { LogoClinica } from '../components/Marca'
import { aplicarCor } from '../marca'

interface Info { primeiro_nome: string; clinica: string; respondida: boolean; expirada: boolean; cor: string | null; logo: string | null }

/** Página aberta pelo paciente (sem login) a partir do link enviado no WhatsApp. */
export function PesquisaPublica({ token }: { token: string }) {
  const [info, setInfo] = useState<Info | null | 'erro'>(null)
  const [nota, setNota] = useState<number | null>(null)
  const [coment, setComent] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  const [fim, setFim] = useState<{ nota: number; google: string | null } | null>(null)

  useEffect(() => {
    if (!/^[0-9a-f-]{36}$/i.test(token)) { setInfo('erro'); return }
    supabase.rpc('pesquisa_publica', { t: token }).then(({ data, error }) => {
      const r = (data as Info[] | null)?.[0]
      setInfo(error || !r ? 'erro' : r)
      if (r) { aplicarCor(r.cor); document.title = r.clinica }
    })
  }, [token])

  async function enviar() {
    if (nota == null) { setErro('Escolha uma nota de 0 a 10'); return }
    setEnviando(true); setErro('')
    const { data, error } = await supabase.rpc('responder_pesquisa', { t: token, nota, comentario: coment })
    setEnviando(false)
    if (error) { setErro(erroMsg(error)); return }
    setFim({ nota, google: (data as string | null) || null })
  }

  function google() {
    supabase.rpc('pesquisa_clicou_google', { t: token }).then(() => {})
    window.location.href = (fim as { google: string }).google
  }

  const clinica = info && info !== 'erro' ? info.clinica : ''
  let corpo
  if (info === null) corpo = <p className="mudo">Carregando…</p>
  else if (info === 'erro') corpo = <p>Link inválido. Confira se copiou o endereço completo da mensagem.</p>
  else if (fim) corpo = (
    <>
      <h1>Muito obrigado, {info.primeiro_nome}! 🙏</h1>
      {fim.nota >= 9 && fim.google ? (
        <>
          <p>Ficamos muito felizes! Você pode nos ajudar com uma avaliação no Google? Leva menos de 1 minuto e ajuda outras pessoas com dor a encontrarem a clínica.</p>
          <button className="btn btn-grande btn-bloco" onClick={google}>⭐ Avaliar no Google</button>
        </>
      ) : fim.nota <= 6 ? (
        <p>Sentimos muito que sua experiência não tenha sido a ideal. Sua resposta foi enviada à direção da clínica, e vamos entrar em contato para entender e melhorar.</p>
      ) : (
        <p>Sua resposta foi registrada e vai nos ajudar a melhorar cada vez mais.</p>
      )}
    </>
  )
  else if (info.respondida) corpo = <><h1>Obrigado, {info.primeiro_nome}!</h1><p>Sua resposta já foi registrada.</p></>
  else if (info.expirada) corpo = <><h1>Link expirado</h1><p>Esta pesquisa não está mais disponível. Obrigado pelo interesse!</p></>
  else corpo = (
    <>
      <h1>Olá, {info.primeiro_nome}!</h1>
      <p>De <b>0 a 10</b>, quanto você recomendaria a {clinica} para um amigo ou familiar?</p>
      <div className="nps-escala" role="radiogroup" aria-label="Nota de 0 a 10">
        {Array.from({ length: 11 }, (_, n) => (
          <button key={n} type="button" role="radio" aria-checked={nota === n}
            className={`nps-n ${n >= 9 ? 'nps-p' : n >= 7 ? 'nps-m' : 'nps-d'} ${nota === n ? 'nps-on' : ''}`} onClick={() => setNota(n)}>{n}</button>
        ))}
      </div>
      <div className="nps-legenda"><span>Nada provável</span><span>Muito provável</span></div>
      <label className="campo campo-largo" style={{ marginTop: 16 }}>
        <span className="campo-rotulo">{nota != null && nota <= 6 ? 'O que podemos melhorar?' : 'Quer deixar um comentário? (opcional)'}</span>
        <textarea rows={3} maxLength={1000} value={coment} onChange={e => setComent(e.target.value)} />
      </label>
      {erro && <p className="erro-texto">{erro}</p>}
      <button className="btn btn-grande btn-bloco" disabled={enviando} onClick={enviar}>{enviando ? 'Enviando…' : 'Enviar resposta'}</button>
      <p className="mudo pequeno" style={{ marginTop: 12 }}>Sua resposta é usada só pela clínica para melhorar o atendimento.</p>
    </>
  )

  return (
    <div className="tela-cheia">
      <div className="login-caixa pesquisa-caixa">
        <LogoClinica logo={info && info !== 'erro' ? info.logo : null} className="login-marca" />
        <div className="mudo pequeno" style={{ marginBottom: 8 }}>{clinica}</div>
        {corpo}
      </div>
    </div>
  )
}
