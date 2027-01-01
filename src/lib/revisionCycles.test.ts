import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { compteAmortissement } from './amortissements'
import * as comptes from './comptes'
import { libelleDuPlanComptable } from './comptes'
import { PLAN_DECALE, PLAN_PAR_DEFAUT } from './planComptable'
import {
  CONTROLES_HORS_CYCLE, CYCLE_DES_CONTROLES, CYCLES_DE_REVISION, controlesParCycle, cycleDuCompte, cycleDuControle,
  cyclesDuDossier, DESCRIPTION_DES_CYCLES, type CycleRevision, type DossierPourLesCycles,
} from './revisionCycles'

// ── Le rangement des comptes ──────────────────────────────────────────────────────────────────────────────────────

describe('le cycle d’un compte (conception, § 2.1)', () => {
  // Le tableau de la conception, compte par compte, et les exceptions qui l'emportent sur leur classe.
  const ATTENDUS: [string, CycleRevision][] = [
    ['512000', 'tresorerie'], ['580000', 'tresorerie'], ['530000', 'tresorerie'], ['590000', 'tresorerie'], ['503000', 'tresorerie'],
    ['706000', 'recettes'], ['791000', 'recettes'], ['758100', 'recettes'], ['786000', 'recettes'],
    ['606100', 'depenses'], ['625110', 'depenses'], ['616100', 'depenses'], ['658100', 'depenses'], ['686000', 'depenses'],
    ['695000', 'depenses'], ['6611', 'depenses'], ['631000', 'depenses'], ['651000', 'depenses'],
    ['205000', 'immobilisations'], ['218300', 'immobilisations'], ['275000', 'immobilisations'], ['281830', 'immobilisations'],
    ['2818311', 'immobilisations'], ['291000', 'immobilisations'], ['404000', 'immobilisations'], ['681100', 'immobilisations'],
    ['681500', 'immobilisations'], ['675000', 'immobilisations'], ['775000', 'immobilisations'],
    ['164000', 'emprunts'], ['165000', 'emprunts'], ['171000', 'emprunts'], ['661100', 'emprunts'], ['616800', 'emprunts'],
    ['66110001', 'emprunts'],
    ['421000', 'social'], ['431000', 'social'], ['437000', 'social'], ['646000', 'social'], ['646100', 'social'],
    ['641000', 'social'], ['645000', 'social'], ['644000', 'social'], ['647000', 'social'], ['648000', 'social'],
    ['445660', 'tva'], ['445710', 'tva'], ['445510', 'tva'], ['444000', 'tva'], ['447000', 'tva'], ['658000', 'tva'], ['758000', 'tva'],
    ['101000', 'capitaux'], ['108000', 'capitaux'], ['120000', 'capitaux'], ['129000', 'capitaux'], ['151000', 'capitaux'],
    ['181000', 'capitaux'], ['455000', 'capitaux'], ['467000', 'capitaux'], ['19', 'capitaux'],
    ['401000', 'tiers'], ['411000', 'tiers'], ['462000', 'tiers'], ['471000', 'tiers'], ['486000', 'tiers'], ['491000', 'tiers'], ['4', 'tiers'],
    ['310000', 'stocks'], ['603000', 'stocks'], ['713000', 'stocks'],
  ]
  for (const [compte, cycle] of ATTENDUS) {
    it(`${compte} → ${cycle}`, () => expect(cycleDuCompte(compte, PLAN_PAR_DEFAUT)).toBe(cycle))
  }

  it('n’en donne aucun hors des classes 1 à 7 : la validation refuse déjà un tel compte', () => {
    for (const compte of ['', '0', '012000', '801000', '899999', '901000', 'abc', ' 512000', 'x512']) {
      expect(cycleDuCompte(compte, PLAN_PAR_DEFAUT), compte).toBeNull()
    }
  })

  // LA TOTALITÉ, sans liste tenue à la main : chaque préfixe d'un à trois chiffres des classes 1 à 7, puis chaque compte
  // à six chiffres de ces classes — tout compte qu'un plan peut porter tombe dans un cycle.
  it('est total sur les classes 1 à 7 : chaque compte de un à six chiffres a un cycle', () => {
    let vus = 0
    for (let classe = 1; classe <= 7; classe++) {
      expect(cycleDuCompte(String(classe), PLAN_PAR_DEFAUT)).not.toBeNull()
      vus++
      for (let n = classe * 10; n < classe * 10 + 10; n++) { expect(cycleDuCompte(String(n), PLAN_PAR_DEFAUT)).not.toBeNull(); vus++ }
      for (let n = classe * 100; n < classe * 100 + 100; n++) { expect(cycleDuCompte(String(n), PLAN_PAR_DEFAUT)).not.toBeNull(); vus++ }
    }
    let sansCycle = 0
    for (let n = 100_000; n < 800_000; n++) if (cycleDuCompte(String(n), PLAN_PAR_DEFAUT) === null) sansCycle++
    expect(sansCycle).toBe(0)
    expect(vus).toBe(7 * 111)
  })

  // LE PLAN DU DOSSIER RANGE SES COMPTES DE RÔLE (ligne 43, étape PC3) : sous un plan réglé, les intérêts et l'assurance
  // de l'emprunt et les arrondis de la CA3 se lisent aux comptes du plan, et les comptes par défaut retombent dans leur
  // classe — le défaut n'est plus lu.
  it('range les comptes de rôle du plan du dossier, et plus ceux du plan par défaut', () => {
    expect(cycleDuCompte(PLAN_DECALE.interets_emprunt, PLAN_DECALE)).toBe('emprunts')
    expect(cycleDuCompte(PLAN_DECALE.assurance_emprunt, PLAN_DECALE)).toBe('emprunts')
    expect(cycleDuCompte(PLAN_DECALE.arrondi_charge, PLAN_DECALE)).toBe('tva')
    expect(cycleDuCompte(PLAN_DECALE.arrondi_produit, PLAN_DECALE)).toBe('tva')
    for (const role of ['interets_emprunt', 'assurance_emprunt', 'arrondi_charge'] as const) {
      expect(cycleDuCompte(PLAN_PAR_DEFAUT[role], PLAN_DECALE), role).toBe('depenses')
    }
    expect(cycleDuCompte(PLAN_PAR_DEFAUT.arrondi_produit, PLAN_DECALE)).toBe('recettes')
  })

  it('range un sous-compte comme son compte (ligne 43) : le plus long préfixe connu l’emporte', () => {
    expect(cycleDuCompte('51210001', PLAN_PAR_DEFAUT)).toBe('tresorerie')
    expect(cycleDuCompte('4040001', PLAN_PAR_DEFAUT)).toBe('immobilisations')
    expect(cycleDuCompte('6168001', PLAN_PAR_DEFAUT)).toBe('emprunts')
    expect(cycleDuCompte('7580001', PLAN_PAR_DEFAUT)).toBe('tva')
    expect(cycleDuCompte('4670001', PLAN_PAR_DEFAUT)).toBe('capitaux')
    expect(cycleDuCompte('6410001', PLAN_PAR_DEFAUT)).toBe('social')
  })

  it('range chaque compte que lib/comptes.ts nomme', () => {
    const nommes = (Object.values(comptes) as unknown[]).filter((v): v is string => typeof v === 'string' && /^\d{6}$/.test(v))
    expect(nommes.length).toBeGreaterThanOrEqual(25)
    for (const compte of nommes) expect(cycleDuCompte(compte, PLAN_PAR_DEFAUT), compte).not.toBeNull()
    for (const compte of Object.keys(comptes.LIBELLES_COMPTES)) expect(cycleDuCompte(compte, PLAN_PAR_DEFAUT), compte).not.toBeNull()
  })

  it('range chaque compte du plan que l’application nomme : celui que le libellé du plan reconnaît', () => {
    let nommes = 0
    for (let n = 1; n < 800; n++) {
      const compte = String(n)
      if (libelleDuPlanComptable(compte) === null) continue
      nommes++
      expect(cycleDuCompte(compte, PLAN_PAR_DEFAUT), compte).not.toBeNull()
    }
    // Le plancher qui distingue « tous rangés » d'« aucun lu ».
    expect(nommes).toBeGreaterThanOrEqual(50)
  })

  // LES COMPTES EN BASE, relevés par une lecture seule (`select compte_comptable, dossier_id is null from categories`,
  // de même pour `natures_immobilisation`), le 09/10/2026 et de nouveau le 10/10/2026 : dix catégories et huit natures,
  // toutes communes. Chacun a son cycle, et le compte d'amortissement de chaque nature aussi. La catégorie commune qui
  // écrit au 758000, le compte des arrondis de la CA3, va à la TVA : un compte ne dit pas qui l'a écrit (revisionCycles.ts).
  const CATEGORIES_EN_BASE: [string, CycleRevision][] = [
    ['606100', 'depenses'], ['613200', 'depenses'], ['616100', 'depenses'], ['622600', 'depenses'], ['625100', 'depenses'],
    ['625700', 'depenses'], ['627000', 'depenses'], ['628000', 'depenses'], ['706000', 'recettes'], ['758000', 'tva'],
  ]
  const NATURES_EN_BASE = ['205000', '215400', '218000', '218100', '218200', '218300', '218300', '218400']

  it('range chaque compte de catégorie relevé en base', () => {
    for (const [compte, cycle] of CATEGORIES_EN_BASE) expect(cycleDuCompte(compte, PLAN_PAR_DEFAUT), compte).toBe(cycle)
  })

  it('range chaque compte de nature relevé en base, et son compte d’amortissement, au registre', () => {
    for (const compte of NATURES_EN_BASE) {
      expect(cycleDuCompte(compte, PLAN_PAR_DEFAUT), compte).toBe('immobilisations')
      expect(cycleDuCompte(compteAmortissement(compte), PLAN_PAR_DEFAUT), compteAmortissement(compte)).toBe('immobilisations')
    }
  })
})

