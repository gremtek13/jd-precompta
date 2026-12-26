import { useRef, useState, type FormEvent } from 'react'
import ChampNombre from '../../components/ChampNombre'
import { supabase } from '../../lib/supabase'
import { messageErreur } from '../../lib/messageErreur'
import { gesteDuCabinetCoupe } from '../../lib/coupureDuReseau'
import { formatDate } from '../../lib/format'
import { LIBELLES_DES_SORTIES, type NatureDeLaSortie } from '../../lib/sortieDImmobilisation'
import type { SortieEnBase } from '../../lib/sortieDImmobilisationEnBase'
import {
  calculAvecLesParts, colonnesDeLaSortie, confirmationDeLaSortie, confirmationDuRetrait, exerciceEtProposition, jugerLaSaisie, lignesDuCalcul,
  PHRASE_DE_L_ETALEMENT, PHRASE_DES_ECRITURES, PHRASE_DU_PRIX_ENCAISSE, phraseDeLaProposition, phraseDuReport,
  refusDeLaSortieGardee, REGLES_D_UN_MONTANT_DE_SORTIE, SAISIE_DE_SORTIE_VIDE, saisieDeLaSortieEnBase, type ConditionsLues, type JugementDeLaSaisie,
  type SaisieDeLaSortie,
} from '../../lib/sortieDImmobilisationVue'
import type { Immobilisation } from '../../lib/types'
import type { PartsProfessionnellesDesBiens } from '../../lib/partProfessionnelleDesBiens'
import { MOTIF_DES_PARTS_PROFESSIONNELLES } from '../../lib/partProfessionnelleDesBiensDesMoteurs'
import { ECRITURES_DES_SORTIES_PREVUES } from '../../lib/rolesDeLaSortie'
import {
  confirmationDeLaSortieEcrite, ecrituresAEnvoyer, libelleDuGesteDeLaSortie, phraseDeLaSortieEcrite, type EtatDeLaSortieEcrite,
} from '../../lib/etatDeLaSortieEcrite'

// LA SORTIE D'UN BIEN DU REGISTRE, À L'ÉCRAN (conception 63, § 6, SORTIE2), montée par l'onglet Immobilisations sous
// `SORTIE_D_IMMOBILISATION_PREVUE` seulement. La règle et les mots vivent dans lib/sortieDImmobilisationVue.ts ; ici, l'affichage et
// les trois gestes — sortir, corriger, retirer —, chacun sous le verrou `sortieEnCours`, son erreur lue et dite, sa ligne relue
// (`.select('id').maybeSingle()` : aucune ligne, « changée depuis, ou refusée »), puis la relecture de l'onglet avant de relâcher.
// Une lecture partielle (`gestesRetenus`) n'offre aucun geste. Une réponse perdue (connexion coupée, relecture adverse de la Clôture
// du 12/12/2026) ne se dit plus « n'a pas été enregistrée » : l'écriture a pu aboutir, la phrase le dit et l'onglet se relit.
// L'ÉCRITURE DE LA SORTIE (SORTIE3, le branchement) : sous `ECRITURES_DES_SORTIES_PREVUES` seulement — baissé, l'onglet passe
// `ecriture` nul et rien n'en est dit. Son état et ses mots dans lib/etatDeLaSortieEcrite.ts ; le geste, « Écrire la sortie »
// (ou la réécrire, ou retirer celle qui n'est plus attendue), appelle `ecrire_sortie_d_immobilisation` seule, sous son verrou
// `ecritureEnCours`, son refus dit avant le clic, son erreur lue et dite, l'onglet relu avant de relâcher.
// UN MESSAGE SUIVI D'UNE RELECTURE (12/12/2026) : une sortie changée depuis sa lecture (aucune ligne rendue), ou une réponse perdue,
// se disait dans la fiche avec « Relisez l'onglet », sans que rien relise ; et la fiche, clée par la version de la sortie, se
// remonte à la relecture et aurait perdu son message. L'onglet le porte au-dessus d'elle (`direDansLOnglet`), et relit sous le verrou :
// la fiche se remonte sur la version relue, le message encore dit. Les autres refus restent dans la fiche, qui ne se remonte pas.
// LES PARTS PROFESSIONNELLES DES BIENS (conception 71, R6 ; MIXTE4) : l'onglet passe celles que la 2035 lit
// (`partsProfessionnellesPourLesMoteurs`) — leur absence le drapeau `PART_PROFESSIONNELLE_DES_BIENS_PREVUE` baissé, la fiche d'hier
// à l'octet ; levé, les lignes du dossier lues en entier. Nulles (une lecture partielle ou pas revenue), rien ne se calcule, et
// l'onglet retient les gestes (`gestesRetenus`) : un calcul sans elles déduirait la part personnelle d'une année. Pour un bien qui
// en porte (MIXTE3-Q1 (A), tranchée par le cabinet le 21/12/2026), la quote-part et son calcul se disent avant le clic : les
// amortissements déduits année par année, la quote-part du résultat et un avis (`calculAvecLesParts`) ; sans part, rien de plus.

