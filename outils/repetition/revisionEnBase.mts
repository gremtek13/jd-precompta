// LA RÉVISION ET LES ÉCRITURES LIBRES, EN BASE (25/12/2026) — ce que la répétition en base (enBase.mts, 10L et 12L) ne jouait pas
// des écritures libres de l'expert-comptable, et la révision des comptes, qu'aucune passe ne jouait : sur une RÉPLIQUE, dans un
// dossier BNC neuf en trésorerie (exonéré, aucun relevé, aucune pièce comptée), sous la session de chaque compte, par les
// fonctions de src/lib que l'écran appelle (le module qui juge AVANT le clic, puis la même fonction SQL ou la même requête, par
// le PostgREST de poche). Un dossier sans autre source que ses écritures libres : chaque chiffre qu'elles font (la 2035 par
// lib/ecrituresLibresDeLa2035.ts, la balance du brouillon, le FEC numéroté, l'écart déclaré) se recalcule à la main ici et se
// confronte.
//
// Les gestes :
//   A. les écritures libres de 2025 — sous un poste avec une pièce citée, « hors de la 2035 », une troisième retirée ; une
//      modification (la version lue), puis la même sur une version périmée ; la pièce citée qu'on supprime, qu'on fait changer de
//      dossier ou dont on remplace le fichier ; le membre de l'équipe non affecté et le client « toutes les cases » qui tentent
//      chaque geste ;
//   B. la révision de 2025 — le seuil, une décision par solde (une pièce et un document cités), son remplacement, la pièce citée
//      qu'on supprime, une conclusion de cycle et son remplacement périmé, une note, le dossier permanent (un document cité, qu'on
//      supprime, puis retiré) ; le membre et le client sur chaque geste ;
//   C. la validation de 2025 (la demande composée comme Clôture : numeroterFec, instantane2035), puis : une écriture dans
//      l'exercice figé, la modification et le retrait d'une figée, sa contre-passation (deux fois), la pièce qu'elle cite
//      remplacée ou supprimée ;
//   D. la frontière de la tenue : un second cabinet sans le module « tenue », son chef qui tente l'écriture libre, la situation
//      publiée et la validation.
// Pour chaque geste, un verdict : PASSE (la base écrit, la relecture le trouve), REFUSÉ, DIT (la base refuse et l'écran le disait :
// son module, ou une lecture qui n'offre pas le geste), DÉFAUT (un écart). L'outil sort en 1 sur un DÉFAUT que `--attendus=` ne
// nomme pas.
//
//     node outils/repetition/lancer.mjs --revision postgresql://postgres@127.0.0.1:<port>/<base>
//
// L'outil REFUSE une base nommée `postgres` : il écrit. Il pose en superutilisateur ce que l'application ne fait pas (les cabinets,
// leurs comptes, l'accès client, les pièces et le document déposés avec leur objet de stockage).
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { brancherLaPoche, supabase as poche } from './postgrestDePoche.mts'
import { MODELE, PLAN } from '../../src/test/repetitionTiree'
import {
  composerEcrituresLibres, ecartDeclare, ecritureLibrePourLaBase, refusDeLEcritureLibre, MOTS_DE_LA_BASE,
  type ContexteDEcritureLibre, type LigneDEcritureLibre, type SaisieDEcritureLibre,
} from '../../src/lib/ecritureLibre'
import {
  contrePasserEcritureLibre, enregistrerEcritureLibre, lireLesCitationsDesEcrituresLibres, lireLesEcrituresLibres, retirerEcritureLibre,
} from '../../src/lib/ecrituresLibresLecture'
import { ecrituresLibresPourLesMoteurs } from '../../src/lib/ecrituresLibresVue'
import { depensesCompteesSous, lignesDeResultatLibresDeLaPeriode, recettesComptees } from '../../src/lib/ecrituresLibresDeLa2035'
import type { EcritureLibreDeLEtat } from '../../src/lib/ecrituresLibresDesExports'
import {
  composerLaContrePassation, contrePassationPourLaBase, refusDeLaContrePassation, saisieProposeeDeLaContrePassation,
} from '../../src/lib/contrePassationDesEcrituresLibres'
import { refusDeSuppressionParLesEcrituresLibres, remplacementDuFichierRetenu } from '../../src/lib/pieceCiteeParUneEcritureLibre'
import { argumentsDeJustifierSolde, chaineDesDecisions, etatDuSolde, refusDeJustifierSolde, refusDuRetraitDUneSource, type ContexteDeJustification, type DecisionComposee } from '../../src/lib/revision'
import { argumentsDeConclureCycle, argumentsDeNoterRevision, argumentsDeRevoirCycle, refusDeConclureCycle, refusDeRevoirCycle, type ContexteDesCycles } from '../../src/lib/revisionRevue'
import { argumentsDeFixerSeuil, refusDeFixerSeuil } from '../../src/lib/revueAnalytique'
import { argumentsDeConsigner, argumentsDeRetirer, refusDeConsigner, refusDuRetraitParLeDossierPermanent } from '../../src/lib/dossierPermanent'
import { estOuvert } from '../../src/lib/modulesDuCabinet'
import { lireLesModulesDuDossier } from '../../src/lib/optionsDuCabinetLecture'
import { CHAMPS_BNC_NON_EXPORTES, formaterFec, numeroterFec } from '../../src/lib/fec'
import { OPERATIONS_DE_CAISSE_ABSENTES } from '../../src/lib/controlesDeLaCaisse'
import { calculerDeclaration2035 } from '../../src/lib/declaration2035'
import { arrondirPourFormulaire, valeursDesCases } from '../../src/lib/cases2035'
import { AUCUNE_SAISIE_2035 } from '../../src/lib/saisies2035'
import { demandeDeValidation, frontiereDeValidation, instantane2035 } from '../../src/lib/validationExercice'
import { paiementsDesPieces } from '../../src/lib/rattachement'
import { AUCUN_PAIEMENT_PAR_LA_CAISSE } from '../../src/lib/rattachement'
import { SANS_ACOMPTE, ventesFacturees } from '../../src/lib/ventesFacturees'
import { AUCUNE_PIECE_CITEE } from '../../src/lib/facturesSources'
import { SORTIES_ABSENTES } from '../../src/lib/sortieDImmobilisation'
import { VEHICULES_AU_REEL_ABSENTS } from '../../src/lib/vehiculesAuReelDeLa2035'
import { aujourdHuiAParis } from '../../src/lib/format'
import { composerLaSituation, type SituationDuMoteur } from '../../src/lib/situationsPubliees'
import { CAISSE_ABSENTE } from '../../src/lib/recettesDeCaisse'
import { PARTS_PERSONNELLES_ABSENTES } from '../../src/lib/partsPersonnellesDesMoteurs'
import type { Categorie, EcritureBrouillon } from '../../src/lib/types'

const adresse = process.argv.find((a) => a.startsWith('postgresql://'))
if (!adresse || /\/postgres(\?|$)/.test(adresse)) throw new Error('revisionEnBase : une réplique, jamais une base `postgres`')
// Les défauts DÉJÀ ÉTABLIS, qui ne font pas échouer la passe : P3-INTEG (19/12/2026), la pièce qu'une écriture libre figée cite
// change de fichier sans que l'empreinte de l'exercice le voie — la 63 (`piece_citee_par_une_ecriture_libre_figee`, en production
// depuis le 25/12/2026, 335) le ferme : sur une réplique qui la porte, ces deux lignes deviennent des refus et l'outil le dit ;
// elles restent attendues pour une réplique d'avant elle.
const CONNUS = ['fige-piece-fichier:chef', 'fige-empreinte:chef']
const attendus = new Set([...CONNUS, ...(process.argv.find((a) => a.startsWith('--attendus='))?.slice(11) ?? '').split(',').filter(Boolean)])

