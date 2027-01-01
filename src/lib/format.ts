// Rend un nom unique au sein d'une archive. JSZip écrase silencieusement un chemin déjà pris : rien
// n'est signalé, le fichier précédent disparaît simplement. Partout où plusieurs entrées se rangent
// dans un même ZIP, le nom passe donc par ici, et `utilises` — enrichi au passage — porte la mémoire
// de l'archive entière. Le suffixe `_2`, `_3`… n'apparaît qu'en cas de collision réelle, pour ne pas
// alourdir le cas courant. L'extension est passée à part (« .pdf », ou « » pour un dossier) parce
// qu'elle doit rester en fin de nom : la couper au dernier point découperait « S.A.R.L_Martin ».
// Un nom est pris s'il l'est À LA CASSE ET À LA FORME UNICODE PRÈS : une archive se décompresse sous Windows ou macOS,
// dont les systèmes de fichiers confondent « EDF.pdf » et « edf.pdf », « Café » composé et décomposé — deux noms que
// JSZip garde distincts s'y écrasaient à l'extraction, sans rien dire (relecture adverse du pack, 12/12/2026). L'ensemble
// garde le nom tel qu'attribué et sa clé (préfixée d'un caractère nul, qu'aucun nom ne porte) ; un nom posé d'avance par
// l'appelant, sans sa clé, ne compte qu'à l'identique.
const cleDuNom = (nom: string): string => `\u0000${nom.normalize('NFC').toLowerCase()}`

export function nomUnique(racine: string, extension: string, utilises: Set<string>): string {
  const pris = (nom: string) => utilises.has(nom) || utilises.has(cleDuNom(nom))
  let nom = `${racine}${extension}`
  for (let n = 2; pris(nom); n += 1) nom = `${racine}_${n}${extension}`
  utilises.add(nom)
  utilises.add(cleDuNom(nom))
  return nom
}

export function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9.]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
}

// LE NOM D'UN FICHIER TÉLÉCHARGÉ, tiré d'un texte libre (le nom d'un dossier) : chaque suite de caractères qui n'est ni lettre
// latine, ni chiffre, ni souligné, ni tiret devient UN tiret, comme hier — mais après la translittération, sans quoi une lettre
// accentuée coupait le mot (« Médecin » rendait « M-decin », relecture adverse de Clôture, 12/12/2026). NFD sépare l'accent de
// sa lettre ; les ligatures, que NFD ne décompose pas, s'écrivent en deux lettres. La casse est gardée.
export function nomDeFichierLisible(texte: string): string {
  return texte
    .replace(/œ/g, 'oe').replace(/Œ/g, 'OE').replace(/æ/g, 'ae').replace(/Æ/g, 'AE')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\w-]+/g, '-')
}

// Clé de correspondance tiers → catégorie : insensible à la casse/aux espaces pour que
// "EDF", "edf" ou " EDF " retrouvent la même catégorie apprise.
export function normalizeTiers(input: string): string {
  return input.trim().toLowerCase().replace(/\s+/g, ' ')
}

