import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import FichePiece, { PIECE_CHANGEE_DEPUIS } from './FichePiece'
import { AVERTISSEMENT_PAIEMENT_DEFAIT } from '../../lib/controles'
import { MOTS_DES_REFUS_DE_LA_PROPOSITION } from '../../lib/propositionCategorie'
import type { Categorie, DeclarationEreportingHorsApplication, Piece, SourceDeclarationEreporting, TiersCategorie } from '../../lib/types'
import type { DonneesHorsDeFrance } from './FicheHorsDeFrance'
import { ECARTS_ET_DECLARATIONS_VIDES } from '../../test/ereportingDeLaPiece'
import { espionnerLesOnglets } from '../../test/ongletsOuverts'
import { TIERS_DES_PIECES_COMME_HIER, type TiersDesPiecesEnSante } from '../../lib/tiersDesPiecesEnSante'

// La fiche « hors de France » d'un dossier qui n'en a aucune, lue en entier : ce fichier ne la regarde pas
// (FicheHorsDeFrance.test.tsx le fait), il lui faut seulement de quoi monter la fiche de la pièce.
const HORS_DE_FRANCE: DonneesHorsDeFrance = {
  lecture: { fiches: [], taux: [], motif: null }, relire: async () => {}, anneeFigeante: null, gelIncomplet: null, pieces: [],
  ...ECARTS_ET_DECLARATIONS_VIDES,
}

// Le verrou d'exécution de l'enregistrement d'une pièce (CLAUDE.md, « un verrou d'exécution est un
// `useRef`, jamais un état React »). C'est le dernier des quatre verrous corrigés le 20/09/2026 à
// n'avoir aucun test, et celui dont le doublon coûte le plus cher : il crée une PIÈCE de plus sur le
// même justificatif, donc une charge comptée deux fois — en 2035 comme en balance.
//
// AUCUN TEST DE `src/lib` NE PEUT LE VOIR : toute la logique appelée derrière est juste, c'est le
// NOMBRE d'appels qui serait faux. Même famille que le défaut d'origine du projet, 141 lignes
// importées pour 78 fichiers, ici sur le chemin à l'unité.
//
// ET LE FORMULAIRE EST LE PIRE DÉCLENCHEUR, PAS LE DOUBLE CLIC : le bouton « Valider » est un
// `type="submit"` dans un `<form>`, donc deux « Entrée » rapprochés suffisent — geste bien plus
// banal que deux clics, comme pour `EnvoyerEmailModal`.

const faux = vi.hoisted(() => ({
  inserts: [] as unknown[],
  uploads: [] as string[],
  // Le type que porte chaque corps déposé : c'est lui que le stockage juge (lib/bornesStockage.ts, ligne 22.6).
  typesDeposes: [] as string[],
  suppressions: [] as unknown[],
  // Comme la base : une pièce déjà supprimée, la seconde suppression ne rend aucune ligne.
  partis: new Set<unknown>(),
  // La promesse du premier `insert` reste EN ATTENTE : c'est la fenêtre réelle pendant laquelle un
  // second envoi arrive. La résoudre tout de suite supprimerait la fenêtre que le verrou ferme.
  resoudreInsert: null as null | ((v: unknown) => void),
  updates: [] as unknown[],
  coupureUpdate: false,
  // LES PIÈCES EN BASE (audit du 28/11/2026) : chaque pièce que `pieceDeTest` fabrique y entre, sous son identifiant. La mise
  // à jour de la fiche APPLIQUE ses filtres (`.eq`, `.is`) à ces lignes et ne rend que celle qu'elle a écrite — une pièce
  // changée depuis la lecture n'en rend aucune, comme en base.
  base: new Map<string, Record<string, unknown>>(),
  // Les appels aux Edge Functions, et la réponse programmée par chaque test — `null` la laisse EN
  // ATTENTE, pour ouvrir la fenêtre pendant laquelle un second clic arrive.
  invocations: [] as { nom: string; corps: unknown }[],
  reponseFonction: null as null | { data: unknown; error: unknown },
  resoudreFonction: null as null | ((v: { data: unknown; error: unknown }) => void),
  // Le stockage : les chemins dont une adresse signée est demandée (ce qui est MONTRÉ), et ceux qu'on retire.
  cheminsSignes: [] as string[],
  urlSignee: false,
  retraits: [] as string[][],
  // Le stockage rend une liste vide, sans erreur, au retrait : il ne retire rien (DEPOT-EDGE-Q1).
  retraitSansEffet: false,
  // Ce que le stockage rend à l'envoi : rien (accepté) par défaut, ou l'erreur qu'un test lui fait rendre.
  erreurEnvoi: null as { message: string } | null,
  // Les lectures automatiques demandées — chacune FACTURÉE (OCR puis citation) —, la porte qui retient leur réponse, et
  // l'échec qu'un test peut leur faire rendre.
  extractions: 0,
  // Textract lit-il le fichier choisi, à l'enregistrement (lib/lectureAuDepot.ts, `lireAvantLeStockage`) ? Faux par défaut : les
  // cas d'hier enregistrent sans lecture, et leurs comptes de lectures ne changent pas.
  textractLit: false,
  porteExtraction: null as Promise<void> | null,
  erreurExtraction: null as Error | null,
  // Ce que la lecture rend : rien par défaut (le verrou ne regarde pas ce qu'elle lit), une date déduite pour D2.
  extractionRendue: {} as Record<string, unknown>,
  // LA NOTE INTERNE (`notes_internes`, espace client P0) : ce que rend sa lecture — `null` la laisse EN ATTENTE —, les
  // lectures demandées, les écritures envoyées et la réponse de chacune.
  noteLue: { data: null, error: null } as null | { data: unknown; error: unknown },
  resoudreNote: null as null | ((v: { data: unknown; error: unknown }) => void),
  // Toutes les lectures restées en attente, dans l'ordre : pour rendre une réponse APRÈS celle d'une lecture suivante.
  lecturesEnAttente: [] as ((v: { data: unknown; error: unknown }) => void)[],
  lecturesNote: [] as unknown[][],
  notesEcrites: [] as { ligne: unknown; options: unknown }[],
  reponseNoteEcrite: { error: null } as { error: unknown },
  // L'ordre des écritures, toutes tables confondues : la note part AVANT la pièce.
  ordre: [] as string[],
  // LE TEXTE LU AU REMPLACEMENT DU FICHIER (PIECE-TEXTE-Q1 (A)) : les textes écrits (`upsert`), les retraits (les filtres posés)
  // et la réponse de chacun.
  textesEcrits: [] as { ligne: Record<string, unknown>; options: unknown }[],
  textesRetires: [] as [string, unknown][][],
  erreurTexteEcrit: null as { message: string; code?: string } | null,
  erreurTexteRetire: null as { message: string; code?: string } | null,
}))

// Le refus d'un bordereau (BOR6, drapeau levé le 20/11/2026) lirait le PDF choisi par pdf.js, dont le premier chargement sous
// jsdom dépasse l'`act` du choix : ce test garde un verrou, pas la lecture (bornesStockageBordereaux.test.ts la garde) ;
// le PDF choisi n'est pas un bordereau.
vi.mock('../../lib/refusDesBordereauxLecture', () => ({ bordereauDansLeFichier: () => Promise.resolve(false) }))

// LA PHOTO HEIC CONVERTIE EN JPEG (drapeau `CONVERSION_HEIC_PREVUE`, lib/pieceADeposer.ts) : levé par un accesseur dans le seul
// bloc qui la joue, baissé partout ailleurs (l'état d'avant, à l'octet) ; la conversion du navigateur simulée (jsdom n'a pas de
// canevas), retenue par une porte que le test ouvre.
const conversionHeic = vi.hoisted(() => ({ prevue: false, porte: null as Promise<void> | null }))
vi.mock('../../lib/conversionHeicRegle', async (importOriginal) => {
  const reel = await importOriginal<typeof import('../../lib/conversionHeicRegle')>()
  return { ...reel, get CONVERSION_HEIC_PREVUE() { return conversionHeic.prevue } }
})
vi.mock('../../lib/conversionHeic', async (importOriginal) => {
  const reel = await importOriginal<typeof import('../../lib/conversionHeic')>()
  return {
    ...reel,
    convertirEnJpeg: async () => {
      await conversionHeic.porte
      return new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])], { type: 'image/jpeg' })
    },
  }
})

// L'état d'avant les achats du client : `ACHATS_DU_CLIENT_PREVUS` est LEVÉ depuis le 03/12/2026 (B4 en production, 287) ;
// ici forcé baissé — un drapeau levé garde son état d'avant éprouvé. La fiche sous le drapeau levé (la section « Achats du
// client », la lecture de la facture électronique reçue) se joue dans AchatDeLaPiece.test.tsx et FichePiece.factureRecue.test.tsx.
vi.mock('../../lib/achatsClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/achatsClient')>()), ACHATS_DU_CLIENT_PREVUS: false,
}))

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      if (table === 'pieces') {
        return {
          insert: (ligne: unknown) => {
            faux.inserts.push(ligne)
            return new Promise((resolve) => { faux.resoudreInsert = resolve })
          },
          update: (ligne: Record<string, unknown>) => {
            faux.updates.push(ligne)
            faux.ordre.push('pieces.update')
            const predicats: ((l: Record<string, unknown>) => boolean)[] = []
            const chaine = {
              eq: (colonne: string, valeur: unknown) => { predicats.push((l) => l[colonne] === valeur); return chaine },
              is: (colonne: string, valeur: null) => { predicats.push((l) => valeur === null && l[colonne] == null); return chaine },
              select: () => chaine,
              maybeSingle: () => {
                // La réponse perdue que le test pose : rien n'est rendu (l'écriture a pu se faire, ou non).
                if (faux.coupureUpdate) return Promise.resolve({ data: null, error: { message: 'TypeError: Load failed' } })
                const visee = [...faux.base.values()].find((l) => predicats.every((p) => p(l)))
                if (visee) Object.assign(visee, ligne)
                return Promise.resolve({ data: visee ? { id: visee.id } : null, error: null })
              },
            }
            return chaine
          },
          // Les AUTRES pièces du dossier qui désignent encore un fichier de la pièce supprimée (relecture du 12/12/2026, lot 35,
          // lib/fichierEncoreDesigne.ts) : un compte, sans ligne ; aucune ici.
          select: () => {
            const compte = {
              eq: () => compte,
              then: (suite: (r: { data: null; error: null; count: number }) => unknown) => Promise.resolve({ data: null, error: null, count: 0 }).then(suite),
            }
            return compte
          },
          // La suppression rend la ligne supprimée (`.select('id').maybeSingle()`) : c'est elle qui autorise le retrait
          // des fichiers. Le cas où la base n'en supprime aucune est joué dans `FichePiece.ecritures.test.tsx`.
          delete: () => ({
            eq: (_c: string, id: unknown) => {
              faux.suppressions.push(id)
              const deja = faux.partis.has(id)
              faux.partis.add(id)
              return { select: () => ({ maybeSingle: () => Promise.resolve({ data: deja ? null : { id }, error: null }) }) }
            },
          }),
        }
      }
      if (table === 'notes_internes') {
        return {
          select: (colonnes: string) => ({
            eq: (colonne: string, valeur: unknown) => ({
              maybeSingle: () => {
                faux.lecturesNote.push([colonnes, colonne, valeur])
                if (faux.noteLue) return Promise.resolve(faux.noteLue)
                return new Promise((resolve) => {
                  faux.resoudreNote = resolve
                  faux.lecturesEnAttente.push(resolve)
                })
              },
            }),
          }),
          upsert: (ligne: unknown, options: unknown) => {
            faux.notesEcrites.push({ ligne, options })
            faux.ordre.push('notes_internes.upsert')
            return Promise.resolve(faux.reponseNoteEcrite)
          },
        }
      }
      // Le texte lu d'une pièce d'achat, que la fiche « hors de France » lit pour ses signaux : aucun ici.
      // Le cache des cours (`lib/tauxChange.ts`) : illisible, sous un message anglais de la base — la conversion le dit.
      if (table === 'taux_change_bce') {
        const chaine = {
          eq: () => chaine,
          gte: () => chaine,
          lte: () => Promise.resolve({ data: null, error: { message: 'permission denied for table taux_change_bce', code: '42501' } }),
        }
        return { select: () => chaine }
      }
      if (table === 'piece_textes_ocr') {
        return {
          select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: null, error: null }) }) }),
          upsert: (ligne: Record<string, unknown>, options: unknown) => {
            faux.textesEcrits.push({ ligne, options })
            faux.ordre.push('piece_textes_ocr.upsert')
            return Promise.resolve({ error: faux.erreurTexteEcrit })
          },
          delete: () => {
            const filtres: [string, unknown][] = []
            faux.textesRetires.push(filtres)
            faux.ordre.push('piece_textes_ocr.delete')
            const chaine = {
              eq: (colonne: string, valeur: unknown) => { filtres.push([colonne, valeur]); return chaine },
              then: (suite: (r: { error: unknown; count: number | null }) => unknown) =>
                Promise.resolve({ error: faux.erreurTexteRetire, count: faux.erreurTexteRetire ? null : 1 }).then(suite),
            }
            return chaine
          },
        }
      }
      // Les documents du dossier qui désignent encore un fichier de la pièce supprimée (relecture du 12/12/2026,
      // lib/fichierEncoreDesigne.ts) : un compte, sans ligne ; aucun ici.
      if (table === 'documents_divers') {
        const chaine = {
          eq: () => chaine,
          then: (suite: (r: { data: null; error: null; count: number }) => unknown) => Promise.resolve({ data: null, error: null, count: 0 }).then(suite),
        }
        return { select: () => chaine }
      }
      // Volontairement bruyant : une table inattendue doit nommer ce que le test n'avait pas prévu,
      // plutôt que de rendre un objet vide et de faire échouer l'écran loin de la cause.
      throw new Error(`Table non attendue dans ce test : ${table}`)
    },
    storage: {
      from: () => ({
        upload: (chemin: string, corps?: Blob) => {
          faux.uploads.push(chemin)
          faux.typesDeposes.push(corps?.type ?? '(aucun corps)')
          return Promise.resolve({ error: faux.erreurEnvoi })
        },
        createSignedUrl: (chemin: string) => {
          faux.cheminsSignes.push(chemin)
          return Promise.resolve(faux.urlSignee
            ? { data: { signedUrl: `https://stockage.exemple/${chemin}` }, error: null }
            : { data: null, error: { message: 'non utilisé' } })
        },
        // Comme le stockage : les objets retirés, sous leur nom entier (lib/retraitDuDepot.ts lit cette liste).
        remove: (chemins: string[]) => {
          faux.retraits.push(chemins)
          return Promise.resolve({ data: faux.retraitSansEffet ? [] : chemins.map((name) => ({ name })), error: null })
        },
      }),
    },
    auth: { getUser: () => Promise.resolve({ data: { user: { id: 'u1' } } }) },
    functions: {
      invoke: (nom: string, options: { body: unknown }) => {
        faux.invocations.push({ nom, corps: options.body })
        if (faux.reponseFonction) return Promise.resolve(faux.reponseFonction)
        return new Promise((resolve) => { faux.resoudreFonction = resolve })
      },
    },
  },
}))

