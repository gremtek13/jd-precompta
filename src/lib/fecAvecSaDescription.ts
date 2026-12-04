// LE FEC TÉLÉCHARGÉ AVEC LA DESCRIPTION DE SON ORGANISATION (LPF-021, comparaison n° 7, rang 07, 04/12/2026). Module pur :
// il compose, il ne lit ni n'écrit rien en base, et ne télécharge rien (l'écran s'en charge).
//
// LA RÈGLE. Le référentiel (docs/referentiel/regles-comptables-france.txt, LPF-021, d'après le LPF, art. A47 A-1) : « Le
// fichier se nomme SirenFECAAAAMMJJ, la date étant celle de la clôture de l'exercice ; une description de son organisation
// l'accompagne. » Le nom est tenu par `nomFichierFec` (src/lib/fec.ts) ; la description n'accompagnait que le paquet d'archive
// d'un exercice validé (DOCUMENTATION_DES_TRAITEMENTS.md), jamais le FEC téléchargé seul de l'onglet Écritures.
//
// CE QUE FAIT CE MODULE. Un ZIP de trois fichiers : le FEC LUI-MÊME, à l'octet près le texte que « Exporter FEC » télécharge
// (UTF-8 sans BOM, le même `TextEncoder`) ; une description de SON organisation, TIRÉE DU FICHIER (ses champs dans l'ordre de
// sa première ligne, son séparateur, ses fins de ligne, ses formes de date et de montant, ses journaux, ses comptes de
// lignes et d'écritures, son empreinte SHA-256) — jamais d'un réglage supposé ; la documentation des traitements, qui dit
// comment chaque écriture se compose (son § 5 pour le FEC). Rien ne remplace « Exporter FEC », qui reste le fichier seul.
//
// CE QU'IL NE TRANCHE PAS : que cette description vaille celle qu'attend un vérificateur (aucun modèle de la DGFiP n'est
// publié pour un fichier à plat) ; elle dit ce que le fichier est, et le vérificateur juge.

import { NOM_DE_LA_DOCUMENTATION, sha256Hex } from './paquetDArchive'
import { EcrivainZip } from './zipEnFlux'

/** Le nom de la description dans le ZIP. */
export const NOM_DE_LA_DESCRIPTION = 'DESCRIPTION_DU_FEC.txt'

const encodeur = new TextEncoder()

/** Le nom du ZIP : celui du FEC, son extension remplacée (« 123456782FEC20251231.zip »). */
export function nomDuFecAvecSaDescription(nomDuFec: string): string {
  return `${nomDuFec.replace(/\.txt$/i, '')}.zip`
}

/** Ce que dit chaque champ de l'art. A47 A-1 (I, et VIII, 7° pour les quatre d'un BNC en trésorerie). */
const SENS_DES_CHAMPS: Record<string, string> = {
  JournalCode: 'le code du journal',
  JournalLib: 'le libellé du journal',
  EcritureNum: 'le numéro de l’écriture, sur une séquence continue',
  EcritureDate: 'la date de comptabilisation',
  CompteNum: 'le numéro de compte, ses trois premiers chiffres ceux du plan comptable général',
  CompteLib: 'le libellé du compte',
  CompAuxNum: 'le numéro du compte auxiliaire (vide sinon)',
  CompAuxLib: 'le libellé du compte auxiliaire (vide sinon)',
  PieceRef: 'la référence de la pièce justificative',
  PieceDate: 'la date de la pièce justificative',
  EcritureLib: 'le libellé de l’écriture',
  Debit: 'le montant au débit',
  Credit: 'le montant au crédit',
  EcritureLet: 'le lettrage (vide sinon)',
  DateLet: 'la date du lettrage (vide sinon)',
  ValidDate: 'la date de validation de l’écriture',
  Montantdevise: 'le montant en devise (vide sinon)',
  Idevise: 'l’identifiant de la devise (vide sinon)',
  DateRglt: 'la date du règlement (BNC en trésorerie)',
  ModeRglt: 'le mode de règlement (BNC en trésorerie)',
  NatOp: 'la nature de l’opération (BNC en trésorerie)',
  IdClient: 'l’identification du client (BNC en trésorerie)',
}

export interface DescriptionDuFec {
  texte: string
  champs: number
  lignes: number
  ecritures: number
  journaux: { code: string; libelle: string }[]
}

/**
 * La description de l'organisation d'un FEC, tirée de son texte. Nulle quand le texte n'a pas la forme d'un FEC de
 * l'application (une première ligne de champs séparés par des tabulations, dont CompteNum, et des fins de ligne CRLF) :
 * alors on ne décrit rien, plutôt qu'une organisation que le fichier n'a pas.
 */
