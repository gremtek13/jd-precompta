# Le jour où le nom du produit et les domaines sont donnés

NEUFQ3-Q1 (A), décision du cabinet du 03/12/2026 : le code est préparé, le cabinet donnera le nom du produit et les domaines
plus tard. Ce document dit ce qu'il faudra faire, dans l'ordre. **Aucun nom ni domaine n'est choisi ici.**

Aujourd'hui : nom « JD Precompta », domaine de l'application `compta.jdarnis.fr`, domaine des e-mails `precompta.jdarnis.fr`.
Ces quatre valeurs vivent dans `src/lib/identiteDuProduit.ts` (`NOM_DU_PRODUIT`, `DOMAINE_DE_L_APPLICATION`,
`ADRESSE_DE_L_APPLICATION`, `DOMAINE_DES_EMAILS`). Le scanner `src/lib/identiteDuProduit.test.ts` retrouve tout ce qui ne peut
pas les importer et confronte chaque copie au module : changer le module seul le met au rouge, et sa liste d'exceptions dit
quels fichiers suivre.

## Principe : ajouter avant de retirer

Un domaine ne se remplace pas d'un coup. Les liens, les adresses données aux clients et les redirections déjà émises doivent
continuer à marcher. L'ordre ci-dessous ajoute le nouveau, bascule le code, puis seulement retire l'ancien (ou le garde).

## 1. Hors du dépôt, avant tout changement de code (le cabinet)

1. **Domaine de l'application (GitHub Pages).** Créer l'enregistrement DNS du nouveau domaine (un `CNAME` vers
   `<compte>.github.io`, comme celui de `compta.jdarnis.fr`) ; l'ancien reste en place. Dans les réglages de Pages du dépôt, le
   domaine personnalisé est posé par `public/CNAME` au prochain déploiement : attendre que le certificat soit émis et cocher
   « Enforce HTTPS ».
2. **Domaine des e-mails (Resend).** Ajouter le nouveau domaine d'envoi ET de réception, publier ses enregistrements DNS —
   MX (réception), SPF, DKIM, et DMARC si le cabinet en tient un — et le faire vérifier. **Ne pas retirer
   `precompta.jdarnis.fr`** : voir le point 7.
3. **Webhook Resend** `email.received` : il pointe sur la fonction `receive-email`, pas sur un domaine ; rien à changer sauf si
   le nouveau domaine de réception demande un autre webhook. Le contrôler après la vérification du domaine.
4. **Supabase, Authentication → URL Configuration.** Ajouter `https://<nouveau domaine>/**` aux adresses de redirection
   autorisées, **sans retirer l'ancienne** pour l'instant ; changer la Site URL au moment de la bascule (point 5).
5. **Supabase, Authentication → SMTP et modèles d'e-mail.** Adresse de l'expéditeur (`no-reply@<domaine des e-mails>`) et nom
   de l'expéditeur, et le texte des modèles, s'ils nomment le produit ; la clé Resend du SMTP reste la même si le compte est le
   même.
6. **Enable Banking (bac à sable).** Déclarer la nouvelle adresse de retour `https://<nouveau domaine>/retour-banque.html`
   dans l'application déclarée chez eux ; garder l'ancienne tant que des connexions peuvent encore revenir par elle.

## 2. Dans le dépôt (la session), un seul commit

1. **`src/lib/identiteDuProduit.ts`** : les quatre constantes. Tout ce qui s'en nourrit suit seul : `NOM_DE_L_APPLICATION`
   (`nomDeLaCoque.ts`), `ADRESSE_DE_RETOUR` (`recuperationMotDePasse.ts`), `DOMAINE_COLLECTE_EMAIL` (`adresseCollecte.ts`), le
   nom par défaut de `manifesteCabinet.ts`, `Login.tsx`, `Layout.tsx`, `CabinetBrandingPage.tsx`.
2. **À la main, ce qui ne peut pas importer `src/`** (le scanner les liste et les confronte) :
   - `index.html` : `<title>` et `apple-mobile-web-app-title` ;
   - `public/manifest.webmanifest` : `name` et `short_name` (et `description` si elle nomme l'ancien produit) ;
   - `public/CNAME` : le domaine de l'application, seul sur sa ligne ;
   - `public/retour-banque.html` : rien (chemin relatif), mais son texte et son commentaire disent encore l'adresse déclarée
     chez Enable Banking : relire ;
   - `supabase/functions/send-email/index.ts` : `DOMAINE_ENVOI` ;
   - `supabase/functions/receive-email/index.ts` : `DOMAINE_COLLECTE` (et, pour garder les adresses déjà données, le
     point 4.1 : une liste de domaines) ;
   - `supabase/functions/banque-connexion/index.ts` : `URL_RETOUR` ;
   - les commentaires qui nomment encore l'ancien (`vite.config.ts`, `.github/workflows/deploy.yml`, `src/index.css`,
     `src/lib/branding.ts`, `src/lib/manifesteCabinet.ts`, les Edge Functions) : le scanner les ignore, une recherche du texte
     ancien les retrouve ;
   - les documents : `PLAN_DE_REPRISE.md` (§ 3 et suivants : domaine d'envoi et de réception, Site URL, expéditeur, adresse de
     retour d'Enable Banking), `RGPD.md`, `README.md`, `DOCUMENTATION_DES_TRAITEMENTS.md`.
3. **Les tests qui figent la valeur d'hier** (`EXCEPTIONS` du scanner : `Layout.test.tsx`, `BoutonInstallation.test.tsx`,
   `manifesteCabinet.test.ts`, `adresseCollecte.test.ts`, `src/test/contratsFonctions.ts`, etc.) virent au rouge : les relire
   un par un, changer leur attendu et leur compte dans `identiteDuProduit.test.ts`. Ne pas les faire importer le module : ils
   sont l'oracle qui voit un changement.
