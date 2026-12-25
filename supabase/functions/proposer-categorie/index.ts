// Edge Function : PROPOSER une catégorie pour UNE pièce, d'après le texte que l'OCR y a lu.
//
// Le bouton « Proposer une catégorie » de la fiche d'une pièce l'appelle, sur un clic, quand aucune
// règle ne connaît le fournisseur. Le contrat vit dans `src/lib/categorisationIa.ts`, recopié plus bas
// au caractère près : une liste FERMÉE de catégories filtrée sur le sens de la pièce, un extrait
// RECOPIÉ du document que le code retrouve dans le texte, et RIEN d'écrit — la fonction propose,
// l'opérateur applique dans la fiche, puis enregistre. Mesuré avant d'être construit (25/09/2026, les
// 42 textes du dossier `test`) : zéro code inventé, zéro inversion de sens, 6 propositions sur 7
// conformes aux décisions déjà prises par le cabinet.
//
// QUI APPELLE : un membre du cabinet qui a accès au dossier de la pièce (`admin_du_dossier`). Un client
// lit les pièces de son dossier mais n'a pas à voir de catégorie (accès client restreint, voir
// CLAUDE.md), et un compte inscrit seul n'est administrateur de rien.
//
// CE QUI SORT D'ICI : la proposition repart vers l'écran qui l'a demandée — l'extrait est un fragment
// d'un document que l'opérateur a déjà sous les yeux. Le JOURNAL, lui, ne porte que les tokens et
// l'issue, JAMAIS l'extrait : un fragment de document peut être un nom de patient (même règle que
// `extract-piece`).
//
// LE COÛT EST JOURNALISÉ, PAS PLAFONNÉ — la décision prise pour `extract-piece`, pour la même raison :
// de l'ordre de 0,003 $ par clic (≈ 1 950 tokens d'entrée mesurés), un clic par pièce que les règles ne
// couvrent pas. Le plafond, distinct de celui de l'assistant, s'ajoutera quand le volume le justifiera ;
// la ligne `[proposer-categorie] …` de `query_logs` est ce qui permettra d'en juger.

import AnthropicBedrock from "npm:@anthropic-ai/bedrock-sdk@0.33.4"
import { createClient } from "npm:@supabase/supabase-js@2"

// Le modèle que la mesure du 25/09/2026 a jugé. En changer demande une NOUVELLE mesure de la
// catégorisation (CLAUDE.md) : `categorisationIaCopie.test.ts` le fige, et vérifie que le harnais
// `evaluer-extraction`, appelé sans argument, mesure bien celui-là.
const MODELE_CATEGORIE = "eu.anthropic.claude-haiku-4-5-20251001-v1:0"

// L'APPEL AU MODÈLE A SON DÉLAI (relecture adverse du 12/12/2026), comme celui d'extract-piece (D6, `BUDGET_CITATION_MS`) et
// d'agent-comptable (ASSIST1Q1-Q3). Sans lui, le délai était celui du SDK — dix minutes, tentatives comprises — : un modèle
// qui ne répond pas menait la requête jusqu'au mur de la plateforme (150 s), qui la coupe sans réponse lisible, l'opérateur
// voyant une erreur sans phrase. Au-delà, l'appel est abandonné et la fonction le dit (504, RFC 9110, § 15.6.5 : la passerelle
// n'a pas eu de réponse à temps) ; rien n'est proposé, rien n'est écrit, comme toujours ici. Une minuterie et un
// `AbortController` plutôt que `AbortSignal.timeout` : la minuterie que le harnais des Edge Functions sait faire tomber.
const DELAI_DE_LA_PROPOSITION_MS = 30_000
const REFUS_DU_DELAI = "Le modèle n’a pas répondu à temps : choisissez la catégorie à la main, ou redemandez la proposition dans un instant."

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TYPES_PIECE = ["achat", "vente", "note_frais", "autre"]

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders },
  })
}

// ── DÉBUT COPIE categorisationIa ────────────────────────────────────────────────────────────────
// Ce bloc est recopié AU CARACTÈRE PRÈS dans les Edge Functions qui en ont besoin (elles sont
// auto-portées). `categorisationIaCopie.test.ts` compare le texte de chaque copie à celui-ci, puis
// l'EXÉCUTE : une copie qui se reformate doit être recopiée, pas « à peu près » tenue à jour. Le bloc
// ne dépend donc de rien d'autre que de lui-même — pas même de `types.ts`.

/** Ce que le modèle voit d'une catégorie : jamais son identifiant, qui ne lui dirait rien. */
export interface CategoriePourIa {
  code: string
  libelle: string
  poste_2035: string | null
  compte_comptable: string | null
}

export type NatureCategorie = 'dépense' | 'recette'

export type IssueProposition =
  // Un code de la liste, justifié par un extrait retrouvé dans le texte : la seule issue proposable.
  | 'retenue'
  // Le modèle rend null : une RÉPONSE, pas une faute — un champ vide se remplit à la main.
  | 'abstention'
  // Un code hors de la liste PROPOSÉE : composé par le modèle, ou pris dans la nature contraire à
  // celle de la pièce — les deux sont rejetés de la même façon, puisque le modèle ne les a pas reçus.
  | 'code inconnu'
  // Un code sans justification, ou une « justification » sans un seul mot : rien à montrer.
  | 'indice manquant'
  // Une justification que le document ne porte pas : composée, comme une citation inventée.
  | 'indice absent du texte'
  // Pas d'objet JSON exploitable dans la réponse.
  | 'réponse illisible'

export interface PropositionVerifiee {
  /** Non nul SEULEMENT quand l'issue est « retenue » : c'est la seule proposition qu'on montre. */
  code: string | null
  /** L'extrait du document, tel que le modèle l'a recopié — ou null. */
  indice: string | null
  issue: IssueProposition
}

