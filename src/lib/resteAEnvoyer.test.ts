import { afterEach, describe, expect, it, vi } from 'vitest'
import { anneeEtMoisEcoules } from './format'
import {
  POINT_LU_EN_PARTIE, anneesQuiNeSeReclamentPlus, comptesDesPoints, exercicesAReclamer, moisManquantsDe, piecesEtAppelsReclames, rienAEnvoyerEncore,
  pointsAEnvoyer, pointsUtiles, reserveCloturesInconnues,
} from './resteAEnvoyer'

// Ce module existe parce que le calcul était écrit TROIS FOIS et avait déjà divergé deux fois. Les
// tests portent donc sur ce qui a divergé : l'appariement année / mois, et la frontière du 1er
// janvier, où la liste repartait à zéro en cessant de réclamer l'exercice qu'on est en train de
// clôturer.

describe('exercicesAReclamer', () => {
  it("réclame l'exercice en cours pour ses seuls mois RÉVOLUS", () => {
    const ex = exercicesAReclamer(2026, 8, [2025], null)
    expect(ex).toHaveLength(1)
    expect(ex[0].annee).toBe(2026)
    expect(ex[0].enCours).toBe(true)
    // Huit mois révolus : janvier à août. Pas septembre, qui n'est pas fini.
    expect(ex[0].moisAttendus).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
  })

  it("AU 1ER JANVIER, L'EXERCICE RÉVOLU RESTE RÉCLAMÉ EN ENTIER", () => {
    // Le défaut d'origine : `moisEcoules` vaut 0 le 1er janvier, donc les trois écrans n'avaient
    // plus rien à réclamer — ni pour la nouvelle année (aucun mois révolu), ni pour l'ancienne
    // (qu'ils ne regardaient pas). « Rien à envoyer », au moment précis où le cabinet court après
    // les pièces de l'exercice qu'il clôture.
    const ex = exercicesAReclamer(2027, 0, [], null)
    expect(ex.map((e) => e.annee)).toEqual([2026, 2027])
    expect(ex[0].moisAttendus).toHaveLength(12)
    expect(ex[0].enCours).toBe(false)
    expect(ex[1].moisAttendus).toEqual([])
  })

  it("cesse de réclamer l'exercice précédent une fois clôturé", () => {
    expect(exercicesAReclamer(2026, 8, [2025], null).map((e) => e.annee)).toEqual([2026])
    expect(exercicesAReclamer(2026, 8, [2024], null).map((e) => e.annee)).toEqual([2025, 2026])
  })

  it("ne réclame JAMAIS au-delà de l'exercice précédent, même jamais clôturé", () => {
    // Arbitrage écrit dans le module : un dossier ouvert depuis cinq ans dont personne n'a coché la
    // clôture afficherait cinq exercices en permanence, et une mise en garde permanente cesse d'être
    // lue. La borne est donc N-1, pas « tout ce qui n'est pas clos ».
    const ex = exercicesAReclamer(2026, 8, [], null)
    expect(ex.map((e) => e.annee)).toEqual([2025, 2026])
  })

  it("une liste de clôtures INCONNUE réclame, elle ne se tait pas", () => {
    // Une lecture refusée se passe en liste vide (voir lireAnneesCloturees) : l'échec tombe du côté
    // qui demande un document de trop, jamais du côté qui fabrique une bonne nouvelle.
    expect(exercicesAReclamer(2026, 8, [], null).map((e) => e.annee)).toEqual([2025, 2026])
  })

  it("l'exercice en cours est toujours rendu, même clôturé par erreur", () => {
    // Clôturer l'année EN COURS est possible (rien ne l'interdit en base) et ne doit pas faire
    // disparaître l'écran de dépôt du client : il lui reste des mois à envoyer.
    const ex = exercicesAReclamer(2026, 8, [2026, 2025], null)
    expect(ex.map((e) => e.annee)).toEqual([2026])
  })
})

