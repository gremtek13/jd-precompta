import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  confirmationDuSoldeDOuverture, dateDOuvertureFigee, etatDitDuSoldeDOuverture, gesteDuSoldeDOuverture, retenuesDesSoldesDOuverture,
  soldesDOuvertureDesComptes,
  REFUS_DE_LA_GARDE_DU_SOLDE, REFUS_DU_CLIC, REFUS_DU_SOLDE_D_OUVERTURE, SOLDE_D_OUVERTURE_PREVU, argumentsDuSoldeDOuverture,
  etatDuSoldeDOuverture, libelleDuSoldeDOuverture, ouvertureDuComptePorteeParLeGeste, retenueALaValidation, soldeDOuvertureAttendu,
  type CompteDuSoldeDOuverture, type EntreesDuSoldeDOuverture, type LigneEcriteDuSoldeDOuverture, type ReleveDuSoldeDOuverture,
} from './soldeDOuvertureDUnCompteAjoute'
import { contientSql, definitionsSql } from '../test/schema'

// LE SOLDE D'OUVERTURE D'UN COMPTE BANCAIRE AJOUTÉ (BANQUE-NEUF-Q1 (A), conception 72) : le module confronté au texte de la
// préparée n° 69 (ses refus, dans l'ordre de chaque fonction, et ses mots), puis rejoué sur les cas de son essai
// (supabase/essais/soldeDOuvertureDUnCompteAjoute.sql) — les mêmes comptes, le même relevé, les mêmes lignes et les mêmes refus,
// chaque message de l'essai cherché dans son texte.

