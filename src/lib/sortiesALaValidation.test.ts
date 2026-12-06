import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { espaces, sansCommentaires } from '../test/blocsSql'
import { definitionsSql, fichiersDuSchema, fichiersPrepares } from '../test/schema'

// LE FILET DES SORTIES À LA VALIDATION (SORTIE8, la préparée n° 33 `sorties_a_la_validation`) ET LA GARDE DES BIENS SORTIS
// (SORTIE9, la n° 34 `biens_sortis_figes`), confrontés à ce qu'ils redisent (conception 63, § 8). Le filet recompose l'écriture
// d'une sortie par le TEXTE MÊME d'`ecrire_sortie_d_immobilisation` (la n° 30) : le bloc copié se confronte, aux blancs et aux
// commentaires près, à celui de l'écrivain ; les empreintes que sa garde de tête vérifie sont celles des corps que l'export et les
// préparées portent ; ce que la composition lit du bien, la garde (b) de la n° 34 le fige ; chaque retour ne retire que ce que sa
// migration pose. Le comportement se rejoue ailleurs, sur une réplique : supabase/essais/sortiesALaValidation.sql et
// biensSortisFiges.sql (le banc des préparées). Les refus du filet, confrontés au préalable `sorties-a-ecrire` :
// refusDeLaValidation.test.ts.

const md5 = (texte: string) => createHash('md5').update(texte, 'utf8').digest('hex')
/** Le corps tel que la base le garde (`prosrc`) : ce qui suit le délimiteur ouvrant, les retours chariot écartés. */
function corps(definition: string): string {
  const ouverture = /\$(\w*)\$/.exec(definition)
  if (!ouverture) throw new Error('Un corps sans délimiteur.')
  return definition.slice(ouverture.index + ouverture[0].length).replace(/\r\n/g, '\n')
}

const PREPAREES = fichiersPrepares()
const SOURCES = [...fichiersDuSchema(), ...PREPAREES]
const RETOURS = new URL('../../supabase/preparees/retour/', import.meta.url)

function preparee(nom: string): string {
  const f = PREPAREES.find((p) => p.chemin.endsWith(`_${nom}.sql`))
  if (!f) throw new Error(`La préparée ${nom} est introuvable.`)
  return f.texte
}

function retour(nom: string): string {
  const f = readdirSync(RETOURS).find((n) => n.endsWith(`_retour_${nom}.sql`))
  if (!f) throw new Error(`Le retour de ${nom} est introuvable.`)
  return readFileSync(new URL(f, RETOURS), 'utf8')
}

/** La dernière définition d'une fonction, l'export puis les préparées : celle que la base exécutera, les préparées appliquées. */
function derniere(fonction: string): string {
  const d = definitionsSql(fonction, SOURCES)
  if (d.length === 0) throw new Error(`La fonction ${fonction} est introuvable.`)
  return d[d.length - 1].definition
}

/** Les instructions de retrait ou de vidage d'un texte, hors des commentaires. */
const retraits = (texte: string) => [...sansCommentaires(texte).matchAll(/\b(?:drop|delete\s+from|truncate)\b[^;]*;/gi)].map((m) => espaces(m[0]))

const FILET = preparee('sorties_a_la_validation')
const GARDE_DES_BIENS = preparee('biens_sortis_figes')
const DEBUT_DU_BLOC = 'v_compte_amortissement := public.compte_amortissement(v_compte_immobilisation);'
const FIN_DU_BLOC = 'where v_attendue and a.compte is not null and a.centimes > 0'

/** Le bloc de composition d'une définition, du calcul du compte d'amortissement à la condition des lignes attendues, sans ses
 *  commentaires (chacune commente le sien) et au blanc près. */
function blocDeComposition(definition: string): string {
  const debut = definition.indexOf(DEBUT_DU_BLOC)
  const fin = definition.indexOf(FIN_DU_BLOC, debut)
  if (debut < 0 || fin < 0) throw new Error('Le bloc de composition est introuvable.')
  return espaces(sansCommentaires(definition.slice(debut, fin + FIN_DU_BLOC.length)))
}

