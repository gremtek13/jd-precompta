import { CONNEXION_COUPEE } from './coupureDuReseau'
import { describe, expect, it } from 'vitest'
import { banquesDuDossier } from './banqueDuMouvement'
import {
  candidatesALaReunion, changeeDepuisSaLecture, confirmationDeLaReunion, jugerLaModification, lireLaSaisie, raisonDeNePasReunir, refusDeLaReunion,
  avisDuChangementDExercice, exercicesDesEcheances, refusDesMontantsDeLEcheance, refusDuPaiementPersonnel, refusDuRetrait, reunionInacheveeDite, saisieDe, valeursReunies,
  type ContexteDesGestes, type SaisieDeLEcheance,
} from './gestesDesEcheances'
import { refusRapprochementCotisation } from './cotisationRapprochee'
import { formatMoney } from './format'
import { PLAN_PAR_DEFAUT } from './planComptable'
import type { CotisationDeclaree, EcritureBrouillon, LigneBancaire } from './types'
import { NON_VALIDEE } from '../test/ecritures'
import { derniereDefinitionSql } from '../test/schema'

// « MODIFIER » ET « RÉUNIR » UNE ÉCHÉANCE (COT-Q3 et COT-Q1). Ce que le module seul décide : les refus, sous les mots de la
// base quand elle refuserait ; ce que le geste change au rapprochement ; les sommes d'une réunion et ce qu'en disent la
// confirmation et l'avis d'une réunion inachevée. L'écran (CotisationsTab.gestes.test.tsx) garde le câblage.

const cotisation = (o: Partial<CotisationDeclaree> = {}): CotisationDeclaree => ({
  id: 'k1', dossier_id: 'd1', echeance: '2026-11-20', montant_appele: 800, montant_verse: null, montant_csg_crds: 300,
  previsionnel: false, created_at: '2026-01-05T09:00:00Z', paiement_personnel_le: null, ...o,
})

const ligne = (o: Partial<LigneBancaire> = {}): LigneBancaire => ({
  id: 'l1', dossier_id: 'd1', compte_bancaire_id: 'cb-essai', date: '2026-11-21', montant: -2000, libelle: 'PRLV URSSAF', libelle_brut: null, statut: 'rapprochee',
  piece_id: null, cotisation_id: 'k1', categorie_id: null, taux_tva: null, prelevement_personnel: false, source_fichier: null,
  emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false,
  compte_bilan: null, declaration_tva_id: null, id_externe: null, created_at: '2026-11-21T09:00:00Z', encaissements_de_factures: false, ...o,
})

const ecriture = (o: Partial<EcritureBrouillon> = {}): EcritureBrouillon => ({
  id: 'e1', dossier_id: 'd1', piece_id: null, ligne_bancaire_id: 'l1', date: '2026-11-21', compte: '512000', libelle: 'PRLV URSSAF',
  montant: 2000, sens: 'credit', statut: 'proposee', immobilisation_id: null, vehicule_id: null, declaration_tva_id: null,
  cotisation_id: null, encaissement_id: null, facture_id: null, created_at: '2026-11-21T09:00:00Z', ...NON_VALIDEE, ...o,
})

function contexte(o: Partial<ContexteDesGestes> & { mouvements?: Record<string, LigneBancaire> } = {}): ContexteDesGestes {
  const { mouvements = {}, ...reste } = o
  return {
    mode: 'tresorerie', plan: PLAN_PAR_DEFAUT, banques: { cas: 'role', compte: PLAN_PAR_DEFAUT.banque, connus: null }, mouvementDe: (c) => mouvements[c.id] ?? null, figee: () => null,
    dateFigee: (date) => (date <= '2025-12-31' ? 'L\'exercice 2025 est validé' : null), ecritures: [], ...reste,
  }
}

const saisie = (c: CotisationDeclaree, o: Partial<SaisieDeLEcheance> = {}): SaisieDeLEcheance => ({ ...saisieDe(c), ...o })
const refusDe = (j: ReturnType<typeof jugerLaModification>) => ('refus' in j ? j.refus : null)
const effetsDe = (j: ReturnType<typeof jugerLaModification>) => ('refus' in j ? [] : j.effets)

