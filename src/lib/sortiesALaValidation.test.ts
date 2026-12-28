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

/** Une migration des sorties : parmi les préparées, ou dans l'export une fois rangée (07/12/2026) — à un seul des deux endroits. */
function preparee(nom: string): string {
  const f = SOURCES.filter((p) => new RegExp(`(^|/)\\d{14}_${nom}\\.sql$`).test(p.chemin))
  if (f.length !== 1) throw new Error(`La migration ${nom} est introuvable, ou à deux endroits (${f.length}).`)
  return f[0].texte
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

/** La dernière définition d'une fonction AVANT une migration, par la version de son fichier : celle sur laquelle sa garde de tête
 *  a été écrite. Une préparée qui la remplace plus tard (la n° 142, `bien_repris_apres_la_validation`, BIENREPRIS2-Q1 (B), qui
 *  remplace l'écrivain des sorties) n'y entre pas : la garde de la n° 33 dit l'état de la base le jour où elle s'est appliquée. */
function derniereAvant(fonction: string, migration: string): string {
  const version = (chemin: string) => /(\d{14})_[^/]*$/.exec(chemin)?.[1] ?? ''
  const fichier = SOURCES.find((p) => new RegExp(`(^|/)\\d{14}_${migration}\\.sql$`).test(p.chemin))
  if (!fichier) throw new Error(`La migration ${migration} est introuvable.`)
  const d = definitionsSql(fonction, SOURCES.filter((p) => version(p.chemin) < version(fichier.chemin)))
  if (d.length === 0) throw new Error(`La fonction ${fonction} est introuvable avant ${migration}.`)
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
    for (const { fonction, empreinte } of lues) expect(md5(corps(derniereAvant(fonction, 'sorties_a_la_validation'))), fonction).toBe(empreinte)
    // Le contrôle : la définition d'avant n'est pas la dernière quand une préparée suivante remplace l'écrivain (la n° 142).
    expect(md5(corps(derniere('ecrire_sortie_d_immobilisation')))).not.toBe(lues.find((l) => l.fonction === 'ecrire_sortie_d_immobilisation')?.empreinte)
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

/** Le texte hors des corps entre dollars (une fonction remplacée par un retour retire ses lignes en elle, sans rien retirer). */
const horsDesCorps = (texte: string) => texte.replace(/\$(\w*)\$[\s\S]*?\$\1\$/g, '')

// Leurs gardes de tête, qui se refusent tant qu'une préparée suivante est en base, se jugent avec celles de toutes les préparées
// du tableau : retoursDesPreparees.test.ts (06/12/2026).
describe('les retours de 26 et de 30', () => {
  it('ne retirent que ce que leur migration pose', () => {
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
      // Ses paires avec les sources sœurs, nommées (07/12/2026) : les deux qu'elle pose en clair, les trois sous condition.
      'drop constraint if exists ecritures_brouillon_libre_hors_des_sorties;',
      'drop constraint if exists ecritures_brouillon_sortie_hors_de_l_ouverture;',
      'drop constraint if exists ecritures_brouillon_inventaire_hors_des_sorties;',
      'drop constraint if exists ecritures_brouillon_stock_hors_des_sorties;',
      'drop constraint if exists ecritures_brouillon_affectation_hors_des_sorties;',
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
