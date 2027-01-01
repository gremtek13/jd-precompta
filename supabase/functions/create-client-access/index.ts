// Edge Function : création d'un accès client sur un dossier — pour un compte neuf, pour un compte qui existe déjà et
// que ce cabinet connaît, ou, sur la confirmation du cabinet, pour un compte qui existe et que ce cabinet ne connaît pas,
// ou plus (23-Q2, plus bas).
//
// Remplace l'ancien flux signUp() côté navigateur (AccesTab) : retirer un accès (bouton "Retirer")
// ne supprime que la ligne memberships, jamais le compte Auth sous-jacent — donc redonner accès avec
// la même adresse e-mail à un autre dossier faisait échouer supabase.auth.signUp() en "déjà inscrit".
// Ici, avec la clé de service : on crée le compte s'il n'existe pas encore, avec le mot de passe saisi ; sinon on
// reprend le compte existant TEL QU'IL EST, et on ajoute simplement la ligne memberships pour ce dossier.
//
// UN COMPTE QUI EXISTE GARDE SON MOT DE PASSE (décision du cabinet du 10/10/2026 : « le propriétaire du compte peut
// changer son mot de passe »). La fonction posait jusque-là le mot de passe saisi sur le compte repris, pour que « le
// mot de passe tapé soit toujours celui à donner au client » — et le posait AVANT d'écrire l'accès : un accès déjà
// donné sur ce dossier répondait 409 « existe déjà » sur un compte dont le mot de passe venait de changer, et l'ancien
// ne marchait plus, sans que le cabinet le sache. Désormais rien n'écrit sur un compte existant, ni avant un refus ni
// avant un rattachement. La réponse dit lequel des deux cas s'est produit — `compte: "cree"` (le mot de passe saisi
// est celui du compte) ou `compte: "existant"` (il n'a pas servi) —, et l'écran dit au cabinet de ne pas communiquer
// un mot de passe qui n'ouvre rien. Le titulaire change le sien lui-même : « Mot de passe oublié », ou le lien que le
// cabinet lui envoie depuis l'onglet Accès. La distinction n'est rendue que pour un compte que le cabinet connaît déjà
// (voir appartientDejaAuCabinet) : de tout autre compte, la fonction ne dit que ce qu'elle disait avant (le 409).
//
// UN COMPTE QUE CE CABINET NE CONNAÎT PAS, OU PLUS (décision du cabinet du 18/10/2026, 23-Q2 : « rattacher après une
// confirmation qui nomme l'adresse et ce qu'elle ouvre »). Le cas qui compte : rendre un accès à un client dont on a
// retiré le dernier accès. Le PREMIER appel refuse comme avant, en 409, et n'en dit pas plus — ni où vit ce compte, ni
// ce qu'il est, ni s'il a été client du cabinet : la même phrase pour tous — ; son corps porte seulement le marqueur
// `rattachementAConfirmer: true`, que l'écran lit pour ouvrir sa confirmation. Le SECOND porte `rattachementConfirme:
// true` — le booléen `true`, et lui seul ; toute autre forme se refuse en 400, avant le contrôle du dossier et avant
// tout compte cherché — et la fonction rattache le compte TEL QU'IL EST : l'accès s'écrit dans memberships, la réponse
// dit `compte: "existant"`, et rien ne s'écrit sur le compte, son mot de passe moins que tout. La confirmation ne passe
// outre aucun contrôle : la session, le corps, `admin_du_dossier` au jeton de l'appelant, le mot de passe et le service
// d'authentification viennent avant elle, dans le même ordre ; un accès déjà donné sur ce dossier garde son 409. Elle ne
// rattache pas non plus un compte qui sert à l'équipe d'un cabinet ou à l'administration de l'application (voir
// compteDeCabinetOuSuperAdmin) : celui-là est refusé même confirmé, sans marqueur — le premier appel, lui, ne le
// distingue d'aucun autre. Un tel compte que ce cabinet CONNAÎT — un membre de son équipe, ou le client d'un de ses
// dossiers qui sert ailleurs — est refusé de même dès le premier appel, quel que soit l'appelant (12/12/2026). Et une
// lecture qui dit ce compte connu ou non lit son erreur : en panne, 500, sans marqueur, rien d'écrit (voir
// appartientDejaAuCabinet).
//
// Sécurité : vérifie que l'appelant est bien un administrateur du cabinet (via son propre JWT, celui
// que le navigateur envoie normalement) avant d'utiliser la clé de service — sans ce contrôle,
// n'importe quel utilisateur authentifié pourrait s'octroyer un accès à n'importe quel dossier.

import { createClient } from "npm:@supabase/supabase-js@2"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}

/** Les mots de la garde de `memberships` (migration `dossier_du_cabinet`), que redit `REFUS_ACCES_CLIENT` (src/lib/dossierDuCabinet.ts). */
const REFUS_ACCES_DOSSIER_DU_CABINET =
  "Le dossier du cabinet ne reçoit aucun accès client : il porte les honoraires de tous les clients du cabinet."

