import { describe, expect, it } from 'vitest'
import {
  avisDuTableauDesImmobilisations, calculer2035SD, debutDeLaProfession, mentionDeLaSortie, modeLineaire, sortiesDuTableau,
  periodeDeLaDeclaration, tableauDesImmobilisations, totauxDesLignes,
} from './declaration2035SD'
import type { Entree2035SD } from './declaration2035SD'
import { amortissementCumuleCentimes, dotationDeLExercice, rang360 } from './amortissements'
import { calculerDeclaration2035 } from './declaration2035'
import { arrondirPourFormulaire, valeursDesCases } from './cases2035'
import { cotisationsComptees } from './cotisationRapprochee'
import { paiementsDesPieces } from './rattachement'
import { PLAN_PAR_DEFAUT } from './planComptable'
import { ventesFactureesVides } from '../test/ventesFacturees'
import { CAISSE_ABSENTE } from './recettesDeCaisse'
import { AUCUNE_SAISIE_2035 } from './saisies2035'
import type { Categorie, Immobilisation, Piece } from './types'
import { ECRITURES_LIBRES_ABSENTES } from './ecrituresLibresDesExports'
import { SORTIES_ABSENTES, type SortiesDuRegistre } from './sortieDImmobilisation'
import type { SortieEnBase } from './sortieDImmobilisationEnBase'
import { VEHICULES_AU_REEL_ABSENTS } from './vehiculesAuReelDeLa2035'

// LA DÉCLARATION 2035-SD : CE QU'ELLE REPORTE (docs/conceptions/55-formulaire-2035-sd.md). Rigueur entière sur les reports :
// le tableau des immobilisations est confronté à la case CH que la 2035-B du MÊME jeu d'essai imprime, par le vrai moteur.

const bien = (o: Partial<Immobilisation>): Immobilisation => ({
  id: 'b', dossier_id: 'd1', piece_id: null, nature_id: null, libelle: 'Ordinateur', valeur: 1500,
  date_acquisition: '2025-01-01', date_mise_en_service: null, duree_annees: 3, created_at: '2025-01-01T00:00:00Z', ...o,
})

const entree = (o: Partial<Entree2035SD>): Entree2035SD => ({
  annee: 2025, formulaire: new Map(), immobilisations: [], assujettiTva: false, vehiculesSousLeBareme: 0, sorties: SORTIES_ABSENTES, ...o,
})

const categories = [{ id: 'c-achats', poste_2035: 'Achats' }, { id: 'c-recettes', poste_2035: 'Recettes' }] as Categorie[]

// Le formulaire 2035-A/B du jeu d'essai, par le moteur de l'onglet Clôture : CH y est la somme des dotations du registre.
function formulaireDe(immobilisations: Immobilisation[], pieces: Piece[] = [], annee = 2025, sorties: SortiesDuRegistre = SORTIES_ABSENTES): Map<string, number> {
  const declaration = calculerDeclaration2035(
    annee, pieces, categories, immobilisations, cotisationsComptees([], [], 'tresorerie'), [], false,
    paiementsDesPieces([], [], [], []), [], [], PLAN_PAR_DEFAUT, ventesFactureesVides('d1'), { etat: 'sans_bascule' }, CAISSE_ABSENTE, ECRITURES_LIBRES_ABSENTES, sorties, VEHICULES_AU_REEL_ABSENTS,
  )
  return arrondirPourFormulaire(valeursDesCases(declaration, AUCUNE_SAISIE_2035).valeurs, annee)
}

describe('modeLineaire', () => {
  it('dit le taux linéaire de la durée, au centième, à la française', () => {
    expect(modeLineaire(5)).toBe('L 20 %')
    expect(modeLineaire(3)).toBe('L 33,33 %')
    expect(modeLineaire(7)).toBe('L 14,29 %')
    expect(modeLineaire(10)).toBe('L 10 %')
  })
})