// La NATURE se lit au compte, pas au libellé : un plan comptable range les charges en classe 6 et les
// produits en classe 7, c'est un invariant du PCG et non un usage. Une catégorie sans compte n'a pas
// de nature déclarée — on ne la devine pas.
export function natureCategorie(categorie: { compte_comptable: string | null }): NatureCategorie | null {
  const compte = categorie.compte_comptable?.trim() ?? ''
  if (compte.startsWith('6')) return 'dépense'
  if (compte.startsWith('7')) return 'recette'
  return null
}

// LA MÊME NORMALISATION QUE `verifierCitations` pour un tiers (extractionChamps.ts), et un test le
// vérifie : blancs réduits (l'OCR ne les recolle pas de façon stable, et une espace insécable en vaut
// une ordinaire), casse ignorée — mais les ACCENTS CONSERVÉS. Les aplatir laisserait passer un extrait
// que le document ne porte pas, et c'est précisément la frontière entre « recopier » et « ressembler ».
// Jamais de retrait complet des blancs non plus : ce serait souder deux mots voisins, donc fabriquer
// un extrait absent du document.
export function normaliserIndice(texte: string): string {
  return texte.replace(/\s+/g, ' ').trim().toLowerCase()
}

// Le SENS d'une pièce, lu sur son type : une pièce de vente est une recette, un achat ou une note de
// frais une dépense. « autre » ne dit rien, et on ne le devine pas.
export function sensDePiece(typePiece: string | null): NatureCategorie | null {
  if (typePiece === 'vente') return 'recette'
  if (typePiece === 'achat' || typePiece === 'note_frais') return 'dépense'
  return null
}

export interface QuestionCategorisation {
  prompt: string
  /** Les SEULS codes que la vérification acceptera : exactement ceux que le prompt propose. */
  codes: string[]
}

/**
 * La question posée pour UNE pièce : le prompt, et la liste des codes qu'on acceptera en retour —
 * rendus ensemble, pour qu'ils ne puissent pas désigner deux listes différentes.
 *
 * LA LISTE EST FILTRÉE SUR LE SENS DE LA PIÈCE, ET C'EST LA MESURE QUI L'A IMPOSÉ (25/09/2026). Sans
 * ce filtre, 4 factures de télésecrétariat sur 16 ont été proposées en « Ventes / prestations », avec
 * un extrait bien présent sur le document : le fournisseur y facture des « prestations », et le
 * modèle a lu le mot du point de vue de celui qui les VEND. Une charge proposée en recette compte deux
 * fois à l'envers dans le résultat, et la vérification de l'extrait ne peut pas la voir — le mot est
 * bien imprimé. Une catégorie de l'autre nature n'est donc plus proposée du tout ; si le modèle la
 * rend quand même, elle est hors de la liste et rejetée comme un code inventé.
 *
 * Ce que ça coûte, et c'est le sens prudent : une pièce mal typée (une indemnité enregistrée comme
 * achat, le type par défaut) ne reçoit pas de proposition — un clic de plus, contre une recette
 * fabriquée. Le prompt demande alors de rendre null plutôt que de forcer.
 */
export function questionCategorisation(
  categories: readonly CategoriePourIa[], sens: NatureCategorie | null,
): QuestionCategorisation {
  const proposables = sens === null
    ? [...categories]
    : categories.filter((c) => {
      const nature = natureCategorie(c)
      return nature === null || nature === sens
    })
  return { prompt: promptCategorisation(proposables, sens), codes: proposables.map((c) => c.code) }
}

/**
 * Le prompt, construit à partir de la liste des catégories proposables — la liste FERMÉE dans laquelle
 * le modèle doit choisir — et du sens de la pièce. Le texte OCR est ajouté par l'appelant, après
 * `--- TEXTE ---`, comme pour l'extraction des champs. Passer par `questionCategorisation`, qui filtre
 * la liste et rend les codes à accepter avec le prompt.
 *
 * Trois choses y sont dites, et chacune répare une façon connue de se tromper :
 *   - **recopier l'extrait, jamais le reformuler** — c'est la condition de la vérification ;
 *   - **null est une bonne réponse** — sans ça un modèle remplit toujours, et une catégorie plausible
 *     est exactement ce qu'un opérateur pressé valide sans la relire ;
 *   - **la catégorie fourre-tout n'est pas une abstention** — un modèle qui hésite se réfugie dans
 *     « Autre », ce qui a l'air d'une réponse et n'en est pas une.
 *
 * LE SENS DE LA PIÈCE EST DONNÉ, et dit du point de vue du professionnel : une première version ne le
 * donnait pas — `type_piece` vaut « achat » par défaut, donc il paraissait n'apprendre rien — et la
 * mesure l'a démentie (voir `questionCategorisation`). Le type par défaut se trompe rarement ; le
 * modèle, lui, se trompait de point de vue sur un mot aussi courant que « prestations ».
 */
