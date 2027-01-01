import { centimesDuFec } from './exportParPeriode'
import { formatMoney } from './format'
import { accorder, accorderLeGroupe } from './pluriel'
import {
  comptesConfondus, encoderWindows1252, horsDeWindows1252, lignesQuiPartent, LONGUEUR_DES_COMPTES_MAX, LONGUEUR_DES_COMPTES_MIN,
  pointDeCode, REFUS_NOMMES_AU_PLUS, remedeDuCaractereHorsDeLEncodage, type CompteDeLExport, type JournalDeLExport,
  type JournauxReunis,
} from './profilsDExport'
import { CODE_DU_JOURNAL_DU_LOGICIEL } from './reglagesDExport'

// LE PROFIL « TEXTE DÉLIMITÉ PARAMÉTRABLE » (EXP5, demande du cabinet du 04/12/2026 ; la recherche :
// docs/conceptions/57-exports-vers-les-logiciels-comptables.md, § 12). Le cabinet rencontre en janvier un cabinet d'expertise
// comptable dont on ne connaît pas le logiciel ; presque tous (Sage, EBP, Coala, Pennylane, Tiime, MyUnisoft, Isacompta…) ont
// un « import paramétrable » d'écritures en texte délimité. Ce profil sort un fichier que l'import de l'autre logiciel se règle
// pour lire, sans attendre un profil dédié.
//
// UN SEUL MOTEUR. Le fichier part du MÊME FEC que les trois autres profils (le texte de `formaterFec`, tel que
// `mettreEnFormePourAcd` le reçoit) : ce module le relit colonne par colonne et ne fait que le réécrire — aucune écriture,
// aucun montant, aucune date, aucune pièce recalculés. Ses règles sont celles d'ACD, reprises de profilsDExport.ts : les
// comptes complétés de zéros à la longueur choisie, jamais tronqués, deux comptes confondus refusés (`comptesConfondus`) ; le
// numéro d'écriture continu sur tout l'exercice ; un code du logiciel qui réunit plusieurs de nos journaux n'écrit qu'un
// libellé, celui du premier ; et celles de l'export par période (exportParPeriode.ts) : une tranche de l'exercice, une écriture
// jamais coupée, l'équilibre au centime en centimes entiers, tout refus de l'exercice retenant la période (EXPPER-Q1 (A)).
//
// TOUT RÉGLAGE EST EXPLICITE. Le séparateur, l'encodage, la fin de ligne, la ligne d'en-tête, le format des dates, le
// séparateur décimal, la forme des montants, les guillemets, la longueur des comptes, les codes des journaux et la liste
// ORDONNÉE des colonnes : nul, un réglage est « à choisir » (ou « à saisir ») et rien ne part. Un préréglage en remplit une
// partie, d'après la documentation publique d'un éditeur ; ce qu'elle ne dit pas reste à choisir. Rien ne se garde en base
// (la table des réglages ne connaît qu'ACD, `logiciels_d_export()`).
//
// Pourquoi pas `champCsvPourTableur` (lib/csvPourTableur.ts) : il ne connaît que le point-virgule, rogne les blancs, remplace les
// sauts de ligne et préfixe d'une apostrophe un texte qui commence comme une formule — il changerait un texte en silence, et le
// logiciel qui importe le fichier garderait l'apostrophe. Ici, le séparateur est un réglage, et un texte ne change jamais : il s'entoure de
// guillemets (doublés à l'intérieur, la règle de la RFC 4180), ou, « jamais » choisi, se refuse s'il porte le séparateur.
//
// Pur, sans `supabase.ts`.

/**
 * Le drapeau de l'écran. LEVÉ le 04/12/2026 : rien en base, rien d'irréversible — un fichier qu'on télécharge ; baissé, le
 * choix du logiciel ne l'offre pas.
 */
export const PROFIL_DELIMITE_OFFERT: boolean = true

export const PROFIL_DELIMITE = { id: 'delimite', libelle: 'Texte délimité paramétrable (l’import paramétrable d’un autre logiciel)' } as const

// ── LES RÉGLAGES ─────────────────────────────────────────────────────────────────────────────────────────────────────

export type SeparateurDelimite = 'point_virgule' | 'virgule' | 'tabulation' | 'barre'
export const SEPARATEURS: readonly { id: SeparateurDelimite; libelle: string; caractere: string }[] = [
  { id: 'point_virgule', libelle: 'Point-virgule ( ; )', caractere: ';' },
  { id: 'virgule', libelle: 'Virgule ( , )', caractere: ',' },
  { id: 'tabulation', libelle: 'Tabulation', caractere: '\t' },
  { id: 'barre', libelle: 'Barre verticale ( | )', caractere: '|' },
]

export type EncodageDelimite = 'utf8' | 'utf8_bom' | 'windows-1252'
export const ENCODAGES_DELIMITE: readonly { id: EncodageDelimite; libelle: string }[] = [
  { id: 'utf8', libelle: 'UTF-8, sans BOM' },
  { id: 'utf8_bom', libelle: 'UTF-8, avec BOM' },
  { id: 'windows-1252', libelle: 'Windows-1252 (ANSI)' },
]

export type FinDeLigneDelimite = 'crlf' | 'lf'
export const FINS_DE_LIGNE: readonly { id: FinDeLigneDelimite; libelle: string }[] = [
  { id: 'crlf', libelle: 'CRLF (Windows)' },
  { id: 'lf', libelle: 'LF (Unix, macOS)' },
]

