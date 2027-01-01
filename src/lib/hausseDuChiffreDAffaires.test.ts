import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
  phraseDuSeuilChange, saisieApresLEcriture, phraseDesNonCalcules, prochainLotDeLaHausse,
  aUnSeuil, alerteAVoir, atteintLeSeuil, atteintLeSeuilDeBaisse, BORNES_DES_SEUILS, bornesDesDouzeMois, bornesDuTrimestre, ceQueDitLaVue,
  chiffreDAffairesDesSources, confirmationDeLaMarque, deDevant, dernierTrimestreClos, franchissement, HAUSSE_DU_CHIFFRE_D_AFFAIRES_PREVUE,
  auteursDesMarques, jugerLaHausse, libelleDuTrimestre, marquesDansLOrdre, moisDeLaPeriode, moisEnMots, phraseDeLaMarque, phraseDesSeuils,
  phraseDesSeuilsDuDossier, phraseDuReglage, phraseDuTableauDeBord, pourcentDesDixiemes, REFUS_DE_LA_BASE, refusDuSeuil,
  seuilDeLaSaisie, seuilsDeLaLigne, SEUILS_HORS_BORNES, SOURCE_DU_CHIFFRE, SEUILS_VIDES, TITRE_DE_L_ALERTE, TITRE_DE_L_ALERTE_DANS_LES_DEUX_SENS,
  TITRE_DE_L_ALERTE_DE_BAISSE, comptesCouverts, moisRecusDuReleve, type CompteCouvert, type EntreesDeLaHausse, type HausseDuChiffreDAffaires, type HausseVue, type MouvementDuReleve,
  type SeuilDuDossier, type SourcesDuChiffreDAffaires,
} from './hausseDuChiffreDAffaires'
import { CAISSE_ABSENTE } from './recettesDeCaisse'
import { paiementsDesPieces } from './rattachement'
import { totauxPourAnnee } from './estimation'
import { recettesFactureesVides, ventesFactureesVides } from '../test/ventesFacturees'
import type { LigneBancaire, Piece } from './types'
import { formatMoney } from './format'
import { dernierJourDuMois, type ControleAnalyse } from './analyseDeMaBanque'
import { entierTire, tirage } from '../test/encaissementsBatterie'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'

// Ces cas jugent les mois reçus du relevé comme à l'import : le drapeau `COUVERTURE_RELUE_PREVUE` y est tenu BAISSÉ (l'état
// d'avant la n° 55, gardé tant que son code existe, et le premier geste d'un retour) ; leurs relevés ne portent ni soldes ni
// somme. Levé — la production depuis le 18/12/2026 —, `moisRecusDuReleve` et `comptesCouverts` se jouent dans
// couvertureRelueBranchee.test.ts, dans ses deux états.
vi.mock('./couvertureRelue', async (original) => ({
  ...await original<typeof import('./couvertureRelue')>(),
  COUVERTURE_RELUE_PREVUE: false,
}))

// L'espace insécable devant « % » : un pourcentage ne se coupe pas de son signe.
const NB = String.fromCharCode(160)

// L'ALERTE DU CHIFFRE D'AFFAIRES, À LA HAUSSE ET À LA BAISSE (docs/conceptions/52-alerte-hausse-du-chiffre-d-affaires.md ; les
// réponses du cabinet du 16/11/2026, CA-Q1 à CA-Q5) : les trimestres et les douze mois, le jugement et ses cas muets, les deux
// seuils jugés en entiers, le chiffre d'une période tiré du moteur de l'estimation, les mots — neutres —, et les refus de la
// base confrontés au texte de la migration préparée. Les essais de la base : supabase/essais/hausseDuChiffreDAffaires.sql et
// son compagnon de réplique, hausseDuChiffreDAffairesSuppression.sql.

/** Les fichiers d'un dossier du dépôt dont le nom suit le motif (aucun si le dossier manque). */
function fichiersDe(dossier: string, motif: RegExp): string[] {
  const chemin = resolve(process.cwd(), dossier)
  return existsSync(chemin) ? readdirSync(chemin).filter((n) => motif.test(n)).map((n) => `${dossier}/${n}`) : []
}

// La migration vit dans `supabase/preparees/` tant qu'elle n'est pas appliquée, puis dans l'export sous la version de sa ligne
// d'historique, texte inchangé : le test la trouve où elle est — un seul fichier en tout —, et juge le drapeau contre ce lieu.
const NOM_DE_LA_MIGRATION = /^\d{14}_hausse_du_chiffre_d_affaires\.sql$/
const PREPAREES = fichiersDe('supabase/preparees', NOM_DE_LA_MIGRATION)
const DANS_L_EXPORT = fichiersDe('supabase/schema', NOM_DE_LA_MIGRATION)
const MIGRATION = [...PREPAREES, ...DANS_L_EXPORT][0]
const RETOUR = 'supabase/preparees/retour/20261115140100_retour_hausse_du_chiffre_d_affaires.sql'
const texte = readFileSync(resolve(process.cwd(), MIGRATION), 'utf8')
const retour = readFileSync(resolve(process.cwd(), RETOUR), 'utf8')

describe('le drapeau et les fichiers de la migration', () => {
  it('une seule migration, préparée tant que le drapeau est baissé, dans l’export une fois levé ; son retour et ses deux essais à côté', () => {
    expect([...PREPAREES, ...DANS_L_EXPORT]).toHaveLength(1)
    expect(DANS_L_EXPORT).toHaveLength(HAUSSE_DU_CHIFFRE_D_AFFAIRES_PREVUE ? 1 : 0)
    expect(PREPAREES).toHaveLength(HAUSSE_DU_CHIFFRE_D_AFFAIRES_PREVUE ? 0 : 1)
    for (const f of [RETOUR, 'supabase/essais/hausseDuChiffreDAffaires.sql', 'supabase/essais/hausseDuChiffreDAffairesSuppression.sql']) {
      expect(existsSync(resolve(process.cwd(), f)), f).toBe(true)
    }
  })

  it('chaque refus de la base est redit sous ses mots, l’apostrophe doublée dans le texte SQL', () => {
    for (const [nom, mots] of Object.entries(REFUS_DE_LA_BASE)) {
      expect(texte, nom).toContain(`'${mots.replace(/'/g, "''")}'`)
    }
  })

  it('les bornes des deux seuils sont celles de la base, et le client n’a aucune branche', () => {
    expect(BORNES_DES_SEUILS).toEqual({ hausse: { minimum: 1, maximum: 1000 }, baisse: { minimum: 1, maximum: 100 } })
    expect(texte).toContain('check (seuil_de_hausse between 1 and 1000)')
    expect(texte).toContain('check (seuil_de_baisse between 1 and 100)')
    expect(texte).toContain("if p_sens = 'hausse' and p_seuil is not null and (p_seuil < 1 or p_seuil > 1000) then")
    expect(texte).toContain("if p_sens = 'baisse' and p_seuil is not null and (p_seuil < 1 or p_seuil > 100) then")
    expect(texte).toContain("if p_sens is null or p_sens not in ('hausse', 'baisse') then")
    expect(texte).not.toMatch(/client_du_dossier|droits_sur_le_dossier/)
    expect(texte).not.toMatch(/\bdelete\s+from\b|\bdrop\b|\btruncate\b/i)
  })

  it('le retour exige les quatre corps de la migration, à l’empreinte, et retirez la fonction sous sa signature à quatre paramètres', () => {
    const corps = [...texte.matchAll(/create\s+function\s+public\.(\w+)\([^)]*\)[\s\S]*?\bas\s+\$\$([\s\S]*?)\$\$;/gi)]
    expect(corps.map((m) => m[1]).sort()).toEqual([
      'garder_hausse_vue_avec_le_client', 'garder_seuil_du_chiffre_d_affaires', 'marquer_hausse_vue_avec_le_client',
      'regler_seuil_du_chiffre_d_affaires',
    ])
    for (const [, nom, source] of corps) {
      const empreinte = createHash('md5').update(source).digest('hex')
      expect(retour, nom).toMatch(new RegExp(`'public\\.${nom}\\([^)]*\\)'\\)\\)\\s+is distinct from '${empreinte}'`))
    }
    expect(retour).toMatch(/drop\s+function\s+public\.regler_seuil_du_chiffre_d_affaires\(uuid,\s*text,\s*integer,\s*integer\);/i)
  })
})