// Mots qui n'identifient personne : formes juridiques, qualificatifs de lieu, et le bruit que l'OCR
// ramasse autour d'un nom sur une facture. « Restaurant DALLOYAU » et « DALLOYAU » sont le même
// fournisseur ; « CARTE BANCAIRE » n'est pas un fournisseur du tout.
// Mots qui ne désignent JAMAIS une partie : une catégorie d'entité, une forme juridique, un lieu,
// un produit ou un mot de liaison. Le critère d'entrée dans cette liste est toujours le même — si ce
// mot était retenu comme clé, deux tiers sans rapport se confondraient sous lui.
//
// Les dix derniers ont été ajoutés le 19/09/2026 après avoir fait tourner la vraie fonction sur les
// seize tiers réels du dossier `test` : trois d'entre eux rendaient une clé FAUSSE, c'est-à-dire le
// cas le plus coûteux (pire qu'une absence de clé — voir l'en-tête de `cleFournisseur`).
const MOTS_SANS_IDENTITE = new Set([
  // Formes juridiques et catégories d'entité.
  'sarl', 'sasu', 'eurl', 'selarl', 'societe', 'entreprise', 'cabinet', 'groupe', 'siege',
  // « Institut » est de cette famille, au même titre que « cabinet » ou « société » : il dit ce
  // qu'est l'organisme, pas lequel. Sans lui, « Siège Institut national de la propriété
  // industrielle » rendait « institut » — clé sous laquelle tout autre institut se serait rangé.
  // (« Institut Pasteur » donne bien « pasteur », qui est la vraie identité.)
  'institut',
  // Lieux et portées géographiques.
  'monsieur', 'madame', 'france', 'paris',
  'national', 'nationale',
  // Catégories d'établissement. « Villa Estello » rendait « villa », qui ne désigne personne —
  // deux villas différentes se seraient confondues ; la clé utile est « estello ».
  'restaurant', 'villa',
  // Vocabulaire commercial et bancaire générique.
  'carte', 'bancaire', 'client', 'compte', 'service', 'services', 'facture',
  // Vocabulaire de produit d'assurance. « RESPONSABILITÉ CIVILE PROFESSIONNELLE / PROTECTION /
  // JURIDIQUE » n'est pas un fournisseur du tout : c'est l'intitulé d'une garantie, et tout contrat
  // RC Pro le porterait quel que soit l'assureur. Aucun de ces mots ne nomme la compagnie.
  'responsabilite', 'civile', 'professionnelle', 'professionnel', 'protection', 'juridique',
  // Mots de domaine, sans valeur d'identité (« Propriété Dupont » donne « dupont »).
  'propriete', 'industrielle', 'industriel',
  // Liaisons de quatre caractères ou plus — en dessous, le seuil de `cleFournisseur` suffit.
  'pour', 'avec', 'dont', 'les', 'des', 'sur',
])

// Recolle les sigles pointés : « C.P.A.M. » devient « cpam », « S.A.R.L. » devient « sarl ».
//
// Sans ça, les points sont aplatis en espaces comme n'importe quelle ponctuation et le sigle explose
// en lettres isolées. Le seuil des quatre caractères, qui existe justement pour refuser les fragments
// (« m », « sa »), les élimine alors toutes — et `cleFournisseur` retient le mot suivant. Une CPAM
// écrite « C.P.A.M. Marseille » rendait donc la clé **« marseille »** : pas une absence de clé, une
// clé FAUSSE, celle d'une ville. Deux sigles différents de la même ville se seraient confondus.
//
// Un point ne compte que s'il suit une lettre seule et qu'une lettre le suit immédiatement : il faut
// au moins deux groupes, et le dernier point est facultatif (l'OCR le perd souvent). Ni « x. y. »
// (espace après le point), ni « www.edf.fr » (trois lettres avant le point) ne sont donc touchés —
// seul le motif propre aux sigles l'est.
const SIGLE_POINTE = /(?:[a-z]\.){2,}[a-z]?/g

/** Recolle les sigles pointés d'un texte déjà en minuscules : « c.p.a.m. » devient « cpam ». Servi
 * aussi aux règles d'affectation d'un relevé (lib/reglesAffectation.ts), pour la même raison. */
export function recollerSiglesPointes(texte: string): string {
  return texte.replace(SIGLE_POINTE, (sigle) => sigle.replace(/\./g, ''))
}

