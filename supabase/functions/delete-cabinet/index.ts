// Edge Function : suppression d'un cabinet ("compte master") depuis l'écran Comptes master.
//
// Réservée aux super-admins. Volontairement minimaliste : ne supprime QUE la ligne `cabinets` elle-
// même, jamais en cascade ses dossiers ou son équipe — les contraintes de clé étrangère sur
// cabinet_admins.cabinet_id et dossiers.cabinet_id sont en ON DELETE NO ACTION (voir le schéma), donc
// Postgres refuse déjà tout seul de supprimer un cabinet qui a encore des dossiers ou des membres
// d'équipe. C'est le garde-fou recherché : un cabinet ne peut disparaître qu'une fois vidé dossier par
// dossier (voir suppressionDossier.ts, avec sa propre confirmation) et membre par membre (voir
// EquipePage "Retirer"), jamais d'un coup par accident. Cette fonction se contente de traduire
// l'erreur de contrainte (23503) en message compréhensible plutôt que de renvoyer le code SQL brut.
//
// LE LOGO DU CABINET (ligne 22.61, 04/11/2026). Le seau `cabinet-logos` est PUBLIC : un logo que rien ne retire reste
// lisible par son adresse après la disparition du cabinet. Ses chemins ont la forme `<cabinetId>/logo-<instant>.<ext>`
// (CabinetBrandingPage). L'ordre est imposé : LA LIGNE D'ABORD, LES FICHIERS ENSUITE — une suppression refusée (23503 ou
// autre) ne touche à aucun fichier, sinon un cabinet resté en place perdrait son logo. Une fois la ligne partie, le
// retrait est un meilleur effort : la réponse reste 200 et dit ce qui a été retiré et ce qui ne l'a pas été. L'identifiant
// est un UUID vérifié avant toute lecture ; le `list()` vise le seul préfixe `<cabinetId>/`, jamais la racine, et se
// pagine ; chaque chemin retiré est rejugé sur ce préfixe. Le journal ne dit que des comptes.
//
// LE DOSSIER DU CABINET (ligne 47, LM1 et LM2 ; migration `dossier_du_cabinet`). Le cabinet qui facture ses honoraires dans
// l'application les tient dans un dossier qu'il a désigné, et que seul le super-administrateur supprime (LM1-Q1) : il fait
// partie des dossiers qui retiennent le cabinet. Le refus le NOMME, lu après le refus seulement (aucune lecture avant la
// suppression) ; une lecture en panne, ou une base d'avant la migration (la ligne se lit entière : la colonne n'y est pas),
// rendent le refus d'hier, sans rien de plus.

//
// LE CABINET CRÉÉ PAR ERREUR (CABNEUF-Q1 (A), 14/12/2026). Un cabinet SANS AUCUN DOSSIER, dont l'équipe n'est que son comptable en
// chef, se supprime avec lui, depuis « Comptes master » : sans quoi la clé étrangère de `cabinet_admins` le retenait, et aucun
// écran ne retirait ce chef. Jamais sans confirmation : le premier appel répond 409 et NOMME l'adresse du chef
// (`chefAConfirmer`) ; l'écran la fait confirmer, puis rappelle avec `chefConfirme`, que la fonction compare à l'adresse relue
// — rien ne part sur une adresse qui a changé entre-temps. L'ordre : la ligne du chef, puis le cabinet ; un cabinet que la base
// refuse encore (un dossier ou un membre arrivé entre-temps) fait REVENIR la ligne du chef, et le refus d'hier se dit. Le cabinet
// parti, le compte du chef part aussi — create-cabinet l'a créé pour ce cabinet, sous un mot de passe choisi par le
// super-administrateur —, sauf un compte qui sert ailleurs (super-administrateur, accès client) : il reste, la ligne seule
// retirée, et la réponse le dit. Un cabinet qui a des dossiers, ou d'autres membres, est refusé comme hier.

import { createClient } from "npm:@supabase/supabase-js@2"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}

/**
 * Ce que le refus ajoute quand le cabinet a désigné son dossier : une phrase qui le nomme, ou rien. Ne lève jamais.
 */
