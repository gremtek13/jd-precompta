import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  FONCTION_DU_RETRAIT, RETRAIT_D_UNE_ECHEANCE_EN_BASE_PREVU, parametresDuRetrait, refusDuRetraitDit,
  retraitSuspenduSurDesPaiementsLusEnPartie,
} from './retraitDUneEcheanceEnBase'
import { COLONNES_DE_LA_VERSION_LUE } from './reunionDesEcheancesEnBase'
import { derniereDefinitionSql } from '../test/schema'
import type { CotisationDeclaree } from './types'

// LE JUMEAU DE LA PRÉPARÉE 215 (COURSES3-Q2 (A) et COURSES3-Q3 (A), `retrait_d_une_echeance_de_cotisation`). La fonction prend le
// verrou partagé de la validation, puis le mouvement que l'écran a lu, puis l'échéance, la confronte à la version que l'écran a lue
// (les onze colonnes de la réunion, la 192) et le mouvement qui la paie à celui qu'il a lu, puis fait le retrait d'hier
// (`supprimer_echeance_cotisation`) à l'identique : ce fichier confronte la version lue de l'écran, le retrait d'hier tel que l'export
// le porte, l'ordre des verrous, et les mots des refus à ceux que les deux essais de la base attendent
// (supabase/essais/retraitDUneEcheanceDeCotisation.sql et retraitDUneEcheanceADeuxSessions.sql, rejoués sur une réplique) — l'écran,
// les essais et la base disent donc la même chose.
const RACINE = new URL('../../', import.meta.url)
const lire = (chemin: string) => readFileSync(new URL(chemin, RACINE), 'utf8')
const PREPAREE = lire('supabase/schema/20261228215000_retrait_d_une_echeance_de_cotisation.sql')
const RETOUR = lire('supabase/preparees/retour/20261228215100_retour_retrait_d_une_echeance_de_cotisation.sql')
const REUNION = lire('supabase/schema/20261228192000_reunion_des_echeances_de_cotisation.sql')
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
// Les trois lignes de la course du mouvement (COURSES3-Q3) : le verrou de la validation, celui du mouvement lu, et le mouvement qui
// paie l'échéance, relu sous le verrou de l'échéance.
const VERROU_VALIDATION = "  perform pg_advisory_xact_lock_shared(hashtextextended('jd.validation_exercice:' || p_dossier_id::text, 0));\n"
const VERROU_LU = '  if p_mouvement_lu is not null then\n'
  + '    select * into v_lu from public.lignes_bancaires l where l.id = p_mouvement_lu and l.dossier_id = p_dossier_id for update;\n'
  + '  end if;\n'
const JUGEMENT = '  select * into v_paye from public.lignes_bancaires l where l.cotisation_id = p_cotisation_id;'

const echeance = (o: Partial<CotisationDeclaree> = {}): CotisationDeclaree => ({
  id: 'e1', dossier_id: 'd', echeance: '2026-03-05', montant_appele: 100, montant_verse: null, montant_csg_crds: null,
  previsionnel: false, created_at: '2026-01-05T09:00:00Z', paiement_personnel_le: null, organisme: null, annee_payee: null,
  nature: null, part_regularisation: null, montant_autres_impots: null, ...o,
})

