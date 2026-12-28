import { act, render, screen, within, fireEvent, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ImmobilisationsTab from './ImmobilisationsTab'
import { MOTIF_D_UNE_CANDIDATE_A_PART_PERSONNELLE } from '../../lib/registreSansPartPersonnelle'
import { PHRASE_DE_L_INSCRIPTION_AU_REGISTRE } from '../../lib/inscriptionAuRegistre'
import { phraseDesSubventionsDEquipement } from '../../lib/subventionsDEquipement'
import { phraseDuLocalEtDuMateriel } from '../../lib/localEtMaterielProfessionnels'
import type { Categorie, EcritureBrouillon, Immobilisation, NatureImmobilisation, Piece } from '../../lib/types'
import { PLAN_DECALE, PLAN_PAR_DEFAUT } from '../../lib/planComptable'
import { NON_VALIDEE } from '../../test/ecritures'
import { AvecExercicesValides } from '../../test/exercicesValides'
import { MOTIF_DU_TIERS_NON_LU, phraseDuTiersNonLu } from '../../lib/tiersDesPiecesEnSante'

// LE REGISTRE DES IMMOBILISATIONS, ET LES DOTATIONS QUI S'EN ÉCRIVENT (ligne 26.6, étape b).
//
// Depuis le 01/10/2026 la dotation d'un bien est celle de la règle fiscale — prorata temporis depuis la mise
// en service, le reliquat après la durée (lib/amortissements.ts) — et elle s'ÉCRIT : chaque exercice de son
// tableau d'amortissement est comparé au brouillon, et « Écrire les N » l'écrit par la fonction de la base,
// qui refait le calcul. Le retrait d'un bien passe par la base aussi, qui emporte ses dotations.
//
// Ce que ce test garde et qu'aucun test de `src/lib` ne peut garder : ce que l'écran APPELLE, avec quoi, sous
// quel verrou, et ce qu'il dit — avant le clic comme après un refus.
const faux = vi.hoisted(() => ({
  pieces: [] as Piece[],
  // Les catégories que l'écran lit (IMMO-Q2) : le poste d'une pièce dit si elle peut être un bien.
  categories: [] as Categorie[],
  immobilisations: [] as Immobilisation[],
  natures: [] as NatureImmobilisation[],
  ecritures: [] as EcritureBrouillon[],
  aNouveaux: [] as { id: string; dossier_id: string; date: string }[],
  // Lecture partielle d'une table : le serveur cesse de rendre des lignes au-delà de ce rang, en annonçant le
  // vrai total (voir lib/lectureComplete.ts).
  muetApres: {} as Record<string, number>,
  // La même chose pour la seule lecture des écritures VALIDÉES (`.eq('statut', 'validee')`) : celle des dotations
  // porte sur la même table, et la couper aussi cacherait ce que le test regarde.
  muetValidees: undefined as number | undefined,
  // L'erreur que rend la base à une insertion — telle que supabase-js la rend : un objet NU, jamais une
  // instance d'`Error` (voir lib/messageErreur.ts).
  refusInsertion: null as Record<string, unknown> | null,
  // L'erreur que rend la base à une modification du registre.
  refusModification: null as Record<string, unknown> | null,
  // LA CONNEXION COUPÉE APRÈS L'ÉCRITURE (relecture adverse du 12/12/2026) : la base écrit, et la réponse se perd — supabase-js rend
  // alors le message du navigateur (« TypeError: Load failed », celui de l'iPhone) sur un objet d'erreur ordinaire.
  coupure: false,
  inserees: [] as { table: string; valeur: Record<string, unknown> }[],
  modifiees: [] as { table: string; valeur: Record<string, unknown> }[],
  rpcs: [] as { nom: string; args: Record<string, unknown> }[],
  // Les refus de la base, par bien.
  refusRpc: {} as Record<string, string>,
  // Retient la RÉPONSE de chaque lecture après le premier appel à la base : de quoi tenir le verrou
  // pendant la relecture qui suit l'écriture.
  retenirLectures: false,
  relacher: null as (() => void) | null,
  retenue: null as Promise<void> | null,
  // Les tables COMPTÉES par une ligne d'en-tête (`select(…, { head: true })`) : la règle du tiers en santé (PATIENT-FEC-Q1) compte
  // ainsi les imports de l'assurance maladie, le drapeau levé seulement ; leur réponse retenue à la demande.
  comptesEnTete: [] as string[],
  comptesRetenus: null as Promise<void> | null,
}))

vi.mock('../../lib/supabase', async () => {
  const { filtrer, predicatEq, predicatIs, predicatNot, predicatOr } = await import('../../test/filtresPostgrest')
  type Predicat = (ligne: Record<string, unknown>) => boolean
  // Ce que font les deux fonctions de la base (supabase/schema/20261001152738_…) : la dotation d'un exercice
  // remplace celle qui y était écrite — une écriture vide la retire —, et le retrait d'un bien emporte ses
  // dotations.
  function executerRpc(nom: string, args: Record<string, unknown>) {
    faux.rpcs.push({ nom, args })
    const id = args.p_immobilisation_id as string
    if (faux.refusRpc[id]) return Promise.resolve({ data: null, error: { message: faux.refusRpc[id] } })
    if (nom === 'ecrire_dotation_amortissement') {
      const annee = args.p_annee as number
      faux.ecritures = faux.ecritures.filter((e) => !(e.immobilisation_id === id && e.date.startsWith(`${annee}-`)))
      faux.ecritures.push(...(args.p_ecritures as { compte: string; sens: 'debit' | 'credit'; montant: number; libelle: string }[])
        .map((e, i): EcritureBrouillon => ({
          id: `rpc-${faux.rpcs.length}-${i}`, dossier_id: 'dossier-de-test', piece_id: null, ligne_bancaire_id: null,
          date: `${annee}-12-31`, compte: e.compte, libelle: e.libelle, montant: e.montant, sens: e.sens,
          statut: 'proposee', immobilisation_id: id, vehicule_id: null, declaration_tva_id: null, cotisation_id: null, encaissement_id: null, facture_id: null, ...NON_VALIDEE, created_at: '2026-10-01T10:00:00Z',
        })))
    } else if (nom === 'retirer_immobilisation') {
      faux.ecritures = faux.ecritures.filter((e) => e.immobilisation_id !== id)
      faux.immobilisations = faux.immobilisations.filter((i) => i.id !== id)
    }
    if (faux.retenirLectures) faux.retenue = new Promise<void>((r) => { faux.relacher = r })
    if (faux.coupure) return Promise.resolve({ data: null, error: { message: 'TypeError: Load failed' } })
    return Promise.resolve({ data: 1, error: null })
  }
  return {
    supabase: {
      rpc: (nom: string, args: Record<string, unknown>) => executerRpc(nom, args),
      from: (table: string) => {
        const c: Record<string, unknown> = {}
        let operation = 'select'
        let valeur: Record<string, unknown> = {}
        let debut = 0
        let fin = Number.MAX_SAFE_INTEGER
        // Les filtres qui décident de ce que l'écran voit sont APPLIQUÉS (voir src/test/filtresPostgrest.ts) —
        // sauf le cadrage par dossier, que le jeu d'essai ne renseigne pas partout. Accepté sans effet, le
        // filtre `.not('immobilisation_id', 'is', null)` retiré laisserait ce test vert.
        const predicats: Predicat[] = []
        let statutDemande: unknown = undefined
        // `.select('id').maybeSingle()` après une mise à jour : la ligne écrite, ou rien quand la version a changé.
        let unSeul = false
        let enTete = false
        Object.assign(c, {
          select: (_colonnes?: string, options?: { head?: boolean }) => {
            if (options?.head) { enTete = true; faux.comptesEnTete.push(table) }
            return c
          },
          insert: (v: Record<string, unknown>) => { operation = 'insert'; valeur = v; faux.inserees.push({ table, valeur: v }); return c },
          update: (v: Record<string, unknown>) => { operation = 'update'; valeur = v; faux.modifiees.push({ table, valeur: v }); return c },
          eq: (colonne: string, v: unknown) => {
            if (colonne === 'statut') statutDemande = v
            if (colonne !== 'dossier_id') predicats.push(predicatEq(colonne, v))
            return c
          },
          or: (expression: string) => { predicats.push(predicatOr(expression)); return c },
          is: (colonne: string, v: null) => { predicats.push(predicatIs(colonne, v)); return c },
          maybeSingle: () => { unSeul = true; return c },
          not: (colonne: string, operateur: string, v: unknown) => { predicats.push(predicatNot(colonne, operateur, v)); return c },
          order: () => c,
          range: (d: number, f: number) => { debut = d; fin = f; return c },
          then: (suite: (r: { data: unknown[] | null; error: unknown; count: number }) => unknown) => {
            if (enTete) return (faux.comptesRetenus ?? Promise.resolve()).then(() => ({ data: null, error: null, count: 0 })).then(suite)
            if (operation === 'insert') {
              if (!faux.refusInsertion) {
                if (table === 'natures_immobilisation') faux.natures.push({ id: `n-${faux.natures.length}`, ordre: 0, ...valeur } as NatureImmobilisation)
                if (table === 'immobilisations') faux.immobilisations.push({ id: 'i-nouveau', date_mise_en_service: null, created_at: '2026-10-01T10:00:00Z', ...valeur } as Immobilisation)
              }
              // Comme après une fonction de la base : la relecture qui suit l'inscription se retient (le verrou de « Enregistrer
              // comme immobilisation »).
              if (faux.retenirLectures && table === 'immobilisations') faux.retenue = new Promise<void>((r) => { faux.relacher = r })
              return Promise.resolve({ data: null, error: faux.refusInsertion ?? (faux.coupure ? { message: 'TypeError: Load failed' } : null), count: 0 }).then(suite)
            }
            if (operation === 'update') {
              if (faux.refusModification) return Promise.resolve({ data: null, error: faux.refusModification, count: 0 }).then(suite)
              const visees = table === 'immobilisations'
                ? faux.immobilisations.filter((i) => predicats.every((p) => p(i as unknown as Record<string, unknown>)))
                : []
              if (table === 'immobilisations') {
                faux.immobilisations = faux.immobilisations.map((i) => (visees.includes(i) ? { ...i, ...valeur } : i))
              }
              const rendues = visees.map((i) => ({ id: i.id }))
              if (faux.coupure) return Promise.resolve({ data: null, error: { message: 'TypeError: Load failed' }, count: 0 }).then(suite)
              return Promise.resolve({ data: unSeul ? (rendues[0] ?? null) as never : null, error: null, count: 0 }).then(suite)
            }
            const source: readonly unknown[] =
              table === 'pieces' ? faux.pieces
                : table === 'immobilisations' ? faux.immobilisations
                  : table === 'natures_immobilisation' ? faux.natures
                    : table === 'ecritures_brouillon' ? faux.ecritures
                      : table === 'a_nouveaux' ? faux.aNouveaux
                        : table === 'categories' ? faux.categories
                          : []
            const toutes = filtrer(source, predicats)
            const plafond = table === 'ecritures_brouillon' && statutDemande === 'validee' && faux.muetValidees !== undefined
              ? faux.muetValidees
              : faux.muetApres[table] ?? Infinity
            const rendu = toutes.slice(debut, Math.min(fin + 1, toutes.length, plafond))
            return (faux.retenue ?? Promise.resolve())
              .then(() => ({ data: rendu, error: null, count: toutes.length }))
              .then(suite)
          },
        })
        return c
      },
    },
  }
})

// LE DRAPEAU DU CUMUL REPRIS (EXP58-Q5, `CUMUL_REPRIS_PREVU`, baissé jusqu'à sa migration) : ses deux états se jouent ici, par
// un accesseur — baissé à chaque `poser`, l'écran d'hier ; levé dans la section qui le dit.
const drapeauCumul = vi.hoisted(() => ({ leve: false }))
vi.mock('../../lib/cumulRepris', async (original) => {
  const module = await original<typeof import('../../lib/cumulRepris')>()
  return { ...module, get CUMUL_REPRIS_PREVU() { return drapeauCumul.leve } }
})

// LE TIERS D'UNE PIÈCE « AUTRE » D'UN DOSSIER DE SANTÉ (PATIENT-FEC-Q1) : un accesseur, BAISSÉ comme le vrai (`poser`).
const drapeauTiers = vi.hoisted(() => ({ leve: false }))
vi.mock('../../lib/tiersDesPiecesEnSanteDrapeau', () => ({ get TIERS_TU_DES_PIECES_AUTRES_EN_SANTE_PREVU() { return drapeauTiers.leve } }))

// LE BIEN D'AVANT LA REPRISE INSCRIT APRÈS LA VALIDATION (BIENREPRIS2-Q1 (B), la préparée n° 142) : un accesseur, BAISSÉ comme le
// vrai (`poser`), levé dans la section qui le dit.
const drapeauApresLaValidation = vi.hoisted(() => ({ leve: false }))
vi.mock('../../lib/bienReprisApresLaValidationDrapeau', () => ({ get BIEN_REPRIS_APRES_LA_VALIDATION_PREVU() { return drapeauApresLaValidation.leve } }))

// Typés sans `as` : le compilateur confronte chaque champ du jeu d'essai à la table.
//
// LE DÉFAUT DU BIEN DÉSIGNE SA PIÈCE ET SA NATURE, comme tout bien que cet écran crée depuis le 01/10/2026 :
// la nature y est exigée, c'est elle qui donne le compte d'amortissement. Un `piece_id` nul ne peut venir que
// d'une pièce supprimée (le seul chemin de création pose le lien), et un défaut infidèle ferait porter à chaque
// ligne la pastille « Justificatif supprimé » — même famille que le `devise: null` de ChecklistTab.
const immobilisation = (o: Partial<Immobilisation> = {}): Immobilisation => ({
  id: 'i-1', dossier_id: 'dossier-de-test', piece_id: 'piece-1', nature_id: 'n-info',
  libelle: 'Ordinateur', valeur: 12000, date_acquisition: '2025-07-01', date_mise_en_service: null, duree_annees: 5,
  created_at: '2025-07-01T09:00:00Z', ...o,
})

const NATURE_INFO: NatureImmobilisation = {
  id: 'n-info', dossier_id: null, libelle: 'Matériel informatique', duree_annees_defaut: 3, ordre: 1, compte_immobilisation: '218300',
}
const NATURE_PROPRE: NatureImmobilisation = {
  id: 'n-propre', dossier_id: 'dossier-de-test', libelle: 'Fauteuil de soins', duree_annees_defaut: 10, ordre: 2, compte_immobilisation: '215400',
}

// La dotation d'un exercice telle que la base l'écrit : le 681100 au débit, le 28 du bien au crédit, au 31
// décembre.
function dotation(annee: number, montant: number, o: Partial<EcritureBrouillon> = {}): EcritureBrouillon[] {
  const base = {
    dossier_id: 'dossier-de-test', piece_id: null, ligne_bancaire_id: null, date: `${annee}-12-31`,
    libelle: `Dotation ${annee} — Ordinateur`, montant, statut: 'proposee' as const, immobilisation_id: 'i-1', vehicule_id: null, declaration_tva_id: null, cotisation_id: null, ...NON_VALIDEE,
    created_at: '2026-01-02T09:00:00Z',
  }
  return [
    { ...base, id: `d-${annee}-1`, compte: '681100', sens: 'debit', encaissement_id: null, facture_id: null, ...o },
    { ...base, id: `d-${annee}-2`, compte: '281830', sens: 'credit', encaissement_id: null, facture_id: null, ...o },
  ]
}

function poser(immos: Immobilisation[], o: { pieces?: Piece[]; ecritures?: EcritureBrouillon[]; ouverture?: string; categories?: Categorie[] } = {}) {
  faux.pieces = o.pieces ?? []
  faux.categories = o.categories ?? []
  faux.immobilisations = immos
  faux.natures = [NATURE_INFO, NATURE_PROPRE]
  faux.ecritures = o.ecritures ?? []
  faux.aNouveaux = o.ouverture ? [{ id: 'an-1', dossier_id: 'dossier-de-test', date: o.ouverture }] : []
  faux.muetApres = {}
  faux.muetValidees = undefined
  faux.refusInsertion = null
  faux.refusModification = null
  faux.coupure = false
  faux.inserees = []
  faux.modifiees = []
  faux.rpcs = []
  faux.refusRpc = {}
  faux.retenirLectures = false
  faux.relacher = null
  faux.retenue = null
  faux.comptesEnTete = []
  faux.comptesRetenus = null
  drapeauCumul.leve = false
  drapeauTiers.leve = false
  drapeauApresLaValidation.leve = false
}

// Les exercices validés que la page du dossier fournit (DossierDetail) : aucun par défaut.
const monter = (assujettiTva = false, valides: readonly number[] = [], codeNaf: string | null = null) => render(
  <AvecExercicesValides annees={valides}><ImmobilisationsTab codeNaf={codeNaf} dossierId="dossier-de-test" assujettiTva={assujettiTva} plan={PLAN_PAR_DEFAUT} mode="tresorerie" /></AvecExercicesValides>,
)

// L'HORLOGE EST FIXÉE au 1er octobre 2026 : l'exercice en cours décide de ce qui s'écrit, et de ce que la
// carte réclame. Seule `Date` est feinte — `vi.useFakeTimers()` gèlerait aussi les minuteurs dont `findBy…`
// dépend (voir CLAUDE.md).
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-10-01T10:00:00')) })
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

const registre = () => within(screen.getByRole('table', { name: 'Registre des immobilisations' }))
const carte = () => within(screen.getByRole('table', { name: 'Dotations à écrire' }).closest('.card') as HTMLElement)
// `\s` : `toLocaleString('fr-FR')` sépare les milliers par une espace fine insécable (U+202F).
const euros = (texte: string) => new RegExp(`^${texte.replace(/ /g, '\\s')}\\s€$`)

// L'ACQUISITION S'ÉCRIT AU MONTANT DE LA FACTURE, les dotations sur la valeur du REGISTRE (ligne 26.6, étape b) :
// quand les deux diffèrent, le compte du bien ne se recoupe plus avec son amortissement. Le registre le dit, bien
// par bien, avec le montant de la facture.
describe('ImmobilisationsTab — la valeur d’un bien qui ne suit plus sa facture', () => {
  const facture: Piece = {
    id: 'piece-1', dossier_id: 'dossier-de-test', uploaded_by: null, source: 'upload',
    storage_path: 'dossier-de-test/ordinateur.pdf', nom_fichier: 'ordinateur.pdf', storage_hash: null,
    date_piece: '2025-07-01', tiers: 'MATÉRIEL INFORMATIQUE', montant_ht: 10000, montant_tva: 2000,
    montant_ttc: 12000, devise: 'EUR', montant_devise: null, taux_change: null,
    conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'achat',
    statut: 'validee', confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null,
    identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, vente_hors_des_factures: false,
    created_at: '2025-07-01T09:00:00Z', updated_at: '2025-07-01T09:00:00Z',
  }

  it('montre le montant de la facture quand la valeur en diffère — le hors taxe d’un dossier assujetti', async () => {
    // Un bien de 12 000 € enregistré au TTC sur un dossier assujetti : sa facture vaut 10 000 € hors taxe.
    poser([immobilisation()], { pieces: [facture] })
    monter(true)
    await screen.findByRole('table', { name: 'Registre des immobilisations' })
    registre().getByText(/^Facture : 10\s000,00\s€$/)
    screen.getByText(/Un bien n’est pas enregistré au\s+montant de\s+sa facture/)
  })

  it('se tait sur un bien enregistré au montant de sa facture', async () => {
    // Le garde symétrique : sans lui, « le registre signale l'écart » serait satisfait par un badge toujours là.
    poser([immobilisation()], { pieces: [facture] })
    monter(false)
    await screen.findByRole('table', { name: 'Registre des immobilisations' })
    expect(registre().queryByText(/^Facture :/)).toBeNull()
    expect(screen.queryByText(/enregistrés? au\s+montant de/)).toBeNull()
  })

  // « Une recherche filtre l'affichage, jamais un total » : la phrase au-dessus du registre compte les biens du
  // registre ENTIER. Un mot tapé qui cache la ligne ne fait pas disparaître l'écart — on le corrigerait sinon
  // moins souvent qu'on le cherche.
  it('garde l’écart dit quand une recherche cache le bien', async () => {
    poser([immobilisation()], { pieces: [facture] })
    monter(true)
    await screen.findByRole('table', { name: 'Registre des immobilisations' })
    fireEvent.change(screen.getByPlaceholderText(/Rechercher un libellé/), { target: { value: 'Fauteuil' } })
    screen.getByText('Aucune immobilisation ne correspond à « Fauteuil ».')
    screen.getByText(/Un bien n’est pas enregistré au\s+montant de\s+sa facture/)
  })

  it('se tait sur un bien dont la facture n’est pas lue : rien à comparer', async () => {
    poser([immobilisation()], { pieces: [] })
    monter(true)
    await screen.findByRole('table', { name: 'Registre des immobilisations' })
    expect(registre().queryByText(/^Facture :/)).toBeNull()
  })

  // Un bien acquis AVANT l'ouverture d'un dossier repris : son acquisition ne s'écrit pas, la balance reprise
  // porte sa valeur. Rien à recouper avec la facture — l'écart signalé ferait corriger une valeur que rien
  // n'écrit. Le même bien, sur un dossier ouvert avant lui, parle (premier test de ce bloc).
  it('se tait sur un bien acquis avant l’ouverture du dossier', async () => {
    poser([immobilisation()], { pieces: [facture], ouverture: '2026-01-01' })
    monter(true)
    await screen.findByRole('table', { name: 'Registre des immobilisations' })
    expect(registre().queryByText(/^Facture :/)).toBeNull()
    expect(screen.queryByText(/enregistrés? au\s+montant de/)).toBeNull()
  })
})

describe('ImmobilisationsTab — la dotation du registre', () => {
  it('compte prorata temporis depuis l’acquisition : 1 200 € en 2025 pour un bien acquis le 1er juillet', async () => {
    poser([immobilisation()])
    monter()
    await screen.findByRole('table', { name: 'Registre des immobilisations' })

    // Toutes années : la colonne montre l'exercice en cours, une annuité pleine.
    registre().getByRole('columnheader', { name: 'Dotation 2026' })
    registre().getByText(euros('2 400,00'))

    // L'exercice d'acquisition : six mois de dotation, plus l'annuité pleine qu'affichait la colonne d'avant.
    fireEvent.click(screen.getByRole('tab', { name: '2025' }))
    registre().getByRole('columnheader', { name: 'Dotation 2025' })
    registre().getByText(euros('1 200,00'))
    registre().getByText('à l’acquisition')
  })

  it('l’exercice choisi montre les biens acquis jusqu’à lui, chacun avec sa dotation de cet exercice', async () => {
    // Le filtre d'avant ne gardait que les biens ACQUIS l'année choisie : un bien de 2024 disparaissait de
    // 2025, alors que sa dotation 2025 part en case CH de cette année-là.
    poser([
      immobilisation({ id: 'a', libelle: 'Bureau', date_acquisition: '2024-01-01', valeur: 3000, duree_annees: 3 }),
      immobilisation({ id: 'b', libelle: 'Échographe', date_acquisition: '2026-04-01' }),
    ])
    monter()
    await screen.findByRole('table', { name: 'Registre des immobilisations' })

    fireEvent.click(screen.getByRole('tab', { name: '2025' }))
    within(registre().getByText('Bureau').closest('tr')!).getByText(euros('1 000,00'))
    expect(registre().queryByText('Échographe')).toBeNull()

    fireEvent.click(screen.getByRole('tab', { name: '2026' }))
    within(registre().getByText('Bureau').closest('tr')!).getByText(euros('1 000,00'))
    // Neuf mois de 2026 : du 1er avril au 31 décembre.
    within(registre().getByText('Échographe').closest('tr')!).getByText(euros('1 800,00'))
  })

  it('part de la mise en service quand elle est saisie', async () => {
    poser([immobilisation({ date_acquisition: '2025-03-10', date_mise_en_service: '2025-07-01' })])
    monter()
    await screen.findByRole('table', { name: 'Registre des immobilisations' })

    fireEvent.click(screen.getByRole('tab', { name: '2025' }))
    registre().getByText(euros('1 200,00'))
    registre().getByText('01/07/2025')
  })
})

describe('ImmobilisationsTab — le tableau d’amortissement', () => {
  it('déplie chaque exercice, du premier au reliquat, avec l’état de son écriture', async () => {
    poser([immobilisation()], { ecritures: dotation(2025, 1200) })
    monter()
    fireEvent.click(await screen.findByRole('button', { name: 'Tableau' }))

    const tableau = screen.getByRole('table', { name: 'Tableau d’amortissement de Ordinateur' })
    const lignes = within(tableau).getAllByRole('row').slice(1)
    expect(lignes.map((l) => l.querySelector('td')!.textContent)).toEqual(['2025', '2026', '2027', '2028', '2029', '2030'])
    // Écrite, à écrire (l'exercice en cours), à venir : chaque exercice dit où en est son écriture.
    within(lignes[0]).getByText('Écrite')
    within(lignes[1]).getByText('À écrire')
    within(lignes[2]).getByText('À venir')
    // Le reliquat : les six mois que la première annuité n'a pas comptés, en 2030.
    within(lignes[5]).getByText(euros('1 200,00'))
    within(lignes[5]).getByText(euros('0,00'))
  })

  it('un exercice repris dans les à-nouveaux le dit, et ne se demande pas', async () => {
    poser([immobilisation()], { ouverture: '2026-01-01' })
    monter()
    fireEvent.click(await screen.findByRole('button', { name: 'Tableau' }))

    const tableau = screen.getByRole('table', { name: 'Tableau d’amortissement de Ordinateur' })
    within(within(tableau).getAllByRole('row')[1]).getByText('Dans les à-nouveaux')
    // La carte ne demande que l'exercice que l'application tient.
    expect(carte().getAllByRole('row').slice(1).map((l) => l.querySelectorAll('td')[1].textContent)).toEqual(['2026 (en cours)'])
  })
})

describe('ImmobilisationsTab — les dotations à écrire', () => {
  it('écrit chaque dotation par la base, avec l’écriture que la base vérifiera', async () => {
    poser([immobilisation()])
    monter()

    await screen.findByText('Dotations aux amortissements à écrire (2)')
    fireEvent.click(screen.getByRole('button', { name: 'Écrire les 2' }))

    await waitFor(() => expect(screen.queryByText(/Dotations aux amortissements à écrire/)).toBeNull())
    expect(faux.rpcs.map((r) => [r.nom, r.args.p_immobilisation_id, r.args.p_annee])).toEqual([
      ['ecrire_dotation_amortissement', 'i-1', 2025],
      ['ecrire_dotation_amortissement', 'i-1', 2026],
    ])
    expect(faux.rpcs[0].args.p_ecritures).toEqual([
      { compte: '681100', sens: 'debit', montant: 1200, libelle: 'Dotation 2025 — Ordinateur' },
      { compte: '281830', sens: 'credit', montant: 1200, libelle: 'Dotation 2025 — Ordinateur' },
    ])
  })

  it('trois clics rapprochés n’écrivent qu’une fois, et le verrou tient pendant la relecture', async () => {
    poser([immobilisation()])
    monter()
    const bouton = await screen.findByRole('button', { name: 'Écrire les 2' })

    faux.retenirLectures = true
    await act(async () => { bouton.click(); bouton.click(); bouton.click() })
    await waitFor(() => expect(faux.relacher).not.toBeNull())
    // Un lot, pas trois : deux exercices, deux appels.
    expect(faux.rpcs).toHaveLength(2)
    // La relecture n'est pas revenue : le bouton reste grisé, et un clic de plus ne relance rien.
    expect(screen.getByRole('button', { name: 'Écriture…' }).hasAttribute('disabled')).toBe(true)
    await act(async () => { screen.getByRole('button', { name: 'Écriture…' }).click() })
    expect(faux.rpcs).toHaveLength(2)

    faux.retenirLectures = false
    await act(async () => { faux.relacher?.(); faux.retenue = null })
    await waitFor(() => expect(screen.queryByText(/Dotations aux amortissements à écrire/)).toBeNull())
  })

  it('une lecture partielle des dotations suspend l’écriture, et le dit', async () => {
    // La dotation 2025 est écrite ; lue à moitié, elle paraîtrait « à réécrire », et le lot la réécrirait.
    poser([immobilisation()], { ecritures: dotation(2025, 1200) })
    faux.muetApres = { ecritures_brouillon: 1 }
    monter()

    await screen.findByText(/n'ont pas pu être lues en entier/)
    expect(screen.getByRole('button', { name: /^Écrire/ }).hasAttribute('disabled')).toBe(true)
    screen.getByText(/Écriture suspendue/)
    await act(async () => { screen.getByRole('button', { name: /^Écrire/ }).click() })
    expect(faux.rpcs).toHaveLength(0)
  })

  it('un bien sans nature : sa dotation se dit, sans s’écrire', async () => {
    poser([immobilisation({ nature_id: null })])
    monter()

    await screen.findByText('Dotations aux amortissements à écrire (2)')
    registre().getByText('Nature à choisir')
    expect(carte().getAllByText(/Choisissez la nature de ce bien/)).toHaveLength(2)
    expect(screen.queryByRole('button', { name: /^Écrire/ })).toBeNull()
  })

  it('une dotation qui ne suit plus le registre est à réécrire, et se remplace', async () => {
    poser([immobilisation()], { ecritures: dotation(2025, 2400) })
    monter()

    await screen.findByText('Dotations aux amortissements à écrire (2)')
    carte().getByText('À réécrire')
    fireEvent.click(screen.getByRole('button', { name: 'Écrire les 2' }))

    await waitFor(() => expect(screen.queryByText(/Dotations aux amortissements à écrire/)).toBeNull())
    expect(faux.ecritures.filter((e) => e.date === '2025-12-31').map((e) => e.montant)).toEqual([1200, 1200])
  })

  it('une dotation validée qui diverge se dit, et ne s’écrit plus', async () => {
    poser([immobilisation()], { ecritures: dotation(2025, 2400, { statut: 'validee' }) })
    monter()

    await screen.findByText('Dotations aux amortissements à écrire (2)')
    carte().getByText('Validée, ne suit plus le registre')
    fireEvent.click(screen.getByRole('button', { name: 'Écrire cette dotation' }))

    await waitFor(() => expect(faux.rpcs).toHaveLength(1))
    expect(faux.rpcs[0].args.p_annee).toBe(2026)
  })

  it('un refus de la base se dit, sans arrêter le lot', async () => {
    poser([
      immobilisation({ id: 'a', libelle: 'Véhicule' }),
      immobilisation({ id: 'b', libelle: 'Bureau', date_acquisition: '2026-01-01' }),
    ])
    faux.refusRpc = { a: 'Accès refusé à ce bien.' }
    monter()

    fireEvent.click(await screen.findByRole('button', { name: 'Écrire les 3' }))
    await screen.findByText(/Dotations écrites : 1 sur 3\. Refusées par la base : Véhicule \(2025\) : Accès refusé à ce bien\. ; Véhicule \(2026\)/)
    expect(faux.rpcs).toHaveLength(3)
  })

  it('une recherche ne fait pas disparaître une dotation à écrire', async () => {
    // « Une recherche filtre l'affichage, jamais un total » — prise par son côté le plus coûteux : une
    // dotation à écrire ne disparaît pas d'un mot tapé.
    poser([
      immobilisation({ id: 'a', libelle: 'Véhicule' }),
      immobilisation({ id: 'b', libelle: 'Bureau' }),
    ])
    monter()
    await screen.findByText('Dotations aux amortissements à écrire (4)')

    fireEvent.change(screen.getByPlaceholderText(/Rechercher un libellé/), { target: { value: 'Bureau' } })
    expect(registre().queryByText('Véhicule')).toBeNull()
    expect(carte().getAllByText('Véhicule')).toHaveLength(2)
    screen.getByText('Dotations aux amortissements à écrire (4)')
  })

  it('se tait quand tout est écrit', async () => {
    // Garde SYMÉTRIQUE : sans lui, « la carte demande les dotations » serait satisfait par une carte toujours
    // là.
    poser([immobilisation()], { ecritures: [...dotation(2025, 1200), ...dotation(2026, 2400)] })
    monter()

    await screen.findByRole('table', { name: 'Registre des immobilisations' })
    expect(screen.queryByText(/Dotations aux amortissements à écrire/)).toBeNull()
  })

  it('ne réclame pas la dotation de l’exercice en cours, qu’elle propose pourtant', async () => {
    poser([immobilisation({ date_acquisition: '2026-02-01' })])
    monter()

    await screen.findByText('Dotations aux amortissements à écrire (1)')
    expect(screen.queryByText(/la Checklist la réclame/)).toBeNull()
    screen.getByRole('button', { name: 'Écrire cette dotation' })
  })

  it('réclame celle d’un exercice fini', async () => {
    poser([immobilisation()])
    monter()

    await screen.findByText('1 dotation manque à un exercice fini ou ne suit plus le registre : la Checklist la réclame.')
  })
})

// LA TROISIÈME CLÉ EN `ON DELETE SET NULL` DE `pieces`. Supprimer une pièce immobilisée détache son
// immobilisation sans un mot, et le registre affichait la dotation comme si de rien n'était — alors que
// `calculerDeclaration2035` la totalise en case CH d'une 2035 signée.
describe('ImmobilisationsTab — une immobilisation dont le justificatif a été supprimé', () => {
  it('le dit sur la ligne', async () => {
    poser([immobilisation({ piece_id: null })])
    monter()

    await screen.findByText('Justificatif supprimé')
  })

  // GARDE SYMÉTRIQUE, et appuyée sur le DÉFAUT de la fabrique : sans cela, remettre ce défaut à `null`
  // laissait les autres tests verts, aucun n'assertant rien sur la pastille.
  it('se tait sur une immobilisation qui désigne bien sa pièce', async () => {
    poser([immobilisation()])
    monter()

    await screen.findByRole('table', { name: 'Registre des immobilisations' })
    expect(screen.queryAllByText('Justificatif supprimé')).toHaveLength(0)
  })

  // immobilisations#1 (relecture du 26/12/2026) : un bien sans pièce est repris ou a perdu son justificatif selon l'ouverture, et
  // seulement elle. Lue en partie, aucune des deux pastilles ne se pose, et « Retirer » ne dit pas ce qu'il ne sait pas.
  it('sur une ouverture lue en partie, ne dit ni « Justificatif supprimé » ni « Bien repris », et la confirmation tait la nature du bien', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    poser([immobilisation({ piece_id: null, date_acquisition: '2024-03-01' })], { ouverture: '2025-01-01' })
    faux.muetApres = { a_nouveaux: 0 }
    monter()
    await screen.findByRole('table', { name: 'Registre des immobilisations' })
    expect(screen.queryAllByText('Justificatif supprimé')).toHaveLength(0)
    expect(screen.queryAllByText('Bien repris, sans pièce')).toHaveLength(0)

    fireEvent.click(within(registre().getByText('Ordinateur').closest('tr')!).getByRole('button', { name: 'Retirer' }))
    const message = String(confirm.mock.calls[0][0])
    expect(message).toMatch(/sa nature n’a pas pu être lue/)
    expect(message).not.toMatch(/justificatif a déjà été supprimé|redevient une charge courante|balance reprise garde/)
  })
})

// LE RETRAIT PASSE PAR LA BASE, ET LA CONFIRMATION NOMME CE QUI PART. « La pièce redevient une charge courante
// ordinaire » suppose qu'il RESTE une pièce ; sur une immobilisation dont le justificatif a été supprimé, la
// phrase rassure à l'envers — rien ne redevient une charge. Et depuis que la dotation s'écrit, les dotations
// du bien partent avec lui : la confirmation le dit.
describe('ImmobilisationsTab — retirer un bien', () => {
  function cliquerRetirer(libelle: string) {
    const ligne = registre().getByText(libelle).closest('tr')!
    fireEvent.click(within(ligne).getByRole('button', { name: 'Retirer' }))
  }

  it('annonce le retour en charge courante quand le justificatif est là', async () => {
    // Garde SYMÉTRIQUE : sans lui, « la confirmation dit le cas détaché » serait satisfait par un écran qui
    // annoncerait TOUJOURS la disparition de la dépense.
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    poser([immobilisation()])
    monter()
    await screen.findByRole('table', { name: 'Registre des immobilisations' })

    cliquerRetirer('Ordinateur')
    expect(confirm.mock.calls[0][0]).toMatch(/redevient une charge courante ordinaire/)
    expect(faux.rpcs).toHaveLength(0)
  })

  it('dit que la dépense ne sera plus comptée nulle part quand le justificatif a été supprimé', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    poser([immobilisation({ piece_id: null })])
    monter()
    await screen.findByRole('table', { name: 'Registre des immobilisations' })

    cliquerRetirer('Ordinateur')
    const message = String(confirm.mock.calls[0][0])
    expect(message).toMatch(/justificatif a déjà été supprimé/)
    expect(message).toMatch(/plus comptée nulle part/)
    // Et surtout : la phrase FAUSSE ne doit plus être là — un message qui dirait les deux rassurerait encore.
    expect(message).not.toMatch(/redevient une charge courante ordinaire/)
  })

  it('retire le bien par la base, ses dotations écrites avec lui, et le dit avant', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    poser([immobilisation()], { ecritures: dotation(2025, 1200) })
    monter()
    await screen.findByRole('table', { name: 'Registre des immobilisations' })

    cliquerRetirer('Ordinateur')
    expect(String(confirm.mock.calls[0][0])).toMatch(/Ses dotations écrites au brouillon \(2025\) partent avec lui\./)
    await screen.findByText("Aucune immobilisation enregistrée pour l'instant.")
    expect(faux.rpcs).toEqual([{ nom: 'retirer_immobilisation', args: { p_immobilisation_id: 'i-1' } }])
    expect(faux.ecritures).toHaveLength(0)
  })

  it('ne cite pas d’exercices sur une lecture partielle des dotations', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    poser([immobilisation()], { ecritures: [...dotation(2025, 1200), ...dotation(2026, 2400)] })
    faux.muetApres = { ecritures_brouillon: 2 }
    monter()
    await screen.findByText(/n'ont pas pu être lues en entier/)

    cliquerRetirer('Ordinateur')
    const message = String(confirm.mock.calls[0][0])
    expect(message).toMatch(/leur liste n’a pas pu être lue en entier/)
    expect(message).not.toMatch(/\(2025\)/)
  })

  // Trois clics rapprochés ne retirent qu'une fois : le deuxième retrait ne trouverait plus le bien, et
  // dirait un échec sur un retrait réussi. Le verrou est le même que celui de l'écriture des dotations.
  it('trois clics rapprochés ne retirent qu’une fois', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    poser([immobilisation()])
    monter()
    await screen.findByRole('table', { name: 'Registre des immobilisations' })

    const bouton = within(registre().getByText('Ordinateur').closest('tr')!).getByRole('button', { name: 'Retirer' })
    await act(async () => { bouton.click(); bouton.click(); bouton.click() })
    await screen.findByText("Aucune immobilisation enregistrée pour l'instant.")
    expect(faux.rpcs).toEqual([{ nom: 'retirer_immobilisation', args: { p_immobilisation_id: 'i-1' } }])
  })

  it('dit le refus de la base', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    poser([immobilisation()])
    faux.refusRpc = { 'i-1': 'Accès refusé à ce bien.' }
    monter()
    await screen.findByRole('table', { name: 'Registre des immobilisations' })

    cliquerRetirer('Ordinateur')
    await screen.findByText('Le bien n’a pas pu être retiré : Accès refusé à ce bien.')
    registre().getByText('Ordinateur')
  })
})

