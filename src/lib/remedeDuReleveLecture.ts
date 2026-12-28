import type { LectureDesComptes } from './importParCompte'
import { lireTout } from './lectureComplete'
import { REMEDE_SANS_LES_PROPOSITIONS_ECARTEES_PREVU, type CitationsDesMouvements, type MouvementDuRemede } from './remedeDuReleve'
import { AUCUNE_CITATION, identifiantsACiterDuDossier } from './relevesRetenusParLeRemede'
import { supabase } from './supabase'
import type { ControleReleveBancaire, LigneBancaire } from './types'

// LA LECTURE ET LE GESTE DU REMÈDE D'UN RELEVÉ QUI NE TIENT PLUS (REL-BQ1-Q10 (A), tranchée le 20/12/2026 ; lib/remedeDuReleve.ts),
// sous `REMEDE_DU_RELEVE_PREVU`, levé, que seul l'écran lit : baissé, rien ici n'est appelé.

// Ce qui cite un mouvement ailleurs que sur sa ligne (relevé du catalogue le 18/12/2026, sur une réplique : les sept clés
// étrangères vers `lignes_bancaires`) : l'encaissement d'une facture (sans action : la base refuse le retrait), les écritures du
// brouillon (`SET NULL` : elles perdraient leur lien), le fil des précisions, la pièce proposée par le client et l'association à
// un paiement de l'assurance maladie (`CASCADE` : retirées avec lui). Les deux dernières clés, les parts d'une ventilation et d'un
// règlement groupé, ne vivent que sur un mouvement rapproché, que le remède refuse sur sa ligne même — et se lisent aussi, depuis
// le 20/12/2026 : la garde de la préparée 62 (`mouvement_lie_ne_se_supprime_pas`) juge ces deux tables, pas le drapeau de la
// ligne, et l'écran n'est jamais moins strict qu'elle (`remedeDuReleveDevantLa62.test.ts` le confronte à son texte). Chaque table
// est nommée en toutes lettres dans sa lecture, pour que les gardes de lecture du dépôt la voient.
type Citation = { ligne_bancaire_id: string | null }

const citesPar = (lignes: readonly Citation[]): Set<string> =>
  new Set(lignes.map((l) => l.ligne_bancaire_id).filter((id): id is string => id !== null))

/** Une pièce proposée, avec la date de son retrait (REMEDE-PROP-Q1, sous son drapeau levé seul). */
type Proposition = Citation & { retire_le?: string | null }

/** Les colonnes d'une pièce proposée que le remède lit : levé (REMEDE-PROP-Q1), la date de son retrait aussi, pour séparer celles
 *  qui attendent des écartées ; baissé, celle d'hier. Lue à l'appel, jamais au chargement du module (l'accesseur des tests). */
// Typée comme la liste levée : le typage des sélections ne lit pas une union, et `retire_le` est facultatif dans `Proposition`
// (baissé, il n'arrive pas, et rien ne le lit).
const colonnesDesPropositions = () => (REMEDE_SANS_LES_PROPOSITIONS_ECARTEES_PREVU
  ? 'ligne_bancaire_id, retire_le' : 'ligne_bancaire_id') as 'ligne_bancaire_id, retire_le'

/** Les propositions écartées (`retire_le` posé), comptées par mouvement : elles ne retiennent rien et partent avec lui. */
function ecarteesPar(lignes: readonly Proposition[]): Map<string, number> {
  const parMouvement = new Map<string, number>()
  for (const l of lignes) {
    if (l.ligne_bancaire_id === null || l.retire_le == null) continue
    parMouvement.set(l.ligne_bancaire_id, (parMouvement.get(l.ligne_bancaire_id) ?? 0) + 1)
  }
  return parMouvement
}

/** La taille d'une tranche d'identifiants : une liste `in` se porte dans l'adresse de la requête, que le serveur borne
 *  (remede-releve#2) ; la taille de `TRANCHE` dans lib/retraitDUnImportLecture.ts. */
const TRANCHE_DES_CITATIONS = 100

/**
 * Ce qui cite les mouvements `ids` du dossier, table par table, LU EN ENTIER ; nul si une lecture est refusée, coupée ou partielle
 * (ne rejette jamais) : le remède retient alors chaque retrait. Aucun identifiant : rien à lire, aucune citation. Les identifiants
 * partent par tranches de cent (relecture adverse du 26/12/2026, remede-releve#2 : en une seule liste, au-delà d'une centaine de
 * mouvements, la lecture échouait pour toujours) ; les citations de chaque tranche se réunissent, et une tranche nulle rend nul.
 */
export async function lireLesCitations(dossierId: string, ids: readonly string[]): Promise<CitationsDesMouvements | null> {
  if (ids.length === 0) return AUCUNE_CITATION
  const cles = ['encaissements', 'ecritures', 'precisions', 'justificatifs', 'assuranceMaladie', 'ventilations', 'reglementsGroupes'] as const
  const reunies = Object.fromEntries(cles.map((cle) => [cle, new Set<string>()])) as Record<(typeof cles)[number], Set<string>>
  const ecartees = new Map<string, number>()
  let avecEcartees = false
  for (let debut = 0; debut < ids.length; debut += TRANCHE_DES_CITATIONS) {
    const lues = await lireLesCitationsDUneTranche(dossierId, ids.slice(debut, debut + TRANCHE_DES_CITATIONS))
    if (lues === null) return null
    for (const cle of cles) for (const id of lues[cle]) reunies[cle].add(id)
    // Un mouvement n'est que d'une tranche : ses propositions écartées s'y comptent toutes.
    if (lues.justificatifsEcartes !== undefined) avecEcartees = true
    for (const [id, n] of lues.justificatifsEcartes ?? []) ecartees.set(id, n)
  }
  return { ...reunies, ...(avecEcartees ? { justificatifsEcartes: ecartees } : {}) }
}

