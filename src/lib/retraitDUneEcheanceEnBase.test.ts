import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  FONCTION_DU_RETRAIT, RETRAIT_D_UNE_ECHEANCE_EN_BASE_PREVU, parametresDuRetrait, refusDuRetraitDit,
} from './retraitDUneEcheanceEnBase'
import { COLONNES_DE_LA_VERSION_LUE } from './reunionDesEcheancesEnBase'
import { derniereDefinitionSql } from '../test/schema'
import type { CotisationDeclaree } from './types'

// LE JUMEAU DE LA PRÉPARÉE 215 (COURSES3-Q2 (A), `retrait_d_une_echeance_de_cotisation`). La fonction prend l'échéance sous son
// verrou, la confronte à la version que l'écran a lue (les onze colonnes de la réunion, la 192), puis fait le retrait d'hier
// (`supprimer_echeance_cotisation`) à l'identique : ce fichier confronte la version lue de l'écran, le retrait d'hier tel que l'export
// le porte, et les mots des refus à ceux que les deux essais de la base attendent (supabase/essais/retraitDUneEcheanceDeCotisation.sql
// et retraitDUneEcheanceADeuxSessions.sql, rejoués sur une réplique) — l'écran, les essais et la base disent donc la même chose.
const RACINE = new URL('../../', import.meta.url)
const lire = (chemin: string) => readFileSync(new URL(chemin, RACINE), 'utf8')
const PREPAREE = lire('supabase/preparees/20261228215000_retrait_d_une_echeance_de_cotisation.sql')
const RETOUR = lire('supabase/preparees/retour/20261228215100_retour_retrait_d_une_echeance_de_cotisation.sql')
const REUNION = lire('supabase/preparees/20261228192000_reunion_des_echeances_de_cotisation.sql')
const ESSAI = lire('supabase/essais/retraitDUneEcheanceDeCotisation.sql')
const COURSE = lire('supabase/essais/retraitDUneEcheanceADeuxSessions.sql')
const sansCommentaires = (sql: string) => sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n')
const blancs = (s: string) => s.replace(/\s+/g, ' ').trim()
const md5 = (s: string) => createHash('md5').update(s, 'utf8').digest('hex')
/** Le corps tel que la base le garde (`prosrc`) : ce qui suit le délimiteur ouvrant, les retours chariot écartés. */
const corpsDe = (definition: string) => {
  const ouverture = /\$(\w*)\$/.exec(definition)!
  return definition.slice(ouverture.index + ouverture[0].length).replace(/\r\n/g, '\n')
}
/** Le corps de la fonction que pose la préparée, de son délimiteur ouvrant au fermant. */
const CORPS = /\nas \$\$\n([\s\S]*?)\n\$\$;\n/.exec(PREPAREE)?.[1] ?? ''

const echeance = (o: Partial<CotisationDeclaree> = {}): CotisationDeclaree => ({
  id: 'e1', dossier_id: 'd', echeance: '2026-03-05', montant_appele: 100, montant_verse: null, montant_csg_crds: null,
  previsionnel: false, created_at: '2026-01-05T09:00:00Z', paiement_personnel_le: null, organisme: null, annee_payee: null,
  nature: null, part_regularisation: null, montant_autres_impots: null, ...o,
})

