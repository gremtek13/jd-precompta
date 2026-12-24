import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  PREMIERE_ANNEE_MAXIMALE, PREMIERE_ANNEE_MINIMALE, PREMIERE_ANNEE_TENUE_PREVUE,
  exerciceProposeALaReprise, exercicesProposesALaReprise, exerciceReclame, lireLaPremiereAnneeTenue, lireLaSaisieDeLaPremiereAnnee, premiereAnneeALaCreation, premiereAnneeProposeeLe, premiereAnneeTenueDe,
} from './premiereAnneeTenue'

// NEUF3-Q3 (A) : LA PREMIÈRE ANNÉE TENUE D'UN DOSSIER. La règle (nulle, tout se réclame ; sinon, un exercice antérieur ne se
// réclame plus), la lecture d'une ligne de dossier et d'une saisie, l'année posée à la création au jour de Paris, et la borne
// confrontée au texte de la migration `premiere_annee_tenue`, à son retour et à son essai ; le drapeau suit l'export. Données FICTIVES.

function leFichier(motif: RegExp, dossiers: readonly string[]): string {
  const trouves: string[] = []
  for (const dossier of dossiers) {
    const chemin = new URL(dossier, import.meta.url).pathname
    if (!existsSync(chemin)) continue
    for (const nom of readdirSync(chemin)) if (motif.test(nom)) trouves.push(chemin + nom)
  }
  expect(trouves, String(motif)).toHaveLength(1)
  return readFileSync(trouves[0], 'utf8')
}

const MIGRATION = leFichier(/^\d{14}_premiere_annee_tenue\.sql$/, ['../../supabase/preparees/', '../../supabase/schema/'])
const RETOUR = leFichier(/^\d{14}_retour_premiere_annee_tenue\.sql$/, ['../../supabase/preparees/retour/'])
const ESSAI = readFileSync(new URL('../../supabase/essais/premiereAnneeTenue.sql', import.meta.url), 'utf8')
const EXPORTEE = readdirSync(new URL('../../supabase/schema/', import.meta.url).pathname)
  .some((f) => /^\d{14}_premiere_annee_tenue\.sql$/.test(f))
const lireLaSource = (chemin: string) => readFileSync(new URL(chemin, import.meta.url), 'utf8')
// La définition que le catalogue rend de la contrainte, que la garde de fin, le retour et l'essai attendent au caractère près.
const DEFINITION = `CHECK (((premiere_annee_tenue >= ${PREMIERE_ANNEE_MINIMALE}) AND (premiere_annee_tenue <= ${PREMIERE_ANNEE_MAXIMALE})))`
// Les deux policies d'écriture que l'en-tête de la migration décrit, telles que sa garde de tête et l'essai les relisent.
const POLICIES = 'dossiers_update w admin_du_dossier(id) admin_du_dossier(id) ; dossiers_write a - est_chef_du_cabinet(cabinet_id)'
// Le corps de `tenir_la_version()` qui fait avancer `updated_at` à toute mise à jour (VERS-Q1).
const CORPS_DE_LA_VERSION = 'cc526ba4faec732cbf77debf0bc2f359'

describe('exerciceReclame', () => {
  it('une première année non dite : tout se réclame, comme hier', () => {
    for (const annee of [1999, 2024, 2025, 2026, 2027]) expect(exerciceReclame(annee, null), String(annee)).toBe(true)
  })

  it('une première année dite : un exercice antérieur ne se réclame plus, celui de l’année et les suivants si', () => {
    expect(exerciceReclame(2025, 2026)).toBe(false)
    expect(exerciceReclame(2024, 2026)).toBe(false)
    expect(exerciceReclame(2026, 2026)).toBe(true)
    expect(exerciceReclame(2027, 2026)).toBe(true)
  })

  it('une valeur qui n’est pas une année entière se lit « non dite » : l’échec tombe du côté qui demande un document de trop', () => {
    expect(exerciceReclame(2025, Number.NaN)).toBe(true)
    expect(exerciceReclame(2025, 2026.5)).toBe(true)
    expect(exerciceReclame(2025, Number.POSITIVE_INFINITY)).toBe(true)
    // Une colonne absente d'une lecture (`undefined`) n'est pas une année non plus.
    expect(exerciceReclame(2025, undefined as unknown as number | null)).toBe(true)
  })
})

