import { describe, expect, it } from 'vitest'
import { cumulDesCases,
  CE_QUE_L_ESTIMATION_NE_FAIT_PAS, PHRASE_DE_LA_CAISSE, PHRASE_DE_LA_CARMF, PHRASE_DE_L_URSSAF_POUR_LA_CIPAV, caisseDe, ceQueLEstimationNeFaitPas,
  definitivesDeLUrssaf, phraseDeLaCaisse, cumulDeLEntree, demandeLeCumul, estimerLaRetraiteAffichee,
  hypothesesDeLaRetraite, lignesDeLaRetraite, titreDeLaRetraite,
} from './retraiteAffichee'
import type { EstimationRetraite } from './retraiteDesLiberaux'
import { estimerCotisationsUrssaf, type EntreeEstimation } from './voletSocialPamc'
import type { ProfessionLiberale } from './types'

const entree = (profession: ProfessionLiberale | null, o: Partial<EntreeEstimation> = {}): EntreeEstimation => ({
  annee: 2026, profession, remplacant: false, revenuBrutSocial: 60_000, revenuProfessionnelPositif: true, recettesBrutes: 80_000,
  honorairesConventionnes: 80_000, depassements: 0, parametres: { tenus: true, debutActivite: '2010-01-01', acre: false, tauxDentiste: 0.5 },
  ...o,
})
const formater = (c: number) => `${(c / 100).toFixed(2)} €`
const estimation = (o: Partial<EstimationRetraite> = {}): EstimationRetraite => ({
  caisse: 'carpimko', assiette: 5_000_000, assietteMinimale: 0, retraiteDeBase: 500_000, priseEnChargeRetraiteDeBase: 0,
  retraiteComplementaire: 400_000, invaliditeDeces: 102_200, pcv: 40_000, priseEnChargePcv: 30_000, total: 1_042_200, hypotheses: [], ...o,
})