export function promptCategorisation(categories: readonly CategoriePourIa[], sens: NatureCategorie | null): string {
  const lignes = categories.map((c) => {
    const morceaux = [c.code, c.libelle]
    if (c.poste_2035) morceaux.push(`poste 2035 « ${c.poste_2035} »`)
    const nature = natureCategorie(c)
    if (nature) morceaux.push(nature)
    return `- ${morceaux.join(' — ')}`
  })

  const phraseSens = sens === 'dépense'
    ? `Cette pièce est une DÉPENSE du professionnel dont on tient la comptabilité : ce qu'il a acheté ou
payé. Si le document parle de « prestations » ou de « ventes », ce sont celles du fournisseur. Seules
les catégories de dépense sont proposées ; si le document montre au contraire de l'argent reçu (un
remboursement, une indemnité), rends null.\n\n`
    : sens === 'recette'
      ? `Cette pièce est une RECETTE du professionnel dont on tient la comptabilité : de l'argent qu'il a
encaissé. Seules les catégories de recette sont proposées ; si le document montre au contraire une
dépense, rends null.\n\n`
      : ''

  return `Tu classes une pièce comptable française dans UNE catégorie, d'après le texte OCR du document.

${phraseSens}Catégories possibles (code — libellé — poste de la déclaration 2035 — nature) :
${lignes.join('\n')}

Réponds uniquement par un objet JSON à deux clés :
- categorie : le CODE exact d'une catégorie de la liste ci-dessus, ou null.
- indice : quelques mots RECOPIÉS d'une seule ligne du texte, tels qu'ils sont imprimés, qui montrent
  ce qui a été acheté ou encaissé et justifient ce choix ("FOUR MICRO-ONDES", "Abonnement mensuel",
  "Péage"). Pas de phrase de ta main, pas de reformulation, pas de morceaux de lignes différentes
  mis bout à bout. null si categorie est null.

null est une bonne réponse. Rends-le si le texte ne dit pas ce qui a été acheté ou encaissé, ou si
tu hésites entre plusieurs catégories : une catégorie laissée vide se choisit à la main, une
catégorie plausible mais fausse risque d'être validée sans être relue.

Une catégorie fourre-tout (« Autre », « Divers ») est une vraie catégorie, pour ce qu'aucune autre ne
couvre — pas une façon de ne pas choisir.`
}

// LES RÉGLAGES DE L'APPEL FONT PARTIE DE LA QUESTION autant que le prompt : la mesure et la production
// les partagent, donc ils vivent dans ce bloc. La température nulle rend la réponse REPRODUCTIBLE : une
// même pièce redemandée reçoit la même proposition, sans quoi l'opérateur ne saurait laquelle croire.
// CE QU'ELLE NE FAIT PAS, mesuré plutôt que prêté : passer à zéro n'a changé la réponse que d'1 pièce
// sur 42. La dispersion vue sur un même fournisseur (seize factures mensuelles : 3 « Honoraires »,
// 1 « Autre », 12 sans proposition) vient donc des DOCUMENTS, pas du tirage — et c'est aux règles
// apprises de l'effacer (`tiersCategories.ts`) : le modèle n'est interrogé que pour un fournisseur
// qu'aucune règle ne connaît encore.
export const REGLAGES_MODELE = { max_tokens: 300, temperature: 0 } as const

// Un extrait qui ne contient aucun mot ne justifie rien : « € », « 12,00 » ou « N° » se retrouvent
// dans presque tous les textes, donc passeraient la vérification sans rien montrer à l'opérateur.
const UN_MOT = /\p{L}{3,}/u

/**
 * Vérifie la réponse BRUTE du modèle : la lit, contrôle que le code est dans la liste et que
 * l'extrait figure dans le texte source. Rend une seule issue, jamais une proposition « à moitié
 * vraie » : un code juste sans justification n'est pas proposable, parce qu'il n'y aurait rien à
 * montrer à l'opérateur pour qu'il juge.
 */
export function verifierProposition(
  brut: string | null | undefined, codes: readonly string[], texte: string,
): PropositionVerifiee {
  const illisible: PropositionVerifiee = { code: null, indice: null, issue: 'réponse illisible' }

  // Le modèle entoure parfois son objet d'un bloc de code ou d'une phrase : on prend du premier `{`
  // au dernier `}`, comme l'extraction des champs.
  const json = brut?.match(/\{[\s\S]*\}/)?.[0]
  if (!json) return illisible
  // Un texte qui commence par `{` et se lit en JSON est forcément un objet : pas de tableau ni de
  // valeur nue à écarter ici, seulement un JSON invalide.
  let reponse: { categorie?: unknown; indice?: unknown }
  try {
    reponse = JSON.parse(json)
  } catch {
    return illisible
  }
  const { categorie, indice } = reponse

  // Absente, nulle ou vide : le modèle dit qu'il ne tranche pas. Une réponse, pas une faute.
  if (categorie == null || (typeof categorie === 'string' && categorie.trim() === '')) {
    return { code: null, indice: null, issue: 'abstention' }
  }
  if (typeof categorie !== 'string') return illisible

  // La casse n'est pas une invention (« Honoraires » pour « honoraires ») ; tout le reste l'est. Le
  // code rendu est TOUJOURS celui de la liste, jamais la graphie du modèle.
  const demande = categorie.trim()
  const code = codes.find((c) => c === demande) ?? codes.find((c) => c.toLowerCase() === demande.toLowerCase())
  if (!code) return { code: null, indice: null, issue: 'code inconnu' }

  if (typeof indice !== 'string' || !UN_MOT.test(indice)) {
    return { code: null, indice: typeof indice === 'string' ? indice : null, issue: 'indice manquant' }
  }
  if (!normaliserIndice(texte).includes(normaliserIndice(indice))) {
    return { code: null, indice, issue: 'indice absent du texte' }
  }
  return { code, indice, issue: 'retenue' }
}
// ── FIN COPIE categorisationIa ──────────────────────────────────────────────────────────────────

