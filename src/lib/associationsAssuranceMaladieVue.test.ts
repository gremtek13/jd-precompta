import { describe, expect, it } from 'vitest'
import {
  EN_LECTURE, arretDuLot, assuranceMaladieDeLaFiche, associesPourLesVentes, confirmationDuLot, confirmationDuRetraitDAssociation, importsAssocies,
  rapprochementDeLOnglet,
  refusDuRetraitDImportDit, retenusParLesVentes, type LectureDesPaiements,
} from './associationsAssuranceMaladieVue'
import { MOTS_DU_CABINET } from './espaceVentes'
import { MUET, REFUS_DU_RETRAIT_D_UN_IMPORT_ASSOCIE, type MouvementDuRapprochement, type PaiementDuRapprochement } from './rapprochementAssuranceMaladie'

// Ce que l'écran de l'association (NOE5b) calcule et dit : rien sous le drapeau baissé ; muet tant qu'une lecture n'est pas
// revenue ou pas entière ; les crédits associés que les candidats d'une vente écartent, nuls (illisibles) sur une lecture
// partielle ; la confirmation du lot nomme chaque crédit par sa date et son montant, jamais par son libellé. Des jeux FICTIFS.

const mouvement = (o: Partial<MouvementDuRapprochement> & Pick<MouvementDuRapprochement, 'id'>): MouvementDuRapprochement => ({
  date: '2026-03-05', montant: 123.45, libelle: 'VIR CPAM 0012345678260303', libelle_brut: null, statut: 'non_rapprochee',
  prelevement_personnel: false, encaissements_de_factures: false, ...o,
})
const PAIEMENT: PaiementDuRapprochement = {
  id: 'p1', date_journee_comptable: '2026-03-03', regime: 1, caisse: 691, organisme_complementaire: null, part: 'obligatoire', montant_centimes: 12345, nombre_de_factures: 3,
}
const lue = <T>(lignes: T[], complete = true) => ({ lignes, complete, motif: complete ? null : 'coupée' })
const ASSOCIATION = { id: 'a1', dossier_id: 'd1', paiement_id: 'p1', ligne_bancaire_id: 'm1', associe_par: 'u', associe_le: '2026-03-06T09:00:00Z' }
const lus = (associations: typeof ASSOCIATION[] | null, complete = true): LectureDesPaiements =>
  ({ etat: 'lus', paiements: lue([PAIEMENT]), associations: associations === null ? null : lue(associations, complete) })
const RELEVE = { lignes: [mouvement({ id: 'm1' })], complet: true }
const SANS_OBJET = { etat: 'sans_objet' } as const

describe('le rapprochement de l’onglet', () => {
  it('drapeau baissé : rien ; pas encore lu, ou une lecture coupée : muet, et le module dit laquelle', () => {
    expect(rapprochementDeLOnglet(false, lus([]), RELEVE, SANS_OBJET, [], '2026-11-17')).toBeNull()
    expect(rapprochementDeLOnglet(true, null, RELEVE, SANS_OBJET, [], '2026-11-17')).toEqual({ etat: 'muet', raison: EN_LECTURE })
    expect(rapprochementDeLOnglet(true, lus([]), { ...RELEVE, complet: false }, SANS_OBJET, [], '2026-11-17'))
      .toEqual({ etat: 'muet', raison: MUET.releve })
    expect(rapprochementDeLOnglet(true, lus([], false), RELEVE, SANS_OBJET, [], '2026-11-17')).toEqual({ etat: 'muet', raison: MUET.associations })
    expect(rapprochementDeLOnglet(true, lus([]), RELEVE, { etat: 'en_cours' }, [], '2026-11-17')).toEqual({ etat: 'muet', raison: MUET.ventes })
    const echec = rapprochementDeLOnglet(true, { etat: 'echec', motif: 'refus' }, RELEVE, SANS_OBJET, [], '2026-11-17')
    expect(echec?.etat === 'muet' && echec.raison).toContain('(refus)')
  })

  it('les mouvements que la règle G2 retient : aucun hors bascule, ceux des ventes lues, nuls sinon', () => {
    expect(retenusParLesVentes(SANS_OBJET)).toEqual(new Set())
    expect(retenusParLesVentes({ etat: 'incomplete', motif: 'x' })).toBeNull()
  })

  it('la fiche : muette sur un crédit de l’assurance maladie seulement ; calculée, l’état du mouvement', () => {
    const muet = { etat: 'muet', raison: EN_LECTURE } as const
    expect(assuranceMaladieDeLaFiche(muet, { id: 'm1', montant: 10, libelle: 'VIR CPAM X', libelle_brut: null }).genre).toBe('muet')
    expect(assuranceMaladieDeLaFiche(muet, { id: 'm1', montant: 10, libelle: 'VIR CLIENT', libelle_brut: null }).genre).toBe('rien')
    expect(assuranceMaladieDeLaFiche(muet, { id: 'm1', montant: -10, libelle: 'PRLV CPAM', libelle_brut: null }).genre).toBe('rien')
    expect(assuranceMaladieDeLaFiche(null, { id: 'm1', montant: 10, libelle: 'VIR CPAM', libelle_brut: null }).genre).toBe('rien')
    const r = rapprochementDeLOnglet(true, lus([]), RELEVE, SANS_OBJET, [], '2026-11-17')
    const fiche = assuranceMaladieDeLaFiche(r, { id: 'm1', montant: 123.45, libelle: 'VIR CPAM', libelle_brut: null })
    expect(fiche.genre === 'etat' && [fiche.mouvementId, fiche.etat.genre]).toEqual(['m1', 'propose'])
  })

  it('la confirmation du lot compte, nomme chaque crédit par sa date et son montant, jamais par son libellé', () => {
    const r = rapprochementDeLOnglet(true, lus([]), RELEVE, SANS_OBJET, [], '2026-11-17')
    if (r?.etat !== 'calcule') throw new Error('muet')
    const { resume, lignes } = confirmationDuLot(r)
    expect(resume).toMatch(/^Associer 1 crédit du relevé à son paiement/)
    expect(lignes.map((l) => l.replace(/[\u00a0\u202f]/g, ' '))).toEqual(
      ['Crédit du 05/03/2026 (123,45 €) ← journée comptable du 03/03/2026, organisme CPAM (régime 01), caisse 691, part obligatoire, 3 factures'])
    expect(lignes.join(' ')).not.toContain('VIR CPAM')
    // Relecture à l'écran du 02/12/2026 : un seul crédit « part seul », jamais « ensemble, tout ou rien ».
    expect(resume).toMatch(/Il part seul, au clic :$/)
    expect(resume).not.toContain('ensemble')
  })

  it('la confirmation de « Défaire » isole le paiement entre deux tirets (relecture à l’écran du 02/12/2026)', () => {
    const r = rapprochementDeLOnglet(true, lus([ASSOCIATION]), RELEVE, SANS_OBJET, [], '2026-11-17')
    if (r?.etat !== 'calcule') throw new Error('muet')
    const texte = confirmationDuRetraitDAssociation(r, 'm1', ['p1']).replace(/[\u00a0\u202f]/g, ' ')
    expect(texte).toMatch(/: le paiement — journée comptable du 03\/03\/2026, [^—]* — redevient libre et se proposera de nouveau\./)
    expect(texte).not.toContain('VIR CPAM')
  })
})

