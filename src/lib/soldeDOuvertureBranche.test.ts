import { afterEach, describe, expect, it, vi } from 'vitest'
import { SEPARATEUR_DU_POSTE, type ChoixChampsBnc } from './champsBncDuFec'
import { OPERATIONS_DE_CAISSE_ABSENTES } from './controlesDeLaCaisse'
import { CHAMPS_BNC_NON_EXPORTES, genererFec, numeroterFec, type ChampsBncDuFec, type EntreesDesChampsBnc } from './fec'
import { absenceFec, pisteAudit, rupturesPisteAudit, type RegistreAudit } from './pisteAudit'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { EMPREINTE_DU_RELEVE_NON_GARDEE, referenceDuSoldeDOuverture, type RelevesDesSoldesDOuverture } from './soldeDOuvertureDesExports'
import { ecrireLeSoldeDOuverture, lireLesRelevesDesSoldesDOuverture, lireLesSoldesDOuverture } from './soldeDOuvertureLecture'
import type { BanquesDuDossier } from './banqueDuMouvement'
import type { EcritureBrouillon } from './types'
import { modeleDeTest } from '../test/modeles'
import { SANS_ECRITURE_DE_VENTE, SANS_VENTE_FACTUREE } from '../test/ventesFacturees'
import { PARTS_PERSONNELLES_ABSENTES } from './partsPersonnellesDesMoteurs'

// LE BRANCHEMENT DU SOLDE D'OUVERTURE D'UN COMPTE BANCAIRE AJOUTÉ (BANQUE-NEUF-Q1 (A), conception 72, lot 3), les DEUX états du
// drapeau `SOLDE_D_OUVERTURE_PREVU`, joués par un accesseur. Baissé : le FEC, la piste d'audit et `absenceFec` sont ceux d'hier
// (une ligne qui porterait `compte_bancaire_ajoute_id`, ce qu'aucune ne peut, reste dehors et rompt la piste), et la lecture ne
// demande rien. Levé : la sorte `solde-d-ouverture` au journal OD sous le relevé du jour, sans règlement ni poste, la piste sans
// rupture ; la lecture de la carte, en entier ou illisible. Données FICTIVES.
const drapeau = vi.hoisted(() => ({ leve: false }))
vi.mock('./soldeDOuvertureDrapeau', () => ({ get SOLDE_D_OUVERTURE_PREVU() { return drapeau.leve } }))
// BANQUENEUF4-Q1 (A), la n° 191 : le drapeau `EMPREINTE_DU_RELEVE_PREVUE` joué de même — baissé par défaut, son état d'avant (levé
// depuis le 28/12/2026, 341), gardé éprouvé.
const drapeauDeLEmpreinte = vi.hoisted(() => ({ leve: false }))
vi.mock('./empreinteDuReleve', async (original) => {
  const module = await original<typeof import('./empreinteDuReleve')>()
  return { ...module, get EMPREINTE_DU_RELEVE_PREVUE() { return drapeauDeLEmpreinte.leve } }
})
afterEach(() => { drapeau.leve = false; drapeauDeLEmpreinte.leve = false })
const base = vi.hoisted(() => ({
  appels: [] as string[], tables: {} as Record<string, unknown[]>, annonces: {} as Record<string, number>, rpc: [] as unknown[],
  erreurRpc: null as null | { message: string; code: string },
}))
vi.mock('./supabase', () => ({
  supabase: {
    from: (table: string) => {
      base.appels.push(table)
      const lignes = base.tables[table] ?? []
      const c = {
        select: (colonnes: string) => { base.appels.push(`${table}: ${colonnes}`); return c }, eq: () => c,
        not: (colonne: string) => { base.appels.push(`not ${colonne}`); return c }, order: () => c,
        range: (d: number, f: number) => Promise.resolve({ data: lignes.slice(d, f + 1), error: null, count: base.annonces[table] ?? lignes.length }),
      }
      return c
    },
    rpc: (nom: string, args: unknown) => { base.rpc.push([nom, args]); return Promise.resolve({ data: 2, error: base.erreurRpc }) },
  },
}))

