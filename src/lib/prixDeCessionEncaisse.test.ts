import { describe, expect, it } from 'vitest'
import { formeDuGroupe } from './pluriel'
import type { PartDuReleve } from './partsDuReleve'
import {
  MESSAGE_DES_PRIX_DE_CESSION_AU_DELA, MESSAGE_DES_PRIX_DE_CESSION_ENCAISSES, detailDuPrixDeCessionAuDela, detailDuPrixDeCessionEncaisse,
  estUnePartDuPrixDeCession, estUneRecetteDuPrixDeCession, gabaritDesPrixDeCession, nombreDeSourcesDuPrix, piecesDuPrixDeCession,
  prixDeCessionDuDossier, prixDeCessionEncaisses, SANS_AUTRE_SOURCE_DU_PRIX, sourcesHorsDuPrixDeCession, totalDesPrixDeLExercice,
} from './prixDeCessionEncaisse'
import { paiementsDesPieces } from './rattachement'
import { recetteDeCaisse, type RecetteDeCaisse } from './recettesDeCaisse'
import { SORTIES_ABSENTES, type SortiesDuRegistre } from './sortieDImmobilisation'
import type { SortieEnBase } from './sortieDImmobilisationEnBase'
import type { Categorie, LigneBancaire } from './types'
import { piece as pieceFictive } from '../test/compositionsAuPlan'

// LE CLASSEMENT « PRIX DE CESSION ENCAISSÉ » (CONC-SORTIE-Q1 (A), 12/12/2026 ; conception 63, § 9) : les cas limites, en centimes
// entiers. Les moteurs qui le lisent (la 2035, la concordance, les préalables) sont éprouvés de bout en bout par
// prixDeCessionEnTresorerie.test.ts.

let n = 0
const ligne = (date: string, montant: number): LigneBancaire => ({
  id: `l${++n}`, dossier_id: 'd1', compte_bancaire_id: 'cb', date, libelle: 'VIR ACHETEUR', montant, statut: 'rapprochee', piece_id: null,
  cotisation_id: null, categorie_id: 'c-prix', taux_tva: null, prelevement_personnel: false, source_fichier: null, libelle_brut: null,
  emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false,
  compte_bilan: null, declaration_tva_id: null, id_externe: null, created_at: `${date}T09:00:00Z`, encaissements_de_factures: false,
})
/** Une part du relevé au 757 sans poste, de nature recette, telle que `partsDuReleve` la rend d'un crédit affecté. */
const part = (date: string, montant: number, o: Partial<PartDuReleve> = {}): PartDuReleve => ({
  ligne: ligne(date, montant), origine: 'affectation', libelle: 'Prix de cession', poste: null, nature: 'recette', compte: '757000',
  role: null, taux: null, montantPoste: montant, montantReleve: montant, ...o,
})
const sortie = (nature: SortieEnBase['nature'], date_sortie: string, prix: number): SortieEnBase => ({
  id: `s${++n}`, dossier_id: 'd1', immobilisation_id: `i${n}`, nature, date_sortie, prix, quote_part_numerateur: 1, quote_part_denominateur: 1,
  base_deductible: null, annees_sous_bareme: [], deduits_du_cumul_repris: null, exoneration_numerateur: null, exoneration_denominateur: null,
  modifiee_le: `${date_sortie}T09:00:00Z`,
})
const lues = (...sorties: SortieEnBase[]): SortiesDuRegistre => ({ etat: 'lues', sorties })
const classement = (annee: number, parts: PartDuReleve[], sorties: SortiesDuRegistre) => prixDeCessionEncaisses(annee, parts, sorties, '757000', SANS_AUTRE_SOURCE_DU_PRIX)
const resume = (c: ReturnType<typeof classement>) => c && [c.etat, c.encaisseCentimes, c.totalDesPrixCentimes, c.parts.length]

