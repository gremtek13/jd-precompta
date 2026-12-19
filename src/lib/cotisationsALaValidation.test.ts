import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { MouvementBancaire } from './affectationBanque'
import { banquesDuDossier } from './banqueDuMouvement'
import { COMPTE_BANQUE, COMPTE_COTISATIONS_EXPLOITANT, COMPTE_EXPLOITANT } from './comptes'
import {
  COTISATIONS_A_LA_VALIDATION_PREVUES, cotisationsAEcrire, cotisationsAEcrireSelon, jugeeDansLExercice, jugeeDansLExerciceSelon,
  REFUS_PART_PAS_AU_CENTIME, refusRapprochementCotisation,
} from './cotisationRapprochee'
import { PLAN_PAR_DEFAUT } from './planComptable'
import type { CotisationDeclaree, EcritureBrouillon, ModeComptable } from './types'
import { contientSql, derniereDefinitionSql, migrationRangee } from '../test/schema'
import { NON_VALIDEE } from '../test/ecritures'

// VALID-COTIS-Q1 (posée au cabinet le 19/12/2026 ; la n° 59 `cotisations_a_la_validation`, préparée le même jour, en production
// depuis le 19/12/2026, 329, sous la version 20261219160713, par l'outil, VALIDCOTIS-migration (A) : le fichier rangé dans
// l'export, les cas qui suivent jugent alors l'export) pose un filet différé sur `exercices_valides` — la validation d'un exercice
// se refuse tant qu'un mouvement de l'exercice rapproché d'une échéance de cotisation n'a pas son écriture à jour. Ce test
// confronte son texte à la fonction dont il redit la composition (`rapprocher_cotisation`, 243) et aux refus que l'écran dit avant
// le clic, et joue les deux états du drapeau de l'écran (`COTISATIONS_A_LA_VALIDATION_PREVUES`, levé avec le rangement), qui juge
// comme le filet.

const RACINE = new URL('../../', import.meta.url)
const lire = (chemin: string) => readFileSync(new URL(chemin, RACINE), 'utf8')
const MIGRATION = lire('supabase/schema/20261219160713_cotisations_a_la_validation.sql')
const RETOUR = lire('supabase/preparees/retour/20261219150100_retour_cotisations_a_la_validation.sql')
const RAPPROCHER = derniereDefinitionSql('rapprocher_cotisation')

// Le corps du filet, de sa création à son délimiteur.
const FILET = (() => {
  const debut = MIGRATION.search(/create function public\.garder_cotisations_a_la_validation\(\)/i)
  const corps = MIGRATION.indexOf('as $$', debut)
  return MIGRATION.slice(debut, MIGRATION.indexOf('$$;', corps + 5))
})()

const espaces = (s: string) => s.replace(/\s+/g, ' ').trim()
/** Le bloc « with attendues as ( … ) » d'un texte, jusqu'à la table qui le suit (`recues` ou `ecrites`), exclue. */
function composition(texte: string, suivante: string): string {
  const debut = texte.indexOf('with attendues as (')
  const fin = texte.indexOf(`), ${suivante} as (`, debut)
  expect(debut, suivante).toBeGreaterThan(0)
  expect(fin, suivante).toBeGreaterThan(debut)
  return espaces(texte.slice(debut, fin))
}

describe('le drapeau de l’écran suit le rangement de la migration', () => {
  it('se lève dans le commit qui range `cotisations_a_la_validation` dans l’export, pas avant', () => {
    expect(COTISATIONS_A_LA_VALIDATION_PREVUES).toBe(migrationRangee('cotisations_a_la_validation'))
  })
})