// Doublé plutôt que monté en vrai : un `AuthProvider` complet ferait dépendre ce test d'une session
// Supabase (CLAUDE.md). `monCabinetId` à null suffit — la règle de cabinet n'est de toute façon pas
// exercée ici, le champ tiers restant vide.
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ monCabinetId: null }) }))

// L'extraction est doublée pour ne rien facturer : ce test porte sur le NOMBRE d'enregistrements,
// pas sur ce que l'OCR lit.
vi.mock('../../lib/extraction', () => ({
  hashFichier: () => Promise.resolve('empreinte-de-test'),
  fichierDejaPresent: () => Promise.resolve(false),
  CODE_D_UN_BORDEREAU_LU: 'bordereau',
  textractPeutLire: () => faux.textractLit,
  pdfTropLourdPourEtreLu: () => false,
  extractPiece: async () => {
    faux.extractions += 1
    await faux.porteExtraction
    if (faux.erreurExtraction) throw faux.erreurExtraction
    return faux.extractionRendue
  },
}))

function monter(surEnregistree: () => void = () => {}) {
  faux.retraitSansEffet = false
  faux.erreurEnvoi = null
  faux.inserts = []
  faux.uploads = []
  faux.typesDeposes = []
  faux.resoudreInsert = null
  render(
    <FichePiece santeDuDossier={TIERS_DES_PIECES_COMME_HIER}
      dossierId="d1"
      horsDeFrance={HORS_DE_FRANCE}
      categories={[]}
      sousDossiers={[]}
      tiersCategories={[]}
      tiersCategoriesCabinet={[]}
      tiersConnus={[]}
      piece={null}
      commentaires={[]}
      onClose={() => {}}
      onSaved={surEnregistree}
      onCommentaireAjoute={() => {}}
      onCommentaireSupprime={() => {}}
    />,
  )

  // Les deux seules conditions que `save('validee')` exige : un fichier (création) et un TTC.
  const fichier = new File(['%PDF-1.4 facture'], 'facture.pdf', { type: 'application/pdf' })
  fireEvent.change(document.querySelector('#file')!, { target: { files: [fichier] } })
  fireEvent.change(document.querySelector('#ttc')!, { target: { value: '120.00' } })

  return screen.getByRole('button', { name: 'Valider' })
}

beforeEach(() => {
  // jsdom n'implémente pas `createObjectURL`, que l'aperçu appelle dès qu'un fichier est choisi.
  URL.createObjectURL = () => 'blob:apercu'
  URL.revokeObjectURL = () => {}
  faux.extractions = 0
  faux.textractLit = false
  faux.porteExtraction = null
  faux.erreurExtraction = null
  faux.extractionRendue = {}
  faux.noteLue = { data: null, error: null }
  faux.resoudreNote = null
  faux.lecturesEnAttente = []
  faux.lecturesNote = []
  faux.notesEcrites = []
  faux.reponseNoteEcrite = { error: null }
  faux.ordre = []
  faux.partis = new Set()
  faux.textesEcrits = []
  faux.textesRetires = []
  faux.erreurTexteEcrit = null
  faux.erreurTexteRetire = null
})

describe('FichePiece — le verrou d’enregistrement d’une pièce', () => {
  it("n'enregistre qu'une seule pièce quand le formulaire part deux fois de suite", async () => {
    const bouton = monter()

    // LES DEUX ENVOIS DANS LE MÊME `act` : deux `.click()` successifs ouvrent chacun leur `act`, qui
    // rend le composant en sortant — le second tomberait sur un bouton déjà re-rendu avec `saving` à
    // jour, et le test resterait VERT avec le défaut réinstallé (CLAUDE.md).
    await act(async () => { bouton.click(); bouton.click() })

    expect(faux.inserts).toHaveLength(1)
    // Le dépôt du fichier précède l'insertion : le compter aussi attrape un envoi qui aurait franchi
    // le verrou sans encore avoir atteint la base.
    expect(faux.uploads).toHaveLength(1)
  })

  // IL FAUT TROIS ENVOIS pour distinguer un verrou posé AVANT le `try` d'un verrou posé dedans : si
  // la pose vivait dans le `try`, le `return` du deuxième sortirait par le `finally`, qui relâcherait
  // le verrou du PREMIER — encore en cours — et le troisième repartirait pour une seconde pièce.
  // Avec deux envois seulement, la version fautive paraît correcte.
  it('un troisième envoi ne crée pas de seconde pièce', async () => {
    const bouton = monter()
    await act(async () => { bouton.click(); bouton.click(); bouton.click() })
    expect(faux.inserts).toHaveLength(1)
    expect(faux.uploads).toHaveLength(1)
  })

  it('relâche le verrou sur un échec, pour laisser réessayer', async () => {
    const bouton = monter()
    await act(async () => { bouton.click() })
    expect(faux.inserts).toHaveLength(1)

    // L'insertion répond une erreur : `save` la lève, l'attrape, et son `finally` doit relâcher le
    // verrou — sinon la fiche resterait bloquée jusqu'à sa réouverture, avec un justificatif déposé
    // dans le stockage et aucune ligne en base pour le relier (l'orphelin que ce dépôt connaît).
    await act(async () => { faux.resoudreInsert?.({ error: { message: 'Insertion refusée' } }) })
    expect(screen.getByText(/Insertion refusée/)).toBeTruthy()

    await act(async () => { screen.getByRole('button', { name: 'Valider' }).click() })
    expect(faux.inserts).toHaveLength(2)
  })

  // LE FICHIER QU'AUCUNE LIGNE NE DÉSIGNE (relecture adverse du chemin d'une pièce, 28/11/2026) : la base refusant la ligne,
  // le fichier déposé juste avant restait au stockage, et chaque nouvel essai en déposait un de plus — les trois autres dépôts
  // le retirent. Sur une RÉPONSE de la base seulement : une coupure laisse l'écriture incertaine, et le fichier reste.
  it('la base refuse la ligne : le fichier déposé est retiré ; une coupure le laisse', async () => {
    faux.retraits = []
    const bouton = monter()
    await act(async () => { bouton.click() })
    await act(async () => { faux.resoudreInsert?.({ error: { code: '42501', message: 'Refusée par la policy' } }) })
    expect(screen.getByText(/Refusée par la policy/)).toBeTruthy()
    expect(faux.uploads).toHaveLength(1)
    expect(faux.retraits).toEqual([[faux.uploads[0]]])
    expect(faux.uploads[0]).toMatch(/^d1\//)

    // Retiré, vérifié : l'erreur ne dit aucun fichier resté (DEPOT-EDGE-Q1).
    expect(document.querySelector('.error-text')?.textContent ?? screen.getByText(/Refusée par la policy/).textContent).not.toMatch(/retiré/)

    // Le second essai : une coupure (le client rend un code vide). Rien n'est retiré, et l'erreur le dit.
    await act(async () => { screen.getByRole('button', { name: 'Valider' }).click() })
    await act(async () => { faux.resoudreInsert?.({ error: { code: '', message: 'TypeError: Failed to fetch' } }) })
    expect(faux.uploads).toHaveLength(2)
    expect(faux.retraits).toHaveLength(1)
    expect(screen.getByText(/La connexion à internet s’est coupée/).textContent).toMatch(/^La connexion à internet s’est coupée\. Faute de réponse, on ne sait pas si la pièce a été enregistrée : le fichier envoyé n’a pas été retiré\.$/)
  })

  // Relecture adverse du câblage des gestes d'une pièce (12/12/2026) : l'issue inconnue d'une écriture partie se vérifie — la liste
  // se relit (la pièce, si elle a été créée, y paraît), un refus rendu ne la relit pas.
  it('une coupure après l’envoi de la ligne relit la liste ; un refus rendu, non', async () => {
    const surEnregistree = vi.fn()
    const bouton = monter(surEnregistree)
    await act(async () => { bouton.click() })
    await act(async () => { faux.resoudreInsert?.({ error: { code: '42501', message: 'Refusée par la policy' } }) })
    expect(surEnregistree).not.toHaveBeenCalled()
    await act(async () => { screen.getByRole('button', { name: 'Valider' }).click() })
    await act(async () => { faux.resoudreInsert?.({ error: { code: '', message: 'TypeError: Failed to fetch' } }) })
    expect(surEnregistree).toHaveBeenCalledTimes(1)
    expect(screen.getByText(/La connexion à internet s’est coupée/)).toBeTruthy()
  })

  // DEPOT-EDGE-Q1 (A), 01/12/2026 : le retrait se VÉRIFIE sur ce que le stockage rend retiré ; un fichier resté se dit.
  it('la base refuse la ligne et le stockage ne retire rien : l’erreur dit le fichier resté', async () => {
    faux.retraits = []
    const bouton = monter()
    faux.retraitSansEffet = true
    await act(async () => { bouton.click() })
    await act(async () => { faux.resoudreInsert?.({ error: { code: '42501', message: 'Refusée par la policy' } }) })
    expect(faux.retraits).toEqual([[faux.uploads[0]]])
    expect(screen.getByText(/Refusée par la policy/).textContent)
      .toMatch(/Le fichier envoyé n’a pas pu être retiré : il reste dans le dossier, sans pièce ni document qui le désigne\.$/)
  })

  // UN ENVOI COUPÉ AU MILIEU (relecture du 12/12/2026, la règle de l'import en lot) : le fichier a pu arriver au stockage sans que
  // sa réponse revienne. La phrase commune d'une coupure (« un enregistrement a peut-être abouti ») laissait croire la pièce peut-être
  // écrite ; aucune ligne n'a été tentée. Le fichier peut-être arrivé se dit, rien ne se retire.
  it('un envoi du fichier coupé au milieu : le fichier peut-être arrivé dit, aucune ligne tentée, rien de retiré', async () => {
    faux.retraits = []
    const bouton = monter()
    faux.erreurEnvoi = { message: 'TypeError: Failed to fetch' }
    const console_ = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      await act(async () => { bouton.click() })
      expect(faux.uploads).toHaveLength(1)
      expect(faux.inserts).toEqual([])
      expect(faux.retraits).toEqual([])
      expect(screen.getByText(/La connexion à internet s’est coupée/).textContent).toBe(
        'La connexion à internet s’est coupée. Faute de réponse, on ne sait pas si le fichier envoyé est arrivé : s’il l’est, il reste '
        + 'dans le dossier, sans pièce ni document qui le désigne.',
      )
    } finally {
      console_.mockRestore()
    }
  })

  // Le second chemin d'enregistrement de la même fiche, et il porte le MÊME verrou — un test qui
  // n'exercerait que « Valider » laisserait « Enregistrer sans valider » à découvert, alors que c'est le
  // geste le plus courant sur une pièce qu'on vient de déposer.
  it('couvre aussi l’enregistrement en brouillon', async () => {
    monter()
    const brouillon = screen.getByRole('button', { name: 'Enregistrer sans valider' })
    await act(async () => { brouillon.click(); brouillon.click(); brouillon.click() })
    expect(faux.inserts).toHaveLength(1)
  })
})

