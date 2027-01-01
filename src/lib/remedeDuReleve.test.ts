import { describe, expect, it } from 'vitest'
import { signatureMouvement } from './importReleve'
import type { ReleveQuiNeTientPlus } from './relevesQuiNeTiennentPlus'
import {
  confirmationDuRetrait, identifiantsACiter, mouvementsEnTrop, phraseDuMouvementEnTrop, phraseSansMouvementEnTrop, rapprocheLEcart,
  REMEDE_DU_RELEVE_PREVU, refusDesCitations, signatureDuDedoublonnage,
  type AutreReleveDuRemede, type CitationsDesMouvements, type ControleDuRemede, type MouvementDuRemede,
} from './remedeDuReleve'

// REL-BQ1-Q10 (A) et REMEDE-Q2 (A), tranchées le 20/12/2026 : les mouvements qu'un relevé qui ne tient plus n'a pas importés, et leur retrait. Données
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
  ventilations: new Set(), reglementsGroupes: new Set(),
}
const EDF_DU_RELEVE = ligne('edf-releve')
const EDF_EN_TROP = ligne('edf-ofx', { libelle: 'EDF', source_fichier: 'export.ofx', created_at: '2026-07-05T09:00:00Z' })
const lisible = (t: string) => t.replace(/[\u00a0\u202f]/g, ' ')

