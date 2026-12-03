import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Une rangée `field-row aligne-bas` dont l'élément porte `display: flex; flex-wrap: wrap` en ligne reste en colonne sur téléphone
// (la règle de feuille pose la colonne, le style en ligne ne la défait pas), et le `flex: 1 1 240px` de chaque champ y devient une
// HAUTEUR de base : « Mes demandes » à 390 px montrait 240 px de vide sous « Fichier à joindre » (banc `client-documents`,
// 03/12/2026). La feuille remet la base à `auto` dans le bloc du téléphone, par `!important` (le style en ligne l'emporte sinon).

const feuille = readFileSync(new URL('../index.css', import.meta.url), 'utf8')

function blocsDuTelephone(): string[] {
  const blocs: string[] = []
  const re = /@media \(max-width: 720px\) \{/g
  for (let m = re.exec(feuille); m; m = re.exec(feuille)) {
    let profondeur = 1
    let i = m.index + m[0].length
    for (; i < feuille.length && profondeur > 0; i++) {
      if (feuille[i] === '{') profondeur++
      else if (feuille[i] === '}') profondeur--
    }
    blocs.push(feuille.slice(m.index, i))
  }
  return blocs
}

describe('les champs d’une rangée devenue colonne sur téléphone', () => {
  it('la rangée passe en colonne dans le bloc du téléphone, et la base de ses champs y retombe à `auto`', () => {
    const bloc = blocsDuTelephone().find((b) => b.includes('.field-row { flex-direction: column;'))
    expect(bloc).toBeDefined()
    expect(bloc).toContain('.field-row.aligne-bas > label { flex-basis: auto !important; }')
  })

  it('les libellés nus des formulaires de B2, B5 et B8 portent `field`, sauf celui d’une case à cocher', () => {
    const fichiers = [
      'pages/ClientDemandes.tsx', 'pages/ClientNotesDeFrais.tsx', 'pages/ClientAchats.tsx', 'pages/dossier/DemandesAuClient.tsx',
      'pages/dossier/DocumentsMisADisposition.tsx', 'components/DecisionDeLaNoteDeFrais.tsx',
    ]
    let libelles = 0
    const nus: string[] = []
    for (const f of fichiers) {
      const lignes = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').split('\n')
      lignes.forEach((l, i) => {
        if (!l.includes('<label')) return
        libelles++
        if (/<label[^>]*className="field"/.test(l) || (lignes[i + 1] ?? '').includes('type="checkbox"')) return
        nus.push(`${f}:${i + 1}`)
      })
    }
    expect(libelles).toBeGreaterThan(25)
    expect(nus).toEqual([])
    expect(feuille).toContain('label.field {')
  })

  it('aucune règle de bureau ne la reprend : la base reste celle du style en ligne hors du bloc du téléphone', () => {
    const horsDuTelephone = blocsDuTelephone().reduce((reste, b) => reste.replace(b, ''), feuille)
    expect(horsDuTelephone).not.toContain('.field-row.aligne-bas > label { flex-basis')
  })
})
