import { formatDate, formatMoney } from './format'
import { baremeDeLAnnee, millesimeDuBaremeDesNotes, type TypeVehicule } from './baremeKilometrique'
import { lireLaSaisie, MONTANT_POSITIF } from './saisieDecimale'
import {
  centimesDesKilometres, depassementDeLaPremiereTranche, millesimeDeLaNote, MOYENS_DE_REMBOURSEMENT, NATURES_DE_FRAIS,
  REFUS_DES_NOTES, TYPES_DE_VEHICULE, type EtatDeNote, type EtatDuJustificatif, type JustificatifAuNomDe, type MoyenDeRemboursement,
  type NatureDeFrais, type SaisieDeNote,
} from './notesDeFrais'

// LES NOTES DE FRAIS, À L'ÉCRAN : LA RÈGLE ET LES MOTS (espace client, ligne 51.5, étape B8 ; la base : B7, `notes_de_frais`,
// préparée ; ses refus : lib/notesDeFrais.ts). Pur : aucun accès à la base (les lectures sont dans lib/notesDeFraisLecture.ts)
// — il se teste sans client Supabase.
//
// Côté client, « Mes notes de frais » : les notes que la base lui ouvre (les siennes par la case « Notes de frais » ; avec
// « Achats », aussi celles des autres accès dès qu'elles sont soumises), le formulaire d'un brouillon, le justificatif choisi
// parmi les pièces que la base permet de citer, et les gestes que son profil porte. Côté cabinet, la section de l'onglet
// Justificatifs : les notes soumises et la suite, à approuver, refuser sous un motif que l'auteur LIT, déclarer remboursées.
// Jamais une catégorie, un compte ni une écriture : la note d'un salarié au 421 vient après (B7-Q4).

/** « Mes notes de frais » existe-t-il ? Avec la migration, et la case « Notes de frais » OU « Achats » de la société affichée
 *  (relues ensuite à la base). B8-Q1, tranchée par le cabinet le 12/11/2026 : le dirigeant qui n'a que « Achats » approuve,
 *  refuse et rembourse les notes de ses salariés (MEG2-Q6 ; la base de B7 le lui permet déjà) ; la SAISIE d'une note reste à
 *  « Notes de frais » (`saisieOuverte`). */
export function mesNotesDeFraisOuvertes(migrationEnBase: boolean, droits: { frais: boolean; achats: boolean }): boolean {
  return migrationEnBase && (droits.frais || droits.achats)
}

/** La saisie d'une note (« Nouvelle note », un brouillon à soi) : la case « Notes de frais » seule l'ouvre (B8-Q1). */
export function saisieOuverte(droits: { frais: boolean }): boolean {
  return droits.frais
}

/** Dit au dirigeant qui n'a que « Achats » : il décide des notes soumises, il n'en saisit pas. */
export const SANS_LA_SAISIE = 'Ton accès « Achats » te fait approuver, refuser et rembourser les notes soumises à ton activité ; '
  + 'pour saisir une note à toi, demande la case « Notes de frais » à ton cabinet.'

/** La liste vide du dirigeant « Achats » seul : la base ne lui rend que les notes SOUMISES par les autres. */
export const AUCUNE_NOTE_A_DECIDER = 'Aucune note de frais ne t’a encore été soumise.'

export const PRESENTATION_DE_MES_NOTES_DE_FRAIS = 'Les dépenses que tu as avancées pour ton activité : saisis-les avec leur '
  + 'justificatif, puis soumets-les. Une note soumise ne se modifie plus ; elle est approuvée, puis son remboursement se déclare. '
  + 'Ta comptabilité, c’est ton cabinet qui la tient.'

export const SANS_LA_CASE_FRAIS = 'Ton accès à cette société n’ouvre pas ses notes de frais : demande-le à ton cabinet.'

export const LIBELLES_DES_NATURES: Readonly<Record<NatureDeFrais, string>> = {
  repas: 'Repas', hebergement: 'Hébergement', transport: 'Transport', carburant: 'Carburant',
  peage_stationnement: 'Péage et stationnement', fournitures: 'Fournitures', kilometres: 'Kilomètres', autre: 'Autre',
}

export const MOTS_DE_L_ETAT: Readonly<Record<EtatDeNote, string>> = {
  brouillon: 'Brouillon', soumise: 'Soumise', approuvee: 'Approuvée', refusee: 'Refusée', remboursee: 'Remboursée',
  retiree: 'Retirée',
}