describe('« Modifier » — ce que la base refuse, sous ses mots', () => {
  it('une échéance figée ne change plus : les mots de `garder_cotisation_valide`', () => {
    const j = jugerLaModification(cotisation(), saisie(cotisation(), { csg: '0' }), contexte({ figee: () => 'L\'exercice 2026 est validé' }))
    expect(refusDe(j)).toEqual({ message: 'L\'exercice 2026 est validé : cette échéance ne change plus.' })
    // Le texte de la fonction exportée, qui le lève sur une mise à jour.
    const garde = derniereDefinitionSql('garder_cotisation_valide')
    expect(garde).toContain("raise exception '% : cette échéance ne change plus.'")
    expect(garde).toContain("raise exception '% : une échéance ne s''y ajoute plus.'")
  })

  it('une échéance payée depuis le compte personnel : les mots de `garder_paiement_personnel`, puis le geste', () => {
    const c = cotisation({ paiement_personnel_le: '2026-11-25' })
    expect(refusDe(jugerLaModification(c, saisie(c, { csg: '0' }), contexte()))?.message).toBe(
      'Cette échéance est payée depuis le compte personnel, le 25/11/2026 : ni ses montants ni son dossier ne changent tant que ce '
      + 'paiement n’est pas retiré. Retirez d’abord ce paiement.',
    )
    // Au caractère près, l'apostrophe typographique mise à part.
    expect(derniereDefinitionSql('garder_paiement_personnel').replaceAll("''", '’'))
      .toContain(refusDuPaiementPersonnel('2026-11-25').replace('25/11/2026', '%'))
  })

  it('une date d’un exercice figé : « une échéance ne s’y ajoute plus »', () => {
    const c = cotisation()
    expect(refusDe(jugerLaModification(c, saisie(c, { echeance: '2025-12-20' }), contexte()))?.message)
      .toBe('L\'exercice 2025 est validé : une échéance ne s’y ajoute plus.')
  })
})

describe('« Modifier » — la saisie telle qu’elle part', () => {
  it('lit les montants au centime, la virgule admise, et un champ vide comme « non saisi »', () => {
    expect(lireLaSaisie(saisie(cotisation(), { appele: '1200,5', verse: '', csg: '0' }))).toEqual({
      valeurs: { echeance: '2026-11-20', montant_appele: 1200.5, montant_verse: null, montant_csg_crds: 0, previsionnel: false },
    })
  })

  it('refuse ce qui n’est pas un montant au centime, une date absente, un appelé vide — jamais arrondi', () => {
    const c = cotisation()
    const message = (o: Partial<SaisieDeLEcheance>) => refusDe(jugerLaModification(c, saisie(c, o), contexte()))?.message
    expect(message({ appele: '800.505' })).toBe('Le montant appelé n’est pas au centime.')
    expect(message({ csg: 'abc' })).toBe('La CSG-CRDS n’est pas un montant.')
    expect(message({ appele: '' })).toBe('Le montant appelé est à renseigner.')
    expect(message({ echeance: '' })).toBe('L’échéance est à renseigner : une date, à partir de l’an 2000.')
    expect(message({ echeance: '2026-02-30' })).toBe('L’échéance est à renseigner : une date, à partir de l’an 2000.')
  })

  it('« Rien n’a changé » se dit discrètement', () => {
    expect(refusDe(jugerLaModification(cotisation(), saisie(cotisation()), contexte()))).toEqual({ message: 'Rien n’a changé.', discret: true })
    // Relecture du 18/12/2026 : un montant à décimales s'écrit à la virgule dans son champ, et se relit au même nombre.
    const c = cotisation({ montant_appele: 812.5, montant_csg_crds: 300.25 })
    expect(saisieDe(c)).toMatchObject({ appele: '812,5', csg: '300,25', verse: '' })
    expect(refusDe(jugerLaModification(c, saisie(c), contexte()))).toEqual({ message: 'Rien n’a changé.', discret: true })
  })

  it('une CSG-CRDS plus forte que l’échéance se refuse', () => {
    const c = cotisation()
    expect(refusDe(jugerLaModification(c, saisie(c, { csg: '900' }), contexte()))?.message)
      .toBe(`La CSG-CRDS (${formatMoney(900)}) dépasse le montant de l’échéance (${formatMoney(800)}).`)
  })
})

describe('« Modifier » — une échéance qu’aucun mouvement ne paie', () => {
  it('pose 0 de CSG-CRDS sur une caisse de retraite : elle n’est plus « sans ventilation », et rien ne se réécrit', () => {
    const c = cotisation({ montant_appele: 1000, montant_csg_crds: null })
    const j = jugerLaModification(c, saisie(c, { csg: '0' }), contexte())
    expect(j).toEqual({
      valeurs: { echeance: '2026-11-20', montant_appele: 1000, montant_verse: null, montant_csg_crds: 0, previsionnel: false },
      effets: [
        `Aucun mouvement ne la paie : elle compte à son échéance, le 20/11/2026, pour ${formatMoney(1000)}, tant qu’aucun paiement ne la date.`,
        'Une CSG-CRDS de 0 € dit que l’organisme n’en prélève pas : l’échéance n’est plus « sans ventilation ».',
      ],
      reecriture: null,
    })
  })

  it('un versé de 0 € sur une mensualité couverte par un crédit : elle compte pour 0', () => {
    const c = cotisation({ montant_csg_crds: null })
    expect(effetsDe(jugerLaModification(c, saisie(c, { verse: '0' }), contexte()))[0]).toContain(`pour ${formatMoney(0)}`)
  })

  it('effacer la CSG-CRDS la rend « sans ventilation », et le dit', () => {
    const c = cotisation()
    expect(effetsDe(jugerLaModification(c, saisie(c, { csg: '' }), contexte()))).toContain(
      'Sans CSG-CRDS saisie, l’échéance est « sans ventilation » : la 2035 ne sort rien d’elle de BK, et la Clôture la cite parmi les cotisations dont la CSG-CRDS n’est pas saisie.',
    )
  })
})

