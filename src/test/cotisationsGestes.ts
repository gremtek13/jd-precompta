import { COMPTE_BANCAIRE_D_ESSAI, compteBancaireDEssai } from './compteBancaireDEssai'
import { filtrer, predicatEq, predicatIs, predicatNot, type Predicat } from './filtresPostgrest'
import { NON_VALIDEE } from './ecritures'
import type { CotisationDeclaree, DocumentDivers, EcritureBrouillon, LigneBancaire } from '../lib/types'
import type { CompteBancaire } from '../lib/comptesBancaires'
import { COLONNES_DE_LA_VERSION_LUE } from '../lib/reunionDesEcheancesEnBase'

// LE FAUX CLIENT DE L'ONGLET COTISATIONS POUR « MODIFIER » ET « RÉUNIR » (COT-Q1, COT-Q3), chargé DANS la fabrique du
// `vi.mock` de CotisationsTab.gestes.test.tsx. À part de celui du paiement personnel : celui-ci APPLIQUE la mise à jour
// d'une échéance, sous les filtres de version qu'elle porte (filtresPostgrest.ts, qui lève sur une forme inconnue), et rend
// par `.select('id').maybeSingle()` la ligne écrite — ou rien, quand la version a changé. Les deux fonctions de la base que
// les gestes appellent font ce qu'elles font en base : `supprimer_echeance_cotisation` retire l'échéance (et remet à traiter
// le mouvement qui la paie), `rapprocher_cotisation` remplace l'écriture du mouvement par celle qu'on lui passe ; et celle de la
// préparée 215, `retirer_echeance_de_cotisation`, juge la version lue et le mouvement lu comme la base, sous ses mots, avant le même
// retrait.
export const faux = {
  cotisations: [] as CotisationDeclaree[],
  lignes: [] as LigneBancaire[],
  // Le compte que portent les mouvements des fabriques, présent dans son dossier comme en base.
  comptes: [compteBancaireDEssai('dossier-de-test')] as CompteBancaire[],
  ecritures: [] as EcritureBrouillon[],
  documents: [] as DocumentDivers[],
  muetApres: {} as Record<string, number>,
  misesAJour: [] as { valeur: Record<string, unknown>; filtres: string[] }[],
  erreurMiseAJour: null as string | null,
  // Vrai : la mise à jour est APPLIQUÉE avant que l'erreur ne soit rendue (une réponse perdue, pas un refus) — la connexion coupée
  // après l'écriture (relecture adverse du 12/12/2026).
  reponsePerdue: false,
  // Vrai : la PROCHAINE lecture d'une seule échéance (`.maybeSingle()`) ne revient pas — la connexion toujours coupée ; retombé à faux.
  lectureUniqueCoupee: false,
  // Ce qu'une autre session change en base juste après une mise à jour appliquée (relecture adverse du 12/12/2026).
  apresMiseAJour: null as (() => void) | null,
  rpcs: [] as { nom: string; args: Record<string, unknown> }[],
  erreursRpc: {} as Record<string, string>,
  // Vrai : la réunion en base (COURSES3-Q1, `reunir_echeances_de_cotisation`) est FAITE avant que son erreur ne soit rendue — une
  // réponse perdue, pas un refus.
  reunionFaiteAvantLErreur: false,
}

export function reinitialiser() {
  faux.cotisations = []
  faux.lignes = []
  faux.comptes = [compteBancaireDEssai('dossier-de-test')]
  faux.ecritures = []
  faux.documents = []
  faux.muetApres = {}
  faux.misesAJour = []
  faux.erreurMiseAJour = null
  faux.reponsePerdue = false
  faux.lectureUniqueCoupee = false
  faux.apresMiseAJour = null
  faux.rpcs = []
  faux.erreursRpc = {}
  faux.reunionFaiteAvantLErreur = false
}

// Le retrait d'une échéance, tel que `supprimer_echeance_cotisation` le fait : le mouvement qui la paie remis à traiter et son
// écriture retirée, son avis libéré, puis l'échéance.
function retirerLEcheance(id: string) {
  const paiement = faux.lignes.find((l) => l.cotisation_id === id)
  if (paiement) {
    faux.ecritures = faux.ecritures.filter((e) => !(e.piece_id == null && e.ligne_bancaire_id === paiement.id))
    faux.lignes = faux.lignes.map((l) => (l.id === paiement.id ? { ...l, statut: 'non_rapprochee', cotisation_id: null } : l))
  }
  faux.documents = faux.documents.map((d) => (d.attached_to_cotisation_id === id ? { ...d, attached_to_cotisation_id: null } : d))
  faux.cotisations = faux.cotisations.filter((c) => c.id !== id)
}

