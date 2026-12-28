import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { espaces, sansCommentaires } from '../test/blocsSql'
import { argumentsSql, messagesSql, nombreDeValeurs } from '../test/raiseSql'
import { derniereDefinitionSql, finDuCorps, motifDeDefinition } from '../test/schema'
import { AUCUNE_CITATION } from './relevesRetenusParLeRemede'
import type { CitationsDesMouvements } from './remedeDuReleve'
import {
  argumentsDuRetrait, confirmationDuRetraitDeLImport, importDuControle, importsDuReleve, jugerLeRetrait, montantDuRefus, mouvementsDUnAutreImport,
  phraseDUnImport, RAISONS_D_UN_MOUVEMENT_LIE, raisonDuLien, REFUS_DU_RETRAIT, relevesQuiNeTiendraientPlus, remplir, RETRAIT_D_UN_IMPORT_PREVU,
  type ControleDuRetrait, type ImportDuReleve, type MouvementDuRetrait,
} from './retraitDUnImport'

// LE RETRAIT D'UN IMPORT DE RELEVÉ (IMPORT-COMPTE-Q1 et Q2 (A), la préparée n° 128, pas appliquée) : ce que l'écran dit avant le clic est
// ce que `retirer_import_de_releve` jugera, dans son ordre et à ses mots. Le texte : chaque refus de l'écran confronté à ceux de la
// préparée, les raisons d'un mouvement lié à celles de la préparée 62 (dans l'export), la règle du relevé qui tient recopiée dans la
// préparée confrontée à celle de `couverture_du_releve` (l'export) sous les seules substitutions déclarées. Puis le jugement, sur
// le jeu de l'essai (supabase/essais/retraitDUnImportDeReleve.sql) : les mêmes phrases que la base y rend. Données FICTIVES.
const RACINE = new URL('../../', import.meta.url).pathname
const PREPAREE = readFileSync(resolve(RACINE, 'supabase/preparees/20261226120000_retrait_d_un_import_de_releve.sql'), 'utf8')
const ESSAI = readFileSync(resolve(RACINE, 'supabase/essais/retraitDUnImportDeReleve.sql'), 'utf8')
const corps = (texte: string, nom: string) => {
  const m = motifDeDefinition(nom).exec(texte)
  if (m === null) throw new Error(`${nom} introuvable`)
  return texte.slice(m.index, finDuCorps(texte, m.index, nom))
}
const FONCTION = corps(PREPAREE, 'retirer_import_de_releve')
const droite = (s: string) => s.replace(/’/g, "'")

describe('le drapeau', () => {
  it('reste baissé tant que la préparée n’est pas en base', () => {
    expect(RETRAIT_D_UN_IMPORT_PREVU).toBe(false)
  })
})

