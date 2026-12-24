import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  CONTRAINTE_DES_DOCUMENTS, CONTRAINTE_DES_PIECES, EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE, FICHIER_DEJA_AU_DOSSIER,
  estLeDoublonDeLEmpreinte, refusDesEmpreintesALaRestauration,
} from './empreinteUniqueAuDossier'

// COURSES-BASE-Q1 (A) : la préparée n° 72 `empreinte_unique_au_dossier`, le module qui lit son refus, la jumelle de
// `plateforme-agreee`, et les chemins qui la disent — confrontés aux textes. Les chemins se jouent dans leurs deux états dans
// depot.test.ts et importFichiers.test.ts ; la course à deux sessions dans supabase/essais/empreinteUniqueAuDossier.sql.

const RACINE = new URL('../../', import.meta.url).pathname
const lire = (chemin: string) => readFileSync(RACINE + chemin, 'utf8')
const MIGRATION = lire('supabase/preparees/20261224130000_empreinte_unique_au_dossier.sql')
const RETOUR = lire('supabase/preparees/retour/20261224130100_retour_empreinte_unique_au_dossier.sql')
const ESSAI = lire('supabase/essais/empreinteUniqueAuDossier.sql')
const PLATEFORME = lire('supabase/functions/plateforme-agreee/index.ts')

const refus = (contrainte: string, code = '23505') => ({ code, message: `duplicate key value violates unique constraint "${contrainte}"` })

describe('le refus de l’empreinte unique au dossier, lu à son nom', () => {
  it('le drapeau baissé tant que la migration n’est pas en base', () => {
    expect(EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE).toBe(false)
  })

  it('baissé : rien ne se reconnaît, même le refus exact', () => {
    expect(estLeDoublonDeLEmpreinte(refus(CONTRAINTE_DES_PIECES), false)).toBe(false)
    expect(estLeDoublonDeLEmpreinte(refus(CONTRAINTE_DES_DOCUMENTS), false)).toBe(false)
  })

  it('levé : le 23505 au nom de l’une des deux contraintes, et lui seul', () => {
    expect(estLeDoublonDeLEmpreinte(refus(CONTRAINTE_DES_PIECES), true)).toBe(true)
    expect(estLeDoublonDeLEmpreinte(refus(CONTRAINTE_DES_DOCUMENTS), true)).toBe(true)
    // Une autre clé unique, un autre code, un nom qui n'en est qu'un préfixe, ce qui n'est pas un objet.
    expect(estLeDoublonDeLEmpreinte(refus('pieces_flux_unique'), true)).toBe(false)
    expect(estLeDoublonDeLEmpreinte(refus('pieces_pkey'), true)).toBe(false)
    expect(estLeDoublonDeLEmpreinte(refus(CONTRAINTE_DES_PIECES, '23514'), true)).toBe(false)
    expect(estLeDoublonDeLEmpreinte(refus(`${CONTRAINTE_DES_PIECES}_bis`), true)).toBe(false)
    expect(estLeDoublonDeLEmpreinte({ code: '23505' }, true)).toBe(false)
    expect(estLeDoublonDeLEmpreinte(null, true)).toBe(false)
    expect(estLeDoublonDeLEmpreinte('23505', true)).toBe(false)
  })

  it('la phrase commune se dit sans vouvoyer ni tutoyer : elle sert les deux espaces', () => {
    expect(FICHIER_DEJA_AU_DOSSIER).not.toMatch(/\b(?:vous|votre|vos|tu|ton|ta|tes)\b/i)
  })
})

describe('la restauration refuse avant toute écriture une sauvegarde qui porte un fichier en double', () => {
  const piece = (dossier: string, hash: string | null, nom = 'facture.pdf') => ({ dossier_id: dossier, storage_hash: hash, nom_fichier: nom })

  it('baissé : rien de plus', () => {
    expect(refusDesEmpreintesALaRestauration({ pieces: [piece('d1', 'h'), piece('d1', 'h')] }, false)).toEqual([])
  })

  it('levé : deux pièces d’une même empreinte dans un dossier, nommées', () => {
    const dit = refusDesEmpreintesALaRestauration({ pieces: [piece('d1', 'h'), piece('d1', 'h', 'copie.pdf'), piece('d1', 'k')] }, true)
    expect(dit).toHaveLength(1)
    expect(dit[0]).toContain('1 fichier en double')
    expect(dit[0]).toContain('« facture.pdf » (2 pièces)')
    expect(dit[0]).toContain('avant toute écriture')
  })

  it('levé : deux documents de même, et les deux tables comptées ensemble', () => {
    const contenu = {
      pieces: [piece('d1', 'h'), piece('d1', 'h')],
      documents_divers: [piece('d1', 'k', 'releve.pdf'), piece('d1', 'k', 'releve.pdf'), piece('d1', 'k', 'releve.pdf')],
    }
    const dit = refusDesEmpreintesALaRestauration(contenu, true)
    expect(dit[0]).toContain('2 fichiers en double')
    expect(dit[0]).toContain('« releve.pdf » (3 documents)')
  })

  it('levé : ce que la contrainte permet passe — une pièce et un document, deux dossiers, deux empreintes nulles', () => {
    expect(refusDesEmpreintesALaRestauration({ pieces: [piece('d1', 'h')], documents_divers: [piece('d1', 'h')] }, true)).toEqual([])
    expect(refusDesEmpreintesALaRestauration({ pieces: [piece('d1', 'h'), piece('d2', 'h')] }, true)).toEqual([])
    expect(refusDesEmpreintesALaRestauration({ pieces: [piece('d1', null), piece('d1', null)] }, true)).toEqual([])
    expect(refusDesEmpreintesALaRestauration({}, true)).toEqual([])
  })
})

