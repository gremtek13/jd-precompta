import { describe, expect, it } from 'vitest'
import { premierReleveDeLaTenue, relevesAuTrenteEtUn, soldesDesRelevesQuiCouvrent } from './releveAuTrenteEtUn'
import type { ControleReleveBancaire, LigneBancaire } from './types'

// LE SOLDE DE LA BANQUE AU 31 DÉCEMBRE, LU SUR LES RELEVÉS (MVPD7-Q2) : la règle que la preuve du relevé de la Révision et la
// confrontation de la validation lisent toutes deux. La preuve est éprouvée par revisionPreuves.test.ts, la validation par
// prealablesValidation.test.ts ; ici, la règle seule, cas par cas. Des jeux FICTIFS.
const controle = (o: Partial<ControleReleveBancaire>): ControleReleveBancaire => ({
  id: 'r1', dossier_id: 'd1', compte_bancaire_id: 'cb-essai', source_fichier: null, solde_initial: 0, solde_final: 0, somme_mouvements: 0, ecart: 0,
  coherent: true, periode_debut: '2025-12-01', periode_fin: '2025-12-31', created_at: '2026-01-05T00:00:00Z', ...o,
})
type Mouvement = Pick<LigneBancaire, 'source_fichier' | 'montant' | 'date'>
const mouvement = (date: string, montant: number, source_fichier = 'chevauche.csv'): Mouvement => ({ date, montant, source_fichier })