async function dossierDuCabinetANommer(admin: ReturnType<typeof createClient>, cabinetId: string): Promise<string> {
  try {
    const { data: cabinet, error: cabinetError } = await admin.from("cabinets").select("*").eq("id", cabinetId).maybeSingle()
    if (cabinetError || !cabinet) return ""
    const designe = (cabinet as { dossier_du_cabinet?: unknown }).dossier_du_cabinet
    if (typeof designe !== "string") return ""
    const { data: dossier, error: dossierError } = await admin.from("dossiers").select("nom").eq("id", designe).maybeSingle()
    const nom = !dossierError && dossier ? (dossier as { nom?: unknown }).nom : null
    const nomme = typeof nom === "string" && nom.trim() !== "" ? `« ${nom.trim()} »` : "désigné"
    return ` Parmi eux, le dossier du cabinet ${nomme} porte les factures du cabinet : seul le super-administrateur le supprime, depuis l'onglet Informations du dossier.`
  } catch {
    return ""
  }
}

interface ChefSeul { user_id: string; role: string; email: string }

/**
 * Le chef d'un cabinet sans dossier dont il est le seul membre (CABNEUF-Q1), ou null (le refus d'hier s'applique) ; "illisible"
 * quand une lecture échoue. Ne lève jamais. Un chef sans adresse lisible n'est pas proposé : la confirmation la nommerait.
 */
async function chefSeulDUnCabinetSansDossier(admin: ReturnType<typeof createClient>, cabinetId: string): Promise<ChefSeul | null | "illisible"> {
  try {
    const { data: dossiers, error: dossiersError } = await admin.from("dossiers").select("id").eq("cabinet_id", cabinetId).limit(1)
    if (dossiersError || !Array.isArray(dossiers)) return "illisible"
    if (dossiers.length > 0) return null
    const { data: equipe, error: equipeError } = await admin.from("cabinet_admins").select("user_id, role, email").eq("cabinet_id", cabinetId).limit(2)
    if (equipeError || !Array.isArray(equipe)) return "illisible"
    if (equipe.length !== 1) return null
    const seul = equipe[0] as { user_id?: unknown; role?: unknown; email?: unknown }
    if (seul.role !== "comptable_en_chef" || typeof seul.user_id !== "string") return null
    if (typeof seul.email !== "string" || !/^[^\s@]+@[^\s@]+$/.test(seul.email.trim())) return null
    return { user_id: seul.user_id, role: seul.role, email: seul.email.trim() }
  } catch {
    return "illisible"
  }
}

// LES RÈGLES APPRISES POUR TOUT LE CABINET (25/12/2026, la répétition des chemins destructifs, outils/repetition/fonctionsEnBase.mts).
// Une règle de `tiers_categories_cabinet` (FichePiece, « pour tout le cabinet ») retient la ligne du cabinet comme un dossier ou un
// membre (une clé étrangère sans cascade) ; sur une catégorie COMMUNE, elle ne part avec aucun dossier, et aucun écran ne la retire.
// Le refus disait « encore des dossiers et/ou des membres d'équipe » d'un cabinet qui n'en a plus : le super-administrateur cherchait
// ce qui n'existait pas. Lu après le refus seulement : sans dossier, sans autre membre que son chef, et avec au moins une règle, le
// refus nomme les règles ; sinon, ou sur une lecture en panne, le refus d'hier. La préparée n° 101 (`regles_du_cabinet_avec_lui`)
// les fait partir avec le cabinet. L'équipe se juge contre le chef RETIRÉ puis rétabli, jamais contre un rôle (relecture adverse du
// 25/12/2026) : deux comptables en chef, ou un chef seul sans adresse lisible, ne sont pas retirés — leur ligne retient le cabinet
// autant que les règles, et le refus d'hier, qui la nomme, reste le bon. Sans chef retiré, l'équipe doit être vide.
/** Vrai quand seules des règles du cabinet le retiennent encore ; faux sinon, ou quand une lecture échoue. Ne lève jamais. */
async function seulesSesReglesLeRetiennent(admin: ReturnType<typeof createClient>, cabinetId: string, chefRetire: string | null): Promise<boolean> {
  try {
    const { data: dossiers, error: dossiersError } = await admin.from("dossiers").select("id").eq("cabinet_id", cabinetId).limit(1)
    if (dossiersError || !Array.isArray(dossiers) || dossiers.length > 0) return false
    const { data: equipe, error: equipeError } = await admin.from("cabinet_admins").select("user_id").eq("cabinet_id", cabinetId).limit(2)
    if (equipeError || !Array.isArray(equipe) || equipe.length > (chefRetire === null ? 0 : 1)) return false
    if (equipe.some((m) => (m as { user_id?: unknown }).user_id !== chefRetire)) return false
    const { data: regles, error: reglesError } = await admin.from("tiers_categories_cabinet").select("id").eq("cabinet_id", cabinetId).limit(1)
    return !reglesError && Array.isArray(regles) && regles.length > 0
  } catch {
    return false
  }
}