describe('la n° 59 recompose l’écriture comme `rapprocher_cotisation`', () => {
  it('le bloc de la composition, recopié à la lettre', () => {
    expect(composition(FILET, 'ecrites')).toBe(composition(RAPPROCHER, 'recues'))
    // Et ses quatre lignes, que l'écran compose aussi (`ecritureDeLaCotisation`), au plan par défaut.
    expect(composition(FILET, 'ecrites')).toContain('(v_banque, v_sens_banque, v_total), (v_compte_cotisations, v_sens_compte, v_total - v_csg - v_impots), (v_compte_exploitant, v_sens_compte, v_csg), (v_compte_impots, v_sens_compte, v_impots)')
  })

  it('les mêmes montants, les mêmes sens, les mêmes comptes que la fonction qui écrit', () => {
    const filet = FILET.replace(/v_paiement\./g, 'v_ligne.')
    for (const ligne of [
      'v_total := abs(v_ligne.montant);',
      "v_sens_banque := case when v_ligne.montant > 0 then 'debit' else 'credit' end;",
      "v_sens_compte := case when v_ligne.montant > 0 then 'credit' else 'debit' end;",
      'v_banque := public.compte_de_banque_du_mouvement(v_ligne.id);',
    ]) {
      expect(RAPPROCHER, ligne).toContain(ligne)
      expect(filet, ligne).toContain(ligne)
    }
    for (const role of ['cotisations_exploitant', 'exploitant', 'autres_impots']) {
      expect(RAPPROCHER).toContain(`public.compte_du_role(v_ligne.dossier_id, '${role}')`)
      expect(FILET).toContain(`public.compte_du_role(v_dossier, '${role}')`)
    }
    // La CSG-CRDS en trésorerie seulement, en valeur absolue ; la part dans les deux modes, en valeur absolue.
    expect(RAPPROCHER).toContain("if v_mode = 'tresorerie' and v_cotisation.montant_csg_crds is not null then")
    expect(RAPPROCHER).toContain('v_csg := abs(v_cotisation.montant_csg_crds);')
    expect(FILET).toContain("v_csg := case when v_mode = 'tresorerie' and v_paiement.montant_csg_crds is not null then abs(v_paiement.montant_csg_crds) else 0 end;")
    expect(RAPPROCHER).toContain('v_impots := abs(v_cotisation.montant_autres_impots);')
    expect(FILET).toContain('v_impots := coalesce(abs(v_paiement.montant_autres_impots), 0);')
  })

  it('juge les lignes que la fonction retire et réécrit — les lignes propres au mouvement — et leur date', () => {
    expect(RAPPROCHER).toMatch(/delete from public\.ecritures_brouillon where ligne_bancaire_id = p_ligne_bancaire_id and piece_id is null and facture_id is null and encaissement_id is null;/i)
    expect(FILET).toContain('where e.ligne_bancaire_id = v_paiement.id and e.piece_id is null and e.facture_id is null and e.encaissement_id is null')
    expect(FILET).toContain('and not exists (select 1 from ecrites where ecrites.date <> v_paiement.date)')
    // En multiensemble, comme la fonction compare l'écriture proposée : le compte des lignes, puis la différence.
    expect(espaces(FILET)).toContain('(select count(*) from ecrites) = (select count(*) from attendues) and not exists (select compte, sens, montant from attendues except all select compte, sens, montant from ecrites)')
    expect(espaces(RAPPROCHER)).toContain('(select count(*) from recues) = (select count(*) from attendues) and not exists (select compte, sens, montant from attendues except all select compte, sens, montant from recues)')
  })

  it('juge les mouvements rapprochés de l’exercice, et ceux qui y ont laissé leur écriture, sous le rôle qui valide', () => {
    const filet = espaces(FILET.replace(/--[^\n]*/g, ''))
    expect(filet).toContain("where l.dossier_id = v_dossier and l.statut = 'rapprochee' and (l.date between v_debut and v_fin or (exists (")
    // Daté d'ailleurs (sa date changée après son écriture : la relecture adverse du 19/12/2026, F4), une ligne PROPRE — celles que
    // la fonction retire et réécrit — datée de l'exercice ; sauf un mouvement antérieur, figé par une validation précédente.
    expect(filet).toContain('select 1 from public.ecritures_brouillon e where e.ligne_bancaire_id = l.id and e.piece_id is null and e.facture_id is null and e.encaissement_id is null and e.date between v_debut and v_fin)')
    expect(filet).toContain('and not (l.date < v_debut and exists (select 1 from public.exercices_valides v where v.dossier_id = v_dossier and v.annee < new.annee))))')
    expect(FILET).toContain('v_debut date := make_date(new.annee, 1, 1);')
    expect(FILET).toContain('v_fin date := make_date(new.annee, 12, 31);')
    expect(espaces(MIGRATION)).toMatch(/create constraint trigger exercices_valides_releves_des_cotisations after insert on public\.exercices_valides deferrable initially deferred for each row when \(current_user <> 'authenticated'\) execute function public\.garder_cotisations_a_la_validation\(\);/i)
  })
})