describe('les trimestres et les douze mois', () => {
  it('le dernier trimestre clos : celui qui précède le trimestre du jour, le 4e de l’année d’avant en janvier', () => {
    expect(dernierTrimestreClos('2026-11-15')).toEqual({ annee: 2026, trimestre: 3 })
    expect(dernierTrimestreClos('2026-10-01')).toEqual({ annee: 2026, trimestre: 3 })
    expect(dernierTrimestreClos('2026-09-30')).toEqual({ annee: 2026, trimestre: 2 })
    expect(dernierTrimestreClos('2026-04-01')).toEqual({ annee: 2026, trimestre: 1 })
    expect(dernierTrimestreClos('2026-03-31')).toEqual({ annee: 2025, trimestre: 4 })
    expect(dernierTrimestreClos('2027-01-01')).toEqual({ annee: 2026, trimestre: 4 })
  })

  it('ses bornes et ses mois, de l’année bissextile à la fin d’année', () => {
    expect(bornesDuTrimestre({ annee: 2028, trimestre: 1 })).toEqual({ debut: '2028-01-01', fin: '2028-03-31' })
    expect(bornesDuTrimestre({ annee: 2026, trimestre: 2 })).toEqual({ debut: '2026-04-01', fin: '2026-06-30' })
    expect(bornesDuTrimestre({ annee: 2026, trimestre: 4 })).toEqual({ debut: '2026-10-01', fin: '2026-12-31' })
    expect(moisDeLaPeriode('2025-11-01', '2026-02-28')).toEqual(['2025-11', '2025-12', '2026-01', '2026-02'])
    expect(libelleDuTrimestre({ annee: 2026, trimestre: 1 })).toBe('1er trimestre 2026 (janvier à mars)')
    expect(libelleDuTrimestre({ annee: 2026, trimestre: 3 })).toBe('3ᵉ trimestre 2026 (juillet à septembre)')
  })

  it('les douze mois clos qui finissent avec le trimestre ; au 4e, l’année civile', () => {
    expect(bornesDesDouzeMois({ annee: 2026, trimestre: 1 })).toEqual({ debut: '2025-04-01', fin: '2026-03-31' })
    expect(bornesDesDouzeMois({ annee: 2026, trimestre: 2 })).toEqual({ debut: '2025-07-01', fin: '2026-06-30' })
    expect(bornesDesDouzeMois({ annee: 2026, trimestre: 3 })).toEqual({ debut: '2025-10-01', fin: '2026-09-30' })
    expect(bornesDesDouzeMois({ annee: 2026, trimestre: 4 })).toEqual({ debut: '2026-01-01', fin: '2026-12-31' })
    for (const t of [1, 2, 3, 4] as const) {
      const { debut, fin } = bornesDesDouzeMois({ annee: 2026, trimestre: t })
      expect(moisDeLaPeriode(debut, fin), String(t)).toHaveLength(12)
    }
  })

  it('des mois en mots : une suite se dit de son premier à son dernier ; la préposition s’élide devant une voyelle', () => {
    expect(moisEnMots(['2026-09'])).toBe('septembre 2026')
    expect(moisEnMots(['2024-10', '2024-11', '2024-12', '2025-01'])).toBe('octobre 2024 à janvier 2025')
    expect(moisEnMots(['2025-01', '2025-02', '2025-05'])).toBe('janvier 2025 à février 2025, mai 2025')
    expect(deDevant('août 2026')).toBe('d’août 2026')
    expect(deDevant('octobre 2024 à septembre 2025')).toBe('d’octobre 2024 à septembre 2025')
    expect(deDevant('avril 2026')).toBe('d’avril 2026')
    expect(deDevant('septembre 2026')).toBe('de septembre 2026')
  })
})

describe('les deux seuils, en entiers exacts', () => {
  it('la hausse atteint 20 % pile, pas un centime en dessous ; sans recettes l’année d’avant, jamais', () => {
    expect(atteintLeSeuil(120_000, 100_000, 20)).toBe(true)
    expect(atteintLeSeuil(119_999, 100_000, 20)).toBe(false)
    expect(atteintLeSeuil(90_000, 100_000, 20)).toBe(false)
    expect(atteintLeSeuil(1, 0, 1)).toBe(false)
    // Un arrondi d'affichage ne décide rien : 19,96 % se MONTRE 20,0 %, mais n'atteint pas 20 %.
    expect(atteintLeSeuil(1_199_600, 1_000_000, 20)).toBe(false)
  })

  it('la baisse atteint 20 % pile, pas un centime au-dessus ; 100 %, le chiffre tombé à zéro ; sans recettes l’année d’avant, jamais', () => {
    expect(atteintLeSeuilDeBaisse(80_000, 100_000, 20)).toBe(true)
    expect(atteintLeSeuilDeBaisse(80_001, 100_000, 20)).toBe(false)
    expect(atteintLeSeuilDeBaisse(120_000, 100_000, 20)).toBe(false)
    expect(atteintLeSeuilDeBaisse(0, 100_000, 100)).toBe(true)
    expect(atteintLeSeuilDeBaisse(1, 100_000, 100)).toBe(false)
    expect(atteintLeSeuilDeBaisse(0, 0, 1)).toBe(false)
    // −19,96 % se MONTRE −20,0 %, mais n'atteint pas 20 %.
    expect(atteintLeSeuilDeBaisse(800_400, 1_000_000, 20)).toBe(false)
  })

  it('le franchissement : le sens du seuil atteint, un seuil nul ne jugeant rien', () => {
    expect(franchissement(130_000, 100_000, { hausse: 20, baisse: 20 })).toBe('hausse')
    expect(franchissement(70_000, 100_000, { hausse: 20, baisse: 20 })).toBe('baisse')
    expect(franchissement(110_000, 100_000, { hausse: 20, baisse: 20 })).toBeNull()
    expect(franchissement(70_000, 100_000, { hausse: 20, baisse: null })).toBeNull()
    expect(franchissement(130_000, 100_000, { hausse: null, baisse: 20 })).toBeNull()
    expect(aUnSeuil({ hausse: null, baisse: null })).toBe(false)
    expect(aUnSeuil({ hausse: null, baisse: 5 })).toBe(true)
  })

  it('la saisie : vide (aucun seuil), un entier dans les bornes de son sens, rien d’autre', () => {
    expect(seuilDeLaSaisie('')).toBeNull()
    expect(seuilDeLaSaisie(' 25 ')).toBe(25)
    for (const t of ['0', '1001', '12,5', '-3', 'vingt']) expect(refusDuSeuil('hausse', seuilDeLaSaisie(t)), t).toBe(SEUILS_HORS_BORNES.hausse)
    for (const t of ['', '1', '101', '1000']) expect(refusDuSeuil('hausse', seuilDeLaSaisie(t)), t).toBeNull()
    for (const t of ['0', '101', '1000', '7,5']) expect(refusDuSeuil('baisse', seuilDeLaSaisie(t)), t).toBe(SEUILS_HORS_BORNES.baisse)
    for (const t of ['', '1', '15', '100']) expect(refusDuSeuil('baisse', seuilDeLaSaisie(t)), t).toBeNull()
  })

  it('la variation montrée, au dixième de point', () => {
    expect(pourcentDesDixiemes(302)).toBe(`+30,2${NB}%`)
    expect(pourcentDesDixiemes(-40)).toBe(`−4,0${NB}%`)
    expect(pourcentDesDixiemes(0)).toBe(`0,0${NB}%`)
  })

  it('les seuils d’une ligne lue, ou deux seuils nuls sans ligne', () => {
    expect(seuilsDeLaLigne(null)).toEqual({ hausse: null, baisse: null })
    expect(seuilsDeLaLigne({ seuil_de_hausse: 20, seuil_de_baisse: null })).toEqual({ hausse: 20, baisse: null })
  })
})

// ── Le jugement ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** Un mouvement rapproché par mois, du premier au dernier mois donnés. */
function releveDe(premier: string, dernier: string): MouvementDuReleve[] {
  return moisDeLaPeriode(`${premier}-01`, `${dernier}-01`).map((m) => ({ date: `${m}-10`, montant: 100, statut: 'rapprochee' as const }))
}

/** Le chiffre d'une période : la somme des mois qu'elle couvre, en centimes. */
function chiffreParMois(parMois: Record<string, number>): (debut: string, fin: string) => number {
  return (debut, fin) => moisDeLaPeriode(debut, fin).reduce((s, m) => s + (parMois[m] ?? 0), 0)
}

const MOIS_2024 = Object.fromEntries(moisDeLaPeriode('2024-01-01', '2024-12-31').map((m) => [m, 1_000_000]))
const MOIS_2025 = Object.fromEntries(moisDeLaPeriode('2025-01-01', '2025-12-31').map((m) => [m, 1_000_000]))
const MOIS_2026_PLAT = Object.fromEntries(moisDeLaPeriode('2026-01-01', '2026-10-31').map((m) => [m, 1_000_000]))

