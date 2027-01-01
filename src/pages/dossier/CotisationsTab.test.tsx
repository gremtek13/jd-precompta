import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import CotisationsTab from './CotisationsTab'
import { anneeDe, aujourdHuiAParis, formatMoney } from '../../lib/format'
import { PLAN_DECALE, PLAN_PAR_DEFAUT, PREFIXES_DECALES } from '../../lib/planComptable'
import { SECONDES_CASES } from '../../lib/cases2035'
import type { CotisationDeclaree, DocumentDivers, EcritureBrouillon, LigneBancaire, ModeComptable } from '../../lib/types'
import { NON_VALIDEE } from '../../test/ecritures'
import { AvecExercicesValides } from '../../test/exercicesValides'
import { ModulesFournis } from '../../context/ModulesOuverts'
import { COMPTE_BANCAIRE_D_ESSAI, compteBancaireDEssai } from '../../test/compteBancaireDEssai'
import { LIBELLES_PAR_DEFAUT, PREFIXES_PAR_DEFAUT } from '../../test/modeles'
import { PHRASE_DES_CONDITIONS_DES_CONTRATS_FACULTATIFS } from '../../lib/conditionsDesContratsFacultatifs'
import { PHRASE_DES_COTISATIONS_DU_CONJOINT_COLLABORATEUR } from '../../lib/cotisationsDuConjointCollaborateur'

// RETIRER UNE ÉCHÉANCE, ET ÉCRIRE CELLES QUE LE RELEVÉ PAIE (ligne 26.6, étape b).
//
// Une échéance rapprochée d'un mouvement s'écrit depuis le 01/10/2026 (lib/cotisationRapprochee.ts) : la
// cotisation au 646000, sa CSG-CRDS au 108000 en trésorerie, face à la banque. Cet onglet dit quel
// mouvement paie chaque échéance et si son écriture est au brouillon, écrit celles qu'un rapprochement
// d'avant a laissées sans écriture, et retire une échéance par la base — qui remet à traiter le
// mouvement qui la paie et retire son écriture. Aucun test de `src/lib` ne voit ce câblage.
const faux = vi.hoisted(() => ({
  // Le type que porte chaque corps envoyé au stockage : c'est lui que le seau juge (lib/bornesStockage.ts, ligne 22.6).
  typesEnvoyes: [] as string[],
  cotisations: [] as CotisationDeclaree[],
  lignes: [] as LigneBancaire[],
  // Le compte que portent les mouvements, présent dans le dossier comme en base (posé par le beforeEach).
  comptes: [] as object[],
  ecritures: [] as EcritureBrouillon[],
  // Lecture partielle d'une table : le serveur cesse de rendre des lignes au-delà de ce rang, en
  // annonçant le vrai total (voir lib/lectureComplete.ts).
  muetApres: {} as Record<string, number>,
  insertions: [] as { table: string; valeur: unknown }[],
  // Les mises à jour directes : celle d'une prévisionnelle que le document d'un avis confirme.
  misesAJour: [] as { table: string; valeur: unknown }[],
  rpcs: [] as { nom: string; args: Record<string, unknown> }[],
  erreurRpc: null as string | null,
  coupureSurLigne: null as string | null,
  // Retient la RÉPONSE de chaque lecture après le premier `rpc` : de quoi tenir le verrou pendant la
  // relecture qui suit l'écriture.
  retenirLectures: false,
  relacher: null as (() => void) | null,
  retenue: null as Promise<void> | null,
  // Retient l'appel à la base lui-même : le lot est alors EN COURS d'écriture.
  retenirRpc: false,
  relacherRpc: null as (() => void) | null,
  // Ce que « lit » la fausse extraction d'un avis d'appel : son échéancier.
  echeancesLues: [] as { date: string; montant: number; previsionnel: boolean }[],
  // La lecture de l'avis échoue (extract-piece refuse, répond en erreur ou sans réponse) : le dépôt continue sans rien de lu.
  lectureEchoue: false,
  // L'avis est un PDF trop lourd pour la lecture : il n'est pas lu.
  pdfTropLourd: false,
  // La réponse d'une insertion attend `porteInsertion` quand le test la pose (la fenêtre pendant laquelle un second
  // envoi arrive), et rend `erreurInsertion`.
  porteInsertion: null as Promise<void> | null,
  erreurInsertion: null as { message: string; code?: string } | null,
  // Les fichiers retirés du stockage : un dépôt dont la base refuse la ligne retire son fichier (relecture du 28/11/2026).
  retraits: [] as string[][],
  // Le stockage rend une liste vide, sans erreur, au retrait : il ne retire rien (DEPOT-EDGE-Q1).
  retraitSansEffet: false,
  // Les fichiers envoyés au stockage, et les lectures d'avis demandées : un double dépôt en ferait deux de chaque, la
  // seconde lecture FACTURÉE.
  envois: [] as string[],
  porteEnvoi: null as Promise<void> | null,
  erreurEnvoi: null as { message: string } | null,
  extractions: 0,
  // La lecture de l'avis reconnaît un bordereau de télétransmission (BOR6, troisième partie) : rien ne se dépose.
  bordereau: false,
  numero: false,
  // Les avis d'appel de l'archive (`documents_divers`), et le refus que rend la mise à jour de leur rattachement.
  documents: [] as DocumentDivers[],
  erreurMajDocument: null as { message: string } | null,
  // Appelé à chaque insertion, quand elle PART : une insertion arrivée en base dont seule la réponse se perd.
  surInsertion: null as (() => void) | null,
}))

vi.mock('../../lib/supabase', async () => {
  const { filtrer, predicatEq, predicatIs, predicatNot } = await import('../../test/filtresPostgrest')
  type Predicat = (ligne: Record<string, unknown>) => boolean
  type ReponseRpc = { data: number | null; error: { message: string } | null }
  // Ce que font les trois fonctions de la base (supabase/schema/20261001091417_…) : le rapprochement et
  // l'écriture ensemble, le retrait des deux ensemble, et le retrait de l'échéance après eux.
  function executerRpc(nom: string, args: Record<string, unknown>): Promise<ReponseRpc> {
    faux.rpcs.push({ nom, args })
    if (faux.erreurRpc) return Promise.resolve({ data: null, error: { message: faux.erreurRpc } })
    if (faux.coupureSurLigne !== null && args.p_ligne_bancaire_id === faux.coupureSurLigne) {
      return Promise.resolve({ data: null, error: { message: 'TypeError: Load failed' } })
    }
    if (nom === 'rapprocher_cotisation') {
      const id = args.p_ligne_bancaire_id as string
      const ligne = faux.lignes.find((l) => l.id === id)!
      faux.ecritures = faux.ecritures.filter((e) => !(e.piece_id == null && e.ligne_bancaire_id === id))
      faux.lignes = faux.lignes.map((l) => (l.id === id ? { ...l, statut: 'rapprochee', cotisation_id: args.p_cotisation_id as string } : l))
      faux.ecritures.push(...(args.p_ecritures as Record<string, unknown>[]).map((e, i): EcritureBrouillon => ({
        id: `rpc-${faux.rpcs.length}-${i}`, dossier_id: 'dossier-de-test', piece_id: null, ligne_bancaire_id: id,
        date: ligne.date, compte: e.compte as string, libelle: e.libelle as string, montant: e.montant as number,
        sens: e.sens as 'debit' | 'credit', statut: 'proposee', immobilisation_id: null, vehicule_id: null, declaration_tva_id: null, cotisation_id: null, encaissement_id: null, facture_id: null, ...NON_VALIDEE, created_at: '2026-10-01T10:00:00Z',
      })))
    } else if (nom === 'supprimer_echeance_cotisation') {
      const id = args.p_cotisation_id as string
      const paiement = faux.lignes.find((l) => l.cotisation_id === id)
      if (paiement) {
        faux.ecritures = faux.ecritures.filter((e) => !(e.piece_id == null && e.ligne_bancaire_id === paiement.id))
        faux.lignes = faux.lignes.map((l) => (l.id === paiement.id ? { ...l, statut: 'non_rapprochee', cotisation_id: null } : l))
      }
      faux.cotisations = faux.cotisations.filter((c) => c.id !== id)
    }
    if (faux.retenirLectures) faux.retenue = new Promise<void>((r) => { faux.relacher = r })
    return Promise.resolve({ data: 1, error: null })
  }
  return {
    supabase: {
      rpc: (nom: string, args: Record<string, unknown>) => {
        if (faux.retenirRpc) {
          faux.retenirRpc = false
          return new Promise<void>((r) => { faux.relacherRpc = r }).then(() => executerRpc(nom, args))
        }
        return executerRpc(nom, args)
      },
      from: (table: string) => {
        const c: Record<string, unknown> = {}
        let operation = 'select'
        let debut = 0
        let fin = Number.MAX_SAFE_INTEGER
        // Les filtres qui décident de ce que l'écran voit sont APPLIQUÉS (voir src/test/filtresPostgrest.ts) —
        // sauf le cadrage par dossier, que le jeu d'essai ne renseigne pas. Accepté sans effet, le filtre
        // `.not('cotisation_id', 'is', null)` retiré laisserait ce test vert.
        const predicats: Predicat[] = []
        let valeurMaj: Record<string, unknown> = {}
        let unSeul = false
        Object.assign(c, {
          select: () => c,
          insert: (valeur: unknown) => { operation = 'insert'; faux.insertions.push({ table, valeur }); faux.surInsertion?.(); return c },
          update: (valeur: unknown) => { operation = 'update'; valeurMaj = valeur as Record<string, unknown>; faux.misesAJour.push({ table, valeur }); return c },
          // `.select('id').maybeSingle()` après une mise à jour qui retient sa version : la ligne écrite, ou rien.
          maybeSingle: () => { unSeul = true; return c },
          delete: () => { operation = 'delete'; return c },
          eq: (colonne: string, valeur: unknown) => {
            if (colonne !== 'dossier_id') predicats.push(predicatEq(colonne, valeur))
            return c
          },
          is: (colonne: string, valeur: null) => { predicats.push(predicatIs(colonne, valeur)); return c },
          not: (colonne: string, operateur: string, valeur: unknown) => { predicats.push(predicatNot(colonne, operateur, valeur)); return c },
          order: () => c,
          range: (d: number, f: number) => { debut = d; fin = f; return c },
          then: (suite: (r: { data: unknown[]; error: { message: string } | null; count: number }) => unknown) => {
            if (operation === 'insert') {
              // Composée quand elle PART : une insertion retenue puis libérée répond selon l'état de sa libération.
              const repondre = () => ({ data: [], error: faux.erreurInsertion, count: 0 })
              return (faux.porteInsertion ? faux.porteInsertion.then(repondre) : Promise.resolve(repondre())).then(suite)
            }
            // La mise à jour d'une échéance s'APPLIQUE sous ses filtres de version, et rend ce qu'elle a écrit.
            if (operation === 'update' && table === 'cotisations_declarees') {
              const visees = filtrer(faux.cotisations, predicats)
              faux.cotisations = faux.cotisations.map((x) => (visees.includes(x) ? { ...x, ...valeurMaj } as CotisationDeclaree : x))
              const rendues = visees.map((x) => ({ id: x.id }))
              return Promise.resolve({ data: (unSeul ? rendues[0] ?? null : rendues) as unknown[], error: null, count: 0 }).then(suite)
            }
            // Le rattachement d'un avis s'APPLIQUE sous ses filtres (l'avis tel que lu), ou rend le refus posé par le test.
            if (operation === 'update' && table === 'documents_divers') {
              if (faux.erreurMajDocument) return Promise.resolve({ data: null as unknown as unknown[], error: faux.erreurMajDocument, count: 0 }).then(suite)
              const visees = filtrer(faux.documents, predicats)
              faux.documents = faux.documents.map((x) => (visees.includes(x) ? { ...x, ...valeurMaj } as DocumentDivers : x))
              const rendues = visees.map((x) => ({ id: x.id }))
              return Promise.resolve({ data: (unSeul ? rendues[0] ?? null : rendues) as unknown[], error: null, count: 0 }).then(suite)
            }
            if (operation !== 'select') return Promise.resolve({ data: [], error: null, count: 0 }).then(suite)
            const source: readonly unknown[] =
              table === 'documents_divers' ? faux.documents
              : table === 'cotisations_declarees' ? faux.cotisations
                : table === 'lignes_bancaires' ? faux.lignes
                  : table === 'ecritures_brouillon' ? faux.ecritures
                    : table === 'comptes_bancaires' ? faux.comptes
                      : []
            const toutes = filtrer(source, predicats)
            const rendu = toutes.slice(debut, Math.min(fin + 1, toutes.length, faux.muetApres[table] ?? Infinity))
            // Une lecture retenue est celle de la LISTE (`load` lit tout ensemble : retenir ses échéances la retient entière) ; la
            // relecture du paiement d'une échéance, juste avant chaque écriture (`paiementChangeDepuisLaLecture`), passe.
            return (table === 'cotisations_declarees' ? faux.retenue ?? Promise.resolve() : Promise.resolve())
              .then(() => ({ data: rendu, error: null, count: toutes.length }))
              .then(suite)
          },
        })
        return c
      },
      storage: {
        from: () => ({
          upload: (chemin: string, corps?: Blob) => {
            faux.envois.push(chemin)
            faux.typesEnvoyes.push(corps?.type ?? '(aucun corps)')
            return (faux.porteEnvoi ?? Promise.resolve()).then(() => ({ error: faux.erreurEnvoi }))
          },
          // Comme le stockage : les objets retirés, sous leur nom entier (lib/retraitDuDepot.ts lit cette liste).
          remove: (chemins: string[]) => {
            faux.retraits.push(chemins)
            return Promise.resolve({ data: faux.retraitSansEffet ? [] : chemins.map((name) => ({ name })), error: null })
          },
        }),
      },
    },
  }
})

// Doublés pour ne rien facturer : ce test porte sur l'écran, jamais sur l'OCR.
const apercu = vi.hoisted(() => ({ appels: [] as string[], retenir: [] as (() => void)[] }))
vi.mock('../../lib/apercu', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/apercu')>()),
  ouvrirApercu: (_seau: string, chemin: string) => {
    apercu.appels.push(chemin)
    return new Promise((r) => { apercu.retenir.push(() => r({ ok: true })) })
  },
}))
vi.mock('../../lib/extraction', () => ({
  // La lecture avant le stockage (BOR6, troisième partie) : Textract lit l'avis, et l'erreur d'un bordereau porte son code.
  CODE_D_UN_BORDEREAU_LU: 'bordereau',
  textractPeutLire: () => true,
  pdfTropLourdPourEtreLu: () => faux.pdfTropLourd,
  extractPiece: () => {
    faux.extractions += 1
    if (faux.lectureEchoue) return Promise.reject(Object.assign(new Error('Failed to fetch'), { name: 'TypeError' }))
    if (faux.bordereau) return Promise.reject(Object.assign(new Error('a la forme d’un bordereau'), { code: 'bordereau' }))
    if (faux.numero) return Promise.reject(Object.assign(new Error('porte un numéro de sécurité sociale'), { code: 'numero_de_securite_sociale' }))
    return Promise.resolve({ lecture_cotisation: { echeances: faux.echeancesLues } })
  },
  fichierDejaPresent: () => Promise.resolve(false),
  hashFichier: () => Promise.resolve('empreinte-de-test'),
}))

// Le drapeau du refus d'un numéro de sécurité sociale lu (PATIENT-DOC-Q1 (A)), joué dans ses deux états par un accesseur,
// baissé par défaut (l'état réel) : levé, la consigne du dépôt d'un avis se dit (PATIENT-DOC-Q2 (D)).
// Le drapeau du retrait sur la version lue (COURSES3-Q2, la n° 215, levé le 29/12/2026, 352) forcé BAISSÉ : ces tests gardent
// « Retirer » d'hier éprouvé tant que son code existe ; le drapeau levé se joue dans CotisationsTab.gestes.test.tsx.
vi.mock('../../lib/retraitDUneEcheanceEnBase', async (original) => {
  const module = await original<typeof import('../../lib/retraitDUneEcheanceEnBase')>()
  return { ...module, RETRAIT_D_UNE_ECHEANCE_EN_BASE_PREVU: false }
})
const drapeauDesNumeros = vi.hoisted(() => ({ leve: false }))
vi.mock('../../lib/numerosDeSecuriteSocialeDrapeau', () => ({ get REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE() { return drapeauDesNumeros.leve } }))

// La carte des paramètres des cotisations (COT-DEBUT-Q1 (A)) se joue dans ParametresDesCotisationsDeLOnglet.test.tsx ; ici, son
// montage seul : l'exercice qu'elle reçoit et s'il est validé.
vi.mock('./ParametresDesCotisationsDeLOnglet', () => ({
  default: ({ annee, exerciceValide }: { annee: number; exerciceValide: boolean }) =>
    <p data-testid="parametres-des-cotisations">{`${annee}:${exerciceValide ? 'validé' : 'ouvert'}`}</p>,
}))

// Typés sans `as` : le compilateur confronte le jeu d'essai à la table.
// COTISR-Q3 (A) : l'organisme de l'avis se dit avant de créer ; les jeux d'essai sont de l'Urssaf.
function choisirLOrganismeDeLAvis(organisme = 'urssaf') {
  fireEvent.change(screen.getByLabelText('Organisme de cet avis'), { target: { value: organisme } })
}

function cotisation(o: Partial<CotisationDeclaree> = {}): CotisationDeclaree {
  return {
    id: 'cot-1', dossier_id: 'dossier-de-test', echeance: '2026-03-05',
    montant_appele: 420, montant_verse: null, montant_csg_crds: null,
    previsionnel: false, created_at: '2026-01-05T09:00:00Z', paiement_personnel_le: null, organisme: 'urssaf', ...o,
  }
}