// LES RAISONS D'UN RAPPROCHEMENT QUI NE S'ÉCRIT PAS, dans l'ordre du `case` du filet, et leur transcription : la base les dit
// sous le préalable `cotisations-rapprochement-refuse`, que l'écran calcule par `refusRapprochementCotisation`.
const RAISONS: readonly (readonly [string, string])[] = [
  ['v_paiement.montant = 0', "un mouvement de zéro euro n''a rien à écrire"],
  ['v_echeance = 0', 'une échéance de zéro euro ne se rapproche pas'],
  ['v_echeance > 0 and v_paiement.montant > 0', 'un encaissement ne paie pas un appel de cotisation'],
  ['v_echeance < 0 and v_paiement.montant < 0', 'un prélèvement ne paie pas une échéance négative, un remboursement'],
  ['v_csg <> round(v_csg, 2)', "sa CSG-CRDS n''est pas au centime"],
  ['v_csg > v_total', 'sa CSG-CRDS dépasse le mouvement'],
  ['v_impots <> round(v_impots, 2)', "sa part « autres impôts » n''est pas au centime"],
  ['v_csg + v_impots > v_total and v_csg = 0', 'sa part « autres impôts » dépasse le mouvement'],
  ['v_csg + v_impots > v_total', 'sa CSG-CRDS et sa part « autres impôts » dépassent le mouvement'],
  ['v_paiement.paiement_personnel_le is not null', "l''échéance est aussi payée depuis le compte personnel"],
]

interface Cas { mouvement: number; echeance: number; csg: number | null; part: number | null; perso: string | null; mode: ModeComptable }

// Le `case` transcrit, condition par condition, en centimes exacts (les valeurs des cas sont à trois décimales au plus).
const milliemes = (n: number) => Math.round(n * 1000)
const auCentimeExact = (n: number) => milliemes(n) % 10 === 0
const TRANSCRIPTION: readonly ((c: Cas) => boolean)[] = (() => {
  const total = (c: Cas) => milliemes(Math.abs(c.mouvement))
  const csg = (c: Cas) => (c.mode === 'tresorerie' && c.csg != null ? milliemes(Math.abs(c.csg)) : 0)
  const impots = (c: Cas) => (c.part == null ? 0 : milliemes(Math.abs(c.part)))
  return [
    (c) => c.mouvement === 0,
    (c) => c.echeance === 0,
    (c) => c.echeance > 0 && c.mouvement > 0,
    (c) => c.echeance < 0 && c.mouvement < 0,
    (c) => !auCentimeExact(csg(c) / 1000),
    (c) => csg(c) > total(c),
    (c) => !auCentimeExact(impots(c) / 1000),
    (c) => csg(c) + impots(c) > total(c) && csg(c) === 0,
    (c) => csg(c) + impots(c) > total(c),
    (c) => c.perso != null,
  ]
})()

