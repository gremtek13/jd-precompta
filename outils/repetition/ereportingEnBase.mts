// L'E-REPORTING, EN BASE (25/12/2026) — l'e-reporting d'un dossier redevable joué sur une RÉPLIQUE par les fonctions de
// l'application : la lecture de la fenêtre (lib/ereportingLecture.ts, `lireLEreporting`) sous le PostgREST de poche
// (postgrestDePoche.mts) et la session du chef du cabinet, le jugement de l'écran (lib/ereportingEcran.ts : les lignes, l'offre,
// la saisie ; lib/declarationsEreporting.ts, lib/regimesEreporting.ts, lib/piecesHorsDeFrance.ts : les refus dits avant le clic)
// confronté à ce que rendent les fonctions SQL que la fenêtre appelle (`confirmer_regime_ereporting`,
// `enregistrer_fiche_hors_de_france`, `declarer_ereporting_hors_application`), et les chiffres de chaque contenu RECALCULÉS À LA
// MAIN ici, depuis les montants que l'outil a posés.
//
// Verdicts : PASSE (l'écran l'offre, la base l'écrit), REFUSÉ, DIT (l'écran retient, la base refuse ; les mots comparés),
// ÉCRAN SEUL (l'écran retient, la base accepte, règle connue d'écran), DÉFAUT (tout autre écart, ou un chiffre faux).
//
// Les gestes : le régime confirmé et daté (un départ à venir refusé) ; la fiche d'un achat hors de France saisie, refusée pour la
// France, puis versionnée ; une facture à un particulier validée et deux encaissements ; les trois contenus calculés, recalculés
// à la main, déclarés hors application (contenu figé, empreinte de la base, sources) et relus « à jour » ; la déclaration en double ;
// la pièce source qu'on tente de supprimer ; l'encaissement retiré après la déclaration (« à rectifier »), la rectificative qui
// remplace la période entière ; la fiche changée après la déclaration ; un second régime qui coupe une période (à cheval, refusée) ;
// une lecture partielle (jamais « rien à déclarer ») ; un accès client qui déclare.
//
// L'HORLOGE : l'e-reporting d'une PME commence avec les factures du 01/09/2027 ; l'outil se joue sous l'horloge des écrans
// d'e-reporting du banc (le 05/11/2027), le serveur de la réplique ET le lanceur sous libfaketime :
//     env LD_PRELOAD=/usr/lib/x86_64-linux-gnu/faketime/libfaketimeMT.so.1 FAKETIME="@2027-11-05 10:00:00" pg_ctl … start
//     env LD_PRELOAD=… FAKETIME="@2027-11-05 10:00:00" node outils/repetition/lancer.mjs --ereporting postgresql://postgres@127.0.0.1:<port>/<base>
// L'outil REFUSE une base nommée `postgres` (jamais la production) : il écrit. Le récit : HISTORIQUE.md, « L'E-REPORTING, EN BASE ».
import { spawnSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { brancherLaPoche, supabase as poche } from './postgrestDePoche.mts'
import { lireLEreporting, type LectureDeLEreporting } from '../../src/lib/ereportingLecture'
import {
  contexteDeLaDeclaration, declarationCalculee, lecturesManquantes, lignesDeLEreporting, offreDeDeclaration, pieceDeclaree, saisieDeLaDeclaration,
  type LigneDePeriode,
} from '../../src/lib/ereportingEcran'
import { argumentsDeLaDeclaration, formeCanonique, refusDeclaration, type SaisieDeclaration } from '../../src/lib/declarationsEreporting'
import { argumentsDeLaConfirmation, refusConfirmationRegime, regimeProposeDuDossier, type SaisieRegime } from '../../src/lib/regimesEreporting'
import { argumentsDeLaFiche, ficheCourante, refusFicheHorsDeFrance, type SaisieFiche } from '../../src/lib/piecesHorsDeFrance'
import type { ContenuAchats, ContenuPaiements, ContenuVentes, DossierEreporting } from '../../src/lib/ereporting'
import type { ObjetEreporting } from '../../src/lib/periodesEreporting'
import { aujourdHuiAParis } from '../../src/lib/format'

const adresseLue = process.argv.find((a) => a.startsWith('postgresql://'))
if (!adresseLue || /\/postgres(\?|$)/.test(adresseLue)) throw new Error('ereportingEnBase : une réplique, jamais une base `postgres`')
const adresse: string = adresseLue
const attendus = new Set((process.argv.find((a) => a.startsWith('--attendus='))?.slice(11) ?? '').split(',').filter(Boolean))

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
const js = (v: unknown) => `${lit(JSON.stringify(v))}::jsonb`
function sous(compte: string, sql: string): { ok: boolean; sortie: string; refus: string } {
  const r = psql(`set role authenticated;\nselect set_config('request.jwt.claims', ${lit(JSON.stringify({ sub: compte, role: 'authenticated' }))}, false) \\g /dev/null\n${sql}`)
  return { ok: r.code === 0, sortie: r.sortie.trim(), refus: r.erreurs.trim().split('\n').find((l) => l.startsWith('ERROR')) ?? r.erreurs.trim() }
}

const AUJ = aujourdHuiAParis()
if (AUJ < '2027-10-15') throw new Error(`ereportingEnBase : l’outil se joue sous l’horloge du banc d’e-reporting (le 05/11/2027, libfaketime) ; aujourd’hui ${AUJ}.`)
if (requete(`select (now() at time zone 'Europe/Paris')::date::text`) !== AUJ) throw new Error('ereportingEnBase : le serveur de la réplique et l’outil ne lisent pas le même jour (libfaketime sur les deux).')

const RUN = randomBytes(4).toString('hex')
const uuid = (genre: string, n: number) => `${RUN}-0000-4000-8${genre}-${String(n).padStart(12, '0')}`
const CHEF = uuid('001', 1)
const CLIENT = uuid('005', 1)
const CABINET = uuid('002', 1)
const D = uuid('003', 1)
const SIRET = '73282932000074'

// ── Le compte rendu ─────────────────────────────────────────────────────────────────────────────────────────────────────
type Verdict = 'PASSE' | 'DIT' | 'REFUSÉ, DIT' | 'ÉCRAN SEUL' | 'QUESTION' | 'DÉFAUT'
const table: { cle: string; verdict: Verdict }[] = []
const echecs: string[] = []
function noter(cle: string, geste: string, verdict: Verdict, preuve: string) {
  table.push({ cle, verdict })
  console.log(`${verdict.padEnd(12)} ${geste} — ${preuve}`)
  if (verdict === 'DÉFAUT' && !attendus.has(cle)) echecs.push(cle)
}
const normaliser = (t: string) => t.replace(/[\u00a0\u202f]/g, ' ').replace(/[’']/g, "'").replace(/^\S*\d{5}\s+/, '')
const memesMots = (ecran: string, base: string) => { const e = normaliser(ecran), b = normaliser(base); return b.includes(e.slice(0, 50)) || e.includes(b.slice(0, 50)) }
async function geste<T>(cle: string, quoi: string, avant: string | null, faire: () => Promise<T>, ecranSeul: string | null = null): Promise<T | null> {
  let r: T | null = null
  let refus: string | null = null
  try { r = await faire() } catch (e) { refus = (e as Error).message }
  if (avant === null && refus === null) noter(cle, quoi, 'PASSE', 'écrit')
  else if (avant !== null && refus !== null) noter(cle, quoi, 'REFUSÉ, DIT', memesMots(avant, refus) ? 'mêmes mots' : `l’écran : « ${avant.slice(0, 110)} » ; la base : « ${refus.slice(0, 160)} »`)
  else if (avant === null) noter(cle, quoi, 'DÉFAUT', `l’écran l’offre, la base refuse : « ${refus!.slice(0, 300)} »`)
  else noter(cle, quoi, ecranSeul ? 'ÉCRAN SEUL' : 'DÉFAUT', ecranSeul ? `${ecranSeul} (l’écran : « ${avant.slice(0, 80)} »)` : `l’écran retient (« ${avant.slice(0, 200)} »), la base ÉCRIT`)
  return r
}
/** Un contrôle : DÉFAUT s'il y a des fautes, PASSE sinon. */
function juger(cle: string, quoi: string, fautes: string[], preuve: string) {
  noter(cle, quoi, fautes.length === 0 ? 'PASSE' : 'DÉFAUT', fautes.length === 0 ? preuve : fautes.join(' ; '))
}
const viaRpc = async (fonction: string, args: Record<string, unknown>) => {
  const { data, error } = await poche.rpc(fonction, args)
  if (error) throw new Error(`${error.code ?? ''} ${error.message ?? ''}`.trim())
  return data
}

// ── 0. Le cabinet, le chef, le dossier redevable (mensuel, sur les encaissements), un accès client « Ventes » ─────────────
requete(`insert into auth.users (id, email) values ('${CHEF}', 'chef-${RUN}@repetition.invalid'), ('${CLIENT}', 'client-${RUN}@repetition.invalid');
  insert into cabinets (id, nom) values ('${CABINET}', 'Cabinet de l’e-reporting ${RUN}');
  insert into cabinet_admins (user_id, cabinet_id, role, email) values ('${CHEF}', '${CABINET}', 'comptable_en_chef', 'chef-${RUN}@repetition.invalid');
  insert into options_des_cabinets (cabinet_id, module, ouverte) select '${CABINET}', m, true from unnest(array['tenue','facturation','assurance_maladie','assistant','facture_electronique','connexion_bancaire','honoraires','espace_client']) m
    on conflict (cabinet_id, module) do update set ouverte = true;
  insert into dossiers (id, nom, cabinet_id, code_naf, siret, denomination_imprimee, adresse, statut_tva, tva_periodicite, tva_sur_debits)
    values ('${D}', 'EREPORTING ${RUN}', '${CABINET}', '69.20Z', '${SIRET}', 'Atelier fictif EI', '1 rue Fictive 75001 Paris', 'redevable', 'mensuelle', false);
  insert into memberships (user_id, dossier_id, role, email, droit_dossier, droit_ventes) values ('${CLIENT}', '${D}', 'client', 'client-${RUN}@repetition.invalid', true, false);`)
const dossier = lignesJson<DossierEreporting>(`select id, siret, statut_tva, article_exoneration, numero_tva_attribue, tva_periodicite, tva_sur_debits from dossiers where id = '${D}'`)[0]
console.log(`0. le dossier redevable ${D}, le chef ${CHEF}, aujourd’hui ${AUJ}`)
brancherLaPoche(adresse, CHEF)
async function relire(): Promise<LectureDeLEreporting> {
  const lu = await lireLEreporting(D)
  if (lecturesManquantes(lu).length > 0) throw new Error(`ereportingEnBase : une lecture de la fenêtre partielle : ${JSON.stringify(lecturesManquantes(lu))}`)
  return lu
}
const ligneDe = (lu: LectureDeLEreporting, objet: ObjetEreporting, debut: string): LigneDePeriode | null =>
  lignesDeLEreporting(lu, dossier, AUJ)[objet].find((l) => l.periode.debut === debut) ?? null

// ── 1. Le régime, confirmé et daté ──────────────────────────────────────────────────────────────────────────────────────
{
  const lu = await relire()
  const futur = { ...regimeProposeDuDossier(dossier, '2027-12-01')! }
  await geste('regime-futur', 'confirmer un régime qui part dans un mois', refusConfirmationRegime(futur, { dossierId: D, regimes: lu.regimes.lignes, aujourdHui: AUJ })?.message ?? null,
    () => viaRpc('confirmer_regime_ereporting', argumentsDeLaConfirmation(D, futur)))
  const saisie: SaisieRegime = regimeProposeDuDossier(dossier, '2027-09-01')!
  await geste('regime', `confirmer le régime proposé du 01/09/2027 (ventes ${saisie.frequence_transactions}, paiements ${saisie.frequence_paiements})`,
    refusConfirmationRegime(saisie, { dossierId: D, regimes: lu.regimes.lignes, aujourdHui: AUJ })?.message ?? null,
    () => viaRpc('confirmer_regime_ereporting', argumentsDeLaConfirmation(D, saisie)))
  const r = lignesJson<{ depuis: string; frequence_transactions: string; frequence_paiements: string; cree_par: string | null }>(`select depuis, frequence_transactions, frequence_paiements, cree_par from regimes_ereporting where dossier_id = '${D}'`)
  juger('regime-en-base', 'le régime relu en base', r.length === 1 && r[0].depuis === '2027-09-01' && r[0].frequence_transactions === saisie.frequence_transactions && r[0].frequence_paiements === saisie.frequence_paiements ? [] : [`régimes ${JSON.stringify(r)}`],
    `un régime, daté du 01/09/2027, ses fréquences celles du module${r[0]?.cree_par === CHEF ? ', cree_par le chef' : ''}`)
}

// ── 2. La fiche d'un achat hors de France, saisie puis versionnée ──────────────────────────────────────────────────────────
const PIECE = uuid('006', 1)
requete(`insert into pieces (id, dossier_id, source, storage_path, nom_fichier, type_piece, statut, devise, montant_ttc, montant_tva, tiers, date_piece, uploaded_by, storage_hash)
  values ('${PIECE}', '${D}', 'upload', '${D}/1790000000000-${'a'.repeat(32)}.pdf', 'facture-irlande.pdf', 'achat', 'a_valider', 'EUR', 120, 0, 'Fournisseur fictif Irlande', '2027-09-12', '${CHEF}', '${'b'.repeat(64)}')`)
const ficheDe = (numero: string, pays = 'IE'): SaisieFiche => ({
  numero, date_facture: '2027-09-12', type_document: '380', facture_origine_numero: null, facture_origine_date: null, pays,
  schema_identifiant: '0223', identifiant: `${pays}0000000T`, nature: 'services', autoliquidation: true, date_operation: null,
  periode_debut: null, periode_fin: null, taux: [{ code: 'AE', taux: 0, base: 120, tva: 0 }],
})
async function enregistrerLaFiche(cle: string, quoi: string, saisie: SaisieFiche): Promise<void> {
  const lu = await relire()
  const piece = lu.pieces.lignes.find((p) => p.id === PIECE)!
  const remplace = ficheCourante(lu.fiches.lignes, PIECE)
  const avant = refusFicheHorsDeFrance(piece, saisie, { remplaceId: remplace, fiches: lu.fiches.lignes, anneeFigeante: null, aujourdHui: AUJ })?.message ?? null
  await geste(cle, quoi, avant, () => viaRpc('enregistrer_fiche_hors_de_france', argumentsDeLaFiche(D, PIECE, remplace, saisie)))
}
await enregistrerLaFiche('fiche-france', 'une fiche « hors de France » d’un fournisseur établi en France', ficheDe('INV-FR-1', 'FR'))
await enregistrerLaFiche('fiche', 'la fiche d’un fournisseur irlandais (services autoliquidés, 120 €)', ficheDe('INV-2027-001'))
await enregistrerLaFiche('fiche-v2', 'sa seconde version (le numéro corrigé)', ficheDe('INV-2027-0001'))
{
  const f = lignesJson<{ id: string; remplace_id: string | null; numero: string; retire_le: string | null }>(`select id, remplace_id, numero, retire_le from pieces_hors_de_france where piece_id = '${PIECE}' order by cree_le`)
  const lu = await relire()
  const courante = ficheCourante(lu.fiches.lignes, PIECE)
  juger('fiche-versions', 'les versions de la fiche relues', f.length === 2 && f[1].remplace_id === f[0].id && courante === f[1].id && f[1].numero === 'INV-2027-0001' ? [] : [`fiches ${JSON.stringify(f)}, courante ${courante}`],
    'deux versions chaînées, la courante celle que la base dit la dernière')
}

// ── 3. Une facture à un particulier, validée, et deux encaissements ─────────────────────────────────────────────────────
function factureAuParticulier(date: string, ht: number): string {
  const r = sous(CHEF, `select x.facture_id from enregistrer_facture('${D}', null, ${js({
    type: 'facture', type_client: 'non_assujetti', tiers_nom: 'Particulier fictif', tiers_adresse: '9 avenue Fictive 69001 Lyon',
    date_emission: date, date_echeance: null, mentions_legales: 'Pénalités de retard au taux de 10 %, indemnité forfaitaire pour frais de recouvrement de 40 €.',
    emetteur_nom: 'Atelier fictif EI', emetteur_siret: SIRET, emetteur_adresse: '1 rue Fictive 75001 Paris',
    montant_ht: ht, montant_tva: ht * 0.2, montant_ttc: ht * 1.2, contact_id: null, nature_operation: 'services',
  })}, ${js([{ designation: 'Prestation fictive', quantite: 1, prix_unitaire_ht: ht, taux_tva: 20 }])}, true) x;`)
  if (!r.ok) throw new Error(`la facture du ${date} : ${r.refus}`)
  return r.sortie
}
const F1 = factureAuParticulier('2027-09-15', 100)
const encaisser = (facture: string, date: string, montant: number) => viaRpc('enregistrer_encaissement', {
  p_dossier_id: D, p_facture_id: facture, p_date: date, p_montant: montant, p_moyen: 'cheque', p_ligne_bancaire_id: null, p_repartition: [{ taux: 20, montant }],
}).then((r) => (r as { id: string }).id)
const E1 = await encaisser(F1, '2027-09-22', 60)
const E2 = await encaisser(F1, '2027-09-25', 60)
console.log(`3. la facture ${F1} (100 € HT, 20 €), encaissée 60 € le 22/09 (${E1}) et 60 € le 25/09 (${E2})`)

// ── 4. Les trois contenus calculés, recalculés à la main, puis déclarés ─────────────────────────────────────────────────
interface DeclarationEnBase { id: string; etat: string; type_transmission: string; empreinte: string; recalculee: string; nb_operations: number; contenu: unknown; remplace_id: string | null; sources: string[] }
const declarationsEnBase = (objet: string, debut: string) => lignesJson<DeclarationEnBase>(`select d.id, d.etat, d.type_transmission, d.empreinte,
  encode(sha256(convert_to(d.contenu::text, 'UTF8')), 'hex') as recalculee, d.nb_operations, d.contenu, d.remplace_id,
  coalesce((select array_agg(s.source_id::text order by s.source_id) from declarations_ereporting_sources s where s.declaration_id = d.id), '{}') as sources
  from declarations_ereporting d where d.dossier_id = '${D}' and d.objet = '${objet}' and d.periode_debut = '${debut}' order by d.cree_le`)
/** Ce que la main attend de chaque contenu : les chiffres posés par l'outil, jamais relus du module. */
function chiffresALaMain(objet: ObjetEreporting, contenu: unknown, attendu: { ops: number; centimes: number; sources: string[] }): string[] {
  const fautes: string[] = []
  if (objet === 'achats') {
    const c = contenu as ContenuAchats
    const ht = c.achats.reduce((s, a) => s + a.htCentimes, 0)
    if (c.siren !== SIRET.slice(0, 9)) fautes.push(`siren ${c.siren}`)
    if (c.nombreOperations !== attendu.ops || ht !== attendu.centimes || c.achats.some((a) => a.lignes.reduce((s, l) => s + l.baseCentimes, 0) !== a.htCentimes)) fautes.push(`achats ${JSON.stringify(c.achats.map((a) => [a.numero, a.htCentimes]))}`)
    if (JSON.stringify(c.achats.map((a) => a.ficheId).sort()) !== JSON.stringify([...attendu.sources].sort())) fautes.push(`fiches ${c.achats.map((a) => a.ficheId)}`)
  } else if (objet === 'ventes') {
    const c = contenu as ContenuVentes
    if (c.nombreOperations !== attendu.ops || c.htCentimes !== attendu.centimes || c.tvaCentimes !== attendu.centimes / 5) fautes.push(`ventes ${c.htCentimes}/${c.tvaCentimes}, ${c.nombreOperations} opération(s)`)
    if (c.transactions.some((t) => t.categorie !== 'TPS1' || t.parTaux.some((p) => p.taux !== 20))) fautes.push(`transactions ${JSON.stringify(c.transactions)}`)
  } else {
    const c = contenu as ContenuPaiements
    const somme = c.paiements.reduce((s, p) => s + p.montantCentimes, 0)
    if (c.nombreOperations !== attendu.ops || c.montantCentimes !== attendu.centimes || somme !== attendu.centimes) fautes.push(`paiements ${c.montantCentimes} (somme des jours ${somme}), ${c.nombreOperations} opération(s)`)
    if (JSON.stringify(c.paiements.flatMap((p) => p.encaissements).sort()) !== JSON.stringify([...attendu.sources].sort())) fautes.push(`encaissements ${JSON.stringify(c.paiements.map((p) => p.encaissements))}`)
  }
  return fautes
}
async function declarer(cle: string, objet: ObjetEreporting, debut: string, attendu: { genre: 'initiale' | 'rectificative'; ops: number; centimes: number; sources: string[] }) {
  const lu = await relire()
  const l = ligneDe(lu, objet, debut)
  if (!l) { noter(cle, `${objet} du ${debut}`, 'DÉFAUT', 'aucune ligne de la fenêtre pour cette période'); return }
  const offre = offreDeDeclaration(l)
  const fautes: string[] = []
  if (offre.genre !== attendu.genre) fautes.push(`l’offre de l’écran : ${offre.genre}${offre.genre === 'aucune' ? ` (${offre.pourquoi ?? l.resume.libelle} ; ${l.calcul.refus.map((r) => r.cle).join(', ')})` : ''}`)
  const saisie = saisieDeLaDeclaration(l, { plateforme: 'Plateforme fictive agréée', note: '' })
  if (saisie == null) fautes.push('aucune saisie')
  else fautes.push(...chiffresALaMain(objet, l.calcul.contenu, attendu))
  if (fautes.length > 0 || saisie == null) { noter(cle, `${attendu.genre} des ${objet}, ${l.periode.libelle}`, 'DÉFAUT', fautes.join(' ; ')); return }
  const avant = declarationsEnBase(objet, debut)
  await geste(cle, `${attendu.genre} des ${objet}, ${l.periode.libelle} (${attendu.ops} opération(s), ${attendu.centimes / 100} €)`,
    refusDeclaration(saisie, contexteDeLaDeclaration(lu, D, AUJ))?.message ?? null, () => viaRpc('declarer_ereporting_hors_application', argumentsDeLaDeclaration(D, saisie)))
  const apres = declarationsEnBase(objet, debut)
  const neuve = apres.find((d) => !avant.some((x) => x.id === d.id))
  const f2: string[] = []
  if (!neuve) f2.push('aucune déclaration neuve en base')
  else {
    if (neuve.etat !== 'declaree' || neuve.type_transmission !== (attendu.genre === 'initiale' ? 'IN' : 'RE')) f2.push(`état ${neuve.etat}, ${neuve.type_transmission}`)
    if (neuve.empreinte !== neuve.recalculee) f2.push('l’empreinte n’est pas celle du contenu figé')
    if (formeCanonique(neuve.contenu) !== formeCanonique(saisie.contenu)) f2.push('le contenu figé n’est pas celui que l’écran a envoyé')
    if (neuve.nb_operations !== attendu.ops || JSON.stringify(neuve.sources) !== JSON.stringify([...attendu.sources].sort())) f2.push(`nb ${neuve.nb_operations}, sources ${neuve.sources}`)
    if (attendu.genre === 'rectificative') {
      const remplacee = apres.find((d) => d.id === neuve.remplace_id)
      if (!remplacee || remplacee.etat !== 'remplacee' || apres.filter((d) => d.etat === 'declaree').length !== 1) f2.push(`la chaîne ${JSON.stringify(apres.map((d) => [d.etat, d.type_transmission]))}`)
    }
    const relue = ligneDe(await relire(), objet, debut)
    if (relue?.resume.code !== 'declaree_a_jour') f2.push(`relue, la ligne dit « ${relue?.resume.libelle} » (${relue?.resume.code})`)
  }
  juger(`${cle}-relue`, `la déclaration des ${objet} relue en base et à l’écran`, f2, 'contenu figé identique à l’envoi, empreinte de la base, sources, et la ligne relue « à jour »')
  return neuve
}
const FICHE = requete(`select id from pieces_hors_de_france where piece_id = '${PIECE}' and id not in (select remplace_id from pieces_hors_de_france where remplace_id is not null)`)
const lu4 = await relire()
const debutVentes = lignesDeLEreporting(lu4, dossier, AUJ).ventes.find((l) => l.periode.debut <= '2027-09-15' && l.periode.fin >= '2027-09-15')!.periode.debut
const debutAchats = lignesDeLEreporting(lu4, dossier, AUJ).achats.find((l) => l.periode.debut <= '2027-09-12' && l.periode.fin >= '2027-09-12')!.periode.debut
await declarer('achats', 'achats', debutAchats, { genre: 'initiale', ops: 1, centimes: 12000, sources: [FICHE] })
await declarer('ventes', 'ventes', debutVentes, { genre: 'initiale', ops: 1, centimes: 10000, sources: [F1] })
await declarer('paiements', 'paiements', '2027-09-01', { genre: 'initiale', ops: 2, centimes: 12000, sources: [E1, E2] })

// ── 5. La déclaration en double, la pièce source qu'on supprime ─────────────────────────────────────────────────────────
{
  const lu = await relire()
  const l = ligneDe(lu, 'paiements', '2027-09-01')!
  const offre = offreDeDeclaration(l)
  const forcee: SaisieDeclaration = { ...saisieDeLaDeclaration({ ...l, active: null }, { plateforme: 'Autre plateforme', note: '' })! }
  const avant = refusDeclaration(forcee, contexteDeLaDeclaration(lu, D, AUJ))?.message ?? null
  await geste('double', `une seconde initiale des paiements de septembre (l’écran n’offre ${offre.genre === 'aucune' ? 'aucun geste' : offre.genre})`, offre.genre === 'aucune' ? (avant ?? 'aucune offre') : null,
    () => viaRpc('declarer_ereporting_hors_application', argumentsDeLaDeclaration(D, forcee)))
  const retenue = pieceDeclaree(PIECE, { fiches: lu.fiches.lignes, motif: null }, { declarations: lu.declarations, sources: lu.sources, motif: null })
  await geste('piece-source', 'supprimer la pièce dont la fiche est déclarée', retenue?.message ?? null, async () => {
    const { data, error } = await poche.from('pieces').delete().eq('id', PIECE).select('id').maybeSingle()
    if (error) throw new Error(`${error.code ?? ''} ${error.message ?? ''}`)
    if (data == null) throw new Error('aucune ligne retirée')
    return data
  })
  juger('piece-source-en-base', 'la pièce source relue', requete(`select count(*) from pieces where id = '${PIECE}'`) === '1' ? [] : ['la pièce a disparu'], 'toujours là')
}

// ── 6. L'encaissement retiré après la déclaration : « à rectifier », puis la rectificative ───────────────────────────────
{
  await geste('retrait', 'retirer l’encaissement du 25/09, déclaré', null, () => viaRpc('retirer_encaissement', { p_dossier_id: D, p_encaissement_id: E2 }))
  const l = ligneDe(await relire(), 'paiements', '2027-09-01')!
  juger('a-rectifier', 'la période des paiements relue après le retrait', l.resume.code === 'declaree_a_rectifier' ? [] : [`« ${l.resume.libelle} » (${l.resume.code}) ${l.resume.detail ?? ''}`], '« À rectifier »')
  await declarer('rectificative', 'paiements', '2027-09-01', { genre: 'rectificative', ops: 1, centimes: 6000, sources: [E1] })
}

// ── 7. La fiche changée après la déclaration ───────────────────────────────────────────────────────────────────────────
{
  await enregistrerLaFiche('fiche-v3', 'une troisième version de la fiche, après la déclaration (la base ?)', ficheDe('INV-2027-0002'))
  const l = ligneDe(await relire(), 'achats', debutAchats)!
  juger('fiche-a-rectifier', 'la période des achats relue après la nouvelle version', l.resume.code === 'declaree_a_rectifier' ? [] : [`« ${l.resume.libelle} » (${l.resume.code}) ${l.resume.detail ?? ''}`], '« À rectifier »')
  const nouvelle = requete(`select id from pieces_hors_de_france where piece_id = '${PIECE}' and id not in (select remplace_id from pieces_hors_de_france where remplace_id is not null)`)
  await declarer('rectificative-achats', 'achats', debutAchats, { genre: 'rectificative', ops: 1, centimes: 12000, sources: [nouvelle] })
}

// ── 8. Un second régime qui coupe une période : à cheval, refusée ──────────────────────────────────────────────────────
{
  const F2 = factureAuParticulier('2027-10-02', 50)
  const E3 = await encaisser(F2, '2027-10-03', 60)
  const lu = await relire()
  const franchise: SaisieRegime = regimeProposeDuDossier({ statut_tva: 'franchise', article_exoneration: null, tva_periodicite: 'trimestrielle', tva_sur_debits: false }, '2027-10-15')!
  await geste('regime-coupe', 'confirmer un régime « franchise » du 15/10/2027', refusConfirmationRegime(franchise, { dossierId: D, regimes: lu.regimes.lignes, aujourdHui: AUJ })?.message ?? null,
    () => viaRpc('confirmer_regime_ereporting', argumentsDeLaConfirmation(D, franchise)))
  const apres = await relire()
  const l = ligneDe(apres, 'paiements', '2027-10-01')
  // Le contenu que le premier régime seul aurait donné : celui qu'un écran d'avant la confirmation aurait envoyé.
  const sansLeSecond = { ...apres, regimes: { ...apres.regimes, lignes: apres.regimes.lignes.filter((r) => r.depuis !== '2027-10-15') } }
  const calcul = declarationCalculee('paiements', { debut: '2027-10-01', fin: '2027-10-31' }, sansLeSecond, dossier, AUJ)
  const fautes: string[] = []
  if (!l) fautes.push('aucune ligne pour octobre')
  else if (offreDeDeclaration(l).genre !== 'aucune' || !l.calcul.refus.some((r) => /cheval|change/.test(r.cle + r.message))) fautes.push(`l’écran : ${offreDeDeclaration(l).genre}, ${l.calcul.refus.map((r) => r.cle).join(', ')}`)
  if (calcul.etat !== 'a_declarer') fautes.push(`sans le second régime, le calcul est ${calcul.etat} (${calcul.refus.map((r) => r.cle).join(', ')})`)
  if (fautes.length > 0) noter('cheval', 'les paiements d’octobre, à cheval sur deux régimes', 'DÉFAUT', fautes.join(' ; '))
  else {
    const saisie: SaisieDeclaration = { objet: 'paiements', debut: '2027-10-01', fin: '2027-10-31', regimeId: apres.regimes.lignes.find((r) => r.depuis === '2027-09-01')!.id, remplaceId: null, plateforme: 'Plateforme fictive agréée', contenu: { version: 1, objet: 'paiements', debut: '2027-10-01', fin: '2027-10-31', ...calcul.contenu }, note: null }
    const avant = l!.calcul.refus.find((r) => /cheval|change/.test(r.cle + r.message))!.message
    await geste('cheval', 'déclarer les paiements d’octobre, à cheval sur deux régimes', avant, () => viaRpc('declarer_ereporting_hors_application', argumentsDeLaDeclaration(D, saisie)))
    juger('cheval-recalcul', 'le contenu d’octobre recalculé à la main', chiffresALaMain('paiements', calcul.contenu, { ops: 1, centimes: 6000, sources: [E3] }), '60 €, un encaissement')
  }
}

// ── 8 bis. Les opérations d'après le changement de régime : chacune dans une période de la fenêtre ───────────────────────
// Le régime « franchise » du 15/10 déclare tous les deux mois ; le bimestre qui le contient a commencé le 01/09, sous l'autre
// régime. Une vente du 25/10 à un particulier doit tomber dans une période que la fenêtre montre — déclarable ou dite à
// trancher —, jamais dans aucune.
{
  const F3 = factureAuParticulier('2027-10-25', 40)
  const lu = await relire()
  const lignes = lignesDeLEreporting(lu, dossier, AUJ)
  const fautes: string[] = []
  for (const [objet, jour] of [['ventes', '2027-10-25'], ['ventes', '2027-10-16']] as const) {
    const couvrent = lignes[objet].filter((l) => l.periode.debut <= jour && l.periode.fin >= jour)
    if (couvrent.length === 0) fautes.push(`aucune période des ${objet} ne contient le ${jour} (périodes : ${lignes[objet].map((l) => `${l.periode.debut}…${l.periode.fin}`).join(', ')})`)
  }
  const dansUnContenu = lignes.ventes.some((l) => l.calcul.contenu != null && JSON.stringify(l.calcul.contenu).includes(F3))
    || lignes.ventes.some((l) => l.calcul.refus.some((r) => r.sources?.some((s) => s.id === F3)))
  // EREP-COUV-Q1 (A), réponse du cabinet du 27/12/2026 (lib/ereportingEcran.ts, `periodesDeLObjet`) : la période de la nouvelle
  // fréquence qui contient le jour du changement est montrée, dite « À cheval, à trancher », sans aucun geste. La vente du 25/10 y
  // tombe : c'est ce que l'écran doit dire, jamais un silence.
  const couvrante = lignes.ventes.filter((l) => l.periode.debut <= '2027-10-25' && l.periode.fin >= '2027-10-25')
  const aCheval = couvrante.filter((l) => l.resume.code === 'a_cheval')
  const sansGeste = aCheval.length > 0 && aCheval.every((l) => offreDeDeclaration(l).genre === 'aucune')
  if (!dansUnContenu && !sansGeste) fautes.push(`la facture du 25/10 n’apparaît dans aucun contenu ni aucun refus de la fenêtre, et aucune période à cheval sans geste ne la contient (${couvrante.map((l) => `${l.periode.debut}…${l.periode.fin} ${l.resume.code}`).join(', ') || 'aucune'})`)
  noter('apres-le-changement', 'une vente du 25/10, après le régime « franchise » du 15/10', fautes.length > 0 ? 'DÉFAUT' : dansUnContenu ? 'PASSE' : 'DIT',
    fautes.length > 0 ? `${fautes.join(' ; ')} — EREP-COUV-Q1 (A)`
      : dansUnContenu ? 'dans une période de la fenêtre'
        : `la période ${aCheval.map((l) => `${l.periode.debut}…${l.periode.fin}`).join(', ')} dite « ${aCheval[0].resume.libelle} », sans geste — EREP-COUV-Q1 (A)`)
}

// ── 8 ter. La pièce d'un achat déclaré, son montant changé ──────────────────────────────────────────────────────────────
{
  const r = sous(CHEF, `update pieces set montant_ttc = 150 where id = '${PIECE}' returning id;`)
  const l = ligneDe(await relire(), 'achats', debutAchats)!
  noter('piece-changee', 'le montant de la pièce déclarée porté à 150 € par le cabinet', r.ok ? 'PASSE' : 'DÉFAUT', r.ok
    ? `la base l’écrit ; la ligne des achats relue dit « ${l.resume.libelle} » (${l.resume.code})${l.resume.detail ? ` — ${l.resume.detail.slice(0, 160)}` : ''}`
    : r.refus)
  if (r.ok && l.resume.code === 'declaree_a_jour') noter('piece-changee-a-jour', 'la période relue après le changement', 'DÉFAUT', 'dite « à jour » alors que la pièce déclarée ne vaut plus 120 €')
}

// ── 9. Une lecture partielle : jamais « rien à déclarer » ───────────────────────────────────────────────────────────────
{
  const lu = await relire()
  const vide = lignesDeLEreporting(lu, dossier, AUJ).ventes.find((l) => l.calcul.etat === 'rien_a_declarer' && l.periode.debut >= '2027-09-01')
  const partielle = { ...lu, factures: { ...lu.factures, lignes: lu.factures.lignes.slice(0, 0), complete: false, motif: 'lecture interrompue' } }
  const fautes: string[] = []
  if (!vide) fautes.push('aucune période « rien à déclarer » à éprouver')
  else {
    const c = declarationCalculee('ventes', vide.periode, partielle, dossier, AUJ)
    if (c.etat === 'rien_a_declarer') fautes.push(`sur une lecture partielle des factures, « rien à déclarer » (${vide.periode.libelle})`)
    const p = declarationCalculee('paiements', { debut: '2027-09-01', fin: '2027-09-30' }, { ...lu, encaissements: { ...lu.encaissements, complete: false, motif: 'lecture interrompue' } }, dossier, AUJ)
    if (p.etat === 'rien_a_declarer' || p.etat === 'a_declarer') fautes.push(`sur une lecture partielle des encaissements, les paiements de septembre « ${p.etat} »`)
  }
  if (lecturesManquantes(partielle).length === 0) fautes.push('lecturesManquantes ne dit pas la lecture partielle')
  juger('partielle', 'une lecture partielle des factures et des encaissements', fautes, 'ni « rien à déclarer » ni « à déclarer », la lecture dite manquante')
}

// ── 10. Un accès client qui déclare ────────────────────────────────────────────────────────────────────────────────────
{
  const lu = await relire()
  const l = ligneDe(lu, 'ventes', debutVentes)!
  const saisie = { ...saisieDeLaDeclaration({ ...l, active: null }, { plateforme: 'x', note: '' })! }
  brancherLaPoche(adresse, CLIENT)
  await geste('client', 'un accès client (sans « Ventes ») qui déclare', 'Accès refusé à ce dossier.', () => viaRpc('declarer_ereporting_hors_application', argumentsDeLaDeclaration(D, saisie)))
  brancherLaPoche(adresse, CHEF)
}

// ── 11. Le régime retiré sous ses déclarations ─────────────────────────────────────────────────────────────────────────
{
  const lu = await relire()
  const premier = lu.regimes.lignes.find((r) => r.depuis === '2027-09-01')!
  const { refusRetraitRegime, argumentsDuRetraitDuRegime } = await import('../../src/lib/regimesEreporting')
  await geste('retrait-regime', 'retirer le régime du 01/09, sous lequel trois périodes sont déclarées', refusRetraitRegime(premier)?.message ?? null,
    () => viaRpc('retirer_regime_ereporting', argumentsDuRetraitDuRegime(D, premier.id)))
  const apres = lignesDeLEreporting(await relire(), dossier, AUJ)
  for (const objet of ['achats', 'ventes', 'paiements'] as const) {
    const declarees = apres[objet].filter((l) => l.active != null)
    const fautes = declarees.filter((l) => l.resume.code !== 'declaree_a_rectifier').map((l) => `${l.periode.libelle} « ${l.resume.libelle} »`)
    const offres = declarees.map((l) => offreDeDeclaration(l)).map((o) => (o.genre === 'aucune' ? `aucune (${(o.pourquoi ?? '—').slice(0, 120)})` : o.genre))
    juger(`regime-retire-${objet}`, `les ${objet} déclarées, relues sous le régime retiré`, fautes, `« À rectifier » ; l’offre : ${offres.join(' ; ')}`)
  }
  // Le régime reconfirmé du même jour : la rectificative se fait sous lui, la base l'accepte.
  const saisie: SaisieRegime = regimeProposeDuDossier(dossier, '2027-09-01')!
  const relu = await relire()
  await geste('regime-reconfirme', 'reconfirmer le régime du 01/09 (même jour que le retiré)', refusConfirmationRegime(saisie, { dossierId: D, regimes: relu.regimes.lignes, aujourdHui: AUJ })?.message ?? null,
    () => viaRpc('confirmer_regime_ereporting', argumentsDeLaConfirmation(D, saisie)))
  await declarer('rectificative-reconfirme', 'ventes', debutVentes, { genre: 'rectificative', ops: 1, centimes: 10000, sources: [F1] })
}

// ── Le bilan ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const parVerdict = table.reduce<Record<string, number>>((a, t) => ({ ...a, [t.verdict]: (a[t.verdict] ?? 0) + 1 }), {})
console.log(`\nBilan : ${table.length} gestes — ${Object.entries(parVerdict).map(([v, n]) => `${n} ${v}`).join(', ')} ; empreinte du jeu ${createHash('sha256').update(RUN).digest('hex').slice(0, 8)}`)
if (echecs.length > 0) { console.log(`DÉFAUTS non attendus : ${echecs.join(', ')}`); process.exit(1) }