describe('« Modifier » — une échéance rapprochée : la règle la plus sûre que la base permet', () => {
  const mouvements = { k1: ligne() }

  it('MCB5 : l’écriture réécrite au 512 du compte du mouvement ; des comptes illisibles refusent le geste', () => {
    const c = cotisation()
    const s = saisie(c, { appele: '2000', csg: '750' })
    const parCompte = { mouvements: { k1: { ...ligne(), compte_bancaire_id: 'S' } } }
    const deux = banquesDuDossier({ etat: 'lus', comptes: [
      { id: 'P', libelle: 'Principal', principal: true, fin_d_identifiant: null, compte: null, compte_propre_depuis: null, ouvert_le: null, clos_le: null },
      { id: 'S', libelle: 'Second', principal: false, fin_d_identifiant: null, compte: '512200', compte_propre_depuis: '2026-01-01', ouvert_le: null, clos_le: null },
    ] }, PLAN_PAR_DEFAUT)
    const j = jugerLaModification(c, s, contexte({ ...parCompte, banques: deux }))
    expect('refus' in j ? null : j.reecriture?.ecritures.map((e) => e.compte)).toEqual(['512200', '646000', '108000'])
    const illisibles = jugerLaModification(c, s, contexte({ ...parCompte, banques: banquesDuDossier({ etat: 'illisible', motif: 'coupée' }, PLAN_PAR_DEFAUT) }))
    expect(refusDe(illisibles)?.message).toMatch(/comptes bancaires du dossier n’ont pas été lus en entier/)
  })

  it('porter la mensualité à la somme prélevée réécrit son écriture dans le même geste, et le dit avant le clic', () => {
    // D1 après coup : un prélèvement de 2 000 € rapproché de la mensualité de 800 €, la régularisation (1 200 €, dont 450 €)
    // restée à côté. La mensualité portée à 2 000 €, dont 750 € de CSG-CRDS.
    const c = cotisation()
    const j = jugerLaModification(c, saisie(c, { appele: '2000', csg: '750' }), contexte({ mouvements }))
    expect(effetsDe(j)).toEqual([
      `Le prélèvement du 21/11/2026 (${formatMoney(2000)}), qui la paie, reste rapproché : la 2035 la compte toujours à cette date, pour ce montant.`,
      `Son écriture est réécrite dans le même geste : ${formatMoney(1250)} au 646000, ${formatMoney(750)} de CSG-CRDS au 108000, face à la banque.`,
      `Sa CSG-CRDS (${formatMoney(750)}) sort de BK, et sa part déductible entre en BV.`,
    ])
    expect('refus' in j ? null : j.reecriture).toEqual({
      ligne: ligne(),
      ecritures: [
        { compte: '512000', sens: 'credit', montant: 2000, libelle: 'PRLV URSSAF' },
        { compte: '646000', sens: 'debit', montant: 1250, libelle: 'PRLV URSSAF' },
        { compte: '108000', sens: 'debit', montant: 750, libelle: 'PRLV URSSAF' },
      ],
    })
  })

  it('un montant qui ne correspond plus au prélèvement se dit, sans refus : le relevé fait foi', () => {
    const c = cotisation()
    const effets = effetsDe(jugerLaModification(c, saisie(c, { appele: '900' }), contexte({ mouvements })))
    expect(effets).toContain(`Son montant (${formatMoney(900)}) ne correspond pas à ce prélèvement : vérifiez qu’il la paie bien, sinon annulez ce rapprochement dans l’onglet Banque.`)
    // L'écriture ne dépend que du mouvement et de la CSG-CRDS : rien à réécrire.
    expect(effets.some((e) => e.startsWith('Son écriture'))).toBe(false)
  })

  it('refuse ce qui rendrait le rapprochement inécrivable, sous les mots de `rapprocher_cotisation`', () => {
    const c = cotisation()
    const message = (o: Partial<SaisieDeLEcheance>) => refusDe(jugerLaModification(c, saisie(c, o), contexte({ mouvements })))?.message
    const suite = ' Le prélèvement du 21/11/2026 (' + formatMoney(2000) + '), qui la paie, ne pourrait plus s’écrire : gardez des montants qu’il accepte, ou annulez d’abord ce rapprochement dans l’onglet Banque.'
    // Une CSG-CRDS plus forte que le mouvement (au-dessus de l'échéance aussi : portée à 3 000 €).
    expect(message({ appele: '3000', csg: '2500' })).toBe(`La CSG-CRDS de cette échéance (${formatMoney(2500)}) dépasse le mouvement (${formatMoney(2000)}).${suite}`)
    // Un remboursement : un prélèvement ne le paie pas.
    expect(message({ appele: '-800', csg: '' })).toBe(`${refusRapprochementCotisation(ligne(), cotisation({ montant_appele: -800, montant_csg_crds: null }), 'tresorerie')}${suite}`)
    // Zéro.
    expect(message({ verse: '0', csg: '0' })).toBe(`Une échéance de zéro euro ne se rapproche pas.${suite}`)
  })

  it('une écriture validée ne se remplace plus : refusée avant le clic quand l’écriture changerait, pas sinon', () => {
    const c = cotisation()
    const validee = contexte({ mouvements, ecritures: [ecriture({ statut: 'validee' })] })
    expect(refusDe(jugerLaModification(c, saisie(c, { csg: '450' }), validee))?.message)
      .toBe('L’écriture de ce mouvement est validée : elle ne se remplace plus.')
    expect(refusDe(jugerLaModification(c, saisie(c, { appele: '820' }), validee))).toBeNull()
    // Une ligne d'une pièce, d'une facture ou d'un encaissement sur le même mouvement n'est pas son écriture propre.
    const autre = contexte({ mouvements, ecritures: [ecriture({ statut: 'validee', encaissement_id: 'enc' })] })
    expect(refusDe(jugerLaModification(c, saisie(c, { csg: '450' }), autre))).toBeNull()
  })

  it('en engagement, la CSG-CRDS ne change pas l’écriture, et le dit', () => {
    const c = cotisation()
    const j = jugerLaModification(c, saisie(c, { csg: '450' }), contexte({ mouvements, mode: 'engagement' }))
    expect('refus' in j ? null : j.reecriture).toBeNull()
    expect(effetsDe(j)).toContain('Son écriture ne change pas : en engagement, la CSG-CRDS reste au 646000.')
  })
})

