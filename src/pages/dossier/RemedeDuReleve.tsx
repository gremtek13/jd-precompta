import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { gesteDuCabinetCoupe } from '../../lib/coupureDuReseau'
import { useDerniereLecture } from '../../lib/derniereLecture'
import { formatDate, formatMoney } from '../../lib/format'
import { messageErreur } from '../../lib/messageErreur'
import { RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU, type ReleveQuiNeTientPlus } from '../../lib/relevesQuiNeTiennentPlus'
import { ceQueRetientCeReleve, retraitOffert } from '../../lib/relevesRetenusParLeRemede'
import {
  confirmationDuRetrait, identifiantsACiter, mouvementsEnTrop, phraseDuMouvementEnTrop, phraseSansMouvementEnTrop,
  propositionsEcarteesDuMouvement, REFUS_DES_ECARTEES_CHANGEES, refusDesCitations,
  type AutreReleveDuRemede, type CitationsDesMouvements, type MouvementEnTrop, type RemedeDUnReleve,
} from '../../lib/remedeDuReleve'
import { lireLesCitations, retirerLeMouvement } from '../../lib/remedeDuReleveLecture'
import type { ControleReleveBancaire, LigneBancaire } from '../../lib/types'
import { typo } from '../../lib/typographie'
import { AUCUNE_LIGNE_RETIREE } from '../../lib/versionLue'

// LE REMÈDE D'UN RELEVÉ QUI NE TIENT PLUS (REL-BQ1-Q10 (A) et REMEDE-Q2 (A), tranchées le 20/12/2026 ; lib/remedeDuReleve.ts) : dans la
// carte « Un relevé ne tient plus depuis son import », les mouvements de sa période que son import n'a pas écrits, ce qui les
// désigne, et « Retirer ce mouvement » sur ceux qu'une preuve désigne et que rien ne retient. Le cabinet seul (la RLS n'ouvre au
// client aucune suppression ; l'onglet Banque est celui du cabinet).
//
// L'appelant ne le monte que sur un relevé et des contrôles LUS EN ENTIER (la carte se tait sinon), et le garde monté pendant sa
// relecture, qu'il dit par `enRelecture` (aucun geste alors) : démonté par la relecture qui suit un retrait, il perdait la phrase
// qui en dit l'issue — un retrait refusé ou coupé ne se disait plus (relecture adverse du 18/12/2026). Les citations se lisent ici,
// en entier : pas encore revenues ou partielles, aucun geste. Le retrait passe sous un verrou, après une confirmation qui NOMME le
// mouvement, relit juste avant ce qui le cite (la cascade emporterait ce qui l'a cité depuis), ne retire que s'il est resté tel que
// lu, lit la ligne retirée, puis relit le relevé et la couverture (`onRelire`) avant de relâcher le verrou.
//
// DERRIÈRE `REMEDE_DU_RELEVE_PREVU`, levé le 20/12/2026, que l'onglet Banque lit : baissé, ce composant n'est pas monté.