// Clé d'identité d'un fournisseur : le premier mot de son nom qui puisse vraiment le désigner.
//
// C'est ce qui permet de reconnaître un même fournisseur à travers les graphies que l'OCR produit.
// Sur un import réel, « Transmedical », « Transmedical / et redevient » et « Transmedical / et
// soigner redevient » — des bouts de slogan recopiés avec le nom — donnaient trois tiers distincts,
// donc trois arbitrages pour dix-sept pièces du même fournisseur.
//
// Rendre une clé FAUSSE est pire que n'en rendre aucune, et c'est le principal risque de cette
// fonction : sous une clé fausse, deux tiers sans rapport deviennent le même fournisseur et héritent
// de la même catégorie. « Siège Institut national de la propriété industrielle » est le cas limite —
// aucun de ses mots ne désigne quelqu'un en particulier, donc la bonne réponse est `null` et la pièce
// est traitée isolément. Un faux négatif coûte un clic ; une clé fausse inscrit une catégorie fausse.
//
// Quatre caractères au minimum : en dessous un fragment ne désigne rien (« m », « sa »), mais
// descendre plus bas ferait perdre des fournisseurs réels comme « ulys ».
//
// Rend null quand rien dans le nom n'identifie un fournisseur — l'appelant traite alors la pièce
// isolément plutôt que de la regrouper avec d'autres qui n'ont rien à voir.
export function cleFournisseur(tiers: string | null): string | null {
  if (!tiers) return null
  // Les sigles se recollent avant l'aplatissement de la ponctuation, jamais après : une fois les
  // points devenus des espaces, plus rien ne distingue un sigle d'une suite de mots d'une lettre.
  const mots = recollerSiglesPointes(tiers.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase())
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
  return mots.find((m) => m.length >= 4 && !MOTS_SANS_IDENTITE.has(m)) ?? null
}

/** TOUS les mots d'un nom qui pourraient le désigner, distincts, dans leur ordre : ceux que `cleFournisseur` pourrait retenir,
 *  sous la même normalisation et la même liste — le premier EST sa clé (`format.test.ts` les confronte, tiers par tiers).
 *  Pour l'état de la DAS2 (lib/etatDas2.ts), qui SIGNALE deux clés distinctes partageant un mot (« MARTIN Claire » sous
 *  « martin », « Dr Claire Martin » sous « claire ») ; jamais une seconde clé, jamais un regroupement. `cleFournisseur` reste
 *  intacte : toute l'application s'en sert. */
export function motsDIdentite(tiers: string | null): string[] {
  if (!tiers) return []
  const mots = recollerSiglesPointes(tiers.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase())
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
  return [...new Set(mots.filter((m) => m.length >= 4 && !MOTS_SANS_IDENTITE.has(m)))]
}

// Le formateur se construit une fois (le banc de charge, 27/11/2026) : `toLocaleString` en construit un à chaque appel, et les
// préalables de la validation disent des milliers de montants. Même locale, mêmes options : la même chaîne, au caractère près.
let formateurDesEuros: Intl.NumberFormat | null = null
export function formatMoney(value: number | null): string {
  if (value === null || Number.isNaN(value)) return '—'
  formateurDesEuros ??= new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' })
  return formateurDesEuros.format(value)
}

// UN PRIX UNITAIRE, JAMAIS ARRONDI EN SILENCE (espace client, étape A2b ; né à l'étape A2a pour la liste des articles). Un prix
// unitaire hors taxes peut porter six décimales (BT-146, règle G1.16 ; le générateur CII n'en refuse que plus de six) :
// `formatMoney` en montre deux, donc 0,123456 € se lisait « 0,12 € » — la ligne de facture et l'article disaient ce que le
// document ne contient pas. Deux décimales AU MOINS : un prix au centime s'écrit exactement comme avec `formatMoney`
// (« 60,00 € », « 1 234,50 € », mêmes espaces insécables, même « € »), et l'aperçu d'une facture d'avant ne bouge pas ; jusqu'à
// six quand le prix les porte (« 0,123456 € »). Un MONTANT (total, montant de ligne) reste au centime : `formatMoney`.
export function formaterPrixUnitaire(prix: number): string {
  return prix.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 6 })
}

// UNE QUANTITÉ IMPRIMÉE À LA FRANÇAISE, JAMAIS ARRONDIE : virgule décimale, jusqu'à six décimales (la limite du générateur CII),
// aucun zéro de fin (« 1,5 », jamais « 1,50 »), les milliers séparés par l'espace insécable fin de `formatMoney` (« 1 234,5 »,
// qui ne se coupe pas en fin de ligne). Une valeur non finie ne s'imprime pas comme un nombre : « — ». Seule la FORME change : la
// valeur d'une facture figée reste celle de la base.
let formateurDesQuantites: Intl.NumberFormat | null = null
export function formaterQuantite(quantite: number): string {
  if (!Number.isFinite(quantite)) return '—'
  formateurDesQuantites ??= new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 6 })
  return formateurDesQuantites.format(quantite)
}