// NEUF3-Q3 (A), 03/12/2026 : la première année tenue du dossier. Un exercice antérieur ne se réclame pas ; l'exercice en cours,
// toujours ; nulle (« non dite »), la règle d'hier à l'identique. Données FICTIVES.
describe('exercicesAReclamer — la première année tenue (NEUF3-Q3)', () => {
  it('un dossier tenu depuis l’année en cours ne se voit pas réclamer l’exercice précédent', () => {
    // Le cas d'un dossier ouvert en décembre 2026 : 2025 n'a jamais été tenu, les douze relevés de 2025 sont du bruit.
    const ex = exercicesAReclamer(2026, 11, [], 2026)
    expect(ex.map((e) => e.annee)).toEqual([2026])
    expect(ex[0].enCours).toBe(true)
    expect(ex[0].moisAttendus).toHaveLength(11)
  })

  it('l’année suivante, l’exercice tenu se réclame de nouveau tant qu’il n’est pas clos', () => {
    // Au 1er janvier 2027, 2026 est le premier exercice tenu : il se réclame en entier, comme n'importe quel exercice précédent.
    expect(exercicesAReclamer(2027, 0, [], 2026).map((e) => e.annee)).toEqual([2026, 2027])
    // … et cesse de l'être une fois clos, la première année ne fait que retirer.
    expect(exercicesAReclamer(2027, 0, [2026], 2026).map((e) => e.annee)).toEqual([2027])
  })

  it('une première année plus ancienne que l’exercice précédent ne change rien', () => {
    expect(exercicesAReclamer(2026, 8, [], 2020).map((e) => e.annee)).toEqual([2025, 2026])
    expect(exercicesAReclamer(2026, 8, [], 2025).map((e) => e.annee)).toEqual([2025, 2026])
  })

  it('NON DITE (nulle), la règle d’hier à l’identique, à l’octet près', () => {
    const hier = (annee: number, mois: number, closes: number[]) => {
      const ex = []
      if (!closes.includes(annee - 1)) ex.push({ annee: annee - 1, moisAttendus: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], enCours: false })
      ex.push({ annee, moisAttendus: Array.from({ length: mois }, (_, i) => i + 1), enCours: true })
      return ex
    }
    for (const [annee, mois, closes] of [[2026, 8, [2025]], [2027, 0, []], [2026, 8, [2024]], [2026, 3, []]] as [number, number, number[]][]) {
      expect(exercicesAReclamer(annee, mois, closes, null)).toEqual(hier(annee, mois, closes))
    }
  })

  // CABNEUF-Q5 : rien n'est réclamé avant la première année tenue, l'exercice en cours compris. Il reste rendu (les écrans lisent le
  // dernier), sans aucun mois attendu, sous `tenueDes` ; ses pièces et ses appels ne se réclament pas.
  it('une première année dite dans l’avenir : l’exercice en cours rendu sans aucun mois attendu, rien ne s’y réclame', () => {
    const ex = exercicesAReclamer(2026, 11, [], 2027)
    expect(ex).toEqual([{ annee: 2026, moisAttendus: [], enCours: true, tenueDes: 2027 }])
    expect(piecesEtAppelsReclames(ex[0])).toBe(false)
    expect(exercicesAReclamer(2026, 0, [], 2028)).toEqual([{ annee: 2026, moisAttendus: [], enCours: true, tenueDes: 2028 }])
    // L'année tenue elle-même, et après : comme hier, sans `tenueDes`.
    expect(exercicesAReclamer(2027, 1, [2026], 2027)).toEqual([{ annee: 2027, moisAttendus: [1], enCours: true }])
  })

  it('CABNEUF-Q5 : un dossier créé le 19/12/2026 pour une tenue de 2027 — rien à envoyer, ni relevé, ni appel, ni pièce', () => {
    const points = pointsAEnvoyer({
      exercices: exercicesAReclamer(2026, 11, [], 2027), anneeEnCours: 2026, lignes: [], cotisations: [], depots: [],
      entieres: { releves: true, cotisations: true, depots: true },
    })
    expect(points).toEqual([expect.objectContaining({
      id: 'banque-2026', ok: true, pasEncoreAttendu: true, tenueDes: 2027, detail: 'Rien à envoyer avant janvier 2027',
    })])
    expect(comptesDesPoints(points)).toEqual({ lus: 0, recus: 0, manquants: 0, illisibles: 0 })
    expect(rienAEnvoyerEncore(points, 2026)).toBe('Rien à envoyer avant janvier 2027')
    expect(reserveCloturesInconnues('refusée', 2026, { technique: false, premiereAnneeTenue: 2027 })).toBeNull()
  })

  it('une valeur qui n’est pas une année entière se lit « non dite » : le côté qui demande un document de trop', () => {
    expect(exercicesAReclamer(2026, 8, [], Number.NaN).map((e) => e.annee)).toEqual([2025, 2026])
    expect(exercicesAReclamer(2026, 8, [], 2025.5).map((e) => e.annee)).toEqual([2025, 2026])
  })
})

