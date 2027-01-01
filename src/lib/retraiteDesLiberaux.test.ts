import { describe, expect, it } from 'vitest'
import {
  anneeDAffiliationALaCaisse, derniereAnneeDeLaDispense, BAREMES_RETRAITE, HYPOTHESE_AVANT_L_AFFILIATION, CAISSE_DE_LA_PROFESSION, MOTIF_EXONERATION_NON_DITE,
  estimerRetraite, type EntreeRetraite,
} from './retraiteDesLiberaux'
import { CAS_REFERENCE_RETRAITE, MOTEUR_REFERENCE_RETRAITE, type CasReferenceRetraite } from './retraiteDesLiberauxReference'
import { PLAFONDS_SECURITE_SOCIALE, estimerCotisationsUrssaf } from './voletSocialPamc'

// Nos chiffres contre ceux du moteur de l'Urssaf (outils/cotisations/oracle.mjs retraite), jamais contre les nôtres.

const entreeDe = (c: CasReferenceRetraite): EntreeRetraite => ({
  annee: c.entree.annee,
  profession: c.entree.profession,
  remplacant: false,
  revenuBrutSocial: c.entree.revenuBrutSocial,
  revenuProfessionnelPositif: true,
  recettesBrutes: c.entree.recettesBrutes,
  honorairesConventionnes: c.entree.honorairesConventionnes,
  depassements: c.entree.depassements,
  parametres: c.entree.parametres,
  cumulEmploiRetraite: CAISSE_DE_LA_PROFESSION[c.entree.profession] === 'carmf' ? c.entree.enRetraite : null,
  // Le moteur de l'Urssaf ne connaît pas la case de la dispense (RET-Q2) : l'estimation d'hier, sans elle.
  dispenseDesDebuts: { tenue: false },
  exonerationEnZonePrioritaire: { tenue: false },
})

const enCentimes = (euros: number) => Math.round(euros * 100)

// L'UNE EXCEPTION, ET SON NOMBRE. En 2026, le complémentaire de la CARPIMKO porté à son plancher (0,5 plafond) ou à son
// plafond (3 plafonds) : le moteur arrondit la cotisation sur le plafond MENSUEL puis la multiplie par douze (2 088 € et
// 12 540 €), quand la CARPIMKO publie 2 091 € et 12 544 € (carpimko.com, « selon mes revenus », relu le 10/11/2026) —
// l'arrondi à l'euro de l'annuel. L'application suit la caisse ; le test exige que l'écart soit EXACTEMENT celui-là.
const plafondDuMois = (annee: number) => PLAFONDS_SECURITE_SOCIALE[annee] / 12
function complementaireCarpimkoBorne(c: CasReferenceRetraite): { moteur: number; caisse: number } | null {
  if (c.entree.annee !== 2026 || CAISSE_DE_LA_PROFESSION[c.entree.profession] !== 'carpimko') return null
  const p = PLAFONDS_SECURITE_SOCIALE[2026]
  const borne = c.attendu.assiette < p / 2 ? 0.5 : c.attendu.assiette > 3 * p ? 3 : null
  if (borne === null) return null
  return {
    moteur: 12 * Math.round(borne * plafondDuMois(2026) * 0.087),
    caisse: Math.round(borne * p * 0.087),
  }
}
// 26 depuis RET2Q3-Q1 (16/11/2026) : deux des vingt-huit d'hier, une auxiliaire installée le 15 octobre 2026, relèvent
// désormais de l'année qui précède l'affiliation (ci-dessous), où la CARPIMKO n'appelle rien.
// 36 depuis le 18/12/2026 : les profils du premier dossier (oracle.mjs, « LES PROFILS ») en ajoutent dix — l'infirmier ou le
// masseur-kinésithérapeute de 2026 à 15 000 et 30 000 €, sous le plancher, dans ses cinq situations.
const EXCEPTIONS_ATTENDUES = 36

// LA SECONDE EXCEPTION, ET SON NOMBRE (RET2-Q3, tranchée par le cabinet le 16/11/2026 : « (A) Zéro l'année qui précède
// l'affiliation »). Un médecin dont l'activité commence en octobre, novembre ou décembre de l'exercice n'est affilié à la
// CARMF qu'au 1er janvier suivant (« Début d'exercice libéral », CARMF, édition 2026 : « Votre affiliation est prononcée au
// premier jour du trimestre civil suivant le début de l'exercice non salarié ») : la caisse n'appelle rien sur l'année du
// début, que le moteur, qui ignore l'affiliation, chiffre comme une autre. L'application suit la caisse. Le cas se reconnaît
// ICI sur la date seule — le mois du début et son année, celle de l'exercice —, jamais par la fonction du module ; le test
// exige que le moteur y compte quelque chose, nous rien, sur EXACTEMENT ces cas. La CARPIMKO (« Mon affiliation ») et la
// CARCDSF (« Montant des cotisations en début d'activité », 2026) disent la même règle (RET2Q3-Q1, 16/11/2026) : leurs cas
// d'un début au 15 octobre s'y ajoutent, six chacune (trois en 2025, trois en 2026), le dentiste et la sage-femme compris ;
// ceux de la CIPAV restent confrontés au moteur.
const CAISSES_AFFILIEES_AU_TRIMESTRE_SUIVANT = ['carmf', 'carpimko', 'carcdsf']
const avantLAffiliationALaCaisse = (c: CasReferenceRetraite): boolean => {
  const debut = c.entree.parametres.debutActivite
  return CAISSES_AFFILIEES_AU_TRIMESTRE_SUIVANT.includes(CAISSE_DE_LA_PROFESSION[c.entree.profession])
    && Number(debut.slice(0, 4)) === c.entree.annee && Number(debut.slice(5, 7)) >= 10
}
const AVANT_L_AFFILIATION_ATTENDUS = { carmf: 6, carpimko: 6, carcdsf: 12 }