describe('le filet des sorties (la préparée n° 33) redit l’écrivain de la n° 30', () => {
  const filet = derniere('garder_sorties_a_la_validation')
  const ecrivain = derniere('ecrire_sortie_d_immobilisation')

  it('le bloc de composition est celui de l’écrivain, aux blancs et aux commentaires près — et une dérive d’un caractère se voit', () => {
    expect(blocDeComposition(filet).length).toBeGreaterThan(1500)
    expect(blocDeComposition(filet)).toBe(blocDeComposition(ecrivain))
    // Le contrôle : une instruction de plus, ou un caractère changé (le débit des amortissements pratiqués crédité), dans le bloc
    // de l'écrivain se voit ; un commentaire de plus, non.
    const ajoutee = ecrivain.replace(DEBUT_DU_BLOC, `${DEBUT_DU_BLOC}\n    v_valeur := v_valeur + 1;`)
    const changee = ecrivain.replace("(v_compte_amortissement, 'debit', v_pratiques)", "(v_compte_amortissement, 'credit', v_pratiques)")
    for (const derive of [ajoutee, changee]) {
      expect(derive).not.toBe(ecrivain)
      expect(blocDeComposition(derive)).not.toBe(blocDeComposition(filet))
    }
    expect(blocDeComposition(ecrivain.replace(DEBUT_DU_BLOC, `${DEBUT_DU_BLOC} -- un commentaire de plus`))).toBe(blocDeComposition(filet))
  })

  it('les empreintes de sa garde de tête sont celles des corps que l’export et les préparées portent', () => {
    const garde = /\bdo\s+\$garde\$([\s\S]*?)\$garde\$/.exec(FILET)?.[1] ?? ''
    const lues = [...garde.matchAll(/\('public\.(\w+)\([^)]*\)', '([0-9a-f]{32})'\)/g)].map((m) => ({ fonction: m[1], empreinte: m[2] }))
    expect(lues.map((l) => l.fonction)).toEqual(['amortissement_cumule_continue_centimes', 'compte_amortissement', 'compte_du_role', 'rang_360', 'ecrire_sortie_d_immobilisation'])
    for (const { fonction, empreinte } of lues) expect(md5(corps(derniere(fonction))), fonction).toBe(empreinte)
  })

  it('un déclencheur de contrainte différé, muet sous le rôle de l’API, et aucune instruction de retrait : par l’outil', () => {
    expect(espaces(sansCommentaires(FILET))).toContain('create constraint trigger exercices_valides_sorties_ecrites after insert on public.exercices_valides '
      + "deferrable initially deferred for each row when (current_user <> 'authenticated') execute function public.garder_sorties_a_la_validation();")
    expect(retraits(FILET)).toEqual([])
    expect(FILET).not.toMatch(/[\\\r]/)
  })

  it('son retour ne retire que le déclencheur et sa fonction', () => {
    expect(retraits(retour('sorties_a_la_validation'))).toEqual([
      'drop trigger exercices_valides_sorties_ecrites on public.exercices_valides;',
      'drop function public.garder_sorties_a_la_validation();',
    ])
  })
})

