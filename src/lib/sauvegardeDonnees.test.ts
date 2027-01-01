import { createHash } from 'node:crypto'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { clePrimaire } from './sauvegarde'

// Le client Supabase est simulé, mais pas en rendant des réponses toutes faites : le faux client
// ci-dessous est un petit moteur qui filtre, trie et découpe pour de bon. C'est la seule façon de
// prouver ce qui compte ici — qu'une lecture en tranches recolle sans doublon ni trou, qu'un tri sur
// la mauvaise colonne se voie, et qu'un filtre écartant les lignes partagées se voie aussi. Un faux
// client rendant des tableaux figés testerait la forme des appels, pas leur résultat.

type Ligne = Record<string, unknown>

const base = {
  tables: {} as Record<string, Ligne[]>,
  // Permet de faire mentir la base sur son propre compte, ce qu'une écriture concurrente produit.
  compteAnnonce: {} as Record<string, number>,
  // Et permet de la faire TAIRE sur son propre compte, ce qu'aucun test n'exerçait : `compteAnnonce`
  // ne sait dire qu'un nombre, et le faux retombait sur `lignes.length`. Or « la base n'annonce
  // rien » est un cas distinct de « la base annonce autre chose », et c'est celui qui laissait
  // passer une sauvegarde amputée.
  sansCompte: new Set<string>(),
  erreur: null as Error | null,
  // Faire échouer UNE table et pas toutes : une erreur globale n'atteint jamais la lecture des
  // tables, la première requête sur `dossiers` s'arrêtant avant.
  erreurParTable: {} as Record<string, Error>,
  // Une LECTURE d'une table qui échoue après `apres` lectures réussies (une connexion coupée en cours de route) ; ni les
  // écritures ni les lectures d'avant ne la voient.
  erreurDeLecture: {} as Record<string, { apres: number; erreur: unknown }>,
  // Les valeurs par défaut que la BASE donne aux colonnes qu'une insertion ne nomme pas (une sauvegarde d'avant une
  // migration qui ajoute des colonnes ne les porte pas) : sans elles, le faux client ne pourrait pas dire ce qu'une
  // telle ligne devient une fois écrite. Une colonne qu'un lot NOMME et qu'une de ses lignes omet ne les reçoit pas,
  // sauf `defaultToNull: false` (voir `ecrivain`).
  defauts: {} as Record<string, Ligne>,
  // Les colonnes que la BASE calcule, comme Postgres le fait d'une colonne générée : un lot qui en nomme une — dans une
  // seule de ses lignes, et quelle que soit la valeur, NULL compris — est refusé en entier (428C9), puisque PostgREST
  // insère l'union des clés du lot ; une ligne écrite sans elle la reçoit calculée.
  generees: {} as Record<string, Record<string, (ligne: Ligne) => unknown>>,
  // Une suppression que la RLS refuse : zéro ligne rendue, sans erreur (RESTAU-Q2).
  suppressionMuette: false,
  // Une écriture refusée sur une table que la restauration lit aussi (`dossiers`) : la lecture passe, l'insertion non.
  erreurALInsertion: {} as Record<string, Error>,
  // Une insertion refusée au lot de rang `apres` (compté de 0) de sa table, les lots d'avant écrits : un arrêt au milieu d'une
  // étape (relecture adverse du 26/12/2026, restauration#3).
  erreurAuLot: {} as Record<string, { apres: number; erreur: unknown; vus?: number }>,
  // Les tables dont un connecté ne lit pas `*` (42501) : `cabinets` depuis `plafonds_hors_du_client` (OPT1-Q3, 245, 20/11/2026),
  // qui ne lui rend que ses colonnes hors des plafonds — la base de production, posée par `beforeEach`.
  etoileRefusee: new Set<string>(),
  // Une écriture d'une autre session qui passe AVANT la lecture de rang `rang` (compté de 0) de sa table : entre deux tranches,
  // quand `rang` vaut 1 (lectures-socle#1, 01/01/2027). Chaque tranche relit la table telle qu'elle est alors, comme PostgREST.
  ecritureAvantLaLecture: {} as Record<string, { rang: number; ecrire: (lignes: Ligne[]) => void; vus?: number }>,
}
// Ce que chaque lecture a demandé (`select`), table par table.
const selections: { table: string; colonnes: string }[] = []
const journal: { table: string; filtres: string[]; tri: string[] }[] = []
// Les lignes telles que la restauration les ENVOIE, avant que la base y mette ses valeurs par défaut.
const envoyees: Record<string, Ligne[]> = {}
// Les écritures, à part : le contrôle qui compte sur un refus est « RIEN n'a été écrit », et un
// journal de lectures ne peut pas le dire.
const ecritures: { table: string; action: 'insert' | 'update'; nb: number }[] = []

function appliquerFiltre(lignes: Ligne[], filtre: string): Ligne[] {
  const [type, reste] = [filtre.slice(0, filtre.indexOf(':')), filtre.slice(filtre.indexOf(':') + 1)]
  if (type === 'eq') {
    const [colonne, valeur] = reste.split('=')
    return lignes.filter((l) => String(l[colonne]) === valeur)
  }
  if (type === 'is') {
    const [colonne] = reste.split('=')
    return lignes.filter((l) => l[colonne] == null)
  }
  if (type === 'in') {
    const [colonne, valeurs] = reste.split('=')
    const admis = new Set(valeurs.split('|'))
    return lignes.filter((l) => admis.has(String(l[colonne])))
  }
  // `or` : la syntaxe PostgREST « colonne.op.valeur,colonne.op.valeur ».
  const conditions = reste.split(',')
  return lignes.filter((l) =>
    conditions.some((c) => {
      const [colonne, op, valeur] = c.split('.')
      if (op === 'is' && valeur === 'null') return l[colonne] == null
      return String(l[colonne]) === valeur
    }),
  )
}

function constructeur(table: string) {
  const filtres: string[] = []
  const tri: string[] = []
  const executer = (debut: number, fin: number) => {
    const erreur = base.erreurParTable[table] ?? base.erreur
    if (erreur) return Promise.resolve({ data: null, error: erreur, count: null })
    const coupure = base.erreurDeLecture[table]
    if (coupure && coupure.apres-- <= 0) return Promise.resolve({ data: null, error: coupure.erreur, count: null })
    const entre = base.ecritureAvantLaLecture[table]
    if (entre) {
      const rang = entre.vus ?? 0
      entre.vus = rang + 1
      if (rang === entre.rang) entre.ecrire((base.tables[table] ??= []))
    }
    journal.push({ table, filtres: [...filtres], tri: [...tri] })
    let lignes = base.tables[table] ?? []
    for (const f of filtres) lignes = appliquerFiltre(lignes, f)
    // Tri UNIQUEMENT sur les colonnes demandées : si le code sous test trie sur une colonne qui
    // n'existe pas, l'ordre reste celui du tableau et les tranches se chevauchent, exactement comme
    // le ferait Postgres. C'est ce qui rend le défaut visible au lieu de le masquer.
    if (tri.length > 0) {
      lignes = [...lignes].sort((a, b) =>
        tri.map((c) => String(a[c] ?? '')).join('\u0000').localeCompare(tri.map((c) => String(b[c] ?? '')).join('\u0000')),
      )
    }
    const total = base.sansCompte.has(table) ? null : base.compteAnnonce[table] ?? lignes.length
    return Promise.resolve({ data: lignes.slice(debut, fin + 1), error: null, count: total })
  }
  const chaine = {
    eq: (colonne: string, valeur: unknown) => { filtres.push(`eq:${colonne}=${String(valeur)}`); return chaine },
    or: (expression: string) => { filtres.push(`or:${expression}`); return chaine },
    in: (colonne: string, valeurs: string[]) => { filtres.push(`in:${colonne}=${valeurs.join('|')}`); return chaine },
    is: (colonne: string) => { filtres.push(`is:${colonne}=null`); return chaine },
    order: (colonne: string) => { tri.push(colonne); return chaine },
    range: executer,
    maybeSingle: async () => {
      const { data, error } = await executer(0, 0)
      return { data: data?.[0] ?? null, error }
    },
  }
  return chaine
}

// L'écriture du faux client modifie vraiment ses tables : c'est ce qui permet de faire tourner un
// aller-retour complet — exporter, vider, restaurer, puis vérifier par une relecture. Un faux client
// qui se contente de noter les appels ne peut pas prouver qu'une restauration rend le dossier
// d'origine ; il ne prouve que la forme des requêtes.
//
// Et elle écrit comme le SERVICE, pas mieux. postgrest-js (2.112.4, `insert`) passe à PostgREST l'UNION des clés des
// lignes d'un lot (`columns=`) ; PostgREST met NULL dans une colonne de cette union qu'une ligne omet — ou porte à
// `undefined`, que JSON ne transmet pas —, sauf `defaultToNull: false` (`Prefer: missing=default`), qui lui donne la
// valeur par défaut ; une colonne qu'aucune ligne ne nomme reçoit la sienne dans les deux cas (INSERT). Une valeur par
// défaut que le test ne déclare pas est celle de la base — `gen_random_uuid()` pour chaque `id` du plan —, que le faux
// client n'invente pas : la colonne reste absente. Une clé primaire NULL fait refuser le lot ENTIER, comme la base
// (23502) : un lot est une transaction. Jusqu'au 11/10/2026, toute colonne omise recevait la valeur par défaut : plus
// indulgent que le service, le faux client laissait passer un lot que la base refuse.
function ecrivain(table: string) {
  return {
    insert: (lignes: Ligne[], options: { defaultToNull?: boolean } = {}) => {
      const erreur = base.erreurALInsertion[table] ?? base.erreurParTable[table] ?? base.erreur
      if (erreur) return Promise.resolve({ error: erreur })
      const auLot = base.erreurAuLot[table]
      if (auLot) {
        const rang = auLot.vus ?? 0
        auLot.vus = rang + 1
        if (rang >= auLot.apres) return Promise.resolve({ error: auLot.erreur })
      }
      const generees = base.generees[table] ?? {}
      const nommee = Object.keys(generees).find((colonne) => lignes.some((l) => colonne in l))
      if (nommee) {
        return Promise.resolve({ error: { code: '428C9', message: `cannot insert a non-DEFAULT value into column "${nommee}"` } })
      }
      const union = [...new Set(lignes.flatMap((l) => Object.keys(l)))]
      const defauts = base.defauts[table] ?? {}
      const ecrites = lignes.map((l) => {
        const ecrite: Ligne = Object.fromEntries(Object.entries(defauts).filter(([colonne]) => !union.includes(colonne)))
        for (const colonne of union) {
          if (l[colonne] !== undefined) ecrite[colonne] = l[colonne]
          else if (options.defaultToNull !== false) ecrite[colonne] = null
          else if (colonne in defauts) ecrite[colonne] = defauts[colonne]
        }
        for (const [colonne, calcul] of Object.entries(generees)) ecrite[colonne] = calcul(ecrite)
        return ecrite
      })
      for (const ecrite of ecrites) {
        const nulle = clePrimaire(table).find((colonne) => ecrite[colonne] === null)
        if (nulle) {
          return Promise.resolve({
            error: { code: '23502', message: `null value in column "${nulle}" of relation "${table}" violates not-null constraint` },
          })
        }
      }
      ecritures.push({ table, action: 'insert', nb: lignes.length })
      envoyees[table] = [...(envoyees[table] ?? []), ...lignes.map((l) => ({ ...l }))]
      base.tables[table] = [...(base.tables[table] ?? []), ...ecrites]
      return Promise.resolve({ error: null })
    },
    // La suppression d'un dossier, que la base fait cascader : toute ligne qui le cite part avec lui.
    delete: () => ({
      eq: (colonne: string, valeur: unknown) => ({
        select: () => ({
          maybeSingle: async () => {
            const erreur = base.erreurParTable[table] ?? base.erreur
            if (erreur) return { data: null, error: erreur }
            const visee = (base.tables[table] ?? []).find((l) => String(l[colonne]) === String(valeur))
            if (!visee || base.suppressionMuette) return { data: null, error: null }
            base.tables[table] = (base.tables[table] ?? []).filter((l) => l !== visee)
            if (table === 'dossiers') {
              for (const nom of Object.keys(base.tables)) {
                base.tables[nom] = base.tables[nom].filter((l) => String(l.dossier_id) !== String(valeur))
              }
            }
            return { data: { id: visee.id }, error: null }
          },
        }),
      }),
    }),
    update: (patch: Ligne) => ({
      eq: (colonne: string, valeur: unknown) => {
        const erreur = base.erreurParTable[table] ?? base.erreur
        if (erreur) return Promise.resolve({ error: erreur })
        ecritures.push({ table, action: 'update', nb: 1 })
        for (const ligne of base.tables[table] ?? []) {
          if (String(ligne[colonne]) === String(valeur)) Object.assign(ligne, patch)
        }
        return Promise.resolve({ error: null })
      },
    }),
  }
}

// Le seau `ventes` (étape A5c2b) : le vrai SDK du stockage devant un seau factice (src/test/stockageFactice.ts), pour que la
// lecture et le dépôt des logos aient les verdicts du SDK installé.
// HR-Q1 : `honoraires_restaures_avant_la_designation` est en production depuis le 29/11/2026 (267) et son drapeau levé ; l'état
// d'avant (le refus de commencer) reste éprouvé par cet accesseur, que le test du refus baisse le temps de son appel.
const drapeauHr = vi.hoisted(() => ({ prevus: true }))
vi.mock('./honorairesALaRestauration', async (importOriginal) => {
  const reel = await importOriginal<typeof import('./honorairesALaRestauration')>()
  return { ...reel, get HONORAIRES_RESTAURES_AVANT_LA_DESIGNATION_PREVUS() { return drapeauHr.prevus } }
})
// La case « Dossier » (B6a, rangée dans l'export sous 296) : `CASE_DOSSIER_PREVUE` levé, une sauvegarde d'avant elle restaure
// ses accès avec la case vraie (B6-Q8 : rien ne change pour eux) ; l'état d'avant (la sauvegarde telle quelle) reste éprouvé par
// cet accesseur, que les tests des accès jouent dans ses deux états.
const drapeauCaseDossier = vi.hoisted(() => ({ prevue: true }))
vi.mock('./caseDossier', async (importOriginal) => {
  const reel = await importOriginal<typeof import('./caseDossier')>()
  return { ...reel, get CASE_DOSSIER_PREVUE() { return drapeauCaseDossier.prevue } }
})

vi.mock('./supabase', async () => ({
  supabase: {
    from: (table: string) => ({
      select: (colonnes = '*') => {
        selections.push({ table, colonnes })
        if (!base.etoileRefusee.has(table) || !colonnes.includes('*')) return constructeur(table)
        const refus = { code: '42501', message: `permission denied for table ${table}` } as unknown as Error
        const refusee = { eq: () => refusee, or: () => refusee, in: () => refusee, is: () => refusee, order: () => refusee,
          range: async () => ({ data: null, error: refus, count: null }), maybeSingle: async () => ({ data: null, error: refus }) }
        return refusee
      },
      ...ecrivain(table),
    }),
    storage: (await import('../test/stockageFactice')).mondeDuSeau.stockage,
  },
}))

const {
  dossierEnBase, exporterDossier, horsPerimetre, lotsDEcriture, refusDuDossierDuManifeste, restaurerSauvegarde, retirerDossierPartiel, verifierRestauration, ETAPE_DES_LOGOS, LOGO_HORS_PERIMETRE, ORIGINAUX_HORS_PERIMETRE,
  TAILLE_LOT_ECRITURE, TAILLE_PAGE, VERSION_SAUVEGARDE,
} = await import('./sauvegardeDonnees')
const { LOGO_DES_FACTURES_EXPORTE, cheminDuLogo } = await import('./logoDesFactures')
const { ORIGINAUX_DES_IMPORTS_PREVUS } = await import('./bornesStockage')
const { HORS_PERIMETRE_DES_SECRETS, RestaurationInterrompue, creationIncertaineDe, dossierPartielDe } = await import('./restaurationInterrompue')
const { CODES_DES_CLIENTS_PREVUS } = await import('./codesDesClients')
const { AFFECTATIONS_HORS_PERIMETRE, affectationsNonPortees } = await import('./affectationsHorsDeLaSauvegarde')
const { enBase64, explicationDuManque } = await import('./sauvegardeLogos')
const { mondeDuSeau: seau } = await import('../test/stockageFactice')
const { empreinteDe, logoDe } = await import('../test/logoFictif')

