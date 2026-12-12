import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  COLONNES_RETENUES_DES_REPERES, PREVISIONNEL_CHANGE_DEPUIS, PREVISIONNEL_PEUT_ETRE_ENREGISTRE, REPERE_CHANGE_DEPUIS, TABLES_DES_REPERES, VERSION_DES_REPERES_PREVUE,
  enregistrerPosteAnnuel, enregistrerPostesCalcules, enregistrerPrevisionnel, enregistrerRepereAnnuel, phraseDesPostesRefuses,
  posteChangeDepuis, posteLu, repereLu,
} from './versionDesReperes'
import { COLONNES_GENEREES, ORDRE_RESTAURATION, planReinsertion } from './sauvegarde'
import { TABLES_A_VERSION_TENUE } from './versionTenueParLaBase'
import type { PrevisionnelBancaire } from './previsionnel'
import type { ReferenceAnnuelle, ReferencePosteAnnuel } from './types'
import { derniereDefinitionSql, fichiersDuSchema, fichiersPrepares, migrationRangee } from '../test/schema'

// RETVERS-Q1 (A) : la version tenue par la base, étendue aux repères de l'Estimation et au prévisionnel bancaire. Ces tests
// confrontent le module au texte de la migration préparée, jouent les deux issues de chaque écriture (une ligne lue modifiée en
// retenant sa version, une insertion sans ligne lue), et gardent ce que la sauvegarde fait de la colonne neuve.

const NOM = 'version_tenue_des_reperes_et_du_previsionnel'
const md5 = (texte: string) => createHash('md5').update(texte, 'utf8').digest('hex')
const migration = () => (fichiersPrepares().find((f) => f.chemin.endsWith(`_${NOM}.sql`))
  ?? fichiersDuSchema().find((f) => f.chemin.endsWith(`_${NOM}.sql`)))?.texte ?? ''
const RETOUR = readFileSync('supabase/preparees/retour/20261130150100_retour_version_tenue_des_reperes_et_du_previsionnel.sql', 'utf8')
const ESSAI = readFileSync('supabase/essais/versionDesReperes.sql', 'utf8')

const faux = vi.hoisted(() => ({
  // Ce que rend la modification d'une ligne lue : la ligne écrite, ou rien (changée depuis, ou écartée).
  modification: { data: { id: 'x' } as unknown, error: null as { message: string } | null },
  // Ce que rend une insertion, par table (une ligne créée entre-temps : 23505).
  insertion: {} as Record<string, { message: string; code?: string } | null>,
  appels: [] as { table: string; geste: string; valeur?: unknown; filtres: [string, string, unknown][]; colonnes?: string }[],
}))

vi.mock('./supabase', () => ({
  supabase: {
    from: (table: string) => {
      const appel: (typeof faux.appels)[number] = { table, geste: 'select', filtres: [] }
      const chaine: Record<string, unknown> = {}
      Object.assign(chaine, {
        update: (valeur: unknown) => { appel.geste = 'update'; appel.valeur = valeur; faux.appels.push(appel); return chaine },
        insert: (valeur: unknown) => {
          faux.appels.push({ table, geste: 'insert', valeur, filtres: [] })
          return Promise.resolve({ data: null, error: faux.insertion[table] ?? null })
        },
        eq: (colonne: string, valeur: unknown) => { appel.filtres.push(['eq', colonne, valeur]); return chaine },
        is: (colonne: string, valeur: unknown) => { appel.filtres.push(['is', colonne, valeur]); return chaine },
        select: (colonnes: string) => { appel.colonnes = colonnes; return chaine },
        maybeSingle: () => Promise.resolve(faux.modification),
      })
      return chaine
    },
  },
}))