describe('le tableau des immobilisations, confronté à la case CH du même jeu d’essai', () => {
  // Trois biens dont chaque dotation 2025 tombe à un demi-euro près : arrondies seules, elles feraient une colonne qui ne
  // redit pas CH. Mis en service le 1er juillet (prorata), sur trois, quatre et sept ans.
  const biens = [
    bien({ id: 'b1', libelle: 'Ordinateur', valeur: 1005, date_acquisition: '2025-07-01', duree_annees: 3 }),
    bien({ id: 'b2', libelle: 'Bureau', valeur: 2004, date_acquisition: '2025-07-01', duree_annees: 4 }),
    bien({ id: 'b3', libelle: 'Fauteuil', valeur: 707, date_acquisition: '2025-07-01', duree_annees: 7 }),
    bien({ id: 'b4', libelle: 'Échographe', valeur: 12345.67, date_acquisition: '2023-03-15', date_mise_en_service: '2023-04-02', duree_annees: 5 }),
    // Acquis après l'exercice : hors du tableau.
    bien({ id: 'b5', libelle: 'Tablette', valeur: 800, date_acquisition: '2026-02-01', duree_annees: 3 }),
  ]
  const formulaire = formulaireDe(biens)
  const t = tableauDesImmobilisations(entree({ formulaire, immobilisations: biens }))

  it('la dotation nette (A − B) est la case CH que la 2035-B imprime, et la colonne 7 s’additionne en A', () => {
    expect(formulaire.get('CH')).toBeGreaterThan(0)
    expect(t.concorde).toBe(true)
    expect(t.totalGeneral).toBe(formulaire.get('CH'))
    expect(t.dotationNette).toBe(formulaire.get('CH'))
    expect(t.lignes.reduce((s, l) => s + l.annee, 0)).toBe(t.totalGeneral)
    expect(avisDuTableauDesImmobilisations(t)).toEqual([])
    // Le jeu d'essai mord : chaque dotation arrondie seule ferait une colonne qui ne redit pas CH.
    const arrondiesSeules = biens.filter((b) => b.date_acquisition <= '2025-12-31')
      .reduce((s, b) => s + Math.round(dotationDeLExercice(b, 2025)), 0)
    expect(arrondiesSeules).not.toBe(formulaire.get('CH'))
  })

  it('chaque dotation est l’arrondi inférieur ou supérieur de celle du registre, jamais plus loin', () => {
    for (const l of t.lignes) {
      const exacte = dotationDeLExercice(biens.find((b) => b.id === l.id)!, 2025)
      expect(Math.abs(l.annee - exacte), l.nature).toBeLessThan(1)
    }
  })

  it('les antérieurs sont le cumul au 31 décembre d’avant, la base la valeur, à l’euro', () => {
    const echographe = t.lignes.find((l) => l.id === 'b4')!
    expect(echographe.base).toBe(12346)
    expect(echographe.anterieurs).toBe(Math.round(Number(amortissementCumuleCentimes(biens[3], rang360('2024-12-31'))) / 100))
    expect(echographe.miseEnService).toBe('2023-04-02')
    expect(echographe.mode).toBe('L 20 %')
  })

  it('ne retient que les biens acquis au plus tard le 31 décembre, dans l’ordre de leur mise en service', () => {
    expect(t.lignes.map((l) => l.id)).toEqual(['b4', 'b2', 'b3', 'b1'])
  })

  it('un dossier qui n’est pas redevable porte le prix payé en colonne 2 et ne sert pas la colonne 3', () => {
    for (const l of t.lignes) {
      expect(l.prixTtc).toBe(l.base)
      expect(l.tvaDeduite).toBe(0)
    }
  })

  it('un dossier redevable : les colonnes 2 et 3 sont à saisir, et ses totaux aussi, jamais 0', () => {
    const r = tableauDesImmobilisations(entree({ formulaire, immobilisations: biens, assujettiTva: true }))
    expect(r.lignes.every((l) => l.prixTtc === 'a_saisir' && l.tvaDeduite === 'a_saisir')).toBe(true)
    expect(totauxDesLignes(r.lignes)).toMatchObject({ prixTtc: 'a_saisir', tvaDeduite: 'a_saisir' })
    expect(avisDuTableauDesImmobilisations(r).join(' ')).toMatch(/colonnes 2 et 3/)
  })

  it('un véhicule amorti sous le barème : (B) et la dotation nette sont à saisir, A reste la somme', () => {
    const r = tableauDesImmobilisations(entree({ formulaire, immobilisations: biens, vehiculesSousLeBareme: 'a_saisir' }))
    expect(r.vehiculesSousLeBareme).toBe('a_saisir')
    expect(r.dotationNette).toBe('a_saisir')
    expect(r.totalGeneral).toBe(formulaire.get('CH'))
    expect(avisDuTableauDesImmobilisations(r).join(' ')).toMatch(/ne sont pas tous dits \(carte Véhicules\)/)
  })

  // CADRE7-Q2 (A), 17/11/2026 : le total B du cadre 7, dit dans la carte Véhicules, devient la ligne (B).
  it('des amortissements à réintégrer dits : (B) les porte, la dotation nette est A − B, et l’écart avec CH se dit', () => {
    const r = tableauDesImmobilisations(entree({ formulaire, immobilisations: biens, vehiculesSousLeBareme: 300 }))
    expect(r.vehiculesSousLeBareme).toBe(300)
    expect(r.dotationNette).toBe(r.totalGeneral - 300)
    expect(avisDuTableauDesImmobilisations(r).join(' ')).toMatch(/n’est pas la case CH de la 2035-B/)
  })

  // Les avis s'écrivent au bas de la page 3 du PDF, en Helvetica : un caractère hors de WinAnsi (CP1252) y fait lever pdf-lib.
  it('chaque avis du tableau ne porte que des caractères que le PDF sait écrire (CP1252)', async () => {
    const { StandardFonts, PDFDocument } = await import('pdf-lib')
    const police = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica)
    const redevable = tableauDesImmobilisations(entree({ formulaire, immobilisations: biens, assujettiTva: true, vehiculesSousLeBareme: 'a_saisir' }))
    const autre = new Map(formulaire).set('CH', (formulaire.get('CH') ?? 0) + 40)
    const ecart = tableauDesImmobilisations(entree({ formulaire: autre, immobilisations: biens, vehiculesSousLeBareme: 300 }))
    const avis = [...avisDuTableauDesImmobilisations(redevable), ...avisDuTableauDesImmobilisations(ecart)]
    expect(avis).toHaveLength(4)
    for (const a of avis) expect(() => police.encodeText(a), a).not.toThrow()
  })

  it('un tableau qui ne redit pas CH le dit, et ne force aucune ligne vers CH', () => {
    const autre = new Map(formulaire).set('CH', (formulaire.get('CH') ?? 0) + 40)
    const r = tableauDesImmobilisations(entree({ formulaire: autre, immobilisations: biens }))
    expect(r.concorde).toBe(false)
    expect(r.totalGeneral).toBe(t.lignes.length === 0 ? 0 : r.lignes.reduce((s, l) => s + l.annee, 0))
    expect(Math.abs(r.totalGeneral - (formulaire.get('CH') ?? 0))).toBeLessThanOrEqual(2)
    expect(avisDuTableauDesImmobilisations(r)[0]).toMatch(/ne redit pas la case CH/)
  })
})

