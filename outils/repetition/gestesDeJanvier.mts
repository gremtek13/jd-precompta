// LES GESTES DE JANVIER (25/12/2026) : ce que la répétition en base ne jouait pas — l'IMPORT EN LOT de fichiers par le cabinet
// (lib/importFichiers.ts, la fenêtre « Importer un dossier »), le DÉPÔT du praticien (lib/depot.ts) et l'ÉCHÉANCIER tiré d'un avis
// de cotisations (l'onglet Cotisations : l'avis lu, les échéances proposées, créées, la prévisionnelle remplacée par l'appel
// définitif du même mois, puis le prélèvement du relevé rapproché et son écriture). Joués PAR LES FONCTIONS DE L'APPLICATION, sous
// la session d'un compte du cabinet ou d'un compte client, sur la réplique, après la validation de l'exercice (enBase.mts, 12v),
// sur des pièces et des avis datés de janvier de l'exercice suivant : rien de ce qui est figé n'est touché.
//
// CE QUI EST SIMULÉ, ET POURQUOI :
//   - le stockage : le faux du PostgREST de poche (postgrestDePoche.mts) écrit, lit et retire les LIGNES de `storage.objects`
//     sous la session et ses vraies policies, juge la borne et les types du seau ; les octets restent en mémoire ;
//   - la lecture : extract-piece, sa VRAIE source (servie, sa constante du refus des numéros de sécurité sociale baissée, ou levée
//     en mémoire), chargée par le harnais des Edge Functions (src/test/fonctionsEdge.ts) ; Textract et le modèle y rendent un texte
//     FICTIF, inscrit ici fichier par fichier sous son empreinte. Aucun vrai numéro : celui que l'INSEE publie en exemple ;
//   - l'onglet Cotisations n'a pas de module pour son dépôt ni pour sa création (`handleUpload`, `creerEcheancesProposees`) : leurs
//     pas sont rejoués ici dans l'ordre de l'écran, chaque règle par la fonction de lib/ que l'écran appelle — une règle recopiée
//     de l'écran se dit comme telle.
import { createHash } from 'node:crypto'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { brancherLaPoche, brancherLesFonctions, objetsDuStockage, octetsDuStockage, supabase as poche } from './postgrestDePoche.mts'
import { ofxSgml } from './fichiersDuPraticien.mts'
import { pdfDesBordereauxDeLExport } from './fichiersDuPraticien.mts'
import { chargerFonction, mondeDeReference, muter, requeteDe, sourceDe, type Monde, type Personne } from '../../src/test/fonctionsEdge'
import { chargerHashsExistants, importerFichierDossier, type ResultatImportFichier } from '../../src/lib/importFichiers'
import { deposerFichier, type ResultatDepot } from '../../src/lib/depot'
import { fichierADeposer } from '../../src/lib/pieceADeposer'
import { preparerPiece } from '../../src/lib/bornesStockage'
import { fichierDejaPresent, hashFichier } from '../../src/lib/extraction'
import { lireAvantLeStockage } from '../../src/lib/lectureAuDepot'
import { cleDuFichierDepose } from '../../src/lib/cleDuFichier'
import { lireTout, type TrancheLue } from '../../src/lib/lectureComplete'
import { dateFigee } from '../../src/lib/validationExercice'
import { exercicesDesEcheances } from '../../src/lib/gestesDesEcheances'
import { remplacementsDesPrevisionnelles, sortDeLaProposee, type EcheanceProposee } from '../../src/lib/previsionnelles'
import { ECHEANCES_CHANGEES_DEPUIS_LA_LECTURE, memesEcheances } from '../../src/lib/relectureAvantDEcrire'
import { candidatsCotisations } from '../../src/lib/appariementBanque'
import { cotisationsAEcrire, ecritureDeLaCotisation, refusRapprochementCotisation } from '../../src/lib/cotisationRapprochee'
import type { CotisationDeclaree, LigneBancaire, ModeComptable, OrganismeCotisation } from '../../src/lib/types'
import type { PlanComptable } from '../../src/lib/planComptable'
import { banquesDuDossier } from '../../src/lib/banqueDuMouvement'

export interface ContexteDeJanvier {
  adresse: string; dossier: string; chef: string; run: string
  /** L'exercice ouvert, dont les gestes datent leurs pièces (l'année qui suit la validée). */
  an: number
  /** Une requête en superutilisateur, sa dernière ligne rendue (enBase.mts `requete`). */
  requete: (sql: string) => string
  constat: (m: string) => void
  plan: PlanComptable; mode: ModeComptable
  /** Les prélèvements de janvier que le relevé de l'année porte, et qu'un avis appelle. */
  prelevements: { urssaf: { date: string; montant: number }; carpimko: { date: string; montant: number } }
}

const sha = (o: Uint8Array) => createHash('sha256').update(o).digest('hex')
const enFichier = (octets: Uint8Array, nom: string, type: string) => new File([octets as BlobPart], nom, { type })

