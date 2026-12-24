import { beforeEach, describe, expect, it, vi } from 'vitest'
import { REFUS_D_UN_BORDEREAU_LU } from './refusDesBordereaux'
import { REFUS_D_UN_NUMERO_DE_SECURITE_SOCIALE_LU } from './refusDesNumerosDeSecuriteSociale'

// Client Supabase et extraction simulés (même motif que packGenerator.test.ts) : ce module est fait
// d'appels à la base, au stockage et à l'Edge Function d'extraction.
const etat = {
  pieces: { data: [] as { storage_hash: string | null }[], error: null as { message: string; code?: string } | null },
  documents: { data: [] as { storage_hash: string | null }[], error: null as { message: string; code?: string } | null },
  uploadError: null as { message: string } | null,
  insertError: null as { message: string; code?: string } | null,
  // Le retrait de compensation échoue lui aussi : le fichier reste en place, et il faut que ça
  // se dise — rien ne recharge le stockage, donc personne ne le verrait autrement.
  removeError: null as { message: string } | null,
  // Le stockage répond sans erreur mais ne rend rien retiré (une policy qui ne l'ouvre pas) : le retrait n'a pas eu lieu.
  removeMuet: false,
  extraction: null as Record<string, unknown> | null,
  extractionLeve: false,
  extractionBordereau: false,
  extractionNumero: false,
  // Plafond du serveur (« Max rows » de PostgREST, qui ne se signale pas) et total annoncé quand le
  // test veut le faire mentir.
  plafond: null as number | null,
  compteAnnonce: null as number | null,
}
const journal: { action: string; cible: string }[] = []
// Ce que l'import envoie au stockage : le type que porte le corps est celui que le seau juge (lib/bornesStockage.ts).
const corpsDeposes: Blob[] = []

vi.mock('./supabase', () => {
  const lecture = (table: 'pieces' | 'documents') => {
    // `range` honoré et `count` annoncé : sans cela, la lecture par tranches des empreintes ne
    // serait pas mise à l'épreuve — or c'est elle qui empêche un import en masse de repartir en
    // double au-delà du plafond de PostgREST.
    let debut = 0
    let fin = Number.MAX_SAFE_INTEGER
    // L'empreinte que l'import relit juste avant l'envoi (`fichierDejaPresent`) : le filtre APPLIQUÉ, sinon toute empreinte au
    // dossier ferait dire « déjà présent » à chaque fichier.
    let empreinte: unknown = undefined
    const chaine = {
      select: () => chaine,
      eq: (colonne: string, valeur: unknown) => { if (colonne === 'storage_hash') empreinte = valeur; return chaine },
      not: () => chaine,
      order: () => chaine,
      range: (d: number, f: number) => { debut = d; fin = f; return chaine },
      then: (resoudre: (v: unknown) => unknown) => {
        const src = etat[table]
        if (src.error) return Promise.resolve(resoudre({ data: null, error: src.error, count: null }))
        if (empreinte !== undefined) {
          const visees = src.data.filter((l) => l.storage_hash === empreinte)
          return Promise.resolve(resoudre({ data: visees, error: null, count: visees.length }))
        }
        const demande = fin - debut + 1
        const taille = etat.plafond == null ? demande : Math.min(demande, etat.plafond)
        return Promise.resolve(resoudre({
          data: src.data.slice(debut, debut + taille),
          error: null,
          count: etat.compteAnnonce ?? src.data.length,
        }))
      },
    }
    return chaine
  }
  return {
    supabase: {
      from: (table: string) => table === 'taux_change_bce'
        // Le cache des taux de change, que la conversion d'une pièce en devise lit : une coupure (relecture du 12/12/2026).
        ? { select: () => ({ eq: () => ({ gte: () => ({ lte: () => Promise.resolve({ data: null, error: { message: 'coupure du réseau' } }) }) }) }) }
        : ({
        ...lecture(table === 'pieces' ? 'pieces' : 'documents'),
        // `.insert().select().single()` et non `.insert()` seul : l'import rend désormais la ligne
        // écrite, à laquelle rattacher le texte OCR (voir lib/texteOcr.ts) — sa policy exige que la
        // pièce existe déjà. Le faux client reproduit ce chaînage, sinon il testerait une écriture
        // que la production ne fait plus.
        insert: (ligne: Record<string, unknown>) => {
          journal.push({ action: `insert:${table}`, cible: String(ligne.categorie ?? ligne.type_piece ?? '') })
          return {
            select: () => ({
              single: () => Promise.resolve(
                etat.insertError
                  ? { data: null, error: etat.insertError }
                  : { data: { id: `id-${table}` }, error: null },
              ),
            }),
          }
        },
        // Archivage du texte lu. La cible lit `document_id` autant que `piece_id` : le texte est
        // désormais conservé pour les deux, et un faux client qui n'en connaîtrait qu'un rendrait le
        // test aveugle à la moitié du comportement.
        upsert: (ligne: Record<string, unknown>) => {
          journal.push({ action: `upsert:${table}`, cible: String(ligne.piece_id ?? ligne.document_id ?? '') })
          return Promise.resolve({ error: null })
        },
      }),
      storage: {
        from: () => ({
          upload: (chemin: string, corps: Blob) => {
            journal.push({ action: 'upload', cible: chemin })
            corpsDeposes.push(corps)
            return Promise.resolve({ error: etat.uploadError })
          },
          remove: (chemins: string[]) => {
            journal.push({ action: 'remove', cible: chemins.join(',') })
            // Le stockage rend les objets qu'il a retirés, sous leur nom entier ; rien quand il refuse ou ne voit rien.
            const data = etat.removeError || etat.removeMuet ? [] : chemins.map((name) => ({ name }))
            return Promise.resolve({ data: etat.removeError ? null : data, error: etat.removeError })
          },
        }),
      },
    },
  }
})