export const LIBELLES_DU_REMBOURSEMENT: Readonly<Record<MoyenDeRemboursement, string>> = {
  virement: 'virement', cheque: 'chèque', especes: 'espèces', paie: 'avec la paie', autre: 'autre',
}

export const LIBELLES_DES_VEHICULES: Readonly<Record<TypeVehicule, string>> = {
  voiture: 'voiture', moto: 'moto', cyclomoteur: 'cyclomoteur',
}

/** Une ligne de `notes_de_frais`, telle que les écrans la lisent. */
export interface NoteDeFrais {
  id: string
  dossier_id: string
  auteur: string
  beneficiaire_salarie: string | null
  date_depense: string
  nature: NatureDeFrais
  motif: string
  montant_ttc: number
  montant_tva: number
  distance_km: number | null
  vehicule_type: TypeVehicule | null
  puissance_fiscale: number | null
  electrique: boolean | null
  piece_id: string | null
  etat: EtatDeNote
  version: number
  cree_le: string
  soumise_le: string | null
  approuvee_le: string | null
  refusee_le: string | null
  motif_refus: string | null
  remboursee_le: string | null
  date_remboursement: string | null
  moyen_remboursement: MoyenDeRemboursement | null
  /** Au nom de qui est le justificatif (MANQ2-Q2 (A), la préparée n° 41) : lue sous `JUSTIFICATIF_AU_NOM_DE_PREVU` seulement ;
   *  absente le drapeau baissé (la colonne n'existe pas), nulle quand la note n'en dit rien. */
  justificatif_au_nom_de?: JustificatifAuNomDe | null
  /** Le millésime du barème appliqué à une note de kilomètres (KM2027-Q1, la préparée n° 60) : lu sous
   *  `BAREME_DU_DERNIER_MILLESIME_PREVU` seulement ; absent le drapeau baissé (la colonne n'existe pas), nul pour une autre note
   *  et pour une note d'avant la migration — le barème de son année. */
  millesime_du_bareme?: number | null
}

/** Une pièce que l'auteur a déposée dans le dossier : ce que la liste des justificatifs en dit. */
export interface PieceDeLAuteur {
  id: string
  dossier_id: string
  nom_fichier: string
  statut: string
  uploaded_by: string | null
  date_piece: string | null
  montant_ttc: number | null
  created_at: string
}

/** Les notes à montrer — un brouillon retiré ne se montre plus —, les plus récentes d'abord (date de la dépense, puis
 *  création, puis identifiant : un ordre total). */
export function notesAMontrer(notes: readonly NoteDeFrais[]): NoteDeFrais[] {
  return notes.filter((n) => n.etat !== 'retiree').sort((a, b) =>
    b.date_depense.localeCompare(a.date_depense) || b.cree_le.localeCompare(a.cree_le) || a.id.localeCompare(b.id))
}

const citeeParUneAutre = (pieceId: string, notes: readonly NoteDeFrais[], noteId: string | null) =>
  notes.some((n) => n.piece_id === pieceId && n.id !== noteId)

/**
 * Les pièces que la base laisse citer par la note `noteId` (nulle : une note neuve), sur des listes LUES EN ENTIER : déposées
 * par l'auteur dans ce dossier, encore à valider, qu'aucune autre note ne cite (B7-Q2). Les plus récentes d'abord.
 */
export function justificatifsCitables(
  pieces: readonly PieceDeLAuteur[], notes: readonly NoteDeFrais[], moi: string, dossierId: string, noteId: string | null,
): PieceDeLAuteur[] {
  return pieces
    .filter((p) => p.dossier_id === dossierId && p.uploaded_by === moi && p.statut === 'a_valider' && !citeeParUneAutre(p.id, notes, noteId))
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id))
}

/** Ce que l'écran sait du justificatif choisi, pour `refusDeLaSaisie` ; nul quand aucun n'est choisi. */
export function etatDuJustificatif(
  pieceId: string | null, pieces: readonly PieceDeLAuteur[], notes: readonly NoteDeFrais[], moi: string, dossierId: string,
  noteId: string | null,
): EtatDuJustificatif | null {
  if (pieceId === null) return null
  const piece = pieces.find((p) => p.id === pieceId)
  return {
    deposeParLAuteurDansCeDossier: piece !== undefined && piece.uploaded_by === moi && piece.dossier_id === dossierId,
    aValider: piece?.statut === 'a_valider',
    citeParUneAutreNote: citeeParUneAutre(pieceId, notes, noteId),
  }
}