describe('la retraite des professions libérales, contre le moteur de l’Urssaf', () => {
  it('porte une grille réelle : les deux années, les trois caisses, la création, l’ACRE, le cumul', () => {
    expect(MOTEUR_REFERENCE_RETRAITE).toBe('modele-ti 1.0.0')
    expect(CAS_REFERENCE_RETRAITE.length).toBeGreaterThanOrEqual(300)
    expect(new Set(CAS_REFERENCE_RETRAITE.map((c) => c.entree.annee))).toEqual(new Set(Object.keys(BAREMES_RETRAITE).map(Number)))
    for (const caisse of ['carpimko', 'carmf', 'carcdsf', 'cipav']) {
      expect(CAS_REFERENCE_RETRAITE.filter((c) => CAISSE_DE_LA_PROFESSION[c.entree.profession] === caisse).length).toBeGreaterThanOrEqual(60)
    }
    expect(CAS_REFERENCE_RETRAITE.filter((c) => c.attendu.acreAppliquee).length).toBeGreaterThanOrEqual(20)
    expect(CAS_REFERENCE_RETRAITE.filter((c) => c.attendu.plafondProratise < c.attendu.plafond).length).toBeGreaterThanOrEqual(40)
    expect(CAS_REFERENCE_RETRAITE.filter((c) => c.entree.enRetraite).length).toBeGreaterThanOrEqual(4)
    expect(CAS_REFERENCE_RETRAITE.filter((c) => c.attendu.priseEnChargeRetraiteDeBase > 0).length).toBeGreaterThanOrEqual(30)
  })

  it('rend chaque cotisation au centime, sur chaque cas', () => {
    let exceptions = 0
    const avantLAffiliation: Record<string, number> = { carmf: 0, carpimko: 0, carcdsf: 0 }
    for (const c of CAS_REFERENCE_RETRAITE) {
      const r = estimerRetraite(entreeDe(c))
      if (!r.disponible) throw new Error(`${c.cas} : ${r.motif}`)
      const e = r.estimation
      const a = c.attendu
      if (avantLAffiliationALaCaisse(c)) {
        const caisse = CAISSE_DE_LA_PROFESSION[c.entree.profession]
        avantLAffiliation[caisse]++
        // Le moteur appelle la base et l'invalidité-décès (et les PCV) ; la caisse, rien.
        expect(a.total, c.cas).toBeGreaterThan(0)
        expect(a.invaliditeDeces, c.cas).toBeGreaterThan(0)
        expect(e, c.cas).toEqual({
          caisse, assiette: enCentimes(a.assiette), assietteMinimale: e.assietteMinimale, retraiteDeBase: 0,
          priseEnChargeRetraiteDeBase: 0, retraiteComplementaire: 0, invaliditeDeces: 0, pcv: 0, priseEnChargePcv: 0, total: 0,
          hypotheses: [`${caisse}-annee-avant-l-affiliation`],
        })
        continue
      }
      const borne = complementaireCarpimkoBorne(c)
      let ecart = 0
      if (borne !== null) {
        exceptions++
        expect(a.retraiteComplementaire, c.cas).toBe(borne.moteur)
        expect(e.retraiteComplementaire, c.cas).toBe(enCentimes(borne.caisse))
        ecart = borne.caisse - borne.moteur
      } else {
        expect(e.retraiteComplementaire, c.cas).toBe(enCentimes(a.retraiteComplementaire))
      }
      expect(e.assiette, c.cas).toBe(enCentimes(a.assiette))
      expect(e.retraiteDeBase, c.cas).toBe(enCentimes(a.retraiteDeBase))
      // Les deux prises en charge, le moteur ne les arrondit pas : nous au centime le plus proche du montant exact,
      // lui en flottants (3 431,645 € lui vaut 3 431,644999…) — à un demi-centime au plus.
      expect(Math.abs(e.priseEnChargeRetraiteDeBase - a.priseEnChargeRetraiteDeBase * 100), c.cas).toBeLessThanOrEqual(0.5 + 1e-6)
      expect(e.invaliditeDeces, c.cas).toBe(enCentimes(a.invaliditeDeces))
      expect(e.pcv, c.cas).toBe(enCentimes(a.pcv))
      expect(Math.abs(e.priseEnChargePcv - a.priseEnChargePcv * 100), c.cas).toBeLessThanOrEqual(0.5 + 1e-6)
      expect(e.total, c.cas).toBe(enCentimes(a.total + ecart))
    }
    expect(exceptions).toBe(EXCEPTIONS_ATTENDUES)
    expect(avantLAffiliation).toEqual(AVANT_L_AFFILIATION_ATTENDUS)
  })
})

