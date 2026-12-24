// VALID-RELEVE-Q1 (décision du cabinet du 19/12/2026, « Bloquer la validation, comme un relevé qui ne boucle pas à l'import », qui
// renverse REL-BQ1-Q4 (A) pour la validation) : un relevé contrôlé de l'exercice qui ne tient plus depuis son import en retient la
// validation (`releves-qui-ne-tiennent-plus-retenus`), derrière `RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU`, BAISSÉ tant que
// VALID-RELEVE-Q2 n'est pas tranchée : le remède de REL-BQ1-Q10, levé, laisse des impasses (le dernier bloc les garde). La réponse (A),
// recommandée, est préparée sous le même drapeau (lib/relevesRetenusParLeRemede.ts) : levé, ne retient qu'un relevé dont la carte
// offre un retrait ; les impasses se disent en avertissement. Les deux états se jouent par l'accesseur, sur l'année tirée de la troisième passe
// (src/test/repetitionTiree.ts) — la variante a2, avril réimporté en OFX — et sur des relevés écrits à la main. Données FICTIVES.

import { readFileSync } from 'node:fs'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { composer, tirerLAnnee, type Composition } from '../test/repetitionTiree'
import type { ControleARelire, MouvementARelire } from './couvertureRelue'
import { formatMoney } from './format'
import {
  mouvementsEnTrop, type CitationsDesMouvements, type MouvementDuRemede,
} from './remedeDuReleve'
import {
  ceQueRetientCeReleve, detailDesRelevesSansGeste, identifiantsACiterDuDossier, identifiantsACiterPourLaValidation, jugerParLeRemede, offreUnRetrait,
} from './relevesRetenusParLeRemede'
import {
  ceQueRetientLeReleve, detailDuPrealable, joursQuIlCouvrirait, RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU, relevesQuiNeTiennentPlus,
  relevesQuiRetiennentLaValidation,
} from './relevesQuiNeTiennentPlus'

const drapeau = vi.hoisted(() => ({ bloquant: null as boolean | null, remede: null as boolean | null }))
vi.mock('./relevesQuiNeTiennentPlus', async (original) => {
  const vrai = await original<typeof import('./relevesQuiNeTiennentPlus')>()
  return { ...vrai, get RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU() { return drapeau.bloquant ?? vrai.RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU } }
})
vi.mock('./remedeDuReleve', async (original) => {
  const vrai = await original<typeof import('./remedeDuReleve')>()
  return { ...vrai, get REMEDE_DU_RELEVE_PREVU() { return drapeau.remede ?? vrai.REMEDE_DU_RELEVE_PREVU } }
})
afterEach(() => { drapeau.bloquant = null; drapeau.remede = null })

const sous = <R,>(bloquant: boolean, f: () => R): R => {
  drapeau.bloquant = bloquant
  try { return f() } finally { drapeau.bloquant = null }
}

const ID = 'releves-qui-ne-tiennent-plus-retenus'
const compositions = new Map<string, Composition>()
beforeAll(() => {
  const annee = tirerLAnnee(20251231)
  for (const bloquant of [false, true]) {
    compositions.set(`faite-${bloquant}`, sous(bloquant, () => composer(annee)))
    compositions.set(`a2-${bloquant}`, sous(bloquant, () => composer(annee, { avrilReimporte: true })))
  }
}, 120_000)
const prealable = (cle: string, id: string) => compositions.get(cle)!.validation.prealables.find((p) => p.id === id)