// ── DÉBUT COPIE citationDeLErreur ────────────────────────────────────────────────────────────────────────────────────────
// Copié À L'IDENTIQUE dans les Edge Functions qui citent une erreur reçue ; citationDeLErreurCopie.test.ts compare chaque copie
// à ce bloc, la compile seule et l'exécute contre ce module.
/** Le code, le statut ou le nom d'une erreur reçue, jamais son message : ce qu'une réponse ou un journal en dit. */
export function citationDeLErreur(erreur: unknown): string {
  if (erreur === null || erreur === undefined) return "aucune erreur rendue"
  if (typeof erreur !== "object") return "erreur sans code"
  const { code, status, statusCode, name } = erreur as { code?: unknown; status?: unknown; statusCode?: unknown; name?: unknown }
  const mot = (v: unknown) => (typeof v === "string" && /^[A-Za-z0-9_]{1,40}$/.test(v) ? v : null)
  const leCode = mot(code)
  const leStatut = [status, statusCode].find((v) => typeof v === "number" && Number.isInteger(v) && v >= 100 && v <= 599)
  const parties = [leCode === null ? null : `code ${leCode}`, leStatut === undefined ? null : `statut ${leStatut}`]
    .filter((p): p is string => p !== null)
  if (parties.length > 0) return parties.join(", ")
  const leNom = mot(name)
  return leNom !== null && leNom !== "Error" ? `erreur ${leNom}` : "erreur sans code"
}
// ── FIN COPIE citationDeLErreur ──────────────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT CLÉS SUPABASE ─────────────────────────────────────────────────────────────────────────
// Les clés d'API de Supabase, lues dans les variables que la plateforme pose elle-même. Les clés
// historiques (`anon`, `service_role`) étaient des jetons signés du projet, et Supabase les coupe à la
// fin de 2026 ; les nouvelles arrivent dans deux objets JSON « nom → clé », `SUPABASE_PUBLISHABLE_KEYS`
// et `SUPABASE_SECRET_KEYS`, et ce projet se sert de la clé nommée `default`. Une variable absente,
// illisible ou sans clé `default` de la bonne forme LÈVE : une clé vide ferait refuser chaque requête
// pour une raison que personne ne lirait. Le message ne cite jamais la clé.
// Bloc copié à l'identique dans chaque fonction qui parle à la base : `clesSupabase.test.ts` compare
// les copies et exécute celle-ci.
function cleSupabase(variable: "SUPABASE_PUBLISHABLE_KEYS" | "SUPABASE_SECRET_KEYS", brut: string | undefined): string {
  const prefixe = variable === "SUPABASE_SECRET_KEYS" ? "sb_secret_" : "sb_publishable_"
  if (!brut) throw new Error(`${variable} est absente de l'environnement de la fonction.`)
  let cles: unknown
  try {
    cles = JSON.parse(brut)
  } catch {
    throw new Error(`${variable} n'est pas un objet JSON lisible.`)
  }
  const cle = cles !== null && typeof cles === "object" ? (cles as Record<string, unknown>).default : undefined
  if (typeof cle !== "string" || !cle.startsWith(prefixe) || cle.length === prefixe.length) {
    throw new Error(`${variable} ne porte pas de clé « default » de la forme ${prefixe}…`)
  }
  return cle
}
// ── FIN CLÉS SUPABASE ───────────────────────────────────────────────────────────────────────────

// ── DÉBUT DEUX FACTEURS ──────────────────────────────────────────────────────────────────────────────────────────────
// La double authentification exigée d'un compte (C7, second temps ; migration `deux_facteurs_exiges`, PRÉPARÉE). Une
// fonction qui lit avec la clé secrète contourne la RLS et la pré-requête de PostgREST : elle refuse donc elle-même, en
// 403 et avant toute dépense, un jeton `aal1` d'un compte que le cabinet a exigé, et tout jeton émis avant le retrait du
// second facteur du compte (l'appareil perdu, `aal2` compris). La base le dit, lue au jeton de l'appelant
// (`deux_facteurs_satisfaits`, que la pré-requête laisse passer) ; une réponse illisible rend 503 (le côté fermé). Le
// drapeau reste baissé tant que la migration n'est pas en base : la fonction SQL n'existerait pas, et chaque appel
// tomberait en 503. Bloc identique dans chaque fonction qui agit pour un compte (edgeFunctionsDeuxFacteurs.test.ts).
const DEUX_FACTEURS_EXIGES_EN_BASE = false

interface AppelantDesDeuxFacteurs {
  rpc: (fonction: "deux_facteurs_satisfaits") => PromiseLike<{ data: unknown; error: unknown }>
}

async function refusDesDeuxFacteurs(appelant: AppelantDesDeuxFacteurs): Promise<Response | null> {
  if (!DEUX_FACTEURS_EXIGES_EN_BASE) return null
  let satisfaite: unknown = null
  try {
    const { data, error } = await appelant.rpc("deux_facteurs_satisfaits")
    satisfaite = error ? null : data
  } catch {
    satisfaite = null
  }
  if (satisfaite === true) return null
  if (satisfaite === false) {
    return json({
      error: "Cette session ne satisfait pas la double authentification de ce compte : donner le code de l'application d'authentification, ou se reconnecter si le second facteur a été retiré, avant de recommencer.",
    }, 403)
  }
  return json({ error: "La double authentification de ce compte n'a pas pu être vérifiée : recommencer dans un instant." }, 503)
}
// ── FIN DEUX FACTEURS ────────────────────────────────────────────────────────────────────────────────────────────────

// ── DÉBUT OPTION DU CABINET ──────────────────────────────────────────────────────────────────────────────────────────
// Les modules du cabinet (conception 56, § 3.2, étage 2 ; OPT5). Une fonction rangée sous un module optionnel
// (src/lib/modulesDuCabinet.ts, `MODULE_DE_LA_FONCTION`) le refuse en 403 quand le cabinet DU DOSSIER ne l'a pas ouvert,
// AVANT toute dépense et toute écriture, et APRÈS le contrôle de son appelant : un appelant qui n'est pas admis au dossier
// garde la réponse d'hier, qui ne dit pas si le dossier existe. Les modules se lisent au jeton de l'APPELANT, par
// `modules_ouverts_du_dossier` (migration `options_des_cabinets`, security definer : le cabinet du dossier et ses accès
// client) ; une réponse illisible, d'une autre forme, ou un module inconnu rend 503 — le côté fermé, comme les droits. Le
// socle ne lit rien. La liste et les mots sont ceux de modulesDuCabinet.ts ; bloc identique dans chaque fonction qui le
// porte, gardé par optionDuCabinetCopie.test.ts, joué en HTTP par edgeFunctionsOptionDuCabinet.test.ts.
const MODULES_DU_CABINET = [
  "tenue", "facturation", "facture_electronique", "assurance_maladie", "espace_client", "assistant", "honoraires",
  "connexion_bancaire",
] as const
type ModuleDuCabinet = typeof MODULES_DU_CABINET[number]
const REFUS_DU_MODULE_FERME = "Ce module n’est pas ouvert au cabinet de ce dossier."
const REFUS_DES_OPTIONS_ILLISIBLES = "Les options du cabinet de ce dossier n’ont pas pu être lues."

