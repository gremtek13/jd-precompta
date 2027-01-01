import { useEffect, useState } from 'react'
import { lireLeDroitBanque } from './couvertureReleve'
import type { CotisationDeLEcheancier, DossierDeLEcheancier } from './echeancierClient'
import { lireTout } from './lectureComplete'
import { messageErreur } from './messageErreur'
import { supabase } from './supabase'

// CE QUE « MON ÉCHÉANCIER » ET LA CARTE DE L'ACCUEIL LISENT (ligne 51.5, étape C1) : une lecture, écrite une fois — la page et
// la carte disent la même chose au même moment (le patron de `lib/piecesJointesEcarteesClientLecture.ts`).
//
// Deux lectures : le statut de TVA, la périodicité et le modèle comptable du dossier (une ligne), et les échéances de cotisation du dossier, EN
// ENTIER (`lireTout`, tri total terminé par la clé primaire). Le montant appelé ne se DEMANDE qu'avec « Banque » : sans elle,
// la colonne ne quitte pas la base, et l'écran ne peut pas la montrer par mégarde. Rien ne s'écrit.
//
// La lecture ne rejette jamais : une requête qui lève tombe du côté signalé. Elle rend « lu » (tout lu), « lu en partie »
// (le dossier ou les cotisations manquent : l'écran le dit et ne dit jamais « aucune échéance »), ou « illisible » (ni l'un ni
// l'autre). Le crochet la GARDE avec la société et le droit pour lesquels elle a été faite, et reste nul tant qu'elle n'est pas
// revenue : un client à plusieurs sociétés ne voit jamais l'échéancier de l'une sous l'autre, ni un montant lu sous « Banque »
// après que la société affichée a changé.
//
// LA CASE « BANQUE » RELUE À LA BASE AVANT LA COLONNE (relecture adverse de l'espace du praticien, 30/11/2026) : la case que
// l'écran passe est celle du contexte, lue à la connexion, et une application installée reste ouverte des jours. La base
// laisse lire les montants des cotisations à tout accès « Dossier » (la règle est d'écran) : une case retirée entre-temps
// laissait l'écran demander et montrer les montants jusqu'au rechargement. `lireLEcheancierDuClient` relit la case
// (`droits_sur_le_dossier`) AVANT de demander la colonne, comme « Ma banque » et « Ma simulation » ; refusée, illisible ou
// d'une autre forme, elle tombe du côté fermé (`lireLeDroitBanque`). La lecture rend les montants qu'elle a demandés
// (`montants`), que l'écran suit au lieu de la case du contexte.

export type LectureEcheancier =
  | { etat: 'lu'; dossier: DossierDeLEcheancier; cotisations: CotisationDeLEcheancier[]; motif: null; montants: boolean; droitIllisible: string | null }
  | { etat: 'partiel'; dossier: DossierDeLEcheancier | null; cotisations: CotisationDeLEcheancier[]; motif: string; montants: boolean; droitIllisible: string | null
    /** Les cotisations lues en entier (le dossier, lui, manque) : le bandeau ne nomme que ce qui peut manquer (echeancier#2). */
    cotisationsCompletes: boolean }
  | { etat: 'illisible'; motif: string }

// Chaîne pour chaîne : le compilateur confronte chaque colonne à son type.
export const COLONNES_SANS_MONTANT = 'id, echeance, previsionnel, paiement_personnel_le'
// Le montant versé aussi : « Ma trésorerie » (étape C8) y lit une échéance saisie comme payée sans mouvement du relevé, qu'elle
// dit « peut-être déjà payée » au lieu de la compter ; l'échéancier ne le montre pas.
export const COLONNES_AVEC_MONTANT = 'id, echeance, previsionnel, paiement_personnel_le, montant_appele, montant_verse'

const PERIODICITES = new Set(['mensuelle', 'trimestrielle'])
const MODES = new Set(['tresorerie', 'engagement'])
const STATUTS = new Set(['redevable', 'franchise', 'exonere'])