describe('VALID-RELEVE-Q1 : la répétition a2 (avril réimporté en OFX) sans base', () => {
  it('le drapeau est baissé : le remède de REL-BQ1-Q10 laisse des impasses (VALID-RELEVE-Q2, plus bas)', () => {
    expect(RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU).toBe(false)
  })

  it('baissé : rien ne change — le préalable n’existe pas, l’attention de la Vue d’ensemble reste une attention', () => {
    expect(prealable('a2-false', ID)).toBeUndefined()
    expect(compositions.get('a2-false')!.checklist.find((p) => p.id === 'releves-qui-ne-tiennent-plus')).toMatchObject({ severite: 'attention' })
    expect(ceQueRetientLeReleve(RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU)).toBe('Rien n’est bloqué.')
  })

  it('levé : avril retient, nommé comme la carte de Banque le nomme, à côté du 512 retenu, sans le contredire', () => {
    const p = prealable('a2-true', ID)
    expect(p).toMatchObject({ bloquant: true, cible: 'banque' })
    expect(p!.nb).toBeGreaterThanOrEqual(1)
    expect(p!.detail).toMatch(/Le relevé du 01\/04\/2025 au 30\/04\/2025 \(« [^»]+ »\) ne tient plus depuis son import : les mouvements de sa période font /)
    // Le remède de REL-BQ1-Q10 (A), levé le 20/12/2026 : le geste de la carte, et l'ignorer ne fait pas tenir le relevé (l'état
    // d'avant, aucun écran qui retire, se joue plus bas par l'accesseur).
    expect(p!.detail).toContain('« Retirer ce mouvement » retire celui qu’une preuve désigne et dont le retrait rapproche l’écart de zéro.')
    expect(p!.detail).toContain('Ignorer un doublon le sort du compte de banque, pas du relevé')
    expect(p!.detail).not.toContain('ne se retire aujourd’hui d’aucun écran.')
    // Le 512 retenu aussi (VALID-BANQUE-Q1) : les deux préalables coexistent, chacun sa cause.
    expect(prealable('a2-true', 'banque-au-releve-retenue')).toMatchObject({ bloquant: true })
    expect(compositions.get('a2-true')!.validation.validable).toBe(false)
    // Rien d'autre ne change.
    const avant = compositions.get('a2-false')!.validation.prealables.map((x) => x.id)
    expect(compositions.get('a2-true')!.validation.prealables.map((x) => x.id).sort()).toEqual([...avant, ID].sort())
    // VALID-RELEVE-Q2 (A) : avril retient parce que sa carte offre un retrait — le détail nomme, aux mots de la carte, ce qui s'en retire.
    expect(p!.detail).toContain('Dans Banque, « Retirer ce mouvement » s’offre sur ')
    expect(p!.detail).toMatch(/importé par « releve-2025-04\.ofx »/)
    // La Vue d'ensemble ne lit pas ce qui cite les mouvements : son point reste une attention, le préalable dit ce qui bloque.
    expect(compositions.get('a2-true')!.checklist.find((x) => x.id === 'releves-qui-ne-tiennent-plus')).toMatchObject({ severite: 'attention' })
  })

  it('l’année faite ne retient rien, sous les deux états', () => {
    for (const bloquant of [false, true]) {
      expect(prealable(`faite-${bloquant}`, ID)).toBeUndefined()
      expect(compositions.get(`faite-${bloquant}`)!.validation.validable).toBe(true)
    }
  })

  it('levé, le remède de REL-BQ1-Q10 levé aussi : la phrase renvoie au geste de la carte', () => {
    const releves = relevesQuiNeTiennentPlus([{ nom: null, controles: [k('avril', '2025-04-01', '2025-04-30', 0, 10)], lignes: [m('2025-04-02', 10), m('2025-04-02', 10)] }])!
    drapeau.remede = true
    expect(detailDuPrealable(releves)).toContain('« Retirer ce mouvement » retire celui qu’une preuve désigne et dont le retrait rapproche l’écart de zéro.')
    drapeau.remede = false
    expect(detailDuPrealable(releves)).not.toContain('Retirer ce mouvement')
    expect(ceQueRetientLeReleve(true)).toBe('Tant qu’il ne tient pas de nouveau, il retient la validation de l’exercice qu’il couvre si '
      + 'un mouvement en trop s’en retire d’ici ; sinon il reste une attention, et la ligne sous lui le dit.')
  })
})

