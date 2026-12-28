import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  AVIS_DU_512_PROPRE_A_LA_CREATION_PREVU, avisDu512PropreALaCreation, avertissementDuSoldeHorsDesComptes, ceQuiResteModifiable, changements, comptesDesRolesDuPlan, confirmationDeLaCreation, confirmationDeLaModification, jugerLaCreation,
  jugerLaModification, PREMIERE_ANNEE_DU_COMPTE_PROPRE, premiereAnneeOuverte, RAISON_OUVERTURE_ECLATEE, RAISON_SOLDE_D_OUVERTURE, REFUS_ANNEE_DU_COMPTE_PROPRE,
  REFUS_ANNEE_VALIDEE, REFUS_EXERCICES_ILLISIBLES, REFUS_FIN_D_IDENTIFIANT, REFUS_OUVERTURE_A_LA_CREATION, REFUS_OUVERTURE_EFFACEE,
  regleDuComptePropreDite, retraitDuCompte, saisieDuCompte, saisieNeuve, usageDesComptes, type ExercicesValidesLus, type SaisieDeLaFiche, type UsageDUnCompte,
} from './ficheDesComptesBancaires'
import { formuler, REFUS_DES_EXERCICES_VALIDES, refusDesExercicesValides } from './comptesBancaires'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { definitionsSql, derniereDefinitionSql, fichiersDuSchema, fichiersPrepares, relationsDuSchema } from '../test/schema'
import type { CompteDuReleve } from './importParCompte'

// LA FICHE DES COMPTES BANCAIRES (ligne 26.6, MCB6) : ce que la saisie écrit, et le premier refus — de l'application, puis de
// la base (`refusDuCompteBancaire`, confronté au texte de la migration dans comptesBancaires.test.ts). Données FICTIVES.

const ROLES = comptesDesRolesDuPlan(PLAN_PAR_DEFAUT)
const PRINCIPAL: CompteDuReleve = { id: 'cb-p', libelle: 'Compte principal', principal: true, fin_d_identifiant: null, compte: null, compte_propre_depuis: null, ouvert_le: null, clos_le: null }
const SECOND: CompteDuReleve = { id: 'cb-2', libelle: 'Compte pro 2', principal: false, fin_d_identifiant: '4567', compte: '512100', compte_propre_depuis: '2026-01-01', ouvert_le: '2025-03-01', clos_le: null }
const VIDE: UsageDUnCompte = { mouvements: 0, releves: 0, ouvertures: 0, soldesDOuverture: 0, premiere: null, derniere: null }
const PORTE: UsageDUnCompte = { mouvements: 3, releves: 1, ouvertures: 0, soldesDOuverture: 0, premiere: '2025-03-04', derniere: '2026-02-10' }
// Aucun exercice validé, lus en entier : l'état de tous les jugements d'avant MCB6-Q2.
const AUCUN: ExercicesValidesLus = { etat: 'lus', annees: [] }
const saisie = (o: Partial<SaisieDeLaFiche>): SaisieDeLaFiche => ({ libelle: 'Compte pro 3', compte: '512200', depuis: '2026', ouvertLe: '2026-02-01', closLe: '', finDIdentifiant: '', ...o })

describe('ce que la base porte sous chaque compte', () => {
  it('compte les mouvements et les relevés, et garde la première et la dernière date', () => {
    const u = usageDesComptes(
      [{ compte_bancaire_id: 'a', date: '2025-05-02' }, { compte_bancaire_id: 'a', date: '2025-01-03' }, { compte_bancaire_id: 'b', date: '2026-01-01' }, { compte_bancaire_id: null, date: '2024-01-01' }],
      [{ compte_bancaire_id: 'a' }, { compte_bancaire_id: 'c' }],
      [{ ouverture_compte_bancaire_id: 'e' }, { ouverture_compte_bancaire_id: 'e' }, { ouverture_compte_bancaire_id: null }],
      [{ compte_bancaire_ajoute_id: 'f' }, { compte_bancaire_ajoute_id: 'f' }, { compte_bancaire_ajoute_id: 'c' }, { compte_bancaire_ajoute_id: null }],
    )
    expect(u.get('a')).toEqual({ mouvements: 2, releves: 1, ouvertures: 0, soldesDOuverture: 0, premiere: '2025-01-03', derniere: '2025-05-02' })
    expect(u.get('c')).toEqual({ mouvements: 0, releves: 1, ouvertures: 0, soldesDOuverture: 1, premiere: null, derniere: null })
    expect(u.get('e')).toEqual({ mouvements: 0, releves: 0, ouvertures: 2, soldesDOuverture: 0, premiere: null, derniere: null })
    expect(u.get('f')).toEqual({ mouvements: 0, releves: 0, ouvertures: 0, soldesDOuverture: 2, premiere: null, derniere: null })
    expect(u.has('d')).toBe(false)
  })
})

