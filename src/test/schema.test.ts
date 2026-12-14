import { createHash } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'
import { contientSql, definitionsSql, derniereDefinitionSql, dernierIndiceSql, fichiersDuSchema, finDuCorps, FormeInconnue, indiceSql, motifDeDefinition } from './schema'

// LA DERNIÈRE DÉFINITION D'UNE FONCTION, CAPITALES COMPRISES (10/11/2026).
//
// `derniereDefinitionSql` ne cherchait que `create (or replace )?function` en minuscules, et la fin du corps à `$$;`.
// La migration acomptes_des_devis écrit `CREATE OR REPLACE FUNCTION public.enregistrer_facture(` … `AS $function$` : les
// tests lisaient la définition de mentions_figees, qu'elle remplace. Ces cas plantent les deux formes, et les deux
// délimiteurs, et exigent la dernière — puis le schéma réel, fonction par fonction.

const fichier = (chemin: string, texte: string) => ({ chemin, texte })

const MINUSCULES = `create or replace function public.f(p int)
returns int language plpgsql as $$
begin
  return 1; -- ancienne
end;
$$;
`
const CAPITALES = `CREATE OR REPLACE FUNCTION public.f(p integer)
 RETURNS integer
 LANGUAGE plpgsql
AS $function$
begin
  return 2; -- dernière
end;
$function$;

create or replace function public.g() returns int language sql as $$ select 3 $$;
`

