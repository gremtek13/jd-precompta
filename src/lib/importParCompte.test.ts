import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { COMPTES_BANCAIRES_EN_BASE, COMPTES_BANCAIRES_PREVUS } from './comptesBancaires'
import {
  compteAEcrire, compteDeLImport, finAPoser, partDuCompte, refusDeLIdentifiant, refusDesDatesHorsDuCompte, refusDuCompte, refusDuNomDuFichier,
  refusDuNomDUnAutreReleve, type CompteDuReleve, type LectureDesComptes,
} from './importParCompte'
import { partagerParMultiplicite, recouvrements } from './importReleve'
import { finDeLIdentifiant, lireReleveOfxQif } from './releveOfxQif'

// L'IMPORT D'UN RELEVÉ PAR COMPTE BANCAIRE (MCB2) : le compte choisi, la part du relevé contre laquelle le fichier se juge,
// le nom d'un fichier unique dans le dossier, l'OFX confronté au compte, et la migration de la fin d'identifiant.

// IMPORT-COMPTE-Q1 (A), préparée le 25/12/2026 : le drapeau `RETRAIT_D_UN_IMPORT_PREVU` (lib/retraitDUnImport.ts), BAISSÉ comme le
// vrai, levé par l'accesseur dans les seuls cas qui le disent.
const drapeauDuRetrait = vi.hoisted(() => ({ leve: null as boolean | null }))
vi.mock('./retraitDUnImport', async (original) => {
  const vrai = await original<typeof import('./retraitDUnImport')>()
  return { ...vrai, get RETRAIT_D_UN_IMPORT_PREVU() { return drapeauDuRetrait.leve ?? vrai.RETRAIT_D_UN_IMPORT_PREVU } }
})
afterEach(() => { drapeauDuRetrait.leve = null })

const compte = (id: string, extra: Partial<CompteDuReleve> = {}): CompteDuReleve =>
  ({ id, libelle: `Compte ${id}`, principal: false, fin_d_identifiant: null, compte: null, compte_propre_depuis: null, ouvert_le: null,
    clos_le: null, ...extra })
const PRINCIPAL = compte('p', { libelle: 'Compte principal', principal: true })
const SECOND = compte('s', { libelle: 'Compte épargne pro' })
const lus = (...comptes: CompteDuReleve[]): LectureDesComptes => ({ etat: 'lus', comptes })

describe('le compte de l’import', () => {
  it('drapeau baissé : tout le dossier, comme avant MCB, rien à écrire', () => {
    const c = compteDeLImport({ etat: 'sans_objet' }, null)
    expect(c).toEqual({ cas: 'tout_le_dossier' })
    expect(refusDuCompte(c)).toBeNull()
    expect(compteAEcrire(c)).toBeNull()
  })
  it('aucun compte encore : la base crée le principal, rien à écrire ni à choisir', () => {
    const c = compteDeLImport(lus(), null)
    expect(c).toEqual({ cas: 'premier' })
    expect(refusDuCompte(c)).toBeNull()
    expect(compteAEcrire(c)).toBeNull()
  })
  it('un seul compte : pris sans rien demander, et écrit', () => {
    const c = compteDeLImport(lus(PRINCIPAL), null)
    expect(c).toEqual({ cas: 'compte', compte: PRINCIPAL, seul: true })
    expect(refusDuCompte(c)).toBeNull()
    expect(compteAEcrire(c)).toBe('p')
  })
  it('deux comptes : aucun par défaut, l’import se refuse tant qu’aucun n’est choisi', () => {
    const c = compteDeLImport(lus(PRINCIPAL, SECOND), null)
    expect(c.cas).toBe('a_choisir')
    expect(refusDuCompte(c)).toMatch(/^Ce dossier tient 2 comptes bancaires : choisissez celui/)
    expect(compteAEcrire(c)).toBeNull()
    // Un choix qui n'est plus un compte du dossier ne vaut rien.
    expect(compteDeLImport(lus(PRINCIPAL, SECOND), 'disparu').cas).toBe('a_choisir')
  })
  it('deux comptes, l’un choisi : celui-là', () => {
    const c = compteDeLImport(lus(PRINCIPAL, SECOND), 's')
    expect(c).toEqual({ cas: 'compte', compte: SECOND, seul: false })
    expect(compteAEcrire(c)).toBe('s')
  })
  it('une lecture en cours ou partielle retient l’import', () => {
    expect(refusDuCompte(compteDeLImport({ etat: 'en_cours' }, null))).toMatch(/en cours de lecture/)
    expect(refusDuCompte(compteDeLImport({ etat: 'illisible', motif: '3 lignes lues sur 4 annoncées' }, 'p')))
      .toMatch(/n’ont pas été lus en entier \(3 lignes lues sur 4 annoncées\)/)
  })
})