vi.mock('./extraction', async (importOriginal) => {
  const reel = await importOriginal<typeof import('./extraction')>()
  return {
    ...reel,
    hashFichier: async (f: Blob) => `hash-de-${(f as File).name}`,
    extractPiece: async () => {
      if (etat.extractionLeve) throw new Error('Textract indisponible')
      if (etat.extractionBordereau) throw Object.assign(new Error('Ce document a la forme d’un bordereau'), { code: 'bordereau' })
      if (etat.extractionNumero) throw Object.assign(new Error('Ce document porte un numéro de sécurité sociale.'), { code: 'numero_de_securite_sociale' })
      return etat.extraction
    },
  }
})

// La conversion d'une photo HEIC (lib/pieceADeposer.ts) : le drapeau par un accesseur, baissé par défaut ; le navigateur simulé.
const conversion = { prevue: false, echoue: false, nonChargee: false, tropGrande: false }
vi.mock('./conversionHeicRegle', async (importOriginal) => {
  const reel = await importOriginal<typeof import('./conversionHeicRegle')>()
  return { ...reel, get CONVERSION_HEIC_PREVUE() { return conversion.prevue } }
})
vi.mock('./conversionHeic', async (importOriginal) => {
  const reel = await importOriginal<typeof import('./conversionHeic')>()
  return {
    ...reel,
    convertirEnJpeg: async () => {
      if (conversion.echoue) throw new reel.ConversionImpossible('decodage')
      if (conversion.nonChargee) throw new reel.ConversionImpossible('chargement')
      if (conversion.tropGrande) throw new reel.ConversionImpossible('dimensions')
      return new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], { type: 'image/jpeg' })
    },
  }
})

// L'EMPREINTE UNIQUE AU DOSSIER (COURSES-BASE-Q1, la préparée n° 72) : le drapeau joué dans ses deux états par un accesseur,
// baissé par défaut.
const empreinte = { enBase: false }
vi.mock('./empreinteUniqueAuDossier', async (importOriginal) => {
  const reel = await importOriginal<typeof import('./empreinteUniqueAuDossier')>()
  return { ...reel, get EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE() { return empreinte.enBase } }
})

const { chargerHashsExistants, importerFichierDossier, extensionDe } = await import('./importFichiers')
const { fichierLaisseDe } = await import('./orphelinDuDepot')

const fichier = (nom: string, octets: number[] = [0x25, 0x50, 0x44, 0x46]) =>
  new File([new Uint8Array(octets)], nom, { type: 'application/pdf' })

const importer = (nom: string, hashsConnus = new Set<string>()) =>
  importerFichierDossier({ dossierId: 'd1', file: fichier(nom), sousDossierId: null, hashsConnus, userId: 'u1' })