/** Un PDF d'une page portant ces lignes (une couche de texte, ce que pdf.js lit au dépôt pour y chercher un bordereau). */
async function pdfDe(lignes: readonly string[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  doc.setCreationDate(new Date(0)); doc.setModificationDate(new Date(0))
  const page = doc.addPage([595, 842])
  const police = await doc.embedFont(StandardFonts.Helvetica)
  lignes.forEach((l, i) => page.drawText(l, { x: 50, y: 790 - i * 18, size: 11, font: police }))
  return doc.save()
}

// ── La lecture : extract-piece, sa vraie source, devant un Textract et un modèle qui lisent un texte inscrit ───────────────
interface Lecture { lignes: string[]; citation: Record<string, string | null> }
const lectures = new Map<string, Lecture>()
const inscrire = (octets: Uint8Array, lecture: Lecture) => { lectures.set(sha(octets), lecture) }
const REFUS_BAISSE = 'const REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE = false'
const REFUS_LEVE = 'const REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE = true'

function brancherExtractPiece(chef: string, client: string, refusLeve: () => boolean): { appels: { statut: number; code: string | null }[] } {
  const monde: Monde = mondeDeReference()
  const servie = sourceDe('extract-piece')
  if (!servie.includes(REFUS_BAISSE)) throw new Error('extract-piece ne porte plus sa constante du refus des numéros baissée')
  const fonctions = {
    baissee: chargerFonction('extract-piece', monde, { source: servie }),
    levee: chargerFonction('extract-piece', monde, { source: muter(servie, [[REFUS_BAISSE, REFUS_LEVE]]) }),
  }
  const appels: { statut: number; code: string | null }[] = []
  brancherLesFonctions(async (slug, corps, compte) => {
    if (slug !== 'extract-piece') throw new Error(`fonction non branchée : ${slug}`)
    const octets = corps instanceof ArrayBuffer ? new Uint8Array(corps) : corps instanceof Uint8Array ? corps : null
    if (octets === null) throw new Error('extract-piece reçoit un corps qui n’est pas des octets')
    const lu = lectures.get(sha(octets))
    if (!lu) throw new Error(`aucune lecture inscrite pour ce fichier (${octets.byteLength} octets)`)
    // Le compte de la session, celui que le harnais tient pour rattaché : le chef du cabinet ou le client du dossier.
    const personne: Personne = compte === chef ? 'chef' : compte === client ? 'client' : 'inscrit'
    monde.textract = (commande) => (commande === 'StartDocumentTextDetection' ? { JobId: 'travail-de-la-repetition' }
      : { JobStatus: 'SUCCEEDED', Blocks: lu.lignes.map((Text) => ({ BlockType: 'LINE', Text, Confidence: 99 })) })
    monde.s3 = () => ({})
    monde.modele = () => ({ content: [{ type: 'text', text: JSON.stringify(lu.citation) }], stop_reason: 'end_turn', usage: { input_tokens: 120, output_tokens: 40 } })
    // Les minuteries de la fonction (l'attente du travail de Textract) : immédiates, comme le contrat d'extract-piece les joue ; le
    // harnais les détache de la boucle (`unref`), qu'une minuterie tenue ici garde vivante le temps de l'appel.
    monde.minuteriesImmediates = true
    const tenue = setInterval(() => {}, 1000)
    const { reponse } = await (refusLeve() ? fonctions.levee : fonctions.baissee)
      .repondre(requeteDe('extract-piece', { personne, corpsBrut: octets.slice() })).finally(() => clearInterval(tenue))
    const copie = reponse.clone()
    let code: string | null = null
    try { code = ((await copie.json()) as { code?: string }).code ?? null } catch { /* pas du JSON */ }
    appels.push({ statut: reponse.status, code })
    return reponse
  })
  return { appels }
}

// ── Les fichiers fictifs ──────────────────────────────────────────────────────────────────────────────────────────────
const FOURNISSEURS = ['Papeterie Ombrelune', 'Lingerie Médicale Vauclair', 'Pharmacie des Tilleuls Fictive', 'Télécom Nordazur',
  'Assurance Brumerive', 'Logiciel Kinéplume', 'Énergie Valombre', 'Garage Fictif Marcassin', 'Formation Orvalis']

async function factureFictive(an: number, n: number): Promise<{ octets: Uint8Array; nom: string; ttc: number }> {
  const tiers = FOURNISSEURS[n % FOURNISSEURS.length]
  const jour = String(1 + (n % 15)).padStart(2, '0')
  const ttc = Math.round((18 + n * 7.35) * 100) / 100
  const montant = ttc.toFixed(2).replace('.', ',')
  const lignes = [`FACTURE N° FA-${an}-${String(n).padStart(4, '0')}`, tiers, `Date : ${jour}/01/${an}`, 'Prestation fictive de la répétition', `Total TTC ${montant} €`]
  const octets = await pdfDe(lignes)
  inscrire(octets, { lignes, citation: { tiers, date: `${jour}/01/${an}`, devise: '€', totalTtc: `${montant} €`, totalHt: null, totalTva: null } })
  return { octets, nom: `facture-${String(n).padStart(2, '0')}.pdf`, ttc }
}

/** L'avis de l'Urssaf, inventé à la forme du courrier réel (« ÉCHÉANCIER DE COTISATIONS <année> », trois montants par mois), et,
 *  si demandé, le numéro de sécurité sociale que l'INSEE publie en exemple, comme un avis réel porte celui du praticien. */
async function avisUrssaf(an: number, mensualite: number, avecNumero: boolean): Promise<Uint8Array> {
  const mois = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
  const m = mensualite.toFixed(2).replace('.', ',')
  const lignes = ['URSSAF', 'Praticien fictif de la répétition', ...(avecNumero ? ['N° de sécurité sociale : 1 21 12 77 131 232 50'] : []),
    `ÉCHÉANCIER DE COTISATIONS ${an}`, 'Date', 'Régularisation', 'Cotisations provisionnelles', 'Montant restant à payer',
    ...mois.flatMap((x) => ['05 ' + x, '0,00 €', `${m} €`, `${m} €`])]
  const octets = await pdfDe(lignes)
  inscrire(octets, { lignes, citation: { tiers: 'URSSAF', date: null, devise: null, totalTtc: null, totalHt: null, totalTva: null } })
  return octets
}

/** L'avis de la CARPIMKO, à la forme réelle (« 10 JUILLET 2023  1191,00 EUROS ») : l'appel d'une année, puis une section
 *  « PRÉVISIONNEL » de la suivante, que la caisse prélève dès janvier. */
async function avisCarpimko(appel: { an: number; jour: string; montant: number }[], previsionnel: { an: number; jour: string; montant: number }[]): Promise<Uint8Array> {
  const mois = ['JANVIER', 'FÉVRIER', 'MARS', 'AVRIL']
  const ligne = (e: { an: number; jour: string; montant: number }, i: number) => `${e.jour} ${mois[i % 4]} ${e.an}  ${e.montant.toFixed(2).replace('.', ',')} EUROS`
  const lignes = ['CARPIMKO', 'Appel de cotisations', ...appel.map(ligne), ...(previsionnel.length ? ['ÉCHÉANCIER PRÉVISIONNEL', ...previsionnel.map(ligne)] : [])]
  const octets = await pdfDe(lignes.map((l) => l.normalize('NFD').replace(/\p{M}/gu, '')))
  inscrire(octets, { lignes, citation: { tiers: 'CARPIMKO', date: null, devise: null, totalTtc: null, totalHt: null, totalTva: null } })
  return octets
}

// ── L'onglet Cotisations : le dépôt d'un avis et la création de ses échéances, dans l'ordre de l'écran ─────────────────────
type Issue = { refus: string } | { proposees: EcheanceProposee[] }
/** `handleUpload` de CotisationsTab.tsx, pas à pas : les bornes, l'empreinte relue, la lecture AVANT le stockage, le dépôt, la ligne. */
async function deposerLAvis(dossier: string, choisi: File): Promise<Issue> {
  const { fichier: file, refus: refusDeLaConversion } = await fichierADeposer(choisi)
  if (refusDeLaConversion) return { refus: refusDeLaConversion.message }
  const pret = await preparerPiece(file)
  if ('refus' in pret) return { refus: pret.refus.message }
  const hash = await hashFichier(file)
  if (await fichierDejaPresent(dossier, hash)) return { refus: 'déjà présent dans ce dossier' }
  const lecture = await lireAvantLeStockage(file)
  if (lecture.etat === 'bordereau') return { refus: 'bordereau' }
  if (lecture.etat === 'numero_de_securite_sociale') return { refus: 'numero_de_securite_sociale' }
  const path = cleDuFichierDepose(dossier, Date.now(), pret.type, 'documents')
  const { error: uploadError } = await poche.storage.from('pieces').upload(path, pret.corps)
  if (uploadError) return { refus: `le stockage refuse : ${uploadError.message}` }
  const { error } = await poche.from('documents_divers').insert({ dossier_id: dossier, storage_path: path, storage_hash: hash, nom_fichier: file.name, categorie: 'cotisation' })
  if (error) return { refus: `la base refuse : ${error.message}` }
  return { proposees: lecture.etat === 'lue' ? lecture.extraction.lecture_cotisation.echeances : [] }
}

/** Le PostgREST de poche rend la forme d'une tranche, que son type ne dit pas (enBase.mts le lit de même). */
const tranche = <T,>(r: unknown) => r as PromiseLike<TrancheLue<T>>

interface LuDesCotisations { cotisations: CotisationDeclaree[]; paiements: LigneBancaire[]; anneesValidees: number[] }
async function lireLOnglet(dossier: string): Promise<LuDesCotisations> {
  const c = await lireTout<CotisationDeclaree>((d, f) => tranche<CotisationDeclaree>(poche.from('cotisations_declarees').select('*', { count: 'exact' })
    .eq('dossier_id', dossier).order('echeance', { ascending: false }).order('id').range(d, f)))
  const p = await lireTout<LigneBancaire>((d, f) => tranche<LigneBancaire>(poche.from('lignes_bancaires').select('*', { count: 'exact' })
    .eq('dossier_id', dossier).eq('statut', 'rapprochee').not('cotisation_id', 'is', null).order('date', { ascending: false }).order('id').range(d, f)))
  const e = await lireTout<{ annee: number }>((d, f) => tranche<{ annee: number }>(poche.from('exercices_valides').select('annee', { count: 'exact' }).eq('dossier_id', dossier).order('annee').range(d, f)))
  if (!c.complete || !p.complete || !e.complete) throw new Error('l’onglet Cotisations est lu en partie')
  return { cotisations: c.lignes, paiements: p.lignes.map((l) => ({ ...l, montant: Number(l.montant) })), anneesValidees: e.lignes.map((x) => x.annee) }
}

/** `creerEcheancesProposees`, pas à pas, sur la lecture de l'onglet `lu` (celle d'avant le clic, comme l'écran la tient). */
async function creerLesEcheances(dossier: string, proposees: EcheanceProposee[], organisme: OrganismeCotisation, lu: LuDesCotisations) {
  const proposeesOuvertes = proposees.filter((e) => !dateFigee(e.date, lu.anneesValidees))
  const paiementDe = new Map(lu.paiements.flatMap((l) => (l.cotisation_id ? [[l.cotisation_id, l] as const] : [])))
  const figeeDe = exercicesDesEcheances((c) => paiementDe.get(c.id) ?? null, lu.anneesValidees).figee
  const sortDeLAvis = (e: EcheanceProposee) => sortDeLaProposee(e, lu.cotisations, organisme)
  const plan = remplacementsDesPrevisionnelles(proposeesOuvertes, lu.cotisations, {
    payeeParUnMouvement: (c) => paiementDe.has(c.id), paiementsLus: true, figee: (c) => figeeDe(c) !== null,
  }, organisme)
  if (plan.inconnues.size > 0) return { refus: 'remplacements inconnus', inseres: 0, remplacees: 0, confirmees: 0, figees: proposees.length - proposeesOuvertes.length }
  const aInserer = proposeesOuvertes.filter((e, i) => sortDeLAvis(e).sort === 'nouvelle' && !plan.remplacements.has(i))
    .map((e) => ({ dossier_id: dossier, echeance: e.date, montant_appele: e.montant, previsionnel: e.previsionnel, organisme }))
  const aRemplacer = [...plan.remplacements].map(([i, prevue]) => ({ e: proposeesOuvertes[i], prevue }))
  const aConfirmer = proposeesOuvertes.map((e) => { const s = sortDeLAvis(e); return { e, existante: s.sort === 'confirme' ? s.prevue : undefined } })
    .filter((x): x is { e: EcheanceProposee; existante: CotisationDeclaree } => !!x.existante)
  const aMettreAJour = aConfirmer.filter((x) => !figeeDe(x.existante) && !x.existante.paiement_personnel_le)
  if (aInserer.length > 0) {
    const relue = await lireTout<{ id: string; echeance: string; organisme: string | null; montant_appele: number; previsionnel: boolean }>((d, f) =>
      tranche<{ id: string; echeance: string; organisme: string | null; montant_appele: number; previsionnel: boolean }>(poche.from('cotisations_declarees')
        .select('id, echeance, organisme, montant_appele, previsionnel', { count: 'exact' })
        .eq('dossier_id', dossier).order('echeance', { ascending: false }).order('id').range(d, f)))
    if (!relue.complete) return { refus: 'relecture incomplète', inseres: 0, remplacees: 0, confirmees: 0, figees: 0 }
    if (!memesEcheances(lu.cotisations, relue.lignes)) return { refus: ECHEANCES_CHANGEES_DEPUIS_LA_LECTURE, inseres: 0, remplacees: 0, confirmees: 0, figees: 0 }
    const { error } = await poche.from('cotisations_declarees').insert(aInserer)
    if (error) throw new Error(`l’insertion des échéances est refusée : ${error.message}`)
  }
  let nonEcrites = 0
  const mettreAJourSiInchangee = async (existante: CotisationDeclaree, valeur: Partial<CotisationDeclaree>, sansVerseNiPaiement: boolean) => {
    let r = poche.from('cotisations_declarees').update(valeur).eq('id', existante.id).eq('echeance', existante.echeance)
      .eq('montant_appele', existante.montant_appele).eq('previsionnel', true)
    if (sansVerseNiPaiement) r = r.is('montant_verse', null).is('paiement_personnel_le', null)
    const { data, error } = await r.select('id').maybeSingle()
    if (error) throw new Error(`la mise à jour d’une prévisionnelle est refusée : ${error.message}`)
    if (!data) nonEcrites += 1
  }
  for (const { e, existante } of aMettreAJour) await mettreAJourSiInchangee(existante, { montant_appele: e.montant, previsionnel: false }, false)
  for (const { e, prevue } of aRemplacer) await mettreAJourSiInchangee(prevue, { echeance: e.date, montant_appele: e.montant, previsionnel: false }, true)
  return { refus: nonEcrites > 0 ? `${nonEcrites} prévisionnelle(s) non mise(s) à jour` : null, inseres: aInserer.length, remplacees: aRemplacer.length, confirmees: aMettreAJour.length, figees: proposees.length - proposeesOuvertes.length }
}

// ── Le déroulé ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export async function jouerLesGestesDeJanvier(x: ContexteDeJanvier): Promise<void> {
  const { adresse, dossier, chef, run, an, requete, constat } = x
  const CLIENT = `${run}-0000-4000-9000-000000000005`
  requete(`insert into auth.users (id, email) values ('${CLIENT}', 'client-${run}@repetition.invalid');
    insert into memberships (user_id, dossier_id, role, email, droit_dossier, droit_banque) values ('${CLIENT}', '${dossier}', 'client', 'client-${run}@repetition.invalid', true, true);
    select 1`)
  let refusLeve = false
  const { appels } = brancherExtractPiece(chef, CLIENT, () => refusLeve)
  const compter = (sql: string) => Number(requete(sql))
  const objets = () => objetsDuStockage(adresse, 'pieces', `${dossier}/`)
  const objetsAvant = objets().length

  // 12j-1. Un lot de trente fichiers par le cabinet (« Importer un dossier ») : vingt-sept factures, deux copies exactes sous
  // un autre nom, un bordereau de télétransmission (BOR6 : refusé au dépôt, lu par pdf.js dans le « navigateur »).
  brancherLaPoche(adresse, chef)
  const factures = await Promise.all(Array.from({ length: 27 }, (_, i) => factureFictive(an, i + 1)))
  const bordereau = await pdfDesBordereauxDeLExport([{ journee: `${an}-01-05`, regime: 1, caisse: 931, amo: { montant: 16.1, statut: 'Payé' }, amc: { montant: 6.9, statut: 'Payé' } }])
  const lot: File[] = [
    ...factures.slice(0, 14).map((f) => enFichier(f.octets, f.nom, 'application/pdf')),
    enFichier(factures[3].octets, 'facture-04-copie.pdf', 'application/pdf'),
    enFichier(bordereau, 'bordereau-teletransmission.pdf', 'application/pdf'),
    ...factures.slice(14).map((f) => enFichier(f.octets, f.nom, 'application/pdf')),
    enFichier(factures[20].octets, 'scan-facture-21.pdf', 'application/pdf'),
  ]
  const importerLeLot = async (fichiers: File[]): Promise<ResultatImportFichier[]> => {
    const hashsConnus = await chargerHashsExistants(dossier)
    const { data } = await poche.auth.getUser()
    const issues: ResultatImportFichier[] = []
    for (const file of fichiers) issues.push(await importerFichierDossier({ dossierId: dossier, file, sousDossierId: null, hashsConnus, userId: data.user!.id }))
    return issues
  }
  const resume = (issues: { statut: string; message?: string; definitif?: true }[]) => {
    const n = (s: string) => issues.filter((i) => i.statut === s).length
    return `${n('ok')} importé(s), ${n('doublon')} doublon(s), ${n('erreur')} refusé(s)${issues.filter((i) => i.statut === 'erreur').map((i) => ` [${i.definitif ? 'définitif' : 'rejouable'} : ${(i.message ?? '').slice(0, 90)}]`).join('')}`
  }
  const piecesAvant = compter(`select count(*) from pieces where dossier_id = '${dossier}'`)
  const premier = await importerLeLot(lot)
  const piecesApres = compter(`select count(*) from pieces where dossier_id = '${dossier}'`)
  const textes = compter(`select count(*) from piece_textes_ocr t join pieces p on p.id = t.piece_id where p.dossier_id = '${dossier}' and p.date_piece >= '${an}-01-01'`)
  console.log(`12j. le lot de 30 fichiers : ${resume(premier)} ; ${piecesApres - piecesAvant} pièce(s) écrite(s), ${textes} texte(s) lu(s) gardé(s), ${objets().length - objetsAvant} fichier(s) au stockage`)
  if (premier.filter((i) => i.statut === 'ok').length !== 27 || premier.filter((i) => i.statut === 'doublon').length !== 2) constat('12j. le lot de 30 : pas 27 importés et 2 doublons')
  const refuse = premier[15]
  if (refuse.statut !== 'erreur' || refuse.definitif !== true) constat(`12j. le bordereau du lot n’est pas refusé d’un refus définitif (${JSON.stringify(refuse)})`)
  if (piecesApres - piecesAvant !== 27 || objets().length - objetsAvant !== 27) constat('12j. le lot : les pièces écrites ou les fichiers déposés ne sont pas 27')
  // Chaque pièce du lot : son chemin dans son dossier, son fichier au stockage, à l'octet, son montant lu (TTC, un dossier exonéré).
  const lues = JSON.parse(requete(`select coalesce(json_agg(json_build_object('chemin', storage_path, 'hash', storage_hash, 'ttc', montant_ttc, 'tiers', tiers, 'date', date_piece, 'type', type_piece, 'statut', statut)), '[]') from pieces where dossier_id = '${dossier}' and storage_hash in (${factures.map((f) => `'${sha(f.octets)}'`).join(', ')})`)) as { chemin: string; hash: string; ttc: number | null; tiers: string | null; date: string | null; type: string; statut: string }[]
  const fautes = lues.filter((p) => {
    const f = factures.find((k) => sha(k.octets) === p.hash)!
    const octets = octetsDuStockage.get(`pieces/${p.chemin}`)
    return !p.chemin.startsWith(`${dossier}/`) || !octets || sha(octets) !== p.hash || Number(p.ttc) !== f.ttc || p.date === null || p.statut !== 'a_valider'
  })
  console.log(`  les 27 pièces relues : ${lues.length} lue(s) en base, ${fautes.length} en faute ; types ${[...new Set(lues.map((p) => p.type))].join(', ')} ; ${lues.filter((p) => p.tiers).length} tiers lu(s)`)
  if (lues.length !== 27 || fautes.length > 0) constat(`12j. les pièces du lot : ${fautes.length} en faute (chemin, fichier, montant, date ou statut) sur ${lues.length}`)

  // 12j-2. Le même lot rejoué : tout ce que la base a reçu est « déjà au dossier », le bordereau toujours refusé.
  const second = await importerLeLot(lot)
  console.log(`12j. le même lot rejoué : ${resume(second)}`)
  if (second.filter((i) => i.statut === 'doublon').length !== 29 || compter(`select count(*) from pieces where dossier_id = '${dossier}'`) !== piecesApres) constat('12j. le lot rejoué : pas 29 doublons, ou une pièce de plus')

  // 12j-3. Deux sessions sur le même lot (deux onglets du cabinet, chacun ses empreintes lues à l'ouverture) : la relecture de
  // l'empreinte avant l'envoi (`fichierDejaPresent`) retient chaque fichier que l'autre session a déjà écrit.
  const lot2 = await Promise.all(Array.from({ length: 5 }, (_, i) => factureFictive(an, 40 + i)))
  const fichiers2 = lot2.map((f) => enFichier(f.octets, f.nom, 'application/pdf'))
  const hashsA = await chargerHashsExistants(dossier)
  const hashsB = await chargerHashsExistants(dossier)
  const issuesA: ResultatImportFichier[] = []
  const issuesB: ResultatImportFichier[] = []
  for (const file of fichiers2) {
    issuesA.push(await importerFichierDossier({ dossierId: dossier, file, sousDossierId: null, hashsConnus: hashsA, userId: chef }))
    issuesB.push(await importerFichierDossier({ dossierId: dossier, file, sousDossierId: null, hashsConnus: hashsB, userId: chef }))
  }
  const ecrites2 = compter(`select count(*) from pieces where dossier_id = '${dossier}' and storage_hash in (${lot2.map((f) => `'${sha(f.octets)}'`).join(', ')})`)
  console.log(`12j. deux sessions sur le même lot de 5 : la première ${resume(issuesA)} ; la seconde ${resume(issuesB)} ; ${ecrites2} pièce(s) en base`)
  if (ecrites2 !== 5 || issuesB.some((i) => i.statut !== 'doublon')) constat('12j. deux sessions : un fichier écrit deux fois, ou la seconde n’est pas retenue')

  // 12j-4. Le praticien dépose son relevé en OFX depuis « Mes pièces » (PRAT-OFX-Q1 (A)) : rangé en relevé bancaire, sans lecture.
  brancherLaPoche(adresse, CLIENT)
  const appelsAvant = appels.length
  const ofx = ofxSgml({ du: `${an - 1}-12-01`, au: `${an - 1}-12-31`, soldeFin: 1234.56, acctid: '00012345678', serveur: `${an}-01-03`, operations: [{ date: `${an - 1}-12-15`, libelle: 'VIR FICTIF', montant: 10 }] })
  const depot: ResultatDepot = await deposerFichier(dossier, enFichier(ofx, 'releve-decembre.ofx', 'application/x-ofx'), new Set())
  const docOfx = JSON.parse(requete(`select coalesce(json_agg(json_build_object('categorie', categorie, 'chemin', storage_path, 'deposant', deposant)), '[]') from documents_divers where dossier_id = '${dossier}' and storage_hash = '${sha(ofx)}'`)) as { categorie: string; chemin: string; deposant: string | null }[]
  const redepot = await deposerFichier(dossier, enFichier(ofx, 'releve-decembre-bis.ofx', 'application/x-ofx'), new Set())
  console.log(`12j. le relevé OFX déposé par le praticien : ${depot.statut}${depot.statut === 'erreur' ? ` (${depot.message})` : ''} ; en base : ${docOfx.map((d) => `${d.categorie}, déposé par ${d.deposant === CLIENT ? 'le client' : d.deposant}`).join(' ; ') || 'rien'} ; `
    + `${appels.length - appelsAvant} lecture(s) ; redéposé : ${redepot.statut}`)
  if (depot.statut !== 'ok' || docOfx.length !== 1 || docOfx[0].categorie !== 'releve_bancaire' || appels.length !== appelsAvant || redepot.statut !== 'doublon') constat('12j. le relevé OFX du praticien : pas rangé en relevé bancaire sans lecture, ou redéposé deux fois')
  if (docOfx[0] && !octetsDuStockage.has(`pieces/${docOfx[0].chemin}`)) constat('12j. le relevé OFX du praticien : son fichier n’est pas au stockage')
  // Ce que le client ne lit pas : le fichier d'une pièce du lot du cabinet (sans la case « Dossier », il ne lirait que ses dépôts ; avec elle, tout).
  const { error: lectureClient } = await poche.storage.from('pieces').download(lues[0]?.chemin ?? '')
  console.log(`  le client « Dossier » télécharge un fichier du lot du cabinet : ${lectureClient ? `refusé (${lectureClient.message})` : 'lu'}`)

  // 12j-5. L'avis de l'Urssaf, qui porte un numéro de sécurité sociale (PATIENT-DOC-Q2) : extract-piece levée (la variante),
  // l'avis se refuse avant le stockage, rien n'est proposé — l'échéancier serait à saisir à la main ; baissée (servie), accepté.
  brancherLaPoche(adresse, chef)
  const urssaf = x.prelevements.urssaf
  const avisU = await avisUrssaf(an, -urssaf.montant, true)
  refusLeve = true
  const objetsU = objets().length
  const refuseU = await deposerLAvis(dossier, enFichier(avisU, 'avis-urssaf.pdf', 'application/pdf'))
  refusLeve = false
  console.log(`12j. l’avis de l’Urssaf (un numéro de sécurité sociale) devant extract-piece levée : ${'refus' in refuseU ? `refusé (${refuseU.refus})` : 'accepté'} ; ${objets().length - objetsU} fichier(s) déposé(s), `
    + `${compter(`select count(*) from documents_divers where dossier_id = '${dossier}' and storage_hash = '${sha(avisU)}'`)} ligne(s)`)
  if (!('refus' in refuseU) || refuseU.refus !== 'numero_de_securite_sociale' || objets().length !== objetsU) constat('12j. l’avis au numéro, extract-piece levée : il n’est pas refusé avant le stockage')
  const accepteU = await deposerLAvis(dossier, enFichier(avisU, 'avis-urssaf.pdf', 'application/pdf'))
  if ('refus' in accepteU) { constat(`12j. l’avis de l’Urssaf, extract-piece servie : refusé (${accepteU.refus})`); return }
  const creeU = await creerLesEcheances(dossier, accepteU.proposees, 'urssaf', await lireLOnglet(dossier))
  console.log(`  servie (baissée) : accepté, ${accepteU.proposees.length} échéance(s) proposée(s) ; créées ${creeU.inseres}, figées ${creeU.figees}${creeU.refus ? `, ${creeU.refus}` : ''}`)
  if (accepteU.proposees.length !== 12 || creeU.inseres !== 12 || creeU.refus) constat('12j. l’échéancier de l’Urssaf : pas douze échéances créées')

  // 12j-6. La CARPIMKO : l'appel de l'année validée et sa section « PRÉVISIONNEL » (les figées écartées, les prévisionnelles
  // créées), puis l'appel définitif, d'une autre date du même mois, qui remplace la prévisionnelle de janvier.
  const carp = x.prelevements.carpimko
  const avisP = await avisCarpimko([{ an: an - 1, jour: '10', montant: 380 }, { an: an - 1, jour: '10', montant: 380 }],
    [{ an, jour: '10', montant: 400 }, { an, jour: '10', montant: 400 }, { an, jour: '10', montant: 400 }, { an, jour: '10', montant: 400 }])
  const deposeP = await deposerLAvis(dossier, enFichier(avisP, 'carpimko-appel.pdf', 'application/pdf'))
  if ('refus' in deposeP) { constat(`12j. l’avis prévisionnel de la CARPIMKO refusé (${deposeP.refus})`); return }
  const creeP = await creerLesEcheances(dossier, deposeP.proposees, 'carpimko', await lireLOnglet(dossier))
  const jourDefinitif = carp.date.slice(8, 10)
  const avisD = await avisCarpimko([{ an, jour: jourDefinitif, montant: -carp.montant }], [])
  const deposeD = await deposerLAvis(dossier, enFichier(avisD, 'carpimko-definitif.pdf', 'application/pdf'))
  if ('refus' in deposeD) { constat(`12j. l’appel définitif de la CARPIMKO refusé (${deposeD.refus})`); return }
  const luAvant = await lireLOnglet(dossier)
  const creeD = await creerLesEcheances(dossier, deposeD.proposees, 'carpimko', luAvant)
  const carpEnBase = (await lireLOnglet(dossier)).cotisations.filter((c) => c.organisme === 'carpimko' && c.echeance >= `${an}-01-01`).sort((a, b) => a.echeance.localeCompare(b.echeance))
  console.log(`12j. la CARPIMKO : l’avis prévisionnel, ${deposeP.proposees.length} proposée(s), créées ${creeP.inseres}, figées ${creeP.figees} ; l’appel définitif du ${carp.date} : remplacée(s) ${creeD.remplacees}, créée(s) ${creeD.inseres}${creeD.refus ? `, ${creeD.refus}` : ''} ; `
    + `en base : ${carpEnBase.map((c) => `${c.echeance} ${c.montant_appele}${c.previsionnel ? ' (prév.)' : ''}`).join(', ')}`)
  if (creeP.inseres !== 4 || creeP.figees !== 2 || creeD.remplacees !== 1 || creeD.inseres !== 0 || carpEnBase.length !== 4
    || !carpEnBase.some((c) => c.echeance === carp.date && Number(c.montant_appele) === -carp.montant && !c.previsionnel)) constat('12j. la CARPIMKO : la prévisionnelle de janvier n’est pas remplacée par l’appel définitif')
  // La contre-épreuve de la relecture : la création de l'avis de l'Urssaf rejouée sur une lecture d'avant elle (un second onglet
  // resté ouvert, qui ne voit pas l'échéancier créé) est retenue, rien n'est créé deux fois.
  const rejoue = await creerLesEcheances(dossier, accepteU.proposees, 'urssaf', { ...luAvant, cotisations: luAvant.cotisations.filter((c) => c.organisme !== 'urssaf') })
  console.log(`  la création rejouée sur une lecture d’avant (un second onglet) : ${rejoue.refus ?? `rien de retenu, ${rejoue.inseres} créée(s)`}`)
  if (rejoue.refus !== ECHEANCES_CHANGEES_DEPUIS_LA_LECTURE) constat('12j. la relecture avant de créer les échéances ne retient pas un second onglet')

  // 12j-7. Les prélèvements de janvier du relevé, rapprochés de leurs échéances comme la fiche d'un mouvement le fait (le
  // candidat seul proposé, `refusRapprochementCotisation`, puis `rapprocher_cotisation` sur l'écriture composée).
  const lu = await lireLOnglet(dossier)
  const lignes = JSON.parse(requete(`select coalesce(json_agg(l), '[]') from lignes_bancaires l where dossier_id = '${dossier}' and date between '${an}-01-01' and '${an}-01-31' and montant < 0`)) as LigneBancaire[]
  for (const [nom, p] of [['urssaf', urssaf], ['carpimko', carp]] as const) {
    const ligne = lignes.map((l) => ({ ...l, montant: Number(l.montant) })).find((l) => l.date === p.date && l.montant === p.montant)
    if (!ligne) { constat(`12j. le prélèvement ${nom} du ${p.date} n’est pas au relevé`); continue }
    const candidats = candidatsCotisations(ligne, lu.cotisations, new Set(lu.paiements.map((l) => l.cotisation_id!)))
    if (candidats.length !== 1 || candidats[0].organisme !== nom) { constat(`12j. le prélèvement ${nom} : ${candidats.length} échéance(s) candidate(s)`); continue }
    const refus = refusRapprochementCotisation(ligne, candidats[0], x.mode)
    if (refus) { constat(`12j. le prélèvement ${nom} : ${refus}`); continue }
    const { error } = await poche.rpc('rapprocher_cotisation', { p_ligne_bancaire_id: ligne.id, p_cotisation_id: candidats[0].id, p_ecritures: ecritureDeLaCotisation(ligne, candidats[0], x.mode, x.plan) })
    if (error) constat(`12j. le rapprochement du prélèvement ${nom} est refusé : ${error.message}`)
  }
  const apres = await lireLOnglet(dossier)
  const brouillon = JSON.parse(requete(`select coalesce(json_agg(e), '[]') from ecritures_brouillon e where dossier_id = '${dossier}'`)) as { compte: string; sens: string; montant: number; ligne_bancaire_id: string | null; date: string }[]
  const ecritesCot = brouillon.filter((e) => e.date >= `${an}-01-01` && apres.paiements.some((p) => p.id === e.ligne_bancaire_id))
  const comptes = JSON.parse(requete(`select coalesce(json_agg(c), '[]') from comptes_bancaires c where dossier_id = '${dossier}'`))
  const ecrire = cotisationsAEcrire(brouillon as never, apres.paiements, apres.cotisations, x.mode, null, x.plan, banquesDuDossier({ etat: 'lus', comptes }, x.plan)).filter((r) => r.cotisation.echeance >= `${an}-01-01`)
  console.log(`12j. les prélèvements de janvier rapprochés : ${apres.paiements.filter((p) => p.date >= `${an}-01-01`).length} ; leurs écritures : ${ecritesCot.map((e) => `${e.compte} ${e.sens === 'debit' ? 'D' : 'C'} ${Number(e.montant).toFixed(2)}`).sort().join(', ')} ; à écrire encore : ${ecrire.length}`)
  if (apres.paiements.filter((p) => p.date >= `${an}-01-01`).length !== 2 || ecritesCot.length !== 4 || ecrire.length > 0) constat('12j. les deux prélèvements de janvier ne sont pas rapprochés et écrits')
  brancherLesFonctions(null)
}