// La ligne telle que la base la rend, la migration en production (273) : sa version comprise (src/lib/types.ts). Une ligne lue
// SANS sa version (une lecture qui l'aurait omise) s'écrit `{ updated_at: undefined }`.
function repere(o: Partial<ReferenceAnnuelle> = {}): ReferenceAnnuelle {
  return {
    id: 'r24', dossier_id: 'd1', annee: 2024, chiffre_affaires: 50000, total_cotisations_sociales: 9000, resultat_net: 30000,
    source: 'saisie_manuelle', notes: null, created_at: '2026-01-10T08:00:00Z', updated_at: '2026-01-10T08:00:00Z', ...o,
  }
}

function poste(o: Partial<ReferencePosteAnnuel> = {}): ReferencePosteAnnuel {
  return {
    id: 'p24', dossier_id: 'd1', annee: 2024, poste: 'Loyer', montant: 6000, created_at: '2026-01-10T08:00:00Z',
    updated_at: '2026-01-10T08:00:00Z', ...o,
  }
}

function previsionnel(o: Partial<PrevisionnelBancaire> = {}): PrevisionnelBancaire {
  return {
    dossier_id: 'd1', annee_reference: 2025, ca_reference: 60000, charges_reference: 25000, taux_croissance_ca: 3,
    taux_croissance_charges: 2, note_hypotheses: 'Un texte libre', updated_at: '2026-11-30T10:00:00Z', ...o,
  }
}

beforeEach(() => {
  faux.modification = { data: { id: 'x' }, error: null }
  faux.insertion = {}
  faux.appels = []
})

describe('la migration (RETVERS-Q1, en production depuis le 30/11/2026, 273)', () => {
  it('le drapeau est levé, la migration rangée dans l’export sous sa version d’historique, texte inchangé', () => {
    expect(migration()).not.toBe('')
    expect(VERSION_DES_REPERES_PREVUE).toBe(migrationRangee(NOM))
    expect(VERSION_DES_REPERES_PREVUE).toBe(true)
    expect(fichiersPrepares().some((f) => f.chemin.endsWith(`_${NOM}.sql`))).toBe(false)
    const rangee = fichiersDuSchema().find((f) => f.chemin.endsWith(`_${NOM}.sql`))
    expect(rangee?.chemin).toMatch(/20261130191628_version_tenue_des_reperes_et_du_previsionnel\.sql$/)
    // L'empreinte de la ligne d'historique (le texte sans son saut de ligne final), relevée par la session le 30/11/2026.
    expect(md5((rangee?.texte ?? '').replace(/\n$/, ''))).toBe('8bb5915cde18677d51a72434e9d0afa8')
  })

  it('pose le déclencheur de VERS-Q1 sur les trois tables du module, et la colonne là où elle manque', () => {
    const texte = migration()
    const tables = [...texte.matchAll(/create trigger _version_tenue_par_la_base before update on public\.(\w+)\s+for each row execute function public\.tenir_la_version\(\);/gi)].map((m) => m[1])
    expect([...tables].sort()).toEqual([...TABLES_DES_REPERES].sort())
    const ajoutees = [...texte.matchAll(/alter table public\.(\w+) add column updated_at timestamptz not null default now\(\);/gi)].map((m) => m[1])
    expect(ajoutees.sort()).toEqual(['references_annuelles', 'references_postes_annuels'])
    // La fonction de VERS-Q1, reprise : ni créée ni remplacée ici.
    expect(texte).not.toMatch(/create (or replace )?function/i)
    // Aucune table ne se recouvre avec les cinq de VERS-Q1.
    expect(TABLES_DES_REPERES.filter((t) => (TABLES_A_VERSION_TENUE as readonly string[]).includes(t))).toEqual([])
  })

  it('sa garde de tête exige tenir_la_version au corps que l’export de VERS-Q1 a posé', () => {
    // La dernière définition de l'export, jusqu'à son délimiteur fermant ; le corps, ce qui suit le délimiteur ouvrant `$$`.
    const definition = derniereDefinitionSql('tenir_la_version')
    const corps = definition.slice(definition.indexOf('$$') + 2)
    expect(corps).toContain('new.updated_at := greatest(pg_catalog.clock_timestamp()')
    expect(migration()).toContain(`md5(replace(p.prosrc, chr(13), '')) = '${md5(corps)}'`)
  })

  it('s’applique par l’outil : aucun mot de retrait, ni barre oblique inverse, ni retour chariot', () => {
    const texte = migration()
    expect(texte).not.toMatch(/\b(drop|delete|truncate|revoke)\b/i)
    expect(texte).not.toContain('\\')
    expect(texte).not.toContain('\r')
  })

  it('son retour retire les trois déclencheurs et les deux colonnes, jamais la fonction de VERS-Q1', () => {
    const tables = [...RETOUR.matchAll(/drop trigger _version_tenue_par_la_base on public\.(\w+);/gi)].map((m) => m[1])
    expect([...tables].sort()).toEqual([...TABLES_DES_REPERES].sort())
    const colonnes = [...RETOUR.matchAll(/alter table public\.(\w+) drop column updated_at;/gi)].map((m) => m[1])
    expect(colonnes.sort()).toEqual(['references_annuelles', 'references_postes_annuels'])
    expect(RETOUR).not.toMatch(/drop function/i)
    expect(RETOUR).toContain('À COLLER')
  })

  it('son essai se joue sur une réplique seulement, et dit EN ATTENTE sans elle', () => {
    expect(ESSAI).toContain('SUR UNE RÉPLIQUE SEULEMENT')
    expect(ESSAI).toContain(`EN ATTENTE de la migration ${NOM}`)
    expect(ESSAI).toContain('ESSAI_HORS_REPLIQUE')
  })
})