type K = ControleARelire & { source_fichier: string | null }
const m = (date: string, montant: number): MouvementARelire => ({ date, montant })
const k = (id: string, debut: string, fin: string, si: number, somme: number, o: Partial<K> = {}): K => ({
  id, coherent: true, periode_debut: debut, periode_fin: fin, solde_initial: si, solde_final: si + somme, somme_mouvements: somme,
  source_fichier: `${id}.csv`, convention_du_solde: 'matin', ...o,
})

describe('`relevesQuiRetiennentLaValidation` : quel exercice un relevé retient', () => {
  it('un relevé à cheval retient les deux exercices qu’il couvrirait ; un autre exercice, rien', () => {
    const parts = [{ nom: null, controles: [k('cheval', '2025-12-15', '2026-01-15', 0, 10)], lignes: [m('2025-12-20', 10), m('2026-01-05', 5)] }]
    expect(relevesQuiRetiennentLaValidation(parts, 2025)?.map((r) => r.controle.id)).toEqual(['cheval'])
    expect(relevesQuiRetiennentLaValidation(parts, 2026)?.map((r) => r.controle.id)).toEqual(['cheval'])
    expect(relevesQuiRetiennentLaValidation(parts, 2024)).toEqual([])
  })

  it('ouvert « la veille au soir » du 31 décembre : il ne couvre que janvier, et ne retient pas l’exercice précédent', () => {
    const janvier = k('janvier', '2025-12-31', '2026-01-31', 0, 10, { convention_du_solde: 'veille_au_soir' })
    const parts = [{ nom: null, controles: [janvier], lignes: [m('2026-01-05', 10), m('2026-01-06', 1)] }]
    const dits = relevesQuiRetiennentLaValidation(parts, 2026)!
    expect(dits.map((r) => r.controle.id)).toEqual(['janvier'])
    expect(joursQuIlCouvrirait(dits[0])).toEqual({ debut: '2026-01-01', fin: '2026-01-31' })
    expect(relevesQuiRetiennentLaValidation(parts, 2025)).toEqual([])
  })

  it('plusieurs comptes : chaque relevé nommé avec son compte ; un relevé qui tient, rien', () => {
    const courant = { nom: 'Courant', controles: [k('courant', '2025-03-01', '2025-03-31', 0, 10)], lignes: [m('2025-03-02', 10)] }
    const livret = { nom: 'Livret', controles: [k('livret', '2025-03-01', '2025-03-31', 0, 10)], lignes: [] }
    const dits = relevesQuiRetiennentLaValidation([courant, livret], 2025)!
    expect(dits.map((r) => [r.controle.id, r.nomDuCompte])).toEqual([['livret', 'Livret']])
    const detail = detailDuPrealable(dits)
    expect(detail).toMatch(new RegExp('^Le relevé du 01/03/2025 au 31/03/2025 \\(« livret\\.csv »\\), compte « Livret » ne tient plus depuis '
      + `son import : les mouvements de sa période font ${formatMoney(10).replace(/\s/g, '\\s')} de moins qu’à l’import\\. Un mouvement en trop`))
    // Le signe de l'écart ne dit pas la cause (a2 : des doublons de débits font « de moins ») : les deux remèdes se disent toujours.
    expect(detail).toMatch(/ Un mouvement qui manque revient en réimportant le fichier du relevé sous le même nom : seul ce qui manque s’importe, et le contrôle refait remplace l’ancien\.$/)
  })

  it('muet quand une part ne se relit pas en entier, et pour un relevé incohérent ou sans contrôle', () => {
    expect(relevesQuiRetiennentLaValidation([{ nom: null, controles: [k('x', '2025-03-01', '2025-03-31', 0, 10)], lignes: [{ date: '2025-03-02', montant: null }] }], 2025)).toBeNull()
    expect(relevesQuiRetiennentLaValidation([{ nom: null, controles: [k('x', '2025-03-01', '2025-03-31', 0, 10, { coherent: false })], lignes: [] }], 2025)).toEqual([])
    expect(relevesQuiRetiennentLaValidation([{ nom: null, controles: [], lignes: [m('2025-03-02', 10)] }], 2025)).toEqual([])
  })
})