export type FormatDeDate = 'jj/mm/aaaa' | 'aaaammjj' | 'aaaa-mm-jj' | 'jjmmaa'
export const FORMATS_DE_DATE: readonly { id: FormatDeDate; libelle: string }[] = [
  { id: 'jj/mm/aaaa', libelle: 'JJ/MM/AAAA' },
  { id: 'aaaammjj', libelle: 'AAAAMMJJ' },
  { id: 'aaaa-mm-jj', libelle: 'AAAA-MM-JJ' },
  { id: 'jjmmaa', libelle: 'JJMMAA' },
]

export type SeparateurDecimal = 'virgule' | 'point'
export const SEPARATEURS_DECIMAUX: readonly { id: SeparateurDecimal; libelle: string }[] = [
  { id: 'virgule', libelle: 'Virgule (1234,56)' },
  { id: 'point', libelle: 'Point (1234.56)' },
]

export type FormeDesMontants = 'debit_credit' | 'montant_sens' | 'signe'
export const FORMES_DES_MONTANTS: readonly { id: FormeDesMontants; libelle: string }[] = [
  { id: 'debit_credit', libelle: 'Deux colonnes, Débit et Crédit' },
  { id: 'montant_sens', libelle: 'Une colonne Montant et une colonne Sens (D ou C)' },
  { id: 'signe', libelle: 'Un montant signé (le débit positif, le crédit négatif)' },
]

export type Guillemets = 'toujours' | 'si_necessaire' | 'jamais'
export const GUILLEMETS: readonly { id: Guillemets; libelle: string }[] = [
  { id: 'toujours', libelle: 'Toujours, autour de chaque texte' },
  { id: 'si_necessaire', libelle: 'Si nécessaire (un texte qui porte le séparateur ou un guillemet)' },
  { id: 'jamais', libelle: 'Jamais (un texte qui porte le séparateur se refuse)' },
]

/** Les colonnes que le fichier peut porter : un catalogue FERMÉ, tiré des champs du FEC (article A47 A-1 du LPF). */
export type ColonneDelimitee =
  | 'journal_code' | 'journal_lib' | 'numero_ecriture' | 'numero_ecriture_fec' | 'date' | 'compte' | 'compte_lib'
  | 'compte_aux' | 'compte_aux_lib' | 'piece_ref' | 'piece_date' | 'libelle' | 'debit' | 'credit' | 'montant' | 'sens'
  | 'lettrage' | 'date_lettrage' | 'date_validation' | 'montant_devise' | 'devise'
  | 'date_reglement' | 'mode_reglement' | 'nature_operation' | 'id_client' | 'justificatif' | 'vide'

type Sorte = 'texte' | 'date' | 'montant' | 'nombre'

export interface ColonneDuCatalogue {
  id: ColonneDelimitee
  libelle: string
  /** Le titre proposé dans la ligne d'en-tête : le nom du champ du FEC ; le cabinet le change pour l'import qui l'attend. */
  titre: string
  sorte: Sorte
  /** Le champ du FEC lu, quand la valeur en vient telle quelle (ou mise en forme). */
  champ?: string
  /** Seulement dans un FEC à vingt-deux colonnes (un BNC en trésorerie, `CHAMPS_BNC_EXPORTES`). */
  bnc?: true
}

export const CATALOGUE_DES_COLONNES: readonly ColonneDuCatalogue[] = [
  { id: 'journal_code', libelle: 'Code du journal (celui du logiciel)', titre: 'JournalCode', sorte: 'texte', champ: 'JournalCode' },
  { id: 'journal_lib', libelle: 'Libellé du journal', titre: 'JournalLib', sorte: 'texte', champ: 'JournalLib' },
  { id: 'numero_ecriture', libelle: 'Numéro d’écriture (un entier continu sur l’exercice, comme ACD)', titre: 'EcritureNum', sorte: 'nombre' },
  { id: 'numero_ecriture_fec', libelle: 'Numéro d’écriture du FEC (AC00001…)', titre: 'EcritureNum', sorte: 'texte', champ: 'EcritureNum' },
  { id: 'date', libelle: 'Date de l’écriture', titre: 'EcritureDate', sorte: 'date', champ: 'EcritureDate' },
  { id: 'compte', libelle: 'Numéro de compte', titre: 'CompteNum', sorte: 'texte', champ: 'CompteNum' },
  { id: 'compte_lib', libelle: 'Libellé du compte', titre: 'CompteLib', sorte: 'texte', champ: 'CompteLib' },
  { id: 'compte_aux', libelle: 'Compte auxiliaire', titre: 'CompAuxNum', sorte: 'texte', champ: 'CompAuxNum' },
  { id: 'compte_aux_lib', libelle: 'Libellé du compte auxiliaire', titre: 'CompAuxLib', sorte: 'texte', champ: 'CompAuxLib' },
  { id: 'piece_ref', libelle: 'Référence de la pièce', titre: 'PieceRef', sorte: 'texte', champ: 'PieceRef' },
  { id: 'piece_date', libelle: 'Date de la pièce', titre: 'PieceDate', sorte: 'date', champ: 'PieceDate' },
  { id: 'libelle', libelle: 'Libellé de l’écriture', titre: 'EcritureLib', sorte: 'texte', champ: 'EcritureLib' },
  { id: 'debit', libelle: 'Débit', titre: 'Debit', sorte: 'montant', champ: 'Debit' },
  { id: 'credit', libelle: 'Crédit', titre: 'Credit', sorte: 'montant', champ: 'Credit' },
  { id: 'montant', libelle: 'Montant (sans signe avec le sens, signé sinon)', titre: 'Montant', sorte: 'montant' },
  { id: 'sens', libelle: 'Sens (D ou C)', titre: 'Sens', sorte: 'texte' },
  { id: 'lettrage', libelle: 'Lettrage', titre: 'EcritureLet', sorte: 'texte', champ: 'EcritureLet' },
  { id: 'date_lettrage', libelle: 'Date de lettrage', titre: 'DateLet', sorte: 'date', champ: 'DateLet' },
  { id: 'date_validation', libelle: 'Date de validation', titre: 'ValidDate', sorte: 'date', champ: 'ValidDate' },
  { id: 'montant_devise', libelle: 'Montant en devise', titre: 'Montantdevise', sorte: 'montant', champ: 'Montantdevise' },
  { id: 'devise', libelle: 'Devise', titre: 'Idevise', sorte: 'texte', champ: 'Idevise' },
  { id: 'date_reglement', libelle: 'Date du règlement (BNC)', titre: 'DateRglt', sorte: 'date', champ: 'DateRglt', bnc: true },
  { id: 'mode_reglement', libelle: 'Mode de règlement (BNC)', titre: 'ModeRglt', sorte: 'texte', champ: 'ModeRglt', bnc: true },
  { id: 'nature_operation', libelle: 'Nature de l’opération (BNC)', titre: 'NatOp', sorte: 'texte', champ: 'NatOp', bnc: true },
  { id: 'id_client', libelle: 'Identifiant du client (BNC)', titre: 'IdClient', sorte: 'texte', champ: 'IdClient', bnc: true },
  { id: 'justificatif', libelle: 'Justificatif (le nom du fichier dans l’archive ZIP)', titre: 'Justificatif', sorte: 'texte' },
  { id: 'vide', libelle: 'Colonne vide (que l’import attend sans qu’on ait de quoi la remplir)', titre: '', sorte: 'texte' },
]

