import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import {
  A_SAISIR, ajusterALaLargeur, celluleADroite, decouperLesLignes, geometrieDuTableau, grilleDuSiret, nomDuDeclarant2035SD, notesDeLaDeuxiemePage,
  mentionDeLaPeriode, notesDeLaPremierePage, planDeRemplissage2035SD, PAS_DU_TABLEAU,
} from './gabarit2035SD'
import type { Inscription2035SD, PageQuadrillee } from './gabarit2035SD'
import type { Declaration2035SD, LigneDesImmobilisations } from './declaration2035SD'
import { periodeDeLaDeclaration } from './declaration2035SD'
import { MODELES_2035_SD } from './modeles2035SD'

// LE GABARIT DE LA DÉCLARATION 2035-SD, SUR LE VRAI FORMULAIRE (millésime 2026, cerfa 11176*28). Les cases se repèrent par
// leurs libellés et leurs filets : ce test dit, millésime par millésime, que chacune est retrouvée là où le formulaire la
// trace — relevé le 17/11/2026 sur le fichier de la DGFiP (2035-sd_5382.pdf).

async function lirePages(chemin: string): Promise<PageQuadrillee[]> {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(`public${chemin}`)) }).promise
  const pages: PageQuadrillee[] = []
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n)
    const fragments = (await page.getTextContent()).items
      .filter((i) => 'str' in i)
      .map((i) => {
        const t = i as { str: string; transform: number[]; width: number; height: number }
        return { texte: t.str, x: t.transform[4], y: t.transform[5], largeur: t.width, hauteur: t.height }
      })
    const ops = await page.getOperatorList()
    const filets: PageQuadrillee['filets'] = []
    const horizontaux: PageQuadrillee['horizontaux'] = []
    for (let i = 0; i < ops.fnArray.length; i++) {
      if (ops.fnArray[i] !== pdfjs.OPS.constructPath) continue
      const boite = ops.argsArray[i][2] as number[] | undefined
      if (!boite) continue
      const [x0, y0, x1, y1] = boite
      if (x1 - x0 <= 2 && y1 - y0 > 4) filets.push({ x: (x0 + x1) / 2, y0, y1 })
      else if (y1 - y0 <= 2 && x1 - x0 > 4) horizontaux.push({ y: (y0 + y1) / 2, x0, x1 })
    }
    pages.push({ fragments, filets, horizontaux })
  }
  return pages
}

const ligne = (o: Partial<LigneDesImmobilisations>): LigneDesImmobilisations => ({
  id: 'b', nature: 'Ordinateur', miseEnService: '2025-03-01', prixTtc: 1500, tvaDeduite: 0, base: 1500, mode: 'L 33,33 %',
  anterieurs: 0, annee: 417, ...o,
})

const declaration = (o: Partial<Declaration2035SD> = {}, lignes: LigneDesImmobilisations[] = [ligne({})]): Declaration2035SD => {
  const total = lignes.reduce((s, l) => s + l.annee, 0)
  return {
    annee: 2025, benefice: 54321, deficit: 0,
    immobilisations: { lignes, totalGeneral: total, vehiculesSousLeBareme: 0, dotationNette: total, ch: total, concorde: true },
    plusEtMoinsValuesACourtTerme: { cb: 0, ck: 0 },
    ...o,
  }
}

const ENTETE = { nom: 'Dupont Jeanne', activite: 'Activités des infirmiers', siret: '12345678900011', adresse: '3 rue des Lilas\n75011 Paris', debutDeLaProfession: '2019-09-01', periode: null }

const dans = (i: Inscription2035SD | undefined, gauche: number, droite: number) =>
  !!i && (i.alignement === 'droite' ? i.x > gauche && i.x <= droite : i.x >= gauche && i.x < droite)

let pages: PageQuadrillee[] = []
beforeAll(async () => {
  pages = await lirePages(MODELES_2035_SD.get(2026)!.chemin)
})