// ── La base ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
function requete(sql: string): string {
  const r = spawnSync('psql', [adresse!, '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8', maxBuffer: 1 << 28 })
  if (r.status !== 0) throw new Error(`Requête refusée : ${r.stderr}\n${sql.slice(0, 400)}`)
  return r.stdout.trim()
}
const RUN = randomBytes(4).toString('hex')
const uuid = (genre: string, n: number) => `${RUN}-0000-4000-8${genre}-${String(n).padStart(12, '0')}`
const [CHEF, MEMBRE, CLIENT, CHEF2] = [uuid('001', 1), uuid('001', 2), uuid('001', 3), uuid('001', 4)]
const [CABINET, CABINET2] = [uuid('002', 1), uuid('002', 2)]
const [D, D2] = [uuid('003', 1), uuid('003', 2)]
const AUJOURDHUI = aujourdHuiAParis()
// L'ANNÉE DES GESTES, TIRÉE DU JOUR DE PARIS DE L'HORLOGE (25/12/2026) : l'exercice ouvert AN porte une pièce du 2 mars, une
// contre-passation, une écriture et une situation au 30 juin, tous ÉCOULÉS ; AN est l'année en cours dès le 1er juillet, sinon la
// précédente (sous une horloge de janvier, l'outil arrêtait une situation à venir, que l'écran refuse à bon droit). N, l'exercice
// révisé puis validé, la précède. L'année en cours des écrans (`anneeCourante`) reste celle du jour, AN_EN_COURS.
const AN_EN_COURS = Number(AUJOURDHUI.slice(0, 4))
const AN = AUJOURDHUI >= `${AN_EN_COURS}-07-01` ? AN_EN_COURS : AN_EN_COURS - 1
const N = AN - 1 // l'exercice révisé puis validé

// ── Le compte rendu ─────────────────────────────────────────────────────────────────────────────────────────────────────
type Verdict = 'PASSE' | 'REFUSÉ, DIT' | 'DÉFAUT'
const echecs: string[] = []
function noter(cle: string, geste: string, qui: string, verdict: Verdict, preuve: string) {
  console.log(`${verdict.padEnd(12)} ${geste} [${qui}] — ${preuve}`)
  if (verdict === 'DÉFAUT' && !attendus.has(`${cle}:${qui}`)) echecs.push(`${cle}:${qui}`)
}
function exiger(vrai: boolean, quoi: string) { if (!vrai) throw new Error(`revisionEnBase : ${quoi}`) }
type ErreurPg = { code?: string; message?: string } | null
const dire = (e: ErreurPg) => (e ? `${e.code ?? '?'} « ${String(e.message ?? '').slice(0, 220)} »` : 'acceptée')
/** Le verdict d'un geste que l'écran juge : `dit` le refus du module (nul : permis), `e` la réponse de la base. */
function juger(cle: string, geste: string, qui: string, dit: string | null, e: ErreurPg, ecrit: () => boolean) {
  if (dit === null) {
    if (e === null && ecrit()) noter(cle, geste, qui, 'PASSE', 'écrit, relu')
    else noter(cle, geste, qui, 'DÉFAUT', e ? `l’écran le permet, la base refuse : ${dire(e)}` : 'la base dit « écrit », la relecture ne le trouve pas')
  } else if (e !== null) noter(cle, geste, qui, 'REFUSÉ, DIT', `l’écran : « ${dit.slice(0, 140)} » ; la base : ${dire(e)}`)
  else noter(cle, geste, qui, 'DÉFAUT', `l’écran refuse (« ${dit.slice(0, 140)} »), la base ÉCRIT`)
}
/** Le même, quand l'écran rend le refus de la base en texte (les fonctions de lecture d'écritures libres). */
const enErreur = (m: string | null): ErreurPg => (m === null ? null : { code: '—', message: m })

// ── 0. Les cabinets, leurs comptes, les dossiers, l'accès client, les pièces ─────────────────────────────────────────────
const MODULES = ['tenue', 'facturation', 'assurance_maladie', 'assistant', 'facture_electronique', 'connexion_bancaire', 'honoraires', 'espace_client']
requete(`insert into auth.users (id, email) values ('${CHEF}', 'chef-${RUN}@revision.invalid'), ('${MEMBRE}', 'membre-${RUN}@revision.invalid'),
    ('${CLIENT}', 'client-${RUN}@revision.invalid'), ('${CHEF2}', 'chef2-${RUN}@revision.invalid');
  insert into cabinets (id, nom) values ('${CABINET}', 'Cabinet de la révision ${RUN}'), ('${CABINET2}', 'Cabinet sans la tenue ${RUN}');
  insert into cabinet_admins (user_id, cabinet_id, role, email) values ('${CHEF}', '${CABINET}', 'comptable_en_chef', 'chef-${RUN}@revision.invalid'),
    ('${MEMBRE}', '${CABINET}', 'comptable', 'membre-${RUN}@revision.invalid'), ('${CHEF2}', '${CABINET2}', 'comptable_en_chef', 'chef2-${RUN}@revision.invalid');
  insert into options_des_cabinets (cabinet_id, module, ouverte) select c, m, not (c = '${CABINET2}' and m = 'tenue')
    from unnest(array['${CABINET}', '${CABINET2}']::uuid[]) c, unnest(array[${MODULES.map((m) => `'${m}'`).join(',')}]) m
    on conflict (cabinet_id, module) do update set ouverte = excluded.ouverte;`)
// Chaque chef crée son dossier sous sa session, comme « Nouveau dossier » (le cabinet posé par la base).
function sousSession(compte: string, sql: string) {
  requete(`set role authenticated; select set_config('request.jwt.claims', '${JSON.stringify({ sub: compte, role: 'authenticated' })}', false);\n${sql}`)
}
sousSession(CHEF, `insert into dossiers (id, nom, code_naf, libelle_naf, siret) values ('${D}', 'RÉVISION ${RUN}', '86.90E', 'Activités des professionnels de la rééducation', '73282932000074');
  update dossiers set statut_tva = 'exonere', article_exoneration = 'cgi_261_4_1' where id = '${D}';`)
sousSession(CHEF2, `insert into dossiers (id, nom, code_naf, libelle_naf) values ('${D2}', 'SANS TENUE ${RUN}', '86.90E', 'Activités des professionnels de la rééducation');`)
exiger(requete(`select mode_comptable from dossiers where id = '${D}'`) === 'tresorerie', 'le dossier n’est pas en trésorerie')
requete(`insert into memberships (user_id, dossier_id, role, email, droit_dossier, droit_banque, droit_caisse, droit_ventes, droit_comptes, droit_achats, droit_frais, droit_documents)
  values ('${CLIENT}', '${D}', 'client', 'client-${RUN}@revision.invalid', true, true, true, false, true, true, true, true);`)