describe('reserveCloturesInconnues — la première année tenue (NEUF3-Q3)', () => {
  it('dit la clôture qu’on n’a pas pu lire quand l’exercice précédent se réclame, dans les deux registres', () => {
    const technique = reserveCloturesInconnues('lecture refusée', 2026, { technique: true, premiereAnneeTenue: null })
    expect(technique).toContain("l'exercice 2025 est clôturé")
    expect(technique).toContain('il reste donc réclamé ci-dessous')
    expect(reserveCloturesInconnues('lecture refusée', 2026, { technique: false, premiereAnneeTenue: null })).toContain('déjà clôturée par ton cabinet')
    // Tenu depuis avant l'exercice précédent : la phrase d'hier.
    expect(reserveCloturesInconnues('lecture refusée', 2026, { technique: true, premiereAnneeTenue: 2024 })).toBe(technique)
  })

  it('se TAIT quand l’exercice précédent n’est pas réclamé : « il reste donc réclamé » serait faux', () => {
    expect(reserveCloturesInconnues('lecture refusée', 2026, { technique: true, premiereAnneeTenue: 2026 })).toBeNull()
    expect(reserveCloturesInconnues('lecture refusée', 2026, { technique: false, premiereAnneeTenue: 2026 })).toBeNull()
  })

  it('se tait toujours quand la lecture a réussi, première année dite ou non', () => {
    expect(reserveCloturesInconnues(null, 2026, { technique: true, premiereAnneeTenue: null })).toBeNull()
    expect(reserveCloturesInconnues(null, 2026, { technique: true, premiereAnneeTenue: 2024 })).toBeNull()
  })
})

describe('moisManquantsDe', () => {
  const lignes = [
    { date: '2026-01-15' }, { date: '2026-02-03' }, { date: '2026-02-28' },
    { date: '2025-07-01' }, { date: '2025-12-31' },
  ]

  it("ne retient que les mois de SON exercice", () => {
    const [precedent, courant] = exercicesAReclamer(2026, 3, [], null)
    // 2025 : douze mois attendus, juillet et décembre présents.
    expect(moisManquantsDe(precedent, lignes)).toEqual([1, 2, 3, 4, 5, 6, 8, 9, 10, 11])
    // 2026 : trois mois attendus, janvier et février présents.
    expect(moisManquantsDe(courant, lignes)).toEqual([3])
  })

  it("UNE LIGNE DE L'AUTRE ANNÉE NE COMBLE PAS UN MOIS", () => {
    // C'est l'appariement exact qui a déjà été fait de travers : un relevé de juillet 2025 ne vaut
    // pas relevé de juillet 2026. Le filtre d'année vit DANS le module, pas chez l'appelant.
    const [courant] = exercicesAReclamer(2026, 8, [2025], null)
    expect(courant.annee).toBe(2026)
    expect(moisManquantsDe(courant, [{ date: '2025-07-15' }])).toContain(7)
  })

  it('ne réclame rien quand aucun mois n’est encore révolu', () => {
    const [courant] = exercicesAReclamer(2027, 0, [2026], null)
    expect(courant.annee).toBe(2027)
    expect(moisManquantsDe(courant, [])).toEqual([])
  })
})

describe('pointsUtiles', () => {
  const points = [
    { annee: 2025, ok: true, id: 'banque' },
    { annee: 2025, ok: false, id: 'cotisations' },
    { annee: 2026, ok: true, id: 'banque' },
    { annee: 2026, ok: false, id: 'cotisations' },
  ]

  it("garde tous les points de l'exercice en cours, satisfaits compris", () => {
    // Ils disent où on en est (« 8/8 mois reçus »), ce qui est le métier de cet écran.
    expect(pointsUtiles(points, 2026).filter((p) => p.annee === 2026)).toHaveLength(2)
  })

  it("N'AFFICHE PAS UN POINT SATISFAIT D'UN EXERCICE RÉVOLU", () => {
    // Sans ce filtre, un dossier parfaitement à jour afficherait SIX points pour dire qu'il ne reste
    // rien — et une liste qui passe son temps à ne rien dire cesse d'être lue.
    expect(pointsUtiles(points, 2026).map((p) => `${p.annee}-${p.id}`))
      .toEqual(['2025-cotisations', '2026-banque', '2026-cotisations'])
  })

  it("un exercice révolu entièrement à jour disparaît de la liste", () => {
    const aJour = [{ annee: 2025, ok: true, id: 'a' }, { annee: 2026, ok: true, id: 'a' }]
    expect(pointsUtiles(aJour, 2026)).toHaveLength(1)
  })
})

