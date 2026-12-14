import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { messageErreur } from '../../lib/messageErreur'
import { CONNEXION_COUPEE_EN_TETE, estUneCoupureDuReseau } from '../../lib/coupureDuReseau'
import { retenirLaVersionLue } from '../../lib/versionLue'
import { colonnesRetenues, versionRendue } from '../../lib/versionTenueParLaBase'
import { avisDuStatutSousLaCase } from '../../lib/droitsAcces'
import { lireLesAccesCaisseDuDossier, type LectureDesAccesCaisse } from '../../lib/accesCaisseDuDossierLecture'
import { numeroTvaFrancais, sirenDe, sirenValide } from '../../lib/factureCii'
import {
  EXONERATIONS,
  STATUTS_TVA,
  ecritureDuStatut,
  exonerationDe,
  manqueMentionTva,
  mentionTva,
  numeroTvaACocher,
  obligationsFacturationElectronique,
  resumeObligations,
  type EtatObligation,
} from '../../lib/statutTva'
import type { ArticleExoneration, PeriodiciteTva, StatutTva } from '../../lib/types'

// LE STATUT DE TVA DU DOSSIER, ET CE QU'IL LUI FAIT DEVOIR À LA FACTURATION ÉLECTRONIQUE (ligne 28.5, étape a).
//
// Le statut se règle ici, dans l'onglet TVA, et le badge « TVA » de l'en-tête y mène — comme le badge du modèle
// comptable mène à Écritures. Il se choisit en deux temps : le statut et, pour un dossier exonéré ou en partie
// exonéré, l'article ; puis « Enregistrer ». Des BOUTONS et non des boutons radio, et une liste qui n'écrit rien
// à son changement : sur un champ qui a le focus, les flèches du clavier changent la valeur, donc l'enregistreraient.
// Ce statut décide du montant de chaque pièce (hors taxes pour un redevable, TVA comprise sinon) : un changement
// glissé sous la main se verrait sur toutes les déclarations du dossier.
//
// UN DOSSIER EN FRANCHISE OU EXONÉRÉ dit ici s'il a un numéro de TVA intracommunautaire (décision du cabinet du
// 08/10/2026) : une facture électronique sans TVA le porte (règle G1.47 de la DGFiP), et l'application ne peut pas le
// savoir seule — un redevable en a toujours un, un franchisé ou un exonéré seulement si son service des impôts le lui a
// attribué. Le numéro se calcule de son SIREN, comme celui d'un redevable ; sans la case, ses factures restent
// imprimables et envoyables par e-mail, mais ne partent pas par une plateforme.
//
// LA CASE « CAISSE » RETIENT LE STATUT (C11-Q1, le 04/11/2026) : tant qu'un accès du dossier la porte, la base refuse que le
// statut quitte l'exonération et la franchise (`garder_statut_tva_de_la_caisse`). La carte lit les accès du dossier EN
// ENTIER, à chaque ouverture du formulaire, et le dit AVANT le clic, aux mots de la base — « Enregistrer » se grise alors. Des
// accès lus en partie, refusés ou pas encore revenus ne promettent rien : la carte le dit, « Enregistrer » reste offert, et
// la base juge après le clic, comme avant (lib/droitsAcces.ts, `avisDuStatutSousLaCase`).

export interface ModificationStatutTva {
  statut_tva: StatutTva | null
  article_exoneration: ArticleExoneration | null
  assujetti_tva: boolean
  numero_tva_attribue: boolean
  /** La version du dossier que la base a posée en l'écrivant (VERS-Q2) : la page la garde, le geste suivant part d'elle. */
  updated_at?: string
}

interface Props {
  dossierId: string
  statut: StatutTva | null
  article: ArticleExoneration | null
  numeroTvaAttribue: boolean
  // Le SIRET du dossier, dont se calcule le numéro de TVA que la case annonce.
  siret: string | null
  // Ce que la base a écrit — `assujetti_tva` compris, que son déclencheur déduit du statut.
  onStatutUpdated: (modification: ModificationStatutTva) => void
  /** La version du dossier lu (`updated_at`, VERS-Q1), que l'enregistrement retient (VERS-Q2). Sans valeur par défaut. */
  versionDuDossier: string
  /**
   * Relit la ligne du dossier, quand l'enregistrement n'a rien écrit (changée depuis, ou refusée) ou que sa réponse s'est perdue.
   * Rend une promesse que la page tient jusqu'au retour de la lecture : la carte retient « Enregistrer » jusque-là, sans quoi un
   * second envoi partirait de la version d'avant (relecture adverse du 13/12/2026).
   */
  onDossierARelire: () => void | Promise<void>
}