/** Le rang, dans le `case` du filet, de la raison qu'un refus de l'écran dit. */
function rangDuRefusDeLEcran(message: string): number {
  const debuts = [
    'Un mouvement de zéro euro', 'Une échéance de zéro euro', 'Ce mouvement est un encaissement', 'Cette échéance est négative',
    'La CSG-CRDS de cette échéance n’est pas au centime', 'La CSG-CRDS de cette échéance (', REFUS_PART_PAS_AU_CENTIME,
    'La part « autres impôts » de cette échéance (', 'La CSG-CRDS et la part « autres impôts »', 'Cette échéance est payée depuis le compte personnel',
  ]
  return debuts.findIndex((d) => message.startsWith(d))
}

function mouvementRapproche(o: Partial<MouvementBancaire> = {}): MouvementBancaire {
  return {
    id: 'l1', date: '2025-03-05', libelle: 'PRLV URSSAF', libelle_brut: null, montant: -500, statut: 'rapprochee', piece_id: null,
    cotisation_id: 'c1', categorie_id: null, taux_tva: null, prelevement_personnel: false, source_fichier: 'releve.csv',
    emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false,
    reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, ...o,
  }
}

function echeance(o: Partial<CotisationDeclaree> = {}): CotisationDeclaree {
  return {
    id: 'c1', dossier_id: 'd1', echeance: '2025-03-05', montant_appele: 500, montant_verse: null, montant_csg_crds: 60,
    montant_autres_impots: 20, previsionnel: false, created_at: '2025-02-01T10:00:00Z', paiement_personnel_le: null, ...o,
  }
}

describe('les raisons d’un rapprochement qui ne s’écrit pas, dans l’ordre de l’écran', () => {
  it('le `case` du filet nomme ces conditions et ces raisons, dans cet ordre, sans point final', () => {
    const bloc = FILET.slice(FILET.indexOf('v_raison := case'), FILET.indexOf('end;', FILET.indexOf('v_raison := case')))
    const lues = [...bloc.matchAll(/when (.+?) then '((?:[^']|'')*)'/g)].map((m) => [m[1], m[2]] as const)
    expect(lues).toEqual(RAISONS)
  })

  it('refuse ce que l’écran refuse, et seulement cela, sous la même raison', () => {
    const mouvements = [-500, 0, 500, -80]
    const echeances = [500, -500, 0]
    const csgs = [null, 60, 60.005, 600, 500, 80]
    const parts = [null, 20, 20.005, 450, 600]
    const persos = [null, '2025-03-01']
    let juges = 0
    let refuses = 0
    for (const mode of ['tresorerie', 'engagement'] as const) for (const m of mouvements) for (const e of echeances)
      for (const csg of csgs) for (const part of parts) for (const perso of persos) {
        const cas: Cas = { mouvement: m, echeance: e, csg, part, perso, mode }
        const rang = TRANSCRIPTION.findIndex((f) => f(cas))
        const ecran = refusRapprochementCotisation(mouvementRapproche({ montant: m }),
          echeance({ montant_appele: e, montant_csg_crds: csg, montant_autres_impots: part, paiement_personnel_le: perso }), mode)
        const libelle = JSON.stringify(cas)
        expect(ecran === null, libelle).toBe(rang < 0)
        if (ecran !== null) expect(rangDuRefusDeLEcran(ecran), libelle).toBe(rang)
        juges++
        if (rang >= 0) refuses++
      }
    // Le plancher : la grille a bien des cas des deux côtés.
    expect(juges).toBe(2 * 4 * 3 * 6 * 5 * 2)
    expect(refuses).toBeGreaterThan(100)
    expect(juges - refuses).toBeGreaterThan(10)
  })
})

describe('le retour retire le filet et sa fonction, rien d’autre', () => {
  it('deux retraits, sous ses gardes', () => {
    const sansCommentaires = RETOUR.replace(/--[^\n]*/g, '')
    expect(contientSql(sansCommentaires, 'drop trigger exercices_valides_releves_des_cotisations on public.exercices_valides;')).toBe(true)
    expect(contientSql(sansCommentaires, 'drop function public.garder_cotisations_a_la_validation();')).toBe(true)
    expect(sansCommentaires.match(/\bdrop\b/gi)).toHaveLength(2)
    expect(sansCommentaires.match(/\b(create|alter|delete|truncate|update|insert)\b/gi)).toBeNull()
  })
})