describe('le formulaire 2035-SD 2026, relu', () => {
  it('a ses quatre pages, et ne porte aucun code de case : tout se repère par libellé', () => {
    expect(pages).toHaveLength(4)
    const codes = pages[0].fragments.filter((f) => /^(AA|CP|CR|CH)$/.test(f.texte.trim()))
    expect(codes).toEqual([])
  })

  it('la ligne 1 : « Bénéfice » et « Déficit » ont chacun leur case à droite, sur la même ligne', () => {
    const benefice = celluleADroite(pages[0], (t) => t === 'Bénéfice')
    const deficit = celluleADroite(pages[0], (t) => t === 'Déficit')
    expect(benefice).toMatchObject({ gauche: 337, droite: 399.1 })
    expect(deficit).toMatchObject({ gauche: 463.3, droite: 580.5 })
    expect(benefice!.y).toBe(deficit!.y)
  })

  it('le SIRET : une case en page 1, une grille de quatorze en pages 3 et 4 (d’un pas irrégulier sur la 4)', () => {
    expect(grilleDuSiret(pages[0])).toBeNull()
    expect(celluleADroite(pages[0], (t) => t === 'N° SIRET')).toMatchObject({ gauche: 89.9, droite: 305.1 })
    for (const p of [pages[2], pages[3]]) {
      const grille = grilleDuSiret(p)
      expect(grille?.centres).toHaveLength(14)
    }
    const pas = grilleDuSiret(pages[3])!.centres.slice(1).map((x, i) => x - grilleDuSiret(pages[3])!.centres[i])
    expect(Math.max(...pas) - Math.min(...pas)).toBeGreaterThan(5)
  })

  it('le tableau I : ses huit colonnes, son corps de vingt lignes, ses totaux, (A), (B) et la dotation nette', () => {
    const g = geometrieDuTableau(pages[2])!
    expect(g).not.toBeNull()
    expect(g.colonnes).toEqual({
      nature: { gauche: 27.8, droite: 103.8 }, date: { gauche: 103.8, droite: 160.8 }, prixTtc: { gauche: 160.8, droite: 217.7 },
      tvaDeduite: { gauche: 217.7, droite: 274.7 }, base: { gauche: 274.7, droite: 331.7 }, mode: { gauche: 331.7, droite: 388.7 },
      anterieurs: { gauche: 388.7, droite: 468.5 }, annee: { gauche: 468.5, droite: 546.2 },
    })
    expect(g.capacite).toBe(20)
    // La dernière ligne du corps reste au-dessus de la ligne « Fraction d'amortissement … société civile de moyens ».
    expect(g.premiereLigne - (g.capacite - 1) * PAS_DU_TABLEAU).toBeGreaterThan(359)
    expect(g.premiereLigne).toBeLessThan(563.6)
    for (const c of [g.a, g.b, g.nette]) expect(c).toMatchObject({ gauche: 468.5, droite: 546.2 })
    expect(g.total).toBeGreaterThan(g.report)
    expect(g.a.y).toBeGreaterThan(g.b.y)
    expect(g.b.y).toBeGreaterThan(g.nette.y)
  })

  it('ces repères ne valent que pour leur page : la page 4 n’a pas de tableau I', () => {
    expect(geometrieDuTableau(pages[3])).toBeNull()
  })
})

