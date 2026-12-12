import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DocumentDivers, Piece } from './types'

// Client Supabase et extraction simulés (même motif que depot.test.ts). Le journal enregistre ce qui
// part réellement en base : c'est le seul moyen de vérifier la garantie qui rend cette action sûre —
// seule `date_piece` est écrite, jamais un montant ni un statut relus et corrigés à la main.
const etat = {
  extractions: new Map<string, Record<string, unknown> | Error>(),
  telechargementsEnEchec: new Set<string>(),
  erreurEcriture: null as Error | null,
  // Le refus (ou la coupure) de l'archivage du texte lu, par nom de cible (document ou pièce) : relecture adverse du 12/12/2026.
  erreursTexte: new Map<string, { message: string }>(),
  aucuneLigneTouchee: false,
  dateDejaPosee: false,
  // Mesure de concurrence : le faux `extractPiece` compte combien d'appels sont en vol en même temps.
  delaiMs: 0,
  enVol: 0,
  maxEnVol: 0,
}
const journal: { action: string; cible: string; charge?: Record<string, unknown>; conditions?: string[] }[] = []

vi.mock('./supabase', () => ({
  supabase: {
    from: (table: string) => ({
      // Une mise à jour se chaîne (`.eq`, `.is`) : la date part sur son seul identifiant, attendue telle quelle ; les
      // montants d'une pièce non lue (PIECES-Q5) portent leurs conditions et rendent la ligne touchée (`.select`), ou
      // aucune quand `etat.aucuneLigneTouchee` simule une pièce complétée entre-temps.
      update: (ligne: Record<string, unknown>) => {
        let cible = ''
        const conditions: string[] = []
        const chaine = {
          eq: (col: string, valeur: string) => {
            if (col === 'id') cible = valeur
            else conditions.push(`${col}=${valeur}`)
            return chaine
          },
          is: (col: string, valeur: unknown) => { conditions.push(`${col} is ${String(valeur)}`); return chaine },
          // La liste rendue (les montants d'une pièce non lue) ou la ligne (la date, audit du 28/11/2026 : écrite sur une pièce
          // encore sans date seulement — `etat.dateDejaPosee` simule une date saisie entre-temps, que le filtre écarte).
          select: () => {
            journal.push({ action: 'update', cible, charge: ligne, conditions })
            const reponse = { data: etat.aucuneLigneTouchee ? [] : [{ id: cible }], error: etat.erreurEcriture }
            return {
              then: (suite: (r: unknown) => unknown, echec?: (e: unknown) => unknown) => Promise.resolve(reponse).then(suite, echec),
              maybeSingle: () => Promise.resolve({
                data: etat.erreurEcriture || (etat.dateDejaPosee && conditions.includes('date_piece is null')) ? null : { id: cible },
                error: etat.erreurEcriture,
              }),
            }
          },
          then: (suite: (r: unknown) => unknown, echec?: (e: unknown) => unknown) => {
            journal.push({ action: 'update', cible, charge: ligne })
            return Promise.resolve({ error: etat.erreurEcriture }).then(suite, echec)
          },
        }
        return chaine
      },
      // Le texte OCR s'archive par upsert sur `piece_textes_ocr` (clé primaire piece_id) : une pièce
      // relue remplace son texte au lieu d'en accumuler un second.
      upsert: (ligne: Record<string, unknown>) => {
        // La cible est `piece_id` OU `document_id` (la table porte l'un XOR l'autre) : la journaliser
        // telle qu'elle vient, sinon un texte de document s'enregistrerait sous « undefined » et le
        // test le laisserait passer.
        const cible = String(ligne.piece_id ?? ligne.document_id)
        journal.push({ action: `upsert:${table}`, cible, charge: ligne })
        return Promise.resolve({ error: etat.erreursTexte.get(cible) ?? null })
      },
    }),
    storage: {
      from: () => ({
        download: (chemin: string) => {
          journal.push({ action: 'download', cible: chemin })
          return Promise.resolve(
            etat.telechargementsEnEchec.has(chemin)
              ? { data: null, error: { message: 'Object not found' } }
              : { data: new Blob(['pdf']), error: null },
          )
        },
      }),
    },
  },
}))

vi.mock('./extraction', async (importOriginal) => {
  const reel = await importOriginal<typeof import('./extraction')>()
  return {
    ...reel,
    extractPiece: async (_source: Blob, nom: string) => {
      journal.push({ action: 'extract', cible: nom })
      etat.enVol += 1
      etat.maxEnVol = Math.max(etat.maxEnVol, etat.enVol)
      try {
        if (etat.delaiMs > 0) await new Promise((r) => setTimeout(r, etat.delaiMs))
        const prevu = etat.extractions.get(nom)
        if (prevu instanceof Error) throw prevu
        return prevu ?? { date_piece: null }
      } finally {
        etat.enVol -= 1
      }
    },
  }
})

const { relireDocuments, piecesADater, piecesARelire, documentsARelire, relireTextesDocuments, phraseDesDatesDeduites } =
  await import('./relectureDocuments')