const DOSSIER = 'd1'
const CABINET = 'cab1'

beforeEach(() => {
  base.tables = { dossiers: [{ id: DOSSIER, nom: 'Cabinet Martin', cabinet_id: CABINET }] }
  base.compteAnnonce = {}
  base.sansCompte = new Set()
  base.erreur = null
  base.erreurParTable = {}
  base.erreurDeLecture = {}
  base.defauts = {}
  base.generees = {}
  base.suppressionMuette = false
  base.erreurALInsertion = {}
  base.erreurAuLot = {}
  base.etoileRefusee = new Set(['cabinets'])
  base.ecritureAvantLaLecture = {}
  selections.length = 0
  journal.length = 0
  ecritures.length = 0
  for (const table of Object.keys(envoyees)) delete envoyees[table]
  seau.reinitialiser()
})

describe('export d’un dossier', () => {
  it('rend un manifeste qui dit ce qu’il a lu et ce qu’il n’a pas lu', async () => {
    base.tables.pieces = [{ id: 'p1', dossier_id: DOSSIER, uploaded_by: 'u1' }]
    const { manifeste, contenu } = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')

    expect(manifeste.dossierNom).toBe('Cabinet Martin')
    expect(manifeste.cabinetId).toBe(CABINET)
    expect(manifeste.lignesParTable.pieces).toBe(1)
    expect(contenu.pieces).toHaveLength(1)
    // Ce qu'une sauvegarde de données ne remplace pas doit être écrit, pas sous-entendu : les
    // fichiers, les comptes, la ligne du cabinet et le catalogue des rôles comptables (ligne 43, PC1).
    // Le logo des factures (A5c1) s'y ajoute le jour où sa migration est en base : le manifeste suit le drapeau.
    expect(manifeste.horsPerimetre).toEqual(horsPerimetre(LOGO_DES_FACTURES_EXPORTE, ORIGINAUX_DES_IMPORTS_PREVUS))
    // Les secrets que la sauvegarde tait : les connexions et les compteurs (quatre), et, la migration du facturé à l'assurance
    // maladie en base (BOR3, en production depuis le 20/11/2026), son registre et sa clé (un cinquième) ; le compteur des codes
    // des fiches clients, sa migration en base (EXP58-Q2, `CODES_DES_CLIENTS_PREVUS`), un sixième.
    expect(HORS_PERIMETRE_DES_SECRETS).toHaveLength(5 + (CODES_DES_CLIENTS_PREVUS ? 1 : 0))
    expect(manifeste.horsPerimetre).toHaveLength(4 + HORS_PERIMETRE_DES_SECRETS.length + (LOGO_DES_FACTURES_EXPORTE ? 1 : 0) + (ORIGINAUX_DES_IMPORTS_PREVUS ? 1 : 0))
    expect(manifeste.horsPerimetre[3]).toMatch(/catalogue des rôles comptables/)
    // RESTAU-Q3 : les connexions et les compteurs de numérotation, que leurs tables sans policy rendent vides.
    expect(manifeste.horsPerimetre.slice(4, 4 + HORS_PERIMETRE_DES_SECRETS.length)).toEqual([...HORS_PERIMETRE_DES_SECRETS])
    expect(manifeste.comptes.facultatifs).toEqual(['u1'])
    expect(manifeste.referencesExternes).toEqual([
      { table: 'dossiers', colonne: 'cabinet_id', parent: 'cabinets', valeurs: [CABINET] },
    ])
  })

  it('faite par un membre de l’équipe, elle porte la marque et dit qu’elle ne porte pas les affectations ; par le chef, rien', async () => {
    // La policy `dossier_assignations_all` n'ouvre la table qu'au chef : un membre lit zéro ligne, compte exact de zéro. La
    // marque vient du rôle passé, jamais d'un compte de lignes : le chef d'un dossier sans membre affecté lit zéro aussi.
    const parLeChef = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    expect(parLeChef.manifeste.lignesParTable.dossier_assignations).toBe(0)
    expect(parLeChef.manifeste).not.toHaveProperty('affectationsDesMembres')
    expect(parLeChef.manifeste.horsPerimetre).not.toContain(AFFECTATIONS_HORS_PERIMETRE)
    expect(affectationsNonPortees(parLeChef.manifeste)).toBe(false)
    const parUnMembre = await exporterDossier(DOSSIER, 'membre_de_l_equipe')
    expect(parUnMembre.manifeste.affectationsDesMembres).toBe('non_portees')
    expect(affectationsNonPortees(parUnMembre.manifeste)).toBe(true)
    expect(parUnMembre.manifeste.horsPerimetre).toEqual([
      ...horsPerimetre(LOGO_DES_FACTURES_EXPORTE, ORIGINAUX_DES_IMPORTS_PREVUS), AFFECTATIONS_HORS_PERIMETRE,
    ])
    // Le format ne change pas : la marque est un champ facultatif.
    expect(parUnMembre.manifeste.version).toBe(parLeChef.manifeste.version)
  })

  it('dit ce qu’elle ne porte pas du seau des ventes dès que la migration du logo est en base, et seulement alors', () => {
    // Le seau `ventes` (A5c1) n'est ni une pièce ni un pack : l'export de pack ne le porte pas. Depuis le format 2 (A5c2b),
    // la sauvegarde porte le logo que les versions désignent ; le manifeste dit ce qu'elle ne porte pas du seau.
    expect(horsPerimetre(false, false)).toHaveLength(4 + HORS_PERIMETRE_DES_SECRETS.length)
    expect(horsPerimetre(false, false).some((ligne) => /logo/i.test(ligne))).toBe(false)
    expect(horsPerimetre(true, false)).toEqual([...horsPerimetre(false, false), LOGO_HORS_PERIMETRE])
    expect(LOGO_HORS_PERIMETRE).toMatch(/seau `ventes`/)
    expect(LOGO_HORS_PERIMETRE).toMatch(/aucune version ne désigne n’y est pas/)
    expect(LOGO_HORS_PERIMETRE).toMatch(/`logos\.manquants`, avec sa raison/)
    // Deux appels ne partagent pas le tableau : un manifeste qu'on retoucherait ne retoucherait pas l'autre.
    expect(horsPerimetre(true, true)).not.toBe(horsPerimetre(true, true))
  })

  // RELECTURE ADVERSE DU 26/12/2026 (sauvegarde#1). Rouge avant : le manifeste disait les fichiers « couverts par l’export de pack »,
  // qui ne porte que les pièces validées et datées de sa période — ni les pièces à valider, ni les documents, ni les versions
  // lisibles. Ce qui les met à l'abri est la copie des fichiers du tableau de bord (INAL6, lib/copieDesFichiers.ts).
  it('dit où sont les fichiers : au stockage, mis à l’abri par la copie des fichiers, jamais « couverts par l’export de pack »', () => {
    const fichiers = horsPerimetre(false, false)[0]
    expect(fichiers).not.toMatch(/couverts par l’export de pack/)
    expect(fichiers).toMatch(/restent dans le stockage/)
    expect(fichiers).toMatch(/copie des fichiers/)
    expect(fichiers).toMatch(/pièces validées et datées/)
    for (const ligne of horsPerimetre(true, true)) expect(ligne).not.toMatch(/(couverts|portés) par l’export de pack/)
    expect(ORIGINAUX_HORS_PERIMETRE).toMatch(/copie des fichiers/)
  })

  it('dit que les originaux des factures reprises sont au pack, pas ici, dès que leur migration est en base (A8d2c)', () => {
    // « Une sauvegarde n'est pas un pack » : elle porte les lignes des imports, le chemin et l'empreinte de chaque fichier ;
    // le pack porte les fichiers. Baissé, `ORIGINAUX_DES_IMPORTS_PREVUS` laisse le manifeste d'hier.
    expect(horsPerimetre(true, false).some((ligne) => /factures reprises/.test(ligne))).toBe(false)
    expect(horsPerimetre(true, true)).toEqual([...horsPerimetre(true, false), ORIGINAUX_HORS_PERIMETRE])
    expect(horsPerimetre(false, true)).toEqual([...horsPerimetre(false, false), ORIGINAUX_HORS_PERIMETRE])
    expect(ORIGINAUX_HORS_PERIMETRE).toMatch(/`imports_factures`, `factures_importees`/)
    expect(ORIGINAUX_HORS_PERIMETRE).toMatch(/l’export de pack \(dossier `Factures_reprises\/`\)/)
  })

  it('recolle une table plus grande qu’une tranche, sans doublon ni trou', async () => {
    // Le cas que la production atteint déjà : 954 mouvements bancaires sur le dossier réel, pour une
    // tranche de 500. Les identifiants sont numérotés à largeur fixe pour que le tri lexicographique
    // du faux client corresponde à un ordre total, comme en base.
    const total = TAILLE_PAGE * 2 + 37
    base.tables.lignes_bancaires = Array.from({ length: total }, (_, i) => ({
      id: `l${String(i).padStart(6, '0')}`,
      dossier_id: DOSSIER,
    }))

    const { contenu } = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    expect(contenu.lignes_bancaires).toHaveLength(total)
    expect(new Set(contenu.lignes_bancaires.map((l) => l.id)).size).toBe(total)
  })

  describe('une écriture passée entre deux tranches de la lecture (lectures-socle#1, 01/01/2027)', () => {
    // Le compte annoncé et la longueur recollée pouvaient rester égaux : une insertion avant la position lue rendait une ligne
    // deux fois (un doublon de clé primaire, refusé à la restauration) ; une suppression en faisait sauter une (perdue en
    // silence). La sauvegarde est refusée : le compte a changé d'une tranche à l'autre, ou une clé déjà reçue revient.
    const total = TAILLE_PAGE + 37
    const id = (i: number) => `l${String(i).padStart(6, '0')}`
    beforeEach(() => {
      base.tables.lignes_bancaires = Array.from({ length: total }, (_, i) => ({ id: id(i), dossier_id: DOSSIER }))
    })

    it('une insertion avant la position lue : refusée', async () => {
      base.ecritureAvantLaLecture.lignes_bancaires = { rang: 1, ecrire: (l) => { l.push({ id: `${id(0)}a`, dossier_id: DOSSIER }) } }
      await expect(exporterDossier(DOSSIER, 'chef_ou_super_administrateur')).rejects.toThrow(
        `Sauvegarde refusée : la table « lignes_bancaires » annonçait ${total} lignes, puis ${total + 1} pendant sa lecture. Une écriture a eu lieu pendant la lecture — relancer la sauvegarde.`)
    })

    it('une suppression avant la position lue : refusée — la ligne qui glissait aurait été perdue', async () => {
      base.ecritureAvantLaLecture.lignes_bancaires = { rang: 1, ecrire: (l) => { l.splice(0, 1) } }
      await expect(exporterDossier(DOSSIER, 'chef_ou_super_administrateur')).rejects.toThrow(
        `la table « lignes_bancaires » annonçait ${total} lignes, puis ${total - 1} pendant sa lecture`)
    })

    it('un compte inchangé, mais une ligne déjà reçue qui revient : refusée', async () => {
      base.ecritureAvantLaLecture.lignes_bancaires = {
        rang: 1,
        ecrire: (l) => { l.push({ id: `${id(0)}a`, dossier_id: DOSSIER }); l.splice(l.findIndex((x) => x.id === id(total - 1)), 1) },
      }
      await expect(exporterDossier(DOSSIER, 'chef_ou_super_administrateur')).rejects.toThrow(
        'Sauvegarde refusée : une ligne de la table « lignes_bancaires » est revenue dans deux tranches de sa lecture. Une écriture a eu lieu pendant la lecture — relancer la sauvegarde.')
    })

    it('la même écriture passée avant la première tranche ne change rien : une sauvegarde juste', async () => {
      base.ecritureAvantLaLecture.lignes_bancaires = { rang: 0, ecrire: (l) => { l.push({ id: `${id(0)}a`, dossier_id: DOSSIER }) } }
      const { contenu } = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
      expect(new Set(contenu.lignes_bancaires.map((l) => l.id)).size).toBe(total + 1)
    })
  })

  it('trie sur la clé primaire réelle, pas sur « id »', async () => {
    // Trois tables du plan n'ont pas de colonne `id` du tout. Trier dessus rendrait un ordre
    // arbitraire, donc des tranches qui se chevauchent — et en base, une erreur PostgREST.
    base.tables.superpdp_credentials = [{ dossier_id: DOSSIER, client_id: 'x' }]
    await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    expect(journal.find((a) => a.table === 'superpdp_credentials')?.tri).toEqual(['dossier_id'])
    expect(journal.find((a) => a.table === 'facture_numerotation')?.tri).toEqual(['dossier_id', 'annee', 'type'])
    expect(journal.find((a) => a.table === 'pieces')?.tri).toEqual(['id'])
  })

  it('emporte les catégories partagées que le dossier utilise', async () => {
    // Le défaut corrigé, vérifié de bout en bout : les catégories du cabinet portent un `dossier_id`
    // nul. Lues avec un `eq`, elles sortent toutes de l'export, et la restauration bute sur les
    // pièces qui les pointent.
    base.tables.categories = [
      { id: 'c-partagee', dossier_id: null, nom: 'Honoraires' },
      // Le schéma autorise aussi une catégorie propre au dossier, même si le cabinet réel n'en a
      // aucune aujourd'hui. Ne lire QUE les partagées la perdrait — l'envers exact du défaut.
      { id: 'c-du-dossier', dossier_id: DOSSIER, nom: 'Propre à ce dossier' },
      { id: 'c-autre-dossier', dossier_id: 'd2', nom: 'Propre à un autre' },
    ]
    base.tables.pieces = [{ id: 'p1', dossier_id: DOSSIER, categorie_id: 'c-partagee' }]

    const { contenu, manifeste } = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    expect(contenu.categories.map((c) => c.id).sort()).toEqual(['c-du-dossier', 'c-partagee'])
    // Et la preuve que ça suffit : aucun lien perdu, donc la restauration ne butera pas.
    expect(manifeste.liensPerdus).toEqual([])
  })

  it('signale la catégorie manquante plutôt que de la taire', async () => {
    // Si malgré tout une pièce pointait une catégorie absente, le manifeste doit le porter — c'est le
    // seul moment où quelqu'un le lira avant qu'il ne soit trop tard.
    base.tables.pieces = [{ id: 'p1', dossier_id: DOSSIER, categorie_id: 'c-disparue' }]
    base.tables.categories = []
    const { manifeste } = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    expect(manifeste.liensPerdus).toEqual([
      { table: 'pieces', colonne: 'categorie_id', parent: 'categories', valeur: 'c-disparue', effacable: false },
    ])
  })

  it('lit les lignes de facture par leurs factures, qu’il vient de lire', async () => {
    // `facture_lignes` n'a pas de `dossier_id`. Lue « en direct », elle rendrait zéro ligne sans
    // erreur : toutes les lignes de facture perdues, en silence.
    base.tables.factures_emises = [{ id: 'f1', dossier_id: DOSSIER }]
    base.tables.facture_lignes = [
      { id: 'fl1', facture_id: 'f1' },
      { id: 'fl2', facture_id: 'f-autre-dossier' },
    ]
    const { contenu } = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    expect(contenu.facture_lignes.map((l) => l.id)).toEqual(['fl1'])
  })

  it('découpe la liste des parents, et recolle les tranches', async () => {
    // PostgREST passe les valeurs d'un `in` dans l'URL : une liste de plusieurs centaines produit une
    // requête que le serveur refuse. Le découpage ne doit décider de rien — ni du nombre de lignes
    // rendues, ni du succès.
    const nbFactures = 470
    base.tables.factures_emises = Array.from({ length: nbFactures }, (_, i) => ({
      id: `f${String(i).padStart(6, '0')}`,
      dossier_id: DOSSIER,
    }))
    base.tables.facture_lignes = base.tables.factures_emises.map((f, i) => ({
      id: `fl${String(i).padStart(6, '0')}`,
      facture_id: f.id,
    }))

    const { contenu } = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    expect(contenu.facture_lignes).toHaveLength(nbFactures)
    expect(new Set(contenu.facture_lignes.map((l) => l.id)).size).toBe(nbFactures)
    // Trois tranches de 200 au plus, donc au moins trois requêtes : la preuve que le découpage a bien
    // eu lieu, et pas qu'une liste entière est passée d'un coup.
    expect(journal.filter((a) => a.table === 'facture_lignes').length).toBeGreaterThanOrEqual(3)
  })

  it('n’interroge pas la base pour une table dont le parent est vide', async () => {
    // Un `in` sur une liste vide est une requête inutile, et surtout un `in ()` que PostgREST peut
    // refuser. Le dossier sans facture est le cas courant, pas l'exception.
    base.tables.factures_emises = []
    await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    expect(journal.some((a) => a.table === 'facture_lignes')).toBe(false)
  })

  it('refuse une sauvegarde que la base ne confirme pas', async () => {
    // Une écriture pendant la lecture rend un instantané déchiré, cohérent nulle part. Le compte
    // annoncé et le nombre de lignes recollées doivent coïncider, sinon on recommence. Une sauvegarde
    // qu'on ne peut pas dire complète est pire qu'une absence de sauvegarde : elle rassure.
    base.tables.pieces = [{ id: 'p1', dossier_id: DOSSIER }]
    base.compteAnnonce.pieces = 2
    await expect(exporterDossier(DOSSIER, 'chef_ou_super_administrateur')).rejects.toThrow(/annonce 2 lignes et 1 ont été lues/)
  })

  it('refuse une sauvegarde dont la base n’a annoncé AUCUN total', async () => {
    // LE DÉFAUT D'ORIGINE (22/09/2026) : le contrôle voisin ne se déclenchait QUE sur un compte
    // annoncé (`annonce != null && annonce !== lignes.length`). Sans total, la boucle s'arrête sur
    // une tranche plus courte que demandée — un indice de fin FAIBLE, qu'un plafond serveur plus bas
    // que `TAILLE_PAGE` produit aussi — et la sauvegarde repartait amputée sans un mot.
    //
    // `lireTout` tranchait déjà ce cas dans l'autre sens depuis toujours (`complete: false`) : le
    // dépôt était donc plus strict sur un BANDEAU d'écran que sur le fichier dont on restaure.
    base.tables.pieces = [{ id: 'p1', dossier_id: DOSSIER }]
    base.sansCompte.add('pieces')
    await expect(exporterDossier(DOSSIER, 'chef_ou_super_administrateur')).rejects.toThrow(/n'a annoncé aucun total/)
  })

  it('n’exige pas de compte là où la base en donne un, même à zéro', async () => {
    // GARDE SYMÉTRIQUE, et elle est indispensable : sans elle, « refuse ce qu'elle ne peut pas dire
    // complet » serait satisfait par un socle qui refuse TOUTE sauvegarde. Une table vide annonce
    // bien `0`, ce qui n'est pas « rien annoncé ».
    base.tables.pieces = []
    await expect(exporterDossier(DOSSIER, 'chef_ou_super_administrateur')).resolves.toBeDefined()
  })

  it('refuse un dossier introuvable au lieu de rendre un fichier vide', async () => {
    // Une lecture refusée par RLS rend `null` sans erreur, exactement comme un dossier inexistant.
    // Sans ce test, l'export produirait une sauvegarde vide en se disant réussi — et on ne s'en
    // apercevrait qu'en essayant de la restaurer.
    await expect(exporterDossier('d-inconnu', 'chef_ou_super_administrateur')).rejects.toThrow(/introuvable ou inaccessible/)
  })

  it('remonte l’erreur de la base plutôt que de l’avaler', async () => {
    // L'erreur porte sur UNE table, pas sur toutes : une erreur globale arrêterait l'export sur la
    // première requête et ne prouverait rien de ce qui se passe au milieu d'une lecture. Or c'est
    // exactement là que le danger est : une table refusée par RLS, avalée, rendrait une sauvegarde
    // amputée de cette table-là et se dirait réussie.
    base.tables.pieces = [{ id: 'p1', dossier_id: DOSSIER }]
    base.erreurParTable.pieces = new Error('permission denied for table pieces')
    await expect(exporterDossier(DOSSIER, 'chef_ou_super_administrateur')).rejects.toThrow(/permission denied/)
  })

  it('annonce sa progression table par table, puis les logos des factures', async () => {
    const vues: string[] = []
    const totaux = new Set<number>()
    let derniere: [number, number] = [0, 0]
    await exporterDossier(DOSSIER, 'chef_ou_super_administrateur', (fait, total, table) => { if (table) vues.push(table); totaux.add(total); derniere = [fait, total] })
    expect(vues[0]).toBe('dossiers')
    expect(vues).toContain('pieces')
    // Le parent avant l'enfant, sans quoi la lecture par parent se ferait sur une liste vide.
    expect(vues.indexOf('factures_emises')).toBeLessThan(vues.indexOf('facture_lignes'))
    // Les logos après toutes les tables : ce sont les versions lues qui disent quels fichiers emporter.
    expect(vues.at(-1)).toBe(ETAPE_DES_LOGOS)
    expect(totaux.size).toBe(1)
    expect(derniere[0]).toBe(derniere[1])
  })
})

describe('restauration', () => {
  // La base « d'arrivée » : le cabinet existe, le dossier non. C'est la situation réelle d'une
  // reprise — on recrée le cabinet, puis on remet ses dossiers.
  function baseVide() {
    base.tables = { cabinets: [{ id: CABINET, nom: 'JD Consult' }], dossiers: [] }
  }

  it('refait le dossier à l’identique, et le prouve en le relisant', async () => {
    // L'aller-retour complet, et le seul verdict qui compte : exporter, vider, restaurer, relire.
    // La vérification passe par le chemin d'export plutôt que par un compteur tenu pendant
    // l'écriture — un compteur ne mesure que ce que le code croit avoir fait.
    base.tables.categories = [{ id: 'c1', dossier_id: null, nom: 'Honoraires' }]
    base.tables.pieces = [
      { id: 'p1', dossier_id: DOSSIER, categorie_id: 'c1', montant_ttc: 120 },
      { id: 'p2', dossier_id: DOSSIER, categorie_id: null, montant_ttc: 45 },
    ]
    base.tables.lignes_bancaires = [{ id: 'l1', dossier_id: DOSSIER, piece_id: 'p1', montant: -120 }]
    // Le compte d'une ligne du brouillon, comme la base le tient (NOT NULL, et depuis `compte_au_plan_general`, 302, trois chiffres
    // d'une classe 1 à 8) : sans lui, la restauration se refuserait d'avance (`refusDesComptesALaRestauration`).
    base.tables.ecritures_brouillon = [{ id: 'e1', dossier_id: DOSSIER, piece_id: 'p1', ligne_bancaire_id: 'l1', compte: '606100' }]
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')

    const categoriesAvant = base.tables.categories
    baseVide()
    // La catégorie partagée survit à la perte du dossier : elle appartient au cabinet.
    base.tables.categories = categoriesAvant

    const resultat = await restaurerSauvegarde(sauvegarde)
    expect(resultat.lignesParTable.pieces).toBe(2)
    expect(resultat.partageesConservees).toBe(1)
    // Et surtout : la catégorie déjà là n'est pas réécrite. Une catégorie renommée depuis la
    // sauvegarde sert tous les dossiers du cabinet — restaurer un client n'est pas une raison de la
    // ramener en arrière pour les autres.
    expect(resultat.lignesParTable.categories).toBe(0)
    expect(base.tables.categories).toHaveLength(1)
    expect(await verifierRestauration(sauvegarde)).toEqual([])
  })

  it('repose le lien d’un avoir vers sa facture en second passage', async () => {
    // La double passe. La facture d'origine et l'avoir partent tous deux avec le lien à NULL, puis
    // le lien revient — de sorte que le résultat ne dépende d'aucune taille de lot.
    base.tables.factures_emises = [
      { id: 'f2', dossier_id: DOSSIER, numero: 2, facture_origine_id: 'f1' },
      { id: 'f1', dossier_id: DOSSIER, numero: 1, facture_origine_id: null },
    ]
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    baseVide()

    const resultat = await restaurerSauvegarde(sauvegarde)
    expect(resultat.liensReposes).toBe(1)
    // L'insertion a bien eu lieu sans le lien, et la mise à jour l'a reposé après coup.
    expect(ecritures.filter((e) => e.table === 'factures_emises' && e.action === 'update')).toHaveLength(1)
    expect(base.tables.factures_emises.find((f) => f.id === 'f2')?.facture_origine_id).toBe('f1')
    expect(await verifierRestauration(sauvegarde)).toEqual([])
  })

  it('voit qu’une seconde passe oubliée n’a rien changé au compte de lignes', async () => {
    // Le piège que le compte de lignes ne peut PAS voir : toutes les factures sont là, et l'avoir ne
    // désigne plus rien. Seule la comparaison du lien lui-même le dit.
    base.tables.factures_emises = [
      { id: 'f2', dossier_id: DOSSIER, numero: 2, facture_origine_id: 'f1' },
      { id: 'f1', dossier_id: DOSSIER, numero: 1, facture_origine_id: null },
    ]
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    baseVide()
    // Une restauration où seule la première passe a eu lieu.
    base.tables.factures_emises = [
      { id: 'f2', dossier_id: DOSSIER, numero: 2, facture_origine_id: null },
      { id: 'f1', dossier_id: DOSSIER, numero: 1, facture_origine_id: null },
    ]
    base.tables.dossiers = [{ id: DOSSIER, nom: 'Cabinet Martin', cabinet_id: CABINET }]

    expect(await verifierRestauration(sauvegarde)).toEqual([
      { table: 'factures_emises', motif: 'lien_non_repose', identite: 'f2' },
    ])
  })

  it('voit une valeur que la base a changée à la réinsertion, la ligne étant là (relecture adverse du 27/11/2026)', async () => {
    // Le piège que la présence d'une ligne ne peut pas voir : un déclencheur qui pose l'auteur ou l'instant de l'appelant
    // — le super-administrateur qui restaure, « maintenant » — rend une ligne présente et fausse. Avant la comparaison des
    // valeurs, le verdict disait « aucun écart ».
    base.tables.categories = [{ id: 'c1', dossier_id: null, nom: 'Honoraires' }]
    base.tables.pieces = [
      { id: 'p1', dossier_id: DOSSIER, categorie_id: 'c1', montant_ttc: 120, valide_par: 'compte-du-cabinet' },
      { id: 'p2', dossier_id: DOSSIER, categorie_id: null, montant_ttc: 45, valide_par: null },
    ]
    base.tables.piece_textes_ocr = [{ piece_id: 'p1', dossier_id: DOSSIER, texte: 'Facture', texte_md5: 'ancien-calcul' }]
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    const categoriesAvant = base.tables.categories
    baseVide()
    base.tables.categories = categoriesAvant
    await restaurerSauvegarde(sauvegarde)

    // La base d'arrivée a « réécrit » : l'auteur devenu le super-administrateur, un montant changé, une colonne née après la
    // sauvegarde (sa valeur par défaut), l'empreinte recalculée, et la catégorie partagée renommée depuis.
    const p1 = base.tables.pieces.find((p) => p.id === 'p1')!
    p1.valide_par = 'super-administrateur'
    p1.colonne_neuve = 'défaut'
    base.tables.pieces.find((p) => p.id === 'p2')!.montant_ttc = 0
    base.tables.piece_textes_ocr[0].texte_md5 = 'recalculée'
    // Une ligne neuve, pas la même mutée : la catégorie conservée est l'objet même que la sauvegarde porte.
    base.tables.categories = [{ ...base.tables.categories[0], nom: 'Honoraires (renommée)' }]

    expect(await verifierRestauration(sauvegarde)).toEqual([
      { table: 'pieces', motif: 'valeur_changee', identite: 'p1 · valide_par' },
      { table: 'pieces', motif: 'valeur_changee', identite: 'p2 · montant_ttc' },
    ])
  })

  it('ne dit pas « en trop » une catégorie commune que la base d’arrivée porte et que la sauvegarde n’avait pas', async () => {
    // La relecture lit les catégories du dossier ET toutes les communes (`dossier_id` nul), celles de tous les cabinets :
    // une commune créée depuis la sauvegarde (le catalogue de la plateforme grandit) faisait dire « Restauration terminée
    // mais INCOMPLÈTE » d'un dossier restauré à l'identique. Une ligne du dossier en trop, elle, se dit toujours.
    base.tables.categories = [{ id: 'c1', dossier_id: null, nom: 'Honoraires' }]
    base.tables.pieces = [{ id: 'p1', dossier_id: DOSSIER, categorie_id: 'c1', montant_ttc: 120 }]
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    const categoriesAvant = base.tables.categories
    baseVide()
    base.tables.categories = [...categoriesAvant, { id: 'c-neuve', dossier_id: null, nom: 'Téléphonie' }]
    await restaurerSauvegarde(sauvegarde)
    expect(await verifierRestauration(sauvegarde)).toEqual([])

    base.tables.categories.push({ id: 'c-du-dossier', dossier_id: DOSSIER, nom: 'Locale' })
    expect(await verifierRestauration(sauvegarde)).toEqual([
      { table: 'categories', motif: 'ligne_en_trop', identite: 'c-du-dossier' },
    ])
  })

  it('ne compare pas le lien de la seconde passe deux fois : `lien_non_repose` seul le dit', async () => {
    base.tables.factures_emises = [
      { id: 'f2', dossier_id: DOSSIER, numero: 2, facture_origine_id: 'f1' },
      { id: 'f1', dossier_id: DOSSIER, numero: 1, facture_origine_id: null },
    ]
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    baseVide()
    base.tables.factures_emises = [
      { id: 'f2', dossier_id: DOSSIER, numero: 2, facture_origine_id: null },
      { id: 'f1', dossier_id: DOSSIER, numero: 1, facture_origine_id: null },
    ]
    base.tables.dossiers = [{ id: DOSSIER, nom: 'Cabinet Martin', cabinet_id: CABINET }]
    expect(await verifierRestauration(sauvegarde)).toEqual([
      { table: 'factures_emises', motif: 'lien_non_repose', identite: 'f2' },
    ])
  })

  it('refuse un lien perdu au lieu de l’effacer pour passer', async () => {
    // Le refus central. `lignes_bancaires.piece_id` accepte NULL : y écrire NULL ferait aboutir la
    // restauration en ayant défait le rapprochement bancaire, sans une alerte.
    baseVide()
    const sauvegarde = {
      manifeste: { ...manifesteVide(), dossierId: DOSSIER, cabinetId: CABINET },
      contenu: {
        dossiers: [{ id: DOSSIER, cabinet_id: CABINET }],
        pieces: [],
        lignes_bancaires: [{ id: 'l1', dossier_id: DOSSIER, piece_id: 'p-disparue' }],
      },
    }
    await expect(restaurerSauvegarde(sauvegarde)).rejects.toThrow(/le lien pourrait être effacé/)
    expect(ecritures).toEqual([])
  })

  const sauvegardeDuDossierDuCabinet = () => ({
    manifeste: { ...manifesteVide(), dossierId: DOSSIER, cabinetId: CABINET },
    contenu: {
      dossiers: [{ id: DOSSIER, cabinet_id: CABINET }],
      lettres_de_mission: [{ id: 'l1', dossier_id: DOSSIER, modele_id: null, remplace_id: null, document_signe_id: null }],
      factures_emises: [{ id: 'f1', dossier_id: DOSSIER, numero: 1, facture_origine_id: null }],
      honoraires_factures: [{ id: 'h1', dossier_id: DOSSIER, facture_id: 'f1', lettre_id: 'l1' }],
      honoraires_deposes: [{ id: 'd1', dossier_id: DOSSIER, facture_id: 'f1' }],
    },
  })

  it('la migration en production (267), la sauvegarde d’un dossier du cabinet se restaure avec ses honoraires (HR-Q1)', async () => {
    baseVide()
    await expect(restaurerSauvegarde(sauvegardeDuDossierDuCabinet())).resolves.toBeDefined()
    const tables = ecritures.filter((e) => e.action === 'insert').map((e) => e.table)
    expect(tables).toContain('honoraires_factures')
    expect(tables).toContain('honoraires_deposes')
  })

  it('refuse de commencer la sauvegarde d’un dossier du cabinet qui porte des honoraires, tant que leurs gardes ne s’ouvrent pas à la restauration (HR-Q1)', async () => {
    // Relecture adverse du 28/11/2026 : la désignation du dossier du cabinet n'est d'aucune sauvegarde, et les gardes de
    // `honoraires_factures` et de `honoraires_deposes` l'exigeaient pour tout auteur — la base refusait le premier lien (23514)
    // après le dossier, ses lettres et ses factures écrits. L'état d'avant la migration (ou d'après son retour), drapeau baissé.
    baseVide()
    drapeauHr.prevus = false
    try {
      await expect(restaurerSauvegarde(sauvegardeDuDossierDuCabinet())).rejects.toThrow(
        /Restauration refusée, rien n'a été écrit :\n- La sauvegarde porte 1 ligne de « honoraires_factures » [^\n]*\n- La sauvegarde porte 1 ligne de « honoraires_deposes »/)
    } finally {
      drapeauHr.prevus = true
    }
    expect(ecritures).toEqual([])
  })

  it('refuse d’écrire par-dessus un dossier qui existe déjà', async () => {
    // Soit on se trompe de base, soit quelqu'un a recréé le dossier entre-temps. Dans les deux cas,
    // écrire dessus détruit ce qui existe, et c'est irréversible.
    base.tables.pieces = []
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    await expect(restaurerSauvegarde(sauvegarde)).rejects.toThrow(/existe déjà/)
    expect(ecritures).toEqual([])
  })

  // SAUV2 (relecture adverse du 02/12/2026) : l'empreinte d'un fichier ne couvre que son contenu, jamais son manifeste.
  // Un manifeste qui nomme un AUTRE dossier que la ligne `dossiers` du contenu faisait juger « déjà là » sur le premier,
  // écrire le second, puis, sur un arrêt après sa création, lever l'erreur nue au lieu de `RestaurationInterrompue` — le
  // dossier à moitié écrit restait en base sans que l'écran en propose le retrait (RESTAU-Q2), et la vérification relisait
  // le dossier du manifeste, absent.
  describe('le dossier que le manifeste nomme est celui du contenu (SAUV2)', () => {
    const AUTRE = '99999999-9999-4999-8999-999999999999'
    it('refuse un manifeste qui nomme un autre dossier que celui du contenu, avant toute écriture', async () => {
      baseVide()
      const sauvegarde = {
        manifeste: { ...manifesteVide(), dossierId: AUTRE, cabinetId: CABINET },
        contenu: { dossiers: [{ id: DOSSIER, cabinet_id: CABINET }] },
      }
      await expect(restaurerSauvegarde(sauvegarde)).rejects.toThrow(/ne porte pas le seul dossier que son manifeste nomme/)
      expect(ecritures).toEqual([])
    })
    it('refuse un contenu de deux dossiers, ou d’aucun, avant toute écriture', async () => {
      baseVide()
      const deux = {
        manifeste: { ...manifesteVide(), dossierId: DOSSIER, cabinetId: CABINET },
        contenu: { dossiers: [{ id: DOSSIER, cabinet_id: CABINET }, { id: AUTRE, cabinet_id: CABINET }] },
      }
      await expect(restaurerSauvegarde(deux)).rejects.toThrow(/ne porte pas le seul dossier que son manifeste nomme/)
      const aucun = { manifeste: { ...manifesteVide(), dossierId: DOSSIER, cabinetId: CABINET }, contenu: { dossiers: [] } }
      await expect(restaurerSauvegarde(aucun)).rejects.toThrow(/ne porte pas le seul dossier que son manifeste nomme/)
      expect(ecritures).toEqual([])
    })
    it('laisse passer le dossier que le manifeste nomme', () => {
      expect(refusDuDossierDuManifeste(DOSSIER, { dossiers: [{ id: DOSSIER }] })).toEqual([])
      expect(refusDuDossierDuManifeste(DOSSIER, { dossiers: [{ id: AUTRE }] })).toHaveLength(1)
    })
  })

  // Le défaut relevé le 12/12/2026 en jouant `restaurerSauvegarde` contre une réplique à 314 (outils/repetition/, le PostgREST de
  // poche) : la vérification des lignes que la base d'arrivée doit porter lisait le parent par `select('*')`, et `cabinets` refuse
  // `*` à un connecté depuis `plafonds_hors_du_client` (245) — toute restauration s'arrêtait là (« permission denied for table
  // cabinets »), avant d'écrire. Le parent ne se lit que par sa clé.
  it('lit le parent d’une référence externe par sa seule clé : `cabinets` refuse `*` à un connecté (245)', async () => {
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    baseVide()
    selections.length = 0
    await restaurerSauvegarde(sauvegarde)
    expect(selections.filter((x) => x.table === 'cabinets')).toEqual([{ table: 'cabinets', colonnes: 'id' }])
    expect(base.tables.dossiers).toHaveLength(1)
  })

  it('refuse quand le cabinet n’est pas dans la base d’arrivée', async () => {
    // La ligne `cabinets` est un prérequis, pas une donnée de la sauvegarde. Sans cette lecture,
    // son absence se découvrirait sur la toute première écriture.
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    base.tables = { cabinets: [], dossiers: [] }
    await expect(restaurerSauvegarde(sauvegarde)).rejects.toThrow(/doit exister dans la base d'arrivée/)
    expect(ecritures).toEqual([])
  })

  // REVUE-Q1 (A) : une catégorie commune absente sous son identifiant mais dont le code est déjà là serait doublée.
  describe('les catégories communes (REVUE-Q1)', () => {
    async function sauvegardeAvecUneCommune() {
      base.tables.categories = [{ id: 'c-prod', dossier_id: null, code: 'achats', nom: 'Achats fournisseurs' }]
      base.tables.pieces = [{ id: 'p1', dossier_id: DOSSIER, categorie_id: 'c-prod' }]
      const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
      baseVide()
      return sauvegarde
    }

    it('se refuse avant toute écriture quand le code est déjà là sous un autre identifiant, et dit quoi faire', async () => {
      const sauvegarde = await sauvegardeAvecUneCommune()
      base.tables.categories = [{ id: 'c-graine', dossier_id: null, code: 'achats', nom: 'Achats fournisseurs' }]
      await expect(restaurerSauvegarde(sauvegarde)).rejects.toThrow(
        /Restauration refusée, rien n'a été écrit :\n- La sauvegarde porte 1 catégorie commune [^\n]*« achats »[^\n]*categories_communes\.sql/)
      expect(ecritures).toEqual([])
      expect(base.tables.categories).toHaveLength(1)
    })

    it('réinsère la commune dont ni l’identifiant ni le code ne sont là, comme hier', async () => {
      const sauvegarde = await sauvegardeAvecUneCommune()
      base.tables.categories = [{ id: 'c-autre', dossier_id: null, code: 'divers', nom: 'Divers' }]
      const resultat = await restaurerSauvegarde(sauvegarde)
      expect(resultat.lignesParTable.categories).toBe(1)
      expect(base.tables.categories.map((c) => c.id).sort()).toEqual(['c-autre', 'c-prod'])
    })

    it('se refuse, en le disant, sur une lecture des communes partielle ou refusée', async () => {
      const sauvegarde = await sauvegardeAvecUneCommune()
      base.tables.categories = []
      base.compteAnnonce.categories = 3
      await expect(restaurerSauvegarde(sauvegarde)).rejects.toThrow(
        /Les catégories communes de cette base n'ont pas pu être lues en entier \(la table « categories » annonce 3 lignes/)
      expect(ecritures).toEqual([])

      delete base.compteAnnonce.categories
      base.erreurParTable.categories = new Error('permission denied for table categories')
      await expect(restaurerSauvegarde(sauvegarde)).rejects.toThrow(/lues en entier \(permission denied for table categories\)/)
      expect(ecritures).toEqual([])
    })
  })

  it('refuse une sauvegarde d’un format plus récent que le code qui la lit', async () => {
    baseVide()
    const sauvegarde = {
      manifeste: { ...manifesteVide(), version: VERSION_SAUVEGARDE + 1, dossierId: DOSSIER, cabinetId: CABINET },
      contenu: { dossiers: [{ id: DOSSIER, cabinet_id: CABINET }] },
    }
    await expect(restaurerSauvegarde(sauvegarde)).rejects.toThrow(/ce code n'en connaît que/)
    expect(ecritures).toEqual([])
  })

  it('refuse une table qu’il ne saurait pas où écrire', async () => {
    baseVide()
    const sauvegarde = {
      manifeste: { ...manifesteVide(), dossierId: DOSSIER, cabinetId: CABINET },
      contenu: {
        dossiers: [{ id: DOSSIER, cabinet_id: CABINET }],
        table_ajoutee_depuis: [{ id: 'x1' }],
      },
    }
    await expect(restaurerSauvegarde(sauvegarde)).rejects.toThrow(/ne serait écrite nulle part/)
    expect(ecritures).toEqual([])
  })

  it('écrit un encaissement avant son annulation, en deux écritures, et le relit à l’identique', async () => {
    // La base refuse une annulation dont la cible n'est pas encore écrite, et Postgres ne promet pas l'ordre des
    // lignes d'un même lot : deux écritures distinctes, la cible d'abord, quel que soit l'ordre de la sauvegarde.
    base.tables.factures_emises = [{ id: 'f1', dossier_id: DOSSIER, numero: 1, facture_origine_id: null }]
    base.tables.encaissements_factures = [
      { id: 'e2', dossier_id: DOSSIER, facture_id: 'f1', montant: -50, annule_id: 'e1', motif: 'erreur de saisie' },
      { id: 'e1', dossier_id: DOSSIER, facture_id: 'f1', montant: 50, annule_id: null, motif: null },
    ]
    base.tables.encaissements_factures_taux = [
      { encaissement_id: 'e1', dossier_id: DOSSIER, taux: 20, montant: 50 },
      { encaissement_id: 'e2', dossier_id: DOSSIER, taux: 20, montant: -50 },
    ]
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    baseVide()

    const resultat = await restaurerSauvegarde(sauvegarde)
    expect(ecritures.filter((e) => e.table === 'encaissements_factures').map((e) => e.nb)).toEqual([1, 1])
    expect(base.tables.encaissements_factures.map((l) => l.id)).toEqual(['e1', 'e2'])
    // Le compte d'une table écrite en deux vagues est celui des deux.
    expect(resultat.lignesParTable.encaissements_factures).toBe(2)
    expect(resultat.lignesParTable.encaissements_factures_taux).toBe(2)
    expect(await verifierRestauration(sauvegarde)).toEqual([])
  })

  it('écrit les déclarations après la transmission de leur facture, l’historique de Super PDP et les encaissements', async () => {
    // La garde des déclarations lit la transmission de la facture et l'historique de Super PDP sans clé étrangère
    // (étape d4) : la restauration les écrit avant, et les déclarations d'un encaissement et de sa contre-passation
    // en une seule écriture, quel que soit leur ordre dans la sauvegarde.
    base.tables.factures_emises = [{ id: 'f1', dossier_id: DOSSIER, numero: 1, facture_origine_id: null }]
    base.tables.transmissions_factures = [{ id: 't1', dossier_id: DOSSIER, facture_id: 'f1', canal: 'plateforme', hote: 'pa.exemple.fr', etat: 'accepte' }]
    base.tables.facture_superpdp_events = [{ id: 'v1', dossier_id: DOSSIER, facture_id: 'f1', status_code: 'fr:200' }]
    base.tables.encaissements_factures = [
      { id: 'e2', dossier_id: DOSSIER, facture_id: 'f1', montant: -50, annule_id: 'e1', motif: 'chèque impayé' },
      { id: 'e1', dossier_id: DOSSIER, facture_id: 'f1', montant: 50, annule_id: null, motif: null },
    ]
    base.tables.transmissions_encaissements = [
      { id: 'd2', dossier_id: DOSSIER, encaissement_id: 'e2', facture_id: 'f1', canal: 'manuel', hote: 'pa.exemple.fr', etat: 'depose' },
      { id: 'd1', dossier_id: DOSSIER, encaissement_id: 'e1', facture_id: 'f1', canal: 'manuel', hote: 'pa.exemple.fr', etat: 'depose' },
    ]
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    expect(sauvegarde.contenu.transmissions_encaissements).toHaveLength(2)
    baseVide()

    const resultat = await restaurerSauvegarde(sauvegarde)
    const tables = ecritures.map((e) => e.table)
    for (const lue of ['transmissions_factures', 'facture_superpdp_events', 'encaissements_factures']) {
      expect(tables.indexOf(lue), lue).toBeGreaterThanOrEqual(0)
      expect(tables.indexOf(lue), lue).toBeLessThan(tables.indexOf('transmissions_encaissements'))
    }
    expect(ecritures.filter((e) => e.table === 'transmissions_encaissements').map((e) => e.nb)).toEqual([2])
    expect(resultat.lignesParTable.transmissions_encaissements).toBe(2)
    expect(await verifierRestauration(sauvegarde)).toEqual([])
  })

  it('écrit les décisions de la révision par vagues, leurs preuves après les sources citées, et les relit à l’identique', async () => {
    // Ligne 41, étape R1 : une décision immuable ne part pas à NULL pour se compléter, et sa garde lit chacune de ses
    // cibles — la décision qu'elle remplace, celle qu'elle reprend. La garde d'une preuve lit sa pièce ou son document,
    // sans clé étrangère (`LIENS_GARDES`). L'ordre de la sauvegarde n'y change rien.
    base.tables.pieces = [{ id: 'p1', dossier_id: DOSSIER }]
    base.tables.documents_divers = [{ id: 'doc1', dossier_id: DOSSIER }]
    base.tables.revision_justifications = [
      { id: 'j3', dossier_id: DOSSIER, annee: 2025, compte: '512000', remplace_id: null, reprise_de: 'j2' },
      { id: 'j2', dossier_id: DOSSIER, annee: 2024, compte: '512000', remplace_id: 'j1', reprise_de: null },
      { id: 'j1', dossier_id: DOSSIER, annee: 2024, compte: '512000', remplace_id: null, reprise_de: null },
    ]
    base.tables.revision_preuves = [
      { id: 'r2', dossier_id: DOSSIER, justification_id: 'j3', piece_id: null, document_id: 'doc1' },
      { id: 'r1', dossier_id: DOSSIER, justification_id: 'j1', piece_id: 'p1', document_id: null },
    ]
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    expect(sauvegarde.contenu.revision_justifications).toHaveLength(3)
    expect(sauvegarde.contenu.revision_preuves).toHaveLength(2)
    expect(sauvegarde.manifeste.liensPerdus).toEqual([])
    baseVide()

    const resultat = await restaurerSauvegarde(sauvegarde)
    expect(ecritures.filter((e) => e.table === 'revision_justifications').map((e) => e.nb)).toEqual([1, 1, 1])
    expect(base.tables.revision_justifications.map((l) => l.id)).toEqual(['j1', 'j2', 'j3'])
    const tables = ecritures.map((e) => e.table)
    for (const lue of ['pieces', 'documents_divers', 'revision_justifications']) {
      expect(tables.indexOf(lue), lue).toBeGreaterThanOrEqual(0)
      expect(tables.indexOf(lue), lue).toBeLessThan(tables.indexOf('revision_preuves'))
    }
    expect(resultat.lignesParTable.revision_justifications).toBe(3)
    expect(resultat.lignesParTable.revision_preuves).toBe(2)
    expect(await verifierRestauration(sauvegarde)).toEqual([])
  })

  it('écrit les conclusions d’un cycle par vagues, leurs revues après elles, le journal, et les relit à l’identique', async () => {
    // Ligne 41, étape R4 : une conclusion immuable ne part pas à NULL pour se compléter, et sa garde lit celle qu'elle
    // remplace ; la garde d'une revue lit sa conclusion. L'ordre de la sauvegarde n'y change rien.
    base.tables.revision_conclusions = [
      { id: 'k3', dossier_id: DOSSIER, annee: 2025, cycle: 'tresorerie', remplace_id: 'k2' },
      { id: 'k1', dossier_id: DOSSIER, annee: 2025, cycle: 'tresorerie', remplace_id: null },
      { id: 'k2', dossier_id: DOSSIER, annee: 2025, cycle: 'tresorerie', remplace_id: 'k1' },
    ]
    base.tables.revision_revues = [
      { id: 'v3', dossier_id: DOSSIER, annee: 2025, conclusion_id: 'k3' },
      { id: 'v1', dossier_id: DOSSIER, annee: 2025, conclusion_id: 'k1' },
    ]
    base.tables.revision_notes = [{ id: 'n1', dossier_id: DOSSIER, annee: 2025, cycle: 'tresorerie' }]
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    expect(sauvegarde.contenu.revision_conclusions).toHaveLength(3)
    expect(sauvegarde.contenu.revision_revues).toHaveLength(2)
    expect(sauvegarde.contenu.revision_notes).toHaveLength(1)
    expect(sauvegarde.manifeste.liensPerdus).toEqual([])
    baseVide()

    const resultat = await restaurerSauvegarde(sauvegarde)
    expect(ecritures.filter((e) => e.table === 'revision_conclusions').map((e) => e.nb)).toEqual([1, 1, 1])
    expect(base.tables.revision_conclusions.map((l) => l.id)).toEqual(['k1', 'k2', 'k3'])
    const tables = ecritures.map((e) => e.table)
    expect(tables.lastIndexOf('revision_conclusions')).toBeLessThan(tables.indexOf('revision_revues'))
    expect(resultat.lignesParTable.revision_conclusions).toBe(3)
    expect(resultat.lignesParTable.revision_revues).toBe(2)
    expect(resultat.lignesParTable.revision_notes).toBe(1)
    expect(await verifierRestauration(sauvegarde)).toEqual([])
  })

  it('écrit les seuils et les explications de la revue analytique par vagues, et les relit à l’identique (étape R5)', async () => {
    // Ligne 41, étape R5 : immuables, un seuil et une explication ne partent pas à NULL pour se compléter, et leur garde lit
    // celui qu'ils remplacent. L'ordre de la sauvegarde n'y change rien.
    base.tables.revision_seuils = [
      { id: 's2', dossier_id: DOSSIER, annee: 2025, seuil: 2000, remplace_id: 's1' },
      { id: 's1', dossier_id: DOSSIER, annee: 2025, seuil: 1500.5, remplace_id: null },
    ]
    base.tables.revision_explications = [
      { id: 'x2', dossier_id: DOSSIER, annee: 2025, objet_type: 'compte', objet: '706000', nature: null, remplace_id: 'x1' },
      { id: 'x1', dossier_id: DOSSIER, annee: 2025, objet_type: 'compte', objet: '706000', nature: null, remplace_id: null },
      { id: 'y1', dossier_id: DOSSIER, annee: 2025, objet_type: 'total_2035', objet: 'resultat', nature: null, remplace_id: null },
    ]
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    expect(sauvegarde.contenu.revision_seuils).toHaveLength(2)
    expect(sauvegarde.contenu.revision_explications).toHaveLength(3)
    expect(sauvegarde.manifeste.liensPerdus).toEqual([])
    baseVide()

    const resultat = await restaurerSauvegarde(sauvegarde)
    expect(ecritures.filter((e) => e.table === 'revision_seuils').map((e) => e.nb)).toEqual([1, 1])
    expect(ecritures.filter((e) => e.table === 'revision_explications').map((e) => e.nb)).toEqual([2, 1])
    expect(base.tables.revision_seuils.map((l) => l.id)).toEqual(['s1', 's2'])
    expect(base.tables.revision_explications.map((l) => l.id)).toEqual(['x1', 'y1', 'x2'])
    expect(resultat.lignesParTable.revision_seuils).toBe(2)
    expect(resultat.lignesParTable.revision_explications).toBe(3)
    expect(await verifierRestauration(sauvegarde)).toEqual([])
  })

  it('refuse, avant d’écrire, une explication dont celle qu’elle remplace manque à la sauvegarde', async () => {
    baseVide()
    const sauvegarde = {
      manifeste: { ...manifesteVide(), dossierId: DOSSIER, cabinetId: CABINET },
      contenu: {
        dossiers: [{ id: DOSSIER, cabinet_id: CABINET }],
        revision_explications: [{ id: 'x2', dossier_id: DOSSIER, annee: 2025, remplace_id: 'x-absente' }],
      },
    }
    await expect(restaurerSauvegarde(sauvegarde))
      .rejects.toThrow('revision_explications.remplace_id pointe revision_explications « x-absente », absent de la sauvegarde.')
    expect(ecritures).toEqual([])
  })

  it('refuse, avant d’écrire, une revue dont la conclusion manque à la sauvegarde', async () => {
    baseVide()
    const sauvegarde = {
      manifeste: { ...manifesteVide(), dossierId: DOSSIER, cabinetId: CABINET },
      contenu: {
        dossiers: [{ id: DOSSIER, cabinet_id: CABINET }],
        revision_conclusions: [],
        revision_revues: [{ id: 'v1', dossier_id: DOSSIER, annee: 2025, conclusion_id: 'k-absente' }],
      },
    }
    await expect(restaurerSauvegarde(sauvegarde))
      .rejects.toThrow('revision_revues.conclusion_id pointe revision_conclusions « k-absente », absent de la sauvegarde.')
    expect(ecritures).toEqual([])
  })

  it('refuse, avant d’écrire, une preuve de la révision dont la pièce manque à la sauvegarde', async () => {
    baseVide()
    const sauvegarde = {
      manifeste: { ...manifesteVide(), dossierId: DOSSIER, cabinetId: CABINET },
      contenu: {
        dossiers: [{ id: DOSSIER, cabinet_id: CABINET }],
        pieces: [],
        revision_justifications: [{ id: 'j1', dossier_id: DOSSIER, remplace_id: null, reprise_de: null }],
        revision_preuves: [{ id: 'r1', dossier_id: DOSSIER, justification_id: 'j1', piece_id: 'p-absente', document_id: null }],
      },
    }
    await expect(restaurerSauvegarde(sauvegarde))
      .rejects.toThrow('revision_preuves.piece_id pointe pieces « p-absente », absent de la sauvegarde.')
    expect(ecritures).toEqual([])
  })

  it('écrit les parents avant leurs enfants', async () => {
    base.tables.pieces = [{ id: 'p1', dossier_id: DOSSIER }]
    base.tables.lignes_bancaires = [{ id: 'l1', dossier_id: DOSSIER, piece_id: 'p1' }]
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    baseVide()

    await restaurerSauvegarde(sauvegarde)
    const ordre = ecritures.filter((e) => e.action === 'insert').map((e) => e.table)
    expect(ordre.indexOf('dossiers')).toBeLessThan(ordre.indexOf('pieces'))
    expect(ordre.indexOf('pieces')).toBeLessThan(ordre.indexOf('lignes_bancaires'))
  })

  it('découpe les grosses tables en lots, sans que le lot change le résultat', async () => {
    base.tables.lignes_bancaires = Array.from({ length: 450 }, (_, i) => ({
      id: `l${String(i).padStart(6, '0')}`, dossier_id: DOSSIER,
    }))
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    baseVide()

    await restaurerSauvegarde(sauvegarde)
    expect(ecritures.filter((e) => e.table === 'lignes_bancaires').length).toBeGreaterThanOrEqual(3)
    expect(await verifierRestauration(sauvegarde)).toEqual([])
  })

  it('s’arrête bruyamment quand la base refuse une écriture', async () => {
    // `supabase.from(...)` ne lève pas : l'erreur se lit dans `{ error }`. Un `await` sans
    // destructuration rendrait une base amputée en se disant réussie.
    base.tables.pieces = [{ id: 'p1', dossier_id: DOSSIER }]
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    baseVide()
    base.erreurParTable.pieces = new Error('new row violates row-level security policy')

    await expect(restaurerSauvegarde(sauvegarde)).rejects.toThrow(/Restauration interrompue sur « pieces »/)
  })

  // RESTAU-Q2. Un arrêt après la création du dossier le désigne, et lui seul ; tout autre arrêt ne désigne rien.
  async function erreurDe(promesse: Promise<unknown>): Promise<unknown> {
    try { await promesse } catch (e) { return e }
    throw new Error('la restauration aurait dû échouer')
  }

  it('un arrêt après la création du dossier le désigne, avec ce que la tentative a écrit', async () => {
    base.tables.categories = [{ id: 'c1', dossier_id: null, nom: 'Honoraires' }]
    base.tables.pieces = [{ id: 'p1', dossier_id: DOSSIER, categorie_id: 'c1' }]
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    baseVide()
    base.erreurParTable.pieces = new Error('new row violates row-level security policy')

    const erreur = await erreurDe(restaurerSauvegarde(sauvegarde))
    expect(erreur).toBeInstanceOf(RestaurationInterrompue)
    // Le message d'hier, intact : la carte le montre tel quel.
    expect((erreur as Error).message).toMatch(/^Restauration interrompue sur « pieces » : new row violates/)
    expect(dossierPartielDe(erreur)).toEqual({
      id: DOSSIER, nom: 'Cabinet Martin', lignesEcrites: { dossiers: 1, categories: 1 }, partageesEcrites: 1,
    })
  })

  // Relecture adverse du 12/12/2026 : la lecture des lignes communes, coupée par le réseau après la création du dossier, partait
  // sans le nom de sa table ; l'écran ne disait pas où la restauration s'était arrêtée.
  it('une lecture des lignes communes coupée après la création du dossier nomme sa table, en français', async () => {
    base.tables.categories = [{ id: 'c1', dossier_id: null, nom: 'Honoraires' }]
    base.tables.pieces = [{ id: 'p1', dossier_id: DOSSIER, categorie_id: 'c1' }]
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    baseVide()
    // La première lecture (les communes jugées avant toute écriture) passe ; la seconde, à l'étape des catégories, est coupée.
    base.erreurDeLecture.categories = { apres: 1, erreur: { message: 'TypeError: Failed to fetch', details: '', hint: '', code: '' } }

    const erreur = await erreurDe(restaurerSauvegarde(sauvegarde))
    expect(erreur).toBeInstanceOf(RestaurationInterrompue)
    expect((erreur as Error).message).toMatch(/^Restauration interrompue sur « categories », à la lecture des lignes communes déjà en base : la connexion à internet s’est coupée/i)
    expect((erreur as Error).message).not.toMatch(/Failed to fetch/)
    expect(dossierPartielDe(erreur)).toMatchObject({ id: DOSSIER, lignesEcrites: { dossiers: 1 } })
  })

  it('un refus d’avant la première écriture ne désigne aucun dossier : celui qui existe déjà n’est pas le sien', async () => {
    base.tables.pieces = []
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    const erreur = await erreurDe(restaurerSauvegarde(sauvegarde))
    expect((erreur as Error).message).toMatch(/existe déjà/)
    expect(dossierPartielDe(erreur)).toBeNull()
  })

  it('la ligne du dossier refusée ne désigne aucun dossier : la tentative n’en a créé aucun', async () => {
    base.tables.pieces = [{ id: 'p1', dossier_id: DOSSIER }]
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    baseVide()
    base.erreurALInsertion.dossiers = new Error('new row violates row-level security policy')
    const erreur = await erreurDe(restaurerSauvegarde(sauvegarde))
    expect((erreur as Error).message).toMatch(/^Restauration interrompue sur « dossiers »/)
    expect(dossierPartielDe(erreur)).toBeNull()
    expect(base.tables.dossiers).toEqual([])
  })

  // RESTAU-COUP-Q1 (A), 14/12/2026 : la ligne du dossier coupée par le réseau — peut-être écrite. Le candidat est désigné, à relire.
  it('la création du dossier coupée par le réseau désigne un candidat à relire, jamais un dossier partiel', async () => {
    base.tables.pieces = [{ id: 'p1', dossier_id: DOSSIER }]
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    baseVide()
    base.erreurALInsertion.dossiers = new Error('TypeError: Failed to fetch')
    const erreur = await erreurDe(restaurerSauvegarde(sauvegarde))
    expect(dossierPartielDe(erreur)).toBeNull()
    expect(creationIncertaineDe(erreur)).toMatchObject({ id: DOSSIER, nom: 'Cabinet Martin' })
  })

  // RELECTURE ADVERSE DU 26/12/2026 (restauration#1). Rouge avant : `ecrireParLots` enveloppait le message de la base dans le sien
  // (« Restauration interrompue sur « dossiers » : error code: 502 »), et la reconnaissance d'une erreur de passerelle, qui lit le
  // corps du relais en entier, ne la voyait plus : ni relecture ni retrait proposés, et l'écran recopiait le texte du relais.
  it('la création du dossier sous une erreur de passerelle est une réponse perdue : un candidat à relire, en français', async () => {
    base.tables.pieces = [{ id: 'p1', dossier_id: DOSSIER }]
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    for (const corps of ['error code: 502', '504 Gateway Time-out', 'An invalid response was received from the upstream server']) {
      baseVide()
      base.erreurALInsertion.dossiers = { message: corps, details: '', hint: '', code: '' } as unknown as Error
      const erreur = await erreurDe(restaurerSauvegarde(sauvegarde))
      expect(creationIncertaineDe(erreur), corps).toMatchObject({ id: DOSSIER, nom: 'Cabinet Martin' })
      expect((erreur as Error).message).toMatch(/^Restauration interrompue sur « dossiers » : le service n’a pas rendu sa réponse/i)
      expect((erreur as Error).message).not.toContain(corps)
    }
  })

  it('un refus rendu de la création du dossier reste un refus : ni candidat ni dossier partiel', async () => {
    base.tables.pieces = [{ id: 'p1', dossier_id: DOSSIER }]
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    baseVide()
    base.erreurALInsertion.dossiers = { message: 'duplicate key value violates unique constraint "dossiers_pkey"', details: '', hint: '', code: '23505' } as unknown as Error
    const erreur = await erreurDe(restaurerSauvegarde(sauvegarde))
    expect(creationIncertaineDe(erreur)).toBeNull()
    expect(dossierPartielDe(erreur)).toBeNull()
    expect((erreur as Error).message).toBe('Restauration interrompue sur « dossiers » : duplicate key value violates unique constraint "dossiers_pkey"')
  })

  // RELECTURE ADVERSE DU 26/12/2026 (restauration#3). Rouge avant : les compteurs ne s'ajoutaient qu'à la fin d'une étape ; un arrêt
  // au deuxième lot d'une table taisait les lignes du premier, et les lignes communes qu'il avait écrites — qui restent après le
  // retrait du dossier partiel —, dans la confirmation de ce retrait.
  it('un arrêt au milieu d’une étape compte les lots déjà écrits, et les lignes communes qu’ils portaient', async () => {
    const nb = TAILLE_LOT_ECRITURE + 50
    base.tables.categories = Array.from({ length: nb }, (_, i) => ({ id: `c${String(i).padStart(4, '0')}`, dossier_id: null, nom: `Commune ${i}` }))
    base.tables.pieces = Array.from({ length: nb }, (_, i) => ({ id: `p${String(i).padStart(4, '0')}`, dossier_id: DOSSIER, categorie_id: 'c0000' }))
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    baseVide()
    base.erreurAuLot.pieces = { apres: 1, erreur: new Error('new row violates row-level security policy') }
    const erreur = await erreurDe(restaurerSauvegarde(sauvegarde))
    expect(erreur).toBeInstanceOf(RestaurationInterrompue)
    expect(dossierPartielDe(erreur)).toEqual({
      id: DOSSIER, nom: 'Cabinet Martin', lignesEcrites: { dossiers: 1, categories: nb, pieces: TAILLE_LOT_ECRITURE }, partageesEcrites: nb,
    })

    baseVide()
    base.erreurAuLot.categories = { apres: 1, erreur: new Error('refus fictif') }
    const auxCommunes = await erreurDe(restaurerSauvegarde(sauvegarde))
    expect(dossierPartielDe(auxCommunes)).toEqual({
      id: DOSSIER, nom: 'Cabinet Martin', lignesEcrites: { dossiers: 1, categories: TAILLE_LOT_ECRITURE }, partageesEcrites: TAILLE_LOT_ECRITURE,
    })
    expect(base.tables.categories).toHaveLength(TAILLE_LOT_ECRITURE)
  })

  it('un dossier sous un autre identifiant que celui du manifeste ne s’écrit plus : refusé avant toute écriture (SAUV2)', async () => {
    // Un fichier retouché à la main : la lecture préalable n'a vu absent que le dossier du manifeste. Jusqu'au 02/12/2026, le
    // dossier « autre » s'écrivait, puis l'arrêt sur les pièces le laissait en base sans le désigner (aucun retrait proposé) ;
    // il se refuse désormais avant la première écriture (`refusDuDossierDuManifeste`).
    base.tables.pieces = [{ id: 'p1', dossier_id: DOSSIER }]
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    sauvegarde.contenu.dossiers = sauvegarde.contenu.dossiers.map((l) => ({ ...l, id: 'autre' }))
    sauvegarde.contenu.pieces = sauvegarde.contenu.pieces.map((l) => ({ ...l, dossier_id: 'autre' }))
    baseVide()
    base.erreurParTable.pieces = new Error('refus')
    const erreur = await erreurDe(restaurerSauvegarde(sauvegarde))
    expect((erreur as Error).message).toMatch(/^Restauration refusée, rien n'a été écrit/)
    expect((erreur as Error).message).toMatch(/ne porte pas le seul dossier que son manifeste nomme/)
    expect(dossierPartielDe(erreur)).toBeNull()
    expect(base.tables.dossiers).toEqual([])
  })

  it('un objet qui imite le champ ne désigne rien : seule l’erreur de la restauration fait foi', () => {
    const imitation = Object.assign(new Error('x'), { dossierPartiel: { id: DOSSIER, nom: '', lignesEcrites: {}, partageesEcrites: 0 } })
    expect(dossierPartielDe(imitation)).toBeNull()
    expect(dossierPartielDe({ dossierPartiel: { id: DOSSIER } })).toBeNull()
  })

  it('le dossier partiel retiré, la restauration repart et se vérifie', async () => {
    base.tables.pieces = [{ id: 'p1', dossier_id: DOSSIER }, { id: 'p2', dossier_id: DOSSIER }]
    base.tables.lignes_bancaires = [{ id: 'l1', dossier_id: DOSSIER, piece_id: 'p1', montant: -12 }]
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    baseVide()
    base.erreurParTable.lignes_bancaires = new Error('délai dépassé')
    const partiel = dossierPartielDe(await erreurDe(restaurerSauvegarde(sauvegarde)))
    expect(partiel).not.toBeNull()
    // Un nouvel essai, le dossier partiel en place : refusé.
    delete base.erreurParTable.lignes_bancaires
    await expect(restaurerSauvegarde(sauvegarde)).rejects.toThrow(/existe déjà/)

    await retirerDossierPartiel(partiel!)
    expect(base.tables.dossiers).toEqual([])
    expect(base.tables.pieces).toEqual([])
    await restaurerSauvegarde(sauvegarde)
    expect(await verifierRestauration(sauvegarde)).toEqual([])
  })

  it('un retrait que la base ne rend pas se dit : jamais « retiré » d’un dossier resté en place', async () => {
    base.tables.pieces = [{ id: 'p1', dossier_id: DOSSIER }]
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    baseVide()
    base.erreurParTable.pieces = new Error('refus')
    const partiel = dossierPartielDe(await erreurDe(restaurerSauvegarde(sauvegarde)))!
    base.suppressionMuette = true
    await expect(retirerDossierPartiel(partiel)).rejects.toThrow(/aucune ligne supprimée/)
    expect(base.tables.dossiers).toHaveLength(1)
  })

  it('voit une ligne qui manque à l’appel après restauration', async () => {
    base.tables.pieces = [{ id: 'p1', dossier_id: DOSSIER }, { id: 'p2', dossier_id: DOSSIER }]
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    baseVide()
    base.tables.dossiers = [{ id: DOSSIER, nom: 'Cabinet Martin', cabinet_id: CABINET }]
    base.tables.pieces = [{ id: 'p1', dossier_id: DOSSIER }]

    expect(await verifierRestauration(sauvegarde)).toEqual([
      { table: 'pieces', motif: 'ligne_absente', identite: 'p2' },
    ])
  })

  it('voit une ligne en trop, que rien d’autre ne signalerait', async () => {
    // Une restauration rejouée deux fois, ou une base qui n'était pas vide : le dossier a plus de
    // lignes que la sauvegarde. Le compte de lignes attendues, lui, serait satisfait.
    base.tables.pieces = [{ id: 'p1', dossier_id: DOSSIER }]
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    base.tables.pieces.push({ id: 'p-intruse', dossier_id: DOSSIER })

    expect(await verifierRestauration(sauvegarde)).toEqual([
      { table: 'pieces', motif: 'ligne_en_trop', identite: 'p-intruse' },
    ])
  })
})

// LES ANCIENNES COLONNES DES NOTES INTERNES (espace client, étape P0, 09/10/2026). Une sauvegarde faite avant la migration
// porte les notes du cabinet sur ses pièces et ses documents, que le client lit ; la restauration ne les y réécrit plus,
// elle les range dans `notes_internes` — et la vérification les y attend.
describe('restauration d’une sauvegarde aux anciennes notes', () => {
  function baseVide() {
    base.tables = { cabinets: [{ id: CABINET, nom: 'JD Consult' }], dossiers: [] }
  }
  // Une sauvegarde d'avant la migration : pas de table `notes_internes`, les notes sur les lignes.
  function ancienneSauvegarde(o: { noteDossier?: string | null; notesInternes?: Record<string, unknown>[] } = {}) {
    return {
      manifeste: { ...manifesteVide(), dossierId: DOSSIER, cabinetId: CABINET },
      contenu: {
        dossiers: [{ id: DOSSIER, nom: 'Cabinet Martin', cabinet_id: CABINET, notes: o.noteDossier ?? null }],
        pieces: [
          { id: 'p1', dossier_id: DOSSIER, notes: 'Vu avec le client.' },
          { id: 'p2', dossier_id: DOSSIER, notes: ' \n\t' },
          { id: 'p3', dossier_id: DOSSIER, notes: null },
        ],
        documents_divers: [{ id: 'doc1', dossier_id: DOSSIER, notes: 'Reclassé depuis les pièces.' }],
        ...(o.notesInternes ? { notes_internes: o.notesInternes } : {}),
      } as Record<string, Ligne[]>,
    }
  }

  it('les range dans les notes internes, n’écrit plus les anciennes colonnes, et le prouve en relisant', async () => {
    baseVide()
    const sauvegarde = ancienneSauvegarde()
    const resultat = await restaurerSauvegarde(sauvegarde)
    for (const table of ['dossiers', 'pieces', 'documents_divers']) {
      for (const ligne of base.tables[table]) expect(ligne, table).not.toHaveProperty('notes')
    }
    // Le texte tel qu'écrit ; une note blanche n'en est pas une (la règle de la recopie en base).
    expect(base.tables.notes_internes).toEqual([
      { dossier_id: DOSSIER, piece_id: 'p1', texte: 'Vu avec le client.' },
      { dossier_id: DOSSIER, document_id: 'doc1', texte: 'Reclassé depuis les pièces.' },
    ])
    expect(resultat.lignesParTable.notes_internes).toBe(2)
    // Après ses cibles.
    const tables = ecritures.map((e) => e.table)
    expect(tables.indexOf('pieces')).toBeLessThan(tables.indexOf('notes_internes'))
    expect(tables.indexOf('documents_divers')).toBeLessThan(tables.indexOf('notes_internes'))
    expect(await verifierRestauration(sauvegarde)).toEqual([])
    // La sauvegarde reçue n'a pas été modifiée.
    expect(sauvegarde.contenu.pieces[0].notes).toBe('Vu avec le client.')
  })

  it('une note interne déjà dans la sauvegarde fait foi : l’ancienne colonne de sa cible est ignorée', async () => {
    baseVide()
    const sauvegarde = ancienneSauvegarde({
      notesInternes: [{ id: 'n1', dossier_id: DOSSIER, piece_id: 'p1', document_id: null, texte: '' }],
    })
    await restaurerSauvegarde(sauvegarde)
    // Effacée après la recopie, elle reste effacée : l'ancienne colonne, plus tenue à jour, ne la ressuscite pas.
    expect(base.tables.notes_internes).toEqual([
      { id: 'n1', dossier_id: DOSSIER, piece_id: 'p1', document_id: null, texte: '' },
      { dossier_id: DOSSIER, document_id: 'doc1', texte: 'Reclassé depuis les pièces.' },
    ])
    expect(await verifierRestauration(sauvegarde)).toEqual([])
  })

  it('voit une note recopiée qui manque après la restauration', async () => {
    baseVide()
    const sauvegarde = ancienneSauvegarde()
    await restaurerSauvegarde(sauvegarde)
    base.tables.notes_internes = base.tables.notes_internes.filter((n) => n.piece_id !== 'p1')
    expect(await verifierRestauration(sauvegarde)).toEqual([
      { table: 'notes_internes', motif: 'ligne_absente', identite: 'piece:p1' },
    ])
  })

  it('refuse, avant d’écrire, une note de dossier qu’elle ne pourrait garder nulle part', async () => {
    baseVide()
    await expect(restaurerSauvegarde(ancienneSauvegarde({ noteDossier: 'Client exigeant.' })))
      .rejects.toThrow('La fiche du dossier « d1 » porte une note (dossiers.notes) que l\'application ne garde plus nulle part : la restaurer la perdrait.')
    expect(ecritures).toEqual([])
    // Une note de dossier blanche n'en est pas une.
    await restaurerSauvegarde(ancienneSauvegarde({ noteDossier: '  ' }))
    expect(base.tables.dossiers).toHaveLength(1)
  })
})

// UN LOT DONT LES LIGNES NE NOMMENT PAS LES MÊMES COLONNES (défaut relevé le 11/10/2026). postgrest-js passe au service
// l'UNION des clés d'un lot, et le service met NULL dans ce qu'une ligne omet : la note recopiée d'une ancienne colonne
// recevait un identifiant NULL à côté d'une note sauvegardée, et la base refusait le lot. La restauration n'envoie plus
// que des lots dont les lignes nomment les mêmes colonnes (`lotsDEcriture`) ; le faux client écrit comme le service.
describe('un lot dont les lignes ne nomment pas les mêmes colonnes', () => {
  const acces = (id: string, autres: Ligne = {}): Ligne => ({ id, dossier_id: DOSSIER, user_id: `u-${id}`, ...autres })
  const droits = (lignes: Ligne[]) => lignes.map((m) => [m.id, m.droit_ventes, m.droit_banque])

  it('le faux client écrit comme le service : sans l’option, ce qu’une ligne omet d’un lot qui le nomme devient NULL ; avec, sa valeur par défaut', async () => {
    base.defauts = { memberships: { droit_ventes: false, droit_banque: false } }
    // `droit_banque`, qu'aucune ligne ne nomme, reçoit sa valeur par défaut dans les deux cas ; `undefined` ne se transmet pas.
    const lot = [acces('m1', { droit_ventes: true }), acces('m2'), acces('m3', { droit_ventes: undefined })]
    expect((await ecrivain('memberships').insert(lot)).error).toBeNull()
    expect(droits(base.tables.memberships)).toEqual([['m1', true, false], ['m2', null, false], ['m3', null, false]])
    base.tables.memberships = []
    expect((await ecrivain('memberships').insert(lot, { defaultToNull: false })).error).toBeNull()
    expect(droits(base.tables.memberships)).toEqual([['m1', true, false], ['m2', false, false], ['m3', false, false]])
  })

  it('le faux client refuse comme la base un lot dont une ligne laisse sa clé primaire NULL (23502), et n’en écrit rien', async () => {
    base.tables = {}
    const { error } = await ecrivain('notes_internes').insert([
      { id: 'n1', dossier_id: DOSSIER, piece_id: 'p1', document_id: null, texte: '' },
      { dossier_id: DOSSIER, document_id: 'doc1', texte: 'Reclassé.' },
    ])
    expect(error).toEqual({ code: '23502', message: 'null value in column "id" of relation "notes_internes" violates not-null constraint' })
    // Écrite NULL en clair, avec l'option aussi : `missing=default` ne remplit que ce qui MANQUE.
    const nulle = await ecrivain('notes_internes').insert([{ id: null, dossier_id: DOSSIER, document_id: 'doc1', texte: 'x' }], { defaultToNull: false })
    expect(nulle.error).toMatchObject({ code: '23502' })
    expect(ecritures).toEqual([])
    // Une clé qu'aucune ligne ne nomme, la base la tire (`gen_random_uuid()`) : le lot passe.
    expect((await ecrivain('notes_internes').insert([{ dossier_id: DOSSIER, document_id: 'doc1', texte: 'Reclassé.' }])).error).toBeNull()
    expect(base.tables.notes_internes).toEqual([{ dossier_id: DOSSIER, document_id: 'doc1', texte: 'Reclassé.' }])
  })

  // Dans les deux états de la case « Dossier » : baissé, l'état d'avant B6a ; levé (296), chaque accès d'une sauvegarde qui ne
  // la porte pas part avec elle, vraie — les formes restent deux, et la sauvegarde reçue n'est pas touchée.
  it.each([false, true])('la restauration écrit une forme par écriture : ce qu’une ligne omet prend sa valeur par défaut, jamais NULL (case « Dossier » prévue : %s)', async (prevue) => {
    drapeauCaseDossier.prevue = prevue
    try {
      base.tables = { cabinets: [{ id: CABINET, nom: 'JD Consult' }], dossiers: [] }
      base.defauts = { memberships: { droit_ventes: false, droit_banque: false } }
      const sauvegarde = {
        manifeste: { ...manifesteVide(), dossierId: DOSSIER, cabinetId: CABINET },
        contenu: {
          dossiers: [{ id: DOSSIER, nom: 'Cabinet Martin', cabinet_id: CABINET }],
          // Un accès qui porte ses droits, un qui ne les porte pas, un dont le droit est `undefined` (le JSON ne le dit pas).
          memberships: [
            acces('m1', { droit_ventes: true, droit_banque: true }),
            acces('m2'),
            acces('m3', { droit_ventes: undefined }),
          ],
        } as Record<string, Ligne[]>,
      }
      await restaurerSauvegarde(sauvegarde)
      expect(ecritures.filter((e) => e.table === 'memberships').map((e) => e.nb)).toEqual([1, 2])
      const caseDossier = prevue ? ['droit_dossier'] : []
      expect(envoyees.memberships.map((l) => Object.keys(l).sort())).toEqual([
        ['dossier_id', 'droit_banque', ...caseDossier, 'droit_ventes', 'id', 'user_id'],
        ['dossier_id', ...caseDossier, 'id', 'user_id'],
        ['dossier_id', ...caseDossier, 'id', 'user_id'],
      ])
      expect(droits(base.tables.memberships)).toEqual([['m1', true, true], ['m2', false, false], ['m3', false, false]])
      expect(base.tables.memberships.map((m) => m.droit_dossier)).toEqual(prevue ? [true, true, true] : [undefined, undefined, undefined])
      // La sauvegarde reçue n'a pas été modifiée.
      expect(Object.keys(sauvegarde.contenu.memberships[2])).toContain('droit_ventes')
      expect(sauvegarde.contenu.memberships.some((m) => 'droit_dossier' in m)).toBe(false)
      expect(await verifierRestauration(sauvegarde)).toEqual([])
    } finally {
      drapeauCaseDossier.prevue = true
    }
  })

  // LA DATE DE LA BASCULE (chantier EC-Q3, étape VF8b, qui la rend obligatoire dans `Dossier` : le type décrit la table).
  // Une sauvegarde faite avant la migration `reglage_des_ventes` ne la porte pas, et se restaure pourtant : la ligne du
  // dossier part sans elle, et la base la pose nulle — la colonne est un `timestamptz` sans `not null`, et la garde laisse
  // au super-administrateur qui restaure ce qu'il insère (sauvegardeVenteFacturee.test.ts). Celle qui la porte la rend telle.
  it('la date de la bascule : absente d’une sauvegarde d’avant, la ligne part sans elle et la base la pose nulle ; présente, telle', async () => {
    for (const depuis of [undefined, '2026-10-26T09:15:00+00:00']) {
      base.tables = { cabinets: [{ id: CABINET, nom: 'JD Consult' }], dossiers: [] }
      base.defauts = { dossiers: { ventes_par_les_factures_depuis: null } }
      for (const table of Object.keys(envoyees)) delete envoyees[table]
      const dossier: Ligne = { id: DOSSIER, nom: 'Cabinet Martin', cabinet_id: CABINET, ventes_par_les_factures: true }
      if (depuis !== undefined) dossier.ventes_par_les_factures_depuis = depuis
      const sauvegarde = {
        manifeste: { ...manifesteVide(), dossierId: DOSSIER, cabinetId: CABINET },
        contenu: { dossiers: [dossier] } as Record<string, Ligne[]>,
      }
      await restaurerSauvegarde(sauvegarde)
      expect(Object.keys(envoyees.dossiers[0]).includes('ventes_par_les_factures_depuis'), String(depuis)).toBe(depuis !== undefined)
      expect(base.tables.dossiers.map((d) => [d.ventes_par_les_factures, d.ventes_par_les_factures_depuis]), String(depuis))
        .toEqual([[true, depuis ?? null]])
      expect(await verifierRestauration(sauvegarde), String(depuis)).toEqual([])
    }
  })

  it('une sauvegarde lue par `select(\'*\')` part comme avant : des tranches de TAILLE_LOT_ECRITURE, ses lignes telles quelles', () => {
    const lignes = Array.from({ length: TAILLE_LOT_ECRITURE * 2 + 50 }, (_, i) => ({ id: `l${i}`, dossier_id: DOSSIER, montant: i }))
    const lots = lotsDEcriture(lignes)
    expect(lots.map((lot) => lot.length)).toEqual([TAILLE_LOT_ECRITURE, TAILLE_LOT_ECRITURE, 50])
    // Les mêmes objets, dans le même ordre : aucune copie, donc les mêmes requêtes qu'avant le correctif.
    expect(lots.flat().every((ligne, i) => ligne === lignes[i])).toBe(true)
  })

  it('range les formes dans l’ordre où elles paraissent, quel que soit l’ordre des clés, chacune en tranches, sans `undefined`', () => {
    const a1 = { id: 'a1', texte: 'x' }
    const b1 = { id: 'b1' }
    // Les mêmes colonnes dans un autre ordre : la même forme.
    const a2 = { texte: 'y', id: 'a2' }
    // `texte` n'y est pas nommé : la ligne part sans lui, la sauvegarde reçue le garde.
    const b2 = { id: 'b2', texte: undefined }
    const lots = lotsDEcriture([a1, b1, a2, b2])
    expect(lots.map((lot) => lot.map((l) => l.id))).toEqual([['a1', 'a2'], ['b1', 'b2']])
    expect(lots[1].map((l) => Object.keys(l))).toEqual([['id'], ['id']])
    expect(Object.keys(b2)).toEqual(['id', 'texte'])
    // Une forme plus nombreuse qu'une tranche se découpe, sans se mêler à une autre : 220 lignes `id` (la première
    // forme parue), puis 10 lignes `id, x` — une sur vingt-trois à partir de la deuxième.
    const nombreuses = Array.from({ length: TAILLE_LOT_ECRITURE + 30 }, (_, i) => (i % 23 === 1 ? { id: `c${i}`, x: 1 } : { id: `c${i}` }))
    expect(lotsDEcriture(nombreuses).map((lot) => [lot.length, ...new Set(lot.map((l) => Object.keys(l).join()))]))
      .toEqual([[TAILLE_LOT_ECRITURE, 'id'], [20, 'id'], [10, 'id,x']])
  })
})

// LES DROITS D'UN ACCÈS CLIENT (espace client, étape P1, 09/10/2026). Une sauvegarde faite avant la migration
// `droits_des_acces_clients` porte des accès sans leurs deux colonnes : la restauration les écrit tels quels, sans inventer
// de droit — la base leur donne sa valeur par défaut, faux (essai droitsAcces.sql, contrôle 1) — et la relecture ne les
// compte pas comme un écart. Une sauvegarde d'après garde les droits qu'elle porte : l'insertion est réservée au cabinet
// du dossier (`memberships_write`), le client ne s'y donne rien.
describe('restauration des accès clients et de leurs droits', () => {
  const accesDHier = { id: 'm1', user_id: 'u-client', dossier_id: DOSSIER, role: 'client', email: 'client@exemple.fr', created_at: '2026-09-01T08:00:00Z' }
  function sauvegardeDAcces(acces: Ligne[]) {
    return {
      manifeste: { ...manifesteVide(), dossierId: DOSSIER, cabinetId: CABINET },
      contenu: { dossiers: [{ id: DOSSIER, nom: 'Cabinet Martin', cabinet_id: CABINET }], memberships: acces } as Record<string, Ligne[]>,
    }
  }

  beforeEach(() => {
    base.tables = { cabinets: [{ id: CABINET, nom: 'JD Consult' }], dossiers: [] }
    // La valeur par défaut que la migration pose : faux.
    base.defauts = { memberships: { droit_ventes: false, droit_banque: false } }
  })

  it('une sauvegarde d’hier écrit ses accès sans inventer de droit : la base leur donne « faux », et la relecture n’y voit aucun écart', async () => {
    // L'état d'avant la case « Dossier » (B6a), forcé le temps du test : la ligne part telle quelle.
    drapeauCaseDossier.prevue = false
    try {
      const sauvegarde = sauvegardeDAcces([{ ...accesDHier }])
      const resultat = await restaurerSauvegarde(sauvegarde)
      expect(resultat.lignesParTable.memberships).toBe(1)
      expect(envoyees.memberships).toEqual([accesDHier])
      expect(base.tables.memberships).toEqual([{ ...accesDHier, droit_ventes: false, droit_banque: false }])
      expect(await verifierRestauration(sauvegarde)).toEqual([])
    } finally {
      drapeauCaseDossier.prevue = true
    }
  })

  // La case « Dossier » levée (B6a, 296 ; B6-Q8) : l'accès d'une sauvegarde d'avant elle garde tout le dossier, comme en base au
  // collage — la case seule part vraie, aucun autre droit n'est inventé, et la relecture n'y voit aucun écart.
  it('une sauvegarde d’hier, la case « Dossier » levée : l’accès part avec la case vraie, et rien d’autre', async () => {
    const sauvegarde = sauvegardeDAcces([{ ...accesDHier }])
    const resultat = await restaurerSauvegarde(sauvegarde)
    expect(resultat.lignesParTable.memberships).toBe(1)
    expect(envoyees.memberships).toEqual([{ ...accesDHier, droit_dossier: true }])
    expect(base.tables.memberships).toEqual([{ ...accesDHier, droit_dossier: true, droit_ventes: false, droit_banque: false }])
    expect(sauvegarde.contenu.memberships[0]).not.toHaveProperty('droit_dossier')
    expect(await verifierRestauration(sauvegarde)).toEqual([])
  })

  it('une sauvegarde d’aujourd’hui garde les droits qu’elle porte', async () => {
    const sauvegarde = sauvegardeDAcces([
      { ...accesDHier, droit_ventes: true, droit_banque: false },
      { ...accesDHier, id: 'm2', user_id: 'u-secretariat', email: null, droit_ventes: false, droit_banque: true },
    ])
    await restaurerSauvegarde(sauvegarde)
    expect(base.tables.memberships.map((m) => [m.id, m.droit_ventes, m.droit_banque])).toEqual([
      ['m1', true, false],
      ['m2', false, true],
    ])
    expect(await verifierRestauration(sauvegarde)).toEqual([])
  })
})

// LE PLAN COMPTABLE D'UN DOSSIER (ligne 43, étape PC1). Le plan suit son dossier dans la sauvegarde ; le catalogue des
// rôles, posé par migration dans toute base, n'y est pas, et la restauration lit dans la base d'arrivée chaque rôle que le
// plan désigne avant d'écrire la première ligne (point NON VÉRIFIÉ 7 de la conception). En base, l'insertion attend la
// policy de l'étape PC4 : à PC1 aucune policy n'écrit le plan, donc aucun dossier n'en a de ligne, ni aucune sauvegarde.
describe('restauration du plan comptable d’un dossier', () => {
  const catalogue: Ligne[] = [
    { role: 'banque', racines: ['512'], compte_defaut: '512000', libelle_defaut: 'Banque', prefixe_auxiliaire_defaut: null, ordre: 10 },
    { role: 'fournisseurs', racines: ['401'], compte_defaut: '401000', libelle_defaut: 'Fournisseurs', prefixe_auxiliaire_defaut: 'F', ordre: 100 },
  ]
  const plan: Ligne[] = [
    { dossier_id: DOSSIER, role: 'fournisseurs', compte: '401100', libelle: null, prefixe_auxiliaire: 'FO', origine: 'dossier' },
    { dossier_id: DOSSIER, role: 'banque', compte: '512100', libelle: null, prefixe_auxiliaire: null, origine: 'dossier' },
  ]
  const copie = (lignes: Ligne[]) => lignes.map((l) => ({ ...l }))
  function baseDArrivee() {
    base.tables = { cabinets: [{ id: CABINET, nom: 'JD Consult' }], dossiers: [], roles_comptables: copie(catalogue) }
  }

  it('exporte le plan avec son dossier, sans le catalogue, et le réécrit juste après le dossier, avant ses écritures', async () => {
    base.tables.roles_comptables = copie(catalogue)
    base.tables.plan_comptable_dossier = copie(plan)
    base.tables.ecritures_brouillon = [{ id: 'e1', dossier_id: DOSSIER, compte: '512100', sens: 'debit', montant: 10 }]
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')

    expect(sauvegarde.contenu.plan_comptable_dossier).toHaveLength(2)
    expect(sauvegarde.contenu.roles_comptables).toBeUndefined()
    // Lu trié sur sa clé entière : le dossier, puis le rôle.
    expect(journal.find((j) => j.table === 'plan_comptable_dossier')?.tri).toEqual(['dossier_id', 'role'])
    expect(sauvegarde.manifeste.referencesExternes).toContainEqual(
      { table: 'plan_comptable_dossier', colonne: 'role', parent: 'roles_comptables', valeurs: ['banque', 'fournisseurs'] },
    )

    baseDArrivee()
    const resultat = await restaurerSauvegarde(sauvegarde)
    expect(resultat.lignesParTable.plan_comptable_dossier).toBe(2)
    const tables = ecritures.filter((e) => e.action === 'insert').map((e) => e.table)
    expect(tables.indexOf('plan_comptable_dossier')).toBe(tables.indexOf('dossiers') + 1)
    expect(tables.indexOf('ecritures_brouillon')).toBeGreaterThan(tables.indexOf('plan_comptable_dossier'))
    // Le catalogue de la base d'arrivée n'est ni réécrit ni complété.
    expect(tables).not.toContain('roles_comptables')
    expect(await verifierRestauration(sauvegarde)).toEqual([])
  })

  it('refuse, avant d’écrire, un plan qui désigne un rôle que la base d’arrivée ne connaît pas', async () => {
    // Une sauvegarde faite dans une base plus récente que celle où on la restaure : la clé étrangère refuserait la ligne au
    // milieu de la restauration ; la lecture préalable le dit avant la première écriture.
    const role = { role: 'role_d_une_base_plus_recente', racines: ['512'], compte_defaut: '512900', libelle_defaut: 'Essai', prefixe_auxiliaire_defaut: null, ordre: 999 }
    base.tables.roles_comptables = [...copie(catalogue), role]
    base.tables.plan_comptable_dossier = [...copie(plan),
      { dossier_id: DOSSIER, role: role.role, compte: '512900', libelle: null, prefixe_auxiliaire: null, origine: 'dossier' }]
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')

    baseDArrivee()
    await expect(restaurerSauvegarde(sauvegarde)).rejects.toThrow(
      /roles_comptables « role_d_une_base_plus_recente » doit exister dans la base d'arrivée \(pointé par plan_comptable_dossier\.role\)/,
    )
    expect(ecritures).toEqual([])
  })
})

// L'EMPREINTE DU TEXTE LU (défaut relevé à l'étape e5b1, corrigé le 11/10/2026). `piece_textes_ocr.texte_md5` est une
// colonne GÉNÉRÉE : la base la calcule, et refuse toute insertion qui la nomme (428C9). La sauvegarde la lit avec le reste
// de la ligne ; la restauration l'envoie sans elle, et la base la recalcule du texte restauré. Jusque-là, toute
// restauration d'un dossier qui avait un texte lu s'arrêtait sur cette table, le reste du dossier déjà écrit.
describe('restauration d’un dossier qui a des textes lus', () => {
  // L'expression de la migration 20260919142532, transcrite : `trim` n'ôte que les espaces, `\s` les blancs.
  const empreinte = (ligne: Ligne) => createHash('md5')
    .update(String(ligne.texte).replace(/^ +| +$/g, '').replace(/[ \t\n\r\f\v]+/g, ' ')).digest('hex')
  const baseDArrivee = () => { base.tables = { cabinets: [{ id: CABINET, nom: 'JD Consult' }], dossiers: [] } }

  beforeEach(() => {
    base.generees = { piece_textes_ocr: { texte_md5: empreinte } }
    base.tables.pieces = [{ id: 'p1', dossier_id: DOSSIER }, { id: 'p2', dossier_id: DOSSIER }]
    base.tables.documents_divers = [{ id: 'doc1', dossier_id: DOSSIER }]
    // Écrits avec l'empreinte que la base a calculée, comme en production.
    base.tables.piece_textes_ocr = [
      { id: 't1', dossier_id: DOSSIER, piece_id: 'p1', document_id: null, texte: 'Texte fictif, total 120,00' },
      // Le même aux blancs près : la même empreinte — deux exports d'un même document.
      { id: 't2', dossier_id: DOSSIER, piece_id: 'p2', document_id: null, texte: '  Texte   fictif,\ntotal 120,00  ' },
      { id: 't3', dossier_id: DOSSIER, piece_id: null, document_id: 'doc1', texte: 'Relevé fictif' },
    ].map((l) => ({ ...l, texte_md5: empreinte(l) }))
  })

  it('la ligne part SANS l’empreinte, la base la recalcule, égale à la source, et la relecture ne voit aucun écart', async () => {
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    const source = sauvegarde.contenu.piece_textes_ocr.map((l) => ({ ...l }))
    expect(source.map((l) => l.texte_md5)).toEqual([source[0].texte_md5, source[0].texte_md5, empreinte(source[2])])
    baseDArrivee()

    const resultat = await restaurerSauvegarde(sauvegarde)
    expect(resultat.lignesParTable.piece_textes_ocr).toBe(3)
    // Ce qui est ENVOYÉ : chaque ligne sans la colonne, tout le reste tel que lu.
    expect(envoyees.piece_textes_ocr).toEqual(source.map(({ texte_md5: _empreinte, ...reste }) => reste))
    expect(envoyees.piece_textes_ocr.some((l) => 'texte_md5' in l)).toBe(false)
    // Ce qui est ÉCRIT : l'empreinte que la base vient de calculer, celle de la source.
    expect(base.tables.piece_textes_ocr).toEqual(source)
    // La sauvegarde reçue la porte encore.
    expect(sauvegarde.contenu.piece_textes_ocr).toEqual(source)
    expect(await verifierRestauration(sauvegarde)).toEqual([])
  })

  it('le faux client refuse comme la base : un lot dont une seule ligne nomme l’empreinte, même NULL', async () => {
    // Sans ce refus, le test précédent passerait aussi sur une restauration qui écrirait la colonne.
    const lignes = base.tables.piece_textes_ocr.map(({ texte_md5: _empreinte, ...reste }) => reste)
    const { error } = await ecrivain('piece_textes_ocr').insert([...lignes.slice(0, 2), { ...lignes[2], texte_md5: null }])
    expect(error).toEqual({ code: '428C9', message: 'cannot insert a non-DEFAULT value into column "texte_md5"' })
    expect(ecritures).toEqual([])
  })

  it('une sauvegarde téléchargée avant le correctif se restaure telle quelle : le retrait se fait à l’écriture', async () => {
    // Les sauvegardes déjà téléchargées portent l'empreinte, comme celles d'aujourd'hui : rien n'est à réécrire.
    const sauvegarde = JSON.parse(JSON.stringify(await exporterDossier(DOSSIER, 'chef_ou_super_administrateur'))) as Awaited<ReturnType<typeof exporterDossier>>
    baseDArrivee()
    await restaurerSauvegarde(sauvegarde)
    expect(base.tables.piece_textes_ocr.map((l) => l.texte_md5)).toEqual(sauvegarde.contenu.piece_textes_ocr.map((l) => l.texte_md5))
    expect(await verifierRestauration(sauvegarde)).toEqual([])
  })
})

// LE LOGO DES FACTURES DANS LA SAUVEGARDE (étape A5c2b ; décision du cabinet A5C-Q5). La sauvegarde porte le fichier de chaque
// logo que les versions des paramètres désignent, relu dans le seau et vérifié ; ce qu'elle n'a pas pu lire, elle le dit sans
// échouer. La restauration redépose les fichiers APRÈS toutes les lignes, au chemin que la version désigne, sans écraser, et
// dit chacun au bilan ; la relecture compte un fichier qui n'est pas revenu. Le seau : le vrai SDK devant un faux `fetch`.
describe('le logo des factures dans la sauvegarde (format 2)', () => {
  const DL = 'a5c00000-0000-4000-8000-0000000000d1'
  let OA: Uint8Array<ArrayBuffer>
  let OB: Uint8Array<ArrayBuffer>
  let HA: string
  let HB: string
  let CA: string
  let CB: string

  beforeAll(async () => {
    OA = logoDe(1)
    OB = logoDe(2)
    HA = await empreinteDe(OA)
    HB = await empreinteDe(OB)
    CA = cheminDuLogo(DL, HA, 'image/png')
    CB = cheminDuLogo(DL, HB, 'image/png')
  })

  // Quatre versions : aucun logo, le logo A posé, changé pour B, puis A de nouveau — deux fichiers distincts.
  const versions = (): Ligne[] => [
    { id: 'v1', dossier_id: DL, logo_chemin: null, logo_sha256: null, remplace_id: null },
    { id: 'v2', dossier_id: DL, logo_chemin: CA, logo_sha256: HA, remplace_id: 'v1' },
    { id: 'v3', dossier_id: DL, logo_chemin: CB, logo_sha256: HB, remplace_id: 'v2' },
    { id: 'v4', dossier_id: DL, logo_chemin: CA, logo_sha256: HA, remplace_id: 'v3' },
  ]
  function semer() {
    base.tables = { dossiers: [{ id: DL, nom: 'Atelier fictif', cabinet_id: CABINET }], parametres_facturation: versions() }
    seau.seau.set(CA, new Blob([OA]))
    seau.seau.set(CB, new Blob([OB]))
  }
  // La base d'arrivée : le cabinet, aucun dossier, un seau vide.
  function baseDArrivee() {
    base.tables = { cabinets: [{ id: CABINET, nom: 'Cabinet fictif' }], dossiers: [] }
    seau.reinitialiser()
  }
  const depots = () => seau.envois.filter((e) => e.methode === 'POST')
  const octetsDuSeau = async (chemin: string) => new Uint8Array(await (seau.seau.get(chemin) as Blob).arrayBuffer())

  describe('la sauvegarde', () => {
    it('porte chaque logo désigné, une fois, vérifié ; le manifeste les annonce ; rien n’est déposé', async () => {
      semer()
      const s = await exporterDossier(DL, 'chef_ou_super_administrateur')
      expect(s.manifeste.version).toBe(2)
      const attendus = [
        { seau: 'ventes', chemin: CA, empreinte: HA, type: 'image/png', octets: OA.length, base64: enBase64(OA) },
        { seau: 'ventes', chemin: CB, empreinte: HB, type: 'image/png', octets: OB.length, base64: enBase64(OB) },
      ].sort((a, b) => (a.chemin < b.chemin ? -1 : 1))
      expect(s.fichiers).toEqual(attendus)
      expect(s.manifeste.logos).toEqual({ inclus: attendus.map(({ seau: _s, base64: _b, ...l }) => l), manquants: [] })
      // Une lecture par fichier distinct, aucun dépôt.
      expect(seau.envois.map((e) => [e.methode, e.chemin])).toEqual(attendus.map((f) => ['GET', f.chemin]))
      // Les lignes, elles, sont toutes là.
      expect(s.contenu.parametres_facturation).toHaveLength(4)
    })

    it('un dossier sans logo : aucune lecture du seau, des listes vides', async () => {
      semer()
      base.tables.parametres_facturation = [versions()[0]]
      const s = await exporterDossier(DL, 'chef_ou_super_administrateur')
      expect(s.fichiers).toEqual([])
      expect(s.manifeste.logos).toEqual({ inclus: [], manquants: [] })
      expect(seau.envois).toEqual([])
    })

    it('un logo absent du seau : la sauvegarde est faite, et son manifeste le nomme avec sa raison', async () => {
      semer()
      seau.seau.delete(CB)
      const s = await exporterDossier(DL, 'chef_ou_super_administrateur')
      expect(s.fichiers?.map((f) => f.chemin)).toEqual([CA])
      expect(s.manifeste.logos?.manquants).toEqual([{ chemin: CB, empreinte: HB, raison: 'absent', explication: explicationDuManque({ etat: 'absent' }) }])
      expect(s.contenu.parametres_facturation).toHaveLength(4)
    })

    it.each([
      ['d’une autre empreinte', () => { seau.seau.set(CB, new Blob([logoDe(9)])) }, 'autre_empreinte'],
      ['vide, donc illisible', () => { seau.seau.set(CB, new Blob([])) }, 'illisible'],
    ])('un fichier %s : nommé, jamais porté', async (_quoi, preparer, raison) => {
      semer()
      preparer()
      const s = await exporterDossier(DL, 'chef_ou_super_administrateur')
      expect(s.fichiers?.map((f) => f.chemin)).toEqual([CA])
      expect(s.manifeste.logos?.manquants.map((m) => [m.chemin, m.raison])).toEqual([[CB, raison]])
    })

    it('le stockage qui refuse de rendre les fichiers : chacun nommé, avec le motif du stockage', async () => {
      semer()
      seau.reponseLecture = () => Response.json({ statusCode: '500', error: 'internal', message: 'panne du stockage' }, { status: 500 })
      const s = await exporterDossier(DL, 'chef_ou_super_administrateur')
      expect(s.fichiers).toEqual([])
      expect(s.manifeste.logos?.manquants.map((m) => m.raison)).toEqual(['refuse', 'refuse'])
      expect(s.manifeste.logos?.manquants[0].explication).toMatch(/\(panne du stockage\)/)
    })
  })

  describe('la restauration', () => {
    it('aller-retour : les fichiers reviennent au chemin de leur version, APRÈS toutes les lignes, sans écrasement ; la relecture le prouve', async () => {
      semer()
      const s = await exporterDossier(DL, 'chef_ou_super_administrateur')
      baseDArrivee()
      // Le nombre de lignes écrites au moment de chaque dépôt : toutes, déjà.
      const lignesAuDepot: number[] = []
      const pousser = seau.envois.push
      seau.envois.push = function (...e) {
        if (e.some((x) => x.methode === 'POST')) lignesAuDepot.push(ecritures.length)
        return pousser.apply(this, e)
      }
      let r
      try {
        r = await restaurerSauvegarde(s)
      } finally {
        seau.envois.push = pousser
      }
      expect(depots().map((d) => [d.chemin, d.type, d.upsert])).toEqual(
        [CA, CB].sort().map((c) => [c, 'image/png', 'false']),
      )
      expect(lignesAuDepot).toHaveLength(2)
      expect(lignesAuDepot.every((n) => n === ecritures.length)).toBe(true)
      expect(ecritures.map((e) => e.table)).toContain('parametres_facturation')
      expect(await octetsDuSeau(CA)).toEqual(OA)
      expect(await octetsDuSeau(CB)).toEqual(OB)
      expect(r.logos.map((l) => [l.chemin, l.issue])).toEqual([CA, CB].sort().map((c) => [c, 'redepose']))
      expect(await verifierRestauration(s)).toEqual([])
    })

    it('un fichier déjà dans le seau, de la même empreinte : relu, vérifié — pas un échec, et rien d’écrasé', async () => {
      semer()
      const s = await exporterDossier(DL, 'chef_ou_super_administrateur')
      baseDArrivee()
      seau.seau.set(CA, new Blob([OA]))
      const r = await restaurerSauvegarde(s)
      expect(r.logos.find((l) => l.chemin === CA)?.issue).toBe('deja_la')
      expect(r.logos.find((l) => l.chemin === CB)?.issue).toBe('redepose')
      expect(await verifierRestauration(s)).toEqual([])
    })

    it('un autre fichier sous le même nom : non redéposé, dit, la restauration va au bout, et la relecture compte l’écart', async () => {
      semer()
      const s = await exporterDossier(DL, 'chef_ou_super_administrateur')
      baseDArrivee()
      seau.seau.set(CA, new Blob([logoDe(9)]))
      const r = await restaurerSauvegarde(s)
      const a = r.logos.find((l) => l.chemin === CA)
      expect(a?.issue).toBe('non_redepose')
      expect(a?.explication).toMatch(/^Le dépôt a échoué : Un fichier de ce nom est déjà dans l’espace du dossier, mais ce n’est pas ce logo/)
      expect(base.tables.parametres_facturation).toHaveLength(4)
      expect(await octetsDuSeau(CA)).toEqual(logoDe(9))
      expect(await verifierRestauration(s)).toEqual([{ table: 'ventes', motif: 'fichier_absent', identite: CA }])
    })

    it('un dépôt que le stockage refuse : dit au bilan sous ses mots, les lignes restent écrites', async () => {
      semer()
      const s = await exporterDossier(DL, 'chef_ou_super_administrateur')
      baseDArrivee()
      seau.reponseDepot = () => Response.json({ statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' }, { status: 403 })
      const r = await restaurerSauvegarde(s)
      expect(r.logos.map((l) => l.issue)).toEqual(['non_redepose', 'non_redepose'])
      expect(r.logos[0].explication).toMatch(/^Le dépôt a échoué : new row violates row-level security policy\. La version restaurée le désigne/)
      expect(r.lignesParTable.parametres_facturation).toBe(4)
    })

    it('des octets abîmés dans le fichier de sauvegarde : jamais déposés, dits, et comptés à la relecture', async () => {
      semer()
      const s = await exporterDossier(DL, 'chef_ou_super_administrateur')
      const abime = s.fichiers?.find((f) => f.chemin === CA)
      if (!abime) throw new Error('attendu : le fichier A')
      abime.base64 = enBase64(OB)
      baseDArrivee()
      const r = await restaurerSauvegarde(s)
      expect(depots().map((d) => d.chemin)).toEqual([CB])
      expect(r.logos.find((l) => l.chemin === CA)?.explication).toMatch(/n’ont pas l’empreinte que la version désigne/)
      expect(await verifierRestauration(s)).toEqual([{ table: 'ventes', motif: 'fichier_absent', identite: CA }])
    })

    it('un fichier qu’aucune version de la sauvegarde ne désigne — un autre dossier — n’est jamais déposé', async () => {
      semer()
      const s = await exporterDossier(DL, 'chef_ou_super_administrateur')
      const autre = 'a5c00000-0000-4000-8000-0000000000d2'
      const intrus = { ...(s.fichiers ?? [])[0], chemin: cheminDuLogo(autre, (s.fichiers ?? [])[0].empreinte, 'image/png') }
      s.fichiers = [...(s.fichiers ?? []), intrus]
      baseDArrivee()
      const r = await restaurerSauvegarde(s)
      expect(depots().map((d) => d.chemin).some((c) => c.startsWith(autre))).toBe(false)
      expect(r.logos.find((l) => l.chemin === intrus.chemin)?.issue).toBe('non_redepose')
    })

    it('une sauvegarde au format 1 se restaure toujours : sans fichier, chaque logo désigné dit à redéposer', async () => {
      semer()
      const s = await exporterDossier(DL, 'chef_ou_super_administrateur')
      const { logos: _logos, ...manifeste } = s.manifeste
      const ancienne = { manifeste: { ...manifeste, version: 1 }, contenu: s.contenu }
      baseDArrivee()
      const r = await restaurerSauvegarde(ancienne)
      expect(depots()).toEqual([])
      expect(r.lignesParTable.parametres_facturation).toBe(4)
      expect(r.logos.map((l) => l.issue)).toEqual(['absent_de_la_sauvegarde', 'absent_de_la_sauvegarde'])
      expect(r.logos[0].explication).toMatch(/^Une sauvegarde au format 1 ne porte aucun fichier\. La version restaurée le désigne/)
      // Ce qu'elle ne portait pas n'est pas un écart : la relecture ne peut pas trouver ce qu'elle n'a pas reçu.
      expect(await verifierRestauration(ancienne)).toEqual([])
    })

    it('un logo que la sauvegarde ne portait pas : le bilan redit sa raison, et rien n’est déposé pour lui', async () => {
      semer()
      seau.seau.delete(CB)
      const s = await exporterDossier(DL, 'chef_ou_super_administrateur')
      baseDArrivee()
      const r = await restaurerSauvegarde(s)
      expect(depots().map((d) => d.chemin)).toEqual([CA])
      const b = r.logos.find((l) => l.chemin === CB)
      expect(b?.issue).toBe('absent_de_la_sauvegarde')
      expect(b?.explication.startsWith(explicationDuManque({ etat: 'absent' }))).toBe(true)
      expect(await verifierRestauration(s)).toEqual([])
    })

    it('une restauration refusée ne dépose rien', async () => {
      semer()
      const s = await exporterDossier(DL, 'chef_ou_super_administrateur')
      seau.envois.length = 0
      // Le dossier existe encore : la restauration n'écrase jamais.
      await expect(restaurerSauvegarde(s)).rejects.toThrow(/existe déjà/)
      expect(depots()).toEqual([])
      expect(ecritures).toEqual([])
    })
  })
})

function manifesteVide() {
  return {
    version: VERSION_SAUVEGARDE,
    dossierId: '',
    dossierNom: '',
    cabinetId: '',
    faiteLe: '2026-09-18T12:00:00.000Z',
    lignesParTable: {},
    comptes: { obligatoires: [], facultatifs: [] },
    referencesExternes: [],
    liensPerdus: [],
    horsPerimetre: [],
  }
}

describe('Filet du 01/01/2027 — la restauration d’une table partagée, la relecture d’une création incertaine', () => {
  function baseVide() {
    base.tables = { cabinets: [{ id: CABINET, nom: 'JD Consult' }], dossiers: [] }
  }

  // filet-sauvegarde-donnees#1 : la commune déjà en base se garde, la catégorie propre au dossier s'écrit, et la pièce qui la
  // cite aussi.
  it('écrit la catégorie propre au dossier à côté de la commune conservée', async () => {
    base.tables.categories = [{ id: 'c1', dossier_id: null, nom: 'Honoraires' }, { id: 'c2', dossier_id: DOSSIER, nom: 'Locale' }]
    base.tables.pieces = [{ id: 'p1', dossier_id: DOSSIER, categorie_id: 'c1' }, { id: 'p2', dossier_id: DOSSIER, categorie_id: 'c2' }]
    const sauvegarde = await exporterDossier(DOSSIER, 'chef_ou_super_administrateur')
    baseVide()
    base.tables.categories = [{ id: 'c1', dossier_id: null, nom: 'Honoraires' }]
    const resultat = await restaurerSauvegarde(sauvegarde)
    expect(resultat.partageesConservees).toBe(1)
    expect(resultat.lignesParTable.categories).toBe(1)
    expect(resultat.lignesParTable.pieces).toBe(2)
    expect(base.tables.categories.map((c) => String(c.id)).sort()).toEqual(['c1', 'c2'])
    expect(await verifierRestauration(sauvegarde)).toEqual([])
  })

  // filet-sauvegarde-donnees#2 : seule une réponse revenue tranche ; une erreur lève, jamais « absent ».
  it('dossierEnBase dit présent, absent, et lève sur une relecture coupée', async () => {
    expect(await dossierEnBase(DOSSIER)).toBe(true)
    expect(await dossierEnBase('d-inconnu')).toBe(false)
    base.erreurParTable.dossiers = { message: 'TypeError: Failed to fetch', details: '', hint: '', code: '' } as unknown as Error
    await expect(dossierEnBase(DOSSIER)).rejects.toMatchObject({ message: 'TypeError: Failed to fetch' })
  })
})
