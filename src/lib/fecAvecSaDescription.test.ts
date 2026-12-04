import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { composerLeFecFictif } from '../test/fecFictif'
import { controlerLeFec } from '../../outils/fec/controleur.mjs'
import {
  descriptionDuFec, fabriquerLeFecAvecSaDescription, NOM_DE_LA_DESCRIPTION, nomDuFecAvecSaDescription,
} from './fecAvecSaDescription'
import { NOM_DE_LA_DOCUMENTATION, sha256Hex } from './paquetDArchive'

// LPF-021 (comparaison n° 7, rang 07) : le FEC téléchargé seul part avec la description de son organisation. Le FEC fictif de
// l'épreuve du fichier (outils/fec/) sert de fichier : le texte même que les moteurs produisent.
const fictif = composerLeFecFictif({ sansReglement: 'vides' })
const NOM = '123456782FEC20251231.txt'
const instant = new Date('2026-12-04T10:00:00Z')

describe('le FEC avec la description de son organisation (LPF-021)', () => {
  it('nomme le ZIP comme le FEC', () => {
    expect(nomDuFecAvecSaDescription(NOM)).toBe('123456782FEC20251231.zip')
    expect(nomDuFecAvecSaDescription('A_COMPLETERFEC20251231.txt')).toBe('A_COMPLETERFEC20251231.zip')
  })

  it('porte le FEC à l’octet près, sa description, puis la documentation, dans cet ordre', async () => {
    const r = await fabriquerLeFecAvecSaDescription({ nom: NOM, contenu: fictif.dixHuit }, '# Documentation\n', true, instant)
    if (!r.ok) throw new Error(r.raison)
    expect(r.nom).toBe('123456782FEC20251231.zip')
    const zip = await JSZip.loadAsync(r.zip)
    expect(Object.keys(zip.files)).toEqual([NOM, NOM_DE_LA_DESCRIPTION, NOM_DE_LA_DOCUMENTATION])
    const fec = await zip.file(NOM)!.async('uint8array')
    expect(fec).toEqual(new TextEncoder().encode(fictif.dixHuit))
    expect(r.sha256DuFec).toBe(await sha256Hex(fec))
    // Le FEC sorti du ZIP reste conforme au contrôleur indépendant.
    expect(controlerLeFec(fec, { exercice: 2025 }).fautes).toEqual([])
    expect(await zip.file(NOM_DE_LA_DOCUMENTATION)!.async('string')).toBe('# Documentation\n')
    const description = await zip.file(NOM_DE_LA_DESCRIPTION)!.async('string')
    expect(description).toContain(`Empreinte SHA-256 du fichier : ${r.sha256DuFec}`)
  })

  it('tire la description du fichier : ses champs, ses lignes, ses écritures, ses journaux', async () => {
    for (const [fec, champs] of [[fictif.dixHuit, 18], [fictif.vingtDeux, 22]] as const) {
      const d = descriptionDuFec(NOM, fec, 'e'.repeat(64), false)!
      const r = controlerLeFec(new TextEncoder().encode(fec), { exercice: 2025 })
      expect(d.champs).toBe(champs)
      expect(d.lignes).toBe(r.lignes.length)
      expect(d.ecritures).toBe(r.ecritures)
      expect(d.journaux.map((j) => j.code).sort()).toEqual(['AC', 'AN', 'BQ', 'OD', 'VE'])
      // Chaque champ a son sens : aucun « hors de l'art. A47 A-1 » pour un FEC de l'application.
      expect(d.texte).not.toMatch(/hors de l’art\. A47 A-1/)
      expect(d.texte).toContain('NON validé')
      expect(d.texte.includes('VIII, 7°')).toBe(champs === 22)
      for (const n of r.entete) expect(d.texte).toContain(`. ${n} — `)
    }
    expect(descriptionDuFec(NOM, fictif.dixHuit, 'e'.repeat(64), true)!.texte).toContain('Exercice : validé')
  })

  it('refuse ce qui n’a pas la forme d’un FEC, et une documentation vide', async () => {
    expect(descriptionDuFec(NOM, fictif.dixHuit.replaceAll('\r\n', '\n'), 'x', true)).toBeNull()
    expect(descriptionDuFec(NOM, 'a\tb\r\n1\t2\r\n', 'x', true)).toBeNull()
    const lignes = fictif.dixHuit.split('\r\n')
    lignes[5] = `${lignes[5]}\tde trop`
    expect(descriptionDuFec(NOM, lignes.join('\r\n'), 'x', true)).toBeNull()
    expect(await fabriquerLeFecAvecSaDescription({ nom: NOM, contenu: 'rien' }, '# D', true, instant))
      .toEqual({ ok: false, raison: 'le fichier n’a pas la forme d’un FEC : sa description serait fausse.' })
    expect(await fabriquerLeFecAvecSaDescription({ nom: NOM, contenu: fictif.dixHuit }, '  ', true, instant))
      .toEqual({ ok: false, raison: 'la documentation des traitements est vide.' })
  })
})