// LES IMPASSES (relecture adverse du 24/12/2026, avant la levée) : des relevés que le préalable d'hier aurait retenus, levé, et dont
// la carte « Un relevé ne tient plus depuis son import » n'offre AUCUN retrait (lib/remedeDuReleve.ts, `mouvementsEnTrop`).
// VALID-RELEVE-Q2 (A), préparée le 24/12/2026 (lib/relevesRetenusParLeRemede.ts) : levé, ces relevés ne retiennent PAS, ils se disent
// en avertissement avec la raison de la carte ; seul retient un relevé dont la carte offre un retrait, par le même calcul.
describe('VALID-RELEVE-Q2 (A) : seul retient le relevé que la carte répare', () => {
  const AUCUNE: CitationsDesMouvements = {
    encaissements: new Set(), ecritures: new Set(), precisions: new Set(), justificatifs: new Set(), assuranceMaladie: new Set(),
    ventilations: new Set(), reglementsGroupes: new Set(),
  }
  const ligne = (id: string, valeurs: Partial<MouvementDuRemede> = {}): MouvementDuRemede => ({
    id, compte_bancaire_id: 'cb-1', date: '2026-06-10', libelle: 'PRLV SEPA EDF', montant: -42.5, statut: 'non_rapprochee',
    source_fichier: 'juin.csv', created_at: '2026-07-02T10:00:00Z', id_externe: null, piece_id: null, cotisation_id: null,
    categorie_id: null, emprunt_id: null, compte_bilan: null, declaration_tva_id: null, ventilee: false, reglement_groupe: false,
    encaissements_de_factures: false, prelevement_personnel: false, ...valeurs,
  })
  const juin = { ...k('juin', '2026-06-01', '2026-06-30', 0, -42.5), periode_debut: '2026-06-01', compte_bancaire_id: 'cb-1',
    created_at: '2026-07-02T10:00:00Z' }
  // Le calcul du préalable (lib/prealablesValidation.ts) : les relevés de l'exercice, puis le remède de la carte sur chacun.
  const juger = (lignes: MouvementDuRemede[], citations: CitationsDesMouvements | null = AUCUNE, frontiere: string | null = null, annee = 2026) => {
    const retenus = relevesQuiRetiennentLaValidation([{ nom: null, controles: [juin], lignes }], annee)!
    return jugerParLeRemede(retenus, { lignes, controles: [juin], frontiere, citations })
  }
  const etats = (j: ReturnType<typeof juger>) => j.map((x) => x.etat)
  // Le remède de la carte, sur les mêmes entrées : ce que l'écran offre.
  const carte = (lignes: MouvementDuRemede[], frontiere: string | null = null) => {
    const r = relevesQuiNeTiennentPlus([{ nom: null, controles: [juin], lignes }])!
    return mouvementsEnTrop(r[0], lignes, AUCUNE, frontiere, [juin])
  }

  it('un mouvement entré deux fois par un fichier du même nom : levé, ne retient pas — dit en attention, « rien ne se retire d’ici »', () => {
    const lignes = [ligne('edf'), ligne('edf-bis', { libelle: 'EDF', created_at: '2026-07-05T09:00:00Z' })]
    const j = juger(lignes)
    expect(etats(j)).toEqual(['sans_geste'])
    expect(carte(lignes).mouvements).toEqual([])
    expect(detailDesRelevesSansGeste(j)).toContain('« juin.csv » : aucun mouvement de sa période ne vient d’un autre fichier. Un mouvement entré '
      + 'deux fois par un fichier du même nom ne se distingue pas de ceux du relevé : rien ne se retire d’ici.')
    expect(ceQueRetientCeReleve(j[0].remede)).toBe('Aucun mouvement ne s’en retire d’ici : ce relevé ne retient pas la validation, il reste une attention.')
  })

  it('un mouvement importé avant le relevé, sans jumeau au même jour : levé, ne retient pas — sa raison, celle de la carte', () => {
    const lignes = [ligne('edf'), ligne('parking', { date: '2026-06-12', libelle: 'CB PARKING', source_fichier: 'ancien.csv',
      created_at: '2026-06-15T09:00:00Z' })]
    const j = juger(lignes)
    expect(etats(j)).toEqual(['sans_geste'])
    const refus = carte(lignes).mouvements[0].refus!
    expect(refus).toMatch(/^Rien ne montre que ce mouvement soit en trop/)
    expect(detailDesRelevesSansGeste(j)).toContain(`Aucun mouvement de sa période ne se retire d’ici. 12/06/2026 — CB PARKING`)
    expect(detailDesRelevesSansGeste(j)).toContain(refus)
  })

  it('un mouvement de la connexion bancaire : levé, ne retient pas — même sans ce qui le cite, son refus vient avant', () => {
    const lignes = [ligne('edf'), ligne('edf-api', { libelle: 'EDF', source_fichier: 'connexion', id_externe: 'x-1',
      created_at: '2026-07-05T09:00:00Z' })]
    expect(etats(juger(lignes))).toEqual(['sans_geste'])
    expect(etats(juger(lignes, null))).toEqual(['sans_geste'])
    expect(detailDesRelevesSansGeste(juger(lignes))).toContain('Ce mouvement vient de la connexion bancaire : la prochaine récupération le réimporterait.')
  })

  it('un doublon que des écritures citent, ou daté d’un exercice validé : levé, ne retient pas', () => {
    const doublon = ligne('edf-ofx', { libelle: 'PRLV SEPA EDF OFX', source_fichier: 'juin.ofx', created_at: '2026-07-05T09:00:00Z' })
    const lignes = [ligne('edf'), doublon]
    expect(etats(juger(lignes, { ...AUCUNE, ecritures: new Set(['edf-ofx']) }))).toEqual(['sans_geste'])
    expect(detailDesRelevesSansGeste(juger(lignes, { ...AUCUNE, ecritures: new Set(['edf-ofx']) })))
      .toContain('Des écritures citent ce mouvement : il ne se retire pas tant qu’elles restent.')
    // Un relevé à cheval : le doublon de décembre 2025, validé ; janvier 2026 resterait retenu à jamais.
    const cheval = { ...k('cheval', '2025-12-15', '2026-01-15', 0, -42.5), periode_debut: '2025-12-15', compte_bancaire_id: 'cb-1',
      created_at: '2026-01-20T10:00:00Z' }
    const lignesDuCheval = [ligne('dec', { date: '2025-12-20', source_fichier: 'cheval.csv' }),
      ligne('dec-ofx', { date: '2025-12-20', libelle: 'PRLV SEPA EDF OFX', source_fichier: 'dec.ofx', created_at: '2026-01-25T09:00:00Z' })]
    const r = relevesQuiRetiennentLaValidation([{ nom: null, controles: [cheval], lignes: lignesDuCheval }], 2026)!
    const j = jugerParLeRemede(r, { lignes: lignesDuCheval, controles: [cheval], frontiere: '2025-12-31', citations: AUCUNE })
    expect(etats(j)).toEqual(['sans_geste'])
    expect(detailDesRelevesSansGeste(j)).toContain('L’exercice 2025 est validé : ce mouvement ne se retire plus.')
  })

  it('un relevé que la carte répare : levé, il retient ; le doublon retiré, il tient et ne retient plus', () => {
    const doublon = ligne('edf-ofx', { libelle: 'PRLV SEPA EDF OFX', source_fichier: 'juin.ofx', created_at: '2026-07-05T09:00:00Z' })
    const lignes = [ligne('edf'), doublon]
    const j = juger(lignes)
    expect(etats(j)).toEqual(['retenu'])
    // Le même calcul que la carte : le mouvement offert est celui de son bouton.
    expect(offreUnRetrait(carte(lignes))).toBe(true)
    expect(j[0].remede.mouvements.filter((m) => m.refus === null).map((m) => m.ligne.id)).toEqual(['edf-ofx'])
    expect(ceQueRetientCeReleve(j[0].remede)).toBe('Tant qu’il ne tient pas de nouveau, ce relevé retient la validation de l’exercice qu’il couvre.')
    // Après le retrait, le relevé tient : il n'est plus parmi ceux qui ne tiennent plus.
    expect(juger([ligne('edf')])).toEqual([])
  })

  it('ce qui cite les mouvements, illisible : retient du côté fermé, la phrase dit la relecture ; les identifiants à lire sont ceux de la carte', () => {
    const doublon = ligne('edf-ofx', { libelle: 'PRLV SEPA EDF OFX', source_fichier: 'juin.ofx', created_at: '2026-07-05T09:00:00Z' })
    const lignes = [ligne('edf'), doublon]
    expect(etats(juger(lignes, null))).toEqual(['citations_illisibles'])
    const r = relevesQuiRetiennentLaValidation([{ nom: null, controles: [juin], lignes }], 2026)!
    expect(identifiantsACiterPourLaValidation(r, { lignes, controles: [juin], frontiere: null })).toEqual(['edf-ofx'])
    // Pour tout le dossier (le crochet de Clôture) : les mêmes, compte par compte ; un relevé qui tient, aucun.
    expect(identifiantsACiterDuDossier({ etat: 'sans_objet' }, lignes, [juin], null)).toEqual(['edf-ofx'])
    expect(identifiantsACiterDuDossier({ etat: 'sans_objet' }, [ligne('edf')], [juin], null)).toEqual([])
  })
})