4. **Ce qui ne change pas, volontairement** : les clés de `localStorage` (`jd-precompta-theme`, `-dossier-actif`,
   `-barre-reduite`, etc.) et l'événement `jd-precompta:dossiers-modifies` sont des identifiants, pas des noms affichés : les
   renommer ferait perdre à chaque navigateur ses préférences (un choix à part, jamais en passant). Le producteur et le
   créateur du PDF d'une lettre de mission (`doc.setProducer('jd-precompta')`, `src/lib/pdfLettreDeMission.ts`) sont de même
   des métadonnées, à décider avec le cabinet. Le nom du dépôt, le nom du paquet (`package.json`) et l'identifiant du projet
   Supabase ne changent pas.
5. Barrière : `npx tsc -b`, `npm run lint`, la suite complète (`npm test`).

## 3. Déploiements (la session, sur accord du cabinet)

1. Pousser, fusionner : GitHub Pages publie avec le nouveau `CNAME`. Vérifier que le nouveau domaine sert l'application et
   que `/retour-banque.html` répond.
2. **Redéployer les trois Edge Functions** qui portent une constante : `send-email`, `receive-email`, `banque-connexion`, par
   la ligne qui importe un commit du dépôt public (voir CLAUDE.md, « Un déploiement se vérifie »), `verify_jwt` à la valeur de
   `supabase/config.toml`, puis `allerretour.py`. Les autres fonctions ne portent aucune de ces valeurs.
3. Passer la **Site URL** de Supabase au nouveau domaine (point 1.4), puis essayer un « Mot de passe oublié » de bout en bout :
   le lien reçu doit ramener sur le nouveau domaine et ouvrir l'écran du nouveau mot de passe.
4. Envoyer une facture d'essai par `send-email` : l'expéditeur est `contact@<nouveau domaine des e-mails>`.

## 4. Les anciennes adresses déjà données

1. **Les adresses de collecte** (`<code du dossier>@precompta.jdarnis.fr`) : des clients ont configuré un transfert
   automatique vers elles. **Un point dur** : `receive-email` ne désigne un dossier que par une adresse `<code>@` suivie de
   SON domaine de collecte (`DOMAINE_COLLECTE` : la partie locale d'une adresse d'un autre domaine ne désigne rien, par
   décision de sécurité). Changer cette constante seule ferait donc ignorer toutes les adresses déjà données. Pour qu'elles
   continuent à recevoir, la fonction devra accepter l'ancien domaine en plus du nouveau (une liste de domaines au lieu d'une
   constante) : un changement de comportement d'une Edge Function, à demander au cabinet (et à l'architecte, qui juge la
   sécurité de la réception), avec `adresseCollecte.test.ts` et le scanner de `identiteDuProduit.test.ts` (qui lit UNE
   constante entre guillemets) mis à jour dans le même commit. Côté Resend, l'ancien domaine reste vérifié en réception tant
   que cette double acceptation vit, et l'unique webhook `email.received` doit continuer à servir les deux. Les nouvelles
   adresses s'affichent déjà sous le nouveau domaine (onglet Accès, « Mes pièces »). Retirer l'ancien domaine est une décision
   du cabinet, après un délai qu'il choisit et un message à ses clients.
2. **Les liens déjà envoyés** (e-mails de réinitialisation de mot de passe, factures) : un lien d'authentification vaut peu de
   temps, mais un lien vers l'ancien domaine doit continuer à répondre tant que le DNS de l'ancien reste, soit par la
   conservation de l'ancien `CNAME` sur un autre site, soit par une redirection du registrar : GitHub Pages ne sert qu'un
   domaine personnalisé par site.
3. **Le retour de la banque** : une connexion démarrée avant la bascule revient par l'adresse qu'Enable Banking a retenue au
   départ ; d'où le maintien de l'ancienne adresse déclarée (point 1.6) pendant quelque temps.
4. **PWA installées** : le manifeste porte `id: "/"` et `start_url: "/"` : une application installée depuis l'ancien domaine
   reste liée à lui. Les clients ouvrent le nouveau lien et réinstallent s'ils le souhaitent.

## 5. À tenir après coup

- Mettre à jour `PLAN_DE_REPRISE.md` (domaines, enregistrements DNS, réglages d'authentification) et la ligne du registre
  qui nomme l'hébergeur et les domaines dans `RGPD.md`.
- Supprimer l'ancien domaine de Resend, l'ancienne redirection de Supabase et l'ancienne adresse d'Enable Banking seulement
  quand le cabinet l'a décidé.
