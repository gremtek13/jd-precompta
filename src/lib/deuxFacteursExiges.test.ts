import { describe, expect, it } from 'vitest'
import {
  CODE_AVANT_D_AFFAIBLIR, DEUX_FACTEURS_EXIGES_EXPORTE, casesDesAcces, casesQuiRecommandent, phraseDeLaRecommandation, compteLu, confirmationDuGeste, exigenceRecommandee,
  gestesDuCompte, monExigenceLue, porteDeLExigence, refusDuGesteAvantLeClic, type CompteDeuxFacteurs,
} from './deuxFacteursExiges'
import { definitionsSql, fichiersDuSchema, fichiersPrepares } from '../test/schema'

// La migration, préparée (supabase/preparees/) ou dans l'export sous la version de son application : le même texte.
const FICHIERS = [...fichiersDuSchema(), ...fichiersPrepares()]
const SQL = FICHIERS.find((f) => /\d{14}_deux_facteurs_exiges\.sql$/.test(f.chemin))?.texte ?? ''
/**
 * La DERNIÈRE définition d'une fonction, exportée puis préparée, dans l'ordre où elles s'appliquent — celle que la base
 * exécutera : une migration qui la redéfinirait sans le refus de SEC2-Q2 se verrait. De `create` à la fin du corps.
 */
const corps = (nom: string) => definitionsSql(nom, FICHIERS).at(-1)?.definition ?? ''
// Une apostrophe se double en SQL, se courbe à l'écran : comparées, elles sont la même.
const sansApostrophes = (s: string) => s.replace(/''/g, "'").replace(/’/g, "'")
const CONDITION = "if coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then"

const LIGNE = {
  user_id: 'u1', email: 'membre@essai.invalid', genre: 'membre', a_un_facteur: true, exigee_depuis: null,
  dernier_retrait: null, peut_exiger: true, peut_lever: true, peut_retirer: true,
}
const compte = (p: Partial<CompteDeuxFacteurs> = {}): CompteDeuxFacteurs => ({ ...(compteLu(LIGNE) as CompteDeuxFacteurs), ...p })