export function descriptionDuFec(nomDuFec: string, contenu: string, sha256: string, valide: boolean): DescriptionDuFec | null {
  const brutes = contenu.split('\r\n')
  if (brutes[brutes.length - 1] === '') brutes.pop()
  if (brutes.length === 0 || /(^|[^\r])\n/.test(contenu)) return null
  const entete = brutes[0].split('\t')
  if (!entete.includes('CompteNum') || !entete.includes('EcritureNum') || !entete.includes('JournalCode')) return null
  const rang = (nom: string) => entete.indexOf(nom)
  const lignes = brutes.slice(1)
  const ecritures = new Set<string>()
  const journaux = new Map<string, string>()
  for (const l of lignes) {
    const c = l.split('\t')
    if (c.length !== entete.length) return null
    const code = c[rang('JournalCode')]
    ecritures.add(`${code}\t${c[rang('EcritureNum')]}`)
    if (!journaux.has(code)) journaux.set(code, rang('JournalLib') >= 0 ? c[rang('JournalLib')] : '')
  }
  const listeJournaux = [...journaux].map(([code, libelle]) => ({ code, libelle }))
  const bnc = entete.length === 22
  const texte = [
    `DESCRIPTION DE L'ORGANISATION DU FICHIER DES ÉCRITURES COMPTABLES ${nomDuFec}`,
    'Livre des procédures fiscales, art. A47 A-1. Description tirée du fichier lui-même, qu’elle accompagne dans ce ZIP.',
    '',
    `Fichier : ${nomDuFec} — SIREN, « FEC », date de clôture de l’exercice (AAAAMMJJ).`,
    `Empreinte SHA-256 du fichier : ${sha256}`,
    `Exercice : ${valide
      ? 'validé ; les écritures sont figées, numérotées à la validation, ValidDate est la date de la validation.'
      : 'NON validé ; fichier provisoire (brouillard) : ValidDate est la date de l’écriture, les numéros ne sont pas définitifs.'}`,
    '',
    'Forme : fichier à plat (art. A47 A-1, II) ; jeu de caractères UTF-8, sans marque d’ordre des octets ; séparateur de',
    'zones : la tabulation ; fin d’enregistrement : CR LF ; la première ligne porte les noms des champs.',
    'Dates : AAAAMMJJ. Montants : la virgule pour séparateur décimal, deux décimales, sans séparateur de milliers ni signe ;',
    'le sens se lit à la colonne (Debit ou Credit). Une zone sans objet est vide.',
    '',
    `Champs (${entete.length}${bnc ? ', dont les quatre d’un BNC en comptabilité de trésorerie, art. A47 A-1, VIII, 7°' : ''}) :`,
    ...entete.map((n, i) => `  ${String(i + 1).padStart(2, ' ')}. ${n} — ${SENS_DES_CHAMPS[n] ?? 'champ hors de l’art. A47 A-1'}`),
    '',
    `Contenu : ${lignes.length} ligne${lignes.length > 1 ? 's' : ''} d’écriture (en-tête non compris), ${ecritures.size} écriture${ecritures.size > 1 ? 's' : ''} (JournalCode et EcritureNum).`,
    `Journaux (${listeJournaux.length}) :`,
    ...listeJournaux.map((j) => `  ${j.code} — ${j.libelle}`),
    '',
    `Comment chaque écriture se compose, de sa source à sa ligne : ${NOM_DE_LA_DOCUMENTATION}, joint (son § 5 pour ce fichier).`,
    '',
  ].join('\r\n')
  return { texte, champs: entete.length, lignes: lignes.length, ecritures: ecritures.size, journaux: listeJournaux }
}

export type FecAvecSaDescription =
  | { ok: true; zip: Uint8Array; nom: string; sha256DuFec: string }
  | { ok: false; raison: string }

/**
 * Le ZIP du FEC, de sa description et de la documentation des traitements, dans cet ordre, datés de l'instant donné.
 * Refusé quand le texte n'a pas la forme d'un FEC (la description serait fausse) ou quand la documentation est vide.
 */
export async function fabriquerLeFecAvecSaDescription(
  fec: { nom: string; contenu: string }, documentation: string, valide: boolean, instant: Date,
): Promise<FecAvecSaDescription> {
  if (documentation.trim() === '') return { ok: false, raison: 'la documentation des traitements est vide.' }
  const octetsDuFec = encodeur.encode(fec.contenu)
  const sha256DuFec = await sha256Hex(octetsDuFec)
  const description = descriptionDuFec(fec.nom, fec.contenu, sha256DuFec, valide)
  if (description === null) return { ok: false, raison: 'le fichier n’a pas la forme d’un FEC : sa description serait fausse.' }
  const morceaux: Uint8Array[] = []
  const zip = new EcrivainZip({ ecrire: async (m) => { morceaux.push(m.slice()) } }, instant)
  await zip.ajouter(fec.nom, octetsDuFec)
  await zip.ajouter(NOM_DE_LA_DESCRIPTION, encodeur.encode(description.texte))
  await zip.ajouter(NOM_DE_LA_DOCUMENTATION, encodeur.encode(documentation))
  await zip.fermer()
  const total = morceaux.reduce((s, m) => s + m.length, 0)
  const octets = new Uint8Array(total)
  let n = 0
  for (const m of morceaux) { octets.set(m, n); n += m.length }
  return { ok: true, zip: octets, nom: nomDuFecAvecSaDescription(fec.nom), sha256DuFec }
}
