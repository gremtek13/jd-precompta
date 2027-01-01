import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import {
  bienInscritApresLaValidation, ceQueFaitLInscriptionApresLaValidation, ceQueNeFaitPasLInscriptionApresLaValidation,
  champsDuCumulApresLaValidation, dateDuCumulApresLaValidation, refusDuBienReprisApresLaValidation, refusDuCumulDansLaFiche,
} from './bienReprisApresLaValidation'
import { BIEN_REPRIS_APRES_LA_VALIDATION_PREVU as DRAPEAU_DU_DEPOT } from './bienReprisApresLaValidationDrapeau'
import {
  cumulReprisApresLaValidation, dotationAEcrire, dotationDansLeCumulRepris, dotationDeLExercice, dotationsDuRegistre, refusDotation,
} from './amortissements'
import { calculerDeclaration2035 } from './declaration2035'
import { tableauDesImmobilisations } from './declaration2035SD'
import { AUCUNE_SAISIE_2035 } from './saisies2035'
import { valeursDesCases } from './cases2035'
import { cotisationsComptees } from './cotisationRapprochee'
import { paiementsDesPieces } from './rattachement'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { CAISSE_ABSENTE } from './recettesDeCaisse'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import { SORTIES_ABSENTES } from './sortieDImmobilisation'
import { VEHICULES_AU_REEL_ABSENTS } from './vehiculesAuReelDeLa2035'
import { ventesFactureesVides } from '../test/ventesFacturees'
import type { Immobilisation, NatureImmobilisation } from './types'

// BIENREPRIS2-Q1 (B), le jumeau de la préparée n° 142 `bien_repris_apres_la_validation` et la règle des exercices couverts, dans
// les deux états du drapeau : baissé, le calcul d'hier (le drapeau du dépôt l'est) ; levé, ce que la base écrit. Le cas de
// l'essai supabase/essais/bienReprisApresLaValidation.sql, aux mêmes chiffres : un bien de 6 000 €, cinq ans depuis le
// 01/07/2022, oublié à la reprise d'un dossier ouvert le 01/01/2025, inscrit après la validation de 2025 avec un cumul de
// 3 600 € au 31/12/2025 ; la base en écrit 1 600 € en 2026 (281830 au crédit, 681100 au débit) et 800 € en 2027, rien en 2025.

const drapeau = vi.hoisted(() => ({ leve: false }))
vi.mock('./bienReprisApresLaValidationDrapeau', () => ({ get BIEN_REPRIS_APRES_LA_VALIDATION_PREVU() { return drapeau.leve } }))

const OUVERTURE = '2025-01-01'
const FRONTIERE = '2025-12-31'
const NATURE: NatureImmobilisation = {
  id: 'n1', dossier_id: null, libelle: 'Matériel', duree_annees_defaut: 5, ordre: 1, compte_immobilisation: '218300',
}
const bien = (o: Partial<Immobilisation> = {}): Immobilisation => ({
  id: 'b1', dossier_id: 'd1', piece_id: null, nature_id: 'n1', libelle: 'Bien oublié', valeur: 6000, date_acquisition: '2022-07-01',
  date_mise_en_service: '2022-07-01', duree_annees: 5, created_at: '2026-01-05T10:00:00Z', cumul_repris: 3600,
  cumul_repris_au: FRONTIERE, ...o,
})

const declarer = (annee: number, immobilisations: Immobilisation[]) => calculerDeclaration2035(
  annee, [], [], immobilisations, cotisationsComptees([], [], 'tresorerie'), [], false,
  paiementsDesPieces([], [], [], []), [], [], PLAN_PAR_DEFAUT, ventesFactureesVides('d1'), { etat: 'sans_bascule' }, CAISSE_ABSENTE,
  ECRITURES_LIBRES_ABSENTES, SORTIES_ABSENTES, VEHICULES_AU_REEL_ABSENTS,
)
const caseCH = (annee: number, immobilisations: Immobilisation[]) =>
  valeursDesCases(declarer(annee, immobilisations), AUCUNE_SAISIE_2035).valeurs.get('CH')
// La colonne 6 (antérieurs) et la colonne 7 (dotation de l'année) du tableau I, la case CH du même calcul passée comme l'écran.
const colonne7 = (annee: number, b: Immobilisation) => {
  const t = tableauDesImmobilisations({
    annee, formulaire: new Map([['CH', caseCH(annee, [b]) ?? 0]]), immobilisations: [b], assujettiTva: false,
    vehiculesSousLeBareme: 0, sorties: SORTIES_ABSENTES,
  } as unknown as Parameters<typeof tableauDesImmobilisations>[0])
  return t.lignes.map((l) => [l.anterieurs, l.annee])
}

