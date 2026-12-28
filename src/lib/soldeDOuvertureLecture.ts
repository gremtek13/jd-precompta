import { supabase } from './supabase'
import { lireTout } from './lectureComplete'
import { messageErreur } from './messageErreur'
import { EMPREINTE_DU_RELEVE_PREVUE, estUneEmpreinteDeReleve } from './empreinteDuReleve'
import { SOLDE_D_OUVERTURE_PREVU } from './soldeDOuvertureDrapeau'
import type { LigneEcriteDuSoldeDOuverture, ReleveDuSoldeDOuverture } from './soldeDOuvertureDUnCompteAjoute'
import type { Issue } from './ficheDesComptesBancairesLecture'
import type { ReleveCiteDuSoldeDOuverture, RelevesDesSoldesDOuverture } from './soldeDOuvertureDesExports'

// LA LECTURE ET LE GESTE DU SOLDE D'OUVERTURE D'UN COMPTE BANCAIRE AJOUTÉ (BANQUE-NEUF-Q1 (A), conception 72, lot 3 ; la carte
// « Comptes bancaires », pages/dossier/ComptesBancairesCard.tsx). Ce que la recomposition lit en plus de la fiche des comptes
// (lib/ficheDesComptesBancairesLecture.ts, qui rend les comptes et les exercices validés) : les relevés contrôlés (leur solde
// initial, leur premier jour, leur cohérence), les dates de la balance reprise, et les lignes du brouillon qui citent un compte
// ajouté — chacun lu EN ENTIER par `lireTout`, sinon `illisible`, et la carte n'offre aucun geste. Ne rejette jamais.
//
// DRAPEAU BAISSÉ (`SOLDE_D_OUVERTURE_PREVU`) : `sans_objet`, sans aucune requête — la colonne `compte_bancaire_ajoute_id` n'est
// pas en base, et la demander ferait échouer la lecture. Le geste passe la fonction de la préparée 69 seule
// (`ecrire_solde_d_ouverture`, `security definer`, le cabinet du dossier) ; drapeau baissé, il ne part pas.

export type LectureDesSoldesDOuverture =
  | { dossierId: string; etat: 'sans_objet' }
  | {
    dossierId: string; etat: 'lue'; releves: readonly ReleveDuSoldeDOuverture[]; datesDeLaReprise: readonly string[]
    brouillon: readonly LigneEcriteDuSoldeDOuverture[]
  }
  | { dossierId: string; etat: 'illisible'; motif: string }

const estNombre = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)

export async function lireLesSoldesDOuverture(dossierId: string): Promise<LectureDesSoldesDOuverture> {
  if (!SOLDE_D_OUVERTURE_PREVU) return { dossierId, etat: 'sans_objet' }
  try {
    const [releves, reprise, brouillon] = await Promise.all([
      lireTout<ReleveDuSoldeDOuverture>((debut, fin) =>
        supabase.from('controles_releves_bancaires').select('id, compte_bancaire_id, solde_initial, periode_debut, coherent', { count: 'exact' })
          .eq('dossier_id', dossierId).order('id').range(debut, fin)),
      lireTout<{ date: string }>((debut, fin) =>
        supabase.from('a_nouveaux').select('id, date', { count: 'exact' })
          .eq('dossier_id', dossierId).order('id').range(debut, fin)),
      lireTout<LigneEcriteDuSoldeDOuverture>((debut, fin) =>
        supabase.from('ecritures_brouillon').select('id, date, compte, sens, montant, libelle, compte_bancaire_ajoute_id', { count: 'exact' })
          .eq('dossier_id', dossierId).not('compte_bancaire_ajoute_id', 'is', null).order('id').range(debut, fin)),
    ])
    if (!releves.complete) return { dossierId, etat: 'illisible', motif: `les relevés contrôlés : ${releves.motif ?? 'lecture incomplète'}` }
    if (!reprise.complete) return { dossierId, etat: 'illisible', motif: `la balance reprise : ${reprise.motif ?? 'lecture incomplète'}` }
    if (!brouillon.complete) return { dossierId, etat: 'illisible', motif: `les soldes d’ouverture écrits : ${brouillon.motif ?? 'lecture incomplète'}` }
    // Un solde ou un montant illisible ne se devine pas : rien ne se recompose sur lui.
    if (releves.lignes.some((r) => !estNombre(r.solde_initial))) return { dossierId, etat: 'illisible', motif: 'un solde initial illisible' }
    if (brouillon.lignes.some((l) => !estNombre(l.montant))) return { dossierId, etat: 'illisible', motif: 'un montant du brouillon illisible' }
    return {
      dossierId, etat: 'lue', releves: releves.lignes, datesDeLaReprise: reprise.lignes.map((a) => a.date), brouillon: brouillon.lignes,
    }
  } catch (erreur) {
    return { dossierId, etat: 'illisible', motif: messageErreur(erreur, 'lecture impossible') }
  }
}