describe('les mots de la base, redits par l’écran', () => {
  it('chaque refus de l’écran est un refus de la fonction, et réciproquement (l’accès refusé à part : l’onglet est au cabinet)', () => {
    const base = messagesSql(FONCTION)
    expect(base[0]).toBe('Accès refusé à ce dossier.')
    expect(new Set(base.slice(1))).toEqual(new Set(Object.values(REFUS_DU_RETRAIT).map(droite)))
  })
  it('chaque « % » de l’écran a sa valeur dans la base, au même nombre', () => {
    const base = messagesSql(FONCTION)
    const valeurs = argumentsSql(FONCTION)
    for (const gabarit of Object.values(REFUS_DU_RETRAIT)) {
      const rang = base.indexOf(droite(gabarit))
      expect(nombreDeValeurs(gabarit)).toBe(valeurs[rang].length)
    }
  })
  it('les raisons d’un mouvement lié sont celles de la préparée 62, dans son ordre, et la préparée les recopie à la lettre', () => {
    const raisons = (texte: string) => [...sansCommentaires(texte).matchAll(/then\s+'((?:[^']|'')*)'/g)].map((m) => m[1].replace(/''/g, "'"))
    const la62 = derniereDefinitionSql('garder_suppression_d_un_mouvement_lie')
    expect(raisons(la62)).toEqual(RAISONS_D_UN_MOUVEMENT_LIE.map(droite))
    const cas = /case\s+when m\.statut[\s\S]*?\send as raison/.exec(sansCommentaires(FONCTION))
    expect(cas).not.toBeNull()
    expect(raisons(cas![0])).toEqual(RAISONS_D_UN_MOUVEMENT_LIE.map(droite))
  })
  it('la règle du relevé qui tient est celle de `couverture_du_releve`, sous les seules substitutions déclarées', () => {
    const extrait = (texte: string) => {
      const t = sansCommentaires(texte)
      const debut = t.indexOf('with datees as (')
      const fin = t.indexOf('where r.du is not null', debut)
      expect(debut).toBeGreaterThan(0)
      expect(fin).toBeGreaterThan(debut)
      return espaces(t.slice(debut, fin + 'where r.du is not null'.length))
    }
    // Les substitutions de la préparée : le compte de l'import et la seconde passe (sans son contrôle, nul sans contrôle : « is
    // distinct from », jamais « <> », qui écarterait tous les relevés) dans `datees`, l'identifiant porté jusqu'à `relus`, et la
    // seconde passe sans les mouvements de son fichier dans la somme. Rien d'autre.
    const substitutions: [string, string][] = [
      ['and k.periode_fin is not null ), jonctions', 'and k.periode_fin is not null and k.compte_bancaire_id = v_compte and (v_passe = 1 or k.id is distinct from v_controle.id) ), jonctions'],
      ['), lus as ( select j.compte,', '), lus as ( select j.id, j.compte,'],
      ['), relus as ( select r.compte,', '), relus as ( select r.id, r.compte,'],
      ['and m.date <= r.fin) = r.somme_mouvements', 'and m.date <= r.fin and (v_passe = 1 or m.source_fichier is distinct from v_nom)) = r.somme_mouvements'],
      ['from (select l.compte,', 'from (select l.id, l.compte,'],
    ]
    let attendu = extrait(derniereDefinitionSql('couverture_du_releve'))
    for (const [avant, apres] of substitutions) {
      expect(attendu.split(avant)).toHaveLength(2)
      attendu = attendu.replace(avant, apres)
    }
    expect(extrait(FONCTION)).toBe(attendu)
  })
})

// ── Le jeu de l'essai : sous « Compte épargne » (c2), le relevé « x.csv » du compte courant, ses deux mouvements libres ──
const C1 = 'c1'
const C2 = 'c2'
const controle = (id: string, v: Partial<ControleDuRetrait> = {}): ControleDuRetrait => ({
  id, compte_bancaire_id: C2, source_fichier: 'x.csv', periode_debut: '2025-03-01', periode_fin: '2025-03-31', solde_initial: 1000,
  solde_final: 860, somme_mouvements: -140, coherent: true, convention_du_solde: 'matin', created_at: '2026-04-01T10:00:00Z', ...v,
})
const mouvement = (id: string, date: string, montant: number, v: Partial<MouvementDuRetrait> = {}): MouvementDuRetrait => ({
  id, compte_bancaire_id: C2, date, montant, statut: 'non_rapprochee', source_fichier: 'x.csv', created_at: '2026-04-01T10:00:00Z',
  id_externe: null, prelevement_personnel: false, ...v,
})
const X = controle('kx')
const A1 = mouvement('a1', '2025-03-05', -100)
const A2 = mouvement('a2', '2025-03-10', -40)
const Y = controle('ky', { source_fichier: 'y.csv', periode_debut: '2025-03-05', solde_final: 835, somme_mouvements: -165 })
const B1 = mouvement('b1', '2025-03-25', -25, { source_fichier: 'y.csv' })
const Z = controle('kz', { source_fichier: 'z.csv', periode_debut: '2025-04-01', periode_fin: '2025-04-30', solde_initial: 860, solde_final: 800, somme_mouvements: -60, convention_du_solde: null })
const Z1 = mouvement('z1', '2025-04-15', -60, { source_fichier: 'z.csv' })
const citations = (v: Partial<Record<keyof CitationsDesMouvements, string[]>>): CitationsDesMouvements => ({
  ...AUCUNE_CITATION, ...Object.fromEntries(Object.entries(v).map(([k, ids]) => [k, new Set(ids)])),
})
const juge = (o: { controles?: ControleDuRetrait[]; lignes?: MouvementDuRetrait[]; frontiere?: string | null; cites?: CitationsDesMouvements | null } = {}) =>
  jugerLeRetrait(importDuControle(X), { controles: o.controles ?? [X], lignes: o.lignes ?? [A1, A2], frontiere: o.frontiere ?? null }, o.cites === undefined ? AUCUNE_CITATION : o.cites)