describe('la retraite de la CIPAV (RET-Q1), contre le moteur', () => {
  const cipav = CAS_REFERENCE_RETRAITE.filter((c) => c.entree.profession === 'liberal_cipav')
  const p = (c: CasReferenceRetraite) => c.attendu.plafond

  it('franchit chaque borne : le plancher et le plafond de l’invalidité-décès, les deux tranches du complémentaire', () => {
    for (const [nom, borne] of [['37 %', 0.37], ['1 plafond', 1], ['1,85 plafond', 1.85], ['4 plafonds', 4]] as const) {
      expect(cipav.some((c) => c.attendu.assiette < borne * p(c)), nom).toBe(true)
      expect(cipav.some((c) => c.attendu.assiette > borne * p(c)), nom).toBe(true)
    }
    expect(cipav.filter((c) => c.attendu.acreAppliquee).length).toBeGreaterThanOrEqual(8)
    expect(cipav.filter((c) => c.attendu.plafondProratise < c.attendu.plafond).length).toBeGreaterThanOrEqual(12)
  })

  it('n’a ni PCV ni prise en charge, et suppose l’invalidité-décès due avant 68 ans', () => {
    for (const c of cipav) {
      expect(c.attendu.pcv + c.attendu.priseEnChargePcv + c.attendu.priseEnChargeRetraiteDeBase, c.cas).toBe(0)
      const r = estimerRetraite(entreeDe(c))
      if (!r.disponible) throw new Error(r.motif)
      expect(r.estimation.caisse).toBe('cipav')
      expect(r.estimation.hypotheses).toEqual(['cipav-invalidite-deces-avant-68-ans-supposee'])
    }
  })

  it('chiffre un architecte à 60 000 € en 2026 comme le moteur, poste par poste', () => {
    const c = cipav.find((x) => x.cas === '2026, 60000 €, CIPAV')!
    // Assiette 44 400 € : base 8,73 % et 1,87 % ; complémentaire 11 % sous le plafond ; invalidité-décès 0,5 %.
    expect(c.attendu).toMatchObject({ assiette: 44_400, retraiteDeBase: 3876 + 830, retraiteComplementaire: 4884, invaliditeDeces: 222, total: 9812 })
    const r = estimerRetraite(entreeDe(c))
    expect(r.disponible && r.estimation.total).toBe(981_200)
  })
})

describe('ce que l’estimation de la retraite refuse ou suppose', () => {
  const base: EntreeRetraite = {
    annee: 2026,
    profession: 'auxiliaire_medical',
    remplacant: false,
    revenuBrutSocial: 60_000,
    revenuProfessionnelPositif: true,
    recettesBrutes: 80_000,
    honorairesConventionnes: 80_000,
    depassements: 0,
    parametres: { tenus: true, debutActivite: '2015-01-01', acre: null, tauxDentiste: null },
    cumulEmploiRetraite: null,
    dispenseDesDebuts: { tenue: false },
    exonerationEnZonePrioritaire: { tenue: false },
  }

  it('se tait quand le volet de l’Urssaf se tait, pour la même raison', () => {
    const r = estimerRetraite({ ...base, profession: null })
    expect(r).toEqual({ disponible: false, motif: 'Choisissez la profession pour estimer les cotisations.' })
  })

  it('refuse une année sans barème', () => {
    const r = estimerRetraite({ ...base, annee: 2027 })
    expect(r.disponible).toBe(false)
  })

  it('demande au médecin s’il cumule retraite et activité, sans défaut', () => {
    const r = estimerRetraite({ ...base, profession: 'medecin_secteur_1' })
    expect(r.disponible).toBe(false)
    if (!r.disponible) expect(r.motif).toMatch(/cumule sa retraite/)
  })

  it('dit ce que la CARCDSF accorde sur demande, et que l’estimation suppose demandé', () => {
    const r = estimerRetraite({ ...base, profession: 'chirurgien_dentiste', revenuBrutSocial: 8_000, parametres: { tenus: true, debutActivite: '2015-01-01', acre: null, tauxDentiste: 0.35 } })
    expect(r.disponible && r.estimation.hypotheses).toEqual([
      'carcdsf-reduction-du-forfait-supposee-demandee',
      'carcdsf-exoneration-des-pcv-supposee-demandee',
    ])
    const haut = estimerRetraite({ ...base, profession: 'sage_femme', revenuBrutSocial: 100_000 })
    expect(haut.disponible && haut.estimation.hypotheses).toEqual([])
  })

  it('dit le complémentaire de la CARMF compté dû les deux premières années, que le moteur ne dispense jamais', () => {
    const medecin = { ...base, profession: 'medecin_secteur_1' as const, cumulEmploiRetraite: false }
    const debut = estimerRetraite({ ...medecin, parametres: { tenus: true, debutActivite: '2025-01-02', acre: false, tauxDentiste: null } })
    expect(debut.disponible && debut.estimation.hypotheses).toEqual(['carmf-debut-d-activite-complementaire-suppose-du'])
    const installe = estimerRetraite({ ...medecin, parametres: { tenus: true, debutActivite: '2025-01-01', acre: false, tauxDentiste: null } })
    expect(installe.disponible && installe.estimation.hypotheses).toEqual([])
  })
})