// ── Le formulaire d'un brouillon ──────────────────────────────────────────────────────────────────────────────────────
export interface FormulaireDeNote {
  /** Nuls : une note neuve. */
  noteId: string | null
  versionLue: number | null
  pourUnSalarie: boolean
  salarie: string
  date: string
  nature: string
  motif: string
  ttc: string
  tva: string
  pieceId: string
  distance: string
  vehicule: string
  puissance: string
  electrique: '' | 'oui' | 'non'
  /** Au nom de qui est le justificatif (MANQ2-Q2 (A)) ; vide : rien n'en est dit. Le formulaire ne l'offre que sous
   *  `JUSTIFICATIF_AU_NOM_DE_PREVU` ; baissé, il reste vide et la saisie part sans lui. */
  justificatifAuNomDe: '' | JustificatifAuNomDe
}

export function formulaireNeuf(aujourdhui: string): FormulaireDeNote {
  return {
    noteId: null, versionLue: null, pourUnSalarie: false, salarie: '', date: aujourdhui, nature: '', motif: '', ttc: '', tva: '',
    pieceId: '', distance: '', vehicule: '', puissance: '', electrique: '', justificatifAuNomDe: '',
  }
}

const enTexte = (m: number | null) => (m === null ? '' : String(m).replace('.', ','))

/** Le formulaire d'un brouillon lu : la version lue retenue, que l'écriture remplacera. */
export function formulaireDeLaNote(n: NoteDeFrais): FormulaireDeNote {
  return {
    noteId: n.id, versionLue: n.version, pourUnSalarie: n.beneficiaire_salarie !== null, salarie: n.beneficiaire_salarie ?? '',
    date: n.date_depense, nature: n.nature, motif: n.motif, ttc: n.nature === 'kilometres' ? '' : enTexte(n.montant_ttc),
    tva: n.nature === 'kilometres' || n.montant_tva === 0 ? '' : enTexte(n.montant_tva), pieceId: n.piece_id ?? '',
    distance: n.distance_km === null ? '' : String(n.distance_km), vehicule: n.vehicule_type ?? '',
    puissance: n.puissance_fiscale === null ? '' : String(n.puissance_fiscale),
    electrique: n.electrique === null ? '' : n.electrique ? 'oui' : 'non',
    justificatifAuNomDe: n.justificatif_au_nom_de ?? '',
  }
}

/** Un montant saisi, par la règle commune des nombres saisis (lib/saisieDecimale.ts) : virgule ou point, les milliers
 *  séparés d'espaces, le « € » ; au centime, sans signe. Nul s'il ne se lit pas (le refus le dira : jamais un zéro inventé). */
export function montantDuTexte(texte: string): number | null {
  const lu = lireLaSaisie(texte, MONTANT_POSITIF)
  return lu.etat === 'lu' ? lu.valeur : null
}

/** La règle des champs de montant d'une note (le TTC, la TVA). */
export const REGLES_DU_MONTANT_D_UNE_NOTE = MONTANT_POSITIF

/** Un entier saisi ; NaN s'il n'en a pas la forme (le refus le dira), nul s'il est vide. */
function entierDuTexte(texte: string): number | null {
  const t = texte.trim()
  if (t === '') return null
  return /^\d+$/.test(t) ? Number(t) : Number.NaN
}

const DATE = /^\d{4}-\d{2}-\d{2}$/

/** Le montant des kilomètres au barème de leur millésime (`millesimeDeLaNote` : l'année de la dépense, ou, `dernierMillesime`
 *  levé, le dernier millésime après lui), en euros ; nul tant que la saisie ne le permet pas, ou quand ce barème manque pour
 *  ce véhicule. `dernierMillesime` : `BAREME_DU_DERNIER_MILLESIME_PREVU`, sans défaut. */
export function montantDesKilometres(f: FormulaireDeNote, dernierMillesime: boolean): number | null {
  const distance = entierDuTexte(f.distance)
  const puissance = entierDuTexte(f.puissance)
  if (!DATE.test(f.date) || distance === null || !Number.isInteger(distance) || distance < 1 || distance > 100_000) return null
  if (!(TYPES_DE_VEHICULE as readonly string[]).includes(f.vehicule) || puissance === null || !Number.isInteger(puissance)
    || puissance > 99 || f.electrique === '') return null
  const centimes = centimesDesKilometres(f.date, distance, {
    type: f.vehicule as TypeVehicule, puissanceFiscale: puissance, electrique: f.electrique === 'oui',
  }, dernierMillesime)
  return centimes === null ? null : Number(centimes) / 100
}