const DU_CATALOGUE: ReadonlyMap<ColonneDelimitee, ColonneDuCatalogue> = new Map(CATALOGUE_DES_COLONNES.map((c) => [c.id, c]))

/** Une colonne du fichier : ce qu'elle porte, et son titre dans la ligne d'en-tête. */
export interface ColonneChoisie { id: ColonneDelimitee; titre: string }

/** Une colonne du catalogue, sous son titre proposé (le nom du champ du FEC). */
export function colonne(id: ColonneDelimitee, titre?: string): ColonneChoisie {
  return { id, titre: titre ?? DU_CATALOGUE.get(id)!.titre }
}

export interface ReglagesDelimite {
  separateur: SeparateurDelimite | null
  encodage: EncodageDelimite | null
  finDeLigne: FinDeLigneDelimite | null
  /** Une ligne d'en-tête (les titres des colonnes) en tête du fichier. */
  entete: boolean | null
  formatDeDate: FormatDeDate | null
  separateurDecimal: SeparateurDecimal | null
  montants: FormeDesMontants | null
  guillemets: Guillemets | null
  /** De 6 à 12, les comptes complétés de zéros à droite, comme ACD ; nul : à saisir ; NaN : ce qui ne se lit pas. */
  longueurDesComptes: number | null
  /** Nos codes de journaux → ceux du logiciel ; un code vide ou absent est à saisir — jamais le nôtre par défaut. */
  journaux: Readonly<Record<string, string>>
  colonnes: readonly ColonneChoisie[]
  sansANouveaux: boolean
}

/** Rien de choisi : chaque réglage est à choisir, aucune colonne. */
export const REGLAGES_DELIMITE_A_CHOISIR: ReglagesDelimite = {
  separateur: null, encodage: null, finDeLigne: null, entete: null, formatDeDate: null, separateurDecimal: null, montants: null,
  guillemets: null, longueurDesComptes: null, journaux: {}, colonnes: [], sansANouveaux: false,
}

// ── LES PRÉRÉGLAGES ──────────────────────────────────────────────────────────────────────────────────────────────────

/** Ce qu'un préréglage remplit : la forme du fichier et ses colonnes — jamais la longueur des comptes ni les journaux, qui sont
 *  ceux du dossier chez l'expert-comptable. */
export type FormeDuPrereglage = Omit<ReglagesDelimite, 'longueurDesComptes' | 'journaux' | 'sansANouveaux'>

export interface PrereglageDelimite {
  id: string
  libelle: string
  /** La source publique, citée à l'écran : ce que le préréglage en tire, et ce qu'elle ne dit pas (laissé à choisir). */
  source: string
  forme: FormeDuPrereglage
}

/** La phrase de chaque préréglage : aucun n'a encore été importé chez un éditeur. */
export const A_EPROUVER = 'À éprouver sur un import réel : ce préréglage suit la documentation publique de l’éditeur, aucun fichier n’a encore été importé.'