interface Props {
  dossierId: string
  bien: Immobilisation
  /** La sortie gardée de ce bien, ou nulle. */
  sortie: SortieEnBase | null
  /** Toutes les sorties du dossier, lues en entier : l'exercice les compense. */
  sorties: readonly SortieEnBase[]
  immobilisations: readonly Immobilisation[]
  conditions: ConditionsLues
  anneesValidees: readonly number[]
  /** Pourquoi aucun geste n'est offert (une lecture partielle), sinon nul. */
  gestesRetenus: string | null
  /** La relecture de l'onglet, attendue avant de relâcher le verrou. */
  relire: () => Promise<void>
  fermer: () => void
  /** Le message qui doit survivre à la relecture (la fiche s'y remonte) : l'onglet le dit au-dessus d'elle ; nul l'efface. */
  direDansLOnglet: (message: string | null) => void
  /** L'état de l'écriture de la sortie gardée, tout ce qui la juge lu en entier ; nul le drapeau baissé, sans sortie gardée, ou
   *  sur une lecture partielle. */
  ecriture: EtatDeLaSortieEcrite | null
  /** Pourquoi les écritures des sorties n'ont pas été lues en entier, sinon nul. */
  ecritureIllisible: string | null
  /** Les parts professionnelles des biens, comme la 2035 les reçoit ; nulles, non lues en entier : aucun calcul. */
  partsDesBiens: PartsProfessionnellesDesBiens | null
}

const NATURES: readonly NatureDeLaSortie[] = ['cession', 'mise_au_rebut', 'retrait']
const PHRASE_DE_LA_RELECTURE = 'L’onglet est relu : la fiche montre la sortie telle qu’elle est maintenant.'