// Une date affichée en français, qu'elle vienne d'une colonne `date` de Postgres (`date_piece`,
// `echeance`, `date_emission`…) ou d'un `timestamptz` (`created_at`, `generated_at`, `occurred_at`).
// Les deux ne se lisent PAS de la même façon, et c'est exactement la distinction que portent
// `anneeDe` / `anneeLocaleDe` juste en dessous — elle manquait ici, sur la fonction d'affichage.
//
// `new Date('2026-01-01')` est interprétée comme MINUIT UTC : replacée dans le fuseau de qui
// regarde, elle recule d'un jour dès que le décalage est négatif. Ce n'est pas une hypothèse
// lointaine — la Guadeloupe, la Martinique, la Guyane, Saint-Pierre-et-Miquelon et la Polynésie
// SONT la France, et une profession de santé y est précisément la clientèle de cette application.
// Une pièce du 1er janvier s'y affichait au 31 décembre, donc dans l'EXERCICE PRÉCÉDENT, pendant
// que tous les totaux la comptaient dans le bon. Quarante-cinq des cinquante appels passent une
// date civile.
//
// ON NE ROUTE PAS PAR APPELANT : la valeur DIT elle-même ce qu'elle est, PostgREST rendant une
// colonne `date` en `AAAA-MM-JJ` nu et un `timestamptz` avec son heure. Un appelant ajouté demain
// est donc juste par construction, quel que soit celui des deux qu'il passe — là où une règle à
// appliquer site par site attend seulement son prochain oubli.
const DATE_CIVILE = /^\d{4}-\d{2}-\d{2}$/

export function formatDate(value: string | null): string {
  if (!value) return '—'
  if (DATE_CIVILE.test(value)) return `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}`
  // Un horodatage : son jour dépend légitimement du fuseau de qui le regarde (voir `dateLocaleDe`).
  // Une valeur que `Date` ne sait pas lire est rendue TELLE QUELLE plutôt que remplacée par une date
  // plausible : c'est ainsi qu'un `+012345-01` écrit par une extraction fautive se voit.
  if (Number.isNaN(new Date(value).getTime())) return value
  return formatDate(dateLocaleDe(value))
}

// Année, mois (1-12) et jour d'une date, lus sur le calendrier civil.
//
// `new Date('2026-01-01').getFullYear()` ne rend 2026 qu'à l'est de Greenwich : la chaîne est
// interprétée comme minuit UTC, donc replacée en heure locale elle recule d'un jour dès que le
// décalage est négatif — à New York, ce 1er janvier se lit 31 décembre 2025. Tant que les
// utilisateurs sont en France le résultat est juste par chance, pas par construction ; ces
// fonctions lisent directement les composantes de la chaîne et ne dépendent d'aucun fuseau.
//
// **À réserver aux colonnes `date` de Postgres** (`date_piece`, `echeance`, `date_acquisition`,
// `date_emission`, `date_debut`, `date` des mouvements et des écritures) : une date civile n'a pas
// d'heure, donc pas de fuseau, et c'est bien son libellé qu'il faut lire.
//
// Pour un `created_at` (timestamptz), c'est `anneeLocaleDe` qu'il faut — voir juste en dessous.
export function anneeDe(date: string): number {
  return Number(date.slice(0, 4))
}

// Année d'un horodatage (`created_at`), telle que la voit l'utilisateur.
//
// Un timestamptz désigne un instant, pas une date civile : son année dépend donc légitimement du
// fuseau de qui le regarde. Un dépôt fait le 1er janvier à 00 h 30 à Paris est horodaté
// `2025-12-31T23:30:00Z` ; lire son libellé donnerait 2025, alors que l'utilisateur vient de le
// déposer en 2026 et le cherchera dans les dépôts de cette année-là. Ici, contrairement aux dates
// civiles, passer par `Date` est la bonne réponse et non le piège.
export function anneeLocaleDe(horodatage: string): number {
  return new Date(horodatage).getFullYear()
}

