import { readdirSync, readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { beforeAll, describe, expect, it } from 'vitest'
import {
  CONTRATS, DEFAUTS_CONNUS, EMISSION_AU_JETON_REFUSE, EMISSION_AU_STATUT_ILLISIBLE, EMISSION_AUX_EVENEMENTS_ILLISIBLES,
  EMISSION_A_L_HISTORIQUE_D_UNE_AUTRE_FORME, EMISSION_D_UNE_SUPERPDP_LENTE, SYNC_AU_JETON_REFUSE, SYNC_D_UNE_PAGE_TROP_LOURDE,
  SYNC_D_UNE_SUPERPDP_LENTE, SYNC_D_UNE_PIECE_REFUSEE, SUPPRESSION_SANS_CONFIRMATION_DU_CHEF, SUPPRESSION_REFUSEE_APRES_LE_CHEF,
  SUPPRESSION_D_UN_CHEF_QUI_SERT_AILLEURS, SUPPRESSION_AVEC_SON_CHEF, SYNC_SANS_REPONSE_DE_LA_BASE, LISTE_D_UNE_PAGE_TROP_LONGUE, RECEPTION_AU_RETRAIT_SANS_EFFET, RECEPTION_D_UNE_PLATEFORME_LENTE, RECEPTION_REFUSEE_PAR_LA_BASE,
  RECEPTION_SANS_LE_NOM_DANS_LA_CLE, RECEPTION_SANS_REPONSE_DE_LA_BASE,
  SCENARIOS_RECEPTION_SOUS_L_AUTEUR, jugerScenario, LECTURES_AU_BORD, LECTURES_AU_PLAFOND, LECTURES_DES_TROIS_SOURCES, LECTURES_HORS_DU_COMPTE,
  LECTURES_ILLISIBLES, LECTURE_EN_PANNE, LECTURE_EN_PANNE_A_LA_DERNIERE, LECTURE_AU_DEBIT, TRACE_EN_PANNE, RELEVE_DE_SUPER_PDP, TYPE_DU_DOCUMENT_DE_SUPER_PDP, DEPOT_NON_ENREGISTRE, LECTURE_INJOIGNABLE, LECTURE_REFUS_DEFINITIF,
  PLAFOND_DES_PAGES_A_LA_RECEPTION, TEXTRACT_AU_DEBIT, LECTURE_DU_DOSSIER_TOMBEE, RECEPTION_AU_BUDGET, LECTURE_ABANDONNEE, LECTURE_ABANDONNEE_A_LA_DERNIERE, LECTURE_TROP_TARD, LECTURE_TROP_TARD_A_LA_DERNIERE, PRISE_NON_ACHEVEE, PRISE_ACHEVEE,
  ETAT_DE_LA_RESERVATION_ILLISIBLE, type ContratFonction, type Contexte,
  PIECE_JOINTE_AU_FLUX, PIECE_JOINTE_ANNONCEE, PIECE_JOINTE_AU_POIDS_MENTEUR, PIECE_JOINTE_A_LA_BORNE, RESEND_SANS_REPONSE,
  RELEVE_OFX_RECU, RELEVE_QIF_RECU, RELEVE_SOUS_SON_NOM_SEUL, RELEVE_SANS_SON_EXTENSION, RELEVE_AU_PLAFOND_DES_LECTURES,
  PASSAGER_PUIS_REJEU, RESEND_404, PASSAGER_A_LA_DERNIERE_TENTATIVE, PASSAGER_SANS_INSTANT, PASSAGER_AVANT_LA_DERNIERE,
  STOCKAGE_PASSAGER, RESERVATION_ILLISIBLE, PIECE_JOINTE_AU_FLUX_COUPE,
  BUDGET_A_LA_DERNIERE, PRISE_A_LA_DERNIERE, RESEND_401, TELECHARGEMENT_403, INSTANT_A_VENIR, DEPOT_SANS_REPONSE, DEPOT_SANS_REPONSE_NON_RETIRE,
  LECTURE_RENDUE_DEMESUREE,
  BCE_MUETTE, BCE_TROP_VOLUMINEUSE, BCE_COUPEE, DATE_IMPOSSIBLE_POUR_LA_BCE, COURS_REFUSE_PAR_LA_BASE, RATTACHEMENT_EN_ANGLAIS,
  RATTACHEMENT_DE_LA_LECTURE_EN_ANGLAIS, SESSION_INVERIFIABLE_A_LA_LECTURE, SESSION_INVERIFIABLE_AU_COURS, CONSOMMATION_NON_NOTEE_DITE,
  RECEPTION_DEPOT_SANS_REPONSE, RECEPTION_DEPOT_SANS_REPONSE_LAISSE, RECEPTION_DEPOT_REFUSE, RECEPTION_ECHEC_SANS_ECRITURE, APPEL_DE_LA_LECTURE_SANS_REPONSE, PAGINATION_AU_DELA_DE_LA_BORNE, INTERROGATION_SOUS_UNE_BORNE_NULLE, LECTURE_PARTIELLE_DE_TEXTRACT, TEXTRACT_EN_ANGLAIS, MODELE_QUI_CITE_LE_DOCUMENT, RETRAIT_DE_S3_REFUSE,
  PRESTATAIRE_EN_ANGLAIS, CLE_QUE_WEBCRYPTO_REFUSE, ACCES_EN_PANNE_EN_ANGLAIS, PAGE_DE_MOUVEMENTS_TROP_VOLUMINEUSE,
  LECTURE_DES_SUPER_ADMINS_EN_PANNE, CABINET_DEJA_PARTI, SUPPRESSION_REFUSEE_EN_ANGLAIS, LOGOS_RESTES_DITS,
} from '../test/contratsFonctions'
import {
  CLE_PUBLIABLE, URL_PROJET, envoisReservesBaissees, muter, prechauffer, receptionsReserveesBaissees, slugsDesFonctions, sourceDe,
} from '../test/fonctionsEdge'

// LES EDGE FUNCTIONS APPELÉES EN HTTP, DANS LA SUITE (ligne 23 de la feuille de route).
//
// Chaque fonction de `supabase/functions/` est chargée depuis sa vraie source par le harnais (`src/test/fonctionsEdge.ts`)
// et jouée contre ses contrats (`src/test/contratsFonctions.ts`) : le préflight du navigateur, les refus sans session ou
// d'un appelant qui n'a pas le droit — et AUCUNE dépense avant eux —, les corps mal formés, les plafonds, la fenêtre
// datée, la signature d'un webhook, ce qui ne doit jamais revenir (un secret, une valeur de pièce dans un journal).
// Sans réseau, sans secret, sans appel facturé : ce que la CI ne pouvait pas faire contre les fonctions DÉPLOYÉES, elle
// le fait ici contre leur source.
//
// Trois couches, comme partout dans ce dépôt :
//   - le garde part de TOUT : chaque dossier de `supabase/functions/` a son contrat, les fonctions que la page appelle
//     se LISENT dans `src/` (et non dans une liste), une exception porte sa raison et son nombre, un plancher dit
//     qu'on n'est pas devenu aveugle ;
//   - chaque scénario se joue, et rend la liste de ses fautes — vide sur la vraie source ;
//   - des défauts PLANTÉS dans la vraie source, en mémoire, prouvent que les juges voient ce qu'ils gardent. La campagne
//     de mutations complète (le rapport de la ligne 23) en joue bien davantage, sur des copies, jamais sur le fichier
//     servi pendant la suite.

/** Les fonctions que la page n'appelle pas, et pourquoi elles n'ont pas de préflight à tenir. */
const HORS_DU_NAVIGATEUR: Record<string, string> = {
  'receive-email': 'webhook de Resend, appelé de serveur à serveur, signé par Svix',
  'evaluer-extraction': 'harnais de mesure, appelé à la main (curl), derrière la seule clé publishable',
}

// ── CE QUE LE SDK DU NAVIGATEUR ENVOIE ───────────────────────────────────────────────────────────────────────────────
// Mesuré, pas recopié : le vrai `@supabase/supabase-js` de l'application appelle une fonction devant un `fetch` qui
// relève ses en-têtes. Un en-tête que le SDK ajouterait demain entre dans le préflight de chaque fonction, et une
// fonction qui ne l'admet pas tombe ici avant de tomber chez le cabinet. Le jeton d'accès est celui d'une page connectée.
// Les en-têtes que le navigateur n'a pas à demander (« CORS-safelisted » : Accept, Accept-Language, Content-Language)
// sont écartés ; Content-Type n'en est pas un ici, il vaut application/json.
const EN_TETES_SURS = new Set(['accept', 'accept-language', 'content-language'])

async function entetesDuSdk(): Promise<string[]> {
  const relevees: Headers[] = []
  const client = createClient(URL_PROJET, CLE_PUBLIABLE, {
    accessToken: async () => 'jeton-de-session-de-la-page',
    global: {
      fetch: async (_entree: RequestInfo | URL, init?: RequestInit) => {
        relevees.push(new Headers(init?.headers))
        return Response.json({ ok: true })
      },
    },
  })
  const { error } = await client.functions.invoke('fonction-du-harnais', { body: { essai: true } })
  expect(error).toBeNull()
  expect(relevees).toHaveLength(1)
  return [...relevees[0].keys()].map((n) => n.toLowerCase()).filter((n) => !EN_TETES_SURS.has(n)).sort()
}

const contexte: Contexte = { entetesDuNavigateur: [] }
beforeAll(async () => {
  contexte.entetesDuNavigateur = await entetesDuSdk()
})

// ── LES FONCTIONS QUE LA PAGE APPELLE, LUES DANS `src/` ──────────────────────────────────────────────────────────────

function sourcesDeLaPage(): { chemin: string; texte: string }[] {
  const racine = new URL('../', import.meta.url)
  const trouves: { chemin: string; texte: string }[] = []
  const parcourir = (dossier: URL, prefixe: string) => {
    for (const entree of readdirSync(dossier, { withFileTypes: true })) {
      if (entree.name === 'test') continue
      const suivant = new URL(`${entree.name}${entree.isDirectory() ? '/' : ''}`, dossier)
      if (entree.isDirectory()) { parcourir(suivant, `${prefixe}${entree.name}/`); continue }
      if (!/\.tsx?$/.test(entree.name) || /\.test\.tsx?$/.test(entree.name)) continue
      trouves.push({ chemin: `${prefixe}${entree.name}`, texte: readFileSync(suivant, 'utf8') })
    }
  }
  parcourir(racine, 'src/')
  return trouves
}

/** Retire les lignes entièrement en commentaire : ce dépôt cite ses appels dans ses explications. */
const sansCommentaires = (texte: string) =>
  texte.split('\n').map((l) => (/^\s*(\/\/|\*|\/\*)/.test(l) ? '' : l)).join('\n')

/**
 * Le nom de chaque fonction qu'un `functions.invoke` appelle — un type générique entre chevrons, des retours à la ligne,
 * rien ne l'arrête. Une forme qu'il ne sait pas lire (un nom dans une variable) est une FAUTE, pas un saut.
 */
function appelsDeFonctions(texte: string): { noms: string[]; illisibles: number } {
  const code = sansCommentaires(texte)
  const noms: string[] = []
  let illisibles = 0
  for (const m of code.matchAll(/functions\s*\.\s*invoke\b/g)) {
    let i = m.index + m[0].length
    const blanc = () => { while (/\s/.test(code[i] ?? '')) i++ }
    blanc()
    if (code[i] === '<') {
      let profondeur = 0
      for (; i < code.length; i++) {
        if (code[i] === '=' && code[i + 1] === '>') { i++; continue }
        if (code[i] === '<') profondeur++
        if (code[i] === '>' && --profondeur === 0) { i++; break }
      }
      blanc()
    }
    const appel = /^\(\s*(['"`])([a-z0-9-]+)\1/.exec(code.slice(i))
    if (appel) noms.push(appel[2])
    else illisibles++
  }
  for (const m of code.matchAll(/functions\/v1\/([a-z0-9-]+)/g)) noms.push(m[1])
  return { noms, illisibles }
}

describe('le harnais part de TOUTES les fonctions', () => {
  const slugs = slugsDesFonctions()

  it('chaque dossier de supabase/functions a son contrat, et aucun contrat ne vise une fonction disparue', () => {
    expect(CONTRATS.map((c) => c.slug).sort()).toEqual(slugs)
    // Le plancher : seize fonctions, plus de trois cents scénarios. « Zéro faute » n'a de sens que s'il en reste à voir.
    expect(slugs.length).toBeGreaterThanOrEqual(16)
    expect(CONTRATS.reduce((n, c) => n + c.scenarios.length, 0)).toBeGreaterThanOrEqual(300)
  })

  it('les fonctions que la page appelle se lisent dans src/, et ce sont celles qui tiennent un préflight', () => {
    const sources = sourcesDeLaPage()
    const lus = sources.map((f) => ({ chemin: f.chemin, ...appelsDeFonctions(f.texte) }))
    expect(lus.filter((l) => l.illisibles > 0).map((l) => l.chemin), 'un appel dont le nom ne se lit pas').toEqual([])
    const appelees = new Set(lus.flatMap((l) => l.noms))
    // Le plancher du balayage : il voit la page appeler des fonctions, sinon « aucune » ne voudrait rien dire.
    expect(appelees.size).toBeGreaterThanOrEqual(14)
    for (const nom of appelees) expect(slugs, `la page appelle « ${nom} », qui n'existe pas`).toContain(nom)
    expect(CONTRATS.filter((c) => c.navigateur).map((c) => c.slug).sort()).toEqual([...appelees].sort())
    // Les autres sont nommées, avec leur raison : deux, au nombre près.
    expect(CONTRATS.filter((c) => !c.navigateur).map((c) => c.slug).sort()).toEqual(Object.keys(HORS_DU_NAVIGATEUR).sort())
    expect(Object.keys(HORS_DU_NAVIGATEUR)).toHaveLength(2)
  })

  it('le balayage voit un appel caché dans un générique multi-ligne, et refuse un nom qu’il ne sait pas lire — défauts plantés', () => {
    expect(appelsDeFonctions("await supabase.functions.invoke<{\n  a?: () => void\n}>('agent-comptable', { body })").noms).toEqual(['agent-comptable'])
    expect(appelsDeFonctions("supabase.functions.invoke<T>(\n  'plateforme-agreee',\n  { body })").noms).toEqual(['plateforme-agreee'])
    expect(appelsDeFonctions('supabase.functions.invoke(nomDeLaFonction, { body })').illisibles).toBe(1)
    expect(appelsDeFonctions("// supabase.functions.invoke('citee-en-commentaire')").noms).toEqual([])
  })

  it('le SDK du navigateur envoie au moins ses quatre en-têtes, et chacun passe par le préflight', () => {
    expect(contexte.entetesDuNavigateur).toEqual(expect.arrayContaining(['apikey', 'authorization', 'content-type', 'x-client-info']))
  })

  it.each(CONTRATS.map((c) => [c.slug, c] as const))('%s : un contrat qui couvre les quatre portes', (_slug, contrat: ContratFonction) => {
    const noms = contrat.scenarios.map((s) => s.nom)
    expect(new Set(noms).size, 'deux scénarios du même nom').toBe(noms.length)
    // Le préflight, pour une fonction de la page.
    if (contrat.navigateur) expect(noms).toContain('le préflight du navigateur passe, sans rien demander à personne')
    // Un refus sans les droits, sans aucune dépense.
    expect(contrat.scenarios.some((s) => s.attendu.aucuneDepense && [401, 403, 404, 405].includes(s.attendu.statut) && !s.defautConnu)).toBe(true)
    // Le chemin admis, qui dépense : le garde symétrique — sans lui, une fonction qui refuse tout passerait.
    expect(contrat.scenarios.some((s) => s.attendu.statut === 200)).toBe(true)
    // La batterie des corps mal formés, pour une fonction qui lit du JSON.
    const json = !['extract-piece', 'receive-email'].includes(contrat.slug)
    expect(noms.filter((n) => n.startsWith('corps mal formé')).length).toBe(json ? 7 : 0)
    expect(contrat.porte.length).toBeGreaterThan(20)
  })

  it('les défauts connus sont comptés, au nombre près — un de plus est une rechute, un de moins une raison morte', () => {
    const comptes: Record<string, number> = {}
    for (const c of CONTRATS) for (const s of c.scenarios) if (s.defautConnu) comptes[s.defautConnu] = (comptes[s.defautConnu] ?? 0) + 1
    expect(comptes).toEqual(Object.fromEntries(Object.entries(DEFAUTS_CONNUS).map(([cle, d]) => [cle, d.nombre])))
  })
})

// EDGE-Q2 (A), en production depuis le 03/12/2026 : la réservation levée, un rejeu de receive-email ne refait plus rien (éprouvé
// dans edgeLecturesDirectesEtReceptions.test.ts). Les scénarios de rejeu de son contrat (`dejaRecue`) gardent ce que la fonction
// d'hier tenait seule — la clé d'idempotence des pièces jointes écartées, filet de la réservation — et se jouent donc sur la
// source dont la constante est baissée en mémoire, tant que ce code existe.
const sourceDuScenario = (slug: string, scenario: { dejaRecue?: unknown }): string =>
  slug === 'receive-email' && scenario.dejaRecue ? receptionsReserveesBaissees(sourceDe(slug)) : sourceDe(slug)

describe.each(CONTRATS.map((c) => [c.slug, c] as const))('%s — contrats HTTP', (slug, contrat: ContratFonction) => {
  // Le compilateur se paie ici, une fois par fonction, pas dans le premier scénario.
  beforeAll(() => {
    for (const s of [slug, ...(contrat.voisines ?? [])]) prechauffer(sourceDe(s))
    if (contrat.scenarios.some((s) => sourceDuScenario(slug, s) !== sourceDe(slug))) prechauffer(receptionsReserveesBaissees(sourceDe(slug)))
  })
  it.each(contrat.scenarios.map((s) => [s.nom, s] as const))('%s', async (_nom, scenario) => {
    expect(await jugerScenario(contrat, scenario, contexte, sourceDuScenario(slug, scenario))).toEqual([])
  })
})

// ── DES DÉFAUTS PLANTÉS DANS LA VRAIE SOURCE, EN MÉMOIRE ─────────────────────────────────────────────────────────────
// Un juge qui rend « aucune faute » sur la vraie source n'a rien prouvé tant qu'on ne l'a pas vu en rendre une : chaque
// défaut ci-dessous est la forme exacte d'une régression que ce dépôt craint, posée dans la source servie (une copie en
// mémoire), et le scénario nommé doit la voir. Une ancre introuvable fait échouer le test : la mutation est à
// réécrire, pas à oublier.

interface DefautPlante {
  slug: string
  quoi: string
  remplacements: [string, string][]
  scenario: string
  /** La source où planter le défaut, tirée de la source servie : l'état d'avant d'une constante levée, quand le défaut ne vit que
   *  dans sa branche (son code existe encore, son état d'avant reste éprouvé). Absente, la source servie. */
  source?: (servie: string) => string
}

// La fin de la sélection du brouillon de `lister_ecritures` sous `COMPTES_BANCAIRES_PREVUS` LEVÉ (MCB5g en production, 27/11/2026) :
// la source de l'ouverture éclatée et le 512 de son compte. Les défauts plantés dans cette sélection s'ancrent sur la branche
// que l'assistant joue — ancrés sur celle du drapeau baissé, ils passaient inaperçus. Depuis le 29/12/2026 (la n° 69 en production,
// `SOLDE_D_OUVERTURE_PREVU` levé), la branche jouée finit aussi par la source du solde d'ouverture d'un compte ajouté.
const FIN_DE_LA_SELECTION_DES_ECRITURES = ', ouverture_compte_bancaire_id, comptes_bancaires!ecritures_brouillon_ouverture_compte_bancaire(compte), compte_bancaire_ajoute_id"'

const DEFAUTS_PLANTES: DefautPlante[] = [
  {
    slug: 'extract-piece', quoi: 'le contrôle de l’appelant court-circuité',
    remplacements: [['    const autorise = await appelantAutorise(', '    const autorise = true || await appelantAutorise(']],
    scenario: 'un compte inscrit seul (l’inscription publique) : 401, corps non lu, rien de dépensé',
  },
  {
    slug: 'extract-piece', quoi: 'le corps lu avant le contrôle',
    remplacements: [
      ['    const fileBytes = await corpsSousSaBorne(req, TAILLE_MAX_LECTURE)\n', ''],
      ['    const cleSecrete = cleSupabase("SUPABASE_SECRET_KEYS", Deno.env.get("SUPABASE_SECRET_KEYS"))\n',
        '    const fileBytes = await corpsSousSaBorne(req, TAILLE_MAX_LECTURE)\n    const cleSecrete = cleSupabase("SUPABASE_SECRET_KEYS", Deno.env.get("SUPABASE_SECRET_KEYS"))\n'],
    ],
    scenario: 'sans en-tête ni clé : 401, corps non lu, le service d’authentification pas même interrogé',
  },
  // LE CORPS LU SOUS SA BORNE (relecture adverse de sécurité des Edge Functions, 27/11/2026) : l'en-tête qui annonce un corps trop
  // gros ignoré ; le flux lu sans borne ; le corps lu en entier avant la borne, comme hier ; le refus rendu en 400.
  {
    slug: 'extract-piece', quoi: 'le Content-Length qui annonce plus que la borne ignoré',
    remplacements: [['  if (/^\\d+$/.test(annonce) && Number(annonce) > borne) return null\n', '']],
    scenario: 'un Content-Length qui annonce plus de 10 Mo : 413, corps non lu, avant AWS',
  },
  // RELECTURE ADVERSE DU 12/12/2026 : la pagination de Textract qui ne regarde plus l'heure ; un format illisible compté et lu.
  {
    slug: 'extract-piece', quoi: 'la pagination qui ne regarde plus l’heure',
    remplacements: [['    if (finLecture - maintenant() < RESTE_MINIMAL_D_UNE_INTERROGATION_MS) throw new Error(LECTURE_TROP_LONGUE_EN_PAGINANT)\n', '']],
    scenario: PAGINATION_AU_DELA_DE_LA_BORNE,
  },
  // edge-receive-email-1901#1 (relecture adverse du 01/01/2027) : la trace d'une pièce jointe écartée en panne passagère, prise
  // pour écrite — la réservation achevée, 200, la pièce jointe perdue sans trace ; ou toute panne prise pour un refus définitif.
  {
    slug: 'receive-email', quoi: 'la trace en panne passagère prise pour écrite',
    remplacements: [['    if (issue === "passagere" && !derniere) echecsPassagers.add(pieceJointeId)\n', '']] as [string, string][],
    scenario: `${TRACE_EN_PANNE} — hors format`,
  },
  {
    slug: 'receive-email', quoi: 'la trace en panne passagère prise pour un refus définitif',
    remplacements: [['    if (error) issue = refusPassagerDeLaBase(error) ? "passagere" : "refusee"\n', '    if (error) issue = "refusee"\n']] as [string, string][],
    scenario: `${TRACE_EN_PANNE} — un dépôt échoué`,
  },
  // edge-extract-piece-1701#2 (relecture adverse du 01/01/2027) : PARTIAL_SUCCESS attendu jusqu'à la borne.
  {
    slug: 'extract-piece', quoi: 'le travail Textract en PARTIAL_SUCCESS attendu jusqu’à la borne',
    remplacements: [[' || page.JobStatus === "FAILED" || page.JobStatus === "PARTIAL_SUCCESS") break\n', ' || page.JobStatus === "FAILED") break\n']] as [string, string][],
    scenario: LECTURE_PARTIELLE_DE_TEXTRACT,
  },
  // diff-36#2 (relecture adverse du 01/01/2027) : l'état du travail Textract interrogé sous une borne nulle.
  {
    slug: 'extract-piece', quoi: 'l’état du travail Textract interrogé sous une borne nulle',
    remplacements: [['      if (finLecture - Date.now() < RESTE_MINIMAL_D_UNE_INTERROGATION_MS) break\n', '']],
    scenario: INTERROGATION_SOUS_UNE_BORNE_NULLE,
  },
  {
    slug: 'extract-piece', quoi: 'un format que Textract ne lit pas, envoyé quand même',
    remplacements: [['    if (!formatLisibleParTextract(fileBytes)) {', '    if (false && !formatLisibleParTextract(fileBytes)) {']],
    scenario: 'un corps qui n’est ni PDF, ni JPEG, ni PNG, ni TIFF : 415 en français, avant le plafond et avant AWS',
  },
  {
    slug: 'extract-piece', quoi: 'le format jugé après le plafond des lectures',
    remplacements: [
      ['    // Un format que Textract ne lit pas (`formatLisibleParTextract`) : 415, avant le plafond et avant tout client AWS.\n    if (!formatLisibleParTextract(fileBytes)) {\n      return json({ error: REFUS_FORMAT_ILLISIBLE }, 415)\n    }\n', ''],
      ['    // UNE SEULE région pour les trois clients AWS', '    if (!formatLisibleParTextract(fileBytes)) {\n      return json({ error: REFUS_FORMAT_ILLISIBLE }, 415)\n    }\n\n    // UNE SEULE région pour les trois clients AWS'],
    ],
    scenario: 'un corps qui n’est ni PDF, ni JPEG, ni PNG, ni TIFF : 415 en français, avant le plafond et avant AWS',
  },
  {
    slug: 'extract-piece', quoi: 'le flux lu sans borne',
    remplacements: [['    if (total > borne) {', '    if (total < 0) {']],
    scenario: 'un flux de 64 Mo sans Content-Length : abandonné à la borne, 413, avant AWS',
  },
  {
    slug: 'extract-piece', quoi: 'le corps lu en entier avant la borne, comme hier',
    remplacements: [[
      '    const fileBytes = await corpsSousSaBorne(req, TAILLE_MAX_LECTURE)\n',
      '    const lu = new Uint8Array(await req.arrayBuffer())\n    const fileBytes = lu.byteLength > TAILLE_MAX_LECTURE ? null : lu\n',
    ]],
    scenario: 'un Content-Length qui ment (1 octet annoncé, 64 Mo envoyés) : abandonné à la borne, 413, avant AWS',
  },
  {
    slug: 'extract-piece', quoi: 'le corps trop gros refusé en 400',
    remplacements: [['      return json({ error: REFUS_TROP_VOLUMINEUX }, 413)', '      return json({ error: REFUS_TROP_VOLUMINEUX }, 400)']],
    scenario: 'plus de 10 Mo : refusé avant AWS (413)',
  },
  {
    slug: 'extract-piece', quoi: 'le JSON illisible du modèle à nouveau cité au journal',
    remplacements: [[
      '    let citations: unknown = null\n    try {\n      citations = json ? JSON.parse(json) : null\n    } catch {\n      citations = null\n    }\n',
      '    const citations: unknown = json ? JSON.parse(json) : null\n',
    ], [
      // Le `catch` de la citation ne journalise plus que le nom de l'erreur (relecture du 12/12/2026) : seconde barrière, tombée aussi.
      "    console.error(`[extract-piece] citation des champs — le modèle n'a pas répondu (${nom})`)\n",
      '    console.error("[extract-piece] citation des champs", err)\n',
    ]],
    scenario: 'le modèle rend un JSON illisible : rien du document ne part au journal',
  },
  // RELECTURE ADVERSE DU 12/12/2026 : un champ d'une autre forme qu'un texte, rendu tel quel à la vérification, qui la faisait
  // lever et perdre toutes les citations du document ; l'appel au modèle de proposer-categorie sans son délai.
  {
    slug: 'extract-piece', quoi: 'une citation d’une autre forme rendue à la vérification, qui perd toutes les autres',
    remplacements: [['    const verifiees = verifierCitations(enTexte, texte)\n', '    const verifiees = verifierCitations(citations, texte)\n']],
    scenario: 'le modèle rend un montant en nombre et une date en tableau : ces deux champs écartés, les autres citations gardées',
  },
  // RELECTURE ADVERSE D'EXTRACT-PIECE (12/12/2026) : le message de la base, d'AWS ou du modèle de nouveau rendu ou journalisé.
  {
    slug: 'extract-piece', quoi: 'le rattachement illisible rendu sous le message de la base',
    remplacements: [["    throw new Error(`Rattachement de l'appelant invérifiable (code ${code}).`)\n", "    throw new Error(`Rattachement de l'appelant invérifiable : ${(erreur as { message?: unknown }).message}`)\n"]],
    scenario: RATTACHEMENT_DE_LA_LECTURE_EN_ANGLAIS,
  },
  {
    slug: 'extract-piece', quoi: 'le message d’AWS rendu à l’écran',
    remplacements: [['      err instanceof ErreurDeLaLecture || message', '      err instanceof Error || message']],
    scenario: TEXTRACT_EN_ANGLAIS,
  },
  {
    slug: 'extract-piece', quoi: 'l’erreur entière de nouveau journalisée',
    remplacements: [['    console.error(`[extract-piece] lecture interrompue (${nom})`)\n', '    console.error(`[extract-piece] lecture interrompue (${nom})`, err)\n']],
    scenario: TEXTRACT_EN_ANGLAIS,
  },
  {
    slug: 'extract-piece', quoi: 'le message du modèle rendu à la citation perdue',
    remplacements: [["    return { ...vide, erreur: `le modèle de citation n'a pas répondu (${nom})` }", "    return { ...vide, erreur: `le modèle de citation n'a pas répondu (${(err as Error).message})` }"]],
    scenario: MODELE_QUI_CITE_LE_DOCUMENT,
  },
  {
    slug: 'extract-piece', quoi: 'le retrait de S3 journalisé avec son erreur entière',
    remplacements: [['.catch((e) => console.error(`[extract-piece] retrait du fichier temporaire de S3 échoué (${nomDeLErreur(e)})`))', '.catch((e) => console.error("Suppression S3 tmp échouée:", e))']],
    scenario: RETRAIT_DE_S3_REFUSE,
  },
  {
    slug: 'proposer-categorie', quoi: 'l’appel au modèle sans son délai',
    remplacements: [['      }, { signal: abandon.signal })\n', '      })\n']],
    scenario: 'le modèle ne répond pas : l’appel est abandonné à son délai, 504 en français, rien de proposé',
  },
  {
    slug: 'create-cabinet', quoi: 'le refus rendu en 200',
    remplacements: [['return json({ error: "Réservé aux super-admins." }, 403)', 'return json({ error: "Réservé aux super-admins." }, 200)']],
    scenario: 'chef : refusé (403), et rien ne part',
  },
  {
    slug: 'agent-comptable', quoi: 'le plafond de blocage oublié',
    remplacements: [['  if (plafond.bloque) {', '  if (false) {']],
    scenario: 'le plafond de blocage atteint : 402, et pas un appel au modèle',
  },
  // CE QUE L'ÉCRAN REÇOIT DE L'ASSISTANT (relecture adverse du 12/12/2026) : la catégorie anglaise d'un refus du modèle, le texte
  // d'une erreur de Bedrock, la question dite gratuite après un appel parti, le fil qui commence par une réponse (400 de l'API).
  {
    slug: 'agent-comptable', quoi: 'la catégorie du refus de nouveau rendue à l’écran',
    remplacements: [['cette question. ${consommationNotee ? CONSOMMATION_DEJA_COMPTEE : REFUS_CONSOMMATION_NON_NOTEE}` }, 502)', 'cette question (catégorie : ${String(response.stop_details?.category)}). ${consommationNotee ? CONSOMMATION_DEJA_COMPTEE : REFUS_CONSOMMATION_NON_NOTEE}` }, 502)']],
    scenario: 'le modèle refuse de répondre : 502 qui le dit, sans la catégorie ni l’explication du service, la question dite comptée',
  },
  {
    slug: 'agent-comptable', quoi: 'le texte de Bedrock de nouveau rendu à l’écran',
    remplacements: [['`Le service du modèle a refusé ou interrompu la réponse : réessayez dans un instant.${suite}`', '`Erreur du modèle : ${String((err as { message?: unknown }).message)}${suite}`']],
    scenario: 'Bedrock refuse avant le modèle (429, ThrottlingException) : 502 en français, sans le texte du service, rien de dit compté (ASSIST-Q1)',
  },
  {
    slug: 'agent-comptable', quoi: 'la question dite gratuite après un appel parti',
    remplacements: [['    const dejaComptee = appelsRendus > 0 || (appelEnVol !== null && !refuseAvantLeModele(err))\n', '    const dejaComptee = false\n']],
    scenario: 'la connexion perdue après l’envoi (TypeError: fetch failed) : 500 en français, sans le texte du service, la question dite comptée au plafond (ASSIST-Q1)',
  },
  {
    slug: 'agent-comptable', quoi: 'la question dite comptée sur un refus d’avant le modèle',
    remplacements: [['    const dejaComptee = appelsRendus > 0 || (appelEnVol !== null && !refuseAvantLeModele(err))\n', '    const dejaComptee = appelsRendus > 0 || appelEnVol !== null\n']],
    scenario: 'Bedrock refuse avant le modèle (429, ThrottlingException) : 502 en français, sans le texte du service, rien de dit compté (ASSIST-Q1)',
  },
  {
    slug: 'agent-comptable', quoi: 'le fil qui commence par une réponse de nouveau envoyé au modèle',
    remplacements: [['  return premiereQuestion === -1 ? [] : pleins.slice(premiereQuestion)\n', '  return pleins\n']],
    scenario: 'un fil forgé par le navigateur n’arrive au modèle qu’en tours « user » / « assistant » de texte',
  },
  // LA GARDE PROVISOIRE DES VENTES FACTURÉES (VF9a) : jamais posée, posée sur tout dossier, ouverte sur un réglage
  // illisible, la date prise à Greenwich ou inventée, un outil qui l'oublie, un avertissement d'aujourd'hui écrasé. Depuis
  // VF9c, la garde ne vaut plus que pour un réglage illisible : ce qui la jugeait sur un dossier basculé se juge sur un
  // réglage absent de la ligne, et ce qui oublie la bascule, sur ce que chaque outil dit des ventes facturées. Et VF9c :
  // les trois clés, la panne de la fonction, le client d'une facture, le refus sur un dossier basculé, la balance.
  ...((): DefautPlante[] => {
    const slug = 'agent-comptable'
    const bascule = 'un dossier basculé : chaque outil dit ses ventes facturées — resume_dossier sa bascule, sa date (le jour de Paris) et ses comptes, lister_comptes les ventes pas écrites à jour, lister_pieces l’exemplaire par son numéro, lister_ecritures la source de chaque ligne, points_a_traiter trois clés de plus — et la consigne son paragraphe'
    const client = 'un dossier basculé : le client d’une facture n’atteint jamais le modèle — ni lu, ni par le libellé d’une écriture de vente facturée, ni par l’exemplaire d’une facture source'
    const panne = 'un dossier basculé, la fonction des ventes facturées en panne : sa clé dit « indisponible », sous son nom, les autres répondent, et la balance le dit'
    const inchange = 'un dossier qui n’a pas basculé : les réponses d’aujourd’hui, inchangées, et la consigne sans la ligne'
    const absente = 'la source des ventes absente de la ligne du dossier : la garde s’applique, côté fermé, et dit qu’elle n’a pas pu être lue'
    const enTexte = 'la source des ventes ni vraie ni fausse (« false » en texte) : la garde s’applique, côté fermé, et dit qu’elle n’a pas pu être lue'
    const sansDate = 'un dossier basculé dont la date ne se lit pas : ses ventes se lisent, et la phrase dit la date illisible'
    const garde = '  const ventes = gardeDesVentes(dossierRow.ventes_par_les_factures, dossierRow.ventes_par_les_factures_depuis)\n'
    const ouverte = '  if (reglage === false) return null\n'
    const jour = '  const jour = instant && !Number.isNaN(instant.getTime()) ? jourAParis(instant) : null\n'
    const refus = '    if (ventes?.reglage === null) {\n      return { erreur: `${ventes.constat}.'
    return [
      { slug, quoi: 'la garde jamais posée', remplacements: [[garde, garde.replace('= gardeDesVentes(', '= null && gardeDesVentes(')]], scenario: bascule },
      { slug, quoi: 'la garde posée sur tout dossier', remplacements: [[ouverte, '  if (reglage === "faux") return null\n']], scenario: inchange },
      { slug, quoi: 'un réglage absent lu comme faux', remplacements: [[ouverte, '  if (reglage !== true) return null\n']], scenario: absente },
      { slug, quoi: 'un réglage en texte lu comme le texte le dit', remplacements: [[ouverte, '  if (reglage === false || reglage === "false") return null\n']], scenario: enTexte },
      { slug, quoi: 'le jour de la bascule pris à Greenwich', remplacements: [[jour, jour.replace('jourAParis(instant)', '(depuis as string).slice(0, 10)')]], scenario: bascule },
      { slug, quoi: 'une date absente lue comme un instant', remplacements: [['  const instant = typeof depuis === "string" ? new Date(depuis) : null\n', '  const instant = new Date(depuis as string)\n']], scenario: sansDate },
      { slug, quoi: 'resume_dossier tait la bascule', remplacements: [['    if (!ventes) return resume\n', '    return resume\n']], scenario: bascule },
      { slug, quoi: 'points_a_traiter répond sur une source des ventes illisible', remplacements: [[refus, refus.replace('if (ventes?.reglage === null) {', 'if (false) {')]], scenario: absente },
      { slug, quoi: 'lister_comptes sans la garde', remplacements: [[' periode),\n      ventes,\n', ' periode),\n      null,\n']], scenario: absente },
      { slug, quoi: 'lister_pieces sans la garde', remplacements: [['      resultatListe(avecCategorie, count, "pieces"),\n      ventes,\n', '      resultatListe(avecCategorie, count, "pieces"),\n      null,\n']], scenario: absente },
      {
        slug, quoi: 'l’avertissement d’aujourd’hui écrasé par celui de la garde',
        remplacements: [['avertissement: typeof resultat.avertissement === "string" ? `${resultat.avertissement} ${phrase}` : phrase', 'avertissement: phrase']],
        scenario: absente,
      },
      { slug, quoi: 'la ligne de la consigne pour tout dossier', remplacements: [['      : ""\n  // L\'application est multi-cabinets', '      : "\\n- Ce dossier compte ses ventes par ses factures."\n  // L\'application est multi-cabinets']], scenario: inchange },
      { slug, quoi: 'la consigne sans sa ligne', remplacements: [['a figé.${repereVentes}\n', 'a figé.\n']], scenario: bascule },
      // VF9c.
      { slug, quoi: 'le refus de VF9a sur un dossier basculé', remplacements: [[refus, refus.replace('if (ventes?.reglage === null) {', 'if (ventes) {')]], scenario: bascule },
      { slug, quoi: 'points_a_traiter sans les trois clés des ventes facturées', remplacements: [['      ...(releve && enDefaut ? clesDesVentesFacturees(releve, enDefaut) : {}),\n', '']], scenario: bascule },
      {
        slug, quoi: 'la panne de la fonction des ventes facturées dite zéro',
        remplacements: [['"motif" in enDefaut ? `indisponible : ${enDefaut.motif}` : ventesFactureesEnDefaut(enDefaut.lues)', '"motif" in enDefaut ? 0 : ventesFactureesEnDefaut(enDefaut.lues)']],
        scenario: panne,
      },
      { slug, quoi: 'lister_comptes sans les ventes facturées en défaut', remplacements: [['      return phrase === null ? balance : joindreAvertissement(balance, phrase)\n', '      return balance\n']], scenario: bascule },
      // A8C5B : resume_dossier devant les factures reprises.
      ...((): DefautPlante[] => {
        const reprises = 'un dossier basculé qui a repris des factures : resume_dossier compte la facture et l’avoir repris parmi ses sources, l’encaissement d’une reprise, et à part la pièce validée qu’une reprise cite par un lien actif'
        const liensRefuses = 'un dossier basculé qui a repris des factures, les liens de ses reprises refusés : resume_dossier se ferme, jamais un zéro deviné'
        const sources = (type: string) => `.in("statut", ["validee", "importee"]).eq("source_de_la_vente", true).eq("type", "${type}"),\n`
        const lien = '.eq("dossier_id", dossierId).is("retire_le", null).eq("pieces.dossier_id", dossierId).eq("pieces.statut", "validee")\n'
        const refus = '        if (c7.error || typeof c7.count !== "number") {\n'
        return [
          { slug, quoi: 'factures_sources sans les reprises', remplacements: [[sources('facture'), sources('facture').replace('.in("statut", ["validee", "importee"])', '.eq("statut", "validee")')]], scenario: reprises },
          { slug, quoi: 'avoirs_sources sans les avoirs repris', remplacements: [[sources('avoir'), sources('avoir').replace('.in("statut", ["validee", "importee"])', '.eq("statut", "validee")')]], scenario: reprises },
          { slug, quoi: 'les sources comptées sans leur marque', remplacements: [[sources('facture'), sources('facture').replace('.eq("source_de_la_vente", true)', '')]], scenario: bascule },
          { slug, quoi: 'la pièce citée comptée par un lien retiré', remplacements: [[lien, lien.replace('.is("retire_le", null)', '')]], scenario: reprises },
          { slug, quoi: 'la pièce citée comptée à valider', remplacements: [[lien, lien.replace('.eq("pieces.statut", "validee")', '')]], scenario: reprises },
          { slug, quoi: 'les liens lus par la clé du service', remplacements: [['await ctx.appelant.from("pieces_des_factures_reprises")', 'await admin.from("pieces_des_factures_reprises")']], scenario: reprises },
          { slug, quoi: 'les liens refusés dits zéro', remplacements: [[refus, '        if (false) {\n']], scenario: liensRefuses },
        ]
      })(),
      // Réancré à VF9CQ1 : le libellé d'une vente facturée se recompose dans le seul passage (bloc PIÈCES DE VENTE).
      {
        slug, quoi: 'lister_ecritures rend le libellé d’une vente facturée tel que le brouillon le porte',
        remplacements: [['libelle: f ? `${f.type === "avoir" ? "Avoir" : "Facture"} ${numero(f)}` : null, source', 'libelle: libelleDuBrouillon(ligne), source']],
        scenario: client,
      },
      // Réancré à VF9C-Q1 : l'exemplaire d'une facture source, une pièce de vente, perd son tiers et son fichier au seul
      // passage vers le modèle (bloc PIÈCES DE VENTE), et non plus dans sa propre branche de `lister_pieces`.
      {
        slug, quoi: 'l’exemplaire d’une facture source rendu avec son tiers',
        remplacements: [['    const lues = ((data ?? []) as Record<string, unknown>[]).map(({ id, ...piece }) => pieceVueParLeModele(pieceMarquee(piece, id, payees), sante))\n', '    const lues = ((data ?? []) as Record<string, unknown>[])\n']],
        scenario: client,
      },
      // VF9C-Q1 : le client d'une pièce de vente — son tiers, son fichier, le libellé de ses écritures — au modèle, par l'un
      // ou l'autre outil, sur un dossier qui n'a pas basculé, basculé, ou dont la source des ventes ne se lit pas ; la règle
      // qui vise trop large (l'achat) ; le nom recomposé faux ; la consigne sans sa phrase ; le filtre par tiers oublié.
      ...((): DefautPlante[] => {
        const nonBascule = 'un dossier qui n’a pas basculé, en trésorerie : le client d’une pièce de vente n’atteint jamais le modèle — ni son tiers, ni son fichier, ni le libellé de ses écritures —, elle se nomme par sa date et son montant, sous chaque filtre et dans chaque clé qui la compte, et le fournisseur d’une pièce d’achat, lui, l’atteint (VF9C-Q1)'
        const basculeVente = 'un dossier basculé : le client d’une pièce de vente libre n’atteint pas le modèle, ni celui d’une facture, et sa ligne dit sa source (VF9C-Q1)'
        const illisibleVente = 'une source des ventes illisible : le client d’une pièce de vente n’atteint pas le modèle (VF9C-Q1)'
        const types = 'const TYPES_DONT_LE_TIERS_SE_DIT: readonly string[] = ["achat", "note_frais", "autre"]\n'
        // Réancrés à VF9CQ1 : une seule sélection pour tout dossier, la pièce et le mouvement de chaque ligne embarqués ; le
        // passage reçoit ce que le dossier sait de ses ventes, et l'outil n'a plus qu'un retour. Réancrés à VF9CQ1B : le
        // mouvement embarqué porte aussi son classement et ses lignes. Le filtre par tiers réancré à SECU5-Q1 : le motif échappé.
        const lignes = '    const lignes = ((data ?? []) as Record<string, unknown>[]).map((ligne) => ecritureVueParLeModele(ligneMarquee(ligne, payees), nommees, sante))\n'
        const mouvement = 'lignes_bancaires(date, montant, encaissements_de_factures, ecritures_brouillon(compte, facture_id, encaissement_id))'
        const embarquee = `, pieces(type_piece, date_piece, montant_ttc), ${mouvement}${FIN_DE_LA_SELECTION_DES_ECRITURES}`
        return [
          { slug, quoi: 'lister_pieces sans le passage vers le modèle', remplacements: [['    const lues = ((data ?? []) as Record<string, unknown>[]).map(({ id, ...piece }) => pieceVueParLeModele(pieceMarquee(piece, id, payees), sante))\n', '    const lues = ((data ?? []) as Record<string, unknown>[])\n']], scenario: nonBascule },
          { slug, quoi: 'lister_ecritures sans le passage vers le modèle', remplacements: [[lignes, lignes.replace('.map((ligne) => ecritureVueParLeModele(ligneMarquee(ligne, payees), nommees, sante))', '')]], scenario: nonBascule },
          {
            slug, quoi: 'lister_ecritures lue sans la pièce de chaque ligne, sur un dossier qui n’a pas basculé',
            remplacements: [[embarquee, `, ${mouvement}${FIN_DE_LA_SELECTION_DES_ECRITURES}`]], scenario: nonBascule,
          },
          {
            slug, quoi: 'lister_ecritures lue sans la pièce de chaque ligne, sur un dossier basculé',
            remplacements: [[embarquee, `, ${mouvement}${FIN_DE_LA_SELECTION_DES_ECRITURES}`]], scenario: basculeVente,
          },
          {
            slug, quoi: 'lister_ecritures, dossier basculé, ses lignes prises avant le passage',
            remplacements: [['    return resultatListe(lignes, count, "ecritures")\n', '    return resultatListe(nommees ? data : lignes, count, "ecritures")\n']], scenario: illisibleVente,
          },
          { slug, quoi: 'la vente prise pour un type qui dit son tiers', remplacements: [[types, types.replace('"autre"]', '"autre", "vente"]')]], scenario: nonBascule },
          { slug, quoi: 'l’achat pris pour une vente : la règle vise trop large', remplacements: [[types, types.replace('["achat", ', '[')]], scenario: nonBascule },
          {
            slug, quoi: 'la ligne d’une pièce de vente sous le libellé du brouillon',
            remplacements: [['  if (lue.type_piece === "vente") return nomDUnePieceDeVente(nommee)\n', '  if (lue.type_piece === "vente") return libelleDuBrouillon(ligne) ?? nomDUnePieceDeVente(nommee)\n']], scenario: nonBascule,
          },
          {
            slug, quoi: 'la date d’une pièce de vente telle que la base l’écrit',
            remplacements: [['    ? `du ${piece.date_piece.slice(8, 10)}/${piece.date_piece.slice(5, 7)}/${piece.date_piece.slice(0, 4)}`\n', '    ? `du ${piece.date_piece}`\n']], scenario: nonBascule,
          },
          { slug, quoi: 'la consigne sans la phrase des pièces de vente', remplacements: [['\n- Une PIÈCE DE VENTE (type_piece « vente ») se nomme par sa date et son montant', '\n- Une pièce de vente se nomme comme on veut']], scenario: nonBascule },
          { slug, quoi: 'le filtre par tiers oublié', remplacements: [['      q = q.ilike("tiers", motif)\n', '']], scenario: nonBascule },
        ]
      })(),
      // VF9CQ1 : qui a payé un crédit, ou le libellé d'une ligne rattachée à rien, au modèle — par la règle du crédit, du sens,
      // de la ligne rattachée à rien, du côté fermé, par l'outil qui lit sans le mouvement, la consigne ou la description ; la
      // règle qui vise trop large (le débit, les écritures composées) ; la source d'un crédit classé perdue.
      ...((): DefautPlante[] => {
        const tresorerie = 'un dossier qui n’a pas basculé, en trésorerie : ni qui a payé un crédit du relevé ni le libellé d’une ligne rattachée à rien n’atteignent le modèle — chaque ligne d’un crédit, de toute sorte, se nomme par la date et le montant du mouvement —, le libellé d’un débit et d’une écriture composée l’atteignent, et un sens illisible tombe du côté fermé (VF9CQ1)'
        const engagement = tresorerie.replace('en trésorerie', 'en engagement')
        const basculeReleve = 'un dossier basculé : ni qui a payé un crédit — classé par ses encaissements, d’un virement mixte, ou de toute autre sorte — ni le libellé d’une ligne rattachée à rien n’atteignent le modèle, et chaque ligne garde sa source (VF9CQ1)'
        const illisibleReleve = 'une source des ventes illisible : ni qui a payé un crédit ni le libellé d’une ligne rattachée à rien n’atteignent le modèle (VF9CQ1)'
        // Réancrés à VF9CQ1B : le débit a sa branche, et le crédit prend le mouvement nommé.
        const debit = '  if (lu.montant < 0) {\n    return debitQuiRendLArgentDUnClient(mouvement as Record<string, unknown>) ? nomDUnDebitDuReleve(nomme) : DEBIT_LIBRE\n  }\n'
        return [
          { slug, quoi: 'le libellé d’un crédit rendu tel que le brouillon le porte', remplacements: [['  return nomDUnCreditDuReleve(nomme)\n', '  return libelleDuBrouillon(ligne) ?? nomDUnCreditDuReleve(nomme)\n']], scenario: tresorerie },
          { slug, quoi: 'le crédit jugé sur le sens de la ligne, pas sur le mouvement', remplacements: [['  if (lu.montant < 0) {\n', '  if (ligne.sens === "credit") {\n']], scenario: engagement },
          { slug, quoi: 'le débit recomposé lui aussi : la règle vise trop large', remplacements: [[debit, '']], scenario: tresorerie },
          { slug, quoi: 'une ligne rattachée à rien qui garde son libellé', remplacements: [['  return { libelle: null, source: null }\n}\n\n// Ce que le modèle reçoit', '  return { libelle: libelleDuBrouillon(ligne), source: null }\n}\n\n// Ce que le modèle reçoit']], scenario: tresorerie },
          {
            slug, quoi: 'un mouvement que la lecture n’a pas rendu pris pour un débit',
            remplacements: [['  if (mouvement === null || typeof mouvement !== "object") return null\n', '  if (mouvement === null || typeof mouvement !== "object") return libelleDuBrouillon(ligne)\n']], scenario: tresorerie,
          },
          {
            slug, quoi: 'un mouvement de zéro euro pris pour un débit',
            remplacements: [[' || lu.montant === 0) return null', ') return null'], ['  if (lu.montant < 0) {\n', '  if (lu.montant <= 0) {\n']], scenario: tresorerie,
          },
          { slug, quoi: 'les écritures composées sans pièce ni mouvement tues : la règle vise trop large', remplacements: [['    return { libelle: libelleDuBrouillon(ligne), source: null }\n  }\n', '    return { libelle: null, source: null }\n  }\n']], scenario: tresorerie },
          { slug, quoi: 'lister_ecritures lue sans le mouvement de chaque ligne', remplacements: [[`, ${'lignes_bancaires(date, montant, encaissements_de_factures, ecritures_brouillon(compte, facture_id, encaissement_id))'}${FIN_DE_LA_SELECTION_DES_ECRITURES}`, FIN_DE_LA_SELECTION_DES_ECRITURES]], scenario: tresorerie },
          {
            slug, quoi: 'la ligne d’un crédit classé par ses encaissements sous le libellé du brouillon',
            remplacements: [['    return { libelle: libelleDUneLigneDuReleve(ligne, sante), source:', '    return { libelle: classe ? libelleDuBrouillon(ligne) : libelleDUneLigneDuReleve(ligne, sante), source:']], scenario: basculeReleve,
          },
          { slug, quoi: 'la source d’un crédit classé par ses encaissements perdue', remplacements: [['source: classe ? "mouvement_d_encaissements" : null', 'source: null']], scenario: basculeReleve },
          {
            slug, quoi: 'lister_ecritures passe ses lignes sans ce que le dossier sait de ses ventes',
            remplacements: [['.map((ligne) => ecritureVueParLeModele(ligneMarquee(ligne, payees), nommees, sante))', '.map((ligne) => ecritureVueParLeModele(ligneMarquee(ligne, payees), null, sante))']], scenario: illisibleReleve,
          },
          { slug, quoi: 'la consigne sans la phrase du crédit du relevé', remplacements: [['\n- Un CRÉDIT du relevé (un mouvement qui entre en banque) se nomme', '\n- Un crédit du relevé se nomme']], scenario: tresorerie },
          { slug, quoi: 'la description de lister_ecritures sans le nom d’un crédit', remplacements: [[' (« Crédit du relevé du JJ/MM/AAAA, 0,00 € ») : qui a payé', ' : qui a payé']], scenario: tresorerie },
        ]
      })(),
      // VF9CQ1B : à qui un débit rend ou défait l'argent d'un client, au modèle — par la règle du débit, ses deux
      // reconnaissances, le côté fermé, l'outil qui lit sans le classement ou sans les lignes du mouvement, la consigne ou la
      // description ; la règle qui vise trop large (tout débit nommé, le fournisseur pris pour un client).
      ...((): DefautPlante[] => {
        const tresorerie = 'un dossier qui n’a pas basculé, en trésorerie : ni qui a payé un crédit du relevé ni le libellé d’une ligne rattachée à rien n’atteignent le modèle — chaque ligne d’un crédit, de toute sorte, se nomme par la date et le montant du mouvement —, le libellé d’un débit et d’une écriture composée l’atteignent, et un sens illisible tombe du côté fermé (VF9CQ1)'
        const engagement = tresorerie.replace('en trésorerie', 'en engagement')
        const basculeReleve = 'un dossier basculé : ni qui a payé un crédit — classé par ses encaissements, d’un virement mixte, ou de toute autre sorte — ni le libellé d’une ligne rattachée à rien n’atteignent le modèle, et chaque ligne garde sa source (VF9CQ1)'
        const reconnu = '? nomDUnDebitDuReleve(nomme) : DEBIT_LIBRE\n'
        const racines = 'const RACINES_DES_COMPTES_D_UN_CLIENT: readonly string[] = ["7", "41"]\n'
        const classement = '  if (mouvement.encaissements_de_factures !== false) return true\n'
        return [
          { slug, quoi: 'tout débit sous son libellé, comme hier', remplacements: [[reconnu, '? DEBIT_LIBRE : DEBIT_LIBRE\n']], scenario: tresorerie },
          { slug, quoi: 'tout débit sous son libellé, d’un dossier basculé', remplacements: [[reconnu, '? DEBIT_LIBRE : DEBIT_LIBRE\n']], scenario: basculeReleve },
          { slug, quoi: 'tout débit nommé : la règle vise trop large', remplacements: [[reconnu, '? nomDUnDebitDuReleve(nomme) : nomDUnDebitDuReleve(nomme)\n']], scenario: tresorerie },
          { slug, quoi: 'le produit oublié des comptes d’un client', remplacements: [[racines, racines.replace('["7", "41"]', '["41"]')]], scenario: tresorerie },
          { slug, quoi: 'le client oublié des comptes d’un client', remplacements: [[racines, racines.replace('["7", "41"]', '["7"]')]], scenario: engagement },
          { slug, quoi: 'le fournisseur pris pour un client : la règle vise trop large', remplacements: [[racines, racines.replace('["7", "41"]', '["7", "4"]')]], scenario: engagement },
          { slug, quoi: 'le classement par les contre-passations oublié', remplacements: [[classement, '']], scenario: basculeReleve },
          { slug, quoi: 'un classement illisible pris pour un débit ordinaire', remplacements: [[classement, classement.replace('!== false', '=== true')]], scenario: tresorerie },
          { slug, quoi: 'lister_ecritures lue sans le classement du mouvement', remplacements: [['lignes_bancaires(date, montant, encaissements_de_factures, ecritures_brouillon(compte, facture_id, encaissement_id))' + FIN_DE_LA_SELECTION_DES_ECRITURES, 'lignes_bancaires(date, montant, ecritures_brouillon(compte, facture_id, encaissement_id))' + FIN_DE_LA_SELECTION_DES_ECRITURES]], scenario: tresorerie },
          { slug, quoi: 'lister_ecritures lue sans les lignes du mouvement', remplacements: [['encaissements_de_factures, ecritures_brouillon(compte, facture_id, encaissement_id))' + FIN_DE_LA_SELECTION_DES_ECRITURES, 'encaissements_de_factures)' + FIN_DE_LA_SELECTION_DES_ECRITURES]], scenario: tresorerie },
          { slug, quoi: 'la consigne sans le débit qui rend l’argent d’un client', remplacements: [['De même, un DÉBIT qui rend ou défait l\'argent d\'un client', 'De même, un débit']], scenario: tresorerie },
          { slug, quoi: 'la description de lister_ecritures sans le nom d’un débit', remplacements: [[' (« Débit du relevé du JJ/MM/AAAA, 0,00 € ») : à qui', ' : à qui']], scenario: tresorerie },
        ]
      })(),
      // La caisse (ligne 26.6, étape C5) : qui a versé les espèces d'une recette, au modèle — la ligne d'une opération sous le
      // libellé du brouillon, tue, l'opération non lue ; la source perdue ; la consigne, la description de lister_ecritures et
      // la clé de points_a_traiter qui ne disent plus la caisse. La clé oubliée des rattachements ne change rien qu'un appel
      // HTTP voie — la sélection lit toujours la colonne — : agentComptablePiecesDeVente.test.ts la garde, contre le schéma
      // exporté et sur une ligne lue sans elle.
      ...((): DefautPlante[] => {
        const tresorerie = 'un dossier qui n’a pas basculé, en trésorerie : ni qui a payé un crédit du relevé ni le libellé d’une ligne rattachée à rien n’atteignent le modèle — chaque ligne d’un crédit, de toute sorte, se nomme par la date et le montant du mouvement —, le libellé d’un débit et d’une écriture composée l’atteignent, et un sens illisible tombe du côté fermé (VF9CQ1)'
        const basculeReleve = 'un dossier basculé : ni qui a payé un crédit — classé par ses encaissements, d’un virement mixte, ou de toute autre sorte — ni le libellé d’une ligne rattachée à rien n’atteignent le modèle, et chaque ligne garde sa source (VF9CQ1)'
        const caisse = '  if (ligne.operation_caisse_id != null) return { libelle: libelleDUneLigneDeCaisse(ligne), source: "caisse" }\n'
        return [
          { slug, quoi: 'la ligne d’une opération de caisse sous le libellé du brouillon', remplacements: [[caisse, caisse.replace('libelleDUneLigneDeCaisse(ligne)', 'libelleDuBrouillon(ligne)')]], scenario: tresorerie },
          { slug, quoi: 'la ligne d’une opération de caisse sous le libellé du brouillon, d’un dossier basculé', remplacements: [[caisse, caisse.replace('libelleDUneLigneDeCaisse(ligne)', 'libelleDuBrouillon(ligne)')]], scenario: basculeReleve },
          { slug, quoi: 'la caisse tue, comme une ligne rattachée à rien', remplacements: [[caisse, '']], scenario: tresorerie },
          { slug, quoi: 'la source d’une ligne de caisse perdue', remplacements: [[caisse, caisse.replace('source: "caisse"', 'source: null')]], scenario: basculeReleve },
          { slug, quoi: 'lister_ecritures lue sans l’opération de caisse de chaque ligne', remplacements: [[' operations_caisse(genre, date, montant), pieces(type_piece, date_piece, montant_ttc), lignes_bancaires(date, montant, encaissements_de_factures, ecritures_brouillon(compte, facture_id, encaissement_id))' + FIN_DE_LA_SELECTION_DES_ECRITURES, ' pieces(type_piece, date_piece, montant_ttc), lignes_bancaires(date, montant, encaissements_de_factures, ecritures_brouillon(compte, facture_id, encaissement_id))' + FIN_DE_LA_SELECTION_DES_ECRITURES]], scenario: tresorerie },
          { slug, quoi: 'une opération que la lecture n’a pas rendue sous le libellé du brouillon', remplacements: [['  if (operation === null || typeof operation !== "object") return null\n', '  if (operation === null || typeof operation !== "object") return libelleDuBrouillon(ligne)\n']], scenario: tresorerie },
          { slug, quoi: 'des espèces rendues sous le mot d’une recette', remplacements: [['  const nom = operation.genre === "recette" && montant < 0 ? "Espèces rendues" : mots\n', '  const nom = mots\n']], scenario: tresorerie },
          { slug, quoi: 'la consigne sans la phrase de la caisse', remplacements: [['La caisse ne nomme personne — le détail, recette par recette, reste à ce brouillard — : ne le demande pas', 'La caisse dit ce qu’elle peut']], scenario: tresorerie },
          { slug, quoi: 'la description de lister_ecritures sans le nom d’une opération de caisse', remplacements: [[' Celui d\'une ligne d\'une opération de caisse se recompose', ' Une ligne de caisse se recompose']], scenario: tresorerie },
          // Réancré à l'étape C13 : la clé dit aussi, d'un dossier dont la caisse paie des pièces, les points de ce paiement.
          { slug, quoi: 'points_a_traiter sans la caisse', remplacements: [['      caisse: paiementsDeLaCaisse !== null && paiementsDeLaCaisse.length > 0 ? CAISSE_PAYANTE_NON_VERIFIEE : CAISSE_NON_VERIFIEE,\n', '']], scenario: tresorerie },
        ]
      })(),
      // Le paiement d'une pièce par la caisse (ligne 26.6, étape C13) : la pièce payée en espèces de nouveau « en attente de
      // rapprochement » ou sa contrepartie « à régénérer » — les paiements par la caisse oubliés, la contrepartie non reconnue,
      // la colonne qui la dit non lue —, une panne de la caisse tue ou qui tait tout, la phrase de la clé ou de la consigne perdue.
      ...((): DefautPlante[] => {
        const justes = 'un dossier dont la caisse paie deux pièces : ni « en attente de rapprochement », ni « à régénérer » leur contrepartie au compte de la caisse, la Vue d’ensemble nommée pour ses points, et le client de la vente jamais au modèle (C13)'
        const perimees = 'un dossier dont la caisse paie : la contrepartie d’un paiement retiré, et un achat écrit avant son paiement, sont à régénérer — aucun n’attend un rapprochement (C13)'
        const panne = 'les opérations de caisse en panne : les clés que leurs paiements nourrissent se disent indisponibles, les autres se disent (C13)'
        return [
          { slug, quoi: 'les paiements par la caisse oubliés de points_a_traiter', remplacements: [['encaissees, paiementsDeLaCaisse ?? [])', 'encaissees, [])']], scenario: justes },
          { slug, quoi: 'les paiements par la caisse oubliés, une pièce écrite avant son paiement', remplacements: [['encaissees, paiementsDeLaCaisse ?? [])', 'encaissees, [])']], scenario: perimees },
          { slug, quoi: 'la contrepartie de caisse non reconnue', remplacements: [['  return e.piece_id != null && e.operation_caisse_id != null\n', '  return false\n']], scenario: justes },
          { slug, quoi: 'le brouillon de points_a_traiter lu sans l’opération de caisse de chaque ligne', remplacements: [['vehicule_id, operation_caisse_id, facture_id, encaissement_id, declaration_tva_id", { count: "exact" })', 'vehicule_id, facture_id, encaissement_id, declaration_tva_id", { count: "exact" })']], scenario: justes },
          { slug, quoi: 'une panne de la caisse prise pour une caisse sans paiement', remplacements: [['    const caisseIllisible = paiementsDeLaCaisse === null\n', '    const caisseIllisible = false\n']], scenario: panne },
          { slug, quoi: 'une panne de la caisse qui tait tout points_a_traiter', remplacements: [['rLettrages, rDeclarations]\n      .filter((r) => !r.complete)', 'rLettrages, rDeclarations, rCaisse]\n      .filter((r) => !r.complete)']], scenario: panne },
          { slug, quoi: 'la clé de la caisse qui ne nomme pas les points du paiement', remplacements: [['? CAISSE_PAYANTE_NON_VERIFIEE : CAISSE_NON_VERIFIEE,', '? CAISSE_NON_VERIFIEE : CAISSE_NON_VERIFIEE,']], scenario: justes },
          { slug, quoi: 'la consigne sans la pièce payée en espèces', remplacements: [[' Une PIÈCE PAYÉE EN ESPÈCES par la caisse a sa contrepartie', ' Une pièce payée en espèces a sa contrepartie']], scenario: justes },
        ]
      })(),
    ]
  })(),
  {
    slug: 'evaluer-extraction', quoi: 'la fenêtre datée oubliée',
    remplacements: [['    if (limite > 0 && Date.now() > Date.parse(ESSAI_OUVERT_JUSQU_A)) {', '    if (false) {']],
    scenario: 'fenêtre fermée : 403 sur « extraction », sans client ni lecture',
  },
  {
    slug: 'receive-email', quoi: 'une signature fausse acceptée',
    remplacements: [['    return new Response("Signature invalide", { status: 401 })', '    event = JSON.parse(rawBody)']],
    scenario: 'signé d’un autre secret : 401, rien de lu',
  },
  // LE CORPS DU WEBHOOK SOUS SA BORNE (relecture adverse des seize Edge Functions, 02/12/2026) : l'expression d'avant la
  // correction, et la borne qui ne regarde plus l'en-tête, puis plus le flux.
  {
    slug: 'receive-email', quoi: 'le corps du webhook lu en entier avant la signature',
    remplacements: [['  const octetsDuCorps = await corpsDuWebhookSousSaBorne(req, BORNE_DU_WEBHOOK)\n', '  const octetsDuCorps = new Uint8Array(await req.arrayBuffer())\n']],
    scenario: 'un webhook en flux de 64 Mo sans Content-Length : abandonné à la borne, 413, rien de vérifié',
  },
  {
    slug: 'receive-email', quoi: 'l’en-tête Content-Length du webhook ignoré',
    remplacements: [['  if (/^\\d+$/.test(annonce) && Number(annonce) > borne) return null\n  if (req.body === null) return new Uint8Array(0)\n  const lecteur = req.body.getReader()\n  const morceaux: Uint8Array[] = []\n  let total = 0\n  for (;;) {\n    const { done, value } = await lecteur.read()\n    if (done) break\n    total += value.byteLength\n    if (total > borne) {\n      // Le reste ne se lit pas : le flux s\'annule, et ce qui en est déjà lu se jette.\n      await lecteur.cancel().catch(() => {})\n      return null\n    }\n    morceaux.push(value)\n  }\n  const octets = new Uint8Array(total)\n  let position = 0\n  for (const morceau of morceaux) {\n    octets.set(morceau, position)\n    position += morceau.byteLength\n  }\n  return octets\n}\n\nDeno.serve', '  if (req.body === null) return new Uint8Array(0)\n  const lecteur = req.body.getReader()\n  const morceaux: Uint8Array[] = []\n  let total = 0\n  for (;;) {\n    const { done, value } = await lecteur.read()\n    if (done) break\n    total += value.byteLength\n    if (total > borne) {\n      await lecteur.cancel().catch(() => {})\n      return null\n    }\n    morceaux.push(value)\n  }\n  const octets = new Uint8Array(total)\n  let position = 0\n  for (const morceau of morceaux) {\n    octets.set(morceau, position)\n    position += morceau.byteLength\n  }\n  return octets\n}\n\nDeno.serve']],
    scenario: 'un webhook dont le Content-Length annonce plus de 10 Mo : 413, corps non lu, rien de vérifié',
  },
  // LE DOMAINE DE COLLECTE (relecture adverse de sécurité des Edge Functions, 27/11/2026) : le premier destinataire, de
  // n'importe quel domaine, rendu au dossier — l'expression d'avant la correction ; et le domaine oublié par le filtre.
  {
    slug: 'receive-email', quoi: 'le dossier lu dans le premier destinataire, quel que soit son domaine',
    remplacements: [['  const codeEmail = codeDeCollecte(to)\n', '  const codeEmail = to.map(extractEmail).map((addr) => addr.split("@")[0]).find((c) => !!c)\n']],
    scenario: 'le code d’un dossier sous un AUTRE domaine, en premier : il ne désigne rien, la pièce jointe va au dossier de l’adresse de collecte',
  },
  {
    slug: 'receive-email', quoi: 'le filtre du domaine de collecte retiré',
    remplacements: [['    .filter((adresse) => adresse.endsWith(suffixe))\n', '']],
    scenario: 'plusieurs destinataires, l’adresse de collecte en second : la pièce jointe va au dossier qu’elle désigne',
  },
  // LE PLAFOND DES LECTURES AUTOMATIQUES (RECEP-Q1 (A), 27/11/2026) : le plafond ignoré, décalé d'un cran, ouvert sur un compte
  // illisible, le compte qui n'avance pas dans l'e-mail, et chacun des filtres du compte retiré.
  {
    slug: 'receive-email', quoi: 'le plafond des lectures ignoré',
    remplacements: [['        if (lectures >= PLAFOND_DES_LECTURES_PAR_JOUR) {', '        if (false) {']],
    scenario: LECTURES_AU_PLAFOND,
  },
  {
    slug: 'receive-email', quoi: 'le plafond décalé d’un cran (la centième lecture du jour de trop)',
    remplacements: [['lectures >= PLAFOND_DES_LECTURES_PAR_JOUR) {', 'lectures > PLAFOND_DES_LECTURES_PAR_JOUR) {']],
    scenario: LECTURES_AU_PLAFOND,
  },
  {
    slug: 'receive-email', quoi: 'un compte illisible qui laisse lire (le côté ouvert)',
    remplacements: [['        if (lectures === null) {\n          await echecPassager(fichier.id, octets)\n          continue\n        }\n', '']],
    scenario: LECTURES_ILLISIBLES,
  },
  // UNE PANNE PASSAGÈRE DE LA LECTURE NE DÉPOSE RIEN (RECEP-PASSAGER-Q1 (A), 27/12/2026) : le compte illisible déposé sans lecture
  // comme hier, la panne de la lecture déposée, le 500 marqué passager lu comme définitif, le 429 du plafond rejoué, la dernière
  // tentative qui ne consigne pas, et le débit de Textract laissé sans son code.
  {
    slug: 'receive-email', quoi: 'le compte illisible déposé sans lecture (RECEP-Q1 d’hier)',
    remplacements: [['        if (lectures === null) {\n          await echecPassager(fichier.id, octets)\n          continue\n        }\n', '        if (lectures === null) {\n          nbSansLecture++\n          lecture = { etat: "ratee" }\n        } else\n']],
    scenario: LECTURES_ILLISIBLES,
  },
  {
    slug: 'receive-email', quoi: 'la panne passagère de la lecture déposée sans lecture',
    remplacements: [['      if (lecture?.etat === "passagere" || lecture?.etat === "abandonnee") {\n        await echecPassager(fichier.id, octets)\n        continue\n      }\n', '']],
    scenario: LECTURE_EN_PANNE,
  },
  {
    slug: 'receive-email', quoi: 'un 5xx de la lecture tenu pour définitif',
    remplacements: [['      } else if (res.status > 500) {', '      } else if (res.status > 599) {']],
    scenario: LECTURE_EN_PANNE,
  },
  {
    slug: 'receive-email', quoi: 'le 500 marqué passager lu comme définitif',
    remplacements: [[': code === CODE_DE_LA_LECTURE_PASSAGERE) {', ': false) {']],
    scenario: LECTURE_AU_DEBIT,
  },
  {
    slug: 'receive-email', quoi: 'tout 500 de la lecture tenu pour passager',
    remplacements: [[': code === CODE_DE_LA_LECTURE_PASSAGERE) {', ': true) {']],
    scenario: LECTURE_REFUS_DEFINITIF,
  },
  {
    slug: 'receive-email', quoi: 'le 429 du plafond des pages rejoué',
    remplacements: [['res.status === 429 ? code !== CODE_DU_PLAFOND_DES_PAGES', 'res.status === 429 ? true']],
    scenario: PLAFOND_DES_PAGES_A_LA_RECEPTION,
  },
  {
    slug: 'receive-email', quoi: 'extract-piece injoignable déposée sans lecture',
    remplacements: [['    console.error("Appel extract-piece échoué:", genreDeLException(err))\n    return { etat: "passagere" }', '    console.error("Appel extract-piece échoué:", genreDeLException(err))\n    return { etat: "ratee" }']],
    scenario: LECTURE_INJOIGNABLE,
  },
  {
    slug: 'receive-email', quoi: 'la panne de la lecture jamais consignée à la dernière tentative',
    remplacements: [['      if (lecture?.etat === "passagere" || lecture?.etat === "abandonnee") {\n        await echecPassager(fichier.id, octets)\n', '      if (lecture?.etat === "passagere" || lecture?.etat === "abandonnee") {\n        echecsPassagers.add(fichier.id)\n']],
    scenario: LECTURE_EN_PANNE_A_LA_DERNIERE,
  },
  {
    slug: 'extract-piece', quoi: 'le débit de Textract rendu sans le code de la lecture passagère',
    remplacements: [['    if (lecturePassagere(err)) return json({ error: echec, code: CODE_DE_LA_LECTURE_PASSAGERE }, 500)\n', '']],
    scenario: TEXTRACT_AU_DEBIT,
  },
  {
    slug: 'extract-piece', quoi: 'tout échec de Textract marqué passager',
    remplacements: [['  if (e.$fault === "server") return true\n', '  return true\n']],
    scenario: TEXTRACT_EN_ANGLAIS,
  },
  {
    slug: 'receive-email', quoi: 'le compte qui n’avance pas dans l’e-mail',
    remplacements: [['          lectures++\n', '']],
    scenario: LECTURES_AU_BORD,
  },
  {
    slug: 'receive-email', quoi: 'le compte des pièces sans le jour',
    remplacements: [['.eq("source", "email").gte("created_at", debut).lt("created_at", fin)', '.eq("source", "email")']],
    scenario: LECTURES_HORS_DU_COMPTE,
  },
  {
    slug: 'receive-email', quoi: 'le compte des pièces sans leur origine',
    remplacements: [['.eq("dossier_id", dossierId).eq("source", "email")', '.eq("dossier_id", dossierId)']],
    scenario: LECTURES_HORS_DU_COMPTE,
  },
  {
    slug: 'receive-email', quoi: 'le compte des bordereaux sans leur raison',
    remplacements: [['.eq("raison", "bordereau")', '']],
    scenario: LECTURES_HORS_DU_COMPTE,
  },
  {
    slug: 'receive-email', quoi: 'les documents hors du compte',
    remplacements: [['[pieces.count, documents.count, bordereaux.count]', '[pieces.count, 0, bordereaux.count]']],
    scenario: LECTURES_DES_TROIS_SOURCES,
  },
  // LA TRACE D'UNE PIÈCE JOINTE ÉCARTÉE (ligne 22.7) : jetée, mal écrite, instable au rejeu, tirée du poids au lieu des
  // identifiants, ou gardant l'identifiant de Resend tel quel ; et son refus par la base, tu.
  {
    slug: 'receive-email', quoi: 'la trace d’un format refusé jetée',
    remplacements: [['        await noterLaPieceJointeEcartee(supabase, dossier.id, email_id, fichier.id, "format", bytes.byteLength)\n', '']],
    scenario: 'une pièce jointe d’un format que le seau n’admet pas : écartée avant tout dépôt, journalisée sans son nom, consignée pour le cabinet',
  },
  // UNE PHOTO HEIC SOUS UN NOM D'IMAGE (19/12/2026) : la règle des octets retirée de la copie, la photo se dépose en `image/jpeg` ;
  // une règle qui prendrait tout pour un HEIC écarterait le JPEG témoin.
  {
    slug: 'receive-email', quoi: 'la photo HEIC nommée « .jpg » prise à son extension',
    remplacements: [["  if ((parExtension === 'image/jpeg' || parExtension === 'image/png') && marqueHeic(debut)) return null\n", '']],
    scenario: 'une photo HEIC d’iPhone nommée « .jpg » : écartée sous `format` avant toute lecture, rien au stockage, son nom hors du journal',
  },
  {
    slug: 'receive-email', quoi: 'tout fichier pris pour une photo HEIC',
    remplacements: [["  return texte.startsWith('ftyp') && MARQUES_HEIC.has(texte.slice(4))\n", '  return texte.length >= 0\n']],
    scenario: 'un vrai JPEG nommé « .jpg », témoin de la photo HEIC : lu puis déposé comme hier',
  },
  // UN RELEVÉ OFX OU QIF REÇU PAR E-MAIL (PRATOFX-Q2 (A), 22/12/2026) : reconnu à sa seule extension, ou à son seul contenu ; lu
  // sur 16 octets au lieu de 16 Kio ; envoyé à la lecture (et compté au plafond) ; déposé sous un type XML.
  ...((): DefautPlante[] => {
    const reconnu = '  if (porteLExtensionDUnReleveOfxQif(nom) && aLaFormeDUnReleveOfxQif(debut)) return TYPE_D_UN_RELEVE_OFX_QIF\n'
    const sansLecture = '      const releveSansLecture = type === "text/csv" || type === TYPE_D_UN_RELEVE_OFX_QIF\n'
    const releveLu: [string, string] = [sansLecture, '      const releveSansLecture = type === "text/csv"\n']
    return [
      { slug: 'receive-email', quoi: 'le relevé reconnu à sa seule extension', scenario: RELEVE_SOUS_SON_NOM_SEUL,
        remplacements: [[reconnu, '  if (porteLExtensionDUnReleveOfxQif(nom)) return TYPE_D_UN_RELEVE_OFX_QIF\n']] },
      { slug: 'receive-email', quoi: 'le relevé reconnu à son seul contenu', scenario: RELEVE_SANS_SON_EXTENSION,
        remplacements: [[reconnu, '  if (aLaFormeDUnReleveOfxQif(debut)) return TYPE_D_UN_RELEVE_OFX_QIF\n']] },
      { slug: 'receive-email', quoi: 'le relevé jugé sur ses 16 premiers octets', scenario: RELEVE_OFX_RECU,
        remplacements: [['typeDeLaPieceJointe(nomFichier, bytes.subarray(0, OCTETS_LUS_POUR_LE_FORMAT))', 'typeDeLaPieceJointe(nomFichier, bytes.subarray(0, 16))']] },
      { slug: 'receive-email', quoi: 'le relevé OFX envoyé à la lecture', scenario: RELEVE_OFX_RECU, remplacements: [releveLu] },
      { slug: 'receive-email', quoi: 'le relevé QIF envoyé à la lecture', scenario: RELEVE_QIF_RECU, remplacements: [releveLu] },
      { slug: 'receive-email', quoi: 'le relevé compté au plafond des lectures', scenario: RELEVE_AU_PLAFOND_DES_LECTURES, remplacements: [releveLu] },
      { slug: 'receive-email', quoi: 'le relevé déposé sous un type XML', scenario: RELEVE_OFX_RECU,
        remplacements: [[reconnu, '  if (porteLExtensionDUnReleveOfxQif(nom) && aLaFormeDUnReleveOfxQif(debut)) return "application/xml"\n']] },
      { slug: 'receive-email', quoi: 'la trace d’un relevé sans sa forme jetée', scenario: RELEVE_SOUS_SON_NOM_SEUL,
        remplacements: [['        await noterLaPieceJointeEcartee(supabase, dossier.id, email_id, fichier.id, "format", bytes.byteLength)\n', '']] },
    ]
  })(),
  {
    slug: 'receive-email', quoi: 'la trace d’un poids refusé jetée',
    remplacements: [['        await noterLaPieceJointeEcartee(supabase, dossier.id, email_id, fichier.id, "taille", octets)\n', '']],
    scenario: PIECE_JOINTE_AU_FLUX,
  },
  // LES LECTURES BORNÉES DE LA RÉCEPTION (relecture de sécurité du 19/12/2026) : la pièce jointe lue en entier, comme avant la
  // correction ; l'en-tête qui annonce plus ignoré ; un en-tête menteur cru ; la borne décalée d'un cran, à l'en-tête puis au
  // flux ; la demande faite à Resend sans délai ; la lecture d'extract-piece lue en entier.
  {
    slug: 'receive-email', quoi: 'la pièce jointe téléchargée en entier avant que son poids ne se juge',
    remplacements: [['        return await reponseSousSaBorne(res, TAILLE_MAX_PIECE)\n', '        return { octets: new Uint8Array(await res.arrayBuffer()) }\n']],
    scenario: PIECE_JOINTE_AU_FLUX,
  },
  {
    slug: 'receive-email', quoi: 'le Content-Length d’une pièce jointe ignoré',
    remplacements: [['  if (/^\\d+$/.test(annonce) && Number(annonce) > borne) {\n    await res.body?.cancel().catch(() => {})\n    return { auDela: Number.isSafeInteger(Number(annonce)) ? Number(annonce) : null }\n  }\n', '']],
    scenario: PIECE_JOINTE_ANNONCEE,
  },
  {
    slug: 'receive-email', quoi: 'le Content-Length d’une pièce jointe cru quand il annonce peu',
    remplacements: [['    if (total > borne) {\n      // Le reste ne se lit pas : le flux s\'annule, et ce qui en est déjà lu se jette.\n      await lecteur.cancel().catch(() => {})\n      return { auDela: null }\n',
      '    if (total > borne && !/^\\d+$/.test(annonce)) {\n      await lecteur.cancel().catch(() => {})\n      return { auDela: null }\n']],
    scenario: PIECE_JOINTE_AU_POIDS_MENTEUR,
  },
  {
    slug: 'receive-email', quoi: 'la borne de l’en-tête décalée d’un cran (la pièce jointe de 20 Mio écartée)',
    remplacements: [['Number(annonce) > borne) {\n    await res.body', 'Number(annonce) >= borne) {\n    await res.body']],
    scenario: PIECE_JOINTE_A_LA_BORNE,
  },
  {
    slug: 'receive-email', quoi: 'la borne du flux décalée d’un cran (la pièce jointe de 20 Mio écartée)',
    remplacements: [['    if (total > borne) {\n      // Le reste ne se lit pas : le flux s\'annule, et ce qui en est déjà lu se jette.\n      await lecteur.cancel().catch(() => {})\n      return { auDela: null }\n',
      '    if (total >= borne) {\n      await lecteur.cancel().catch(() => {})\n      return { auDela: null }\n']],
    scenario: PIECE_JOINTE_A_LA_BORNE,
  },
  {
    slug: 'receive-email', quoi: 'la demande faite à Resend sans délai',
    remplacements: [['resend.emails.receiving.attachments.get({ emailId: email_id, id: fichier.id }, { signal }))', 'resend.emails.receiving.attachments.get({ emailId: email_id, id: fichier.id }))']],
    scenario: RESEND_SANS_REPONSE,
  },
  {
    slug: 'receive-email', quoi: 'la lecture rendue par extract-piece lue en entier',
    remplacements: [['    const result = await jsonSousSaBorne(res, BORNE_DE_LA_LECTURE_RENDUE)\n', '    const result: unknown = await res.json().catch(() => undefined)\n']],
    scenario: LECTURE_RENDUE_DEMESUREE,
  },
  {
    slug: 'receive-email', quoi: 'la raison mal écrite',
    remplacements: [['fichier.id, "format", bytes.byteLength)', 'fichier.id, "formats", bytes.byteLength)']],
    scenario: 'une pièce jointe d’un format que le seau n’admet pas : écartée avant tout dépôt, journalisée sans son nom, consignée pour le cabinet',
  },
  {
    slug: 'receive-email', quoi: 'la clé d’idempotence instable (un tirage dans l’empreinte)',
    remplacements: [['JSON.stringify([emailId, pieceJointeId])', 'JSON.stringify([emailId, pieceJointeId, crypto.randomUUID()])']],
    scenario: 'Resend rejoue le webhook : la pièce jointe écartée ne se consigne pas une seconde fois, et sans erreur',
  },
  {
    slug: 'receive-email', quoi: 'la clé d’idempotence ignorée (une insertion simple, que le rejeu fait refuser)',
    remplacements: [[
      '.upsert({ dossier_id: dossierId, raison, octets, empreinte }, { onConflict: "dossier_id,empreinte", ignoreDuplicates: true })',
      '.insert({ dossier_id: dossierId, raison, octets, empreinte })',
    ]],
    scenario: 'Resend rejoue le webhook : la pièce jointe écartée ne se consigne pas une seconde fois, et sans erreur',
  },
  {
    slug: 'receive-email', quoi: 'l’empreinte tirée du poids, comme d’un contenu, et non des identifiants',
    remplacements: [['JSON.stringify([emailId, pieceJointeId])', 'String(octets)']],
    scenario: 'deux pièces jointes hors format au même contenu : chacune sa trace, sans nom ni contenu au journal ni dans la trace',
  },
  {
    slug: 'receive-email', quoi: 'l’identifiant de Resend gardé tel quel',
    remplacements: [['upsert({ dossier_id: dossierId, raison, octets, empreinte }', 'upsert({ dossier_id: dossierId, raison, octets, empreinte: pieceJointeId }']],
    scenario: 'une pièce jointe d’un format que le seau n’admet pas : écartée avant tout dépôt, journalisée sans son nom, consignée pour le cabinet',
  },
  {
    slug: 'receive-email', quoi: 'le refus de la trace tu',
    remplacements: [[
      '    console.error(`[receive-email] pièce jointe écartée NON consignée (${raison}, ${octets === null ? "poids inconnu" : `${octets} octets`}) : ${erreur}`)\n',
      '',
    ]],
    scenario: 'la base refuse la trace : le refus est journalisé sans nom, et la pièce jointe suivante se dépose',
  },
  // LM2 (ligne 47) : le dossier du cabinet refusé seulement à l'insertion — un compte neuf créé sans accès ; sa lecture en
  // panne prise pour « aucun » ; le refus de delete-cabinet qui ne le nomme plus.
  {
    slug: 'create-client-access', quoi: 'le dossier du cabinet refusé à l’insertion seulement',
    remplacements: [['  if (cabinetRow && (cabinetRow as { dossier_du_cabinet?: unknown }).dossier_du_cabinet === dossierId) {', '  if (false) {']],
    scenario: 'le dossier du cabinet : 409 aux mots de la garde, avant tout compte créé ou cherché, rien d’écrit',
  },
  {
    slug: 'create-client-access', quoi: 'la lecture du cabinet en panne prise pour un dossier ordinaire',
    remplacements: [['  if (cabinetError) {\n', '  if (cabinetError && false) {\n']],
    scenario: 'la lecture du cabinet en panne : 500, rien d’écrit, aucun compte créé',
  },
  {
    slug: 'delete-cabinet', quoi: 'le refus qui ne nomme plus le dossier du cabinet',
    remplacements: [['${reste}${await dossierDuCabinetANommer(admin, cabinetId)}', '${reste}']],
    scenario: 'un cabinet qui a désigné son dossier : 409, le refus nomme le dossier du cabinet, rien ne part',
  },
  {
    slug: 'create-client-access', quoi: 'le contrôle d’accès demandé avec la clé de service (personne n’y passe plus)',
    remplacements: [['await supabaseAsCaller.rpc("admin_du_dossier"', 'await supabaseAdmin.rpc("admin_du_dossier"']],
    scenario: 'chef : l’accès client est créé sur le dossier',
  },
  // Le défaut d'avant le 10/10/2026 : le mot de passe saisi posé sur le compte repris, avant l'écriture de l'accès
  // (décision du cabinet : un compte existant garde son mot de passe). Puis une réponse qui en dirait plus, d'un compte
  // que le cabinet ne connaît pas, que ce que la fonction en disait.
  {
    slug: 'create-client-access', quoi: 'le mot de passe du compte repris à nouveau posé',
    remplacements: [['    compte = "existant"\n', '    await supabaseAdmin.auth.admin.updateUserById(clientUserId, { password })\n    compte = "existant"\n']],
    scenario: 'un compte existant déjà lié au cabinet (le client d’un autre de ses dossiers) : repris tel qu’il est, et la réponse le dit',
  },
  {
    slug: 'create-team-member', quoi: 'le mot de passe posé, puis l’ajout refusé',
    remplacements: [['    compte = "existant"\n', '    await admin.auth.admin.updateUserById(userId, { password })\n    compte = "existant"\n']],
    scenario: 'un membre déjà dans l’équipe : 409, rien n’a changé, son mot de passe non plus',
  },
  {
    slug: 'create-client-access', quoi: 'le refus d’un compte d’ailleurs qui rend son identifiant',
    remplacements: [[
      '          rattachementAConfirmer: true,\n        }, 409)',
      '          rattachementAConfirmer: true,\n          compteId: clientUserId,\n        }, 409)',
    ]],
    scenario: 'le chef d’un autre cabinet, que ce cabinet ne connaît pas, sans confirmation : 409, le même refus et son marqueur, rien d’écrit, le compte intact',
  },
  // LE RATTACHEMENT CONFIRMÉ (23-Q2) : la confirmation acceptée sous une autre forme, lue après le contrôle du dossier ou
  // passée outre lui ; l'accès écrit avant elle, ou elle ignorée ; le mot de passe posé ; le marqueur oublié, ou posé sur
  // un compte connu ou sur un refus définitif ; un compte qui ne peut pas être client rattaché ; sa vérification en panne
  // prise pour un « non ».
  {
    slug: 'create-client-access', quoi: 'la confirmation acceptée sous une autre forme (un texte non vide confirme)',
    remplacements: [
      ['  if (!booleenOuAbsent(confirmationLue)) {', '  if (false) {'],
      ['  const rattachementConfirme = confirmationLue === true', '  const rattachementConfirme = !!confirmationLue'],
    ],
    scenario: 'la confirmation reçue en texte (« oui ») : 400 en français, avant le contrôle du dossier, aucun compte cherché',
  },
  {
    slug: 'create-client-access', quoi: 'le type de la confirmation plus contrôlé (un nombre passe pour une absence)',
    remplacements: [['  if (!booleenOuAbsent(confirmationLue)) {', '  if (false) {']],
    scenario: 'la confirmation reçue en nombre (1) : 400 en français, avant le contrôle du dossier, aucun compte cherché',
  },
  {
    slug: 'create-client-access', quoi: 'la confirmation lue dans un texte (« true » confirme)',
    remplacements: [
      ['  return valeur == null || typeof valeur === "boolean"', '  return valeur == null || typeof valeur === "boolean" || typeof valeur === "string"'],
      ['  const rattachementConfirme = confirmationLue === true', '  const rattachementConfirme = confirmationLue === true || confirmationLue === "true"'],
    ],
    scenario: 'la confirmation reçue en texte (« true ») : 400 en français, avant le contrôle du dossier, aucun compte cherché',
  },
  {
    slug: 'create-client-access', quoi: 'la confirmation lue après le contrôle du dossier',
    remplacements: [
      [
        '  if (!booleenOuAbsent(confirmationLue)) {\n    return json({ error: "rattachementConfirme doit être un booléen (true pour confirmer le rattachement)." }, 400)\n  }\n',
        '',
      ],
      [
        '  if (!aAcces) {\n    return json({ error: "Dossier introuvable." }, 404)\n  }\n',
        '  if (!aAcces) {\n    return json({ error: "Dossier introuvable." }, 404)\n  }\n'
        + '  if (!booleenOuAbsent(confirmationLue)) {\n    return json({ error: "rattachementConfirme doit être un booléen (true pour confirmer le rattachement)." }, 400)\n  }\n',
      ],
    ],
    scenario: 'la confirmation reçue en nombre (1) : 400 en français, avant le contrôle du dossier, aucun compte cherché',
  },
  {
    slug: 'create-client-access', quoi: 'la confirmation qui passe outre le contrôle du dossier',
    remplacements: [['  if (!aAcces) {', '  if (!aAcces && !rattachementConfirme) {']],
    scenario: 'comptableNonAssigne, rattachement confirmé : refusé (404), la confirmation n’ouvre pas le dossier, rien ne part',
  },
  {
    slug: 'create-client-access', quoi: 'l’accès écrit avant la confirmation',
    remplacements: [[
      '      if (!rattachementConfirme) {\n',
      '      await supabaseAdmin.from("memberships").insert({ user_id: clientUserId, dossier_id: dossierId, role: "client", email })\n      if (!rattachementConfirme) {\n',
    ]],
    scenario: 'un compte inscrit seul, que ce cabinet ne connaît pas, sans confirmation : 409, le même refus et son marqueur, rien d’écrit, le compte intact',
  },
  {
    slug: 'create-client-access', quoi: 'la confirmation ignorée (le compte reste refusé)',
    remplacements: [['      if (!rattachementConfirme) {\n', '      if (true) {\n']],
    scenario: 'un compte inscrit seul, rattachement confirmé : l’accès s’écrit, sans aucun droit, la réponse dit « existant », le compte intact',
  },
  {
    slug: 'create-client-access', quoi: 'le mot de passe posé sur le compte rattaché sur confirmation',
    remplacements: [['    if (particulier) {\n', '    await supabaseAdmin.auth.admin.updateUserById(clientUserId, { password })\n    if (particulier) {\n']],
    scenario: 'un compte inscrit seul, rattachement confirmé : l’accès s’écrit, sans aucun droit, la réponse dit « existant », le compte intact',
  },
  {
    slug: 'create-client-access', quoi: 'le marqueur oublié sur le premier refus',
    remplacements: [['          rattachementAConfirmer: true,\n        }, 409)', '        }, 409)']],
    scenario: 'un compte inscrit seul, que ce cabinet ne connaît pas, sans confirmation : 409, le même refus et son marqueur, rien d’écrit, le compte intact',
  },
  {
    slug: 'create-client-access', quoi: 'le marqueur sur le refus d’un compte connu (un accès déjà donné)',
    remplacements: [[
      'envoyez-lui un lien de réinitialisation depuis la liste des accès.",\n      }, 409)',
      'envoyez-lui un lien de réinitialisation depuis la liste des accès.",\n        rattachementAConfirmer: true,\n      }, 409)',
    ]],
    scenario: 'un accès déjà donné sur ce dossier : 409, rien n’a changé, le mot de passe du client non plus',
  },
  {
    slug: 'create-client-access', quoi: 'le marqueur sur la réponse d’un compte connu repris',
    // La réponse servie depuis P1TQ2-Q1 (16/11/2026) : celle de l'accès écrit, l'ouverture attestée.
    remplacements: [['    return json({ ok: true, compte, ouvertureAttestee })', '    return json({ ok: true, compte, ouvertureAttestee, rattachementAConfirmer: compte === "existant" })']],
    scenario: 'un compte existant déjà lié au cabinet (le client d’un autre de ses dossiers) : repris tel qu’il est, et la réponse le dit',
  },
  {
    slug: 'create-client-access', quoi: 'le marqueur sur le refus d’un compte qui ne peut pas être client (l’écran bouclerait)',
    remplacements: [[
      '      return json({ error: REFUS_D_UN_COMPTE_D_EQUIPE_A_L_ECRAN }, 409)\n',
      '      return json({ error: REFUS_D_UN_COMPTE_D_EQUIPE_A_L_ECRAN, rattachementAConfirmer: true }, 409)\n',
    ]],
    scenario: 'le chef d’un autre cabinet, rattachement confirmé : 409, il ne reçoit pas d’accès client, sans marqueur, rien d’écrit, le compte intact',
  },
  {
    slug: 'create-client-access', quoi: 'le membre d’un autre cabinet rattaché sur confirmation',
    remplacements: [['  if (membre) return true\n', '']],
    scenario: 'le chef d’un autre cabinet, rattachement confirmé : 409, il ne reçoit pas d’accès client, sans marqueur, rien d’écrit, le compte intact',
  },
  {
    slug: 'create-client-access', quoi: 'le super-administrateur rattaché sur confirmation',
    remplacements: [['  return !!superAdmin', '  return false']],
    scenario: 'le super-administrateur, rattachement confirmé : 409, il ne reçoit pas d’accès client, sans marqueur, rien d’écrit, le compte intact',
  },
  {
    slug: 'create-client-access', quoi: 'la lecture des membres en panne prise pour un « non »',
    remplacements: [['  if (erreurMembre) return null\n', '']],
    scenario: 'la vérification du compte en panne (cabinet_admins), rattachement confirmé : 500 qui le dit, rien d’écrit, le compte intact',
  },
  {
    slug: 'create-client-access', quoi: 'la lecture des super-administrateurs en panne prise pour un « non »',
    remplacements: [['  if (erreurSuperAdmin) return null\n', '']],
    scenario: 'la vérification du compte en panne (super_admins), rattachement confirmé : 500 qui le dit, rien d’écrit, le compte intact',
  },
  // UN COMPTE CONNU QUI NE PEUT PAS ÊTRE CLIENT (12/12/2026) : la vérification de nouveau réservée à la voie confirmée, ou
  // dispensée pour un compte connu — le défaut d'avant, par lequel un membre assigné ouvrait un dossier à un collègue.
  {
    slug: 'create-client-access', quoi: 'un compte connu de nouveau dispensé de la vérification (un membre assigné ouvre le dossier à un collègue)',
    remplacements: [[
      '    const particulier = await compteDeCabinetOuSuperAdmin(supabaseAdmin, clientUserId)\n',
      '    const particulier = connu ? false : await compteDeCabinetOuSuperAdmin(supabaseAdmin, clientUserId)\n',
    ]],
    scenario: 'comptableAssigne, pour un collègue de l’équipe que le chef n’a pas assigné au dossier : 409, il ne reçoit pas d’accès client, sans marqueur, rien d’écrit, rien d’attesté',
  },
  {
    slug: 'create-client-access', quoi: 'la vérification de nouveau réservée au rattachement confirmé (le chef s’ouvre un accès client)',
    remplacements: [[
      '    const particulier = await compteDeCabinetOuSuperAdmin(supabaseAdmin, clientUserId)\n',
      '    const particulier = rattachementConfirme ? await compteDeCabinetOuSuperAdmin(supabaseAdmin, clientUserId) : false\n',
    ]],
    scenario: 'chef, pour le chef du cabinet : 409, il ne reçoit pas d’accès client, sans marqueur, rien d’écrit, rien d’attesté',
  },
  {
    slug: 'create-client-access', quoi: 'la vérification d’un compte connu en panne prise pour un « non »',
    remplacements: [[
      '    const particulier = await compteDeCabinetOuSuperAdmin(supabaseAdmin, clientUserId)\n',
      '    const particulier = connu ? ((await compteDeCabinetOuSuperAdmin(supabaseAdmin, clientUserId)) ?? false) : await compteDeCabinetOuSuperAdmin(supabaseAdmin, clientUserId)\n',
    ]],
    scenario: 'la vérification d’un compte connu en panne (super_admins), le client d’un autre de ses dossiers : 500 qui le dit, rien d’écrit, rien d’attesté',
  },
  {
    slug: 'create-client-access', quoi: 'la vérification en panne qui rattache quand même',
    remplacements: [['    if (particulier === null) {', '    if (particulier === undefined) {']],
    scenario: 'la vérification du compte en panne (super_admins), rattachement confirmé : 500 qui le dit, rien d’écrit, le compte intact',
  },
  // LE LIEN D'UN COMPTE AVEC CE CABINET, LU AVEC SON ERREUR (le « À REVOIR » de 23-Q2), dans les deux fonctions : chacune
  // des trois lectures d'`appartientDejaAuCabinet` en panne de nouveau prise pour un « non », et la panne qui laisse
  // passer le refus d'un compte inconnu (sa confirmation, dans l'onglet Accès) au lieu du 500.
  ...([
    ['create-client-access', 'sans confirmation', 'le client d’un autre de ses dossiers', 'un membre de son équipe'],
    ['create-team-member', '', 'le client du dossier', 'un membre de son équipe'],
  ] as const).flatMap(([slug, forme, client, membre]): DefautPlante[] => {
    const scenario = (table: string, quoi: string) => slug === 'create-client-access'
      ? `le lien du compte avec ce cabinet illisible (${table}), pour ${quoi}, ${forme} : 500 qui le dit, sans marqueur, rien d’écrit, le compte intact`
      : `le lien du compte avec ce cabinet illisible (${table}), pour ${quoi} : 500 qui le dit, personne n’est ajouté, aucun compte touché`
    return [
      {
        slug, quoi: 'la lecture des dossiers du cabinet en panne prise pour un « non »',
        remplacements: [['  if (erreurDossiers) return null\n', '']],
        scenario: scenario('dossiers', client),
      },
      {
        slug, quoi: 'la lecture des accès du compte en panne prise pour un « non »',
        remplacements: [['    if (erreurAcces) return null\n', '']],
        scenario: scenario('memberships', client),
      },
      {
        slug, quoi: 'la lecture de l’équipe en panne prise pour un « non »',
        remplacements: [['  if (erreurEquipe) return null\n', '']],
        scenario: scenario('cabinet_admins', membre),
      },
      {
        slug, quoi: 'le lien illisible qui retombe sur le refus d’un compte inconnu',
        remplacements: [['    if (connu === null) {', '    if (connu === undefined) {']],
        scenario: scenario('memberships', client),
      },
    ]
  }),
  // UN COMPTE CLIENT D'UN AUTRE CABINET N'ENTRE PAS DANS L'ÉQUIPE (23Q2-Q2) : le contrôle oublié, l'équipe écrite avant
  // lui, sa panne prise pour un « non », le cabinet de l'appelant comparé au lieu du cabinet visé, tout accès client pris
  // pour un accès ailleurs, et la phrase qui dirait la relation du compte avec un autre cabinet.
  {
    slug: 'create-team-member', quoi: 'le client d’un autre cabinet admis (le contrôle oublié)',
    remplacements: [['    if (clientAilleurs) {\n', '    if (false) {\n']],
    scenario: 'le client d’un autre de ses dossiers, client aussi d’un autre cabinet (rattaché sur confirmation, 23-Q2) : 409, une phrase qui ne dit ni quel cabinet ni qu’il y est client, rien d’écrit, le compte intact',
  },
  {
    slug: 'create-team-member', quoi: 'l’équipe écrite avant le contrôle',
    remplacements: [[
      '    const clientAilleurs = await accesClientDansUnAutreCabinet(admin, userId, cabinetId)\n',
      '    await admin.from("cabinet_admins").insert({ user_id: userId, cabinet_id: cabinetId, role, email })\n'
      + '    const clientAilleurs = await accesClientDansUnAutreCabinet(admin, userId, cabinetId)\n',
    ]],
    scenario: 'le client du dossier, client aussi d’un autre cabinet : 409, une phrase qui ne dit ni quel cabinet ni qu’il y est client, rien d’écrit, le compte intact',
  },
  {
    slug: 'create-team-member', quoi: 'la vérification d’un accès ailleurs en panne prise pour un « non »',
    remplacements: [['  if (erreurAilleurs || !acces) return null\n', '  if (!acces) return false\n']],
    scenario: 'la vérification d’un accès dans un autre cabinet en panne : 500 qui le dit, personne n’est ajouté, aucun compte touché',
  },
  {
    slug: 'create-team-member', quoi: 'le cabinet de l’appelant comparé au lieu du cabinet visé',
    remplacements: [[
      'await accesClientDansUnAutreCabinet(admin, userId, cabinetId)',
      'await accesClientDansUnAutreCabinet(admin, userId, adminRow?.cabinet_id ?? cabinetId)',
    ]],
    scenario: 'super-admin, chef du premier cabinet, pour l’autre : un compte client de cet autre cabinet seulement y entre sur confirmation, tel qu’il est',
  },
  {
    slug: 'create-team-member', quoi: 'tout accès client pris pour un accès ailleurs (le dossier comparé au cabinet)',
    remplacements: [['    .neq("dossiers.cabinet_id", cabinetId)\n', '    .neq("dossier_id", cabinetId)\n']],
    scenario: 'le client de deux dossiers de ce cabinet : repris sur confirmation, tel qu’il est — seul un accès dans un AUTRE cabinet le retient',
  },
  // LE CLIENT D'UN DOSSIER DE CE CABINET N'ENTRE DANS L'ÉQUIPE QU'APRÈS UNE CONFIRMATION (23Q2Q2-Q1) : la confirmation
  // oubliée, l'équipe écrite avant elle, la confirmation admise sous une autre forme, la ligne d'équipe en panne prise pour
  // un « non », et le marqueur posé sur le membre d'une équipe.
  {
    slug: 'create-team-member', quoi: 'le client de ce cabinet admis sans confirmation',
    remplacements: [['    if (!membre && !entreeConfirmee) {\n', '    if (false) {\n']],
    scenario: 'le client du dossier, sans confirmation : 409, la phrase et son marqueur, personne n’entre, le compte intact',
  },
  {
    slug: 'create-team-member', quoi: 'l’équipe écrite avant la confirmation',
    remplacements: [[
      '    const membre = await ligneDEquipe(admin, userId)\n',
      '    await admin.from("cabinet_admins").insert({ user_id: userId, cabinet_id: cabinetId, role, email })\n'
      + '    const membre = await ligneDEquipe(admin, userId)\n',
    ]],
    scenario: 'le client d’un autre de ses dossiers, rattaché sur confirmation (23-Q2), sans confirmation : 409, la phrase et son marqueur, personne n’entre, le compte intact',
  },
  {
    slug: 'create-team-member', quoi: 'la confirmation admise en texte',
    remplacements: [
      ['  if (!booleenOuAbsent(confirmationLue)) {\n', '  if (false) {\n'],
      ['  const entreeConfirmee = confirmationLue === true\n', '  const entreeConfirmee = !!confirmationLue\n'],
    ],
    scenario: 'la confirmation de l’entrée reçue en texte (« oui ») : 400 en français, aucun compte cherché, personne n’entre',
  },
  {
    slug: 'create-team-member', quoi: 'la ligne d’équipe en panne prise pour un « non »',
    remplacements: [['  if (erreurLigne) return null\n', '']],
    scenario: 'la ligne d’équipe illisible, pour le client du dossier, sans confirmation : 500 qui le dit, sans marqueur, personne n’entre',
  },
  {
    slug: 'create-team-member', quoi: 'le marqueur posé sur le membre d’une équipe',
    remplacements: [['    if (!membre && !entreeConfirmee) {\n', '    if (!entreeConfirmee) {\n']],
    scenario: 'un membre déjà dans l’équipe : 409, rien n’a changé, son mot de passe non plus',
  },
  {
    slug: 'create-team-member', quoi: 'l’adresse du client écrite au journal avant le refus',
    remplacements: [['    if (!membre && !entreeConfirmee) {\n', '    if (!membre && !entreeConfirmee) {\n      console.log("entrée à confirmer :", email)\n']],
    scenario: 'le client du dossier, la confirmation à false : 409, la phrase et son marqueur, personne n’entre',
  },
  {
    slug: 'create-team-member', quoi: 'la phrase qui dit que le compte est client d’un autre cabinet',
    remplacements: [[
      '"Ce compte ne peut pas entrer dans l\'équipe de ce cabinet, et rien n\'y a été changé.',
      '"Ce compte ne peut pas entrer dans l\'équipe de ce cabinet : il est client d\'un autre cabinet, et rien n\'y a été changé.',
    ]],
    scenario: 'un membre de son équipe, client d’un autre cabinet : 409, une phrase qui ne dit ni quel cabinet ni qu’il y est client, rien d’écrit, le compte intact',
  },
  // Le défaut 23.5 (10/10/2026) : « déjà inscrit » lu au STATUT. Le service rend 422 aussi pour un mot de passe que la
  // règle du projet refuse : la fonction cherchait alors un compte qui n'existe pas, puis disait « Un compte existe
  // déjà… ». Remis dans chacune des trois fonctions, il doit faire tomber le refus du mot de passe ; remis au MESSAGE, la
  // reconnaissance au code sous un message neutre ; et le refus du mot de passe oublié retombe sur le chemin d'avant.
  ...(['create-client-access', 'create-team-member'] as const).map((slug): DefautPlante => ({
    slug, quoi: '« déjà inscrit » de nouveau lu au statut 422',
    remplacements: [['} else if (adresseDejaInscrite(createError)) {', '} else if (createError?.status === 422) {']],
    scenario: 'le service refuse le mot de passe (une sorte de caractères manque) : 400, dit en français, aucun compte cherché, rien d’écrit',
  })),
  {
    slug: 'create-cabinet', quoi: '« déjà inscrit » de nouveau lu au statut 422',
    remplacements: [['    if (adresseDejaInscrite(createError)) {', '    if (createError?.status === 422) {']],
    scenario: 'le service refuse le mot de passe (une sorte de caractères manque) : 400, dit en français, aucun compte cherché, rien d’écrit',
  },
  {
    slug: 'create-client-access', quoi: '« déjà inscrit » de nouveau lu dans le message',
    remplacements: [['} else if (adresseDejaInscrite(createError)) {', '} else if (/already|exist|registered|duplicate/i.test(createError?.message ?? "")) {']],
    scenario: 'l’adresse déjà inscrite se reconnaît à son code (email_exists), sous un message que la fonction ne lit pas',
  },
  // Le refus qu'elles ne reconnaissent pas, de nouveau rendu tel quel (relecture adverse du parcours « un cabinet neuf »,
  // 12/12/2026) : le message anglais du service, puis celui de la base entre parenthèses.
  ...(['create-cabinet', 'create-team-member'] as const).flatMap((slug): DefautPlante[] => [
    {
      slug, quoi: 'le message anglais du service de nouveau rendu',
      remplacements: [['    const refus = refusDuCompteNonReconnu(createError)\n', '    const refus = { phrase: String(createError?.message), statut: 500 }\n']],
      scenario: slug === 'create-cabinet'
        ? 'le service refuse l’adresse (400, validation_failed) : 400 en français, le cabinet retiré, rien d’anglais'
        : 'le service refuse l’adresse (400, validation_failed) : 400 en français, aucun compte cherché, rien d’anglais',
    },
    {
      slug, quoi: 'le message anglais de la base de nouveau recopié entre parenthèses',
      remplacements: [['(code ${codeDe(insertError)}) :', '(${insertError.message}) :']],
      scenario: slug === 'create-cabinet'
        ? 'le chef refusé par la base sous un message anglais : la phrase de la fonction, sans lui'
        : 'l’équipe d’un compte neuf refusée sous un message anglais : la phrase de la fonction, sans lui',
    },
  ]),
  // Les mêmes, dans create-client-access (relecture adverse du 12/12/2026) : le message du service, celui de la base entre
  // parenthèses, seul, et celui de la recherche des comptes.
  {
    slug: 'create-client-access', quoi: 'le message anglais du service de nouveau rendu',
    remplacements: [['    const refus = refusDuCompteNonReconnu(createError)\n', '    const refus = { phrase: String(createError?.message), statut: 500 }\n']],
    scenario: 'le service refuse l’adresse (400, validation_failed) : 400 en français, aucun compte cherché, rien d’anglais',
  },
  {
    slug: 'create-client-access', quoi: 'le message anglais de la base de nouveau recopié entre parenthèses',
    remplacements: [['(code ${codeDe(membershipError)}) :', '(${membershipError.message}) :']],
    scenario: 'l’accès d’un compte neuf refusé sous un message anglais : la phrase de la fonction, sans lui, le compte retiré',
  },
  {
    slug: 'create-client-access', quoi: 'le message anglais de la base de nouveau rendu seul',
    remplacements: [["    return json({ error: `L'accès n'a pas pu être écrit : la base a refusé l'écriture (code ${codeDe(membershipError)}).", '    return json({ error: membershipError.message + `']],
    scenario: 'l’accès d’un compte repris refusé sous un message anglais : 500 en français, le compte intact',
  },
  {
    slug: 'create-client-access', quoi: 'le message anglais de la recherche des comptes de nouveau recopié',
    remplacements: [['(code ${codeDe(dernierListError)})', '(${String((dernierListError as { message?: unknown }).message)})']],
    scenario: 'la recherche du compte existant en panne sous un message anglais : 500 en français, sans lui',
  },
  {
    slug: 'create-team-member', quoi: 'le refus du mot de passe oublié',
    remplacements: [['    if (refusMotDePasse !== null) return json({ error: refusMotDePasse }, 400)\n', '']],
    scenario: 'le service refuse le mot de passe (divulgué) : 400, dit en français, aucun compte cherché, rien d’écrit',
  },
  {
    slug: 'taux-change-bce', quoi: 'le préflight oublié',
    remplacements: [['  if (req.method === "OPTIONS") {\n    return new Response("ok", { headers: corsHeaders })\n  }\n', '']],
    scenario: 'le préflight du navigateur passe, sans rien demander à personne',
  },
  // TAUX-CHANGE-BCE CONTRÔLE SON APPELANT (ligne 23.4, 12/11/2026) : une régression de chaque sorte — le contrôle
  // court-circuité (la clé anon historique repasse la passerelle et la fonction), le rattachement oublié (toute session
  // suffit), le corps lu avant le contrôle, la table des clients oubliée (le client d'un dossier perd sa conversion), un
  // rattachement illisible pris pour un refus.
  {
    slug: 'taux-change-bce', quoi: 'le contrôle de l’appelant court-circuité',
    remplacements: [['    const autorise = await appelantAutorise(', '    const autorise = true || await appelantAutorise(']],
    scenario: 'la clé anon historique, que la passerelle admet : 401, corps non lu, ni la BCE ni une écriture',
  },
  {
    slug: 'taux-change-bce', quoi: 'le rattachement oublié : toute session admise',
    remplacements: [['        return estRattache([chefs, clients, superAdmins])\n', '        return [chefs, clients, superAdmins].length > 0\n']],
    scenario: 'un compte inscrit seul : refusé',
  },
  {
    slug: 'taux-change-bce', quoi: 'le corps lu avant le contrôle',
    remplacements: [
      ['    const { devise, date } = (await req.json().catch(() => null)) ?? {}\n', ''],
      ['    const cleSecrete = cleSupabase("SUPABASE_SECRET_KEYS", Deno.env.get("SUPABASE_SECRET_KEYS"))\n',
        '    const { devise, date } = (await req.json().catch(() => null)) ?? {}\n    const cleSecrete = cleSupabase("SUPABASE_SECRET_KEYS", Deno.env.get("SUPABASE_SECRET_KEYS"))\n'],
    ],
    scenario: 'sans session, hors de la passerelle : la fonction refuse elle-même',
  },
  {
    slug: 'taux-change-bce', quoi: 'la table des clients oubliée',
    remplacements: [
      ['          admin.from("memberships").select("user_id", { count: "exact", head: true }).eq("user_id", id),\n', ''],
      ['        const [chefs, clients, superAdmins] = await Promise.all([', '        const [chefs, superAdmins] = await Promise.all(['],
      ['        return estRattache([chefs, clients, superAdmins])', '        return estRattache([chefs, superAdmins])'],
    ],
    scenario: 'client : le cours de la BCE, enregistré puis rendu',
  },
  {
    slug: 'taux-change-bce', quoi: 'un rattachement illisible pris pour un refus',
    remplacements: [["    throw new Error(`Rattachement de l'appelant invérifiable (code ${code}).`)\n", '']],
    scenario: 'un rattachement illisible : 500 qui le dit, jamais un passage — corps non lu',
  },
  // creation-des-acces#1 (relecture adverse du 26/12/2026) : un dossier conservé, un compte créé pour rien puis un 500.
  {
    slug: 'create-client-access', quoi: 'la conservation du dossier non lue avant de créer le compte',
    remplacements: [['  if (typeof jusquAu === "string" && /^\\d{4}-\\d{2}-\\d{2}$/.test(jusquAu)) {\n', '  if (false) {\n']] as [string, string][],
    scenario: 'un dossier conservé : 409 aux mots de la garde, avant tout compte créé ou cherché, rien d’écrit',
  },
  {
    slug: 'create-client-access', quoi: 'la conservation illisible prise pour aucune',
    remplacements: [['  if (conservationError) {\n', '  if (false) {\n']] as [string, string][],
    scenario: 'la conservation du dossier illisible : 500, rien d’écrit, aucun compte créé',
  },
  {
    slug: 'create-client-access', quoi: 'une conservation levée qui arrête encore l’accès',
    remplacements: [['    .is("levee_le", null)\n', '']] as [string, string][],
    scenario: 'une conservation levée n’arrête rien : l’accès s’ouvre',
  },
  {
    slug: 'create-client-access', quoi: 'la garde d’un dossier conservé, rencontrée à l’insertion, rendue en 500',
    remplacements: [['    if (jourDeLaConservation !== null) {\n', '    if (false) {\n']] as [string, string][],
    scenario: 'conservé entre la lecture et l’insertion : la garde de la base se dit en 409, à ses mots, le compte neuf retiré',
  },
  // creation-des-acces#2 (relecture adverse du 26/12/2026) : la recherche des comptes en panne dite comme un compte introuvable.
  {
    slug: 'create-team-member', quoi: 'la recherche des comptes en panne dite comme un compte introuvable',
    remplacements: [['      if (listError) { dernierListError = listError; break }\n', '      if (listError) break\n']] as [string, string][],
    scenario: 'la recherche du compte existant en panne : 500 qui le dit, personne n’est ajouté, aucun compte touché',
  },
  // assistant-plafond#2 (relecture adverse du 26/12/2026) : la consommation non notée dite « comptée au plafond ».
  {
    slug: 'agent-comptable', quoi: 'le refus du modèle dit compté, sa consommation non notée',
    remplacements: [['${consommationNotee ? CONSOMMATION_DEJA_COMPTEE : REFUS_CONSOMMATION_NON_NOTEE}` }, 502)\n      }\n\n      if (response.stop_reason === "pause_turn")',
      '${CONSOMMATION_DEJA_COMPTEE}` }, 502)\n      }\n\n      if (response.stop_reason === "pause_turn")']] as [string, string][],
    scenario: `${CONSOMMATION_NON_NOTEE_DITE} — un refus du modèle (502) (ASSIST-Q1)`,
  },
  {
    slug: 'agent-comptable', quoi: 'la réponse coupée dite comptée, sa consommation non notée',
    remplacements: [['plus précise. ${consommationNotee ? CONSOMMATION_DEJA_COMPTEE : REFUS_CONSOMMATION_NON_NOTEE}`', 'plus précise. ${CONSOMMATION_DEJA_COMPTEE}`']] as [string, string][],
    scenario: `${CONSOMMATION_NON_NOTEE_DITE} — une réponse coupée (502) (ASSIST-Q1)`,
  },
  {
    slug: 'agent-comptable', quoi: 'l’appel interrompu dit compté, sa borne non notée',
    remplacements: [['      enVolNote = await noterConsommation(', '      await noterConsommation(']] as [string, string][],
    scenario: `${CONSOMMATION_NON_NOTEE_DITE} — un appel interrompu (500) (ASSIST-Q1)`,
  },
  // extract-piece-1#1 (relecture adverse du 26/12/2026) : un appel de la lecture sans borne, jusqu'au mur de la plateforme. Le scénario
  // juge d'une course contre une minuterie de dix secondes du harnais : la source mutée ne répond jamais.
  {
    slug: 'extract-piece', quoi: 'Textract appelé sans borne',
    remplacements: [['      const ouverture = appelDeLaLecture((signal) => textract.send(new DetectDocumentTextCommand({ Document: { Bytes: fileBytes } }), { abortSignal: signal }), finLecture)\n',
      '      const ouverture = textract.send(new DetectDocumentTextCommand({ Document: { Bytes: fileBytes } }))\n']] as [string, string][],
    scenario: `${APPEL_DE_LA_LECTURE_SANS_REPONSE} — Textract, une image`,
  },
  {
    slug: 'extract-piece', quoi: 'le dépôt temporaire de S3 sans borne',
    remplacements: [['  await appelDeLaLecture((signal) => s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: fileBytes, ContentType: "application/pdf" }), { abortSignal: signal }), finLecture)\n',
      '  await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: fileBytes, ContentType: "application/pdf" }))\n']] as [string, string][],
    scenario: `${APPEL_DE_LA_LECTURE_SANS_REPONSE} — S3, le dépôt temporaire d’un PDF`,
  },
  {
    slug: 'extract-piece', quoi: 'l’abandon d’un appel dit en anglais, sans la phrase de la lecture',
    remplacements: [['    const err = levee instanceof AppelSansReponse ? new ErreurDeLaLecture(LECTURE_SANS_REPONSE) : levee\n', '    const err = levee\n']] as [string, string][],
    scenario: `${APPEL_DE_LA_LECTURE_SANS_REPONSE} — Textract, une image`,
  },
  // diff-33#1 (relecture adverse du 01/01/2027) : l'appel sans réponse rendu sans le code de la lecture passagère — receive-email
  // déposait alors sans lecture (LECTURE_SANS_REPONSE_DERRIERE_LA_RECEPTION le juge sur la vraie extract-piece) ; et le code donné à
  // toute erreur de la lecture, la pagination trop longue d'un document comprise.
  {
    slug: 'extract-piece', quoi: 'l’appel sans réponse rendu sans le code de la lecture passagère',
    remplacements: [['    if (levee instanceof AppelSansReponse) return json({ error: message, code: CODE_DE_LA_LECTURE_PASSAGERE }, 500)\n', '']] as [string, string][],
    scenario: `${APPEL_DE_LA_LECTURE_SANS_REPONSE} — Textract, une image`,
  },
  {
    slug: 'extract-piece', quoi: 'le code de la lecture passagère donné à toute erreur de la lecture',
    remplacements: [['      return json({ error: message }, 500)\n    }\n    const echec', '      return json({ error: message, code: CODE_DE_LA_LECTURE_PASSAGERE }, 500)\n    }\n    const echec']] as [string, string][],
    scenario: PAGINATION_AU_DELA_DE_LA_BORNE,
  },
  // extract-piece-1#2 (relecture adverse du 26/12/2026) : le service d'authentification en panne pris pour un jeton refusé.
  ...(['extract-piece', 'taux-change-bce'] as const).map((slug) => ({
    slug, quoi: 'la panne du service d’authentification prise pour un jeton refusé',
    remplacements: [['        if (sessionInverifiable(error)) throw new Error(SESSION_INVERIFIABLE)\n', '']] as [string, string][],
    scenario: slug === 'extract-piece' ? `${SESSION_INVERIFIABLE_A_LA_LECTURE} (une réponse 503)` : SESSION_INVERIFIABLE_AU_COURS,
  })),
  {
    slug: 'extract-piece', quoi: 'un statut 503 du service d’authentification lu comme un refus',
    remplacements: [['  return statut === 0 || statut === 429 || statut >= 500\n', '  return statut === 0 || statut === 429\n']] as [string, string][],
    scenario: `${SESSION_INVERIFIABLE_A_LA_LECTURE} (une réponse 503)`,
  },
  {
    slug: 'extract-piece', quoi: 'aucune réponse du service d’authentification lue comme un refus',
    remplacements: [['  return statut === 0 || statut === 429 || statut >= 500\n', '  return statut === 429 || statut >= 500\n']] as [string, string][],
    scenario: `${SESSION_INVERIFIABLE_A_LA_LECTURE} (aucune réponse)`,
  },
  {
    slug: 'plateforme-agreee', quoi: 'le secret de la connexion rendu à l’écran',
    remplacements: [['    client_id: c.client_id,\n    organisation_id: c.organisation_id,', '    client_id: c.client_secret,\n    organisation_id: c.organisation_id,']],
    scenario: 'chef : le statut de la connexion, jamais son secret',
  },
  // LES FONCTIONS DE LA VENTE ACCEPTENT LE CLIENT (espace client, étape P3) : une régression de chaque sorte — le
  // contrôle retiré, une lecture avant lui, une action du cabinet ouverte au client, une base en panne prise pour un
  // accord, l'auteur d'une transmission oublié, le plafond d'e-mails relâché d'un cran ou compté sur le jour UTC.
  {
    slug: 'superpdp-credentials', quoi: 'le contrôle des droits retiré',
    remplacements: [['  if (!actionPermise(QUI_PEUT_QUOI, action, lus.droits)) {', '  if (false) {']],
    scenario: 'status — client du dossier sans droit : refusé (404) avant toute lecture, tout secret et toute dépense',
  },
  {
    slug: 'plateforme-agreee', quoi: 'la connexion (son secret) lue avant les droits',
    remplacements: [[
      '  const lus = await droitsDeLAppelant(supabaseAsCaller, dossierId)\n',
      '  await admin.from("connexions_plateformes").select(COLONNES).eq("dossier_id", dossierId).maybeSingle()\n  const lus = await droitsDeLAppelant(supabaseAsCaller, dossierId)\n',
    ]],
    scenario: 'statut — compte rattaché à rien : refusé (404) avant toute lecture, tout secret et toute dépense',
  },
  {
    slug: 'plateforme-agreee', quoi: 'la réception des achats ouverte au client « Ventes »',
    remplacements: [['  lister: "cabinet",', '  lister: "ventes",']],
    scenario: 'lister — client « Ventes » : refusé (404) avant toute lecture, tout secret et toute dépense',
  },
  // LA RÉCEPTION PAR LE CLIENT « ACHATS » (étape B4r) : la case non exigée. Les ventes demandées, le point de reprise du
  // cabinet lu et l'acheteur non vérifié se plantent dans la source dont l'auteur des connexions est levé, la seule où la
  // relève du client aboutit (auteurDesConnexionsHttp.test.ts).
  {
    slug: 'plateforme-agreee', quoi: 'la case « Achats » non exigée',
    remplacements: [['  if (!achats.achats) return json({ error: "Dossier introuvable." }, 404)\n', '']],
    scenario: 'lister_achats — client « Achats » sur la base d’avant B1 (sans la case) : refusé (404) avant toute lecture, tout secret et toute dépense',
  },
  {
    slug: 'superpdp-credentials', quoi: 'une base en panne prise pour un accord',
    remplacements: [[
      '      return { illisible: typeof code === "string" && /^[A-Za-z0-9_]{1,40}$/.test(code) ? `code ${code}` : "erreur de la base" }',
      '      return { droits: { cabinet: true, membre: true, ventes: true, banque: true } }',
    ]],
    scenario: 'le contrôle des droits en panne : 503 qui le dit, rien de lu',
  },
  {
    slug: 'superpdp-emit', quoi: 'l’auteur de la transmission oublié',
    remplacements: [['        cree_par: callerData.user.id,\n', '']],
    scenario: 'client « Ventes » : sa facture part, et la transmission réservée porte son compte (cree_par)',
  },
  {
    slug: 'send-email', quoi: 'la relance de pièces ouverte au client',
    remplacements: [['  relance_pieces: "cabinet",', '  relance_pieces: "ventes",']],
    scenario: 'relance_pieces — client « Ventes » : refusé (404) avant toute lecture, tout secret et toute dépense',
  },
  // L'EXPÉDITEUR ET L'OBJET (relecture adverse de sécurité des Edge Functions, 27/11/2026) : le nom recopié tel quel dans
  // `From`, comme avant la correction ; ses guillemets laissés ; l'objet qui garde ses retours à la ligne.
  {
    slug: 'send-email', quoi: 'le nom de l’émetteur recopié tel quel dans l’en-tête From',
    remplacements: [['    from: expediteurDeLEmail(nomExpediteur),', '    from: `${nomExpediteur} <contact@${DOMAINE_ENVOI}>`,']],
    scenario: 'client « Ventes » : un nom d’émetteur à virgule, guillemets, adresse et retour à la ligne part en UNE boîte, l’objet sur une ligne',
  },
  {
    slug: 'send-email', quoi: 'les guillemets du nom laissés dans la chaîne entre guillemets',
    remplacements: [['.replace(/[<>"\\\\]/g, "")', '.replace(/[<>\\\\]/g, "")']],
    scenario: 'client « Ventes » : un nom d’émetteur à virgule, guillemets, adresse et retour à la ligne part en UNE boîte, l’objet sur une ligne',
  },
  {
    slug: 'send-email', quoi: 'l’objet qui garde ses retours à la ligne',
    remplacements: [['  objet = objetDeLEmail(objet)\n', '']],
    scenario: 'le cabinet : un nom de cabinet et un nom de dossier faits de blancs et de retours à la ligne : signé « Votre cabinet comptable », entre guillemets, l’objet sur une ligne',
  },
  // LE NOM QUE LA FACTURE IMPRIME (FACT-Q2) ET LA FACTURE QU'UN AVOIR CORRIGE (FACT-Q3), réponses du cabinet du 27/11/2026 :
  // l'expéditeur, puis la signature et l'objet, revenus au nom interne recopié ; le drapeau illisible pris pour « d'avant » ;
  // l'avoir ordinaire qui ne cite plus sa facture ; la facture corrigée lue hors du dossier de la requête.
  {
    slug: 'send-email', quoi: 'l’expéditeur d’une facture figée sous le nom interne recopié',
    remplacements: [['    nomExpediteur = nomDeLEmetteur(factureData as FactureRow) ?? dossierRow.nom', '    nomExpediteur = factureData.emetteur_nom ?? dossierRow.nom']],
    scenario: 'le cabinet : l’e-mail d’une facture figée part sous sa dénomination figée — objet, signature, expéditeur (FACT-Q2)',
  },
  {
    slug: 'send-email', quoi: 'l’objet et la signature d’une facture figée sous le nom interne recopié',
    remplacements: [['  const emetteur = nomDeLEmetteur(facture) ?? "Le cabinet"', '  const emetteur = facture.emetteur_nom ?? "Le cabinet"']],
    scenario: 'client « Ventes » : l’e-mail d’une facture figée part sous sa dénomination figée — objet, signature, expéditeur (FACT-Q2)',
  },
  {
    slug: 'send-email', quoi: 'la dénomination imprimée d’une facture d’avant',
    remplacements: [['  if (f.mentions_figees === true && typeof denomination', '  if (typeof denomination']],
    scenario: 'une facture d’avant : son emetteur_nom, même si une dénomination traîne dans sa ligne (FACT-Q2)',
  },
  {
    slug: 'send-email', quoi: 'le drapeau des mentions figées illisible pris pour « d’avant »',
    remplacements: [['  return typeof f.mentions_figees === "boolean"\n    ? null', '  return f.mentions_figees !== "jamais"\n    ? null']],
    scenario: 'le drapeau des mentions figées non rendu : 503 qui le dit, rien d’envoyé (FACT-Q2)',
  },
  {
    slug: 'send-email', quoi: 'l’avoir d’une facture ordinaire qui ne la cite pas',
    remplacements: [['  const corrigee = typeLabel === "Avoir" && origine ?', '  const corrigee = typeLabel === "Avoir" && origine?.acompte ?']],
    scenario: 'un avoir : il cite la facture qu’il corrige, dans l’objet et le corps (FACT-Q3)',
  },
  // L'ISSUE D'UN ENVOI ET LE JOURNAL D'APRÈS L'ENVOI (relecture adverse de send-email, 12/12/2026) : l'erreur sans statut de
  // Resend prise pour un refus, comme hier ; un 5xx pris pour un refus ; l'exception du client laissée filer ; le message de la
  // base recopié au journal.
  {
    // Planté dans le juge du refus, que les deux états de la constante ENVOIS_RESERVES_EN_BASE consultent (levée depuis 321).
    slug: 'send-email', quoi: 'l’erreur de Resend sans statut dite « Échec de l’envoi »',
    remplacements: [['  return typeof name === "string" && REFUS_DE_RESEND.has(name)', '  return true']],
    scenario: 'Resend sans réponse lisible (application_error, sans statut) : 502 qui dit l’issue inconnue, jamais « Échec », l’envoi noté comme tel au journal (MAIL-ISSUE-Q1)',
  },
  // MAIL-DEST-Q1 (A) : la garde du client retirée, ou qui ne regarde plus l'adresse, le message ou le dossier du contact.
  {
    slug: 'send-email', quoi: 'le client envoie à une adresse que la base ne connaît pas',
    remplacements: [['    if (!adresseConnue(adresse, connues.adresses)) return json({ error: REFUS_D_UNE_ADRESSE_INCONNUE }, 400)\n', '']],
    scenario: 'client « Ventes » : une adresse que la base ne connaît pas pour cette facture : 400, rien d’envoyé (MAIL-DEST-Q1)',
  },
  {
    slug: 'send-email', quoi: 'le message du client sans borne',
    remplacements: [['    if (refusMessage) return json({ error: refusMessage }, 400)\n', '']],
    scenario: 'client « Ventes » : un message de 2 001 caractères : 400 qui le dit, rien d’envoyé (MAIL-DEST-Q1)',
  },
  {
    slug: 'send-email', quoi: 'le contact lu hors du dossier de la requête',
    remplacements: [['      .eq("id", lu.contact_id).eq("dossier_id", dossierId).maybeSingle()', '      .eq("id", lu.contact_id).maybeSingle()']],
    scenario: 'client « Ventes » : le contact d’un AUTRE dossier ne rend pas son adresse connue : 400, rien d’envoyé (MAIL-DEST-Q1)',
  },
  {
    slug: 'send-email', quoi: 'la garde du client appliquée au cabinet',
    remplacements: [['  if (!lus.droits.cabinet) {\n    const refusMessage', '  if (true) {\n    const refusMessage']],
    scenario: 'le cabinet reste libre : une adresse que la base ne connaît pas, un message de 2 001 caractères — l’e-mail part (MAIL-DEST-Q1)',
  },
  // MAIL-EXPED-Q1 (A) : la relance de pièces de nouveau sous le nom interne du dossier.
  {
    slug: 'send-email', quoi: 'la relance de pièces sous le nom interne du dossier',
    remplacements: [['    nomExpediteur = await nomDuCabinetQuiSigne(admin, dossierId)\n  }\n', '  }\n']],
    scenario: 'le cabinet : la relance de pièces part sous le nom du cabinet, jamais le nom interne du dossier (MAIL-EXPED-Q1)',
  },
  // EDGE-TIERS (A) : le texte de Resend de nouveau à l'écran.
  {
    slug: 'send-email', quoi: 'le texte d’un refus de Resend de nouveau à l’écran',
    remplacements: [["a refusé l'e-mail (code ${code}).", "a refusé l'e-mail (${String((sendError as { message?: unknown }).message)})."]],
    scenario: 'Resend refuse (422) : 502 « Échec de l’envoi » en français, le code seul, jamais le texte de Resend ; l’e-mail n’est pas parti, rien de journalisé (EDGE-TIERS)',
  },
  {
    slug: 'send-email', quoi: 'un 5xx de Resend pris pour un refus',
    remplacements: [['return statusCode >= 400 && statusCode <= 499', 'return statusCode >= 400 && statusCode <= 599']],
    scenario: 'Resend en erreur interne (500) : 502 qui dit l’issue inconnue, l’envoi noté comme tel au journal (MAIL-ISSUE-Q1)',
  },
  {
    slug: 'send-email', quoi: 'l’exception du client Resend laissée filer',
    remplacements: [['  } catch (exception) {\n', '  } catch (exception) {\n    throw exception\n']],
    scenario: 'le client Resend qui lève : 502 en JSON qui dit l’issue inconnue, jamais un 500 brut, l’envoi noté comme tel au journal (MAIL-ISSUE-Q1)',
  },
  {
    slug: 'send-email', quoi: 'le message de la base recopié au journal après l’envoi',
    remplacements: [['mais non journalisé (${genreDeLErreur(erreurJournal)})', 'mais non journalisé : ${erreurJournal.message}']],
    scenario: 'le journal des envois refusé après l’envoi : 200, le refus dit au journal sous son code, jamais son message',
  },
  {
    slug: 'send-email', quoi: 'la facture corrigée lue hors du dossier de la requête',
    // Les deux lectures de la facture corrigée — la marque d'acompte, gardée, et le numéro — ensemble : l'une retient l'autre.
    remplacements: [
      ['.eq("id", facture.facture_origine_id).eq("dossier_id", dossierId).maybeSingle()', '.eq("id", facture.facture_origine_id).maybeSingle()'],
      ['.eq("id", marque.facture_origine_id).eq("dossier_id", dossierId).maybeSingle()', '.eq("id", marque.facture_origine_id).maybeSingle()'],
    ],
    scenario: 'un avoir dont la facture corrigée est d’un autre dossier : 503, jamais le numéro d’une facture d’ailleurs (FACT-Q3)',
  },
  {
    slug: 'send-email', quoi: 'la facture corrigée illisible qui laisse partir l’avoir',
    remplacements: [['    if ("erreur" in corrigee) {\n      return json({ error: corrigee.erreur }, 503)\n    }\n', '    if (false) {\n      return json({ error: "jamais" }, 503)\n    }\n']],
    scenario: 'un avoir dont la facture corrigée ne se lit pas (erreur de la base) : 503 qui le dit, rien d’envoyé (FACT-Q3)',
  },
  // L'IDENTIFIANT RENDU PAR SUPER PDP (relecture adverse de sécurité des Edge Functions, 27/11/2026) : un élément sans
  // identifiant lisible gardé ; la pagination qui suit un dernier identifiant illisible.
  {
    slug: 'superpdp-sync', quoi: 'un identifiant illisible gardé dans la liste',
    remplacements: [['        if (!identifiantLisible(id)) {\n', '        if (id === undefined) {\n']],
    scenario: 'des identifiants illisibles dans la liste : écartés et comptés, ni adresse ni chemin, la facture 7 seule importée',
  },
  // CABNEUF-Q1 (A), 14/12/2026 : le cabinet créé par erreur part avec son chef, sur sa confirmation seulement.
  {
    slug: 'delete-cabinet', quoi: 'le chef retiré sans la confirmation de son adresse',
    remplacements: [['    if ((chefConfirmeLu ?? "").trim().toLowerCase() !== chef.email.toLowerCase()) {\n', '    if (false) {\n']],
    scenario: SUPPRESSION_SANS_CONFIRMATION_DU_CHEF,
  },
  {
    slug: 'delete-cabinet', quoi: 'le chef non rétabli quand la base refuse le cabinet',
    remplacements: [['  if (deleteError && chefRetire !== null) {\n', '  if (false) {\n']],
    scenario: SUPPRESSION_REFUSEE_APRES_LE_CHEF,
  },
  {
    slug: 'delete-cabinet', quoi: 'le compte du chef retiré alors qu’il sert ailleurs',
    remplacements: [['  if (ailleurs) return `Le compte de', '  if (false) return `Le compte de']],
    scenario: SUPPRESSION_D_UN_CHEF_QUI_SERT_AILLEURS,
  },
  {
    slug: 'delete-cabinet', quoi: 'le compte du chef laissé derrière le cabinet',
    remplacements: [['    const { error } = await admin.auth.admin.deleteUser(chef.user_id)\n', '    const error = null\n']],
    scenario: SUPPRESSION_AVEC_SON_CHEF,
  },
  // SPDP-Q2 (A), 14/12/2026 : le résumé sous une clé tirée au hasard, sans écrasement, retiré sur un refus rendu seulement.
  {
    slug: 'superpdp-sync', quoi: 'le résumé retiré sans réponse de la base',
    remplacements: [['          if (!refusRenduParLaBase(insertError)) {\n', '          if (false) {\n']],
    scenario: SYNC_SANS_REPONSE_DE_LA_BASE,
  },
  {
    slug: 'superpdp-sync', quoi: 'le résumé d’une pièce refusée laissé',
    remplacements: [['          const laisse = !(await retirerLeResume(admin, path))\n', '          const laisse = false\n']],
    scenario: SYNC_D_UNE_PIECE_REFUSEE,
  },
  {
    slug: 'superpdp-sync', quoi: 'le message de la base rendu au refus de la pièce',
    remplacements: [['la pièce n\'a pas pu être écrite (${code}).', 'la pièce n\'a pas pu être écrite (${insertError.message}).']],
    scenario: SYNC_D_UNE_PIECE_REFUSEE,
  },
  {
    slug: 'superpdp-sync', quoi: 'le résumé sous la clé fixe d’hier',
    remplacements: [['        const path = cleDuFichierDepose(dossierId, Date.now(), "text/plain")\n', '        const path = `${dossierId}/superpdp-${item.id}.txt`\n']],
    scenario: 'une facture reçue : un résumé déposé et une pièce « à valider »',
  },
  {
    slug: 'superpdp-sync', quoi: 'la page suivante demandée après un identifiant illisible',
    remplacements: [['      if (!identifiantLisible(dernier) || (avant !== undefined && dernier >= avant) || aTraiter.length === MAX_FACTURES_PAR_SYNC) {\n', '      if ((avant !== undefined && (dernier as number) >= avant) || aTraiter.length === MAX_FACTURES_PAR_SYNC) {\n']],
    scenario: 'un dernier identifiant illisible : la page suivante ne se demande pas',
  },
  // superpdp-sync#1 (relecture adverse du 01/01/2027) : la relève des seules cent plus récentes, ou coupée sans le dire.
  {
    slug: 'superpdp-sync', quoi: 'la page suivante demandée vers les identifiants plus grands, comme hier',
    remplacements: [['      if (avant !== undefined) url.searchParams.set("ending_before_id", String(avant))\n', '      if (avant !== undefined) url.searchParams.set("starting_after_id", String(avant))\n']],
    scenario: `${RELEVE_DE_SUPER_PDP} — les plus anciennes, au-delà des cent plus récentes déjà importées, s’importent`,
  },
  {
    slug: 'superpdp-sync', quoi: 'la borne des cent factures nouvelles qui coupe sans le dire',
    remplacements: [['        if (aTraiter.length === MAX_FACTURES_PAR_SYNC) {\n          coupure = "nouvelles"\n', '        if (aTraiter.length === MAX_FACTURES_PAR_SYNC) {\n']],
    scenario: `${RELEVE_DE_SUPER_PDP} — la cent unième facture nouvelle au milieu d’une page : la relève s’y arrête et le dit`,
  },
  {
    slug: 'superpdp-sync', quoi: 'une page de plus demandée les cent factures nouvelles déjà rassemblées',
    remplacements: [[' || aTraiter.length === MAX_FACTURES_PAR_SYNC) {\n        coupure = aTraiter.length === MAX_FACTURES_PAR_SYNC ? "nouvelles" : "historique"\n        break\n      }\n      avant = dernier', ') {\n        coupure = aTraiter.length === MAX_FACTURES_PAR_SYNC ? "nouvelles" : "historique"\n        break\n      }\n      avant = dernier']],
    scenario: `${RELEVE_DE_SUPER_PDP} — au-delà de cent factures nouvelles, la relève tronquée le dit`,
  },
  {
    slug: 'superpdp-sync', quoi: 'la relève coupée qui ne se dit pas dans les erreurs',
    remplacements: [['    if (coupure === "nouvelles") {\n', '    if (false) {\n']],
    scenario: `${RELEVE_DE_SUPER_PDP} — au-delà de cent factures nouvelles, la relève tronquée le dit`,
  },
  // jourd-5#1, jourd-6#1 : une coupure qu'une relance ne fait pas avancer, dite comme si elle le faisait.
  {
    slug: 'superpdp-sync', quoi: 'la coupure à vingt pages qui promet qu’une relance les importera',
    remplacements: [['        coupure = page === PAGES_PAR_SYNC ? "historique" : "lenteur"\n', '        coupure = page === PAGES_PAR_SYNC ? "nouvelles" : "lenteur"\n']],
    scenario: `${RELEVE_DE_SUPER_PDP} — cent factures anciennes au-delà de la vingtième page : aucune importée, la relance dite sans effet`,
  },
  {
    slug: 'superpdp-sync', quoi: 'la page qui ne recule pas, qui promet qu’une relance les importera',
    remplacements: [['        coupure = aTraiter.length === MAX_FACTURES_PAR_SYNC ? "nouvelles" : "historique"\n', '        coupure = "nouvelles"\n']],
    scenario: `${RELEVE_DE_SUPER_PDP} — une page suivante qui ne recule pas : la relève s’arrête et le dit`,
  },
  {
    slug: 'superpdp-sync', quoi: 'la lenteur de Super PDP dite comme la borne des pages',
    remplacements: [['        coupure = page === PAGES_PAR_SYNC ? "historique" : "lenteur"\n', '        coupure = "historique"\n']],
    scenario: `${RELEVE_DE_SUPER_PDP} — Super PDP lente : la relève s’arrête avant le mur, le dit, et les détails suivent`,
  },
  {
    slug: 'superpdp-sync', quoi: 'la relève sans borne de pages',
    remplacements: [['      if (page === PAGES_PAR_SYNC || ', '      if (']],
    scenario: `${RELEVE_DE_SUPER_PDP} — vingt pages lues, toutes connues, la relève coupée le dit, sans promettre qu’une relance ira plus loin`,
  },
  {
    slug: 'superpdp-sync', quoi: 'la relève qui suit une page qui ne recule pas',
    remplacements: [['(avant !== undefined && dernier >= avant) || ', '']],
    scenario: `${RELEVE_DE_SUPER_PDP} — une page suivante qui ne recule pas : la relève s’arrête et le dit`,
  },
  {
    slug: 'superpdp-sync', quoi: 'la relève qui ne regarde pas le mur',
    remplacements: [['(page > 0 && echeance - Date.now() < DELAI_APPEL_MS + RESTE_MINIMAL_D_UN_APPEL_MS)', 'false']],
    scenario: `${RELEVE_DE_SUPER_PDP} — Super PDP lente : la relève s’arrête avant le mur, le dit, et les détails suivent`,
  },
  // superpdp-sync#2 (relecture adverse du 01/01/2027) : un avoir importé avec ses montants, en confiance « haute ».
  {
    slug: 'superpdp-sync', quoi: 'les montants d’un avoir repris comme ceux d’une facture',
    remplacements: [['        const totaux = type.nature === "facture" ? inv.totals : undefined\n', '        const totaux = inv.totals\n']],
    scenario: `${TYPE_DU_DOCUMENT_DE_SUPER_PDP} — un avoir (381)`,
  },
  {
    slug: 'superpdp-sync', quoi: 'un type inconnu pris pour une facture',
    remplacements: [['  return { nature: null, bt3 }\n}\n', '  return { nature: "facture", bt3 }\n}\n']],
    scenario: `${TYPE_DU_DOCUMENT_DE_SUPER_PDP} — un type que la norme ne nomme pas (999)`,
  },
  {
    slug: 'superpdp-sync', quoi: 'la confiance « haute » d’un avoir',
    remplacements: [['          confiance: type.nature === "facture" ? "haute" : "basse",\n', '          confiance: "haute",\n']],
    scenario: `${TYPE_DU_DOCUMENT_DE_SUPER_PDP} — un type absent`,
  },
  // superpdp-emit#1 (relecture adverse du 01/01/2027) : un dépôt que la transmission n'enregistre pas, ni retenté, ni dit, ni repris.
  {
    slug: 'superpdp-emit', quoi: 'l’issue d’un dépôt non enregistrée, sans seconde écriture',
    remplacements: [['    let suiviEcrit = !erreurSuivi\n    if (!suiviEcrit) {\n', '    let suiviEcrit = !erreurSuivi\n    if (false) {\n']],
    scenario: `${DEPOT_NON_ENREGISTRE} — une coupure passagère : l’écriture retentée, la transmission déposée sous son numéro`,
  },
  {
    slug: 'superpdp-emit', quoi: 'la transmission restée « envoi » qui ne se dit pas',
    remplacements: [['    if (!suiviEcrit) {\n      avertissements.push(updateError\n', '    if (false) {\n      avertissements.push(updateError\n']],
    scenario: `${DEPOT_NON_ENREGISTRE} — deux échecs : la facture dite partie sous son numéro, sa transmission à ne pas abandonner`,
  },
  {
    slug: 'superpdp-emit', quoi: 'la transmission restée « envoi » jamais reprise par « Actualiser »',
    remplacements: [['  if ((restees ?? 0) > 0) {\n', '  if (false) {\n']],
    scenario: `${DEPOT_NON_ENREGISTRE} — « Actualiser » reprend la transmission restée « envoi », puis y reporte le rejet`,
  },
  {
    slug: 'superpdp-emit', quoi: 'une réservation fraîche reprise, qu’un envoi en cours peut encore écrire',
    remplacements: [
      ['.is("flux_id", null).lt("cree_le", limite)\n  if (erreurDesRestees)', '.is("flux_id", null)\n  if (erreurDesRestees)'],
      ['.is("flux_id", null).lt("cree_le", limite)\n    if (erreurReprise)', '.is("flux_id", null)\n    if (erreurReprise)'],
    ],
    scenario: `${DEPOT_NON_ENREGISTRE} — « Actualiser » laisse une réservation fraîche, qu’un envoi en cours peut encore écrire`,
  },
  // LA RELECTURE ADVERSE DES TROIS FONCTIONS SUPER PDP (12/12/2026) : le mur du réseau, l'envoi parti sans son délai, la
  // raison anglaise de Super PDP rendue, la réponse lue sans borne, la facture partie dite en échec, l'historique cru tel quel,
  // le message seul de la base.
  {
    slug: 'superpdp-sync', quoi: 'la synchronisation sans mur du réseau',
    remplacements: [['  const echeance = Date.now() + MUR_DU_RESEAU_MS\n', '  const echeance = Number.POSITIVE_INFINITY\n']],
    scenario: SYNC_D_UNE_SUPERPDP_LENTE,
  },
  {
    slug: 'superpdp-sync', quoi: 'la boucle des détails qui ne s’arrête pas au mur',
    remplacements: [['      if (!(echeance - Date.now() >= RESTE_MINIMAL_D_UN_APPEL_MS)) {\n', '      if (false) {\n']],
    scenario: SYNC_D_UNE_SUPERPDP_LENTE,
  },
  {
    slug: 'superpdp-sync', quoi: 'la raison de Super PDP rendue au refus du jeton',
    remplacements: [['vérifiez le client_id et le client_secret.` }', 'vérifiez le client_id et le client_secret (${JSON.stringify(r.corps)}).` }']],
    scenario: SYNC_AU_JETON_REFUSE,
  },
  {
    slug: 'superpdp-sync', quoi: 'une réponse de Super PDP lue sans borne',
    remplacements: [['const MAX_JSON_OCTETS = 2 * 1024 * 1024\n', 'const MAX_JSON_OCTETS = Number.POSITIVE_INFINITY\n']],
    scenario: SYNC_D_UNE_PAGE_TROP_LOURDE,
  },
  {
    slug: 'superpdp-emit', quoi: 'l’émission sans mur du réseau',
    remplacements: [['  const echeance = Date.now() + MUR_DU_RESEAU_MS\n', '  const echeance = Number.POSITIVE_INFINITY\n']],
    scenario: EMISSION_D_UNE_SUPERPDP_LENTE,
  },
  {
    slug: 'superpdp-emit', quoi: 'l’envoi parti sans son délai entier devant lui',
    remplacements: [['    if (!(echeance - Date.now() >= DELAI_ENVOI_MS)) {\n', '    if (false) {\n']],
    scenario: EMISSION_D_UNE_SUPERPDP_LENTE,
  },
  {
    slug: 'superpdp-emit', quoi: 'la facture partie dite en échec quand son statut ne se relit pas',
    remplacements: [['      return json({ ok: true, superpdp_invoice_id: issue.id, dernier_statut: null, evenements: [], avertissement: avertissements.join(" ") })\n',
      '      return json({ error: relu.error }, relu.statut)\n']],
    scenario: EMISSION_AU_STATUT_ILLISIBLE,
  },
  {
    slug: 'superpdp-emit', quoi: 'la raison de Super PDP rendue au refus du jeton',
    remplacements: [['vérifiez le client_id et le client_secret.` }', 'vérifiez le client_id et le client_secret (${JSON.stringify(r.corps)}).` }']],
    scenario: EMISSION_AU_JETON_REFUSE,
  },
  {
    slug: 'superpdp-emit', quoi: 'un événement illisible écrit et rendu',
    remplacements: [['    if (!lisible) {\n      ecartes++\n      continue\n    }\n', '']],
    scenario: EMISSION_AUX_EVENEMENTS_ILLISIBLES,
  },
  {
    slug: 'superpdp-emit', quoi: 'un historique d’une autre forme cru une liste',
    remplacements: [['  if (!Array.isArray(brut)) return { evenements: [], ecartes: 1 }\n', '']],
    scenario: EMISSION_A_L_HISTORIQUE_D_UNE_AUTRE_FORME,
  },
  {
    slug: 'superpdp-credentials', quoi: 'le refus de la base rendu seul',
    remplacements: [["json({ error: `Les identifiants Super PDP n'ont pas pu être enregistrés (${citationDeLErreur(error)}) : rien n'a changé.` }, 500)", 'json({ error: error.message }, 500)']],
    scenario: 'save, la base en panne : 500 en français qui le dit',
  },
  {
    slug: 'send-email', quoi: 'le plafond relâché à trente et un',
    remplacements: [['const PLAFOND_CLIENT_PAR_JOUR = 30', 'const PLAFOND_CLIENT_PAR_JOUR = 31']],
    scenario: 'client « Ventes » : le 31e e-mail du jour est refusé (429) avant Resend, rien d’envoyé ni d’écrit',
  },
  {
    // Le jour lu au journal des envois ne vit plus que dans la branche de la constante ENVOIS_RESERVES_EN_BASE baissée (l'état
    // d'avant, celui du retour) : levée (321), le jour est celui de la base, que l'essai envoisReservesEtIssueInconnue.sql éprouve.
    slug: 'send-email', quoi: 'le jour du plafond compté en UTC',
    source: envoisReservesBaissees,
    remplacements: [[
      '    const jour = jourDeParis(Date.now())\n',
      '    const utc = new Date(Date.now()).toISOString().split("T")[0]\n    const jour = { debut: `${utc}T00:00:00.000Z`, fin: `${utc}T23:59:59.999Z` }\n',
    ]],
    scenario: 'le jour de Paris : trente e-mails partis avant minuit à Paris ne comptent plus après, même le même jour UTC',
  },
  // LE DÉPÔT QUI A ÉCHOUÉ (ligne 22.8) : chaque chemin de perte redevenu muet ; le doublon consigné comme une perte ; le
  // poids inventé, ou le poids lu jeté ; le nom du fichier rendu au journal par le détail de PostgREST ou le chemin d'un
  // orphelin ; le refus de la trace qui arrête la boucle ; la clé instable au rejeu ; la pièce jointe vide consignée.
  {
    slug: 'receive-email', quoi: 'la pièce jointe que Resend ne rend pas, sans trace',
    remplacements: [[
      '        if (attachError && !echecPassagerDeResend(attachError)) await noterLaPieceJointeEcartee(supabase, dossier.id, email_id, fichier.id, "depot", null)\n'
      + '        else await echecPassager(fichier.id, null)\n',
      '        if (!(attachError && !echecPassagerDeResend(attachError))) await echecPassager(fichier.id, null)\n',
    ]],
    scenario: 'Resend ne rend pas la pièce jointe : un dépôt échoué au poids inconnu, consigné, et la suivante se dépose',
  },
  {
    slug: 'receive-email', quoi: 'le téléchargement raté, sans trace',
    remplacements: [[
      '        if (statutPassagerDeResend(telecharge.statut)) await echecPassager(fichier.id, null)\n'
      + '        else await noterLaPieceJointeEcartee(supabase, dossier.id, email_id, fichier.id, "depot", null)\n',
      '        if (statutPassagerDeResend(telecharge.statut)) await echecPassager(fichier.id, null)\n',
    ]],
    scenario: 'le téléchargement de la pièce jointe échoue : un dépôt échoué au poids inconnu, consigné, rien au stockage',
  },
  {
    slug: 'receive-email', quoi: 'la recherche de doublon tombée, la pièce jointe déposée à l’aveugle',
    remplacements: [[
      '(${genreDeLErreur(erreurDoublon)})`)\n        // Une lecture que la base n\'a pas faite : la base momentanément en erreur, un échec passager.\n        await echecPassager(fichier.id, octets)\n        continue\n',
      '(${genreDeLErreur(erreurDoublon)})`)\n',
    ]],
    scenario: 'la détection de doublon tombe : la pièce jointe n’est pas déposée à l’aveugle, un échec passager — rien de consigné, 503',
  },
  {
    slug: 'receive-email', quoi: 'le stockage refusé, sans trace',
    remplacements: [[
      '          await echecPassager(fichier.id, octets)\n'
      + '        } else await noterLaPieceJointeEcartee(supabase, dossier.id, email_id, fichier.id, "depot", octets)\n',
      '          await echecPassager(fichier.id, octets)\n        }\n',
    ]],
    scenario: 'le stockage refuse le dépôt : le dépôt échoué se consigne avec le poids lu, rien d’inséré',
  },
  {
    slug: 'receive-email', quoi: 'l’insertion refusée, sans trace',
    remplacements: [[
      '        else await noterLaPieceJointeEcartee(supabase, dossier.id, email_id, fichier.id, "depot", octets)\n        continue\n      }\n      fichierSansLigne = false\n',
      '        continue\n      }\n      fichierSansLigne = false\n',
    ]],
    scenario: 'l’insertion de la pièce tombe : le fichier déposé est retiré du stockage, et le dépôt échoué se consigne avec son poids',
  },
  {
    slug: 'receive-email', quoi: 'l’exception consignée en dépôt échoué, 200 — Resend ne rejoue plus (la régression du 19/12/2026)',
    remplacements: [[
      '      await echecPassager(fichier.id, octets)\n    }\n  }\n',
      '      await noterLaPieceJointeEcartee(supabase, dossier.id, email_id, fichier.id, "depot", octets)\n    }\n  }\n',
    ]],
    scenario: 'une exception après la lecture (l’insertion lève) : un échec passager, le fichier laissé compté, rien de consigné — 503',
  },
  {
    slug: 'receive-email', quoi: 'le doublon consigné comme un dépôt échoué',
    remplacements: [[
      '        console.log(`Pièce jointe déjà présente (hash identique), ignorée: ${fichier.id}`)\n',
      '        console.log(`Pièce jointe déjà présente (hash identique), ignorée: ${fichier.id}`)\n'
      + '        await noterLaPieceJointeEcartee(supabase, dossier.id, email_id, fichier.id, "depot", octets)\n',
    ]],
    scenario: 'un doublon (même empreinte) : ni dépôt ni pièce',
  },
  {
    slug: 'receive-email', quoi: 'un poids inventé pour un dépôt échoué avant toute lecture',
    remplacements: [[
      'await echecPassager(fichier.id, null)\n        else await noterLaPieceJointeEcartee(supabase, dossier.id, email_id, fichier.id, "depot", null)\n        continue\n      }\n      // LA BORNE',
      'await echecPassager(fichier.id, null)\n        else await noterLaPieceJointeEcartee(supabase, dossier.id, email_id, fichier.id, "depot", 1)\n        continue\n      }\n      // LA BORNE',
    ]],
    scenario: 'le téléchargement de la pièce jointe échoue : un dépôt échoué au poids inconnu, consigné, rien au stockage',
  },
  {
    slug: 'receive-email', quoi: 'le poids lu jeté (un dépôt échoué consigné au poids inconnu)',
    remplacements: [[
      'await echecPassager(fichier.id, octets)\n        } else await noterLaPieceJointeEcartee(supabase, dossier.id, email_id, fichier.id, "depot", octets)\n        continue\n      }\n      // Le fichier est au stockage',
      'await echecPassager(fichier.id, octets)\n        } else await noterLaPieceJointeEcartee(supabase, dossier.id, email_id, fichier.id, "depot", null)\n        continue\n      }\n      // Le fichier est au stockage',
    ]],
    scenario: 'le stockage refuse le dépôt : le dépôt échoué se consigne avec le poids lu, rien d’inséré',
  },
  {
    slug: 'receive-email', quoi: 'le détail de PostgREST — la ligne refusée — rendu au journal',
    remplacements: [[
      'console.error(`Insertion échouée: ${fichier.id} (${genreDeLErreur(insertError)})`)',
      'console.error("Insertion échouée:", fichier.id, insertError)',
    ]],
    scenario: 'l’insertion refusée avec le détail de la ligne, et le fichier qui ne se retire pas : le dépôt échoué se consigne, et le journal ne porte ni le nom ni les valeurs lues',
  },
  {
    slug: 'receive-email', quoi: 'le chemin du fichier orphelin, nom compris, rendu au journal',
    remplacements: [['(retrait ${resultat}) : pièce jointe ${fichier.id}', '(retrait ${resultat}) : ${path}']],
    scenario: 'l’insertion refusée avec le détail de la ligne, et le fichier qui ne se retire pas : le dépôt échoué se consigne, et le journal ne porte ni le nom ni les valeurs lues',
  },
  // DEPOT-EDGE-Q1 (A), 01/12/2026 : le retrait sur un refus rendu seulement, vérifié, ce qui reste compté.
  {
    slug: 'receive-email', quoi: 'le fichier retiré sur toute erreur, coupure comprise',
    remplacements: [['        if (refusRenduParLaBase(insertError)) {\n', '        if (insertError) {\n']],
    scenario: 'l’insertion sans réponse de la base (une coupure, un code vide) : le fichier n’est pas retiré, il se compte, un échec passager — 503',
  },
  {
    slug: 'receive-email', quoi: 'le fichier laissé sans réponse de la base, non compté',
    remplacements: [[
      '          console.error(`[receive-email] 1 fichier laissé dans le stockage, l\'insertion sans réponse de la base (la pièce peut-être écrite) : pièce jointe ${fichier.id}`)\n',
      '',
    ]],
    scenario: 'l’insertion sans réponse de la base (une coupure, un code vide) : le fichier n’est pas retiré, il se compte, un échec passager — 503',
  },
  {
    slug: 'receive-email', quoi: 'le retrait supposé fait, sans lire ce que le stockage rend',
    remplacements: [['    return cheminsRetires([chemin], nomsRendusRetires(data)).length === 1 ? "retire" : "sans effet"\n', '    return "retire"\n']],
    scenario: 'l’insertion refusée, et le stockage qui ne retire rien (une liste vide, sans erreur) : le fichier se compte',
  },
  {
    slug: 'receive-email', quoi: 'l’insertion sans réponse consignée en dépôt échoué, 200 — Resend ne rejoue plus',
    remplacements: [[
      '        if (!refusRenduParLaBase(insertError) || refusPassagerDeLaBase(insertError)) await echecPassager(fichier.id, octets)\n',
      '        if (refusPassagerDeLaBase(insertError)) await echecPassager(fichier.id, octets)\n',
    ]],
    scenario: 'l’insertion sans réponse de la base (une coupure, un code vide) : le fichier n’est pas retiré, il se compte, un échec passager — 503',
  },
  {
    slug: 'receive-email', quoi: 'le fichier d’une insertion interrompue, non compté',
    remplacements: [['      if (fichierSansLigne) {\n', '      if (false) {\n']],
    scenario: 'une exception après la lecture (l’insertion lève) : un échec passager, le fichier laissé compté, rien de consigné — 503',
  },
  {
    slug: 'receive-email', quoi: 'le refus de la trace qui lève et arrête la boucle',
    remplacements: [[
      '    console.error(`[receive-email] pièce jointe écartée NON consignée (${raison}, ${octets === null ? "poids inconnu" : `${octets} octets`}) : ${erreur}`)\n',
      '    throw new Error(erreur)\n',
    ]],
    scenario: 'la base refuse la trace d’un dépôt échoué : le refus est journalisé sans nom, et la pièce jointe suivante se dépose',
  },
  {
    slug: 'receive-email', quoi: 'la clé d’idempotence instable, au rejeu d’un dépôt échoué',
    remplacements: [['JSON.stringify([emailId, pieceJointeId])', 'JSON.stringify([emailId, pieceJointeId, raison])']],
    scenario: 'Resend rejoue le webhook d’un dépôt échoué, lu cette fois et refusé à son format : rien de plus ne se consigne, sans erreur',
  },
  {
    slug: 'receive-email', quoi: 'la pièce jointe vide consignée comme un dépôt échoué',
    // Depuis la ligne 22.91, la pièce jointe vide se consigne sous sa raison : l'ancre est son appel.
    remplacements: [['fichier.id, "vide", 0)', 'fichier.id, "depot", null)']],
    scenario: 'une pièce jointe arrivée vide (0 octet) : consignée « vide » au poids zéro, journalisée sans son nom, ni déposée ni lue',
  },
  // LA PIÈCE JOINTE ARRIVÉE VIDE (ligne 22.91) : redevenue muette, consignée au poids inconnu, déposée après sa trace,
  // nommée au journal, ou instable au rejeu.
  {
    slug: 'receive-email', quoi: 'la pièce jointe vide redevenue sautée, sans trace',
    remplacements: [['        await noterLaPieceJointeEcartee(supabase, dossier.id, email_id, fichier.id, "vide", 0)\n', '']],
    scenario: 'une pièce jointe arrivée vide (0 octet) : consignée « vide » au poids zéro, journalisée sans son nom, ni déposée ni lue',
  },
  {
    slug: 'receive-email', quoi: 'la pièce jointe vide consignée au poids inconnu',
    remplacements: [['fichier.id, "vide", 0)', 'fichier.id, "vide", null)']],
    scenario: 'une pièce jointe arrivée vide (0 octet) : consignée « vide » au poids zéro, journalisée sans son nom, ni déposée ni lue',
  },
  {
    slug: 'receive-email', quoi: 'la pièce jointe vide déposée et lue après sa trace (la boucle continue)',
    remplacements: [['fichier.id, "vide", 0)\n        continue\n', 'fichier.id, "vide", 0)\n']],
    scenario: 'une pièce jointe arrivée vide (0 octet) : consignée « vide » au poids zéro, journalisée sans son nom, ni déposée ni lue',
  },
  {
    slug: 'receive-email', quoi: 'le nom de la pièce jointe vide au journal',
    remplacements: [['arrivée vide (0 octet) : ${fichier.id}`)', 'arrivée vide (0 octet) : ${fichier.id} ${fichier.filename}`)']],
    scenario: 'une pièce jointe arrivée vide (0 octet) : consignée « vide » au poids zéro, journalisée sans son nom, ni déposée ni lue',
  },
  {
    slug: 'receive-email', quoi: 'la clé d’idempotence instable, au rejeu d’une pièce jointe vide',
    remplacements: [['JSON.stringify([emailId, pieceJointeId])', 'JSON.stringify([emailId, pieceJointeId, crypto.randomUUID()])']],
    scenario: 'Resend rejoue le webhook d’une pièce jointe arrivée vide : rien de plus ne se consigne, sans erreur',
  },
  // LES ÉLÉMENTS QUI NE SONT PAS DES PIÈCES JOINTES, COMPTÉS AU JOURNAL (ligne 22.92) : un compte qui oublie les PDF
  // « inline » ou lit le type sans sa casse ni ses paramètres, qui range l'absence en « autre » ou compte les vraies
  // pièces jointes ; un nom, un type tel quel ou l'objet de l'e-mail au journal ; la ligne disparue, ou écrite pour une
  // adresse inconnue ; et les éléments intégrés téléchargés par un filtre élargi.
  {
    slug: 'receive-email', quoi: 'le compte oublie les PDF « inline »',
    remplacements: [['if (type === "application/pdf") return "pdf"', 'if (type === "application/x-pdf") return "pdf"']],
    scenario: 'des éléments intégrés au corps de l’e-mail : comptés au journal sans nom, ni lus ni déposés ; la pièce jointe se dépose comme avant',
  },
  {
    slug: 'receive-email', quoi: 'le type déclaré lu sans sa casse ni ses paramètres',
    remplacements: [['const type = brut.split(";")[0].trim().toLowerCase()', 'const type = brut']],
    scenario: 'des éléments intégrés au corps de l’e-mail : comptés au journal sans nom, ni lus ni déposés ; la pièce jointe se dépose comme avant',
  },
  {
    slug: 'receive-email', quoi: 'la disposition absente rangée en « autre »',
    remplacements: [['if (brute === undefined || brute === null || brute === "") return "aucune"', 'if (brute === null) return "aucune"']],
    scenario: 'un e-mail d’éléments intégrés seulement : comptés au journal, et rien de lu chez Resend, de téléchargé ni d’écrit',
  },
  {
    slug: 'receive-email', quoi: 'le compte pris sur toutes les pièces jointes (les vraies comptées)',
    remplacements: [['    if (e.content_disposition === "attachment") continue\n', '']],
    scenario: 'des éléments intégrés au corps de l’e-mail : comptés au journal sans nom, ni lus ni déposés ; la pièce jointe se dépose comme avant',
  },
  {
    slug: 'receive-email', quoi: 'un nom de fichier au journal du compte',
    remplacements: [[
      '${compteDesElementsIntegres(attachments ?? [])}`)',
      '${compteDesElementsIntegres(attachments ?? [])} ${(attachments ?? []).map((a) => a.filename).join(", ")}`)',
    ]],
    scenario: 'un e-mail d’éléments intégrés seulement : comptés au journal, et rien de lu chez Resend, de téléchargé ni d’écrit',
  },
  {
    slug: 'receive-email', quoi: 'le type déclaré recopié tel quel au journal (il porte le nom du fichier)',
    remplacements: [[
      '${compteDesElementsIntegres(attachments ?? [])}`)',
      '${compteDesElementsIntegres(attachments ?? [])} ${(attachments ?? []).map((a) => a.content_type).join(", ")}`)',
    ]],
    scenario: 'des éléments intégrés au corps de l’e-mail : comptés au journal sans nom, ni lus ni déposés ; la pièce jointe se dépose comme avant',
  },
  {
    slug: 'receive-email', quoi: 'l’objet de l’e-mail ajouté à la ligne du compte',
    remplacements: [['${compteDesElementsIntegres(attachments ?? [])}`)', '${compteDesElementsIntegres(attachments ?? [])} ("${subject}")`)']],
    scenario: 'un e-mail sans élément hors pièces jointes : le compte au journal dit zéro',
  },
  {
    slug: 'receive-email', quoi: 'la ligne du compte disparue',
    remplacements: [['  console.log(`[receive-email] dossier ${dossier.id} : ${compteDesElementsIntegres(attachments ?? [])}`)\n', '']],
    scenario: 'un e-mail sans élément hors pièces jointes : le compte au journal dit zéro',
  },
  // RECEP2-Q3 (A), 14/12/2026 : le dossier conservé qui reçoit encore (RECEP2-Q1a : bordereauxALaReceptionHttp.test.ts).
  {
    slug: 'receive-email', quoi: 'un dossier conservé qui reçoit encore',
    remplacements: [['    conserve = conservation !== null\n', '    conserve = false\n']],
    scenario: 'un dossier conservé (départ du client) : son adresse se traite comme inconnue — 200, rien de téléchargé, lu ni déposé (RECEP2-Q3)',
  },
  {
    slug: 'receive-email', quoi: 'une conservation levée qui arrête encore',
    remplacements: [['      .is("levee_le", null)\n', '']],
    scenario: 'une conservation levée : la pièce jointe est lue, puis posée « à valider » comme avant (RECEP2-Q3)',
  },
  {
    slug: 'receive-email', quoi: 'le compte écrit pour une adresse inconnue',
    remplacements: [[
      '    console.warn(`[receive-email] adresse de collecte inconnue : e-mail ${email_id}, ${to.length} destinataire(s), ${(attachments ?? []).length} fichier(s) joint(s)`)\n',
      '    console.warn(`[receive-email] adresse de collecte inconnue : e-mail ${email_id}, ${to.length} destinataire(s), ${(attachments ?? []).length} fichier(s) joint(s)`)\n'
      + '    console.log(`[receive-email] dossier inconnu : ${compteDesElementsIntegres(attachments ?? [])}`)\n',
    ]],
    scenario: 'une adresse que nul dossier ne porte, avec des éléments intégrés : rien de compté — le compte est celui d’un dossier connu',
  },
  {
    slug: 'receive-email', quoi: 'les éléments intégrés téléchargés (le filtre des pièces jointes élargi)',
    remplacements: [[
      '(attachments ?? []).filter((a) => a.content_disposition === "attachment")',
      '(attachments ?? []).filter((a) => a.content_disposition !== "inline")',
    ]],
    scenario: 'un e-mail d’éléments intégrés seulement : comptés au journal, et rien de lu chez Resend, de téléchargé ni d’écrit',
  },
  // LE JOURNAL NE PORTE QUE DES COMPTES (23-journalEmail) : l'objet et l'expéditeur de l'adresse inconnue, son code, la
  // liste brute des destinataires, l'objet du bilan, l'erreur de la base recopiée entière — chacun posé tel qu'il était.
  {
    slug: 'receive-email', quoi: 'l’objet et l’expéditeur à nouveau recopiés à la ligne de l’adresse inconnue',
    remplacements: [
      ['  const { email_id, attachments } = event.data', '  const { email_id, from, subject, attachments } = event.data'],
      [
        '    console.warn(`[receive-email] adresse de collecte inconnue : e-mail ${email_id}, ${to.length} destinataire(s), ${(attachments ?? []).length} fichier(s) joint(s)`)\n',
        '    console.warn(`[receive-email] adresse de collecte inconnue : e-mail ${email_id}, de ${from}, sujet "${subject}"`)\n',
      ],
    ],
    scenario: 'une adresse que nul dossier ne porte : le journal la dit inconnue et compte destinataires et fichiers — ni l’objet, ni l’expéditeur, ni l’adresse, ni son code',
  },
  {
    slug: 'receive-email', quoi: 'le code de collecte à nouveau recopié à la ligne de l’adresse inconnue',
    remplacements: [[
      '    console.warn(`[receive-email] adresse de collecte inconnue : e-mail ${email_id}, ${to.length}',
      '    console.warn(`[receive-email] adresse de collecte inconnue : "${codeEmail}", e-mail ${email_id}, ${to.length}',
    ]],
    scenario: 'une adresse que nul dossier ne porte : le journal la dit inconnue et compte destinataires et fichiers — ni l’objet, ni l’expéditeur, ni l’adresse, ni son code',
  },
  {
    slug: 'receive-email', quoi: 'la liste brute des destinataires à nouveau rendue au journal',
    remplacements: [[
      '    console.error(`[receive-email] aucun destinataire exploitable : ${to.length} destinataire(s) reçu(s), e-mail ${email_id}`)',
      '    console.error("Aucun destinataire exploitable:", to)',
    ]],
    scenario: 'un e-mail sans destinataire exploitable : le journal compte les destinataires — ni leur adresse ni leur nom affiché',
  },
  // L'ADRESSE DE COLLECTE HORS DE `to` ET L'EXCEPTION RECOPIÉE (relecture adverse de receive-email, 12/12/2026).
  {
    slug: 'receive-email', quoi: 'le dossier cherché dans `to` seul, comme avant',
    remplacements: [[
      '  return [...textes(donnees.to), ...textes(donnees.cc), ...textes(donnees.bcc), ...textes(donnees.received_for)]',
      '  return textes(donnees.to)',
    ]],
    scenario: 'l’adresse de collecte en copie seulement (`cc`) : la pièce jointe va au dossier qu’elle désigne',
  },
  {
    slug: 'receive-email', quoi: '`received_for` oublié (le transfert automatique)',
    remplacements: [[', ...textes(donnees.received_for)]', ']']],
    scenario: 'un transfert automatique : l’en-tête garde l’adresse du praticien, l’adresse de collecte sous `received_for` désigne le dossier',
  },
  {
    slug: 'receive-email', quoi: 'l’exception recopiée entière au journal (l’adresse signée de la pièce jointe)',
    remplacements: [[
      '      console.error("Erreur traitement pièce jointe:", fichier.id, genreDeLException(err))',
      '      console.error("Erreur traitement pièce jointe:", fichier.id, err)',
    ]],
    scenario: 'le téléchargement lève, son message portant l’adresse signée et le nom du fichier : le journal n’en garde que le genre de l’exception',
  },
  {
    slug: 'receive-email', quoi: 'l’objet de l’e-mail remis à la ligne de bilan',
    remplacements: [
      ['  const { email_id, attachments } = event.data', '  const { email_id, subject, attachments } = event.data'],
      [
        '  console.log(`E-mail ${email_id} → dossier ${dossier.id} : ${nbImportees}/${fichiers.length} pièce(s) importée(s)`)',
        '  console.log(`E-mail ${email_id} ("${subject}") → dossier ${dossier.id} : ${nbImportees}/${fichiers.length} pièce(s) importée(s)`)',
      ],
    ],
    scenario: 'un e-mail sans élément hors pièces jointes : le compte au journal dit zéro',
  },
  {
    slug: 'receive-email', quoi: 'l’erreur de la base recopiée entière au journal (son détail porte le code de collecte)',
    remplacements: [[
      '    console.error(`[receive-email] lecture du dossier refusée (${genreDeLErreur(dossierError)})`)',
      '    console.error(dossierError)',
    ]],
    scenario: LECTURE_DU_DOSSIER_TOMBEE,
  },
  {
    slug: 'receive-email', quoi: 'la ligne de bilan disparue',
    remplacements: [[
      '  console.log(`E-mail ${email_id} → dossier ${dossier.id} : ${nbImportees}/${fichiers.length} pièce(s) importée(s)`)\n', '',
    ]],
    scenario: 'un e-mail sans élément hors pièces jointes : le compte au journal dit zéro',
  },
  // LE CODE ET LE GENRE D'UNE ERREUR RENDUE, JAMAIS SON MESSAGE (relecture adverse de receive-email, 12/12/2026) : le message
  // de Resend, du stockage, de PostgREST (un 22P02 cite la valeur refusée) remis au journal ; et le BUDGET DE TEMPS d'une
  // réception défait — engagée sans borne, la lecture sans échéance ni plancher, la prise inachevée traitée comme achevée.
  {
    slug: 'receive-email', quoi: 'le message de l’erreur rendue remis au journal, à côté de son code',
    remplacements: [[
      '  return parties.length === 0 ? "sans code" : [...new Set(parties)].join(" ")\n',
      '  const message = (erreur as { message?: unknown }).message\n'
      + '  return [...(parties.length === 0 ? ["sans code"] : [...new Set(parties)]), ...(typeof message === "string" ? [message] : [])].join(" ")\n',
    ]],
    scenario: 'l’insertion refusée en 22P02, son message citant la valeur refusée : le journal n’en garde que le code',
  },
  {
    slug: 'receive-email', quoi: 'l’erreur de Resend recopiée entière au journal',
    remplacements: [[
      '        console.error(`Récupération pièce jointe échouée: ${fichier.id} (${genreDeLErreur(attachError)})`)\n',
      '        console.error("Récupération pièce jointe échouée:", fichier.id, attachError)\n',
    ]],
    scenario: 'Resend ne rend pas la pièce jointe : un dépôt échoué au poids inconnu, consigné, et la suivante se dépose',
  },
  {
    slug: 'receive-email', quoi: 'l’erreur du stockage recopiée entière au journal',
    remplacements: [[
      '        console.error(`Upload storage échoué: ${fichier.id} (${genreDeLErreur(uploadError)})`)\n',
      '        console.error("Upload storage échoué:", fichier.id, uploadError)\n',
    ]],
    scenario: 'le stockage refuse le dépôt : le dépôt échoué se consigne avec le poids lu, rien d’inséré',
  },
  {
    slug: 'receive-email', quoi: 'le budget d’engagement retiré (toutes les pièces jointes engagées, quelle que soit l’heure)',
    remplacements: [['    if (Date.now() - debutMs > ENGAGEMENT_MAX_MS) {\n', '    if (false) {\n']],
    scenario: RECEPTION_AU_BUDGET,
  },
  {
    slug: 'receive-email', quoi: 'la réception laissée au rejeu par le budget rend 200 — Resend ne rejoue plus',
    remplacements: [['  if (nbLaisseesAuRejeu > 0 || nbPrisesNonAchevees > 0 || echecsPassagers.size > 0) {\n', '  if (nbPrisesNonAchevees > 0 || echecsPassagers.size > 0) {\n']],
    scenario: RECEPTION_AU_BUDGET,
  },
  // L'ÉCHEC PASSAGER ET L'ÉCHEC DÉFINITIF (relecture adverse du 19/12/2026) : la régression du matin rejouée (tout échec de Resend
  // consigné, 200) ; l'inverse (un 404 rejoué sans fin) ; l'échec passager qui achève sa réservation, ou qui rend 200 ; le flux
  // coupé, le stockage muet et la réservation muette consignés ; la dernière tentative jamais reconnue, avancée, ou un évènement
  // sans instant tenu pour la première.
  {
    slug: 'receive-email', quoi: 'tout échec de Resend consigné en dépôt échoué, 200 — la régression du 19/12/2026',
    remplacements: [['        if (attachError && !echecPassagerDeResend(attachError)) await noterLaPieceJointeEcartee(', '        if (true) await noterLaPieceJointeEcartee(']],
    scenario: RESEND_SANS_REPONSE,
  },
  {
    slug: 'receive-email', quoi: 'tout échec de Resend tenu pour passager — un 404 rejoué sans fin',
    remplacements: [['  if (typeof statusCode === "number" && Number.isInteger(statusCode)) return statutPassagerDeResend(statusCode)\n', '  if (typeof statusCode === "number" && Number.isInteger(statusCode)) return true\n']],
    scenario: RESEND_404,
  },
  {
    slug: 'receive-email', quoi: 'l’échec passager achève sa réservation — le rejeu le saute, la pièce jointe perdue sans trace',
    remplacements: [['    if (!depotsEchoues.has(pieceJointe) && !echecsPassagers.has(pieceJointe)) await acheverLaPieceJointe(', '    if (!depotsEchoues.has(pieceJointe)) await acheverLaPieceJointe(']],
    scenario: PASSAGER_PUIS_REJEU,
  },
  {
    slug: 'receive-email', quoi: 'l’échec passager rend 200 — Resend ne rejoue plus',
    remplacements: [['  if (nbLaisseesAuRejeu > 0 || nbPrisesNonAchevees > 0 || echecsPassagers.size > 0) {\n', '  if (nbLaisseesAuRejeu > 0 || nbPrisesNonAchevees > 0) {\n']],
    scenario: PASSAGER_PUIS_REJEU,
  },
  {
    slug: 'receive-email', quoi: 'le flux coupé consigné en dépôt échoué, 200',
    remplacements: [['      await echecPassager(fichier.id, octets)\n    }\n  }\n', '      await noterLaPieceJointeEcartee(supabase, dossier.id, email_id, fichier.id, "depot", octets)\n    }\n  }\n']],
    scenario: PIECE_JOINTE_AU_FLUX_COUPE,
  },
  {
    slug: 'receive-email', quoi: 'le stockage muet consigné en dépôt échoué, 200',
    remplacements: [['        if (echecPassagerDuStockage(uploadError)) {\n', '        if (false) {\n']],
    scenario: STOCKAGE_PASSAGER,
  },
  {
    slug: 'receive-email', quoi: 'la réservation muette consignée en dépôt échoué, 200',
    remplacements: [[
      '        await echecPassager(fichier.id, null)\n        continue\n      }\n      if (reservee.etat === "prise") {',
      '        await noterLaPieceJointeEcartee(supabase, dossier.id, email_id, fichier.id, "depot", null)\n        continue\n      }\n      if (reservee.etat === "prise") {',
    ]],
    scenario: RESERVATION_ILLISIBLE,
  },
  {
    slug: 'receive-email', quoi: 'la dernière tentative jamais reconnue — l’échec passager jamais consigné, la pièce jointe perdue après la huitième',
    remplacements: [['  const derniere = derniereTentative(event.created_at, Date.now())\n', '  const derniere = false\n']],
    scenario: PASSAGER_A_LA_DERNIERE_TENTATIVE,
  },
  {
    slug: 'receive-email', quoi: 'la dernière tentative avancée à vingt heures — la septième tentative consignée trop tôt',
    remplacements: [['const DERNIERE_TENTATIVE_APRES_MS = 79_200_000\n', 'const DERNIERE_TENTATIVE_APRES_MS = 72_000_000\n']],
    scenario: PASSAGER_AVANT_LA_DERNIERE,
  },
  {
    slug: 'receive-email', quoi: 'un évènement sans instant tenu pour une première tentative',
    remplacements: [['  if (typeof creeLe !== "string" || !/^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}/.test(creeLe)) return true\n', '  if (typeof creeLe !== "string" || !/^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}/.test(creeLe)) return false\n']],
    scenario: PASSAGER_SANS_INSTANT,
  },
  // LA SECONDE RELECTURE ADVERSE DU 19/12/2026 : chaque correction, défaite une à une.
  {
    slug: 'receive-email', quoi: 'à la dernière tentative, le budget laisse encore au rejeu — 503, la pièce jointe perdue sans trace',
    remplacements: [['      if (derniere) nonDeposeesALaDerniere.push(...fichiers.slice(nbEngagees).map((f) => f.id))\n      else nbLaisseesAuRejeu', '      nbLaisseesAuRejeu']],
    scenario: BUDGET_A_LA_DERNIERE,
  },
  {
    slug: 'receive-email', quoi: 'à la dernière tentative, une pièce jointe déjà achevée consignée en dépôt échoué',
    remplacements: [['      if (await reservationAchevee(supabase, empreinte, pieceJointe)) continue\n', '']],
    scenario: BUDGET_A_LA_DERNIERE,
  },
  {
    slug: 'receive-email', quoi: 'à la dernière tentative, la pièce jointe prise et pas achevée laissée au rejeu — 503, sans trace',
    remplacements: [['          if (derniere) nonDeposeesALaDerniere.push(fichier.id)\n          else nbPrisesNonAchevees++', '          nbPrisesNonAchevees++']],
    scenario: PRISE_A_LA_DERNIERE,
  },
  {
    slug: 'receive-email', quoi: 'la clé de Resend refusée (401) tenue pour définitive — toutes les pièces jointes consignées',
    remplacements: [['  return statut === 401 || statut === 403 || statutPassager(statut)\n', '  return statutPassager(statut)\n']],
    scenario: RESEND_401,
  },
  {
    slug: 'receive-email', quoi: 'le lien de téléchargement expiré (403) tenu pour définitif',
    remplacements: [['        if (statutPassagerDeResend(telecharge.statut)) await echecPassager(fichier.id, null)\n', '        if (statutPassager(telecharge.statut)) await echecPassager(fichier.id, null)\n']],
    scenario: TELECHARGEMENT_403,
  },
  {
    slug: 'receive-email', quoi: 'un instant à venir tenu pour une première tentative — jamais la dernière',
    remplacements: [['  if (!Number.isFinite(instant) || instant - maintenantMs > AVANCE_ADMISE_DE_L_INSTANT_MS) return true\n', '  if (!Number.isFinite(instant)) return true\n']],
    scenario: INSTANT_A_VENIR,
  },
  {
    slug: 'receive-email', quoi: 'le fichier peut-être laissé par un dépôt sans réponse, non compté',
    remplacements: [['          if (resultat === "refusé" || resultat === "interrompu") {\n', '          if (false) {\n']],
    scenario: DEPOT_SANS_REPONSE_NON_RETIRE,
  },
  {
    slug: 'receive-email', quoi: 'le chemin du fichier d’un dépôt sans réponse rendu au journal',
    remplacements: [['le dépôt sans réponse, retrait ${resultat} : pièce jointe ${fichier.id}', 'le dépôt sans réponse, retrait ${resultat} : ${path}']],
    scenario: DEPOT_SANS_REPONSE_NON_RETIRE,
  },
  {
    slug: 'receive-email', quoi: 'le dépôt sans réponse laissé au stockage, que le rejeu double',
    remplacements: [['          const resultat = await retirerLeFichierDepose(supabase, path)\n          if (resultat === "refusé"', '          const resultat = "retire" as string\n          if (resultat === "refusé"']],
    scenario: DEPOT_SANS_REPONSE,
  },
  {
    slug: 'receive-email', quoi: 'la lecture sans échéance (l’appel à extract-piece sans signal)',
    remplacements: [['      body: bytes,\n      signal: abandon.signal,\n', '      body: bytes,\n']],
    scenario: LECTURE_ABANDONNEE,
  },
  {
    slug: 'receive-email', quoi: 'la lecture abandonnée comptée comme une lecture ratée, sans le dire',
    remplacements: [['          if (lecture.etat === "abandonnee") nbSansLectureFauteDeTemps++\n', '']],
    scenario: LECTURE_ABANDONNEE,
  },
  {
    slug: 'receive-email', quoi: 'la lecture lancée sans plancher de temps',
    remplacements: [['        } else if (echeanceDesLecturesMs - Date.now() < LECTURE_MINIMALE_MS) {\n', '        } else if (false) {\n']],
    scenario: LECTURE_TROP_TARD,
  },
  // RECEP-BUDGET-Q1 (A), 28/12/2026 : le temps qui manque à la lecture ne dépose plus rien (la photo d'un bordereau entrait).
  {
    slug: 'receive-email', quoi: 'la lecture abandonnée faute de temps déposée sans lecture, comme hier',
    remplacements: [['      if (lecture?.etat === "passagere" || lecture?.etat === "abandonnee") {\n', '      if (lecture?.etat === "passagere") {\n']],
    scenario: LECTURE_ABANDONNEE,
  },
  {
    slug: 'receive-email', quoi: 'la lecture abandonnée à la dernière tentative laissée au rejeu, qui ne viendra plus',
    remplacements: [['      if (lecture?.etat === "passagere" || lecture?.etat === "abandonnee") {\n        await echecPassager(fichier.id, octets)\n', '      if (lecture?.etat === "passagere" || lecture?.etat === "abandonnee") {\n        echecsPassagers.add(fichier.id)\n']],
    scenario: LECTURE_ABANDONNEE_A_LA_DERNIERE,
  },
  {
    slug: 'receive-email', quoi: 'la pièce jointe sans le temps d’une lecture déposée sans lecture, comme hier',
    remplacements: [['          nbSansLectureFauteDeTemps++\n          await echecPassager(fichier.id, octets)\n          continue\n', '          nbSansLectureFauteDeTemps++\n          lecture = { etat: "ratee" }\n']],
    scenario: LECTURE_TROP_TARD,
  },
  {
    slug: 'receive-email', quoi: 'la pièce jointe sans le temps d’une lecture, à la dernière tentative, ni déposée ni consignée',
    remplacements: [['          nbSansLectureFauteDeTemps++\n          await echecPassager(fichier.id, octets)\n', '          nbSansLectureFauteDeTemps++\n          echecsPassagers.add(fichier.id)\n']],
    scenario: LECTURE_TROP_TARD_A_LA_DERNIERE,
  },
  {
    slug: 'receive-email', quoi: 'la pièce jointe prise par une réception pas achevée sautée comme achevée — 200, perdue',
    remplacements: [['        if (!(await reservationAchevee(supabase, reservee.empreinte, fichier.id))) {\n          if (derniere) nonDeposeesALaDerniere.push(fichier.id)\n          else nbPrisesNonAchevees++\n        }\n', '']],
    scenario: PRISE_NON_ACHEVEE,
  },
  {
    slug: 'receive-email', quoi: 'toute prise dite inachevée (une réception achevée rejouée sans fin)',
    remplacements: [['  return data !== null && typeof data.achevee_le === "string"\n', '  return false\n']],
    scenario: PRISE_ACHEVEE,
  },
  {
    slug: 'receive-email', quoi: 'l’état illisible de la réservation pris pour achevé (le côté qui perd)',
    remplacements: [[
      '      console.error(`[receive-email] état de la réservation illisible (${genreDeLErreur(error)}) : ${pieceJointeId}`)\n      return false\n',
      '      console.error(`[receive-email] état de la réservation illisible (${genreDeLErreur(error)}) : ${pieceJointeId}`)\n      return true\n',
    ]],
    scenario: ETAT_DE_LA_RESERVATION_ILLISIBLE,
  },
  // UN MOT DE PASSE DE PLUS DE 72 OCTETS (23-Q5), dans chacune des trois fonctions qui créent des comptes : le contrôle
  // oublié, compté en caractères, ou décalé d'un octet de part et d'autre.
  ...['create-cabinet', 'create-team-member', 'create-client-access'].flatMap((slug): DefautPlante[] => {
    const controle = '  if (new TextEncoder().encode(password).length > 72) {'
    return [
      {
        slug, quoi: 'le maximum des 72 octets oublié',
        remplacements: [[controle, '  if (false) {']],
        scenario: 'un mot de passe de plus de 72 octets (84) : 400 en français avant tout appel au service, rien d’écrit, aucun compte cherché',
      },
      {
        slug, quoi: 'le maximum compté en caractères et non en octets',
        remplacements: [[controle, '  if (password.length > 72) {']],
        scenario: 'un mot de passe de 39 caractères mais 74 octets : les lettres accentuées en pèsent deux : 400 en français avant tout appel au service, rien d’écrit, aucun compte cherché',
      },
      {
        slug, quoi: 'le maximum décalé d’un octet vers le bas (72 refusé)',
        remplacements: [[controle, '  if (new TextEncoder().encode(password).length > 71) {']],
        scenario: 'un mot de passe de 72 octets n’est pas refusé par la fonction : il atteint le service',
      },
      {
        slug, quoi: 'le maximum décalé d’un octet vers le haut (73 admis)',
        remplacements: [[controle, '  if (new TextEncoder().encode(password).length > 73) {']],
        scenario: 'un mot de passe de 73 octets, un de trop : 400 en français avant tout appel au service, rien d’écrit, aucun compte cherché',
      },
    ]
  }),
  // ── Relecture adverse du 12/12/2026 : taux-change-bce, banque-connexion, delete-cabinet ──
  {
    slug: 'taux-change-bce', quoi: 'l’appel à la BCE sans délai',
    remplacements: [['{ headers: { accept: "text/csv" }, signal: controleur.signal }', '{ headers: { accept: "text/csv" } }']],
    scenario: BCE_MUETTE,
  },
  {
    slug: 'taux-change-bce', quoi: 'la réponse de la BCE lue sans borne',
    remplacements: [['await lireBorne(reponse, MAX_REPONSE_BCE_OCTETS)', 'await reponse.text()']],
    scenario: BCE_TROP_VOLUMINEUSE,
  },
  {
    slug: 'taux-change-bce', quoi: 'le message du moteur rendu quand la BCE est injoignable',
    remplacements: [['json({ erreur: "La BCE n\'a pas pu être jointe : recommencez dans un instant.", devise, date }, 502)',
      'json({ erreur: `La BCE n\'a pas pu être jointe : ${(e as Error).message}`, devise, date }, 502)']],
    scenario: BCE_COUPEE,
  },
  {
    slug: 'taux-change-bce', quoi: 'la date jugée à sa seule forme',
    remplacements: [['    if (typeof date !== "string" || !dateCivileValide(date)) {', '    if (typeof date !== "string" || !/^\\d{4}-\\d{2}-\\d{2}$/.test(date)) {']],
    scenario: DATE_IMPOSSIBLE_POUR_LA_BCE,
  },
  {
    slug: 'taux-change-bce', quoi: 'le jour qui n’existe pas admis',
    remplacements: [[' && d.getUTCMonth() === mois - 1 && d.getUTCDate() === jour', '']],
    scenario: 'le 30 février : 400 en français, la BCE n’est pas appelée',
  },
  {
    slug: 'taux-change-bce', quoi: 'le message de la base rendu au refus de l’enregistrement',
    remplacements: [['(code ${codeDe(error)}).` }, 500)', '(${error.message}).` }, 500)']],
    scenario: COURS_REFUSE_PAR_LA_BASE,
  },
  {
    slug: 'taux-change-bce', quoi: 'le rattachement illisible rendu sous le message de la base',
    // Le bloc APPELANT ne lève plus que sous le code (relecture d'extract-piece, 12/12/2026) : le défaut fait tomber les deux barrières.
    remplacements: [
      ['      return json({ erreur: "Rattachement de l\'appelant invérifiable : la base n\'a pas répondu, recommencez dans un instant." }, 500)',
        '      return json({ erreur: message }, 500)'],
      ["    throw new Error(`Rattachement de l'appelant invérifiable (code ${code}).`)\n", "    throw new Error(`Rattachement de l'appelant invérifiable : ${(erreur as { message?: unknown }).message}`)\n"],
    ],
    scenario: RATTACHEMENT_EN_ANGLAIS,
  },
  {
    slug: 'banque-connexion', quoi: 'le message du prestataire rendu au refus',
    remplacements: [['`Le prestataire bancaire a refusé la demande (statut ${r.statut}).', '`Le prestataire bancaire a refusé la demande (statut ${r.statut}) ${messageDuPrestataire(r.donnees) ?? ""}.']],
    scenario: PRESTATAIRE_EN_ANGLAIS,
  },
  {
    slug: 'banque-connexion', quoi: 'le message de WebCrypto rendu au refus de la clé',
    remplacements: [
      ['  } catch {\n    throw new Error(CLE_ILLISIBLE)\n  }', '  } catch (e) {\n    throw e\n  }'],
      ['refus: message.startsWith("La clé privée de l\'application") ? message : CLE_ILLISIBLE', 'refus: message || CLE_ILLISIBLE'],
    ],
    scenario: CLE_QUE_WEBCRYPTO_REFUSE,
  },
  {
    slug: 'banque-connexion', quoi: 'le message de la base rendu quand l’accès ne se vérifie pas',
    remplacements: [['(code ${codeDe(erreurAcces)})', '(${erreurAcces.message})']],
    scenario: ACCES_EN_PANNE_EN_ANGLAIS,
  },
  {
    slug: 'banque-connexion', quoi: 'la réponse du prestataire lue sans borne',
    remplacements: [['octets = await lireBorne(reponse, MAX_REPONSE_OCTETS)', 'octets = new Uint8Array(await reponse.arrayBuffer())']],
    scenario: PAGE_DE_MOUVEMENTS_TROP_VOLUMINEUSE,
  },
  {
    slug: 'delete-cabinet', quoi: 'une lecture des super-administrateurs en panne prise pour un refus',
    remplacements: [['  if (superAdminError) {', '  if (false) {']],
    scenario: LECTURE_DES_SUPER_ADMINS_EN_PANNE,
  },
  {
    slug: 'delete-cabinet', quoi: 'un cabinet déjà parti pris pour supprimé',
    remplacements: [['  if (!retire) {', '  if (false) {']],
    scenario: CABINET_DEJA_PARTI,
  },
  {
    slug: 'delete-cabinet', quoi: 'le message de la base rendu au refus de la suppression',
    remplacements: [['(code ${codeDe(deleteError)}) : rien n\'a été retiré.', ': ${deleteError.message}']],
    scenario: SUPPRESSION_REFUSEE_EN_ANGLAIS,
  },
  {
    slug: 'delete-cabinet', quoi: 'un logo resté dans le seau public tu',
    remplacements: [['  if (bilan.liste === "lue" && bilan.echecs === 0) return null', '  if (bilan.liste === "lue") return null']],
    scenario: LOGOS_RESTES_DITS,
  },
]

describe.each(DEFAUTS_PLANTES.map((d) => [`${d.slug} : ${d.quoi}`, d] as const))('défaut planté — %s', (_nom, defaut) => {
  const contrat = CONTRATS.find((c) => c.slug === defaut.slug)!
  let mutee = ''
  let vraie = ''
  beforeAll(() => {
    // L'ancre se pose une fois, ou la mutation est à réécrire : `muter` lève.
    const scenario = contrat.scenarios.find((s) => s.nom === defaut.scenario)
    const servie = scenario ? sourceDuScenario(defaut.slug, scenario) : sourceDe(defaut.slug)
    vraie = defaut.source ? defaut.source(servie) : servie
    mutee = muter(vraie, defaut.remplacements)
    for (const s of [defaut.slug, ...(contrat.voisines ?? [])]) prechauffer(sourceDe(s))
    prechauffer(vraie)
    prechauffer(mutee)
  })

  it('les juges le voient — et ne voient rien sur la vraie source', async () => {
    const scenario = contrat.scenarios.find((s) => s.nom === defaut.scenario)
    expect(scenario, `scénario « ${defaut.scenario} » introuvable`).toBeDefined()
    expect(await jugerScenario(contrat, scenario!, contexte, vraie)).toEqual([])
    const fautes = await jugerScenario(contrat, scenario!, contexte, mutee)
    expect(fautes.length, 'le défaut planté est passé inaperçu').toBeGreaterThan(0)
  })
})

// DEPOT-EDGE-Q1 (A), 01/12/2026 : les défauts plantés de `recevoir_achat` (plateforme-agreee), dont les scénarios se jouent
// sous l'auteur de la connexion (SCENARIOS_RECEPTION_SOUS_L_AUTEUR, auteurDesConnexionsHttp.test.ts).
const DEFAUTS_DE_LA_RECEPTION: readonly { quoi: string; remplacements: [string, string][]; scenario: string }[] = [
  {
    quoi: 'les fichiers retirés sur toute erreur, coupure comprise',
    remplacements: [['    if (!refusRenduParLaBase(erreurPiece)) {\n', '    if (false) {\n']],
    scenario: RECEPTION_SANS_REPONSE_DE_LA_BASE,
  },
  {
    quoi: 'le retrait supposé fait, sans lire ce que le stockage rend',
    remplacements: [['    retires = error ? [] : cheminsRetires(chemins, nomsRendusRetires(data))\n', '    retires = error ? [] : chemins\n']],
    scenario: RECEPTION_AU_RETRAIT_SANS_EFFET,
  },
  {
    quoi: 'les fichiers d’une pièce refusée laissés au stockage',
    remplacements: [['    const restes = await retirerDeposes(c.admin, fichiers)\n', '    const restes = 0\n']],
    scenario: RECEPTION_REFUSEE_PAR_LA_BASE,
  },
  // La relecture adverse du 12/12/2026.
  {
    quoi: 'la clé de l’original reprend le nom que la plateforme donne au flux',
    remplacements: [['  const cheminOriginal = cleDuFichierDepose(c.dossierId, horodatage, "text/plain")\n',
      '  const cheminOriginal = `${c.dossierId}/${horodatage}-${nomFichier.replace(/[^a-zA-Z0-9.]+/g, "_")}`\n']],
    scenario: RECEPTION_SANS_LE_NOM_DANS_LA_CLE,
  },
  {
    quoi: 'une page plus longue que demandée lue en entier',
    remplacements: [['    const lus = resultats.length > bornes.taillePage ? resultats.slice(0, bornes.taillePage) : resultats\n',
      '    const lus = resultats\n']],
    scenario: LISTE_D_UNE_PAGE_TROP_LONGUE,
  },
  {
    quoi: 'un appel part encore après le mur du réseau',
    remplacements: [
      ['    if (!(reste >= RESTE_MINIMAL_D_UN_APPEL_MS)) return null\n', ''],
      ['signal: AbortSignal.timeout(Math.min(options.delaiMs, reste))', 'signal: AbortSignal.timeout(options.delaiMs)'],
    ],
    scenario: RECEPTION_D_UNE_PLATEFORME_LENTE,
  },
  // La relecture adverse du 26/12/2026 (plateforme-agreee#1) : un fichier déposé sans réponse du stockage ni retiré ni compté.
  {
    quoi: 'l’original déposé sans réponse laissé au stockage',
    remplacements: [['    const restes = echecPassagerDuStockage(erreurOriginal) ? await retirerDeposes(c.admin, [cheminOriginal]) : 0\n',
      '    const restes = 0\n']],
    scenario: `${RECEPTION_DEPOT_SANS_REPONSE} — l’original`,
  },
  {
    quoi: 'la version lisible déposée sans réponse laissée au stockage',
    remplacements: [['echecPassagerDuStockage(error) ? [cheminOriginal, cheminLisible] : [cheminOriginal]', '[cheminOriginal]']],
    scenario: `${RECEPTION_DEPOT_SANS_REPONSE} — la version lisible`,
  },
  {
    quoi: 'un refus du stockage tenu pour passager : un retrait tenté sur ce qui n’a pas été écrit',
    remplacements: [['    const restes = echecPassagerDuStockage(erreurOriginal) ? await retirerDeposes(c.admin, [cheminOriginal]) : 0\n',
      '    const restes = await retirerDeposes(c.admin, [cheminOriginal])\n']],
    scenario: RECEPTION_DEPOT_REFUSE,
  },
  {
    quoi: 'le fichier resté après un dépôt sans réponse, tu',
    remplacements: [['    return json({ error: `La facture n\'a pas pu être déposée (${citationDeLErreur(erreurOriginal)}).${laisse}`, fichiers_laisses: restes }, 500)\n',
      '    return json({ error: `La facture n\'a pas pu être déposée (${citationDeLErreur(erreurOriginal)}).`, fichiers_laisses: 0 }, 500)\n']],
    scenario: RECEPTION_DEPOT_SANS_REPONSE_LAISSE,
  },
  // La relecture adverse du 26/12/2026 (plateforme-agreee#2, B4RS-Q2) : le nom du fichier de la plateforme rendu au client.
  {
    quoi: 'lister_achats rend au client le nom du fichier de la plateforme',
    remplacements: [['    flux: recherche.flux.map(({ nom: _nom, direction: _direction, ...f }) => ({ ...f, deja_recue: recus.has(f.id) })),\n',
      '    flux: recherche.flux.map((f) => ({ ...f, deja_recue: recus.has(f.id) })),\n']],
    scenario: 'lister_achats — client « Achats » sur la base de B1 : les achats seuls, le point de reprise du cabinet ni lu ni écrit',
  },
  {
    quoi: 'la fonction ouvre la plateforme sans mur du réseau',
    remplacements: [['    echeance: debut + MUR_DU_RESEAU_MS,\n', '    echeance: Number.POSITIVE_INFINITY,\n']],
    scenario: RECEPTION_D_UNE_PLATEFORME_LENTE,
  },
  // diff-36#3 (relecture adverse du 01/01/2027) : un fichier que le retrait ne nomme pas, dit laissé sans être cherché ; une
  // relecture du stockage en erreur crue vide.
  {
    quoi: 'un fichier que le retrait ne nomme pas, dit laissé sans être cherché au stockage',
    remplacements: [['    if (!retires.includes(chemin) && await encoreAuStockage(admin, chemin)) restes++\n', '    if (!retires.includes(chemin)) restes++\n']],
    scenario: `${RECEPTION_ECHEC_SANS_ECRITURE} — la version lisible`,
  },
  {
    quoi: 'la relecture du stockage en erreur crue vide',
    remplacements: [['    if (error || !Array.isArray(data)) return true\n', '    if (error || !Array.isArray(data)) return false\n']],
    scenario: `${RECEPTION_ECHEC_SANS_ECRITURE} — la relecture du stockage en échec : le fichier dit laissé, le côté fermé`,
  },
]

describe.each(DEFAUTS_DE_LA_RECEPTION.map((d) => [d.quoi, d] as const))('défaut planté — plateforme-agreee : %s', (_nom, defaut) => {
  const contrat = CONTRATS.find((c) => c.slug === 'plateforme-agreee')!
  let mutee = ''
  beforeAll(() => {
    mutee = muter(sourceDe('plateforme-agreee'), defaut.remplacements)
    prechauffer(sourceDe('plateforme-agreee'))
    prechauffer(mutee)
  })

  it('les juges le voient — et ne voient rien sur la vraie source', async () => {
    const scenario = SCENARIOS_RECEPTION_SOUS_L_AUTEUR.find((s) => s.nom === defaut.scenario)
    expect(scenario, `scénario « ${defaut.scenario} » introuvable`).toBeDefined()
    expect(await jugerScenario(contrat, scenario!, contexte)).toEqual([])
    const fautes = await jugerScenario(contrat, scenario!, contexte, mutee)
    expect(fautes.length, 'le défaut planté est passé inaperçu').toBeGreaterThan(0)
  })
})