describe('le total des prix de l’exercice', () => {
  it('additionne en centimes les prix des cessions et des mises au rebut datées de l’exercice, jamais un retrait', () => {
    const sorties = lues(
      sortie('cession', '2026-03-01', 1200.10), sortie('mise_au_rebut', '2026-09-30', 150.05), sortie('retrait', '2026-05-01', 800),
      sortie('cession', '2025-12-31', 999), sortie('cession', '2027-01-01', 777),
    )
    expect(totalDesPrixDeLExercice(2026, sorties)).toBe(135015)
    expect(totalDesPrixDeLExercice(2025, sorties)).toBe(99900)
    expect(totalDesPrixDeLExercice(2026, SORTIES_ABSENTES)).toBe(0)
  })
})

describe('le classement d’un exercice', () => {
  it('est nul sans objet : un plan sans le compte, les sorties absentes, aucun prix de l’exercice, un prix nul, un retrait seul, aucune part', () => {
    const p = [part('2026-06-10', 1200)]
    expect(prixDeCessionEncaisses(2026, p, lues(sortie('cession', '2026-06-01', 1200)), null, SANS_AUTRE_SOURCE_DU_PRIX)).toBeNull()
    expect(classement(2026, p, SORTIES_ABSENTES)).toBeNull()
    expect(classement(2026, p, lues())).toBeNull()
    expect(classement(2026, p, lues(sortie('cession', '2026-06-01', 0)))).toBeNull()
    expect(classement(2026, p, lues(sortie('mise_au_rebut', '2026-06-01', 0)))).toBeNull()
    // Le retrait dans le patrimoine privé : sa valeur vénale est dans l'écriture de la sortie ; un crédit au 757 la doublerait.
    expect(classement(2026, p, lues(sortie('retrait', '2026-06-01', 1200)))).toBeNull()
    expect(classement(2026, [], lues(sortie('cession', '2026-06-01', 1200)))).toBeNull()
  })

  it('accepte le prix encaissé jusqu’au total, au centime près ; un centime de plus, aucune part', () => {
    const sorties = lues(sortie('cession', '2026-06-01', 1200))
    expect(resume(classement(2026, [part('2026-06-10', 1200)], sorties))).toEqual(['acceptes', 120000, 120000, 1])
    expect(resume(classement(2026, [part('2026-06-10', 1199.99)], sorties))).toEqual(['acceptes', 119999, 120000, 1])
    expect(resume(classement(2026, [part('2026-06-10', 1200.01)], sorties))).toEqual(['au_dela', 120001, 120000, 1])
  })

  it('deux cessions : le total des deux prix ; un prix nul ne retire rien, une mise au rebut vendue compte', () => {
    const sorties = lues(sortie('cession', '2026-03-01', 1200), sortie('cession', '2026-09-01', 0), sortie('mise_au_rebut', '2026-10-01', 800))
    const parts = [part('2026-03-05', 1200), part('2026-10-03', 800)]
    expect(resume(classement(2026, parts, sorties))).toEqual(['acceptes', 200000, 200000, 2])
    expect(resume(classement(2026, [...parts, part('2026-11-02', 0.01)], sorties))).toEqual(['au_dela', 200001, 200000, 3])
  })

  it('le prix encaissé en deux crédits : accepté ensemble, la somme au total', () => {
    const sorties = lues(sortie('cession', '2026-06-01', 1200))
    expect(resume(classement(2026, [part('2026-06-10', 700), part('2026-07-10', 500)], sorties))).toEqual(['acceptes', 120000, 120000, 2])
  })

  it('tout ou rien sur le NET : un encaissement en double puis rejeté reste dans le total, un net négatif ne l’est jamais', () => {
    const sorties = lues(sortie('cession', '2026-06-01', 1200))
    const rejete = [part('2026-06-10', 1200), part('2026-06-11', 1200), part('2026-06-15', -1200)]
    expect(resume(classement(2026, rejete, sorties))).toEqual(['acceptes', 120000, 120000, 3])
    // Un rejet seul (le prix encaissé l'an passé, défait cette année) : un net négatif, au-delà par construction.
    expect(resume(classement(2026, [part('2026-06-15', -50)], sorties))).toEqual(['au_dela', -5000, 120000, 1])
    // Zéro : le prix encaissé puis rendu en entier, accepté (rien ne reste au 757).
    expect(resume(classement(2026, [part('2026-06-10', 1200), part('2026-06-20', -1200)], sorties))).toEqual(['acceptes', 0, 120000, 2])
  })

  it('compte en centimes entiers, jamais en euros flottants', () => {
    // 0,10 + 0,20 font 0,30000000000000004 en flottant : au-delà d'un prix de 0,30 € si l'on additionnait des euros.
    expect(resume(classement(2026, [part('2026-06-10', 0.1), part('2026-06-11', 0.2)], lues(sortie('cession', '2026-06-01', 0.3)))))
      .toEqual(['acceptes', 30, 30, 2])
    // 0,07 × 100 fait 7,000000000000001 : chaque part s'arrondit au centime AVANT la somme, comme la 2035 et l'écriture.
    expect(resume(classement(2026, [part('2026-06-10', 0.07)], lues(sortie('cession', '2026-06-01', 0.07))))).toEqual(['acceptes', 7, 7, 1])
  })

  // CONC-SORTIE-Q2 (A), réponse du cabinet du 14/12/2026 (la question était tranchée (B) par défaut, ce cas le retenait) : accepté dans
  // l'exercice de l'encaissement, jusqu'au reste non encaissé des prix des autres exercices.
  describe('le prix encaissé dans un autre exercice que la sortie (CONC-SORTIE-Q2)', () => {
    const long = (c: ReturnType<typeof classement>) => c && [c.etat, c.encaisseCentimes, c.totalDesPrixCentimes, c.resteDesAutresExercicesCentimes, c.limiteCentimes]

    it('la cession de décembre encaissée en janvier : acceptée en 2027, dans la limite du prix de 2026 non encaissé', () => {
      const sorties = lues(sortie('cession', '2026-12-20', 1200))
      expect(long(classement(2027, [part('2027-01-05', 1200)], sorties))).toEqual(['acceptes', 120000, 0, 120000, 120000])
      // Aucune part en 2026 : rien à classer en 2026.
      expect(classement(2026, [part('2027-01-05', 1200)], sorties)).toBeNull()
      // Un euro de plus que le prix : au-delà, retenu.
      expect(long(classement(2027, [part('2027-01-05', 1201)], sorties))).toEqual(['au_dela', 120100, 0, 120000, 120000])
    })

    it('l’acompte reçu avant la cession : accepté dans l’exercice de l’acompte', () => {
      expect(long(classement(2026, [part('2026-12-28', 1200)], lues(sortie('cession', '2027-01-04', 1200)))))
        .toEqual(['acceptes', 120000, 0, 120000, 120000])
    })

    it('un acompte de 4 000 € et un solde de 6 000 € pour 10 000 € : chacun accepté ; 4 000 € et 8 000 € : les deux retenus (CONC-SORTIE-Q4)', () => {
      const sorties = lues(sortie('cession', '2026-06-15', 10000))
      const justes = [part('2025-12-10', 4000), part('2027-01-10', 6000)]
      expect(long(classement(2025, justes, sorties))).toEqual(['acceptes', 400000, 0, 400000, 400000])
      expect(long(classement(2027, justes, sorties))).toEqual(['acceptes', 600000, 0, 600000, 600000])
      // 2 000 € de trop, qui n'appartiennent ni à l'acompte ni au solde : tout ou rien, dans les deux exercices.
      const trop = [part('2025-12-10', 4000), part('2027-01-10', 8000)]
      expect(long(classement(2025, trop, sorties))).toEqual(['au_dela', 400000, 0, 200000, 200000])
      expect(long(classement(2027, trop, sorties))).toEqual(['au_dela', 800000, 0, 600000, 600000])
      expect(detailDuPrixDeCessionAuDela(classement(2027, trop, sorties)!)).toMatch(/: 8\s000,00\s€ encaissés, 2\s000,00\s€ de trop, pour 0,00\s€ de prix des cessions et des mises au rebut de l’exercice et 6\s000,00\s€ de prix d’autres exercices pas encore encaissés\./)
    })

    it('les prix de l’exercice de la sortie servent d’abord à ses propres encaissements : un exercice accepté hier l’est encore', () => {
      // 10 000 € encaissés en 2026, l'année de la cession, puis 10 000 € de plus en 2027 : 2026 reste accepté, 2027 est au-delà.
      const sorties = lues(sortie('cession', '2026-06-15', 10000))
      const parts = [part('2026-07-01', 10000), part('2027-01-10', 10000)]
      expect(long(classement(2026, parts, sorties))).toEqual(['acceptes', 1000000, 1000000, 0, 1000000])
      expect(classement(2027, parts, sorties)).toBeNull()
      // Un exercice au net négatif (un rejet sans le prix qu'il défait) ne libère rien pour les autres.
      const rejet = [part('2026-07-01', 10000), part('2027-01-10', -10000), part('2025-12-01', 5000)]
      expect(classement(2025, rejet, sorties)).toBeNull()
    })

    it('un exercice qui a ses propres prix ajoute le reste des autres', () => {
      // 2026 : une cession de 10 000 € non encaissée en 2026 ; 2027 : une cession de 5 000 €, et 15 000 € encaissés.
      const sorties = lues(sortie('cession', '2026-11-30', 10000), sortie('cession', '2027-03-01', 5000))
      expect(long(classement(2027, [part('2027-01-10', 10000), part('2027-03-02', 5000)], sorties)))
        .toEqual(['acceptes', 1500000, 500000, 1000000, 1500000])
      // La phrase dit le reste ; sans lui, celle d'hier.
      const c = classement(2027, [part('2027-01-10', 10000), part('2027-03-02', 5000)], sorties)!
      expect(detailDuPrixDeCessionEncaisse(c)).toMatch(/^2027 : 15\s000,00\s€ encaissés au 757000, pour 5\s000,00\s€ de prix des cessions et des mises au rebut de l’exercice et 10\s000,00\s€ de prix d’autres exercices pas encore encaissés\.$/)
    })
  })

  it('ne prend que les parts de l’exercice au compte des prix, sans poste, de nature recette, hors des rôles', () => {
    const sorties = lues(sortie('cession', '2026-06-01', 1200))
    const dehors = [
      part('2026-06-10', 300, { poste: 'Recettes' }), part('2026-06-10', 300, { compte: '706000' }), part('2026-06-10', 300, { compte: '757100' }),
      part('2026-06-10', 300, { nature: 'depense' }), part('2026-06-10', 300, { nature: null }), part('2026-06-10', 300, { compte: null }),
      part('2026-06-10', 300, { role: 'interets_emprunt', compte: '757000', origine: 'emprunt' }), part('2025-06-10', 300),
    ]
    expect(dehors.filter((p) => estUnePartDuPrixDeCession(p, '757000'))).toEqual([dehors[7]])
    const dedans = part('2026-06-10', 1200, { origine: 'ventilation' })
    const c = classement(2026, [...dehors, dedans], sorties)
    expect(resume(c)).toEqual(['acceptes', 120000, 120000, 1])
    expect(c?.parts[0]).toBe(dedans)
  })
})

