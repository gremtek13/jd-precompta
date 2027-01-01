// LA PREUVE DU SCRIPT DE DÉMONSTRATION, SUR UNE RÉPLIQUE — colle `demonstration.sql` d'un bloc (`psql -1`, sous `postgres`, comme
// l'éditeur SQL de Supabase), puis le vérifie par les modules de l'application. Mode d'emploi : README.md.
//
//     node outils/demonstration/lancer.mjs preuve postgresql://postgres@localhost/<base>?host=<socket>&port=<port>
//
// Sur une réplique NEUVE (le dossier de démonstration absent) : l'outil pose ce que la production a déjà (les catégories communes,
// un chef de cabinet fictif et son cabinet), écrit l'adresse de ce chef à la ligne du paramètre, colle le script, puis : (1) un
// second collage se refuse ; (2) `verifier_exercice_valide` pour 2025 ; (3) la 2035 de 2025 recalculée par le moteur, égale à
// l'instantané validé, et sa concordance avec les écritures ; (4) le FEC de 2025 relu des colonnes figées, et son export ACD ;
// (5) l'écran de Clôture de 2026 ; (6) l'alerte du chiffre d'affaires, la facture en retard, le paiement de l'assurance maladie à
// associer ; (7) les fichiers d'une démonstration en direct relus par les modules d'import ; (8) la sauvegarde du dossier, sa
// suppression et sa restauration par un super-administrateur, l'empreinte et le FEC inchangés. L'outil REFUSE une base `postgres`.

import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { ANNEE, MODELE, PLAN, ReleveEnBase } from '../../src/test/repetitionTiree'
import { formaterFec, nomFichierFec, numerotationValidee } from '../../src/lib/fec'
import { CHAMPS_BNC_EXPORTES } from '../../src/lib/champsBncExportes'
import { analyserEcritures, piecesAComptabiliser } from '../../src/lib/ecritures'
import { rupturesPisteAudit } from '../../src/lib/pisteAudit'
import { idsMouvementsJustifiesParLeReleve } from '../../src/lib/affectationBanque'
import { exemplairesDesSources } from '../../src/lib/facturesSources'
import { ligneDUneVenteFacturee, mouvementsClassesParEncaissements } from '../../src/lib/ecrituresVentesFactureesEcran'
import { frontiereDeValidation, lireInstantane2035 } from '../../src/lib/validationExercice'
import { mettreEnFormePourAcd, REGLAGES_PROPOSES_ACD } from '../../src/lib/profilsDExport'
import { chiffreDAffairesDesSources, jugerLaHausse } from '../../src/lib/hausseDuChiffreDAffaires'
import { ECRITURES_LIBRES_ABSENTES } from '../../src/lib/ecrituresLibresDesExports'
import { decoderLeFichier, decouperLeFichier, tableauDuFichier } from '../../src/lib/contactsImportFichier'
import { importAEnvoyer, lireLesPaiements } from '../../src/lib/paiementsAssuranceMaladie'
import { estLignePartagee, identiteLigne, planExportDossier, planReinsertion } from '../../src/lib/sauvegarde'
import { DOSSIER, PLAN_DU_DOSSIER, declarationDe, ecranDeValidation, lireLeDossier, type Lu } from './commun.mts'
import { PARTS_PERSONNELLES_ABSENTES } from '../../src/lib/partsPersonnellesDesMoteurs'
import { AUCUNE_SAISIE_2035 } from '../../src/lib/saisies2035'
import { totauxRemises } from '../../src/lib/remiseParLigne'
import { etatDeLaSortieEcrite } from '../../src/lib/etatDeLaSortieEcrite'
import { dotationDeLExercice } from '../../src/lib/amortissements'
import { PIECES_DE_DECEMBRE } from './fichiers.mts'
import { confronterA2035, controlerLeFec } from '../fec/controleur.mjs'
import { referenceDUnePiece } from '../../src/lib/fec'
import { arrondirPourFormulaire, valeursDesCases } from '../../src/lib/cases2035'
import { estimerCotisationsUrssaf, recettesBrutesRetenues, type EntreeEstimation } from '../../src/lib/voletSocialPamc'
import { estimerLaRetraiteAffichee } from '../../src/lib/retraiteAffichee'
import type { FactureEmise, LigneBancaire, VoletSocialPamc } from '../../src/lib/types'
import { ceQueLaFactureImprime } from '../../src/lib/mentionsFigeesVue'
import { calculerEtatDas2 } from '../../src/lib/etatDas2'
import { amendesEnCharge } from '../../src/lib/amendesEnCharge'
import { assurancesVieEnCharge } from '../../src/lib/assurancesVieEnCharge'
import { chequesDuPassageDAnnee } from '../../src/lib/chequesDuPassageDAnnee'
import { DEVIS_DE_2026, ENTREPRISE_CLIENTE, FACTURE_REMISEE_DE_2026, HONORAIRES_DE_2026, PART_D_USAGE_MIXTE_DE_2026, SORTIE_DE_2026 } from './annees.mts'

