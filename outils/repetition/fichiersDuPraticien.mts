// LES FICHIERS DU PRATICIEN, LUS COMME L'APPLICATION LES LIT (la répétition en base, 12r) — des relevés bancaires et un export de
// paiements de l'assurance maladie FICTIFS, écrits octet par octet au format d'une banque que src/lib/importReleveBanques.test.ts
// connaît (la Caisse d'Épargne « 2020 » à préambule, LCL à tabulations sans en-tête) ou à la spécification OFX 1.x (SGML, l'en-tête
// qui dit CHARSET:1252), puis lus par la chaîne de l'écran, de l'octet à ce qui part en base, sans rien d'interprété d'avance :
//
//   - le relevé : `decoderReleve`, `lireReleveOfxQif` (un OFX ou un QIF se reconnaît au contenu), sinon `refusDuDecoupage`,
//     `parseCsv`, `detectColumnMapping`, `lignesDeDonnees`, `colonneDeLaDateDeValeur`, `interpreterReleve` au jour de Paris ; les
//     refus de l'écran dans son ordre (`refusDesTableauxSuivants`, `refusDeLaDevise`, `refusDuReglage`, `refusDesLignesATrancher`,
//     le compte : `compteDeLImport`, `refusDuCompte`, `refusDuNomDuFichier`, `refusDeLIdentifiant`) ; les lignes à insérer
//     (`statutPourMouvement` sous les règles du dossier, la date de valeur sous son drapeau, `partagerParMultiplicite`, la frontière
//     de validation) ; le contrôle (`controlerSolde` sur les soldes du contrôle et TOUTES les opérations du fichier) ; la convention
//     du solde d'ouverture (`conventionALImport` contre les contrôles du compte lus en entier, `conventionAGarder` sans réponse) ;
//     la fin d'identifiant d'un OFX à poser (`finAPoser`). C'est la suite de BanqueTab.tsx, `handleFile` puis l'import du CSV
//     (le bouton « Importer ») ; un écart entre ce module et l'écran se corrige des deux côtés ;
//   - les paiements de l'assurance maladie : `decoderLeFichier`, `separateurPropose`, `decouperLeFichier`, `aLaFormeDUnEnTete`,
//     `tableauDuFichier`, le réglage des colonnes choisi comme le cabinet le coche (`reglageChoisi`, `refusDuReglage`),
//     `lireLesPaiements`, `importAEnvoyer`, `refusAvantLEnvoi` contre les paiements en base — la suite de
//     components/PaiementsAssuranceMaladie.tsx.
//
// Aucun nom de patient : les libellés sont ceux d'un relevé de professionnel (CPAM, URSSAF, frais), et l'export de paiements ne
// porte que des journées, des organismes, des montants et des statuts.