// Aucune pièce n'a de texte archivé, sauf mention contraire : c'est l'état d'un dossier existant au
// moment où ce texte commence à être conservé.
const AUCUN_TEXTE = new Set<string>()

const piece = (o: Partial<Piece>): Piece => ({
  id: 'p1', dossier_id: 'd1', nom_fichier: 'facture.pdf', storage_path: 'd1/facture.pdf',
  statut: 'validee', type_piece: 'achat', date_piece: null,
  montant_ht: 100, montant_tva: 20, montant_ttc: 120, tiers: 'Transmedical', categorie_id: 'c1',
  ...o,
} as Piece)

beforeEach(() => {
  etat.extractions = new Map()
  etat.telechargementsEnEchec = new Set()
  etat.erreurEcriture = null
  etat.erreursTexte = new Map()
  etat.aucuneLigneTouchee = false
  etat.delaiMs = 0
  etat.enVol = 0
  etat.maxEnVol = 0
  journal.length = 0
})

describe('piecesADater', () => {
  it('ne retient que les pièces sans date et pourvues d’un fichier', () => {
    const retenues = piecesADater([
      piece({ id: 'a', date_piece: null }),
      piece({ id: 'b', date_piece: '2023-01-31' }),
      piece({ id: 'c', date_piece: null, storage_path: '' }),
    ])
    expect(retenues.map((p) => p.id)).toEqual(['a'])
  })
})