/** Le millésime du barème que le formulaire applique à ses kilomètres : celui de `millesimeDeLaNote` ; nul sans date lisible,
 *  ou, levé, avant le premier millésime. Baissé, l'année de la date, comme le disait le formulaire. */
export function millesimeDuFormulaire(f: Pick<FormulaireDeNote, 'date'>, dernierMillesime: boolean): number | null {
  return DATE.test(f.date) ? millesimeDeLaNote(f.date, dernierMillesime) : null
}

/** Ce que le formulaire dit, sous le montant, d'une note datée après le dernier millésime du barème (KM2027-Q1) ; nul quand la
 *  note prend le barème de son année, sans date lisible, et toujours le drapeau baissé. Au client, qui seul saisit une note. */
export function avisDuBaremeDeLaNote(f: Pick<FormulaireDeNote, 'date'>, dernierMillesime: boolean): string | null {
  const millesime = millesimeDuFormulaire(f, dernierMillesime)
  const annee = Number(f.date.slice(0, 4))
  if (millesime === null || millesime === annee) return null
  return `Le barème kilométrique de ${annee} n’est pas encore dans l’application : ta note se calcule au dernier, celui de `
    + `${millesime}, et le garde une fois soumise.`
}

/**
 * La saisie TELLE QU'ELLE PART vers `enregistrer_note_de_frais` : pour des kilomètres, le montant du barème, ni TVA ni
 * justificatif, ni rien qui dise au nom de qui il est ; sinon, ni distance ni véhicule — un champ devenu sans objet part nul,
 * dans la même écriture. `dernierMillesime` : `BAREME_DU_DERNIER_MILLESIME_PREVU`, sans défaut (le barème du montant).
 */
export function saisieDuFormulaire(f: FormulaireDeNote, dernierMillesime: boolean): SaisieDeNote {
  const kilometres = f.nature === 'kilometres'
  return {
    dateDepense: f.date === '' ? null : f.date,
    nature: f.nature === '' ? null : f.nature,
    motif: f.motif === '' ? null : f.motif,
    montantTtc: kilometres ? montantDesKilometres(f, dernierMillesime) : montantDuTexte(f.ttc),
    montantTva: kilometres || f.tva.trim() === '' ? null : (montantDuTexte(f.tva) ?? Number.NaN),
    beneficiaireSalarie: f.pourUnSalarie ? f.salarie : null,
    pieceId: kilometres || f.pieceId === '' ? null : f.pieceId,
    distanceKm: kilometres ? entierDuTexte(f.distance) : null,
    vehicule: kilometres
      ? {
        type: f.vehicule === '' ? null : f.vehicule, puissanceFiscale: entierDuTexte(f.puissance),
        electrique: f.electrique === '' ? null : f.electrique === 'oui',
      }
      : null,
    justificatifAuNomDe: kilometres || f.justificatifAuNomDe === '' ? null : f.justificatifAuNomDe,
  }
}

/** Les paramètres de `enregistrer_note_de_frais`, tirés de la saisie telle qu'elle part. `justificatifEnBase` —
 *  `JUSTIFICATIF_AU_NOM_DE_PREVU` (lib/notesDeFrais.ts), sans défaut — : levé, le quinzième paramètre part, et PostgREST appelle
 *  la forme à quinze paramètres (la préparée n° 41) ; baissé, les quatorze d'hier, la forme de B7, à l'octet. */
export function parametresDeLEnregistrement(
  dossierId: string, f: FormulaireDeNote, s: SaisieDeNote, justificatifEnBase: boolean,
): Record<string, unknown> {
  return {
    p_dossier_id: dossierId, p_note_id: f.noteId, p_version_lue: f.versionLue, p_date: s.dateDepense, p_nature: s.nature,
    p_motif: s.motif, p_montant_ttc: s.montantTtc, p_montant_tva: s.montantTva, p_beneficiaire_salarie: s.beneficiaireSalarie,
    p_piece_id: s.pieceId, p_distance_km: s.distanceKm, p_vehicule_type: s.vehicule?.type ?? null,
    p_puissance_fiscale: s.vehicule?.puissanceFiscale ?? null, p_electrique: s.vehicule?.electrique ?? null,
    ...(justificatifEnBase ? { p_justificatif_au_nom_de: s.justificatifAuNomDe ?? null } : {}),
  }
}