// Date civile (AAAA-MM-JJ) d'un horodatage, telle que la voit l'utilisateur — même raisonnement que
// `anneeLocaleDe`, poussé au jour près.
//
// Sert partout où un `created_at` doit servir de date civile de repli : la date d'une écriture quand
// la pièce n'en porte pas, la date d'acquisition d'une immobilisation. Prendre le libellé UTC
// (`created_at.slice(0, 10)`) daterait de la veille tout ce qui est déposé entre minuit et 1 ou 2 h
// du matin — et pour une écriture déposée dans la nuit du Nouvel An, la rangerait dans l'exercice
// précédent.
export function dateLocaleDe(horodatage: string): string {
  const d = new Date(horodatage)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Date civile (AAAA-MM-JJ) d'un instant À PARIS, quel que soit le fuseau de qui regarde. Pour ce que la
// BASE date elle-même à Paris : l'année en cours, qui borne la validation d'un exercice (`valider_exercice`
// la lit à Paris), et la date de validation qu'un FEC porte en ValidDate — deux exports d'un exercice validé
// doivent rendre le même fichier, où que soit le poste qui les fait. Ailleurs, la date de l'utilisateur
// reste la bonne (`dateLocaleDe`).
//
// LE FORMATEUR SE CONSTRUIT UNE FOIS (le banc de charge, 27/11/2026) : construire un `Intl.DateTimeFormat` coûte cent fois
// plus que s'en servir, et la piste d'audit date chaque pièce à Paris — 60 % de son temps sur une année de 1 500 pièces. Il
// ne lit aucun « maintenant » : seulement le fuseau et la forme, les mêmes à chaque appel.
let formateurAParis: Intl.DateTimeFormat | null = null
export function dateAParis(instant: string | Date): string {
  formateurAParis ??= new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit',
  })
  const parties = formateurAParis.formatToParts(new Date(instant))
  const partie = (type: string) => parties.find((p) => p.type === type)?.value ?? ''
  return `${partie('year')}-${partie('month')}-${partie('day')}`
}

// Aujourd'hui à Paris — voir `dateAParis`.
export function aujourdHuiAParis(): string {
  return dateAParis(new Date())
}

// LE JOUR EN LETTRES, EN TÊTE DES ACCUEILS (« vendredi 15 janvier ») : le premier du mois s'écrit « 1er », jamais « 1 »
// (parcours du 01/01/2027 rejoué le 19/12/2026 : l'accueil du praticien et le tableau de bord du cabinet disaient
// « vendredi 1 janvier »). `Intl` ne connaît pas l'ordinal : le jour se remplace dans ses parties, le reste à l'identique,
// à Paris comme les autres « aujourd'hui » de l'application.
let formateurDuJourEnLettres: Intl.DateTimeFormat | null = null
export function jourEnLettresAParis(instant: Date): string {
  formateurDuJourEnLettres ??= new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' })
  return formateurDuJourEnLettres.formatToParts(instant)
    .map((p) => (p.type === 'day' && p.value === '1' ? '1er' : p.value))
    .join('')
}

export function moisDe(date: string): number {
  return Number(date.slice(5, 7))
}

export function jourDe(date: string): number {
  return Number(date.slice(8, 10))
}

