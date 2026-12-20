# Licences des composants : l'archive des sources, et ce qui reste à la relecture d'un juriste

Décision du cabinet du 19/12/2026, LICENCE-Q1 (A) : « Archiver les sources chez nous et faire relire par un juriste plus tard ».

L'application sert un composant sous licence à réciprocité : **libheif-js 1.23.5** (LGPL-3.0), qui convertit en JPEG, dans le
navigateur, une photo HEIC d'iPhone avant son dépôt. Il embarque, compilés en WebAssembly, **libheif 1.23.5** et **libde265
1.0.15** (LGPL-3.0 tous deux). Ses mentions, ses sources et ses empreintes sont dans `public/licences/COMPOSANTS.txt`, servi par
l'application à l'adresse `/licences/COMPOSANTS.txt` et lu par la page « Licences des composants » du menu du compte ;
`src/lib/licencesDesComposants.test.ts` les confronte au verrouillage et aux fichiers installés. Ce document dit le geste du
cabinet, **hors de l'application et du dépôt** : garder chez lui une copie des sources, pour ne pas dépendre des seuls dépôts
de leurs auteurs (GitHub, npm), qui peuvent disparaître alors que l'application sert encore le fichier.

Rien de ce qui suit ne se fait dans l'application, ni dans le dépôt (public) : les archives n'y entrent pas.

## 1. Les archives à garder

Une ligne par fichier : l'adresse où le télécharger, et l'empreinte attendue quand le dépôt la connaît. Les adresses sont
celles de `public/licences/COMPOSANTS.txt` ; une archive d'étiquette GitHub (`/archive/refs/tags/…`) est l'adresse que GitHub
donne pour le code d'une étiquette (bouton « Code », puis « Download ZIP », ou la page « Releases » : « Source code (tar.gz) »).

| # | Fichier | Où le télécharger | Empreinte attendue |
|---|---------|-------------------|--------------------|
| 1 | Le paquet publié de libheif-js 1.23.5 (`libheif-js-1.23.5.tgz`) | https://registry.npmjs.org/libheif-js/-/libheif-js-1.23.5.tgz | SHA-512 en base64 (l'« intégrité » de npm) : `umXZPthnWZtF3iG/5mQG+AZ2V6i0UeYpo3z2CkggTEgL8dKmIIwJT6TDuAMuabXa1yTW8uJ1ZAgR+CxNTklYYw==` |
| 2 | Le code de libheif-js à l'étiquette 1.23.5 (ses scripts de construction) | https://github.com/catdad-experiments/libheif-js/archive/refs/tags/1.23.5.tar.gz | inconnue du dépôt : la relever (§ 2) |
| 3 | Le binaire WebAssembly que le paquet télécharge à sa construction (`libheif.tar.gz`) | https://github.com/catdad-experiments/libheif-emscripten/releases/download/v1.23.5/libheif.tar.gz | l'archive : inconnue du dépôt, la relever ; le fichier `libheif-wasm/libheif.wasm` qu'elle contient : SHA-256 `184d3d20f8323877f13e9f5254f9c6a0ce272c9a3a2f823b0b2bcd2ee9f73f80` |
| 4 | Le code de libheif-emscripten à l'étiquette v1.23.5 (la compilation de libheif en WebAssembly) | https://github.com/catdad-experiments/libheif-emscripten/archive/refs/tags/v1.23.5.tar.gz | inconnue du dépôt : la relever |
| 5 | Le code de libheif à l'étiquette v1.23.5 (dont son script `build-emscripten.sh`) | https://github.com/strukturag/libheif/archive/refs/tags/v1.23.5.tar.gz | inconnue du dépôt : la relever |
| 6 | Le code de libde265 1.0.15, l'archive que ce script télécharge | https://github.com/strukturag/libde265/releases/download/v1.0.15/libde265-1.0.15.tar.gz | inconnue du dépôt : la relever |
| 7 | Le fichier que l'application sert (copie à l'octet de `libheif-wasm/libheif-bundle.mjs` du paquet n° 1) | dans le paquet n° 1 ouvert : c'est le même fichier ; le site le sert sous `assets/libheif-bundle-<suffixe>.mjs`, un suffixe que chaque construction peut changer | SHA-256 `095194187be00d3e36335b8ad7f5552d70655e5e2159486d7d36cd4daa47bba9` |
| 8 | Les textes servis avec l'application | les quatre liens de la page « Licences des composants » (menu du compte) : `/licences/COMPOSANTS.txt`, `/licences/LGPL-3.0.txt`, `/licences/GPL-3.0.txt`, `/licences/DEPENDANCES.md` sur l'adresse du site | ceux du jour du téléchargement : les relever |

Le paquet n° 1 contient aussi `libheif-wasm/libheif.wasm` et `libheif-wasm/libheif-bundle.mjs` : leurs empreintes (n° 3 et n° 7)
se vérifient sur le paquet ouvert, et prouvent que le fichier servi est bien celui du paquet.