describe('la création', () => {
  it('un dossier sans compte crée son principal : ni compte ni date à lui', () => {
    const s = saisieNeuve([], ROLES, AUCUN)
    expect(s).toMatchObject({ libelle: 'Compte principal', compte: '', depuis: '' })
    const j = jugerLaCreation({ ...s, ouvertLe: '2024-06-01' }, [], ROLES, AUCUN)
    expect(j).toEqual({ refus: null, ligne: { libelle: 'Compte principal', principal: true, compte: null, compte_propre_depuis: null, ouvert_le: '2024-06-01', clos_le: null, fin_d_identifiant: null } })
  })

  it('un autre compte : le premier 512x00 libre, depuis 2026', () => {
    expect(saisieNeuve([PRINCIPAL, SECOND], ROLES, AUCUN)).toMatchObject({ compte: '512200', depuis: String(PREMIERE_ANNEE_DU_COMPTE_PROPRE), libelle: '' })
    const j = jugerLaCreation(saisie({ finDIdentifiant: ' ab12 ' }), [PRINCIPAL, SECOND], ROLES, AUCUN)
    expect(j.ligne).toEqual({ libelle: 'Compte pro 3', principal: false, compte: '512200', compte_propre_depuis: '2026-01-01', ouvert_le: '2026-02-01', clos_le: null, fin_d_identifiant: 'AB12' })
  })

  it('la date d’ouverture se demande à la création (MCB4-Q2), et se lit au calendrier', () => {
    expect(jugerLaCreation(saisie({ ouvertLe: '' }), [PRINCIPAL], ROLES, AUCUN).refus).toBe(REFUS_OUVERTURE_A_LA_CREATION)
    expect(jugerLaCreation(saisie({ ouvertLe: '2026-02-30' }), [PRINCIPAL], ROLES, AUCUN).refus).toMatch(/^La date d’ouverture n’est pas une date du calendrier/)
    expect(jugerLaCreation(saisie({ closLe: '2026-13-01' }), [PRINCIPAL], ROLES, AUCUN).refus).toMatch(/^La date de clôture n’est pas/)
  })

  it('un compte propre avant 2026 se refuse (MCB-Q7), comme une année illisible', () => {
    expect(jugerLaCreation(saisie({ depuis: '2025' }), [PRINCIPAL], ROLES, AUCUN).refus).toBe(REFUS_ANNEE_DU_COMPTE_PROPRE)
    expect(jugerLaCreation(saisie({ depuis: '26' }), [PRINCIPAL], ROLES, AUCUN).refus).toBe(REFUS_ANNEE_DU_COMPTE_PROPRE)
    expect(jugerLaCreation(saisie({ depuis: '2027' }), [PRINCIPAL], ROLES, AUCUN).ligne?.compte_propre_depuis).toBe('2027-01-01')
  })

  it('la fin de l’identifiant : quatre chiffres ou lettres, comme la contrainte de la migration', () => {
    expect(jugerLaCreation(saisie({ finDIdentifiant: '45' }), [PRINCIPAL], ROLES, AUCUN).refus).toBe(REFUS_FIN_D_IDENTIFIANT)
    expect(jugerLaCreation(saisie({ finDIdentifiant: '45-6' }), [PRINCIPAL], ROLES, AUCUN).refus).toBe(REFUS_FIN_D_IDENTIFIANT)
    const migration = readFileSync('supabase/schema/20261112140819_fin_d_identifiant_des_comptes_bancaires.sql', 'utf8')
    expect(migration).toContain("check (fin_d_identifiant ~ '^[0-9A-Z]{4}$')")
  })

  it('les refus de la base, aux mots de la base : le compte d’un rôle, celui d’un autre compte, la forme, la période', () => {
    expect(jugerLaCreation(saisie({ compte: '512000' }), [PRINCIPAL], ROLES, AUCUN).refus)
      .toBe("Le compte 512000 est celui du rôle « banque » du plan comptable du dossier : un compte bancaire tient un compte qui n'est qu'à lui.")
    expect(jugerLaCreation(saisie({ compte: '512100' }), [PRINCIPAL, SECOND], ROLES, AUCUN).refus).toBe('Le compte 512100 tient déjà un autre compte bancaire du dossier.')
    expect(jugerLaCreation(saisie({ compte: '51210' }), [PRINCIPAL], ROLES, AUCUN).refus).toMatch(/six chiffres qui commencent par 512 : « 51210 »/)
    expect(jugerLaCreation(saisie({ closLe: '2026-01-15' }), [PRINCIPAL], ROLES, AUCUN).refus).toBe('Un compte bancaire se clôt le jour de son ouverture ou après.')
    expect(jugerLaCreation(saisie({ libelle: '  ' }), [PRINCIPAL], ROLES, AUCUN).refus).toMatch(/^Un compte bancaire se nomme d'un libellé/)
  })
})

describe('la correction', () => {
  it('un compte qui porte des mouvements : son compte et sa date ne changent plus, aux mots de la base', () => {
    const j = jugerLaModification(SECOND, { ...saisieDuCompte(SECOND), compte: '512300' }, [PRINCIPAL, SECOND], ROLES, PORTE, AUCUN)
    expect(j.refus).toBe('Le compte bancaire « Compte pro 2 » porte déjà des mouvements ou des relevés : son compte du plan et la date depuis laquelle il le tient ne changent plus.')
    // Sans mouvement ni relevé, il se corrige.
    expect(jugerLaModification(SECOND, { ...saisieDuCompte(SECOND), compte: '512300' }, [PRINCIPAL, SECOND], ROLES, VIDE, AUCUN).ligne?.compte).toBe('512300')
  })

  it('l’ouverture et la clôture encadrent les mouvements ; l’ouverture ne s’efface pas', () => {
    expect(jugerLaModification(SECOND, { ...saisieDuCompte(SECOND), ouvertLe: '2025-04-01' }, [PRINCIPAL, SECOND], ROLES, PORTE, AUCUN).refus)
      .toMatch(/^Le compte bancaire « Compte pro 2 » porte des mouvements hors de la période/)
    expect(jugerLaModification(SECOND, { ...saisieDuCompte(SECOND), closLe: '2026-01-31' }, [PRINCIPAL, SECOND], ROLES, PORTE, AUCUN).refus)
      .toMatch(/hors de la période/)
    expect(jugerLaModification(SECOND, { ...saisieDuCompte(SECOND), ouvertLe: '' }, [PRINCIPAL, SECOND], ROLES, PORTE, AUCUN).refus).toBe(REFUS_OUVERTURE_EFFACEE)
    // Le principal créé par la base sans date la garde vide, et se renomme.
    const j = jugerLaModification(PRINCIPAL, { ...saisieDuCompte(PRINCIPAL), libelle: 'Compte courant' }, [PRINCIPAL, SECOND], ROLES, PORTE, AUCUN)
    expect(j.ligne).toMatchObject({ libelle: 'Compte courant', principal: true, compte: null, ouvert_le: null })
  })

  it('la fin de l’identifiant se corrige ou s’efface, sur un compte figé aussi ; ce qui change se nomme', () => {
    const corrige = jugerLaModification(SECOND, { ...saisieDuCompte(SECOND), finDIdentifiant: '9876' }, [PRINCIPAL, SECOND], ROLES, PORTE, AUCUN)
    expect(corrige.ligne?.fin_d_identifiant).toBe('9876')
    expect(changements(SECOND, corrige.ligne!)).toEqual(['fin_d_identifiant'])
    expect(confirmationDeLaModification(SECOND, corrige.ligne!, PORTE)).toBe('Corriger la fin de l’identifiant du compte « Compte pro 2 » ?')
    const efface = jugerLaModification(SECOND, { ...saisieDuCompte(SECOND), finDIdentifiant: '' }, [PRINCIPAL, SECOND], ROLES, PORTE, AUCUN)
    expect(efface.ligne?.fin_d_identifiant).toBeNull()
    expect(changements(SECOND, jugerLaModification(SECOND, saisieDuCompte(SECOND), [PRINCIPAL, SECOND], ROLES, PORTE, AUCUN).ligne!)).toEqual([])
  })
})

describe('les mots de la fiche', () => {
  it('la confirmation nomme ce qui se figera, et ce que la base permet encore', () => {
    const j = jugerLaCreation(saisie({}), [PRINCIPAL, SECOND], ROLES, AUCUN)
    expect(confirmationDeLaCreation(j.ligne!, '512000')).toBe('Créer le compte bancaire « Compte pro 3 », ouvert le 01/02/2026 ? Ses mouvements '
      + 's’écriront au 512200 depuis le 01/01/2026 (avant, au 512000 du compte principal). Son compte du plan et cette date se figeront à son '
      + 'premier mouvement ou relevé ; son nom, que le client « Banque » lit, reste modifiable. Un relevé de ce compte s’importe ensuite sous lui, dans l’onglet Banque.')
    expect(ceQuiResteModifiable(SECOND, PORTE)).toMatch(/ne changent plus ; son nom, ses dates d’ouverture et de clôture \(elles encadrent ses mouvements, du 04\/03\/2025 au 10\/02\/2026\)/)
    expect(ceQuiResteModifiable(SECOND, VIDE)).toMatch(/^Ce compte ne porte encore ni mouvement ni relevé : tout se corrige/)
    expect(confirmationDeLaModification(SECOND, { ...j.ligne!, libelle: SECOND.libelle, compte: '512100', clos_le: '2026-06-30', ouvert_le: SECOND.ouvert_le, fin_d_identifiant: '4567' }, PORTE))
      .toBe('Corriger la date de clôture du compte « Compte pro 2 » ? Clos le 30/06/2026, il ne reçoit plus de mouvement daté après, et son solde compte pour zéro à la fin de l’exercice.')
  })

  it('les rôles du plan se lisent dans l’ordre du catalogue, la banque d’abord', () => {
    expect(ROLES[0]).toEqual({ role: 'banque', compte: '512000' })
  })
})

describe('MCB6-Q2 : le compte propre ne part ni d’un exercice validé ni d’avant lui', () => {
  const valide2026: ExercicesValidesLus = { etat: 'lus', annees: [2025, 2026] }

  it('la première année ouverte suit le dernier exercice validé, 2026 au plus tôt ; illisibles, aucune', () => {
    expect(premiereAnneeOuverte(AUCUN)).toBe(2026)
    expect(premiereAnneeOuverte({ etat: 'lus', annees: [2024, 2025] })).toBe(2026)
    expect(premiereAnneeOuverte(valide2026)).toBe(2027)
    expect(premiereAnneeOuverte({ etat: 'illisibles', motif: 'coupée' })).toBeNull()
    // La saisie neuve propose cette année-là, que le jugement accepte.
    expect(saisieNeuve([PRINCIPAL, SECOND], ROLES, valide2026).depuis).toBe('2027')
    expect(jugerLaCreation(saisie({ depuis: '2027' }), [PRINCIPAL], ROLES, valide2026).ligne?.compte_propre_depuis).toBe('2027-01-01')
  })

  it('une création depuis un exercice validé, ou d’avant un exercice validé, se refuse avant le clic', () => {
    expect(jugerLaCreation(saisie({ depuis: '2026' }), [PRINCIPAL], ROLES, valide2026).refus).toBe(REFUS_ANNEE_VALIDEE(2026, 2027))
    expect(jugerLaCreation(saisie({ depuis: '2026' }), [PRINCIPAL], ROLES, { etat: 'lus', annees: [2027] }).refus)
      .toBe(REFUS_ANNEE_VALIDEE(2027, 2028))
    expect(REFUS_ANNEE_VALIDEE(2026, 2027)).toMatch(/^L’exercice 2026 du dossier est validé : .*, 2027 au plus tôt/)
    // Le refus de MCB-Q7 passe d'abord : 2025 se refuse pour sa propre raison.
    expect(jugerLaCreation(saisie({ depuis: '2025' }), [PRINCIPAL], ROLES, valide2026).refus).toBe(REFUS_ANNEE_DU_COMPTE_PROPRE)
  })

  it('des exercices validés lus en partie retiennent la date, du côté fermé ; le principal, sans date, se crée', () => {
    const illisibles: ExercicesValidesLus = { etat: 'illisibles', motif: 'lecture incomplète' }
    expect(jugerLaCreation(saisie({}), [PRINCIPAL], ROLES, illisibles).refus).toBe(REFUS_EXERCICES_ILLISIBLES('lecture incomplète'))
    expect(jugerLaCreation(saisie({ libelle: 'Compte principal', ouvertLe: '2024-06-01' }), [], ROLES, illisibles).refus).toBeNull()
  })

  it('la production ne le refuse pas : aucune garde des comptes de l’export ne lit les exercices validés ; le filet préparé, si', () => {
    for (const nom of ['garder_comptes_bancaires', 'garder_compte_principal_present']) {
      expect(derniereDefinitionSql(nom), nom).not.toMatch(/exercices_valides/i)
      expect(definitionsSql(nom, fichiersPrepares()), nom).toEqual([])
    }
    // MCB6Q2-Q1 (A) : le filet, une fonction à part, préparée jusqu'à son collage, puis dans l'export — une seule définition.
    const filet = definitionsSql('garder_compte_propre_hors_des_exercices_valides', [...fichiersDuSchema(), ...fichiersPrepares()])
    expect(filet).toHaveLength(1)
    expect(filet[0].definition).toMatch(/from public\.exercices_valides v where v\.dossier_id = new\.dossier_id/)
  })

  // L'écran refuse avant le clic ce que le filet de la base refuserait, aux mêmes mots, et n'envoie rien qu'il refuserait :
  // chaque saisie d'un compte propre (créé, ou corrigé d'une date d'avant), pour chaque ensemble d'exercices validés de 2024 à
  // 2029, lu en entier. Hors du domaine de l'écran (une année d'avant 2026, MCB-Q7), l'écran refuse pour sa propre raison.
  it('l’écran et le filet de la base refusent les mêmes saisies, aux mêmes mots (MCB6Q2-Q1)', () => {
    const annees = [2024, 2025, 2026, 2027, 2028, 2029]
    let compares = 0
    let refusesEnsemble = 0
    for (let masque = 0; masque < 1 << annees.length; masque++) {
      const validees = annees.filter((_, i) => masque & (1 << i))
      const exercices: ExercicesValidesLus = { etat: 'lus', annees: validees }
      for (const depuis of ['2024', '2025', '2026', '2027', '2028', '2029', '2030']) {
        for (const avantDepuis of [null, '2026-01-01', '2028-01-01', '2030-01-01']) {
          const avant = avantDepuis === null ? null : { ...SECOND, compte_propre_depuis: avantDepuis }
          const j = avant === null
            ? jugerLaCreation(saisie({ depuis }), [PRINCIPAL], ROLES, exercices)
            : jugerLaModification(avant, { ...saisieDuCompte(avant), depuis }, [PRINCIPAL, avant], ROLES, VIDE, exercices)
          const base = refusDesExercicesValides({ principal: false, compte_propre_depuis: `${depuis}-01-01` }, avant, validees)
          if (j.refus === REFUS_ANNEE_DU_COMPTE_PROPRE) continue
          compares++
          if (j.refus === null) expect(base, `${depuis} ${avantDepuis} ${validees}`).toBeNull()
          else if (base !== null) { expect(j.refus).toBe(base.message); refusesEnsemble++ }
          else expect(j.refus, `${depuis} ${avantDepuis} ${validees}`).not.toMatch(/est validé/)
        }
      }
    }
    expect(compares).toBeGreaterThan(1000)
    expect(refusesEnsemble).toBeGreaterThan(300)
    expect(REFUS_ANNEE_VALIDEE(2026, 2027)).toBe(formuler(REFUS_DES_EXERCICES_VALIDES, '2026', '2027').message)
  })

  it('une correction : la date neuve se juge ; la date déjà posée se garde, même sur un exercice validé depuis', () => {
    // Renommer un compte qui tient son 512 depuis 2026, validé depuis : rien ne se refuse.
    expect(jugerLaModification(SECOND, { ...saisieDuCompte(SECOND), libelle: 'Compte pro B' }, [PRINCIPAL, SECOND], ROLES, VIDE, valide2026).refus).toBeNull()
    expect(jugerLaModification(SECOND, { ...saisieDuCompte(SECOND), libelle: 'Compte pro B' }, [PRINCIPAL, SECOND], ROLES, VIDE,
      { etat: 'illisibles', motif: 'coupée' }).refus).toBeNull()
    // La déplacer d'un exercice ouvert vers un validé se refuse ; vers un ouvert, elle passe.
    const ouvert2027 = { ...SECOND, compte_propre_depuis: '2027-01-01' }
    expect(jugerLaModification(ouvert2027, { ...saisieDuCompte(ouvert2027), depuis: '2026' }, [PRINCIPAL, ouvert2027], ROLES, VIDE, valide2026).refus)
      .toBe(REFUS_ANNEE_VALIDEE(2026, 2027))
    expect(jugerLaModification(ouvert2027, { ...saisieDuCompte(ouvert2027), depuis: '2028' }, [PRINCIPAL, ouvert2027], ROLES, VIDE, valide2026).ligne?.compte_propre_depuis)
      .toBe('2028-01-01')
  })
})

describe('MCB6-Q1 : retirer un compte créé par erreur, seulement quand la base l’accepterait', () => {
  // Les DERNIÈRES définitions que la base exécute (l'export), les apostrophes doublées rendues ; une migration préparée qui
  // redéfinirait l'une d'elles changerait ce que la base accepte au collage : le module se relirait alors contre elle.
  const GARDE = derniereDefinitionSql('garder_comptes_bancaires').replace(/''/g, "'")
  const PRINCIPAL_PRESENT = derniereDefinitionSql('garder_compte_principal_present').replace(/''/g, "'")
  const MIGRATION = GARDE + PRINCIPAL_PRESENT

  it('aucune migration préparée ne redéfinit les deux gardes que le retrait redit', () => {
    expect(definitionsSql('garder_comptes_bancaires', fichiersPrepares())).toEqual([])
    expect(definitionsSql('garder_compte_principal_present', fichiersPrepares())).toEqual([])
  })

  it('un compte qui porte un mouvement ou un relevé ne se retire pas, aux mots de la garde', () => {
    const r = retraitDuCompte(SECOND, [PRINCIPAL, SECOND], { ...VIDE, releves: 1 })
    expect(r).toEqual({ offert: false, raison: 'Le compte bancaire « Compte pro 2 » porte des mouvements ou des relevés : il ne se retire pas.' })
    expect(MIGRATION).toContain("'Le compte bancaire « % » porte des mouvements ou des relevés : il ne se retire pas.', old.libelle")
    expect(retraitDuCompte(SECOND, [PRINCIPAL, SECOND], { ...VIDE, mouvements: 1 }).offert).toBe(false)
  })

  // Le scanner : TOUTE clé étrangère vers `comptes_bancaires`, de l'export comme des migrations préparées, est l'une des trois
  // que l'usage compte — sinon la fiche offrirait un retrait que la base refuserait (ou, en cascade, qui emporterait des
  // lignes sans le dire). Une clé neuve fait tomber ce test : l'usage doit la compter, et `retraitDuCompte` la juger.
  it('toute clé étrangère vers un compte bancaire est comptée par l’usage, et retient la suppression sans cascade', () => {
    const relations = relationsDuSchema([...fichiersDuSchema(), ...fichiersPrepares()])
      .filter((r) => r.parent === 'comptes_bancaires')
      .map((r) => `${r.enfant}.${r.colonne} ${r.aLaSuppression}`)
      .sort()
    expect(relations).toEqual([
      'controles_releves_bancaires.compte_bancaire_id bloque', // usage.releves
      'ecritures_brouillon.compte_bancaire_ajoute_id bloque', // usage.soldesDOuverture (BANQUE-NEUF-Q1, la préparée 69, 22/12/2026)
      'ecritures_brouillon.ouverture_compte_bancaire_id bloque', // usage.ouvertures (MCB5g, en production depuis le 27/11/2026)
      'lignes_bancaires.compte_bancaire_id bloque', // usage.mouvements
    ])
    // Chacune des quatre retient le retrait, à elle seule.
    for (const u of [{ mouvements: 1 }, { releves: 1 }, { ouvertures: 1 }, { soldesDOuverture: 1 }]) {
      expect(retraitDuCompte(SECOND, [PRINCIPAL, SECOND], { ...VIDE, ...u }).offert, JSON.stringify(u)).toBe(false)
    }
  })

  it('le solde d’ouverture d’un compte ajouté le retient (la préparée 69) : sa clé, sans cascade, et la sauvegarde la dit bloquante', () => {
    expect(retraitDuCompte(SECOND, [PRINCIPAL, SECOND], { ...VIDE, soldesDOuverture: 2 })).toEqual({ offert: false, raison: RAISON_SOLDE_D_OUVERTURE('Compte pro 2') })
    // Après l'ouverture éclatée, dans l'ordre où la base juge (les deux clés, à la fin de l'instruction) ; avant le principal présent.
    expect(retraitDuCompte(SECOND, [PRINCIPAL, SECOND], { ...VIDE, ouvertures: 1, soldesDOuverture: 1 })).toEqual({ offert: false, raison: RAISON_OUVERTURE_ECLATEE('Compte pro 2') })
    expect(retraitDuCompte(PRINCIPAL, [PRINCIPAL, SECOND], { ...VIDE, soldesDOuverture: 1 })).toEqual({ offert: false, raison: RAISON_SOLDE_D_OUVERTURE('Compte principal') })
    const p69 = readFileSync('supabase/preparees/20261222100000_solde_d_ouverture_d_un_compte_ajoute.sql', 'utf8')
    expect(p69).toContain('constraint ecritures_brouillon_compte_bancaire_ajoute references public.comptes_bancaires (id);')
    expect(readFileSync('src/lib/sauvegarde.ts', 'utf8'))
      .toContain("{ enfant: 'ecritures_brouillon', parent: 'comptes_bancaires', colonne: 'compte_bancaire_ajoute_id', aLaSuppression: 'bloque' }")
  })

  it('une écriture qui éclate l’ouverture vers lui le retient : sa clé, sans cascade, et la sauvegarde la dit bloquante', () => {
    expect(retraitDuCompte(SECOND, [PRINCIPAL, SECOND], { ...VIDE, ouvertures: 2 })).toEqual({ offert: false, raison: RAISON_OUVERTURE_ECLATEE('Compte pro 2') })
    const mcb5g = readFileSync('supabase/schema/20261127055700_ouverture_eclatee_par_compte.sql', 'utf8')
    expect(mcb5g).toContain('constraint ecritures_brouillon_ouverture_compte_bancaire references public.comptes_bancaires (id);')
    expect(readFileSync('src/lib/sauvegarde.ts', 'utf8'))
      .toContain("{ enfant: 'ecritures_brouillon', parent: 'comptes_bancaires', colonne: 'ouverture_compte_bancaire_id', aLaSuppression: 'bloque' }")
  })

  it('le principal ne part pas tant qu’un autre compte existe, aux mots de la contrainte différée ; seul, il part', () => {
    const r = retraitDuCompte(PRINCIPAL, [PRINCIPAL, SECOND], VIDE)
    expect(r).toEqual({ offert: false, raison: 'Un dossier qui tient un compte bancaire tient son compte principal : le premier créé, qui suit le compte de banque du plan.' })
    expect(MIGRATION).toContain(`'${r.offert ? '' : r.raison}'`)
    const seul = retraitDuCompte(PRINCIPAL, [PRINCIPAL], VIDE)
    expect(seul.offert && seul.confirmation).toBe('Retirer le compte bancaire « Compte principal » ? Il ne porte ni mouvement ni relevé ; son '
      + 'nom, ses dates et la fin de son identifiant disparaissent avec lui, et ce retrait ne se défait pas. Le dossier ne tiendra plus '
      + 'aucun compte : le premier relevé importé recréera un compte principal.')
  })

  it('un autre compte vierge se retire, et la confirmation le nomme avec son compte du plan', () => {
    const r = retraitDuCompte(SECOND, [PRINCIPAL, SECOND], VIDE)
    expect(r.offert && r.confirmation).toMatch(/^Retirer le compte bancaire « Compte pro 2 » \? .* Son compte du plan, le 512100, redevient libre\.$/)
    // La garde ne juge, à la suppression, que les mouvements et les relevés : rien d'autre ne retient un compte vierge.
    const corps = GARDE.slice(GARDE.indexOf("if tg_op = 'DELETE' then"), GARDE.indexOf('return old;\n  end if;'))
    expect(corps.length).toBeGreaterThan(100)
    expect(corps.match(/exists \(select 1 from public\.\w+/g)).toEqual([
      'exists (select 1 from public.dossiers', 'exists (select 1 from public.lignes_bancaires', 'exists (select 1 from public.controles_releves_bancaires',
    ])
  })
})

describe('MCBR2-Q1 : le solde du 31 décembre d’un exercice validé, dans aucun compte, dit avant le clic', () => {
  const valide2025: ExercicesValidesLus = { etat: 'lus', annees: [2024, 2025] }
  const ligne = (o: Partial<SaisieDeLaFiche>) => {
    const l = jugerLaCreation(saisie({ ouvertLe: '2025-06-01', ...o }), [PRINCIPAL], ROLES, valide2025).ligne
    if (l === null) throw new Error('la saisie devait partir')
    return l
  }

  it('ouvert au plus tard le 31/12 du dernier exercice validé, son 512 propre au lendemain : l’avertissement nomme tout', () => {
    expect(avertissementDuSoldeHorsDesComptes(ligne({}), valide2025)).toBe('Ce compte est ouvert le 01/06/2025, avant la fin de '
      + 'l’exercice 2025, déjà validé, et tient son 512200 dès le 01/01/2026 : son solde du 31/12/2025 n’est dans aucun compte, '
      + 'l’exercice 2025 s’étant validé sans lui. L’exercice 2026 ne se validera que si ce solde était nul — son relevé du '
      + '31/12/2025 le dira.')
    // La borne : ouvert le 31 décembre même, encore dit ; le 1er janvier suivant, rien.
    expect(avertissementDuSoldeHorsDesComptes(ligne({ ouvertLe: '2025-12-31' }), valide2025)).not.toBeNull()
    expect(avertissementDuSoldeHorsDesComptes(ligne({ ouvertLe: '2026-01-01' }), valide2025)).toBeNull()
    // Ce n'est pas un refus : la saisie part.
    expect(jugerLaCreation(saisie({ ouvertLe: '2025-06-01' }), [PRINCIPAL], ROLES, valide2025).refus).toBeNull()
  })

  it('muet : un 512 propre plus tard, un compte clos au plus tard ce 31/12, le principal, aucun exercice validé, des exercices illisibles', () => {
    expect(avertissementDuSoldeHorsDesComptes(ligne({ depuis: '2027' }), valide2025)).toBeNull()
    expect(avertissementDuSoldeHorsDesComptes(ligne({ closLe: '2025-12-31' }), valide2025)).toBeNull()
    expect(avertissementDuSoldeHorsDesComptes(ligne({ closLe: '2026-01-15' }), valide2025)).not.toBeNull()
    const principal = jugerLaCreation({ ...saisieNeuve([], ROLES, valide2025), ouvertLe: '2024-06-01' }, [], ROLES, valide2025).ligne
    expect(principal).not.toBeNull()
    if (principal) expect(avertissementDuSoldeHorsDesComptes(principal, valide2025)).toBeNull()
    expect(avertissementDuSoldeHorsDesComptes(ligne({}), AUCUN)).toBeNull()
    expect(avertissementDuSoldeHorsDesComptes(ligne({}), { etat: 'illisibles', motif: 'coupée' })).toBeNull()
    // Une ouverture non datée (un compte d'avant MCB4-Q2, corrigé) ne se juge pas.
    expect(avertissementDuSoldeHorsDesComptes({ ...ligne({}), ouvert_le: null }, valide2025)).toBeNull()
  })

  it('à la correction aussi : le compte tel qu’il part ; le dernier exercice validé seul compte', () => {
    const j = jugerLaModification(SECOND, { ...saisieDuCompte(SECOND), libelle: 'Autre nom' }, [PRINCIPAL, SECOND], ROLES, PORTE, valide2025)
    expect(j.refus).toBeNull()
    if (j.ligne === null) throw new Error('la correction devait partir')
    expect(avertissementDuSoldeHorsDesComptes(j.ligne, valide2025)).toMatch(/^Ce compte est ouvert le 01\/03\/2025/)
    expect(avertissementDuSoldeHorsDesComptes(j.ligne, { etat: 'lus', annees: [2024] })).toBeNull()
  })
})

describe('la règle du compte propre, dite par la carte (ses deux conditions)', () => {
  it('dit 2026 au plus tôt ET après le dernier exercice validé, et l’année de ce dossier seulement quand ses exercices la repoussent', () => {
    const sans = regleDuComptePropreDite(null)
    expect(sans).toContain(`1er janvier ${PREMIERE_ANNEE_DU_COMPTE_PROPRE} au plus tôt`)
    expect(sans).toContain('après le dernier exercice validé du dossier')
    expect(sans).not.toContain('Pour ce dossier')
    expect(regleDuComptePropreDite({ etat: 'lus', annees: [] })).toBe(sans)
    expect(regleDuComptePropreDite({ etat: 'illisibles', motif: 'x' })).toBe(sans)
    expect(regleDuComptePropreDite({ etat: 'lus', annees: [2025, 2026] })).toBe(`${sans} Pour ce dossier : le 1er janvier 2027 au plus tôt.`)
  })
})

// COMPTEPROPRE-Q1 (A), tranchée le 27/12/2026 : ce que le choix du 512 propre emporte, dit avant « Créer le compte ».
describe('COMPTEPROPRE-Q1 : l’avis du 512 propre à la création', () => {
  const NEUF = { libelle: 'Compte pro 3', principal: false, compte: '512200', compte_propre_depuis: '2027-01-01', ouvert_le: '2026-05-01', clos_le: null, fin_d_identifiant: null }

  it('le drapeau est levé : COMPTEPROPRE-Q1 (A), tranchée par le cabinet le 27/12/2026', () => {
    expect(AVIS_DU_512_PROPRE_A_LA_CREATION_PREVU).toBe(true)
  })

  it('une saisie jugée : son compte, son 1er janvier, et le 512 du principal avant ; figé après le premier mouvement ou relevé', () => {
    expect(avisDu512PropreALaCreation(NEUF, '512000')).toBe('Choisissez maintenant le compte du plan et l’année : après le premier '
      + 'mouvement ou relevé de ce compte, ils ne se changeront plus. Ses mouvements s’écriront au 512200 à partir du 01/01/2027, et au '
      + '512000 du compte principal avant.')
  })

  it('une saisie qui ne se juge pas encore se dit sans compte ni date', () => {
    expect(avisDu512PropreALaCreation(null, '512000')).toBe('Choisissez maintenant le compte du plan et l’année : après le premier '
      + 'mouvement ou relevé de ce compte, ils ne se changeront plus. Ses mouvements s’écriront à son propre compte du plan à partir '
      + 'du 1er janvier de l’année choisie, et au 512000 du compte principal avant.')
  })

  it('le compte de banque du plan est celui du dossier, jamais un 512000 en dur', () => {
    expect(avisDu512PropreALaCreation(NEUF, '512500')).toContain('au 512500 du compte principal avant')
  })
})