describe('la retraite affichée', () => {
  it('désigne la caisse par la profession, et les trois sans profession', () => {
    expect(caisseDe(null)).toBeNull()
    expect(caisseDe('auxiliaire_medical')).toBe('carpimko')
    expect(caisseDe('medecin_secteur_2')).toBe('carmf')
    expect(caisseDe('sage_femme')).toBe('carcdsf')
    expect(titreDeLaRetraite(null, false)).toBe('Retraite (caisse : CARPIMKO, CARMF ou CARCDSF selon la profession)')
    expect(titreDeLaRetraite(null, true)).toBe('Retraite (caisse : CARPIMKO, CARMF, CARCDSF ou CIPAV selon la profession)')
    expect(titreDeLaRetraite('chirurgien_dentiste', true)).toBe('Retraite (caisse : CARCDSF)')
    expect(caisseDe('liberal_cipav')).toBe('cipav')
    expect(titreDeLaRetraite('liberal_cipav', false)).toBe('Retraite (CIPAV, recouvrée par l’Urssaf)')
  })

  it('ne demande le cumul qu’à un médecin, et ne le devine jamais', () => {
    expect(demandeLeCumul('medecin_secteur_1')).toBe(true)
    expect(demandeLeCumul('auxiliaire_medical')).toBe(false)
    expect(demandeLeCumul(null)).toBe(false)
    expect(cumulDeLEntree('medecin_secteur_1', 'non_renseigne')).toBeNull()
    expect(cumulDeLEntree('medecin_secteur_1', 'oui')).toBe(true)
    expect(cumulDeLEntree('medecin_secteur_1', 'non')).toBe(false)
    // Un choix resté d'un médecin ne passe pas à une infirmière.
    expect(cumulDeLEntree('auxiliaire_medical', 'oui')).toBeNull()
  })

  it('un médecin qui n’a pas dit son cumul n’a aucune estimation, et le motif le dit', () => {
    const r = estimerLaRetraiteAffichee(entree('medecin_secteur_1'), { tenues: false, cumulChoisi: 'non_renseigne' })
    expect(r.disponible).toBe(false)
    if (!r.disponible) expect(r.motif).toMatch(/cumule sa retraite et son activité/)
    expect(estimerLaRetraiteAffichee(entree('medecin_secteur_1'), { tenues: false, cumulChoisi: 'non' }).disponible).toBe(true)
  })

  it('le cumul retire l’invalidité-décès du médecin, et seulement lui', () => {
    const invalidite = (choix: 'oui' | 'non') => {
      const r = estimerLaRetraiteAffichee(entree('medecin_secteur_2'), { tenues: false, cumulChoisi: choix })
      if (!r.disponible) throw new Error(r.motif)
      return r.estimation.invaliditeDeces
    }
    expect(invalidite('oui')).toBe(0)
    expect(invalidite('non')).toBeGreaterThan(0)
    const infirmiere = estimerLaRetraiteAffichee(entree('auxiliaire_medical'), { tenues: false, cumulChoisi: 'oui' })
    expect(infirmiere.disponible && infirmiere.estimation.invaliditeDeces).toBe(102_200)
  })

  it('refuse sans barème, par le motif du volet de l’Urssaf, jamais un zéro', () => {
    const r = estimerLaRetraiteAffichee(entree('auxiliaire_medical', { annee: 2027 }), { tenues: false, cumulChoisi: 'non_renseigne' })
    expect(r.disponible).toBe(false)
    if (!r.disponible) expect(r.motif).toMatch(/2027/)
  })

  it('range les lignes : quatre cotisations, la prise en charge, le total', () => {
    const lignes = lignesDeLaRetraite(estimation(), formater)
    expect(lignes.map((l) => l.cle)).toEqual(['base', 'complementaire', 'invalidite-deces', 'pcv', 'prise-en-charge', 'total'])
    expect(lignes[3].libelle).toBe('Régime des praticiens conventionnés (PCV), moins la prise en charge par l’Assurance maladie (300.00 €)')
    expect(lignes[4].centimes).toBe(30_000)
    expect(lignes[5]).toMatchObject({ libelle: 'Total de la retraite à la charge du praticien', centimes: 1_042_200 })
  })

  it('additionne les deux prises en charge, et n’en nomme aucune à zéro', () => {
    const deux = lignesDeLaRetraite(estimation({ priseEnChargeRetraiteDeBase: 100_000 }), formater)
    expect(deux[0].libelle).toContain('moins la prise en charge par l’Assurance maladie (1000.00 €)')
    expect(deux.find((l) => l.cle === 'prise-en-charge')?.centimes).toBe(130_000)
    const aucune = lignesDeLaRetraite(estimation({ priseEnChargePcv: 0 }), formater)
    expect(aucune.map((l) => l.cle)).not.toContain('prise-en-charge')
    expect(aucune[0].libelle).toBe('Régime de base (CNAVPL)')
    expect(aucune[3].libelle).toBe('Régime des praticiens conventionnés (PCV)')
  })

  it('dit chaque hypothèse du module, puis le cumul', () => {
    expect(hypothesesDeLaRetraite(estimation(), null)).toEqual([])
    const tout = hypothesesDeLaRetraite(estimation({
      hypotheses: ['carcdsf-reduction-du-forfait-supposee-demandee', 'carcdsf-exoneration-des-pcv-supposee-demandee', 'carmf-debut-d-activite-complementaire-suppose-du'],
    }), true)
    expect(tout).toHaveLength(4)
    expect(tout[0]).toMatch(/85 %.*sur demande/)
    expect(tout[1]).toMatch(/exonérés des PCV.*sur demande/)
    expect(tout[2]).toMatch(/quarante ans.*appels du complémentaire.*le feront appeler dans deux ans/)
    expect(tout[3]).toMatch(/Cumul emploi-retraite/)
    expect(hypothesesDeLaRetraite(estimation(), false)).toEqual([])
  })

  it('dit la dispense des débuts de la CARMF sans la retrancher (CARMF-DISPENSE-Q1) : elle porte sur les appels des deux premières années', () => {
    const [texte] = hypothesesDeLaRetraite(estimation({ hypotheses: ['carmf-complementaire-dispense'] }), null)
    expect(texte).toMatch(/^CARMF : le cabinet a dit le médecin dispensé du complémentaire cet exercice/)
    expect(texte).toMatch(/La dispense porte sur les appels des deux premières années, pas sur ces revenus/)
    expect(texte).toMatch(/le feront appeler en entier dans deux ans\. L’estimation le compte\.$/)
    expect(texte).not.toMatch(/n’est pas compté/)
  })

  it('dit la dispense non renseignée comme une hypothèse (CARMF-DISPENSE-Q2) : le complémentaire compté, la case sans effet sur les montants', () => {
    const [texte] = hypothesesDeLaRetraite(estimation({ hypotheses: ['carmf-dispense-non-renseignee'] }), null)
    expect(texte).toMatch(/^CARMF : la dispense du complémentaire n’est pas renseignée pour cet exercice/)
    expect(texte).toMatch(/Dispensé ou non, l’estimation compte le complémentaire/)
    expect(texte).toMatch(/La renseigner ne change aucun montant\.$/)
  })

  it('dit l’année du début qui précède l’affiliation à la CARMF (RET2-Q3) : rien d’appelé, et pourquoi', () => {
    const [texte] = hypothesesDeLaRetraite(estimation({ hypotheses: ['carmf-annee-avant-l-affiliation'] }), null)
    expect(texte).toMatch(/^CARMF : rien n’est compté sur cet exercice/)
    expect(texte).toMatch(/premier jour du trimestre civil qui suit, le 1er janvier suivant/)
    expect(texte).toMatch(/Les cotisations de l’Urssaf, elles, sont dues dès le début\.$/)
  })

  it('dit l’année du début qui précède l’affiliation à la CARPIMKO et à la CARCDSF (RET2Q3-Q1)', () => {
    const [carpimko] = hypothesesDeLaRetraite(estimation({ caisse: 'carpimko', hypotheses: ['carpimko-annee-avant-l-affiliation'] }), null)
    expect(carpimko).toMatch(/^CARPIMKO : rien n’est compté sur cet exercice/)
    expect(carpimko).toMatch(/premier jour du trimestre civil qui suit le début d’activité libérale, le 1er janvier suivant/)
    expect(carpimko).toMatch(/Les cotisations de l’Urssaf, elles, sont dues dès le début\.$/)
    const [carcdsf] = hypothesesDeLaRetraite(estimation({ caisse: 'carcdsf', hypotheses: ['carcdsf-annee-avant-l-affiliation'] }), null)
    expect(carcdsf).toMatch(/^CARCDSF : rien n’est compté sur cet exercice/)
    expect(carcdsf).toMatch(/au prorata des trimestres d’affiliation, aucun sur l’année du début/)
    expect(carcdsf).toMatch(/Les cotisations de l’Urssaf, elles, sont dues dès le début\.$/)
  })

  it('garde ses deux phrases fixes', () => {
    expect(PHRASE_DE_LA_CAISSE).toBe('La caisse appelle ces cotisations sur un revenu antérieur, puis régularise : ce n’est pas l’échéancier de l’année.')
    expect(CE_QUE_L_ESTIMATION_NE_FAIT_PAS).toMatch(/CIPAV/)
  })

  // CAIS-011 (04/12/2026) : la CARMF ne régularise ni le complémentaire ni l'ASV, appelés sur l'avant-dernière année (« Guide
  // du médecin cotisant », édition 2026, p. 19) ; la phrase commune (« puis régularise ») ne vaut pas pour elle.
  it('dit d’un médecin, secteur 1 ou 2, que la CARMF ne régularise ni le complémentaire ni l’ASV', () => {
    expect(phraseDeLaCaisse('medecin_secteur_1')).toBe(PHRASE_DE_LA_CARMF)
    expect(phraseDeLaCaisse('medecin_secteur_2')).toBe(PHRASE_DE_LA_CARMF)
    expect(PHRASE_DE_LA_CARMF).toMatch(/sur les revenus de l’avant-dernière année, sans régulariser le complémentaire ni l’ASV/)
    expect(PHRASE_DE_LA_CARMF).toMatch(/régime de base à titre provisionnel, puis le régularise/)
    expect(PHRASE_DE_LA_CARMF).toMatch(/pas l’échéancier de l’année\.$/)
    // Les autres caisses gardent la phrase commune ; aucune autre ne reçoit celle de la CARMF.
    expect(phraseDeLaCaisse('chirurgien_dentiste')).toBe(PHRASE_DE_LA_CAISSE)
    expect(phraseDeLaCaisse('sage_femme')).toBe(PHRASE_DE_LA_CAISSE)
    expect(phraseDeLaCaisse('auxiliaire_medical')).toBe(PHRASE_DE_LA_CAISSE)
  })
})

