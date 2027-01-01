import { beforeAll, describe, expect, it } from 'vitest'
import { CONTRATS, jugerScenario, reponseModele, type Contexte, type ContratFonction, type Scenario } from '../test/contratsFonctions'
import { ID, identifiantGenere, prechauffer, requeteDe, sourceDe, type Monde } from '../test/fonctionsEdge'

// FILET DU 01/01/2027 — `proposer-categorie` (lot edge-E07, relevé adverse du filet des Edge Functions). Quatre chemins de la source
// qu'aucun cas du contrat ne voyait, chacun joué en HTTP sur la vraie source, devant le monde factice :
//   - #1 la liste des catégories cantonnée aux communes et à CELLES DU DOSSIER de la pièce (le `.or` de la lecture) : le chef lit,
//     par la RLS, les catégories propres d'un AUTRE dossier de son cabinet ; leurs libellés, saisis librement, ne partent pas au
//     modèle, et leur code n'est pas accepté ;
//   - #2 le sens tiré du type AFFICHÉ par la fiche, pas du type enregistré : une pièce enregistrée « autre », affichée « achat », ne
//     se voit proposer aucune catégorie de recette (le défaut mesuré le 25/09/2026, une charge proposée en recette) ;
//   - #3 la lecture du texte lu en panne : 500 sous le code de l'erreur, jamais « pas de texte lu, relancez la lecture » (qui pousse
//     à payer une lecture Textract de plus sur une pièce déjà lue) ;
//   - #4 la catégorie propre au dossier l'emporte sur la commune de même code (la règle du harnais de mesure) : le modèle voit la
//     définition du dossier, et la fiche reçoit son identifiant.

const contexte: Contexte = { entetesDuNavigateur: [] }
const CONTRAT: ContratFonction = (() => {
  const c = CONTRATS.find((x) => x.slug === 'proposer-categorie')
  if (!c) throw new Error('le contrat de proposer-categorie manque')
  return c
})()

const PIECE = 'b9000000-0000-4000-8000-000000000019'
const D = ID.dossier
const INDICE = 'abonnement logiciel'
const MARQUEUR = 'Travelquin Osmeride'
const CITEE = 'canceling statement due to statement timeout: "Travelquin Osmeride"'

/** La pièce du dossier, son texte lu, deux catégories communes de dépense ; le modèle note chaque demande et rend `reponse`. */
function piece(m: Monde, options: { type?: string; reponse?: { categorie: string; indice: string } } = {}) {
  m.sensibles.push(MARQUEUR)
  m.base.pieces = [{ id: PIECE, dossier_id: D, type_piece: options.type ?? 'achat', statut: 'a_valider' }]
  m.base.piece_textes_ocr = [{ id: identifiantGenere(), dossier_id: D, piece_id: PIECE, texte: `FACTURE ${MARQUEUR} ${INDICE}` }]
  m.base.categories = [0, 1].map((i) => ({
    id: identifiantGenere(), dossier_id: null, code: `logiciels-${i}`, libelle: `Logiciels ${i}`, compte_comptable: '651000', poste_2035: 'BH', ordre: i,
  }))
  const reponse = options.reponse ?? { categorie: 'logiciels-0', indice: INDICE }
  m.modele = (demande) => {
    ;(m.notes.demandes ??= []).push(JSON.stringify(demande))
    return reponseModele(JSON.stringify(reponse))
  }
}
const demandes = (m: Monde) => (m.notes.demandes ?? []).map(String)
const corps = (r: { json: unknown }) => (r.json ?? {}) as Record<string, unknown>

const CATEGORIE_DU_DOSSIER = 'c9000000-0000-4000-8000-0000000000d1'