describe('les classements du dossier', () => {
  it('un par exercice non validé qui en a un, du plus ancien au plus récent', () => {
    const sorties = lues(sortie('cession', '2025-04-01', 500), sortie('cession', '2026-06-01', 1200), sortie('cession', '2027-02-01', 90))
    const parts = [part('2027-02-03', 100), part('2026-06-10', 1200), part('2025-04-02', 500), part('2024-05-01', 10)]
    expect(prixDeCessionDuDossier(parts, sorties, '757000', [2025], SANS_AUTRE_SOURCE_DU_PRIX).map((c) => [c.annee, c.etat])).toEqual([[2026, 'acceptes'], [2027, 'au_dela']])
    expect(prixDeCessionDuDossier(parts, sorties, '757000', [], SANS_AUTRE_SOURCE_DU_PRIX).map((c) => c.annee)).toEqual([2025, 2026, 2027])
    expect(prixDeCessionDuDossier(parts, SORTIES_ABSENTES, '757000', [], SANS_AUTRE_SOURCE_DU_PRIX)).toEqual([])
    expect(prixDeCessionDuDossier(parts, sorties, null, [], SANS_AUTRE_SOURCE_DU_PRIX)).toEqual([])
  })

  it('retire de « catégorie sans poste » ce qu’un classement couvre, et rien d’autre', () => {
    const couverte = part('2026-06-10', 700)
    const c = classement(2026, [couverte], lues(sortie('cession', '2026-06-01', 1200)))!
    const categories = [
      { id: 'c-prix', compte_comptable: '757000', poste_2035: null }, { id: 'c-autre', compte_comptable: '628000', poste_2035: null },
    ]
    const lignes = [{ id: couverte.ligne.id, categorie_id: 'c-prix' }, { id: 'l-hors', categorie_id: 'c-prix' }, { id: 'l-vent', categorie_id: null }]
    const ventilations = [
      { ligne_bancaire_id: couverte.ligne.id, categorie_id: 'c-autre' }, { ligne_bancaire_id: couverte.ligne.id, categorie_id: 'c-prix' },
      { ligne_bancaire_id: 'l-vent', categorie_id: 'c-prix' },
    ]
    const r = sourcesHorsDuPrixDeCession([c], lignes, ventilations, categories, [], [])
    expect(r.lignes.map((l) => l.id)).toEqual(['l-hors', 'l-vent'])
    expect(r.ventilations).toEqual([ventilations[0], ventilations[2]])
    expect(sourcesHorsDuPrixDeCession([], lignes, ventilations, categories, [], [])).toEqual({ lignes, ventilations, pieces: [], operationsDeCaisse: [] })
  })
})