// Trois pièces validées (non payées : en trésorerie, aucune ne compte) et un document, chacun avec son objet de stockage.
const [P1, P2, P3, P4] = [uuid('006', 1), uuid('006', 2), uuid('006', 3), uuid('006', 4)]
const DOC = uuid('007', 1)
const chemin = (n: number, ext = 'pdf') => `${D}/${Date.now()}-${String(n).repeat(32).slice(0, 32)}.${ext}`
const hex = (n: number) => String(n).repeat(64).slice(0, 64)
requete([[P1, 1, `${N}-06-10`], [P2, 2, `${N}-07-01`], [P3, 3, `${N}-08-01`], [P4, 4, `${AN}-03-02`]].map(([id, n, date]) => `
  insert into storage.objects (bucket_id, name, owner) values ('pieces', '${chemin(n as number)}', '${CHEF}');
  insert into pieces (id, dossier_id, uploaded_by, source, storage_path, nom_fichier, storage_hash, date_piece, tiers, montant_ht, montant_tva, montant_ttc, type_piece, statut)
  values ('${id}', '${D}', '${CHEF}', 'upload', '${chemin(n as number)}', 'piece-${n}.pdf', '${hex(n as number)}', '${date}', 'Fournisseur fictif', 120, 0, 120, 'achat', 'validee');`).join('\n')
  + `\n insert into storage.objects (bucket_id, name, owner) values ('pieces', '${D}/documents/${Date.now()}-${'d'.repeat(32)}.pdf', '${CHEF}');
  insert into documents_divers (id, dossier_id, storage_path, nom_fichier, categorie, storage_hash, deposant)
  values ('${DOC}', '${D}', '${D}/documents/${Date.now()}-${'d'.repeat(32)}.pdf', 'statuts.pdf', 'autre', '${'d'.repeat(64)}', '${CHEF}');`)
console.log(`0. dossier ${D} (BNC, trésorerie, exonéré) au cabinet ${CABINET} ; chef ${CHEF}, membre non affecté ${MEMBRE}, client ${CLIENT} ; cabinet sans la tenue ${CABINET2}, dossier ${D2}`)

// ── Les lectures de l'écran ─────────────────────────────────────────────────────────────────────────────────────────────
async function lesLibres(sous: string, dossier = D) {
  brancherLaPoche(adresse!, sous)
  const lu = await lireLesEcrituresLibres(dossier)
  return lu
}
function brouillon(dossier = D): EcritureBrouillon[] {
  const t = requete(`select coalesce(json_agg(e order by e.date, e.id), '[]') from ecritures_brouillon e where dossier_id = '${dossier}'`)
  return (JSON.parse(t) as EcritureBrouillon[]).map((e) => ({ ...e, montant: Number(e.montant) }))
}
const anneesValidees = () => requete(`select coalesce(string_agg(annee::text, ','), '') from exercices_valides where dossier_id = '${D}'`).split(',').filter(Boolean).map(Number)
const contexte = (): ContexteDEcritureLibre => ({ mode: 'tresorerie', frontiere: frontiereDeValidation(anneesValidees()), ouverture: null, aujourdhui: AUJOURDHUI })
const ligne = (compte: string, sens: 'debit' | 'credit', centimes: number, poste2035: string | null = null): LigneDEcritureLibre => ({ compte, sens, centimes, poste2035, compteLib: null })

/** Un geste d'écriture libre, jugé par le module puis passé par `enregistrerEcritureLibre` sous la session de `qui`. */
async function passer(cle: string, geste: string, qui: [string, string], saisie: SaisieDEcritureLibre, id: string | null, piece: string | null,
  version: number | null, verifie: () => boolean): Promise<void> {
  const refus = refusDeLEcritureLibre(saisie, contexte())
  const proposees = composerEcrituresLibres(saisie, contexte())
  brancherLaPoche(adresse!, qui[1])
  const m = await enregistrerEcritureLibre(D, ecritureLibrePourLaBase(saisie, id, piece), proposees ?? [], version)
  juger(cle, geste, qui[0], refus[0]?.message ?? null, enErreur(m), verifie)
}
const chef: [string, string] = ['chef', CHEF]
const membre: [string, string] = ['membre non affecté', MEMBRE]
const client: [string, string] = ['client toutes cases', CLIENT]
const libresEnBase = () => JSON.parse(requete(`select coalesce(json_agg(e order by exercice, numero), '[]') from ecritures_libres e where dossier_id = '${D}'`)) as EcritureLibreDeLEtat[]

// ── A. Les écritures libres de N ────────────────────────────────────────────────────────────────────────────────────────
const E1: SaisieDEcritureLibre = {
  date: `${N}-06-30`, libelle: 'Fournitures de bureau omises', motif: 'Facture retrouvée après la clôture du mois', avecExtourne: false,
  lignes: [ligne('606400', 'debit', 12000, 'Fournitures de bureau, frais de documentation, de correspondance et de téléphone'), ligne('108000', 'credit', 12000)],
}
const E2: SaisieDEcritureLibre = {
  date: `${N}-09-15`, libelle: 'Pénalité de retard', motif: 'Pénalité non déductible, sortie de la déclaration', avecExtourne: false,
  lignes: [ligne('671200', 'debit', 5000), ligne('108000', 'credit', 5000)],
}
const E3: SaisieDEcritureLibre = {
  date: `${N}-11-02`, libelle: 'Honoraires rétrocédés', motif: 'Écriture passée par erreur, à retirer', avecExtourne: false,
  lignes: [ligne('622600', 'debit', 3000, 'Honoraires rétrocédés'), ligne('108000', 'credit', 3000)],
}
await passer('el-poste', 'A1. écriture libre sous un poste, pièce citée (enregistrer_ecriture_libre)', chef, E1, null, P1, null,
  () => libresEnBase().some((e) => e.libelle === E1.libelle && e.piece_citee_id === P1))
await passer('el-hors', 'A2. écriture libre hors de la 2035', chef, E2, null, null, null, () => libresEnBase().some((e) => e.libelle === E2.libelle))
await passer('el-retiree', 'A3. une troisième, à retirer', chef, E3, null, null, null, () => libresEnBase().some((e) => e.libelle === E3.libelle))
// Le membre non affecté et le client : l'écran ne leur montre pas le dossier (la liste du membre, `admin_du_dossier` ; l'espace
// client n'a pas l'onglet Écritures) ; la base doit refuser l'appel direct.
for (const qui of [membre, client]) {
  brancherLaPoche(adresse!, qui[1])
  const m = await enregistrerEcritureLibre(D, ecritureLibrePourLaBase(E3, null, null), composerEcrituresLibres(E3, contexte()), null)
  const lu = await lireLesEcrituresLibres(D)
  const voit = lu.etat === 'lues' ? lu.ecritures.length : -1
  noter('el-intrus', 'A4. passer une écriture libre', qui[0], m !== null && voit === 0 ? 'REFUSÉ, DIT' : 'DÉFAUT',
    `la base : ${m ?? 'ÉCRIT'} ; il lit ${voit} écriture(s) libre(s) (${lu.etat})`)
}
// A5. La modification de E1 : 150 € au lieu de 120, sous la version lue ; puis la même sur la version d'avant.
{
  const lu = await lesLibres(CHEF)
  const e1 = lu.etat === 'lues' ? lu.ecritures.find((e) => e.libelle === E1.libelle) : undefined
  exiger(!!e1, 'E1 ne se relit pas')
  const modifiee = { ...E1, lignes: [{ ...E1.lignes[0], centimes: 15000 }, { ...E1.lignes[1], centimes: 15000 }] }
  await passer('el-modif', 'A5. modifier une écriture libre (version lue)', chef, modifiee, e1!.id, P1, e1!.version,
    () => libresEnBase().find((e) => e.id === e1!.id)?.lignes[0]?.centimes === 15000)
  brancherLaPoche(adresse!, CHEF)
  const m = await enregistrerEcritureLibre(D, ecritureLibrePourLaBase(E1, e1!.id, P1), composerEcrituresLibres(E1, contexte()), e1!.version)
  noter('el-perimee', 'A6. modifier sur une version périmée', 'chef', m === MOTS_DE_LA_BASE.version ? 'REFUSÉ, DIT' : 'DÉFAUT',
    `la base : ${m ?? 'ÉCRIT'} (l’écran relit sur ce refus, MOTS_DE_LA_BASE.version)`)
  // Le membre et le client retirent ou modifient E1 : la base refuse.
  for (const qui of [membre, client]) {
    brancherLaPoche(adresse!, qui[1])
    const r = await retirerEcritureLibre(e1!.id, e1!.version + 1)
    noter('el-intrus-retrait', 'A7. retirer l’écriture d’un autre', qui[0], r !== null && libresEnBase().some((e) => e.id === e1!.id) ? 'REFUSÉ, DIT' : 'DÉFAUT', `la base : ${r ?? 'RETIRÉ'}`)
  }
  // A8. Le retrait de E3 par le chef, sous la version lue.
  const e3 = lu.etat === 'lues' ? lu.ecritures.find((e) => e.libelle === E3.libelle) : undefined
  brancherLaPoche(adresse!, CHEF)
  const r3 = await retirerEcritureLibre(e3!.id, e3!.version)
  const restent = brouillon().filter((b) => b.ecriture_libre_id === e3!.id).length
  noter('el-retrait', 'A8. retirer une écriture libre et ses lignes', 'chef', r3 === null && !libresEnBase().some((e) => e.id === e3!.id) && restent === 0 ? 'PASSE' : 'DÉFAUT',
    `la base : ${r3 ?? 'retirée'} ; ${restent} ligne(s) restée(s) au brouillon`)
}

