import { describe, expect, it } from 'vitest'
import {
  AVIS_DE_LA_PROPOSITION, POSTE_DU_BLANCHISSAGE, articleLu, blanchissageDejaPasse, compteProposeDuBlanchissage,
  formulaireDuBlanchissage, libelleDuBlanchissage, montantDeLaTrace, refusDuBlanchissage, saisieVideDuBlanchissage,
  totalDuBlanchissage, traceDuBlanchissage, type ArticleSaisi, type SaisieDuBlanchissage,
} from './blanchissageADomicile'
import { MOTIF_AU_PLUS, refusDeLEcritureLibre } from './ecritureLibre'
import { saisieDuFormulaire } from './ecrituresLibresVue'

const article = (a: Partial<ArticleSaisi> = {}): ArticleSaisi => ({ designation: 'Blouses', piecesParSemaine: '5', semaines: '46', tarif: '2,50', ...a })
const saisie = (s: Partial<SaisieDuBlanchissage> = {}): SaisieDuBlanchissage => ({
  exercice: 2026, sourceDuTarif: 'Blanchisserie du quartier, tarif affiché relevé le 15/01/2026', articles: [article()], ...s,
})

describe('le blanchissage à domicile (BNC-067)', () => {
  it('évalue chaque article par pièces × semaines × prix unitaire, en centimes entiers', () => {
    expect(articleLu(article())).toEqual({ designation: 'Blouses', piecesParSemaine: 5, semaines: 46, tarifCentimes: 250, centimes: 57500 })
    const s = saisie({ articles: [article(), article({ designation: 'Pantalons', piecesParSemaine: '3', semaines: '46', tarif: '3,15' })] })
    expect(totalDuBlanchissage(s)).toBe(57500 + 3 * 46 * 315)
  })

  it('ne dit aucun total d’une saisie à moitié lue', () => {
    expect(totalDuBlanchissage(saisie({ articles: [article(), article({ tarif: 'deux euros' })] }))).toBeNull()
    expect(totalDuBlanchissage(saisie({ articles: [] }))).toBeNull()
    expect(traceDuBlanchissage(saisie({ articles: [article({ semaines: '0' })] }))).toBe('')
  })

  it('refuse avant le clic, article par article, sous ses mots', () => {
    expect(refusDuBlanchissage(saisie())).toEqual([])
    expect(refusDuBlanchissage(saisie({ sourceDuTarif: '  ' })).map((r) => r.cle)).toEqual(['sourceAbsente'])
    expect(refusDuBlanchissage(saisie({ articles: [] })).map((r) => r.cle)).toEqual(['aucunArticle'])
    const r = refusDuBlanchissage(saisie({ articles: [article(), article({ designation: '', piecesParSemaine: '0', semaines: '54', tarif: '0' })] }))
    expect(r.map((x) => [x.cle, x.article])).toEqual([['designation', 1], ['pieces', 1], ['semaines', 1], ['tarif', 1]])
    expect(refusDuBlanchissage(saisie({ articles: [article({ semaines: '53', piecesParSemaine: '999' })] }))).toEqual([])
    expect(refusDuBlanchissage(saisie({ articles: [article({ piecesParSemaine: '2.5' })] })).map((x) => x.cle)).toEqual(['pieces'])
    expect(refusDuBlanchissage(saisie({ articles: Array.from({ length: 21 }, () => article()) })).map((x) => x.cle)).toContain('tropDArticles')
  })

  it('refuse une trace qui ne tiendrait pas dans le motif', () => {
    const longs = Array.from({ length: 20 }, (_, i) => article({ designation: `${'Linge de soins numéro '.repeat(3)}${i}`.slice(0, 80) }))
    const s = saisie({ articles: longs })
    expect(traceDuBlanchissage(s).length).toBeGreaterThan(MOTIF_AU_PLUS)
    expect(refusDuBlanchissage(s).map((x) => x.cle)).toEqual(['traceTropLongue'])
    expect(formulaireDuBlanchissage(s, 'tresorerie', '618000', '108000')).toBeNull()
  })

  it('écrit la trace des calculs, ligne par ligne, avec la source du tarif', () => {
    const s = saisie({ articles: [article(), article({ designation: 'Tunique', piecesParSemaine: '1', semaines: '1', tarif: '1234,5' })] })
    expect(traceDuBlanchissage(s).split('\n')).toEqual([
      'Blanchissage à domicile du linge professionnel, exercice 2026, évalué d’après le tarif des blanchisseurs (BOI-BNC-BASE-40-20 § 30 ; BOI-BNC-BASE-40-60-30 § 360).',
      'Tarif retenu : Blanchisserie du quartier, tarif affiché relevé le 15/01/2026.',
      'Blouses : 5 pièces par semaine × 46 semaines × 2,50 € = 575,00 €.',
      'Tunique : 1 pièce par semaine × 1 semaine × 1 234,50 € = 1 234,50 €.',
      'Total évalué : 1 809,50 €.',
    ])
  })

  it('écrit un montant sans l’espace fine du format français', () => {
    expect(montantDeLaTrace(0)).toBe('0,00 €')
    expect(montantDeLaTrace(5)).toBe('0,05 €')
    expect(montantDeLaTrace(123456789)).toBe('1 234 567,89 €')
  })

  it('propose le compte de la charge des catégories rangées sous les frais divers de gestion, s’il est unique', () => {
    expect(compteProposeDuBlanchissage([{ compte_comptable: '618000', poste_2035: 'Autres frais divers de gestion' }])).toBe('618000')
    expect(compteProposeDuBlanchissage([
      { compte_comptable: '618000', poste_2035: 'Autres frais divers de gestion' },
      { compte_comptable: '618000', poste_2035: 'Frais divers de gestion' },
      { compte_comptable: '606100', poste_2035: 'Achats' },
    ])).toBe('618000')
    expect(compteProposeDuBlanchissage([
      { compte_comptable: '618000', poste_2035: 'Autres frais divers de gestion' },
      { compte_comptable: '628800', poste_2035: 'Frais divers de gestion' },
    ])).toBe('')
    expect(compteProposeDuBlanchissage([{ compte_comptable: '467000', poste_2035: 'Frais divers de gestion' }])).toBe('')
    expect(compteProposeDuBlanchissage([])).toBe('')
  })

  it('propose une écriture libre que le module de l’écriture libre accepte, en trésorerie', () => {
    const f = formulaireDuBlanchissage(saisie(), 'tresorerie', '618000', '108000')
    expect(f).not.toBeNull()
    if (f === null) return
    expect(f.date).toBe('2026-12-31')
    expect(f.libelle).toBe('Blanchissage à domicile 2026')
    expect(f.id).toBeNull()
    expect(f.pieceCiteeId).toBeNull()
    expect(f.avecExtourne).toBe(false)
    expect(f.motif).toBe(traceDuBlanchissage(saisie()))
    expect(f.lignes.map((l) => [l.compte, l.sens, l.montant, l.poste])).toEqual([
      ['618000', 'debit', '575,00', POSTE_DU_BLANCHISSAGE],
      ['108000', 'credit', '575,00', ''],
    ])
    const s = saisieDuFormulaire(f)
    expect(s.lignes.map((l) => l.centimes)).toEqual([57500, 57500])
    expect(refusDeLEcritureLibre(s, { mode: 'tresorerie', frontiere: '2025-12-31', ouverture: null, aujourdhui: '2027-01-15' })).toEqual([])
  })

  it('ne pose pas de poste de la 2035 en engagement', () => {
    const f = formulaireDuBlanchissage(saisie(), 'engagement', '618000', '455000')
    expect(f?.lignes.map((l) => l.poste)).toEqual(['', ''])
    expect(f?.lignes[1].compte).toBe('455000')
  })

  it('ne propose rien d’une saisie refusée', () => {
    expect(formulaireDuBlanchissage(saisie({ sourceDuTarif: '' }), 'tresorerie', '618000', '108000')).toBeNull()
    expect(formulaireDuBlanchissage(saisieVideDuBlanchissage(2026), 'tresorerie', '618000', '108000')).toBeNull()
  })

  it('dit une évaluation déjà passée pour l’exercice, et seulement pour lui', () => {
    const e = [{ exercice: 2026, libelle: libelleDuBlanchissage(2026) }]
    expect(blanchissageDejaPasse(e, 2026)).toBe(true)
    expect(blanchissageDejaPasse(e, 2027)).toBe(false)
    expect(blanchissageDejaPasse([{ exercice: 2026, libelle: 'Honoraires' }], 2026)).toBe(false)
    // Le libellé d'un autre exercice ne compte pas, même s'il nomme celui-ci (une écriture datée ailleurs).
    expect(blanchissageDejaPasse([{ exercice: 2027, libelle: libelleDuBlanchissage(2026) }], 2026)).toBe(false)
  })

  it('vouvoie le cabinet et ne nomme ni un patient ni une banque', () => {
    expect(AVIS_DE_LA_PROPOSITION).not.toMatch(/\btu\b|\bton\b|\bta\b/)
    expect(traceDuBlanchissage(saisie())).not.toMatch(/patient|banque/i)
  })
})

