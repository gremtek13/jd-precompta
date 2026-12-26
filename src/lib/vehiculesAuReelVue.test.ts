import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CONTRAINTES_DES_VEHICULES_AU_REEL, REFUS_DE_LA_GARDE_DES_VEHICULES_AU_REEL } from './vehiculesAuReelEnBase'
import {
  calculDeLaLigne, COLONNES_DES_VEHICULES_AU_REEL, confirmationDeLaPose, confirmationDuRetrait, gesteRetenu, jugerLaSaisie,
  libelleDesLoyers, phraseDesLoyers, SAISIE_VIERGE, saisieDeLaLigne, vehiculeDeLaLigne, type BienDuRegistre, type ContexteDeLaSaisie, type SaisieDuVehicule,
  type SourceDuRefus, type VehiculeAuReelEnBase,
} from './vehiculesAuReelVue'

// LA VUE DU VÉHICULE AUX FRAIS RÉELS (conception 65, § 8, point 3) : les colonnes lues contre la préparée 28, chaque refus de la garde
// et chaque contrainte de ligne dits avant le clic sur la saisie telle qu'elle part, et ce que le module calcule pour l'année.

// La migration vit dans `supabase/preparees/` tant qu'elle n'est pas appliquée, puis dans l'export sous la version de sa ligne
// d'historique (VEHPLAF7-migration (A), 08/12/2026) : on la cherche aux deux endroits, et elle n'est qu'à un.
const LA_MIGRATION = ['../../supabase/schema/', '../../supabase/preparees/'].map((d) => new URL(d, import.meta.url).pathname)
  .flatMap((d) => readdirSync(d).filter((n) => /^\d{14}_vehicules_au_reel\.sql$/.test(n)).map((n) => d + n))
const MIGRATION = readFileSync(LA_MIGRATION[0], 'utf8')

const bien = (b: Partial<BienDuRegistre> = {}): BienDuRegistre => ({
  id: 'b1', libelle: 'Voiture du cabinet', valeur: 30000, date_acquisition: '2025-01-01', date_mise_en_service: null, duree_annees: 5,
  cumul_repris: null, cumul_repris_au: null, ...b,
})
const ligne = (l: Partial<VehiculeAuReelEnBase> = {}): VehiculeAuReelEnBase => ({
  id: 'v1', dossier_id: 'd1', annee: 2026, immobilisation_id: 'b1', libelle: null, genre: 'voiture_particuliere', norme_co2: 'wltp',
  co2: 130, premiere_mise_en_circulation: '2024-06-01', part_pro_numerateur: 70, part_pro_denominateur: 100,
  loyer_non_deductible: null, loyers_de_l_annee: null, location_debut: null, location_fin: null, modifiee_le: '2026-02-01T10:00:00+00:00', ...l,
})
const contexte = (c: Partial<ContexteDeLaSaisie> = {}): ContexteDeLaSaisie => ({
  dossierId: 'd1', annee: 2026, anneesValidees: [], auBareme: false, biens: [bien()], lignes: [], remplace: null, ...c,
})
const saisie = (s: Partial<SaisieDuVehicule> = {}): SaisieDuVehicule => ({
  ...SAISIE_VIERGE, immobilisationId: 'b1', norme: 'wltp', co2: '130', premiereMiseEnCirculation: '2024-06-01',
  partNumerateur: '70', partDenominateur: '100', ...s,
})
const location = (s: Partial<SaisieDuVehicule> = {}) =>
  saisie({ sorte: 'location', immobilisationId: '', libelle: 'LLD n° 1', locationDebut: '2026-04-15', ...s })

function source(s: SaisieDuVehicule, c = contexte()): SourceDuRefus | 'ok' {
  const j = jugerLaSaisie(s, c)
  return j.ok ? 'ok' : j.source
}

