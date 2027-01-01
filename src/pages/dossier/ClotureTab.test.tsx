import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ContexteDossier } from '../../test/exercicesValides'
import ClotureTab from './ClotureTab'
import type { Immobilisation } from '../../lib/types'
import type { Cadre7ARemplir } from '../../lib/cadre7'
import { genererEcheancier, type Emprunt } from '../../lib/emprunts'
import type { Predicat } from '../../test/filtresPostgrest'
import { A_NOUVEAU_NON_VALIDE, NON_VALIDEE } from '../../test/ecritures'
import { PLAN_PAR_DEFAUT } from '../../lib/planComptable'
import {
  ecrituresDesVentesFacturees, lignesAuBrouillon, type FactureDesVentesEcrites, type MouvementDesEncaissements,
} from '../../lib/ecrituresVentesFacturees'
import type { EncaissementVendu } from '../../lib/ventesFacturees'
import { LIBELLES_PAR_DEFAUT, PREFIXES_PAR_DEFAUT } from '../../test/modeles'
import { typo } from '../../lib/typographie'
import { avisDuBaremeAConfirmer, BAREMES_A_CONFIRMER } from '../../lib/baremeKilometrique'
import { MOTIF_DU_TIERS_NON_LU } from '../../lib/tiersDesPiecesEnSante'

// L'ONGLET QUI PRODUIT LE SEUL DOCUMENT QUE LE CABINET SIGNE — la 2035. Son garde-fou refuse de
// remplir le formulaire sur une lecture partielle, et c'est la bonne règle : une déclaration bâtie
// sur une partie du dossier est plausible, fausse, et déposée.
//
// Ce que ce test garde, et qu'aucun test de `src/lib` ne peut garder : que le garde-fou couvre
// TOUTES les entrées de la déclaration, pas seulement les pièces. Il n'en vérifiait qu'une sur
// cinq — il promettait donc « ce formulaire est bâti sur tout » sans pouvoir le tenir. Un
// garde-fou qui ment est pire qu'un garde-fou absent : on cesse d'aller voir.
// LA CAISSE (ligne 26.6, étape C3a) : sa lecture est celle du module (le drapeau baissé, la caisse absente, sans appel au
// réseau) tant qu'un cas n'en pose pas une autre — lue en entier, lue en partie —, pour jouer l'écran le drapeau levé.
const caisseDuTest = vi.hoisted(() => ({ lecture: null as null | ((dossierId: string) => unknown) }))
vi.mock('../../lib/caisseLecture', async (original) => {
  const vrai = await original<typeof import('../../lib/caisseLecture')>()
  return {
    ...vrai,
    lireLaCaisse: (dossierId: string) => (caisseDuTest.lecture ? Promise.resolve(caisseDuTest.lecture(dossierId)) : vrai.lireLaCaisse(dossierId)),
  }
})
afterEach(() => { caisseDuTest.lecture = null })
// LES QUATRE CHAMPS DU FEC D'UN BNC EN TRÉSORERIE (lot FEC22c2) : le drapeau `CHAMPS_BNC_EXPORTES` joué par un accesseur —
// celui du module tant qu'un cas n'en pose pas un autre. Levé, l'écran lit les factures et les cotisations comme l'onglet
// Écritures, et la demande porte les cinq clés de chaque ligne.
const drapeauDesChamps = vi.hoisted(() => ({ choix: undefined as undefined | null | { sansReglement: 'vides' | 'date_de_l_ecriture' } }))
vi.mock('../../lib/champsBncDuFec', async (original) => {
  const vrai = await original<typeof import('../../lib/champsBncDuFec')>()
  return { ...vrai, get CHAMPS_BNC_EXPORTES() { return drapeauDesChamps.choix === undefined ? vrai.CHAMPS_BNC_EXPORTES : drapeauDesChamps.choix } }
})
afterEach(() => { drapeauDesChamps.choix = undefined })
// L'AFFECTATION DU RÉSULTAT (ligne 45, lot AFF4) : le drapeau `AFFECTATION_EXPORTEE` joué par un accesseur — baissé, celui du
// module, tant qu'un cas ne le lève pas — et sa lecture, que la carte fait toute seule, programmée par le cas (jamais un appel
// au réseau). Levé, la carte se monte sous la validation d'un exercice d'un dossier en engagement, et là seulement.
const affectationDuTest = vi.hoisted(() => ({ leve: undefined as undefined | boolean, appels: [] as [string, number][] }))
vi.mock('../../lib/affectationDuResultat', async (original) => {
  const vrai = await original<typeof import('../../lib/affectationDuResultat')>()
  return { ...vrai, get AFFECTATION_EXPORTEE() { return affectationDuTest.leve === undefined ? vrai.AFFECTATION_EXPORTEE : affectationDuTest.leve } }
})
vi.mock('../../lib/affectationLecture', () => ({
  lireLAffectation: (dossierId: string, annee: number) => {
    affectationDuTest.appels.push([dossierId, annee])
    return Promise.resolve({ dossierId, annee, etat: 'incomplete', motif: 'lecture non programmée par ce test' })
  },
}))
afterEach(() => { affectationDuTest.leve = undefined; affectationDuTest.appels = [] })
// L'INVENTAIRE (ligne 35, INV3 et INV6) : les drapeaux `INVENTAIRE_PREVU` et `INVENTAIRE_EXPORTE` joués par des accesseurs —
// ceux du module tant qu'un cas ne les lève pas (l'état d'avant, éprouvé). Levés, la validation lit l'inventaire et la carte
// « Inventaire » se monte au-dessus de la validation d'un exercice d'un dossier en engagement.
const inventaireDuTest = vi.hoisted(() => ({ leve: undefined as undefined | boolean }))
vi.mock('../../lib/inventaire', async (original) => {
  const vrai = await original<typeof import('../../lib/inventaire')>()
  return {
    ...vrai,
    get INVENTAIRE_PREVU() { return inventaireDuTest.leve ?? vrai.INVENTAIRE_PREVU },
    get INVENTAIRE_EXPORTE() { return inventaireDuTest.leve ?? vrai.INVENTAIRE_EXPORTE },
  }
})
afterEach(() => { inventaireDuTest.leve = undefined })

// La clôture qui pose sa marque puis échoue (la purge refusée, ou une réponse perdue) : jouée à la main, la vraie sinon.
const clotureDuTest = vi.hoisted(() => ({ echec: null as string | null }))
vi.mock('../../lib/clotureExercice', async (importOriginal) => {
  const vrai = await importOriginal<typeof import('../../lib/clotureExercice')>()
  return {
    ...vrai,
    cloturerExercice: async (dossierId: string, annee: number) => {
      if (clotureDuTest.echec === null) return vrai.cloturerExercice(dossierId, annee)
      faux.parTable.exercices_clotures = [...(faux.parTable.exercices_clotures ?? []), { dossier_id: dossierId, annee }]
      throw new Error(clotureDuTest.echec)
    },
  }
})
afterEach(() => { clotureDuTest.echec = null })
// LE TIERS D'UNE PIÈCE « AUTRE » D'UN DOSSIER DE SANTÉ (PATIENT-FEC-Q1) : un accesseur, BAISSÉ comme le vrai.
const drapeauTiers = vi.hoisted(() => ({ leve: false }))
vi.mock('../../lib/tiersDesPiecesEnSanteDrapeau', () => ({ get TIERS_TU_DES_PIECES_AUTRES_EN_SANTE_PREVU() { return drapeauTiers.leve } }))
afterEach(() => { drapeauTiers.leve = false; faux.comptesEnTete = [] })

const faux = vi.hoisted(() => ({
  parTable: {} as Record<string, unknown[]>,
  // Le rôle de qui regarde : seul le chef du cabinet valide un exercice.
  estChef: true,
  // Les appels de fonctions de la base, et ce que chacune rend.
  appels: [] as { nom: string; params: Record<string, unknown> }[],
  // Les tables COMPTÉES par une ligne d'en-tête (`select(…, { head: true })`) : la règle du tiers en santé (PATIENT-FEC-Q1) compte
  // ainsi les imports de l'assurance maladie, le drapeau levé seulement.
  comptesEnTete: [] as string[],
  reponses: {} as Record<string, { data: unknown; error: { message: string } | null }>,
  // Ce que la base garde d'une validation acceptée : la ligne de l'exercice, avec la 2035 qu'elle a reçue.
  apresValidation: null as Record<string, unknown> | null,
  // Ce que la base a changé pendant que l'écran regardait, révélé par son refus (VAL-Q1 (A)) : joué quand `valider_exercice` refuse.
  apresRefus: null as (() => void) | null,
  // Et l'ouverture de l'exercice suivant qu'elle écrit dans le même geste (ligne 34) : les soldes reportés.
  apresValidationReportes: [] as Record<string, unknown>[],
  // Le serveur cesse de rendre cette table au-delà de la position donnée, tout en continuant
  // d'annoncer le vrai total. C'est ce qui produit une lecture incomplète (voir lectureComplete.ts).
  muetApresParTable: {} as Record<string, number>,
  // Ce que `remplir2035` a reçu : les cases telles que le PDF les porterait, et le déclarant.
  remplies: [] as Map<string, number>[],
  // Ce que la doublure de `remplir2035` rend comme cases qu'elle n'a pas su placer (vide : toutes placées).
  codesSansAncrage: [] as string[],
  // Et l'exercice qui choisit le millésime du modèle (étape 2035S6).
  exercicesRemplis: [] as number[],
  entetes: [] as unknown[],
  // Le cadre 7 de la 2035-B que reçoit `remplir2035` (lib/cadre7.ts), et ce que sa doublure en rend (17/11/2026).
  cadres7: [] as unknown[],
  // Les cases déduites du cadre 1 de la 2035-A que reçoit `remplir2035` (lib/casesDeduites2035.ts, 04/12/2026).
  cadres1: [] as unknown[],
  vehiculesSansLigne: [] as string[],
  cadre7Repere: true,
  // Et l'annexe 2035-E portée en page 3, ou null quand elle n'est pas due.
  annexes: [] as ({
    valeurs: ReadonlyMap<string, number | null>; aSaisir: readonly string[]; cadre: unknown; entete: Record<string, unknown>
  } | null)[],
  // Le drapeau `SAISIES_2035E_EXPORTEES`, levé le 13/11/2026 : ce fichier garde son état d'avant éprouvé (baissé par défaut)
  // et ne le lève que le temps d'un test (le mock du module le lit ici).
  saisies2035E: false,
  // La déclaration principale n° 2035-SD (`FORMULAIRE_2035_SD_OFFERT`, levé le 17/11/2026) : son drapeau, que le mock du module
  // lit ici pour jouer aussi l'état d'avant, et ce que `remplir2035SD` a reçu.
  formulaire2035SDOffert: true,
  declarations2035SD: [] as { annee: number; benefice: number; deficit: number; immobilisations: Record<string, unknown> }[],
  entetes2035SD: [] as Record<string, unknown>[],
  // Le début d'activité que la lecture des paramètres des cotisations rend ; `undefined` : une lecture qui échoue.
  debutActivite: null as string | null | undefined,
  // La profession du volet social de l'exercice, lue au clic pour le code du praticien (NOT-061) ; `undefined` : illisible.
  profession: null as string | null | undefined,
  // Une promesse qui retient le remplissage : de quoi cliquer deux fois pendant qu'il court.
  attente2035SD: null as Promise<void> | null,
  // Un remplissage de la 2035-A/B qui échoue : l'écran dit l'échec et relâche son verrou.
  echec2035: false,
  // Les mises à jour envoyées, table et valeurs : l'enregistrement d'un poste manquant.
  misesAJour: [] as { table: string; valeurs: unknown }[],
  // Ce que l'écran croit de qui regarde (`useAuth().isSuperAdmin`), et ce qu'en sait la BASE : la policy d'écriture
  // d'une catégorie commune (`dossier_id` nul) ne laisse passer que le super-administrateur, et écarte la ligne sans
  // lever pour tout autre (supabase/essais/categoriesCommunes.sql).
  superAdmin: true,
  superAdminEnBase: true,
  // Une lecture de cette table attend la promesse posée au moment où elle part : de quoi voir l'écran avant qu'elle
  // revienne, ou faire revenir la lecture d'un dossier quitté APRÈS celle du dossier ouvert.
  attentes: {} as Record<string, Promise<void> | undefined>,
}))

vi.mock('../../lib/supabase', async () => {
  const { filtrer, predicatEq, predicatNot, predicatOr, predicatIn } = await import('../../test/filtresPostgrest')
  return {
    supabase: {
      rpc: (nom: string, params: Record<string, unknown>) => {
        faux.appels.push({ nom, params })
        const reponse = faux.reponses[nom] ?? { data: null, error: { message: `fonction ${nom} non programmée` } }
        if (nom === 'valider_exercice' && reponse.error === null && faux.apresValidation) {
          faux.parTable.exercices_valides = [...(faux.parTable.exercices_valides ?? []), { ...faux.apresValidation, declaration: params.p_declaration }]
          faux.parTable.soldes_reportes = [...(faux.parTable.soldes_reportes ?? []), ...faux.apresValidationReportes]
        }
        if (nom === 'valider_exercice' && reponse.error !== null && faux.apresRefus) faux.apresRefus()
        return Promise.resolve(reponse)
      },
      from: (table: string) => {
        const chaine: Record<string, unknown> = {}
        let debut = 0
        let fin = Number.MAX_SAFE_INTEGER
        // `.not` et `.or` sont APPLIQUÉS (voir src/test/filtresPostgrest.ts) : acceptés sans effet, ils
        // laissaient ce test vert avec la lecture des mouvements rapprochés restreinte à ceux qui portent
        // une pièce — la 2035 perdait alors les recettes affectées sans qu'un test tombe.
        const predicats: Predicat[] = []
        // Une mise à jour, et la ligne qu'elle vise : lue avec sa ligne (`.select('id').maybeSingle()`), la base rend la
        // ligne modifiée, ou rien — sans erreur — quand la policy l'écarte.
        let miseAJour = false
        let idVise: unknown = undefined
        Object.assign(chaine, {
          select: (_colonnes?: string, options?: { head?: boolean }) => { if (options?.head) faux.comptesEnTete.push(table); return chaine },
          update: (valeurs: unknown) => { faux.misesAJour.push({ table, valeurs }); miseAJour = true; return chaine },
          // Le cadrage par dossier n'est appliqué qu'aux natures, les seules lignes du jeu d'essai qui le
          // renseignent : une lecture des seules natures du dossier perdrait celles du cabinet, et avec elles le
          // véhicule du registre — le faux doit pouvoir le voir.
          // Le statut d'une pièce aussi : la validation lit à part les pièces validées et celles à valider. Et celui
          // d'un mouvement : la validation lit TOUT le relevé, et une lecture restreinte aux rapprochés lui cacherait
          // les mouvements à traiter.
          // Et la source d'une facture émise : les ventes facturées ne lisent que les factures SOURCES de leur vente
          // (lib/ventesFactureesLecture.ts) ; non appliqué, le filtre leur rendrait une facture d'avant la bascule, que la
          // lecture juge étrangère à ce qu'elle a demandé.
          // Les tables des ventes facturées, entières : chacune rend ses lignes du dossier, et celles d'un autre dossier
          // ferment la lecture (lib/ventesFactureesLecture.ts). Les lignes d'une facture n'ont pas de dossier : la base les
          // filtre par leur facture (`factures_emises!inner`), et le faux aussi.
          eq: (colonne: string, valeur: unknown) => {
            if (table === 'natures_immobilisation' || (['pieces', 'lignes_bancaires'].includes(table) && colonne === 'statut')
              || ['factures_emises', 'encaissements_factures', 'encaissements_factures_taux'].includes(table)) {
              predicats.push(predicatEq(colonne, valeur))
            } else if (table === 'facture_lignes' && colonne.startsWith('factures_emises.')) {
              const champ = colonne.slice('factures_emises.'.length)
              predicats.push((l) => (faux.parTable.factures_emises ?? []).some((f) =>
                (f as Record<string, unknown>).id === l.facture_id && (f as Record<string, unknown>)[champ] === valeur))
            }
            if (colonne === 'id') idVise = valeur
            return chaine
          },
          not: (colonne: string, operateur: string, valeur: unknown) => { predicats.push(predicatNot(colonne, operateur, valeur)); return chaine },
          // Les ventes facturées lisent les factures validées ET reprises (A8c : `.in('statut', etatsDesVentes())`) : le faux
          // applique ce filtre comme la base, une facture reprise d'un autre état écartée.
          in: (colonne: string, valeurs: readonly unknown[]) => { predicats.push(predicatIn(colonne, valeurs)); return chaine },
          or: (expression: string) => { predicats.push(predicatOr(expression)); return chaine },
          order: () => chaine,
          range: (d: number, f: number) => { debut = d; fin = f; return chaine },
          maybeSingle: () => {
            if (miseAJour) {
              const visee = (faux.parTable[table] ?? []).find((l) => (l as { id?: unknown }).id === idVise) as
                { id: unknown; dossier_id?: unknown } | undefined
              const laisse = visee != null && (table !== 'categories' || visee.dossier_id != null || faux.superAdminEnBase)
              return Promise.resolve({ data: laisse ? { id: visee.id } : null, error: null })
            }
            return Promise.resolve({ data: (faux.parTable[table] ?? [])[0] ?? null, error: null })
          },
          then: (suite: (r: { data: unknown[]; error: null; count: number }) => unknown) => {
            const reponse = () => {
              const toutes = filtrer(faux.parTable[table] ?? [], predicats)
              const muet = faux.muetApresParTable[table]
              const borne = muet == null ? toutes.length : Math.min(toutes.length, muet)
              return {
                data: toutes.slice(debut, Math.min(debut + (fin - debut + 1), borne)),
                error: null,
                count: toutes.length,
              }
            }
            const attente = faux.attentes[table]
            return (attente ? attente.then(reponse) : Promise.resolve(reponse())).then(suite)
          },
        })
        return chaine
      },
    },
  }
})

// `remplir2035` importe `pdfjs-dist/...?url`, qui touche au navigateur DÈS L'IMPORT : le module
// entier fait échouer le montage sous jsdom. Même famille que `pdfText.ts`, dont CLAUDE.md dit déjà
// qu'une dépendance navigateur doit vivre à part. La doublure est honnête : elle ne dessine rien et
// RETIENT les cases reçues — c'est ce que l'écran envoie au formulaire qui est en cause, pas le
// dessin, que `gabarit2035.test.ts` éprouve sur le vrai PDF.
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ estChef: faux.estChef, isSuperAdmin: faux.superAdmin }) }))

// Les préalables passent par typo() : les espaces insécables qu'elle pose se ramènent ici à des espaces simples.
const sansInsecables = (el: Element) => (el.textContent ?? '').replace(/[\u00a0\u202f]/g, ' ')
const TRESORERIE = { mode: 'tresorerie', compteNotesDeFrais: '108000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT } as const
const HUIT_CLES = ['id', 'journal', 'numero', 'piece_ref', 'piece_date', 'compte_lib', 'comp_aux_num', 'comp_aux_lib']
const ENGAGEMENT = { mode: 'engagement', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT } as const

vi.mock('../../lib/saisies2035E', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../lib/saisies2035E')>()
  const module = { ...original }
  Object.defineProperty(module, 'SAISIES_2035E_EXPORTEES', { get: () => faux.saisies2035E, enumerable: true })
  return module
})

vi.mock('../../lib/remplir2035', () => ({
  remplir2035: (
    valeurs: Map<string, number>,
    entete: unknown,
    annexe: { valeurs: ReadonlyMap<string, number | null>; aSaisir: readonly string[]; cadre: unknown; entete: Record<string, unknown> } | null,
    annee: number,
    cadre7: unknown,
    cadre1: unknown,
  ) => {
    if (faux.echec2035) return Promise.reject(new Error('gabarit introuvable'))
    faux.exercicesRemplis.push(annee)
    faux.cadres7.push(cadre7)
    faux.cadres1.push(cadre1)
    faux.remplies.push(valeurs)
    faux.entetes.push(entete)
    faux.annexes.push(annexe)
    return Promise.resolve({
      pdf: new Uint8Array(), codesSansAncrage: faux.codesSansAncrage, codesSansAncrage2035E: [],
      vehiculesSansLigne: faux.vehiculesSansLigne, cadre7Repere: faux.cadre7Repere, ligne23Reperee: true,
    })
  },
}))

vi.mock('../../lib/modeles2035SD', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../lib/modeles2035SD')>()
  const module = { ...original }
  Object.defineProperty(module, 'FORMULAIRE_2035_SD_OFFERT', { get: () => faux.formulaire2035SDOffert, enumerable: true })
  return module
})

// La 2035-SD importe pdf.js comme la 2035 : sa doublure retient ce que l'écran lui envoie ; le dessin est éprouvé sur le vrai
// formulaire par gabarit2035SD.test.ts et remplir2035SD.test.ts.
// Le début d'activité de l'onglet Cotisations, que la 2035-SD lit au clic (2035SD-Q1) : sa lecture, telle que le test la pose.
vi.mock('../../lib/parametresDesCotisationsLecture', () => ({
  lireLesParametresDesCotisations: async (dossierId: string) => faux.debutActivite === undefined
    ? { dossierId, etat: 'incomplets', motif: 'lecture refusée' }
    : { dossierId, etat: 'lus', debutActivite: faux.debutActivite, parExercice: new Map() },
}))

vi.mock('../../lib/professionDeLExerciceLecture', () => ({
  lireLaProfessionDeLExercice: async () => faux.profession === undefined
    ? { etat: 'illisible', motif: 'lecture refusée' }
    : { etat: 'lue', profession: faux.profession },
}))

vi.mock('../../lib/remplir2035SD', () => ({
  remplir2035SD: async (declaration: (typeof faux.declarations2035SD)[number], entete: Record<string, unknown>) => {
    faux.declarations2035SD.push(declaration)
    faux.entetes2035SD.push(entete)
    if (faux.attente2035SD) await faux.attente2035SD
    return { pdf: new Uint8Array(), libellesSansAncrage: [], etatsAnnexes: 0 }
  },
}))

const CATEGORIE = {
  id: 'cat-achats', dossier_id: null, code: 'achats_fournisseurs', libelle: 'Achats',
  ordre: 1, compte_comptable: '606100', poste_2035: 'Achats',
}

const PIECE = {
  id: 'p1', dossier_id: 'dossier-de-test', nom_fichier: 'facture.pdf', statut: 'validee',
  part_personnelle_centimes: null, type_piece: 'achat', date_piece: '2025-03-10', montant_ht: null, montant_tva: null,
  montant_ttc: 120, tiers: 'FOURNISSEUR', categorie_id: 'cat-achats',
  created_at: '2025-03-10T09:00:00Z',
}

function cotisation(id: string, o: Record<string, unknown> = {}) {
  return {
    id, dossier_id: 'dossier-de-test', organisme: 'URSSAF', echeance: '2025-03-05',
    montant_appele: 300, montant_verse: 300, montant_csg_crds: null,
    previsionnel: false, document_id: null, created_at: '2025-03-05T09:00:00Z', paiement_personnel_le: null, ...o,
  }
}

// TYPÉ sans `as` — et son `piece_id` était INFIDÈLE : nul, alors qu'une immobilisation naît toujours
// d'une pièce validée (`ImmobilisationsTab` n'a qu'un chemin de création). C'était inerte tant que
// rien ne lisait ce lien ; depuis `immobilisationsSansJustificatif`, les deux tests de la réserve
// prorata afficheraient AUSSI la carte « Amortissement(s) sans justificatif ».
function immobilisation(o: Partial<Immobilisation> = {}): Immobilisation {
  return {
    id: 'i1', dossier_id: 'dossier-de-test', piece_id: 'p1', nature_id: null,
    libelle: 'Ordinateur', valeur: 12000, date_acquisition: '2025-01-01', date_mise_en_service: null, duree_annees: 5,
    created_at: '2025-01-01T09:00:00Z', ...o,
  }
}

function poser(
  muet: Record<string, number> = {},
  immos: Immobilisation[] = [],
  cotis: Record<string, unknown>[] = [cotisation('c1'), cotisation('c2')],
) {
  faux.muetApresParTable = muet
  faux.codesSansAncrage = []
  faux.attentes = {}
  faux.misesAJour = []
  faux.superAdmin = true
  faux.superAdminEnBase = true
  faux.parTable = {
    categories: [CATEGORIE],
    pieces: [PIECE],
    immobilisations: immos,
    cotisations_declarees: cotis,
    vehicules: [],
    lignes_bancaires: [],
    dossiers: [{ nom: 'Dossier de test', libelle_naf: 'Infirmier', siret: '12345678901234' }],
  }
}

// `ventesParLesFactures` : le réglage du dossier. Un dossier qui compte une facture source a basculé — la base l'impose — :
// les tests des ventes facturées le montent basculé.
function monter(annee = 2025, assujettiTva = true, ventesParLesFactures = false) {
  return render(
    <ContexteDossier annee={annee}>
      <ClotureTab codeNaf={null} statutTva={null} dossierId="dossier-de-test" assujettiTva={assujettiTva} periodiciteTva="trimestrielle" ventesParLesFactures={ventesParLesFactures} modele={TRESORERIE} />
    </ContexteDossier>,
  )
}

// L'EXERCICE D'UNE PIÈCE EST CELUI DE SON PAIEMENT (CGI, art. 93 : recettes encaissées, dépenses
// payées). Le moteur est testé à part (declaration2035.test.ts) ; ce qui se joue ici est le CÂBLAGE —
// que l'écran LISE les paiements, les passe au moteur, compte la pièce dans l'exercice où elle a été
// réglée, et DISE celles qu'il compte à leur date de facture faute de paiement rapproché.
describe("ClotureTab — l'exercice du paiement", () => {
  const FACTURE_DE_DECEMBRE = { ...PIECE, date_piece: '2025-12-20' }
  const REGLEE_EN_JANVIER = {
    id: 'l1', dossier_id: 'dossier-de-test', date: '2026-01-05', libelle: 'PRLV FOURNISSEUR', montant: -120,
    statut: 'rapprochee', piece_id: 'p1', cotisation_id: null, prelevement_personnel: false,
    source_fichier: null, libelle_brut: null, created_at: '2026-01-06T09:00:00Z',
  }
  const TITRE = /Pièces comptées à leur date de facture/

  function poserDecembre(payee: boolean) {
    poser()
    faux.parTable.pieces = [FACTURE_DE_DECEMBRE]
    faux.parTable.lignes_bancaires = payee ? [REGLEE_EN_JANVIER] : []
  }

  it("compte une facture de décembre réglée en janvier dans l'exercice du paiement", async () => {
    // 2025 ne garde que ses deux échéances de cotisation (600 €) ; les 120 € de la facture partent
    // en 2026, l'année où ils ont quitté le compte.
    poserDecembre(true)
    const en2025 = monter(2025)
    const titre2025 = await screen.findByText(/Report sur la déclaration des revenus 2025/)
    within(titre2025.parentElement!).getByText(/Déficit de 600 € : case 5QE/)
    en2025.unmount()

    monter(2026)
    const titre2026 = await screen.findByText(/Report sur la déclaration des revenus 2026/)
    within(titre2026.parentElement!).getByText(/Déficit de 120 € : case 5QE/)
  })

  it('dit la pièce comptée à sa date de facture faute de paiement rapproché', async () => {
    poserDecembre(false)
    monter(2025)

    const titre = await screen.findByText(/Pièces comptées à leur date de facture \(1\)/)
    const carte = within(titre.closest('.card')!)
    carte.getByText('FOURNISSEUR')
    carte.getByText('20/12/2025')
    carte.getByText(/^120,00\s€$/)
    // Et la facture reste comptée en 2025 : 600 de cotisations + 120 = 720.
    const report = await screen.findByText(/Report sur la déclaration des revenus 2025/)
    within(report.parentElement!).getByText(/Déficit de 720 € : case 5QE/)
  })

  // MVPD7-Q4 : la carte rappelle le geste qui la lève avant la validation — le relevé de janvier suivant, importé et rapproché —,
  // et celui des échéances payées depuis le compte personnel, que la validation fige ensuite.
  it('rappelle d’importer et de rapprocher le relevé de janvier suivant, et de déclarer les paiements personnels, avant de valider', async () => {
    poserDecembre(false)
    monter(2025)
    const carte = (await screen.findByText(/Pièces comptées à leur date de facture \(1\)/)).closest('.card') as HTMLElement
    const texte = carte.textContent!.replace(/\s+/g, ' ')
    expect(texte).toContain("Une pièce payée après le 31 décembre compte à la date de son paiement, dans l'exercice suivant : importer et "
      + 'rapprocher le relevé de janvier 2026 avant de valider 2025.')
    expect(texte).toContain("Tant que son paiement n'est pas rapproché, elle compte ici à sa date de facture, et retient la validation.")
    expect(texte).toContain("déclarer dans l'onglet Cotisations le paiement depuis le compte personnel d'une échéance de 2025 avant la "
      + 'validation, qui fige ensuite l’échéance à sa date.')
  })

  // LE DOUBLON PROBABLE (relecture du 04/11/2026, D1) : le PDF compté à sa date de facture est souvent celui dont la photo, elle,
  // a été rapprochée — la même charge comptée deux fois. La carte le dit, et la ligne nomme l'autre pièce. Données FICTIVES.
  it('marque la pièce comptée à sa date de facture qu’une autre pièce double probablement, et nomme l’autre', async () => {
    poserDecembre(false)
    faux.parTable.pieces = [
      FACTURE_DE_DECEMBRE,
      { ...PIECE, id: 'p2', nom_fichier: 'IMG_3001.jpg', tiers: null, date_piece: '2025-12-22' },
    ]
    faux.parTable.lignes_bancaires = [{ ...REGLEE_EN_JANVIER, date: '2025-12-23', piece_id: 'p2' }]
    monter(2025)
    const carte = (await screen.findByText(/Pièces comptées à leur date de facture \(1\)/)).closest('.card') as HTMLElement
    const texte = carte.textContent!.replace(/\s+/g, ' ')
    expect(texte).toContain('Une de ces pièces a le montant, le fournisseur et presque la date d’une autre pièce')
    expect(texte).toContain('Doublon probable de « IMG_3001.jpg » (fournisseur non lu, 22/12/2025, 120,00 €)')
  })

  it('ne marque rien sans autre pièce qui la double', async () => {
    poserDecembre(false)
    monter(2025)
    const carte = (await screen.findByText(/Pièces comptées à leur date de facture \(1\)/)).closest('.card') as HTMLElement
    expect(within(carte).queryAllByText('Doublon probable')).toHaveLength(0)
  })

  it('se tait sur une pièce dont le paiement est rapproché', async () => {
    // Garde SYMÉTRIQUE : sans lui, « l'écran dit la supposition » serait satisfait par un écran qui
    // la dit toujours — et une mise en garde permanente cesse d'être lue.
    poserDecembre(true)
    monter(2026)

    await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    expect(screen.queryAllByText(TITRE)).toHaveLength(0)
  })

  it("propose l'exercice du paiement quand toutes les années sont affichées", async () => {
    // La liste des exercices suivait `date_piece` : la facture de décembre n'y faisait apparaître que
    // 2025, et ses 120 € réglés en 2026 disparaissaient de la vue « toutes années ».
    poserDecembre(true)
    render(
      <ContexteDossier annee="toutes">
        <ClotureTab codeNaf={null} statutTva={null} dossierId="dossier-de-test" assujettiTva={true} periodiciteTva="trimestrielle" ventesParLesFactures={false} modele={TRESORERIE} />
      </ContexteDossier>,
    )

    await screen.findByText(/Report sur la déclaration des revenus 2026/)
    await screen.findByText(/Report sur la déclaration des revenus 2025/)
  })

  it('refuse de remplir le formulaire quand les PAIEMENTS sont lus en partie', async () => {
    // Tronquée, cette lecture ferait retomber sur leur date de facture des pièces payées une autre
    // année : une 2035 plausible, fausse et signée — le drapeau des cinq autres entrées la couvre.
    poserDecembre(true)
    faux.muetApresParTable = { lignes_bancaires: 0 }
    monter(2026)

    await screen.findByText(/n'a pas pu être lue en entier/)
    const bouton = await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    expect(bouton.hasAttribute('disabled')).toBe(true)
  })
})

// UNE ÉCHÉANCE DE COTISATION COMPTE À SON PRÉLÈVEMENT (lib/cotisationRapprochee.ts) : rapprochée d'un
// mouvement, elle compte l'année et pour le montant du relevé — ceux de son écriture au FEC. Ce qui se joue
// ici est le CÂBLAGE : que l'écran passe le relevé au calcul, et DISE les échéances comptées à leur date.
describe('ClotureTab — une échéance de cotisation compte à son prélèvement', () => {
  const PRELEVEE_EN_JANVIER = {
    id: 'l-urssaf', dossier_id: 'dossier-de-test', date: '2026-01-06', libelle: 'PRLV URSSAF', montant: -300,
    statut: 'rapprochee', piece_id: null, cotisation_id: 'c1', categorie_id: null, emprunt_id: null, ventilee: false,
    reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, prelevement_personnel: false, source_fichier: null, libelle_brut: null,
    created_at: '2026-01-07T09:00:00Z',
  }
  const TITRE = /Cotisations comptées à leur échéance/
  function poserDecembre(prelevee: boolean) {
    // La pièce d'achat de mars 2025 (120 €) reste, pour que 2025 ait toujours un résultat à reporter.
    poser({}, [], [cotisation('c1', { echeance: '2025-12-05', montant_appele: 300, montant_verse: null })])
    faux.parTable.lignes_bancaires = prelevee ? [PRELEVEE_EN_JANVIER] : []
  }

  it('compte une échéance de décembre prélevée en janvier dans l’exercice du prélèvement', async () => {
    poserDecembre(true)
    const en2025 = monter(2025)
    const titre2025 = await screen.findByText(/Report sur la déclaration des revenus 2025/)
    within(titre2025.parentElement!).getByText(/Déficit de 120 € : case 5QE/)
    en2025.unmount()

    monter(2026)
    const titre2026 = await screen.findByText(/Report sur la déclaration des revenus 2026/)
    within(titre2026.parentElement!).getByText(/Déficit de 300 € : case 5QE/)
  })

  it('sans prélèvement rapproché, elle compte à son échéance, et la carte le dit', async () => {
    poserDecembre(false)
    monter(2025)
    const titre = await screen.findByText(/Report sur la déclaration des revenus 2025/)
    within(titre.parentElement!).getByText(/Déficit de 420 € : case 5QE/)
    expect(screen.getByText('Cotisations comptées à leur échéance (1)')).toBeTruthy()
  })

  // D6 (relecture du 03/11/2026) : la carte dit le plus souvent vrai — un relevé pas encore importé — et ce qui la lève, avant la
  // validation de l'exercice, après laquelle l'échéance est figée.
  it('dit pourquoi l’échéance y est, et comment la dater à son paiement avant la validation', async () => {
    poserDecembre(false)
    monter(2025)
    const carte = (await screen.findByText('Cotisations comptées à leur échéance (1)')).closest('.card') as HTMLElement
    const texte = carte.querySelector('p')!.textContent!.replace(/\s+/g, ' ')
    expect(texte).toContain("Le plus souvent, c'est une échéance de décembre prélevée en janvier dont le relevé n'est pas encore importé")
    expect(texte).toContain("importer le relevé suivant, puis rapprocher l'échéance de son prélèvement, la comptera à la date de son paiement")
    expect(texte).toContain("Payée depuis le compte personnel, déclarer ce paiement dans l'onglet Cotisations")
    expect(texte).toContain("avant la validation de l'exercice : une fois validé, l'échéance est figée")
  })

  it('une échéance payée depuis le compte personnel compte à son paiement, et la carte se tait', async () => {
    // Décembre 2025, payée de la poche de l'exploitant le 10 janvier 2026, sans aucun mouvement
    // (lib/cotisationPersonnelle.ts) : elle compte en 2026, à la date de son paiement — une lecture, pas une supposition.
    // Le CÂBLAGE de la carte (`compteeASonEcheance`) la tait ; réduit au seul mouvement, il la dirait comptée à son
    // échéance, dans l'exercice de son paiement.
    poser({}, [], [cotisation('c1', { echeance: '2025-12-05', montant_appele: 300, montant_verse: null, paiement_personnel_le: '2026-01-10' })])
    faux.parTable.lignes_bancaires = []
    const en2025 = monter(2025)
    const titre2025 = await screen.findByText(/Report sur la déclaration des revenus 2025/)
    within(titre2025.parentElement!).getByText(/Déficit de 120 € : case 5QE/)
    en2025.unmount()

    monter(2026)
    const titre2026 = await screen.findByText(/Report sur la déclaration des revenus 2026/)
    within(titre2026.parentElement!).getByText(/Déficit de 300 € : case 5QE/)
    expect(screen.queryAllByText(TITRE)).toHaveLength(0)
  })

  it('se tait sur une échéance prélevée', async () => {
    // Garde SYMÉTRIQUE : sans lui, « l'écran dit la supposition » serait satisfait par un écran qui la dit
    // toujours.
    poserDecembre(true)
    monter(2026)
    await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    expect(screen.queryAllByText(TITRE)).toHaveLength(0)
  })

  // ÉTAPE 2035S2 : la prévisionnelle qu'aucun prélèvement ne paie alors que le relevé couvre sa date se dit à part, en
  // attention — l'appel définitif l'a peut-être remplacée. Hors de la fenêtre du relevé, elle n'est que « comptée à son
  // échéance ».
  it('dit la prévisionnelle qu’aucun prélèvement ne paie dans la fenêtre du relevé, et se tait hors d’elle', async () => {
    const PREVUE = cotisation('prev', { echeance: '2025-03-20', montant_appele: 300, montant_verse: null, previsionnel: true })
    const mouvementLibre = (id: string, date: string) => ({ ...PRELEVEE_EN_JANVIER, id, date, statut: 'non_rapprochee', cotisation_id: null, montant: -5 })
    poser({}, [], [PREVUE])
    faux.parTable.lignes_bancaires = [mouvementLibre('m1', '2025-01-03'), mouvementLibre('m2', '2025-06-30')]
    const vue = monter(2025)
    const carte = within((await screen.findByText('Prévisionnelles qu’aucun prélèvement ne paie (1)')).closest('.card') as HTMLElement)
    expect(carte.getByText(/Prévisionnelle du 20\/03\/2025/).textContent?.replace(/\s/g, ' ')).toBe('Prévisionnelle du 20/03/2025 : 300,00 €')
    vue.unmount()

    // Le relevé s'arrête en février : rien ne dit qu'il aurait dû la payer.
    poser({}, [], [PREVUE])
    faux.parTable.lignes_bancaires = [mouvementLibre('m1', '2025-01-03'), mouvementLibre('m2', '2025-02-28')]
    const fevrier = monter(2025)
    await screen.findByText('Cotisations comptées à leur échéance (1)')
    expect(screen.queryAllByText(/Prévisionnelles qu’aucun prélèvement ne paie/)).toHaveLength(0)
    fevrier.unmount()

    // Le relevé lu en partie (deux mouvements sur trois, la fenêtre couvrant mars) : un prélèvement non lu la ferait paraître
    // impayée — la carte se tait.
    poser({ lignes_bancaires: 2 }, [], [PREVUE])
    faux.parTable.lignes_bancaires = [mouvementLibre('m1', '2025-01-03'), mouvementLibre('m2', '2025-06-30'), mouvementLibre('m3', '2025-07-15')]
    monter(2025)
    await screen.findByText('Cotisations comptées à leur échéance (1)')
    expect(screen.queryAllByText(/Prévisionnelles qu’aucun prélèvement ne paie/)).toHaveLength(0)
  })

  it('la carte ne liste que les échéances de l’exercice affiché, et dit les prévisionnelles', async () => {
    poser({}, [], [
      cotisation('c1', { echeance: '2025-12-05', montant_appele: 300, montant_verse: null, previsionnel: true }),
      cotisation('c2', { echeance: '2024-06-05', montant_appele: 200, montant_verse: null }),
    ])
    monter(2025)
    const carte = within((await screen.findByText('Cotisations comptées à leur échéance (1)')).closest('.card')!)
    carte.getByText('05/12/2025 (prévisionnelle)')
    // Replié en fiches sur téléphone : chaque cellule dit sa colonne.
    expect([...carte.getByText('05/12/2025 (prévisionnelle)').closest('tr')!.querySelectorAll('td')].map((c) => c.getAttribute('data-libelle'))).toEqual(['Exercice', 'Échéance', 'Montant compté'])
    expect(carte.queryByText(/05\/06\/2024/)).toBeNull()
  })

  it('la CSG-CRDS non saisie se signale dans l’exercice du prélèvement, pas dans celui de l’échéance', async () => {
    // L'échéance de décembre (sans CSG-CRDS saisie) prélevée en janvier compte en 2026 : c'est la 2035 de
    // 2026 qui la porte ligne 25, donc là qu'il faut dire que sa part non déductible n'est pas chiffrable.
    const CSG = /Cotisations dont la CSG-CRDS n’est pas saisie/
    poserDecembre(true)
    const en2026 = monter(2026)
    const titre = await screen.findByText(CSG)
    within(titre.closest('.card')!).getByText(/1 — part non déductible non chiffrable/)
    en2026.unmount()

    monter(2025)
    await screen.findByText(/Report sur la déclaration des revenus 2025/)
    expect(screen.queryAllByText(CSG)).toHaveLength(0)
  })

  it('propose l’exercice du prélèvement quand toutes les années sont affichées', async () => {
    poserDecembre(true)
    faux.parTable.pieces = []
    render(
      <ContexteDossier annee="toutes">
        <ClotureTab codeNaf={null} statutTva={null} dossierId="dossier-de-test" assujettiTva={true} periodiciteTva="trimestrielle" ventesParLesFactures={false} modele={TRESORERIE} />
      </ContexteDossier>,
    )
    await screen.findByText(/Report sur la déclaration des revenus 2026/)
    expect(screen.queryByText(/Report sur la déclaration des revenus 2025/)).toBeNull()
  })
})

// UN VIREMENT QUI RÈGLE PLUSIEURS PIÈCES (ligne 26) : chaque part est un paiement de sa pièce, et la 2035 la
// compte à la date du virement, comme un rapprochement simple. Le virement ne porte aucune pièce — elles sont
// dans ses parts, que l'écran doit LIRE : sans elles, les deux factures retomberaient sur leur date de facture.
describe("ClotureTab — l'exercice d'un virement qui règle plusieurs pièces", () => {
  const DECEMBRE_A = { ...PIECE, id: 'pa', tiers: 'ALPHA', date_piece: '2025-12-20', montant_ttc: 120 }
  const DECEMBRE_B = { ...PIECE, id: 'pb', tiers: 'BETA', date_piece: '2025-12-22', montant_ttc: 80 }
  const VIREMENT_DE_JANVIER = {
    id: 'l-g', dossier_id: 'dossier-de-test', date: '2026-01-05', libelle: 'VIR FOURNISSEURS', montant: -200,
    statut: 'rapprochee', piece_id: null, cotisation_id: null, reglement_groupe: true, prelevement_personnel: false,
    source_fichier: null, libelle_brut: null, created_at: '2026-01-06T09:00:00Z',
  }
  const PARTS = [
    { id: 'g1', dossier_id: 'dossier-de-test', ligne_bancaire_id: 'l-g', piece_id: 'pa', montant: -120, created_at: '2026-01-06T09:00:00Z' },
    { id: 'g2', dossier_id: 'dossier-de-test', ligne_bancaire_id: 'l-g', piece_id: 'pb', montant: -80, created_at: '2026-01-06T09:00:00Z' },
  ]

  function poserGroupe() {
    poser()
    faux.parTable.pieces = [DECEMBRE_A, DECEMBRE_B]
    faux.parTable.lignes_bancaires = [VIREMENT_DE_JANVIER]
    faux.parTable.reglements_groupes = PARTS
  }

  it("compte les deux factures dans l'exercice du virement, et ne les dit pas comptées à leur date de facture", async () => {
    poserGroupe()
    const en2025 = monter(2025)
    const titre2025 = await screen.findByText(/Report sur la déclaration des revenus 2025/)
    // 2025 ne garde que ses deux échéances de cotisation.
    within(titre2025.parentElement!).getByText(/Déficit de 600 € : case 5QE/)
    expect(screen.queryAllByText(/Pièces comptées à leur date de facture/)).toHaveLength(0)
    en2025.unmount()

    monter(2026)
    const titre2026 = await screen.findByText(/Report sur la déclaration des revenus 2026/)
    within(titre2026.parentElement!).getByText(/Déficit de 200 € : case 5QE/)
  })

  it('refuse de remplir le formulaire quand les parts sont lues en partie', async () => {
    poserGroupe()
    faux.muetApresParTable = { reglements_groupes: 1 }
    monter(2026)

    await screen.findByText(/n'a pas pu être lue en entier/)
    const bouton = await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    expect(bouton.hasAttribute('disabled')).toBe(true)
  })
})

describe('ClotureTab — le refus de remplir une 2035 sur une lecture partielle', () => {
  it('bloque le formulaire quand ce sont les COTISATIONS qui manquent, pas les pièces', async () => {
    // Les pièces sont lues en entier : un garde-fou qui ne regarde qu'elles laisse donc passer,
    // et la 2035 part avec une cotisation de moins — plausible, fausse, et signée.
    poser({ cotisations_declarees: 1 })
    monter()

    await screen.findByText(/n'a pas pu être lue en entier/)
    const bouton = await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    expect(bouton.hasAttribute('disabled')).toBe(true)
  })

  it('laisse remplir le formulaire quand les cinq collections sont lues en entier', async () => {
    poser()
    monter()

    const bouton = await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    expect(bouton.hasAttribute('disabled')).toBe(false)
    expect(screen.queryByText(/n'a pas pu être lue en entier/)).toBeNull()
    expect(screen.queryByText(/n’est pas encore publié/)).toBeNull()
  })

  // ÉTAPE 2035S6, 2035S-Q5 (B), tranchée le 02/11/2026 : l'exercice 2026 n'a pas son millésime (« REVENUS 2026 », millésime
  // 2027, pas publié). Le bouton est offert, l'avertissement se lit AVANT le clic, et le PDF part quand même.
  it('offre le PDF d’un exercice dont le millésime n’est pas dans l’application, avec son avertissement avant le clic', async () => {
    poser()
    faux.remplies = []
    monter(2026)
    const bouton = await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    expect(bouton.hasAttribute('disabled')).toBe(false)
    expect(screen.getByText(/^Le formulaire 2035 des revenus 2026 \(millésime 2027\) n’est pas encore publié : le PDF est rempli sur le millésime 2026/)).toBeTruthy()
    await act(async () => { fireEvent.click(bouton) })
    await waitFor(() => expect(faux.remplies).toHaveLength(1))
  })

  // LES CASES DÉDUITES DU CADRE 1 (conception 66, § 9) : le câblage — le statut de TVA du dossier, son mode et le registre lu
  // arrivent au PDF. Le calcul est éprouvé par casesDeduites2035.test.ts, le dessin par remplir2035Cadre1.test.ts.
  it('passe au PDF AK, la tenue que dit le statut de TVA et DA, le total de la colonne 4 du registre', async () => {
    poser({}, [immobilisation(), immobilisation({ id: 'i2', libelle: 'Fauteuil', valeur: 1500.4, date_acquisition: '2025-06-01' }),
      immobilisation({ id: 'i3', libelle: 'Acquis après', valeur: 999, date_acquisition: '2026-01-02' })])
    faux.remplies = []
    faux.cadres1 = []
    render(
      <ContexteDossier annee={2025}>
        <ClotureTab codeNaf={null} statutTva="franchise" dossierId="dossier-de-test" assujettiTva={false} periodiciteTva="trimestrielle" ventesParLesFactures={false} modele={TRESORERIE} />
      </ContexteDossier>,
    )
    const bouton = await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    await act(async () => { fireEvent.click(bouton) })
    await waitFor(() => expect(faux.remplies).toHaveLength(1))
    // 12 000 + 1 500,40 arrondi à l'euro ligne par ligne (la règle de la colonne 4) ; le bien acquis en 2026 n'en est pas.
    expect(faux.cadres1).toEqual([{ recettesDepenses: true, comptabiliteTenue: 'non_assujetti', montantDesImmobilisations: 13500, codeDuPraticien: null, dureeDeLaPeriode: null }])
  })

  // NOT-061 et NOT-060 (comparaison n° 8) : la profession du volet social et le début d'activité, lus au clic, arrivent au cadre.
  it('passe au PDF le code C3 d’un médecin de secteur 2 et AJ « à saisir » l’année d’un début en cours d’année, et le dit', async () => {
    poser({}, [])
    faux.cadres1 = []
    faux.profession = 'medecin_secteur_2'
    faux.debutActivite = '2025-03-15'
    // jsdom n'a ni `createObjectURL` ni navigation : le téléchargement lui-même n'est pas en cause.
    URL.createObjectURL = () => 'blob:formulaire'
    URL.revokeObjectURL = () => {}
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    try {
      render(
        <ContexteDossier annee={2025}>
          <ClotureTab codeNaf={null} statutTva="exonere" dossierId="dossier-de-test" assujettiTva={false} periodiciteTva="trimestrielle" ventesParLesFactures={false} modele={TRESORERIE} />
        </ContexteDossier>,
      )
      const bouton = await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
      await act(async () => { fireEvent.click(bouton) })
      await waitFor(() => expect(faux.cadres1).toHaveLength(1))
      expect(faux.cadres1[0]).toMatchObject({ codeDuPraticien: 'C3', dureeDeLaPeriode: 'a_saisir' })
      // L'écran pose des espaces insécables devant la ponctuation haute et dans les guillemets : le texte se compare ramené aux espaces.
      const texte = () => (document.body.textContent ?? '').replace(/\u00a0/g, ' ')
      await waitFor(() => expect(texte()).toContain('Case AJ « à saisir » sur la 2035-A'))
      // Le secteur 1 : C1 ou C2, que l'application ne départage pas.
      faux.profession = 'medecin_secteur_1'
      faux.debutActivite = '2019-09-01'
      await act(async () => { fireEvent.click(bouton) })
      await waitFor(() => expect(faux.cadres1).toHaveLength(2))
      expect(faux.cadres1[1]).toMatchObject({ codeDuPraticien: 'a_saisir', dureeDeLaPeriode: null })
      await waitFor(() => expect(texte()).toContain('Code du praticien médical « à saisir »'))
    } finally {
      faux.profession = null
      faux.debutActivite = null
      vi.restoreAllMocks()
    }
  })
})

// LA DOTATION DE LA CASE CH EST CELLE DE LA RÈGLE FISCALE (ligne 26.6, étape b).
//
// Jusqu'au 01/10/2026 elle partait en entier dès l'année d'acquisition, sous une carte qui disait de reprendre
// la première annuité. Le moteur compte désormais prorata temporis depuis la mise en service
// (lib/amortissements.ts, testé à part) ; ce qui se joue ici est le CÂBLAGE — que la case CH du formulaire
// porte ce calcul, et que la carte de réserve, devenue sans objet, ne soit plus là pour dire le contraire.
describe('ClotureTab — la dotation aux amortissements de la case CH', () => {
  // La ligne d'une case du formulaire : son code, puis son montant.
  async function montantDeLaCase(code: string) {
    await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    const ligne = screen.getAllByText(code).map((c) => c.closest('tr')!).find((tr) => tr.querySelector('td')?.textContent === code)!
    return ligne.querySelectorAll('td')[ligne.querySelectorAll('td').length - 1].textContent
  }

  it('compte six mois pour un bien acquis le 1er juillet', async () => {
    poser({}, [immobilisation({ date_acquisition: '2025-07-01' })])
    monter()

    expect(await montantDeLaCase('CH')).toMatch(/^1\s200,00\s€$/)
    expect(screen.queryAllByText(/Première annuité d’amortissement à reprendre/)).toHaveLength(0)
  })

  it('part de la mise en service quand elle est saisie', async () => {
    poser({}, [immobilisation({ date_acquisition: '2025-01-01', date_mise_en_service: '2025-07-01' })])
    monter()

    expect(await montantDeLaCase('CH')).toMatch(/^1\s200,00\s€$/)
  })

  it('compte une annuité pleine pour un bien acquis le 1er janvier', async () => {
    // Garde SYMÉTRIQUE : sans lui, « la dotation est proratisée » serait satisfait par un écran qui
    // raboterait aussi l'année pleine.
    poser({}, [immobilisation()])
    monter()

    expect(await montantDeLaCase('CH')).toMatch(/^2\s400,00\s€$/)
  })
})

// LA FACTURE D'UN BIEN NE DÉPEND PLUS DE SA CATÉGORIE (ligne 26.6, étape b) : la 2035 l'écarte, le bien y
// compte par sa dotation, et son acquisition s'écrit sur le compte de sa nature. « Pièces validées sans
// catégorie » dirait d'elle qu'elle ne compte nulle part, ce qui serait faux deux fois.
// UN POSTE QU'AUCUNE CASE NE PORTE SE CORRIGE DEPUIS SA CARTE. Aucun autre écran ne modifie un poste déjà renseigné, et
// la validation refuse l'exercice tant qu'il en reste un : sans ce formulaire, le refus serait sans issue — et la carte
// envoyait corriger le poste dans « Postes manquants », qui ne montre que les catégories qui n'en ont pas.
describe('ClotureTab — un poste qu’aucune case ne porte', () => {
  function poserPosteSansCase() {
    poser()
    faux.parTable.categories = [{ ...CATEGORIE, poste_2035: 'eau_gaz_electricite' }]
  }

  it('se corrige depuis la carte, avec un libellé du formulaire', async () => {
    poserPosteSansCase()
    monter()
    const champ = await screen.findByLabelText('Nouveau poste de la catégorie Achats')
    const carte = champ.closest('.card') as HTMLElement
    expect(within(carte).queryByText(/Postes manquants/)).toBeNull()
    const bouton = within(carte).getByRole('button', { name: 'Enregistrer' }) as HTMLButtonElement
    expect(bouton.disabled).toBe(true)
    fireEvent.change(champ, { target: { value: '  Achats ' } })
    await act(async () => { bouton.click() })
    expect(faux.misesAJour).toContainEqual({ table: 'categories', valeurs: { poste_2035: 'Achats' } })
  })

  it('dit le libellé du poste quand le dépôt le connaît, et le code tel quel sinon', async () => {
    poser()
    faux.parTable.categories = [{ ...CATEGORIE, poste_2035: 'achats_fournisseurs' }]
    monter()
    const titre = await screen.findByRole('heading', { name: 'Postes sans case du formulaire (1)' })
    const carte = titre.closest('.card') as HTMLElement
    const lignes = within(carte).getAllByRole('row').map((r) => r.textContent ?? '')
    expect(lignes.some((l) => l.startsWith('Achats'))).toBe(true)
    expect(carte.textContent).not.toContain('achats_fournisseurs')
  })

  // La catégorie a une suggestion (« Achats ») : enregistrer sans rien taper l'écrirait à la place d'un choix.
  it('n’enregistre ni le poste actuel ni une suggestion tant que rien n’est tapé', async () => {
    poserPosteSansCase()
    monter()
    const champ = await screen.findByLabelText('Nouveau poste de la catégorie Achats')
    await act(async () => { (within(champ.closest('.card') as HTMLElement).getByRole('button', { name: 'Enregistrer' }) as HTMLButtonElement).click() })
    expect(faux.misesAJour).toEqual([])
  })

  it('propose les libellés du formulaire, sans ceux que le moteur calcule', async () => {
    poserPosteSansCase()
    monter()
    await screen.findByLabelText('Nouveau poste de la catégorie Achats')
    const options = [...document.querySelectorAll('#postes-du-formulaire option')].map((o) => o.getAttribute('value'))
    expect(options).toContain('Loyers et charges locatives')
    expect(options).not.toContain('Dotation aux amortissements')
  })

  it('la validation de l’exercice le refuse, en renvoyant à la carte', async () => {
    poserPosteSansCase()
    monter()
    expect(await screen.findByText(/qu'aucune case du formulaire ne porte/)).toBeTruthy()
  })

  // « Honoraires » n'a pas de case, à dessein : recette ligne 1 chez le praticien, dépense ligne 21 chez qui les paie. Les
  // deux lignes de la déclaration se disent, et chaque catégorie se corrige à part.
  it('dit le même libellé porté par une recette et par une dépense, et offre de corriger chaque catégorie', async () => {
    poser()
    faux.parTable.categories = [
      { ...CATEGORIE, poste_2035: 'Honoraires' },
      { ...CATEGORIE, id: 'cat-recettes', code: 'ventes_prestations', libelle: 'Honoraires encaissés', compte_comptable: '706000', poste_2035: 'Honoraires' },
    ]
    faux.parTable.pieces = [PIECE, { ...PIECE, id: 'p2', type_piece: 'vente', categorie_id: 'cat-recettes', montant_ttc: 500 }]
    monter()
    expect(await screen.findByRole('heading', { name: 'Postes sans case du formulaire (2)' })).toBeTruthy()
    expect(screen.getByLabelText('Nouveau poste de la catégorie Achats')).toBeTruthy()
    expect(screen.getByLabelText('Nouveau poste de la catégorie Honoraires encaissés')).toBeTruthy()
  })

  // Une vente rangée dans la catégorie des achats : sa ligne est du mauvais sens sous un poste JUSTE. Renommer « Achats »
  // ferait perdre leur case à toutes ses dépenses : c'est la pièce qui change de catégorie, et la carte la nomme.
  it('une vente rangée dans une catégorie de dépense se nomme, sans proposer de renommer la catégorie', async () => {
    poser()
    faux.parTable.pieces = [PIECE, { ...PIECE, id: 'p2', type_piece: 'vente', tiers: 'CLIENT EXEMPLE', montant_ttc: 500 }]
    const onNavigate = vi.fn()
    render(
      <ContexteDossier annee={2025}>
        <ClotureTab codeNaf={null} statutTva={null} dossierId="dossier-de-test" assujettiTva={true} periodiciteTva="trimestrielle" ventesParLesFactures={false} modele={TRESORERIE} onNavigate={onNavigate} />
      </ContexteDossier>,
    )
    const titre = await screen.findByRole('heading', { name: 'Postes sans case du formulaire (1)' })
    const carte = within(titre.closest('.card') as HTMLElement)
    expect(carte.queryByLabelText('Nouveau poste de la catégorie Achats')).toBeNull()
    carte.getByText(/Une pièce est rangée dans/)
    const ligne = within(carte.getByText('CLIENT EXEMPLE').closest('tr') as HTMLElement)
    ligne.getByText('Vente')
    ligne.getByText('Achats')
    await act(async () => { fireEvent.click(carte.getByRole('button', { name: 'Ouvrir les justificatifs' })) })
    expect(onNavigate).toHaveBeenCalledWith('pieces')
  })

  // Le cas inverse : une catégorie de RECETTE au libellé d'une dépense. C'est son poste qui est en cause — elle seule se
  // corrige, et aucune pièce n'est dite rangée à contresens.
  it('une catégorie de recette au libellé d’une dépense : c’est son poste qui se corrige', async () => {
    poser()
    faux.parTable.categories = [
      CATEGORIE,
      { ...CATEGORIE, id: 'cat-recettes', code: 'ventes_prestations', libelle: 'Honoraires encaissés', compte_comptable: '706000', poste_2035: 'Achats' },
    ]
    faux.parTable.pieces = [PIECE, { ...PIECE, id: 'p2', type_piece: 'vente', categorie_id: 'cat-recettes', tiers: 'CLIENT EXEMPLE', montant_ttc: 500 }]
    monter()
    const titre = await screen.findByRole('heading', { name: 'Postes sans case du formulaire (1)' })
    const carte = within(titre.closest('.card') as HTMLElement)
    carte.getByLabelText('Nouveau poste de la catégorie Honoraires encaissés')
    expect(carte.queryByLabelText('Nouveau poste de la catégorie Achats')).toBeNull()
    expect(carte.queryByText(/rangées? dans/)).toBeNull()
  })

  // Le garde symétrique : un poste du formulaire n'ouvre ni la carte ni le refus.
  it('se tait sur un poste du formulaire', async () => {
    poser()
    monter()
    await screen.findByText(/Exercice 2025/)
    expect(screen.queryByLabelText('Nouveau poste de la catégorie Achats')).toBeNull()
    expect(screen.queryByText(/qu'aucune case du formulaire ne porte/)).toBeNull()
  })
})

// LE POSTE D'UNE CATÉGORIE COMMUNE À TOUS LES CABINETS (`dossier_id` nul) ne se règle que par le super-administrateur : sa
// policy écarte la ligne pour tout autre, sans lever, et « Enregistrer » se perdait sans un mot — éprouvé en base par
// supabase/essais/categoriesCommunes.sql. Les deux cartes le disent avant le clic, et vérifient après le clic la ligne
// que la base a rendue. CATEGORIE, la catégorie du jeu, est commune.
describe('ClotureTab — le poste d’une catégorie commune à tous les cabinets', () => {
  const PHRASE = 'Catégorie commune à tous les cabinets : seul l’administrateur de l’application en règle le poste.'

  it('« Postes manquants » ne l’offre pas à qui n’est pas super-administrateur, et dit pourquoi', async () => {
    poser()
    faux.parTable.categories = [{ ...CATEGORIE, poste_2035: null }]
    faux.superAdmin = false
    faux.superAdminEnBase = false
    monter()
    const carte = within((await screen.findByText('Postes manquants')).closest('.card') as HTMLElement)
    carte.getByText(PHRASE)
    expect(carte.queryByPlaceholderText(/ex\. Achats/)).toBeNull()
    expect(carte.queryByRole('button', { name: 'Enregistrer' })).toBeNull()
  })

  it('« Postes sans case » ne l’offre pas non plus, et la validation renvoie à une carte qui dit pourquoi', async () => {
    poser()
    faux.parTable.categories = [{ ...CATEGORIE, poste_2035: 'eau_gaz_electricite' }]
    faux.superAdmin = false
    faux.superAdminEnBase = false
    monter()
    const titre = await screen.findByRole('heading', { name: 'Postes sans case du formulaire (1)' })
    const carte = within(titre.closest('.card') as HTMLElement)
    carte.getByText(PHRASE)
    expect(carte.queryByLabelText('Nouveau poste de la catégorie Achats')).toBeNull()
    expect(carte.queryByRole('button', { name: 'Enregistrer' })).toBeNull()
  })

  // Le garde symétrique : une catégorie du dossier se règle toujours, même par qui n'est pas super-administrateur.
  it('une catégorie du dossier se règle toujours', async () => {
    poser()
    faux.parTable.categories = [{ ...CATEGORIE, dossier_id: 'dossier-de-test', poste_2035: null }]
    faux.superAdmin = false
    faux.superAdminEnBase = false
    monter()
    const carte = within((await screen.findByText('Postes manquants')).closest('.card') as HTMLElement)
    fireEvent.change(carte.getByPlaceholderText(/ex\. Achats/), { target: { value: 'Achats' } })
    await act(async () => { carte.getByRole('button', { name: 'Enregistrer' }).click() })
    expect(faux.misesAJour).toEqual([{ table: 'categories', valeurs: { poste_2035: 'Achats' } }])
    expect(screen.queryByText(/Rien n’a été enregistré/)).toBeNull()
  })

  // L'écran croit encore au droit — perdu en cours de session — : la base écarte la ligne sans lever, et l'écran le dit.
  it('dit qu’une écriture dont la base ne rend aucune ligne n’a rien enregistré', async () => {
    poser()
    faux.parTable.categories = [{ ...CATEGORIE, poste_2035: null }]
    faux.superAdminEnBase = false
    monter()
    const carte = within((await screen.findByText('Postes manquants')).closest('.card') as HTMLElement)
    fireEvent.change(carte.getByPlaceholderText(/ex\. Achats/), { target: { value: 'Achats' } })
    await act(async () => { carte.getByRole('button', { name: 'Enregistrer' }).click() })
    expect(faux.misesAJour).toHaveLength(1)
    expect(await screen.findByText(/Rien n’a été enregistré : la base n’a modifié aucune catégorie/)).toBeTruthy()
  })
})

describe('ClotureTab — la facture d’un bien n’est pas une pièce sans catégorie', () => {
  it('ne la range pas parmi les pièces validées sans catégorie', async () => {
    poser({}, [immobilisation()])
    faux.parTable.pieces = [{ ...PIECE, categorie_id: null }]
    monter()
    await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    expect(screen.queryByText(/Pièces validées sans catégorie/)).toBeNull()
  })

  it('range toujours là une pièce sans catégorie qui n’est pas un bien', async () => {
    // Le garde symétrique : sans lui, le test ci-dessus serait satisfait par une carte qui ne dit plus rien.
    poser({}, [])
    faux.parTable.pieces = [{ ...PIECE, categorie_id: null }]
    monter()
    await screen.findByText(/Pièces validées sans catégorie/)
  })

  // La date de la pièce, au calendrier civil (parcours du banc, 01/12/2026) : la carte imprimait l'ISO de la base, « (2025-03-10) ».
  it('dit la date de la pièce sans catégorie au format jour/mois/année, jamais l’ISO de la base', async () => {
    poser({}, [])
    faux.parTable.pieces = [{ ...PIECE, categorie_id: null }]
    monter()
    const carte = (await screen.findByText(/Pièces validées sans catégorie/)).closest('.card') as HTMLElement
    expect(carte.textContent).toContain('(10/03/2025)')
    expect(carte.textContent).not.toContain('2025-03-10')
  })

  // Ni parmi les catégories à qui il manque un poste : la 2035 écarte la facture d'un bien, donc le poste de
  // sa catégorie ne décide de rien — la carte enverrait compléter un poste qui ne compte nulle part.
  it('ne réclame pas de poste pour la catégorie de la facture d’un bien', async () => {
    poser({}, [immobilisation()])
    faux.parTable.categories = [{ ...CATEGORIE, poste_2035: null }]
    monter()
    await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    expect(screen.queryByText('Postes manquants')).toBeNull()
  })

  it('réclame toujours le poste de la catégorie d’une pièce qui n’est pas un bien', async () => {
    poser({}, [])
    faux.parTable.categories = [{ ...CATEGORIE, poste_2035: null }]
    monter()
    await screen.findByText('Postes manquants')
  })
})

// CE QUI RESTE À SAISIR SUR LA CSG-CRDS, DIT SUR L'ÉCRAN QUI REMPLIT LE FORMULAIRE.
//
// Depuis le 22/09/2026 le moteur SORT la CSG-CRDS saisie de la ligne 25 et porte ses 6,8 points
// déductibles en case BV (ligne 14) — présentation relevée sur une 2035 réelle, BV remplie et case CC
// vide. Une cotisation ventilée n'a donc plus rien à signaler.
//
// Ce que cet écran garde, c'est le cas qu'aucun calcul ne peut rattraper : une cotisation dont
// `montant_csg_crds` n'est pas saisi reste portée en entier ligne 25. `partCsgNonDeductible` est
// juste et testée à part ; ici c'est le CÂBLAGE — que l'écran se taise quand il n'y a rien à dire, et
// parle quand la saisie manque.
describe('ClotureTab — ce qui reste à saisir sur la CSG-CRDS', () => {
  const TITRE = /Cotisations dont la CSG-CRDS n’est pas saisie/

  it('SE TAIT quand la ventilation est saisie — le moteur s’en charge', async () => {
    // Le code TEL QU'IL ÉTAIT criait ici : la carte listait « à réintégrer 290,00 € » alors que le
    // moteur retire désormais ces 290 € du résultat tout seul. Redire une chose déjà faite est la
    // mise en garde permanente que ce dépôt refuse.
    poser({}, [], [cotisation('c1', { montant_csg_crds: 970 })])
    monter()

    await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    expect(screen.queryAllByText(TITRE)).toHaveLength(0)
  })

  it('PARLE quand la saisie manque, et dit qu’il ne peut pas chiffrer', async () => {
    // Le cas de toute la production aujourd'hui : `montant_csg_crds` n'est renseigné nulle part.
    // Se taire reviendrait à dire « rien à réintégrer » — la famille des résultats vides qui
    // ressemblent à une réponse, appliquée cette fois à une saisie manquante.
    poser({}, [], [cotisation('c1'), cotisation('c2')])
    monter()

    const titre = await screen.findByText(TITRE)
    within(titre.closest('.card')!).getByText(/2 — part non déductible non chiffrable/)
  })

  it('montre ce qui EST ventilé sur un exercice où il reste des cotisations sans CSG', async () => {
    // L'assiette du tableau porte sur l'exercice entier : une cotisation ventilée et une autre sans
    // saisie coexistent, et les deux chiffres doivent se lire ensemble — sinon l'opérateur ne sait
    // pas ce qui a déjà été traité.
    poser({}, [], [cotisation('c1', { montant_csg_crds: 970 }), cotisation('c2')])
    monter()

    const titre = await screen.findByText(TITRE)
    const carte = within(titre.closest('.card')!)
    carte.getByText(/^970,00\s€$/)
    carte.getByText(/^680,00\s€$/)
    carte.getByText(/1 — part non déductible non chiffrable/)
  })

  it('se tait sur un exercice sans aucune cotisation', async () => {
    poser({}, [], [])
    monter()

    await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    expect(screen.queryAllByText(TITRE)).toHaveLength(0)
  })

  it('se tait quand toutes les cotisations sont ventilées à zéro de CSG', async () => {
    // LE garde symétrique, et le précédent ne suffisait PAS : un exercice sans cotisation rend
    // `null` de toute façon, donc « avertit toujours » y passait inaperçu. Un appel de retraite
    // sans ligne de CSG est un cas réel, et c'est lui qui distingue les deux.
    poser({}, [], [cotisation('c1', { montant_csg_crds: 0 })])
    monter()

    await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    expect(screen.queryAllByText(TITRE)).toHaveLength(0)
  })
})

describe('ClotureTab — la confirmation de clôture NOMME ses deux conséquences', () => {
  // UNE CONFIRMATION QUI N'EN NOMME QU'UNE LAISSE COCHER POUR L'UNE ET SUBIR L'AUTRE.
  //
  // La marque de clôture commandait déjà la purge du texte OCR des pièces sensibles (RGPD.md §8.3),
  // et son message le disait. Depuis le 22/09/2026 elle commande AUSSI l'arrêt des réclamations de
  // documents pour cet exercice, sur les trois écrans « ce qu'il reste à envoyer » — et c'est
  // précisément la conséquence qui fait venir cliquer ici. Le message ne la nommait pas.
  //
  // Aucun test de `src/lib` ne peut voir ça : `cloturerExercice` est juste, `resteAEnvoyer` est
  // juste, c'est la PHRASE de l'écran qui promet moins que le geste ne fait. Même garde que les
  // quatorze autres confirmations du projet (« et tous ses mouvements »).
  const DEUX_CONSEQUENCES = [/texte OCR/i, /cesse de réclamer|cesse de réclamer les documents/i]

  it('nomme la purge ET l’arrêt des réclamations', async () => {
    poser()
    const confirmations: string[] = []
    vi.spyOn(window, 'confirm').mockImplementation((m?: string) => { confirmations.push(m ?? ''); return false })
    monter()

    const bouton = await screen.findByRole('button', { name: /Clôturer l’exercice/ })
    bouton.click()

    expect(confirmations).toHaveLength(1)
    for (const attendu of DEUX_CONSEQUENCES) {
      expect(attendu.test(confirmations[0]), `la confirmation doit nommer ${attendu}`).toBe(true)
    }
    // Et l'année, sans quoi « cet exercice » ne désigne rien sur un écran qui en affiche plusieurs.
    expect(confirmations[0]).toMatch(/2025/)
    vi.restoreAllMocks()
  })

  it('DEMO9-Q2 (A) : un exercice déjà clôturé offre « Effacer les textes lus devenus inutiles », jamais « Rattraper la purge »', async () => {
    poser()
    faux.parTable.exercices_clotures = [{ dossier_id: 'dossier-de-test', annee: 2025 }]
    const confirmations: string[] = []
    vi.spyOn(window, 'confirm').mockImplementation((m?: string) => { confirmations.push(m ?? ''); return false })
    monter()

    const bouton = await screen.findByRole('button', { name: /Effacer les textes lus devenus inutiles/ })
    expect(screen.queryByText(/Rattraper la purge/)).toBeNull()
    expect(screen.getAllByText('exercice clôturé').length).toBeGreaterThan(0)
    bouton.click()
    expect(confirmations[0]).toMatch(/^Effacer le texte lu des pièces sensibles validées depuis la clôture de l'exercice 2025 \?/)
    vi.restoreAllMocks()
  })

  // Relecture adverse de la Clôture (12/12/2026) : la marque posée puis la purge refusée, ou la réponse perdue, laissaient le bouton
  // « Clôturer l’exercice » — et sa confirmation « irréversible » — sur un exercice déjà clôturé.
  it('une clôture qui échoue après sa marque relit les exercices clôturés', async () => {
    poser()
    clotureDuTest.echec = 'Exercice clôturé, mais la purge du texte OCR a échoué.'
    vi.spyOn(window, 'confirm').mockImplementation(() => true)
    monter()
    const bouton = await screen.findByRole('button', { name: /Clôturer l’exercice/ })
    await act(async () => { bouton.click() })
    expect(await screen.findByText(/Exercice clôturé, mais la purge du texte OCR a échoué/)).toBeTruthy()
    expect(await screen.findByRole('button', { name: /Effacer les textes lus devenus inutiles/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Clôturer l’exercice/ })).toBeNull()
    vi.restoreAllMocks()
  })

  it('NE CLÔTURE PAS quand la confirmation est refusée', async () => {
    // Garde symétrique : sans lui, « la confirmation nomme les deux » serait satisfait par un bouton
    // qui ne clôture JAMAIS — et la purge cesserait de fonctionner sans qu'un test tombe.
    poser()
    vi.spyOn(window, 'confirm').mockImplementation(() => false)
    monter()

    const bouton = await screen.findByRole('button', { name: /Clôturer l’exercice/ })
    bouton.click()

    // Le libellé du bouton bascule sur « Effacer les textes lus devenus inutiles » une fois l'exercice clôturé : qu'il
    // reste inchangé prouve qu'aucune clôture n'a eu lieu.
    expect(await screen.findByRole('button', { name: /Clôturer l’exercice/ })).toBeTruthy()
    expect(screen.queryAllByText(/clôturé —/)).toHaveLength(0)
    vi.restoreAllMocks()
  })
})

// das2#1 (relecture adverse du 01/01/2027) : un virement au remplaçant classé sur le relevé, sans pièce, que la 2035 porte en AC.
// L'état de la DAS2 de Clôture ne lisait que les pièces, et disait « rien à déclarer ».
describe('ClotureTab — la DAS2 compte ce que la 2035 compte sans pièce', () => {
  const RETRO = { id: 'cat-retro', dossier_id: null, code: 'retro', libelle: 'Rétrocessions', ordre: 2, compte_comptable: '622600', poste_2035: 'Honoraires rétrocédés' }
  const VIREMENT = {
    id: 'r1', dossier_id: 'dossier-de-test', date: '2025-03-05', libelle: 'VIR REMPLACANT', montant: -2500, statut: 'rapprochee',
    piece_id: null, categorie_id: 'cat-retro', cotisation_id: null, prelevement_personnel: false, source_fichier: null, libelle_brut: null,
    created_at: '2025-03-06T09:00:00Z',
  }

  it('le débit classé sous les rétrocessions est dit à part et compté, jamais « rien à déclarer »', async () => {
    poser()
    faux.parTable.categories = [CATEGORIE, RETRO]
    faux.parTable.pieces = [PIECE]
    faux.parTable.lignes_bancaires = [VIREMENT]
    monter(2025, false)
    const section = within(await screen.findByRole('region', { name: 'Honoraires versés (DAS2)' }))
    const liste = (await section.findByText(/^Classées sans pièce/)).parentElement!
    expect(within(liste).getByRole('listitem').textContent).toBe('Mouvement du relevé du 05/03/2025 — Rétrocessions — 2\u202f500,00\u00a0€')
    expect(section.queryByText(/rien à déclarer/)).toBeNull()
  })
})

// LA DOTATION D'UN BIEN SANS JUSTIFICATIF PART EN CASE CH D'UNE 2035 SIGNÉE.
// `immobilisations.piece_id` est en `ON DELETE SET NULL` : supprimer la pièce détache le bien sans
// un mot, et `calculerDeclaration2035` totalise la dotation sans regarder ce lien. La piste d'audit
// ne couvre pas les immobilisations — cet écran est le dernier qui puisse encore le dire.
// cloture-tab#2 (relecture du 26/12/2026) : les pièces à valider lues EN PARTIE ne se comptent pas comme lues en entier — ni la
// ligne de la DAS2 (DAS2-Q5 (B)), ni le doublon probable. Le témoin : lues en entier, la ligne de la DAS2 les compte.
describe('ClotureTab — les pièces à valider lues en partie', () => {
  const RETRO = { id: 'cat-retro', dossier_id: null, code: 'retro', libelle: 'Rétrocessions', ordre: 2, compte_comptable: '622600', poste_2035: 'Honoraires rétrocédés' }
  const aValider = (id: string) => ({ ...PIECE, id, statut: 'a_valider', categorie_id: 'cat-retro', nom_fichier: `${id}.pdf`, montant_ttc: 300 })
  function poserLesPiecesAValider(muet: Record<string, number>) {
    poser(muet)
    faux.parTable.categories = [CATEGORIE, RETRO]
    faux.parTable.pieces = [PIECE, aValider('av1'), aValider('av2')]
  }

  it('lues en entier, la ligne de la DAS2 les compte', async () => {
    poserLesPiecesAValider({})
    monter()
    expect((await screen.findByTestId('das2-a-valider')).textContent).toMatch(/^2 pièces à valider/)
  })

  it('lues en partie, la ligne de la DAS2 se tait', async () => {
    poserLesPiecesAValider({ pieces: 1 })
    monter()
    await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    expect(screen.queryByTestId('das2-a-valider')).toBeNull()
  })

  // Le doublon probable de la pièce comptée à sa date de facture : la pile à valider lue en partie, il ne se dit plus (une pile
  // amputée ne dit pas ses doublons) ; lue en entier, il se dit — le témoin.
  it('le doublon probable se dit sur une pile lue en entier, et se tait sur une pile lue en partie', async () => {
    const jumelle = { ...PIECE, id: 'av-jumelle', statut: 'a_valider', nom_fichier: 'photo.jpg' }
    poser({})
    faux.parTable.pieces = [PIECE, jumelle]
    const { unmount } = monter()
    expect((await screen.findAllByText('Doublon probable')).length).toBeGreaterThan(0)
    unmount()

    poser({ pieces: 1 })
    faux.parTable.pieces = [PIECE, jumelle, { ...jumelle, id: 'av-autre', nom_fichier: 'autre.pdf', montant_ttc: 9 }]
    monter()
    await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    expect(screen.queryAllByText('Doublon probable')).toHaveLength(0)
  })
})

describe('ClotureTab — un amortissement dont le justificatif a été supprimé', () => {
  const TITRE = /Amortissements sans justificatif/

  it('le dit avant de laisser déposer la déclaration', async () => {
    poser({}, [immobilisation({ piece_id: null })])
    monter()

    const titre = await screen.findByText(/Amortissements sans justificatif \(1\)/)
    const carte = within(titre.closest('.card')!)
    // La dotation RÉELLEMENT comptée cette année-là : 12 000 / 5.
    expect(carte.getByText(/2\s?400,00/)).toBeDefined()
  })

  // CADRÉ SUR L'EXERCICE, et c'est la moitié du correctif qui se raconte mal : un bien amorti
  // jusqu'en 2019 n'envoie plus rien en case CH de la 2035 de 2025. Le signaler ici serait crier au
  // loup sur le document qu'on signe — la Checklist, elle, le compte quand même, et c'est son rôle.
  it("ne signale pas un bien entièrement amorti avant l'exercice affiché", async () => {
    poser({}, [immobilisation({ piece_id: null, date_acquisition: '2015-01-01', duree_annees: 3 })])
    monter()

    await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    expect(screen.queryAllByText(TITRE)).toHaveLength(0)
  })

  // GARDE SYMÉTRIQUE : sans elle, « l'écran prévient » serait satisfait par un écran qui prévient
  // TOUJOURS, y compris sur un registre parfaitement rattaché.
  // Elle s'appuie sur le DÉFAUT de la fabrique, comme celle d'ImmobilisationsTab : c'est ce qui rend
  // la correction du `piece_id` infidèle gardée plutôt que seulement faite.
  it('se tait sur une immobilisation qui désigne bien sa pièce', async () => {
    poser({}, [immobilisation()])
    monter()

    await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    expect(screen.queryAllByText(TITRE)).toHaveLength(0)
  })

  // cloture-tab#1 (relecture du 26/12/2026) : un bien repris, acquis avant l'ouverture, n'a pas de pièce et ne se reconnaît qu'à
  // elle. Lue en entier, il ne se dit pas sans justificatif ; lue EN PARTIE, il ne s'y dit pas non plus — hier, chaque bien repris
  // y passait pour un justificatif supprimé, avec le conseil de le retirer du registre.
  it('se tait sur un bien repris, que l’ouverture soit lue en entier ou en partie', async () => {
    const repris = immobilisation({ piece_id: null, date_acquisition: '2024-01-01' })
    const ouvertures = [
      { id: 'an1', dossier_id: 'dossier-de-test', date: '2025-01-01', compte: '512000', compte_origine: '512000', libelle: 'Banque', sens: 'debit', montant: 1000, source_nom: 'balance.csv', source_empreinte: 'b'.repeat(64), ...A_NOUVEAU_NON_VALIDE, created_at: '2025-02-01T00:00:00Z' },
      { id: 'an2', dossier_id: 'dossier-de-test', date: '2025-01-01', compte: '101300', compte_origine: '101300', libelle: 'Capital', sens: 'credit', montant: 1000, source_nom: 'balance.csv', source_empreinte: 'b'.repeat(64), ...A_NOUVEAU_NON_VALIDE, created_at: '2025-02-01T00:00:00Z' },
    ]
    poser({}, [repris])
    faux.parTable.a_nouveaux = ouvertures
    const { unmount } = monter()
    await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    expect(screen.queryAllByText(TITRE)).toHaveLength(0)
    unmount()

    poser({ a_nouveaux: 0 }, [repris])
    faux.parTable.a_nouveaux = ouvertures
    monter()
    await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    expect(screen.queryAllByText(TITRE)).toHaveLength(0)
  })
})

// LE CADRE 8 DU 2035-B, ET OÙ LE REPORTER. Depuis les revenus 2025 la 2035 porte le revenu brut
// social (DC ou DD), base de l'Urssaf pour les cotisations et la CSG-CRDS, et la déclaration de
// revenus le reprend dans son volet social. `cases2035.test.ts` garde le CALCUL ; ici c'est ce que
// l'écran en fait — l'afficher, dire où le reporter, et l'envoyer au formulaire — et qu'il n'en
// dise rien sur un exercice dont le formulaire ne porte pas ce cadre.
describe('ClotureTab — le revenu brut social du cadre 8', () => {
  const CATEGORIE_RECETTES = {
    id: 'cat-recettes', dossier_id: null, code: 'ventes_prestations', libelle: 'Ventes / prestations',
    ordre: 2, compte_comptable: '706000', poste_2035: 'Recettes',
  }
  const RECETTE = {
    ...PIECE, id: 'p2', nom_fichier: 'releve-activite.pdf', type_piece: 'vente', date_piece: '2025-05-02',
    montant_ttc: 5000.4, tiers: 'CPAM', categorie_id: 'cat-recettes',
  }

  // 5 000,40 de recettes, 120,60 d'achats, 600 de cotisations (deux échéances de 300) : bénéfice
  // 4 279,80 au centime, revenu brut social 4 879,80. Les centimes sont choisis pour que le formulaire
  // DIFFÈRE du tableau : il imprime 5 000 et 121, donc un bénéfice de 4 279 et non 4 280.
  function poserUnBenefice() {
    poser()
    faux.parTable.categories = [CATEGORIE, CATEGORIE_RECETTES]
    faux.parTable.pieces = [{ ...PIECE, montant_ttc: 120.6 }, RECETTE]
  }

  it('affiche DD et dit où reporter le bénéfice et le revenu brut social, à l’euro du formulaire', async () => {
    poserUnBenefice()
    monter()

    const titre = await screen.findByText(/Report sur la déclaration des revenus 2025/)
    // Le tableau garde ses centimes, comme toutes les cases de l'écran…
    const ligneDD = screen.getByText('DD').closest('tr')!
    expect(within(ligneDD).getByText(/^4\s879,80\s€$/)).toBeDefined()

    // … le report donne ce que la liasse portera, donc ce que le cabinet retrouvera prérempli.
    const report = within(titre.parentElement!)
    report.getByText(/Bénéfice de 4\s279 € : case 5QC/)
    report.getByText(/Revenu brut social de 4\s879 € \(case DD\) : rubrique DSDE/)
    // Et ce qu'il ne faut PAS faire : l'Urssaf retranche elle-même ses 26 %.
    report.getByText(/abattement de 26 % : ne pas le retrancher/)
    expect(report.queryAllByText(/5QE|DSDG/)).toHaveLength(0)
  })

  // UN MONTANT NE SE COUPE PAS EN FIN DE LIGNE. `formaterMontant`, fait pour le PDF de la 2035 (pdf-lib n'écrit que du WinAnsi),
  // sépare les milliers par des espaces ORDINAIRES : « 4 279 » restait au bout d'une ligne et « € » passait à la suivante. Le report
  // écrit comme `formatMoney` — espace fine insécable entre les milliers, insécable avant l'euro —, mais à l'euro, comme le
  // formulaire. `getByText` ramène toute espace, insécable comprise, à une espace ordinaire : seul `textContent` voit la différence.
  it('écrit les montants du report avec des espaces insécables, pour qu’aucun ne se coupe en fin de ligne', async () => {
    poserUnBenefice()
    monter()

    const titre = await screen.findByText(/Report sur la déclaration des revenus 2025/)
    const [benefice, revenuBrutSocial] = within(titre.parentElement!).getAllByRole('listitem').map((li) => li.textContent)
    expect(benefice).toBe('Bénéfice de 4\u202f279\u00a0€ : case 5QC de la déclaration 2042-C-PRO (5RC pour le second déclarant).')
    expect(revenuBrutSocial).toMatch(/^Revenu brut social de 4\u202f879\u00a0€ \(case DD\) : rubrique DSDE du volet social \(DSDF pour le second déclarant\)\./)
  })

  it('sépare chaque millier par une insécable, pas le premier seulement', async () => {
    // Deux séparateurs : 1 234 567 € de recettes, 121 € d'achats et 600 € de cotisations au formulaire, donc 1 233 846 € de bénéfice.
    poser()
    faux.parTable.categories = [CATEGORIE, CATEGORIE_RECETTES]
    faux.parTable.pieces = [{ ...PIECE, montant_ttc: 120.6 }, { ...RECETTE, montant_ttc: 1_234_567.4 }]
    monter()

    const titre = await screen.findByText(/Report sur la déclaration des revenus 2025/)
    const [benefice] = within(titre.parentElement!).getAllByRole('listitem').map((li) => li.textContent)
    expect(benefice).toMatch(/^Bénéfice de 1\u202f233\u202f846\u00a0€ : case 5QC/)
  })

  it('écrit de même un déficit et un revenu brut social négatif, sans milliers à séparer', async () => {
    poser()
    monter()

    const titre = await screen.findByText(/Report sur la déclaration des revenus 2025/)
    const [deficit, revenuBrutSocial] = within(titre.parentElement!).getAllByRole('listitem').map((li) => li.textContent)
    expect(deficit).toBe('Déficit de 720\u00a0€ : case 5QE de la déclaration 2042-C-PRO (5RE pour le second déclarant).')
    expect(revenuBrutSocial).toMatch(/^Revenu brut social négatif de 120\u00a0€ \(case DC\) : rubrique DSDG/)
  })

  it('dit un revenu brut social négatif en DC, et le déficit en 5QE', async () => {
    // Le jeu par défaut n'a pas de recette : 720 de charges, dont 600 de cotisations. Déficit fiscal
    // 720, revenu brut social −120 — les cotisations reviennent dans l'assiette sociale.
    poser()
    monter()

    const titre = await screen.findByText(/Report sur la déclaration des revenus 2025/)
    const report = within(titre.parentElement!)
    report.getByText(/Déficit de 720 € : case 5QE/)
    report.getByText(/Revenu brut social négatif de 120 € \(case DC\) : rubrique DSDG/)
    expect(report.queryAllByText(/5QC|DSDE/)).toHaveLength(0)
  })

  it('envoie le cadre 8 au formulaire, recalculé sur les cases arrondies de l’exercice', async () => {
    poserUnBenefice()
    faux.remplies = []
    faux.exercicesRemplis = []
    // jsdom n'a ni `createObjectURL` ni navigation : le téléchargement lui-même n'est pas en cause.
    URL.createObjectURL = () => 'blob:formulaire'
    URL.revokeObjectURL = () => {}
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    monter()

    const bouton = await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    await act(async () => { bouton.click() })

    expect(faux.remplies).toHaveLength(1)
    // L'exercice part avec les cases : il choisit le millésime du modèle (étape 2035S6).
    expect(faux.exercicesRemplis).toEqual([2025])
    // Les mêmes 4 879 que le report : ce que l'écran annonce est ce que le PDF porte.
    expect(faux.remplies[0].get('DD')).toBe(4879)
    expect(faux.remplies[0].get('DC')).toBe(0)
    // Et les lignes 34 à 47 de la 2035-B (signalé le 17/11/2026) : l'excédent, les deux totaux et le bénéfice partent avec
    // le cadre 8, recalculés sur les mêmes cases arrondies.
    const cases = faux.remplies[0]
    expect(cases.get('CA')).toBeGreaterThan(0)
    expect(cases.get('CE')).toBe((cases.get('CA') ?? 0) + (cases.get('CB') ?? 0) + (cases.get('CC') ?? 0) + (cases.get('CD') ?? 0))
    expect(cases.get('CP')).toBe(4279)
    expect(cases.get('CP')).toBe((cases.get('CE') ?? 0) - (cases.get('CN') ?? 0))
    expect(cases.get('CR')).toBe(0)
    expect(clic).toHaveBeenCalledTimes(1)
    vi.restoreAllMocks()
  })

  it('dit les cases que le formulaire n’a pas su placer, jamais en silence', async () => {
    poserUnBenefice()
    faux.codesSansAncrage = ['CA', 'CP']
    URL.createObjectURL = () => 'blob:formulaire'
    URL.revokeObjectURL = () => {}
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    monter()

    const bouton = await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    await act(async () => { bouton.click() })

    expect(await screen.findByText(/Cases non placées sur le formulaire : CA, CP — leur montant manque sur le PDF/)).toBeTruthy()
    vi.restoreAllMocks()
  })

  it('ne montre ni le cadre 8 ni le report sur un exercice antérieur aux revenus 2025', async () => {
    poser({}, [], [cotisation('c1', { echeance: '2024-03-05' })])
    faux.parTable.pieces = [{ ...PIECE, date_piece: '2024-03-10' }]
    monter(2024)

    // Le formulaire de l'exercice est bien rendu — sans quoi l'absence ne prouverait rien.
    await screen.findByText('Exercice 2024')
    expect(screen.getByText('CR')).toBeDefined()
    for (const code of ['DE', 'DB', 'DC', 'DD']) expect(screen.queryAllByText(code), code).toHaveLength(0)
    expect(screen.queryAllByText(/Report sur la déclaration des revenus/)).toHaveLength(0)
  })
})

// UN DOSSIER EXONÉRÉ DÉCLARE SES DÉPENSES TVA COMPRISE (voir lib/montantRetenu.ts). Ce que ce test
// garde, et qu'aucun test de `src/lib` ne peut garder : que l'onglet passe bien SON statut au calcul
// de la 2035 — c'est-à-dire ce qui part sur le formulaire signé.
describe('ClotureTab — le statut TVA du dossier décide du montant déclaré', () => {
  it.each([
    [false, 120],
    [true, 100],
  ])('assujetti : %s — la case Achats porte %s €', async (assujetti, attendu) => {
    poser()
    faux.parTable.pieces = [{ ...PIECE, montant_ht: 100, montant_tva: 20, montant_ttc: 120 }]
    faux.remplies = []
    URL.createObjectURL = () => 'blob:formulaire'
    URL.revokeObjectURL = () => {}
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    monter(2025, assujetti)

    const bouton = await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    await act(async () => { bouton.click() })
    expect(faux.remplies[0].get('BA')).toBe(attendu)
    vi.restoreAllMocks()
  })

  // Une pièce ÉCARTÉE de la déclaration s'affiche pour le montant qui y manquera : TVA comprise pour
  // un dossier exonéré. Au hors taxes, l'écran sous-estimerait ce que la déclaration perd.
  it('une pièce écartée faute de poste s’affiche TVA comprise pour un dossier exonéré', async () => {
    poser()
    faux.parTable.categories = [CATEGORIE, { ...CATEGORIE, id: 'cat-sans-poste', code: 'autre', libelle: 'Autre', poste_2035: null }]
    faux.parTable.pieces = [
      PIECE,
      { ...PIECE, id: 'p2', tiers: 'SANS POSTE', categorie_id: 'cat-sans-poste', montant_ht: 100, montant_tva: 20, montant_ttc: 120 },
    ]
    monter(2025, false)
    const titre = await screen.findByText(/Pièces validées absentes du récapitulatif \(1\)/)
    const ligne = within(titre.closest('.card')!).getByText('SANS POSTE').closest('tr')!
    expect(within(ligne).getByText(/^120,00\s€$/)).toBeTruthy()
  })
})

// EN ENGAGEMENT (BIC, IS), la 2035 n'a pas d'objet : elle déclare des bénéfices non commerciaux, tenus
// en trésorerie. L'écran le dit, et ne garde que la clôture de l'exercice, qui ne dépend pas d'elle.
// L'ANNEXE 2035-E SOUS LA 2035 (ligne 48). Le calcul est éprouvé à part (declaration2035E.test.ts) ; ce qui se joue ici est
// le CÂBLAGE : que l'écran DISE si l'annexe est due, sur le chiffre d'affaires de l'exercice affiché, et que « Remplir le
// formulaire officiel » la porte quand elle l'est — avec les lignes que l'écran montre — et jamais quand elle ne l'est pas.
describe('ClotureTab — l’annexe 2035-E', () => {
  const RECETTES = {
    id: 'cat-recettes', dossier_id: null, code: 'ventes_prestations', libelle: 'Ventes / prestations', ordre: 2,
    compte_comptable: '706000', poste_2035: 'Recettes',
  }
  const recette = (montant: number) => ({
    ...PIECE, id: 'p-recette', type_piece: 'vente', date_piece: '2025-05-02', montant_ttc: montant, tiers: 'CPAM', categorie_id: 'cat-recettes',
  })
  const telecharger = async () => {
    URL.createObjectURL = () => 'blob:formulaire'
    URL.revokeObjectURL = () => {}
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const bouton = await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    await act(async () => { bouton.click() })
    vi.restoreAllMocks()
  }

  it('dit l’annexe non due sous 152 500 €, et ne la remplit pas', async () => {
    // 152 500 € de recettes pile : « supérieur à 152 500 € » est strict.
    poser()
    faux.parTable.categories = [CATEGORIE, RECETTES]
    faux.parTable.pieces = [PIECE, recette(152_500)]
    faux.annexes = []
    monter(2025, false)
    const titre = await screen.findByText('Annexe 2035-E — valeur ajoutée (CVAE)')
    const carte = within(titre.parentElement!)
    carte.getByText('non due')
    carte.getByText(/Chiffre d’affaires au sens de la CVAE : 152\s500,00\s€/)
    carte.getByText(/Il ne dépasse pas 152\s500\s€ hors taxes : l’annexe 2035-E n’est pas à remplir/)
    // « Non due » vaut pour une année entière : une activité cessée en cours d'année se juge peut-être sur douze mois.
    carte.getByText(/À revoir pour une activité cessée en cours d’année/)
    screen.getByText(/^2035-A-SD et 2035-B-SD — à relire/)
    await telecharger()
    expect(faux.annexes).toEqual([null])
  })

  it('la dit due au-delà, la montre ligne par ligne, et la porte sur le formulaire', async () => {
    // Exonéré : 160 000 € de recettes, 120 € d'achats (TTC), 600 € de cotisations, qui n'entrent pas dans la valeur
    // ajoutée. EF = 160 000 ; EJ = 120 ; EI = 160 000 ; EW = 120 ; EX = 159 880 ; AJ = 160 000 ; plafond = 80 % =
    // 128 000 ; JU = 128 000.
    poser()
    faux.parTable.categories = [CATEGORIE, RECETTES]
    faux.parTable.pieces = [PIECE, recette(160_000)]
    faux.parTable.dossiers = [{ nom: 'Dossier de test', libelle_naf: 'Infirmier', siret: '12345678901234', adresse: '12 rue des Lilas\n75011 Paris' }]
    faux.annexes = []
    monter(2025, false)
    const titre = await screen.findByText('Annexe 2035-E — valeur ajoutée (CVAE)')
    const carte = within(titre.parentElement!)
    carte.getByText('à déposer avec la 2035')
    screen.getByText(/^2035-A-SD, 2035-B-SD et 2035-E-SD — à relire/)
    const montant = (code: string) => within(carte.getByText(code).closest('tr')!).getAllByRole('cell').at(-1)!.textContent
    // Un montant ne se coupe pas : espace fine insécable entre les milliers, insécable avant l'euro.
    expect(montant('EF')).toBe('160\u202f000\u00a0€')
    expect(montant('EJ')).toBe('120\u00a0€')
    expect(montant('EX')).toBe('159\u202f880\u00a0€')
    expect(montant('JU')).toBe('128\u202f000\u00a0€')
    carte.getByText(/Valeur ajoutée plafonnée : 159\s880\s€ dépassent 128\s000\s€/)
    carte.getByText(/Aucune CVAE à payer : sous 500\s000\s€/)
    carte.getByText(/porter AJ = 160\s000\s€, BK = l’effectif salarié, la période du 01\/01\/2025 au 31\/12\/2025/)
    // BW, case « dont » que l'application ne remplit pas : un collaborateur aurait un chiffre d'affaires moindre.
    carte.getByText(/Aucune redevance de collaboration versée en BW : l’application ne remplit pas cette case/)

    await telecharger()
    expect(faux.annexes).toHaveLength(1)
    const annexe = faux.annexes[0]!
    expect([annexe.valeurs.get('EF'), annexe.valeurs.get('EJ'), annexe.valeurs.get('EW'), annexe.valeurs.get('JU')])
      .toEqual([160_000, 120, 120, 128_000])
    expect(annexe.entete).toEqual({ nom: 'Dossier de test', siret: '12345678901234', adresse: '12 rue des Lilas\n75011 Paris', annee: 2025 })
    // Drapeau des saisies baissé : rien à saisir, aucun cadre, le PDF d'avant ; et rien n'est dit avant le clic.
    expect(annexe.aSaisir).toEqual([])
    expect(annexe.cadre).toBeNull()
    expect(screen.queryByText(/lignes? à saisir \(/)).toBeNull()
  })

  it('drapeau des saisies levé : l’écran dit les lignes « à saisir » avant le clic, et le PDF les reçoit en `null`', async () => {
    // Aucune saisie de l'exercice : EN, EK, EM, ER, EU, EV et le cadre (AH) ne sont pas dits. Le total 1 (EI) en dépend, pas EF.
    poser()
    faux.saisies2035E = true
    try {
      faux.parTable.categories = [CATEGORIE, RECETTES]
      faux.parTable.pieces = [PIECE, recette(160_000)]
      faux.parTable.saisies_2035e = []
      faux.annexes = []
      monter(2025, false)
      await screen.findByText('Annexe 2035-E — valeur ajoutée (CVAE)')
      expect((await screen.findByText(/^Annexe 2035-E : 7 lignes à saisir/)).textContent).toBe(
        typo('Annexe 2035-E : 7 lignes à saisir (EN, EK, EM, ER, EU, EV, AH). Le PDF les porte « à saisir », comme les totaux qui '
        + 'en dépendent : à ne pas déposer tel quel.'))
      // annexe-2035e#1 (relecture du 01/01/2027) : la carte dit « à saisir » comme le PDF — une ligne non saisie et les totaux
      // qui en dépendent —, jamais « 0 € » ; le cadre non rempli ne renvoie pas à un JU tiré de zéros supposés.
      const carte = within(screen.getByText('Annexe 2035-E — valeur ajoutée (CVAE)').parentElement!)
      const montant = (code: string) => within(carte.getByText(code).closest('tr')!).getAllByRole('cell').at(-1)!.textContent
      expect(['EN', 'EK', 'EM', 'ER', 'EU', 'EV', 'EI', 'EW', 'EX', 'JU'].map(montant)).toEqual(Array(10).fill('à saisir'))
      expect(montant('EF')).toBe('160\u202f000\u00a0€')
      expect(carte.getByText(/^Cadre réservé aux mono-établissements, non rempli/).textContent).not.toMatch(/JU = \d/)
      expect(carte.queryByText(/^Valeur ajoutée plafonnée/)).toBeNull()
      await telecharger()
      expect(faux.annexes).toHaveLength(1)
      const annexe = faux.annexes[0]!
      expect(annexe.valeurs.get('EF')).toBe(160_000)
      expect([annexe.valeurs.get('EN'), annexe.valeurs.get('EI'), annexe.valeurs.get('EW'), annexe.valeurs.get('JU')])
        .toEqual([null, null, null, null])
      expect(annexe.aSaisir).toEqual(['EN', 'EK', 'EM', 'ER', 'EU', 'EV', 'AH'])
      expect(annexe.cadre).toEqual({ etat: 'a_dire' })
      // Relecture fiscale du 06/12/2026 : le cadre non rempli renvoie aux neuf conditions de NOT-155, jamais à ses deux seules.
      expect(screen.getByText(/^Cadre réservé aux mono-établissements, non rempli/).textContent)
        .toMatch(/n’est alors pas à déposer sous les neuf conditions ci-dessous, toutes remplies\./)
    } finally {
      faux.saisies2035E = false
    }
  })

  // annexe-2035e#2 (relecture du 01/01/2027) : la relecture d'après un refus rendait une saisie changée, la carte se remontait
  // sous une clé neuve, et le message qui disait que rien n'était parti s'effaçait.
  it('un enregistrement refusé parce que la saisie a changé garde son message après la relecture', async () => {
    poser()
    faux.saisies2035E = true
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const appelsAvant = faux.appels.filter((a) => a.nom === 'enregistrer_saisies_2035e').length
    try {
      faux.parTable.categories = [CATEGORIE, RECETTES]
      faux.parTable.pieces = [PIECE, recette(160_000)]
      faux.parTable.saisies_2035e = []
      monter(2025, false)
      const en = await screen.findByLabelText(/^EN — /)
      // Un autre compte enregistre EM = 4 000 entre la lecture et l'enregistrement : la base refuse, la relecture le rend.
      faux.parTable.saisies_2035e = [{
        id: 's1', annee: 2025, loyers_deductibles: 4_000, plus_values: null, variation_de_stock: null, taxes_sur_le_chiffre_d_affaires: null,
        dotations_biens_mis_a_disposition: null, moins_values: null, mono_etablissement: null, effectif: null,
      }]
      faux.reponses.enregistrer_saisies_2035e = { data: null, error: {
        message: 'Les saisies de l’annexe 2035-E de l’exercice 2025 ont changé depuis leur lecture : relis-les avant de les enregistrer.' } }
      fireEvent.change(en, { target: { value: '1 200' } })
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les saisies de l’annexe' })) })
      await waitFor(() => expect(screen.getByLabelText(/^EM — /)).toHaveProperty('value', '4000'))
      expect(screen.getByText(/^Les saisies de l’annexe 2035-E de l’exercice 2025 ont changé depuis leur lecture/)).toBeTruthy()
      expect(faux.appels.filter((a) => a.nom === 'enregistrer_saisies_2035e')).toHaveLength(appelsAvant + 1)
    } finally {
      faux.saisies2035E = false
      delete faux.reponses.enregistrer_saisies_2035e
      confirmation.mockRestore()
    }
  })

  it('drapeau levé, saisie complète et cadre coché : rien « à saisir », le cadre dit rempli sur l’année civile, le PDF le reçoit', async () => {
    poser()
    faux.saisies2035E = true
    try {
      faux.parTable.categories = [CATEGORIE, RECETTES]
      faux.parTable.pieces = [PIECE, recette(160_000)]
      faux.parTable.saisies_2035e = [{
        id: 's1', annee: 2025, loyers_deductibles: 0, plus_values: 0, variation_de_stock: 0, taxes_sur_le_chiffre_d_affaires: 0,
        dotations_biens_mis_a_disposition: 0, moins_values: 0, mono_etablissement: true, effectif: 2,
      }]
      faux.annexes = []
      monter(2025, false)
      await screen.findByText(/^Le cadre des mono-établissements, coché, s’imprime sur le PDF : .* du 01\/01\/2025 au 31\/12\/2025\./)
      // NOT-155 (comparaison n° 8) : les neuf conditions cumulatives de la dispense, dites sous l'annexe due.
      expect(screen.getByText(/^La dispense de la déclaration 1330-CVAE suppose, toutes ensemble, ces conditions : /).textContent)
        .toContain('pas une société civile de moyens')
      // Relecture fiscale du 06/12/2026 : le cadre coché ne dit plus « pas à déposer » sous ses deux conditions seules, il
      // renvoie aux neuf de NOT-155.
      expect(screen.getByText(/^Cadre réservé aux mono-établissements : coché/).textContent)
        .toContain('la 1330-CVAE n’est pas à déposer sous les neuf conditions ci-dessous, toutes remplies.')
      expect(screen.queryByText(/lignes? à saisir \(/)).toBeNull()
      await telecharger()
      const annexe = faux.annexes[0]!
      expect(annexe.aSaisir).toEqual([])
      expect(annexe.valeurs.get('JU')).toBe(128_000)
      expect(annexe.cadre).toEqual({ etat: 'coche', chiffreDeReference: 160_000, du: '2025-01-01', au: '2025-12-31', effectif: 2 })
    } finally {
      faux.saisies2035E = false
    }
  })

  it('cadre coché et début d’activité dans l’année : la période de la 2035-E part du début, comme la 2035-SD (48Q6-Q1 (A))', async () => {
    poser()
    faux.saisies2035E = true
    faux.debutActivite = '2025-09-14'
    try {
      faux.parTable.categories = [CATEGORIE, RECETTES]
      faux.parTable.pieces = [PIECE, recette(160_000)]
      faux.parTable.saisies_2035e = [{
        id: 's1', annee: 2025, loyers_deductibles: 0, plus_values: 0, variation_de_stock: 0, taxes_sur_le_chiffre_d_affaires: 0,
        dotations_biens_mis_a_disposition: 0, moins_values: 0, mono_etablissement: true, effectif: 2,
      }]
      faux.annexes = []
      monter(2025, false)
      await screen.findByText(/^Cadre réservé aux mono-établissements : coché/)
      // annexe-2035e#4 (relecture du 01/01/2027) : l'avis sous le bouton dit la période que le PDF portera, jamais l'année civile.
      await waitFor(() => expect(screen.getByText(/^Le cadre des mono-établissements, coché, s’imprime sur le PDF/).textContent)
        .toContain('du 14/09/2025 au 31/12/2025'))
      const avis = screen.getByText(/^Le cadre des mono-établissements, coché, s’imprime sur le PDF/).textContent!
      expect(avis).not.toContain('année civile')
      expect(avis).not.toContain('01/01/2025')
      await telecharger()
      expect(faux.annexes[0]!.cadre).toEqual({ etat: 'coche', chiffreDeReference: 160_000, du: '2025-09-14', au: '2025-12-31', effectif: 2 })
    } finally {
      faux.saisies2035E = false
      faux.debutActivite = null
    }
  })

  it('drapeau levé, saisies lues en partie : le bouton est retenu et le dit, aucun PDF de zéros supposés', async () => {
    poser({ saisies_2035e: 0 })
    faux.saisies2035E = true
    try {
      faux.parTable.categories = [CATEGORIE, RECETTES]
      faux.parTable.pieces = [PIECE, recette(160_000)]
      faux.parTable.saisies_2035e = [{
        id: 's1', annee: 2025, loyers_deductibles: 0, plus_values: 0, variation_de_stock: 0, taxes_sur_le_chiffre_d_affaires: 0,
        dotations_biens_mis_a_disposition: 0, moins_values: 0, mono_etablissement: false, effectif: null,
      }]
      faux.annexes = []
      monter(2025, false)
      await screen.findByText('Annexe 2035-E — valeur ajoutée (CVAE)')
      const bouton = await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
      await waitFor(() => expect(bouton).toHaveProperty('disabled', true))
      expect(bouton.getAttribute('title')).toMatch(/^Annexe 2035-E : les saisies de l’annexe 2035-E : .* « à saisir »\.$/)
      await act(async () => { bouton.click() })
      expect(faux.annexes).toEqual([])
      // annexe-2035e#3 (relecture du 01/01/2027) : la carte non plus ne raisonne pas sur des zéros supposés — ni « lignes laissées à
      // zéro », ni EM « à porter à la main », ni un JU de dépôt ; elle dit les saisies non lues, et ses totaux se taisent.
      const carte = within(screen.getByText('Annexe 2035-E — valeur ajoutée (CVAE)').parentElement!)
      expect(carte.queryByText(/Lignes laissées à zéro, faute de saisie/)).toBeNull()
      expect(carte.queryByText(/à porter à la main tant que l’application ne la saisit pas/)).toBeNull()
      expect(carte.queryByText(/la déposer avec\s+JU = \d/)).toBeNull()
      expect(carte.getByText(/^Les saisies de l’annexe 2035-E ne sont pas lues en entier/).textContent).toContain(
        'les lignes que le cabinet saisit, les totaux qui en dépendent et le cadre des mono-établissements ne se disent pas')
      const montant = (code: string) => within(carte.getByText(code).closest('tr')!).getAllByRole('cell').at(-1)!.textContent
      expect(['EI', 'EW', 'EX', 'JU'].map(montant)).toEqual(['—', '—', '—', '—'])
    } finally {
      faux.saisies2035E = false
    }
  })

  it('drapeau levé, saisies pas encore revenues : le bouton est retenu ; une annexe non due ne l’est pas', async () => {
    poser()
    faux.saisies2035E = true
    try {
      faux.parTable.categories = [CATEGORIE, RECETTES]
      faux.parTable.pieces = [PIECE, recette(160_000)]
      faux.parTable.saisies_2035e = []
      faux.attentes.saisies_2035e = new Promise(() => {})
      monter(2025, false)
      await screen.findByText('Annexe 2035-E — valeur ajoutée (CVAE)')
      const bouton = await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
      expect(bouton).toHaveProperty('disabled', true)
      expect(bouton.getAttribute('title')).toMatch(/ne sont pas encore lues/)
      // annexe-2035e#3 : pas encore revenues, la carte ne suppose rien non plus.
      expect(screen.queryByText(/Lignes laissées à zéro, faute de saisie/)).toBeNull()
      expect(screen.getByText(/^Les saisies de l’annexe 2035-E ne sont pas lues en entier/).textContent).toContain('ne sont pas encore lues')
      cleanup()
      poser()
      faux.parTable.categories = [CATEGORIE, RECETTES]
      faux.parTable.pieces = [PIECE, recette(152_500)]
      faux.attentes.saisies_2035e = new Promise(() => {})
      monter(2025, false)
      await screen.findByText('non due')
      expect(await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })).toHaveProperty('disabled', false)
    } finally {
      faux.saisies2035E = false
    }
  })

  // FRA-060 et FRA-061 (comparaison n° 8 ; lib/mobilierSousLeSeuil.ts) : le petit outillage de l'exercice au-delà de 500 €.
  it('dit l’équipement initial en mobilier hors de la tolérance quand le petit outillage passe 500 €, et se tait à 500 €', async () => {
    poser()
    const OUTILLAGE = { ...CATEGORIE, id: 'cat-outillage', code: 'petit_outillage', libelle: 'Petit outillage', compte_comptable: '606300', poste_2035: 'Petit outillage' }
    faux.parTable.categories = [CATEGORIE, OUTILLAGE]
    faux.parTable.pieces = [
      { ...PIECE, id: 'p-chaise', montant_ttc: 300, categorie_id: 'cat-outillage' },
      { ...PIECE, id: 'p-bureau', montant_ttc: 200, categorie_id: 'cat-outillage' },
    ]
    const vue = monter(2025, false)
    await screen.findByText(/Report sur la déclaration des revenus 2025/)
    expect(screen.queryByText(/ni l’équipement initial en mobilier/)).toBeNull()
    vue.unmount()
    faux.parTable.pieces = [...faux.parTable.pieces, { ...PIECE, id: 'p-armoire', montant_ttc: 150.5, categorie_id: 'cat-outillage' }]
    monter(2025, false)
    const phrase = await screen.findByText(/ni l’équipement initial en mobilier/)
    expect(phrase.textContent!.replace(/\s/g, ' ')).toContain('Le poste « Petit outillage » compte 650,50 € en 2025.')
  })

  it('le début d’activité connu : la phrase du mobilier se tait au-delà de l’année qui suit le début (RELU55-Q2 (A))', async () => {
    poser()
    const OUTILLAGE = { ...CATEGORIE, id: 'cat-outillage', code: 'petit_outillage', libelle: 'Petit outillage', compte_comptable: '606300', poste_2035: 'Petit outillage' }
    faux.parTable.categories = [CATEGORIE, OUTILLAGE]
    faux.parTable.pieces = [{ ...PIECE, id: 'p-bureau', montant_ttc: 800, categorie_id: 'cat-outillage' }]
    faux.debutActivite = '2019-09-01'
    try {
      const vue = monter(2025, false)
      await screen.findByText(/Report sur la déclaration des revenus 2025/)
      await act(async () => {})
      expect(screen.queryByText(/ni l’équipement initial en mobilier/)).toBeNull()
      vue.unmount()
      faux.debutActivite = '2024-10-01'
      monter(2025, false)
      expect((await screen.findByText(/ni l’équipement initial en mobilier/)).textContent).toContain('800,00')
    } finally {
      faux.debutActivite = null
    }
  })

  // Relecture du 05/12/2026 : sur une lecture partielle, la phrase disait un montant du poste tiré d'une partie des pièces.
  it('ne dit pas le petit outillage d’un exercice quand les pièces sont lues en partie', async () => {
    poser({ pieces: 2 })
    const OUTILLAGE = { ...CATEGORIE, id: 'cat-outillage', code: 'petit_outillage', libelle: 'Petit outillage', compte_comptable: '606300', poste_2035: 'Petit outillage' }
    faux.parTable.categories = [CATEGORIE, OUTILLAGE]
    faux.parTable.pieces = [
      { ...PIECE, id: 'p-1', montant_ttc: 400, categorie_id: 'cat-outillage' },
      { ...PIECE, id: 'p-2', montant_ttc: 400, categorie_id: 'cat-outillage' },
      { ...PIECE, id: 'p-3', montant_ttc: 400, categorie_id: 'cat-outillage' },
    ]
    monter(2025, false)
    await screen.findByText(/n'a pas pu être lue en entier/)
    await screen.findByText(/Report sur la déclaration des revenus 2025/)
    expect(screen.queryByText(/ni l’équipement initial en mobilier/)).toBeNull()
  })

  it('dit les loyers qu’elle ne déduit pas, à leur montant', async () => {
    poser()
    const LOYER = { ...CATEGORIE, id: 'cat-loyer', code: 'loyer', libelle: 'Loyer', compte_comptable: '613200', poste_2035: 'Loyers et charges locatives' }
    faux.parTable.categories = [CATEGORIE, RECETTES, LOYER]
    faux.parTable.pieces = [PIECE, recette(160_000), { ...PIECE, id: 'p-loyer', montant_ttc: 9_600, categorie_id: 'cat-loyer' }]
    monter(2025, false)
    const titre = await screen.findByText('Annexe 2035-E — valeur ajoutée (CVAE)')
    within(titre.parentElement!).getByText(/Loyers et locations non déduits : 9\s600\s€ \(BF \+ BG − BW\)/)
  })

  // SUR UNE LECTURE PARTIELLE, L'OBLIGATION NE SE JUGE PAS : « non due » est une affirmation comme une autre.
  it('ne la dit pas non due quand les pièces sont lues en partie', async () => {
    // 160 000 € de recettes au dossier, mais le serveur cesse de rendre les pièces après la première : la recette n'est
    // pas lue, et le calcul tomberait à 0 € de chiffre d'affaires — « non due », sur une annexe due.
    poser({ pieces: 1 })
    faux.parTable.categories = [CATEGORIE, RECETTES]
    faux.parTable.pieces = [PIECE, recette(160_000)]
    monter(2025, false)
    await screen.findByText(/n'a pas pu être lue en entier/)
    const titre = await screen.findByText('Annexe 2035-E — valeur ajoutée (CVAE)')
    const carte = within(titre.parentElement!)
    carte.getByText('obligation non jugée')
    carte.getByText(/ne se calcule pas sur une partie du dossier/)
    expect(carte.queryByText('non due')).toBeNull()
    expect(carte.queryByText(/n’est pas à remplir/)).toBeNull()
    expect(carte.queryByText(/Chiffre d’affaires au sens de la CVAE/)).toBeNull()
    screen.getByText(/^2035-A-SD et 2035-B-SD, la 2035-E-SD restant à juger — à relire/)
  })

  it('ne la dit pas due non plus', async () => {
    // L'autre sens : la recette est lue, l'achat ne l'est pas. Une redevance de collaboration non lue ferait de même
    // passer au-dessus du seuil une annexe qui ne l'est pas.
    poser({ pieces: 1 })
    faux.parTable.categories = [CATEGORIE, RECETTES]
    faux.parTable.pieces = [recette(160_000), PIECE]
    monter(2025, false)
    await screen.findByText(/n'a pas pu être lue en entier/)
    const titre = await screen.findByText('Annexe 2035-E — valeur ajoutée (CVAE)')
    const carte = within(titre.parentElement!)
    carte.getByText('obligation non jugée')
    expect(carte.queryByText('à déposer avec la 2035')).toBeNull()
    expect(carte.queryByRole('table')).toBeNull()
    expect(screen.queryByText(/2035-E-SD — à relire/)).toBeNull()
  })
})

describe('ClotureTab — un dossier tenu en engagement', () => {
  function monterEngagement() {
    return render(
      <ContexteDossier annee={2025}>
        <ClotureTab codeNaf={null} statutTva={null} dossierId="dossier-de-test" assujettiTva={true} periodiciteTva="trimestrielle" ventesParLesFactures={false} modele={ENGAGEMENT} />
      </ContexteDossier>,
    )
  }

  it('dit que la 2035 n’est pas produite, et n’offre ni formulaire ni volet social', async () => {
    poser()
    monterEngagement()

    await screen.findByText('La 2035 n’est pas produite pour ce dossier')
    expect(screen.getByText(/ses livrables sont le FEC et la balance des comptes/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Remplir le formulaire officiel/ })).toBeNull()
    expect(screen.queryByText(/Report sur la déclaration des revenus/)).toBeNull()
    expect(screen.queryByText(/Volet social/)).toBeNull()
  })

  it('l’affectation du résultat : le drapeau baissé, aucune carte et aucune lecture (l’état d’avant, éprouvé)', async () => {
    poser()
    monterEngagement()
    await screen.findByText('Exercice 2025')
    expect(screen.queryByText(/Approbation et affectation du résultat/)).toBeNull()
    expect(affectationDuTest.appels).toEqual([])
    expect(faux.appels.map((a) => a.nom)).not.toContain('enregistrer_affectation')
  })

  it('l’affectation du résultat : le drapeau levé, la carte se monte sous la validation de l’exercice et lit son exercice', async () => {
    affectationDuTest.leve = true
    poser()
    monterEngagement()
    await screen.findByText('Approbation et affectation du résultat 2025')
    expect(await screen.findByText(/Lecture incomplète : lecture non programmée par ce test/)).toBeTruthy()
    expect(affectationDuTest.appels).toEqual([['dossier-de-test', 2025]])
    // Sur une lecture incomplète, aucun geste : seuls ceux de la clôture et de la validation, jamais ceux de l’affectation.
    expect(screen.queryByRole('button', { name: /Enregistrer la décision|Remplacer la décision|Retirer la décision/ })).toBeNull()
  })

  it('l’affectation du résultat : un dossier en trésorerie n’a pas la carte, même levé (la 2035 ne la connaît pas)', async () => {
    affectationDuTest.leve = true
    poser()
    monter(2025)
    await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    expect(screen.queryByText(/Approbation et affectation du résultat/)).toBeNull()
    expect(affectationDuTest.appels).toEqual([])
  })

  // LA CARTE « INVENTAIRE » (ligne 35, INV6) : derrière `INVENTAIRE_EXPORTE`. Une régularisation de 2025 saisie, sans ses
  // écritures au brouillon et sans déclaration : la carte la compte, la dit « à recomposer », et dit l'inventaire non déclaré.
  const CCA_2025 = {
    id: 'o1', dossier_id: 'dossier-de-test', exercice: 2025, nature: 'cca', compte_resultat: '616000', compte_regularisation: '486000',
    montant_centimes: 12000, tva_centimes: 0, objet: 'Assurance', provision_id: null, reprise: false, piece_citee_id: null,
  }

  it('l’inventaire : le drapeau baissé, aucune carte (l’état d’avant, éprouvé)', async () => {
    poser()
    faux.parTable.operations_inventaire = [CCA_2025]
    monterEngagement()
    await screen.findByText('Exercice 2025')
    expect(screen.queryByRole('region', { name: 'Inventaire 2025' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Ouvrir l’inventaire' })).toBeNull()
  })

  it('l’inventaire : le drapeau levé, la carte compte, dit l’inventaire non déclaré et mène à l’onglet', async () => {
    inventaireDuTest.leve = true
    poser()
    faux.parTable.operations_inventaire = [CCA_2025]
    const vers: string[] = []
    render(
      <ContexteDossier annee={2025}>
        <ClotureTab codeNaf={null} statutTva={null}
          dossierId="dossier-de-test" assujettiTva={true} periodiciteTva="trimestrielle" ventesParLesFactures={false} modele={ENGAGEMENT}
          onNavigate={(t) => vers.push(t)}
        />
      </ContexteDossier>,
    )
    const carte = within(await screen.findByRole('region', { name: 'Inventaire 2025' }))
    await waitFor(() => carte.getByText(/1 régularisation saisie ; 1 dont les écritures ne sont plus à jour/))
    carte.getByText(/L’inventaire n’est pas déclaré : la validation l’attend/)
    fireEvent.click(carte.getByRole('button', { name: 'Ouvrir l’inventaire' }))
    expect(vers).toEqual(['inventaire'])
  })

  it('l’inventaire : lu en partie, la carte le dit et ne compte rien', async () => {
    inventaireDuTest.leve = true
    poser({ operations_inventaire: 0 })
    faux.parTable.operations_inventaire = [CCA_2025]
    monterEngagement()
    const carte = within(await screen.findByRole('region', { name: 'Inventaire 2025' }))
    await waitFor(() => carte.getByText(/Lecture incomplète — l’inventaire du dossier/))
    expect(carte.queryByText(/saisie|déclaré fait|n’est pas déclaré/)).toBeNull()
    expect(carte.queryByRole('button')).toBeNull()
  })

  it('l’inventaire : un dossier en trésorerie n’a pas la carte, même levé', async () => {
    inventaireDuTest.leve = true
    poser()
    faux.parTable.operations_inventaire = [CCA_2025]
    monter(2025)
    await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    expect(screen.queryByRole('region', { name: 'Inventaire 2025' })).toBeNull()
  })

  it('garde la clôture de l’exercice, qui ne dépend pas de la déclaration', async () => {
    poser()
    monterEngagement()
    const carte = (await screen.findByText('Exercice 2025')).closest('.card')!
    expect(within(carte as HTMLElement).getByRole('button', { name: /Clôturer l’exercice/ })).toBeTruthy()
  })

  it('produit la 2035 en trésorerie — le garde symétrique', async () => {
    poser()
    monter(2025)
    await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    expect(screen.queryByText('La 2035 n’est pas produite pour ce dossier')).toBeNull()
  })

  // LA CHECKLIST ENVOIE ICI COMPLÉTER UN POSTE MANQUANT, dans les deux modèles : le poste regroupe
  // encore la situation intermédiaire et l'estimation d'un dossier en engagement, qui écartent une
  // pièce sans poste. Masquée avec le reste de la 2035, la carte laissait ce renvoi sur un écran vide.
  it('montre les postes manquants et les enregistre', async () => {
    poser()
    faux.parTable.categories = [{ ...CATEGORIE, poste_2035: null }]
    monterEngagement()

    const carte = (await screen.findByText('Postes manquants')).closest('.card') as HTMLElement
    expect(within(carte).getByText(/Ce dossier ne produit pas de 2035, mais le poste regroupe encore/)).toBeTruthy()
    fireEvent.change(within(carte).getByPlaceholderText(/ex\. Achats/), { target: { value: 'Achats' } })
    await act(async () => { within(carte).getByRole('button', { name: 'Enregistrer' }).click() })
    expect(faux.misesAJour).toEqual([{ table: 'categories', valeurs: { poste_2035: 'Achats' } }])
  })

  it('garde, en trésorerie, l’explication de la 2035 sur la même carte', async () => {
    poser()
    faux.parTable.categories = [{ ...CATEGORIE, poste_2035: null }]
    monter(2025)
    const carte = (await screen.findByText('Postes manquants')).closest('.card') as HTMLElement
    expect(within(carte).getByText(/n'ont pas encore de poste 2035 associé — leurs montants ne sont pas comptés dans le récapitulatif/)).toBeTruthy()
    expect(within(carte).queryByText(/Ce dossier ne produit pas de 2035/)).toBeNull()
  })

  it('propose à la clôture l’exercice de la FACTURE, pas celui du paiement', async () => {
    // Facturée en décembre 2025, payée en janvier 2026 : en engagement la pièce appartient à 2025, et
    // l'exercice 2026 n'a rien à clôturer.
    poser({}, [], [])
    faux.parTable.pieces = [{ ...PIECE, date_piece: '2025-12-20' }]
    faux.parTable.lignes_bancaires = [{
      id: 'l1', dossier_id: 'dossier-de-test', date: '2026-01-05', libelle: 'PRLV FOURNISSEUR', montant: -120,
      statut: 'rapprochee', piece_id: 'p1', cotisation_id: null, prelevement_personnel: false,
      source_fichier: null, libelle_brut: null, created_at: '2026-01-05T09:00:00Z',
    }]
    render(
      <ContexteDossier annee="toutes">
        <ClotureTab codeNaf={null} statutTva={null} dossierId="dossier-de-test" assujettiTva={true} periodiciteTva="trimestrielle" ventesParLesFactures={false} modele={ENGAGEMENT} />
      </ContexteDossier>,
    )
    await screen.findByText('Exercice 2025')
    expect(screen.queryByText('Exercice 2026')).toBeNull()
  })

  it('se tait quand chaque catégorie utilisée a son poste — le garde symétrique', async () => {
    poser()
    monterEngagement()
    await screen.findByText('Exercice 2025')
    expect(screen.queryByText('Postes manquants')).toBeNull()
  })
})

// LIGNE 26.6 : les encaissements de l'Assurance maladie d'un infirmier n'ont pas de bordereau — il ne
// le transmet pas — et arrivent par virement. Affectés à une catégorie de recettes, ils comptent dans
// la 2035 à la date du mouvement. Ce que ce bloc garde et qu'aucun test de `src/lib` ne peut voir :
// que l'écran LISE les mouvements affectés (sa lecture ne prenait que ceux d'une pièce), les passe au
// moteur, propose leur exercice, et DISE ceux qu'il ne peut pas compter.
describe('ClotureTab — les mouvements du relevé affectés sans justificatif', () => {
  const RECETTES = {
    id: 'cat-recettes', dossier_id: null, code: 'ventes_prestations', libelle: 'Ventes / prestations', ordre: 10,
    compte_comptable: '706000', poste_2035: 'Recettes',
  }
  function mouvement(o: Record<string, unknown> = {}) {
    return {
      id: 'l-cpam', dossier_id: 'dossier-de-test', date: '2025-06-10', libelle: 'VIR CPAM', montant: 5000,
      statut: 'rapprochee', piece_id: null, cotisation_id: null, categorie_id: 'cat-recettes', taux_tva: null, prelevement_personnel: false,
      source_fichier: null, libelle_brut: null, created_at: '2025-06-11T09:00:00Z', ...o,
    }
  }

  it('compte un encaissement affecté dans les recettes de la 2035', async () => {
    // 5 000 € encaissés, 120 € d'achat, 600 € de cotisations : 4 280 € de bénéfice. Sans le
    // mouvement, le même dossier déclarait un déficit de 720 €.
    poser()
    faux.parTable.categories = [CATEGORIE, RECETTES]
    faux.parTable.lignes_bancaires = [mouvement()]
    monter(2025)
    const titre = await screen.findByText(/Report sur la déclaration des revenus 2025/)
    within(titre.parentElement!).getByText(/Bénéfice de 4\s280 € : case 5QC/)
  })

  // LES RECETTES DU RELEVÉ D'UN DOSSIER ASSUJETTI PORTENT LEUR TAUX (lib/tvaDuReleve.ts) : la 2035 compte le
  // hors taxe, la TVA collectée n'étant pas une recette. Ce qui se joue ici est le CÂBLAGE : que l'écran
  // passe le statut du dossier aux parts du relevé — et c'est le statut ACTUEL qui décide.
  it('sur un dossier assujetti, compte un encaissement taxé au hors taxe — sa TVA n’est pas une recette', async () => {
    // 6 000 € encaissés à 20 % : 5 000 € de recettes, 1 000 € de TVA collectée.
    poser()
    faux.parTable.categories = [CATEGORIE, RECETTES]
    faux.parTable.lignes_bancaires = [mouvement({ montant: 6000, taux_tva: 20 })]
    monter(2025, true)
    const titre = await screen.findByText(/Report sur la déclaration des revenus 2025/)
    within(titre.parentElement!).getByText(/Bénéfice de 4\s280 € : case 5QC/)
  })

  it('un dossier qui a cessé d’être assujetti compte la recette entière : le taux gardé ne s’applique plus', async () => {
    poser()
    faux.parTable.categories = [CATEGORIE, RECETTES]
    faux.parTable.lignes_bancaires = [mouvement({ montant: 6000, taux_tva: 20 })]
    monter(2025, false)
    const titre = await screen.findByText(/Report sur la déclaration des revenus 2025/)
    within(titre.parentElement!).getByText(/Bénéfice de 5\s280 € : case 5QC/)
  })

  it('propose l’exercice d’un encaissement quand toutes les années sont affichées', async () => {
    poser()
    faux.parTable.categories = [CATEGORIE, RECETTES]
    faux.parTable.lignes_bancaires = [mouvement({ date: '2026-02-10' })]
    render(
      <ContexteDossier annee="toutes">
        <ClotureTab codeNaf={null} statutTva={null} dossierId="dossier-de-test" assujettiTva={true} periodiciteTva="trimestrielle" ventesParLesFactures={false} modele={TRESORERIE} />
      </ContexteDossier>,
    )
    await screen.findByText(/Report sur la déclaration des revenus 2026/)
  })

  it('dit le mouvement que sa catégorie sans poste 2035 laisse hors de la déclaration', async () => {
    poser()
    faux.parTable.categories = [CATEGORIE, { ...RECETTES, poste_2035: null }]
    faux.parTable.lignes_bancaires = [mouvement()]
    monter(2025)
    const titre = await screen.findByText(/Mouvements affectés absents du récapitulatif \(1\)/)
    const carte = within(titre.closest('.card')!)
    carte.getByText('VIR CPAM')
    carte.getByText('catégorie sans poste 2035')
    // Et la catégorie rejoint les postes manquants, où l'on renseigne le poste.
    await screen.findByText('Postes manquants')
  })

  it('se tait quand le mouvement est compté — le garde symétrique', async () => {
    poser()
    faux.parTable.categories = [CATEGORIE, RECETTES]
    faux.parTable.lignes_bancaires = [mouvement()]
    monter(2025)
    await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    expect(screen.queryAllByText(/Mouvements affectés absents du récapitulatif/)).toHaveLength(0)
  })
})

// UN MOUVEMENT VENTILÉ SUR PLUSIEURS COMPTES (lib/ventilationBanque.ts) compte dans la 2035 par ses parts,
// chacune dans le poste de sa catégorie, la part personnelle dans aucun. Ce que ce bloc garde et qu'aucun
// test de `src/lib` ne peut voir : que l'écran LISE les parts — elles vivent dans leur propre table — et
// les passe au moteur, qu'une lecture partielle des parts bloque le formulaire, et que la liste des
// mouvements absents dise le montant de la PART, pas du mouvement entier.
describe('ClotureTab — les mouvements ventilés sur plusieurs comptes', () => {
  const RECETTES = {
    id: 'cat-recettes', dossier_id: null, code: 'ventes_prestations', libelle: 'Ventes / prestations', ordre: 10,
    compte_comptable: '706000', poste_2035: 'Recettes',
  }
  const FRAIS = {
    id: 'cat-frais', dossier_id: null, code: 'frais_bancaires', libelle: 'Frais bancaires', ordre: 70,
    compte_comptable: '627000', poste_2035: 'Frais financiers',
  }
  function mouvement(o: Record<string, unknown> = {}) {
    return {
      id: 'l-v', dossier_id: 'dossier-de-test', date: '2025-06-10', libelle: 'REMISE CB', montant: 4950,
      statut: 'rapprochee', piece_id: null, cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false,
      ventilee: true, source_fichier: null, libelle_brut: null, created_at: '2025-06-11T09:00:00Z', ...o,
    }
  }
  function part(id: string, categorieId: string | null, montant: number) {
    return {
      id, dossier_id: 'dossier-de-test', ligne_bancaire_id: 'l-v', categorie_id: categorieId,
      part_personnelle: categorieId === null, montant, created_at: '2025-06-11T09:00:00Z',
    }
  }

  it('compte la recette brute et la commission d’une remise, chacune dans son poste', async () => {
    // 5 000 € de recettes, 120 € d'achat, 50 € de commission, 600 € de cotisations : 4 230 € de bénéfice.
    poser()
    faux.parTable.categories = [CATEGORIE, RECETTES, FRAIS]
    faux.parTable.lignes_bancaires = [mouvement()]
    faux.parTable.ventilations_bancaires = [part('v1', 'cat-recettes', 5000), part('v2', 'cat-frais', -50)]
    monter(2025)
    const titre = await screen.findByText(/Report sur la déclaration des revenus 2025/)
    within(titre.parentElement!).getByText(/Bénéfice de 4\s230 € : case 5QC/)
  })

  it('ne compte jamais la part personnelle', async () => {
    // 120 € de facture et 84 € de la part professionnelle d'un paiement de 120 €, 600 € de cotisations :
    // 804 € de déficit. Comptée, la part personnelle de 36 € en ferait 840.
    poser()
    faux.parTable.lignes_bancaires = [mouvement({ libelle: 'PRLV OPERATEUR', montant: -120 })]
    faux.parTable.ventilations_bancaires = [part('v1', 'cat-achats', -84), part('v2', null, -36)]
    monter(2025)
    const titre = await screen.findByText(/Report sur la déclaration des revenus 2025/)
    within(titre.parentElement!).getByText(/Déficit de 804 € : case 5QE/)
  })

  it('refuse le formulaire sur des parts lues en partie', async () => {
    poser({ ventilations_bancaires: 1 })
    faux.parTable.categories = [CATEGORIE, RECETTES, FRAIS]
    faux.parTable.lignes_bancaires = [mouvement()]
    faux.parTable.ventilations_bancaires = [part('v1', 'cat-recettes', 5000), part('v2', 'cat-frais', -50)]
    monter(2025)
    expect(await screen.findByText(/mouvements du relevé et leurs ventilations/)).toBeTruthy()
    const bouton = await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    expect(bouton.hasAttribute('disabled')).toBe(true)
  })

  it('dit la part qu’une catégorie sans poste laisse hors de la déclaration, à son montant', async () => {
    poser()
    faux.parTable.categories = [CATEGORIE, { ...FRAIS, poste_2035: null }]
    faux.parTable.lignes_bancaires = [mouvement({ libelle: 'PRLV OPERATEUR', montant: -120 })]
    faux.parTable.ventilations_bancaires = [part('v1', 'cat-achats', -84), part('v2', 'cat-frais', -36)]
    monter(2025)
    const titre = await screen.findByText(/Mouvements affectés absents du récapitulatif \(1\)/)
    const ligne = within(titre.closest('.card')!).getByText('PRLV OPERATEUR').closest('tr')!
    // La part de 36 €, jamais le mouvement entier : 120 € manqueraient à la déclaration.
    expect(ligne.textContent).toMatch(/-36,00/)
    expect(ligne.textContent).not.toMatch(/120,00/)
    // Et la catégorie rejoint les postes manquants, où l'on renseigne le poste.
    await screen.findByText('Postes manquants')
  })
})

// UNE ÉCHÉANCE D'EMPRUNT RAPPROCHÉE COMPTE DANS LA 2035 PAR SES INTÉRÊTS ET SON ASSURANCE, JAMAIS PAR SON
// CAPITAL (lib/echeanceEmprunt.ts). Ce que ce bloc garde et qu'aucun test de `src/lib` ne peut voir : que
// l'écran passe le découpage gardé sur les mouvements au moteur, et DISE les échéances de l'exercice que
// rien ne paie — dont les intérêts manquent à la déclaration signée.
describe('ClotureTab — les échéances d’emprunt', () => {
  // 12 000 € à 3,6 % sur 24 mois depuis le 5 janvier 2025 : onze échéances tombent en 2025 (5 février au
  // 5 décembre), la douzième le 5 janvier 2026.
  const EMPRUNT: Emprunt = {
    id: 'emp-1', dossier_id: 'dossier-de-test', nom: 'Prêt matériel', organisme_preteur: 'Banque du Midi',
    capital_initial: 12000, taux_annuel: 3.6, date_debut: '2025-01-05', duree_mois: 24, created_at: '2025-01-05T10:00:00Z', updated_at: '2025-01-05T10:00:00Z',
  }
  const ECHEANCIER = genererEcheancier(EMPRUNT)
  function echeanceRapprochee(numero: number, o: Record<string, unknown> = {}) {
    const e = ECHEANCIER[numero - 1]
    return {
      id: `l-ech-${numero}`, dossier_id: 'dossier-de-test', date: e.date, libelle: 'PRLV ECHEANCE PRET', montant: -540,
      statut: 'rapprochee', piece_id: null, cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false,
      source_fichier: null, libelle_brut: null, created_at: `${e.date}T09:00:00Z`,
      emprunt_id: 'emp-1', emprunt_echeance: numero, emprunt_interets: e.interets, emprunt_assurance: 21.03, ...o,
    }
  }

  it('compte les intérêts et l’assurance d’une échéance rapprochée, jamais le capital', async () => {
    // Le jeu par défaut déclare 720 € de dépenses. L'échéance 2 ajoute 34,55 € d'intérêts (35 au
    // formulaire) et 21,03 € d'assurance (21) : 776 € — et non les 540 € du prélèvement.
    poser()
    faux.parTable.emprunts = [EMPRUNT]
    faux.parTable.lignes_bancaires = [echeanceRapprochee(2)]
    monter(2025)
    const titre = await screen.findByText(/Report sur la déclaration des revenus 2025/)
    within(titre.parentElement!).getByText(/Déficit de 776 € : case 5QE/)
  })

  it('dit les échéances de l’exercice qu’aucun mouvement ne paie, et les intérêts qui manquent', async () => {
    poser()
    faux.parTable.emprunts = [EMPRUNT]
    faux.parTable.lignes_bancaires = [echeanceRapprochee(2)]
    monter(2025)
    const titre = await screen.findByText('Échéances d’emprunt non rapprochées (10)')
    const carte = titre.closest('.card') as HTMLElement
    const manquants = [1, 3, 4, 5, 6, 7, 8, 9, 10, 11].reduce((s, n) => s + ECHEANCIER[n - 1].interets, 0)
    const attendu = (Math.round(manquants * 100) / 100).toFixed(2).replace('.', ',')
    expect(carte.textContent).toContain(`${attendu}`)
    const numeros = within(carte).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[2].textContent)
    expect(numeros).toEqual(['n° 1', 'n° 3', 'n° 4', 'n° 5', 'n° 6', 'n° 7', 'n° 8', 'n° 9', 'n° 10', 'n° 11'])
  })

  // JUSQU'À AUJOURD'HUI POUR L'EXERCICE EN COURS : une échéance à venir n'est pas en retard. Horloge feinte
  // sur `Date` seule — les minuteurs dont `findByText` dépend restent vrais —, au 20 juin 2025 : les
  // échéances 1, 3, 4 et 5 sont passées sans paiement, celles de juillet à décembre pas encore dues.
  it('ne réclame pas les échéances de l’exercice en cours qui ne sont pas encore dues', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2025, 5, 20, 12, 0, 0))
    try {
      poser()
      faux.parTable.emprunts = [EMPRUNT]
      faux.parTable.lignes_bancaires = [echeanceRapprochee(2)]
      monter(2025)
      const titre = await screen.findByText('Échéances d’emprunt non rapprochées (4)')
      const carte = titre.closest('.card') as HTMLElement
      const numeros = within(carte).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[2].textContent)
      expect(numeros).toEqual(['n° 1', 'n° 3', 'n° 4', 'n° 5'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('se tait quand toutes les échéances de l’exercice sont rapprochées — le garde symétrique', async () => {
    poser()
    faux.parTable.emprunts = [EMPRUNT]
    faux.parTable.lignes_bancaires = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((n) => echeanceRapprochee(n))
    monter(2025)
    await screen.findByText(/Report sur la déclaration des revenus 2025/)
    expect(screen.queryAllByText(/Échéances d’emprunt non rapprochées/)).toHaveLength(0)
  })

  it('dit une lecture partielle des emprunts, sans bloquer le formulaire — la 2035 ne les lit pas', async () => {
    poser({ emprunts: 0 })
    faux.parTable.emprunts = [EMPRUNT]
    monter(2025)
    expect(await screen.findByText(/Les emprunts n'ont pas pu être lus en entier/)).toBeTruthy()
    const bouton = await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    expect(bouton.hasAttribute('disabled')).toBe(false)
  })
})

// LE BARÈME DE L'EXERCICE PAS ENCORE PUBLIÉ (an-bareme-km#1, relecture adverse du 01/01/2027) : le barème des revenus 2026,
// repris de 2025, n'était dit que sur la carte Véhicules ; Clôture, où la case BJ se lit, le dit tant que l'exercice n'est pas
// validé, aux mots de `avisDuBaremeAConfirmer`, et se tait avec l'entrée retirée de `BAREMES_A_CONFIRMER`. Au 15/01/2027.
describe('ClotureTab — le barème kilométrique de l’exercice à confirmer', () => {
  const TITRE = /Barème kilométrique à confirmer \(2026\)/
  const VEHICULE_2026 = {
    id: 'v26', dossier_id: 'dossier-de-test', annee: 2026, modele: 'Clio', type: 'voiture', puissance_fiscale: 5, bareme: 'bnc',
    motorisation: 'thermique', carburant: 'diesel', km_professionnel: 8000, inscrit_immobilisations: false,
    amortissements_a_reintegrer: null, created_at: '2026-01-05T10:00:00Z', updated_at: '2026-01-05T10:00:00Z',
  }
  async function monterEn2027(vehicules: Record<string, unknown>[]) {
    poser()
    faux.parTable.pieces = [{ ...PIECE, date_piece: '2026-03-10', created_at: '2026-03-10T09:00:00Z' }]
    faux.parTable.vehicules = vehicules
    monter(2026)
    await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
  }
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-01-15T10:00:00+01:00'))
  })
  afterEach(() => { vi.useRealTimers() })

  it('dit le barème repris près de la 2035 de 2026, aux mots de la carte Véhicules', async () => {
    await monterEn2027([VEHICULE_2026])
    const carte = (await screen.findByText(TITRE)).closest('.card') as HTMLElement
    expect(carte.textContent).toContain(avisDuBaremeAConfirmer(2026)!)
  })

  it('se tait sans kilomètres, et dès que l’entrée se retire à la parution', async () => {
    await monterEn2027([{ ...VEHICULE_2026, km_professionnel: 0 }])
    expect(screen.queryByText(TITRE)).toBeNull()
    cleanup()
    const reprise = BAREMES_A_CONFIRMER.get(2026)!
    ;(BAREMES_A_CONFIRMER as Map<number, typeof reprise>).delete(2026)
    try {
      await monterEn2027([VEHICULE_2026])
      expect(screen.queryByText(TITRE)).toBeNull()
    } finally {
      ;(BAREMES_A_CONFIRMER as Map<number, typeof reprise>).set(2026, reprise)
    }
  })
})

// LE BARÈME COUVRE DÉJÀ L'AMORTISSEMENT DU VÉHICULE (notice de la 2035, tableau des immobilisations ; voir
// lib/forfaitKilometrique.ts) : un matériel de transport du registre amorti l'année où le barème est retenu est
// déduit deux fois, par sa dotation en CH et par le forfait en BJ. Clôture le dit, sans rien corriger.
describe('ClotureTab — l’amortissement d’un véhicule déduit avec le barème', () => {
  const TITRE = /Amortissement d’un véhicule déduit avec le barème/
  const TRANSPORT = {
    id: 'n-transport', dossier_id: null, libelle: 'Matériel de transport', duree_annees_defaut: 5, ordre: 4, compte_immobilisation: '218200',
  }
  const VOITURE = immobilisation({ id: 'i-voiture', libelle: 'Voiture de tournée', nature_id: 'n-transport' })
  const VEHICULE = {
    id: 'v1', dossier_id: 'dossier-de-test', annee: 2025, modele: 'Clio', type: 'voiture', puissance_fiscale: 4, bareme: 'bnc',
    motorisation: 'thermique', carburant: 'diesel', km_professionnel: 8000, inscrit_immobilisations: false,
    amortissements_a_reintegrer: null, created_at: '2025-01-05T10:00:00Z', updated_at: '2025-01-05T10:00:00Z',
  }

  it('signale la dotation d’un matériel de transport l’année où le barème est retenu', async () => {
    poser({}, [VOITURE])
    faux.parTable.natures_immobilisation = [TRANSPORT]
    faux.parTable.vehicules = [VEHICULE]
    monter()

    const titre = await screen.findByText(TITRE)
    const carte = titre.closest('.card')!
    expect(within(carte as HTMLElement).getByText('Voiture de tournée')).toBeDefined()
    expect(carte.textContent).toMatch(/2\s400,00\s€/)
  })

  it('se tait quand le barème n’est pas retenu, ou que le bien n’est pas un véhicule', async () => {
    // Garde SYMÉTRIQUE : sans lui, « la carte signale le véhicule » serait satisfait par une carte affichée à
    // chaque dossier qui amortit quelque chose.
    poser({}, [VOITURE, immobilisation({ id: 'i-ordi', nature_id: 'n-info' })])
    faux.parTable.natures_immobilisation = [TRANSPORT, { ...TRANSPORT, id: 'n-info', libelle: 'Informatique', compte_immobilisation: '218300' }]
    faux.parTable.vehicules = [{ ...VEHICULE, km_professionnel: 0 }]
    monter()

    await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    expect(screen.queryAllByText(TITRE)).toHaveLength(0)
  })

  it('lit les natures du cabinet, qui n’appartiennent à aucun dossier', async () => {
    // Une lecture des seules natures du dossier les perdrait toutes : le véhicule ne serait plus reconnu.
    poser({}, [VOITURE])
    faux.parTable.natures_immobilisation = [TRANSPORT, { ...TRANSPORT, id: 'n-autre', dossier_id: 'autre-dossier', compte_immobilisation: '218300' }]
    faux.parTable.vehicules = [VEHICULE]
    monter()

    expect(await screen.findByText(TITRE)).toBeDefined()
  })

  it('envoie le cadre 7 au formulaire : le véhicule, le total A égal au forfait de BJ, « à saisir » au total B', async () => {
    poser({}, [VOITURE])
    faux.parTable.natures_immobilisation = [TRANSPORT]
    faux.parTable.vehicules = [VEHICULE]
    faux.cadres7 = []
    faux.remplies = []
    URL.createObjectURL = () => 'blob:formulaire'
    URL.revokeObjectURL = () => {}
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    monter()

    const bouton = await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    await act(async () => { bouton.click() })

    expect(faux.cadres7).toHaveLength(1)
    const cadre = faux.cadres7[0] as Cadre7ARemplir
    // Barème 2025, 4 CV, 8 000 km : 8 000 × 0,340 + 1 330 = 4 050 €, la seule part de BJ ici.
    expect(cadre.lignes.map((l) => [l.modele, l.type, l.puissanceFiscale, l.kilometres, l.indemnite])).toEqual([['Clio', 'T', 4, 8000, 4050]])
    expect(cadre.totalA).toBe(4050)
    expect(faux.remplies[0].get('BJ')).toBe(4050)
    expect(cadre.totalB).toBe('a_saisir')
  })

  // CADRE7-Q2 (A), 17/11/2026 : le montant que la carte Véhicules dit devient le total B, et la ligne (B) de la 2035-SD.
  it('le véhicule dit inscrit, avec son montant : le total B au cadre 7 et la ligne (B) de la 2035-SD', async () => {
    poser({}, [VOITURE])
    faux.parTable.natures_immobilisation = [TRANSPORT]
    faux.parTable.vehicules = [{ ...VEHICULE, inscrit_immobilisations: true, amortissements_a_reintegrer: 1200 }]
    faux.cadres7 = []
    faux.declarations2035SD = []
    faux.formulaire2035SDOffert = true
    URL.createObjectURL = () => 'blob:formulaire'
    URL.revokeObjectURL = () => {}
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    monter()

    const remplir = await screen.findByRole('button', { name: /Remplir le formulaire officiel/ }, { timeout: 5000 })
    await act(async () => { remplir.click() })
    const cadre = faux.cadres7[0] as Cadre7ARemplir
    expect(cadre.lignes[0].amortissements).toBe(1200)
    expect(cadre.totalB).toBe(1200)
    await act(async () => { (await screen.findByRole('button', { name: /Déclaration 2035-SD/ })).click() })
    expect(faux.declarations2035SD[0].immobilisations).toMatchObject({ vehiculesSousLeBareme: 1200 })
    vi.restoreAllMocks()
  })

  it('dit le véhicule qui n’a pas trouvé de ligne sur le formulaire', async () => {
    poser({}, [])
    faux.parTable.vehicules = [VEHICULE]
    faux.vehiculesSansLigne = ['Clio']
    URL.createObjectURL = () => 'blob:formulaire'
    URL.revokeObjectURL = () => {}
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    try {
      monter()
      const bouton = await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
      await act(async () => { bouton.click() })
      expect(await screen.findByText(/Cadre 7 : le formulaire n’offre pas de ligne pour Clio/)).toBeDefined()
    } finally {
      faux.vehiculesSansLigne = []
    }
  })

  // saisies-2035#1 (relecture adverse du 01/01/2027) : une écriture libre sous « Indemnités kilométriques » entre dans BJ. Sans
  // véhicule au barème, le PDF partait sans la case de la ligne 23 ni le cadre 7, sans un mot ; avec un véhicule, l'avis parlait
  // d'indemnités « recalculées » sans nommer la cause.
  const FORFAIT_LIBRE = {
    id: 'el-km', dossier_id: 'dossier-de-test', exercice: 2025, numero: 1, date: '2025-12-31', libelle: 'Forfait kilométrique',
    motif: 'Barème', avec_extourne: false, piece_citee_id: null, version: 1, cree_par: 'u-expert', cree_le: '2026-01-05T09:00:00Z',
    modifie_par: null, modifie_le: null,
    lignes: [
      { compte: '625110', sens: 'debit', centimes: 240000, poste_2035: 'Indemnités kilométriques', compte_lib: null },
      { compte: '108000', sens: 'credit', centimes: 240000, poste_2035: null, compte_lib: null },
    ],
  }
  it('dit un forfait dans BJ qu’aucun véhicule au barème ne porte : ni la ligne 23 ni le cadre 7 ne le reçoivent', async () => {
    poser({}, [])
    faux.parTable.ecritures_libres = [FORFAIT_LIBRE]
    faux.cadres7 = []
    URL.createObjectURL = () => 'blob:formulaire'
    URL.revokeObjectURL = () => {}
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    monter(2025, false)
    const bouton = await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    await act(async () => { bouton.click() })
    expect(faux.cadres7).toEqual([null])
    expect(sansInsecables(await screen.findByText(/Cadre 7 : BJ porte/))).toContain('Cadre 7 : BJ porte 2 400,00 € sous « Indemnités '
      + 'kilométriques » qu’aucun véhicule au barème de la carte Véhicules ne donne — une écriture libre, une pièce ou un mouvement '
      + 'classé sous ce poste : la case de l’évaluation forfaitaire (ligne 23), le total A et le cadre 7 restent vides sur le PDF, à '
      + 'porter à la main si c’est une évaluation au barème.')
    vi.restoreAllMocks()
  })

  it('avec un véhicule, l’écart nomme la somme classée sous le poste hors de la carte Véhicules', async () => {
    poser({}, [])
    faux.parTable.vehicules = [VEHICULE]
    faux.parTable.ecritures_libres = [FORFAIT_LIBRE]
    URL.createObjectURL = () => 'blob:formulaire'
    URL.revokeObjectURL = () => {}
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    monter(2025, false)
    const bouton = await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    await act(async () => { bouton.click() })
    // Barème 2025, 4 CV, 8 000 km : 4 050 € ; la 2035 en porte 6 450 avec l'écriture.
    expect(sansInsecables(await screen.findByText(/Cadre 7 : les indemnités des véhicules au barème/))).toContain('Cadre 7 : les '
      + 'indemnités des véhicules au barème (4 050,00 €) ne font pas celles que la 2035 montrée porte sous « Indemnités kilométriques » '
      + '(6 450,00 €) — une somme classée sous ce poste hors de la carte Véhicules (écriture libre, pièce, mouvement), ou un barème '
      + 'changé depuis la validation : leurs montants et le total A sont laissés vides.')
    vi.restoreAllMocks()
  })

  it('dit une lecture partielle des natures', async () => {
    poser({ natures_immobilisation: 0 }, [VOITURE])
    faux.parTable.natures_immobilisation = [TRANSPORT]
    faux.parTable.vehicules = [VEHICULE]
    monter()

    expect(await screen.findByText(/Les natures d’immobilisation n'ont pas pu être lues en entier/)).toBeDefined()
    expect(screen.queryAllByText(TITRE)).toHaveLength(0)
  })
})

// LE CARBURANT SOUS LE BARÈME (VEH-Q1, relecture du 03/11/2026, D2) : la catégorie commune « Carburant / déplacements » porte
// le poste « Frais de déplacement », que la carte « Frais de véhicule comptés deux fois » laisse passer à dessein. L'année où
// le barème est retenu, Clôture nomme chacune de ses dépenses : sa date, son montant, sa catégorie — jamais un tiers.
describe('ClotureTab — le carburant sous le barème kilométrique', () => {
  const TITRE = /^Carburant sous le barème kilométrique/
  const CARBURANT = {
    id: 'cat-carb', dossier_id: null, code: 'carburant_deplacements', libelle: 'Carburant / déplacements', ordre: 4,
    compte_comptable: '625100', poste_2035: 'Frais de déplacement',
  }
  const PLEIN = { ...PIECE, id: 'p-plein', categorie_id: 'cat-carb', date_piece: '2025-05-06', montant_ttc: 110, tiers: 'STATION FICTIVE' }
  const VEHICULE = {
    id: 'v1', dossier_id: 'dossier-de-test', annee: 2025, modele: 'Clio', type: 'voiture', puissance_fiscale: 4, bareme: 'bnc',
    motorisation: 'thermique', carburant: 'diesel', km_professionnel: 8000, inscrit_immobilisations: false,
    amortissements_a_reintegrer: null, created_at: '2025-01-05T10:00:00Z', updated_at: '2025-01-05T10:00:00Z',
  }

  it('nomme la dépense de la catégorie l’année où le barème est retenu, sans son tiers', async () => {
    poser()
    faux.parTable.categories = [CATEGORIE, CARBURANT]
    faux.parTable.pieces = [PIECE, PLEIN]
    faux.parTable.vehicules = [VEHICULE]
    monter()

    const carte = (await screen.findByText(TITRE)).closest('.card') as HTMLElement
    const ligne = within(carte).getByText('06/05/2025').closest('tr')!
    within(ligne).getByText('Carburant / déplacements')
    expect(ligne.textContent).toMatch(/110,00\s€/)
    expect(carte.textContent).not.toMatch(/STATION FICTIVE/)
  })

  it('se tait sans barème — le garde symétrique', async () => {
    poser()
    faux.parTable.categories = [CATEGORIE, CARBURANT]
    faux.parTable.pieces = [PIECE, PLEIN]
    monter()

    await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    expect(screen.queryAllByText(TITRE)).toHaveLength(0)
  })
})

// LA 2035 SE RETROUVE-T-ELLE DANS LES ÉCRITURES ? (ligne 26.6, étape c — lib/concordance2035.ts). Le calcul est
// éprouvé à part, sur des écritures produites par les vrais générateurs ; ce qui se joue ici est le CÂBLAGE :
// que l'écran lise TOUT le brouillon et l'ouverture, qu'il ne conclue pas sur une lecture partielle, et que la
// carte dise, sous chaque formulaire, ce qui manque au FEC et où le corriger.
describe('ClotureTab — la concordance de la 2035 avec les écritures', () => {
  const ECRITURE = {
    id: 'e1', dossier_id: 'dossier-de-test', piece_id: 'p1', ligne_bancaire_id: null, date: '2025-03-10', compte: '606100',
    libelle: 'FOURNISSEUR', montant: 120, sens: 'debit', statut: 'proposee', created_at: '2025-03-11T09:00:00Z',
    immobilisation_id: null, vehicule_id: null, declaration_tva_id: null,
  }
  const CONCORDE = /La 2035 se retrouve dans les écritures de l’exercice/
  const carte = async () => within((await screen.findByText(/Concordance avec les écritures — 2025/)).closest('.card') as HTMLElement)

  function poserSansCotisation() {
    poser({}, [], [])
    faux.parTable.ecritures_brouillon = [ECRITURE]
    faux.parTable.a_nouveaux = []
  }

  it('dit que la 2035 se retrouve dans les écritures quand le brouillon la porte', async () => {
    poserSansCotisation()
    monter()
    const c = await carte()
    c.getByText(CONCORDE)
    expect(c.queryAllByText(/ne se retrouve/)).toHaveLength(0)
  })

  // SUR TÉLÉPHONE, LE TABLEAU DES TOTAUX SE REPLIE EN FICHES, comme celui des écarts : quatre colonnes dans 330 pixels
  // renvoyaient le signe € à la ligne sous chaque montant (vu sur capture, 390 pixels). Replié, chaque montant garde
  // le libellé de sa colonne — c'est `data-libelle` qui le porte, et l'enveloppe qui décide du repli.
  it('le tableau des totaux se replie en fiches, chaque montant portant le libellé de sa colonne', async () => {
    poserSansCotisation()
    monter()
    const c = await carte()
    const tableau = c.getByText('Écritures de l’exercice').closest('table')!
    expect(tableau.className).toContain('table-empilable')
    expect(tableau.parentElement!.className.split(/\s+/)).toContain('tableau-adaptable')
    expect([...tableau.querySelectorAll('tbody td')].map((td) => td.getAttribute('data-libelle')))
      .toEqual([null, 'Recettes', 'Dépenses', 'Recettes − dépenses des lignes', null, 'Recettes', 'Dépenses', 'Recettes − dépenses des lignes'])
  })

  // Payée : « Générer » l'écrirait (DEMO2-Q4 n'écarte qu'une pièce qu'aucun paiement ne règle).
  const PAYEE_EN_MARS = {
    id: 'l-mars', dossier_id: 'dossier-de-test', date: '2025-03-12', libelle: 'PRLV FOURNISSEUR', montant: -120,
    statut: 'rapprochee', piece_id: 'p1', cotisation_id: null, prelevement_personnel: false,
    source_fichier: null, libelle_brut: null, created_at: '2025-03-13T09:00:00Z',
  }

  it('nomme la source qui manque au brouillon, et l’onglet où l’écrire', async () => {
    poserSansCotisation()
    faux.parTable.ecritures_brouillon = []
    faux.parTable.lignes_bancaires = [PAYEE_EN_MARS]
    monter()
    const c = await carte()
    c.getByText(/1 source de la 2035 ne se retrouve pas dans les écritures de l’exercice/)
    c.getByText('1 sans écriture')
    c.getByText('FOURNISSEUR')
    c.getByText(/aucune écriture ne la porte : à écrire/)
    c.getByText('Écritures')
    expect(c.queryAllByText(CONCORDE)).toHaveLength(0)
  })

  // DEMO2-Q4 (A) : sans aucun paiement, rien ne s'écrit d'elle — la carte le dit, et renvoie à Banque, pas au bouton.
  it('une pièce qu’aucun paiement ne règle : elle attend son paiement, à rapprocher dans Banque', async () => {
    poserSansCotisation()
    faux.parTable.ecritures_brouillon = []
    monter()
    const c = await carte()
    c.getByText(/1 source de la 2035 ne se retrouve pas dans les écritures de l’exercice/)
    c.getByText('1 pièce qui attend son paiement')
    c.getByText(/faute de paiement connu : rien ne s’écrit pour elle avant son paiement, à rapprocher dans Banque/)
    c.getByText('Banque')
    expect(c.queryAllByText(/à écrire$/)).toHaveLength(0)
  })

  it('lit TOUT le brouillon : une écriture d’un autre exercice dit pourquoi elle manque à celui-ci', async () => {
    poserSansCotisation()
    faux.parTable.ecritures_brouillon = [{ ...ECRITURE, date: '2024-12-30' }]
    monter()
    const c = await carte()
    c.getByText(/Son écriture est datée de 2024, la 2035 la compte cet exercice : à régénérer/)
  })

  it('dit pourquoi la 2035 ne compte pas une écriture : sa pièce n’est pas validée', async () => {
    // Le câblage du contexte : seules les pièces VALIDÉES que l'écran a lues font foi.
    poserSansCotisation()
    faux.parTable.ecritures_brouillon = [ECRITURE, { ...ECRITURE, id: 'e2', piece_id: 'p-attente', libelle: 'EN ATTENTE' }]
    monter()
    const c = await carte()
    c.getByText('1 pièce non validée')
    c.getByText(/Écriture d’une pièce qui n’est pas validée/)
    c.getByText('Justificatifs')
  })

  it('dit pourquoi la 2035 ne compte pas une écriture : c’est la facture d’un bien du registre', async () => {
    // La 2035 compte le bien par sa dotation ; sa facture passée en charge est la charge de trop.
    poserSansCotisation()
    faux.parTable.immobilisations = [immobilisation({ nature_id: 'n1' })]
    monter()
    const c = await carte()
    c.getByText(/1 facture d’un bien du registre/)
    c.getByText(/Écriture en charge de la facture d’un bien du registre/)
  })

  it('ne conclut pas sur une lecture partielle des écritures, et laisse remplir le formulaire', async () => {
    // La 2035 ne dépend pas des écritures : leur lecture partielle suspend la concordance, pas la déclaration.
    poserSansCotisation()
    faux.muetApresParTable = { ecritures_brouillon: 0 }
    monter()
    const c = await carte()
    c.getByText(/La concordance ne peut pas conclure/)
    expect(c.queryAllByText(CONCORDE)).toHaveLength(0)
    expect(c.queryAllByText(/ne se retrouve/)).toHaveLength(0)
    const bouton = await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    expect(bouton.hasAttribute('disabled')).toBe(false)
  })

  it('ne conclut pas sur une lecture partielle de l’ouverture', async () => {
    poserSansCotisation()
    faux.parTable.a_nouveaux = [{ id: 'an', date: '2026-01-01' }]
    faux.muetApresParTable = { a_nouveaux: 0 }
    monter()
    const c = await carte()
    c.getByText(/La concordance ne peut pas conclure/)
  })

  it('ne conclut pas non plus quand une entrée de la déclaration est lue en partie', async () => {
    poserSansCotisation()
    faux.muetApresParTable = { pieces: 0 }
    monter()
    const c = await carte()
    c.getByText(/La concordance ne peut pas conclure/)
  })

  it('ne compare rien d’un exercice antérieur à l’ouverture d’un dossier repris', async () => {
    poserSansCotisation()
    faux.parTable.ecritures_brouillon = []
    faux.parTable.a_nouveaux = [{ id: 'an', date: '2026-01-01' }]
    monter()
    const c = await carte()
    c.getByText(/Exercice antérieur à l'ouverture du dossier \(01\/01\/2026\)/)
    expect(c.queryAllByText(/ne se retrouve/)).toHaveLength(0)
  })

  it('dit la CSG déductible sans en faire un écart', async () => {
    // 3 000 € prélevés, dont 970 € de CSG-CRDS au 108000 : 2 030 € au 646000, et 680 € déductibles en BV.
    poser({}, [], [cotisation('c1', { montant_verse: null, montant_appele: 3000, montant_csg_crds: 970 })])
    faux.parTable.lignes_bancaires = [{
      id: 'l-c', dossier_id: 'dossier-de-test', date: '2025-03-07', libelle: 'PRLV URSSAF', montant: -3000, statut: 'rapprochee',
      piece_id: null, cotisation_id: 'c1', categorie_id: null, taux_tva: null, prelevement_personnel: false,
      source_fichier: null, libelle_brut: null, created_at: '2025-03-08T09:00:00Z',
    }]
    const cotis = (o: Record<string, unknown>) => ({ ...ECRITURE, piece_id: null, ligne_bancaire_id: 'l-c', date: '2025-03-07', libelle: 'PRLV URSSAF', ...o })
    faux.parTable.ecritures_brouillon = [
      ECRITURE,
      cotis({ id: 'e2', compte: '646000', montant: 2030 }),
      cotis({ id: 'e3', compte: '108000', montant: 970 }),
      cotis({ id: 'e4', compte: '512000', montant: 3000, sens: 'credit' }),
    ]
    faux.parTable.a_nouveaux = []
    monter()
    const c = await carte()
    c.getByText(CONCORDE)
    c.getByText(/La CSG déductible \(680,00\s€, case BV\) n’a pas d’écriture, et ce n’est pas un écart/)
  })

  it('ne s’affiche pas pour un dossier tenu en engagement, qui ne produit pas de 2035', async () => {
    poserSansCotisation()
    render(
      <ContexteDossier annee={2025}>
        <ClotureTab codeNaf={null} statutTva={null} dossierId="dossier-de-test" assujettiTva={true} periodiciteTva="trimestrielle" ventesParLesFactures={false} modele={ENGAGEMENT} />
      </ContexteDossier>,
    )
    await screen.findByText(/La 2035 n’est pas produite pour ce dossier/)
    expect(screen.queryAllByText(/Concordance avec les écritures/)).toHaveLength(0)
  })
})

// UNE CASE NÉGATIVE NE SE DÉPOSE PAS (lib/cases2035.ts) : un poste que ses remboursements font passer sous zéro
// garde son signe — le moteur le retournait en dépense —, et quand il emporte sa case, Clôture le dit.
describe('ClotureTab — une case négative', () => {
  const FRAIS = {
    id: 'cat-frais', dossier_id: null, code: 'frais_bancaires', libelle: 'Frais bancaires', ordre: 7,
    compte_comptable: '627000', poste_2035: 'Frais financiers',
  }
  const mouvement = (o: Record<string, unknown>) => ({
    id: 'l-geste', dossier_id: 'dossier-de-test', date: '2025-06-10', libelle: 'GESTE COMMERCIAL', montant: 3, statut: 'rapprochee',
    piece_id: null, cotisation_id: null, categorie_id: 'cat-frais', taux_tva: null, prelevement_personnel: false,
    source_fichier: null, libelle_brut: null, created_at: '2025-06-11T09:00:00Z', ...o,
  })

  it('la dit, avec ses postes, et ne compte plus le remboursement en dépense', async () => {
    // 3 € remboursés, aucun frais payé dans l'exercice : la case BN vaut −3 €, et le résultat gagne 3 €.
    poser({}, [], [])
    faux.parTable.categories = [CATEGORIE, FRAIS]
    faux.parTable.lignes_bancaires = [mouvement({})]
    monter()
    const titre = await screen.findByText(/Case négative \(1\)/)
    // La case et son poste portent ici le même nom : la ligne se lit cellule par cellule.
    const ligne = within(titre.closest('.card') as HTMLElement).getByText('BN').closest('tr') as HTMLElement
    const cellules = [...ligne.querySelectorAll('td')].map((td) => td.textContent?.replace(/\s/g, ' '))
    expect(cellules).toEqual(['2025', 'BNFrais financiers', 'Frais financiers', expect.stringMatching(/^[−-]3,00 €$/)])
    // 120 € d'achat, 3 € de remboursement : un déficit de 117 €, pas de 123 €.
    const report = await screen.findByText(/Report sur la déclaration des revenus 2025/)
    within(report.parentElement!).getByText(/Déficit de 117 € : case 5QE/)
  })

  it('se tait quand la case reste positive — le garde symétrique', async () => {
    poser({}, [], [])
    faux.parTable.categories = [CATEGORIE, FRAIS]
    faux.parTable.lignes_bancaires = [mouvement({ id: 'l-frais', montant: -8.5 }), mouvement({})]
    monter()
    await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    expect(screen.queryAllByText(/Case négative/)).toHaveLength(0)
  })
})

// LES CASES « DONT » DÉDUITES (étape 2035S1, le 01/11/2026) : ce que l'écran garde, et que cases2035.test.ts ne voit pas —
// que le formulaire MONTRE BT tirée des échéances lues, et que la carte de la part de BK que rien ne qualifie paraisse
// sur un poste générique, et se taise sans lui (2035S-Q2, (A)).
describe('ClotureTab — les cases « dont » BT et la part de BK sans nature', () => {
  const GENERIQUE = {
    id: 'cat-csp', dossier_id: null, code: 'csp', libelle: 'Prévoyance', ordre: 2, compte_comptable: '646100',
    poste_2035: 'Charges sociales personnelles',
  }
  const PREVOYANCE = {
    ...PIECE, id: 'p-csp', categorie_id: 'cat-csp', montant_ht: 500, montant_tva: 0, montant_ttc: 500, date_piece: '2025-04-10',
  }
  const montantDeLaCase = (code: string) => {
    const tr = screen.getAllByText(code).map((e) => e.closest('tr')).find((t) => t?.closest('table')?.querySelector('th')?.textContent === 'Case')
    return tr?.querySelectorAll('td')[3]?.textContent?.replace(/\s/g, ' ')
  }

  it('montre BT, la part des échéances, et dit la part de BK qu’une catégorie au poste générique ne qualifie pas', async () => {
    poser()
    faux.parTable.categories = [CATEGORIE, GENERIQUE]
    faux.parTable.pieces = [PIECE, PREVOYANCE]
    monter(2025, false)
    const carte = within((await screen.findByText('Charges sociales personnelles sans nature dite (1)')).closest('.card') as HTMLElement)
    expect(carte.getByText(/Exercice 2025 : BK porte/).textContent?.replace(/\s/g, ' ')).toBe(
      'Exercice 2025 : BK porte 500,00 € dont la nature, obligatoire ou facultative, n’est pas dite (sur 1 100,00 €).')
    expect(montantDeLaCase('BT')).toBe('600,00 €')
    expect(montantDeLaCase('BK')).toBe('1 100,00 €')
    // BT se lit SOUS BK, sa porteuse (parcours de la démonstration, 04/12/2026) : au-dessus, il passait pour le « dont » de la
    // rangée d'avant.
    const table = screen.getAllByText('BK').map((e) => e.closest('table')).find((t) => t?.querySelector('th')?.textContent === 'Case')!
    const codes = [...table.querySelectorAll('tbody tr')].map((tr) => tr.querySelector('td')?.textContent)
    expect(codes.indexOf('BT')).toBe(codes.indexOf('BK') + 1)
  })

  // 24/12/2026 : à 390 pixels, la colonne du libellé faisait défiler le tableau des cases de côté (parcoursDuCabinet.mjs). Il se
  // replie en fiches sur téléphone seulement (`table-empilable-etroite`), chaque cellule portant le libellé de sa colonne ; le
  // libellé et sa précision forment un seul bloc, sans quoi la rangée souple de la fiche les écrasait jusqu'à couper leurs mots.
  it('le tableau des cases se replie en fiches sur téléphone, chaque cellule portant le libellé de sa colonne', async () => {
    poser()
    faux.parTable.categories = [CATEGORIE, GENERIQUE]
    faux.parTable.pieces = [PIECE, PREVOYANCE]
    monter(2025, false)
    await screen.findByText('Charges sociales personnelles sans nature dite (1)')
    const table = screen.getAllByText('BK').map((e) => e.closest('table')).find((t) => t?.querySelector('th')?.textContent === 'Case')!
    expect(table.className.split(/\s+/)).toContain('table-empilable-etroite')
    expect(table.parentElement!.className.split(/\s+/)).toContain('tableau-adaptable')
    const ligne = screen.getAllByText('BK').map((e) => e.closest('tr')).find((t) => t?.closest('table') === table)!
    expect([...ligne.querySelectorAll('td')].map((td) => td.getAttribute('data-libelle'))).toEqual(['Case', 'Ligne', 'Libellé', 'Montant'])
    expect(ligne.querySelectorAll('td')[2].children).toHaveLength(1)
  })

  // REL2035-Q2 (A), 28/11/2026 : une écriture libre de l'expert-comptable sous un poste générique de BK n'a pas de catégorie à
  // ranger ; la carte le dit.
  it('dit qu’une écriture libre sous un poste générique de BK y reste sans nature', async () => {
    poser()
    faux.parTable.ecritures_libres = [{
      id: 'el1', dossier_id: 'dossier-de-test', exercice: 2025, numero: 1, date: '2025-06-30', libelle: 'Prévoyance reclassée',
      motif: 'Payée du compte personnel', avec_extourne: false, piece_citee_id: null, version: 1, cree_par: 'u-expert',
      cree_le: '2025-07-01T09:00:00Z', modifie_par: null, modifie_le: null,
      lignes: [
        { compte: '646100', sens: 'debit', centimes: 30000, poste_2035: 'Charges sociales personnelles', compte_lib: null },
        { compte: '108000', sens: 'credit', centimes: 30000, poste_2035: null, compte_lib: null },
      ],
    }]
    monter(2025, false)
    const carte = within((await screen.findByText('Charges sociales personnelles sans nature dite (1)')).closest('.card') as HTMLElement)
    expect(carte.getByText(/Exercice 2025 : BK porte/).textContent?.replace(/\s/g, ' ')).toMatch(
      /BK porte 300,00 € .*Dont 300,00 € par des écritures libres de l’expert-comptable sous un poste générique de BK : elles y restent sans nature/)
  })

  it('se tait sans poste générique : BK n’est faite que des échéances — le garde symétrique', async () => {
    poser()
    monter(2025, false)
    await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    expect(screen.queryAllByText(/Charges sociales personnelles sans nature dite/)).toHaveLength(0)
    expect(montantDeLaCase('BT')).toBe('600,00 €')
    expect(montantDeLaCase('BK')).toBe('600,00 €')
  })
})

// VALIDER UN EXERCICE (ligne 26.6, étape d). Ce que la carte garde, et qu'aucun test de `src/lib` ne voit : que
// l'écran LISE ce dont les préalables dépendent, réserve le geste au chef, nomme ce qu'on perd, n'appelle la base
// qu'une fois, envoie la numérotation et la 2035 qu'il affiche — et qu'un exercice validé montre la 2035 qui a été
// validée, pas un calcul d'aujourd'hui.
describe('ClotureTab — valider l’exercice', () => {
  const PIECE_EUR = { ...PIECE, devise: 'EUR', taux_change: null }
  const PAIEMENT = {
    id: 'l1', dossier_id: 'dossier-de-test', date: '2025-03-12', libelle: 'PRLV FOURNISSEUR', montant: -120,
    statut: 'rapprochee', piece_id: 'p1', cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false,
    emprunt_id: null, ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, source_fichier: 'releve.pdf', libelle_brut: null,
    created_at: '2025-03-13T09:00:00Z',
  }
  const ECRITURE = {
    id: 'e1', dossier_id: 'dossier-de-test', piece_id: 'p1', ligne_bancaire_id: null, date: '2025-03-12', compte: '606100',
    libelle: 'FOURNISSEUR', montant: 120, sens: 'debit', statut: 'proposee', immobilisation_id: null, vehicule_id: null, declaration_tva_id: null,
    ...NON_VALIDEE, created_at: '2025-03-13T09:00:00Z',
  }
  const BANQUE = { ...ECRITURE, id: 'e2', compte: '512000', sens: 'credit', ligne_bancaire_id: 'l1' }
  const VALIDE = {
    dossier_id: 'dossier-de-test', annee: 2025, valide_le: '2026-01-15T10:00:00Z', valide_par: 'chef', mode_comptable: 'tresorerie',
    nb_lignes: 2, nb_ecritures: 1, total_debit: 120, total_credit: 120, empreinte_precedente: null, empreinte: 'a'.repeat(64),
  }
  // Une facture émise validée, envoyée par Super PDP (ligne 28.6) : sa vente revient comme pièce.
  const FACTURE_EMISE = {
    id: 'f1', dossier_id: 'dossier-de-test', statut: 'validee', type: 'facture', numero: 'F2025-0001', date_emission: '2025-06-01',
    emetteur_siret: '12345678900012', superpdp_invoice_id: 4242,
  }
  const INSTANTANE = {
    version: 1, annee: 2025, cases: { BA: 999 }, formulaire: { BA: 999 }, totalRecettes: 0, totalDepenses: 999, resultat: -999,
    postes: [{ poste: 'Achats', nature: 'depense', montant: 999, nbPieces: 1, nbMouvements: 0 }],
    entete: { nom: 'Nom validé', activite: 'Activité validée', siret: '98765432109876' },
  }

  // Un exercice tenu : la pièce payée, son écriture au brouillon, rien en suspens.
  function poserTenu() {
    poser({}, [], [])
    faux.parTable.pieces = [PIECE_EUR]
    faux.parTable.lignes_bancaires = [PAIEMENT]
    faux.parTable.ecritures_brouillon = [ECRITURE, BANQUE]
    faux.parTable.exercices_valides = []
    faux.estChef = true
    faux.appels = []
    faux.reponses = {}
    faux.remplies = []
    faux.entetes = []
    faux.apresValidation = null
    faux.apresRefus = null
    faux.apresValidationReportes = []
    relirePage.mockClear()
  }
  // Un solde reporté au 1er janvier suivant, tel que la base l'écrit.
  const reporte = (compte: string, libelle: string, sens: 'debit' | 'credit', montant: number, date = '2026-01-01') => ({
    id: `sr-${compte}-${date}`, dossier_id: 'dossier-de-test', date, compte, libelle, sens, montant,
    source_nom: `Exercice ${Number(date.slice(0, 4)) - 1} validé`, source_empreinte: 'a'.repeat(64), created_at: '2026-01-15T10:00:00Z',
    compte_lib: null, ecriture_lib: null,
  })
  // Ce que la page du dossier relit après une validation : les exercices validés, que chaque onglet consulte pour
  // savoir ce qui est figé (ExercicesValidesContext).
  const relirePage = vi.fn(async () => {})
  const confirmer = (reponse: boolean) => {
    const messages: string[] = []
    vi.spyOn(window, 'confirm').mockImplementation((m?: string) => { messages.push(m ?? ''); return reponse })
    return messages
  }
  const monterAvec = (onNavigate = vi.fn(), codeNaf: string | null = null) => {
    render(
      <ContexteDossier annee={2025} relire={relirePage}>
        <ClotureTab codeNaf={codeNaf} statutTva={null} dossierId="dossier-de-test" assujettiTva={false} periodiciteTva="trimestrielle" ventesParLesFactures={false} modele={TRESORERIE} onNavigate={onNavigate} />
      </ContexteDossier>,
    )
    return onNavigate
  }
  const carte = async () => within((await screen.findByRole('heading', { name: 'Valider l’exercice 2025' })).closest('.card') as HTMLElement)
  // Ce que la base fait d'une validation acceptée : elle garde l'exercice, avec la 2035 reçue.
  const accepter = () => {
    faux.reponses.valider_exercice = { data: { annee: 2025, lignes: 2, ecritures: 1 }, error: null }
  }

  it('dit ce qui empêche de valider, et mène à l’écran où le lever', async () => {
    poserTenu()
    faux.parTable.ecritures_brouillon = []
    const onNavigate = monterAvec()
    const c = await carte()
    c.getByText('Avant de valider')
    c.getByText(/pièces? validées? de l'exercice sans écriture/)
    expect((c.getByRole('button', { name: 'Valider l’exercice 2025' }) as HTMLButtonElement).disabled).toBe(true)
    await act(async () => {
      fireEvent.click(within(c.getByText(/sans écriture : générer/).closest('li') as HTMLElement).getByRole('button', { name: 'Écritures' }))
    })
    expect(onNavigate).toHaveBeenCalledWith('ecritures')
  })

  // LE DOSSIER CONSERVÉ (ligne 44, INAL5 ; 04/12/2026) : la garde `garder_dossier_conserve` refuserait l'exercice validé. La
  // carte le dit avant le clic, aux mots de la base, et mène à l'onglet Informations, où la conservation se lève ; levée, rien.
  it('un dossier conservé retient la validation, aux mots de la base, et mène à l’onglet Informations', async () => {
    poserTenu()
    faux.parTable.conservations_des_dossiers = [
      { id: 'c0', dossier_id: 'dossier-de-test', jusqu_au: '2034-12-31', levee_le: '2026-01-02T10:00:00Z' },
      { id: 'c1', dossier_id: 'dossier-de-test', jusqu_au: '2035-12-31', levee_le: null },
    ]
    const onNavigate = monterAvec()
    const c = await carte()
    const ligne = c.getByText(/Ce dossier est conservé jusqu’au 31\/12\/2035/).closest('li') as HTMLElement
    expect(sansInsecables(ligne)).toContain('Ce dossier est conservé jusqu’au 31/12/2035 : aucun exercice ne s’y valide plus. '
      + 'La conservation se lève dans l’onglet Informations.')
    expect((c.getByRole('button', { name: 'Valider l’exercice 2025' }) as HTMLButtonElement).disabled).toBe(true)
    await act(async () => { fireEvent.click(within(ligne).getByRole('button')) })
    expect(onNavigate).toHaveBeenCalledWith('informations')
    cleanup()

    // Levée : plus rien, et la validation s'offre.
    poserTenu()
    faux.parTable.conservations_des_dossiers = [
      { id: 'c1', dossier_id: 'dossier-de-test', jusqu_au: '2035-12-31', levee_le: '2026-11-02T10:00:00Z' },
    ]
    monterAvec()
    const d = await carte()
    expect(d.queryByText(/Ce dossier est conservé/)).toBeNull()
    expect((d.getByRole('button', { name: 'Valider l’exercice 2025' }) as HTMLButtonElement).disabled).toBe(false)
  })

  // PATIENT-FEC-Q1 : la demande de validation porte les pièces telles que leurs écritures les lisent, sous la règle du tiers d'une
  // pièce « autre » d'un dossier de santé. Baissé : aucun compte des imports, la validation offerte comme hier. Levé : elle attend la
  // règle, le dit, puis s'offre.
  it('baissé : la règle du tiers ne lit rien et ne retient pas la validation', async () => {
    poserTenu()
    monterAvec(vi.fn(), '86.90D')
    const c = await carte()
    expect((c.getByRole('button', { name: 'Valider l’exercice 2025' }) as HTMLButtonElement).disabled).toBe(false)
    expect(faux.comptesEnTete).toEqual([])
  })

  it('levé : la validation attend le compte des imports, le dit, puis s’offre', async () => {
    poserTenu()
    drapeauTiers.leve = true
    let relacher = () => {}
    faux.attentes.imports_assurance_maladie = new Promise<void>((r) => { relacher = r })
    monterAvec(vi.fn(), '86.90D')
    expect((await screen.findAllByText(new RegExp(MOTIF_DU_TIERS_NON_LU))).length).toBeGreaterThan(0)
    expect(screen.queryAllByRole('button', { name: 'Valider l’exercice 2025' }).every((b) => (b as HTMLButtonElement).disabled)).toBe(true)
    await act(async () => { relacher() })
    const c = await carte()
    await waitFor(() => expect((c.getByRole('button', { name: 'Valider l’exercice 2025' }) as HTMLButtonElement).disabled).toBe(false))
    expect([...faux.comptesEnTete].sort()).toEqual(['imports_assurance_maladie', 'imports_factures_assurance_maladie'])
    delete faux.attentes.imports_assurance_maladie
  })

  it('une conservation illisible suspend la validation, comme toute lecture partielle', async () => {
    poserTenu()
    faux.muetApresParTable = { conservations_des_dossiers: 0 }
    faux.parTable.conservations_des_dossiers = [{ id: 'c1', dossier_id: 'dossier-de-test', jusqu_au: '2035-12-31', levee_le: null }]
    monterAvec()
    expect((await screen.findAllByText(/la conservation du dossier/)).length).toBeGreaterThan(0)
    expect(screen.queryByText(/Ce dossier est conservé jusqu’au/)).toBeNull()
    expect(screen.queryAllByRole('button', { name: 'Valider l’exercice 2025' }).every((b) => (b as HTMLButtonElement).disabled)).toBe(true)
  })

  // MCBR-Q2 (A) : un second compte bancaire tient son propre 512 depuis le 01/01/2026, sans solde lisible sur ses relevés au
  // 31/12/2025 — l'ouverture de 2026 ne s'éclaterait jamais, une fois 2025 figé. La validation de 2025 se retient, aux mots du
  // refus de l'éclatement, et la carte mène à Banque ; son relevé du 31/12/2025 importé (un solde nul : rien à éclater), plus rien.
  it('un second compte sans son solde du 31/12/2025, qui tient son 512 dès 2026, retient la validation de 2025', async () => {
    poserTenu()
    const compte = (id: string, o: Record<string, unknown>) => ({
      id, dossier_id: 'dossier-de-test', fin_d_identifiant: null, ouvert_le: null, clos_le: null, ...o,
    })
    faux.parTable.comptes_bancaires = [
      compte('cb-p', { libelle: 'Compte principal', principal: true, compte: null, compte_propre_depuis: null }),
      compte('cb-s', { libelle: 'Livret fictif', principal: false, compte: '512200', compte_propre_depuis: '2026-01-01', ouvert_le: '2024-06-01' }),
    ]
    faux.parTable.lignes_bancaires = [{ ...PAIEMENT, compte_bancaire_id: 'cb-p' }]
    const releve = (id: string, compteId: string, initial: number, final: number) => ({
      id, dossier_id: 'dossier-de-test', compte_bancaire_id: compteId, source_fichier: null, solde_initial: initial, solde_final: final,
      somme_mouvements: final - initial, ecart: 0, coherent: true, periode_debut: '2025-01-01', periode_fin: '2025-12-31',
      created_at: '2026-01-05T00:00:00Z',
    })
    faux.parTable.controles_releves_bancaires = [releve('r-p', 'cb-p', 0, -120)]
    const onNavigate = monterAvec()
    const c = await carte()
    const ligne = c.getByText(/« Livret fictif » ne se lit sur aucun de ses relevés contrôlés/).closest('li') as HTMLElement
    expect(sansInsecables(ligne)).toContain('Le solde au 31/12/2025 du compte bancaire « Livret fictif » ne se lit sur aucun de ses relevés '
      + 'contrôlés : importer le relevé qui finit ce jour-là, ou celui qui le couvre, avant d\'éclater l\'ouverture de la banque.')
    expect(ligne.textContent).toContain('l’exercice 2026 ne se validerait plus')
    expect((c.getByRole('button', { name: 'Valider l’exercice 2025' }) as HTMLButtonElement).disabled).toBe(true)
    await act(async () => { fireEvent.click(within(ligne).getByRole('button', { name: 'Banque' })) })
    expect(onNavigate).toHaveBeenCalledWith('banque')
    cleanup()

    faux.parTable.controles_releves_bancaires = [releve('r-p', 'cb-p', 0, -120), releve('r-s', 'cb-s', 0, 0)]
    monterAvec()
    const apres = await carte()
    expect(apres.queryAllByText(/ne se lit sur aucun de ses relevés contrôlés/)).toHaveLength(0)
    expect(apres.queryAllByText(/l’exercice 2026 ne se validerait plus/)).toHaveLength(0)
  })

  // D4 (relecture du 03/11/2026) : la carte « Cases « dont » incohérentes » PEUT paraître — un remboursement de cotisations
  // classé en charge fait baisser BK sans toucher BT — et se tait une fois l'exercice validé : la validation la refuse
  // donc avant. Une échéance obligatoire de 600 € (BT), un contrat Madelin payé 400 € (BZ), un remboursement de 300 € classé
  // dans la catégorie de charge : BK vaut 700 €, ses « dont » 1 000 €.
  it('une case « dont » plus forte que sa porteuse retient la validation, et la carte de Clôture la dit aussi', async () => {
    poserTenu()
    faux.parTable.categories = [
      CATEGORIE,
      { ...CATEGORIE, id: 'cat-madelin', code: 'madelin', libelle: 'Contrat Madelin', ordre: 2, compte_comptable: '646100', poste_2035: 'Cotisations facultatives Madelin' },
      { ...CATEGORIE, id: 'cat-csp', code: 'csp', libelle: 'Charges sociales', ordre: 3, compte_comptable: '646100', poste_2035: 'Charges sociales personnelles' },
    ]
    faux.parTable.cotisations_declarees = [cotisation('c1', { echeance: '2025-03-05', montant_appele: 600, montant_verse: 600 })]
    faux.parTable.pieces = [
      PIECE_EUR,
      { ...PIECE_EUR, id: 'p-mad', categorie_id: 'cat-madelin', montant_ttc: 400, date_piece: '2025-03-20' },
      { ...PIECE_EUR, id: 'p-remb', categorie_id: 'cat-csp', montant_ttc: -300, date_piece: '2025-04-10' },
    ]
    faux.parTable.lignes_bancaires = [
      PAIEMENT,
      { ...PAIEMENT, id: 'l-mad', piece_id: 'p-mad', montant: -400, date: '2025-03-22' },
      { ...PAIEMENT, id: 'l-remb', piece_id: 'p-remb', montant: 300, date: '2025-04-12' },
    ]
    monterAvec()
    const c = await carte()
    const ligne = c.getByText(/cases? « dont » supérieures? à (sa|leur) case porteuse/).closest('li') as HTMLElement
    expect(sansInsecables(ligne)).toContain('1 case « dont » supérieure à sa case porteuse — le plus souvent un remboursement de cotisations classé en charge')
    expect(sansInsecables(ligne)).toContain("le saisir en échéance négative dans l'onglet Cotisations avant la validation")
    expect((c.getByRole('button', { name: 'Valider l’exercice 2025' }) as HTMLButtonElement).disabled).toBe(true)
    // La carte de Clôture, elle, dit les deux cases : le préalable renvoie à elle.
    const incoherentes = within((await screen.findByText('Cases « dont » incohérentes (1)')).closest('.card') as HTMLElement)
    const cellules = [...incoherentes.getByText('BK').closest('tr')!.querySelectorAll('td')].map((td) => td.textContent?.replace(/\s/g, ' '))
    expect(cellules).toEqual(['BKCharges sociales personnelles', 'BT + BZ + BU', '1 000,00 €', '700,00 €'])
  })

  it('des cases « dont » cohérentes ne retiennent rien de tel — le garde symétrique', async () => {
    poserTenu()
    monterAvec()
    const c = await carte()
    expect(c.queryAllByText(/supérieures? à (sa|leur) case porteuse/)).toHaveLength(0)
    expect(screen.queryAllByText(/Cases « dont » incohérentes/)).toHaveLength(0)
  })

  // LA CAISSE (ligne 26.6, étape C3b), le drapeau levé : ses écritures partent avec la numérotation, au journal de leur
  // genre et sous la pièce de leur jour ; une opération dont l'écriture manque retient la validation, et la carte mène à
  // Écritures. Des jeux FICTIFS.
  const APPORT_2025 = {
    id: 'oa', dossier_id: 'dossier-de-test', genre: 'apport' as const, date: '2025-02-01', montant: 50, categorie_id: null, taux_tva: null,
    encaissements_du_jour: null, piece_id: null, origine: 'cabinet' as const, remplace_id: null, cree_le: '2025-02-01T18:00:00Z', cree_par: 'u',
    retire_le: null, retire_par: null,
  }
  const LIGNES_DE_L_APPORT = [
    { ...ECRITURE, id: 'oa-0', piece_id: null, date: '2025-02-01', compte: '530000', libelle: 'Apport en caisse de l\'exploitant', montant: 50, sens: 'debit', operation_caisse_id: 'oa' },
    { ...ECRITURE, id: 'oa-1', piece_id: null, date: '2025-02-01', compte: '108000', libelle: 'Apport en caisse de l\'exploitant', montant: 50, sens: 'credit', operation_caisse_id: 'oa' },
  ]

  it('la caisse lue : ses écritures partent à la base au journal des opérations diverses, sous la pièce de leur jour', async () => {
    poserTenu()
    faux.parTable.ecritures_brouillon = [ECRITURE, BANQUE, ...LIGNES_DE_L_APPORT]
    caisseDuTest.lecture = (dossierId) => ({ dossierId, enBase: true, lignes: [APPORT_2025], complete: true, motif: null })
    accepter()
    confirmer(true)
    faux.apresValidation = VALIDE
    monterAvec()
    const c = await carte()
    c.getByText(/Rien n.empêche de valider cet exercice/)
    await act(async () => { fireEvent.click(c.getByRole('button', { name: 'Valider l’exercice 2025' })) })
    const params = faux.appels[0].params as { p_lignes: { id: string; journal: string; numero: number; piece_ref: string }[] }
    expect(params.p_lignes.filter((l) => l.id.startsWith('oa-')).map((l) => [l.id, l.journal, l.numero, l.piece_ref])).toEqual([
      ['oa-0', 'OD', 1, 'Caisse du 01/02/2025'], ['oa-1', 'OD', 1, 'Caisse du 01/02/2025'],
    ])
  })

  it('une opération de caisse sans son écriture retient la validation, et la carte mène à la caisse', async () => {
    poserTenu()
    caisseDuTest.lecture = (dossierId) => ({ dossierId, enBase: true, lignes: [APPORT_2025], complete: true, motif: null })
    const onNavigate = monterAvec()
    const c = await carte()
    const ligne = c.getByText(/opérations? de caisse de l'exercice dont l'écriture manque/).closest('li') as HTMLElement
    within(ligne).getByText(/le 01\/02\/2025, apport de 50,00\s€ \(écriture absente\)\./)
    expect((c.getByRole('button', { name: 'Valider l’exercice 2025' }) as HTMLButtonElement).disabled).toBe(true)
    await act(async () => { fireEvent.click(within(ligne).getByRole('button', { name: 'Caisse' })) })
    expect(onNavigate).toHaveBeenCalledWith('caisse')
  })

  it('valide un exercice tenu : la numérotation du FEC et la 2035 affichée partent à la base, et l’exercice se relit validé', async () => {
    poserTenu()
    // La caisse ABSENTE, posée et non lue du module : la version 2 d'hier, quel que soit l'état du drapeau — levé, une caisse
    // lue même vide écrit la version 3 (étape C3a). La passe drapeau levé de l'étape C3b l'a montré.
    caisseDuTest.lecture = (dossierId) => ({ dossierId, enBase: false, lignes: [], complete: false, motif: null })
    accepter()
    confirmer(true)
    faux.apresValidation = VALIDE
    monterAvec()
    const c = await carte()
    c.getByText(/Rien n.empêche de valider cet exercice/)
    c.getByText(/1 écriture et 2 lignes seront validées \(achats : 1\)/)
    // L'ouverture de 2026 qu'elle écrira : la perte et le compte de l'exploitant au capital individuel, la banque.
    c.getByText('L’ouverture de l’exercice 2026')
    c.getByText(/La validation l’écrit dans le même geste : 2 soldes reportés au 01\/01\/2026, 120,00\s€ au débit comme au crédit\. Entreprise individuelle : le compte de l’exploitant \(108\) et la perte de l’exercice \(120,00\s€\) passent au capital individuel \(101000\)/)
    faux.apresValidationReportes = [reporte('101000', 'Capital individuel', 'debit', 120), reporte('512000', 'Banque', 'credit', 120)]
    await act(async () => { fireEvent.click(c.getByRole('button', { name: 'Valider l’exercice 2025' })) })

    expect(faux.appels.map((a) => a.nom)).toEqual(['valider_exercice'])
    const params = faux.appels[0].params as {
      p_dossier_id: string; p_annee: number; p_lignes: { id: string; journal: string; numero: number; piece_ref: string }[]
      p_a_nouveaux: unknown[]; p_declaration: { resultat: number; formulaire: Record<string, number>; entete: unknown } | null
    }
    expect([params.p_dossier_id, params.p_annee]).toEqual(['dossier-de-test', 2025])
    expect(params.p_lignes.map((l) => [l.id, l.journal, l.numero, l.piece_ref])).toEqual([['e1', 'AC', 1, '20250310-p1'], ['e2', 'AC', 1, '20250310-p1']])
    expect(params.p_a_nouveaux).toEqual([])
    expect(params.p_declaration?.resultat).toBe(-120)
    expect(params.p_declaration?.formulaire.BA).toBe(120)
    expect(params.p_declaration?.entete).toEqual({ nom: 'Dossier de test', activite: 'Infirmier', siret: '12345678901234' })
    // En version 2 (étape VF7d) : chaque poste porte ses encaissements — aucun ici, l'achat est une pièce.
    expect((params.p_declaration as unknown as { version: number; postes: unknown[] }).version).toBe(2)
    expect((params.p_declaration as unknown as { postes: unknown[] }).postes)
      .toEqual([{ poste: 'Achats', nature: 'depense', montant: 120, nbPieces: 1, nbMouvements: 0, nbEncaissements: 0 }])
    // Relu, l'exercice est validé, sa 2035 est celle qui a été envoyée — et un calcul d'aujourd'hui la retrouve :
    // aucun écart n'est dit (le garde symétrique de la 2035 qui diffère, plus bas).
    await screen.findByText(/^Exercice 2025 validé/)
    screen.getByText(/2035 validée le 15\/01\/2026 : elle est relue telle qu'elle a été validée/)
    expect(screen.queryAllByText(/Recalculée aujourd'hui, elle diffère/)).toHaveLength(0)
    expect(screen.queryAllByRole('button', { name: 'Valider l’exercice 2025' })).toHaveLength(0)
    // Et son récapitulatif, relu de la version 2 envoyée : des nombres, aucun « — ».
    expect(cellules(await recapitulatif(), 'Achats').slice(2)).toEqual(['1', '0', '0'])
    // Relue elle aussi, l'ouverture que la validation a écrite.
    screen.getByText('Sa validation a écrit l’ouverture de l’exercice 2026 : 2 soldes reportés au 01/01/2026, qui ouvrent son FEC (journal AN) et sa balance.')
    // La page relit les exercices validés : la frontière a bougé pour tous les onglets du dossier.
    expect(relirePage).toHaveBeenCalledTimes(1)
  })

  // LE DRAPEAU DES QUATRE CHAMPS (lot FEC22c2). Baissé : la demande d'hier, ses huit clés et rien de plus. Levé : la
  // numérotation que la validation envoie porte les cinq clés de chaque ligne, sur les factures et les cotisations lues.
  it('le drapeau des quatre champs baissé : chaque ligne de la demande porte les huit clés d’hier, et rien de plus', async () => {
    poserTenu()
    drapeauDesChamps.choix = null
    accepter()
    confirmer(true)
    faux.apresValidation = VALIDE
    monterAvec()
    const c = await carte()
    await act(async () => { fireEvent.click(c.getByRole('button', { name: 'Valider l’exercice 2025' })) })
    const lignes = (faux.appels[0].params as { p_lignes: Record<string, unknown>[] }).p_lignes
    expect(lignes.map((l) => Object.keys(l))).toEqual([HUIT_CLES, HUIT_CLES])
  })

  it('le drapeau des quatre champs levé : la demande porte les cinq clés de chaque ligne, que la base fige', async () => {
    poserTenu()
    drapeauDesChamps.choix = { sansReglement: 'vides' }
    faux.parTable.cotisations_declarees = []
    accepter()
    confirmer(true)
    faux.apresValidation = VALIDE
    monterAvec()
    const c = await carte()
    c.getByText(/Rien n.empêche de valider cet exercice/)
    await act(async () => { fireEvent.click(c.getByRole('button', { name: 'Valider l’exercice 2025' })) })
    const lignes = (faux.appels[0].params as { p_lignes: Record<string, unknown>[] }).p_lignes
    expect(lignes.map((l) => [l.id, l.journal, l.numero, l.date_reglement, l.mode_reglement, l.nature_operation, l.poste_rattache, l.identification_client])).toEqual([
      ['e1', 'AC', 1, '2025-03-12', 'Banque', 'Dépense', 'Achats', null], ['e2', 'AC', 1, '2025-03-12', 'Banque', 'Dépense', null, null],
    ])
    expect(Object.keys(lignes[0])).toEqual([...HUIT_CLES, 'date_reglement', 'mode_reglement', 'nature_operation', 'poste_rattache', 'identification_client'])
  })

  it('nomme ce qu’on perd avant de valider, et n’appelle rien sur un refus', async () => {
    poserTenu()
    accepter()
    const messages = confirmer(false)
    monterAvec()
    const c = await carte()
    await act(async () => { fireEvent.click(c.getByRole('button', { name: 'Valider l’exercice 2025' })) })
    expect(faux.appels).toEqual([])
    expect(messages).toHaveLength(1)
    expect(messages[0]).toMatch(/DÉFINITIVE : elle ne se défait pas/)
    expect(messages[0]).toMatch(/Son écriture \(2 lignes\) devient intangible/)
    expect(messages[0]).toMatch(/figé avec elles : les pièces/)
    expect(messages[0]).toMatch(/La 2035 de 2025 est gardée telle qu'elle est aujourd'hui \(résultat de -120,00\s€\)/)
    expect(messages[0]).toContain("4. L'ouverture de l'exercice 2026 s'écrit dans le même geste, et ne se modifiera pas : 2 soldes reportés au 01/01/2026, le compte de l'exploitant et le résultat passant au capital individuel (101000).")
    expect(messages[0]).toMatch(/se corrigera sur l'exercice suivant/)
  })

  it('n’appelle la base qu’une fois sur trois clics rapprochés', async () => {
    poserTenu()
    accepter()
    confirmer(true)
    monterAvec()
    const c = await carte()
    const bouton = c.getByRole('button', { name: 'Valider l’exercice 2025' })
    await act(async () => { bouton.click(); bouton.click(); bouton.click() })
    expect(faux.appels.filter((a) => a.nom === 'valider_exercice')).toHaveLength(1)
  })

  it('dit le refus de la base, et laisse réessayer', async () => {
    poserTenu()
    faux.reponses.valider_exercice = { data: null, error: { message: "L'exercice 2025 porte des mouvements bancaires à traiter : ils se traitent avant la validation." } }
    confirmer(true)
    monterAvec()
    const c = await carte()
    await act(async () => { fireEvent.click(c.getByRole('button', { name: 'Valider l’exercice 2025' })) })
    // La carte est remplacée le temps de la relecture que le refus déclenche : le message se dit au-dessus d'elle, après.
    expect(await screen.findByText(/porte des mouvements bancaires à traiter/)).toBeTruthy()
    accepter()
    const apres = await carte()
    await act(async () => { fireEvent.click(apres.getByRole('button', { name: 'Valider l’exercice 2025' })) })
    expect(faux.appels.filter((a) => a.nom === 'valider_exercice')).toHaveLength(2)
  })

  // VAL-Q1 (A) : un refus de la base prouve que les préalables affichés sont périmés. L'écran relit ses données avant de relâcher
  // son verrou, et la carte montre les préalables D'APRÈS, sous le message du refus.
  it('relit ses données après un refus de la base : les préalables affichés sont ceux d’après, le message reste dit', async () => {
    poserTenu()
    const MOUVEMENT = { ...PAIEMENT, id: 'l2', statut: 'non_rapprochee', piece_id: null, date: '2025-06-01', montant: -40 }
    faux.apresRefus = () => { faux.parTable.lignes_bancaires = [PAIEMENT, MOUVEMENT] }
    faux.reponses.valider_exercice = { data: null, error: { message: "L'exercice 2025 n'a pas pu être validé : un mouvement attend son classement." } }
    confirmer(true)
    monterAvec()
    const c = await carte()
    expect(c.queryByText(/porte des mouvements bancaires à traiter/)).toBeNull()
    const lecturesAvant = relirePage.mock.calls.length
    await act(async () => { fireEvent.click(c.getByRole('button', { name: 'Valider l’exercice 2025' })) })
    expect(await screen.findByText(/un mouvement attend son classement/)).toBeTruthy()
    const apres = await carte()
    await within(apres.getByText('Avant de valider').closest('.card') as HTMLElement).findByText(/L'exercice 2025 porte des mouvements bancaires à traiter/)
    expect((apres.getByRole('button', { name: 'Valider l’exercice 2025' }) as HTMLButtonElement).disabled).toBe(true)
    expect(relirePage.mock.calls.length).toBeGreaterThan(lecturesAvant)
    expect(faux.appels.filter((a) => a.nom === 'valider_exercice')).toHaveLength(1)
  })

  it('ne propose le geste qu’au chef du cabinet', async () => {
    poserTenu()
    faux.estChef = false
    monterAvec()
    const c = await carte()
    c.getByText('Seul le chef du cabinet valide un exercice.')
    expect(c.queryAllByRole('button', { name: 'Valider l’exercice 2025' })).toHaveLength(0)
  })

  it('suspend la validation sur une lecture partielle, en le disant', async () => {
    poserTenu()
    faux.muetApresParTable = { pieces: 0 }
    monterAvec()
    const c = await carte()
    c.getByText(/La lecture du dossier est restée partielle/)
    expect((c.getByRole('button', { name: 'Valider l’exercice 2025' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('suspend la validation quand les soldes reportés n’ont été lus qu’en partie', async () => {
    poserTenu()
    faux.parTable.soldes_reportes = [reporte('512000', 'Banque', 'debit', 500, '2027-01-01')]
    faux.muetApresParTable = { soldes_reportes: 0 }
    monterAvec()
    const c = await carte()
    c.getByText(/La lecture du dossier est restée partielle/)
    expect((c.getByRole('button', { name: 'Valider l’exercice 2025' }) as HTMLButtonElement).disabled).toBe(true)
  })

  // Un exercice validé dit l'ouverture qu'il a écrite, lue en base — et se tait sur une lecture partielle, où il
  // compterait faux.
  it('dit l’ouverture qu’a écrite un exercice validé, et se tait quand elle est lue en partie', async () => {
    poserTenu()
    faux.parTable.exercices_valides = [{ ...VALIDE, declaration: INSTANTANE }]
    // Un solde reporté d'un AUTRE exercice ne compte pas dans l'ouverture que celui-ci a écrite.
    faux.parTable.soldes_reportes = [
      reporte('101000', 'Capital individuel', 'debit', 120), reporte('512000', 'Banque', 'credit', 120),
      reporte('512000', 'Banque', 'debit', 500, '2027-01-01'),
    ]
    const { unmount } = render(
      <ContexteDossier annee={2025} relire={relirePage}>
        <ClotureTab codeNaf={null} statutTva={null} dossierId="dossier-de-test" assujettiTva={false} periodiciteTva="trimestrielle" ventesParLesFactures={false} modele={TRESORERIE} />
      </ContexteDossier>,
    )
    await screen.findByText('Sa validation a écrit l’ouverture de l’exercice 2026 : 2 soldes reportés au 01/01/2026, qui ouvrent son FEC (journal AN) et sa balance.')
    unmount()
    faux.muetApresParTable = { soldes_reportes: 1 }
    monterAvec()
    await screen.findByText(/Validé le 15\/01\/2026/)
    expect(screen.queryAllByText(/Sa validation a écrit l’ouverture|s’ouvre sans soldes reportés/)).toHaveLength(0)
  })

  // CLOT-VIDE-Q1 (A) : un exercice validé ne dit pas ses mouvements non classés — plus rien ne les classe.
  it('un exercice validé ne compte pas ses mouvements non classés au-dessus de sa 2035', async () => {
    poserTenu()
    faux.parTable.exercices_valides = [{ ...VALIDE, declaration: INSTANTANE }]
    faux.parTable.lignes_bancaires = [PAIEMENT, { ...PAIEMENT, id: 'nr', statut: 'non_rapprochee', piece_id: null }]
    monterAvec()
    await screen.findByText(/2035 validée le 15\/01\/2026/)
    expect(screen.queryByText(/pas encore classé/)).toBeNull()
  })

  it('montre la 2035 validée, pas un calcul d’aujourd’hui, et la remplit telle quelle', async () => {
    poserTenu()
    faux.parTable.exercices_valides = [{ ...VALIDE, declaration: INSTANTANE }]
    monterAvec()
    await screen.findByText(/2035 validée le 15\/01\/2026 : elle est relue telle qu'elle a été validée/)
    screen.getByText(/Recalculée aujourd'hui, elle diffère sur les cases .*BA/)
    const ligne = screen.getByText('BA').closest('tr') as HTMLElement
    within(ligne).getByText(/^999,00\s€$/)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Remplir le formulaire officiel/ })) })
    expect(faux.remplies.at(-1)?.get('BA')).toBe(999)
    expect(faux.entetes.at(-1)).toEqual(INSTANTANE.entete)
    // Et la carte dit l'exercice validé, sans plus proposer de le valider.
    screen.getByText(/Validé le 15\/01\/2026 — 1 écriture, 2 lignes/)
    screen.getByText(/premier exercice validé du dossier/)
    expect(screen.queryAllByRole('button', { name: 'Valider l’exercice 2025' })).toHaveLength(0)
  })

  // LE RÉCAPITULATIF D'UN EXERCICE VALIDÉ (étape VF7d) : poste par poste, ce que la 2035 validée compte — pièces,
  // mouvements du relevé, encaissements de factures. Une 2035 validée en version 1 ne portait pas les encaissements : elle
  // se relit telle quelle, et le nombre absent se dit « — », jamais 0.
  const recapitulatif = async () => {
    const titre = await screen.findByText('Ce que compte la 2035 validée, poste par poste')
    return titre.closest('details') as HTMLElement
  }
  const cellules = (recap: HTMLElement, poste: string) =>
    within(within(recap).getByText(poste).closest('tr') as HTMLElement).getAllByRole('cell').map((c) => c.textContent)

  it('dit, poste par poste, les pièces, les mouvements et les encaissements d’une 2035 validée en version 2', async () => {
    poserTenu()
    faux.parTable.exercices_valides = [{
      ...VALIDE,
      declaration: {
        ...INSTANTANE, version: 2, cases: { AA: 1_500, BA: 999 }, formulaire: { AA: 1_500, BA: 999 }, totalRecettes: 1_500, resultat: 501,
        postes: [
          { poste: 'Recettes encaissées y compris les remboursements de frais', nature: 'recette', montant: 1_500, nbPieces: 0, nbMouvements: 0, nbEncaissements: 3 },
          { poste: 'Achats', nature: 'depense', montant: 999, nbPieces: 1, nbMouvements: 2, nbEncaissements: 0 },
        ],
      },
    }]
    monterAvec()
    const recap = await recapitulatif()
    expect(cellules(recap, 'Recettes encaissées y compris les remboursements de frais').slice(2)).toEqual(['0', '0', '3'])
    expect(cellules(recap, 'Achats').slice(2)).toEqual(['1', '2', '0'])
    expect(within(recap).queryByText(/ne porte pas/)).toBeNull()
  })

  it('relit une 2035 validée en version 1 telle quelle : ses encaissements se disent « — », jamais 0', async () => {
    poserTenu()
    faux.parTable.exercices_valides = [{ ...VALIDE, declaration: INSTANTANE }]
    monterAvec()
    const recap = await recapitulatif()
    expect(cellules(recap, 'Achats').slice(2)).toEqual(['1', '0', '—'])
    within(recap).getByText(/Validée avant que l’application compte les encaissements de factures/)
    // La 2035 elle-même ne change pas : ses cases relues telles qu'elles ont été validées.
    within(screen.getByText('BA').closest('tr') as HTMLElement).getByText(/^999,00\s€$/)
  })

  it('tire l’annexe 2035-E d’un exercice validé de la 2035 validée, pas d’un calcul d’aujourd’hui', async () => {
    // L'instantané porte 170 000,40 € de recettes (170 000 à l'euro), 3 000 € en BJ dont 2 000 € de forfait kilométrique.
    // EF = 170 000 ; EO = 3 000 − 2 000 = 1 000 ; le déclarant est celui de la 2035 validée, l'adresse celle du dossier.
    poserTenu()
    faux.annexes = []
    faux.parTable.dossiers = [{ nom: 'Dossier de test', libelle_naf: 'Infirmier', siret: '12345678901234', adresse: '12 rue des Lilas\n75011 Paris' }]
    faux.parTable.exercices_valides = [{
      ...VALIDE,
      declaration: {
        ...INSTANTANE,
        cases: { AA: 170_000.4, AD: 170_000.4, BJ: 3_000 },
        formulaire: { AA: 170_000, AD: 170_000, BJ: 3_000 },
        postes: [
          { poste: 'Recettes', nature: 'recette', montant: 170_000.4, nbPieces: 1, nbMouvements: 0 },
          { poste: 'Indemnités kilométriques', nature: 'depense', montant: 2_000, nbPieces: 0, nbMouvements: 0 },
          { poste: 'Frais de déplacement', nature: 'depense', montant: 1_000, nbPieces: 1, nbMouvements: 0 },
        ],
      },
    }]
    monterAvec()
    const titre = await screen.findByText('Annexe 2035-E — valeur ajoutée (CVAE)')
    within(titre.parentElement!).getByText('à déposer avec la 2035')
    within(titre.parentElement!).getByText(/Forfait kilométrique retiré de EO : 2\s000\s€/)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Remplir le formulaire officiel/ })) })
    const annexe = faux.annexes.at(-1)!
    expect([annexe.valeurs.get('EF'), annexe.valeurs.get('EO')]).toEqual([170_000, 1_000])
    expect(annexe.entete).toEqual({ nom: 'Nom validé', siret: '98765432109876', adresse: '12 rue des Lilas\n75011 Paris', annee: 2025 })
  })

  it('juge l’annexe d’un exercice validé sur la 2035 validée, même quand les pièces d’aujourd’hui sont lues en partie', async () => {
    // La 2035 que la base garde est entière : une lecture partielle d'aujourd'hui ne rend pas son annexe incertaine. Le
    // remplissage reste suspendu (il lit aussi ce qu'aujourd'hui n'a pas lu en entier), l'obligation se dit.
    poserTenu()
    faux.parTable.pieces = [PIECE_EUR, { ...PIECE_EUR, id: 'p-non-lue' }]
    faux.muetApresParTable = { pieces: 1 }
    faux.parTable.exercices_valides = [{
      ...VALIDE,
      declaration: {
        ...INSTANTANE,
        cases: { AA: 170_000.4, AD: 170_000.4 },
        formulaire: { AA: 170_000, AD: 170_000 },
        postes: [{ poste: 'Recettes', nature: 'recette', montant: 170_000.4, nbPieces: 1, nbMouvements: 0 }],
      },
    }]
    monterAvec()
    await screen.findByText(/n'a pas pu être lue en entier/)
    const titre = await screen.findByText('Annexe 2035-E — valeur ajoutée (CVAE)')
    within(titre.parentElement!).getByText('à déposer avec la 2035')
    expect(within(titre.parentElement!).queryByText('obligation non jugée')).toBeNull()
    expect(screen.getByRole('button', { name: /Remplir le formulaire officiel/ }).hasAttribute('disabled')).toBe(true)
  })

  it('ne dit pas les redevances de collaboration absentes quand la 2035 validée en porte', async () => {
    // AD 172 000,40 €, BG 2 000 € dont BW 2 000 € : EF = 170 000, l'annexe est due, et elle a retranché les redevances.
    poserTenu()
    faux.parTable.exercices_valides = [{
      ...VALIDE,
      declaration: {
        ...INSTANTANE,
        cases: { AA: 172_000.4, AD: 172_000.4, BG: 2_000, BW: 2_000 },
        formulaire: { AA: 172_000, AD: 172_000, BG: 2_000, BW: 2_000 },
        postes: [{ poste: 'Recettes', nature: 'recette', montant: 172_000.4, nbPieces: 1, nbMouvements: 0 }],
      },
    }]
    monterAvec()
    const titre = await screen.findByText('Annexe 2035-E — valeur ajoutée (CVAE)')
    const carte = within(titre.parentElement!)
    carte.getByText('à déposer avec la 2035')
    expect(within(carte.getByText('EF').closest('tr')!).getAllByRole('cell').at(-1)!.textContent).toBe('170\u202f000\u00a0€')
    expect(carte.queryByText(/Aucune redevance de collaboration/)).toBeNull()
  })

  it('ne montre pas une 2035 validée illisible à la place de la validée', async () => {
    poserTenu()
    faux.parTable.exercices_valides = [{ ...VALIDE, declaration: { version: 9 } }]
    monterAvec()
    await screen.findByText(/La 2035 validée de 2025 n'a pas pu être relue/)
    expect(screen.queryAllByRole('button', { name: /Remplir le formulaire officiel/ })).toHaveLength(0)
  })

  it('vérifie l’empreinte d’un exercice validé, et dit une empreinte qui ne correspond plus', async () => {
    poserTenu()
    faux.parTable.exercices_valides = [{ ...VALIDE, declaration: INSTANTANE }]
    faux.reponses.verifier_exercice_valide = { data: true, error: null }
    monterAvec()
    // Cherché HORS de l'`act` : dedans, React retient l'affichage jusqu'à sa sortie.
    const verifier = await screen.findByRole('button', { name: 'Vérifier l’empreinte' })
    await act(async () => { fireEvent.click(verifier) })
    screen.getByText(/Empreinte vérifiée/)
    expect(faux.appels.at(-1)).toEqual({ nom: 'verifier_exercice_valide', params: { p_dossier_id: 'dossier-de-test', p_annee: 2025 } })
    faux.reponses.verifier_exercice_valide = { data: false, error: null }
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Vérifier l’empreinte' })) })
    screen.getByText(/L'empreinte ne correspond plus/)
    expect(screen.queryAllByText(/Empreinte vérifiée/)).toHaveLength(0)
  })

  it('en engagement, valide sans 2035 — la base la refuserait', async () => {
    poserTenu()
    faux.parTable.ecritures_brouillon = [
      { ...ECRITURE, id: 'f1', date: '2025-03-10' },
      { ...ECRITURE, id: 'f2', date: '2025-03-10', compte: '401000', sens: 'credit' },
      { ...ECRITURE, id: 'r1', compte: '401000', ligne_bancaire_id: 'l1' },
      { ...ECRITURE, id: 'r2', compte: '512000', sens: 'credit', ligne_bancaire_id: 'l1' },
    ]
    accepter()
    confirmer(true)
    render(
      <ContexteDossier annee={2025}>
        <ClotureTab codeNaf={null} statutTva={null} dossierId="dossier-de-test" assujettiTva={false} periodiciteTva="trimestrielle" ventesParLesFactures={false} modele={ENGAGEMENT} />
      </ContexteDossier>,
    )
    const c = await carte()
    c.getByText(/Rien n.empêche de valider cet exercice/)
    await act(async () => { fireEvent.click(c.getByRole('button', { name: 'Valider l’exercice 2025' })) })
    const params = faux.appels[0].params as { p_lignes: { id: string; journal: string }[]; p_declaration: unknown }
    expect(params.p_declaration).toBeNull()
    expect(params.p_lignes.map((l) => [l.id, l.journal])).toEqual([['f1', 'AC'], ['f2', 'AC'], ['r1', 'BQ'], ['r2', 'BQ']])
  })

  // Ce que la base garde est le FORMULAIRE, à l'euro, comme l'administration le reçoit — et les cases au centime à côté.
  it('envoie la 2035 du formulaire, à l’euro, et ses cases au centime', async () => {
    poserTenu()
    faux.parTable.pieces = [{ ...PIECE_EUR, montant_ttc: 120.6 }]
    faux.parTable.lignes_bancaires = [{ ...PAIEMENT, montant: -120.6 }]
    faux.parTable.ecritures_brouillon = [{ ...ECRITURE, montant: 120.6 }, { ...BANQUE, montant: 120.6 }]
    accepter()
    confirmer(true)
    monterAvec()
    const c = await carte()
    await act(async () => { fireEvent.click(c.getByRole('button', { name: 'Valider l’exercice 2025' })) })
    const params = faux.appels[0].params as { p_declaration: { cases: Record<string, number>; formulaire: Record<string, number> } }
    expect(params.p_declaration.cases.BA).toBe(120.6)
    expect(params.p_declaration.formulaire.BA).toBe(121)
  })

  // La concordance au centime est la décision du cabinet : une écriture qui ne retrouve pas la 2035 refuse la
  // validation — et c'est la 2035 AFFICHÉE qui est comparée.
  it('refuse un exercice dont les écritures ne retrouvent pas la 2035', async () => {
    poserTenu()
    faux.parTable.ecritures_brouillon = [{ ...ECRITURE, montant: 100 }, { ...BANQUE, montant: 100 }]
    monterAvec()
    const c = await carte()
    c.getByText(/écarts? entre la 2035 et les écritures/)
    expect((c.getByRole('button', { name: 'Valider l’exercice 2025' }) as HTMLButtonElement).disabled).toBe(true)
  })

  // La 2035 ne lit que les mouvements rapprochés ; la validation lit tout le relevé — un mouvement à traiter de
  // l'exercice la refuse.
  it('dit les mouvements à traiter de l’exercice, que la 2035 ne lit pas', async () => {
    poserTenu()
    faux.parTable.lignes_bancaires = [PAIEMENT, { ...PAIEMENT, id: 'l2', statut: 'non_rapprochee', piece_id: null, date: '2025-06-01', montant: -40 }]
    monterAvec()
    const c = await carte()
    c.getByText(/L'exercice 2025 porte des mouvements bancaires à traiter/)
    expect((c.getByRole('button', { name: 'Valider l’exercice 2025' }) as HTMLButtonElement).disabled).toBe(true)
  })

  // Chacune des lectures dont la validation dépend, et que la 2035 ne lit pas toutes : une seule partielle suspend
  // la validation.
  it.each([
    ['exercices_valides', [{ ...VALIDE, annee: 2023 }]],
    ['ecritures_brouillon', null],
    // Les factures émises et leurs transmissions (ligne 28.6) : la 2035 ne les lit pas, la validation si.
    ['factures_emises', [FACTURE_EMISE]],
    ['transmissions_factures', [{ id: 't1', dossier_id: 'dossier-de-test', facture_id: 'f1', canal: 'plateforme', hote: 'pa.exemple.fr', flux_id: 'flux-1' }]],
    ['natures_immobilisation', [{ id: 'n1', dossier_id: null, libelle: 'Matériel', duree_annees_defaut: 5, ordre: 1, compte_immobilisation: '218300' }]],
    ['emprunts', [{
      id: 'emp-x', dossier_id: 'dossier-de-test', nom: 'Prêt', organisme_preteur: 'Banque', capital_initial: 1000, taux_annuel: 1,
      date_debut: '2025-01-05', duree_mois: 12, created_at: '2025-01-05T10:00:00Z',
    }]],
  ])('suspend la validation sur une lecture partielle de %s', async (table, lignes) => {
    poserTenu()
    if (lignes) faux.parTable[table] = lignes
    faux.muetApresParTable = { [table]: 0 }
    monterAvec()
    const c = await carte()
    c.getByText(/La lecture du dossier est restée partielle/)
    expect((c.getByRole('button', { name: 'Valider l’exercice 2025' }) as HTMLButtonElement).disabled).toBe(true)
  })

  // L'OUVERTURE DE 2025 CONFRONTÉE À LA CLÔTURE DE 2024 (O33-Q1) : 2024 validé, tenu dans l'application — l'apport de
  // l'exploitant, 1 000 € en banque face au 108 —, sa clôture versée par le report au capital individuel. Ce qui se joue
  // ici : que l'écran passe à la confrontation les entrées que l'onglet Bilan lui passe, et qu'un écart y retienne le geste.
  describe('l’ouverture confrontée à la clôture de 2024', () => {
    const APPORT_2024 = [
      { ...ECRITURE, id: 'a1', piece_id: null, date: '2024-01-02', compte: '512000', montant: 1000, statut: 'validee' },
      { ...ECRITURE, id: 'a2', piece_id: null, date: '2024-01-02', compte: '108000', montant: 1000, sens: 'credit', statut: 'validee' },
    ]
    function poserApres2024(capital: number) {
      poserTenu()
      faux.parTable.exercices_valides = [{ ...VALIDE, annee: 2024 }]
      faux.parTable.ecritures_brouillon = [ECRITURE, BANQUE, ...APPORT_2024]
      faux.parTable.soldes_reportes = [
        reporte('512000', 'Banque', 'debit', capital, '2025-01-01'),
        reporte('101000', 'Capital individuel', 'credit', capital, '2025-01-01'),
      ]
    }

    it('une ouverture qui reprend la clôture ne retient rien', async () => {
      poserApres2024(1000)
      monterAvec()
      const c = await carte()
      c.getByText(/Rien n.empêche de valider cet exercice/)
      expect(c.queryByText(/ne reprend pas la clôture/)).toBeNull()
      expect((c.getByRole('button', { name: 'Valider l’exercice 2025' }) as HTMLButtonElement).disabled).toBe(false)
    })

    it('un écart d’un centime retient la validation, le dit, mène à l’onglet Bilan, et rien ne part', async () => {
      poserApres2024(1000.01)
      accepter()
      confirmer(true)
      const onNavigate = monterAvec()
      const c = await carte()
      c.getByText('Avant de valider')
      const item = c.getByText(/L'ouverture de l'exercice 2025 ne reprend pas la clôture de 2024 : 2 comptes et 2 rubriques du bilan en écart\./)
        .closest('li') as HTMLElement
      expect(sansInsecables(item)).toContain("l'exercice 2025 ne se valide pas sur cet écart.")
      expect(sansInsecables(item)).toMatch(/En écart : Disponibilités \(actif\), ouverture 1\s000,01\s€, clôture de 2024 1\s000,00\s€ \(compte 512000\)/)
      expect(sansInsecables(item)).toContain("Le détail, compte par compte, est dans l'onglet Bilan de l'exercice 2025, à la ligne « Ouverture ».")
      const valider = c.getByRole('button', { name: 'Valider l’exercice 2025' }) as HTMLButtonElement
      expect(valider.disabled).toBe(true)
      await act(async () => { fireEvent.click(valider) })
      expect(faux.appels).toEqual([])
      await act(async () => { fireEvent.click(within(item).getByRole('button', { name: 'Bilan' })) })
      expect(onNavigate).toHaveBeenCalledWith('bilan')
    })

    it('avant que les soldes reportés reviennent, aucune carte ; revenus, l’écart se dit', async () => {
      poserApres2024(1000.01)
      let liberer: () => void = () => {}
      faux.attentes.soldes_reportes = new Promise<void>((r) => { liberer = r })
      monterAvec()
      await act(async () => {})
      expect(screen.queryByRole('heading', { name: 'Valider l’exercice 2025' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Valider l’exercice 2025' })).toBeNull()
      await act(async () => { liberer() })
      const c = await carte()
      c.getByText(/ne reprend pas la clôture de 2024/)
      expect(faux.appels).toEqual([])
    })

    // Les entrées de la confrontation que les autres tests de lecture partielle ne couvrent pas. Une table vide se lit
    // en entier même muette : la reprise reçoit une ligne, que la lecture tronquée ne rend pas.
    const REPRISE = {
      id: 'an1', dossier_id: 'dossier-de-test', date: '2024-01-01', compte: '512000', compte_origine: '512', libelle: 'Banque',
      sens: 'debit', montant: 1000, source_nom: 'balance.csv', source_empreinte: 'a'.repeat(64), ...A_NOUVEAU_NON_VALIDE,
      created_at: '2024-02-01T00:00:00Z',
    }
    it.each(['soldes_reportes', 'a_nouveaux', 'pieces', 'categories'])(
      'sur une lecture partielle de %s, ne confronte rien et retient la validation en le disant',
      async (table) => {
        poserApres2024(1000.01)
        if (table === 'a_nouveaux') faux.parTable.a_nouveaux = [REPRISE]
        faux.muetApresParTable = { [table]: 0 }
        monterAvec()
        const c = await carte()
        c.getByText(/La lecture du dossier est restée partielle/)
        expect(c.queryByText(/ne reprend pas la clôture/)).toBeNull()
        expect((c.getByRole('button', { name: 'Valider l’exercice 2025' }) as HTMLButtonElement).disabled).toBe(true)
      },
    )
  })

  // LA MÊME VENTE PORTÉE PAR DEUX PIÈCES DE L'EXERCICE (ligne 28.6) : la facture émise revenue de Super PDP et de la
  // plateforme du client. La validation la refuse, et mène aux Justificatifs où l'une se retire.
  it('refuse de figer une vente que deux pièces portent, et mène aux Justificatifs', async () => {
    poserTenu()
    const vente = { ...PIECE_EUR, type_piece: 'vente', categorie_id: null, tiers: 'CLIENT', date_piece: '2025-06-01' }
    faux.parTable.pieces = [PIECE_EUR, { ...vente, id: 'v1', superpdp_invoice_id: 4242 }, { ...vente, id: 'v2', flux_hote: 'pa.exemple.fr', flux_id: 'flux-1' }]
    faux.parTable.factures_emises = [FACTURE_EMISE]
    faux.parTable.transmissions_factures = [{ id: 't1', dossier_id: 'dossier-de-test', facture_id: 'f1', canal: 'plateforme', hote: 'pa.exemple.fr', flux_id: 'flux-1' }]
    const onNavigate = monterAvec()
    const c = await carte()
    const ligne = c.getByText(/ventes? portées? par plusieurs pièces/).closest('li') as HTMLElement
    expect(ligne.textContent).toMatch(/^1 /)
    expect((c.getByRole('button', { name: 'Valider l’exercice 2025' }) as HTMLButtonElement).disabled).toBe(true)
    await act(async () => { fireEvent.click(within(ligne).getByRole('button', { name: 'Justificatifs' })) })
    expect(onNavigate).toHaveBeenCalledWith('pieces')
  })

  // Le garde symétrique : une facture que sa seule jumelle porte ne réclame rien.
  it('se tait quand une seule pièce porte la facture', async () => {
    poserTenu()
    faux.parTable.factures_emises = [FACTURE_EMISE]
    faux.parTable.pieces = [{ ...PIECE_EUR, superpdp_invoice_id: 4242 }]
    monterAvec()
    const c = await carte()
    c.getByText(/Rien n.empêche de valider cet exercice/)
    expect(c.queryByText(/portées? par plusieurs pièces/)).toBeNull()
  })

  // Les deux contrôles de la Checklist que la validation lit en plus : illisibles, ils ne se taisent pas.
  it.each([
    ['controles_releves_bancaires', "Le contrôle des relevés bancaires n'a pas pu être lu : réessayer avant la validation."],
    ['piece_textes_ocr', "Les doublons de contenu n'ont pas pu être vérifiés : réessayer avant la validation."],
  ])('ne tait pas un contrôle qu’elle n’a pas pu lire (%s)', async (table, message) => {
    poserTenu()
    faux.parTable[table] = [{ id: 'x1', dossier_id: 'dossier-de-test', coherent: false, piece_id: 'p1', document_id: null, texte_md5: 'a' }]
    faux.muetApresParTable = { [table]: 0 }
    vi.spyOn(console, 'error').mockImplementation(() => {})
    monterAvec()
    const c = await carte()
    c.getByText(message)
    expect((c.getByRole('button', { name: 'Valider l’exercice 2025' }) as HTMLButtonElement).disabled).toBe(true)
  })

  // MVPD7-Q2 : Clôture lit TOUS les contrôles des relevés — ceux qui bouclent aussi —, et la carte confronte le 512 au relevé du
  // 31 décembre (un avertissement), ou retient la validation d'un dossier ouvert sans reprise dont le premier relevé part d'un
  // solde (un préalable bloquant, qui mène aux Informations du dossier).
  const controle = (o: Record<string, unknown>) => ({
    id: 'r1', dossier_id: 'dossier-de-test', source_fichier: null, solde_initial: 0, solde_final: -120, somme_mouvements: -120, ecart: 0,
    coherent: true, periode_debut: '2025-01-01', periode_fin: '2025-12-31', created_at: '2026-01-05T00:00:00Z', ...o,
  })

  // Le relevé contrôlé finit le 31 décembre : l'écart retient la validation (VALID-BANQUE-Q1, levé le 19/12/2026 ; l'avertissement
  // d'avant, drapeau baissé, se joue dans ValidationExerciceCard.banqueRetenue.test.tsx).
  it('confronte le 512 au relevé du 31 décembre qui boucle : se tait s’il concorde, retient sinon', async () => {
    poserTenu()
    faux.parTable.controles_releves_bancaires = [controle({})]
    const vue = render(
      <ContexteDossier annee={2025} relire={relirePage}>
        <ClotureTab codeNaf={null} statutTva={null} dossierId="dossier-de-test" assujettiTva={false} periodiciteTva="trimestrielle" ventesParLesFactures={false} modele={TRESORERIE} onNavigate={vi.fn()} />
      </ContexteDossier>,
    )
    let c = await carte()
    c.getByText(/Rien n.empêche de valider cet exercice/)
    expect(c.queryByText(/n’est confronté à aucun relevé|ne concorde pas avec le relevé/)).toBeNull()
    vue.unmount()

    poserTenu()
    faux.parTable.controles_releves_bancaires = [controle({ solde_final: 100, somme_mouvements: 100 })]
    monterAvec()
    c = await carte()
    const ligne = c.getByText(/ne concorde pas avec le relevé du 01\/01\/2025 au 31\/12\/2025/).closest('li') as HTMLElement
    expect(ligne.textContent!.replace(/\s/g, ' ')).toContain('Le 512000 au 31/12/2025 — nul à l’ouverture, 120,00 € au crédit d’écritures dans '
      + 'l’exercice, 120,00 € au crédit au total — ne concorde pas avec le relevé du 01/01/2025 au 31/12/2025, de solde final 100,00 € : un '
      + 'écart de 220,00 €. Le relevé qui finit le 31/12/2025 a été contrôlé à son import : il fait foi')
    expect((c.getByRole('button', { name: 'Valider l’exercice 2025' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('retient la validation d’un dossier ouvert sans reprise dont le premier relevé part d’un solde, et mène aux Informations du dossier', async () => {
    poserTenu()
    faux.parTable.controles_releves_bancaires = [controle({ solde_initial: 5000, solde_final: 4880 })]
    const onNavigate = monterAvec()
    const c = await carte()
    const ligne = c.getByText(/Le dossier s'ouvre sans balance reprise/).closest('li') as HTMLElement
    expect(ligne.textContent!.replace(/\s/g, ' ')).toContain("part d'un solde de 5 000,00 € au 01/01/2025")
    expect((c.getByRole('button', { name: 'Valider l’exercice 2025' }) as HTMLButtonElement).disabled).toBe(true)
    await act(async () => { fireEvent.click(within(ligne).getByRole('button', { name: 'Informations du dossier' })) })
    expect(onNavigate).toHaveBeenCalledWith('informations')
  })

  // MVPD7-Q3 : un BNC en trésorerie, le drapeau des quatre champs baissé (son état d'avant le 04/12/2026, forcé) — la carte et
  // la confirmation disent le FEC à dix-huit colonnes.
  it('dit, avant le clic et dans la confirmation, que l’exercice se fige sans les quatre champs d’un BNC', async () => {
    poserTenu()
    drapeauDesChamps.choix = null
    faux.parTable.controles_releves_bancaires = [controle({})]
    const messages = confirmer(false)
    monterAvec()
    const c = await carte()
    c.getByText(/se fige sans les quatre champs du FEC d'un BNC en trésorerie/)
    await act(async () => { fireEvent.click(c.getByRole('button', { name: 'Valider l’exercice 2025' })) })
    expect(messages[0]).toContain("L'exercice 2025 se fige sans les quatre champs du FEC d'un BNC en trésorerie")
    expect(messages[0]).toContain('son FEC restera à dix-huit colonnes.')
    expect(faux.appels).not.toContain('valider_exercice')
  })

  // Le drapeau levé (son état depuis le 04/12/2026, tel qu'il est) : la demande porte les quatre champs, ni la carte ni la
  // confirmation ne disent plus le FEC à dix-huit colonnes.
  it('le drapeau levé, ni la carte ni la confirmation ne disent l’exercice figé sans les quatre champs', async () => {
    poserTenu()
    faux.parTable.controles_releves_bancaires = [controle({})]
    faux.parTable.cotisations_declarees = []
    const messages = confirmer(false)
    monterAvec()
    const c = await carte()
    expect(c.queryByText(/se fige sans les quatre champs/)).toBeNull()
    await act(async () => { fireEvent.click(c.getByRole('button', { name: 'Valider l’exercice 2025' })) })
    expect(messages).toHaveLength(1)
    expect(messages[0]).not.toContain('quatre champs')
    expect(messages[0]).not.toContain('dix-huit colonnes')
  })

  // L'exercice de l'ouverture d'un dossier repris se valide avec ses à-nouveaux : la base fige leurs libellés.
  it('valide l’exercice de l’ouverture avec ses à-nouveaux', async () => {
    poserTenu()
    const an = (id: string, compte: string, libelle: string, sens: 'debit' | 'credit') => ({
      id, dossier_id: 'dossier-de-test', date: '2025-01-01', compte, compte_origine: compte, libelle, sens, montant: 1000,
      source_nom: 'balance.csv', source_empreinte: 'b'.repeat(64), ...A_NOUVEAU_NON_VALIDE, created_at: '2025-02-01T00:00:00Z',
    })
    faux.parTable.a_nouveaux = [an('an1', '512000', 'Banque', 'debit'), an('an2', '101300', 'Capital', 'credit')]
    accepter()
    confirmer(true)
    monterAvec()
    const c = await carte()
    c.getByText(/, avec 2 à-nouveaux\./)
    await act(async () => { fireEvent.click(c.getByRole('button', { name: 'Valider l’exercice 2025' })) })
    const params = faux.appels[0].params as { p_a_nouveaux: { id: string; ecriture_lib: string }[] }
    // Dans l'ordre du FEC, qui range l'écriture d'ouverture par compte.
    expect(params.p_a_nouveaux.map((a) => a.id)).toEqual(['an2', 'an1'])
  })

  // L'exercice que la validation réclame d'abord peut ne rien porter — ici l'année vide qui suit le dernier exercice
  // validé : l'en-tête ne le propose pas, la carte y mène.
  const VALIDE_2023 = { ...VALIDE, annee: 2023, declaration: { ...INSTANTANE, annee: 2023 } }

  it('mène à l’exercice qui se valide d’abord, même quand rien ne le porte', async () => {
    poserTenu()
    faux.parTable.exercices_valides = [VALIDE_2023]
    monterAvec()
    const c = await carte()
    const ordre = c.getByText("L'exercice 2024 n'est pas validé : les exercices se valident dans l'ordre.").closest('li') as HTMLElement
    // Un seul renvoi : vers l'exercice — le préalable se lit ici, il ne mène à aucun autre onglet.
    expect(within(ordre).getAllByRole('button').map((b) => b.textContent)).toEqual(['Exercice 2024'])
    await act(async () => { fireEvent.click(within(ordre).getByRole('button', { name: 'Exercice 2024' })) })
    const c2024 = within((await screen.findByRole('heading', { name: 'Valider l’exercice 2024' })).closest('.card') as HTMLElement)
    c2024.getByText(/Rien n.empêche de valider cet exercice/)
    c2024.getByText("Aucune écriture dans cet exercice : la validation le fige tel qu'il est.")
  })

  it('en engagement aussi, mène à l’exercice qui se valide d’abord', async () => {
    poserTenu()
    faux.parTable.exercices_valides = [{ ...VALIDE_2023, mode_comptable: 'engagement', declaration: null }]
    render(
      <ContexteDossier annee={2025}>
        <ClotureTab codeNaf={null} statutTva={null} dossierId="dossier-de-test" assujettiTva={false} periodiciteTva="trimestrielle" ventesParLesFactures={false} modele={ENGAGEMENT} />
      </ContexteDossier>,
    )
    const c = await carte()
    await act(async () => { fireEvent.click(c.getByRole('button', { name: 'Exercice 2024' })) })
    await screen.findByRole('heading', { name: 'Valider l’exercice 2024' })
  })

  it('sur tous les exercices, montre ceux qui sont validés et le prochain à valider', async () => {
    poserTenu()
    faux.parTable.exercices_valides = [VALIDE_2023]
    render(
      <ContexteDossier annee="toutes">
        <ClotureTab codeNaf={null} statutTva={null} dossierId="dossier-de-test" assujettiTva={false} periodiciteTva="trimestrielle" ventesParLesFactures={false} modele={TRESORERIE} />
      </ContexteDossier>,
    )
    await screen.findByText(/^Exercice 2023 validé/)
    screen.getByRole('heading', { name: 'Valider l’exercice 2024' })
    screen.getByRole('heading', { name: 'Valider l’exercice 2025' })
  })

  // Le garde symétrique : sans exercice validé, le prochain à valider est le premier qui porte quelque chose — aucune
  // année vide n'est ajoutée.
  it('sans exercice validé, n’ajoute aucun exercice vide', async () => {
    poserTenu()
    render(
      <ContexteDossier annee="toutes">
        <ClotureTab codeNaf={null} statutTva={null} dossierId="dossier-de-test" assujettiTva={false} periodiciteTva="trimestrielle" ventesParLesFactures={false} modele={TRESORERIE} />
      </ContexteDossier>,
    )
    await screen.findByRole('heading', { name: 'Valider l’exercice 2025' })
    expect(screen.queryAllByRole('heading', { name: /^Valider l’exercice (2023|2024)$/ })).toHaveLength(0)
  })

  // DEMOBR-Q1 (A), 04/12/2026 : un exercice validé n'est plus un brouillon — ni le bandeau, ni la réserve « un simple total par
  // poste — pas un résultat » ; la date que la base a gardée à leur place. Un exercice non validé garde l'un et l'autre.
  it('un exercice validé ne porte plus les réserves du brouillon ; un exercice non validé les garde', async () => {
    const cloture = () => render(
      <ContexteDossier annee={2025} relire={relirePage}>
        <ClotureTab codeNaf={null} statutTva={null} dossierId="dossier-de-test" assujettiTva={false} periodiciteTva="trimestrielle" ventesParLesFactures={false} modele={TRESORERIE} />
      </ContexteDossier>,
    )
    poserTenu()
    faux.parTable.exercices_valides = [{ ...VALIDE, declaration: INSTANTANE }]
    const { unmount } = cloture()
    await screen.findByText('Exercice validé le 15/01/2026')
    screen.getByText(/^Regroupement par poste de la 2035/)
    expect(screen.queryAllByText(/Un simple total par poste/)).toHaveLength(0)
    expect(document.querySelector('.brouillon-banner')).toBeNull()
    unmount()

    poserTenu()
    cloture()
    await screen.findByText(/Un simple total par poste — pas un résultat ni un calcul d'impôt/)
    expect(document.querySelector('.brouillon-banner')).not.toBeNull()
    expect(screen.queryAllByText(/Exercice validé le/)).toHaveLength(0)
  })
})

// CE QU'UN EXERCICE VALIDÉ A FIGÉ NE SE RÉCLAME PLUS (ligne 26.6, étape d). Sa 2035 est celle que la base garde, et ni ses
// sources ni ses écritures ne changent plus : une carte d'avertissement qui y appellerait un geste — rapprocher,
// catégoriser, saisir une CSG-CRDS, retirer un bien, arbitrer une case — resterait affichée pour toujours, sans geste pour
// la lever. Un seul jeu d'essai allume les douze cartes en 2025 : ouvert, elles se disent toutes — sans quoi leur
// absence sur l'exercice validé ne prouverait rien ; validé, aucune.
describe('ClotureTab — un exercice validé ne réclame plus rien', () => {
  const TITRES = [
    /^Pièces validées absentes du récapitulatif/,
    /^Mouvements affectés absents du récapitulatif/,
    /^Échéances d’emprunt non rapprochées/,
    /^Pièces comptées à leur date de facture/,
    /^Cotisations comptées à leur échéance/,
    /^Postes sans case du formulaire/,
    /^Cotisations dont la CSG-CRDS n’est pas saisie/,
    /^Amortissements sans justificatif/,
    /^Frais de véhicule comptés deux fois/,
    /^Amortissement d’un véhicule déduit avec le barème/,
    /^Véhicules absents de la case BJ/,
    /^Case négative/,
  ]
  const categorie = (id: string, libelle: string, compte: string, poste: string | null) => ({
    id, dossier_id: null, code: id, libelle, ordre: 5, compte_comptable: compte, poste_2035: poste,
  })
  const mouvement = (id: string, montant: number, categorieId: string) => ({
    id, dossier_id: 'dossier-de-test', date: '2025-06-10', libelle: id.toUpperCase(), montant, statut: 'rapprochee',
    piece_id: null, cotisation_id: null, categorie_id: categorieId, taux_tva: null, prelevement_personnel: false,
    source_fichier: null, libelle_brut: null, created_at: '2025-06-11T09:00:00Z',
  })
  const vehicule = (id: string, km: number) => ({
    id, dossier_id: 'dossier-de-test', annee: 2025, modele: 'Clio', type: 'voiture', puissance_fiscale: 4, bareme: 'bnc',
    motorisation: 'thermique', carburant: 'diesel', km_professionnel: km, inscrit_immobilisations: false,
    amortissements_a_reintegrer: null, created_at: '2025-01-05T10:00:00Z', updated_at: '2025-01-05T10:00:00Z',
  })
  const EMPRUNT: Emprunt = {
    id: 'emp-1', dossier_id: 'dossier-de-test', nom: 'Prêt matériel', organisme_preteur: 'Banque du Midi',
    capital_initial: 12000, taux_annuel: 3.6, date_debut: '2025-01-05', duree_mois: 24, created_at: '2025-01-05T10:00:00Z', updated_at: '2025-01-05T10:00:00Z',
  }
  const VALIDE_2025 = {
    dossier_id: 'dossier-de-test', annee: 2025, valide_le: '2026-01-15T10:00:00Z', valide_par: 'chef', mode_comptable: 'tresorerie',
    nb_lignes: 2, nb_ecritures: 1, total_debit: 120, total_credit: 120, empreinte_precedente: null, empreinte: 'a'.repeat(64),
    declaration: {
      version: 1, annee: 2025, cases: { BA: 999 }, formulaire: { BA: 999 }, totalRecettes: 0, totalDepenses: 999, resultat: -999,
      postes: [{ poste: 'Achats', nature: 'depense', montant: 999, nbPieces: 1, nbMouvements: 0 }],
      entete: { nom: 'Nom validé', activite: 'Activité validée', siret: '98765432109876' },
    },
  }

  function poserTout(valides: unknown[]) {
    // Les deux cotisations par défaut, ni payées ni ventilées : comptées à leur échéance, CSG-CRDS non saisie.
    poser({}, [
      // Détachée de sa pièce : sa dotation part en case CH sans justificatif.
      immobilisation({ id: 'i-detache', piece_id: null }),
      // Un matériel de transport amorti l'année où le barème est retenu.
      immobilisation({ id: 'i-voiture', libelle: 'Voiture de tournée', nature_id: 'n-transport', piece_id: 'p-voiture' }),
    ])
    faux.parTable.categories = [
      CATEGORIE,
      categorie('cat-sans-poste', 'Autre', '628000', null),
      categorie('cat-inconnu', 'Divers', '618000', 'Poste imaginaire'),
      categorie('cat-carburant', 'Carburant', '606140', 'Carburant'),
      // Au compte des achats : un compte qui porte deux cases, que le FEC ne sépare pas.
      categorie('cat-frais', 'Frais bancaires', '606100', 'Frais financiers'),
    ]
    faux.parTable.pieces = [
      // Sans paiement : comptée à sa date de facture.
      PIECE,
      // Sans poste : écartée de la déclaration.
      { ...PIECE, id: 'p2', tiers: 'SANS POSTE', categorie_id: 'cat-sans-poste' },
      // Un poste que le formulaire ne connaît pas.
      { ...PIECE, id: 'p3', tiers: 'DIVERS', categorie_id: 'cat-inconnu' },
      // Du carburant au réel, à côté du forfait.
      { ...PIECE, id: 'p4', tiers: 'STATION', categorie_id: 'cat-carburant', montant_ttc: 60 },
    ]
    faux.parTable.lignes_bancaires = [
      // Affecté à une catégorie sans poste.
      mouvement('l-aff', -50, 'cat-sans-poste'),
      // Un remboursement de frais, sans frais payés : la case BN passe sous zéro.
      mouvement('l-geste', 3, 'cat-frais'),
    ]
    faux.parTable.natures_immobilisation = [{
      id: 'n-transport', dossier_id: null, libelle: 'Matériel de transport', duree_annees_defaut: 5, ordre: 4, compte_immobilisation: '218200',
    }]
    // Le second, au kilométrage invalide, n'a pas d'indemnité.
    faux.parTable.vehicules = [vehicule('v1', 8000), vehicule('v2', 12.5)]
    // Aucune échéance rapprochée : onze tombent en 2025.
    faux.parTable.emprunts = [EMPRUNT]
    faux.parTable.exercices_valides = valides
  }

  it('sur un exercice ouvert, les douze cartes se disent', async () => {
    poserTout([])
    monter()
    for (const titre of TITRES) await screen.findByRole('heading', { name: titre })
    // Et la concordance détaille ses écarts, avec l'onglet où agir, et le compte qui porte deux cases.
    screen.getByText(/^Voir les écarts/)
    screen.getByText(/Le compte 606100 porte des postes de 2 cases différentes/)
  })

  it('sur un exercice validé, aucune — et la concordance le dit sans rien proposer', async () => {
    poserTout([VALIDE_2025])
    monter()
    await screen.findByText(/2035 validée le 15\/01\/2026/)
    for (const titre of TITRES) expect(screen.queryAllByRole('heading', { name: titre })).toHaveLength(0)
    screen.getByText(/^L'exercice 2025 est validé : ni ses sources ni ses écritures ne changent plus\. Recalculée aujourd’hui, la comparaison trouve \d+ écarts/)
    expect(screen.queryAllByText(/^Voir les écarts/)).toHaveLength(0)
    expect(screen.queryAllByText('Où agir')).toHaveLength(0)
    expect(screen.queryAllByText(/porte des postes de 2 cases différentes/)).toHaveLength(0)
  })
})

// LES VENTES FACTURÉES (ligne 28.6, chantier EC-Q3, étape VF3b1). Le moteur est éprouvé à part (declaration2035.test.ts) ;
// ce qui se joue ici est le CÂBLAGE : que l'écran LISE les ventes facturées du dossier, les passe à la 2035, dise ce
// qu'elles écartent, et qu'une lecture incomplète, pas encore revenue ou d'un autre dossier ne laisse ni chiffre ni geste.
// Données FICTIVES.
describe('ClotureTab — les ventes facturées', () => {
  // Une facture SOURCE de services : 1 000 € HT à 20 %, encaissée entière le 10 mai 2025 — 1 000 € de recette.
  const FACTURE_SOURCE = {
    id: 'fs', dossier_id: 'dossier-de-test', statut: 'validee', type: 'facture', numero: 'F2025-0042', date_emission: '2025-05-02',
    tiers_nom: 'CLIENT FICTIF', facture_origine_id: null, source_de_la_vente: true, nature_operation: 'services', option_debits: false,
    date_prestation: null, emetteur_siret: '12345678900012', superpdp_invoice_id: null, tiers_siret: null, acompte: false,
  }
  const LIGNE_FS = {
    id: 'lfs', facture_id: 'fs', ordre: 1, designation: 'Prestation fictive', quantite: 1, prix_unitaire_ht: 1000, taux_tva: 20, remise_centimes: null,
    reprise_facture_id: null,
  }
  const ENCAISSEMENT = {
    id: 'enc', dossier_id: 'dossier-de-test', facture_id: 'fs', date_encaissement: '2025-05-10', montant: 1200, moyen: 'virement',
    ligne_bancaire_id: null, annule_id: null, cree_le: '2025-05-10T10:00:00Z', retire_le: null,
  }
  const PART = { encaissement_id: 'enc', dossier_id: 'dossier-de-test', taux: 20, montant: 1200 }
  // La pièce désignée comme son exemplaire : elle ne compte plus.
  const EXEMPLAIRE = {
    ...PIECE, id: 'px', nom_fichier: 'F2025-0042.pdf', type_piece: 'vente', date_piece: '2025-05-02', montant_ttc: 1200,
    tiers: 'CLIENT FICTIF', categorie_id: 'cat-achats', facture_id: 'fs',
  }

  function poserLesVentes() {
    poser()
    faux.parTable.pieces = [PIECE, EXEMPLAIRE]
    faux.parTable.factures_emises = [FACTURE_SOURCE]
    faux.parTable.facture_lignes = [LIGNE_FS]
    faux.parTable.encaissements_factures = [ENCAISSEMENT]
    faux.parTable.encaissements_factures_taux = [PART]
  }
  const LIGNES_DISCRETES = [/Ventes facturées que la 2035 ne compte pas/, /Ventes facturées encaissées au-delà/, /Exemplaires d’une facture source/]

  // L'EXEMPLAIRE D'UNE FACTURE SOURCE NE SE JUGE PAS COMME UNE PIÈCE QUI COMPTE (étape VF6a) : sans catégorie, il ne se range
  // pas parmi les pièces validées sans catégorie — la carte et le préalable de la validation se taisent sur lui.
  it('l’exemplaire sans catégorie d’une facture source : ni la carte des pièces sans catégorie, ni le préalable', async () => {
    poserLesVentes()
    faux.parTable.pieces = [PIECE, { ...EXEMPLAIRE, categorie_id: null }]
    monter(2025, true, true)
    await screen.findByRole('heading', { name: 'Valider l’exercice 2025' })
    expect(screen.queryByText(/Pièces validées sans catégorie/)).toBeNull()
    expect(screen.queryByText(/de l'exercice sans catégorie/)).toBeNull()
  })

  // LA CARTE « POSTES MANQUANTS » (étape VF6e) : l'exemplaire d'une facture source n'entre pas dans la 2035 — sa catégorie n'a
  // pas à recevoir un poste. Le même, désigné à une facture qui n'est pas source, compte : la carte réclame le poste.
  it('l’exemplaire d’une facture source n’a pas de poste à recevoir ; celui d’une facture qui n’est pas source, si', async () => {
    const SANS_POSTE = { id: 'cat-nue', dossier_id: null, code: 'autre', libelle: 'Catégorie fictive sans poste', ordre: 9, compte_comptable: '706000', poste_2035: null }
    poserLesVentes()
    faux.parTable.categories = [...(faux.parTable.categories ?? []), SANS_POSTE]
    faux.parTable.pieces = [PIECE, { ...EXEMPLAIRE, categorie_id: 'cat-nue' }]
    monter(2025, true, true)
    await screen.findByRole('heading', { name: 'Valider l’exercice 2025' })
    expect(screen.queryByRole('heading', { name: 'Postes manquants' })).toBeNull()
    cleanup()
    poser()
    faux.parTable.categories = [...(faux.parTable.categories ?? []), SANS_POSTE]
    faux.parTable.pieces = [PIECE, { ...EXEMPLAIRE, categorie_id: 'cat-nue' }]
    faux.parTable.factures_emises = [{ ...FACTURE_SOURCE, source_de_la_vente: false }]
    monter(2025, true, false)
    expect(await screen.findByRole('heading', { name: 'Postes manquants' })).toBeTruthy()
    expect(screen.getAllByText('Catégorie fictive sans poste').length).toBeGreaterThan(0)
  })

  // Le garde symétrique : la même pièce, désignée à une facture d'un dossier qui n'a pas basculé — qui n'est donc pas source —,
  // se range là comme hier, et retient la validation.
  it('celui d’une facture qui n’est pas source : la carte et le préalable, comme hier', async () => {
    poser()
    faux.parTable.pieces = [PIECE, { ...EXEMPLAIRE, categorie_id: null }]
    faux.parTable.factures_emises = [{ ...FACTURE_SOURCE, source_de_la_vente: false }]
    monter(2025, true, false)
    await screen.findByText(/Pièces validées sans catégorie/)
    await screen.findByText(/de l'exercice sans catégorie/)
  })

  // EN ENGAGEMENT, LA VALIDATION NE LISAIT PAS LES VENTES FACTURÉES : depuis VF6a, lues en partie, elles la retiennent — sans
  // leurs factures sources, un exemplaire serait jugé comme une pièce qui compte. Leurs seules lignes tronquées suffisent.
  it('en engagement, les ventes facturées lues en partie retiennent la validation, et le disent', async () => {
    poserLesVentes()
    faux.muetApresParTable = { facture_lignes: 0 }
    render(
      <ContexteDossier annee={2025}>
        <ClotureTab codeNaf={null} statutTva={null} dossierId="dossier-de-test" assujettiTva={true} periodiciteTva="trimestrielle" ventesParLesFactures={true} modele={ENGAGEMENT} />
      </ContexteDossier>,
    )
    await screen.findByText(/La lecture du dossier est restée partielle \(les ventes facturées : leurs lignes/)
  })

  it('en engagement, les mêmes lues en entier : la validation ne se suspend pas', async () => {
    poserLesVentes()
    render(
      <ContexteDossier annee={2025}>
        <ClotureTab codeNaf={null} statutTva={null} dossierId="dossier-de-test" assujettiTva={true} periodiciteTva="trimestrielle" ventesParLesFactures={true} modele={ENGAGEMENT} />
      </ContexteDossier>,
    )
    await screen.findByRole('heading', { name: 'Valider l’exercice 2025' })
    expect(screen.queryByText(/La lecture du dossier est restée partielle/)).toBeNull()
  })

  it('compte l’encaissement de la facture source, et l’exemplaire ne compte plus — il se dit', async () => {
    poserLesVentes()
    monter(2025, true, true)
    // 1 000 € de recette facturée, 120 € d'achat et 600 € de cotisations : 280 € de bénéfice. Compté deux fois,
    // l'exemplaire en aurait ajouté 1 200 ; compté seul, sans la facture, la 2035 serait en déficit.
    const titre = await screen.findByText(/Report sur la déclaration des revenus 2025/)
    within(titre.parentElement!).getByText(/Bénéfice de 280 € : case 5QC/)
    screen.getByText(/Exemplaires d’une facture source, que la 2035 ne compte pas/)
    expect(screen.getByText(/Exemplaires d’une facture source/).textContent).toMatch(/\(1\) : CLIENT FICTIF\.$/)
    // La concordance dit la part qu'aucune écriture ne porte encore, à son motif : à écrire (étape VF4c3).
    screen.getByText(/1 vente facturée à écrire/)
  })

  // LA CONCORDANCE LIT LES ÉCRITURES DE LA VENTE FACTURÉE (étape VF4c3). Le brouillon est celui que la fonction de VF4b
  // écrit pour la composition de VF4a sur les MÊMES lignes que l'écran lit — rien n'est écrit à la main —, plus l'écriture
  // de la pièce d'achat ; sans cotisation, l'exercice est entièrement tenu.
  const carteDeConcordance = async () =>
    within((await screen.findByText(/Concordance avec les écritures — 2025/)).closest('.card') as HTMLElement)
  const ECRITURE_DE_L_ACHAT = {
    id: 'e-achat', dossier_id: 'dossier-de-test', piece_id: 'p1', ligne_bancaire_id: null, date: '2025-03-10', compte: '606100',
    libelle: 'FOURNISSEUR', montant: 120, sens: 'debit', statut: 'proposee', created_at: '2025-03-11T09:00:00Z',
    immobilisation_id: null, vehicule_id: null, declaration_tva_id: null, cotisation_id: null, encaissement_id: null, facture_id: null,
    ...NON_VALIDEE,
  }
  function brouillonDeLaVente(o: { encaissement?: Record<string, unknown>; mouvements?: MouvementDesEncaissements[] } = {}) {
    const c = ecrituresDesVentesFacturees({
      sources: {
        dossierId: 'dossier-de-test', factures: [FACTURE_SOURCE as FactureDesVentesEcrites], lignes: [LIGNE_FS],
        encaissements: [(o.encaissement ?? ENCAISSEMENT) as unknown as EncaissementVendu], parts: [PART],
      },
      mouvements: o.mouvements ?? [], comptesDeContrepartie: new Map(), exemplaires: [], mode: 'tresorerie', plan: PLAN_PAR_DEFAUT, banques: { cas: 'role', compte: PLAN_PAR_DEFAUT.banque, connus: null },
    })
    let i = 0
    return c.ecritures.flatMap((e) => lignesAuBrouillon('dossier-de-test', e).map((l) => ({
      ...l, id: `v${++i}`, created_at: `${e.date}T12:00:00Z`, immobilisation_id: null, vehicule_id: null, declaration_tva_id: null,
      cotisation_id: null, ...NON_VALIDEE,
    })))
  }

  it('l’écriture de l’encaissement au brouillon : la part concorde, au 706000', async () => {
    poserLesVentes()
    faux.parTable.cotisations_declarees = []
    faux.parTable.ecritures_brouillon = [ECRITURE_DE_L_ACHAT, ...brouillonDeLaVente()]
    faux.parTable.a_nouveaux = []
    monter(2025, true, true)
    const c = await carteDeConcordance()
    c.getByText(/La 2035 se retrouve dans les écritures de l’exercice/)
    expect(c.queryAllByText(/vente facturée/)).toHaveLength(0)
  })

  it('une écriture qui n’est plus celle que l’encaissement commande : « à réécrire », dans la section « Ventes facturées »', async () => {
    poserLesVentes()
    faux.parTable.cotisations_declarees = []
    faux.parTable.ecritures_brouillon = [
      ECRITURE_DE_L_ACHAT, ...brouillonDeLaVente().map((l) => (l.compte === '706000' ? { ...l, montant: 900 } : l)),
    ]
    faux.parTable.a_nouveaux = []
    monter(2025, true, true)
    const c = await carteDeConcordance()
    c.getByText('1 vente facturée à réécrire')
    c.getByText(/elle n’est plus celle que l’encaissement commande, à réécrire depuis la section « Ventes facturées »/)
    c.getByText('Écritures — Ventes facturées')
  })

  // LES FRAIS D'UN MOUVEMENT D'ENCAISSEMENTS (VF4C3-Q1) : l'encaissement cite le virement du même jour, que la banque crédite
  // de 1 197 € — 3 € de frais, que l'écriture du mouvement porte au 627000.
  const MOUVEMENT_A_FRAIS = {
    id: 'm-vir', dossier_id: 'dossier-de-test', date: '2025-05-10', libelle: 'VIR CLIENT FICTIF', montant: 1197, statut: 'rapprochee',
    piece_id: null, cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false, source_fichier: 'releve.csv',
    libelle_brut: null, emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false,
    reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null, created_at: '2025-05-11T09:00:00Z',
    encaissements_de_factures: true,
  }
  const CATEGORIE_FRAIS = {
    id: 'cat-frais', dossier_id: null, code: 'frais_bancaires', libelle: 'Frais bancaires', ordre: 2, compte_comptable: '627000',
    poste_2035: 'Frais financiers',
  }
  function poserLesFrais(o: { categories?: Record<string, unknown>[]; ecrits?: boolean } = {}) {
    poserLesVentes()
    faux.parTable.cotisations_declarees = []
    faux.parTable.categories = [CATEGORIE, ...(o.categories ?? [CATEGORIE_FRAIS])]
    const encaissement = { ...ENCAISSEMENT, ligne_bancaire_id: 'm-vir' }
    faux.parTable.encaissements_factures = [encaissement]
    faux.parTable.lignes_bancaires = [MOUVEMENT_A_FRAIS]
    faux.parTable.ecritures_brouillon = [
      ECRITURE_DE_L_ACHAT,
      ...((o.ecrits ?? true) ? brouillonDeLaVente({ encaissement, mouvements: [MOUVEMENT_A_FRAIS as unknown as MouvementDesEncaissements] }) : []),
    ]
    faux.parTable.a_nouveaux = []
  }

  it('les frais d’un mouvement que ses encaissements classent : la 2035 les compte sous le poste de « Frais bancaires », et concorde', async () => {
    poserLesFrais()
    monter(2025, true, true)
    // 1 000 € de recette facturée, 120 € d'achat et 3 € de frais : 877 € de bénéfice.
    within((await screen.findByText(/Report sur la déclaration des revenus 2025/)).parentElement!).getByText(/Bénéfice de 877 € : case 5QC/)
    const c = await carteDeConcordance()
    c.getByText(/La 2035 se retrouve dans les écritures de l’exercice/)
    expect(screen.queryByText(/Pas encore dans l’application/)).toBeNull()
    expect(screen.queryByText(/ne les compte pas encore/)).toBeNull()
    expect(screen.queryByText(/Frais d’encaissements absents du récapitulatif/)).toBeNull()
  })

  // LE VIREMENT MIXTE (étape VF5h ; VF2-Q2, selon VF5-Q2) : un crédit du 10 mai 2025 de 1 800 € porte l'encaissement de la
  // facture source (1 200 €) et celui d'une facture d'avant la bascule (600 € TTC, 500 € HT, du 20 décembre 2024), dont la
  // pièce est l'exemplaire désigné ; le mouvement est classé par ses encaissements. Ce qui se joue ici est le CÂBLAGE : que
  // l'écran tire les parts du virement mixte de la lecture des ventes, et les passe aux paiements — la pièce compte en 2025,
  // à la date du virement, et non en 2024 à sa date de facture.
  const FACTURE_D_AVANT = {
    ...FACTURE_SOURCE, id: 'fa', numero: 'F2024-0099', date_emission: '2024-12-20', source_de_la_vente: false,
  }
  const CATEGORIE_RECETTES = {
    id: 'cat-recettes', dossier_id: null, code: 'honoraires', libelle: 'Honoraires', ordre: 3, compte_comptable: '706000',
    poste_2035: 'Recettes',
  }
  const EXEMPLAIRE_D_AVANT = {
    ...PIECE, id: 'pa', nom_fichier: 'F2024-0099.pdf', type_piece: 'vente', date_piece: '2024-12-20', montant_ht: 500,
    montant_tva: 100, montant_ttc: 600, tiers: 'CLIENT D’AVANT', categorie_id: 'cat-recettes', facture_id: 'fa',
  }
  const VIREMENT_MIXTE = { ...MOUVEMENT_A_FRAIS, id: 'm-mixte', montant: 1800 }
  function poserLeVirementMixte(designee = true) {
    poserLesVentes()
    faux.parTable.cotisations_declarees = []
    faux.parTable.categories = [CATEGORIE, CATEGORIE_RECETTES]
    faux.parTable.pieces = [PIECE, designee ? EXEMPLAIRE_D_AVANT : { ...EXEMPLAIRE_D_AVANT, facture_id: null }]
    faux.parTable.factures_emises = [FACTURE_SOURCE, FACTURE_D_AVANT]
    faux.parTable.encaissements_factures = [
      { ...ENCAISSEMENT, ligne_bancaire_id: 'm-mixte' },
      { ...ENCAISSEMENT, id: 'enc-a', facture_id: 'fa', date_encaissement: '2025-05-08', montant: 600, ligne_bancaire_id: 'm-mixte', cree_le: '2025-05-08T10:00:00Z' },
    ]
    faux.parTable.encaissements_factures_taux = [PART, { encaissement_id: 'enc-a', dossier_id: 'dossier-de-test', taux: 20, montant: 600 }]
    faux.parTable.lignes_bancaires = [VIREMENT_MIXTE]
    faux.parTable.a_nouveaux = []
  }

  it('un virement mixte : l’exemplaire de la facture d’avant compte à la date du virement, pas à sa date de facture', async () => {
    poserLeVirementMixte()
    monter(2025, true, true)
    // 1 000 € de recette facturée, 500 € HT de l'exemplaire, 120 € d'achat : 1 380 € de bénéfice.
    within((await screen.findByText(/Report sur la déclaration des revenus 2025/)).parentElement!).getByText(/Bénéfice de 1\s380 € : case 5QC/)
    // Seul l'achat, que rien ne paie, s'y dit compté à sa date de facture ; l'exemplaire, payé par le virement, non.
    const carte = within(screen.getByText(/Pièces comptées à leur date de facture \(1\)/).closest('.card')!)
    carte.getByText('FOURNISSEUR')
    expect(carte.queryByText('CLIENT D’AVANT')).toBeNull()
  })

  it('… sans sa désignation, aucune part : la pièce retombe à sa date de facture, et la 2035 de 2025 ne la compte pas', async () => {
    poserLeVirementMixte(false)
    monter(2025, true, true)
    within((await screen.findByText(/Report sur la déclaration des revenus 2025/)).parentElement!).getByText(/Bénéfice de 880 € : case 5QC/)
  })

  // Le premier exercice à valider se tire des paiements, ceux du virement mixte compris : la vue « toutes années » ne
  // propose pas celui de la date de facture de l'exemplaire, que rien d'autre ne porte.
  it('… « toutes années » : l’exercice du virement, pas celui de la facture d’avant', async () => {
    const toutes = () => render(
      <ContexteDossier annee="toutes">
        <ClotureTab codeNaf={null} statutTva={null} dossierId="dossier-de-test" assujettiTva={true} periodiciteTva="trimestrielle" ventesParLesFactures={true} modele={TRESORERIE} />
      </ContexteDossier>,
    )
    poserLeVirementMixte()
    const avec = toutes()
    await screen.findByText(/Concordance avec les écritures — 2025/)
    expect(screen.queryByText(/Concordance avec les écritures — 2024/)).toBeNull()
    avec.unmount()
    // Sans sa désignation, l'exemplaire n'a pas de paiement : 2024, l'exercice de sa facture, se propose — le garde symétrique.
    poserLeVirementMixte(false)
    toutes()
    await screen.findByText(/Concordance avec les écritures — 2024/)
  })

  // En engagement, la validation se montre sans la 2035 : tant que les ventes facturées d'un dossier basculé ne sont pas
  // lues en entier, elle ignorerait ce que les virements mixtes paient — elle se suspend, et le dit, par la garde des
  // factures sources lues en partie (étape VF6a), la seule : le motif de la collection qui manque.
  it('… en engagement, la validation attend les ventes facturées lues en entier, et le dit', async () => {
    poserLeVirementMixte()
    faux.muetApresParTable = { encaissements_factures: 0 }
    render(
      <ContexteDossier annee={2025}>
        <ClotureTab codeNaf={null} statutTva={null} dossierId="dossier-de-test" assujettiTva={true} periodiciteTva="trimestrielle" ventesParLesFactures={true} modele={ENGAGEMENT} />
      </ContexteDossier>,
    )
    await screen.findByText('Exercice 2025')
    await screen.findByText(/La lecture du dossier est restée partielle \(les ventes facturées : les encaissements : /)
  })

  it('la catégorie propre au dossier l’emporte sur la commune du même code', async () => {
    poserLesFrais({
      categories: [CATEGORIE_FRAIS, { ...CATEGORIE_FRAIS, id: 'cat-frais-dossier', dossier_id: 'dossier-de-test', poste_2035: 'Autres frais divers de gestion' }],
    })
    faux.remplies = []
    URL.createObjectURL = () => 'blob:formulaire'
    URL.revokeObjectURL = () => {}
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    monter(2025, true, true)
    const c = await carteDeConcordance()
    c.getByText(/La 2035 se retrouve dans les écritures de l’exercice/)
    const bouton = await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    await act(async () => { bouton.click() })
    // Le poste de la catégorie du dossier, « Autres frais divers de gestion », va en case BM ; la commune l'aurait mis en BN.
    expect(faux.remplies[0].get('BM')).toBe(3)
    expect(faux.remplies[0].get('BN') ?? 0).toBe(0)
    expect(clic).toHaveBeenCalledTimes(1)
    vi.restoreAllMocks()
  })

  it('pas encore écrits : « à écrire » depuis la section « Ventes facturées »', async () => {
    poserLesFrais({ ecrits: false })
    monter(2025, true, true)
    const c = await carteDeConcordance()
    c.getByText(/La 2035 compte les frais que la banque a retenus sur ce mouvement d’encaissements/)
    expect(c.getAllByText('Écritures — Ventes facturées').length).toBeGreaterThan(0)
  })

  it('sans poste à la catégorie « Frais bancaires » : nulle ligne, une carte qui le dit, et la ligne 627 en écart', async () => {
    poserLesFrais({ categories: [{ ...CATEGORIE_FRAIS, poste_2035: null }] })
    faux.superAdmin = false
    monter(2025, true, true)
    // Les 3 € ne comptent pas : 880 € de bénéfice.
    within((await screen.findByText(/Report sur la déclaration des revenus 2025/)).parentElement!).getByText(/Bénéfice de 880 € : case 5QC/)
    const carteFrais = screen.getByText(/Frais d’encaissements absents du récapitulatif \(1\)/).closest('.card') as HTMLElement
    within(carteFrais).getByText(/qui n’a pas de poste 2035/)
    within(carteFrais).getByText(/seul l’administrateur de l’application en règle le poste/)
    within(carteFrais).getByText('Relevé du 10/05/2025 — F2025-0042')
    // La catégorie rejoint « Postes manquants », où son poste se règle — ici, une catégorie commune : la carte le dit.
    const postes = screen.getByText('Postes manquants').closest('.card') as HTMLElement
    within(postes).getByText('Frais bancaires')
    const c = await carteDeConcordance()
    c.getByText('1 frais d’encaissements sans poste')
    c.getByText(/la 2035 les compte sous le poste de la catégorie « Frais bancaires », qui n’en a pas/)
    c.getByText('Clôture — Postes manquants')
  })

  // LES SOURCES DES ÉCRITURES D'UN DOSSIER BASCULÉ, lues tout ou rien (VF4C3-Q1). Le relevé lu en partie ferme aussi le
  // formulaire (`lectureIncomplete`), mais n'empêche pas d'ordinaire la 2035 de s'afficher : basculé, elle ne se calcule plus.
  it('basculé, les sources de ses écritures lues en partie : le bandeau, et aucune 2035', async () => {
    poserLesFrais()
    faux.muetApresParTable = { lignes_bancaires: 0 }
    monter(2025, true, true)
    await screen.findByText(/Les ventes facturées du dossier n'ont pas pu être lues en entier \(les mouvements du relevé/)
    expect(screen.queryByText(/Report sur la déclaration des revenus/)).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Valider l’exercice 2025' })).toBeNull()
  })

  it('non basculé, le même relevé lu en partie : la 2035 s’affiche, son formulaire refusé — comme hier', async () => {
    poser()
    faux.muetApresParTable = { lignes_bancaires: 0 }
    monter(2025, true, false)
    await screen.findByText(/Report sur la déclaration des revenus 2025/)
    expect(screen.queryByText(/Les ventes facturées du dossier n'ont pas pu être lues en entier/)).toBeNull()
  })

  // LA VALIDATION D'UN DOSSIER BASCULÉ (étape VF7c) : l'écran compose ses ventes facturées sur la lecture qu'il fait déjà et
  // les passe aux préalables. Écrites à jour, leurs lignes sont numérotées — aucune « écriture que rien ne rattache » — ;
  // pas encore écrites, ou un virement sans son mouvement, la validation le dit sous les mots de la base.
  const carteDeValidation = async () =>
    within((await screen.findByRole('heading', { name: 'Valider l’exercice 2025' })).closest('.card') as HTMLElement)

  it('basculé, les écritures de la vente à jour : numérotées, aucune ne se dit orpheline ni à écrire', async () => {
    poserLesFrais()
    monter(2025, true, true)
    const v = await carteDeValidation()
    expect(v.queryByText(/que rien ne rattache/)).toBeNull()
    expect(v.queryByText(/vente facturée/)).toBeNull()
    expect(v.queryByText(/sans son mouvement/)).toBeNull()
  })

  it('basculé, l’encaissement pas encore écrit : la validation le nomme, sous les mots de la base', async () => {
    poserLesFrais({ ecrits: false })
    monter(2025, true, true)
    const v = await carteDeValidation()
    v.getByText(/^L'exercice 2025 porte une vente facturée qui n'est pas écrite : l’encaissement du 10\/05\/2025 de la facture F2025-0042 \(CLIENT FICTIF, virement, 1\s?200,00\s€\) — l'écrire avant la validation\.$/)
    v.getByText(/Dans Écritures, la section « Ventes facturées »/)
    expect(v.queryByText(/que rien ne rattache/)).toBeNull()
  })

  it('basculé, un virement sans son mouvement : la validation le refuse avant le clic', async () => {
    poserLesVentes()
    monter(2025, true, true)
    const v = await carteDeValidation()
    v.getByText("L'exercice 2025 porte un encaissement de la facture F2025-0042 par virement du 10/05/2025, sans son mouvement : il manque au relevé, ou n'y est pas rattaché — le rattacher avant la validation.")
  })

  // L'INSTANTANÉ VALIDÉ COMPTE SES ENCAISSEMENTS (étape VF7d) : la 2035 envoyée à la base, en version 2, dit l'encaissement
  // derrière la recette facturée et le mouvement derrière les frais ; relue validée, son récapitulatif le redit.
  it('basculé, la validation envoie une 2035 qui compte ses encaissements, et son récapitulatif les relit', async () => {
    poserLesFrais()
    // La caisse ABSENTE, posée et non lue du module : la version 2 de VF7d, quel que soit l'état du drapeau (voir plus haut).
    caisseDuTest.lecture = (dossierId) => ({ dossierId, enBase: false, lignes: [], complete: false, motif: null })
    // Sans la pièce d'achat (qu'aucun paiement ne règle) ni son exemplaire : l'exercice n'a que sa vente, et se valide.
    faux.parTable.pieces = []
    faux.parTable.ecritures_brouillon = (faux.parTable.ecritures_brouillon as { id: string }[]).filter((l) => l.id !== 'e-achat')
    faux.reponses.valider_exercice = { data: { annee: 2025, lignes: 6, ecritures: 2 }, error: null }
    faux.apresValidation = {
      dossier_id: 'dossier-de-test', annee: 2025, valide_le: '2026-01-15T10:00:00Z', valide_par: 'chef', mode_comptable: 'tresorerie',
      nb_lignes: 6, nb_ecritures: 2, total_debit: 1, total_credit: 1, empreinte_precedente: null, empreinte: 'a'.repeat(64),
    }
    faux.estChef = true
    vi.spyOn(window, 'confirm').mockImplementation(() => true)
    monter(2025, true, true)
    const v = await carteDeValidation()
    v.getByText(/Rien n.empêche de valider cet exercice/)
    await act(async () => { fireEvent.click(v.getByRole('button', { name: 'Valider l’exercice 2025' })) })
    const params = faux.appels.find((a) => a.nom === 'valider_exercice')!.params as {
      p_declaration: { version: number; postes: { poste: string; nbPieces: number; nbMouvements: number; nbEncaissements: number }[] }
    }
    expect(params.p_declaration.version).toBe(2)
    expect(params.p_declaration.postes.map((p) => [p.poste, p.nbPieces, p.nbMouvements, p.nbEncaissements])).toEqual([
      ['Recettes encaissées y compris les remboursements de frais', 0, 0, 1],
      ['Frais financiers', 0, 1, 0],
    ])
    const recap = (await screen.findByText('Ce que compte la 2035 validée, poste par poste')).closest('details') as HTMLElement
    const nombres = (poste: string) =>
      within(within(recap).getByText(poste).closest('tr') as HTMLElement).getAllByRole('cell').slice(2).map((c) => c.textContent)
    expect(nombres('Recettes encaissées y compris les remboursements de frais')).toEqual(['0', '0', '1'])
    expect(nombres('Frais financiers')).toEqual(['0', '1', '0'])
  })

  it('une facture source dans un dossier qui ne se dit pas basculé : les lectures ne se tiennent pas, aucune 2035', async () => {
    poserLesVentes()
    monter(2025, true, false)
    await screen.findByText(/les ventes facturées comptent une facture source alors que le dossier ne se dit pas basculé/)
    expect(screen.queryByText(/Report sur la déclaration des revenus/)).toBeNull()
  })

  // Un exercice qui n'a que les frais d'un mouvement d'encaissements se propose comme un autre, toutes années affichées : un
  // chèque encaissé le 31 décembre, que la banque crédite le 2 janvier de 2 € de moins.
  it('propose l’exercice que seuls les frais d’un mouvement d’encaissements touchent, toutes années affichées', async () => {
    poserLesFrais({ ecrits: false })
    faux.parTable.pieces = []
    const encaissement = { ...ENCAISSEMENT, date_encaissement: '2025-12-31', cree_le: '2025-12-31T10:00:00Z', moyen: 'cheque', ligne_bancaire_id: 'm-vir' }
    faux.parTable.encaissements_factures = [encaissement]
    faux.parTable.lignes_bancaires = [{ ...MOUVEMENT_A_FRAIS, date: '2026-01-02', montant: 1198 }]
    render(
      <ContexteDossier annee="toutes">
        <ClotureTab codeNaf={null} statutTva={null} dossierId="dossier-de-test" assujettiTva={true} periodiciteTva="trimestrielle" ventesParLesFactures={true} modele={TRESORERIE} />
      </ContexteDossier>,
    )
    const titre = await screen.findByText(/Report sur la déclaration des revenus 2026/)
    within(titre.parentElement!).getByText(/Déficit de 2 € : case 5QE/)
  })

  it('le dossier n’a aucune catégorie « Frais bancaires » : la carte le dit', async () => {
    poserLesFrais({ categories: [] })
    monter(2025, true, true)
    await screen.findByText(/Report sur la déclaration des revenus 2025/)
    const carteFrais = screen.getByText(/Frais d’encaissements absents du récapitulatif \(1\)/).closest('.card') as HTMLElement
    within(carteFrais).getByText(/que le dossier n’a pas/)
  })

  it('dit les ventes écartées et les excédents, une ligne chacun, et se tait sans eux', async () => {
    poserLesVentes()
    // Une facture source sans ligne : écartée. Et un avoir de 100 € HT émis après le paiement entier : 120 € de trop.
    faux.parTable.factures_emises = [
      FACTURE_SOURCE,
      { ...FACTURE_SOURCE, id: 'fv', numero: 'F2025-0043', tiers_nom: 'CLIENT SANS LIGNE' },
      { ...FACTURE_SOURCE, id: 'av', type: 'avoir', numero: 'A2025-0001', facture_origine_id: 'fs', date_emission: '2025-06-01' },
    ]
    faux.parTable.facture_lignes = [LIGNE_FS, { ...LIGNE_FS, id: 'lav', facture_id: 'av', prix_unitaire_ht: 100, quantite: -1 }]
    monter(2025, true, true)
    const ecartees = await screen.findByText(/Ventes facturées que la 2035 ne compte pas \(1\)/)
    expect(ecartees.textContent).toContain("F2025-0043 (CLIENT SANS LIGNE) — la facture n'a aucune ligne")
    const excedents = screen.getByText(/Ventes facturées encaissées au-delà de la facture nette de ses avoirs \(1\)/)
    expect(excedents.textContent).toMatch(/F2025-0042 \(CLIENT FICTIF\) à 20 %, 120,00\s€ de trop/)
    // L'excédent est compté : l'argent a été reçu.
    within((await screen.findByText(/Report sur la déclaration des revenus 2025/)).parentElement!).getByText(/Bénéfice de 280 € : case 5QC/)
  })

  // Un exercice qui n'a qu'un encaissement d'une facture source se propose comme un autre, toutes années affichées : la
  // liste des exercices ne suivait que les pièces, le relevé, les cotisations, les biens et les véhicules.
  it('propose l’exercice d’un encaissement que rien d’autre ne date, toutes années affichées', async () => {
    poserLesVentes()
    faux.parTable.encaissements_factures = [{ ...ENCAISSEMENT, date_encaissement: '2027-02-10', cree_le: '2027-02-10T10:00:00Z' }]
    render(
      <ContexteDossier annee="toutes">
        <ClotureTab codeNaf={null} statutTva={null} dossierId="dossier-de-test" assujettiTva={true} periodiciteTva="trimestrielle" ventesParLesFactures={true} modele={TRESORERIE} />
      </ContexteDossier>,
    )
    const titre = await screen.findByText(/Report sur la déclaration des revenus 2027/)
    within(titre.parentElement!).getByText(/Bénéfice de 1\s000 € : case 5QC/)
  })

  it('sans vente facturée, aucune des trois lignes', async () => {
    poser()
    monter(2025, true, true)
    await screen.findByText(/Report sur la déclaration des revenus 2025/)
    for (const ligne of LIGNES_DISCRETES) expect(screen.queryByText(ligne)).toBeNull()
  })

  // Le second garde du câblage : une lecture des ventes facturées qui ne revient pas entière.
  it.each(['factures_emises', 'facture_lignes', 'encaissements_factures', 'encaissements_factures_taux'])(
    'lue en partie (%s) : le bandeau, et ni chiffre, ni formulaire, ni validation',
    async (table) => {
      poserLesVentes()
      faux.muetApresParTable = { [table]: 0 }
      monter(2025, true, true)
      await screen.findByText(/Les ventes facturées du dossier n'ont pas pu être lues en entier/)
      expect(screen.queryByRole('button', { name: /Remplir le formulaire officiel/ })).toBeNull()
      expect(screen.queryByRole('heading', { name: 'Valider l’exercice 2025' })).toBeNull()
      expect(screen.queryByText(/Report sur la déclaration des revenus/)).toBeNull()
      expect(screen.queryByText(/Aucune 2035 à préparer/)).toBeNull()
      for (const ligne of LIGNES_DISCRETES) expect(screen.queryByText(ligne)).toBeNull()
    },
  )

  it('pas encore revenue : « Chargement… », et rien d’autre de la 2035', async () => {
    poserLesVentes()
    let liberer: () => void = () => {}
    faux.attentes.encaissements_factures_taux = new Promise<void>((r) => { liberer = r })
    monter(2025, true, true)
    await act(async () => {})
    expect(screen.getAllByText('Chargement…').length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: /Remplir le formulaire officiel/ })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Valider l’exercice 2025' })).toBeNull()
    expect(screen.queryByText(/Aucune 2035 à préparer/)).toBeNull()
    await act(async () => { liberer() })
    await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
  })

  it('un dossier changé en cours de route ne reprend pas la lecture de l’autre', async () => {
    // Le dossier quitté a une facture source sans ligne — sa vente écartée se dirait — ; le dossier ouvert n'en a aucune.
    poser()
    faux.parTable.factures_emises = [{ ...FACTURE_SOURCE, id: 'fa', dossier_id: 'dossier-quitte', numero: 'F2025-9999', tiers_nom: 'CLIENT QUITTÉ' }]
    let liberer: () => void = () => {}
    faux.attentes.factures_emises = new Promise<void>((r) => { liberer = r })
    const vue = render(
      <ContexteDossier annee={2025}>
        <ClotureTab codeNaf={null} statutTva={null} dossierId="dossier-quitte" assujettiTva={true} periodiciteTva="trimestrielle" ventesParLesFactures={false} modele={TRESORERIE} />
      </ContexteDossier>,
    )
    await act(async () => {})
    // Le dossier ouvert répond tout de suite ; celui qu'on a quitté, après lui.
    faux.attentes = {}
    vue.rerender(
      <ContexteDossier annee={2025}>
        <ClotureTab codeNaf={null} statutTva={null} dossierId="dossier-de-test" assujettiTva={true} periodiciteTva="trimestrielle" ventesParLesFactures={true} modele={TRESORERIE} />
      </ContexteDossier>,
    )
    await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    await act(async () => { liberer() })
    // La réponse tardive ne remplace rien : la 2035 du dossier ouvert reste, sans la vente écartée de l'autre.
    screen.getByRole('button', { name: /Remplir le formulaire officiel/ })
    within((await screen.findByText(/Report sur la déclaration des revenus 2025/)).parentElement!).getByText(/Déficit de 720 € : case 5QE/)
    expect(screen.queryByText(/CLIENT QUITTÉ/)).toBeNull()
    for (const ligne of LIGNES_DISCRETES) expect(screen.queryByText(ligne)).toBeNull()
  })
})

const OPERATION_2025 = { id: 'o', dossier_id: 'dossier-de-test', genre: 'recette' as const, date: '2025-06-12', montant: 200, categorie_id: 'cat-hono', taux_tva: null, encaissements_du_jour: [], piece_id: null, origine: 'cabinet' as const, remplace_id: null, cree_le: '2025-06-12T18:00:00Z', cree_par: 'u', retire_le: null, retire_par: null }


// LA CAISSE DANS LA 2035 (ligne 26.6, étape C3a), le drapeau levé : l'écran lit la caisse avec le reste, en compte les
// recettes à leur date, et ne calcule rien d'une caisse lue en partie — il le dit, et n'offre ni formulaire ni validation.
describe('ClotureTab — les recettes de caisse', () => {
  const HONORAIRES = {
    id: 'cat-hono', dossier_id: null, code: 'honoraires', libelle: 'Honoraires', ordre: 2, compte_comptable: '706000',
    poste_2035: 'Recettes encaissées y compris les remboursements de frais',
  }
  const RECETTE = OPERATION_2025

  function poserLaCaisse(lecture: (dossierId: string) => unknown) {
    poser()
    faux.parTable.categories = [CATEGORIE, HONORAIRES]
    caisseDuTest.lecture = lecture
  }

  it('compte une recette en espèces à sa date, dans la ligne 1', async () => {
    poserLaCaisse((dossierId) => ({ dossierId, enBase: true, lignes: [RECETTE], complete: true, motif: null }))
    monter(2025)
    // 600 € de cotisations et 120 € d'achat, 200 € d'espèces reçues : un déficit de 520 €.
    const report = await screen.findByText(/Report sur la déclaration des revenus 2025/)
    within(report.parentElement!).getByText(/Déficit de 520 € : case 5QE/)
    expect(screen.queryByText(/La caisse du dossier/)).toBeNull()
  })

  it('une caisse lue en partie : ni 2035, ni formulaire, et l’écran le dit', async () => {
    poserLaCaisse((dossierId) => ({ dossierId, enBase: true, lignes: [], complete: false, motif: 'lecture interrompue' }))
    monter(2025)
    await screen.findByText(/La caisse du dossier n.a pas pu être lue en entier \(lecture interrompue\)/)
    expect(screen.queryByText(/Report sur la déclaration des revenus/)).toBeNull()
    expect(screen.queryByRole('button', { name: /Remplir le formulaire officiel/ })).toBeNull()
  })

  it('la caisse d’un autre dossier ne vaut pas : l’écran attend', async () => {
    poserLaCaisse(() => ({ dossierId: 'un-autre-dossier', enBase: true, lignes: [RECETTE], complete: true, motif: null }))
    monter(2025)
    await screen.findByText('Chargement…')
    expect(screen.queryByText(/Report sur la déclaration des revenus/)).toBeNull()
  })
})

// LA DÉCLARATION PRINCIPALE N° 2035-SD (demande du cabinet du 17/11/2026, docs/conceptions/55-formulaire-2035-sd.md). Ce qui se
// joue ici est le CÂBLAGE : que l'écran envoie les cases que le PDF de la 2035-A/B porte et le registre lu en entier, sous un
// verrou, et qu'une lecture partielle retienne le bouton.
describe('ClotureTab — la déclaration 2035-SD', () => {
  function preparer() {
    faux.formulaire2035SDOffert = true
    faux.declarations2035SD = []
    faux.entetes2035SD = []
    faux.attente2035SD = null
    faux.debutActivite = null
    URL.createObjectURL = () => 'blob:declaration'
    URL.revokeObjectURL = () => {}
  }

  // 2035SD-Q1 (A), réponse du cabinet du 17/11/2026.
  it('reprend le début d’activité de l’onglet Cotisations en date de début de la profession', async () => {
    preparer()
    faux.debutActivite = '2019-09-01'
    poser()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    monter()
    const bouton = await screen.findByRole('button', { name: /Déclaration 2035-SD/ })
    await act(async () => { bouton.click() })
    expect(faux.entetes2035SD[0]).toMatchObject({ debutDeLaProfession: '2019-09-01' })
    vi.restoreAllMocks()
  })

  it('un début d’activité illisible laisse la case vide, et le dit', async () => {
    preparer()
    faux.debutActivite = undefined
    poser()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    monter()
    const bouton = await screen.findByRole('button', { name: /Déclaration 2035-SD/ })
    await act(async () => { bouton.click() })
    expect(faux.entetes2035SD[0]).toMatchObject({ debutDeLaProfession: null })
    expect(await screen.findByText(/la date de début de la profession reste vide sur la 2035-SD/)).toBeTruthy()
    faux.debutActivite = null
    vi.restoreAllMocks()
  })

  it('envoie la ligne 1 et le tableau tirés des cases du formulaire et du registre, et le déclarant', async () => {
    preparer()
    poser({}, [immobilisation({ date_acquisition: '2025-07-01' })])
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    monter()
    const bouton = await screen.findByRole('button', { name: /Déclaration 2035-SD/ })
    expect(bouton.hasAttribute('disabled')).toBe(false)
    await act(async () => { bouton.click() })

    expect(faux.declarations2035SD).toHaveLength(1)
    const d = faux.declarations2035SD[0]
    expect(d.annee).toBe(2025)
    // La dotation proratisée du bien (1 200 €) : la case CH que la carte montre, que le tableau redit.
    expect(d.immobilisations).toMatchObject({ totalGeneral: 1200, dotationNette: 1200, ch: 1200, concorde: true })
    // Une dépense de 120 € et 1 200 € de dotation : la 2035-B est en déficit, la ligne 1 le reporte.
    expect(d.benefice).toBe(0)
    expect(d.deficit).toBeGreaterThan(0)
    // Dossier redevable (`assujettiTva` par défaut du montage) : les colonnes 2 et 3 sont à saisir, et c'est dit avant le clic.
    expect(screen.getByText(/2035-SD : Dossier redevable de la TVA/)).toBeTruthy()
    expect(faux.entetes2035SD[0]).toMatchObject({ nom: 'Dossier de test', activite: 'Infirmier', siret: '12345678901234' })
    expect(clic).toHaveBeenCalledTimes(1)
    vi.restoreAllMocks()
  })

  // 2035SD-Q4 (A), réponse du cabinet du 28/11/2026 : la dénomination imprimée quand elle est saisie, sinon le nom du dossier.
  it('inscrit au déclarant la dénomination imprimée du dossier quand elle est saisie', async () => {
    preparer()
    poser()
    faux.parTable.dossiers = [{ nom: 'Dossier de test', libelle_naf: 'Infirmier', siret: '12345678901234', denomination_imprimee: 'Claire Moreau EI' }]
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    monter()
    const bouton = await screen.findByRole('button', { name: /Déclaration 2035-SD/ })
    await act(async () => { bouton.click() })
    expect(faux.entetes2035SD[0]).toMatchObject({ nom: 'Claire Moreau EI', activite: 'Infirmier' })
    vi.restoreAllMocks()
  })

  it('deux clics dans le même geste ne remplissent qu’une déclaration', async () => {
    preparer()
    let relacher = () => {}
    faux.attente2035SD = new Promise<void>((r) => { relacher = r })
    poser()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    monter()
    const bouton = await screen.findByRole('button', { name: /Déclaration 2035-SD/ })
    await act(async () => {
      fireEvent.click(bouton)
      fireEvent.click(bouton)
    })
    expect(faux.declarations2035SD).toHaveLength(1)
    await act(async () => { relacher() })
    vi.restoreAllMocks()
  })

  it('est retenue quand le registre des immobilisations n’est lu qu’en partie', async () => {
    preparer()
    poser({ immobilisations: 1 }, [immobilisation({ id: 'i1' }), immobilisation({ id: 'i2' })])
    monter()
    await screen.findByText(/n'a pas pu être lue en entier/)
    const bouton = await screen.findByRole('button', { name: /Déclaration 2035-SD/ })
    expect(bouton.hasAttribute('disabled')).toBe(true)
    await act(async () => { fireEvent.click(bouton) })
    expect(faux.declarations2035SD).toHaveLength(0)
  })

  // La conception 63, § 6 : le bien sorti dans l'année se dit sous le bouton, comme sur sa ligne du PDF ; un bien qui ne sort pas, rien.
  it('dit le bien sorti dans l’année, aux mots de sa fiche ; sans sortie, rien', async () => {
    preparer()
    poser({}, [immobilisation({ date_acquisition: '2024-01-01' })])
    faux.parTable.sorties_d_immobilisations = [{
      id: 's1', dossier_id: 'dossier-de-test', immobilisation_id: 'i1', nature: 'cession', date_sortie: '2025-06-30', prix: 5000,
      quote_part_numerateur: 1, quote_part_denominateur: 1, base_deductible: null, annees_sous_bareme: [], deduits_du_cumul_repris: null,
      exoneration_numerateur: null, exoneration_denominateur: null, modifiee_le: '2025-07-01T09:00:00Z',
    }]
    const avec = monter()
    await screen.findByRole('button', { name: /Déclaration 2035-SD/ })
    expect(await screen.findByText('2035-SD, tableau I : « Ordinateur », sorti le 30/06/2025 (cession).')).toBeTruthy()
    avec.unmount()

    preparer()
    poser({}, [immobilisation({ date_acquisition: '2024-01-01' })])
    monter()
    await screen.findByRole('button', { name: /Déclaration 2035-SD/ })
    expect(screen.queryByText(/sorti le/)).toBeNull()
  })

  it('drapeau baissé, aucun bouton : l’écran d’avant', async () => {
    preparer()
    faux.formulaire2035SDOffert = false
    poser()
    monter()
    await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    expect(screen.queryByRole('button', { name: /Déclaration 2035-SD/ })).toBeNull()
    faux.formulaire2035SDOffert = true
  })
})

// UNE SOURCE DE LA 2035 LUE EN PARTIE NE SE DIT PAS « AUCUNE 2035 » (relecture adverse de l'écran, 12/12/2026). Les sorties du
// registre, les écritures de l'expert-comptable, la part personnelle des pièces et les véhicules aux frais réels retiennent tout le
// calcul (`declarations` vide) : l'écran disait alors « Aucune 2035 à préparer pour l'instant », une affirmation du vide sur une
// lecture partielle. Il dit désormais ce qui n'a pas été lu, comme pour la caisse et les ventes facturées.
describe('ClotureTab — une source de la 2035 lue en partie', () => {
  it('les sorties du registre lues en partie : le motif est dit, jamais « Aucune 2035 »', async () => {
    poser({ sorties_d_immobilisations: 0 })
    faux.parTable.sorties_d_immobilisations = [{ id: 's1', dossier_id: 'dossier-de-test' }]
    monter()
    await screen.findByText(/sorties du registre/)
    expect(screen.queryByText(/Aucune 2035 à préparer/)).toBeNull()
    expect(screen.queryByRole('button', { name: /Remplir le formulaire officiel/ })).toBeNull()
  })
  // Le PDF de la 2035-A/B : deux clics dans le même `act` n'en produisent qu'un (le verrou), et un échec se dit, le verrou relâché.
  it('deux clics sur « Remplir le formulaire officiel » ne remplissent qu’une fois ; un échec se dit et se rejoue', async () => {
    poser()
    faux.exercicesRemplis = []
    URL.createObjectURL = () => 'blob:formulaire'
    URL.revokeObjectURL = () => {}
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    try {
      monter()
      const bouton = await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
      await act(async () => {
        fireEvent.click(bouton)
        fireEvent.click(bouton)
      })
      await waitFor(() => expect(faux.exercicesRemplis).toHaveLength(1))
      faux.echec2035 = true
      await act(async () => { fireEvent.click(bouton) })
      await screen.findByText(/Génération du formulaire impossible|gabarit introuvable/)
      faux.echec2035 = false
      await act(async () => { fireEvent.click(bouton) })
      await waitFor(() => expect(faux.exercicesRemplis).toHaveLength(2))
    } finally {
      faux.echec2035 = false
      vi.restoreAllMocks()
    }
  })

  // Le bouton, une fois le PDF produit, dit « Régénérer », le mot du reste de l'application (il disait « Regénérer »).
  it('le formulaire produit, le bouton dit « Régénérer le formulaire », accentué', async () => {
    poser()
    URL.createObjectURL = () => 'blob:formulaire'
    URL.revokeObjectURL = () => {}
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    try {
      monter()
      const bouton = await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
      await act(async () => { fireEvent.click(bouton) })
      await screen.findByRole('button', { name: /↻ Régénérer le formulaire/ })
    } finally {
      vi.restoreAllMocks()
    }
  })
})

// LES RESTES D'ÉCRAN DE LA RELECTURE ADVERSE DE CLÔTURE (12/12/2026). Les avis d'un PDF produit se disaient en rouge, en haut de
// l'onglet, loin du bouton ; la raison d'un bouton retenu ne vivait que dans son `title`, invisible au téléphone ; l'avertissement
// « toutes les années » parlait d'un total mélangé que l'écran ne montre plus ; le nom du fichier coupait les lettres accentuées.
describe('ClotureTab — les avis du PDF près du bouton, la raison d’un bouton retenu, le nom du fichier', () => {
  const carteDu = (bouton: HTMLElement) => bouton.closest('.card') as HTMLElement
  const espaces = (t: string | null) => (t ?? '').replace(/[  ]/g, ' ')

  it('les cases non placées d’un PDF produit se disent sous le bouton, en attention, jamais en erreur', async () => {
    poser()
    faux.codesSansAncrage = ['CA', 'CP']
    URL.createObjectURL = () => 'blob:formulaire'
    URL.revokeObjectURL = () => {}
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    try {
      monter()
      const bouton = await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
      await act(async () => { bouton.click() })
      const avis = await screen.findByText(/Cases non placées sur le formulaire : CA, CP/)
      expect(carteDu(bouton).contains(avis)).toBe(true)
      expect(avis.className).not.toContain('error-text')
      expect(avis.getAttribute('role')).toBe('note')
      expect([...document.querySelectorAll('.error-text')].some((e) => /Cases non placées/.test(e.textContent ?? ''))).toBe(false)
    } finally {
      vi.restoreAllMocks()
    }
  })

  it('l’échec de la génération se dit sous le bouton cliqué, en erreur', async () => {
    poser()
    URL.createObjectURL = () => 'blob:formulaire'
    URL.revokeObjectURL = () => {}
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    faux.echec2035 = true
    try {
      monter()
      const bouton = await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
      await act(async () => { bouton.click() })
      const echec = await screen.findByText(/gabarit introuvable|Génération du formulaire impossible/)
      expect(carteDu(bouton).contains(echec)).toBe(true)
      expect(echec.className).toContain('error-text')
    } finally {
      faux.echec2035 = false
      vi.restoreAllMocks()
    }
  })

  it('l’avis de la 2035-SD se dit sous ses boutons, en attention', async () => {
    faux.formulaire2035SDOffert = true
    faux.debutActivite = undefined
    URL.createObjectURL = () => 'blob:declaration'
    URL.revokeObjectURL = () => {}
    poser()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    try {
      monter()
      const bouton = await screen.findByRole('button', { name: /Déclaration 2035-SD/ })
      await act(async () => { bouton.click() })
      const avis = await screen.findByText(/la date de début de la profession reste vide sur la 2035-SD/)
      expect(carteDu(bouton).contains(avis)).toBe(true)
      expect(avis.className).not.toContain('error-text')
    } finally {
      faux.debutActivite = null
      vi.restoreAllMocks()
    }
  })

  it('un bouton retenu dit sa raison en texte sous lui, pas seulement dans son titre', async () => {
    faux.formulaire2035SDOffert = true
    poser({ immobilisations: 1 }, [immobilisation({ id: 'i1' }), immobilisation({ id: 'i2' })])
    monter()
    const bouton = await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
    expect(bouton.hasAttribute('disabled')).toBe(true)
    const carte = within(carteDu(bouton))
    expect(carte.getByText(/^Remplir le formulaire officiel : lecture partielle d’une des collections de la déclaration/)).toBeTruthy()
    expect(carte.getByText(/^Déclaration 2035-SD : lecture partielle d’une des collections de la déclaration/)).toBeTruthy()
  })

  it('l’annexe 2035-E qui retient le bouton le dit en texte', async () => {
    poser({ saisies_2035e: 0 })
    faux.saisies2035E = true
    try {
      faux.parTable.categories = [CATEGORIE, {
        id: 'cat-recettes', dossier_id: null, code: 'ventes_prestations', libelle: 'Ventes / prestations', ordre: 2,
        compte_comptable: '706000', poste_2035: 'Recettes',
      }]
      faux.parTable.pieces = [PIECE, {
        ...PIECE, id: 'p-recette', type_piece: 'vente', date_piece: '2025-05-02', montant_ttc: 160_000, tiers: 'CPAM', categorie_id: 'cat-recettes',
      }]
      faux.parTable.saisies_2035e = [{
        id: 's1', annee: 2025, loyers_deductibles: 0, plus_values: 0, variation_de_stock: 0, taxes_sur_le_chiffre_d_affaires: 0,
        dotations_biens_mis_a_disposition: 0, moins_values: 0, mono_etablissement: false, effectif: null,
      }]
      monter(2025, false)
      const bouton = await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
      await waitFor(() => expect(bouton).toHaveProperty('disabled', true))
      expect(within(carteDu(bouton)).getByText(/^Remplir le formulaire officiel : annexe 2035-E/)).toBeTruthy()
    } finally {
      faux.saisies2035E = false
    }
  })

  it('« toutes les années » ne dit plus un total mélangé : chaque 2035 reste celle de son exercice', async () => {
    poser()
    faux.parTable.pieces = [PIECE, { ...PIECE, id: 'p2', date_piece: '2024-05-10' }]
    render(
      <ContexteDossier annee="toutes">
        <ClotureTab codeNaf={null} statutTva={null} dossierId="dossier-de-test" assujettiTva={true} periodiciteTva="trimestrielle" ventesParLesFactures={false} modele={TRESORERIE} />
      </ContexteDossier>,
    )
    await screen.findAllByRole('button', { name: /Remplir le formulaire officiel/ })
    const texte = espaces(document.body.textContent)
    expect(texte).not.toContain('sont mélangés dans ce total')
    expect(texte).toMatch(/Tous les exercices sont affichés \(\d{4}, \d{4}\) : chaque 2035 ci-dessous reste celle de son exercice/)
  })

  it('le nom du fichier garde les lettres accentuées, sans leur accent', async () => {
    poser()
    faux.parTable.dossiers = [{ nom: 'Médecin Œuvre & Cœur', libelle_naf: 'Infirmier', siret: '12345678901234' }]
    URL.createObjectURL = () => 'blob:formulaire'
    URL.revokeObjectURL = () => {}
    const noms: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { noms.push(this.download) })
    try {
      monter()
      const bouton = await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
      await act(async () => { bouton.click() })
      await waitFor(() => expect(noms).toEqual(['2035-2025-Medecin-OEuvre-Coeur.pdf']))
    } finally {
      vi.restoreAllMocks()
    }
  })
})

// CLOT-VIDE-Q1 (A) : au-dessus de la 2035, les mouvements du relevé de l'exercice qui ne sont pas encore classés, comptés par la
// règle du point de la Vue d'ensemble (lib/mouvementsNonClassesDeLExercice.ts) ; muette sans aucun, sans chiffre sur une lecture
// partielle ; le bouton ouvre Banque sur « Non rapprochés », l'exercice réglé.
describe('ClotureTab — les mouvements du relevé non classés, dits au-dessus de la 2035', () => {
  const libre = (id: string, date: string, statut = 'non_rapprochee') => ({
    id, dossier_id: 'dossier-de-test', date, libelle: 'VIR DIVERS', montant: -5, statut, piece_id: null, cotisation_id: null,
    categorie_id: null, emprunt_id: null, ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null,
    prelevement_personnel: false, source_fichier: null, libelle_brut: null, created_at: '2025-01-07T09:00:00Z',
  })
  // Le texte du nœud, ses espaces insécables (`typo`) ramenées à des espaces par la normalisation de Testing Library.
  const PHRASE = '2 mouvements du relevé de 2025 ne sont pas encore classés : ils ne sont pas dans cette 2035.'

  it('les compte pour l’exercice affiché seul, et mène à Banque sur « Non rapprochés »', async () => {
    poser()
    faux.parTable.lignes_bancaires = [
      libre('m1', '2025-02-03'), libre('m2', '2025-07-01'), libre('m3', '2026-01-04'), libre('m4', '2025-03-03', 'ignoree'),
    ]
    const onNavigate = vi.fn()
    render(
      <ContexteDossier annee={2025}>
        <ClotureTab codeNaf={null} statutTva={null} dossierId="dossier-de-test" assujettiTva periodiciteTva="trimestrielle" ventesParLesFactures={false} modele={TRESORERIE} onNavigate={onNavigate} />
      </ContexteDossier>,
    )
    const phrase = await screen.findByText(PHRASE)
    fireEvent.click(within(phrase.closest('.card') as HTMLElement).getByRole('button', { name: 'Voir les mouvements non rapprochés' }))
    expect(onNavigate).toHaveBeenCalledWith('banque', undefined, 'non_rapprochee')
  })

  it('muette sans mouvement non classé', async () => {
    poser()
    faux.parTable.lignes_bancaires = [libre('m1', '2025-02-03', 'rapprochee')]
    monter(2025)
    await screen.findByText(/Report sur la déclaration des revenus 2025/)
    expect(screen.queryByText(/pas encore classé/)).toBeNull()
  })

  // LE DOSSIER NEUF APRÈS SON PREMIER IMPORT, le cas que la fiche visait : aucune pièce, aucune échéance, un relevé de l'année en
  // cours dont rien n'est classé. Le 18/12/2026, à Paris : 2026 n'est pas terminé, aucun exercice n'est « à valider ».
  describe('le dossier neuf après son premier import', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date(2026, 11, 18, 12, 0, 0))
    })
    afterEach(() => { vi.useRealTimers() })
    function poserLeDossierNeuf() {
      poser({}, [], [])
      faux.parTable.pieces = []
      faux.parTable.lignes_bancaires = [libre('m1', '2026-02-03'), libre('m2', '2026-07-01')]
    }

    it('l’exercice choisi (celui que la page choisit d’emblée) : la phrase au-dessus de sa 2035', async () => {
      poserLeDossierNeuf()
      monter(2026)
      await screen.findByText('2 mouvements du relevé de 2026 ne sont pas encore classés : ils ne sont pas dans cette 2035.')
      await screen.findByText(/Report sur la déclaration des revenus 2026/)
    })

    // Sous « Toutes », Clôture ne parcourt que les exercices où quelque chose est classé, ou que la validation attend : 2026,
    // en cours, n'en est pas. Ses mouvements non classés se disent quand même, sans 2035 inventée ni « Aucune 2035 à préparer ».
    it('« Toutes » : la phrase sans 2035, et le même bouton vers Banque', async () => {
      poserLeDossierNeuf()
      const onNavigate = vi.fn()
      render(
        <ContexteDossier annee="toutes">
          <ClotureTab codeNaf={null} statutTva={null} dossierId="dossier-de-test" assujettiTva periodiciteTva="trimestrielle" ventesParLesFactures={false} modele={TRESORERIE} onNavigate={onNavigate} />
        </ContexteDossier>,
      )
      const phrase = await screen.findByText(
        '2 mouvements du relevé de 2026 ne sont pas encore classés : aucune 2035 ne les compte tant qu’ils ne sont pas classés.')
      expect(screen.queryByText(/Aucune 2035 à préparer/)).toBeNull()
      expect(screen.queryByText(/Report sur la déclaration des revenus/)).toBeNull()
      expect(screen.queryByRole('button', { name: /Remplir le formulaire officiel/ })).toBeNull()
      fireEvent.click(within(phrase.closest('.card') as HTMLElement).getByRole('button', { name: 'Voir les mouvements non rapprochés' }))
      expect(onNavigate).toHaveBeenCalledWith('banque', undefined, 'non_rapprochee')
    })

    // Lu en partie, aucune 2035 ne se calcule et le bandeau le dit déjà : aucun nombre de mouvements nulle part.
    it('« Toutes », le relevé lu en partie : le bandeau, aucun nombre', async () => {
      poserLeDossierNeuf()
      faux.muetApresParTable = { lignes_bancaires: 1 }
      render(
        <ContexteDossier annee="toutes">
          <ClotureTab codeNaf={null} statutTva={null} dossierId="dossier-de-test" assujettiTva periodiciteTva="trimestrielle" ventesParLesFactures={false} modele={TRESORERIE} />
        </ContexteDossier>,
      )
      await waitFor(() => expect(document.body.textContent).toMatch(/Une source de la 2035 n.a pas pu être lue en entier/))
      expect(document.body.textContent).not.toMatch(/\d+ mouvements? du relevé/)
      expect(screen.queryByText(/Aucune 2035 à préparer/)).toBeNull()
    })

    it('« Toutes » : un exercice qui a sa 2035 garde la phrase au-dessus d’elle, celui qui n’en a pas la sienne', async () => {
      poserLeDossierNeuf()
      faux.parTable.lignes_bancaires = [...(faux.parTable.lignes_bancaires ?? []), libre('m3', '2025-05-05')]
      faux.parTable.pieces = [PIECE]
      render(
        <ContexteDossier annee="toutes">
          <ClotureTab codeNaf={null} statutTva={null} dossierId="dossier-de-test" assujettiTva periodiciteTva="trimestrielle" ventesParLesFactures={false} modele={TRESORERIE} />
        </ContexteDossier>,
      )
      await screen.findByText('1 mouvement du relevé de 2025 n’est pas encore classé : il n’est pas dans cette 2035.')
      await screen.findByText(
        '2 mouvements du relevé de 2026 ne sont pas encore classés : aucune 2035 ne les compte tant qu’ils ne sont pas classés.')
    })
  })

  it('sur un relevé lu en partie, aucun nombre', async () => {
    poser({ lignes_bancaires: 1 })
    faux.parTable.lignes_bancaires = [libre('m1', '2025-02-03'), libre('m2', '2025-07-01')]
    monter(2025)
    const phrase = await screen.findByText(/Les mouvements du relevé de 2025 qui ne sont pas encore classés ne sont pas comptés/)
    expect(phrase.textContent).not.toMatch(/\d+ mouvements? du relevé/)
    expect(screen.queryByText(PHRASE)).toBeNull()
  })
})

// jourd-9#2 : la lecture du début d'activité, à l'ouverture, échoue ; l'avis d'avant le clic ne dit pas une période (l'année
// civile) que le PDF, relu au clic, ne porterait peut-être pas : la règle sans dates. Le PDF relit et porte la vraie période.
describe('ClotureTab — l’avis de la 2035-E sur un début d’activité illisible à l’ouverture', () => {
  it('l’avis dit la règle sans dates, puis le PDF porte la période relue au clic', async () => {
    poser()
    faux.saisies2035E = true
    faux.debutActivite = undefined
    try {
      faux.parTable.categories = [CATEGORIE, {
        id: 'cat-recettes', dossier_id: null, code: 'ventes_prestations', libelle: 'Ventes / prestations', ordre: 2,
        compte_comptable: '706000', poste_2035: 'Recettes',
      }]
      faux.parTable.pieces = [PIECE, {
        ...PIECE, id: 'p-recette', type_piece: 'vente', date_piece: '2025-05-02', montant_ttc: 160_000, tiers: 'CPAM',
        categorie_id: 'cat-recettes',
      }]
      faux.parTable.saisies_2035e = [{
        id: 's1', annee: 2025, loyers_deductibles: 0, plus_values: 0, variation_de_stock: 0, taxes_sur_le_chiffre_d_affaires: 0,
        dotations_biens_mis_a_disposition: 0, moins_values: 0, mono_etablissement: true, effectif: 2,
      }]
      faux.annexes = []
      monter(2025, false)
      await screen.findByText(/^Cadre réservé aux mono-établissements : coché/)
      const avis = await screen.findByText(/^Le cadre des mono-établissements, coché, s’imprime sur le PDF/)
      await waitFor(() => expect(avis.textContent).toContain('du début d’activité de l’onglet Cotisations au 31 décembre quand il tombe'))
      expect(avis.textContent).not.toContain('01/01/2025')
      faux.debutActivite = '2025-09-14'
      URL.createObjectURL = () => 'blob:formulaire'
      URL.revokeObjectURL = () => {}
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
      const bouton = await screen.findByRole('button', { name: /Remplir le formulaire officiel/ })
      await act(async () => { bouton.click() })
      vi.restoreAllMocks()
      expect(faux.annexes[0]!.cadre).toEqual({ etat: 'coche', chiffreDeReference: 160_000, du: '2025-09-14', au: '2025-12-31', effectif: 2 })
    } finally {
      faux.saisies2035E = false
      faux.debutActivite = null
    }
  })
})