interface AppelantDesOptions {
  rpc: (fonction: "modules_ouverts_du_dossier", args: { p_dossier_id: string }) => PromiseLike<{ data: unknown; error: unknown }>
}

/** Les modules ouverts tels que la base les rend — des textes de la liste fermée, chacun une fois —, sinon nul. */
function modulesOuvertsLus(valeur: unknown): ModuleDuCabinet[] | null {
  if (!Array.isArray(valeur)) return null
  const connus: readonly string[] = MODULES_DU_CABINET
  if (!valeur.every((v): v is ModuleDuCabinet => typeof v === "string" && connus.includes(v))) return null
  if (new Set(valeur).size !== valeur.length) return null
  return valeur
}

/** Le refus du module que cet appel exige, ou nul : rien n'est lu pour le socle. */
async function refusDuModule(
  appelant: AppelantDesOptions, dossierId: string, module: ModuleDuCabinet | "socle",
): Promise<{ statut: 403 | 503; error: string } | null> {
  if (module === "socle") return null
  let ouverts: ModuleDuCabinet[] | null = null
  try {
    const { data, error } = await appelant.rpc("modules_ouverts_du_dossier", { p_dossier_id: dossierId })
    ouverts = error ? null : modulesOuvertsLus(data)
  } catch {
    ouverts = null
  }
  if (ouverts === null) return { statut: 503, error: REFUS_DES_OPTIONS_ILLISIBLES }
  return ouverts.includes(module) ? null : { statut: 403, error: REFUS_DU_MODULE_FERME }
}
// ── FIN OPTION DU CABINET ────────────────────────────────────────────────────────────────────────────────────────────

// UNE PIÈCE « AUTRE » D'UN DOSSIER DE SANTÉ NE PART PAS AU MODÈLE (PATIENT-CAT-Q1, préparée le 24/12/2026 derrière cette
// constante, LEVÉE le 25/12/2026 sur la réponse (A) du cabinet). Son texte lu peut nommer un patient (une feuille de soins, un décompte), que
// l'assistant tait déjà dans un dossier de santé (PATIENT-Q3). Levée, la fonction la refuse en 422, comme une pièce de vente
// (PATIENT-Q1) : sur son type ENREGISTRÉ comme sur celui que la fiche affiche, après l'appelant et le module, avant toute lecture du
// texte et toute dépense. « Dossier de santé » : la règle de la section de l'assurance maladie, au côté fermé, par le bloc COPIE
// sectionAssuranceMaladie ci-dessous (celui de l'assistant, au caractère près) — le code NAF et les deux imports comptés, lus AU
// JETON DE L'APPELANT ; une lecture refusée ou illisible tient le dossier pour un dossier de santé, comme l'assistant. Baissée,
// rien ne se lisait de plus : la réponse d'hier, à l'octet (éprouvée par edgeRefusDesPiecesAutresEnSante.test.ts). Sa jumelle de l'application : `REFUS_DES_PIECES_AUTRES_EN_SANTE`
// (src/lib/propositionDeCategorieOfferte.ts), qui retire le bouton de la fiche dans les mêmes cas.
const REFUS_DES_PIECES_AUTRES_EN_SANTE = true
const REFUS_D_UNE_PIECE_AUTRE_EN_SANTE = "Une pièce « autre » d’un dossier de santé ne reçoit pas de proposition de catégorie : son texte peut nommer un patient au modèle. Choisissez sa catégorie à la main."

// ── DÉBUT COPIE sectionAssuranceMaladie ──────────────────────────────────────────────────────────────────────────────
// LA RÈGLE DE LA SECTION, COPIÉE DANS L'ASSISTANT (PATIENT-Q3 (A), 02/12/2026). L'original vit ici ; il est copié À L'IDENTIQUE
// dans agent-comptable, auto-portée, qui en tire le dossier de SANTÉ où une pièce « autre » et l'écriture d'un crédit qui cite
// une pièce ne nomment plus personne au modèle (`dossierDeSanteAuModele`) ; sectionAssuranceMaladieCopie.test.ts compare la
// copie au caractère près et l'exécute contre l'original.

/** Pourquoi le CODE offre la section ou non : `sante` (la division 86) et `liste` (la liste fermée), les seules qui l'offrent ; `non-lu`, le dossier (ou sa colonne) pas encore lu ;
 *  `absent`, aucun code au dossier ; `illisible`, un code qui n'a pas la forme d'un code NAF ; `hors-sante`, un code NAF
 *  lisible hors de la division 86 et de la liste fermée. */
export type RaisonDuCode = 'sante' | 'liste' | 'non-lu' | 'absent' | 'illisible' | 'hors-sante'

/** Pourquoi la section s'offre ou non : la raison du code, ou `imports` — offerte par des imports déjà en base alors que le
 *  code ne l'offrirait pas (NOE4Q1-Q2 (A)). */
export type RaisonDeLaSection = RaisonDuCode | 'imports'

