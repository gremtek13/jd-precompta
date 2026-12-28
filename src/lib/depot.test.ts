import { beforeEach, describe, expect, it, vi } from 'vitest'
import { REFUS_D_UN_BORDEREAU_LU_AU_CLIENT } from './refusDesBordereaux'
import { REFUS_D_UN_NUMERO_DE_SECURITE_SOCIALE_LU_AU_CLIENT } from './refusDesNumerosDeSecuriteSociale'

// Client Supabase et extraction simulés (même motif que importFichiers.test.ts, dont ce module est le
// jumeau côté client). Le faux client journalise ce qui part vraiment vers la base et le stockage :
// c'est le seul moyen de distinguer « le fichier a été rangé » de « le fichier a été perdu en
// silence », qui donnent tous deux `{ statut: 'ok' }` vu de l'écran.
const etat = {
  presents: new Set<string>(),
  lectureDoublonLeve: false,
  // De vraies instances d'Error : `PostgrestError` et `StorageError` étendent Error, et c'est ce qui
  // décide si l'écran affiche la cause réelle ou le générique « l'envoi a échoué ». Un simple objet
  // `{ message }` aurait testé un comportement que la production n'a pas.
  uploadError: null as Error | null,
  insertError: null as Error | null,
  // Le retrait de compensation échoue lui aussi : le fichier reste en place, et il faut que ça
  // se dise — rien ne recharge le stockage, donc personne ne le verrait autrement.
  removeError: null as Error | null,
  // Le retrait que la policy du seau n'ouvre pas : le stockage rend une liste VIDE, sans erreur (DEPOT-CLIENT-Q1 — sous la
  // session du client, sans la policy du déposant, c'est ce qu'il rend toujours).
  removeRendVide: false,
  // Écriture acceptée mais relecture vide : ce que rendrait une policy qui autorise l'insert sans
  // autoriser le select. Ni erreur, ni ligne — le cas qu'un `if (error)` seul laisserait passer.
  insertRendVide: false,
  extraction: null as Record<string, unknown> | null,
  extractionLeve: false,
  extractionBordereau: false,
  extractionNumero: false,
  utilisateur: 'u1' as string | null,
  // Le cache des taux de change ne se lit pas (une coupure) : `montantsPourPiece` lève pour une pièce en devise.
  tauxIllisible: false,
  // Le message de ce refus : celui d'un navigateur coupé, pour une coupure AVANT l'envoi.
  tauxMessage: 'coupure du réseau',
  // Les appels à la lecture (extract-piece) : un fichier qu'elle refusera ne doit pas lui être envoyé.
  lectures: 0,
}
// `type` note le sens de la pièce écrite : « rangé dans Pièces » ne suffit plus à décrire un dépôt
// correct depuis qu'un justificatif de recette peut y entrer à l'envers.
const journal: { action: string; cible: string; type?: string }[] = []
// Ce que le dépôt envoie au stockage : le type que porte le corps est celui que le seau juge (lib/bornesStockage.ts).
const corpsDeposes: Blob[] = []

// L'ÉTAT D'AVANT LA CASE « DOSSIER » (B6a, rangée dans l'export sous 296) : le doublon lu par `fichierDejaPresent`, l'auteur
// nul accepté — éprouvé tant que son code existe. Le dépôt sous la case levée (le doublon demandé à `doublon_au_depot`,
// l'auteur de la session exigé) se joue dans depotCaseDossier.test.ts.
vi.mock('./caseDossier', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./caseDossier')>()),
  CASE_DOSSIER_PREVUE: false,
}))

vi.mock('./supabase', () => ({
  supabase: {
    from: (table: string) => ({
      // La lecture du cache des taux de change (lib/tauxChange.ts), seule lecture du dépôt d'une pièce en devise.
      select: () => {
        const chaine: Record<string, unknown> = {}
        const reponse = etat.tauxIllisible ? { data: null, error: { message: etat.tauxMessage } } : { data: [], error: null }
        Object.assign(chaine, { eq: () => chaine, gte: () => chaine, lte: () => Promise.resolve(reponse) })
        return chaine
      },
      // `.insert().select().single()` et non `.insert()` seul : le dépôt rend désormais la ligne
      // créée, de quoi proposer au client d'y ajouter une précision tout de suite (voir
      // lib/commentaires.ts). Le faux client reproduit ce chaînage, sans quoi il testerait une
      // écriture que la production ne fait plus.
      // Le texte OCR s'archive par upsert (voir lib/texteOcr.ts) — le faux client doit le porter,
      // sinon la branche Documents échouerait dès qu'une extraction rend un texte.
      upsert: (ligne: Record<string, unknown>) => {
        journal.push({
          action: `upsert:${table}`,
          cible: String(ligne.piece_id ?? ligne.document_id ?? ''),
        })
        return Promise.resolve({ error: null })
      },
      insert: (ligne: Record<string, unknown>) => {
        journal.push({
          action: `insert:${table}`,
          cible: String(ligne.categorie ?? ligne.uploaded_by ?? ''),
          type: ligne.type_piece as string | undefined,
        })
        return {
          select: () => ({
            single: () => Promise.resolve(
              etat.insertError
                ? { data: null, error: etat.insertError }
                : { data: etat.insertRendVide ? null : { id: `id-${table}` }, error: null },
            ),
          }),
        }
      },
    }),
    auth: {
      getUser: () => Promise.resolve({ data: { user: etat.utilisateur ? { id: etat.utilisateur } : null } }),
    },
    storage: {
      from: () => ({
        upload: (chemin: string, corps: Blob) => {
          journal.push({ action: 'upload', cible: chemin })
          corpsDeposes.push(corps)
          return Promise.resolve({ error: etat.uploadError })
        },
        // Comme le stockage : les objets retirés, sous leur nom entier ; rien sur une erreur ; une liste vide quand sa policy
        // ne l'ouvre pas.
        remove: (chemins: string[]) => {
          journal.push({ action: 'remove', cible: chemins.join(',') })
          if (etat.removeError) return Promise.resolve({ data: null, error: etat.removeError })
          return Promise.resolve({ data: etat.removeRendVide ? [] : chemins.map((name) => ({ name })), error: null })
        },
      }),
    },
  },
}))