describe('relireDocuments', () => {
  it('écrit la date trouvée sur les pièces qui en manquaient', async () => {
    etat.extractions.set('51310.pdf', { date_piece: '2025-06-30' })
    const r = await relireDocuments([piece({ id: 'p1', nom_fichier: '51310.pdf', storage_path: 'd1/51310.pdf' })], AUCUN_TEXTE)

    expect(r.datees).toEqual([{ nomFichier: '51310.pdf', date: '2025-06-30', deduite: false }])
    expect(journal.map((j) => j.action)).toEqual(['download', 'extract', 'update'])
  })

  it('n’écrit QUE la date, jamais le tiers, les montants ni le statut', async () => {
    // La garantie centrale. Ces pièces sont déjà validées, donc relues et parfois corrigées à la main
    // par le comptable — réécrire un montant corrigé avec ce que l'OCR croit lire détruirait ce
    // travail sans que rien ne le signale. L'OCR renvoie ici des valeurs volontairement différentes.
    etat.extractions.set('51310.pdf', {
      date_piece: '2025-06-30', tiers: 'TRANSMEDICAL SA', montant_ttc: 999.99,
      montant_ht: 833.32, montant_tva: 166.67, confiance: 'basse',
    })
    await relireDocuments([piece({ id: 'p1', nom_fichier: '51310.pdf', storage_path: 'd1/51310.pdf' })], AUCUN_TEXTE)

    const ecriture = journal.find((j) => j.action === 'update')
    expect(Object.keys(ecriture!.charge!)).toEqual(['date_piece'])
    expect(ecriture!.charge).toEqual({ date_piece: '2025-06-30' })
  })

  it('ne réécrit jamais la date d’une pièce qui en a déjà une', async () => {
    // Elle est bien relue — son texte manque — mais sa date, corrigée à la main le cas échéant, ne
    // doit pas être remplacée par ce que l'OCR croit lire.
    etat.extractions.set('facture.pdf', { date_piece: '2099-12-31', texte_ocr: 'FOUR MICRO-ONDES' })
    const r = await relireDocuments([piece({ id: 'p1', date_piece: '2023-01-31' })], AUCUN_TEXTE)
    expect(journal.some((j) => j.action === 'update')).toBe(false)
    expect(r.datees).toEqual([])
    expect(r.textesArchives).toEqual(['facture.pdf'])
  })

  // AUDIT DU 28/11/2026 : une relecture dure des minutes. La date ne s'écrit que sur une pièce ENCORE sans date, et la ligne
  // rendue se lit : une date saisie à la main entre-temps, dans un autre onglet, était remplacée par celle de l'OCR.
  it('n’écrase pas une date saisie pendant la relecture, et ne la compte pas comme datée', async () => {
    etat.extractions.set('facture.pdf', { date_piece: '2025-06-30' })
    etat.dateDejaPosee = true
    const r = await relireDocuments([piece({ id: 'p1' })], AUCUN_TEXTE)
    etat.dateDejaPosee = false
    expect(journal.find((j) => j.action === 'update')!.conditions).toEqual(['date_piece is null'])
    expect(r.datees).toEqual([])
    expect(r.echecs).toHaveLength(1)
  })

  it('recense les pièces restées sans date, avec ce que la lecture a vu', async () => {
    // C'est ce diagnostic qui permet d'ajuster la lecture sur un document réel : sans lui, un échec
    // ne dit rien de plus que « ça n'a pas marché ».
    etat.extractions.set('880222.pdf', { date_piece: null, _diag_dates: ['2025-06-30', '2025-07-31'] })
    const r = await relireDocuments([piece({ id: 'p1', nom_fichier: '880222.pdf', storage_path: 'd1/880222.pdf' })], AUCUN_TEXTE)

    expect(r.sansDate).toEqual([{ nomFichier: '880222.pdf', datesVues: ['2025-06-30', '2025-07-31'] }])
    expect(journal.some((j) => j.action === 'update')).toBe(false)
  })

  it('poursuit le lot quand une pièce échoue, au lieu de tout interrompre', async () => {
    // Une seule pièce illisible ne doit pas priver les autres de leur date — sur un lot de vingt,
    // repartir de zéro coûte autant d'appels Textract que le lot entier.
    etat.extractions.set('a.pdf', { date_piece: '2025-01-31' })
    etat.extractions.set('b.pdf', new Error('Textract indisponible'))
    etat.extractions.set('c.pdf', { date_piece: '2025-03-31' })
    const r = await relireDocuments([
      piece({ id: '1', nom_fichier: 'a.pdf', storage_path: 'd1/a.pdf' }),
      piece({ id: '2', nom_fichier: 'b.pdf', storage_path: 'd1/b.pdf' }),
      piece({ id: '3', nom_fichier: 'c.pdf', storage_path: 'd1/c.pdf' }),
    ], AUCUN_TEXTE)

    expect(r.datees.map((d) => d.nomFichier)).toEqual(['a.pdf', 'c.pdf'])
    expect(r.echecs).toEqual([{ nomFichier: 'b.pdf', message: 'Textract indisponible' }])
  })

  it('compte en échec un fichier introuvable dans le stockage', async () => {
    etat.telechargementsEnEchec.add('d1/perdue.pdf')
    const r = await relireDocuments([piece({ id: 'p1', nom_fichier: 'perdue.pdf', storage_path: 'd1/perdue.pdf' })], AUCUN_TEXTE)

    expect(r.echecs).toEqual([{ nomFichier: 'perdue.pdf', message: 'Object not found' }])
    expect(journal.some((j) => j.action === 'extract')).toBe(false)
  })

  it('ne compte pas comme datée une pièce dont l’écriture a été refusée', async () => {
    // Le piège habituel : sans vérifier l'erreur, l'écran annoncerait « 1 pièce datée » sur une ligne
    // restée vide en base — et le pack continuerait de l'ignorer.
    etat.extractions.set('51310.pdf', { date_piece: '2025-06-30' })
    etat.erreurEcriture = new Error('permission denied')
    const r = await relireDocuments([piece({ id: 'p1', nom_fichier: '51310.pdf', storage_path: 'd1/51310.pdf' })], AUCUN_TEXTE)

    expect(r.datees).toEqual([])
    expect(r.echecs).toEqual([{ nomFichier: '51310.pdf', message: 'permission denied' }])
  })

  it('traite les pièces une par une, jamais en parallèle', async () => {
    // Chaque PDF passe par le chemin asynchrone de Textract (dépôt S3 + sondage jusqu'à 50 s) :
    // vingt analyses lancées d'un coup multiplient le coût au même instant et risquent le throttling.
    // Le délai est nécessaire pour que des appels concurrents se chevauchent réellement — sans lui,
    // chacun se résoudrait avant le suivant et le test passerait même sur un `Promise.all`.
    etat.delaiMs = 5
    for (const nom of ['a.pdf', 'b.pdf', 'c.pdf']) etat.extractions.set(nom, { date_piece: '2025-06-30' })

    await relireDocuments([
      piece({ id: '1', nom_fichier: 'a.pdf', storage_path: 'd1/a.pdf' }),
      piece({ id: '2', nom_fichier: 'b.pdf', storage_path: 'd1/b.pdf' }),
      piece({ id: '3', nom_fichier: 'c.pdf', storage_path: 'd1/c.pdf' }),
    ], AUCUN_TEXTE)
    expect(etat.maxEnVol).toBe(1)
  })

  it('rend compte de l’avancement, fichier par fichier', async () => {
    etat.extractions.set('a.pdf', { date_piece: '2025-01-31' })
    etat.extractions.set('b.pdf', { date_piece: '2025-02-28' })
    const vues: string[] = []
    await relireDocuments(
      [
        piece({ id: '1', nom_fichier: 'a.pdf', storage_path: 'd1/a.pdf' }),
        piece({ id: '2', nom_fichier: 'b.pdf', storage_path: 'd1/b.pdf' }),
      ],
      AUCUN_TEXTE,
      (fait, total, nom) => vues.push(`${fait}/${total} ${nom}`),
    )
    expect(vues).toEqual(['0/2 a.pdf', '1/2 b.pdf', '2/2 '])
  })

  it('ne fait aucun appel quand tout est déjà daté ET lu', async () => {
    const dejaFaite = piece({ id: 'p1', date_piece: '2023-01-31' })
    const r = await relireDocuments([dejaFaite], new Set(['p1']))
    expect(r).toEqual({ datees: [], sansDate: [], textesArchives: [], echecs: [], montantsEcrits: [], montantsNonEcrits: [], coupure: null })
    expect(journal).toEqual([])
  })

  // Une coupure arrête le lot (relecture adverse du 12/12/2026) : la pièce en cours est nommée, jamais « en échec », et les
  // suivantes ne partent pas. Une erreur rendue (« Textract indisponible ») reste un échec, et le lot continue.
  it('un texte lu que la base refuse n’est pas dit archivé (relecture adverse du 12/12/2026)', async () => {
    etat.extractions.set('a.pdf', { date_piece: '2025-06-30', texte_ocr: 'texte a' })
    etat.erreursTexte.set('a', { message: 'permission denied for table piece_textes_ocr' })
    const r = await relireDocuments([piece({ id: 'a', nom_fichier: 'a.pdf', storage_path: 'd1/a.pdf' })], AUCUN_TEXTE)
    expect(r.textesArchives).toEqual([])
    expect(r.echecs.map((e) => e.nomFichier)).toEqual(['a.pdf'])
    expect(r.coupure).toBeNull()
  })

  it('s’arrête à la première coupure, la nomme, et ne lit pas les suivantes', async () => {
    etat.extractions.set('a.pdf', { date_piece: '2025-06-30' })
    etat.extractions.set('b.pdf', new Error('TypeError: Failed to fetch'))
    etat.extractions.set('c.pdf', { date_piece: '2025-06-30' })
    const progression: number[] = []
    const r = await relireDocuments([
      piece({ id: 'a', nom_fichier: 'a.pdf', storage_path: 'd1/a.pdf' }),
      piece({ id: 'b', nom_fichier: 'b.pdf', storage_path: 'd1/b.pdf' }),
      piece({ id: 'c', nom_fichier: 'c.pdf', storage_path: 'd1/c.pdf' }),
    ], AUCUN_TEXTE, (fait) => progression.push(fait))
    expect(r.coupure).toEqual({ nomFichier: 'b.pdf' })
    expect(r.echecs).toEqual([])
    expect(r.datees.map((d) => d.nomFichier)).toEqual(['a.pdf'])
    expect(journal.filter((j) => j.action === 'extract').map((j) => j.cible)).toEqual(['a.pdf', 'b.pdf'])
    expect(progression.at(-1)).toBe(2)
  })
})