import { colonneDeLaDateDeValeur, detectColumnMapping, lignesDeDonnees, parseCsv, refusDeLaDevise, refusDuDecoupage } from '../../src/lib/csv'
import {
  AUCUNE_DECISION, interpreterReleve, partagerParMultiplicite, phraseDesEcartees, refusDesLignesATrancher, refusDesTableauxSuivants,
  refusDuReglage, type ReglageDeLImport, type ReleveInterprete,
} from '../../src/lib/importReleve'
import { colonneDeLaDateDeValeurDuReleve, decoderReleve, lireReleveOfxQif, NOM_DU_FORMAT, REGLAGE_OFX_QIF } from '../../src/lib/releveOfxQif'
import { DATE_DE_VALEUR_PREVUE } from '../../src/lib/dateDeValeur'
import { controlerSolde, type ControleSolde } from '../../src/lib/soldeReleve'
import { conventionAGarder, conventionALImport, COUVERTURE_RELUE_PREVUE, type ConventionALImport, type ConventionDuSolde, type ReponseDeLaConvention } from '../../src/lib/couvertureRelue'
import {
  CONTROLE_DE_L_OFX_PAR_L_ENCHAINEMENT_PREVU, controleDeLOfx, ouvertureDeLOfx, refusDeLOuverture, sansLesOperationsDeLaJonction,
  type OfxAControler, type OuvertureDeLOfx, type ReponseDeLOuverture,
} from '../../src/lib/controleDeLOfxParLEnchainement'
import { JUMEAUX_A_L_IMPORT_PREVUS, partagerAvecLesJumeaux, periodesDesRelevesQuiTiennent, type JumeauALImport } from '../../src/lib/jumeauxALImport'
import {
  compteAEcrire, compteDeLImport, finAPoser, partDuCompte, refusDeLIdentifiant, refusDesDatesHorsDuCompte, refusDuCompte, refusDuNomDuFichier,
  refusDuNomDUnAutreReleve, type LectureDesComptes,
} from '../../src/lib/importParCompte'
import { statutPourMouvement } from '../../src/lib/reglesIgnorees'
import type { RegleDeSens } from '../../src/lib/sensDesReglesIgnorees'
import { estFigee } from '../../src/lib/validationExercice'
import type { ControleReleveBancaire, LigneBancaire } from '../../src/lib/types'
import { decoderLeFichier, decouperLeFichier, separateurPropose, tableauDuFichier } from '../../src/lib/contactsImportFichier'
import {
  aLaFormeDUnEnTete, importAEnvoyer, lireLesPaiements, refusAvantLEnvoi, refusDuReglage as refusDuReglageDesPaiements,
  type ImportAEnvoyer, type LectureDesPaiements, type PaiementEnBase,
} from '../../src/lib/paiementsAssuranceMaladie'
import { reglageChoisi, reglageVide, type ReglageDUnePartALEcran } from '../../src/lib/paiementsAssuranceMaladieVue'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { lireLeBordereauDeTeletransmission, type OuvrirLeBordereau, type TacheDeTextePdfJs } from '../../src/lib/bordereauDeTeletransmissionLecture'
import { factureDesBordereaux, type FactureDesBordereaux } from '../../src/lib/factureAssuranceMaladie'
import { choixRetenus, fichiersDeLEnvoi, organismesAChoisir, refusAvantLEnvoiDuFacture } from '../../src/lib/factureAssuranceMaladieVue'
import { lotsDeLExport, pdfDesBordereaux } from '../demonstration/bordereaux.mts'

// ── L'écriture des fichiers ──────────────────────────────────────────────────────────────────────────────────────────

/** Une opération du relevé fictif, telle que la banque l'imprime. */
export interface OperationDuFichier { date: string; libelle: string; montant: number; dateValeur?: string; type?: string }

const jjmmaaaa = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
/** Un montant comme une banque française l'écrit : la virgule décimale, sans zéro final inutile (« -12,5 », « +312,8 »). */
const aLaFrancaise = (n: number, signeDuCredit = '') => {
  const t = (Math.round(Math.abs(n) * 100) / 100).toString().replace('.', ',')
  return n < 0 ? `-${t}` : `${signeDuCredit}${t}`
}

/** Le texte en windows-1252 (l'encodage d'un export français) : un caractère sur un octet, l'euro à 0x80. */
export function enWindows1252(texte: string): Uint8Array {
  return Uint8Array.from([...texte].map((c) => {
    if (c === '€') return 0x80
    const code = c.charCodeAt(0)
    if (code > 0xff) throw new Error(`« ${c} » ne s’écrit pas en windows-1252`)
    return code
  }))
}

/** La Caisse d'Épargne « 2020 » : un préambule qui date la période, le solde de fin AVANT l'en-tête, le solde de début en dernière
 *  ligne, les opérations de la plus récente à la plus ancienne, Débit et Crédit en deux colonnes (le crédit signé « + »). */
