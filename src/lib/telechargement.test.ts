import { afterEach, describe, expect, it, vi } from 'vitest'
import { DELAI_AVANT_LIBERATION_MS, telechargerLeBlob, telechargerLesOctets, telechargerLeTexte } from './telechargement'

// Un document minimal, en mémoire : le projet « logique » tourne sous Node, sans jsdom. Il consigne l'ordre des gestes, pour
// juger ce qui compte sur Safari iOS — le lien est DANS le document quand il est cliqué, et l'adresse ne se libère qu'après.
function monde() {
  const journal: string[] = []
  const blobs: Blob[] = []
  const liens: { href: string; download: string }[] = []
  vi.stubGlobal('URL', {
    createObjectURL: (b: Blob) => { blobs.push(b); journal.push('creer'); return `blob:${blobs.length}` },
    revokeObjectURL: (u: string) => { journal.push(`liberer ${u}`) },
  })
  vi.stubGlobal('document', {
    createElement: () => {
      const lien = {
        href: '', download: '',
        click: () => { journal.push(`cliquer ${lien.download}`) },
      }
      liens.push(lien)
      return lien
    },
    body: { appendChild: () => { journal.push('ajouter') }, removeChild: () => { journal.push('retirer') } },
  })
  return { journal, blobs, liens }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('telechargerLeBlob', () => {
  it('pose le lien dans le document, clique, le retire, et ne libère l’adresse qu’une minute plus tard', () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    const { journal, liens } = monde()
    telechargerLeBlob('fichier.txt', new Blob(['x']))
    expect(liens).toHaveLength(1)
    expect(liens[0].href).toBe('blob:1')
    expect(liens[0].download).toBe('fichier.txt')
    // Rien de libéré tant que le navigateur peut encore prendre le fichier (Safari iOS annule un téléchargement dont
    // l'adresse est révoquée juste après le clic).
    expect(journal).toEqual(['creer', 'ajouter', 'cliquer fichier.txt', 'retirer'])
    vi.advanceTimersByTime(DELAI_AVANT_LIBERATION_MS - 1)
    expect(journal).not.toContain('liberer blob:1')
    vi.advanceTimersByTime(1)
    expect(journal.at(-1)).toBe('liberer blob:1')
    expect(DELAI_AVANT_LIBERATION_MS).toBe(60_000)
  })

  it('libère aussi l’adresse quand le clic lève, et laisse l’erreur à l’appelant', () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    const { journal, liens } = monde()
    const original = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation((...args: Parameters<typeof document.createElement>) => {
      const lien = original(...args) as unknown as { click: () => void }
      lien.click = () => { throw new Error('refusé') }
      return lien as unknown as HTMLElement
    })
    expect(() => telechargerLeBlob('f.zip', new Blob(['x']))).toThrow('refusé')
    expect(liens).toHaveLength(1)
    expect(journal).toContain('retirer')
    vi.advanceTimersByTime(DELAI_AVANT_LIBERATION_MS)
    expect(journal.at(-1)).toBe('liberer blob:1')
  })

  it('le texte part en UTF-8, les octets sous le type demandé', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    const { blobs } = monde()
    telechargerLeTexte('a.txt', 'é')
    telechargerLesOctets('b.zip', new Uint8Array([1, 2, 3]), 'application/zip')
    expect(blobs[0].type).toBe('text/plain;charset=utf-8')
    expect(await blobs[0].text()).toBe('é')
    expect(blobs[1].type).toBe('application/zip')
    expect([...new Uint8Array(await blobs[1].arrayBuffer())]).toEqual([1, 2, 3])
  })
})
