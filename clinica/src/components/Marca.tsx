import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { aplicarCor } from '../marca'

export interface MarcaPublica { nome: string; cor: string | null; logo: string | null }

/** Nome, cor e logo da clínica para telas sem login (entrada, pesquisa de satisfação). */
export function useMarcaPublica() {
  const [marca, setMarca] = useState<MarcaPublica | null>(null)
  useEffect(() => {
    supabase.rpc('marca_publica').then(({ data }) => {
      const m = (data as MarcaPublica[] | null)?.[0]
      if (m) { setMarca(m); aplicarCor(m.cor); document.title = m.nome }
    })
  }, [])
  return marca
}

/** Logo da clínica (ou o símbolo padrão) */
export function LogoClinica({ logo, className }: { logo: string | null | undefined; className: string }) {
  return logo
    ? <img src={logo} alt="" className={className + ' logo-img'} />
    : <span className={className}>✚</span>
}