const SCENARIOS: Record<string, Scenario> = {
  // #1 : une catégorie propre au dossier VOISIN, du même cabinet — le chef la lit par la RLS (categories_select), le filtre l'écarte.
  autreDossier: {
    nom: 'une catégorie propre à un autre dossier du cabinet : ni dans la question, ni acceptée (edge-categorie-et-change#1)',
    preparer: (m) => {
      piece(m, { reponse: { categorie: 'retro-d2', indice: INDICE } })
      m.base.categories.push({
        id: identifiantGenere(), dossier_id: ID.dossierVoisin, code: 'retro-d2', libelle: 'Marqueur D2', compte_comptable: '651000', poste_2035: 'BH', ordre: 5,
      })
    },
    requete: (s) => requeteDe(s, { personne: 'chef', corps: { pieceId: PIECE } }),
    attendu: {
      statut: 200, depenses: ['modèle'],
      verifier: (r, m) => [
        ...(corps(r).issue === 'code inconnu' && corps(r).categorieId === null && corps(r).indice === null ? [] : [`réponse ${r.texte}`]),
        ...(demandes(m).length === 1 ? [] : [`${demandes(m).length} demandes au modèle`]),
        ...(demandes(m).some((d) => d.includes('Marqueur D2') || d.includes('retro-d2')) ? ['la catégorie de l’autre dossier est partie au modèle'] : []),
      ],
    },
  },
  // #2 : enregistrée « autre » hors santé (le code NAF 69.20Z, aucun import), affichée « achat » : le sens est la dépense.
  typeAffiche: {
    nom: 'enregistrée « autre », affichée « achat » : aucune recette proposée, la recette rendue rejetée (edge-categorie-et-change#2)',
    preparer: (m) => {
      piece(m, { type: 'autre', reponse: { categorie: 'honoraires-percus', indice: INDICE } })
      for (const dossier of m.base.dossiers ?? []) if (dossier.id === D) dossier.code_naf = '69.20Z'
      m.base.imports_assurance_maladie = []
      m.base.imports_factures_assurance_maladie = []
      m.base.categories.push({
        id: identifiantGenere(), dossier_id: null, code: 'honoraires-percus', libelle: 'Honoraires perçus', compte_comptable: '706000', poste_2035: 'AA', ordre: 9,
      })
    },
    requete: (s) => requeteDe(s, { personne: 'chef', corps: { pieceId: PIECE, typePiece: 'achat' } }),
    attendu: {
      statut: 200, depenses: ['modèle'],
      verifier: (r, m) => [
        ...(corps(r).issue === 'code inconnu' && corps(r).categorieId === null && corps(r).indice === null ? [] : [`réponse ${r.texte}`]),
        ...(demandes(m).some((d) => d.includes('honoraires-percus')) ? ['une catégorie de recette proposée pour une dépense'] : []),
        ...(demandes(m).every((d) => d.includes('DÉPENSE du professionnel')) && demandes(m).length === 1 ? [] : ['le sens de la dépense n’est pas dit au modèle']),
      ],
    },
  },
  // #3 : la lecture du texte lu tombe (un délai de la base) — la pièce a bien son texte.
  texteEnPanne: {
    nom: 'la lecture du texte lu en panne : 500 sous le code de l’erreur, jamais « pas de texte lu » (edge-categorie-et-change#3)',
    preparer: (m) => {
      piece(m)
      m.pannes.push({ table: 'piece_textes_ocr', operation: 'select', erreur: { message: CITEE, code: '57014' } })
    },
    requete: (s) => requeteDe(s, { personne: 'chef', corps: { pieceId: PIECE } }),
    attendu: {
      statut: 500, refusEnFrancais: true, aucuneDepense: true,
      verifier: (r, m) => [
        ...(corps(r).error === 'Lecture du texte de la pièce impossible : code 57014' ? [] : [`refus « ${r.texte.slice(0, 160)} »`]),
        ...(demandes(m).length === 0 ? [] : ['le modèle a été appelé']),
      ],
    },
  },
  // #4 : le dossier redéfinit `logiciels-0` (une restauration, ou une commune créée après lui : la garde de la base le laisse passer).
  categorieDuDossier: {
    nom: 'une catégorie du dossier au code d’une commune : elle l’emporte, dans la question et dans la réponse (edge-categorie-et-change#4)',
    preparer: (m) => {
      piece(m)
      m.base.categories.push({
        id: CATEGORIE_DU_DOSSIER, dossier_id: D, code: 'logiciels-0', libelle: 'Logiciels du dossier', compte_comptable: '651100', poste_2035: 'BH', ordre: 7,
      })
    },
    requete: (s) => requeteDe(s, { personne: 'chef', corps: { pieceId: PIECE } }),
    attendu: {
      statut: 200, depenses: ['modèle'],
      verifier: (r, m) => [
        ...(corps(r).issue === 'retenue' && corps(r).categorieId === CATEGORIE_DU_DOSSIER ? [] : [`réponse ${r.texte}`]),
        ...(demandes(m).length === 1 && demandes(m)[0].includes('Logiciels du dossier') ? [] : ['la catégorie du dossier absente de la question']),
        ...(demandes(m).some((d) => d.includes('Logiciels 0')) ? ['la commune remplacée est partie au modèle'] : []),
      ],
    },
  },
}

beforeAll(() => { prechauffer(sourceDe('proposer-categorie')) })

describe('Filet du 01/01/2027 — proposer-categorie', () => {
  for (const [cle, scenario] of Object.entries(SCENARIOS)) {
    it(`${cle} : ${scenario.nom}`, async () => {
      expect(await jugerScenario(CONTRAT, scenario, contexte)).toEqual([])
    })
  }
})
