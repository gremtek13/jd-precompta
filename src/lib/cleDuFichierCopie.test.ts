import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { cleDuFichierDepose, extensionDuTypeDeLaPiece, identifiantAleatoireDuFichier } from './cleDuFichier'

// LA CLÉ D'UN FICHIER SANS SON NOM (PATIENT-Q2 (A)) : le module, et sa copie dans receive-email, au caractère près. La forme
// face à la policy du déposant (migration 276) se juge dans orphelinDuDepotDuClient.test.ts ; ici, la clé elle-même, et
// qu'aucun chemin de dépôt d'un fichier choisi ne recompose plus le nom du fichier.

const MODULE = readFileSync(new URL('./cleDuFichier.ts', import.meta.url), 'utf8')
const RECEPTION = readFileSync(new URL('../../supabase/functions/receive-email/index.ts', import.meta.url), 'utf8')
const PLATEFORME = readFileSync(new URL('../../supabase/functions/plateforme-agreee/index.ts', import.meta.url), 'utf8')
const SYNCHRONISATION = readFileSync(new URL('../../supabase/functions/superpdp-sync/index.ts', import.meta.url), 'utf8')
const DEBUT = '// ── DÉBUT COPIE cleDuFichier '
const FIN = '// ── FIN COPIE cleDuFichier '

function blocDe(source: string, ou: string): string {
  const d = source.indexOf(DEBUT)
  const f = source.indexOf(FIN)
  expect(d, `bornes du bloc cleDuFichier introuvables dans ${ou}`).toBeGreaterThan(-1)
  expect(source.indexOf(DEBUT, d + 1), `le bloc cleDuFichier est présent deux fois dans ${ou}`).toBe(-1)
  expect(f, `le bloc cleDuFichier n'est pas refermé dans ${ou}`).toBeGreaterThan(d)
  return source.slice(d, source.indexOf('\n', f) + 1)
}

const DOSSIER = '0a1b2c3d-0000-4000-8000-00000000abcd'

describe('la clé d’un fichier déposé', () => {
  it('ne porte que le dossier, l’horodatage, l’aléatoire et l’extension du type décidé', () => {
    const aleatoire = '0123456789abcdef0123456789abcdef'
    expect(cleDuFichierDepose(DOSSIER, 1764600000000, 'application/pdf', null, aleatoire))
      .toBe(`${DOSSIER}/1764600000000-${aleatoire}.pdf`)
    expect(cleDuFichierDepose(DOSSIER, 1764600000000, 'image/jpeg', 'documents', aleatoire))
      .toBe(`${DOSSIER}/documents/1764600000000-${aleatoire}.jpg`)
    expect(cleDuFichierDepose(DOSSIER, 1, 'text/csv; charset=utf-8', null, aleatoire)).toBe(`${DOSSIER}/1-${aleatoire}.csv`)
    expect(extensionDuTypeDeLaPiece('image/png')).toBe('png')
    expect(extensionDuTypeDeLaPiece('text/plain; charset=utf-8')).toBe('txt')
    expect(extensionDuTypeDeLaPiece('image/svg+xml')).toBeNull()
  })

  it('lève sur un type que le seau n’admet pas, un aléatoire d’une autre forme, un horodatage négatif', () => {
    expect(() => cleDuFichierDepose(DOSSIER, 1, 'image/heic')).toThrow()
    expect(() => cleDuFichierDepose(DOSSIER, 1, 'application/pdf', null, 'DUPONT')).toThrow()
    expect(() => cleDuFichierDepose(DOSSIER, -1, 'application/pdf')).toThrow()
  })

  it('tire un aléatoire neuf à chaque clé, par défaut', () => {
    const vus = new Set(Array.from({ length: 200 }, () => identifiantAleatoireDuFichier()))
    expect(vus.size).toBe(200)
    for (const a of vus) expect(a).toMatch(/^[0-9a-f]{32}$/)
    const a = cleDuFichierDepose(DOSSIER, 5, 'application/pdf')
    const b = cleDuFichierDepose(DOSSIER, 5, 'application/pdf')
    expect(a).not.toBe(b)
    expect(a).toMatch(new RegExp(`^${DOSSIER}/5-[0-9a-f]{32}\\.pdf$`))
  })
})

describe('la copie dans receive-email', () => {
  it('est le bloc du module au caractère près, et compose la clé du dépôt', () => {
    expect(blocDe(RECEPTION, 'receive-email')).toBe(blocDe(MODULE, 'cleDuFichier.ts'))
    expect(RECEPTION).toContain('const path = cleDuFichierDepose(dossier.id, Date.now(), type)')
    expect(RECEPTION).not.toMatch(/slugify\(nomFichier\)/)
  })
})

// La réception d'un achat par la plateforme du client (`recevoir_achat`, relecture adverse du 12/12/2026) : la clé reprenait le
// nom que la plateforme donne au flux — le nom d'un fichier choisi par l'émetteur.
describe('la copie dans plateforme-agreee', () => {
  it('est le bloc du module au caractère près, et compose les deux clés de la réception d’un achat', () => {
    expect(blocDe(PLATEFORME, 'plateforme-agreee')).toBe(blocDe(MODULE, 'cleDuFichier.ts'))
    expect(PLATEFORME).toContain('const cheminOriginal = cleDuFichierDepose(c.dossierId, horodatage, "text/plain")')
    expect(PLATEFORME).toContain('const cheminLisible = lisible ? cleDuFichierDepose(c.dossierId, horodatage, "application/pdf") : null')
    expect(PLATEFORME).not.toMatch(/nomDeStockage|\$\{horodatage\}-\$\{(?!aleatoire\})/)
  })
})

// Le résumé d'une facture que la synchronisation Super PDP dépose (SPDP-Q2 (A), 14/12/2026) : sous la clé fixe
// `<dossier>/superpdp-<id>.txt`, en écrasant, deux synchronisations concurrentes écrivaient le même objet.
describe('la copie dans superpdp-sync', () => {
  it('est le bloc du module au caractère près, et compose la clé du résumé, sans écrasement', () => {
    expect(blocDe(SYNCHRONISATION, 'superpdp-sync')).toBe(blocDe(MODULE, 'cleDuFichier.ts'))
    expect(SYNCHRONISATION).toContain('const path = cleDuFichierDepose(dossierId, Date.now(), "text/plain")')
    expect(SYNCHRONISATION).not.toMatch(/\/superpdp-\$\{item\.id\}\.txt`/)
    expect(SYNCHRONISATION).toMatch(/\.upload\(path, new Blob\(\[texte\], \{ type: "text\/plain" \}\), \{ upsert: false \}\)/)
  })
})

describe('aucun dépôt d’un fichier choisi ne recompose son nom dans la clé', () => {
  const SOURCES = ['./depot.ts', './importFichiers.ts', './receptionPlateforme.ts', '../pages/dossier/FichePiece.tsx', '../pages/dossier/CotisationsTab.tsx']
  it.each(SOURCES)('%s', (chemin) => {
    const texte = readFileSync(new URL(chemin, import.meta.url), 'utf8')
    expect(texte).not.toMatch(/slugify\(file\.name\)/)
    expect(texte).toMatch(/cleDuFichierDepose\(|cheminDuDepotDuClient\(dossierId, Date\.now\(\), pret\.type\)/)
  })
})