export function csvCaisseEpargne(p: { du: string; au: string; soldeDebut: number; soldeFin: number; operations: readonly OperationDuFichier[] }): Uint8Array {
  const ops = [...p.operations].sort((a, b) => b.date.localeCompare(a.date))
  const lignes = [
    `Code de la banque : 00000;Code de l'agence : 00000;Date de début de téléchargement : ${jjmmaaaa(p.du)};Date de fin de téléchargement : ${jjmmaaaa(p.au)};;`,
    'Numéro de compte : 00000000000;Nom du compte : CPT DEPOT PROF.;Devise : EUR;;;',
    ';;;;;',
    `Solde en fin de période;;;;${aLaFrancaise(p.soldeFin)};`,
    'Date;Numéro d\'opération;Libellé;Débit;Crédit;Détail',
    ...ops.map((o, i) => {
      const num = `${o.date.slice(8, 10)}${o.date.slice(5, 7)}${o.date.slice(0, 4)}${o.date.replaceAll('-', '')}-10.00.00.${String(i + 1).padStart(6, '0')} -`
      return `${jjmmaaaa(o.date)};${num};${o.libelle};${o.montant < 0 ? aLaFrancaise(o.montant) : ''};${o.montant >= 0 ? aLaFrancaise(o.montant, '+') : ''};`
    }),
    `Solde en début de période;;;;${aLaFrancaise(p.soldeDebut)};`,
  ]
  return enWindows1252(`${lignes.join('\r\n')}\r\n`)
}

/** LCL : des tabulations, aucun en-tête, le solde de début en première ligne et celui de fin en dernière (trois cellules de
 *  moins), le type de l'opération en troisième colonne, le libellé en cinquième. */
export function csvLcl(p: { du: string; au: string; soldeDebut: number; soldeFin: number; operations: readonly OperationDuFichier[] }): Uint8Array {
  const ops = [...p.operations].sort((a, b) => a.date.localeCompare(b.date))
  const lignes = [
    `${jjmmaaaa(p.du)}\t${aLaFrancaise(p.soldeDebut)}\t\t00000 000000X`,
    ...ops.map((o) => `${jjmmaaaa(o.date)}\t${aLaFrancaise(o.montant)}\t${o.type ?? (o.montant < 0 ? 'Prélèvement' : 'Virement')}\t\t${o.libelle}`),
    `${jjmmaaaa(p.au)}\t${aLaFrancaise(p.soldeFin)}\t\t00000 000000X`,
  ]
  return enWindows1252(`${lignes.join('\r\n')}\r\n`)
}

/** Un OFX 1.x (SGML, « Money ») d'un compte courant : l'en-tête qui dit CHARSET:1252, le solde comptable (LEDGERBAL) au dernier
 *  jour, la date de valeur (DTAVAIL) quand l'opération en porte une. `serveur` : le jour de la réponse de la banque (DTSERVER), par
 *  défaut le dernier jour (téléchargé ce jour-là : ce jour n'est pas tenu pour clos) ; un jour d'après le tient pour clos. */