// La ligne du dossier, ou le motif de son absence. Une forme inattendue (un statut hors de la liste fermée) ne se devine pas.
async function lireLeDossier(dossierId: string): Promise<{ dossier: DossierDeLEcheancier } | { motif: string }> {
  const { data, error } = await supabase.from('dossiers').select('id, statut_tva, tva_periodicite, mode_comptable').eq('id', dossierId).maybeSingle()
  if (error) return { motif: messageErreur(error, 'le dossier n’a pas pu être lu') }
  const ligne = data as { id?: unknown; statut_tva?: unknown; tva_periodicite?: unknown; mode_comptable?: unknown } | null
  if (!ligne || ligne.id !== dossierId) return { motif: 'le dossier n’a pas été rendu' }
  const statut = ligne.statut_tva ?? null
  if ((statut !== null && !STATUTS.has(String(statut))) || !PERIODICITES.has(String(ligne.tva_periodicite))
    || !MODES.has(String(ligne.mode_comptable))) {
    return { motif: 'le dossier a été rendu sous une forme inattendue' }
  }
  return { dossier: { statut_tva: statut as DossierDeLEcheancier['statut_tva'], tva_periodicite: ligne.tva_periodicite as DossierDeLEcheancier['tva_periodicite'],
    mode_comptable: ligne.mode_comptable as DossierDeLEcheancier['mode_comptable'] } }
}

/** Lit ce que l'échéancier compose. Ne rejette jamais. */
export async function lireLEcheancier(dossierId: string, avecMontants: boolean): Promise<LectureEcheancier> {
  try {
    const [lu, cotisations] = await Promise.all([
      lireLeDossier(dossierId),
      lireTout<CotisationDeLEcheancier>((debut, fin) => (avecMontants
        ? supabase.from('cotisations_declarees').select(COLONNES_AVEC_MONTANT, { count: 'exact' })
          .eq('dossier_id', dossierId).order('echeance').order('id').range(debut, fin)
        : supabase.from('cotisations_declarees').select(COLONNES_SANS_MONTANT, { count: 'exact' })
          .eq('dossier_id', dossierId).order('echeance').order('id').range(debut, fin)
      )),
    ])
    const dossier = 'dossier' in lu ? lu.dossier : null
    const motifs = ['motif' in lu ? lu.motif : null, cotisations.complete ? null : cotisations.motif].filter((m): m is string => !!m)
    if (dossier !== null && cotisations.complete) {
      return { etat: 'lu', dossier, cotisations: cotisations.lignes, motif: null, montants: avecMontants, droitIllisible: null }
    }
    if (dossier === null && cotisations.lignes.length === 0 && !cotisations.complete) return { etat: 'illisible', motif: motifs.join(' ; ') }
    return {
      etat: 'partiel', dossier, cotisations: cotisations.lignes, motif: motifs.join(' ; '), montants: avecMontants, droitIllisible: null,
      cotisationsCompletes: cotisations.complete,
    }
  } catch (e) {
    return { etat: 'illisible', motif: messageErreur(e, 'la lecture a échoué') }
  }
}

/**
 * La lecture de l'échéancier par un écran du client : `avecMontants` est la case du CONTEXTE ; vraie, la case « Banque » se
 * relit à la base avant que la colonne des montants soit demandée, et seule une réponse `true` l'accorde. Ne rejette jamais.
 */
export async function lireLEcheancierDuClient(dossierId: string, avecMontants: boolean): Promise<LectureEcheancier> {
  const droit = avecMontants
    ? await lireLeDroitBanque(supabase.rpc('droits_sur_le_dossier', { p_dossier_id: dossierId }))
    : { banque: false, motif: null }
  const lecture = await lireLEcheancier(dossierId, droit.banque)
  // La case relue illisible (PRAT2, 02/12/2026) : les montants se taisent, et l'écran le dit tel quel — jamais « que ton cabinet
  // peut t'ouvrir », qui affirmerait une case absente qu'on n'a pas pu lire.
  return lecture.etat === 'illisible' ? lecture : { ...lecture, droitIllisible: droit.motif }
}

/**
 * La lecture de l'échéancier de la société `dossierId`, ou `null` tant qu'elle n'est pas revenue (et toujours sans société).
 * Gardée avec la société ET le droit aux montants pour lesquels elle a été faite.
 */
export function useEcheancierDuClient(dossierId: string | null, avecMontants: boolean): LectureEcheancier | null {
  const [lue, setLue] = useState<{ dossierId: string; avecMontants: boolean; lecture: LectureEcheancier } | null>(null)

  useEffect(() => {
    if (!dossierId) return
    let annule = false
    lireLEcheancierDuClient(dossierId, avecMontants).then((lecture) => { if (!annule) setLue({ dossierId, avecMontants, lecture }) })
    return () => { annule = true }
  }, [dossierId, avecMontants])

  return lue !== null && lue.dossierId === dossierId && lue.avecMontants === avecMontants ? lue.lecture : null
}