beforeEach(() => {
  empreinte.enBase = false
  conversion.prevue = false
  conversion.echoue = false
  conversion.nonChargee = false
  conversion.tropGrande = false
  etat.pieces = { data: [], error: null }
  etat.documents = { data: [], error: null }
  etat.plafond = null
  etat.compteAnnonce = null
  etat.uploadError = null
  etat.insertError = null
  etat.removeError = null
  etat.removeMuet = false
  etat.extraction = { classification: 'facture', date_piece: '2026-03-10', tiers: 'EDF', montant_ttc: 120, confiance: 'haute' }
  etat.extractionLeve = false
  etat.extractionBordereau = false
  etat.extractionNumero = false
  journal.length = 0
  corpsDeposes.length = 0
})

describe('extensionDe', () => {
  it('reconnaît un format à son extension', () => {
    expect(extensionDe('Facture.PDF')).toBe('pdf')
  })
})

// LES BORNES DU SEAU DES PIÈCES (ligne 22.6) : ce que l'import acceptait — l'extension pdf, jpg, jpeg, png ou csv, sinon
// la signature — reste ce qu'il accepte ; il le juge AVANT tout envoi, avec la taille, et dépose un corps du type décidé.
describe('importerFichierDossier — les bornes du seau', () => {
  it('accepte un fichier sans extension en lisant sa signature, et le dépose en PDF', async () => {
    // `split('.').pop()` rend le nom entier quand il n'y a pas de point : se fier à l'extension
    // seule rejetterait un PDF valide simplement renommé.
    const resultat = await importerFichierDossier({ dossierId: 'd1', file: fichier('scan_sans_extension'), sousDossierId: null, hashsConnus: new Set(), userId: 'u1' })
    expect(resultat.statut).toBe('ok')
    expect(corpsDeposes.map((c) => c.type)).toEqual(['application/pdf'])
  })

  it('refuse un format que le seau n’admet pas, sans rien lire ni rien envoyer', async () => {
    const resultat = await importerFichierDossier({ dossierId: 'd1', file: fichier('scan_sans_extension', [0, 0, 0, 0]), sousDossierId: null, hashsConnus: new Set(), userId: 'u1' })
    expect(resultat).toEqual({ statut: 'erreur', message: 'Non importé : format non pris en charge (une pièce se dépose en PDF, JPEG, PNG ou CSV)', definitif: true })
    expect(journal).toEqual([])
  })

  it('refuse un fichier plus lourd que la borne, en disant son poids', async () => {
    const lourd = fichier('scan.pdf')
    Object.defineProperty(lourd, 'size', { value: 25 * 1024 * 1024 })
    const resultat = await importerFichierDossier({ dossierId: 'd1', file: lourd, sousDossierId: null, hashsConnus: new Set(), userId: 'u1' })
    expect(resultat).toEqual({ statut: 'erreur', message: 'Non importé : il pèse 25\u00a0Mo, au-delà des 20\u00a0Mo qu’une pièce peut peser', definitif: true })
    expect(journal).toEqual([])
  })

  it('dépose un CSV en text/csv, quel que soit le type que le navigateur lui a mis', async () => {
    const csv = new File(['date;montant'], 'export.csv', { type: 'application/vnd.ms-excel' })
    const resultat = await importerFichierDossier({ dossierId: 'd1', file: csv, sousDossierId: null, hashsConnus: new Set(), userId: 'u1' })
    expect(resultat.statut).toBe('ok')
    expect(corpsDeposes.map((c) => c.type)).toEqual(['text/csv'])
  })
})

// UNE PHOTO D'UN BORDEREAU DE TÉLÉTRANSMISSION (BOR6, troisième partie, 27/11/2026) : reconnue à la lecture, avant l'envoi.
describe('importerFichierDossier — un bordereau reconnu à la lecture', () => {
  it('n’envoie rien au stockage, ne retient pas l’empreinte, et dit le refus au cabinet', async () => {
    etat.extractionBordereau = true
    const hashs = new Set<string>()
    const issue = await importerFichierDossier({
      dossierId: 'd1', file: new File(['photo'], 'photo.jpg', { type: 'image/jpeg' }), sousDossierId: null, hashsConnus: hashs, userId: 'u1',
    })
    expect(issue).toEqual({ statut: 'erreur', message: `Non importé : ${REFUS_D_UN_BORDEREAU_LU}`, definitif: true })
    expect(hashs.size).toBe(0)
    expect(journal).toEqual([])
    expect(corpsDeposes).toEqual([])
  })
})