describe('la retraite de la CIPAV affichée (RET-Q1)', () => {
  it('dit que l’Urssaf l’appelle, sans ligne de PCV, son total nommé ainsi', () => {
    const e = estimation({ caisse: 'cipav', pcv: 0, priseEnChargePcv: 0, total: 1_002_200, hypotheses: ['cipav-invalidite-deces-avant-68-ans-supposee'] })
    const lignes = lignesDeLaRetraite(e, formater)
    expect(lignes.map((l) => l.cle)).toEqual(['base', 'complementaire', 'invalidite-deces', 'total'])
    expect(lignes.at(-1)?.libelle).toBe('Total de la retraite, appelé par l’Urssaf')
    expect(hypothesesDeLaRetraite(e, null)).toEqual([expect.stringMatching(/^CIPAV : à partir de l’année de ses 68 ans/)])
    expect(phraseDeLaCaisse('liberal_cipav')).toBe(PHRASE_DE_L_URSSAF_POUR_LA_CIPAV)
    expect(phraseDeLaCaisse('auxiliaire_medical')).toBe(PHRASE_DE_LA_CAISSE)
    expect(phraseDeLaCaisse(null)).toBe(PHRASE_DE_LA_CAISSE)
  })

  it('ne se dit hors du champ de l’estimation que tant que l’écran ne l’offre pas', () => {
    expect(ceQueLEstimationNeFaitPas(false)).toBe(CE_QUE_L_ESTIMATION_NE_FAIT_PAS)
    expect(ceQueLEstimationNeFaitPas(true)).not.toMatch(/Hors CIPAV/)
    expect(ceQueLEstimationNeFaitPas(true)).toMatch(/non réglementées encore affiliées à la CIPAV/)
  })

  it('ajoute la retraite aux cotisations que l’Urssaf appelle, et se tait plutôt que de rendre le volet seul', () => {
    const urssaf = estimerCotisationsUrssaf(entree('liberal_cipav'))
    const retraite = estimerLaRetraiteAffichee(entree('liberal_cipav'), { tenues: false, cumulChoisi: 'non_renseigne' })
    if (!urssaf.disponible || !retraite.disponible) throw new Error('estimation attendue')
    const d = definitivesDeLUrssaf(urssaf, retraite, 'liberal_cipav')
    expect(d.disponible && d.estimation.total).toBe(urssaf.estimation.total + retraite.estimation.total / 100)
    expect(definitivesDeLUrssaf(urssaf, null, 'liberal_cipav').disponible).toBe(false)
    expect(definitivesDeLUrssaf(urssaf, { disponible: false, motif: 'm' }, 'liberal_cipav')).toEqual({
      disponible: false, motif: 'la retraite de la CIPAV, que l’Urssaf appelle aussi, ne s’estime pas (m).',
    })
    // Un praticien conventionné : sa caisse appelle sa retraite, le volet de l'Urssaf reste tel quel.
    const infirmiere = estimerCotisationsUrssaf(entree('auxiliaire_medical'))
    expect(definitivesDeLUrssaf(infirmiere, null, 'auxiliaire_medical')).toBe(infirmiere)
  })
})