/** Un relevé contrôlé cohérent de chaque mois qui porte un mouvement, du 1er à son dernier jour : le compte d'un dossier à un
 *  seul compte, dont les mois reçus sont ceux d'hier (un mouvement dans le mois). */
function couvertureDe(releve: readonly MouvementDuReleve[]): CompteCouvert[] {
  const mois = [...new Set(releve.map((l) => l.date.slice(0, 7)))].sort()
  const controles: ControleAnalyse[] = mois.map((m) => ({ id: `c-${m}`, coherent: true, periode_debut: `${m}-01`, periode_fin: dernierJourDuMois(m) }))
  return [{ compte: null, lignes: releve, controles }]
}

function entrees(e: Partial<EntreesDeLaHausse> = {}): EntreesDeLaHausse {
  const releve = e.releve ?? releveDe('2025-01', '2026-10')
  return {
    seuils: { hausse: 20, baisse: null }, aujourdHui: '2026-11-15', releve, comptes: couvertureDe(releve),
    chiffreDAffaires: chiffreParMois({ ...MOIS_2025, ...MOIS_2026_PLAT }), vues: [], ...e,
  }
}

const jugee = (h: HausseDuChiffreDAffaires) => {
  if (h.etat !== 'jugee') throw new Error(`attendue jugée : ${h.etat}`)
  return h
}

describe('le jugement du dernier trimestre clos', () => {
  it('sans aucun seuil, rien ne se calcule', () => {
    const chiffre = vi.fn(() => 0)
    expect(jugerLaHausse(entrees({ seuils: { hausse: null, baisse: null }, chiffreDAffaires: chiffre }))).toEqual({ etat: 'sans_seuil' })
    expect(chiffre).not.toHaveBeenCalled()
  })

  it('un trimestre plat : jugé, sans hausse ni baisse ; le trimestre et le cumul comparés', () => {
    const h = jugee(jugerLaHausse(entrees({ seuils: { hausse: 20, baisse: 20 } })))
    expect(h.trimestre).toEqual({ annee: 2026, trimestre: 3 })
    expect([h.hausse, h.baisse]).toEqual([false, false])
    expect(h.duTrimestre).toMatchObject({ etat: 'comparee', comparaison: { centimes: 3_000_000, precedentCentimes: 3_000_000, variationDixiemes: 0, franchit: null } })
    expect(h.duCumul).toMatchObject({ etat: 'comparee', comparaison: { debut: '2026-01-01', fin: '2026-09-30', debutPrecedent: '2025-01-01', finPrecedent: '2025-09-30' } })
    expect(alerteAVoir(h)).toBe(false)
  })

  it('le trimestre à +25 % et le cumul à +8,3 % : la hausse du trimestre suffit (l’un ou l’autre, CA-Q1)', () => {
    const h = jugee(jugerLaHausse(entrees({ chiffreDAffaires: chiffreParMois({ ...MOIS_2025, ...MOIS_2026_PLAT, '2026-07': 1_750_000 }) })))
    expect(h.duTrimestre).toMatchObject({ comparaison: { variationDixiemes: 250, franchit: 'hausse' } })
    expect(h.duCumul).toMatchObject({ comparaison: { variationDixiemes: 83, franchit: null } })
    expect([h.hausse, h.baisse]).toEqual([true, false])
    expect(alerteAVoir(h)).toBe(true)
  })

  it('une baisse de 25 % du trimestre : l’alerte se dit sous le seuil de baisse seul (CA-Q2), jamais sous celui de hausse', () => {
    const chiffre = chiffreParMois({ ...MOIS_2025, ...MOIS_2026_PLAT, '2026-07': 250_000 })
    const h = jugee(jugerLaHausse(entrees({ seuils: { hausse: null, baisse: 20 }, chiffreDAffaires: chiffre })))
    expect(h.duTrimestre).toMatchObject({ comparaison: { variationDixiemes: -250, franchit: 'baisse' } })
    expect([h.hausse, h.baisse]).toEqual([false, true])
    expect(alerteAVoir(h)).toBe(true)
    expect(alerteAVoir(jugerLaHausse(entrees({ seuils: { hausse: 20, baisse: null }, chiffreDAffaires: chiffre })))).toBe(false)
    expect(alerteAVoir(jugerLaHausse(entrees({ seuils: { hausse: 20, baisse: 30 }, chiffreDAffaires: chiffre })))).toBe(false)
  })

  it('les douze mois (CA-Q3) : comparés aux douze d’avant quand le relevé couvre les deux ans ; seuls, ils suffisent à l’alerte', () => {
    // Le 4e trimestre 2025 double celui de 2024 : le trimestre et le cumul de 2026 restent plats, les douze mois montent de 25 %.
    const parMois = { ...MOIS_2024, ...MOIS_2025, ...MOIS_2026_PLAT, '2025-10': 2_000_000, '2025-11': 2_000_000, '2025-12': 2_000_000 }
    const h = jugee(jugerLaHausse(entrees({ releve: releveDe('2024-10', '2026-10'), chiffreDAffaires: chiffreParMois(parMois) })))
    expect(h.duTrimestre).toMatchObject({ comparaison: { franchit: null } })
    expect(h.duCumul).toMatchObject({ comparaison: { franchit: null } })
    expect(h.surDouzeMois).toMatchObject({
      etat: 'comparee',
      comparaison: {
        debut: '2025-10-01', fin: '2026-09-30', debutPrecedent: '2024-10-01', finPrecedent: '2025-09-30',
        centimes: 15_000_000, precedentCentimes: 12_000_000, variationDixiemes: 250, franchit: 'hausse',
      },
    })
    expect(alerteAVoir(h)).toBe(true)
  })

  it('les douze mois muets tant que le relevé ne couvre pas les douze d’avant ; le trimestre et le cumul se jugent quand même', () => {
    const h = jugee(jugerLaHausse(entrees()))
    expect(h.surDouzeMois).toEqual({ etat: 'non_comparable', raison: 'releve_manquant', mois: ['2024-10', '2024-11', '2024-12'] })
    expect(h.duTrimestre.etat).toBe('comparee')
    // Un crédit à traiter dans les douze mois d'avant les tait aussi, sans toucher au trimestre.
    const credit: MouvementDuReleve = { date: '2024-11-05', montant: 120, statut: 'non_rapprochee' }
    const avecCredit = jugee(jugerLaHausse(entrees({ releve: [...releveDe('2024-10', '2026-10'), credit] })))
    expect(avecCredit.surDouzeMois).toEqual({ etat: 'non_comparable', raison: 'mouvements_a_traiter', mois: ['2024-11'] })
    expect(avecCredit.duTrimestre.etat).toBe('comparee')
  })

  it('une hausse du trimestre et une baisse sur douze mois : les deux sens, dits ensemble', () => {
    const parMois: Record<string, number> = { ...MOIS_2024, ...MOIS_2025 }
    for (const m of moisDeLaPeriode('2025-10-01', '2026-06-30')) parMois[m] = 500_000
    for (const m of ['2026-07', '2026-08', '2026-09']) parMois[m] = 1_250_000
    const h = jugee(jugerLaHausse(entrees({
      seuils: { hausse: 20, baisse: 20 }, releve: releveDe('2024-10', '2026-10'), chiffreDAffaires: chiffreParMois(parMois),
    })))
    expect(h.duTrimestre).toMatchObject({ comparaison: { variationDixiemes: 250, franchit: 'hausse' } })
    expect(h.duCumul).toMatchObject({ comparaison: { variationDixiemes: -250, franchit: 'baisse' } })
    expect(h.surDouzeMois).toMatchObject({ comparaison: { centimes: 8_250_000, precedentCentimes: 12_000_000, franchit: 'baisse' } })
    expect([h.hausse, h.baisse]).toEqual([true, true])
  })

  it('marquée vue avec le client pour CE trimestre, l’alerte ne se dit plus, dans les deux sens ; une marque d’un autre trimestre n’y fait rien', () => {
    const chiffre = chiffreParMois({ ...MOIS_2025, ...MOIS_2026_PLAT, '2026-07': 250_000 })
    const vue: HausseVue = { dossier_id: 'd1', annee: 2026, trimestre: 3, vue_par: 'u1', vue_le: '2026-11-16T09:00:00Z' }
    const seuils = { hausse: 20, baisse: 20 }
    expect(alerteAVoir(jugerLaHausse(entrees({ seuils, chiffreDAffaires: chiffre, vues: [vue] })))).toBe(false)
    expect(alerteAVoir(jugerLaHausse(entrees({ seuils, chiffreDAffaires: chiffre, vues: [{ ...vue, trimestre: 2 }] })))).toBe(true)
  })

  it('en attente tant qu’un mois du trimestre manque au relevé, ou qu’un de ses crédits reste à traiter ; un débit à traiter n’y fait rien', () => {
    const sansSeptembre = releveDe('2025-01', '2026-10').filter((l) => !l.date.startsWith('2026-09'))
    expect(jugerLaHausse(entrees({ releve: sansSeptembre }))).toMatchObject({ etat: 'en_attente', raison: 'releve_manquant', mois: ['2026-09'] })
    const credit: MouvementDuReleve = { date: '2026-08-20', montant: 450, statut: 'non_rapprochee' }
    expect(jugerLaHausse(entrees({ releve: [...releveDe('2025-01', '2026-10'), credit] })))
      .toMatchObject({ etat: 'en_attente', raison: 'mouvements_a_traiter', mois: ['2026-08'] })
    const debit: MouvementDuReleve = { date: '2026-08-20', montant: -450, statut: 'non_rapprochee' }
    expect(jugerLaHausse(entrees({ releve: [...releveDe('2025-01', '2026-10'), debit] })).etat).toBe('jugee')
  })

  it('sans comparaison : un dossier dont le relevé commence en 2026', () => {
    const h = jugerLaHausse(entrees({ releve: releveDe('2026-01', '2026-10') }))
    expect(h).toMatchObject({ etat: 'sans_comparaison', duTrimestre: { etat: 'non_comparable', raison: 'releve_manquant' } })
  })

  it('l’année d’avant commencée en juin : le trimestre se compare, pas le cumul ; une année d’avant sans recettes ne se compare pas', () => {
    const h = jugee(jugerLaHausse(entrees({ releve: releveDe('2025-06', '2026-10') })))
    expect(h.duTrimestre.etat).toBe('comparee')
    expect(h.duCumul).toMatchObject({ etat: 'non_comparable', raison: 'releve_manquant', mois: ['2025-01', '2025-02', '2025-03', '2025-04', '2025-05'] })
    const sansRecettes = jugerLaHausse(entrees({ chiffreDAffaires: chiffreParMois(MOIS_2026_PLAT) }))
    expect(sansRecettes).toMatchObject({ etat: 'sans_comparaison', duTrimestre: { raison: 'sans_recettes_l_annee_d_avant' } })
  })

  it('au 1er trimestre, le cumul est le trimestre : pas de cumul ; les douze mois, d’avril à mars', () => {
    const h = jugee(jugerLaHausse(entrees({ aujourdHui: '2026-04-20', releve: releveDe('2024-04', '2026-03'), chiffreDAffaires: chiffreParMois({ ...MOIS_2024, ...MOIS_2025, ...MOIS_2026_PLAT }) })))
    expect(h.trimestre).toEqual({ annee: 2026, trimestre: 1 })
    expect(h.duCumul).toBeNull()
    expect(h.surDouzeMois).toMatchObject({ etat: 'comparee', comparaison: { debut: '2025-04-01', fin: '2026-03-31', debutPrecedent: '2024-04-01', finPrecedent: '2025-03-31' } })
  })

  it('en janvier, le 4e trimestre de l’année d’avant : le cumul est l’année entière, et les douze mois, qui la répètent, ne se comptent pas', () => {
    const h = jugee(jugerLaHausse(entrees({
      aujourdHui: '2027-01-20', releve: releveDe('2025-01', '2026-12'),
      chiffreDAffaires: chiffreParMois({ ...MOIS_2025, ...MOIS_2026_PLAT, '2026-11': 1_000_000, '2026-12': 1_000_000 }),
    })))
    expect(h.trimestre).toEqual({ annee: 2026, trimestre: 4 })
    expect(h.duCumul).toMatchObject({ comparaison: { debut: '2026-01-01', fin: '2026-12-31', finPrecedent: '2025-12-31' } })
    expect(h.surDouzeMois).toBeNull()
  })
})