describe('planDeRemplissage2035SD', () => {
  // NOT-014 et CES-038 (comparaison n° 8) : la période d'une activité commencée en cours d'année, après ses deux libellés.
  it('la période du début au 31 décembre, sur la ligne « OU À LA PÉRIODE DU … AU … », et la mention qui dit la cessation', () => {
    const periode = periodeDeLaDeclaration('2025-03-15', 2025)
    expect(periode).toEqual({ du: '2025-03-15', au: '2025-12-31' })
    const plan = planDeRemplissage2035SD(pages, declaration(), { ...ENTETE, periode }, [])
    expect(plan.libellesSansAncrage).toEqual([])
    const du = plan.inscriptions.find((i) => i.texte === '15/03/2025')
    const au = plan.inscriptions.find((i) => i.texte === '31/12/2025')
    // « OU À LA PÉRIODE DU » finit à 292,5 ; « AU » commence à 372,8 et finit à 383,9 ; la ligne de base à 355,2.
    expect(du?.page).toBe(1)
    expect(du!.x).toBeCloseTo(296.5, 0)
    expect(du!.y).toBeCloseTo(355.2, 1)
    expect(du!.x + du!.largeurMax!).toBeLessThan(372.8)
    expect(au?.page).toBe(1)
    expect(au!.x).toBeCloseTo(387.9, 0)
    expect(au!.y).toBeCloseTo(355.2, 1)
    expect(plan.mentionsDeBasDePage.get(1)?.slice(0, 2)).toEqual(mentionDeLaPeriode())
    // Une année entière, un début au 1er janvier ou d'une autre année : rien.
    for (const [debut, annee] of [['2025-01-01', 2025], ['2019-09-01', 2025], ['2026-02-01', 2025]] as const) {
      expect(periodeDeLaDeclaration(debut, annee)).toBeNull()
    }
    expect(periodeDeLaDeclaration(null, 2025)).toBeNull()
    const sans = planDeRemplissage2035SD(pages, declaration(), ENTETE, [])
    expect(sans.inscriptions.some((i) => i.texte === '31/12/2025')).toBe(false)
    expect(sans.mentionsDeBasDePage.get(1)).toEqual(notesDeLaPremierePage())
  })

  it('écrit l’identité, la ligne 1 et le tableau, chaque valeur dans sa case, sans rien laisser sans ancre', () => {
    const plan = planDeRemplissage2035SD(pages, declaration(), ENTETE, [])
    expect(plan.libellesSansAncrage).toEqual([])
    expect(plan.etatsAnnexes).toBe(0)
    const sur = (page: number, texte: string) => plan.inscriptions.find((i) => i.page === page && i.texte === texte)
    expect(dans(sur(1, '54 321'), 337, 399.1)).toBe(true)
    expect(sur(1, 'Dupont Jeanne')).toBeDefined()
    // L'adresse sur une ligne ; le SIRET en clair dans sa case en page 1, chiffre par chiffre en pages 3 et 4.
    expect(sur(1, '3 rue des Lilas, 75011 Paris')).toBeDefined()
    expect(dans(sur(1, '12345678900011'), 89.9, 305.1)).toBe(true)
    for (const page of [3, 4]) expect(plan.inscriptions.filter((i) => i.page === page && /^\d$/.test(i.texte))).toHaveLength(14)
    expect(sur(3, 'Dupont Jeanne')).toBeDefined()
    expect(sur(4, 'Dupont Jeanne')).toBeDefined()
    expect(sur(1, 'Activités des infirmiers')?.largeurMax).toBeLessThan(230)
    // 2035SD-Q1 (A) : la date de début de la profession dans la case tracée à droite de son libellé (x ≈ 440,4 à 580,5),
    // entre les deux lignes de base du libellé (446,9 et 438,0).
    const debut = sur(1, '01/09/2019')!
    expect(dans(debut, 440.4, 580.5)).toBe(true)
    expect(debut.y).toBeCloseTo(442.45, 1)
    // Le tableau : la nature, la date, les montants et le mode dans leurs colonnes ; le total, (A) et la dotation nette.
    const g = geometrieDuTableau(pages[2])!
    expect(dans(sur(3, 'Ordinateur'), 27.8, 103.8)).toBe(true)
    expect(sur(3, '01/03/2025')).toBeDefined()
    expect(sur(3, 'L 33,33 %')).toBeDefined()
    const quatreCentDixSept = plan.inscriptions.filter((i) => i.page === 3 && i.texte === '417')
    // La ligne, le total du tableau, (A) et la dotation nette.
    expect(quatreCentDixSept.map((i) => i.y).sort((a, b) => b - a)).toEqual([g.premiereLigne, g.total, g.a.y, g.nette.y])
    expect(quatreCentDixSept.every((i) => dans(i, 468.5, 546.2))).toBe(true)
    // Rien de nul ne s'imprime : ni la TVA déduite, ni les antérieurs, ni (B), ni le déficit.
    expect(plan.inscriptions.some((i) => i.alignement === 'droite' && i.texte === '0')).toBe(false)
    expect(plan.aSaisir).toEqual([])
    // Les mentions de l'application : page 1 toujours, page 3 seulement avec des avis.
    expect(plan.mentionsDeBasDePage.get(1)?.length).toBe(3)
    expect(plan.mentionsDeBasDePage.has(3)).toBe(false)
    // La rubrique du prélèvement à la source (page 1), le cadre du professionnel de l'expertise comptable, du conseil et la case
    // ECF (page 2) restent vides (2035SD-Q3 (A)) et le DISENT au bas de leur page (comparaison n° 5, NOT-016, NOT-024, NOT-025).
    expect(plan.mentionsDeBasDePage.get(1)).toEqual(notesDeLaPremierePage())
    expect(plan.mentionsDeBasDePage.get(1)?.[2]).toMatch(/« Prélèvement à la source »/)
    expect(plan.mentionsDeBasDePage.get(2)).toEqual(notesDeLaDeuxiemePage())
    expect(notesDeLaDeuxiemePage().join(' ')).toMatch(/professionnel de l’expertise comptable ou du viseur conventionné, et du conseil ; la case ECF/)
    // Rien ne s'inscrit sur la page 2 : ni le nom du cabinet, ni une croix dans la case ECF.
    expect(plan.inscriptions.some((i) => i.page === 2)).toBe(false)
    expect(plan.aSaisir.some((i) => i.page === 2)).toBe(false)
  })

  it('« à saisir » en rouge dans la case qui l’attend, jamais 0 : colonnes 2 et 3 d’un redevable, (B) et la dotation nette', () => {
    const l = ligne({ prixTtc: 'a_saisir', tvaDeduite: 'a_saisir' })
    const d = declaration({}, [l])
    d.immobilisations = { ...d.immobilisations, vehiculesSousLeBareme: 'a_saisir', dotationNette: 'a_saisir' }
    const plan = planDeRemplissage2035SD(pages, d, ENTETE, ['avis du tableau'])
    expect(plan.aSaisir.every((i) => i.texte === A_SAISIR)).toBe(true)
    const g = geometrieDuTableau(pages[2])!
    expect(plan.aSaisir.filter((i) => dans(i, 160.8, 217.7))).toHaveLength(2)
    expect(plan.aSaisir.filter((i) => dans(i, 217.7, 274.7))).toHaveLength(2)
    expect(plan.aSaisir.filter((i) => i.y === g.b.y || i.y === g.nette.y)).toHaveLength(2)
    expect(plan.mentionsDeBasDePage.get(3)).toEqual(['avis du tableau'])
  })

  it('au-delà de vingt biens, un état annexe : la page 3 reporte son total, l’annexe porte le reste', () => {
    const lignes = Array.from({ length: 23 }, (_, k) => ligne({ id: `b${k}`, nature: `Bien ${k}`, annee: 10, base: 100, prixTtc: 100 }))
    const plan = planDeRemplissage2035SD(pages, declaration({}, lignes), ENTETE, [])
    expect(plan.etatsAnnexes).toBe(1)
    const g = geometrieDuTableau(pages[2])!
    expect(plan.inscriptions.filter((i) => i.page === 3 && /^Bien /.test(i.texte))).toHaveLength(20)
    expect(plan.inscriptions.filter((i) => i.page === 5 && /^Bien /.test(i.texte))).toHaveLength(3)
    const enColonne7 = (page: number, y: number) => plan.inscriptions.find((i) => i.page === page && i.y === y && dans(i, 468.5, 546.2))?.texte
    expect(enColonne7(3, g.total)).toBe('200')
    expect(enColonne7(3, g.report)).toBe('30')
    expect(enColonne7(3, g.a.y)).toBe('230')
    expect(enColonne7(5, g.total)).toBe('30')
    expect(enColonne7(5, g.report)).toBeUndefined()
    expect(enColonne7(5, g.a.y)).toBeUndefined()
    expect(plan.mentionsDeBasDePage.get(5)?.[0]).toMatch(/État annexe n° 1/)
    // Le compte s'accorde (lib/pluriel.ts) : « 3 biens, reportés », jamais « bien(s) ».
    expect(plan.mentionsDeBasDePage.get(5)?.[0]).toMatch(/: 3 biens, reportés page 3\.$/)
    const unSeul = planDeRemplissage2035SD(pages, declaration({}, lignes.slice(0, 21)), ENTETE, [])
    expect(unSeul.mentionsDeBasDePage.get(5)?.[0]).toMatch(/: 1 bien, reporté page 3\.$/)
    // L'état annexe dit son déclarant.
    expect(plan.inscriptions.filter((i) => i.page === 5 && /^\d$/.test(i.texte))).toHaveLength(14)
  })

  it('une page dont le tableau ne se retrouve pas : rien n’est dessiné au jugé, et c’est dit', () => {
    const sansTableau = [pages[0], pages[1], { fragments: [], filets: [], horizontaux: [] }, pages[3]]
    const plan = planDeRemplissage2035SD(sansTableau, declaration(), ENTETE, [])
    expect(plan.libellesSansAncrage).toContain('tableau I des immobilisations')
    expect(plan.inscriptions.some((i) => i.page === 3)).toBe(false)
  })

  it('sans SIRET lisible ni nom, rien ne s’écrit à leur place', () => {
    const plan = planDeRemplissage2035SD(pages, declaration(), { nom: null, activite: null, siret: '123', adresse: null, debutDeLaProfession: null, periode: null }, [])
    // Sans début d'activité saisi, la case de la date reste vide.
    expect(plan.inscriptions.some((i) => i.page === 1 && /^\d{2}\/\d{2}\/\d{4}$/.test(i.texte))).toBe(false)
    expect(plan.inscriptions.some((i) => /^\d$/.test(i.texte))).toBe(false)
    expect(plan.libellesSansAncrage).toEqual([])
  })
})