const LIBELLE_STATUT: Record<StatutTva, string> = Object.fromEntries(STATUTS_TVA.map((s) => [s.statut, s.libelle])) as Record<StatutTva, string>
const EXPLICATION_STATUT: Record<StatutTva, string> = Object.fromEntries(STATUTS_TVA.map((s) => [s.statut, s.explication])) as Record<StatutTva, string>

// Ce que la case annonce : le numéro calculé du SIREN, ou pourquoi il ne se calcule pas.
function numeroAnnonce(siret: string | null): string {
  const siren = sirenDe(siret)
  return sirenValide(siren)
    ? `Son numéro, calculé de son SIREN : ${numeroTvaFrancais(siren)}.`
    : 'Son SIRET, dans « Informations du dossier », ne donne pas un SIREN valide : le numéro ne se calcule pas.'
}

const SANS_NUMERO = 'Sans numéro de TVA intracommunautaire, ses factures sans TVA restent imprimables et envoyables par '
  + 'e-mail, mais ne partent pas par une plateforme agréée (règle G1.47 de la DGFiP).'

// LE STATUT PARTI SANS RÉPONSE (relecture adverse de l'onglet TVA, 12/12/2026). Une connexion coupée perd la réponse, pas forcément
// la mise à jour : la base a peut-être écrit le nouveau statut, que la page ne tient pas (elle montre encore l'ancien, et les
// montants des pièces — hors taxes ou TVA comprise — en dépendent). L'écran ne dit plus « n'a pas pu être enregistré » : il dit
// l'issue inconnue et fait relire le dossier, comme le régime de la CA3 (`changerRegime`). Un second envoi avant la relecture
// part de la version d'avant : la base le refuse si le premier a écrit, et la carte le dit.
const STATUT_SANS_REPONSE = `${CONNEXION_COUPEE_EN_TETE} avant la réponse : le statut de TVA est peut-être enregistré. `
  + 'Le dossier est relu : vérifiez le statut qu’il porte avant de recommencer.'