// LA PIÈCE QUE RIEN N'A LUE (relecture du 04/11/2026, D5 ; PIECES-Q5, sur la recommandation) : à valider, sans aucun montant,
// la relecture lui écrit les montants lus et le tiers s'il manque — elle seule, et sous les conditions que la base rejuge.
describe('relireDocuments — la pièce que rien n’a lue (PIECES-Q5)', () => {
  const nonLue = (o: Partial<Piece> = {}) => piece({
    id: 'nl', nom_fichier: 'photo.jpg', storage_path: 'd1/photo.jpg', statut: 'a_valider', date_piece: '2025-03-10',
    tiers: null, montant_ht: null, montant_tva: null, montant_ttc: null, montant_devise: null, categorie_id: null, ...o,
  })
  const lue = { date_piece: '2025-03-10', tiers: 'PHARMACIE DU PORT', montant_ttc: 38.4, montant_ht: null, montant_tva: null, confiance: 'haute' }

  it('est relue même datée et pourvue de son texte : la citation des montants a pu rater seule', () => {
    expect(piecesARelire([nonLue()], new Set(['nl'])).map((p) => p.id)).toEqual(['nl'])
    // Validée, ou un montant saisi : plus relue pour ses montants.
    expect(piecesARelire([nonLue({ statut: 'validee' })], new Set(['nl']))).toEqual([])
    expect(piecesARelire([nonLue({ montant_ttc: 12 })], new Set(['nl']))).toEqual([])
  })

  it('écrit les montants lus et le tiers vide, sous les conditions de la pièce non lue — et rien d’autre', async () => {
    etat.extractions.set('photo.jpg', lue)
    const r = await relireDocuments([nonLue()], new Set(['nl']))
    expect(r.montantsEcrits).toEqual([{ nomFichier: 'photo.jpg', tiers: true }])
    const ecriture = journal.find((j) => j.action === 'update')!
    expect(ecriture.charge).toEqual({
      montant_ht: null, montant_tva: null, montant_ttc: 38.4, devise: 'EUR', montant_devise: null, taux_change: null,
      conversion_source: null, tiers: 'PHARMACIE DU PORT',
    })
    // Ni la confiance, ni la catégorie, ni le statut.
    expect(Object.keys(ecriture.charge!)).not.toContain('confiance')
    expect(Object.keys(ecriture.charge!)).not.toContain('statut')
    expect(ecriture.conditions).toEqual([
      'statut=a_valider', 'montant_ht is null', 'montant_tva is null', 'montant_ttc is null', 'montant_devise is null', 'tiers is null',
    ])
  })

  it('garde le tiers déjà saisi : seuls les montants partent, sans condition sur le tiers', async () => {
    etat.extractions.set('photo.jpg', lue)
    const r = await relireDocuments([nonLue({ tiers: 'Saisi à la main' })], new Set(['nl']))
    expect(r.montantsEcrits).toEqual([{ nomFichier: 'photo.jpg', tiers: false }])
    const ecriture = journal.find((j) => j.action === 'update')!
    expect(ecriture.charge).not.toHaveProperty('tiers')
    expect(ecriture.conditions).not.toContain('tiers is null')
  })

  it('ne touche jamais une pièce validée, ni une pièce dont un montant a été saisi', async () => {
    etat.extractions.set('a.pdf', lue)
    etat.extractions.set('b.pdf', lue)
    await relireDocuments([
      nonLue({ id: 'a', nom_fichier: 'a.pdf', statut: 'validee', date_piece: null }),
      nonLue({ id: 'b', nom_fichier: 'b.pdf', montant_ht: 30, date_piece: null }),
    ], AUCUN_TEXTE)
    // Seule la date part, comme hier.
    expect(journal.filter((j) => j.action === 'update').map((j) => Object.keys(j.charge!))).toEqual([['date_piece'], ['date_piece']])
  })

  it('dit la pièce que la base n’a pas laissé écrire (complétée entre-temps), sans la compter écrite', async () => {
    etat.extractions.set('photo.jpg', lue)
    etat.aucuneLigneTouchee = true
    const r = await relireDocuments([nonLue()], new Set(['nl']))
    expect(r.montantsEcrits).toEqual([])
    expect(r.montantsNonEcrits).toEqual(['photo.jpg'])
  })

  it('n’écrit rien quand la relecture ne lit pas davantage de montant', async () => {
    etat.extractions.set('photo.jpg', { date_piece: '2025-03-10', tiers: 'PHARMACIE', montant_ttc: null, montant_ht: null, montant_tva: null })
    const r = await relireDocuments([nonLue()], new Set(['nl']))
    expect(r.montantsEcrits).toEqual([])
    expect(r.montantsNonEcrits).toEqual([])
    expect(journal.some((j) => j.action === 'update')).toBe(false)
  })
})