describe('le drapeau et la préparée', () => {
  it('le drapeau est levé, et la migration rangée dans l’export (la n° 215, collée le 29/12/2026, 352)', () => {
    expect(RETRAIT_D_UNE_ECHEANCE_EN_BASE_PREVU).toBe(true)
    expect(readdirSync(new URL('supabase/schema/', RACINE)).filter((f) => f.includes('retrait_d_une_echeance_de_cotisation'))).toEqual(['20261228215000_retrait_d_une_echeance_de_cotisation.sql'])
    expect(readdirSync(new URL('supabase/preparees/', RACINE)).some((f) => f.includes('retrait_d_une_echeance_de_cotisation'))).toBe(false)
    expect(PREPAREE).toContain(
      `create function public.${FONCTION_DU_RETRAIT}(p_dossier_id uuid, p_cotisation_id uuid, p_lue jsonb, p_mouvement_lu uuid)\n`)
    // Le mouvement lu sans valeur par défaut : un appel qui l'omet ne trouve pas la fonction, jamais lu « aucun ».
    expect(PREPAREE).not.toMatch(/p_mouvement_lu uuid\s+default/i)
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

  it('l’ordre : l’accès avant toute lecture ; le verrou de la validation, le mouvement lu, l’échéance ; la version, le mouvement qui la paie ; le retrait après', () => {
    const acces = CORPS.indexOf('not coalesce(admin_du_dossier(p_dossier_id), false)')
    const validation = CORPS.indexOf(VERROU_VALIDATION)
    const mouvementLu = CORPS.indexOf(VERROU_LU)
    const verrou = CORPS.indexOf('where c.id = p_cotisation_id and c.dossier_id = p_dossier_id for update;')
    const version = CORPS.indexOf('if jsonb_build_object(')
    const jugement = CORPS.indexOf(JUGEMENT)
    const premiereEcriture = Math.min(...['update public.', 'delete from public.'].map((m) => CORPS.indexOf(m)))
    expect(acces).toBeGreaterThan(-1)
    expect(CORPS.indexOf('select ')).toBeGreaterThan(acces)
    // L'ordre de `rapprocher_cotisation` (le mouvement, puis l'échéance) et de la réunion (la 192 : la validation d'abord).
    expect(validation).toBeGreaterThan(acces)
    expect(mouvementLu).toBeGreaterThan(validation)
    expect(verrou).toBeGreaterThan(mouvementLu)
    expect(version).toBeGreaterThan(verrou)
    expect(jugement).toBeGreaterThan(version)
    expect(premiereEcriture).toBeGreaterThan(jugement)
    // Le seul verrou de ligne avant celui de l'échéance : le mouvement lu ; le mouvement qui la paie se lit sans verrou.
    expect(CORPS.slice(0, verrou).match(/for update/g)).toEqual(['for update'])
    expect(JUGEMENT).not.toContain('for update')
    // Les ancres que les mutations de l'essai à deux sessions retirent ou déplacent, au caractère près.
    expect(COURSE).toContain("comparaison constant text := 'if jsonb_build_object(''echeance'', v_cotisation.echeance,';")
    expect(CORPS).toContain("if jsonb_build_object('echeance', v_cotisation.echeance,")
    expect(COURSE).toContain("verrou constant text := 'where c.id = p_cotisation_id and c.dossier_id = p_dossier_id for update;';")
    expect(COURSE).toContain(`jugement constant text := '${JUGEMENT}';`)
    expect(COURSE).toContain("etape_4 constant text := '  -- 4. Le retrait d''hier';")
    expect(CORPS).toContain("  -- 4. Le retrait d'hier")
    expect(COURSE).toContain(`verrou_lu constant text := E'${VERROU_LU.replace(/\n/g, '\\n')}';`)
    expect(COURSE).toContain(`verrou_validation constant text := E'${VERROU_VALIDATION.replace(/'/g, "''").replace(/\n/g, '\\n')}';`)
    expect(COURSE).toContain("avant_echeance constant text := '  select * into v_cotisation from public.cotisations_declarees c';")
    expect(COURSE).toContain("avant_version constant text := '  -- 2. La version lue';")
    expect(CORPS).toContain('  -- 2. La version lue')
  })

  it('le verrou de la validation prend la clé de `cle_validation`, que la garde de tête vérifie aussi', () => {
    const cle = "hashtextextended('jd.validation_exercice:' || p_dossier_id::text, 0)"
    expect(derniereDefinitionSql('cle_validation')).toContain(`select ${cle}`)
    expect(VERROU_VALIDATION).toBe(`  perform pg_advisory_xact_lock_shared(${cle});\n`)
    expect(PREPAREE).toContain("public.cle_validation(v_essai) is distinct from hashtextextended('jd.validation_exercice:' || v_essai::text, 0)")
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
    expect(empreintes.map(([f]) => f)).toEqual(['supprimer_echeance_cotisation', 'admin_du_dossier', 'cle_validation', 'garder_cotisation_valide'])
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
    expect(retour.trim().endsWith(`drop function public.${FONCTION_DU_RETRAIT}(uuid, uuid, jsonb, uuid);`)).toBe(true)
    // Ni le retour ni la garde de fin ne nomment la première forme autrement que pour la dire absente.
    expect(retour).not.toContain('(uuid, uuid, jsonb)')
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

  // Les trois gabarits du mouvement lu (COURSES3-Q3) : le mouvement nommé par son sens et sa date, jamais par son libellé ; un
  // mouvement lu qui n'est pas du dossier nommé ne se nomme pas.
  const DU_MOUVEMENT = [
    "'L''échéance du % est rapprochée du % du %, que la liste n''a pas lu : relisez-la, puis recommencez.'",
    "'L''échéance du % n''est plus rapprochée du % du % que la liste a lu : relisez-la, puis recommencez.'",
    "'L''échéance du % n''est plus rapprochée du mouvement que la liste a lu : relisez-la, puis recommencez.'",
  ]
  it.each(DU_MOUVEMENT)('%s', (gabarit) => {
    expect(CORPS).toContain(gabarit)
  })

  it('le mouvement se nomme par son sens et sa date, jamais par son libellé ; tout refus du mouvement en 23514', () => {
    const jugement = CORPS.slice(CORPS.indexOf(JUGEMENT), CORPS.indexOf("  -- 4. Le retrait d'hier"))
    expect(jugement).not.toMatch(/libelle/)
    expect(jugement.match(/case when v_(paye|lu)\.montant > 0 then 'remboursement' else 'prélèvement' end/g)).toHaveLength(2)
    expect(jugement.match(/raise exception/g)).toHaveLength(3)
    expect(jugement.match(/using errcode = '23514'/g)).toHaveLength(3)
  })

  it('chaque refus que l’essai attend est un message de la fonction ou de la base qu’elle laisse juger', () => {
    const attendus = [
      "L''échéance du 05/03/2026 a changé depuis la lecture de la liste : relisez-la, puis recommencez.",
      "L''échéance du 07/03/2026 a été retirée depuis la lecture de la liste : relisez la liste.",
      "Le retrait ne porte pas l''échéance telle que l''écran l''a lue : rechargez la page.",
      "L''exercice 2025 est validé : cette échéance ne se supprime plus.",
      "L''écriture du mouvement qui paie cette échéance est validée : l''échéance ne se supprime plus.",
      'Accès refusé à ce dossier.',
      "L''échéance du 05/03/2026 est rapprochée du prélèvement du 08/03/2026, que la liste n''a pas lu : relisez-la, puis recommencez.",
      "L''échéance du 05/03/2026 n''est plus rapprochée du prélèvement du 08/03/2026 que la liste a lu : relisez-la, puis recommencez.",
      "L''échéance du 05/03/2026 est rapprochée du prélèvement du 09/03/2026, que la liste n''a pas lu : relisez-la, puis recommencez.",
      "L''échéance du 05/03/2026 n''est plus rapprochée du mouvement que la liste a lu : relisez-la, puis recommencez.",
      "L''échéance du 05/03/2026 est rapprochée du remboursement du 12/03/2026, que la liste n''a pas lu : relisez-la, puis recommencez.",
    ]
    for (const a of attendus) expect(ESSAI).toContain(`'${a}'`)
    expect(CORPS).toContain("'Le retrait ne porte pas l''échéance telle que l''écran l''a lue : rechargez la page.'")
    expect(CORPS).toContain("'L''écriture du mouvement qui paie cette échéance est validée : l''échéance ne se supprime plus.'")
    expect(CORPS).toContain("'Accès refusé à ce dossier.'")
    // Les mutations de l'essai à deux sessions doivent mordre, et l'essai le dit.
    expect(COURSE.match(/'genre', 'mutation'/g)).toHaveLength(6)
    expect(COURSE).toContain('nb_mordent = 6 and nb_mutations = 6')
  })
})

describe('ce que l’onglet envoie', () => {
  it('le dossier, l’échéance, sa version lue — les onze colonnes — et le mouvement lu, nul quand aucun', () => {
    expect(parametresDuRetrait('d', echeance({ organisme: 'urssaf', montant_autres_impots: 2 }), null)).toEqual({
      p_dossier_id: 'd',
      p_cotisation_id: 'e1',
      p_lue: { echeance: '2026-03-05', montant_appele: 100, montant_verse: null, montant_csg_crds: null, previsionnel: false,
        paiement_personnel_le: null, organisme: 'urssaf', annee_payee: null, nature: null, part_regularisation: null, montant_autres_impots: 2 },
      p_mouvement_lu: null,
    })
    expect(parametresDuRetrait('d', echeance(), { id: 'l-7' }).p_mouvement_lu).toBe('l-7')
    // Le paramètre est toujours là : la fonction n'en a pas de valeur par défaut.
    expect(Object.keys(parametresDuRetrait('d', echeance(), null))).toEqual(['p_dossier_id', 'p_cotisation_id', 'p_lue', 'p_mouvement_lu'])
  })

  it('les paiements lus en partie : le retrait suspendu, dit aux mots de la création suspendue, sans tutoiement', () => {
    expect(retraitSuspenduSurDesPaiementsLusEnPartie('500 lignes sur 812'))
      .toBe('Retrait suspendu : les paiements des échéances n’ont pas pu être lus en entier (500 lignes sur 812) ; rechargez la page.')
  })

  it('une colonne que la lecture ne portait pas reste absente — la base refuse (22023), jamais ne la lit nulle', () => {
    const sansDescription: CotisationDeclaree = {
      id: 'e1', dossier_id: 'd', echeance: '2026-03-05', montant_appele: 100, montant_verse: null, montant_csg_crds: null,
      previsionnel: false, created_at: '2026-01-05T09:00:00Z', paiement_personnel_le: null,
    }
    expect(Object.keys(parametresDuRetrait('d', sansDescription, null).p_lue)).toEqual(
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
