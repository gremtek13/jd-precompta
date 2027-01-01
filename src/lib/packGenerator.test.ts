import JSZip from 'jszip'
import ExcelJS from 'exceljs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Categorie, Piece } from './types'

// Client Supabase simulé (même motif que contrepartieBanque.test.ts) : ce module est fait d'appels à
// la base et au stockage, il n'y a pas de calcul pur à en extraire. Le faux client rend les pièces et
// catégories programmées par le test, et permet de faire échouer le téléchargement d'un fichier
// précis — le cas qui rendait le pack silencieusement incomplet.
const etat = {
  pieces: { data: [] as Piece[], error: null as { message: string } | null },
  // Seconde requête du module sur `pieces` : les pièces validées sans date, que le filtre `gte`/`lte`
  // sur `date_piece` écarte (en SQL, NULL ne satisfait aucune comparaison) et qui n'entrent donc dans
  // aucun pack, quelle que soit la période demandée.
  sansDate: { data: [] as Piece[], error: null as { message: string } | null },
  categories: { data: [] as Categorie[], error: null as { message: string } | null },
  telechargementsEnEchec: new Set<string>(),
  // Plafond du serveur : nombre maximum de lignes rendues par requête, quoi qu'on demande. C'est
  // le « Max rows » de PostgREST, qui ne se signale pas (voir lib/lectureComplete.ts). Par défaut
  // aucun, donc une seule tranche suffit.
  plafond: null as number | null,
  // Total annoncé par la base, quand le test veut le faire mentir : une base qui annonce plus que
  // ce qu'elle rend est exactement ce qui produisait un pack amputé en silence.
  compteAnnonce: null as number | null,
  // A8d2c : les originaux des factures reprises, derrière `ORIGINAUX_DES_IMPORTS_PREVUS` (joué dans ses deux états).
  originaux: false,
  imports_factures: { data: [] as { id: string; fichier_chemin: string | null }[], error: null as { message: string } | null },
  factures_importees: { data: [] as { facture_id: string; import_id: string; fichier_chemin: string | null }[], error: null as { message: string } | null },
  // Le faux client APPLIQUE la période à cette table-ci : c'est elle qui décide de ce que le pack porte.
  factures_emises: { data: [] as { id: string; date_emission: string }[], error: null as { message: string } | null },
  // Les lectures faites, par table, et les téléchargements, par seau : un seau qu'on ne doit pas lire ne se lit pas.
  tables: [] as string[],
  telecharges: [] as string[],
  // Filet du 01/01/2027 : levé, les deux lectures de `pieces` lisent la même table (`etat.pieces`), et le faux client APPLIQUE leurs
  // filtres (dossier, statut, période, date nulle), comme la base : retirer un filtre de la requête change ce que le pack porte.
  filtresAppliques: false,
}

vi.mock('./bornesStockage', async (importOriginal) => {
  const reel = await importOriginal<typeof import('./bornesStockage')>()
  return {
    ...reel,
    get ORIGINAUX_DES_IMPORTS_PREVUS() {
      return etat.originaux
    },
  }
})

// PATIENT-PACK-Q1 (A) : le drapeau du pack sans nom de patient, joué dans ses deux états (baissé par défaut, l'état réel), et la
// lecture de la santé du dossier, simulée : le faux client ci-dessous ne la sert pas, et un appel baissé serait une faute.
const santeDuPack = {
  leve: false,
  lu: { codeNaf: '69.20Z' as string | null | undefined, imports: 'aucun' as 'aucun' | 'au-moins-un' | 'inconnu' },
  lectures: 0,
}
vi.mock('./packSansNomDePatientDrapeau', () => ({
  get PACK_SANS_NOM_DE_PATIENT_PREVU() {
    return santeDuPack.leve
  },
}))
vi.mock('./santeDuDossierLecture', () => ({
  lireLaSanteDuDossier: async () => {
    santeDuPack.lectures += 1
    return santeDuPack.lu
  },
}))

vi.mock('./supabase', async () => {
  const { filtrer, predicatEq, predicatIs } = await import('../test/filtresPostgrest')
  type Predicat = import('../test/filtresPostgrest').Predicat
  type Table = 'pieces' | 'categories' | 'imports_factures' | 'factures_importees' | 'factures_emises'
  const requete = (table: Table) => {
    etat.tables.push(table)
    // `.is(...)` n'apparaît que dans la requête des pièces sans date : le faux client s'en sert pour
    // distinguer les deux lectures de `pieces`, faute de pouvoir inspecter les filtres accumulés.
    let source: Table | 'sansDate' = table
    const bornes: { gte?: string; lte?: string } = {}
    // Une comparaison SQL avec NULL n'est jamais vraie : une borne écarte la ligne sans date, comme la base.
    const predicats: Predicat[] = []
    // Le faux client honore `range` et annonce un `count` : sans cela, la lecture par tranches
    // tournerait à vide ou boucherait — et surtout le test ne prouverait rien de ce qu'elle garde.
    let debut = 0
    let fin = Number.MAX_SAFE_INTEGER
    const chaine = {
      select: () => chaine,
      eq: (col: string, v: unknown) => { predicats.push(predicatEq(col, v)); return chaine },
      gte: (col: string, v: string) => { bornes.gte = v; predicats.push((l) => l[col] != null && String(l[col]) >= v); return chaine },
      lte: (col: string, v: string) => { bornes.lte = v; predicats.push((l) => l[col] != null && String(l[col]) <= v); return chaine },
      or: () => chaine,
      order: () => chaine,
      range: (d: number, f: number) => { debut = d; fin = f; return chaine },
      is: (col: string, v: unknown) => { source = 'sansDate'; predicats.push(predicatIs(col, v)); return chaine },
      then: (resoudre: (v: unknown) => unknown) => {
        const brut = etat[source]
        const src = source === 'factures_emises'
          ? { ...brut, data: etat.factures_emises.data.filter((f) => (!bornes.gte || f.date_emission >= bornes.gte) && (!bornes.lte || f.date_emission <= bornes.lte)) }
          : etat.filtresAppliques && (source === 'pieces' || source === 'sansDate')
            ? { ...etat.pieces, data: filtrer(etat.pieces.data, predicats) }
            : brut
        if (src.error) return Promise.resolve(resoudre({ data: null, error: src.error, count: null }))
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
      from: (table: string) => requete(table as Table),
      storage: {
        from: (seau: string) => ({
          // Un Uint8Array plutôt qu'un Blob : sous Node, JSZip ne sait pas relire un Blob qu'on lui a
          // confié. Le code de production ne fait que transmettre ce que rend `download` à JSZip,
          // sans jamais appeler de méthode dessus — le chemin exercé est donc bien le vrai.
          download: (chemin: string) => {
            etat.telecharges.push(`${seau}/${chemin}`)
            return Promise.resolve(
              etat.telechargementsEnEchec.has(chemin)
                ? { data: null, error: { message: 'Object not found' } }
                : { data: new TextEncoder().encode(`contenu de ${chemin}`) as unknown as Blob, error: null },
            )
          },
        }),
      },
    },
  }
})

const { remplirZipDossier, originauxDeLaPeriode } = await import('./packGenerator')
const { MOTIF_CHEMIN_HORS_DU_DOSSIER } = await import('./cheminDuDossier')
const { ORIGINAUX_DES_IMPORTS_PREVUS: ORIGINAUX_REEL } = await vi.importActual<typeof import('./bornesStockage')>('./bornesStockage')

const piece = (o: Partial<Piece>): Piece => ({
  id: 'p', dossier_id: 'd1', nom_fichier: 'facture.pdf', storage_path: 'd1/facture.pdf',
  statut: 'validee', type_piece: 'achat', date_piece: '2026-03-10',
  montant_ht: 100, montant_tva: 20, montant_ttc: 120, tiers: 'EDF', categorie_id: 'c1',
  ...o,
} as Piece)

const CATEGORIES = [{ id: 'c1', libelle: 'Achats fournisseurs' } as Categorie]

// Lu depuis le blob que la fonction renvoie, et non depuis le ZIP : c'est le même classeur, et JSZip
// ne sait pas relire sous Node le Blob que le code y a rangé.
async function feuilles(excelBlob: Blob): Promise<Record<string, unknown[][]>> {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await excelBlob.arrayBuffer())
  const out: Record<string, unknown[][]> = {}
  wb.eachSheet((feuille) => {
    const lignes: unknown[][] = []
    feuille.eachRow((row) => lignes.push((row.values as unknown[]).slice(1)))
    out[feuille.name] = lignes
  })
  return out
}