vi.mock('./extraction', async (importOriginal) => {
  const reel = await importOriginal<typeof import('./extraction')>()
  return {
    ...reel,
    hashFichier: async (f: Blob) => `hash-de-${await f.text()}`,
    // Volontairement asynchrone comme la vraie (elle interroge la base) : c'est cet `await` qui laisse
    // deux dépôts parallèles se croiser, et le test du lot ci-dessous n'aurait aucun sens sans lui.
    fichierDejaPresent: async (_dossierId: string, hash: string) => {
      await Promise.resolve()
      if (etat.lectureDoublonLeve) throw new Error('Vérification des doublons impossible : permission denied')
      return etat.presents.has(hash)
    },
    extractPiece: async () => {
      etat.lectures += 1
      if (etat.extractionLeve) throw new Error('Textract indisponible')
      if (etat.extractionBordereau) throw Object.assign(new Error('Ce document a la forme d’un bordereau'), { code: 'bordereau' })
      if (etat.extractionNumero) throw Object.assign(new Error('Ce document porte un numéro de sécurité sociale.'), { code: 'numero_de_securite_sociale' })
      return etat.extraction
    },
  }
})

// LA CONVERSION D'UNE PHOTO HEIC (lib/pieceADeposer.ts) : le drapeau joué dans ses deux états par un accesseur, baissé par
// défaut (tous les tests d'avant le jouent ainsi) ; la conversion du navigateur simulée, chaque appel rendant un JPEG DIFFÉRENT
// (`conversion.varie`) pour éprouver la réservation de l'original dans un lot.
const conversion = { prevue: false, appels: 0, echoue: false, varie: false, nonChargee: false, tropGrande: false }
vi.mock('./conversionHeicRegle', async (importOriginal) => {
  const reel = await importOriginal<typeof import('./conversionHeicRegle')>()
  return { ...reel, get CONVERSION_HEIC_PREVUE() { return conversion.prevue } }
})
vi.mock('./conversionHeic', async (importOriginal) => {
  const reel = await importOriginal<typeof import('./conversionHeic')>()
  return {
    ...reel,
    convertirEnJpeg: async () => {
      conversion.appels += 1
      const rang = conversion.appels
      await Promise.resolve()
      if (conversion.echoue) throw new reel.ConversionImpossible('decodage')
      if (conversion.nonChargee) throw new reel.ConversionImpossible('chargement')
      if (conversion.tropGrande) throw new reel.ConversionImpossible('dimensions')
      return new Blob([new Uint8Array([0xff, 0xd8, 0xff]), `jpeg${conversion.varie ? rang : ''}`], { type: 'image/jpeg' })
    },
  }
})

// L'EMPREINTE UNIQUE AU DOSSIER (COURSES-BASE-Q1, la préparée n° 72) : le drapeau joué dans ses deux états par un accesseur,
// baissé par défaut (tous les tests d'avant le jouent ainsi).
const empreinte = { enBase: false }
vi.mock('./empreinteUniqueAuDossier', async (importOriginal) => {
  const reel = await importOriginal<typeof import('./empreinteUniqueAuDossier')>()
  return { ...reel, get EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE() { return empreinte.enBase } }
})

const { deposerFichier } = await import('./depot')
const {
  ENREGISTREMENT_INCERTAIN_AU_DEPOT, ENVOI_SANS_REPONSE_AU_DEPOT, ENVOI_SANS_REPONSE_RETIRE_AU_DEPOT, FICHIER_RESTE_AU_DEPOT,
} = await import('./orphelinDuDepot')
const { CONNEXION_COUPEE, DEPOT_SANS_CONNEXION } = await import('./coupureDuReseau')

// Le contenu porte le hash (voir le faux `hashFichier`), le nom ne compte que pour le chemin et
// l'aiguillage CSV — exactement comme en vrai, où deux noms différents peuvent désigner le même
// document.
const fichier = (nom: string, contenu = nom) => new File([contenu], nom, { type: 'application/pdf' })

const deposer = (nom: string, contenu?: string, lot = new Set<string>()) =>
  deposerFichier('d1', fichier(nom, contenu), lot)

beforeEach(() => {
  empreinte.enBase = false
  conversion.prevue = false
  conversion.appels = 0
  conversion.echoue = false
  conversion.varie = false
  conversion.nonChargee = false
  conversion.tropGrande = false
  etat.presents = new Set()
  etat.lectureDoublonLeve = false
  etat.uploadError = null
  etat.insertError = null
  etat.removeError = null
  etat.removeRendVide = false
  etat.insertRendVide = false
  etat.extraction = { classification: 'facture', date_piece: '2026-03-10', tiers: 'EDF', montant_ttc: 120, confiance: 'haute' }
  etat.extractionLeve = false
  etat.tauxIllisible = false
  etat.tauxMessage = 'coupure du réseau'
  etat.lectures = 0
  etat.extractionBordereau = false
  etat.extractionNumero = false
  etat.utilisateur = 'u1'
  journal.length = 0
  corpsDeposes.length = 0
})