// ── COTISR-Q2 (A), 02/12/2026 : un mois reçu est un mois couvert jusqu'à sa fin, sur chaque compte ─────────────────────────

/** Un relevé contrôlé cohérent, du premier au dernier jour donnés. */
const controle = (id: string, debut: string, fin: string, compte_bancaire_id?: string): ControleAnalyse =>
  ({ id, coherent: true, periode_debut: debut, periode_fin: fin, compte_bancaire_id })

/** Un mouvement rapproché le 10 de chaque mois, du premier au dernier mois donnés, sur un compte. */
const mouvementsDe = (premier: string, dernier: string, compte_bancaire_id: string) =>
  releveDe(premier, dernier).map((l) => ({ ...l, compte_bancaire_id }))

const COMPTE = { libelle: 'Compte', fin_d_identifiant: null, compte: null, compte_propre_depuis: null, clos_le: null }
const PRINCIPAL = { ...COMPTE, id: 'cb-1', principal: true, ouvert_le: null }
const SECOND = { ...COMPTE, id: 'cb-2', libelle: 'Second', principal: false, compte: '512100', ouvert_le: '2024-01-01' }

describe('COTISR-Q2 — le mois reçu de l’alerte, couvert jusqu’à sa fin par un relevé contrôlé, compte par compte', () => {
  // Le défaut reproduit : un relevé importé et contrôlé jusqu'au 15/12/2026, l'alerte lue le 10/01/2027 ; un mouvement en
  // décembre suffisait à dire le mois reçu, et un demi-mois de recettes faisait annoncer une baisse du 4e trimestre de 11,1 %.
  const CHIFFRE_DEMI_DECEMBRE = chiffreParMois({
    ...Object.fromEntries(moisDeLaPeriode('2025-01-01', '2026-11-30').map((m) => [m, 900_000])), '2026-12': 600_000,
  })
  const BAISSE = { hausse: null, baisse: 10 }

  it('un relevé contrôlé jusqu’au 15 décembre : le 4e trimestre attend, aucune baisse annoncée', () => {
    const releve = releveDe('2025-01', '2026-12')
    const comptes: CompteCouvert[] = [{ compte: null, lignes: releve, controles: [controle('c1', '2025-01-01', '2026-12-15')] }]
    const h = jugerLaHausse(entrees({ aujourdHui: '2027-01-10', seuils: BAISSE, releve, comptes, chiffreDAffaires: CHIFFRE_DEMI_DECEMBRE }))
    expect(h).toMatchObject({ etat: 'en_attente', raison: 'releve_manquant', mois: ['2026-12'] })
    expect(alerteAVoir(h)).toBe(false)
    // Le même relevé contrôlé jusqu'au 31 décembre : le trimestre se juge, et la baisse (−11,1 %) se dit.
    const couvert: CompteCouvert[] = [{ compte: null, lignes: releve, controles: [controle('c1', '2025-01-01', '2026-12-31')] }]
    const enEntier = jugee(jugerLaHausse(entrees({
      aujourdHui: '2027-01-10', seuils: BAISSE, releve, comptes: couvert, chiffreDAffaires: CHIFFRE_DEMI_DECEMBRE,
    })))
    expect(enEntier.duTrimestre).toMatchObject({ etat: 'comparee', comparaison: { variationDixiemes: -111, franchit: 'baisse' } })
  })

  it('un relevé incohérent, ou sans date de début, ne couvre rien', () => {
    const releve = releveDe('2025-01', '2026-12')
    const entier = controle('c1', '2025-01-01', '2026-12-31')
    for (const c of [{ ...entier, coherent: false }, { ...entier, periode_debut: null }]) {
      const h = jugerLaHausse(entrees({ aujourdHui: '2027-01-10', releve, comptes: [{ compte: null, lignes: releve, controles: [c] }] }))
      expect(h.etat).toBe('en_attente')
    }
  })

  it('un second compte dont le relevé s’arrête plus tôt retient le trimestre, même le principal couvert', () => {
    const lignes = [...mouvementsDe('2025-01', '2026-12', 'cb-1'), ...mouvementsDe('2025-01', '2026-12', 'cb-2')]
    const controles = [controle('c1', '2025-01-01', '2026-12-31', 'cb-1'), controle('c2', '2025-01-01', '2026-10-31', 'cb-2')]
    const partage = comptesCouverts({ etat: 'lus', comptes: [PRINCIPAL, SECOND] }, lignes, controles)
    if (!partage.ok) throw new Error(partage.motif)
    expect(partage.comptes.map((c) => [c.lignes.length, c.controles.length])).toEqual([[24, 1], [24, 1]])
    const h = jugerLaHausse(entrees({
      aujourdHui: '2027-01-10', seuils: BAISSE, releve: lignes, comptes: partage.comptes, chiffreDAffaires: CHIFFRE_DEMI_DECEMBRE,
    }))
    expect(h).toMatchObject({ etat: 'en_attente', raison: 'releve_manquant', mois: ['2026-11', '2026-12'] })
    // Clos fin octobre, le second compte n'attend plus novembre ni décembre : le trimestre se juge sur le principal.
    const avantLaCloture = lignes.filter((l) => l.compte_bancaire_id === 'cb-1' || l.date < '2026-11')
    const clos = comptesCouverts({ etat: 'lus', comptes: [PRINCIPAL, { ...SECOND, clos_le: '2026-10-31' }] }, avantLaCloture, controles)
    if (!clos.ok) throw new Error(clos.motif)
    const recu = moisRecusDuReleve(clos.comptes)
    expect(['2026-10', '2026-11', '2026-12'].map(recu)).toEqual([true, true, true])
    // Le principal, sans date d'ouverture, attend tout : 2023 n'est pas couvert.
    expect(recu('2023-06')).toBe(false)
  })

  it('les comptes illisibles, ou un relevé d’un compte que la lecture n’a pas rendu : l’alerte se tait', () => {
    expect(comptesCouverts({ etat: 'illisible', motif: 'refusée' }, [], [])).toEqual({ ok: false, motif: 'refusée' })
    expect(comptesCouverts({ etat: 'lus', comptes: [PRINCIPAL] }, [], [controle('c1', '2025-01-01', '2025-01-31', 'cb-9')]).ok).toBe(false)
    expect(comptesCouverts({ etat: 'lus', comptes: [PRINCIPAL] }, mouvementsDe('2025-01', '2025-01', 'cb-9'), []).ok).toBe(false)
    expect(comptesCouverts({ etat: 'en_cours' }, [], []).ok).toBe(false)
    expect(comptesCouverts({ etat: 'lus', comptes: [] }, [], []).ok).toBe(false)
    expect(comptesCouverts({ etat: 'sans_objet' }, [], [])).toEqual({ ok: true, comptes: [{ compte: null, lignes: [], controles: [] }] })
    // Aucun compte n'attend le mois : il n'est pas reçu.
    expect(moisRecusDuReleve([])('2026-01')).toBe(false)
  })

  // LE BALAYAGE : des dossiers tirés (un à trois comptes, des relevés d'un mois chacun, des trous, des relevés incohérents, un
  // dernier relevé coupé au 15, un compte clos) ; un oracle naïf, jour par jour, dit si un mois est couvert par chaque compte qui
  // l'attend. Jamais une période comparée n'a un mois mal couvert ; un trimestre « en attente » d'un relevé l'est vraiment.
  it('balayage tiré : jamais d’alerte sur une période dont un mois n’est pas couvert jusqu’à sa fin', () => {
    const suivant = tirage(20261202)
    const JOUR = 86_400_000
    const jourDe = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))) / JOUR
    type Cpt = { id: string; principal: boolean; ouvert_le: string | null; clos_le: string | null; controles: ControleAnalyse[] }
    // Les jours que couvrent les relevés contrôlés cohérents d'un compte, un à un (calculés une fois par compte tiré).
    const joursCouverts = new WeakMap<Cpt, Set<number>>()
    const couvertParLOracle = (c: Cpt, mois: string) => {
      let jours = joursCouverts.get(c)
      if (jours === undefined) {
        jours = new Set<number>()
        for (const k of c.controles) {
          if (!k.coherent || !k.periode_debut || !k.periode_fin) continue
          for (let j = jourDe(k.periode_debut); j <= jourDe(k.periode_fin); j += 1) jours.add(j)
        }
        joursCouverts.set(c, jours)
      }
      // Le mois de l'ouverture s'attend de `ouvert_le`, celui de la clôture jusqu'à `clos_le` (25/12/2026).
      const du = c.ouvert_le !== null && c.ouvert_le.slice(0, 7) === mois ? c.ouvert_le : `${mois}-01`
      const au = c.clos_le !== null && c.clos_le.slice(0, 7) === mois ? c.clos_le : dernierJourDuMois(mois)
      for (let j = jourDe(du); j <= jourDe(au); j += 1) if (!jours.has(j)) return false
      return true
    }
    const attendu = (c: Cpt, mois: string) =>
      (c.ouvert_le === null || c.ouvert_le.slice(0, 7) <= mois) && (c.clos_le === null || c.clos_le.slice(0, 7) >= mois)
    const recuParLOracle = (cpts: Cpt[], mois: string) => {
      const attendus = cpts.filter((c) => attendu(c, mois))
      return attendus.length > 0 && attendus.every((c) => couvertParLOracle(c, mois))
    }
    const tousLesMois = moisDeLaPeriode('2023-01-01', '2028-12-31')
    let comparees = 0
    let alertes = 0
    let enAttente = 0
    // Les périodes comparées, ou retenues, qui contiennent le mois d'ouverture d'un compte ouvert le 15 : le balayage les voit.
    let ouverturesComparees = 0
    // De même, celles qui contiennent le mois de la clôture d'un compte.
    let cloturesComparees = 0
    // Les mois d'ouverture au 15 et de clôture au 20 que la règle reçoit : là où l'ancienne règle disait « non reçu ».
    let ouverturesRecues = 0
    let cloturesRecues = 0
    for (let n = 0; n < 600; n += 1) {
      const nb = 1 + entierTire(suivant, 3)
      const cpts: Cpt[] = Array.from({ length: nb }, (_, i) => {
        // Un second compte s'ouvre plus tard (2024 à mi-2026), dans les périodes que l'alerte compare.
        const debut = i === 0 && entierTire(suivant, 2) === 0 ? null : tousLesMois[(i === 0 ? 0 : 12) + entierTire(suivant, 30)]
        const fin = tousLesMois[30 + entierTire(suivant, tousLesMois.length - 30)]
        const closTire = i > 0 && entierTire(suivant, 5) === 0 ? `${tousLesMois[24 + entierTire(suivant, 30)]}-20` : null
        // Un compte ne se clôt pas avant son ouverture (la base le refuse, `comptes_bancaires_periode`).
        const clos = closTire !== null && debut !== null && closTire.slice(0, 7) < debut ? null : closTire
        // Un compte sur deux s'ouvre le 15, son premier relevé partant de ce jour, ou du 16 (un jour troué), ou du 1er.
        const ouvertLe15 = debut !== null && entierTire(suivant, 2) === 0
        const premierJour = ['15', '16', '01'][entierTire(suivant, 3)]
        // Un compte clos le 20 : ses relevés s'arrêtent avec lui (relecture adverse du 25/12/2026 — ils couraient au-delà, et le
        // mois de la clôture, toujours couvert en entier, ne départageait pas l'ancienne règle) ; le dernier finit le 20, le 19
        // (un jour troué) ou le dernier jour du mois.
        const moisDeCloture = clos === null ? null : clos.slice(0, 7)
        const dernierJour = ['20', '19', 'fin'][entierTire(suivant, 3)]
        const finDesReleves = moisDeCloture !== null && moisDeCloture < fin ? moisDeCloture : fin
        const controles: ControleAnalyse[] = moisDeLaPeriode(`${debut ?? '2023-01'}-01`, `${finDesReleves}-01`).flatMap((m) => {
          const t = entierTire(suivant, 100)
          if (t < 3) return []
          const coupe = m === fin && entierTire(suivant, 3) === 0
          const depart = ouvertLe15 && m === debut ? `${m}-${premierJour}` : `${m}-01`
          const arrivee = m === moisDeCloture && dernierJour !== 'fin' ? `${m}-${dernierJour}` : coupe ? `${m}-15` : dernierJourDuMois(m)
          return [{ id: `${i}-${m}`, coherent: t >= 6, periode_debut: depart, periode_fin: arrivee }]
        })
        const ouvert = debut === null ? null : `${debut}-${ouvertLe15 ? '15' : '01'}`
        return { id: `cb-${i}`, principal: i === 0, ouvert_le: ouvert, clos_le: clos, controles }
      })
      const parMois = Object.fromEntries(tousLesMois.map((m) => [m, 500_000 + entierTire(suivant, 1_000_000)]))
      const jour = String(1 + entierTire(suivant, 28)).padStart(2, '0')
      const aujourdHui = `${tousLesMois[36 + entierTire(suivant, 36)]}-${jour}`
      const comptes: CompteCouvert[] = cpts.map((c) => ({ compte: c, lignes: [], controles: c.controles }))
      // La règle des mois reçus confrontée à l'oracle MOIS PAR MOIS, à la source (relecture adverse du 25/12/2026) : par la seule
      // alerte, un mois d'ouverture mal jugé ne se voyait que s'il tombait dans le trimestre retenu — une fois en 600 tirages.
      const recu = moisRecusDuReleve(comptes)
      for (const m of tousLesMois) {
        const oracle = recuParLOracle(cpts, m)
        if (recu(m) !== oracle) throw new Error(`tirage ${n} : ${m} dit ${oracle ? 'non reçu' : 'reçu'} par la règle, ${oracle ? 'reçu' : 'non reçu'} par l’oracle`)
        if (oracle && cpts.some((k) => k.ouvert_le?.endsWith('-15') && k.ouvert_le.slice(0, 7) === m)) ouverturesRecues += 1
        if (oracle && cpts.some((k) => k.clos_le !== null && k.clos_le.slice(0, 7) === m)) cloturesRecues += 1
      }
      const h = jugerLaHausse({
        seuils: { hausse: 5, baisse: 5 }, aujourdHui, releve: [], comptes, chiffreDAffaires: chiffreParMois(parMois), vues: [],
      })
      if (h.etat === 'en_attente') {
        enAttente += 1
        if (h.mois.some((m) => recuParLOracle(cpts, m))) throw new Error(`tirage ${n} : ${h.mois.join(', ')} dits manquants, couverts`)
        if (cpts.some((k) => k.ouvert_le?.endsWith('-15') && h.mois.includes(k.ouvert_le.slice(0, 7)))) ouverturesComparees += 1
        if (cpts.some((k) => k.clos_le !== null && h.mois.includes(k.clos_le.slice(0, 7)))) cloturesComparees += 1
      }
      if (h.etat !== 'jugee') continue
      for (const c of [h.duTrimestre, h.duCumul, h.surDouzeMois]) {
        if (c === null || c.etat !== 'comparee') continue
        comparees += 1
        if (c.comparaison.franchit !== null) alertes += 1
        const { debut, fin, debutPrecedent, finPrecedent } = c.comparaison
        const mois = [...moisDeLaPeriode(debut, fin), ...moisDeLaPeriode(debutPrecedent, finPrecedent)]
        if (cpts.some((k) => k.ouvert_le?.endsWith('-15') && mois.includes(k.ouvert_le.slice(0, 7)))) ouverturesComparees += 1
        if (cpts.some((k) => k.clos_le !== null && mois.includes(k.clos_le.slice(0, 7)))) cloturesComparees += 1
        const malCouverts = mois.filter((m) => !recuParLOracle(cpts, m))
        if (malCouverts.length > 0) throw new Error(`tirage ${n} : ${malCouverts.join(', ')} comparés sans être couverts`)
      }
    }
    // Un plancher : le balayage n'est pas aveugle — des comparaisons, des alertes, et des trimestres retenus.
    expect(comparees).toBeGreaterThan(100)
    expect(alertes).toBeGreaterThan(80)
    expect(enAttente).toBeGreaterThan(200)
    expect(ouverturesComparees).toBeGreaterThan(5)
    expect(cloturesComparees).toBeGreaterThan(5)
    expect(ouverturesRecues).toBeGreaterThan(50)
    expect(cloturesRecues).toBeGreaterThan(20)
  })
})