// L'année en cours ET le nombre de ses mois entièrement terminés (0 en janvier, 8 en septembre...),
// LUS AU MÊME INSTANT. Le compte sert à ne jamais réclamer un relevé bancaire ou une échéance pour le
// mois en cours, qui vient peut-être de commencer.
//
// LES DEUX SONT RENDUS ENSEMBLE PARCE QU'ILS NE VEULENT RIEN DIRE L'UN SANS L'AUTRE : « 8 mois
// écoulés » ne désigne des mois que rapporté à SON année. Les lire séparément laissait `ClientHome`
// apparier une année figée au chargement du module — donc pour toute la session, `HashRouter` ne
// rechargeant jamais — à un compte de mois recalculé à chaque rendu. Au passage d'une année, cet écran
// affichait « Relevés bancaires 2026 » avec RIEN à envoyer, alors que les douze mois de 2026 sont dus :
// une bonne nouvelle fabriquée, étiquetée d'une année précise, sur l'écran dont le métier est de dire
// ce qui manque. Un piège qu'une signature supprime vaut mieux qu'un piège gardé par une relecture.
//
// LUS À PARIS (12/12/2026), comme la base date l'exercice en cours (`valider_exercice`) et comme le reste de l'application :
// lus sur l'appareil, un cabinet en déplacement ou un praticien d'outre-mer voyait l'année basculer à son minuit, non à
// celui de Paris — à Auckland, la Vue d'ensemble réclamait douze heures durant les relevés d'une année que la base tient
// encore pour la suivante.
export function anneeEtMoisEcoules(): { annee: number; moisEcoules: number } {
  const jour = aujourdHuiAParis()
  return { annee: anneeDe(jour), moisEcoules: moisDe(jour) - 1 }
}