describe('ce qu’une modification retient', () => {
  it('la version seule, que la base tient — ni les colonnes d’un formulaire saisi à blanc, ni la note d’hypothèses', () => {
    expect(COLONNES_RETENUES_DES_REPERES).toEqual(['updated_at'])
  })

  it('la ligne lue de l’année (et du libellé exact pour un poste), sinon aucune', () => {
    const lus = [repere({ id: 'r23', annee: 2023 }), repere()]
    expect(repereLu(lus, 2024)?.id).toBe('r24')
    expect(repereLu(lus, 2022)).toBeNull()
    const postes = [poste(), poste({ id: 'p24b', poste: 'Loyer ' }), poste({ id: 'p23', annee: 2023 })]
    expect(posteLu(postes, 2024, 'Loyer')?.id).toBe('p24')
    expect(posteLu(postes, 2023, 'Loyer')?.id).toBe('p23')
    expect(posteLu(postes, 2024, 'loyer')).toBeNull()
  })
})

describe('enregistrerRepereAnnuel', () => {
  const valeurs = { annee: 2024, chiffre_affaires: 52000, total_cotisations_sociales: 9100, resultat_net: 31000, source: 'saisie_manuelle' as const }

  it('le repère lu se MODIFIE en retenant sa version ; l’année, sa clé, ne se réécrit pas', async () => {
    expect(await enregistrerRepereAnnuel('d1', valeurs, repere({ updated_at: '2026-11-30T09:00:00Z' }))).toBeNull()
    expect(faux.appels).toHaveLength(1)
    const appel = faux.appels[0]
    expect(appel).toMatchObject({ table: 'references_annuelles', geste: 'update', colonnes: 'id' })
    expect(appel.valeur).toEqual({ chiffre_affaires: 52000, total_cotisations_sociales: 9100, resultat_net: 31000, source: 'saisie_manuelle' })
    expect(appel.filtres).toEqual([['eq', 'id', 'r24'], ['eq', 'dossier_id', 'd1'], ['eq', 'updated_at', '2026-11-30T09:00:00Z']])
  })

  it('le repère calculé ne touche pas au bénéfice déclaré', async () => {
    await enregistrerRepereAnnuel('d1', { annee: 2024, chiffre_affaires: 1, total_cotisations_sociales: 2, source: 'calculee' }, repere({ updated_at: 'v' }))
    expect('resultat_net' in (faux.appels[0].valeur as Record<string, unknown>)).toBe(false)
  })

  it('aucune ligne rendue : « changé depuis, ou refusé », jamais un succès', async () => {
    faux.modification = { data: null, error: null }
    expect(await enregistrerRepereAnnuel('d1', valeurs, repere({ updated_at: 'v' }))).toEqual({ message: REPERE_CHANGE_DEPUIS, changee: true })
  })

  it('une erreur de la modification se dit, sans relecture', async () => {
    faux.modification = { data: null, error: { message: 'JWT expired' } }
    expect(await enregistrerRepereAnnuel('d1', valeurs, repere({ updated_at: 'v' }))).toEqual({ message: 'JWT expired', changee: false })
  })

  it('une ligne lue sans sa version lève, sans rien écrire : retenir une version absente laisserait tout passer', async () => {
    await expect(enregistrerRepereAnnuel('d1', valeurs, repere({ updated_at: undefined }))).rejects.toThrow(/updated_at/)
    expect(faux.appels.every((a) => a.geste !== 'insert')).toBe(true)
  })

  it('sans repère lu, une insertion — sans version, que la valeur par défaut pose', async () => {
    expect(await enregistrerRepereAnnuel('d1', valeurs, null)).toBeNull()
    expect(faux.appels).toEqual([{ table: 'references_annuelles', geste: 'insert', valeur: { dossier_id: 'd1', ...valeurs }, filtres: [] }])
  })

  it('un repère créé entre-temps (23505) se dit « changé depuis » ; une autre erreur, son message', async () => {
    faux.insertion = { references_annuelles: { message: 'duplicate key value violates unique constraint', code: '23505' } }
    expect(await enregistrerRepereAnnuel('d1', valeurs, null)).toEqual({ message: REPERE_CHANGE_DEPUIS, changee: true })
    faux.insertion = { references_annuelles: { message: 'new row violates row-level security policy' } }
    expect(await enregistrerRepereAnnuel('d1', valeurs, null)).toEqual({ message: 'new row violates row-level security policy', changee: false })
  })
})