// Le jeu sans contrôle de l'essai (RI-E) : les mêmes mouvements, « x.csv » importé sous « Je n'ai pas ce solde ».
const SANS: ImportDuReleve = { compte_bancaire_id: C2, source_fichier: 'x.csv', controle: null }
const jugeSans = (o: { controles?: ControleDuRetrait[]; lignes?: MouvementDuRetrait[]; frontiere?: string | null; cites?: CitationsDesMouvements | null } = {}) =>
  jugerLeRetrait(SANS, { controles: o.controles ?? [], lignes: o.lignes ?? [A1, A2], frontiere: o.frontiere ?? null }, o.cites === undefined ? AUCUNE_CITATION : o.cites)

/** Ce que l'essai attend de la base, pour un contrôle : la phrase de son refus, sans « l'appel : 23514 » — écrite en entier, ou
 *  tirée de sa constante `lie` (« {RAISON} » remplacé). */
const sql = (t: string) => t.replace(/''/g, "'")
const LIE = /lie constant text := 'l''appel : 23514 ((?:[^']|'')*)';/.exec(ESSAI)
const attenduParLEssai = (controleDeLEssai: string): string => {
  const lignes = ESSAI.split('\n')
  const rang = lignes.findIndex((l) => l.includes(`'${controleDeLEssai}.`))
  expect(rang).toBeGreaterThan(0)
  const suite = lignes.slice(rang, rang + 3).join('\n')
  const ecrite = /issue = 'l''appel : 23514 ((?:[^']|'')*)'/.exec(suite)
  if (ecrite !== null) return sql(ecrite[1])
  const tiree = /issue = replace\(lie, '\{RAISON\}', '((?:[^']|'')*)'\)/.exec(suite)
  if (tiree === null || LIE === null) throw new Error(`L’essai n’attend aucun refus de la base pour ${controleDeLEssai}.`)
  return sql(LIE[1]).replace('{RAISON}', sql(tiree[1]))
}