/** Le compte du chef sert-il ailleurs (super-administrateur, accès client) ? null quand la lecture échoue. Ne lève jamais. */
async function compteQuiSertAilleurs(admin: ReturnType<typeof createClient>, userId: string): Promise<boolean | null> {
  try {
    const { data: superAdmin, error: superAdminError } = await admin.from("super_admins").select("user_id").eq("user_id", userId).maybeSingle()
    if (superAdminError) return null
    const { data: acces, error: accesError } = await admin.from("memberships").select("id").eq("user_id", userId).limit(1)
    if (accesError || !Array.isArray(acces)) return null
    return superAdmin !== null || acces.length > 0
  } catch {
    return null
  }
}

/**
 * Le cabinet parti, le compte de son chef (CABNEUF-Q1) : retiré s'il ne sert nulle part ailleurs ; sinon gardé. Rend ce que
 * l'écran doit en dire, ou null quand il est parti. Ne lève jamais.
 */
async function retirerLeCompteDuChef(admin: ReturnType<typeof createClient>, chef: ChefSeul): Promise<string | null> {
  const ailleurs = await compteQuiSertAilleurs(admin, chef.user_id)
  if (ailleurs === null) {
    return `Le compte de ${chef.email} n'a pas pu être vérifié : il reste, sans cabinet. Il se retire depuis le tableau de bord de Supabase.`
  }
  if (ailleurs) return `Le compte de ${chef.email} sert ailleurs (super-administrateur ou accès client) : il reste, seul son rôle dans ce cabinet est retiré.`
  try {
    const { error } = await admin.auth.admin.deleteUser(chef.user_id)
    if (!error) return null
    console.error(`[delete-cabinet] compte du comptable en chef NON retiré (statut ${typeof error.status === "number" ? error.status : "inconnu"})`)
  } catch {
    console.error("[delete-cabinet] compte du comptable en chef NON retiré (exception)")
  }
  return `Le compte de ${chef.email} n'a pas pu être retiré : il reste, sans cabinet. Il se retire depuis le tableau de bord de Supabase avant de recréer un cabinet à cette adresse.`
}

/** La ligne du chef retiré juste avant, rétablie telle qu'elle était (CABNEUF-Q1) ; l'erreur de l'insertion, ou null. Ne lève
 *  jamais : une exception se rend comme une réponse perdue, sans code. */
async function retablirLeChef(admin: ReturnType<typeof createClient>, chef: ChefSeul, cabinetId: string): Promise<{ code?: unknown } | null> {
  try {
    const { error } = await admin.from("cabinet_admins")
      .insert({ user_id: chef.user_id, cabinet_id: cabinetId, role: chef.role, email: chef.email })
    return error ?? null
  } catch {
    return { code: "" }
  }
}

/** Une erreur de la base sans code (ni SQLSTATE ni code de PostgREST) : un `fetch` qui a levé — la requête a pu aboutir, sa
 *  réponse s'est perdue (la règle de `refusRenduParLaBase`, src/lib/retraitDuDepot.ts, à l'envers). */
function reponseDeLaBasePerdue(erreur: unknown): boolean {
  const code = erreur !== null && typeof erreur === "object" ? (erreur as { code?: unknown }).code : undefined
  return typeof code !== "string" || code.trim() === ""
}