// ── Les cycles d'un dossier ───────────────────────────────────────────────────────────────────────────────────────

describe('les cycles d’un dossier (conception, § 2.1, colonne « Dossiers »)', () => {
  const vide: DossierPourLesCycles = { mode: 'tresorerie', assujettiTva: false, nbBiens: 0, nbEmprunts: 0, comptesDeBilan: [], cyclesDesControles: [], plan: PLAN_PAR_DEFAUT }

  it('les codes sont ceux de la conception, que la contrainte de l’étape R4 reprendra', () => {
    expect([...CYCLES_DE_REVISION]).toEqual([
      'tresorerie', 'recettes', 'depenses', 'immobilisations', 'emprunts', 'social', 'tva', 'capitaux', 'tiers', 'stocks', 'ensemble',
    ])
    for (const cycle of CYCLES_DE_REVISION) {
      expect(DESCRIPTION_DES_CYCLES[cycle].libelle, cycle).not.toBe('')
      expect(DESCRIPTION_DES_CYCLES[cycle].dossiers, cycle).not.toBe('')
    }
  })

  it('un dossier en trésorerie, sans bien, sans emprunt, non redevable : les six cycles de tous les dossiers', () => {
    expect(cyclesDuDossier(vide)).toEqual(['tresorerie', 'recettes', 'depenses', 'social', 'capitaux', 'ensemble'])
  })

  it('le registre, un emprunt, la TVA d’un redevable, l’engagement ouvrent leur cycle, chacun le sien', () => {
    const plus = (o: Partial<DossierPourLesCycles>) => cyclesDuDossier({ ...vide, ...o }).filter((c) => !cyclesDuDossier(vide).includes(c))
    expect(plus({ nbBiens: 1 })).toEqual(['immobilisations'])
    expect(plus({ nbEmprunts: 1 })).toEqual(['emprunts'])
    expect(plus({ assujettiTva: true })).toEqual(['tva'])
    expect(plus({ mode: 'engagement' })).toEqual(['tiers'])
    expect(cyclesDuDossier({ ...vide, nbBiens: 1, nbEmprunts: 1, assujettiTva: true, mode: 'engagement' })).not.toContain('stocks')
  })

  it('un compte de bilan porté par l’exercice ouvre toujours son cycle : aucun solde ne se range dans une carte cachée', () => {
    expect(cyclesDuDossier({ ...vide, comptesDeBilan: ['218300'] })).toContain('immobilisations')
    expect(cyclesDuDossier({ ...vide, comptesDeBilan: ['164000'] })).toContain('emprunts')
    expect(cyclesDuDossier({ ...vide, comptesDeBilan: ['445660'] })).toContain('tva')
    expect(cyclesDuDossier({ ...vide, comptesDeBilan: ['401000'] })).toContain('tiers')
    expect(cyclesDuDossier({ ...vide, comptesDeBilan: ['310000'] })).toContain('stocks')
    for (let n = 100_000; n < 600_000; n += 997) {
      const compte = String(n)
      expect(cyclesDuDossier({ ...vide, comptesDeBilan: [compte] }), compte).toContain(cycleDuCompte(compte, PLAN_PAR_DEFAUT))
    }
  })

  it('un contrôle qui a quelque chose à dire ouvre aussi son cycle', () => {
    expect(cyclesDuDossier({ ...vide, cyclesDesControles: ['tva'] })).toContain('tva')
    expect(cyclesDuDossier({ ...vide, cyclesDesControles: ['immobilisations'] })).toContain('immobilisations')
    expect(cyclesDuDossier({ ...vide, cyclesDesControles: ['stocks'] })).toContain('stocks')
  })

  it('les rend dans l’ordre de l’écran', () => {
    const tous = cyclesDuDossier({ mode: 'engagement', assujettiTva: true, nbBiens: 1, nbEmprunts: 1, comptesDeBilan: ['310000'], cyclesDesControles: [], plan: PLAN_PAR_DEFAUT })
    expect(tous).toEqual([...CYCLES_DE_REVISION])
  })

  it('dit pourquoi les stocks et les tiers ne sont pas couverts, et seulement eux', () => {
    const nonCouverts = CYCLES_DE_REVISION.filter((c) => DESCRIPTION_DES_CYCLES[c].nonCouvert !== null)
    expect(nonCouverts).toEqual(['tiers', 'stocks'])
  })
})

