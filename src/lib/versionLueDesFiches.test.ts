import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { definitionsSql, fichiersDuSchema, fichiersPrepares, indiceSql, migrationRangee } from '../test/schema'
import {
  REFUS_DE_LA_VERSION, VERSION_LUE_DES_FICHES_PREVUE, avecLaVersionLue, estLaFicheChangee, phraseDeLaFicheRelue,
} from './versionLueDesFiches'

// L'ENREGISTREMENT D'UN ARTICLE OU D'UN CONTACT REFUSÉ QUAND LA FICHE A CHANGÉ DEPUIS SA LECTURE (VERSART-Q1 (A), la n° 47,
// préparée le 14/12/2026, pas appliquée) : la règle du module, puis ses mots et leur place confrontés au texte de la migration,
// à son essai, à son retour et au tableau du banc. La base elle-même se juge par supabase/essais/versionLueDesArticlesEtDesContacts.sql,
// sur une réplique (ses mutations y mordent ; `outils/preparees/banc.py seules 47`). Données FICTIVES.

const NOM = 'version_lue_des_articles_et_des_contacts'
const VERSION = '20261214150000'
const RETOUR = `supabase/preparees/retour/20261214150100_retour_${NOM}.sql`
const ESSAI = 'supabase/essais/versionLueDesArticlesEtDesContacts.sql'
// Le texte de la migration, où qu'il soit : préparée aujourd'hui, rangée dans l'export le jour de son application.
const MIGRATION = [...fichiersDuSchema(), ...fichiersPrepares()].find((f) => new RegExp(`/\\d{14}_${NOM}\\.sql$`).test(f.chemin))
const racine = new URL('../../', import.meta.url).pathname
const lire = (chemin: string) => readFileSync(racine + chemin, 'utf8')
const enSql = (texte: string) => texte.replace(/'/g, "''")
const leve = (texte: string) => `raise exception '${enSql(texte)}' using errcode = '22023';`
const definition = (fonction: string) => {
  const trouvees = definitionsSql(fonction, [MIGRATION!])
  expect(trouvees, fonction).toHaveLength(1)
  return trouvees[0].definition.replace(/\s+/g, ' ')
}

describe('la saisie qui part', () => {
  const saisie = { designation: 'Séance', prix_unitaire_ht: 60 }

  it('une modification porte la version lue de sa fiche, nulle pour une fiche jamais modifiée — sous le drapeau seulement', () => {
    expect(avecLaVersionLue(saisie, { modifie_le: '2026-12-14T09:12:33.123456+00:00' }, true))
      .toEqual({ ...saisie, version_lue: '2026-12-14T09:12:33.123456+00:00' })
    expect(avecLaVersionLue(saisie, { modifie_le: null }, true)).toEqual({ ...saisie, version_lue: null })
    // La clé nulle est DONNÉE (la base la compare) : elle n'est pas absente (la base écrirait comme hier).
    expect('version_lue' in avecLaVersionLue(saisie, { modifie_le: null }, true)).toBe(true)
    expect(avecLaVersionLue(saisie, { modifie_le: '2026-12-14T09:12:33.123456+00:00' }, false)).toEqual(saisie)
  })

  it('une création part telle quelle, drapeau levé ou non ; la saisie de l’appelant n’est jamais changée en place', () => {
    expect(avecLaVersionLue(saisie, null, true)).toEqual(saisie)
    expect(avecLaVersionLue(saisie, null, false)).toEqual(saisie)
    const avant = { ...saisie }
    avecLaVersionLue(saisie, { modifie_le: null }, true)
    expect(saisie).toEqual(avant)
  })

  it('une fiche lue sans sa version n’en donne aucune : jamais « nulle » par défaut, qui serait refusée à chaque essai', () => {
    // Le type d'une fiche liée dit `modifie_le` facultatif : une lecture qui ne l'a pas demandée ne prétend rien.
    expect(avecLaVersionLue(saisie, {}, true)).toEqual(saisie)
    expect('version_lue' in avecLaVersionLue(saisie, {}, true)).toBe(false)
    expect('version_lue' in avecLaVersionLue(saisie, { modifie_le: undefined }, true)).toBe(false)
  })

  it('le drapeau est baissé tant que la migration n’est pas rangée dans l’export', () => {
    expect(VERSION_LUE_DES_FICHES_PREVUE).toBe(migrationRangee(NOM))
    expect(VERSION_LUE_DES_FICHES_PREVUE).toBe(false)
  })
})

describe('le refus reconnu, et ce que l’écran dit', () => {
  it('reconnaît « a changé depuis sa lecture » au mot près, pour son genre seulement', () => {
    expect(estLaFicheChangee(new Error(REFUS_DE_LA_VERSION.article.changee), 'article')).toBe(true)
    expect(estLaFicheChangee({ message: REFUS_DE_LA_VERSION.contact.changee }, 'contact')).toBe(true)
    expect(estLaFicheChangee(REFUS_DE_LA_VERSION.article.changee, 'article')).toBe(true)
    expect(estLaFicheChangee(new Error(REFUS_DE_LA_VERSION.article.changee), 'contact')).toBe(false)
    expect(estLaFicheChangee(new Error(REFUS_DE_LA_VERSION.article.illisible), 'article')).toBe(false)
    expect(estLaFicheChangee(new Error('Cet article est retiré : le reprendre avant de le modifier.'), 'article')).toBe(false)
    // Une apostrophe typographique n'est pas le message de la base.
    expect(estLaFicheChangee(new Error(REFUS_DE_LA_VERSION.article.changee.replace("'", '’')), 'article')).toBe(false)
    expect(estLaFicheChangee(null, 'article')).toBe(false)
    expect(estLaFicheChangee(undefined, 'contact')).toBe(false)
    expect(estLaFicheChangee({ message: 42 }, 'contact')).toBe(false)
  })

  it('la fenêtre rouverte sur la fiche relue : le cabinet vouvoyé, le client tutoyé sans pronom', () => {
    expect(phraseDeLaFicheRelue('article', 'cabinet')).toBe('Cet article a changé depuis sa lecture : la fenêtre le montre '
      + 'maintenant tel qu’il est enregistré. Reportez-y la modification voulue, puis enregistrez.')
    expect(phraseDeLaFicheRelue('article', 'client')).toBe('Cet article a changé depuis sa lecture : la fenêtre le montre '
      + 'maintenant tel qu’il est enregistré. Reporte-y la modification voulue, puis enregistre.')
    expect(phraseDeLaFicheRelue('contact', 'cabinet')).toBe('Ce client a changé depuis sa lecture : la fenêtre montre maintenant '
      + 'sa fiche telle qu’elle est enregistrée. Reportez-y la modification voulue, puis enregistrez.')
    expect(phraseDeLaFicheRelue('contact', 'client')).toMatch(/Reporte-y la modification voulue, puis enregistre\.$/)
    for (const genre of ['article', 'contact'] as const) {
      expect(phraseDeLaFicheRelue(genre, 'client')).not.toMatch(/\b(tu|toi|ton|ta|tes|te|vous|votre|vos)\b/i)
      expect(phraseDeLaFicheRelue(genre, 'cabinet')).not.toMatch(/\b(tu|toi|ton|ta|tes|te)\b/i)
    }
  })
})

describe('la migration n° 47, son essai, son retour et le banc disent la même chose', () => {
  it('préparée, pas rangée ; son retour, son essai et sa ligne au tableau du banc existent', () => {
    expect(MIGRATION?.chemin).toBe(`supabase/preparees/${VERSION}_${NOM}.sql`)
    expect(fichiersDuSchema().filter((f) => f.chemin.endsWith(`_${NOM}.sql`))).toEqual([])
    expect(existsSync(racine + RETOUR)).toBe(true)
    expect(existsSync(racine + ESSAI)).toBe(true)
    const tableau = JSON.parse(lire('outils/preparees/tableau.json')) as {
      ordre_de_la_chaine: string[]; preparees: { no: string; fichier: string; retour: string; apres: string[]; essais: string[] }[]
    }
    const ligne = tableau.preparees.find((p) => p.no === '47')
    expect(ligne?.fichier).toBe(`${VERSION}_${NOM}.sql`)
    expect(ligne?.retour).toBe(`20261214150100_retour_${NOM}.sql`)
    expect(ligne?.apres).toEqual([])
    expect(ligne?.essais.slice(0, 3)).toEqual(['versionLueDesArticlesEtDesContacts', 'articles', 'contacts'])
    expect(ligne?.essais).toContain('importContacts')
    expect(tableau.ordre_de_la_chaine).toContain('47')
  })

  it('chaque fonction lève les deux refus du module, une fois chacun, en 22023', () => {
    for (const [fonction, genre] of [['enregistrer_article', 'article'], ['enregistrer_contact', 'contact']] as const) {
      const texte = definition(fonction)
      for (const mots of [REFUS_DE_LA_VERSION[genre].changee, REFUS_DE_LA_VERSION[genre].illisible]) {
        expect(texte.split(leve(mots)), `${fonction} : ${mots}`).toHaveLength(2)
      }
    }
  })

  it('à sa place : dans la branche d’une modification, après « retiré » (et « effacé »), avant les champs ; comparée en timestamptz', () => {
    const article = definition('enregistrer_article')
    const retire = indiceSql(article, "'Cet article est retiré : le reprendre avant de le modifier.'")
    const cle = indiceSql(article, "if p_article ? 'version_lue' then")
    const illisible = indiceSql(article, leve(REFUS_DE_LA_VERSION.article.illisible))
    const change = indiceSql(article, leve(REFUS_DE_LA_VERSION.article.changee))
    const champs = indiceSql(article, '-- 4. La désignation')
    expect(retire).toBeGreaterThan(0)
    expect(cle).toBeGreaterThan(retire)
    expect(illisible).toBeGreaterThan(cle)
    expect(change).toBeGreaterThan(illisible)
    expect(champs).toBeGreaterThan(change)
    // La branche d'une modification : sous le `if p_article_id is not null`, qui se ferme avant les champs.
    expect(article.slice(indiceSql(article, 'if p_article_id is not null then'), champs)).toContain(leve(REFUS_DE_LA_VERSION.article.changee))
    expect(article).toContain("if (p_article->>'version_lue')::timestamptz is distinct from v_existant.modifie_le then")
    expect(article).toContain("not pg_input_is_valid(p_article->>'version_lue', 'timestamptz')")

    const contact = definition('enregistrer_contact')
    const efface = indiceSql(contact, "'Ce contact est effacé : il ne se modifie plus.'")
    const cleContact = indiceSql(contact, "if p_contact ? 'version_lue' then")
    const lien = indiceSql(contact, '-- 4 bis.')
    expect(efface).toBeGreaterThan(indiceSql(contact, "'Ce contact est retiré : le reprendre avant de le modifier.'"))
    expect(cleContact).toBeGreaterThan(efface)
    expect(indiceSql(contact, leve(REFUS_DE_LA_VERSION.contact.changee))).toBeGreaterThan(cleContact)
    expect(lien).toBeGreaterThan(indiceSql(contact, leve(REFUS_DE_LA_VERSION.contact.changee)))
    expect(contact).toContain("if (p_contact->>'version_lue')::timestamptz is distinct from v_existant.modifie_le then")
  })

  it('la garde de tête nomme les deux corps de production et refuse une seconde application ; la garde de fin, les deux neufs', () => {
    const texte = MIGRATION!.texte
    expect(texte).toContain("('public.enregistrer_article(uuid, uuid, jsonb)', '28abb027805d9a4690c60e0bb027344a')")
    expect(texte).toContain("('public.enregistrer_contact(uuid, uuid, jsonb)', '14869272db5d5f6aaf9f51ac289d7140')")
    expect(texte).toContain(`raise exception 'La migration ${NOM} est déjà en base : elle ne s''applique pas deux fois.';`)
    expect(texte).toContain('03e8169fd47c17b11ba0141f876afd77|true|search_path=public|false|true,9564853592223baf08a7f7040fa050c8|true|search_path=public|false|true')
    // Le retour attend les deux corps neufs et rend ceux de production.
    const retour = lire(RETOUR)
    expect(retour).toContain("is distinct from '03e8169fd47c17b11ba0141f876afd77,9564853592223baf08a7f7040fa050c8' then")
    expect(retour).toContain('28abb027805d9a4690c60e0bb027344a|true|search_path=public|false|true,14869272db5d5f6aaf9f51ac289d7140|true|search_path=public|false|true')
    for (const fonction of ['enregistrer_article', 'enregistrer_contact']) {
      const rendues = definitionsSql(fonction, [{ chemin: RETOUR, texte: retour }])
      expect(rendues, fonction).toHaveLength(1)
      expect(rendues[0].definition, fonction).not.toContain("'version_lue'")
    }
  })

  it('par l’outil : ni mot qui retire, ni retour chariot, ni échappement Unicode — la migration comme son retour', () => {
    for (const texte of [MIGRATION!.texte, lire(RETOUR)]) {
      expect(texte).not.toMatch(/\b(drop|delete|truncate)\b/i)
      expect(texte).not.toMatch(/\r/)
      expect(texte).not.toMatch(/\\u/)
    }
  })

  it('l’essai exige les mêmes mots, au mot près', () => {
    const essai = lire(ESSAI)
    expect(essai).toContain(`change_article constant text := '${enSql(REFUS_DE_LA_VERSION.article.changee)}';`)
    expect(essai).toContain(`change_contact constant text := '${enSql(REFUS_DE_LA_VERSION.contact.changee)}';`)
    expect(essai).toContain(`illisible_article constant text := '${enSql(REFUS_DE_LA_VERSION.article.illisible)}';`)
    expect(essai).toContain(`illisible_contact constant text := '${enSql(REFUS_DE_LA_VERSION.contact.illisible)}';`)
  })
})