describe('la double authentification exigée — la règle (C7, second temps)', () => {
  it('le drapeau est baissé tant que la migration n’est pas en base', () => {
    expect(DEUX_FACTEURS_EXIGES_EXPORTE).toBe(false)
  })

  it('une ligne d’une autre forme ne se lit pas : la liste entière se dira illisible', () => {
    expect(compteLu(LIGNE)?.userId).toBe('u1')
    for (const faute of [{ genre: 'chef_inconnu' }, { a_un_facteur: 'oui' }, { email: 3 }, { user_id: null }, { peut_lever: undefined }]) {
      expect(compteLu({ ...LIGNE, ...faute }), JSON.stringify(faute)).toBeNull()
    }
    expect(compteLu(null)).toBeNull()
  })

  it('les gestes : ce que la base permet, et ce que l’état du compte rend utile', () => {
    expect(gestesDuCompte(compte())).toEqual(['exiger', 'retirer'])
    expect(gestesDuCompte(compte({ aUnFacteur: false }))).toEqual([])
    expect(gestesDuCompte(compte({ exigeeDepuis: '2026-11-07T10:00:00Z' }))).toEqual(['lever', 'retirer'])
    expect(gestesDuCompte(compte({ exigeeDepuis: '2026-11-07T10:00:00Z', aUnFacteur: false }))).toEqual(['lever'])
    expect(gestesDuCompte(compte({ peutExiger: false, peutLever: false, peutRetirer: false }))).toEqual([])
  })

  it('SEC-Q1 et SEC-Q2 : le cabinet toujours ; un client pour « Ventes », « Banque », « Achats » ou « Documents », pas « Caisse » seule', () => {
    for (const resserrees of [false, true]) {
      expect(exigenceRecommandee({ genre: 'chef' }, null, resserrees)).toBe(true)
      expect(exigenceRecommandee({ genre: 'membre' }, null, resserrees)).toBe(true)
      expect(exigenceRecommandee({ genre: 'client' }, { caisse: true }, resserrees)).toBe(false)
      expect(exigenceRecommandee({ genre: 'client' }, { ventes: true }, resserrees)).toBe(true)
      expect(exigenceRecommandee({ genre: 'client' }, { documents: true, caisse: false }, resserrees)).toBe(true)
      expect(exigenceRecommandee({ genre: 'client' }, null, resserrees)).toBe(false)
    }
  })

  it('B6B-Q2 (A) : « Dossier » recommande l’exigence au lever de B6c seulement, et la phrase le dit', () => {
    expect(exigenceRecommandee({ genre: 'client' }, { dossier: true }, false)).toBe(false)
    expect(exigenceRecommandee({ genre: 'client' }, { dossier: true }, true)).toBe(true)
    expect(exigenceRecommandee({ genre: 'client' }, { dossier: false, caisse: true }, true)).toBe(false)
    expect(casesQuiRecommandent(false)).toEqual(['ventes', 'banque', 'achats', 'documents'])
    expect(casesQuiRecommandent(true)).toEqual(['ventes', 'banque', 'achats', 'documents', 'dossier'])
    expect(phraseDeLaRecommandation(false)).toMatch(/« Achats » ou « Documents »\.$/)
    expect(phraseDeLaRecommandation(true)).toMatch(/« Documents » ou « Dossier »\.$/)
  })

  it('chaque confirmation nomme le compte et dit ce qui change pour lui', () => {
    expect(confirmationDuGeste('exiger', compte())).toContain('membre@essai.invalid')
    expect(confirmationDuGeste('lever', compte())).toContain('seul mot de passe')
    expect(confirmationDuGeste('retirer', compte({ exigeeDepuis: '2026-11-07T10:00:00Z' }))).toContain('inscrira un nouvel appareil')
    expect(confirmationDuGeste('retirer', compte())).toContain('seul mot de passe')
    expect(confirmationDuGeste('retirer', compte())).toContain('sessions fermées')
    // Ce que la base fait depuis la relecture adverse du 07/11/2026 : le jeton d'avant le retrait est refusé, aal2 compris.
    expect(confirmationDuGeste('retirer', compte())).toContain('l’application refuse ce qu’elles demandent, même avec le code déjà donné')
  })

  it('les cases de chaque accès lu, par compte (SEC-Q2) : une colonne absente vaut faux, deux accès d’un compte se réunissent', () => {
    const cases = casesDesAcces([
      { user_id: 'u1', droit_banque: true, droit_ventes: false },
      { user_id: 'u2', droit_caisse: true },
      { user_id: 'u1', droit_documents: true, droit_banque: null },
      { user_id: 'u3', droit_dossier: true },
    ])
    expect(cases.u1).toEqual({ ventes: false, banque: true, caisse: false, comptes: false, achats: false, frais: false, documents: true, dossier: false })
    expect(exigenceRecommandee({ genre: 'client' }, cases.u1, false)).toBe(true)
    expect(exigenceRecommandee({ genre: 'client' }, cases.u2, false)).toBe(false)
    expect(cases.u3.dossier).toBe(true)
    expect(exigenceRecommandee({ genre: 'client' }, cases.u3, false)).toBe(false)
    expect(exigenceRecommandee({ genre: 'client' }, cases.u3, true)).toBe(true)
    expect(casesDesAcces([])).toEqual({})
  })

  it('la porte : drapeau baissé, ouverte sans lecture ; exigé sans facteur, l’inscription ; illisible, fermée', () => {
    const lue = (exigee: boolean, satisfaite = !exigee) => ({ etat: 'lue' as const, valeur: { exigee, satisfaite, espace: 'client' as const } })
    expect(porteDeLExigence(false, 'aal1', lue(true), 'sans-facteur')).toBe('ouverte')
    expect(porteDeLExigence(false, 'aal2', lue(false, false), 'verifie')).toBe('ouverte')
    expect(porteDeLExigence(true, 'aal1', { etat: 'lecture' }, 'sans-facteur')).toBe('lecture')
    expect(porteDeLExigence(true, 'aal1', { etat: 'illisible' }, 'sans-facteur')).toBe('illisible')
    expect(porteDeLExigence(true, 'aal1', lue(true), 'sans-facteur')).toBe('inscription')
    expect(porteDeLExigence(true, 'aal1', lue(true), 'code-a-donner')).toBe('ouverte')
    expect(porteDeLExigence(true, 'aal1', lue(false), 'sans-facteur')).toBe('ouverte')
    expect(porteDeLExigence(true, null, lue(true), 'sans-facteur')).toBe('inscription')
    expect(porteDeLExigence(true, 'aal2', lue(true, true), 'verifie')).toBe('ouverte')
  })

  // prep-20#3 (relecture des préparées du 01/01/2027) : après `retirer_second_facteur`, la base refuse tout jeton émis avant le
  // retrait, aal2 compris, exigé ou non ; la porte s'ouvrait pourtant — à aal2 sans rien lire, à aal1 sur un compte non exigé —,
  // et chaque écran tombait sur le refus DF403. Elle lit désormais à aal2 aussi, et mène une telle session à la reconnexion.
  it('après un retrait du second facteur : la session ne se rouvre pas, elle se reconnecte, à aal2 comme à aal1', () => {
    const lue = (exigee: boolean, satisfaite: boolean) => ({ etat: 'lue' as const, valeur: { exigee, satisfaite, espace: 'cabinet' as const } })
    // À aal2, la porte lit : sa réponse attend, et une lecture ratée ferme, comme à aal1.
    expect(porteDeLExigence(true, 'aal2', { etat: 'lecture' }, 'verifie')).toBe('lecture')
    expect(porteDeLExigence(true, 'aal2', { etat: 'illisible' }, 'verifie')).toBe('illisible')
    // Non satisfaite alors que le niveau ou l'absence d'exigence la rendrait vraie : seul un retrait postérieur au jeton.
    expect(porteDeLExigence(true, 'aal2', lue(true, false), 'verifie')).toBe('reconnexion')
    expect(porteDeLExigence(true, 'aal2', lue(false, false), 'verifie')).toBe('reconnexion')
    expect(porteDeLExigence(true, 'aal1', lue(false, false), 'sans-facteur')).toBe('reconnexion')
    expect(porteDeLExigence(true, null, lue(false, false), 'sans-facteur')).toBe('reconnexion')
    // Exigé à aal1, la session n'est pas satisfaite de toute façon : l'inscription sans facteur, le code avec.
    expect(porteDeLExigence(true, 'aal1', lue(true, false), 'sans-facteur')).toBe('inscription')
    expect(porteDeLExigence(true, 'aal1', lue(true, false), 'code-a-donner')).toBe('ouverte')
  })

  it('l’inférence de la reconnexion tient à la base : « satisfaite » est `deux_facteurs_satisfaits()`, vraie à aal2 ou sans exigence, sauf un retrait postérieur au jeton', () => {
    const lecture = corps('ma_double_authentification')
    expect(lecture).toContain("'satisfaite', public.deux_facteurs_satisfaits()")
    const satisfaits = corps('deux_facteurs_satisfaits').replace(/\s+/g, ' ')
    const niveau = satisfaits.indexOf("coalesce(auth.jwt() ->> 'aal', '') = 'aal2'")
    const sansExigence = satisfaits.indexOf('or not exists (select 1 from public.exigences_deux_facteurs')
    const retrait = satisfaits.indexOf('and not exists (select 1 from public.retraits_deux_facteurs')
    expect(niveau).toBeGreaterThan(0)
    expect(sansExigence).toBeGreaterThan(niveau)
    expect(retrait).toBeGreaterThan(sansExigence)
    // La pré-requête laisse passer la lecture de la porte pour tout jeton : une session refusée partout peut encore la lire.
    const preRequete = corps('deux_facteurs_avant_requete')
    expect(preRequete).toContain("'rpc/ma_double_authentification'")
  })

  it('SEC2-Q2 : lever et retirer demandent le code de l’auteur (aal2) ; nul, le niveau se lit refusé ; exiger ne le demande pas', () => {
    expect(refusDuGesteAvantLeClic('lever', 'aal1')).toBe(CODE_AVANT_D_AFFAIBLIR)
    expect(refusDuGesteAvantLeClic('retirer', 'aal1')).toBe(CODE_AVANT_D_AFFAIBLIR)
    expect(refusDuGesteAvantLeClic('retirer', null)).toBe(CODE_AVANT_D_AFFAIBLIR)
    expect(refusDuGesteAvantLeClic('lever', 'aal2')).toBeNull()
    expect(refusDuGesteAvantLeClic('retirer', 'aal2')).toBeNull()
    expect(refusDuGesteAvantLeClic('exiger', 'aal1')).toBeNull()
    expect(refusDuGesteAvantLeClic('exiger', null)).toBeNull()
  })

  it('SEC2-Q2 dans la migration : lever et retirer refusent en 42501 aux mots de l’écran, après l’autorité, avant toute lecture ; exiger ne le demande pas', () => {
    expect(SQL, 'la migration deux_facteurs_exiges, préparée ou exportée').not.toBe('')
    const message = `Accès refusé : ${CODE_AVANT_D_AFFAIBLIR[0].toLowerCase()}${CODE_AVANT_D_AFFAIBLIR.slice(1)}`
    for (const nom of ['lever_deux_facteurs', 'retirer_second_facteur']) {
      const c = corps(nom)
      const autorite = c.indexOf('if not public.deux_facteurs_autorite(p_compte, true) then')
      const condition = c.indexOf(CONDITION)
      // La première lecture ou écriture qui suit : le verrou, puis la table ou GoTrue.
      const premiereLecture = Math.min(...['pg_advisory_xact_lock', 'update public.', 'delete from', 'insert into', 'select ']
        .map((m) => c.indexOf(m, autorite + 1)).filter((i) => i >= 0))
      expect(autorite, nom).toBeGreaterThan(0)
      expect(condition, nom).toBeGreaterThan(autorite)
      expect(condition, nom).toBeLessThan(premiereLecture)
      // Le refus de la condition, juste après elle : ces mots, en 42501.
      const refus = c.slice(condition, c.indexOf('end if;', condition))
      expect(sansApostrophes(refus), nom).toContain(`raise exception '${sansApostrophes(message)}'`)
      expect(refus, nom).toContain("using errcode = '42501'")
      expect(c.split(CONDITION).length - 1, nom).toBe(1)
    }
    expect(corps('exiger_deux_facteurs')).not.toBe('')
    expect(corps('exiger_deux_facteurs')).not.toContain("auth.jwt() ->> 'aal'")
  })

  it('ce que la porte lit se refuse sur une autre forme', () => {
    expect(monExigenceLue({ exigee: true, satisfaite: false, espace: 'cabinet' })).toEqual({ exigee: true, satisfaite: false, espace: 'cabinet' })
    expect(monExigenceLue({ exigee: 'oui', satisfaite: false, espace: null })).toBeNull()
    expect(monExigenceLue({ exigee: true, satisfaite: false, espace: 'equipe' })).toBeNull()
  })
})