describe('le module confronté à la migration, à son retour, à son essai et à la jumelle de plateforme-agreee', () => {
  it('la migration pose les deux contraintes sous les noms que le module lit, totales, nulls distinct, en clair', () => {
    expect(MIGRATION).toContain(`add constraint ${CONTRAINTE_DES_PIECES} unique nulls distinct (dossier_id, storage_hash);`)
    expect(MIGRATION).toContain(`add constraint ${CONTRAINTE_DES_DOCUMENTS} unique nulls distinct (dossier_id, storage_hash);`)
    expect(MIGRATION).toContain('src/lib/empreinteUniqueAuDossier.ts')
    // Passe par l'outil : aucun mot de suppression, même dans un commentaire ou un nom de colonne du catalogue.
    expect(MIGRATION).not.toMatch(/delete|drop|truncate/i)
  })

  it('sa garde de tête refuse une base qui porte un doublon, sous le verrou de la pose, avant de rien poser', () => {
    const garde = MIGRATION.indexOf('do $garde$')
    const verrou = MIGRATION.indexOf('lock table public.pieces, public.documents_divers in access exclusive mode;')
    const compte = MIGRATION.indexOf('having count(*) > 1')
    const pose = MIGRATION.indexOf('add constraint')
    expect(garde).toBeGreaterThan(0)
    expect(garde < verrou && verrou < compte && compte < pose).toBe(true)
  })

  // La relecture adverse du 24/12/2026 (la règle des n° 58 et 60) : sous un verrou qu'on ne lui cède pas, la pose ACCESS EXCLUSIVE
  // des deux tables que lisent tous les écrans d'un dossier les faisait attendre derrière elle jusqu'aux 8 s de PostgREST.
  it('la pose et le retour posent un délai d’attente de trois secondes par verrou, avant le premier verrou des deux tables', () => {
    const delai = "perform set_config('lock_timeout', '3s', true);"
    expect(MIGRATION.indexOf(delai)).toBeGreaterThan(MIGRATION.indexOf('do $garde$'))
    expect(MIGRATION.indexOf(delai)).toBeLessThan(MIGRATION.indexOf('lock table public.pieces, public.documents_divers in access exclusive mode;'))
    expect(RETOUR.indexOf(delai)).toBeGreaterThan(RETOUR.indexOf('do $garde$'))
    expect(RETOUR.indexOf(delai)).toBeLessThan(RETOUR.search(/alter\s+table\s+public\.pieces\s+drop\s+constraint/i))
  })

  // Le drapeau « i » (src/test/motifsSqlSensiblesALaCasse.test.ts) : sans lui, ce motif mettait ce contrôle en faute.
  it('le retour retire les deux contraintes, et rien d’autre', () => {
    expect(RETOUR.match(/drop constraint (\w+)/gi)).toEqual([`drop constraint ${CONTRAINTE_DES_PIECES}`, `drop constraint ${CONTRAINTE_DES_DOCUMENTS}`])
    expect(RETOUR).not.toMatch(/drop (table|column|index|function|policy)/i)
  })

  it('l’essai juge la course sur les deux contraintes, et se dit d’une réplique seulement', () => {
    expect(ESSAI).toContain(`cp constant text := '${CONTRAINTE_DES_PIECES}'`)
    expect(ESSAI).toContain(`cd constant text := '${CONTRAINTE_DES_DOCUMENTS}'`)
    expect(ESSAI.split('\n\n')[0]).toContain('SUR UNE RÉPLIQUE\n-- SEULEMENT')
  })

  it('la jumelle de plateforme-agreee a la valeur du drapeau et lit la contrainte des pièces sous son nom', () => {
    const jumelle = PLATEFORME.match(/^const EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE = (true|false)$/m)
    expect(jumelle?.[1]).toBe(String(EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE))
    expect(PLATEFORME).toContain(`/"${CONTRAINTE_DES_PIECES}"/.test(erreurPiece.message ?? "")`)
    // Lue une fois, sur un refus rendu par la base dont les fichiers sont retirés ; la déclaration une fois.
    expect(PLATEFORME.match(/^\s*if \(EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE && restes === 0 && erreurPiece\?\.code === "23505"$/gm)).toHaveLength(1)
    expect(PLATEFORME.match(/^const EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE = /gm)).toHaveLength(1)
  })

  it('plancher : chaque chemin qui écrit une pièce ou un document avec son empreinte lit le refus sous le drapeau', () => {
    const chemins = [
      'src/lib/depot.ts', 'src/lib/importFichiers.ts', 'src/lib/receptionPlateforme.ts', 'src/lib/depotDesHonorairesLecture.ts',
      'src/pages/dossier/FichePiece.tsx', 'src/pages/dossier/CotisationsTab.tsx',
    ]
    for (const chemin of chemins) {
      expect(lire(chemin), chemin).toMatch(/estLeDoublonDeLEmpreinte\([^,]+, EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE\)/)
    }
    expect(lire('src/lib/sauvegardeDonnees.ts')).toContain('refusDesEmpreintesALaRestauration(contenu, EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE)')
  })
})
