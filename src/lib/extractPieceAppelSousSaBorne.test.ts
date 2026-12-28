import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { executerModule } from '../test/compilationSeparee'

// UN APPEL SORTANT SOUS SA BORNE, DANS EXTRACT-PIECE (relecture adverse du 26/12/2026, extract-piece-1#1). Textract et S3 se jouent
// en HTTP (APPEL_DE_LA_LECTURE_SANS_REPONSE) ; ici le bloc lui-même, extrait de la source servie, et les deux compteurs qu'il borne.
const source = readFileSync(new URL('../../supabase/functions/extract-piece/index.ts', import.meta.url), 'utf8')
const debut = source.indexOf('// ── DÉBUT APPEL SOUS SA BORNE ──')
const fin = source.indexOf('// ── FIN APPEL SOUS SA BORNE ──')
const { sousSaBorne, AppelSansReponse } = executerModule<{
  sousSaBorne: <T>(appel: (signal: AbortSignal) => PromiseLike<T>, delaiMs: number) => Promise<T>
  AppelSansReponse: new (message: string) => Error
}>(`${source.slice(debut, fin)}\nexport { sousSaBorne, AppelSansReponse }`)

describe('sousSaBorne', () => {
  it('un appel sans réponse lève AppelSansReponse à sa borne, son signal abandonné', async () => {
    let signalVu: AbortSignal | null = null
    const appel = sousSaBorne((signal) => { signalVu = signal; return new Promise<never>(() => {}) }, 20)
    await expect(appel).rejects.toBeInstanceOf(AppelSansReponse)
    expect(signalVu!.aborted).toBe(true)
  })

  it('un appel qui rend avant sa borne rend sa valeur, son signal intact ; une erreur de l’appel reste la sienne', async () => {
    let signalVu: AbortSignal | null = null
    await expect(sousSaBorne(async (signal) => { signalVu = signal; return 42 }, 1_000)).resolves.toBe(42)
    expect(signalVu!.aborted).toBe(false)
    const refus = Object.assign(new Error('refus'), { name: 'BadDocumentException' })
    await expect(sousSaBorne(async () => { throw refus }, 1_000)).rejects.toBe(refus)
  })

  it('une borne déjà passée abandonne sans attendre', async () => {
    await expect(sousSaBorne(() => new Promise<never>(() => {}), -5_000)).rejects.toBeInstanceOf(AppelSansReponse)
  })
})

describe('les deux compteurs de la lecture sous leur borne', () => {
  it.each(['compter_une_lecture_directe', 'reserver_des_pages'])('%s', (rpc) => {
    expect(source).toMatch(new RegExp(`rendu = await sousSaBorne\\(\\(\\) => admin\\.rpc\\("${rpc}", .*\\), BORNE_D_UN_COMPTEUR_MS\\)`))
  })

  it('aucun appel à Textract ni à S3 hors d’une borne', () => {
    const appels = source.match(/(textract|s3)\.send\(/g) ?? []
    const bornes = source.match(/\(signal\) => (textract|s3)\.send\(/g) ?? []
    expect(appels.length).toBe(6)
    expect(bornes.length).toBe(appels.length)
  })
})