// LES BORNES DU SEAU DES PIÈCES (ligne 22.6). Le glisser-déposer de « Mes pièces » et l'appareil photo (`image/*`)
// laissaient partir n'importe quel fichier : le dépôt les juge désormais AVANT toute lecture et tout envoi, et dit le
// refus avec le poids et la borne.
describe('deposerFichier — les bornes du seau', () => {
  it('refuse un format que le seau n’admet pas, sans rien lire ni rien envoyer', async () => {
    const heic = new File([new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63])], 'IMG_0042.HEIC', { type: 'image/heic' })
    const lot = new Set<string>()
    // Une photo d'iPhone : le refus dit le remède (l'enregistrer en JPEG), pas seulement les formats admis.
    const issue = await deposerFichier('d1', heic, lot)
    expect(issue.statut).toBe('erreur')
    expect(issue.statut === 'erreur' && issue.message).toMatch(/^format HEIC .* JPEG .*« Le plus compatible »\), ou la photo se prend par le bouton « Prendre une photo », qui l’envoie en JPEG$/)
    expect(journal).toEqual([])
    // Rien n'est réservé dans le lot : le refus n'engage aucune empreinte.
    expect(lot.size).toBe(0)
  })

  // Relecture adverse du dépôt depuis un iPhone (19/12/2026) : une photo HEIC nommée « image.jpg » partait sous `image/jpeg`.
  it('une photo HEIC nommée « .jpg » : refusée avec le remède du client, rien lu, rien envoyé', async () => {
    const heic = new File([new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63])], 'image.jpg', { type: 'image/jpeg' })
    const issue = await deposerFichier('d1', heic, new Set())
    expect(issue.statut === 'erreur' && issue.message).toMatch(/^format HEIC .*« Prendre une photo »/)
    expect(journal).toEqual([])
  })

  it('refuse un fichier plus lourd que la borne — à la borne, il part', async () => {
    const trop = fichier('scan.pdf')
    Object.defineProperty(trop, 'size', { value: 20 * 1024 * 1024 + 1 })
    expect(await deposerFichier('d1', trop, new Set())).toEqual({
      statut: 'erreur', message: 'il pèse 20\u202f971\u202f521\u00a0octets, au-delà des 20\u202f971\u202f520\u00a0octets qu’une pièce peut peser',
    })
    expect(journal).toEqual([])
    const juste = fichier('scan.pdf')
    Object.defineProperty(juste, 'size', { value: 20 * 1024 * 1024 })
    expect((await deposerFichier('d1', juste, new Set())).statut).toBe('ok')
  })

  it('dépose le corps sous le type décidé, pas sous celui du navigateur', async () => {
    await deposerFichier('d1', new File(['date;montant'], 'releve.csv', { type: 'text/comma-separated-values' }), new Set())
    await deposerFichier('d1', new File(['jpeg'], 'photo.jpg', { type: '' }), new Set())
    expect(corpsDeposes.map((c) => c.type)).toEqual(['text/csv', 'image/jpeg'])
  })
})

// LA RELECTURE ADVERSE DE L'ENTRÉE DES DONNÉES (02/12/2026). Un fichier de zéro octet (un téléchargement raté, une photo
// que le téléphone n'a pas fini d'écrire) partait au stockage et devenait une pièce « déposée » sans justificatif, quand la
// réception par e-mail l'écarte (`vide`, ligne 22.91). Et un fichier que le navigateur ne sait plus lire (un fichier d'un
// service en ligne qui ne se télécharge pas, un fichier changé depuis le choix : `NotReadableError`) faisait LEVER le dépôt
// au lieu de rendre son erreur : « Mes pièces » perdait alors le bilan de tout le lot (`Promise.all`), et la ligne « en cours »
// du fichier restait affichée.
describe('deposerFichier — un fichier vide, un fichier illisible', () => {
  it('refuse un fichier de zéro octet, sans rien envoyer', async () => {
    const lot = new Set<string>()
    const issue = await deposerFichier('d1', new File([], 'facture.pdf', { type: 'application/pdf' }), lot)
    expect(issue.statut).toBe('erreur')
    expect(issue.statut === 'erreur' && issue.message).toMatch(/vide/)
    expect(journal).toEqual([])
    expect(lot.size).toBe(0)
  })

  it('rend une erreur, sans lever, quand le fichier ne se lit plus', async () => {
    const illisible = new File(['contenu'], 'facture.pdf', { type: 'application/pdf' })
    const refus = () => Promise.reject(new DOMException('The requested file could not be read', 'NotReadableError'))
    Object.defineProperty(illisible, 'arrayBuffer', { value: refus })
    Object.defineProperty(illisible, 'text', { value: refus })
    Object.defineProperty(illisible, 'slice', { value: () => ({ arrayBuffer: refus }) })
    const lot = new Set<string>()
    const issue = await deposerFichier('d1', illisible, lot)
    expect(issue.statut).toBe('erreur')
    expect(issue.statut === 'erreur' && issue.message).toMatch(/lu/)
    expect(journal).toEqual([])
    expect(lot.size).toBe(0)
  })
})

// UNE PHOTO D'UN BORDEREAU DE TÉLÉTRANSMISSION (BOR6, troisième partie, 27/11/2026) : seule la lecture d'extract-piece la
// reconnaît (422, `bordereau`) ; lue AVANT l'envoi, elle ne part pas au stockage, et le refus est dit au client.
describe('deposerFichier — un bordereau reconnu à la lecture', () => {
  it('ne dépose rien, ne réserve rien de plus, et dit le refus au client', async () => {
    etat.extractionBordereau = true
    const lot = new Set<string>()
    const issue = await deposerFichier('d1', new File(['photo'], 'photo.jpg', { type: 'image/jpeg' }), lot)
    expect(issue).toEqual({ statut: 'erreur', message: REFUS_D_UN_BORDEREAU_LU_AU_CLIENT, bordereau: 'lecture' })
    expect(journal).toEqual([])
    expect(corpsDeposes).toEqual([])
    expect(lot.size).toBe(0)
  })

  it('une lecture RATÉE, elle, reste tolérée : la pièce part sans rien de lu', async () => {
    etat.extractionLeve = true
    const issue = await deposerFichier('d1', new File(['photo'], 'photo.jpg', { type: 'image/jpeg' }), new Set())
    expect(issue.statut).toBe('ok')
    expect(journal.map((j) => j.action)).toEqual(['upload', 'insert:pieces'])
  })
})

// UN DOCUMENT QUI PORTE UN NUMÉRO DE SÉCURITÉ SOCIALE (PATIENT-DOC-Q1 (A), préparé le 24/12/2026) : extract-piece levée le refuse
// (422, `numero_de_securite_sociale`) ; lu AVANT l'envoi, il ne part pas au stockage, et le refus est dit au client.
describe('deposerFichier — un numéro de sécurité sociale reconnu à la lecture', () => {
  it('ne dépose rien, ne réserve rien de plus, et dit le refus au client — sans sorte de bordereau', async () => {
    etat.extractionNumero = true
    const lot = new Set<string>()
    const issue = await deposerFichier('d1', new File(['photo'], 'feuille.jpg', { type: 'image/jpeg' }), lot)
    expect(issue).toEqual({ statut: 'erreur', message: REFUS_D_UN_NUMERO_DE_SECURITE_SOCIALE_LU_AU_CLIENT })
    expect(journal).toEqual([])
    expect(corpsDeposes).toEqual([])
    expect(lot.size).toBe(0)
  })
})