// Ancienneté en langage courant ("il y a 2 h", "hier") pour les fils d'activité des tableaux de bord
// (voir DossiersList, ClientHome) — au-delà d'une semaine la date exacte redevient plus parlante
// qu'un décompte de jours.
//
// DES JOURS CIVILS DE PARIS (commentaires-notes#1, 01/01/2027) : « hier » se jugeait sur des tranches de 24 h — une précision du
// 30/12 à 10 h se disait « hier » le 01/01 à 9 h (47 h) —, et au-delà d'une semaine la date sortait sans son année, au fuseau de
// l'appareil : une précision de décembre ne se datait plus à la révision de mai, alors que sa date fait partie du commentaire. Moins
// de 24 h se comptent en heures ; au-delà, la différence des jours de Paris ; au-delà d'une semaine, la date de Paris, avec son année
// quand elle n'est pas celle du jour.
let formateurRelatif: Intl.DateTimeFormat | null = null
let formateurRelatifAvecAnnee: Intl.DateTimeFormat | null = null
export function dateRelative(iso: string): string {
  const heures = Math.floor((Date.now() - new Date(iso).getTime()) / 3_600_000)
  if (heures < 1) return "à l'instant"
  if (heures < 24) return `il y a ${heures} h`
  const jourDeLInstant = dateAParis(iso)
  const aujourdHui = aujourdHuiAParis()
  const jours = Math.round((Date.UTC(anneeDe(aujourdHui), moisDe(aujourdHui) - 1, jourDe(aujourdHui))
    - Date.UTC(anneeDe(jourDeLInstant), moisDe(jourDeLInstant) - 1, jourDe(jourDeLInstant))) / 86_400_000)
  // Le même jour civil au-delà de 24 h : le jour du retour à l'heure d'hiver dure 25 h à Paris (jour-19#1).
  if (jours === 0) return `il y a ${heures} h`
  if (jours === 1) return 'hier'
  if (jours < 7) return `il y a ${jours} j`
  const formateur = anneeDe(jourDeLInstant) !== anneeDe(aujourdHui)
    ? (formateurRelatifAvecAnnee ??= new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short', year: 'numeric' }))
    : (formateurRelatif ??= new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short' }))
  return formateur.format(new Date(iso))
}

// `aujourdHuiSql` (le jour de l'APPAREIL) a été retirée le 12/12/2026 : chacun de ses emplois disait une date civile métier
// — l'exercice en cours, une échéance, une période proposée —, que la base lit à Paris. « Aujourd'hui » se lit par
// `aujourdHuiAParis` ; `datesUtc.test.ts` refuse son retour, comme toute lecture locale du jour.

// Dernier jour du mois auquel appartient `dateSql`.
export function dernierJourDuMois(dateSql: string): string {
  const [annee, mois] = dateSql.slice(0, 10).split('-').map(Number)
  const jour = new Date(Date.UTC(annee, mois, 0)).getUTCDate()
  return `${dateSql.slice(0, 7)}-${String(jour).padStart(2, '0')}`
}

// Date SQL (AAAA-MM-JJ) du 1er du mois en cours À PARIS (12/12/2026, voir `anneeEtMoisEcoules`) : jamais par
// `new Date(a, m, 1).toISOString()`, qui renverrait le mois précédent dès que le fuseau est à l'est de Greenwich (le
// 1er septembre à minuit à Paris, c'est le 31 août 22 h en UTC), ni par les composantes de l'appareil.
export function premierJourDuMoisCourant(): string {
  return `${aujourdHuiAParis().slice(0, 7)}-01`
}

// Ajoute `n` mois (négatif accepté) à une date SQL en restant dans le calendrier civil, sans jamais
// repasser par un objet Date converti en UTC — deux pièges évités d'un coup :
//   - le décalage de fuseau/heure d'été : `new Date('2026-01-15')` puis `setMonth(+6)` puis
//     `toISOString()` rend le 14 juillet, pas le 15, parce que Paris passe de UTC+1 à UTC+2 ;
//   - le débordement de fin de mois : `setMonth()` transforme le 31 janvier + 1 mois en 3 mars.
// Un jour absent du mois d'arrivée est ramené au dernier jour de ce mois, convention des
// échéanciers de prêt : une mensualité au 31 janvier tombe le 28 février.
export function ajouterMois(dateSql: string, n: number): string {
  const [annee, mois, jour] = dateSql.slice(0, 10).split('-').map(Number)
  const indexMois = mois - 1 + n
  const anneeCible = annee + Math.floor(indexMois / 12)
  const moisCible = ((indexMois % 12) + 12) % 12
  // Jour 0 du mois suivant = dernier jour du mois visé. En UTC, donc insensible au fuseau local.
  const dernierJour = new Date(Date.UTC(anneeCible, moisCible + 1, 0)).getUTCDate()
  const jourCible = Math.min(jour, dernierJour)
  return `${anneeCible}-${String(moisCible + 1).padStart(2, '0')}-${String(jourCible).padStart(2, '0')}`
}

// Ajoute `n` jours (négatif accepté) à une date SQL. Même discipline qu'`ajouterMois` : l'arithmétique
// se fait en UTC, donc ni le fuseau ni le passage à l'heure d'été ne peuvent décaler le résultat d'un
// jour — c'est précisément le genre d'écart d'un jour que ce dépôt a déjà payé trois fois.
export function ajouterJours(dateSql: string, n: number): string {
  const [annee, mois, jour] = dateSql.slice(0, 10).split('-').map(Number)
  const d = new Date(Date.UTC(annee, mois - 1, jour + n))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
}

// Nombre de dépôts par mois sur les `nbMois` derniers mois (le dernier = mois en cours), dans l'ordre
// chronologique — alimente les tendances des tuiles chiffrées.
export function comptesParMois(datesIso: string[], nbMois: number): number[] {
  const maintenant = new Date()
  const cles = Array.from({ length: nbMois }, (_, i) => {
    const d = new Date(maintenant.getFullYear(), maintenant.getMonth() - (nbMois - 1 - i), 1)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  })
  const compteurs = new Map(cles.map((c) => [c, 0]))
  for (const iso of datesIso) {
    // Les clés ci-dessus énumèrent des mois locaux : ranger les dépôts par leur libellé UTC
    // attribuerait au mois précédent tout ce qui est déposé le 1er entre minuit et 1 ou 2 h.
    const cle = dateLocaleDe(iso).slice(0, 7)
    const actuel = compteurs.get(cle)
    if (actuel !== undefined) compteurs.set(cle, actuel + 1)
  }
  return cles.map((c) => compteurs.get(c) ?? 0)
}

export const CATEGORIE_LABELS: Record<string, string> = {
  achat: 'Achat',
  vente: 'Vente',
  note_frais: 'Note de frais',
  autre: 'Autre',
}