// VUE-Q1 (A) : pour la Vue d'ensemble, un exercice validé compte comme clos, sans marque posée ; une liste vide des validés
// (illisible) laisse la règle d'hier.
describe('anneesQuiNeSeReclamentPlus', () => {
  it('réunit les exercices clos et les exercices validés, sans doublon, dans l’ordre', () => {
    expect(anneesQuiNeSeReclamentPlus([2024], [2025, 2024])).toEqual([2024, 2025])
    expect(anneesQuiNeSeReclamentPlus([], [])).toEqual([])
  })

  it('l’exercice précédent validé mais pas clos ne se réclame plus ; non validé, si', () => {
    expect(exercicesAReclamer(2026, 0, anneesQuiNeSeReclamentPlus([], [2025]), null).map((e) => e.annee)).toEqual([2026])
    expect(exercicesAReclamer(2026, 0, anneesQuiNeSeReclamentPlus([], [2024]), null).map((e) => e.annee)).toEqual([2025, 2026])
  })
})

// PRAT-Q2 (A), 02/12/2026 : un point dont la liste n'est pas lue en entier ne dit ni « reçu » ni « en attente », et ne compte pas.
describe('pointsAEnvoyer — une liste lue en partie ne dit rien de son point', () => {
  const exercices = exercicesAReclamer(2026, 8, [2025], null)
  const entieres = { releves: true, cotisations: true, depots: true }
  const base = { exercices, anneeEnCours: 2026, lignes: [], cotisations: [], depots: [] }

  it('tout lu : les mots d’hier ; les cotisations lues en partie : « lecture incomplète », jamais « Aucun appel reçu »', () => {
    const lus = pointsAEnvoyer({ ...base, entieres })
    expect(lus.find((p) => p.id === 'cotisations-2026')).toMatchObject({ lu: true, ok: false, detail: 'Aucun appel reçu pour l’instant' })
    const enPartie = pointsAEnvoyer({ ...base, entieres: { ...entieres, cotisations: false } })
    expect(enPartie.find((p) => p.id === 'cotisations-2026')).toMatchObject({ lu: false, ok: false, detail: POINT_LU_EN_PARTIE })
    expect(enPartie.find((p) => p.id === 'banque-2026')).toMatchObject({ lu: true })
  })

  it('l’anneau ne compte que les points lus', () => {
    const points = pointsAEnvoyer({
      ...base, cotisations: [{ echeance: '2026-02-05' }], entieres: { releves: false, cotisations: true, depots: false },
    })
    expect(comptesDesPoints(points)).toEqual({ lus: 1, recus: 1, manquants: 0, illisibles: 2 })
  })
})