describe('le jugement d’avant le clic, sur le jeu de l’essai : les phrases que la base y rend', () => {
  it('le relevé libre se retire ; ses mouvements, leur somme, leurs imports', () => {
    const r = juge()
    expect(r.refus).toBeNull()
    expect(r.mouvements.map((m) => m.id)).toEqual(['a1', 'a2'])
    expect([r.sommeCentimes, r.imports, r.ignores, r.citationsLues]).toEqual([-14000, 1, 0, true])
  })
  it('la connexion bancaire (RI-B5), l’exercice validé (RI-B6)', () => {
    expect(droite(juge({ lignes: [A1, { ...A2, id_externe: 'ESSAI' }] }).refus!)).toBe(attenduParLEssai('RI-B5'))
    expect(droite(juge({ frontiere: '2025-12-31' }).refus!)).toBe(attenduParLEssai('RI-B6'))
    // Le premier mouvement plus ancien que le contrôle compte aussi (`least`) ; la frontière avant tout jour du relevé, rien.
    expect(juge({ frontiere: '2025-02-28', lignes: [{ ...A1, date: '2025-02-27' }, A2] }).refus).toMatch(/exercice 2025, validé/)
    expect(juge({ frontiere: '2025-02-28' }).refus).toBeNull()
  })
  it('un mouvement de son nom entré par un autre import, hors de sa période (RI-B6b) ; redéposé ou du même import, il part (RI-C7, RI-C8)', () => {
    const fevrier = mouvement('b6', '2025-02-10', -30, { created_at: '2026-03-31T10:00:00Z' })
    expect(droite(juge({ lignes: [A1, A2, fevrier] }).refus!)).toBe(attenduParLEssai('RI-B6b'))
    // Deux mouvements d'un autre import : leur nombre, et le premier par date.
    expect(juge({ lignes: [A1, A2, fevrier, { ...fevrier, id: 'b8', date: '2025-02-20' }] }).refus)
      .toMatch(/: 2 mouvements qui portent son nom, dont celui du 10\/02\/2025 \(-30,00 €\), sont entrés par un autre import/)
    // Le même import a un jour dans la période : il est de ce relevé, ses jours d'après compris (RI-C8) ; redéposé (RI-C7), aussi.
    const redepose = juge({ lignes: [A1, A2, { ...fevrier, date: '2025-03-20' }] })
    expect([redepose.refus, redepose.imports]).toEqual([null, 2])
    expect(juge({ lignes: [A1, A2, mouvement('b7', '2025-04-02', -5)] }).refus).toBeNull()
    // Le gel parle d'abord ; un contrôle sans période ne prouve aucun import.
    expect(juge({ lignes: [A1, A2, fevrier], frontiere: '2025-02-28' }).refus).toMatch(/exercice 2025, validé/)
    expect(mouvementsDUnAutreImport({ ...X, periode_debut: null }, [A1, A2]).map((m) => m.id)).toEqual(['a1', 'a2'])
  })
  it('un mouvement lié (RI-B7 à RI-B11), au jugement de la 62 : la ligne, puis ce qui le cite', () => {
    expect(droite(juge({ lignes: [{ ...A1, statut: 'rapprochee' }, A2] }).refus!)).toBe(attenduParLEssai('RI-B7'))
    expect(droite(juge({ lignes: [{ ...A1, statut: 'rapprochee' }, { ...A2, statut: 'ignoree', prelevement_personnel: true }] }).refus!))
      .toBe(attenduParLEssai('RI-B8'))
    expect(droite(juge({ cites: citations({ ecritures: ['a1'] }) }).refus!)).toBe(attenduParLEssai('RI-B9'))
    expect(droite(juge({ cites: citations({ ventilations: ['a1'] }) }).refus!)).toBe(attenduParLEssai('RI-B10'))
    expect(droite(juge({ cites: citations({ assuranceMaladie: ['a1'] }) }).refus!)).toBe(attenduParLEssai('RI-B11'))
    // Sans les citations, la ligne seule : le mouvement écrit au brouillon ne se voit qu'au clic.
    expect(juge({ cites: null }).refus).toBeNull()
    expect(juge({ cites: null }).citationsLues).toBe(false)
    expect(juge({ cites: null, lignes: [{ ...A1, statut: 'rapprochee' }, A2] }).refus).toMatch(/rapproché ou classé/)
  })
  it('une précision ou une pièce proposée (RI-B12), après les liens', () => {
    expect(droite(juge({ cites: citations({ precisions: ['a2'] }) }).refus!)).toBe(attenduParLEssai('RI-B12'))
    expect(droite(juge({ cites: citations({ justificatifs: ['a1'] }) }).refus!)).toBe(attenduParLEssai('RI-B12b'))
    expect(juge({ cites: citations({ precisions: ['a2'], justificatifs: ['a1'] }) }).refus).toMatch(/: 2 de ses mouvements portent/)
    expect(juge({ cites: citations({ precisions: ['a2'], ecritures: ['a1'] }) }).refus).toMatch(/est déjà écrit au brouillon/)
  })
  it('un autre relevé du compte qui ne tiendrait plus : par ses mouvements (RI-B13), par son enchaînement (RI-B14), les deux (RI-B15)', () => {
    expect(droite(juge({ controles: [X, Y], lignes: [A1, A2, B1] }).refus!)).toBe(attenduParLEssai('RI-B13'))
    expect(droite(juge({ controles: [X, Z], lignes: [A1, A2, Z1] }).refus!)).toBe(attenduParLEssai('RI-B14'))
    expect(droite(juge({ controles: [X, Y, Z], lignes: [A1, A2, B1, Z1] }).refus!)).toBe(attenduParLEssai('RI-B15'))
    // Le même relevé sous l'AUTRE compte ne compte pas ; un relevé qui ne tenait pas (RI-C5), que le retrait répare, ne retient rien.
    expect(juge({ controles: [X, { ...Y, compte_bancaire_id: C1 }], lignes: [A1, A2, { ...B1, compte_bancaire_id: C1 }] }).refus).toBeNull()
    const T = controle('kt', { source_fichier: 't.csv', periode_debut: '2025-03-05', periode_fin: '2025-03-05', solde_final: 900, somme_mouvements: -100 })
    expect(juge({ controles: [X, T], lignes: [A1, A2, mouvement('b5', '2025-03-05', -100, { source_fichier: 't.csv' })] }).refus).toBeNull()
    expect(relevesQuiNeTiendraientPlus(importDuControle(X), [X, Y, Z], [A1, A2, B1, Z1]).map((k) => k.id)).toEqual(['ky', 'kz'])
  })
  it('ni nom ni mouvement d’un autre fichier : le sans-nom se refuse, l’autre fichier daté dans sa période reste hors de l’import (RI-C4)', () => {
    expect(jugerLeRetrait(importDuControle(controle('kn', { source_fichier: null })), { controles: [X], lignes: [A1, A2], frontiere: null }, null).refus)
      .toBe(REFUS_DU_RETRAIT.sansNom)
    const autre = mouvement('b4', '2025-03-15', -7, { source_fichier: 'autre.csv' })
    expect(juge({ lignes: [A1, A2, autre] }).mouvements.map((m) => m.id)).toEqual(['a1', 'a2'])
  })
  it('le refus nomme le premier mouvement par date, puis par identifiant, et un montant à la façon de la base', () => {
    expect(montantDuRefus(-100)).toBe('-100,00')
    expect(montantDuRefus(1234.5)).toBe('1234,50')
    expect(remplir('« % » et %', 'a', 2)).toBe('« a » et 2')
    expect(raisonDuLien(A1, null)).toBeNull()
    expect(raisonDuLien({ ...A1, prelevement_personnel: true }, null)).toBe('classé en mouvement personnel')
  })
})