describe('premiereAnneeTenueDe', () => {
  it('lit l’entier que la base garde', () => {
    expect(premiereAnneeTenueDe({ premiere_annee_tenue: 2026 })).toBe(2026)
    expect(premiereAnneeTenueDe({ premiere_annee_tenue: PREMIERE_ANNEE_MINIMALE })).toBe(PREMIERE_ANNEE_MINIMALE)
    expect(premiereAnneeTenueDe({ premiere_annee_tenue: PREMIERE_ANNEE_MAXIMALE })).toBe(PREMIERE_ANNEE_MAXIMALE)
  })

  it('une colonne nulle, absente de la lecture ou une ligne absente se lit « non dite », jamais devinée', () => {
    expect(premiereAnneeTenueDe({ premiere_annee_tenue: null })).toBeNull()
    expect(premiereAnneeTenueDe({})).toBeNull()
    expect(premiereAnneeTenueDe(null)).toBeNull()
    expect(premiereAnneeTenueDe(undefined)).toBeNull()
  })

  it('ce que la contrainte de la base refuserait n’est pas une année : « non dite »', () => {
    expect(premiereAnneeTenueDe({ premiere_annee_tenue: PREMIERE_ANNEE_MINIMALE - 1 })).toBeNull()
    expect(premiereAnneeTenueDe({ premiere_annee_tenue: PREMIERE_ANNEE_MAXIMALE + 1 })).toBeNull()
    expect(premiereAnneeTenueDe({ premiere_annee_tenue: 2026.5 })).toBeNull()
    expect(premiereAnneeTenueDe({ premiere_annee_tenue: '2026' as unknown as number })).toBeNull()
  })
})

describe('lireLaSaisieDeLaPremiereAnnee', () => {
  it('une saisie vide dit « non dite », espaces compris', () => {
    expect(lireLaSaisieDeLaPremiereAnnee('')).toEqual({ etat: 'non_dite' })
    expect(lireLaSaisieDeLaPremiereAnnee('   ')).toEqual({ etat: 'non_dite' })
  })

  it('quatre chiffres entre les bornes : une année, les bornes comprises, les espaces autour retirés', () => {
    expect(lireLaSaisieDeLaPremiereAnnee('2026')).toEqual({ etat: 'dite', annee: 2026 })
    expect(lireLaSaisieDeLaPremiereAnnee(' 2026 ')).toEqual({ etat: 'dite', annee: 2026 })
    expect(lireLaSaisieDeLaPremiereAnnee(String(PREMIERE_ANNEE_MINIMALE))).toEqual({ etat: 'dite', annee: PREMIERE_ANNEE_MINIMALE })
    expect(lireLaSaisieDeLaPremiereAnnee(String(PREMIERE_ANNEE_MAXIMALE))).toEqual({ etat: 'dite', annee: PREMIERE_ANNEE_MAXIMALE })
  })

  it('hors des bornes : refusée, aux mots de la borne que la base redit', () => {
    for (const saisie of ['1999', '2101', '0000', '9999']) {
      const lecture = lireLaSaisieDeLaPremiereAnnee(saisie)
      expect(lecture.etat, saisie).toBe('refusee')
      if (lecture.etat === 'refusee') {
        expect(lecture.motif, saisie).toContain(String(PREMIERE_ANNEE_MINIMALE))
        expect(lecture.motif, saisie).toContain(String(PREMIERE_ANNEE_MAXIMALE))
      }
    }
  })

  it('ce qui n’est pas quatre chiffres se refuse, jamais corrigé : deux chiffres, cinq, une décimale, un signe, des lettres', () => {
    for (const saisie of ['26', '20266', '2026.0', '2026,0', '+2026', '-2026', 'deux mille vingt-six', '20 26', '٢٠٢٦']) {
      const lecture = lireLaSaisieDeLaPremiereAnnee(saisie)
      expect(lecture.etat, saisie).toBe('refusee')
      if (lecture.etat === 'refusee') expect(lecture.motif, saisie).toContain('quatre chiffres')
    }
  })
})