describe('deposerFichier', () => {
  it('range une facture dans Pièces, à valider', async () => {
    expect(await deposer('facture.pdf')).toEqual({ statut: 'ok', cible: { type: 'piece', id: 'id-pieces' } })
    expect(journal.map((j) => j.action)).toEqual(['upload', 'insert:pieces'])
  })

  it('range une facture au débit', async () => {
    await deposer('facture.pdf')
    expect(journal.find((j) => j.action === 'insert:pieces')?.type).toBe('achat')
  })

  it('range un relevé ou une attestation dans Documents', async () => {
    etat.extraction = { classification: 'releve_bancaire' }
    await deposer('releve.pdf')
    expect(journal.map((j) => j.action)).toContain('insert:documents_divers')
  })

  it('archive le texte lu d’un DOCUMENT, pas seulement celui d’une pièce', async () => {
    // Textract tourne sur tous les fichiers ; le texte revenait donc aussi pour les relevés et les
    // SNIR, et il était jeté. Le dépôt client est le chemin par lequel arrivent les documents du
    // praticien — c'est là que la perte était la plus coûteuse.
    etat.extraction = { classification: 'releve_bancaire', texte_ocr: 'RELEVE SNIR 2025' }
    await deposer('snir.pdf')
    expect(journal.map((j) => j.action)).toEqual(['upload', 'insert:documents_divers', 'upsert:piece_textes_ocr'])
    expect(journal.find((j) => j.action === 'upsert:piece_textes_ocr')?.cible).toBe('id-documents_divers')
  })

  it('range un justificatif de recette dans Pièces, en vente', async () => {
    // Les deux moitiés comptent. Dans Documents, le bordereau serait perdu comme justificatif
    // d'encaissement ; en Pièces mais en « achat », son montant partirait en charge — et la recette
    // manquerait par-dessus le marché. Le dépôt client est le chemin le plus exposé : le praticien
    // photographie son bordereau, et il n'a pas le droit de corriger la pièce ensuite.
    etat.extraction = { classification: 'facture_vente', date_piece: '2025-12-09', montant_ttc: 364.75 }
    expect(await deposer('bordereau.pdf')).toEqual({ statut: 'ok', cible: { type: 'piece', id: 'id-pieces' } })
    expect(journal.find((j) => j.action === 'insert:pieces')?.type).toBe('vente')
  })

  it('classe un CSV en relevé sans tenter d’extraction', async () => {
    // Textract ne sait pas lire un CSV ; l'extraction est court-circuitée. `extractionLeve` ferait
    // échouer le test si le raccourci disparaissait.
    etat.extractionLeve = true
    expect(await deposer('export.csv')).toEqual({ statut: 'ok', cible: { type: 'document', id: 'id-documents_divers' } })
    expect(journal.find((j) => j.action === 'insert:documents_divers')?.cible).toBe('releve_bancaire')
  })

  // PRAT-OFX-Q1 (A), 20/12/2026 : un relevé OFX ou QIF déposé par le praticien se range comme un CSV, sans lecture, en texte brut.
  it('classe un relevé OFX ou QIF en relevé, sans lecture, en texte brut sous une clé « .txt », son nom gardé', async () => {
    etat.extractionLeve = true
    const ofx = new File(['OFXHEADER:100\r\nDATA:OFXSGML\r\n\r\n<OFX></OFX>'], 'releve-novembre.ofx', { type: 'application/x-ofx' })
    const qif = new File(['!Type:Bank\nD05/11/2026\nT-12,50\n^\n'], 'compte.qif', { type: '' })
    for (const f of [ofx, qif]) {
      journal.length = 0
      corpsDeposes.length = 0
      expect(await deposerFichier('d1', f, new Set()), f.name).toEqual({ statut: 'ok', cible: { type: 'document', id: 'id-documents_divers' } })
      expect(journal.find((j) => j.action === 'insert:documents_divers')?.cible, f.name).toBe('releve_bancaire')
      expect(journal.find((j) => j.action === 'upload')?.cible, f.name).toMatch(/^d1\/\d+-[0-9a-f]{32}\.txt$/)
      expect(corpsDeposes.map((c) => c.type), f.name).toEqual(['text/plain'])
    }
    expect(etat.lectures).toBe(0)
  })

  it('un fichier sous le nom d’un relevé sans sa forme : refusé, rien envoyé', async () => {
    const faux = new File(['<html>pas un relevé</html>'], 'releve.ofx', { type: 'application/x-ofx' })
    const issue = await deposerFichier('d1', faux, new Set())
    expect(issue.statut === 'erreur' && issue.message).toMatch(/^son nom est celui d’un relevé OFX ou QIF, mais son contenu n’en a pas la forme/)
    expect(journal).toEqual([])
  })

  it('archive quand même le fichier en Pièces si l’extraction échoue', async () => {
    // Le client n'a pas le droit de corriger une pièce après coup : un document illisible par
    // Textract doit quand même arriver au cabinet, à compléter à la main, pas être refusé.
    // Et le dépôt le DIT (relecture du 04/11/2026, D5) : réussi, mais la lecture n'a pas abouti.
    etat.extractionLeve = true
    expect(await deposer('illisible.pdf')).toEqual({ statut: 'ok', cible: { type: 'piece', id: 'id-pieces' }, lectureNonAboutie: true })
    expect(journal.map((j) => j.action)).toEqual(['upload', 'insert:pieces'])
  })

  it('refuse un fichier déjà en base sans rien envoyer', async () => {
    etat.presents.add('hash-de-facture.pdf')
    expect(await deposer('facture.pdf')).toEqual({ statut: 'doublon' })
    expect(journal).toEqual([])
  })

  // Un refus RENDU par la base : une erreur PostgREST porte son code (42501 pour une policy, P0001, 23514…). Une instance
  // d'Error, comme celles que le client rend (voir plus haut).
  const refusDeLaBase = () => Object.assign(new Error('permission denied'), { code: '42501' })

  it('retire le fichier du stockage quand la base refuse la ligne, et le stockage le rend retiré', async () => {
    // Sans ce nettoyage le fichier restait dans le stockage sans aucune ligne pointant dessus : le
    // client ne voyait rien, le cabinet non plus, et seule la suppression du dossier entier
    // l'aurait ramassé.
    etat.insertError = refusDeLaBase()
    expect(await deposer('facture.pdf')).toEqual({ statut: 'erreur', message: 'permission denied' })
    expect(journal.map((j) => j.action)).toEqual(['upload', 'insert:pieces', 'remove'])
  })

  it('DIT le fichier resté quand le stockage ne le rend pas retiré — sa policy ne l’ouvre pas, sans erreur (DEPOT-CLIENT-Q1)', async () => {
    // Le défaut de la relecture adverse du 30/11/2026 : sous la session du client, aucune policy ne lui ouvrait le retrait,
    // le stockage rendait une liste vide SANS erreur, et le dépôt se croyait propre. Un retrait sans erreur n'est pas un
    // retrait : l'écran dit le fichier resté, le journal nomme son chemin.
    etat.insertError = refusDeLaBase()
    etat.removeRendVide = true
    const console_ = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(await deposer('facture.pdf')).toEqual({
        statut: 'erreur', message: `permission denied ; ${FICHIER_RESTE_AU_DEPOT}`, fichierLaisse: 'reste',
      })
      expect(journal.map((j) => j.action)).toEqual(['upload', 'insert:pieces', 'remove'])
      const dit = console_.mock.calls.map((c) => c.map(String).join(' '))
      const chemin = journal.find((j) => j.action === 'upload')!.cible
      expect(dit.some((m) => m.includes('ORPHELIN') && m.includes(chemin))).toBe(true)
    } finally {
      console_.mockRestore()
    }
  })

  it('journalise le fichier resté ORPHELIN quand le retrait échoue lui aussi, et le dit', async () => {
    // Le retrait est une COMPENSATION : s'il rate en silence, il laisse exactement l'orphelin qu'il
    // existe pour éviter. Rien ne recharge le STOCKAGE — aucun écran ne le relit jamais — donc le
    // journal en garde le chemin, et l'écran dit qu'un fichier reste ; chaque nouvel essai en
    // déposerait un de plus, le chemin portant un horodatage.
    etat.insertError = refusDeLaBase()
    etat.removeError = { message: 'objet verrouillé' } as never
    const console_ = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(await deposer('facture.pdf')).toMatchObject({ statut: 'erreur', fichierLaisse: 'reste' })
      const dit = console_.mock.calls.map((c) => c.map(String).join(' '))
      expect(dit.some((m) => m.includes('ORPHELIN'))).toBe(true)
      // Le CHEMIN, pas seulement « ça a raté » : sans lui, le signalement ne désigne aucun fichier.
      const chemin = journal.find((j) => j.action === 'upload')!.cible
      expect(dit.some((m) => m.includes(chemin))).toBe(true)
      expect(dit.some((m) => m.includes('objet verrouillé'))).toBe(true)
    } finally {
      console_.mockRestore()
    }
  })

  it('ne retire PAS le fichier quand la base n’a pas rendu de refus : la pièce a peut-être été enregistrée', async () => {
    // Une coupure (une erreur sans code) laisse l'insertion incertaine : retirer le fichier risquerait une pièce sans
    // fichier, pire qu'un orphelin — la règle de la fiche et des cotisations (relecture du 28/11/2026). L'écran le dit.
    etat.insertError = new Error('Failed to fetch')
    const console_ = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(await deposer('facture.pdf')).toEqual({
        statut: 'erreur', message: `${CONNEXION_COUPEE} ; ${ENREGISTREMENT_INCERTAIN_AU_DEPOT}`, fichierLaisse: 'incertain', coupure: true,
      })
      expect(journal.map((j) => j.action)).toEqual(['upload', 'insert:pieces'])
    } finally {
      console_.mockRestore()
    }
  })

  // UNE CONNEXION COUPÉE DITE EN FRANÇAIS (relecture adverse de l'espace du praticien, 12/12/2026) : le message du moteur
  // (« Load failed » de Safari, celui de l'iPhone) arrivait tel quel au praticien. Rien n'est retiré : aucune ligne n'a été tentée.
  // Mais le fichier a pu arriver sans que sa réponse revienne (relecture adverse de l'import en lot, 12/12/2026) : « le fichier est
  // à renvoyer » le taisait. L'issue incertaine se dit, et `fichierLaisse` la porte.
  // DEPOT-PERDU (A), 14/12/2026 : le stockage se relit par le retrait vérifié. Rien ne s'y lit retiré (absent, ou encore
  // injoignable) : l'issue reste inconnue et se dit comme hier.
  it('dit en français un envoi que la connexion coupée a arrêté, et que le fichier a peut-être été reçu', async () => {
    etat.uploadError = { message: 'Load failed', __isStorageError: true } as never
    etat.removeRendVide = true
    const console_ = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const resultat = await deposer('facture.pdf')
      expect(resultat).toEqual({
        statut: 'erreur', message: `${CONNEXION_COUPEE} ; ${ENVOI_SANS_REPONSE_AU_DEPOT}`, fichierLaisse: 'envoi_sans_reponse', coupure: true,
      })
      expect(journal.map((j) => j.action)).toEqual(['upload', 'remove'])
    } finally {
      console_.mockRestore()
    }
  })

  // DEPOT-PERDU (A) : le fichier était arrivé sans que la réponse revienne ; aucune ligne tentée, rien ne le désigne. Le stockage
  // le rend retiré : il n'y a plus d'orphelin, et l'écran le dit, sans `fichierLaisse`.
  it('retire le fichier arrivé sans réponse et le dit (DEPOT-PERDU)', async () => {
    etat.uploadError = { message: 'Load failed', __isStorageError: true } as never
    const resultat = await deposer('facture.pdf')
    expect(resultat).toEqual({ statut: 'erreur', message: `${CONNEXION_COUPEE} ; ${ENVOI_SANS_REPONSE_RETIRE_AU_DEPOT}`, coupure: true })
    expect(journal.map((j) => j.action)).toEqual(['upload', 'remove'])
    expect(journal[1].cible).toBe(journal[0].cible)
  })

  it('une erreur du stockage qui n’est pas une coupure ne retire rien', async () => {
    etat.uploadError = { message: 'The object exceeded the maximum allowed size', __isStorageError: true } as never
    const resultat = await deposer('facture.pdf')
    expect(resultat.statut).toBe('erreur')
    expect(journal.map((j) => j.action)).toEqual(['upload'])
  })

  it('une coupure AVANT l’envoi reste « le fichier est à renvoyer » : rien n’est parti', async () => {
    etat.extraction = { classification: 'facture', date_piece: '2026-03-10', tiers: 'AMAZON US', montant_ttc: 120, devise: 'USD', confiance: 'haute' }
    etat.tauxIllisible = true
    etat.tauxMessage = 'TypeError: Load failed'
    expect(await deposer('invoice.pdf')).toEqual({ statut: 'erreur', message: DEPOT_SANS_CONNEXION, coupure: true })
    expect(journal.map((j) => j.action)).not.toContain('upload')
  })

  it('ni sur une insertion acceptée dont la relecture revient vide — la ligne est peut-être là', async () => {
    etat.insertRendVide = true
    const console_ = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(await deposer('facture.pdf')).toEqual({
        statut: 'erreur', message: `l'enregistrement n'a rien rendu ; ${ENREGISTREMENT_INCERTAIN_AU_DEPOT}`, fichierLaisse: 'incertain',
      })
      expect(journal.map((j) => j.action)).not.toContain('remove')
    } finally {
      console_.mockRestore()
    }
  })

  it('le refus d’un document (un relevé) suit la même règle', async () => {
    etat.extraction = { classification: 'releve_bancaire' }
    etat.insertError = refusDeLaBase()
    etat.removeRendVide = true
    const console_ = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(await deposer('releve.pdf')).toMatchObject({ statut: 'erreur', fichierLaisse: 'reste' })
      expect(journal.map((j) => j.action)).toEqual(['upload', 'insert:documents_divers', 'remove'])
    } finally {
      console_.mockRestore()
    }
  })

  it('remonte l’échec de la vérification anti-doublon au lieu de déposer quand même', async () => {
    // Une lecture refusée est indiscernable d'un « aucun doublon » : la traiter comme telle ferait
    // recréer précisément la ligne en double que cette vérification existe pour empêcher.
    etat.lectureDoublonLeve = true
    const resultat = await deposer('facture.pdf')
    expect(resultat).toMatchObject({ statut: 'erreur' })
    expect(journal).toEqual([])
  })

  it('enregistre la pièce même sans session lisible, plutôt que d’échouer', async () => {
    // `uploaded_by` était lu avec `user!.id` : une session expirée entre l'envoi et l'insertion
    // faisait planter le dépôt sur un TypeError, après que le fichier soit déjà dans le stockage.
    etat.utilisateur = null
    expect(await deposer('facture.pdf')).toEqual({ statut: 'ok', cible: { type: 'piece', id: 'id-pieces' } })
    expect(journal.find((j) => j.action === 'insert:pieces')?.cible).toBe('')
  })
})

