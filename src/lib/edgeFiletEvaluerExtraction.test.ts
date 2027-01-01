import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { CONTRATS, jouerScenario, jugerScenario, reponseModele, type Contexte, type ContratFonction, type Scenario } from '../test/contratsFonctions'
import { HOTE_PROJET, ID, identifiantGenere, prechauffer, requeteDe, sourceDe, type Monde } from '../test/fonctionsEdge'

// FILET DU 01/01/2027 — `evaluer-extraction` (lot edge-E07, relevé adverse du filet des Edge Functions). Le harnais de mesure, que la
// clé publishable (servie avec l'application) ouvre, ne facture que dans sa fenêtre datée (`ESSAI_OUVERT_JUSQU_A`) ; hors d'elle, seul
// `limite: 0` passe, qui ne doit rien lire ni rien facturer. Ce que ce fichier épingle, en HTTP sur la vraie source :
//   - mesure#1 : hors fenêtre, `limite: 0` reste gratuit DEVANT des textes lus du dossier (le monde de référence n'en a aucun : une
//     limite relevée au-delà de zéro n'y lisait rien), sur « extraction » comme sur « categorie » ;
//   - mesure#2 : la région rendue est celle du secret `AWS_REGION`, jamais le littéral du repli (l'environnement d'essai pose
//     justement la valeur du repli) — c'est la seule mesure de ce secret ;
//   - mesure#3 : chaque question de la sonde « cles » part sous un délai tel que les quatre tiennent sous le mur de 150 s de la
//     plateforme, et une question qui pend rend son verdict « sans réponse dans le délai » ;
//   - mesure#4 : fenêtre ouverte, la mesure ne lit que les textes lus du DOSSIER demandé (lus sous la clé du service, RLS contournée),
//     et « categorie » que ses catégories et les communes.
// Le jour de la fonction se pose par l'horloge du harnais (`decalageHorloge`), jamais par celle de la machine.

const contexte: Contexte = { entetesDuNavigateur: [] }
const CONTRAT: ContratFonction = (() => {
  const c = CONTRATS.find((x) => x.slug === 'evaluer-extraction')
  if (!c) throw new Error('le contrat d’evaluer-extraction manque')
  return c
})()

const D = ID.dossier
const AUTRE = ID.dossierAutreCabinet
const MARQUEUR = 'Quelvarin Dostrapel'
const MARQUEUR_AUTRE = 'Brenolde Vastimuré'
const FERMETURE = Date.parse(/const ESSAI_OUVERT_JUSQU_A = "([^"]+)"/.exec(sourceDe('evaluer-extraction'))?.[1] ?? '')
const UN_JOUR = 86_400_000
const MUR_DE_LA_PLATEFORME_MS = 150_000

/** L'horloge de la fonction posée `ecart` millisecondes après la fermeture de la fenêtre (négatif : avant). */
const horlogeA = (m: Monde, ecart: number) => { m.decalageHorloge = FERMETURE + ecart - Date.now() }

/** Deux pièces validées du dossier et leurs textes lus ; le modèle note chaque demande et rend un JSON lisible. */
function textesDuDossier(m: Monde) {
  m.sensibles.push(MARQUEUR)
  m.base.pieces = [1, 2].map((i) => ({ id: `b${i}100000-0000-4000-8000-00000000000${i}`, dossier_id: D, statut: 'validee', type_piece: 'achat' }))
  m.base.piece_textes_ocr = [1, 2].map((i) => ({
    id: identifiantGenere(), dossier_id: D, piece_id: `b${i}100000-0000-4000-8000-00000000000${i}`, texte: `FACTURE ${MARQUEUR} Total 12,00 €`,
  }))
  m.modele = (demande) => {
    ;(m.notes.demandes ??= []).push(JSON.stringify(demande))
    return reponseModele('{"tiers": null, "date": null, "devise": null, "totalTtc": "12,00 €", "totalHt": null, "totalTva": null}')
  }
}
const PIECE_AUTRE = 'b9900000-0000-4000-8000-000000000099'
/** Une pièce validée et son texte lu dans un dossier d'un AUTRE cabinet, et une catégorie propre à lui. */
function textesDUnAutreDossier(m: Monde) {
  m.sensibles.push(MARQUEUR_AUTRE)
  m.base.pieces.push({ id: PIECE_AUTRE, dossier_id: AUTRE, statut: 'validee', type_piece: 'achat' })
  m.base.piece_textes_ocr.push({ id: identifiantGenere(), dossier_id: AUTRE, piece_id: PIECE_AUTRE, texte: `FACTURE ${MARQUEUR_AUTRE} Total 99,00 €` })
  m.base.categories = [
    { id: identifiantGenere(), dossier_id: null, code: 'logiciels', libelle: 'Logiciels', compte_comptable: '651000', poste_2035: 'BH', ordre: 1 },
    { id: identifiantGenere(), dossier_id: AUTRE, code: 'propre-autre', libelle: 'Catégorie Cloisonnée', compte_comptable: '651000', poste_2035: 'BH', ordre: 2 },
  ]
}
const demandes = (m: Monde) => (m.notes.demandes ?? []).map(String)
const corps = (r: { json: unknown }) => (r.json ?? {}) as Record<string, unknown>
const MESURE = (c: Record<string, unknown>) => (s: string) => requeteDe(s, { corps: c })

