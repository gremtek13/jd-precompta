import { useEffect, useRef, useState } from 'react'
import { typo } from '../../lib/typographie'
import { useDerniereLecture } from '../../lib/derniereLecture'
import { echecDuGeste } from '../../lib/messageErreur'
import { COMPTES_BANCAIRES_PREVUS, dateDite } from '../../lib/comptesBancaires'
import {
  ceQuiResteModifiable, changements, compteDuPlanDit, comptesDesRolesDuPlan, confirmationDeLaCreation, confirmationDeLaModification,
  AVIS_DU_512_PROPRE_A_LA_CREATION_PREVU, avertissementDuSoldeHorsDesComptes, avisDu512PropreALaCreation, jugerLaCreation, jugerLaModification, regleDuComptePropreDite, retraitDuCompte, saisieDuCompte, saisieNeuve, usageDe, type SaisieDeLaFiche,
} from '../../lib/ficheDesComptesBancaires'
import {
  corrigerLeCompte, creerLeCompte, lireLaFiche, retirerLeCompte, type Issue, type LectureDeLaFiche,
} from '../../lib/ficheDesComptesBancairesLecture'
import { LIBELLE_NOM_COMPTE_BANCAIRE } from '../../lib/droitsAcces'
import type { PlanComptable } from '../../lib/planComptable'
import type { ModeComptable } from '../../lib/types'
import {
  argumentsDuSoldeDOuverture, confirmationDuSoldeDOuverture, dateDOuvertureFigee, etatDitDuSoldeDOuverture, gesteDuSoldeDOuverture,
  soldesDOuvertureDesComptes, type SoldeDOuvertureDUnCompte,
} from '../../lib/soldeDOuvertureDUnCompteAjoute'
import { ecrireLeSoldeDOuverture, lireLesSoldesDOuverture, type LectureDesSoldesDOuverture } from '../../lib/soldeDOuvertureLecture'

// LA CARTE « COMPTES BANCAIRES » DE L'ONGLET INFORMATIONS (ligne 26.6, lot MCB6 ; HISTORIQUE.md, « 11/11/2026 — LES ÉCRANS DU
// CABINET POUR PLUSIEURS COMPTES BANCAIRES (MCB6) »), derrière `COMPTES_BANCAIRES_PREVUS` (la migration `comptes_bancaires`,
// préparée) : baissé, elle ne rend rien et ne lit rien. Informations plutôt que Banque : un compte est un réglage du dossier,
// comme la source des ventes ou la numérotation, et l'import, dans Banque, le choisit seulement.
// Elle dit chaque compte — son nom, que le client « Banque » lit (MCB-Q8), le compte du plan où s'écrit sa banque et depuis
// quand (MCB-Q1, MCB-Q7), son ouverture et sa clôture, la fin de son identifiant (MCB2), ce que la base porte sous lui et ce
// qu'elle permet encore d'en changer — et offre de créer un compte, d'en corriger un, et d'en retirer un créé par erreur
// (MCB6-Q1 : seulement quand la base l'accepterait, sinon la raison se dit sous sa ligne ; la confirmation le nomme). La date
// d'un compte propre ne se pose ni sur un exercice validé ni avant lui (MCB6-Q2, dite avant le clic). Ce qu'elle juge vient de
// lib/ficheDesComptesBancaires.ts (les refus de l'application, puis ceux de la base, dits avant le clic sur la saisie telle
// qu'elle part), ce qu'elle lit et écrit de lib/ficheDesComptesBancairesLecture.ts (qui ne rejette jamais) ; lue en partie,
// refusée ou rompue, elle le dit et n'offre AUCUN geste ; rien ne s'affirme avant le retour de la lecture. Chaque confirmation
// nomme ce qui change et ce qui se figera ; chaque geste passe sous un verrou relâché après la relecture.
// LE SOLDE D'OUVERTURE D'UN COMPTE AJOUTÉ (BANQUE-NEUF-Q1 (A), conception 72, § 6 ; lot 3), derrière `SOLDE_D_OUVERTURE_PREVU`
// baissé : la ligne d'un compte autre que le principal dit son état (lib/soldeDOuvertureDUnCompteAjoute.ts, aux mots de la base)
// et offre de l'écrire, le réécrire ou le retirer ; lu en partie, rien ne s'offre. Drapeau baissé, rien ne se lit ni ne se dit :
// la carte d'hier.