describe('la ligne lue', () => {
  it('les colonnes lues sont celles de la préparée, sans l’auteur ni la création', () => {
    const corps = /create table public\.vehicules_au_reel \(([\s\S]*?)\n\);/i.exec(MIGRATION)![1]
    const colonnes = [...corps.matchAll(/^ {2}([a-z_0-9]+) [a-z]/gm)].map((m) => m[1]).filter((c) => c !== 'constraint')
    expect(COLONNES_DES_VEHICULES_AU_REEL.split(', ').sort()).toEqual(colonnes.filter((c) => c !== 'cree_par' && c !== 'cree_le').sort())
  })

  it('une forme que la base n’écrit pas se rend nulle', () => {
    expect(vehiculeDeLaLigne(ligne(), 'd1')).not.toBeNull()
    expect(vehiculeDeLaLigne(ligne(), 'd2')).toBeNull()
    expect(vehiculeDeLaLigne({ ...ligne(), genre: 'utilitaire' }, 'd1')).toBeNull()
    expect(vehiculeDeLaLigne({ ...ligne(), loyer_non_deductible: '12.00' }, 'd1')).toBeNull()
    expect(vehiculeDeLaLigne({ ...ligne(), co2: 1.5 }, 'd1')).toBeNull()
    expect(vehiculeDeLaLigne({ ...ligne(), location_debut: '15/04/2026' }, 'd1')).toBeNull()
  })

  it('« Modifier » remplit la saisie de la ligne, qui se rejuge telle quelle', () => {
    const l = ligne()
    const j = jugerLaSaisie(saisieDeLaLigne(l), contexte({ lignes: [l], remplace: l }))
    expect(j.ok).toBe(true)
  })
})