describe('la part du relevé du compte : le dédoublonnage et le recouvrement par compte', () => {
  const frais = (compteId: string) => ({ date: '2026-03-31', libelle: 'FRAIS TENUE DE COMPTE', montant: -2.5, source_fichier: `${compteId}-mars.csv`, compte_bancaire_id: compteId })
  const enBase = [frais('p'), frais('s')]
  const fichier = [{ date: '2026-03-31', libelle: 'FRAIS TENUE DE COMPTE', montant: -2.5 }]
  it('des frais identiques sur l’autre compte ne sont plus un doublon', () => {
    const c = compteDeLImport(lus(PRINCIPAL, SECOND), 's')
    // Le compte s porte déjà ses frais : doublon. Le compte p aussi. Mais un troisième compte neuf n'en porte aucun.
    expect(partagerParMultiplicite(fichier, partDuCompte(enBase, c)).dejaPresentes).toBe(1)
    const troisieme = compte('t')
    const ct = compteDeLImport(lus(PRINCIPAL, SECOND, troisieme), 't')
    expect(partagerParMultiplicite(fichier, partDuCompte(enBase, ct)).nouvelles).toHaveLength(1)
    // Avant MCB, le même fichier sous le dossier entier se disait déjà importé.
    expect(partagerParMultiplicite(fichier, partDuCompte(enBase, { cas: 'tout_le_dossier' })).nouvelles).toHaveLength(0)
  })
  it('le même mois d’un autre compte ne recouvre pas', () => {
    const ct = compteDeLImport(lus(PRINCIPAL, SECOND, compte('t')), 't')
    expect(recouvrements(['2026-03-01', '2026-04-02'], partDuCompte(enBase, ct))).toEqual([])
    expect(recouvrements(['2026-03-01', '2026-04-02'], partDuCompte(enBase, { cas: 'tout_le_dossier' }))).toHaveLength(2)
  })
  it('rien tant que le compte n’est pas connu, tout quand il n’y a pas encore de compte', () => {
    expect(partDuCompte(enBase, compteDeLImport(lus(PRINCIPAL, SECOND), null))).toEqual([])
    expect(partDuCompte(enBase, { cas: 'premier' })).toHaveLength(2)
  })
})

