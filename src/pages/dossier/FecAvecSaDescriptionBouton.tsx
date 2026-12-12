import { useRef, useState } from 'react'
import documentation from '../../../DOCUMENTATION_DES_TRAITEMENTS.md?raw'
import { fabriquerLeFecAvecSaDescription } from '../../lib/fecAvecSaDescription'
import { messageErreur } from '../../lib/messageErreur'

// « FEC et sa description » (LPF-021, comparaison n° 7, rang 07) : à côté d'« Exporter FEC », le même fichier, calculé au clic
// par la même fonction, dans un ZIP avec la description de son organisation et la documentation des traitements
// (src/lib/fecAvecSaDescription.ts). Rien ne s'écrit en base ; « Exporter FEC » reste le fichier seul.

export function FecAvecSaDescriptionBouton({ disabled, raison, valide, fec, telecharger = telechargerOctets }: {
  /** Les mêmes préalables qu'« Exporter FEC » : un FEC qui ne peut pas se calculer ne se décrit pas. */
  disabled: boolean
  /** Ce qui retient le bouton, dit avant le clic comme sur « Exporter FEC » ; nul quand rien ne le retient. */
  raison: string | null
  /** L'exercice est-il validé : la description le dit. */
  valide: boolean
  /** Le FEC de l'exercice affiché, calculé au clic, ou nul. */
  fec: () => { nom: string; contenu: string } | null
  telecharger?: (nom: string, octets: Uint8Array) => void
}) {
  const fabricationEnCours = useRef(false)
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  async function fabriquer() {
    if (fabricationEnCours.current) return
    fabricationEnCours.current = true
    setEnCours(true)
    setErreur(null)
    try {
      const f = fec()
      // Jamais un clic sans effet ni mot (relecture du 12/12/2026).
      if (f === null) { setErreur('Le FEC de l’exercice ne peut pas encore se calculer : rien n’est parti.'); return }
      const r = await fabriquerLeFecAvecSaDescription(f, documentation, valide, new Date())
      if (!r.ok) { setErreur(`Le FEC et sa description ne se fabriquent pas : ${r.raison}`); return }
      telecharger(r.nom, r.zip)
    } catch (e) {
      setErreur(messageErreur(e, 'Le FEC et sa description ne se fabriquent pas.'))
    } finally {
      fabricationEnCours.current = false
      setEnCours(false)
    }
  }

  return (
    <>
      <button
        className="btn btn-outline btn-sm"
        disabled={disabled || enCours}
        title={disabled && raison !== null ? raison
          : 'Le FEC, la description de son organisation tirée du fichier (LPF, art. A47 A-1) et la documentation des traitements, dans un ZIP.'}
        onClick={() => { void fabriquer() }}
      >
        {enCours ? 'Fabrication…' : 'FEC et sa description (ZIP)'}
      </button>
      {erreur !== null && <span className="badge badge-danger" role="alert">{erreur}</span>}
    </>
  )
}

function telechargerOctets(nomFichier: string, octets: Uint8Array) {
  const blob = new Blob([octets as Uint8Array<ArrayBuffer>], { type: 'application/zip' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nomFichier
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