describe('doublons au sein d’un même dépôt', () => {
  it('n’envoie qu’une fois deux fichiers de contenu identique déposés ensemble', async () => {
    // Le défaut corrigé. ClientUpload lance les fichiers d'un même dépôt en parallèle : les deux
    // branches interrogent la base avant que l'une ait écrit sa ligne, et comme il n'existe aucun
    // index unique sur (dossier_id, storage_hash), la facture partait en double — donc comptée deux
    // fois dans le total du pack et dans la TVA déductible.
    const lot = new Set<string>()
    const memeFacture = 'contenu de la facture EDF'
    const [a, b] = await Promise.all([
      deposer('facture.pdf', memeFacture, lot),
      deposer('facture (1).pdf', memeFacture, lot),
    ])

    expect([a.statut, b.statut].sort()).toEqual(['doublon', 'ok'])
    expect(journal.filter((j) => j.action === 'insert:pieces')).toHaveLength(1)
    expect(journal.filter((j) => j.action === 'upload')).toHaveLength(1)
  })

  it('laisse passer deux fichiers différents du même dépôt', async () => {
    const lot = new Set<string>()
    const resultats = await Promise.all([
      deposer('facture-edf.pdf', 'EDF', lot),
      deposer('facture-orange.pdf', 'ORANGE', lot),
    ])
    expect(resultats.every((r) => r.statut === 'ok')).toBe(true)
    expect(journal.filter((j) => j.action === 'insert:pieces')).toHaveLength(2)
  })

  it('libère la réservation quand le dépôt échoue, pour qu’un réessai reste possible', async () => {
    // La réservation est posée avant l'envoi, donc avant de savoir s'il aboutira. La garder après un
    // échec ferait répondre « déjà déposé » à un fichier qui n'est jamais arrivé — le client n'a
    // alors plus aucun moyen de le renvoyer.
    const lot = new Set<string>()
    etat.insertError = new Error('permission denied')
    expect((await deposer('facture.pdf', 'EDF', lot)).statut).toBe('erreur')
    expect(lot.size).toBe(0)

    etat.insertError = null
    expect((await deposer('facture.pdf', 'EDF', lot)).statut).toBe('ok')
  })

  it('ne réserve rien qui empêcherait un dépôt légitime au lot suivant', async () => {
    // Le Set est celui de l'ÉCRAN, partagé d'un lot à l'autre : un dépôt réussi doit en libérer l'empreinte, la base faisant
    // foi ensuite. Ici la base ne connaît pas encore le fichier (faux client sans persistance), donc il doit repasser.
    const registre = new Set<string>()
    await deposer('facture.pdf', 'EDF', registre)
    expect(registre.size).toBe(0)
    expect((await deposer('facture.pdf', 'EDF', registre)).statut).toBe('ok')
  })

  it('libère l’empreinte aussi quand la base connaît déjà le fichier', async () => {
    // Le doublon de la base sort par un `return` du `try` : sans `finally`, l'empreinte restait dans le registre de l'écran.
    const registre = new Set<string>()
    etat.presents.add('hash-de-facture.pdf')
    expect((await deposer('facture.pdf', undefined, registre)).statut).toBe('doublon')
    expect(registre.size).toBe(0)
  })

  it('ne libère pas l’empreinte d’un autre dépôt en vol quand il se heurte à elle', async () => {
    // Le second dépôt voit l'empreinte réservée et s'arrête AVANT d'en réserver une : s'il la libérait en sortant, un
    // troisième dépôt passerait pendant que le premier travaille encore.
    const registre = new Set<string>()
    const premier = deposer('facture.pdf', 'EDF', registre)
    const second = deposer('facture (1).pdf', 'EDF', registre)
    // Dit « en vol », jamais « déjà au dossier » : le premier peut encore échouer (depot-praticien#1).
    expect(await second).toEqual({ statut: 'doublon', enVol: true })
    expect(registre.has('hash-de-EDF')).toBe(true)
    expect((await premier).statut).toBe('ok')
    expect(registre.size).toBe(0)
  })
})