describe('la dernière définition d’une fonction, capitales comprises', () => {
  it('une définition en capitales après une en minuscules : la dernière, close par son propre délimiteur', () => {
    const definitions = definitionsSql('f', [fichier('a.sql', MINUSCULES), fichier('b.sql', CAPITALES)])
    expect(definitions.map((d) => d.chemin)).toEqual(['a.sql', 'b.sql'])
    const derniere = definitions[1].definition
    expect(derniere).toContain('-- dernière')
    // Close à `$function$`, jamais au `$$;` de `g`, plus loin : l'ancienne lecture s'y arrêtait.
    expect(derniere.endsWith('end;\n')).toBe(true)
    expect(derniere).not.toContain('public.g')
  })

  it('et dans l’autre ordre, la dernière en minuscules', () => {
    const definitions = definitionsSql('f', [fichier('a.sql', CAPITALES), fichier('b.sql', MINUSCULES)])
    expect(definitions.at(-1)).toEqual({ chemin: 'b.sql', definition: MINUSCULES.slice(0, MINUSCULES.lastIndexOf('$$;')) })
  })

  it('deux définitions dans le même fichier : la plus basse dans le texte', () => {
    const definitions = definitionsSql('f', [fichier('a.sql', MINUSCULES + CAPITALES)])
    expect(definitions).toHaveLength(2)
    expect(definitions[1].definition).toContain('-- dernière')
  })

  it('le motif ne prend pas un nom qui commence comme un autre, et accepte les retours à la ligne', () => {
    expect(motifDeDefinition('f').test('create function public.f_bis(')).toBe(false)
    expect(motifDeDefinition('f').test('Create Or Replace\n  Function public.f(')).toBe(true)
  })

  it('un corps sans délimiteur `$…$` avant la fin de l’instruction lève, plutôt que de rendre un texte faux', () => {
    const texte = "create function public.h() returns int language sql as 'select 1'; select $$x$$;"
    expect(() => finDuCorps(texte, 0, 'h')).toThrow(FormeInconnue)
    expect(() => finDuCorps('create function public.h() as $a$ select 1', 0, 'h')).toThrow(/ne se referme pas/)
  })

  it('dans le schéma exporté, enregistrer_facture est celle de facture_deja_payee (MANQ2-Q1, 317), en entier', () => {
    const definitions = definitionsSql('enregistrer_facture', fichiersDuSchema())
    // Depuis le 14/12/2026 : `date_d_emission_exigee` (316) puis `facture_deja_payee` (317), collées dans cet ordre, la 44 reprise
    // sur le corps que pose la 45 ; avant elles, `remises_des_lignes` (311, collée), recopiée de `pg_get_functiondef` comme LM1.
    expect(definitions.at(-1)?.chemin).toMatch(/_facture_deja_payee\.sql$/)
    expect(definitions.at(-2)?.chemin).toMatch(/_date_d_emission_exigee\.sql$/)
    expect(definitions.at(-3)?.chemin).toMatch(/_remises_des_lignes\.sql$/)
    expect(definitions.at(-4)?.chemin).toMatch(/_dossier_du_cabinet\.sql$/)
    expect(definitions.at(-5)?.chemin).toMatch(/_factures_reprises_encaissements\.sql$/)
    // Celle d'avant encore, en capitales (acomptes_des_devis, recopiée de `pg_get_functiondef`) : le motif la lit aussi.
    expect(definitions.at(-6)?.chemin).toMatch(/_acomptes_des_devis\.sql$/)
    expect(definitions.at(-6)?.definition).toMatch(/^CREATE OR REPLACE FUNCTION public\.enregistrer_facture\(/)
    const derniere = derniereDefinitionSql('enregistrer_facture')
    // Le corps, de `as $$` à son délimiteur fermant : 54 586 caractères, md5 ff8f1dd6… — ceux de `prosrc` en production, relevés
    // le 14/12/2026 après le collage de `facture_deja_payee` par `select md5(replace(prosrc, chr(13), '')),
    // length(replace(prosrc, chr(13), '')) from pg_proc` : collé depuis l'éditeur SQL, le corps y garde les retours chariot de
    // ses fins de ligne (55 417 caractères), que les gardes des préparées ôtent avant de comparer (52 498 et 07cc68ea… le
    // 10/12/2026, après RL1 ; 50 190 et a5e2f40e… le 12/11/2026, après LM1 ; 49 957 et 38dda448… le 10/11/2026, avant LM1).
    // LM1, RL1, puis la 45 et la 44, la recopient de `pg_get_functiondef` : son corps s'ouvre par `AS $function$`.
    const corps = derniere.slice(indiceSql(derniere, 'as $function$') + 'as $function$'.length)
    expect(corps).toHaveLength(54586)
    expect(createHash('md5').update(corps).digest('hex')).toBe('ff8f1dd6c498b3c88c4b7163af77bda8')
  })

  it('dans le schéma exporté, enregistrer_parametres_facturation est celle d’adresse_de_reponse (MAIL-REPONSE-Q1, 323), en entier', () => {
    const definitions = definitionsSql('enregistrer_parametres_facturation', fichiersDuSchema())
    // Depuis le 14/12/2026 : `adresse_de_reponse` (323, par l'outil), le dixième rang ; avant elle, `originaux_des_imports` (A8d2a),
    // `iban_hors_des_parametres` (A7-Q3), `logo_des_factures` (A5c1) et `parametres_facturation` (A5a).
    expect(definitions.at(-1)?.chemin).toMatch(/_adresse_de_reponse\.sql$/)
    expect(definitions.at(-2)?.chemin).toMatch(/_originaux_des_imports\.sql$/)
    expect(definitions.at(-3)?.chemin).toMatch(/_iban_hors_des_parametres\.sql$/)
    const derniere = derniereDefinitionSql('enregistrer_parametres_facturation')
    // Le corps, de `as $function$` à son délimiteur fermant : 16 672 caractères, md5 9c951ff2… — ceux de `prosrc` en production,
    // relevés le 14/12/2026 après l'application par `select md5(replace(prosrc, chr(13), '')), length(replace(prosrc, chr(13), ''))
    // from pg_proc` (sans retour chariot : appliquée par l'outil, 16 672 caractères bruts aussi) ; la garde de fin de la migration
    // et la garde de tête de son retour attendent la même empreinte.
    const corps = derniere.slice(indiceSql(derniere, 'as $function$') + 'as $function$'.length)
    expect(corps).toHaveLength(16672)
    expect(createHash('md5').update(corps).digest('hex')).toBe('9c951ff27a44459edf65fdfb43a71d98')
  })

  describe('le schéma réel, fonction par fonction', () => {
    // Le schéma se lit UNE fois, dans un beforeAll (CLAUDE.md : un calcul lourd ne se paie jamais en relevant le délai d'un
    // test) : `derniereDefinitionSql` relit tous les fichiers à chaque appel, et ses 256 appels dépassaient les 5 s d'un test
    // sous la charge de la suite entière (CI du 10/11/2026). `definitionsSql` sur les fichiers lus une fois rend la même
    // dernière définition.
    let noms = new Set<string>()
    const dernieres = new Map<string, string>()
    beforeAll(() => {
      const fichiers = fichiersDuSchema()
      // Les noms que chaque fichier définit, relevés d'un seul passage : `definitionsSql` ne lit, pour un nom, que les
      // fichiers qui le définissent — aucune autre ne peut porter sa définition, et l'ordre des fichiers est gardé. Relire
      // les 5 Mo de l'export pour chacune des 300 fonctions passait le délai du `beforeAll` sous la charge de la barrière.
      const definisPar = fichiers.map((f) =>
        [...f.texte.matchAll(/create\s+(?:or\s+replace\s+)?function\s+public\.(\w+)\(/gi)].map((m) => m[1]))
      noms = new Set(definisPar.flat())
      const fichiersDe = new Map<string, typeof fichiers>()
      definisPar.forEach((definis, i) => {
        for (const nom of new Set(definis.map((n) => n.toLowerCase()))) fichiersDe.set(nom, [...(fichiersDe.get(nom) ?? []), fichiers[i]])
      })
      for (const nom of noms) {
        const definitions = definitionsSql(nom, fichiersDe.get(nom.toLowerCase()) ?? [])
        if (definitions.length > 0) dernieres.set(nom, definitions[definitions.length - 1].definition)
      }
    })

    it('chaque fonction du schéma exporté a un corps qui se referme, et sa dernière définition se lit', () => {
      // Un plancher : zéro faute n'est pas un scanner aveugle (256 fonctions le 10/11/2026).
      expect(noms.size).toBeGreaterThan(250)
      for (const nom of noms) {
        const derniere = dernieres.get(nom)
        expect(derniere, nom).toBeDefined()
        // Le texte rendu ne déborde jamais sur la définition suivante.
        expect([...(derniere ?? '').matchAll(/create\s+(?:or\s+replace\s+)?function\s+public\./gi)], nom).toHaveLength(1)
      }
    })

    it('la lecture unique rend la même dernière définition que derniereDefinitionSql', () => {
      for (const nom of ['enregistrer_facture', 'valider_exercice', 'enregistrer_encaissement']) {
        expect(dernieres.get(nom), nom).toBe(derniereDefinitionSql(nom))
      }
    })
  })
})

describe('les recherches de texte fixe, capitales comprises', () => {
  const texte = 'x\nCREATE OR REPLACE FUNCTION public.f() as $$ $$;\ncreate or replace function public.f() as $$ $$;'

  it('trouvent la forme en capitales comme celle en minuscules, aux positions du texte d’origine', () => {
    expect(indiceSql(texte, 'create or replace function')).toBe(2)
    expect(indiceSql(texte, 'CREATE OR REPLACE FUNCTION', 3)).toBe(dernierIndiceSql(texte, 'create'))
    expect(dernierIndiceSql(texte, 'create or replace function')).toBe(dernierIndiceSql(texte, 'create'))
    expect(contientSql(texte, 'Create Or Replace Function public.f(')).toBe(true)
    expect(contientSql(texte, 'create function')).toBe(false)
    expect(indiceSql(texte, 'create table')).toBe(-1)
  })

  it('gardent les positions du texte d’origine quand un caractère change de longueur en minuscules (le İ de CODEMAIL)', () => {
    // `'İ'.toLowerCase()` rend deux unités : mis en minuscules d'un bloc, le texte décalerait d'une position tout ce qui suit.
    expect('İ'.toLowerCase().length).toBe(2)
    const avant = "translate(n, 'ıİ', 'iI');\n"
    const turc = `${avant}CREATE OR REPLACE FUNCTION public.f() as $$ $$;`
    expect(indiceSql(turc, 'create or replace function')).toBe(avant.length)
    expect(dernierIndiceSql(turc, 'Create Or Replace Function')).toBe(avant.length)
    expect(contientSql(turc, 'translate(n,')).toBe(true)
    expect(indiceSql('İ create function', 'create function')).toBe(2)
  })

  it('refusent un motif dont la mise en minuscules changerait la longueur', () => {
    expect(() => indiceSql('İ create function', 'İ create')).toThrow(FormeInconnue)
    expect(() => dernierIndiceSql('x', 'İ')).toThrow(FormeInconnue)
  })
})
