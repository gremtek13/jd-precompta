import { supabase } from './supabase'
import type { ControleAnalyse } from './analyseDeMaBanque'
import { lireLesComptesDuDossier } from './comptesBancairesLecture'
import { comptesCouverts, moisRecusDuReleve } from './hausseDuChiffreDAffaires'
import { lireTout } from './lectureComplete'
import { messageErreur } from './messageErreur'
import type { LigneBancaire } from './types'

// LES MOIS QU'UN RELEVÉ CONTRÔLÉ COUVRE, POUR L'EXPORT PAR PÉRIODE (EXP-Q3 (A), lib/exportParPeriode.ts) : la règle de « Mon
// année » et de l'alerte du chiffre d'affaires (`moisRecusDuReleve`, COTISR-Q2 (A)), sur les comptes bancaires du dossier, les
// dates et les montants de TOUS ses mouvements (les dates datent l'ouverture d'un compte qui ne la dit pas ; les montants
// revérifient chaque contrôle, REL-BQ1 (A)) et les contrôles de ses relevés avec leur somme mesurée à l'import, lus en
// entier. Lue au choix d'une période, jamais au chargement. Une lecture refusée ou partielle rend son motif : l'écran dit alors
// qu'il ne sait rien des mois couverts — une attention qui se tait ne prétend jamais qu'un mois est couvert. Ne rejette jamais.

export type MoisRecus = { ok: true; recu: (mois: string) => boolean } | { ok: false; motif: string }

export async function lireLesMoisRecusDuReleve(dossierId: string): Promise<MoisRecus> {
  try {
    const [comptes, lignes, controles] = await Promise.all([
      lireLesComptesDuDossier(dossierId),
      lireTout<Pick<LigneBancaire, 'id' | 'date' | 'montant' | 'compte_bancaire_id'>>((debut, fin) =>
        supabase.from('lignes_bancaires').select('id, date, montant, compte_bancaire_id', { count: 'exact' })
          .eq('dossier_id', dossierId).order('id').range(debut, fin),
      ),
      lireTout<ControleAnalyse & { compte_bancaire_id: string | null }>((debut, fin) =>
        supabase.from('controles_releves_bancaires').select('id, coherent, periode_debut, periode_fin, somme_mouvements, compte_bancaire_id', { count: 'exact' })
          .eq('dossier_id', dossierId).order('id').range(debut, fin),
      ),
    ])
    if (!lignes.complete) return { ok: false, motif: lignes.motif ?? 'lecture incomplète des mouvements du relevé' }
    if (!controles.complete) return { ok: false, motif: controles.motif ?? 'lecture incomplète des relevés contrôlés' }
    const couverts = comptesCouverts(comptes, lignes.lignes, controles.lignes)
    if (!couverts.ok) return { ok: false, motif: couverts.motif }
    return { ok: true, recu: moisRecusDuReleve(couverts.comptes) }
  } catch (erreur) {
    return { ok: false, motif: messageErreur(erreur, 'la lecture des relevés contrôlés a échoué') }
  }
}