function executerRpc(nom: string, args: Record<string, unknown>) {
  faux.rpcs.push({ nom, args })
  const erreur = faux.erreursRpc[nom]
  if (nom === 'reunir_echeances_de_cotisation') {
    // La réunion d'un seul tenant (la préparée 192) : la gardée portée à la somme nommée, l'autre retirée, son avis libéré.
    if (erreur && !faux.reunionFaiteAvantLErreur) return Promise.resolve({ data: null, error: { message: erreur } })
    const retiree = args.p_retiree_id as string
    faux.cotisations = faux.cotisations.filter((c) => c.id !== retiree)
      .map((c) => (c.id === args.p_gardee_id ? { ...c, ...(args.p_reunie as Partial<CotisationDeclaree>) } : c))
    faux.documents = faux.documents.map((d) => (d.attached_to_cotisation_id === retiree ? { ...d, attached_to_cotisation_id: null } : d))
    return Promise.resolve(erreur ? { data: null, error: { message: erreur } } : { data: args.p_gardee_id, error: null })
  }
  if (erreur) return Promise.resolve({ data: null, error: { message: erreur } })
  const id = args.p_cotisation_id as string
  if (nom === 'retirer_echeance_de_cotisation') {
    // Le retrait sur ce que l'écran a lu (la préparée 215) : sans le mouvement lu, PostgREST ne trouve pas la fonction (elle n'en a
    // pas de valeur par défaut) ; une version sans ses onze colonnes se refuse ; l'échéance du dossier nommé, partie ou changée depuis
    // la lecture, ou payée par un autre mouvement que le lu, ne se retire pas — les mots de la base, la date lue ou celle de la base.
    const lue = args.p_lue as Record<string, unknown>
    const refus = (code: string, message: string) => Promise.resolve({ data: null, error: { code, message } })
    const jour = (d: unknown) => (typeof d === 'string' ? d.split('-').reverse().join('/') : '')
    const sens = (montant: number) => (montant > 0 ? 'remboursement' : 'prélèvement')
    if (!('p_mouvement_lu' in args)) {
      return refus('PGRST202', 'Could not find the function public.retirer_echeance_de_cotisation(p_cotisation_id, p_dossier_id, p_lue) in the schema cache')
    }
    if (!COLONNES_DE_LA_VERSION_LUE.every((k) => k in lue)) {
      return refus('22023', 'Le retrait ne porte pas l\'échéance telle que l\'écran l\'a lue : rechargez la page.')
    }
    const c = faux.cotisations.find((x) => x.id === id && x.dossier_id === args.p_dossier_id)
    if (!c) return refus('40001', `L'échéance du ${jour(lue.echeance)} a été retirée depuis la lecture de la liste : relisez la liste.`)
    if (COLONNES_DE_LA_VERSION_LUE.some((k) => (c[k] ?? null) !== lue[k])) {
      return refus('40001', `L'échéance du ${jour(c.echeance)} a changé depuis la lecture de la liste : relisez-la, puis recommencez.`)
    }
    const paiement = faux.lignes.find((l) => l.cotisation_id === id)
    const mouvementLu = (args.p_mouvement_lu ?? null) as string | null
    if (paiement && paiement.id !== mouvementLu) {
      return refus('23514', `L'échéance du ${jour(c.echeance)} est rapprochée du ${sens(paiement.montant)} du ${jour(paiement.date)}, que la liste n'a pas lu : relisez-la, puis recommencez.`)
    }
    if (!paiement && mouvementLu !== null) {
      const lu = faux.lignes.find((l) => l.id === mouvementLu && l.dossier_id === args.p_dossier_id)
      return refus('23514', lu
        ? `L'échéance du ${jour(c.echeance)} n'est plus rapprochée du ${sens(lu.montant)} du ${jour(lu.date)} que la liste a lu : relisez-la, puis recommencez.`
        : `L'échéance du ${jour(c.echeance)} n'est plus rapprochée du mouvement que la liste a lu : relisez-la, puis recommencez.`)
    }
    retirerLEcheance(id)
  } else if (nom === 'supprimer_echeance_cotisation') {
    retirerLEcheance(id)
  } else if (nom === 'rapprocher_cotisation') {
    const ligneId = args.p_ligne_bancaire_id as string
    const date = faux.lignes.find((l) => l.id === ligneId)?.date ?? '2026-01-01'
    faux.ecritures = faux.ecritures.filter((e) => !(e.piece_id == null && e.ligne_bancaire_id === ligneId))
    faux.ecritures.push(...(args.p_ecritures as Record<string, unknown>[]).map((e, i) => ecriture({
      id: `rpc-${faux.rpcs.length}-${i}`, ligne_bancaire_id: ligneId, date, compte: e.compte as string, libelle: e.libelle as string,
      montant: e.montant as number, sens: e.sens as 'debit' | 'credit',
    })))
  }
  return Promise.resolve({ data: 1, error: null })
}

