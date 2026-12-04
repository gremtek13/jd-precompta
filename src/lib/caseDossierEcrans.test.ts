import { describe, expect, it } from 'vitest'
import {
  accesCreeDansLaListe, CASE_DOSSIER_PREVUE, caseDossierDuRendu, colonnesAvecLaCaseDossier, dossierNonCocheALaCreation,
  doublonDuRendu, auteurDuDepot, raisonSansLeSalarie, REFUS_SANS_AUTEUR_AU_DEPOT, REFUS_SANS_LA_CASE_DOSSIER, REFUS_SANS_PROFIL,
  refusDuClicSurLaCaseDossier, refusDuProfil, profilExigeALaCreation,
} from './caseDossier'
import {
  AUCUN_DROIT, ceQueDitLaCaseDossier, definitionDe, demandeDeChangement, demandeDeChangementSelonLaForme, DOMAINES,
  domainesSelonLaCaseDossier, domainesSelonLesMigrations, droitsDeLaLigne, droitsParDossier, formeDeChangerDroitsAcces,
  formeDeChangerDroitsAccesSelon, refusDeLaCaseDossierDansLAcces, type DroitsAcces,
} from './droitsAcces'
import { MODULE_DE_LA_CASE, MODULE_DES_CASES_PREPAREES, moduleDeLaCase, modulesDesCasesSelon } from './modulesDuCabinet'
import { droitsDeLaTraceSelon } from './traceDesDroitsVue'
import { avecLaCaseDossierALaRestauration, contenuALaRestauration } from './sauvegarde'

// B6b, LES ÉCRANS DE LA CASE « DOSSIER » (conception 61, § 3 et § 6) : tout derrière `CASE_DOSSIER_PREVUE`. Baissé, rien ne
// change au caractère près (les sept cases, la forme à huit, les colonnes d'hier, la sauvegarde telle quelle) ; levé, chaque
// fonction est jouée ici par son paramètre, état par état.

const droits = (d: Partial<DroitsAcces>): DroitsAcces => ({ ...AUCUN_DROIT, ...d })

describe('le drapeau baissé : rien ne change', () => {
  it('est baissé tant que la migration n’est pas collée', () => {
    expect(CASE_DOSSIER_PREVUE).toBe(false)
  })

  it('les cases, leur module, la forme de `changer_droits_acces` et les colonnes lues sont celles d’hier', () => {
    expect(DOMAINES.map((d) => d.domaine)).toEqual(domainesSelonLesMigrations(true, true).map((d) => d.domaine))
    expect(DOMAINES.some((d) => d.domaine === 'dossier')).toBe(false)
    expect(Object.keys(MODULE_DE_LA_CASE)).not.toContain('dossier')
    expect(MODULE_DES_CASES_PREPAREES).toEqual({ dossier: 'socle' })
    expect(formeDeChangerDroitsAccesSelon(true, true, false)).toBe(formeDeChangerDroitsAcces(true, true))
    expect(demandeDeChangement('m1', 'banque', true)).not.toHaveProperty('p_dossier')
    expect(colonnesAvecLaCaseDossier('dossier_id, droit_ventes', false)).toBe('dossier_id, droit_ventes')
    expect(droitsDeLaTraceSelon(false)).not.toContain('dossier')
    // La garde redite se tait : ni la colonne ni la garde n'existent en base.
    expect(refusDeLaCaseDossierDansLAcces(droits({}), 'banque', true, false)).toBeNull()
  })

  it('la sauvegarde restaure telle quelle : aucune clé de plus', () => {
    const contenu = { memberships: [{ id: 'm1', droit_banque: true }], documents_divers: [{ id: 'doc1' }] }
    expect(avecLaCaseDossierALaRestauration(contenu, false)).toBe(contenu)
    expect(contenuALaRestauration(contenu, false)).toEqual(contenu)
  })
})