// LA SORTIE D'UN BIEN SUR SA LIGNE (conception 63, § 6) : la mention derrière le nom, gardée ; c'est le nom qui se coupe.
describe('la ligne d’un bien sorti dans l’année', () => {
  // Une police fictive à chasse fixe : un demi-point par point de corps et par caractère.
  const mesure = (texte: string, taille: number) => texte.length * taille * 0.5

  it('dit « sorti le JJ/MM/AAAA » derrière le nom, gardé de la coupe ; la ligne d’un bien qui ne sort pas est celle d’hier', () => {
    const sorti = ligne({ id: 's', nature: 'Échographe portable de cabinet', sortie: { date: '2026-03-01', nature: 'cession' } })
    const plan = planDeRemplissage2035SD(pages, declaration({}, [ligne({}), sorti]), ENTETE, [])
    const g = geometrieDuTableau(pages[2])!
    const i = plan.inscriptions.find((x) => x.page === 3 && x.y === g.premiereLigne - PAS_DU_TABLEAU && dans(x, 27.8, 103.8))!
    expect(i.texte).toBe('Échographe portable de cabinet, sorti le 01/03/2026')
    expect(i.garde).toBe(', sorti le 01/03/2026')
    // Le bien qui ne sort pas : la même inscription qu'hier, sans clé de plus.
    const hier = planDeRemplissage2035SD(pages, declaration(), ENTETE, [])
    const premiere = (p: typeof plan) => p.inscriptions.find((x) => x.page === 3 && x.y === g.premiereLigne && dans(x, 27.8, 103.8))
    expect(JSON.stringify(premiere(plan))).toBe(JSON.stringify(premiere(hier)))
    // 12/12/2026 : la colonne « Nature » se coupe au milieu (`coupe`), la clé sur toute ligne ; un nom qui tient s'écrit tel quel.
    expect(premiere(hier)).toEqual({ page: 3, texte: 'Ordinateur', x: 29.8, y: g.premiereLigne, alignement: 'gauche', taille: 7, largeurMax: 72, coupe: 'milieu' })
  })

  it('un nom illisible au PDF : la mention seule', () => {
    const plan = planDeRemplissage2035SD(pages, declaration({}, [ligne({ nature: '😀', sortie: { date: '2026-03-01', nature: 'mise_au_rebut' } })]), ENTETE, [])
    const g = geometrieDuTableau(pages[2])!
    expect(plan.inscriptions.find((x) => x.page === 3 && x.y === g.premiereLigne && dans(x, 27.8, 103.8))?.texte).toBe('sorti le 01/03/2026')
  })

  it('le nom se coupe, la mention reste entière ; sans fin gardée, la coupe d’hier', () => {
    const base = { page: 3, x: 0, y: 0, alignement: 'gauche' as const, taille: 7, largeurMax: 70 }
    const r = ajusterALaLargeur({ ...base, texte: 'Échographe portable, sorti le 01/03/2026', garde: ', sorti le 01/03/2026' }, mesure)
    expect(r.taille).toBe(5.5)
    expect(r.texte.endsWith(', sorti le 01/03/2026')).toBe(true)
    expect(r.texte).toMatch(/^Éc.*…, sorti le 01\/03\/2026$/)
    expect(mesure(r.texte, r.taille)).toBeLessThanOrEqual(70)
    // Sans garde : la fin se coupe, comme hier.
    const sans = ajusterALaLargeur({ ...base, texte: 'Échographe portable, sorti le 01/03/2026' }, mesure)
    expect(sans.texte.endsWith('…')).toBe(true)
    // Ce qui tient s'écrit tel quel ; sans largeur, rien ne bouge.
    expect(ajusterALaLargeur({ ...base, texte: 'Table', garde: undefined }, mesure)).toEqual({ texte: 'Table', taille: 7 })
    expect(ajusterALaLargeur({ ...base, largeurMax: undefined, texte: 'x'.repeat(500) }, mesure).texte).toHaveLength(500)
  })

  // 12/12/2026 : vingt biens de même début ne se distinguaient plus. La colonne « Nature » se coupe au milieu ; la mention reste.
  it('coupé au milieu : la tête et la queue du nom autour de « … », la mention entière ; ce qui tient, tel quel', () => {
    const base = { page: 3, x: 0, y: 0, alignement: 'gauche' as const, taille: 7, largeurMax: 72, coupe: 'milieu' as const }
    const noms = Array.from({ length: 20 }, (_, k) => `Fauteuil dentaire ergonomique avec unit et aspiration, cabinet ${k + 1}`)
    const coupes = noms.map((texte) => ajusterALaLargeur({ ...base, texte }, mesure))
    for (const r of coupes) {
      expect(r.taille).toBe(5.5)
      expect(r.texte).toMatch(/^Fauteuil .* … .*cabinet \d+$/)
      expect(mesure(r.texte, r.taille)).toBeLessThanOrEqual(72)
    }
    expect(new Set(coupes.map((r) => r.texte)).size).toBe(20)
    // Derrière la mention d'une sortie, le peu qui reste du nom : « … » collé, la mention entière.
    const sorti = ajusterALaLargeur({ ...base, texte: `${noms[11]}, sorti le 01/03/2026`, garde: ', sorti le 01/03/2026' }, mesure)
    expect(sorti.texte).toMatch(/^Fa[^…]*…[^…]*12, sorti le 01\/03\/2026$/)
    expect(mesure(sorti.texte, sorti.taille)).toBeLessThanOrEqual(72)
    expect(ajusterALaLargeur({ ...base, texte: 'Ordinateur' }, mesure)).toEqual({ texte: 'Ordinateur', taille: 7 })
  })

  it('une mention qui ne tient pas seule se coupe en dernier recours, jamais au-delà de la case', () => {
    const r = ajusterALaLargeur({ page: 3, x: 0, y: 0, alignement: 'gauche', taille: 7, largeurMax: 20, texte: 'Table, sorti le 01/03/2026', garde: ', sorti le 01/03/2026' }, mesure)
    expect(mesure(r.texte, r.taille)).toBeLessThanOrEqual(20)
  })
})