// A9. Ce que les écritures font : la 2035 (EL4), la balance du brouillon, l'écart déclaré, le FEC — recalculés à la main.
async function confronterLesChiffres(etape: string, attendu: { poste: number; hors: number; balance: Record<string, number> }, annee = N) {
  const lu = await lesLibres(CHEF)
  const pourMoteurs = ecrituresLibresPourLesMoteurs(lu, D)
  exiger(pourMoteurs !== null, 'les écritures libres ne passent pas aux moteurs')
  const debut = `${annee}-01-01`, fin = `${annee}-12-31`
  const fournitures = depensesCompteesSous(pourMoteurs!, debut, fin, (p) => p.startsWith('Fournitures de bureau'))
  const toutes = depensesCompteesSous(pourMoteurs!, debut, fin, () => true)
  const horsDeLa2035 = lignesDeResultatLibresDeLaPeriode(pourMoteurs!, debut, fin).filter((l) => l.poste === null).reduce((s, l) => s + l.centimes, 0)
  const recettes = recettesComptees(pourMoteurs!, debut, fin)
  const ok2035 = fournitures === attendu.poste && toutes === attendu.poste && horsDeLa2035 === attendu.hors && recettes === 0
  noter('chiffres-2035', `${etape}. la 2035 des écritures libres (EL4)`, 'chef', ok2035 ? 'PASSE' : 'DÉFAUT',
    `fournitures ${fournitures} c (attendu ${attendu.poste}), toutes dépenses ${toutes}, hors de la 2035 ${horsDeLa2035} (attendu ${attendu.hors}), recettes ${recettes}`)
  // La 2035 entière (la forme de Clôture), sur un dossier qui n'a que ses écritures libres.
  const categories = JSON.parse(requete(`select coalesce(json_agg(c), '[]') from categories c where dossier_id is null or dossier_id = '${D}'`)) as Categorie[]
  const declaration = calculerDeclaration2035(annee, [], categories, [], [], [], false, paiementsDesPieces([], [], [], AUCUN_PAIEMENT_PAR_LA_CAISSE), [], [], PLAN,
    ventesFacturees({ piecesCitees: AUCUNE_PIECE_CITEE, dossierId: D, factures: [], lignes: [], encaissements: [], parts: [], acomptes: SANS_ACOMPTE }),
    { etat: 'sans_bascule' }, CAISSE_ABSENTE, pourMoteurs!, PARTS_PERSONNELLES_ABSENTES, SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS)
  const valeurs = valeursDesCases(declaration, AUCUNE_SAISIE_2035).valeurs
  const total = (valeurs.get('BR') ?? 0)
  console.log(`  ${etape}. la 2035 calculée : ${[...valeurs].filter(([, v]) => v !== 0).map(([k, v]) => `${k}=${v}`).join(' ')}`)
  noter('chiffres-2035-cases', `${etape}. la 2035 entière (calculerDeclaration2035)`, 'chef',
    Math.round(total * 100) === attendu.poste ? 'PASSE' : 'DÉFAUT', `BR (total des dépenses) ${total} € (attendu ${attendu.poste / 100})`)
  // La balance : les lignes du brouillon de N, par compte, en centimes signés (débit +).
  const balance: Record<string, number> = {}
  for (const b of brouillon().filter((x) => x.date >= debut && x.date <= fin)) balance[b.compte] = (balance[b.compte] ?? 0) + Math.round(b.montant * 100) * (b.sens === 'debit' ? 1 : -1)
  const okBalance = JSON.stringify(Object.entries(balance).sort()) === JSON.stringify(Object.entries(attendu.balance).sort())
  noter('chiffres-balance', `${etape}. la balance du brouillon`, 'chef', okBalance ? 'PASSE' : 'DÉFAUT', `${JSON.stringify(balance)} (attendu ${JSON.stringify(attendu.balance)})`)
  // L'écart déclaré (EL-Q6), de chaque saisie relue.
  const ecart = lu.etat === 'lues' ? lu.ecritures.filter((e) => e.date >= debut && e.date <= fin).reduce((s, e) => s + ecartDeclare({ ...e, avecExtourne: e.avec_extourne,
    lignes: e.lignes.map((l) => ({ compte: l.compte, sens: l.sens, centimes: l.centimes, poste2035: l.poste_2035, compteLib: l.compte_lib })) } as SaisieDEcritureLibre, 'tresorerie').depenses, 0) : NaN
  noter('chiffres-ecart', `${etape}. l’écart déclaré (dépenses hors de la 2035)`, 'chef', ecart === attendu.hors ? 'PASSE' : 'DÉFAUT', `${ecart} c (attendu ${attendu.hors})`)
  // Le FEC : la numérotation de l'onglet Écritures, puis le fichier.
  const n = numeroterFec(brouillon().filter((x) => x.date >= debut && x.date <= fin), [], categories, [], MODELE, [], [], OPERATIONS_DE_CAISSE_ABSENTES, CHAMPS_BNC_NON_EXPORTES, pourMoteurs!)
  const fec = formaterFec(n, new Map(), 'tresorerie')
  const lignesFec = fec.split('\n').slice(1).filter(Boolean)
  const refs = new Set(lignesFec.map((l) => l.split('\t')[8]))
  const debits = lignesFec.reduce((s, l) => s + Math.round(Number(l.split('\t')[11].replace(',', '.')) * 100), 0)
  const attenduDebits = Object.values(attendu.balance).filter((v) => v > 0).reduce((s, v) => s + v, 0)
  noter('chiffres-fec', `${etape}. le FEC (numeroterFec, formaterFec)`, 'chef',
    lignesFec.length === brouillon().filter((x) => x.date >= debut && x.date <= fin).length && [...refs].every((r) => r.startsWith(`EL${annee}-`)) && debits === attenduDebits ? 'PASSE' : 'DÉFAUT',
    `${lignesFec.length} ligne(s) pour autant au brouillon, PieceRef ${[...refs].join(', ')}, débits ${debits} c (attendu ${attenduDebits})`)
  return { n, declaration, valeurs, pourMoteurs: pourMoteurs! }
}
await confronterLesChiffres('A9', { poste: 15000, hors: 5000, balance: { '606400': 15000, '671200': 5000, '108000': -20000 } })