describe('les crédits associés, pour les candidats d’une vente (NOE5-Q4 (A))', () => {
  it('drapeau baissé : aucun ; levé, ceux des associations lues en entier ; sinon nul (illisibles)', () => {
    expect(associesPourLesVentes(false, null)).toEqual(new Set())
    expect(associesPourLesVentes(true, lus([ASSOCIATION]))).toEqual(new Set(['m1']))
    expect(associesPourLesVentes(true, lus([ASSOCIATION], false))).toBeNull()
    expect(associesPourLesVentes(true, lus(null))).toBeNull()
    expect(associesPourLesVentes(true, null)).toBeNull()
    expect(associesPourLesVentes(true, { etat: 'echec', motif: 'x' })).toBeNull()
  })
})

describe('le retrait d’un import associé, dit avant le clic', () => {
  it('les imports dont un paiement est associé ; aucun sans la table ; nul sur une lecture partielle', () => {
    const paiements = [{ id: 'p1', import_id: 'i1' }, { id: 'p2', import_id: 'i2' }]
    expect(importsAssocies(paiements, lue([{ paiement_id: 'p1' }]))).toEqual(new Set(['i1']))
    expect(importsAssocies(paiements, null)).toEqual(new Set())
    expect(importsAssocies(paiements, lue([{ paiement_id: 'p1' }], false))).toBeNull()
  })

  it('au cabinet, les mots de la base ; au praticien, à qui s’adresser, sans un mot du cabinet', () => {
    expect(refusDuRetraitDImportDit('cabinet')).toContain(REFUS_DU_RETRAIT_D_UN_IMPORT_ASSOCIE)
    const client = refusDuRetraitDImportDit('client')
    expect(MOTS_DU_CABINET.filter((m) => m.motif.test(client)).map((m) => m.nom)).toEqual([])
  })
})

// jour-15#2 : sur une coupure, la tranche en cours est partie (peut-être faite) ; seuls les crédits d'après ne le sont pas, et il n'y
// en a aucun quand la coupure tombe sur la dernière tranche. Sur un refus rendu par la base, la tranche refusée n'a rien écrit.
describe('arretDuLot — ce que dit l’arrêt d’un lot en tranches', () => {
  it('un refus de la base : les suivants ne sont pas partis', () => {
    expect(arretDuLot(1, 2, null)).toBe('1 crédit sur 2 était associé avant cet arrêt ; les suivants ne sont pas partis.')
    expect(arretDuLot(0, 2, null)).toBeNull()
  })
  it('une coupure : la tranche coupée n’est pas dite non partie, seuls les crédits d’après', () => {
    expect(arretDuLot(1, 2, 1)).toBe('1 crédit sur 2 était associé avant cet arrêt.')
    expect(arretDuLot(1, 3, 1)).toBe('1 crédit sur 3 était associé avant cet arrêt ; le crédit d’après n’est pas parti.')
    expect(arretDuLot(500, 1100, 500)).toBe('500 crédits sur 1\u202f100 étaient associés avant cet arrêt ; les 100 crédits d’après ne sont pas partis.')
  })
})
