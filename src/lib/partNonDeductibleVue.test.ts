import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PART_NON_DEDUCTIBLE_PREVUE, partAuCentime, partDUsageMixte } from './partNonDeductible'
import {
  COLONNES_DE_LA_PART, confirmationDeLaPose, confirmationDuRetraitDeLaPart, gestesDeLaPart, jugerLesRepas, jugerLUsageMixte,
  partDite, REFUS_DE_LA_GARDE_SOUS_LA_PART, SELECTION_DE_LA_PART, REFUS_DES_FONCTIONS_DE_LA_PART, type PartJugee, type PieceEtSaPart,
  saisieDeLaPartEnPlace, jugerLaPart, INVITE_DE_LA_RAISON,
} from './partNonDeductibleVue'

// LA PART NON DÉDUCTIBLE D'UNE PIÈCE, À L'ÉCRAN (conception 64, § 8, point 4) : le drapeau levé avec la migration, les refus de la base
// confrontés mot pour mot au texte de la migration (et toute la liste : un refus neuf de la base doit entrer ici), les arguments
// des appels aux paramètres des fonctions, les refus avant le clic sur la saisie telle qu'elle part, et les confirmations.

const lire = (chemin: string) => readFileSync(new URL(chemin, import.meta.url), 'utf8')
// La migration, à sa place d'export depuis la levée (le nom porte la version que l'outil lui a donnée), sinon préparée.
function migration(nom: string): string {
  for (const dossier of ['../../supabase/schema/', '../../supabase/preparees/']) {
    const chemin = new URL(dossier, import.meta.url)
    if (!existsSync(chemin)) continue
    const fichier = readdirSync(chemin).find((n) => new RegExp(`^\\d{14}_${nom}\\.sql$`).test(n))
    if (fichier) return readFileSync(new URL(fichier, chemin), 'utf8')
  }
  throw new Error(`migration ${nom} introuvable`)
}
const MIGRATION = migration('part_personnelle_des_pieces')
const FICHE = lire('../pages/dossier/FichePiece.tsx')
const enSql = (texte: string) => texte.replace(/'/g, "''")

const piece = (p: Partial<PieceEtSaPart> = {}): PieceEtSaPart => ({
  id: 'p1', dossier_id: 'd1', nom_fichier: 'restaurant.pdf', type_piece: 'achat', statut: 'a_valider', date_piece: '2026-03-12',
  montant_ttc: 40, part_personnelle_raison: null, part_personnelle_centimes: null, repas_nombre: null,
  repas_valeur_domicile_centimes: null, repas_limite_centimes: null, usage_pro_numerateur: null, usage_pro_denominateur: null,
  part_personnelle_posee_par: null, part_personnelle_posee_le: null, ...p,
})
const ok = (j: PartJugee) => { if (!j.ok) throw new Error(`refusée : ${j.refus}`); return j }
const refusDe = (j: PartJugee) => { if (j.ok) throw new Error('un refus était attendu'); return j.refus }

/** Le corps d'une fonction de la migration, de sa création à la suivante. */
function corps(nom: string): string {
  const debut = MIGRATION.search(new RegExp(`create function public\\.${nom}\\(`, 'i'))
  expect(debut, nom).toBeGreaterThan(0)
  const suite = MIGRATION.slice(debut + 10).search(/\ncreate (function|trigger)|\nrevoke execute/i)
  return MIGRATION.slice(debut, debut + 10 + suite)
}
const FONCTIONS = ['poser_part_des_repas', 'poser_part_d_usage_mixte', 'retirer_part_personnelle']

describe('la part non déductible à l’écran : le drapeau et le montage', () => {
  it('se lève avec la migration dans l’export, et seulement avec elle', () => {
    const exportee = existsSync(new URL('../../supabase/schema/', import.meta.url))
      && readdirSync(new URL('../../supabase/schema/', import.meta.url)).some((f) => /^\d{14}_part_personnelle_des_pieces\.sql$/.test(f))
    expect(PART_NON_DEDUCTIBLE_PREVUE).toBe(exportee)
    expect(PART_NON_DEDUCTIBLE_PREVUE).toBe(true)
  })

  it('la fiche d’une pièce monte la section une fois, sous le drapeau, pour un achat ou une note de frais', () => {
    expect(FICHE.match(/<PartNonDeductibleDeLaPiece /g)).toHaveLength(1)
    expect(FICHE).toMatch(/\{PART_NON_DEDUCTIBLE_PREVUE && piece !== null && \(piece\.type_piece === 'achat' \|\| piece\.type_piece === 'note_frais'\) && \(\s*<PartNonDeductibleDeLaPiece /)
  })
})

describe('la part non déductible à l’écran : les mots et les paramètres de la base', () => {
  it('chaque refus des trois fonctions est redit mot pour mot, et rien d’autre', () => {
    const dansLaBase = new Set(FONCTIONS.flatMap((f) => [...corps(f).matchAll(/raise exception '((?:[^']|'')*)'/g)].map((m) => m[1])))
    expect(dansLaBase.size).toBe(12)
    expect(new Set(Object.values(REFUS_DES_FONCTIONS_DE_LA_PART).map(enSql))).toEqual(dansLaBase)
  })

  it('le refus de la garde qu’une part posée annonce est celui de la base', () => {
    expect(corps('garder_part_personnelle')).toContain(`raise exception '${enSql(REFUS_DE_LA_GARDE_SOUS_LA_PART)}'`)
  })

  it('les colonnes relues portent les neuf de la migration', () => {
    const neuves = [...MIGRATION.matchAll(/add column (\w+)/g)].map((m) => m[1])
    expect(neuves).toHaveLength(9)
    for (const c of neuves) expect(COLONNES_DE_LA_PART).toContain(c)
    expect(SELECTION_DE_LA_PART).toBe(COLONNES_DE_LA_PART.join(', '))
  })

  it('les arguments de chaque appel sont les paramètres de sa fonction, dans leur ordre', () => {
    const parametres = (nom: string) => {
      const m = MIGRATION.match(new RegExp(`create function public\\.${nom}\\(([^)]*)\\)`, 'i'))
      return (m?.[1] ?? '').split(',').map((p) => p.trim().split(/\s+/)[0])
    }
    expect(Object.keys(ok(jugerLesRepas(piece(), '2')).appel.args)).toEqual(parametres('poser_part_des_repas'))
    expect(Object.keys(ok(jugerLUsageMixte(piece(), '70')).appel.args)).toEqual(parametres('poser_part_d_usage_mixte'))
    expect(parametres('retirer_part_personnelle')).toEqual(['p_piece_id'])
  })
})

describe('la part non déductible à l’écran : ce qui retient les gestes', () => {
  it('une pièce figée, puis validée, ne se touche plus ; puis le registre et le type, aux mots de la base', () => {
    const figee = gestesDeLaPart(piece({ statut: 'validee' }), { figeePar: 'L’exercice 2025 est validé', immobilisee: true })
    expect(figee.poser).toBe('L’exercice 2025 est validé : cette pièce justifie une écriture validée, sa part personnelle ne change plus.')
    expect(figee.retirer).toBe(figee.poser)
    const validee = gestesDeLaPart(piece({ statut: 'validee' }), { figeePar: null, immobilisee: false })
    expect(validee.poser).toMatch(/^Cette pièce est validée/)
    expect(validee.retirer).toBe(validee.poser)
    expect(gestesDeLaPart(piece(), { figeePar: null, immobilisee: true }).poser).toBe(REFUS_DES_FONCTIONS_DE_LA_PART.immobilisee)
    expect(gestesDeLaPart(piece({ type_piece: 'vente' }), { figeePar: null, immobilisee: false }).poser).toBe(REFUS_DES_FONCTIONS_DE_LA_PART.horsDesDepenses)
    expect(gestesDeLaPart(piece(), { figeePar: null, immobilisee: false })).toEqual({ poser: null, retirer: REFUS_DES_FONCTIONS_DE_LA_PART.aucunePart })
    const posee = piece({ part_personnelle_raison: 'repas', part_personnelle_centimes: 1650 })
    expect(gestesDeLaPart(posee, { figeePar: null, immobilisee: true })).toEqual({ poser: REFUS_DES_FONCTIONS_DE_LA_PART.immobilisee, retirer: null })
  })
})

describe('la part non déductible à l’écran : la saisie jugée telle qu’elle part', () => {
  it('les repas : trois repas d’une note de 40 € en 2026, les montants de l’année de la pièce', () => {
    const j = ok(jugerLesRepas(piece(), ' 3 '))
    // 3 × 21,40 = 64,20 de limite ; 3 × 5,50 = 16,50 au domicile : 40,00 − 16,50 = 23,50 déductibles.
    expect([j.personnelleCentimes, j.deductibleCentimes, j.phraseArrondi]).toEqual([1650, 2350, null])
    expect(j.appel).toEqual({
      fonction: 'poser_part_des_repas',
      args: { p_piece_id: 'p1', p_nombre: 3, p_millesime: 2026, p_valeur_domicile_centimes: 550, p_limite_centimes: 2140, p_part_centimes: 1650 },
    })
    expect(j.detail).toContain('3 repas de 2026')
  })

  it('les repas : l’invite, la saisie illisible, et les refus du module et de la base', () => {
    const vide = jugerLesRepas(piece(), '')
    expect(vide).toMatchObject({ ok: false, vide: true })
    expect(jugerLesRepas(piece(), '2,5')).toMatchObject({ ok: false, vide: false })
    expect(refusDe(jugerLesRepas(piece(), '0'))).toBe(REFUS_DES_FONCTIONS_DE_LA_PART.nombreDeRepas)
    expect(refusDe(jugerLesRepas(piece(), '1001'))).toBe(REFUS_DES_FONCTIONS_DE_LA_PART.nombreDeRepas)
    expect(refusDe(jugerLesRepas(piece({ montant_ttc: -12 }), '1'))).toBe(REFUS_DES_FONCTIONS_DE_LA_PART.avoirDeRepas)
    expect(refusDe(jugerLesRepas(piece({ montant_ttc: null }), '1'))).toBe(REFUS_DES_FONCTIONS_DE_LA_PART.avoirDeRepas)
    expect(refusDe(jugerLesRepas(piece({ date_piece: null }), '1')))
      .toBe("Les montants des repas sont ceux de l'année du repas, la date de la pièce (sans date) : relisez la date ou l'année.")
    expect(refusDe(jugerLesRepas(piece({ date_piece: '2024-06-01' }), '1'))).toMatch(/^Les montants des repas de 2024 ne sont pas saisis/)
  })

  it('l’usage mixte : un pourcentage entier, l’arrondi dit, l’avoir signé', () => {
    const j = ok(jugerLUsageMixte(piece({ montant_ttc: 123.45 }), '70 %'))
    expect([j.deductibleCentimes, j.personnelleCentimes]).toEqual([8641, 3704])
    expect(j.phraseArrondi).toMatch(/arrondie au centime inférieur/)
    expect(j.appel).toEqual({ fonction: 'poser_part_d_usage_mixte', args: { p_piece_id: 'p1', p_numerateur: 70, p_denominateur: 100, p_part_centimes: 3704 } })
    const avoir = ok(jugerLUsageMixte(piece({ montant_ttc: -19.71 }), '70'))
    expect(avoir.personnelleCentimes).toBe((partDUsageMixte({ ttcCentimes: -1971, fraction: { numerateur: 70, denominateur: 100 } }) as { personnelleCentimes: number }).personnelleCentimes)
    expect(avoir.personnelleCentimes).toBeLessThan(0)
  })

  it('l’usage mixte : l’invite, la saisie illisible, et les refus du module, qui sont ceux de la base', () => {
    expect(jugerLUsageMixte(piece(), ' % ')).toMatchObject({ ok: false, vide: true })
    expect(jugerLUsageMixte(piece(), '70,5')).toMatchObject({ ok: false, vide: false })
    for (const p of ['0', '100', '150']) expect(refusDe(jugerLUsageMixte(piece(), p))).toBe(REFUS_DES_FONCTIONS_DE_LA_PART.fraction)
    expect(refusDe(jugerLUsageMixte(piece({ montant_ttc: 0 }), '70'))).toBe(REFUS_DES_FONCTIONS_DE_LA_PART.zeroEuro)
  })
})

describe('la part non déductible à l’écran : la part posée et les confirmations', () => {
  const repas = piece({
    part_personnelle_raison: 'repas', part_personnelle_centimes: 1650, repas_nombre: 3, repas_valeur_domicile_centimes: 550,
    repas_limite_centimes: 2140, part_personnelle_posee_par: 'u1', part_personnelle_posee_le: '2026-03-13',
  })

  it('dit la raison, les deux parts, la trace, l’arrondi d’une fraction exacte', () => {
    expect(partDite(piece())).toBeNull()
    const d = partDite(repas)!
    expect(d.raison).toBe('Repas pris sur le lieu d’exercice')
    expect(d.personnelle.replace(/\s/g, ' ')).toBe('16,50 €')
    expect(d.deductible.replace(/\s/g, ' ')).toBe('23,50 €')
    expect(d.detail).toMatch(/^3 repas ; montants appliqués/)
    expect(d.poseeLe).toBe('13/03/2026')
    const ttc = 147.29
    const arrondi = partAuCentime(14729, { numerateur: 173, denominateur: 441 })
    const mixte = partDite(piece({
      montant_ttc: ttc, part_personnelle_raison: 'usage_mixte', part_personnelle_centimes: 14729 - arrondi.centimes,
      usage_pro_numerateur: 173, usage_pro_denominateur: 441, part_personnelle_posee_le: '2026-03-13',
    }))!
    expect(mixte.detail).toBe('Part professionnelle : 173/441.')
    expect(mixte.phraseArrondi).not.toBeNull()
  })

  it('la confirmation nomme la pièce, les deux parts, la part remplacée ; le retrait, ce qui redevient une charge', () => {
    const pose = confirmationDeLaPose(repas, ok(jugerLUsageMixte(repas, '50'))).replace(/\s/g, ' ')
    expect(pose).toContain('« restaurant.pdf »')
    expect(pose).toContain('20,00 € personnels, 20,00 € déductibles sur 40,00 € TTC')
    expect(pose).toContain('Elle remplace la part posée le 13/03/2026 (16,50 € personnels).')
    const retrait = confirmationDuRetraitDeLaPart(repas).replace(/\s/g, ' ')
    expect(retrait).toContain('« restaurant.pdf »')
    expect(retrait).toContain('16,50 € personnels')
    expect(retrait).toContain('40,00 € TTC, redevient une charge')
  })
})

describe('la part non déductible à l’écran : la saisie que « Remplacer la part » propose', () => {
  it('le genre de la part en place et ses valeurs ; sans part, les repas et des champs vides', () => {
    expect(saisieDeLaPartEnPlace(piece())).toEqual({ raison: null, nombreDeRepas: '', pourcentage: '' })
    expect(saisieDeLaPartEnPlace(piece({ part_personnelle_raison: 'repas', part_personnelle_centimes: 1650, repas_nombre: 3 })))
      .toEqual({ raison: 'repas', nombreDeRepas: '3', pourcentage: '' })
    const mixte = { part_personnelle_raison: 'usage_mixte', part_personnelle_centimes: 1200 } as const
    expect(saisieDeLaPartEnPlace(piece({ ...mixte, usage_pro_numerateur: 70, usage_pro_denominateur: 100 })))
      .toEqual({ raison: 'usage_mixte', nombreDeRepas: '', pourcentage: '70' })
    expect(saisieDeLaPartEnPlace(piece({ ...mixte, usage_pro_numerateur: 3, usage_pro_denominateur: 4 })).pourcentage).toBe('75')
    // Une fraction qui ne s'écrit pas en pourcentage entier : le champ reste vide, jamais un arrondi.
    expect(saisieDeLaPartEnPlace(piece({ ...mixte, usage_pro_numerateur: 2, usage_pro_denominateur: 3 })))
      .toEqual({ raison: 'usage_mixte', nombreDeRepas: '', pourcentage: '' })
  })
})

// PND-RAISON-Q1 (A), 20/12/2026 : « — choisir — » par défaut ; sans raison choisie, rien ne se pose, quels que soient les champs.
describe('jugerLaPart : la raison d’abord', () => {
  it('sans raison : une invite, jamais une part, même avec un nombre de repas saisi', () => {
    expect(jugerLaPart(piece(), null, '3', '70')).toEqual({ ok: false, refus: INVITE_DE_LA_RAISON, vide: true })
  })
  it('la raison choisie : le jugement de son genre, à l’identique', () => {
    expect(jugerLaPart(piece(), 'repas', '3', '')).toEqual(jugerLesRepas(piece(), '3'))
    expect(jugerLaPart(piece(), 'usage_mixte', '', '70')).toEqual(jugerLUsageMixte(piece(), '70'))
  })
})
