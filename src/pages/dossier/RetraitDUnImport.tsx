import { useMemo, useRef, useState } from 'react'
import { gesteDuCabinetCoupe } from '../../lib/coupureDuReseau'
import type { LectureDesComptes } from '../../lib/importParCompte'
import { messageErreur } from '../../lib/messageErreur'
import { accorder } from '../../lib/pluriel'
import {
  confirmationDuRetraitDeLImport, jugerLeRetrait, phraseDUnImport, type LectureDuRetrait, type RetraitDUnImport as Retrait,
} from '../../lib/retraitDUnImport'
import { lireLesCitationsDuRetrait, retirerLImportDuReleve } from '../../lib/retraitDUnImportLecture'
import type { ControleReleveBancaire, LigneBancaire } from '../../lib/types'
import { typo } from '../../lib/typographie'

// « RELEVÉS IMPORTÉS » ET « RETIRER CET IMPORT » (IMPORT-COMPTE-Q1 (A) ; lib/retraitDUnImport.ts, la préparée n° 128) : dans
// l'onglet Banque, chaque relevé contrôlé du dossier — son fichier, son compte, sa période, ses mouvements — et le retrait de son
// contrôle et de ses mouvements d'un seul geste, pour un relevé importé sous le mauvais compte. Le cabinet seul (l'onglet Banque est
// le sien ; la fonction refuse le client).
//
// Le jugement d'avant le clic (`jugerLeRetrait`) part du relevé et des contrôles LUS EN ENTIER : lus en partie, pas encore revenus,
// ou les comptes illisibles, la carte le dit et n'offre aucun geste. Ce qui cite les mouvements ne se lit qu'au clic, pour ce seul
// relevé, en entier (`lireLesCitationsDuRetrait`) : le jugement se refait alors, puis la confirmation NOMME ce qui part, puis la
// fonction rejuge sous ses verrous. Le geste passe sous un verrou (`useRef`), relâché après la relecture de l'onglet (`onRelire`).
//
// DERRIÈRE `RETRAIT_D_UN_IMPORT_PREVU`, BAISSÉ, que l'onglet Banque lit : baissé, ce composant n'est pas monté.