// UN DOCUMENT QUI PORTE UN NUMÉRO DE SÉCURITÉ SOCIALE (PATIENT-DOC-Q1 (A), préparé le 24/12/2026) : reconnu à la lecture, avant
// l'envoi ; un refus définitif, que le lot ne rejoue pas (lib/rejeuDuLot.ts).
describe('importerFichierDossier — un numéro de sécurité sociale reconnu à la lecture', () => {
  it('n’envoie rien au stockage, ne retient pas l’empreinte, et dit le refus au cabinet', async () => {
    etat.extractionNumero = true
    const hashs = new Set<string>()
    const issue = await importerFichierDossier({
      dossierId: 'd1', file: new File(['photo'], 'ordonnance.jpg', { type: 'image/jpeg' }), sousDossierId: null, hashsConnus: hashs, userId: 'u1',
    })
    expect(issue).toEqual({ statut: 'erreur', message: `Non importé : ${REFUS_D_UN_NUMERO_DE_SECURITE_SOCIALE_LU}`, definitif: true })
    expect(hashs.size).toBe(0)
    expect(journal).toEqual([])
    expect(corpsDeposes).toEqual([])
  })
})

describe('chargerHashsExistants', () => {
  it('réunit les empreintes des pièces et des documents', async () => {
    etat.pieces.data = [{ storage_hash: 'a' }, { storage_hash: null }]
    etat.documents.data = [{ storage_hash: 'b' }]
    expect([...(await chargerHashsExistants('d1'))].sort()).toEqual(['a', 'b'])
  })

  it('recolle les tranches quand le serveur plafonne', async () => {
    // Lue d'un coup, la liste n'aurait qu'une empreinte sur trois — et l'import en masse aurait
    // réimporté les deux autres, en silence.
    etat.plafond = 1
    etat.pieces.data = [{ storage_hash: 'a' }, { storage_hash: 'b' }, { storage_hash: 'c' }]
    expect([...(await chargerHashsExistants('d1'))].sort()).toEqual(['a', 'b', 'c'])
  })

  it('lève quand la lecture ne peut pas se dire complète', async () => {
    // La base annonce cinq empreintes et n'en rend qu'une, puis plus rien. Rendre l'ensemble
    // partiel serait pire que rien : le dédoublonnage laisserait passer tout ce qu'il ignore.
    etat.plafond = 1
    etat.compteAnnonce = 5
    etat.pieces.data = [{ storage_hash: 'a' }]
    await expect(chargerHashsExistants('d1')).rejects.toThrow('Empreintes des fichiers déjà importés illisibles')
  })

  it('lève quand une lecture échoue, au lieu de rendre un ensemble vide', async () => {
    // Le piège : un ensemble vide veut dire « rien n'est encore importé ». Sur un import en masse,
    // une lecture refusée faisait donc repartir tout un dossier en double.
    etat.pieces = { data: [], error: { message: 'permission denied' } }
    await expect(chargerHashsExistants('d1')).rejects.toThrow('Empreintes des fichiers déjà importés illisibles')
  })
})