// LE COMPTE ENTRÉ DANS UNE ÉQUIPE PENDANT L'OUVERTURE DE SON ACCÈS (ACCEQ-Q3 (A), 14/12/2026). La migration préparée n° 46
// (`acces_client_hors_de_l_equipe`) refuse en base, en 23514 et à ses mots, l'accès client du compte d'une équipe ou d'un
// super-administrateur. La fonction le refuse déjà avant d'écrire (compteDeCabinetOuSuperAdmin) ; seule une course — le compte
// entré dans l'équipe entre cette lecture et l'insertion — atteint la garde, et rendait 500. Reconnu à son code ET à ses mots
// (`estLeRefusDUnCompteDEquipe` de src/lib/accesClientHorsDeLEquipe.ts : `memberships` porte d'autres gardes en 23514), il se
// dit en 409 par la phrase de la voie normale. LEVÉE depuis que la n° 46 est en production (315, 14/12/2026) ;
// accesClientHorsDeLEquipeHttp.test.ts la tient égale à ACCES_CLIENT_HORS_DE_L_EQUIPE_PREVU. Baissée (à remettre avant tout
// retour de la n° 46), la fonction répond comme avant : 500, le code seul.
const ACCES_CLIENT_HORS_DE_L_EQUIPE_EN_BASE = true
/** Les mots de la garde de la n° 46, que redit `REFUS_D_UN_COMPTE_D_EQUIPE` (src/lib/accesClientHorsDeLEquipe.ts). */
const REFUS_D_UN_COMPTE_D_EQUIPE =
  "Ce compte ne peut pas recevoir d'accès client : il sert déjà à l'équipe d'un cabinet ou à l'administration de l'application."
/** Ce que dit la fonction, sur la voie normale comme après la garde. */
const REFUS_D_UN_COMPTE_D_EQUIPE_A_L_ECRAN =
  "Ce compte ne peut pas recevoir d'accès client : il sert déjà à l'équipe d'un cabinet ou à l'administration de l'application, et rien n'y a été changé. Demandez à cette personne d'utiliser une autre adresse e-mail."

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

/** Un champ du corps qui se lit comme une confirmation : un booléen, ou rien (absent, nul — qui ne confirment pas). */
function booleenOuAbsent(valeur: unknown): valeur is boolean | null | undefined {
  return valeur == null || typeof valeur === "boolean"
}

// Un compte Auth existant ne reçoit un accès d'ici, sans confirmation, QUE s'il a déjà une relation avec CE cabinet — un
// client d'un de ses dossiers, ou un membre de son équipe ; ce dernier, connu, n'en reçoit pourtant pas (12/12/2026 : voir
// compteDeCabinetOuSuperAdmin, que l'appel demande désormais pour tout compte repris). Le contrôle est né d'un audit de sécurité
// (compte utilisateurs, Haute) : la fonction posait alors le mot de passe saisi sur le compte repris, et
// n'importe quel email déjà inscrit ailleurs sur la plateforme (client d'un autre cabinet, comptable d'un
// autre cabinet...) voyait son mot de passe écrasé par le premier cabinet qui le tapait — prise de
// contrôle de compte. Le mot de passe d'un compte existant n'est plus jamais touché (voir l'en-tête),
// mais le contrôle garde sa raison : rattaché, ce compte verrait aussitôt le dossier avec SON mot de
// passe, et son titulaire n'est peut-être pas le client du cabinet (une adresse mal tapée, la personne
// d'un autre cabinet). Vrai uniquement si le cabinet appelant a déjà, en base, une raison légitime de
// connaître ce compte. Faux, le compte ne reçoit d'accès que sur la confirmation du cabinet (23-Q2, voir l'en-tête).
// Null si l'une des trois lectures a échoué (le « À REVOIR » de 23-Q2) : l'appelant refuse alors en 500, avant tout
// autre geste — jusque-là, une panne faisait d'un compte connu un compte que « ce cabinet ne connaît pas », et la
// confirmation le disait ainsi, à tort.
async function appartientDejaAuCabinet(
  admin: ReturnType<typeof createClient>,
  userId: string,
  cabinetId: string,
): Promise<boolean | null> {
  const { data: dossiers, error: erreurDossiers } = await admin.from("dossiers").select("id").eq("cabinet_id", cabinetId)
  if (erreurDossiers) return null
  const dossierIds = ((dossiers ?? []) as { id: string }[]).map((d) => d.id)
  if (dossierIds.length > 0) {
    const { data: membership, error: erreurAcces } = await admin
      .from("memberships")
      .select("id")
      .eq("user_id", userId)
      .in("dossier_id", dossierIds)
      .limit(1)
    if (erreurAcces) return null
    if (membership && membership.length > 0) return true
  }
  const { data: adminRow, error: erreurEquipe } = await admin
    .from("cabinet_admins")
    .select("user_id")
    .eq("user_id", userId)
    .eq("cabinet_id", cabinetId)
    .maybeSingle()
  if (erreurEquipe) return null
  return !!adminRow
}