// « EXTRAIRE AUTOMATIQUEMENT » NE SE PROTÉGEAIT QUE PAR UN ÉTAT (09/10/2026). `disabled={extracting}` ne prend effet qu'au
// rendu suivant : deux clics du même rendu payaient deux lectures du même fichier — OCR puis citation par le modèle,
// chacune FACTURÉE —, et la plus lente des deux réécrivait les champs que l'opérateur avait peut-être déjà corrigés
// d'après la première. Le cas à TROIS clics est le seul à distinguer un verrou posé dans le `try`.
describe('FichePiece — le verrou de l’extraction automatique', () => {
  function retenirLExtraction(): () => Promise<void> {
    let ouvrir = () => {}
    faux.porteExtraction = new Promise<void>((resolve) => { ouvrir = resolve })
    return async () => {
      faux.porteExtraction = null
      await act(async () => { ouvrir() })
    }
  }
  function boutonDExtraction() {
    monter()
    return screen.getByRole('button', { name: '✨ Extraire automatiquement' }) as HTMLButtonElement
  }

  it('ne lit le fichier qu’une fois quand le bouton part deux fois dans le même rendu', async () => {
    const bouton = boutonDExtraction()
    const liberer = retenirLExtraction()

    await act(async () => { bouton.click(); bouton.click() })

    expect(faux.extractions).toBe(1)
    expect(bouton.disabled).toBe(true)
    expect(bouton.textContent).toBe('Extraction…')
    await liberer()
  })

  it('trois clics dans le même rendu ne le lisent qu’une fois', async () => {
    const bouton = boutonDExtraction()
    const liberer = retenirLExtraction()

    await act(async () => { bouton.click(); bouton.click(); bouton.click() })

    expect(faux.extractions).toBe(1)
    await liberer()
  })

  it('relâche le verrou sur un échec de la lecture, et le dit', async () => {
    faux.erreurExtraction = new Error('Le service de lecture ne répond pas.')
    const bouton = boutonDExtraction()

    await act(async () => { bouton.click() })
    expect(screen.getByText('Le service de lecture ne répond pas.')).toBeTruthy()
    await act(async () => { bouton.click() })

    expect(faux.extractions).toBe(2)
  })
})

// UNE CONFIRMATION NOMME CE QU'ON PERD — et celle-ci ne le faisait pas, sur le seul effet de la
// suppression qui ne se voit nulle part ensuite. `lignes_bancaires.piece_id` est en
// `ON DELETE SET NULL` : le mouvement rapproché sur cette pièce garde `statut = 'rapprochee'` et ne
// désigne plus rien. Le message d'avant disait même l'inverse — « cette pièce est liée à un
// rapprochement bancaire […] retirez d'abord ce lien » — alors que ce lien ne bloque RIEN : mesuré le
// 23/09/2026, aucune des cinq clés entrantes de `pieces` n'est en NO ACTION, donc 23503 ne peut pas
// se lever ici.
function pieceDeTest(o: Partial<Piece> = {}): Piece {
  const piece: Piece = {
    id: 'piece-1', dossier_id: 'd1', uploaded_by: null, source: 'upload',
    storage_path: 'd1/facture.pdf', nom_fichier: 'facture.pdf', storage_hash: null,
    date_piece: '2026-03-10', tiers: 'Fournisseur', montant_ht: null, montant_tva: null,
    montant_ttc: 120, devise: 'EUR', montant_devise: null, taux_change: null,
    conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'achat',
    statut: 'validee', confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null,
    identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, vente_hors_des_factures: false,
    created_at: '2026-03-10T09:00:00Z', updated_at: '2026-03-10T09:00:00Z', ...o,
  }
  // Une COPIE en base : la fiche garde la pièce qu'elle a lue, la base la ligne qu'une autre session peut changer.
  faux.base.set(piece.id, { ...piece })
  return piece
}

function monterSurPieceExistante() {
  faux.inserts = []
  faux.uploads = []
  faux.suppressions = []
  render(
    <FichePiece santeDuDossier={TIERS_DES_PIECES_COMME_HIER}
      dossierId="d1"
      horsDeFrance={HORS_DE_FRANCE}
      categories={[]}
      sousDossiers={[]}
      tiersCategories={[]}
      tiersCategoriesCabinet={[]}
      tiersConnus={[]}
      piece={pieceDeTest()}
      commentaires={[]}
      onClose={() => {}}
      onSaved={() => {}}
      onCommentaireAjoute={() => {}}
      onCommentaireSupprime={() => {}}
    />,
  )
  return screen.getByRole('button', { name: /Supprimer/ })
}

describe('FichePiece — supprimer une pièce dit ce que ça défait', () => {
  it('nomme le rapprochement bancaire défait dans la confirmation', async () => {
    const bouton = monterSurPieceExistante()
    let message = ''
    vi.spyOn(window, 'confirm').mockImplementation((m?: string) => { message = m ?? ''; return false })

    await act(async () => { bouton.click() })

    expect(message).toContain(AVERTISSEMENT_PAIEMENT_DEFAIT)
    expect(faux.suppressions).toHaveLength(0)
    // Le message d'avant envoyait chercher un lien à retirer qui ne bloque rien.
    expect(message).not.toMatch(/Retire d.abord ce lien/)
  })

  // GARDE SYMÉTRIQUE : sans elle, « la confirmation nomme ce qu'on perd » serait satisfait par un
  // bouton qui ne supprime JAMAIS.
  it('supprime bien quand on confirme', async () => {
    const bouton = monterSurPieceExistante()
    vi.spyOn(window, 'confirm').mockReturnValue(true)

    await act(async () => { bouton.click() })

    expect(faux.suppressions).toEqual(['piece-1'])
  })

  it('deux clics du même rendu ne suppriment qu’une fois, et ne disent pas un refus d’une pièce bien partie', async () => {
    // La suppression lit la ligne supprimée : sans verrou, le second envoi ne la trouvait plus, et la fiche disait « aucune
    // pièce supprimée » d'une pièce que le premier venait de supprimer (relecture du 12/12/2026).
    const bouton = monterSurPieceExistante()
    vi.spyOn(window, 'confirm').mockReturnValue(true)

    await act(async () => { bouton.click(); bouton.click() })

    expect(screen.queryByText(/supprimé aucune ligne/)).toBeNull()
    expect(faux.suppressions).toEqual(['piece-1'])
  })
})

// UNE FACTURE REÇUE DE LA PLATEFORME DU CLIENT (ligne 28.5) : son original XML ne se lit pas, sa version lisible si ;
// son fichier est l'original transmis, et ses champs viennent de la facture électronique elle-même. Ce que la fiche
// en montre, ce qu'elle n'offre pas, et ce qu'une suppression emporte.
function factureRecue(o: Partial<Piece> = {}): Piece {
  return pieceDeTest({
    source: 'plateforme', storage_path: 'd1/1-fa-42.xml', nom_fichier: 'FA-42.xml', lisible_path: 'd1/1-fa-42-lisible.pdf',
    flux_hote: 'pa.exemple.fr', flux_id: 'flux-1', statut: 'a_valider', ...o,
  })
}

function monterAvec(piece: Piece) {
  faux.cheminsSignes = []
  faux.retraits = []
  faux.suppressions = []
  render(
    <FichePiece santeDuDossier={TIERS_DES_PIECES_COMME_HIER}
      dossierId="d1"
      horsDeFrance={HORS_DE_FRANCE}
      categories={[]}
      sousDossiers={[]}
      tiersCategories={[]}
      tiersCategoriesCabinet={[]}
      tiersConnus={[]}
      piece={piece}
      commentaires={[]}
      onClose={() => {}}
      onSaved={() => {}}
      onCommentaireAjoute={() => {}}
      onCommentaireSupprime={() => {}}
    />,
  )
}

// CFCS-Q1 (12/11/2026) : une pièce que le client a posée dans d1 en nommant un fichier de d2 — la base ne le refuse pas.
describe('FichePiece — un chemin hors du dossier n’est jamais demandé au stockage (CFCS-Q1)', () => {
  it('l’aperçu ne signe ni l’original ni la version lisible d’un autre dossier, et ne recopie pas le chemin', async () => {
    faux.urlSignee = true
    monterAvec(factureRecue({ storage_path: 'd2/vol.xml', lisible_path: 'd2/vol-lisible.pdf' }))
    expect(await screen.findByText(/Aperçu indisponible : son chemin de stockage n’est pas dans ce dossier/)).toBeTruthy()
    expect(faux.cheminsSignes).toEqual([])
    expect(document.body.textContent).not.toContain('vol-lisible')
  })
})

describe('FichePiece — une facture reçue de la plateforme du client', () => {
  beforeEach(() => { faux.urlSignee = false })

  it('se montre par sa version lisible, et l’original transmis reste à portée d’un lien', async () => {
    faux.urlSignee = true
    monterAvec(factureRecue())
    expect(await screen.findByTitle('Aperçu de la pièce')).toBeTruthy()
    expect(faux.cheminsSignes).toEqual(['d1/1-fa-42-lisible.pdf'])
    expect(document.querySelector('iframe')?.getAttribute('src')).toBe('https://stockage.exemple/d1/1-fa-42-lisible.pdf')

    const onglets = espionnerLesOnglets()
    await act(async () => { screen.getByText('Voir l’original transmis (XML) ↗').click() })
    expect(faux.cheminsSignes).toEqual(['d1/1-fa-42-lisible.pdf', 'd1/1-fa-42.xml'])
    // L'onglet s'ouvre vide dans le clic, puis reçoit l'adresse signée (lib/apercu.ts).
    expect(onglets.appels).toEqual([{ url: '', cible: '_blank' }])
    expect(onglets.adresses()).toEqual(['https://stockage.exemple/d1/1-fa-42.xml'])
  })

  it('n’offre ni fichier à remplacer ni lecture automatique, et dit pourquoi', async () => {
    monterAvec(factureRecue())
    expect(screen.getByText(/Facture reçue de la plateforme du client \(pa\.exemple\.fr\) : FA-42\.xml\./)).toBeTruthy()
    expect(screen.getByText(/il ne se remplace pas ; et ses champs viennent de la facture électronique elle-même/)).toBeTruthy()
    expect(document.querySelector('#file')).toBeNull()
    expect(screen.queryByText('✨ Extraire automatiquement')).toBeNull()
  })

  it('supprimée, elle emporte ses deux fichiers', async () => {
    monterAvec(factureRecue())
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await act(async () => { screen.getByRole('button', { name: /Supprimer/ }).click() })
    expect(faux.suppressions).toEqual(['piece-1'])
    expect(faux.retraits).toEqual([['d1/1-fa-42.xml', 'd1/1-fa-42-lisible.pdf']])
  })

  // apercu-telechargement#1 : l'adresse de l'aperçu, signée au montage pour cinq minutes, expirait sous le lien « Ouvrir dans un
  // nouvel onglet », qui ouvrait alors l'erreur brute du stockage. Le geste signe une adresse neuve au clic (lib/apercu.ts).
  it('« Ouvrir dans un onglet » signe une adresse neuve au clic, pas celle du montage', async () => {
    faux.urlSignee = true
    monterAvec(pieceDeTest())
    expect(await screen.findByTitle('Aperçu de la pièce')).toBeTruthy()
    expect(faux.cheminsSignes).toEqual(['d1/facture.pdf'])
    expect(screen.queryByRole('link', { name: /Ouvrir dans un nouvel onglet/ })).toBeNull()
    const onglets = espionnerLesOnglets()
    await act(async () => { screen.getByRole('button', { name: 'Ouvrir dans un onglet ↗' }).click() })
    expect(faux.cheminsSignes).toEqual(['d1/facture.pdf', 'd1/facture.pdf'])
    expect(onglets.appels).toEqual([{ url: '', cible: '_blank' }])
    expect(onglets.adresses()).toEqual(['https://stockage.exemple/d1/facture.pdf'])
  })

  // GARDE SYMÉTRIQUE : une pièce déposée garde son fichier à remplacer, sa lecture automatique et son aperçu.
  it('une pièce déposée garde son fichier, sa lecture automatique et son seul fichier', async () => {
    faux.urlSignee = true
    monterAvec(pieceDeTest())
    expect(await screen.findByTitle('Aperçu de la pièce')).toBeTruthy()
    expect(faux.cheminsSignes).toEqual(['d1/facture.pdf'])
    expect(document.querySelector('#file')).not.toBeNull()
    expect(screen.getByText('✨ Extraire automatiquement')).toBeTruthy()
    expect(screen.queryByText(/Voir l’original transmis/)).toBeNull()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await act(async () => { screen.getByRole('button', { name: /Supprimer/ }).click() })
    expect(faux.retraits).toEqual([['d1/facture.pdf']])
  })
})

// « PROPOSER UNE CATÉGORIE » — la ligne 25 de la feuille de route, et le contrat de
// `lib/categorisationIa.ts` vu depuis l'écran. La fonction qui répond est doublée au niveau de
// `functions.invoke`, pas du module qui l'appelle : la vraie lecture de la réponse et le vrai message
// d'erreur tournent donc ici, et le CORPS envoyé est vérifié.
//
// Ce que ces tests gardent, qu'aucun test de `src/lib` ne peut voir : que la proposition ne REMPLIT
// le champ que sur le clic de l'opérateur et n'écrit RIEN en base ; qu'une règle apprise passe avant
// le modèle, qui coûte ; que le type affiché part avec la demande ; et que chaque clic — un appel
// facturé — passe par un verrou.

const CATEGORIES: Categorie[] = [
  { id: 'cat-fournitures', dossier_id: null, code: 'fournitures', libelle: 'Fournitures', ordre: 1, compte_comptable: '606000', poste_2035: 'Achats' },
  { id: 'cat-ventes', dossier_id: null, code: 'ventes', libelle: 'Ventes / prestations', ordre: 2, compte_comptable: '706000', poste_2035: 'Recettes' },
]

const RETENUE = { data: { issue: 'retenue', categorieId: 'cat-fournitures', indice: 'FOUR MICRO-ONDES' }, error: null }