describe('la ligne créée est nommée', () => {
  // Sans elle, l'écran devrait deviner laquelle des lignes rechargées est celle qu'on vient de
  // déposer — et sur deux photos de la même enseigne prises à une minute d'intervalle, il se
  // tromperait. C'est ce qui permet de proposer une précision sur LE bon dépôt, au seul moment où le
  // client sait encore pourquoi il l'a envoyé (voir lib/commentaires.ts).
  it('désigne la pièce pour une facture', async () => {
    const resultat = await deposer('facture.pdf')
    expect(resultat).toMatchObject({ cible: { type: 'piece' } })
  })

  it('désigne le document pour un relevé', async () => {
    etat.extraction = { classification: 'releve_bancaire' }
    expect(await deposer('releve.pdf')).toMatchObject({ cible: { type: 'document' } })
  })

  it('traite une insertion qui ne rend aucune ligne comme un échec, sans retirer le fichier que la ligne désigne peut-être', async () => {
    // Une policy qui laisse passer l'écriture mais interdit la relecture rendrait `data` nul sans
    // erreur. Sans cette garde, le dépôt s'annoncerait réussi en désignant une cible inexistante.
    // Et la ligne est alors probablement ÉCRITE : retirer le fichier la laisserait sans lui (DEPOT-CLIENT-Q1 — la policy du
    // déposant le refuserait d'ailleurs, la ligne le désignant) ; l'écran dit l'issue incertaine.
    etat.insertRendVide = true
    const console_ = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(await deposer('facture.pdf')).toMatchObject({ statut: 'erreur', fichierLaisse: 'incertain' })
      expect(journal.map((j) => j.action)).toEqual(['upload', 'insert:pieces'])
    } finally {
      console_.mockRestore()
    }
  })
})