// LES DEUX CASES D'UN MÉDECIN EN BASE (RET-Q2) : l'estimation affichée les reçoit telles que lues ; le cumul d'un médecin
// seulement, jamais passé à une autre profession.
describe('les cases d’un médecin, tenues (RET-Q2)', () => {
  it('le cumul et la dispense de l’exercice : un médecin ; ignorés ailleurs', () => {
    expect(cumulDesCases('medecin_secteur_1', { tenues: true, cumul: true, dispense: null, exoneration: { tenue: false } })).toBe(true)
    expect(cumulDesCases('auxiliaire_medical', { tenues: true, cumul: true, dispense: null, exoneration: { tenue: false } })).toBeNull()
    expect(cumulDesCases('medecin_secteur_2', { tenues: false, cumulChoisi: 'non' })).toBe(false)
    const r = estimerLaRetraiteAffichee(entree('medecin_secteur_1'), { tenues: true, cumul: null, dispense: null, exoneration: { tenue: false } })
    expect(r.disponible).toBe(false)
    expect(estimerLaRetraiteAffichee(entree('medecin_secteur_1'), { tenues: true, cumul: false, dispense: null, exoneration: { tenue: false } }).disponible).toBe(true)
    expect(estimerLaRetraiteAffichee(entree('auxiliaire_medical'), { tenues: true, cumul: null, dispense: null, exoneration: { tenue: false } }).disponible).toBe(true)
  })
})