export function RemedeDuReleve({ dossierId, releves, controles, lignes, frontiere, enRelecture, onRelire }: {
  dossierId: string
  releves: readonly ReleveQuiNeTientPlus<ControleReleveBancaire>[]
  /** Les relevés contrôlés du dossier, lus en entier : un mouvement d'un relevé importé avant celui de la ligne n'y est jamais offert. */
  controles: readonly AutreReleveDuRemede[]
  /** Le relevé du dossier, lu en entier. */
  lignes: readonly LigneBancaire[]
  frontiere: string | null
  /** L'onglet relit le relevé : aucun geste tant que la relecture n'est pas revenue. */
  enRelecture: boolean
  /** Relit le relevé et les contrôles (la couverture se recalcule sur eux). */
  onRelire: () => Promise<void> | void
}) {
  // Les mouvements en trop, sans leurs citations : de quoi savoir lesquelles lire.
  const sansCitations = useMemo(() => releves.map((r) => mouvementsEnTrop(r, lignes, null, frontiere, controles)), [releves, lignes, frontiere, controles])
  const ids = useMemo(() => identifiantsACiter(sansCitations), [sansCitations])
  const cle = `${dossierId}|${ids.join(',')}`
  // Les citations lues pour CES mouvements (leur clé) ; `undefined` tant qu'elles ne sont pas revenues pour eux.
  const [citations, setCitations] = useState<{ cle: string; lues: CitationsDesMouvements | null } | null>(null)
  const commencerLecture = useDerniereLecture()
  useEffect(() => {
    const courante = commencerLecture()
    lireLesCitations(dossierId, ids).then((lues) => {
      if (!courante()) return
      setCitations({ cle, lues })
    })
  }, [cle, dossierId, ids, commencerLecture])
  const lues = citations?.cle === cle ? citations.lues : undefined
  const remedes: RemedeDUnReleve<LigneBancaire, ControleReleveBancaire>[] = useMemo(
    () => (lues === undefined ? [] : releves.map((r) => mouvementsEnTrop(r, lignes, lues, frontiere, controles))),
    [lues, releves, lignes, frontiere, controles],
  )

  const [enCours, setEnCours] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const verrouDuRetrait = useRef(false)
  async function retirer(m: MouvementEnTrop<LigneBancaire>, releve: ReleveQuiNeTientPlus<ControleReleveBancaire>) {
    if (verrouDuRetrait.current || enRelecture) return
    verrouDuRetrait.current = true
    try {
      // REMEDE-PROP-Q1 (son drapeau levé seul : baissé, aucun décompte, zéro) : les propositions écartées qui partiront avec lui.
      const ecarteesDites = propositionsEcarteesDuMouvement(m.ligne.id, lues)
      if (!window.confirm(confirmationDuRetrait(m, releve, ecarteesDites))) return
      setEnCours(true)
      setMessage(null)
      // Ce qui le cite, relu juste avant : une précision, une pièce proposée ou une association posée depuis la lecture partirait
      // avec lui, en cascade.
      const relues = await lireLesCitations(dossierId, [m.ligne.id])
      // Une proposition écartée depuis la confirmation partirait sans avoir été dite : le retrait attend une relecture.
      const refus = refusDesCitations(m.ligne.id, relues)
        ?? (propositionsEcarteesDuMouvement(m.ligne.id, relues) !== ecarteesDites ? REFUS_DES_ECARTEES_CHANGEES : null)
      if (refus !== null) {
        setMessage(`Le mouvement n’est pas retiré : ${refus}`)
        await onRelire()
        return
      }
      const { data: retire, error } = await retirerLeMouvement(dossierId, m.ligne)
      const echec = error ?? (retire ? null : AUCUNE_LIGNE_RETIREE)
      if (echec) {
        setMessage(gesteDuCabinetCoupe(echec, 'le mouvement est peut-être retiré', 'le relevé')
          ?? `Le mouvement n’a pas été retiré : ${messageErreur(echec, 'raison inconnue')} (il a peut-être changé depuis la lecture : `
            + 'rapproché, classé ou déjà retiré).')
      } else {
        setMessage(`Mouvement retiré : ${formatDate(m.ligne.date)} — ${m.ligne.libelle} — ${formatMoney(m.ligne.montant)}.`)
      }
      await onRelire()
    } finally {
      verrouDuRetrait.current = false
      setEnCours(false)
    }
  }

  // Même sans aucun mouvement d'un autre fichier, la section se montre : sa phrase dit pourquoi rien ne se retire d'ici.
  return (
    <div style={{ marginTop: 12 }}>
      <h4 style={{ margin: '0 0 6px' }}>Les mouvements que leur import n’a pas écrits</h4>
      <p className="muted" style={{ marginTop: 0 }}>
        Dans la période de chaque relevé, les mouvements importés par un autre fichier. Un mouvement entré deux fois sous deux
        libellés se reconnaît à son jumeau, importé par le relevé au même jour, au même montant et sous un libellé compatible, quand
        son fichier date ses opérations comme le relevé ; un mouvement importé après le relevé est en trop par rapport à son fichier. Un mouvement d’un relevé contrôlé importé avant celui-ci ne se retire jamais
        d’ici : l’opération entrée deux fois se répare sur la ligne du premier relevé importé. Seul un mouvement que rien ne retient
        se retire.
      </p>
      {lues === undefined && <p className="muted">Lecture de ce qui cite ces mouvements…</p>}
      {message && <p className="muted" role="status" data-focus-apres-geste>{message}</p>}
      {remedes.map((r) => (
        <Fragment key={r.releve.controle.id}>
        {r.mouvements.length === 0
        // Aucun mouvement d'un autre fichier dans sa période : la phrase le dit, jamais une section vide.
        ? <p className="muted">{typo(phraseSansMouvementEnTrop(r.releve))}</p>
        : (
        <ul style={{ margin: '0 0 8px', paddingLeft: 20 }}
          aria-label={`Mouvements en trop du relevé « ${r.releve.controle.source_fichier ?? ''} »`}>
          {r.mouvements.map((m) => (
            <li key={m.ligne.id} style={{ marginBottom: 6 }}>
              {/* Les espaces insécables de la typographie (lib/typographie.ts) : un « : » ou un guillemet ne passe pas seul à la ligne. */}
              {typo(phraseDuMouvementEnTrop(m, r.releve))}
              {!retraitOffert(m)
                ? <span className="muted"> {typo(m.refus ?? '')}</span>
                : (
                  <>
                    {' '}
                    <button type="button" className="btn btn-outline btn-sm" disabled={enCours || enRelecture} onClick={() => retirer(m, r.releve)}>
                      Retirer ce mouvement
                    </button>
                  </>
                )}
            </li>
          ))}
        </ul>
      )}
        {/* VALID-RELEVE-Q2 (A), préparée sous le drapeau baissé : ce que ce relevé retient, par le calcul du bouton
            (lib/relevesRetenusParLeRemede.ts) ; baissé, rien, la carte d'hier. */}
        {RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU && <p className="muted" style={{ margin: '0 0 8px' }}>{typo(ceQueRetientCeReleve(r))}</p>}
        </Fragment>
      ))}
    </div>
  )
}
