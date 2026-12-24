import { describe, expect, it } from 'vitest'
import { ecritureDuMouvement, type MouvementBancaire } from './affectationBanque'
import { ecritureDuCompteDeBilan } from './compteDeBilan'
import { libelleDeLEcritureDuReleve } from './libellesDuReleve'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { ecritureDuVirementPersonnel } from './virementPersonnel'
import { modeleDeTest } from '../test/modeles'

// PATIENT-DEBIT-Q1 (24/12/2026), L'ÉTAT D'AUJOURD'HUI, ÉTABLI : le DÉBIT du relevé qui rembourse un trop-perçu à un patient, par
// virement, porte son nom dans le libellé de la banque (« VIR SEPA EMIS VERS MME … »). La règle de JJ1-Q1 et VF9CQ1B
// (lib/libellesDuReleve.ts) ne le compose que si l'une des lignes de l'écriture est en classe 7 ou 41 — le classement juste d'un
// remboursement de recette en trésorerie (la recette encaissée se réduit, 706000, case AA). Classé ailleurs, par une erreur que rien
// ne devine, il garde le libellé de la banque : EcritureLib du FEC, la piste d'audit, les exports. Rien dans le mouvement ne
// distingue un patient d'un fournisseur personne physique : le libellé nomme une personne dans les deux cas. Données FICTIVES.

const REMBOURSEMENT = 'VIR SEPA EMIS VERS MME PATIENTE FICTIVE TROP PERCU'

const debit = (o: Partial<MouvementBancaire> = {}): MouvementBancaire => ({
  id: 'm1', date: '2026-03-12', libelle: REMBOURSEMENT, libelle_brut: null, montant: -26.5, statut: 'non_rapprochee', piece_id: null,
  cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false, source_fichier: 'releve.csv',
  emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false,
  reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, ...o,
})

const libelles = (lignes: readonly { libelle: string }[]) => [...new Set(lignes.map((l) => l.libelle))]

describe('PATIENT-DEBIT-Q1 : le remboursement d’un patient garde son nom hors des classes 7 et 41', () => {
  it('classé en recette (706000, « Ventes / prestations ») ou en gain divers (758000) : le libellé est composé', () => {
    for (const compte of ['706000', '758000']) {
      expect(libelles(ecritureDuMouvement(debit(), compte, null, PLAN_PAR_DEFAUT)), compte).toEqual(['Débit du relevé du 12/03/2026'])
    }
  })

  it('classé en charge — « Autre » (628000), « Honoraires » (622600), 658000, 671000 — : le nom du patient reste', () => {
    for (const compte of ['628000', '622600', '658000', '671000']) {
      expect(libelles(ecritureDuMouvement(debit(), compte, null, PLAN_PAR_DEFAUT)), compte).toEqual([REMBOURSEMENT])
    }
  })

  it('en virement personnel (le compte de l’exploitant) ou sur un compte de bilan d’attente (467000, 471000) : le nom reste', () => {
    expect(libelles(ecritureDuVirementPersonnel(debit(), modeleDeTest('tresorerie')))).toEqual([REMBOURSEMENT])
    for (const compte of ['467000', '471000']) {
      expect(libelles(ecritureDuCompteDeBilan(debit({ compte_bilan: compte }), compte, PLAN_PAR_DEFAUT)), compte).toEqual([REMBOURSEMENT])
    }
  })

  it('la règle ne lit que les comptes : le même libellé vers un fournisseur garde le sien, et c’est voulu (JJ1-Q1)', () => {
    // Le jugement ne regarde ni le libellé ni le dossier : un nom de patient et celui d'un fournisseur ne s'y distinguent pas.
    expect(libelleDeLEcritureDuReleve(debit(), ['512000', '628000'])).toBe(REMBOURSEMENT)
    expect(libelleDeLEcritureDuReleve(debit({ libelle: 'VIR SEPA EMIS VERS M. PLOMBIER FICTIF' }), ['512000', '628000']))
      .toBe('VIR SEPA EMIS VERS M. PLOMBIER FICTIF')
  })
})