describe('les mots du classement', () => {
  it('disent le prix encaissé, et de combien le total est dépassé', () => {
    const sorties = lues(sortie('cession', '2026-06-01', 1200))
    const accepte = classement(2026, [part('2026-06-10', 1200)], sorties)!
    expect(detailDuPrixDeCessionEncaisse(accepte)).toBe('2026 : 1 200,00 € encaissés au 757000, pour 1 200,00 € de prix des cessions et des mises au rebut de l’exercice.')
    const auDela = classement(2026, [part('2026-06-10', 1200), part('2026-07-01', 1200)], sorties)!
    expect(detailDuPrixDeCessionAuDela(auDela)).toMatch(/^Dont 2 mouvements de 2026 classés au 757000 sans poste au-delà des prix des cessions de l’exercice : 2 400,00 € encaissés, 1 200,00 € de trop, pour 1 200,00 € de prix/)
    const negatif = classement(2026, [part('2026-06-15', -50)], sorties)!
    expect(detailDuPrixDeCessionAuDela(negatif)).toMatch(/^Dont 1 mouvement de 2026 classé au 757000 sans poste .* un net de -50,00 € — un rejet/)
    expect(formeDuGroupe(1, MESSAGE_DES_PRIX_DE_CESSION_ENCAISSES)).toMatch(/^mouvement du relevé rangé en « prix de cession encaissé » .* le porte .* il ne retient pas la validation\.$/)
    expect(formeDuGroupe(2, MESSAGE_DES_PRIX_DE_CESSION_ENCAISSES)).toMatch(/^mouvements du relevé rangés .* les porte .* ils ne retiennent pas la validation\.$/)
    expect(formeDuGroupe(2, MESSAGE_DES_PRIX_DE_CESSION_AU_DELA)).toBe('mouvements classés au compte des prix de cession au-delà des prix des cessions de leur exercice : la validation les retient')
  })
})

