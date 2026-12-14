import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Le budget de temps d'une réception par e-mail (relecture adverse de receive-email, 12/12/2026).
//
// Pourquoi ce test existe. La plateforme coupe une exécution au mur (150 s au plan free, le budget qu'extract-piece garde
// aussi), sans réponse. receive-email traitait les pièces jointes l'une après l'autre sans borne, chacune jusqu'à une lecture
// d'extract-piece qui peut durer près de 140 s : la coupure tombait sur une pièce jointe réservée et pas achevée, que le rejeu
// de Resend jugeait « prise » avant de rendre 200 — perdue, sans trace.
//
// Ce que ce test garde : l'ARITHMÉTIQUE du budget — une pièce jointe engagée au dernier instant tient encore sous le mur —, que
// le mur soit celui d'extract-piece, et que les bornes soient BRANCHÉES (le signal de l'appel, la minuterie, l'échéance déduite
// de l'entrée dans le gestionnaire). Ce qu'elles font se joue en HTTP (contratsFonctions.ts, les scénarios du budget ; les
// défauts plantés d'edgeFunctionsHttp.test.ts). Ce qu'il ne peut pas garder : la valeur réelle du mur chez Supabase, et la
// durée de la demande faite à Resend, que le SDK ne borne pas (la marge la couvre).

const RECEPTION = readFileSync(new URL('../../supabase/functions/receive-email/index.ts', import.meta.url), 'utf8')
const EXTRACTION = readFileSync(new URL('../../supabase/functions/extract-piece/index.ts', import.meta.url), 'utf8')

function constante(source: string, nom: string): number {
  const trouve = source.match(new RegExp(`^const ${nom} = ([0-9_]+)$`, 'm'))
  expect(trouve, `constante ${nom} introuvable — le garde-fou doit être remis à jour`).not.toBeNull()
  return Number(trouve![1].replaceAll('_', ''))
}

describe('budget de temps de receive-email', () => {
  const mur = constante(RECEPTION, 'MUR_DE_LA_PLATEFORME_MS')
  const engagement = constante(RECEPTION, 'ENGAGEMENT_MAX_MS')
  const telechargement = constante(RECEPTION, 'DELAI_DU_TELECHARGEMENT_MS')
  const lectureDesPdf = constante(RECEPTION, 'LECTURE_DES_PDF_MS')
  const marge = constante(RECEPTION, 'MARGE_APRES_LA_LECTURE_MS')
  const lectureMinimale = constante(RECEPTION, 'LECTURE_MINIMALE_MS')

  it('le mur est celui d’extract-piece, au plus celui du plan free', () => {
    expect(mur).toBe(constante(EXTRACTION, 'MUR_PLATEFORME_MS'))
    expect(mur).toBeLessThanOrEqual(150_000)
  })

  it('une pièce jointe engagée au dernier instant tient sous l’échéance des lectures, puis sous le mur', () => {
    const echeanceDesLectures = mur - marge
    // Engagée à la limite, téléchargée au plus lent, ses PDF lus, sa lecture minimale : encore avant l'échéance, avec du jeu
    // pour la demande faite à Resend (que rien ne borne).
    const auPlusTard = engagement + telechargement + lectureDesPdf + lectureMinimale
    expect(auPlusTard).toBeLessThan(echeanceDesLectures)
    expect(echeanceDesLectures - auPlusTard).toBeGreaterThanOrEqual(5_000)
    // La marge après la lecture : déposer 20 Mio, insérer, garder le texte, achever les réservations, répondre.
    expect(marge).toBeGreaterThanOrEqual(20_000)
    // Une lecture vaut d'être lancée : le plancher couvre au moins une lecture d'image courte (Textract en synchrone).
    expect(lectureMinimale).toBeGreaterThanOrEqual(10_000)
  })

  it('les bornes sont branchées : l’échéance part de l’entrée dans le gestionnaire, l’appel et le téléchargement portent un signal', () => {
    expect(RECEPTION).toMatch(/Deno\.serve\(async \(req: Request\) => \{\n(?: {2}\/\/[^\n]*\n)* {2}const debutMs = Date\.now\(\)\n/)
    expect(RECEPTION).toContain('const echeanceDesLecturesMs = debutMs + MUR_DE_LA_PLATEFORME_MS - MARGE_APRES_LA_LECTURE_MS\n')
    expect(RECEPTION).toContain('    if (Date.now() - debutMs > ENGAGEMENT_MAX_MS) {\n')
    expect(RECEPTION).toContain('      signal: abandon.signal,\n')
    expect(RECEPTION).toContain('        const res = await fetch(detail.download_url, { signal })\n')
    expect(RECEPTION).toContain('      const telecharge = await sousDelai(DELAI_DU_TELECHARGEMENT_MS, async (signal) => {\n')
    expect(RECEPTION).toContain('classifierEtExtraire(bytes, supabaseUrl, cleSecrete, echeanceDesLecturesMs - Date.now(), dossier.id)')
  })
})