// LE CUMUL REPRIS D'UN BIEN (EXP58-Q5) : le tableau des immobilisations de la 2035 lit le plan continué — les antérieurs de
// l'année qui suit la reprise sont le cumul de l'ancien tableau, et la colonne 7 la dotation continuée, que la case CH de la
// 2035-B (le vrai moteur, sur le même registre) compte aussi.
describe('le tableau des immobilisations d’un bien qui porte un cumul repris', () => {
  const biens = [
    bien({ id: 'r1', libelle: 'Fauteuil repris', valeur: 4800, date_acquisition: '2022-03-15', duree_annees: 5, cumul_repris: 2000, cumul_repris_au: '2024-12-31' }),
    bien({ id: 'r2', libelle: 'Ordinateur', valeur: 1005, date_acquisition: '2025-07-01', duree_annees: 3 }),
  ]
  const formulaire = formulaireDe(biens)
  const t = tableauDesImmobilisations(entree({ formulaire, immobilisations: biens }))

  it('les antérieurs sont le cumul repris, la colonne 7 la dotation du plan continué', () => {
    const repris = t.lignes.find((l) => l.id === 'r1')!
    expect(repris.anterieurs).toBe(2000)
    expect(repris.base).toBe(4800)
    expect(dotationDeLExercice(biens[0], 2025)).toBe(1269.52)
    expect(Math.abs(repris.annee - 1269.52)).toBeLessThan(1)
  })

  it('et la case CH de la 2035-B les compte de même : le tableau la redit', () => {
    expect(formulaire.get('CH')).toBe(Math.round(1269.52 + dotationDeLExercice(biens[1], 2025)))
    expect(t.concorde).toBe(true)
    expect(t.totalGeneral).toBe(formulaire.get('CH'))
  })

  it('l’année d’après, les antérieurs sont le cumul repris plus la dotation continuée', () => {
    const suivant = tableauDesImmobilisations(entree({ annee: 2026, formulaire: formulaireDe(biens, [], 2026), immobilisations: biens }))
    expect(suivant.lignes.find((l) => l.id === 'r1')!.anterieurs).toBe(Math.round(2000 + 1269.52))
  })
})