describe('importerFichierDossier', () => {
  it('range une facture dans Pièces, à valider', async () => {
    const resultat = await importer('facture.pdf')
    expect(resultat.statut).toBe('ok')
    expect(journal.filter((j) => j.action === 'insert:pieces')).toHaveLength(1)
  })

  it('range un relevé ou une attestation dans Documents', async () => {
    etat.extraction = { classification: 'releve_bancaire' }
    await importer('releve.pdf')
    expect(journal.map((j) => j.action)).toContain('insert:documents_divers')
  })

  it('archive le texte lu d’un DOCUMENT, pas seulement celui d’une pièce', async () => {
    // Même règle que côté client (lib/depot.test.ts) : les deux pipelines sont jumeaux, et c'est par
    // l'import en masse que 67 documents sont arrivés en perdant chacun son texte.
    etat.extraction = { classification: 'releve_bancaire', texte_ocr: 'RELEVE SNIR 2025' }
    const resultat = await importer('snir.pdf')
    expect(resultat.statut).toBe('ok')
    expect(journal.find((j) => j.action === 'upsert:piece_textes_ocr')?.cible).toBe('id-documents_divers')
  })

  it('range un justificatif de recette dans Pièces, en vente', async () => {
    // Même règle que côté client (lib/depot.test.ts) : les deux pipelines sont jumeaux et c'est la
    // classification, pas l'appelant, qui décide du sens. L'import en masse est le chemin par lequel
    // les bordereaux arrivent par paquets — un par mois et par praticien.
    etat.extraction = { classification: 'facture_vente', date_piece: '2025-12-09', montant_ttc: 364.75 }
    const resultat = await importer('bordereau.pdf')
    expect(resultat.statut).toBe('ok')
    expect(journal.find((j) => j.action === 'insert:pieces')?.cible).toBe('vente')
    expect(resultat.message).toContain('recette')
    expect(resultat.message).toBe('Classé « Justificatif de recette » → Justificatifs')
  })

  it('classe un CSV en relevé sans tenter d’extraction', async () => {
    // Textract ne sait pas lire un CSV ; dans ce contexte c'en est presque toujours un export bancaire.
    etat.extractionLeve = true // prouverait un appel à l'extraction en faisant échouer le test
    const resultat = await importer('export.csv')
    expect(resultat.message).toContain('Relevé bancaire')
    // Il nomme l'onglet où il arrive comme la barre latérale le nomme (parcours du banc, 01/12/2026) : « → Documents » laissait
    // chercher un onglet qui s'appelle « Documents administratifs », sous le groupe « Documents ».
    expect(resultat.message).toBe('Classé « Relevé bancaire » → Documents administratifs')
  })

  it('archive quand même le fichier si l’extraction échoue', async () => {
    etat.extractionLeve = true
    const resultat = await importer('illisible.pdf')
    expect(resultat.statut).toBe('ok')
    expect(resultat.message).toContain('à refaire à la main')
    expect(journal.filter((j) => j.action === 'insert:pieces')).toHaveLength(1)
  })

  it('ignore un fichier déjà connu sans rien envoyer', async () => {
    const resultat = await importer('facture.pdf', new Set(['hash-de-facture.pdf']))
    expect(resultat.statut).toBe('doublon')
    expect(journal).toEqual([])
  })

  // DEPOT-CABINET-Q1 (A), 01/12/2026 : la règle du dépôt du client (lib/depot.ts). Le fichier ne se retire que sur un REFUS
  // que la base a rendu, le retrait se vérifie sur ce que le stockage rend, et l'erreur dit le fichier resté ou l'issue
  // incertaine. Sans cela, un import interrompu laissait des fichiers que plus rien ne référence — ou, sur une coupure, une
  // pièce peut-être écrite dont le fichier aurait été retiré.
  it('retire le fichier quand la base REFUSE la ligne ; le retrait vérifié, l’erreur est celle de l’insertion', async () => {
    etat.insertError = { message: 'permission denied', code: '42501' }
    await expect(importer('facture.pdf')).rejects.toMatchObject({ message: 'permission denied' })
    expect(journal.map((j) => j.action)).toEqual(['upload', 'insert:pieces', 'remove'])
  })

  it('une coupure (aucun refus rendu) ne retire rien : la pièce a pu être écrite, et l’erreur le dit', async () => {
    etat.insertError = { message: 'Failed to fetch', code: '' }
    const console_ = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      await expect(importer('facture.pdf')).rejects.toMatchObject({
        message: 'la connexion à internet s’est coupée ; faute de réponse, on ne sait pas si la pièce a été enregistrée : le fichier envoyé n’a pas été retiré',
      })
      expect(journal.map((j) => j.action)).toEqual(['upload', 'insert:pieces'])
    } finally {
      console_.mockRestore()
    }
  })

  // RELECTURE ADVERSE DE L'IMPORT EN LOT (12/12/2026) : un envoi coupé au milieu se disait par la seule coupure — le fichier a
  // pu arriver au stockage sans que sa ligne soit tentée. L'issue incertaine se dit, rien n'est retiré, et l'erreur la porte
  // TYPÉE pour le bilan du lot.
  it('un envoi coupé au milieu : l’issue incertaine dite et portée typée, aucune ligne tentée, rien de retiré', async () => {
    etat.uploadError = { message: 'TypeError: Load failed' }
    const console_ = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const erreur = await importer('facture.pdf').then(() => null, (e: unknown) => e)
      expect(erreur).toMatchObject({
        message: 'la connexion à internet s’est coupée ; faute de réponse, on ne sait pas si le fichier envoyé est arrivé : s’il l’est, il reste dans le dossier, sans pièce ni document qui le désigne',
      })
      expect(fichierLaisseDe(erreur)).toBe('envoi_sans_reponse')
      expect(journal.map((j) => j.action)).toEqual(['upload'])
    } finally {
      console_.mockRestore()
    }
  })

  it('un envoi refusé par le stockage (pas une coupure) remonte tel quel, sans fichier laissé', async () => {
    etat.uploadError = { message: 'objet refusé' }
    const erreur = await importer('facture.pdf').then(() => null, (e: unknown) => e)
    expect(erreur).toMatchObject({ message: 'objet refusé' })
    expect(fichierLaisseDe(erreur)).toBeNull()
  })

  it('le fichier resté et l’issue incertaine d’une insertion se portent typés', async () => {
    const console_ = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      etat.insertError = { message: 'permission denied', code: '42501' }
      etat.removeMuet = true
      expect(fichierLaisseDe(await importer('facture.pdf').then(() => null, (e: unknown) => e))).toBe('reste')
      etat.removeMuet = false
      etat.insertError = { message: 'Failed to fetch', code: '' }
      expect(fichierLaisseDe(await importer('facture.pdf').then(() => null, (e: unknown) => e))).toBe('incertain')
    } finally {
      console_.mockRestore()
    }
  })

  it('un retrait que le stockage ne rend pas fait se dit : le fichier reste, l’erreur le nomme', async () => {
    etat.insertError = { message: 'permission denied', code: '42501' }
    etat.removeMuet = true
    const console_ = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      await expect(importer('facture.pdf')).rejects.toMatchObject({
        message: 'permission denied ; le fichier envoyé n’a pas pu être retiré : il reste dans le dossier, sans pièce ni document qui le désigne',
      })
    } finally {
      console_.mockRestore()
    }
  })

  it('journalise le fichier resté ORPHELIN quand le retrait échoue lui aussi', async () => {
    // Le retrait est une COMPENSATION : s'il rate en silence, il laisse exactement l'orphelin qu'il
    // existe pour éviter. Rien ne recharge le STOCKAGE — aucun écran ne le relit jamais — donc le
    // journal et l'erreur dite sont les seules traces possibles ; et chaque nouvel essai en déposerait un de plus, le
    // chemin portant un horodatage.
    etat.insertError = { message: 'permission denied', code: '42501' }
    etat.removeError = { message: 'objet verrouillé' } as never
    const console_ = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      await expect(importer('facture.pdf')).rejects.toMatchObject({ message: expect.stringMatching(/^permission denied ; le fichier envoyé n’a pas pu être retiré/) })
      const dit = console_.mock.calls.map((c) => String(c[0]))
      expect(dit.some((m) => m.includes('ORPHELIN'))).toBe(true)
      // Le CHEMIN, pas seulement « ça a raté » : sans lui, le signalement ne désigne aucun fichier.
      const chemin = journal.find((j) => j.action === 'upload')!.cible
      expect(dit.some((m) => m.includes(chemin))).toBe(true)
    } finally {
      console_.mockRestore()
    }
  })

  it('ne retient l’empreinte qu’une fois la ligne écrite', async () => {
    // Elle était ajoutée avant l'envoi : un fichier dont l'import venait d'échouer était ensuite
    // annoncé « déjà présent », et n'était jamais réimporté.
    const hashs = new Set<string>()
    etat.insertError = { message: 'permission denied', code: '42501' }
    await expect(importer('facture.pdf', hashs)).rejects.toThrow()
    expect(hashs.size).toBe(0)

    etat.insertError = null
    await importer('facture.pdf', hashs)
    expect([...hashs]).toEqual(['hash-de-facture.pdf'])
  })

  it('repère un doublon entre deux fichiers du même lot', async () => {
    const hashs = new Set<string>()
    await importer('facture.pdf', hashs)
    expect((await importer('facture.pdf', hashs)).statut).toBe('doublon')
  })

  // DEUX ONGLETS (24/12/2026, lib/relectureAvantDEcrire.ts) : les empreintes du lot sont lues au départ ; le même fichier importé
  // depuis par un autre onglet entrait une seconde fois. Relue en base juste avant l'envoi, l'empreinte l'écarte.
  it('écarte un fichier importé depuis la lecture des empreintes du lot, sans rien envoyer', async () => {
    const hashs = new Set<string>()
    etat.pieces = { data: [{ storage_hash: 'hash-de-facture.pdf' }], error: null }
    const resultat = await importer('facture.pdf', hashs)
    expect(resultat.statut).toBe('doublon')
    expect(journal.filter((j) => j.action === 'upload' || j.action.startsWith('insert'))).toEqual([])
    expect(hashs.has('hash-de-facture.pdf')).toBe(true)
  })

  it('une empreinte qu’on ne peut pas relire n’importe rien : le fichier est en erreur, « non envoyé », rejouable', async () => {
    etat.documents = { data: [], error: { message: 'permission denied for table documents_divers', code: '42501' } }
    const resultat = await importer('facture.pdf')
    expect(resultat).toEqual({ statut: 'erreur', message: 'Non envoyé : Vérification des doublons impossible : la base a refusé la lecture, code 42501' })
    expect(journal.filter((j) => j.action === 'upload' || j.action.startsWith('insert'))).toEqual([])
  })

  // UNE LECTURE COUPÉE N'EST PAS UN ENVOI COUPÉ (24/12/2026) : rien n'est parti. Levée, l'erreur portait « Failed to fetch », que
  // `estUnImportCoupe` prenait pour un envoi resté sans réponse — « Peut-être envoyé », et le lot arrêté. Rendue comme le calcul
  // d'empreinte ou une lecture ratée d'avant l'envoi : une erreur rejouable, dite « non envoyé », et le lot continue.
  it('une relecture de l’empreinte coupée par le réseau : « non envoyé », rejouable, jamais une coupure d’envoi', async () => {
    etat.pieces = { data: [], error: { message: 'TypeError: Failed to fetch' } }
    const resultat = await importer('facture.pdf')
    expect(resultat.statut).toBe('erreur')
    expect(resultat.definitif).toBeUndefined()
    expect(resultat.message).toBe('Non envoyé : la connexion à internet s’est coupée pendant la vérification des doublons, rien n’est parti')
    expect(journal.filter((j) => j.action === 'upload' || j.action.startsWith('insert'))).toEqual([])
  })
})