function monterPourProposer(o: { piece?: Partial<Piece>; regles?: TiersCategorie[]; sansTexteLu?: boolean; sante?: TiersDesPiecesEnSante } = {}) {
  faux.inserts = []
  faux.updates = []
  faux.invocations = []
  faux.resoudreFonction = null
  render(
    <FichePiece santeDuDossier={o.sante ?? TIERS_DES_PIECES_COMME_HIER}
      dossierId="d1"
      horsDeFrance={HORS_DE_FRANCE}
      categories={CATEGORIES}
      sousDossiers={[]}
      tiersCategories={o.regles ?? []}
      tiersCategoriesCabinet={[]}
      tiersConnus={[]}
      piece={pieceDeTest({ tiers: 'Boulanger Marseille', statut: 'a_valider', ...o.piece })}
      commentaires={[]}
      onClose={() => {}}
      onSaved={() => {}}
      onCommentaireAjoute={() => {}}
      onCommentaireSupprime={() => {}}
      sansTexteLu={o.sansTexteLu}
    />,
  )
}

const champCategorie = () => document.querySelector<HTMLSelectElement>('#categorie')!
const boutonProposer = () => screen.queryByRole('button', { name: /Proposer une catégorie/ })

describe('FichePiece — proposer une catégorie', () => {
  beforeEach(() => { faux.reponseFonction = RETENUE })

  it('propose sur un clic, montre l’extrait qui la justifie, et ne remplit rien tout seul', async () => {
    monterPourProposer()
    await act(async () => { boutonProposer()!.click() })

    expect(faux.invocations).toEqual([{ nom: 'proposer-categorie', corps: { pieceId: 'piece-1', typePiece: 'achat' } }])
    // Le libellé de la liste de la fiche — « Fournitures » est aussi une option du champ.
    expect(document.querySelector('.proposition-categorie strong')?.textContent).toBe('Fournitures')
    expect(screen.getByText(/« FOUR MICRO-ONDES »/)).toBeTruthy()
    // Proposée n'est pas appliquée : le champ attend le clic.
    expect(champCategorie().value).toBe('')
    expect(faux.updates).toHaveLength(0)
    expect(faux.inserts).toHaveLength(0)
  })

  it('« Appliquer » remplit le champ — et n’enregistre toujours rien', async () => {
    monterPourProposer()
    await act(async () => { boutonProposer()!.click() })
    await act(async () => { screen.getByRole('button', { name: 'Appliquer cette catégorie' }).click() })

    expect(champCategorie().value).toBe('cat-fournitures')
    // Le bloc s'efface : une catégorie est choisie, il n'y a plus rien à proposer.
    expect(screen.queryByRole('button', { name: 'Appliquer cette catégorie' })).toBeNull()
    expect(faux.updates).toHaveLength(0)
    expect(faux.inserts).toHaveLength(0)
  })

  it('« Écarter » retirez la proposition sans rien appliquer', async () => {
    monterPourProposer()
    await act(async () => { boutonProposer()!.click() })
    await act(async () => { screen.getByRole('button', { name: 'Écarter' }).click() })

    expect(champCategorie().value).toBe('')
    expect(screen.queryByText(/FOUR MICRO-ONDES/)).toBeNull()
    expect(boutonProposer()).toBeTruthy()
  })

  it('envoie le type AFFICHÉ, et une proposition faite pour un autre type ne se montre plus', async () => {
    monterPourProposer()
    fireEvent.change(document.querySelector('#type')!, { target: { value: 'note_frais' } })
    await act(async () => { boutonProposer()!.click() })
    expect(faux.invocations[0].corps).toEqual({ pieceId: 'piece-1', typePiece: 'note_frais' })
    expect(screen.getByText(/FOUR MICRO-ONDES/)).toBeTruthy()

    // Repassée en « autre », la pièce ne se voit plus proposer la catégorie trouvée pour une note de frais. (En vente, le
    // bouton lui-même disparaît : PATIENT-Q1, plus bas.)
    fireEvent.change(document.querySelector('#type')!, { target: { value: 'autre' } })
    expect(screen.queryByText(/FOUR MICRO-ONDES/)).toBeNull()
    expect(boutonProposer()).toBeTruthy()
  })

  it('dit pourquoi une proposition est écartée, sans rien montrer à appliquer', async () => {
    faux.reponseFonction = { data: { issue: 'indice absent du texte', categorieId: null, indice: null }, error: null }
    monterPourProposer()
    await act(async () => { boutonProposer()!.click() })

    expect(screen.getByText(/l’extrait cité pour la justifier ne figure pas dans le document/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Appliquer cette catégorie' })).toBeNull()
  })

  it('dit l’erreur que la fonction a rendue, pas un repli', async () => {
    faux.reponseFonction = {
      data: null,
      error: { context: new Response(JSON.stringify({ error: 'Pièce introuvable.' }), { status: 404 }) },
    }
    monterPourProposer()
    await act(async () => { boutonProposer()!.click() })
    expect(screen.getByText('Pièce introuvable.')).toBeTruthy()
  })

  it('le délai de la plateforme (504 sans phrase, 546) se dit en français, sans renvoyer à une vérification', async () => {
    for (const statut of [504, 546]) {
      faux.reponseFonction = { data: null, error: new FunctionsHttpError(new Response('<html>Gateway Timeout</html>', { status: statut })) }
      monterPourProposer()
      await act(async () => { boutonProposer()!.click() })
      expect(screen.getByText(MOTS_DES_REFUS_DE_LA_PROPOSITION.delai)).toBeTruthy()
      expect(screen.queryByText(/Gateway|vérifier|abouti/)).toBeNull()
      cleanup()
    }
  })

  it('le 422 d’une pièce de vente dit la phrase de la fonction, et rien ne se pose', async () => {
    const phrase = 'Une pièce de vente ne reçoit pas de proposition de catégorie : son texte nommerait le client au modèle. Choisissez sa catégorie à la main.'
    faux.reponseFonction = { data: null, error: new FunctionsHttpError(new Response(JSON.stringify({ error: phrase }), { status: 422 })) }
    monterPourProposer()
    await act(async () => { boutonProposer()!.click() })
    expect(screen.getByText(phrase)).toBeTruthy()
    expect(champCategorie().value).toBe('')
    expect(faux.updates).toHaveLength(0)
    expect(faux.inserts).toHaveLength(0)
  })

  it('une catégorie proposée hors de la liste de la fiche ne se pose pas dans le champ', async () => {
    faux.reponseFonction = { data: { issue: 'retenue', categorieId: 'cat-inconnue', indice: 'FOUR MICRO-ONDES' }, error: null }
    monterPourProposer()
    await act(async () => { boutonProposer()!.click() })
    expect(screen.getByText(/n’est pas dans la liste de ce dossier/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Appliquer cette catégorie' })).toBeNull()
  })

  // LE VERROU : chaque clic est un appel au modèle FACTURÉ. Les clics partent dans le MÊME `act`, et
  // il en faut TROIS pour distinguer un verrou posé avant le `try` d'un verrou posé dedans.
  it('trois clics rapprochés ne font qu’un appel', async () => {
    faux.reponseFonction = null
    monterPourProposer()
    const bouton = boutonProposer()!
    await act(async () => { bouton.click(); bouton.click(); bouton.click() })
    expect(faux.invocations).toHaveLength(1)
    await act(async () => { faux.resoudreFonction?.(RETENUE) })
    expect(screen.getByText(/FOUR MICRO-ONDES/)).toBeTruthy()
  })

  it('relâche le verrou sur un échec, pour laisser réessayer', async () => {
    faux.reponseFonction = null
    monterPourProposer()
    await act(async () => { boutonProposer()!.click() })
    // Une connexion perdue, comme `invoke()` la rend : dite en français (lib/invokeErreur.ts), jamais « Failed to send… ».
    await act(async () => { faux.resoudreFonction?.({ data: null, error: new FunctionsFetchError(new TypeError('Failed to fetch')) }) })
    // Rien n'est écrit par la proposition : rien à vérifier avant de redemander (relecture adverse du 12/12/2026).
    expect(screen.getByText(MOTS_DES_REFUS_DE_LA_PROPOSITION.reseau)).toBeTruthy()
    expect(screen.queryByText(/vérifier|abouti/)).toBeNull()

    faux.reponseFonction = RETENUE
    await act(async () => { boutonProposer()!.click() })
    expect(faux.invocations).toHaveLength(2)
    expect(screen.getByText(/FOUR MICRO-ONDES/)).toBeTruthy()
  })

  it('une règle apprise passe avant le modèle : elle se propose, et le modèle n’est pas offert', async () => {
    const regle: TiersCategorie = {
      id: 'r1', dossier_id: 'd1', tiers_normalise: 'boulanger marseille', categorie_id: 'cat-fournitures', updated_at: '2026-03-01T00:00:00Z',
    }
    monterPourProposer({ regles: [regle] })
    expect(boutonProposer()).toBeNull()
    expect(screen.getByText(/Une règle apprise range ce fournisseur en/)).toBeTruthy()

    await act(async () => { screen.getByRole('button', { name: 'Appliquer cette catégorie' }).click() })
    expect(champCategorie().value).toBe('cat-fournitures')
    expect(faux.invocations).toHaveLength(0)
  })

  // GARDES SYMÉTRIQUES : sans elles, « le bouton s'affiche » serait satisfait par un bouton qui
  // s'afficherait partout — sur une pièce sans texte à citer, déjà catégorisée, ou pas encore créée.
  it('ne s’offre pas sur une pièce dont on SAIT qu’elle n’a pas de texte lu', () => {
    monterPourProposer({ sansTexteLu: true })
    expect(boutonProposer()).toBeNull()
  })

  it('ne s’offre pas quand une catégorie est déjà choisie', () => {
    monterPourProposer({ piece: { categorie_id: 'cat-ventes' } })
    expect(boutonProposer()).toBeNull()
  })

  it('ne s’offre pas sur une pièce en cours de création', () => {
    monter()
    expect(boutonProposer()).toBeNull()
  })

  // PATIENT-Q1 (A), 02/12/2026 : le texte d'une pièce de vente nomme le client — un patient chez un praticien de santé — et
  // ne part pas au modèle ; la fonction la refuse en 422, la fiche n'offre pas le bouton.
  it('ne s’offre pas sur une pièce de vente, ni sur une pièce que la fiche affiche en vente', async () => {
    monterPourProposer({ piece: { type_piece: 'vente' } })
    expect(boutonProposer()).toBeNull()
    // Le type changé à l'écran sans être enregistré : la pièce reste une vente pour la fonction, le bouton reste absent.
    fireEvent.change(document.querySelector('#type')!, { target: { value: 'achat' } })
    expect(boutonProposer()).toBeNull()
    cleanup()

    monterPourProposer()
    expect(boutonProposer()).toBeTruthy()
    fireEvent.change(document.querySelector('#type')!, { target: { value: 'vente' } })
    expect(boutonProposer()).toBeNull()
    expect(faux.invocations).toEqual([])
  })

  // PATIENT-CAT-Q1, L'ÉTAT D'HIER (le drapeau baissé, `comme_hier`), gardé tant que son code existe : sur une pièce « autre », le
  // bouton s'offre dans tout dossier, de santé compris, et le clic l'envoie.
  it('s’offre sur une pièce « autre » sous la règle d’hier, et le clic l’envoie (PATIENT-CAT-Q1, drapeau baissé)', async () => {
    monterPourProposer({ piece: { type_piece: 'autre', tiers: 'Mme PATIENTE DUPONT' } })
    await act(async () => { boutonProposer()!.click() })
    expect(faux.invocations).toEqual([{ nom: 'proposer-categorie', corps: { pieceId: 'piece-1', typePiece: 'autre' } }])
  })

  // PATIENT-CAT-Q1 (A), derrière `REFUS_DES_PIECES_AUTRES_EN_SANTE` (levée le 25/12/2026) : la fiche reçoit la règle de santé du
  // dossier de l'onglet (`useRegleDeSante`) ; drapeau levé, une pièce « autre » d'un dossier de santé — affichée ou enregistrée — n'a
  // pas le bouton, comme une pièce de vente ; un achat le garde ; un dossier hors santé, comme hier. Baissé : `comme_hier`, ci-dessus.
  it('sous la règle de santé : absent sur une pièce « autre », présent sur un achat et hors santé (PATIENT-CAT-Q1 (A))', () => {
    const SANTE: TiersDesPiecesEnSante = { etat: 'regle', sante: true }
    monterPourProposer({ piece: { type_piece: 'autre' }, sante: SANTE })
    expect(boutonProposer()).toBeNull()
    cleanup()
    monterPourProposer({ piece: { type_piece: 'achat' }, sante: SANTE })
    expect(boutonProposer()).not.toBeNull()
    cleanup()
    monterPourProposer({ piece: { type_piece: 'autre' }, sante: { etat: 'regle', sante: false } })
    expect(boutonProposer()).not.toBeNull()
    expect(faux.invocations).toEqual([])
  })
})

// UNE PIÈCE QU'UN EXERCICE VALIDÉ A FIGÉE (lib/validationExercice.ts, `piecesFigees`). La base refuse d'en changer la
// date, le tiers, le type, la catégorie, les montants ou le fichier, et de la supprimer (`garder_piece_validee`) ; ses
// notes et son sous-dossier restent libres. La fiche le dit, grise le reste, n'offre ni la suppression ni le brouillon,
// et n'envoie QUE ces deux champs — renvoyer tous les champs tels quels prendrait le risque d'un refus pour rien.
describe('FichePiece — une pièce figée par un exercice validé', () => {
  const SOUS_DOSSIERS = [{ id: 'sd-1', dossier_id: 'd1', nom: 'Véhicule', ordre: 1, created_at: '2026-01-01T09:00:00Z' }]
  function monterFigee(figeePar: string | null = "L'exercice 2025 est validé", o: Partial<Piece> = {}) {
    faux.updates = []
    faux.suppressions = []
    const fermee = vi.fn()
    const enregistree = vi.fn()
    render(
      <FichePiece santeDuDossier={TIERS_DES_PIECES_COMME_HIER}
        dossierId="d1"
        horsDeFrance={HORS_DE_FRANCE}
        categories={CATEGORIES}
        sousDossiers={SOUS_DOSSIERS}
        tiersCategories={[]}
        tiersCategoriesCabinet={[]}
        tiersConnus={[]}
        piece={pieceDeTest({ categorie_id: null, ...o })}
        commentaires={[]}
        onClose={fermee}
        onSaved={enregistree}
        onCommentaireAjoute={() => {}}
        onCommentaireSupprime={() => {}}
        figeePar={figeePar}
      />,
    )
    return { fermee, enregistree }
  }
  const champ = (id: string) => document.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(`#${id}`)!

  it('le dit, grise ce que la base refuserait, et laisse libres les notes et le sous-dossier', async () => {
    monterFigee()
    // La note se lit à part (sa table, que la validation ne fige pas) : le champ s'ouvre une fois lue.
    await act(async () => {})
    expect(screen.getByText(/L'exercice 2025 est validé : cette pièce justifie une écriture validée\. Sa date, son tiers, son type, sa catégorie, ses montants et son fichier ne changent plus/)).toBeTruthy()
    for (const id of ['file', 'date', 'type', 'tiers', 'categorie', 'ht', 'tva', 'ttc']) expect(champ(id).disabled, id).toBe(true)
    for (const id of ['notes', 'sousDossier']) expect(champ(id).disabled, id).toBe(false)
    expect(screen.queryByRole('button', { name: /Supprimer/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Enregistrer sans valider' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Valider' })).toBeNull()
    expect((screen.getByRole('button', { name: /Extraire automatiquement/ }) as HTMLButtonElement).disabled).toBe(true)
    // Ni la proposition d'une catégorie : elle ne pourrait pas se poser.
    expect(boutonProposer()).toBeNull()
  })

  it('« Enregistrer » n’envoie que la note interne et le sous-dossier, puis ferme la fiche', async () => {
    const { fermee, enregistree } = monterFigee()
    await act(async () => {})
    fireEvent.change(champ('notes'), { target: { value: 'Repas avec un confrère' } })
    fireEvent.change(champ('sousDossier'), { target: { value: 'sd-1' } })
    await act(async () => { screen.getByRole('button', { name: 'Enregistrer' }).click() })
    // La note dans sa table, que le client ne lit pas ; la pièce ne porte plus que son sous-dossier.
    expect(faux.notesEcrites).toEqual([{
      ligne: { dossier_id: 'd1', piece_id: 'piece-1', texte: 'Repas avec un confrère' }, options: { onConflict: 'piece_id' },
    }])
    expect(faux.updates).toEqual([{ sous_dossier_id: 'sd-1' }])
    expect(faux.ordre).toEqual(['notes_internes.upsert', 'pieces.update'])
    expect(enregistree).toHaveBeenCalledTimes(1)
    expect(fermee).toHaveBeenCalledTimes(1)
  })

  it('une coupure : la fiche reste ouverte, la liste se relit, et l’issue inconnue se dit en français', async () => {
    const { fermee, enregistree } = monterFigee()
    await act(async () => {})
    fireEvent.change(champ('sousDossier'), { target: { value: 'sd-1' } })
    faux.coupureUpdate = true
    try {
      await act(async () => { screen.getByRole('button', { name: 'Enregistrer' }).click() })
    } finally {
      faux.coupureUpdate = false
    }
    expect(enregistree).toHaveBeenCalledTimes(1)
    expect(fermee).not.toHaveBeenCalled()
    expect(screen.getByText(/La connexion à internet s’est coupée avant la réponse/).textContent).not.toMatch(/Load failed/)
  })

  it('trois envois rapprochés n’enregistrent qu’une fois', async () => {
    monterFigee()
    await act(async () => {})
    fireEvent.change(champ('notes'), { target: { value: 'Repas' } })
    const bouton = screen.getByRole('button', { name: 'Enregistrer' })
    await act(async () => { bouton.click(); bouton.click(); bouton.click() })
    expect(faux.updates).toHaveLength(1)
    expect(faux.notesEcrites).toHaveLength(1)
  })

  it('une pièce en devise figée ne se reconvertit plus — non figée, si', () => {
    const enDevise: Partial<Piece> = { devise: 'USD', montant_devise: 120, montant_ttc: 100, taux_change: 1.2, conversion_source: 'bce' }
    monterFigee(undefined, enDevise)
    expect((screen.getByRole('button', { name: /Convertir au taux du/ }) as HTMLButtonElement).disabled).toBe(true)
    cleanup()
    monterFigee(null, enDevise)
    expect((screen.getByRole('button', { name: /Convertir au taux du/ }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('un cache des cours illisible : « Convertir » le dit en français, sans le message de la base, et ne convertit rien', async () => {
    monterFigee(null, { devise: 'USD', montant_devise: 120, montant_ttc: 100, taux_change: 1.2, conversion_source: 'bce' })
    await act(async () => { screen.getByRole('button', { name: /Convertir au taux du/ }).click() })
    expect(screen.getByText(/Les taux de change n’ont pas pu être lus : rien n’a été converti/)).toBeTruthy()
    expect(screen.queryByText(/permission denied/)).toBeNull()
    expect((champ('ttc') as HTMLInputElement).value).toBe('100,00')
    expect((screen.getByRole('button', { name: /Convertir au taux du/ }) as HTMLButtonElement).disabled).toBe(false)
  })

  // Relecture du 18/12/2026 : le champ d'un montant est un texte (components/ChampNombre.tsx), que le navigateur ne réécrit plus à
  // la française ; un montant lu en base s'y écrivait « 378.80 ». Il s'écrit à la virgule, et se relit au même nombre.
  it('les montants lus en base s’écrivent à la virgule, au centime, dans leurs champs', () => {
    monterFigee(null, { montant_ht: 315.67, montant_tva: 63.13, montant_ttc: 378.8 })
    expect((champ('ht') as HTMLInputElement).value).toBe('315,67')
    expect((champ('tva') as HTMLInputElement).value).toBe('63,13')
    expect((champ('ttc') as HTMLInputElement).value).toBe('378,80')
    // Le TTC recalculé d'un HT retouché s'écrit de même.
    fireEvent.change(champ('ht'), { target: { value: '316,67' } })
    expect((champ('ttc') as HTMLInputElement).value).toBe('379,80')
  })

  // Le montant lu sur le document, à la française (parcours du banc, 01/12/2026) : « Montant lu sur le document : 108.00 USD. »
  it('une pièce en devise non convertie dit le montant lu avec la virgule décimale, jamais le point', () => {
    monterFigee(null, { devise: 'USD', montant_devise: 108, montant_ttc: null, taux_change: null, conversion_source: null })
    expect(screen.getByText(/Montant lu sur le document : 108,00\s?USD\./)).toBeTruthy()
    expect(screen.queryByText(/108\.00/)).toBeNull()
  })

  // Le garde symétrique : la même pièce, que rien ne fige, garde tous ses gestes.
  it('non figée, la même pièce se modifie, se valide et se supprime', () => {
    monterFigee(null)
    expect(screen.queryByText(/cette pièce justifie une écriture validée/)).toBeNull()
    for (const id of ['date', 'type', 'tiers', 'categorie', 'ttc']) expect(champ(id).disabled, id).toBe(false)
    expect(screen.getByRole('button', { name: /Supprimer/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Valider' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Enregistrer sans valider' })).toBeTruthy()
  })
})

// LA NOTE INTERNE, HORS DE PORTÉE DU CLIENT (espace client, étape P0, 09/10/2026). Elle ne vit plus sur la pièce, que le
// client du dossier lit, mais dans `notes_internes`, que le cabinet seul lit : la fiche la lit à part, ne l'offre qu'une
// fois LUE (un champ vide faute d'avoir lu l'effacerait au premier enregistrement), l'écrit AVANT la pièce et seulement
// si elle a changé, et ne pose plus jamais la colonne de la pièce.
describe('FichePiece — la note interne, hors de portée du client', () => {
  function monterNote(o: { piece?: Partial<Piece> | null } = {}) {
    faux.updates = []
    faux.inserts = []
    const modifiee = vi.fn()
    const fermee = vi.fn()
    const enregistree = vi.fn()
    render(
      <FichePiece santeDuDossier={TIERS_DES_PIECES_COMME_HIER}
        dossierId="d1"
        horsDeFrance={HORS_DE_FRANCE}
        categories={CATEGORIES}
        sousDossiers={[]}
        tiersCategories={[]}
        tiersCategoriesCabinet={[]}
        tiersConnus={[]}
        piece={o.piece === null ? null : pieceDeTest({ statut: 'a_valider', ...o.piece })}
        commentaires={[]}
        onClose={fermee}
        onSaved={enregistree}
        onCommentaireAjoute={() => {}}
        onCommentaireSupprime={() => {}}
        onModifiee={modifiee}
      />,
    )
    return { modifiee, fermee, enregistree }
  }
  const champNote = () => document.querySelector<HTMLTextAreaElement>('#notes')
  const enregistrer = () => screen.getByRole('button', { name: 'Enregistrer sans valider' })

  it('lit la note de CETTE pièce dans sa table, et l’offre une fois lue', async () => {
    faux.noteLue = null
    monterNote()
    expect(faux.lecturesNote).toEqual([['texte', 'piece_id', 'piece-1']])
    // Pas encore lue : le champ n'est pas offert, et le dit.
    expect(champNote()!.disabled).toBe(true)
    expect(champNote()!.placeholder).toBe('Lecture de la note…')
    await act(async () => { faux.resoudreNote!({ data: { texte: 'Vu avec le client le 3 mars.' }, error: null }) })
    expect(champNote()!.disabled).toBe(false)
    expect(champNote()!.value).toBe('Vu avec le client le 3 mars.')
    expect(screen.getByText(/Pour le cabinet seul : le client ne la lit pas\./)).toBeTruthy()
  })

  it('n’affiche plus l’ancienne colonne de la pièce, même remplie', async () => {
    // L'ancienne colonne n'est plus dans le type (P0, EC-Q7) : la ligne vient d'une base qui la porte encore, avant la
    // migration anciennes_notes_supprimees — une variable, que le type ne juge pas clé par clé comme un littéral.
    const ligneDAvant = { tiers: 'Fournisseur fictif', notes: 'ANCIENNE NOTE RESTÉE SUR LA PIÈCE' }
    monterNote({ piece: ligneDAvant })
    await act(async () => {})
    expect(champNote()!.value).toBe('')
    expect(screen.queryByDisplayValue('ANCIENNE NOTE RESTÉE SUR LA PIÈCE')).toBeNull()
  })

  it('pas encore lue, l’enregistrement de la pièce n’y touche pas', async () => {
    faux.noteLue = null
    const { fermee } = monterNote()
    await act(async () => { enregistrer().click() })
    expect(faux.notesEcrites).toEqual([])
    expect(faux.updates).toHaveLength(1)
    expect(faux.updates[0]).not.toHaveProperty('notes')
    expect(fermee).toHaveBeenCalledTimes(1)
  })

  it('illisible, elle dit pourquoi, ne s’offre pas, se relit sur un clic, et l’enregistrement n’y touche pas', async () => {
    faux.noteLue = { data: null, error: { message: 'permission denied for table notes_internes', code: '42501' } }
    monterNote()
    await act(async () => {})
    expect(champNote()).toBeNull()
    expect(screen.getByText(/La note interne n’a pas pu être lue \(permission denied for table notes_internes\)/)).toBeTruthy()
    faux.noteLue = { data: { texte: 'Relue.' }, error: null }
    await act(async () => { screen.getByRole('button', { name: 'Relire la note' }).click() })
    expect(faux.lecturesNote).toHaveLength(2)
    expect(champNote()!.value).toBe('Relue.')
  })

  // AUDIT DU 28/11/2026 (lib/versionLue.ts) : la mise à jour retient la pièce telle que lue. Ouverte dans un second onglet,
  // la fiche écrasait, champ par champ, une pièce modifiée depuis — et se fermait sur un « enregistrée » muet.
  it('une pièce changée depuis sa lecture n’est pas écrasée : rien n’est écrit, la liste se relit, la fiche le dit', async () => {
    faux.noteLue = { data: null, error: null }
    const { fermee, enregistree } = monterNote()
    await act(async () => {})
    // Une autre session change le tiers entre la lecture et le clic.
    Object.assign(faux.base.get('piece-1')!, { tiers: 'Autre fournisseur' })
    await act(async () => { enregistrer().click() })
    expect(faux.updates).toHaveLength(1)
    expect(faux.base.get('piece-1')!.tiers).toBe('Autre fournisseur')
    expect(screen.getByText(PIECE_CHANGEE_DEPUIS)).toBeTruthy()
    expect(fermee).not.toHaveBeenCalled()
    expect(enregistree).toHaveBeenCalledTimes(1)
  })

  it('illisible, l’enregistrement de la pièce part sans elle', async () => {
    faux.noteLue = { data: null, error: { message: 'permission denied for table notes_internes', code: '42501' } }
    const { fermee } = monterNote()
    await act(async () => {})
    await act(async () => { enregistrer().click() })
    expect(faux.notesEcrites).toEqual([])
    expect(faux.updates).toHaveLength(1)
    expect(faux.updates[0]).not.toHaveProperty('notes')
    expect(fermee).toHaveBeenCalledTimes(1)
  })

  it('modifiée, elle part AVANT la pièce, dans sa table, et la pièce ne porte plus la colonne', async () => {
    faux.noteLue = { data: { texte: 'Avant.' }, error: null }
    const { modifiee } = monterNote()
    await act(async () => {})
    expect(modifiee).toHaveBeenLastCalledWith(false)
    fireEvent.change(champNote()!, { target: { value: 'Après.' } })
    // La garde de sortie la compte comme une saisie à ne pas perdre.
    expect(modifiee).toHaveBeenLastCalledWith(true)
    await act(async () => { enregistrer().click() })
    expect(faux.ordre).toEqual(['notes_internes.upsert', 'pieces.update'])
    expect(faux.notesEcrites).toEqual([{ ligne: { dossier_id: 'd1', piece_id: 'piece-1', texte: 'Après.' }, options: { onConflict: 'piece_id' } }])
    expect(faux.updates[0]).not.toHaveProperty('notes')
  })

  it('inchangée, elle ne s’écrit pas ; effacée, elle s’écrit vide — jamais retirée', async () => {
    faux.noteLue = { data: { texte: 'À effacer.' }, error: null }
    monterNote()
    await act(async () => {})
    await act(async () => { enregistrer().click() })
    expect(faux.notesEcrites).toEqual([])
    cleanup()

    monterNote()
    await act(async () => {})
    fireEvent.change(champNote()!, { target: { value: '' } })
    await act(async () => { enregistrer().click() })
    expect(faux.notesEcrites).toEqual([{ ligne: { dossier_id: 'd1', piece_id: 'piece-1', texte: '' }, options: { onConflict: 'piece_id' } }])
  })

  it('refusée, elle dit la raison, la pièce n’est pas écrite, la fiche reste ouverte et le verrou se relâche', async () => {
    faux.noteLue = { data: { texte: '' }, error: null }
    faux.reponseNoteEcrite = { error: { message: 'new row violates row-level security policy for table "notes_internes"', code: '42501' } }
    const { fermee, enregistree } = monterNote()
    await act(async () => {})
    fireEvent.change(champNote()!, { target: { value: 'Une note.' } })
    await act(async () => { enregistrer().click() })
    expect(screen.getByText(/new row violates row-level security policy for table "notes_internes"/)).toBeTruthy()
    expect(faux.updates).toEqual([])
    expect(fermee).not.toHaveBeenCalled()
    expect(enregistree).not.toHaveBeenCalled()
    // La saisie reste, et un nouvel essai repart.
    expect(champNote()!.value).toBe('Une note.')
    faux.reponseNoteEcrite = { error: null }
    await act(async () => { enregistrer().click() })
    expect(faux.notesEcrites).toHaveLength(2)
    expect(faux.updates).toHaveLength(1)
  })

  it('une pièce en cours de création n’a pas encore de note : rien n’est lu ni offert', async () => {
    monterNote({ piece: null })
    await act(async () => {})
    expect(faux.lecturesNote).toEqual([])
    expect(champNote()).toBeNull()
  })

  // La fiche est clée par pièce dans PiecesTab ; le composant, lui, ne le suppose pas : passée d'une pièce à l'autre
  // sans se remonter, la réponse tardive de la pièce quittée ne déplace rien — ni la lecture, ni le texte du champ.
  it('une réponse pour une pièce déjà quittée ne déplace rien, quel que soit l’ordre des réponses', async () => {
    const props = {
      dossierId: 'd1', categories: CATEGORIES, sousDossiers: [], tiersCategories: [], tiersCategoriesCabinet: [], tiersConnus: [],
      horsDeFrance: HORS_DE_FRANCE, commentaires: [], onClose: () => {}, onSaved: () => {}, onCommentaireAjoute: () => {}, onCommentaireSupprime: () => {},
    }
    faux.noteLue = null
    const { rerender } = render(<FichePiece santeDuDossier={TIERS_DES_PIECES_COMME_HIER} {...props} piece={pieceDeTest({ id: 'piece-A', statut: 'a_valider' })} />)
    rerender(<FichePiece santeDuDossier={TIERS_DES_PIECES_COMME_HIER} {...props} piece={pieceDeTest({ id: 'piece-B', statut: 'a_valider' })} />)
    expect(faux.lecturesNote).toEqual([['texte', 'piece_id', 'piece-A'], ['texte', 'piece_id', 'piece-B']])
    const [repondreA, repondreB] = faux.lecturesEnAttente
    // B répond d'abord, puis A, en retard.
    await act(async () => { repondreB({ data: { texte: 'Note de B' }, error: null }) })
    await act(async () => { repondreA({ data: { texte: 'Note de A' }, error: null }) })
    expect(champNote()!.value).toBe('Note de B')
    expect(champNote()!.disabled).toBe(false)
    await act(async () => { enregistrer().click() })
    expect(faux.notesEcrites).toEqual([])

    cleanup()
    faux.lecturesEnAttente = []
    const second = render(<FichePiece santeDuDossier={TIERS_DES_PIECES_COMME_HIER} {...props} piece={pieceDeTest({ id: 'piece-A', statut: 'a_valider' })} />)
    second.rerender(<FichePiece santeDuDossier={TIERS_DES_PIECES_COMME_HIER} {...props} piece={pieceDeTest({ id: 'piece-B', statut: 'a_valider' })} />)
    const [tardiveA, lectureB] = faux.lecturesEnAttente
    // A répond pendant que B se lit encore : rien ne s'offre, et la note de A ne s'affiche pas sous B.
    await act(async () => { tardiveA({ data: { texte: 'Note de A' }, error: null }) })
    expect(champNote()!.disabled).toBe(true)
    expect(champNote()!.value).toBe('')
    await act(async () => { lectureB({ data: { texte: 'Note de B' }, error: null }) })
    expect(champNote()!.value).toBe('Note de B')

    cleanup()
    faux.lecturesEnAttente = []
    // A est lue, puis la fiche passe à B : tant que B se lit, la note de A ne s'offre pas — ni ne s'écrirait sur B.
    const troisieme = render(<FichePiece santeDuDossier={TIERS_DES_PIECES_COMME_HIER} {...props} piece={pieceDeTest({ id: 'piece-A', statut: 'a_valider' })} />)
    await act(async () => { faux.lecturesEnAttente[0]({ data: { texte: 'Note de A' }, error: null }) })
    expect(champNote()!.value).toBe('Note de A')
    troisieme.rerender(<FichePiece santeDuDossier={TIERS_DES_PIECES_COMME_HIER} {...props} piece={pieceDeTest({ id: 'piece-B', statut: 'a_valider' })} />)
    expect(champNote()!.disabled).toBe(true)
    expect(champNote()!.value).toBe('')
    await act(async () => { enregistrer().click() })
    expect(faux.notesEcrites).toEqual([])
    await act(async () => { faux.lecturesEnAttente[1]({ data: { texte: 'Note de B' }, error: null }) })
    expect(champNote()!.value).toBe('Note de B')
  })
})

// LA FICHE « FOURNISSEUR ÉTABLI HORS DE FRANCE » DANS LA FICHE DE LA PIÈCE (ligne 28.5, e-reporting, étape e3). La
// section a ses propres tests (FicheHorsDeFrance.test.tsx) ; ici, ce que la fiche de la pièce en fait : la confirmation
// de la suppression NOMME la fiche que la cascade emporte, une saisie du type ou des montants suspend la fiche (la base
// la compare à la pièce enregistrée), et une saisie de fiche en cours garde le volet comme le reste.
describe('FichePiece — la fiche « hors de France » de la pièce', () => {
  const AVEC_FICHE: DonneesHorsDeFrance = {
    ...HORS_DE_FRANCE,
    lecture: {
      fiches: [
        {
          id: 'f1', dossier_id: 'd1', piece_id: 'piece-1', remplace_id: null, numero: 'INV-2026-0042', date_facture: '2026-03-01',
          type_document: '380', facture_origine_numero: null, facture_origine_date: null, devise: 'EUR', pays: 'IE',
          schema_identifiant: '0223', identifiant: 'IE1234567WA', nature: 'services', autoliquidation: true, date_operation: null,
          periode_debut: null, periode_fin: null, cree_par: null, cree_le: '2026-03-11T08:00:00Z', retire_le: null, retire_par: null,
        },
      ],
      taux: [{ fiche_id: 'f1', dossier_id: 'd1', code_tva: 'AE', taux: 0, base: 120, tva: 0, motif_code: null, motif_texte: null }],
      motif: null,
    },
  }

  function monterAvecFiche(horsDeFrance: DonneesHorsDeFrance, onModifiee?: (m: boolean) => void) {
    faux.suppressions = []
    render(
      <FichePiece santeDuDossier={TIERS_DES_PIECES_COMME_HIER}
        dossierId="d1" horsDeFrance={horsDeFrance} categories={[]} sousDossiers={[]} tiersCategories={[]}
        tiersCategoriesCabinet={[]} tiersConnus={[]} piece={pieceDeTest({ statut: 'a_valider' })} commentaires={[]}
        onClose={() => {}} onSaved={() => {}} onCommentaireAjoute={() => {}} onCommentaireSupprime={() => {}} onModifiee={onModifiee}
      />,
    )
  }

  async function messageDeSuppression(horsDeFrance: DonneesHorsDeFrance): Promise<string> {
    monterAvecFiche(horsDeFrance)
    let message = ''
    vi.spyOn(window, 'confirm').mockImplementation((m?: string) => { message = m ?? ''; return false })
    await act(async () => { screen.getByRole('button', { name: 'Supprimer' }).click() })
    vi.restoreAllMocks()
    cleanup()
    return message
  }

  it('la confirmation de la suppression nomme la fiche emportée, ou dit qu’elle ne la sait pas', async () => {
    expect(await messageDeSuppression(AVEC_FICHE)).toContain(
      'Sa fiche « fournisseur établi hors de France » — la facture n° INV-2026-0042 du 01/03/2026 (Irlande) — est supprimée avec elle.',
    )
    expect(await messageDeSuppression({ ...HORS_DE_FRANCE, lecture: null })).toContain('n’ont pas pu être lues en entier')
    expect(await messageDeSuppression(HORS_DE_FRANCE)).not.toContain('fournisseur établi hors de France')
    expect(faux.suppressions).toEqual([])
  })

  it('suspend la fiche tant que le type ou les montants de la pièce portent une saisie', async () => {
    monterAvecFiche(HORS_DE_FRANCE)
    await act(async () => {})
    expect(screen.getByRole('button', { name: 'Saisir la fiche' })).toBeTruthy()
    fireEvent.change(document.querySelector('#ttc')!, { target: { value: '130' } })
    expect(screen.getByText(/Enregistrez d’abord la pièce/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Saisir la fiche' })).toBeNull()
    fireEvent.change(document.querySelector('#ttc')!, { target: { value: '120' } })
    expect(screen.getByRole('button', { name: 'Saisir la fiche' })).toBeTruthy()
  })

  it('une saisie de fiche en cours garde le volet, et ne le garde plus une fois abandonnée', async () => {
    const modifiee = vi.fn()
    monterAvecFiche(HORS_DE_FRANCE, modifiee)
    await act(async () => {})
    await act(async () => { screen.getByRole('button', { name: 'Saisir la fiche' }).click() })
    expect(modifiee).toHaveBeenLastCalledWith(false)
    fireEvent.change(screen.getByLabelText('Numéro de la facture'), { target: { value: 'INV-1' } })
    expect(modifiee).toHaveBeenLastCalledWith(true)
    await act(async () => { screen.getByRole('button', { name: 'Abandonner la saisie' }).click() })
    expect(modifiee).toHaveBeenLastCalledWith(false)
  })
})

// LA PIÈCE DONT LA FICHE EST DÉCLARÉE NE SE SUPPRIME PLUS (ligne 28.5, étape e5c ; hypothèse E5-Q6, `garder_piece_declaree`) :
// la fiche de la pièce le dit sous les mots de la base, avec les bornes de la période, et n'offre pas « Supprimer » ; une
// déclaration remplacée ou d'une autre pièce ne la retient pas ; des fiches ou des déclarations lues en partie — ou pas
// encore — ne disent rien d'elle, et la confirmation de la suppression le dit plutôt que de se taire.
describe('FichePiece — la pièce dont la fiche est déclarée à l’e-reporting', () => {
  const FICHE = {
    id: 'f1', dossier_id: 'd1', piece_id: 'piece-1', remplace_id: null, numero: 'INV-2026-0042', date_facture: '2026-03-01',
    type_document: '380' as const, facture_origine_numero: null, facture_origine_date: null, devise: 'EUR', pays: 'IE',
    schema_identifiant: '0223' as const, identifiant: 'IE1234567WA', nature: 'services' as const, autoliquidation: true, date_operation: null,
    periode_debut: null, periode_fin: null, cree_par: null, cree_le: '2026-03-11T08:00:00Z', retire_le: null, retire_par: null,
  }
  const DECLARATION: DeclarationEreportingHorsApplication = {
    id: 'dec-1', dossier_id: 'd1', objet: 'achats', periode_debut: '2027-10-01', periode_fin: '2027-10-31', regime_id: 'r1',
    type_transmission: 'IN', remplace_id: null, canal: 'manuel', plateforme: 'Plateforme fictive', contenu: {}, empreinte: 'a'.repeat(64),
    nb_operations: 1, etat: 'declaree', note: null, cree_par: null, cree_le: '2027-11-02T09:00:00Z',
  }
  const SOURCE: SourceDeclarationEreporting = { declaration_id: 'dec-1', dossier_id: 'd1', genre: 'fiche', source_id: 'f1' }
  const lue = <T,>(lignes: T[]) => ({ lignes, complete: true, motif: null })
  const DECLAREE: DonneesHorsDeFrance = {
    ...HORS_DE_FRANCE,
    lecture: { fiches: [FICHE], taux: [], motif: null },
    declarations: { declarations: lue([DECLARATION]), sources: lue([SOURCE]), motif: null },
  }
  const LIMITE = 'Cette pièce est déclarée à l\'e-reporting des achats du 01/10/2027 au 31/10/2027 : elle ne se supprime plus, sauf avec son dossier — une erreur se corrige par une déclaration rectificative de la période.'

  function monter(horsDeFrance: DonneesHorsDeFrance) {
    faux.suppressions = []
    render(
      <FichePiece santeDuDossier={TIERS_DES_PIECES_COMME_HIER}
        dossierId="d1" horsDeFrance={horsDeFrance} categories={[]} sousDossiers={[]} tiersCategories={[]}
        tiersCategoriesCabinet={[]} tiersConnus={[]} piece={pieceDeTest({ statut: 'a_valider' })} commentaires={[]}
        onClose={() => {}} onSaved={() => {}} onCommentaireAjoute={() => {}} onCommentaireSupprime={() => {}}
      />,
    )
  }

  it('dit que la pièce est déclarée, sous les mots de la base, et n’offre pas « Supprimer »', async () => {
    monter(DECLAREE)
    await act(async () => {})
    expect(screen.getByText(LIMITE).className).toBe('fiche-piece-figee')
    expect(screen.queryByRole('button', { name: 'Supprimer' })).toBeNull()
    expect(faux.suppressions).toEqual([])
  })

  it.each([
    ['une déclaration remplacée', { ...DECLAREE, declarations: { declarations: lue([{ ...DECLARATION, etat: 'remplacee' as const }]), sources: lue([SOURCE]), motif: null } }],
    ['la fiche d’une autre pièce', { ...DECLAREE, lecture: { fiches: [{ ...FICHE, piece_id: 'autre' }], taux: [], motif: null } }],
    ['une source qui n’est pas une fiche', { ...DECLAREE, declarations: { declarations: lue([DECLARATION]), sources: lue([{ ...SOURCE, genre: 'facture' as const }]), motif: null } }],
    ['une pièce sans fiche', { ...HORS_DE_FRANCE }],
  ])('%s ne retient pas la pièce : « Supprimer » reste offert, sans la phrase de la base', async (_nom, donnees) => {
    monter(donnees)
    await act(async () => {})
    expect(screen.queryByText(LIMITE)).toBeNull()
    expect(screen.getByRole('button', { name: 'Supprimer' })).toBeTruthy()
  })

  it.each([
    ['des déclarations pas encore lues', { ...DECLAREE, declarations: null }],
    ['des déclarations lues en partie', { ...DECLAREE, declarations: { declarations: lue([DECLARATION]), sources: lue([SOURCE]), motif: 'x' } }],
    ['des déclarations lues en partie (déclarations)', { ...DECLAREE, declarations: { declarations: { lignes: [DECLARATION], complete: false, motif: 'tronquée' }, sources: lue([SOURCE]), motif: 'tronquée' } }],
    ['des sources lues en partie', { ...DECLAREE, declarations: { declarations: lue([DECLARATION]), sources: { lignes: [SOURCE], complete: false, motif: 'tronquée' }, motif: 'tronquée' } }],
    ['des fiches lues en partie', { ...DECLAREE, lecture: { fiches: [FICHE], taux: [], motif: 'tronquée' } }],
    ['des fiches pas encore lues', { ...DECLAREE, lecture: null }],
  ])('%s : on ne sait pas, la confirmation de la suppression le dit — la base reste juge', async (_nom, donnees) => {
    monter(donnees)
    let message = ''
    vi.spyOn(window, 'confirm').mockImplementation((m?: string) => { message = m ?? ''; return false })
    await act(async () => { screen.getByRole('button', { name: 'Supprimer' }).click() })
    expect(message).toContain('Les fiches « hors de France » ou les déclarations d’e-reporting du dossier n’ont pas pu être lues en entier : si la fiche de cette pièce est déclarée, l’application refuse de la supprimer.')
    expect(screen.queryByText(LIMITE)).toBeNull()
    expect(faux.suppressions).toEqual([])
  })

  it('lues en entier et sans déclaration, la confirmation ne dit rien de l’e-reporting', async () => {
    monter({ ...DECLAREE, declarations: { declarations: lue([]), sources: lue([]), motif: null } })
    let message = ''
    vi.spyOn(window, 'confirm').mockImplementation((m?: string) => { message = m ?? ''; return false })
    await act(async () => { screen.getByRole('button', { name: 'Supprimer' }).click() })
    expect(message).not.toContain('e-reporting')
  })
})

// LES BORNES DU SEAU DES PIÈCES (ligne 22.6). Le champ « Fichier » ne proposait que des PDF et des images, mais
// n'importe quel fichier passait par « Tous les fichiers », de n'importe quel poids. Le choix se juge tout de suite :
// hors des bornes, le refus se dit sous le champ, avec le poids et la borne, et le fichier n'est pas retenu ; dans les
// bornes, il part sous le type que l'application décide.
describe('FichePiece — les bornes du seau', () => {
  function monterSansFichier() {
    monter()
    // `monter` choisit un PDF : on en choisit un autre, comme l'opérateur qui se reprend.
    return document.querySelector('#file') as HTMLInputElement
  }

  it('un fichier trop lourd : refusé dès le choix, dit sous le champ, et rien ne part', async () => {
    const champ = monterSansFichier()
    const lourd = new File(['%PDF-1.7'], 'scan.pdf', { type: 'application/pdf' })
    Object.defineProperty(lourd, 'size', { value: 22 * 1024 * 1024 })
    await act(async () => { fireEvent.change(champ, { target: { files: [lourd] } }) })

    expect(champ.parentElement?.querySelector('.error-text')?.textContent)
      .toBe('Ce fichier n’est pas pris : il pèse 22\u00a0Mo, au-delà des 20\u00a0Mo qu’une pièce peut peser.')
    await act(async () => { screen.getByRole('button', { name: 'Valider' }).click() })
    expect(screen.getByText('Merci de déposer un fichier.')).toBeTruthy()
    expect(faux.uploads).toEqual([])
    expect(faux.inserts).toEqual([])
  })

  it('un format que le seau n’admet pas, choisi par « Tous les fichiers »', async () => {
    const champ = monterSansFichier()
    await act(async () => { fireEvent.change(champ, { target: { files: [new File(['PK'], 'devis.docx')] } }) })
    expect(champ.parentElement?.querySelector('.error-text')?.textContent)
      .toBe('Ce fichier n’est pas pris : format non pris en charge (une pièce se dépose en PDF, JPEG, PNG ou CSV).')
    expect(champ.getAttribute('accept')).toBe('.pdf,.jpg,.jpeg,.png')
  })

  it('un fichier dans les bornes part sous le type décidé, pas sous celui du navigateur', async () => {
    const champ = monterSansFichier()
    await act(async () => { fireEvent.change(champ, { target: { files: [new File(['%PDF-1.7'], 'facture.PDF', { type: '' })] } }) })
    expect(champ.parentElement?.querySelector('.error-text')).toBeNull()
    await act(async () => { screen.getByRole('button', { name: 'Valider' }).click() })
    expect(faux.typesDeposes).toEqual(['application/pdf'])
  })
})

// LA DATE DÉDUITE ET LE DOUBLON PROBABLE (relecture du 04/11/2026, D2 et D1). L'extraction de la fiche qui rend une date
// déduite (la première du document, faute de libellé) la dit sous le champ, et plafonne la confiance à « moyenne » — ce qui
// s'enregistre ; une date saisie à la place la fait taire. La fiche d'une pièce en doublon probable nomme l'autre pièce. Données
// FICTIVES.
describe('FichePiece — la date déduite (D2) et le doublon probable (D1)', () => {
  function monterAvecProps(o: { doublonProbable?: string | null } = {}) {
    render(
      <FichePiece santeDuDossier={TIERS_DES_PIECES_COMME_HIER}
        dossierId="d1"
        horsDeFrance={HORS_DE_FRANCE}
        categories={[]}
        sousDossiers={[]}
        tiersCategories={[]}
        tiersCategoriesCabinet={[]}
        tiersConnus={[]}
        piece={pieceDeTest({ statut: 'a_valider', date_piece: null, confiance: null })}
        commentaires={[]}
        onClose={() => {}}
        onSaved={() => {}}
        onCommentaireAjoute={() => {}}
        onCommentaireSupprime={() => {}}
        {...o}
      />,
    )
  }
  // Un fichier choisi : l'extraction le lit tel quel, sans passer par le stockage.
  async function extraire() {
    const fichier = new File(['%PDF-1.4 avis'], 'avis.pdf', { type: 'application/pdf' })
    await act(async () => { fireEvent.change(document.querySelector('#file')!, { target: { files: [fichier] } }) })
    const bouton = screen.getByRole('button', { name: '✨ Extraire automatiquement' })
    await act(async () => { bouton.click(); bouton.click() })
  }

  it('dit la date déduite sous le champ, et plafonne la confiance à « moyenne »', async () => {
    faux.extractionRendue = { classification: 'facture', date_piece: '2023-05-15', _date_deduite: true, confiance: 'haute', montant_ttc: 412.5 }
    monterAvecProps()
    await extraire()
    expect(faux.extractions).toBe(1)
    expect(screen.getByText('Date déduite, à vérifier')).toBeTruthy()
    expect(screen.getByText(/Confiance moyenne — vérifiez les champs/)).toBeTruthy()
    // Une date saisie à la place : la marque se tait.
    fireEvent.change(document.querySelector('#date')!, { target: { value: '2025-01-01' } })
    expect(screen.queryByText('Date déduite, à vérifier')).toBeNull()
    fireEvent.change(document.querySelector('#date')!, { target: { value: '2023-05-15' } })
    expect(screen.getByText('Date déduite, à vérifier')).toBeTruthy()
  })

  it('témoin : une date lue sur un libellé ne se dit pas déduite, et garde sa confiance', async () => {
    faux.extractionRendue = { classification: 'facture', date_piece: '2025-03-10', confiance: 'haute', montant_ttc: 38.4 }
    monterAvecProps()
    await extraire()
    expect(screen.queryByText('Date déduite, à vérifier')).toBeNull()
    expect(screen.getByText(/Confiance haute — vérifiez les champs/)).toBeTruthy()
  })

  it('nomme l’autre pièce d’un doublon probable, et rien sans lui', () => {
    monterAvecProps({ doublonProbable: 'Doublon probable de « IMG_3001.jpg » (MEDICAL PLUS, 15/03/2025, 86,40 €) — même montant.' })
    expect(screen.getByText('Doublon probable')).toBeTruthy()
    expect(screen.getByText(/de « IMG_3001\.jpg »/)).toBeTruthy()
    cleanup()
    monterAvecProps()
    expect(screen.queryByText('Doublon probable')).toBeNull()
  })
})

// BOR6, troisième partie, ce qui restait (27/11/2026) : la fiche disait le refus d'un bordereau reconnu à la lecture, mais son
// enregistrement déposait quand même le fichier choisi. Désormais il le retient — après « Extraire », et sans lui, par la lecture
// avant le stockage. Le fichier de l'essai est FICTIF ; seul le code du refus compte.
describe('FichePiece — un bordereau reconnu à la lecture ne se dépose pas', () => {
  const bordereau = () => Object.assign(new Error('a la forme d’un bordereau'), { code: 'bordereau' })

  it('après « Extraire » : le champ se vide, le refus se dit, et l’enregistrement ne dépose rien', async () => {
    const valider = monter()
    faux.erreurExtraction = bordereau()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '✨ Extraire automatiquement' })) })
    expect(await screen.findByText(/Ce fichier n’est pas pris : ce document a la forme d’un bordereau/)).toBeTruthy()
    expect((document.querySelector('#file') as HTMLInputElement).value).toBe('')
    await act(async () => { fireEvent.click(valider) })
    expect(faux.uploads).toEqual([])
    expect(faux.inserts).toEqual([])
  })

  it('sans « Extraire » : l’enregistrement lit d’abord, et ne dépose ni n’écrit un bordereau', async () => {
    const valider = monter()
    faux.textractLit = true
    faux.erreurExtraction = bordereau()
    await act(async () => { fireEvent.click(valider) })
    expect(faux.extractions).toBe(1)
    expect(faux.uploads).toEqual([])
    expect(faux.inserts).toEqual([])
    expect((await screen.findAllByText(/n’est pas pris : ce document a la forme d’un bordereau/)).length).toBeGreaterThan(0)
  })

  it('un fichier lu sans bordereau par « Extraire » ne se relit pas à l’enregistrement', async () => {
    const valider = monter()
    faux.textractLit = true
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '✨ Extraire automatiquement' })) })
    expect(faux.extractions).toBe(1)
    await act(async () => { fireEvent.click(valider) })
    await waitFor(() => expect(faux.uploads.length).toBe(1))
    expect(faux.extractions).toBe(1)
  })
})

// PATIENT-DOC-Q1 (A), préparé le 24/12/2026 : extract-piece levée refuse (422, `numero_de_securite_sociale`) le document dont la
// lecture porte un numéro de sécurité sociale ; la fiche le retient comme un bordereau, après « Extraire » et sans lui. Le code
// seul compte ; le fichier est FICTIF.
describe('FichePiece — un numéro de sécurité sociale reconnu à la lecture ne se dépose pas', () => {
  const numero = () => Object.assign(new Error('porte un numéro de sécurité sociale'), { code: 'numero_de_securite_sociale' })

  it('après « Extraire » : le champ se vide, le refus se dit, et l’enregistrement ne dépose rien', async () => {
    const valider = monter()
    faux.erreurExtraction = numero()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '✨ Extraire automatiquement' })) })
    expect(await screen.findByText(/Ce fichier n’est pas pris : ce document porte un numéro de sécurité sociale/)).toBeTruthy()
    expect((document.querySelector('#file') as HTMLInputElement).value).toBe('')
    await act(async () => { fireEvent.click(valider) })
    expect(faux.uploads).toEqual([])
    expect(faux.inserts).toEqual([])
  })

  it('sans « Extraire » : l’enregistrement lit d’abord, et ne dépose ni n’écrit le document', async () => {
    const valider = monter()
    faux.textractLit = true
    faux.erreurExtraction = numero()
    await act(async () => { fireEvent.click(valider) })
    expect(faux.extractions).toBe(1)
    expect(faux.uploads).toEqual([])
    expect(faux.inserts).toEqual([])
    expect((await screen.findAllByText(/n’est pas pris : ce document porte un numéro de sécurité sociale/)).length).toBeGreaterThan(0)
  })
})