// L'ÉCRAN, DANS SES DEUX ÉTATS : drapeau baissé, le jugement d'hier (toute ligne sans pièce du mouvement, à deux centimes près) ;
// levé — l'état d'aujourd'hui, la n° 59 en production —, celui du filet (les lignes propres au mouvement, au centime exact).
// L'écriture juste et l'écriture absente se jugent de même dans les deux états ; un centime d'écart et la ligne d'un encaissement
// laissée sur le mouvement les départagent.
describe('cotisationsAEcrire, selon COTISATIONS_A_LA_VALIDATION_PREVUES', () => {
  const banques = banquesDuDossier({ etat: 'sans_objet' }, PLAN_PAR_DEFAUT)
  const ligne = (o: Partial<EcritureBrouillon>): EcritureBrouillon => ({
    id: 'e', dossier_id: 'd1', piece_id: null, ligne_bancaire_id: 'l1', date: '2025-03-05', compte: COMPTE_BANQUE,
    libelle: 'PRLV URSSAF', montant: 500, sens: 'credit', statut: 'proposee', immobilisation_id: null, vehicule_id: null,
    declaration_tva_id: null, cotisation_id: null, ...NON_VALIDEE, created_at: '2025-03-06T10:00:00Z', encaissement_id: null,
    facture_id: null, ...o,
  })
  const JUSTE = [
    ligne({ id: 'e1' }),
    ligne({ id: 'e2', compte: COMPTE_COTISATIONS_EXPLOITANT, sens: 'debit', montant: 420 }),
    ligne({ id: 'e3', compte: COMPTE_EXPLOITANT, sens: 'debit', montant: 60 }),
    ligne({ id: 'e4', compte: '637800', sens: 'debit', montant: 20 }),
  ]
  const juger = (exact: boolean, ecritures: readonly EcritureBrouillon[], mode: ModeComptable = 'tresorerie') =>
    cotisationsAEcrireSelon(exact, ecritures, [mouvementRapproche()], [echeance()], mode, null, PLAN_PAR_DEFAUT, banques).length

  it('l’état d’aujourd’hui est celui du drapeau, levé avec la n° 59 rangée, à l’octet', () => {
    for (const ecritures of [JUSTE, [], JUSTE.slice(1)]) {
      expect(cotisationsAEcrire(ecritures, [mouvementRapproche()], [echeance()], 'tresorerie', null, PLAN_PAR_DEFAUT, banques))
        .toEqual(cotisationsAEcrireSelon(COTISATIONS_A_LA_VALIDATION_PREVUES, ecritures, [mouvementRapproche()], [echeance()], 'tresorerie', null, PLAN_PAR_DEFAUT, banques))
    }
  })

  it('l’écriture juste ne se réclame dans aucun état ; absente, ou datée de la veille, dans les deux', () => {
    for (const exact of [false, true]) {
      expect(juger(exact, JUSTE), String(exact)).toBe(0)
      expect(juger(exact, [...JUSTE].reverse()), String(exact)).toBe(0)
      expect(juger(exact, []), String(exact)).toBe(1)
      expect(juger(exact, JUSTE.map((e) => ({ ...e, date: '2025-03-04' }))), String(exact)).toBe(1)
      // La variante c1 de la répétition : +40 € de CSG-CRDS sur l'échéance, l'écriture laissée.
      expect(cotisationsAEcrireSelon(exact, JUSTE, [mouvementRapproche()], [echeance({ montant_verse: 540, montant_csg_crds: 100 })],
        'tresorerie', null, PLAN_PAR_DEFAUT, banques), String(exact)).toHaveLength(1)
    }
  })

  it('un centime d’écart entre la cotisation et la CSG-CRDS : levé seulement, comme la base', () => {
    const decale = [JUSTE[0], { ...JUSTE[1], montant: 420.01 }, { ...JUSTE[2], montant: 59.99 }, JUSTE[3]]
    expect(juger(false, decale)).toBe(0)
    expect(juger(true, decale)).toBe(1)
  })

  it('la ligne d’un encaissement laissée sur le mouvement n’est pas l’écriture de la cotisation : levé, elle ne se compte plus', () => {
    const avecEncaissement = [...JUSTE, ligne({ id: 'e5', compte: '411000', sens: 'credit', montant: 30, encaissement_id: 'enc1', facture_id: 'f1' })]
    expect(juger(false, avecEncaissement)).toBe(1)
    expect(juger(true, avecEncaissement)).toBe(0)
    // Une ligne de pièce ne s'est jamais comptée.
    expect(juger(false, [...JUSTE, ligne({ id: 'e6', piece_id: 'p1', montant: 12 })])).toBe(0)
    expect(juger(true, [...JUSTE, ligne({ id: 'e6', piece_id: 'p1', montant: 12 })])).toBe(0)
  })

  it('en engagement, la CSG-CRDS reste dans la cotisation, dans les deux états', () => {
    const engagement = [JUSTE[0], { ...JUSTE[1], montant: 480 }, JUSTE[3]]
    for (const exact of [false, true]) {
      expect(juger(exact, engagement, 'engagement'), String(exact)).toBe(0)
      expect(juger(exact, JUSTE, 'engagement'), String(exact)).toBe(1)
    }
  })

  // L'EXERCICE OÙ SE JUGE L'ÉCRITURE (la relecture adverse du 19/12/2026, F4) : un mouvement porté en 2026 après son écriture du
  // 05/03/2025 laisse ses lignes propres en 2025 ; levé, 2025 le juge, comme la base (CV-B20 de l'essai) ; baissé, comme hier.
  it('le mouvement porté hors de l’exercice après son écriture : jugé avec l’exercice de ses lignes propres, levé seulement', () => {
    const de2025 = (date: string) => date >= '2025-01-01' && date <= '2025-12-31'
    const porte = { id: 'l1', date: '2026-01-05' }
    for (const exact of [false, true]) {
      // Le mouvement de l'exercice, dans les deux états ; un mouvement d'ailleurs sans ligne dans l'exercice, dans aucun.
      expect(jugeeDansLExerciceSelon(exact, JUSTE, de2025)({ id: 'l1', date: '2025-03-05' }), String(exact)).toBe(true)
      expect(jugeeDansLExerciceSelon(exact, [], de2025)(porte), String(exact)).toBe(false)
      // La ligne d'une pièce, d'une facture ou d'un encaissement n'est pas propre au mouvement : elle ne le juge pas.
      const nonPropres = [ligne({ id: 'p', piece_id: 'p1' }), ligne({ id: 'f', facture_id: 'f1' }), ligne({ id: 'n', encaissement_id: 'enc1' })]
      expect(jugeeDansLExerciceSelon(exact, nonPropres, de2025)(porte), String(exact)).toBe(false)
    }
    expect(jugeeDansLExerciceSelon(false, JUSTE, de2025)(porte)).toBe(false)
    expect(jugeeDansLExerciceSelon(true, JUSTE, de2025)(porte)).toBe(true)
    // Il se juge aussi avec son propre exercice, comme hier.
    const de2026 = (date: string) => date >= '2026-01-01' && date <= '2026-12-31'
    expect(jugeeDansLExerciceSelon(true, JUSTE, de2026)(porte)).toBe(true)
    expect(jugeeDansLExerciceSelon(false, JUSTE, de2026)(porte)).toBe(true)
    // L'état d'aujourd'hui, à l'octet de celui du drapeau.
    expect(jugeeDansLExercice(JUSTE, de2025)(porte)).toBe(jugeeDansLExerciceSelon(COTISATIONS_A_LA_VALIDATION_PREVUES, JUSTE, de2025)(porte))
  })
})