describe('enregistrerPosteAnnuel et enregistrerPostesCalcules', () => {
  it('le poste lu se modifie, son montant seul, en retenant sa version ; sans poste lu, une insertion', async () => {
    expect(await enregistrerPosteAnnuel('d1', { annee: 2024, poste: 'Loyer', montant: 6100 }, poste({ updated_at: 'v1' }))).toBeNull()
    expect(faux.appels[0]).toMatchObject({ table: 'references_postes_annuels', geste: 'update', valeur: { montant: 6100 }, colonnes: 'id' })
    expect(faux.appels[0].filtres).toEqual([['eq', 'id', 'p24'], ['eq', 'dossier_id', 'd1'], ['eq', 'updated_at', 'v1']])
    expect(await enregistrerPosteAnnuel('d1', { annee: 2024, poste: 'Assurance', montant: 800 }, null)).toBeNull()
    expect(faux.appels[1]).toEqual({ table: 'references_postes_annuels', geste: 'insert', valeur: { dossier_id: 'd1', annee: 2024, poste: 'Assurance', montant: 800 }, filtres: [] })
  })

  it('changé depuis, ou créé entre-temps : la phrase nomme le poste', async () => {
    faux.modification = { data: null, error: null }
    expect(await enregistrerPosteAnnuel('d1', { annee: 2024, poste: 'Loyer', montant: 1 }, poste({ updated_at: 'v' })))
      .toEqual({ message: posteChangeDepuis('Loyer'), changee: true })
    faux.insertion = { references_postes_annuels: { message: 'duplicate key', code: '23505' } }
    expect(await enregistrerPosteAnnuel('d1', { annee: 2024, poste: 'Assurance', montant: 1 }, null))
      .toEqual({ message: posteChangeDepuis('Assurance'), changee: true })
  })

  it('le détail calculé : chaque poste contre la ligne lue de son poste, le premier refus arrête la suite', async () => {
    const lus = [poste({ updated_at: 'v1' })]
    const totaux = new Map([['Loyer', 6200], ['Assurance', 900], ['Honoraires', 300]])
    faux.insertion = { references_postes_annuels: { message: 'duplicate key', code: '23505' } }
    const issue = await enregistrerPostesCalcules('d1', 2024, totaux, lus)
    expect(issue).toEqual({ ecrits: 1, refus: { message: posteChangeDepuis('Assurance'), changee: true } })
    // Le loyer modifié (lu), l'assurance tentée en insertion (non lue) et refusée ; les honoraires ne partent pas.
    expect(faux.appels.map((a) => `${a.geste}:${(a.valeur as { poste?: string; montant?: number }).poste ?? a.filtres[0]?.[2]}`))
      .toEqual(['update:p24', 'insert:Assurance'])
    expect(phraseDesPostesRefuses(issue, totaux.size)).toBe(`1 poste sur 3 enregistré avant le refus. ${posteChangeDepuis('Assurance')}`)
  })

  it('la phrase du détail : rien sans refus, le refus seul quand rien n’est écrit, le compte au pluriel', () => {
    const refus = { message: 'Refusé.', changee: false }
    expect(phraseDesPostesRefuses({ ecrits: 3, refus: null }, 3)).toBeNull()
    expect(phraseDesPostesRefuses({ ecrits: 0, refus }, 3)).toBe('Refusé.')
    expect(phraseDesPostesRefuses({ ecrits: 2, refus }, 3)).toBe('2 postes sur 3 enregistrés avant le refus. Refusé.')
  })

  it('tous écrits : aucun refus, le compte entier', async () => {
    expect(await enregistrerPostesCalcules('d1', 2024, new Map([['Loyer', 1], ['Assurance', 2]]), [])).toEqual({ ecrits: 2, refus: null })
  })
})