// RELECTURE ADVERSE DU DÉPÔT DU PRATICIEN (12/12/2026).
describe('deposerFichier — rien ne part au stockage avant ce qui peut encore échouer', () => {
  it('une pièce en devise dont le taux ne se lit pas : l’erreur est dite, et aucun fichier n’est laissé au stockage', async () => {
    // Les montants convertis se calculaient APRÈS l'envoi au stockage : le cache des taux illisible (une coupure) faisait lever
    // le dépôt avec son fichier déjà parti, ni retiré ni dit — un orphelin de plus à chaque nouvel essai du praticien.
    etat.extraction = { classification: 'facture', date_piece: '2026-03-10', tiers: 'AMAZON US', montant_ttc: 120, devise: 'USD', confiance: 'haute' }
    etat.tauxIllisible = true
    const issue = await deposer('invoice.pdf')
    expect(issue).toEqual({ statut: 'erreur', message: 'Taux de change illisibles : coupure du réseau' })
    expect(journal.map((j) => j.action)).not.toContain('upload')
  })

  it('un PDF sans extension de plus de 10 Mo n’est pas envoyé à la lecture, qui le refuserait', async () => {
    const lourd = new File(['%PDF-1.7 contenu'], 'facture', { type: '' })
    Object.defineProperty(lourd, 'size', { value: 15 * 1024 * 1024 })
    const issue = await deposerFichier('d1', lourd, new Set())
    expect(issue).toEqual({ statut: 'ok', cible: { type: 'piece', id: 'id-pieces' }, lectureNonAboutie: true })
    expect(etat.lectures).toBe(0)
  })

  it('le fichier resté au stockage se dit au client sans le vouvoyer', () => {
    for (const phrase of [FICHIER_RESTE_AU_DEPOT, ENREGISTREMENT_INCERTAIN_AU_DEPOT]) expect(phrase).not.toMatch(/\b(?:vous|votre|vos)\b/i)
  })
})

