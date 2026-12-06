import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { TROIS_CASES_EXPORTEES } from './troisCasesDeLAcces'
import { SITUATIONS_PUBLIEES_EXPORTEES } from './situationsPubliees'
import { CASE_DOSSIER_PREVUE, colonnesAvecLaCaseDossier } from './caseDossier'
import {
  CASES_DE_B1, CASES_SANS_EFFET, DOMAINES, casesSansEffetSelon, ceQueDitLaCaseSansEffet, definitionDe, demandeDeChangement, demandeDeChangementSelon,
  demandeDeChangementSelonLaForme, domainesSelon, domainesSelonLaCaseDossier, domainesSelonLesMigrations, droitsDeLaLigne, droitsParDossier,
  formeDeChangerDroitsAcces, formeDeChangerDroitsAccesSelon, gesteDeLaCase,
} from './droitsAcces'

// LES TROIS CASES DE B1 (espace client, ligne 51.5, étape B1) : le drapeau, ses deux états, et les mots de l'écran
// confrontés au texte de la migration (supabase/schema/20261203154947_trois_cases_de_l_acces.sql, en production depuis le
// 03/12/2026) et de son retour. L'essai en base : supabase/essais/troisCasesDeLAcces.sql.
const RACINE = process.cwd()
const MIGRATION = readFileSync(resolve(RACINE, 'supabase/schema/20261203154947_trois_cases_de_l_acces.sql'), 'utf8')
const RETOUR = readFileSync(resolve(RACINE, 'supabase/preparees/retour/20261107140100_retour_trois_cases_de_l_acces.sql'), 'utf8')

// LA LECTURE DES DROITS DU CLIENT (AuthContext), DRAPEAU LEVÉ : la constante des colonnes se choisit au chargement du module,
// et AuthContext.test.tsx joue l'état d'avant (les deux drapeaux baissés). Levée, une colonne mal nommée ferait échouer la
// lecture, et l'échec, tombant du côté fermé, retirerait au client tous ses droits : la liste se confronte ici aux cases que
// l'export pose sur `memberships`, migration après migration, dans leur ordre — « Dossier » (B6a, 296) comprise, que
// `colonnesAvecLaCaseDossier` ajoute sous son drapeau.
describe('les trois cases de B1 : la lecture des droits du client, drapeau levé', () => {
  it('nomme chaque case `droit_*` de `memberships` dans l’export, dans l’ordre des migrations, et rien d’autre', () => {
    const source = readFileSync(resolve(RACINE, 'src/context/AuthContext.tsx'), 'utf8')
    const levee = /TROIS_CASES_EXPORTEES\s*\?\s*(?:colonnesAvecLaCaseDossier\(\s*)?'([^']+)'/.exec(source)?.[1]
    expect(levee, 'la branche levée de COLONNES_DES_DROITS').toBeDefined()
    const schema = resolve(RACINE, 'supabase/schema')
    const cases: string[] = []
    for (const nom of readdirSync(schema).filter((n) => n.endsWith('.sql')).sort()) {
      const texte = readFileSync(resolve(schema, nom), 'utf8')
      for (const bloc of texte.matchAll(/alter\s+table\s+(?:public\.)?memberships\b([^;]*);/gi)) {
        for (const m of bloc[1].matchAll(/add\s+column\s+(?:if\s+not\s+exists\s+)?(droit_\w+)/gi)) cases.push(m[1].toLowerCase())
      }
    }
    expect(cases).toEqual(['droit_ventes', 'droit_banque', 'droit_caisse', 'droit_comptes', 'droit_achats', 'droit_frais', 'droit_documents',
      'droit_dossier'])
    expect(CASE_DOSSIER_PREVUE).toBe(true)
    expect(colonnesAvecLaCaseDossier(levee!, CASE_DOSSIER_PREVUE).split(',').map((c) => c.trim())).toEqual(['dossier_id', ...cases])
  })
})