// LA DISPENSE DU COMPLÉMENTAIRE DE LA CARMF DES DÉBUTS (RET-Q2) : la case dite par le cabinet, lue dans les deux premières
// années civiles d'affiliation seulement (l'affiliation au premier jour du trimestre civil qui suit le début, CARMF 2026).
describe('la dispense du complémentaire de la CARMF des débuts (RET-Q2)', () => {
  const medecin = (debutActivite: string, annee: number, dispenseDesDebuts: EntreeRetraite['dispenseDesDebuts']): EntreeRetraite => ({
    annee, profession: 'medecin_secteur_1', remplacant: false, revenuBrutSocial: 60_000, revenuProfessionnelPositif: true,
    recettesBrutes: 80_000, honorairesConventionnes: 80_000, depassements: null,
    parametres: { tenus: true, debutActivite, acre: false, tauxDentiste: null }, cumulEmploiRetraite: false, dispenseDesDebuts,
    exonerationEnZonePrioritaire: { tenue: false },
  })
  const estimee = (e: EntreeRetraite) => {
    const r = estimerRetraite(e)
    if (!r.disponible) throw new Error(r.motif)
    return r.estimation
  }

  it('la dernière année : la seconde année civile d’affiliation, l’affiliation au trimestre qui suit le début', () => {
    expect(derniereAnneeDeLaDispense('2025-01-01')).toBe(2026)
    expect(derniereAnneeDeLaDispense('2025-09-30')).toBe(2026)
    expect(derniereAnneeDeLaDispense('2025-10-01')).toBe(2027)
    expect(derniereAnneeDeLaDispense('2025-12-31')).toBe(2027)
    expect(derniereAnneeDeLaDispense('2025-13-01')).toBeNull()
    expect(derniereAnneeDeLaDispense('01/10/2025')).toBeNull()
  })

  it('non tenue : l’estimation d’hier, le complémentaire compté dû et dit les deux premières années', () => {
    const e = estimee(medecin('2025-03-10', 2025, { tenue: false }))
    expect(e.retraiteComplementaire).toBeGreaterThan(0)
    expect(e.hypotheses).toContain('carmf-debut-d-activite-complementaire-suppose-du')
  })

  // CARMF-DISPENSE-Q1 (A), 27/12/2026 : la dispense porte sur les appels des deux premières années, jamais sur les revenus
  // de ces années, qui feront appeler le complémentaire deux ans plus tard ; dite, elle se DIT et ne retranche rien.
  // CARMF-DISPENSE-Q2 (A), 28/12/2026 : la case ne change aucun montant, l'estimation ne l'attend plus ; non renseignée, la
  // dispense se dit comme une hypothèse, et les montants sont ceux d'une dispense dite oui ou non.
  it('tenue, dans la fenêtre : non dite, estimée et dite comme une hypothèse ; dite oui ou non, le complémentaire compté, la dispense dite', () => {
    const nonDite = estimee(medecin('2024-11-15', 2025, { tenue: true, dispense: null }))
    expect(nonDite.hypotheses).toEqual(['carmf-dispense-non-renseignee'])
    const oui = estimee(medecin('2024-11-15', 2025, { tenue: true, dispense: true }))
    const non = estimee(medecin('2024-11-15', 2025, { tenue: true, dispense: false }))
    expect(oui.retraiteComplementaire).toBeGreaterThan(0)
    expect(oui.retraiteComplementaire).toBe(non.retraiteComplementaire)
    expect(oui.total).toBe(non.total)
    expect(oui.hypotheses).toEqual(['carmf-complementaire-dispense'])
    expect(non.hypotheses).not.toContain('carmf-complementaire-dispense')
    expect(non.hypotheses).not.toContain('carmf-debut-d-activite-complementaire-suppose-du')
    expect(oui.retraiteDeBase).toBe(non.retraiteDeBase)
    expect(oui.invaliditeDeces).toBe(non.invaliditeDeces)
    expect(nonDite).toEqual({ ...oui, hypotheses: ['carmf-dispense-non-renseignee'] })
    expect(nonDite.retraiteComplementaire).toBeGreaterThan(0)
    expect(oui.hypotheses).not.toContain('carmf-dispense-non-renseignee')
    expect(non.hypotheses).not.toContain('carmf-dispense-non-renseignee')
  })

  it('le cas de la fiche : un médecin de secteur 1 installé le 01/02/2026, dispensé — le complémentaire de ses revenus compté', () => {
    // 2026 : 11,80 % de l'assiette sous 3,5 plafonds (CARMF, « Guide du médecin cotisant » 2026). Un revenu de 60 000 € fait
    // une assiette de 44 400 € en 2026 (l'assiette sociale unique, 26 % d'abattement) : 44 400 × 11,80 % = 5 239,20 €, à
    // l'euro 5 239 € — l'assiette lue de l'estimation, jamais supposée égale au revenu saisi.
    const e = estimee(medecin('2026-02-01', 2026, { tenue: true, dispense: true }))
    expect(e.assiette).toBe(4_440_000)
    expect(e.retraiteComplementaire).toBe(523_900)
    expect(e.hypotheses).toEqual(['carmf-complementaire-dispense'])
    // La dispense non renseignée (CARMF-DISPENSE-Q2 (A)) : les mêmes 5 239 €, la dispense dite comme une hypothèse.
    const nonDite = estimee(medecin('2026-02-01', 2026, { tenue: true, dispense: null }))
    expect(nonDite.retraiteComplementaire).toBe(523_900)
    expect(nonDite.total).toBe(e.total)
    expect(nonDite.hypotheses).toEqual(['carmf-dispense-non-renseignee'])
    // 2025 : 10,20 % ; un médecin installé le 01/03/2025, dispensé, sa première année.
    const e2025 = estimee(medecin('2025-03-01', 2025, { tenue: true, dispense: true }))
    expect(e2025.retraiteComplementaire).toBe(Math.round(e2025.assiette * 0.102 / 100) * 100)
    expect(e2025.retraiteComplementaire).toBeGreaterThan(0)
    // Le total compte le complémentaire : la base, l'invalidité-décès, les PCV et lui, à l'euro.
    expect(e.total).toBe(
      Math.round((e.retraiteDeBase + e.retraiteComplementaire + e.invaliditeDeces + e.pcv) / 100) * 100,
    )
  })

  it('tenue, hors de la fenêtre : la règle ne joue plus, la case ne se lit pas', () => {
    // Un début au 15/11/2023 : affilié au 1er janvier 2024, la dispense ne joue plus en 2026.
    expect(derniereAnneeDeLaDispense('2023-11-15')).toBe(2025)
    const apres = estimee(medecin('2023-11-15', 2026, { tenue: true, dispense: null }))
    expect(apres.retraiteComplementaire).toBeGreaterThan(0)
    expect(apres.hypotheses).not.toContain('carmf-complementaire-dispense')
    expect(estimee(medecin('2023-11-15', 2026, { tenue: true, dispense: true })).retraiteComplementaire)
      .toBe(apres.retraiteComplementaire)
  })

  it('tenue sans les paramètres : l’entrée se contredit, l’estimation se tait', () => {
    const r = estimerRetraite({ ...medecin('2024-11-15', 2025, { tenue: true, dispense: true }), parametres: { tenus: false } })
    expect(r.disponible).toBe(false)
  })

  it('les autres caisses ne lisent pas la case', () => {
    const infirmiere = estimerRetraite({ ...medecin('2024-11-15', 2025, { tenue: true, dispense: null }), profession: 'auxiliaire_medical', cumulEmploiRetraite: null })
    expect(infirmiere.disponible).toBe(true)
  })
})