// JANV-Q4, décision du cabinet du 19/12/2026 : les pièces et les appels de l'année qui commence ne se réclament ni ne se comptent avant
// la fin de son premier mois, comme les relevés. « Maintenant » se lit au jour de Paris (`anneeEtMoisEcoules`), sous une horloge feinte :
// le 1er janvier à 0 h 30 à Paris est encore le 31 décembre en UTC, et le 1er février à 0 h 30, le 31 janvier.
describe('pointsAEnvoyer — les pièces et les appels de l’année en cours après son premier mois (JANV-Q4)', () => {
  afterEach(() => { vi.useRealTimers() })
  const entieres = { releves: true, cotisations: true, depots: true }

  function pointsAu(instant: string, o: { clotures?: number[]; premiereAnneeTenue?: number | null } = {}) {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(instant))
    const { annee, moisEcoules } = anneeEtMoisEcoules()
    const exercices = exercicesAReclamer(annee, moisEcoules, o.clotures ?? [], o.premiereAnneeTenue ?? null)
    return pointsAEnvoyer({ exercices, anneeEnCours: annee, lignes: [], cotisations: [], depots: [], entieres })
  }
  const ids = (points: { id: string }[]) => points.map((p) => p.id)

  it('le 1er janvier 2027 (0 h 30 à Paris) : ni « Factures et documents 2027 » ni « Appels de cotisation 2027 » ; 2026 réclamé en entier', () => {
    const points = pointsAu('2026-12-31T23:30:00Z')
    expect(ids(points)).toEqual(['banque-2026', 'cotisations-2026', 'depots-2026', 'banque-2027'])
    // Le relevé de 2027, sans mois attendu, ne compte pas dans l'anneau (JANV-Q6) : rien de ce qui commence ne se réclame ni ne se reçoit.
    expect(comptesDesPoints(points)).toEqual({ lus: 3, recus: 0, manquants: 3, illisibles: 0 })
    expect(points.find((p) => p.id === 'banque-2027')).toMatchObject({ pasEncoreAttendu: true, detail: 'Aucun mois encore terminé cette année' })
    expect(rienAEnvoyerEncore(points, 2027)).toBeNull()
  })

  it('le 31 janvier 2027 (23 h 30 à Paris) : toujours rien de 2027 que son relevé, rien à compter, la phrase à la place de l’anneau', () => {
    const points = pointsAu('2027-01-31T22:30:00Z', { clotures: [2026] })
    expect(ids(points)).toEqual(['banque-2027'])
    expect(comptesDesPoints(points)).toEqual({ lus: 0, recus: 0, manquants: 0, illisibles: 0 })
    expect(rienAEnvoyerEncore(points, 2027)).toBe('Rien à envoyer encore pour 2027')
  })

  it('JANV-Q6 : le relevé sans mois attendu ne compte ni lu, ni illisible, même sur un relevé lu en partie', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-01-01T09:00:00Z'))
    const points = pointsAEnvoyer({
      exercices: exercicesAReclamer(2027, 0, [2026], null), anneeEnCours: 2027, lignes: [], cotisations: [], depots: [],
      entieres: { releves: false, cotisations: true, depots: true },
    })
    expect(points).toEqual([expect.objectContaining({ id: 'banque-2027', lu: true, pasEncoreAttendu: true })])
    expect(comptesDesPoints(points)).toEqual({ lus: 0, recus: 0, manquants: 0, illisibles: 0 })
    expect(rienAEnvoyerEncore(points, 2027)).toBe('Rien à envoyer encore pour 2027')
  })

  it('JANV-Q6 : 2026 encore réclamé mais tout reçu — rien à compter, la phrase ; un point illisible, ni phrase ni anneau à zéro', () => {
    const lignes = Array.from({ length: 12 }, (_, i) => ({ date: `2026-${String(i + 1).padStart(2, '0')}-05` }))
    const base = {
      exercices: exercicesAReclamer(2027, 0, [], null), anneeEnCours: 2027, lignes,
      cotisations: [{ echeance: '2026-05-05' }], depots: [{ createdAt: '2026-06-01T10:00:00Z' }],
    }
    const recus = pointsAEnvoyer({ ...base, entieres })
    expect(ids(recus)).toEqual(['banque-2027'])
    expect(rienAEnvoyerEncore(recus, 2027)).toBe('Rien à envoyer encore pour 2027')
    const illisible = pointsAEnvoyer({ ...base, entieres: { ...entieres, cotisations: false } })
    expect(comptesDesPoints(illisible)).toEqual({ lus: 0, recus: 0, manquants: 0, illisibles: 1 })
    expect(rienAEnvoyerEncore(illisible, 2027)).toBeNull()
  })

  it('le 1er février 2027 (0 h 30 à Paris) : les deux points de 2027 se réclament comme hier', () => {
    const points = pointsAu('2027-01-31T23:30:00Z', { clotures: [2026] })
    expect(ids(points)).toEqual(['banque-2027', 'cotisations-2027', 'depots-2027'])
    expect(points.find((p) => p.id === 'cotisations-2027')).toMatchObject({ ok: false, detail: 'Aucun appel reçu pour l’instant' })
    expect(points.find((p) => p.id === 'depots-2027')).toMatchObject({ ok: false, detail: 'Aucun fichier déposé' })
    expect(points.find((p) => p.id === 'banque-2027')?.pasEncoreAttendu).toBeUndefined()
    expect(rienAEnvoyerEncore(points, 2027)).toBeNull()
  })

  it('la première année tenue s’applique toujours : tenu depuis 2027, le 1er janvier ne réclame rien de 2026', () => {
    expect(ids(pointsAu('2027-01-01T09:00:00Z', { premiereAnneeTenue: 2027 }))).toEqual(['banque-2027'])
  })

  it('piecesEtAppelsReclames : l’exercice révolu toujours, l’exercice en cours dès un mois attendu', () => {
    const [revolu, enCours] = exercicesAReclamer(2027, 0, [], null)
    expect(piecesEtAppelsReclames(revolu)).toBe(true)
    expect(piecesEtAppelsReclames(enCours)).toBe(false)
    expect(piecesEtAppelsReclames(exercicesAReclamer(2027, 1, [2026], null)[0])).toBe(true)
  })
})