describe('les trois cases de B1 : le drapeau', () => {
  it('suit l’export, et ne se lève qu’après C4a', () => {
    const exportee = readdirSync(resolve(RACINE, 'supabase/schema')).some((f) => /^\d{14}_trois_cases_de_l_acces\.sql$/.test(f))
    expect(TROIS_CASES_EXPORTEES).toBe(exportee)
    expect(!TROIS_CASES_EXPORTEES || SITUATIONS_PUBLIEES_EXPORTEES).toBe(true)
  })

  it('les cases de l’onglet, état par état ; baissé, l’onglet d’hier', () => {
    const noms = (comptes: boolean, trois: boolean) => domainesSelonLesMigrations(comptes, trois).map((d) => d.domaine)
    expect(noms(false, false)).toEqual(['ventes', 'banque', 'caisse'])
    expect(noms(true, false)).toEqual(['ventes', 'banque', 'caisse', 'comptes'])
    expect(noms(true, true)).toEqual(['ventes', 'banque', 'caisse', 'comptes', 'achats', 'frais', 'documents'])
    expect(domainesSelon(true).map((d) => d.domaine)).toEqual(noms(true, false))
    // Depuis B6a (296), la case « Dossier » en plus, en dernière (caseDossierEcrans.test.ts) ; avant elle, les sept de B1.
    expect(DOMAINES).toEqual(domainesSelonLaCaseDossier(SITUATIONS_PUBLIEES_EXPORTEES, TROIS_CASES_EXPORTEES, CASE_DOSSIER_PREVUE))
    expect(DOMAINES.slice(0, -1)).toEqual(domainesSelonLesMigrations(SITUATIONS_PUBLIEES_EXPORTEES, TROIS_CASES_EXPORTEES))
    for (const d of CASES_DE_B1) expect(definitionDe(d).colonne).toBe(`droit_${d}`)
    // Depuis le 03/12/2026 (B2, B4 et B7 en production), aucune n'est plus sans effet ; avant, les trois, puis une à une.
    expect(CASES_SANS_EFFET).toEqual([])
    expect(casesSansEffetSelon(false, false, false)).toEqual(['achats', 'frais', 'documents'])
    expect(casesSansEffetSelon(true, true, false)).toEqual(['frais'])
    expect(casesSansEffetSelon(true, false, true)).toEqual(['achats'])
    expect(casesSansEffetSelon(false, true, true)).toEqual(['documents'])
  })

  it('la forme de changer_droits_acces : à huit sous B1, et le seul droit cliqué non nul', () => {
    expect([formeDeChangerDroitsAcces(false, false), formeDeChangerDroitsAcces(true, false), formeDeChangerDroitsAcces(true, true)])
      .toEqual([4, 5, 8])
    expect(demandeDeChangementSelonLaForme(8, 'm1', 'frais', true)).toEqual({
      p_membership_id: 'm1', p_ventes: null, p_banque: null, p_caisse: null, p_comptes: null, p_achats: null, p_frais: true,
      p_documents: null,
    })
    expect(demandeDeChangementSelonLaForme(8, 'm1', 'ventes', false)).toMatchObject({ p_ventes: false, p_achats: null })
    expect(Object.keys(demandeDeChangementSelonLaForme(5, 'm1', 'comptes', true))).not.toContain('p_achats')
    expect(Object.keys(demandeDeChangementSelonLaForme(4, 'm1', 'caisse', true))).not.toContain('p_comptes')
    expect(demandeDeChangementSelon(true, 'm1', 'comptes', true)).toEqual(demandeDeChangementSelonLaForme(5, 'm1', 'comptes', true))
    // Depuis B6a (296), la forme à neuf : `p_dossier` part aussi, nul (caseDossierEcrans.test.ts).
    expect(demandeDeChangement('m1', 'banque', true)).toEqual(demandeDeChangementSelonLaForme(
      formeDeChangerDroitsAccesSelon(SITUATIONS_PUBLIEES_EXPORTEES, TROIS_CASES_EXPORTEES, CASE_DOSSIER_PREVUE), 'm1', 'banque', true))
  })

  it('seul `true` accorde ; deux lignes du même dossier, un droit sur les DEUX', () => {
    expect(droitsDeLaLigne({ droit_achats: true, droit_frais: 'true', droit_documents: 1 }))
      .toMatchObject({ achats: true, frais: false, documents: false })
    expect(droitsParDossier([
      { dossier_id: 'd', droit_achats: true, droit_frais: true, droit_documents: false },
      { dossier_id: 'd', droit_achats: true, droit_frais: false, droit_documents: true },
    ]).d).toMatchObject({ achats: true, frais: false, documents: false })
  })

  it('aucune garde : les deux gestes ; chaque phrase dit qu’elle ne change encore rien, et l’étape qui s’en servira', () => {
    // Les phrases d'avant leurs migrations (toutes en production depuis le 03/12/2026), éprouvées tant que leur code existe.
    const etapes = { achats: 'B4', frais: 'B7', documents: 'B2' } as const
    for (const d of CASES_DE_B1) {
      expect(gesteDeLaCase(d, { etat: 'non_bascule' }, { etat: 'en_engagement', statut: 'exonere' })).toMatchObject({ cocher: true, decocher: true })
      const phrase = ceQueDitLaCaseSansEffet(d)
      expect(phrase).toContain(`« ${definitionDe(d).libelle} »`)
      expect(phrase).toContain('ne change encore rien')
      expect(phrase).toContain(`(étape ${etapes[d]})`)
    }
  })
})

describe('les trois cases de B1 : les mots de l’écran confrontés à la migration', () => {
  it('la forme à huit, ses paramètres et le refus qui nomme les sept cases, dans l’ordre de l’onglet', () => {
    expect(MIGRATION).toContain('p_comptes boolean, p_achats boolean, p_frais boolean, p_documents boolean)')
    const cles = Object.keys(demandeDeChangementSelonLaForme(8, 'm1', 'achats', true))
    for (const cle of cles) expect(MIGRATION).toMatch(new RegExp(`\\b${cle} (uuid|boolean)\\b`))
    const libelles = domainesSelonLesMigrations(true, true).map((d) => `« ${d.libelle} »`)
    expect(MIGRATION).toContain(`Aucun droit à changer : précise ${libelles.slice(0, -1).join(', ')} ou ${libelles.at(-1)}.`)
  })

  it('chaque case : sa colonne fausse par défaut, son mot dans client_du_dossier et droits_sur_le_dossier, ce qu’elle ouvrira dans son commentaire', () => {
    for (const d of CASES_DE_B1) {
      expect(MIGRATION).toContain(`add column droit_${d} boolean not null default false`)
      expect(MIGRATION).toContain(`when '${d}' then m.droit_${d}`)
      expect(MIGRATION).toContain(`'${d}', public.admin_du_dossier(p_dossier_id) or public.client_du_dossier(p_dossier_id, '${d}')`)
      const commentaire = MIGRATION.slice(MIGRATION.indexOf(`comment on column public.memberships.droit_${d} is`))
      expect(commentaire.slice(0, commentaire.indexOf("';"))).toContain(definitionDe(d).ouvrira.replace(/’/g, "''"))
    }
  })

  it('le retour : les trois colonnes et la forme à huit, refusé sous une case cochée', () => {
    expect(RETOUR).toContain('drop function public.changer_droits_acces(uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean);')
    expect(RETOUR).toMatch(/drop column droit_achats,\s+drop column droit_frais,\s+drop column droit_documents;/i)
    expect(RETOUR).toContain('where m.droit_achats or m.droit_frais or m.droit_documents')
  })
})