describe('« Réunir »', () => {
  const mensualite = cotisation({ id: 'k1', echeance: '2026-11-20', montant_appele: 800, montant_csg_crds: 300 })
  const regularisation = cotisation({ id: 'k2', echeance: '2026-11-15', montant_appele: 1200, montant_csg_crds: 450 })

  it('les conditions de chaque échéance, et pourquoi', () => {
    const c = contexte({ mouvements: { k3: ligne({ cotisation_id: 'k3' }) }, figee: (x) => (x.id === 'k4' ? 'L\'exercice 2026 est validé' : null) })
    expect(raisonDeNePasReunir(mensualite, c)).toBeNull()
    expect(raisonDeNePasReunir(cotisation({ id: 'k3' }), c)).toBe(
      'Elle est rapprochée du prélèvement du 21/11/2026 : une échéance rapprochée ne se réunit pas — portez-la à la somme avec « Modifier », puis retirez l’autre.',
    )
    expect(raisonDeNePasReunir(cotisation({ id: 'k4' }), c)).toBe('L\'exercice 2026 est validé : cette échéance ne change plus.')
    expect(raisonDeNePasReunir(cotisation({ paiement_personnel_le: '2026-11-25' }), c)).toBe(refusDuPaiementPersonnel('2026-11-25'))
    expect(raisonDeNePasReunir(cotisation({ previsionnel: true }), c)).toBe('Une échéance prévisionnelle ne se réunit pas : l’appel définitif la remplace d’abord.')
    expect(raisonDeNePasReunir(cotisation({ montant_verse: 0 }), c)).toBe('Une échéance de zéro euro n’a rien à réunir.')
  })

  it('les candidates : réunissables, du même sens, jamais elle-même', () => {
    const remboursement = cotisation({ id: 'k5', montant_appele: -500 })
    const prevue = cotisation({ id: 'k6', previsionnel: true })
    expect(candidatesALaReunion(mensualite, [mensualite, regularisation, remboursement, prevue], contexte()).map((c) => c.id)).toEqual(['k2'])
    expect(candidatesALaReunion(prevue, [mensualite, regularisation], contexte())).toEqual([])
  })

  it('les sommes, en centimes : l’appelé, le versé quand l’une en porte, la CSG-CRDS ; la date de la gardée', () => {
    expect(valeursReunies(mensualite, regularisation)).toEqual({
      echeance: '2026-11-20', montant_appele: 2000, montant_verse: null, montant_csg_crds: 750, previsionnel: false,
    })
    expect(valeursReunies(cotisation({ montant_appele: 0.1, montant_verse: 0.2 }), cotisation({ montant_appele: 0.2, montant_csg_crds: 0.1 })))
      .toEqual({ echeance: '2026-11-20', montant_appele: 0.3, montant_verse: 0.4, montant_csg_crds: 300.1, previsionnel: false })
  })

  it('refuse une CSG-CRDS saisie d’un côté seulement, et le dit avec le geste', () => {
    expect(refusDeLaReunion(mensualite, { ...regularisation, montant_csg_crds: null }, contexte())).toBe(
      'La CSG-CRDS de l’échéance du 15/11/2026 n’est pas saisie : saisissez-la avec « Modifier » (0 si l’organisme n’en prélève pas), puis réunissez.',
    )
    // Toutes deux non saisies : la somme reste inconnue, sans rien perdre.
    expect(refusDeLaReunion({ ...mensualite, montant_csg_crds: null }, { ...regularisation, montant_csg_crds: null }, contexte())).toBeNull()
    expect(refusDeLaReunion(mensualite, regularisation, contexte())).toBeNull()
    expect(refusDeLaReunion(mensualite, cotisation({ id: 'k5', montant_appele: -500 }), contexte())).toBe('Un appel et un remboursement ne se réunissent pas.')
    expect(refusDeLaReunion(mensualite, mensualite, contexte())).toBe('Une échéance ne se réunit pas à elle-même.')
  })

  it('la confirmation nomme la date retenue, les montants, la CSG-CRDS, ce qui part et l’organisme', () => {
    expect(confirmationDeLaReunion(mensualite, regularisation, 'regul-2025.pdf')).toBe(
      `L’échéance du 20/11/2026 est gardée, à sa date, et portée à ${formatMoney(2000)} appelés, dont ${formatMoney(750)} de CSG-CRDS. `
      + `Celle du 15/11/2026 (${formatMoney(1200)} appelés, dont ${formatMoney(450)} de CSG-CRDS) est retirée : aucun mouvement ne la paie. `
      + 'Son avis « regul-2025.pdf » redevient non rattaché. '
      + 'Ne réunissez que deux échéances d’un même organisme qu’un même prélèvement paie : l’application ne connaît pas l’organisme d’une échéance.',
    )
  })

  it('une réunion inachevée dont le retrait est parti sans réponse dit l’issue inconnue, jamais « n’a pas pu »', () => {
    const dite = reunionInacheveeDite({ gardee: mensualite, retiree: regularisation, raison: CONNEXION_COUPEE })
    expect(dite).toContain('est toujours là : la connexion à internet s’est coupée avant la réponse sur son retrait, qui est peut-être fait.')
    expect(dite).toContain('Retirez l’échéance du 15/11/2026 pour finir.')
    expect(dite).not.toMatch(/n’a pas pu être retirée/)
  })

  it('une réunion inachevée nomme l’état et le seul geste qui la finit, montants compris', () => {
    // La gardée telle que l'onglet l'avait lue, avant la réunion : la phrase dit la somme qu'elle porte désormais.
    expect(reunionInacheveeDite({ gardee: mensualite, retiree: regularisation, raison: 'JWT expired' })).toBe(
      `Réunion inachevée : l’échéance du 20/11/2026 porte déjà ${formatMoney(2000)} appelés, dont ${formatMoney(750)} de CSG-CRDS, `
      + `mais celle du 15/11/2026 (${formatMoney(1200)} appelés, dont ${formatMoney(450)} de CSG-CRDS) n’a pas pu être retirée : JWT expired. `
      + `Tant qu’elle reste, ses ${formatMoney(1200)} comptent deux fois. Retirez l’échéance du 15/11/2026 pour finir.`,
    )
  })
})

