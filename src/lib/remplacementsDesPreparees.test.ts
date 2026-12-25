import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { sansCommentaires } from '../test/blocsSql'
import { lireLeTableau } from '../test/retoursDesPreparees'
import { definitionsSql, fichiersDuSchema, fichiersPrepares } from '../test/schema'

// UNE MIGRATION PRÉPARÉE QUI REMPLACE UNE FONCTION PART DU CORPS EN PRODUCTION LE JOUR DE SON COLLAGE (CLAUDE.md, « Cinq
// chantiers préparés remplacent valider_exercice : chacun part du corps EN PRODUCTION le jour de son collage » ; REPET-Q2 (A),
// réponse du cabinet du 15/11/2026). Sa garde de tête — son bloc `do $garde$` — nomme l'empreinte md5 du corps de chaque
// fonction qu'elle remplace (`create or replace`), tel que la base le porte aujourd'hui : la dernière définition de l'export,
// les retours chariot d'un collage écartés. Un autre remplaçant collé avant elle change ce corps : elle se refuse au lieu de
// l'écraser, et se reprend sur le corps du jour. La garde de la migration de l'inventaire (`validation_de_l_inventaire`, INV3)
// le faisait déjà pour `valider_exercice` (923cfa1b…, son corps de production d'alors), ce que la répétition du 14/11/2026
// avait cru absent ; une mutation d'un caractère de ce corps la fait refuser sur une copie de la réplique. Le 25/11/2026,
// `codes_des_clients` (EXP58-Q2) a remplacé ce corps en production (65df5e35…) : INV3 s'est reprise dessus ; le 26/11/2026,
// `fichier_cite_par_une_ecriture_libre` (254) a remplacé celui de `fichier_fige` (5e7016c0…) : INV3 aussi, sa condition gardée.
//
// Une fonction que l'export n'a pas encore, posée par une préparée que la remplaçante suppose (son « Après », au tableau du banc,
// outils/preparees/tableau.json) : sa garde nomme le corps que pose celle-là (24/12/2026 : la 73, MIXTE5-Q1 (A), reprend la garde
// des parts de la 65 ; le jour où la 65 entre dans l'export, ce corps devient celui de production, et la règle d'hier reprend).
//
// Le scanner part de TOUTES les préparées (supabase/preparees) ; une exception porte sa raison et se compte ; un plancher
// distingue « zéro faute » d'« aveugle » ; des défauts plantés prouvent qu'il voit (une garde sans l'empreinte, l'empreinte
// en commentaire seulement, l'empreinte d'un corps d'hier).

const md5 = (texte: string) => createHash('md5').update(texte, 'utf8').digest('hex')
type Fichier = { chemin: string; texte: string }

/** Le corps tel que la base le garde (`prosrc`) : ce qui suit le délimiteur ouvrant, les retours chariot écartés. */
function corps(definition: string): string {
  const ouverture = /\$(\w*)\$/.exec(definition)!
  return definition.slice(ouverture.index + ouverture[0].length).replace(/\r\n/g, '\n')
}

/** Le bloc `do $garde$ … $garde$` d'une migration, sans ses commentaires ; vide sans garde. */
function garde(texte: string): string {
  return /\bdo\s+\$garde\$([\s\S]*?)\$garde\$/.exec(sansCommentaires(texte))?.[1] ?? ''
}

interface Remplacement {
  migration: string
  fonction: string
  /** L'empreinte du corps en production : la dernière définition de l'export ; nulle pour une fonction que l'export n'a pas. */
  production: string | null
  /** Pour une fonction que l'export n'a pas : l'empreinte du corps que pose la dernière des préparées supposées qui la définit. */
  supposee: string | null
  /** Vrai quand la garde de tête nomme cette empreinte. */
  verifiee: boolean
}

/** Les préparées qu'une préparée suppose : son « Après » au tableau du banc, dans l'ordre de leurs noms ; aucune hors du tableau. */
function prepareesSupposees(p: Fichier, preparees: Fichier[]): Fichier[] {
  const tableau = lireLeTableau().preparees
  const apres = tableau.find((x) => p.chemin.endsWith(`/${x.fichier}`))?.apres ?? []
  const fichiers = apres.map((no) => tableau.find((x) => x.no === no)?.fichier)
  return preparees.filter((f) => fichiers.some((n) => n !== undefined && f.chemin.endsWith(`/${n}`)))
}