async function lireLesCitationsDUneTranche(dossierId: string, ids: readonly string[]): Promise<CitationsDesMouvements | null> {
  const liste = [...ids]
  try {
    const [encaissements, ecritures, precisions, justificatifs, assuranceMaladie, ventilations, reglementsGroupes] = await Promise.all([
      lireTout<Citation>((debut, fin) => supabase.from('encaissements_factures').select('ligne_bancaire_id', { count: 'exact' })
        .eq('dossier_id', dossierId).in('ligne_bancaire_id', liste).order('id').range(debut, fin)),
      lireTout<Citation>((debut, fin) => supabase.from('ecritures_brouillon').select('ligne_bancaire_id', { count: 'exact' })
        .eq('dossier_id', dossierId).in('ligne_bancaire_id', liste).order('id').range(debut, fin)),
      lireTout<Citation>((debut, fin) => supabase.from('precisions_mouvements').select('ligne_bancaire_id', { count: 'exact' })
        .eq('dossier_id', dossierId).in('ligne_bancaire_id', liste).order('id').range(debut, fin)),
      lireTout<Proposition>((debut, fin) => supabase.from('justificatifs_proposes').select(colonnesDesPropositions(), { count: 'exact' })
        .eq('dossier_id', dossierId).in('ligne_bancaire_id', liste).order('id').range(debut, fin)),
      lireTout<Citation>((debut, fin) => supabase.from('paiements_assurance_maladie_mouvements')
        .select('ligne_bancaire_id', { count: 'exact' })
        .eq('dossier_id', dossierId).in('ligne_bancaire_id', liste).order('id').range(debut, fin)),
      lireTout<Citation>((debut, fin) => supabase.from('ventilations_bancaires').select('ligne_bancaire_id', { count: 'exact' })
        .eq('dossier_id', dossierId).in('ligne_bancaire_id', liste).order('id').range(debut, fin)),
      lireTout<Citation>((debut, fin) => supabase.from('reglements_groupes').select('ligne_bancaire_id', { count: 'exact' })
        .eq('dossier_id', dossierId).in('ligne_bancaire_id', liste).order('id').range(debut, fin)),
    ])
    if ([encaissements, ecritures, precisions, justificatifs, assuranceMaladie, ventilations, reglementsGroupes].some((l) => !l.complete)) return null
    return {
      encaissements: citesPar(encaissements.lignes),
      ecritures: citesPar(ecritures.lignes),
      precisions: citesPar(precisions.lignes),
      justificatifs: citesPar(REMEDE_SANS_LES_PROPOSITIONS_ECARTEES_PREVU
        ? justificatifs.lignes.filter((l) => l.retire_le == null) : justificatifs.lignes),
      assuranceMaladie: citesPar(assuranceMaladie.lignes),
      ventilations: citesPar(ventilations.lignes),
      reglementsGroupes: citesPar(reglementsGroupes.lignes),
      ...(REMEDE_SANS_LES_PROPOSITIONS_ECARTEES_PREVU ? { justificatifsEcartes: ecarteesPar(justificatifs.lignes) } : {}),
    }
  } catch {
    return null
  }
}

/**
 * CE QUE LA VALIDATION LIT DES CITATIONS (VALID-RELEVE-Q2 (A), useClotureDuDossier.ts, dans la même relecture que le relevé) : celles
 * des mouvements que la carte montrerait sous chaque relevé du dossier qui ne tient plus (`identifiantsACiterDuDossier`). Le relevé
 * ou ses contrôles pas lus en entier (nuls) : rien n'est lu, et nul — la validation s'est déjà suspendue sur eux. Aucun relevé qui
 * ne tient plus : aucune requête, aucune citation. Une lecture refusée, coupée ou partielle : nul, et le relevé retient, du côté
 * fermé (`citations_illisibles`). Ne rejette jamais.
 */
export async function lireLesCitationsDeLaValidation(
  dossierId: string, comptes: LectureDesComptes, lignes: readonly LigneBancaire[] | null, controles: readonly ControleReleveBancaire[] | null,
  frontiere: string | null,
): Promise<CitationsDesMouvements | null> {
  if (lignes === null || controles === null) return null
  return lireLesCitations(dossierId, identifiantsACiterDuDossier(comptes, lignes, controles, frontiere))
}

/**
 * Retire un mouvement du relevé, s'il est TOUJOURS tel que le remède l'a lu : à traiter ou ignoré, sans aucun lien sur sa ligne,
 * hors de la connexion bancaire — un mouvement rapproché ou classé depuis la lecture ne se retire pas (la base l'accepterait, et
 * ses écritures perdraient leur lien). La ligne retirée se lit (`select('id')`) : aucune ligne rendue, rien n'a été retiré (déjà
 * parti, changé depuis, ou écarté par la RLS). L'erreur, lue ici avec la ligne, se rend à l'écran, qui la dit (une coupure : peut-être
 * fait).
 */
export async function retirerLeMouvement(dossierId: string, mouvement: MouvementDuRemede) {
  const { data, error } = await supabase.from('lignes_bancaires').delete()
    .eq('id', mouvement.id).eq('dossier_id', dossierId).eq('statut', mouvement.statut)
    .eq('prelevement_personnel', false).eq('ventilee', false).eq('reglement_groupe', false).eq('encaissements_de_factures', false)
    .is('piece_id', null).is('cotisation_id', null).is('categorie_id', null).is('emprunt_id', null).is('compte_bilan', null)
    .is('declaration_tva_id', null).is('id_externe', null)
    .select('id').maybeSingle()
  return { data, error }
}