const adresse = process.argv.slice(2).find((a) => !a.startsWith('--'))
if (!adresse) throw new Error('Donnez l’adresse d’une réplique neuve.')
const base = new URL(adresse).pathname.replace(/^\//, '')
if (base === '' || base === 'postgres') throw new Error(`Base « ${base} » refusée : la preuve ne se joue que sur une réplique.`)
const ICI = new URL('.', import.meta.url).pathname
const ADRESSE_DU_CHEF = 'chef-preuve@demonstration.invalid'

function psql(script: string, ...options: string[]) {
  const r = spawnSync('psql', [adresse!, '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', ...options], { input: script, encoding: 'utf8', maxBuffer: 1 << 30 })
  return { sortie: r.stdout, erreurs: r.stderr, code: r.status ?? -1 }
}
function requete(sql: string): string {
  const r = psql(sql)
  if (r.code !== 0) throw new Error(`Requête refusée : ${r.erreurs}\n${sql.slice(0, 300)}`)
  return r.sortie.trim()
}
const sous = (compte: string, sql: string) => requete(`set role authenticated;\nselect set_config('request.jwt.claims', '${JSON.stringify({ sub: compte, role: 'authenticated', aal: 'aal2' })}', false) \\g /dev/null\n${sql}`)

// ── 0. Ce que la production a déjà ──────────────────────────────────────────────────────────────────────────────────
if (requete(`select count(*) from dossiers where id = '${DOSSIER}'`) !== '0') throw new Error('La réplique porte déjà le dossier : la preuve se joue sur une réplique neuve.')
requete(`begin;\n${readFileSync(new URL('../../supabase/schema/reprise/categories_communes.sql', import.meta.url), 'utf8')}\ncommit;`)
const CHEF = requete(`select gen_random_uuid()`)
const CABINET = requete(`select gen_random_uuid()`)
requete(`insert into auth.users (id, email) values ('${CHEF}', '${ADRESSE_DU_CHEF}');
insert into cabinets (id, nom) values ('${CABINET}', 'Cabinet fictif de la preuve');
insert into cabinet_admins (user_id, cabinet_id, role, email) values ('${CHEF}', '${CABINET}', 'comptable_en_chef', '${ADRESSE_DU_CHEF}');
insert into options_des_cabinets (cabinet_id, module, ouverte) select '${CABINET}', m, true from unnest(array['tenue','facturation','assurance_maladie','assistant','facture_electronique','connexion_bancaire','honoraires','espace_client']) m on conflict (cabinet_id, module) do update set ouverte = true;`)

// ── 1. Le collage, d'un bloc ─────────────────────────────────────────────────────────────────────────────────────────
const texte = readFileSync(`${ICI}/demonstration.sql`, 'utf8')
const PARAMETRE = "select set_config('demo.adresse_du_chef', 'ADRESSE DU CHEF DU CABINET', true);"
if (texte.split(PARAMETRE).length !== 2) throw new Error('La ligne du paramètre n’est pas dans le script.')
const fichier = `${tmpdir()}/demonstration-preuve.sql`
writeFileSync(fichier, texte.replace(PARAMETRE, PARAMETRE.replace('ADRESSE DU CHEF DU CABINET', ADRESSE_DU_CHEF)))
const refusSansParametre = (() => { writeFileSync(`${tmpdir()}/demonstration-sans-parametre.sql`, texte); const r = psql('', '-1', '-f', `${tmpdir()}/demonstration-sans-parametre.sql`); return r.code !== 0 ? /Démonstration : [^\n]*/.exec(r.erreurs)?.[0] ?? r.erreurs.slice(0, 200) : 'ACCEPTÉ' })()
console.log(`0. sans le paramètre : ${refusSansParametre}`)
const t0 = Date.now()
const colle = psql('', '-1', '-f', fichier)
const duree = Date.now() - t0
if (colle.code !== 0) throw new Error(`Le collage a échoué (${duree} ms) : ${colle.erreurs.slice(-2000)}`)
console.log(`1. le collage : accepté en ${(duree / 1000).toFixed(1)} s ; ${/NOTICE: {2}(Démonstration[^\n]*)/.exec(colle.erreurs)?.[1] ?? '(aucun compte rendu)'}`)
const second = psql('', '-1', '-f', fichier)
console.log(`  un second collage : ${second.code !== 0 ? /Démonstration : [^\n]*/.exec(second.erreurs)?.[0] : 'ACCEPTÉ (faute)'}`)
// La date de dépôt des pièces : le script les insère sous le chef qu'il nomme, chacune à sa date ; sur une base qui tient la date
// de dépôt (la préparée 64), un chef qui n'est pas super-administrateur (celui de cette preuve) les voit toutes à l'instant du
// collage (une transaction, un seul instant). Aucun chiffre vérifié ici ne la lit : la ligne dit ce que la base a gardé.
{
  const [pieces, dates] = requete(`select count(*) || '|' || count(distinct created_at) from pieces where dossier_id = '${DOSSIER}'`).split('|')
  console.log(`  dates de dépôt des pièces : ${pieces} pièce(s), ${dates} date(s) distincte(s)${Number(pieces) > 1 && dates === '1' ? ' — toutes à l’instant du collage (la base tient la date de dépôt, le chef n’est pas super-administrateur)' : ''}`)
}
// L'identité de l'émetteur (DEMO10) : chaque facture validée du dossier a figé l'adresse, le SIRET et la dénomination « … EI » du
// dossier ; et ce que son papier imprime (`ceQueLaFactureImprime`, l'aperçu et le PDF) ne dit l'indemnité de 40 € qu'une fois.
{
  const factures = JSON.parse(sous(CHEF, `select coalesce(json_agg(f order by f.numero), '[]') from factures_emises f where f.dossier_id = '${DOSSIER}' and f.statut <> 'brouillon'`)) as FactureEmise[]
  const dossier = JSON.parse(sous(CHEF, `select row_to_json(d) from (select adresse, siret, denomination_imprimee, forme_juridique from dossiers where id = '${DOSSIER}') d`)) as { adresse: string | null; siret: string | null; denomination_imprimee: string | null; forme_juridique: string | null }
  const sansIdentite = factures.filter((f) => !f.mentions_figees || !f.emetteur_adresse || f.emetteur_adresse !== dossier.adresse || f.emetteur_siret !== dossier.siret || f.denomination_imprimee !== dossier.denomination_imprimee)
  const quaranteDeuxFois = factures.filter((f) => {
    const papier = ceQueLaFactureImprime(f)
    return ((papier?.conditions ?? []).join('\n') + '\n' + (f.mentions_legales ?? '')).match(/40\s*€/g)?.length !== 1 && f.type_client === 'assujetti'
  })
  console.log(`  l'émetteur des ${factures.length} factures validées : ${JSON.stringify(dossier)} ; sans cette identité : ${sansIdentite.length} ; une facture à une entreprise qui ne dit pas l'indemnité de 40 € une seule fois : ${quaranteDeuxFois.map((f) => f.numero).join(', ') || 'aucune'}`)
  if (!dossier.adresse || factures.length === 0 || sansIdentite.length > 0 || quaranteDeuxFois.length > 0) throw new Error('Une facture validée de la démonstration ne porte pas l’identité entière de son émetteur, ou redit l’indemnité.')
}

// ── 2 à 4. 2025 : l'empreinte, la 2035, la concordance, le FEC et son export ACD ─────────────────────────────────────
console.log(`2. verifier_exercice_valide(2025) sous le chef : ${sous(CHEF, `select verifier_exercice_valide('${DOSSIER}', ${ANNEE})`)}`)
const lire = (): Lu => lireLeDossier((sql) => sous(CHEF, sql), (t) => t)
const lu = lire()
const ex = lu.exercices.find((e) => e.annee === ANNEE)!
const e25 = ecranDeValidation(ANNEE, [ANNEE], lu, '2026-12-15')
// Relu comme la Clôture le relit : un instantané que lireInstantane2035 refuse s'y dit illisible.
const instantane = lireInstantane2035(ex.declaration)
if (!instantane) throw new Error(`l'instantané validé de 2025 est illisible pour l'application : ${JSON.stringify(ex.declaration).slice(0, 300)}`)
console.log(`  l'instantané relu par lireInstantane2035 : version ${instantane.version}, en-tête ${JSON.stringify((instantane as { entete?: unknown }).entete)}`)
const casesEcarts = Object.entries(instantane.cases).filter(([k, v]) => Math.round((e25.valeurs.get(k) ?? 0) * 100) !== Math.round(v * 100))
console.log(`3. la 2035 de 2025 recalculée : recettes ${e25.declaration.totalRecettes}, dépenses ${e25.declaration.totalDepenses}, résultat ${e25.declaration.resultat} ; `
  + `l'instantané validé : ${instantane.totalRecettes} / ${instantane.totalDepenses} / ${instantane.resultat} ; cases qui diffèrent : ${casesEcarts.length} sur ${Object.keys(instantane.cases).length}`)
console.log(`  concordance de la 2035 et des écritures : ${e25.concordance.concorde ? 'concorde' : `NE CONCORDE PAS (${JSON.stringify(e25.concordance.ecarts).slice(0, 300)})`}`)
const fec = formaterFec(numerotationValidee(lu.brouillon.filter((e) => e.date <= `${ANNEE}-12-31`), lu.aNouveaux, ex.valide_le, CHAMPS_BNC_EXPORTES), new Map(), MODELE.mode)
const lignesFec = fec.split('\n').filter((l) => l.trim() !== '').length - 1
const ecritures = new Set(fec.split('\n').slice(1).map((l) => l.split('\t').slice(0, 3).join('|')).filter((k) => k !== '')).size
const acd = mettreEnFormePourAcd(fec, REGLAGES_PROPOSES_ACD)
console.log(`4. le FEC de 2025 relu des colonnes figées (${nomFichierFec(requete(`select siret from dossiers where id = '${DOSSIER}'`) || null, ANNEE)}) : ${lignesFec} lignes, ${ecritures} écritures ; l'export ACD : ${acd.ok ? `${acd.ecritures} écritures, ${acd.octets.length} octets en Windows-1252` : `REFUSÉ (${JSON.stringify(acd).slice(0, 300)})`}`)
writeFileSync(`${tmpdir()}/demonstration-fec-2025.txt`, fec)
// Les quatre champs d'un BNC figés par la validation (FEC22b, le drapeau `CHAMPS_BNC_EXPORTES` levé) : chaque ligne validée de
// 2025 porte sa nature d'opération, et le FEC relu a vingt-deux colonnes.
{
  const figees = lu.brouillon.filter((e) => e.statut === 'validee' && e.date >= `${ANNEE}-01-01` && e.date <= `${ANNEE}-12-31`)
  const avecNature = figees.filter((e) => e.nature_operation !== null).length
  const colonnes = fec.split('\r\n')[0].split('\t')
  console.log(`  les quatre champs figés : ${avecNature} ligne(s) validée(s) sur ${figees.length} portent leur nature d'opération ; FEC relu à ${colonnes.length} colonnes (${colonnes.slice(18).join(', ')}) ; modes : ${[...new Set(figees.map((e) => e.mode_reglement ?? '(vide)'))].join(', ')}`)
  if (CHAMPS_BNC_EXPORTES !== null && (avecNature !== figees.length || colonnes.length !== 22)) throw new Error('2025 ne s’est pas figé avec ses quatre champs.')
}
// Le FEC jugé par le contrôleur indépendant (outils/fec/controleur.mjs : rien de src/), puis confronté à la 2035 validée et au
// solde du relevé du 31/12 ; et aucune PieceRef en double parmi les pièces du dossier, relues de la base (EXPDEMO).
{
  const controle = controlerLeFec(new TextEncoder().encode(fec), { exercice: ANNEE })
  const releve3112 = lu.controles.filter((k) => k.periode_fin === `${ANNEE}-12-31`).map((k) => k.solde_final)
  const face = confronterA2035(controle, instantane.cases, releve3112.length === 1 ? { compte: PLAN.banque, releve: releve3112[0] } : null)
  console.log(`  le contrôleur indépendant : ${controle.lignes.length} lignes, ${controle.ecritures} écritures, ${controle.fautes.length} faute(s)${controle.fautes.length ? ` (${controle.fautes.slice(0, 5).join(' | ')})` : ''}, ${controle.remarques.length} remarque(s)`)
  console.log(`  confronté à la 2035 validée : recettes ${face.recettes}, charges ${face.charges} + BV ${face.bv}, résultat ${face.resultat}, banque ${face.soldeBanque} ; écarts : ${face.ecarts.length ? face.ecarts.join(' | ') : 'aucun'}`)
  const balance706 = lu.brouillon.filter((e) => e.date >= `${ANNEE}-01-01` && e.date <= `${ANNEE}-12-31` && e.compte.startsWith('706'))
    .reduce((s, e) => s + (e.sens === 'credit' ? 1 : -1) * Math.round(Number(e.montant) * 100), 0)
  console.log(`  la Balance de 2025 (706…) : ${balance706 / 100} ; AA de la 2035 validée : ${instantane.cases.AA} ; ${balance706 === Math.round((instantane.cases.AA ?? 0) * 100) ? 'égales' : 'DIFFÉRENTES'}`)
  const refs = new Map<string, string[]>()
  for (const p of lu.pieces) { const r = referenceDUnePiece(p); refs.set(r, [...(refs.get(r) ?? []), p.id]) }
  const doubles = [...refs].filter(([, ids]) => ids.length > 1)
  console.log(`  PieceRef des ${lu.pieces.length} pièces relues : ${doubles.length === 0 ? 'aucune en double' : `EN DOUBLE : ${doubles.map(([r]) => r).join(', ')}`} ; noms de fichier distincts : ${new Set(lu.pieces.map((p) => p.nom_fichier)).size} ; clés « piece-N » : ${lu.pieces.filter((p) => /\/piece-\d+\.pdf$/.test(p.storage_path ?? '')).length}`)
}

// ── 4b. L'onglet Écritures au chargement (EcrituresTab.tsx) : rien « à régénérer », rien de déséquilibré, aucune rupture de la
// piste d'audit, rien d'attendu par « Générer » hors des pièces que la démonstration laisse — par les mêmes fonctions.
{
  const m = e25.m
  const aComptabiliser = piecesAComptabiliser(m.validees, lu.categories, m.acquisitions, m.ventes.sources)
  const analyse = analyserEcritures(lu.brouillon, aComptabiliser, false, m.paiements, MODELE, m.frontiere, exemplairesDesSources(m.validees, m.ventes.sources), m.banques, m.partsPersonnelles)
  const mouvementsDesVentes = mouvementsClassesParEncaissements(lu.lignes)
  const ruptures = rupturesPisteAudit(lu.brouillon.filter((e) => !ligneDUneVenteFacturee(e, mouvementsDesVentes)), idsMouvementsJustifiesParLeReleve(lu.lignes), PLAN, m.banques)
  console.log(`4b. l'onglet Écritures (frontière ${m.frontiere}) : ${analyse.piecesDesynchronisees.length} pièce(s) à régénérer, ${analyse.groupesDesequilibres.length} groupe(s) déséquilibré(s), `
    + `${analyse.piecesSansContrepartie.length} pièce(s) sans contrepartie, ${ruptures.length} rupture(s) de la piste d'audit ; « Générer » attend ${m.generation.pieces.length} pièce(s)`
    + `${m.generation.pieces.length ? ` (${m.generation.pieces.map((p) => p.nom_fichier).join(', ')})` : ''}`)
  if (analyse.piecesDesynchronisees.length + analyse.groupesDesequilibres.length + ruptures.length > 0) throw new Error('L’onglet Écritures dit des écritures à reprendre.')
}

// ── 5 et 6. 2026 : l'écran de Clôture, l'alerte, la facture en retard, l'assurance maladie ──────────────────────────
const e26 = ecranDeValidation(2026, [ANNEE], lu, '2026-12-15')
console.log(`5. l'écran de Clôture de 2026 (au 15/12/2026) : ${e26.etat.validable ? 'validable' : 'non validable'}`)
for (const p of e26.etat.prealables) console.log(`   ${p.bloquant ? '[bloquant]' : '[attention]'} ${p.id} : ${p.message}`)
// DEMO2-Q9 : 2025 clôturé (la Clôture n'offre plus « Clôturer l'exercice ») ; DEMO2-Q3 : l'estimation des cotisations de 2026,
// calculée comme la carte du volet social la calcule (VoletSocialCard.tsx), sur les lignes relues sous le chef.
console.log(`   exercices clôturés : ${sous(CHEF, `select coalesce(string_agg(annee::text, ', ' order by annee), 'aucun') from exercices_clotures where dossier_id = '${DOSSIER}'`)}`)
// DEMO-DONNEES (04/12/2026) : l'estimation de 2025 aussi (le volet social de 2025 posé par le script, sur la 2035 validée).
for (const an of [ANNEE, 2026]) {
  const f = arrondirPourFormulaire(an === 2026 ? e26.valeurs : ecranDeValidation(an, [ANNEE], lu, '2026-12-15').valeurs, an)
  const volet = JSON.parse(sous(CHEF, `select coalesce(row_to_json(v)::text, 'null') from volet_social_pamc v where dossier_id = '${DOSSIER}' and annee = ${an}`)) as VoletSocialPamc | null
  const debut = sous(CHEF, `select coalesce(max(date_debut)::text, '') from debuts_d_activite where dossier_id = '${DOSSIER}'`) || null
  const acre = sous(CHEF, `select coalesce(max(acre::text), '') from parametres_des_cotisations where dossier_id = '${DOSSIER}' and annee = ${an}`)
  if (volet === null) throw new Error(`Le volet social de ${an} n’est pas en base.`)
  const entree: EntreeEstimation = {
    annee: an, profession: volet.profession, remplacant: volet.remplacant, revenuBrutSocial: (f.get('DD') ?? 0) - (f.get('DC') ?? 0),
    revenuProfessionnelPositif: (f.get('CP') ?? 0) > 0, recettesBrutes: recettesBrutesRetenues(volet, f.get('AD') ?? 0).montant,
    honorairesConventionnes: volet.honoraires_conventionnes === null ? null : Number(volet.honoraires_conventionnes),
    depassements: volet.depassements === null ? null : Number(volet.depassements),
    parametres: { tenus: true, debutActivite: debut, acre: acre === '' ? null : acre === 'true', tauxDentiste: null },
  }
  const urssaf = estimerCotisationsUrssaf(entree)
  const retraite = estimerLaRetraiteAffichee(entree, { tenues: true, cumul: null, dispense: null, exoneration: { tenue: true, exoneration: null } })
  console.log(`   l'estimation des cotisations de ${an} (profession ${volet.profession}, début ${debut}, ACRE ${acre || 'non dite'}, DSAV ${volet.honoraires_conventionnes}, revenu brut social ${entree.revenuBrutSocial}) : `
    + `${urssaf.disponible ? `Urssaf ${urssaf.estimation.total} € sur une assiette de ${urssaf.estimation.assiette} €` : `INDISPONIBLE (${urssaf.motif})`} ; `
    + `retraite (${retraite.disponible ? `${retraite.estimation.caisse}) ${retraite.estimation.total / 100} €` : `indisponible : ${retraite.motif})`}`)
  if (urssaf.disponible) console.log(`     le détail : ${JSON.stringify(urssaf.estimation).slice(0, 1500)}`)
}
const sources = {
  dossierId: DOSSIER, piecesDeVente: lu.pieces.filter((p) => p.type_piece === 'vente'), lignes: lu.lignes, ventilations: [], reglements: [], categories: lu.categories,
  ventesFacturees: e26.m.ventes, encaissees: [], caisse: { dossierId: DOSSIER, enBase: true, lignes: lu.caisse, complete: true, motif: null }, ecrituresLibres: ECRITURES_LIBRES_ABSENTES,
}
const ca = chiffreDAffairesDesSources(sources, false, MODELE.mode)
if (!ca.ok) throw new Error(`Le chiffre d'affaires ne se calcule pas : ${ca.motif}`)
for (const jour of ['2026-12-15', '2027-01-15']) {
  // Le dossier de démonstration tient un seul compte : ses relevés contrôlés disent ses mois reçus (COTISR-Q2).
  const comptes = [{ compte: null, lignes: lu.lignes, controles: lu.controles }]
  const h = jugerLaHausse({ seuils: { hausse: 5, baisse: 5 }, aujourdHui: jour, releve: lu.lignes, comptes, vues: [], chiffreDAffaires: ca.chiffreDAffaires })
  const resume = h.etat === 'jugee'
    ? `${h.hausse ? 'HAUSSE' : ''}${h.baisse ? 'BAISSE' : ''}${!h.hausse && !h.baisse ? 'aucun seuil atteint' : ''} (`
      // Chaque période dit son verdict, comparée ou non (et pourquoi) : le déroulé les nomme une à une.
      + ([['trimestre', h.duTrimestre], ['cumul', h.duCumul], ['douze mois', h.surDouzeMois]] as const).map(([nom, c]) => `${nom} ${c === null
        ? 'sans objet'
        : c.etat === 'comparee' ? `${(c as { comparaison: { variationDixiemes: number } }).comparaison.variationDixiemes / 10} %` : JSON.stringify(c)}`).join(' ; ') + ')'
    : `${h.etat}${'raison' in h ? ` (${String(h.raison)}${'mois' in h ? ` ${(h.mois as string[]).join(', ')}` : ''})` : ''}`
  console.log(`6. l'alerte du chiffre d'affaires au ${jour} : ${resume}`)
}
console.log(`   seuils en base : ${sous(CHEF, `select seuil_de_hausse || ' % / ' || seuil_de_baisse || ' %' from seuils_du_chiffre_d_affaires where dossier_id = '${DOSSIER}'`)}`)
console.log(`   factures en retard au 15/12/2026 : ${sous(CHEF, `select count(*) || ' (' || string_agg(numero || ', ' || montant_ttc || ' €, échue le ' || date_echeance, ' ; ') || ')' from factures_emises f where dossier_id = '${DOSSIER}' and date_echeance < '2026-12-15' and not exists (select 1 from encaissements_factures e where e.facture_id = f.id)`)}`)
// DEMO-DONNEES (04/12/2026) : la facture de décembre 2025 restée due au 31/12 est encaissée en janvier 2026, et aucune facture
// de 2025 ne reste sans encaissement (sa fiche disait « reste … € » sans explication).
console.log(`   factures de 2025 encaissées en 2026 : ${sous(CHEF, `select coalesce(string_agg(f.numero || ' du ' || f.date_emission || ', ' || f.montant_ttc || ' € encaissés le ' || e.date_encaissement || ' (' || e.moyen || ', mouvement ' || coalesce(l.date::text || ' ' || l.libelle || ' ' || l.statut, 'aucun') || ')', ' ; '), 'aucune') from factures_emises f join encaissements_factures e on e.facture_id = f.id left join lignes_bancaires l on l.id = e.ligne_bancaire_id where f.dossier_id = '${DOSSIER}' and f.date_emission < '2026-01-01' and e.date_encaissement >= '2026-01-01'`)} ; `
  + `factures sans encaissement : ${sous(CHEF, `select coalesce(string_agg(numero, ', ' order by numero), 'aucune') from factures_emises f where dossier_id = '${DOSSIER}' and not exists (select 1 from encaissements_factures e where e.facture_id = f.id)`)}`)