// ── Le chiffre tiré des sources : le moteur de l'estimation ───────────────────────────────────────────────────────────

const piece = (o: Partial<Piece>): Piece => ({
  id: 'p', dossier_id: 'd1', nom_fichier: 'x.pdf', statut: 'validee', type_piece: 'vente',
  date_piece: '2026-03-10', montant_ht: null, montant_tva: null, montant_ttc: 100, categorie_id: null, created_at: '2026-03-10T00:00:00Z', ...o,
} as Piece)

const ligne = (o: Partial<LigneBancaire>): LigneBancaire => ({
  id: 'l', dossier_id: 'd1', compte_bancaire_id: 'cb-essai', date: '2026-03-12', libelle: 'VIR', montant: 100, statut: 'rapprochee', piece_id: null,
  cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false, source_fichier: null, libelle_brut: null,
  emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false,
  compte_bilan: null, declaration_tva_id: null, id_externe: null, created_at: '2026-03-12T09:00:00Z', encaissements_de_factures: false, ...o,
})

function sources(o: Partial<SourcesDuChiffreDAffaires> = {}): SourcesDuChiffreDAffaires {
  return {
    dossierId: 'd1',
    piecesDeVente: [piece({ id: 'r1', date_piece: '2025-12-20', montant_ttc: 1000 }), piece({ id: 'r2', date_piece: '2026-02-10', montant_ttc: 250.5 })],
    lignes: [ligne({ id: 'l1', piece_id: 'r1', date: '2026-01-08', montant: 400 }), ligne({ id: 'l2', date: '2026-02-11', montant: -30, statut: 'non_rapprochee' })],
    ventilations: [], reglements: [], categories: [], ventesFacturees: ventesFactureesVides('d1'), encaissees: [],
    caisse: { dossierId: 'd1', enBase: false, lignes: [], complete: false, motif: 'la caisse n’est pas en base' },
    ecrituresLibres: ECRITURES_LIBRES_ABSENTES,
    ...o,
  }
}