// A10. La pièce citée par E1 (non figée) : supprimée, changée de dossier, son fichier remplacé.
{
  brancherLaPoche(adresse!, CHEF)
  const citations = await lireLesCitationsDesEcrituresLibres(D)
  const dit = refusDeSuppressionParLesEcrituresLibres(P1, citations)
  const { error } = await poche.from('pieces').delete().eq('id', P1).select('id').maybeSingle()
  juger('piece-citee-suppr', 'A10. supprimer la pièce citée par une écriture libre ouverte', 'chef', dit, error, () => false)
  const ditRempl = remplacementDuFichierRetenu(D, P1, citations)
  noter('piece-citee-rempl', 'A11. remplacer le fichier de la pièce citée (l’écran)', 'chef', ditRempl !== null ? 'REFUSÉ, DIT' : 'DÉFAUT',
    ditRempl ?? 'l’écran offre le remplacement')
  // Le même remplacement, joué en base comme la fiche l'écrirait (le chemin et l'empreinte d'un nouveau dépôt) : ouvert, la règle
  // n'est qu'à l'écran (RA253-Q3 (A)) — la base l'accepte tant que l'écriture n'est pas figée.
  const nouveau = `${D}/${Date.now()}-${'e'.repeat(32)}.pdf`
  requete(`insert into storage.objects (bucket_id, name, owner) values ('pieces', '${nouveau}', '${CHEF}')`)
  const { error: eRempl } = await poche.from('pieces').update({ storage_path: nouveau, storage_hash: 'e'.repeat(64), nom_fichier: 'autre.pdf' }).eq('id', P1).select('id').maybeSingle()
  console.log(`  A11b. le remplacement direct en base, la citation ouverte : ${dire(eRempl)} (règle d’écran seule, RA253-Q3)`)
  if (!eRempl) requete(`update pieces set storage_path = (select name from storage.objects where bucket_id = 'pieces' and name like '${D}/%' and name like '%1111.pdf' limit 1), storage_hash = '${hex(1)}', nom_fichier = 'piece-1.pdf' where id = '${P1}'`)
  const { error: eDossier } = await poche.from('pieces').update({ dossier_id: D2 }).eq('id', P1).select('id').maybeSingle()
  noter('piece-citee-dossier', 'A12. faire changer la pièce citée de dossier', 'chef', eDossier !== null ? 'REFUSÉ, DIT' : 'DÉFAUT', `la base : ${dire(eDossier)}`)
}