// Le jour du oui n'est plus que la levée de la constante : le crochet de Clôture (et donc la Révision et la Vue d'ensemble, qui le
// montent) lit déjà, drapeau levé, ce qui cite les mouvements dans la relecture du relevé, et le passe à la validation, où le
// paramètre est obligatoire (`citationsDuRemede`, nul = pas lu). Ses deux états à l'écran : useClotureDuDossier.citations.test.tsx.
describe('VALID-RELEVE-Q2 (A) : la lecture des citations est branchée', () => {
  it('useClotureDuDossier.ts lit les citations sous le drapeau et les passe aux préalables', () => {
    const crochet = readFileSync(new URL('../pages/dossier/useClotureDuDossier.ts', import.meta.url), 'utf8')
    expect(crochet).toMatch(/!RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU \|\| !COUVERTURE_RELUE_PREVUE \? null\s*: await lireLesCitationsDeLaValidation\(/)
    const appel = crochet.slice(crochet.indexOf('prealablesDeValidation({'))
    expect(appel.slice(0, appel.indexOf('})\n'))).toMatch(/citationsDuRemede: citationsDuRemede !== null && citationsDuRemede\.dossierId === dossierId/)
  })
})

describe('identifiantsACiterDuDossier : les mouvements à citer pour tout le dossier', () => {
  it('aucun relevé qui ne tient plus : aucun identifiant (donc aucune requête)', () => {
    expect(identifiantsACiterDuDossier({ etat: 'sans_objet' }, [], [], null)).toEqual([])
  })
  it('les comptes pas lus en entier : aucun identifiant, la validation s’est déjà suspendue', () => {
    expect(identifiantsACiterDuDossier({ etat: 'en_cours' }, [], [], null)).toEqual([])
  })
})