// La période lue et le reste d'un appel de l'essai : « 'x.csv', %L, '2025-03-01', '2025-03-31', 2 » après le dossier et le compte.
const appelDeLEssai = (nom: string): string => {
  const m = new RegExp(String.raw`\n  ${nom} := format\(\$q\$select retirer_import_de_releve\(%L, %L, ([^)]*)\)\$q\$`).exec(ESSAI)
  if (m === null) throw new Error(`L’essai n’appelle pas la fonction sous « ${nom} ».`)
  return m[1]
}
const commeLEssai = (a: ReturnType<typeof argumentsDuRetrait>) => [
  `'${a.p_source_fichier}'`, a.p_controle_id === null ? 'null' : '%L',
  a.p_periode_debut_lue === null ? 'null' : `'${a.p_periode_debut_lue}'`, a.p_periode_fin_lue === null ? 'null' : `'${a.p_periode_fin_lue}'`,
  String(a.p_mouvements_lus),
].join(', ')

describe('l’import sans contrôle (IMPORT-COMPTE-Q2 (A)), sur le jeu sans contrôle de l’essai : les phrases que la base y rend', () => {
  it('il se retire (RI-E1) ; ses mouvements, leur somme, leurs imports', () => {
    const r = jugeSans()
    expect([r.refus, r.controle, r.compte_bancaire_id, r.source_fichier]).toEqual([null, null, C2, 'x.csv'])
    expect(r.mouvements.map((m) => m.id)).toEqual(['a1', 'a2'])
    expect([r.sommeCentimes, r.imports, r.ignores, r.citationsLues]).toEqual([-14000, 1, 0, true])
  })
  it('les mêmes refus, aux mêmes mots : la connexion (RI-E8), le gel (RI-E9), le lien (RI-E10), la précision et la proposition (RI-E11), le relevé qui ne tiendrait plus (RI-E13)', () => {
    expect(droite(jugeSans({ lignes: [A1, { ...A2, id_externe: 'ESSAI' }] }).refus!)).toBe(attenduParLEssai('RI-E8'))
    expect(droite(jugeSans({ frontiere: '2025-12-31' }).refus!)).toBe(attenduParLEssai('RI-E9'))
    expect(droite(jugeSans({ lignes: [{ ...A1, statut: 'rapprochee' }, A2] }).refus!)).toBe(attenduParLEssai('RI-E10'))
    expect(droite(jugeSans({ cites: citations({ precisions: ['a2'] }) }).refus!)).toBe(attenduParLEssai('RI-E11'))
    expect(droite(jugeSans({ cites: citations({ justificatifs: ['a1'] }) }).refus!)).toBe(attenduParLEssai('RI-E11b'))
    expect(droite(jugeSans({ controles: [Y], lignes: [A1, A2, B1] }).refus!)).toBe(attenduParLEssai('RI-E13'))
    // Le gel au premier mouvement, sans contrôle : la frontière avant lui, rien.
    expect(jugeSans({ frontiere: '2025-03-04' }).refus).toBeNull()
    expect(jugeSans({ frontiere: '2025-03-05' }).refus).toMatch(/exercice 2025, validé/)
  })
  it('deux lots du même nom partent ensemble (RI-E14) ; le même nom sous l’autre compte reste (RI-E15) ; un relevé qui tient sans lui ne retient rien (RI-E16)', () => {
    const fevrier = mouvement('b6', '2025-02-10', -30, { created_at: '2026-03-31T10:00:00Z' })
    const deuxLots = jugeSans({ lignes: [A1, A2, fevrier] })
    expect([deuxLots.refus, deuxLots.imports, deuxLots.mouvements.map((m) => m.id)]).toEqual([null, 2, ['b6', 'a1', 'a2']])
    const ailleurs = mouvement('b8', '2025-03-07', -12, { compte_bancaire_id: C1 })
    expect(jugeSans({ lignes: [A1, A2, ailleurs] }).mouvements.map((m) => m.id)).toEqual(['a1', 'a2'])
    const W = controle('kw', { source_fichier: 'w.csv', periode_debut: '2025-04-01', periode_fin: '2025-04-30', solde_initial: 860, solde_final: 800, somme_mouvements: -60 })
    expect(jugeSans({ controles: [W], lignes: [A1, A2, mouvement('b9', '2025-04-15', -60, { source_fichier: 'w.csv' })] }).refus).toBeNull()
    expect(relevesQuiNeTiendraientPlus(SANS, [W, Y], [A1, A2, B1, mouvement('b9', '2025-04-15', -60, { source_fichier: 'w.csv' })]).map((k) => k.id)).toEqual(['ky'])
  })
  it('sans aucun mouvement, il n’est plus celui qu’on a lu (RI-E6) ; sans nom, il ne se reconnaît pas', () => {
    expect(jugeSans({ lignes: [] }).refus).toBe(REFUS_DU_RETRAIT.plusCeluiLu)
    expect(jugerLeRetrait({ ...SANS, source_fichier: null }, { controles: [], lignes: [A1], frontiere: null }, null).refus).toBe(REFUS_DU_RETRAIT.sansNom)
  })
})