describe('dates déduites', () => {
  it('distingue une date déduite de la mise en page d’une date lue sur un libellé', async () => {
    // Ce qui permet de garder la règle de dernier recours sans deviner en silence : l'écran annonce
    // les déduites à part, avec leur valeur, et l'utilisateur les vérifie d'un coup d'œil.
    etat.extractions.set('lue.pdf', { date_piece: '2023-01-31' })
    etat.extractions.set('deduite.pdf', { date_piece: '2023-02-28', _date_deduite: true })
    const r = await relireDocuments([
      piece({ id: '1', nom_fichier: 'lue.pdf', storage_path: 'd1/lue.pdf' }),
      piece({ id: '2', nom_fichier: 'deduite.pdf', storage_path: 'd1/deduite.pdf' }),
    ], AUCUN_TEXTE)

    expect(r.datees).toEqual([
      { nomFichier: 'lue.pdf', date: '2023-01-31', deduite: false },
      { nomFichier: 'deduite.pdf', date: '2023-02-28', deduite: true },
    ])
  })

  it('n’invente pas une déduction quand le drapeau est absent', async () => {
    etat.extractions.set('a.pdf', { date_piece: '2023-01-31' })
    const r = await relireDocuments([piece({ id: '1', nom_fichier: 'a.pdf', storage_path: 'd1/a.pdf' })], AUCUN_TEXTE)
    expect(r.datees[0].deduite).toBe(false)
  })
})

describe('piecesARelire — ne repayer Textract que pour ce qui manque', () => {
  it('retient une pièce sans date, et une pièce sans texte lu', () => {
    const retenues = piecesARelire([
      piece({ id: 'sans-date', date_piece: null }),
      piece({ id: 'sans-texte', date_piece: '2023-01-31' }),
      piece({ id: 'complete', date_piece: '2023-01-31' }),
      piece({ id: 'sans-fichier', date_piece: null, storage_path: '' }),
    ], new Set(['sans-date', 'complete']))
    expect(retenues.map((p) => p.id)).toEqual(['sans-date', 'sans-texte'])
  })

  it('ne retient rien quand tout est daté et lu', () => {
    // Chaque relecture est un appel Textract facturé : relire un dossier déjà complet serait payer
    // deux fois la même lecture.
    expect(piecesARelire([piece({ id: 'a', date_piece: '2023-01-31' })], new Set(['a']))).toEqual([])
  })

  // Une pièce dans un format que Textract refuse n'obtiendra JAMAIS de texte : sans ce filtre elle
  // reste éligible à chaque lancement, et le compte affiché sur le bouton ne descend jamais.
  it("écarte un format que Textract ne sait pas lire, qui resterait éligible à vie", () => {
    const retenues = piecesARelire([
      piece({ id: 'lisible', nom_fichier: 'facture.pdf', date_piece: '2023-01-31' }),
      piece({ id: 'csv', nom_fichier: 'releve.csv', date_piece: '2023-01-31' }),
    ], AUCUN_TEXTE)
    expect(retenues.map((p) => p.id)).toEqual(['lisible'])
  })
})