const cheminsDuZip = (zip: JSZip) => Object.keys(zip.files).filter((f) => !zip.files[f].dir)

beforeEach(() => {
  santeDuPack.leve = false
  etat.pieces = { data: [], error: null }
  etat.sansDate = { data: [], error: null }
  etat.categories = { data: CATEGORIES, error: null }
  etat.telechargementsEnEchec = new Set()
  etat.plafond = null
  etat.compteAnnonce = null
  etat.originaux = ORIGINAUX_REEL
  etat.imports_factures = { data: [], error: null }
  etat.factures_importees = { data: [], error: null }
  etat.factures_emises = { data: [], error: null }
  etat.tables = []
  etat.telecharges = []
  etat.filtresAppliques = false
})

describe('remplirZipDossier', () => {
  it('range les pièces validées par type et les récapitule', async () => {
    etat.pieces.data = [
      piece({ id: 'a', storage_path: 'd1/a.pdf', type_piece: 'achat', montant_ttc: 120 }),
      piece({ id: 'v', storage_path: 'd1/v.pdf', type_piece: 'vente', montant_ttc: 300 }),
    ]
    const zip = new JSZip()
    const resultat = await remplirZipDossier(zip, 'd1', '2026-01-01', '2026-12-31', null)

    expect(resultat.nbPieces).toBe(2)
    expect(resultat.totalTtc).toBe(420)
    expect(resultat.manquantes).toEqual([])
    const chemins = cheminsDuZip(zip)
    expect(chemins.some((c) => c.includes('01_Achats'))).toBe(true)
    expect(chemins.some((c) => c.includes('02_Ventes'))).toBe(true)
  })

  it('exclut les pièces à valider du ZIP et les signale à part', async () => {
    etat.pieces.data = [
      piece({ id: 'ok', storage_path: 'd1/ok.pdf' }),
      piece({ id: 'attente', storage_path: 'd1/attente.pdf', statut: 'a_valider' }),
    ]
    const zip = new JSZip()
    const resultat = await remplirZipDossier(zip, 'd1', '2026-01-01', '2026-12-31', null)

    expect(resultat.nbPieces).toBe(1)
    const f = await feuilles(resultat.excelBlob)
    expect(f['Pièces à valider']).toBeDefined()
    expect(cheminsDuZip(zip).filter((c) => c.includes('Pieces/')).length).toBe(1)
  })

  it('recense une pièce dont le fichier est introuvable, au lieu de la passer sous silence', async () => {
    // Le défaut corrigé : le code faisait `continue`, mais l'Excel listait quand même la pièce, le
    // total la comptait et la ligne `packs` l'enregistrait. Le comptable recevait un récapitulatif
    // annonçant N pièces pour X € avec moins de fichiers dans l'archive, sans aucun signal.
    etat.pieces.data = [
      piece({ id: 'ok', storage_path: 'd1/ok.pdf', tiers: 'EDF' }),
      piece({ id: 'perdue', storage_path: 'd1/perdue.pdf', tiers: 'ORANGE' }),
    ]
    etat.telechargementsEnEchec.add('d1/perdue.pdf')

    const zip = new JSZip()
    const resultat = await remplirZipDossier(zip, 'd1', '2026-01-01', '2026-12-31', null)

    expect(resultat.manquantes).toHaveLength(1)
    expect(resultat.manquantes[0]).toContain('ORANGE') // slugify conserve la casse du tiers
    // Le ZIP n'a qu'un fichier de pièce, alors que le récap en annonce deux : c'est précisément cet
    // écart qui doit être visible.
    expect(cheminsDuZip(zip).filter((c) => c.includes('Pieces/')).length).toBe(1)
    expect(resultat.nbPieces).toBe(2)

    const f = await feuilles(resultat.excelBlob)
    expect(f['Pièces manquantes']).toBeDefined()
    expect(JSON.stringify(f['Pièces manquantes'])).toContain('ORANGE')
  })

  it('ne demande jamais au stockage le fichier d’un autre dossier : la pièce est manquante (CFCS-Q1)', async () => {
    // Une pièce que le client a posée dans d1 en nommant le fichier de d2 — la base ne le refuse pas.
    etat.pieces.data = [
      piece({ id: 'ok', storage_path: 'd1/ok.pdf', tiers: 'EDF' }),
      piece({ id: 'vol', storage_path: 'd2/vol.xml', nom_fichier: 'F.xml', lisible_path: 'd1/../d2/vol-lisible.pdf', tiers: 'ORANGE' }),
    ]
    const zip = new JSZip()
    const resultat = await remplirZipDossier(zip, 'd1', '2026-01-01', '2026-12-31', null)
    expect(etat.telecharges).toEqual(['pieces/d1/ok.pdf'])
    expect(resultat.manquantes).toHaveLength(2)
    expect(resultat.manquantes.every((m) => !m.includes('d2'))).toBe(true)
    expect(cheminsDuZip(zip).filter((c) => c.includes('Pieces/')).length).toBe(1)
  })

  // Le récapitulatif disait « fichier introuvable » d'une pièce dont le chemin sort du dossier : le comptable cherchait un
  // fichier perdu là où il fallait corriger un chemin. La feuille dit la raison de chacune, comme celle des factures reprises.
  it('la feuille des manquantes dit pourquoi chaque fichier manque', async () => {
    etat.pieces.data = [
      piece({ id: 'perdue', storage_path: 'd1/perdue.pdf', tiers: 'EDF' }),
      piece({ id: 'vol', storage_path: 'd2/vol.pdf', tiers: 'ORANGE' }),
    ]
    etat.telechargementsEnEchec.add('d1/perdue.pdf')
    const resultat = await remplirZipDossier(new JSZip(), 'd1', '2026-01-01', '2026-12-31', null)
    const feuille = (await feuilles(resultat.excelBlob))['Pièces manquantes']
    const statutDe = (tiers: string) => String(feuille.find((l) => String(l[0]).includes(tiers))![1])
    expect(statutDe('EDF')).toMatch(/fichier introuvable/)
    expect(statutDe('ORANGE')).not.toMatch(/introuvable/)
    expect(statutDe('ORANGE')).toContain(MOTIF_CHEMIN_HORS_DU_DOSSIER)
  })

  // Le total se sommait en flottants : 0,10 € + 0,20 € écrivait 0,30000000000000004 dans la cellule du récapitulatif, que le
  // comptable recopie ou recalcule. Les totaux se font en centimes entiers, comme la Balance et le FEC.
  it('le total et le résumé par catégorie sont exacts au centime', async () => {
    etat.pieces.data = [
      piece({ id: 'a', storage_path: 'd1/a.pdf', tiers: 'A', montant_ttc: 0.1 }),
      piece({ id: 'b', storage_path: 'd1/b.pdf', tiers: 'B', montant_ttc: 0.2 }),
    ]
    const resultat = await remplirZipDossier(new JSZip(), 'd1', '2026-01-01', '2026-12-31', null)
    expect(resultat.totalTtc).toBe(0.3)
    const f = await feuilles(resultat.excelBlob)
    expect(f['Récap'].at(-1)![6]).toBe(0.3)
    expect(f['Résumé par catégorie'][1]).toEqual(['Achats fournisseurs', 0.3])
  })

  // CWE-1236 (lib/csvPourTableur.ts) : un tiers lu par l'OCR ou un nom de fichier déposé sont écrits par d'autres. exceljs écrit
  // une chaîne en TEXTE (une chaîne partagée, `t="s"`), jamais en formule : seule une valeur `{ formula }` en ferait une. Le
  // classeur relu le prouve, cellule par cellule, et son XML ne porte aucun élément `<f>`.
  it('une chaîne « =… », « +… », « @… » ou « -… » s’écrit en texte dans le classeur, jamais en formule', async () => {
    const hostiles = ['=HYPERLINK("https://exemple.invalid";"x")', "=cmd|' /C calc'!A0", '+1+1', '@SUM(1)', '-2+3']
    etat.pieces.data = hostiles.map((h, i) => piece({ id: `h${i}`, storage_path: `d1/h${i}.pdf`, tiers: h }))
    etat.pieces.data.push(piece({ id: 'att', storage_path: 'd1/att.pdf', statut: 'a_valider', tiers: '=1+1', nom_fichier: '=2+2.pdf' }))
    const resultat = await remplirZipDossier(new JSZip(), 'd1', '2026-01-01', '2026-12-31', null)
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(await resultat.excelBlob.arrayBuffer())
    const lues: string[] = []
    wb.eachSheet((feuille) => feuille.eachRow((row) => row.eachCell((cellule) => {
      expect(cellule.type, `${feuille.name}!${cellule.address}`).not.toBe(ExcelJS.ValueType.Formula)
      expect(cellule.formula, `${feuille.name}!${cellule.address}`).toBeUndefined()
      if (typeof cellule.value === 'string' && /^[=+@-]/.test(cellule.value)) {
        expect(cellule.type).toBe(ExcelJS.ValueType.String)
        lues.push(cellule.value)
      }
    })))
    expect(lues).toEqual(expect.arrayContaining([...hostiles, '=1+1', '=2+2.pdf']))
    const xml = await JSZip.loadAsync(await resultat.excelBlob.arrayBuffer())
    const feuillesXml = Object.keys(xml.files).filter((f) => /^xl\/worksheets\/sheet\d+\.xml$/.test(f))
    expect(feuillesXml.length).toBeGreaterThanOrEqual(2)
    for (const f of feuillesXml) expect(await xml.file(f)!.async('string'), f).not.toMatch(/<f[ >]/)
  })

  it('n’ajoute pas la feuille des manquantes quand tout est là', async () => {
    etat.pieces.data = [piece({ id: 'ok', storage_path: 'd1/ok.pdf' })]
    const resultat = await remplirZipDossier(new JSZip(), 'd1', '2026-01-01', '2026-12-31', null)
    expect((await feuilles(resultat.excelBlob))['Pièces manquantes']).toBeUndefined()
  })

  it('lève si les catégories ne peuvent pas être lues', async () => {
    // Sans elles, chaque ligne du récapitulatif retomberait sur « — » et le résumé par catégorie
    // n'aurait plus qu'une entrée : un classement silencieusement vidé, envoyé tel quel.
    etat.pieces.data = [piece({ id: 'ok', storage_path: 'd1/ok.pdf' })]
    etat.categories = { data: [], error: { message: 'permission denied' } }
    // Le refus NOMME ce qui manquait et garde la cause : « permission denied » seul n'aurait dit ni
    // ce qu'on lisait, ni pourquoi un pack ne peut pas sortir quand même.
    await expect(remplirZipDossier(new JSZip(), 'd1', '2026-01-01', '2026-12-31', null))
      .rejects.toThrow(/Pack non généré : les catégories.*la base n’a pas rendu la suite de la liste, code inconnu/s)
  })

  it('lève si les pièces ne peuvent pas être lues', async () => {
    etat.pieces = { data: [], error: { message: 'permission denied' } }
    await expect(remplirZipDossier(new JSZip(), 'd1', '2026-01-01', '2026-12-31', null))
      .rejects.toThrow(/Pack non généré : les pièces de la période.*la base n’a pas rendu la suite de la liste, code inconnu/s)
  })

  it('garde les deux fichiers quand deux pièces porteraient le même nom', async () => {
    // Le défaut corrigé, et il n'a rien de théorique : le nom ne tient qu'à la date, au tiers et au
    // montant, si bien qu'un fournisseur récurrent au tarif fixe dont la date n'a pas pu être lue
    // (`sans_date` pour toutes) produit N fois le même nom. JSZip écrase alors silencieusement la
    // précédente — un dossier réel perdait 14 factures sur 17, pendant que l'Excel les listait
    // toutes et que le total les comptait toutes.
    etat.pieces.data = [
      piece({ id: '1', storage_path: 'd1/1.pdf', date_piece: null, tiers: 'Transmedical', montant_ttc: 38.4 }),
      piece({ id: '2', storage_path: 'd1/2.pdf', date_piece: null, tiers: 'Transmedical', montant_ttc: 38.4 }),
      piece({ id: '3', storage_path: 'd1/3.pdf', date_piece: null, tiers: 'Transmedical', montant_ttc: 38.4 }),
    ]
    const zip = new JSZip()
    const resultat = await remplirZipDossier(zip, 'd1', '2026-01-01', '2026-12-31', null)

    const fichiers = cheminsDuZip(zip).filter((c) => c.includes('Pieces/'))
    expect(fichiers).toHaveLength(3)
    // Et chacun a bien son propre contenu : trois entrées distinctes, pas trois fois la dernière.
    const contenus = await Promise.all(fichiers.map((f) => zip.file(f)!.async('string')))
    expect(new Set(contenus).size).toBe(3)
    expect(resultat.nbPieces).toBe(3)
  })

  it('fait désigner à l’Excel le fichier réellement écrit dans le ZIP', async () => {
    // Sans cela le récapitulatif nommerait trois fois le même fichier : impossible pour le comptable
    // de rapprocher une ligne de son justificatif, alors même que les trois sont dans l'archive.
    etat.pieces.data = [
      piece({ id: '1', storage_path: 'd1/1.pdf', date_piece: null, tiers: 'Transmedical', montant_ttc: 38.4 }),
      piece({ id: '2', storage_path: 'd1/2.pdf', date_piece: null, tiers: 'Transmedical', montant_ttc: 38.4 }),
    ]
    const zip = new JSZip()
    const resultat = await remplirZipDossier(zip, 'd1', '2026-01-01', '2026-12-31', null)

    const recap = (await feuilles(resultat.excelBlob))['Récap']
    const colonneFichier = recap[0].indexOf('Fichier')
    // La dernière ligne est le TOTAL, sans fichier.
    const nommes = recap.slice(1, -1).map((l) => l[colonneFichier] as string)
    expect(new Set(nommes).size).toBe(2)

    const dansLeZip = cheminsDuZip(zip).filter((c) => c.includes('Pieces/')).map((c) => c.split('/').pop())
    expect(nommes.slice().sort()).toEqual(dansLeZip.slice().sort())
  })

  it('joint la version lisible d’une facture reçue en XML, sous le nom de son original, et la récapitule', async () => {
    etat.pieces.data = [
      piece({ id: 'x', storage_path: 'd1/x.xml', nom_fichier: 'F-1.xml', lisible_path: 'd1/x-lisible.pdf', tiers: 'Martin', montant_ttc: 120 }),
      piece({ id: 'p', storage_path: 'd1/p.pdf', tiers: 'EDF', montant_ttc: 60 }),
    ]
    const zip = new JSZip()
    const resultat = await remplirZipDossier(zip, 'd1', '2026-01-01', '2026-12-31', null)

    const fichiers = cheminsDuZip(zip).filter((c) => c.includes('Pieces/')).map((c) => c.split('/').pop()).sort()
    expect(fichiers).toEqual(['2026-03-10_EDF_60.00€.pdf', '2026-03-10_Martin_120.00€.xml', '2026-03-10_Martin_120.00€_lisible.pdf'])
    expect(await zip.file('Pieces/01_Achats/2026-03-10_Martin_120.00€_lisible.pdf')!.async('string')).toBe('contenu de d1/x-lisible.pdf')
    // Une pièce, pas deux : le total et le compte ne bougent pas.
    expect(resultat.nbPieces).toBe(2)
    expect(resultat.totalTtc).toBe(180)

    const recap = (await feuilles(resultat.excelBlob))['Récap']
    const colonne = recap[0].indexOf('Version lisible')
    expect(colonne).toBeGreaterThan(-1)
    expect(recap.slice(1, -1).map((l) => [l[recap[0].indexOf('Fichier')], l[colonne] ?? ''])).toEqual(
      expect.arrayContaining([
        ['2026-03-10_Martin_120.00€.xml', '2026-03-10_Martin_120.00€_lisible.pdf'],
        ['2026-03-10_EDF_60.00€.pdf', ''],
      ]),
    )
  })

  it('une version lisible introuvable se recense comme toute pièce manquante', async () => {
    etat.pieces.data = [piece({ id: 'x', storage_path: 'd1/x.xml', nom_fichier: 'F-1.xml', lisible_path: 'd1/x-lisible.pdf', tiers: 'Martin' })]
    etat.telechargementsEnEchec = new Set(['d1/x-lisible.pdf'])
    const zip = new JSZip()
    const resultat = await remplirZipDossier(zip, 'd1', '2026-01-01', '2026-12-31', null)
    expect(resultat.manquantes).toEqual(['2026-03-10_Martin_120.00€_lisible.pdf'])
    // L'original, lui, est bien là.
    expect(cheminsDuZip(zip).filter((c) => c.includes('Pieces/')).map((c) => c.split('/').pop())).toEqual(['2026-03-10_Martin_120.00€.xml'])
  })

  it('un pack sans version lisible garde le récapitulatif que le comptable connaît', async () => {
    etat.pieces.data = [piece({ id: 'p', storage_path: 'd1/p.pdf' })]
    const resultat = await remplirZipDossier(new JSZip(), 'd1', '2026-01-01', '2026-12-31', null)
    expect((await feuilles(resultat.excelBlob))['Récap'][0]).not.toContain('Version lisible')
  })

  it('totalise par catégorie dans le résumé', async () => {
    etat.pieces.data = [
      piece({ id: 'a', storage_path: 'd1/a.pdf', montant_ttc: 120 }),
      piece({ id: 'b', storage_path: 'd1/b.pdf', montant_ttc: 80 }),
    ]
    const resultat = await remplirZipDossier(new JSZip(), 'd1', '2026-01-01', '2026-12-31', null)
    const resume = (await feuilles(resultat.excelBlob))['Résumé par catégorie']
    expect(resume).toEqual([['Catégorie', 'Total TTC'], ['Achats fournisseurs', 200]])
  })
})