export default function StatutTvaCard({
  dossierId, statut, article, numeroTvaAttribue, siret, onStatutUpdated, versionDuDossier, onDossierARelire,
}: Props) {
  // Un statut à préciser s'affiche d'office en édition — c'est la question à laquelle cette carte existe pour
  // répondre —, et c'est le rendu qui le décide, pas cet état : il ne dit que « Changer le statut » a été cliqué.
  const [edition, setEdition] = useState(false)
  const [choix, setChoix] = useState<StatutTva | null>(statut)
  const [articleChoisi, setArticleChoisi] = useState<ArticleExoneration | null>(article)
  const [numeroChoisi, setNumeroChoisi] = useState(numeroTvaAttribue)
  const [enCours, setEnCours] = useState(false)
  // Vrai le temps que la page relit le dossier après une coupure : le verrou et les champs restent pris, le bouton le dit.
  const [relecture, setRelecture] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  // Verrou d'exécution : un `useRef`, posé AVANT le `try` et relâché dans le `finally` (voir CLAUDE.md).
  const ecriture = useRef(false)

  // Les accès du dossier, lus à chaque ouverture du formulaire d'un dossier exonéré ou en franchise — le seul que la garde
  // retient ; un accès a pu être décoché dans l'onglet Accès entre-temps —, et gardés AVEC le dossier lu : une réponse pour
  // un autre dossier, ou arrivée après coup, ne juge pas celui-ci.
  // Chaque ouverture porte son numéro : une lecture faite pour une ouverture d'avant ne se montre pas.
  const aGarder = edition && (statut === 'exonere' || statut === 'franchise')
  const [ouverture, setOuverture] = useState(0)
  const [accesLus, setAccesLus] = useState<{ ouverture: number; lecture: LectureDesAccesCaisse } | null>(null)
  useEffect(() => {
    if (!aGarder) return
    let annule = false
    lireLesAccesCaisseDuDossier(dossierId).then((lecture) => { if (!annule) setAccesLus({ ouverture, lecture }) })
    return () => { annule = true }
  }, [dossierId, aGarder, ouverture])
  const acces = accesLus !== null && accesLus.ouverture === ouverture && accesLus.lecture.dossierId === dossierId
    ? accesLus.lecture : null

  // Ce que « Enregistrer » écrirait. L'article ne vaut que pour un dossier exonéré ou redevable : la franchise n'en
  // a pas, et c'est `ecritureDuStatut` qui le retire — la même écriture partout, pour l'aperçu comme pour la base. De
  // même la case du numéro de TVA, qui ne vaut qu'en franchise ou exonéré.
  const prevu = choix == null ? null : ecritureDuStatut(choix, articleChoisi, numeroChoisi)
  const modifie = prevu != null && (prevu.statut_tva !== statut || prevu.article_exoneration !== article
    || prevu.numero_tva_attribue !== numeroTvaAttribue)
  // Ce que le changement fait aux montants du dossier, dit avant le clic.
  const devientRedevable = choix === 'redevable' && statut !== 'redevable'
  const cesseDEtreRedevable = choix != null && choix !== 'redevable' && statut === 'redevable'
  // Ce que la case « Caisse » d'un accès retient, dit avant le clic : le refus de la base, ou ce qu'on ne sait pas promettre.
  const avisCaisse = prevu == null ? null : avisDuStatutSousLaCase(statut, prevu.statut_tva, acces)
  const refuseParLaCaisse = avisCaisse?.etat === 'refuse'

  // Le choix repart de ce que la carte REÇOIT : initialisé au montage seulement, il gardait le statut d'avant une relecture du
  // dossier, et « Enregistrer », déjà offert, l'aurait rétabli sans que rien soit choisi (relecture adverse du 12/12/2026).
  function repartirDuStatutRecu() {
    setChoix(statut)
    setArticleChoisi(article)
    setNumeroChoisi(numeroTvaAttribue)
    setErreur(null)
  }

  function annuler() {
    repartirDuStatutRecu()
    setEdition(false)
  }

  async function enregistrer() {
    if (prevu == null || !modifie || refuseParLaCaisse) return
    if (ecriture.current) return
    ecriture.current = true
    setEnCours(true)
    setErreur(null)
    try {
      // VERS-Q2 (30/11/2026) : la version du dossier lu se retient — un statut changé depuis, d'un autre onglet, n'est plus
      // écrasé sans un mot — et la ligne rendue porte la nouvelle, que la page garde. Aucune ligne rendue : changée depuis, ou
      // refusée ; le dossier se relit.
      const { data, error } = await retenirLaVersionLue(
        supabase.from('dossiers').update(prevu).eq('id', dossierId), { updated_at: versionDuDossier }, colonnesRetenues('dossiers', []),
      ).select('statut_tva, article_exoneration, assujetti_tva, numero_tva_attribue, updated_at').maybeSingle()
      if (error) {
        if (estUneCoupureDuReseau(error)) {
          setErreur(STATUT_SANS_REPONSE)
          await relireAvantDeRelacher()
          return
        }
        setErreur(messageErreur(error, 'Le statut de TVA n’a pas pu être enregistré.'))
        return
      }
      if (!data) {
        setErreur('Le statut de TVA n’a pas été enregistré : le dossier a changé depuis sa lecture, ou la base ne l’a pas laissé écrire. Il est relu : recommencez.')
        onDossierARelire()
        return
      }
      // La ligne rendue, sa version comprise : la page la prend telle quelle.
      onStatutUpdated(data as ModificationStatutTva)
      // Écrit, mais sans sa version rendue : le dossier se relit, plutôt que de garder une version que la base a remplacée.
      if (versionRendue(data) === null) onDossierARelire()
      setEdition(false)
    } catch (err) {
      if (estUneCoupureDuReseau(err)) {
        setErreur(STATUT_SANS_REPONSE)
        await relireAvantDeRelacher()
      } else setErreur(messageErreur(err, 'Le statut de TVA n’a pas pu être enregistré.'))
    } finally {
      ecriture.current = false
      setEnCours(false)
      setRelecture(false)
    }
  }

  // Le dossier relu AVANT que le verrou se relâche : la base a peut-être écrit, et « Enregistrer » partirait de la version d'avant.
  async function relireAvantDeRelacher() {
    setRelecture(true)
    try {
      await onDossierARelire()
    } catch (e) {
      // Une relecture qui lève ne tranche rien : la phrase de la coupure reste, et le verrou se relâche.
      console.error(e)
    }
  }

  const exoneration = exonerationDe(article)
  const mentionEnregistree = mentionTva(statut, article)

  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <h3 style={{ marginTop: 0 }}>Statut de TVA</h3>
      {!edition && statut != null ? (
        <>
          <p style={{ margin: 0 }}>
            <strong>{LIBELLE_STATUT[statut]}</strong>
            {exoneration && <> — {statut === 'redevable' ? 'en partie exonéré : ' : ''}{exoneration.objet.toLowerCase()} ({exoneration.reference})</>}
          </p>
          <p className="muted" style={{ margin: '4px 0 0' }}>{EXPLICATION_STATUT[statut]}</p>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            {mentionEnregistree
              ? <>Mention proposée sur ses factures : « {mentionEnregistree} »</>
              : statut === 'redevable'
                ? 'Ses factures portent la TVA : aucune mention d’exonération n’y est proposée.'
                : manqueMentionTva(statut, article)}
          </p>
          {numeroTvaACocher(statut) && (
            <p className="muted" style={{ margin: '4px 0 0' }}>
              {numeroTvaAttribue ? <>Le dossier a un numéro de TVA intracommunautaire. {numeroAnnonce(siret)}</> : SANS_NUMERO}
            </p>
          )}
          <button type="button" className="btn btn-outline btn-sm" style={{ marginTop: 10 }}
            onClick={() => { repartirDuStatutRecu(); setOuverture((n) => n + 1); setEdition(true) }}>
            Changer le statut
          </button>
        </>
      ) : (
        <>
          {statut == null && (
            <p className="alerte-tva" style={{ margin: '0 0 10px' }}>
              Le statut de TVA de ce dossier est à préciser. Il décide de la mention de ses factures, du motif transmis à
              une plateforme, et de ce qu’il doit à la facturation électronique.
            </p>
          )}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
            {STATUTS_TVA.map((s) => (
              <button
                key={s.statut}
                type="button"
                className={`btn btn-sm ${choix === s.statut ? 'btn-primary' : 'btn-outline'}`}
                aria-pressed={choix === s.statut}
                disabled={enCours}
                onClick={() => setChoix(s.statut)}
              >
                {s.libelle}
              </button>
            ))}
          </div>
          {choix != null && <p className="muted" style={{ margin: 0 }}>{EXPLICATION_STATUT[choix]}</p>}
          {(choix === 'exonere' || choix === 'redevable') && (
            <div className="field" style={{ marginTop: 12, marginBottom: 0 }}>
              <label htmlFor="statut-tva-article">
                {choix === 'exonere' ? 'Article de l’exonération' : 'Une partie de son activité est-elle exonérée ?'}
              </label>
              <select
                id="statut-tva-article"
                value={articleChoisi ?? ''}
                disabled={enCours}
                onChange={(e) => setArticleChoisi(e.target.value === '' ? null : e.target.value as ArticleExoneration)}
              >
                <option value="">
                  {choix === 'exonere' ? 'Non précisé — la mention se saisira sur chaque facture' : 'Non — toute son activité est taxable'}
                </option>
                {EXONERATIONS.map((e) => (
                  <option key={e.code} value={e.code}>{e.objet} ({e.reference})</option>
                ))}
              </select>
            </div>
          )}
          {numeroTvaACocher(choix) && (
            <div className="field" style={{ marginTop: 12, marginBottom: 0 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 400 }}>
                <input
                  id="statut-tva-numero"
                  type="checkbox"
                  checked={numeroChoisi}
                  disabled={enCours}
                  onChange={(e) => setNumeroChoisi(e.target.checked)}
                />
                Le dossier a un numéro de TVA intracommunautaire, attribué par son service des impôts
              </label>
              <p className="muted" style={{ margin: '4px 0 0' }}>{numeroChoisi ? numeroAnnonce(siret) : SANS_NUMERO}</p>
            </div>
          )}
          {prevu != null && (
            <p className="muted" style={{ margin: '10px 0 0' }}>
              {mentionTva(prevu.statut_tva, prevu.article_exoneration)
                ? <>Mention proposée sur ses factures : « {mentionTva(prevu.statut_tva, prevu.article_exoneration)} »</>
                : prevu.statut_tva === 'redevable'
                  ? 'Ses factures portent la TVA : aucune mention d’exonération n’y est proposée.'
                  : manqueMentionTva(prevu.statut_tva, prevu.article_exoneration)}
            </p>
          )}
          {devientRedevable && (
            <p className="alerte-tva" style={{ margin: '10px 0 0' }}>
              Redevable, le dossier récupère la TVA qu’il paie : ses pièces seront retenues hors taxes, la TVA se ventilera
              dans ses écritures, et cet onglet préparera ses déclarations.
            </p>
          )}
          {cesseDEtreRedevable && (
            <p className="alerte-tva" style={{ margin: '10px 0 0' }}>
              Le dossier ne récupérera plus la TVA qu’il paie : ses pièces seront retenues TVA comprise, et cet onglet ne
              préparera plus de déclaration.
              {/* TVA-CONFIRM-Q1 (A), 14/12/2026 : le seul effet que l'avis taisait. Rien ne s'efface en base : l'onglet ne montre plus
                  l'historique tant que le dossier n'est pas redevable. */}
              {' '}L’historique des déclarations déjà enregistrées ne s’affichera plus dans cet onglet : elles restent dans le
              dossier, et reparaissent si le dossier redevient redevable.
            </p>
          )}
          {avisCaisse && (
            <p className={avisCaisse.etat === 'refuse' ? 'error-text' : 'alerte-tva'} role={avisCaisse.etat === 'refuse' ? 'alert' : undefined}
              style={{ margin: '10px 0 0' }}>
              {avisCaisse.message}
            </p>
          )}
          {erreur && <p className="error-text">{erreur}</p>}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 12 }}>
            <button type="button" className="btn btn-primary btn-sm" disabled={!modifie || enCours || refuseParLaCaisse} onClick={enregistrer}>
              {relecture ? 'Relecture du dossier…' : enCours ? 'Enregistrement…' : 'Enregistrer'}
            </button>
            {statut != null && (
              <button type="button" className="btn btn-outline btn-sm" disabled={enCours} onClick={annuler}>Annuler</button>
            )}
          </div>
        </>
      )}
    </div>
  )
}