// Le prélèvement de l'Urssaf qui paie l'échéance `cot-1`.
const ligne = (o: Partial<LigneBancaire> = {}): LigneBancaire => ({
  id: 'l-1', dossier_id: 'dossier-de-test', compte_bancaire_id: COMPTE_BANCAIRE_D_ESSAI, date: '2026-03-06', montant: -420,
  libelle: 'PRLV URSSAF', libelle_brut: null, statut: 'rapprochee',
  piece_id: null, cotisation_id: 'cot-1', categorie_id: null, taux_tva: null, prelevement_personnel: false, source_fichier: null,
  emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null,
  created_at: '2026-03-06T09:00:00Z', encaissements_de_factures: false, ...o,
})

const ecriture = (o: Partial<EcritureBrouillon> = {}): EcritureBrouillon => ({
  id: 'e-1', dossier_id: 'dossier-de-test', piece_id: null, ligne_bancaire_id: 'l-1', date: '2026-03-06',
  compte: '646000', libelle: 'PRLV URSSAF', montant: 420, sens: 'debit', statut: 'proposee',
  immobilisation_id: null, vehicule_id: null, declaration_tva_id: null, cotisation_id: null, ...NON_VALIDEE, created_at: '2026-03-06T10:00:00Z', encaissement_id: null, facture_id: null, ...o,
})

// L'écriture juste du prélèvement de 420 € d'une échéance sans CSG-CRDS saisie.
const ecritureJuste = (id = 'l-1', montant = 420, date = '2026-03-06') => [
  ecriture({ id: `${id}-a`, ligne_bancaire_id: id, compte: '646000', sens: 'debit', montant, date }),
  ecriture({ id: `${id}-b`, ligne_bancaire_id: id, compte: '512000', sens: 'credit', montant, date }),
]

// Les exercices validés que la page du dossier fournit (DossierDetail) : aucun par défaut. L'exercice que le cabinet clôt encore
// (JANV-Q3), que la page calcule : l'année en cours à Paris, lue au rendu, sauf mention contraire.
const monter = (mode: ModeComptable = 'tresorerie', valides: readonly number[] = [], exerciceReclame?: number) => render(
  <AvecExercicesValides annees={valides}><CotisationsTab dossierId="dossier-de-test" modele={{ mode, compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }} exerciceReclame={exerciceReclame ?? anneeDe(aujourdHuiAParis())} /></AvecExercicesValides>,
)

beforeEach(() => {
  faux.cotisations = []
  faux.lignes = []
  faux.comptes = [compteBancaireDEssai('dossier-de-test')]
  faux.ecritures = []
  faux.muetApres = {}
  faux.insertions = []
  faux.misesAJour = []
  faux.rpcs = []
  faux.erreurRpc = null
  faux.coupureSurLigne = null
  faux.retenirLectures = false
  faux.relacher = null
  faux.retenue = null
  faux.retenirRpc = false
  faux.relacherRpc = null
  faux.echeancesLues = []
  faux.lectureEchoue = false
  faux.pdfTropLourd = false
  faux.porteInsertion = null
  faux.erreurInsertion = null
  faux.retraits = []
  faux.retraitSansEffet = false
  faux.envois = []
  faux.typesEnvoyes = []
  faux.porteEnvoi = null
  faux.erreurEnvoi = null
  faux.extractions = 0
  faux.bordereau = false
  faux.numero = false
  faux.documents = []
  faux.erreurMajDocument = null
  faux.surInsertion = null
})

afterEach(() => {
  vi.restoreAllMocks()
  // Une porte laissée par un test qui échoue ne doit pas faire échouer les suivants.
  faux.porteInsertion = null
  faux.porteEnvoi = null
})

async function cliquerRetirer() {
  const bouton = await screen.findByRole('button', { name: 'Retirer' })
  await act(async () => { bouton.click() })
}

