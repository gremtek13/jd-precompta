import { useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { messageErreur } from '../../lib/messageErreur'
import { estUneCoupureDuReseau } from '../../lib/coupureDuReseau'
import { retenirLaVersionLue } from '../../lib/versionLue'
import { COLONNE_DE_VERSION, colonnesRetenues, versionRendue } from '../../lib/versionTenueParLaBase'
import {
  PHRASE_DE_CE_QUE_DECIDE_LE_CODE, PHRASE_DU_CODE_REMIS_A_NUL, PHRASE_DU_LIBELLE_RETIRE, ecritureDuCodeNaf, lireLeCodeNafSaisi,
} from '../../lib/codeNafSaisi'
import { typo } from '../../lib/typographie'

// LE CODE NAF (APE) DU DOSSIER, SAISI PAR LE CABINET (relecture du 12/12/2026 ; lib/codeNafSaisi.ts).
//
// Jusqu'ici, le code ne venait que de SIRENE : un annuaire muet ou un code faux laissaient le cabinet sans moyen de le poser ni de le
// corriger. Ici, au cabinet seul (l'onglet Informations), la saisie se juge AVANT le clic (`codeNafLu`, la règle même de la section
// de l'assurance maladie) ; elle s'enregistre sous la forme que SIRENE rend, « 86.90D ». Vide, la colonne revient à nul, et la phrase
// dit ce que cela change. La version du dossier lu se retient (VERS-Q2) ; la ligne rendue porte la nouvelle, que la page garde ; sans
// ligne rendue : changée depuis, ou refusée, le dossier se relit. La carte ne se monte pas sur un dossier dont le code n'est pas lu.

interface Props {
  dossierId: string
  /** Le code tel que la page l'a lu : nul quand le dossier n'en a pas. Jamais `undefined` : la carte ne se monte pas sans lui. */
  codeNaf: string | null
  /** La version du dossier lu (`updated_at`, VERS-Q1), que l'enregistrement retient (VERS-Q2). Sans valeur par défaut. */
  versionDuDossier: string
  /** Ce que la base a écrit, sa version comprise : la page le prend tel quel. */
  onCodeNafUpdated: (modification: { code_naf: string | null; libelle_naf: string | null; updated_at?: string }) => void
  /** Relit la ligne du dossier, quand l'enregistrement n'a rien écrit : changée depuis, ou refusée. */
  onDossierARelire: () => void
}

export const CODE_NAF_NON_ENREGISTRE = 'Le code NAF n’a pas été enregistré : le dossier a changé depuis sa lecture, ou la base ne l’a '
  + 'pas laissé écrire. Il est relu : recommencez.'

export default function CodeNafCard({ dossierId, codeNaf, versionDuDossier, onCodeNafUpdated, onDossierARelire }: Props) {
  // La saisie, gardée AVEC le code dont elle est partie : un code changé ailleurs (la détection en tête du dossier, un autre onglet,
  // la relecture) la remet sur lui, plutôt que de proposer d'écraser ce code par une saisie partie d'un autre.
  const [saisieLue, setSaisieLue] = useState<{ pour: string | null; texte: string }>({ pour: codeNaf, texte: codeNaf ?? '' })
  const saisie = saisieLue.pour === codeNaf ? saisieLue.texte : codeNaf ?? ''
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [enregistre, setEnregistre] = useState(false)
  // Verrou d'exécution : un `useRef`, posé AVANT le `try` et relâché dans le `finally` (voir CLAUDE.md).
  const ecritureDuCode = useRef(false)

  // Ce que « Enregistrer » écrirait, jugé sur la saisie TELLE QU'ELLE PART : le refus se dit avant le clic.
  const lecture = lireLeCodeNafSaisi(saisie)
  const ecriture = ecritureDuCodeNaf(lecture, codeNaf)
  const refus = lecture.etat === 'refuse' ? lecture.motif : null

  async function enregistrer() {
    // Posé avant le `try` : dedans, le `return` du deuxième clic sortirait par le `finally` et relâcherait le verrou du premier.
    if (ecritureDuCode.current || ecriture === null) return
    ecritureDuCode.current = true
    setEnCours(true)
    setErreur(null)
    setEnregistre(false)
    try {
      const { data, error } = await retenirLaVersionLue(
        supabase.from('dossiers').update(ecriture).eq('id', dossierId),
        { updated_at: versionDuDossier }, colonnesRetenues('dossiers', []),
      ).select(`code_naf, libelle_naf, ${COLONNE_DE_VERSION}`).maybeSingle()
      if (error) {
        setErreur(messageErreur(error, 'Le code NAF n’a pas pu être enregistré.'))
        // Sans réponse revenue (relecture adverse du 13/12/2026), la base a pu écrire et changer la version du dossier : la page le
        // relit — sinon l'essai suivant partirait d'une version remplacée et serait refusé « changé depuis ».
        if (estUneCoupureDuReseau(error)) onDossierARelire()
        return
      }
      if (!data) {
        setErreur(CODE_NAF_NON_ENREGISTRE)
        onDossierARelire()
        return
      }
      // La ligne rendue, sa version comprise : la page la prend telle quelle, et la saisie repart du code que la base a gardé.
      const rendue = data as { code_naf: string | null; libelle_naf: string | null; updated_at?: string }
      onCodeNafUpdated(rendue)
      setSaisieLue({ pour: rendue.code_naf, texte: rendue.code_naf ?? '' })
      setEnregistre(true)
      // Écrite, mais sans sa version rendue : le dossier se relit, plutôt que de garder une version que la base a remplacée.
      if (versionRendue(data) === null) onDossierARelire()
    } catch (err) {
      setErreur(messageErreur(err, 'Le code NAF n’a pas pu être enregistré.'))
      if (estUneCoupureDuReseau(err)) onDossierARelire()
    } finally {
      ecritureDuCode.current = false
      setEnCours(false)
    }
  }

  return (
    <div className="card" style={{ maxWidth: 640, marginBottom: 20 }}>
      <h3 style={{ marginTop: 0 }}>Code NAF (APE)</h3>
      <p className="muted" style={{ marginTop: -8 }}>{typo(PHRASE_DE_CE_QUE_DECIDE_LE_CODE)}</p>
      <div className="field">
        <label htmlFor="code-naf">Code NAF (APE)</label>
        <input
          id="code-naf" value={saisie} disabled={enCours} autoComplete="off" placeholder="par exemple 86.90D" style={{ maxWidth: 200 }}
          onChange={(e) => { setSaisieLue({ pour: codeNaf, texte: e.target.value }); setErreur(null); setEnregistre(false) }}
          aria-invalid={refus !== null} aria-describedby={refus ? 'code-naf-refus' : undefined}
        />
      </div>
      {refus && <p id="code-naf-refus" className="error-text">{typo(refus)}</p>}
      {ecriture !== null && ecriture.code_naf === null && <p className="note-info">{typo(PHRASE_DU_CODE_REMIS_A_NUL)}</p>}
      {ecriture !== null && ecriture.code_naf !== null && <p className="muted">{typo(PHRASE_DU_LIBELLE_RETIRE)}</p>}
      {erreur && <p className="error-text">{typo(erreur)}</p>}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-primary btn-sm" disabled={ecriture === null || enCours} onClick={() => { void enregistrer() }}>
          {enCours ? 'Enregistrement…' : 'Enregistrer'}
        </button>
        {enregistre && <span className="muted">Enregistré ✓</span>}
      </div>
    </div>
  )
}