describe('les imports que la carte liste, et ce que l’écran donne à la fonction', () => {
  it('chaque contrôle, puis chaque nom d’un compte sans contrôle de ce nom sous ce compte ; un mouvement sans nom ne fait aucun import', () => {
    expect(importsDuReleve([X], [A1, A2])).toEqual([importDuControle(X)])
    expect(importsDuReleve([], [A1, A2, { ...A1, id: 'n1', source_fichier: null }])).toEqual([SANS])
    // Le même nom sous l'autre compte : un autre import ; par compte, puis premier jour, dernier jour.
    const ailleurs = mouvement('b8', '2025-03-07', -12, { compte_bancaire_id: C1 })
    expect(importsDuReleve([], [A1, ailleurs, A2])).toEqual([{ compte_bancaire_id: C1, source_fichier: 'x.csv', controle: null }, SANS])
    expect(importsDuReleve([Y], [A1, A2, B1]).map((i) => i.controle?.id ?? i.source_fichier)).toEqual(['x.csv', 'ky'])
    // Un contrôle sans nom reste un import (son refus le dit) ; un nom sous un contrôle de l'AUTRE compte fait son import.
    const KN = controle('kn', { source_fichier: null })
    expect(importsDuReleve([KN], []).map((i) => i.controle?.id)).toEqual(['kn'])
    expect(importsDuReleve([{ ...X, compte_bancaire_id: C1 }], [A1, A2]).map((i) => [i.compte_bancaire_id, i.controle?.id ?? null]))
      .toEqual([[C1, 'kx'], [C2, null]])
  })
  it('les arguments portent les noms et l’ordre des paramètres de la fonction', () => {
    const signature = /create function public\.retirer_import_de_releve\(([^)]*)\)/i.exec(PREPAREE)
    expect(signature).not.toBeNull()
    const parametres = signature![1].split(',').map((p) => p.trim().split(/\s+/)[0])
    expect(Object.keys(argumentsDuRetrait('d', juge()))).toEqual(parametres)
    expect(Object.keys(argumentsDuRetrait('d', jugeSans()))).toEqual(parametres)
  })
  it('avec un contrôle, sa période ; sans, le premier et le dernier jour de ses mouvements : ce que l’essai donne à la base', () => {
    expect(argumentsDuRetrait('d', juge())).toMatchObject({ p_dossier_id: 'd', p_compte_bancaire_id: C2, p_controle_id: 'kx' })
    expect(commeLEssai(argumentsDuRetrait('d', juge()))).toBe(appelDeLEssai('retire'))
    expect(argumentsDuRetrait('d', jugeSans())).toMatchObject({ p_compte_bancaire_id: C2, p_controle_id: null })
    expect(commeLEssai(argumentsDuRetrait('d', jugeSans()))).toBe(appelDeLEssai('retire_sans'))
    // Deux lots : le premier jour est celui du plus ancien (l'essai, RI-E14).
    const fevrier = mouvement('b6', '2025-02-10', -30, { created_at: '2026-03-31T10:00:00Z' })
    expect(argumentsDuRetrait('d', jugeSans({ lignes: [A2, fevrier, A1] }))).toMatchObject({ p_periode_debut_lue: '2025-02-10', p_periode_fin_lue: '2025-03-10', p_mouvements_lus: 3 })
  })
})