// ── B. La révision de N ─────────────────────────────────────────────────────────────────────────────────────────────────
const lireRevision = () => ({
  decisions: JSON.parse(requete(`select coalesce(json_agg(j), '[]') from revision_justifications j where dossier_id = '${D}'`)),
  preuves: JSON.parse(requete(`select coalesce(json_agg(p), '[]') from revision_preuves p where justification_id in (select id from revision_justifications where dossier_id = '${D}')`)),
  conclusions: JSON.parse(requete(`select coalesce(json_agg(c), '[]') from revision_conclusions c where dossier_id = '${D}'`)),
  revues: JSON.parse(requete(`select coalesce(json_agg(r), '[]') from revision_revues r where conclusion_id in (select id from revision_conclusions where dossier_id = '${D}')`)),
  seuils: JSON.parse(requete(`select coalesce(json_agg(s), '[]') from revision_seuils s where dossier_id = '${D}'`)),
  permanent: JSON.parse(requete(`select coalesce(json_agg(d), '[]') from dossier_permanent d where dossier_id = '${D}'`)),
})
/** Un appel de fonction par la poche, des arguments tels que le module les compose (une interface, sans signature d'index). */
const appeler = (fonction: string, args: object) => poche.rpc(fonction, { ...args } as Record<string, unknown>)
const qui3: [string, string, boolean][] = [['chef', CHEF, true], ['membre non affecté', MEMBRE, false], ['client toutes cases', CLIENT, false]]
// B1. Le seuil de signification.
for (const [nom, compte, acces] of qui3) {
  const r = lireRevision()
  const a = argumentsDeFixerSeuil(D, N, 150000, 'Un pour cent des recettes, arrondi', null)
  const dit = refusDeFixerSeuil(a, { accesAuDossier: acces, anneeCourante: AN_EN_COURS, seuils: r.seuils })
  brancherLaPoche(adresse!, compte)
  const { error } = await appeler('fixer_seuil_de_signification', a)
  juger('rev-seuil', 'B1. fixer le seuil de signification', nom, dit?.message ?? null, error, () => lireRevision().seuils.length === 1)
}
// B2. Une décision sur le solde du 108000 (–200,00 € : les deux écritures libres), citant P2 et le document.
const decision = (_r: ReturnType<typeof lireRevision>, remplace: string | null): DecisionComposee => ({
  compte: '108000', soldeCentimes: -20000, etat: 'justifie', motif: null, portee: 'exercice',
  sources: [{ pieceId: P2, documentId: null, precision: null }, { pieceId: null, documentId: DOC, precision: 'Statuts' }],
  preuveApplication: null, remplaceId: remplace, repriseDe: null,
})
function contexteJ(acces: boolean, r: ReturnType<typeof lireRevision>): ContexteDeJustification {
  return {
    accesAuDossier: acces, anneeCourante: AN_EN_COURS, decisions: r.decisions, reprise: [], reportes: [], anneesValidees: anneesValidees(),
    ecritures: brouillon(), pieces: [P1, P2, P3, P4].map((id) => ({ id })), documents: [{ id: DOC }],
  }
}
for (const [nom, compte, acces] of qui3) {
  const r = lireRevision()
  const a = argumentsDeJustifierSolde(D, N, decision(r, null))
  const dit = refusDeJustifierSolde(a, contexteJ(acces, r))
  brancherLaPoche(adresse!, compte)
  const { error } = await appeler('justifier_solde', a)
  juger('rev-decision', 'B2. justifier le solde du 108000 (une pièce, un document cités)', nom, dit?.message ?? null, error, () => lireRevision().decisions.length === 1)
}
// B3. La pièce citée par la décision, puis le document : supprimés (l'écran le dit avant le clic, `refusDuRetraitDUneSource`).
{
  const r = lireRevision()
  brancherLaPoche(adresse!, CHEF)
  const ditP = refusDuRetraitDUneSource({ pieceId: P2 }, 'suppression', r.decisions, r.preuves)
  const { error: eP } = await poche.from('pieces').delete().eq('id', P2).select('id').maybeSingle()
  juger('rev-source-piece', 'B3. supprimer une pièce citée par la révision', 'chef', ditP, eP, () => false)
  const ditD = refusDuRetraitDUneSource({ documentId: DOC }, 'suppression', r.decisions, r.preuves)
  const { error: eD } = await poche.from('documents_divers').delete().eq('id', DOC).select('id').maybeSingle()
  juger('rev-source-doc', 'B3b. supprimer un document cité par la révision', 'chef', ditD, eD, () => false)
}
// B4. Le remplacement de la décision : par la courante (passe), puis par la remplacée (périmée).
{
  const r = lireRevision()
  const courante = r.decisions[0]?.id as string
  const a = argumentsDeJustifierSolde(D, N, { ...decision(r, courante), etat: 'accepte', motif: 'Solde expliqué par les deux écritures libres' })
  brancherLaPoche(adresse!, CHEF)
  const { error } = await appeler('justifier_solde', a)
  juger('rev-remplace', 'B4. remplacer la décision', 'chef', refusDeJustifierSolde(a, contexteJ(true, r))?.message ?? null, error, () => lireRevision().decisions.length === 2)
  const r2 = lireRevision()
  const a2 = argumentsDeJustifierSolde(D, N, { ...decision(r2, courante) })
  const dit2 = refusDeJustifierSolde(a2, contexteJ(true, r2))
  const { error: e2 } = await appeler('justifier_solde', a2)
  juger('rev-remplace-perime', 'B4b. remplacer une décision déjà remplacée', 'chef', dit2?.message ?? null, e2, () => false)
  // Un solde annoncé qui n'est plus celui du jour (–150 € : l'écran a lu avant la modification de E1).
  const a3 = argumentsDeJustifierSolde(D, N, { ...decision(r2, null), soldeCentimes: -17000 })
  const { error: e3 } = await appeler('justifier_solde', a3)
  juger('rev-solde-change', 'B4c. justifier un solde périmé', 'chef', refusDeJustifierSolde(a3, contexteJ(true, r2))?.message ?? null, e3, () => false)
}
// B4d. Une écriture libre de N passée APRÈS la décision : le solde du 108000 change ; l'écran dit la décision « à revoir »
// (`etatDuSolde`, cause `solde-change`) et la base refuse la décision d'avant sur le solde d'avant ; l'écriture retirée, la
// décision tient de nouveau.
{
  const E4: SaisieDEcritureLibre = { ...E3, date: `${N}-12-01`, libelle: 'Écriture après la décision', lignes: [ligne('606400', 'debit', 1000, 'Fournitures de bureau, frais de documentation, de correspondance et de téléphone'), ligne('108000', 'credit', 1000)] }
  await passer('rev-apres-decision', 'B4d. une écriture libre après la décision', chef, E4, null, null, null, () => libresEnBase().some((e) => e.libelle === E4.libelle))
  const soldeDuJour = () => brouillon().filter((b) => b.compte === '108000' && b.date <= `${N}-12-31`).reduce((t, b) => t + Math.round(b.montant * 100) * (b.sens === 'debit' ? 1 : -1), 0)
  const etat = () => etatDuSolde({ revisable: true, soldeCentimes: soldeDuJour(), chaine: chaineDesDecisions(lireRevision().decisions, N, '108000'), citations: [] })
  const e = etat()
  noter('rev-a-revoir', 'B4e. la décision dite « à revoir » quand le solde change', 'chef', e.etat === 'a-revoir' && e.causes.includes('solde-change') ? 'PASSE' : 'DÉFAUT',
    `solde du jour ${soldeDuJour()} c ; l’écran : ${e.etat} (${e.causes.join(', ')})`)
  const lu = await lesLibres(CHEF)
  const e4 = lu.etat === 'lues' ? lu.ecritures.find((x) => x.libelle === E4.libelle) : undefined
  brancherLaPoche(adresse!, CHEF)
  const r4 = e4 ? await retirerEcritureLibre(e4.id, e4.version) : 'non relue'
  const apres = etat()
  noter('rev-a-revoir-leve', 'B4f. l’écriture retirée, la décision tient de nouveau', 'chef', r4 === null && apres.etat === 'accepte' ? 'PASSE' : 'DÉFAUT', `retrait : ${r4 ?? 'fait'} ; l’écran : ${apres.etat}`)
}
// B5. La conclusion d'un cycle, puis la même sans remplacer la courante.
for (const [nom, compte, acces] of qui3) {
  const r = lireRevision()
  const a = argumentsDeConclureCycle(D, N, { cycle: 'capitaux', etat: 'anomalie', travaux: [], conclusion: 'Le compte de l’exploitant porte deux écritures libres', aSuivre: 'À revoir avec le praticien', remplaceId: null })
  const ctx: ContexteDesCycles = { accesAuDossier: acces, chefDuCabinet: compte === CHEF, anneeCourante: AN_EN_COURS, conclusions: r.conclusions, revues: r.revues }
  const dit = refusDeConclureCycle(a, ctx)
  brancherLaPoche(adresse!, compte)
  const { error } = await appeler('conclure_cycle', a)
  juger('rev-cycle', 'B5. conclure le cycle des capitaux (anomalie)', nom, dit?.message ?? null, error, () => lireRevision().conclusions.length === 1)
}
{
  const r = lireRevision()
  const courante = r.conclusions[0]?.id as string
  const rouvrir = argumentsDeConclureCycle(D, N, { cycle: 'capitaux', etat: 'revise', travaux: [], conclusion: 'Revu avec le praticien', aSuivre: null, remplaceId: courante })
  brancherLaPoche(adresse!, CHEF)
  const ctx: ContexteDesCycles = { accesAuDossier: true, chefDuCabinet: true, anneeCourante: AN_EN_COURS, conclusions: r.conclusions, revues: r.revues }
  const { error } = await appeler('conclure_cycle', rouvrir)
  juger('rev-cycle-remplace', 'B5b. le cycle conclu de nouveau (remplace la courante)', 'chef', refusDeConclureCycle(rouvrir, ctx)?.message ?? null, error, () => lireRevision().conclusions.length === 2)
  const r2 = lireRevision()
  const perime = argumentsDeConclureCycle(D, N, { cycle: 'capitaux', etat: 'revise', travaux: [], conclusion: 'Deuxième onglet', aSuivre: null, remplaceId: null })
  const ctx2: ContexteDesCycles = { ...ctx, conclusions: r2.conclusions, revues: r2.revues }
  const { error: e2 } = await appeler('conclure_cycle', perime)
  juger('rev-cycle-perime', 'B5c. conclure sans remplacer la courante (un second onglet)', 'chef', refusDeConclureCycle(perime, ctx2)?.message ?? null, e2, () => false)
}
// B5d. La revue d'une conclusion : le chef du cabinet seul (hypothèse Q2) — le chef, puis un membre AFFECTÉ au dossier.
{
  requete(`insert into dossier_assignations (dossier_id, user_id) values ('${D}', '${MEMBRE}')`)
  for (const [nom, compte] of [['membre affecté', MEMBRE], ['chef', CHEF]] as const) {
    const r = lireRevision()
    const courante = (r.conclusions as { id: string; remplace_id: string | null }[]).find((c) => !r.conclusions.some((x: { remplace_id: string | null }) => x.remplace_id === c.id))
    exiger(!!courante, 'aucune conclusion courante')
    const a = argumentsDeRevoirCycle(D, N, courante!.id, 'approuve', null)
    const ctx: ContexteDesCycles = { accesAuDossier: true, chefDuCabinet: compte === CHEF, anneeCourante: AN_EN_COURS, conclusions: r.conclusions, revues: r.revues }
    const dit = refusDeRevoirCycle(a, ctx)
    brancherLaPoche(adresse!, compte)
    const { error } = await appeler('revoir_cycle', a)
    juger('rev-revue', 'B5d. revoir la conclusion du cycle', nom, dit?.message ?? null, error, () => lireRevision().revues.length === 1)
  }
  requete(`delete from dossier_assignations where dossier_id = '${D}' and user_id = '${MEMBRE}'`)
}
// B6. Une note de révision.
for (const [nom, compte] of qui3) {
  brancherLaPoche(adresse!, compte)
  const avant = Number(requete(`select count(*) from revision_notes where dossier_id = '${D}'`))
  const { error } = await appeler('noter_revision', argumentsDeNoterRevision(D, N, 'capitaux', 'echange_direction', 'Entretien avec le praticien'))
  juger('rev-note', 'B6. noter un échange', nom, compte === CHEF ? null : 'l’onglet Révision ne s’ouvre pas', error,
    () => Number(requete(`select count(*) from revision_notes where dossier_id = '${D}'`)) === avant + 1)
}
// B7. Le dossier permanent : une entrée qui cite P3, la pièce supprimée, puis l'entrée retirée.
{
  for (const [nom, compte, acces] of qui3) {
    const saisie = { nature: 'description' as const, titre: 'Activité du cabinet', texte: 'Kinésithérapeute en cabinet', citation: { pieceId: P3 }, valableDu: `${N}-01-01`, valableJusquAu: null }
    const a = argumentsDeConsigner(D, saisie, null)
    const dit = refusDeConsigner(a, { accesAuDossier: acces, entrees: lireRevision().permanent, pieces: [P1, P2, P3, P4], documents: [DOC] })
    brancherLaPoche(adresse!, compte)
    const { error } = await appeler('consigner_au_dossier_permanent', a)
    juger('rev-permanent', 'B7. consigner au dossier permanent (une pièce citée)', nom, dit?.message ?? null, error, () => lireRevision().permanent.length === 1)
  }
  const entree = lireRevision().permanent[0]
  brancherLaPoche(adresse!, CHEF)
  const ditP = refusDuRetraitParLeDossierPermanent({ pieceId: P3 }, 'suppression', lireRevision().permanent)
  const { error: eP } = await poche.from('pieces').delete().eq('id', P3).select('id').maybeSingle()
  juger('rev-permanent-source', 'B7b. supprimer la pièce citée au dossier permanent', 'chef', ditP, eP, () => false)
  for (const [nom, compte] of qui3.slice(1).concat([qui3[0]])) {
    brancherLaPoche(adresse!, compte)
    const { error } = await appeler('retirer_du_dossier_permanent', argumentsDeRetirer(D, entree?.id as string))
    const retiree = requete(`select count(*) from dossier_permanent where id = '${entree?.id}' and retire_le is not null`)
    juger('rev-permanent-retrait', 'B7c. retirer l’entrée du dossier permanent', nom, compte === CHEF ? null : 'l’onglet Révision ne s’ouvre pas', error, () => retiree !== '0')
  }
}