describe('le drapeau du dépôt', () => {
  it('est baissé : la préparée n° 142 n’est pas en base', () => {
    expect(DRAPEAU_DU_DEPOT).toBe(false)
  })
})

describe('le cas de la préparée, la règle seule (`cumul_repris_apres_la_validation`)', () => {
  it('un cumul après le 31 décembre de la reprise et au plus tard à la frontière', () => {
    expect(cumulReprisApresLaValidation(FRONTIERE, OUVERTURE, FRONTIERE)).toBe(true)
    expect(cumulReprisApresLaValidation('2024-12-31', OUVERTURE, FRONTIERE)).toBe(false)
    expect(cumulReprisApresLaValidation('2026-12-31', OUVERTURE, FRONTIERE)).toBe(false)
    expect(cumulReprisApresLaValidation(FRONTIERE, null, FRONTIERE)).toBe(false)
    expect(cumulReprisApresLaValidation(FRONTIERE, OUVERTURE, null)).toBe(false)
    expect(cumulReprisApresLaValidation(null, OUVERTURE, FRONTIERE)).toBe(false)
  })
})

describe('le drapeau baissé : le calcul d’hier', () => {
  it('rien n’est offert, aucun bien n’est reconnu', () => {
    drapeau.leve = false
    expect(dateDuCumulApresLaValidation(OUVERTURE, FRONTIERE)).toBeNull()
    expect(bienInscritApresLaValidation(bien(), OUVERTURE, FRONTIERE)).toBe(false)
    expect(dotationDansLeCumulRepris(bien(), 2025)).toBe(false)
  })

  it('la part du cumul répartie sur 2025, et la dotation de 2026 refusée sur un cumul daté d’un autre jour', () => {
    drapeau.leve = false
    expect(dotationAEcrire(bien(), 2025, OUVERTURE)).toBe(1028.57)
    expect(dotationAEcrire(bien(), 2026, OUVERTURE)).toBe(1600)
    expect(caseCH(2025, [bien()])).toBe(1028.57)
    expect(refusDotation(bien(), 2026, 2026, [], NATURE, OUVERTURE, FRONTIERE)).toMatch(/daté du 31\/12\/2025/)
  })
})

describe('le drapeau levé : rien d’un exercice validé ne change', () => {
  it('l’inscription est offerte, son cumul au dernier 31 décembre validé', () => {
    drapeau.leve = true
    expect(dateDuCumulApresLaValidation(OUVERTURE, FRONTIERE)).toBe(FRONTIERE)
    expect(dateDuCumulApresLaValidation(OUVERTURE, '2026-12-31')).toBe('2026-12-31')
    expect(dateDuCumulApresLaValidation(OUVERTURE, null)).toBeNull()
    expect(dateDuCumulApresLaValidation(null, FRONTIERE)).toBeNull()
    expect(bienInscritApresLaValidation(bien(), OUVERTURE, FRONTIERE)).toBe(true)
    expect(bienInscritApresLaValidation(bien({ piece_id: 'p1' }), OUVERTURE, FRONTIERE)).toBe(false)
    expect(bienInscritApresLaValidation(bien({ cumul_repris_au: '2024-12-31' }), OUVERTURE, FRONTIERE)).toBe(false)
  })

  it('aucune dotation des exercices couverts, celles d’après depuis le cumul : 0 en 2025, 1 600 en 2026, 800 en 2027', () => {
    drapeau.leve = true
    expect(dotationDansLeCumulRepris(bien(), 2025)).toBe(true)
    expect(dotationDansLeCumulRepris(bien(), 2026)).toBe(false)
    expect(dotationAEcrire(bien(), 2024, OUVERTURE)).toBe(0)
    expect(dotationAEcrire(bien(), 2025, OUVERTURE)).toBe(0)
    expect(dotationAEcrire(bien(), 2026, OUVERTURE)).toBe(1600)
    expect(dotationAEcrire(bien(), 2027, OUVERTURE)).toBe(800)
    // Le plan entier : la valeur, ni plus ni moins, le cumul et les deux années d'après.
    expect(3600 + dotationDeLExercice(bien(), 2026) + dotationDeLExercice(bien(), 2027)).toBe(6000)
  })

  it('le registre : rien en 2025, 2026 à écrire comme la base l’écrit, sans refus', () => {
    drapeau.leve = true
    const dotations = dotationsDuRegistre([bien()], [NATURE], [], OUVERTURE, 2027, FRONTIERE, PLAN_PAR_DEFAUT, SORTIES_ABSENTES)
    expect(dotations.map((d) => [d.annee, d.montant, d.etat, d.refus, d.figee])).toEqual([
      [2026, 1600, 'a_ecrire', null, false],
      [2027, 800, 'a_ecrire', null, false],
    ])
    expect(dotations[0].attendues?.map((l) => [l.compte, l.sens, l.montant])).toEqual([
      [PLAN_PAR_DEFAUT.dotations_amortissements, 'debit', 1600],
      ['281830', 'credit', 1600],
    ])
    expect(refusDotation(bien(), 2026, 2026, [], NATURE, OUVERTURE, FRONTIERE)).toBeNull()
    // Un cumul daté d'un autre jour reste refusé, comme hier.
    expect(refusDotation(bien({ cumul_repris_au: '2026-06-30' }), 2026, 2026, [], NATURE, OUVERTURE, FRONTIERE)).not.toBeNull()
  })

  it('la 2035 : CH à 0 pour 2025, comme son instantané validé, et 1 600 pour 2026 ; la 2035-SD de même en colonne 7', () => {
    drapeau.leve = true
    expect(caseCH(2025, [bien()])).toBe(0)
    expect(caseCH(2026, [bien()])).toBe(1600)
    expect(caseCH(2027, [bien()])).toBe(800)
    expect(colonne7(2025, bien())).toEqual([[3600, 0]])
    expect(colonne7(2026, bien())).toEqual([[3600, 1600]])
    drapeau.leve = false
    expect(colonne7(2025, bien())).toEqual([[2571, 1029]])
  })
})

