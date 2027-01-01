import { describe, expect, it } from 'vitest'
import { debutDeLActiviteLu, joursDActivite, jugerLeRegimeSpecial, phraseDuRegimeSpecial, SEUILS_DU_REGIME_SPECIAL_BNC, type EntreesDuRegimeSpecial } from './regimeSpecialBnc'

// BNC-138 : le régime de N se lit des recettes de N-1, puis de N-2 (CGI, art. 102 ter) ; muet sur ce qu'il ne sait pas.

const recettes = (parAnnee: Record<number, number>) => (debut: string) => parAnnee[Number(debut.slice(0, 4))] ?? 0

const entrees = (e: Partial<EntreesDuRegimeSpecial>): EntreesDuRegimeSpecial => ({
  annee: 2026, mode: 'tresorerie', chiffreDAffaires: recettes({ 2024: 5_000_000, 2025: 6_000_000 }),
  retranchements: () => 0, moisRecu: () => true, releve: [], debutActivite: { etat: 'lu', date: '2010-03-01' }, ...e,
})

describe('BNC-138 — le seuil du régime déclaratif spécial', () => {
  it('une table par millésime : 77 700 € de 2023 à 2025, 83 600 € de 2026 à 2028', () => {
    expect([2023, 2024, 2025].map((a) => SEUILS_DU_REGIME_SPECIAL_BNC[a])).toEqual([77_700, 77_700, 77_700])
    expect([2026, 2027, 2028].map((a) => SEUILS_DU_REGIME_SPECIAL_BNC[a])).toEqual([83_600, 83_600, 83_600])
  })

  it('N-1 sous le seuil, au centime près : micro', () => {
    expect(jugerLeRegimeSpecial(entrees({}))).toMatchObject({ etat: 'juge', verdict: 'micro', seuil: 83_600 })
    expect(jugerLeRegimeSpecial(entrees({ chiffreDAffaires: recettes({ 2024: 9_000_000, 2025: 8_360_000 }) }))).toMatchObject({ verdict: 'micro' })
  })

  it('N-1 au-dessus, N-2 sous : micro après dépassement ; les deux au-dessus : hors', () => {
    expect(jugerLeRegimeSpecial(entrees({ chiffreDAffaires: recettes({ 2024: 8_000_000, 2025: 8_360_001 }) }))).toMatchObject({ verdict: 'micro_apres_depassement' })
    expect(jugerLeRegimeSpecial(entrees({ chiffreDAffaires: recettes({ 2024: 9_000_000, 2025: 9_500_000 }) }))).toMatchObject({ verdict: 'hors' })
  })

  it('muet en engagement, sur un millésime sans seuil, un mois non couvert ou un crédit à traiter', () => {
    expect(jugerLeRegimeSpecial(entrees({ mode: 'engagement' }))).toEqual({ etat: 'muet' })
    expect(jugerLeRegimeSpecial(entrees({ annee: 2029 }))).toEqual({ etat: 'muet' })
    expect(jugerLeRegimeSpecial(entrees({ moisRecu: (m) => m !== '2024-07' }))).toEqual({ etat: 'muet' })
    expect(jugerLeRegimeSpecial(entrees({ releve: [{ date: '2025-03-02', montant: 120, statut: 'non_rapprochee' }] }))).toEqual({ etat: 'muet' })
    // Un débit à traiter ne change pas les recettes ; un crédit d'une autre année non plus.
    expect(jugerLeRegimeSpecial(entrees({ releve: [{ date: '2025-03-02', montant: -120, statut: 'non_rapprochee' }] })).etat).toBe('juge')
    expect(jugerLeRegimeSpecial(entrees({ releve: [{ date: '2026-03-02', montant: 120, statut: 'non_rapprochee' }] })).etat).toBe('juge')
  })

  it('des mots au conditionnel, à vérifier avec le client, jamais un conseil', () => {
    const micro = jugerLeRegimeSpecial(entrees({}))
    const hors = jugerLeRegimeSpecial(entrees({ chiffreDAffaires: recettes({ 2024: 9_000_000, 2025: 9_500_000 }) }))
    const apres = jugerLeRegimeSpecial(entrees({ chiffreDAffaires: recettes({ 2024: 8_000_000, 2025: 9_000_000 }) }))
    if (micro.etat !== 'juge' || hors.etat !== 'juge' || apres.etat !== 'juge') throw new Error('jugé attendu')
    expect(phraseDuRegimeSpecial(micro)).toMatch(/relèverait du micro-BNC\. Sauf option pour la déclaration contrôlée.*À vérifier avec le client\.$/)
    expect(phraseDuRegimeSpecial(hors)).toMatch(/relèverait de la déclaration contrôlée de plein droit\. À vérifier avec le client\.$/)
    expect(phraseDuRegimeSpecial(apres)).toMatch(/ferait sortir du régime en 2027/)
    for (const p of [micro, hors, apres].map((r) => phraseDuRegimeSpecial(r as Extract<typeof r, { etat: 'juge' }>))) {
      expect(p).not.toMatch(/conseill|devriez|il faut/i)
    }
  })

  // ── L'année du début d'activité (BOI-BNC-DECLA-20-10, § 132 à § 135) ──
  const juge = (e: Partial<EntreesDuRegimeSpecial>) => {
    const r = jugerLeRegimeSpecial(entrees(e))
    if (r.etat !== 'juge') throw new Error('jugé attendu')
    return r
  }

  it('§ 135 : un début le 1er août, 153 jours ; 50 000 € annualisés à 119 281 € dépassent 83 600 €', () => {
    expect(joursDActivite('2025-08-01')).toBe(153)
    expect(joursDActivite('2025-01-01')).toBe(365)
    expect(joursDActivite('2024-01-01')).toBe(365) // une année bissextile ne passe pas 365
    // N+1 (2026) : N (2025) ajusté dépasse, N-1 (2024) sans activité ⇒ encore micro (§ 134 : de plein droit).
    const n1 = juge({ annee: 2026, debutActivite: { etat: 'lu', date: '2025-08-01' }, chiffreDAffaires: recettes({ 2025: 5_000_000 }) })
    expect(n1.verdict).toBe('micro_apres_depassement')
    expect(n1.references).toEqual([
      { nature: 'ajustee', annee: 2025, recettes: 5_000_000, retranches: 0, debut: '2025-08-01', jours: 153 },
      { nature: 'sans_activite', annee: 2024 },
    ])
    // N+2 (2027) : N+1 à 85 000 € et N ajusté dépassent ⇒ la déclaration contrôlée (l'exemple du § 135, au seuil de 83 600 €).
    const n2 = juge({ annee: 2027, debutActivite: { etat: 'lu', date: '2025-08-01' }, chiffreDAffaires: recettes({ 2025: 5_000_000, 2026: 8_500_000 }) })
    expect(n2.verdict).toBe('hors')
    expect(phraseDuRegimeSpecial(n2).replace(/[\u00a0\u202f]/g, ' ')).toContain('50 000,00 € en 2025 (activité depuis le 01/08/2025, 153 jours : 119 281,00 € sur 365 jours)')
    expect(phraseDuRegimeSpecial(n2)).toContain('sauf activité saisonnière ou intermittente')
  })

  it('le prorata au centime : au seuil ajusté exact rien ne dépasse, un centime de plus dépasse', () => {
    // 83 600 € x 153 / 365 = 35 043,287… € : 3 504 328 centimes ne dépassent pas, 3 504 329 dépassent.
    const a = (c: number) => juge({ annee: 2027, debutActivite: { etat: 'lu', date: '2025-08-01' }, chiffreDAffaires: recettes({ 2025: c, 2026: 9_000_000 }) })
    expect(a(3_504_328).verdict).toBe('micro_apres_depassement')
    expect(a(3_504_329).verdict).toBe('hors')
    // Un début le 20 octobre : 73 jours, un cinquième d'année ; le seuil ajusté tombe juste (16 720,00 €) et ne se dépasse qu'au-delà.
    const b = (c: number) => juge({ annee: 2027, debutActivite: { etat: 'lu', date: '2025-10-20' }, chiffreDAffaires: recettes({ 2025: c, 2026: 9_000_000 }) })
    expect(joursDActivite('2025-10-20')).toBe(73)
    expect(b(1_672_000).verdict).toBe('micro_apres_depassement')
    expect(b(1_672_001).verdict).toBe('hors')
    // Sans le début, les mêmes recettes restent sous le seuil entier : c'est le défaut que l'ajustement corrige.
    expect(juge({ annee: 2027, debutActivite: { etat: 'lu', date: null }, chiffreDAffaires: recettes({ 2025: 3_504_329, 2026: 9_000_000 }) }).verdict).toBe('micro_apres_depassement')
  })

  it('l’année de création et la suivante : micro de plein droit, sans relevé exigé avant le début (§ 134)', () => {
    const creation = juge({ annee: 2026, debutActivite: { etat: 'lu', date: '2026-03-10' }, moisRecu: () => false })
    expect(creation.verdict).toBe('micro')
    expect(phraseDuRegimeSpecial(creation)).toMatch(/^Recettes hors taxes encaissées : aucune activité en 2024, aucune activité en 2025 ;/)
    // Les mois d'avant le début n'ont pas à être couverts ; celui du début, si.
    const debutAout = { etat: 'lu', date: '2025-08-01' } as const
    expect(jugerLeRegimeSpecial(entrees({ debutActivite: debutAout, moisRecu: (m) => m >= '2025-08' })).etat).toBe('juge')
    expect(jugerLeRegimeSpecial(entrees({ debutActivite: debutAout, moisRecu: (m) => m >= '2025-09' }))).toEqual({ etat: 'muet' })
    // Un début au 1er janvier ne s'ajuste pas ; une activité qui commence après l'année jugée ne se dit pas.
    expect(juge({ debutActivite: { etat: 'lu', date: '2025-01-01' } }).references[0].nature).toBe('entiere')
    expect(jugerLeRegimeSpecial(entrees({ debutActivite: { etat: 'lu', date: '2027-02-01' } }))).toEqual({ etat: 'muet' })
  })

  it('un début non saisi ou illisible : rien ne s’ajuste, et la phrase le dit', () => {
    for (const debutActivite of [{ etat: 'lu', date: null } as const, { etat: 'illisible' } as const]) {
      const r = juge({ debutActivite })
      expect(r.debutInconnu).toBe(true)
      expect(r.references.map((x) => x.nature)).toEqual(['entiere', 'entiere'])
      expect(phraseDuRegimeSpecial(r)).toContain('Début d’activité non saisi dans Cotisations : aucune année n’est ajustée')
    }
    expect(phraseDuRegimeSpecial(juge({}))).not.toMatch(/Début d’activité|saisonnière/)
  })

  it('le début lu pour CE dossier seulement ; absent, incomplet ou d’un autre dossier : illisible', () => {
    const lus = { dossierId: 'd1', etat: 'lus' as const, debutActivite: '2025-08-01', parExercice: new Map() }
    expect(debutDeLActiviteLu('d1', lus)).toEqual({ etat: 'lu', date: '2025-08-01' })
    expect(debutDeLActiviteLu('d1', { ...lus, debutActivite: null })).toEqual({ etat: 'lu', date: null })
    expect(debutDeLActiviteLu('d2', lus)).toEqual({ etat: 'illisible' })
    expect(debutDeLActiviteLu('d1', { dossierId: 'd1', etat: 'absents' })).toEqual({ etat: 'illisible' })
    expect(debutDeLActiviteLu('d1', { dossierId: 'd1', etat: 'incomplets', motif: 'x' })).toEqual({ etat: 'illisible' })
  })

  // MIC-015 (BOI-BNC-DECLA-20-10, § 80) : les débours et les rétrocessions versées se retranchent avant la comparaison au seuil.
  it('MIC-015 : les débours et les rétrocessions se retranchent du chiffre comparé au seuil, et la phrase le dit', () => {
    // L'exemple du § 80, à l'échelle du seuil de 2026 : 90 000 € encaissés dont 10 000 € rétrocédés, 80 000 € de recettes.
    const brut = entrees({ chiffreDAffaires: recettes({ 2024: 9_000_000, 2025: 9_000_000 }) })
    expect(jugerLeRegimeSpecial(brut)).toMatchObject({ verdict: 'hors' })
    const net = jugerLeRegimeSpecial({ ...brut, retranchements: recettes({ 2024: 1_000_000, 2025: 1_000_000 }) })
    expect(net).toMatchObject({ etat: 'juge', verdict: 'micro', recettesN1: 8_000_000, recettesN2: 8_000_000 })
    if (net.etat !== 'juge') throw new Error('jugé')
    expect(net.references[0]).toEqual({ nature: 'entiere', annee: 2025, recettes: 8_000_000, retranches: 1_000_000 })
    const phrase = phraseDuRegimeSpecial(net)
    expect(phrase).toContain('débours et honoraires rétrocédés retranchés')
    expect(phrase).toMatch(/80\s000,00\s€ en 2025/)
    // Rien de retranché : la phrase d'hier, sans un mot de plus.
    const r = jugerLeRegimeSpecial(entrees({}))
    if (r.etat !== 'juge') throw new Error('jugé')
    expect(phraseDuRegimeSpecial(r)).not.toContain('retranchés')
    // L'année du début : le net s'ajuste, jamais le brut (§ 132) — 60 000 € dont 10 000 € rétrocédés sur 153 jours.
    const debut = jugerLeRegimeSpecial(entrees({
      annee: 2026, debutActivite: { etat: 'lu', date: '2025-08-01' },
      chiffreDAffaires: recettes({ 2025: 6_000_000 }), retranchements: recettes({ 2025: 1_000_000 }),
    }))
    if (debut.etat !== 'juge') throw new Error('jugé')
    expect(debut.references[0]).toMatchObject({ nature: 'ajustee', recettes: 5_000_000, retranches: 1_000_000 })
    expect(debut.verdict).toBe('micro_apres_depassement')
  })
})