/** Le cabinet relu après une suppression sans réponse : « present », « absent », ou « illisible » (la relecture en échec). */
async function cabinetRelu(admin: ReturnType<typeof createClient>, cabinetId: string): Promise<"present" | "absent" | "illisible"> {
  try {
    const { data, error } = await admin.from("cabinets").select("id").eq("id", cabinetId).maybeSingle()
    if (error) return "illisible"
    return data ? "present" : "absent"
  } catch {
    return "illisible"
  }
}

/** Le code d'une erreur de la base, jamais son message (anglais : « permission denied… »), que l'écran recopierait. */
function codeDe(erreur: unknown): string {
  const code = erreur !== null && typeof erreur === "object" ? (erreur as { code?: unknown }).code : undefined
  return typeof code === "string" && /^[A-Za-z0-9_]{1,40}$/.test(code) ? code : "inconnu"
}

/**
 * Ce que le super-administrateur doit savoir d'un logo resté : le seau est PUBLIC, et un fichier resté y reste servi par
 * son adresse. Rien quand tout est parti (relecture adverse du 12/12/2026 : le bilan seul ne se lisait pas à l'écran).
 */
function avertissementDesLogos(bilan: BilanDesLogos): string | null {
  if (bilan.liste === "lue" && bilan.echecs === 0) return null
  const pourquoi = bilan.liste === "illisible"
    ? "la liste de ses logos n'a pas pu être lue"
    : bilan.liste === "incomplete"
    ? "la liste de ses logos n'a pas pu être lue en entier"
    : `${bilan.echecs} ${bilan.echecs > 1 ? "logos n'ont pas pu être retirés" : "logo n'a pas pu être retiré"}`
  return `Le cabinet est supprimé, mais ${pourquoi} : un logo resté dans le seau public « ${SEAU_DES_LOGOS} » reste ` +
    "accessible par son adresse. Retirez-le depuis le tableau de bord de Supabase (Storage)."
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders },
  })
}

/** Un champ du corps qui se lit comme un texte : un texte, ou rien (absent, nul — « requis » le refuse ensuite). */
function texteOuAbsent(valeur: unknown): valeur is string | null | undefined {
  return valeur == null || typeof valeur === "string"
}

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

const SEAU_DES_LOGOS = "cabinet-logos"
/** Le format d'un UUID, tel que Postgres le rend : le seul identifiant qui puisse ouvrir un préfixe du seau. */
const FORME_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** Une page de `list()`, et un lot de `remove()`. */
const TAILLE_DE_PAGE = 100
/** Un plafond de pages : un logo actif à la fois, cent pages ne se voient jamais — au-delà, la liste est dite incomplète. */
const PAGES_AU_PLUS = 100

interface BilanDesLogos {
  /** `lue` : la liste du préfixe est revenue en entier ; `illisible` : une page a échoué ; `incomplete` : le plafond. */
  liste: "lue" | "illisible" | "incomplete"
  retires: number
  echecs: number
}

/**
 * Retire les fichiers du préfixe `<cabinetId>/` du seau public, en meilleur effort : rien ne lève, le bilan dit tout.
 * La liste se lit EN ENTIER avant tout retrait (retirer pendant la pagination déplacerait les pages suivantes).
 */
