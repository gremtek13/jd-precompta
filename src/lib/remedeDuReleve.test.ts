import { describe, expect, it } from 'vitest'
import { signatureMouvement } from './importReleve'
import type { ReleveQuiNeTientPlus } from './relevesQuiNeTiennentPlus'
import {
  confirmationDuRetrait, identifiantsACiter, mouvementsEnTrop, phraseDuMouvementEnTrop, phraseSansMouvementEnTrop, REMEDE_DU_RELEVE_PREVU,
  refusDesCitations, signatureDuDedoublonnage,
  type AutreReleveDuRemede, type CitationsDesMouvements, type ControleDuRemede, type MouvementDuRemede,
} from './remedeDuReleve'

// REL-BQ1-Q10 (A), pas encore tranchée : les mouvements qu'un relevé qui ne tient plus n'a pas importés, et leur retrait. Données
// FICTIVES : juin 2026, le relevé « releve-juin.csv » (importé le 02/07) ; « EDF » entré une seconde fois par « export.ofx » le 05/07.
const ligne = (id: string, valeurs: Partial<MouvementDuRemede> = {}): MouvementDuRemede => ({
  id, compte_bancaire_id: 'cb-1', date: '2026-06-10', libelle: 'PRLV SEPA EDF', montant: -42.5, statut: 'non_rapprochee',
  source_fichier: 'releve-juin.csv', created_at: '2026-07-02T10:00:00Z', id_externe: null, piece_id: null, cotisation_id: null,
  categorie_id: null, emprunt_id: null, compte_bilan: null, declaration_tva_id: null, ventilee: false, reglement_groupe: false,
  encaissements_de_factures: false, prelevement_personnel: false, ...valeurs,
})
const JUIN: ReleveQuiNeTientPlus<ControleDuRemede> = {
  controle: { id: 'controle-juin', compte_bancaire_id: 'cb-1', source_fichier: 'releve-juin.csv', periode_debut: '2026-06-01',
    periode_fin: '2026-06-30', created_at: '2026-07-02T10:00:00Z' },
  nomDuCompte: null, convention: 'matin', ecartCentimes: -4250,
}
const AUCUNE: CitationsDesMouvements = {
  encaissements: new Set(), ecritures: new Set(), precisions: new Set(), justificatifs: new Set(), assuranceMaladie: new Set(),
}
const EDF_DU_RELEVE = ligne('edf-releve')
const EDF_EN_TROP = ligne('edf-ofx', { libelle: 'EDF', source_fichier: 'export.ofx', created_at: '2026-07-05T09:00:00Z' })
const lisible = (t: string) => t.replace(/[\u00a0\u202f]/g, ' ')