describe('les refus dits avant le clic', () => {
  it('une saisie juste part avec sa ligne entière, et un libellé rogné', () => {
    const j = jugerLaSaisie(saisie(), contexte())
    expect(j).toMatchObject({ ok: true, ligne: { dossier_id: 'd1', annee: 2026, immobilisation_id: 'b1', libelle: null, co2: 130,
      part_pro_numerateur: 70, part_pro_denominateur: 100, location_debut: null } })
    const l = jugerLaSaisie(location({ libelle: '  LLD n° 1  ', loyerNonDeductible: '1 200,50' }), contexte())
    expect(l).toMatchObject({ ok: true, ligne: { immobilisation_id: null, libelle: 'LLD n° 1', loyer_non_deductible: 1200.5 } })
    expect(jugerLaSaisie(location({ loyersDeLAnnee: '1 234,56 €' }), contexte())).toMatchObject({ ok: true, ligne: { loyers_de_l_annee: 1234.56 } })
  })

  it('la garde : figée (pose et modification), véhicule changé, bien d’ailleurs, avant l’acquisition, année au barème — ses mots', () => {
    const R = REFUS_DE_LA_GARDE_DES_VEHICULES_AU_REEL
    const l = ligne()
    const cas: [SaisieDuVehicule, ContexteDeLaSaisie, keyof typeof R][] = [
      [saisie(), contexte({ anneesValidees: [2026] }), 'poseeFigee'],
      [saisie(), contexte({ anneesValidees: [2027], lignes: [l], remplace: l }), 'changeeFigee'],
      [location(), contexte({ lignes: [l], remplace: l }), 'changementDeVehicule'],
      [saisie({ immobilisationId: 'ailleurs' }), contexte(), 'bienDAilleurs'],
      [saisie(), contexte({ biens: [bien({ date_acquisition: '2027-02-01' })] }), 'avantLAcquisition'],
      [saisie(), contexte({ auBareme: true }), 'anneeAuBareme'],
    ]
    for (const [s, c, cle] of cas) {
      const j = jugerLaSaisie(s, c)
      expect(j.ok ? null : j.source, cle).toEqual({ garde: cle })
      if (!j.ok && !R[cle].includes('%')) expect(j.refus).toBe(R[cle])
    }
    const fige = jugerLaSaisie(saisie(), contexte({ anneesValidees: [2027] }))
    expect(fige.ok ? '' : fige.refus).toBe("L'exercice 2026 est figé par la validation de l'exercice 2027 : un véhicule n'y passe plus aux frais réels.")
    // Les mots de la garde sont ceux de la préparée (le reste du module, vehiculesAuReelEnBase.test.ts, les confronte au texte).
    expect(MIGRATION).toContain("'% : un véhicule n''y passe plus aux frais réels.'")
    // Le cadre 7 lu en partie : aucun jugement de l'année, dit.
    expect(source(saisie(), contexte({ auBareme: null }))).toEqual({ saisie: 'cadre7' })
  })

  it('chaque contrainte de ligne de la préparée a son refus avant le clic', () => {
    const cas: [SaisieDuVehicule, ContexteDeLaSaisie, (typeof CONTRAINTES_DES_VEHICULES_AU_REEL)[number]][] = [
      [saisie(), contexte({ annee: 1999 }), 'vehicules_au_reel_annee'],
      [saisie({ immobilisationId: '' }), contexte(), 'vehicules_au_reel_bien_ou_location'],
      [location({ libelle: '   ' }), contexte(), 'vehicules_au_reel_bien_ou_location'],
      [saisie({ co2: '1000' }), contexte(), 'vehicules_au_reel_co2'],
      [saisie({ norme: '' }), contexte(), 'vehicules_au_reel_co2'],
      [saisie({ genre: 'utilitaire' as never }), contexte(), 'vehicules_au_reel_genre'],
      [location({ libelle: 'x'.repeat(81) }), contexte(), 'vehicules_au_reel_libelle'],
      [location({ libelle: 'LLD\tn° 1' }), contexte(), 'vehicules_au_reel_libelle'],
      [location({ loyerNonDeductible: '-3' }), contexte(), 'vehicules_au_reel_loyer'],
      [location({ genre: 'hors_du_plafond', loyerNonDeductible: '100' }), contexte(), 'vehicules_au_reel_loyer'],
      [location({ loyersDeLAnnee: '-3' }), contexte(), 'vehicules_au_reel_loyers'],
      [location({ loyersDeLAnnee: '12,345' }), contexte(), 'vehicules_au_reel_loyers'],
      [location({ loyersDeLAnnee: '12 50' }), contexte(), 'vehicules_au_reel_loyers'],
      [location({ locationFin: '2026-04-01' }), contexte(), 'vehicules_au_reel_location'],
      [location({ locationDebut: '2027-01-01' }), contexte(), 'vehicules_au_reel_location_dans_l_annee'],
      [location({ locationDebut: '2024-01-01', locationFin: '2025-12-31' }), contexte(), 'vehicules_au_reel_location_dans_l_annee'],
      [saisie({ norme: 'xx' as never }), contexte(), 'vehicules_au_reel_norme'],
      [saisie({ norme: 'nedc' }), contexte(), 'vehicules_au_reel_norme_et_immatriculation'],
      [saisie({ norme: 'wltp', premiereMiseEnCirculation: '2020-02-29' }), contexte(), 'vehicules_au_reel_norme_et_immatriculation'],
      [saisie({ partNumerateur: '120' }), contexte(), 'vehicules_au_reel_part_pro'],
      [saisie({ partNumerateur: '0' }), contexte(), 'vehicules_au_reel_part_pro'],
      [saisie({ partDenominateur: '1000001', partNumerateur: '5' }), contexte(), 'vehicules_au_reel_part_pro'],
      [saisie(), contexte({ lignes: [ligne({ id: 'autre' })] }), 'vehicules_au_reel_un_bien_par_annee'],
      [location(), contexte({ lignes: [ligne({ id: 'autre', immobilisation_id: null, libelle: 'LLD n° 1', location_debut: '2026-01-01' })] }),
        'vehicules_au_reel_une_location_par_annee'],
    ]
    const vues = new Set<string>()
    for (const [s, c, nom] of cas) {
      expect(source(s, c), nom).toEqual({ contrainte: nom })
      vues.add(nom)
      // Chaque nom est bien une contrainte de la préparée.
      expect(MIGRATION).toContain(`constraint ${nom} `)
    }
    expect([...vues].sort()).toEqual([...CONTRAINTES_DES_VEHICULES_AU_REEL].sort())
    // La même ligne une autre année, ou la ligne que la modification remplace, ne se heurte pas.
    expect(source(saisie(), contexte({ lignes: [ligne({ id: 'autre', annee: 2025 })] }))).toBe('ok')
    const l = ligne()
    expect(source(saisie({ partNumerateur: '60' }), contexte({ lignes: [l], remplace: l }))).toBe('ok')
  })

  it('le vide se dit sans alarme ; ce qui n’est pas dit reste possible (le taux et la norme absents ensemble)', () => {
    const vide = jugerLaSaisie(saisie({ partNumerateur: '' }), contexte())
    expect(vide).toMatchObject({ ok: false, vide: true })
    expect(source(saisie({ norme: '', co2: '', premiereMiseEnCirculation: '' }))).toBe('ok')
  })

  it('les gestes retenus et les confirmations qui nomment', () => {
    expect(gesteRetenu({ annee: 2026, anneesValidees: [2026], auBareme: false })).toBe("L'exercice 2026 est validé : ses véhicules aux frais réels ne changent plus.")
    expect(gesteRetenu({ annee: 2026, anneesValidees: [], auBareme: true })).toBe(REFUS_DE_LA_GARDE_DES_VEHICULES_AU_REEL.anneeAuBareme)
    expect(gesteRetenu({ annee: 2026, anneesValidees: [], auBareme: null })).toContain('cadre 7')
    expect(gesteRetenu({ annee: 2026, anneesValidees: [], auBareme: false })).toBeNull()
    const j = jugerLaSaisie(saisie(), contexte())
    if (!j.ok) throw new Error('la saisie devait partir')
    expect(confirmationDeLaPose(j, false)).toContain('Poser « Voiture du cabinet » (bien du registre) aux frais réels pour 2026, part professionnelle 70 %')
    expect(confirmationDuRetrait(ligne(), [bien()])).toContain('Retirer « Voiture du cabinet » (bien du registre) des frais réels de 2026')
  })

  // La ligne posée entre dans la 2035 : la confirmation le dit, à la pose comme à la modification.
  it('la confirmation de la pose dit la case CC et le barème exclu, sans prétendre que rien n’entre dans la 2035', () => {
    const j = jugerLaSaisie(saisie(), contexte())
    if (!j.ok) throw new Error('la saisie devait partir')
    for (const remplace of [false, true]) {
      const texte = confirmationDeLaPose(j, remplace)
      expect(texte).not.toContain('entre encore dans la 2035')
      expect(texte).toContain('s’ajoute à la case CC de la 2035 de 2026 (la dotation entière reste en CH)')
      expect(texte).toContain('le barème kilométrique est exclu pour tous les véhicules de l’année')
    }
    const loue = jugerLaSaisie(location({}), contexte())
    if (!loue.ok) throw new Error('la saisie devait partir')
    expect(confirmationDeLaPose(loue, false)).toContain('case CC')
    expect(confirmationDeLaPose(loue, false)).not.toContain('en CH')
  })

  it('la confirmation du retrait d’une location nomme ses loyers et ses dates, et dit la case CC', () => {
    const loue = ligne({
      immobilisation_id: null, libelle: 'LLD n° 1', location_debut: '2026-04-15', location_fin: null,
      loyer_non_deductible: 1200, loyers_de_l_annee: 6000,
    })
    const texte = confirmationDuRetrait(loue, []).replace(/\s/g, ' ')
    expect(texte).toContain('la part annuelle de loyer non déductible (1 200,00 €), les loyers de l’année (6 000,00 €) et les dates de location (depuis le 15/04/2026)')
    expect(texte).toContain('quitte la case CC de la 2035 de 2026')
    expect(confirmationDuRetrait({ ...loue, location_fin: '2026-12-31' }, [])).toContain('du 15/04/2026 au 31/12/2026')
    // Rien de saisi ne se nomme pas ; un bien du registre n'a ni loyers ni dates de location.
    expect(confirmationDuRetrait({ ...loue, loyer_non_deductible: null, loyers_de_l_annee: null }, [])).not.toContain('loyers')
    const duBien = confirmationDuRetrait(ligne(), [bien()])
    expect(duBien).toContain('Sa part professionnelle, son CO2 et sa norme pour cette année sont perdus')
    expect(duBien).toContain('quitte la case CC')
    expect(duBien).not.toContain('location')
  })
})