// Préparée sous 20261222100000, collée le 29/12/2026 (349) sous la version de sa ligne d'historique, 20261224200000.
const NOM = '20261222100000_solde_d_ouverture_d_un_compte_ajoute.sql'
const RANGEE = '20261224200000_solde_d_ouverture_d_un_compte_ajoute.sql'
const DANS_LE_SCHEMA = readdirSync('supabase/schema').includes(RANGEE)
const MIGRATION = readFileSync(DANS_LE_SCHEMA ? `supabase/schema/${RANGEE}` : `supabase/preparees/${NOM}`, 'utf8')
const ESSAI = readFileSync('supabase/essais/soldeDOuvertureDUnCompteAjoute.sql', 'utf8')
const enSql = (texte: string) => texte.replace(/'/g, "''")
const corps = (nom: string) => {
  const [d] = definitionsSql(nom, [{ chemin: NOM, texte: MIGRATION }])
  if (!d) throw new Error(`${nom} introuvable dans la préparée`)
  return d.definition
}

/** Chaque refus, dans l'ordre, dans le corps de sa fonction : ses morceaux autour des `%`, puis son code dans les 900 caractères. */
function dansLOrdre(texte: string, refus: readonly { cle: string; code: string; modele: string }[]) {
  let position = 0
  for (const r of refus) {
    const morceaux = enSql(r.modele).split('%')
    const debut = texte.indexOf(morceaux[0], position)
    expect(debut, r.cle).toBeGreaterThan(-1)
    for (const m of morceaux) expect(texte.slice(debut).includes(m), r.cle).toBe(true)
    expect(texte.slice(debut, debut + 900), r.cle).toContain(`errcode = '${r.code}'`)
    position = debut
  }
}

const S: CompteDuSoldeDOuverture = {
  id: 's', libelle: 'ESSAI BANQUENEUF SECOND', principal: false, compte: '512200', compte_propre_depuis: '2026-01-01', ouvert_le: '2026-03-15',
}
const RELEVE: ReleveDuSoldeDOuverture = { compte_bancaire_id: 's', solde_initial: 1250, periode_debut: '2026-03-15', coherent: true }
const entrees = (o: Omit<Partial<EntreesDuSoldeDOuverture>, 'compte'> & { compte?: Partial<CompteDuSoldeDOuverture> } = {}): EntreesDuSoldeDOuverture => ({
  modeComptable: 'tresorerie', anneesValidees: [2025], datesDeLaReprise: [], releves: [RELEVE], compteDeLaBanque: '512000',
  compteDeLExploitant: '108000', ...o, compte: { ...S, ...o.compte },
})
const LIB = "Solde d'ouverture du 512200 au 15/03/2026"
const message = (e: EntreesDuSoldeDOuverture) => {
  const r = soldeDOuvertureAttendu(e)
  return r.etat === 'refus' ? r.refus.message : r.etat
}
const lignes = (e: EntreesDuSoldeDOuverture) => {
  const r = soldeDOuvertureAttendu(e)
  return r.etat === 'lignes' ? r.lignes.map((l) => `${l.compte}:${l.sens}:${l.centimes}:${l.libelle}`).join(' | ') : r.etat
}

describe('le solde d’ouverture, au texte de la préparée 69', () => {
  it('chaque refus, son code et ses mots, dans l’ordre de chaque fonction', () => {
    dansLOrdre(corps('solde_d_ouverture_attendu'), REFUS_DU_SOLDE_D_OUVERTURE)
    dansLOrdre(corps('ecrire_solde_d_ouverture'), REFUS_DU_CLIC)
    dansLOrdre(corps('garder_ecriture_solde_d_ouverture'), REFUS_DE_LA_GARDE_DU_SOLDE)
    // Le clic recompose par la fonction de l'attendu, entre ses refus propres et la conformité.
    const clic = corps('ecrire_solde_d_ouverture')
    expect(clic.indexOf('public.solde_d_ouverture_attendu(p_dossier_id, p_compte_bancaire_id)'))
      .toBeGreaterThan(clic.indexOf(enSql(REFUS_DU_CLIC[3].modele.split('%')[1])))
    expect(clic.indexOf('public.solde_d_ouverture_attendu(p_dossier_id, p_compte_bancaire_id)'))
      .toBeLessThan(clic.indexOf(enSql(REFUS_DU_CLIC[4].modele.split('%')[0])))
  })

  it('le libellé, le 512 du jour et le compte de l’exploitant sont ceux de la base', () => {
    expect(MIGRATION).toContain("format('Solde d''ouverture du %s au %s', v_compte.compte, to_char(v_compte.ouvert_le, 'DD/MM/YYYY'))")
    expect(MIGRATION).toContain("when v_compte.ouvert_le < v_compte.compte_propre_depuis then public.compte_du_role(p_dossier_id, 'banque')")
    expect(MIGRATION).toContain("v_exploitant := public.compte_du_role(p_dossier_id, 'exploitant');")
    expect(MIGRATION).toContain('and r.periode_debut = v_compte.ouvert_le and r.coherent;')
    expect(libelleDuSoldeDOuverture('512200', '2026-03-15')).toBe(LIB)
  })

  it('INV2, LIA2 et AFF2 acceptent la colonne et posent leur paire au nom et au texte de la 69', () => {
    for (const [fichier, nom, colonne] of [
      ['20261112190000_operations_d_inventaire.sql', 'inventaire', 'operation_inventaire_id'],
      ['20261112200000_stocks_de_cloture.sql', 'stock', 'stock_de_cloture_id'],
      ['20261112233000_affectation_du_resultat.sql', 'affectation', 'affectation_id'],
    ] as const) {
      const soeur = readFileSync(`supabase/preparees/${fichier}`, 'utf8')
      const paire = `alter table public.ecritures_brouillon add constraint ecritures_brouillon_${nom}_hors_du_solde_d_ouverture '\n      || 'check (${colonne} is null or compte_bancaire_ajoute_id is null)'`
      expect(contientSql(MIGRATION, paire), `${nom} dans la 69`).toBe(true)
      expect(contientSql(soeur, paire), fichier).toBe(true)
      expect(soeur, fichier).toMatch(/a\.attname not in \([^)]*'compte_bancaire_ajoute_id'/)
    }
  })

  it('le banc des préparées la porte, son retour et ses essais nommés, avant le talon de la chaîne', () => {
    const tableau = JSON.parse(readFileSync('outils/preparees/tableau.json', 'utf8')) as {
      ordre_de_la_chaine: string[]; preparees: { no: string; fichier: string; retour: string; apres: string[]; essais: string[] }[]
    }
    const entree = tableau.preparees.find((p) => p.no === '69')
    if (DANS_LE_SCHEMA) { expect(entree).toBeUndefined(); return }
    expect(entree).toMatchObject({ fichier: NOM, retour: '20261222100100_retour_solde_d_ouverture_d_un_compte_ajoute.sql', apres: [] })
    expect(entree?.essais).toEqual(['soldeDOuvertureDUnCompteAjoute', 'accesAvantLesGardes', 'ecrituresDesSorties', 'sortiesDImmobilisations', 'ecrituresLibres', 'reglerLePlanDuDossier', 'ecrituresVentesFacturees'])
    const chaine = tableau.ordre_de_la_chaine
    expect(chaine.at(-1)).toBe('20')
    expect(chaine.indexOf('69')).toBeGreaterThan(-1)
    expect(chaine.indexOf('69')).toBeLessThan(chaine.indexOf('20'))
  })

  it('le drapeau ne se lève qu’avec la migration dans l’export', () => {
    expect(SOLDE_D_OUVERTURE_PREVU).toBe(DANS_LE_SCHEMA)
    expect(readdirSync('supabase/preparees').includes(NOM)).toBe(!DANS_LE_SCHEMA)
  })
})

describe('le solde attendu, sur les cas de l’essai', () => {
  it('10 à 15 : les lignes', () => {
    expect(lignes(entrees())).toBe(`512200:debit:125000:${LIB} | 108000:credit:125000:${LIB}`)
    expect(lignes(entrees({ releves: [{ ...RELEVE, solde_initial: -300 }] }))).toBe(`512200:credit:30000:${LIB} | 108000:debit:30000:${LIB}`)
    expect(lignes(entrees({ compte: { compte_propre_depuis: '2027-01-01' } }))).toBe(`512000:debit:125000:${LIB} | 108000:credit:125000:${LIB}`)
    expect(lignes(entrees({ releves: [{ ...RELEVE, solde_initial: 0 }] }))).toBe('rien')
    expect(lignes(entrees({ releves: [RELEVE, { ...RELEVE }] }))).toBe(`512200:debit:125000:${LIB} | 108000:credit:125000:${LIB}`)
    expect(lignes(entrees({ anneesValidees: [], datesDeLaReprise: ['2026-01-01'] }))).toBe(`512200:debit:125000:${LIB} | 108000:credit:125000:${LIB}`)
    for (const texte of [`512200:debit:125000:' || lib || ' | 108000:credit:125000:' || lib`, `512200:credit:30000:' || lib || ' | 108000:debit:30000:' || lib`,
      `512000:debit:125000:' || lib || ' | 108000:credit:125000:' || lib`]) expect(ESSAI).toContain(texte)
    expect(ESSAI).toContain(`lib constant text := '${enSql(LIB)}';`)
  })

  it('20 à 27 : les refus, aux mots de l’essai', () => {
    const cas: [EntreesDuSoldeDOuverture, string][] = [
      [entrees({ compte: { principal: true, compte: null, compte_propre_depuis: null } }), "Le compte principal suit le compte de banque du plan : son solde d'ouverture est l'ouverture du dossier (la balance reprise, ou les soldes reportés)."],
      [entrees({ modeComptable: 'engagement' }), "Le solde d'ouverture d'un compte ajouté ne s'écrit, pour l'instant, que dans un dossier tenu en trésorerie."],
      [entrees({ compte: { ouvert_le: null } }), "Le compte bancaire « ESSAI BANQUENEUF SECOND » ne dit pas sa date d'ouverture : la dire dans sa fiche, le jour où il entre au dossier, avant d'écrire son solde d'ouverture."],
      [entrees({ compte: { ouvert_le: '2025-06-01' } }), "L'exercice 2025 est validé : le compte bancaire « ESSAI BANQUENEUF SECOND », ouvert le 01/06/2025, y est tenu, et son solde d'ouverture ne s'y écrit plus ; s'il n'entre au dossier qu'après, dire ce jour dans sa fiche."],
      [entrees({ compte: { ouvert_le: '2026-01-01' }, anneesValidees: [], datesDeLaReprise: ['2026-01-01'], releves: [{ ...RELEVE, periode_debut: '2026-01-01' }] }),
        'Le compte bancaire « ESSAI BANQUENEUF SECOND » est ouvert le 01/01/2026, au plus tard le jour de la balance reprise (01/01/2026) : son solde est celui de la reprise.'],
      [entrees({ releves: [{ ...RELEVE, periode_debut: '2026-03-16' }] }), "Aucun relevé contrôlé du compte bancaire « ESSAI BANQUENEUF SECOND » qui boucle ne commence le 15/03/2026, sa date d'ouverture : importer ce relevé, ou dire dans sa fiche le jour où commence son premier relevé, avant d'écrire son solde d'ouverture."],
      [entrees({ releves: [{ ...RELEVE, coherent: false }] }), "Aucun relevé contrôlé du compte bancaire « ESSAI BANQUENEUF SECOND » qui boucle ne commence le 15/03/2026, sa date d'ouverture : importer ce relevé, ou dire dans sa fiche le jour où commence son premier relevé, avant d'écrire son solde d'ouverture."],
      [entrees({ releves: [RELEVE, { ...RELEVE, solde_initial: 1300 }] }), "Les relevés du compte bancaire « ESSAI BANQUENEUF SECOND » qui commencent le 15/03/2026 disent des soldes d'ouverture différents : l'un d'eux ne dit pas le bon, et son solde d'ouverture ne s'écrit pas."],
    ]
    for (const [e, attendu] of cas) {
      expect(message(e)).toBe(attendu)
      expect(ESSAI).toContain(enSql(attendu))
    }
    // Un exercice figé par un exercice validé plus tard : les mots de `exercice_fige`.
    expect(message(entrees({ anneesValidees: [2026], compte: { ouvert_le: '2025-06-01' } })))
      .toMatch(/^L'exercice 2025 est figé par la validation de l'exercice 2026 : /)
    // Un relevé d'un autre compte ne compte pas.
    expect(message(entrees({ releves: [{ ...RELEVE, compte_bancaire_id: 'autre' }] }))).toMatch(/^Aucun relevé contrôlé/)
  })
})

describe('l’état du brouillon et la validation', () => {
  const attendu = soldeDOuvertureAttendu(entrees())
  const ecrites = (montant = 1250, date = '2026-03-15'): LigneEcriteDuSoldeDOuverture[] => [
    { date, compte: '512200', sens: 'debit', montant, libelle: LIB, compte_bancaire_ajoute_id: 's' },
    { date, compte: '108000', sens: 'credit', montant, libelle: LIB, compte_bancaire_ajoute_id: 's' },
  ]
  const etat = (a: typeof attendu, b: LigneEcriteDuSoldeDOuverture[], validees = [2025]) => etatDuSoldeDOuverture(a, b, 's', validees).etat

  it('à écrire, à jour, à réécrire (un montant, un jour), à retirer, retenu, sans objet, figé', () => {
    expect(etat(attendu, [])).toBe('a_ecrire')
    expect(etat(attendu, ecrites())).toBe('a_jour')
    expect(etat(attendu, [...ecrites(), { date: '2026-03-15', compte: '471000', sens: 'debit', montant: 5, libelle: 'AUTRE', compte_bancaire_ajoute_id: null }])).toBe('a_jour')
    expect(etat(attendu, ecrites(1249.99))).toBe('a_reecrire')
    expect(etat(attendu, ecrites(1250, '2026-03-16'))).toBe('a_reecrire')
    expect(etat(attendu, [ecrites()[0]])).toBe('a_reecrire')
    expect(etat(soldeDOuvertureAttendu(entrees({ releves: [{ ...RELEVE, solde_initial: 0 }] })), ecrites())).toBe('a_retirer')
    expect(etat(soldeDOuvertureAttendu(entrees({ releves: [] })), ecrites())).toBe('a_retirer')
    expect(etat(soldeDOuvertureAttendu(entrees({ releves: [] })), [])).toBe('retenu')
    expect(etat(soldeDOuvertureAttendu(entrees({ modeComptable: 'engagement' })), [])).toBe('sans_objet')
    expect(etat(soldeDOuvertureAttendu(entrees({ compte: { ouvert_le: '2025-06-01' } })), [])).toBe('sans_objet')
    expect(etat(soldeDOuvertureAttendu(entrees({ anneesValidees: [2026] })), ecrites(), [2026])).toBe('fige')
    expect(ouvertureDuComptePorteeParLeGeste(etatDuSoldeDOuverture(attendu, [], 's', [2025]))).toBe(true)
    expect(ouvertureDuComptePorteeParLeGeste(etatDuSoldeDOuverture(soldeDOuvertureAttendu(entrees({ releves: [] })), [], 's', [2025]))).toBe(false)
  })

  it('la validation de l’exercice du jour retient une écriture à écrire, à réécrire ou à retirer ; pas un refus sans ligne, ni un autre exercice', () => {
    const r = (b: LigneEcriteDuSoldeDOuverture[], a = attendu, annee = 2026) =>
      retenueALaValidation(etatDuSoldeDOuverture(a, b, 's', [2025]), S, b, 's', annee)
    expect(r([])).toBe('Le compte bancaire « ESSAI BANQUENEUF SECOND » entre au dossier le 15/03/2026 avec un solde de 1\u202f250,00\u00a0€ à son relevé : son solde d\'ouverture n\'est pas écrit (Informations, « Comptes bancaires »).')
    expect(r([], attendu, 2027)).toBeNull()
    expect(r(ecrites())).toBeNull()
    expect(r(ecrites(1000))).toBe("Le solde d'ouverture du compte bancaire « ESSAI BANQUENEUF SECOND » n'est plus celui que son relevé du 15/03/2026 commande : le réécrire.")
    expect(r(ecrites(), soldeDOuvertureAttendu(entrees({ releves: [] })))).toMatch(/^Un solde d'ouverture est écrit pour le compte bancaire « ESSAI BANQUENEUF SECOND », que son relevé ne commande plus \(Aucun relevé contrôlé/)
    expect(r([], soldeDOuvertureAttendu(entrees({ releves: [] })))).toBeNull()
  })

  it('les arguments du clic : les lignes en euros, ou rien pour retirer', () => {
    expect(argumentsDuSoldeDOuverture('d', 's', attendu)).toEqual({
      p_dossier_id: 'd', p_compte_bancaire_id: 's',
      p_ecritures: [{ compte: '512200', sens: 'debit', montant: 1250, libelle: LIB }, { compte: '108000', sens: 'credit', montant: 1250, libelle: LIB }],
    })
    expect(argumentsDuSoldeDOuverture('d', 's', null).p_ecritures).toEqual([])
    expect(argumentsDuSoldeDOuverture('d', 's', { etat: 'rien' }).p_ecritures).toEqual([])
  })
})

describe('le lot 3 : les comptes du dossier, la validation et la carte', () => {
  const P: CompteDuSoldeDOuverture = { id: 'p', libelle: 'Principal', principal: true, compte: null, compte_propre_depuis: null, ouvert_le: '2025-01-01' }
  const ECRITES: LigneEcriteDuSoldeDOuverture[] = [
    { date: '2026-03-15', compte: '512200', sens: 'debit', montant: 1250, libelle: LIB, compte_bancaire_ajoute_id: 's' },
    { date: '2026-03-15', compte: '108000', sens: 'credit', montant: 1250, libelle: LIB, compte_bancaire_ajoute_id: 's' },
  ]
  const tous = (o: { brouillon?: LigneEcriteDuSoldeDOuverture[]; releves?: ReleveDuSoldeDOuverture[]; anneesValidees?: number[] } = {}) => {
    const { compte: _c, ...e } = entrees({ ...(o.releves ? { releves: o.releves } : {}), ...(o.anneesValidees ? { anneesValidees: o.anneesValidees } : {}) })
    return soldesDOuvertureDesComptes({ ...e, comptes: [P, S], brouillon: o.brouillon ?? [] })
  }

  it('chaque compte : le principal sans objet, le compte ajouté à écrire puis à jour', () => {
    const [p, s] = tous()
    expect(p.etat.etat).toBe('sans_objet')
    expect(etatDitDuSoldeDOuverture(p)).toBeNull()
    expect(gesteDuSoldeDOuverture(p)).toBeNull()
    expect(s.etat.etat).toBe('a_ecrire')
    expect(gesteDuSoldeDOuverture(s)).toEqual({ libelle: 'Écrire le solde d’ouverture de « ESSAI BANQUENEUF SECOND »', compose: 'attendu' })
    expect(etatDitDuSoldeDOuverture(s)).toContain('entre au dossier le 15/03/2026')
    const confirmation = confirmationDuSoldeDOuverture(s) as string
    for (const mot of ['15/03/2026', '512200', '108000', 'au débit', "un apport de l'exploitant", 'un virement interne']) expect(confirmation).toContain(mot)
    expect(tous({ brouillon: ECRITES })[1].etat.etat).toBe('a_jour')
    expect(gesteDuSoldeDOuverture(tous({ brouillon: ECRITES })[1])).toBeNull()
  })

  it('un découvert : la banque au crédit, et la confirmation le dit', () => {
    const [, s] = tous({ releves: [{ ...RELEVE, solde_initial: -80 }] })
    expect(confirmationDuSoldeDOuverture(s)).toContain('au crédit du 512200')
    expect(confirmationDuSoldeDOuverture(s)).toContain('un découvert')
  })

  it('à retirer : la composition vide ; retenu : le refus de la base dit, sans geste', () => {
    const [, aRetirer] = tous({ releves: [], brouillon: ECRITES })
    expect(gesteDuSoldeDOuverture(aRetirer)?.compose).toBe('vide')
    expect(confirmationDuSoldeDOuverture(aRetirer)).toContain('Retirer le solde d\'ouverture')
    const [, retenu] = tous({ releves: [] })
    expect(retenu.etat.etat).toBe('retenu')
    expect(gesteDuSoldeDOuverture(retenu)).toBeNull()
    expect(confirmationDuSoldeDOuverture(retenu)).toBeNull()
    expect(etatDitDuSoldeDOuverture(retenu)).toContain('Aucun relevé contrôlé')
  })

  it('la validation : une retenue par compte, celle du module ; rien sur l’exercice d’un autre jour', () => {
    expect(retenuesDesSoldesDOuverture(tous(), [], 2026)).toHaveLength(1)
    expect(retenuesDesSoldesDOuverture(tous(), [], 2027)).toEqual([])
    expect(retenuesDesSoldesDOuverture(tous({ brouillon: ECRITES }), ECRITES, 2026)).toEqual([])
  })

  it('BANQUENEUF-Q5 (A) : la date d’ouverture se fige avec un solde écrit dans un exercice validé', () => {
    const [, s] = tous({ brouillon: ECRITES, anneesValidees: [2026] })
    expect(s.etat.etat).toBe('fige')
    expect(dateDOuvertureFigee(s)).toContain('ne se change plus')
    expect(dateDOuvertureFigee(tous({ brouillon: ECRITES })[1])).toBeNull()
    expect(dateDOuvertureFigee(undefined)).toBeNull()
  })
})

// FILET DU 01/01/2027 : le 512 d'un compte qui entre au dossier le jour même de son 512 propre (filet-ouverture-comptes#1), et la
// validation qui retient un solde écrit dans l'exercice quand le relevé le commande à une autre année (filet-ouverture-comptes#3).
describe('Filet du 01/01/2027 — soldeDOuvertureDUnCompteAjoute', () => {
  it('un compte ouvert le jour de son 512 propre y passe son solde ; ouvert avant, au 512 de la banque (la base : `<`)', () => {
    const lib = "Solde d'ouverture du 512200 au 01/01/2026"
    const duJour = { releves: [{ ...RELEVE, periode_debut: '2026-01-01' }] }
    expect(lignes(entrees({ ...duJour, compte: { ouvert_le: '2026-01-01', compte_propre_depuis: '2026-01-01' } })))
      .toBe(`512200:debit:125000:${lib} | 108000:credit:125000:${lib}`)
    expect(lignes(entrees({ ...duJour, compte: { ouvert_le: '2026-01-01', compte_propre_depuis: '2027-01-01' } })))
      .toBe(`512000:debit:125000:${lib} | 108000:credit:125000:${lib}`)
  })

  it('un solde écrit au 15/03/2026 que le relevé commande au 04/01/2027 retient la validation de 2026 : le réécrire', () => {
    const a = soldeDOuvertureAttendu(entrees({ compte: { ouvert_le: '2027-01-04' }, releves: [{ ...RELEVE, periode_debut: '2027-01-04' }] }))
    const lib = "Solde d'ouverture du 512200 au 15/03/2026"
    const b: LigneEcriteDuSoldeDOuverture[] = [
      { date: '2026-03-15', compte: '512200', sens: 'debit', montant: 1250, libelle: lib, compte_bancaire_ajoute_id: 's' },
      { date: '2026-03-15', compte: '108000', sens: 'credit', montant: 1250, libelle: lib, compte_bancaire_ajoute_id: 's' },
    ]
    const etat = etatDuSoldeDOuverture(a, b, 's', [2025])
    expect(etat.etat).toBe('a_reecrire')
    expect(retenueALaValidation(etat, S, b, 's', 2026)).toBe(
      "Le solde d'ouverture du compte bancaire « ESSAI BANQUENEUF SECOND » n'est plus celui que son relevé du 04/01/2027 commande : le réécrire.")
  })
})