// LE BIEN SORTI DU REGISTRE EN COURS D'ANNÉE (conception 63, SORTIE-Q1 (A)) : le cas du dossier de démonstration en 2026 — la table
// reprise de 2022 (4 352,14 € sur cinq ans) mise au rebut le 15/10/2026, et l'appareil de 2025 (3 081,67 € sur cinq ans). La case CH
// du vrai moteur arrête la dotation de la table à la veille (686,67 €) ; un tableau qui ignorerait la sortie porterait son annuité
// entière (870,43 €) : 616 + 870 = 1 486 € contre CH = 616,33 + 686,67 = 1 303 €, l'écart nu que Clôture affichait.
describe('le tableau des immobilisations d’un bien sorti du registre dans l’année', () => {
  const table = bien({ id: 'table', libelle: 'Table fictive reprise', valeur: 4352.14, date_acquisition: '2022-03-01', date_mise_en_service: '2022-03-01', duree_annees: 5 })
  const appareil = bien({ id: 'appareil', libelle: 'Appareil fictif', valeur: 3081.67, date_acquisition: '2025-04-01', date_mise_en_service: '2025-04-01', duree_annees: 5 })
  const sortieDe = (immobilisation_id: string, date_sortie: string): SortieEnBase => ({
    id: `s-${immobilisation_id}`, dossier_id: 'd1', immobilisation_id, nature: 'mise_au_rebut', date_sortie, prix: 0,
    quote_part_numerateur: 1, quote_part_denominateur: 1, base_deductible: null, annees_sous_bareme: [], deduits_du_cumul_repris: null,
    exoneration_numerateur: null, exoneration_denominateur: null, modifiee_le: `${date_sortie}T09:00:00Z`,
  })
  const sorties: SortiesDuRegistre = { etat: 'lues', sorties: [sortieDe('table', '2026-10-15')] }
  const biens = [table, appareil]
  const formulaire = formulaireDe(biens, [], 2026, sorties)

  it('la colonne 7 du bien sorti s’arrête à la veille, comme CH : le tableau la redit, sans avis', () => {
    expect(formulaire.get('CH')).toBe(1303)
    const t = tableauDesImmobilisations(entree({ annee: 2026, formulaire, immobilisations: biens, sorties }))
    expect(t.concorde).toBe(true)
    expect(t.totalGeneral).toBe(1303)
    expect(t.lignes.map((l) => [l.id, l.anterieurs, l.annee])).toEqual([['table', 3337, 687], ['appareil', 462, 616]])
    expect(avisDuTableauDesImmobilisations(t)).toEqual([])
  })

  it('les sorties ignorées refont l’écart de la démonstration : 1 486 € contre 1 303 €', () => {
    const t = tableauDesImmobilisations(entree({ annee: 2026, formulaire, immobilisations: biens, sorties: SORTIES_ABSENTES }))
    expect(t.concorde).toBe(false)
    expect(t.totalGeneral).toBe(1486)
    expect(dotationDeLExercice(table, 2026)).toBe(870.43)
  })

  it('l’année d’après, le bien sorti n’est plus au tableau ; l’année d’avant, il y est entier (870,43 €, le reste le plus fort prend l’euro)', () => {
    const suivant = tableauDesImmobilisations(entree({ annee: 2027, formulaire: formulaireDe(biens, [], 2027, sorties), immobilisations: biens, sorties }))
    expect(suivant.lignes.map((l) => l.id)).toEqual(['appareil'])
    expect(suivant.concorde).toBe(true)
    const avant = tableauDesImmobilisations(entree({ formulaire: formulaireDe(biens, [], 2025, sorties), immobilisations: biens, sorties }))
    expect(avant.lignes.find((l) => l.id === 'table')!.annee).toBe(871)
    expect(avant.concorde).toBe(true)
  })

  // La conception 63, § 6 : la ligne du bien sorti DIT sa sortie ; celle d'un bien qui ne sort pas reste celle d'hier, clé pour clé.
  it('la ligne du bien sorti porte sa sortie ; celle de l’autre bien, aucune clé de plus', () => {
    const t = tableauDesImmobilisations(entree({ annee: 2026, formulaire, immobilisations: biens, sorties }))
    expect(t.lignes.find((l) => l.id === 'table')!.sortie).toEqual({ date: '2026-10-15', nature: 'mise_au_rebut' })
    const autre = t.lignes.find((l) => l.id === 'appareil')!
    expect('sortie' in autre).toBe(false)
    const sansSorties = tableauDesImmobilisations(entree({ annee: 2026, formulaire, immobilisations: [appareil], sorties: SORTIES_ABSENTES }))
    expect(JSON.stringify(autre)).toBe(JSON.stringify(sansSorties.lignes[0]))
    expect(sortiesDuTableau(t)).toEqual(['« Table fictive reprise », sorti le 15/10/2026 (mise au rebut)'])
  })

  it('une sortie d’une autre année ne se dit pas : l’année d’avant, le bien est encore détenu', () => {
    const avant = tableauDesImmobilisations(entree({ formulaire: formulaireDe(biens, [], 2025, sorties), immobilisations: biens, sorties }))
    expect(avant.lignes.every((l) => !('sortie' in l))).toBe(true)
    expect(sortiesDuTableau(avant)).toEqual([])
  })

  it('la mention, aux mots de la fiche du bien : avec la nature à l’écran, sans elle sur le PDF', () => {
    expect(mentionDeLaSortie({ date: '2026-03-01', nature: 'cession' }, true)).toBe('sorti le 01/03/2026 (cession)')
    expect(mentionDeLaSortie({ date: '2026-03-01', nature: 'retrait' }, true)).toBe('sorti le 01/03/2026 (reprise dans le patrimoine privé)')
    expect(mentionDeLaSortie({ date: '2026-03-01', nature: 'mise_au_rebut' }, false)).toBe('sorti le 01/03/2026')
  })
})