export function ofxSgml(p: { du: string; au: string; soldeFin: number; acctid: string; operations: readonly OperationDuFichier[]; serveur?: string }): Uint8Array {
  const d = (iso: string) => iso.replaceAll('-', '')
  const entete = ['OFXHEADER:100', 'DATA:OFXSGML', 'VERSION:102', 'SECURITY:NONE', 'ENCODING:USASCII', 'CHARSET:1252', 'COMPRESSION:NONE',
    'OLDFILEUID:NONE', 'NEWFILEUID:NONE', ''].join('\r\n')
  const stmtrs = [
    '<STMTRS>', '<CURDEF>EUR',
    '<BANKACCTFROM>', '<BANKID>99999', '<BRANCHID>00001', `<ACCTID>${p.acctid}`, '<ACCTTYPE>CHECKING', '</BANKACCTFROM>',
    '<BANKTRANLIST>', `<DTSTART>${d(p.du)}`, `<DTEND>${d(p.au)}`,
    ...p.operations.flatMap((o, i) => [
      '<STMTTRN>', `<TRNTYPE>${o.type ?? (o.montant < 0 ? 'DEBIT' : 'CREDIT')}`, `<DTPOSTED>${d(o.date)}`,
      ...(o.dateValeur ? [`<DTAVAIL>${d(o.dateValeur)}`] : []),
      `<TRNAMT>${o.montant.toFixed(2)}`, `<FITID>REP${d(o.date)}${String(i).padStart(4, '0')}`, `<NAME>${o.libelle}`, '</STMTTRN>',
    ]),
    '</BANKTRANLIST>',
    '<LEDGERBAL>', `<BALAMT>${p.soldeFin.toFixed(2)}`, `<DTASOF>${d(p.au)}`, '</LEDGERBAL>',
    '</STMTRS>',
  ].join('\r\n')
  return enWindows1252(`${entete}\r\n<OFX>\r\n<SIGNONMSGSRSV1><SONRS><STATUS><CODE>0<SEVERITY>INFO</STATUS><DTSERVER>${d(p.serveur ?? p.au)}<LANGUAGE>FRA</SONRS></SIGNONMSGSRSV1>\r\n`
    + `<BANKMSGSRSV1>\r\n<STMTTRNRS><TRNUID>0<STATUS><CODE>0<SEVERITY>INFO</STATUS>\r\n${stmtrs}\r\n</STMTTRNRS>\r\n</BANKMSGSRSV1>\r\n</OFX>\r\n`)
}

/** Une facture de l'export de paiements du logiciel du praticien : sa journée comptable, son organisme, ses deux parts. */
export interface FactureDeLExport {
  journee: string; regime: number; caisse: number
  amo: { montant: number; statut: string }
  amc: { montant: number; statut: string } | null
}
/** L'export CSV de suivi des paiements (une ligne par facture, aucun nom) : au point-virgule, la virgule décimale, en
 *  windows-1252, un en-tête. Les colonnes : 0 journée, 1 régime, 2 caisse, 3 montant AMO, 4 statut AMO, 5 montant AMC, 6 statut AMC. */
export function csvPaiementsAssuranceMaladie(factures: readonly FactureDeLExport[]): Uint8Array {
  const lignes = [
    'Journée comptable;Régime;Caisse;Montant AMO;Statut AMO;Montant AMC;Statut AMC',
    ...factures.map((f) => [jjmmaaaa(f.journee), String(f.regime).padStart(2, '0'), String(f.caisse).padStart(3, '0'),
      aLaFrancaise(f.amo.montant), f.amo.statut, f.amc ? aLaFrancaise(f.amc.montant) : '', f.amc?.statut ?? ''].join(';')),
  ]
  return enWindows1252(`${lignes.join('\r\n')}\r\n`)
}

// ── Le relevé, lu comme l'onglet Banque le lit ─────────────────────────────────────────────────────────────────────────

export interface ContexteDeLImport {
  dossierId: string
  nom: string
  /** Les mouvements et les contrôles du dossier, lus en entier (l'écran : `lignesExistantes`, `controlesReleves`). */
  lignes: readonly (Pick<LigneBancaire, 'date' | 'libelle' | 'montant' | 'compte_bancaire_id' | 'source_fichier'>)[]
  controles: readonly ControleReleveBancaire[]
  comptes: LectureDesComptes
  /** Le compte choisi dans la liste, ou nul (un seul compte : le sien). */
  choisi: string | null
  regles: readonly RegleDeSens[]
  /** La frontière de validation (le 31/12 du dernier exercice validé), ou nulle. */
  frontiere: string | null
  aujourdhui: string
  /** La réponse du cabinet à la question du solde d'ouverture d'un OFX (OFX-COUV-Q1 (A)) : nulle tant qu'il n'a rien répondu. */
  reponseOuverture?: ReponseDeLOuverture | null
  /** Les rangs, dans les opérations de l'aperçu, des jumeaux dont le cabinet a changé le défaut (coché, décoché). */
  jumeauxChanges?: ReadonlySet<number>
  /** La réponse du cabinet à la question de la convention du solde d'un CSV (REL-BQ1-Q3) : nulle tant qu'il n'a rien répondu. */
  reponseConvention?: ReponseDeLaConvention | null
}