// « AJOUTER » ET « MODIFIER » SOUS UNE MÊME RÈGLE DES MONTANTS (relecture adverse du 28/11/2026) : l'ajout acceptait une CSG-CRDS
// plus forte que l'échéance, que « Modifier » refusait et que `rapprocher_cotisation` refuse au rapprochement.
describe('refusDesMontantsDeLEcheance', () => {
  const v = (o: Partial<CotisationDeclaree> = {}) => ({ montant_appele: 800, montant_verse: null, montant_csg_crds: null, ...o })

  it('refuse une CSG-CRDS plus forte que l’échéance, le versé faisant foi', () => {
    expect(refusDesMontantsDeLEcheance(v({ montant_csg_crds: 800.01 }), 'tresorerie'))
      .toBe(`La CSG-CRDS (${formatMoney(800.01)}) dépasse le montant de l’échéance (${formatMoney(800)}).`)
    expect(refusDesMontantsDeLEcheance(v({ montant_csg_crds: 800 }), 'tresorerie')).toBeNull()
    expect(refusDesMontantsDeLEcheance(v({ montant_verse: 500, montant_csg_crds: 600 }), 'engagement'))
      .toBe(`La CSG-CRDS (${formatMoney(600)}) dépasse le montant de l’échéance (${formatMoney(500)}).`)
    // Un remboursement : les valeurs absolues.
    expect(refusDesMontantsDeLEcheance(v({ montant_appele: -200, montant_csg_crds: 150 }), 'tresorerie')).toBeNull()
  })

  it('la part « autres impôts » se borne avec la CSG-CRDS en trésorerie, seule en engagement', () => {
    const avecPart = v({ montant_csg_crds: 300, montant_autres_impots: 600 })
    expect(refusDesMontantsDeLEcheance(avecPart, 'tresorerie'))
      .toBe(`La part « autres impôts » (${formatMoney(600)}), avec la CSG-CRDS, dépasse le montant de l’échéance (${formatMoney(800)}).`)
    expect(refusDesMontantsDeLEcheance(avecPart, 'engagement')).toBeNull()
    expect(refusDesMontantsDeLEcheance(v({ montant_autres_impots: 801 }), 'engagement'))
      .toBe(`La part « autres impôts » (${formatMoney(801)}) dépasse le montant de l’échéance (${formatMoney(800)}).`)
  })

  // RELECTURE ADVERSE DU 12/12/2026 : le versé de 0 € de COT-Q3 (une mensualité couverte par un crédit) ne garde pas la CSG-CRDS de
  // l'appel. La base ne borne la CSG-CRDS qu'à ce que l'échéance pèse (`enregistrer_paiement_personnel_cotisation` : « dépasse son
  // montant » ; `rapprocher_cotisation` : « dépasse le mouvement »), et aucune contrainte de la table ne la relie au versé : à 0 €,
  // seule une CSG-CRDS de 0 passe la règle — le refus le dit, avec son remède, au lieu de « dépasse le montant (0 €) ».
  it('un versé de 0 € : la CSG-CRDS de l’appel se refuse en disant le remède, une CSG-CRDS de 0 passe', () => {
    expect(refusDesMontantsDeLEcheance(v({ montant_verse: 0, montant_csg_crds: 300 }), 'tresorerie'))
      .toBe(`L’échéance pèse ${formatMoney(0)} : sa CSG-CRDS (${formatMoney(300)}) ne peut être que de 0 — posez-la à 0.`)
    expect(refusDesMontantsDeLEcheance(v({ montant_verse: 0, montant_csg_crds: 0 }), 'tresorerie')).toBeNull()
    const c = cotisation()
    expect(refusDe(jugerLaModification(c, saisie(c, { verse: '0' }), contexte()))?.message).toMatch(/^L’échéance pèse/)
    expect(effetsDe(jugerLaModification(c, saisie(c, { verse: '0', csg: '0' }), contexte()))[0]).toContain(`pour ${formatMoney(0)}`)
  })
})