/** Ce que l'écran sait des imports du dossier : `au-moins-un`, une ligne lue ; `aucun`, la liste lue EN ENTIER et vide ;
 *  `inconnu`, rien de sûr (pas revenue, refusée, partielle sans ligne, drapeau baissé). Seul `au-moins-un` change la règle. */
export type ImportsDeLaSection = 'au-moins-un' | 'aucun' | 'inconnu'

export interface SectionAssuranceMaladie {
  readonly offerte: boolean
  readonly raison: RaisonDeLaSection
  /** Ce que le code seul décide, que les imports l'emportent ou non : la phrase du cabinet le dit avec eux. */
  readonly raisonDuCode: RaisonDuCode
  /** Le code lu, sous la forme « 86.90D », quand il a la forme d'un code NAF ; nul sinon. */
  readonly code: string | null
}

/** La division de la santé humaine (NAF rév. 2, section Q). */
export const DIVISION_DE_LA_SANTE = '86'

/** Les codes hors de la division 86 qui offrent aussi la section (NOE4Q1-Q1 (B)), sous la forme de SIRENE ; liste FERMÉE. */
export const CODES_HORS_DE_LA_DIVISION: readonly string[] = ['47.73Z', '47.74Z', '47.78A', '49.32Z']

const FORME_DU_CODE = /^(\d{2})\.?(\d{2})([A-Z])$/

/** Le code NAF sous la forme « 86.90D », ou nul s'il n'en a pas la forme (les espaces de bord retirés, la lettre en
 *  majuscule ; rien d'autre n'est corrigé). */
export function codeNafLu(code: string): string | null {
  const m = FORME_DU_CODE.exec(code.trim().toUpperCase())
  return m ? `${m[1]}.${m[2]}${m[3]}` : null
}

/** Ce que le code NAF seul décide (NOE4-Q1 (C), NOE4Q1-Q1 (B)), et le code lu. */
function regleDuCode(codeNaf: string | null | undefined): { raison: RaisonDuCode; code: string | null } {
  if (codeNaf === undefined) return { raison: 'non-lu', code: null }
  if (codeNaf === null || codeNaf.trim() === '') return { raison: 'absent', code: null }
  const code = codeNafLu(codeNaf)
  if (code === null) return { raison: 'illisible', code: null }
  if (code.startsWith(`${DIVISION_DE_LA_SANTE}.`)) return { raison: 'sante', code }
  if (CODES_HORS_DE_LA_DIVISION.includes(code)) return { raison: 'liste', code }
  return { raison: 'hors-sante', code }
}

/** La règle de NOE4-Q1 (C), de NOE4Q1-Q1 (B) et de NOE4Q1-Q2 (A). `codeNaf` : la colonne `dossiers.code_naf` telle que
 *  l'écran l'a lue — `undefined` tant que le dossier (ou cette colonne) n'est pas lu, `null` quand il n'en a pas. `imports` :
 *  ce que l'écran sait des imports du dossier (`importsDeLaLecture`), sans valeur par défaut. */
export function sectionAssuranceMaladie(codeNaf: string | null | undefined, imports: ImportsDeLaSection): SectionAssuranceMaladie {
  const { raison, code } = regleDuCode(codeNaf)
  if (raison === 'sante' || raison === 'liste') return { offerte: true, raison, raisonDuCode: raison, code }
  if (imports === 'au-moins-un') return { offerte: true, raison: 'imports', raisonDuCode: raison, code }
  return { offerte: false, raison, raisonDuCode: raison, code }
}

/** Ce que deux comptes des imports du dossier (`count` lu avec `head`, les paiements et le facturé) disent de leur existence :
 *  un compte positif en prouve un ; `aucun` seulement si chaque compte est lu, sans erreur, et nul ; tout le reste `inconnu`. */
export function importsDesComptes(comptes: readonly { count: number | null; error: unknown }[]): ImportsDeLaSection {
  if (comptes.some((c) => c.error == null && typeof c.count === 'number' && c.count > 0)) return 'au-moins-un'
  return comptes.length > 0 && comptes.every((c) => c.error == null && c.count === 0) ? 'aucun' : 'inconnu'
}

/** Les raisons du code qui ne disent pas un dossier hors de la santé (ASSIST3-Q2 (A), 14/12/2026) : aucun code, un code
 *  illisible, ou pas encore lu. */
const CODES_QUI_NE_DISENT_RIEN: readonly RaisonDuCode[] = ['absent', 'illisible', 'non-lu']

/** Le dossier est-il de SANTÉ pour ce qui part au modèle de l'assistant (PATIENT-Q3 (A)) : la règle de la section, et le côté
 *  fermé de la vie privée — des imports qu'on n'a pas pu compter, ou un code NAF qu'on ne lit pas (absent, illisible, pas
 *  encore lu ; ASSIST3-Q2 (A)), le font tenir pour un dossier de santé. Seul un code NAF LISIBLE hors de la santé, sans import
 *  compté, ne l'est pas. */
