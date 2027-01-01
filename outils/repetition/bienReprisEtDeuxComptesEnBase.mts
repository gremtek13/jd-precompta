// LE BIEN REPRIS ET LES DEUX COMPTES AU 512 PARTAGÉ, ÉPROUVÉS EN BASE (25/12/2026, `--bien-repris-et-deux-comptes`) — les deux parcours
// du premier dossier réel que le rejeu du jour J laissait « non éprouvés » (docs/jour-j-premier-dossier-reel.md, § 4.1). Deux années
// FICTIVES, 2025 puis 2026, écrites dans une RÉPLIQUE sous la session d'un chef de cabinet jetable, chaque geste par la fonction de
// l'application (le module de src/lib/ que l'écran appelle, puis la même fonction SQL ou la même requête, par le PostgREST de poche),
// ce que l'écran juge avant le clic confronté à ce que la base répond :
//
//   (A) LE BIEN REPRIS d'un praticien dont la première année tenue est 2025 : une balance reprise au 01/01/2025 (lue, contrôlée et
//       préparée comme la carte de la balance) qui porte un échographe et son amortissement (215400, 281540) et un mobilier amorti en
//       entier (218400, 281840) ; « Ajouter un bien repris » avec le cumul de l'ancien tableau ; la reprise confrontée au registre
//       (IMMO-Q1), d'abord juste, puis sous un cumul faux (l'attention dite), puis remise ; les relevés importés (CSV) ; les dotations
//       de 2025 écrites ; CH de la 2035 recalculé à la main ; la validation ; l'ouverture de 2026 ; la cession de l'échographe le
//       15/09/2026 (CB, l'article 151 septies) ; les dotations de 2026 ; la validation ; le FEC des deux années jugé par
//       outils/fec/controleur.mjs. Variantes : le bien repris d'un dossier sans balance reprise ; un bien repris ajouté après la
//       validation de 2025 : sans cumul, refusé des deux côtés ; avec son cumul au 31/12/2025,
//       accepté par la base (la n° 142, BIENREPRIS2-Q1 (B)), refusé par l'écran tant que son drapeau reste baissé, puis retiré.
//   (B) DEUX COMPTES BANCAIRES DÈS 2025, AU 512 PARTAGÉ : un principal et un second compte ouverts avant 2025, créés par la fiche
//       « Comptes bancaires » (le second au 512 propre depuis 2026, la date que la fiche propose, avant tout relevé : elle ne change
//       plus dès que le compte porte un mouvement) ; les relevés de 2025 importés (CSV, puis l'OFX du principal en 2026), le second
//       arrêté au 30/12, des pièces payées par l'un et l'autre, un virement entre les deux ; la validation de 2025 RETENUE (l'écran ET
//       le filet en base, aux mêmes mots), puis le relevé du 31/12 importé (un relevé d'un seul jour) et la validation acceptée ;
//       l'ouverture éclatée de 2026 (`ecrire_ouverture_eclatee`), des pièces payées par le second compte écrites au 512 propre (la 76),
//       « Générer », chaque 512 égal à son relevé au 31/12/2026, la validation de 2026, la sauvegarde et la restauration. Variantes :
//       l'ordre tardif (le compte créé « depuis 2027 », ses relevés de 2025 importés, puis 2026 demandé à la fiche : refusé par l'écran
//       et par la base) ; un second compte clos le 30/06/2025.
//   (D) LE BIEN REPRIS ET SA FACTURE, PAYÉE APRÈS L'OUVERTURE (BIENREPRIS-Q1 (C), la préparée n° 131 ; la relecture adverse du
//       25/12/2026) : la balance reprise au 01/01/2025 porte un mobilier et sa dette au 404000 ; le mobilier s'inscrit au registre
//       avec sa facture du 15/12/2024 ; le prélèvement du 20/01/2025 se rapproche d'elle ; la validation de 2025, retenue par l'écran
//       et par la base sans l'écriture du paiement ; « Écrire le paiement de la dette reprise » (l'écran compose, la base recompose) ;
//       « Annuler le rapprochement » retire le paiement, que le geste réécrit ; la balance reprise redéposée sous une dette plus basse
//       que le payé, retenue par l'écran et par la base (la borne rejugée), puis remise ; la validation acceptée des deux côtés, la
//       2035 la même qu'avant le paiement, le FEC jugé par outils/fec/controleur.mjs (le paiement au journal de banque), le 404000
//       soldé à l'ouverture de 2026. La 131 en production depuis le 29/12/2026 (344), son drapeau levé : il se joue d'office.
//
//   (E) UN COMPTE AJOUTÉ EN 2026, SON SOLDE D'OUVERTURE (BANQUE-NEUF-Q1 (A), la n° 69, en production depuis le 29/12/2026, 349) :
//       2025 validé sur un seul compte ; un livret ouvert le 02/03/2026 par la fiche, son relevé contrôlé parti de 3 000 € ; la carte et
//       le préalable `soldes-d-ouverture-a-reprendre` avant le geste ; « Écrire le solde d'ouverture » (`ecrire_solde_d_ouverture`) ;
//       l'écriture au 512 du livret face à l'exploitant au jour d'ouverture ; la validation de 2026 ; le FEC, sa sorte `solde-d-ouverture`.
//
// Chaque verdict : PASSE (le geste attendu accepté des deux côtés), REFUSÉ (le refus attendu, l'écran et la base d'accord), DIT (ce que
// l'écran dit et qui est juste), DÉFAUT (l'écran et la base en désaccord, ou un chiffre faux), QUESTION (un choix qui revient au
// cabinet). L'outil sort 1 s'il compte un DÉFAUT.
//
// Mode d'emploi, depuis la racine du dépôt, la réplique ET le lanceur sous une horloge de février 2027 (libfaketime) — la base refuse
// de valider un exercice qui n'est pas clos :
//
//     env LD_PRELOAD=/usr/lib/x86_64-linux-gnu/faketime/libfaketimeMT.so.1 FAKETIME="@2027-02-10 10:00:00" \
//       node outils/repetition/lancer.mjs --bien-repris-et-deux-comptes postgresql://postgres@localhost:<port>/<base>?host=<socket>
//
// L'outil REFUSE une base nommée `postgres`. Le récit : HISTORIQUE.md, 25/12/2026, « LE BIEN REPRIS ET LES DEUX COMPTES ÉPROUVÉS EN BASE ».

import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import type {
  ANouveau, Categorie, ControleReleveBancaire, EcritureBrouillon, ExerciceValide, Immobilisation, LigneBancaire, NatureImmobilisation, Piece,
  SoldeReporte,
} from '../../src/lib/types'
import { MODELE as MODELE_TIRE, PLAN_DES_SORTIES } from '../../src/test/repetitionTiree'
// Le plan que l'écran lit de la base : le catalogue ENTIER, les rôles de la sortie (657, 757, 462) compris.
const PLAN = PLAN_DES_SORTIES
const MODELE = { ...MODELE_TIRE, plan: PLAN }
import { brancherLaPoche, supabase as poche } from './postgrestDePoche.mts'
import { lireLeReleveCommeLOnglet, csvCaisseEpargne, ofxSgml, type OperationDuFichier, type ReleveLu } from './fichiersDuPraticien.mts'
import { enregistrerControleReleve } from '../../src/lib/controlesReleves'
import { aujourdHuiAParis } from '../../src/lib/format'
import { parseCsv } from '../../src/lib/csv'
import { controlerBalance, lireBalance } from '../../src/lib/balanceImport'
import { dateOuverture, preparerANouveaux } from '../../src/lib/aNouveaux'
import { lireLePlanDeLaReprise, lireLesComptesDesCategories, reglerPuisRelireLePlan } from '../../src/lib/planDepuisLaBalanceLecture'
import { planDepuisLaBalance } from '../../src/lib/planDepuisLaBalance'
import { etatDuPlanPropose } from '../../src/lib/planDepuisLaBalanceVue'
import { acquisitionsDesBiens, compteAmortissement, dotationsDuRegistre, refusBienRepris } from '../../src/lib/amortissements'
import { champsDuCumulRepris, refusCumulRepris, refusDuCumulFige, refusDuCumulReprisAu } from '../../src/lib/cumulRepris'
import { confronterLesAmortissementsRepris } from '../../src/lib/repriseDesAmortissements'
import { banquesDuDossier, planDuMouvement, type BanquesDuDossier } from '../../src/lib/banqueDuMouvement'
import { ecritureDuMouvement, refusAffectation } from '../../src/lib/affectationBanque'
import { paiementsDesPieces } from '../../src/lib/rattachement'
import { partsDuReleve } from '../../src/lib/partsDuReleve'
import { recettesDeCaisseDuDossier, recettesPourLesMoteurs, type CaisseLue } from '../../src/lib/recettesDeCaisse'
import { operationsDeCaisseDuDossier, operationsPourLesControles } from '../../src/lib/controlesDeLaCaisse'
import { SANS_ACOMPTE, ventesFacturees } from '../../src/lib/ventesFacturees'
import { AUCUNE_PIECE_CITEE } from '../../src/lib/facturesSources'
import { ecrituresDesVentesPourLa2035, etatsDesVentesFacturees, mouvementsClassesParEncaissements } from '../../src/lib/ecrituresVentesFactureesEcran'
import { calculerBalance, ecrituresAGenerer, piecesAComptabiliser } from '../../src/lib/ecritures'
import { phraseDesPiecesEcritesDepuisLaLecture, piecesEcritesDepuisLaLecture } from '../../src/lib/relectureAvantDEcrire'
import { calculerDeclaration2035 } from '../../src/lib/declaration2035'
import { arrondirPourFormulaire, valeursDesCases } from '../../src/lib/cases2035'
import { AUCUNE_SAISIE_2035 } from '../../src/lib/saisies2035'
import { concordance2035, sortiesDeLaConcordance } from '../../src/lib/concordance2035'
import { prealablesDeValidation } from '../../src/lib/prealablesValidation'
import { ventesDeLaChecklist } from '../../src/lib/ventesDeLaChecklist'
import { INVENTAIRE_SANS_OBJET } from '../../src/lib/inventaireDeLaValidation'
import { AUCUNE_CONSERVATION } from '../../src/lib/departDuClient'
import { sortiesDeLaValidation, type ConditionsDesSorties } from '../../src/lib/sortiesDeLaValidation'
import { ECRITURES_LIBRES_ABSENTES } from '../../src/lib/ecrituresLibresDesExports'
import { formaterFec, numerotationValidee } from '../../src/lib/fec'
import { CHAMPS_BNC_EXPORTES } from '../../src/lib/champsBncExportes'
import { biensFiges, dateFigee, demandeDeValidation, frontiereDeValidation, instantane2035 } from '../../src/lib/validationExercice'
import { citationsSansLecture } from '../../src/lib/relevesRetenusParLeRemede'
import { comptesDesRolesDuPlan, jugerLaCreation, jugerLaModification, saisieDuCompte, saisieNeuve, usageDesComptes, usageDe, type ExercicesValidesLus } from '../../src/lib/ficheDesComptesBancaires'
import type { CompteDuReleve } from '../../src/lib/importParCompte'
import { partsPersonnellesPourLesMoteurs } from '../../src/lib/partsPersonnellesDesMoteurs'
import { VEHICULES_AU_REEL_ABSENTS } from '../../src/lib/vehiculesAuReelDeLa2035'
import { PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES } from '../../src/lib/partProfessionnelleDesBiens'
import { ECRITURES_DES_SORTIES_PREVUES } from '../../src/lib/rolesDeLaSortie'
import { sortieDeLaLigne, type SortieEnBase } from '../../src/lib/sortieDImmobilisationEnBase'
import { lireLesSortiesDImmobilisationsSelon } from '../../src/lib/sortiesDImmobilisationsLecture'
import { SAISIE_DE_SORTIE_VIDE, colonnesDeLaSortie, exerciceEtProposition, jugerLaSaisie, phraseDeLaProposition } from '../../src/lib/sortieDImmobilisationVue'
import { compteDeLaNature } from '../../src/lib/ecrituresDeLaSortie'
import { ecrituresAEnvoyer, etatDeLaSortieEcrite } from '../../src/lib/etatDeLaSortieEcrite'
import { ouvertureDeLExercice } from '../../src/lib/reportDesSoldes'
import { argumentsDeLEclatement, carteDeLEclatement, eclatementAFaire } from '../../src/lib/ouvertureEclatee'
import { ecritureDuVirementInterne, virementsInternes } from '../../src/lib/virementsInternes'
import { exporterDossier, restaurerSauvegarde, verifierRestauration } from '../../src/lib/sauvegardeDonnees'
import { supprimerDossierDefinitivement } from '../../src/lib/suppressionDossier'
import { enregistrerLePaquetTelecharge } from '../../src/lib/departDuClientLecture'
import { messageErreur } from '../../src/lib/messageErreur'
import { controlerLeFec } from '../fec/controleur.mjs'
import { confirmationDuRetraitDeLImport, importDuControle, importsDuReleve, jugerLeRetrait, REFUS_DU_RETRAIT, RETRAIT_D_UN_IMPORT_PREVU } from '../../src/lib/retraitDUnImport'
import { lireLesCitationsDuRetrait, retirerLImportDuReleve } from '../../src/lib/retraitDUnImportLecture'
import { relevesQuiNeTiennentPlus } from '../../src/lib/relevesQuiNeTiennentPlus'
import { argumentsDeLaPrecision } from '../../src/lib/banqueClient'
import { gesteDuPaiementDeLaDetteReprise, PAIEMENT_DE_LA_DETTE_REPRISE_PREVU } from '../../src/lib/paiementDeLaDetteReprise'
import {
  argumentsDuSoldeDOuverture, etatDitDuSoldeDOuverture, gesteDuSoldeDOuverture, libelleDuSoldeDOuverture, MESSAGE_DES_SOLDES_D_OUVERTURE_A_REPRENDRE,
  SOLDE_D_OUVERTURE_PREVU, soldesDOuvertureDesComptes,
} from '../../src/lib/soldeDOuvertureDUnCompteAjoute'
import { ecrireLeSoldeDOuverture, lireLesSoldesDOuverture } from '../../src/lib/soldeDOuvertureLecture'
import { referenceDuSoldeDOuverture } from '../../src/lib/soldeDOuvertureDesExports'
import {
  BIEN_REPRIS_APRES_LA_VALIDATION_PREVU, bienInscritApresLaValidation, champsDuCumulApresLaValidation, dateDuCumulApresLaValidation,
  refusDuBienReprisApresLaValidation, refusDuCumulDansLaFiche,
} from '../../src/lib/bienReprisApresLaValidation'
import { confronterLesCumulsApresLaValidation } from '../../src/lib/cumulsApresLaValidationConfrontes'
import { lireLaDetteReprise } from '../../src/lib/paiementDeLaDetteRepriseLecture'
import { retirerContrepartieBanque } from '../../src/lib/contrepartieBanque'