describe('le calcul de l’année', () => {
  it('un bien plafonné : le plafond, puis la part professionnelle', () => {
    // 30 000 € sur cinq ans, WLTP 130 g, acquis le 1er janvier 2025 : 6 000 € de dotation en 2026, 18 300 / 30 000 admis.
    const c = calculDeLaLigne(ligne(), [bien()], null)
    expect(c.sorte).toBe('bien')
    if (c.sorte !== 'bien' || c.parts === null) throw new Error('calcul attendu')
    expect(c.plafond).toMatchObject({ sorte: 'plafond', centimes: 1830000 })
    expect(c.parts).toEqual({ dotation: 600000, horsPlafond: 234000, partPersonnelle: 109800, deductible: 256200 })
    expect(c.phrases.join(' ')).toContain('amortissement non déductible')
  })

  it('hors du plafond : la part professionnelle seule ; hors des tableaux : dit, sans calcul', () => {
    const hors = calculDeLaLigne(ligne({ genre: 'hors_du_plafond' }), [bien()], null)
    expect(hors.sorte === 'bien' && hors.parts).toMatchObject({ horsPlafond: 0, deductible: 420000 })
    const ancien = calculDeLaLigne(ligne(), [bien({ date_acquisition: '2016-05-01' })], null)
    expect(ancien.sorte === 'bien' && ancien.parts).toBeNull()
    expect(ancien.phrases[0]).toMatch(/^Hors des tableaux du plafond : Un véhicule acquis avant 2017/)
  })

  it('un véhicule loué : la part du loyer au prorata des mois, ou « à saisir »', () => {
    const loue = ligne({ immobilisation_id: null, libelle: 'LLD n° 1', location_debut: '2026-04-15', loyer_non_deductible: 1200 })
    const c = calculDeLaLigne(loue, [], null)
    expect(c).toMatchObject({ sorte: 'location', loyerDeLAnnee: 90000 })
    expect(calculDeLaLigne({ ...loue, loyer_non_deductible: null }, [], null)).toMatchObject({ loyerDeLAnnee: null })
    expect(calculDeLaLigne({ ...loue, loyer_non_deductible: null }, [], null).phrases[0]).toContain('à saisir')
  })
})