const LIB = "Solde d'ouverture du 512200 au 15/03/2026"
const brouillon = (): EcritureBrouillon[] => [
  { compte: '512200', sens: 'debit' as const },
  { compte: PLAN_PAR_DEFAUT.exploitant, sens: 'credit' as const },
].map((l, i) => ({
  id: `so${i}`, dossier_id: 'd1', piece_id: null, ligne_bancaire_id: null, created_at: '2026-03-20T09:00:00Z', date: '2026-03-15',
  montant: 1250, libelle: LIB, statut: 'proposee', compte_bancaire_ajoute_id: 'cb-2',
  date_reglement: null, mode_reglement: null, nature_operation: null, poste_rattache: null, identification_client: null, ...l,
}) as EcritureBrouillon)

describe('le FEC et la piste d’audit : la sorte « solde-d-ouverture »', () => {
  const TRESORERIE = modeleDeTest('tresorerie')
  const ROLE: BanquesDuDossier = { cas: 'role', compte: PLAN_PAR_DEFAUT.banque, connus: null }
  const choix: ChoixChampsBnc = { sansReglement: 'date_de_l_ecriture' }
  const entrees: EntreesDesChampsBnc = {
    choix, paiements: new Map(), registre: [], factures: [], cotisations: [], ventilations: [], acquisitions: new Map(), plan: PLAN_PAR_DEFAUT,
  }
  const numeroter = (champs: ChampsBncDuFec) =>
    numeroterFec(brouillon(), [], [], [], TRESORERIE, [], SANS_ECRITURE_DE_VENTE, OPERATIONS_DE_CAISSE_ABSENTES, champs)
  const registre: RegistreAudit = {
    ouverture: null, immobilisations: [], factures: [], vehicules: [], ventes: SANS_VENTE_FACTUREE, caisse: OPERATIONS_DE_CAISSE_ABSENTES,
    plan: PLAN_PAR_DEFAUT, banques: ROLE,
  }

  it('baissé : hors du fichier, sans justificatif — l’état d’hier', () => {
    const n = numeroter(CHAMPS_BNC_NON_EXPORTES)
    expect(n.lignes).toEqual([])
    expect(n.horsFec).toHaveLength(2)
    expect(absenceFec(brouillon(), new Set()).nb).toBe(2)
    expect(rupturesPisteAudit(brouillon(), new Set(), PLAN_PAR_DEFAUT, ROLE).every((r) => r.motif === 'sans_justificatif')).toBe(true)
    expect(pisteAudit(brouillon(), [], [], [], registre, PARTS_PERSONNELLES_ABSENTES)[0].manque).toEqual(['justificatif'])
  })

  it('levé : une écriture au journal OD, sa pièce le relevé du jour, aucun nom ; la piste sans rupture', () => {
    drapeau.leve = true
    const n = numeroter(CHAMPS_BNC_NON_EXPORTES)
    expect(n.horsFec).toEqual([])
    expect(new Set(n.lignes.map((l) => `${l.journal}|${l.numero}|${l.pieceRef}|${l.pieceDate}`)))
      .toEqual(new Set([`OD|1|${referenceDuSoldeDOuverture('2026-03-15')}|2026-03-15`]))
    expect(referenceDuSoldeDOuverture('2026-03-15')).toBe('Relevé au 15/03/2026')
    const fichier = genererFec(brouillon(), [], [], [], TRESORERIE, [], new Map(), SANS_ECRITURE_DE_VENTE, OPERATIONS_DE_CAISSE_ABSENTES, CHAMPS_BNC_NON_EXPORTES)
    expect(fichier).toContain(LIB)
    expect(absenceFec(brouillon(), new Set()).nb).toBe(0)
    expect(rupturesPisteAudit(brouillon(), new Set(), PLAN_PAR_DEFAUT, ROLE)).toEqual([])
    const piste = pisteAudit(brouillon(), [], [], [], { ...registre, relevesDesSoldesDOuverture: RELEVES }, PARTS_PERSONNELLES_ABSENTES)
    expect(piste.every((l) => l.manque.length === 0 && (l.pieceFichier ?? '').startsWith('Relevé au 15/03/2026'))).toBe(true)
  })

  // BANQUENEUF3-Q1 (A), 25/12/2026 : la piste cite la période et le solde initial du relevé dont la base a lu le solde (le compte
  // ajouté, le jour de l'écriture, un relevé qui boucle), lus en base ; l'empreinte de son fichier, que la base ne garde pas, se dit
  // non gardée, jamais devinée.
  const RELEVES: RelevesDesSoldesDOuverture = { etat: 'lus', releves: [
    { id: 'r1', compte_bancaire_id: 'cb-2', periode_debut: '2026-03-15', periode_fin: '2026-03-31', solde_initial: 1250, coherent: true },
    // Écartés : un autre compte, un autre jour, un relevé qui ne boucle pas.
    { id: 'r2', compte_bancaire_id: 'cb-3', periode_debut: '2026-03-15', periode_fin: '2026-03-31', solde_initial: 9, coherent: true },
    { id: 'r3', compte_bancaire_id: 'cb-2', periode_debut: '2026-04-01', periode_fin: '2026-04-30', solde_initial: 8, coherent: true },
    { id: 'r4', compte_bancaire_id: 'cb-2', periode_debut: '2026-03-15', periode_fin: '2026-03-20', solde_initial: 7, coherent: false },
  ] }

  it('levé : la piste cite la période et le solde initial du relevé lu en base, et dit l’empreinte non gardée (BANQUENEUF3-Q1 (A))', () => {
    drapeau.leve = true
    const piste = pisteAudit(brouillon(), [], [], [], { ...registre, relevesDesSoldesDOuverture: RELEVES }, PARTS_PERSONNELLES_ABSENTES)
    expect(piste.map((l) => l.pieceFichier)).toEqual(Array(2).fill('Relevé au 15/03/2026 du compte bancaire ajouté (son solde initial) : '
      + `relevé contrôlé du 15/03/2026 au 31/03/2026, solde initial 1250,00 € ; ${EMPREINTE_DU_RELEVE_NON_GARDEE}`))
    expect(piste.every((l) => l.pieceEmpreinte === null && l.manque.length === 0)).toBe(true)
  })

  // BANQUENEUF4-Q1 (A), 27/12/2026 (la préparée n° 191) : l'empreinte gardée à l'import se cite, relevé par relevé, et va dans la
  // colonne de l'empreinte du justificatif ; un contrôle d'avant reste « non gardée ». Baissé (le cas qui précède), la piste d'hier.
  const H1 = '1'.repeat(64)
  const H2 = 'a'.repeat(64)
  it('levé avec la 191 : chaque relevé cité dit son empreinte, sinon « non gardée » ; la colonne de l’empreinte porte les gardées', () => {
    drapeau.leve = true
    drapeauDeLEmpreinte.leve = true
    const [r1] = RELEVES.releves
    const garde = { etat: 'lus' as const, releves: [{ ...r1, empreinte_du_fichier: H1 }] }
    const piste = pisteAudit(brouillon(), [], [], [], { ...registre, relevesDesSoldesDOuverture: garde }, PARTS_PERSONNELLES_ABSENTES)
    expect(piste.map((l) => l.pieceFichier)).toEqual(Array(2).fill('Relevé au 15/03/2026 du compte bancaire ajouté (son solde initial) : '
      + `relevé contrôlé du 15/03/2026 au 31/03/2026, solde initial 1250,00 €, empreinte SHA-256 de son fichier ${H1}`))
    expect(piste.every((l) => l.pieceEmpreinte === H1 && l.manque.length === 0)).toBe(true)
    // Un contrôle d'avant la migration (nulle, ou absente de la lecture) : « non gardée », et rien dans la colonne.
    for (const avant of [{ ...r1, empreinte_du_fichier: null }, r1]) {
      const l = pisteAudit(brouillon(), [], [], [], { ...registre, relevesDesSoldesDOuverture: { etat: 'lus', releves: [avant] } }, PARTS_PERSONNELLES_ABSENTES)[0]
      expect(l.pieceFichier).toBe('Relevé au 15/03/2026 du compte bancaire ajouté (son solde initial) : '
        + `relevé contrôlé du 15/03/2026 au 31/03/2026, solde initial 1250,00 €, ${EMPREINTE_DU_RELEVE_NON_GARDEE}`)
      expect(l.pieceEmpreinte).toBeNull()
    }
    // Deux relevés cités (deux fichiers du même jour) : chacun la sienne, dans l'ordre de leur fin ; la colonne joint les gardées.
    const deux = { etat: 'lus' as const, releves: [
      { ...r1, id: 'r5', periode_fin: '2026-04-15', empreinte_du_fichier: H2 }, { ...r1, empreinte_du_fichier: null },
      { ...r1, id: 'r6', periode_fin: '2026-04-30', empreinte_du_fichier: H1 },
    ] }
    const l = pisteAudit(brouillon(), [], [], [], { ...registre, relevesDesSoldesDOuverture: deux }, PARTS_PERSONNELLES_ABSENTES)[0]
    expect(l.pieceFichier).toBe('Relevé au 15/03/2026 du compte bancaire ajouté (son solde initial) : '
      + `relevé contrôlé du 15/03/2026 au 31/03/2026, solde initial 1250,00 €, ${EMPREINTE_DU_RELEVE_NON_GARDEE} ; `
      + `relevé contrôlé du 15/03/2026 au 15/04/2026, solde initial 1250,00 €, empreinte SHA-256 de son fichier ${H2} ; `
      + `relevé contrôlé du 15/03/2026 au 30/04/2026, solde initial 1250,00 €, empreinte SHA-256 de son fichier ${H1}`)
    expect(l.pieceEmpreinte).toBe(`${H2} ; ${H1}`)
  })

  it('levé avec la 191 sans la 69 : aucune ligne de solde d’ouverture, rien ne change', () => {
    drapeauDeLEmpreinte.leve = true
    const piste = pisteAudit(brouillon(), [], [], [], { ...registre, relevesDesSoldesDOuverture: RELEVES }, PARTS_PERSONNELLES_ABSENTES)
    expect(piste.some((l) => (l.pieceFichier ?? '').startsWith('Relevé au'))).toBe(false)
  })

  it('levé : un relevé retiré depuis, la ligne manque de son justificatif ; les relevés oubliés, elle le dit', () => {
    drapeau.leve = true
    const sans = pisteAudit(brouillon(), [], [], [], { ...registre, relevesDesSoldesDOuverture: { etat: 'lus', releves: RELEVES.releves.slice(1) } }, PARTS_PERSONNELLES_ABSENTES)
    expect(sans.map((l) => l.manque)).toEqual([['relevé contrôlé introuvable'], ['relevé contrôlé introuvable']])
    const oublies = pisteAudit(brouillon(), [], [], [], registre, PARTS_PERSONNELLES_ABSENTES)
    expect(oublies.map((l) => l.manque)).toEqual([['relevé hors du jeu chargé'], ['relevé hors du jeu chargé']])
  })

  it('levé, aux vingt-deux champs : sans règlement, aucun poste, une opération de bilan', () => {
    drapeau.leve = true
    const n = numeroter({ etat: 'exportes', entrees })
    expect(n.lignes).toHaveLength(2)
    expect(n.lignes.every((l) => l.champsBnc!.modeRglt === 'Sans règlement' && l.champsBnc!.dateRglt === '2026-03-15'
      && !l.champsBnc!.natOp.includes(SEPARATEUR_DU_POSTE) && l.champsBnc!.idClient === '')).toBe(true)
  })
})