// PREMIERE-ANNEE-JANV-Q1 (B), préparée derrière son drapeau baissé : le jour de Paris DONNÉ, jamais lu ici.
describe('premiereAnneeProposeeLe', () => {
  it('en janvier, l’année précédente ; du 1er février au 31 décembre, l’année en cours', () => {
    expect(premiereAnneeProposeeLe('2027-01-01')).toBe(2026)
    expect(premiereAnneeProposeeLe('2027-01-31')).toBe(2026)
    expect(premiereAnneeProposeeLe('2027-02-01')).toBe(2027)
    expect(premiereAnneeProposeeLe('2026-12-31')).toBe(2026)
    expect(premiereAnneeProposeeLe('2027-06-15')).toBe(2027)
  })
})

describe('premiereAnneeALaCreation', () => {
  afterEach(() => { vi.useRealTimers() })

  // Le jour de Paris, jamais l'instant UTC : un dossier créé à 00 h 30 le 1er janvier à Paris est de l'année qui commence, alors
  // que l'instant, lu en UTC, est encore le 31 décembre. Seule l'horloge `Date` est simulée (`toFake`), les délais restent réels.
  it('à la Saint-Sylvestre, avant minuit à Paris : l’année qui finit ; après minuit à Paris : l’année qui commence', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-31T22:30:00Z')) // 23 h 30 à Paris
    expect(premiereAnneeALaCreation()).toBe(2026)
    vi.setSystemTime(new Date('2026-12-31T23:30:00Z')) // 00 h 30 le 1er janvier 2027 à Paris
    expect(premiereAnneeALaCreation()).toBe(2027)
  })

  it('un jour ordinaire, hiver comme été', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-03T09:00:00Z'))
    expect(premiereAnneeALaCreation()).toBe(2026)
    vi.setSystemTime(new Date('2027-06-15T10:00:00Z'))
    expect(premiereAnneeALaCreation()).toBe(2027)
  })

  it('l’année posée est toujours une année que la contrainte de la base accepte', () => {
    expect(premiereAnneeTenueDe({ premiere_annee_tenue: premiereAnneeALaCreation() })).toBe(premiereAnneeALaCreation())
  })
})

describe('les écrans du client (NEUF3Q3-Q1 (A))', () => {
  it('l’accueil et « Mes pièces » passent à la règle l’année du dossier affiché, sous le drapeau, jamais un nul en dur', () => {
    for (const fichier of ['../pages/ClientHome.tsx', '../pages/ClientUpload.tsx']) {
      const source = lireLaSource(fichier)
      expect(source, fichier).toContain('PREMIERE_ANNEE_TENUE_PREVUE')
      expect(source, fichier).not.toContain('PREMIERE_ANNEE_TENUE_DES_ECRANS_DU_CLIENT')
      expect(source, fichier).toMatch(/exercicesAReclamer\([^)]*premiereAnneeTenue\)/)
    }
  })

  it('« Mes pièces » nomme la colonne seule, dans une lecture à part, jamais un select(\'*\') neuf', () => {
    expect(lireLaSource('../pages/ClientUpload.tsx')).toContain(".select('premiere_annee_tenue')")
  })
})

describe('lireLaPremiereAnneeTenue : la lecture dédiée d’« Mes pièces »', () => {
  it('rend l’entier que la base garde', async () => {
    expect(await lireLaPremiereAnneeTenue(Promise.resolve({ data: { premiere_annee_tenue: 2026 }, error: null }))).toBe(2026)
  })

  it('une année nulle, une ligne absente ou une colonne non lue se lisent « non dite »', async () => {
    expect(await lireLaPremiereAnneeTenue(Promise.resolve({ data: { premiere_annee_tenue: null }, error: null }))).toBeNull()
    expect(await lireLaPremiereAnneeTenue(Promise.resolve({ data: null, error: null }))).toBeNull()
    expect(await lireLaPremiereAnneeTenue(Promise.resolve({ data: {}, error: null }))).toBeNull()
  })

  it('une lecture refusée, ou qui lève, se lit « non dite » — jamais l’année qu’elle porterait', async () => {
    expect(await lireLaPremiereAnneeTenue(Promise.resolve({ data: { premiere_annee_tenue: 2026 }, error: { message: 'refusé' } }))).toBeNull()
    expect(await lireLaPremiereAnneeTenue(Promise.reject(new Error('réseau')))).toBeNull()
  })
})