describe('relevesAuTrenteEtUn', () => {
  it('prend le solde final du relevé qui finit le 31 décembre, en centimes entiers', () => {
    const r = relevesAuTrenteEtUn([controle({ solde_final: 1234.56 })], [], 2025)
    expect(r.soldes).toEqual([expect.objectContaining({ lu: 'solde_final', centimes: 123456, mouvementsModifies: false })])
  })

  it('préfère un relevé qui finit le 31 décembre à celui qui couvre ce jour', () => {
    const couvre = controle({ id: 'r2', periode_debut: '2025-12-15', periode_fin: '2026-01-15', solde_initial: 10 })
    const r = relevesAuTrenteEtUn([couvre, controle({ solde_final: 5 })], [], 2025)
    expect(r.soldes.map((s) => s.controle.id)).toEqual(['r1'])
    expect(r.regardes.map((c) => c.id)).toEqual(['r1'])
  })

  it('à défaut, le solde initial d’un relevé qui commence le 1er janvier suivant', () => {
    const r = relevesAuTrenteEtUn([controle({ periode_debut: '2026-01-01', periode_fin: '2026-01-31', solde_initial: -40.1 })], [], 2025)
    expect(r.soldes).toEqual([expect.objectContaining({ lu: 'solde_initial', centimes: -4010 })])
  })

  it('à défaut, le relevé à cheval : son solde initial et ses mouvements jusqu’au 31 décembre', () => {
    const couvre = controle({
      periode_debut: '2025-12-15', periode_fin: '2026-01-15', source_fichier: 'chevauche.csv', solde_initial: 100, somme_mouvements: -25.5,
    })
    // Un mouvement hors de sa période ne compte pas, quel que soit son fichier.
    const lignes = [mouvement('2025-12-20', 0.1), mouvement('2025-12-31', 0.2), mouvement('2026-01-02', -25.8), mouvement('2025-12-10', 99, 'autre.csv')]
    expect(relevesAuTrenteEtUn([couvre], lignes, 2025).soldes).toEqual([expect.objectContaining({ lu: 'corrige', centimes: 10030 })])
    // Ses mouvements ne font plus la somme contrôlée : son solde du 31 ne se calcule pas.
    expect(relevesAuTrenteEtUn([couvre], lignes.slice(1), 2025).soldes).toEqual([expect.objectContaining({ lu: null, raison: 'mouvements_modifies' })])
    // Sans nom de fichier, ses mouvements se retrouvent par la période (couverture-relue#1).
    expect(relevesAuTrenteEtUn([{ ...couvre, source_fichier: null }], lignes, 2025).soldes)
      .toEqual([expect.objectContaining({ lu: 'corrige', centimes: 10030 })])
  })

  // couverture-relue#1 : le dédoublonnage range un mouvement commun à deux relevés sous le nom du PREMIER fichier. Deux relevés
  // fidèles qui se recouvrent : décembre (du 1er au 31, « matin ») importé d'abord, puis un relevé du 15/12 au 15/01 dont les
  // mouvements de décembre sont gardés sous le nom du premier fichier. Avant : « mouvement retiré ou ajouté », et aucun solde.
  it('deux relevés fidèles qui se recouvrent : chacun relu sur les mouvements du compte de sa période', () => {
    const decembre = controle({
      id: 'r-dec', source_fichier: 'decembre.csv', periode_debut: '2025-12-01', periode_fin: '2025-12-31', solde_initial: 1000,
      solde_final: 1150, somme_mouvements: 150,
    })
    const chevauche = controle({
      id: 'r-chev', source_fichier: 'chevauche.csv', periode_debut: '2025-12-15', periode_fin: '2026-01-15', solde_initial: 1080,
      solde_final: 1100, somme_mouvements: 20, coherent: true,
    })
    const lignes = [
      mouvement('2025-12-05', 80, 'decembre.csv'),
      mouvement('2025-12-20', 100, 'decembre.csv'), // commun aux deux relevés, gardé sous le premier nom
      mouvement('2025-12-31', -30, 'decembre.csv'), // de même
      mouvement('2026-01-03', -50, 'chevauche.csv'),
    ]
    // Le relevé de décembre tient : son solde final, sans « mouvements modifiés ».
    expect(relevesAuTrenteEtUn([decembre, chevauche], lignes, 2025).soldes)
      .toEqual([expect.objectContaining({ lu: 'solde_final', centimes: 115000, mouvementsModifies: false })])
    // Le relevé à cheval seul : 1 080 + 100 − 30 = 1 150 au soir du 31 décembre.
    expect(relevesAuTrenteEtUn([chevauche], lignes, 2025).soldes).toEqual([expect.objectContaining({ lu: 'corrige', centimes: 115000 })])
    // Et lu derrière celui de décembre (la contradiction de banqueAuReleveRetenue) : le même solde.
    expect(soldesDesRelevesQuiCouvrent([decembre, chevauche], lignes, 2025)).toEqual([expect.objectContaining({ lu: 'corrige', centimes: 115000 })])
  })

  it('un relevé à cheval sous « la veille au soir » : ses mouvements du lendemain de son ouverture', () => {
    // Ouvert le 15 au soir : le mouvement du 15 est au relevé précédent, pas à lui.
    const veille = controle({
      id: 'r-v', periode_debut: '2025-12-15', periode_fin: '2026-01-15', solde_initial: 500, solde_final: 560, somme_mouvements: 60,
      convention_du_solde: 'veille_au_soir',
    })
    const lignes = [mouvement('2025-12-15', 7), mouvement('2025-12-20', 40), mouvement('2026-01-02', 20)]
    expect(relevesAuTrenteEtUn([veille], lignes, 2025).soldes).toEqual([expect.objectContaining({ lu: 'corrige', centimes: 54000 })])
    // Sans convention gardée ni chaînage : la seule sous laquelle il tient, ici « la veille au soir ».
    expect(relevesAuTrenteEtUn([{ ...veille, convention_du_solde: null }], lignes, 2025).soldes)
      .toEqual([expect.objectContaining({ lu: 'corrige', centimes: 54000 })])
    // Sous « matin », le même relevé ne tient plus (67 au lieu de 60).
    expect(relevesAuTrenteEtUn([{ ...veille, convention_du_solde: 'matin' }], lignes, 2025).soldes)
      .toEqual([expect.objectContaining({ lu: null, raison: 'mouvements_modifies' })])
  })

  // couverture-relue#2 : ouvert le 1er janvier « la veille au soir », son solde initial est celui du SOIR du 1er janvier.
  it('un relevé ouvert le 1er janvier « la veille au soir » ne dit pas le solde du 31 décembre', () => {
    const premier = controle({
      id: 'r-jan', periode_debut: '2026-01-01', periode_fin: '2026-01-31', solde_initial: 1200, solde_final: 1260, somme_mouvements: 60,
      convention_du_solde: 'veille_au_soir',
    })
    const lignes = [mouvement('2026-01-01', 200), mouvement('2026-01-10', 60)]
    const r = relevesAuTrenteEtUn([premier], lignes, 2025)
    expect(r).toEqual({ finissent: [], couvrent: [], regardes: [], soldes: [] })
    // Gardée « matin », il le dit : son solde initial.
    expect(relevesAuTrenteEtUn([{ ...premier, convention_du_solde: 'matin', somme_mouvements: 260 }], lignes, 2025).soldes)
      .toEqual([expect.objectContaining({ lu: 'solde_initial', centimes: 120000 })])
    // Sans convention gardée ni chaînage, la seule sous laquelle il tient la dit : ici « la veille au soir ».
    expect(relevesAuTrenteEtUn([{ ...premier, convention_du_solde: null }], lignes, 2025).soldes).toEqual([])
    // Lue au chaînage : le relevé de décembre finit le 1er janvier au même solde.
    const avant = controle({ id: 'r-dec', periode_debut: '2025-12-01', periode_fin: '2026-01-01', solde_initial: 1000, solde_final: 1200, somme_mouvements: 200 })
    expect(relevesAuTrenteEtUn([avant, { ...premier, convention_du_solde: null }], lignes, 2025).soldes.map((s) => s.controle.id)).toEqual(['r-dec'])
  })

  it('ne retient qu’un relevé qui boucle, et regarde celui qui ne boucle pas', () => {
    const r = relevesAuTrenteEtUn([controle({ coherent: false, ecart: 3 })], [], 2025)
    expect(r.soldes).toEqual([])
    expect(r.regardes.map((c) => c.id)).toEqual(['r1'])
  })

  it('ne retient rien d’un relevé d’un autre exercice', () => {
    expect(relevesAuTrenteEtUn([controle({ periode_debut: '2025-03-01', periode_fin: '2025-03-31' })], [], 2025))
      .toEqual({ finissent: [], couvrent: [], regardes: [], soldes: [] })
  })
})

describe('premierReleveDeLaTenue', () => {
  const mars = controle({ id: 'r-mars', periode_debut: '2025-03-01', periode_fin: '2025-03-31' })
  const janvier = controle({ id: 'r-jan', periode_debut: '2025-01-01', periode_fin: '2025-01-31' })

  it('rend le relevé qui commence le plus tôt, quel que soit l’ordre lu', () => {
    expect(premierReleveDeLaTenue([mars, janvier], null)?.id).toBe('r-jan')
  })

  it('écarte, après une reprise, les relevés qui finissent au plus tard le jour de la reprise', () => {
    expect(premierReleveDeLaTenue([mars, janvier], '2025-01-31')?.id).toBe('r-mars')
  })

  it('n’a rien sans relevé daté', () => {
    expect(premierReleveDeLaTenue([controle({ periode_debut: null, periode_fin: null })], null)).toBeUndefined()
  })
})