// L'EXONÉRATION DE 2025 EN ZONE D'INTERVENTION PRIORITAIRE (RET2-Q2) : passée au module pour un médecin seulement, et dite
// dans les hypothèses quand elle retire les cotisations.
describe('l’exonération de 2025 en zone d’intervention prioritaire, tenue (RET2-Q2)', () => {
  const en2025 = (profession: ProfessionLiberale) => entree(profession, { annee: 2025 })
  it('un médecin en cumul, en 2025 : non dite, l’estimation se tait ; dite, rien n’est dû, et l’hypothèse le dit', () => {
    const tait = estimerLaRetraiteAffichee(en2025('medecin_secteur_1'), { tenues: true, cumul: true, dispense: null, exoneration: { tenue: true, exoneration: null } })
    expect(tait.disponible).toBe(false)
    const oui = estimerLaRetraiteAffichee(en2025('medecin_secteur_1'), { tenues: true, cumul: true, dispense: null, exoneration: { tenue: true, exoneration: true } })
    if (!oui.disponible) throw new Error(oui.motif)
    expect(oui.estimation.total).toBe(0)
    const textes = hypothesesDeLaRetraite(oui.estimation, true)
    expect(textes[0]).toMatch(/^CARMF : ni le régime de base, ni le complémentaire, ni les PCV ne sont comptés/)
    expect(textes[0]).toContain('70 000 €')
    expect(textes).toContain('Cumul emploi-retraite : la CARMF n’appelle plus d’invalidité-décès.')
  })
  it('une autre profession ne reçoit jamais l’exonération d’un médecin', () => {
    const r = estimerLaRetraiteAffichee(en2025('auxiliaire_medical'), { tenues: true, cumul: null, dispense: null, exoneration: { tenue: true, exoneration: true } })
    if (!r.disponible) throw new Error(r.motif)
    expect(r.estimation.total).toBeGreaterThan(0)
  })
})


// ── Filet du 01/01/2027 — les cotisations définitives de la CIPAV quand le volet de l'Urssaf ne s'estime pas ─────────────
describe('Filet du 01/01/2027 — definitivesDeLUrssaf', () => {
  // filet-cotisations-parametres#1 : un volet de l'Urssaf qui ne s'estime pas se rend tel quel, avec SON motif — jamais celui
  // de la retraite, et jamais une lecture d'un total qui n'existe pas.
  it('pour la CIPAV, un volet de l’Urssaf indisponible se rend tel quel, quelle que soit la retraite', () => {
    const u = { disponible: false as const, motif: 'm' }
    expect(definitivesDeLUrssaf(u, { disponible: false, motif: 'm' }, 'liberal_cipav')).toBe(u)
    expect(definitivesDeLUrssaf(u, null, 'liberal_cipav')).toBe(u)
    const retraite = estimerLaRetraiteAffichee(entree('liberal_cipav'), { tenues: false, cumulChoisi: 'non_renseigne' })
    if (!retraite.disponible) throw new Error(retraite.motif)
    expect(definitivesDeLUrssaf(u, retraite, 'liberal_cipav')).toBe(u)
  })
})
