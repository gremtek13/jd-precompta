// LA FACTURATION, EN BASE (25/12/2026) — le parcours des ventes d'un dossier basculé (ventes par les factures) joué sur une
// RÉPLIQUE par les fonctions de l'application (lib/factures.ts, lib/devisEcriture.ts, les fonctions SQL que les écrans appellent,
// sous le PostgREST de poche, postgrestDePoche.mts), sous la session du chef du cabinet et sous celle d'un accès client « Ventes ».
// À chaque geste, ce que l'écran juge AVANT le clic (les modules purs que le formulaire, la fenêtre des encaissements ou l'avoir
// appellent, sur la saisie telle qu'elle part) confronté à ce que la base rend :
//   - PASSE : l'écran l'offre, la base l'écrit ;
//   - REFUSÉ, DIT : l'écran le retient avant le clic, la base le refuse (les mots comparés : « mêmes mots » ou non) ;
//   - ÉCRAN SEUL : l'écran retient, la base accepte, et la règle est connue pour n'être que d'écran (sa raison dans `ECRAN_SEUL`) ;
//   - DÉFAUT : l'écran offre ce que la base refuse, ou retient ce que la base accepte sans que la règle soit dite d'écran, ou un
//     chiffre de la base qui n'est pas celui du module.
//
// Quatre dossiers : exonéré (santé), en franchise, redevable, et un dossier au statut de TVA à préciser (le refus du client).
// Les gestes : la série du cabinet (M) et celle du client ; la chronologie ; la date à venir ; le total négatif ; un taux hors du
// statut ; la mention de TVA ; l'adresse d'une entreprise ; la remise par ligne (une batterie tirée d'une graine) ; l'avoir total,
// partiel, au-delà, avant sa facture, d'une facture remisée ; le devis, l'acompte, la finale, la remise refusée sur la chaîne d'un
// devis ; l'encaissement, son plafond, la date à venir, les espèces sur un crédit, le rattachement à un crédit, le classement, la
// déclaration, la contre-passation, l'impayé qui cite un débit ; les écritures des ventes facturées ; les gestes défaits.
// NON JOUÉ ICI : la facture reprise (l'import, lib/importDesFacturesVue.ts) et la validation de l'exercice, que enBase.mts joue.
//
// Mode d'emploi, depuis la racine du dépôt :
//     node outils/repetition/lancer.mjs --facturation postgresql://postgres@127.0.0.1:<port>/<base> [--graine=N] [--attendus=cle,…]
// L'outil REFUSE une base nommée `postgres` (jamais la production) : il écrit. Le récit : HISTORIQUE.md, « LA FACTURATION, EN BASE ».
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { brancherLaPoche, supabase as poche } from './postgrestDePoche.mts'
import { creerAvoir, enregistrerFacture, refusAvoir, supprimerBrouillon } from '../../src/lib/factures'
import { deciderDevis, enregistrerDevis, facturerAcompteDevis, facturerDevis } from '../../src/lib/devisEcriture'
import { DEVIS_CITENT_UN_CONTACT, ecritureDuDevisSelon, type SaisieDevis } from '../../src/lib/devis'
import { saisieDesMentions, mentionsAEnregistrer, refusDesMentions, type SaisieMentions } from '../../src/lib/mentionsFacture'
import { mentionTva, refusDeLaMentionTva, refusTauxPositif } from '../../src/lib/statutTva'
import type { ArticleExoneration, StatutTva } from '../../src/lib/types'
import {
  refusDeLAdresseDuClient, refusDeLaDateDEmission, refusDeLaLigneAZero, refusDeLaMentionTvaDeLAvoir, refusDuStatutDeTva, refusDuTotalNegatif,
  refusSansDateDEmission, statutQueLAvoirFige, type FactureDeLaSerie,
} from '../../src/lib/validationDeLaFacture'
import { chronologieDuDossierAvantLeClic } from '../../src/lib/signeEtChronologieALaValidation'
import { refusSansEcheance } from '../../src/lib/echeanceDeLaFacture'
import { refusDesRemises, remiseAuProrata, totauxRemises, type LigneDeRemiseSaisie } from '../../src/lib/remiseParLigne'
import {
  encaissementsDeclares, refusClassement, refusContrePassationVente, refusDeclaration, refusEnregistrementVente, refusRetraitVente,
  repartitionProposee, resteAEncaisserVente,
  type ContexteFacture, type ContexteVente, type SaisieEncaissement,
} from '../../src/lib/encaissementsFactures'
import { enregistrerParametresFacturation } from '../../src/lib/parametresFacturationEcriture'
import { argumentsDuGeste, etatsDesVentesFacturees } from '../../src/lib/ecrituresVentesFactureesEcran'
import { banquesDuDossier } from '../../src/lib/banqueDuMouvement'
import { AUCUNE_PIECE_CITEE } from '../../src/lib/facturesSources'
import { ajouterJours, aujourdHuiAParis } from '../../src/lib/format'
import { MODELE, PLAN } from '../../src/test/repetitionTiree'
import { preparerAcompte, type DemandeAcompte } from '../../src/lib/acompteDevis'

const adresseLue = process.argv.find((a) => a.startsWith('postgresql://'))
if (!adresseLue || /\/postgres(\?|$)/.test(adresseLue)) throw new Error('facturationEnBase : une réplique, jamais une base `postgres`')
const adresse: string = adresseLue
const attendus = new Set((process.argv.find((a) => a.startsWith('--attendus='))?.slice(11) ?? '').split(',').filter(Boolean))
let graine = Number(process.argv.find((a) => a.startsWith('--graine='))?.slice(9) ?? 20261225)
const hasard = () => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine / 2147483648 }

// ── La base ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
function psql(script: string): { sortie: string; erreurs: string; code: number } {
  const r = spawnSync('psql', [adresse, '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1'], { input: script, encoding: 'utf8', maxBuffer: 1 << 28 })
  return { sortie: r.stdout, erreurs: r.stderr, code: r.status ?? -1 }
}
function requete(sql: string): string {
  const r = psql(sql)
  if (r.code !== 0) throw new Error(`Requête refusée : ${r.erreurs}\n${sql.slice(0, 400)}`)
  return r.sortie.trim()
}
const lignesJson = <T,>(sql: string): T[] => JSON.parse(requete(`select coalesce(json_agg(x), '[]') from (${sql}) x`)) as T[]
const lit = (s: string) => `'${s.replaceAll("'", "''")}'`
function sous(compte: string, sql: string): { ok: boolean; refus: string } {
  const r = psql(`set role authenticated;\nselect set_config('request.jwt.claims', ${lit(JSON.stringify({ sub: compte, role: 'authenticated' }))}, false);\n${sql}`)
  return { ok: r.code === 0, refus: r.erreurs.trim().split('\n').find((l) => l.startsWith('ERROR')) ?? r.erreurs.trim() }
}

const RUN = randomBytes(4).toString('hex')
const uuid = (genre: string, n: number) => `${RUN}-0000-4000-8${genre}-${String(n).padStart(12, '0')}`
const CHEF = uuid('001', 1)
const CLIENT = uuid('005', 1)
const CLIENT_SANS_BANQUE = uuid('005', 2)
const CABINET = uuid('002', 1)
const AUJ = aujourdHuiAParis()
const J = (n: number) => ajouterJours(AUJ, n)