// ── Au nom de qui est le justificatif (MANQ2-Q2 (A), FE-109) ────────────────────────────────────────────────────────────────
// Une facture au nom de l'ENTREPRISE, d'un fournisseur établi en France, est une facture électronique que la plateforme de
// réception du client reçoit aussi, dès que ce fournisseur l'émet ainsi — il y est tenu au plus tard le 1er septembre 2027
// (CGI, art. 289 bis ; loi n° 2023-1322, art. 91). Un ticket, ou une facture au nom d'une personne, relève des données de
// transaction du vendeur (art. 290) : rien n'arrive par la plateforme. La note le dit, au choix de son auteur ; le cabinet le
// lit, et le signale d'une note qui le dit au nom de l'entreprise — la même dépense pourrait entrer deux fois. Rien ne se refuse.

/** Ce que le client choisit, sous « Ce justificatif est » : rien, une facture à son activité, ou un ticket — ou une facture à
 *  lui comme particulier, ou au nom du salarié qu'il saisit. */
export function choixDuJustificatifAuNomDe(pourUnSalarie: boolean): { valeur: '' | JustificatifAuNomDe; libelle: string }[] {
  return [
    { valeur: '', libelle: 'Non précisé' },
    { valeur: 'entreprise', libelle: 'Une facture à ton activité (son nom ou son numéro SIREN y figure)' },
    { valeur: 'beneficiaire', libelle: pourUnSalarie ? 'Un ticket, ou une facture au nom du salarié' : 'Un ticket, ou une facture à toi comme particulier' },
  ]
}

/** Dit au client, sous le choix « une facture à ton activité ». */
export const FACTURE_A_TON_ACTIVITE = 'Une facture à ton activité peut aussi arriver par ta plateforme de facturation électronique : '
  + 'ton cabinet ne la comptera qu’une fois.'

/** Ce que la note dit de son justificatif, au client ; nul quand elle n'en dit rien, et pour des kilomètres. */
export function justificatifAuNomDeDitAuClient(n: Pick<NoteDeFrais, 'nature' | 'beneficiaire_salarie' | 'justificatif_au_nom_de'>): string | null {
  if (n.nature === 'kilometres' || n.justificatif_au_nom_de == null) return null
  if (n.justificatif_au_nom_de === 'entreprise') return 'Ce justificatif est une facture à ton activité.'
  return n.beneficiaire_salarie !== null
    ? 'Ce justificatif est un ticket, ou une facture au nom du salarié.'
    : 'Ce justificatif est un ticket, ou une facture à toi comme particulier.'
}

/** Ce que la note dit de son justificatif, au cabinet — « n'en dit rien » aussi ; nul pour des kilomètres. */
export function justificatifAuNomDeDitAuCabinet(n: Pick<NoteDeFrais, 'nature' | 'justificatif_au_nom_de'>): string | null {
  if (n.nature === 'kilometres') return null
  if (n.justificatif_au_nom_de === 'entreprise') return 'Le client dit ce justificatif une facture au nom de l’entreprise.'
  if (n.justificatif_au_nom_de === 'beneficiaire') {
    return 'Le client dit ce justificatif un ticket, ou une facture au nom du bénéficiaire de la note.'
  }
  return 'Le client n’a pas dit au nom de qui est ce justificatif.'
}

/** L'attention du cabinet devant une note soumise, approuvée ou remboursée qui dit son justificatif au nom de l'entreprise : la
 *  facture peut entrer aussi par la plateforme de réception. Nul sinon — une note refusée ne compte pas. Rien ne se refuse. */
export function attentionDuJustificatifAuNomDe(n: Pick<NoteDeFrais, 'nature' | 'etat' | 'justificatif_au_nom_de'>): string | null {
  if (n.nature === 'kilometres' || n.justificatif_au_nom_de !== 'entreprise') return null
  if (n.etat !== 'soumise' && n.etat !== 'approuvee' && n.etat !== 'remboursee') return null
  return 'Une facture au nom de l’entreprise, d’un fournisseur établi en France, arrive aussi par la plateforme de réception du '
    + 'client dès que ce fournisseur l’émet sous forme électronique — il y est tenu au plus tard le 1er septembre 2027 (CGI, '
    + 'art. 289 bis). La même dépense peut alors entrer deux fois, par cette note et par la facture reçue : elle ne se compte '
    + 'qu’une fois.'
}