export default function ComptesBancairesCard({ dossierId, plan, mode }: { dossierId: string; plan: PlanComptable; mode: ModeComptable }) {
  if (!COMPTES_BANCAIRES_PREVUS) return null
  return <CarteDesComptes dossierId={dossierId} plan={plan} mode={mode} />
}

type Edition = { mode: 'creation' } | { mode: 'correction'; id: string }

function CarteDesComptes({ dossierId, plan, mode }: { dossierId: string; plan: PlanComptable; mode: ModeComptable }) {
  const [lu, setLu] = useState<LectureDeLaFiche | null>(null)
  const [soldesLus, setSoldesLus] = useState<LectureDesSoldesDOuverture | null>(null)
  const [edition, setEdition] = useState<Edition | null>(null)
  const [saisie, setSaisie] = useState<SaisieDeLaFiche | null>(null)
  const [enCours, setEnCours] = useState(false)
  // Ce que le dernier geste a dit, avec le dossier écrit : ailleurs, la carte n'en dit rien.
  const [avis, setAvis] = useState<{ dossierId: string; erreur: string | null; fait: string | null } | null>(null)
  // Le verrou d'exécution, en `useRef` : `enCours` ne prend effet qu'au rendu suivant, et deux clics du même rendu écriraient deux fois.
  const gesteEnCours = useRef(false)
  // Le dossier affiché : une relecture qui revient pour un autre ne remplace pas la sienne.
  const affiche = useRef(dossierId)

  useEffect(() => {
    affiche.current = dossierId
    let annule = false
    void lireLaFiche(dossierId).then((lecture) => { if (!annule) setLu(lecture) })
    void lireLesSoldesDOuverture(dossierId).then((lecture) => { if (!annule) setSoldesLus(lecture) })
    return () => { annule = true }
  }, [dossierId])

  // Relue après chaque geste, quoi qu'il arrive : la fiche et les soldes d'ouverture tels que la base les tient maintenant.
  // Une relecture partie avant une autre n'écrit pas par-dessus elle (`useDerniereLecture`, COURSES-Q1).
  const commencer = useDerniereLecture()
  async function relire(dossierEcrit: string) {
    const courante = commencer()
    const [relue, soldesRelus] = await Promise.all([lireLaFiche(dossierEcrit), lireLesSoldesDOuverture(dossierEcrit)])
    if (!courante()) return
    if (affiche.current !== dossierEcrit) return
    setLu(relue)
    setSoldesLus(soldesRelus)
  }

  const lecture = lu?.dossierId === dossierId ? lu : null
  const comptes = lecture?.etat === 'lue' ? lecture.comptes : null
  const usages = lecture?.etat === 'lue' ? lecture.usages : null
  const exercices = lecture?.etat === 'lue' ? lecture.exercices : null
  const lectureDesSoldes = soldesLus?.dossierId === dossierId ? soldesLus : null
  // Les soldes d'ouverture, recomposés sur la fiche et leurs lectures, toutes revenues EN ENTIER ; sinon aucun (et aucun geste).
  const soldes: readonly SoldeDOuvertureDUnCompte[] | null = comptes !== null && exercices?.etat === 'lus' && lectureDesSoldes?.etat === 'lue'
    ? soldesDOuvertureDesComptes({
      comptes, modeComptable: mode, anneesValidees: exercices.annees, datesDeLaReprise: lectureDesSoldes.datesDeLaReprise,
      releves: lectureDesSoldes.releves, compteDeLaBanque: plan.banque, compteDeLExploitant: plan.exploitant, brouillon: lectureDesSoldes.brouillon,
    })
    : null
  const soldesIllisibles = lectureDesSoldes?.etat === 'illisible' ? lectureDesSoldes.motif
    : lectureDesSoldes?.etat === 'lue' && exercices?.etat === 'illisibles' ? `les exercices validés : ${exercices.motif}` : null
  const erreur = avis?.dossierId === dossierId ? avis.erreur : null
  const fait = avis?.dossierId === dossierId ? avis.fait : null
  const roles = comptesDesRolesDuPlan(plan)
  const editeDansCeDossier = edition !== null && saisie !== null && comptes !== null && usages !== null && exercices !== null
  const avant = editeDansCeDossier && edition.mode === 'correction' ? comptes.find((c) => c.id === edition.id) ?? null : null
  const usageAvant = avant && usages ? usageDe(usages, avant.id) : null
  const jugement = !editeDansCeDossier ? null
    : edition.mode === 'creation' ? jugerLaCreation(saisie, comptes, roles, exercices)
      : avant && usageAvant ? jugerLaModification(avant, saisie, comptes, roles, usageAvant, exercices) : null
  const rienNeChange = jugement?.ligne != null && avant !== null && changements(avant, jugement.ligne).length === 0
  // MCBR2-Q1 : le solde du 31 décembre du dernier exercice validé, dans aucun compte — dit avant le clic, sur la saisie telle
  // qu'elle part, et repris par la confirmation ; un avertissement, le bouton reste offert.
  const avertissement = jugement?.ligne != null && exercices !== null ? avertissementDuSoldeHorsDesComptes(jugement.ligne, exercices) : null
  const principalAEcrire = edition?.mode === 'creation' ? comptes?.length === 0 : avant?.principal === true
  const fige = avant !== null && usageAvant !== null && !avant.principal && (usageAvant.mouvements > 0 || usageAvant.releves > 0)
  // BANQUENEUF-Q5 (A), règle d'écran : la date d'ouverture qui porte un solde d'ouverture figé ne se change plus.
  const dateFigee = avant !== null ? dateDOuvertureFigee(soldes?.find((x) => x.compte.id === avant.id)) : null

  function ouvrir(e: Edition) {
    if (comptes === null || exercices === null) return
    const compte = e.mode === 'correction' ? comptes.find((c) => c.id === e.id) : undefined
    if (e.mode === 'correction' && compte === undefined) return
    setEdition(e)
    setSaisie(compte ? saisieDuCompte(compte) : saisieNeuve(comptes, roles, exercices))
    setAvis(null)
  }

  function fermer() {
    setEdition(null)
    setSaisie(null)
  }

  async function enregistrer() {
    // Posé avant le `try` : dedans, le `return` du deuxième clic sortirait par le `finally` et relâcherait le verrou du premier.
    if (gesteEnCours.current || !jugement || jugement.ligne === null || edition === null || rienNeChange) return
    const corrige = edition.mode === 'correction' && avant !== null && usageAvant !== null ? { avant, usage: usageAvant } : null
    if (edition.mode === 'correction' && corrige === null) return
    gesteEnCours.current = true
    const dossierEcrit = dossierId
    const ligne = jugement.ligne
    try {
      const confirmation = (corrige === null ? confirmationDeLaCreation(ligne, plan.banque)
        : confirmationDeLaModification(corrige.avant, ligne, corrige.usage)) + (avertissement === null ? '' : ` ${avertissement}`)
      if (!window.confirm(confirmation)) return
      setEnCours(true)
      setAvis(null)
      const issue: Issue = edition.mode === 'creation' ? await creerLeCompte(dossierEcrit, ligne) : await corrigerLeCompte(dossierEcrit, edition.id, ligne)
      if (issue.ok) {
        setAvis({ dossierId: dossierEcrit, erreur: null, fait: edition.mode === 'creation' ? `Le compte « ${ligne.libelle} » est créé ✓` : `Le compte « ${ligne.libelle} » est corrigé ✓` })
        fermer()
      } else {
        setAvis({ dossierId: dossierEcrit, erreur: echecDuGeste('Rien n’a changé', issue.message), fait: null })
      }
      // Relue, quoi qu'il arrive : les comptes tels que la base les tient maintenant.
      await relire(dossierEcrit)
    } finally {
      gesteEnCours.current = false
      setEnCours(false)
    }
  }

  // MCB6-Q1 : retirer un compte créé par erreur. Le jugement se refait sur la fiche telle qu'elle est lue au clic : un compte
  // qui porte désormais un mouvement ne part plus, et la confirmation nomme celui qui part.
  async function retirer(id: string) {
    // Le même verrou que la création et la correction, posé avant le `try` : un seul geste de la carte à la fois.
    if (gesteEnCours.current || comptes === null || usages === null || edition !== null) return
    const compte = comptes.find((c) => c.id === id)
    if (compte === undefined) return
    const retrait = retraitDuCompte(compte, comptes, usageDe(usages, id))
    if (!retrait.offert) return
    gesteEnCours.current = true
    const dossierEcrit = dossierId
    try {
      if (!window.confirm(retrait.confirmation)) return
      setEnCours(true)
      setAvis(null)
      const issue = await retirerLeCompte(dossierEcrit, id)
      setAvis(issue.ok
        ? { dossierId: dossierEcrit, erreur: null, fait: `Le compte « ${compte.libelle} » est retiré ✓` }
        : { dossierId: dossierEcrit, erreur: echecDuGeste('Rien n’a changé', issue.message), fait: null })
      // Relue, quoi qu'il arrive : les comptes tels que la base les tient maintenant.
      await relire(dossierEcrit)
    } finally {
      gesteEnCours.current = false
      setEnCours(false)
    }
  }

  // Le solde d'ouverture d'un compte ajouté (conception 72, § 6) : écrit, réécrit ou retiré par `ecrire_solde_d_ouverture` seule,
  // sur la composition que la carte vient de recomposer — la base la recompose à son tour et refuse un écart. Le même verrou que
  // les autres gestes de la carte, posé avant le `try` ; la confirmation nomme le jour, le montant, le 512 et le compte de
  // l'exploitant, et ce qu'elle n'établit pas.
  async function ecrireLeSolde(id: string) {
    if (gesteEnCours.current || soldes === null || edition !== null) return
    const solde = soldes.find((x) => x.compte.id === id)
    if (solde === undefined) return
    const geste = gesteDuSoldeDOuverture(solde)
    const confirmation = confirmationDuSoldeDOuverture(solde)
    if (geste === null || confirmation === null) return
    gesteEnCours.current = true
    const dossierEcrit = dossierId
    try {
      if (!window.confirm(confirmation)) return
      setEnCours(true)
      setAvis(null)
      const issue = await ecrireLeSoldeDOuverture(argumentsDuSoldeDOuverture(dossierEcrit, id, geste.compose === 'attendu' ? solde.attendu : null))
      setAvis(issue.ok
        ? { dossierId: dossierEcrit, erreur: null, fait: geste.compose === 'vide' ? `Le solde d’ouverture de « ${solde.compte.libelle} » est retiré ✓` : `Le solde d’ouverture de « ${solde.compte.libelle} » est écrit ✓` }
        : { dossierId: dossierEcrit, erreur: echecDuGeste('Rien n’a changé', issue.message), fait: null })
      await relire(dossierEcrit)
    } finally {
      gesteEnCours.current = false
      setEnCours(false)
    }
  }

  const champ = (cle: keyof SaisieDeLaFiche) => (valeur: string) => setSaisie((s) => (s === null ? s : { ...s, [cle]: valeur }))

  return (
    <div className="card" style={{ maxWidth: 640, marginBottom: 20 }} data-testid="comptes-bancaires">
      <h3 style={{ marginTop: 0 }}>Comptes bancaires</h3>
      <p className="muted" style={{ marginTop: -8 }}>
        {typo('Les comptes bancaires professionnels du dossier : chaque relevé s’importe sous le sien, dans l’onglet Banque. Le compte '
          + `principal suit le compte de banque du plan (${plan.banque}) ; ${regleDuComptePropreDite(exercices)}`)}
      </p>
      {lecture === null && <p className="muted">Chargement…</p>}
      {lecture?.etat === 'illisible' && (
        <p className="error-text" role="alert">
          Les comptes bancaires n’ont pas pu être lus en entier — {lecture.motif}. Aucun geste n’est offert tant qu’ils ne le sont pas.
        </p>
      )}
      {soldesIllisibles !== null && (
        <p className="error-text" role="alert" data-testid="soldes-d-ouverture-illisibles">
          Les soldes d’ouverture des comptes ajoutés n’ont pas pu être lus en entier — {soldesIllisibles}. Aucun ne s’écrit tant qu’ils ne le sont pas.
        </p>
      )}
      {comptes !== null && usages !== null && (
        <>
          {comptes.length === 0 && (
            <p className="muted">
              Le dossier ne tient encore aucun compte : le premier relevé importé crée le compte principal. Le créer ici permet de
              lui donner son nom et sa date d’ouverture d’abord.
            </p>
          )}
          <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {comptes.map((c) => {
              const u = usageDe(usages, c.id)
              const retrait = retraitDuCompte(c, comptes, u)
              const solde = soldes?.find((x) => x.compte.id === c.id)
              const soldeDit = solde ? etatDitDuSoldeDOuverture(solde) : null
              const gesteDuSolde = solde ? gesteDuSoldeDOuverture(solde) : null
              return (
                <li key={c.id} style={{ marginBottom: 12 }} data-testid={`compte-bancaire-${c.id}`}>
                  <strong>{c.libelle}</strong>{c.principal && <span className="muted"> — compte principal</span>}
                  <div className="muted">
                    Sa banque s’écrit {compteDuPlanDit(c, plan.banque)}.
                    {c.ouvert_le !== null && ` Ouvert le ${dateDite(c.ouvert_le)}.`}
                    {c.clos_le !== null && ` Clos le ${dateDite(c.clos_le)}.`}
                    {c.fin_d_identifiant !== null && ` Identifiant •••• ${c.fin_d_identifiant}.`}
                    {` ${u.mouvements} mouvement${u.mouvements > 1 ? 's' : ''}, ${u.releves} relevé${u.releves > 1 ? 's' : ''} contrôlé${u.releves > 1 ? 's' : ''}.`}
                  </div>
                  <div className="muted">{ceQuiResteModifiable(c, u)}</div>
                  {!retrait.offert && <div className="muted" data-testid={`retrait-refuse-${c.id}`}>{retrait.raison}</div>}
                  {soldeDit !== null && <div className="muted" data-testid={`solde-d-ouverture-${c.id}`}>{typo(soldeDit)}</div>}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    <button type="button" className="btn btn-secondary btn-sm btn-qui-passe-a-la-ligne" disabled={enCours || edition !== null}
                      onClick={() => ouvrir({ mode: 'correction', id: c.id })}>
                      Corriger « {c.libelle} »
                    </button>
                    {gesteDuSolde !== null && (
                      <button type="button" className="btn btn-secondary btn-sm btn-qui-passe-a-la-ligne" disabled={enCours || edition !== null}
                        onClick={() => { void ecrireLeSolde(c.id) }}>
                        {gesteDuSolde.libelle}
                      </button>
                    )}
                    {retrait.offert && (
                      <button type="button" className="btn btn-danger btn-sm btn-qui-passe-a-la-ligne" disabled={enCours || edition !== null}
                        onClick={() => { void retirer(c.id) }}>
                        Retirer « {c.libelle} »
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
          {erreur && <p className="error-text">{erreur}</p>}
          {fait && <p className="muted">{fait}</p>}
          {edition === null && (
            <button type="button" className="btn btn-primary btn-sm" disabled={enCours} onClick={() => ouvrir({ mode: 'creation' })}>
              {comptes.length === 0 ? 'Créer le compte principal' : 'Ajouter un compte bancaire'}
            </button>
          )}
          {edition !== null && saisie !== null && (
            <fieldset className="field" style={{ border: 'none', padding: 0, margin: 0, minWidth: 0 }}>
              <legend>
                <strong>{edition.mode === 'creation' ? (principalAEcrire ? 'Le compte principal' : 'Un compte bancaire de plus') : `Corriger « ${avant?.libelle ?? ''} »`}</strong>
              </legend>
              <div className="field">
                <label htmlFor="compte-bancaire-libelle">{LIBELLE_NOM_COMPTE_BANCAIRE}</label>
                <input id="compte-bancaire-libelle" value={saisie.libelle} maxLength={80} disabled={enCours} onChange={(e) => champ('libelle')(e.target.value)} />
              </div>
              {!principalAEcrire && (
                <div className="field-row" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <div className="field">
                    <label htmlFor="compte-bancaire-compte">Son compte du plan (512 et trois chiffres)</label>
                    <input id="compte-bancaire-compte" value={saisie.compte} inputMode="numeric" style={{ maxWidth: 140 }} disabled={enCours || fige}
                      onChange={(e) => champ('compte')(e.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor="compte-bancaire-depuis">Qu’il tient depuis le 1er janvier de</label>
                    <input id="compte-bancaire-depuis" value={saisie.depuis} inputMode="numeric" style={{ maxWidth: 110 }} disabled={enCours || fige}
                      onChange={(e) => champ('depuis')(e.target.value)} />
                  </div>
                </div>
              )}
              <div className="field-row" style={{ flexWrap: 'wrap', gap: 8 }}>
                <div className="field">
                  <label htmlFor="compte-bancaire-ouvert">Ouvert le</label>
                  <input id="compte-bancaire-ouvert" type="date" value={saisie.ouvertLe} disabled={enCours || dateFigee !== null} onChange={(e) => champ('ouvertLe')(e.target.value)} />
                  {dateFigee !== null && <p className="muted">{dateFigee}</p>}
                </div>
                <div className="field">
                  <label htmlFor="compte-bancaire-clos">Clos le (facultatif)</label>
                  <input id="compte-bancaire-clos" type="date" value={saisie.closLe} disabled={enCours} onChange={(e) => champ('closLe')(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="compte-bancaire-fin">Fin de l’identifiant (facultative)</label>
                  <input id="compte-bancaire-fin" value={saisie.finDIdentifiant} maxLength={4} style={{ maxWidth: 90 }} disabled={enCours}
                    onChange={(e) => champ('finDIdentifiant')(e.target.value)} />
                </div>
              </div>
              {/* COMPTEPROPRE-Q1 (A), son drapeau levé le 27/12/2026 : ce que le choix du 512 et de son année emporte, avant « Créer le compte ». */}
              {AVIS_DU_512_PROPRE_A_LA_CREATION_PREVU && edition.mode === 'creation' && !principalAEcrire && (
                <p className="muted" data-testid="avis-du-512-propre">{typo(avisDu512PropreALaCreation(jugement?.ligne ?? null, plan.banque))}</p>
              )}
              {jugement?.refus != null && <p className="muted" role="status">{jugement.refus}</p>}
              {rienNeChange && <p className="muted" role="status">Rien n’est changé.</p>}
              {avertissement !== null && !rienNeChange && <p className="note-info" role="note">{avertissement}</p>}
              <div className="field-row" style={{ flexWrap: 'wrap', gap: 8 }}>
                <button type="button" className="btn btn-primary btn-sm" disabled={enCours || jugement === null || jugement.refus !== null || rienNeChange}
                  onClick={() => { void enregistrer() }}>
                  {enCours ? 'Enregistrement…' : edition.mode === 'creation' ? 'Créer le compte' : 'Enregistrer la correction'}
                </button>
                <button type="button" className="btn btn-secondary btn-sm" disabled={enCours} onClick={fermer}>Annuler</button>
              </div>
            </fieldset>
          )}
        </>
      )}
    </div>
  )
}