// CONC-SORTIE-Q3 (A), réponse du cabinet du 14/12/2026 : même classement, même limite, toutes les sources additionnées — le relevé,
// les recettes de caisse au compte des prix sans poste, et les pièces de vente dont la catégorie est à ce compte sans poste, comptées
// à la date de leur paiement (CGI, art. 93, 1). Les montants en centimes entiers, à la main.
describe('toutes les sources additionnées (CONC-SORTIE-Q3)', () => {
  const CATEGORIES: Categorie[] = [
    { id: 'c-prix', dossier_id: 'd1', code: 'prix', libelle: 'Prix de cession', ordre: 50, compte_comptable: '757000', poste_2035: null },
    { id: 'c-prix-recette', dossier_id: 'd1', code: 'prix_r', libelle: 'Prix (recette)', ordre: 51, compte_comptable: '757000', poste_2035: 'Recettes' },
    { id: 'c-honoraires', dossier_id: null, code: 'recettes', libelle: 'Honoraires', ordre: 2, compte_comptable: '706000', poste_2035: 'Recettes' },
  ]
  let o = 0
  const especes = (date: string, montant: number, categorie_id = 'c-prix'): RecetteDeCaisse =>
    recetteDeCaisse({ id: `o${++o}`, date, montant, categorie_id, taux_tva: null }, CATEGORIES, false)
  const autres = (recettesDeCaisse: RecetteDeCaisse[], pieces: ReturnType<typeof piecesDuPrixDeCession> = []) => ({ recettesDeCaisse, pieces })
  const SORTIE_1200 = lues(sortie('cession', '2026-06-01', 1200))

  it('700 € au relevé et 500 € en espèces pour un prix de 1 200 € : acceptés ensemble ; 600 € en espèces : 100 € de trop, retenus ensemble', () => {
    const releve = [part('2026-06-10', 700)]
    const ok = prixDeCessionEncaisses(2026, releve, SORTIE_1200, '757000', autres([especes('2026-06-12', 500)]))!
    expect([ok.etat, ok.encaisseCentimes, ok.limiteCentimes, ok.parts.length, ok.recettesDeCaisse.length, nombreDeSourcesDuPrix(ok)])
      .toEqual(['acceptes', 120000, 120000, 1, 1, 2])
    const trop = prixDeCessionEncaisses(2026, releve, SORTIE_1200, '757000', autres([especes('2026-06-12', 600)]))!
    expect([trop.etat, trop.encaisseCentimes]).toEqual(['au_dela', 130000])
    expect(detailDuPrixDeCessionAuDela(trop)).toMatch(/: 1.300,00.€ encaissés, 100,00.€ de trop, pour 1.200,00.€ /)
    expect(detailDuPrixDeCessionAuDela(trop)).toMatch(/2 encaissements de 2026 \(relevé, caisse ou pièce de vente\) classés au 757000 .* un encaissement qui n’est pas un prix de cession\. Dont 1 recette de caisse \(600,00.€, onglet Caisse\)\.$/)
    // Les espèces seules, sans le relevé : un classement quand même.
    expect(prixDeCessionEncaisses(2026, [], SORTIE_1200, '757000', autres([especes('2026-06-12', 1200)]))?.etat).toBe('acceptes')
  })

  it('une recette de caisse qui n’est pas au compte des prix sans poste n’y entre pas', () => {
    expect(estUneRecetteDuPrixDeCession(especes('2026-06-12', 500), '757000')).toBe(true)
    expect(estUneRecetteDuPrixDeCession(especes('2026-06-12', 500, 'c-prix-recette'), '757000')).toBe(false)
    expect(estUneRecetteDuPrixDeCession(especes('2026-06-12', 500, 'c-honoraires'), '757000')).toBe(false)
    expect(prixDeCessionEncaisses(2026, [], SORTIE_1200, '757000', autres([especes('2026-06-12', 5000, 'c-honoraires')]))).toBeNull()
  })

  it('une pièce de vente au compte des prix compte à la date de son paiement : 600 € le 20/12/2026, 600 € le 15/01/2027', () => {
    const p = pieceFictive({ id: 'p-vente', dossier_id: 'd1', type_piece: 'vente', categorie_id: 'c-prix', date_piece: '2026-12-01',
      montant_ht: 1200, montant_tva: 0, montant_ttc: 1200 })
    const paye = (id: string, date: string, montant: number) => ({ ...ligne(date, montant), id, piece_id: 'p-vente', categorie_id: null })
    const paiements = paiementsDesPieces([paye('l-a', '2026-12-20', 600), paye('l-b', '2027-01-15', 600)], [], [], [])
    const pieces = piecesDuPrixDeCession([p], CATEGORIES, paiements, false, '757000', () => false)
    expect(pieces.map((x) => [x.piece.id, x.date, x.centimes])).toEqual([['p-vente', '2026-12-20', 60000], ['p-vente', '2027-01-15', 60000]])
    const cession = lues(sortie('cession', '2026-12-01', 1200))
    const en2026 = prixDeCessionEncaisses(2026, [], cession, '757000', autres([], pieces))!
    const en2027 = prixDeCessionEncaisses(2027, [], cession, '757000', autres([], pieces))!
    expect([en2026.etat, en2026.encaisseCentimes, en2026.pieces.length]).toEqual(['acceptes', 60000, 1])
    // 2027 : aucun prix à lui ; le reste de 2026, 1 200 − 600 = 600 €, le couvre.
    expect([en2027.etat, en2027.encaisseCentimes, en2027.resteDesAutresExercicesCentimes, en2027.limiteCentimes]).toEqual(['acceptes', 60000, 60000, 60000])
    expect(detailDuPrixDeCessionEncaisse(en2027)).toMatch(/Dont 1 pièce de vente \(600,00.€, onglet Justificatifs\)\.$/)
    // Non payée : rien (la part sans paiement compte à la facture, sans date de paiement, comme la 2035).
    const sansPaiement = piecesDuPrixDeCession([p], CATEGORIES, paiementsDesPieces([], [], [], []), false, '757000', () => false)
    expect(sansPaiement.map((x) => [x.date, x.centimes])).toEqual([['2026-12-01', 120000]])
    // Ni paiement ni date : la part que rien ne date (la 2035 la dit « sans date ») n'est pas un encaissement.
    expect(piecesDuPrixDeCession([{ ...p, date_piece: null }], CATEGORIES, paiementsDesPieces([], [], [], []), false, '757000', () => false)).toEqual([])
    // Une pièce d'achat, une autre catégorie, une pièce sans montant, un plan sans le compte : aucune part.
    expect(piecesDuPrixDeCession([{ ...p, type_piece: 'achat' }], CATEGORIES, paiements, false, '757000', () => false)).toEqual([])
    expect(piecesDuPrixDeCession([{ ...p, categorie_id: 'c-prix-recette' }], CATEGORIES, paiements, false, '757000', () => false)).toEqual([])
    expect(piecesDuPrixDeCession([{ ...p, montant_ht: null, montant_tva: null, montant_ttc: null }], CATEGORIES, paiements, false, '757000', () => false)).toEqual([])
    expect(piecesDuPrixDeCession([p], CATEGORIES, paiements, false, null, () => false)).toEqual([])
    // La pièce citée par une facture reprise : ses seuls paiements (la part sans paiement retirée).
    expect(piecesDuPrixDeCession([p], CATEGORIES, paiementsDesPieces([paye('l-a', '2026-12-20', 600)], [], [], []), false, '757000', () => true)
      .map((x) => [x.date, x.centimes])).toEqual([['2026-12-20', 60000]])
  })

  it('les encaissements des autres exercices s’additionnent toutes sources : 600 € au relevé en 2026 et 600 € en espèces en 2027 pour 1 000 €', () => {
    const cession = lues(sortie('cession', '2026-06-01', 1000))
    const releve = [part('2026-06-10', 600)]
    const caisse = autres([especes('2027-01-10', 600)])
    expect(prixDeCessionEncaisses(2026, releve, cession, '757000', caisse)?.etat).toBe('acceptes')
    // 2027 : reste 1 000 − 600 = 400 € ; 600 € en espèces, 200 € de trop.
    const c = prixDeCessionEncaisses(2027, releve, cession, '757000', caisse)!
    expect([c.etat, c.encaisseCentimes, c.limiteCentimes]).toEqual(['au_dela', 60000, 40000])
    // La caisse de 2027 compte aussi comme encaissement d'un AUTRE exercice pour 2026 : 2026 garde ses propres prix d'abord.
    expect(prixDeCessionDuDossier(releve, cession, '757000', [], caisse).map((x) => [x.annee, x.etat])).toEqual([[2026, 'acceptes'], [2027, 'au_dela']])
  })

  it('retire de « catégorie sans poste » les pièces et les recettes de caisse couvertes, et rien d’autre', () => {
    const r = especes('2026-06-12', 500)
    const p = pieceFictive({ id: 'p-vente', dossier_id: 'd1', type_piece: 'vente', categorie_id: 'c-prix', montant_ttc: 700, montant_ht: 700, montant_tva: 0 })
    const c = prixDeCessionEncaisses(2026, [], SORTIE_1200, '757000', autres([r], [{ piece: p, date: '2026-06-10', centimes: 70000 }]))!
    const operations = [{ id: r.operationId, categorie_id: 'c-prix' }, { id: 'o-autre', categorie_id: 'c-prix' }]
    const pieces = [{ id: 'p-vente', categorie_id: 'c-prix' }, { id: 'p-autre', categorie_id: 'c-prix' }]
    const h = sourcesHorsDuPrixDeCession([c], [], [], CATEGORIES, pieces, operations)
    expect(h.pieces.map((x) => x.id)).toEqual(['p-autre'])
    expect(h.operationsDeCaisse.map((x) => x.id)).toEqual(['o-autre'])
  })

  it('le gabarit : celui d’hier pour le relevé seul, « encaissement » dès que la caisse ou une pièce porte le prix', () => {
    const seul = classement(2026, [part('2026-06-10', 700)], SORTIE_1200)!
    const mixte = prixDeCessionEncaisses(2026, [part('2026-06-10', 700)], SORTIE_1200, '757000', autres([especes('2026-06-12', 500)]))!
    expect(gabaritDesPrixDeCession([seul], MESSAGE_DES_PRIX_DE_CESSION_ENCAISSES)).toBe(MESSAGE_DES_PRIX_DE_CESSION_ENCAISSES)
    expect(formeDuGroupe(2, gabaritDesPrixDeCession([mixte], MESSAGE_DES_PRIX_DE_CESSION_ENCAISSES)))
      .toMatch(/^encaissements \(relevé, caisse ou pièce de vente\) rangés en « prix de cession encaissé »/)
    expect(formeDuGroupe(1, gabaritDesPrixDeCession([mixte], MESSAGE_DES_PRIX_DE_CESSION_AU_DELA)))
      .toMatch(/^encaissement \(relevé, caisse ou pièce de vente\) classé au compte des prix de cession/)
    expect(detailDuPrixDeCessionEncaisse(seul)).not.toMatch(/Dont/)
  })
})