/**
 * Les relevés contrôlés du dossier que la piste d'audit cite pour le solde d'ouverture d'un compte ajouté (BANQUENEUF3-Q1 (A),
 * lib/soldeDOuvertureDesExports.ts) : leur période et leur solde initial, lus EN ENTIER sur le clic de l'export, sinon `illisible`
 * (l'export se refuse) ; l'empreinte de leur fichier aussi, le drapeau de la préparée n° 191 levé (BANQUENEUF4-Q1 (A)). Drapeau du
 * solde d'ouverture baissé, `sans_objet`, sans requête. Ne rejette jamais.
 */
export async function lireLesRelevesDesSoldesDOuverture(
  dossierId: string,
): Promise<RelevesDesSoldesDOuverture | { etat: 'sans_objet' } | { etat: 'illisible'; motif: string }> {
  if (!SOLDE_D_OUVERTURE_PREVU) return { etat: 'sans_objet' }
  try {
    // L'empreinte de leur fichier (BANQUENEUF4-Q1 (A), la préparée n° 191), demandée le drapeau levé seulement : avant la migration,
    // la colonne n'est pas en base, et la nommer ferait échouer la lecture, donc l'export. Le type annoncé est la forme la plus
    // large : une colonne absente de la ligne se lit absente (`empreinte_du_fichier` facultative).
    const colonnes = (EMPREINTE_DU_RELEVE_PREVUE
      ? 'id, compte_bancaire_id, periode_debut, periode_fin, solde_initial, coherent, empreinte_du_fichier'
      : 'id, compte_bancaire_id, periode_debut, periode_fin, solde_initial, coherent') as
      'id, compte_bancaire_id, periode_debut, periode_fin, solde_initial, coherent, empreinte_du_fichier'
    const releves = await lireTout<ReleveCiteDuSoldeDOuverture>((debut, fin) =>
      supabase.from('controles_releves_bancaires')
        .select(colonnes, { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin))
    if (!releves.complete) return { etat: 'illisible', motif: releves.motif ?? 'lecture incomplète' }
    if (releves.lignes.some((r) => !estNombre(r.solde_initial))) return { etat: 'illisible', motif: 'un solde initial illisible' }
    // Une empreinte hors de la forme que la base garde ne se cite pas, ni ne se tait : la lecture se refuse (la contrainte de la
    // préparée l'interdit ; une colonne absente, le drapeau baissé, n'est pas jugée).
    if (EMPREINTE_DU_RELEVE_PREVUE && releves.lignes.some((r) => r.empreinte_du_fichier != null && !estUneEmpreinteDeReleve(r.empreinte_du_fichier))) {
      return { etat: 'illisible', motif: 'une empreinte de relevé illisible' }
    }
    return { etat: 'lus', releves: releves.lignes }
  } catch (erreur) {
    return { etat: 'illisible', motif: messageErreur(erreur, 'lecture impossible') }
  }
}

/** Le clic : la composition de l'application, que la base recompose et vérifie (une composition vide retire). */
export async function ecrireLeSoldeDOuverture(
  args: { p_dossier_id: string; p_compte_bancaire_id: string; p_ecritures: readonly unknown[] },
): Promise<Issue> {
  if (!SOLDE_D_OUVERTURE_PREVU) return { ok: false, message: 'le solde d’ouverture d’un compte ajouté n’est pas encore en base' }
  try {
    const { error } = await supabase.rpc('ecrire_solde_d_ouverture', args)
    if (error) return { ok: false, message: messageErreur(error, 'l’écriture a échoué') }
    return { ok: true }
  } catch (erreur) {
    return { ok: false, message: messageErreur(erreur, 'l’écriture a échoué') }
  }
}