// ── Les contrôles existants, rangés par cycle ─────────────────────────────────────────────────────────────────────

// LES DEUX SOURCES, LUES : chaque contrôle de la Checklist et chaque préalable de la validation a un cycle, ou est hors
// cycle avec sa raison — la discipline de `POINTS_DE_LA_CHECKLIST_ECARTES`. Un contrôle ajouté demain doit dire de quel
// cycle il est ; un rangement qui nomme un contrôle disparu se retire.
describe('le rangement des contrôles existants', () => {
  // Les points de la Checklist vivent dans lib/pointsDeLaChecklist.ts depuis l'étape R3 ; l'écran est relu aussi, pour
  // qu'un point qu'on y écrirait de nouveau en dur ne passe pas inaperçu.
  const checklist = [new URL('../pages/dossier/ChecklistTab.tsx', import.meta.url), new URL('./pointsDeLaChecklist.ts', import.meta.url)]
    .map((chemin) => readFileSync(chemin, 'utf8')).join('\n')
  // Les préalables de la validation, et ceux de l'inventaire qu'elle reprend (ligne 35, INV3 ; lib/inventaireDeLaValidation.ts,
  // `prealablesDeLInventaire`), écrits là-bas.
  const prealables = [readFileSync(new URL('./prealablesValidation.ts', import.meta.url), 'utf8')
    .split('export const POINTS_DE_LA_CHECKLIST_ECARTES')[0], readFileSync(new URL('./inventaireDeLaValidation.ts', import.meta.url), 'utf8')]
    .join('\n')

  // Les points de la Checklist : tout objet qui commence par `id: '…'` — points à traiter et documents attendus —, et
  // les familles dont l'identifiant porte l'année (`id: \`banque-${…}\``).
  function idsDeLaChecklist(source: string): string[] {
    return [
      ...[...source.matchAll(/\{\s*id: '([a-z0-9-]+)'/g)].map((m) => m[1]),
      ...[...source.matchAll(/\bid: `([a-z]+)-\$\{/g)].map((m) => m[1]),
    ]
  }
  const idsDesPrealables = (source: string) => [...source.matchAll(/\bid: '([a-z0-9-]+)'/g)].map((m) => m[1])
  // Tout identifiant écrit en dur dans les deux sources, sous quelque forme que ce soit : ce que les deux lecteurs
  // doivent avoir vu — une forme qu'ils ne reconnaissent pas est une faute, jamais un saut.
  const toutIdentifiant = (source: string) => [...source.matchAll(/\bid: ['`]([a-z0-9-]+)/g)].map((m) => m[1])

  it('lit bien les deux sources — le plancher qui distingue « rien à redire » d’« aveugle »', () => {
    expect(new Set(idsDeLaChecklist(checklist)).size).toBeGreaterThanOrEqual(45)
    expect(new Set(idsDesPrealables(prealables)).size).toBeGreaterThanOrEqual(55)
    expect(idsDeLaChecklist(checklist)).toEqual(expect.arrayContaining(['banque', 'cotisations', 'factures', 'informations']))
  })

  it('aucun identifiant des deux sources n’échappe aux lecteurs', () => {
    const lus = new Set([...idsDeLaChecklist(checklist), ...idsDesPrealables(prealables)])
    const vus = [...toutIdentifiant(checklist), ...toutIdentifiant(prealables)].map((id) => id.replace(/-$/, ''))
    expect(vus.filter((id) => !lus.has(id))).toEqual([])
  })

  it('range chaque contrôle de la Checklist et chaque préalable, ou le dit hors cycle', () => {
    const orphelins = [...new Set([...idsDeLaChecklist(checklist), ...idsDesPrealables(prealables)])]
      .filter((id) => cycleDuControle(id, 'tresorerie') === null && !(id in CONTROLES_HORS_CYCLE))
    expect(orphelins).toEqual([])
  })

  it('ne range que des contrôles qui existent, et n’en met aucun à la fois dans un cycle et hors cycle', () => {
    const existants = new Set([...idsDeLaChecklist(checklist), ...idsDesPrealables(prealables)])
    for (const id of [...Object.keys(CYCLE_DES_CONTROLES), ...Object.keys(CONTROLES_HORS_CYCLE)]) {
      expect(existants.has(id), `« ${id} » n’est ni un point de la Checklist ni un préalable`).toBe(true)
    }
    for (const id of Object.keys(CONTROLES_HORS_CYCLE)) expect(id in CYCLE_DES_CONTROLES, id).toBe(false)
  })

  it('le lecteur voit un contrôle ajouté, et le refuserait sans cycle', () => {
    const ajoute = `${checklist}\n{ id: 'controle-nouveau', label: 'x', severite: 'erreur' }\nid: \`releves-\${annee}\``
    const lus = idsDeLaChecklist(ajoute)
    expect(lus).toEqual(expect.arrayContaining(['controle-nouveau', 'releves']))
    expect(lus.filter((id) => cycleDuControle(id, 'tresorerie') === null && !(id in CONTROLES_HORS_CYCLE)))
      .toEqual(['controle-nouveau', 'releves'])
  })

  it('range une famille annuelle par son préfixe, et rien d’inconnu', () => {
    expect(cycleDuControle('banque-2025', 'tresorerie')).toBe('tresorerie')
    expect(cycleDuControle('cotisations-2024', 'engagement')).toBe('social')
    expect(cycleDuControle('factures-2026', 'tresorerie')).toBe('depenses')
    expect(cycleDuControle('banque', 'tresorerie')).toBe('tresorerie')
    expect(cycleDuControle('inconnu-2025', 'tresorerie')).toBeNull()
    expect(cycleDuControle('banque-25', 'tresorerie')).toBeNull()
    expect(cycleDuControle('lecture-partielle', 'tresorerie')).toBeNull()
    // Ni ce que tout objet hérite : un identifiant n'est rangé que s'il l'est ici.
    for (const id of ['constructor', 'toString', '__proto__', 'valueOf-2025', 'constructor-2025']) {
      expect(cycleDuControle(id, 'tresorerie'), id).toBeNull()
    }
  })

  it('« sans contrepartie » suit le modèle : une écriture qui attend son mouvement, ou une facture sans règlement', () => {
    expect(cycleDuControle('sans-contrepartie', 'tresorerie')).toBe('tresorerie')
    expect(cycleDuControle('sans-contrepartie', 'engagement')).toBe('tiers')
  })

  it('range des contrôles par cycle, dans leur ordre, et ne perd ni un hors cycle ni un inconnu', () => {
    const controles = [
      { id: 'releve-incoherent', nb: 1 }, { id: 'concordance', nb: 2 }, { id: 'mouvements-a-traiter', nb: 3 },
      { id: 'lecture-partielle', nb: null }, { id: 'inconnu', nb: 4 }, { id: 'sans-contrepartie', nb: 5 }, { id: 'constructor', nb: 6 },
    ]
    const tresorerie = controlesParCycle(controles, 'tresorerie')
    expect(tresorerie.parCycle.get('tresorerie')?.map((c) => c.id)).toEqual(['releve-incoherent', 'mouvements-a-traiter', 'sans-contrepartie'])
    expect(tresorerie.parCycle.get('ensemble')?.map((c) => c.id)).toEqual(['concordance'])
    expect([...tresorerie.parCycle.keys()]).toEqual(['tresorerie', 'ensemble'])
    expect(tresorerie.horsCycle.map((c) => c.id)).toEqual(['lecture-partielle'])
    expect(tresorerie.inconnus.map((c) => c.id)).toEqual(['inconnu', 'constructor'])
    // Chaque contrôle est rangé une fois, et une seule.
    expect([...tresorerie.parCycle.values()].flat().length + tresorerie.horsCycle.length + tresorerie.inconnus.length).toBe(controles.length)
    expect(controlesParCycle(controles, 'engagement').parCycle.get('tiers')?.map((c) => c.id)).toEqual(['sans-contrepartie'])
  })

  // LE RANGEMENT, CYCLE PAR CYCLE, comme la conception énumère ce que l'application prouve déjà (§ 2.2) — à deux écarts
  // près, tirés du code et dits dans le module : « montant-suspect », que la conception cite sous les recettes, et
  // « piste-rompue », dont elle range une moitié (l'écriture de banque sans mouvement) à la trésorerie.
  const RANGEMENT: Record<CycleRevision, string[]> = {
    tresorerie: [
      'releve-incoherent', 'releves-en-rupture', 'releves-inconnus', 'mouvements-a-traiter', 'lignes-non-rapprochees', 'mouvements-ignores',
      // REL-BQ1-Q4 (A) : un relevé contrôlé qui ne tient plus depuis son import.
      'releves-qui-ne-tiennent-plus',
      // VALID-RELEVE-Q1 (drapeau baissé) : le même relevé, retenu à la validation de son exercice.
      'releves-qui-ne-tiennent-plus-retenus',
      // VALID-RELEVE-Q2 (A) (drapeau baissé) : le relevé que rien ne répare d'ici, en avertissement.
      'releves-qui-ne-tiennent-plus-sans-geste',
      // Conception 58, § 2.1 (17/11/2026) : la note de frais de l'exploitant rapprochée de son remboursement.
      'notes-de-frais-rapprochees',
      'rapproches-sans-objet', 'rapproches-sans-contrepartie', 'biens-repris-payes-apres-l-ouverture',
      // BIENREPRIS-Q1 (C) (drapeau baissé) : le même, retenu quand le geste s'offre.
      'biens-repris-payes-apres-l-ouverture-retenus',
      // Et la borne de la dette reprise rejugée au 31 décembre (la relecture adverse de la 131, sous le même drapeau).
      'paiements-hors-de-la-dette-reprise', 'ventilations-incoherentes', 'reglements-groupes-incoherents', 'affectes-perimes',
      'ventiles-perimes', 'comptes-de-bilan-perimes', 'montant-suspect', 'banque',
      // Étape VF5f : le mouvement du relevé que des encaissements de factures réservent, à classer.
      'mouvements-reserves',
      // Étape C3b : la caisse — une opération à reprendre, une caisse négative, un versement d'espèces rangé en recette.
      'caisse-a-reprendre', 'caisse-negative', 'versements-especes-en-recette', 'caisse-mouvements-avant-ouverture',
      // La relecture du 01/11/2026 : le paiement par la caisse que sa pièce contredit depuis.
      'caisse-paiements-a-retirer',
      // ERP-001 (04/12/2026) : la caisse d'un dossier redevable de la TVA, le logiciel de caisse certifié ou attesté.
      'caisse-d-un-dossier-redevable',
      // MVPD7-Q2 : le 512 confronté au relevé du 31 décembre, et la banque d'un dossier ouvert sans balance reprise.
      'banque-au-releve', 'ouverture-sans-reprise', 'ouverture-a-eclater',
      // VALID-BANQUE-Q1 (levé le 19/12/2026) : le même écart, retenu quand le relevé contrôlé du 31 décembre le prouve.
      'banque-au-releve-retenue',
      // MCBR-Q2 (A) : l'ouverture de l'exercice suivant, que la validation figerait sans remède.
      'ouverture-suivante-retenue',
      // MCBR2-Q2 (A) : le 512 du principal partagé au 31 décembre avec un second compte.
      'banque-partagee-retenue',
      // BANQUE-NEUF-Q1 (A), conception 72 : le solde d'ouverture d'un compte bancaire ajouté, à écrire, à réécrire ou à retirer.
      'soldes-d-ouverture-a-reprendre',
      // BNC-027 et BNC-136 (04/12/2026) : les chèques du relevé passés dans les premiers jours de janvier.
      'cheques-du-passage-d-annee',
      // OEC9Q2-Q1 (A) (08/12/2026) : un mouvement du relevé au montant peu courant pour le dossier.
      'montants-inhabituels',
    ],
    // Étape VF5f : l'encaissement d'une facture qui attend son mouvement du relevé, au registre des ventes.
    recettes: [
      // NOT-075 (04/12/2026, comparaison n° 8) : une indemnité journalière comptée, peut-être celle d'une affection de longue durée.
      'indemnites-journalieres-a-verifier',
      // IJ-GAINS-Q1 (A) (28/12/2026) : une indemnité journalière probable rangée en gains divers, hors de DB.
      'indemnites-journalieres-en-gains-divers',
      'recettes-affectees-assujetti', 'ventes-en-double', 'jumelles-incoherentes', 'encaissements-sans-mouvement',
      // Étape VF6e : la pièce de vente à désigner exemplaire de sa facture, et la vente déclarée dont le montant est celui
      // d'une facture source sans exemplaire.
      'exemplaires-a-designer', 'ventes-hors-factures-a-verifier',
      // NOE6 : les paiements de l'assurance maladie, qui justifient et contrôlent les crédits de la recette.
      'assurance-maladie-credits-sans-paiement', 'assurance-maladie-credits-hors-des-imports',
      'assurance-maladie-paiements-sans-credit', 'assurance-maladie-associations-a-revoir', 'assurance-maladie-exercices-en-ecart',
      // Étape VF7c : les préalables de la validation d'un dossier basculé — le chèque en cours au 511, la vente facturée à
      // écrire.
      'encaissements-en-cours', 'ventes-facturees-a-ecrire',
      // Étape C3b : une recette en espèces dont le jour a changé depuis sa saisie (CAISSE-Q2).
      'recettes-de-caisse-a-revoir',
      // Étape A8c4 : la pièce de vente citée pour original par une facture reprise, réglée par le registre de sa facture.
      'reglee-par-sa-facture-reprise',
      // MANQ2Q1-Q5 (A) (12/12/2026) : la facture dite déjà payée à son émission sans son paiement au registre des encaissements.
      'factures-deja-payees-sans-encaissement',
    ],
    depenses: [
      // L3-Q3 (A) : le justificatif d'une note de frais rangé sous un autre type que celui de la note.
      'justificatifs-de-notes-a-ranger',
      // 2035-REJET-Q1 (A) (14/12/2026) : la pièce dont le paiement a été rejeté sans être repris.
      'paiements-rejetes-non-repris',
      'pieces-a-valider', 'pieces-sans-date', 'date-impossible', 'sans-categorie', 'comptes-manquants',
      // VALID-RAPP-Q4 (A) : en engagement, la pièce dont la catégorie est sans compte, retenue.
      'comptes-manquants-retenus', 'postes-manquants',
      'sans-tva', 'tva-impossible', 'devise-non-convertie', 'confiance-basse', 'mois-en-double', 'doublon-texte',
      'doublons-inconnus', 'ecritures-a-generer', 'pieces-en-attente-de-paiement', 'desynchronisees', 'ecritures-sans-objet', 'pieces-payees-en-partie',
      'pieces-payees-en-trop', 'frais-vehicule-en-double', 'forfaits-a-ecrire', 'bareme-kilometrique-a-confirmer', 'postes-sans-case', 'cases-negatives',
      'cases-dont-incoherentes', 'carburant-sous-bareme', 'achats-recus-hors-de-la-plateforme',
      'tickets', 'vacances', 'factures',
      // La relecture du 01/11/2026 : la pièce à valider qu'un paiement par la caisse cite.
      'pieces-a-valider-payees-par-la-caisse',
      // La relecture du 04/11/2026 (D1) : le même achat entré deux fois, probablement.
      'doublons-probables',
      // INAL12-Q2 (11/11/2026) : la pièce validée sans empreinte de fichier.
      'pieces-sans-empreinte',
      // Conception 58, § 1.3 (17/11/2026) : un compte de charge ou de produit sur plusieurs lignes de la 2035.
      'comptes-sur-plusieurs-postes',
      // BNC-048 (04/12/2026) : une amende probable classée sous une catégorie de charge.
      'amendes-en-charge',
      // BNC-066 (04/12/2026) : un versement probable à une assurance-vie classé sous une catégorie de charge.
      'assurances-vie-en-charge',
      'assurances-vie-a-confirmer',
      // NOT-084 (04/12/2026, comparaison n° 8) : un impôt personnel probable classé sous une catégorie de charge.
      'impots-personnels-en-charge',
      // VEHLOC-Q1 (B) (07/12/2026) : une pièce de location qui porte une part dans une année au véhicule loué aux frais réels.
      'loyers-de-vehicules-avec-une-part',
      // RECEP2-Q1b (A) (14/12/2026) : un PDF reçu par e-mail sans lecture automatique.
      'pdf-non-lus-recus-par-email',
    ],
    immobilisations: [
      'immos-sans-justificatif', 'dotations-a-ecrire', 'vehicule-amorti-sous-bareme', 'amortissements-repris-en-ecart',
      'amortissements-repris-sous-un-autre-numero', 'vehicule', 'petit-outillage-au-dela-du-seuil',
      'mise-en-service-avant-l-acquisition', 'bien-inscrit-sous-le-seuil',
      // BIENREPRIS4-Q1 (A) (28/12/2026) : le cumul d'un bien oublié à la reprise, confronté au compte 28.
      'cumuls-apres-la-validation-en-ecart',
      // AMT-003 (04/12/2026, comparaison n° 4) : un terrain que le registre amortit.
      'terrains-amortis',
      // IMMO5-Q1 (07/12/2026, comparaison n° 4) : une durée écartée de plus de 20 % de celle de sa nature.
      'durees-ecartees-de-leur-nature',
      // SORTIE4 : la sortie d'un bien dont l'écriture n'est pas à jour.
      'sorties-a-ecrire',
      // Conception 63, § 10 : une sortie que la 2035 ne sait pas calculer, ou dont l'exonération gardée n'est plus proposée.
      'sorties-a-reprendre',
      // SORTIE2Q1-Q2 (A) (08/12/2026) : l'exonération de l'article 151 septies proposée mais non retenue.
      'exonerations-non-retenues',
      // CONC-SORTIE-Q1 (A) (13/12/2026) : le prix d'une cession encaissé au relevé, rangé à part ou au-delà des prix de l'exercice.
      'prix-de-cession-encaisses', 'prix-de-cession-au-dela',
      // Conception 65 (04/12/2026) : un véhicule aux frais réels refusé ou à saisir.
      'vehicules-au-reel-a-reprendre',
      // Conception 71 (20/12/2026) : une part professionnelle d'un bien mixte que la 2035 refuse.
      'parts-des-biens-a-reprendre',
    ],
    emprunts: ['echeances-emprunt-perimees', 'echeances-emprunt-non-rapprochees'],
    social: [
      'cotisations-sans-ecriture', 'cotisations-rapprochement-refuse', 'cotisations-classees-par-categorie', 'cotisations-facultatives-au-dela-du-plafond', 'csg-non-saisie', 'paiements-personnels-a-reprendre',
      'cotisations',
      // Étape 2035S2 : la prévisionnelle qu'aucun prélèvement ne paie.
      'previsionnelles-sans-paiement',
      // Comparaison n° 6 (04/12/2026) : la CFP restée en BK, aucune part « autres impôts » saisie.
      'formation-professionnelle-non-saisie',
      // TS-001 à TS-003 (04/12/2026) : des salaires versés par un dossier exonéré de TVA.
      'taxe-sur-les-salaires-a-examiner',
    ],
    tva: ['statut-tva', 'liquidations-tva-perimees', 'paiements-tva-perimes', 'periodes-tva-non-declarees',
      // TVACMP-Q3 (B) (09/12/2026) : une pièce dont la TVA est peut-être exclue du droit à déduction.
      'tva-exclue-du-droit-a-deduction'],
    capitaux: ['virements-sans-ecriture'],
    tiers: ['lettrages-qui-ne-tiennent-plus'],
    stocks: [],
    ensemble: [
      'exercice-hors-bornes', 'exercice-en-cours', 'deja-valide', 'ordre', 'avant-ouverture', 'ouverture-d-abord', 'ecritures-anterieures',
      'exercice-anterieur-d-abord', 'ecritures-orphelines', 'ecritures-desequilibrees', 'desequilibrees', 'numerotation',
      'ecritures-a-repartir', 'champs-bnc',
      'inventaire-mal-numerote', 'inventaire-non-declare', 'inventaire-a-recomposer', 'extourne-manquante', 'provisions-a-ventiler',
      'reprise-a-recomposer', 'reprise-hors-de-l-ouverture', 'reprise-non-extournee',
      'inventaire-a-declarer', 'regularisations-a-recomposer', 'extournes-a-reprendre',
      'report-hors-classes', 'report-desequilibre', 'ouverture-en-ecart', 'concordance', 'ecritures-libres-hors-2035', 'exclusions-2035', 'piste-rompue', 'informations',
      // Comparaison n° 7, PCG-104 (04/12/2026) : un exercice écrit et non validé au-delà du délai de clôture.
      'exercices-a-clore',
    ],
  }

  it('range chaque contrôle dans le cycle où la conception le lit, quel que soit le modèle', () => {
    for (const cycle of CYCLES_DE_REVISION) {
      for (const id of RANGEMENT[cycle]) {
        expect(cycleDuControle(id, 'tresorerie'), id).toBe(cycle)
        expect(cycleDuControle(id, 'engagement'), id).toBe(cycle)
      }
    }
    // Le tableau est complet : chaque contrôle rangé y figure, « sans contrepartie » à part (il suit le modèle).
    expect(Object.values(RANGEMENT).flat().sort()).toEqual(Object.keys(CYCLE_DES_CONTROLES).filter((id) => id !== 'sans-contrepartie').sort())
  })
})