describe('le drapeau levé : la neuvième case', () => {
  it('« Dossier » entre en dernière case, au socle, et quitte les préparées', () => {
    const avec = domainesSelonLaCaseDossier(true, true, true).map((d) => d.domaine)
    expect(avec).toEqual([...domainesSelonLesMigrations(true, true).map((d) => d.domaine), 'dossier'])
    // Sans les trois cases de B1 en base, la forme à neuf n'existe pas : aucune case « Dossier ».
    expect(domainesSelonLaCaseDossier(true, false, true).map((d) => d.domaine)).not.toContain('dossier')
    expect(definitionDe('dossier')).toMatchObject({ colonne: 'droit_dossier', libelle: 'Dossier' })
    const { declarees, preparees } = modulesDesCasesSelon(true)
    expect(declarees.dossier).toBe('socle')
    expect(preparees).toEqual({})
    expect(Object.keys(declarees)).toHaveLength(8)
    expect(moduleDeLaCase('dossier')).toBe('socle')
    expect(droitsDeLaTraceSelon(true)).toContain('dossier')
  })

  it('la forme à neuf envoie `p_dossier` toujours, nul hors de la case cliquée', () => {
    expect(formeDeChangerDroitsAccesSelon(true, true, true)).toBe(9)
    expect(formeDeChangerDroitsAccesSelon(true, false, true)).not.toBe(9)
    expect(demandeDeChangementSelonLaForme(9, 'm1', 'dossier', true)).toEqual({
      p_membership_id: 'm1', p_ventes: null, p_banque: null, p_caisse: null, p_comptes: null,
      p_achats: null, p_frais: null, p_documents: null, p_dossier: true,
    })
    expect(demandeDeChangementSelonLaForme(9, 'm1', 'banque', false)).toMatchObject({ p_banque: false, p_dossier: null })
    expect(demandeDeChangementSelonLaForme(8, 'm1', 'banque', false)).not.toHaveProperty('p_dossier')
  })

  it('la colonne se lit : seul « vrai » accorde, et deux lignes d’un dossier ne s’additionnent pas', () => {
    expect(colonnesAvecLaCaseDossier('dossier_id, droit_ventes', true)).toBe('dossier_id, droit_ventes, droit_dossier')
    expect(droitsDeLaLigne({ droit_dossier: true }).dossier).toBe(true)
    for (const v of [undefined, null, 'true', 1]) expect(droitsDeLaLigne({ droit_dossier: v }).dossier, String(v)).toBe(false)
    expect(droitsParDossier([
      { dossier_id: 'd1', droit_dossier: true }, { dossier_id: 'd1', droit_dossier: false },
    ]).d1.dossier).toBe(false)
  })

  it('la garde redite avant le clic : « Banque », « Caisse », « Achats » supposent « Dossier »', () => {
    for (const c of ['banque', 'caisse', 'achats'] as const) {
      expect(refusDuClicSurLaCaseDossier(droits({}), c, true), c).toBe(REFUS_SANS_LA_CASE_DOSSIER)
      expect(refusDuClicSurLaCaseDossier(droits({ dossier: true }), c, true), c).toBeNull()
      expect(refusDuClicSurLaCaseDossier(droits({ dossier: true, [c]: true }), 'dossier', false), c).toBe(REFUS_SANS_LA_CASE_DOSSIER)
      // Décocher l'une d'elles sur un accès qui les porte sans « Dossier » (une restauration) n'ajoute rien : la garde passe.
      expect(refusDuClicSurLaCaseDossier(droits({ [c]: true }), c, false), c).toBeNull()
      expect(refusDeLaCaseDossierDansLAcces(droits({}), c, true, true), c).toBe(REFUS_SANS_LA_CASE_DOSSIER)
    }
    for (const c of ['ventes', 'comptes', 'frais', 'documents'] as const) {
      expect(refusDuClicSurLaCaseDossier(droits({}), c, true), c).toBeNull()
    }
    expect(refusDuClicSurLaCaseDossier(droits({ dossier: true, ventes: true }), 'dossier', false)).toBeNull()
    expect(refusDuClicSurLaCaseDossier(droits({}), 'dossier', true)).toBeNull()
  })

  it('la phrase de la case nomme ce que la garde refuse et la question de la création', () => {
    const phrase = ceQueDitLaCaseDossier()
    for (const mot of ['« Dossier »', '« Banque »', '« Caisse »', '« Achats »', 'dirigeant', 'salarié']) expect(phrase).toContain(mot)
  })

  it('la sauvegarde d’avant la case : l’accès la reçoit vraie, le document un déposant nul ; une ligne qui les porte, telle quelle', () => {
    const contenu = {
      memberships: [{ id: 'm1', droit_banque: true }, { id: 'm2', droit_dossier: false }],
      documents_divers: [{ id: 'doc1' }, { id: 'doc2', deposant: 'u2' }],
      pieces: [{ id: 'p1' }],
    }
    const restaure = avecLaCaseDossierALaRestauration(contenu, true)
    expect(restaure.memberships).toEqual([{ id: 'm1', droit_banque: true, droit_dossier: true }, { id: 'm2', droit_dossier: false }])
    expect(restaure.documents_divers).toEqual([{ id: 'doc1', deposant: null }, { id: 'doc2', deposant: 'u2' }])
    expect(restaure.pieces).toBe(contenu.pieces)
    // Pure : la sauvegarde reçue n'est pas touchée.
    expect(contenu.memberships[0]).not.toHaveProperty('droit_dossier')
    expect(contenuALaRestauration(contenu, true).memberships).toEqual(restaure.memberships)
  })
})