describe('le nom d’un fichier de relevé, unique dans le dossier (MCB-Q6)', () => {
  // Levé en production depuis le 29/12/2026 (la n° 128, 348) : chaque cas part de l'état baissé, l'état d'avant, gardé éprouvé, et
  // lève le drapeau là où il le dit.
  beforeEach(() => { drapeauDuRetrait.leve = false })
  const lignes = [{ source_fichier: 'releve-mars.csv', compte_bancaire_id: 'p' }]
  const controles = [{ source_fichier: 'releve-avril.csv', compte_bancaire_id: 'p' }]
  const sousS = compteDeLImport(lus(PRINCIPAL, SECOND), 's')
  it('se refuse sous un compte quand il est celui d’un relevé de l’autre, par ses mouvements ou par son contrôle', () => {
    expect(refusDuNomDuFichier('releve-mars.csv', sousS, lignes, [], lus(PRINCIPAL, SECOND), true, null))
      .toBe('Le relevé « releve-mars.csv » est déjà importé sous le compte « Compte principal » : le nom d’un fichier de relevé '
        + 'est unique dans le dossier. S’il est bien l’extrait de « Compte épargne pro », renommez le fichier avant de l’importer ; '
        + 'sinon, choisissez le compte dont il est l’extrait.')
    // Par son seul contrôle : la phrase le dit (IMPORT-COMPTE-Q1, plus bas).
    expect(refusDuNomDuFichier('releve-avril.csv', sousS, [], controles, lus(PRINCIPAL, SECOND), true, null)).toMatch(/^Aucun mouvement du relevé « releve-avril\.csv »/)
  })
  it('passe sous le même compte (un relevé redéposé), sous un autre nom, et drapeau baissé', () => {
    const sousP = compteDeLImport(lus(PRINCIPAL, SECOND), 'p')
    expect(refusDuNomDuFichier('releve-mars.csv', sousP, lignes, controles, lus(PRINCIPAL, SECOND), true, null)).toBeNull()
    expect(refusDuNomDuFichier('releve-mai.csv', sousS, lignes, controles, lus(PRINCIPAL, SECOND), true, null)).toBeNull()
    expect(refusDuNomDuFichier('releve-mars.csv', { cas: 'tout_le_dossier' }, lignes, controles, { etat: 'sans_objet' }, true, null)).toBeNull()
    expect(refusDuNomDuFichier(null, sousS, lignes, controles, lus(PRINCIPAL, SECOND), true, null)).toBeNull()
  })
  // IMPORT-COMPTE-Q1 (le cas 6d de outils/repetition/importsEnBase.mts) : ses mouvements retirés un à un, le relevé reste connu par
  // son seul contrôle sous l'autre compte — la phrase le dit, et le seul remède d'aujourd'hui (renommer) ; la préparée n° 128 en base,
  // le retrait de l'import d'abord.
  it('le nom tenu par le seul contrôle de l’autre compte : la phrase le dit, avec le remède d’aujourd’hui, puis celui du retrait', () => {
    const texte = refusDuNomDuFichier('releve-avril.csv', sousS, [], controles, lus(PRINCIPAL, SECOND), true, null)
    expect(texte).toBe('Aucun mouvement du relevé « releve-avril.csv » ne reste sous le compte « Compte principal », mais son contrôle '
      + 'de solde y est encore : le nom d’un fichier de relevé est unique dans le dossier, et ce contrôle le garde — aucun geste de '
      + 'l’application ne retire aujourd’hui ce contrôle. S’il est bien l’extrait de « Compte épargne pro », renommez le fichier avant '
      + 'de l’importer ; sinon, choisissez le compte dont il est l’extrait.')
    drapeauDuRetrait.leve = true
    expect(refusDuNomDuFichier('releve-avril.csv', sousS, [], controles, lus(PRINCIPAL, SECOND), true, null)).toBe('Aucun mouvement du relevé '
      + '« releve-avril.csv » ne reste sous le compte « Compte principal », mais son contrôle de solde y est encore : le nom d’un fichier '
      + 'de relevé est unique dans le dossier, et ce contrôle le garde. S’il est bien l’extrait de « Compte épargne pro », retirez '
      + 'd’abord cet import (carte « Relevés importés », plus bas), ou renommez le fichier avant de l’importer ; sinon, choisissez le '
      + 'compte dont il est l’extrait.')
    // Ses mouvements encore là, la phrase d'hier, le remède du retrait en plus.
    expect(refusDuNomDuFichier('releve-mars.csv', sousS, lignes, [], lus(PRINCIPAL, SECOND), true, null)).toMatch(/^Le relevé « releve-mars\.csv » est déjà importé sous le compte « Compte principal » : .* retirez d’abord cet import \(carte « Relevés importés », plus bas\), ou renommez le fichier/)
    // Un mouvement du même nom sous le MÊME compte que le contrôle ne fait pas « aucun mouvement » ; sous le compte choisi, il ne compte pas.
    expect(refusDuNomDuFichier('releve-avril.csv', sousS, [{ source_fichier: 'releve-avril.csv', compte_bancaire_id: 's' }], controles,
      lus(PRINCIPAL, SECOND), true, null)).toMatch(/^Aucun mouvement du relevé/)
  })
  // RETRAITIMPORT-Q7 (A) : une banque qui nomme chaque export pareil — plusieurs imports sans soldes tiennent le nom sous l'autre
  // compte, chacun sur sa ligne de la carte ; le fichier ne s'importe qu'une fois tous retirés. La phrase dit leur nombre.
  it('plusieurs imports tiennent le nom sous l’autre compte : la phrase dit combien, le drapeau levé seulement', () => {
    const deux = [
      { source_fichier: 'releve-mars.csv', compte_bancaire_id: 'p' }, { source_fichier: 'releve-mars.csv', compte_bancaire_id: 'p' },
      // Ni le même nom sous le compte choisi, ni un autre nom, ne comptent.
      { source_fichier: 'releve-mars.csv', compte_bancaire_id: 's' }, { source_fichier: 'releve-mai.csv', compte_bancaire_id: 'p' },
    ]
    const hier = 'Le relevé « releve-mars.csv » est déjà importé sous le compte « Compte principal » : le nom d’un fichier de relevé '
      + 'est unique dans le dossier. S’il est bien l’extrait de « Compte épargne pro », renommez le fichier avant de l’importer ; '
      + 'sinon, choisissez le compte dont il est l’extrait.'
    // Baissé : la phrase d'hier, quel que soit le nombre.
    expect(refusDuNomDuFichier('releve-mars.csv', sousS, lignes, [], lus(PRINCIPAL, SECOND), true, deux)).toBe(hier)
    drapeauDuRetrait.leve = true
    expect(refusDuNomDuFichier('releve-mars.csv', sousS, lignes, [], lus(PRINCIPAL, SECOND), true, deux)).toBe('Le relevé '
      + '« releve-mars.csv » est déjà importé sous le compte « Compte principal » : le nom d’un fichier de relevé est unique dans le '
      + 'dossier. S’il est bien l’extrait de « Compte épargne pro », retirez d’abord les 2 imports qui tiennent ce nom sous ce compte, '
      + 'chacun sur sa ligne de la carte « Relevés importés », plus bas, ou renommez le fichier avant de l’importer ; sinon, choisissez '
      + 'le compte dont il est l’extrait.')
    expect(refusDuNomDuFichier('releve-mars.csv', sousS, lignes, [], lus(PRINCIPAL, SECOND), true,
      [...deux, { source_fichier: 'releve-mars.csv', compte_bancaire_id: 'p' }])).toMatch(/retirez d’abord les 3 imports qui tiennent ce nom sous ce compte, chacun sur sa ligne/)
    // Un seul import, ou la carte pas tirée de lectures entières (nulle) : la phrase d'hier, à l'octet.
    const levee = refusDuNomDuFichier('releve-mars.csv', sousS, lignes, [], lus(PRINCIPAL, SECOND), true, null)
    expect(levee).toBe('Le relevé « releve-mars.csv » est déjà importé sous le compte « Compte principal » : le nom d’un fichier de '
      + 'relevé est unique dans le dossier. S’il est bien l’extrait de « Compte épargne pro », retirez d’abord cet import (carte '
      + '« Relevés importés », plus bas), ou renommez le fichier avant de l’importer ; sinon, choisissez le compte dont il est l’extrait.')
    expect(refusDuNomDuFichier('releve-mars.csv', sousS, lignes, [], lus(PRINCIPAL, SECOND), true, deux.slice(1))).toBe(levee)
  })
  it('le refus du compte à choisir dit, la préparée n° 128 en base, que l’import se retire ensuite, tant que rien ne le lie', () => {
    const aChoisir = compteDeLImport(lus(PRINCIPAL, SECOND), null)
    expect(refusDuCompte(aChoisir)).toMatch(/un mouvement importé sous le mauvais compte ne se retire pas\.$/)
    drapeauDuRetrait.leve = true
    expect(refusDuCompte(aChoisir)).toMatch(/un relevé importé sous le mauvais compte ne se retire ensuite en entier \(carte « Relevés importés »\) que tant qu’aucun de ses mouvements n’est rapproché, classé ou écrit\.$/)
  })
  // Relecture adverse du 25/12/2026 (bis) : « aucun mouvement ne reste » est une affirmation du vide ; elle ne se dit que des
  // mouvements du dossier lus en entier. L'écran les passe pendant leur lecture (vides) et sur une lecture partielle : la phrase
  // disait alors qu'aucun mouvement du relevé ne restait, faux d'un relevé dont les mouvements n'étaient simplement pas revenus.
  it('les mouvements du dossier pas lus en entier : la phrase d’hier, jamais « aucun mouvement ne reste »', () => {
    expect(refusDuNomDuFichier('releve-avril.csv', sousS, [], controles, lus(PRINCIPAL, SECOND), false, null))
      .toBe('Le relevé « releve-avril.csv » est déjà importé sous le compte « Compte principal » : le nom d’un fichier de relevé '
        + 'est unique dans le dossier. S’il est bien l’extrait de « Compte épargne pro », renommez le fichier avant de l’importer ; '
        + 'sinon, choisissez le compte dont il est l’extrait.')
  })
  // Relecture adverse du 25/12/2026 : l'écran passait `controlesReleves ?? []`, et une lecture des contrôles ratée laissait l'import
  // offert sous un compte — un relevé de l'autre compte connu par son seul contrôle passait. Nul tombe du côté fermé.
  it('les contrôles du dossier illisibles : refusé sous un compte, du côté fermé', () => {
    expect(refusDuNomDuFichier('releve-avril.csv', sousS, [], null, lus(PRINCIPAL, SECOND), true, null))
      .toBe('Les relevés déjà importés n’ont pas été lus en entier : l’import ne sait pas si le nom de ce fichier est déjà celui '
        + 'd’un relevé d’un autre compte du dossier. Rechargez la page.')
    // Les mouvements disent déjà l'autre compte : ce refus-là, plus précis, l'emporte.
    expect(refusDuNomDuFichier('releve-mars.csv', sousS, lignes, null, lus(PRINCIPAL, SECOND), true, null)).toMatch(/^Le relevé « releve-mars\.csv »/)
    // Sans compte à juger, ou sans nom de fichier, rien ne se juge.
    expect(refusDuNomDuFichier('releve-avril.csv', { cas: 'tout_le_dossier' }, [], null, { etat: 'sans_objet' }, true, null)).toBeNull()
    expect(refusDuNomDuFichier(null, sousS, [], null, lus(PRINCIPAL, SECOND), true, null)).toBeNull()
  })
})