describe('texte lu — ce qui manquait à l’arbitrage', () => {
  it('archive le texte sous la pièce, dans son dossier', async () => {
    etat.extractions.set('boulanger.pdf', { date_piece: '2025-03-04', texte_ocr: 'BOULANGER\nFOUR MICRO-ONDES\n199,99' })
    const r = await relireDocuments(
      [piece({ id: 'p9', dossier_id: 'd7', nom_fichier: 'boulanger.pdf', storage_path: 'd7/boulanger.pdf' })],
      AUCUN_TEXTE,
    )

    const archive = journal.find((j) => j.action === 'upsert:piece_textes_ocr')
    expect(archive?.charge).toMatchObject({
      piece_id: 'p9', dossier_id: 'd7', texte: 'BOULANGER\nFOUR MICRO-ONDES\n199,99',
    })
    expect(r.textesArchives).toEqual(['boulanger.pdf'])
  })

  it('archive le texte même quand aucune date n’est trouvée', async () => {
    // C'est justement la pièce indatable dont l'opérateur a le plus besoin de savoir ce qu'elle
    // contient : la priver de son texte parce que sa date manque serait exactement à l'envers.
    etat.extractions.set('illisible.pdf', { date_piece: null, texte_ocr: 'FOUR MICRO-ONDES' })
    const r = await relireDocuments(
      [piece({ id: 'p1', nom_fichier: 'illisible.pdf', storage_path: 'd1/illisible.pdf' })],
      AUCUN_TEXTE,
    )
    expect(r.textesArchives).toEqual(['illisible.pdf'])
    expect(r.sansDate.map((s) => s.nomFichier)).toEqual(['illisible.pdf'])
  })

  it('n’archive rien quand Textract n’a rien lu', async () => {
    // Un texte vide ferait croire à l'écran que le document a été lu et qu'il ne contient rien,
    // alors que le vrai message est « la lecture a échoué ».
    etat.extractions.set('floue.jpg', { date_piece: '2025-01-31', texte_ocr: '   ' })
    const r = await relireDocuments(
      [piece({ id: 'p1', nom_fichier: 'floue.jpg', storage_path: 'd1/floue.jpg' })],
      AUCUN_TEXTE,
    )
    expect(journal.some((j) => j.action === 'upsert:piece_textes_ocr')).toBe(false)
    expect(r.textesArchives).toEqual([])
  })

  it('n’archive rien quand la fonction déployée ne rend pas encore ce champ', async () => {
    // L'application et l'Edge Function se déploient séparément : pendant quelques minutes, l'une peut
    // attendre un champ que l'autre n'envoie pas encore. Cela ne doit rien casser.
    etat.extractions.set('ancienne.pdf', { date_piece: '2025-01-31' })
    const r = await relireDocuments(
      [piece({ id: 'p1', nom_fichier: 'ancienne.pdf', storage_path: 'd1/ancienne.pdf' })],
      AUCUN_TEXTE,
    )
    expect(r.textesArchives).toEqual([])
    expect(r.datees).toHaveLength(1)
  })
})


const document = (o: Partial<DocumentDivers> = {}): DocumentDivers => ({
  id: 'd1', dossier_id: 'dos1', sous_dossier_id: null, storage_path: 'dos1/snir.pdf',
  storage_hash: null, nom_fichier: 'snir.pdf', categorie: 'autre', attached_to_cotisation_id: null,
  notes: null, created_at: '2026-01-01T00:00:00Z', ...o,
} as DocumentDivers)

describe('documentsARelire — ne repayer Textract que pour ce qui manque', () => {
  it("retient les documents sans texte, écarte ceux qui en ont un", () => {
    const retenus = documentsARelire(
      [document({ id: 'a' }), document({ id: 'b' }), document({ id: 'c' })],
      new Set(['b']),
    )
    expect(retenus.map((d) => d.id)).toEqual(['a', 'c'])
  })

  it("écarte un document sans chemin de stockage — il n'y a rien à relire", () => {
    expect(documentsARelire([document({ id: 'a', storage_path: '' })], new Set())).toEqual([])
  })

  // LE CAS RÉEL, mesuré le 20/09/2026 sur le dossier `test` : 37 documents relus, 36 textes archivés
  // et un relevé bancaire CSV qui rend `UnsupportedDocumentException` (HTTP 400). N'ayant jamais de
  // texte, il repartait à chaque clic — le bouton annonçait « (1) » indéfiniment, et l'écran « 1
  // échec », c'est-à-dire un incident à réessayer.
  it("écarte le relevé CSV, que Textract refuse et qui revenait à chaque relecture", () => {
    const retenus = documentsARelire([
      document({ id: 'snir', nom_fichier: 'snir.pdf' }),
      document({ id: 'releve', nom_fichier: 'T_cpte_02871_du_01-01-2025_au_31-12-2025.csv' }),
    ], new Set())
    expect(retenus.map((d) => d.id)).toEqual(['snir'])
  })
})