export type LigneAInserer = {
  dossier_id: string; date: string; libelle: string; montant: number; statut: string; source_fichier: string; libelle_brut: string
  compte_bancaire_id?: string; date_valeur?: string | null
}

export type ReleveLu =
  | { refus: string; format: string }
  | {
    refus: null; format: string; interpretation: ReleveInterprete; aInserer: LigneAInserer[]; doublons: number; figees: number
    controle: ControleSolde | null; convention: ConventionALImport; conventionGardee: ConventionDuSolde | null
    compteEcrit: string | null; finAPoser: string | null; phraseEcartees: string | null
    /** Ce que l'écran a jugé du solde d'ouverture d'un OFX (nul hors d'un OFX, ou drapeau baissé). */
    ouverture: OuvertureDeLOfx | null
    /** Les opérations du jour de jonction écartées de l'import (OFXV-Q1 (A)). */
    deLaJonction: number
    /** Les jumeaux à l'import, et ceux qui ne s'importent pas. */
    jumeaux: JumeauALImport<LigneAInserer, ContexteDeLImport['lignes'][number]>[]; jumeauxRetenus: number
  }

/** De l'octet à ce que le bouton « Importer » enverrait (BanqueTab.tsx, `handleFile` puis l'import du CSV). */
export function lireLeReleveCommeLOnglet(octets: Uint8Array, c: ContexteDeLImport): ReleveLu {
  const { texte, refus: refusDeLEncodage } = decoderReleve(octets)
  if (refusDeLEncodage) return { refus: refusDeLEncodage, format: '?' }
  let rows: string[][]
  let reglage: ReglageDeLImport
  let ligneEnTete: number | null = null
  let finDuFichier: string | null = null
  let format: string
  const normalise = lireReleveOfxQif(texte)
  if (normalise) {
    format = NOM_DU_FORMAT[normalise.format]
    if (normalise.refus !== null) return { refus: `Fichier ${format} refusé : ${normalise.refus}`, format }
    if (normalise.lignes.length === 0) return { refus: `Fichier ${format} sans aucune opération.`, format }
    rows = normalise.lignes.map((l) => [...l])
    reglage = { ...REGLAGE_OFX_QIF, ...(DATE_DE_VALEUR_PREVUE ? { colDateValeur: colonneDeLaDateDeValeurDuReleve(normalise.format) } : {}) }
    finDuFichier = normalise.finDIdentifiant
  } else {
    format = 'CSV'
    const refusDuFichier = refusDuDecoupage(texte)
    if (refusDuFichier) return { refus: refusDuFichier, format }
    rows = parseCsv(texte)
    if (rows.length === 0) return { refus: 'Fichier vide ou illisible.', format }
    const d = detectColumnMapping(rows)
    reglage = {
      colDate: d.colDate, colLibelle: d.colLibelle, hasHeader: d.hasHeader, format: d.format, colMontant: d.colMontant,
      colDebit: d.colDebit, colCredit: d.colCredit, colSolde: d.colSolde,
      ...(DATE_DE_VALEUR_PREVUE ? { colDateValeur: colonneDeLaDateDeValeur(rows) } : {}),
    }
    ligneEnTete = d.ligneEnTete
  }
  const { donnees, retirees } = lignesDeDonnees(rows, reglage.hasHeader, ligneEnTete)
  const interpretation = interpreterReleve(donnees, reglage, AUCUNE_DECISION, retirees, c.aujourdhui)
  const refus = (normalise ? null : refusDesTableauxSuivants(donnees) ?? refusDeLaDevise(rows, donnees))
    ?? refusDuReglage(reglage) ?? refusDesLignesATrancher(interpretation.aTrancher)
  if (refus) return { refus, format }
  const ofxQif = normalise

  const compteImport = compteDeLImport(c.comptes, c.choisi)
  const refusCompte = refusDuCompte(compteImport)
    // Les imports de la carte (RETRAITIMPORT-Q7) : nuls ici, les lignes de la répétition ne portent pas leur lot — la phrase d'hier.
    ?? refusDuNomDuFichier(c.nom, compteImport, c.lignes, c.controles, c.comptes, true, null)
    ?? refusDeLIdentifiant(finDuFichier, compteImport, c.comptes)
  if (refusCompte) return { refus: refusCompte, format }
  const compteEcrit = compteAEcrire(compteImport)
  const lignesDuCompte = partDuCompte(c.lignes, compteImport).map((l) => ({ ...l, montant: Number(l.montant) }))
  const controlesDuCompte = partDuCompte(c.controles, compteImport)

  // OFX-COUV-Q1 (A) et OFXV-Q1 (A), comme BanqueTab.tsx (`ofxAControler`, `ouvertureOfx`, `operationsDuFichier`) : le solde d'ouverture
  // d'un OFX tiré du relevé précédent du compte, sinon demandé ; enchaîné « veille au soir », les opérations du jour de jonction
  // n'entrent pas.
  const ofx: OfxAControler | null = CONTROLE_DE_L_OFX_PAR_L_ENCHAINEMENT_PREVU && ofxQif && ofxQif.format !== 'qif' ? {
    debut: ofxQif.periodeDeLaListe?.debut ?? null, fin: ofxQif.periodeDeLaListe?.fin ?? null, serveur: ofxQif.periodeDeLaListe?.serveur ?? null,
    solde: ofxQif.soldeAnnonce?.nature === 'comptable' ? { date: ofxQif.soldeAnnonce.date, montant: ofxQif.soldeAnnonce.montant } : null,
    operations: interpretation.operations,
  } : null
  const ouverture = ofx ? ouvertureDeLOfx(ofx, controlesDuCompte.map((k) => ({ ...k, solde_final: Number(k.solde_final) })), c.nom) : null
  const { soldesDuControle, ecartees } = interpretation
  const operations = sansLesOperationsDeLaJonction(interpretation.operations, ouverture)
  const toInsert: LigneAInserer[] = operations.map((o) => ({
    dossier_id: c.dossierId, date: o.date, libelle: o.libelle, montant: o.montant, statut: statutPourMouvement(o, c.regles),
    source_fichier: c.nom, libelle_brut: o.brut,
    ...(compteEcrit === null ? {} : { compte_bancaire_id: compteEcrit }),
    ...(o.dateValeur === undefined ? {} : { date_valeur: o.dateValeur }),
  }))
  // Les jumeaux à l'import (`partageDuFichier` de l'écran) : contre les jours que couvre encore chaque relevé contrôlé du compte qui
  // tient ; drapeau baissé, le dédoublonnage exact d'hier.
  const couvertes = JUMEAUX_A_L_IMPORT_PREVUS && COUVERTURE_RELUE_PREVUE
    ? periodesDesRelevesQuiTiennent(controlesDuCompte.map((k) => ({ ...k, solde_initial: Number(k.solde_initial), solde_final: Number(k.solde_final), somme_mouvements: Number(k.somme_mouvements) })), lignesDuCompte) : []
  const partage = JUMEAUX_A_L_IMPORT_PREVUS ? partagerAvecLesJumeaux(toInsert, lignesDuCompte, couvertes, c.jumeauxChanges ?? new Set())
    : { ...partagerParMultiplicite(toInsert, lignesDuCompte), jumeaux: [], retenus: 0 }
  const { nouvelles, dejaPresentes: doublons } = partage
  const aInserer = nouvelles.filter((l) => !estFigee(l.date, c.frontiere))
  // L'ordre de l'écran au clic : rien n'entre (`refusDeLaPart`), puis la question du solde d'ouverture sans réponse ou un solde saisi
  // qui ne boucle pas (`refusDeLOuverture`, OFXV-Q3 (B)) ; rien ne s'écrit alors, ni ligne ni contrôle.
  if (aInserer.length === 0) {
    return { refus: `rien n’entre (${doublons} déjà au relevé, ${partage.retenus} jumeau(x) retenu(s), ${nouvelles.length - aInserer.length} d’un exercice validé)`, format }
  }
  const refusOuverture = ofx ? refusDeLOuverture(ouverture, ofx, c.reponseOuverture ?? null) : null
  if (refusOuverture) return { refus: refusOuverture, format }
  const controleOfx = ofx ? controleDeLOfx(ouverture, ofx, c.reponseOuverture ?? null) : null
  const controleDuCsv = controlerSolde(soldesDuControle, toInsert)
  const convention: ConventionALImport = controleDuCsv === null ? { etat: 'sans_objet' }
    : conventionALImport(controleDuCsv, operations, { controles: controlesDuCompte, fichier: c.nom })
  // La réponse du cabinet à la question de la convention (l'écran la pose sous l'aperçu, REL-BQ1-Q3) : sans elle, l'import l'attend.
  const reponseConvention = c.reponseConvention ?? null
  if (convention.etat === 'a_demander' && reponseConvention === null) return { refus: `la question de la convention (le jour ${convention.jour}) : l’import l’attend`, format }
  // Le nom d'un autre relevé du dossier, et une opération hors de la période du compte (la répétition en base, 25/12/2026 ;
  // BanqueTab.tsx, `refusDuFichierCsv`) : sur le contrôle et les lignes que le clic écrira.
  const controleEcrit = controleOfx ? controleOfx.controle : controleDuCsv
  const refusDuFichier = refusDuNomDUnAutreReleve(c.nom, controleEcrit ? { du: controleEcrit.dateInitiale, au: controleEcrit.dateFinale } : null, c.controles)
    ?? refusDesDatesHorsDuCompte(aInserer.map((l) => l.date), compteImport)
  if (refusDuFichier) return { refus: refusDuFichier, format }
  return {
    refus: null, format, interpretation, aInserer, doublons, figees: nouvelles.length - aInserer.length,
    controle: controleOfx ? controleOfx.controle : controleDuCsv, convention,
    conventionGardee: controleOfx ? controleOfx.convention : conventionAGarder(convention, reponseConvention), compteEcrit, finAPoser: finAPoser(finDuFichier, compteImport),
    phraseEcartees: phraseDesEcartees(ecartees), ouverture, deLaJonction: interpretation.operations.length - operations.length,
    jumeaux: partage.jumeaux, jumeauxRetenus: partage.retenus,
  }
}