function remplacements(preparees: Fichier[], schema: Fichier[],
  supposees: (p: Fichier) => Fichier[] = (p) => prepareesSupposees(p, preparees)): Remplacement[] {
  return preparees.flatMap((p) => {
    const noms = [...new Set([...sansCommentaires(p.texte).matchAll(/create\s+or\s+replace\s+function\s+public\.(\w+)\s*\(/gi)].map((m) => m[1].toLowerCase()))]
    const g = garde(p.texte)
    return noms.map((fonction) => {
      const definitions = definitionsSql(fonction, schema)
      const production = definitions.length === 0 ? null : md5(corps(definitions[definitions.length - 1].definition))
      // Absente de l'export seulement : le corps que pose la dernière des préparées qu'elle suppose (jamais à la place de la production).
      const deSesSupposees = production === null ? definitionsSql(fonction, supposees(p)) : []
      const supposee = deSesSupposees.length === 0 ? null : md5(corps(deSesSupposees[deSesSupposees.length - 1].definition))
      const attendue = production ?? supposee
      const migration = p.chemin.replace(/^.*\/\d{14}_/, '').replace(/\.sql$/, '')
      // L'empreinte comme un mot entier du texte de la garde : seule (`'<md5>'`) ou dans une liste (`'f=<md5>,'`).
      return { migration, fonction, production, supposee, verifiee: attendue !== null && new RegExp(`\\b${attendue}\\b`).test(g) }
    })
  })
}

// Les remplacements dont la garde ne nomme pas le corps en production, chacun avec sa raison : il refuse au collage, et se
// reprend sur le corps du jour (rien ne s'écrase en silence).
const EXCEPTIONS: Record<string, string> = {
  'facture_internationale:enregistrer_facture': 'e7a part du corps d’enregistrer_facture d’acomptes_des_devis (6dc9348c…), repris depuis '
    + 'par A8a puis LM1 : sa garde nomme ce corps d’hier et la migration refuse au collage — à rebaser sur celui du jour (REPET-Q1)',
  // Le temps que le fichier de HR-Q1 (en production depuis le 29/11/2026, sous la version 20261129101029) entre dans l'export :
  // l'exception tombe d'elle-même le jour où il y est.
  ...(fichiersDuSchema().some((f) => /\/\d{14}_honoraires_restaures_avant_la_designation\.sql$/.test(f.chemin)) ? {} : {
    'un_jour_de_forfait_pour_toute_la_chaine:garder_honoraires_factures': 'LM7R-Q1 part du corps de HR-Q1 (4163f6b9…), en production depuis '
      + 'le 29/11/2026 mais pas encore dans l’export, qui porte encore celui de LM7 (079ede9a…) : sa garde nomme le corps de production',
  }),
}

describe('une migration préparée qui remplace une fonction en vérifie le corps en production (REPET-Q2)', () => {
  const liste = remplacements(fichiersPrepares(), fichiersDuSchema())

  it('chaque remplacement : la garde de tête nomme l’empreinte du corps que l’export porte, sauf les exceptions nommées', () => {
    const fautes = liste.filter((r) => !r.verifiee).map((r) => `${r.migration}:${r.fonction}`)
    expect(fautes.sort()).toEqual(Object.keys(EXCEPTIONS).sort())
    for (const raison of Object.values(EXCEPTIONS)) expect(raison.length).toBeGreaterThan(60)
  })

  it('le plancher : il lit les remplacements des préparées, dont les trois d’INV3, valider_exercice au corps de production', () => {
    // Douze le 30/11/2026 : les deux de `paiements_identiques_dans_un_exercice_valide` (NOEAM-Q1, l'import et le remplacement
    // des paiements de l'assurance maladie, à leurs corps de 262 et de 266) entrés ; le plancher à dix. Dix le 01/12/2026, le plancher
    // atteint : les deux de `continuation_des_forfaits` (274) et les deux de `paiements_identiques_dans_un_exercice_valide`
    // (275) rangés dans l'export ; restent deux d'e7a, quatre de B1, un de PC6 et trois d'INV3 (relevé le jour même). Onze le
    // même jour : celui d'ODA-Q1 (ci-dessous) ; puis dix, celui-ci rangé dans l'export (277, par l'outil, le même jour). Six le
    // 03/12/2026 : les quatre de B1 (`trois_cases_de_l_acces`, 285, par l'outil) rangés dans l'export ; restent deux d'e7a, un
    // de PC6 et trois d'INV3. Cinq depuis le 07/12/2026 : PC6 rangée (294), puis celui de la n° 30 (`ecritures_des_sorties`,
    // `ecrire_dotation_amortissement`) entré et rangé dans l'export avec son application ; restent deux d'e7a et trois d'INV3.
    expect(liste.length).toBeGreaterThanOrEqual(5)
    const inv3 = liste.filter((r) => r.migration === 'validation_de_l_inventaire').map((r) => `${r.fonction}:${r.verifiee}`).sort()
    expect(inv3).toEqual(['empreinte_exercice_forme_2:true', 'fichier_fige:true', 'valider_exercice:true'])
    // Le corps de production depuis le 25/11/2026 : celui de `codes_des_clients` (EXP58-Q2, 253), sur lequel INV3 a été reprise
    // le même jour (EXP58Q2-Q3 (A)) ; avant, celui d'`empreinte_des_exercices_forme_2` (923cfa1b…).
    expect(liste.find((r) => r.migration === 'validation_de_l_inventaire' && r.fonction === 'valider_exercice')?.production)
      .toBe('65df5e35dc5d0d82534a9e22eaaa8429')
    // `fichier_fige` en production depuis le 26/11/2026 : celui de `fichier_cite_par_une_ecriture_libre` (RA253, 254), sur
    // lequel INV3 a été reprise le même jour ; avant, celui de `piece_figee_dans_le_stockage` (INAL1, 5372f8d2…).
    expect(liste.find((r) => r.migration === 'validation_de_l_inventaire' && r.fonction === 'fichier_fige')?.production)
      .toBe('5e7016c08bcdda1190d6e56202661113')
    // Aucune préparée ne remplace une fonction que ni l'export ni une préparée qu'elle suppose n'a : un `create or replace` d'une
    // fonction neuve se lirait ici. La seule hors de l'export, le 24/12/2026 : la garde des parts de la 65, que la 73 reprend (son
    // « Après » : la 65), au corps que la 65 pose (94f65129…), que sa garde nomme.
    expect(liste.filter((r) => r.production === null && r.supposee === null)).toEqual([])
    expect(liste.filter((r) => r.production === null).map((r) => `${r.migration}:${r.fonction}:${r.supposee}:${r.verifiee}`))
      .toEqual(['acquisition_avant_les_parts_des_biens:garder_parts_professionnelles_des_biens:94f651290bee1cb429961e23c7a4d3c6:true'])
    // La 131 (`paiement_de_la_dette_reprise`, BIENREPRIS-Q1 (C), préparée le 25/12/2026) reprend le filet de la 75, en production
    // depuis le même jour (337, par l'outil) et rangée dans l'export : sa garde nomme le corps de production (a8eb3128…), pas
    // celui d'une préparée qu'elle supposerait (son « Après » est vide).
    expect(liste.filter((r) => r.migration === 'paiement_de_la_dette_reprise')).toEqual([{
      migration: 'paiement_de_la_dette_reprise', fonction: 'garder_rapprochements_des_pieces_a_la_validation',
      production: 'a8eb312896266fbab74dbced97cae051', supposee: null, verifiee: true,
    }])
    // `continuation_des_forfaits` (LM7RR-Q1, préparée le 30/11/2026, en production depuis le 01/12/2026, 274) : rangée dans
    // l'export, ses deux remplacements (la garde des liens au corps de 268, 55c6c5f7…, et la forme des honoraires au corps de
    // LM4, 01934c5a…) sortent de la liste, et aucune préparée ne remplace plus ces deux fonctions, dont les corps de
    // production sont désormais les siens (346c5b3d…, c6b85fdf…).
    expect(liste.filter((r) => r.migration === 'continuation_des_forfaits')).toEqual([])
    expect(liste.filter((r) => r.fonction === 'garder_honoraires_factures' || r.fonction === 'honoraires_valides')).toEqual([])
    // `paiements_identiques_dans_un_exercice_valide` (NOEAM-Q1, collée le 01/12/2026, 275) : rangée de même, ses deux
    // remplacements (l'import et le remplacement des journées) sortent de la liste.
    expect(liste.filter((r) => r.migration === 'paiements_identiques_dans_un_exercice_valide')).toEqual([])
    // `transmission_d_ailleurs_introuvable` (ODA-Q1, préparée le 01/12/2026, par l'outil) : `abandonner_transmission` au corps
    // de `ventes_du_client` (ef3d14ae…), vérifié en tête ; onze remplacements, le plancher à onze. En production depuis le
    // 01/12/2026 (277, par l'outil) et rangée dans l'export, elle sort de la liste : le plancher redescend à dix, et aucune
    // préparée ne remplace plus `abandonner_transmission`, dont le corps de production est désormais le sien (490a58e2…).
    expect(liste.filter((r) => r.migration === 'transmission_d_ailleurs_introuvable')).toEqual([])
    expect(liste.filter((r) => r.fonction === 'abandonner_transmission')).toEqual([])
    // `trois_cases_de_l_acces` (B1, en production depuis le 03/12/2026, 285, par l'outil) : rangée de même, ses quatre
    // remplacements sortent de la liste ; le plancher redescend à six. `ecritures_des_sorties` (la n° 30, en production le
    // 07/12/2026) : rangée de même, son remplacement d'`ecrire_dotation_amortissement` sort de la liste ; le plancher à cinq.
    expect(liste.filter((r) => r.migration === 'trois_cases_de_l_acces')).toEqual([])
    expect(liste.filter((r) => r.migration === 'ecritures_des_sorties')).toEqual([])
    expect(liste.length).toBeGreaterThanOrEqual(5)
  })

  it('le scanner voit un défaut planté : sans l’empreinte, en commentaire seulement, ou celle d’un corps d’hier', () => {
    const schema: Fichier[] = [
      { chemin: 'supabase/schema/20260101000000_f.sql', texte: 'create function public.f() returns int language sql as $$ select 1 $$;' },
      { chemin: 'supabase/schema/20260102000000_f2.sql', texte: 'create or replace function public.f() returns int language sql as $$ select 2 $$;' },
    ]
    const aujourdhui = md5(' select 2 ')
    const hier = md5(' select 1 ')
    const preparee = (g: string): Fichier => ({
      chemin: 'supabase/preparees/20260103000000_plantee.sql',
      texte: `do $garde$\nbegin\n${g}\nend\n$garde$;\ncreate or replace function public.f() returns int language sql as $$ select 3 $$;`,
    })
    const verdict = (g: string) => remplacements([preparee(g)], schema)[0].verifiee
    expect(verdict(`  if md5(x) is distinct from '${aujourdhui}' then raise exception 'non'; end if;`)).toBe(true)
    expect(verdict('  perform 1;')).toBe(false)
    expect(verdict(`  -- '${aujourdhui}'\n  perform 1;`)).toBe(false)
    expect(verdict(`  if md5(x) is distinct from '${hier}' then raise exception 'non'; end if;`)).toBe(false)
    // L'empreinte hors de la garde de tête (dans la garde de fin) ne compte pas.
    const ailleurs: Fichier = { ...preparee('  perform 1;'), texte: `${preparee('  perform 1;').texte}\ndo $fin$ begin perform '${aujourdhui}'; end $fin$;` }
    expect(remplacements([ailleurs], schema)[0].verifiee).toBe(false)
    // Une fonction que l'export n'a pas, posée par une préparée supposée : la garde nomme son corps à elle ; sans elle, rien ne se
    // vérifie (une fonction neuve, que le plancher refuse).
    const posee: Fichier = { chemin: 'supabase/preparees/20260102000000_g.sql', texte: 'create function public.g() returns int language sql as $$ select 4 $$;' }
    const reprise = (g: string): Fichier => ({
      chemin: 'supabase/preparees/20260103000000_reprise.sql',
      texte: `do $garde$\nbegin\n${g}\nend\n$garde$;\ncreate or replace function public.g() returns int language sql as $$ select 5 $$;`,
    })
    const deLaPosee = `  if md5(x) is distinct from '${md5(' select 4 ')}' then raise exception 'non'; end if;`
    const sur = (g: string, avec: Fichier[]) => remplacements([reprise(g)], schema, () => avec)[0]
    expect(sur(deLaPosee, [posee])).toMatchObject({ production: null, supposee: md5(' select 4 '), verifiee: true })
    expect(sur('  perform 1;', [posee]).verifiee).toBe(false)
    expect(sur(deLaPosee, [])).toMatchObject({ production: null, supposee: null, verifiee: false })
    // Une fonction de l'export garde la règle d'hier : la production, même quand une préparée supposée la redéfinit.
    const autre: Fichier = { chemin: 'supabase/preparees/20260102000000_f3.sql', texte: 'create or replace function public.f() returns int language sql as $$ select 9 $$;' }
    expect(remplacements([preparee(`  if md5(x) is distinct from '${aujourdhui}' then raise exception 'non'; end if;`)], schema, () => [autre])[0])
      .toMatchObject({ production: aujourdhui, supposee: null, verifiee: true })
  })
})