// LA RÉPÉTITION EN BASE (outils/repetition/importsEnBase.mts, 25/12/2026) : deux relevés de mois différents sous le même nom de fichier
// (« telechargement.csv », l'export que la banque nomme toujours pareil) — l'upsert du contrôle sur (dossier_id, source_fichier)
// remplaçait celui de janvier par celui de février, sans un mot, et janvier n'était plus prouvé par aucun relevé contrôlé.
describe('le nom d’un fichier déjà pris par un autre relevé du dossier', () => {
  const controles = [{ source_fichier: 'telechargement.csv', periode_debut: '2026-01-01', periode_fin: '2026-01-31' }]
  it('se refuse quand le contrôle de ce fichier ne couvrirait plus toute la période du relevé déjà importé sous ce nom', () => {
    expect(refusDuNomDUnAutreReleve('telechargement.csv', { du: '2026-02-01', au: '2026-02-28' }, controles))
      .toBe('Un relevé est déjà importé sous le nom « telechargement.csv », du 01/01/2026 au 31/01/2026 : son contrôle serait remplacé '
        + 'par celui de ce fichier, du 01/02/2026 au 28/02/2026, et les jours qu’il prouvait ne le seraient plus. S’il s’agit d’un autre '
        + 'relevé, renommez le fichier avant de l’importer.')
    expect(refusDuNomDUnAutreReleve('telechargement.csv', { du: '2026-01-15', au: '2026-02-15' }, controles)).toMatch(/^Un relevé est déjà importé/)
  })
  it('les contrôles du dossier illisibles : refusé du côté fermé, tant que le fichier écrirait un contrôle sous son nom (relecture adverse du 25/12/2026)', () => {
    expect(refusDuNomDUnAutreReleve('telechargement.csv', { du: '2026-02-01', au: '2026-02-28' }, null))
      .toBe('Les relevés déjà importés n’ont pas été lus en entier : l’import ne sait pas si le contrôle de ce fichier remplacerait '
        + 'celui d’un autre relevé du même nom. Rechargez la page.')
    expect(refusDuNomDUnAutreReleve('telechargement.csv', null, null)).toBeNull()
    expect(refusDuNomDUnAutreReleve(null, { du: '2026-02-01', au: '2026-02-28' }, null)).toBeNull()
  })
  it('passe : le même relevé repris, ou plus long ; un autre nom ; aucun contrôle à écrire ; un contrôle d’avant sans période', () => {
    expect(refusDuNomDUnAutreReleve('telechargement.csv', { du: '2026-01-01', au: '2026-01-31' }, controles)).toBeNull()
    expect(refusDuNomDUnAutreReleve('telechargement.csv', { du: '2025-12-15', au: '2026-02-15' }, controles)).toBeNull()
    expect(refusDuNomDUnAutreReleve('releve-02.csv', { du: '2026-02-01', au: '2026-02-28' }, controles)).toBeNull()
    expect(refusDuNomDUnAutreReleve('telechargement.csv', null, controles)).toBeNull()
    expect(refusDuNomDUnAutreReleve(null, { du: '2026-02-01', au: '2026-02-28' }, controles)).toBeNull()
    expect(refusDuNomDUnAutreReleve('telechargement.csv', { du: '2026-02-01', au: '2026-02-28' },
      [{ source_fichier: 'telechargement.csv', periode_debut: null, periode_fin: null }])).toBeNull()
  })
})

