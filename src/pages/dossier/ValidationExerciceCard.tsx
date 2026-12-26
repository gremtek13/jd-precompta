import type { PlanComptable } from '../../lib/planComptable'
import { typo } from '../../lib/typographie'
import { useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { formatDate, formatMoney } from '../../lib/format'
import { messageErreur } from '../../lib/messageErreur'
import { libelleDeLOnglet, type DossierTab } from '../../lib/ongletsDossier'
import { LIBELLES_JOURNAUX } from '../../lib/fec'
import { phraseDuFecSansChampsBnc, type EtatDeValidation } from '../../lib/prealablesValidation'
import type { DemandeDeValidation } from '../../lib/validationExercice'
import type { ReportDesSoldes } from '../../lib/reportDesSoldes'
import { accorder, accorderLeGroupe, formeDuGroupe } from '../../lib/pluriel'
import type { ExerciceValide, JournalCode } from '../../lib/types'

// VALIDER UN EXERCICE (ligne 26.6 de la feuille de route, étape d). La base porte la procédure — refus,
// intangibilité, sources figées, empreinte chaînée — ; cette carte dit avant le clic ce qui l'empêcherait
// (lib/prealablesValidation.ts), envoie à `valider_exercice` la numérotation même du FEC et la 2035 telle
// qu'elle est (lib/validationExercice.ts), puis montre l'exercice validé et vérifie son empreinte.
//
// Une validation NE SE DÉFAIT PAS : la confirmation nomme ce qu'on perd, le geste est réservé au chef du
// cabinet (décision du 04/10/2026, la base le refuse aux autres), et son verrou est un `useRef` posé avant le
// `try` et relâché dans le `finally`, APRÈS la relecture de l'écran — relâché avant, la carte proposerait
// encore de valider un exercice qui vient de l'être. Une validation acceptée se dit par l'exercice relu validé :
// la relecture de Clôture remplace la carte le temps de relire, un message posé avant ne s'afficherait jamais.
//
// LA VALIDATION ÉCRIT AUSSI L'OUVERTURE DE L'EXERCICE SUIVANT (ligne 34, décision du cabinet du 06/10/2026) : ses soldes
// reportés, dans le même clic (lib/reportDesSoldes.ts). La carte les montre avant — c'est ce qui se figera —, la
// confirmation les nomme, et un exercice validé dit l'ouverture qu'il a écrite.

export default function ValidationExerciceCard({
  dossierId, annee, valide, etat, demande, reportesEcrits, plan, estChef, onValide, onRefus, onNavigate, onChoisirExercice,
}: {
  dossierId: string
  annee: number
  // Le plan du dossier (ligne 43, conception § 2.5) : l'aperçu et la confirmation nomment les comptes où le report verse le
  // résultat — ceux du PLAN, que `soldes_a_reporter` lit au même plan. Obligatoire, sans valeur par défaut.
  plan: PlanComptable
  // L'exercice tel que la base le garde, quand il est validé.
  valide: ExerciceValide | null
  // Les préalables, quand il ne l'est pas — nuls pendant le chargement.
  etat: EtatDeValidation | null
  // Ce que `valider_exercice` recevra : nul tant qu'un préalable bloque.
  demande: DemandeDeValidation | null
  // Quand l'exercice est validé : le nombre de soldes reportés que sa validation a écrits au 1er janvier suivant, lus en
  // base — nul quand on n'a pas pu les lire en entier, et la carte se tait plutôt que de dire un compte faux.
  reportesEcrits: number | null
  estChef: boolean
  // Relit l'écran après la validation.
  onValide: () => Promise<void>
  // Relit l'écran après un REFUS de la base, puis garde le message que la carte vient de dire : un refus prouve que les
  // préalables affichés sont périmés, et la relecture de Clôture remplace la carte le temps de lire, son état avec elle.
  onRefus: (message: string) => Promise<void>
  onNavigate?: (tab: DossierTab) => void
  // Mène à l'exercice qu'un préalable d'ordre réclame d'abord (`PrealableDeValidation.exercice`).
  onChoisirExercice?: (annee: number | 'toutes') => void
}) {
  const validationEnCours = useRef(false)
  const verificationEnCours = useRef(false)
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [verification, setVerification] = useState<'intacte' | 'alteree' | null>(null)

  async function valider() {
    if (validationEnCours.current || !demande || !etat?.validable || !estChef) return
    validationEnCours.current = true
    setErreur(null)
    try {
      if (!window.confirm(confirmation(annee, demande, etat.report, etat.fecSansChampsBnc, plan))) return
      setEnCours(true)
      const { error } = await supabase.rpc('valider_exercice', {
        p_dossier_id: dossierId,
        p_annee: annee,
        p_lignes: demande.p_lignes,
        p_a_nouveaux: demande.p_a_nouveaux,
        p_declaration: demande.p_declaration,
      })
      if (error) {
        const message = messageErreur(error, `L'exercice ${annee} n'a pas pu être validé.`)
        setErreur(message)
        try {
          await onRefus(message)
        } catch {
          setErreur(`${message} ${messageErreur(undefined, "L'écran n'a pas pu se relire : rechargez la page.")}`)
        }
        return
      }
      try {
        await onValide()
      } catch {
        // La base a validé : seule la relecture a échoué, et la phrase ne doit jamais laisser croire le contraire.
        setErreur(messageErreur(undefined, "L'exercice est validé, mais l'écran n'a pas pu se relire : rechargez la page."))
      }
    } finally {
      validationEnCours.current = false
      setEnCours(false)
    }
  }

  async function verifier() {
    if (verificationEnCours.current) return
    verificationEnCours.current = true
    setErreur(null)
    setVerification(null)
    try {
      const { data, error } = await supabase.rpc('verifier_exercice_valide', { p_dossier_id: dossierId, p_annee: annee })
      if (error) {
        setErreur(messageErreur(error, "L'empreinte n'a pas pu être vérifiée."))
        return
      }
      setVerification(data === true ? 'intacte' : 'alteree')
    } finally {
      verificationEnCours.current = false
    }
  }

  if (valide) {
    return (
      <div className="card validation-exercice" style={{ marginBottom: 20 }}>
        <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          Exercice {annee} validé <span className="badge badge-ok">validé</span>
        </h3>
        <p style={{ marginTop: 0 }}>
          Validé le {formatDate(valide.valide_le)} — {accorder(valide.nb_ecritures, 'écriture')}, {accorder(valide.nb_lignes, 'ligne')},
          {' '}{formatMoney(valide.total_debit)} au débit comme au crédit.
        </p>
        <p className="muted">
          Ses écritures ne se modifient plus, et ce qui les a produites est figé avec elles : {CE_QUI_SE_FIGE}. Une erreur trouvée désormais se
          corrige sur l'exercice suivant. Le FEC de l'exercice se relit depuis ses écritures validées, dans
          l'onglet Écritures, avec son paquet d'archive — le FEC, la 2035 validée, les originaux des pièces relus à
          leur empreinte, la documentation des traitements et un manifeste —, à télécharger et à garder hors de
          l'application.
        </p>
        {reportesEcrits !== null && (
          <p className="muted">
            {reportesEcrits === 0
              ? `Tous ses comptes de bilan étaient soldés au 31/12/${annee} : l’exercice ${annee + 1} s’ouvre sans soldes reportés.`
              : `Sa validation a écrit l’ouverture de l’exercice ${annee + 1} : ${reportesEcrits} solde${reportesEcrits > 1 ? 's' : ''} `
                + `reporté${reportesEcrits > 1 ? 's' : ''} au 01/01/${annee + 1}, qui ${reportesEcrits > 1 ? 'ouvrent' : 'ouvre'} son FEC `
                + '(journal AN) et sa balance.'}
          </p>
        )}
        <p className="muted" style={{ marginBottom: 8 }}>
          Empreinte <span style={{ fontFamily: 'monospace' }}>{valide.empreinte.slice(0, 16)}…</span>
          {valide.empreinte_precedente ? ` — chaînée à celle de l'exercice ${annee - 1}.` : ' — premier exercice validé du dossier.'}
        </p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn btn-outline btn-sm" onClick={verifier}>Vérifier l’empreinte</button>
          {onNavigate && <button className="btn btn-outline btn-sm" onClick={() => onNavigate('ecritures')}>Écritures</button>}
        </div>
        {verification === 'intacte' && (
          <p className="muted" style={{ marginBottom: 0 }}>
            Empreinte vérifiée : les écritures de l'exercice sont celles qui ont été validées.
          </p>
        )}
        {verification === 'alteree' && (
          <p className="error-text" style={{ marginBottom: 0 }}>
            L'empreinte ne correspond plus : une écriture validée de cet exercice a été modifiée hors de
            l'application. À signaler sans attendre — la validation ne garantit plus ce que dit le FEC.
          </p>
        )}
        {erreur && <p className="error-text">{erreur}</p>}
      </div>
    )
  }

  if (!etat) return null
  const bloquants = etat.prealables.filter((p) => p.bloquant)
  const avertissements = etat.prealables.filter((p) => !p.bloquant)
  return (
    <div className="card validation-exercice" style={{ marginBottom: 20 }}>
      <h3 style={{ marginTop: 0 }}>Valider l’exercice {annee}</h3>
      <p className="muted" style={{ marginTop: -8 }}>
        {typo('La validation rend les écritures de l’exercice définitives : elles ne se modifient plus, et ce qui les a '
          + 'produites est figé avec elles. Elle ne se défait pas — une erreur trouvée ensuite se corrige sur l’exercice '
          + 'suivant. Elle ne clôture pas l’exercice : « Clôturer » reste un geste à part.')}
      </p>
      {bloquants.length > 0 ? (
        <>
          <p style={{ marginBottom: 4 }}><strong>Avant de valider</strong></p>
          <ListePrealables ici="cloture" prealables={bloquants} onNavigate={onNavigate} onChoisirExercice={onChoisirExercice} />
        </>
      ) : (
        <p>Rien n'empêche de valider cet exercice.</p>
      )}
      {avertissements.length > 0 && (
        <>
          <p style={{ marginBottom: 4 }}><strong>À lire avant de valider</strong></p>
          <ListePrealables ici="cloture" prealables={avertissements} onNavigate={onNavigate} onChoisirExercice={onChoisirExercice} />
        </>
      )}
      {etat.validable && demande && (
        <p className="muted">{resume(demande)}</p>
      )}
      {/* MVPD7-Q3 : ce que l'exercice fige sans les quatre champs d'un BNC, dit avant le clic — et redit dans la confirmation. */}
      {etat.validable && demande && etat.fecSansChampsBnc && (
        <p className="muted">{phraseDuFecSansChampsBnc(annee)}</p>
      )}
      {etat.validable && demande && etat.report && <ApercuDuReport annee={annee} report={etat.report} plan={plan} />}
      {estChef ? (
        <button
          className="btn btn-primary"
          disabled={!etat.validable || !demande || enCours}
          onClick={valider}
          title={etat.validable ? undefined : 'Un préalable empêche encore de valider cet exercice.'}
        >
          {enCours ? 'Validation…' : `Valider l’exercice ${annee}`}
        </button>
      ) : (
        <p className="muted" style={{ marginBottom: 0 }}>Seul le chef du cabinet valide un exercice.</p>
      )}
      {erreur && <p className="error-text">{erreur}</p>}
    </div>
  )
}

// CE QUE LA VALIDATION ÉCRIRA AUSSI : l'ouverture de l'exercice suivant, telle que la base la calculera — le module en est
// le jumeau, confronté à la fonction de la base (lib/reportDesSoldes.ts). Le détail se déplie : une ligne par compte de
// bilan qui porte un solde.
function ApercuDuReport({ annee, report, plan }: { annee: number; report: ReportDesSoldes; plan: PlanComptable }) {
  const n = report.soldes.length
  return (
    <div className="apercu-report" style={{ marginBottom: 12 }}>
      <p style={{ marginBottom: 4 }}><strong>L’ouverture de l’exercice {annee + 1}</strong></p>
      <p className="muted" style={{ marginTop: 0 }}>
        {n === 0
          ? `Tous les comptes de bilan sont soldés au 31/12/${annee} : l’exercice ${annee + 1} s’ouvrira sans soldes reportés.`
          : `La validation l’écrit dans le même geste : ${n} solde${n > 1 ? 's' : ''} reporté${n > 1 ? 's' : ''} au 01/01/${annee + 1}, `
            + `${formatMoney(report.totalDebit)} au débit comme au crédit. ${phraseDuResultat(annee, report, plan)}`}
      </p>
      {n > 0 && (
        <details>
          <summary>Voir les soldes reportés</summary>
          <div className="table-scroll tableau-adaptable">
            <table className="table-empilable">
              <thead>
                <tr>
                  <th>Compte</th>
                  <th>Libellé</th>
                  <th style={{ textAlign: 'right' }}>Débit</th>
                  <th style={{ textAlign: 'right' }}>Crédit</th>
                </tr>
              </thead>
              <tbody>
                {report.soldes.map((s) => (
                  <tr key={s.compte}>
                    <td data-libelle="Compte" style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}>{s.compte}</td>
                    <td data-libelle="Libellé">{s.libelle}</td>
                    <td data-libelle="Débit" style={nombre}>{s.sens === 'debit' ? formatMoney(s.montant) : '—'}</td>
                    <td data-libelle="Crédit" style={nombre}>{s.sens === 'credit' ? formatMoney(s.montant) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  )
}

const nombre = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const

// Où va le résultat, et ce que devient le compte de l'exploitant — décision du cabinet : une entreprise individuelle
// verse son compte de l'exploitant et son résultat au capital individuel (PCG, art. 1211-10, version du 1er janvier
// 2026 — l'ancien art. 941-10, renuméroté), une société garde son résultat en attente d'affectation, que le cabinet
// décide.
function phraseDuResultat(annee: number, report: ReportDesSoldes, plan: PlanComptable): string {
  const r = report.resultat
  const leResultat = r > 0 ? `le bénéfice de l’exercice (${formatMoney(r)})` : `la perte de l’exercice (${formatMoney(-r)})`
  if (report.individuel) {
    return `Entreprise individuelle : le compte de l’exploitant (108)${r !== 0 ? ` et ${leResultat} passent` : ' passe'} au capital `
      + `individuel (${plan.capital_individuel}), comme le prévoit le plan comptable (art. 1211-10) : l’exercice ${annee + 1} repart d’un compte de `
      + 'l’exploitant vide.'
  }
  if (r === 0) return ''
  return `${r > 0 ? 'Le bénéfice' : 'La perte'} de l’exercice (${formatMoney(Math.abs(r))}) est ${r > 0 ? `reporté en ${plan.resultat_benefice}` : `reportée en ${plan.resultat_perte}`}, `
    + 'en attente d’affectation : l’affecter reste un geste du cabinet.'
}

// La liste des préalables, écrite une fois : la carte de Clôture et la section de l'onglet Révision (RevisionTab) la montrent
// pareille. `ici` : l'onglet où elle s'affiche — un préalable qui s'y règle ne mène nulle part ailleurs.
export function ListePrealables({ ici, prealables, onNavigate, onChoisirExercice }: {
  ici: DossierTab
  prealables: EtatDeValidation['prealables']
  onNavigate?: (tab: DossierTab) => void
  onChoisirExercice?: (annee: number | 'toutes') => void
}) {
  return (
    <ul style={{ marginTop: 0, paddingLeft: 20 }}>
      {prealables.map((p) => (
        <li key={p.id} style={{ marginBottom: 6 }}>
          {p.nb !== null && <strong>{p.nb} </strong>}
          {typo(p.message)}
          {p.detail && <span className="muted"> {typo(p.detail)}</span>}
          {p.exercice !== undefined && onChoisirExercice && (
            <>
              {' '}
              <button className="btn btn-outline btn-sm" onClick={() => onChoisirExercice(p.exercice!)}>Exercice {p.exercice}</button>
            </>
          )}
          {p.cible !== ici && onNavigate && (
            <>
              {' '}
              {/* Banque et Justificatifs filtrent sur l'exercice de l'en-tête : un préalable qui compte ailleurs y règle d'abord
                  l'en-tête, sinon l'onglet ne montrerait pas ce qu'il compte (`exerciceDeLaCible`). */}
              <button className="btn btn-outline btn-sm" onClick={() => {
                if (p.exerciceDeLaCible !== undefined) onChoisirExercice?.(p.exerciceDeLaCible)
                onNavigate(p.cible)
              }}>{libelleDeLOnglet(p.cible)}</button>
            </>
          )}
        </li>
      ))}
    </ul>
  )
}

// Une écriture du FEC est un couple journal-numéro : ses lignes le partagent.
function nombreDEcritures(demande: DemandeDeValidation): number {
  return new Set(demande.p_lignes.map((l) => `${l.journal}|${l.numero}`)).size
}

function resume(demande: DemandeDeValidation): string {
  const parJournal = new Map<JournalCode, Set<number>>()
  for (const l of demande.p_lignes) parJournal.set(l.journal, (parJournal.get(l.journal) ?? new Set()).add(l.numero))
  const journaux = [...parJournal].sort(([a], [b]) => a.localeCompare(b))
    .map(([j, numeros]) => `${LIBELLES_JOURNAUX[j].toLowerCase()} : ${numeros.size}`)
  const ecritures = nombreDEcritures(demande)
  return ecritures === 0
    ? "Aucune écriture dans cet exercice : la validation le fige tel qu'il est."
    : `${accorder(ecritures, 'écriture')} et ${accorder(demande.p_lignes.length, 'ligne')} seront validées${journaux.length > 0 ? ` (${journaux.join(', ')})` : ''}`
      + `${demande.p_a_nouveaux.length > 0 ? `, avec ${accorder(demande.p_a_nouveaux.length, 'à-nouveau', 'à-nouveaux')}` : ''}.`
}

// CE QUE LA VALIDATION FIGE, dit une fois pour la confirmation et la carte de l'exercice validé : tout ce dont une garde de
// sa table refuse l'écriture dans un exercice validé (`exercice_fige`, `frontiere_validation`), pas seulement les écritures.
// La liste d'hier s'arrêtait au cadre 7 et aux cotisations ; les opérations de la caisse, les déclarations de TVA, les
// encaissements, les écritures libres, les sorties, les véhicules au réel, les saisies de la 2035 et de la 2035-E, les
// déductions du médecin et les paramètres des cotisations se figeaient sans que rien ne le dise (relecture du 12/12/2026).
const CE_QUI_SE_FIGE = "les pièces qu'elles comptabilisent, les mouvements bancaires, les parts ventilées ou réglées en groupe, "
  + "les opérations de la caisse, les encaissements des factures, les biens et les sorties du registre, les lignes du cadre 7, "
  + "les véhicules aux frais réels, les échéances et les paramètres des cotisations, les déclarations de TVA, les écritures "
  + "libres, les saisies de la 2035 et de la 2035-E et les déductions du médecin de l'exercice, et les à-nouveaux"

// LA CONFIRMATION NOMME CE QU'ON PERD, comme toutes celles du projet — « Êtes-vous sûr ? » se ferme d'un clic
// aussi distrait que le premier, et celle-ci précède le geste le plus définitif de l'application.
// Et, pour un BNC en trésorerie tant que le drapeau des quatre champs est baissé, ce que le FEC de l'exercice n'aura jamais
// (MVPD7-Q3) : la confirmation est le dernier moment où le dire.
function confirmation(
  annee: number, demande: DemandeDeValidation, report: ReportDesSoldes | null, fecSansChampsBnc: boolean, plan: PlanComptable,
): string {
  const ecritures = nombreDEcritures(demande)
  const points = [
    // Un exercice sans écriture se valide aussi (tous ses mouvements ignorés) : rien ne devient intangible, et rien ne les a produites.
    ...(ecritures === 0
      ? [
        `L'exercice ne porte aucune écriture : la validation le fige tel qu'il est, et aucune écriture ne pourra plus être passée jusqu'au 31/12/${annee}.`,
        `Ce qu'il porte est figé avec lui : ${CE_QUI_SE_FIGE.replace("les pièces qu'elles comptabilisent", 'les pièces')}.`,
      ]
      : [
        `${ecritures === 1 ? 'Son écriture' : `Ses ${accorder(ecritures, 'écriture')}`} (${accorder(demande.p_lignes.length, 'ligne')}) ${formeDuGroupe(ecritures, 'devien[t|nent] intangible[s] : [elle ne se modifie ni ne se supprime|elles ne se modifient ni ne se suppriment] plus')}, et aucune écriture ne pourra plus être passée jusqu'au 31/12/${annee}.`,
        `Ce qui les a produites est figé avec elles : ${CE_QUI_SE_FIGE}.`,
      ]),
    ...(demande.p_declaration
      ? [`La 2035 de ${annee} est gardée telle qu'elle est aujourd'hui (résultat de ${formatMoney(demande.p_declaration.resultat)}) : elle ne se recalculera plus.`]
      : []),
    ...(report
      ? [report.soldes.length === 0
        ? `Tous les comptes de bilan étant soldés, l'exercice ${annee + 1} s'ouvrira sans soldes reportés.`
        : `L'ouverture de l'exercice ${annee + 1} s'écrit dans le même geste, et ne se modifiera pas : ${accorderLeGroupe(report.soldes.length, 'solde[s] reporté[s]')} au 01/01/${annee + 1}`
          + (report.individuel
            ? `, le compte de l'exploitant et le résultat passant au capital individuel (${plan.capital_individuel}).`
            : report.resultat !== 0 ? `, le résultat en attente d'affectation en ${report.resultat > 0 ? plan.resultat_benefice : plan.resultat_perte}.` : '.')]
      : []),
    ...(fecSansChampsBnc ? [phraseDuFecSansChampsBnc(annee)] : []),
  ]
  return [
    `Valider l'exercice ${annee} ? La validation est DÉFINITIVE : elle ne se défait pas.`,
    ...points.flatMap((p, i) => ['', `${i + 1}. ${p}`]),
    '',
    "Une erreur découverte ensuite se corrigera sur l'exercice suivant, jamais dans celui-ci.",
  ].join('\n')
}