// LA PHOTO HEIC CONVERTIE EN JPEG AVANT LE DÉPÔT (demande du cabinet du 19/12/2026, `CONVERSION_HEIC_PREVUE`).
describe('deposerFichier — la photo HEIC convertie en JPEG', () => {
  const OCTETS_HEIC = [0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63]
  const photoHeic = (nom = 'IMG_0042.HEIC') => new File([new Uint8Array(OCTETS_HEIC)], nom, { type: 'image/heic' })

  it('drapeau baissé : rien converti, la photo refusée avec son remède, comme hier', async () => {
    const issue = await deposerFichier('d1', photoHeic(), new Set())
    expect(issue.statut === 'erreur' && issue.message).toMatch(/^format HEIC .*« Prendre une photo »/)
    expect(conversion.appels).toBe(0)
    expect(journal).toEqual([])
  })

  it('drapeau levé : le JPEG est lu, déposé sous `image/jpeg` et rangé ; le résultat nomme l’original', async () => {
    conversion.prevue = true
    const issue = await deposerFichier('d1', photoHeic(), new Set())
    expect(issue).toEqual({ statut: 'ok', cible: { type: 'piece', id: 'id-pieces' }, convertie: 'IMG_0042.HEIC' })
    expect(etat.lectures).toBe(1)
    expect(corpsDeposes).toHaveLength(1)
    expect(corpsDeposes[0].type).toBe('image/jpeg')
    expect([...new Uint8Array(await corpsDeposes[0].slice(0, 3).arrayBuffer())]).toEqual([0xff, 0xd8, 0xff])
    expect(journal.map((j) => j.action)).toEqual(['upload', 'insert:pieces'])
    expect(journal[0].cible).toMatch(/\.jpg$/)
  })

  it('l’empreinte comparée à la base est celle du JPEG déposé', async () => {
    conversion.prevue = true
    const jpeg = new Blob([new Uint8Array([0xff, 0xd8, 0xff]), 'jpeg'])
    etat.presents.add(`hash-de-${await jpeg.text()}`)
    expect(await deposerFichier('d1', photoHeic(), new Set())).toEqual({ statut: 'doublon' })
    expect(journal).toEqual([])
  })

  it('deux copies de la même photo dans un lot : la seconde se heurte à l’original réservé, même si son JPEG diffère', async () => {
    conversion.prevue = true
    conversion.varie = true
    const lot = new Set<string>()
    const [a, b] = await Promise.all([deposerFichier('d1', photoHeic('a.HEIC'), lot), deposerFichier('d1', photoHeic('b.HEIC'), lot)])
    expect(conversion.appels).toBe(2)
    expect([a.statut, b.statut].sort()).toEqual(['doublon', 'ok'])
    expect(corpsDeposes).toHaveLength(1)
    // Les empreintes en vol sont toutes rendues à la fin.
    expect(lot.size).toBe(0)
  })

  it('une conversion ratée : le refus d’hier avec son remède, rien lu, rien envoyé', async () => {
    conversion.prevue = true
    conversion.echoue = true
    const issue = await deposerFichier('d1', photoHeic(), new Set())
    expect(issue.statut === 'erreur' && issue.message).toMatch(/^format HEIC .*« Prendre une photo »/)
    expect(etat.lectures).toBe(0)
    expect(journal).toEqual([])
  })

  it('le décodeur qui ne se charge pas : dit comme tel, sans le remède du format, rien lu, rien envoyé', async () => {
    conversion.prevue = true
    conversion.nonChargee = true
    const { CONVERSION_NON_CHARGEE } = await import('./pieceADeposer')
    const issue = await deposerFichier('d1', photoHeic(), new Set())
    expect(issue).toEqual({ statut: 'erreur', message: CONVERSION_NON_CHARGEE })
    expect(etat.lectures).toBe(0)
    expect(journal).toEqual([])
  })

  it('une photo trop grande pour être convertie sur cet appareil : sa phrase, puis le remède du client, rien lu, rien envoyé', async () => {
    conversion.prevue = true
    conversion.tropGrande = true
    const { CONVERSION_TROP_GRANDE } = await import('./pieceADeposer')
    const { REMEDE_D_UNE_PHOTO_HEIC_AU_CLIENT } = await import('./retourDuDepot')
    const issue = await deposerFichier('d1', photoHeic(), new Set())
    expect(issue).toEqual({ statut: 'erreur', message: `${CONVERSION_TROP_GRANDE}, ${REMEDE_D_UNE_PHOTO_HEIC_AU_CLIENT}` })
    expect(issue.statut === 'erreur' && issue.message).not.toMatch(/non pris en charge/)
    expect(etat.lectures).toBe(0)
    expect(journal).toEqual([])
  })

  it('un PDF ne passe jamais par la conversion, drapeau levé', async () => {
    conversion.prevue = true
    expect((await deposer('facture.pdf')).statut).toBe('ok')
    expect(conversion.appels).toBe(0)
  })
})

describe('deposerFichier — le même fichier déposé par une autre session entre la relecture et l’insertion (COURSES-BASE-Q1)', () => {
  // La base le refuse sous la préparée n° 72 (23505, au nom de la contrainte) ; une vraie instance d'Error, comme le client la rend.
  const refusDe = (contrainte: string) =>
    Object.assign(new Error(`duplicate key value violates unique constraint "${contrainte}"`), { code: '23505' })

  it('le drapeau baissé : rien ne change — le refus se dit comme hier, le fichier de ce dépôt retiré', async () => {
    etat.insertError = refusDe('pieces_empreinte_unique_au_dossier')
    expect(await deposer('facture.pdf')).toEqual({
      statut: 'erreur', message: 'duplicate key value violates unique constraint "pieces_empreinte_unique_au_dossier"',
    })
    expect(journal.map((j) => j.action)).toEqual(['upload', 'insert:pieces', 'remove'])
  })

  it('levé : un doublon, comme la relecture l’aurait dit, le fichier de ce dépôt retiré', async () => {
    empreinte.enBase = true
    etat.insertError = refusDe('pieces_empreinte_unique_au_dossier')
    expect(await deposer('facture.pdf')).toEqual({ statut: 'doublon' })
    expect(journal.map((j) => j.action)).toEqual(['upload', 'insert:pieces', 'remove'])
  })

  it('levé : un document qui heurte la contrainte des documents, de même', async () => {
    empreinte.enBase = true
    etat.extraction = { classification: 'releve_bancaire' }
    etat.insertError = refusDe('documents_divers_empreinte_unique_au_dossier')
    expect(await deposer('releve.pdf')).toEqual({ statut: 'doublon' })
    expect(journal.map((j) => j.action)).toEqual(['upload', 'insert:documents_divers', 'remove'])
  })

  it('levé, le fichier resté au stockage : une erreur, sous la phrase du doublon, qui dit le fichier resté', async () => {
    empreinte.enBase = true
    etat.insertError = refusDe('pieces_empreinte_unique_au_dossier')
    etat.removeRendVide = true
    const console_ = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(await deposer('facture.pdf')).toEqual({
        statut: 'erreur', message: `ce fichier est déjà au dossier ; ${FICHIER_RESTE_AU_DEPOT}`, fichierLaisse: 'reste',
      })
    } finally {
      console_.mockRestore()
    }
  })

  it('levé : un autre refus 23505 — une autre clé unique — reste une erreur, jamais un doublon', async () => {
    empreinte.enBase = true
    etat.insertError = refusDe('pieces_flux_unique')
    expect(await deposer('facture.pdf')).toEqual({
      statut: 'erreur', message: 'duplicate key value violates unique constraint "pieces_flux_unique"',
    })
  })
})