// ── Les kilomètres de l'année et la première tranche (B7-Q3) ─────────────────────────────────────────────────────────────
// Chaque note se calcule au barème appliqué à SA distance, ce qui ne vaut que tant que le cumul de l'année de la même
// personne, pour ce type de véhicule, reste dans la première tranche. Au-delà, l'écran le SIGNALE ; rien ne se recalcule.

/** La personne d'une note : son auteur, ou le salarié qu'il saisit. */
const memePersonne = (a: Pick<NoteDeFrais, 'auteur' | 'beneficiaire_salarie'>, b: Pick<NoteDeFrais, 'auteur' | 'beneficiaire_salarie'>) =>
  a.auteur === b.auteur && a.beneficiaire_salarie === b.beneficiaire_salarie

/** Les kilomètres de l'année d'une personne pour un type de véhicule, des notes lues — ni retirées, ni refusées —, sans la
 *  note `sauf` (celle que le formulaire remplace). */
export function cumulDesKilometres(
  notes: readonly NoteDeFrais[], personne: Pick<NoteDeFrais, 'auteur' | 'beneficiaire_salarie'>, annee: number, type: TypeVehicule,
  sauf: string | null,
): number {
  return notes
    .filter((n) => n.id !== sauf && n.nature === 'kilometres' && n.etat !== 'retiree' && n.etat !== 'refusee'
      && n.vehicule_type === type && Number(n.date_depense.slice(0, 4)) === annee && memePersonne(n, personne))
    .reduce((s, n) => s + (n.distance_km ?? 0), 0)
}

/** Le signal de la première tranche, ou nul : au-delà de sa borne, le calcul note par note ne vaut plus. `dernierMillesime`
 *  (`BAREME_DU_DERNIER_MILLESIME_PREVU`, sans défaut) : la borne lue dans le barème que les notes de l'année appliquent. */
export function signalDeLaTranche(
  annee: number, type: TypeVehicule, cumulKm: number, espace: 'client' | 'cabinet', dernierMillesime: boolean,
): string | null {
  if (depassementDeLaPremiereTranche(annee, type, cumulKm, dernierMillesime) !== true) return null
  const millesime = dernierMillesime ? millesimeDuBaremeDesNotes(annee) : annee
  const borne = millesime === null ? null : baremeDeLAnnee(millesime)?.lignes.find((l) => l.type === type)?.tranches[0]?.jusqua
  const qui = espace === 'client' ? 'ton cabinet régularise' : 'le cabinet régularise'
  return `${cumulKm.toLocaleString('fr-FR')} km en ${annee} pour ce type de véhicule : au-delà de la première tranche du barème `
    + `(${(borne ?? 0).toLocaleString('fr-FR')} km), le calcul note par note ne vaut plus, et ${qui} sur l’année.`
}

/** Le signal d'une note de kilomètres lue, sur le cumul de toute l'année des notes lues ; nul pour une autre note. */
export function signalDeLaNote(
  note: NoteDeFrais, notes: readonly NoteDeFrais[], espace: 'client' | 'cabinet', dernierMillesime: boolean,
): string | null {
  if (note.nature !== 'kilometres' || note.vehicule_type === null || note.etat === 'retiree' || note.etat === 'refusee') return null
  const annee = Number(note.date_depense.slice(0, 4))
  return signalDeLaTranche(annee, note.vehicule_type, cumulDesKilometres(notes, note, annee, note.vehicule_type, null), espace,
    dernierMillesime)
}

// ── Les gestes ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export interface GestesDeLaNote {
  modifier: boolean
  soumettre: boolean
  retirer: boolean
  approuver: boolean
  refuser: boolean
  rembourser: boolean
}

/**
 * Ce que l'appelant peut faire de la note, aux règles des six fonctions : son brouillon, son auteur (« Achats » en plus pour
 * celui d'un salarié) ; une note soumise, l'approuver ou la refuser, une approuvée, la rembourser — l'accès « Achats » ou le
 * cabinet. `frais` et `achats` sont les cases relues à la base ; le cabinet n'en a pas.
 */
export function gestesDeLaNote(
  note: NoteDeFrais, appelant: { moi: string; cabinet: boolean; frais: boolean; achats: boolean },
): GestesDeLaNote {
  const sonBrouillon = !appelant.cabinet && note.etat === 'brouillon' && note.auteur === appelant.moi && appelant.frais
    && (note.beneficiaire_salarie === null || appelant.achats)
  const decide = appelant.cabinet || appelant.achats
  return {
    modifier: sonBrouillon, soumettre: sonBrouillon, retirer: sonBrouillon,
    approuver: decide && note.etat === 'soumise', refuser: decide && note.etat === 'soumise',
    rembourser: decide && note.etat === 'approuvee',
  }
}

