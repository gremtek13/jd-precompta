import { describe, expect, it } from 'vitest'
import { nomDuFichierDuChemin, seTelechargeAuLieuDOuvrir } from './originalATelecharger'

describe('un original que le navigateur n’affiche pas toujours', () => {
  it('le CSV et le texte brut se téléchargent, sur l’extension du chemin, majuscules comprises', () => {
    for (const c of ['d1/imports/l1/abc.csv', 'd1/imports/l1/abc.TXT', 'd1/x.Csv']) expect(seTelechargeAuLieuDOuvrir(c)).toBe(true)
  })
  it('un PDF, une image, un XML s’ouvrent ; une extension au milieu du chemin ne compte pas', () => {
    for (const c of ['d1/a.pdf', 'd1/a.png', 'd1/a.jpeg', 'd1/a.xml', 'd1/a.csv/b.pdf', 'd1/acsv', 'd1/a.csv.pdf']) {
      expect(seTelechargeAuLieuDOuvrir(c)).toBe(false)
    }
  })
  it('le nom est le dernier segment du chemin', () => {
    expect(nomDuFichierDuChemin('d1/imports/l1/abc.csv')).toBe('abc.csv')
    expect(nomDuFichierDuChemin('abc.txt')).toBe('abc.txt')
    expect(nomDuFichierDuChemin('')).toBe('fichier')
  })
})