// 12/12/2026 (relecture à l'œil) : le cadre II d'une année à sortie, le nom et le SIRET absents, dits « à saisir ».
describe('les cases dues que l’application ne remplit pas', () => {
  it('le report du cadre II « à saisir » dans sa case de la colonne 5 quand CB ou CK porte, et la mention de la page 4', () => {
    for (const pmv of [{ cb: 2833, ck: 0 }, { cb: 0, ck: 412 }]) {
      const plan = planDeRemplissage2035SD(pages, declaration({ plusEtMoinsValuesACourtTerme: pmv }), ENTETE, [])
      const report = plan.aSaisir.filter((x) => x.page === 4)
      expect(report).toHaveLength(1)
      // La case sous « à court terme 5 », à droite du libellé du report.
      const libelle = pages[3].fragments.find((f) => f.texte.trim().startsWith('Plus ou moins-value à court terme'))!
      expect(report[0].y).toBe(libelle.y)
      expect(report[0].x).toBeGreaterThan(430)
      expect(report[0].x).toBeLessThan(510)
      expect(plan.mentionsDeBasDePage.get(4)![0]).toMatch(pmv.cb ? /en CB une plus-value nette à court terme de 2 833 €/ : /en CK une moins-value nette à court terme de 412 €/)
      expect(plan.libellesSansAncrage).toEqual([])
    }
    const sans = planDeRemplissage2035SD(pages, declaration(), ENTETE, [])
    expect(sans.aSaisir.filter((x) => x.page === 4)).toEqual([])
    expect(sans.mentionsDeBasDePage.has(4)).toBe(false)
  })

  it('sans nom ni SIRET : « à saisir » à la place de chacun, pages 1, 3 et 4 ; un SIRET mal formé comme absent', () => {
    for (const siret of [null, '1234']) {
      const plan = planDeRemplissage2035SD(pages, declaration(), { ...ENTETE, nom: null, siret }, [])
      for (const page of [1, 3, 4]) expect(plan.aSaisir.filter((x) => x.page === page), `page ${page}`).toHaveLength(2)
      expect(plan.inscriptions.some((x) => /^\d$/.test(x.texte) && x.page !== 3)).toBe(false)
      expect(plan.libellesSansAncrage).toEqual([])
      // Pages 3 et 4 : après la grille du SIRET, jamais sur ses filets.
      for (const page of [3, 4]) {
        const grille = grilleDuSiret(pages[page - 1])!
        const i = plan.aSaisir.find((x) => x.page === page && x.y === grille.y)!
        expect(i.x).toBeGreaterThan(grille.centres[13])
        expect(pages[page - 1].filets.some((v) => v.x > i.x && v.x < i.x + 30 && v.y0 < grille.y + 3 && v.y1 > grille.y + 3)).toBe(false)
      }
    }
    // Avec eux, aucun « à saisir » d'identité.
    expect(planDeRemplissage2035SD(pages, declaration(), ENTETE, []).aSaisir).toEqual([])
  })
})