// LA CONVERSION EN COURS RETIENT LES GESTES (relecture adverse de la conversion HEIC, 19/12/2026) : tant qu'elle tourne, le fichier
// retenu est encore la photo HEIC ; « Extraire » l'envoyait à la lecture, « Valider » la faisait refuser comme un format non pris
// en charge, ou partait sur le fichier d'avant. Les deux attendent, la raison se dit, puis le JPEG part.
describe('FichePiece — la photo HEIC en cours de conversion retient « Extraire » et l’enregistrement', () => {
  const HEIC = [0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63, 0, 0, 0, 0]
  const photo = () => new File([new Uint8Array(HEIC)], 'IMG_0042.HEIC', { type: 'image/heic' })

  it('les clics du même rendu que le choix, puis l’envoi du formulaire : rien ne part avant le JPEG, qui part ensuite', async () => {
    const valider = monter()
    conversionHeic.prevue = true
    let ouvrir: () => void = () => {}
    conversionHeic.porte = new Promise<void>((r) => { ouvrir = r })
    faux.textractLit = true
    try {
      const extraire = screen.getByRole('button', { name: '✨ Extraire automatiquement' }) as HTMLButtonElement
      // Le choix et deux clics dans le même `act` : les boutons ne sont pas encore désactivés, le verrou seul les retient.
      await act(async () => {
        fireEvent.change(document.querySelector('#file')!, { target: { files: [photo()] } })
        extraire.click()
        ;(valider as HTMLButtonElement).click()
      })
      expect(faux.extractions).toBe(0)
      expect(faux.uploads).toEqual([])
      expect(faux.inserts).toEqual([])
      // Rendue : la raison se dit, les boutons sont désactivés, et le formulaire envoyé (la touche Entrée) ne part pas.
      expect(screen.getByText(/Photo HEIC en cours de conversion en JPEG/)).toBeTruthy()
      expect(extraire.disabled).toBe(true)
      expect((valider as HTMLButtonElement).disabled).toBe(true)
      await act(async () => { fireEvent.submit(valider.closest('form')!) })
      expect(faux.uploads).toEqual([])
      expect(screen.queryByText(/format HEIC/)).toBeNull()

      // La conversion finie : le JPEG est retenu, les gestes reviennent, et c'est lui qui part.
      await act(async () => { ouvrir() })
      await waitFor(() => expect(screen.queryByText(/Photo HEIC en cours de conversion en JPEG/)).toBeNull())
      expect(screen.getByText('1 photo HEIC convertie en JPEG avant l’envoi : IMG_0042.HEIC.')).toBeTruthy()
      expect(extraire.disabled).toBe(false)
      await act(async () => { (screen.getByRole('button', { name: 'Valider' }) as HTMLButtonElement).click() })
      await waitFor(() => expect(faux.typesDeposes).toEqual(['image/jpeg']))
    } finally {
      conversionHeic.prevue = false
      conversionHeic.porte = null
    }
  })

  it('témoin : un PDF choisi, drapeau levé, n’affiche rien et ne retient rien', async () => {
    const valider = monter()
    conversionHeic.prevue = true
    try {
      await act(async () => {
        fireEvent.change(document.querySelector('#file')!, { target: { files: [new File(['%PDF-1.7'], 'facture.pdf', { type: 'application/pdf' })] } })
      })
      expect(screen.queryByText(/Photo HEIC en cours de conversion/)).toBeNull()
      await act(async () => { (valider as HTMLButtonElement).click() })
      await waitFor(() => expect(faux.typesDeposes).toEqual(['application/pdf']))
    } finally {
      conversionHeic.prevue = false
    }
  })
})

