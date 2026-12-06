import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../supabase'
import type { Anexo } from '../types'
import { useApp } from '../app-context'
import { useToast, confirmar } from './ui'
import { dataHoraBR, erroMsg } from '../util'

/** Reduz fotos grandes de celular antes de enviar */
async function prepararArquivo(f: File): Promise<File> {
  if (!f.type.startsWith('image/') || f.type === 'image/gif' || f.size < 1_500_000) return f
  try {
    const bmp = await createImageBitmap(f)
    const escala = Math.min(1, 2000 / Math.max(bmp.width, bmp.height))
    const c = document.createElement('canvas')
    c.width = Math.round(bmp.width * escala)
    c.height = Math.round(bmp.height * escala)
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
    const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', 0.85))
    if (!blob) return f
    return new File([blob], f.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' })
  } catch {
    return f
  }
}

function nomeSeguro(n: string) {
  return n.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_').slice(-80)
}

/** Envia arquivos ao Storage e registra na tabela anexos */
export async function enviarArquivos(entidade: Anexo['entidade'], entidadeId: string, arquivos: File[]) {
  for (const original of arquivos) {
    const f = await prepararArquivo(original)
    if (f.size > 20 * 1024 * 1024) throw new Error(`${f.name}: máximo 20 MB`)
    const path = `${entidade}/${entidadeId}/${Date.now()}-${nomeSeguro(f.name)}`
    const up = await supabase.storage.from('anexos').upload(path, f, { contentType: f.type || undefined })
    if (up.error) throw up.error
    const ins = await supabase.from('anexos').insert({
      entidade, entidade_id: entidadeId, path, nome: f.name, tamanho: f.size, tipo_mime: f.type,
    })
    if (ins.error) {
      await supabase.storage.from('anexos').remove([path])
      throw ins.error
    }
  }
}

export function Anexos({ entidade, entidadeId, titulo = 'Anexos', camera = true, onMudou }: {
  entidade: Anexo['entidade']
  entidadeId: string
  titulo?: string
  camera?: boolean
  onMudou?: (qtd: number) => void
}) {
  const { session, nomeUsuario, eh } = useApp()
  const toast = useToast()
  const [itens, setItens] = useState<Anexo[]>([])
  const [enviando, setEnviando] = useState(false)
  const arq = useRef<HTMLInputElement>(null)
  const cam = useRef<HTMLInputElement>(null)

  const carregar = useCallback(async () => {
    const { data } = await supabase.from('anexos').select('*')
      .eq('entidade', entidade).eq('entidade_id', entidadeId).order('created_at')
    setItens((data as Anexo[]) || [])
    onMudou?.((data || []).length)
  }, [entidade, entidadeId, onMudou])

  useEffect(() => { carregar() }, [carregar])

  async function enviar(lista: FileList | null) {
    if (!lista?.length) return
    setEnviando(true)
    try {
      await enviarArquivos(entidade, entidadeId, Array.from(lista))
      toast('Arquivo anexado')
      await carregar()
    } catch (e) {
      toast(erroMsg(e), 'erro')
    } finally {
      setEnviando(false)
      if (arq.current) arq.current.value = ''
      if (cam.current) cam.current.value = ''
    }
  }

  async function abrir(a: Anexo) {
    const janela = window.open('', '_blank')
    const { data, error } = await supabase.storage.from('anexos').createSignedUrl(a.path, 120)
    if (error || !data) { janela?.close(); toast(erroMsg(error), 'erro'); return }
    if (janela) janela.location.href = data.signedUrl
    else window.location.href = data.signedUrl
  }

  async function excluir(a: Anexo) {
    if (!confirmar(`Excluir o arquivo "${a.nome}"?`)) return
    const { error } = await supabase.from('anexos').delete().eq('id', a.id)
    if (error) { toast(erroMsg(error), 'erro'); return }
    await supabase.storage.from('anexos').remove([a.path])
    carregar()
  }

  return (
    <div className="anexos">
      <div className="anexos-cab">
        <strong>{titulo}</strong>
        <div className="linha-botoes">
          {camera && (
            <button type="button" className="btn btn-sec btn-peq" disabled={enviando} onClick={() => cam.current?.click()}>
              📷 Foto
            </button>
          )}
          <button type="button" className="btn btn-sec btn-peq" disabled={enviando} onClick={() => arq.current?.click()}>
            📎 {enviando ? 'Enviando…' : 'Arquivo'}
          </button>
        </div>
        <input ref={arq} type="file" hidden multiple accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx"
          onChange={e => enviar(e.target.files)} />
        <input ref={cam} type="file" hidden accept="image/*" capture="environment" onChange={e => enviar(e.target.files)} />
      </div>
      {itens.length === 0 ? (
        <div className="anexos-vazio">Nenhum arquivo anexado.</div>
      ) : (
        <ul className="anexos-lista">
          {itens.map(a => (
            <li key={a.id}>
              <button type="button" className="link" onClick={() => abrir(a)}>
                {a.tipo_mime?.startsWith('image/') ? '🖼️' : '📄'} {a.nome}
              </button>
              <span className="mudo">{nomeUsuario(a.enviado_por)} · {dataHoraBR(a.created_at)}</span>
              {(a.enviado_por === session?.user.id || eh('gestor')) && (
                <button type="button" className="btn-icone" aria-label="Excluir arquivo" onClick={() => excluir(a)}>🗑</button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