describe('ImmobilisationsTab — modifier un bien', () => {
  async function ouvrir() {
    await screen.findByRole('table', { name: 'Registre des immobilisations' })
    fireEvent.click(registre().getByRole('button', { name: 'Modifier' }))
    return within(screen.getByRole('form', { name: 'Modifier Ordinateur' }))
  }

  it('refuse une mise en service antérieure à l’acquisition, sans rien écrire', async () => {
    poser([immobilisation()])
    monter()
    const formulaire = await ouvrir()

    fireEvent.change(formulaire.getByLabelText('Mise en service'), { target: { value: '2025-06-01' } })
    fireEvent.click(formulaire.getByRole('button', { name: 'Enregistrer' }))
    await screen.findByText('La mise en service ne précède pas l’acquisition : le bien serait amorti avant d’exister.')
    expect(faux.modifiees).toHaveLength(0)
  })

  // Relecture adverse du 12/12/2026 : la fiche ne disait son refus qu'après le clic, dans le message d'erreur de l'onglet, au-dessus
  // de la carte des dotations — loin de la ligne du registre où l'on venait de cliquer, souvent hors de la vue. Il se dit dans la
  // fiche, avant le clic, sur la saisie telle qu'elle partirait, et « Enregistrer » ne s'offre pas.
  it('dit son refus dans la fiche, avant le clic, et n’offre pas l’envoi', async () => {
    poser([immobilisation()])
    monter()
    const formulaire = await ouvrir()
    const enregistrer = formulaire.getByRole('button', { name: 'Enregistrer' }) as HTMLButtonElement
    expect(enregistrer.disabled).toBe(false)
    fireEvent.change(formulaire.getByLabelText('Durée (années)'), { target: { value: '0' } })
    formulaire.getByText('La durée d’amortissement est un nombre entier d’années, au moins un.')
    expect(enregistrer.disabled).toBe(true)
    fireEvent.change(formulaire.getByLabelText('Durée (années)'), { target: { value: '4' } })
    expect(formulaire.queryByText('La durée d’amortissement est un nombre entier d’années, au moins un.')).toBeNull()
    expect(enregistrer.disabled).toBe(false)
  })

  it('enregistre le bien, et sa dotation déjà écrite devient à réécrire', async () => {
    poser([immobilisation()], { ecritures: [...dotation(2025, 1200), ...dotation(2026, 2400)] })
    monter()
    const formulaire = await ouvrir()

    fireEvent.change(formulaire.getByLabelText('Mise en service'), { target: { value: '2025-10-01' } })
    fireEvent.click(formulaire.getByRole('button', { name: 'Enregistrer' }))

    await screen.findByText('Dotations aux amortissements à écrire (1)')
    expect(faux.modifiees).toEqual([{
      table: 'immobilisations',
      valeur: {
        libelle: 'Ordinateur', nature_id: 'n-info', valeur: 12000, date_acquisition: '2025-07-01',
        date_mise_en_service: '2025-10-01', duree_annees: 5,
      },
    }])
    // Trois mois de 2025 au lieu de six : la dotation écrite ne suit plus, et rien ne l'a réécrite.
    carte().getByText('À réécrire')
    carte().getByText(euros('600,00'))
    expect(faux.rpcs).toHaveLength(0)
  })

  // UNE MISE EN SERVICE EFFACÉE S'ÉCRIT ABSENTE, pas en texte vide : la base refuserait '' pour une date, et
  // l'amortissement doit repartir de l'acquisition.
  it('écrit une mise en service effacée comme absente', async () => {
    poser([immobilisation({ date_mise_en_service: '2025-10-01' })])
    monter()
    const formulaire = await ouvrir()

    fireEvent.change(formulaire.getByLabelText('Mise en service'), { target: { value: '' } })
    fireEvent.click(formulaire.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(faux.modifiees).toHaveLength(1))
    expect(faux.modifiees[0].valeur.date_mise_en_service).toBeNull()
  })

  // RELECTURE ADVERSE DU 28/11/2026 : la mise à jour retient le bien tel que lu. Ouverte dans un second onglet, la fiche
  // écrasait, champ par champ, un bien modifié depuis — et la fermait sur un « enregistré » muet.
  it('un bien changé depuis sa lecture n’est pas écrasé, et le dit', async () => {
    poser([immobilisation()])
    monter()
    const formulaire = await ouvrir()
    // Une autre session le renomme entre la lecture et le clic.
    faux.immobilisations = faux.immobilisations.map((i) => ({ ...i, libelle: 'Ordinateur portable' }))
    fireEvent.change(formulaire.getByLabelText('Durée (années)'), { target: { value: '4' } })
    fireEvent.click(formulaire.getByRole('button', { name: 'Enregistrer' }))
    await screen.findByText('Le bien n’a pas été modifié : il a changé depuis sa lecture, ou la base ne l’a pas laissé écrire. La liste est relue : vérifiez-le, puis recommencez.')
    expect(faux.immobilisations[0].libelle).toBe('Ordinateur portable')
    expect(faux.immobilisations[0].duree_annees).toBe(5)
  })

  // Le refus de la base se DIT, et le formulaire reste ouvert sur la saisie : le bien n'a pas changé, et
  // fermer le formulaire sans un mot ferait croire le contraire.
  it('dit le refus de la base, et garde la saisie', async () => {
    poser([immobilisation()])
    faux.refusModification = { message: 'la valeur doit être au centime' }
    monter()
    const formulaire = await ouvrir()

    fireEvent.change(formulaire.getByLabelText('Durée (années)'), { target: { value: '4' } })
    fireEvent.click(formulaire.getByRole('button', { name: 'Enregistrer' }))
    await screen.findByText('Le bien n’a pas pu être modifié : la valeur doit être au centime')
    expect(screen.getByRole('form', { name: 'Modifier Ordinateur' })).toBeDefined()
  })
})