// LA RÉPÉTITION EN BASE, de même : un mouvement daté hors de la période du compte (avant `ouvert_le`, après `clos_le`) faisait refuser
// tout le lot par la base (`poser_compte_bancaire`, 23514), que l'écran ne disait pas avant le clic.
describe('les dates du fichier hors de la période du compte', () => {
  const borne = compteDeLImport(lus(PRINCIPAL, compte('s', { libelle: 'Compte épargne pro', ouvert_le: '2026-06-01', clos_le: '2026-11-30' })), 's')
  it('se refusent avant le clic, comptées, la première et la dernière nommées', () => {
    expect(refusDesDatesHorsDuCompte(['2026-05-01', '2026-06-10', '2026-05-20'], borne))
      .toBe('Le compte « Compte épargne pro » est tenu du 01/06/2026 au 30/11/2026 : 2 opérations de ce fichier tombent hors de cette '
        + 'période (du 01/05/2026 au 20/05/2026), et la base refuserait tout le relevé. Importez-le sous le compte dont il est '
        + 'l’extrait, ou corrigez les dates du compte dans la carte « Comptes bancaires » de l’onglet Informations.')
    expect(refusDesDatesHorsDuCompte(['2026-12-01'], borne)).toMatch(/1 opération de ce fichier tombe hors de cette période \(le 01\/12\/2026\)/)
  })
  // Relecture adverse du 25/12/2026 : des deux côtés, la phrase disait « du 01/05/2026 au 01/12/2026 », un intervalle qui englobait
  // toute la période du compte ; deux opérations du même jour, « du X au X ».
  it('des deux côtés de la période : chaque groupe dit à part, compté, la plus ancienne et la plus récente nommées', () => {
    expect(refusDesDatesHorsDuCompte(['2026-12-01', '2026-05-01', '2026-06-10', '2026-05-20', '2026-12-15'], borne))
      .toBe('Le compte « Compte épargne pro » est tenu du 01/06/2026 au 30/11/2026 : 4 opérations de ce fichier tombent hors de cette '
        + 'période (2 avant son ouverture, la plus ancienne le 01/05/2026 ; 2 après sa clôture, la plus récente le 15/12/2026), et la '
        + 'base refuserait tout le relevé. Importez-le sous le compte dont il est l’extrait, ou corrigez les dates du compte dans la '
        + 'carte « Comptes bancaires » de l’onglet Informations.')
    expect(refusDesDatesHorsDuCompte(['2026-05-01', '2026-12-01'], borne))
      .toMatch(/2 opérations de ce fichier tombent hors de cette période \(1 avant son ouverture, le 01\/05\/2026 ; 1 après sa clôture, le 01\/12\/2026\)/)
  })
  it('deux opérations du même jour : « le X », jamais « du X au X »', () => {
    expect(refusDesDatesHorsDuCompte(['2026-05-01', '2026-05-01'], borne))
      .toMatch(/2 opérations de ce fichier tombent hors de cette période \(le 01\/05\/2026\)/)
    expect(refusDesDatesHorsDuCompte(['2026-12-02', '2026-12-02', '2026-12-02'], borne)).not.toMatch(/du 02\/12\/2026 au 02\/12\/2026/)
  })
  it('passe : dans la période, un compte sans dates, un dossier sans compte encore, rien à importer', () => {
    expect(refusDesDatesHorsDuCompte(['2026-06-01', '2026-11-30'], borne)).toBeNull()
    expect(refusDesDatesHorsDuCompte(['1990-01-01'], compteDeLImport(lus(PRINCIPAL), null))).toBeNull()
    expect(refusDesDatesHorsDuCompte(['1990-01-01'], { cas: 'premier' })).toBeNull()
    expect(refusDesDatesHorsDuCompte([], borne)).toBeNull()
  })
  it('un compte ouvert seulement, ou clos seulement', () => {
    const ouvert = compteDeLImport(lus(compte('o', { libelle: 'Ouvert', ouvert_le: '2026-03-01' })), null)
    expect(refusDesDatesHorsDuCompte(['2026-02-28'], ouvert)).toMatch(/^Le compte « Ouvert » est tenu depuis le 01\/03\/2026 : /)
    const clos = compteDeLImport(lus(compte('c', { libelle: 'Clos', clos_le: '2026-03-01' })), null)
    expect(refusDesDatesHorsDuCompte(['2026-03-02'], clos)).toMatch(/^Le compte « Clos » est tenu jusqu’au 01\/03\/2026 : /)
  })
})