describe('relireTextesDocuments', () => {
  it("archive le texte lu sous document_id, jamais sous piece_id", () => {
    // La table porte piece_id XOR document_id : viser la mauvaise colonne ferait échouer le CHECK,
    // ou pire, rattacherait le texte d'un document à une pièce.
    etat.extractions.set('snir.pdf', { texte_ocr: 'RELEVÉ SNIR 2025\nHonoraires 92 340 €' })
    return relireTextesDocuments([document({ id: 'doc-9', nom_fichier: 'snir.pdf' })], new Set()).then((r) => {
      expect(r.textesArchives).toEqual(['snir.pdf'])
      const upsert = journal.find((e) => e.action === 'upsert:piece_textes_ocr')
      expect(upsert?.cible).toBe('doc-9')
      expect(upsert?.charge?.document_id).toBe('doc-9')
      expect(upsert?.charge?.piece_id).toBeUndefined()
    })
  })

  it("n'écrit RIEN d'autre que le texte", async () => {
    // Un document n'a ni date, ni tiers, ni montant, ni statut en base. Cette fonction ne doit donc
    // produire aucun `update` — c'est ce qui la rend sûre à lancer sur un dossier entier.
    etat.extractions.set('attestation.pdf', { texte_ocr: 'ATTESTATION', date_piece: '2025-03-01', tiers: 'URSSAF' })
    await relireTextesDocuments([document({ nom_fichier: 'attestation.pdf' })], new Set())
    expect(journal.filter((e) => e.action === 'update')).toEqual([])
  })

  it("distingue « Textract n'a rien lu » d'un échec", async () => {
    // L'appel a bien eu lieu et a bien été facturé : le redire en « échec » ferait relancer
    // indéfiniment la relecture sur les mêmes fichiers muets.
    etat.extractions.set('scan-vide.pdf', { texte_ocr: '   ' })
    const r = await relireTextesDocuments([document({ nom_fichier: 'scan-vide.pdf' })], new Set())
    expect(r.sansTexte).toEqual(['scan-vide.pdf'])
    expect(r.textesArchives).toEqual([])
    expect(r.echecs).toEqual([])
  })

  it("un échec n'interrompt pas le lot", async () => {
    etat.telechargementsEnEchec.add('dos1/perdu.pdf')
    etat.extractions.set('suivant.pdf', { texte_ocr: 'lisible' })
    const r = await relireTextesDocuments(
      [
        document({ id: 'a', nom_fichier: 'perdu.pdf', storage_path: 'dos1/perdu.pdf' }),
        document({ id: 'b', nom_fichier: 'suivant.pdf', storage_path: 'dos1/suivant.pdf' }),
      ],
      new Set(),
    )
    expect(r.echecs.map((e) => e.nomFichier)).toEqual(['perdu.pdf'])
    expect(r.textesArchives).toEqual(['suivant.pdf'])
  })

  it('ne relit pas un document dont le texte est déjà en base', async () => {
    const r = await relireTextesDocuments([document({ id: 'deja' })], new Set(['deja']))
    expect(journal.filter((e) => e.action === 'extract')).toEqual([])
    expect(r).toEqual({ textesArchives: [], sansTexte: [], echecs: [], coupure: null })
  })

  it('reste séquentiel — jamais deux analyses Textract en vol', async () => {
    etat.delaiMs = 5
    etat.extractions.set('a.pdf', { texte_ocr: 'a' })
    etat.extractions.set('b.pdf', { texte_ocr: 'b' })
    etat.extractions.set('c.pdf', { texte_ocr: 'c' })
    await relireTextesDocuments(
      [
        document({ id: 'a', nom_fichier: 'a.pdf', storage_path: 'dos1/a.pdf' }),
        document({ id: 'b', nom_fichier: 'b.pdf', storage_path: 'dos1/b.pdf' }),
        document({ id: 'c', nom_fichier: 'c.pdf', storage_path: 'dos1/c.pdf' }),
      ],
      new Set(),
    )
    expect(etat.maxEnVol).toBe(1)
  })

  // Une coupure arrête le lot (relecture adverse du 12/12/2026, la règle des pièces) : le document en cours est nommé, jamais « en
  // échec », et les suivants ne partent pas — chacun serait une lecture facturée de plus, perdue dans le même vide.
  it('s’arrête à la première coupure, la nomme, et ne lit pas les suivants', async () => {
    etat.extractions.set('a.pdf', { texte_ocr: 'a' })
    etat.extractions.set('b.pdf', new Error('TypeError: Load failed'))
    etat.extractions.set('c.pdf', { texte_ocr: 'c' })
    const progression: number[] = []
    const r = await relireTextesDocuments([
      document({ id: 'a', nom_fichier: 'a.pdf', storage_path: 'dos1/a.pdf' }),
      document({ id: 'b', nom_fichier: 'b.pdf', storage_path: 'dos1/b.pdf' }),
      document({ id: 'c', nom_fichier: 'c.pdf', storage_path: 'dos1/c.pdf' }),
    ], new Set(), (fait) => progression.push(fait))
    expect(r.coupure).toEqual({ nomFichier: 'b.pdf' })
    expect(r.echecs).toEqual([])
    expect(r.textesArchives).toEqual(['a.pdf'])
    expect(journal.filter((j) => j.action === 'extract').map((j) => j.cible)).toEqual(['a.pdf', 'b.pdf'])
    expect(progression.at(-1)).toBe(2)
  })

  // L'archivage du texte lu se VÉRIFIE (relecture adverse du 12/12/2026) : son refus était ignoré, et le document se disait
  // « archivé » sur un texte que la base n'avait pas pris ; coupé, il arrête le lot comme une extraction coupée.
  it('un archivage refusé est un échec, un archivage coupé arrête le lot', async () => {
    etat.extractions.set('a.pdf', { texte_ocr: 'a' })
    etat.extractions.set('b.pdf', { texte_ocr: 'b' })
    etat.extractions.set('c.pdf', { texte_ocr: 'c' })
    etat.erreursTexte.set('a', { message: 'new row violates row-level security policy' })
    etat.erreursTexte.set('b', { message: 'TypeError: Failed to fetch' })
    const r = await relireTextesDocuments([
      document({ id: 'a', nom_fichier: 'a.pdf', storage_path: 'dos1/a.pdf' }),
      document({ id: 'b', nom_fichier: 'b.pdf', storage_path: 'dos1/b.pdf' }),
      document({ id: 'c', nom_fichier: 'c.pdf', storage_path: 'dos1/c.pdf' }),
    ], new Set())
    expect(r.textesArchives).toEqual([])
    expect(r.echecs.map((e) => e.nomFichier)).toEqual(['a.pdf'])
    expect(r.echecs[0].message).toContain('texte lu n’a pas pu être archivé')
    expect(r.coupure).toEqual({ nomFichier: 'b.pdf' })
    expect(journal.filter((j) => j.action === 'extract').map((j) => j.cible)).toEqual(['a.pdf', 'b.pdf'])
  })

  it('remonte la progression, dernier appel compris', async () => {
    etat.extractions.set('a.pdf', { texte_ocr: 'a' })
    const vues: [number, number][] = []
    await relireTextesDocuments(
      [document({ nom_fichier: 'a.pdf', storage_path: 'dos1/a.pdf' })],
      new Set(),
      (fait, total) => vues.push([fait, total]),
    )
    expect(vues).toEqual([[0, 1], [1, 1]])
  })
})