describe('la colonne dans types.ts', () => {
  it('reste facultative : une lecture d’avant la migration ne la porte pas, et elle n’est pas nulle pour autant', () => {
    expect(lireLaSource('./types.ts')).toContain('premiere_annee_tenue?: number | null')
  })
})

describe('la migration premiere_annee_tenue', () => {
  it('pose un entier nullable sans défaut et la borne que le module redit, rien d’autre', () => {
    expect(MIGRATION).toContain('alter table public.dossiers add column premiere_annee_tenue integer;')
    expect(MIGRATION).toContain(
      `alter table public.dossiers add constraint dossiers_premiere_annee_tenue_bornee\n  check (premiere_annee_tenue between ${PREMIERE_ANNEE_MINIMALE} and ${PREMIERE_ANNEE_MAXIMALE});`)
    // Ni défaut (une restauration d'avant poserait l'année du jour et tairait des exercices), ni NOT NULL (tout dossier d'hier).
    const ajout = MIGRATION.match(/add column premiere_annee_tenue[^;]*;/)?.[0] ?? ''
    expect(ajout).not.toMatch(/default/i)
    expect(ajout).not.toMatch(/not null/i)
    // La garde de fin attend la définition que le catalogue rend, comme le retour et l'essai.
    expect(MIGRATION).toContain(`is distinct from '${DEFINITION}'`)
    expect(RETOUR).toContain(`is distinct from '${DEFINITION}'`)
    expect(ESSAI).toContain(DEFINITION)
    // Aucune fonction, aucun déclencheur, aucune policy ; aucune instruction que l'outil d'application retiendrait.
    expect(MIGRATION).not.toMatch(/create (or replace )?(function|trigger|policy)/i)
    expect(MIGRATION).not.toMatch(/\b(drop|delete|truncate)\b/i)
    expect(MIGRATION).not.toContain('\\')
  })

  it('relit en tête ce que son en-tête dit de qui écrit, et refuse si cela a changé ; l’essai le rejoue', () => {
    expect(MIGRATION).toContain(`is distinct from '${POLICIES}'`)
    expect(ESSAI).toContain(POLICIES)
    // « Aucun droit par colonne » : la garde de tête et l'essai comptent les colonnes qui en portent.
    expect(MIGRATION).toContain('a.attacl is not null')
    expect(ESSAI).toContain('a.attacl is not null')
  })

  it('relit en tête le déclencheur de version et le corps qui la fait avancer, en fin sa couverture ; l’essai le rejoue', () => {
    expect(MIGRATION.match(new RegExp(CORPS_DE_LA_VERSION, 'g'))).toHaveLength(1)
    expect(ESSAI).toContain(CORPS_DE_LA_VERSION)
    // Le déclencheur de toute mise à jour, sans liste de colonnes : en tête comme en fin.
    expect(MIGRATION.match(/t\.tgtype = 19 and t\.tgattr = ''::int2vector/g)).toHaveLength(2)
    expect(ESSAI).toContain('19 toute O')
  })

  it('ne crée rien dans un bloc, et le comment de la colonne dit « nulle » et le cabinet seul', () => {
    // La garde de tête et la garde de fin sont les deux seuls blocs, et ne créent rien.
    expect(MIGRATION.match(/^do \$/gm)).toHaveLength(2)
    expect(MIGRATION).toMatch(/comment on column public\.dossiers\.premiere_annee_tenue is\s+'La première année que le cabinet tient/)
    // Le texte du commentaire est du SQL : l'apostrophe y est doublée.
    expect(MIGRATION).toContain("nulle quand le cabinet ne l''a pas dite")
    expect(MIGRATION).toContain('écrite par le cabinet du dossier seul, lue aussi par ses accès clients')
  })

  it('le retour se colle par le cabinet, refuse dès qu’un dossier porte une année, et retire la contrainte puis la colonne', () => {
    expect(RETOUR).toMatch(/À COLLER par le cabinet/)
    expect(RETOUR).toContain('where premiere_annee_tenue is not null')
    expect(RETOUR).toContain("using errcode = '23514'")
    expect(RETOUR).toContain('alter table public.dossiers drop constraint dossiers_premiere_annee_tenue_bornee;')
    expect(RETOUR).toContain('alter table public.dossiers drop column premiere_annee_tenue;')
    // La contrainte part avant la colonne ; la garde, avant l'une et l'autre. Un motif avec « i » (motifsSqlSensiblesALaCasse.test.ts) :
    // SQL ne distingue pas les capitales, et une recherche de texte fixe n'est jamais une recherche de définition.
    const rang = (motif: RegExp) => RETOUR.search(motif)
    expect(rang(/where premiere_annee_tenue is not null/i)).toBeGreaterThan(-1)
    expect(rang(/where premiere_annee_tenue is not null/i)).toBeLessThan(rang(/drop constraint/i))
    expect(rang(/drop constraint/i)).toBeGreaterThan(-1)
    expect(rang(/drop constraint/i)).toBeLessThan(rang(/drop column/i))
    // La garde compte TOUS les dossiers (aucun autre filtre) et refuse dès UN seul qui porte une année : un seuil plus haut ferait
    // retirer des années que le cabinet a dites (la mutation « > 1000000 » doit virer au rouge). Son refus se rejoue sur une base à
    // part, hors de cette suite : HISTORIQUE.md, « NEUF3-Q3 (A) ».
    expect(RETOUR).toMatch(/select count\(\*\) into v_portees from public\.dossiers where premiere_annee_tenue is not null;/)
    expect(RETOUR).toMatch(/if v_portees > 0 then\s+raise exception 'Retour de NEUF3-Q3 : % dossier\(s\) portent une première année tenue/)
  })

  it('l’essai se dit EN ATTENTE sans la migration, ne supprime rien et ne met jamais à jour sans where', () => {
    expect(ESSAI).toContain('EN ATTENTE de la migration premiere_annee_tenue')
    expect(ESSAI).not.toMatch(/\b(drop|delete|truncate)\b/i)
    for (const mise of ESSAI.match(/update dossiers set[^;]*;/g) ?? []) expect(mise, mise).toMatch(/\bwhere\b/)
  })

  it('le drapeau suit l’export : baissé tant que la migration n’y est pas, levé le jour où elle y entre', () => {
    expect(PREMIERE_ANNEE_TENUE_PREVUE).toBe(EXPORTEE)
  })
})

// BAL-EXERCICE-Q1 (A), 20/12/2026 : la carte de la balance reprise propose la première année tenue, sinon l'année en cours.
describe('l’exercice proposé par la balance reprise', () => {
  it('la première année tenue quand elle est dite ; nulle ou pas lue, l’année en cours', () => {
    expect(exerciceProposeALaReprise(2026, 2025)).toBe(2025)
    expect(exerciceProposeALaReprise(2026, 2027)).toBe(2027)
    expect(exerciceProposeALaReprise(2026, null)).toBe(2026)
    expect(exerciceProposeALaReprise(2026, undefined)).toBe(2026)
  })
  it('l’exercice proposé est toujours au choix, hors de la fenêtre compris', () => {
    expect(exercicesProposesALaReprise(2026, 2025)).toEqual([2023, 2024, 2025, 2026, 2027])
    expect(exercicesProposesALaReprise(2026, null)).toEqual([2023, 2024, 2025, 2026, 2027])
    expect(exercicesProposesALaReprise(2026, 2020)).toEqual([2020, 2023, 2024, 2025, 2026, 2027])
  })
})
