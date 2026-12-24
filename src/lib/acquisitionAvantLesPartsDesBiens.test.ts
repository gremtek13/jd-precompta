import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  MOTIF_DE_LA_DATE_SANS_LES_PARTS, REFUS_DE_L_ACQUISITION_APRES_UNE_PART, refusDeLaDateDAcquisition,
} from './acquisitionAvantLesPartsDesBiens'
import {
  PART_PROFESSIONNELLE_DES_BIENS_PREVUE, PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES, type PartProfessionnelleEnBase,
  type PartsProfessionnellesDesBiens,
} from './partProfessionnelleDesBiens'
import { partsProfessionnellesPourLesMoteurs, partsProfessionnellesPourLesMoteursSelon } from './partProfessionnelleDesBiensDesMoteurs'
import type { LectureDesPartsProfessionnelles } from './partProfessionnelleDesBiensLecture'
import { lireLeTableau } from '../test/retoursDesPreparees'

// LA DATE D'ACQUISITION D'UN BIEN NE PASSE PAS APRÈS SES PARTS PROFESSIONNELLES (MIXTE5-Q1 (A) ; la préparée 73) : la règle que
// la fiche d'un bien dit avant le clic, confrontée au texte de la préparée — ses mots, sa comparaison stricte, la plus ancienne
// année, le WHEN — et à son essai ; la garde des parts de la 65 reprise à un ajout près (la date relue sous le verrou), que le
// retour rend à l'octet ; le drapeau de la 65, dans ses deux états. Ce que la base fait de la garde, l'essai le joue :
// supabase/essais/acquisitionAvantLesPartsDesBiens.sql (la course entre deux sessions, sur une réplique : HISTORIQUE.md).
const RACINE = process.cwd()
const NOM = 'acquisition_avant_les_parts_des_biens'
const trouver = (nom: string) => ['supabase/schema', 'supabase/preparees'].flatMap((d) => readdirSync(resolve(RACINE, d))
  .filter((n) => new RegExp(`^\\d{14}_${nom}\\.sql$`).test(n)).map((n) => `${d}/${n}`))