const horsFenetre = (question: 'extraction' | 'categorie'): Scenario => ({
  nom: `hors fenêtre, « ${question} » à \`limite: 0\` devant des textes lus : rien lu, rien facturé (edge-mesure#1)`,
  preparer: (m) => { horlogeA(m, UN_JOUR); textesDuDossier(m) },
  requete: MESURE({ dossierId: D, question, limite: 0 }),
  attendu: {
    statut: 200, aucuneDepense: true,
    verifier: (r, m) => [
      ...(corps(r).pieces === 0 ? [] : [`pièces mesurées : ${String(corps(r).pieces)}`]),
      ...(demandes(m).length === 0 ? [] : [`${demandes(m).length} demandes au modèle hors fenêtre`]),
    ],
  },
})

const regionDuSecret = (question: 'extraction' | 'categorie'): Scenario => ({
  nom: `« ${question} » à \`limite: 0\` rend la région du secret AWS_REGION, pas celle du repli (edge-mesure#2)`,
  env: { AWS_REGION: 'eu-west-3' },
  preparer: (m) => horlogeA(m, UN_JOUR),
  requete: MESURE({ dossierId: D, question, limite: 0 }),
  attendu: { statut: 200, aucuneDepense: true, verifier: (r) => (corps(r).region === 'eu-west-3' ? [] : [`région rendue : ${String(corps(r).region)}`]) },
})

const cloisonnee = (question: 'extraction' | 'categorie'): Scenario => ({
  nom: `fenêtre ouverte, « ${question} » : seuls les textes lus du dossier demandé partent au modèle (edge-mesure#4)`,
  preparer: (m) => { horlogeA(m, -3_600_000); textesDuDossier(m); textesDUnAutreDossier(m) },
  requete: MESURE({ dossierId: D, question, limite: 5 }),
  attendu: {
    statut: 200, depenses: ['modèle', 'modèle'],
    verifier: (r, m) => {
      const parPiece = (corps(r).parPiece ?? []) as { pieceId?: unknown }[]
      return [
        ...(corps(r).pieces === 2 ? [] : [`pièces mesurées : ${String(corps(r).pieces)}`]),
        ...(parPiece.some((p) => p.pieceId === PIECE_AUTRE) ? ['la pièce de l’autre dossier mesurée'] : []),
        ...(demandes(m).some((d) => d.includes(MARQUEUR_AUTRE)) ? ['le texte de l’autre dossier est parti au modèle'] : []),
        ...(demandes(m).some((d) => d.includes('Catégorie Cloisonnée')) ? ['la catégorie de l’autre dossier est partie au modèle'] : []),
        ...(question === 'categorie' && corps(r).categories !== 1 ? [`catégories proposées : ${String(corps(r).categories)}`] : []),
      ]
    },
  },
})

// mesure#3 : la sonde « cles » du contrat, extract-piece qui ne répond jamais. Les minuteries de la fonction ne tombent pas tout de
// suite (`minuteriesImmediates` faux) : `setTimeout` est épié, chaque délai demandé noté, puis joué à zéro — la valeur compte, pas
// l'attente.
const CLES = (() => {
  const s = CONTRAT.scenarios.find((x) => x.nom.startsWith('la question « cles »'))
  if (!s) throw new Error('le scénario de la question « cles » manque au contrat')
  return s
})()
const sondeQuiPend: Scenario = {
  ...CLES,
  preparer: (m, voisine) => {
    CLES.preparer?.(m, voisine)
    m.minuteriesImmediates = false
    m.hotes[HOTE_PROJET] = (requete) => new Promise<Response>((_rendre, refuser) => {
      requete.signal.addEventListener('abort', () => refuser(new DOMException('abandonnée', 'AbortError')), { once: true })
    })
  },
}

beforeAll(() => { prechauffer(sourceDe('evaluer-extraction')); prechauffer(sourceDe('extract-piece')) })
afterEach(() => { vi.restoreAllMocks() })

describe('Filet du 01/01/2027 — evaluer-extraction', () => {
  for (const s of [horsFenetre('extraction'), horsFenetre('categorie'), regionDuSecret('extraction'), regionDuSecret('categorie'), cloisonnee('extraction'), cloisonnee('categorie')]) {
    it(s.nom, async () => {
      expect(await jugerScenario(CONTRAT, s, contexte)).toEqual([])
    })
  }

  it('la sonde « cles » : ses quatre délais tiennent sous le mur de 150 s, la question qui pend le dit (edge-mesure#3)', async () => {
    const delais: number[] = []
    const reel = globalThis.setTimeout
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((rappel: () => void, delai?: number) => {
      if (typeof delai === 'number' && delai > 0) delais.push(delai)
      return reel(rappel, 0)
    }) as unknown as typeof setTimeout)
    const { r, monde } = await jouerScenario(CONTRAT, sondeQuiPend, contexte)
    vi.restoreAllMocks()
    expect(r.statut).toBe(200)
    expect(corps(r)).toMatchObject({
      publishable: 'acceptée', secrete_base: 'acceptée', secrete_comptes: 'acceptée', secrete_lecture: 'sans réponse dans le délai',
    })
    expect(monde.exceptions).toEqual([])
    expect(delais).toHaveLength(4)
    expect(delais.reduce((a, b) => a + b, 0)).toBeLessThan(MUR_DE_LA_PLATEFORME_MS)
  })
})
