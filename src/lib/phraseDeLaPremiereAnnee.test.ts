import { describe, expect, it } from 'vitest'
import { AUCUN_EXERCICE_CLOS_NI_VALIDE as AUCUN, moisFinisDeLAnnee, phraseDeLaPremiereAnnee } from './phraseDeLaPremiereAnnee'
import { anneesQuiNeSeReclamentPlus, exercicesAReclamer } from './resteAEnvoyer'

// CABNEUF-Q4 : ce que le choix de la première année tenue réclame, au jour de Paris donné.
const clos = (...cloturees: number[]) => ({ cloturees, validees: [] })
const valides = (...validees: number[]) => ({ cloturees: [], validees })

describe('moisFinisDeLAnnee', () => {
  it('janvier 0, décembre 11', () => {
    expect(moisFinisDeLAnnee('2026-01-31')).toBe(0)
    expect(moisFinisDeLAnnee('2026-12-19')).toBe(11)
  })
})

describe('phraseDeLaPremiereAnnee', () => {
  it('l’année en cours : les mois finis comptés et le conseil de l’année suivante', () => {
    const p = phraseDeLaPremiereAnnee(2026, '2026-12-19', false, AUCUN)
    expect(p).toContain('Les relevés de chaque mois fini de 2026 seront réclamés : 11 mois à ce jour.')
    expect(p).toContain('Si la tenue commence en janvier 2027, choisissez 2027.')
  })
  it('un seul mois fini s’écrit au singulier ; en janvier, aucun', () => {
    expect(phraseDeLaPremiereAnnee(2026, '2026-02-10', false, AUCUN)).toContain('1 mois à ce jour')
    expect(phraseDeLaPremiereAnnee(2026, '2026-01-10', false, AUCUN)).toContain('Aucun mois de 2026 n’est encore fini')
  })
  // CABNEUF-Q5 : rien n'est réclamé avant la première année tenue, l'exercice en cours compris.
  it('l’année suivante : rien n’est réclamé avant janvier de cette année, l’exercice en cours compris', () => {
    expect(phraseDeLaPremiereAnnee(2027, '2026-12-19', false, AUCUN)).toBe(
      'Rien ne sera réclamé avant janvier 2027 : ni les relevés, ni les appels de cotisation, ni les pièces de 2026.',
    )
    expect(phraseDeLaPremiereAnnee(2027, '2026-02-19', false, AUCUN)).not.toMatch(/quand même|mois fini/)
    expect(phraseDeLaPremiereAnnee(2028, '2026-12-19', false, AUCUN)).toContain('Rien ne sera réclamé avant janvier 2028')
  })
  it('une année passée : l’exercice précédent entier et les mois finis de l’année', () => {
    expect(phraseDeLaPremiereAnnee(2025, '2026-12-19', false, AUCUN)).toContain('les 12 mois de 2025 et 11 mois finis de 2026')
  })
  // Le parcours du cabinet rejoué les 05 et 20/01/2027 : en janvier, « choisissez 2028 » n'avait plus d'objet, et une année passée
  // disait « 0 mois fini de 2027 ».
  it('en janvier : le conseil nomme l’exercice qui vient de finir, jamais l’année suivante', () => {
    const p = phraseDeLaPremiereAnnee(2027, '2027-01-05', false, AUCUN)
    expect(p).toBe('Aucun mois de 2027 n’est encore fini : rien n’est réclamé avant la fin de janvier. Si la tenue commence avec 2026, l’exercice qui vient de finir, choisissez 2026.')
    expect(p).not.toContain('2028')
    expect(phraseDeLaPremiereAnnee(2026, '2027-01-20', false, AUCUN)).toBe('Les relevés des 12 mois de 2026 seront réclamés ; aucun mois de 2027 n’est encore fini.')
    expect(phraseDeLaPremiereAnnee(2026, '2027-01-31', false, AUCUN)).not.toMatch(/0 mois/)
    // Dès février, le conseil d'hier.
    expect(phraseDeLaPremiereAnnee(2027, '2027-02-01', false, AUCUN)).toContain('Si la tenue commence en janvier 2028, choisissez 2028.')
  })
  it('suit le jour passé, jamais celui du chargement d’un module', () => {
    expect(phraseDeLaPremiereAnnee(2027, '2027-06-01', false, AUCUN)).toContain('Les relevés de chaque mois fini de 2027 seront réclamés : 5 mois')
  })
  // PREMIERE-ANNEE-JANV-Q1 (B), préparée : levé, en janvier, l'année précédente (celle que « Nouveau dossier » propose) dit aussi l'autre
  // choix ; tout le reste au caractère près comme baissé.
  it('levé : en janvier, l’année précédente dit l’autre choix ; ailleurs, rien ne change', () => {
    expect(phraseDeLaPremiereAnnee(2026, '2027-01-05', true, AUCUN)).toBe('Les relevés des 12 mois de 2026 seront réclamés ; aucun mois de 2027 '
      + 'n’est encore fini. Si la tenue ne commence qu’avec 2027, choisissez 2027 : rien de 2026 ne sera réclamé.')
    for (const [annee, jour] of [[2027, '2027-01-05'], [2025, '2027-01-05'], [2026, '2027-02-01'], [2027, '2027-06-01'], [2028, '2027-12-19']] as const) {
      expect(phraseDeLaPremiereAnnee(annee, jour, true, AUCUN), `${annee} le ${jour}`).toBe(phraseDeLaPremiereAnnee(annee, jour, false, AUCUN))
    }
  })

  // an-exercice-propose#1 (relecture adverse du 01/01/2027) : l'exercice précédent clos ou validé ne se réclame plus
  // (`exercicesAReclamer`, VUE-Q1 (A)) ; la phrase le réclamait encore, et conseillait de changer l'année pour le taire.
  it('ne réclame pas l’exercice précédent clos ou validé, ni ne conseille de changer l’année', () => {
    const enJanvier = phraseDeLaPremiereAnnee(2026, '2027-01-15', true, clos(2026))
    expect(enJanvier).not.toContain('12 mois de 2026')
    expect(enJanvier).not.toContain('rien de 2026 ne sera réclamé')
    expect(enJanvier).toBe('L’exercice 2026, clos ou validé, ne se réclame plus. Aucun mois de 2027 n’est encore fini : rien n’est réclamé '
      + 'avant la fin de janvier.')
    const enJuin = phraseDeLaPremiereAnnee(2026, '2027-06-01', true, clos(2026))
    expect(enJuin).not.toContain('12 mois de 2026')
    expect(enJuin).toContain('Les relevés de chaque mois fini de 2027 seront réclamés : 5 mois à ce jour.')
    // Un autre exercice clos ne change rien ; l'année en cours et l'année suivante non plus.
    expect(phraseDeLaPremiereAnnee(2026, '2027-01-15', true, clos(2025))).toBe(phraseDeLaPremiereAnnee(2026, '2027-01-15', true, AUCUN))
    expect(phraseDeLaPremiereAnnee(2027, '2027-01-15', true, clos(2026))).toBe(phraseDeLaPremiereAnnee(2027, '2027-01-15', true, AUCUN))
    expect(phraseDeLaPremiereAnnee(2028, '2027-06-01', true, clos(2026))).toBe(phraseDeLaPremiereAnnee(2028, '2027-06-01', true, AUCUN))
  })
  it('nomme l’exercice précédent exactement quand `exercicesAReclamer` le réclame', () => {
    for (const annee of [2024, 2025, 2026, 2027, 2028]) {
      for (const jour of ['2027-01-15', '2027-06-01', '2027-12-19']) {
        for (const closes of [[], [2026], [2025], [2025, 2026]]) {
          const courante = Number(jour.slice(0, 4))
          const reclame = exercicesAReclamer(courante, moisFinisDeLAnnee(jour), closes, annee).some((e) => e.annee === courante - 1)
          const phrase = phraseDeLaPremiereAnnee(annee, jour, true, clos(...closes))
          expect(phrase.includes(`12 mois de ${courante - 1}`), `${annee} le ${jour}, clos ${closes.join(',')}`).toBe(reclame)
        }
      }
    }
  })
  // jourb-2#1 (relecture adverse du 01/01/2027) : validé sans être clos, l'exercice précédent ne se réclame plus au cabinet (l'union de
  // `anneesQuiNeSeReclamentPlus`), mais l'accueil du client et « Mes pièces » (`exercicesAReclamer` sur les seules clôtures) le
  // réclament encore ; la phrase disait « ne se réclame plus » sans bornes.
  it('validé sans être clos : l’exercice précédent ne se réclame plus au cabinet, et se réclame encore chez le client', () => {
    const duCabinet = exercicesAReclamer(2027, 5, anneesQuiNeSeReclamentPlus([], [2026]), 2026).map((e) => e.annee)
    const duClient = exercicesAReclamer(2027, 5, [], 2026).map((e) => e.annee)
    expect(duCabinet).not.toContain(2026)
    expect(duClient).toContain(2026)
    const enJuin = phraseDeLaPremiereAnnee(2026, '2027-06-01', true, valides(2026))
    expect(enJuin).toBe('L’exercice 2026, validé, ne se réclame plus à la Vue d’ensemble ni au tableau de bord ; « Mes pièces » et '
      + 'l’accueil de votre client le réclament jusqu’à sa clôture. Les relevés de chaque mois fini de 2027 seront réclamés : 5 mois à ce jour.')
    expect(enJuin).not.toContain('clos ou validé')
    const enJanvier = phraseDeLaPremiereAnnee(2025, '2027-01-15', true, valides(2026))
    expect(enJanvier).toContain('le réclament jusqu’à sa clôture. Aucun mois de 2027 n’est encore fini.')
    expect(enJanvier).not.toContain('rien n’est réclamé')
    // Clos (validé ou non) : la phrase d'hier, qui vaut pour chaque écran.
    const closEtValide = { cloturees: [2026], validees: [2026] }
    expect(phraseDeLaPremiereAnnee(2026, '2027-06-01', true, closEtValide)).toBe(phraseDeLaPremiereAnnee(2026, '2027-06-01', true, clos(2026)))
    expect(phraseDeLaPremiereAnnee(2026, '2027-06-01', true, clos(2026))).toContain('L’exercice 2026, clos ou validé, ne se réclame plus.')
    expect(exercicesAReclamer(2027, 5, [2026], 2026).map((e) => e.annee)).not.toContain(2026)
    // Un autre exercice validé ne change rien.
    expect(phraseDeLaPremiereAnnee(2026, '2027-06-01', true, valides(2025))).toBe(phraseDeLaPremiereAnnee(2026, '2027-06-01', true, AUCUN))
  })
})