describe('enregistrerPrevisionnel', () => {
  const valeurs = {
    annee_reference: 2025, ca_reference: 61000, charges_reference: 25500, taux_croissance_ca: 4, taux_croissance_charges: 2,
    note_hypotheses: 'Un texte libre, jamais retenu en filtre',
  }

  it('le prévisionnel lu se modifie en retenant sa seule version — jamais la note, jamais un instant du navigateur', async () => {
    expect(await enregistrerPrevisionnel('d1', valeurs, previsionnel())).toBeNull()
    expect(faux.appels[0]).toMatchObject({ table: 'previsionnels_bancaires', geste: 'update', valeur: valeurs, colonnes: 'dossier_id' })
    expect('updated_at' in (faux.appels[0].valeur as Record<string, unknown>)).toBe(false)
    expect(faux.appels[0].filtres).toEqual([['eq', 'dossier_id', 'd1'], ['eq', 'updated_at', '2026-11-30T10:00:00Z']])
  })

  it('sans prévisionnel lu, une insertion ; changé ou créé depuis, « changé depuis »', async () => {
    expect(await enregistrerPrevisionnel('d1', valeurs, null)).toBeNull()
    expect(faux.appels[0]).toEqual({ table: 'previsionnels_bancaires', geste: 'insert', valeur: { dossier_id: 'd1', ...valeurs }, filtres: [] })
    faux.insertion = { previsionnels_bancaires: { message: 'duplicate key', code: '23505' } }
    expect(await enregistrerPrevisionnel('d1', valeurs, null)).toEqual({ message: PREVISIONNEL_CHANGE_DEPUIS, changee: true })
    faux.modification = { data: null, error: null }
    expect(await enregistrerPrevisionnel('d1', valeurs, previsionnel())).toEqual({ message: PREVISIONNEL_CHANGE_DEPUIS, changee: true })
  })
})