console.log(`   paiements de l'assurance maladie non associés : ${sous(CHEF, `select count(*) from paiements_assurance_maladie p where dossier_id = '${DOSSIER}' and not exists (select 1 from paiements_assurance_maladie_mouvements a where a.paiement_id = p.id)`)} ; `
  + `mouvements à traiter : ${lu.lignes.filter((l) => l.statut === 'non_rapprochee').map((l) => `${l.date} ${l.libelle} ${l.montant}`).join(' | ')} ; pièces à valider : ${lu.pieces.filter((p) => p.statut === 'a_valider').length}`)

// ── 6b. Ce que les données ajoutées font paraître (DEMO3, 04/12/2026) : la DAS2 de 2026, les deux attentions des charges
// marquées, l'entreprise cliente, ses devis et la facture tirée. Par les modules des écrans, sur les lignes relues sous le chef.
{
  const das2 = calculerEtatDas2({
    annee: 2026, pieces: lu.pieces, categories: lu.categories, paiements: e26.m.paiements, partsDuReleve: e26.m.partsReleve,
    ecrituresLibres: ECRITURES_LIBRES_ABSENTES, motifDeLecture: null,
  })
  if (das2.etat !== 'calcule') throw new Error(`La DAS2 de 2026 ne se calcule pas : ${JSON.stringify(das2)}`)
  const ligne = (b: { noms: string[]; totalCentimes: number }) => `${b.noms.join(' / ')} ${b.totalCentimes / 100} €`
  console.log(`6b. la DAS2 de 2026 (seuil ${das2.millesime.seuil} €) : à déclarer ${das2.aDeclarer.map(ligne).join(' ; ') || 'personne'} ; pour mémoire ${das2.pourMemoire.map(ligne).join(' ; ') || 'personne'}`)
  const attendu = HONORAIRES_DE_2026.filter((h) => h.tiers === das2.aDeclarer[0]?.noms[0]).reduce((t, h) => t + h.ttc * 100, 0)
  if (das2.aDeclarer.length !== 1 || das2.aDeclarer[0].totalCentimes !== attendu || attendu !== 300_000 || das2.pourMemoire.length !== 1) {
    throw new Error('La DAS2 de 2026 n’est pas celle des données ajoutées : un bénéficiaire de 3 000 € à déclarer, un pour mémoire.')
  }
  const charges = { mode: MODELE.mode, lignes: lu.lignes, ventilations: [], categories: lu.categories, assujettiTva: false, frontiere: `${ANNEE}-12-31`,
    pieces: lu.pieces.filter((p) => p.statut === 'validee' && p.type_piece !== 'vente') }
  const amendes = amendesEnCharge(charges)
  const vies = assurancesVieEnCharge(charges)
  console.log(`   amendes en charge : ${amendes.map((a) => `${a.date} ${a.montant} € (${a.categorie})`).join(' ; ')} ; assurances-vie en charge : ${vies.length} (${[...new Set(vies.map((v) => v.categorie))].join(', ')}, ${vies.reduce((t, v) => t + (v.montant ?? 0), 0)} €)`)
  if (amendes.length !== 1 || vies.length !== 11) throw new Error('Les charges marquées ne sont pas celles des données ajoutées : une amende, onze versements.')
  const e = ENTREPRISE_CLIENTE
  console.log(`   l'entreprise cliente : ${sous(CHEF, `select string_agg(nom || ' (' || type_client || ', SIREN ' || siren || ')', ' ; ') from contacts where dossier_id = '${DOSSIER}'`)} ; `
    + `devis : ${sous(CHEF, `select string_agg(numero || ' du ' || date_emission || ' ' || montant_ttc || ' € ' || coalesce(reponse, 'en attente') || coalesce(' (facture ' || (select f.numero || ' du ' || f.date_emission || ', échue le ' || f.date_echeance from devis_factures df join factures_emises f on f.id = df.facture_id where df.devis_id = d.id) || ')', ''), ' ; ' order by date_emission) from devis d where dossier_id = '${DOSSIER}'`)}`)
  const tiree = sous(CHEF, `select f.statut || '|' || f.date_emission || '|' || f.type_client || '|' || f.tiers_siren from devis_factures df join factures_emises f on f.id = df.facture_id join devis d on d.id = df.devis_id where d.dossier_id = '${DOSSIER}' and d.date_emission = '${DEVIS_DE_2026.accepte.date}'`)
  if (tiree !== `validee|${DEVIS_DE_2026.accepte.facture.date}|assujetti|${e.siren}`) throw new Error(`La facture tirée du devis accepté n'est pas celle attendue : ${tiree}`)
}