// UN COMPTE QUI NE PEUT PAS ÊTRE CLIENT, ni connu ni sur confirmation (23-Q2 ; le compte connu depuis le 12/12/2026).
// L'application range du côté du cabinet tout compte qui a une ligne dans `cabinet_admins` (AuthContext : l'espace client
// ne s'ouvre jamais pour lui), et la liste des dossiers de cet espace tait un dossier qu'il ne lit que par un accès client
// (23Q2Q2Q1-Q1) ; la RLS, elle, le lui ouvre (`dossiers_select`, `pieces_select`…). Rattaché, le membre d'un AUTRE cabinet
// verrait donc ce dossier sans jamais pouvoir s'en servir en client : la confirmation lui aurait promis ce que l'accès ne
// lui donne pas. Le membre de CE cabinet, connu, recevait l'accès sans confirmation, et l'API lui ouvrait un dossier que
// le chef ne lui a pas assigné (voir l'appel, plus bas) : refusé de même. Un super-administrateur voit déjà tous les
// dossiers : un accès ne lui donnerait rien. Vrai pour l'un ou l'autre, faux sinon, null si l'une des deux lectures a
// échoué — l'appelant refuse alors : ne pas savoir, ici, ne rattache pas.
async function compteDeCabinetOuSuperAdmin(
  admin: ReturnType<typeof createClient>,
  userId: string,
): Promise<boolean | null> {
  const { data: membre, error: erreurMembre } = await admin
    .from("cabinet_admins")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle()
  if (erreurMembre) return null
  if (membre) return true
  const { data: superAdmin, error: erreurSuperAdmin } = await admin
    .from("super_admins")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle()
  if (erreurSuperAdmin) return null
  return !!superAdmin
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

// LES MOTS DE LA GARDE D'UN DOSSIER CONSERVÉ sur `memberships` (`garder_dossier_conserve('aucun accès client ne s’y pose plus')`,
// supabase/schema/20261203180500_depart_du_client.sql), confrontés à l'export par edgeFunctionsHttp (le scénario du dossier conservé).
function refusDUnDossierConserve(jusquAu: string): string {
  return `Ce dossier est conservé jusqu’au ${jusquAu} : aucun accès client ne s’y pose plus. La conservation se lève dans l’onglet Informations.`
}
/** Le jour de la conservation que le refus de la garde nomme ; nul pour tout autre message. Le message de la base ne sort jamais
 *  tel quel (la règle du lot 4) : la phrase se recompose de ce jour. */
function jourDuRefusDUnDossierConserve(message: unknown): string | null {
  if (typeof message !== "string") return null
  return /^Ce dossier est conservé jusqu’au (\d{2}\/\d{2}\/\d{4}) : aucun accès client ne s’y pose plus\. La conservation se lève dans l’onglet Informations\.$/.exec(message)?.[1] ?? null
}

// ── DÉBUT COPIE refusDuService ───────────────────────────────────────────────────────────────────────────────────────
// CE QUE LE SERVICE D'AUTHENTIFICATION DIT QUAND IL REFUSE de créer un compte (`auth.admin.createUser` :
// create-client-access, create-team-member, create-cabinet) ou de poser un mot de passe (`auth.updateUser` : l'écran
// du nouveau mot de passe). Son original vit dans src/lib/recuperationMotDePasse.ts ; il est copié À L'IDENTIQUE dans
// les trois fonctions, qui sont auto-portées, et refusDuServiceCopie.test.ts compare les copies au caractère près et les
// exécute contre l'original.
//
// Lu sur le CODE de l'erreur, jamais sur son statut ni sur son message. Le service (supabase/auth, `adminUserCreate`
// et `errors.go`) rend 422 pour une adresse déjà inscrite (`email_exists`) COMME pour un mot de passe que la règle du
// projet refuse (`weak_password`) : la détection par le statut prenait le second pour le premier, et le cabinet lisait
// « Un compte existe déjà… » sur un mot de passe refusé (10/10/2026, défaut 23.5). Le message, lui, est en anglais et
// change d'une version du service à l'autre. auth-js (2.112.4, `lib/fetch.js`) recopie sur l'erreur le code de la
// réponse (`code`), et fait d'un refus du mot de passe une `AuthWeakPasswordError` qui porte ses raisons (`reasons`) —
// `refusDuServiceClient.test.ts` le joue sur le client installé.

/**
 * Les codes d'une adresse qui a déjà un compte : `email_exists`, celui d'`adminUserCreate`, et `user_already_exists`,
 * celui de l'inscription publique — auth-js nomme les deux, et ils disent la même chose.
 */
const CODES_DEJA_INSCRIT: readonly string[] = ['email_exists', 'user_already_exists']

/** Le code que porte une erreur du service (`AuthError.code`), lu sur la valeur et non sur sa classe. */
function codeDuRefus(erreur: unknown): string | null {
  if (erreur === null || typeof erreur !== 'object') return null
  const code = (erreur as { code?: unknown }).code
  return typeof code === 'string' ? code : null
}

/** Vrai si le service refuse la création parce que l'adresse a déjà un compte. */
export function adresseDejaInscrite(erreur: unknown): boolean {
  const code = codeDuRefus(erreur)
  return code !== null && CODES_DEJA_INSCRIT.includes(code)
}

/**
 * Ce qui manque au mot de passe, raison par raison, dans l'ordre où le service les juge (`checkPasswordStrength` :
 * `length`, `characters`, `pwned`). Une raison qu'il ajouterait demain ne se recopie pas : un texte venu du service ne
 * s'affiche pas tel quel, et la phrase de tête suffit à dire le refus.
 */
const CE_QUI_MANQUE: readonly (readonly [string, string])[] = [
  ['length', 'il est trop court'],
  ['characters', "il lui manque une sorte de caractères qu'elle exige (minuscule, majuscule, chiffre ou symbole, selon le réglage)"],
  ['pwned', 'il figure parmi les mots de passe divulgués lors de fuites de données'],
]

/**
 * Le refus d'un mot de passe par la règle du projet, dit en français — ou null si l'erreur n'en est pas un. La règle
 * se règle au tableau de bord de Supabase et le service seul l'applique : la phrase la dit « du projet », et dit ce
 * qui manque sans la recopier (elle a pu changer depuis que les écrans en ont écrit le reflet).
 */
export function refusDuMotDePasse(erreur: unknown): string | null {
  if (codeDuRefus(erreur) !== 'weak_password') return null
  const lues = (erreur as { reasons?: unknown }).reasons
  const raisons: unknown[] = Array.isArray(lues) ? lues : []
  const manques = CE_QUI_MANQUE.filter(([raison]) => raisons.includes(raison)).map(([, phrase]) => phrase)
  const tete = "Le service d'authentification refuse ce mot de passe : il ne suit pas la règle des mots de passe du projet, "
    + 'réglée au tableau de bord de Supabase'
  return manques.length === 0 ? `${tete}.` : `${tete} — ${manques.join(' ; ')}.`
}
// ── FIN COPIE refusDuService ─────────────────────────────────────────────────────────────────────────────────────────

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

// QUI A OUVERT L'ACCÈS (P1TQ2-Q1, tranchée par le cabinet le 16/11/2026 : « (A) Nommer le compte du cabinet » ; la migration
// `auteur_des_ouvertures_d_acces`, en production depuis le 16/11/2026). L'accès s'écrit ici sous la clé secrète, sans session : la trace des droits en
// note l'arrivée sans auteur. Juste après, SOUS LA SESSION DE L'APPELANT, `attester_ouverture_d_acces(dossier, accès)` : la base
// n'en croit que le cabinet du dossier, et nomme elle-même le compte de la session (jamais un paramètre). Une attestation
// refusée ou en panne ne défait pas l'accès, déjà écrit : la réponse le dit (`ouvertureAttestee: false`), et la trace reste
// « sans session », comme avant. La constante est LEVÉE depuis que la migration est en base ; baissée (l'état d'avant, à
// remettre AVANT tout retour : la fonction SQL n'existerait plus, et chaque ouverture le dirait), la fonction écrit et
// répond comme avant, mot pour mot.
const OUVERTURES_ATTESTEES_EN_BASE = true

// UN REFUS QUE LA FONCTION NE RECONNAÎT PAS SE DIT EN FRANÇAIS, AVEC SON CODE (relecture adverse du 12/12/2026, la règle de
// create-cabinet et create-team-member). Elle rendait tel quel, en 500, le message anglais du service d'authentification ou
// de la base, seul ou entre parenthèses : une adresse mal tapée (`validation_failed`, 400 : « Unable to validate email
// address: invalid format ») se lisait ainsi dans l'onglet Accès. Le message ne se recopie plus — il est en anglais et change
// d'une version à l'autre (le bloc refusDuService) — ; le CODE, lui, se lit et se cite, s'il a la forme d'un code.
function codeDe(erreur: unknown): string {
  const code = erreur !== null && typeof erreur === "object" ? (erreur as { code?: unknown }).code : undefined
  return typeof code === "string" && /^[A-Za-z0-9_]{1,40}$/.test(code) ? code : "inconnu"
}

/** Aucune réponse du service : sans statut (ou 0, une coupure), ou un 502, 503, 504 de la passerelle, sans code (jourb-9#3). */
function reponseDuServicePerdue(statut: unknown, code: string): boolean {
  if (typeof statut !== "number" || statut === 0) return true
  return (statut === 502 || statut === 503 || statut === 504) && code === "inconnu"
}

/**
 * Le refus de créer un compte que le bloc refusDuService ne reconnaît pas (ni « déjà inscrit », ni le mot de passe) : une
 * adresse refusée (`validation_failed`, `email_address_invalid` : la longueur du mot de passe est jugée plus haut, avant
 * l'appel), tout autre refus du service (4xx) en 400, une panne en 500.
 */
function refusDuCompteNonReconnu(erreur: unknown): { phrase: string; statut: number } {
  const code = codeDe(erreur)
  const statut = erreur !== null && typeof erreur === "object" ? (erreur as { status?: unknown }).status : undefined
  if (code === "validation_failed" || code === "email_address_invalid") {
    return { phrase: "Le service d'authentification refuse cette adresse e-mail : vérifiez qu'elle est bien écrite (par exemple prenom@exemple.fr), puis recommencez. Aucun accès n'a été donné.", statut: 400 }
  }
  if (typeof statut === "number" && statut >= 400 && statut < 500) {
    return { phrase: `Le service d'authentification refuse de créer ce compte (code ${code}) : vérifiez l'adresse et le mot de passe saisis, puis recommencez. Aucun accès n'a été donné.`, statut: 400 }
  }
  // UNE RÉPONSE PERDUE N'EST PAS UN ÉCHEC (jourb-9#3, la règle de create-cabinet) : le compte a pu être créé, sous le mot de passe
  // saisi. La nouvelle tentative le trouvera déjà inscrit et proposera de le rattacher : la phrase dit que c'est sans doute lui.
  if (reponseDuServicePerdue(statut, code)) {
    return {
      phrase: `Le service d'authentification n'a pas répondu à la création du compte (code ${code}) : le compte a peut-être été ` +
        "créé quand même, et aucun accès n'a été donné. Recommencez sous la même adresse : si l'onglet Accès propose alors de " +
        "rattacher un compte existant, c'est sans doute celui-ci.",
      statut: 500,
    }
  }
  return { phrase: `Le service d'authentification n'a pas pu créer le compte (code ${code}) : aucun accès n'a été donné. Réessayez dans un instant.`, statut: 500 }
}

// LE COMPTE CRÉÉ PAR CET APPEL SE RETIRE quand l'accès qui suit est refusé (EDGE-Q3 (A), 02/12/2026, la règle de
// create-cabinet). Laissé là, il restait confirmé, sous le mot de passe que le cabinet a choisi, rattaché à rien : la
// nouvelle tentative sous la même adresse passait par le chemin du compte existant, qui ne le connaît pas et demande une
// confirmation de rattachement pour un compte que ce cabinet vient de créer. Seul un compte CRÉÉ ici se retire — jamais un
// compte repris, qui vit ailleurs. Rend la phrase à ajouter à la réponse : vide si le compte est retiré, l'avertissement
// s'il reste. Ne lève jamais ; le journal ne dit que le code du refus du service, jamais son message ni l'adresse.
async function retirerLeCompteCree(admin: ReturnType<typeof createClient>, userId: string): Promise<string> {
  let erreur: string | null
  try {
    const { error } = await admin.auth.admin.deleteUser(userId)
    erreur = error ? `code ${codeDe(error)}` : null
  } catch (e) {
    // Le nom de l'exception seul, jamais son message (la règle du lot 4, 25/12/2026).
    const nom = (e as { name?: unknown } | null)?.name
    erreur = typeof nom === "string" && /^[A-Za-z0-9_]{1,40}$/.test(nom) ? `exception ${nom}` : "exception"
  }
  if (erreur === null) return ""
  console.error(`[create-client-access] compte créé NON retiré après échec (${erreur})`)
  return " (Attention : le compte créé pour cette adresse n'a pas pu être retiré — il reste sans accès, à retirer depuis le tableau de bord de Supabase avant de recommencer.)"
}

interface AppelantDeLAttestation {
  rpc: (fonction: "attester_ouverture_d_acces", args: { p_dossier_id: string; p_acces_id: string }) => PromiseLike<{ error: unknown }>
}

/** L'attestation de l'ouverture, sous la session de l'appelant ; vraie si la base l'a écrite. Ne lève jamais. */
/** Une erreur de la base sans code (ni SQLSTATE ni code de PostgREST) : la requête a pu aboutir, sa réponse s'est perdue. */
function reponseDeLaBasePerdue(erreur: unknown): boolean {
  const code = erreur !== null && typeof erreur === "object" ? (erreur as { code?: unknown }).code : undefined
  return typeof code !== "string" || code.trim() === ""
}

/** L'accès de ce compte sur ce dossier, relu sous la clé du service après une réponse perdue : son identifiant, « absent », ou
 *  « illisible » (la relecture en échec, ou qui lève). */
async function accesEcritMalgreLaReponse(
  admin: ReturnType<typeof createClient>, userId: string, dossierId: string,
): Promise<{ id: string } | "absent" | "illisible"> {
  try {
    const { data, error } = await admin.from("memberships").select("id")
      .eq("user_id", userId).eq("dossier_id", dossierId).eq("role", "client").maybeSingle()
    if (error) return "illisible"
    const id = (data as { id?: unknown } | null)?.id
    return typeof id === "string" && id !== "" ? { id } : "absent"
  } catch {
    return "illisible"
  }
}

async function attesterLOuverture(appelant: AppelantDeLAttestation, dossierId: string, accesId: unknown): Promise<boolean> {
  if (typeof accesId !== "string" || accesId === "") return false
  try {
    const { error } = await appelant.rpc("attester_ouverture_d_acces", { p_dossier_id: dossierId, p_acces_id: accesId })
    return !error
  } catch {
    return false
  }
}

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

  // Client "appelant" : sert uniquement à identifier qui fait la demande, avec son propre JWT —
  // jamais la clé de service pour cette vérification.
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

  const supabaseAdmin = createClient(supabaseUrl, cleSecrete)

  let corps: unknown
  try {
    corps = await req.json()
  } catch {
    return json({ error: "Corps de requête invalide." }, 400)
  }
  // Un JSON lisible n'est pas encore un objet : lire un champ de `null` levait, et `Deno.serve` rendait
  // alors un 500 en texte brut, sans en-tête CORS, que la page ne pouvait même pas lire (le patron
  // d'agent-comptable, 09/10/2026). Le navigateur envoie toujours un objet ; tout le reste se refuse ici,
  // avant le contrôle du dossier et avant tout compte.
  if (corps === null || typeof corps !== "object" || Array.isArray(corps)) {
    return json({ error: "Corps de requête invalide : un objet JSON est attendu." }, 400)
  }
  const payload = corps as { dossierId?: unknown; email?: unknown; password?: unknown; rattachementConfirme?: unknown }
  // Même porte pour un champ reçu sous une autre forme qu'un texte (un nombre) : `.trim()` y levait, et
  // un mot de passe en nombre passait le contrôle de longueur (la longueur d'un nombre n'existe pas, et
  // la comparaison est fausse). Absent ou nul, le champ tombe sur le refus « requis » juste après.
  const dossierIdLu = payload.dossierId
  const emailLu = payload.email
  const password = payload.password
  const confirmationLue = payload.rattachementConfirme
  if (!texteOuAbsent(dossierIdLu)) {
    return json({ error: "dossierId doit être un texte." }, 400)
  }
  if (!texteOuAbsent(emailLu)) {
    return json({ error: "email doit être un texte." }, 400)
  }
  if (!texteOuAbsent(password)) {
    return json({ error: "password doit être un texte." }, 400)
  }
  // La confirmation du rattachement d'un compte que ce cabinet ne connaît pas (23-Q2, voir l'en-tête) : SEUL le booléen
  // `true` confirme. Toute autre forme — le texte « true », un nombre, un objet — se refuse ici, avec les champs texte,
  // avant le contrôle du dossier et avant tout compte cherché ; absente, nulle ou `false`, elle ne confirme pas.
  if (!booleenOuAbsent(confirmationLue)) {
    return json({ error: "rattachementConfirme doit être un booléen (true pour confirmer le rattachement)." }, 400)
  }
  const rattachementConfirme = confirmationLue === true
  const dossierId = dossierIdLu?.trim()
  const email = emailLu?.trim()
  if (!dossierId || !email || !password) {
    return json({ error: "dossierId, email et password sont requis." }, 400)
  }

  // Un seul appel, avec le JWT de l'appelant : réutilise exactement la même fonction que les règles de
  // sécurité de la base (voir migration hiérarchie_comptables) — c'est LE contrôle qui empêche de donner
  // un accès client à un dossier hors de son cabinet (ou, pour un simple comptable, hors des dossiers
  // qui lui sont assignés) — sans ça, cette fonction (clé de service, contourne RLS) serait le seul
  // endroit de toute l'appli où cette règle ne serait pas garantie.
  const { data: aAcces } = await supabaseAsCaller.rpc("admin_du_dossier", { p_dossier_id: dossierId })
  if (!aAcces) {
    return json({ error: "Dossier introuvable." }, 404)
  }
  // Cabinet propriétaire de ce dossier — sert au contrôle appartientDejaAuCabinet ci-dessous, pas à
  // l'autorisation elle-même (déjà tranchée par admin_du_dossier juste au-dessus).
  const { data: dossierRow, error: dossierError } = await supabaseAdmin
    .from("dossiers")
    .select("cabinet_id")
    .eq("id", dossierId)
    .single()
  if (dossierError || !dossierRow) {
    return json({ error: "Dossier introuvable." }, 404)
  }
  const cabinetId = dossierRow.cabinet_id as string
  // LE DOSSIER DU CABINET (ligne 47, LM1 et LM2 ; migration `dossier_du_cabinet`) ne reçoit aucun accès client : il porte les
  // honoraires de tous les clients du cabinet. La base le refuse (la garde de `memberships`, 23514) ; dit ICI, avant tout compte
  // créé ou cherché — refusé seulement à l'insertion, un compte neuf serait créé pour rien (il se retire alors, EDGE-Q3). La ligne se lit ENTIÈRE (`*`) :
  // avant la migration, la colonne n'existe pas, et la nommer ferait échouer toute création d'accès ; absente, elle ne désigne
  // rien. Une lecture en panne refuse : rien n'est écrit.
  const { data: cabinetRow, error: cabinetError } = await supabaseAdmin
    .from("cabinets")
    .select("*")
    .eq("id", cabinetId)
    .maybeSingle()
  if (cabinetError) {
    return json({ error: "Le cabinet du dossier n'a pas pu être lu : rien n'a été écrit, et aucun accès n'a été donné. Réessayez dans un instant." }, 500)
  }
  if (cabinetRow && (cabinetRow as { dossier_du_cabinet?: unknown }).dossier_du_cabinet === dossierId) {
    return json({ error: REFUS_ACCES_DOSSIER_DU_CABINET }, 409)
  }
  // UN DOSSIER CONSERVÉ (relecture adverse du 26/12/2026) : la garde de `memberships` (`garder_dossier_conserve`, migration
  // `depart_du_client`) refuse tout accès client tant que la conservation n'est pas levée. Refusé seulement à l'insertion, un compte
  // neuf était créé pour rien, et le refus définitif se disait « réessayez ». Dit ICI, aux mots de la garde, avant tout compte créé
  // ou cherché ; une lecture en panne refuse, rien n'est écrit.
  const { data: conservations, error: conservationError } = await supabaseAdmin
    .from("conservations_des_dossiers")
    .select("jusqu_au")
    .eq("dossier_id", dossierId)
    .is("levee_le", null)
    .limit(1)
  if (conservationError) {
    return json({ error: `La conservation du dossier n'a pas pu être lue (code ${codeDe(conservationError)}) : rien n'a été écrit, et aucun accès n'a été donné. Réessayez dans un instant.` }, 500)
  }
  const jusquAu = (conservations?.[0] as { jusqu_au?: unknown } | undefined)?.jusqu_au
  if (typeof jusquAu === "string" && /^\d{4}-\d{2}-\d{2}$/.test(jusquAu)) {
    const [annee, mois, jour] = jusquAu.split("-")
    return json({ error: refusDUnDossierConserve(`${jour}/${mois}/${annee}`) }, 409)
  }
  // Le formulaire (AccesTab) a bien minLength={10}, mais un attribut HTML se contourne facilement —
  // seule cette vérification côté serveur est une vraie garantie, ici l'unique point d'entrée qui crée
  // un compte client avec un mot de passe choisi par le cabinet.
  if (password.length < 10) {
    return json({ error: "Le mot de passe doit faire au moins 10 caractères." }, 400)
  }
  // Le maximum de bcrypt se compte en OCTETS (UTF-8), pas en caractères : le service refuse au-delà, en anglais, et la
  // fonction le rendait en 500 (défaut 23.5, 23-Q5). Refusé ici, avant tout appel au service d'authentification.
  if (new TextEncoder().encode(password).length > 72) {
    return json({ error: "Le mot de passe ne doit pas dépasser 72 octets (une lettre accentuée ou un symbole comme « € » compte pour plusieurs octets)." }, 400)
  }

  const { data: created, error: createError } = await supabaseAdmin.auth.admin.createUser({
    email, password, email_confirm: true,
  })

  let clientUserId: string
  // Ce que la réponse dit à l'écran : le mot de passe saisi est-il celui du compte ?
  let compte: "cree" | "existant"
  if (created?.user) {
    clientUserId = created.user.id
    compte = "cree"
  } else if (adresseDejaInscrite(createError)) {
    // « Déjà inscrit » se lit au CODE de l'erreur (le bloc refusDuService), jamais au statut : 422 est aussi celui d'un
    // mot de passe que la règle du projet refuse, et le prendre pour un doublon faisait chercher un compte qui n'existe
    // pas, puis dire « Un compte existe déjà… » (10/10/2026, défaut 23.5).
    // Compte déjà existant (accès retiré précédemment sur un autre dossier, ou même client réinvité) —
    // on le retrouve par e-mail plutôt que d'échouer. listUsers() ne filtre pas par e-mail côté API,
    // on pagine donc et on compare nous-mêmes (suffisant pour un nombre de comptes clients raisonnable).
    const emailNormalise = email.toLowerCase()
    let trouve: string | null = null
    let dernierListError: unknown = null
    for (let page = 1; page <= 25 && !trouve; page++) {
      const { data: liste, error: listError } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 200 })
      if (listError) { dernierListError = listError; break }
      if (!liste || liste.users.length === 0) break
      trouve = liste.users.find((u) => (u.email ?? "").toLowerCase() === emailNormalise)?.id ?? null
      if (liste.users.length < 200) break // dernière page atteinte
    }
    if (!trouve) {
      return json({
        error: dernierListError
          ? `Un compte existe déjà pour cet e-mail, mais la recherche des comptes a échoué (code ${codeDe(dernierListError)}) : rien n'a été écrit, et aucun accès n'a été donné. Réessayez dans un instant.`
          : "Un compte existe déjà pour cet e-mail mais n'a pas pu être retrouvé parmi les comptes existants.",
      }, 500)
    }
    clientUserId = trouve
    // Voir appartientDejaAuCabinet ci-dessus : un compte qui n'a aucun lien préexistant avec ce cabinet
    // ne reçoit pas d'accès d'ici sans la confirmation du cabinet (23-Q2, voir l'en-tête). Une lecture en panne
    // n'en fait pas un compte inconnu : 500, sans marqueur, avant le refus, la confirmation et l'écriture.
    const connu = await appartientDejaAuCabinet(supabaseAdmin, clientUserId, cabinetId)
    if (connu === null) {
      return json({ error: "Le lien de ce compte avec ce cabinet n'a pas pu être vérifié : rien n'a été écrit, et aucun accès n'a été donné. Réessayez dans un instant." }, 500)
    }
    if (!connu) {
      // Sans confirmation, le refus dit ce qu'il disait avant, et pas davantage : ni où vit ce compte, ni ce qu'il est —
      // une seule phrase, quel qu'il soit, et rien n'y a été écrit. Le marqueur ne dit qu'une chose à l'écran : qu'une
      // confirmation est possible.
      if (!rattachementConfirme) {
        return json({
          error: "Un compte existe déjà avec cet e-mail, mais il n'est rattaché à aucun dossier ou membre de ce cabinet : rien n'y a été changé, et il ne reçoit d'accès d'ici qu'après votre confirmation.",
          rattachementAConfirmer: true,
        }, 409)
      }
    }
    // Connu ou confirmé : rattaché tel qu'il est, sauf un compte qui ne peut pas être client (voir
    // compteDeCabinetOuSuperAdmin), refusé sans marqueur — confirmer de nouveau n'y changerait rien —, QUEL QUE SOIT
    // L'APPELANT, le chef compris. Jusqu'au 12/12/2026 ce contrôle ne venait que sur la voie confirmée : un compte CONNU
    // y échappait, et un membre de l'équipe de ce cabinet l'est (appartientDejaAuCabinet). Un membre assigné à un dossier
    // y ouvrait donc, d'un seul appel, un accès client à un collègue que le chef n'y a pas assigné, puis lui en cochait
    // les cases (`changer_droits_acces` ne juge que `admin_du_dossier` de l'appelant) : la branche client de la RLS
    // ouvrait alors à ce collègue la fiche, les pièces, le relevé et les fichiers du dossier, `admin_du_dossier` restant
    // faux pour lui — les assignations du chef contournées, joué sur une réplique. Le chef ouvre un dossier à un membre
    // en le lui assignant (page Équipe), jamais par un accès client, que l'application ne lui montrerait pas. Un compte
    // INCONNU garde son premier refus, qui ne le distingue d'aucun autre. Ce contrôle-ci lit ses erreurs.
    const particulier = await compteDeCabinetOuSuperAdmin(supabaseAdmin, clientUserId)
    if (particulier === null) {
      return json({ error: "Ce compte n'a pas pu être vérifié avant son rattachement : rien n'a été écrit. Réessayez dans un instant." }, 500)
    }
    if (particulier) {
      return json({ error: REFUS_D_UN_COMPTE_D_EQUIPE_A_L_ECRAN }, 409)
    }
    // Repris TEL QU'IL EST, mot de passe compris (voir l'en-tête) : aucune écriture sur le compte, ni
    // ici ni plus bas. Jusqu'au 10/10/2026 le mot de passe saisi s'y posait à cet endroit, avant
    // l'insertion de l'accès — et un refus de l'insertion le laissait changé.
    compte = "existant"
  } else {
    // Un mot de passe que la règle du projet refuse se dit en français, en 400, sans chercher aucun compte ; tout autre
    // refus du service se dit en français, avec son code (refusDuCompteNonReconnu) : 400 s'il refuse, 500 s'il est en panne.
    const refusMotDePasse = refusDuMotDePasse(createError)
    if (refusMotDePasse !== null) return json({ error: refusMotDePasse }, 400)
    const refus = refusDuCompteNonReconnu(createError)
    return json({ error: refus.phrase }, refus.statut)
  }

  // L'identifiant de l'accès écrit n'est relu que pour l'attestation (constante levée) : baissée, l'écriture est celle d'hier.
  const insertion = supabaseAdmin
    .from("memberships")
    .insert({ user_id: clientUserId, dossier_id: dossierId, role: "client", email })
  const ecrit = OUVERTURES_ATTESTEES_EN_BASE
    ? await insertion.select("id").single()
    : { ...(await insertion), data: null }
  let accesEcrit: unknown = ecrit.data
  let membershipError = ecrit.error
  // UNE RÉPONSE PERDUE N'EST PAS UN REFUS (relecture du 01/01/2027) : une erreur sans code de la base est un `fetch` qui a levé —
  // l'insertion a pu être écrite, sans son attestation. L'accès d'un compte existant se relit : écrit, il s'atteste plus bas comme
  // tout autre ; absent, rien n'a changé ; la relecture en échec, l'issue est dite inconnue, jamais « rien n'a changé ». Un compte
  // créé par cet appel se retire comme sur tout échec (ses accès partent avec lui, `on delete cascade`).
  if (membershipError && compte === "existant" && reponseDeLaBasePerdue(membershipError)) {
    const relu = await accesEcritMalgreLaReponse(supabaseAdmin, clientUserId, dossierId)
    if (relu === "illisible") {
      return json({ error: "La base n'a pas répondu à l'écriture de l'accès : il a peut-être été écrit. Relisez la liste des accès de ce dossier avant de recommencer. Le mot de passe du compte n'a pas été touché." }, 503)
    }
    if (relu !== "absent") {
      accesEcrit = relu
      membershipError = null
    }
  }
  if (membershipError) {
    // Un compte créé par cet appel se retire avant toute réponse (voir retirerLeCompteCree) ; il n'avait aucun accès, et
    // un refus d'unicité ne peut venir que d'une course sur ce compte neuf : il ne se dit pas « cet accès existe déjà ».
    const compteReste = compte === "cree" ? await retirerLeCompteCree(supabaseAdmin, clientUserId) : ""
    // La garde de la base, si le dossier a été désigné entre la lecture ci-dessus et l'insertion : ses mots, en 409.
    if (membershipError.code === "23514" && membershipError.message === REFUS_ACCES_DOSSIER_DU_CABINET) {
      return json({ error: REFUS_ACCES_DOSSIER_DU_CABINET + compteReste }, 409)
    }
    // La garde d'un dossier conservé, si la conservation est venue entre la lecture ci-dessus et l'insertion : ses mots, en 409.
    const jourDeLaConservation = membershipError.code === "23514" ? jourDuRefusDUnDossierConserve(membershipError.message) : null
    if (jourDeLaConservation !== null) {
      return json({ error: refusDUnDossierConserve(jourDeLaConservation) + compteReste }, 409)
    }
    // La garde de la n° 46, si le compte est entré dans une équipe après la vérification ci-dessus (ACCEQ-Q3 (A)) : 409.
    if (ACCES_CLIENT_HORS_DE_L_EQUIPE_EN_BASE && membershipError.code === "23514" && membershipError.message === REFUS_D_UN_COMPTE_D_EQUIPE) {
      return json({ error: REFUS_D_UN_COMPTE_D_EQUIPE_A_L_ECRAN + compteReste }, 409)
    }
    if (compte === "cree") {
      return json({ error: `L'accès n'a pas pu être écrit (code ${codeDe(membershipError)}) : le compte créé par cette demande se retire.${compteReste}` }, 500)
    }
    if (/duplicate|unique/i.test(membershipError.message)) {
      return json({
        error: "Cet accès existe déjà pour ce dossier : rien n'a changé, le mot de passe du client non plus. S'il ne s'en souvient plus, envoyez-lui un lien de réinitialisation depuis la liste des accès.",
      }, 409)
    }
    return json({ error: `L'accès n'a pas pu être écrit : la base a refusé l'écriture (code ${codeDe(membershipError)}). Rien n'a changé, ni sur ce dossier ni sur le compte ; réessayez dans un instant.` }, 500)
  }

  if (OUVERTURES_ATTESTEES_EN_BASE) {
    const ouvertureAttestee = await attesterLOuverture(supabaseAsCaller, dossierId, (accesEcrit as { id?: unknown } | null)?.id)
    return json({ ok: true, compte, ouvertureAttestee })
  }
  return json({ ok: true, compte })
})