describe('la lecture de la carte et le clic', () => {
  it('les relevés de la piste (BANQUENEUF3-Q1 (A)) : baissé, aucune requête ; levé, lus en entier ; une tranche manquante, illisible', async () => {
    base.appels = []
    expect(await lireLesRelevesDesSoldesDOuverture('d1')).toEqual({ etat: 'sans_objet' })
    expect(base.appels).toEqual([])
    drapeau.leve = true
    const r = { id: 'r1', compte_bancaire_id: 'cb-2', periode_debut: '2026-03-15', periode_fin: '2026-03-31', solde_initial: 1250, coherent: true }
    base.tables = { controles_releves_bancaires: [r] }
    base.annonces = {}
    expect(await lireLesRelevesDesSoldesDOuverture('d1')).toEqual({ etat: 'lus', releves: [r] })
    expect(base.appels).toContain('controles_releves_bancaires: id, compte_bancaire_id, periode_debut, periode_fin, solde_initial, coherent')
    base.annonces = { controles_releves_bancaires: 2 }
    expect((await lireLesRelevesDesSoldesDOuverture('d1')).etat).toBe('illisible')
    base.annonces = {}
    base.tables = { controles_releves_bancaires: [{ ...r, solde_initial: null }] }
    expect(await lireLesRelevesDesSoldesDOuverture('d1')).toEqual({ etat: 'illisible', motif: 'un solde initial illisible' })
  })

  it('l’empreinte des relevés (BANQUENEUF4-Q1 (A), la 191) : demandée levée seulement ; hors de sa forme, la lecture se refuse', async () => {
    drapeau.leve = true
    const r = { id: 'r1', compte_bancaire_id: 'cb-2', periode_debut: '2026-03-15', periode_fin: '2026-03-31', solde_initial: 1250, coherent: true }
    base.annonces = {}
    // Baissée : la colonne n'est pas demandée, et une valeur que la ligne porterait n'est pas jugée.
    base.appels = []
    base.tables = { controles_releves_bancaires: [{ ...r, empreinte_du_fichier: 'X' }] }
    expect((await lireLesRelevesDesSoldesDOuverture('d1')).etat).toBe('lus')
    expect(base.appels).toContain('controles_releves_bancaires: id, compte_bancaire_id, periode_debut, periode_fin, solde_initial, coherent')
    drapeauDeLEmpreinte.leve = true
    base.appels = []
    const gardee = { ...r, empreinte_du_fichier: 'b'.repeat(64) }
    base.tables = { controles_releves_bancaires: [gardee, { ...r, id: 'r2', empreinte_du_fichier: null }] }
    expect(await lireLesRelevesDesSoldesDOuverture('d1')).toEqual({ etat: 'lus', releves: [gardee, { ...r, id: 'r2', empreinte_du_fichier: null }] })
    expect(base.appels).toContain('controles_releves_bancaires: id, compte_bancaire_id, periode_debut, periode_fin, solde_initial, coherent, empreinte_du_fichier')
    for (const illisible of ['B'.repeat(64), 'b'.repeat(63), 42]) {
      base.tables = { controles_releves_bancaires: [{ ...r, empreinte_du_fichier: illisible }] }
      expect(await lireLesRelevesDesSoldesDOuverture('d1')).toEqual({ etat: 'illisible', motif: 'une empreinte de relevé illisible' })
    }
  })

  it('baissé : aucune requête, sans objet ; le clic ne part pas', async () => {
    base.appels = []
    base.rpc = []
    expect(await lireLesSoldesDOuverture('d1')).toEqual({ dossierId: 'd1', etat: 'sans_objet' })
    expect(await ecrireLeSoldeDOuverture({ p_dossier_id: 'd1', p_compte_bancaire_id: 'cb-2', p_ecritures: [] })).toMatchObject({ ok: false })
    expect(base.appels).toEqual([])
    expect(base.rpc).toEqual([])
  })

  it('levé : les relevés, la reprise et les lignes qui citent un compte ajouté, lus en entier ; une tranche manquante, illisible', async () => {
    drapeau.leve = true
    base.appels = []
    base.tables = {
      controles_releves_bancaires: [{ compte_bancaire_id: 'cb-2', solde_initial: 1250, periode_debut: '2026-03-15', coherent: true }],
      a_nouveaux: [{ date: '2025-01-01' }],
      ecritures_brouillon: [{ date: '2026-03-15', compte: '512200', sens: 'debit', montant: 1250, libelle: LIB, compte_bancaire_ajoute_id: 'cb-2' }],
    }
    base.annonces = {}
    const lue = await lireLesSoldesDOuverture('d1')
    expect(lue).toMatchObject({ etat: 'lue', datesDeLaReprise: ['2025-01-01'] })
    expect(base.appels).toContain('not compte_bancaire_ajoute_id')
    base.annonces = { ecritures_brouillon: 900 }
    expect(await lireLesSoldesDOuverture('d1')).toMatchObject({ etat: 'illisible' })
    base.annonces = {}
    base.tables.controles_releves_bancaires = [{ compte_bancaire_id: 'cb-2', solde_initial: '1250', periode_debut: '2026-03-15', coherent: true }]
    expect(await lireLesSoldesDOuverture('d1')).toMatchObject({ etat: 'illisible', motif: 'un solde initial illisible' })
  })

  it('levé : le clic passe la fonction seule, et dit son refus', async () => {
    drapeau.leve = true
    base.rpc = []
    const args = { p_dossier_id: 'd1', p_compte_bancaire_id: 'cb-2', p_ecritures: [] }
    expect(await ecrireLeSoldeDOuverture(args)).toEqual({ ok: true })
    expect(base.rpc).toEqual([['ecrire_solde_d_ouverture', args]])
    base.erreurRpc = { message: "Le solde d'ouverture proposé est incomplet.", code: '22023' }
    expect(await ecrireLeSoldeDOuverture(args)).toEqual({ ok: false, message: "Le solde d'ouverture proposé est incomplet." })
    base.erreurRpc = null
  })
})