describe('le drapeau et la préparée', () => {
  it('le drapeau est baissé, et la préparée n’est pas dans l’export (pas appliquée)', () => {
    expect(RETRAIT_D_UNE_ECHEANCE_EN_BASE_PREVU).toBe(false)
    expect(readdirSync(new URL('supabase/schema/', RACINE)).some((f) => f.includes('retrait_d_une_echeance_de_cotisation'))).toBe(false)
    expect(PREPAREE).toContain(`create function public.${FONCTION_DU_RETRAIT}(p_dossier_id uuid, p_cotisation_id uuid, p_lue jsonb)`)
    expect(CORPS).not.toBe('')
  })

  it('les colonnes de la version lue sont celles de la réunion (la 192), que la fonction exige toutes', () => {
    const tableau = (texte: string) => {
      const m = /c_lues constant text\[\] := array\[([^\]]+)\]/.exec(texte)
      return m ? [...m[1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]) : null
    }
    expect(tableau(PREPAREE)).toEqual([...COLONNES_DE_LA_VERSION_LUE])
    expect(tableau(REUNION)).toEqual([...COLONNES_DE_LA_VERSION_LUE])
    // La ligne relue sous le verrou se compare colonne par colonne, les onze, ni plus ni moins.
    const comparees = /if jsonb_build_object\(([\s\S]*?)\)\s+is distinct from/.exec(CORPS)?.[1] ?? ''
    expect([...comparees.matchAll(/'([a-z_]+)', v_cotisation\.([a-z_]+)/g)].map((x) => (x[1] === x[2] ? x[1] : `${x[1]}≠${x[2]}`)))
      .toEqual([...COLONNES_DE_LA_VERSION_LUE])
  })

  it('l’ordre : l’accès avant toute lecture, puis le verrou de l’échéance du dossier nommé, la version, et le retrait seulement après', () => {
    const acces = CORPS.indexOf('not coalesce(admin_du_dossier(p_dossier_id), false)')
    const verrou = CORPS.indexOf('where c.id = p_cotisation_id and c.dossier_id = p_dossier_id for update;')
    const version = CORPS.indexOf('if jsonb_build_object(')
    const premiereEcriture = Math.min(...['update public.', 'delete from public.'].map((m) => CORPS.indexOf(m)))
    expect(acces).toBeGreaterThan(-1)
    expect(CORPS.indexOf('select ')).toBeGreaterThan(acces)
    expect(verrou).toBeGreaterThan(acces)
    expect(version).toBeGreaterThan(verrou)
    expect(premiereEcriture).toBeGreaterThan(version)
    // Les deux ancres que les mutations de l'essai à deux sessions retirent.
    expect(COURSE).toContain("comparaison constant text := 'if jsonb_build_object(''echeance'', v_cotisation.echeance,';")
    expect(CORPS).toContain("if jsonb_build_object('echeance', v_cotisation.echeance,")
    expect(COURSE).toContain("verrou constant text := 'where c.id = p_cotisation_id and c.dossier_id = p_dossier_id for update;';")
  })

  it('après la version, le retrait d’hier à l’identique : le corps de supprimer_echeance_cotisation que l’export porte', () => {
    const hier = corpsDe(derniereDefinitionSql('supprimer_echeance_cotisation'))
    const debut = 'select * into v_ligne from public.lignes_bancaires where cotisation_id = p_cotisation_id for update;'
    const fin = 'return v_nb;'
    const section = (t: string) => blancs(sansCommentaires(t.slice(t.indexOf(debut), t.indexOf(fin) + fin.length)))
    expect(hier.indexOf(debut)).toBeGreaterThan(-1)
    expect(section(CORPS)).toBe(section(hier))
    // Le corps d'hier est celui que la garde de tête suppose, à son empreinte.
    expect(md5(hier)).toBe('36b6ae1d6d97a3d454f5532f626f99aa')
  })

  it('les empreintes de la garde de tête sont celles des corps que l’export porte', () => {
    const garde = /do \$garde\$([\s\S]*?)\$garde\$;/.exec(PREPAREE)?.[1] ?? ''
    const empreintes = [...garde.matchAll(/\('([a-z_]+)\(([a-z, ]*)\)', '([0-9a-f]{32})'\)/g)].map((m) => [m[1], m[3]])
    expect(empreintes.map(([f]) => f)).toEqual(['supprimer_echeance_cotisation', 'admin_du_dossier', 'garder_cotisation_valide'])
    for (const [fonction, empreinte] of empreintes) expect(md5(corpsDe(derniereDefinitionSql(fonction))), fonction).toBe(empreinte)
  })

  it('la préparée ne retire qu’une échéance et son écriture, comme hier, et se colle ; son retour retire la fonction, et elle seule', () => {
    const corps = sansCommentaires(PREPAREE)
    expect(corps.match(/\bdelete from\b/gi)).toEqual(['delete from', 'delete from'])
    expect(corps).toContain('delete from public.cotisations_declarees where id = p_cotisation_id;')
    expect(corps).not.toMatch(/\b(drop|truncate|alter table|insert into)\b/i)
    expect(PREPAREE).toMatch(/^-- À COLLER par le cabinet/m)
    // Une fonction de plus : `supprimer_echeance_cotisation` n'est ni remplacée ni retirée.
    expect(corps).not.toMatch(/create\s+or\s+replace/i)
    expect(PREPAREE).toContain('security invoker')
    const retour = sansCommentaires(RETOUR)
    expect(retour.match(/\bdrop\b/gi)).toEqual(['drop'])
    expect(retour.trim().endsWith(`drop function public.${FONCTION_DU_RETRAIT}(uuid, uuid, jsonb);`)).toBe(true)
    // Le retour ne retire que le corps que la migration a posé : son empreinte, celle de la garde de fin.
    const posee = /is distinct from '([0-9a-f]{32})' then\s+raise exception 'retrait_d_une_echeance_de_cotisation : la fonction posée/.exec(PREPAREE)?.[1]
    expect(posee).toBe(md5('\n' + CORPS + '\n'))
    expect(RETOUR).toContain(`is distinct from '${posee}' then`)
  })
})