const ofx = (acctid: string | null) => `OFXHEADER:100
DATA:OFXSGML
VERSION:102
ENCODING:UTF-8

<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>EUR
<BANKACCTFROM><BANKID>30002<BRANCHID>00550${acctid === null ? '' : `<ACCTID>${acctid}`}<ACCTTYPE>CHECKING</BANKACCTFROM>
<BANKTRANLIST><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260310<TRNAMT>-12.50<FITID>1<NAME>FRAIS
<BANKACCTTO><BANKID>1<ACCTID>99999999<ACCTTYPE>CHECKING</BANKACCTTO></STMTTRN></BANKTRANLIST>
</STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`

describe('l’OFX confronté au compte choisi', () => {
  it('un OFX rend les quatre derniers caractères de son compte, jamais le numéro, ni dans ses lignes', () => {
    const lu = lireReleveOfxQif(ofx('0000123456 7'))
    expect(lu && lu.refus === null && lu.finDIdentifiant).toBe('4567')
    expect(JSON.stringify(lu && lu.refus === null ? lu.lignes : null)).not.toMatch(/123456/)
    // Le compte du virement (BANKACCTTO, dans l'opération) n'est pas celui du relevé.
    expect(lu && lu.refus === null && lu.finDIdentifiant).not.toBe('9999')
    const sans = lireReleveOfxQif(ofx(null))
    expect(sans && sans.refus === null && sans.finDIdentifiant).toBeNull()
    expect(finDeLIdentifiant('f-12')).toBeNull()
    expect(finDeLIdentifiant('ab-cd12')).toBe('CD12')
  })
  it('se refuse quand un autre compte retient ces caractères, ou que le compte choisi en retient d’autres', () => {
    const p = { ...PRINCIPAL, fin_d_identifiant: '4567' }
    const lecture = lus(p, SECOND)
    expect(refusDeLIdentifiant('4567', compteDeLImport(lecture, 's'), lecture))
      .toBe('Ce relevé OFX est celui du compte « Compte principal » : l’identifiant de compte qu’il porte finit comme celui des '
        + 'relevés OFX déjà importés sous lui. Choisissez ce compte, plutôt que « Compte épargne pro ».')
    expect(refusDeLIdentifiant('8888', compteDeLImport(lecture, 'p'), lecture)).toMatch(/n’est pas celui du compte « Compte principal ».*Choisissez le compte/)
    // Un seul compte : l'OFX d'un autre compte se refuse, et dit qu'il se crée d'abord.
    expect(refusDeLIdentifiant('8888', compteDeLImport(lus(p), null), lus(p))).toMatch(/ce compte se crée d’abord/)
  })
  it('passe : les mêmes caractères, un compte qui n’en retient encore aucun, un CSV ou un QIF, un dossier sans compte', () => {
    const p = { ...PRINCIPAL, fin_d_identifiant: '4567' }
    const lecture = lus(p, SECOND)
    expect(refusDeLIdentifiant('4567', compteDeLImport(lecture, 'p'), lecture)).toBeNull()
    expect(refusDeLIdentifiant('8888', compteDeLImport(lecture, 's'), lecture)).toBeNull()
    expect(refusDeLIdentifiant(null, compteDeLImport(lecture, 's'), lecture)).toBeNull()
    expect(refusDeLIdentifiant('8888', { cas: 'premier' }, lus())).toBeNull()
    expect(refusDeLIdentifiant('8888', { cas: 'tout_le_dossier' }, { etat: 'sans_objet' })).toBeNull()
  })
  it('la fin se pose sur un compte qui n’en retient aucune, jamais par-dessus une autre', () => {
    const lecture = lus(PRINCIPAL, SECOND)
    expect(finAPoser('8888', compteDeLImport(lecture, 's'))).toBe('8888')
    expect(finAPoser('4567', compteDeLImport(lus({ ...PRINCIPAL, fin_d_identifiant: '4567' }), null))).toBeNull()
    expect(finAPoser(null, compteDeLImport(lecture, 's'))).toBeNull()
    expect(finAPoser('8888', { cas: 'premier' })).toBeNull()
  })
})

