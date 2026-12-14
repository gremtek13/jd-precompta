import { describe, expect, it } from 'vitest'
import type { LectureDeLEtat } from './etatFactureElectroniqueLecture'
import { PLAFOND_DU_TABLEAU_DE_BORD } from './hausseDuChiffreDAffaires'
import { obligationsFacturationElectronique } from './statutTva'
import {
  LIBELLES_DES_ETATS, ORDRE_DES_LIGNES, PLAFOND_DE_LA_RECEPTION, csvDeLaReception, decompteDeLaReception, lignesDeLaReception,
  nomDuFichierDeLaReception, ongletDeLaLigne, compteDesNonCalcules, phraseDuDecompte, phraseDuProchainLot, prochainLot, receptionDuDossier,
  illisiblesARelire, phraseDesIllisibles,
} from './receptionDesDossiers'
import { ETAT_NEUF, adresseFictive, etatFictif } from '../test/etatFactureElectronique'

// LA RÉCEPTION DES FACTURES ÉLECTRONIQUES, DOSSIER PAR DOSSIER : chaque état, depuis la lecture de l'encart ; l'ordre ; le décompte
// qui ne se dit que de dossiers tous lus ; le plafond ; l'export. Données FICTIVES.
const AUJOURDHUI = '2026-12-04'
const lue = (lu = etatFictif()): LectureDeLEtat => ({ etat: 'lue', lu })
const SANS_PLATEFORME = etatFictif({ plateforme: ETAT_NEUF.plateforme })
const SANS_ADRESSE = etatFictif({ adresse: null })
const SUPERPDP_SEUL = etatFictif({ plateforme: ETAT_NEUF.plateforme, superpdp: { relie: true, depuis: '2026-09-01T08:00:00+00:00' } })
const A_VENIR = etatFictif({ adresse: adresseFictive({ prise_effet: '2027-01-15' }) })

describe('l’état d’un dossier', () => {
  it('prêt : une plateforme reliée (agréée ou Super PDP) et une adresse en vigueur', () => {
    expect(receptionDuDossier(lue(), AUJOURDHUI)).toEqual({ etat: 'pret', precision: null, motif: null })
    expect(receptionDuDossier(lue(SUPERPDP_SEUL), AUJOURDHUI).etat).toBe('pret')
  })

  it('ce qui manque, par la clé de l’encart', () => {
    expect(receptionDuDossier(lue(SANS_ADRESSE), AUJOURDHUI).etat).toBe('adresse_a_declarer')
    expect(receptionDuDossier(lue(SANS_PLATEFORME), AUJOURDHUI).etat).toBe('plateforme_a_relier')
    expect(receptionDuDossier(lue(ETAT_NEUF), AUJOURDHUI).etat).toBe('rien')
  })

  it('une adresse qui ne prend effet que plus tard n’est pas en vigueur, et sa date se dit', () => {
    expect(receptionDuDossier(lue(A_VENIR), AUJOURDHUI)).toEqual({
      etat: 'adresse_a_declarer', precision: 'L’adresse de réception déclarée ne prend effet que le 15/01/2027', motif: null,
    })
    const sansPlateforme = receptionDuDossier(lue({ ...A_VENIR, plateforme: ETAT_NEUF.plateforme }), AUJOURDHUI)
    expect(sansPlateforme.etat).toBe('rien')
    expect(sansPlateforme.precision).toContain('15/01/2027')
    // Le jour même de sa prise d'effet, elle reçoit.
    expect(receptionDuDossier(lue(A_VENIR), '2027-01-15').etat).toBe('pret')
  })

  it('une lecture refusée ou illisible n’est jamais « prêt » ni « rien », et le motif reste hors de la phrase', () => {
    expect(receptionDuDossier({ etat: 'refusee', motif: 'Accès refusé à ce dossier.' }, AUJOURDHUI))
      .toEqual({ etat: 'illisible', precision: null, motif: 'Accès refusé à ce dossier.' })
    expect(receptionDuDossier({ etat: 'illisible' }, AUJOURDHUI).etat).toBe('illisible')
    expect(receptionDuDossier({ etat: 'en_cours' }, AUJOURDHUI).etat).toBe('en_cours')
    expect(receptionDuDossier(null, AUJOURDHUI).etat).toBe('non_calcule')
  })

  it('aucun « non concerné » : la réception est due pour tout statut de TVA que l’application connaît', () => {
    for (const statut of [null, 'redevable', 'franchise', 'exonere'] as const) {
      const reception = obligationsFacturationElectronique(statut, statut === 'exonere' ? 'cgi_261_4_1' : null, 'mensuelle', false)
        .find((o) => o.cle === 'reception')
      expect(reception?.etat, String(statut)).toBe('due')
    }
    expect(Object.keys(LIBELLES_DES_ETATS)).not.toContain('non_concerne')
  })
})