// RELECTURE ADVERSE DU DÉPÔT DU PRATICIEN (12/12/2026), portée au jumeau du cabinet.
describe('importerFichierDossier — rien ne part au stockage avant ce qui peut encore échouer', () => {
  it('une pièce en devise dont le taux ne se lit pas : l’import échoue sans laisser de fichier au stockage', async () => {
    etat.extraction = { classification: 'facture', date_piece: '2026-03-10', tiers: 'AMAZON US', montant_ttc: 120, devise: 'USD', confiance: 'haute' }
    await expect(importer('invoice.pdf')).rejects.toThrow('Taux de change illisibles : coupure du réseau')
    expect(journal.map((j) => j.action)).not.toContain('upload')
  })
})

// LA PHOTO HEIC CONVERTIE EN JPEG AVANT L'IMPORT (demande du cabinet du 19/12/2026, `CONVERSION_HEIC_PREVUE`).
describe('importerFichierDossier — la photo HEIC convertie en JPEG', () => {
  const OCTETS_HEIC = [0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63]
  const importerHeic = (hashsConnus = new Set<string>()) => importerFichierDossier({
    dossierId: 'd1', file: new File([new Uint8Array(OCTETS_HEIC)], 'IMG_0042.HEIC'), sousDossierId: null, hashsConnus, userId: 'u1',
  })

  it('drapeau baissé : « Non importé », le refus d’hier, définitif', async () => {
    const issue = await importerHeic()
    expect(issue).toMatchObject({ statut: 'erreur', definitif: true })
    expect(issue.message).toMatch(/^Non importé : format HEIC/)
    expect(journal).toEqual([])
  })

  it('drapeau levé : le JPEG part, le message le dit, les deux empreintes retenues dans le lot', async () => {
    conversion.prevue = true
    const connus = new Set<string>()
    const issue = await importerHeic(connus)
    expect(issue.statut).toBe('ok')
    expect(issue.message).toMatch(/ — photo HEIC convertie en JPEG \(IMG_0042\.HEIC\)$/)
    expect(corpsDeposes.map((c) => c.type)).toEqual(['image/jpeg'])
    expect([...connus].sort()).toEqual(['hash-de-IMG_0042.HEIC', 'hash-de-IMG_0042.jpg'])
  })

  it('drapeau levé : l’original déjà importé dans le lot se dit doublon, rien n’est envoyé', async () => {
    conversion.prevue = true
    expect(await importerHeic(new Set(['hash-de-IMG_0042.HEIC']))).toEqual({ statut: 'doublon', message: 'Déjà présent dans ce dossier — ignoré' })
    expect(journal).toEqual([])
  })

  it('drapeau levé, conversion ratée : le refus d’hier', async () => {
    conversion.prevue = true
    conversion.echoue = true
    expect((await importerHeic()).message).toMatch(/^Non importé : format HEIC/)
    expect(journal).toEqual([])
  })

  it('drapeau levé, le décodeur qui ne se charge pas : dit comme tel, et rejouable (jamais `definitif`)', async () => {
    conversion.prevue = true
    conversion.nonChargee = true
    const { CONVERSION_NON_CHARGEE } = await import('./pieceADeposer')
    expect(await importerHeic()).toEqual({ statut: 'erreur', message: `Non importé : ${CONVERSION_NON_CHARGEE}` })
    expect(journal).toEqual([])
  })
  it('drapeau levé, une photo trop grande pour cet appareil : sa phrase, définitive, jamais « format non pris en charge »', async () => {
    conversion.prevue = true
    conversion.tropGrande = true
    const { CONVERSION_TROP_GRANDE } = await import('./pieceADeposer')
    expect(await importerHeic()).toEqual({ statut: 'erreur', message: `Non importé : ${CONVERSION_TROP_GRANDE}`, definitif: true })
    expect(journal).toEqual([])
  })
})