// ── L'export des paiements de l'assurance maladie, lu comme la section NOE4 le lit ────────────────────────────────────

export type PaiementsLusDuFichier =
  | { refus: string }
  | { refus: null; lecture: LectureDesPaiements; envoi: ImportAEnvoyer; colonnes: string[] }

/** Le réglage coché : la part obligatoire et la complémentaire, chacune sous ses colonnes (l'organisme partagé). */
export function reglageDeLExport(): ReglageDUnePartALEcran[] {
  return reglageVide().map((p) => (p.part === 'obligatoire'
    ? { ...p, retenue: true, colonnes: { journee: 0, montant: 3, statut: 4, regime: 1, caisse: 2 } }
    : { ...p, retenue: true, colonnes: { journee: 0, montant: 5, statut: 6, regime: 1, caisse: 2 } }))
}

export function lireLesPaiementsCommeLaSection(octets: Uint8Array, parts: readonly ReglageDUnePartALEcran[], jour: string,
  enBase: readonly PaiementEnBase[]): PaiementsLusDuFichier {
  const lu = decoderLeFichier(octets, 'cabinet')
  if ('refus' in lu) return { refus: lu.refus }
  const decoupe = decouperLeFichier(lu.texte, separateurPropose(lu.texte), 'cabinet')
  if (!('enregistrements' in decoupe)) return { refus: decoupe.refus }
  const enTete = decoupe.enregistrements.length > 0 && aLaFormeDUnEnTete(decoupe.enregistrements[0].cellules)
  const tableau = tableauDuFichier(decoupe.enregistrements, enTete)
  const choisi = reglageChoisi(parts, 'cabinet')
  if (choisi.reglage === null) return { refus: choisi.manque }
  const refus = refusDuReglageDesPaiements(choisi.reglage, tableau.colonnes.length)
  if (refus) return { refus }
  const lecture = lireLesPaiements(tableau.lignes, choisi.reglage)
  const envoi = importAEnvoyer(lecture)
  if (envoi === null) return { refus: 'aucun paiement dans le fichier' }
  const refusEnvoi = refusAvantLEnvoi(envoi, jour, enBase)
  if (refusEnvoi) return { refus: refusEnvoi }
  return { refus: null, lecture, envoi, colonnes: tableau.colonnes }
}