export default function SortieDUnBien({ dossierId, bien, sortie, sorties, immobilisations, conditions, anneesValidees, gestesRetenus, relire, direDansLOnglet, fermer, ecriture, ecritureIllisible, partsDesBiens }: Props) {
  const [saisie, setSaisie] = useState<SaisieDeLaSortie>(sortie ? saisieDeLaSortieEnBase(sortie) : SAISIE_DE_SORTIE_VIDE)
  const [message, setMessage] = useState<string | null>(null)
  const sortieEnCours = useRef(false)
  const ecritureEnCours = useRef(false)
  const [enCours, setEnCours] = useState(false)

  const jugement: JugementDeLaSaisie = partsDesBiens === null
    ? { sortie: null, calcul: null, refus: MOTIF_DES_PARTS_PROFESSIONNELLES }
    : jugerLaSaisie(bien, saisie, anneesValidees, partsDesBiens)
  // SORTIE2-Q1 (B) : l'exonération retenue part avec la sortie ; son refus se dit avant le clic, un choix autre que celui des autres
  // sorties de l'exercice aussi, sans refuser (`avisDuTaux`). La case suit la proposition tant que le cabinet ne l'a pas touchée
  // (SORTIE2Q1-Q2 (A) : cochée d'emblée au taux proposé, décochable).
  const choix = jugement.sortie && partsDesBiens
    ? exerciceEtProposition(immobilisations, sorties, bien.id, dossierId, jugement.sortie, saisie.exonerationRetenue, conditions, partsDesBiens) : null
  const exercice = choix?.exercice ?? null
  const avecLesParts = jugement.sortie && partsDesBiens ? calculAvecLesParts(bien.id, jugement.sortie, partsDesBiens) : null
  const gardee = sortie ? refusDeLaSortieGardee(sortie, anneesValidees) : { corriger: null, retirer: null }
  const changer = (champ: keyof SaisieDeLaSortie) => (valeur: string) => setSaisie({ ...saisie, [champ]: valeur })

  // Le message part dans l'onglet AVANT la relecture, attendue sous le verrou du geste : la fiche relue le trouve au-dessus d'elle.
  async function direEtRelire(texte: string) {
    direDansLOnglet(texte)
    await relire()
  }

  async function enregistrer(e: FormEvent) {
    e.preventDefault()
    // Les trois gestes d'un même bien, un à la fois (relecture adverse du 12/12/2026) : ni correction ni retrait sous l'écriture en vol.
    if (sortieEnCours.current || ecritureEnCours.current || gestesRetenus || !jugement.sortie || !choix || choix.refusDuTaux || gardee.corriger) return
    if (!window.confirm(confirmationDeLaSortie(bien.libelle, jugement.calcul, sortie !== null))) return
    sortieEnCours.current = true
    setEnCours(true)
    setMessage(null)
    direDansLOnglet(null)
    try {
      const colonnes = colonnesDeLaSortie(jugement.sortie, choix.taux)
      const { data, error } = sortie
        ? await supabase.from('sorties_d_immobilisations').update(colonnes)
          .eq('id', sortie.id).eq('dossier_id', dossierId).eq('modifiee_le', sortie.modifiee_le).select('id').maybeSingle()
        : await supabase.from('sorties_d_immobilisations').insert({ dossier_id: dossierId, immobilisation_id: bien.id, ...colonnes })
          .select('id').maybeSingle()
      if (error) {
        const coupe = gesteDuCabinetCoupe(error, sortie ? 'la sortie est peut-être corrigée' : 'la sortie est peut-être enregistrée')
        // Partie sans réponse, l'écriture a pu aboutir : l'onglet le dit et se relit sous le verrou, avant tout second envoi.
        if (coupe) await direEtRelire(coupe)
        else setMessage(messageErreur(error, sortie ? 'La sortie n’a pas été corrigée.' : 'La sortie n’a pas été enregistrée.'))
        return
      }
      if (!data) {
        await direEtRelire(`La sortie a changé depuis sa lecture, ou la base l’a refusée : rien n’est écrit. ${PHRASE_DE_LA_RELECTURE}`)
        return
      }
      await relire()
      fermer()
    } finally {
      sortieEnCours.current = false
      setEnCours(false)
    }
  }

  async function retirer() {
    if (sortieEnCours.current || ecritureEnCours.current || gestesRetenus || !sortie || gardee.retirer) return
    if (!window.confirm(confirmationDuRetrait(bien.libelle, sortie, ecriture))) return
    sortieEnCours.current = true
    setEnCours(true)
    setMessage(null)
    direDansLOnglet(null)
    try {
      const { data, error } = await supabase.from('sorties_d_immobilisations').delete()
        .eq('id', sortie.id).eq('dossier_id', dossierId).eq('modifiee_le', sortie.modifiee_le).select('id').maybeSingle()
      if (error) {
        const coupe = gesteDuCabinetCoupe(error, 'la sortie est peut-être retirée')
        if (coupe) await direEtRelire(coupe)
        else setMessage(messageErreur(error, 'La sortie n’a pas été retirée.'))
        return
      }
      if (!data) {
        await direEtRelire(`La sortie a changé depuis sa lecture, ou la base l’a refusée : rien n’est retiré. ${PHRASE_DE_LA_RELECTURE}`)
        return
      }
      await relire()
      fermer()
    } finally {
      sortieEnCours.current = false
      setEnCours(false)
    }
  }

  async function ecrireLaSortie() {
    if (ecritureEnCours.current || sortieEnCours.current || gestesRetenus || !sortie || ecriture === null) return
    const lignes = ecrituresAEnvoyer(ecriture)
    if (lignes === null) return
    if (!window.confirm(confirmationDeLaSortieEcrite(bien.libelle, ecriture))) return
    ecritureEnCours.current = true
    setEnCours(true)
    setMessage(null)
    direDansLOnglet(null)
    try {
      const { error } = await supabase.rpc('ecrire_sortie_d_immobilisation', { p_sortie_id: sortie.id, p_ecritures: lignes })
      if (error) {
        const coupe = gesteDuCabinetCoupe(error, 'l’écriture de la sortie est peut-être faite')
        if (coupe) await direEtRelire(coupe)
        else setMessage(messageErreur(error, 'L’écriture de la sortie n’a pas été écrite.'))
        return
      }
      await relire()
    } finally {
      ecritureEnCours.current = false
      setEnCours(false)
    }
  }

  const gesteDeLEcriture = ecriture ? libelleDuGesteDeLaSortie(ecriture) : null
  const proposition = choix?.proposition ?? null
  return (
    <form onSubmit={enregistrer} aria-label={`Sortie du registre de ${bien.libelle}`}>
      <h4 style={{ marginTop: 0 }}>
        {sortie ? `Sorti le ${formatDate(sortie.date_sortie)} (${LIBELLES_DES_SORTIES[sortie.nature].toLowerCase()})` : 'Sortir ce bien du registre'}
      </h4>
      <div className="field-row">
        <label className="field">
          Nature
          <select value={saisie.nature} onChange={(e) => changer('nature')(e.target.value)}>
            {NATURES.map((n) => <option key={n} value={n}>{LIBELLES_DES_SORTIES[n]}</option>)}
          </select>
        </label>
        <label className="field">
          Date de sortie
          <input type="date" value={saisie.date} onChange={(e) => changer('date')(e.target.value)} />
        </label>
        <label className="field">
          {saisie.nature === 'retrait' ? 'Valeur vénale au jour du retrait (€)' : saisie.nature === 'cession' ? 'Prix de cession, net de frais (€)' : 'Ce que rapporte le rebut (€)'}
          <ChampNombre regles={REGLES_D_UN_MONTANT_DE_SORTIE} value={saisie.prix} onChange={(e) => changer('prix')(e.target.value)} />
        </label>
      </div>
      <div className="field-row">
        <label className="field">
          Quote-part professionnelle
          <input value={saisie.quotePart} placeholder="Vide : usage entier ; 2/3 ; 80 %" onChange={(e) => changer('quotePart')(e.target.value)} />
        </label>
        <label className="field">
          Base amortissable admise d’un véhicule (€)
          <ChampNombre regles={REGLES_D_UN_MONTANT_DE_SORTIE} value={saisie.baseDeductible} placeholder="Vide : sans limitation" onChange={(e) => changer('baseDeductible')(e.target.value)} />
        </label>
        <label className="field">
          Années sous le barème kilométrique
          <input value={saisie.anneesSousBareme} placeholder="2024, 2025" onChange={(e) => changer('anneesSousBareme')(e.target.value)} />
        </label>
        {bien.cumul_repris != null && (
          <label className="field">
            Part déduite du cumul repris (€)
            <ChampNombre regles={REGLES_D_UN_MONTANT_DE_SORTIE} value={saisie.deduitsDuCumulRepris} placeholder="Vide : non dite" onChange={(e) => changer('deduitsDuCumulRepris')(e.target.value)} />
          </label>
        )}
      </div>

      {jugement.refus !== null ? (
        <p className="muted" data-refus-de-la-sortie>{jugement.refus}</p>
      ) : (
        <>
          <div className="table-scroll">
            <table aria-label={`Calcul de la sortie de ${bien.libelle}`}>
              <tbody>
                {lignesDuCalcul(jugement.calcul, jugement.sortie.quotePart).map((l) => (
                  <tr key={l.libelle}>
                    {/* Une étiquette de ligne, pas un en-tête de colonne (relecture au navigateur du 18/12/2026) : sans ce style, la
                        règle des `th` l'écrivait en petites capitales grises, « AMORTISSEMENTS PRATIQUÉS JUSQU'À LA VEILLE… ». */}
                    <th scope="row" style={{ textAlign: 'left', fontWeight: 'normal', textTransform: 'none', letterSpacing: 'normal', fontSize: 'inherit', color: 'inherit' }}>{l.libelle}</th>
                    <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{l.valeur}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {avecLesParts && avecLesParts.lignes.length > 0 && (
            <div className="table-scroll">
              <table aria-label={`Amortissements déduits de ${bien.libelle}, année par année`}>
                <tbody>
                  {avecLesParts.lignes.map((l) => (
                    <tr key={l.libelle}>
                      <th scope="row" style={{ textAlign: 'left', fontWeight: 'normal', textTransform: 'none', letterSpacing: 'normal', fontSize: 'inherit', color: 'inherit' }}>{l.libelle}</th>
                      <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{l.valeur}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {avecLesParts && <p className="muted" data-quote-part-de-la-sortie>{avecLesParts.phrase}</p>}
          {avecLesParts?.avis && <p className="muted" data-avis-de-la-quote-part>{avecLesParts.avis}</p>}
          {exercice && exercice.refus.length > 0 && (
            <p className="muted">
              Une autre sortie de l’exercice ne se calcule pas ({exercice.refus.map((r) => `« ${r.libelle} » : ${r.refus}`).join(' ; ')}) :
              CB et CK se taisent jusqu’à ce qu’elle soit reprise.
            </p>
          )}
          {exercice && exercice.refus.length === 0 && <p className="muted">{phraseDuReport(exercice)}</p>}
          {proposition && <p className="muted">{phraseDeLaProposition(proposition, conditions.motif)}</p>}
          {(proposition?.proposee || choix?.retenue) && (
            <label className="field" style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <input type="checkbox" checked={choix?.retenue ?? false}
                onChange={(e) => setSaisie({ ...saisie, exonerationRetenue: e.target.checked })} />
              Retenir l’exonération de l’article 151 septies{proposition?.proposee ? ` (${proposition.taux.numerateur}/${proposition.taux.denominateur})` : ''}
            </label>
          )}
          {choix?.refusDuTaux && <p className="muted" data-refus-de-l-exoneration>{choix.refusDuTaux}</p>}
          {choix?.avisDuTaux && <p className="muted" data-avis-de-l-exoneration>{choix.avisDuTaux}</p>}
        </>
      )}
      <p className="muted">{PHRASE_DE_L_ETALEMENT}</p>
      {/* Les écritures de la sortie : « pas encore » le drapeau baissé ; levé, leur état se dit plus bas, le prix seul reste ici. */}
      <p className="muted">{ECRITURES_DES_SORTIES_PREVUES ? PHRASE_DU_PRIX_ENCAISSE : PHRASE_DES_ECRITURES}</p>
      {sortie && ecriture && <p className="muted" data-ecriture-de-la-sortie>{phraseDeLaSortieEcrite(ecriture)}</p>}
      {sortie && ecritureIllisible && <p className="muted">{ecritureIllisible}</p>}
      {gestesRetenus && <p className="muted">{gestesRetenus}</p>}
      {gardee.corriger && <p className="muted">{gardee.corriger}</p>}
      {message && <p className="error-text" role="alert">{message}</p>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {!gestesRetenus && !gardee.corriger && (
          <button type="submit" className="btn btn-primary btn-sm" disabled={enCours || jugement.refus !== null || Boolean(choix?.refusDuTaux)}>
            {enCours ? 'Enregistrement…' : sortie ? 'Corriger la sortie' : 'Sortir du registre'}
          </button>
        )}
        {sortie && !gestesRetenus && !gardee.retirer && (
          <button type="button" className="btn btn-danger btn-sm" disabled={enCours} onClick={retirer}>Retirer la sortie</button>
        )}
        {sortie && !gestesRetenus && gesteDeLEcriture && (
          <button type="button" className="btn btn-outline btn-sm" disabled={enCours} onClick={ecrireLaSortie}>{gesteDeLEcriture}</button>
        )}
        <button type="button" className="btn btn-outline btn-sm" disabled={enCours} onClick={fermer}>Fermer</button>
      </div>
    </form>
  )
}