describe('CotisationsTab — retirer une échéance dit ce que ça défait, et passe par la base', () => {
  it('nomme le prélèvement qui la paie, dont l’écriture part avec elle', async () => {
    faux.cotisations = [cotisation()]
    faux.lignes = [ligne()]
    faux.ecritures = ecritureJuste()
    let message = ''
    vi.spyOn(window, 'confirm').mockImplementation((m?: string) => { message = m ?? ''; return false })
    monter()

    await screen.findByText('Écrite')
    await cliquerRetirer()

    expect(message).toMatch(/^Retirer l’échéance du \d{2}\/\d{2}\/\d{4} \([\d\s,]+€ appelés\) \?\n\nLe prélèvement du 06\/03\/2026 \(420,00\s€\) qui la paie redevient à traiter, et son écriture est retirée du brouillon\.$/)
    // Annulé : rien ne part.
    expect(faux.rpcs).toEqual([])
  })

  // scen-cotisations-annee#1, sql-echeances#1 (relecture du 01/01/2027) : l'avis rattaché redevient libre (`on delete set null`),
  // ce que la 215 dit nommé par la confirmation ; seule la réunion le nommait.
  it('nomme l’avis rattaché, qui redevient non rattaché ; sans avis, rien n’en est dit', async () => {
    faux.cotisations = [cotisation()]
    faux.documents = [{
      id: 'doc-1', dossier_id: 'dossier-de-test', sous_dossier_id: null, storage_path: 'dossier-de-test/documents/avis.pdf',
      storage_hash: 'h', nom_fichier: 'appel-2026.pdf', categorie: 'cotisation', attached_to_cotisation_id: 'cot-1',
      created_at: '2026-03-01T09:00:00Z',
    }]
    let message = ''
    vi.spyOn(window, 'confirm').mockImplementation((m?: string) => { message = m ?? ''; return false })
    monter()
    await cliquerRetirer()
    expect(message).toMatch(/Aucun mouvement bancaire ne la paie\. Son avis « appel-2026\.pdf » redevient non rattaché\.$/)
    expect(faux.rpcs).toEqual([])

    cleanup()
    faux.documents = []
    monter()
    await cliquerRetirer()
    expect(message).not.toContain('Son avis')
  })

  // jour-15#1 : l'avis reclassé dans Documents (en « autre ») reste rattaché, et l'onglet ne lisait que les documents de la catégorie
  // « cotisation » ; sur des documents lus en partie, la confirmation partait sans l'avis, sans le dire.
  it('nomme l’avis rattaché reclassé dans une autre catégorie, et dit des avis lus en partie qu’ils ne le sont pas en entier', async () => {
    faux.cotisations = [cotisation()]
    faux.documents = [{
      id: 'doc-1', dossier_id: 'dossier-de-test', sous_dossier_id: null, storage_path: 'dossier-de-test/documents/avis.pdf',
      storage_hash: 'h', nom_fichier: 'appel-2026.pdf', categorie: 'autre', attached_to_cotisation_id: 'cot-1',
      created_at: '2026-03-01T09:00:00Z',
    }]
    let message = ''
    vi.spyOn(window, 'confirm').mockImplementation((m?: string) => { message = m ?? ''; return false })
    monter()
    await cliquerRetirer()
    expect(message).toMatch(/Son avis « appel-2026\.pdf » redevient non rattaché\.$/)

    cleanup()
    faux.documents = [{ ...faux.documents[0], categorie: 'cotisation' }]
    faux.muetApres.documents_divers = 0
    monter()
    await cliquerRetirer()
    expect(message).toMatch(/Les avis rattachés n’ont pas été lus en entier : si un avis est rattaché à cette échéance, il redevient non rattaché\.$/)
    expect(faux.rpcs).toEqual([])
  })

  it('dit qu’aucun mouvement ne la paie, quand le relevé est lu en entier', async () => {
    faux.cotisations = [cotisation()]
    let message = ''
    vi.spyOn(window, 'confirm').mockImplementation((m?: string) => { message = m ?? ''; return false })
    monter()

    await cliquerRetirer()
    expect(message).toContain('Aucun mouvement bancaire ne la paie.')
  })

  it('ne l’affirme pas sur un relevé lu en partie', async () => {
    // Le prélèvement existe, la lecture n'en rend rien : l'écran ne sait pas, et le dit au conditionnel.
    faux.cotisations = [cotisation()]
    faux.lignes = [ligne()]
    faux.muetApres.lignes_bancaires = 0
    let message = ''
    vi.spyOn(window, 'confirm').mockImplementation((m?: string) => { message = m ?? ''; return false })
    monter()

    await cliquerRetirer()
    expect(message).toContain('Si un mouvement bancaire la paie, il redevient à traiter, et son écriture est retirée du brouillon.')
    expect(message).not.toContain('Aucun mouvement')
  })

  it('retire par la base quand on confirme — jamais par une suppression directe', async () => {
    // Le garde symétrique : sans lui, « la confirmation nomme ce qu'on perd » serait satisfait par un
    // bouton qui ne retire JAMAIS. Et une suppression directe laisserait le prélèvement « rapproché » sans
    // plus rien qui le justifie, avec son écriture au brouillon.
    faux.cotisations = [cotisation()]
    faux.lignes = [ligne()]
    faux.ecritures = ecritureJuste()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()

    await screen.findByText('Écrite')
    await cliquerRetirer()

    expect(faux.rpcs).toEqual([{ nom: 'supprimer_echeance_cotisation', args: { p_cotisation_id: 'cot-1' } }])
    await screen.findByText("Aucune échéance enregistrée pour l'instant.")
    expect(faux.ecritures).toEqual([])
  })

  it('deux clics rapprochés sur « Retirer » ne retirent qu’une fois', async () => {
    // Le bouton se grise sur un état React, donc au rendu SUIVANT : deux clics du même rendu entrent tous
    // deux dans le gestionnaire. C'est le verrou qui arrête le second.
    faux.cotisations = [cotisation()]
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()

    const bouton = await screen.findByRole('button', { name: 'Retirer' })
    await act(async () => { bouton.click(); bouton.click() })
    expect(faux.rpcs.filter((r) => r.nom === 'supprimer_echeance_cotisation')).toHaveLength(1)
  })

  it('dit le refus de la base au lieu de se taire', async () => {
    faux.cotisations = [cotisation()]
    faux.erreurRpc = 'L\'écriture du mouvement qui paie cette échéance est validée : l\'échéance ne se supprime plus.'
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()

    await cliquerRetirer()
    await screen.findByText(/L’échéance n’a pas pu être retirée : L'écriture du mouvement qui paie cette échéance est validée/)
  })
})

describe('CotisationsTab — la colonne Paiement', () => {
  it('dit le prélèvement qui paie l’échéance, et que son écriture est au brouillon', async () => {
    faux.cotisations = [cotisation()]
    faux.lignes = [ligne()]
    faux.ecritures = ecritureJuste()
    monter()

    await screen.findByText('Prélevée le 06/03/2026')
    expect(screen.getByText('Écrite')).toBeTruthy()
    expect(screen.queryByText(/dont l’écriture manque/)).toBeNull()
  })

  it('« Sans écriture » sur un rapprochement d’avant, « À réécrire » sur une écriture qui ne suit plus', async () => {
    faux.cotisations = [
      cotisation({ id: 'cot-1' }),
      cotisation({ id: 'cot-2', echeance: '2026-04-05', montant_csg_crds: 40 }),
    ]
    faux.lignes = [ligne({ id: 'l-1' }), ligne({ id: 'l-2', cotisation_id: 'cot-2', date: '2026-04-06' })]
    // L'écriture du second est d'avant la saisie de sa CSG-CRDS : tout au 646000.
    faux.ecritures = ecritureJuste('l-2', 420, '2026-04-06')
    monter()

    await screen.findByText('Sans écriture')
    expect(screen.getByText('À réécrire')).toBeTruthy()
    expect(screen.getByText('2 échéances payées dont l’écriture manque ou n’est plus à jour')).toBeTruthy()
  })

  it('« Ne s’écrit pas » sur un encaissement rapproché d’un appel, avec sa raison, et hors du lot', async () => {
    faux.cotisations = [cotisation()]
    faux.lignes = [ligne({ montant: 420 })]
    monter()

    await screen.findByText('Ne s’écrit pas')
    expect(screen.getByText(/Ce mouvement est un encaissement : il ne paie pas un appel de cotisation\./)).toBeTruthy()
    expect(screen.getByText('Remboursée le 06/03/2026')).toBeTruthy()
    // Il n'est pas à écrire : « Écrire » échouerait.
    expect(screen.queryByRole('button', { name: /^Écrire/ })).toBeNull()
    // Et il ne paie rien : le versé ne le reprend pas.
    expect(screen.queryByText('(relevé)')).toBeNull()
  })

  it('ne dit rien du paiement sur un relevé lu en partie', async () => {
    faux.cotisations = [cotisation()]
    faux.lignes = [ligne()]
    faux.muetApres.lignes_bancaires = 0
    monter()

    await screen.findByRole('button', { name: 'Retirer' })
    expect(screen.queryByText(/Prélevée le/)).toBeNull()
    expect(screen.queryByText('Sans écriture')).toBeNull()
  })

  it('sur un relevé lu en partie, un paiement LU ne se dit pas non plus, et l’écriture se suspend', async () => {
    // La lecture rend le prélèvement de la première échéance et s'arrête avant celui de la seconde : ce
    // qu'on a lu peut être juste, mais ce qu'on n'a pas lu paraîtrait impayé. On ne dit rien du paiement,
    // on n'écrit rien, et le bandeau dit pourquoi.
    faux.cotisations = [cotisation({ id: 'cot-1' }), cotisation({ id: 'cot-2', echeance: '2026-04-05' })]
    faux.lignes = [ligne({ id: 'l-1' }), ligne({ id: 'l-2', cotisation_id: 'cot-2', date: '2026-04-06' })]
    faux.muetApres.lignes_bancaires = 1
    monter()

    const bouton = await screen.findByRole('button', { name: 'Écrire cette échéance' })
    expect(screen.queryByText(/Prélevée le/)).toBeNull()
    expect(screen.getByText(/Les cotisations, leurs justificatifs et leurs paiements n'ont pas pu être lus en entier/)).toBeTruthy()
    expect(bouton.hasAttribute('disabled')).toBe(true)
    expect(screen.getByText(/Suspendu : la lecture est partielle/)).toBeTruthy()
    await act(async () => { bouton.click() })
    expect(faux.rpcs).toEqual([])
  })

  it('ne lit que les mouvements rapprochés d’une échéance', async () => {
    // Un mouvement rapproché d'une PIÈCE n'est pas un paiement d'échéance : le filtre de la lecture
    // l'écarte. Accepté sans effet, il ferait paraître l'échéance payée.
    faux.cotisations = [cotisation()]
    faux.lignes = [ligne({ id: 'piece', cotisation_id: null, piece_id: 'p-1' })]
    monter()

    await screen.findByRole('button', { name: 'Retirer' })
    expect(screen.queryByText(/Prélevée le/)).toBeNull()
  })

  it('la recherche trouve une échéance par la date de son prélèvement', async () => {
    faux.cotisations = [cotisation({ id: 'cot-1' }), cotisation({ id: 'cot-2', echeance: '2026-04-05' })]
    faux.lignes = [ligne({ id: 'l-1' }), ligne({ id: 'l-2', cotisation_id: 'cot-2', date: '2026-04-09' })]
    faux.ecritures = [...ecritureJuste('l-1'), ...ecritureJuste('l-2', 420, '2026-04-09')]
    monter()

    await screen.findByText('Prélevée le 09/04/2026')
    const champ = screen.getByRole('searchbox', { name: 'Rechercher une échéance, un montant…' })
    await act(async () => { fireEvent.change(champ, { target: { value: '09/04/2026' } }) })
    expect(screen.getByText('Prélevée le 09/04/2026')).toBeTruthy()
    expect(screen.queryByText('Prélevée le 06/03/2026')).toBeNull()
  })

  it('le versé est celui du relevé quand rien n’est saisi, et le total le compte', async () => {
    faux.cotisations = [
      cotisation({ id: 'cot-1', montant_verse: null }),
      cotisation({ id: 'cot-2', echeance: '2026-04-05', montant_verse: 400 }),
    ]
    faux.lignes = [ligne({ id: 'l-1', montant: -418.5 })]
    faux.ecritures = ecritureJuste('l-1', 418.5)
    monter()

    await screen.findByText('(relevé)')
    // Total versé : 418,50 (relevé) + 400 (saisi) ; reste : 840 − 818,50.
    const valeur = (libelle: string) => screen.getByText(libelle).parentElement?.querySelector('strong')?.textContent
    expect(valeur('Total versé')).toMatch(/^818,50\s€$/)
    expect(valeur('Reste à verser')).toMatch(/^21,50\s€$/)
  })
})

describe('CotisationsTab — écrire les échéances payées', () => {
  it('écrit celles qui n’ont pas leur écriture, en trésorerie avec la CSG-CRDS au 108000', async () => {
    faux.cotisations = [
      cotisation({ id: 'cot-1', montant_csg_crds: 40.5 }),
      cotisation({ id: 'cot-2', echeance: '2026-04-05' }),
    ]
    faux.lignes = [ligne({ id: 'l-1' }), ligne({ id: 'l-2', cotisation_id: 'cot-2', date: '2026-04-06' })]
    faux.ecritures = ecritureJuste('l-2', 420, '2026-04-06')
    monter()

    await screen.findByText('1 échéance payée dont l’écriture manque ou n’est plus à jour')
    expect(screen.getByText(/Le bouton écrit chacune au compte 646000, sa CSG-CRDS au 108000, face à\s+la banque\./)).toBeTruthy()
    await act(async () => { screen.getByRole('button', { name: 'Écrire cette échéance' }).click() })

    expect(faux.rpcs).toEqual([{
      nom: 'rapprocher_cotisation',
      args: {
        p_ligne_bancaire_id: 'l-1',
        p_cotisation_id: 'cot-1',
        p_ecritures: [
          { compte: '512000', sens: 'credit', montant: 420, libelle: 'PRLV URSSAF' },
          { compte: '646000', sens: 'debit', montant: 379.5, libelle: 'PRLV URSSAF' },
          { compte: '108000', sens: 'debit', montant: 40.5, libelle: 'PRLV URSSAF' },
        ],
      },
    }])
    // Relue, la liste n'en porte plus : la carte disparaît, et les deux échéances sont écrites.
    await waitFor(() => expect(screen.queryByText(/dont l’écriture manque/)).toBeNull())
    expect(screen.getAllByText('Écrite')).toHaveLength(2)
  })

  it('en engagement, la CSG-CRDS reste au 646000', async () => {
    faux.cotisations = [cotisation({ montant_csg_crds: 40.5 })]
    faux.lignes = [ligne()]
    monter('engagement')

    const bouton = await screen.findByRole('button', { name: 'Écrire cette échéance' })
    // La carte dit ce que le bouton écrit : rien au 108000 dans ce modèle.
    expect(screen.getByText(/Le bouton écrit chacune au compte 646000, face à\s+la banque\./)).toBeTruthy()
    expect(screen.queryByText(/sa CSG-CRDS au 108000/)).toBeNull()
    await act(async () => { bouton.click() })
    expect(faux.rpcs[0].args.p_ecritures).toEqual([
      { compte: '512000', sens: 'credit', montant: 420, libelle: 'PRLV URSSAF' },
      { compte: '646000', sens: 'debit', montant: 420, libelle: 'PRLV URSSAF' },
    ])
  })

  it('un échec n’interrompt pas le lot, et se dit', async () => {
    faux.cotisations = [cotisation({ id: 'cot-1' }), cotisation({ id: 'cot-2', echeance: '2026-04-05' })]
    faux.lignes = [ligne({ id: 'l-1' }), ligne({ id: 'l-2', cotisation_id: 'cot-2', date: '2026-04-06' })]
    faux.erreurRpc = 'L\'écriture de ce mouvement est validée : elle ne se remplace plus.'
    let alerte = ''
    vi.spyOn(window, 'alert').mockImplementation((m?: string) => { alerte = m ?? '' })
    monter()

    const bouton = await screen.findByRole('button', { name: 'Écrire les 2' })
    await act(async () => { bouton.click() })
    expect(faux.rpcs.map((r) => r.args.p_ligne_bancaire_id)).toEqual(['l-1', 'l-2'])
    expect(alerte).toBe('0 échéance écrite sur 2. 2 n’ont pas pu l’être : L\'écriture de ce mouvement est validée : elle ne se remplace plus.')
  })

  it('suspend l’écriture quand les écritures ne sont lues qu’en partie', async () => {
    faux.cotisations = [cotisation()]
    faux.lignes = [ligne()]
    // L'écriture existe ; lue en partie, elle manque, et l'échéance PARAÎT sans écriture.
    faux.ecritures = ecritureJuste()
    faux.muetApres.ecritures_brouillon = 0
    monter()

    const bouton = await screen.findByRole('button', { name: 'Écrire cette échéance' })
    expect(bouton.hasAttribute('disabled')).toBe(true)
    expect(screen.getByText(/Suspendu : la lecture est partielle/)).toBeTruthy()
    // La colonne ne l'affirme pas non plus, et le bandeau dit lesquelles n'ont pas été lues.
    expect(screen.queryByText('Sans écriture')).toBeNull()
    expect(screen.getByText(/Les écritures des échéances payées n'ont pas pu être lues en entier/)).toBeTruthy()
    await act(async () => { bouton.click() })
    expect(faux.rpcs).toEqual([])
  })

  it('suspend l’écriture quand les échéances ne sont lues qu’en partie', async () => {
    faux.cotisations = [cotisation({ id: 'cot-1' }), cotisation({ id: 'cot-2', echeance: '2026-04-05' })]
    faux.lignes = [ligne({ id: 'l-1' }), ligne({ id: 'l-2', cotisation_id: 'cot-2', date: '2026-04-06' })]
    faux.muetApres.cotisations_declarees = 1
    monter()

    const bouton = await screen.findByRole('button', { name: 'Écrire cette échéance' })
    expect(bouton.hasAttribute('disabled')).toBe(true)
    await act(async () => { bouton.click() })
    expect(faux.rpcs).toEqual([])
  })

  it('se tait quand chaque échéance payée a son écriture', async () => {
    // Garde SYMÉTRIQUE : sans lui, « la carte montre les échéances à écrire » serait satisfait par une
    // carte toujours affichée.
    faux.cotisations = [cotisation()]
    faux.lignes = [ligne()]
    faux.ecritures = ecritureJuste()
    monter()

    await screen.findByText('Écrite')
    expect(screen.queryByText(/dont l’écriture manque/)).toBeNull()
    expect(screen.queryByRole('button', { name: /^Écrire/ })).toBeNull()
  })

  it('trois clics rapprochés n’écrivent qu’une fois, et le verrou tient pendant la relecture', async () => {
    faux.cotisations = [cotisation({ id: 'cot-1' }), cotisation({ id: 'cot-2', echeance: '2026-04-05' })]
    faux.lignes = [ligne({ id: 'l-1' }), ligne({ id: 'l-2', cotisation_id: 'cot-2', date: '2026-04-06' })]
    monter()
    const bouton = await screen.findByRole('button', { name: 'Écrire les 2' })

    faux.retenirLectures = true
    await act(async () => { bouton.click(); bouton.click(); bouton.click() })
    await waitFor(() => expect(faux.relacher).not.toBeNull())
    // Un lot, pas trois : deux échéances, deux appels.
    expect(faux.rpcs.map((r) => r.args.p_ligne_bancaire_id)).toEqual(['l-1', 'l-2'])
    // La relecture n'est pas revenue : le bouton reste grisé, et un clic de plus ne relance rien.
    expect(screen.getByRole('button', { name: 'Écriture…' }).hasAttribute('disabled')).toBe(true)
    await act(async () => { screen.getByRole('button', { name: 'Écriture…' }).click() })
    expect(faux.rpcs).toHaveLength(2)

    faux.retenirLectures = false
    await act(async () => { faux.relacher?.(); faux.retenue = null })
    await waitFor(() => expect(screen.queryByText(/dont l’écriture manque/)).toBeNull())
  })

  it('« Retirer » attend la fin du lot : retirée pendant, une échéance serait réécrite par le lot', async () => {
    faux.cotisations = [cotisation({ id: 'cot-1' }), cotisation({ id: 'cot-2', echeance: '2026-04-05' })]
    faux.lignes = [ligne({ id: 'l-1' }), ligne({ id: 'l-2', cotisation_id: 'cot-2', date: '2026-04-06' })]
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()
    const bouton = await screen.findByRole('button', { name: 'Écrire les 2' })

    faux.retenirRpc = true
    await act(async () => { bouton.click() })
    const retirer = screen.getAllByRole('button', { name: 'Retirer' })
    expect(retirer.every((b) => b.hasAttribute('disabled'))).toBe(true)
    await act(async () => { retirer[0].click() })
    expect(confirmation).not.toHaveBeenCalled()

    await act(async () => { faux.relacherRpc?.() })
    await waitFor(() => expect(screen.queryByText(/dont l’écriture manque/)).toBeNull())
    expect(faux.rpcs.map((r) => r.nom)).toEqual(['rapprocher_cotisation', 'rapprocher_cotisation'])
  })
})

// UNE LECTURE PARTIELLE NE COMMANDE PAS D'ÉCRITURE. La création d'un échéancier lu sur un avis d'appel
// écarte les échéances déjà enregistrées — celles qu'on a LUES. Sur une liste tronquée, une échéance
// déjà créée l'était une seconde fois, et la cotisation comptait double dans la 2035 (case BK).
describe('CotisationsTab — créer l’échéancier lu sur un avis d’appel', () => {
  async function deposerAvis() {
    faux.echeancesLues = [
      { date: '2026-03-05', montant: 420, previsionnel: false },
      { date: '2026-04-05', montant: 420, previsionnel: false },
    ]
    monter()
    const champ = document.querySelector('input[type=file][accept=".pdf,.jpg,.jpeg,.png"]') as HTMLInputElement
    await screen.findByText(/Ajouter une échéance/)
    const fichier = new File(['%PDF'], 'avis-urssaf.pdf', { type: 'application/pdf' })
    await act(async () => { fireEvent.change(champ, { target: { files: [fichier] } }) })
    const creer = await screen.findByRole('button', { name: /Créer 2 échéances/ })
    choisirLOrganismeDeLAvis()
    return creer
  }

  it('se suspend sur des échéances lues à moitié, et ne crée rien', async () => {
    faux.cotisations = [cotisation({ id: 'cot-1', echeance: '2026-03-05' })]
    // L'échéance du 05/03 est en base, mais la lecture n'en rend rien : elle paraîtrait nouvelle.
    faux.muetApres.cotisations_declarees = 0
    const bouton = await deposerAvis()

    expect(bouton.hasAttribute('disabled')).toBe(true)
    expect(screen.getByText(/Création suspendue/)).toBeTruthy()
    await act(async () => { bouton.click() })
    expect(faux.insertions.filter((i) => i.table === 'cotisations_declarees')).toHaveLength(0)
  })

  // LA SŒUR DE LA LECTURE TRONQUÉE : LA LECTURE PAS ENCORE REVENUE. Pendant la lecture de l'onglet, `cotisations` est
  // vide : toutes les échéances lues sur l'avis paraissaient nouvelles, et celle du 05/03, déjà en base, l'était une
  // seconde fois. La création attend la fin de la lecture, le dit, puis ne crée que celle qui manque.
  it('attend la fin de la lecture des échéances, le dit, puis ne crée que celle qui manque', async () => {
    faux.cotisations = [cotisation({ id: 'cot-1', echeance: '2026-03-05' })]
    faux.retenue = new Promise<void>((r) => { faux.relacher = r })
    const bouton = await deposerAvis()

    expect(screen.getByText(/Les échéances du dossier sont en cours de lecture : la création attend la fin de la lecture/)).toBeTruthy()
    expect(bouton.hasAttribute('disabled')).toBe(true)
    await act(async () => { bouton.click() })
    expect(faux.insertions.filter((i) => i.table === 'cotisations_declarees')).toHaveLength(0)

    await act(async () => { faux.retenue = null; faux.relacher!() })
    await waitFor(() => expect(screen.queryByText(/en cours de lecture/)).toBeNull())
    await act(async () => { screen.getByRole('button', { name: /Créer 2 échéances/ }).click() })
    expect(faux.insertions.filter((i) => i.table === 'cotisations_declarees')).toEqual([
      { table: 'cotisations_declarees', valeur: [expect.objectContaining({ echeance: '2026-04-05' })] },
    ])
  })

  // Et la RELECTURE : l'échéance du 05/04 saisie à la main pendant que l'échéancier attend, la liste lue d'avant ne la
  // porte pas encore — la créer depuis l'avis en ferait un doublon. La création attend aussi la relecture.
  it('attend aussi la relecture qui suit une échéance saisie à la main', async () => {
    // Une échéance déjà au dossier, hors de l'avis : la liste lue n'est pas vide — la relecture ne se confond pas avec la
    // première lecture.
    faux.cotisations = [cotisation({ id: 'cot-0', echeance: '2026-01-05' })]
    const bouton = await deposerAvis()
    await waitFor(() => expect(bouton.hasAttribute('disabled')).toBe(false))
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Échéance'), { target: { value: '2026-04-05' } })
      fireEvent.change(screen.getByLabelText('Montant appelé'), { target: { value: '420' } })
    })
    // Le serveur l'a écrite ; sa relecture est retenue.
    faux.cotisations = [...faux.cotisations, cotisation({ id: 'cot-2', echeance: '2026-04-05' })]
    faux.retenue = new Promise<void>((r) => { faux.relacher = r })
    await act(async () => { screen.getByRole('button', { name: 'Ajouter' }).click() })

    const creer = screen.getByRole('button', { name: /Créer 2 échéances/ })
    expect(creer.hasAttribute('disabled')).toBe(true)
    expect(screen.getByText(/Les échéances du dossier sont en cours de lecture/)).toBeTruthy()
    await act(async () => { creer.click() })
    expect(faux.insertions.filter((i) => i.table === 'cotisations_declarees')).toHaveLength(1)

    await act(async () => { faux.retenue = null; faux.relacher!() })
    await waitFor(() => expect(screen.queryByText(/en cours de lecture/)).toBeNull())
    await act(async () => { screen.getByRole('button', { name: /Créer 2 échéances/ }).click() })
    expect(faux.insertions.filter((i) => i.table === 'cotisations_declarees').at(-1)).toEqual(
      { table: 'cotisations_declarees', valeur: [expect.objectContaining({ echeance: '2026-03-05' })] },
    )
  })

  it('crée, sur une lecture complète, la seule échéance qui manque', async () => {
    // Le garde symétrique : sans lui, « la création se suspend » serait satisfait par un bouton qui
    // ne crée JAMAIS.
    faux.cotisations = [cotisation({ id: 'cot-1', echeance: '2026-03-05' })]
    const bouton = await deposerAvis()
    expect(screen.queryByText(/Création suspendue/)).toBeNull()
    vi.spyOn(window, 'alert').mockImplementation(() => {})
    await act(async () => { bouton.click() })

    const creees = faux.insertions.filter((i) => i.table === 'cotisations_declarees')
    expect(creees).toHaveLength(1)
    expect(creees[0].valeur).toEqual([expect.objectContaining({ echeance: '2026-04-05', montant_appele: 420 })])
  })

  it("trois clics rapprochés ne créent l'échéancier qu'une fois", async () => {
    faux.cotisations = [cotisation({ id: 'cot-1', echeance: '2026-03-05' })]
    const bouton = await deposerAvis()
    vi.spyOn(window, 'alert').mockImplementation(() => {})
    await act(async () => { bouton.click(); bouton.click(); bouton.click() })

    expect(faux.insertions.filter((i) => i.table === 'cotisations_declarees')).toHaveLength(1)
  })

  // DEUX ONGLETS (24/12/2026, lib/relectureAvantDEcrire.ts) : le même avis déposé dans deux onglets, chacun sur SA lecture. Le
  // premier crée l'échéancier ; le second, resté sur une liste où rien n'existe, créait de nouveau les deux échéances — chaque
  // cotisation deux fois en BT et BK. Relue juste avant de créer, la liste a changé : rien ne part, l'écran le dit et se relit, et
  // l'avis ne propose plus rien de nouveau.
  it('ne crée rien quand un autre onglet a créé le même échéancier depuis la lecture, le dit, et se relit', async () => {
    const bouton = await deposerAvis()
    await waitFor(() => expect(bouton.hasAttribute('disabled')).toBe(false))
    // L'autre onglet a créé les deux échéances de l'avis depuis la lecture de celui-ci.
    faux.cotisations = [
      cotisation({ id: 'cot-a', echeance: '2026-03-05' }),
      cotisation({ id: 'cot-b', echeance: '2026-04-05' }),
    ]
    vi.spyOn(window, 'alert').mockImplementation(() => {})
    await act(async () => { bouton.click() })

    expect(faux.insertions.filter((i) => i.table === 'cotisations_declarees')).toHaveLength(0)
    expect(await screen.findByText(/Les échéances de ce dossier ont changé depuis la lecture de cet écran/)).toBeTruthy()
    // Relue, la liste porte les deux échéances : un second clic n'en crée aucune.
    await act(async () => { screen.getByRole('button', { name: /Créer 2 échéances/ }).click() })
    expect(faux.insertions.filter((i) => i.table === 'cotisations_declarees')).toHaveLength(0)
  })

  it('ne crée rien sur une relecture partielle des échéances', async () => {
    const bouton = await deposerAvis()
    await waitFor(() => expect(bouton.hasAttribute('disabled')).toBe(false))
    faux.cotisations = [cotisation({ id: 'cot-a', echeance: '2026-03-05' })]
    faux.muetApres.cotisations_declarees = 0
    await act(async () => { bouton.click() })

    expect(faux.insertions.filter((i) => i.table === 'cotisations_declarees')).toHaveLength(0)
    expect(screen.getByText(/n’ont pas pu être relues avant de créer celles de l’avis/)).toBeTruthy()
  })
})

// UN EXERCICE VALIDÉ FIGE SES ÉCHÉANCES (ligne 26.6, étape d). Une échéance compte à la date du mouvement qui la paie,
// sinon à son échéance, et c'est cette date qui dit si elle appartient à un exercice validé (`garder_cotisation_valide`).
// Figée, elle ne se supprime plus et ne s'écrit plus ; et une échéance ne s'ajoute plus dans un exercice validé. L'écran le
// dit avant le clic, avec les mots de la base.
describe('CotisationsTab — ce qu’un exercice validé a figé', () => {
  const validee = (e: EcritureBrouillon): EcritureBrouillon => ({ ...e, statut: 'validee', valide_le: '2026-03-01T10:00:00Z' })
  const ligneDe = (texte: string) => screen.getByText(texte).closest('tr')!

  it('une échéance payée dans un exercice validé ne se retire plus, et sa ligne le dit', async () => {
    faux.cotisations = [cotisation({ echeance: '2025-12-05' })]
    faux.lignes = [ligne({ date: '2025-12-06' })]
    faux.ecritures = ecritureJuste('l-1', 420, '2025-12-06').map(validee)
    monter('tresorerie', [2025])

    await screen.findByText('Prélevée le 06/12/2025')
    expect(screen.queryByRole('button', { name: 'Retirer' })).toBeNull()
    expect(screen.getByTitle('L\'exercice 2025 est validé : cette échéance ne se supprime plus.').textContent).toBe('Figée')
    expect(screen.getByText('Écrite')).toBeTruthy()
  })

  // Une échéance de décembre prélevée en janvier compte au prélèvement : son exercice est le suivant, ouvert. Juger sur
  // la date de l'échéance la figerait à tort ; une échéance que rien ne paie, elle, se juge à son échéance.
  it('se juge à la date du prélèvement qui la paie, sinon à son échéance', async () => {
    faux.cotisations = [cotisation({ id: 'cot-1', echeance: '2025-12-28' }), cotisation({ id: 'cot-2', echeance: '2025-12-20' })]
    faux.lignes = [ligne({ id: 'l-1', cotisation_id: 'cot-1', date: '2026-01-05' })]
    faux.ecritures = ecritureJuste('l-1', 420, '2026-01-05')
    monter('tresorerie', [2025])

    await screen.findByText('Prélevée le 05/01/2026')
    // Non figée (son prélèvement est de 2026), mais le retrait la défait de son prélèvement avant de la supprimer, à sa
    // propre date, dans l'exercice validé : la base le refuse (23514, éprouvé sur une réplique le 02/12/2026, COTIS-R2).
    expect(ligneDe('28/12/2025').textContent).not.toContain('Figée')
    expect(ligneDe('28/12/2025').querySelector('button.btn-danger')).toBeNull()
    expect(ligneDe('28/12/2025').textContent).toContain('cette échéance ne se supprime plus')
    expect(ligneDe('20/12/2025').querySelector('button')).toBeNull()
    expect(ligneDe('20/12/2025').textContent).toContain('Figée')
  })

  it('une échéance payée d’un exercice validé sans écriture se dit, sans être proposée à l’écriture', async () => {
    faux.cotisations = [cotisation({ id: 'cot-1', echeance: '2025-11-05' }), cotisation({ id: 'cot-2', echeance: '2026-04-05' })]
    faux.lignes = [ligne({ id: 'l-1', cotisation_id: 'cot-1', date: '2025-11-06' }), ligne({ id: 'l-2', cotisation_id: 'cot-2', date: '2026-04-06' })]
    monter('tresorerie', [2025])

    await screen.findByText('1 échéance payée dont l’écriture manque ou n’est plus à jour')
    const figee = screen.getByTitle('L\'exercice 2025 est validé : aucune écriture ne s’y passe plus.')
    expect(figee.textContent).toBe('Sans écriture')
    expect(figee.className).not.toContain('badge')
    await act(async () => { screen.getByRole('button', { name: 'Écrire cette échéance' }).click() })
    expect(faux.rpcs.map((r) => r.args.p_ligne_bancaire_id)).toEqual(['l-2'])
  })

  // Le refus est un fait, et il se montre même figé — sans le conseil d'un geste que la base refuserait, et jamais en
  // « Écrite » : lu avec la frontière, le refus disparaîtrait, et l'échéance sans écriture passerait pour écrite.
  it('un rapprochement refusé d’un exercice validé se dit, sans conseiller de l’annuler', async () => {
    faux.cotisations = [cotisation({ echeance: '2025-12-05' })]
    faux.lignes = [ligne({ date: '2025-12-06', montant: 420 })]
    monter('tresorerie', [2025])

    await screen.findByText('Remboursée le 06/12/2025')
    const refus = screen.getByText('Ne s’écrit pas')
    expect(refus.className).not.toContain('badge')
    expect(refus.getAttribute('title')).toMatch(/encaissement/)
    expect(screen.queryByText(/Annulez ce rapprochement/)).toBeNull()
    expect(screen.queryByText('Écrite')).toBeNull()
  })

  // Une prévisionnelle d'un exercice ouvert, prélevée dans un exercice validé, se juge à son prélèvement : figée, le
  // document qui la confirme ne change plus son montant — et l'alerte ne la dit pas « déjà à jour ».
  it('une prévisionnelle figée par son prélèvement ne prend pas le montant du document, et l’alerte le dit', async () => {
    faux.cotisations = [cotisation({ echeance: '2026-01-05', previsionnel: true })]
    faux.lignes = [ligne({ date: '2025-12-30' })]
    faux.echeancesLues = [{ date: '2026-01-05', montant: 450, previsionnel: false }]
    monter('tresorerie', [2025])
    await screen.findByText('Prélevée le 30/12/2025')
    const champ = document.querySelector('input[type=file][accept=".pdf,.jpg,.jpeg,.png"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File(['%PDF'], 'avis.pdf', { type: 'application/pdf' })] } }) })

    const bouton = await screen.findByRole('button', { name: 'Créer 1 échéance' })
    choisirLOrganismeDeLAvis()
    let alerte = ''
    vi.spyOn(window, 'alert').mockImplementation((m?: string) => { alerte = m ?? '' })
    await act(async () => { bouton.click() })

    expect(faux.misesAJour.filter((m) => m.table === 'cotisations_declarees')).toEqual([])
    expect(alerte).toBe('0 échéance prise en compte, 1 d’un exercice validé (ignorée) : une échéance ne s’y ajoute plus.')
  })

  // Le garde symétrique : la même prévisionnelle, prélevée dans un exercice ouvert, prend le montant du document.
  it('une prévisionnelle d’un exercice ouvert prend le montant du document', async () => {
    faux.cotisations = [cotisation({ echeance: '2026-01-05', previsionnel: true })]
    faux.lignes = [ligne({ date: '2026-01-06' })]
    faux.echeancesLues = [{ date: '2026-01-05', montant: 450, previsionnel: false }]
    monter('tresorerie', [2025])
    await screen.findByText('Prélevée le 06/01/2026')
    const champ = document.querySelector('input[type=file][accept=".pdf,.jpg,.jpeg,.png"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File(['%PDF'], 'avis.pdf', { type: 'application/pdf' })] } }) })

    const bouton = await screen.findByRole('button', { name: 'Créer 1 échéance' })
    choisirLOrganismeDeLAvis()
    await act(async () => { bouton.click() })
    expect(faux.misesAJour.filter((m) => m.table === 'cotisations_declarees')).toEqual([
      expect.objectContaining({ valeur: { montant_appele: 450, previsionnel: false } }),
    ])
  })

  it('une échéance ne s’ajoute plus dans un exercice validé, et le formulaire le dit avant l’envoi', async () => {
    monter('tresorerie', [2025])
    await screen.findByText(/Ajouter une échéance/)
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Échéance'), { target: { value: '2025-06-05' } })
      fireEvent.change(screen.getByLabelText('Montant appelé'), { target: { value: '420' } })
    })

    screen.getByText('L\'exercice 2025 est validé : une échéance ne s’y ajoute plus.')
    const ajouter = screen.getByRole('button', { name: 'Ajouter' })
    expect(ajouter.hasAttribute('disabled')).toBe(true)
    await act(async () => { fireEvent.submit(ajouter.closest('form')!) })
    expect(faux.insertions).toHaveLength(0)

    // Le garde symétrique : une date d'un exercice ouvert s'ajoute.
    await act(async () => { fireEvent.change(screen.getByLabelText('Échéance'), { target: { value: '2026-06-05' } }) })
    expect(screen.queryByText(/une échéance ne s’y ajoute plus/)).toBeNull()
    await act(async () => { screen.getByRole('button', { name: 'Ajouter' }).click() })
    expect(faux.insertions.map((i) => i.table)).toEqual(['cotisations_declarees'])
  })

  it('un échéancier lu sur un avis ne crée que les échéances d’un exercice ouvert, et le dit', async () => {
    faux.echeancesLues = [
      { date: '2025-12-05', montant: 420, previsionnel: false },
      { date: '2026-01-05', montant: 420, previsionnel: false },
    ]
    monter('tresorerie', [2025])
    await screen.findByText(/Ajouter une échéance/)
    const champ = document.querySelector('input[type=file][accept=".pdf,.jpg,.jpeg,.png"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File(['%PDF'], 'avis.pdf', { type: 'application/pdf' })] } }) })

    const bouton = await screen.findByRole('button', { name: 'Créer 1 échéance' })
    choisirLOrganismeDeLAvis()
    screen.getByText('1 échéance est datée d’un exercice validé : elle ne s’y ajoute plus, et ne sera pas créée.')
    // La ligne figée : décochée, sa case grisée, sa raison dite sur elle AVANT le clic, hors du total et du bouton.
    const caseFigee = screen.getByRole('checkbox', { name: /05\/12\/2025/ }) as HTMLInputElement
    expect(caseFigee.checked).toBe(false)
    expect(caseFigee.disabled).toBe(true)
    expect(caseFigee.closest('tr')?.textContent).toContain('L\'exercice 2025 est validé : cette échéance ne se crée plus.')
    expect(caseFigee.closest('tr')?.textContent).not.toMatch(/Non retenue/)
    expect(screen.getByText(/Total des lignes cochées/).textContent?.replace(/\s/g, ' ')).toBe('Total des lignes cochées : 420,00 €')
    // Un clic sur la case grisée ne la coche pas.
    await act(async () => { fireEvent.click(caseFigee) })
    expect(caseFigee.checked).toBe(false)
    expect(screen.getByRole('button', { name: 'Créer 1 échéance' })).toBe(bouton)
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    await act(async () => { bouton.click() })

    const creees = faux.insertions.filter((i) => i.table === 'cotisations_declarees')
    expect(creees).toHaveLength(1)
    expect(creees[0].valeur).toEqual([expect.objectContaining({ echeance: '2026-01-05' })])
    // La ligne figée, dite avant le clic, n'était pas de la création : l'alerte ne la recompte pas.
    expect(alerte).not.toHaveBeenCalled()
  })

  it('ne crée rien quand toutes les échéances lues sont d’un exercice validé', async () => {
    faux.echeancesLues = [{ date: '2025-12-05', montant: 420, previsionnel: false }]
    monter('tresorerie', [2025])
    await screen.findByText(/Ajouter une échéance/)
    const champ = document.querySelector('input[type=file][accept=".pdf,.jpg,.jpeg,.png"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File(['%PDF'], 'avis.pdf', { type: 'application/pdf' })] } }) })

    const bouton = await screen.findByRole('button', { name: 'Aucune échéance à créer' })
    choisirLOrganismeDeLAvis()
    expect(bouton.hasAttribute('disabled')).toBe(true)
    const caseFigee = screen.getByRole('checkbox', { name: /05\/12\/2025/ }) as HTMLInputElement
    expect(caseFigee.checked).toBe(false)
    expect(caseFigee.disabled).toBe(true)
    expect(screen.getByText(/Total des lignes cochées/).textContent?.replace(/\s/g, ' ')).toBe('Total des lignes cochées : 0,00 €')
    await act(async () => { bouton.click() })
    expect(faux.insertions.filter((i) => i.table === 'cotisations_declarees')).toHaveLength(0)
  })
})

// L'ÉCHÉANCE SAISIE À LA MAIN ET L'AVIS DÉPOSÉ NE SE PROTÉGEAIENT QUE PAR UN ÉTAT (09/10/2026). `disabled={saving}` et
// `disabled={uploading}` ne prennent effet qu'au rendu suivant : deux soumissions du même rendu écrivaient deux échéances —
// `cotisations_declarees` n'a d'unique que son identifiant, et une cotisation comptée deux fois l'est en case BK de la
// 2035 — et deux dépôts du même avis envoyaient deux fichiers, deux documents, et payaient deux lectures. Le cas à TROIS
// envois est le seul à distinguer un verrou posé dans le `try`.
describe('CotisationsTab — le verrou d’une échéance saisie à la main', () => {
  const insertionsDEcheance = () => faux.insertions.filter((i) => i.table === 'cotisations_declarees')
  function retenirLInsertion(): () => Promise<void> {
    let ouvrir = () => {}
    faux.porteInsertion = new Promise<void>((resolve) => { ouvrir = resolve })
    return async () => {
      faux.porteInsertion = null
      await act(async () => { ouvrir() })
    }
  }
  // Les champs requis sont remplis : jsdom bloque la soumission d'un formulaire dont un champ requis est vide.
  async function remplir(echeance: string) {
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Échéance'), { target: { value: echeance } })
      fireEvent.change(screen.getByLabelText('Montant appelé'), { target: { value: '420' } })
    })
  }
  async function saisirUneEcheance(echeance = '2026-06-05') {
    await screen.findByText(/Ajouter une échéance/)
    await remplir(echeance)
    const bouton = screen.getByRole('button', { name: 'Ajouter' }) as HTMLButtonElement
    return { bouton, formulaire: bouton.closest('form')! }
  }

  it('n’écrit qu’une échéance quand le formulaire est soumis deux fois dans le même rendu', async () => {
    monter()
    const { bouton } = await saisirUneEcheance()
    const liberer = retenirLInsertion()

    await act(async () => { bouton.click(); bouton.click() })

    expect(insertionsDEcheance()).toHaveLength(1)
    expect(insertionsDEcheance()[0].valeur).toMatchObject({ echeance: '2026-06-05', montant_appele: 420 })
    expect(bouton.disabled).toBe(true)
    expect(bouton.textContent).toBe('Enregistrement…')
    await liberer()
  })

  // LA SAISIE D'UN NOMBRE (lib/saisieDecimale.ts, 18/12/2026) : le champ est un texte que la règle commune lit — sous un
  // navigateur qui n'est pas en français, `type="number"` changeait « 45,90 » en 4590.
  it('un montant tapé à la française part tel quel : « 1 234,56 » vaut 1 234,56, « 45,90 » vaut 45,9', async () => {
    monter()
    await screen.findByText(/Ajouter une échéance/)
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Échéance'), { target: { value: '2026-06-05' } })
      fireEvent.change(screen.getByLabelText('Montant appelé'), { target: { value: '1 234,56' } })
      fireEvent.change(screen.getByLabelText('Montant versé'), { target: { value: '45,90' } })
    })
    expect((screen.getByLabelText('Montant appelé') as HTMLInputElement).type).toBe('text')
    await act(async () => { screen.getByRole('button', { name: 'Ajouter' }).click() })
    expect(insertionsDEcheance()).toHaveLength(1)
    expect(insertionsDEcheance()[0].valeur).toMatchObject({ montant_appele: 1234.56, montant_verse: 45.9 })
  })

  it('un montant qui se lit de deux façons ne part pas : il se dit sous le champ, et le formulaire ne part pas', async () => {
    monter()
    await screen.findByText(/Ajouter une échéance/)
    const champ = screen.getByLabelText('Montant appelé') as HTMLInputElement
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Échéance'), { target: { value: '2026-06-05' } })
      fireEvent.change(champ, { target: { value: '1,234.56' } })
      fireEvent.blur(champ)
    })
    expect(screen.getAllByRole('alert').map((a) => a.textContent).join(' ')).toMatch(/« 1,234\.56 » se lit de deux façons/)
    expect(champ.getAttribute('aria-invalid')).toBe('true')
    expect(champ.validity.customError).toBe(true)
    const formulaire = champ.closest('form')!
    await act(async () => { screen.getByRole('button', { name: 'Ajouter' }).click() })
    await act(async () => { fireEvent.submit(formulaire) })
    expect(insertionsDEcheance()).toHaveLength(0)
    expect(screen.getByText(/^Montant appelé : « 1,234\.56 » se lit de deux façons/)).toBeTruthy()
  })

  it('trois soumissions du formulaire — « Entrée » dans un champ — n’en écrivent qu’une', async () => {
    monter()
    const { formulaire } = await saisirUneEcheance()
    const liberer = retenirLInsertion()

    await act(async () => { for (let i = 0; i < 3; i++) fireEvent.submit(formulaire) })

    expect(insertionsDEcheance()).toHaveLength(1)
    await liberer()
  })

  it('relâche le verrou sur un refus de la base, pour laisser réessayer', async () => {
    faux.erreurInsertion = { message: 'permission denied' }
    monter()
    const { formulaire } = await saisirUneEcheance()

    await act(async () => { fireEvent.submit(formulaire) })
    expect(screen.getByText(/permission denied/)).toBeTruthy()
    await act(async () => { fireEvent.submit(formulaire) })

    expect(insertionsDEcheance()).toHaveLength(2)
  })

  // L'ONGLET RESTE OUVERT SUR CE QU'IL ÉCRIT : tant que les échéances ne sont pas relues, la liste ne porte pas celle qui
  // vient d'être écrite. Le verrou ne se relâche qu'après la relecture.
  it('tient le verrou jusqu’à ce que les échéances soient relues', async () => {
    faux.cotisations = [cotisation({ id: 'cot-0', echeance: '2026-01-05' })]
    monter()
    const { formulaire } = await saisirUneEcheance()
    faux.retenue = new Promise<void>((r) => { faux.relacher = r })

    await act(async () => { fireEvent.submit(formulaire) })
    expect(insertionsDEcheance()).toHaveLength(1)

    // Pendant la relecture : une autre échéance, soumise par le formulaire lui-même (le bouton grisé n'y est pour rien).
    await remplir('2026-07-05')
    await act(async () => { fireEvent.submit(formulaire) })
    expect(insertionsDEcheance()).toHaveLength(1)

    await act(async () => { faux.retenue = null; faux.relacher!() })
    await waitFor(() => expect((screen.getByRole('button', { name: 'Ajouter' }) as HTMLButtonElement).disabled).toBe(false))
    await act(async () => { fireEvent.submit(formulaire) })
    expect(insertionsDEcheance()).toHaveLength(2)
  })
})