## 2. Vérifier et relever une empreinte

- SHA-256 d'un fichier : sur Mac, dans le Terminal, `shasum -a 256 <fichier>` ; sous Windows, dans PowerShell,
  `Get-FileHash <fichier> -Algorithm SHA256` ; sous Linux, `sha256sum <fichier>`.
- L'intégrité npm du paquet n° 1 (SHA-512 en base64) : `openssl dgst -sha512 -binary libheif-js-1.23.5.tgz | openssl base64 -A`
  (Mac et Linux) ; la valeur rendue doit être, au caractère près, celle du tableau.
- Une empreinte « inconnue du dépôt » se relève le jour du téléchargement et s'écrit dans la fiche de l'archive (§ 3) : elle
  prouvera plus tard que la copie gardée n'a pas changé. Une empreinte connue qui ne correspond pas : ne pas garder le fichier,
  et le signaler à la session.

## 3. Où les ranger

Dans un dossier du cabinet, **hors de l'application et hors du dépôt** (le dépôt est public, et l'application n'a pas à servir
ces archives) : par exemple `Licences des composants/libheif-js 1.23.5/`, sur le support où le cabinet garde déjà la copie des
fichiers des dossiers, avec une seconde copie ailleurs. À côté des archives, une courte fiche texte : la date du téléchargement,
l'adresse et l'empreinte de chaque fichier, et la version servie par l'application ce jour-là.

À garder aussi longtemps que l'application sert cette version, et, par prudence, au moins trois ans après (la durée de l'offre
écrite de la GPL-3.0, § 6 b) — durée à confirmer par le juriste (§ 4). À chaque montée de version de libheif-js
(`COMPOSANTS.txt` change avec elle), le même geste se refait pour la version neuve, sans jeter l'ancienne.

## 4. Les points laissés à la relecture d'un juriste

1. **L'accès à la source.** L'application renvoie aux dépôts des auteurs (GitHub, npm) et le cabinet garde sa copie. La LGPL-3.0
   (§ 4 d et e, qui renvoient à la GPL-3.0, § 6) suffit-elle d'un renvoi aux sources d'un tiers, ou l'application doit-elle les
   servir elle-même (§ 6 d : « on a different server … that supports equivalent copying facilities ») ? Combien de temps les
   garder ?
2. **La « source correspondante ».** Le binaire WebAssembly est compilé par libheif-emscripten à partir de libheif et de
   libde265, avec Emscripten. Les archives n° 2 à n° 6 forment-elles la source correspondante complète (scripts de
   construction compris), ou faut-il aussi la version exacte d'Emscripten et de ses outils ?
3. **L'œuvre combinée.** Le fichier est servi tel quel, séparé, chargé par un import dynamique et remplaçable par une autre
   version qui offre la même interface (LGPL-3.0, § 4 d 1). Ce mode de liaison remplit-il la condition, pour une application web
   dont le reste du code n'est pas publié sous la LGPL ? Faut-il donner aussi le moyen de remplacer le fichier (§ 4 d et e) ?
4. **Les notices d'exceljs.** L'application importe exceljs 4.4.0 (MIT), dont la version navigateur (`dist/exceljs.min.js`)
   embarque elle-même d'autres bibliothèques. `/licences/DEPENDANCES.md` (écrit à chaque construction par Vite, `build.license`)
   reprend la notice d'exceljs, mais pas celles de ce qu'il a empaqueté : faut-il les reprendre, et lesquelles ?
5. **Les sept polices non reprises.** Les polices qu'un cabinet peut choisir pour sa charte (`src/lib/polices.ts`) — IBM Plex
   Sans, Lato, Merriweather, Nunito Sans, Roboto, Source Sans 3 et Work Sans, paquets `@fontsource` 5.3.0, déclarés sous
   l'OFL-1.1 — sont servies par l'application, mais chargées par un import de feuille de style que `build.license` ne voit pas :
   leurs notices ne sont pas dans `DEPENDANCES.md` (Inter et Manrope, chargées au démarrage, y sont). L'OFL-1.1 demande que
   chaque copie de la police porte sa mention de droit d'auteur et la licence : faut-il les ajouter sous `public/licences/` ?
6. **La double licence de jszip** (« MIT OR GPL-3.0-or-later ») : l'application la prend sous la MIT, dont la notice est dans
   `DEPENDANCES.md`. Le choix suffit-il à être écrit ainsi ?
7. **La garantie et la responsabilité.** La page dit que le composant est distribué sans garantie, dans les termes de sa licence
   (GPL-3.0, §§ 15 et 16). Les conditions d'utilisation de l'application doivent-elles le reprendre ?

Le juriste reçoit, pour sa relecture : ce document, `public/licences/COMPOSANTS.txt`, la page « Licences des composants » de
l'application, et `DEPENDANCES.md` tel que servi.