// RELECTURE ADVERSE DU 12/12/2026 : « Réunir » retire l'autre échéance par `supprimer_echeance_cotisation`, qui ne prend pas de
// version. La gardée est écrite en retenant la sienne ; la retirée se relit avant, et se compare à ce que l'onglet a lu.
describe('changeeDepuisSaLecture', () => {
  it('rien de changé : faux ; un montant, la date, le marqueur, le paiement personnel changés, ou la ligne partie : vrai', () => {
    const lue = cotisation()
    expect(changeeDepuisSaLecture(lue, { ...lue })).toBe(false)
    expect(changeeDepuisSaLecture(lue, null)).toBe(true)
    for (const o of [{ montant_appele: 801 }, { montant_verse: 0 }, { montant_csg_crds: null }, { echeance: '2026-11-21' },
      { previsionnel: true }, { paiement_personnel_le: '2026-11-25' }] satisfies Partial<CotisationDeclaree>[]) {
      expect(changeeDepuisSaLecture(lue, { ...lue, ...o })).toBe(true)
    }
  })
  it('la description et la part « autres impôts » comptent seulement quand la lecture les portait', () => {
    const sans = cotisation()
    expect(changeeDepuisSaLecture(sans, { ...sans, organisme: 'urssaf', montant_autres_impots: 12 })).toBe(false)
    const avec = cotisation({ organisme: 'urssaf', annee_payee: 2026, nature: 'provisionnelle', part_regularisation: null, montant_autres_impots: null })
    expect(changeeDepuisSaLecture(avec, { ...avec })).toBe(false)
    expect(changeeDepuisSaLecture(avec, { ...avec, nature: 'acompte' })).toBe(true)
    expect(changeeDepuisSaLecture(avec, { ...avec, montant_autres_impots: 12 })).toBe(true)
  })
})