describe('les refus de la base, aux mots de la réunion (la 192), que les essais attendent', () => {
  // Les deux gabarits de la version lue, mot pour mot ceux de la 192.
  const GABARITS = [
    "'L''échéance du % a été retirée depuis la lecture de la liste : relisez la liste.'",
    "'L''échéance du % a changé depuis la lecture de la liste : relisez-la, puis recommencez.'",
  ]
  it.each(GABARITS)('%s', (gabarit) => {
    expect(CORPS).toContain(gabarit)
    expect(REUNION).toContain(gabarit)
  })

  it('chaque refus que l’essai attend est un message de la fonction ou de la base qu’elle laisse juger', () => {
    const attendus = [
      "L''échéance du 05/03/2026 a changé depuis la lecture de la liste : relisez-la, puis recommencez.",
      "L''échéance du 07/03/2026 a été retirée depuis la lecture de la liste : relisez la liste.",
      "Le retrait ne porte pas l''échéance telle que l''écran l''a lue : rechargez la page.",
      "L''exercice 2025 est validé : cette échéance ne se supprime plus.",
      "L''écriture du mouvement qui paie cette échéance est validée : l''échéance ne se supprime plus.",
      'Accès refusé à ce dossier.',
    ]
    for (const a of attendus) expect(ESSAI).toContain(`'${a}'`)
    expect(CORPS).toContain("'Le retrait ne porte pas l''échéance telle que l''écran l''a lue : rechargez la page.'")
    expect(CORPS).toContain("'L''écriture du mouvement qui paie cette échéance est validée : l''échéance ne se supprime plus.'")
    expect(CORPS).toContain("'Accès refusé à ce dossier.'")
    // Les mutations de l'essai à deux sessions doivent mordre, et l'essai le dit.
    expect(COURSE.match(/'genre', 'mutation'/g)).toHaveLength(2)
  })
})

describe('ce que l’onglet envoie', () => {
  it('le dossier, l’échéance, et sa version lue — les onze colonnes', () => {
    expect(parametresDuRetrait('d', echeance({ organisme: 'urssaf', montant_autres_impots: 2 }))).toEqual({
      p_dossier_id: 'd',
      p_cotisation_id: 'e1',
      p_lue: { echeance: '2026-03-05', montant_appele: 100, montant_verse: null, montant_csg_crds: null, previsionnel: false,
        paiement_personnel_le: null, organisme: 'urssaf', annee_payee: null, nature: null, part_regularisation: null, montant_autres_impots: 2 },
    })
  })

  it('une colonne que la lecture ne portait pas reste absente — la base refuse (22023), jamais ne la lit nulle', () => {
    const sansDescription: CotisationDeclaree = {
      id: 'e1', dossier_id: 'd', echeance: '2026-03-05', montant_appele: 100, montant_verse: null, montant_csg_crds: null,
      previsionnel: false, created_at: '2026-01-05T09:00:00Z', paiement_personnel_le: null,
    }
    expect(Object.keys(parametresDuRetrait('d', sansDescription).p_lue)).toEqual(
      ['echeance', 'montant_appele', 'montant_verse', 'montant_csg_crds', 'previsionnel', 'paiement_personnel_le'])
    expect(ESSAI).toContain('7. une version lue sans toutes ses colonnes (22023)')
  })
})

describe('le refus de la base, dit à l’écran', () => {
  it('« Rien n’a été retiré : », puis le message, sa première lettre en minuscule', () => {
    expect(refusDuRetraitDit('L\'échéance du 05/03/2026 a changé depuis la lecture de la liste : relisez-la, puis recommencez.'))
      .toBe('Rien n’a été retiré : l\'échéance du 05/03/2026 a changé depuis la lecture de la liste : relisez-la, puis recommencez.')
    expect(refusDuRetraitDit(' Accès refusé à ce dossier. ')).toBe('Rien n’a été retiré : accès refusé à ce dossier.')
  })
})
