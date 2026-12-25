import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { CATEGORIES } from '../test/repetitionTiree'
import { COMMUNES_AJOUTEES } from '../../outils/demonstration/annees.mts'

// LE SCRIPT DU DOSSIER DE DÉMONSTRATION (outils/demonstration/, 02/12/2026) : un texte que le cabinet colle dans l'éditeur SQL de
// la production. Il est GÉNÉRÉ par outils/demonstration/script.mts (sur une réplique : la CI n'a pas de base) ; ce test garde que
// le fichier commité est celui que l'outil a écrit (l'empreinte de son manifeste), qu'il ne porte aucune suppression, aucun
// identifiant qui ne soit ni fixe, ni un jeton, ni une catégorie commune de la production, aucune adresse électronique, et que
// les fichiers d'une démonstration en direct sont ceux du manifeste.

const ICI = new URL('../../outils/demonstration/', import.meta.url)
const texte = readFileSync(new URL('demonstration.sql', ICI), 'utf8')
const manifeste = JSON.parse(readFileSync(new URL('manifeste.json', ICI), 'utf8')) as {
  sha256: string; octets: number; dossier: string; fichiers: Record<string, string>
}
const sha = (b: Buffer | string) => createHash('sha256').update(b).digest('hex')

describe('le script du dossier de démonstration', () => {
  it('est celui que l’outil a écrit : l’empreinte et la taille de son manifeste', () => {
    expect(sha(texte)).toBe(manifeste.sha256)
    expect(Buffer.byteLength(texte)).toBe(manifeste.octets)
  })

  it('tient sous 1,5 Mo, en une transaction, et se refuse tant que son paramètre n’est pas écrit', () => {
    expect(manifeste.octets).toBeLessThan(1.5 * 1024 * 1024)
    expect(texte.match(/^begin;$/gm)).toHaveLength(1)
    expect(texte.trimEnd().endsWith('commit;')).toBe(true)
    expect(texte.split("select set_config('demo.adresse_du_chef', 'ADRESSE DU CHEF DU CABINET', true);")).toHaveLength(2)
    expect(texte).toContain("if current_setting('demo.adresse_du_chef') = 'ADRESSE DU CHEF DU CABINET' then")
    expect(texte).toContain('existe déjà')
  })

  it('ne porte aucune suppression', () => {
    expect(texte.match(/\b(delete|truncate|drop)\b/gi) ?? []).toEqual([])
  })

  it('ne cite que des identifiants fixes, des jetons ou les catégories communes de la production', () => {
    // Les catégories communes du tirage, et les deux que les données ajoutées citent (DEMO3 : « Honoraires », « Assurance ») —
    // chacune une catégorie commune de la production, sous son identifiant et son compte.
    const permis = new Set([...CATEGORIES, ...COMMUNES_AJOUTEES].map((k) => k.id))
    const communes = readFileSync(new URL('../../supabase/schema/reprise/categories_communes.sql', import.meta.url), 'utf8')
    for (const k of COMMUNES_AJOUTEES) expect(communes).toContain(`('${k.id}'::uuid, '${k.code}', '${k.libelle}', ${k.ordre}, '${k.compte_comptable}'`)
    const cites = new Set(texte.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi) ?? [])
    const autres = [...cites].filter((u) => !u.startsWith('de300000-0000-4000-8') && !u.startsWith('dddddddd-dddd-4ddd-addd-') && !permis.has(u))
    expect(autres).toEqual([])
    expect(cites.size).toBeGreaterThan(500)
    expect(manifeste.dossier.startsWith('de300000-')).toBe(true)
  })

  it('reconnaît une table prise entière par ses colonnes NOMMÉES : une colonne neuve laissée vide ne le casse plus', () => {
    // 25/12/2026 : collé après la 13, la 14, la 15 ou la 69 (une colonne neuve du brouillon), il se refusait (« 0 ligne(s) de
    // ecritures_brouillon reconnue(s) sur 480 »). Chaque appel nomme désormais ses colonnes connues (cinquième argument), et
    // `demo_cles` n'écarte de la clé une colonne inconnue que nulle ou à son défaut ; une colonne connue absente arrête tout.
    const appels = texte.match(/^select pg_temp\.demo_retrouver\(.*$/gm) ?? []
    expect(appels.length).toBeGreaterThan(5)
    for (const a of appels) expect(a, a.slice(0, 80)).toMatch(/\$J\$::jsonb, (null|array\['[a-z_]+'(,'[a-z_]+')*\])\);$/)
    const entieres = appels.filter((a) => /^select pg_temp\.demo_retrouver\('[a-z_]+', '[0-9a-f-]+', null,/.test(a))
    expect(entieres.map((a) => a.split("'")[1])).toEqual(['ecritures_brouillon'])
    const connues = /, array\[([^\]]+)\]\);$/.exec(entieres[0])![1].split(',').map((c) => c.replaceAll("'", ''))
    for (const c of ['dossier_id', 'compte', 'montant', 'sens', 'libelle', 'piece_id', 'ligne_bancaire_id', 'sortie_id']) expect(connues).toContain(c)
    expect(texte).toContain("e.value = ''null''::jsonb or e.value = $4 -> e.key")
    expect(texte).toContain('que le script attend')
  })

  it('ne porte aucune adresse électronique', () => {
    expect(texte.match(/[\w.+-]+@[\w-]+\.[a-z]{2,}/gi) ?? []).toEqual([])
  })

  it('ses fichiers d’une démonstration en direct sont ceux du manifeste, et l’export de l’assurance maladie ne porte que des chiffres', () => {
    for (const [nom, empreinte] of Object.entries(manifeste.fichiers)) {
      expect(sha(readFileSync(new URL(`fichiers/${nom}`, ICI))), nom).toBe(empreinte)
    }
    expect(Object.keys(manifeste.fichiers).filter((f) => /^facture-.*\.pdf$/.test(f))).toHaveLength(6)
    // Le septième PDF : les bordereaux de télétransmission fictifs (DEMO5, src/lib/fichiersSanteDeLaDemonstration.test.ts).
    expect(Object.keys(manifeste.fichiers).filter((f) => f.endsWith('.pdf'))).toHaveLength(7)
    const csv = readFileSync(new URL('fichiers/paiements-assurance-maladie-2026-12.csv', ICI), 'utf8').split('\r\n').filter((l) => l !== '')
    expect(csv[0]).toBe('Journée comptable;Régime;Caisse;Part obligatoire;Part complémentaire;Statut')
    for (const l of csv.slice(1)) expect(l).toMatch(/^\d{2}\/\d{2}\/\d{4};\d+;\d+;\d+,\d{2};(\d+,\d{2})?;Payée$/)
  })
})