export function dossierDeSanteAuModele(codeNaf: string | null | undefined, imports: ImportsDeLaSection): boolean {
  const section = sectionAssuranceMaladie(codeNaf, imports)
  return section.offerte || imports === 'inconnu' || CODES_QUI_NE_DISENT_RIEN.includes(section.raisonDuCode)
}
// ── FIN COPIE sectionAssuranceMaladie ────────────────────────────────────────────────────────────────────────────────

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders })
  }
  if (req.method !== "POST") {
    return json({ error: "Méthode non autorisée." }, 405)
  }

  const authHeader = req.headers.get("Authorization")
  if (!authHeader) {
    return json({ error: "Non authentifié." }, 401)
  }

  try {
    const supabaseAsCaller = createClient(Deno.env.get("SUPABASE_URL")!, cleSupabase("SUPABASE_PUBLISHABLE_KEYS", Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")), {
      global: { headers: { Authorization: authHeader } },
    })
    const { data: appelant, error: erreurAppelant } = await supabaseAsCaller.auth.getUser()
    if (erreurAppelant || !appelant.user) {
      return json({ error: "Non authentifié." }, 401)
    }
    // La double authentification exigée (bloc DEUX FACTEURS) : refusée avant toute autre lecture.
    const refusDeuxFacteurs = await refusDesDeuxFacteurs(supabaseAsCaller)
    if (refusDeuxFacteurs) return refusDeuxFacteurs

    let corps: unknown
    try {
      corps = await req.json()
    } catch {
      return json({ error: "Corps de requête invalide." }, 400)
    }
    // Un JSON lisible n'est pas encore un objet : lire un champ de `null` levait, et la fonction rendait alors le
    // message du moteur au lieu d'un refus (le patron d'agent-comptable, 09/10/2026). Le navigateur envoie toujours un
    // objet ; tout le reste se refuse ici, avant la pièce, la base et le modèle. Un `pieceId` d'une autre forme qu'un
    // texte est déjà refusé plus bas, avec l'UUID.
    if (corps === null || typeof corps !== "object" || Array.isArray(corps)) {
      return json({ error: "Corps de requête invalide : un objet JSON est attendu." }, 400)
    }
    const payload = corps as { pieceId?: unknown; typePiece?: unknown }
    const pieceId = typeof payload.pieceId === "string" ? payload.pieceId.trim() : ""
    if (!UUID.test(pieceId)) {
      return json({ error: "pieceId : l'identifiant d'une pièce est attendu." }, 400)
    }

    // TOUT SE LIT AVEC LE JETON DE L'APPELANT : la fonction n'écrit rien et n'a besoin d'aucun
    // privilège de plus que lui — la RLS dit déjà ce qu'il peut voir.
    const { data: piece, error: erreurPiece } = await supabaseAsCaller
      .from("pieces")
      .select("id, dossier_id, type_piece")
      .eq("id", pieceId)
      .maybeSingle()
    if (erreurPiece) {
      return json({ error: `Lecture de la pièce impossible : ${citationDeLErreur(erreurPiece)}` }, 500)
    }
    // L'identifiant du dossier finit dans un filtre PostgREST écrit en texte : il doit en être un.
    if (!piece || !UUID.test(piece.dossier_id)) {
      return json({ error: "Pièce introuvable." }, 404)
    }

    // Un CLIENT lit les pièces de son dossier — ses propres dépôts — : la RLS ne suffit donc pas à dire
    // qu'on est du cabinet. Même contrôle que les autres fonctions d'un dossier.
    const { data: aAcces, error: erreurAcces } = await supabaseAsCaller
      .rpc("admin_du_dossier", { p_dossier_id: piece.dossier_id })
    if (erreurAcces) {
      return json({ error: `Contrôle d'accès impossible : ${citationDeLErreur(erreurAcces)}` }, 500)
    }
    if (!aAcces) {
      return json({ error: "Pièce introuvable." }, 404)
    }
    // Le module « Assistant IA » du cabinet du dossier (bloc OPTION DU CABINET) : après l'appelant, avant toute dépense.
    const refusModule = await refusDuModule(supabaseAsCaller, piece.dossier_id, "assistant")
    if (refusModule) return json({ error: refusModule.error }, refusModule.statut)

    // UNE PIÈCE DE VENTE NE PART PAS AU MODÈLE (PATIENT-Q1 (A), 02/12/2026 ; RGPD.md § 8.7) : son texte lu nomme le client
    // — chez un praticien de santé, un patient —, que l'assistant tait déjà (VF9C-Q1). Refusée sur son type ENREGISTRÉ comme
    // sur celui que la fiche affiche, après l'appelant et avant toute lecture du texte : rien n'est lu, rien n'est facturé.
    // Une pièce de vente mal typée « achat » n'est pas couverte (PATIENT-Q3) : c'est le type qui décide.
    if (piece.type_piece === "vente" || payload.typePiece === "vente") {
      return json({ error: "Une pièce de vente ne reçoit pas de proposition de catégorie : son texte nommerait le client au modèle. Choisissez sa catégorie à la main." }, 422)
    }
    // Une pièce « autre » d'un dossier de santé (PATIENT-CAT-Q1, constante baissée) : rien ne se lit tant qu'elle l'est.
    if (REFUS_DES_PIECES_AUTRES_EN_SANTE && (piece.type_piece === "autre" || payload.typePiece === "autre")) {
      const [lectureDuDossier, ...comptesDesImports] = await Promise.all([
        supabaseAsCaller.from("dossiers").select("code_naf").eq("id", piece.dossier_id).maybeSingle(),
        supabaseAsCaller.from("imports_assurance_maladie").select("id", { count: "exact", head: true }).eq("dossier_id", piece.dossier_id),
        supabaseAsCaller.from("imports_factures_assurance_maladie").select("id", { count: "exact", head: true }).eq("dossier_id", piece.dossier_id),
      ])
      // Un dossier qui ne se lit pas : son code « pas lu », que la règle tient pour un dossier de santé.
      const codeNaf = lectureDuDossier.error || !lectureDuDossier.data ? undefined : (lectureDuDossier.data as { code_naf: string | null }).code_naf
      if (dossierDeSanteAuModele(codeNaf, importsDesComptes(comptesDesImports))) {
        return json({ error: REFUS_D_UNE_PIECE_AUTRE_EN_SANTE }, 422)
      }
    }

    const [lecture, lues] = await Promise.all([
      supabaseAsCaller.from("piece_textes_ocr").select("texte").eq("piece_id", piece.id).maybeSingle(),
      // Celles du cabinet (dossier_id nul) et celles de CE dossier : l'appelant peut en administrer
      // d'autres, dont les catégories propres n'ont rien à faire dans la question. Lues avec leur compte
      // annoncé : tronquée, la liste changerait la question posée au modèle sans le dire.
      supabaseAsCaller
        .from("categories")
        .select("id, code, libelle, poste_2035, compte_comptable, dossier_id", { count: "exact" })
        .or(`dossier_id.is.null,dossier_id.eq.${piece.dossier_id}`)
        .order("ordre")
        .order("id"),
    ])
    if (lecture.error) {
      return json({ error: `Lecture du texte de la pièce impossible : ${citationDeLErreur(lecture.error)}` }, 500)
    }
    if (lues.error) {
      return json({ error: `Lecture des catégories impossible : ${citationDeLErreur(lues.error)}` }, 500)
    }
    const texte: string = lecture.data?.texte ?? ""
    // Pas de texte, rien à citer : le modèle n'est pas appelé, donc rien n'est facturé.
    if (!texte.trim()) {
      return json({ error: "Cette pièce n'a pas de texte lu : relancez d'abord « Retrouver le texte lu »." }, 422)
    }
    const categories = lues.data ?? []
    if (categories.length !== lues.count) {
      return json({ error: "Les catégories n'ont été lues qu'en partie : la question posée au modèle serait amputée." }, 500)
    }

    // Une catégorie propre au dossier l'emporte sur celle du cabinet qui porterait le même code — la
    // règle du harnais de mesure, pour que la production pose la question qui a été mesurée.
    const parCode = new Map()
    for (const c of categories) if (!c.dossier_id) parCode.set(c.code, c)
    for (const c of categories) if (c.dossier_id) parCode.set(c.code, c)
    const liste = [...parCode.values()]

    // Le type AFFICHÉ dans la fiche, s'il est donné : l'opérateur a pu le corriger sans avoir encore
    // enregistré, et c'est le sens qu'il a sous les yeux qui filtre la liste.
    const type = typeof payload.typePiece === "string" && TYPES_PIECE.includes(payload.typePiece)
      ? payload.typePiece
      : piece.type_piece
    const { prompt, codes } = questionCategorisation(liste, sensDePiece(type))

    // Même région que la lecture et la citation des champs : le texte d'un document sort au même
    // endroit que le document, et `edgeFunctionsRegions.test.ts` le garde.
    const client = new AnthropicBedrock({
      awsRegion: Deno.env.get("AWS_REGION") ?? "eu-central-1",
      awsAccessKey: Deno.env.get("AWS_ACCESS_KEY_ID"),
      awsSecretKey: Deno.env.get("AWS_SECRET_ACCESS_KEY"),
    })
    const abandon = new AbortController()
    const minuterie = setTimeout(() => abandon.abort(), DELAI_DE_LA_PROPOSITION_MS)
    let reponse
    try {
      reponse = await client.messages.create({
        model: MODELE_CATEGORIE,
        ...REGLAGES_MODELE,
        messages: [{ role: "user", content: `${prompt}\n\n--- TEXTE ---\n${texte}` }],
      }, { signal: abandon.signal })
    } catch (err) {
      // Abandonné par le délai : dit comme tel, sans l'erreur du SDK (« Request was aborted. »), qui ne dit pas pourquoi.
      if (abandon.signal.aborted) {
        console.error(`[proposer-categorie] délai de la proposition dépassé (${Math.round(DELAI_DE_LA_PROPOSITION_MS / 1000)} s)`)
        return json({ error: REFUS_DU_DELAI }, 504)
      }
      // Toute autre panne du modèle : rendue ici (rien de nu ne se relève, erreursSupabase.test.ts), sous le nom ou le statut de
      // l'erreur seul — jamais son message, ni à l'écran ni au journal (la règle du lot 4, 25/12/2026).
      console.error(`[proposer-categorie] le modèle n'a pas répondu (${citationDeLErreur(err)})`)
      return json({ error: `La proposition n'a pas pu être obtenue : le modèle n'a pas répondu (${citationDeLErreur(err)}).` }, 500)
    } finally {
      clearTimeout(minuterie)
    }
    const brut = reponse.content.find((b: { type: string }) => b.type === "text")?.text
    const verifiee = verifierProposition(brut, codes, texte)
    // Les tokens et l'issue, JAMAIS l'extrait — voir l'en-tête.
    console.log(
      `[proposer-categorie] ${MODELE_CATEGORIE} — ${reponse.usage?.input_tokens ?? 0} tokens entrée, `
        + `${reponse.usage?.output_tokens ?? 0} tokens sortie, issue : ${verifiee.issue}`,
    )

    // L'identifiant, pas le code : c'est lui que la fiche pose dans son champ. Et l'extrait ne repart
    // QU'AVEC une proposition retenue — un extrait rejeté est ce que la vérification vient d'écarter.
    const retenue = verifiee.code ? liste.find((c) => c.code === verifiee.code) : undefined
    return json({
      issue: verifiee.issue,
      categorieId: retenue?.id ?? null,
      indice: retenue ? verifiee.indice : null,
    })
  } catch (err) {
    // Nos propres messages seuls (les clés de Supabase illisibles, qui décrivent la FORME de la variable) ; toute autre erreur,
    // celle du moteur ou d'une bibliothèque, par son nom (la règle du lot 4, 25/12/2026).
    const message = err instanceof Error ? err.message : ""
    console.error(`[proposer-categorie] erreur interne (${citationDeLErreur(err)})`)
    if (/^SUPABASE_(SECRET|PUBLISHABLE)_KEYS /.test(message)) return json({ error: message }, 500)
    return json({ error: `La proposition n'a pas pu être obtenue (${citationDeLErreur(err)}).` }, 500)
  }
})