// PIECE-TEXTE-Q1 (A), réponse du cabinet du 27/12/2026 : au remplacement du fichier d'une pièce, le texte lu du nouveau fichier
// remplace celui de l'ancien s'il a été relu ; sinon, celui de l'ancien se retire. La pièce écrite, un échec se dit et ne défait
// rien. Données FICTIVES.
describe('FichePiece — le texte lu au remplacement du fichier (PIECE-TEXTE-Q1)', () => {
  function monterEnEdition(o: { piece?: Partial<Piece> } = {}) {
    faux.updates = []
    faux.uploads = []
    faux.erreurEnvoi = null
    const fermee = vi.fn()
    render(
      <FichePiece santeDuDossier={TIERS_DES_PIECES_COMME_HIER}
        dossierId="d1" horsDeFrance={HORS_DE_FRANCE} categories={[]} sousDossiers={[]} tiersCategories={[]}
        tiersCategoriesCabinet={[]} tiersConnus={[]} piece={pieceDeTest({ statut: 'a_valider', ...o.piece })} commentaires={[]}
        onClose={fermee} onSaved={() => {}} onCommentaireAjoute={() => {}} onCommentaireSupprime={() => {}}
      />,
    )
    return { fermee }
  }
  const choisir = async (nom = 'nouvelle.pdf') => {
    await act(async () => {
      fireEvent.change(document.querySelector('#file')!, { target: { files: [new File(['%PDF-1.4 nouvelle'], nom, { type: 'application/pdf' })] } })
    })
  }
  const enregistrer = async () => { await act(async () => { screen.getByRole('button', { name: 'Enregistrer sans valider' }).click() }) }

  it('relu par « Extraire » : le texte du nouveau fichier remplace celui de l’ancien, après la pièce, rien de retiré', async () => {
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    try {
      monterEnEdition()
      await choisir()
      faux.extractionRendue = { texte_ocr: '  FACTURE N° 12 — NOUVEAU FICHIER  ' }
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: '✨ Extraire automatiquement' })) })
      await enregistrer()
      await waitFor(() => expect(faux.textesEcrits).toHaveLength(1))
      expect(faux.textesEcrits[0].ligne).toMatchObject({ dossier_id: 'd1', piece_id: 'piece-1', texte: 'FACTURE N° 12 — NOUVEAU FICHIER' })
      expect(faux.textesEcrits[0].options).toEqual({ onConflict: 'piece_id' })
      expect(faux.textesRetires).toEqual([])
      expect(faux.ordre.indexOf('pieces.update')).toBeLessThan(faux.ordre.indexOf('piece_textes_ocr.upsert'))
      expect(alerte).not.toHaveBeenCalled()
    } finally {
      alerte.mockRestore()
    }
  })

  it('relu avant le stockage, à l’enregistrement : le même remplacement', async () => {
    monterEnEdition()
    faux.textractLit = true
    faux.extractionRendue = { texte_ocr: 'RELU AVANT LE STOCKAGE' }
    await choisir()
    await enregistrer()
    await waitFor(() => expect(faux.textesEcrits).toHaveLength(1))
    expect(faux.textesEcrits[0].ligne).toMatchObject({ piece_id: 'piece-1', texte: 'RELU AVANT LE STOCKAGE' })
    expect(faux.textesRetires).toEqual([])
  })

  it('pas relu : le texte de l’ancien fichier se retire, sur cette pièce et ce dossier seuls', async () => {
    monterEnEdition()
    await choisir()
    await enregistrer()
    await waitFor(() => expect(faux.textesRetires).toHaveLength(1))
    expect(faux.textesRetires[0]).toEqual([['dossier_id', 'd1'], ['piece_id', 'piece-1']])
    expect(faux.textesEcrits).toEqual([])
  })

  it('une lecture vide ne compte pas pour relue : l’ancien texte se retire', async () => {
    monterEnEdition()
    await choisir()
    faux.extractionRendue = { texte_ocr: '   ' }
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '✨ Extraire automatiquement' })) })
    await enregistrer()
    await waitFor(() => expect(faux.textesRetires).toHaveLength(1))
    expect(faux.textesEcrits).toEqual([])
  })

  it('le texte lu d’un fichier choisi puis remplacé par un autre ne suit pas l’autre', async () => {
    monterEnEdition()
    await choisir('premier.pdf')
    faux.extractionRendue = { texte_ocr: 'TEXTE DU PREMIER' }
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '✨ Extraire automatiquement' })) })
    await choisir('second.pdf')
    await enregistrer()
    await waitFor(() => expect(faux.textesRetires).toHaveLength(1))
    expect(faux.textesEcrits).toEqual([])
  })

  it('sans fichier remplacé, le texte lu n’est pas touché', async () => {
    monterEnEdition()
    await enregistrer()
    await waitFor(() => expect(faux.updates).toHaveLength(1))
    expect(faux.textesEcrits).toEqual([])
    expect(faux.textesRetires).toEqual([])
  })

  it('le retrait refusé se dit, la pièce enregistrée, la fiche fermée', async () => {
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    try {
      faux.erreurTexteRetire = { message: 'permission denied for table piece_textes_ocr', code: '42501' }
      const { fermee } = monterEnEdition()
      await choisir()
      await enregistrer()
      await waitFor(() => expect(alerte).toHaveBeenCalledTimes(1))
      expect(String(alerte.mock.calls[0][0])).toMatch(/^La pièce est enregistrée, mais le texte lu de l’ancien fichier n’a pas pu être retiré \(.+\) : il reste rattaché à la pièce\.$/)
      await waitFor(() => expect(fermee).toHaveBeenCalledTimes(1))
    } finally {
      alerte.mockRestore()
    }
  })

  it('le texte du nouveau refusé : celui de l’ancien se retire, et c’est dit', async () => {
    const alerte = vi.spyOn(window, 'alert').mockImplementation(() => {})
    try {
      faux.erreurTexteEcrit = { message: 'new row violates row-level security policy', code: '42501' }
      monterEnEdition()
      await choisir()
      faux.extractionRendue = { texte_ocr: 'NOUVEAU' }
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: '✨ Extraire automatiquement' })) })
      await enregistrer()
      await waitFor(() => expect(alerte).toHaveBeenCalledTimes(1))
      expect(faux.textesRetires).toHaveLength(1)
      expect(String(alerte.mock.calls[0][0])).toMatch(/^La pièce est enregistrée, mais le texte lu du nouveau fichier n’a pas pu être gardé \(.+\) : celui de l’ancien fichier est retiré\.$/)
    } finally {
      alerte.mockRestore()
    }
  })
})