describe('ce que la carte et la confirmation disent', () => {
  it('la ligne d’un relevé importé, son compte quand le dossier en tient plusieurs', () => {
    const texte = phraseDUnImport(juge(), 'Compte épargne').replace(/[\u00a0\u202f]/g, ' ')
    expect(texte).toBe('« x.csv », compte « Compte épargne », du 01/03/2025 au 31/03/2025 — 2 mouvements, -140,00 € en tout')
    expect(phraseDUnImport(juge(), null)).toMatch(/^« x\.csv », du 01\/03\/2025/)
  })
  it('la confirmation nomme le fichier, le compte, la période, les soldes, les mouvements, les imports et ceux hors de la comptabilité', () => {
    const r = juge({ lignes: [A1, { ...A2, statut: 'ignoree', created_at: '2026-04-02T08:00:00Z' }] })
    const texte = confirmationDuRetraitDeLImport(r, 'Compte épargne').replace(/[\u00a0\u202f]/g, ' ')
    expect(texte).toContain('Retirer l’import « x.csv » du compte « Compte épargne » ?')
    expect(texte).toContain('Son contrôle de solde (du 01/03/2025 au 31/03/2025, solde d’ouverture 1 000,00 €, de clôture 860,00 €) '
      + 'et ses 2 mouvements, datés du 05/03/2025 au 10/03/2025, -140,00 € en tout seront retirés du dossier.')
    expect(texte).toContain('Ils sont entrés en 2 imports de ce même fichier : tous partent.')
    expect(texte).toContain('L’un d’eux était hors de la comptabilité (« Ne pas comptabiliser ») : la règle qui l’écarte, s’il en a une, reste.')
    expect(texte).toContain('Le retrait ne se défait pas')
  })
  it('sans contrôle : la ligne dit les jours de ses mouvements, la confirmation qu’il n’a pas de contrôle et sous ce nom combien d’imports', () => {
    const espace = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ')
    expect(espace(phraseDUnImport(jugeSans(), 'Compte épargne')))
      .toBe('« x.csv », compte « Compte épargne », importé sans contrôle de solde, du 05/03/2025 au 10/03/2025 — 2 mouvements, -140,00 € en tout')
    expect(espace(phraseDUnImport(jugeSans({ lignes: [A1] }), null))).toBe('« x.csv », importé sans contrôle de solde, le 05/03/2025 — 1 mouvement, -100,00 € en tout')
    const deuxLots = jugeSans({ lignes: [A1, A2, mouvement('b6', '2025-02-10', -30, { created_at: '2026-03-31T10:00:00Z' })] })
    const texte = espace(confirmationDuRetraitDeLImport(deuxLots, 'Compte épargne'))
    expect(texte).toContain('Retirer l’import « x.csv » du compte « Compte épargne » ?')
    expect(texte).toContain('Cet import a été fait sans contrôle de solde : ses 3 mouvements, datés du 10/02/2025 au 10/03/2025, -170,00 € en tout seront retirés du dossier.')
    expect(texte).toContain('Ils sont entrés en 2 imports sous ce nom de fichier : tous partent.')
    expect(texte).not.toContain('Son contrôle de solde')
    expect(espace(confirmationDuRetraitDeLImport(jugeSans({ lignes: [A1] }), 'Compte épargne')))
      .toContain('Cet import a été fait sans contrôle de solde : son mouvement, du 05/03/2025, -100,00 € en tout sera retiré du dossier.')
  })
})
