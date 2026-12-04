import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  DENOMINATEUR_MAXIMUM, fractionDuPourcentage, MONTANTS_DES_REPAS, montantsDesRepas, NOMBRE_DE_REPAS_MAXIMUM, partAuCentime,
  partageDeLaPiece, partDesRepas, partDUsageMixte, phraseDeLArrondi,
} from './partNonDeductible'

// LA PART NON DÉDUCTIBLE D'UNE PIÈCE (conception 64) : les exemples du BOFiP, l'arrondi dit, et la confrontation au texte de la
// migration (préparée, puis en production) et de son essai — les refus que la base redit, mot pour mot (l'apostrophe doublée),
// les bornes, et les mêmes cas posés en base par l'essai.

function migration(nom: string): string {
  for (const dossier of ['../../supabase/preparees/', '../../supabase/schema/']) {
    const chemin = new URL(dossier, import.meta.url).pathname
    if (!existsSync(chemin)) continue
    const fichier = readdirSync(chemin).find((n) => new RegExp(`^\\d{14}_${nom}\\.sql$`).test(n))
    if (fichier) return readFileSync(chemin + fichier, 'utf8')
  }
  throw new Error(`migration ${nom} introuvable`)
}
const MIGRATION = migration('part_personnelle_des_pieces')
const RETOUR = readFileSync(new URL('../../supabase/preparees/retour/20261204230100_retour_part_personnelle_des_pieces.sql', import.meta.url), 'utf8')
const ESSAI = readFileSync(new URL('../../supabase/essais/partPersonnelleDesPieces.sql', import.meta.url), 'utf8')
const enSql = (texte: string) => texte.replace(/'/g, "''")

const refusDe = (r: { readonly ok: true } | { readonly ok: false; readonly refus: string }) => {
  if (r.ok) throw new Error('un refus était attendu')
  return r.refus
}

describe('les montants des repas : un seul endroit, figé', () => {
  it('2025 et 2026, aux montants du BOFiP, rien d’autre', () => {
    expect(MONTANTS_DES_REPAS.map(({ millesime, valeurDomicileCentimes, limiteCentimes }) => [millesime, valeurDomicileCentimes, limiteCentimes]))
      .toEqual([[2025, 545, 2110], [2026, 550, 2140]])
    for (const m of MONTANTS_DES_REPAS) expect(m.source).toMatch(new RegExp(`^BOI-BNC-BASE-40-60-60-${m.millesime}\\d{4}, § 130 .* § 170 `))
  })

  it('chaque millésime passe la contrainte de la base (une valeur positive, une limite plus haute, d’au plus 1 000 €)', () => {
    for (const m of MONTANTS_DES_REPAS) {
      expect(m.valeurDomicileCentimes).toBeGreaterThan(0)
      expect(m.limiteCentimes).toBeGreaterThan(m.valeurDomicileCentimes)
      expect(m.limiteCentimes).toBeLessThanOrEqual(100000)
    }
    expect(MIGRATION).toContain('repas_limite_centimes <= 100000')
    expect(MIGRATION).toContain('p_limite_centimes > 100000')
  })

  it('un millésime absent ne se lit pas, jamais l’année d’avant', () => {
    expect(montantsDesRepas(2026)?.limiteCentimes).toBe(2140)
    expect(montantsDesRepas(2024)).toBeNull()
    expect(montantsDesRepas(2027)).toBeNull()
  })

  it('aucun montant des repas ne vit en base : elle garde, sur la pièce, les montants APPLIQUÉS', () => {
    expect(MIGRATION).not.toMatch(/\b(545|550|2110|2140)\b/)
  })
})

describe('les repas (BOI-BNC-BASE-40-60-60, § 120 à § 170)', () => {
  it('l’exemple du § 170 : 25 € en 2026, 15,90 € déductibles ; en 2025, 15,65 €', () => {
    expect(partDesRepas({ ttcCentimes: 2500, nombreDeRepas: 1, millesime: 2026 })).toMatchObject({
      ok: true, raison: 'repas', deductibleCentimes: 1590, personnelleCentimes: 910, arrondi: 'aucun',
      nombre: 1, dontDomicileCentimes: 550, dontExcedentCentimes: 360,
    })
    expect(partDesRepas({ ttcCentimes: 2500, nombreDeRepas: 1, millesime: 2025 })).toMatchObject({
      ok: true, deductibleCentimes: 1565, personnelleCentimes: 935, dontDomicileCentimes: 545, dontExcedentCentimes: 390,
    })
  })

  it('sous la valeur du domicile, rien ne se déduit ; à la limite, la différence entière ; un centime au-delà, il reste personnel', () => {
    const cas: [number, number, number][] = [[500, 0, 500], [550, 0, 550], [551, 1, 550], [1500, 950, 550], [2140, 1590, 550], [2141, 1590, 551]]
    for (const [ttc, deductible, personnelle] of cas) {
      expect(partDesRepas({ ttcCentimes: ttc, nombreDeRepas: 1, millesime: 2026 })).toMatchObject({ ok: true, deductibleCentimes: deductible, personnelleCentimes: personnelle })
    }
    expect(partDesRepas({ ttcCentimes: 2141, nombreDeRepas: 1, millesime: 2026 })).toMatchObject({ dontDomicileCentimes: 550, dontExcedentCentimes: 1 })
    expect(partDesRepas({ ttcCentimes: 500, nombreDeRepas: 1, millesime: 2026 })).toMatchObject({ dontDomicileCentimes: 500, dontExcedentCentimes: 0 })
  })

  it('une note de plusieurs repas : N valeurs du domicile et N limites', () => {
    expect(partDesRepas({ ttcCentimes: 30000, nombreDeRepas: 20, millesime: 2026 })).toMatchObject({
      ok: true, deductibleCentimes: 19000, personnelleCentimes: 11000, dontDomicileCentimes: 11000, dontExcedentCentimes: 0,
    })
    expect(partDesRepas({ ttcCentimes: 5000, nombreDeRepas: 2, millesime: 2026 })).toMatchObject({
      ok: true, deductibleCentimes: 3180, personnelleCentimes: 1820, dontDomicileCentimes: 1100, dontExcedentCentimes: 720,
    })
  })

  it('la part personnelle est la valeur du domicile plus l’excédent, et les deux parts font la note', () => {
    for (let ttc = 1; ttc <= 6000; ttc += 7) {
      for (const n of [1, 2, 3]) {
        const r = partDesRepas({ ttcCentimes: ttc, nombreDeRepas: n, millesime: 2026 })
        if (!r.ok) throw new Error(r.refus)
        expect(r.deductibleCentimes + r.personnelleCentimes).toBe(ttc)
        expect(r.personnelleCentimes).toBe(r.dontDomicileCentimes + r.dontExcedentCentimes)
        expect(r.deductibleCentimes).toBeGreaterThanOrEqual(0)
        expect(r.deductibleCentimes).toBeLessThanOrEqual(n * (2140 - 550))
      }
    }
  })

  it('les refus : un millésime sans montants, un nombre hors de 1 à 1000, un avoir, une valeur qui n’est pas un entier', () => {
    expect(refusDe(partDesRepas({ ttcCentimes: 2500, nombreDeRepas: 1, millesime: 2024 })))
      .toBe('Les montants des repas de 2024 ne sont pas saisis dans l\'application : la part ne se calcule pas (jamais avec ceux d\'une autre année).')
    for (const n of [0, -1, NOMBRE_DE_REPAS_MAXIMUM + 1]) {
      expect(refusDe(partDesRepas({ ttcCentimes: 2500, nombreDeRepas: n, millesime: 2026 }))).toBe('Le nombre de repas de la note va de 1 à 1000.')
    }
    expect(partDesRepas({ ttcCentimes: 2500000, nombreDeRepas: NOMBRE_DE_REPAS_MAXIMUM, millesime: 2026 }).ok).toBe(true)
    for (const ttc of [0, -2500]) {
      expect(refusDe(partDesRepas({ ttcCentimes: ttc, nombreDeRepas: 1, millesime: 2026 })))
        .toBe('Une note de repas a un montant TTC positif : un avoir ne porte pas de part de repas.')
    }
    for (const entree of [{ ttcCentimes: 25.5, nombreDeRepas: 1, millesime: 2026 }, { ttcCentimes: 2500, nombreDeRepas: 1.5, millesime: 2026 },
      { ttcCentimes: 2500, nombreDeRepas: 1, millesime: 2026.5 }, { ttcCentimes: Number.NaN, nombreDeRepas: 1, millesime: 2026 }]) {
      expect(refusDe(partDesRepas(entree))).toBe('Les montants se donnent en centimes entiers, le nombre de repas et l\'année en entiers.')
    }
  })
})

describe('la dépense à usage mixte (BOI-BNC-BASE-40-10, § 240)', () => {
  it('173/441 d’un loyer de 1 000 € (l’exemple du Conseil d’État) : 392,29 € déductibles, arrondis au centime inférieur', () => {
    expect(partDUsageMixte({ ttcCentimes: 100000, fraction: { numerateur: 173, denominateur: 441 } })).toEqual({
      ok: true, raison: 'usage_mixte', deductibleCentimes: 39229, personnelleCentimes: 60771, arrondi: 'au_centime_inferieur',
    })
  })

  it('70 % d’une facture de téléphone, et de son avoir : la part suit le signe de la pièce', () => {
    const fraction = fractionDuPourcentage(70)!
    expect(partDUsageMixte({ ttcCentimes: 4599, fraction })).toMatchObject({ ok: true, deductibleCentimes: 3219, personnelleCentimes: 1380 })
    expect(partDUsageMixte({ ttcCentimes: -4599, fraction })).toMatchObject({ ok: true, deductibleCentimes: -3219, personnelleCentimes: -1380, arrondi: 'au_centime_inferieur' })
  })

  it('l’arrondi au plus proche, dit : un demi-centime exact va à la part personnelle', () => {
    expect(partDUsageMixte({ ttcCentimes: 100, fraction: { numerateur: 1, denominateur: 8 } })).toMatchObject({ deductibleCentimes: 12, personnelleCentimes: 88, arrondi: 'au_centime_inferieur' })
    expect(partDUsageMixte({ ttcCentimes: -100, fraction: { numerateur: 1, denominateur: 8 } })).toMatchObject({ deductibleCentimes: -12, personnelleCentimes: -88 })
    expect(partDUsageMixte({ ttcCentimes: 100, fraction: { numerateur: 2, denominateur: 3 } })).toMatchObject({ deductibleCentimes: 67, personnelleCentimes: 33, arrondi: 'au_centime_superieur' })
    expect(partDUsageMixte({ ttcCentimes: 1000, fraction: { numerateur: 1, denominateur: 2 } })).toMatchObject({ deductibleCentimes: 500, personnelleCentimes: 500, arrondi: 'aucun' })
    expect(phraseDeLArrondi('aucun')).toBeNull()
    expect(phraseDeLArrondi('au_centime_superieur')).toMatch(/supérieur/)
    expect(phraseDeLArrondi('au_centime_inferieur')).toMatch(/inférieur.*demi-centime/)
  })

  it('les deux parts font la pièce, et la déductible est à un demi-centime au plus de la part exacte', () => {
    for (let ttc = -2000; ttc <= 2000; ttc += 13) {
      if (ttc === 0) continue
      for (const [numerateur, denominateur] of [[1, 3], [2, 3], [173, 441], [7, 10], [1, 8], [3, 8], [9999, 10000]]) {
        const r = partDUsageMixte({ ttcCentimes: ttc, fraction: { numerateur, denominateur } })
        if (!r.ok) throw new Error(r.refus)
        expect(r.deductibleCentimes + r.personnelleCentimes).toBe(ttc)
        const ecart = Math.abs(r.deductibleCentimes * denominateur - ttc * numerateur)
        expect(2 * ecart).toBeLessThanOrEqual(denominateur)
        if (2 * ecart === denominateur) expect(Math.abs(r.deductibleCentimes) * denominateur).toBeLessThan(Math.abs(ttc) * numerateur)
      }
    }
  })

  it('la fraction : un pourcentage entier de 1 à 99, ou une fraction exacte strictement entre 0 et 1', () => {
    expect(fractionDuPourcentage(70)).toEqual({ numerateur: 70, denominateur: 100 })
    expect(fractionDuPourcentage(1)).toEqual({ numerateur: 1, denominateur: 100 })
    expect(fractionDuPourcentage(99)).toEqual({ numerateur: 99, denominateur: 100 })
    for (const p of [0, 100, 70.5, -5, Number.NaN]) expect(fractionDuPourcentage(p)).toBeNull()
    const refus = 'La part professionnelle est une fraction strictement entre 0 et 1, d\'un dénominateur d\'au plus 10000.'
    for (const [numerateur, denominateur] of [[100, 100], [0, 100], [1, 1], [101, 100], [1, DENOMINATEUR_MAXIMUM + 1], [-1, 100]]) {
      expect(refusDe(partDUsageMixte({ ttcCentimes: 1000, fraction: { numerateur, denominateur } }))).toBe(refus)
    }
    expect(partDUsageMixte({ ttcCentimes: 1000, fraction: { numerateur: 1, denominateur: DENOMINATEUR_MAXIMUM } }).ok).toBe(true)
    expect(refusDe(partDUsageMixte({ ttcCentimes: 0, fraction: { numerateur: 1, denominateur: 2 } }))).toBe('Une pièce de zéro euro n\'a rien à partager.')
    expect(refusDe(partDUsageMixte({ ttcCentimes: 10.5, fraction: { numerateur: 1, denominateur: 2 } })))
      .toBe('Le montant se donne en centimes entiers, la part professionnelle en fraction d\'entiers.')
    expect(refusDe(partDUsageMixte({ ttcCentimes: 1000, fraction: { numerateur: 0.5, denominateur: 2 } })))
      .toBe('Le montant se donne en centimes entiers, la part professionnelle en fraction d\'entiers.')
  })

  it('la part au centime se calcule en entiers exacts, au-delà de 2^53', () => {
    // Le plus grand TTC d'une colonne numeric(12,2), en centimes : son produit par lui-même passe 2^53 de loin.
    expect(partAuCentime(999999999999, { numerateur: 999999999998, denominateur: 999999999999 })).toEqual({ centimes: 999999999998, arrondi: 'aucun' })
    expect(partAuCentime(-999999999999, { numerateur: 1, denominateur: 3 })).toEqual({ centimes: -333333333333, arrondi: 'aucun' })
    expect(partAuCentime(999999999998, { numerateur: 1, denominateur: 3 })).toEqual({ centimes: 333333333333, arrondi: 'au_centime_superieur' })
  })
})

describe('ce que la part fait à l’écriture de la pièce (le lot du branchement)', () => {
  it('un assujetti : la TVA de la part personnelle ne se déduit pas, elle part avec la part', () => {
    expect(partageDeLaPiece({ htCentimes: 2000, tvaCentimes: 400, ttcCentimes: 2400, personnelleCentimes: 720, assujettiTva: true }))
      .toEqual({ ok: true, chargeCentimes: 1400, tvaDeductibleCentimes: 280, personnelleCentimes: 720 })
    // La TVA professionnelle au centime le plus proche : 200 × 1199 / 1200 = 199,83.
    expect(partageDeLaPiece({ htCentimes: 1000, tvaCentimes: 200, ttcCentimes: 1200, personnelleCentimes: 1, assujettiTva: true }))
      .toEqual({ ok: true, chargeCentimes: 999, tvaDeductibleCentimes: 200, personnelleCentimes: 1 })
    expect(partageDeLaPiece({ htCentimes: -2000, tvaCentimes: -400, ttcCentimes: -2400, personnelleCentimes: -720, assujettiTva: true }))
      .toEqual({ ok: true, chargeCentimes: -1400, tvaDeductibleCentimes: -280, personnelleCentimes: -720 })
    expect(partageDeLaPiece({ htCentimes: 2400, tvaCentimes: 0, ttcCentimes: 2400, personnelleCentimes: 720, assujettiTva: true }))
      .toEqual({ ok: true, chargeCentimes: 1680, tvaDeductibleCentimes: 0, personnelleCentimes: 720 })
    expect(partageDeLaPiece({ htCentimes: 2000, tvaCentimes: 400, ttcCentimes: 2400, personnelleCentimes: 2400, assujettiTva: true }))
      .toEqual({ ok: true, chargeCentimes: 0, tvaDeductibleCentimes: 0, personnelleCentimes: 2400 })
    expect(partageDeLaPiece({ htCentimes: 2000, tvaCentimes: 400, ttcCentimes: 2400, personnelleCentimes: 0, assujettiTva: true }))
      .toEqual({ ok: true, chargeCentimes: 2000, tvaDeductibleCentimes: 400, personnelleCentimes: 0 })
  })

  it('un non-assujetti : la charge est le TTC professionnel, aucune TVA ne se ventile', () => {
    expect(partageDeLaPiece({ htCentimes: 2000, tvaCentimes: 400, ttcCentimes: 2400, personnelleCentimes: 720, assujettiTva: false }))
      .toEqual({ ok: true, chargeCentimes: 1680, tvaDeductibleCentimes: 0, personnelleCentimes: 720 })
    expect(partageDeLaPiece({ htCentimes: null, tvaCentimes: null, ttcCentimes: 2400, personnelleCentimes: 720, assujettiTva: false }))
      .toEqual({ ok: true, chargeCentimes: 1680, tvaDeductibleCentimes: 0, personnelleCentimes: 720 })
  })

  it('charge, TVA déductible et part personnelle font le TTC au centime', () => {
    for (let ttc = 12; ttc <= 4000; ttc += 37) {
      const ht = Math.round(ttc / 1.2)
      for (const perso of [0, 1, Math.floor(ttc / 3), ttc - 1, ttc]) {
        const r = partageDeLaPiece({ htCentimes: ht, tvaCentimes: ttc - ht, ttcCentimes: ttc, personnelleCentimes: perso, assujettiTva: true })
        if (!r.ok) throw new Error(r.refus)
        expect(r.chargeCentimes + r.tvaDeductibleCentimes + r.personnelleCentimes).toBe(ttc)
        expect(r.tvaDeductibleCentimes).toBeLessThanOrEqual(ttc - ht)
      }
    }
  })

  it('les refus : une part hors de la pièce ou contre son sens, un HT et une TVA qui ne font pas le TTC', () => {
    const horsDeLaPiece = 'La part personnelle va de zéro au montant TTC de la pièce, dans son sens.'
    for (const [ttc, perso] of [[2400, -1], [2400, 2401], [-2400, 1], [-2400, -2401], [0, 0]]) {
      expect(refusDe(partageDeLaPiece({ htCentimes: null, tvaCentimes: null, ttcCentimes: ttc, personnelleCentimes: perso, assujettiTva: false }))).toBe(horsDeLaPiece)
    }
    const incoherente = 'Le hors taxe et la TVA de la pièce ne font pas son TTC : corrigez la pièce avant d\'en partager la TVA.'
    expect(refusDe(partageDeLaPiece({ htCentimes: 2000, tvaCentimes: 400, ttcCentimes: 2401, personnelleCentimes: 720, assujettiTva: true }))).toBe(incoherente)
    expect(refusDe(partageDeLaPiece({ htCentimes: null, tvaCentimes: 400, ttcCentimes: 2400, personnelleCentimes: 720, assujettiTva: true }))).toBe(incoherente)
    expect(refusDe(partageDeLaPiece({ htCentimes: 2000, tvaCentimes: null, ttcCentimes: 2400, personnelleCentimes: 720, assujettiTva: true }))).toBe(incoherente)
  })
})

describe('le module et la migration (préparée, puis en production)', () => {
  it('chaque refus que la base redit est dans la migration, mot pour mot', () => {
    const refus = [
      refusDe(partDesRepas({ ttcCentimes: -1, nombreDeRepas: 1, millesime: 2026 })),
      refusDe(partDesRepas({ ttcCentimes: 2500, nombreDeRepas: 0, millesime: 2026 })),
      refusDe(partDUsageMixte({ ttcCentimes: 0, fraction: { numerateur: 1, denominateur: 2 } })),
      refusDe(partDUsageMixte({ ttcCentimes: 100, fraction: { numerateur: 2, denominateur: 2 } })),
    ]
    for (const r of refus) expect(MIGRATION).toContain(`'${enSql(r)}'`)
  })

  it('les bornes du module sont celles de la contrainte et des fonctions', () => {
    expect(MIGRATION).toContain(`repas_nombre between 1 and ${NOMBRE_DE_REPAS_MAXIMUM}`)
    expect(MIGRATION).toContain(`p_nombre > ${NOMBRE_DE_REPAS_MAXIMUM}`)
    expect(MIGRATION).toContain(`usage_pro_denominateur <= ${DENOMINATEUR_MAXIMUM}`)
    expect(MIGRATION).toContain(`p_denominateur > ${DENOMINATEUR_MAXIMUM}`)
    expect(MIGRATION).toContain('p_denominateur < 2')
  })

  it('le calcul de la base est celui du module : la moitié laissée à la part personnelle, le signe de la pièce', () => {
    // La fonction des repas et la contrainte : la dépense au plus la limite, moins le domicile, jamais moins que rien.
    expect(MIGRATION).toContain('v_part := v_ttc - greatest(0::bigint, least(v_ttc, p_nombre::bigint * p_limite_centimes) - p_nombre::bigint * p_valeur_domicile_centimes);')
    expect(MIGRATION).toMatch(/part_personnelle_centimes = round\(montant_ttc \* 100\)::bigint - greatest\(0::bigint,\s+least\(round\(montant_ttc \* 100\)::bigint, repas_nombre::bigint \* repas_limite_centimes\)\s+- repas_nombre::bigint \* repas_valeur_domicile_centimes\)/)
    // L'usage mixte : un reste au double STRICTEMENT plus grand que le dénominateur arrondit vers le haut.
    expect(MIGRATION).toMatch(/v_part := v_ttc - sign\(v_ttc\) \* \(v_produit \/ p_denominateur\s+\+ case when 2 \* \(v_produit % p_denominateur\) > p_denominateur then 1 else 0 end\);/)
    expect(MIGRATION).toMatch(/case when 2 \* \(\(abs\(round\(montant_ttc \* 100\)::bigint\) \* usage_pro_numerateur\) % usage_pro_denominateur\)\s+> usage_pro_denominateur then 1 else 0 end/)
  })

  it('les cas que l’essai pose en base sont ceux du module, aux montants du module', () => {
    const pieces = new Map<string, { type: string; annee: number; ttc: number }>()
    for (const m of ESSAI.matchAll(/\(\(pfx \|\| '(\d)'\)::uuid, da::uuid, da \|\| '[^']+', '[^']+', '(\w+)', '\w+', '(\d{4})-\d\d-\d\d', (-?\d+)\.(\d\d)\)/g)) {
      pieces.set(m[1], { type: m[2], annee: Number(m[3]), ttc: Number(m[4]) * 100 + Math.sign(Number(m[4] + '1')) * Number(m[5]) })
    }
    expect(pieces.size).toBe(8)
    const repas: [string, number, number, number][] = [['1', 1, 2026, 910], ['2', 1, 2025, 935], ['6', 1, 2026, 500], ['7', 20, 2026, 11000]]
    for (const [p, n, millesime, part] of repas) {
      const piece = pieces.get(p)!
      expect(piece.annee).toBe(millesime)
      const m = montantsDesRepas(millesime)!
      expect(ESSAI).toContain(`poser_part_des_repas('{P${p}}', ${n}, ${millesime}, ${m.valeurDomicileCentimes}, ${m.limiteCentimes}, ${part});`)
      expect(partDesRepas({ ttcCentimes: piece.ttc, nombreDeRepas: n, millesime })).toMatchObject({ ok: true, personnelleCentimes: part })
    }
    const mixtes: [string, number, number, number][] = [['3', 173, 441, 60771], ['4', 70, 100, -1380], ['5', 1, 8, 88]]
    for (const [p, numerateur, denominateur, part] of mixtes) {
      expect(ESSAI).toContain(`poser_part_d_usage_mixte('{P${p}}', ${numerateur}, ${denominateur}, ${part});`)
      expect(partDUsageMixte({ ttcCentimes: pieces.get(p)!.ttc, fraction: { numerateur, denominateur } })).toMatchObject({ ok: true, personnelleCentimes: part })
    }
    // La part refusée de l'essai est celle du module à un centime près, et la base dit la sienne.
    expect(ESSAI).toContain('(911 centimes) n\'\'est pas celle que la base calcule (910 centimes)')
  })

  it('le retour retire tout ce que la migration pose, et se refuse tant qu’une pièce porte une part', () => {
    const colonnes = [...MIGRATION.matchAll(/add column (\w+)/gi)].map((m) => m[1])
    const fonctions = [...MIGRATION.matchAll(/create function public\.(\w+)\(/gi)].map((m) => m[1])
    expect([colonnes.length, fonctions.length]).toEqual([9, 4])
    for (const colonne of colonnes) expect(RETOUR).toContain(`drop column ${colonne}`)
    for (const fonction of fonctions) expect(RETOUR).toContain(`drop function public.${fonction}(`)
    expect(RETOUR).toContain('drop trigger pieces_part_personnelle on public.pieces;')
    expect(RETOUR).toContain('drop constraint pieces_part_personnelle;')
    expect(RETOUR).toContain('where part_personnelle_raison is not null')
  })
})
