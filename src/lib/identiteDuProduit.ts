// L'IDENTITÉ DU PRODUIT, EN UN SEUL ENDROIT (NEUFQ3-Q1 (A), décision du cabinet du 03/12/2026 : « préparer le code
// maintenant : le nom du produit et les domaines à un seul endroit ; je donnerai le nom et les domaines plus tard »).
//
// POURQUOI. Le nom affiché (« JD Precompta ») et les trois adresses qui en dépendent s'écrivaient en dur dans une dizaine de
// fichiers. Le jour où le cabinet donne le nom du produit et ses domaines, ce qui s'importe d'ici change en UNE ligne, et ce
// qui ne le peut pas se retrouve par le scanner `identiteDuProduit.test.ts` plutôt que par une mémoire. AUCUN changement de
// comportement aujourd'hui : les valeurs sont celles d'hier.
//
//   - NOM_DU_PRODUIT : le nom que la coque, l'écran de connexion, le manifeste d'un cabinet sans charte et le bouton
//     d'installation disent quand aucun cabinet n'a posé le sien.
//   - DOMAINE_DE_L_APPLICATION : le domaine où GitHub Pages sert l'application (`public/CNAME`).
//   - ADRESSE_DE_L_APPLICATION : sa racine, `https://…/` — où le lien « Mot de passe oublié » ramène (ADRESSE_DE_RETOUR).
//   - DOMAINE_DES_EMAILS : le domaine dédié à la réception et à l'envoi (Resend), celui de l'adresse de collecte d'un dossier.
//
// CE QUI NE PEUT PAS L'IMPORTER, et qui se change à la main le jour du changement de nom (la liste ordonnée, avec le DNS et les
// réglages hors du dépôt : docs/changement-de-nom.md) :
//   - `index.html` (`<title>`, `apple-mobile-web-app-title`), `public/manifest.webmanifest` (`name`, `short_name`),
//     `public/CNAME`, `public/retour-banque.html` (chemin relatif : rien à changer, mais l'adresse complète est déclarée chez
//     Enable Banking), `vite.config.ts`, `.github/workflows/deploy.yml` (commentaire), PLAN_DE_REPRISE.md, RGPD.md ;
//   - les Edge Functions, auto-portées (aucun import de `src/`), une constante nommée chacune : `send-email` (DOMAINE_ENVOI),
//     `receive-email` (DOMAINE_COLLECTE), `banque-connexion` (URL_RETOUR). Elles se redéploient après le changement.
// Le scanner `identiteDuProduit.test.ts` exige que toute autre occurrence soit comptée, et confronte ces copies à ce module :
// une copie qui diverge est une faute, au rouge le jour où l'on change une valeur ici sans changer l'autre côté.
//
// Module PUR : il n'importe pas `supabase.ts`.

export const NOM_DU_PRODUIT = 'JD Precompta'

export const DOMAINE_DE_L_APPLICATION = 'compta.jdarnis.fr'

/** La racine de l'application en ligne, avec la barre finale : sans fragment (voir `ADRESSE_DE_RETOUR`). */
export const ADRESSE_DE_L_APPLICATION = `https://${DOMAINE_DE_L_APPLICATION}/`

export const DOMAINE_DES_EMAILS = 'precompta.jdarnis.fr'