// « Le cas échéant » : due s'il a de telles opérations — un dossier exonéré pour ses opérations taxables, que son statut ne
// dit pas. Neutre, comme « Non due » : rien n'y est en défaut, et l'application ne sait pas s'il en a.
const CLASSE_ETAT: Record<EtatObligation, string> = {
  due: 'badge-ok',
  en_partie: 'badge-ok',
  le_cas_echeant: 'badge-neutral',
  non_due: 'badge-neutral',
  a_preciser: 'badge-warning',
}
const LIBELLE_ETAT: Record<EtatObligation, string> = {
  due: 'Due',
  en_partie: 'Due en partie',
  le_cas_echeant: 'Le cas échéant',
  non_due: 'Non due',
  a_preciser: 'À préciser',
}

// Ce que le statut ENREGISTRÉ fait devoir au dossier — jamais celui qu'on est en train de choisir.
export function FacturationElectroniqueCard({ statut, article, periodicite, surDebits }: {
  statut: StatutTva | null
  article: ArticleExoneration | null
  periodicite: PeriodiciteTva
  surDebits: boolean
}) {
  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <h3 style={{ marginTop: 0 }}>Facturation électronique</h3>
      <p className="muted" style={{ marginTop: -8 }}>{resumeObligations(statut, article)}</p>
      <ul className="obligations-fe">
        {obligationsFacturationElectronique(statut, article, periodicite, surDebits).map((o) => (
          <li key={o.cle}>
            <span className={`badge ${CLASSE_ETAT[o.etat]}`}>{LIBELLE_ETAT[o.etat]}</span>
            <div>
              <strong>{o.libelle}</strong>
              <p className="muted" style={{ margin: '2px 0 0' }}>{o.detail}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