// alerte-ca#2 (relecture du 01/01/2027) : la phrase « d'où vient le chiffre » nomme chaque source que le chiffre compte — les
// écritures libres de l'expert-comptable comprises, que `chiffreDAffairesDesSources` passe au moteur de l'estimation.
describe('la phrase des sources du chiffre', () => {
  it('nomme chaque source que chiffreDAffairesDesSources compte, écritures libres comprises', () => {
    const texte = readFileSync(new URL('./hausseDuChiffreDAffaires.ts', import.meta.url), 'utf8')
    const corps = texte.slice(texte.indexOf('export function chiffreDAffairesDesSources'), texte.indexOf('// ── Les mots'))
    expect(corps).toContain('s.ecrituresLibres')
    for (const source of ['pièces de vente', 'recettes du relevé', 'ventes facturées', 'espèces de la caisse',
      'écritures libres de l’expert-comptable']) {
      expect(SOURCE_DU_CHIFFRE).toContain(source)
    }
  })
})

describe('le chiffre d’une période, celui de l’estimation (CA-Q5)', () => {
  it('le même que les repères annuels de l’onglet Estimation, en centimes ; le relevé rapproché seul date les pièces', () => {
    const c = chiffreDAffairesDesSources(sources(), false, 'tresorerie')
    if (!c.ok) throw new Error(c.motif)
    const s = sources()
    const paiements = paiementsDesPieces(s.lignes.filter((l) => l.statut === 'rapprochee'), [], [], [])
    for (const annee of [2025, 2026]) {
      const ca = totauxPourAnnee(s.piecesDeVente, [], annee, false, paiements, 'tresorerie', [], recettesFactureesVides(), CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES).ca
      expect(c.chiffreDAffaires(`${annee}-01-01`, `${annee}-12-31`), String(annee)).toBe(Math.round(ca * 100))
    }
    // 600 € de 2025 restés à la date de facture, 400 € encaissés le 8 janvier, 250,50 € à leur facture de février.
    expect(c.chiffreDAffaires('2025-10-01', '2025-12-31')).toBe(60_000)
    expect(c.chiffreDAffaires('2026-01-01', '2026-03-31')).toBe(65_050)
    // Douze mois à cheval sur deux années civiles : la somme des deux trimestres et du reste.
    expect(c.chiffreDAffaires('2025-04-01', '2026-03-31')).toBe(125_050)
  })

  it('une caisse lue en partie ne se compte pas : le motif, et rien de calculé', () => {
    const c = chiffreDAffairesDesSources(sources({ caisse: { dossierId: 'd1', enBase: true, lignes: [], complete: false, motif: 'coupée' } }), false, 'tresorerie')
    expect(c).toEqual({ ok: false, motif: 'coupée' })
  })
})

// ── Les mots ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Aucun conseil : le constat, les chiffres, les seuils. */
const CONSEIL = /conseil|devriez|pensez|il faut|réinvest|optimis|cotisations|impôt|inquiét|attention à/i

