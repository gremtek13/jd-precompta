import { useMemo, useRef, useState } from 'react'
import { gesteDuCabinetCoupe } from '../../lib/coupureDuReseau'
import type { LectureDesComptes } from '../../lib/importParCompte'
import { messageErreur } from '../../lib/messageErreur'
import { accorder } from '../../lib/pluriel'
import {
  confirmationDuRetraitDeLImport, importsDuReleve, jugerLeRetrait, phraseDUnImport, type LectureDuRetrait, type RetraitDUnImport as Retrait,
} from '../../lib/retraitDUnImport'
import { lireLesCitationsDuRetrait, retirerLImportDuReleve } from '../../lib/retraitDUnImportLecture'
import type { ControleReleveBancaire, LigneBancaire } from '../../lib/types'
import { typo } from '../../lib/typographie'

// « RELEVÉS IMPORTÉS » ET « RETIRER CET IMPORT » (IMPORT-COMPTE-Q1 et Q2, RETRAITIMPORT-Q6 (A) ; lib/retraitDUnImport.ts, la
// préparée n° 128) : dans l'onglet Banque, chaque relevé importé du dossier, avec ou sans contrôle de solde (`importsDuReleve` :
// sans contrôle, chaque lot — un import, au jour et à l'heure où il est entré), son fichier, son compte, sa période ou les jours de
// ses mouvements, ses mouvements — et le retrait de ses mouvements et de son contrôle s'il en a un, d'un seul geste, pour un relevé
// importé sous le mauvais compte. Le cabinet seul (l'onglet Banque est le sien ; la fonction refuse le client).
//
// Le jugement d'avant le clic (`jugerLeRetrait`) part du relevé et des contrôles LUS EN ENTIER : lus en partie, pas encore revenus,
// ou les comptes illisibles, la carte le dit et n'offre aucun geste — et n'affirme pas qu'il n'y a aucun import. Ce qui cite les
// mouvements ne se lit qu'au clic, pour ce seul import, en entier (`lireLesCitationsDuRetrait`) : le jugement se refait alors, puis
// la confirmation NOMME ce qui part, puis la fonction rejuge sous ses verrous. Le geste passe sous un verrou (`useRef`), relâché
// après la relecture de l'onglet (`onRelire`).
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
    return importsDuReleve(lecture.controles, lecture.lignes).map((imp) => jugerLeRetrait(imp, lecture, null))
  }, [lecture])
  // Un import : son contrôle, ou sans lui son compte, son nom et son lot.
  const cleDe = (r: Retrait<ControleReleveBancaire, LigneBancaire>) =>
    r.controle?.id ?? JSON.stringify([r.compte_bancaire_id, r.source_fichier, r.lot])

  async function retirer(r: Retrait<ControleReleveBancaire, LigneBancaire>, compte: string) {
    if (verrouDuRetrait.current || enRelecture || lecture === null) return
    verrouDuRetrait.current = true
    setEnCours(cleDe(r))
    setMessage(null)
    try {
      // Ce qui cite ses mouvements, lu pour eux seuls et en entier, puis le jugement refait en entier, dans l'ordre de la base.
      const citations = await lireLesCitationsDuRetrait(dossierId, r.mouvements.map((m) => m.id))
      if (citations === null) {
        setMessage('L’import n’est pas retiré : ce qui cite ses mouvements n’a pas pu être lu en entier. Relisez l’onglet Banque, puis recommencez.')
        return
      }
      const juge = jugerLeRetrait(r, lecture, citations)
      if (juge.refus !== null) {
        setMessage(`L’import n’est pas retiré : ${juge.refus}`)
        return
      }
      if (!window.confirm(confirmationDuRetraitDeLImport(juge, compte))) return
      const { data, error } = await retirerLImportDuReleve(dossierId, juge)
      if (error || data === null) {
        setMessage(gesteDuCabinetCoupe(error, 'l’import est peut-être retiré', 'l’onglet Banque')
          ?? `L’import n’a pas été retiré : ${messageErreur(error, 'la base n’a rendu aucune trace du retrait')}`)
      } else {
        setMessage(`Import retiré : « ${juge.source_fichier ?? ''} » et ${accorder(data.mouvements, 'mouvement')} ne sont plus `
          + `sous le compte « ${compte} ». ${juge.nomEncorePris
            ? 'D’autres imports de ce nom y restent : le fichier ne s’importera sous le bon compte qu’une fois retirés eux aussi.'
            : 'Le fichier peut s’importer sous le bon compte.'}`)
      }
      await onRelire()
    } finally {
      verrouDuRetrait.current = false
      setEnCours(null)
    }
  }

  // Aucun import, lu en entier : aucune carte — sauf la phrase d'un retrait, qui survit à la relecture qui l'a suivi (le dernier
  // import retiré, la liste est vide). Lu en partie, ou pas encore : la carte le dit (le vide ne s'affirme pas).
  if (lecture !== null && retraits.length === 0 && message === null) return null
  // Des contrôles nuls pendant que l'onglet lit : sa première lecture n'est pas revenue (l'onglet les tient nuls jusque-là), elle
  // n'a pas échoué — « Lecture… », jamais « pas lus en entier » avant le retour (relecture adverse du 28/12/2026).
  const sansGeste = controles === null
    ? (enRelecture ? 'Lecture des relevés importés…' : 'Les relevés importés n’ont pas été lus en entier : aucun retrait ne s’offre. Rechargez la page.')
    : lignesIncompletes !== null
      ? `Le relevé n’a pas été lu en entier (${lignesIncompletes}) : aucun retrait ne s’offre. Rechargez la page.`
      : lectureDesComptes.etat === 'en_cours' ? 'Lecture des comptes bancaires du dossier…'
        : lectureDesComptes.etat !== 'lus' ? 'Les comptes bancaires du dossier n’ont pas été lus : aucun retrait ne s’offre. Rechargez la page.'
          : null
  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <details>
        <summary>
          <strong>Relevés importés{lecture === null ? '' : ` (${retraits.length})`}</strong>
          <span className="muted"> — retirer un relevé importé sous le mauvais compte</span>
        </summary>
        <p className="muted">
          Chaque relevé importé, avec ses soldes ou sans : son fichier, sa période (sans ses soldes, le jour et l’heure de son import,
          puis les jours de ses mouvements) et ses mouvements. « Retirer cet import » retire ses mouvements, et son contrôle de solde
          s’il en a un, d’un seul geste ; un fichier du même nom importé plusieurs fois sans ses soldes se retire import par import.
          Une fois retirés tous les imports d’un nom sous ce compte, le nom du fichier redevient libre, et le même relevé peut
          s’importer sous le bon compte. Seul se retire un relevé dont aucun mouvement n’est rapproché, classé ou écrit, hors d’un
          exercice validé, et dont le retrait ne fait pas cesser de tenir un autre relevé du compte.
        </p>
        {sansGeste !== null
          ? <p className="muted">{typo(sansGeste)}</p>
          : (
            <ul style={{ margin: 0, paddingLeft: 20 }} aria-label="Relevés importés">
              {retraits.map((r) => {
                const compte = libelleDu(r.compte_bancaire_id)
                return (
                  <li key={cleDe(r)} style={{ marginBottom: 6 }}>
                    {typo(phraseDUnImport(r, plusieursComptes ? compte : null))}
                    {r.refus !== null || compte === null
                      ? <span className="muted"> {typo(r.refus ?? 'Son compte bancaire n’est pas parmi ceux du dossier lus : il ne se retire pas d’ici.')}</span>
                      : (
                        <>
                          {' '}
                          <button type="button" className="btn btn-outline btn-sm" disabled={enCours !== null || enRelecture}
                            onClick={() => retirer(r, compte)}>
                            {enCours === cleDe(r) ? 'Retrait…' : 'Retirer cet import'}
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