// RELECTURE ADVERSE DU 02/12/2026 : le retrait se juge comme `supprimer_echeance_cotisation` le fait — le rapprochement défait
// d'abord, la garde lit alors la date propre de l'échéance (éprouvé sur une réplique : 23514 sur l'échéance du 31/12/2025 payée
// le 5 janvier 2026, l'exercice 2025 validé).
describe('refusDuRetrait', () => {
  const dec = cotisation({ id: 'dec', echeance: '2025-12-31' })
  it('payée l’année suivante, datée d’un exercice validé : refusé sous les mots de la base', () => {
    const r = refusDuRetrait(dec, contexte({ mouvements: { dec: ligne({ date: '2026-01-05', montant: -300 }) } }))
    expect(r?.startsWith('L\'exercice 2025 est validé : cette échéance ne se supprime plus.')).toBe(true)
  })
  it('sans mouvement, ni figée : rien ; figée : les mots du gel', () => {
    const mars = cotisation({ id: 'mars', echeance: '2026-03-20' })
    expect(refusDuRetrait(mars, contexte())).toBeNull()
    expect(refusDuRetrait(mars, contexte({ mouvements: { mars: ligne({ date: '2026-03-20' }) } }))).toBeNull()
    expect(refusDuRetrait(dec, contexte({ figee: () => 'L\'exercice 2025 est validé' }))).toBe('L\'exercice 2025 est validé : cette échéance ne se supprime plus.')
  })
})

// COTISR-Q1 (B), écrite sur la recommandation le 02/12/2026 : le changement d'exercice de compte se dit avant le clic, jamais refusé.
describe('avisDuChangementDExercice', () => {
  const dec = cotisation({ id: 'dec', echeance: '2025-12-31' })
  const janvier = ligne({ date: '2026-01-05', montant: -300 })
  it('payée par un mouvement d’un exercice ouvert, datée d’un exercice validé : défaite, elle y reviendrait', () => {
    expect(avisDuChangementDExercice(dec, contexte({ mouvements: { dec: janvier } }))).toBe(
      `L'exercice 2025 est validé : datée du 31/12/2025, cette échéance compte pourtant dans l’exercice ouvert du prélèvement du 05/01/2026 (${formatMoney(300)}), `
      + 'qui la paie. Ce rapprochement défait dans l’onglet Banque, elle reviendra dans l’exercice validé et ne se supprimera plus.')
  })
  it('que rien ne paie, datée d’un exercice validé : rapprochée d’un mouvement d’un exercice ouvert, elle changerait d’exercice', () => {
    expect(avisDuChangementDExercice(dec, contexte({ figee: () => 'L\'exercice 2025 est validé' }))).toBe(
      'L\'exercice 2025 est validé : datée du 31/12/2025, cette échéance y compte. Rapprochée dans l’onglet Banque d’un mouvement '
      + 'd’un exercice ouvert, elle changera d’exercice de compte et comptera à la date de ce mouvement ; ce rapprochement défait, '
      + 'elle reviendra dans l’exercice validé et ne se supprimera plus.')
  })
  it('rien à dire : une date propre d’un exercice ouvert, un mouvement lui-même figé, un paiement personnel', () => {
    const mars = cotisation({ id: 'mars', echeance: '2026-03-20' })
    expect(avisDuChangementDExercice(mars, contexte())).toBeNull()
    expect(avisDuChangementDExercice(mars, contexte({ mouvements: { mars: ligne({ date: '2026-03-20' }) } }))).toBeNull()
    const payeeEn2025 = contexte({ mouvements: { dec: ligne({ date: '2025-12-31' }) }, figee: () => 'L\'exercice 2025 est validé' })
    expect(avisDuChangementDExercice(dec, payeeEn2025)).toBeNull()
    expect(avisDuChangementDExercice(cotisation({ echeance: '2025-12-31', paiement_personnel_le: '2025-12-31' }), contexte())).toBeNull()
  })
})

// COTISR-Q1, suite du 02/12/2026 : la règle des exercices d'une échéance, écrite une fois pour l'onglet Cotisations et la fiche
// d'un mouvement (BanqueTab.test.tsx, « l'échéance qui changerait d'exercice de compte »).
describe('exercicesDesEcheances', () => {
  const dec = cotisation({ id: 'dec', echeance: '2025-12-31' })
  it('figée à la date du mouvement qui la paie, sinon de son paiement personnel, sinon à son échéance', () => {
    const payees = exercicesDesEcheances((c) => (c.id === 'dec' ? ligne({ date: '2026-01-05' }) : null), [2025])
    expect(payees.figee(dec)).toBeNull()
    expect(payees.mouvementDe(dec)?.date).toBe('2026-01-05')
    const libres = exercicesDesEcheances(() => null, [2025])
    expect(libres.figee(dec)).toBe('L\'exercice 2025 est validé')
    expect(libres.figee(cotisation({ echeance: '2025-12-31', paiement_personnel_le: '2026-01-02' }))).toBeNull()
    expect(libres.dateFigee('2024-06-01')).toBe('L\'exercice 2024 est figé par la validation de l\'exercice 2025')
    expect(exercicesDesEcheances(() => null, []).figee(dec)).toBeNull()
  })
  it('l’avis de l’onglet, dit sur ce contexte : avant le rapprochement, puis une fois rapprochée', () => {
    expect(avisDuChangementDExercice(dec, exercicesDesEcheances(() => null, [2025]))).toMatch(/cette échéance y compte\./)
    expect(avisDuChangementDExercice(dec, exercicesDesEcheances(() => ligne({ date: '2026-01-05', montant: -300 }), [2025])))
      .toMatch(/compte pourtant dans l’exercice ouvert du prélèvement du 05\/01\/2026/)
  })
})