export function supabaseFaux() {
  return {
    rpc: (nom: string, args: Record<string, unknown>) => executerRpc(nom, args),
    from: (table: string) => {
      const c: Record<string, unknown> = {}
      let operation: 'select' | 'update' | 'insert' = 'select'
      let valeurMaj: Record<string, unknown> = {}
      let unSeul = false
      let debut = 0
      let fin = Number.MAX_SAFE_INTEGER
      const predicats: Predicat[] = []
      const filtres: string[] = []
      const tris: { colonne: string; croissant: boolean }[] = []
      Object.assign(c, {
        select: () => c,
        update: (valeur: Record<string, unknown>) => { operation = 'update'; valeurMaj = valeur; return c },
        // Une échéance ajoutée entre en base (« Ajouter ») : la relecture la rend.
        insert: (valeur: Record<string, unknown>) => {
          operation = 'insert'
          if (table === 'cotisations_declarees') faux.cotisations = [...faux.cotisations, cotisation({ ...valeur, id: `ins-${faux.cotisations.length}` })]
          return c
        },
        // Le cadrage par dossier n'est pas appliqué : le jeu d'essai ne porte qu'un dossier.
        eq: (colonne: string, valeur: unknown) => {
          if (colonne !== 'dossier_id') { predicats.push(predicatEq(colonne, valeur)); filtres.push(`${colonne}=eq.${String(valeur)}`) }
          return c
        },
        is: (colonne: string, valeur: null) => { predicats.push(predicatIs(colonne, valeur)); filtres.push(`${colonne}=is.null`); return c },
        not: (colonne: string, operateur: string, valeur: unknown) => { predicats.push(predicatNot(colonne, operateur, valeur)); return c },
        order: (colonne: string, options?: { ascending?: boolean }) => { tris.push({ colonne, croissant: options?.ascending !== false }); return c },
        range: (d: number, f: number) => { debut = d; fin = f; return c },
        maybeSingle: () => { unSeul = true; return c },
        then: (suite: (r: unknown) => unknown) => {
          if (operation === 'insert') return Promise.resolve({ data: null, error: null }).then(suite)
          if (operation === 'update') {
            faux.misesAJour.push({ valeur: valeurMaj, filtres })
            if (faux.erreurMiseAJour && !faux.reponsePerdue) return Promise.resolve({ data: null, error: { message: faux.erreurMiseAJour } }).then(suite)
            // La table visée : une échéance, ou le rattachement d'un avis (`documents_divers`).
            const rendues: { id: string }[] = []
            if (table === 'documents_divers') {
              const visees = filtrer(faux.documents, predicats)
              faux.documents = faux.documents.map((x) => (visees.includes(x) ? { ...x, ...valeurMaj } : x))
              rendues.push(...visees.map((x) => ({ id: x.id })))
            } else {
              const visees = filtrer(faux.cotisations, predicats)
              faux.cotisations = faux.cotisations.map((x) => (visees.includes(x) ? { ...x, ...valeurMaj } : x))
              rendues.push(...visees.map((x) => ({ id: x.id })))
            }
            faux.apresMiseAJour?.()
            if (faux.erreurMiseAJour) return Promise.resolve({ data: null, error: { message: faux.erreurMiseAJour } }).then(suite)
            return Promise.resolve({ data: unSeul ? rendues[0] ?? null : rendues, error: null }).then(suite)
          }
          const source: readonly object[] =
            table === 'cotisations_declarees' ? faux.cotisations
              : table === 'lignes_bancaires' ? faux.lignes
                : table === 'ecritures_brouillon' ? faux.ecritures
                  : table === 'documents_divers' ? faux.documents
                    : table === 'comptes_bancaires' ? faux.comptes
                    : []
          const valeur = (ligne: object, colonne: string) => String((ligne as Record<string, unknown>)[colonne] ?? '')
          const toutes = [...filtrer(source, predicats)].sort((a, b) => {
            for (const { colonne, croissant } of tris) {
              const x = valeur(a, colonne)
              const y = valeur(b, colonne)
              if (x !== y) return (x < y ? -1 : 1) * (croissant ? 1 : -1)
            }
            return 0
          })
          const rendu = toutes.slice(debut, Math.min(fin + 1, toutes.length, faux.muetApres[table] ?? Infinity))
          // `.maybeSingle()` sur une lecture : la ligne, ou rien.
          if (unSeul && faux.lectureUniqueCoupee) {
            faux.lectureUniqueCoupee = false
            return Promise.resolve({ data: null, error: { message: 'TypeError: Failed to fetch' } }).then(suite)
          }
          if (unSeul) return Promise.resolve({ data: rendu[0] ?? null, error: null }).then(suite)
          return Promise.resolve({ data: rendu, error: null, count: toutes.length }).then(suite)
        },
      })
      return c
    },
    storage: { from: () => ({ upload: () => Promise.resolve({ error: null }) }) },
  }
}