describe('la récapitulation', () => {
  it('reporte CP en bénéfice, CR en déficit, depuis les cases que le PDF de la 2035-B imprime', () => {
    const pieces = [{
      id: 'p', statut: 'validee', type_piece: 'vente', date_piece: '2025-03-10', montant_ht: 5000, montant_ttc: 5000,
      categorie_id: 'c-recettes',
    } as Piece]
    const formulaire = formulaireDe([], pieces)
    const d = calculer2035SD(entree({ formulaire }))
    expect(d.benefice).toBe(formulaire.get('CP'))
    expect(d.deficit).toBe(formulaire.get('CR') ?? 0)

    const deficitaire = calculer2035SD(entree({ formulaire: new Map([['CP', 0], ['CR', 1234]]) }))
    expect(deficitaire).toMatchObject({ benefice: 0, deficit: 1234 })
  })

  it('reprend CB et CK de la 2035-B, à l’euro, pour le report du cadre II ; absentes, nulles', () => {
    expect(calculer2035SD(entree({ formulaire: new Map([['CB', 2833], ['CP', 10]]) })).plusEtMoinsValuesACourtTerme).toEqual({ cb: 2833, ck: 0 })
    expect(calculer2035SD(entree({ formulaire: new Map([['CK', 412]]) })).plusEtMoinsValuesACourtTerme).toEqual({ cb: 0, ck: 412 })
    expect(calculer2035SD(entree({ formulaire: new Map() })).plusEtMoinsValuesACourtTerme).toEqual({ cb: 0, ck: 0 })
  })

  it('un registre vide : un tableau vide, A et la dotation nette à 0 (rien ne s’imprime), concordant avec CH nulle', () => {
    const t = calculer2035SD(entree({ formulaire: new Map() })).immobilisations
    expect(t).toMatchObject({ lignes: [], totalGeneral: 0, dotationNette: 0, concorde: true })
  })
})

// 2035SD-Q1 (A), 17/11/2026 : la date de début de la profession reprend le début d'activité de l'onglet Cotisations.
describe('debutDeLaProfession', () => {
  it('reprend le début d’activité qui précède la fin de l’exercice, sinon rien', () => {
    expect(debutDeLaProfession('2019-09-01', 2025)).toBe('2019-09-01')
    expect(debutDeLaProfession('2025-12-31', 2025)).toBe('2025-12-31')
    expect(debutDeLaProfession('2026-01-01', 2025)).toBeNull()
    expect(debutDeLaProfession(null, 2025)).toBeNull()
    expect(debutDeLaProfession('01/09/2019', 2025)).toBeNull()
  })
})

// Filet du 01/01/2027 (filet-2035-e-sd#3) : les deux bornes de la période d'une activité commencée dans l'année.
describe('Filet du 01/01/2027 — periodeDeLaDeclaration à ses bornes', () => {
  it('un début le 31 décembre fait une période d’un jour ; un début le 2 janvier, du 2 janvier au 31 décembre', () => {
    expect(periodeDeLaDeclaration('2025-12-31', 2025)).toEqual({ du: '2025-12-31', au: '2025-12-31' })
    expect(periodeDeLaDeclaration('2025-01-02', 2025)).toEqual({ du: '2025-01-02', au: '2025-12-31' })
  })
})