describe('les mots, neutres : le constat, les chiffres comparés, les seuils', () => {
  const hausse = jugee(jugerLaHausse(entrees({ chiffreDAffaires: chiffreParMois({ ...MOIS_2025, ...MOIS_2026_PLAT, '2026-07': 1_750_000 }) })))

  it('l’alerte de hausse dit le trimestre, le cumul, les douze mois non comparables et le seuil, sans un conseil', () => {
    const dit = ceQueDitLaVue({ etat: 'lue', hausse })
    if (dit.genre !== 'alerte') throw new Error(dit.genre)
    expect(dit.titre).toBe(TITRE_DE_L_ALERTE)
    expect(dit.phrases).toEqual([
      `Le chiffre d’affaires du 3ᵉ trimestre 2026 (juillet à septembre) est de ${formatMoney(37_500)}, contre ${formatMoney(30_000)} au même trimestre de 2025 : +25,0${NB}%.`,
      `Depuis le 1er janvier 2026 : ${formatMoney(97_500)}, contre ${formatMoney(90_000)} du 1er janvier au 30/09/2025 : +8,3${NB}%.`,
      'Les douze mois glissants ne se comparent pas : le relevé d’octobre 2024 à décembre 2024 n’est pas importé et contrôlé en entier.',
      `Le seuil de hausse de ce dossier est de 20${NB}%.`,
    ])
    for (const p of dit.phrases) expect(p).not.toMatch(CONSEIL)
  })

  it('l’alerte de baisse, et celle des deux sens : leur titre, la phrase des douze mois, les deux seuils', () => {
    const parMois: Record<string, number> = { ...MOIS_2024, ...MOIS_2025 }
    for (const m of moisDeLaPeriode('2025-10-01', '2026-06-30')) parMois[m] = 500_000
    for (const m of ['2026-07', '2026-08', '2026-09']) parMois[m] = 1_250_000
    const lesDeux = jugee(jugerLaHausse(entrees({
      seuils: { hausse: 20, baisse: 15 }, releve: releveDe('2024-10', '2026-10'), chiffreDAffaires: chiffreParMois(parMois),
    })))
    const dit = ceQueDitLaVue({ etat: 'lue', hausse: lesDeux })
    if (dit.genre !== 'alerte') throw new Error(dit.genre)
    expect(dit.titre).toBe(TITRE_DE_L_ALERTE_DANS_LES_DEUX_SENS)
    expect(dit.phrases.slice(2)).toEqual([
      `Sur douze mois, d’octobre 2025 à septembre 2026 : ${formatMoney(82_500)}, contre ${formatMoney(120_000)} d’octobre 2024 à septembre 2025 : −31,3${NB}%.`,
      `Les seuils de ce dossier : une hausse de 20${NB}%, une baisse de 15${NB}%.`,
    ])
    for (const p of dit.phrases) expect(p).not.toMatch(CONSEIL)
    const baisse = jugee(jugerLaHausse(entrees({
      seuils: { hausse: null, baisse: 20 }, chiffreDAffaires: chiffreParMois({ ...MOIS_2025, ...MOIS_2026_PLAT, '2026-07': 250_000 }),
    })))
    const ditBaisse = ceQueDitLaVue({ etat: 'lue', hausse: baisse })
    if (ditBaisse.genre !== 'alerte') throw new Error(ditBaisse.genre)
    expect(ditBaisse.titre).toBe(TITRE_DE_L_ALERTE_DE_BAISSE)
    expect(ditBaisse.phrases[0]).toContain(`: −25,0${NB}%.`)
    expect(ditBaisse.phrases.at(-1)).toBe(`Le seuil de baisse de ce dossier est de 20${NB}%.`)
    expect(phraseDesSeuils({ hausse: null, baisse: null })).toBe(SEUILS_VIDES)
  })

  it('les cas muets ou discrets : sans objet, en cours, sans seuil, une alerte vue, une variation sous les seuils — rien ; illisible, en attente, sans comparaison — une ligne discrète', () => {
    expect(ceQueDitLaVue({ etat: 'sans_objet' })).toEqual({ genre: 'rien' })
    expect(ceQueDitLaVue({ etat: 'en_cours' })).toEqual({ genre: 'rien' })
    expect(ceQueDitLaVue({ etat: 'lue', hausse: { etat: 'sans_seuil' } })).toEqual({ genre: 'rien' })
    expect(ceQueDitLaVue({ etat: 'lue', hausse: { ...hausse, vue: { dossier_id: 'd1', annee: 2026, trimestre: 3, vue_par: 'u', vue_le: '2026-11-16T09:00:00Z' } } })).toEqual({ genre: 'rien' })
    expect(ceQueDitLaVue({ etat: 'lue', hausse: jugerLaHausse(entrees()) })).toEqual({ genre: 'rien' })
    expect(ceQueDitLaVue({ etat: 'illisible', motif: 'x' }).genre).toBe('discret')
    const enAttente = ceQueDitLaVue({ etat: 'lue', hausse: jugerLaHausse(entrees({ releve: releveDe('2025-01', '2026-08') })) })
    expect(enAttente).toEqual({ genre: 'discret', phrase: 'Alerte du chiffre d’affaires : le 3ᵉ trimestre 2026 (juillet à septembre) se jugera quand le relevé de septembre 2026 sera importé et contrôlé en entier.' })
    const sansAout = releveDe('2025-01', '2026-10').filter((l) => !l.date.startsWith('2026-08'))
    expect(ceQueDitLaVue({ etat: 'lue', hausse: jugerLaHausse(entrees({ releve: sansAout })) })).toEqual({
      genre: 'discret', phrase: 'Alerte du chiffre d’affaires : le 3ᵉ trimestre 2026 (juillet à septembre) se jugera quand le relevé d’août 2026 sera importé et contrôlé en entier.',
    })
    const credit: MouvementDuReleve = { date: '2026-08-20', montant: 450, statut: 'non_rapprochee' }
    expect(ceQueDitLaVue({ etat: 'lue', hausse: jugerLaHausse(entrees({ releve: [...releveDe('2025-01', '2026-10'), credit] })) })).toEqual({
      genre: 'discret', phrase: 'Alerte du chiffre d’affaires : le 3ᵉ trimestre 2026 (juillet à septembre) se jugera quand ses encaissements d’août 2026 seront traités.',
    })
    expect(ceQueDitLaVue({ etat: 'lue', hausse: jugerLaHausse(entrees({ releve: releveDe('2026-01', '2026-10') })) })).toEqual({
      genre: 'discret',
      phrase: 'Alerte du chiffre d’affaires : le 3ᵉ trimestre 2026 (juillet à septembre) ne se compare pas à l’année d’avant — le relevé '
        + 'de juillet 2025 à septembre 2025 n’est pas importé et contrôlé en entier.',
    })
  })

  it('la confirmation nomme le trimestre et ce qui s’écrit ; la marque dit qui et quand ; le tableau de bord, les variations et les seuils', () => {
    expect(confirmationDeLaMarque({ annee: 2026, trimestre: 3 })).toContain('l’alerte du 3ᵉ trimestre 2026 (juillet à septembre)')
    expect(confirmationDeLaMarque({ annee: 2026, trimestre: 3 })).toContain('ne se retire pas')
    const v: HausseVue = { dossier_id: 'd1', annee: 2026, trimestre: 3, vue_par: 'abcdef12-0000-4000-8000-000000000001', vue_le: '2026-11-16T09:00:00Z' }
    expect(phraseDeLaMarque(v, 'abcdef12-0000-4000-8000-000000000001', new Map())).toBe('3ᵉ trimestre 2026 (juillet à septembre) : vue avec le client le 16/11/2026, par vous.')
    // CA2Q1-Q1 (A) : la règle des seuils — l'adresse que la session lit dans l'équipe, sinon « le cabinet », jamais un identifiant.
    expect(phraseDeLaMarque(v, null, new Map([[v.vue_par, 'membre@cabinet.example']])))
      .toBe('3ᵉ trimestre 2026 (juillet à septembre) : vue avec le client le 16/11/2026, par membre@cabinet.example.')
    expect(phraseDeLaMarque(v, 'u-autre', new Map())).toBe('3ᵉ trimestre 2026 (juillet à septembre) : vue avec le client le 16/11/2026, par le cabinet.')
    expect(phraseDeLaMarque(v, null, new Map())).not.toContain('abcdef12')
    expect(auteursDesMarques([v, { ...v, trimestre: 2 }, { ...v, vue_par: '0000aaaa-0000-4000-8000-000000000002' }]))
      .toEqual(['0000aaaa-0000-4000-8000-000000000002', 'abcdef12-0000-4000-8000-000000000001'])
    expect(auteursDesMarques([])).toEqual([])
    expect(phraseDuTableauDeBord(hausse)).toBe(`3ᵉ trimestre 2026 (juillet à septembre) : trimestre +25,0${NB}%, cumul +8,3${NB}% (seuil de hausse 20${NB}%).`)
    const douze = jugee(jugerLaHausse(entrees({
      seuils: { hausse: 20, baisse: 10 }, releve: releveDe('2024-10', '2026-10'),
      chiffreDAffaires: chiffreParMois({ ...MOIS_2024, ...MOIS_2025, ...MOIS_2026_PLAT, '2026-07': 1_750_000 }),
    })))
    expect(phraseDuTableauDeBord(douze)).toBe(`3ᵉ trimestre 2026 (juillet à septembre) : trimestre +25,0${NB}%, cumul +8,3${NB}%, `
      + `douze mois +6,3${NB}% (seuils : hausse 20${NB}%, baisse 10${NB}%).`)
    expect(marquesDansLOrdre([{ ...v, trimestre: 1 }, v, { ...v, annee: 2025, trimestre: 4 }]).map((m) => `${m.annee}-${m.trimestre}`)).toEqual(['2026-3', '2026-1', '2025-4'])
  })

  it('la carte : les deux seuils, ou « aucun », et le dernier réglage posé par la base ; ce que dit un réglage réussi', () => {
    const ligneLue: SeuilDuDossier = { dossier_id: 'd1', seuil_de_hausse: 20, seuil_de_baisse: null, regle_par: 'u-chef', regle_le: '2026-11-16T09:00:00Z' }
    expect(phraseDesSeuilsDuDossier(null, 'u-chef')).toBe(SEUILS_VIDES)
    expect(phraseDesSeuilsDuDossier(ligneLue, 'u-chef'))
      .toBe(`Seuil de hausse : 20${NB}% ; seuil de baisse : aucun. Dernier réglage le 16/11/2026, par vous.`)
    expect(phraseDesSeuilsDuDossier({ ...ligneLue, seuil_de_hausse: null }, 'u-chef'))
      .toBe(`${SEUILS_VIDES} Dernier réglage le 16/11/2026, par vous.`)
    expect(phraseDuReglage('baisse', 15)).toBe(`Seuil de baisse enregistré : 15${NB}% ✓`)
    expect(phraseDuReglage('hausse', null)).toBe('Seuil de hausse retiré : l’alerte de hausse ne se calcule plus ✓')
  })
})