describe('CotisationsTab — le verrou du dépôt d’un avis d’appel', () => {
  const champDeDepot = () => document.querySelector('input[type=file][accept=".pdf,.jpg,.jpeg,.png"]') as HTMLInputElement
  const avis = () => new File(['%PDF'], 'avis-urssaf.pdf', { type: 'application/pdf' })
  function retenirLEnvoi(): () => Promise<void> {
    let ouvrir = () => {}
    faux.porteEnvoi = new Promise<void>((resolve) => { ouvrir = resolve })
    return async () => {
      faux.porteEnvoi = null
      await act(async () => { ouvrir() })
    }
  }

  it('n’envoie qu’un fichier quand l’avis est déposé deux fois dans le même rendu', async () => {
    monter()
    await screen.findByText(/Ajouter une échéance/)
    const liberer = retenirLEnvoi()

    await act(async () => {
      fireEvent.change(champDeDepot(), { target: { files: [avis()] } })
      fireEvent.change(champDeDepot(), { target: { files: [avis()] } })
    })
    expect(faux.envois).toHaveLength(1)
    await liberer()

    // Un seul document, et une seule lecture de l'avis — celle-là FACTURÉE.
    await waitFor(() => expect(faux.extractions).toBe(1))
    expect(faux.insertions.filter((i) => i.table === 'documents_divers')).toHaveLength(1)
  })

  it('trois dépôts dans le même rendu n’en envoient qu’un', async () => {
    monter()
    await screen.findByText(/Ajouter une échéance/)
    const liberer = retenirLEnvoi()

    await act(async () => { for (let i = 0; i < 3; i++) fireEvent.change(champDeDepot(), { target: { files: [avis()] } }) })

    expect(faux.envois).toHaveLength(1)
    await liberer()
  })

  // LE VERROU TENU PENDANT LA RELECTURE (relecture du 25/12/2026) : le dépôt réussi relançait la liste sans l'attendre, et le
  // verrou se relâchait avant elle — un second avis, déposé pendant la relecture, partait sur une liste d'avant.
  it('un second dépôt pendant la relecture qui suit le premier n’envoie rien', async () => {
    monter()
    await screen.findByText(/Ajouter une échéance/)
    // La relecture qui suit l'insertion du document reste sans réponse tant que le test ne la relâche pas.
    faux.surInsertion = () => { faux.retenue = new Promise<void>((r) => { faux.relacher = r }) }

    await act(async () => { fireEvent.change(champDeDepot(), { target: { files: [avis()] } }) })
    expect(faux.insertions.filter((i) => i.table === 'documents_divers')).toHaveLength(1)
    await act(async () => { fireEvent.change(champDeDepot(), { target: { files: [avis()] } }) })
    expect(faux.envois).toHaveLength(1)

    faux.surInsertion = null
    const relacher = faux.relacher
    faux.retenue = null
    await act(async () => { relacher?.() })
    // La relecture revenue, le verrou se relâche : un nouveau dépôt part.
    await act(async () => { fireEvent.change(champDeDepot(), { target: { files: [avis()] } }) })
    await waitFor(() => expect(faux.envois).toHaveLength(2))
  })

  it('relâche le verrou sur un envoi refusé, pour laisser déposer de nouveau', async () => {
    faux.erreurEnvoi = { message: 'stockage indisponible' }
    monter()
    await screen.findByText(/Ajouter une échéance/)

    await act(async () => { fireEvent.change(champDeDepot(), { target: { files: [avis()] } }) })
    expect(screen.getByText(/stockage indisponible/)).toBeTruthy()
    faux.erreurEnvoi = null
    await act(async () => { fireEvent.change(champDeDepot(), { target: { files: [avis()] } }) })

    expect(faux.envois).toHaveLength(2)
    // La lecture PRÉCÈDE l'envoi depuis le 27/11/2026 (BOR6, troisième partie) : chaque dépôt lit son avis, même celui que le
    // stockage refuse ensuite.
    await waitFor(() => expect(faux.extractions).toBe(2))
  })
})