describe('les lignes, leur ordre et leur décompte', () => {
  const dossiers = [
    { id: 'd1', nom: 'Alpha' }, { id: 'd2', nom: 'Bêta' }, { id: 'd3', nom: 'Gamma' }, { id: 'd4', nom: 'Delta' }, { id: 'd5', nom: 'Epsilon' },
  ]

  it('ceux qui demandent un geste d’abord, l’ordre de la liste à état égal', () => {
    const lectures = new Map<string, LectureDeLEtat>([
      ['d1', lue()], ['d2', lue(SANS_ADRESSE)], ['d3', lue(ETAT_NEUF)], ['d4', { etat: 'illisible' }], ['d5', lue(SANS_PLATEFORME)],
    ])
    const lignes = lignesDeLaReception(dossiers, lectures, AUJOURDHUI)
    expect(lignes.map((l) => [l.dossier.id, l.etat])).toEqual([
      ['d3', 'rien'], ['d5', 'plateforme_a_relier'], ['d2', 'adresse_a_declarer'], ['d4', 'illisible'], ['d1', 'pret'],
    ])
    expect(ORDRE_DES_LIGNES.slice(-2)).toEqual(['en_cours', 'non_calcule'])
  })

  it('le décompte se dit quand chaque dossier est lu', () => {
    const lectures = new Map<string, LectureDeLEtat>([
      ['d1', lue()], ['d2', lue(SANS_ADRESSE)], ['d3', lue(ETAT_NEUF)], ['d4', lue()], ['d5', lue(SANS_PLATEFORME)],
    ])
    const decompte = decompteDeLaReception(lignesDeLaReception(dossiers, lectures, AUJOURDHUI))
    expect(decompte).toEqual({ etat: 'compte', total: 5, parEtat: { rien: 1, plateforme_a_relier: 1, adresse_a_declarer: 1, illisible: 0, pret: 2 } })
    expect(phraseDuDecompte(decompte)).toBe('2 sur 5 dossiers sont prêts à recevoir ; 3 dossiers demandent un geste.')
  })

  it('un dossier illisible, pas encore calculé ou en cours tait le décompte, et la phrase dit pourquoi', () => {
    const lectures = new Map<string, LectureDeLEtat>([['d1', lue()], ['d2', { etat: 'refusee', motif: 'x' }], ['d3', { etat: 'en_cours' }]])
    const decompte = decompteDeLaReception(lignesDeLaReception(dossiers, lectures, AUJOURDHUI))
    expect(decompte).toEqual({ etat: 'muet', illisibles: 1, nonCalcules: 2, enCours: 1 })
    expect(phraseDuDecompte(decompte)).toBe(
      'Le décompte ne se dit pas : 1 dossier en cours de lecture, 1 dossier dont l’état n’a pas pu être lu, 2 dossiers pas encore calculés.',
    )
  })

  it('les phrases du décompte, au singulier, au pluriel, à zéro', () => {
    const compte = (pret: number, rien: number) =>
      phraseDuDecompte({ etat: 'compte', total: pret + rien, parEtat: { rien, plateforme_a_relier: 0, adresse_a_declarer: 0, illisible: 0, pret } })
    expect(compte(0, 0)).toBe('Aucun dossier suivi.')
    expect(compte(1, 0)).toBe('Le dossier suivi est prêt à recevoir.')
    expect(compte(0, 1)).toBe('Le dossier suivi n’est pas prêt à recevoir : il demande un geste.')
    expect(compte(3, 0)).toBe('Les 3 dossiers suivis sont prêts à recevoir.')
    expect(compte(0, 2)).toBe('Aucun des 2 dossiers suivis n’est prêt à recevoir ; 2 dossiers demandent un geste.')
    expect(compte(1, 1)).toBe('1 sur 2 dossiers est prêt à recevoir ; 1 dossier demande un geste.')
  })
})