/** Ce que `soumettre_note_de_frais` refuserait d'un brouillon lu, après l'accès, l'état et la version : le barème des
 *  kilomètres, ou le justificatif — absent, ou validé depuis. Nul : rien à redire. `dernierMillesime`
 *  (`BAREME_DU_DERNIER_MILLESIME_PREVU`, sans défaut) : le barème que la soumission applique, comme la préparée n° 60 — le
 *  refus d'un barème absent nomme ce millésime, celui d'un barème changé l'année de la dépense. */
export function refusDeLaSoumission(note: NoteDeFrais, pieces: readonly PieceDeLAuteur[], dernierMillesime: boolean): string | null {
  const R = REFUS_DES_NOTES
  const annee = Number(note.date_depense.slice(0, 4))
  if (note.nature === 'kilometres') {
    if (note.distance_km === null || note.vehicule_type === null || note.puissance_fiscale === null || note.electrique === null) {
      return R.vehicule
    }
    const centimes = centimesDesKilometres(note.date_depense, note.distance_km, {
      type: note.vehicule_type, puissanceFiscale: note.puissance_fiscale, electrique: note.electrique,
    }, dernierMillesime)
    if (centimes === null) return R.baremeAbsent(millesimeDeLaNote(note.date_depense, dernierMillesime) ?? annee)
    if (BigInt(Math.round(note.montant_ttc * 100)) !== centimes) return R.baremeChange(annee)
    return null
  }
  if (note.piece_id === null) return R.sansJustificatif
  const piece = pieces.find((p) => p.id === note.piece_id)
  if (piece !== undefined && piece.statut !== 'a_valider') return R.justificatifValide
  return null
}

const uneLigne = (t: string, max: number) => t.replace(/^ +| +$/g, '') !== '' && t.length <= max && !/\p{Cc}/u.test(t)

/** Ce que `refuser_note_de_frais` refuserait du motif saisi ; nul : rien à redire. */
export function refusDuMotifDeRefus(motif: string): string | null {
  return uneLigne(motif, 200) ? null : REFUS_DES_NOTES.motifDuRefus
}

/** Ce que `rembourser_note_de_frais` refuserait : la date (entre la dépense et aujourd'hui, au jour de Paris), puis le moyen. */
export function refusDuRemboursement(note: NoteDeFrais, date: string, moyen: string, aujourdhui: string): string | null {
  if (!DATE.test(date) || date < note.date_depense || date > aujourdhui) return REFUS_DES_NOTES.dateDuRemboursement
  if (!(MOYENS_DE_REMBOURSEMENT as readonly string[]).includes(moyen)) return REFUS_DES_NOTES.moyenDuRemboursement
  return null
}

// ── Les mots ───────────────────────────────────────────────────────────────────────────────────────────────────────────
/** Le nom d'une note : sa nature, sa date et son motif — ce qu'une confirmation NOMME. */
export function nomDeLaNote(n: Pick<NoteDeFrais, 'nature' | 'date_depense' | 'motif'>): string {
  return `${LIBELLES_DES_NATURES[n.nature]} du ${formatDate(n.date_depense)} — « ${n.motif} »`
}

/** Le détail d'une note de kilomètres : la distance, le véhicule et le barème — celui de son année, ou le millésime que la note
 *  garde quand il est autre (KM2027-Q1 : la colonne lue sous son drapeau seul ; absente ou nulle, l'année, comme hier) ; nul
 *  pour une autre note. Sans pronom : le client et le cabinet le lisent. */
export function detailDesKilometres(n: NoteDeFrais): string | null {
  if (n.nature !== 'kilometres' || n.distance_km === null || n.vehicule_type === null) return null
  const annee = Number(n.date_depense.slice(0, 4))
  const millesime = n.millesime_du_bareme ?? null
  const bareme = millesime === null || millesime === annee
    ? `${n.date_depense.slice(0, 4)}`
    : `${millesime} (celui de ${annee} n’était pas encore dans l’application)`
  return `${n.distance_km.toLocaleString('fr-FR')} km en ${LIBELLES_DES_VEHICULES[n.vehicule_type]} de ${n.puissance_fiscale ?? '?'} CV`
    + `${n.electrique ? ', électrique' : ''}, au barème de ${bareme}`
}