const LA_MIGRATION = trouver(NOM)
const MIGRATION = readFileSync(resolve(RACINE, LA_MIGRATION[0]), 'utf8')
const LA_65 = readFileSync(resolve(RACINE, trouver('part_professionnelle_des_biens')[0]), 'utf8')
const RETOUR = readFileSync(resolve(RACINE, `supabase/preparees/retour/20261224140100_retour_${NOM}.sql`), 'utf8')
const RETOUR_DE_LA_65 = readFileSync(resolve(RACINE, 'supabase/preparees/retour/20261220100100_retour_part_professionnelle_des_biens.sql'), 'utf8')
const MODULE = readFileSync(resolve(RACINE, 'src/lib/acquisitionAvantLesPartsDesBiens.ts'), 'utf8')
// L'essai écrit son refus en deux morceaux (`'…' || '…'`) : recollés, il se cherche d'un tenant.
const ESSAI = readFileSync(resolve(RACINE, 'supabase/essais/acquisitionAvantLesPartsDesBiens.sql'), 'utf8').replace(/'\s*\|\|\s*'/g, '')
const TABLEAU = lireLeTableau()
/** Un texte de l'application tel qu'une chaîne SQL l'écrit : l'apostrophe droite doublée. */
const enSql = (texte: string) => texte.replace(/'/g, "''")
/** Le corps d'une fonction (son `prosrc`) dans un texte de migration, à partir de sa définition. */
function corps(texte: string, fonction: string): string {
  const debut = texte.search(new RegExp(`create (?:or replace )?function public\\.${fonction}\\(\\)`, 'i'))
  expect(debut, fonction).toBeGreaterThanOrEqual(0)
  const ouverture = texte.indexOf('as $$', debut) + 'as $$'.length
  return texte.slice(ouverture, texte.indexOf('$$', ouverture))
}
const VERROU = "  perform pg_advisory_xact_lock(hashtext('parts_des_biens_et_vehicules_au_reel'), hashtext(new.immobilisation_id::text));\n"

const part = (immobilisationId: string, annee: number): PartProfessionnelleEnBase => ({
  id: `p-${immobilisationId}-${annee}`, dossier_id: 'd1', immobilisation_id: immobilisationId, annee,
  part_pro_numerateur: 2, part_pro_denominateur: 3, cree_par: null, cree_le: '2026-01-01T00:00:00Z', modifiee_le: '2026-01-01T00:00:00Z',
})
const lues = (...parts: PartProfessionnelleEnBase[]): PartsProfessionnellesDesBiens => ({ etat: 'lues', parts })
const refus = (annee: number) => REFUS_DE_L_ACQUISITION_APRES_UNE_PART.replace('%', String(annee))

describe('la date d’acquisition devant les parts : la préparée 73, son retour, son rang', () => {
  it('préparée, pas exportée, sous le drapeau de la 65 baissé ; juste après la 65 dans la chaîne, qu’elle seule suppose', () => {
    expect(LA_MIGRATION).toEqual([`supabase/preparees/20261224140000_${NOM}.sql`])
    expect(PART_PROFESSIONNELLE_DES_BIENS_PREVUE).toBe(false)
    const entree = TABLEAU.preparees.find((p) => p.fichier === `20261224140000_${NOM}.sql`)
    expect(entree?.no).toBe('73')
    expect(entree?.apres).toEqual(['65'])
    expect(TABLEAU.ordre_de_la_chaine.indexOf('73')).toBe(TABLEAU.ordre_de_la_chaine.indexOf('65') + 1)
    // Seule, sa garde de tête se refuse en le disant ; et le retour de la 65 se refuse tant qu'elle est en base.
    expect(MIGRATION).toContain("to_regclass('public.parts_professionnelles_des_biens') is null")
    expect(MIGRATION).toContain(enSql("la migration part_professionnelle_des_biens (la préparée 65) n'est pas en base : l'appliquer d'abord, puis celle-ci."))
    expect(RETOUR_DE_LA_65).toMatch(/if to_regprocedure\('public\.garder_acquisition_avant_les_parts_des_biens\(\)'\) is not null then\s+raise exception/)
  })

  it('aucune suppression ni barre oblique inverse : par l’outil ; son retour, à coller, rend la garde des parts de la 65 à l’octet', () => {
    const code = MIGRATION.replace(/--.*$/gm, '')
    expect(code).not.toMatch(/\bdrop\s|\bdelete\s+from\b|\btruncate\b|\\/i)
    expect(RETOUR).toMatch(/drop trigger immobilisations_tient_l_acquisition_avant_ses_parts on public\.immobilisations;/i)
    expect(RETOUR).toMatch(/drop function public\.garder_acquisition_avant_les_parts_des_biens\(\);/i)
    expect(corps(RETOUR, 'garder_parts_professionnelles_des_biens')).toBe(corps(LA_65, 'garder_parts_professionnelles_des_biens'))
  })

  it('la garde des parts de la 65, reprise à un ajout près : la date relue APRÈS le verrou du bien, aux mots du refus d’avant lui', () => {
    const reprise = corps(MIGRATION, 'garder_parts_professionnelles_des_biens')
    const de65 = corps(LA_65, 'garder_parts_professionnelles_des_biens')
    expect(reprise.split(VERROU)).toHaveLength(2)
    const [avant, apres] = reprise.split(VERROU)
    const ajout = apres.slice(0, apres.length - de65.split(VERROU)[1].length)
    expect(avant + VERROU + apres.slice(ajout.length)).toBe(de65)
    expect(ajout).toMatch(/if new\.annee < \(select extract\(year from i\.date_acquisition\) from public\.immobilisations i where i\.id = new\.immobilisation_id\) then\s+raise exception 'L''année précède l''acquisition du bien\.' using errcode = '23514';\s+end if;\n$/)
  })

  // La relecture adverse du 24/12/2026 (la règle des n° 58 et 60) : la pose du déclencheur prend `immobilisations` en SHARE ROW
  // EXCLUSIVE, son retrait en ACCESS EXCLUSIVE (mesurés sur une copie) ; sous un verrou qu'on ne leur cède pas, l'une et l'autre
  // échouent entières au bout de trois secondes au lieu de faire attendre le registre derrière elles.
  it('la pose et le retour posent d’abord un délai d’attente de trois secondes par verrou, avant le déclencheur', () => {
    const delai = "perform set_config('lock_timeout', '3s', true);"
    const cas: [string, RegExp][] = [
      [MIGRATION, /create trigger immobilisations_tient_l_acquisition_avant_ses_parts /i],
      [RETOUR, /drop trigger immobilisations_tient_l_acquisition_avant_ses_parts /i],
    ]
    for (const [texte, declencheur] of cas) {
      const garde = texte.slice(texte.indexOf('do $garde$'))
      const corpsDeLaGarde = garde.slice(garde.indexOf('\nbegin\n') + '\nbegin\n'.length)
      expect(corpsDeLaGarde.split('\n').map((l) => l.trim()).find(Boolean)).toBe(delai)
      expect(texte.split(delai)).toHaveLength(2)
      expect(texte.indexOf(delai)).toBeLessThan(texte.search(declencheur))
    }
  })

  // La relecture adverse du 24/12/2026 : un bien sorti dont la date passait au-delà d'une part entendait d'abord « retirez les
  // parts », un remède sans effet — la garde de la sortie, qui tire après, refuse toute date d'un bien sorti, pour tout auteur.
  it('un bien sorti ne se juge pas ici, sous le même verrou : la garde de la sortie parle, avec son remède', () => {
    const garde = corps(MIGRATION, 'garder_acquisition_avant_les_parts_des_biens')
    const verrou = garde.indexOf("pg_advisory_xact_lock(hashtext('parts_des_biens_et_vehicules_au_reel'), hashtext(old.id::text))")
    const sorti = garde.indexOf('if exists (select 1 from public.sorties_d_immobilisations s where s.immobilisation_id = old.id) then\n    return new;\n  end if;')
    expect(verrou).toBeGreaterThan(0)
    expect(sorti).toBeGreaterThan(verrou)
    expect(sorti).toBeLessThan(garde.indexOf('from public.parts_professionnelles_des_biens'))
    expect(MIGRATION).toContain("('sorties_d_immobilisations', 'immobilisation_id')")
    const export314 = readFileSync(resolve(RACINE, 'supabase/schema/20261210150542_biens_sortis_figes.sql'), 'utf8')
    const gardeDeLaSortie = corps(export314, 'garder_bien_sorti')
    expect(gardeDeLaSortie).toContain("raise exception 'Ce bien est sorti du registre le % : sa valeur, ses dates, sa durée, sa nature et son cumul repris ne changent plus.")
    expect(gardeDeLaSortie).not.toMatch(/is_super_admin|current_user|session_user/i)
    expect(ESSAI).toContain("null, '23514', 'Ce bien est sorti du registre le 30/06/2026 : %')")
  })
})

describe('la date d’acquisition devant les parts : la règle, aux mots de la base', () => {
  it('le module ne sort nulle part : ni la base, ni le réseau, ni l’horloge', () => {
    const code = MODULE.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
    expect(code).not.toMatch(/supabase|\bfetch\s*\(|\bconsole\s*\.|\bDate\b|localStorage|\bimport\s*\(/)
    expect([...code.matchAll(/from '([^']+)'/g)].map((m) => m[1]).sort()).toEqual(['./format', './partProfessionnelleDesBiens'])
    expect(code).toMatch(/import type \{ PartsProfessionnellesDesBiens \} from '\.\/partProfessionnelleDesBiens'/)
  })

  it('le refus est celui de la garde, et de son essai ; la règle, celle de la base : le WHEN, la comparaison stricte, la plus ancienne année', () => {
    expect(MIGRATION).toContain(`raise exception '${enSql(REFUS_DE_L_ACQUISITION_APRES_UNE_PART)}',\n      v_annee using errcode = '23514';`)
    expect(ESSAI).toContain(`'${enSql(REFUS_DE_L_ACQUISITION_APRES_UNE_PART.replace('%', '{A}'))}'`)
    expect(MIGRATION).toMatch(/create trigger immobilisations_tient_l_acquisition_avant_ses_parts before update of date_acquisition on public\.immobilisations\s+for each row when \(old\.date_acquisition is distinct from new\.date_acquisition\)/i)
    const garde = corps(MIGRATION, 'garder_acquisition_avant_les_parts_des_biens')
    expect(garde).toContain('select min(p.annee) into v_annee from public.parts_professionnelles_des_biens p')
    expect(garde).toContain('where p.immobilisation_id = old.id and p.annee < extract(year from new.date_acquisition);')
    // Le verrou de la 65, pris avant de lire les parts.
    expect(garde.indexOf("pg_advisory_xact_lock(hashtext('parts_des_biens_et_vehicules_au_reel'), hashtext(old.id::text))"))
      .toBeLessThan(garde.indexOf('from public.parts_professionnelles_des_biens'))
  })

  it('une date dont l’année suit une part se refuse, la plus ancienne nommée ; l’année même de la date garde sa part', () => {
    const parts = lues(part('b1', 2025), part('b1', 2024))
    expect(refusDeLaDateDAcquisition('b1', '2024-06-01', '2024-12-31', parts)).toBeNull()
    expect(refusDeLaDateDAcquisition('b1', '2024-06-01', '2025-01-01', parts)).toBe(refus(2024))
    expect(refusDeLaDateDAcquisition('b1', '2024-06-01', '2026-03-01', parts)).toBe(refus(2024))
    expect(refusDeLaDateDAcquisition('b1', '2025-07-01', '2026-01-01', lues(part('b1', 2025)))).toBe(refus(2025))
    expect(refus(2024)).toBe("Ce bien porte une part professionnelle en 2024, une année qui précède cette date d'acquisition : retirez les parts des années d'avant l'acquisition avant de changer sa date.")
  })

  it('ce qui n’est pas jugé : une date redite, une date avancée, un bien sans part, les parts d’un autre bien', () => {
    const parts = lues(part('b1', 2024), part('b2', 2024))
    expect(refusDeLaDateDAcquisition('b1', '2024-06-01', '2024-06-01', parts)).toBeNull()
    expect(refusDeLaDateDAcquisition('b1', '2024-06-01', '2023-01-15', parts)).toBeNull()
    expect(refusDeLaDateDAcquisition('b3', '2024-06-01', '2027-01-01', parts)).toBeNull()
    expect(refusDeLaDateDAcquisition('b1', '2024-06-01', '2025-01-01', lues(part('b2', 2024)))).toBeNull()
  })

  it('le drapeau de la 65 baissé, rien n’est dit, la fiche d’hier ; levé, les parts lues jugent, et une lecture qui ne l’est pas en entier retient la date', () => {
    const lecture: LectureDesPartsProfessionnelles = { dossierId: 'd1', etat: 'lues', parts: [part('b1', 2024)] }
    const baisse = partsProfessionnellesPourLesMoteursSelon(lecture, 'd1', false)
    expect(baisse).toBe(PARTS_PROFESSIONNELLES_DES_BIENS_ABSENTES)
    expect(refusDeLaDateDAcquisition('b1', '2024-06-01', '2025-01-01', baisse)).toBeNull()
    // L'état d'aujourd'hui, la constante baissée : la même absence, quelle que soit la lecture.
    expect(refusDeLaDateDAcquisition('b1', '2024-06-01', '2025-01-01', partsProfessionnellesPourLesMoteurs(lecture, 'd1'))).toBeNull()
    expect(refusDeLaDateDAcquisition('b1', '2024-06-01', '2025-01-01', partsProfessionnellesPourLesMoteursSelon(lecture, 'd1', true))).toBe(refus(2024))
    const illisibles: LectureDesPartsProfessionnelles = { dossierId: 'd1', etat: 'illisibles', motif: 'coupure' }
    for (const l of [null, illisibles, { ...lecture, dossierId: 'd2' }]) {
      const p = partsProfessionnellesPourLesMoteursSelon(l, 'd1', true)
      expect(p).toBeNull()
      expect(refusDeLaDateDAcquisition('b1', '2024-06-01', '2023-01-01', p)).toBe(MOTIF_DE_LA_DATE_SANS_LES_PARTS)
      // Une date redite ne se juge pas : rien ne la retient.
      expect(refusDeLaDateDAcquisition('b1', '2024-06-01', '2024-06-01', p)).toBeNull()
    }
    expect(refusDeLaDateDAcquisition('b1', '2024-06-01', '2025-01-01', partsProfessionnellesPourLesMoteursSelon(
      { dossierId: 'd1', etat: 'absentes' }, 'd1', true))).toBeNull()
  })
})