// ── C. La validation de N, puis ce qui se fait d'une écriture figée ─────────────────────────────────────────────────────
{
  const { n, declaration, valeurs } = await confronterLesChiffres('C0', { poste: 15000, hors: 5000, balance: { '606400': 15000, '671200': 5000, '108000': -20000 } })
  const demande = demandeDeValidation(n, instantane2035(declaration, valeurs, arrondirPourFormulaire(valeurs, N), { nom: `RÉVISION ${RUN}`, activite: 'Kinésithérapie', siret: null }))
  for (const [nom, compte] of [qui3[1], qui3[2], qui3[0]]) {
    brancherLaPoche(adresse!, compte)
    const { error } = await poche.rpc('valider_exercice', { p_dossier_id: D, p_annee: N, ...demande })
    juger('valider', `C1. valider l’exercice ${N}`, nom, compte === CHEF ? null : 'la carte de validation n’est offerte qu’au chef du dossier', error, () => anneesValidees().includes(N))
  }
}
if (anneesValidees().includes(N)) {
  const lu = await lesLibres(CHEF)
  const toutes = lu.etat === 'lues' ? lu.ecritures : []
  const e1 = toutes.find((e) => e.libelle === E1.libelle)!
  const e2 = toutes.find((e) => e.libelle === E2.libelle)!
  // C2. Une écriture datée de l'exercice figé ; la modification et le retrait d'une figée.
  await passer('fige-saisie', 'C2. passer une écriture dans l’exercice validé', chef, { ...E2, date: `${N}-12-20` }, null, null, null, () => false)
  await passer('fige-modif', 'C3. modifier une écriture figée', chef, { ...E1, libelle: 'Fournitures de bureau omises (revu)' }, e1.id, P1, e1.version, () => false)
  brancherLaPoche(adresse!, CHEF)
  const rr = await retirerEcritureLibre(e2.id, e2.version)
  noter('fige-retrait', 'C4. retirer une écriture figée', 'chef', rr !== null ? 'REFUSÉ, DIT' : 'DÉFAUT', `la base : ${rr ?? 'RETIRÉE'} (l’écran n’offre que « Contre-passer » sur une figée)`)
  // C5. La contre-passation de E1 (proposée par l'écran), puis une seconde.
  const ctx = contexte()
  // Ce que l'écran propose (la date, le libellé, hors de la 2035), et le motif que le cabinet tape — l'écran le laisse vide.
  const saisie = { ...saisieProposeeDeLaContrePassation(e1, ctx.frontiere!), motif: 'Fournitures déjà comptées : écriture annulée' }
  for (const [k, fois] of [['cp', 'C5. contre-passer une écriture figée'], ['cp2', 'C5b. la contre-passer une seconde fois']] as const) {
    const relue = await lesLibres(CHEF)
    const t = relue.etat === 'lues' ? relue.ecritures : []
    const e = t.find((x) => x.id === e1.id)!
    const refus = refusDeLaContrePassation(e, saisie, ctx, t)
    const proposees = composerLaContrePassation(e, saisie, ctx, t)
    brancherLaPoche(adresse!, CHEF)
    const m = await contrePasserEcritureLibre(e.id, e.version, contrePassationPourLaBase(saisie), proposees ?? [])
    juger(k, fois, 'chef', refus[0]?.message ?? null, enErreur(m), () => libresEnBase().some((x) => x.contre_passe_id === e1.id))
  }
  for (const qui of [membre, client]) {
    brancherLaPoche(adresse!, qui[1])
    const m = await contrePasserEcritureLibre(e2.id, e2.version, contrePassationPourLaBase(saisie), [])
    noter('cp-intrus', 'C5c. contre-passer l’écriture d’un autre', qui[0], m !== null ? 'REFUSÉ, DIT' : 'DÉFAUT', `la base : ${m ?? 'ÉCRIT'}`)
  }
  // C5d. La contre-passation, hors de la 2035, dans l'exercice ouvert : ses chiffres de AN recalculés à la main (aucune dépense
  // comptée, 150 € hors de la 2035 au crédit du 606400 : un écart de dépenses de −150 €), et ceux de N inchangés.
  await confronterLesChiffres('C5d', { poste: 0, hors: -15000, balance: { '606400': -15000, '108000': 15000 } }, AN)
  await confronterLesChiffres('C5e', { poste: 15000, hors: 5000, balance: { '606400': 15000, '671200': 5000, '108000': -20000 } })
  // C6. La pièce citée par l'écriture FIGÉE : son fichier remplacé, puis supprimée.
  brancherLaPoche(adresse!, CHEF)
  const citations = await lireLesCitationsDesEcrituresLibres(D)
  const ditRempl = remplacementDuFichierRetenu(D, P1, citations)
  const nouveau = `${D}/${Date.now()}-${'f'.repeat(32)}.pdf`
  requete(`insert into storage.objects (bucket_id, name, owner) values ('pieces', '${nouveau}', '${CHEF}')`)
  const { error: eF } = await poche.from('pieces').update({ storage_path: nouveau, storage_hash: 'f'.repeat(64), nom_fichier: 'remplace.pdf' }).eq('id', P1).select('id').maybeSingle()
  noter('fige-piece-fichier', 'C6. remplacer le fichier de la pièce qu’une écriture figée cite', 'chef', eF !== null ? 'REFUSÉ, DIT' : 'DÉFAUT',
    `l’écran : ${ditRempl ? 'retient' : 'OFFRE'} ; la base : ${dire(eF)}${eF ? '' : ' — l’empreinte de l’exercice validé ne le voit pas (P3-INTEG, la 63 absente de cette base)'}`)
  const { error: eMontant } = await poche.from('pieces').update({ montant_ttc: 99, montant_ht: 99 }).eq('id', P1).select('id').maybeSingle()
  noter('fige-piece-montant', 'C6b. changer le montant de la pièce qu’une écriture figée cite (libre : option A1 de la 63)', 'chef', eMontant === null ? 'PASSE' : 'DÉFAUT', `la base : ${dire(eMontant)}`)
  const ditS = refusDeSuppressionParLesEcrituresLibres(P1, citations)
  const { error: eS } = await poche.from('pieces').delete().eq('id', P1).select('id').maybeSingle()
  juger('fige-piece-suppr', 'C6c. supprimer la pièce qu’une écriture figée cite', 'chef', ditS, eS, () => false)
  const { data: verif, error: eV } = await poche.rpc('verifier_exercice_valide', { p_dossier_id: D, p_annee: N })
  console.log(`  C7. verifier_exercice_valide(${N}) après les gestes : ${eV ? dire(eV) : String(verif)}`)
  if (eF === null && verif === true) noter('fige-empreinte', 'C7. l’empreinte de l’exercice voit le fichier changé de la pièce citée', 'chef', 'DÉFAUT', 'intacte (P3-INTEG)')
}