describe('le formulaire, avant le clic', () => {
  const saisie = (cumulRepris: string) => ({
    valeur: '6000', dateAcquisition: '2022-07-01', dateMiseEnService: '2022-07-01', duree: '5', cumulRepris,
  })

  it('le cumul est obligatoire, puis jugé par les contraintes de la base à sa date', () => {
    expect(refusDuBienReprisApresLaValidation(saisie(''), FRONTIERE)).toBe(
      'Un exercice est validé : un bien d’avant la reprise ne s’inscrit plus qu’avec le cumul de ses amortissements au 31/12/2025. Saisissez-le.')
    expect(refusDuBienReprisApresLaValidation(saisie('3600'), FRONTIERE)).toBeNull()
    expect(refusDuBienReprisApresLaValidation(saisie('7000'), FRONTIERE)).toMatch(/ne dépasse pas la valeur du bien/)
    expect(refusDuBienReprisApresLaValidation(saisie('3600,005'), FRONTIERE)).toBe('Le cumul repris se saisit au centime.')
    expect(refusDuBienReprisApresLaValidation({ ...saisie('100'), dateMiseEnService: '2026-02-01' }, FRONTIERE)).toMatch(/mis en service après le 31\/12\/2025/)
  })

  it('ce qui part : le cumul au centime et la frontière', () => {
    expect(champsDuCumulApresLaValidation('3 600,00', FRONTIERE)).toEqual({ cumul_repris: 3600, cumul_repris_au: FRONTIERE })
    expect(champsDuCumulApresLaValidation('', FRONTIERE)).toEqual({ cumul_repris: null, cumul_repris_au: null })
  })

  it('ce qu’il fait et ce qu’il ne fait pas', () => {
    expect(ceQueFaitLInscriptionApresLaValidation(FRONTIERE)).toMatch(/jusqu’au 31\/12\/2025.*à partir de 2026\./)
    expect(ceQueNeFaitPasLInscriptionApresLaValidation(OUVERTURE, FRONTIERE)).toMatch(/^Rien des exercices validés ne change : aucune dotation de ce bien ne s’écrit ni ne se déduit pour 2025,/)
    expect(ceQueNeFaitPasLInscriptionApresLaValidation(OUVERTURE, '2026-12-31')).toMatch(/pour 2025 à 2026,/)
  })
})