// LES RETOURS SE JOUENT À REBOURS (06/12/2026). Une préparée qui en suppose une autre (« apres » au tableau du banc) lit ses
// objets dans le corps de ses fonctions, que le retour de celle-ci, une fois joué, laisserait en place, chacune levant à son
// premier appel : le retour de la supposée se refuse donc tant qu'une fonction CRÉÉE par une de ses suivantes est en base — sa
// garde de tête les nomme toutes (une préparée retirée à moitié comprise). Le scanner part du tableau entier ; deux retours
// font exception, comptés : celui de B6a (24) juge B6c (25) en lisant le catalogue (les corps et les policies qui nomment ce qu'il
// retire), une autre forme, éprouvée par leur banc ; celui d'INV2 (13) ne connaît encore ni INV4 (16) ni INV3 (17), qui lisent
// `operations_inventaire` dans leurs corps — le même défaut que celui des sorties, hors de ce lot.
const TABLEAU = JSON.parse(readFileSync(new URL('../../outils/preparees/tableau.json', import.meta.url), 'utf8')) as {
  preparees: { no: string; fichier: string; retour: string; apres: string[] }[]
}
const texteDe = (chemin: string) => readFileSync(new URL(`../../supabase/preparees/${chemin}`, import.meta.url), 'utf8')
/** Les fonctions qu'une préparée CRÉE (`create function`, non celles qu'elle remplace) : une seule en base la dit appliquée. */
const fonctionsCreees = (texte: string) => [...new Set([...sansCommentaires(texte).matchAll(/\bcreate\s+function\s+public\.(\w+)\s*\(/gi)].map((m) => m[1]))]
/** La garde de tête d'un retour, sans ses commentaires. */
const gardeDuRetour = (texte: string) => /\bdo\s+\$garde\$([\s\S]*?)\$garde\$/.exec(sansCommentaires(texte))?.[1] ?? ''
/** Ce que la garde du retour de `no` ne nomme pas des fonctions créées par chacune de ses suivantes (`no:fonction`). */
function nonNommees(no: string, retourDeNo: string): string[] {
  const garde = gardeDuRetour(retourDeNo)
  return TABLEAU.preparees.filter((q) => q.apres.includes(no))
    .flatMap((q) => fonctionsCreees(texteDe(q.fichier)).filter((f) => !garde.includes(`'public.${f}(`)).map((f) => `${q.no}:${f}`))
}
const RETOURS_D_UNE_AUTRE_FORME: Record<string, string> = {
  '24': 'le retour de B6a juge B6c en lisant le catalogue (strpos sur les corps et les policies)',
  '13': 'le retour d’INV2 ne connaît encore ni INV4 ni INV3 : hors du lot des sorties, à reprendre avec l’inventaire',
}
/** Le texte hors des corps entre dollars (une fonction remplacée par un retour retire ses lignes en elle, sans rien retirer). */
const horsDesCorps = (texte: string) => texte.replace(/\$(\w*)\$[\s\S]*?\$\1\$/g, '')

describe('les retours des préparées se jouent à rebours (06/12/2026)', () => {
  const supposees = [...new Set(TABLEAU.preparees.flatMap((p) => p.apres))].sort()

  it('le retour d’une préparée que d’autres supposent nomme, dans sa garde, chaque fonction qu’elles créent — deux exceptions, comptées', () => {
    expect(supposees).toEqual(['13', '24', '26', '30'])
    expect(Object.keys(RETOURS_D_UNE_AUTRE_FORME)).toHaveLength(2)
    for (const no of supposees) {
      const p = TABLEAU.preparees.find((x) => x.no === no)
      if (!p) throw new Error(`La préparée ${no} est introuvable.`)
      const manque = nonNommees(no, texteDe(`retour/${p.retour}`))
      // Une exception qui ne manque plus rien se retire de la liste.
      if (no in RETOURS_D_UNE_AUTRE_FORME) expect(manque.length, `${no} : ${RETOURS_D_UNE_AUTRE_FORME[no]}`).toBeGreaterThan(0)
      else expect(manque, `le retour de ${no}`).toEqual([])
    }
  })

  it('la chaîne des sorties : le retour de 26 nomme 30, 33 et 34, celui de 30 nomme 33 — et un nom retiré se voit', () => {
    const r26 = texteDe('retour/20261204220100_retour_sorties_d_immobilisations.sql')
    const r30 = texteDe('retour/20261205000100_retour_ecritures_des_sorties.sql')
    expect(fonctionsCreees(GARDE_DES_BIENS)).toEqual(['garder_bien_sorti_valide', 'garder_bien_sorti'])
    expect(fonctionsCreees(FILET)).toEqual(['garder_sorties_a_la_validation'])
    expect(fonctionsCreees(preparee('ecritures_des_sorties')).sort())
      .toEqual(['ecrire_sortie_d_immobilisation', 'garder_lignes_de_la_sortie', 'garder_sortie_citee_par_une_ecriture'])
    expect(nonNommees('26', r26)).toEqual([])
    expect(nonNommees('30', r30)).toEqual([])
    // Le contrôle : la ligne d'une fonction retirée de la garde, la préparée qui la crée se voit.
    const sansLaGardeB = r26.replace("      ('biens_sortis_figes', 'public.garder_bien_sorti()'),\n", '')
    expect(sansLaGardeB).not.toBe(r26)
    expect(nonNommees('26', sansLaGardeB)).toEqual(['34:garder_bien_sorti'])
    const sansLeFilet = r30.replace("to_regprocedure('public.garder_sorties_a_la_validation()') is not null", 'false')
    expect(sansLeFilet).not.toBe(r30)
    expect(nonNommees('30', sansLeFilet)).toEqual(['33:garder_sorties_a_la_validation'])
  })

  it('les retours de 26 et de 30 ne retirent que ce que leur migration pose', () => {
    expect(retraits(horsDesCorps(retour('sorties_d_immobilisations')))).toEqual([
      'drop table public.sorties_d_immobilisations;',
      'drop function public.garder_sorties_d_immobilisations();',
    ])
    expect(retraits(horsDesCorps(retour('ecritures_des_sorties')))).toEqual([
      'drop trigger ecritures_brouillon_tient_sa_citation_sortie on public.ecritures_brouillon;',
      'drop function public.garder_sortie_citee_par_une_ecriture();',
      'drop trigger ecritures_brouillon_sortie_lignes on public.ecritures_brouillon;',
      'drop trigger ecritures_brouillon_sortie_lignes_retrait on public.ecritures_brouillon;',
      'drop trigger ecritures_brouillon_sortie_lignes_modification on public.ecritures_brouillon;',
      'drop function public.garder_lignes_de_la_sortie();',
      'drop function public.ecrire_sortie_d_immobilisation(uuid, jsonb);',
      'drop column sortie_id;',
      "delete from public.roles_comptables where role in ('valeur_des_immobilisations_cedees', 'produits_des_cessions', 'creances_sur_cessions');",
    ])
  })
})

describe('la garde des biens sortis (la préparée n° 34)', () => {
  const COLONNES_DE_B = ['valeur', 'date_acquisition', 'date_mise_en_service', 'duree_annees', 'nature_id', 'cumul_repris', 'cumul_repris_au']

  it('(b) fige ce que la composition de la sortie lit du bien — le libellé et l’identifiant exceptés, qu’elle ne recompose pas', () => {
    const lues = new Set([...derniere('garder_sorties_a_la_validation').matchAll(/\bv_immo\.(\w+)/g)].map((m) => m[1]))
    lues.delete('libelle')
    lues.delete('id')
    expect([...lues].sort()).toEqual([...COLONNES_DE_B].sort())
    const texte = espaces(sansCommentaires(GARDE_DES_BIENS))
    expect(texte).toContain(`before update of ${COLONNES_DE_B.join(', ')} or delete on public.immobilisations for each row execute function public.garder_bien_sorti();`)
    expect(texte).toContain(`(${COLONNES_DE_B.map((c) => `new.${c}`).join(', ')}) is distinct from (${COLONNES_DE_B.map((c) => `old.${c}`).join(', ')})`)
  })

  it('(a) juge toute mise à jour et tout retrait ; les deux gardes laissent passer la cascade du dossier', () => {
    const texte = espaces(sansCommentaires(GARDE_DES_BIENS))
    expect(texte).toContain('create trigger immobilisations_sortie_figee_par_la_validation before update or delete on public.immobilisations '
      + 'for each row execute function public.garder_bien_sorti_valide();')
    for (const f of ['garder_bien_sorti_valide', 'garder_bien_sorti']) {
      expect(espaces(derniere(f)), f).toContain('if not exists (select 1 from public.dossiers where id = old.dossier_id) then return public.retour_declencheur(tg_op, old, new); end if;')
    }
    expect(retraits(GARDE_DES_BIENS)).toEqual([])
    expect(GARDE_DES_BIENS).not.toMatch(/[\\\r]/)
  })

  it('son retour ne retire que les deux déclencheurs et leurs fonctions, (b) d’abord, retirable seul', () => {
    expect(retraits(retour('biens_sortis_figes'))).toEqual([
      'drop trigger immobilisations_tient_sa_sortie on public.immobilisations;',
      'drop function public.garder_bien_sorti();',
      'drop trigger immobilisations_sortie_figee_par_la_validation on public.immobilisations;',
      'drop function public.garder_bien_sorti_valide();',
    ])
  })
})