// ── D. La frontière de la tenue : le cabinet sans le module « tenue » ─────────────────────────────────────────────────────
{
  brancherLaPoche(adresse!, CHEF2)
  const modules = await lireLesModulesDuDossier(D2)
  const ouverte = modules.etat === 'lus' ? estOuvert('tenue', modules.ouverts) : null
  const ditTenue = ouverte === false ? 'le module « Tenue » est fermé : l’onglet ne se monte pas (AvisDuModuleFerme)' : null
  console.log(`  D0. les modules du dossier lus par le chef du second cabinet : ${modules.etat}${modules.etat === 'lus' ? ` (${modules.ouverts.join(', ')})` : ''}`)
  // Chaque geste part sous une forme que la base accepterait d'un cabinet qui a la tenue : seul le refus de la frontière (P0001,
  // ses mots) dit qu'elle tient — un refus de forme, levé avant elle, ne prouverait rien.
  const tenue = (m: string | null | undefined) => (m ?? '').includes('n\'est pas ouvert au cabinet de ce dossier')
  const E1D2 = { ...E1, date: `${AN}-06-30` }
  const ctxD2: ContexteDEcritureLibre = { mode: 'tresorerie', frontiere: null, ouverture: null, aujourdhui: AUJOURDHUI }
  exiger(refusDeLEcritureLibre(E1D2, ctxD2).length === 0, 'la saisie du second cabinet se refuse au module')
  const m = await enregistrerEcritureLibre(D2, ecritureLibrePourLaBase(E1D2, null, null), composerEcrituresLibres(E1D2, ctxD2), null)
  const arretee = `${AN}-06-30`
  const situation = { periodeDebut: `${AN}-01-01`, periodeFin: arretee, totauxParPoste: new Map([['Recettes', 1000]]),
    ventesFactureesEcartees: [], fraisSansPoste: [], recettesDeCaisseSansPoste: [] } as unknown as SituationDuMoteur
  const c = composerLaSituation({ arreteeAu: arretee, aujourdHui: AUJOURDHUI, anneesValidees: [], situation, tva: { assujetti: false }, nMoins1: null })
  exiger(c.ok, 'la situation ne se compose pas')
  brancherLaPoche(adresse!, CHEF2)
  const { error: eS } = await poche.rpc('publier_situation', { p_dossier_id: D2, p_arretee_au: arretee, p_contenu: c.ok ? c.contenu : null, p_remplace_id: null })
  const categories2 = JSON.parse(requete(`select coalesce(json_agg(c), '[]') from categories c where dossier_id is null`)) as Categorie[]
  const n2 = numeroterFec([], [], categories2, [], MODELE, [], [], OPERATIONS_DE_CAISSE_ABSENTES, CHAMPS_BNC_NON_EXPORTES, { etat: 'lues', ecritures: [], auteurs: new Map() })
  const decl2 = calculerDeclaration2035(N, [], categories2, [], [], [], false, paiementsDesPieces([], [], [], AUCUN_PAIEMENT_PAR_LA_CAISSE), [], [], PLAN,
    ventesFacturees({ piecesCitees: AUCUNE_PIECE_CITEE, dossierId: D2, factures: [], lignes: [], encaissements: [], parts: [], acomptes: SANS_ACOMPTE }),
    { etat: 'sans_bascule' }, CAISSE_ABSENTE, { etat: 'lues', ecritures: [], auteurs: new Map() }, PARTS_PERSONNELLES_ABSENTES, SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS)
  const v2 = valeursDesCases(decl2, AUCUNE_SAISIE_2035).valeurs
  const demande2 = demandeDeValidation(n2, instantane2035(decl2, v2, arrondirPourFormulaire(v2, N), { nom: `SANS TENUE ${RUN}`, activite: 'Kinésithérapie', siret: null }))
  const { error: eV } = await poche.rpc('valider_exercice', { p_dossier_id: D2, p_annee: N, ...demande2 })
  for (const [cle, geste, refus] of [['tenue-libre', 'D1. passer une écriture libre sans la tenue', m], ['tenue-situation', 'D2. publier une situation sans la tenue', eS?.message],
    ['tenue-validation', 'D3. valider un exercice sans la tenue', eV?.message]] as const) {
    noter(cle, geste, 'chef sans tenue', ditTenue !== null && tenue(refus) ? 'REFUSÉ, DIT' : 'DÉFAUT',
      `l’écran : ${ditTenue ?? 'OFFRE le geste'} ; la base : ${refus ?? 'ÉCRIT'}`)
  }
  // Le cabinet qui a la tenue publie la même situation : la frontière ne retient que le cabinet sans elle.
  brancherLaPoche(adresse!, CHEF)
  const { error: eS1 } = await poche.rpc('publier_situation', { p_dossier_id: D, p_arretee_au: arretee, p_contenu: c.ok ? c.contenu : null, p_remplace_id: null })
  noter('situation', 'D4. publier la même situation avec la tenue', 'chef', eS1 === null ? 'PASSE' : 'DÉFAUT', `la base : ${dire(eS1)}`)
}

console.log(`\n${echecs.length === 0 ? 'Aucun défaut hors des attendus.' : `DÉFAUTS : ${echecs.join(', ')}`}`)
process.exitCode = echecs.length === 0 ? 0 : 1