// L'EXONÉRATION DES COTISATIONS DE RETRAITE 2025 D'UN MÉDECIN EN CUMUL EXERÇANT EN ZONE D'INTERVENTION PRIORITAIRE (RET2-Q2) :
// la case dite par le cabinet, lue en 2025 seulement, pour un médecin dont le cumul est dit « oui » (loi n° 2025-199, art. 6).
describe('l’exonération de 2025 en zone d’intervention prioritaire (RET2-Q2)', () => {
  const medecin = (annee: number, cumul: boolean | null, exonerationEnZonePrioritaire: EntreeRetraite['exonerationEnZonePrioritaire'],
    debutActivite = '2010-01-01'): EntreeRetraite => ({
    annee, profession: 'medecin_secteur_1', remplacant: false, revenuBrutSocial: 60_000, revenuProfessionnelPositif: true,
    recettesBrutes: 80_000, honorairesConventionnes: 80_000, depassements: null,
    parametres: { tenus: true, debutActivite, acre: false, tauxDentiste: null }, cumulEmploiRetraite: cumul,
    dispenseDesDebuts: { tenue: true, dispense: null }, exonerationEnZonePrioritaire,
  })
  const estimee = (e: EntreeRetraite) => {
    const r = estimerRetraite(e)
    if (!r.disponible) throw new Error(r.motif)
    return r.estimation
  }

  it('non tenue (le drapeau baissé) : l’estimation d’hier, les cotisations comptées dues', () => {
    const e = estimee(medecin(2025, true, { tenue: false }))
    expect(e.retraiteDeBase).toBeGreaterThan(0)
    expect(e.retraiteComplementaire).toBeGreaterThan(0)
    expect(e.pcv).toBeGreaterThan(0)
    expect(e.invaliditeDeces).toBe(0)
    expect(e.hypotheses).not.toContain('carmf-exoneration-en-zone-prioritaire')
  })

  it('tenue, en 2025, le cumul dit : non dite, l’estimation se tait ; dite oui, rien n’est dû ; non, l’estimation d’hier', () => {
    const tait = estimerRetraite(medecin(2025, true, { tenue: true, exoneration: null }))
    expect(tait).toEqual({ disponible: false, motif: MOTIF_EXONERATION_NON_DITE })
    const oui = estimee(medecin(2025, true, { tenue: true, exoneration: true }))
    const non = estimee(medecin(2025, true, { tenue: true, exoneration: false }))
    const hier = estimee(medecin(2025, true, { tenue: false }))
    expect(non).toEqual(hier)
    expect(oui).toEqual({
      ...hier, retraiteDeBase: 0, priseEnChargeRetraiteDeBase: 0, retraiteComplementaire: 0, invaliditeDeces: 0, pcv: 0,
      priseEnChargePcv: 0, total: 0, hypotheses: ['carmf-exoneration-en-zone-prioritaire'],
    })
    expect(oui.assiette).toBe(hier.assiette)
  })

  it('exonéré, la dispense des débuts ne se demande plus : rien n’est dû au complémentaire', () => {
    // Un début au 15/11/2024 : la dispense des débuts se lirait en 2025, non dite elle se dirait comme une hypothèse
    // (CARMF-DISPENSE-Q2 (A)) ; exonéré, elle ne se dit même plus.
    expect(estimee(medecin(2025, true, { tenue: true, exoneration: false }, '2024-11-15')).hypotheses)
      .toContain('carmf-dispense-non-renseignee')
    const exonere = estimee(medecin(2025, true, { tenue: true, exoneration: true }, '2024-11-15'))
    expect(exonere.total).toBe(0)
    expect(exonere.hypotheses).toEqual(['carmf-exoneration-en-zone-prioritaire'])
  })

  it('hors de 2025, sans le cumul, ou pour une autre profession, la case ne se lit pas', () => {
    expect(estimee(medecin(2026, true, { tenue: true, exoneration: true }))).toEqual(estimee(medecin(2026, true, { tenue: false })))
    expect(estimee(medecin(2026, true, { tenue: true, exoneration: null })).total).toBeGreaterThan(0)
    expect(estimee(medecin(2025, false, { tenue: true, exoneration: null }))).toEqual(estimee(medecin(2025, false, { tenue: false })))
    const infirmiere = estimerRetraite({ ...medecin(2025, null, { tenue: true, exoneration: null }), profession: 'auxiliaire_medical' })
    expect(infirmiere.disponible).toBe(true)
  })
})