// ── Les bordereaux de télétransmission du même mois, lus comme la section BOR4 les lit ─────────────────────────────────
// Le PDF est celui de la démonstration (outils/demonstration/bordereaux.mts, la forme que BOR1 lit), tiré des MÊMES factures
// que l'export des paiements : un lot par journée et par caisse, créé trois jours avant elle, chaque facture TRANSMISE (la
// rejetée et celle en attente comprises : le facturé est ce qui est parti, pas ce qui est payé). Il s'ouvre par la version de
// pdf.js hors navigateur (comme outils/bordereau/), puis BOR1, la liste de l'envoi, les régimes, BOR2 et le refus d'avant
// l'envoi, comme components/FactureAssuranceMaladie.tsx.

/** Les factures de l'export, sous la forme que `lotsDeLExport` attend (toutes transmises, donc toutes au lot). */
export function exportDesLots(factures: readonly FactureDeLExport[]): string {
  const montant = (m: number) => m.toFixed(2).replace('.', ',')
  return ['Journée comptable;Régime;Caisse;Part obligatoire;Part complémentaire;Statut', ...factures.map((f) =>
    `${f.journee.slice(8, 10)}/${f.journee.slice(5, 7)}/${f.journee.slice(0, 4)};${f.regime};${f.caisse};${montant(f.amo.montant)};${f.amc ? montant(f.amc.montant) : ''};Payée`)].join('\n')
}