/** Pour qui, et par qui, dit au client : lui, un salarié qu'il saisit, ou un autre accès de la société — jamais un nom de
 *  compte. */
export function personneDiteAuClient(n: NoteDeFrais, moi: string): string {
  const par = n.auteur === moi ? 'toi' : 'un autre accès de ton activité'
  if (n.beneficiaire_salarie !== null) return `Pour ${n.beneficiaire_salarie}, saisie par ${par}`
  return n.auteur === moi ? 'Ta note' : 'La note d’un autre accès de ton activité'
}

/** Pour qui, dit au cabinet. */
export function personneDiteAuCabinet(n: NoteDeFrais): string {
  return n.beneficiaire_salarie !== null
    ? `Pour le salarié ${n.beneficiaire_salarie}, saisie par un accès du client`
    : 'Saisie par un accès du client, pour lui-même'
}

/** Les passages de la note, datés : chacun s'ajoute, rien ne se réécrit. */
export function passagesDeLaNote(n: NoteDeFrais): string[] {
  const p: string[] = []
  if (n.soumise_le !== null) p.push(`soumise le ${formatDate(n.soumise_le)}`)
  if (n.approuvee_le !== null) p.push(`approuvée le ${formatDate(n.approuvee_le)}`)
  if (n.refusee_le !== null) p.push(`refusée le ${formatDate(n.refusee_le)} : « ${n.motif_refus ?? ''} »`)
  if (n.date_remboursement !== null && n.moyen_remboursement !== null) {
    p.push(`remboursée le ${formatDate(n.date_remboursement)}, ${n.moyen_remboursement === 'paie' ? '' : 'par '}${LIBELLES_DU_REMBOURSEMENT[n.moyen_remboursement]}`)
  }
  return p
}

const montantDit = (n: NoteDeFrais) => formatMoney(n.montant_ttc)

export function confirmationDeLaSoumission(n: NoteDeFrais): string {
  return `Soumettre la note ${nomDeLaNote(n)}, de ${montantDit(n)} ? Soumise, elle ne se modifie plus et ne se retire plus.`
}

export function confirmationDuRetrait(n: NoteDeFrais, nomDuJustificatif: string | null): string {
  return `Retirer le brouillon ${nomDeLaNote(n)}, de ${montantDit(n)} ? Il ne s’affichera plus`
    + (nomDuJustificatif !== null ? `, et le justificatif « ${nomDuJustificatif} » pourra justifier une autre note.` : '.')
}

export function confirmationDeLApprobation(n: NoteDeFrais): string {
  return `Approuver la note ${nomDeLaNote(n)}, de ${montantDit(n)} ? Approuvée, elle attend la déclaration de son remboursement.`
}

/** La confirmation d'un refus. `refusLibere` dit ce que la base fait du justificatif — `REFUS_LIBERE_LE_JUSTIFICATIF_PREVU`
 *  (lib/notesDeFrais.ts), sans défaut : libéré (NDFREF-Q1 (A), en production depuis le 04/12/2026), ou lié à la note refusée, comme avant elle. */
export function confirmationDuRefus(n: NoteDeFrais, motif: string, refusLibere: boolean): string {
  const justificatif = n.piece_id === null ? ''
    : refusLibere
      ? ' Son justificatif reste au dossier, libéré de la note : il pourra être supprimé, ou justifier une autre note.'
      : ' Son justificatif reste lié à la note refusée : il ne pourra plus être supprimé.'
  return `Refuser la note ${nomDeLaNote(n)}, de ${montantDit(n)}, sous le motif « ${motif} » ? Son auteur lira ce motif ; `
    + `le refus ne se défait pas.${justificatif}`
}

export function confirmationDuRemboursement(n: NoteDeFrais, date: string, moyen: MoyenDeRemboursement): string {
  return `Déclarer remboursée la note ${nomDeLaNote(n)}, de ${montantDit(n)}, le ${formatDate(date)}, `
    + `${moyen === 'paie' ? '' : 'par '}${LIBELLES_DU_REMBOURSEMENT[moyen]} ? C’est une déclaration : rien ne s’écrit dans le relevé, `
    + 'la caisse ni les écritures.'
}

/** Les natures, dans l'ordre de la liste fermée, avec leurs libellés. */
export const NATURES_PROPOSEES = NATURES_DE_FRAIS.map((n) => ({ valeur: n, libelle: LIBELLES_DES_NATURES[n] }))