// L'ANNÉE DU DÉBUT QUI PRÉCÈDE L'AFFILIATION À LA CARMF (RET2-Q3, tranchée le 16/11/2026 : « (A) Zéro l'année qui précède
// l'affiliation ») : la CARMF affilie au premier jour du trimestre civil qui suit le début (« Début d'exercice libéral »,
// édition 2026) ; un début en octobre, novembre ou décembre ne lui doit rien sur l'année du début.
describe('l’année du début qui précède l’affiliation à la CARMF (RET2-Q3)', () => {
  const medecin = (debutActivite: string, annee = 2026, autres: Partial<EntreeRetraite> = {}): EntreeRetraite => ({
    annee, profession: 'medecin_secteur_1', remplacant: false, revenuBrutSocial: 6_000, revenuProfessionnelPositif: true,
    recettesBrutes: 8_000, honorairesConventionnes: 8_000, depassements: null,
    parametres: { tenus: true, debutActivite, acre: false, tauxDentiste: null }, cumulEmploiRetraite: false,
    dispenseDesDebuts: { tenue: true, dispense: false }, exonerationEnZonePrioritaire: { tenue: false }, ...autres,
  })
  const estimee = (e: EntreeRetraite) => {
    const r = estimerRetraite(e)
    if (!r.disponible) throw new Error(r.motif)
    return r.estimation
  }
  const RIEN = {
    retraiteDeBase: 0, priseEnChargeRetraiteDeBase: 0, retraiteComplementaire: 0, invaliditeDeces: 0, pcv: 0, priseEnChargePcv: 0,
    total: 0, hypotheses: ['carmf-annee-avant-l-affiliation'],
  }

  it('l’année d’affiliation : le trimestre civil qui suit le début, le 1er octobre compris', () => {
    expect(anneeDAffiliationALaCaisse('2026-01-01')).toBe(2026)
    expect(anneeDAffiliationALaCaisse('2026-09-30')).toBe(2026)
    expect(anneeDAffiliationALaCaisse('2026-10-01')).toBe(2027)
    expect(anneeDAffiliationALaCaisse('2026-12-31')).toBe(2027)
    expect(anneeDAffiliationALaCaisse('2026-00-10')).toBeNull()
    expect(anneeDAffiliationALaCaisse('15/11/2026')).toBeNull()
    // La dispense des débuts en dépend toujours : ses deux premières années civiles d'affiliation.
    expect(derniereAnneeDeLaDispense('2026-10-01')).toBe(2028)
  })

  it('un médecin installé le 15 novembre ne doit rien à la CARMF sur l’année du début, et l’estimation le dit', () => {
    const e = estimee(medecin('2026-11-15'))
    expect(e).toMatchObject({ caisse: 'carmf', ...RIEN })
    // L'assiette reste dite : celle de l'Urssaf, dont les cotisations sont dues dès le début.
    const urssaf = estimerCotisationsUrssaf(medecin('2026-11-15'))
    if (!urssaf.disponible) throw new Error(urssaf.motif)
    expect(e.assiette).toBe(Math.round(urssaf.estimation.assiette * 100))
    expect(urssaf.estimation.total).toBeGreaterThan(0)
  })

  it('les bornes : un début au 30 septembre s’affilie le 1er octobre et cotise ; du 1er octobre au 31 décembre, rien', () => {
    const septembre = estimee(medecin('2026-09-30'))
    expect(septembre.total).toBeGreaterThan(0)
    expect(septembre.invaliditeDeces).toBeGreaterThan(0)
    expect(septembre.hypotheses).not.toContain('carmf-annee-avant-l-affiliation')
    for (const d of ['2026-10-01', '2026-10-15', '2026-12-31']) expect(estimee(medecin(d)), d).toMatchObject(RIEN)
    // Le secteur 2 aussi : c'est la caisse qui n'appelle rien.
    expect(estimee(medecin('2026-11-15', 2026, { profession: 'medecin_secteur_2' }))).toMatchObject(RIEN)
  })

  it('ne demande ni le cumul, ni la dispense, ni l’exonération, qui n’y changeraient rien', () => {
    const rien = medecin('2025-11-15', 2025, {
      cumulEmploiRetraite: null, dispenseDesDebuts: { tenue: true, dispense: null },
      exonerationEnZonePrioritaire: { tenue: true, exoneration: null },
    })
    expect(estimee(rien)).toMatchObject(RIEN)
    expect(estimee({ ...rien, cumulEmploiRetraite: true })).toMatchObject(RIEN)
    expect(estimee({ ...rien, dispenseDesDebuts: { tenue: false } })).toMatchObject(RIEN)
  })

  it('l’année qui suit, la première d’affiliation : la dispense non renseignée se dit, le reste se compte', () => {
    // CARMF-DISPENSE-Q2 (A) : la dispense non renseignée se dit comme une hypothèse, sans taire l'estimation.
    const nonDite = estimee(medecin('2025-11-15', 2026, { dispenseDesDebuts: { tenue: true, dispense: null } }))
    expect(nonDite.hypotheses).toContain('carmf-dispense-non-renseignee')
    expect(nonDite.retraiteComplementaire).toBeGreaterThan(0)
    const e = estimee(medecin('2025-11-15', 2026))
    expect(e.retraiteDeBase).toBeGreaterThan(0)
    expect(e.hypotheses).not.toContain('carmf-annee-avant-l-affiliation')
  })

  it('la CIPAV, et un médecin sans début d’activité lu, gardent l’estimation d’hier', () => {
    const cipav = estimee(medecin('2026-11-15', 2026, { profession: 'liberal_cipav', cumulEmploiRetraite: null }))
    expect(cipav.total).toBeGreaterThan(0)
    expect(cipav.hypotheses.some((h) => h.endsWith('-annee-avant-l-affiliation'))).toBe(false)
    expect(HYPOTHESE_AVANT_L_AFFILIATION.cipav).toBeUndefined()
    const sansParametres = estimee(medecin('2026-11-15', 2026, { parametres: { tenus: false }, dispenseDesDebuts: { tenue: false } }))
    expect(sansParametres.total).toBeGreaterThan(0)
  })
})