describe('Filet du 01/01/2027 — le montant du formulaire et la borne de la désignation', () => {
  it('écrit au formulaire le total exact d’un cas non rond, égal au total de la trace (filet-notes-de-frais-compta#1)', () => {
    // 1 × 45 × 249 = 11 205 centimes : un reste de 5, qui s'écrit « 05 », jamais « 50 ».
    const s1 = saisie({ articles: [article({ piecesParSemaine: '1', semaines: '45', tarif: '2,49' })] })
    const f1 = formulaireDuBlanchissage(s1, 'tresorerie', '618000', '108000')
    expect(f1?.lignes.map((l) => l.montant)).toEqual(['112,05', '112,05'])
    if (f1 === null) return
    expect(saisieDuFormulaire(f1).lignes.map((l) => l.centimes)).toEqual([11205, 11205])
    expect(totalDuBlanchissage(s1)).toBe(11205)
    expect(f1.motif).toContain('Total évalué : 112,05 €.')
    // 5 × 46 × 255 = 58 650 centimes : 586,50, sans arrondi à l'euro.
    const s2 = saisie({ articles: [article({ tarif: '2,55' })] })
    const f2 = formulaireDuBlanchissage(s2, 'tresorerie', '618000', '108000')
    expect(f2?.lignes.map((l) => l.montant)).toEqual(['586,50', '586,50'])
    if (f2 === null) return
    expect(saisieDuFormulaire(f2).lignes.map((l) => l.centimes)).toEqual([58650, 58650])
    expect(totalDuBlanchissage(s2)).toBe(58650)
  })

  it('accepte une désignation de 80 caractères et refuse celle de 81, des deux côtés (filet-notes-de-frais-compta#3)', () => {
    const d80 = 'B'.repeat(80)
    expect(articleLu(article({ designation: d80 }))?.centimes).toBe(57500)
    const s80 = saisie({ articles: [article({ designation: d80 })] })
    expect(refusDuBlanchissage(s80)).toEqual([])
    expect(formulaireDuBlanchissage(s80, 'tresorerie', '618000', '108000')).not.toBeNull()
    const d81 = 'B'.repeat(81)
    expect(articleLu(article({ designation: d81 }))).toBeNull()
    expect(refusDuBlanchissage(saisie({ articles: [article({ designation: d81 })] })).map((r) => r.cle)).toEqual(['designationTropLongue'])
  })
})