async function retirerLesLogos(admin: ReturnType<typeof createClient>, cabinetId: string): Promise<BilanDesLogos> {
  const prefixe = `${cabinetId}/`
  const chemins: string[] = []
  let echecs = 0
  let liste: BilanDesLogos["liste"] = "incomplete"
  for (let page = 0; page < PAGES_AU_PLUS; page++) {
    const { data, error } = await admin.storage.from(SEAU_DES_LOGOS).list(cabinetId, {
      limit: TAILLE_DE_PAGE,
      offset: page * TAILLE_DE_PAGE,
      sortBy: { column: "name", order: "asc" },
    })
    if (error || !Array.isArray(data)) {
      liste = "illisible"
      break
    }
    for (const entree of data as { name?: unknown; id?: unknown }[]) {
      const nom = typeof entree?.name === "string" ? entree.name : ""
      const chemin = `${prefixe}${nom}`
      // Un sous-dossier (`id` nul) ou un nom qui sortirait du préfixe ne se retire pas : il se compte en échec.
      if (entree?.id == null || nom === "" || nom.includes("/") || nom.includes("..") || !chemin.startsWith(prefixe)) {
        echecs += 1
        continue
      }
      chemins.push(chemin)
    }
    if (data.length < TAILLE_DE_PAGE) {
      liste = "lue"
      break
    }
  }

  let retires = 0
  for (let debut = 0; debut < chemins.length; debut += TAILLE_DE_PAGE) {
    const lot = chemins.slice(debut, debut + TAILLE_DE_PAGE).filter((c) => c.startsWith(prefixe))
    const { data, error } = await admin.storage.from(SEAU_DES_LOGOS).remove(lot)
    const rendus = !error && Array.isArray(data) ? data.length : 0
    retires += Math.min(rendus, lot.length)
    echecs += lot.length - Math.min(rendus, lot.length)
  }
  if (echecs > 0 || liste !== "lue") {
    console.warn(`delete-cabinet : logos retirés ${retires}, non retirés ${echecs}, liste ${liste}`)
  }
  return { liste, retires, echecs }
}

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

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!
  const clePublique = cleSupabase("SUPABASE_PUBLISHABLE_KEYS", Deno.env.get("SUPABASE_PUBLISHABLE_KEYS"))
  const cleSecrete = cleSupabase("SUPABASE_SECRET_KEYS", Deno.env.get("SUPABASE_SECRET_KEYS"))

  const supabaseAsCaller = createClient(supabaseUrl, clePublique, {
    global: { headers: { Authorization: authHeader } },
  })
  const { data: callerData, error: callerError } = await supabaseAsCaller.auth.getUser()
  if (callerError || !callerData.user) {
    return json({ error: "Non authentifié." }, 401)
  }
  // La double authentification exigée (bloc DEUX FACTEURS) : refusée avant toute autre lecture.
  const refusDeuxFacteurs = await refusDesDeuxFacteurs(supabaseAsCaller)
  if (refusDeuxFacteurs) return refusDeuxFacteurs

  const admin = createClient(supabaseUrl, cleSecrete)

  const { data: superAdminRow, error: superAdminError } = await admin
    .from("super_admins")
    .select("user_id")
    .eq("user_id", callerData.user.id)
    .maybeSingle()
  // Une lecture en panne n'est pas un refus de droit : « Réservé aux super-admins » le dirait à tort (relecture adverse
  // du 12/12/2026). Le côté fermé, et le corps non lu.
  if (superAdminError) {
    return json({ error: `Le rôle de super-administrateur n'a pas pu être vérifié (code ${codeDe(superAdminError)}) : recommencez dans un instant.` }, 503)
  }
  if (!superAdminRow) {
    return json({ error: "Réservé aux super-admins." }, 403)
  }

  let corps: unknown
  try {
    corps = await req.json()
  } catch {
    return json({ error: "Corps de requête invalide." }, 400)
  }
  // Un JSON lisible n'est pas encore un objet : lire un champ de `null` levait, et `Deno.serve` rendait alors un 500
  // en texte brut, sans en-tête CORS, que la page ne pouvait pas lire (le patron de create-cabinet, 10/10/2026). Le
  // navigateur envoie toujours un objet ; tout le reste se refuse ici, avant toute suppression.
  if (corps === null || typeof corps !== "object" || Array.isArray(corps)) {
    return json({ error: "Corps de requête invalide : un objet JSON est attendu." }, 400)
  }
  // Même porte pour un champ reçu sous une autre forme qu'un texte (un nombre) : `.trim()` y levait. Absent ou nul,
  // le champ tombe sur le refus « requis » juste après.
  const cabinetIdLu = (corps as { cabinetId?: unknown }).cabinetId
  if (!texteOuAbsent(cabinetIdLu)) {
    return json({ error: "cabinetId doit être un texte." }, 400)
  }

  const cabinetId = cabinetIdLu?.trim()
  if (!cabinetId) {
    return json({ error: "cabinetId est requis." }, 400)
  }
  // Avant toute écriture et toute lecture du stockage : seul un UUID ouvre un préfixe du seau des logos.
  if (!FORME_UUID.test(cabinetId)) {
    return json({ error: "cabinetId doit être un identifiant de cabinet (UUID)." }, 400)
  }

  // CABNEUF-Q1 (voir l'en-tête) : la confirmation lue sous la forme d'un texte, avant toute lecture.
  const chefConfirmeLu = (corps as { chefConfirme?: unknown }).chefConfirme
  if (!texteOuAbsent(chefConfirmeLu)) {
    return json({ error: "chefConfirme doit être un texte." }, 400)
  }
  const chef = await chefSeulDUnCabinetSansDossier(admin, cabinetId)
  if (chef === "illisible") {
    return json({ error: "Les dossiers et l'équipe de ce cabinet n'ont pas pu être lus : rien n'a été retiré. Recommencez dans un instant." }, 503)
  }
  let chefRetire: ChefSeul | null = null
  if (chef !== null) {
    if ((chefConfirmeLu ?? "").trim().toLowerCase() !== chef.email.toLowerCase()) {
      return json({
        error: `Ce cabinet n'a aucun dossier, et son équipe n'est que son comptable en chef, ${chef.email} : il se retire avec le cabinet. Confirmez son adresse pour supprimer les deux ; rien n'a encore été retiré.`,
        chefAConfirmer: chef.email,
      }, 409)
    }
    const { data: ligneRetiree, error: chefError } = await admin.from("cabinet_admins").delete()
      .eq("user_id", chef.user_id).eq("cabinet_id", cabinetId).select("user_id").maybeSingle()
    if (chefError) {
      return json({ error: `Le comptable en chef n'a pas pu être retiré (code ${codeDe(chefError)}) : rien n'a été retiré.` }, 500)
    }
    if (!ligneRetiree) {
      return json({ error: "L'équipe de ce cabinet a changé depuis la confirmation : rien n'a été retiré. Rechargez la liste des cabinets, puis recommencez." }, 409)
    }
    chefRetire = chef
  }

  // La ligne retirée se lit : sans elle, le cabinet n'existait plus (une suppression d'un autre onglet), et rien du
  // stockage ne se touche.
  const suppression = await admin.from("cabinets").delete().eq("id", cabinetId).select("id").maybeSingle()
  let retire: unknown = suppression.data
  let deleteError = suppression.error
  // UNE RÉPONSE PERDUE N'EST PAS UN REFUS (relecture du 01/01/2027) : sans code, la suppression a pu aboutir. Le cabinet se relit
  // avant de rétablir son chef : parti, la suite est celle du succès (le logo public et le compte du chef se retirent) ; encore là,
  // le refus d'hier ; la relecture en échec, l'issue est dite inconnue, et rien ne se rétablit ni ne se retire à l'aveugle.
  if (deleteError && reponseDeLaBasePerdue(deleteError)) {
    let relu = await cabinetRelu(admin, cabinetId)
    // La relecture en échec, le chef retiré (jourb-9#2) : sa ligne se rétablit pour trancher — l'insertion passe, le cabinet est
    // resté et retrouve son chef (sinon, sans membre, une suppression suivante ne retirerait plus son compte) ; refusée sur la
    // clé étrangère (23503), le cabinet est parti, et la suite est celle du succès. Tout autre refus, ou une réponse encore
    // perdue, laisse l'issue inconnue, et la phrase dit ce qui reste du chef.
    if (relu === "illisible" && chefRetire !== null) {
      const retourError = await retablirLeChef(admin, chefRetire, cabinetId)
      if (!retourError) {
        return json({
          error: "La base n'a pas répondu à la suppression du cabinet : il n'a pas été supprimé, et son comptable en chef, " +
            `${chefRetire.email}, retiré juste avant, est rétabli. Rechargez la liste des cabinets avant de recommencer.`,
        }, 503)
      }
      if (retourError.code === "23503") relu = "absent"
    }
    if (relu === "illisible") {
      const duChef = chefRetire === null ? "" : ` Son comptable en chef, ${chefRetire.email}, a été retiré de l'équipe juste avant, ` +
        "et n'a pas pu être rétabli : si le cabinet reste, rétablissez-le ; s'il est parti, son compte reste, sans cabinet, et se " +
        "retire depuis le tableau de bord de Supabase."
      return json({
        error: "La base n'a pas répondu à la suppression du cabinet : il a peut-être été supprimé. Rechargez la liste des cabinets " +
          `avant de recommencer.${duChef}`,
      }, 503)
    }
    if (relu === "absent") {
      retire = { id: cabinetId }
      deleteError = null
    }
  }
  if (deleteError && chefRetire !== null) {
    // Le cabinet reste : son chef revient, tel qu'il était (CABNEUF-Q1). Un retour qui échoue se dit.
    const retourError = await retablirLeChef(admin, chefRetire, cabinetId)
    if (retourError) {
      console.error(`[delete-cabinet] comptable en chef NON rétabli après un refus (code ${codeDe(retourError)})`)
      return json({ error: `Le cabinet n'a pas pu être supprimé, et son comptable en chef, retiré juste avant, n'a pas pu être rétabli (code ${codeDe(retourError)}) : ${chefRetire.email} n'a plus de cabinet. Rétablissez-le avant toute autre suppression.` }, 500)
    }
  }
  if (deleteError) {
    // Code Postgres 23503 = violation de contrainte de clé étrangère (voir l'en-tête) : le cabinet a
    // encore au moins un dossier ou un membre d'équipe.
    if (deleteError.code === "23503") {
      if (await seulesSesReglesLeRetiennent(admin, cabinetId, chefRetire?.user_id ?? null)) {
        return json({
          error: "Ce cabinet n'a plus ni dossier ni membre d'équipe qui le retienne, mais des règles de catégorie apprises " +
            "« pour tout le cabinet » le retiennent encore en base, et aucun écran ne les retire : rien n'a été retiré. Elles se " +
            "retirent depuis le tableau de bord de Supabase (table tiers_categories_cabinet, celles de ce cabinet), puis la suppression se recommence.",
        }, 409)
      }
      const reste = "Ce cabinet a encore des dossiers et/ou des membres d'équipe — retirez-les d'abord (voir la fiche du dossier pour le supprimer, ou Équipe pour retirer un membre)."
      return json({ error: `${reste}${await dossierDuCabinetANommer(admin, cabinetId)}` }, 409)
    }
    return json({ error: `La suppression du cabinet a échoué (code ${codeDe(deleteError)}) : rien n'a été retiré.` }, 500)
  }
  if (!retire) {
    // Deux demandes croisées (deux onglets) : celle-ci a retiré le chef, l'autre a supprimé le cabinet sans lui. Le compte du chef
    // que CET appel a retiré de l'équipe se retire ici, et la réponse le dit ; le stockage ne se touche pas (l'autre appel a
    // retiré les logos).
    // L'écran ne lit d'un refus que sa phrase : ce qu'il advient du compte du chef y entre (jourb-9#1), et reste aussi à part.
    const duChef = chefRetire === null ? null : await retirerLeCompteDuChef(admin, chefRetire)
    const phraseDuChef = chefRetire === null ? "" : ` ${duChef ?? `Son comptable en chef, ${chefRetire.email}, que cette demande avait retiré de l'équipe, est retiré avec son compte.`}`
    return json({
      error: `Ce cabinet n'existe plus : il a déjà été supprimé.${phraseDuChef} Rechargez la liste des cabinets.`,
      ...(chefRetire === null ? {} : { chefRetire: chefRetire.email }), ...(duChef === null ? {} : { avertissement: duChef }),
    }, 404)
  }

  // La ligne est partie : le logo suit, en meilleur effort, et le bilan se dit sans jamais devenir une erreur HTTP.
  const logos = await retirerLesLogos(admin, cabinetId)
  const avertissements = [avertissementDesLogos(logos), chefRetire === null ? null : await retirerLeCompteDuChef(admin, chefRetire)]
    .filter((a): a is string => a !== null)
  const avertissement = avertissements.length === 0 ? null : avertissements.join(" ")
  return json({
    ok: true, logos, ...(chefRetire === null ? {} : { chefRetire: chefRetire.email }), ...(avertissement === null ? {} : { avertissement }),
  })
})