describe('ImmobilisationsTab — natures et comptes', () => {
  it('montre le compte de chaque nature et celui qui s’en déduit', async () => {
    poser([])
    monter()

    const natures = within(await screen.findByRole('table', { name: 'Natures' }))
    const info = within(natures.getByText('Matériel informatique').closest('tr')!)
    info.getByText('218300 → 281830')
    info.getByText('Commune à tous les cabinets')
    const propre = within(natures.getByText('Fauteuil de soins').closest('tr')!)
    propre.getByText('215400 → 281540')
    propre.getByText('Propre au dossier')
  })

  // Le sixième chiffre d'un compte se garde dans son compte d'amortissement (« même ventilation », PCG art. 1121-1) : il
  // était tronqué, et le tableau montrait 281831 pour 218311 comme pour 218310.
  it('montre le compte d’amortissement d’une nature au sixième chiffre significatif', async () => {
    poser([])
    faux.natures = [...faux.natures, { ...NATURE_PROPRE, id: 'n-six', libelle: 'Ordinateurs portables', compte_immobilisation: '218311' }]
    monter()

    const natures = within(await screen.findByRole('table', { name: 'Natures' }))
    within(natures.getByText('Ordinateurs portables').closest('tr')!).getByText('218311 → 2818311')
  })

  it('refuse un compte qui n’est pas d’immobilisation, puis ajoute la nature au dossier', async () => {
    poser([])
    monter()
    fireEvent.click(await screen.findByRole('button', { name: '+ Nature' }))
    const formulaire = within(screen.getByRole('form', { name: 'Ajouter une nature' }))

    fireEvent.change(formulaire.getByLabelText('Nom'), { target: { value: 'Matériel médical' } })
    fireEvent.change(formulaire.getByLabelText('Durée usuelle (années)'), { target: { value: '7' } })
    fireEvent.change(formulaire.getByLabelText('Compte d’immobilisation'), { target: { value: '606000' } })
    fireEvent.click(formulaire.getByRole('button', { name: 'Ajouter' }))
    await screen.findByText(/Le compte d’une nature est un compte d’immobilisation de six chiffres/)
    expect(faux.inserees).toHaveLength(0)

    fireEvent.change(formulaire.getByLabelText('Compte d’immobilisation'), { target: { value: '215400' } })
    fireEvent.click(formulaire.getByRole('button', { name: 'Ajouter' }))
    await waitFor(() => expect(faux.inserees).toHaveLength(1))
    expect(faux.inserees[0]).toEqual({
      table: 'natures_immobilisation',
      valeur: { dossier_id: 'dossier-de-test', libelle: 'Matériel médical', duree_annees_defaut: 7, compte_immobilisation: '215400' },
    })
    await waitFor(() => expect(screen.queryByRole('form', { name: 'Ajouter une nature' })).toBeNull())
  })

  // Trois envois rapprochés — trois clics, ou « Entrée » trois fois dans un champ — n'ajoutent qu'une nature :
  // le bouton n'est pas grisé pendant l'envoi, c'est le verrou qui tient.
  it('trois envois rapprochés n’ajoutent qu’une nature', async () => {
    poser([])
    monter()
    fireEvent.click(await screen.findByRole('button', { name: '+ Nature' }))
    const formulaire = within(screen.getByRole('form', { name: 'Ajouter une nature' }))
    fireEvent.change(formulaire.getByLabelText('Nom'), { target: { value: 'Matériel médical' } })
    fireEvent.change(formulaire.getByLabelText('Compte d’immobilisation'), { target: { value: '215400' } })

    const bouton = formulaire.getByRole('button', { name: 'Ajouter' })
    await act(async () => { bouton.click(); bouton.click(); bouton.click() })
    await waitFor(() => expect(screen.queryByRole('form', { name: 'Ajouter une nature' })).toBeNull())
    expect(faux.inserees).toHaveLength(1)
  })
})