// UNE RÉPONSE PERDUE SE RELIT (relecture adverse du 12/12/2026) : une écriture partie sans réponse (connexion coupée) a pu aboutir.
// L'écran disait la phrase commune sans relire ; un second envoi, parti de la ligne d'avant, se heurtait alors à sa propre
// écriture (« a changé depuis sa lecture »). L'issue demande désormais la relecture, et dit ce qui est peut-être enregistré.
describe('une écriture partie sans réponse (connexion coupée)', () => {
  const coupure = { message: 'TypeError: Load failed', details: '', hint: '', code: '' }
  const valeurs = { annee: 2024, chiffre_affaires: 61000, total_cotisations_sociales: 17000, resultat_net: null, source: 'saisie_manuelle' as const }

  it('le repère, inséré ou modifié : relu, « peut-être enregistré », jamais l’anglais du navigateur', async () => {
    faux.insertion = { references_annuelles: coupure }
    const insere = await enregistrerRepereAnnuel('d1', valeurs, null)
    expect(insere?.changee).toBe(true)
    expect(insere?.message).toMatch(/s’est coupée avant la réponse : le repère de 2024 est peut-être enregistré/)
    faux.modification = { data: null, error: coupure }
    const modifie = await enregistrerRepereAnnuel('d1', valeurs, repere({ updated_at: 'v' }))
    expect(modifie).toEqual(insere)
    expect(modifie?.message).not.toMatch(/Load failed|n’a pas pu/)
  })

  it('le poste : relu, et nommé', async () => {
    faux.insertion = { references_postes_annuels: coupure }
    const refus = await enregistrerPosteAnnuel('d1', { annee: 2024, poste: 'Loyer', montant: 9600 }, null)
    expect(refus?.changee).toBe(true)
    expect(refus?.message).toMatch(/le poste « Loyer » de 2024 est peut-être enregistré/)
  })

  it('le prévisionnel : relu, sa phrase à lui', async () => {
    faux.insertion = { previsionnels_bancaires: coupure }
    const valeursPrev = { annee_reference: 2025, ca_reference: 1, charges_reference: 1, taux_croissance_ca: 0, taux_croissance_charges: 0, note_hypotheses: null }
    expect(await enregistrerPrevisionnel('d1', valeursPrev, null)).toEqual({ message: PREVISIONNEL_PEUT_ETRE_ENREGISTRE, changee: true })
    faux.modification = { data: null, error: coupure }
    expect(await enregistrerPrevisionnel('d1', valeursPrev, previsionnel())).toEqual({ message: PREVISIONNEL_PEUT_ETRE_ENREGISTRE, changee: true })
  })
})

// La sauvegarde lit `select('*')` : après la migration, les lignes des deux repères portent `updated_at`, et la restauration
// les réinsère telles (aucune garde ne tient une insertion) ; une sauvegarde d'avant ne la porte pas, et la valeur par défaut la
// pose. Le plan de réinsertion ne retire que les colonnes générées.
describe('la sauvegarde et la restauration', () => {
  it('les trois tables sont au plan, et la version n’y est pas une colonne générée', () => {
    for (const table of TABLES_DES_REPERES) {
      expect(ORDRE_RESTAURATION).toContain(table)
      expect(COLONNES_GENEREES[table] ?? []).not.toContain('updated_at')
    }
  })

  it('une ligne qui porte sa version la garde ; une ligne d’avant la migration part sans elle', () => {
    const apres = { id: 'r1', dossier_id: 'd1', annee: 2024, source: 'calculee', created_at: 't0', updated_at: '2026-11-30T15:00:00Z' }
    const avant = { id: 'p1', dossier_id: 'd1', annee: 2024, poste: 'Loyer', montant: 6000, created_at: 't0' }
    const plan = planReinsertion({ references_annuelles: [apres], references_postes_annuels: [avant] })
    const lignes = (table: string) => plan.etapes.filter((e) => e.table === table).flatMap((e) => e.lignes)
    expect(lignes('references_annuelles')).toEqual([apres])
    expect(lignes('references_postes_annuels')).toEqual([avant])
    expect('updated_at' in lignes('references_postes_annuels')[0]).toBe(false)
  })
})