export async function pdfDesBordereauxDeLExport(factures: readonly FactureDeLExport[]): Promise<Uint8Array> {
  return pdfDesBordereaux(lotsDeLExport(exportDesLots(factures)))
}

export type FactureLueDuFichier =
  | { refus: string }
  | { refus: null; facture: Extract<FactureDesBordereaux, { etat: 'pret' }>; bordereaux: number }

const ouvrirHorsNavigateur: OuvrirLeBordereau = (octets) => pdfjs.getDocument({ data: octets }) as unknown as TacheDeTextePdfJs

export async function lireLesBordereauxCommeLaSection(octets: Uint8Array, nom: string, jour: string): Promise<FactureLueDuFichier> {
  const lecture = await lireLeBordereauDeTeletransmission(new Blob([octets as BlobPart], { type: 'application/pdf' }), ouvrirHorsNavigateur)
  const { dits, bordereaux } = fichiersDeLEnvoi([{ cle: 0, nom, lecture }])
  const refuse = dits.find((f) => f.etat === 'refuse')
  if (refuse) return { refus: `le fichier se refuse (${JSON.stringify(refuse)})` }
  // Aucun régime à choisir n'est coché ici : un organisme « à choisir » laisse la facture non prête, et le refus le dit.
  const parametres = { aujourdHui: jour, regimesChoisis: choixRetenus(organismesAChoisir(bordereaux), new Map()) }
  const facture = factureDesBordereaux(bordereaux, parametres)
  if (facture.etat !== 'pret') return { refus: `BOR2 ne rend pas d’import prêt (${JSON.stringify(facture).slice(0, 300)})` }
  const refus = refusAvantLEnvoiDuFacture(facture, jour)
  if (refus) return { refus }
  return { refus: null, facture, bordereaux: bordereaux.length }
}