describe('importerFichierDossier — le même fichier déposé par une autre session entre la relecture et l’insertion (COURSES-BASE-Q1)', () => {
  const refusDe = (contrainte: string) => ({ message: `duplicate key value violates unique constraint "${contrainte}"`, code: '23505' })

  it('le drapeau baissé : rien ne change — le refus de la base, le fichier retiré', async () => {
    etat.insertError = refusDe('pieces_empreinte_unique_au_dossier')
    await expect(importer('facture.pdf')).rejects.toMatchObject({ code: '23505' })
    expect(journal.map((j) => j.action)).toEqual(['upload', 'insert:pieces', 'remove'])
  })

  it('levé : « Déjà présent dans ce dossier — ignoré », le fichier de cet import retiré, l’empreinte connue du lot', async () => {
    empreinte.enBase = true
    etat.insertError = refusDe('pieces_empreinte_unique_au_dossier')
    const connus = new Set<string>()
    expect(await importer('facture.pdf', connus)).toEqual({ statut: 'doublon', message: 'Déjà présent dans ce dossier — ignoré' })
    expect(journal.map((j) => j.action)).toEqual(['upload', 'insert:pieces', 'remove'])
    expect(connus.size).toBe(1)
  })

  it('levé : un document qui heurte la contrainte des documents, de même', async () => {
    empreinte.enBase = true
    etat.extraction = { classification: 'releve_bancaire' }
    etat.insertError = refusDe('documents_divers_empreinte_unique_au_dossier')
    expect(await importer('releve.pdf')).toEqual({ statut: 'doublon', message: 'Déjà présent dans ce dossier — ignoré' })
    expect(journal.map((j) => j.action)).toEqual(['upload', 'insert:documents_divers', 'remove'])
  })

  it('levé, le fichier resté au stockage : une erreur, sous la phrase du doublon, qui dit le fichier resté', async () => {
    empreinte.enBase = true
    etat.insertError = refusDe('pieces_empreinte_unique_au_dossier')
    etat.removeMuet = true
    const console_ = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      await expect(importer('facture.pdf')).rejects.toMatchObject({ message: expect.stringMatching(/^ce fichier est déjà au dossier ; /) })
    } finally {
      console_.mockRestore()
    }
  })

  it('levé : un autre refus 23505 reste le refus de la base', async () => {
    empreinte.enBase = true
    etat.insertError = refusDe('pieces_flux_unique')
    await expect(importer('facture.pdf')).rejects.toMatchObject({ code: '23505' })
  })
})