// ── 6c. Les trois fonctions montrées en 2026 (DEMO-1210G, 10/12/2026) : la facture remisée, la part personnelle d'une pièce, la
// sortie d'un bien — relues sous le chef, jugées par les modules des écrans.
{
  // La facture remisée : sa ligne porte la remise et son motif, figés ; l'en-tête est la somme des lignes NETTES.
  const F = FACTURE_REMISEE_DE_2026
  const f = JSON.parse(sous(CHEF, `select row_to_json(x)::text from (select f.numero, f.statut, f.montant_ht::float8 as ht, f.montant_tva::float8 as tva, f.montant_ttc::float8 as ttc, json_agg(json_build_object('quantite', l.quantite::float8, 'prix_unitaire_ht', l.prix_unitaire_ht::float8, 'taux_tva', l.taux_tva::float8, 'remise_centimes', l.remise_centimes, 'remise_motif', l.remise_motif) order by l.ordre) as lignes from factures_emises f join facture_lignes l on l.facture_id = f.id where f.dossier_id = '${DOSSIER}' and f.date_emission = '${F.date}' and exists (select 1 from facture_lignes r where r.facture_id = f.id and r.remise_centimes is not null) group by f.id) x`)) as { numero: string; statut: string; ht: number; tva: number; ttc: number; lignes: { quantite: number; prix_unitaire_ht: number; taux_tva: number; remise_centimes: number | null; remise_motif: string | null }[] }
  const nets = totauxRemises(f.lignes, false)
  console.log(`6c. la facture remisée ${f.numero} (${f.statut}) : ${f.lignes.map((l) => `${l.quantite} × ${l.prix_unitaire_ht} €, remise ${(l.remise_centimes ?? 0) / 100} € (« ${l.remise_motif} »)`).join(' ; ')} ; en-tête ${f.ht} € HT, ${f.tva} € TVA, ${f.ttc} € TTC ; lignes nettes ${nets.montant_ht} / ${nets.montant_tva} / ${nets.montant_ttc}`)
  if (f.statut !== 'validee' || f.ht !== nets.montant_ht || f.ttc !== nets.montant_ttc || f.lignes[0].remise_centimes !== F.ligne.remise_centimes || f.lignes[0].remise_motif !== F.ligne.remise_motif || f.ttc !== 216) {
    throw new Error('La facture remisée n’est pas celle attendue : validée, sa remise figée, l’en-tête net.')
  }
  // La part personnelle : l'écriture de la pièce la porte au compte de l'exploitant, la 2035 de 2026 ne déduit que la charge.
  const P = PART_D_USAGE_MIXTE_DE_2026
  const piece = lu.pieces.find((x) => x.id === P.piece)!
  const ecriture = lu.brouillon.filter((e) => e.piece_id === P.piece).map((e) => `${e.compte} ${e.sens} ${e.montant}`).sort()
  const sansPart = valeursDesCases(declarationDe(2026, lu, e26.m, PARTS_PERSONNELLES_ABSENTES), AUCUNE_SAISIE_2035).valeurs
  const ecart = Math.round(((sansPart.get('BA') ?? 0) - (e26.valeurs.get('BA') ?? 0)) * 100)
  console.log(`   la part personnelle de la pièce du ${piece.date_piece} (${piece.tiers}, ${piece.montant_ttc} €) : ${piece.part_personnelle_raison}, ${piece.usage_pro_numerateur}/${piece.usage_pro_denominateur} professionnels, ${(piece.part_personnelle_centimes ?? 0) / 100} € personnels ; `
    + `son écriture : ${ecriture.join(' ; ')} ; la 2035 de 2026, BA ${e26.valeurs.get('BA')} (sans la part ${sansPart.get('BA')}, ${ecart / 100} € de moins)`)
  if (piece.part_personnelle_centimes !== 9470 || ecart !== 9470 || !ecriture.includes('108000 debit 94.7') || !ecriture.includes('606100 debit 284.1')) {
    throw new Error('La part personnelle n’est pas retranchée de la 2035 de 2026, ou l’écriture ne la porte pas à l’exploitant.')
  }
  // La sortie : son écriture à jour, la dotation de 2026 arrêtée à la veille (CH), la moins-value à court terme reportée en CK ; le
  // préalable `sorties-a-ecrire` muet, une seule dotation de 2026 restant à écrire (celle du bien qui reste).
  const S = SORTIE_DE_2026
  const sortie = lu.sorties.find((x) => x.id === S.id)!
  const bien = lu.immobilisations.find((i) => i.id === S.bien)!
  const etat = etatDeLaSortieEcrite({
    sortie, bien, compteImmobilisation: lu.natures.find((n) => n.id === bien.nature_id)?.compte_immobilisation ?? null, mode: MODELE.mode,
    ouverture: lu.aNouveaux.map((a) => a.date).sort()[0] ?? null, frontiere: frontiereDeValidation(lu.exercices.map((e) => e.annee)), aujourdhui: '2026-12-15', plan: PLAN_DU_DOSSIER,
    lignesDesSorties: lu.brouillon.filter((e) => e.sortie_id === sortie.id), dotationsDuBien: lu.brouillon.filter((e) => e.immobilisation_id === bien.id),
  })
  const pmv = e26.declaration.plusEtMoinsValues
  const dotationsEntieres = lu.immobilisations.reduce((t, i) => t + dotationDeLExercice(i, 2026), 0)
  const prealables = e26.etat.prealables.map((x) => x.id)
  console.log(`   la sortie du ${sortie.date_sortie} (${bien.libelle}, ${sortie.nature}) : l'écriture ${etat.etat} (${lu.brouillon.filter((e) => e.sortie_id === sortie.id).map((e) => `${e.compte} ${e.sens} ${e.montant}`).join(' ; ')}) ; `
    + `CH ${e26.valeurs.get('CH')} (les dotations entières de 2026 feraient ${Math.round(dotationsEntieres)}) ; court terme net ${pmv?.courtTermeNet}, long terme net ${pmv?.longTermeNet}, report ${pmv?.report2035B ? `${pmv.report2035B.case} ${pmv.report2035B.montant}` : 'aucun'}, CK ${e26.valeurs.get('CK')}, CB ${e26.valeurs.get('CB') ?? '—'} ; `
    + `sorties-a-ecrire : ${prealables.includes('sorties-a-ecrire') ? 'DIT' : 'muet'}`)
  // CH : la dotation entière du bien qui reste, et celle du bien sorti jusqu'à la veille de sa sortie, celle que son écriture porte.
  const autre = lu.immobilisations.filter((i) => i.id !== bien.id).reduce((t, i) => t + dotationDeLExercice(i, 2026), 0)
  const jusquALaVeille = lu.brouillon.filter((e) => e.sortie_id === sortie.id && e.compte.startsWith('68')).reduce((t, e) => t + Number(e.montant), 0)
  console.log(`   CH attendue : ${autre} (le bien qui reste) + ${jusquALaVeille} (le bien sorti, jusqu'à la veille) ; concordance de 2026 : ${e26.concordance.concorde ? 'concorde' : `${e26.concordance.ecarts.length} écart(s) — ${e26.concordance.ecarts.map((x) => `${x.libelle} ${x.date} 2035 ${x.declaration} / écritures ${x.ecritures} (${x.motif})`).join(' | ')}`}`)
  if (etat.etat !== 'a_jour' || pmv?.report2035B?.case !== 'CK' || prealables.includes('sorties-a-ecrire') || prealables.includes('sorties-a-reprendre') || pmv.refus.length > 0
    || Math.round((e26.valeurs.get('CH') ?? 0)) !== Math.round(autre + jusquALaVeille) || Math.round((e26.valeurs.get('CK') ?? 0) * 100) !== 32883) {
    throw new Error('La sortie n’est pas à jour, ou la 2035 de 2026 ne la compte pas en moins-value à court terme.')
  }
}