export function RetraitDUnImport({ dossierId, controles, lignes, lignesIncompletes, frontiere, lectureDesComptes, enRelecture, onRelire }: {
  dossierId: string
  /** Les contrôles du dossier, lus en entier, ou nul (illisibles). */
  controles: readonly ControleReleveBancaire[] | null
  /** Le relevé du dossier. */
  lignes: readonly LigneBancaire[]
  /** Le motif d'un relevé lu en partie, nul s'il est lu en entier. */
  lignesIncompletes: string | null
  frontiere: string | null
  lectureDesComptes: LectureDesComptes
  /** L'onglet relit le relevé : aucun geste tant que la relecture n'est pas revenue. */
  enRelecture: boolean
  onRelire: () => Promise<void> | void
}) {
  const [enCours, setEnCours] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const verrouDuRetrait = useRef(false)

  const lecture: LectureDuRetrait<ControleReleveBancaire, LigneBancaire> | null = useMemo(
    () => (controles === null || lignesIncompletes !== null ? null : { controles, lignes, frontiere }),
    [controles, lignes, lignesIncompletes, frontiere],
  )
  const libelleDu = (id: string): string | null =>
    lectureDesComptes.etat === 'lus' ? lectureDesComptes.comptes.find((c) => c.id === id)?.libelle ?? null : null
  const plusieursComptes = lectureDesComptes.etat === 'lus' && lectureDesComptes.comptes.length > 1
  const retraits = useMemo(() => {
    if (lecture === null) return []
    return [...lecture.controles]
      .sort((a, b) => (a.compte_bancaire_id < b.compte_bancaire_id ? -1 : a.compte_bancaire_id > b.compte_bancaire_id ? 1 : 0)
        || (a.periode_debut ?? '').localeCompare(b.periode_debut ?? '') || (a.periode_fin ?? '').localeCompare(b.periode_fin ?? '')
        || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .map((k) => jugerLeRetrait(k, lecture, null))
  }, [lecture])

  async function retirer(r: Retrait<ControleReleveBancaire, LigneBancaire>, compte: string) {
    if (verrouDuRetrait.current || enRelecture || lecture === null) return
    verrouDuRetrait.current = true
    setEnCours(r.controle.id)
    setMessage(null)
    try {
      // Ce qui cite ses mouvements, lu pour eux seuls et en entier, puis le jugement refait en entier, dans l'ordre de la base.
      const citations = await lireLesCitationsDuRetrait(dossierId, r.mouvements.map((m) => m.id))
      if (citations === null) {
        setMessage('L’import n’est pas retiré : ce qui cite ses mouvements n’a pas pu être lu en entier. Relisez l’onglet Banque, puis recommencez.')
        return
      }
      const juge = jugerLeRetrait(r.controle, lecture, citations)
      if (juge.refus !== null) {
        setMessage(`L’import n’est pas retiré : ${juge.refus}`)
        return
      }
      if (!window.confirm(confirmationDuRetraitDeLImport(juge, compte))) return
      const { data, error } = await retirerLImportDuReleve(dossierId, juge.controle, juge.mouvements.length)
      if (error || data === null) {
        setMessage(gesteDuCabinetCoupe(error, 'l’import est peut-être retiré', 'l’onglet Banque')
          ?? `L’import n’a pas été retiré : ${messageErreur(error, 'la base n’a rendu aucune trace du retrait')}`)
      } else {
        setMessage(`Import retiré : « ${juge.controle.source_fichier ?? ''} » et ${accorder(data.mouvements, 'mouvement')} ne sont plus `
          + `sous le compte « ${compte} ». Le fichier peut s’importer sous le bon compte.`)
      }
      await onRelire()
    } finally {
      verrouDuRetrait.current = false
      setEnCours(null)
    }
  }

  // Aucun relevé contrôlé : aucune carte — sauf la phrase d'un retrait, qui survit à la relecture qui l'a suivi (le dernier relevé
  // retiré, la liste est vide).
  if (controles !== null && controles.length === 0 && message === null) return null
  const sansGeste = controles === null
    ? 'Les relevés importés n’ont pas été lus en entier : aucun retrait ne s’offre. Rechargez la page.'
    : lignesIncompletes !== null
      ? `Le relevé n’a pas été lu en entier (${lignesIncompletes}) : aucun retrait ne s’offre. Rechargez la page.`
      : lectureDesComptes.etat === 'en_cours' ? 'Lecture des comptes bancaires du dossier…'
        : lectureDesComptes.etat !== 'lus' ? 'Les comptes bancaires du dossier n’ont pas été lus : aucun retrait ne s’offre. Rechargez la page.'
          : null
  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <details>
        <summary>
          <strong>Relevés importés{controles === null ? '' : ` (${controles.length})`}</strong>
          <span className="muted"> — retirer un relevé importé sous le mauvais compte</span>
        </summary>
        <p className="muted">
          Chaque relevé importé avec ses soldes : son fichier, sa période et ses mouvements. « Retirer cet import » retire son contrôle et
          ses mouvements d’un seul geste — le nom du fichier redevient libre, et le même relevé peut s’importer sous le bon compte. Seul se
          retire un relevé dont aucun mouvement n’est rapproché, classé ou écrit, hors d’un exercice validé, et dont le retrait ne fait
          pas cesser de tenir un autre relevé du compte.
        </p>
        {sansGeste !== null
          ? <p className="muted">{typo(sansGeste)}</p>
          : (
            <ul style={{ margin: 0, paddingLeft: 20 }} aria-label="Relevés importés">
              {retraits.map((r) => {
                const compte = libelleDu(r.controle.compte_bancaire_id)
                return (
                  <li key={r.controle.id} style={{ marginBottom: 6 }}>
                    {typo(phraseDUnImport(r, plusieursComptes ? compte : null))}
                    {r.refus !== null || compte === null
                      ? <span className="muted"> {typo(r.refus ?? 'Son compte bancaire n’est pas parmi ceux du dossier lus : il ne se retire pas d’ici.')}</span>
                      : (
                        <>
                          {' '}
                          <button type="button" className="btn btn-outline btn-sm" disabled={enCours !== null || enRelecture}
                            onClick={() => retirer(r, compte)}>
                            {enCours === r.controle.id ? 'Retrait…' : 'Retirer cet import'}
                          </button>
                        </>
                      )}
                  </li>
                )
              })}
            </ul>
          )}
      </details>
      {/* Hors du dépliant : la phrase d'un geste se lit même replié. */}
      {message && <p className="muted" role="status" data-focus-apres-geste style={{ margin: '8px 0 0' }}>{typo(message)}</p>}
    </div>
  )
}