// CFCS-Q1 (12/11/2026) : la base ne lie pas le chemin d'une pièce ni d'un document à son dossier, et le client en insère.
// La relecture télécharge aux droits du cabinet PUIS écrit sur la pièce ce qu'elle a lu, que le client voit : un chemin
// d'un autre dossier n'est jamais demandé au stockage, ni lu, ni écrit, et l'échec ne le recopie pas.
describe('un chemin hors du dossier de la ligne n’est jamais demandé au stockage (CFCS-Q1)', () => {
  it('une pièce qui nomme le fichier d’un autre dossier : un échec, sans téléchargement ni écriture', async () => {
    etat.extractions.set('vol.pdf', { date_piece: '2025-03-04', texte_ocr: 'SECRET\nDE D2' })
    const r = await relireDocuments([
      piece({ id: 'p1', dossier_id: 'd1', nom_fichier: 'vol.pdf', storage_path: 'd2/vol.pdf' }),
      piece({ id: 'p2', dossier_id: 'd1', nom_fichier: 'vol.pdf', storage_path: 'd1/../d2/vol.pdf' }),
    ], AUCUN_TEXTE)
    expect(journal).toEqual([])
    expect(r.echecs).toHaveLength(2)
    expect(r.echecs.every((e) => !e.message.includes('d2'))).toBe(true)
    expect(r.textesArchives).toEqual([])
    expect(r.datees).toEqual([])
  })

  it('un document qui nomme le fichier d’un autre dossier : de même', async () => {
    etat.extractions.set('snir.pdf', { texte_ocr: 'SECRET DE D2' })
    const r = await relireTextesDocuments([document({ id: 'doc-x', storage_path: 'autre/snir.pdf' })], new Set())
    expect(journal).toEqual([])
    expect(r.echecs).toHaveLength(1)
    expect(r.echecs[0].message).not.toContain('autre')
  })
})

// LES DATES DÉDUITES, DITES AU CALENDRIER CIVIL (parcours du banc, 01/12/2026) : le bilan de « Relire les documents » listait chaque
// date déduite telle que la lecture la rend, « → 2026-11-19 », là où tout écran dit « 19/11/2026 » (lib/format.ts).
describe('phraseDesDatesDeduites — le bilan des dates déduites de la mise en page', () => {
  it('nomme chaque fichier et sa date au format jour/mois/année, jamais l’ISO de la lecture', () => {
    const phrase = phraseDesDatesDeduites([{ nomFichier: 'ticket.pdf', date: '2026-11-19' }, { nomFichier: 'note.pdf', date: '2026-01-02' }])
    expect(phrase).toBe('\nDont 2 déduites de la mise en page, à vérifier :\n• ticket.pdf → 19/11/2026\n• note.pdf → 02/01/2026')
    expect(phrase).not.toContain('2026-11-19')
  })

  it('n’en nomme que dix, et compte les autres', () => {
    const phrase = phraseDesDatesDeduites(Array.from({ length: 12 }, (_, i) => ({ nomFichier: `f${i}.pdf`, date: '2026-03-04' })))
    expect(phrase.match(/• /g)).toHaveLength(10)
    expect(phrase.endsWith('\n… et 2 autres')).toBe(true)
  })

  it('ne dit rien quand aucune date n’est déduite', () => {
    expect(phraseDesDatesDeduites([])).toBe('')
  })
})