// LES BORNES DU SEAU DES PIÈCES (ligne 22.6) : un avis d'appel se dépose dans le seau des pièces, sous ses bornes. Hors
// d'elles, le refus se dit avec le poids et la borne, et rien ne part ni ne s'écrit ; dans les bornes, l'avis part sous
// le type que l'application décide.
describe('CotisationsTab — les bornes du seau', () => {
  const champDeDepot = () => document.querySelector('input[type=file][accept=".pdf,.jpg,.jpeg,.png"]') as HTMLInputElement

  it('un avis trop lourd : refusé, dit, et ni envoyé, ni enregistré, ni lu', async () => {
    monter()
    await screen.findByText(/Ajouter une échéance/)
    const lourd = new File(['%PDF'], 'avis-annuel.pdf', { type: 'application/pdf' })
    Object.defineProperty(lourd, 'size', { value: 24 * 1024 * 1024 })

    await act(async () => { fireEvent.change(champDeDepot(), { target: { files: [lourd] } }) })

    expect(document.querySelector('.error-text')?.textContent)
      .toBe('Ce fichier n’est pas déposé : il pèse 24\u00a0Mo, au-delà des 20\u00a0Mo qu’une pièce peut peser.')
    expect(faux.envois).toEqual([])
    expect(faux.insertions.filter((i) => i.table === 'documents_divers')).toEqual([])
    expect(faux.extractions).toBe(0)
  })

  // LE FICHIER QU'AUCUNE LIGNE NE DÉSIGNE (relecture adverse du chemin d'une pièce, 28/11/2026) : la base refusant la ligne
  // du document, l'avis déposé restait au stockage. Retiré sur une réponse de la base ; une coupure le laisse.
  it('la base refuse la ligne de l’avis : le fichier déposé est retiré ; une coupure le laisse', async () => {
    faux.erreurInsertion = { code: '42501', message: 'permission denied' }
    monter()
    await screen.findByText(/Ajouter une échéance/)
    await act(async () => { fireEvent.change(champDeDepot(), { target: { files: [new File(['jpeg'], 'avis.jpg', { type: '' })] } }) })
    expect(faux.envois).toHaveLength(1)
    expect(faux.retraits).toEqual([[faux.envois[0]]])
    expect(faux.envois[0]).toMatch(/^dossier-de-test\/documents\//)

    // Retiré, vérifié : l'erreur ne dit aucun fichier resté (DEPOT-EDGE-Q1).
    expect(document.querySelector('.error-text')?.textContent).toMatch(/permission denied/)
    expect(document.querySelector('.error-text')?.textContent).not.toMatch(/retiré/)

    faux.erreurInsertion = { code: '', message: 'TypeError: Failed to fetch' }
    await act(async () => { fireEvent.change(champDeDepot(), { target: { files: [new File(['jpeg2'], 'avis2.jpg', { type: '' })] } }) })
    expect(faux.envois).toHaveLength(2)
    expect(faux.retraits).toHaveLength(1)
    expect(document.querySelector('.error-text')?.textContent)
      .toMatch(/^La connexion à internet s’est coupée\. Faute de réponse, on ne sait pas si la pièce a été enregistrée : le fichier envoyé n’a pas été retiré\.$/)
  })

  // UN ENVOI COUPÉ AU MILIEU (relecture du 12/12/2026, la règle de l'import en lot) : l'avis a pu arriver au stockage sans que sa
  // réponse revienne. « Relisez la liste » y renvoyait, où il n'est jamais (aucune ligne) ; la phrase commune du dépôt du cabinet
  // le dit resté sans document qui le désigne. Rien ne se retire, aucune ligne n'est tentée.
  it('un envoi de l’avis coupé au milieu : le fichier peut-être arrivé dit, rien de retiré, aucune ligne', async () => {
    faux.erreurEnvoi = { message: 'TypeError: Failed to fetch' }
    monter()
    await screen.findByText(/Ajouter une échéance/)
    await act(async () => { fireEvent.change(champDeDepot(), { target: { files: [new File(['jpeg'], 'avis.jpg', { type: '' })] } }) })
    expect(faux.envois).toHaveLength(1)
    expect(faux.retraits).toEqual([])
    expect(faux.insertions.filter((i) => i.table === 'documents_divers')).toEqual([])
    expect(document.querySelector('.error-text')?.textContent).toBe(
      'La connexion à internet s’est coupée. Faute de réponse, on ne sait pas si le fichier envoyé est arrivé : s’il l’est, il reste '
      + 'dans le dossier, sans pièce ni document qui le désigne.',
    )
  })

  // DEPOT-EDGE-Q1 (A), 01/12/2026 : le retrait se VÉRIFIE sur ce que le stockage rend retiré ; un fichier resté se dit.
  it('la base refuse la ligne de l’avis et le stockage ne retire rien : l’erreur dit le fichier resté', async () => {
    faux.erreurInsertion = { code: '42501', message: 'permission denied' }
    faux.retraitSansEffet = true
    monter()
    await screen.findByText(/Ajouter une échéance/)
    await act(async () => { fireEvent.change(champDeDepot(), { target: { files: [new File(['jpeg'], 'avis.jpg', { type: '' })] } }) })
    expect(faux.retraits).toEqual([[faux.envois[0]]])
    expect(document.querySelector('.error-text')?.textContent)
      .toBe('permission denied. Le fichier envoyé n’a pas pu être retiré : il reste dans le dossier, sans pièce ni document qui le désigne.')
  })

  it('un avis dans les bornes part sous le type décidé', async () => {
    monter()
    await screen.findByText(/Ajouter une échéance/)
    await act(async () => { fireEvent.change(champDeDepot(), { target: { files: [new File(['jpeg'], 'avis.jpg', { type: '' })] } }) })
    expect(faux.typesEnvoyes).toEqual(['image/jpeg'])
  })
})

// BOR6, troisième partie, ce qui restait (27/11/2026) : la lecture de l'avis venait après son dépôt, et un bordereau reconnu par
// elle restait au dossier. Elle le précède désormais : reconnu, rien ne part, et le refus se dit.
describe('CotisationsTab — un bordereau reconnu à la lecture ne se dépose pas', () => {
  const champDeDepot = () => document.querySelector('input[type=file][accept=".pdf,.jpg,.jpeg,.png"]') as HTMLInputElement
  it('lit avant l’envoi, n’envoie rien, et dit le refus', async () => {
    faux.bordereau = true
    monter()
    await screen.findByText(/Ajouter une échéance/)
    await act(async () => { fireEvent.change(champDeDepot(), { target: { files: [new File(['jpeg'], 'photo.jpg', { type: '' })] } }) })
    expect(faux.extractions).toBe(1)
    expect(faux.typesEnvoyes).toEqual([])
    expect(await screen.findByText(/Ce fichier n’est pas déposé : ce document a la forme d’un bordereau/)).toBeDefined()
  })
})

// PATIENT-DOC-Q1 (A), préparé le 24/12/2026 : extract-piece levée refuse le document dont la lecture porte un numéro de sécurité
// sociale ; l'avis lu avant l'envoi ne part pas, et le refus se dit.
describe('CotisationsTab — un numéro de sécurité sociale reconnu à la lecture ne se dépose pas', () => {
  const champDeDepot = () => document.querySelector('input[type=file][accept=".pdf,.jpg,.jpeg,.png"]') as HTMLInputElement
  it('lit avant l’envoi, n’envoie rien, et dit le refus', async () => {
    faux.numero = true
    monter()
    await screen.findByText(/Ajouter une échéance/)
    await act(async () => { fireEvent.change(champDeDepot(), { target: { files: [new File(['jpeg'], 'attestation.jpg', { type: '' })] } }) })
    expect(faux.extractions).toBe(1)
    expect(faux.typesEnvoyes).toEqual([])
    // PATIENT-DOC-Q2 (D) : le refus dit le remède — l'échéancier à la main, ou l'avis redéposé son numéro masqué.
    const refus = await screen.findByText(/Ce fichier n’est pas déposé : cet avis porte un numéro de sécurité sociale/)
    expect(refus.textContent).toMatch(/saisissez son échéancier à la main \(« Ajouter une échéance »\), ou redéposez l’avis une fois le numéro masqué/)
  })

  it('la consigne du dépôt d’un avis (PATIENT-DOC-Q2 (D)) : baissé, rien ; levé, le numéro masqué ou l’échéancier à la main', async () => {
    const texte = /Un avis qui porte un numéro de sécurité sociale se refuse à sa lecture : masquez le numéro avant de le déposer, ou saisissez son échéancier à la main\./
    // La consigne passe `typo()` (des espaces insécables) : jugée sur son texte aux espaces ordinaires.
    const consigne = (_: string, el: Element | null) => el?.tagName === 'P' && texte.test((el.textContent ?? '').replace(/[\u00a0\u202f]/g, ' '))
    drapeauDesNumeros.leve = false
    monter()
    await screen.findByText(/Ajouter une échéance/)
    expect(screen.queryByText(consigne)).toBeNull()
    cleanup()
    drapeauDesNumeros.leve = true
    try {
      monter()
      await screen.findByText(/Ajouter une échéance/)
      expect(screen.getByText(consigne)).toBeTruthy()
    } finally { drapeauDesNumeros.leve = false }
  })
})

// LE PLAN DU DOSSIER (ligne 43, étape PC3) : l'échéance se compose aux comptes de la banque, des cotisations et de
// l'exploitant DU PLAN — ceux que `rapprocher_cotisation` relit au même plan depuis l'étape PC2 —, et la carte les nomme.
describe('CotisationsTab — sous le plan du dossier', () => {
  it('écrit l’échéance aux comptes du plan, et la carte les nomme', async () => {
    faux.cotisations = [cotisation({ id: 'cot-1', montant_csg_crds: 40.5 })]
    faux.lignes = [ligne({ id: 'l-1' })]
    render(
      <AvecExercicesValides annees={[]}>
        <CotisationsTab dossierId="dossier-de-test" modele={{ mode: 'tresorerie', compteNotesDeFrais: PLAN_DECALE.associe, plan: PLAN_DECALE, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_DECALES }} exerciceReclame={2026} />
      </AvecExercicesValides>,
    )

    await screen.findByText('1 échéance payée dont l’écriture manque ou n’est plus à jour')
    expect(screen.getByText(/Le bouton écrit chacune au compte 646100, sa CSG-CRDS au 108100, face à\s+la banque\./)).toBeTruthy()
    await act(async () => { screen.getByRole('button', { name: 'Écrire cette échéance' }).click() })
    expect(faux.rpcs[0].args.p_ecritures).toEqual([
      { compte: '512100', sens: 'credit', montant: 420, libelle: 'PRLV URSSAF' },
      { compte: '646100', sens: 'debit', montant: 379.5, libelle: 'PRLV URSSAF' },
      { compte: '108100', sens: 'debit', montant: 40.5, libelle: 'PRLV URSSAF' },
    ])
    // Relue, l'écriture composée au plan est celle que l'échéance attend : la carte disparaît.
    await waitFor(() => expect(screen.queryByText(/dont l’écriture manque/)).toBeNull())
  })
})

describe('CotisationsTab — la CSG déductible d’un remboursement se signe comme la 2035 la compte en BV', () => {
  // Un appel de 300 € dont 30 € de CSG-CRDS, et le remboursement de 300 € de l'Urssaf, dont la CSG-CRDS est saisie en
  // positif, comme le décompte l'imprime. La 2035 compte +21,03 puis −21,03 en BV (`csgDansLeSensDe`) : le total de
  // l'onglet est nul, et la ligne du remboursement le dit négatif. En valeur saisie, il valait 42,06 €.
  const montant = (texte: string | null) => (texte ?? '').replace(/\s/g, ' ')

  it('le total et la colonne suivent le sens de l’échéance', async () => {
    faux.cotisations = [
      cotisation({ id: 'appel', echeance: '2026-03-05', montant_appele: 300, montant_csg_crds: 30 }),
      cotisation({ id: 'rembourse', echeance: '2026-06-05', montant_appele: -300, montant_csg_crds: 30 }),
    ]
    monter()
    const libelle = await screen.findByText('CSG déductible (proposée)')
    expect(montant(libelle.parentElement!.querySelector('strong')!.textContent)).toBe(montant('0,00 €'))
    const colonne = [...document.querySelectorAll('td[data-libelle="CSG déductible"]')].map((td) => montant(td.textContent))
    expect(colonne.sort()).toEqual([montant('-21,03 €'), montant('21,03 €')].sort())
  })

  // RELECTURE ADVERSE DU 12/12/2026 : le total additionnait les parts déductibles ARRONDIES de chaque ligne, quand BV arrondit
  // une fois la part du total (`partCsgNonDeductible`, lib/declaration2035.ts). Trois échéances de 100,03 € de CSG-CRDS :
  // 3 × 70,12 = 210,36 € à l'onglet, 300,09 × 6,8 / 9,7 = 210,37 € en BV — le chiffre « proposé » n'était pas celui de la 2035.
  it('le total arrondit la part du total, comme BV, jamais la somme des lignes arrondies', async () => {
    faux.cotisations = ['a', 'b', 'c'].map((id, i) =>
      cotisation({ id, echeance: `2026-0${i + 3}-05`, montant_appele: 1000, montant_csg_crds: 100.03 }))
    monter()
    const libelle = await screen.findByText('CSG déductible (proposée)')
    expect(montant(libelle.parentElement!.querySelector('strong')!.textContent)).toBe(montant('210,37 €'))
  })

  it('une CSG-CRDS non saisie reste inconnue, jamais zéro', async () => {
    faux.cotisations = [cotisation({ id: 'sans', montant_appele: -300, montant_csg_crds: null })]
    monter()
    await screen.findByText('CSG déductible (proposée)')
    expect([...document.querySelectorAll('td[data-libelle="CSG déductible"]')].map((td) => td.textContent)).toEqual(['—'])
  })
})

// RELECTURE DU 01/11/2026 (point 2 de la relecture du 31/10/2026) : UNE ÉCHÉANCE PRÉVISIONNELLE COMPTÉE DEUX FOIS quand
// l'appel définitif arrive à une AUTRE date. La confirmation (`creerEcheancesProposees`) ne reconnaissait la prévisionnelle
// qu'à sa date exacte (`c.echeance === e.date`) : à une autre date, l'appel s'insérait À CÔTÉ d'elle ; la prévisionnelle
// qu'aucun prélèvement ne paie restait comptée à son échéance, et les deux comptaient en BK.
// CORRIGÉ (étape 2035S2, 2035S-Q4 (A)) : l'appel du MÊME MOIS la remplace, dit sur sa ligne avant le clic
// (lib/previsionnelles.ts) ; une prévisionnelle prélevée reste, l'appel s'ajoute.
describe('CotisationsTab — l’appel définitif à une autre date que sa prévisionnelle', () => {
  async function deposerLAvis() {
    const champ = document.querySelector('input[type=file][accept=".pdf,.jpg,.jpeg,.png"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File(['%PDF'], 'avis.pdf', { type: 'application/pdf' })] } }) })
    const bouton = await screen.findByRole('button', { name: 'Créer 1 échéance' })
    choisirLOrganismeDeLAvis()
    await act(async () => { bouton.click() })
  }
  // Ce qui compterait ensuite dans la 2035 : la prévisionnelle — retirée, elle ne compte plus ; portée à la date de l'appel,
  // elle EST l'appel —, et chaque échéance insérée.
  function echeancesComptees(dateDeLAppel: string): number {
    const inserees = faux.insertions.filter((i) => i.table === 'cotisations_declarees').flatMap((i) => i.valeur as unknown[])
    const retiree = faux.rpcs.some((r) => r.nom === 'supprimer_echeance_cotisation' && r.args.p_cotisation_id === 'prev')
    const portee = faux.misesAJour.some((m) => m.table === 'cotisations_declarees' && (m.valeur as { echeance?: string }).echeance === dateDeLAppel)
    return (retiree && !portee ? 0 : 1) + inserees.length
  }

  it('constat : à la MÊME date, la prévisionnelle prend le montant de l’appel, rien ne s’insère', async () => {
    faux.cotisations = [cotisation({ id: 'prev', echeance: '2026-01-20', montant_appele: 300, previsionnel: true })]
    faux.echeancesLues = [{ date: '2026-01-20', montant: 320, previsionnel: false }]
    monter()
    await screen.findByText('Prévisionnel')
    await deposerLAvis()
    expect(faux.insertions.filter((i) => i.table === 'cotisations_declarees')).toEqual([])
    expect(echeancesComptees('2026-01-20')).toBe(1)
  })

  // RELECTURE ADVERSE DU 28/11/2026 : la mise à jour retient la prévisionnelle telle que lue. Corrigée dans une autre session
  // entre la lecture et le clic, elle était écrasée par le montant de l'avis, sans un mot.
  it('une prévisionnelle changée depuis la lecture n’est pas écrasée par l’avis, et le dit', async () => {
    faux.cotisations = [cotisation({ id: 'prev', echeance: '2026-01-20', montant_appele: 300, previsionnel: true })]
    faux.echeancesLues = [{ date: '2026-01-20', montant: 320, previsionnel: false }]
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    monter()
    await screen.findByText('Prévisionnel')
    const champ = document.querySelector('input[type=file][accept=".pdf,.jpg,.jpeg,.png"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File(['%PDF'], 'avis.pdf', { type: 'application/pdf' })] } }) })
    const bouton = await screen.findByRole('button', { name: 'Créer 1 échéance' })
    choisirLOrganismeDeLAvis()
    // Une autre session la corrige et la rend définitive.
    faux.cotisations = [cotisation({ id: 'prev', echeance: '2026-01-20', montant_appele: 310, previsionnel: false })]
    await act(async () => { bouton.click() })
    expect(faux.cotisations[0].montant_appele).toBe(310)
    expect(alerte).toHaveBeenCalledWith(expect.stringContaining('1 prévisionnelle non mise à jour : changée depuis la lecture'))
  })

  it('à une AUTRE date du même mois, l’appel remplacez la prévisionnelle, dit avant le clic, et rien ne s’ajoute', async () => {
    faux.cotisations = [cotisation({ id: 'prev', echeance: '2026-02-20', montant_appele: 300, previsionnel: true })]
    faux.echeancesLues = [{ date: '2026-02-05', montant: 320, previsionnel: false }]
    monter()
    await screen.findByText('Prévisionnel')
    const champ = document.querySelector('input[type=file][accept=".pdf,.jpg,.jpeg,.png"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File(['%PDF'], 'avis.pdf', { type: 'application/pdf' })] } }) })
    await screen.findByRole('button', { name: 'Créer 1 échéance' })
    // Avant l'organisme, aucune ligne ne dit son sort, et rien ne se crée (COTISR-Q3 (A)).
    expect(screen.queryByText(/Remplace la prévisionnelle/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Créer 1 échéance' }).hasAttribute('disabled')).toBe(true)
    choisirLOrganismeDeLAvis()
    const ligne = (await screen.findByText(/Remplace la prévisionnelle du 20\/02\/2026/)).closest('tr') as HTMLElement
    expect(ligne.textContent?.replace(/\s/g, ' ')).toBe('05/02/2026320,00 €DéfinitifRemplace la prévisionnelle du 20/02/2026 (300,00 €)')
    await act(async () => { screen.getByRole('button', { name: 'Créer 1 échéance' }).click() })
    expect(faux.insertions.filter((i) => i.table === 'cotisations_declarees')).toEqual([])
    expect(faux.misesAJour.filter((m) => m.table === 'cotisations_declarees')).toEqual([
      { table: 'cotisations_declarees', valeur: { echeance: '2026-02-05', montant_appele: 320, previsionnel: false } },
    ])
    expect(echeancesComptees('2026-02-05')).toBe(1)
  })

  // L'appel d'un AUTRE mois n'est pas celui de la prévisionnelle (2035S-Q4, (A)) : il s'ajoute, et le point d'attention de
  // la Checklist dira la prévisionnelle si le relevé ne la paie pas.
  it('l’appel d’un autre mois s’ajoute, sans rien remplacer ni le dire', async () => {
    faux.cotisations = [cotisation({ id: 'prev', echeance: '2026-01-20', montant_appele: 300, previsionnel: true })]
    faux.echeancesLues = [{ date: '2026-02-05', montant: 320, previsionnel: false }]
    monter()
    await screen.findByText('Prévisionnel')
    await deposerLAvis()
    expect(screen.queryByText(/Remplace la prévisionnelle/)).toBeNull()
    expect(faux.misesAJour.filter((m) => m.table === 'cotisations_declarees')).toEqual([])
    expect(echeancesComptees('2026-02-05')).toBe(2)
  })

  // Les paiements lus en partie : la prévisionnelle prélevée paraîtrait impayée. La création se suspend, le dit, et ne
  // remplace ni n'ajoute rien.
  it('se suspend quand les paiements sont lus en partie et qu’une prévisionnelle du mois pourrait se remplacer', async () => {
    faux.cotisations = [cotisation({ id: 'prev', echeance: '2026-02-20', montant_appele: 300, previsionnel: true })]
    faux.lignes = [ligne({ id: 'l-prev', date: '2026-02-20', montant: -300, cotisation_id: 'prev' })]
    faux.muetApres.lignes_bancaires = 0
    faux.echeancesLues = [{ date: '2026-02-05', montant: 320, previsionnel: false }]
    monter()
    await screen.findByText('Prévisionnel')
    const champ = document.querySelector('input[type=file][accept=".pdf,.jpg,.jpeg,.png"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File(['%PDF'], 'avis.pdf', { type: 'application/pdf' })] } }) })
    const bouton = await screen.findByRole('button', { name: 'Créer 1 échéance' })
    choisirLOrganismeDeLAvis()
    expect(bouton.hasAttribute('disabled')).toBe(true)
    expect(screen.getByText(/Création suspendue : les paiements des échéances n'ont pas pu être lus en entier/)).toBeTruthy()
    await act(async () => { bouton.click() })
    expect(faux.insertions.filter((i) => i.table === 'cotisations_declarees')).toEqual([])
    expect(faux.misesAJour.filter((m) => m.table === 'cotisations_declarees')).toEqual([])
  })

  // Le garde de l'autre côté : une prévisionnelle déjà PRÉLEVÉE a été payée — l'appel d'une autre date est une échéance de
  // plus, réelle, et les deux comptent à juste titre. Une correction ne doit pas la retirer.
  it('la prévisionnelle déjà prélevée reste, et l’appel d’une autre date du même mois s’ajoute', async () => {
    faux.cotisations = [cotisation({ id: 'prev', echeance: '2026-02-20', montant_appele: 300, previsionnel: true })]
    faux.lignes = [ligne({ id: 'l-prev', date: '2026-02-20', montant: -300, cotisation_id: 'prev' })]
    faux.echeancesLues = [{ date: '2026-02-05', montant: 320, previsionnel: false }]
    monter()
    await screen.findByText('Prélevée le 20/02/2026')
    await deposerLAvis()
    expect(screen.queryByText(/Remplace la prévisionnelle/)).toBeNull()
    expect(echeancesComptees('2026-02-05')).toBe(2)
  })
})

// D3 (relecture du 03/11/2026) : un contrat facultatif saisi ici partirait en BT, la part OBLIGATOIRE de la ligne 25, au lieu
// de BZ ou BU. L'écran le dit sous le titre du formulaire, et nomme où se classe un contrat facultatif : Banque, sous le poste
// que `cases2035.ts` range en BZ ou en BU.
describe('CotisationsTab — le formulaire ne reçoit que les régimes obligatoires', () => {
  it('le dit sous le titre de « Ajouter une échéance », avec les postes des contrats facultatifs', async () => {
    monter()
    const titre = await screen.findByText('Ajouter une échéance')
    const phrase = titre.parentElement!.querySelector('p.muted')!.textContent!.replace(/\s+/g, ' ')
    expect(phrase).toBe(
      'Les échéances de cet onglet sont celles des régimes obligatoires (Urssaf, caisse de retraite) : elles comptent en BT, '
      + '« dont charges sociales personnelles obligatoires » de la ligne 25 de la 2035. Un contrat facultatif (Madelin, plan '
      + 'd’épargne retraite) ne se saisit pas ici : il se classe depuis Banque, dans une catégorie dont le poste de la 2035 est '
      + '« Cotisations facultatives Madelin » (case BZ) ou « Plan d’épargne retraite » (case BU).',
    )
    // La phrase est sous le titre, et ne promet que ce que la 2035 fait : ces deux postes alimentent BZ et BU, « dont » de BK.
    expect(titre.nextElementSibling).toBe(titre.parentElement!.querySelector('p.muted'))
    expect(SECONDES_CASES.get('Cotisations facultatives Madelin')).toEqual({ porteuse: 'BK', aussi: 'BZ' })
    expect(SECONDES_CASES.get("Plan d'épargne retraite")).toEqual({ porteuse: 'BK', aussi: 'BU' })
  })
  // NOT-103 et NOT-104 (lib/conditionsDesContratsFacultatifs.ts) : les conditions de déduction, juste sous la phrase précédente.
  it('dit les conditions de déduction d’une complémentaire santé et d’un plan d’épargne retraite', async () => {
    monter()
    const titre = await screen.findByText('Ajouter une échéance')
    const conditions = screen.getByText(PHRASE_DES_CONDITIONS_DES_CONTRATS_FACULTATIFS)
    expect(conditions.previousElementSibling).toBe(titre.nextElementSibling)
  })
  // SOC-097 (lib/cotisationsDuConjointCollaborateur.ts) : les cotisations du conjoint collaborateur, sous les conditions.
  it('dit les cotisations du conjoint collaborateur, sous les conditions des contrats facultatifs', async () => {
    monter()
    await screen.findByText('Ajouter une échéance')
    const conjoint = screen.getByText(PHRASE_DES_COTISATIONS_DU_CONJOINT_COLLABORATEUR)
    expect(conjoint.previousElementSibling!.textContent).toBe(PHRASE_DES_CONDITIONS_DES_CONTRATS_FACULTATIFS)
  })
})

// LE TRI PAR UN CLIC SUR L'EN-TÊTE (demande du cabinet du 16/11/2026, lib/triDesTableaux.ts) : les lignes, jamais les totaux.
describe('CotisationsTab — le tri par un clic sur l’en-tête', () => {
  const appeles = () => [...document.querySelectorAll('tbody td[data-libelle="Appelé"]')].map((td) => td.textContent)
  const enTete = (nom: string) => screen.getByRole('button', { name: new RegExp(`^${nom}`) })

  it('croissant, décroissant, puis l’ordre d’origine, et aria-sort le dit', async () => {
    faux.cotisations = [
      cotisation({ id: 'cot-1', echeance: '2026-03-05', montant_appele: 300 }),
      cotisation({ id: 'cot-2', echeance: '2026-04-05', montant_appele: 100 }),
      cotisation({ id: 'cot-3', echeance: '2026-05-05', montant_appele: 200 }),
    ]
    monter()
    await waitForAppeles(3)
    const origine = appeles()
    await act(async () => { fireEvent.click(enTete('Appelé')) })
    expect(appeles()).toEqual([formatMoney(100), formatMoney(200), formatMoney(300)])
    expect(enTete('Appelé').closest('th')!.getAttribute('aria-sort')).toBe('ascending')
    await act(async () => { fireEvent.click(enTete('Appelé')) })
    expect(appeles()).toEqual([formatMoney(300), formatMoney(200), formatMoney(100)])
    expect(enTete('Appelé').closest('th')!.getAttribute('aria-sort')).toBe('descending')
    await act(async () => { fireEvent.click(enTete('Appelé')) })
    expect(appeles()).toEqual(origine)
    expect(enTete('Appelé').closest('th')!.getAttribute('aria-sort')).toBe('none')
  })

  async function waitForAppeles(n: number) {
    await waitFor(() => expect(appeles()).toHaveLength(n))
  }
})

// RELECTURE ADVERSE DU 02/12/2026 : UN AVIS QUI PROPOSE UNE ÉCHÉANCE À UNE DATE DÉJÀ PRISE. L'Urssaf renvoie un échéancier
// recalculé aux mêmes dates (le 5 de chaque mois) ; deux caisses prélèvent le même jour. La ligne disait « Définitif » sans
// rien de plus, le clic n'écrivait rien sur cette date, et l'alerte d'après la comptait « déjà à jour » — quand le montant de
// l'avis n'était porté nulle part. La règle reste (un montant définitif ne se remplace jamais seul) ; elle se DIT avant le clic,
// sur la ligne, et après, sous ses vrais mots (`sortDeLaProposee`, lib/previsionnelles.ts).
describe('CotisationsTab — une échéance proposée à une date déjà prise', () => {
  async function deposerLAvis(n: number) {
    const champ = document.querySelector('input[type=file][accept=".pdf,.jpg,.jpeg,.png"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File(['%PDF'], 'avis.pdf', { type: 'application/pdf' })] } }) })
    const creer = await screen.findByRole('button', { name: n === 1 ? 'Créer 1 échéance' : `Créer ${n} échéances` })
    choisirLOrganismeDeLAvis()
    return creer
  }

  // COTISR-Q3 (A) : l'avis d'une AUTRE caisse, le même jour qu'une prévisionnelle de l'Urssaf, ne la confirme pas : il s'ajoute,
  // sous son organisme. Hier, la date seule faisait porter à la prévisionnelle de l'Urssaf le montant de la CARMF.
  it('l’avis d’un autre organisme ne confirme pas la prévisionnelle du même jour : il s’ajoute, sous son organisme', async () => {
    faux.cotisations = [cotisation({ id: 'urssaf', echeance: '2027-02-05', montant_appele: 480, previsionnel: true })]
    faux.echeancesLues = [{ date: '2027-02-05', montant: 1200, previsionnel: false }]
    monter()
    await screen.findAllByText('05/02/2027')
    const bouton = await deposerLAvis(1)
    expect(document.body.textContent).toContain('Confirme la prévisionnelle de ce jour')
    choisirLOrganismeDeLAvis('carmf')
    expect(document.body.textContent).not.toContain('Confirme la prévisionnelle de ce jour')
    await act(async () => { bouton.click() })
    expect(faux.misesAJour.filter((m) => m.table === 'cotisations_declarees')).toEqual([])
    expect(faux.insertions.filter((i) => i.table === 'cotisations_declarees').flatMap((i) => i.valeur as object[])).toEqual([
      { dossier_id: 'dossier-de-test', echeance: '2027-02-05', montant_appele: 1200, previsionnel: false, organisme: 'carmf' },
    ])
  })

  it('une échéance sans organisme à cette date retient la proposition : ni créée, ni confirmée, et le remède se dit', async () => {
    faux.cotisations = [cotisation({ id: 'ancienne', echeance: '2027-02-05', montant_appele: 480, previsionnel: true, organisme: null })]
    faux.echeancesLues = [{ date: '2027-02-05', montant: 512, previsionnel: false }]
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    monter()
    await screen.findAllByText('05/02/2027')
    const bouton = await deposerLAvis(1)
    expect(document.body.textContent?.replace(/\s/g, ' ')).toContain('existe déjà à cette date, sans organisme')
    await act(async () => { bouton.click() })
    expect(faux.misesAJour.filter((m) => m.table === 'cotisations_declarees')).toEqual([])
    expect(faux.insertions.filter((i) => i.table === 'cotisations_declarees')).toEqual([])
    expect(alerte).toHaveBeenCalledWith(expect.stringContaining('1 à une date où une échéance sans organisme existe déjà'))
  })

  it('un autre montant à cette date se dit avant le clic, et l’alerte ne le dit pas « déjà à jour »', async () => {
    faux.cotisations = [cotisation({ id: 'urssaf', echeance: '2027-02-05', montant_appele: 480, previsionnel: false })]
    faux.echeancesLues = [
      { date: '2027-02-05', montant: 512, previsionnel: false },
      { date: '2027-03-05', montant: 512, previsionnel: false },
    ]
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    monter()
    await screen.findAllByText('05/02/2027')
    const bouton = await deposerLAvis(2)
    expect(document.body.textContent?.replace(/\s/g, ' ')).toContain('Une échéance de 480,00 € existe déjà à cette date')
    await act(async () => { bouton.click() })
    const inserees = faux.insertions.filter((i) => i.table === 'cotisations_declarees').flatMap((i) => i.valeur as { echeance: string }[])
    expect(inserees.map((i) => i.echeance)).toEqual(['2027-03-05'])
    expect(alerte).not.toHaveBeenCalledWith(expect.stringContaining('déjà à jour'))
    expect(alerte).toHaveBeenCalledWith(expect.stringContaining('1 à une date où une échéance d’un autre montant existe déjà'))
  })

  it('le même montant à cette date se dit déjà enregistré', async () => {
    faux.cotisations = [cotisation({ id: 'urssaf', echeance: '2027-02-05', montant_appele: 512, previsionnel: false })]
    faux.echeancesLues = [{ date: '2027-02-05', montant: 512, previsionnel: false }]
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    monter()
    await screen.findAllByText('05/02/2027')
    const bouton = await deposerLAvis(1)
    expect(document.body.textContent).toContain('Déjà enregistrée à cette date, pour ce montant')
    await act(async () => { bouton.click() })
    expect(alerte).toHaveBeenCalledWith(expect.stringContaining('1 déjà enregistrée à cette date, pour ce montant (ignorée)'))
  })

  it('la prévisionnelle du même jour dit le montant qu’elle prend', async () => {
    faux.cotisations = [cotisation({ id: 'prev', echeance: '2027-01-20', montant_appele: 300, previsionnel: true })]
    faux.echeancesLues = [{ date: '2027-01-20', montant: 320, previsionnel: false }]
    monter()
    await screen.findByText('Prévisionnel')
    await deposerLAvis(1)
    expect(document.body.textContent?.replace(/\s/g, ' ')).toContain('Confirme la prévisionnelle de ce jour : 300,00 € → 320,00 €')
  })
})

// RELECTURE ADVERSE DU 12/12/2026, AVANT LE PREMIER PRATICIEN RÉEL : ce que l'onglet dit d'une connexion coupée, d'une lecture
// ratée, d'une année de l'onglet qui disparaît, d'un rattachement refusé, et l'accord d'un échec du lot.
describe('CotisationsTab — relecture adverse du 12/12/2026', () => {
  const COUPURE = 'TypeError: Load failed'
  const avis = (o: Partial<DocumentDivers> = {}): DocumentDivers => ({
    id: 'doc-1', dossier_id: 'dossier-de-test', sous_dossier_id: null, storage_path: 'dossier-de-test/documents/avis.pdf',
    storage_hash: 'h', nom_fichier: 'avis-urssaf.pdf', categorie: 'cotisation', attached_to_cotisation_id: null,
    created_at: '2026-03-01T09:00:00Z', ...o,
  })

  // Une échéance saisie dont la réponse se perd : le formulaire garde ses valeurs et « Ajouter » reste offert. Un second clic, sur ce
  // que la liste d'avant montrait, la créait DEUX fois (aucune unicité en base : deux fois en case BK). La relecture tranche.
  async function saisirEtAjouter() {
    await screen.findByText(/Ajouter une échéance/)
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Échéance'), { target: { value: '2026-06-05' } })
      fireEvent.change(screen.getByLabelText('Montant appelé'), { target: { value: '420' } })
    })
    await act(async () => { screen.getByRole('button', { name: 'Ajouter' }).click() })
  }
  const nombreDInsertions = () => faux.insertions.filter((i) => i.table === 'cotisations_declarees').length

  it('une échéance saisie dont la réponse se perd, mais écrite : la relecture la montre, le formulaire est vidé, aucun second ajout', async () => {
    faux.erreurInsertion = { message: COUPURE }
    // L'insertion est arrivée en base : seule sa réponse s'est perdue.
    faux.surInsertion = () => { faux.cotisations.push(cotisation({ id: 'cot-arrivee', echeance: '2026-06-05', montant_appele: 420 })) }
    monter()
    await saisirEtAjouter()

    const texte = document.body.textContent ?? ''
    expect(texte).not.toMatch(/Load failed/)
    expect(texte).toMatch(/La connexion à internet s’est coupée avant la réponse, mais la relecture montre l’échéance enregistrée/)
    // Relue : l'échéance arrivée se montre, et le formulaire ne la porte plus.
    expect(await screen.findByText('05/06/2026')).toBeTruthy()
    expect((screen.getByLabelText('Montant appelé') as HTMLInputElement).value).toBe('')
    faux.erreurInsertion = null
    faux.surInsertion = null
    await act(async () => { screen.getByRole('button', { name: 'Ajouter' }).click() })
    expect(nombreDInsertions()).toBe(1)
  })

  it('une échéance saisie dont la réponse se perd, non écrite : la relecture le dit, et « Ajouter » reste offert', async () => {
    faux.erreurInsertion = { message: COUPURE }
    monter()
    await saisirEtAjouter()
    expect(document.body.textContent).toMatch(/La connexion à internet s’est coupée avant la réponse, et la relecture ne montre pas l’échéance : elle n’est pas enregistrée, vous pouvez recommencer/)
    expect(document.body.textContent).not.toMatch(/Load failed/)
    expect((screen.getByLabelText('Montant appelé') as HTMLInputElement).value).toBe('420')
    expect((screen.getByRole('button', { name: 'Ajouter' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('une échéance saisie dont la réponse se perd et que la relecture ne tranche pas : « Ajouter » attend une lecture complète', async () => {
    faux.erreurInsertion = { message: COUPURE }
    faux.surInsertion = () => {
      faux.cotisations.push(cotisation({ id: 'cot-arrivee', echeance: '2026-06-05', montant_appele: 420 }))
      faux.muetApres = { cotisations_declarees: 0 }
    }
    monter()
    await saisirEtAjouter()
    expect(document.body.textContent).toMatch(/l’échéance est peut-être enregistrée\. .*La liste n’a pas pu être relue : « Ajouter » attend qu’elle le soit/)
    expect((screen.getByRole('button', { name: 'Ajouter' }) as HTMLButtonElement).disabled).toBe(true)
    faux.erreurInsertion = null
    await act(async () => { screen.getByRole('button', { name: 'Ajouter' }).click() })
    expect(nombreDInsertions()).toBe(1)
  })

  it('un échéancier dont la réponse se perd : la liste se relit, et un second clic ne le recrée pas', async () => {
    faux.cotisations = [cotisation({ id: 'cot-1', echeance: '2026-03-05' })]
    faux.echeancesLues = [
      { date: '2026-03-05', montant: 420, previsionnel: false },
      { date: '2026-04-05', montant: 420, previsionnel: false },
    ]
    monter()
    const champ = document.querySelector('input[type=file][accept=".pdf,.jpg,.jpeg,.png"]') as HTMLInputElement
    await screen.findByText(/Ajouter une échéance/)
    await act(async () => { fireEvent.change(champ, { target: { files: [new File(['%PDF'], 'avis.pdf', { type: 'application/pdf' })] } }) })
    const creer = await screen.findByRole('button', { name: /Créer 2 échéances/ })
    choisirLOrganismeDeLAvis()
    vi.spyOn(window, 'alert').mockImplementation(() => {})
    faux.erreurInsertion = { message: COUPURE }
    faux.surInsertion = () => { faux.cotisations.push(cotisation({ id: 'cot-2', echeance: '2026-04-05' })) }
    await act(async () => { creer.click() })

    expect(document.body.textContent).not.toMatch(/Load failed/)
    expect(document.body.textContent).toMatch(/les échéances sont peut-être créées/)
    // Relue : l'échéance arrivée se montre dans la liste, sous sa proposition.
    await waitFor(() => expect(screen.getAllByText('05/04/2026')).toHaveLength(2))
    faux.erreurInsertion = null
    faux.surInsertion = null
    await act(async () => { (screen.getByRole('button', { name: /Créer 2 échéances/ }) as HTMLButtonElement).click() })
    // La relecture porte l'échéance arrivée : rien ne se réinsère — sans elle, la cotisation compterait deux fois en BK.
    expect(faux.insertions.filter((i) => i.table === 'cotisations_declarees')).toHaveLength(1)
  })

  it('un retrait dont la réponse se perd ne se dit pas « pas pu être retirée »', async () => {
    faux.cotisations = [cotisation()]
    faux.erreurRpc = COUPURE
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()
    await cliquerRetirer()
    const texte = document.body.textContent ?? ''
    expect(texte).not.toMatch(/n’a pas pu être retirée/)
    expect(texte).not.toMatch(/Load failed/)
    expect(texte).toMatch(/le retrait est peut-être fait/)
  })

  it('un seul échec du lot s’accorde au singulier ; une coupure ne se dit pas « pas pu »', async () => {
    faux.cotisations = [cotisation({ id: 'cot-1' })]
    faux.lignes = [ligne({ id: 'l-1' })]
    faux.erreurRpc = 'L\'écriture de ce mouvement est validée : elle ne se remplace plus.'
    let alerte = ''
    vi.spyOn(window, 'alert').mockImplementation((m?: string) => { alerte = m ?? '' })
    monter()
    const ecrire = await screen.findByRole('button', { name: 'Écrire cette échéance' })
    await act(async () => { ecrire.click() })
    expect(alerte).toBe('0 échéance écrite sur 1. 1 n’a pas pu l’être : L\'écriture de ce mouvement est validée : elle ne se remplace plus.')

    faux.erreurRpc = COUPURE
    const encore = await screen.findByRole('button', { name: 'Écrire cette échéance' })
    await act(async () => { encore.click() })
    expect(alerte).not.toMatch(/pas pu|Load failed/)
    expect(alerte).toMatch(/0 échéance écrite sur 1 avant la coupure\. La connexion à internet s’est coupée avant la réponse : l’écriture de l’échéance est peut-être faite\. /)
  })

  // Relecture adverse du 13/12/2026 : le lot CONTINUAIT après la coupure et ne faisait que la compter, les suivantes partant dans le même
  // vide. Il s'arrête, comme celui des virements, et dit ce qui n'est pas parti.
  it('une écriture partie sans réponse arrête le lot : « N sur M avant la coupure », les suivantes jamais envoyées', async () => {
    faux.cotisations = [
      cotisation({ id: 'cot-1' }), cotisation({ id: 'cot-2', echeance: '2026-04-05' }), cotisation({ id: 'cot-3', echeance: '2026-05-05' }),
    ]
    faux.lignes = [
      ligne({ id: 'l-1' }), ligne({ id: 'l-2', cotisation_id: 'cot-2', date: '2026-04-06' }), ligne({ id: 'l-3', cotisation_id: 'cot-3', date: '2026-05-06' }),
    ]
    faux.coupureSurLigne = 'l-2'
    let alerte = ''
    vi.spyOn(window, 'alert').mockImplementation((m?: string) => { alerte = m ?? '' })
    monter()

    const bouton = await screen.findByRole('button', { name: 'Écrire les 3' })
    await act(async () => { bouton.click() })

    expect(alerte).toBe('1 échéance écrite sur 3 avant la coupure. La connexion à internet s’est coupée avant la réponse : '
      + 'l’écriture de l’échéance en cours est peut-être faite, les suivantes n’ont pas été envoyées. '
      + 'Relisez la liste une fois le réseau revenu, avant de recommencer.')
    expect(alerte).not.toMatch(/pas pu|Load failed/)
    expect(faux.rpcs.map((r) => r.args.p_ligne_bancaire_id)).toEqual(['l-1', 'l-2'])
  })

  it('l’année de l’onglet qui disparaît ne cache pas les autres échéances', async () => {
    faux.cotisations = [cotisation({ id: 'cot-25', echeance: '2025-03-05' }), cotisation({ id: 'cot-26', echeance: '2026-03-05' })]
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    monter()
    const onglet2025 = await screen.findByRole('tab', { name: '2025' })
    await act(async () => { onglet2025.click() })
    expect(screen.queryByText('05/03/2026')).toBeNull()
    await cliquerRetirer()
    // Le sélecteur s'est retiré (une seule année reste) : l'onglet revient à toutes les échéances, jamais « aucune ».
    expect(await screen.findByText('05/03/2026')).toBeTruthy()
    expect(screen.queryByText(/Aucune échéance enregistrée/)).toBeNull()
  })

  it('des échéances lues en partie n’affirment pas qu’il n’y en a aucune', async () => {
    faux.cotisations = [cotisation()]
    faux.muetApres = { cotisations_declarees: 0 }
    monter()
    await screen.findByText(/Les cotisations, leurs justificatifs et leurs paiements/)
    expect(screen.queryByText(/Aucune échéance enregistrée/)).toBeNull()
    expect(screen.getByText(/n’ont pas pu être lues en entier : aucune ne se montre ici/)).toBeTruthy()
  })

  it('un rattachement refusé ne laisse pas l’avis paraître attaché dans la liste de choix', async () => {
    faux.cotisations = [cotisation()]
    faux.documents = [avis()]
    faux.erreurMajDocument = { message: 'permission denied' }
    monter()
    const choix = await screen.findByDisplayValue('Attacher…') as HTMLSelectElement
    await act(async () => { fireEvent.change(choix, { target: { value: 'doc-1' } }) })
    expect(document.body.textContent).toMatch(/Le document n’a pas pu être rattaché : permission denied/)
    // Revenue sur « Attacher… » : le nom de l'avis n'y reste pas, comme s'il était joint.
    expect(choix.value).toBe('')
  })

  it('le nom d’un avis non rattaché : deux clics dans le même rendu n’ouvrent qu’une fois', async () => {
    apercu.appels = []; apercu.retenir = []
    faux.cotisations = [cotisation()]
    faux.documents = [avis()]
    monter()
    const lien = await screen.findByRole('link', { name: 'avis-urssaf.pdf' })
    act(() => { fireEvent.click(lien); fireEvent.click(lien) })
    expect(apercu.appels).toEqual(['dossier-de-test/documents/avis.pdf'])
    await act(async () => { apercu.retenir.forEach((r) => r()) })
    act(() => { fireEvent.click(lien) })
    expect(apercu.appels).toHaveLength(2)
    await act(async () => { apercu.retenir.forEach((r) => r()) })
  })

  it('un rattachement accepté attache l’avis', async () => {
    faux.cotisations = [cotisation()]
    faux.documents = [avis()]
    monter()
    const choix = await screen.findByDisplayValue('Attacher…')
    await act(async () => { fireEvent.change(choix, { target: { value: 'doc-1' } }) })
    expect(await screen.findByRole('button', { name: 'Détacher' })).toBeTruthy()
    expect(faux.documents[0].attached_to_cotisation_id).toBe('cot-1')
  })
})

// COT-DEBUT-Q1 (A) : la carte du début d'activité et de l'ACRE se monte dans l'onglet, même sans 2035 ni échéance.
describe('CotisationsTab — la carte des paramètres des cotisations', () => {
  it('montée sans échéance, pour l’année en cours ; puis pour l’exercice choisi, validé ou non', async () => {
    monter('tresorerie', [2025])
    expect((await screen.findByTestId('parametres-des-cotisations')).textContent).toBe(`${anneeDe(aujourdHuiAParis())}:ouvert`)
    cleanup()
    faux.cotisations = [cotisation({ id: 'cot-25', echeance: '2025-03-05' }), cotisation({ id: 'cot-26', echeance: '2026-03-05' })]
    monter('tresorerie', [2025])
    const onglet2025 = await screen.findByRole('tab', { name: '2025' })
    await act(async () => { onglet2025.click() })
    expect(screen.getByTestId('parametres-des-cotisations').textContent).toBe('2025:validé')
  })

  // JANV-Q3 (décision du cabinet du 19/12/2026) : sous « Toutes », la carte prend l'exercice que le cabinet clôt encore — le
  // 12 janvier 2027, 2026 tant qu'il n'est ni clos ni validé —, et non l'année en cours ; un exercice choisi reste le sien.
  it('le 12 janvier 2027, sous « Toutes » : l’exercice 2026 que le cabinet clôt encore ; 2027 choisi reste 2027', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-01-12T09:00:00Z'))
    try {
      faux.cotisations = [cotisation({ id: 'cot-26', echeance: '2026-03-05' }), cotisation({ id: 'cot-27', echeance: '2027-01-05' })]
      monter('tresorerie', [], 2026)
      expect((await screen.findByTestId('parametres-des-cotisations')).textContent).toBe('2026:ouvert')
      const onglet2027 = await screen.findByRole('tab', { name: '2027' })
      await act(async () => { onglet2027.click() })
      expect(screen.getByTestId('parametres-des-cotisations').textContent).toBe('2027:ouvert')
    } finally {
      vi.useRealTimers()
    }
  })

  // RELECTURE ADVERSE DU 18/12/2026 : le début d'activité et l'ACRE ne servent que l'estimation des cotisations (la tenue) ; au volet
  // social de Clôture, ils ne s'offraient que sous elle.
  it('un cabinet au socle seul : la carte ne se monte pas', async () => {
    render(
      <ModulesFournis etat={{ etat: 'lus', ouverts: [] }}>
        <AvecExercicesValides annees={[]}><CotisationsTab dossierId="dossier-de-test" modele={{ mode: 'tresorerie', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }} exerciceReclame={2026} /></AvecExercicesValides>
      </ModulesFournis>,
    )
    expect(await screen.findByText('Ajouter une échéance')).toBeTruthy()
    expect(screen.queryByTestId('parametres-des-cotisations')).toBeNull()
  })
})

// LE DÉPÔT D'UN AVIS AU CLAVIER (relevé au banc, 25/12/2026) : le champ de fichier était masqué (`display: none`) sous un libellé en
// forme de bouton — Tab ne le joignait pas ; pendant l'envoi, rien ne le disait désactivé ; après le dépôt, le focus retombait sur
// la page entière. Le champ natif sous son libellé (comme l'import des bordereaux), désactivé et occupé pendant l'envoi, et le
// focus perdu rendu au message de résultat (lib/focusApresGeste.ts). L'ouverture au clavier (Entrée, Espace) est celle du
// navigateur : le banc la joue (outils/captures/gestes.mjs, « gestes/deposer-un-avis »).
describe('CotisationsTab — le dépôt d’un avis au clavier', () => {
  const champ = () => screen.getByLabelText(/déposez un appel de cotisation/) as HTMLInputElement
  function retenirLEnvoi(): () => Promise<void> {
    let ouvrir = () => {}
    faux.porteEnvoi = new Promise<void>((resolve) => { ouvrir = resolve })
    return async () => {
      faux.porteEnvoi = null
      await act(async () => { ouvrir() })
    }
  }

  it('le champ est nommé par son libellé et joignable au clavier : ni masqué, ni hors du parcours', async () => {
    monter()
    await screen.findByText(/Ajouter une échéance/)
    const c = champ()
    expect(c.type).toBe('file')
    expect(c.hidden).toBe(false)
    expect(c.tabIndex).toBe(0)
    expect(c.disabled).toBe(false)
    for (let e: HTMLElement | null = c; e; e = e.parentElement) {
      expect(e.style.display).not.toBe('none')
      expect(e.getAttribute('aria-hidden')).not.toBe('true')
    }
    c.focus()
    expect(document.activeElement).toBe(c)
  })

  it('pendant l’envoi, le champ est désactivé et occupé, et l’envoi se dit ; après, il se rouvre', async () => {
    monter()
    await screen.findByText(/Ajouter une échéance/)
    const liberer = retenirLEnvoi()
    await act(async () => { fireEvent.change(champ(), { target: { files: [new File(['%PDF'], 'avis.pdf', { type: 'application/pdf' })] } }) })
    expect(champ().disabled).toBe(true)
    expect(champ().getAttribute('aria-busy')).toBe('true')
    expect(screen.getByRole('status', { name: '' }).textContent).toMatch(/Envoi de l’avis…/)
    await liberer()
    await waitFor(() => expect(champ().disabled).toBe(false))
    expect(champ().hasAttribute('aria-busy')).toBe(false)
  })

  it('après un dépôt réussi, le focus perdu va au message qui dit les échéances trouvées', async () => {
    faux.echeancesLues = [
      { date: '2026-03-05', montant: 420, previsionnel: false },
      { date: '2026-04-05', montant: 420, previsionnel: false },
    ]
    monter()
    await screen.findByText(/Ajouter une échéance/)
    const liberer = retenirLEnvoi()
    // Le navigateur retire le focus d'un champ qu'il désactive, et la page entière le reprend ; jsdom ne le fait pas : le geste
    // part ici d'un focus déjà perdu.
    expect(document.activeElement).toBe(document.body)
    await act(async () => { fireEvent.change(champ(), { target: { files: [new File(['%PDF'], 'avis.pdf', { type: 'application/pdf' })] } }) })
    await liberer()
    await waitFor(() => expect(document.activeElement?.textContent)
      .toMatch(/^L’avis est déposé\s: 2 échéances trouvées, à vérifier ci-dessous avant de les créer\.$/))
    expect(document.activeElement?.getAttribute('role')).toBe('status')
  })

  // L'ISSUE DU DÉPÔT EN TROIS (relecture du 25/12/2026) : une lecture ratée se disait « Aucune échéance n'y a été reconnue »,
  // comme un avis lu et vide. Chaque issue a sa phrase, et le focus perdu y va.
  async function deposerDepuisUnFocusPerdu() {
    monter()
    await screen.findByText(/Ajouter une échéance/)
    expect(document.activeElement).toBe(document.body)
    await act(async () => { fireEvent.change(champ(), { target: { files: [new File(['%PDF'], 'avis.pdf', { type: 'application/pdf' })] } }) })
  }

  it('un avis lu sans échéance reconnue le dit, et le focus va au message', async () => {
    await deposerDepuisUnFocusPerdu()
    await waitFor(() => expect(document.activeElement?.textContent).toMatch(/^L’avis est déposé et lu\. Aucune échéance n’y a été reconnue\s: saisissez-les ci-dessus/))
    expect(document.activeElement?.getAttribute('role')).toBe('status')
    expect(faux.envois).toHaveLength(1)
  })

  it('une lecture qui échoue ne se dit pas « aucune échéance reconnue » : la lecture n’a pas abouti, l’avis est déposé', async () => {
    faux.lectureEchoue = true
    await deposerDepuisUnFocusPerdu()
    await waitFor(() => expect(document.activeElement?.textContent)
      .toMatch(/^L’avis est déposé, mais la lecture n’a pas abouti\s: ses échéances n’ont pas pu être cherchées\s; saisissez-les ci-dessus/))
    expect(document.activeElement?.getAttribute('role')).toBe('status')
    expect(document.body.textContent).not.toMatch(/reconnue/)
    expect(document.body.textContent).not.toMatch(/Failed to fetch/)
    expect(faux.envois).toHaveLength(1)
  })

  it('un PDF trop lourd pour la lecture se dit déposé sans lecture, avec sa cause', async () => {
    faux.pdfTropLourd = true
    await deposerDepuisUnFocusPerdu()
    await waitFor(() => expect(document.activeElement?.textContent)
      .toMatch(/^L’avis est déposé sans lecture — PDF de plus de 10 Mo\s: ses échéances n’ont pas été cherchées/))
    expect(faux.extractions).toBe(0)
  })

  // Relecture adverse du 25/12/2026 : « Ignorer » retirait les échéances proposées, et la phrase « à vérifier ci-dessous avant de les
  // créer » restait, sous une carte qui n'était plus là.
  it('« Ignorer » retire aussi la phrase qui renvoyait aux échéances proposées', async () => {
    faux.echeancesLues = [
      { date: '2026-03-05', montant: 420, previsionnel: false },
      { date: '2026-04-05', montant: 420, previsionnel: false },
    ]
    monter()
    await screen.findByText(/Ajouter une échéance/)
    await act(async () => { fireEvent.change(champ(), { target: { files: [new File(['%PDF'], 'avis.pdf', { type: 'application/pdf' })] } }) })
    await screen.findByText(/2 échéances trouvées, à vérifier ci-dessous/)
    fireEvent.click(screen.getByRole('button', { name: 'Ignorer' }))
    expect(screen.queryByText(/échéances trouvées, à vérifier ci-dessous/)).toBeNull()
  })

  it('après un refus, le focus perdu va au refus', async () => {
    faux.erreurEnvoi = { message: 'stockage indisponible' }
    monter()
    await screen.findByText(/Ajouter une échéance/)
    expect(document.activeElement).toBe(document.body)
    await act(async () => { fireEvent.change(champ(), { target: { files: [new File(['%PDF'], 'avis.pdf', { type: 'application/pdf' })] } }) })
    await waitFor(() => expect(document.activeElement?.textContent).toMatch(/stockage indisponible/))
    expect(document.activeElement?.className).toBe('error-text')
  })

  it('un focus encore tenu ne se déplace pas, et deux dépôts dans le même act n’envoient qu’un fichier', async () => {
    monter()
    await screen.findByText(/Ajouter une échéance/)
    const recherche = document.querySelector('input[type=search], input[type=text]') as HTMLInputElement
    recherche.focus()
    await act(async () => {
      fireEvent.change(champ(), { target: { files: [new File(['%PDF'], 'avis.pdf', { type: 'application/pdf' })] } })
      fireEvent.change(champ(), { target: { files: [new File(['%PDF'], 'avis.pdf', { type: 'application/pdf' })] } })
    })
    await waitFor(() => expect(champ().disabled).toBe(false))
    expect(faux.envois).toHaveLength(1)
    expect(document.activeElement).toBe(recherche)
  })
})

// UNE CASE PAR LIGNE DANS LA CARTE DES ÉCHÉANCES PROPOSÉES (25/12/2026, lib/selectionDesEcheancesProposees.ts) : la lecture d'un
// avis de la CARPIMKO peut prendre une ligne de total ou une date limite pour une échéance ; le cabinet n'avait que « tout créer »
// ou « tout ignorer ». Une ligne décochée n'est ni créée, ni confirmée, ni utilisée pour remplacer une prévisionnelle. Données FICTIVES.
describe('CotisationsTab — une case par échéance proposée', () => {
  const creees = () => faux.insertions.filter((i) => i.table === 'cotisations_declarees').flatMap((i) => i.valeur as object[])
  const total = () => screen.getByText(/Total des lignes cochées/).textContent?.replace(/\s/g, ' ')
  async function deposer(lues: { date: string; montant: number; previsionnel: boolean }[], bouton: string) {
    faux.echeancesLues = lues
    monter()
    await screen.findByText(/Ajouter une échéance/)
    const champ = document.querySelector('input[type=file][accept=".pdf,.jpg,.jpeg,.png"]') as HTMLInputElement
    await act(async () => { fireEvent.change(champ, { target: { files: [new File(['%PDF'], 'avis.pdf', { type: 'application/pdf' })] } }) })
    const creer = await screen.findByRole('button', { name: bouton })
    choisirLOrganismeDeLAvis()
    return creer
  }

  it('une ligne décochée n’est pas écrite ; le bouton et le total suivent ; deux clics dans le même act n’écrivent qu’une fois', async () => {
    await deposer([
      { date: '2026-03-05', montant: 420, previsionnel: false },
      { date: '2026-04-05', montant: 410, previsionnel: false },
    ], 'Créer 2 échéances')
    expect(total()).toBe('Total des lignes cochées : 830,00 €')
    const case0405 = screen.getByRole('checkbox', { name: /Créer l’échéance du 05\/04\/2026 \(410,00\s€\)/ }) as HTMLInputElement
    expect(case0405.checked).toBe(true)
    await act(async () => { fireEvent.click(case0405) })
    expect(case0405.checked).toBe(false)
    expect(total()).toBe('Total des lignes cochées : 420,00 €')
    expect(case0405.closest('tr')?.textContent).toMatch(/Non retenue : ni créée, ni confirmée/)
    const bouton = screen.getByRole('button', { name: 'Créer 1 échéance' })
    await act(async () => { bouton.click(); bouton.click() })
    await waitFor(() => expect(screen.queryByText(/Échéances trouvées sur ce document/)).toBeNull())
    expect(creees()).toEqual([expect.objectContaining({ echeance: '2026-03-05', montant_appele: 420 })])
  })

  it('tout décoché : « Aucune échéance à créer », grisé, rien n’est écrit', async () => {
    await deposer([{ date: '2026-03-05', montant: 420, previsionnel: false }], 'Créer 1 échéance')
    await act(async () => { fireEvent.click(screen.getByRole('checkbox', { name: /05\/03\/2026/ })) })
    const bouton = screen.getByRole('button', { name: 'Aucune échéance à créer' })
    expect(bouton.hasAttribute('disabled')).toBe(true)
    expect(total()).toBe('Total des lignes cochées : 0,00 €')
    await act(async () => { bouton.click() })
    expect(creees()).toEqual([])
  })

  it('la ligne qui égale la somme des autres est décochée d’emblée et dite, et ne part pas', async () => {
    await deposer([
      { date: '2026-03-05', montant: 420, previsionnel: false },
      { date: '2026-04-05', montant: 420, previsionnel: false },
      { date: '2026-04-30', montant: 840, previsionnel: false },
    ], 'Créer 2 échéances')
    const caseDuTotal = screen.getByRole('checkbox', { name: /30\/04\/2026/ }) as HTMLInputElement
    expect(caseDuTotal.checked).toBe(false)
    expect(caseDuTotal.closest('tr')?.textContent).toMatch(/Peut-être le total de l’avis/)
    expect(screen.getByText(/Une ligne dont le montant égale la somme des autres lignes de l’avis est décochée d’emblée/)).toBeTruthy()
    expect(total()).toBe('Total des lignes cochées : 840,00 €')
    await act(async () => { screen.getByRole('button', { name: 'Créer 2 échéances' }).click() })
    await waitFor(() => expect(creees()).toHaveLength(2))
    expect(creees().map((c) => (c as { echeance: string }).echeance)).toEqual(['2026-03-05', '2026-04-05'])
  })

  it('une ligne décochée ne confirme ni ne remplace une prévisionnelle, et le sort des autres se rejuge sur la sélection', async () => {
    // La prévisionnelle du 20/02 : le 20/02 de l'avis la confirme, le 05/02 s'ajoute. Décocher le 20/02 : il ne confirme plus
    // rien, et le 05/02 la remplace — dit avant le clic, sur la sélection telle qu'elle part.
    faux.cotisations = [cotisation({ id: 'prev', echeance: '2026-02-20', montant_appele: 300, previsionnel: true })]
    await deposer([
      { date: '2026-02-05', montant: 320, previsionnel: false },
      { date: '2026-02-20', montant: 330, previsionnel: false },
    ], 'Créer 2 échéances')
    expect(screen.getByText(/Confirme la prévisionnelle de ce jour/)).toBeTruthy()
    expect(screen.queryByText(/Remplace la prévisionnelle/)).toBeNull()
    await act(async () => { fireEvent.click(screen.getByRole('checkbox', { name: /20\/02\/2026/ })) })
    expect(screen.queryByText(/Confirme la prévisionnelle de ce jour/)).toBeNull()
    expect(screen.getByText(/Remplace la prévisionnelle du 20\/02\/2026/)).toBeTruthy()
    await act(async () => { screen.getByRole('button', { name: 'Créer 1 échéance' }).click() })
    await waitFor(() => expect(faux.misesAJour.filter((m) => m.table === 'cotisations_declarees')).toHaveLength(1))
    expect(creees()).toEqual([])
    expect(faux.misesAJour.filter((m) => m.table === 'cotisations_declarees')).toEqual([
      { table: 'cotisations_declarees', valeur: { echeance: '2026-02-05', montant_appele: 320, previsionnel: false } },
    ])
  })

  it('décochée, la ligne qui confirmerait la prévisionnelle de son jour ne la touche pas', async () => {
    faux.cotisations = [cotisation({ id: 'prev', echeance: '2026-01-20', montant_appele: 300, previsionnel: true })]
    await deposer([
      { date: '2026-01-20', montant: 320, previsionnel: false },
      { date: '2026-03-05', montant: 420, previsionnel: false },
    ], 'Créer 2 échéances')
    await act(async () => { fireEvent.click(screen.getByRole('checkbox', { name: /20\/01\/2026/ })) })
    await act(async () => { screen.getByRole('button', { name: 'Créer 1 échéance' }).click() })
    await waitFor(() => expect(creees()).toHaveLength(1))
    expect(creees()).toEqual([expect.objectContaining({ echeance: '2026-03-05' })])
    expect(faux.misesAJour.filter((m) => m.table === 'cotisations_declarees')).toEqual([])
  })

  // VAGUE 100, cotisations-tab#1 : deux lignes définitives de l'avis à la date d'une prévisionnelle seule de son jour la
  // « confirmaient » chacune ; la seconde mise à jour ne la trouvait plus, ses 45 € se perdaient, et l'alerte disait la
  // prévisionnelle « changée depuis la lecture ».
  it('deux lignes du même jour ne confirment pas la même prévisionnelle : dit avant le clic, rien écrit sur elle, aucune fausse raison', async () => {
    faux.cotisations = [cotisation({ id: 'prev', echeance: '2027-02-05', montant_appele: 300, previsionnel: true })]
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    await deposer([
      { date: '2027-02-05', montant: 280, previsionnel: false },
      { date: '2027-02-05', montant: 45, previsionnel: false },
    ], 'Créer 2 échéances')
    expect(screen.queryByText(/Confirme la prévisionnelle de ce jour/)).toBeNull()
    expect(screen.getAllByText(/2 lignes de l’avis tombent sur la prévisionnelle de ce jour/)).toHaveLength(2)
    await act(async () => { screen.getByRole('button', { name: 'Créer 2 échéances' }).click() })
    await waitFor(() => expect(alerte).toHaveBeenCalled())
    expect(faux.misesAJour.filter((m) => m.table === 'cotisations_declarees')).toEqual([])
    expect(creees()).toEqual([])
    expect(faux.cotisations[0]).toEqual(expect.objectContaining({ montant_appele: 300, previsionnel: true }))
    const phrase = String(alerte.mock.calls[0][0])
    expect(phrase).not.toMatch(/changée depuis la lecture|déjà enregistrée/)
    expect(phrase).toMatch(/2 tombent sur une prévisionnelle qu’une autre ligne de l’avis confirmerait aussi/)
    alerte.mockRestore()
  })

  it('l’une des deux décochée, l’autre confirme la prévisionnelle comme hier', async () => {
    faux.cotisations = [cotisation({ id: 'prev', echeance: '2027-02-05', montant_appele: 300, previsionnel: true })]
    await deposer([
      { date: '2027-02-05', montant: 280, previsionnel: false },
      { date: '2027-02-05', montant: 45, previsionnel: false },
    ], 'Créer 2 échéances')
    await act(async () => { fireEvent.click(screen.getByRole('checkbox', { name: /45,00/ })) })
    expect(screen.getByText(/Confirme la prévisionnelle de ce jour/)).toBeTruthy()
    await act(async () => { screen.getByRole('button', { name: 'Créer 1 échéance' }).click() })
    await waitFor(() => expect(faux.misesAJour.filter((m) => m.table === 'cotisations_declarees')).toHaveLength(1))
    expect(faux.cotisations[0]).toEqual(expect.objectContaining({ montant_appele: 280, previsionnel: false }))
  })
})