describe('pièces validées sans date', () => {
  it('les signale, alors qu’aucune période ne peut les contenir', async () => {
    // Le défaut : le filtre `gte`/`lte` sur `date_piece` écarte les NULL — en SQL, une comparaison
    // avec NULL n'est jamais vraie. Une pièce validée sans date est donc absente de *tous* les packs,
    // du ZIP comme du récapitulatif et du total, sans que rien ne le dise. Un dossier réel en
    // comptait 18 sur 22, pour 1 697,39 € : le comptable ne pouvait s'en apercevoir qu'en recomptant
    // les pièces du dossier à la main.
    etat.pieces.data = [piece({ id: 'ok', storage_path: 'd1/ok.pdf' })]
    etat.sansDate.data = [
      piece({ id: 'nd1', storage_path: 'd1/nd1.pdf', date_piece: null, tiers: 'Transmedical', nom_fichier: '879698.pdf' }),
      piece({ id: 'nd2', storage_path: 'd1/nd2.pdf', date_piece: null, tiers: 'Transmedical', nom_fichier: '878667.pdf' }),
    ]
    const resultat = await remplirZipDossier(new JSZip(), 'd1', '2026-01-01', '2026-12-31', null)

    expect(resultat.sansDate).toHaveLength(2)
    expect(resultat.sansDate[0]).toContain('Transmedical')
    expect(resultat.sansDate[0]).toContain('879698.pdf')
    // Elles restent hors du pack et de son total : elles n'appartiennent pas à cette période.
    expect(resultat.nbPieces).toBe(1)
    const f = await feuilles(resultat.excelBlob)
    expect(f['Pièces sans date']).toBeDefined()
    expect(JSON.stringify(f['Pièces sans date'])).toContain('879698.pdf')
  })

  it('n’ajoute pas la feuille quand toutes les pièces ont une date', async () => {
    // Une feuille vide en permanence serait ignorée comme le reste.
    etat.pieces.data = [piece({ id: 'ok', storage_path: 'd1/ok.pdf' })]
    const resultat = await remplirZipDossier(new JSZip(), 'd1', '2026-01-01', '2026-12-31', null)
    expect(resultat.sansDate).toEqual([])
    expect((await feuilles(resultat.excelBlob))['Pièces sans date']).toBeUndefined()
  })

  it('recolle les tranches quand le serveur plafonne le nombre de lignes rendues', async () => {
    // PostgREST plafonne sans le signaler : la réponse est une liste valide, simplement plus courte.
    // Ici le serveur ne rend que deux pièces à la fois — les trois doivent malgré tout être dans le
    // ZIP et dans le récapitulatif.
    etat.plafond = 2
    etat.pieces.data = [
      piece({ id: 'a', storage_path: 'd1/a.pdf', nom_fichier: 'a.pdf', tiers: 'A' }),
      piece({ id: 'b', storage_path: 'd1/b.pdf', nom_fichier: 'b.pdf', tiers: 'B' }),
      piece({ id: 'c', storage_path: 'd1/c.pdf', nom_fichier: 'c.pdf', tiers: 'C' }),
    ]
    const zip = new JSZip()
    const resultat = await remplirZipDossier(zip, 'd1', '2026-01-01', '2026-12-31', null)
    expect(resultat.nbPieces).toBe(3)
    expect(Object.keys(zip.files).filter((f) => f.endsWith('.pdf'))).toHaveLength(3)
  })

  it('REFUSE de produire un pack sur une lecture qui ne peut pas se dire complète', async () => {
    // La base annonce cinq pièces et n'en rend que deux, puis plus rien. Un pack construit là-dessus
    // serait cohérent avec lui-même — ZIP, récapitulatif et total d'accord — et faux tous les trois.
    // On ne peut même pas recenser ce qui manque, comme on le fait pour les pièces sans date : on
    // ignore ce qu'on n'a pas lu.
    etat.plafond = 2
    etat.compteAnnonce = 5
    etat.pieces.data = [
      piece({ id: 'a', storage_path: 'd1/a.pdf', nom_fichier: 'a.pdf' }),
      piece({ id: 'b', storage_path: 'd1/b.pdf', nom_fichier: 'b.pdf' }),
    ]
    await expect(remplirZipDossier(new JSZip(), 'd1', '2026-01-01', '2026-12-31', null))
      .rejects.toThrow(/Pack non généré.*2 lignes lues sur 5/s)
  })

  // RELECTURE ADVERSE DU PACK (12/12/2026). Le pack se décompresse sous Windows ou macOS, dont les systèmes de fichiers
  // confondent « EDF » et « edf » : deux noms que JSZip garde distincts s'y écrasent à l'extraction, sans rien dire.
  it('deux pièces dont les noms ne diffèrent que par la casse ne s’écrasent pas à l’extraction', async () => {
    etat.pieces.data = [
      piece({ id: 'a', storage_path: 'd1/a.pdf', tiers: 'EDF' }),
      piece({ id: 'b', storage_path: 'd1/b.pdf', tiers: 'edf' }),
    ]
    const zip = new JSZip()
    await remplirZipDossier(zip, 'd1', '2026-01-01', '2026-12-31', null)
    const noms = cheminsDuZip(zip).filter((c) => c.startsWith('Pieces/')).map((c) => c.toLowerCase())
    expect(new Set(noms).size).toBe(2)
  })

  // L'extension vient du nom que le déposant a donné au fichier : « / », « \\ » ou un caractère interdit de Windows y
  // créaient un sous-dossier ou un nom que l'extraction refuse. Elle n'est retenue qu'avec la forme d'une extension.
  it('une extension sans la forme d’une extension ne crée ni sous-dossier ni nom interdit', async () => {
    etat.pieces.data = [
      piece({ id: 'a', storage_path: 'd1/a.pdf', nom_fichier: 'x./evil', tiers: 'A' }),
      piece({ id: 'b', storage_path: 'd1/b.jpg', nom_fichier: 'y.pdf:secret*?', tiers: 'B' }),
      piece({ id: 'c', storage_path: 'd1/c.png', nom_fichier: 'Scan.PNG', tiers: 'C' }),
    ]
    const zip = new JSZip()
    const resultat = await remplirZipDossier(zip, 'd1', '2026-01-01', '2026-12-31', null)
    const fichiers = cheminsDuZip(zip).filter((c) => c.startsWith('Pieces/'))
    expect(fichiers).toEqual([
      'Pieces/01_Achats/2026-03-10_A_120.00€.pdf',
      'Pieces/01_Achats/2026-03-10_B_120.00€.jpg',
      'Pieces/01_Achats/2026-03-10_C_120.00€.png',
    ])
    expect(fichiers.every((f) => !/[\\:*?"<>|]/.test(f))).toBe(true)
    expect((await feuilles(resultat.excelBlob))['Récap'].slice(1, 4).map((l) => l[7])).toEqual([
      '2026-03-10_A_120.00€.pdf', '2026-03-10_B_120.00€.jpg', '2026-03-10_C_120.00€.png',
    ])
  })

  // Un tiers lu par l'OCR peut faire des centaines de caractères : le nom dépassait les 255 octets d'un nom de fichier, et
  // l'extraction le refusait. Un tiers qui ne laisse aucun caractère (« ??? ») donnait « 2026-03-10__120.00€ ».
  it('un tiers très long est tronqué, un tiers sans caractère lisible se dit « Inconnu »', async () => {
    etat.pieces.data = [
      piece({ id: 'a', storage_path: 'd1/a.pdf', tiers: 'Société '.repeat(80) }),
      piece({ id: 'b', storage_path: 'd1/b.pdf', tiers: '???' }),
    ]
    const zip = new JSZip()
    await remplirZipDossier(zip, 'd1', '2026-01-01', '2026-12-31', null)
    const fichiers = cheminsDuZip(zip).filter((c) => c.startsWith('Pieces/')).map((c) => c.split('/').pop()!)
    expect(fichiers.every((f) => new TextEncoder().encode(f).length <= 120)).toBe(true)
    expect(fichiers).toContain('2026-03-10_Inconnu_120.00€.pdf')
  })

  it('lève si cette lecture échoue, plutôt que d’annoncer « aucune »', async () => {
    // Même piège que partout ailleurs : un tableau vide veut dire « rien à signaler », donc une
    // lecture refusée aurait rétabli exactement le silence qu'on vient de supprimer.
    etat.pieces.data = [piece({ id: 'ok', storage_path: 'd1/ok.pdf' })]
    etat.sansDate = { data: [], error: { message: 'permission denied' } }
    await expect(remplirZipDossier(new JSZip(), 'd1', '2026-01-01', '2026-12-31', null))
      .rejects.toThrow(/Pack non généré : les pièces sans date.*la base n’a pas rendu la suite de la liste, code inconnu/s)
  })
})

// A8d2c : le pack porte les originaux des factures reprises de la période, sous `Factures_reprises/<lot>/<fichier>` ;
// la sauvegarde n'en porte que les lignes. Derrière `ORIGINAUX_DES_IMPORTS_PREVUS`, joué dans ses deux états.
describe('les originaux des factures reprises (A8d2c)', () => {
  const LOT = '5b0f3c1e-8a2d-4c6b-9e7f-1a2b3c4d5e6f'
  const AUTRE_LOT = '6c1f4d2e-9b3e-4d7c-8f80-2b3c4d5e6f70'
  const lot = (id: string, c: string, ext = 'pdf') => ({ id, fichier_chemin: `d1/imports/${id}/${c.repeat(64)}.${ext}` })
  const jeu = () => {
    etat.pieces.data = [piece({ id: 'a', storage_path: 'd1/a.pdf' })]
    etat.imports_factures.data = [lot(LOT, 'a'), lot(AUTRE_LOT, 'b', 'csv')]
    etat.factures_importees.data = [
      { facture_id: 'f1', import_id: LOT, fichier_chemin: null },
      { facture_id: 'f2', import_id: AUTRE_LOT, fichier_chemin: null },
      { facture_id: 'f3', import_id: LOT, fichier_chemin: `d1/imports/${LOT}/${'c'.repeat(64)}.xml` },
    ]
    etat.factures_emises.data = [
      { id: 'f1', date_emission: '2026-02-01' }, { id: 'f2', date_emission: '2024-06-30' }, { id: 'f3', date_emission: '2026-03-01' },
    ]
  }

  it('drapeau baissé : le pack d’hier — aucune lecture des imports, rien du seau des ventes', async () => {
    etat.originaux = false
    jeu()
    const zip = new JSZip()
    const resultat = await remplirZipDossier(zip, 'd1', '2026-01-01', '2026-12-31', null)
    expect(cheminsDuZip(zip).sort()).toEqual(['Pieces/01_Achats/2026-03-10_EDF_120.00€.pdf', 'Recap.xlsx'])
    expect(etat.tables.filter((t) => t !== 'pieces' && t !== 'categories')).toEqual([])
    expect(etat.telecharges.filter((c) => !c.startsWith('pieces/'))).toEqual([])
    expect(Object.keys(await feuilles(resultat.excelBlob))).not.toContain('Factures reprises')
  })

  it('drapeau levé : les originaux de la période, du seau des ventes, sous Factures_reprises/<lot>/', async () => {
    etat.originaux = true
    jeu()
    const zip = new JSZip()
    const resultat = await remplirZipDossier(zip, 'd1', '2026-01-01', '2026-12-31', null)
    expect(cheminsDuZip(zip).filter((c) => c.startsWith('Factures_reprises/')).sort()).toEqual([
      `Factures_reprises/${LOT}/${'a'.repeat(64)}.pdf`, `Factures_reprises/${LOT}/${'c'.repeat(64)}.xml`,
    ])
    expect(etat.telecharges.filter((c) => !c.startsWith('pieces/')).sort()).toEqual([
      `ventes/d1/imports/${LOT}/${'a'.repeat(64)}.pdf`, `ventes/d1/imports/${LOT}/${'c'.repeat(64)}.xml`,
    ])
    expect(resultat.manquantes).toEqual([])
    expect((await feuilles(resultat.excelBlob))['Factures reprises']).toEqual([
      ['Fichier', 'Statut'],
      [`Factures_reprises/${LOT}/${'a'.repeat(64)}.pdf`, "Dans l'archive"],
      [`Factures_reprises/${LOT}/${'c'.repeat(64)}.xml`, "Dans l'archive"],
    ])
  })

  it('un original introuvable se dit dans le récapitulatif et à l’appelant', async () => {
    etat.originaux = true
    jeu()
    etat.telechargementsEnEchec = new Set([`d1/imports/${LOT}/${'a'.repeat(64)}.pdf`])
    const resultat = await remplirZipDossier(new JSZip(), 'd1', '2026-01-01', '2026-12-31', null)
    expect(resultat.manquantes).toEqual([`Factures_reprises/${LOT}/${'a'.repeat(64)}.pdf`])
    expect((await feuilles(resultat.excelBlob))['Factures reprises'][1]).toEqual([
      `Factures_reprises/${LOT}/${'a'.repeat(64)}.pdf`, "Absent de l'archive — fichier introuvable au moment de la génération",
    ])
  })

  it('un original hors du dossier n’est ni demandé, ni nommé par son chemin (CFCS-Q1)', async () => {
    etat.originaux = true
    jeu()
    etat.imports_factures.data = [{ id: LOT, fichier_chemin: `d2/imports/${LOT}/${'a'.repeat(64)}.pdf` }, lot(AUTRE_LOT, 'b', 'csv')]
    etat.factures_importees.data = [{ facture_id: 'f1', import_id: LOT, fichier_chemin: null }]
    const resultat = await remplirZipDossier(new JSZip(), 'd1', '2026-01-01', '2026-12-31', null)
    expect(etat.telecharges.filter((c) => c.startsWith('ventes/'))).toEqual([])
    expect(resultat.manquantes).toHaveLength(1)
    const reprises = JSON.stringify((await feuilles(resultat.excelBlob))['Factures reprises'])
    expect(reprises).not.toContain('d2')
    expect(reprises).toContain('hors du dossier')
  })

  it('une lecture des imports qui ne se dit pas complète refuse le pack', async () => {
    etat.originaux = true
    jeu()
    etat.factures_importees.error = { message: 'lecture refusée' }
    await expect(remplirZipDossier(new JSZip(), 'd1', '2026-01-01', '2026-12-31', null)).rejects.toThrow(/factures reprises/)
  })

  it('la période décide : un lot sans facture de la période n’est pas porté ; toute l’histoire les porte tous', () => {
    const lots = [lot(LOT, 'a'), lot(AUTRE_LOT, 'b', 'csv'), { id: 'sans-fichier', fichier_chemin: null }]
    const reprises = [
      { facture_id: 'f1', import_id: LOT, fichier_chemin: null },
      { facture_id: 'f2', import_id: AUTRE_LOT, fichier_chemin: null },
      { facture_id: 'f4', import_id: 'sans-fichier', fichier_chemin: null },
      { facture_id: 'f3', import_id: LOT, fichier_chemin: `d1/imports/${LOT}/${'a'.repeat(64)}.pdf` },
    ]
    expect(originauxDeLaPeriode(lots, reprises, new Set(['f1']))).toEqual([`d1/imports/${LOT}/${'a'.repeat(64)}.pdf`])
    expect(originauxDeLaPeriode(lots, reprises, new Set(['f2', 'f4']))).toEqual([`d1/imports/${AUTRE_LOT}/${'b'.repeat(64)}.csv`])
    expect(originauxDeLaPeriode(lots, reprises, new Set(['f1', 'f2', 'f3', 'f4']))).toEqual([
      `d1/imports/${LOT}/${'a'.repeat(64)}.pdf`, `d1/imports/${AUTRE_LOT}/${'b'.repeat(64)}.csv`,
    ])
    expect(originauxDeLaPeriode(lots, reprises, new Set())).toEqual([])
  })

  // Levé le 11/11/2026 (`originaux_des_imports` en production) : les cas jouent l'état réel par défaut ; l'état d'avant, sans
  // aucune lecture des imports, reste joué ci-dessus (`etat.originaux = false`).
  it('l’état réel du drapeau est celui que ces cas jouent par défaut : levé, la migration en production', () => {
    expect(ORIGINAUX_REEL).toBe(true)
  })
})

// PATIENT-FEC-Q1 (24/12/2026), ÉTABLI ET HORS DE LA RÉPONSE (A) : le pack ne lit pas le FEC. Il nomme le fichier de chaque pièce et
// remplit la colonne « Tiers » de son récapitulatif du tiers lu, pour tout type — une pièce « autre » ou une note d'honoraires
// rangée en achat d'un dossier de santé, comme une pièce de vente. La règle préparée (lib/tiersDesPiecesEnSante.ts) ne le touche
// pas : ce cas dit ce qui ressort aujourd'hui, et changera s'il fait l'objet d'une décision du cabinet.
describe('PATIENT-FEC-Q1 : le tiers lu d’une pièce ressort dans le pack, quel que soit son type', () => {
  it('dans le nom du fichier et dans la colonne « Tiers » du récapitulatif, « autre », « achat » et « vente »', async () => {
    etat.pieces.data = (['autre', 'achat', 'vente'] as const).map((type) =>
      piece({ id: type, storage_path: `d1/${type}.pdf`, type_piece: type, tiers: `Mme PATIENTE${type.toUpperCase()}` }))
    const zip = new JSZip()
    const resultat = await remplirZipDossier(zip, 'd1', '2026-01-01', '2026-12-31', null)
    const recap = (await feuilles(resultat.excelBlob)).Récapitulatif ?? Object.values(await feuilles(resultat.excelBlob))[0]
    for (const type of ['AUTRE', 'ACHAT', 'VENTE']) {
      expect(cheminsDuZip(zip).some((c) => c.includes(`PATIENTE${type}`))).toBe(true)
      expect(recap.some((l) => l.includes(`Mme PATIENTE${type}`))).toBe(true)
    }
  })
})

// PATIENT-PACK-Q1 (24/12/2026), L'ÉTAT D'AUJOURD'HUI, ÉTABLI COLONNE PAR COLONNE : ce que le FEC et la piste d'audit taisent d'une
// pièce de vente, le pack le dit encore. Le FEC écrit une pièce de vente « Recette du JJ/MM/AAAA » (`libelleDUnePiece`), sans compte
// auxiliaire (`tiersAuFec`) ; la piste d'audit tait son tiers et ne nomme aucun fichier (JJ1Q1-Q1 et Q2 : la date de dépôt et
// l'empreinte). Le pack, lui, porte le tiers lu dans le NOM du fichier de l'archive et dans la colonne « Tiers » du récapitulatif
// (cas précédent), et le nom DONNÉ AU DÉPÔT (`nom_fichier`, tel que le praticien l'a nommé) dans « Pièces à valider », « Pièces sans
// date » et la liste rendue à l'écran. Les fichiers eux-mêmes y sont par nature : ce sont les justificatifs.
describe('PATIENT-PACK-Q1 : le pack dit le tiers et le nom déposé d’une pièce de vente, que le FEC et la piste taisent', () => {
  it('le FEC tait le tiers d’une pièce de vente ; le pack le porte, et le nom déposé, dans trois feuilles et la liste de l’écran', async () => {
    const { libelleDUnePiece, tiersAuFec } = await import('./libellesDesVentes')
    const vente = piece({ id: 'v', storage_path: 'd1/v.pdf', type_piece: 'vente', tiers: 'Mme PATIENTE DUPONT', nom_fichier: 'Note_Mme_PATIENTE_DUPONT.pdf' })
    expect(libelleDUnePiece(vente)).toBe('Recette du 10/03/2026')
    expect(tiersAuFec(vente)).toEqual({ tiers: null })

    etat.pieces.data = [vente, { ...vente, id: 'va', storage_path: 'd1/va.pdf', statut: 'a_valider' } as Piece]
    etat.sansDate.data = [{ ...vente, id: 'vs', storage_path: 'd1/vs.pdf', date_piece: null } as Piece]
    const zip = new JSZip()
    const resultat = await remplirZipDossier(zip, 'd1', '2026-01-01', '2026-12-31', null)
    const f = await feuilles(resultat.excelBlob)
    // Le nom du fichier dans l'archive, et le récapitulatif : le tiers lu.
    expect(cheminsDuZip(zip).some((c) => c.includes('Pieces/') && c.includes('PATIENTE'))).toBe(true)
    expect(JSON.stringify(f.Récap)).toContain('Mme PATIENTE DUPONT')
    // Le nom donné au dépôt, tel quel, dans les deux feuilles des pièces hors du pack, et dans la liste que l'écran affiche.
    expect(JSON.stringify(f['Pièces à valider'])).toContain('Note_Mme_PATIENTE_DUPONT.pdf')
    expect(JSON.stringify(f['Pièces sans date'])).toContain('Note_Mme_PATIENTE_DUPONT.pdf')
    expect(resultat.sansDate).toEqual(['Mme PATIENTE DUPONT — Note_Mme_PATIENTE_DUPONT.pdf'])
  })
})

// PATIENT-PACK-Q1 (A), PRÉPARÉE LE 24/12/2026 DERRIÈRE `PACK_SANS_NOM_DE_PATIENT_PREVU`, LEVÉ LE 25/12/2026 : le pack tait le tiers d'une pièce
// de vente, de tout dossier, et celui d'une pièce « autre » d'un dossier de santé — ceux que le FEC tait (lib/tiersDuPack.ts) —, dans
// le nom du fichier de l'archive et dans les feuilles, et leur nom déposé hors de l'archive. Baissé : le cas ci-dessus, tel quel, et
// aucune lecture de plus. Levé, sur un dossier hors santé sans vente : à l'octet.
describe('PATIENT-PACK-Q1 (A) : le pack sans nom de patient, derrière son drapeau', () => {
  const vente = piece({ id: 'v', storage_path: 'd1/v.pdf', type_piece: 'vente', tiers: 'Mme PATIENTE DUPONT', nom_fichier: 'Note_Mme_PATIENTE_DUPONT.pdf' })
  const autre = piece({ id: 'o', storage_path: 'd1/o.pdf', type_piece: 'autre', tiers: 'M. PATIENT MARTIN', nom_fichier: 'Decompte_MARTIN.pdf', montant_ttc: 35 })
  const achat = piece({ id: 'a', storage_path: 'd1/a.pdf', type_piece: 'achat', tiers: 'EDF', nom_fichier: 'Facture EDF.pdf' })

  /** Le pack entier, tel qu'il se lit : les chemins de l'archive, les feuilles, ce que l'écran reçoit. */
  async function pack(leve: boolean, lu: typeof santeDuPack.lu) {
    santeDuPack.leve = leve
    santeDuPack.lu = lu
    santeDuPack.lectures = 0
    const zip = new JSZip()
    const resultat = await remplirZipDossier(zip, 'd1', '2026-01-01', '2026-12-31', null)
    return { chemins: cheminsDuZip(zip), f: await feuilles(resultat.excelBlob), sansDate: resultat.sansDate, manquantes: resultat.manquantes, lectures: santeDuPack.lectures }
  }
  const HORS_SANTE = { codeNaf: '69.20Z', imports: 'aucun' } as const
  const SANTE = { codeNaf: '86.90E', imports: 'aucun' } as const

  it('l’état réel du drapeau est levé : la réponse (A) du cabinet, le 25/12/2026', async () => {
    const { PACK_SANS_NOM_DE_PATIENT_PREVU } = await vi.importActual<typeof import('./packSansNomDePatientDrapeau')>('./packSansNomDePatientDrapeau')
    expect(PACK_SANS_NOM_DE_PATIENT_PREVU).toBe(true)
  })

  it('baissé : aucune lecture de la santé du dossier, et le tiers et le nom déposé comme hier', async () => {
    etat.pieces.data = [vente, autre, { ...vente, id: 'va', storage_path: 'd1/va.pdf', statut: 'a_valider' } as Piece]
    etat.sansDate.data = [{ ...autre, id: 'os', storage_path: 'd1/os.pdf', date_piece: null } as Piece]
    const baisse = await pack(false, SANTE)
    expect(baisse.lectures).toBe(0)
    expect(baisse.chemins.some((c) => c.includes('PATIENTE'))).toBe(true)
    expect(JSON.stringify(baisse.f['Pièces à valider'])).toContain('Note_Mme_PATIENTE_DUPONT.pdf')
    expect(baisse.sansDate).toEqual(['M. PATIENT MARTIN — Decompte_MARTIN.pdf'])
  })

  it('levé, un dossier hors santé sans vente : le pack à l’octet, la santé lue une fois', async () => {
    etat.pieces.data = [achat, autre, { ...achat, id: 'aa', storage_path: 'd1/aa.pdf', statut: 'a_valider' } as Piece]
    etat.sansDate.data = [{ ...autre, id: 'os', storage_path: 'd1/os.pdf', date_piece: null } as Piece]
    const hier = await pack(false, HORS_SANTE)
    const leve = await pack(true, HORS_SANTE)
    expect(leve.lectures).toBe(1)
    expect({ ...leve, lectures: 0 }).toEqual({ ...hier, lectures: 0 })
  })

  it('levé, une pièce de vente de tout dossier : « Recette » dans le nom de l’archive et les feuilles, un nom bâti hors de l’archive, unique', async () => {
    etat.pieces.data = [vente, achat, { ...vente, id: 'va', storage_path: 'd1/va.pdf', statut: 'a_valider' } as Piece]
    etat.sansDate.data = [{ ...vente, id: 'vs', storage_path: 'd1/vs.pdf', date_piece: null } as Piece]
    const leve = await pack(true, HORS_SANTE)
    const tout = JSON.stringify([leve.chemins, leve.f, leve.sansDate])
    expect(tout).not.toContain('PATIENTE')
    expect(tout).not.toContain('Note_Mme')
    expect(leve.chemins).toContain('Pieces/02_Ventes/2026-03-10_Recette_120.00€.pdf')
    expect(leve.chemins).toContain('Pieces/01_Achats/2026-03-10_EDF_120.00€.pdf')
    expect(leve.f.Récap[1]).toEqual(['2026-03-10', 'Recette', 'vente', 'Achats fournisseurs', 100, 20, 120, '2026-03-10_Recette_120.00€.pdf'])
    expect(leve.f.Récap[2][1]).toBe('EDF')
    // Hors de l'archive : la date, le mot et le montant, unique dans tout le pack (la pièce validée du même jour garde le sien).
    expect(leve.f['Pièces à valider'][1]).toEqual(['2026-03-10', 'Recette', '2026-03-10_Recette_120.00€_2.pdf', 'À valider — non inclus dans ce pack'])
    expect(leve.f['Pièces sans date'][1].slice(0, 3)).toEqual(['Recette', 'sans_date_Recette_120.00€.pdf', 120])
    expect(leve.sansDate).toEqual(['Recette — sans_date_Recette_120.00€.pdf'])
  })

  it('levé, une pièce « autre » d’un dossier de santé : « Pièce », l’achat gardant son fournisseur ; hors santé, son tiers reste', async () => {
    etat.pieces.data = [autre, achat, { ...autre, id: 'oa', storage_path: 'd1/oa.pdf', statut: 'a_valider' } as Piece]
    etat.sansDate.data = [{ ...autre, id: 'os', storage_path: 'd1/os.pdf', date_piece: null } as Piece]
    const sante = await pack(true, SANTE)
    expect(JSON.stringify([sante.chemins, sante.f, sante.sansDate])).not.toMatch(/MARTIN/)
    expect(sante.chemins).toContain('Pieces/04_Autres/2026-03-10_Piece_35.00€.pdf')
    expect(sante.chemins).toContain('Pieces/01_Achats/2026-03-10_EDF_120.00€.pdf')
    expect(sante.f.Récap[1][1]).toBe('Pièce')
    expect(sante.f['Pièces à valider'][1].slice(1, 3)).toEqual(['Pièce', '2026-03-10_Piece_35.00€_2.pdf'])
    expect(sante.sansDate).toEqual(['Pièce — sans_date_Piece_35.00€.pdf'])
    const horsSante = await pack(true, HORS_SANTE)
    expect(horsSante.sansDate).toEqual(['M. PATIENT MARTIN — Decompte_MARTIN.pdf'])
    expect(horsSante.chemins.some((c) => c.includes('MARTIN'))).toBe(true)
  })

  it('levé, une santé qui ne se lit pas (code pas lu, imports inconnus) : le côté fermé, le tiers tu', async () => {
    etat.pieces.data = [autre]
    const illisible = await pack(true, { codeNaf: undefined, imports: 'inconnu' })
    expect(illisible.chemins.some((c) => c.includes('MARTIN'))).toBe(false)
    const parLesImports = await pack(true, { codeNaf: '69.20Z', imports: 'au-moins-un' })
    expect(parLesImports.chemins.some((c) => c.includes('MARTIN'))).toBe(false)
  })
})

// Filet du 01/01/2027 (filet-pack#1 à #3) : la base seule applique la période, le dossier et le statut des deux lectures des pièces
// du pack ; le faux client les applique ici sur UNE table des pièces, pour que le retrait d'un filtre se voie.
describe('Filet du 01/01/2027 — les filtres des lectures des pièces du pack, appliqués', () => {
  beforeEach(() => {
    etat.filtresAppliques = true
  })

  it('la période : une pièce d’avant, une d’après, aux deux bornes comprises (filet-pack#1)', async () => {
    etat.pieces.data = [
      piece({ id: 'a', date_piece: '2026-02-10', montant_ttc: 120, storage_path: 'd1/a.pdf' }),
      piece({ id: 'b', date_piece: '2026-05-10', montant_ttc: 80, storage_path: 'd1/b.pdf' }),
      piece({ id: 'c', date_piece: '2025-12-31', montant_ttc: 50, storage_path: 'd1/c.pdf' }),
      piece({ id: 'e', date_piece: '2026-03-31', montant_ttc: 10, storage_path: 'd1/e.pdf' }),
      piece({ id: 'f', date_piece: '2026-01-01', montant_ttc: 5, storage_path: 'd1/f.pdf' }),
    ]
    const zip = new JSZip()
    const r = await remplirZipDossier(zip, 'd1', '2026-01-01', '2026-03-31', null)
    // 120 + 10 + 5 : février et les deux bornes du trimestre ; ni le 31/12/2025 ni mai.
    expect(r.nbPieces).toBe(3)
    expect(r.totalTtc).toBe(135)
    expect(etat.telecharges.sort()).toEqual(['pieces/d1/a.pdf', 'pieces/d1/e.pdf', 'pieces/d1/f.pdf'])
    expect(cheminsDuZip(zip).filter((c) => c.startsWith('Pieces/'))).toHaveLength(3)
    const f = await feuilles(r.excelBlob)
    expect(f['Récap'].slice(1).map((l) => l[0]).filter((c) => /^\d{4}-\d{2}-\d{2}$/.test(String(c))).sort()).toEqual(['2026-01-01', '2026-02-10', '2026-03-31'])
  })

  it('le dossier : ni la pièce datée ni la pièce sans date d’un autre dossier que le chef lit aussi (filet-pack#2)', async () => {
    etat.pieces.data = [
      piece({ id: 'a', dossier_id: 'd1', storage_path: 'd1/a.pdf', montant_ttc: 120 }),
      piece({ id: 'z', dossier_id: 'd2', storage_path: 'd2/z.pdf', montant_ttc: 300, tiers: 'AUTRE' }),
      piece({ id: 'y', dossier_id: 'd2', date_piece: null, storage_path: 'd2/y.pdf', tiers: 'AUTRE' }),
    ]
    const r = await remplirZipDossier(new JSZip(), 'd1', '2026-01-01', '2026-12-31', null)
    expect(r.nbPieces).toBe(1)
    expect(r.totalTtc).toBe(120)
    expect(r.manquantes).toEqual([])
    expect(r.sansDate).toEqual([])
    const f = await feuilles(r.excelBlob)
    expect(f['Pièces manquantes']).toBeUndefined()
    expect(f['Pièces sans date']).toBeUndefined()
    expect(JSON.stringify(f)).not.toContain('AUTRE')
  })

  it('le statut des pièces sans date : une pièce à valider sans date n’est pas dite « validée mais sans date » (filet-pack#3)', async () => {
    etat.pieces.data = [
      piece({ id: 'ok', storage_path: 'd1/ok.pdf' }),
      piece({ id: 'nd', date_piece: null, storage_path: 'd1/nd.pdf', nom_fichier: 'nd.pdf' }),
      piece({ id: 'av', date_piece: null, statut: 'a_valider', storage_path: 'd1/av.pdf', nom_fichier: 'av.pdf' }),
    ]
    const r = await remplirZipDossier(new JSZip(), 'd1', '2026-01-01', '2026-12-31', null)
    expect(r.nbPieces).toBe(1)
    expect(r.sansDate).toHaveLength(1)
    expect(r.sansDate[0]).toContain('nd.pdf')
    expect(r.sansDate[0]).not.toContain('av.pdf')
    const f = await feuilles(r.excelBlob)
    expect(f['Pièces sans date']).toHaveLength(2)
    expect(JSON.stringify(f['Pièces sans date'])).not.toContain('av.pdf')
  })
})