export const PREREGLAGES_DELIMITE: readonly PrereglageDelimite[] = [
  {
    // MyUnisoft, « Import CSV » de l'API des partenaires (le même modèle que l'écran « Tenue > Imports ») : la page
    // https://github.com/MyUnisoft/api-partenaires/blob/main/docs/accounting/folder/import/csv.md renvoie au modèle
    // `Modele_import_csv.csv` du même dossier, consulté le 04/12/2026. Ce que le modèle dit : le point-virgule ; « l'ordre des
    // colonnes n'a pas d'importance, il faut simplement que les titres des colonnes correspondent exactement » à JournalCode,
    // EcritureDate, CompteNum, EcritureLib, Piece 1, Piece 2, Debit, Credit, Auxiliaire, DateEcheance, LibelleCompte,
    // CodeLettrage ; les dates « JJ/MM/AAAA », « AAAA/MM/JJ » ou « AAAAMMJJ » (ses exemples en AAAAMMJJ) ; Debit et Credit, ou
    // Montant et Sens (D/C) ; le CodeLettrage sur trois caractères. Le modèle est lui-même en UTF-8 avec BOM, à fins de ligne LF :
    // repris, sans que la page dise que l'import l'exige. Ce qu'il ne dit pas, laissé à choisir : le séparateur décimal (ses
    // montants sont entiers) et les guillemets. Piece 2 et DateEcheance partent vides : nous n'avons ni second numéro ni échéance.
    id: 'myunisoft',
    libelle: 'MyUnisoft — import CSV (modèle des partenaires)',
    source: 'Le modèle « Modele_import_csv.csv » de la documentation des partenaires de MyUnisoft (github.com/MyUnisoft/api-partenaires, '
      + 'docs/accounting/folder/import). Le séparateur décimal et les guillemets n’y sont pas dits : à choisir.',
    forme: {
      separateur: 'point_virgule', encodage: 'utf8_bom', finDeLigne: 'lf', entete: true, formatDeDate: 'aaaammjj',
      separateurDecimal: null, montants: 'debit_credit', guillemets: null,
      colonnes: [
        colonne('journal_code', 'JournalCode'), colonne('date', 'EcritureDate'), colonne('compte', 'CompteNum'),
        colonne('libelle', 'EcritureLib'), colonne('piece_ref', 'Piece 1'), colonne('vide', 'Piece 2'), colonne('debit', 'Debit'),
        colonne('credit', 'Credit'), colonne('compte_aux', 'Auxiliaire'), colonne('vide', 'DateEcheance'),
        colonne('compte_lib', 'LibelleCompte'), colonne('lettrage', 'CodeLettrage'),
      ],
    },
  },
  {
    // Tiime Expert, « Import CSV avec pièces jointes » (documentation du support, PDF incorporé à
    // https://tiime-expert.helpscoutdocs.com/article/484-importer-ecritures-avec-pieces-jointes, consulté le 04/12/2026) : « au
    // format .TXT avec une séparation par tabulation », « encodé en ISO-8859-15 ou en UTF-8 » ; onze colonnes dans cet ordre —
    // Code Journal, Nom journal, Date d'écriture (jj/mm/aaaa), Numéro de compte, Libellé de compte, N° de pièce, Libellé
    // écriture, Montant débit, Montant crédit (« séparateur de décimale . ou , »), Lettrage de l'écriture, NumDoc (le nom du
    // justificatif, extension comprise, le fichier et les pièces dans une archive ZIP). Ce qu'il ne dit pas, laissé à choisir :
    // la fin de ligne, la ligne d'en-tête (« leur contenu n'est pas pris en compte »), les guillemets. Les titres sont ceux du
    // document. L'UTF-8 sans BOM : un des deux encodages qu'il accepte, le BOM n'y est pas dit.
    id: 'tiime',
    libelle: 'Tiime Expert — import CSV avec pièces jointes',
    source: 'La documentation « Import CSV avec pièces jointes » du support de Tiime Expert (tiime-expert.helpscoutdocs.com, article 484). '
      + 'La fin de ligne, la ligne d’en-tête et les guillemets n’y sont pas dits : à choisir.',
    forme: {
      separateur: 'tabulation', encodage: 'utf8', finDeLigne: null, entete: null, formatDeDate: 'jj/mm/aaaa',
      separateurDecimal: 'virgule', montants: 'debit_credit', guillemets: null,
      colonnes: [
        colonne('journal_code', 'Code Journal'), colonne('journal_lib', 'Nom journal'), colonne('date', 'Date d’écriture'),
        colonne('compte', 'Numéro de compte'), colonne('compte_lib', 'Libellé de compte'), colonne('piece_ref', 'N° de pièce'),
        colonne('libelle', 'Libellé écriture'), colonne('debit', 'Montant débit'), colonne('credit', 'Montant crédit'),
        colonne('lettrage', 'Lettrage de l’écriture'), colonne('justificatif', 'NumDoc'),
      ],
    },
  },
]

// ── LES REFUS DES RÉGLAGES, DITS AVANT LE CLIC ─────────────────────────────────────────────────────────────────────

const MOTS_DES_REGLAGES: readonly [keyof FormeDuPrereglage, string][] = [
  ['separateur', 'Le séparateur des colonnes'], ['encodage', 'L’encodage'], ['finDeLigne', 'La fin de ligne'],
  ['entete', 'La ligne d’en-tête (oui ou non)'], ['formatDeDate', 'Le format des dates'],
  ['separateurDecimal', 'Le séparateur décimal'], ['montants', 'La forme des montants'], ['guillemets', 'Les guillemets'],
]

const MONTANTS_DE_LA_FORME: Record<FormeDesMontants, { exigees: ColonneDelimitee[]; exclues: ColonneDelimitee[] }> = {
  debit_credit: { exigees: ['debit', 'credit'], exclues: ['montant', 'sens'] },
  montant_sens: { exigees: ['montant', 'sens'], exclues: ['debit', 'credit'] },
  signe: { exigees: ['montant'], exclues: ['sens', 'debit', 'credit'] },
}

const titreDe = (id: ColonneDelimitee) => DU_CATALOGUE.get(id)!.libelle

/**
 * Ce qui manque ou se contredit dans les réglages, sans lire le fichier : chaque réglage à choisir, la longueur des comptes,
 * les colonnes — au moins la date, le compte et un montant complet selon la forme choisie ; une colonne de montant d'une autre
 * forme (« Débit » avec un montant signé) ; une colonne en double (la colonne vide exceptée) ; un titre d'en-tête vide ; la
 * virgule à la fois séparateur et décimale. Vide : les réglages se tiennent.
 */