// GESTES-Q2 (A) : après un refus, la saisie reste si la valeur relue n'a pas changé ; changée, le champ montre la valeur relue et
// une phrase le dit ; un réglage réussi repart de la valeur relue ; une relecture illisible ne prouve rien.
describe('saisieApresLEcriture', () => {
  it('réglé : repart de la valeur relue, sans phrase', () => {
    expect(saisieApresLEcriture('hausse', true, 15, 30)).toEqual({ garder: false, phrase: null })
  })
  it('refusé, la valeur relue inchangée ou illisible : la saisie reste', () => {
    expect(saisieApresLEcriture('hausse', false, 15, 15)).toEqual({ garder: true, phrase: null })
    expect(saisieApresLEcriture('baisse', false, null, null)).toEqual({ garder: true, phrase: null })
    expect(saisieApresLEcriture('hausse', false, 15, undefined)).toEqual({ garder: true, phrase: null })
  })
  it('refusé, la valeur changée : la valeur relue, et la phrase qui le dit', () => {
    expect(saisieApresLEcriture('hausse', false, 15, 20)).toEqual({ garder: false, phrase: phraseDuSeuilChange('hausse', 20) })
    expect(phraseDuSeuilChange('baisse', null)).toBe('Le seuil de baisse a changé depuis sa lecture : le champ montre la valeur relue (aucun seuil).')
    expect(phraseDuSeuilChange('hausse', 20)).toMatch(/^Le seuil de hausse a changé depuis sa lecture : le champ montre la valeur relue \(20\s%\)\.$/)
  })
})

// CA-DIX-Q1 (A), 14/12/2026 : le lot suivant de l'alerte du tableau de bord part des dossiers réglés qui ne sont pas encore calculés.
describe('le lot suivant du tableau de bord (CA-DIX-Q1)', () => {
  const d = (id: string) => ({ id })
  const seuils = new Map([['a', 1], ['b', 1], ['d', 1], ['e', 1]])
  it('les dossiers réglés, dans l’ordre, sans ceux déjà calculés, au plus le plafond', () => {
    const liste = [d('a'), d('b'), d('c'), d('d'), d('e')]
    expect(prochainLotDeLaHausse(liste, seuils, new Set(), 2)).toEqual({ aCalculer: [d('a'), d('b')], nonCalcules: 2 })
    expect(prochainLotDeLaHausse(liste, seuils, new Set(['a', 'b']), 2)).toEqual({ aCalculer: [d('d'), d('e')], nonCalcules: 0 })
    expect(prochainLotDeLaHausse(liste, seuils, new Set(['a', 'b', 'd', 'e']), 2)).toEqual({ aCalculer: [], nonCalcules: 0 })
  })
  it('la phrase dit le bouton et la taille du lot suivant', () => {
    expect(phraseDesNonCalcules(1, 10)).toContain('« Calculer les suivants » le lit')
    expect(phraseDesNonCalcules(25, 10)).toContain('en lit 10 de plus')
    expect(phraseDesNonCalcules(3, 10)).toContain('en lit 3 de plus')
  })
})

// ── Filet du 01/01/2027 — l'alerte du chiffre d'affaires : les bornes d'une période, l'année de la marque, le crédit ignoré ──
describe('Filet du 01/01/2027 — l’alerte du chiffre d’affaires', () => {
  // filet-hausse-ca#1 : un crédit à traiter daté du DERNIER ou du PREMIER jour d'une période la retient comme un autre. Sans
  // lui, septembre compterait 7 000 € au lieu de 10 000 € : 27 000 € contre 30 000 €, −10 % pile, une fausse baisse.
  it('un crédit à traiter du dernier ou du premier jour du trimestre le retient ; celui du 30/09 de l’année d’avant tait sa comparaison', () => {
    const seuils = { hausse: null, baisse: 10 }
    const chiffre = chiffreParMois({ ...MOIS_2025, ...MOIS_2026_PLAT, '2026-09': 700_000 })
    const avecCredit = (date: string) => jugerLaHausse(entrees({
      seuils, chiffreDAffaires: chiffre, releve: [...releveDe('2025-01', '2026-10'), { date, montant: 3000, statut: 'non_rapprochee' }],
    }))
    expect(avecCredit('2026-09-30')).toEqual({
      etat: 'en_attente', trimestre: { annee: 2026, trimestre: 3 }, seuils, raison: 'mouvements_a_traiter', mois: ['2026-09'],
    })
    expect(avecCredit('2026-07-01')).toMatchObject({ etat: 'en_attente', raison: 'mouvements_a_traiter', mois: ['2026-07'] })
    // L'année d'avant du trimestre et du cumul porte ce crédit ; les douze mois manquent au relevé : rien ne se compare.
    for (const [date, mois] of [['2025-09-30', '2025-09'], ['2025-07-01', '2025-07']]) {
      const h = jugerLaHausse(entrees({ releve: [...releveDe('2025-01', '2026-10'), { date, montant: 3000, statut: 'non_rapprochee' }] }))
      expect(h, date).toMatchObject({
        etat: 'sans_comparaison',
        duTrimestre: { etat: 'non_comparable', raison: 'mouvements_a_traiter', mois: [mois] },
        duCumul: { etat: 'non_comparable', raison: 'mouvements_a_traiter', mois: [mois] },
      })
    }
  })

  // filet-hausse-ca#2 : la lecture rend toutes les marques du dossier ; celle du 3e trimestre 2025 ne tait pas l'alerte du 3e
  // trimestre 2026 (une baisse de 25 % : 2 250 000 centimes contre 3 000 000).
  it('la marque « vue avec le client » d’un trimestre de même rang d’une autre année n’y fait rien', () => {
    const h = jugee(jugerLaHausse(entrees({
      seuils: { hausse: 20, baisse: 20 },
      chiffreDAffaires: chiffreParMois({ ...MOIS_2025, ...MOIS_2026_PLAT, '2026-07': 250_000 }),
      vues: [{ dossier_id: 'd1', annee: 2025, trimestre: 3, vue_par: 'u1', vue_le: '2025-11-16T09:00:00Z' }],
    })))
    expect(h.duTrimestre).toMatchObject({ comparaison: { centimes: 2_250_000, precedentCentimes: 3_000_000, variationDixiemes: -250 } })
    expect(h.vue).toBeNull()
    expect(alerteAVoir(h)).toBe(true)
  })

  // filet-hausse-ca#3 : un crédit « ignoré » (Ne pas comptabiliser) est traité ; il ne retient rien. Juillet à 17 500 € :
  // 37 500 € contre 30 000 €, +25 %.
  it('un crédit ignoré ne retient pas le trimestre : la hausse se juge', () => {
    const h = jugee(jugerLaHausse(entrees({
      releve: [...releveDe('2025-01', '2026-10'), { date: '2026-08-05', montant: 5000, statut: 'ignoree' }],
      chiffreDAffaires: chiffreParMois({ ...MOIS_2025, ...MOIS_2026_PLAT, '2026-07': 1_750_000 }),
    })))
    expect(h.hausse).toBe(true)
    expect(h.duTrimestre).toMatchObject({ etat: 'comparee', comparaison: { variationDixiemes: 250, franchit: 'hausse' } })
  })
})