export function extractionFausse() {
  return {
    CODE_D_UN_BORDEREAU_LU: 'bordereau',
    textractPeutLire: () => true,
    pdfTropLourdPourEtreLu: () => false,
    extractPiece: () => Promise.resolve({ lecture_cotisation: { echeances: [] } }),
    fichierDejaPresent: () => Promise.resolve(false),
    hashFichier: () => Promise.resolve('empreinte-de-test'),
  }
}

export function cotisation(o: Partial<CotisationDeclaree> = {}): CotisationDeclaree {
  return {
    id: 'cot-1', dossier_id: 'dossier-de-test', echeance: '2026-03-20', montant_appele: 800, montant_verse: null,
    montant_csg_crds: 300, previsionnel: false, created_at: '2026-01-05T09:00:00Z', paiement_personnel_le: null, ...o,
  }
}

export const ligne = (o: Partial<LigneBancaire> = {}): LigneBancaire => ({
  id: 'l-1', dossier_id: 'dossier-de-test', compte_bancaire_id: COMPTE_BANCAIRE_D_ESSAI, date: '2026-03-21', montant: -2000, libelle: 'PRLV URSSAF', libelle_brut: null,
  statut: 'rapprochee', piece_id: null, cotisation_id: 'cot-1', categorie_id: null, taux_tva: null, prelevement_personnel: false,
  source_fichier: null, emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false,
  reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null, created_at: '2026-03-21T09:00:00Z',
  encaissements_de_factures: false, ...o,
})

export const ecriture = (o: Partial<EcritureBrouillon> = {}): EcritureBrouillon => ({
  id: 'e-1', dossier_id: 'dossier-de-test', piece_id: null, ligne_bancaire_id: 'l-1', date: '2026-03-21', compte: '512000',
  libelle: 'PRLV URSSAF', montant: 2000, sens: 'credit', statut: 'proposee', immobilisation_id: null, vehicule_id: null,
  declaration_tva_id: null, cotisation_id: null, encaissement_id: null, facture_id: null, created_at: '2026-03-21T09:00:00Z',
  ...NON_VALIDEE, ...o,
})

export const avis = (o: Partial<DocumentDivers> = {}): DocumentDivers => ({
  id: 'doc-1', dossier_id: 'dossier-de-test', storage_path: 'dossier-de-test/regul.pdf', storage_hash: null, nom_fichier: 'regul.pdf',
  categorie: 'cotisation', sous_dossier_id: null, attached_to_cotisation_id: null, created_at: '2026-01-05T09:00:00Z', ...o,
})