// LA MÊME RÈGLE POUR LA CARPIMKO ET LA CARCDSF (RET2Q3-Q1, tranchée le 16/11/2026) : « L'affiliation prend effet le 1er jour
// du trimestre civil suivant le début d'activité libérale » (CARPIMKO, « Mon affiliation » ; « octobre, novembre, décembre :
// date 1er janvier ») ; « L'affiliation prend effet au premier jour du trimestre civil suivant le début d'activité », « les
// cotisations sont dues au prorata des trimestres d'affiliation » (CARCDSF, « Montant des cotisations en début d'activité »,
// 2026). Relues le 16/11/2026.
describe('l’année du début qui précède l’affiliation à la CARPIMKO et à la CARCDSF (RET2Q3-Q1)', () => {
  const praticien = (profession: 'auxiliaire_medical' | 'sage_femme' | 'chirurgien_dentiste', debutActivite: string, annee = 2026): EntreeRetraite => ({
    annee, profession, remplacant: false, revenuBrutSocial: 6_000, revenuProfessionnelPositif: true,
    recettesBrutes: 8_000, honorairesConventionnes: 8_000, depassements: null,
    parametres: { tenus: true, debutActivite, acre: false, tauxDentiste: profession === 'chirurgien_dentiste' ? 0.35 : null },
    cumulEmploiRetraite: null, dispenseDesDebuts: { tenue: false }, exonerationEnZonePrioritaire: { tenue: false },
  })
  const estimee = (e: EntreeRetraite) => {
    const r = estimerRetraite(e)
    if (!r.disponible) throw new Error(r.motif)
    return r.estimation
  }
  const rien = (caisse: 'carpimko' | 'carcdsf') => ({
    caisse, retraiteDeBase: 0, priseEnChargeRetraiteDeBase: 0, retraiteComplementaire: 0, invaliditeDeces: 0, pcv: 0,
    priseEnChargePcv: 0, total: 0, hypotheses: [`${caisse}-annee-avant-l-affiliation`],
  })
  const PROFESSIONS = [
    ['auxiliaire_medical', 'carpimko'], ['sage_femme', 'carcdsf'], ['chirurgien_dentiste', 'carcdsf'],
  ] as const

  it('un début du 1er octobre au 31 décembre ne doit rien à la caisse sur l’année du début, et l’estimation le dit', () => {
    for (const [profession, caisse] of PROFESSIONS) {
      for (const d of ['2026-10-01', '2026-11-15', '2026-12-31']) {
        const e = estimee(praticien(profession, d))
        expect(e, `${profession} ${d}`).toMatchObject(rien(caisse))
        // L'assiette reste dite : celle de l'Urssaf, dont les cotisations sont dues dès le début.
        const urssaf = estimerCotisationsUrssaf(praticien(profession, d))
        if (!urssaf.disponible) throw new Error(urssaf.motif)
        expect(e.assiette, `${profession} ${d}`).toBe(Math.round(urssaf.estimation.assiette * 100))
      }
    }
    // En 2025 aussi : la règle tient à la date, pas au barème.
    for (const [profession, caisse] of PROFESSIONS) expect(estimee(praticien(profession, '2025-11-15', 2025))).toMatchObject(rien(caisse))
  })

  it('un début au 30 septembre s’affilie le 1er octobre et cotise : l’estimation d’hier, prorata de la CARCDSF compris', () => {
    for (const [profession] of PROFESSIONS) {
      const e = estimee(praticien(profession, '2026-09-30'))
      expect(e.total, profession).toBeGreaterThan(0)
      expect(e.invaliditeDeces, profession).toBeGreaterThan(0)
      expect(e.hypotheses.some((h) => h.endsWith('-annee-avant-l-affiliation')), profession).toBe(false)
    }
    // La CARCDSF proratise toujours l'année d'installation (le moteur, aux jours d'activité) : un complémentaire réduit.
    const pleine = estimee(praticien('chirurgien_dentiste', '2015-01-01'))
    const installation = estimee(praticien('chirurgien_dentiste', '2026-09-30'))
    expect(installation.retraiteComplementaire).toBeGreaterThan(0)
    expect(installation.retraiteComplementaire).toBeLessThan(pleine.retraiteComplementaire)
  })

  it('l’année qui suit, la première d’affiliation, se compte en entier : l’estimation d’un praticien installé avant', () => {
    for (const [profession] of PROFESSIONS) {
      const suivante = estimee(praticien(profession, '2025-11-15', 2026))
      const ancienne = estimee(praticien(profession, '2015-01-01', 2026))
      expect(suivante, profession).toEqual(ancienne)
      expect(suivante.total, profession).toBeGreaterThan(0)
    }
  })

  it('la table des hypothèses : les trois caisses des praticiens, chacune la sienne', () => {
    expect(HYPOTHESE_AVANT_L_AFFILIATION).toEqual({
      carmf: 'carmf-annee-avant-l-affiliation',
      carpimko: 'carpimko-annee-avant-l-affiliation',
      carcdsf: 'carcdsf-annee-avant-l-affiliation',
    })
  })
})