// ── 7. Les fichiers d'une démonstration en direct, relus par les modules d'import ─────────────────────────────────────
{
  const fin = lu.controles.filter((k) => k.periode_fin === '2026-11-30')[0]
  for (const f of ['releve-2026-12.csv', 'releve-2026-12.ofx']) {
    const r = new ReleveEnBase()
    r.lignes = lu.lignes.map((l) => ({ date: l.date, libelle: l.libelle, montant: l.montant, source_fichier: l.source_fichier ?? '', libelle_brut: l.libelle_brut ?? null }))
    const c = r.importer(f, readFileSync(`${ICI}/fichiers/${f}`, 'utf8'))
    console.log(`7. ${f} : ${c.inserees} mouvements nouveaux, ${c.doublons} doublons, ${c.ecartees} écartés ; contrôle ${c.controle ? `${c.controle.coherent ? 'cohérent' : 'INCOHÉRENT'} (solde initial ${c.controle.soldeInitial}, solde de novembre en base ${fin?.solde_final})` : 'aucun'}`)
    // DEMO3 : le relevé de janvier 2027, importé après celui de décembre, part de son solde du 31/12/2026.
    if (f !== 'releve-2026-12.csv') continue
    const avant = r.lignes.length
    const j = r.importer('releve-2027-01.csv', readFileSync(`${ICI}/fichiers/releve-2027-01.csv`, 'utf8'))
    const decembre = r.controles.get('releve-2026-12.csv')
    console.log(`7. releve-2027-01.csv (après décembre) : ${j.inserees} mouvements nouveaux ; contrôle ${j.controle ? `${j.controle.coherent ? 'cohérent' : 'INCOHÉRENT'} (solde initial ${j.controle.soldeInitial}, solde final de décembre ${decembre?.soldeFinal})` : 'aucun'}`)
    if (!j.controle?.coherent || j.controle.soldeInitial !== decembre?.soldeFinal) throw new Error('Le relevé de janvier 2027 ne se raccorde pas au solde du 31/12/2026.')
    const janvier = r.lignes.slice(avant).map((l, i) => ({ id: `janvier-${i}`, date: l.date, libelle: l.libelle, montant: l.montant, statut: 'non_rapprochee', prelevement_personnel: false, compte_bilan: null, encaissements_de_factures: false, mode_reglement: null }) as unknown as LigneBancaire)
    const cheques = chequesDuPassageDAnnee({ lignes: janvier, mode: MODELE.mode, anneesValidees: [ANNEE], citesParLeRegistre: new Set() })
    console.log(`   chèques du passage d'année nommés en 2027 : ${cheques.map((x) => `${x.date} ${x.montant} €`).join(' ; ') || 'aucun'}`)
    if (cheques.length !== 1) throw new Error('La remise de chèques de janvier 2027 n’est pas nommée.')
  }
  const octets = readFileSync(`${ICI}/fichiers/paiements-assurance-maladie-2026-12.csv`)
  const decode = decoderLeFichier(new Uint8Array(octets), 'cabinet')
  if (!('texte' in decode)) throw new Error(`Le fichier des paiements ne se décode pas : ${JSON.stringify(decode)}`)
  const decoupe = decouperLeFichier(decode.texte, ';', 'cabinet')
  if ('refus' in decoupe) throw new Error(decoupe.refus)
  const tableau = tableauDuFichier(decoupe.enregistrements, true)
  const lecture = lireLesPaiements(tableau.lignes, { parts: [
    { part: 'obligatoire', journee: 0, montant: 3, statut: 5, regime: 1, caisse: 2 },
    { part: 'complementaire', journee: 0, montant: 4, statut: 5, regime: null, caisse: null },
  ] })
  const envoi = importAEnvoyer(lecture)
  console.log(`   paiements-assurance-maladie-2026-12.csv : colonnes ${tableau.colonnes.join(' | ')} ; ${lecture.lignes} lignes lues, ${lecture.ecartees.length} parts écartées ; `
    + `${envoi?.paiements.length ?? 0} agrégats (${envoi?.paiements.map((p) => `${p.date_journee_comptable} ${p.part} ${p.montant_centimes / 100} €`).join(', ')})`)
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  for (const p of PIECES_DE_DECEMBRE) {
    const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(`${ICI}/fichiers/${p.fichier}`)), verbosity: 0 }).promise
    const contenu = await (await doc.getPage(1)).getTextContent()
    const texteDuPdf = contenu.items.map((i) => ('str' in i ? i.str : '')).join(' ')
    const ttc = `${p.ttc.toFixed(2).replace('.', ',')} €`
    console.log(`   ${p.fichier} : ${texteDuPdf.includes(ttc) && texteDuPdf.includes(p.numero) ? 'texte lisible' : 'TEXTE ILLISIBLE'} (${p.fournisseur}, ${p.numero}, TTC ${ttc}) ; débit au relevé : ${readFileSync(`${ICI}/fichiers/releve-2026-12.csv`, 'utf8').includes(p.ttc.toFixed(2).replace('.', ',')) ? 'oui' : 'NON'}`)
  }
}