describe('VEHLOC-Q1 (B) : les loyers de l’année', () => {
  it('se saisissent pour une location, au centime ; vides, ils ne sont pas dits', () => {
    expect(jugerLaSaisie(location({ loyersDeLAnnee: '6 000,50' }), contexte())).toMatchObject({ ok: true, ligne: { loyers_de_l_annee: 6000.5 } })
    expect(jugerLaSaisie(location({ loyersDeLAnnee: '' }), contexte())).toMatchObject({ ok: true, ligne: { loyers_de_l_annee: null } })
  })

  it('donnent la part personnelle d’un usage mixte, la part non déductible ôtée d’abord, et l’écran le dit', () => {
    const loue = ligne({
      immobilisation_id: null, libelle: 'LLD n° 1', location_debut: '2026-01-01', location_fin: null, loyer_non_deductible: 1200,
      loyers_de_l_annee: 6000, part_pro_numerateur: 70, part_pro_denominateur: 100,
    })
    const c = calculDeLaLigne(loue, [], null)
    expect(c).toMatchObject({ sorte: 'location', loyerDeLAnnee: 120_000, partPersonnelleDesLoyers: 144_000 })
    expect(c.phrases.join(' ')).toContain('BOI-BNC-BASE-40-10, § 240')
    const sans = calculDeLaLigne({ ...loue, loyers_de_l_annee: null }, [], null)
    expect(sans).toMatchObject({ partPersonnelleDesLoyers: null })
    expect(sans.phrases.join(' ')).toContain('sont à saisir')
    expect(calculDeLaLigne({ ...loue, loyers_de_l_annee: 1000 }, [], null).sorte).toBe('illisible')
  })

  it('« Modifier » les remet dans le champ', () => {
    expect(saisieDeLaLigne(ligne({ immobilisation_id: null, libelle: 'L', location_debut: '2026-01-01', loyers_de_l_annee: 6000.5 })).loyersDeLAnnee).toBe('6000,50')
  })
})

describe('VEHLOC2-Q1 (B) : le montant des loyers, celui que leurs pièces retiennent en charge, dit selon le genre', () => {
  it('une voiture particulière : TTC, la TVA de sa location ne se déduisant pas', () => {
    expect(libelleDesLoyers('voiture_particuliere')).toBe('Loyers TTC de l’année (€)')
    expect(phraseDesLoyers('voiture_particuliere')).toContain('CGI, ann. II, art. 206, IV-2-6° et 10°')
    expect(phraseDesLoyers('voiture_particuliere')).toContain('les pièces de loyer n’en portent pas')
  })

  it('hors du plafond : hors taxe quand le dossier déduit leur TVA, TTC sinon — la base ne le sait pas, le champ le dit', () => {
    expect(libelleDesLoyers('hors_du_plafond')).toBe('Loyers de l’année, au montant retenu en charge (€)')
    const phrase = phraseDesLoyers('hors_du_plafond')
    expect(phrase).toContain('Hors taxe quand le dossier est redevable et déduit leur TVA')
    expect(phrase).toContain('BOI-TVA-DED-30-30-20, § 35')
    expect(phrase).toContain('TTC sinon')
  })

  it('le calcul est le même, et ses phrases disent le montant que la ligne tient', () => {
    const loue = ligne({
      immobilisation_id: null, libelle: 'LLD n° 1', location_debut: '2026-01-01', location_fin: null, genre: 'hors_du_plafond',
      norme_co2: null, co2: null, premiere_mise_en_circulation: null, loyers_de_l_annee: 6000, part_pro_numerateur: 70, part_pro_denominateur: 100,
    })
    const c = calculDeLaLigne(loue, [], null)
    expect(c).toMatchObject({ sorte: 'location', loyerDeLAnnee: 0, partPersonnelleDesLoyers: 180_000 })
    expect(c.phrases.join(' ')).toContain('de loyers au montant retenu en charge, part professionnelle')
    expect(c.phrases.join(' ')).not.toContain('TTC')
    const sans = calculDeLaLigne({ ...loue, loyers_de_l_annee: null }, [], null)
    expect(sans.phrases.join(' ')).toContain('les loyers de 2026 (au montant retenu en charge) sont à saisir')
    const vp = calculDeLaLigne({ ...loue, genre: 'voiture_particuliere', loyer_non_deductible: 1200, loyers_de_l_annee: null }, [], null)
    expect(vp.phrases.join(' ')).toContain('les loyers TTC de 2026 sont à saisir')
  })
})