// LES CANDIDATES À L'IMMOBILISATION. Un message qui ne pouvait pas s'afficher : la pièce déjà immobilisée se
// heurte à la contrainte unique sur `piece_id`, et la phrase prévue vivait derrière `err instanceof Error` —
// or l'erreur arrive en objet Postgrest NU.
describe('ImmobilisationsTab — enregistrer une candidate', () => {
  const candidate: Piece = {
    id: 'piece-2', dossier_id: 'dossier-de-test', uploaded_by: null, source: 'upload',
    storage_path: 'dossier-de-test/facture.pdf', nom_fichier: 'facture.pdf', storage_hash: null,
    date_piece: '2025-04-02', tiers: 'MATÉRIEL MÉDICAL', montant_ht: 1500, montant_tva: 300,
    montant_ttc: 1800, devise: 'EUR', montant_devise: null, taux_change: null,
    conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'achat',
    statut: 'validee', confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null,
    identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, vente_hors_des_factures: false,
    created_at: '2025-04-02T09:00:00Z', updated_at: '2025-04-02T09:00:00Z',
  }

  async function choisirNature() {
    fireEvent.change(await screen.findByLabelText('Nature de MATÉRIEL MÉDICAL'), { target: { value: 'n-propre' } })
  }

  // Relecture adverse du 28/11/2026 : `parseInt` lisait « 2.5 » 2, et le bien s'inscrivait sur une durée que personne n'avait
  // saisie. La règle de `refusBien` : un nombre entier d'années.
  it.each(['2.5', '0', ''])('refuse une durée « %s », sans rien inscrire', async (duree) => {
    poser([], { pieces: [candidate] })
    monter()
    await choisirNature()
    fireEvent.change(screen.getByLabelText('Durée de MATÉRIEL MÉDICAL'), { target: { value: duree } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer comme immobilisation' }))
    await screen.findByText('La durée d’amortissement est un nombre entier d’années, au moins un.')
    expect(faux.inserees).toHaveLength(0)
  })

  // NOT-032 et NOT-033 (lib/inscriptionAuRegistre.ts) : la phrase, sous la présentation des candidates.
  it('dit quels biens s’inscrivent au registre et ce que l’inscription emporte', async () => {
    poser([], { pieces: [candidate] })
    monter()
    const phrase = await screen.findByText(PHRASE_DE_L_INSCRIPTION_AU_REGISTRE)
    expect(phrase.previousElementSibling!.textContent).toContain('Achats validés de')
  })

  // NOT-076, BNC-034 et BNC-035 (lib/subventionsDEquipement.ts) : la subvention d'équipement, juste sous l'inscription, en trésorerie.
  it('dit la subvention d’équipement et l’aide à l’informatisation, sous l’inscription', async () => {
    poser([], { pieces: [candidate] })
    monter()
    // Le montant porte des espaces insécables (`formatMoney`), que le normaliseur de Testing Library ramène à des espaces : la
    // phrase se cherche au texte exact du paragraphe.
    const attendue = phraseDesSubventionsDEquipement('tresorerie')!
    const phrase = await screen.findByText((_, element) => element?.tagName === 'P' && element.textContent === attendue)
    expect(phrase.previousElementSibling!.textContent).toBe(PHRASE_DE_L_INSCRIPTION_AU_REGISTRE)
  })

  it('tait la subvention d’équipement en engagement', async () => {
    poser([], { pieces: [candidate] })
    render(<AvecExercicesValides annees={[]}><ImmobilisationsTab codeNaf={null} dossierId="dossier-de-test" assujettiTva={false} plan={PLAN_PAR_DEFAUT} mode="engagement" /></AvecExercicesValides>)
    await screen.findByText(PHRASE_DE_L_INSCRIPTION_AU_REGISTRE)
    expect(screen.queryByText(/Une subvention d’équipement/)).toBeNull()
  })

  // FRA-029 et FRA-033 (lib/localEtMaterielProfessionnels.ts) : le local, le matériel loué et l'entretien, sous la subvention.
  it('dit le local du propriétaire, le matériel loué et l’entretien, sous la subvention d’équipement', async () => {
    poser([], { pieces: [candidate] })
    monter()
    const phrase = await screen.findByText(phraseDuLocalEtDuMateriel('tresorerie')!)
    expect(phrase.tagName).toBe('P')
    expect(phrase.previousElementSibling!.textContent).toBe(phraseDesSubventionsDEquipement('tresorerie'))
  })

  it('tait le local et le matériel en engagement', async () => {
    poser([], { pieces: [candidate] })
    render(<AvecExercicesValides annees={[]}><ImmobilisationsTab codeNaf={null} dossierId="dossier-de-test" assujettiTva={false} plan={PLAN_PAR_DEFAUT} mode="engagement" /></AvecExercicesValides>)
    await screen.findByText(PHRASE_DE_L_INSCRIPTION_AU_REGISTRE)
    expect(screen.queryByText(/Un local professionnel dont le praticien est propriétaire/)).toBeNull()
  })

  // Relecture du 12/12/2026 : le refus ne se disait qu'après le clic. Il se dit sur la ligne, avant, et le bouton ne part pas.
  it('demande la nature avant d’enregistrer, sur la ligne et avant le clic : c’est elle qui donne le compte d’amortissement', async () => {
    poser([], { pieces: [candidate] })
    monter()

    const bouton = await screen.findByRole('button', { name: 'Enregistrer comme immobilisation' })
    const ligne = bouton.closest('tr')!
    expect(within(ligne).getByText('Choisissez la nature du bien : c’est elle qui donne son compte d’amortissement.')).toBeTruthy()
    expect(bouton.hasAttribute('disabled')).toBe(true)
    fireEvent.click(bouton)
    expect(faux.inserees).toHaveLength(0)

    await choisirNature()
    expect(within(ligne).queryByText('Choisissez la nature du bien : c’est elle qui donne son compte d’amortissement.')).toBeNull()
    expect(bouton.hasAttribute('disabled')).toBe(false)
  })

  // Relecture du 12/12/2026 : sans verrou, le second clic d'un double clic partait aussi ; la base le refusait (23505) et
  // l'écran disait « déjà enregistrée » d'une inscription qui venait de réussir. Et la relecture n'était pas attendue : le
  // bouton revenait avant elle, et un clic de plus repartait.
  it('deux clics rapprochés n’inscrivent qu’une fois, sans rien dire de faux, et le verrou tient pendant la relecture', async () => {
    poser([], { pieces: [candidate] })
    monter()
    await choisirNature()
    const bouton = screen.getByRole('button', { name: 'Enregistrer comme immobilisation' })

    faux.retenirLectures = true
    await act(async () => { bouton.click(); bouton.click() })
    await waitFor(() => expect(faux.relacher).not.toBeNull())
    expect(faux.inserees).toHaveLength(1)
    expect(screen.queryByText('Cette pièce a déjà été enregistrée comme immobilisation.')).toBeNull()
    // La relecture n'est pas revenue : le bouton reste grisé, et un clic de plus ne repart pas.
    const grise = screen.getByRole('button', { name: 'Enregistrement…' })
    expect(grise.hasAttribute('disabled')).toBe(true)
    await act(async () => { grise.click() })
    expect(faux.inserees).toHaveLength(1)

    faux.retenirLectures = false
    await act(async () => { faux.relacher?.(); faux.retenue = null })
    await waitFor(() => expect(screen.queryByRole('button', { name: /Enregistre/ })).toBeNull())
    expect(screen.queryByText('Cette pièce a déjà été enregistrée comme immobilisation.')).toBeNull()
  })

  it('le dit en clair, à la place du message de Postgres', async () => {
    poser([], { pieces: [candidate] })
    faux.refusInsertion = {
      code: '23505',
      message: 'duplicate key value violates unique constraint "immobilisations_piece_id_unique"',
      details: 'Key (piece_id)=(piece-2) already exists.',
      hint: null,
    }
    monter()
    await choisirNature()

    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer comme immobilisation' }))
    await screen.findByText('Cette pièce a déjà été enregistrée comme immobilisation.')
    expect(screen.queryByText(/duplicate key value/)).toBeNull()
  })

  // PARTNDR-Q1 (la préparée n° 40) : une part posée sur la pièce entre la lecture de l'écran et le clic — l'écran ne la voit pas,
  // la base refuse l'inscription (23514) sous les mots que l'écran dit d'une candidate à part ; ils s'affichent tels quels.
  it('dit tel quel le refus de la base quand une part a été posée depuis la lecture', async () => {
    poser([], { pieces: [candidate] })
    faux.refusInsertion = { code: '23514', message: MOTIF_D_UNE_CANDIDATE_A_PART_PERSONNELLE, details: null, hint: null }
    monter()
    await choisirNature()

    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer comme immobilisation' }))
    await screen.findByText(MOTIF_D_UNE_CANDIDATE_A_PART_PERSONNELLE)
    expect(faux.inserees).toHaveLength(1)
  })

  // LA VALEUR QUI S'AMORTIT (voir lib/montantRetenu.ts) : hors taxes pour un assujetti, qui récupère la TVA,
  // TVA comprise pour un dossier exonéré, pour qui elle fait partie du prix.
  it.each([
    [false, 1800],
    [true, 1500],
  ])('assujetti : %s — la pièce est enregistrée pour %s €', async (assujetti, valeur) => {
    poser([], { pieces: [candidate] })
    monter(assujetti)
    // Ce que l'écran affiche est ce qu'il enregistre.
    const ligne = (await screen.findByText('MATÉRIEL MÉDICAL')).closest('tr')!
    expect(within(ligne).getByText(new RegExp(`^${valeur.toLocaleString('fr-FR').replace(/\s/g, '\\s')},00\\s€$`))).toBeTruthy()
    await choisirNature()
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer comme immobilisation' }))
    await waitFor(() => expect(faux.inserees).toHaveLength(1))
    expect(faux.inserees[0].valeur.valeur).toBe(valeur)
    expect(faux.inserees[0].valeur.nature_id).toBe('n-propre')
  })

  // JJ1Q1-Q2 : le nom du bien passe dans le libellé de ses dotations, donc au FEC ; sans fournisseur lu, il se nomme par la
  // date de la pièce, jamais par le nom de son fichier (qui peut nommer un patient).
  it.each([
    ['MATÉRIEL MÉDICAL', 'MATÉRIEL MÉDICAL'],
    [null, 'Pièce du 02/04/2025'],
  ])('un fournisseur lu %s : le bien s’enregistre sous « %s »', async (tiers, libelle) => {
    poser([], { pieces: [{ ...candidate, tiers, nom_fichier: 'patient-fictif.pdf' }] })
    monter()
    fireEvent.change(await screen.findByLabelText(`Nature de ${tiers ?? 'patient-fictif.pdf'}`), { target: { value: 'n-propre' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer comme immobilisation' }))
    await waitFor(() => expect(faux.inserees).toHaveLength(1))
    expect(faux.inserees[0].valeur.libelle).toBe(libelle)
  })

  // Le seuil se juge sur la même valeur : 450 € hors taxes, 540 € TTC.
  it.each([
    [true, false],
    [false, true],
  ])('assujetti : %s — une pièce de 450 € HT / 540 € TTC est proposée : %s', async (assujetti, proposee) => {
    poser([], { pieces: [{ ...candidate, montant_ht: 450, montant_tva: 90, montant_ttc: 540 }] })
    monter(assujetti)
    // L'ancre n'apparaît qu'une fois le chargement fini : sans elle, l'absence ne prouverait rien.
    await screen.findByText("Aucune immobilisation enregistrée pour l'instant.")
    expect(screen.queryAllByText('MATÉRIEL MÉDICAL').length > 0).toBe(proposee)
  })

  it('laisse passer telle quelle une autre erreur', async () => {
    // Le garde symétrique : sans lui, un refus de droits se lirait « déjà enregistrée ».
    poser([], { pieces: [candidate] })
    faux.refusInsertion = { code: '42501', message: 'new row violates row-level security policy for table "immobilisations"', details: null, hint: null }
    monter()
    await choisirNature()

    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer comme immobilisation' }))
    await screen.findByText(/row-level security/)
    expect(screen.queryByText('Cette pièce a déjà été enregistrée comme immobilisation.')).toBeNull()
  })

  // 12/12/2026 : « Ajouter un bien repris » se suspendait sur une lecture partielle, l'inscription d'une candidate restait offerte —
  // une pièce déjà immobilisée (registre lu en partie) y paraissait encore, et le geste partait. Même phrase, même mécanisme.
  it.each([
    ['pieces', { pieces: 1 }],
    ['immobilisations', { immobilisations: 0 }],
    ['categories', { categories: 0 }],
  ])('suspend l’inscription sur une lecture partielle (%s), et le dit', async (_table, muet) => {
    poser([immobilisation({ id: 'i-9', piece_id: 'piece-9' })], {
      pieces: [candidate, { ...candidate, id: 'piece-3', tiers: 'AUTRE FOURNISSEUR' }],
      categories: [{ id: 'c-1', dossier_id: null, code: 'achats', libelle: 'Achats', ordre: 1, compte_comptable: '606100', poste_2035: 'Achats' }],
    })
    faux.muetApres = muet
    monter()
    await choisirNature()
    const ligne = within(screen.getByLabelText('Nature de MATÉRIEL MÉDICAL').closest('tr') as HTMLElement)
    const bouton = ligne.getByRole('button', { name: 'Enregistrer comme immobilisation' })
    expect(bouton.hasAttribute('disabled')).toBe(true)
    within(bouton.closest('.card') as HTMLElement).getByText(/Inscription suspendue : une lecture est partielle \(voir plus haut\)\. Rechargez la page\./)
    fireEvent.click(bouton)
    expect(faux.inserees).toHaveLength(0)
  })
})

// CE QU'UN EXERCICE VALIDÉ A FIGÉ (ligne 26.6, étape d). Les refus de la base (`garder_bien_valide`, et aucune écriture au
// plus tard à la frontière) : un bien qui porte une écriture validée — une dotation, ou l'acquisition de sa pièce — ne se
// modifie ni ne se retire plus ; la date d'acquisition d'un autre ne se porte plus dans un exercice validé ; une pièce qui
// porte une écriture validée ne devient plus une immobilisation, ni une pièce datée d'un exercice validé ; et une dotation
// d'un exercice validé ne s'écrit plus. L'écran le dit AVANT le clic, avec les mots de la base, au lieu d'un geste que la
// base refuserait.
describe('ImmobilisationsTab — ce qu’un exercice validé a figé', () => {
  const PHRASE_BIEN_FIGE = 'Ce bien porte une écriture validée de l’exercice 2025 : sa valeur, ses dates et sa durée ne changent plus, et il ne se retire plus du registre.'
  const ligneDuBien = () => within(registre().getByText('Ordinateur').closest('tr')!)

  // L'écriture d'acquisition d'un bien, validée : elle désigne sa PIÈCE, pas le bien — la lecture des dotations
  // (`immobilisation_id` non nul) ne la voit pas.
  const acquisitionValidee = (pieceId = 'piece-1', date = '2025-07-01'): EcritureBrouillon => ({
    id: `acq-${pieceId}`, dossier_id: 'dossier-de-test', piece_id: pieceId, ligne_bancaire_id: null, immobilisation_id: null,
    vehicule_id: null, declaration_tva_id: null, cotisation_id: null, date, compte: '218300', libelle: 'Acquisition', montant: 12000, sens: 'debit', statut: 'validee',
    encaissement_id: null, facture_id: null,
    ...NON_VALIDEE, valide_le: '2026-03-01T10:00:00Z', created_at: '2025-07-02T09:00:00Z',
  })

  const candidate = (o: Partial<Piece> = {}): Piece => ({
    id: 'piece-2', dossier_id: 'dossier-de-test', uploaded_by: null, source: 'upload',
    storage_path: 'dossier-de-test/facture.pdf', nom_fichier: 'facture.pdf', storage_hash: null,
    date_piece: '2025-04-02', tiers: 'MATÉRIEL MÉDICAL', montant_ht: 1500, montant_tva: 300,
    montant_ttc: 1800, devise: 'EUR', montant_devise: null, taux_change: null,
    conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'achat',
    statut: 'validee', confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null,
    identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, vente_hors_des_factures: false,
    created_at: '2025-04-02T09:00:00Z', updated_at: '2025-04-02T09:00:00Z', ...o,
  })

  it('un bien dont une dotation est validée ne se modifie ni ne se retire plus, et sa ligne le dit', async () => {
    poser([immobilisation()], { ecritures: dotation(2025, 1200, { statut: 'validee' }) })
    monter(false, [2025])
    await screen.findByRole('table', { name: 'Registre des immobilisations' })

    expect(ligneDuBien().queryByRole('button', { name: 'Modifier' })).toBeNull()
    expect(ligneDuBien().queryByRole('button', { name: 'Retirer' })).toBeNull()
    expect(ligneDuBien().getByTitle(PHRASE_BIEN_FIGE).textContent).toBe('Figé')
  })

  it('un bien dont l’acquisition est validée l’est aussi — la lecture des écritures validées le voit', async () => {
    poser([immobilisation()], { ecritures: [acquisitionValidee()] })
    monter(false, [2025])
    await screen.findByRole('table', { name: 'Registre des immobilisations' })

    expect(ligneDuBien().queryByRole('button', { name: 'Retirer' })).toBeNull()
    ligneDuBien().getByTitle(PHRASE_BIEN_FIGE)
  })

  // Le garde symétrique : un exercice validé ne fige pas tout le registre, seulement les biens qui portent une
  // écriture validée — sans lui, « le bien figé n'offre plus de bouton » serait satisfait par un registre muet.
  it('un bien sans écriture validée se modifie et se retire encore', async () => {
    poser([immobilisation({ date_acquisition: '2026-02-01' })])
    monter(false, [2025])
    await screen.findByRole('table', { name: 'Registre des immobilisations' })

    ligneDuBien().getByRole('button', { name: 'Modifier' })
    ligneDuBien().getByRole('button', { name: 'Retirer' })
    expect(ligneDuBien().queryByText('Figé')).toBeNull()
  })

  it('la date d’acquisition d’un bien ne se porte plus dans un exercice validé', async () => {
    poser([immobilisation({ date_acquisition: '2026-02-01' })])
    monter(false, [2025])
    await screen.findByRole('table', { name: 'Registre des immobilisations' })
    fireEvent.click(registre().getByRole('button', { name: 'Modifier' }))
    const formulaire = within(screen.getByRole('form', { name: 'Modifier Ordinateur' }))

    fireEvent.change(formulaire.getByLabelText('Acquisition'), { target: { value: '2025-11-01' } })
    fireEvent.click(formulaire.getByRole('button', { name: 'Enregistrer' }))
    await screen.findByText('L\'exercice 2025 est validé : la date d’acquisition d’un bien ne s’y porte plus.')
    expect(faux.modifiees).toHaveLength(0)
  })

  // « Une modification n'est jugée que sur ce qu'elle change » (`garder_bien_valide`) : un bien acquis dans un exercice
  // validé, sans écriture validée, garde sa date — et le reste se modifie.
  it('un bien ancien garde sa date, et le reste se modifie', async () => {
    poser([immobilisation()])
    monter(false, [2025])
    await screen.findByRole('table', { name: 'Registre des immobilisations' })
    fireEvent.click(registre().getByRole('button', { name: 'Modifier' }))
    const formulaire = within(screen.getByRole('form', { name: 'Modifier Ordinateur' }))

    fireEvent.change(formulaire.getByLabelText('Durée (années)'), { target: { value: '4' } })
    fireEvent.click(formulaire.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(faux.modifiees).toHaveLength(1))
    expect(faux.modifiees[0].valeur.date_acquisition).toBe('2025-07-01')
  })

  it('une dotation d’un exercice validé ne s’écrit plus et ne se réclame plus', async () => {
    // La dotation 2025 manque, et 2025 est validé : seule celle de l'exercice en cours s'écrit, sans être réclamée.
    poser([immobilisation()])
    monter(false, [2025])

    await screen.findByText('Dotations aux amortissements à écrire (1)')
    expect(carte().queryByText('2025')).toBeNull()
    expect(screen.queryByText(/la Checklist la réclame/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Écrire cette dotation' }))
    await waitFor(() => expect(faux.rpcs).toHaveLength(1))
    expect(faux.rpcs[0].args.p_annee).toBe(2026)
  })

  it('le tableau d’amortissement dit ce qu’un exercice validé a figé, sans mot qui appelle un geste', async () => {
    poser([immobilisation({ date_acquisition: '2024-07-01' })], { ecritures: dotation(2025, 2400, { statut: 'validee' }) })
    monter(false, [2024, 2025])
    await screen.findByRole('table', { name: 'Registre des immobilisations' })
    fireEvent.click(registre().getByRole('button', { name: 'Tableau' }))
    const plan = within(screen.getByRole('table', { name: 'Tableau d’amortissement de Ordinateur' }))
    const etat = (annee: string) => plan.getByText(annee).closest('tr')!.lastElementChild!

    expect(etat('2024').textContent).toBe('Non écrite')
    expect(etat('2024').getAttribute('title')).toBe('L\'exercice 2024 est validé : aucune écriture ne s’y passe plus.')
    expect(etat('2025').textContent).toBe('Validée')
    expect(etat('2025').getAttribute('title')).toBe('L\'exercice 2025 est validé : aucune écriture ne s’y passe plus.')
    expect(etat('2026').textContent).toBe('À écrire')
    expect(etat('2026').getAttribute('title')).toBeNull()
  })

  it('une pièce qui porte une écriture validée n’est plus candidate', async () => {
    poser([], { pieces: [candidate()], ecritures: [acquisitionValidee('piece-2', '2025-04-02')] })
    monter(false, [2025])
    await screen.findByText("Aucune immobilisation enregistrée pour l'instant.")
    expect(screen.queryAllByText('MATÉRIEL MÉDICAL')).toHaveLength(0)
  })

  it('une candidate datée d’un exercice validé dit pourquoi elle ne s’inscrit plus, sans bouton', async () => {
    poser([], { pieces: [candidate()] })
    monter(false, [2025])
    const ligne = within((await screen.findByText('MATÉRIEL MÉDICAL')).closest('tr')!)

    ligne.getByText('L\'exercice 2025 est validé : un bien acquis dans cet exercice ne s’inscrit plus au registre.')
    expect(ligne.queryByRole('button', { name: 'Enregistrer comme immobilisation' })).toBeNull()
    expect((ligne.getByLabelText('Nature de MATÉRIEL MÉDICAL') as HTMLSelectElement).disabled).toBe(true)
    expect(faux.inserees).toHaveLength(0)
  })

  it('une candidate qui porte une part personnelle dit pourquoi elle ne s’inscrit pas, sans bouton', async () => {
    poser([], { pieces: [candidate({ part_personnelle_raison: 'usage_mixte' })] })
    monter(false, [])
    const ligne = within((await screen.findByText('MATÉRIEL MÉDICAL')).closest('tr')!)

    ligne.getByText(MOTIF_D_UNE_CANDIDATE_A_PART_PERSONNELLE)
    expect(ligne.queryByRole('button', { name: 'Enregistrer comme immobilisation' })).toBeNull()
    expect(faux.inserees).toHaveLength(0)
  })

  it('dit l’exercice qui fige une candidate antérieure au premier exercice validé', async () => {
    poser([], { pieces: [candidate({ date_piece: '2024-04-02' })] })
    monter(false, [2025])
    await screen.findByText('L\'exercice 2024 est figé par la validation de l\'exercice 2025 : un bien acquis dans cet exercice ne s’inscrit plus au registre.')
  })

  // Le garde symétrique : une candidate d'un exercice ouvert s'enregistre comme avant.
  it('une candidate d’un exercice ouvert s’enregistre', async () => {
    poser([], { pieces: [candidate({ date_piece: '2026-02-01' })] })
    monter(false, [2025])
    fireEvent.change(await screen.findByLabelText('Nature de MATÉRIEL MÉDICAL'), { target: { value: 'n-propre' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer comme immobilisation' }))
    await waitFor(() => expect(faux.inserees).toHaveLength(1))
    expect(faux.inserees[0].valeur.date_acquisition).toBe('2026-02-01')
  })

  it('une lecture partielle des écritures validées le dit : un bien figé peut paraître modifiable', async () => {
    poser([immobilisation()], { ecritures: [acquisitionValidee()] })
    faux.muetValidees = 0
    monter(false, [2025])
    await screen.findByText(/Les écritures validées du dossier n'ont pas pu être lues en entier/)
    screen.getByText(/l’application refusera de les modifier, et le dira\./)
  })
})

// LE TABLEAU DES NATURES ATTEND SA LECTURE : pendant la première, il s'affichait sans ligne — ce qu'il montre d'un dossier
// qui n'aurait aucune nature, ni à lui ni au cabinet.
describe('ImmobilisationsTab — les natures attendent leur lecture', () => {
  it('dit « Chargement… » à la place du tableau, puis les natures lues', async () => {
    poser([])
    faux.retenue = new Promise<void>((r) => { faux.relacher = r })
    monter()
    await act(async () => { await new Promise<void>((resolve) => setTimeout(resolve, 0)) })

    expect(screen.queryByRole('table', { name: 'Natures' })).toBeNull()
    const carteNatures = screen.getByRole('heading', { name: 'Natures et comptes' }).closest('.card') as HTMLElement
    expect(within(carteNatures).getByText('Chargement…')).toBeTruthy()

    await act(async () => { faux.relacher?.(); faux.retenue = null })
    const natures = within(await screen.findByRole('table', { name: 'Natures' }))
    expect(natures.getByText('Matériel informatique')).toBeTruthy()
    expect(within(carteNatures).queryAllByText('Chargement…')).toHaveLength(0)
  })
})

// LE PLAN DU DOSSIER (ligne 43, étape PC3) : la dotation se compose au compte des dotations DU PLAN — celui que
// `ecrire_dotation_amortissement` relit au même plan depuis l'étape PC2 —, et la carte nomme ce compte-là.
describe('ImmobilisationsTab — sous le plan du dossier', () => {
  it('compose chaque dotation au compte du plan, et la carte le nomme', async () => {
    poser([immobilisation()])
    render(<AvecExercicesValides annees={[]}><ImmobilisationsTab codeNaf={null} dossierId="dossier-de-test" assujettiTva={false} plan={PLAN_DECALE} mode="tresorerie" /></AvecExercicesValides>)

    await screen.findByText('Dotations aux amortissements à écrire (2)')
    expect(screen.getByText(/le compte 681110 au débit/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Écrire les 2' }))

    // Relue, la dotation écrite au compte du plan est celle que le registre attend : la carte se retire.
    await waitFor(() => expect(screen.queryByText(/Dotations aux amortissements à écrire/)).toBeNull())
    expect(faux.rpcs[0].args.p_ecritures).toEqual([
      { compte: '681110', sens: 'debit', montant: 1200, libelle: 'Dotation 2025 — Ordinateur' },
      { compte: '281830', sens: 'credit', montant: 1200, libelle: 'Dotation 2025 — Ordinateur' },
    ])
  })
})

// LE BIEN REPRIS, INSCRIT SANS PIÈCE (IMMO-Q2, relecture des immobilisations du 03/11/2026, D6). Un bien d'avant la reprise
// dont la facture est perdue, ou que l'ancien logiciel immobilisait sous 500 €, ne s'inscrivait pas : sa dotation manquait en
// case CH. Il s'inscrit désormais sans pièce, acquis avant l'ouverture — rien d'autre ne s'écrit que le bien. Ce que l'écran
// garde : le refus dit avant le clic, l'écriture d'un seul bien sous verrou, l'erreur de la base dite, aucun geste sur une
// lecture partielle, et la ligne qui ne se dit pas « justificatif supprimé ».
describe('ImmobilisationsTab — ajouter un bien repris, sans pièce', () => {
  const OUVERTURE = '2025-01-01'

  async function ouvrirLeFormulaire() {
    fireEvent.click(await screen.findByRole('button', { name: 'Ajouter un bien repris' }))
    return within(screen.getByRole('form', { name: 'Ajouter un bien repris' }))
  }
  function remplir(f: ReturnType<typeof within>, o: { acquisition?: string } = {}) {
    fireEvent.change(f.getByLabelText('Libellé'), { target: { value: 'Fauteuil repris' } })
    fireEvent.change(f.getByLabelText('Nature'), { target: { value: 'n-propre' } })
    fireEvent.change(f.getByLabelText('Valeur brute'), { target: { value: '4800' } })
    fireEvent.change(f.getByLabelText('Acquisition'), { target: { value: o.acquisition ?? '2022-03-15' } })
  }

  it('dit pourquoi il n’y a pas de pièce, et inscrit le bien seul : sans pièce, à sa nature, sa valeur et ses dates', async () => {
    poser([], { ouverture: OUVERTURE })
    monter()
    const f = await ouvrirLeFormulaire()
    screen.getByText(/s’inscrit ici sans pièce — sa facture a pu être perdue, ou l’ancien logiciel l’a immobilisé sous/)
    screen.getByText(/son acquisition ne s’écrit pas : seules ses dotations à\s+partir de l’ouverture s’écrivent/)
    remplir(f)
    // La durée usuelle de la nature, proposée.
    expect((f.getByLabelText('Durée (années)') as HTMLInputElement).value).toBe('10')

    fireEvent.click(f.getByRole('button', { name: 'Inscrire le bien repris' }))
    await waitFor(() => expect(faux.inserees).toHaveLength(1))
    expect(faux.inserees[0]).toEqual({
      table: 'immobilisations',
      valeur: {
        dossier_id: 'dossier-de-test', piece_id: null, nature_id: 'n-propre', libelle: 'Fauteuil repris', valeur: 4800,
        date_acquisition: '2022-03-15', date_mise_en_service: null, duree_annees: 10,
      },
    })
    // Rien d'autre ne s'écrit : ni acquisition, ni dotation sans le clic qui les écrit.
    expect(faux.rpcs).toHaveLength(0)
    const ligne = (await registre().findByText('Fauteuil repris')).closest('tr')!
    within(ligne).getByText('Bien repris, sans pièce')
    expect(within(ligne).queryByText('Justificatif supprimé')).toBeNull()
  })

  it('refuse avant le clic une acquisition qui n’est pas antérieure à l’ouverture', async () => {
    poser([], { ouverture: OUVERTURE })
    monter()
    const f = await ouvrirLeFormulaire()
    remplir(f, { acquisition: OUVERTURE })

    screen.getByText('Un bien repris est acquis avant l’ouverture du dossier, le 01/01/2025 : un bien acquis depuis s’inscrit depuis sa facture, parmi les candidates.')
    const bouton = f.getByRole('button', { name: 'Inscrire le bien repris' })
    expect(bouton.hasAttribute('disabled')).toBe(true)
    fireEvent.submit(screen.getByRole('form', { name: 'Ajouter un bien repris' }))
    expect(faux.inserees).toHaveLength(0)
  })

  it('refuse un bien acquis dans un exercice validé, dans les mots de la base', async () => {
    poser([], { ouverture: '2024-01-01' })
    monter(false, [2024])
    const f = await ouvrirLeFormulaire()
    remplir(f, { acquisition: '2023-06-01' })
    screen.getByText(/: un bien acquis dans cet exercice ne s’inscrit plus au registre\./)
    expect(f.getByRole('button', { name: 'Inscrire le bien repris' }).hasAttribute('disabled')).toBe(true)
  })

  it('deux envois dans le même instant n’inscrivent qu’un bien, et le verrou tient pendant la relecture', async () => {
    poser([], { ouverture: OUVERTURE })
    monter()
    remplir(await ouvrirLeFormulaire())
    const formulaire = screen.getByRole('form', { name: 'Ajouter un bien repris' })

    faux.retenirLectures = true
    // Les lectures retenues après l'insertion : le premier envoi attend sa relecture, le second se heurte au verrou.
    faux.retenue = new Promise<void>((r) => { faux.relacher = r })
    await act(async () => { fireEvent.submit(formulaire); fireEvent.submit(formulaire) })
    expect(faux.inserees).toHaveLength(1)
    // La relecture n'est pas revenue : un nouvel envoi, formulaire rouvert, se heurte encore au verrou.
    remplir(await ouvrirLeFormulaire())
    await act(async () => { fireEvent.submit(screen.getByRole('form', { name: 'Ajouter un bien repris' })) })
    expect(faux.inserees).toHaveLength(1)

    faux.retenirLectures = false
    await act(async () => { faux.relacher?.(); faux.retenue = null })
    await registre().findByText('Fauteuil repris')
    expect(faux.inserees).toHaveLength(1)
  })

  it('dit le refus de la base, et garde la saisie', async () => {
    poser([], { ouverture: OUVERTURE })
    faux.refusInsertion = { code: '23514', message: 'Exercice 2024 validé : un bien acquis dans cet exercice ne s’inscrit plus au registre.', details: null, hint: null }
    monter()
    const f = await ouvrirLeFormulaire()
    remplir(f)
    fireEvent.click(f.getByRole('button', { name: 'Inscrire le bien repris' }))
    await screen.findByText('Le bien repris n’a pas pu être inscrit : Exercice 2024 validé : un bien acquis dans cet exercice ne s’inscrit plus au registre.')
    expect((f.getByLabelText('Libellé') as HTMLInputElement).value).toBe('Fauteuil repris')
  })

  // BIENREPRIS2-Q1 (B) : un exercice validé, le bien d'avant la reprise ne s'inscrivait plus. Le drapeau baissé, le refus d'hier,
  // dit avant le clic ; levé, le cumul au dernier 31 décembre validé, obligatoire, et ce que l'inscription fait et ne fait pas.
  it('un exercice validé, le drapeau baissé : le refus de la base, dit avant le clic', async () => {
    poser([], { ouverture: OUVERTURE })
    drapeauCumul.leve = true
    monter(false, [2025])
    const f = await ouvrirLeFormulaire()
    remplir(f)
    f.getByText(/: un bien acquis dans cet exercice ne s’inscrit plus au registre\.$/)
    expect(f.getByRole('button', { name: 'Inscrire le bien repris' }).hasAttribute('disabled')).toBe(true)
    expect(f.queryByLabelText('Amortissements cumulés au 31/12/2025')).toBeNull()
  })

  it('un exercice validé, le drapeau levé : le cumul au 31/12/2025, obligatoire, puis inscrit à cette date', async () => {
    poser([], { ouverture: OUVERTURE })
    drapeauCumul.leve = true
    drapeauApresLaValidation.leve = true
    monter(false, [2025])
    const f = await ouvrirLeFormulaire()
    remplir(f)
    f.getByText(/^Le dossier a un exercice validé, jusqu’au 31\/12\/2025 : .* à partir de 2026\.$/)
    f.getByText(/^Rien des exercices validés ne change : aucune dotation de ce bien ne s’écrit ni ne se déduit pour 2025,.* l’écart que le cumul laisse avec le compte 28 se dit dans la Vue d’ensemble\.$/)
    // BIENREPRIS4-Q1 (A) : le cumul de l'ancien tableau, dit sous le champ.
    f.getByText('Saisissez le cumul que l’ancien tableau d’amortissement du bien arrête au 31/12/2025, et non celui des comptes : le tableau fait foi.')
    f.getByText('Un exercice est validé : un bien d’avant la reprise ne s’inscrit plus qu’avec le cumul de ses amortissements au 31/12/2025. Saisissez-le.')
    // Le cumul de la reprise n'est plus offert : un seul champ, à la frontière.
    expect(f.queryByLabelText('Amortissements cumulés au 31/12/2024')).toBeNull()
    expect(f.getByRole('button', { name: 'Inscrire le bien repris' }).hasAttribute('disabled')).toBe(true)
    fireEvent.change(f.getByLabelText('Amortissements cumulés au 31/12/2025'), { target: { value: '2 000,00' } })
    fireEvent.click(f.getByRole('button', { name: 'Inscrire le bien repris' }))
    await waitFor(() => expect(faux.inserees).toHaveLength(1))
    expect(faux.inserees[0]).toEqual({
      table: 'immobilisations',
      valeur: {
        dossier_id: 'dossier-de-test', piece_id: null, nature_id: 'n-propre', libelle: 'Fauteuil repris', valeur: 4800,
        date_acquisition: '2022-03-15', date_mise_en_service: null, duree_annees: 10, cumul_repris: 2000, cumul_repris_au: '2025-12-31',
      },
    })
    expect(faux.rpcs).toHaveLength(0)
  })

  it('n’offre aucun geste sur une lecture partielle', async () => {
    poser([], { ouverture: OUVERTURE, categories: [{ id: 'c-1', dossier_id: null, code: 'achats', libelle: 'Achats', ordre: 1, compte_comptable: '606100', poste_2035: 'Achats' }] })
    faux.muetApres = { categories: 0 }
    monter()
    const bouton = await screen.findByRole('button', { name: 'Ajouter un bien repris' })
    expect(bouton.hasAttribute('disabled')).toBe(true)
    screen.getByText(/Inscription suspendue : une lecture est partielle/)
  })

  // 12/12/2026 : sans pièce, rien n'oppose en base un second bien repris au premier, et ses dotations compteraient deux fois en CH.
  // Le même libellé (sans casse ni blancs de bord), la même valeur et la même date d'acquisition se disent avant le clic, sans refuser.
  it('avertit, avant le clic et sans refuser, d’un bien de même libellé, valeur et date déjà au registre', async () => {
    poser([immobilisation({ id: 'i-r', piece_id: null, nature_id: 'n-propre', libelle: 'Fauteuil repris', valeur: 4800, date_acquisition: '2022-03-15', duree_annees: 10 })],
      { ouverture: OUVERTURE })
    monter()
    const f = await ouvrirLeFormulaire()
    remplir(f)
    fireEvent.change(f.getByLabelText('Libellé'), { target: { value: '  FAUTEUIL Repris ' } })
    f.getByText(/Un bien de même libellé, de même valeur et de même date d’acquisition est déjà au registre/)
    // Une autre date : rien n'est dit.
    fireEvent.change(f.getByLabelText('Acquisition'), { target: { value: '2022-03-16' } })
    expect(f.queryByText(/est déjà au registre/)).toBeNull()
    fireEvent.change(f.getByLabelText('Acquisition'), { target: { value: '2022-03-15' } })
    f.getByText(/est déjà au registre/)
    const bouton = f.getByRole('button', { name: 'Inscrire le bien repris' })
    expect(bouton.hasAttribute('disabled')).toBe(false)
    fireEvent.click(bouton)
    await waitFor(() => expect(faux.inserees).toHaveLength(1))
  })

  it('ne se propose pas dans un dossier qui n’a pas été repris', async () => {
    poser([])
    monter()
    await screen.findByText("Aucune immobilisation enregistrée pour l'instant.")
    expect(screen.queryByRole('button', { name: 'Ajouter un bien repris' })).toBeNull()
  })

  it('un bien repris garde sa date avant l’ouverture, et son retrait ne parle ni de charge ni de justificatif', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    poser([immobilisation({ piece_id: null, date_acquisition: '2023-04-01' })], { ouverture: OUVERTURE })
    monter()
    await screen.findByText('Bien repris, sans pièce')
    expect(screen.queryByText('Justificatif supprimé')).toBeNull()

    fireEvent.click(registre().getByRole('button', { name: 'Retirer' }))
    const message = String(confirm.mock.calls[0][0])
    expect(message).toMatch(/^Retirer ce bien repris \? La balance reprise garde sa valeur/)
    expect(message).not.toMatch(/redevient une charge|justificatif a déjà été supprimé/)

    fireEvent.click(registre().getByRole('button', { name: 'Modifier' }))
    const f = within(screen.getByRole('form', { name: 'Modifier Ordinateur' }))
    fireEvent.change(f.getByLabelText('Acquisition'), { target: { value: '2025-03-01' } })
    fireEvent.click(f.getByRole('button', { name: 'Enregistrer' }))
    await screen.findByText('Ce bien repris n’a pas de pièce : sa date d’acquisition reste avant l’ouverture du dossier, le 01/01/2025.')
    expect(faux.modifiees).toHaveLength(0)
  })
})

// DES ACHATS SEULEMENT (IMMO-Q2, D7) : les candidates mêlaient au matériel les ventes, les loyers et les prélèvements de 500 € ou
// plus, sans geste pour en écarter un.
describe('ImmobilisationsTab — les candidates ne sont que des achats', () => {
  const pieceDe = (id: string, tiers: string, o: Partial<Piece> = {}): Piece => ({
    id, dossier_id: 'dossier-de-test', uploaded_by: null, source: 'upload', storage_path: `dossier-de-test/${id}.pdf`, nom_fichier: `${id}.pdf`,
    storage_hash: null, date_piece: '2025-04-02', tiers, montant_ht: 1500, montant_tva: 300, montant_ttc: 1800, devise: 'EUR',
    montant_devise: null, taux_change: null, conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'achat',
    statut: 'validee', confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null,
    identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null,
    vente_hors_des_factures: false, created_at: '2025-04-02T09:00:00Z', updated_at: '2025-04-02T09:00:00Z', ...o,
  })
  const LOYER: Categorie = { id: 'c-loyer', dossier_id: null, code: 'loyer', libelle: 'Loyer', ordre: 20, compte_comptable: '613200', poste_2035: 'Loyers et charges locatives' }

  it('propose l’achat ; ni la vente, ni la note de frais, ni le loyer', async () => {
    poser([], {
      categories: [LOYER],
      pieces: [
        pieceDe('p-achat', 'MATÉRIEL FICTIF'), pieceDe('p-vente', 'RELEVÉ DE RECETTES FICTIF', { type_piece: 'vente' }),
        pieceDe('p-note', 'NOTE FICTIVE', { type_piece: 'note_frais' }), pieceDe('p-loyer', 'BAILLEUR FICTIF', { categorie_id: 'c-loyer' }),
      ],
    })
    monter()
    await screen.findByText('MATÉRIEL FICTIF')
    for (const tiers of ['RELEVÉ DE RECETTES FICTIF', 'NOTE FICTIVE', 'BAILLEUR FICTIF']) expect(screen.queryByText(tiers)).toBeNull()
  })
})

// LE CUMUL REPRIS D'UN BIEN, LE PLAN CONTINUÉ (EXP58-Q5 ; la migration préparée `cumul_repris_des_biens`). Le drapeau BAISSÉ :
// ni champ, ni colonne écrite — l'insertion et la modification d'hier, à la clé près. LEVÉ : le champ « Amortissements
// cumulés au 31/12/… » dans « Ajouter un bien repris » et dans la fiche d'un bien acquis au plus tard ce jour-là, écrit avec sa
// date, ses refus dits avant le clic. Le moteur, lui, lit le cumul d'un bien qui en porte un, drapeau baissé comme levé.
describe('ImmobilisationsTab — le cumul repris d’un bien (EXP58-Q5)', () => {
  const OUVERTURE = '2025-01-01'
  const BIEN_REPRIS = immobilisation({ piece_id: null, valeur: 4800, date_acquisition: '2022-03-15', duree_annees: 5 })

  async function ouvrirLeFormulaire() {
    fireEvent.click(await screen.findByRole('button', { name: 'Ajouter un bien repris' }))
    return within(screen.getByRole('form', { name: 'Ajouter un bien repris' }))
  }
  // Un champ numérique rend sa valeur au point (`input.value`), comme un navigateur : la virgule n'y arrive pas.
  function remplir(f: ReturnType<typeof within>, o: { miseEnService?: string; cumul?: string } = {}) {
    fireEvent.change(f.getByLabelText('Libellé'), { target: { value: 'Fauteuil repris' } })
    fireEvent.change(f.getByLabelText('Nature'), { target: { value: 'n-propre' } })
    fireEvent.change(f.getByLabelText('Valeur brute'), { target: { value: '4800' } })
    fireEvent.change(f.getByLabelText('Acquisition'), { target: { value: '2022-03-15' } })
    if (o.miseEnService) fireEvent.change(f.getByLabelText('Mise en service'), { target: { value: o.miseEnService } })
    if (o.cumul !== undefined) fireEvent.change(f.getByLabelText('Amortissements cumulés au 31/12/2024'), { target: { value: o.cumul } })
  }
  // La ligne d'un bien du registre, le tableau une fois lu.
  const ligneDe = async (libelle: string) => {
    await screen.findByRole('table', { name: 'Registre des immobilisations' })
    return (await registre().findByText(libelle)).closest('tr')!
  }
  const ficheDe = async (libelle: string) => {
    fireEvent.click(within(await ligneDe(libelle)).getByRole('button', { name: 'Modifier' }))
    return within(screen.getByRole('form', { name: `Modifier ${libelle}` }))
  }

  it('drapeau baissé : ni champ ni colonne, à l’inscription comme à la modification', async () => {
    poser([BIEN_REPRIS], { ouverture: OUVERTURE })
    monter()
    const f = await ouvrirLeFormulaire()
    expect(f.queryByLabelText(/Amortissements cumulés/)).toBeNull()
    remplir(f)
    fireEvent.click(f.getByRole('button', { name: 'Inscrire le bien repris' }))
    await waitFor(() => expect(faux.inserees).toHaveLength(1))
    expect(Object.keys(faux.inserees[0].valeur).filter((c) => c.startsWith('cumul'))).toEqual([])

    const fiche = await ficheDe('Ordinateur')
    expect(fiche.queryByLabelText(/Amortissements cumulés/)).toBeNull()
    fireEvent.click(fiche.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(faux.modifiees).toHaveLength(1))
    expect(Object.keys(faux.modifiees[0].valeur).filter((c) => c.startsWith('cumul'))).toEqual([])
  })

  it('drapeau levé : le champ au 31 décembre de la reprise, et le cumul écrit avec sa date ; vide, les deux colonnes nulles', async () => {
    poser([], { ouverture: OUVERTURE })
    drapeauCumul.leve = true
    monter()
    const f = await ouvrirLeFormulaire()
    screen.getByText(/Les amortissements cumulés au 31\/12\/2024, ceux de l’ancien tableau : le plan continue depuis eux/)
    remplir(f, { cumul: '2000.50' })
    fireEvent.click(f.getByRole('button', { name: 'Inscrire le bien repris' }))
    await waitFor(() => expect(faux.inserees).toHaveLength(1))
    expect(faux.inserees[0].valeur).toMatchObject({ valeur: 4800, cumul_repris: 2000.5, cumul_repris_au: '2024-12-31' })

    const g = await ouvrirLeFormulaire()
    remplir(g)
    fireEvent.click(g.getByRole('button', { name: 'Inscrire le bien repris' }))
    await waitFor(() => expect(faux.inserees).toHaveLength(2))
    expect(faux.inserees[1].valeur).toMatchObject({ cumul_repris: null, cumul_repris_au: null })
  })

  it('refuse avant le clic un cumul plus grand que la valeur, au millième, ou positif d’un bien pas encore en service', async () => {
    poser([], { ouverture: OUVERTURE })
    drapeauCumul.leve = true
    monter()
    const f = await ouvrirLeFormulaire()
    const bouton = () => f.getByRole('button', { name: 'Inscrire le bien repris' })

    remplir(f, { cumul: '4800.01' })
    screen.getByText(/^Le cumul repris ne dépasse pas la valeur du bien, 4\s800,00\s€ : c’est elle qui s’amortit\.$/)
    expect(bouton().hasAttribute('disabled')).toBe(true)
    remplir(f, { cumul: '100.005' })
    screen.getByText('Le cumul repris se saisit au centime.')
    remplir(f, { cumul: '100', miseEnService: '2025-01-01' })
    screen.getByText(/^Le bien est mis en service après le 31\/12\/2024 : rien n’en était amorti ce jour-là\./)
    expect(bouton().hasAttribute('disabled')).toBe(true)
    fireEvent.submit(screen.getByRole('form', { name: 'Ajouter un bien repris' }))
    expect(faux.inserees).toHaveLength(0)
  })

  it('la fiche d’un bien repris : le cumul prérempli, changé, puis retiré — chaque fois avec sa date ou nul', async () => {
    poser([{ ...BIEN_REPRIS, cumul_repris: 2000, cumul_repris_au: '2024-12-31' }], { ouverture: OUVERTURE })
    drapeauCumul.leve = true
    monter()
    const fiche = await ficheDe('Ordinateur')
    const champ = fiche.getByLabelText('Amortissements cumulés au 31/12/2024') as HTMLInputElement
    expect(champ.value).toBe('2000')
    fireEvent.change(champ, { target: { value: '2100' } })
    fireEvent.click(fiche.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(faux.modifiees).toHaveLength(1))
    expect(faux.modifiees[0].valeur).toMatchObject({ cumul_repris: 2100, cumul_repris_au: '2024-12-31' })

    const encore = await ficheDe('Ordinateur')
    fireEvent.change(encore.getByLabelText('Amortissements cumulés au 31/12/2024'), { target: { value: '' } })
    fireEvent.click(encore.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(faux.modifiees).toHaveLength(2))
    expect(faux.modifiees[1].valeur).toMatchObject({ cumul_repris: null, cumul_repris_au: null })
  })

  it('la fiche d’un bien acquis après le 31 décembre de la reprise : ni champ, ni colonne écrite', async () => {
    poser([immobilisation({ date_acquisition: '2025-07-01' })], { ouverture: OUVERTURE })
    drapeauCumul.leve = true
    monter()
    const fiche = await ficheDe('Ordinateur')
    expect(fiche.queryByLabelText(/Amortissements cumulés/)).toBeNull()
    fireEvent.click(fiche.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(faux.modifiees).toHaveLength(1))
    expect(Object.keys(faux.modifiees[0].valeur).filter((c) => c.startsWith('cumul'))).toEqual([])
  })

  it('une valeur ramenée sous le cumul, ou un exercice validé qui suit sa date : le refus dit avant le clic, rien n’est écrit', async () => {
    poser([{ ...BIEN_REPRIS, cumul_repris: 2000, cumul_repris_au: '2024-12-31' }], { ouverture: OUVERTURE })
    drapeauCumul.leve = true
    monter(false, [2025])
    const fiche = await ficheDe('Ordinateur')
    // Le cumul inchangé : rien à juger, la fiche s'enregistre.
    expect(fiche.getByRole('button', { name: 'Enregistrer' }).hasAttribute('disabled')).toBe(false)
    fireEvent.change(fiche.getByLabelText('Amortissements cumulés au 31/12/2024'), { target: { value: '2100' } })
    screen.getByText('L\'exercice 2025 est validé : le cumul repris d’un bien ne change plus.')
    expect(fiche.getByRole('button', { name: 'Enregistrer' }).hasAttribute('disabled')).toBe(true)
    fireEvent.change(fiche.getByLabelText('Amortissements cumulés au 31/12/2024'), { target: { value: '2000' } })
    fireEvent.change(fiche.getByLabelText('Valeur'), { target: { value: '1999.99' } })
    screen.getByText(/^Le cumul repris ne dépasse pas la valeur du bien, 1\s999,99\s€/)
    fireEvent.submit(screen.getByRole('form', { name: 'Modifier Ordinateur' }))
    expect(faux.modifiees).toHaveLength(0)
  })

  it('un cumul daté d’un autre jour que la reprise se dit dans la fiche, et ses dotations se disent sans s’écrire', async () => {
    poser([{ ...BIEN_REPRIS, cumul_repris: 2000, cumul_repris_au: '2023-12-31' }], { ouverture: OUVERTURE })
    drapeauCumul.leve = true
    monter()
    await screen.findAllByText('Le cumul repris de ce bien est daté du 31/12/2023 : l’ouverture du dossier, le 01/01/2025, en demande un au 31/12/2024.')
    expect(screen.queryByRole('button', { name: /^Écrire/ })).toBeNull()
    const fiche = await ficheDe('Ordinateur')
    fiche.getByText(/Ce cumul est daté du 31\/12\/2023 : l’ouverture du dossier en demande un\s+au 31\/12\/2024/)
  })

  // Le moteur, sans drapeau : un bien qui porte un cumul (il n'en existe qu'après la migration) a son tableau continué et ses
  // dotations composées depuis lui — et la base les reçoit telles.
  it('le tableau d’amortissement : la ligne de l’ancien tableau, puis le plan continué, et les dotations écrites sur lui', async () => {
    poser([{ ...BIEN_REPRIS, cumul_repris: 2000, cumul_repris_au: '2024-12-31' }], { ouverture: OUVERTURE })
    monter()
    const ligne = await ligneDe('Ordinateur')
    within(ligne).getByText('Cumul repris')
    fireEvent.click(within(ligne).getByRole('button', { name: 'Tableau' }))
    const tableau = within(screen.getByRole('table', { name: 'Tableau d’amortissement de Ordinateur' }))
    const lignes = tableau.getAllByRole('row').slice(1).map((r) => [...r.querySelectorAll('td')].map((td) => td.textContent ?? ''))
    expect(lignes[0][0]).toBe('Repris au 31/12/2024')
    expect(lignes[0][2]).toMatch(euros('2 000,00'))
    expect(lignes[0][3]).toMatch(euros('2 800,00'))
    expect(lignes.slice(1).map((l) => l[0])).toEqual(['2025', '2026', '2027'])
    expect(lignes[1][1]).toMatch(euros('1 269,52'))
    expect(lignes[3][1]).toMatch(euros('260,96'))

    fireEvent.click(carte().getByRole('button', { name: 'Écrire les 2' }))
    await waitFor(() => expect(faux.rpcs).toHaveLength(2))
    expect(faux.rpcs.map((r) => [r.args.p_annee, (r.args.p_ecritures as { montant: number }[]).map((e) => e.montant)]))
      .toEqual([[2025, [1269.52, 1269.52]], [2026, [1269.52, 1269.52]]])
  })
})

// UNE RÉPONSE PERDUE (relecture adverse du câblage, 12/12/2026). Partie sans réponse, l'écriture a pu aboutir : l'onglet le dit en
// français, sans « refusée » ni « n’a pas pu », et se relit sous le verrou, avant tout second envoi — sans quoi un second clic
// inscrivait un second bien repris (rien ne s'y oppose en base) ou ajoutait une seconde nature, et la liste taisait la première.
describe('ImmobilisationsTab — une réponse perdue (connexion coupée)', () => {
  it('un bien repris peut-être inscrit : la phrase le dit, et le registre relu le montre', async () => {
    poser([], { ouverture: '2025-01-01' })
    faux.coupure = true
    monter()
    fireEvent.click(await screen.findByRole('button', { name: 'Ajouter un bien repris' }))
    const f = within(screen.getByRole('form', { name: 'Ajouter un bien repris' }))
    fireEvent.change(f.getByLabelText('Libellé'), { target: { value: 'Fauteuil repris' } })
    fireEvent.change(f.getByLabelText('Nature'), { target: { value: 'n-propre' } })
    fireEvent.change(f.getByLabelText('Valeur brute'), { target: { value: '4800' } })
    fireEvent.change(f.getByLabelText('Acquisition'), { target: { value: '2022-03-15' } })
    fireEvent.click(f.getByRole('button', { name: 'Inscrire le bien repris' }))

    await screen.findByText('La connexion à internet s’est coupée avant la réponse : le bien repris est peut-être inscrit. Relisez la liste une fois le réseau revenu, avant de recommencer.')
    await registre().findByText('Fauteuil repris')
    expect(faux.inserees).toHaveLength(1)
  })

  it('une nature peut-être ajoutée : la phrase le dit, et les natures relues la montrent', async () => {
    poser([])
    faux.coupure = true
    monter()
    fireEvent.click(await screen.findByRole('button', { name: '+ Nature' }))
    const f = within(screen.getByRole('form', { name: 'Ajouter une nature' }))
    fireEvent.change(f.getByLabelText('Nom'), { target: { value: 'Matériel médical' } })
    fireEvent.change(f.getByLabelText('Compte d’immobilisation'), { target: { value: '215400' } })
    fireEvent.click(f.getByRole('button', { name: 'Ajouter' }))

    await screen.findByText('La connexion à internet s’est coupée avant la réponse : la nature est peut-être ajoutée. Relisez la liste une fois le réseau revenu, avant de recommencer.')
    await within(screen.getByRole('table', { name: 'Natures' })).findByText('Matériel médical')
  })

  it('une candidate peut-être inscrite : la phrase le dit, et le registre relu la montre', async () => {
    const candidate: Piece = {
      id: 'piece-2', dossier_id: 'dossier-de-test', uploaded_by: null, source: 'upload',
      storage_path: 'dossier-de-test/facture.pdf', nom_fichier: 'facture.pdf', storage_hash: null,
      date_piece: '2025-04-02', tiers: 'MATÉRIEL MÉDICAL', montant_ht: 1500, montant_tva: 300,
      montant_ttc: 1800, devise: 'EUR', montant_devise: null, taux_change: null,
      conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'achat',
      statut: 'validee', confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null,
      identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, vente_hors_des_factures: false,
      created_at: '2025-04-02T09:00:00Z', updated_at: '2025-04-02T09:00:00Z',
    }
    poser([], { pieces: [candidate] })
    faux.coupure = true
    monter()
    fireEvent.change(await screen.findByLabelText('Nature de MATÉRIEL MÉDICAL'), { target: { value: 'n-propre' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer comme immobilisation' }))

    await screen.findByText('La connexion à internet s’est coupée avant la réponse : le bien est peut-être inscrit au registre. Relisez la liste une fois le réseau revenu, avant de recommencer.')
    await registre().findByText('MATÉRIEL MÉDICAL')
    expect(screen.queryByRole('button', { name: 'Enregistrer comme immobilisation' })).toBeNull()
  })

  it('une modification peut-être faite : la phrase le dit, et le registre relu la montre', async () => {
    poser([immobilisation()])
    faux.coupure = true
    monter()
    await screen.findByRole('table', { name: 'Registre des immobilisations' })
    fireEvent.click(registre().getByRole('button', { name: 'Modifier' }))
    const f = within(screen.getByRole('form', { name: 'Modifier Ordinateur' }))
    fireEvent.change(f.getByLabelText('Libellé'), { target: { value: 'Ordinateur portable' } })
    fireEvent.click(f.getByRole('button', { name: 'Enregistrer' }))

    await screen.findByText('La connexion à internet s’est coupée avant la réponse : le bien est peut-être modifié. Relisez la liste une fois le réseau revenu, avant de recommencer.')
    // Le registre relu porte la modification ; la fiche reste ouverte sur la saisie, et un second envoi part de la version relue :
    // il écrit, sans se dire « changé depuis sa lecture ».
    await waitFor(() => expect(faux.modifiees).toHaveLength(1))
    faux.coupure = false
    await waitFor(() => expect(f.getByRole('button', { name: 'Enregistrer' }).hasAttribute('disabled')).toBe(false))
    fireEvent.click(f.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(screen.queryByRole('form', { name: 'Modifier Ordinateur' })).toBeNull())
    expect(screen.queryByText(/il a changé depuis sa lecture/)).toBeNull()
    await registre().findByText('Ordinateur portable')
    expect(faux.modifiees).toHaveLength(2)
  })

  // Relecture adverse du 13/12/2026 : le lot CONTINUAIT après la coupure et ne faisait que la compter, les suivantes partant dans le même
  // vide. Il s'arrête, comme celui des forfaits de la carte Véhicules et celui des virements, et dit ce qui n'est pas parti.
  it('une dotation partie sans réponse arrête le lot : « N sur M avant la coupure », les suivantes jamais envoyées', async () => {
    poser([
      immobilisation({ id: 'a', libelle: 'Véhicule', date_acquisition: '2026-01-01' }),
      immobilisation({ id: 'b', libelle: 'Bureau', date_acquisition: '2026-01-01' }),
      immobilisation({ id: 'c', libelle: 'Fauteuil', date_acquisition: '2026-01-01' }),
    ])
    faux.refusRpc = { b: 'TypeError: Load failed' }
    monter()

    fireEvent.click(await screen.findByRole('button', { name: 'Écrire les 3' }))

    const message = await screen.findByText(/^Dotations écrites : 1 sur 3 avant la coupure\./)
    expect(message.textContent).toBe('Dotations écrites : 1 sur 3 avant la coupure. La connexion à internet s’est coupée avant la réponse : '
      + 'l’écriture de la dotation en cours est peut-être faite, les suivantes n’ont pas été envoyées. '
      + 'Relisez la carte une fois le réseau revenu, avant de recommencer.')
    expect(message.textContent).not.toMatch(/Refusée|Load failed/)
    expect(faux.rpcs.map((r) => r.args.p_immobilisation_id)).toEqual(['a', 'b'])
  })

  it('une dotation seule partie sans réponse : la phrase ne parle pas de suivantes', async () => {
    poser([immobilisation({ date_acquisition: '2026-01-01' })])
    faux.coupure = true
    monter()
    fireEvent.click(await screen.findByRole('button', { name: 'Écrire cette dotation' }))

    const message = await screen.findByText(/^Dotations écrites : 0 sur 1 avant la coupure\./)
    expect(message.textContent).toBe('Dotations écrites : 0 sur 1 avant la coupure. La connexion à internet s’est coupée avant la réponse : '
      + 'l’écriture de la dotation est peut-être faite. Relisez la carte une fois le réseau revenu, avant de recommencer.')
  })

  it('un refus avant la coupure se dit aussi, sous la phrase de la coupure', async () => {
    poser([
      immobilisation({ id: 'a', libelle: 'Véhicule', date_acquisition: '2026-01-01' }),
      immobilisation({ id: 'b', libelle: 'Bureau', date_acquisition: '2026-01-01' }),
      immobilisation({ id: 'c', libelle: 'Fauteuil', date_acquisition: '2026-01-01' }),
    ])
    faux.refusRpc = { a: 'Accès refusé à ce bien.', b: 'TypeError: Load failed' }
    monter()

    fireEvent.click(await screen.findByRole('button', { name: 'Écrire les 3' }))

    const message = await screen.findByText(/^Dotations écrites : 0 sur 3 avant la coupure\./)
    expect(message.textContent).toMatch(/Avant elle, 1 refus : Véhicule \(2026\) : Accès refusé à ce bien\.$/)
    expect(faux.rpcs.map((r) => r.args.p_immobilisation_id)).toEqual(['a', 'b'])
  })
})

// PATIENT-FEC-Q1 : le nom d'un bien inscrit depuis sa pièce passe par la règle du tiers en santé. Une candidate n'est qu'un achat,
// que la règle ne touche pas : ce qui se garde ici, c'est qu'aucun compte ne part le drapeau baissé, et que levé, l'inscription
// attend la règle, dite, puis inscrit sous le nom d'hier.
describe('ImmobilisationsTab — la règle du tiers d’une pièce d’un dossier de santé', () => {
  const candidate: Piece = {
    id: 'piece-2', dossier_id: 'dossier-de-test', uploaded_by: null, source: 'upload',
    storage_path: 'dossier-de-test/facture.pdf', nom_fichier: 'facture.pdf', storage_hash: null,
    date_piece: '2025-04-02', tiers: 'MATÉRIEL MÉDICAL', montant_ht: 1500, montant_tva: 300,
    montant_ttc: 1800, devise: 'EUR', montant_devise: null, taux_change: null,
    conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'achat',
    statut: 'validee', confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null,
    identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, vente_hors_des_factures: false,
    created_at: '2025-04-02T09:00:00Z', updated_at: '2025-04-02T09:00:00Z',
  }
  const IMPORTS = ['imports_assurance_maladie', 'imports_factures_assurance_maladie']

  it('baissé : aucun compte des imports, l’inscription sous le nom lu', async () => {
    poser([], { pieces: [candidate] })
    monter(false, [], '86.90D')
    fireEvent.change(await screen.findByLabelText('Nature de MATÉRIEL MÉDICAL'), { target: { value: 'n-propre' } })
    await act(async () => { screen.getByRole('button', { name: 'Enregistrer comme immobilisation' }).click() })
    await waitFor(() => expect(faux.inserees).toHaveLength(1))
    expect(faux.inserees[0].valeur.libelle).toBe('MATÉRIEL MÉDICAL')
    expect(faux.comptesEnTete).toEqual([])
  })

  it('levé : l’inscription attend la règle et le dit, puis inscrit l’achat sous son nom', async () => {
    poser([], { pieces: [candidate] })
    drapeauTiers.leve = true
    let relacher = () => {}
    faux.comptesRetenus = new Promise<void>((r) => { relacher = r })
    monter(false, [], '86.90D')
    fireEvent.change(await screen.findByLabelText('Nature de MATÉRIEL MÉDICAL'), { target: { value: 'n-propre' } })
    const bouton = screen.getByRole('button', { name: 'Enregistrer comme immobilisation' })
    expect(bouton.hasAttribute('disabled')).toBe(true)
    expect(screen.getByText(phraseDuTiersNonLu(MOTIF_DU_TIERS_NON_LU))).toBeTruthy()
    await act(async () => { bouton.click() })
    expect(faux.inserees).toHaveLength(0)

    await act(async () => { relacher(); await faux.comptesRetenus })
    await waitFor(() => expect(bouton.hasAttribute('disabled')).toBe(false))
    expect([...faux.comptesEnTete].sort()).toEqual(IMPORTS)
    await act(async () => { bouton.click() })
    await waitFor(() => expect(faux.inserees).toHaveLength(1))
    expect(faux.inserees[0].valeur.libelle).toBe('MATÉRIEL MÉDICAL')
  })
})