describe('Filet du 01/01/2027 — un crédit à traiter sur une borne de l’année de référence (CGI, art. 102 ter)', () => {
  // Pour 2027 (seuil 83 600 €) : 80 000 € comptés en 2026, 90 000 € en 2025. Un crédit de 5 000 € resté à traiter rend
  // 2026 illisible : au réel, 85 000 € et 90 000 €, tous deux au-delà — l'avis se tait plutôt que de dire « micro ».
  const e = (date: string) => entrees({
    annee: 2027, chiffreDAffaires: recettes({ 2025: 9_000_000, 2026: 8_000_000 }), releve: [{ date, montant: 5_000, statut: 'non_rapprochee' }],
  })

  it('un crédit à traiter du 31/12 ou du 1er janvier de N-1 rend l’avis muet', () => {
    expect(jugerLeRegimeSpecial(e('2026-12-31'))).toEqual({ etat: 'muet' })
    expect(jugerLeRegimeSpecial(e('2026-01-01'))).toEqual({ etat: 'muet' })
  })

  it('un crédit à traiter du 1er janvier de N ne touche pas N-1 : micro', () => {
    expect(jugerLeRegimeSpecial(e('2027-01-01'))).toMatchObject({ etat: 'juge', verdict: 'micro', seuil: 83_600 })
  })
})