// ── 8. La sauvegarde, la suppression, la restauration ────────────────────────────────────────────────────────────────
{
  const empreinteAvant = requete(`select empreinte from exercices_valides where dossier_id = '${DOSSIER}' and annee = ${ANNEE}`)
  const contenu: Record<string, Record<string, unknown>[]> = {}
  for (const { table, chemin } of planExportDossier()) {
    const filtre = chemin.acces === 'le_dossier' ? `id = '${DOSSIER}'`
      : chemin.acces === 'direct' ? `dossier_id = '${DOSSIER}'`
        : chemin.acces === 'partage' ? `dossier_id = '${DOSSIER}' or dossier_id is null`
          : chemin.acces === 'par_parent' ? (() => {
            const ids = (contenu[chemin.parent] ?? []).map((l) => String(l.id))
            return ids.length === 0 ? 'false' : `${chemin.colonne} in (${ids.map((i) => `'${i}'`).join(',')})`
          })() : 'false'
    contenu[table] = JSON.parse(sous(CHEF, `select coalesce(json_agg(x), '[]') from ${table} x where ${filtre}`)) as Record<string, unknown>[]
  }
  const lignes = Object.values(contenu).reduce((n, l) => n + l.length, 0)
  const plan = planReinsertion(contenu)
  console.log(`8. la sauvegarde sous le chef : ${lignes} lignes, ${Object.values(contenu).filter((l) => l.length > 0).length} tables ; tables hors de l'ordre : ${plan.tablesIgnorees.join(', ') || 'aucune'}`)
  // LE RETRAIT (INAL5, migration `depart_du_client`, 291) : sous le chef, la base refuse la ligne d'un dossier qui porte un exercice
  // validé dont le paquet d'archive n'a pas été téléchargé — et celui de 2025 ne se fabrique pas ici, la démonstration ne déposant
  // aucun fichier (`lireLePaquet` refuse un original illisible). Le super-administrateur seul le retire, comme l'écran le dit.
  const SUPER = requete(`select gen_random_uuid()`)
  requete(`insert into auth.users (id, email) values ('${SUPER}', 'super-preuve@demonstration.invalid'); insert into super_admins (user_id) values ('${SUPER}');`)
  const parLeChef = psql(`set role authenticated;\nselect set_config('request.jwt.claims', '${JSON.stringify({ sub: CHEF, role: 'authenticated', aal: 'aal2' })}', false) \\g /dev/null\ndelete from dossiers where id = '${DOSSIER}';`)
  const refusDuChef = /paquet d’archive n’a pas été téléchargé pour l’exercice validé 2025/.exec(parLeChef.erreurs)
  console.log(`  la suppression par le chef : ${parLeChef.code !== 0 && refusDuChef ? 'refusée (le paquet d’archive de 2025 n’a pas été téléchargé)' : `INATTENDU : ${parLeChef.erreurs || 'acceptée'}`}`)
  if (parLeChef.code === 0 || !refusDuChef) throw new Error('La suppression par le chef n’a pas été refusée par la garde du départ.')
  const retires = sous(SUPER, `with r as (delete from dossiers where id = '${DOSSIER}' returning 1) select count(*) from r;`)
  console.log(`  la suppression par le super-administrateur : ${retires} dossier retiré`)
  if (retires !== '1') throw new Error('Le super-administrateur n’a pas retiré le dossier.')
  const instructions: string[] = []
  const lit = (s: string) => `'${s.replaceAll("'", "''")}'`
  const chunk = <T,>(l: readonly T[], n: number): T[][] => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, (i + 1) * n))
  for (const etape of plan.etapes) {
    const presentes = new Set((JSON.parse(requete(`select coalesce(json_agg(x), '[]') from ${etape.table} x where ${etape.lignes.some((l) => estLignePartagee(etape.table, l)) ? 'dossier_id is null' : 'false'}`)) as Record<string, unknown>[]).map((l) => identiteLigne(etape.table, l)))
    const aEcrire = etape.lignes.filter((l) => !estLignePartagee(etape.table, l) || !presentes.has(identiteLigne(etape.table, l)))
    const parForme = new Map<string, Record<string, unknown>[]>()
    for (const l of aEcrire) { const k = JSON.stringify(Object.keys(l).sort()); parForme.set(k, [...(parForme.get(k) ?? []), l]) }
    for (const lot of [...parForme.values()].flatMap((l) => chunk(l, 500))) {
      const cols = [...new Set(lot.flatMap((l) => Object.keys(l)))].join(', ')
      instructions.push(`insert into ${etape.table} (${cols}) select ${cols} from json_populate_recordset(null::${etape.table}, $J$${JSON.stringify(lot)}$J$::json);`)
    }
  }
  for (const passe of plan.secondePasse) for (const v of passe.valeurs) instructions.push(`update ${passe.table} set ${passe.colonne} = ${lit(String(v.valeur))} where id = '${v.id}';`)
  sous(SUPER, instructions.join('\n'))
  console.log(`  restauré par un super-administrateur (${instructions.length} instructions) ; verifier_exercice_valide : ${sous(CHEF, `select verifier_exercice_valide('${DOSSIER}', ${ANNEE})`)} ; `
    + `empreinte : ${requete(`select empreinte from exercices_valides where dossier_id = '${DOSSIER}' and annee = ${ANNEE}`) === empreinteAvant ? 'la même' : 'DIFFÉRENTE'}`)
  const apres = lire()
  const fecApres = formaterFec(numerotationValidee(apres.brouillon.filter((e) => e.date <= `${ANNEE}-12-31`), apres.aNouveaux, apres.exercices.find((e) => e.annee === ANNEE)!.valide_le, CHAMPS_BNC_EXPORTES), new Map(), MODELE.mode)
  console.log(`  le FEC de 2025 relu du dossier restauré : ${fecApres === fec ? 'identique à l’octet' : 'DIFFÉRENT'} ; plan du dossier : ${PLAN.banque}`)
}