describe('mouvementsEnTrop — ce que l’import du relevé n’a pas écrit', () => {
  it('le drapeau est levé : REL-BQ1-Q10 (A), tranchée le 20/12/2026 (la carte d’hier, sans geste, se joue par un accesseur dans BanqueTab.test.tsx)', () => {
    expect(REMEDE_DU_RELEVE_PREVU).toBe(true)
  })

  it('le jumeau d’un autre fichier, importé après : désigné, il fait tenir le relevé, son retrait s’offre', () => {
    const r = mouvementsEnTrop(JUIN, [EDF_DU_RELEVE, EDF_EN_TROP], AUCUNE, null, [])
    expect(r.mouvements).toHaveLength(1)
    expect(r.mouvements[0]).toMatchObject({ ligne: { id: 'edf-ofx' }, jumeau: { id: 'edf-releve' }, importeApres: true, feraitTenir: true, refus: null })
    expect(lisible(phraseDuMouvementEnTrop(r.mouvements[0], JUIN))).toBe('10/06/2026 — EDF — -42,50 € : importé par « export.ofx », après le '
      + 'relevé « releve-juin.csv ». Le relevé porte un mouvement du même jour et du même montant, sous un autre libellé : « PRLV SEPA EDF ». '
      + 'Le retirer fait tenir le relevé.')
    expect(lisible(confirmationDuRetrait(r.mouvements[0], JUIN))).toBe('Retirer ce mouvement du relevé ?\n\n10/06/2026 — EDF — -42,50 €\n'
      + 'Importé par « export.ofx » le 05/07/2026.\nLe relevé « releve-juin.csv » porte un mouvement du même jour et du même montant, sous '
      + 'un autre libellé : « PRLV SEPA EDF ».\nLe retirer fait tenir le relevé « releve-juin.csv » : les mouvements de sa période retrouvent la somme de son '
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
    // Un libellé compatible (`compatibilite`) et un fichier qui concorde avec le relevé : « EDF » seul ne prouverait rien.
    const jumeauAvant = { ...EDF_EN_TROP, libelle: 'PRLV SEPA EDF ECHEANCE', created_at: '2026-06-20T00:00:00Z' }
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
    const ecart = { ...JUIN, ecartCentimes: -5250 }
    const [m] = mouvementsEnTrop(ecart, [EDF_DU_RELEVE, autre], AUCUNE, null, []).mouvements
    expect(m.feraitTenir).toBe(false)
    expect(lisible(confirmationDuRetrait(m, ecart))).toMatch(/Le retirer rapproche l’écart du relevé « releve-juin\.csv » de zéro sans le combler \(-52,50 € ; sans lui, -42,50 €\) : l’écart restant se dira\./)
    expect(mouvementsEnTrop({ ...JUIN, ecartCentimes: -1000 }, [autre], AUCUNE, null, []).mouvements[0].feraitTenir).toBe(true)
  })

  // REMEDE-Q2 (A), tranchée le 20/12/2026 : deux opérations réelles du même jour et du même montant (deux stationnements) peuvent
  // passer pour un doublon ; le retrait ne s'offre que s'il rapproche l'écart de zéro.
  it('REMEDE-Q2 : le retrait ne s’offre que s’il rapproche l’écart de zéro, la raison dite sinon', () => {
    expect(rapprocheLEcart(-42.5, -4250)).toBe(true)
    expect(rapprocheLEcart(-10, -4250)).toBe(true)
    expect(rapprocheLEcart(-85, -4250)).toBe(false)
    expect(rapprocheLEcart(-90, -4250)).toBe(false)
    expect(rapprocheLEcart(42.5, -4250)).toBe(false)
    expect(rapprocheLEcart(1, 0)).toBe(false)
    // Désigné par son import après le relevé, mais du mauvais sens : retenu, l'écart dit.
    const credit = ligne('credit', { libelle: 'VIR', montant: 30, source_fichier: 'x.ofx', created_at: '2026-07-05T00:00:00Z' })
    const [m] = mouvementsEnTrop(JUIN, [EDF_DU_RELEVE, credit], AUCUNE, null, []).mouvements
    expect(m).toMatchObject({ importeApres: true, rapprocheLEcart: false, avecLesAutresDesignes: false })
    expect(lisible(m.refus ?? '')).toBe('Le retirer ne rapprocherait pas de zéro l’écart du relevé (-42,50 € ; sans lui, -72,50 €) : ce '
      + 'peut être une opération réelle du même jour et du même montant, et il ne se retire pas d’ici.')
    // Deux stationnements réels du même jour et du même montant, un seul doublon : chacun rapproche (à zéro) ; retiré l'un, le relevé
    // relu tient, et la carte part.
    const p1 = ligne('p1', { libelle: 'PARKING', montant: -5, source_fichier: 'x.ofx', created_at: '2026-07-05T00:00:00Z' })
    const p2 = ligne('p2', { libelle: 'PARKING', montant: -5, source_fichier: 'x.ofx', created_at: '2026-07-05T00:00:01Z' })
    expect(mouvementsEnTrop({ ...JUIN, ecartCentimes: -500 }, [EDF_DU_RELEVE, p1, p2], AUCUNE, null, []).mouvements.map((x) => x.refus)).toEqual([null, null])
    // Un doublon d'un stationnement plus grand que deux fois l'écart : retenu.
    expect(mouvementsEnTrop({ ...JUIN, ecartCentimes: -200 }, [EDF_DU_RELEVE, p1], AUCUNE, null, []).mouvements[0].refus).toMatch(/^Le retirer ne rapprocherait pas de zéro/)
  })

  it('REMEDE-Q2 : des désignés dont le retrait ensemble ramène l’écart exactement à zéro s’offrent tous, même ceux qui seuls l’éloigneraient', () => {
    const debit = ligne('debit', { libelle: 'CB', montant: -100, source_fichier: 'x.ofx', created_at: '2026-07-05T00:00:00Z' })
    const credit = ligne('credit', { libelle: 'VIR', montant: 30, source_fichier: 'x.ofx', created_at: '2026-07-05T00:00:01Z' })
    const ecart = { ...JUIN, ecartCentimes: -7000 }
    const r = mouvementsEnTrop(ecart, [EDF_DU_RELEVE, debit, credit], AUCUNE, null, []).mouvements
    expect(r.map((m) => [m.ligne.id, m.refus, m.avecLesAutresDesignes])).toEqual([['debit', null, false], ['credit', null, true]])
    expect(lisible(confirmationDuRetrait(r[1], ecart))).toMatch(/Seul, le retirer éloigne de zéro l’écart du relevé « releve-juin\.csv » \(-70,00 € ; sans lui, -100,00 €\) ; avec les autres mouvements désignés de ce relevé, leur retrait l’annule exactement : retirez-les tous\./)
    // L'ensemble ne ramène pas exactement à zéro : le crédit, seul, l'éloigne, et se retient.
    const r2 = mouvementsEnTrop({ ...JUIN, ecartCentimes: -7500 }, [EDF_DU_RELEVE, debit, credit], AUCUNE, null, []).mouvements
    expect(r2.map((m) => m.refus === null)).toEqual([true, false])
    // Un mouvement sans preuve n'entre pas dans l'ensemble : sa raison reste la sienne.
    const sansPreuve = ligne('vieux', { libelle: 'AUTRE', montant: 30, source_fichier: 'x.ofx', created_at: '2026-06-20T00:00:00Z' })
    const r3 = mouvementsEnTrop({ ...JUIN, ecartCentimes: -7000 }, [EDF_DU_RELEVE, debit, sansPreuve], AUCUNE, null, []).mouvements
    expect(r3.find((m) => m.ligne.id === 'vieux')?.refus).toMatch(/^Rien ne montre que ce mouvement soit en trop/)
    expect(r3.find((m) => m.ligne.id === 'debit')?.refus).toBeNull()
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
    const a = ligne('a', { libelle: 'PRLV SEPA EDF 1', source_fichier: 'x.ofx', created_at: '2026-06-20T00:00:00Z' })
    const b = ligne('b', { libelle: 'PRLV SEPA EDF 2', source_fichier: 'x.ofx', created_at: '2026-06-21T00:00:00Z' })
    const r = mouvementsEnTrop(JUIN, [EDF_DU_RELEVE, a, b], AUCUNE, null, []).mouvements
    expect(r.map((m) => [m.ligne.id, m.jumeau?.id ?? null, m.refus === null])).toEqual([['a', 'edf-releve', true], ['b', null, false]])
  })

  it('un mouvement d’un relevé contrôlé importé AVANT celui-ci ne se retire jamais d’ici, même désigné par un jumeau', () => {
    // Mai-juin en CSV, contrôlé le 20/06 ; puis juin en OFX, contrôlé le 02/07 (JUIN, sous le nom de l'OFX).
    const MAI_JUIN: AutreReleveDuRemede = { id: 'mai-juin', compte_bancaire_id: 'cb-1', source_fichier: 'mai-juin.csv', coherent: true,
      periode_debut: '2026-05-15', periode_fin: '2026-06-15', created_at: '2026-06-20T00:00:00Z', convention_du_solde: 'matin' }
    const premier = ligne('premier', { libelle: 'PRLV SEPA EDF ECHEANCE', source_fichier: 'mai-juin.csv', created_at: '2026-06-20T00:00:00Z' })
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
    // Importé APRÈS celui-ci : il se retire d'ici (le premier relevé importé garde les siens) — l'opération entrée deux fois, le
    // relevé de mai-juin ne tient pas non plus (son fichier ne la porte qu'une fois), et le retrait le fait tenir (remede-releve#1).
    expect(mouvementsEnTrop(JUIN, [EDF_DU_RELEVE, premier], AUCUNE, null, [{ ...MAI_JUIN, created_at: '2026-07-03T00:00:00Z',
      solde_initial: 1000, solde_final: 957.5, somme_mouvements: -42.5 }]).mouvements[0].refus).toBeNull()
    // Un instant illisible : supposé d'avant, du côté qui retient.
    expect(mouvementsEnTrop(JUIN, [EDF_DU_RELEVE, premier], AUCUNE, null, [{ ...MAI_JUIN, created_at: 'illisible' }])
      .mouvements[0].refus).toMatch(/^Il fait partie/)
    // Le relevé lui-même n'est jamais « un autre relevé ».
    expect(mouvementsEnTrop(JUIN, [EDF_DU_RELEVE, EDF_EN_TROP], AUCUNE, null, [{ ...JUIN.controle, coherent: true, convention_du_solde: 'matin' }])
      .mouvements[0].refus).toBeNull()
  })

  // remede-releve#1 (relecture adverse du 26/12/2026) : deux relevés contrôlés qui se recouvrent datent autrement une même opération,
  // présente UNE fois en base. Juin (« releve-juin.csv », importé le 02/07) ne la porte pas : sa banque la date du 1er juillet. Le
  // relevé du 15/06 au 15/07 (« juin-juillet.csv », importé APRÈS, le 20/07) la date du 30 juin, et tient. Juin ne tient plus
  // (−42,50 €), et la preuve « importé après » offrait d'un geste le retrait de cette opération réelle.
  const JUIN_JUILLET: AutreReleveDuRemede = { id: 'juin-juillet', compte_bancaire_id: 'cb-1', source_fichier: 'juin-juillet.csv',
    coherent: true, periode_debut: '2026-06-15', periode_fin: '2026-07-15', created_at: '2026-07-20T00:00:00Z', convention_du_solde: 'matin',
    solde_initial: 1000, solde_final: 1057.5, somme_mouvements: 57.5 }
  const REELLE = ligne('reelle', { date: '2026-06-30', libelle: 'PRLV SEPA EDF', source_fichier: 'juin-juillet.csv', created_at: '2026-07-20T00:00:00Z' })
  const DE_JUILLET = ligne('juillet', { date: '2026-07-05', libelle: 'VIR CLIENT', montant: 100, source_fichier: 'juin-juillet.csv', created_at: '2026-07-20T00:00:00Z' })

  it('un mouvement d’un relevé contrôlé importé APRÈS, qui tient, ne se retire pas d’ici : le retirer le ferait cesser de tenir', () => {
    const [m] = mouvementsEnTrop(JUIN, [REELLE, DE_JUILLET], AUCUNE, null, [JUIN_JUILLET]).mouvements
    expect(m).toMatchObject({ ligne: { id: 'reelle' }, importeApres: true, feraitTenir: true })
    expect(m.refus).toBe('Il fait partie du relevé contrôlé « juin-juillet.csv », importé après celui-ci, qui tient : le retirer le '
      + 'ferait cesser de tenir. Ce peut être une opération réelle que les deux relevés datent autrement ; elle ne se retire pas d’ici.')
    // Sans convention gardée ni chaînage : il tient sous l'une des deux, la même retenue.
    expect(mouvementsEnTrop(JUIN, [REELLE, DE_JUILLET], AUCUNE, null, [{ ...JUIN_JUILLET, convention_du_solde: null }]).mouvements[0].refus)
      .toMatch(/^Il fait partie du relevé contrôlé « juin-juillet\.csv », importé après celui-ci, qui tient/)
    // L'autre relevé ne tient pas non plus (l'opération est entrée deux fois, son fichier ne la porte qu'une fois) : le retrait
    // le fait tenir, il s'offre comme hier.
    expect(mouvementsEnTrop(JUIN, [REELLE, DE_JUILLET], AUCUNE, null, [{ ...JUIN_JUILLET, solde_final: 1100, somme_mouvements: 100 }])
      .mouvements[0].refus).toBeNull()
    // L'autre relevé ne se relit pas (sa somme pas lue) : le retrait attend, du côté fermé.
    expect(mouvementsEnTrop(JUIN, [REELLE, DE_JUILLET], AUCUNE, null, [{ ...JUIN_JUILLET, somme_mouvements: undefined }]).mouvements[0].refus)
      .toBe('Il fait partie du relevé contrôlé « juin-juillet.csv », importé après celui-ci, qui ne se relit pas en entier : le retrait '
        + 'attend une relecture.')
  })

  // RELECTURE ADVERSE DU 19/12/2026 À LA LUMIÈRE DES JUMEAUX À L'IMPORT : le remède peut-il proposer de retirer un mouvement réel ?
  const AVANT = '2026-06-20T00:00:00Z'
  const jourDeJuin = (j: number) => `2026-06-${String(j).padStart(2, '0')}`

  it('(a) deux virements de l’assurance maladie du même jour et du même montant, un seul en double : seul le double s’offre', () => {
    // L'OFX d'avant, tronqué : REF 111 sous son libellé entier (le relevé l'a reconnue et ne l'a pas réécrite), REF 222 coupé (le relevé
    // a écrit la sienne). Pris dans l'ordre d'import, REF 111 — une opération réelle, la seule de la base — recevait le jumeau de REF 222.
    const f111 = ligne('a-111', { date: '2026-06-12', libelle: 'VIR CPAM REF 111 PARIS', montant: 25, source_fichier: 'export.ofx', created_at: AVANT })
    const f222 = ligne('b-222', { date: '2026-06-12', libelle: 'VIR CPAM REF 222', montant: 25, source_fichier: 'export.ofx', created_at: AVANT })
    const r222 = ligne('r-222', { date: '2026-06-12', libelle: 'VIR CPAM REF 222 PARIS', montant: 25 })
    const r = mouvementsEnTrop({ ...JUIN, ecartCentimes: 2500 }, [EDF_DU_RELEVE, f111, f222, r222], AUCUNE, null, []).mouvements
    expect(r.map((m) => [m.ligne.id, m.jumeau?.id ?? null, m.refus === null])).toEqual([['a-111', null, false], ['b-222', 'r-222', true]])
    expect(r[0].refus).toMatch(/^Rien ne montre que ce mouvement soit en trop/)
    // Le libellé coupé lui-même méconnaissable : aucun des deux ne s'offre, le jumeau d'un autre libellé ne prouve rien.
    const autre = { ...f222, libelle: 'VIREMENT ASSURANCE MALADIE' }
    const r2 = mouvementsEnTrop({ ...JUIN, ecartCentimes: 2500 }, [EDF_DU_RELEVE, f111, autre, r222], AUCUNE, null, []).mouvements
    expect(r2.filter((m) => m.refus === null)).toEqual([])
    expect(r2[0]).toMatchObject({ jumeau: { id: 'r-222' }, libelleCompatible: false })
    expect(r2[0].refus).toMatch(/sous un tout autre libellé/)
    expect(lisible(phraseDuMouvementEnTrop(r2[0], JUIN))).toMatch(/du même jour et du même montant, sous un autre libellé : « VIR CPAM REF 222 PARIS »\./)
  })

  it('(a) le jumeau le plus proche d’abord dans tout le groupe, jamais le premier dans l’ordre d’import', () => {
    // Le libellé coupé de l'OFX se retrouve dans les deux virements du relevé ; la copie exacte (casse près) de REF 222 vient après lui.
    const coupe = ligne('a-coupe', { date: '2026-06-12', libelle: 'VIR SEPA CPAM PARIS', montant: 25, source_fichier: 'export.ofx', created_at: AVANT })
    const copie = ligne('b-copie', { date: '2026-06-12', libelle: 'Vir Sepa Cpam Paris Ref 222', montant: 25, source_fichier: 'export.ofx', created_at: AVANT })
    const r222 = ligne('r-1-222', { date: '2026-06-12', libelle: 'VIR SEPA CPAM PARIS REF 222', montant: 25 })
    const r111 = ligne('r-2-111', { date: '2026-06-12', libelle: 'VIR SEPA CPAM PARIS REF 111', montant: 25 })
    const r = mouvementsEnTrop({ ...JUIN, ecartCentimes: 5000 }, [EDF_DU_RELEVE, coupe, copie, r222, r111], AUCUNE, null, []).mouvements
    expect(r.map((m) => [m.ligne.id, m.jumeau?.id ?? null, m.libelleCompatible, m.refus === null]))
      .toEqual([['a-coupe', 'r-2-111', true, true], ['b-copie', 'r-1-222', true, true]])
  })

  it('(b) un paiement quotidien du même montant, daté un jour plus tôt par un autre format : le jumeau n’est que possible', () => {
    // Le PDF d'avant date chaque achat par carte au jour de l'achat ; le CSV du relevé, au jour où la banque le passe, le lendemain.
    // Le parking du 30/06 du PDF est le passage du 01/07 au relevé : au même jour et au même montant que celui du 29/06, passé le 30.
    const pdf = (j: number, libelle: string, montant: number) =>
      ligne(`pdf-${String(j).padStart(2, '0')}-${montant}`, { date: jourDeJuin(j), libelle, montant, source_fichier: 'juin.pdf', created_at: AVANT })
    const csv = (j: number, libelle: string, montant: number) => ligne(`csv-${String(j).padStart(2, '0')}-${montant}`, { date: jourDeJuin(j), libelle, montant })
    const jours = Array.from({ length: 30 }, (_, i) => i + 1)
    const lignes = [
      ...jours.map((j) => pdf(j, 'PAIEMENT CB PARKING GARE', -3)), pdf(12, 'PAIEMENT CB PHARMACIE', -47.12),
      ...jours.map((j) => csv(j, 'CB PARKING GARE', -3)), csv(13, 'CB PHARMACIE', -47.12),
    ]
    const r = mouvementsEnTrop({ ...JUIN, ecartCentimes: -13712 }, lignes, AUCUNE, null, []).mouvements
    expect(r.filter((m) => m.refus === null)).toEqual([])
    const dernier = r.find((m) => m.ligne.id === 'pdf-30--3')
    expect(dernier).toMatchObject({ jumeau: { id: 'csv-30--3' }, libelleCompatible: true, fichierConcorde: false })
    expect(dernier?.refus).toMatch(/« juin\.pdf » ne date pas ses opérations comme le relevé/)
    // Ce que la règle ne voit pas : sans la pharmacie, seuls des montants répétés changent de jour, et le dernier parking s'offre.
    const sansPharmacie = lignes.filter((l) => l.montant === -3)
    expect(mouvementsEnTrop({ ...JUIN, ecartCentimes: -9000 }, sansPharmacie, AUCUNE, null, []).mouvements.find((m) => m.ligne.id === 'pdf-30--3')?.refus)
      .toBeNull()
    // Daté comme le relevé, le même PDF concorde : ses trente et un exemplaires s'offrent, et le relevé retrouve sa somme.
    const dateCommeLeReleve = [...jours.map((j) => pdf(j, 'PAIEMENT CB PARKING GARE', -3)), pdf(13, 'PAIEMENT CB PHARMACIE', -47.12),
      ...jours.map((j) => csv(j, 'CB PARKING GARE', -3)), csv(13, 'CB PHARMACIE', -47.12)]
    const offerts = mouvementsEnTrop({ ...JUIN, ecartCentimes: -13712 }, dateCommeLeReleve, AUCUNE, null, []).mouvements.filter((m) => m.refus === null)
    expect(offerts.map((m) => m.ligne.source_fichier)).toEqual(Array(31).fill('juin.pdf'))
  })

  it('(b) la date d’un autre format : un montant répété ne se juge pas, deux opérations éloignées du même montant non plus', () => {
    const jumeauAvant = { ...EDF_EN_TROP, libelle: 'PRLV SEPA EDF ECHEANCE', created_at: AVANT }
    const duPdf = (id: string, date: string, libelle: string, montant: number) => ({ ...jumeauAvant, id, date, libelle, montant })
    // Deux parkings du PDF (le 01/06 reconnu par le relevé, le 02/06 réécrit) : le premier de chacun n'est pas au même jour.
    const repetes = [EDF_DU_RELEVE, jumeauAvant, duPdf('p1', '2026-06-01', 'CB PARKING GARE', -3), duPdf('p2', '2026-06-02', 'PAIEMENT CB PARKING GARE', -3),
      ligne('r2', { date: '2026-06-02', libelle: 'CB PARKING GARE', montant: -3 }), duPdf('fin', '2026-06-28', 'CB BOULANGERIE', -4)]
    expect(mouvementsEnTrop(JUIN, repetes, AUCUNE, null, []).mouvements.find((m) => m.ligne.id === 'edf-ofx')).toMatchObject({ fichierConcorde: true, refus: null })
    // Un garage reconnu le 02/06, un loyer du même montant réécrit le 25/06 : deux opérations, pas une même datée autrement.
    const eloignes = [EDF_DU_RELEVE, jumeauAvant, duPdf('garage', '2026-06-02', 'CB GARAGE', -60), ligne('loyer', { date: '2026-06-25', libelle: 'VIR LOYER', montant: -60 }),
      duPdf('fin', '2026-06-28', 'CB BOULANGERIE', -4)]
    expect(mouvementsEnTrop(JUIN, eloignes, AUCUNE, null, []).mouvements.find((m) => m.ligne.id === 'edf-ofx')).toMatchObject({ fichierConcorde: true, refus: null })
    // À sept jours ou moins, la même opération datée autrement.
    const proches = eloignes.map((l) => (l.id === 'loyer' ? { ...l, date: '2026-06-09' } : l))
    expect(mouvementsEnTrop(JUIN, proches, AUCUNE, null, []).mouvements.find((m) => m.ligne.id === 'edf-ofx')).toMatchObject({ fichierConcorde: false })
  })

  it('(c) le fichier fautif importé le premier : seul son exemplaire désigné s’offre, jamais une opération que le relevé a reconnue', () => {
    // L'OFX d'avant porte deux passages au parking le 15/06 sous le libellé du relevé (reconnus) et un troisième, coupé, que le relevé
    // a réécrit. Le premier dans l'ordre d'import est un passage reconnu : il n'a pas de jumeau (la même signature), le coupé l'a.
    const reconnu = (id: string) => ligne(id, { date: '2026-06-15', libelle: 'CB PARKING GARE DU NORD', montant: -3, source_fichier: 'export.ofx', created_at: AVANT })
    const coupe = ligne('z-coupe', { date: '2026-06-15', libelle: 'CB PARKING GARE DU', montant: -3, source_fichier: 'export.ofx', created_at: AVANT })
    const ecrit = ligne('r-ecrit', { date: '2026-06-15', libelle: 'CB PARKING GARE DU NORD', montant: -3 })
    const r = mouvementsEnTrop({ ...JUIN, ecartCentimes: -300 }, [EDF_DU_RELEVE, reconnu('a-reconnu'), reconnu('b-reconnu'), coupe, ecrit], AUCUNE, null, []).mouvements
    expect(r.map((m) => [m.ligne.id, m.jumeau?.id ?? null, m.refus === null])).toEqual([['a-reconnu', null, false], ['b-reconnu', null, false], ['z-coupe', 'r-ecrit', true]])
  })

  it('(d) un double déjà classé, rapproché ou cité ne s’offre pas ; un double libre dont le jumeau est classé s’offre', () => {
    const jumeauAvant = { ...EDF_EN_TROP, libelle: 'PRLV SEPA EDF ECHEANCE', created_at: AVANT }
    const offert = (l: MouvementDuRemede, releve: MouvementDuRemede = EDF_DU_RELEVE, citations = AUCUNE) =>
      mouvementsEnTrop(JUIN, [releve, l], citations, null, []).mouvements[0].refus
    expect(offert(jumeauAvant)).toBeNull()
    expect(offert({ ...jumeauAvant, piece_id: 'p' })).toMatch(/^Ce mouvement est rapproché ou classé/)
    expect(offert({ ...jumeauAvant, categorie_id: 'k' })).toMatch(/^Ce mouvement est rapproché ou classé/)
    expect(offert(jumeauAvant, EDF_DU_RELEVE, { ...AUCUNE, encaissements: new Set(['edf-ofx']) })).toMatch(/^Un encaissement de facture/)
    // Le jumeau du relevé est rapproché : retirer l'exemplaire libre garde le rapprochement.
    expect(offert(jumeauAvant, { ...EDF_DU_RELEVE, piece_id: 'p', statut: 'rapprochee' })).toBeNull()
  })

  it('(e) deux comptes bancaires : ni le jumeau ni la concordance ne se lisent sur l’autre compte, même sous le même nom de fichier', () => {
    const surCb2 = (id: string, valeurs: Partial<MouvementDuRemede>) => ligne(id, { compte_bancaire_id: 'cb-2', ...valeurs })
    const enTrop = { ...EDF_EN_TROP, libelle: 'PRLV SEPA EDF ECHEANCE', created_at: AVANT }
    // Le jumeau n'est que sur le second compte, importé par un fichier du même nom que le relevé.
    expect(mouvementsEnTrop(JUIN, [enTrop, surCb2('edf-cb2', {})], AUCUNE, null, []).mouvements[0]).toMatchObject({ jumeau: null })
    // L'OFX date la librairie du 19/06, le relevé du 20/06 : sur ce compte, l'OFX ne date pas comme le relevé. Le même OFX porte
    // sur l'autre compte une librairie du même montant ; comptée, elle rendrait le montant répété, et la règle muette.
    const vingt = ligne('releve-20', { date: '2026-06-20', libelle: 'CB LIBRAIRIE', montant: -18 })
    const dixNeuf = { ...enTrop, id: 'ofx-19', date: '2026-06-19', libelle: 'PAIEMENT CB LIBRAIRIE', montant: -18 }
    const surLAutre = surCb2('ofx-cb2-20', { date: '2026-06-22', libelle: 'CB LIBRAIRIE', montant: -18, source_fichier: 'export.ofx', created_at: AVANT })
    const plusTard = { ...enTrop, id: 'ofx-25', date: '2026-06-25', libelle: 'CB BOULANGERIE', montant: -4 }
    const [m] = mouvementsEnTrop(JUIN, [EDF_DU_RELEVE, enTrop, vingt, dixNeuf, plusTard, surLAutre], AUCUNE, null, []).mouvements
    expect(m).toMatchObject({ ligne: { id: 'edf-ofx' }, jumeau: { id: 'edf-releve' }, fichierConcorde: false })
    expect(m.refus).toMatch(/ne date pas ses opérations comme le relevé/)
  })
})

describe('Filet du 01/01/2027 — le remède d’un relevé qui ne tient plus (filet-remede#1, #3, #4)', () => {
  const APRES_LE_RELEVE = '2026-07-20T00:00:00Z'
  const AUTRE: AutreReleveDuRemede = { id: 'juin-juillet', compte_bancaire_id: 'cb-1', source_fichier: 'juin-juillet.csv',
    coherent: true, periode_debut: '2026-06-15', periode_fin: '2026-07-15', created_at: APRES_LE_RELEVE, convention_du_solde: 'matin',
    solde_initial: 1000, solde_final: 1057.5, somme_mouvements: 57.5 }
  const REELLE = ligne('reelle', { date: '2026-06-30', source_fichier: 'juin-juillet.csv', created_at: APRES_LE_RELEVE })
  const DE_JUILLET = ligne('juillet', { date: '2026-07-05', libelle: 'VIR CLIENT', montant: 100, source_fichier: 'juin-juillet.csv', created_at: APRES_LE_RELEVE })
  const QUI_TIENT = /^Il fait partie du relevé contrôlé « juin-juillet\.csv », importé après celui-ci, qui tient/

  it('(#1) l’opération au PREMIER jour de l’autre relevé qui tient ne se retire pas', () => {
    // L'autre relevé couvre du 30/06 au 15/07 (matin) : −42,50 + 100 = 57,50, sa somme d'import — il tient, et couvre le 30/06.
    const autre = { ...AUTRE, periode_debut: '2026-06-30' }
    expect(mouvementsEnTrop(JUIN, [REELLE, DE_JUILLET], AUCUNE, null, [autre]).mouvements[0].refus).toMatch(QUI_TIENT)
  })

  it('(#1) sans convention gardée : il tient au matin (57,50), pas la veille au soir (100) — l’une suffit à retenir', () => {
    const autre = { ...AUTRE, periode_debut: '2026-06-30', convention_du_solde: null }
    expect(mouvementsEnTrop(JUIN, [REELLE, DE_JUILLET], AUCUNE, null, [autre]).mouvements[0].refus).toMatch(QUI_TIENT)
  })

  it('(#1) l’opération au DERNIER jour de l’autre relevé qui tient ne se retire pas', () => {
    const autre = { ...AUTRE, periode_debut: '2026-06-01', periode_fin: '2026-06-30', solde_final: 957.5, somme_mouvements: -42.5 }
    expect(mouvementsEnTrop(JUIN, [REELLE], AUCUNE, null, [autre]).mouvements[0].refus).toMatch(QUI_TIENT)
  })

  it('(#3) un achat du fichier daté AVANT la période ne rend pas répété un montant que la période ne porte qu’une fois', () => {
    const AVANT = '2026-06-20T00:00:00Z'
    const jour = (j: number) => `2026-06-${String(j).padStart(2, '0')}`
    const pdf = (j: number, libelle: string, montant: number) =>
      ligne(`pdf-${String(j).padStart(2, '0')}-${montant}`, { date: jour(j), libelle, montant, source_fichier: 'juin.pdf', created_at: AVANT })
    const csv = (j: number, libelle: string, montant: number) => ligne(`csv-${String(j).padStart(2, '0')}-${montant}`, { date: jour(j), libelle, montant })
    const jours = Array.from({ length: 30 }, (_, i) => i + 1)
    const lignes = [
      ...jours.map((j) => pdf(j, 'PAIEMENT CB PARKING GARE', -3)), pdf(12, 'PAIEMENT CB PHARMACIE', -47.12),
      ...jours.map((j) => csv(j, 'CB PARKING GARE', -3)), csv(13, 'CB PHARMACIE', -47.12),
      // Une autre pharmacie du même montant, achetée en mai : hors de la période, elle ne se compte pas.
      ligne('pdf-mai', { date: '2026-05-28', libelle: 'PAIEMENT CB PHARMACIE', montant: -47.12, source_fichier: 'juin.pdf', created_at: AVANT }),
    ]
    const r = mouvementsEnTrop({ ...JUIN, ecartCentimes: -13712 }, lignes, AUCUNE, null, []).mouvements
    expect(r.filter((m) => m.refus === null)).toEqual([])
    expect(r.find((m) => m.ligne.id === 'pdf-30--3')).toMatchObject({ fichierConcorde: false })
  })

  it('(#4) l’ensemble de REMEDE-Q2 ne se compte que sur les désignés que rien ne retient', () => {
    const debit = ligne('debit', { libelle: 'CB', montant: -100, source_fichier: 'x.ofx', created_at: '2026-07-05T00:00:00Z' })
    const credit = ligne('credit', { libelle: 'VIR', montant: 30, source_fichier: 'x.ofx', created_at: '2026-07-05T00:00:01Z' })
    const vieux = ligne('vieux', { libelle: 'AUTRE', montant: -5, source_fichier: 'x.ofx', created_at: '2026-06-20T00:00:00Z' })
    // Offerts : le débit et le crédit, −100 + 30 = −70 ≠ −75 : pas d'ensemble. Avec « vieux » (refusé), −75 : il ne doit pas compter.
    const r = mouvementsEnTrop({ ...JUIN, ecartCentimes: -7500 }, [EDF_DU_RELEVE, debit, credit, vieux], AUCUNE, null, []).mouvements
    const de = (id: string) => r.find((m) => m.ligne.id === id)
    expect(de('credit')).toMatchObject({ avecLesAutresDesignes: false, rapprocheLEcart: false })
    expect(de('credit')?.refus).toMatch(/^Le retirer ne rapprocherait pas de zéro/)
    expect(de('debit')?.refus).toBeNull()
    expect(de('vieux')?.refus).toMatch(/^Rien ne montre/)
  })
})