describe('mouvementsEnTrop — ce que l’import du relevé n’a pas écrit', () => {
  it('le drapeau reste baissé tant que le cabinet n’a pas tranché', () => {
    expect(REMEDE_DU_RELEVE_PREVU).toBe(false)
  })

  it('le jumeau d’un autre fichier, importé après : désigné, il fait tenir le relevé, son retrait s’offre', () => {
    const r = mouvementsEnTrop(JUIN, [EDF_DU_RELEVE, EDF_EN_TROP], AUCUNE, null, [])
    expect(r.mouvements).toHaveLength(1)
    expect(r.mouvements[0]).toMatchObject({ ligne: { id: 'edf-ofx' }, jumeau: { id: 'edf-releve' }, importeApres: true, feraitTenir: true, refus: null })
    expect(lisible(phraseDuMouvementEnTrop(r.mouvements[0], JUIN))).toBe('10/06/2026 — EDF — -42,50 € : importé par « export.ofx », après le '
      + 'relevé « releve-juin.csv ». Le relevé porte un mouvement du même jour et du même montant : « PRLV SEPA EDF ». Le retirer fait tenir le relevé.')
    expect(lisible(confirmationDuRetrait(r.mouvements[0], JUIN))).toBe('Retirer ce mouvement du relevé ?\n\n10/06/2026 — EDF — -42,50 €\n'
      + 'Importé par « export.ofx » le 05/07/2026.\nLe relevé « releve-juin.csv » porte un mouvement du même jour et du même montant : '
      + '« PRLV SEPA EDF ».\nLe retirer fait tenir le relevé « releve-juin.csv » : les mouvements de sa période retrouvent la somme de son '
      + 'fichier.\n\nLe mouvement disparaît du relevé du dossier ; cela ne se défait pas.')
  })

  it('ne retient que le compte et la période du relevé, sous sa convention, et jamais un mouvement de son propre fichier', () => {
    const hors = [
      ligne('autre-compte', { compte_bancaire_id: 'cb-2', source_fichier: 'x.ofx' }),
      ligne('avant', { date: '2026-05-31', source_fichier: 'x.ofx' }),
      ligne('apres', { date: '2026-07-01', source_fichier: 'x.ofx' }),
      ligne('du-releve', { created_at: '2026-07-09T00:00:00Z' }),
    ]
    const premier = ligne('le-premier', { date: '2026-06-01', source_fichier: 'x.ofx', created_at: '2026-07-05T00:00:00Z' })
    expect(mouvementsEnTrop(JUIN, [...hors, premier], AUCUNE, null, []).mouvements.map((m) => m.ligne.id)).toEqual(['le-premier'])
    // Le solde d'ouverture du soir : le premier jour n'est pas dans la période.
    expect(mouvementsEnTrop({ ...JUIN, convention: 'veille_au_soir' }, [...hors, premier], AUCUNE, null, []).mouvements).toEqual([])
    // Un relevé sans période : rien.
    expect(mouvementsEnTrop({ ...JUIN, controle: { ...JUIN.controle, periode_debut: null } }, [premier], AUCUNE, null, []).mouvements).toEqual([])
    // Un mouvement sans nom de fichier n'est pas du relevé.
    expect(mouvementsEnTrop(JUIN, [ligne('sans-nom', { source_fichier: null, created_at: '2026-07-05T00:00:00Z' })], AUCUNE, null, [])
      .mouvements.map((m) => [m.ligne.id, m.refus])).toEqual([['sans-nom', null]])
  })

  it('sans preuve — importé avant le relevé, sans jumeau —, il se montre sans geste : il en fait peut-être partie', () => {
    const avant = ligne('avant', { libelle: 'CB MARCHE', montant: -10, source_fichier: 'mai-juin.ofx', created_at: '2026-06-20T00:00:00Z' })
    const [m] = mouvementsEnTrop(JUIN, [EDF_DU_RELEVE, avant], AUCUNE, null, []).mouvements
    expect(m).toMatchObject({ jumeau: null, importeApres: false, feraitTenir: false })
    expect(m.refus).toMatch(/^Rien ne montre que ce mouvement soit en trop : importé avant le relevé/)
    // Un instant illisible ne prouve rien non plus.
    expect(mouvementsEnTrop(JUIN, [{ ...avant, created_at: 'illisible' }], AUCUNE, null, []).mouvements[0]).toMatchObject({ importeApres: null })
    expect(mouvementsEnTrop(JUIN, [{ ...avant, created_at: 'illisible' }], AUCUNE, null, []).mouvements[0].refus).toMatch(/^Rien ne montre/)
    // Importé avant, mais jumeau d'un mouvement du relevé : désigné.
    const jumeauAvant = { ...EDF_EN_TROP, created_at: '2026-06-20T00:00:00Z' }
    expect(mouvementsEnTrop(JUIN, [EDF_DU_RELEVE, jumeauAvant], AUCUNE, null, []).mouvements[0]).toMatchObject({ importeApres: false, refus: null })
    // Au même instant que le relevé : pas « après ».
    expect(mouvementsEnTrop(JUIN, [{ ...avant, created_at: '2026-07-02T10:00:00Z' }], AUCUNE, null, []).mouvements[0]).toMatchObject({ importeApres: false })
    // Importé après, sans jumeau : désigné.
    expect(mouvementsEnTrop(JUIN, [{ ...avant, created_at: '2026-07-03T00:00:00Z' }], AUCUNE, null, []).mouvements[0].refus).toBeNull()
  })

  it('les refus dits avant le clic, dans l’ordre : exercice validé, rapprochement, connexion bancaire, citations', () => {
    const refus = (l: MouvementDuRemede, citations: CitationsDesMouvements | null = AUCUNE, frontiere: string | null = null) =>
      mouvementsEnTrop(JUIN, [EDF_DU_RELEVE, l], citations, frontiere, []).mouvements[0].refus
    expect(refus(EDF_EN_TROP, AUCUNE, '2026-12-31')).toBe('L’exercice 2026 est validé : ce mouvement ne se retire plus.')
    expect(refus(EDF_EN_TROP, AUCUNE, '2025-12-31')).toBeNull()
    // Le jour même de la frontière est figé (la garde de la base : `old.date <= v_frontiere`).
    expect(refus(EDF_EN_TROP, AUCUNE, '2026-06-10')).toBe('L’exercice 2026 est validé : ce mouvement ne se retire plus.')
    expect(refus(EDF_EN_TROP, AUCUNE, '2026-06-09')).toBeNull()
    for (const lien of [{ statut: 'rapprochee' as const }, { prelevement_personnel: true }, { piece_id: 'p' }, { cotisation_id: 'c' },
      { categorie_id: 'k' }, { emprunt_id: 'e' }, { compte_bilan: '580000' }, { declaration_tva_id: 'd' }, { ventilee: true },
      { reglement_groupe: true }, { encaissements_de_factures: true }]) {
      expect(refus({ ...EDF_EN_TROP, ...lien })).toBe('Ce mouvement est rapproché ou classé : annulez d’abord son rapprochement.')
    }
    // Ignoré, sans lien : il se retire.
    expect(refus({ ...EDF_EN_TROP, statut: 'ignoree' })).toBeNull()
    expect(refus({ ...EDF_EN_TROP, id_externe: 'ext-1' })).toBe('Ce mouvement vient de la connexion bancaire : la prochaine récupération le réimporterait.')
    expect(refus(EDF_EN_TROP, null)).toBe('Ce qui cite ce mouvement n’a pas pu être lu en entier : le retrait attend une relecture.')
    const cite = (cle: keyof CitationsDesMouvements) => refus(EDF_EN_TROP, { ...AUCUNE, [cle]: new Set(['edf-ofx']) })
    expect(cite('encaissements')).toBe('Un encaissement de facture cite ce mouvement : retirez d’abord ce lien.')
    expect(cite('ecritures')).toBe('Des écritures citent ce mouvement : il ne se retire pas tant qu’elles restent.')
    expect(cite('precisions')).toBe('Un échange de précisions concerne ce mouvement : le retirer l’effacerait.')
    expect(cite('justificatifs')).toBe('Le client a proposé une pièce pour ce mouvement : écartez d’abord la proposition.')
    expect(cite('assuranceMaladie')).toBe('Ce mouvement est associé à un paiement de l’assurance maladie : retirez d’abord l’association.')
    // La citation d'un autre mouvement ne retient rien.
    expect(refus(EDF_EN_TROP, { ...AUCUNE, precisions: new Set(['autre']) })).toBeNull()
    expect(refusDesCitations('edf-ofx', AUCUNE)).toBeNull()
  })

  it('« fait tenir » : son montant est l’écart, au centime ; sinon la confirmation dit que l’écart restant se dira', () => {
    const autre = ligne('autre', { libelle: 'CB', montant: -10, source_fichier: 'x.ofx', created_at: '2026-07-05T00:00:00Z' })
    const [m] = mouvementsEnTrop({ ...JUIN, ecartCentimes: -5250 }, [EDF_DU_RELEVE, autre], AUCUNE, null, []).mouvements
    expect(m.feraitTenir).toBe(false)
    expect(confirmationDuRetrait(m, JUIN)).toMatch(/Le retirer ne suffit pas à faire tenir le relevé « releve-juin\.csv » : l’écart restant se dira\./)
    expect(mouvementsEnTrop({ ...JUIN, ecartCentimes: -1000 }, [autre], AUCUNE, null, []).mouvements[0].feraitTenir).toBe(true)
  })

  it('les identifiants à citer : ceux de tous les mouvements montrés, une fois chacun, triés', () => {
    const autre = ligne('a-autre', { source_fichier: 'x.ofx' })
    const r = [mouvementsEnTrop(JUIN, [EDF_DU_RELEVE, EDF_EN_TROP, autre], null, null, []), mouvementsEnTrop(JUIN, [EDF_EN_TROP], null, null, [])]
    expect(identifiantsACiter(r)).toEqual(['a-autre', 'edf-ofx'])
  })

  it('aucun mouvement d’un autre fichier : la phrase le dit, et nomme le doublon qu’un fichier du même nom ne laisse pas voir', () => {
    // Un mouvement du même nom de fichier, même importé après, n'est jamais montré : rien ne garde quel import l'a écrit.
    const memeNom = ligne('edf-reimporte', { libelle: 'EDF', created_at: '2026-07-05T09:00:00Z' })
    expect(mouvementsEnTrop(JUIN, [EDF_DU_RELEVE, memeNom], AUCUNE, null, []).mouvements).toEqual([])
    expect(phraseSansMouvementEnTrop(JUIN)).toBe('« releve-juin.csv » : aucun mouvement de sa période ne vient d’un autre fichier. Un '
      + 'mouvement entré deux fois par un fichier du même nom ne se distingue pas de ceux du relevé : rien ne se retire d’ici.')
    const sansPeriode = { ...JUIN, controle: { ...JUIN.controle, periode_fin: null } }
    expect(mouvementsEnTrop(sansPeriode, [EDF_EN_TROP], AUCUNE, null, []).mouvements).toEqual([])
    expect(phraseSansMouvementEnTrop(sansPeriode)).toBe('« releve-juin.csv » : sa période ne se lit pas ; rien ne se retire d’ici.')
  })

  // Relecture adverse du 19/12/2026, avant la levée du drapeau.
  it('la signature recopiée est celle du dédoublonnage', () => {
    for (const l of [EDF_DU_RELEVE, EDF_EN_TROP, ligne('x', { montant: 12.1 }), ligne('y', { montant: -0.005 })]) {
      expect(signatureDuDedoublonnage(l)).toBe(signatureMouvement(l))
    }
  })

  it('un jumeau sous la même signature que le dédoublonnage n’en est pas un : deux opérations que le relevé porte', () => {
    // Un import partiel d'avant porte la première des deux consultations ; le relevé, les deux, en a écrit une et reconnu l'autre.
    const avant = ligne('partiel', { libelle: 'VIR CONSULTATION', montant: 25, source_fichier: 'debut-juin.csv', created_at: '2026-06-16T00:00:00Z' })
    const duReleve = ligne('releve', { libelle: 'VIR CONSULTATION', montant: 25 })
    const [m] = mouvementsEnTrop({ ...JUIN, ecartCentimes: 500 }, [avant, duReleve], AUCUNE, null, []).mouvements
    expect(m.jumeau).toBeNull()
    expect(m.refus).toMatch(/^Rien ne montre que ce mouvement soit en trop/)
  })

  it('les jumeaux se prennent un pour un : un mouvement du relevé n’en désigne qu’un', () => {
    const a = ligne('a', { libelle: 'EDF 1', source_fichier: 'x.ofx', created_at: '2026-06-20T00:00:00Z' })
    const b = ligne('b', { libelle: 'EDF 2', source_fichier: 'x.ofx', created_at: '2026-06-21T00:00:00Z' })
    const r = mouvementsEnTrop(JUIN, [EDF_DU_RELEVE, a, b], AUCUNE, null, []).mouvements
    expect(r.map((m) => [m.ligne.id, m.jumeau?.id ?? null, m.refus === null])).toEqual([['a', 'edf-releve', true], ['b', null, false]])
  })

  it('un mouvement d’un relevé contrôlé importé AVANT celui-ci ne se retire jamais d’ici, même désigné par un jumeau', () => {
    // Mai-juin en CSV, contrôlé le 20/06 ; puis juin en OFX, contrôlé le 02/07 (JUIN, sous le nom de l'OFX).
    const MAI_JUIN: AutreReleveDuRemede = { id: 'mai-juin', compte_bancaire_id: 'cb-1', source_fichier: 'mai-juin.csv', coherent: true,
      periode_debut: '2026-05-15', periode_fin: '2026-06-15', created_at: '2026-06-20T00:00:00Z', convention_du_solde: 'matin' }
    const premier = ligne('premier', { libelle: 'EDF', source_fichier: 'mai-juin.csv', created_at: '2026-06-20T00:00:00Z' })
    const [m] = mouvementsEnTrop(JUIN, [EDF_DU_RELEVE, premier], AUCUNE, null, [MAI_JUIN]).mouvements
    expect(m.jumeau?.id).toBe('edf-releve')
    expect(m.refus).toBe('Il fait partie du relevé contrôlé « mai-juin.csv », importé avant celui-ci : il ne se retire pas d’ici. Si '
      + 'l’opération est entrée deux fois, c’est l’exemplaire de ce relevé-ci qui se retire, depuis la ligne de « mai-juin.csv ».')
    // Avant tout autre refus : rapproché, il ne se dit pas « annulez d'abord son rapprochement ».
    expect(mouvementsEnTrop(JUIN, [EDF_DU_RELEVE, { ...premier, piece_id: 'p' }], AUCUNE, null, [MAI_JUIN]).mouvements[0].refus).toMatch(/^Il fait partie/)
    // Hors de sa période, d'un autre compte, d'un autre fichier, ou d'un relevé qui ne boucle pas : la règle d'hier.
    for (const autre of [{ ...MAI_JUIN, periode_fin: '2026-06-09' }, { ...MAI_JUIN, compte_bancaire_id: 'cb-2' },
      { ...MAI_JUIN, source_fichier: 'autre.csv' }, { ...MAI_JUIN, coherent: false }]) {
      expect(mouvementsEnTrop(JUIN, [EDF_DU_RELEVE, premier], AUCUNE, null, [autre]).mouvements[0].refus).toBeNull()
    }
    // Le premier jour d'un relevé au solde de la veille au soir n'est pas dans sa période.
    expect(mouvementsEnTrop(JUIN, [EDF_DU_RELEVE, premier], AUCUNE, null,
      [{ ...MAI_JUIN, periode_debut: '2026-06-10', convention_du_solde: 'veille_au_soir' }]).mouvements[0].refus).toBeNull()
    // Importé APRÈS celui-ci : il se retire d'ici (le premier relevé importé garde les siens).
    expect(mouvementsEnTrop(JUIN, [EDF_DU_RELEVE, premier], AUCUNE, null, [{ ...MAI_JUIN, created_at: '2026-07-03T00:00:00Z' }])
      .mouvements[0].refus).toBeNull()
    // Un instant illisible : supposé d'avant, du côté qui retient.
    expect(mouvementsEnTrop(JUIN, [EDF_DU_RELEVE, premier], AUCUNE, null, [{ ...MAI_JUIN, created_at: 'illisible' }])
      .mouvements[0].refus).toMatch(/^Il fait partie/)
    // Le relevé lui-même n'est jamais « un autre relevé ».
    expect(mouvementsEnTrop(JUIN, [EDF_DU_RELEVE, EDF_EN_TROP], AUCUNE, null, [{ ...JUIN.controle, coherent: true, convention_du_solde: 'matin' }])
      .mouvements[0].refus).toBeNull()
  })
})