// jourd-22#1 : le fil des précisions portait son repère de focus (`data-focus-apres-geste`) en permanence ; le focus perdu après un
// geste de la fiche (« Enregistrer sans valider ») allait au champ qui écrit au client, plus bas, au lieu du titre.
describe('FichePiece — le focus rendu après un geste de la fiche ne part pas dans le fil', () => {
  it('une pièce changée depuis sa lecture : le focus perdu revient au titre de la fiche, pas au champ des précisions', async () => {
    faux.updates = []
    faux.noteLue = { data: null, error: null }
    render(
      <FichePiece santeDuDossier={TIERS_DES_PIECES_COMME_HIER}
        dossierId="d1"
        horsDeFrance={HORS_DE_FRANCE}
        categories={CATEGORIES}
        sousDossiers={[]}
        tiersCategories={[]}
        tiersCategoriesCabinet={[]}
        tiersConnus={[]}
        piece={pieceDeTest({ statut: 'a_valider' })}
        commentaires={[]}
        onClose={() => {}}
        onSaved={() => {}}
        onCommentaireAjoute={() => {}}
        onCommentaireSupprime={() => {}}
      />,
    )
    await act(async () => {})
    expect(document.querySelector('.fil-commentaires-saisie')).toBeTruthy()
    Object.assign(faux.base.get('piece-1')!, { tiers: 'Autre fournisseur' })
    const bouton = screen.getByRole('button', { name: 'Enregistrer sans valider' })
    bouton.focus()
    // jsdom ne retire pas le focus d'un bouton désactivé : la perte se joue dans le même `act` que le clic.
    await act(async () => { bouton.click(); bouton.blur() })
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
    expect(screen.getByText(PIECE_CHANGEE_DEPUIS)).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2, name: 'Justificatif' }))
  })
})