describe('la création d’un accès : « Pour qui est cet accès ? » (B6-Q3 (A))', () => {
  it('aucune réponse d’office ; le salarié ne s’offre pas tant que les lectures ne sont pas resserrées', () => {
    expect(refusDuProfil(null, false)).toBe(REFUS_SANS_PROFIL)
    expect(refusDuProfil(null, true)).toBe(REFUS_SANS_PROFIL)
    expect(refusDuProfil('dirigeant', false)).toBeNull()
    expect(refusDuProfil('salarie', false)).toBe(raisonSansLeSalarie(false))
    expect(raisonSansLeSalarie(false)).toMatch(/dirigeant/)
    expect(refusDuProfil('salarie', true)).toBeNull()
    expect(raisonSansLeSalarie(true)).toBeNull()
  })

  // Relecture adverse du 04/12/2026 : le profil n'est exigé que là où la question s'affiche — ses quatre états.
  it('le profil n’est exigé que si « Dossier » est prévue ET les trois cases ouvertes', () => {
    expect(profilExigeALaCreation(false, false)).toBe(false)
    expect(profilExigeALaCreation(false, true)).toBe(false)
    expect(profilExigeALaCreation(true, false)).toBe(false)
    expect(profilExigeALaCreation(true, true)).toBe(true)
  })

  it('l’accès créé se retrouve seul, à son adresse sans ses blancs, dans une liste lue en entier', () => {
    const lignes = [{ id: 'a', email: 'x@exemple.fr' }, { id: 'b', email: 'y@exemple.fr' }]
    expect(accesCreeDansLaListe(lignes, true, ' x@exemple.fr ')).toEqual({ id: 'a' })
    expect(accesCreeDansLaListe(lignes, false, 'x@exemple.fr')).toHaveProperty('raison')
    expect(accesCreeDansLaListe(lignes, true, 'z@exemple.fr')).toHaveProperty('raison')
    expect(accesCreeDansLaListe([...lignes, { id: 'c', email: 'x@exemple.fr' }], true, 'x@exemple.fr')).toHaveProperty('raison')
    expect(dossierNonCocheALaCreation('x@exemple.fr', 'refus')).toContain('cochez-la')
  })
})

describe('les rendus jugés côté fermé', () => {
  it('la case lue dans les droits de la session : un booléen seul', () => {
    expect(caseDossierDuRendu({ ventes: false, dossier: true }, null)).toEqual({ etat: 'lue', dossier: true })
    expect(caseDossierDuRendu({ dossier: false }, null)).toEqual({ etat: 'lue', dossier: false })
    expect(caseDossierDuRendu({ dossier: true }, { message: 'non' }).etat).toBe('illisible')
    for (const rendu of [null, true, [], { dossier: 'true' }, { ventes: true }]) {
      expect(caseDossierDuRendu(rendu, null).etat, JSON.stringify(rendu)).toBe('illisible')
    }
  })

  it('le doublon : un booléen seul, jamais « pas de doublon » d’un rendu illisible', () => {
    expect(doublonDuRendu(false, null)).toEqual({ doublon: false })
    expect(doublonDuRendu(true, null)).toEqual({ doublon: true })
    expect(doublonDuRendu(null, null)).toHaveProperty('erreur')
    expect(doublonDuRendu(false, { message: 'permission denied' })).toHaveProperty('erreur')
  })

  it('l’auteur du dépôt : le compte de la session, exigé', () => {
    expect(auteurDuDepot('u1')).toEqual({ auteur: 'u1' })
    for (const v of [null, undefined, '']) expect(auteurDuDepot(v)).toEqual({ refus: REFUS_SANS_AUTEUR_AU_DEPOT })
  })
})