describe('la migration de la fin d’identifiant', () => {
  const trouver = (motif: RegExp, dossiers: readonly string[]) => {
    const trouves: string[] = []
    for (const dossier of dossiers) {
      const chemin = new URL(dossier, import.meta.url).pathname
      if (!existsSync(chemin)) continue
      for (const nom of readdirSync(chemin)) if (motif.test(nom)) trouves.push(chemin + nom)
    }
    expect(trouves, String(motif)).toHaveLength(1)
    return trouves[0]
  }
  const chemin = trouver(/^\d{14}_fin_d_identifiant_des_comptes_bancaires\.sql$/, ['../../supabase/preparees/', '../../supabase/schema/'])
  const migration = readFileSync(chemin, 'utf8')
  const retour = readFileSync(trouver(/^\d{14}_retour_fin_d_identifiant_des_comptes_bancaires\.sql$/, ['../../supabase/preparees/retour/']), 'utf8')
  it('la forme que la base tient est celle que le module rend', () => {
    expect(migration).toContain("check (fin_d_identifiant ~ '^[0-9A-Z]{4}$')")
    for (const v of ['0000123456 7', 'ab-cd12', '12345678901234']) expect(finDeLIdentifiant(v)).toMatch(/^[0-9A-Z]{4}$/)
  })
  it('n’ajoute qu’une colonne, sans rien retirer ; son retour la retire', () => {
    expect(migration).not.toMatch(/\b(drop|delete|truncate)\b/i)
    expect(migration).not.toMatch(/create (policy|function|trigger)|security definer/i)
    expect(retour).toMatch(/alter table public\.comptes_bancaires drop column fin_d_identifiant;/i)
  })
  it('elle suit MCB1 : dans l’export avec elle (en base depuis le 12/11/2026), et les écrans ne se lèvent pas sans elle', () => {
    expect(COMPTES_BANCAIRES_EN_BASE).toBe(chemin.includes('/supabase/schema/'))
    if (COMPTES_BANCAIRES_PREVUS) expect(chemin.includes('/supabase/schema/')).toBe(true)
  })
  it('son essai est rejoué par la liste des essais', () => {
    expect(existsSync(new URL('../../supabase/essais/finDIdentifiantDesComptes.sql', import.meta.url))).toBe(true)
  })
})