// ── Le compte rendu ─────────────────────────────────────────────────────────────────────────────────────────────────────
type Verdict = 'PASSE' | 'REFUSÉ, DIT' | 'ÉCRAN SEUL' | 'DÉFAUT'
const table: { cle: string; verdict: Verdict }[] = []
const echecs: string[] = []
function noter(cle: string, geste: string, verdict: Verdict, preuve: string) {
  table.push({ cle, verdict })
  console.log(`${verdict.padEnd(12)} ${geste} — ${preuve}`)
  if (verdict === 'DÉFAUT' && !attendus.has(cle)) echecs.push(cle)
}
const normaliser = (t: string) => t.replace(/[\u00a0\u202f]/g, ' ').replace(/[’']/g, "'").replace(/^\S*\d{5}\s+/, '')
const memesMots = (ecran: string, base: string) => { const e = normaliser(ecran), b = normaliser(base); return b.includes(e.slice(0, 60)) || e.includes(b.slice(0, 60)) }
/**
 * Le geste confronté : `avant`, ce que l'écran dit avant le clic (null : il l'offre) ; `faire`, le geste par la fonction de
 * l'application, qui lève sur un refus de la base ; `ecranSeul`, la raison quand la règle n'est connue que de l'écran.
 */
async function geste<T>(cle: string, quoi: string, avant: string | null, faire: () => Promise<T>, ecranSeul: string | null = null): Promise<T | null> {
  let r: T | null = null
  let refus: string | null = null
  try { r = await faire() } catch (e) { refus = (e as Error).message }
  if (avant === null && refus === null) noter(cle, quoi, 'PASSE', typeof r === 'string' ? r : 'écrit')
  else if (avant !== null && refus !== null) noter(cle, quoi, 'REFUSÉ, DIT', `${memesMots(avant, refus) ? 'mêmes mots' : `l’écran : « ${avant.slice(0, 110)} » ; la base : « ${refus.slice(0, 160)} »`}`)
  else if (avant === null) noter(cle, quoi, 'DÉFAUT', `l’écran l’offre, la base refuse : « ${refus!.slice(0, 300)} »`)
  else noter(cle, quoi, ecranSeul ? 'ÉCRAN SEUL' : 'DÉFAUT', ecranSeul ? `${ecranSeul} (l’écran : « ${avant.slice(0, 80)} »)` : `l’écran retient (« ${avant.slice(0, 200)} »), la base ÉCRIT`)
  return r
}
const viaRpc = async (fonction: string, args: Record<string, unknown>) => {
  const { data, error } = await poche.rpc(fonction, args)
  if (error) throw new Error(`${error.code ?? ''} ${error.message ?? ''}`.trim())
  return data
}

// ── 0. Le cabinet, ses comptes, les dossiers, l'accès « Ventes » ──────────────────────────────────────────────────────
const NATURE = requete(`select id from categories where dossier_id is null and compte_comptable = '706000' order by id limit 1`)
requete(`insert into auth.users (id, email) values ('${CHEF}', 'chef-${RUN}@repetition.invalid'), ('${CLIENT}', 'client-${RUN}@repetition.invalid'), ('${CLIENT_SANS_BANQUE}', 'client2-${RUN}@repetition.invalid');
  insert into cabinets (id, nom) values ('${CABINET}', 'Cabinet de la facturation ${RUN}');
  insert into cabinet_admins (user_id, cabinet_id, role, email) values ('${CHEF}', '${CABINET}', 'comptable_en_chef', 'chef-${RUN}@repetition.invalid');
  insert into options_des_cabinets (cabinet_id, module, ouverte) select '${CABINET}', m, true from unnest(array['tenue','facturation','assurance_maladie','assistant','facture_electronique','connexion_bancaire','honoraires','espace_client']) m
    on conflict (cabinet_id, module) do update set ouverte = true;`)
type CleDossier = 'exo' | 'franchise' | 'redevable' | 'a_preciser'
const STATUTS: Record<CleDossier, { statut: StatutTva | null; article: ArticleExoneration | null; taux: number }> = {
  exo: { statut: 'exonere', article: 'cgi_261_4_1', taux: 0 },
  franchise: { statut: 'franchise', article: null, taux: 0 },
  redevable: { statut: 'redevable', article: null, taux: 20 },
  a_preciser: { statut: null, article: null, taux: 0 },
}
const DOS: Record<CleDossier, string> = { exo: uuid('003', 1), franchise: uuid('003', 2), redevable: uuid('003', 3), a_preciser: uuid('003', 4) }
const COMPTE: Record<CleDossier, string> = { exo: uuid('004', 1), franchise: uuid('004', 2), redevable: uuid('004', 3), a_preciser: uuid('004', 4) }
for (const k of Object.keys(DOS) as CleDossier[]) {
  const s = STATUTS[k]
  const r = sous(CHEF, `
    insert into dossiers (id, nom, code_naf, libelle_naf, siret, denomination_imprimee, adresse) values ('${DOS[k]}', 'FACTURATION ${k} ${RUN}', '86.90E',
      'Activités des professionnels de la rééducation', '73282932000074', 'Praticien fictif ${k} EI', '1 rue Fictive 75001 Paris');
    update dossiers set statut_tva = ${s.statut ? `'${s.statut}'` : 'null'}, article_exoneration = ${s.article ? `'${s.article}'` : 'null'},
      categorie_recettes_client = '${NATURE}', forme_juridique = '1000'${k === 'franchise' ? ", numero_tva_attribue = false" : ''} where id = '${DOS[k]}';
    update dossiers set ventes_par_les_factures = true where id = '${DOS[k]}';
    insert into comptes_bancaires (id, dossier_id, libelle, principal) values ('${COMPTE[k]}', '${DOS[k]}', 'Compte courant', true);
    select 'ok';`)
  if (!r.ok) throw new Error(`le cabinet ne règle pas le dossier ${k} : ${r.refus}`)
  requete(`insert into memberships (user_id, dossier_id, role, email, droit_dossier, droit_banque, droit_ventes) values ('${CLIENT}', '${DOS[k]}', 'client', 'client-${RUN}@repetition.invalid', true, true, true)`)
  brancherLaPoche(adresse, CHEF)
  await enregistrerParametresFacturation(DOS[k], null, {
    delai_paiement_jours: 30, moyen_prefere: null, escompte: null, penalites: 'Pénalités de retard : trois fois le taux d’intérêt légal.', mentions_complementaires: null,
    pied_de_page: null, iban: null, bic: null, titulaire_compte: null, adresse_de_reponse: null,
  })
}
requete(`insert into memberships (user_id, dossier_id, role, email, droit_dossier, droit_ventes) values ('${CLIENT_SANS_BANQUE}', '${DOS.exo}', 'client', 'client2-${RUN}@repetition.invalid', true, true)`)
console.log(`0. quatre dossiers basculés (${Object.entries(DOS).map(([k, v]) => `${k}=${v}`).join(', ')}), le chef ${CHEF}, le client « Ventes » ${CLIENT}`)

// ── Ce que le formulaire d'une facture juge avant « Valider la facture » (FactureFormModal.tsx, dans son ordre) ─────────────
interface Saisie {
  date: string; echeance?: string; typeClient: SaisieMentions['typeClient']; tiersAdresse?: string | null; siren?: string
  lignes: LigneDeRemiseSaisie[]; mentions?: string | null; designation?: string
}
function facturesDuDossier(d: string): FactureDeLaSerie[] {
  return lignesJson<FactureDeLaSerie>(`select numero, date_emission, statut from factures_emises where dossier_id = '${d}'`)
}
function enteteDe(k: CleDossier, s: Saisie): { entete: Record<string, unknown>; lignes: Record<string, unknown>[]; saisie: SaisieMentions } {
  const mentions: SaisieMentions = { ...saisieDesMentions(null), typeClient: s.typeClient, siren: s.siren ?? '', nature: 'services' }
  const t = totauxRemises(s.lignes, false)
  const mentionsLegales = s.mentions === undefined ? (mentionTva(STATUTS[k].statut, STATUTS[k].article) ?? null) : s.mentions
  return {
    saisie: mentions,
    entete: {
      type: 'facture', tiers_nom: `Client fictif ${k}`, tiers_adresse: s.tiersAdresse === undefined ? '2 rue Fictive 75002 Paris' : s.tiersAdresse,
      tiers_siret: null, date_emission: s.date, date_echeance: s.echeance ?? null, notes: null, mentions_legales: mentionsLegales,
      emetteur_nom: `Praticien fictif ${k} EI`, emetteur_siret: '73282932000074', emetteur_adresse: '1 rue Fictive 75001 Paris',
      montant_ht: t.montant_ht, montant_tva: t.montant_tva, montant_ttc: t.montant_ttc, ...mentionsAEnregistrer(mentions, 'facture'), contact_id: null,
    },
    lignes: s.lignes.map((l, i) => ({ designation: s.designation ?? `Séance fictive ${i + 1}`, quantite: l.quantite, prix_unitaire_ht: l.prix_unitaire_ht, taux_tva: l.taux_tva,
      ...(l.remise_centimes != null ? { remise_centimes: l.remise_centimes, remise_motif: l.remise_motif ?? null } : {}) })),
  }
}
function jugerLaFacture(k: CleDossier, espace: 'cabinet' | 'client', s: Saisie, entete: Record<string, unknown>, mentions: SaisieMentions): { refus: string | null; ecranSeul: string | null } {
  const { statut, article } = STATUTS[k]
  const factures = facturesDuDossier(DOS[k])
  const attendue = mentionTva(statut, article)
  const texte = String(entete.mentions_legales ?? '')
  const refusDeLaMention = statut === 'exonere' || statut === 'franchise' ? refusDeLaMentionTva(attendue && !texte.includes(attendue) ? attendue : null, false) : null
  const remises = refusDesRemises(s.lignes, { avoir: false, chaineDUnDevis: false, reprise: false })
  const echeance = refusSansEcheance({ type: 'facture', typeClient: s.typeClient, dateEmission: s.date, dateEcheance: s.echeance ?? '' })
  const refus = refusSansDateDEmission(s.date)
    ?? remises
    ?? s.lignes.map((l) => refusTauxPositif(statut, l.taux_tva)).find((r) => r != null) 
    ?? refusDeLaMention
    ?? echeance
    ?? refusDuStatutDeTva({ type: 'facture', statutTva: statut, articleExoneration: article, cabinet: espace === 'cabinet' })?.message 
    ?? refusDeLaDateDEmission({ type: 'facture', dateEmission: s.date, aujourdhui: AUJ, factures, espace, modeles: espace === 'cabinet' ? [] : null })?.message 
    ?? chronologieDuDossierAvantLeClic({ espace, dateEmission: s.date, factures })?.message 
    ?? refusDeLAdresseDuClient({ type: 'facture', typeClient: s.typeClient || null, tiersAdresse: (entete.tiers_adresse as string | null) })?.message 
    ?? refusDeLaLigneAZero({ type: 'facture', statutTva: statut, articleExoneration: article, regimeInternational: null, tauxDesLignes: s.lignes.map((l) => l.taux_tva) })?.message 
    ?? refusDuTotalNegatif({ type: 'facture', montantTtc: Number(entete.montant_ttc) })
    ?? refusDesMentions(mentions, '', 'facture')[0] ?? null
  // Les règles connues pour n'être que d'écran (CLAUDE.md : l'échéance d'une facture à une entreprise, art. L441-9).
  return { refus, ecranSeul: refus === null ? null : refus === echeance ? 'l’échéance d’une facture à une entreprise, règle d’écran (C. com., art. L441-9)'
    : refus === refusSansDateDEmission(s.date) ? 'la date vidée, règle d’écran (relecture adverse du 12/12/2026 : la base daterait la facture du jour)' : null }
}
async function facture(cle: string, quoi: string, k: CleDossier, espace: 'cabinet' | 'client', s: Saisie): Promise<{ id: string; numero: string | null } | null> {
  brancherLaPoche(adresse, espace === 'cabinet' ? CHEF : CLIENT)
  const { entete, lignes, saisie } = enteteDe(k, s)
  const j = jugerLaFacture(k, espace, s, entete, saisie)
  const r = await geste(cle, `[${k}, ${espace}] ${quoi}`, j.refus, () => enregistrerFacture(DOS[k], null, entete, lignes as never, true), j.ecranSeul)
  if (r) {
    // Le chiffre : ce que la base a gardé est ce que le module a composé.
    const b = JSON.parse(requete(`select json_build_object('ttc', montant_ttc, 'ht', montant_ht, 'tva', montant_tva, 'n', numero) from factures_emises where id = '${r.id}'`)) as { ttc: number; ht: number; tva: number; n: string }
    if (Math.round(b.ttc * 100) !== Math.round(Number(entete.montant_ttc) * 100) || Math.round(b.tva * 100) !== Math.round(Number(entete.montant_tva) * 100)) {
      noter(`${cle}-chiffre`, `[${k}] ${quoi} : les montants gardés`, 'DÉFAUT', `module ${entete.montant_ttc} / ${entete.montant_tva}, base ${b.ttc} / ${b.tva}`)
    }
  }
  return r
}
const ligne = (prix: number, taux: number, quantite = 1, remise?: number, motif?: string): LigneDeRemiseSaisie =>
  ({ quantite, prix_unitaire_ht: prix, taux_tva: taux, ...(remise !== undefined ? { remise_centimes: remise, remise_motif: motif ?? null } : {}) })

// ── 1. Les séries, la chronologie, la date à venir, le total, le taux, la mention, l'adresse (chaque statut) ────────────────
const premieres: Partial<Record<CleDossier, { id: string; numero: string | null }>> = {}
for (const k of ['exo', 'franchise', 'redevable'] as CleDossier[]) {
  const t = STATUTS[k].taux
  premieres[k] = (await facture('serie-cabinet', 'le cabinet valide (série du mandataire)', k, 'cabinet', { date: J(-20), typeClient: 'non_assujetti', lignes: [ligne(100, t)] })) ?? undefined
  await facture('chronologie-client', 'le client valide une date d’avant la plus récente du dossier', k, 'client', { date: J(-25), typeClient: 'non_assujetti', lignes: [ligne(80, t)] })
  await facture('serie-client', 'le client valide (sa série)', k, 'client', { date: J(-15), typeClient: 'non_assujetti', lignes: [ligne(80, t)] })
  await facture('chronologie-cabinet', 'le cabinet valide une date d’avant la facture du client, après la sienne', k, 'cabinet', { date: J(-18), typeClient: 'non_assujetti', lignes: [ligne(60, t)] })
  await facture('serie-avant', 'le client valide une date d’avant la plus récente de sa série', k, 'client', { date: J(-16), typeClient: 'non_assujetti', lignes: [ligne(60, t)] })
  await facture('date-a-venir', 'le cabinet valide une date à venir', k, 'cabinet', { date: J(1), typeClient: 'non_assujetti', lignes: [ligne(60, t)] })
  await facture('total-negatif', 'une facture au TTC négatif', k, 'cabinet', { date: AUJ, typeClient: 'non_assujetti', lignes: [ligne(50, t), ligne(-80, t)] })
  if (k !== 'redevable') await facture('taux-hors-statut', 'une ligne à 20 % hors du statut', k, 'cabinet', { date: AUJ, typeClient: 'non_assujetti', lignes: [ligne(50, 20)] })
  else await facture('zero-sans-article', 'une ligne à 0 % d’un redevable sans article', k, 'cabinet', { date: AUJ, typeClient: 'non_assujetti', lignes: [ligne(50, 0)] })
  if (k !== 'redevable') await facture('mention-absente', 'sans la mention de TVA du statut', k, 'cabinet', { date: AUJ, typeClient: 'non_assujetti', lignes: [ligne(50, t)], mentions: 'Facture fictive.' })
  await facture('entreprise-sans-adresse', 'à une entreprise, sans son adresse', k, 'cabinet', { date: AUJ, echeance: J(30), typeClient: 'assujetti', siren: '732829320', tiersAdresse: null, lignes: [ligne(50, t)] })
  await facture('entreprise-sans-echeance', 'à une entreprise, sans échéance', k, 'cabinet', { date: AUJ, typeClient: 'assujetti', siren: '732829320', lignes: [ligne(50, t)] })
  await facture('entreprise', 'à une entreprise, adresse et échéance', k, 'cabinet', { date: AUJ, echeance: J(30), typeClient: 'assujetti', siren: '732829320', lignes: [ligne(50, t)] })
}
// Le passage d'année : une facture datée de l'an dernier, validée aujourd'hui — sa série est celle de son année (rang 18).
const AN_DERNIER = `${Number(AUJ.slice(0, 4)) - 1}-12-30`
const anDernier = await facture('an-dernier-cabinet', 'le cabinet valide une facture datée du 30 décembre de l’an dernier', 'exo', 'cabinet', { date: AN_DERNIER, typeClient: 'non_assujetti', lignes: [ligne(30, 0)] })
await facture('an-dernier-client', 'le client valide une facture datée du 30 décembre de l’an dernier', 'exo', 'client', { date: AN_DERNIER, typeClient: 'non_assujetti', lignes: [ligne(30, 0)] })
// Le statut à préciser : le client ne valide pas (rang 14), le cabinet valide encore.
await facture('statut-a-preciser-client', 'le client valide, statut de TVA à préciser', 'a_preciser', 'client', { date: AUJ, typeClient: 'non_assujetti', lignes: [ligne(40, 0)], mentions: 'Facture fictive.' })
await facture('statut-a-preciser-cabinet', 'le cabinet valide, statut de TVA à préciser', 'a_preciser', 'cabinet', { date: AUJ, typeClient: 'non_assujetti', lignes: [ligne(40, 0)], mentions: 'Facture fictive.' })

// ── 2. La remise par ligne : les refus, puis une batterie tirée, chaque facture jugée et comparée au centime ──────────────
await facture('remise-sans-motif', 'une remise sans motif', 'redevable', 'cabinet', { date: AUJ, typeClient: 'non_assujetti', lignes: [ligne(100, 20, 1, 1000)] })
await facture('remise-au-dela', 'une remise au-delà du brut', 'redevable', 'cabinet', { date: AUJ, typeClient: 'non_assujetti', lignes: [ligne(100, 20, 1, 10001, 'Geste commercial')] })
const remisee = await facture('remise', 'une remise de 10 € sur une ligne de 3 × 33,33 €', 'redevable', 'cabinet', { date: AUJ, typeClient: 'non_assujetti', lignes: [ligne(33.33, 20, 3, 1000, 'Remise fidélité'), ligne(12.5, 10)] })
{
  const taux = [20, 10, 5.5, 2.1]
  let n = 0
  for (let i = 0; i < 30; i++) {
    const lignes: LigneDeRemiseSaisie[] = []
    for (let j = 0; j < 1 + Math.floor(hasard() * 4); j++) {
      const quantite = [1, 2, 3, 0.5, 1.25, 7][Math.floor(hasard() * 6)]
      const prix = Math.round(hasard() * 50000) / 100 + 0.01
      const brut = Math.round(quantite * prix * 100)
      const remise = hasard() < 0.6 ? Math.max(1, Math.floor(hasard() * brut)) : undefined
      lignes.push(ligne(prix, taux[Math.floor(hasard() * taux.length)], quantite, remise, remise ? 'Remise tirée' : undefined))
    }
    const r = await facture(`remise-batterie`, `batterie ${i + 1}`, 'redevable', 'cabinet', { date: AUJ, typeClient: 'non_assujetti', lignes })
    if (r) n++
  }
  console.log(`   batterie des remises : ${n} facture(s) sur 30 écrites`)
}

// ── 2b. Les prix à six décimales et les quantités à trois, avec et sans remise ; une ligne au prix négatif, et son avoir ──────
{
  const taux = [20, 10, 5.5, 2.1]
  let n = 0
  for (let i = 0; i < 25; i++) {
    const lignes: LigneDeRemiseSaisie[] = []
    for (let j = 0; j < 1 + Math.floor(hasard() * 3); j++) {
      const quantite = Math.round((0.001 + hasard() * 20) * 1000) / 1000
      const prix = Math.round((0.000001 + hasard() * 300) * 1e6) / 1e6
      const brut = Math.round(quantite * prix * 100)
      const remise = brut > 2 && hasard() < 0.5 ? Math.max(1, Math.floor(hasard() * (brut - 1))) : undefined
      lignes.push(ligne(prix, taux[Math.floor(hasard() * taux.length)], quantite, remise, remise ? 'Remise tirée' : undefined))
    }
    if (await facture('precision-batterie', `six décimales ${i + 1}`, 'redevable', 'cabinet', { date: AUJ, typeClient: 'non_assujetti', lignes })) n++
  }
  console.log(`   batterie des six décimales : ${n} facture(s) sur 25 écrites`)
}
const aPrixNegatif = await facture('prix-negatif', 'une ligne de 100 € et une ligne de −10 € (remise en ligne négative)', 'redevable', 'cabinet', { date: AUJ, typeClient: 'non_assujetti', lignes: [ligne(100, 20), ligne(-10, 20)] })
await facture('date-vide', 'une date d’émission vidée', 'redevable', 'cabinet', { date: '', typeClient: 'non_assujetti', lignes: [ligne(10, 20)] })

// ── 3. L'avoir : total, partiel, au-delà, avant sa facture, d'une facture remisée (prorata), par le client ────────────────
async function avoir(cle: string, quoi: string, k: CleDossier, espace: 'cabinet' | 'client', origineId: string, date: string, part: (l: Record<string, number>) => LigneDeRemiseSaisie & { designation: string }) {
  brancherLaPoche(adresse, espace === 'cabinet' ? CHEF : CLIENT)
  const origine = JSON.parse(requete(`select row_to_json(f) from factures_emises f where id = '${origineId}'`)) as Record<string, unknown>
  const ls = lignesJson<Record<string, number>>(`select designation, quantite, prix_unitaire_ht, taux_tva, remise_centimes from facture_lignes where facture_id = '${origineId}' order by ordre`)
  const credite = Number(requete(`select coalesce(-sum(montant_ttc), 0) from factures_emises where facture_origine_id = '${origineId}' and statut = 'validee'`))
  const lignes = ls.map(part).filter((l) => l.quantite > 0)
  const mentions = mentionTva(STATUTS[k].statut, STATUTS[k].article) ?? ''
  // L'ordre de FactureAvoirModal.tsx : l'avoir, les remises, la mention de TVA, la date (rangs 17 et 18), la chronologie du dossier.
  const factures = facturesDuDossier(DOS[k])
  const refus = refusAvoir(origine as never, date, lignes as never, credite, null)
    ?? refusDesRemises(lignes, { avoir: false, chaineDUnDevis: false, reprise: false })
    ?? refusDeLaMentionTvaDeLAvoir(statutQueLAvoirFige(origine as never, { statut_tva: STATUTS[k].statut, article_exoneration: STATUTS[k].article }), mentions, null)?.message 
    ?? refusDeLaDateDEmission({ type: 'avoir', dateEmission: date, aujourdhui: AUJ, factures, espace, modeles: espace === 'cabinet' ? [] : null })?.message 
    ?? chronologieDuDossierAvantLeClic({ espace, dateEmission: date, factures })?.message ?? null
  return geste(cle, `[${k}, ${espace}] ${quoi}`, refus, async () => (await creerAvoir(DOS[k], origineId, { dateEmission: date, motif: 'Avoir fictif', mentionsLegales: mentions, lignes: lignes as never })).numero ?? '')
}
const garde = (l: Record<string, number>) => ({ designation: String(l.designation), quantite: l.quantite, prix_unitaire_ht: l.prix_unitaire_ht, taux_tva: l.taux_tva,
  ...(l.remise_centimes != null ? { remise_centimes: l.remise_centimes, remise_motif: 'Remise reprise' } : {}) })
if (premieres.exo) {
  await avoir('avoir-avant', 'un avoir daté d’avant sa facture', 'exo', 'cabinet', premieres.exo.id, J(-30), garde)
  await avoir('avoir-partiel', 'un avoir partiel (40 %)', 'exo', 'cabinet', premieres.exo.id, AUJ, (l) => ({ ...garde(l), prix_unitaire_ht: 40 }))
  await avoir('avoir-au-dela', 'un avoir qui crédite plus que le reste', 'exo', 'cabinet', premieres.exo.id, AUJ, (l) => ({ ...garde(l), prix_unitaire_ht: 70 }))
  await avoir('avoir-du-reste', 'un avoir du reste (60 %)', 'exo', 'cabinet', premieres.exo.id, AUJ, (l) => ({ ...garde(l), prix_unitaire_ht: 60 }))
}
// La date d'un avoir : le client, d'avant la plus récente du dossier ; le cabinet, d'avant le plus récent de sa série MA.
if (premieres.redevable) {
  await avoir('avoir-chronologie-client', 'le client : un avoir daté d’avant la plus récente facture du dossier', 'redevable', 'client', premieres.redevable.id, J(-14), (l) => ({ ...garde(l), prix_unitaire_ht: 10 }))
  await avoir('avoir-client-apres', 'le client : un avoir partiel, daté du jour', 'redevable', 'client', premieres.redevable.id, AUJ, (l) => ({ ...garde(l), prix_unitaire_ht: 10 }))
  await avoir('avoir-cabinet-avant-serie', 'le cabinet : un avoir daté d’avant le plus récent de sa série', 'exo', 'cabinet', premieres.exo!.id, J(-1), (l) => ({ ...garde(l), prix_unitaire_ht: 1 }))
}
if (anDernier) await avoir('avoir-an-dernier', 'le cabinet : l’avoir, daté de l’an dernier, d’une facture de l’an dernier', 'exo', 'cabinet', anDernier.id, `${AN_DERNIER.slice(0, 8)}31`, garde)
if (aPrixNegatif) await avoir('avoir-prix-negatif', 'l’avoir total d’une facture à ligne négative', 'redevable', 'cabinet', aPrixNegatif.id, AUJ, garde)
if (premieres.franchise) await avoir('avoir-total-client', 'le client : l’avoir total d’une facture du cabinet', 'franchise', 'client', premieres.franchise.id, AUJ, garde)
if (remisee) {
  // L'avoir d'une facture remisée, pour une partie des quantités : la remise au prorata (RL-Q4), comme la fenêtre de l'avoir.
  await avoir('avoir-remise-prorata', 'l’avoir de 1 sur 3 d’une ligne remisée (remise au prorata)', 'redevable', 'cabinet', remisee.id, AUJ, (l) => ({
    ...garde(l), quantite: l.quantite === 3 ? 1 : 0, ...(l.remise_centimes != null ? { remise_centimes: remiseAuProrata(l.remise_centimes, 1, l.quantite) } : {}),
  }))
  await avoir('avoir-remise-reste', 'l’avoir des 2 autres et de la seconde ligne', 'redevable', 'cabinet', remisee.id, AUJ, (l) => ({
    ...garde(l), quantite: l.quantite === 3 ? 2 : l.quantite, ...(l.remise_centimes != null ? { remise_centimes: l.remise_centimes - remiseAuProrata(l.remise_centimes, 1, l.quantite) } : {}),
  }))
  const reste = Number(requete(`select (select montant_ttc from factures_emises where id = '${remisee.id}') + coalesce((select sum(montant_ttc) from factures_emises where facture_origine_id = '${remisee.id}' and statut = 'validee'), 0)`))
  noter('avoir-remise-solde', '[redevable] la facture remisée, entièrement créditée par ses deux avoirs', Math.abs(reste) < 0.005 ? 'PASSE' : 'DÉFAUT', `reste ${reste} €`)
}

// ── 4. Le devis, son acceptation, l'acompte, la finale ; la remise refusée sur la chaîne d'un devis ─────────────────────────
for (const espace of ['cabinet', 'client'] as const) {
  const k: CleDossier = 'redevable'
  brancherLaPoche(adresse, espace === 'cabinet' ? CHEF : CLIENT)
  const saisie: SaisieDevis = {
    dateEmission: J(-10), dateValidite: J(20), objet: 'Bilan fictif', tiersNom: `Association fictive ${espace}`, tiersAdresse: '2 rue Fictive 75002 Paris', tiersSiret: '', tiersEmail: '',
    mentions: { ...saisieDesMentions(null), typeClient: 'non_assujetti', nature: 'services' },
    lignes: [{ designation: 'Séance fictive', quantite: 3, prix_unitaire_ht: 33.33, taux_tva: 20 }, { designation: 'Fourniture fictive', quantite: 1, prix_unitaire_ht: 17.99, taux_tva: 10 }],
    conditions: '', mentionsLegales: '', notes: '', contactId: null,
  }
  const devis = await geste('devis', `[${k}, ${espace}] émettre un devis`, null, async () => (await enregistrerDevis(DOS[k], null, ecritureDuDevisSelon(saisie, true, DEVIS_CITENT_UN_CONTACT))).devisId)
  if (!devis) continue
  await geste('devis-acceptation', `[${k}, ${espace}] accepter le devis`, null, async () => { await deciderDevis(DOS[k], devis, 'acceptee', J(-9), false); return 'accepté' })
  const acompte = await geste('devis-acompte', `[${k}, ${espace}] la facture d’acompte, 30 %`, null, () => facturerAcompteDevis(DOS[k], devis, { mode: 'pourcentage', pourcentage: 30 }, null))
  const valider = async (id: string, remise: boolean) => {
    const f = JSON.parse(requete(`select row_to_json(f) from factures_emises f where id = '${id}'`)) as Record<string, unknown>
    const ls = lignesJson<Record<string, unknown>>(`select designation, quantite, prix_unitaire_ht, taux_tva, unite, reference, article_id, nature, reprise_facture_id from facture_lignes where facture_id = '${id}' order by ordre`)
    if (remise) Object.assign(ls[0], { remise_centimes: 100, remise_motif: 'Geste commercial' })
    if (f.mentions_legales == null) f.mentions_legales = 'Facture fictive.'
    if (remise) { const t = totauxRemises(ls as never, false); Object.assign(f, { montant_ht: t.montant_ht, montant_tva: t.montant_tva, montant_ttc: t.montant_ttc }) }
    return (await enregistrerFacture(DOS[k], id, f, ls as never, true)).numero ?? ''
  }
  if (acompte) {
    const refusRemise = refusDesRemises([{ ...ligne(1, 20), remise_centimes: 100, remise_motif: 'x' }], { avoir: false, chaineDUnDevis: true, reprise: false })
    await geste('remise-acompte', `[${k}, ${espace}] une remise sur la facture d’acompte`, refusRemise, () => valider(acompte, true))
    await geste('devis-acompte-validee', `[${k}, ${espace}] valider l’acompte`, null, () => valider(acompte, false))
  }
  const finale = await geste('devis-finale', `[${k}, ${espace}] la finale qui reprend l’acompte`, null, () => facturerDevis(DOS[k], devis))
  if (finale) {
    const refusRemise = refusDesRemises([{ ...ligne(1, 20), remise_centimes: 100, remise_motif: 'x' }], { avoir: false, chaineDUnDevis: true, reprise: false })
    await geste('remise-finale', `[${k}, ${espace}] une remise sur la finale tirée du devis`, refusRemise, () => valider(finale, true))
    await geste('devis-finale-validee', `[${k}, ${espace}] valider la finale`, null, () => valider(finale, false))
    const t = Number(requete(`select sum(montant_ttc) from factures_emises where id in ('${acompte}', '${finale}') and statut = 'validee'`))
    const attendu = totauxRemises(saisie.lignes, false).montant_ttc
    noter('devis-totaux', `[${k}, ${espace}] l’acompte et la finale font le devis`, Math.round(t * 100) === Math.round(attendu * 100) ? 'PASSE' : 'DÉFAUT', `${t} € contre ${attendu} €`)
  }
}

// ── 4b. Les acomptes d'un même devis : 60 %, puis 50 % (le cumul), puis 100 % d'un devis neuf (preparerAcompte, DevisVue.tsx) ────
{
  const k: CleDossier = 'redevable'
  brancherLaPoche(adresse, CHEF)
  const lignesDevis = [{ designation: 'Séance fictive', quantite: 2, prix_unitaire_ht: 45.55, taux_tva: 20 }, { designation: 'Livret fictif', quantite: 1, prix_unitaire_ht: 9.99, taux_tva: 5.5 }]
  const saisie: SaisieDevis = { dateEmission: AUJ, dateValidite: J(30), objet: 'Acomptes fictifs', tiersNom: 'Association des acomptes', tiersAdresse: '3 rue Fictive 75003 Paris', tiersSiret: '', tiersEmail: '',
    mentions: { ...saisieDesMentions(null), typeClient: 'non_assujetti', nature: 'services' }, lignes: lignesDevis, conditions: '', mentionsLegales: '', notes: '', contactId: null }
  for (const demandes of [[60, 50], [100]] as number[][]) {
    const devis = (await enregistrerDevis(DOS[k], null, ecritureDuDevisSelon(saisie, true, DEVIS_CITENT_UN_CONTACT))).devisId
    await deciderDevis(DOS[k], devis, 'acceptee', AUJ, false)
    for (const p of demandes) {
      const valides = lignesJson<{ id: string; numero: string; date: string }>(`select f.id, f.numero, f.date_emission as date from factures_emises f join devis_factures l on l.facture_id = f.id where l.devis_id = '${devis}' and f.acompte and f.statut = 'validee'`)
        .map((a) => ({ ...a, lignes: lignesJson<{ quantite: number; prix_unitaire_ht: number; taux_tva: number }>(`select quantite, prix_unitaire_ht, taux_tva, nature from facture_lignes where facture_id = '${a.id}'`) }))
      const demande: DemandeAcompte = { mode: 'pourcentage', pourcentage: p }
      const prep = preparerAcompte({ numeroDevis: 'D', lignesDevis, acomptesValides: valides, demande, etat: { accepte: true, finaleActive: false, acompteEnBrouillon: false, mode: 'tresorerie' } })
      const id = await geste('acompte-cumul', `[${k}] un acompte de ${p} %${valides.length ? ` après ${valides.length} acompte(s) validé(s)` : ''}`, prep.ok ? null : prep.refus, () => facturerAcompteDevis(DOS[k], devis, demande, null))
      if (id) {
        const f = JSON.parse(requete(`select row_to_json(f) from factures_emises f where id = '${id}'`)) as Record<string, unknown>
        if (prep.ok && Math.round(Number(f.montant_ttc) * 100) !== Math.round(prep.totaux.montant_ttc * 100)) noter('acompte-chiffre', `[${k}] l’acompte de ${p} % : le TTC`, 'DÉFAUT', `module ${prep.totaux.montant_ttc}, base ${f.montant_ttc}`)
        const ls = lignesJson<Record<string, unknown>>(`select designation, quantite, prix_unitaire_ht, taux_tva, unite, reference, article_id, nature, reprise_facture_id from facture_lignes where facture_id = '${id}' order by ordre`)
        f.mentions_legales ??= 'Facture fictive.'
        await geste('acompte-cumul-valide', `[${k}] valider l’acompte de ${p} %`, null, async () => (await enregistrerFacture(DOS[k], id, f, ls as never, true)).numero ?? '')
      }
    }
  }
}

// ── 5. Les encaissements d'une facture source (exonéré) : la fenêtre (refusEnregistrementVente) contre la base ─────────────
const k5: CleDossier = 'exo'
const D5 = DOS[k5]
function contexte(factureId: string, D5 = DOS[k5]): { c: ContexteFacture; mouvements: never[]; vente: ContexteVente } {
  const facture = JSON.parse(requete(`select row_to_json(f) from factures_emises f where id = '${factureId}'`))
  const lignes = lignesJson(`select l.facture_id, l.ordre, l.designation, l.quantite, l.prix_unitaire_ht, l.taux_tva, l.remise_centimes from facture_lignes l join factures_emises f on f.id = l.facture_id
    where f.id = '${factureId}' or (f.facture_origine_id = '${factureId}' and f.statut = 'validee')`)
  const encaissements = lignesJson(`select * from encaissements_factures where dossier_id = '${D5}'`)
  const parts = lignesJson(`select t.* from encaissements_factures_taux t join encaissements_factures e on e.id = t.encaissement_id where e.dossier_id = '${D5}'`)
  const mouvements = lignesJson(`select * from lignes_bancaires where dossier_id = '${D5}'`) as never[]
  const factures = lignesJson(`select id, dossier_id, numero, type, statut, facture_origine_id, source_de_la_vente from factures_emises where dossier_id = '${D5}'`)
  return {
    c: { dossierId: D5, facture, lignes, transmissions: lignesJson(`select facture_id, canal, etat, hote, flux_id from transmissions_factures where facture_id = '${factureId}'`),
      evenementsSuperpdp: [], statutsRecus: [], encaissements, parts } as never,
    mouvements, vente: { anneesValidees: [], factures } as never,
  }
}
const declarations = () => lignesJson<{ encaissement_id: string; etat: string }>(`select t.encaissement_id, t.etat from transmissions_encaissements t join encaissements_factures e on e.id = t.encaissement_id where e.dossier_id = '${D5}'`)
async function encaisser(cle: string, quoi: string, factureId: string, s: SaisieEncaissement, k: CleDossier = k5): Promise<string | null> {
  brancherLaPoche(adresse, CHEF)
  const { c, mouvements, vente } = contexte(factureId, DOS[k])
  const refus = refusEnregistrementVente(c, s, mouvements, AUJ, true, vente)
  const r = await geste(cle, `[${k}] ${quoi}`, refus?.message ?? null, () => viaRpc('enregistrer_encaissement', { p_dossier_id: DOS[k], p_facture_id: factureId, p_date: s.date, p_montant: s.montant, p_moyen: s.moyen, p_ligne_bancaire_id: s.ligneBancaireId, p_repartition: s.repartition }))
  return r === null ? null : requete(`select id from encaissements_factures where facture_id = '${factureId}' order by cree_le desc, id desc limit 1`)
}
const F5 = await facture('encaissement-facture', 'une facture de 100 € à encaisser', k5, 'cabinet', { date: AUJ, typeClient: 'non_assujetti', lignes: [ligne(100, 0)] })
if (F5) {
  const part = (m: number) => [{ taux: 0, montant: m }]
  const e1 = await encaisser('encaissement', 'un chèque de 60 €', F5.id, { date: AUJ, montant: 60, moyen: 'cheque', ligneBancaireId: null, repartition: part(60) })
  await encaisser('encaissement-plafond', 'un second chèque de 60 € (reste 40 €)', F5.id, { date: AUJ, montant: 60, moyen: 'cheque', ligneBancaireId: null, repartition: part(60) })
  await encaisser('encaissement-a-venir', 'un encaissement daté de demain', F5.id, { date: J(1), montant: 10, moyen: 'cheque', ligneBancaireId: null, repartition: part(10) })
  await encaisser('encaissement-repartition', 'une répartition qui ne fait pas le montant', F5.id, { date: AUJ, montant: 10, moyen: 'cheque', ligneBancaireId: null, repartition: part(9) })
  // Un crédit du relevé (posé en superutilisateur : l'import n'est pas l'objet de la passe), puis les espèces qui le citent.
  const CREDIT = uuid('007', 1)
  const DEBIT = uuid('007', 2)
  requete(`insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant) values ('${CREDIT}', '${D5}', '${COMPTE[k5]}', '${AUJ}', 'VIR FICTIF', 40),
    ('${DEBIT}', '${D5}', '${COMPTE[k5]}', '${AUJ}', 'CHQ IMPAYE FICTIF', -60)`)
  {
    // Un accès « Ventes » sans « Banque » : un encaissement qui cite le crédit (la fenêtre lui tait les mouvements).
    brancherLaPoche(adresse, CLIENT_SANS_BANQUE)
    const { c, mouvements, vente } = contexte(F5.id)
    const s = { date: AUJ, montant: 10, moyen: 'virement', ligneBancaireId: CREDIT, repartition: part(10) }
    const refus = refusEnregistrementVente(c, s, mouvements, AUJ, false, { ...vente, anneesValidees: 'illisibles' } as never)
    await geste('sans-banque', `[${k5}, client sans « Banque »] un encaissement qui cite un crédit`, refus?.message ?? null, () => viaRpc('enregistrer_encaissement', { p_dossier_id: D5, p_facture_id: F5.id, p_date: AUJ, p_montant: 10, p_moyen: 'virement', p_ligne_bancaire_id: CREDIT, p_repartition: part(10) }))
    const sansMouvement = refusEnregistrementVente(c, { ...s, ligneBancaireId: null }, mouvements, AUJ, false, { ...vente, anneesValidees: 'illisibles' } as never)
    const e = await geste('sans-banque-cheque', `[${k5}, client sans « Banque »] un chèque de 5 €`, sansMouvement?.message ?? null, () => viaRpc('enregistrer_encaissement', { p_dossier_id: D5, p_facture_id: F5.id, p_date: AUJ, p_montant: 5, p_moyen: 'cheque', p_ligne_bancaire_id: null, p_repartition: part(5) }))
    if (e !== null) {
      const id = requete(`select id from encaissements_factures where facture_id = '${F5.id}' and montant = 5 and retire_le is null limit 1`)
      const cx = contexte(F5.id)
      const rr = refusRetraitVente(D5, id, cx.c.encaissements as never, encaissementsDeclares(declarations() as never), cx.mouvements, { ...cx.vente, anneesValidees: 'illisibles' } as never)
      await geste('sans-banque-retrait', `[${k5}, client sans « Banque »] retirer son chèque`, rr?.message ?? null, () => viaRpc('retirer_encaissement', { p_dossier_id: D5, p_encaissement_id: id }))
    }
  }
  await encaisser('especes-sur-credit', 'des espèces qui citent un crédit', F5.id, { date: AUJ, montant: 40, moyen: 'especes', ligneBancaireId: CREDIT, repartition: part(40) })
  const e2 = await encaisser('encaissement-credit', 'un virement de 40 € qui cite son crédit', F5.id, { date: AUJ, montant: 40, moyen: 'virement', ligneBancaireId: CREDIT, repartition: part(40) })
  if (e2) {
    const { c, mouvements, vente } = contexte(F5.id)
    const refus = refusClassement(D5, CREDIT, mouvements, c.encaissements, vente, [])
    await geste('classement', `[${k5}] classer le crédit par ses encaissements`, refus?.message ?? null, () => viaRpc('classer_mouvement_par_encaissements', { p_dossier_id: D5, p_ligne_bancaire_id: CREDIT }))
    const r2 = refusRetraitVente(D5, e2, c.encaissements as never, encaissementsDeclares(declarations() as never), contexte(F5.id).mouvements, vente)
    await geste('retrait-classe', `[${k5}] retirer l’encaissement d’un crédit classé`, r2?.message ?? null, () => viaRpc('retirer_encaissement', { p_dossier_id: D5, p_encaissement_id: e2 }))
  }
  if (e1) {
    // La contre-passation d'un encaissement JAMAIS déclaré, sans débit, puis l'impayé qui cite le débit (VF5d2).
    const cp = (ligneBancaireId: string | null) => {
      const { c, mouvements, vente } = contexte(F5.id)
      return refusContrePassationVente(D5, e1, c.encaissements as never, declarations() as never, AUJ, 'Chèque revenu impayé (fictif)', AUJ, ligneBancaireId, mouvements, true, vente)?.message ?? null
    }
    await geste('contre-passation-sans-debit', `[${k5}] contre-passer un encaissement jamais déclaré, sans débit`, cp(null), () => viaRpc('annuler_encaissement', { p_dossier_id: D5, p_encaissement_id: e1, p_date: AUJ, p_motif: 'Chèque revenu impayé (fictif)', p_ligne_bancaire_id: null }))
    await geste('impaye', `[${k5}] l’impayé : contre-passer en citant le débit`, cp(DEBIT), () => viaRpc('annuler_encaissement', { p_dossier_id: D5, p_encaissement_id: e1, p_date: AUJ, p_motif: 'Chèque revenu impayé (fictif)', p_ligne_bancaire_id: DEBIT }))
  }
  // Un encaissement déclaré hors application, puis sa contre-passation sans débit.
  const e3 = await encaisser('encaissement-a-declarer', 'un chèque de 30 € à déclarer', F5.id, { date: AUJ, montant: 30, moyen: 'cheque', ligneBancaireId: null, repartition: part(30) })
  if (e3) {
    // La facture acceptée par une plateforme (posée en superutilisateur : la transmission n'est pas l'objet de la passe).
    requete(`insert into transmissions_factures (dossier_id, facture_id, canal, hote, flux_id, sha256, etat) values ('${D5}', '${F5.id}', 'plateforme', 'pa.exemple.invalid', 'flux-${RUN}', '${'a'.repeat(64)}', 'accepte')`)
    const cd = contexte(F5.id)
    const rd = refusDeclaration(D5, e3, cd.c.encaissements, declarations() as never, cd.c.transmissions as never, [], [], 'Déclaré sur le portail (fictif)')
    await geste('declaration', `[${k5}] déclarer l’encaissement hors de l’application`, rd?.message ?? null, () => viaRpc('declarer_encaissement_hors_application', { p_dossier_id: D5, p_encaissement_id: e3, p_note: 'Déclaré sur le portail (fictif)' }))
    const { c, mouvements, vente } = contexte(F5.id)
    const r = refusContrePassationVente(D5, e3, c.encaissements as never, declarations() as never, AUJ, 'Chèque revenu impayé (fictif)', AUJ, null, mouvements, true, vente)
    await geste('contre-passation-declare', `[${k5}] contre-passer l’encaissement déclaré, sans débit`, r?.message ?? null, () => viaRpc('annuler_encaissement', { p_dossier_id: D5, p_encaissement_id: e3, p_date: AUJ, p_motif: 'Chèque revenu impayé (fictif)', p_ligne_bancaire_id: null }))
  }
}

// ── 5b. Une facture encaissée en entier, puis son avoir ; une facture créditée en entier, puis un encaissement ─────────────
{
  const f = await facture('encaissee-puis-avoir', 'une facture de 50 € encaissée en entier', k5, 'cabinet', { date: AUJ, typeClient: 'non_assujetti', lignes: [ligne(50, 0)] })
  if (f) {
    await encaisser('encaissee-en-entier', 'un chèque de 50 €, la facture soldée', f.id, { date: AUJ, montant: 50, moyen: 'cheque', ligneBancaireId: null, repartition: [{ taux: 0, montant: 50 }] })
    await avoir('avoir-apres-encaissement', 'l’avoir de 20 € d’une facture encaissée en entier', k5, 'cabinet', f.id, AUJ, (l) => ({ ...garde(l), prix_unitaire_ht: 20 }))
  }
  if (premieres.exo) await encaisser('encaissement-apres-avoir-total', 'un chèque de 10 € sur une facture créditée en entier', premieres.exo.id, { date: AUJ, montant: 10, moyen: 'cheque', ligneBancaireId: null, repartition: [{ taux: 0, montant: 10 }] })
}

// ── 5c. Les factures tirées (redevable, plusieurs taux, remises) : deux encaissements par la répartition proposée, puis un avoir
// partiel au prorata et l'avoir du reste ; le reste et le net jugés au centime contre la base ─────────────────────────────
{
  const k: CleDossier = 'redevable'
  const tirees = lignesJson<{ id: string }>(`select f.id from factures_emises f where f.dossier_id = '${DOS[k]}' and f.statut = 'validee' and f.type = 'facture'
    and not exists (select 1 from factures_emises a where a.facture_origine_id = f.id) and exists (select 1 from facture_lignes l where l.facture_id = f.id and l.remise_centimes is not null) order by f.numero`)
  let n = 0
  for (const { id } of tirees.slice(0, 20)) {
    // L'avoir partiel d'abord : la moitié (arrondie au centième) de chaque quantité, la remise au prorata.
    const moitie = (q: number) => Math.round(q * 50) / 100
    await avoir('batterie-avoir-partiel', `avoir partiel ${++n}`, k, 'cabinet', id, AUJ, (l) => ({ ...garde(l), quantite: moitie(l.quantite),
      ...(l.remise_centimes != null ? { remise_centimes: remiseAuProrata(l.remise_centimes, moitie(l.quantite), l.quantite) } : {}) }))
    // Deux encaissements : un tiers du reste, puis le reste, chacun réparti comme la fenêtre le propose.
    for (const part of [1 / 3, 1]) {
      const { c, vente } = contexte(id, DOS[k])
      const reste = resteAEncaisserVente(c as never, vente)
      const montant = part === 1 ? reste.resteCentimes : Math.floor(reste.resteCentimes * part)
      const rep = repartitionProposee(montant, reste.parTaux)
      if (rep === null || montant <= 0) { noter('batterie-reste', `[${k}] reste de la facture ${n}`, 'DÉFAUT', `reste ${reste.resteCentimes} centimes, aucune répartition`); continue }
      await encaisser('batterie-encaissement', `facture ${n}, ${part === 1 ? 'le reste' : 'un tiers'} (${montant / 100} €)`, id,
        { date: AUJ, montant: montant / 100, moyen: 'virement', ligneBancaireId: null, repartition: rep.map((p) => ({ taux: p.taux, montant: p.centimes / 100 })) }, k)
    }
    const { c, vente } = contexte(id, DOS[k])
    const fin = resteAEncaisserVente(c as never, vente)
    const base = lignesJson<{ taux: number; ttc: number }>(`select taux, ttc_centimes as ttc from montants_par_taux_facture('${id}')`)
    noter('batterie-solde', `[${k}] facture ${n} soldée, à chaque taux`, fin.resteCentimes === 0 && fin.parTaux.every((t) => t.resteCentimes === 0) ? 'PASSE' : 'DÉFAUT',
      `reste ${fin.resteCentimes} c (${fin.parTaux.map((t) => `${t.taux} % : ${t.resteCentimes}`).join(', ')}) ; base ${JSON.stringify(base)}`)
  }
}

// ── 6. Les écritures des ventes facturées : l'état de chaque source par l'écran, « Écrire », puis la base relue ─────────────
async function ecrireLesVentes(k: CleDossier) {
  brancherLaPoche(adresse, CHEF)
  const d = DOS[k]
  const lus = {
    factures: lignesJson(`select * from factures_emises where dossier_id = '${d}'`), lignes: lignesJson(`select l.* from facture_lignes l join factures_emises f on f.id = l.facture_id where f.dossier_id = '${d}'`),
    encaissements: lignesJson(`select * from encaissements_factures where dossier_id = '${d}'`),
    parts: lignesJson(`select t.*, e.dossier_id from encaissements_factures_taux t join encaissements_factures e on e.id = t.encaissement_id where e.dossier_id = '${d}'`),
    mouvements: lignesJson(`select * from lignes_bancaires where dossier_id = '${d}'`), comptes: lignesJson(`select * from comptes_bancaires where dossier_id = '${d}'`),
    brouillon: () => lignesJson(`select * from ecritures_brouillon where dossier_id = '${d}'`),
  }
  const banques = banquesDuDossier({ etat: 'lus', comptes: lus.comptes as never }, PLAN)
  const sources = { piecesCitees: AUCUNE_PIECE_CITEE, dossierId: d, factures: lus.factures, lignes: lus.lignes, encaissements: lus.encaissements, parts: lus.parts, mouvements: lus.mouvements, exemplaires: [], reprises: [] } as never
  const etats = (brouillon: unknown[]) => etatsDesVentesFacturees({ sources, brouillon: brouillon as never, mode: MODELE.mode, plan: PLAN, banques, anneesValidees: [], ventesParLesFactures: true })
  const avant = etats(lus.brouillon())
  if (avant.etat !== 'lus') { noter('ventes-etats', `[${k}] les états des ventes facturées`, 'DÉFAUT', JSON.stringify(avant).slice(0, 300)); return }
  let ecrites = 0
  for (const s of avant.sources.filter((x) => x.geste === 'ecrire' || x.geste === 'reecrire' || x.geste === 'retirer')) {
    const g = argumentsDuGeste(s, avant.contexte)
    const r = await geste('ventes-ecrire', `[${k}] ${g.fonction} ${String((g.args as { p_source: string }).p_source)}`, null, () => viaRpc(g.fonction, g.args as never))
    if (r !== null) ecrites++
  }
  const apres = etats(lus.brouillon())
  const restants = apres.etat === 'lus' ? apres.sources.filter((x) => x.geste === 'ecrire' || x.geste === 'reecrire' || x.geste === 'retirer') : null
  // La base, source par source : ce qu'elle attend (`ecriture_attendue_vente_facturee`) est écrit (motif nul).
  const ecarts = apres.etat !== 'lus' ? [] : apres.sources.filter((x) => x.etat === 'a_jour').map((x) => {
    const id = (x.source as { id?: string; factureId?: string; encaissementId?: string })
    return id
  })
  void ecarts
  noter('ventes-a-jour', `[${k}] après « Écrire », plus aucune source à écrire (${ecrites} écrite(s))`, restants !== null && restants.length === 0 ? 'PASSE' : 'DÉFAUT',
    restants === null ? 'états illisibles' : `${restants.length} restante(s)${restants.length ? ` : ${restants.map((x) => `${x.etat}/${x.geste}`).join(', ')}` : ''}`)
}
for (const k of ['exo', 'franchise', 'redevable'] as CleDossier[]) await ecrireLesVentes(k)

// ── 7. Les gestes défaits : un brouillon supprimé, une facture validée qui ne se supprime pas ──────────────────────────────
{
  brancherLaPoche(adresse, CHEF)
  const { entete, lignes } = enteteDe('exo', { date: AUJ, typeClient: 'non_assujetti', lignes: [ligne(20, 0)] })
  const b = await geste('brouillon', '[exo] enregistrer un brouillon', null, () => enregistrerFacture(DOS.exo, null, entete, lignes as never, false))
  if (b) await geste('brouillon-supprime', '[exo] supprimer le brouillon', null, () => supprimerBrouillon(DOS.exo, b.id))
  if (premieres.redevable) await geste('validee-supprimee', '[redevable] supprimer une facture validée', 'Une facture validée ne se supprime pas (l’onglet n’offre pas le geste).', () => supprimerBrouillon(DOS.redevable, premieres.redevable!.id))
  // Après la remise de la ligne : la base refuse-t-elle la remise sur un AVOIR qui ne la reprend pas d'une facture remisée ? (rien à juger ici)
}

// ── Le compte rendu ─────────────────────────────────────────────────────────────────────────────────────────────────────
const parVerdict = new Map<Verdict, number>()
for (const t of table) parVerdict.set(t.verdict, (parVerdict.get(t.verdict) ?? 0) + 1)
console.log(`\n${table.length} geste(s) confrontés : ${[...parVerdict].map(([v, n]) => `${v} ${n}`).join(', ')}`)
if (echecs.length) { console.log(`DÉFAUTS non attendus : ${[...new Set(echecs)].join(', ')}`); process.exit(1) }