describe('decouperLesLignes', () => {
  it('rend une page vide pour un registre vide, et des morceaux de la capacité sinon', () => {
    expect(decouperLesLignes([], 20)).toEqual([[]])
    expect(decouperLesLignes([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
  })
})

// 2035SD-Q4 (A), réponse du cabinet du 28/11/2026.
describe('nomDuDeclarant2035SD', () => {
  it('la dénomination imprimée quand elle est saisie, sinon le nom du dossier', () => {
    expect(nomDuDeclarant2035SD('Claire Moreau EI', 'Cabinet infirmier Moreau')).toBe('Claire Moreau EI')
    expect(nomDuDeclarant2035SD('  Claire Moreau EI ', 'Cabinet infirmier Moreau')).toBe('Claire Moreau EI')
    expect(nomDuDeclarant2035SD('   ', 'Cabinet infirmier Moreau')).toBe('Cabinet infirmier Moreau')
    expect(nomDuDeclarant2035SD(null, 'Cabinet infirmier Moreau')).toBe('Cabinet infirmier Moreau')
    expect(nomDuDeclarant2035SD(undefined, null)).toBeNull()
  })
})

// Filet du 01/01/2027 (filet-gabarits-2035#1 à #3) : le déficit de la ligne 1, chaque colonne du tableau I par sa position, et
// l'adresse du déclarant sous le premier de ses deux libellés.
describe('Filet du 01/01/2027 — la ligne 1, les colonnes du tableau I, l’adresse du déclarant', () => {
  it('un déficit de 3 200 € s’écrit dans la case « Déficit » (463,3 à 580,5), aligné à droite à 576,5, et rien dans « Bénéfice »', () => {
    const plan = planDeRemplissage2035SD(pages, declaration({ benefice: 0, deficit: 3200 }), ENTETE, [])
    expect(plan.libellesSansAncrage).toEqual([])
    const y = celluleADroite(pages[0], (t) => t === 'Déficit')!.y
    const enLigne1 = plan.inscriptions.filter((i) => i.page === 1 && i.y === y)
    const deficit = enLigne1.filter((i) => dans(i, 463.3, 580.5))
    expect(deficit).toHaveLength(1)
    expect(deficit[0]).toMatchObject({ texte: '3 200', alignement: 'droite' })
    // RETRAIT de 4 points sous le bord droit de la case : 580,5 − 4.
    expect(deficit[0].x).toBeCloseTo(576.5, 5)
    expect(enLigne1.some((i) => dans(i, 337, 399.1))).toBe(false)
  })

  it('tableau I : chaque montant dans sa colonne, sur la ligne du bien et sur le total (25 000, 24 000, 10 000, 5 000)', () => {
    const l = ligne({ prixTtc: 25000, tvaDeduite: 1000, base: 24000, anterieurs: 10000, annee: 5000 })
    const plan = planDeRemplissage2035SD(pages, declaration({}, [l]), ENTETE, [])
    expect(plan.libellesSansAncrage).toEqual([])
    const g = geometrieDuTableau(pages[2])!
    const page3 = (texte: string) => plan.inscriptions.filter((i) => i.page === 3 && i.texte === texte && (i.y === g.premiereLigne || i.y === g.total))
    const enColonne = (texte: string, gauche: number, droite: number, x: number) => {
      const is = page3(texte)
      expect(is.map((i) => i.y).sort((a, b) => b - a)).toEqual([g.premiereLigne, g.total])
      for (const i of is) {
        expect(dans(i, gauche, droite)).toBe(true)
        // Trois points sous le bord droit de la colonne.
        expect(i.x).toBeCloseTo(x, 5)
      }
    }
    enColonne('25 000', 160.8, 217.7, 214.7)
    enColonne('1 000', 217.7, 274.7, 271.7)
    enColonne('24 000', 274.7, 331.7, 328.7)
    enColonne('10 000', 388.7, 468.5, 465.5)
    // La colonne 7 ne porte que la dotation de l'année, jamais les antérieurs par-dessus.
    const colonne7 = plan.inscriptions.filter((i) => i.page === 3 && (i.y === g.premiereLigne || i.y === g.total) && dans(i, 468.5, 546.2))
    expect(colonne7.map((i) => i.texte)).toEqual(['5 000', '5 000'])
    const colonne3 = plan.inscriptions.filter((i) => i.page === 3 && (i.y === g.premiereLigne || i.y === g.total) && dans(i, 160.8, 217.7))
    expect(colonne3.map((i) => i.texte)).toEqual(['25 000', '25 000'])
  })

  it('l’adresse du déclarant s’écrit sous le PREMIER des deux libellés « Adresse du déclarant » de la page 1, l’autre reste vide', () => {
    const libelles = pages[0].fragments.filter((f) => f.texte.trim() === 'Adresse du déclarant')
    expect(libelles).toHaveLength(2)
    const [haut, bas] = [...libelles].sort((u, v) => v.y - u.y)
    expect(haut.y).toBeGreaterThan(bas.y)
    const plan = planDeRemplissage2035SD(pages, declaration(), ENTETE, [])
    const i = plan.inscriptions.find((x) => x.page === 1 && x.texte === '3 rue des Lilas, 75011 Paris')!
    expect(i.y).toBe(haut.y)
    expect(i.x).toBeGreaterThanOrEqual(haut.x + haut.largeur)
    expect(plan.inscriptions.some((x) => x.page === 1 && x.y === bas.y)).toBe(false)
  })
})