export function refusDesReglages(r: ReglagesDelimite): string[] {
  const refus: string[] = []
  for (const [cle, mots] of MOTS_DES_REGLAGES) if (r[cle] === null) refus.push(`${mots} : à choisir.`)
  if (r.longueurDesComptes === null) refus.push('La longueur des comptes dans le logiciel : à saisir.')
  else if (!Number.isInteger(r.longueurDesComptes) || r.longueurDesComptes < LONGUEUR_DES_COMPTES_MIN || r.longueurDesComptes > LONGUEUR_DES_COMPTES_MAX) {
    refus.push(`La longueur des comptes va de ${LONGUEUR_DES_COMPTES_MIN} à ${LONGUEUR_DES_COMPTES_MAX} caractères.`)
  }
  if (r.separateur === 'virgule' && r.separateurDecimal === 'virgule') {
    refus.push('La virgule ne peut pas séparer à la fois les colonnes et les décimales : choisissez un autre séparateur, ou le point décimal.')
  }
  if (r.colonnes.length === 0) { refus.push('Aucune colonne n’est choisie : à choisir, dans l’ordre que l’import attend.'); return refus }
  const ids = r.colonnes.map((c) => c.id)
  const vues = new Set<ColonneDelimitee>()
  for (const id of ids) {
    if (id !== 'vide' && vues.has(id)) refus.push(`La colonne « ${titreDe(id)} » est choisie deux fois.`)
    vues.add(id)
  }
  if (!vues.has('date')) refus.push('La colonne « Date de l’écriture » manque : un import ne sait pas où ranger une écriture sans sa date.')
  if (!vues.has('compte')) refus.push('La colonne « Numéro de compte » manque.')
  if (r.montants !== null) {
    const { exigees, exclues } = MONTANTS_DE_LA_FORME[r.montants]
    const forme = FORMES_DES_MONTANTS.find((f) => f.id === r.montants)!.libelle
    for (const id of exigees) if (!vues.has(id)) refus.push(`La colonne « ${titreDe(id)} » manque à la forme choisie des montants (${forme}).`)
    for (const id of exclues) if (vues.has(id)) refus.push(`La colonne « ${titreDe(id)} » contredit la forme choisie des montants (${forme}) : retirez-la.`)
  } else if (!['debit', 'credit', 'montant'].some((id) => vues.has(id as ColonneDelimitee))) {
    refus.push('Aucune colonne de montant n’est choisie.')
  }
  if (r.entete === true) {
    r.colonnes.forEach((c, i) => { if (c.titre.trim() === '' && c.id !== 'vide') refus.push(`La colonne ${i + 1} (« ${titreDe(c.id)} ») n’a pas de titre dans la ligne d’en-tête.`) })
  }
  return refus
}

// ── LA MISE EN FORME ─────────────────────────────────────────────────────────────────────────────────────────────────

/** Une ligne de l'aperçu : les valeurs telles qu'elles s'écrivent, avant les guillemets. */
export interface ApercuDelimite { titres: string[] | null; lignes: string[][]; brut: string[] }

export type ExportDelimite =
  | {
    ok: true
    texte: string
    /** Le fichier tel qu'il part, BOM compris s'il est choisi. */
    octets: Uint8Array
    ecritures: number
    lignes: number
    /** Les EcritureNum du FEC qui partent, avec leur numéro continu : les justificatifs de l'export (`justificatifsDeLExport`). */
    numeros: ReadonlyMap<string, number>
    /** Les totaux, en centimes : égaux. */
    debit: number
    credit: number
    comptes: CompteDeLExport[]
    journaux: JournalDeLExport[]
    reunis: JournauxReunis[]
    /** Les cinq premières lignes d'écritures (après l'en-tête). */
    apercu: ApercuDelimite
    /** Les colonnes du FEC ont-elles les quatre champs du BNC ? */
    vingtDeux: boolean
  }
  | { ok: false; refus: string[] }

/** Le nombre de lignes d'écritures que l'aperçu montre. */
export const LIGNES_DE_L_APERCU = 5

function plafonner(refus: readonly string[]): string[] {
  if (refus.length <= REFUS_NOMMES_AU_PLUS) return [...refus]
  return [...refus.slice(0, REFUS_NOMMES_AU_PLUS), `… et ${accorderLeGroupe(refus.length - REFUS_NOMMES_AU_PLUS, 'autre[s]')} du même genre.`]
}

/** AAAAMMJJ du FEC → le format choisi ; vide reste vide ; null si ce n'est pas une date du FEC. */
export function dateDansLeFormat(dateDuFec: string, format: FormatDeDate): string | null {
  if (dateDuFec === '') return ''
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(dateDuFec)
  if (!m) return null
  const [, a, mo, j] = m
  switch (format) {
    case 'jj/mm/aaaa': return `${j}/${mo}/${a}`
    case 'aaaammjj': return `${a}${mo}${j}`
    case 'aaaa-mm-jj': return `${a}-${mo}-${j}`
    case 'jjmmaa': return `${j}${mo}${a.slice(2)}`
  }
}

/** Des centimes → « 1234,56 » ou « 1234.56 », deux décimales, sans séparateur de milliers, le signe moins devant. */
export function montantDansLeFormat(centimes: number, decimal: SeparateurDecimal): string {
  const absolu = Math.abs(centimes)
  return `${centimes < 0 ? '-' : ''}${Math.trunc(absolu / 100)}${decimal === 'virgule' ? ',' : '.'}${String(absolu % 100).padStart(2, '0')}`
}