// ── Les arguments, la base, l'horloge ───────────────────────────────────────────────────────────────────────────────────
const adresse = process.argv.slice(2).find((a) => !a.startsWith('--'))
if (!adresse) throw new Error('Donnez l’adresse de la base : postgresql://postgres@localhost:<port>/<base>.')
const nomDeLaBase = new URL(adresse).pathname.replace(/^\//, '')
if (nomDeLaBase === '' || nomDeLaBase === 'postgres') throw new Error(`Base « ${nomDeLaBase} » refusée : l’outil écrit, il ne joue que sur une réplique.`)
const AUJOURDHUI = aujourdHuiAParis()
const RUN = randomBytes(4).toString('hex')
const CHEF = `${RUN}-0000-4000-9000-000000000001`
const CABINET = `${RUN}-0000-4000-9000-000000000002`
const SUPER = `${RUN}-0000-4000-9000-000000000009`
let compteur = 0
const nouvelId = (genre: number) => `${RUN}-0000-4000-8${String(genre).padStart(3, '0')}-${String(++compteur).padStart(12, '0')}`

function psql(script: string) {
  const r = spawnSync('psql', [adresse!, '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1'], { input: script, encoding: 'utf8', maxBuffer: 1 << 30 })
  return { sortie: r.stdout, erreurs: r.stderr, code: r.status ?? -1 }
}
function requete(sql: string): string {
  const r = psql(sql)
  if (r.code !== 0) throw new Error(`Requête refusée : ${r.erreurs}\n${sql.slice(0, 400)}`)
  return r.sortie.trim()
}
const lit = (x: string | null) => (x === null ? 'null' : `'${x.replaceAll("'", "''")}'`)
if (AUJOURDHUI <= '2027-01-31') throw new Error(`L’outil se joue sous une horloge de février 2027 au moins (libfaketime) : aujourd’hui ${AUJOURDHUI}.`)
if (requete(`select (now() at time zone 'Europe/Paris')::date > '2027-01-31'`) !== 't') throw new Error('Le serveur de la réplique ne tourne pas sous une horloge de février 2027 au moins (libfaketime).')

// ── Les verdicts ──────────────────────────────────────────────────────────────────────────────────────────────────────
type Genre = 'PASSE' | 'REFUSÉ' | 'DIT' | 'DÉFAUT' | 'QUESTION'
const verdicts: { geste: string; genre: Genre; detail: string }[] = []
function verdict(geste: string, genre: Genre, detail = '') {
  verdicts.push({ geste, genre, detail })
  console.log(`  [${genre}] ${geste}${detail ? ` — ${detail.slice(0, 600)}` : ''}`)
}
/** Un geste attendu : PASSE s'il passe, DÉFAUT sinon. */
const attendu = (geste: string, ok: boolean, sinon: string, detail = '') => verdict(geste, ok ? 'PASSE' : 'DÉFAUT', ok ? detail : sinon)
interface Issue { ok: boolean; refus: string; data?: unknown }
const issueDe = (error: { code?: string | null; message?: string } | null, data?: unknown): Issue =>
  error ? { ok: false, refus: `${error.code ?? ''} ${String(error.message ?? '')}`.trim(), data } : { ok: true, refus: '', data }
async function rpc(fonction: string, args: Record<string, unknown>, sous = CHEF): Promise<Issue> {
  brancherLaPoche(adresse!, sous)
  const { data, error } = await poche.rpc(fonction, args)
  return issueDe(error as never, data)
}
/** L'écran refuse-t-il ce que la base refuse ? `dit` : ce que l'écran dit avant le clic (nul : il laisse partir). */
function confronter(geste: string, dit: string | null, i: Issue, attenduRefuse: boolean) {
  if (dit !== null && i.ok) verdict(geste, 'DÉFAUT', `l’écran refuse (« ${dit} »), la base ACCEPTE`)
  else if (dit === null && !i.ok) verdict(geste, 'DÉFAUT', `l’écran laisse partir, la base refuse (« ${i.refus} »)`)
  else if (dit !== null) verdict(geste, attenduRefuse ? 'REFUSÉ' : 'DÉFAUT', `écran « ${dit} » ; base « ${i.refus} »`)
  else verdict(geste, attenduRefuse ? 'DÉFAUT' : 'PASSE', attenduRefuse ? 'accepté des deux côtés, un refus était attendu' : '')
}
const C = (n: number | string | null | undefined) => Math.round(Number(n ?? 0) * 100)
const euros = (c: number) => (c / 100).toFixed(2)
const deux = (n: number) => String(n).padStart(2, '0')

// ── Le cabinet jetable ────────────────────────────────────────────────────────────────────────────────────────────────
requete(`begin;\n${readFileSync(new URL('../../supabase/schema/reprise/categories_communes.sql', import.meta.url), 'utf8')}\ncommit;`)
requete(`insert into auth.users (id, email) values ('${CHEF}', 'chef-${RUN}@repetition.invalid'), ('${SUPER}', 'super-${RUN}@repetition.invalid');
insert into super_admins (user_id) values ('${SUPER}');
insert into cabinets (id, nom) values ('${CABINET}', 'Cabinet de répétition ${RUN}');
insert into cabinet_admins (user_id, cabinet_id, role, email) values ('${CHEF}', '${CABINET}', 'comptable_en_chef', 'chef-${RUN}@repetition.invalid');
insert into options_des_cabinets (cabinet_id, module, ouverte) select '${CABINET}', m, true from unnest(array['tenue','facturation','assurance_maladie','assistant','facture_electronique','connexion_bancaire','honoraires','espace_client']) m on conflict (cabinet_id, module) do update set ouverte = true;`)
const communes = JSON.parse(requete(`select coalesce(json_agg(c), '[]') from categories c where dossier_id is null`)) as Categorie[]
const cat = (code: string) => { const k = communes.find((c) => c.code === code); if (!k) throw new Error(`la catégorie commune ${code} manque`); return k }
console.log(`Base « ${nomDeLaBase} », exécution ${RUN}, aujourd’hui ${AUJOURDHUI}.`)

/** « Nouveau dossier », sous le chef : exonéré (art. 261, 4, 1°), en trésorerie, première année tenue 2025, le début d'activité. */
async function nouveauDossier(nom: string, debutActivite: string): Promise<string> {
  const id = nouvelId(0)
  brancherLaPoche(adresse!, CHEF)
  const { error } = await poche.from('dossiers').insert({ id, nom: `${nom} ${RUN}`, cabinet_id: CABINET, code_naf: '86.21Z', libelle_naf: 'Activité des médecins généralistes',
    premiere_annee_tenue: 2025, statut_tva: 'exonere', article_exoneration: 'cgi_261_4_1', mode_comptable: 'tresorerie' })
  if (error) throw new Error(`le dossier ${nom} : ${error.code} ${error.message}`)
  const d = await poche.from('debuts_d_activite').insert({ dossier_id: id, date_debut: debutActivite })
  if (d.error) throw new Error(`le début d’activité de ${nom} : ${d.error.code} ${d.error.message}`)
  return id
}

// ── La lecture d'un dossier, en entier, comme les écrans ──────────────────────────────────────────────────────────────
interface CompteLu extends CompteDuReleve { dossier_id: string }
interface Lu {
  pieces: Piece[]; categories: Categorie[]; natures: NatureImmobilisation[]; immobilisations: Immobilisation[]; lignes: LigneBancaire[]
  brouillon: EcritureBrouillon[]; aNouveaux: ANouveau[]; controles: ControleReleveBancaire[]; comptes: CompteLu[]; exercices: ExerciceValide[]
  soldesReportes: SoldeReporte[]; sorties: SortieEnBase[]
}
function lire(d: string): Lu {
  const t = (table: string, filtre = `dossier_id = '${d}'`, ordre = 'id') => `'${table}', (select coalesce(json_agg(x order by ${ordre}), '[]') from ${table} x where ${filtre})`
  const o = JSON.parse(requete(`select json_build_object(${[
    t('pieces'), t('categories', `dossier_id = '${d}' or dossier_id is null`), t('natures_immobilisation', `dossier_id = '${d}' or dossier_id is null`),
    t('immobilisations'), t('lignes_bancaires', undefined, 'date, id'), t('ecritures_brouillon'), t('a_nouveaux'), t('controles_releves_bancaires'),
    t('comptes_bancaires'), t('exercices_valides', undefined, 'annee'), t('soldes_reportes'), t('sorties_d_immobilisations', undefined, 'date_sortie, id'),
  ].join(', ')})`)) as Record<string, unknown[]>
  const sorties = (o.sorties_d_immobilisations as unknown[]).map((l) => sortieDeLaLigne(l, d))
  if (sorties.some((s) => s === null)) throw new Error('une sortie n’a pas la forme que la base écrit')
  return {
    pieces: o.pieces as Piece[], categories: o.categories as Categorie[], natures: o.natures_immobilisation as NatureImmobilisation[],
    immobilisations: (o.immobilisations as Immobilisation[]).map((b) => ({ ...b, valeur: Number(b.valeur), cumul_repris: b.cumul_repris == null ? null : Number(b.cumul_repris) })),
    lignes: (o.lignes_bancaires as LigneBancaire[]).map((l) => ({ ...l, montant: Number(l.montant) })),
    brouillon: (o.ecritures_brouillon as EcritureBrouillon[]).map((e) => ({ ...e, montant: Number(e.montant) })),
    aNouveaux: (o.a_nouveaux as ANouveau[]).map((a) => ({ ...a, montant: Number(a.montant) })),
    controles: (o.controles_releves_bancaires as ControleReleveBancaire[]).map((k) => ({ ...k, solde_initial: Number(k.solde_initial), solde_final: Number(k.solde_final), somme_mouvements: Number(k.somme_mouvements), ecart: Number(k.ecart) })),
    comptes: o.comptes_bancaires as CompteLu[], exercices: o.exercices_valides as ExerciceValide[],
    soldesReportes: (o.soldes_reportes as SoldeReporte[]).map((s) => ({ ...s, montant: Number(s.montant) })), sorties: sorties as SortieEnBase[],
  }
}
const valides = (lu: Lu) => lu.exercices.map((e) => e.annee)
const banquesDe = (lu: Lu): BanquesDuDossier => banquesDuDossier({ etat: 'lus', comptes: lu.comptes }, PLAN)
function planDe(lu: Lu, l: Pick<LigneBancaire, 'date' | 'compte_bancaire_id'>) {
  const p = planDuMouvement(PLAN, l, banquesDe(lu))
  if ('refus' in p) throw new Error(`la banque du mouvement ne se sait pas : ${p.refus}`)
  return p.plan
}
const caisseVide = (d: string): CaisseLue => ({ dossierId: d, enBase: true, lignes: [], complete: true, motif: null })
function moteurs(lu: Lu, d: string) {
  const banques = banquesDe(lu)
  const paiements = paiementsDesPieces(lu.lignes, [], [], [])
  const ventes = ventesFacturees({ piecesCitees: AUCUNE_PIECE_CITEE, dossierId: d, factures: [], lignes: [], encaissements: [], parts: [], acomptes: SANS_ACOMPTE })
  const recettesDeCaisse = recettesPourLesMoteurs(recettesDeCaisseDuDossier(caisseVide(d), d, lu.categories, true))!
  const operationsDeCaisse = operationsPourLesControles(operationsDeCaisseDuDossier(caisseVide(d), d))!
  const validees = lu.pieces.filter((p) => p.statut === 'validee')
  const parts = partsPersonnellesPourLesMoteurs(validees)
  if (parts === null) throw new Error('la part personnelle d’une pièce ne se lit pas')
  return { banques, paiements, ventes, recettesDeCaisse, operationsDeCaisse, validees, parts, partsReleve: partsDuReleve(lu.lignes, lu.categories, [], true) }
}

// ── Les gestes communs de l'onglet Banque, de Justificatifs, d'Écritures et d'Immobilisations ───────────────────────────
/** L'import d'un relevé, comme le bouton « Importer » (importsEnBase.mts) : la lecture de l'onglet, puis l'insertion, le contrôle. */
async function importer(d: string, nom: string, octets: Uint8Array, choisi: string | null, reponseConvention: 'matin' | 'veille_au_soir' | null = 'matin'): Promise<{ lecture: ReleveLu; erreur: string | null }> {
  const lu = lire(d)
  const lecture = lireLeReleveCommeLOnglet(octets, {
    dossierId: d, nom, lignes: lu.lignes, controles: lu.controles, comptes: { etat: 'lus', comptes: lu.comptes }, choisi,
    regles: [], frontiere: frontiereDeValidation(valides(lu)), aujourdhui: AUJOURDHUI, reponseConvention,
  })
  if (lecture.refus !== null) return { lecture, erreur: lecture.refus }
  brancherLaPoche(adresse!, CHEF)
  const { error } = await poche.from('lignes_bancaires').insert(lecture.aInserer)
  if (error) return { lecture, erreur: `${error.code} ${error.message}` }
  const k = lecture.controle === null ? 'aucun contrôle' : await enregistrerControleReleve(d, nom, lecture.controle, lecture.compteEcrit, lecture.conventionGardee)
  return { lecture, erreur: k }
}
/** « Associer » une pièce à un mouvement (BanqueTab.tsx, l'update gardé par le statut). */
async function associer(ligneId: string, pieceId: string): Promise<Issue> {
  brancherLaPoche(adresse!, CHEF)
  const { data, error } = await poche.from('lignes_bancaires').update({ statut: 'rapprochee', piece_id: pieceId }).eq('id', ligneId).eq('statut', 'non_rapprochee').select('id').maybeSingle()
  return error ? issueDe(error as never) : data ? { ok: true, refus: '' } : { ok: false, refus: 'aucune ligne rapprochée' }
}
/** L'affectation d'un mouvement à une catégorie (BanqueTab.tsx, `affecter_mouvement_bancaire`). */
async function affecter(d: string, l: LigneBancaire, k: Categorie): Promise<Issue> {
  const lu = lire(d)
  const dit = refusAffectation(l, k, false, null)
  if (dit) return { ok: false, refus: `l’écran : ${dit}` }
  return rpc('affecter_mouvement_bancaire', { p_ligne_bancaire_id: l.id, p_categorie_id: k.id, p_ecritures: ecritureDuMouvement(l, k.compte_comptable!, null, planDe(lu, l)), p_taux_tva: null })
}
/** Les pièces d'achat, déposées et validées (les colonnes que le dépôt écrit ; le fichier n'est pas déposé). */
async function deposer(d: string, liste: readonly { date: string; tiers: string; ttc: number; code: string }[]): Promise<string[]> {
  const lignes = liste.map((p) => ({
    id: nouvelId(1), dossier_id: d, uploaded_by: CHEF, source: 'upload', storage_path: `${d}/${p.tiers.replaceAll(' ', '-')}-${p.date}.pdf`,
    nom_fichier: `${p.tiers}-${p.date}.pdf`, storage_hash: randomBytes(32).toString('hex'), date_piece: p.date, tiers: p.tiers, montant_ht: p.ttc,
    montant_tva: 0, montant_ttc: p.ttc, devise: 'EUR', categorie_id: cat(p.code).id, type_piece: 'achat', statut: 'validee', confiance: 'haute',
  }))
  brancherLaPoche(adresse!, CHEF)
  const { error } = await poche.from('pieces').insert(lignes)
  if (error) throw new Error(`les pièces : ${error.code} ${error.message}`)
  return lignes.map((l) => l.id)
}
/** « Générer les écritures » (EcrituresTab.tsx) : relu avant d'écrire, d'un seul envoi. */
async function generer(d: string): Promise<Issue & { lignes: number }> {
  const lu = lire(d)
  const m = moteurs(lu, d)
  const g = ecrituresAGenerer(d, piecesAComptabiliser(m.validees, lu.categories, acquisitionsDesBiens(lu.immobilisations, lu.natures, lu.aNouveaux[0]?.date ?? null), m.ventes.sources), lu.brouillon, false, m.paiements, MODELE, null, m.banques, m.parts)
  if (g.lignes.length === 0) return { ok: true, refus: '', lignes: 0 }
  const depuis = piecesEcritesDepuisLaLecture(g.pieces, lire(d).brouillon)
  if (depuis.length > 0) return { ok: false, refus: phraseDesPiecesEcritesDepuisLaLecture(depuis.length), lignes: 0 }
  brancherLaPoche(adresse!, CHEF)
  const { error } = await poche.from('ecritures_brouillon').insert(g.lignes)
  return { ...issueDe(error as never), lignes: g.lignes.length }
}
/** Le classement des mouvements libres d'un relevé : les crédits en recettes, les frais en frais bancaires ; chaque refus dit. */
async function classerLesLibres(d: string, etape: string): Promise<number> {
  const lu = lire(d)
  let refuses = 0
  for (const l of lu.lignes.filter((x) => x.statut === 'non_rapprochee' && !x.piece_id && !x.categorie_id && !x.compte_bilan)) {
    const code = /ACQUEREUR/.test(l.libelle) ? null : l.montant > 0 ? 'ventes_prestations' : /FRAIS/.test(l.libelle) ? 'frais_bancaires' : null
    if (code === null) continue
    const i = await affecter(d, l, cat(code))
    if (!i.ok) { refuses++; console.log(`  ${etape} : ${l.date} ${l.libelle} refusé (${i.refus})`) }
  }
  return refuses
}
/** « Écrire les N » dotations que le registre attend (ImmobilisationsTab.tsx), pour l'année `an`. */
async function ecrireLesDotations(d: string, an: number): Promise<{ ecrites: number; refus: string[] }> {
  const lu = lire(d)
  const attendues = dotationsDuRegistre(lu.immobilisations, lu.natures, lu.brouillon, lu.aNouveaux[0]?.date ?? null, an + 1, frontiereDeValidation(valides(lu)), PLAN, { etat: 'lues', sorties: lu.sorties })
    .filter((x) => x.annee === an && x.etat !== 'ecrite')
  const refus: string[] = []
  let ecrites = 0
  for (const x of attendues) {
    const i = await rpc('ecrire_dotation_amortissement', { p_immobilisation_id: x.immobilisation.id, p_annee: x.annee, p_ecritures: x.attendues ?? [] })
    if (i.ok) ecrites++
    else refus.push(`${x.immobilisation.libelle} : ${i.refus}`)
  }
  return { ecrites, refus }
}

// ── Ce que la carte de validation de Clôture calcule, sur le dossier lu en entier ───────────────────────────────────────
async function ecran(d: string, an: number) {
  const lu = lire(d)
  const m = moteurs(lu, d)
  const anneesValidees = valides(lu)
  brancherLaPoche(adresse!, CHEF)
  const lectureDesSorties = await lireLesSortiesDImmobilisationsSelon(d, true)
  if (lectureDesSorties.etat !== 'lues') throw new Error(`les sorties ne se lisent pas : ${JSON.stringify(lectureDesSorties).slice(0, 200)}`)
  const sorties = { etat: 'lues' as const, sorties: lectureDesSorties.sorties }
  const conditions: ConditionsDesSorties = { etat: 'lues', conditions: lectureDesSorties.conditions }
  const pourLa2035 = ecrituresDesVentesPourLa2035({ dossierId: d, ventesParLesFactures: false, facturesSources: m.ventes.sources, lecture: null, mode: MODELE.mode, plan: PLAN, banques: m.banques })
  if (pourLa2035.etat !== 'pret') throw new Error(`les ventes pour la 2035 : ${pourLa2035.etat}`)
  const declaration = calculerDeclaration2035(an, m.validees, lu.categories, lu.immobilisations, [], [], false, m.paiements, m.partsReleve, [], PLAN, m.ventes, pourLa2035.ecritures, m.recettesDeCaisse, ECRITURES_LIBRES_ABSENTES, m.parts, sorties, VEHICULES_AU_REEL_ABSENTS, PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES)
  const valeurs = valeursDesCases(declaration, AUCUNE_SAISIE_2035).valeurs
  const concordance = concordance2035(declaration, lu.brouillon, {
    piecesValidees: new Set(m.validees.map((x) => x.id)), piecesImmobilisees: new Set(lu.immobilisations.flatMap((i) => (i.piece_id ? [i.piece_id] : []))),
    mouvementsDesVentesFacturees: mouvementsClassesParEncaissements(lu.lignes),
  }, lu.aNouveaux.reduce<string | null>((min, a) => (min === null || a.date < min ? a.date : min), null), sortiesDeLaConcordance(sorties, lu.immobilisations, PLAN_DES_SORTIES, frontiereDeValidation(anneesValidees)))
  const sourcesVides = { piecesCitees: AUCUNE_PIECE_CITEE, dossierId: d, factures: [], lignes: [], encaissements: [], parts: [], mouvements: lu.lignes, exemplaires: [], reprises: [] }
  const etat = prealablesDeValidation({
    notesDeFrais: { etat: 'sans_objet' as const }, facturesDejaPayees: { etat: 'sans_objet' as const }, annee: an, anneeCourante: Number(AUJOURDHUI.slice(0, 4)), aujourdHui: AUJOURDHUI,
    modele: { ...MODELE, plan: PLAN_DES_SORTIES }, assujettiTva: false, anneesValidees, lectureIncomplete: null, ecrituresLibres: ECRITURES_LIBRES_ABSENTES,
    piecesValidees: m.validees, piecesAValider: lu.pieces.filter((p) => p.statut === 'a_valider'), categories: lu.categories, immobilisations: lu.immobilisations,
    natures: lu.natures, ecritures: lu.brouillon, lignes: lu.lignes, ventilations: [], reglements: [], encaissees: [], cotisations: [], vehicules: [], emprunts: [],
    aNouveaux: lu.aNouveaux, soldesReportes: lu.soldesReportes, declarationsTva: [], periodiciteTva: 'trimestrielle',
    comptesBancaires: { etat: 'lus', comptes: lu.comptes }, controlesReleves: lu.controles, doublonsTexte: [], facturesEmises: [], transmissions: [],
    facturesSources: m.ventes.sources, piecesCitees: m.ventes.piecesCitees,
    etatsDesVentes: etatsDesVentesFacturees({ sources: sourcesVides, brouillon: lu.brouillon, mode: MODELE.mode, plan: PLAN, banques: m.banques, anneesValidees, ventesParLesFactures: false }),
    ventesDeLaChecklist: ventesDeLaChecklist({ dossierId: d, etat: 'lue', sources: sourcesVides }, null), operationsDeCaisse: m.operationsDeCaisse,
    champsBnc: CHAMPS_BNC_EXPORTES === null ? { etat: 'non_exportes' } : {
      etat: 'exportes', entrees: { choix: CHAMPS_BNC_EXPORTES, registre: [], factures: [], cotisations: [], ventilations: [], acquisitions: acquisitionsDesBiens(lu.immobilisations, lu.natures, lu.aNouveaux[0]?.date ?? null), plan: PLAN },
    },
    declaration, saisies2035: AUCUNE_SAISIE_2035, inventaire: INVENTAIRE_SANS_OBJET, conservation: AUCUNE_CONSERVATION,
    sorties: sortiesDeLaValidation(sorties, ECRITURES_DES_SORTIES_PREVUES), conditionsDesSorties: conditions, concordance,
    citationsDuRemede: citationsSansLecture({ etat: 'lus', comptes: lu.comptes }, lu.lignes, lu.controles, null),
  } as never)
  return { lu, m, declaration, valeurs, etat, concordance, sorties, conditions: lectureDesSorties.conditions }
}
const bloquants = (e: Awaited<ReturnType<typeof ecran>>) => e.etat.prealables.filter((p) => p.bloquant)
function direLesBloquants(e: Awaited<ReturnType<typeof ecran>>) {
  for (const p of bloquants(e)) {
    console.log(`    [bloquant] ${p.id} : ${p.message.slice(0, 300)}${'detail' in p && p.detail ? ` — ${String(p.detail).slice(0, 400)}` : ''}`)
    if (p.id === 'concordance') for (const x of e.concordance.ecarts.slice(0, 6)) console.log(`      écart ${JSON.stringify({ ...x, source: x.source?.type ?? null }).slice(0, 700)}`)
  }
}
const dire = (e: Awaited<ReturnType<typeof ecran>>) => `${e.etat.validable ? 'validable' : 'NON validable'} ; ${e.etat.prealables.map((p) => `${p.bloquant ? '[bloquant] ' : ''}${p.id}`).join(', ') || 'aucun préalable'}`

/** `valider_exercice` avec la demande que la carte compose, sous le chef (ValidationExerciceCard.tsx). */
async function valider(d: string, an: number, nom: string, memeGrise = false): Promise<{ e: Awaited<ReturnType<typeof ecran>>; i: Issue }> {
  const e = await ecran(d, an)
  // Le bouton est grisé tant que l'écran ne dit pas l'exercice validable : rien ne part, sauf pour éprouver un filet de la base.
  if (!e.etat.validable && !memeGrise) return { e, i: { ok: false, refus: 'le bouton est grisé : rien n’est parti' } }
  if (!e.etat.numerotation) return { e, i: { ok: false, refus: 'l’écran ne rend pas la numérotation du FEC' } }
  const demande = demandeDeValidation(e.etat.numerotation, instantane2035(e.declaration, e.valeurs, arrondirPourFormulaire(e.valeurs, an), { nom, activite: 'Médecin', siret: null }))
  const i = await rpc('valider_exercice', { p_dossier_id: d, p_annee: an, p_lignes: demande.p_lignes, p_a_nouveaux: demande.p_a_nouveaux, p_declaration: demande.p_declaration })
  return { e, i }
}
/** Le FEC de l'exercice validé, relu des colonnes figées (EcrituresTab.tsx), jugé par le contrôleur. */
function fecDe(d: string, an: number) {
  const lu = lire(d)
  const ex = lu.exercices.find((x) => x.annee === an)
  if (!ex) return null
  const num = numerotationValidee(lu.brouillon.filter((e) => e.date >= `${an}-01-01` && e.date <= `${an}-12-31`), ouvertureDeLExercice(lu.aNouveaux, lu.soldesReportes, an), ex.valide_le, CHAMPS_BNC_EXPORTES)
  const fec = formaterFec(num, new Map(), MODELE.mode)
  return { fec, controle: controlerLeFec(new TextEncoder().encode(fec), { exercice: an }) }
}
function jugerLeFec(geste: string, d: string, an: number) {
  const f = fecDe(d, an)
  if (!f) return verdict(geste, 'DÉFAUT', `l’exercice ${an} n’est pas validé`)
  attendu(geste, f.controle.fautes.length === 0, `${f.controle.fautes.length} faute(s) : ${f.controle.fautes.slice(0, 3).join(' | ')}`,
    `${f.controle.lignes.length} lignes, ${f.controle.ecritures} écritures, ${f.controle.remarques.length} remarque(s)`)
}
/** Le solde d'un compte du brouillon et de l'ouverture de l'exercice au 31/12, en centimes (débit − crédit). */
function soldeAu(lu: Lu, compte: string, an: number) {
  const ouverture = ouvertureDeLExercice(lu.aNouveaux, lu.soldesReportes, an).filter((a) => a.compte === compte).reduce((t, a) => t + (a.sens === 'debit' ? 1 : -1) * C(a.montant), 0)
  return ouverture + lu.brouillon.filter((e) => e.compte === compte && e.date >= `${an}-01-01` && e.date <= `${an}-12-31`).reduce((t, e) => t + (e.sens === 'debit' ? 1 : -1) * C(e.montant), 0)
}

// ── La balance reprise, comme la carte de la balance (BalanceCard.tsx) ───────────────────────────────────────────────────
async function reprendreLaBalance(d: string, csv: string): Promise<Issue> {
  const lecture = lireBalance(parseCsv(csv))
  const controle = controlerBalance(lecture.lignes)
  if (!lecture.colonnes || !controle.equilibree) return { ok: false, refus: `l’écran : balance ${lecture.colonnes ? 'déséquilibrée' : 'non reconnue'}` }
  brancherLaPoche(adresse!, CHEF)
  const { lecture: planLu, hors } = await lireLePlanDeLaReprise(d)
  const categories = await lireLesComptesDesCategories(d)
  if (planLu.plan === null || hors.etat !== 'lus' || categories.etat !== 'lus') return { ok: false, refus: 'l’écran : le plan ou les catégories ne se lisent pas' }
  // Les à-nouveaux du dossier, comptés comme la carte les lit (sql-plan#1) : le plan ne se règle plus sous eux.
  // Le retrait offert (`true`) : aucun exercice n'y est encore validé ; il ne change que les mots du remède (jourd-1#2).
  const aNouveaux = await poche.from('a_nouveaux').select('id', { count: 'exact', head: true }).eq('dossier_id', d)
  if (aNouveaux.error || aNouveaux.count === null) return { ok: false, refus: 'l’écran : les à-nouveaux ne se lisent pas' }
  let lu = { plan: planLu.plan, libelles: planLu.libelles, prefixes: planLu.prefixes }
  let plan = etatDuPlanPropose(planDepuisLaBalance(lecture.lignes, lu, categories.comptes), {}, lu, hors.roles, aNouveaux.count, true)
  // « Régler le plan du dossier » : le clic de la carte quand la balance propose un autre compte, libellé ou préfixe d'un rôle.
  if (plan.etat === 'a_regler') {
    console.log(`  la carte propose de régler le plan : ${plan.changements.map((c) => JSON.stringify(c)).join(' ; ').slice(0, 400)}`)
    const r = await reglerPuisRelireLePlan(d, plan.comptes)
    if (!r.regle) return { ok: false, refus: `« Régler le plan » : ${r.refus}` }
    if (r.lecture.plan === null) return { ok: false, refus: 'le plan relu ne se lit pas' }
    lu = { plan: r.lecture.plan, libelles: r.lecture.libelles, prefixes: r.lecture.prefixes }
    plan = etatDuPlanPropose(planDepuisLaBalance(lecture.lignes, lu, categories.comptes), {}, lu, hors.roles, aNouveaux.count, true)
    if (Object.entries(PLAN).some(([k, v]) => (lu.plan as Record<string, string>)[k] !== v)) return { ok: false, refus: 'le plan réglé change un compte : l’outil suppose le plan par défaut' }
  }
  if (plan.etat !== 'a_jour') return { ok: false, refus: `l’écran : le plan proposé est « ${plan.etat} »` }
  const preparation = preparerANouveaux(lecture.lignes, 2025, lu.plan, hors.roles)
  if (preparation.refus) return { ok: false, refus: `l’écran : ${preparation.refus}` }
  if (preparation.nonRanges.length > 0) console.log(`  la reprise dit ${preparation.nonRanges.length} compte(s) non rangé(s) : ${preparation.nonRanges.map((n) => `${n.compteOrigine} (l’application écrit ${n.compte})`).join(', ')}`)
  return rpc('enregistrer_a_nouveaux', {
    p_dossier_id: d, p_date: dateOuverture(2025), p_source_nom: `balance-2024-${RUN}.csv`, p_source_empreinte: randomBytes(32).toString('hex'),
    p_lignes: preparation.lignes.map((l) => ({ compte: l.compte, compte_origine: l.compteOrigine ?? '', libelle: l.libelle, sens: l.sens, montant: l.montant })),
  })
}

/** « Ajouter un compte » ou « Modifier » de la fiche « Comptes bancaires », sous le chef. */
async function ficheCreer(d: string, saisie: { libelle: string; ouvertLe: string; depuis?: string; closLe?: string }): Promise<{ id: string | null; dit: string | null; i: Issue }> {
  const lu = lire(d)
  const exercices: ExercicesValidesLus = { etat: 'lus', annees: valides(lu) }
  const roles = comptesDesRolesDuPlan(PLAN)
  const proposee = { ...saisieNeuve(lu.comptes, roles, exercices), libelle: saisie.libelle, ouvertLe: saisie.ouvertLe, closLe: saisie.closLe ?? '' }
  const s = saisie.depuis === undefined ? proposee : { ...proposee, depuis: saisie.depuis }
  const j = jugerLaCreation(s, lu.comptes, roles, exercices)
  if (j.ligne === null) return { id: null, dit: j.refus, i: { ok: false, refus: '' } }
  const id = nouvelId(9)
  brancherLaPoche(adresse!, CHEF)
  const { error } = await poche.from('comptes_bancaires').insert({ id, dossier_id: d, ...j.ligne })
  return { id: error ? null : id, dit: null, i: issueDe(error as never) }
}
async function ficheModifier(d: string, compteId: string, change: Partial<{ depuis: string; closLe: string }>): Promise<{ dit: string | null; i: Issue }> {
  const lu = lire(d)
  const avant = lu.comptes.find((c) => c.id === compteId)!
  const exercices: ExercicesValidesLus = { etat: 'lus', annees: valides(lu) }
  const roles = comptesDesRolesDuPlan(PLAN)
  const usages = usageDesComptes(lu.lignes, lu.controles, lu.brouillon.map((e) => ({ ouverture_compte_bancaire_id: (e as { ouverture_compte_bancaire_id?: string | null }).ouverture_compte_bancaire_id ?? null })), [])
  const j = jugerLaModification(avant, { ...saisieDuCompte(avant), ...change }, lu.comptes, roles, usageDe(usages, compteId), exercices)
  if (j.ligne === null) return { dit: j.refus, i: { ok: false, refus: '' } }
  brancherLaPoche(adresse!, CHEF)
  const { data, error } = await poche.from('comptes_bancaires').update(j.ligne).eq('id', compteId).select('id').maybeSingle()
  return { dit: null, i: error ? issueDe(error as never) : data ? { ok: true, refus: '' } : { ok: false, refus: 'aucune ligne écrite' } }
}

// `--parcours=A,B4,E` : ces parcours seuls (tous par défaut), pour rejouer l'un sans les autres ; F, le bien oublié à la reprise gardé
// jusqu'à sa sortie, ne se joue que le drapeau de la n° 142 levé (`--lever=BIEN_REPRIS_APRES_LA_VALIDATION_PREVU`).
const PARCOURS = process.argv.find((x) => x.startsWith('--parcours='))?.slice('--parcours='.length).split(',') ?? null
const joue = (p: string) => PARCOURS === null || PARCOURS.includes(p)
// Trois gestes du parcours A, aussi joués par le parcours F (le bien oublié à la reprise) : hors du bloc de A, qui les porte de
// son côté comme hier.
/** `cumulAuEnvoye` : la date du cumul envoyée à la base quoi que l'écran juge (A8b : celle que la n° 142 admet, le drapeau baissé). */
async function ajouterUnBienRepris(d: string, ouverture: string | null, s: { libelle: string; natureId: string; valeur: string; dateAcquisition: string; dateMiseEnService: string; duree: string; cumulRepris: string }, cumulAuEnvoye?: string) {
  const lu = lire(d)
  // Le jugement de l'onglet (ImmobilisationsTab.tsx, `refusDuBienRepris`) : un bien acquis dans un exercice figé se refuse aux mots
  // de la base, sauf, le drapeau de la n° 142 levé (BIENREPRIS2-Q1 (B)), avec son cumul au dernier 31 décembre validé.
  const fige = dateFigee(s.dateAcquisition, valides(lu))
  const au = fige ? dateDuCumulApresLaValidation(ouverture, frontiereDeValidation(valides(lu))) : null
  const champs = au !== null ? champsDuCumulApresLaValidation(s.cumulRepris, au) : champsDuCumulRepris(s.cumulRepris, ouverture)
  const envoyes = cumulAuEnvoye !== undefined ? champsDuCumulApresLaValidation(s.cumulRepris, cumulAuEnvoye) : champs
  const dit = refusBienRepris(s, ouverture) ?? (fige
    ? (au === null ? `${fige} : un bien acquis dans cet exercice ne s’inscrit plus au registre.`
      : refusDuBienReprisApresLaValidation(s, au) ?? refusDuCumulFige(null, champs, valides(lu)))
    : refusCumulRepris(s, ouverture) ?? refusDuCumulFige(null, champs, valides(lu)))
  const id = nouvelId(4)
  brancherLaPoche(adresse!, CHEF)
  const { error } = await poche.from('immobilisations').insert({ id, dossier_id: d, piece_id: null, nature_id: s.natureId, libelle: s.libelle, valeur: Number(s.valeur.replace(',', '.')),
    date_acquisition: s.dateAcquisition, date_mise_en_service: s.dateMiseEnService, duree_annees: Number(s.duree), ...envoyes })
  return { id, dit, i: issueDe(error as never) }
}
function operationsDe(an: number, recette: number): OperationDuFichier[] {
  const ops: OperationDuFichier[] = []
  for (let m = 1; m <= 12; m++) {
    ops.push({ date: `${an}-${deux(m)}-05`, libelle: `VIR CPAM HONORAIRES ${deux(m)}`, montant: recette })
    ops.push({ date: `${an}-${deux(m)}-10`, libelle: `PRLV LOYER CABINET ${deux(m)}`, montant: -800 })
    ops.push({ date: `${an}-${deux(m)}-28`, libelle: 'FRAIS TENUE DE COMPTE', montant: -8 })
  }
  return ops
}
async function anneeDuPraticien(d: string, an: number, principal: string, soldeDebut: number, extra: OperationDuFichier[] = []) {
  const ops = [...operationsDe(an, 3000), ...extra]
  const fin = Math.round((soldeDebut + ops.reduce((t, o) => t + o.montant, 0)) * 100) / 100
  const im = await importer(d, `releve-${an}-${RUN}.csv`, csvCaisseEpargne({ du: `${an}-01-01`, au: `${an}-12-31`, soldeDebut, soldeFin: fin, operations: ops }), principal)
  attendu(`A4. le relevé de ${an} importé (CSV, ${ops.length} opérations), contrôlé`, im.erreur === null && im.lecture.refus === null, im.erreur ?? '')
  const loyers = await deposer(d, Array.from({ length: 12 }, (_, i) => ({ date: `${an}-${deux(i + 1)}-01`, tiers: 'SCI Les Tilleuls', ttc: 800, code: 'loyer' })))
  const lu = lire(d)
  let refuses = 0
  for (let m = 1; m <= 12; m++) {
    const l = lu.lignes.find((x) => x.libelle === `PRLV LOYER CABINET ${deux(m)}` && x.date.startsWith(String(an)))
    if (!l || !(await associer(l.id, loyers[m - 1])).ok) refuses++
  }
  attendu(`A4. « Associer » les douze loyers de ${an}`, refuses === 0, `${refuses} refus`)
  attendu(`A4. le classement des recettes et des frais de ${an}`, (await classerLesLibres(d, `A4 ${an}`)) === 0, 'des refus')
  const g = await generer(d)
  attendu(`A4. « Générer » les loyers de ${an}`, g.ok, g.refus, `${g.lignes} ligne(s)`)
  return fin
}

if (joue('A')) {
// ══ A. LE BIEN REPRIS ═════════════════════════════════════════════════════════════════════════════════════════════════════
console.log('\n══ A. LE BIEN REPRIS D’UN PRATICIEN, PREMIÈRE ANNÉE TENUE 2025')
const A = await nouveauDossier('BIEN REPRIS', '2012-09-01')
// Les deux natures du dossier (« Ajouter une nature », Immobilisations).
const NATURE_MED = nouvelId(3)
const NATURE_MOB = nouvelId(3)
brancherLaPoche(adresse!, CHEF)
{
  const { error } = await poche.from('natures_immobilisation').insert([
    { id: NATURE_MED, dossier_id: A, libelle: 'Matériel médical', duree_annees_defaut: 5, ordre: 1, compte_immobilisation: '215400' },
    { id: NATURE_MOB, dossier_id: A, libelle: 'Mobilier', duree_annees_defaut: 10, ordre: 2, compte_immobilisation: '218400' },
  ])
  if (error) throw new Error(`les natures : ${error.code} ${error.message}`)
}
// La balance de l'ancien logiciel au 31/12/2024 : l'échographe (6 000 €, 2 400 € amortis), le mobilier amorti en entier, la banque.
const BALANCE_A = ['Compte;Libellé;Débit;Crédit', '215400;Matériel médical;6000,00;', '281540;Amort. matériel médical;;2400,00',
  '218400;Mobilier;1500,00;', '281840;Amort. mobilier;;1500,00', '512000;Banque;8000,00;', '108000;Compte de l’exploitant;;11600,00'].join('\n')
{
  const i = await reprendreLaBalance(A, BALANCE_A)
  attendu('A1. la balance reprise au 01/01/2025 (enregistrer_a_nouveaux), le bien et son 28 compris', i.ok, i.refus)
}
// Le compte principal, par la fiche (le dossier n'en a aucun : la fiche le propose principal).
const PRINCIPAL_A = (await ficheCreer(A, { libelle: 'Compte courant', ouvertLe: '2012-09-01' })).id!
// « Ajouter un bien repris » : le formulaire, ce qu'il dit avant le clic, l'insertion.
const OUVERTURE_A = '2025-01-01'
const ECHO = await ajouterUnBienRepris(A, OUVERTURE_A, { libelle: 'Échographe repris', natureId: NATURE_MED, valeur: '6000', dateAcquisition: '2022-07-01', dateMiseEnService: '2022-07-01', duree: '5', cumulRepris: '2400' })
confronter('A2. « Ajouter un bien repris » : l’échographe, son cumul repris de 2 400 € au 31/12/2024', ECHO.dit, ECHO.i, false)
const MOB = await ajouterUnBienRepris(A, OUVERTURE_A, { libelle: 'Mobilier repris', natureId: NATURE_MOB, valeur: '1500', dateAcquisition: '2014-03-01', dateMiseEnService: '2014-03-01', duree: '10', cumulRepris: '1500' })
confronter('A2b. « Ajouter un bien repris » : le mobilier amorti en entier à la reprise (cumul = valeur)', MOB.dit, MOB.i, false)
// La reprise confrontée au registre (IMMO-Q1) : juste, puis sous un cumul faux, puis remise.
function repriseConfrontee(d: string) {
  const lu = lire(d)
  return confronterLesAmortissementsRepris(lu.immobilisations, lu.natures, lu.aNouveaux, valides(lu), PLAN)
}
{
  const r = repriseConfrontee(A)
  attendu('A3. la reprise confrontée au registre (IMMO-Q1) : aucun écart, compte par compte', r !== null && r.ecarts.length === 0 && r.sousUnAutreNumero.length === 0,
    JSON.stringify(r).slice(0, 300), r ? `confrontée au ${r.date}` : '')
  brancherLaPoche(adresse!, CHEF)
  const { error } = await poche.from('immobilisations').update({ cumul_repris: 2000 }).eq('id', ECHO.id).select('id').maybeSingle()
  const faux = repriseConfrontee(A)
  const e = faux?.ecarts.find((x) => x.compte === compteAmortissement('215400'))
  if (error) verdict('A3b. un cumul repris faux (2 000 € pour 2 400 € à la balance)', 'DÉFAUT', `la modification refusée : ${error.code} ${error.message}`)
  else verdict('A3b. un cumul repris faux (2 000 € pour 2 400 € à la balance) : l’attention le dit', e && e.ecartCentimes === -40000 ? 'DIT' : 'DÉFAUT',
    e ? `${e.compte} : registre ${euros(e.registreCentimes)}, reprise ${euros(e.repriseCentimes)}, écart ${euros(e.ecartCentimes)}` : `aucun écart dit : ${JSON.stringify(faux).slice(0, 200)}`)
  await poche.from('immobilisations').update({ cumul_repris: 2400 }).eq('id', ECHO.id).select('id').maybeSingle()
}
// Les relevés de 2025 et 2026 : une recette chaque mois, le loyer (sa pièce), les frais bancaires.
const FIN_2025_A = await anneeDuPraticien(A, 2025, PRINCIPAL_A, 8000)
// Les dotations de 2025, puis CH recalculé à la main : le plan continué depuis le cumul repris, la valeur nette restante répartie sur
// les jours qui restent (30/360) — 3 600 € du 01/01/2025 au 30/06/2027 (900 jours), soit 1 440 € par an ; le mobilier, rien.
{
  const r = await ecrireLesDotations(A, 2025)
  attendu('A5. « Écrire les dotations » de 2025', r.refus.length === 0 && r.ecrites >= 1, r.refus.join(' ; '), `${r.ecrites} écrite(s)`)
  const lu = lire(A)
  const dEcho = lu.brouillon.filter((e) => e.immobilisation_id === ECHO.id && e.date === '2025-12-31' && e.sens === 'debit').reduce((t, e) => t + C(e.montant), 0)
  const dMob = lu.brouillon.filter((e) => e.immobilisation_id === MOB.id).length
  const main = Math.floor((2 * (600000 - 240000) * 360 + 900) / (2 * 900))
  attendu('A5. la dotation de 2025 de l’échographe égale à la main (1 440,00 €), aucune pour le mobilier', dEcho === main && dMob === 0, `brouillon ${euros(dEcho)}, main ${euros(main)}, mobilier ${dMob} ligne(s)`)
  const e = await ecran(A, 2025)
  const ch = C(e.valeurs.get('CH') ?? 0)
  attendu('A6. CH de la 2035 de 2025 égal à la main', ch === main, `la 2035 dit ${euros(ch)}, la main ${euros(main)}`, `CH ${euros(ch)}`)
  const recettes = C(e.valeurs.get('AA') ?? 0)
  attendu('A6. AA de la 2035 de 2025 : douze recettes de 3 000 €', recettes === 3600000, `AA ${euros(recettes)}`)
  console.log(`  la 2035 de 2025 : ${['AA', 'AG', 'BA', 'BG', 'BM', 'CH', 'CP', 'CR'].map((k) => `${k} ${e.valeurs.get(k) ?? 0}`).join(', ')} ; ${dire(e)}`)
}
// La validation de 2025.
{
  const { e, i } = await valider(A, 2025, `BIEN REPRIS ${RUN}`)
  if (e.etat.validable !== i.ok) verdict('A7. la validation de 2025', 'DÉFAUT', `l’écran dit ${dire(e)}, la base ${i.ok ? 'valide' : `refuse (« ${i.refus} »)`}`)
  else attendu('A7. la validation de 2025 (l’écran et la base d’accord)', i.ok, `${dire(e)} ; ${i.refus}`)
  direLesBloquants(e)
  jugerLeFec('A7. le FEC de 2025 jugé par outils/fec/controleur.mjs', A, 2025)
  const lu = lire(A)
  const reporte = (compte: string) => lu.soldesReportes.filter((s) => s.compte === compte && s.date === '2026-01-01').reduce((t, s) => t + (s.sens === 'debit' ? 1 : -1) * C(s.montant), 0)
  attendu('A7. l’ouverture de 2026 : le 281540 reporté à 3 840 € (2 400 + 1 440), le 215400 à 6 000 €', reporte('281540') === -384000 && reporte('215400') === 600000,
    `281540 ${euros(reporte('281540'))}, 215400 ${euros(reporte('215400'))}`)
  attendu('A7. l’ouverture de 2026 : le 512000 reporté au relevé du 31/12/2025', reporte(PLAN.banque) === C(FIN_2025_A), `512 reporté ${euros(reporte(PLAN.banque))}, relevé ${FIN_2025_A}`)
}
// Un bien repris ajouté APRÈS la validation de 2025 (BIENREPRIS2-Q1, le refus connu : constaté).
{
  const tardif = await ajouterUnBienRepris(A, OUVERTURE_A, { libelle: 'Lampe d’examen reprise', natureId: NATURE_MED, valeur: '900', dateAcquisition: '2023-02-01', dateMiseEnService: '2023-02-01', duree: '5', cumulRepris: '' })
  // Constaté seulement : l'écran muet devant le refus de la base est BIENREPRIS2-Q1, déjà posée au cabinet (une QUESTION, pas un défaut
  // nouveau) ; la base qui accepterait serait un DÉFAUT, l'écran qui le dirait avant le clic un REFUSÉ.
  // Sans cumul : refusé des deux côtés, drapeau baissé ou levé (la n° 142 ne l'admet qu'avec son cumul au dernier 31 décembre validé).
  confronter('A8. un bien repris ajouté après la validation de 2025, sans cumul (BIENREPRIS2-Q1 (B))', tardif.dit, tardif.i, true)
  // Avec son cumul au 31/12/2025 (la n° 142, en production depuis le 29/12/2026, 347) : la base l'accepte ; l'écran, son drapeau
  // BAISSÉ, le refuse encore comme hier (dit dans lib/bienReprisApresLaValidationDrapeau.ts) — levé, il l'accepte aussi. Le bien
  // se retire ensuite : la suite du parcours A (CH de 2026, la sortie, le FEC) se juge sans lui.
  const avecCumul = await ajouterUnBienRepris(A, OUVERTURE_A, { libelle: 'Lampe d’examen reprise, son cumul', natureId: NATURE_MED, valeur: '900', dateAcquisition: '2023-02-01', dateMiseEnService: '2023-02-01', duree: '5', cumulRepris: '540' }, '2025-12-31')
  if (BIEN_REPRIS_APRES_LA_VALIDATION_PREVU) confronter('A8b. le même bien, son cumul de 540 € au 31/12/2025 (le drapeau levé)', avecCumul.dit, avecCumul.i, false)
  else if (!avecCumul.i.ok) verdict('A8b. le même bien, son cumul de 540 € au 31/12/2025', 'DÉFAUT', `la base refuse ce que la n° 142 admet : « ${avecCumul.i.refus} »`)
  else verdict('A8b. le même bien, son cumul de 540 € au 31/12/2025, le drapeau baissé', avecCumul.dit !== null ? 'DIT' : 'DÉFAUT',
    `la base l’accepte (la n° 142) ; l’écran le refuse encore comme hier${avecCumul.dit !== null ? ` (« ${avecCumul.dit} »)` : ' — ou ne dit rien'} (lancer avec --lever=BIEN_REPRIS_APRES_LA_VALIDATION_PREVU)`)
  if (avecCumul.i.ok) {
    brancherLaPoche(adresse!, CHEF)
    const r = await poche.rpc('retirer_immobilisation', { p_immobilisation_id: avecCumul.id })
    const reste = lire(A).immobilisations.some((x) => x.id === avecCumul.id)
    attendu('A8c. le bien inscrit après la validation retiré (aucune écriture), la suite jouée sans lui', !r.error && !reste, r.error ? `${r.error.code} ${r.error.message}` : 'encore au registre')
  }
}
// 2026 : le relevé, la cession de l'échographe le 15/09/2026 pour 4 000 €, le prix encaissé le 20/09 (classé au 757, sans poste).
const CAT_CESSION = nouvelId(5)
{
  const { error } = await poche.from('categories').insert({ id: CAT_CESSION, dossier_id: A, code: `prix_cessions_${RUN}`, libelle: 'Prix de cession des immobilisations', ordre: 90, compte_comptable: PLAN_DES_SORTIES.produits_des_cessions, poste_2035: null })
  if (error) verdict('A9. la catégorie des prix de cession (757, sans poste)', 'DÉFAUT', `${error.code} ${error.message}`)
}
const FIN_2026_A = await anneeDuPraticien(A, 2026, PRINCIPAL_A, FIN_2025_A, [{ date: '2026-09-20', libelle: 'VIR ACQUEREUR ECHOGRAPHE', montant: 4000 }])
{
  const lu = lire(A)
  const prix = lu.lignes.find((l) => l.libelle === 'VIR ACQUEREUR ECHOGRAPHE')
  if (!prix) throw new Error('le prix de la cession n’est pas au relevé : la suite ne se joue pas')
  const k = lu.categories.find((c) => c.id === CAT_CESSION)
  const i = k ? await affecter(A, prix, k) : { ok: false, refus: 'catégorie absente' }
  attendu('A9. le prix encaissé au relevé classé au 757, sans poste', i.ok, i.refus)
}
// La sortie : jugée par la section (`jugerLaSaisie`, la proposition de 151 septies), gardée, puis écrite.
{
  const lu = lire(A)
  const bien = lu.immobilisations.find((b) => b.id === ECHO.id)!
  const saisie = { ...SAISIE_DE_SORTIE_VIDE, nature: 'cession' as const, date: '2026-09-15', prix: '4000' }
  const j = jugerLaSaisie({ ...bien, valeur: Number(bien.valeur) }, saisie, valides(lu), PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES)
  if (j.refus !== null || !j.sortie) verdict('A10. la cession de l’échographe le 15/09/2026', 'DÉFAUT', `l’écran refuse : ${j.refus}`)
  else {
    const e = await ecran(A, 2026)
    const p = exerciceEtProposition(lu.immobilisations, lu.sorties, bien.id, A, j.sortie, null, e.conditions, PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES)
    const phrase = p.proposition ? phraseDeLaProposition(p.proposition, e.conditions.motif) : 'aucune proposition'
    // Cinq ans d'activité (depuis 2012) ; les recettes de 2024 ne sont dans aucune 2035 validée (2025 est la première année tenue).
    verdict('A10. l’article 151 septies dit pour 2026 (les recettes de 2024 hors de l’application)', p.proposition && !p.proposition.proposee ? 'DIT' : 'DÉFAUT', phrase)
    const brut = j.calcul
    console.log(`  le calcul : VNC ${euros(brut.valeurNette)}, prix ${euros(brut.prix)}, résultat ${euros(brut.resultat)}, court terme ${euros(brut.courtTerme)}, long terme ${euros(brut.longTerme)}, dotation de l’année ${euros(brut.dotationDeLAnnee)}`)
    brancherLaPoche(adresse!, CHEF)
    const { data, error } = await poche.from('sorties_d_immobilisations').insert({ dossier_id: A, immobilisation_id: bien.id, ...colonnesDeLaSortie(j.sortie, p.taux) }).select('id').maybeSingle()
    attendu('A10. la cession gardée (sorties_d_immobilisations)', !error && !!data, error ? `${error.code} ${error.message}` : 'aucune ligne')
    if (data) {
      const lu2 = lire(A)
      const sortie = lu2.sorties.find((s) => s.id === (data as { id: string }).id)!
      const etat = etatDeLaSortieEcrite({
        sortie, bien: lu2.immobilisations.find((x) => x.id === bien.id)!, compteImmobilisation: compteDeLaNature(bien.nature_id, new Map(lu2.natures.map((n) => [n.id, n]))),
        mode: MODELE.mode, ouverture: OUVERTURE_A, frontiere: frontiereDeValidation(valides(lu2)), aujourdhui: AUJOURDHUI, plan: PLAN_DES_SORTIES, lignesDesSorties: [], dotationsDuBien: lu2.brouillon.filter((x) => x.immobilisation_id === bien.id),
      })
      const lignes = ecrituresAEnvoyer(etat)
      const i = lignes === null ? { ok: false, refus: `ne se compose pas (${JSON.stringify(etat).slice(0, 200)})` } : await rpc('ecrire_sortie_d_immobilisation', { p_sortie_id: sortie.id, p_ecritures: lignes })
      attendu('A10. l’écriture de la sortie (ecrire_sortie_d_immobilisation)', i.ok, i.refus, lignes ? lignes.map((l) => `${l.compte} ${l.sens === 'debit' ? 'D' : 'C'} ${Number(l.montant).toFixed(2)}`).join(', ') : '')
    }
  }
}
{
  const r = await ecrireLesDotations(A, 2026)
  attendu('A11. « Écrire les dotations » de 2026 (le mobilier, rien ; l’échographe sorti, dans l’écriture de la sortie)', r.refus.length === 0, r.refus.join(' ; '), `${r.ecrites} écrite(s)`)
  // À la main : la dotation de l'échographe du 01/01 à la veille de la sortie (14/09 : 254 jours de 30/360) sur les 900 jours restants
  // au 01/01/2025 ; la plus-value : prix − (valeur − 2 400 − 1 440 − cette dotation), entière à court terme (sous les amortissements).
  const dot2026 = Math.floor((2 * 360000 * (360 + 254) + 900) / (2 * 900)) - Math.floor((2 * 360000 * 360 + 900) / (2 * 900))
  const vnc = 600000 - 240000 - 144000 - dot2026
  const cb = 400000 - vnc
  const e = await ecran(A, 2026)
  const ch = C(e.valeurs.get('CH') ?? 0)
  const cbLu = C(e.valeurs.get('CB') ?? 0)
  attendu('A12. CH de la 2035 de 2026 égal à la main (la dotation jusqu’à la veille de la cession)', ch === dot2026, `la 2035 dit ${euros(ch)}, la main ${euros(dot2026)}`, `CH ${euros(ch)}`)
  attendu('A12. CB de la 2035 de 2026 : la plus-value à court terme égale à la main', cbLu === cb, `la 2035 dit ${euros(cbLu)}, la main ${euros(cb)} (VNC ${euros(vnc)})`, `CB ${euros(cbLu)}`)
  attendu('A12. AA de 2026 : le prix de cession hors des recettes', C(e.valeurs.get('AA') ?? 0) === 3600000, `AA ${e.valeurs.get('AA')}`)
  console.log(`  la 2035 de 2026 : ${['AA', 'AG', 'BG', 'CB', 'CH', 'CK', 'CL', 'CP', 'CR'].map((k) => `${k} ${e.valeurs.get(k) ?? 0}`).join(', ')} ; ${dire(e)}`)
  const { e: ev, i } = await valider(A, 2026, `BIEN REPRIS ${RUN}`)
  if (ev.etat.validable !== i.ok) verdict('A13. la validation de 2026', 'DÉFAUT', `l’écran dit ${dire(ev)}, la base ${i.ok ? 'valide' : `refuse (« ${i.refus} »)`}`)
  else attendu('A13. la validation de 2026 (l’écran et la base d’accord)', i.ok, `${dire(ev)} ; ${i.refus}`)
  direLesBloquants(ev)
  jugerLeFec('A13. le FEC de 2026 jugé par outils/fec/controleur.mjs', A, 2026)
  const lu = lire(A)
  attendu('A13. le 512000 au relevé du 31/12/2026', soldeAu(lu, PLAN.banque, 2026) === C(FIN_2026_A), `512 ${euros(soldeAu(lu, PLAN.banque, 2026))}, relevé ${FIN_2026_A}`)
  attendu('A13. le 215400 et le 281540 soldés par la sortie', soldeAu(lu, '215400', 2026) === 0 && soldeAu(lu, '281540', 2026) === 0, `215400 ${euros(soldeAu(lu, '215400', 2026))}, 281540 ${euros(soldeAu(lu, '281540', 2026))}`)
}
// Variante : un bien repris dans un dossier sans balance reprise.
{
  const A2 = await nouveauDossier('SANS BALANCE', '2012-09-01')
  const nat = nouvelId(3)
  await poche.from('natures_immobilisation').insert({ id: nat, dossier_id: A2, libelle: 'Matériel médical', duree_annees_defaut: 5, ordre: 1, compte_immobilisation: '215400' })
  const r = await ajouterUnBienRepris(A2, null, { libelle: 'Échographe sans balance', natureId: nat, valeur: '6000', dateAcquisition: '2022-07-01', dateMiseEnService: '2022-07-01', duree: '5', cumulRepris: '' })
  // L'écran refuse ; la base accepte l'insertion d'un bien sans pièce, mais la validation le retient (immos-sans-justificatif) et une
  // dotation d'un bien au cumul repris se refuse sans balance reprise (22023) : la règle tient au plus tard à la validation.
  if (r.dit !== null && r.i.ok) {
    const e = await ecran(A2, 2025)
    const retenu = bloquants(e).some((p) => p.id === 'immos-sans-justificatif')
    verdict('A14. un bien repris sans balance reprise : l’écran le refuse, la base l’insère, la validation le retient', retenu ? 'DIT' : 'DÉFAUT',
      retenu ? `« ${r.dit} » ; à la validation : immos-sans-justificatif` : `la base l’accepte et rien ne le retient (${dire(e)})`)
  } else confronter('A14. un bien repris sans balance reprise', r.dit, r.i, true)
}
}

// ══ D. LE BIEN REPRIS ET SA FACTURE, PAYÉE APRÈS L'OUVERTURE (BIENREPRIS-Q1 (C), LA PRÉPARÉE N° 131) ════════════════════════════
async function detteReprise() {
  const d = await nouveauDossier('DETTE REPRISE', '2012-09-01')
  const nature = nouvelId(3)
  brancherLaPoche(adresse!, CHEF)
  {
    const { error } = await poche.from('natures_immobilisation').insert({ id: nature, dossier_id: d, libelle: 'Mobilier', duree_annees_defaut: 10, ordre: 1, compte_immobilisation: '218400' })
    if (error) throw new Error(`la nature : ${error.code} ${error.message}`)
  }
  // La balance de l'ancien logiciel au 31/12/2024 : le mobilier livré le 15/12/2024, sa facture due au 404000 ; la banque.
  const balance = (dette: number) => ['Compte;Libellé;Débit;Crédit', '218400;Mobilier;1200,00;', `404000;Fournisseurs d’immobilisations;;${dette},00`,
    '512000;Banque;8000,00;', `108000;Compte de l’exploitant;;${9200 - dette},00`].join('\n')
  const DETTE = PLAN.fournisseurs_immobilisations
  {
    const i = await reprendreLaBalance(d, balance(1200))
    attendu(`D1. la balance reprise au 01/01/2025, la facture du mobilier due au ${DETTE} (1 200 €)`, i.ok, i.refus)
  }
  const principal = (await ficheCreer(d, { libelle: 'Compte courant', ouvertLe: '2012-09-01' })).id!
  // La facture, déposée et validée ; le bien inscrit AVEC elle (les colonnes de « Enregistrer » d'Immobilisations), mis en service
  // le 02/01/2025 (la fiche du bien) : acquis avant l'ouverture, il est repris, et sa facture n'écrit rien.
  const [facture] = await deposer(d, [{ date: '2024-12-15', tiers: 'Mobilier SA', ttc: 1200, code: 'achats_fournisseurs' }])
  {
    const { error } = await poche.from('immobilisations').insert({ id: nouvelId(4), dossier_id: d, piece_id: facture, nature_id: nature, libelle: 'Mobilier SA',
      valeur: 1200, date_acquisition: '2024-12-15', date_mise_en_service: '2025-01-02', duree_annees: 10 })
    attendu('D2. le mobilier inscrit au registre avec sa facture du 15/12/2024 (acquis avant l’ouverture : repris)', !error, error ? `${error.code} ${error.message}` : '')
  }
  // L'année du praticien (celle du parcours A, ses gestes sous le chef) : une recette, le loyer (sa pièce) et les frais chaque mois, et
  // le prélèvement du mobilier le 20/01/2025.
  const ops: OperationDuFichier[] = [{ date: '2025-01-20', libelle: 'PRLV MOBILIER SA', montant: -1200 }]
  for (let m = 1; m <= 12; m++) {
    ops.push({ date: `2025-${deux(m)}-05`, libelle: `VIR CPAM HONORAIRES ${deux(m)}`, montant: 3000 })
    ops.push({ date: `2025-${deux(m)}-10`, libelle: `PRLV LOYER CABINET ${deux(m)}`, montant: -800 })
    ops.push({ date: `2025-${deux(m)}-28`, libelle: 'FRAIS TENUE DE COMPTE', montant: -8 })
  }
  const fin = Math.round((8000 + ops.reduce((t, o) => t + o.montant, 0)) * 100) / 100
  {
    const im = await importer(d, `releve-2025-dette-${RUN}.csv`, csvCaisseEpargne({ du: '2025-01-01', au: '2025-12-31', soldeDebut: 8000, soldeFin: fin, operations: ops }), principal)
    attendu(`D3. le relevé de 2025 importé (CSV, ${ops.length} opérations), contrôlé`, im.erreur === null && im.lecture.refus === null, im.erreur ?? '')
    const loyers = await deposer(d, Array.from({ length: 12 }, (_, i) => ({ date: `2025-${deux(i + 1)}-01`, tiers: 'SCI Les Tilleuls', ttc: 800, code: 'loyer' })))
    const lu = lire(d)
    let refuses = 0
    for (let m = 1; m <= 12; m++) {
      const l = lu.lignes.find((x) => x.libelle === `PRLV LOYER CABINET ${deux(m)}`)
      if (!l || !(await associer(l.id, loyers[m - 1])).ok) refuses++
    }
    attendu('D3. « Associer » les douze loyers de 2025', refuses === 0, `${refuses} refus`)
    attendu('D3. le classement des recettes et des frais de 2025', (await classerLesLibres(d, 'D3')) === 0, 'des refus')
    const g = await generer(d)
    attendu('D3. « Générer » les loyers de 2025', g.ok, g.refus, `${g.lignes} ligne(s)`)
  }
  const prlv = lire(d).lignes.find((l) => l.libelle === 'PRLV MOBILIER SA')
  if (!prlv) { verdict('D3. le prélèvement du 20/01/2025', 'DÉFAUT', 'absent du relevé importé'); return }
  attendu('D3. « Associer » le prélèvement du 20/01/2025 à la facture du mobilier', (await associer(prlv.id, facture)).ok, 'refusé')
  {
    const r = await ecrireLesDotations(d, 2025)
    attendu('D3. « Écrire les dotations » de 2025 (le mobilier, du 02/01/2025)', r.refus.length === 0 && r.ecrites === 1, r.refus.join(' ; '), `${r.ecrites} écrite(s)`)
  }
  const nom = `DETTE REPRISE ${RUN}`
  // La validation sans l'écriture du paiement : retenue par l'écran (le geste s'offre : bloquant) et par le filet de la 131.
  const avant = await ecran(d, 2025)
  {
    const retenu = bloquants(avant).find((p) => p.id === 'biens-repris-payes-apres-l-ouverture-retenus')
    const { i } = await valider(d, 2025, nom, true)
    const motsDeLaBase = "L'exercice 2025 porte le mouvement du 20/01/2025 (1200,00 €), rapproché de la facture d'un bien acquis avant l'ouverture du dossier, sans l'écriture du paiement de sa dette reprise"
    verdict('D4. la validation de 2025 sans l’écriture du paiement de la dette reprise', retenu && !i.ok && i.refus.includes(motsDeLaBase) ? 'REFUSÉ' : 'DÉFAUT',
      `écran ${retenu ? `« ${retenu.message.slice(0, 120)}… »` : dire(avant)} ; base « ${i.ok ? 'VALIDE' : i.refus.slice(0, 200)} »`)
  }
  // « Écrire le paiement de la dette reprise » (FicheMouvement, BanqueTab.tsx) : ce que la fiche lit, compose et dit avant le clic.
  async function ecrireLePaiement(geste: string): Promise<boolean> {
    brancherLaPoche(adresse!, CHEF)
    const lecture = await lireLaDetteReprise(d)
    const lu = lire(d)
    const m = lu.lignes.find((l) => l.id === prlv!.id)!
    const g = gesteDuPaiementDeLaDetteReprise({ lecture, mouvement: m, dette: DETTE, banque: planDe(lu, m).banque })
    if (g?.etat !== 'offert') { verdict(geste, 'DÉFAUT', `le geste ne s’offre pas : ${JSON.stringify(g).slice(0, 300)}`); return false }
    const i = await rpc('ecrire_paiement_de_la_dette_reprise', { p_ligne_bancaire_id: m.id, p_ecritures: g.ecriture })
    confronter(geste, g.refus, i, false)
    const lignes = lire(d).brouillon.filter((e) => e.ligne_bancaire_id === m.id)
    const justes = lignes.length === 2 && lignes.every((e) => e.piece_id === facture && e.date === '2025-01-20' && C(e.montant) === 120000)
      && lignes.some((e) => e.compte === DETTE && e.sens === 'debit') && lignes.some((e) => e.compte === PLAN.banque && e.sens === 'credit')
    attendu(`${geste} : en base, ${DETTE} D 1 200 face au ${PLAN.banque} C 1 200, sous la facture`, i.ok && justes, lignes.map((e) => `${e.compte} ${e.sens} ${e.montant}`).join(' ; '))
    return i.ok && justes
  }
  if (!(await ecrireLePaiement('D5. « Écrire le paiement de la dette reprise » (1 200 €)'))) return
  // « Annuler le rapprochement » (BanqueTab.tsx, `remettreATraiter`) : le mouvement remis à traiter, les lignes de la pièce sur ce
  // mouvement retirées — le paiement de la dette reprise avec elles ; puis « Associer » de nouveau, et le geste le réécrit.
  {
    brancherLaPoche(adresse!, CHEF)
    const { data: remis, error } = await poche.from('lignes_bancaires').update({ statut: 'non_rapprochee', piece_id: null, prelevement_personnel: false })
      .eq('id', prlv.id).eq('statut', 'rapprochee').eq('piece_id', facture).select('id').maybeSingle()
    if (error || !remis) { verdict('D6. « Annuler le rapprochement »', 'DÉFAUT', error ? `${error.code} ${error.message}` : 'aucune ligne'); return }
    const lu = lire(d)
    await retirerContrepartieBanque(prlv.id, facture, lu.pieces.find((p) => p.id === facture) ?? null, MODELE, banquesDe(lu))
    const restent = lire(d).brouillon.filter((e) => e.ligne_bancaire_id === prlv.id).length
    attendu('D6. « Annuler le rapprochement » retire le paiement de la dette reprise avec lui', restent === 0, `${restent} ligne(s) restée(s)`)
    attendu('D6. « Associer » de nouveau', (await associer(prlv.id, facture)).ok, 'refusé')
    if (!(await ecrireLePaiement('D6. le paiement réécrit par le geste'))) return
  }
  // La balance reprise retirée (la carte de la balance) et redéposée sous une dette de 600 € : le payé (1 200 €) sort de la dette, et
  // la borne du geste ne le voit plus — la validation, si (la borne rejugée au 31 décembre, l'écran et le filet).
  async function redeposer(dette: number): Promise<boolean> {
    brancherLaPoche(adresse!, CHEF)
    // Le geste de la carte (BalanceCard.tsx, « Retirer la balance ») : ses lignes retirées, comptées par les lignes rendues — la
    // poche ne rend pas le `count` d'une suppression (son `delete()` ne prend rien), ce que la carte lit en production.
    const retrait = await poche.from('a_nouveaux').delete().eq('dossier_id', d).select('id')
    const retirees = ((retrait.data ?? []) as { id: string }[]).length
    const i = await reprendreLaBalance(d, balance(dette))
    attendu(`D7. la balance reprise retirée puis redéposée, la dette à ${dette} €`, !retrait.error && retirees > 0 && i.ok,
      `${retrait.error ? `${retrait.error.code} ${retrait.error.message}` : `${retirees} retirée(s)`} ; ${i.refus}`)
    return !retrait.error && retirees > 0 && i.ok
  }
  if (!(await redeposer(600))) return
  {
    const e = await ecran(d, 2025)
    const retenu = bloquants(e).find((p) => p.id === 'paiements-hors-de-la-dette-reprise')
    const { i } = await valider(d, 2025, nom, true)
    const motsDeLaBase = `L'exercice 2025 porte, au 31/12/2025, des paiements de la dette reprise au compte ${DETTE} pour 1200,00 €, hors de la dette que la balance reprise y porte (600,00 €)`
    // Les mêmes mots : le refus de la base tel que l'écran le dirait (`messageErreur`, ses montants au format de l'écran), contre le
    // préalable sans les onglets qu'il nomme.
    const dirait = i.ok ? '' : messageErreur({ code: '23514', message: i.refus.replace(/^23514 /, '') }, '')
    const memesMots = retenu !== undefined && dirait === retenu.message.replace(' (Informations)', '').replace(' (Banque)', '')
    verdict('D7. la validation de 2025, le payé (1 200 €) hors de la dette reprise (600 €) : la borne rejugée, aux mêmes mots',
      retenu && !i.ok && i.refus.includes(motsDeLaBase) && memesMots ? 'REFUSÉ' : 'DÉFAUT',
      `écran ${retenu ? `« ${retenu.message} »` : dire(e)} ; base « ${i.ok ? 'VALIDE' : dirait} »`)
  }
  if (!(await redeposer(1200))) return
  // La validation de 2025, acceptée des deux côtés ; la 2035 celle d'avant le paiement ; le FEC ; l'ouverture de 2026.
  {
    const { e, i } = await valider(d, 2025, nom)
    if (e.etat.validable !== i.ok) verdict('D8. la validation de 2025', 'DÉFAUT', `l’écran dit ${dire(e)}, la base ${i.ok ? 'valide' : `refuse (« ${i.refus} »)`}`)
    else attendu('D8. la validation de 2025 (l’écran et la base d’accord)', i.ok, `${dire(e)} ; ${i.refus}`)
    direLesBloquants(e)
    const cases = [...new Set([...avant.valeurs.keys(), ...e.valeurs.keys()])].sort()
    const changees = cases.filter((k) => C(avant.valeurs.get(k) ?? 0) !== C(e.valeurs.get(k) ?? 0))
    attendu('D8. la 2035 de 2025 la même qu’avant le paiement (aucune case ne bouge)', changees.length === 0, changees.map((k) => `${k} ${avant.valeurs.get(k) ?? 0} → ${e.valeurs.get(k) ?? 0}`).join(', '),
      `CH ${e.valeurs.get('CH') ?? 0}, ${cases.length} cases`)
    if (!i.ok) return
    jugerLeFec('D8. le FEC de 2025 jugé par outils/fec/controleur.mjs', d, 2025)
    const f = fecDe(d, 2025)
    const auPaiement = (f?.fec ?? '').split('\r\n').map((l) => l.split('\t')).filter((r) => r[4] === DETTE && r[3] === '20250120')
    attendu(`D8. au FEC, le paiement au journal de banque, en opération de bilan, réglé le 20/01/2025`,
      auPaiement.length === 1 && auPaiement[0][0] === 'BQ' && auPaiement[0][18] === '20250120' && auPaiement[0][20] === 'Opération de bilan',
      auPaiement.map((r) => r.join('|')).join(' ; ').slice(0, 300))
    const lu = lire(d)
    const reporte = (compte: string) => lu.soldesReportes.filter((s) => s.compte === compte && s.date === '2026-01-01').reduce((t, s) => t + (s.sens === 'debit' ? 1 : -1) * C(s.montant), 0)
    attendu(`D8. l’ouverture de 2026 : le ${DETTE} soldé, le ${PLAN.banque} au relevé du 31/12/2025`, reporte(DETTE) === 0 && reporte(PLAN.banque) === C(fin),
      `${DETTE} ${euros(reporte(DETTE))}, ${PLAN.banque} ${euros(reporte(PLAN.banque))}, relevé ${fin}`)
  }
}
if (joue('D')) {
  console.log('\n══ D. LE BIEN REPRIS ET SA FACTURE, PAYÉE APRÈS L’OUVERTURE (BIENREPRIS-Q1 (C), LA PRÉPARÉE N° 131)')
  if (requete(`select to_regprocedure('public.ecrire_paiement_de_la_dette_reprise(uuid, jsonb)') is not null`) !== 't') {
    verdict('D. le paiement de la dette reprise (la préparée n° 131)', 'DIT', 'la préparée n° 131 n’est pas en base : D ne se joue pas')
  } else if (!PAIEMENT_DE_LA_DETTE_REPRISE_PREVU) {
    verdict('D. le paiement de la dette reprise (la préparée n° 131)', 'DIT', 'le drapeau baissé : lancer avec --lever=PAIEMENT_DE_LA_DETTE_REPRISE_PREVU')
  } else await detteReprise()
}

// ══ B. DEUX COMPTES BANCAIRES DÈS 2025, AU 512 PARTAGÉ ════════════════════════════════════════════════════════════════════
interface Prevus { principal: OperationDuFichier[]; second: OperationDuFichier[] }
function mouvementsDe(an: number): Prevus {
  const principal: OperationDuFichier[] = []
  const second: OperationDuFichier[] = []
  for (let m = 1; m <= 12; m++) {
    principal.push({ date: `${an}-${deux(m)}-05`, libelle: `VIR CPAM HONORAIRES ${deux(m)}`, montant: 2500 })
    second.push({ date: `${an}-${deux(m)}-15`, libelle: `PRLV ASSURANCE RCP ${deux(m)}`, montant: -90 })
  }
  principal.push({ date: `${an}-03-12`, libelle: 'CB FOURNITURES MEDICALES', montant: -120 })
  principal.push({ date: `${an}-06-10`, libelle: 'VIR VERS COMPTE EPARGNE PRO', montant: -1000 })
  second.push({ date: `${an}-06-10`, libelle: 'VIR DEPUIS COMPTE COURANT', montant: 1000 })
  return { principal, second }
}
const somme = (ops: readonly OperationDuFichier[]) => Math.round(ops.reduce((t, o) => t + o.montant * 100, 0)) / 100
/** Les pièces d'une année (les assurances du second compte, les fournitures du principal), « Associer » chacune. */
async function piecesDe(d: string, an: number, mois = 12): Promise<number> {
  const ids = await deposer(d, [...Array.from({ length: mois }, (_, i) => ({ date: `${an}-${deux(i + 1)}-02`, tiers: 'MACSF Assurance', ttc: 90, code: 'assurance' })),
    { date: `${an}-03-11`, tiers: 'Fournitures Médicales SA', ttc: 120, code: 'achats_fournisseurs' }])
  const lu = lire(d)
  let refuses = 0
  for (let m = 1; m <= mois; m++) {
    const l = lu.lignes.find((x) => x.libelle === `PRLV ASSURANCE RCP ${deux(m)}` && x.date.startsWith(String(an)))
    if (!l || !(await associer(l.id, ids[m - 1])).ok) refuses++
  }
  const f = lu.lignes.find((x) => x.libelle === 'CB FOURNITURES MEDICALES' && x.date.startsWith(String(an)))
  if (!f || !(await associer(f.id, ids[mois])).ok) refuses++
  return refuses
}
/** Le virement entre les deux comptes : la paire proposée par la fiche (`virementsInternes`), écrite au 580 par ses deux moitiés. */
async function virementInterne(d: string, an: number): Promise<Issue> {
  const lu = lire(d)
  const libres = lu.lignes.filter((l) => l.date.startsWith(String(an)))
  const analyse = virementsInternes(libres, { etat: 'lus', comptes: lu.comptes }, MODELE.plan.virements_internes, new Map(), valides(lu))
  const debit = libres.find((l) => l.libelle === 'VIR VERS COMPTE EPARGNE PRO')!
  const candidats = analyse.candidats.get(debit.id) ?? []
  if (candidats.length !== 1) return { ok: false, refus: `la fiche propose ${candidats.length} candidat(s)` }
  const e = ecritureDuVirementInterne(debit, candidats[0], MODELE, banquesDe(lu))
  if (e.cas === 'refus') return { ok: false, refus: `l’écran : ${e.refus}` }
  for (const m of e.mouvements) {
    const i = await rpc('ecrire_mouvement_compte_bilan', { p_ligne_bancaire_id: m.ligne.id, p_compte: MODELE.plan.virements_internes, p_ecritures: m.ecriture })
    if (!i.ok) return i
  }
  return { ok: true, refus: '', data: e.mouvements.map((m) => m.ecriture.map((x) => `${x.compte} ${x.sens === 'debit' ? 'D' : 'C'} ${x.montant}`).join('/')).join(' ; ') }
}
/** La validation, l'écran contre la base : le même refus aux mêmes mots, ou le même accord. */
async function validerEtConfronter(geste: string, d: string, an: number, attenduRefus: readonly string[] | null) {
  const { e, i } = await valider(d, an, `DEUX COMPTES ${RUN}`, attenduRefus !== null)
  const retenu = bloquants(e)
  direLesBloquants(e)
  if (attenduRefus === null) {
    if (e.etat.validable !== i.ok) verdict(geste, 'DÉFAUT', `l’écran dit ${dire(e)}, la base ${i.ok ? 'valide' : `refuse (« ${i.refus} »)`}`)
    else attendu(geste, i.ok, `${dire(e)} ; base « ${i.refus} »`)
    return i.ok
  }
  const p = retenu.find((x) => attenduRefus.includes(x.id) && i.refus.includes(x.message)) ?? retenu.find((x) => attenduRefus.includes(x.id))
  const auxMemesMots = p !== undefined && i.refus.includes(p.message)
  if (i.ok) verdict(geste, 'DÉFAUT', `la base VALIDE ; l’écran : ${dire(e)}`)
  else if (!p) verdict(geste, 'DÉFAUT', `l’écran ne dit pas ${attenduRefus.join(' ni ')} (${dire(e)}) ; la base refuse « ${i.refus} »`)
  else verdict(geste, auxMemesMots ? 'REFUSÉ' : 'DÉFAUT', auxMemesMots ? `${p.id} : « ${p.message} »` : `l’écran « ${p.message} », la base « ${i.refus} »`)
  return false
}
/** Le parcours d'un dossier à deux comptes. `ordre` : 'normal' (le second compte créé avant les relevés de 2025, la fiche proposant son
 *  512 propre depuis 2026) ; 'tardif' (créé « depuis 2027 », les relevés de 2025 importés, puis la fiche essaie 2026 : la date d'un compte
 *  qui porte des mouvements ne change plus) ; 'clos' (le second clos le 30/06/2025). */
async function deuxComptes(etiquette: string, ordre: 'normal' | 'tardif' | 'clos' | 'retrait') {
  console.log(`\n══ ${etiquette}`)
  const d = await nouveauDossier(`DEUX COMPTES ${ordre.toUpperCase()}`, '2018-01-01')
  // Les deux comptes au 31/12/2024 : 5 000 € et 2 000 € — la balance reprise porte leur somme au 512 du principal.
  const i0 = await reprendreLaBalance(d, ['Compte;Libellé;Débit;Crédit', '512000;Banque;7000,00;', '108000;Compte de l’exploitant;;7000,00'].join('\n'))
  attendu(`${etiquette} 1. la balance reprise (512000 : 7 000 €, les deux comptes)`, i0.ok, i0.refus)
  const P = (await ficheCreer(d, { libelle: 'Compte courant', ouvertLe: '2018-01-01' })).id!
  const creation = await ficheCreer(d, { libelle: 'Compte épargne pro', ouvertLe: '2021-05-03', depuis: ordre === 'tardif' ? '2027' : undefined, closLe: ordre === 'clos' ? '2025-06-30' : undefined })
  if (creation.id === null) { verdict(`${etiquette} 1. le second compte par la fiche`, 'DÉFAUT', creation.dit ?? creation.i.refus); return }
  const S = creation.id
  const compteS = lire(d).comptes.find((c) => c.id === S)!
  attendu(`${etiquette} 1. le second compte par la fiche (${compteS.compte}, propre depuis ${compteS.compte_propre_depuis}${compteS.clos_le ? `, clos le ${compteS.clos_le}` : ''})`, true, '')
  // 2025 : les relevés. Le second compte arrêté au 30/12 d'abord (un compte clos : au 30/06, son solde viré au principal).
  const p25 = mouvementsDe(2025)
  if (ordre === 'clos') {
    p25.second = p25.second.filter((o) => o.date <= '2025-06-30')
    const reste = Math.round((2000 + somme(p25.second)) * 100) / 100
    p25.second.push({ date: '2025-06-30', libelle: 'VIR CLOTURE COMPTE EPARGNE', montant: -reste })
    p25.principal.push({ date: '2025-06-30', libelle: 'VIR CLOTURE COMPTE EPARGNE RECU', montant: reste })
  }
  const finP25 = Math.round((5000 + somme(p25.principal)) * 100) / 100
  const imP = await importer(d, `principal-2025-${RUN}.csv`, csvCaisseEpargne({ du: '2025-01-01', au: '2025-12-31', soldeDebut: 5000, soldeFin: finP25, operations: p25.principal }), P)
  attendu(`${etiquette} 2. le relevé 2025 du principal importé (CSV)`, imP.erreur === null, imP.erreur ?? '')
  const au = ordre === 'clos' ? '2025-06-30' : '2025-12-30'
  const finS1 = Math.round((2000 + somme(p25.second)) * 100) / 100
  const imS = await importer(d, `second-2025-${RUN}.csv`, csvCaisseEpargne({ du: '2025-01-01', au, soldeDebut: 2000, soldeFin: finS1, operations: p25.second }), S)
  attendu(`${etiquette} 2. le relevé 2025 du second compte importé jusqu’au ${au} (CSV)`, imS.erreur === null, imS.erreur ?? '')
  attendu(`${etiquette} 3. « Associer » les pièces de 2025 (une par mois relevé du second compte, une par le principal)`, (await piecesDe(d, 2025, ordre === 'clos' ? 6 : 12)) === 0, 'des refus')
  if (ordre === 'clos') {
    // Les deux moitiés de la clôture : un virement entre comptes, comme celui de juin.
    const lu = lire(d)
    const debit = lu.lignes.find((l) => l.libelle === 'VIR CLOTURE COMPTE EPARGNE')!
    const analyse = virementsInternes(lu.lignes, { etat: 'lus', comptes: lu.comptes }, MODELE.plan.virements_internes, new Map(), valides(lu))
    const c = analyse.candidats.get(debit.id) ?? []
    const e = c.length === 1 ? ecritureDuVirementInterne(debit, c[0], MODELE, banquesDe(lu)) : null
    let ok = e !== null && e.cas === 'ecrire'
    if (e && e.cas === 'ecrire') for (const m of e.mouvements) ok = ok && (await rpc('ecrire_mouvement_compte_bilan', { p_ligne_bancaire_id: m.ligne.id, p_compte: MODELE.plan.virements_internes, p_ecritures: m.ecriture })).ok
    attendu(`${etiquette} 3. le solde du compte clos viré au principal, écrit au 580`, ok, `${c.length} candidat(s)`)
  }
  const v = await virementInterne(d, 2025)
  attendu(`${etiquette} 3. le virement du 10/06/2025 entre les deux comptes, ses deux moitiés au 580 (le 512 partagé)`, v.ok, v.refus, String(v.data ?? ''))
  attendu(`${etiquette} 3. le classement des recettes de 2025`, (await classerLesLibres(d, `${etiquette} 2025`)) === 0, 'des refus')
  const g = await generer(d)
  attendu(`${etiquette} 3. « Générer » 2025 (les pièces des deux comptes au 512000)`, g.ok && lire(d).brouillon.filter((x) => x.piece_id && x.compte.startsWith('512') && x.compte !== PLAN.banque && x.date < '2026-01-01').length === 0, g.refus, `${g.lignes} ligne(s)`)
  // La validation de 2025 : retenue tant que le relevé du second compte ne dit pas son solde au 31/12 ; puis le relevé du 31/12.
  let finS = finS1
  if (ordre !== 'clos') {
    await validerEtConfronter(`${etiquette} 4. la validation de 2025, le second compte relevé jusqu’au 30/12 seulement`, d, 2025, ['banque-partagee-retenue', 'ouverture-suivante-retenue'])
    const dernier = [{ date: '2025-12-31', libelle: 'FRAIS TENUE DE COMPTE', montant: -2 }]
    finS = Math.round((finS1 - 2) * 100) / 100
    const im31 = await importer(d, `second-2025-12-31-${RUN}.csv`, csvCaisseEpargne({ du: '2025-12-31', au: '2025-12-31', soldeDebut: finS1, soldeFin: finS, operations: dernier }), S)
    attendu(`${etiquette} 4. le relevé du 31/12/2025 du second compte importé`, im31.erreur === null, im31.erreur ?? '')
    // Un relevé d'un seul jour : ses deux soldes de période au même jour (la correction de lib/importReleve.ts du 25/12/2026).
    const k = im31.lecture.refus === null ? im31.lecture.controle : null
    attendu(`${etiquette} 4. le relevé d’un seul jour boucle (le solde de début ouvre, celui de fin clôt)`, k !== null && k.coherent && C(k.soldeInitial) === C(finS1),
      k ? `ouverture ${k.soldeInitial}, clôture ${k.soldeFinal}, écart ${k.ecart}` : 'aucun contrôle')
    await classerLesLibres(d, `${etiquette} 31/12`)
  }
  const ok25 = await validerEtConfronter(`${etiquette} 5. la validation de 2025`, d, 2025, null)
  if (!ok25) return
  jugerLeFec(`${etiquette} 5. le FEC de 2025 jugé par outils/fec/controleur.mjs`, d, 2025)
  {
    const lu = lire(d)
    const reporte = lu.soldesReportes.filter((s) => s.compte === PLAN.banque && s.date === '2026-01-01').reduce((t, s) => t + (s.sens === 'debit' ? 1 : -1) * C(s.montant), 0)
    attendu(`${etiquette} 5. le 512000 reporté en 2026 égal à la somme des deux relevés du 31/12/2025`, reporte === C(finP25) + (ordre === 'clos' ? 0 : C(finS)), `reporté ${euros(reporte)}, relevés ${finP25} + ${ordre === 'clos' ? 0 : finS}`)
  }
  if (ordre === 'clos') return
  // L'ordre tardif : la fiche essaie de passer le second compte au 512 propre depuis 2026, ses relevés de 2025 importés et l'exercice
  // validé ; l'écran le refuse (la date d'un compte qui porte des mouvements ne change plus), et la base, à qui l'on envoie la ligne
  // telle que la fiche l'aurait écrite, doit le refuser aussi. Le parcours s'arrête là : le compte reste au 512000 jusqu'en 2027.
  if (ordre === 'tardif') {
    const m = await ficheModifier(d, S, { depuis: '2026' })
    brancherLaPoche(adresse!, CHEF)
    const { data, error } = await poche.from('comptes_bancaires').update({ compte_propre_depuis: '2026-01-01' }).eq('id', S).select('id').maybeSingle()
    const base: Issue = error ? issueDe(error as never) : data ? { ok: true, refus: '' } : { ok: false, refus: 'aucune ligne écrite (la RLS ?)' }
    confronter(`${etiquette} 6. la fiche passe le second compte au 512 propre depuis 2026 après ses relevés de 2025 et la validation`, m.dit, base, true)
    return
  }
  // L'ouverture éclatée de 2026 (la carte de l'onglet Écritures), puis son clic.
  {
    const lu = lire(d)
    const carte = carteDeLEclatement({
      dossierId: d, annee: 2026, lecture: { dossierId: d, etat: 'lue', comptes: { etat: 'lus', comptes: lu.comptes }, lignes: lu.lignes, controles: lu.controles },
      motifs: [], role: PLAN.banque, reprise: lu.aNouveaux, reportes: lu.soldesReportes, anneesValidees: valides(lu), brouillon: lu.brouillon,
    })
    if (carte.etat !== 'lue' || !eclatementAFaire(carte.eclatement) || carte.fige) verdict(`${etiquette} 7. l’ouverture éclatée de 2026`, 'DÉFAUT', `la carte : ${JSON.stringify(carte).slice(0, 300)}`)
    else {
      const i = await rpc('ecrire_ouverture_eclatee', argumentsDeLEclatement(d, 2026, carte.eclatement))
      const lignes = carte.eclatement.etat === 'a_retirer' ? [] : carte.eclatement.lignes
      const auS = lignes.find((l) => l.compte === compteS.compte)
      attendu(`${etiquette} 7. l’ouverture éclatée de 2026 (ecrire_ouverture_eclatee) : le ${compteS.compte} ouvert au relevé du 31/12/2025`, i.ok && auS !== undefined && C(auS.montant) === C(finS),
        i.refus || `${lignes.map((l) => `${l.compte} ${l.sens} ${l.montant}`).join(', ')}`, lignes.map((l) => `${l.compte} ${l.sens === 'debit' ? 'D' : 'C'} ${l.montant}`).join(', '))
    }
  }
  // 2026 : le principal en OFX (enchaîné au relevé contrôlé du 31/12/2025), le second en CSV ; les pièces du second au 512 propre.
  const p26 = mouvementsDe(2026)
  // B4 : des frais au 28/06 sur le second compte, que son relevé de juillet (du 25/06) reprend — le relevé qui tient grâce à juin.
  if (ordre === 'retrait') p26.second.push({ date: '2026-06-28', libelle: 'FRAIS TENUE DE COMPTE 06', montant: -2 })
  const finP26 = Math.round((finP25 + somme(p26.principal)) * 100) / 100
  const finS26 = Math.round((finS + somme(p26.second)) * 100) / 100
  if (ordre === 'retrait') {
    if (!(await anneeAvecUnRetrait(etiquette, d, P, S, compteS.libelle, { principal: finP25, second: finS }, p26))) return
  } else {
  const imO = await importer(d, `principal-2026-${RUN}.ofx`, ofxSgml({ du: '2026-01-01', au: '2026-12-31', soldeFin: finP26, acctid: '00012345678', operations: p26.principal, serveur: '2027-01-04' }), P)
  attendu(`${etiquette} 8. le relevé 2026 du principal importé (OFX, contrôlé par l’enchaînement)`, imO.erreur === null && imO.lecture.refus === null && imO.lecture.controle !== null, imO.erreur ?? 'sans contrôle')
  const imS6 = await importer(d, `second-2026-${RUN}.csv`, csvCaisseEpargne({ du: '2026-01-01', au: '2026-12-31', soldeDebut: finS, soldeFin: finS26, operations: p26.second }), S)
  attendu(`${etiquette} 8. le relevé 2026 du second compte importé (CSV)`, imS6.erreur === null, imS6.erreur ?? '')
  attendu(`${etiquette} 8. « Associer » les pièces de 2026`, (await piecesDe(d, 2026)) === 0, 'des refus')
  const v6 = await virementInterne(d, 2026)
  attendu(`${etiquette} 8. le virement du 10/06/2026 : une moitié au 512000, l’autre au ${compteS.compte}`, v6.ok && String(v6.data).includes(compteS.compte!), v6.refus || String(v6.data), String(v6.data ?? ''))
  attendu(`${etiquette} 8. le classement des recettes de 2026`, (await classerLesLibres(d, `${etiquette} 2026`)) === 0, 'des refus')
  }
  const g6 = await generer(d)
  const auPropre = lire(d).brouillon.filter((x) => x.piece_id && x.compte === compteS.compte && x.date >= '2026-01-01').length
  attendu(`${etiquette} 9. « Générer » 2026 : les douze pièces du second compte au ${compteS.compte} (la 76)`, g6.ok && auPropre === 12, g6.refus || `${auPropre} ligne(s) au ${compteS.compte}`, `${g6.lignes} ligne(s)`)
  {
    const lu = lire(d)
    const balance = calculerBalance(lu.brouillon.filter((e) => e.date >= '2026-01-01' && e.date <= '2026-12-31'), lu.categories, ouvertureDeLExercice(lu.aNouveaux, lu.soldesReportes, 2026))
    const solde = (compte: string) => { const b = balance.find((x) => x.compte === compte); return b ? C(b.solde) : 0 }
    attendu(`${etiquette} 9. la balance de 2026 : le 512000 au relevé du principal, le ${compteS.compte} au relevé du second (31/12/2026)`, solde(PLAN.banque) === C(finP26) && solde(compteS.compte!) === C(finS26),
      `512000 ${euros(solde(PLAN.banque))} / ${finP26}, ${compteS.compte} ${euros(solde(compteS.compte!))} / ${finS26}`)
  }
  const ok26 = await validerEtConfronter(`${etiquette} 10. la validation de 2026 (sous l’horloge de 2027)`, d, 2026, null)
  if (ok26) jugerLeFec(`${etiquette} 10. le FEC de 2026 jugé par outils/fec/controleur.mjs`, d, 2026)
  if ((ordre !== 'normal' && ordre !== 'retrait') || !ok26) return
  // La sauvegarde, la suppression, la restauration : le dossier revenu table par table (la balance et les empreintes).
  const balance = () => requete(`select coalesce(string_agg(compte || ' ' || d || ' ' || c, '; ' order by compte), '') from (select compte, trim_scale(sum(case when sens = 'debit' then montant else 0 end))::text d, trim_scale(sum(case when sens = 'credit' then montant else 0 end))::text c from ecritures_brouillon where dossier_id = '${d}' group by 1) b`)
  const empreintes = () => requete(`select coalesce(string_agg(annee || ':' || empreinte, ',' order by annee), '') from exercices_valides where dossier_id = '${d}'`)
  // La trace des imports retirés (la 128) : au plan de sauvegarde sous `RETRAIT_D_UN_IMPORT_PREVU` seul ; sans lui, elle part avec
  // le dossier et ne revient pas — ce que la production ferait si la 128 était collée sans le drapeau. Deux retraits du même fichier
  // (B4 puis B4 bis, la 128 par lot) : l'ordre se tient à l'instant du retrait, puis à la clé, jamais à l'ordre physique.
  const traces = () => ordre !== 'retrait' ? '' : requete(`select coalesce(string_agg(source_fichier || '/' || compte_bancaire_id || '/' || mouvements || '/' || retire_par || '/' || retire_le, ',' order by source_fichier, retire_le, id), '') from retraits_d_imports_de_releve where dossier_id = '${d}'`)
  const tracesAvant = traces()
  const avant = { balance: balance(), empreintes: empreintes(), comptes: requete(`select string_agg(coalesce(compte, '—') || '/' || coalesce(compte_propre_depuis::text, '—'), ',' order by principal desc, compte) from comptes_bancaires where dossier_id = '${d}'`) }
  try {
    brancherLaPoche(adresse!, CHEF)
    const sauvegarde = await exporterDossier(d, 'chef_ou_super_administrateur')
    for (const a of [2025, 2026]) {
      const p = await enregistrerLePaquetTelecharge({ dossierId: d, annee: a, empreinteExercice: requete(`select empreinte from exercices_valides where dossier_id = '${d}' and annee = ${a}`), empreinteDuManifeste: '0'.repeat(64), fichiers: 1, nonVerifiees: 0 })
      if (!p.ok) throw new Error(`le paquet de ${a} : ${p.message}`)
    }
    await supprimerDossierDefinitivement(d, { superAdministrateur: false, facturesNommees: [] })
    brancherLaPoche(adresse!, SUPER)
    await restaurerSauvegarde(sauvegarde)
    const ecarts = await verifierRestauration(sauvegarde)
    const apres = { balance: balance(), empreintes: empreintes(), comptes: requete(`select string_agg(coalesce(compte, '—') || '/' || coalesce(compte_propre_depuis::text, '—'), ',' order by principal desc, compte) from comptes_bancaires where dossier_id = '${d}'`) }
    attendu(`${etiquette} 11. sauvegarde, suppression, restauration : la balance, les empreintes des deux exercices et les deux comptes revenus`,
      ecarts.length === 0 && apres.balance === avant.balance && apres.empreintes === avant.empreintes && apres.comptes === avant.comptes,
      `${ecarts.length} écart(s) de verifierRestauration ; balance ${apres.balance === avant.balance ? 'égale' : 'DIFFÉRENTE'} ; empreintes ${apres.empreintes === avant.empreintes ? 'égales' : 'DIFFÉRENTES'} ; comptes ${apres.comptes} / ${avant.comptes}`)
    if (ordre === 'retrait') {
      const tracesApres = traces()
      if (RETRAIT_D_UN_IMPORT_PREVU) attendu(`${etiquette} 11. la trace du retrait revenue avec le dossier (le drapeau levé)`, tracesAvant !== '' && tracesApres === tracesAvant, `avant « ${tracesAvant} », après « ${tracesApres} »`, tracesApres)
      else verdict(`${etiquette} 11. la trace du retrait, le drapeau baissé`, tracesApres === '' ? 'DIT' : 'DÉFAUT', `hors du plan de sauvegarde : avant « ${tracesAvant} », après « ${tracesApres || 'rien'} » (lancer avec --lever=RETRAIT_D_UN_IMPORT_PREVU)`)
    }
  } catch (e) {
    verdict(`${etiquette} 11. sauvegarde, suppression, restauration`, 'DÉFAUT', messageErreur(e, 'a levé'))
  }
}
// ══ B4. LE RETRAIT D'UN IMPORT (LA PRÉPARÉE N° 128, IMPORT-COMPTE-Q1 (A)) ═══════════════════════════════════════════════════════
/** « Retirer cet import » sur le contrôle `controleId`, comme la carte « Relevés importés » de l'onglet Banque : jugé avant le clic
 *  (`jugerLeRetrait`, ce qui cite ses mouvements lu comme au clic), puis `retirer_import_de_releve` appelée QUOI QUE DISE L'ÉCRAN —
 *  la base doit refuser ce que l'écran refuse, aux mêmes mots (l'apostrophe droite de la base à la place de la typographique).
 *  `refusAttendu` : la clé du refus de REFUS_DU_RETRAIT, ou nul (le retrait doit passer, la trace écrite). */
async function retraitConfronte(geste: string, d: string, controleId: string, refusAttendu: keyof typeof REFUS_DU_RETRAIT | null, libelleDuCompte: string) {
  const lu = lire(d)
  const k = lu.controles.find((x) => x.id === controleId)
  if (!k) { verdict(geste, 'DÉFAUT', 'le contrôle n’est plus au dossier'); return null }
  const ids = k.source_fichier === null ? [] : lu.lignes.filter((x) => x.compte_bancaire_id === k.compte_bancaire_id && x.source_fichier === k.source_fichier).map((x) => x.id)
  brancherLaPoche(adresse!, CHEF)
  const citations = await lireLesCitationsDuRetrait(d, ids)
  if (citations === null) { verdict(geste, 'DÉFAUT', 'ce qui cite les mouvements ne se lit pas en entier'); return null }
  const juge = jugerLeRetrait(importDuControle(k), { controles: lu.controles, lignes: lu.lignes, frontiere: frontiereDeValidation(valides(lu)) }, citations)
  brancherLaPoche(adresse!, CHEF)
  // Ce que l'écran a lu, quoi qu'il dise : le contrôle, son compte et son nom, sa période et le nombre de ses mouvements.
  const base = await retirerLImportDuReleve(d, juge)
  const enBase = base.error ? `${base.error.code ?? ''} ${base.error.message}` : null
  if (refusAttendu === null) {
    if (juge.refus !== null || enBase !== null) {
      verdict(geste, 'DÉFAUT', `écran « ${juge.refus ?? 'offert'} » ; base « ${enBase ?? JSON.stringify(base.data)} »`)
      return null
    }
    const apres = lire(d)
    const trace = JSON.parse(requete(`select coalesce(json_agg(json_build_object('compte', compte_bancaire_id, 'libelle', compte_libelle, 'mouvements', mouvements, 'par', retire_par, 'imports', imports, 'somme', somme_des_mouvements)), '[]') from retraits_d_imports_de_releve where dossier_id = '${d}' and source_fichier = ${lit(k.source_fichier)} and periode_debut = '${k.periode_debut}'`)) as { compte: string; libelle: string; mouvements: number; par: string; imports: number; somme: number }[]
    const parti = base.data?.mouvements === ids.length && !apres.controles.some((x) => x.id === k.id)
      && !apres.lignes.some((x) => x.compte_bancaire_id === k.compte_bancaire_id && x.source_fichier === k.source_fichier)
      && trace.length === 1 && trace[0].compte === k.compte_bancaire_id && trace[0].libelle === libelleDuCompte && trace[0].par === CHEF
      && trace[0].mouvements === ids.length && C(trace[0].somme) === juge.sommeCentimes
    console.log(`    la confirmation : « ${confirmationDuRetraitDeLImport(juge, libelleDuCompte).replaceAll('\n', ' ')} »`)
    attendu(geste, parti, `retrait ${JSON.stringify(base.data)} ; trace ${JSON.stringify(trace)}`, `écran : offert, ${juge.mouvements.length} mouvement(s) ; base : ${JSON.stringify(base.data)} ; trace ${JSON.stringify(trace)}`)
    return { k, juge }
  }
  const gabarit = new RegExp(`^${REFUS_DU_RETRAIT[refusAttendu].split('%').map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+?')}$`, 's')
  const motsDeLaBase = juge.refus?.replaceAll('’', "'") ?? null
  if (juge.refus === null) verdict(geste, 'DÉFAUT', `l’écran OFFRE le retrait ; la base « ${enBase ?? 'ACCEPTE'} »`)
  else if (enBase === null) verdict(geste, 'DÉFAUT', `l’écran refuse (« ${juge.refus} »), la base ACCEPTE`)
  else if (!gabarit.test(juge.refus)) verdict(geste, 'DÉFAUT', `l’écran refuse sous un autre motif que ${refusAttendu} : « ${juge.refus} »`)
  else if (base.error?.code !== '23514' || base.error.message !== motsDeLaBase) verdict(geste, 'DÉFAUT', `l’écran « ${juge.refus} », la base « ${enBase} »`)
  else verdict(geste, 'REFUSÉ', `${refusAttendu} : « ${juge.refus} » (base 23514, aux mêmes mots)`)
  return { k, juge }
}

/** B4, l'année 2026 : un fichier par mois et par compte (juillet du second repris du 25/06, ses frais du 28/06 reconnus au relevé de
 *  juin), les pièces associées, le virement entre comptes et les recettes classées ; puis le relevé de mai du PRINCIPAL importé sous
 *  le second compte, au milieu d'une année déjà rapprochée ; chaque refus de « Retirer cet import » provoqué par l'écran et confronté
 *  à la base ; le retrait ; le même fichier sous le bon compte, sans le renommer. Rend faux quand le parcours ne peut pas continuer. */
async function anneeAvecUnRetrait(etiquette: string, d: string, P: string, S: string, libelleS: string, debut: { principal: number; second: number }, p26: Prevus): Promise<boolean> {
  const dernierJour = (m: number) => new Date(Date.UTC(2026, m, 0)).toISOString().slice(0, 10)
  const cumul = (ops: readonly OperationDuFichier[], depart: number, garde: (o: OperationDuFichier) => boolean) => Math.round((depart + somme(ops.filter(garde))) * 100) / 100
  const fichier = (role: 'principal' | 'second', m: number, du = `2026-${deux(m)}-01`) => {
    const ops = role === 'principal' ? p26.principal : p26.second
    const depart = role === 'principal' ? debut.principal : debut.second
    const au = dernierJour(m)
    return { nom: `${role}-2026-${deux(m)}-${RUN}.csv`, octets: csvCaisseEpargne({ du, au, soldeDebut: cumul(ops, depart, (o) => o.date < du), soldeFin: cumul(ops, depart, (o) => o.date <= au), operations: ops.filter((o) => o.date >= du && o.date <= au) }) }
  }
  const controleDe = (nom: string, compte: string) => lire(d).controles.find((k) => k.source_fichier === nom && k.compte_bancaire_id === compte)
  const neTiennentPlus = () => {
    const lu = lire(d)
    const dits = relevesQuiNeTiennentPlus(lu.comptes.map((c) => ({ nom: c.libelle, lignes: lu.lignes.filter((l) => l.compte_bancaire_id === c.id), controles: lu.controles.filter((k) => k.compte_bancaire_id === c.id) })))
    return dits === null ? ['(lecture incomplète)'] : dits.map((r) => r.controle.source_fichier ?? r.controle.id).sort()
  }
  // 8. Les relevés de l'année, mois par mois, le principal sans mai.
  const fautes: string[] = []
  let doublonsDeJuillet = -1
  for (let m = 1; m <= 12; m++) {
    const f = fichier('second', m, m === 7 ? '2026-06-25' : undefined)
    const r = await importer(d, f.nom, f.octets, S)
    if (r.erreur !== null) fautes.push(`${f.nom} : ${r.erreur}`)
    if (m === 7 && r.lecture.refus === null) doublonsDeJuillet = r.lecture.doublons
  }
  attendu(`${etiquette} 8. les douze relevés de 2026 du second compte, un par mois (juillet repris du 25/06 : ses frais du 28/06 déjà au relevé de juin)`, fautes.length === 0 && doublonsDeJuillet === 1, fautes.join(' | ') || `juillet : ${doublonsDeJuillet} double(s)`)
  fautes.length = 0
  for (const m of [1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12]) {
    const f = fichier('principal', m)
    const r = await importer(d, f.nom, f.octets, P)
    if (r.erreur !== null) fautes.push(`${f.nom} : ${r.erreur}`)
  }
  attendu(`${etiquette} 8. onze relevés de 2026 du principal, un par mois (mai pas encore)`, fautes.length === 0, fautes.join(' | '))
  attendu(`${etiquette} 8. tous les relevés tiennent`, neTiennentPlus().length === 0, neTiennentPlus().join(', '))
  // 8a. Deux refus avant que l'année soit rapprochée : un relevé de 2025, validée ; juin du second, dont juillet compte les frais du 28.
  for (const nom of [`second-2025-${RUN}.csv`]) {
    const k = controleDe(nom, S)
    if (k) await retraitConfronte(`${etiquette} 8a. « Retirer cet import » sur un relevé de 2025, exercice validé`, d, k.id, 'valide', libelleS)
    else verdict(`${etiquette} 8a. le relevé de 2025`, 'DÉFAUT', 'son contrôle manque')
  }
  {
    const k = controleDe(fichier('second', 6).nom, S)!
    const r = await retraitConfronte(`${etiquette} 8a. « Retirer cet import » sur juin du second : juillet ne tiendrait plus`, d, k.id, 'unPerdu', libelleS)
    if (r && r.juge.refus !== null && !r.juge.refus.includes(fichier('second', 7).nom)) verdict(`${etiquette} 8a. le refus nomme juillet`, 'DÉFAUT', r.juge.refus)
  }
  // 8b. L'année rapprochée : les pièces de 2026, le virement de juin entre les comptes, les recettes classées.
  attendu(`${etiquette} 8b. « Associer » les pièces de 2026, mois par mois`, (await piecesDe(d, 2026)) === 0, 'des refus')
  const v6 = await virementInterne(d, 2026)
  attendu(`${etiquette} 8b. le virement du 10/06/2026 entre les deux comptes`, v6.ok, v6.refus, String(v6.data ?? ''))
  attendu(`${etiquette} 8b. le classement des recettes et des frais de 2026`, (await classerLesLibres(d, `${etiquette} 2026`)) === 0, 'des refus')
  // 8c. L'erreur : le relevé de MAI du principal importé sous le second compte. Rien ne l'arrête (un CSV ne dit pas son compte) ; ses
  // mouvements entrent dans un mois que le relevé de mai du second couvre : ni l'un ni l'autre ne tient plus.
  const mai = fichier('principal', 5)
  const faux = await importer(d, mai.nom, mai.octets, S)
  attendu(`${etiquette} 8c. le relevé de mai du principal importé sous le second compte : l’écran et la base l’acceptent`, faux.erreur === null, faux.erreur ?? '')
  {
    const dits = neTiennentPlus()
    const attendus = [fichier('second', 5).nom, mai.nom].sort()
    verdict(`${etiquette} 8c. la carte « Un relevé ne tient plus » nomme les deux relevés de mai du second compte`, JSON.stringify(dits) === JSON.stringify(attendus) ? 'DIT' : 'DÉFAUT', dits.join(', '))
  }
  const kFaux = controleDe(mai.nom, S)
  if (!kFaux) { verdict(`${etiquette} 8c. le contrôle du relevé importé sous le second compte`, 'DÉFAUT', 'absent'); return false }
  // 8d. Le même fichier sous le bon compte : l'écran le refuse (son nom est pris), la base aussi (`poser_compte_bancaire`).
  {
    const r = await importer(d, mai.nom, mai.octets, P)
    const dit = r.lecture.refus
    brancherLaPoche(adresse!, CHEF)
    const { error } = await poche.from('lignes_bancaires').insert({ dossier_id: d, compte_bancaire_id: P, date: '2026-05-05', libelle: 'VIR CPAM HONORAIRES 05', montant: 2500, statut: 'non_rapprochee', source_fichier: mai.nom })
    confronter(`${etiquette} 8d. le même fichier sous le bon compte, avant le retrait`, dit, issueDe(error as never), true)
    const remede = RETRAIT_D_UN_IMPORT_PREVU ? /retirez d’abord cet import \(carte « Relevés importés »/ : /renommez le fichier/
    if (dit !== null) verdict(`${etiquette} 8d. le refus dit le remède ${RETRAIT_D_UN_IMPORT_PREVU ? '(le drapeau levé : retirer l’import)' : '(le drapeau baissé : renommer)'}`, remede.test(dit) ? 'DIT' : 'DÉFAUT', dit)
  }
  // 8e. Chaque refus du retrait, provoqué par un geste de l'application, puis le geste défait par l'application.
  const duFaux = () => lire(d).lignes.find((l) => l.source_fichier === mai.nom && l.compte_bancaire_id === S && l.libelle === 'VIR CPAM HONORAIRES 05')!
  {
    // Un mouvement du même nom entré par un AUTRE import, hors de la période du relevé (un fichier du même nom sans ses soldes).
    brancherLaPoche(adresse!, CHEF)
    const ajout = await poche.from('lignes_bancaires').insert({ dossier_id: d, compte_bancaire_id: S, date: '2026-08-20', libelle: 'VIR CPAM REGULARISATION', montant: 10, statut: 'non_rapprochee', source_fichier: mai.nom }).select('id, statut').maybeSingle()
    if (ajout.error || !ajout.data) verdict(`${etiquette} 8e. un mouvement du même nom, d’un autre import`, 'DÉFAUT', `l’insertion : ${ajout.error?.message ?? 'aucune ligne'}`)
    else {
      await retraitConfronte(`${etiquette} 8e. « Retirer cet import » : un mouvement de son nom entré par un autre import, en août`, d, kFaux.id, 'unHors', libelleS)
      // Le remède que le refus dit (RETRAITIMPORT-Q6 (A)) : l'import d'août, sur sa ligne de la carte, retiré seul par son lot.
      const lot = lire(d).lignes.find((x) => x.id === (ajout.data as { id: string }).id)!.created_at
      await retraitDuLotConfronte(`${etiquette} 8e. « Retirer cet import » de l’import d’août, par son lot : lui seul part, mai reste`, d, S, mai.nom, lot, libelleS)
    }
  }
  {
    const l = duFaux()
    const a = await affecter(d, l, cat('ventes_prestations'))
    if (!a.ok) verdict(`${etiquette} 8e. le crédit de mai classé en recette`, 'DÉFAUT', a.refus)
    else {
      await retraitConfronte(`${etiquette} 8e. « Retirer cet import » : son crédit classé en recette (rapproché ou classé, écrit)`, d, kFaux.id, 'unLie', libelleS)
      const r = await rpc('retirer_affectation_mouvement_bancaire', { p_ligne_bancaire_id: l.id })
      attendu(`${etiquette} 8e. l’affectation retirée (« Annuler »)`, r.ok, r.refus)
    }
  }
  {
    const l = duFaux()
    const p = await rpc('ecrire_precision_mouvement', argumentsDeLaPrecision(d, l.id, 'De quel compte est ce virement ?'))
    if (!p.ok) verdict(`${etiquette} 8e. la question au client sur le crédit de mai`, 'DÉFAUT', p.refus)
    else {
      await retraitConfronte(`${etiquette} 8e. « Retirer cet import » : une question au client sur son crédit`, d, kFaux.id, 'unCite', libelleS)
      brancherLaPoche(adresse!, CHEF)
      const id = requete(`select id from precisions_mouvements where ligne_bancaire_id = '${l.id}'`)
      const { data, error } = await poche.from('precisions_mouvements').delete().eq('id', id).eq('dossier_id', d).select('id').maybeSingle()
      attendu(`${etiquette} 8e. la question supprimée (« Supprimer ce message »)`, !error && data !== null, error?.message ?? 'rien supprimé')
    }
  }
  // 8f. Le retrait, puis la même lecture une seconde fois.
  const fait = await retraitConfronte(`${etiquette} 8f. « Retirer cet import » : le contrôle et son mouvement retirés d’un geste, la trace écrite`, d, kFaux.id, null, libelleS)
  if (!fait) return false
  {
    brancherLaPoche(adresse!, CHEF)
    const encore = await retirerLImportDuReleve(d, fait.juge)
    attendu(`${etiquette} 8f. la même lecture une seconde fois : refusée, aux mots que l’écran redit`, encore.error?.message === REFUS_DU_RETRAIT.plusCeluiLu.replaceAll('’', "'"), `refus : ${encore.error?.message ?? 'AUCUN'}`)
  }
  attendu(`${etiquette} 8f. après le retrait, tous les relevés tiennent (mai du second de nouveau)`, neTiennentPlus().length === 0, neTiennentPlus().join(', '))
  // 8g. Le même fichier sous le bon compte, sans le renommer ; mai classé.
  const bon = await importer(d, mai.nom, mai.octets, P)
  const kBon = controleDe(mai.nom, P)
  attendu(`${etiquette} 8g. le même fichier sous le principal, sans le renommer : importé, contrôlé`, bon.erreur === null && kBon !== undefined && kBon.coherent, bon.erreur ?? 'sans contrôle cohérent')
  attendu(`${etiquette} 8g. tous les relevés des deux comptes tiennent`, neTiennentPlus().length === 0, neTiennentPlus().join(', '))
  attendu(`${etiquette} 8g. le crédit de mai classé, sur le principal`, (await classerLesLibres(d, `${etiquette} mai`)) === 0, 'des refus')
  return true
}

/** « Retirer cet import » sur le LOT `lot` (un import sans contrôle : l'instant d'insertion de ses mouvements, RETRAITIMPORT-Q6 (A))
 *  du nom `nom` sous le compte `compte`, comme la carte : la ligne de la carte (`importsDuReleve`), le jugement avant le clic, puis la
 *  fonction ; le lot seul part — le contrôle du même nom et ses mouvements restent —, la trace dit l'instant du lot. */
async function retraitDuLotConfronte(geste: string, d: string, compte: string, nom: string, lot: string, libelleDuCompte: string) {
  const lu = lire(d)
  const imp = importsDuReleve(lu.controles, lu.lignes).find((i) => i.controle === null && i.compte_bancaire_id === compte && i.source_fichier === nom && i.lot === lot)
  if (!imp) { verdict(geste, 'DÉFAUT', 'la carte ne liste pas ce lot sur sa ligne'); return false }
  const ids = lu.lignes.filter((x) => x.compte_bancaire_id === compte && x.source_fichier === nom && x.created_at === lot).map((x) => x.id)
  const restent = lu.lignes.filter((x) => x.compte_bancaire_id === compte && x.source_fichier === nom && x.created_at !== lot).map((x) => x.id)
  const controle = lu.controles.find((x) => x.compte_bancaire_id === compte && x.source_fichier === nom)?.id ?? null
  brancherLaPoche(adresse!, CHEF)
  const citations = await lireLesCitationsDuRetrait(d, ids)
  if (citations === null) { verdict(geste, 'DÉFAUT', 'ce qui cite les mouvements ne se lit pas en entier'); return false }
  const juge = jugerLeRetrait(imp, { controles: lu.controles, lignes: lu.lignes, frontiere: frontiereDeValidation(valides(lu)) }, citations)
  brancherLaPoche(adresse!, CHEF)
  const base = juge.refus === null ? await retirerLImportDuReleve(d, juge) : null
  const apres = lire(d)
  const trace = requete(`select count(*) from retraits_d_imports_de_releve where dossier_id = '${d}' and source_fichier = ${lit(nom)}
    and controle_cree_le is null and lot_importe_le = ${lit(lot)}::timestamptz and mouvements = ${ids.length} and imports = 1 and retire_par = '${CHEF}'`)
  const parti = base !== null && base.error === null && base.data?.mouvements === ids.length
    && !apres.lignes.some((x) => ids.includes(x.id)) && restent.every((id) => apres.lignes.some((x) => x.id === id))
    && (controle === null || apres.controles.some((x) => x.id === controle)) && trace === '1'
  console.log(`    la confirmation : « ${confirmationDuRetraitDeLImport(juge, libelleDuCompte).replaceAll('\n', ' ')} »`)
  attendu(geste, parti, `écran : offert, ${juge.mouvements.length} mouvement(s) ; base : ${JSON.stringify(base?.data)} ; trace ${trace}`,
    `écran : ${juge.refus ?? 'offert'} ; base : ${base === null ? 'non appelée' : base.error ? `${base.error.code} ${base.error.message}` : JSON.stringify(base.data)} ; trace ${trace}`)
  return parti
}

/** B4 bis : les deux refus que l'année ne provoque pas — un relevé de la connexion bancaire, un contrôle sans nom de fichier —, dans
 *  un dossier à un compte ; l'état posé en superutilisateur (la connexion bancaire écrit par son Edge Function ; un contrôle sans nom
 *  n'est plus écrit par l'import d'aujourd'hui), le jugement et le refus par l'application et la base. */
async function casLimitesDuRetrait() {
  console.log('\n══ B4 bis. LE RETRAIT : LA CONNEXION BANCAIRE, UN CONTRÔLE SANS NOM')
  const d = await nouveauDossier('RETRAIT CAS LIMITES', '2018-01-01')
  const P = (await ficheCreer(d, { libelle: 'Compte courant', ouvertLe: '2018-01-01' })).id!
  const nom = `limite-2026-03-${RUN}.csv`
  const im = await importer(d, nom, csvCaisseEpargne({ du: '2026-03-01', au: '2026-03-31', soldeDebut: 1000, soldeFin: 1380, operations: [{ date: '2026-03-04', libelle: 'VIR CPAM', montant: 400 }, { date: '2026-03-20', libelle: 'FRAIS', montant: -20 }] }), P)
  attendu('B4 bis 1. un relevé de mars importé', im.erreur === null, im.erreur ?? '')
  const k = lire(d).controles.find((x) => x.source_fichier === nom)!
  requete(`update lignes_bancaires set id_externe = 'EXT-${RUN}-1' where dossier_id = '${d}' and source_fichier = ${lit(nom)} and libelle = 'VIR CPAM'`)
  await retraitConfronte('B4 bis 2. « Retirer cet import » : un mouvement reçu de la connexion bancaire', d, k.id, 'connexion', 'Compte courant')
  requete(`update lignes_bancaires set id_externe = null where dossier_id = '${d}' and source_fichier = ${lit(nom)}`)
  const sansNom = requete(`insert into controles_releves_bancaires (dossier_id, compte_bancaire_id, source_fichier, solde_initial, solde_final, somme_mouvements, ecart, coherent, periode_debut, periode_fin, convention_du_solde) values ('${d}', '${P}', null, 1380, 1380, 0, 0, true, '2026-04-01', '2026-04-30', 'matin') returning id`)
  await retraitConfronte('B4 bis 3. « Retirer cet import » : un contrôle sans nom de fichier', d, sansNom, 'sansNom', 'Compte courant')
  requete(`delete from controles_releves_bancaires where id = '${sansNom}'`)
  // Les refus au pluriel : deux mouvements de son nom d'un autre import, ses deux mouvements classés, puis questionnés.
  const deMars = () => lire(d).lignes.filter((l) => l.source_fichier === nom && l.date <= '2026-03-31')
  brancherLaPoche(adresse!, CHEF)
  const autresLues = await poche.from('lignes_bancaires').insert([10, 11].map((j) => ({ dossier_id: d, compte_bancaire_id: P, date: `2026-06-${j}`, libelle: `VIR CPAM ${j}`, montant: j, statut: 'non_rapprochee', source_fichier: nom }))).select('id, statut')
  const autres = { error: autresLues.error, data: (autresLues.data ?? []) as { id: string; statut: string }[] }
  if (autres.error || autres.data.length !== 2) verdict('B4 bis 5. deux mouvements du même nom, d’un autre import', 'DÉFAUT', autres.error?.message ?? 'pas deux lignes')
  else {
    await retraitConfronte('B4 bis 5. « Retirer cet import » : deux mouvements de son nom entrés par un autre import, en juin', d, k.id, 'plusieursHors', 'Compte courant')
    // Le remède que le refus dit (RETRAITIMPORT-Q6 (A)) : l'import de juin, sur sa ligne de la carte, retiré d'un geste par son lot.
    const lot = lire(d).lignes.find((x) => x.id === autres.data[0].id)!.created_at
    await retraitDuLotConfronte('B4 bis 5. « Retirer cet import » de l’import de juin, par son lot : ses deux mouvements partent, mars reste', d, P, nom, lot, 'Compte courant')
  }
  {
    const ls = deMars()
    const a1 = await affecter(d, ls.find((l) => l.montant > 0)!, cat('ventes_prestations'))
    const a2 = await affecter(d, ls.find((l) => l.montant < 0)!, cat('frais_bancaires'))
    if (!a1.ok || !a2.ok) verdict('B4 bis 6. les deux mouvements de mars classés', 'DÉFAUT', `${a1.refus} ${a2.refus}`)
    else await retraitConfronte('B4 bis 6. « Retirer cet import » : ses deux mouvements classés', d, k.id, 'plusieursLies', 'Compte courant')
    let annules = 0
    for (const l of ls) if ((await rpc('retirer_affectation_mouvement_bancaire', { p_ligne_bancaire_id: l.id })).ok) annules++
    attendu('B4 bis 6. les deux affectations retirées', annules === 2, `${annules} retirée(s)`)
  }
  {
    const ls = deMars()
    let ecrites = 0
    for (const l of ls) if ((await rpc('ecrire_precision_mouvement', argumentsDeLaPrecision(d, l.id, 'Une question du cabinet'))).ok) ecrites++
    if (ecrites !== 2) verdict('B4 bis 7. deux questions au client', 'DÉFAUT', `${ecrites} écrite(s)`)
    else await retraitConfronte('B4 bis 7. « Retirer cet import » : une question au client sur chacun de ses mouvements', d, k.id, 'plusieursCites', 'Compte courant')
    brancherLaPoche(adresse!, CHEF)
    const { data } = await poche.from('precisions_mouvements').delete().eq('dossier_id', d).in('ligne_bancaire_id', ls.map((l) => l.id)).select('id')
    const supprimees = (data ?? []) as { id: string }[]
    attendu('B4 bis 7. les deux questions supprimées', supprimees.length === 2, `${supprimees.length} supprimée(s)`)
  }
  // Deux relevés qui tiennent grâce à mars (ils comptent ses frais du 20/03, reconnus à leur import) : le retrait de mars se refuse,
  // eux retirés d'abord, puis mars.
  // Le premier, du 20/03 au 05/04, apporte un virement du 02/04 ; le second, du 20/03 au 30/04, reconnaît les frais et ce virement.
  const avril = `limite-2026-04-${RUN}.csv`
  const milieu = `limite-2026-03-20-au-04-05-${RUN}.csv`
  const im3 = await importer(d, milieu, csvCaisseEpargne({ du: '2026-03-20', au: '2026-04-05', soldeDebut: 1400, soldeFin: 1387, operations: [{ date: '2026-03-20', libelle: 'FRAIS', montant: -20 }, { date: '2026-04-02', libelle: 'VIR MUTUELLE', montant: 7 }] }), P)
  const ia = await importer(d, avril, csvCaisseEpargne({ du: '2026-03-20', au: '2026-04-30', soldeDebut: 1400, soldeFin: 1487, operations: [{ date: '2026-03-20', libelle: 'FRAIS', montant: -20 }, { date: '2026-04-02', libelle: 'VIR MUTUELLE', montant: 7 }, { date: '2026-04-10', libelle: 'VIR CPAM', montant: 100 }] }), P)
  attendu('B4 bis 8. deux relevés qui reprennent les frais du 20/03 (reconnus au relevé de mars)', ia.erreur === null && im3.erreur === null
    && im3.lecture.refus === null && im3.lecture.doublons === 1 && ia.lecture.refus === null && ia.lecture.doublons === 2, `${im3.erreur ?? ''} ${ia.erreur ?? ''}`)
  await retraitConfronte('B4 bis 8. « Retirer cet import » de mars : deux autres relevés ne tiendraient plus', d, k.id, 'plusieursPerdus', 'Compte courant')
  for (const n of [avril, milieu]) {
    const kn = lire(d).controles.find((x) => x.source_fichier === n)
    if (kn) await retraitConfronte(`B4 bis 9. « Retirer cet import » de « ${n.replace(`-${RUN}`, '')} » d’abord`, d, kn.id, null, 'Compte courant')
  }
  await retraitConfronte('B4 bis 10. « Retirer cet import » du relevé de mars, rien ne le retient plus', d, k.id, null, 'Compte courant')
}

if (joue('B')) await deuxComptes('B. DEUX COMPTES, LE SECOND AU 512 PROPRE DEPUIS 2026 PAR LA FICHE, AVANT LES RELEVÉS', 'normal')
if (joue('B2')) await deuxComptes('B2. L’ORDRE TARDIF : LE 512 PROPRE DEMANDÉ APRÈS LES RELEVÉS DE 2025', 'tardif')
if (joue('B3')) await deuxComptes('B3. UN SECOND COMPTE CLOS LE 30/06/2025', 'clos')
if (joue('B4')) {
  if (requete(`select to_regprocedure('public.retirer_import_de_releve(uuid, uuid, text, uuid, timestamptz, date, date, integer)') is not null`) === 't') {
    await deuxComptes('B4. UN RELEVÉ DE MAI 2026 IMPORTÉ SOUS LE MAUVAIS COMPTE, RETIRÉ (LA PRÉPARÉE N° 128) PUIS RÉIMPORTÉ', 'retrait')
    await casLimitesDuRetrait()
  } else verdict('B4. le retrait d’un import (la préparée n° 128)', 'DIT', 'la préparée n° 128 n’est pas en base : B4 ne se joue pas')
}

// ══ E. UN COMPTE AJOUTÉ EN 2026, SON SOLDE D'OUVERTURE (BANQUE-NEUF-Q1 (A), LA N° 69, EN PRODUCTION DEPUIS LE 29/12/2026, 349) ══════
// Un dossier neuf, 2025 validé sur son seul compte courant ; le 02/03/2026, un livret professionnel entre au dossier par la fiche
// « Comptes bancaires », son premier relevé contrôlé part d'un solde de 3 000 €. Le préalable `soldes-d-ouverture-a-reprendre` le
// dit avant le geste (une règle d'écran seule, BANQUENEUF-Q4 : aucun filet en base, la validation ne se tente donc pas sans lui) ;
// la carte le lit comme l'écran (`lireLesSoldesDOuverture`, `soldesDOuvertureDesComptes`) ; le geste part par la fonction de
// l'application (`argumentsDuSoldeDOuverture`, `ecrireLeSoldeDOuverture` → `ecrire_solde_d_ouverture`) ; l'écriture au 512 du
// compte face à l'exploitant, au jour de `ouvert_le` ; la validation de 2026 ; le FEC, sa sorte `solde-d-ouverture` au journal OD.
async function compteAjoute() {
  const etiquette = 'E.'
  console.log(`\n══ E. UN COMPTE AJOUTÉ EN 2026, SON SOLDE D’OUVERTURE (LA N° 69)`)
  if (!SOLDE_D_OUVERTURE_PREVU) { verdict(`${etiquette} le solde d’ouverture d’un compte ajouté`, 'DIT', 'le drapeau `SOLDE_D_OUVERTURE_PREVU` baissé : E ne se joue pas'); return }
  const d = await nouveauDossier('COMPTE AJOUTE', '2018-01-01')
  const i0 = await reprendreLaBalance(d, ['Compte;Libellé;Débit;Crédit', '512000;Banque;5000,00;', '108000;Compte de l’exploitant;;5000,00'].join('\n'))
  attendu(`${etiquette} 1. la balance reprise (512000 : 5 000 €)`, i0.ok, i0.refus)
  const P = (await ficheCreer(d, { libelle: 'Compte courant', ouvertLe: '2018-01-01' })).id!
  const recettes = (an: number, du = 1) => Array.from({ length: 12 - du + 1 }, (_, k) => k + du).flatMap((m) => [
    { date: `${an}-${deux(m)}-05`, libelle: `VIR CPAM HONORAIRES ${deux(m)}`, montant: 2500 },
    { date: `${an}-${deux(m)}-28`, libelle: 'FRAIS TENUE DE COMPTE', montant: -8 },
  ])
  const p25 = recettes(2025)
  const finP25 = Math.round((5000 + somme(p25)) * 100) / 100
  const imP = await importer(d, `ajoute-principal-2025-${RUN}.csv`, csvCaisseEpargne({ du: '2025-01-01', au: '2025-12-31', soldeDebut: 5000, soldeFin: finP25, operations: p25 }), P)
  attendu(`${etiquette} 2. le relevé 2025 du compte courant importé (CSV)`, imP.erreur === null, imP.erreur ?? '')
  attendu(`${etiquette} 2. le classement des mouvements de 2025`, (await classerLesLibres(d, `${etiquette} 2025`)) === 0, 'des refus')
  if (!(await validerEtConfronter(`${etiquette} 3. la validation de 2025 (un seul compte)`, d, 2025, null))) return
  // 2026 : le livret entre au dossier le 02/03, par la fiche ; son relevé du 02/03 au 31/12 part de 3 000 €.
  const OUVERT_LE = '2026-03-02'
  const creation = await ficheCreer(d, { libelle: 'Livret professionnel', ouvertLe: OUVERT_LE })
  if (creation.id === null) { verdict(`${etiquette} 4. le livret par la fiche, ouvert le 02/03/2026`, 'DÉFAUT', creation.dit ?? creation.i.refus); return }
  const S = creation.id
  const compteS = lire(d).comptes.find((c) => c.id === S)!
  attendu(`${etiquette} 4. le livret par la fiche, ouvert le 02/03/2026 (${compteS.compte}, propre depuis ${compteS.compte_propre_depuis ?? '—'})`, compteS.ouvert_le === OUVERT_LE, `ouvert le ${compteS.ouvert_le}`)
  const p26 = recettes(2026)
  const finP26 = Math.round((finP25 + somme(p26)) * 100) / 100
  const im26 = await importer(d, `ajoute-principal-2026-${RUN}.csv`, csvCaisseEpargne({ du: '2026-01-01', au: '2026-12-31', soldeDebut: finP25, soldeFin: finP26, operations: p26 }), P)
  attendu(`${etiquette} 5. le relevé 2026 du compte courant importé (CSV)`, im26.erreur === null, im26.erreur ?? '')
  const s26 = Array.from({ length: 10 }, (_, k) => ({ date: `2026-${deux(k + 3)}-28`, libelle: 'FRAIS TENUE DE COMPTE', montant: -2 }))
  const finS26 = Math.round((3000 + somme(s26)) * 100) / 100
  const imS = await importer(d, `ajoute-livret-2026-${RUN}.csv`, csvCaisseEpargne({ du: OUVERT_LE, au: '2026-12-31', soldeDebut: 3000, soldeFin: finS26, operations: s26 }), S)
  const kS = imS.lecture.refus === null ? imS.lecture.controle : null
  attendu(`${etiquette} 5. le relevé du livret importé, du 02/03 au 31/12/2026, contrôlé, parti de 3 000 €`, imS.erreur === null && kS !== null && kS.coherent && C(kS.soldeInitial) === 300000,
    imS.erreur ?? (kS ? `ouverture ${kS.soldeInitial}, écart ${kS.ecart}` : 'aucun contrôle'))
  attendu(`${etiquette} 5. le classement des mouvements de 2026`, (await classerLesLibres(d, `${etiquette} 2026`)) === 0, 'des refus')
  // Avant le geste : la carte (sa lecture et sa recomposition) et le préalable de Clôture, sur les mêmes entrées.
  const carte = async () => {
    brancherLaPoche(adresse!, CHEF)
    const l = await lireLesSoldesDOuverture(d)
    if (l.etat !== 'lue') return null
    const lu = lire(d)
    return soldesDOuvertureDesComptes({
      comptes: lu.comptes, modeComptable: MODELE.mode, anneesValidees: valides(lu), datesDeLaReprise: l.datesDeLaReprise, releves: l.releves,
      compteDeLaBanque: PLAN.banque, compteDeLExploitant: PLAN.exploitant, brouillon: l.brouillon,
    }).find((x) => x.compte.id === S) ?? null
  }
  const avant = await carte()
  const geste = avant ? gesteDuSoldeDOuverture(avant) : null
  attendu(`${etiquette} 6. la carte « Comptes bancaires » : le solde d’ouverture du livret à écrire, le geste offert`, avant?.etat.etat === 'a_ecrire' && geste?.compose === 'attendu',
    JSON.stringify(avant?.etat ?? 'illisible').slice(0, 300), `« ${avant ? etatDitDuSoldeDOuverture(avant) : ''} » ; « ${geste?.libelle ?? ''} »`)
  {
    const e = await ecran(d, 2026)
    const p = bloquants(e).find((x) => x.id === 'soldes-d-ouverture-a-reprendre')
    const detail = p && 'detail' in p ? String(p.detail) : ''
    verdict(`${etiquette} 6. le préalable « soldes-d-ouverture-a-reprendre » retient 2026 avant le geste (écran seul, BANQUENEUF-Q4 : rien n’est envoyé)`,
      p && !e.etat.validable && p.message === MESSAGE_DES_SOLDES_D_OUVERTURE_A_REPRENDRE && detail.includes('Livret professionnel') && detail.includes('02/03/2026') ? 'DIT' : 'DÉFAUT',
      p ? `« ${p.message} » — ${detail.slice(0, 300)}` : `absent : ${dire(e)}`)
  }
  if (!avant || avant.attendu.etat !== 'lignes') return
  // Le geste, comme le bouton de la carte : la composition de l'application, que la base recompose.
  brancherLaPoche(adresse!, CHEF)
  const ecrit = await ecrireLeSoldeDOuverture(argumentsDuSoldeDOuverture(d, S, avant.attendu))
  attendu(`${etiquette} 7. « ${geste!.libelle} » (ecrire_solde_d_ouverture)`, ecrit.ok, ecrit.ok ? '' : ecrit.message)
  {
    const lu = lire(d)
    const lignes = lu.brouillon.filter((x) => (x as { compte_bancaire_ajoute_id?: string | null }).compte_bancaire_ajoute_id === S)
    const banque = compteS.compte_propre_depuis !== null && OUVERT_LE < compteS.compte_propre_depuis ? PLAN.banque : compteS.compte!
    const libelle = libelleDuSoldeDOuverture(compteS.compte!, OUVERT_LE)
    const attendues = [`${banque} debit 300000`, `${PLAN.exploitant} credit 300000`].sort().join(', ')
    const lues = lignes.map((x) => `${x.compte} ${x.sens} ${C(x.montant)}`).sort().join(', ')
    attendu(`${etiquette} 7. en base : 3 000 € au débit du ${banque} face au ${PLAN.exploitant}, au ${OUVERT_LE}, sous « ${libelle} »`,
      lues === attendues && lignes.every((x) => x.date === OUVERT_LE && x.libelle === libelle && !x.piece_id && !x.ligne_bancaire_id), `lu : ${lues} ; ${lignes.map((x) => `${x.date} « ${x.libelle} »`).join(', ')}`)
    const apres = await carte()
    attendu(`${etiquette} 7. la carte relue : le solde d’ouverture à jour, plus aucun geste`, apres?.etat.etat === 'a_jour' && gesteDuSoldeDOuverture(apres) === null, JSON.stringify(apres?.etat ?? 'illisible').slice(0, 200), apres ? etatDitDuSoldeDOuverture(apres) ?? '' : '')
    const au512 = soldeAu(lu, compteS.compte!, 2026)
    if (banque === compteS.compte) attendu(`${etiquette} 7. le ${compteS.compte} au 31/12/2026 égal au relevé du livret`, au512 === C(finS26), `${euros(au512)} / ${finS26}`)
  }
  if (!(await validerEtConfronter(`${etiquette} 8. la validation de 2026 (le solde d’ouverture écrit)`, d, 2026, null))) return
  jugerLeFec(`${etiquette} 8. le FEC de 2026 jugé par outils/fec/controleur.mjs`, d, 2026)
  {
    const f = fecDe(d, 2026)
    const ref = referenceDuSoldeDOuverture(OUVERT_LE)
    const lignes = (f?.fec ?? '').split(/\r?\n/).filter((l) => l.split('|').includes(ref) || l.split('\t').includes(ref))
    const champs = lignes.map((l) => l.split(l.includes('\t') ? '\t' : '|'))
    const libelle = libelleDuSoldeDOuverture(compteS.compte!, OUVERT_LE)
    attendu(`${etiquette} 8. au FEC de 2026 : le solde d’ouverture, sorte « solde-d-ouverture » (journal OD, pièce « ${ref} », « ${libelle} »)`,
      champs.length === 2 && champs.every((c) => c[0] === 'OD' && c.includes(libelle) && c.includes('20260302')),
      `${champs.length} ligne(s) : ${lignes.join(' / ').slice(0, 400)}`)
  }
}
if (joue('E')) await compteAjoute()

// ══ F. LE BIEN OUBLIÉ À LA REPRISE, GARDÉ : SON CUMUL CORRIGÉ, SA DOTATION, LE COMPTE 28, SA SORTIE (BIENREPRIS142-levee) ══════════
// Ce que le parcours A ne joue pas (le bien inscrit après la validation s'y retire aussitôt, A8c) : un bien que la balance reprise
// porte (215400 au débit, 12 000 € ; 281540 au crédit, 2 400 € au 31/12/2024) et que le registre a oublié ; 2025 validé sans lui,
// donc sans sa dotation 2025 ; inscrit avec le cumul de l'ancien tableau au 31/12/2025 (4 800 €), puis corrigé à 5 000 € avant la
// validation de 2026 ; sa dotation 2026 au plan continué ; 2026 validé ; sa cession le 20/01/2027 pour 3 000 €, écrite. Le drapeau de
// la n° 142 levé seulement (`--lever=BIEN_REPRIS_APRES_LA_VALIDATION_PREVU`) : baissé, l'inscription se refuse des deux côtés, et le
// parcours s'arrête là. Les montants à la main (30/360, le cumul arrondi, jamais l'annuité) :
//   - rang(31/12/2025) = 729 359, fin du plan au 31/12/2028 : 1 080 jours après le cumul ; dotation 2026 = 7 000 × 360 ÷ 1 080 =
//     2 333,33 € (cumul 7 333,33 € au 31/12/2026) ;
//   - la veille de la cession, le 19/01/2027 : 379 jours après le cumul ; pratiqués = 5 000 + 7 000 × 379 ÷ 1 080 = 7 456,48 € ;
//     complément 2027 = 123,15 € ; valeur nette 4 543,52 € ; moins-value 1 543,52 €, à court terme (CK ; 1 544 € au formulaire) ;
//   - le 281540 aux écritures après la sortie : 2 400 + 2 333,33 + 123,15 − 7 456,48 = −2 600 € (débiteur) : la dotation 2025 et la
//     correction, jamais passées — l'attention `cumuls-apres-la-validation-en-ecart` le dit dès l'inscription.
async function bienOublieGarde() {
  console.log('\n══ F. LE BIEN OUBLIÉ À LA REPRISE, GARDÉ JUSQU’À SA SORTIE (la n° 142, le drapeau levé)')
  const F = await nouveauDossier('BIEN OUBLIÉ', '2012-09-01')
  const OUVERTURE_F = '2025-01-01'
  const NATURE_F = nouvelId(3)
  brancherLaPoche(adresse!, CHEF)
  {
    const { error } = await poche.from('natures_immobilisation').insert({ id: NATURE_F, dossier_id: F, libelle: 'Matériel médical', duree_annees_defaut: 5, ordre: 1, compte_immobilisation: '215400' })
    if (error) throw new Error(`la nature : ${error.code} ${error.message}`)
  }
  const BALANCE_F = ['Compte;Libellé;Débit;Crédit', '215400;Matériel médical;12000,00;', '281540;Amort. matériel médical;;2400,00',
    '512000;Banque;8000,00;', '108000;Compte de l’exploitant;;17600,00'].join('\n')
  attendu('F1. la balance reprise au 01/01/2025 : le bien au 215400 et son ancien cumul au 281540', (await reprendreLaBalance(F, BALANCE_F)).ok, 'refusée')
  const PRINCIPAL_F = (await ficheCreer(F, { libelle: 'Compte courant', ouvertLe: '2012-09-01' })).id!
  const FIN_2025_F = await anneeDuPraticien(F, 2025, PRINCIPAL_F, 8000)
  {
    const { e, i } = await valider(F, 2025, `BIEN OUBLIÉ ${RUN}`)
    if (e.etat.validable !== i.ok) verdict('F2. la validation de 2025, le bien absent du registre', 'DÉFAUT', `l’écran dit ${dire(e)}, la base ${i.ok ? 'valide' : `refuse (« ${i.refus} »)`}`)
    else attendu('F2. la validation de 2025, le bien absent du registre (l’écran et la base d’accord)', i.ok, `${dire(e)} ; ${i.refus}`)
    if (!i.ok) return
  }
  const saisie = { libelle: 'Appareil oublié à la reprise', natureId: NATURE_F, valeur: '12000', dateAcquisition: '2024-01-01', dateMiseEnService: '2024-01-01', duree: '5', cumulRepris: '4800' }
  const oublie = await ajouterUnBienRepris(F, OUVERTURE_F, saisie)
  if (!BIEN_REPRIS_APRES_LA_VALIDATION_PREVU) {
    confronter('F3. le bien oublié inscrit après la validation, le drapeau baissé : refusé des deux côtés (la suite attend le drapeau levé)', oublie.dit, oublie.i, true)
    return
  }
  confronter('F3. le bien oublié inscrit après la validation, son cumul de 4 800 € au 31/12/2025', oublie.dit, oublie.i, false)
  if (!oublie.i.ok) return
  // La correction du cumul par la fiche du bien (`refusDuCumulDeLaFiche`), avant la validation de 2026 : la base l'accepte.
  {
    const lu = lire(F)
    const origine = lu.immobilisations.find((x) => x.id === oublie.id)!
    const frontiere = frontiereDeValidation(valides(lu))
    const champs = champsDuCumulApresLaValidation('5000', origine.cumul_repris_au!)
    const dit = bienInscritApresLaValidation(origine, OUVERTURE_F, frontiere)
      ? refusDuCumulReprisAu({ ...saisie, cumulRepris: '5000' }, origine.cumul_repris_au!) ?? refusDuCumulFige(origine, champs, valides(lu))
      : 'la fiche ne le reconnaît pas comme inscrit après la validation'
    brancherLaPoche(adresse!, CHEF)
    const { data, error } = await poche.from('immobilisations').update(champs).eq('id', oublie.id).select('id').maybeSingle()
    confronter('F4. son cumul corrigé à 5 000 € par la fiche, 2026 pas encore validé', dit, (error ? issueDe(error as never) : data ? issueDe(null) : { ok: false, refus: 'aucune ligne' }), false)
  }
  const ecarts = (frontiere: string) => {
    const lu = lire(F)
    return confronterLesCumulsApresLaValidation({
      immobilisations: lu.immobilisations, natures: lu.natures, reprise: lu.aNouveaux, ecritures: lu.brouillon, frontiere,
      sorties: { etat: 'lues', sorties: lu.sorties }, plan: PLAN,
    })?.ecarts.map((x) => `${x.compte} registre ${euros(x.registreCentimes)}, écritures ${euros(x.ecrituresCentimes)}, écart ${euros(x.ecartCentimes)}`).join(' ; ') ?? 'muette'
  }
  {
    const dit = ecarts('2025-12-31')
    verdict('F5. le compte 28 confronté au registre au 31/12/2025 (BIENREPRIS4-Q1) : 2 600 € d’écart', dit === '281540 registre 5000.00, écritures 2400.00, écart 2600.00' ? 'DIT' : 'DÉFAUT', dit)
  }
  // 2026 : le relevé, la dotation au plan continué, CH, la validation, le FEC.
  await anneeDuPraticien(F, 2026, PRINCIPAL_F, FIN_2025_F)
  {
    const r = await ecrireLesDotations(F, 2026)
    const lu = lire(F)
    const dot = lu.brouillon.filter((x) => x.immobilisation_id === oublie.id && x.date === '2026-12-31' && x.sens === 'debit').reduce((t, x) => t + C(x.montant), 0)
    const main = Math.floor((2 * 700000 * 360 + 1080) / (2 * 1080))
    attendu('F6. « Écrire les dotations » de 2026 : 2 333,33 €, le plan continué depuis le cumul corrigé', r.refus.length === 0 && dot === main, `${r.refus.join(' ; ')} ; brouillon ${euros(dot)}, main ${euros(main)}`, `${r.ecrites} écrite(s)`)
    const refus2025 = await rpc('ecrire_dotation_amortissement', { p_immobilisation_id: oublie.id, p_annee: 2025, p_ecritures: [
      { compte: PLAN.dotations_amortissements, sens: 'debit', montant: 2400, libelle: 'Dotation 2025' }, { compte: '281540', sens: 'credit', montant: 2400, libelle: 'Dotation 2025' }] })
    verdict('F6. la dotation 2025, dans le cumul, se refuse en base', refus2025.ok ? 'DÉFAUT' : 'REFUSÉ', refus2025.ok ? 'acceptée' : refus2025.refus)
    const e = await ecran(F, 2026)
    attendu('F7. CH de la 2035 de 2026 : la seule dotation du bien oublié, 2 333,33 € (2 333 € au formulaire)', C(e.valeurs.get('CH') ?? 0) === main, `CH ${e.valeurs.get('CH')}, main ${euros(main)}`)
    const { e: ev, i } = await valider(F, 2026, `BIEN OUBLIÉ ${RUN}`)
    if (ev.etat.validable !== i.ok) verdict('F7. la validation de 2026', 'DÉFAUT', `l’écran dit ${dire(ev)}, la base ${i.ok ? 'valide' : `refuse (« ${i.refus} »)`}`)
    else attendu('F7. la validation de 2026 (l’écran et la base d’accord ; l’écart du compte 28, une attention)', i.ok, `${dire(ev)} ; ${i.refus}`)
    if (!i.ok) return
    jugerLeFec('F7. le FEC de 2026 jugé par outils/fec/controleur.mjs', F, 2026)
    const dit = ecarts('2026-12-31')
    verdict('F7. le compte 28 au 31/12/2026 : toujours 2 600 € d’écart', dit === '281540 registre 7333.33, écritures 4733.33, écart 2600.00' ? 'DIT' : 'DÉFAUT', dit)
  }
  // Le cumul figé par la validation de 2026, dit avant le clic par la fiche aux mots de la garde qui refuse la première : le bien
  // porte sa dotation validée de 2026, `garder_bien_valide` passe avant `garder_cumul_repris` (R2-cumul).
  {
    const lu = lire(F)
    const origine = lu.immobilisations.find((x) => x.id === oublie.id)!
    const champs = champsDuCumulApresLaValidation('5100', origine.cumul_repris_au!)
    const dit = refusDuCumulDansLaFiche(origine, champs, valides(lu), biensFiges(lu.brouillon, lu.immobilisations).get(origine.id))
    brancherLaPoche(adresse!, CHEF)
    const { data, error } = await poche.from('immobilisations').update(champs).eq('id', oublie.id).select('id').maybeSingle()
    confronter('F8. son cumul changé après la validation de 2026 : figé', dit, (error ? issueDe(error as never) : data ? issueDe(null) : { ok: false, refus: 'aucune ligne' }), true)
  }
  // La cession le 20/01/2027 pour 3 000 €, jugée par la section, gardée, écrite.
  {
    const lu = lire(F)
    const bien = lu.immobilisations.find((x) => x.id === oublie.id)!
    const j = jugerLaSaisie({ ...bien, valeur: Number(bien.valeur) }, { ...SAISIE_DE_SORTIE_VIDE, nature: 'cession' as const, date: '2027-01-20', prix: '3000' }, valides(lu), PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES)
    if (j.refus !== null || !j.sortie) { verdict('F9. la cession du bien oublié le 20/01/2027', 'DÉFAUT', `l’écran refuse : ${j.refus}`); return }
    const pratiques = 500000 + Math.floor((2 * 700000 * 379 + 1080) / (2 * 1080))
    const c = j.calcul
    attendu('F9. le calcul de la cession égal à la main : pratiqués 7 456,48, complément 123,15, valeur nette 4 543,52, moins-value à court terme 1 543,52',
      c.amortissementsPratiques === pratiques && c.dotationDeLAnnee === pratiques - 733333 && c.valeurNette === 1200000 - pratiques && c.courtTerme === 300000 - (1200000 - pratiques) && c.longTerme === 0,
      `pratiqués ${euros(c.amortissementsPratiques)}, complément ${euros(c.dotationDeLAnnee)}, VNC ${euros(c.valeurNette)}, CT ${euros(c.courtTerme)}, LT ${euros(c.longTerme)}`)
    brancherLaPoche(adresse!, CHEF)
    const { data, error } = await poche.from('sorties_d_immobilisations').insert({ dossier_id: F, immobilisation_id: bien.id, ...colonnesDeLaSortie(j.sortie, null) }).select('id').maybeSingle()
    attendu('F9. la cession gardée (sorties_d_immobilisations)', !error && !!data, error ? `${error.code} ${error.message}` : 'aucune ligne')
    if (!data) return
    const lu2 = lire(F)
    const sortie = lu2.sorties.find((s) => s.id === (data as { id: string }).id)!
    const etat = etatDeLaSortieEcrite({
      sortie, bien: lu2.immobilisations.find((x) => x.id === bien.id)!, compteImmobilisation: compteDeLaNature(bien.nature_id, new Map(lu2.natures.map((n) => [n.id, n]))),
      mode: MODELE.mode, ouverture: OUVERTURE_F, frontiere: frontiereDeValidation(valides(lu2)), aujourdhui: AUJOURDHUI, plan: PLAN_DES_SORTIES, lignesDesSorties: [], dotationsDuBien: lu2.brouillon.filter((x) => x.immobilisation_id === bien.id),
    })
    const lignes = ecrituresAEnvoyer(etat)
    const i = lignes === null ? { ok: false, refus: `ne se compose pas (${JSON.stringify(etat).slice(0, 200)})` } : await rpc('ecrire_sortie_d_immobilisation', { p_sortie_id: sortie.id, p_ecritures: lignes })
    attendu('F10. l’écriture de la cession (ecrire_sortie_d_immobilisation), équilibrée', i.ok && lignes !== null
      && lignes.filter((l) => l.sens === 'debit').reduce((t, l) => t + C(l.montant), 0) === lignes.filter((l) => l.sens === 'credit').reduce((t, l) => t + C(l.montant), 0),
      i.refus, lignes ? lignes.map((l) => `${l.compte} ${l.sens === 'debit' ? 'D' : 'C'} ${Number(l.montant).toFixed(2)}`).join(', ') : '')
    const lu3 = lire(F)
    const s215 = soldeAu(lu3, '215400', 2027)
    const s281 = soldeAu(lu3, '281540', 2027)
    attendu('F11. le 215400 soldé par la cession', s215 === 0, `215400 ${euros(s215)}`)
    verdict('F11. le 281540 après la cession : débiteur de 2 600 € (la dotation 2025 et la correction, jamais passées ; l’attention l’a dit depuis l’inscription)',
      s281 === 260000 ? 'DIT' : 'DÉFAUT', `281540 ${euros(s281)}`)
    const e27 = await ecran(F, 2027)
    attendu('F12. la 2035 de 2027 : CH le complément (123,15 €), CK la moins-value à court terme (1 543,52 €)', C(e27.valeurs.get('CH') ?? 0) === pratiques - 733333 && C(e27.valeurs.get('CK') ?? 0) === 1200000 - pratiques - 300000,
      `CH ${e27.valeurs.get('CH')}, CK ${e27.valeurs.get('CK')}`)
  }
}
if (joue('F')) await bienOublieGarde()

// ── Le compte rendu ───────────────────────────────────────────────────────────────────────────────────────────────────
const parGenre = new Map<Genre, number>()
for (const v of verdicts) parGenre.set(v.genre, (parGenre.get(v.genre) ?? 0) + 1)
console.log('\nTABLE')
for (const v of verdicts) console.log(`  ${v.genre.padEnd(8)} | ${v.geste}${v.genre === 'PASSE' ? '' : ` | ${v.detail.slice(0, 300)}`}`)
console.log(`\nRÉSUMÉ — ${verdicts.length} verdicts : ${(['PASSE', 'REFUSÉ', 'DIT', 'QUESTION', 'DÉFAUT'] as Genre[]).map((g) => `${g} ${parGenre.get(g) ?? 0}`).join(', ')}.`)
console.log(`Cabinet ${CABINET} et ses dossiers laissés dans la réplique.`)
process.exitCode = (parGenre.get('DÉFAUT') ?? 0) > 0 ? 1 : 0