// Filet du 01/01/2027 (relevé adverse des mutations survivantes, lot F09) : ce que les tests d'avant ne voyaient pas.
describe('Filet du 01/01/2027 — « Modifier », les montants et la date d’une échéance', () => {
  // filet-cotisations-gestes#1 : seule une date CHANGÉE vers un exercice figé se refuse. L'échéance du 31/12/2025 payée le
  // 05/01/2026 (2025 validé) n'est pas figée : sa CSG-CRDS se corrige, et son écriture se réécrit au prélèvement.
  it('l’échéance de décembre d’un exercice validé, payée en janvier : sa CSG-CRDS se corrige, la date inchangée', () => {
    const dec = cotisation({ id: 'dec', echeance: '2025-12-31', montant_appele: 300, montant_csg_crds: 0 })
    const ctx = contexte({ mouvements: { dec: ligne({ id: 'l1', cotisation_id: 'dec', date: '2026-01-05', montant: -300 }) } })
    const j = jugerLaModification(dec, saisie(dec, { csg: '29,10' }), ctx)
    expect(refusDe(j)).toBeNull()
    if ('refus' in j) throw new Error('refusé')
    expect(j.valeurs).toMatchObject({ echeance: '2025-12-31', montant_csg_crds: 29.1 })
    // 300 − 29,10 = 270,90 au 646000, 29,10 au 108000, 300 au crédit de la banque.
    expect(j.reecriture?.ecritures.map((e) => [e.compte, e.sens, e.montant]).sort()).toEqual([
      ['108000', 'debit', 29.1], ['512000', 'credit', 300], ['646000', 'debit', 270.9],
    ])
  })

  // filet-cotisations-gestes#2 : la base refuse au STRICT dépassement ; CSG-CRDS + part = montant s'accepte.
  it('refusDesMontantsDeLEcheance : CSG-CRDS et part égales au montant, acceptées ; un centime de plus, refusé', () => {
    const v = (o: Partial<CotisationDeclaree> = {}) => ({ montant_appele: 800, montant_verse: null, montant_csg_crds: null, ...o })
    expect(refusDesMontantsDeLEcheance(v({ montant_appele: 116, montant_csg_crds: 0, montant_autres_impots: 116 }), 'tresorerie')).toBeNull()
    expect(refusDesMontantsDeLEcheance(v({ montant_appele: 500, montant_csg_crds: 60, montant_autres_impots: 440 }), 'tresorerie')).toBeNull()
    expect(refusDesMontantsDeLEcheance(v({ montant_appele: 500, montant_csg_crds: 60, montant_autres_impots: 440.01 }), 'tresorerie'))
      .toBe(`La part « autres impôts » (${formatMoney(440.01)}), avec la CSG-CRDS, dépasse le montant de l’échéance (${formatMoney(500)}).`)
    // En engagement, la part seule : 800 sur 800 passe.
    expect(refusDesMontantsDeLEcheance(v({ montant_autres_impots: 800 }), 'engagement')).toBeNull()
  })

  // filet-cotisations-gestes#4 : une année d'avant l'an 2000 (une faute de frappe) se refuse ; l'an 2000 passe.
  it('une date d’échéance avant l’an 2000 se refuse, le 01/01/2000 passe', () => {
    const refus = { refus: { message: 'L’échéance est à renseigner : une date, à partir de l’an 2000.' } }
    expect(lireLaSaisie(saisie(cotisation(), { echeance: '1999-12-31' }))).toEqual(refus)
    expect(lireLaSaisie(saisie(cotisation(), { echeance: '0202-03-20' }))).toEqual(refus)
    expect(lireLaSaisie(saisie(cotisation(), { echeance: '1926-03-20' }))).toEqual(refus)
    expect(lireLaSaisie(saisie(cotisation(), { echeance: '2000-01-01' }))).toMatchObject({ valeurs: { echeance: '2000-01-01' } })
  })
})