// LA PRÉPARÉE QUE CE MODULE REDIT : la règle du cas, la garde et les mots, confrontés au texte du dépôt (le jumeau ne recopie
// aucune règle qui ne soit en base).
describe('la préparée n° 142, confrontée', () => {
  const PREPAREE = readFileSync('supabase/schema/20261228100000_bien_repris_apres_la_validation.sql', 'utf8')
  // Le corps posé : la fonction neuve s'écrit `create function … $fonction$`, les remplacées comme `pg_get_functiondef` les rend.
  const corps = (nom: string) => {
    const debut = PREPAREE.search(new RegExp(`(create|CREATE OR REPLACE) FUNCTION public\\.${nom}\\(`, 'i'))
    expect(debut, nom).toBeGreaterThan(0)
    return PREPAREE.slice(debut, PREPAREE.slice(debut).search(/\$(fonction|function)\$;/) + debut)
  }

  it('le cas : après le 31 décembre de la reprise, au plus tard à la fin du dernier exercice validé, faux sinon', () => {
    const regle = corps('cumul_repris_apres_la_validation').replace(/\s+/g, ' ')
    expect(regle).toContain("p_cumul_repris_au > make_date(extract(year from (select min(a.date) from public.a_nouveaux a where a.dossier_id = p_dossier_id))::integer - 1, 12, 31)")
    expect(regle).toContain('and p_cumul_repris_au <= (select make_date(max(v.annee), 12, 31) from public.exercices_valides v where v.dossier_id = p_dossier_id), false)')
  })

  it('la garde : sans pièce, le cumul à la frontière, acquis avant l’ouverture, sinon le refus d’hier aux mots de l’écran', () => {
    const garde = corps('garder_bien_valide').replace(/\s+/g, ' ')
    expect(garde).toContain('if new.piece_id is not null or new.cumul_repris_au is distinct from v_frontiere')
    expect(garde).toContain('or not coalesce(new.date_acquisition < (select min(a.date) from public.a_nouveaux a where a.dossier_id = new.dossier_id), false)')
    expect(garde).toContain('or not public.cumul_repris_apres_la_validation(new.dossier_id, new.cumul_repris_au) then')
    expect(garde).toContain("raise exception '% : un bien acquis dans cet exercice ne s''inscrit plus au registre.'")
  })

  // R2-cumul (01/01/2027) : le cumul changé dans la fiche du bien après la validation de 2026, qui porte sa dotation validée de
  // 2026 — l'écran disait la phrase de la garde du cumul, la base rend celle du bien figé, dont le déclencheur passe le premier.
  it('le cumul changé après la validation de l’exercice qui suit : les mots de la garde qui refuse la première', () => {
    const garde = corps('garder_bien_valide')
    const phrase = garde.match(/raise exception '(Ce bien porte une écriture validée de l''exercice % : sa valeur[^']*(?:''[^']*)*)'/)
    expect(phrase, 'la phrase de la base').not.toBeNull()
    const gabarit = (texte: string) => texte.replace(/''/g, "'").replace(/’/g, "'").replace(/\b2026\b/g, '%')
    const porte = { cumul_repris: 3600, cumul_repris_au: FRONTIERE }
    const dit = refusDuCumulDansLaFiche(porte, { cumul_repris: 3700, cumul_repris_au: FRONTIERE }, [2025, 2026], 2026)
    expect(dit).not.toBeNull()
    expect(gabarit(dit!)).toBe(gabarit(phrase![1]))
    // L'ordre des gardes : les déclencheurs d'une table se jouent dans l'ordre de leurs noms.
    const export_ = ['20261004133813_sources_figees_par_la_validation.sql', '20261119080000_cumul_repris_des_biens.sql']
      .map((f) => readFileSync(`supabase/schema/${f}`, 'utf8').replace(/\s+/g, ' ')).join(' ')
    expect(export_).toContain('create trigger immobilisations_figees_par_la_validation before insert or update or delete on public.immobilisations for each row execute function public.garder_bien_valide();')
    expect(export_).toContain('create trigger immobilisations_garde_du_cumul_repris before insert or update on public.immobilisations for each row execute function public.garder_cumul_repris();')
    expect(['immobilisations_garde_du_cumul_repris', 'immobilisations_figees_par_la_validation'].sort()[0])
      .toBe('immobilisations_figees_par_la_validation')
    // Sans écriture validée, la garde du cumul, comme hier ; rien quand le cumul ne change pas.
    expect(refusDuCumulDansLaFiche(porte, { cumul_repris: 3700, cumul_repris_au: FRONTIERE }, [2025, 2026], undefined))
      .toBe('L\'exercice 2026 est validé : le cumul repris d’un bien ne change plus.')
    expect(refusDuCumulDansLaFiche(porte, { cumul_repris: 3700, cumul_repris_au: FRONTIERE }, [2025], undefined)).toBeNull()
    expect(refusDuCumulDansLaFiche(porte, { ...porte }, [2025, 2026], 2026)).toBeNull()
  })

  it('la dotation d’un exercice couvert ne s’écrit pas, et la préparée nomme le drapeau de ce module', () => {
    expect(corps('ecrire_dotation_amortissement').replace(/\s+/g, ' '))
      .toContain('elsif v_immo.cumul_repris_au is not null and v_date <= v_immo.cumul_repris_au then')
    expect(PREPAREE).toContain('BIEN_REPRIS_APRES_LA_VALIDATION_PREVU')
  })
})