/** Un texte entouré de guillemets selon la règle choisie, ceux de l'intérieur doublés (RFC 4180). */
function entourer(valeur: string, separateur: string, guillemets: Guillemets): string {
  const quoter = guillemets === 'toujours' || (guillemets === 'si_necessaire' && /["\r\n]/.test(valeur)) || (guillemets === 'si_necessaire' && valeur.includes(separateur))
  return quoter ? `"${valeur.replaceAll('"', '""')}"` : valeur
}

interface LigneLue {
  champs: Record<string, string>
  ecritureFec: string
  journal: string
  continu: number
  debit: number
  credit: number
}

/**
 * Le FEC (le texte de `formaterFec`, celui que `mettreEnFormePourAcd` reçoit) mis en texte délimité selon `reglages`, pour
 * `periode` (null : l'exercice entier). `noms` : le nom de chaque justificatif dans l'archive, par référence de pièce
 * (`fabriquerLArchiveNommee`) — null tant que l'archive n'est pas composée, la colonne « Justificatif » reste alors vide.
 * Refuse avant tout fichier, chaque refus nommé ; aucun texte ne se change ni ne se coupe.
 */
export function mettreEnFormeDelimite(
  fec: string, reglages: ReglagesDelimite, periode: { du: string; au: string } | null, noms: ReadonlyMap<string, string> | null,
): ExportDelimite {
  const refusDesChoix = refusDesReglages(reglages)
  const lignesDuFec = fec.split('\r\n')
  const entete = (lignesDuFec[0] ?? '').split('\t')
  const indice = (nom: string) => entete.indexOf(nom)
  if (['JournalCode', 'JournalLib', 'EcritureNum', 'EcritureDate', 'CompteNum', 'Debit', 'Credit'].some((c) => indice(c) < 0)) {
    return { ok: false, refus: ['Le FEC relu n’a pas les colonnes attendues : rien ne part.'] }
  }
  const vingtDeux = indice('NatOp') >= 0
  for (const c of reglages.colonnes) {
    const du = DU_CATALOGUE.get(c.id)
    if (!du) { refusDesChoix.push('Une colonne n’est pas du catalogue : rien ne part.'); continue }
    if (du.bnc && !vingtDeux) {
      refusDesChoix.push(`La colonne « ${du.libelle} » n’existe que dans le FEC à vingt-deux colonnes d’un BNC en trésorerie : ce FEC n’en a que dix-huit.`)
    }
  }

  // Les lignes qui partent, numérotées d'un entier continu sur l'exercice (la règle d'ACD, lib/profilsDExport.ts). LA NUMÉROTATION
  // COMPTE TOUJOURS LES À-NOUVEAUX (EXPPER-Q4 (A)) : le numéro se donne AVANT d'écarter la ligne, comme ACD — sans eux, la suite
  // repartait de 1 (BQ00001 → 1 au lieu de 2), et février exporté sans eux commençait au numéro de la dernière écriture de janvier
  // exporté avec eux (filet-exports-profils#1). Rien n'en change quand les à-nouveaux partent : les deux suites sont la même.
  const partent = lignesQuiPartent(reglages.sansANouveaux)
  const lues: LigneLue[] = []
  const numeros = new Map<string, number>()
  const illisibles: string[] = []
  for (const brute of lignesDuFec.slice(1)) {
    if (brute === '') continue
    const valeurs = brute.split('\t')
    if (valeurs.length !== entete.length) return { ok: false, refus: ['Une ligne du FEC relu n’a pas le nombre de colonnes de son en-tête : rien ne part.'] }
    const champs: Record<string, string> = Object.fromEntries(entete.map((nom, i) => [nom, valeurs[i]]))
    const ecritureFec = champs.EcritureNum
    if (!numeros.has(ecritureFec)) numeros.set(ecritureFec, numeros.size + 1)
    if (!partent(champs.JournalCode)) continue
    const debit = centimesDuFec(champs.Debit)
    const credit = centimesDuFec(champs.Credit)
    if (debit === null || credit === null) { illisibles.push(`Écriture ${ecritureFec} : un montant ne se lit pas.`); continue }
    lues.push({ champs, ecritureFec, journal: champs.JournalCode, continu: numeros.get(ecritureFec)!, debit, credit })
  }
  if (refusDesChoix.length > 0) return { ok: false, refus: refusDesChoix }
  if (illisibles.length > 0) return { ok: false, refus: plafonner(illisibles) }

  // Les réglages se tiennent : aucun n'est nul.
  const sep = SEPARATEURS.find((s) => s.id === reglages.separateur)!.caractere
  const format = reglages.formatDeDate!
  const decimal = reglages.separateurDecimal!
  const forme = reglages.montants!
  const guillemets = reglages.guillemets!
  const longueur = reglages.longueurDesComptes!
  const enWindows1252 = reglages.encodage === 'windows-1252'

  // Les journaux : un code saisi pour chacun de ceux qui partent, jamais le nôtre par défaut (EXP-Q4 (A)).
  const journaux = new Map<string, JournalDeLExport>()
  const libelleDuCode = new Map<string, string>()
  const libellesDuFec = new Map<string, string>()
  const refusDesJournaux: string[] = []
  const journauxRefuses = new Set<string>()
  for (const l of lues) {
    if (journaux.has(l.journal) || journauxRefuses.has(l.journal)) continue
    journauxRefuses.add(l.journal)
    const eux = (reglages.journaux[l.journal] ?? '').trim()
    if (eux === '') { refusDesJournaux.push(`Le code du journal ${l.journal} (${l.champs.JournalLib}) dans le logiciel : à saisir.`); continue }
    if (!CODE_DU_JOURNAL_DU_LOGICIEL.test(eux)) {
      refusDesJournaux.push(`Le code du journal ${l.journal} (${l.champs.JournalLib}) dans le logiciel tient en 1 à 20 lettres ou chiffres, sans espace (« ${eux} »).`)
      continue
    }
    if (!libelleDuCode.has(eux)) libelleDuCode.set(eux, l.champs.JournalLib)
    journaux.set(l.journal, { nous: l.journal, eux, libelle: libelleDuCode.get(eux)! })
    libellesDuFec.set(l.journal, l.champs.JournalLib)
  }
  if (refusDesJournaux.length > 0) return { ok: false, refus: refusDesJournaux }

  // Les comptes : complétés à la longueur, jamais tronqués, jamais confondus.
  const comptes = new Map<string, string>()
  const tropLongs = new Map<string, string>()
  for (const l of lues) {
    const compte = l.champs.CompteNum
    if (comptes.has(compte)) continue
    if (compte.length > longueur) {
      if (!tropLongs.has(compte)) {
        tropLongs.set(compte, `Écriture ${l.ecritureFec} : le compte ${compte} a ${compte.length} caractères, plus que la longueur choisie (${longueur}) — il ne se tronque pas.`)
      }
      continue
    }
    comptes.set(compte, compte.padEnd(longueur, '0'))
  }

  // Chaque ligne en valeurs, puis en texte ; chaque refus d'un texte nommé par l'écriture et la colonne.
  const refusDesValeurs: string[] = []
  const valeursDe = (l: LigneLue): string[] => reglages.colonnes.map((c) => {
    const du = DU_CATALOGUE.get(c.id)!
    const net = l.debit - l.credit
    switch (c.id) {
      case 'journal_code': return journaux.get(l.journal)!.eux
      case 'journal_lib': return journaux.get(l.journal)!.libelle
      case 'numero_ecriture': return String(l.continu)
      case 'compte': return comptes.get(l.champs.CompteNum) ?? l.champs.CompteNum
      case 'debit': return montantDansLeFormat(l.debit, decimal)
      case 'credit': return montantDansLeFormat(l.credit, decimal)
      case 'montant': return montantDansLeFormat(forme === 'signe' ? net : Math.abs(net), decimal)
      case 'sens': return net >= 0 ? 'D' : 'C'
      case 'justificatif': return noms?.get(l.champs.PieceRef ?? '') ?? ''
      case 'vide': return ''
      default: {
        const brut = l.champs[du.champ!] ?? ''
        if (du.sorte === 'date') {
          const d = dateDansLeFormat(brut, format)
          if (d === null) refusDesValeurs.push(`Écriture ${l.ecritureFec}, colonne « ${du.libelle} » : la date « ${brut} » ne se lit pas.`)
          return d ?? ''
        }
        if (du.sorte === 'montant') {
          if (brut === '') return ''
          const centimes = centimesDuFec(brut)
          if (centimes === null) refusDesValeurs.push(`Écriture ${l.ecritureFec}, colonne « ${du.libelle} » : le montant « ${brut} » ne se lit pas.`)
          return centimes === null ? '' : montantDansLeFormat(centimes, decimal)
        }
        return brut
      }
    }
  })

  const jugerUnTexte = (valeur: string, ou: string) => {
    const c = enWindows1252 ? horsDeWindows1252(valeur) : null
    if (c) {
      refusDesValeurs.push(`${ou} : le caractère « ${c} » (${pointDeCode(c)}) n’existe pas en Windows-1252 — ${remedeDuCaractereHorsDeLEncodage('windows-1252')}`)
    }
    if (guillemets === 'jamais' && (valeur.includes(sep) || /[\r\n]/.test(valeur))) {
      refusDesValeurs.push(`${ou} : le texte « ${valeur} » porte le séparateur des colonnes, et les guillemets sont réglés sur « jamais » `
        + '— choisissez « si nécessaire », ou un autre séparateur.')
    }
  }
  const ecrire = (valeurs: readonly string[], sortes: readonly Sorte[]) =>
    valeurs.map((v, i) => sortes[i] === 'texte' ? entourer(v, sep, guillemets) : v).join(sep)

  const sortes = reglages.colonnes.map((c) => DU_CATALOGUE.get(c.id)!.sorte)
  const titres = reglages.entete ? reglages.colonnes.map((c) => c.titre) : null
  if (titres) titres.forEach((t, i) => jugerUnTexte(t, `La ligne d’en-tête, colonne ${i + 1}`))
  const enValeurs = lues.map((l) => {
    const v = valeursDe(l)
    v.forEach((x, i) => { if (sortes[i] === 'texte') jugerUnTexte(x, `Écriture ${l.ecritureFec}, colonne « ${reglages.colonnes[i].titre || titreDe(reglages.colonnes[i].id)} »`) })
    return { l, v }
  })

  // Les refus de l'exercice retiennent aussi une période (EXPPER-Q1 (A)).
  const tousLesRefus = [...plafonner([...tropLongs.values()]), ...plafonner(comptesConfondus(comptes)), ...plafonner([...new Set(refusDesValeurs)])]
  if (tousLesRefus.length > 0) return { ok: false, refus: tousLesRefus }
  if (enValeurs.length === 0) return { ok: false, refus: ['Aucune écriture à exporter.'] }

  // La période : une tranche, une écriture jamais coupée, l'équilibre au centime.
  let gardees = enValeurs
  if (periode !== null) {
    const du = periode.du.replaceAll('-', '')
    const au = periode.au.replaceAll('-', '')
    const dedans = new Map<string, boolean>()
    const coupees: string[] = []
    for (const { l } of enValeurs) {
      const dans = l.champs.EcritureDate >= du && l.champs.EcritureDate <= au
      const avant = dedans.get(l.ecritureFec)
      if (avant === undefined) dedans.set(l.ecritureFec, dans)
      else if (avant !== dans && !coupees.includes(l.ecritureFec)) coupees.push(l.ecritureFec)
    }
    if (coupees.length > 0) {
      return {
        ok: false,
        refus: coupees.map((n) => `L’écriture ${n} a des lignes de part et d’autre de la période : une écriture ne se coupe pas — `
          + 'choisissez des bornes qui la gardent entière.'),
      }
    }
    gardees = enValeurs.filter(({ l }) => dedans.get(l.ecritureFec))
    if (gardees.length === 0) return { ok: false, refus: ['Aucune écriture dans cette période : rien à exporter.'] }
  }
  const debit = gardees.reduce((s, { l }) => s + l.debit, 0)
  const credit = gardees.reduce((s, { l }) => s + l.credit, 0)
  if (debit !== credit) {
    return { ok: false, refus: [`Le fichier ne s’équilibre pas : ${formatMoney(debit / 100)} au débit, ${formatMoney(credit / 100)} au crédit — rien ne part.`] }
  }

  const fin = reglages.finDeLigne === 'crlf' ? '\r\n' : '\n'
  const lignesDuTexte = [...(titres ? [ecrire(titres, titres.map(() => 'texte'))] : []), ...gardees.map(({ v }) => ecrire(v, sortes))]
  const texte = lignesDuTexte.join(fin) + fin
  const octets = enWindows1252 ? encoderWindows1252(texte)
    : reglages.encodage === 'utf8_bom' ? Uint8Array.from([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(texte)])
      : new TextEncoder().encode(texte)

  const numerosGardes = new Map<string, number>()
  const nosComptes = new Set<string>()
  const nosJournaux = new Set<string>()
  for (const { l } of gardees) {
    numerosGardes.set(l.ecritureFec, l.continu)
    nosComptes.add(l.champs.CompteNum)
    nosJournaux.add(l.journal)
  }
  const journauxGardes = [...journaux.values()].filter((j) => nosJournaux.has(j.nous))
  return {
    ok: true, texte, octets, ecritures: numerosGardes.size, lignes: gardees.length, numeros: numerosGardes, debit, credit,
    comptes: [...comptes].filter(([nous]) => nosComptes.has(nous)).map(([nous, eux]) => ({ nous, eux }))
      .sort((a, b) => a.nous.localeCompare(b.nous)),
    journaux: journauxGardes,
    reunis: journauxReunis(journauxGardes, libellesDuFec),
    apercu: {
      titres,
      lignes: gardees.slice(0, LIGNES_DE_L_APERCU).map(({ v }) => v),
      brut: lignesDuTexte.slice(titres ? 1 : 0, (titres ? 1 : 0) + LIGNES_DE_L_APERCU),
    },
    vingtDeux,
  }
}

/** Les codes du logiciel qui portent plusieurs de nos journaux (la règle d'ACD, EXPACD-Q1 (A)). */
function journauxReunis(journaux: readonly JournalDeLExport[], libellesDuFec: ReadonlyMap<string, string>): JournauxReunis[] {
  const parCode = new Map<string, JournalDeLExport[]>()
  for (const j of journaux) {
    const groupe = parCode.get(j.eux)
    if (groupe) groupe.push(j)
    else parCode.set(j.eux, [j])
  }
  return [...parCode].filter(([, g]) => g.length > 1).map(([eux, g]) => ({
    eux, libelle: g[0].libelle, journaux: g.map((j) => ({ nous: j.nous, libelleDuFec: libellesDuFec.get(j.nous) ?? '' })),
  }))
}

// ── LES NOMS ET LES MOTS ─────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Le nom du fichier : celui du FEC (période comprise, `nomDuFichierDeLaPeriode`), « ECRITURES » à la place de « FEC » — ce
 * n'est pas un FEC —, en `.txt` pour une tabulation, `.csv` sinon.
 */
export function nomDuFichierDelimite(nomDuFecOuDeLaPeriode: string, separateur: SeparateurDelimite | null): string {
  const extension = separateur === 'tabulation' ? 'txt' : 'csv'
  return nomDuFecOuDeLaPeriode.replace(/FEC(\d{8}(?:_\d{8}-\d{8})?)\.txt$/, `ECRITURES$1.${extension}`)
}

/** Le nom de l'archive : celui du fichier, en `.zip`. */
export function nomDeLArchiveDelimitee(nomDuFichier: string): string {
  return nomDuFichier.replace(/\.(txt|csv)$/, '.zip')
}

/** Le nom d'un justificatif dans l'archive et dans la colonne « Justificatif » : la référence neutre et l'extension. */
export function nomDuJustificatifDelimite(reference: string, extension: string): string | null {
  return /^\d{8}-[0-9a-f]{8}$/.test(reference) && /^[a-z0-9]{3,4}$/.test(extension) ? `${reference}.${extension}` : null
}

/** Le type du fichier remis au navigateur. */
export function typeDuFichierDelimite(encodage: EncodageDelimite): string {
  return `text/plain;charset=${encodage === 'windows-1252' ? 'windows-1252' : 'utf-8'}`
}

/** Le résumé, dit avant le clic. */
export function phraseDuResume(e: Extract<ExportDelimite, { ok: true }>, colonnes: number): string {
  return `${accorder(e.ecritures, 'écriture')}, ${accorder(e.lignes, 'ligne')}, ${accorder(colonnes, 'colonne')} ; `
    + `${formatMoney(e.debit / 100)} au débit et autant au crédit.`
}