// Filet du 01/01/2027 (relevé adverse des mutations survivantes, lot F09) : ce que les tests d'avant ne voyaient pas.
describe('Filet du 01/01/2027 — les seuils des PCV de la CARCDSF et la fenêtre de la dispense de la CARMF', () => {
  const estimee = (e: EntreeRetraite) => {
    const r = estimerRetraite(e)
    if (!r.disponible) throw new Error(r.motif)
    return r.estimation
  }
  const praticien = (profession: 'chirurgien_dentiste' | 'sage_femme', revenuBrutSocial: number): EntreeRetraite => ({
    annee: 2026, profession, remplacant: false, revenuBrutSocial, revenuProfessionnelPositif: true,
    recettesBrutes: 80_000, honorairesConventionnes: 80_000, depassements: 0,
    parametres: { tenus: true, debutActivite: '2015-01-01', acre: null, tauxDentiste: profession === 'chirurgien_dentiste' ? 0.35 : null },
    cumulEmploiRetraite: null, dispenseDesDebuts: { tenue: false }, exonerationEnZonePrioritaire: { tenue: false },
  })

  // filet-retraite#1 : l'exonération des PCV se suppose demandée jusqu'au seuil COMPRIS (500 actes à 23 € pour le dentiste,
  // 3 120 € pour la sage-femme), et plus au-delà.
  it('le dentiste pile au seuil de 11 500 € : PCV exonérées ; un euro au-dessus, dues', () => {
    // 15 541 € − round(26 % × 15 541 = 4 040,66) = 15 541 − 4 041 = 11 500 €.
    const auSeuil = estimee(praticien('chirurgien_dentiste', 15_541))
    expect(auSeuil.assiette).toBe(1_150_000)
    expect(auSeuil.pcv).toBe(0)
    expect(auSeuil.priseEnChargePcv).toBe(0)
    expect(auSeuil.hypotheses).toContain('carcdsf-exoneration-des-pcv-supposee-demandee')
    // 15 542 € − round(4 040,92) = 11 501 € : le forfait et 1,45 % de l'assiette, moins la prise en charge (2/3 du forfait et
    // la moitié de la part proportionnelle).
    const auDela = estimee(praticien('chirurgien_dentiste', 15_542))
    expect(auDela.assiette).toBe(1_150_100)
    // 2026 : forfait 4 990,80 € ; 1,45 % × 11 501 = 166,7645, au centime 166,76 ; prise en charge 3 327,20 + 83,38 = 3 410,58 ;
    // PCV 4 990,80 + 166,76 − 3 410,58 = 1 746,98 €.
    expect(auDela.priseEnChargePcv).toBe(341_058)
    expect(auDela.pcv).toBe(174_698)
    expect(auDela.hypotheses).not.toContain('carcdsf-exoneration-des-pcv-supposee-demandee')
  })

  it('la sage-femme pile au seuil de 3 120 € : PCV exonérées ; au-delà, 780 € moins 520 € pris en charge', () => {
    // 4 216 € − round(26 % × 4 216 = 1 096,16) = 3 120 € ; 4 218 € − round(1 096,68) = 3 121 €.
    const auSeuil = estimee(praticien('sage_femme', 4_216))
    expect(auSeuil.assiette).toBe(312_000)
    expect(auSeuil.pcv).toBe(0)
    expect(auSeuil.priseEnChargePcv).toBe(0)
    expect(auSeuil.hypotheses).toContain('carcdsf-exoneration-des-pcv-supposee-demandee')
    const auDela = estimee(praticien('sage_femme', 4_218))
    expect(auDela.assiette).toBe(312_100)
    expect(auDela.pcv).toBe(26_000)
    expect(auDela.priseEnChargePcv).toBe(52_000)
    expect(auDela.hypotheses).not.toContain('carcdsf-exoneration-des-pcv-supposee-demandee')
  })

  // filet-retraite#2 : la case de la dispense ne se dit que dans la fenêtre, sa dernière année comprise, jamais au-delà.
  it('la case de la dispense : muette hors de la fenêtre, dite jusqu’à sa dernière année comprise', () => {
    const medecin = (debutActivite: string, annee: number, dispense: boolean | null): EntreeRetraite => ({
      annee, profession: 'medecin_secteur_1', remplacant: false, revenuBrutSocial: 60_000, revenuProfessionnelPositif: true,
      recettesBrutes: 80_000, honorairesConventionnes: 80_000, depassements: null,
      parametres: { tenus: true, debutActivite, acre: false, tauxDentiste: null }, cumulEmploiRetraite: false,
      dispenseDesDebuts: { tenue: true, dispense }, exonerationEnZonePrioritaire: { tenue: false },
    })
    // Installé depuis 2010 : hors de la fenêtre, rien ne se dit, la case nulle ou dite « oui ».
    expect(estimee(medecin('2010-01-01', 2026, null)).hypotheses).toEqual([])
    expect(estimee(medecin('2010-01-01', 2026, true)).hypotheses).toEqual([])
    // Début au 15/11/2024 : affilié au 1er janvier 2025, la dernière année de la fenêtre est 2026.
    expect(derniereAnneeDeLaDispense('2024-11-15')).toBe(2026)
    expect(estimee(medecin('2024-11-15', 2026, null)).hypotheses).toEqual(['carmf-dispense-non-renseignee'])
    // Début au 15/11/2023 : affilié en 2024, la dernière année est 2025.
    expect(estimee(medecin('2023-11-15', 2025, true)).hypotheses).toEqual(['carmf-complementaire-dispense'])
  })
})