describe('le plafond, les liens et l’export', () => {
  it('le plafond est celui de l’alerte du chiffre d’affaires, et un lot prend les suivants dans l’ordre de la liste', () => {
    expect(PLAFOND_DE_LA_RECEPTION).toBe(PLAFOND_DU_TABLEAU_DE_BORD)
    const dossiers = Array.from({ length: 25 }, (_, i) => ({ id: `d${i}`, nom: `D${i}` }))
    const premier = prochainLot(dossiers, new Set(), 10)
    expect(premier.map((d) => d.id)).toEqual(dossiers.slice(0, 10).map((d) => d.id))
    const second = prochainLot(dossiers, new Set(premier.map((d) => d.id)), 10)
    expect(second[0].id).toBe('d10')
    expect(prochainLot(dossiers, new Set(dossiers.slice(0, 20).map((d) => d.id)), 10)).toHaveLength(5)
    expect(compteDesNonCalcules(240)).toBe('240 dossiers non calculés')
    expect(compteDesNonCalcules(1)).toBe('1 dossier non calculé')
    expect(phraseDuProchainLot(15, 10)).toBe('« Calculer les suivants » en lit 10 de plus.')
    expect(phraseDuProchainLot(3, 10)).toBe('« Calculer les suivants » en lit 3 de plus.')
    expect(phraseDuProchainLot(1, 10)).toBe('« Calculer les suivants » le lit.')
  })

  it('une ligne qui demande un geste mène à Justificatifs, module ouvert ; toute autre à la Vue d’ensemble', () => {
    expect(ongletDeLaLigne('rien', true)).toBe('pieces')
    expect(ongletDeLaLigne('adresse_a_declarer', true)).toBe('pieces')
    expect(ongletDeLaLigne('plateforme_a_relier', false)).toBe('checklist')
    expect(ongletDeLaLigne('pret', true)).toBe('checklist')
    expect(ongletDeLaLigne('illisible', true)).toBe('checklist')
  })

  it('le CSV : BOM, point-virgule, la liste entière, un champ neutralisé', () => {
    const dossiers = [{ id: 'd1', nom: 'Alpha; et "fils"' }, { id: 'd2', nom: 'Bêta' }, { id: 'd3', nom: 'Gamma' }]
    const lignes = lignesDeLaReception(dossiers, new Map<string, LectureDeLEtat>([['d1', lue()], ['d2', lue(A_VENIR)]]), AUJOURDHUI)
    const csv = csvDeLaReception(lignes)
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    expect(csv.slice(1).split('\r\n')).toEqual([
      'Dossier;État de la réception;Précision',
      'Bêta;Plateforme reliée, adresse à déclarer;L’adresse de réception déclarée ne prend effet que le 15/01/2027',
      '"Alpha; et ""fils""";Prêt à recevoir;',
      'Gamma;Non calculé;',
    ])
    expect(nomDuFichierDeLaReception(AUJOURDHUI)).toBe('reception-des-dossiers-2026-12-04.csv')
  })
})

// FE-ILLISIBLES-Q1 (A) : « Relire les illisibles » ne relit que les lectures revenues refusées ou illisibles.
describe('les illisibles à relire', () => {
  const liste = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, nom: id.toUpperCase() }))
  it('les seules lectures refusées ou illisibles, dans l’ordre de la liste, au plus le plafond ; ni un lu, ni un non demandé', () => {
    const lectures = new Map<string, LectureDeLEtat>([
      ['a', lue()], ['b', { etat: 'refusee', motif: 'Accès refusé.' }], ['c', { etat: 'illisible' }],
      ['e', { etat: 'refusee', motif: 'Accès refusé.' }],
    ])
    expect(illisiblesARelire(liste, lectures, 10).map((d) => d.id)).toEqual(['b', 'c', 'e'])
    expect(illisiblesARelire(liste, lectures, 2).map((d) => d.id)).toEqual(['b', 'c'])
    expect(illisiblesARelire(liste, new Map([['a', lue()]]), 10)).toEqual([])
  })
  it('la phrase compte les illisibles, et dit le plafond quand il en laisse', () => {
    expect(phraseDesIllisibles(1, 10)).toBe('1 dossier dont l’état n’a pas pu être lu.')
    expect(phraseDesIllisibles(3, 10)).toBe('3 dossiers dont l’état n’a pas pu être lu.')
    expect(phraseDesIllisibles(12, 10)).toBe('12 dossiers dont l’état n’a pas pu être lu ; « Relire les illisibles » en relit 10 à la fois.')
  })
})
