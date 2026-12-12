import { describe, expect, it } from 'vitest'
import { porteLaFormeDUnBordereau, type PageDeTexte } from './bordereauDeTeletransmission'

// LES FAUX NÉGATIFS DE LA FORME D'UN BORDEREAU (relecture adverse du 12/12/2026). Un bordereau de télétransmission porte les
// noms, les numéros d'assuré et les dates de naissance des patients : celui qui passe la reconnaissance part au stockage (ou, lu
// par Textract, au modèle). Chaque cas ci-dessous passait. Les textes sont FICTIFS.

const page = (...lignes: string[]): PageDeTexte => ({ lignes })
const ENTETE = 'Facture Date prescription Numéro Assuré Nom Bénéficiaire Naissance Total Caisse Mutuelle Assuré'
const car = (...codes: number[]) => String.fromCharCode(...codes)

const BORDEREAUX: readonly [string, PageDeTexte[]][] = [
  ['l’en-tête des colonnes sous une ligature typographique (« ﬁ »), sans titre', [page(ENTETE.replace('fi', car(0xfb01)))]],
  ['le titre lu par une reconnaissance de caractères bruitée (« B0RDEREAU »)', [page('B0RDEREAU DE TELETRANSMISSION')]],
  ['le titre lu « Te1etransmission »', [page('Bordereau de Te1etransmission')]],
  ['le titre sous une césure conditionnelle', [page(`Bordereau de Télé${car(0xad)}transmission`)]],
  ['le titre sous une espace sans largeur', [page(`Bordereau de${car(0x200b)} Teletransmission`)]],
  ['le titre écrit « Télé-transmission »', [page('Bordereau de Télé-transmission')]],
  ['le titre et le numéro de page sur une même ligne', [page('Bordereau de Teletransmission 1/3')]],
  ['le titre suivi de deux-points', [page('Bordereau de Teletransmission :')]],
  ['le titre coupé sur deux lignes', [page('Bordereau de', 'Teletransmission')]],
  ['le titre coupé par une césure en fin de ligne', [page('Bordereau de Télé-', 'transmission')]],
  ['l’en-tête des colonnes sur deux lignes', [page('Facture Date prescription Numéro Assuré Nom Bénéficiaire', 'Naissance Total Caisse Mutuelle Assuré')]],
  ['l’en-tête des colonnes, une cellule par ligne (Textract)', [page(...['Facture', 'Date prescription', 'Numéro Assuré', 'Nom Bénéficiaire', 'Naissance', 'Total', 'Caisse', 'Mutuelle', 'Assuré'])]],
  ['l’en-tête des colonnes réordonné', [page('Facture Numéro Assuré Date prescription Nom Bénéficiaire Naissance Total Caisse Mutuelle Assuré')]],
  ['le bordereau en troisième page, l’en-tête en cellules', [page('FACTURE', 'Total 10,00'), page('Suite'), page('Nom Bénéficiaire', 'Numéro Assuré', 'Date prescription', 'Naissance', '900000001 01/10/2026 1999999999999 71 BENEFICIAIRE UN 01/01/1950 654,00 457,80 196,20 0,00')]],
]

// Ce qui ne doit toujours pas se refuser : des pièces ordinaires d'un praticien qui nomment le bordereau, ses colonnes en partie,
// ou l'assurance maladie.
const ORDINAIRES: readonly [string, PageDeTexte[]][] = [
  ['la ligne d’un éditeur qui vend le bordereau, son prix sur la ligne', [page('FACTURE', 'Bordereau de télétransmission 5,00', 'Total TTC 6,00')]],
  ['la ligne d’un éditeur, le prix en euros', [page('Bordereau de télétransmission : 12,00 €')]],
  ['un bordereau de remise de chèques', [page('BORDEREAU DE REMISE DE CHÈQUES', 'Banque Fictive', 'Montant total 150,00')]],
  ['un relevé d’activité et de prescriptions', [page('RELEVÉ INDIVIDUEL D’ACTIVITÉ ET DE PRESCRIPTIONS', 'Année 2025', 'Nombre d’actes 4 321')]],
  ['un décompte de mutuelle', [page('DÉCOMPTE', 'Bénéficiaire : ASSURÉ FICTIF', 'Numéro assuré : 0000000000000', 'Date de naissance 01/01/1950')]],
  ['une phrase qui cite le bordereau', [page('Bordereau de', 'télétransmission à joindre à votre envoi')]],
  ['deux lignes qui ne font pas le titre', [page('Bordereau', 'de remise')]],
]

describe('porteLaFormeDUnBordereau : les faux négatifs de la relecture adverse', () => {
  for (const [nom, pages] of BORDEREAUX) it(`se refuse : ${nom}`, () => expect(porteLaFormeDUnBordereau(pages)).toBe(true))
  for (const [nom, pages] of ORDINAIRES) it(`ne se refuse pas : ${nom}`, () => expect(porteLaFormeDUnBordereau(pages)).toBe(false))
})
