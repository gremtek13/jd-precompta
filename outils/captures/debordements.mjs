// Ce qui DÉBORDE du panneau central, onglet par onglet — la vérification à rejouer quand un écran
// change ou quand le panneau de droite gagne un contenu. Ouvert, ce panneau rétrécit le panneau central
// (moins de 700 pixels de contenu à 1 440) : une rangée de boutons ou de champs qui ne passe pas à la
// ligne déborde alors, et son dernier élément disparaît sous le volet sans que rien ne casse ailleurs.
//
//   npx vite --config outils/captures/vite.config.ts        # sert l'application (voir vitrine.mjs) ; deux visites mesurent un
//                                                           # écran derrière son drapeau baissé : servir avec
//                                                           # BANC_DRAPEAUX=SAISIES_2035_EXPORTEES,DU_CONTRE_PAYE_PREVU, sinon
//                                                           # les trois `cloture/saisies-*`, `noemie/du-contre-paye` et
//                                                           # `client/ma-banque-du-contre-paye` se disent « non jouée »,
//                                                           # hors du total
//   node outils/captures/debordements.mjs [largeur] [sans]  # « sans » : panneau de droite fermé
//                                                           # sans « sans », il ne s'ouvre qu'à partir de 1 280 px : dessous il
//                                                           # se superpose et ne rétrécit rien (le total le dit), et sur
//                                                           # téléphone le bouton « Assistant » n'existe pas
//   node outils/captures/debordements.mjs 1440 ouvert barre=200 panneau=760
//                                                           # les volets à une largeur choisie (lib/largeurVolets.ts) :
//                                                           # retenue comme le navigateur la retient, puis bornée par la coque
//   node outils/captures/debordements.mjs 390               # téléphone : la barre du bas (`position: fixed`) n'est pas posée
//                                                           # dans le panneau, elle n'est donc pas mesurée contre lui
//   node outils/captures/debordements.mjs 390 client         # le CLIENT « Mes ventes » (espace client, étape P4a) : le compte du
//   node outils/captures/debordements.mjs 390 client-banque  # banc rattaché à l'atelier (d7) avec la case « Ventes » — et « Banque »
//                                                           # pour la seconde passe —, ses factures et leurs fenêtres, et la barre
//                                                           # du bas du téléphone, dont les entrées doivent tenir (cinq avec « Mes ventes »)
//   node outils/captures/debordements.mjs 390 client-caisse  # « Ma caisse » (ligne 26.6, étape C12a) : le compte rattaché au cabinet
//                                                           # infirmier (d1) avec « Caisse » (et « Ventes » et « Banque » : la barre
//                                                           # du bas à sept entrées), son accueil, sa caisse, sa correction, un refus
//   node outils/captures/debordements.mjs 390 client-documents  # « Mes documents », « Mes demandes », « Mes achats », « Mes notes de frais » et
//                                                           # « Mes lettres de mission » (étapes B3a, B5, B8, LM6) : le compte rattaché au cabinet infirmier
//                                                           # avec les cases « Documents », « Achats » et « Notes de frais » (levier `banc-client-documents`),
//                                                           # dix entrées de navigation, dont cinq que la barre du bas du téléphone ne porte pas (index.css)
//   node outils/captures/debordements.mjs 1440 cabinet-neuf  # le premier jour d'un autre cabinet (levier `banc-cabinet-neuf`) : le socle
//                                                           # seul, le chef seul, aucun dossier, puis un dossier neuf vide, onglet par
//                                                           # onglet, et l'adresse directe d'un onglet fermé (`VISITES_CABINET_NEUF`)
//   CAPTURES=<dossier> node outils/captures/debordements.mjs …  # une image par visite jouée, à regarder
//   BANC_PORT=5200 node outils/captures/debordements.mjs …  # le banc servi sur un autre port (vite.config.ts le lit aussi)
//   Les mesures elles-mêmes vivent dans mesures.mjs, que gestes.mjs reprend après chaque geste qui écrit.
//   Les visites `factures/*` ouvrent chacune une fenêtre superposée et la mesurent contre sa carte (`fenetre`), dont celles
//   d'une facture de REDEVABLE jamais transmise (dossier d7) : son aperçu, qui imprime le numéro de TVA de l'émetteur, et sa
//   fenêtre de transmission, la seule à offrir à la fois « Envoyer par Super PDP » et « Déposer sur… ».
//
// Un élément compte s'il dépasse le bord droit du panneau central SANS être dans un conteneur qui
// défile (un tableau dans .table-scroll a le droit d'être plus large que l'écran : il défile). Seul le
// plus haut élément en faute est cité, ses descendants débordant forcément avec lui.
//
// LE BORD DU PANNEAU NE SUFFISAIT PAS (05/10/2026). Deux défauts de la Vue d'ensemble, volet ouvert à
// 1 280 pixels, restaient DANS le panneau et lui échappaient donc : une tuile chiffrée plus large que sa
// case de la grille, qui passait sous sa voisine, et le bouton d'une ligne de check sorti de sa carte,
// le libellé réduit à un mot par ligne. Deux règles de plus : un élément ne sort pas de sa carte
// (`.card`, `.kpi`, `.widget`, `.cockpit`) ni de sa case de grille (`.bento > *`) ; et un texte ne sort
// pas de sa boîte — un mot plus large que sa colonne déborde sans que la boîte bouge.
//
// UN MOT COUPÉ AU MILIEU NE DÉBORDAIT PAS (08/10/2026). Le bloc téléphone de index.css (`@media (max-width: 720px)`) donnait à
// TOUT tableau `table-layout: fixed` et à toute cellule `word-break: break-word` : des colonnes à parts égales, que les
// `.table-scroll` ne faisaient jamais défiler — rien ne dépassait —, et une colonne écrasée coupait ses mots n'importe où :
// « rembourseme / nts », « 15 000,0 / 0 € », « 202 / 6 ». Le banc ne le voyait pas : un mot qui se coupe reste dans sa boîte,
// et c'est la boîte que les trois règles mesurent. Mesuré à 390 pixels sur les 72 visites : 1 049 morceaux de 2 à 24 caractères
// coupés, dans 28 tableaux, dont 244 montants (77 coupés dans le nombre) et 288 années ; à 720 pixels, 73, dans cinq tableaux
// de six à huit colonnes ; à 1 024, 1 280 et 1 440, aucun. Quatrième règle : un MORCEAU — une suite de caractères sans espace
// ordinaire, recoupée après un trait d'union ou un tiret, et après une barre oblique sauf entre deux chiffres (« 10/09/2026 »
// n'offre aucune coupure au navigateur) — dont les rectangles tombent sur plus d'une ligne est une faute, citée avec une barre
// verticale à l'endroit de la coupure. Les espaces insécables restent DANS le morceau : un montant en est un seul. Au-delà de 24
// caractères (adresse électronique, IBAN, référence longue), couper est admis. Elle ne s'arrête pas aux conteneurs qui défilent :
// c'est dans un `.table-scroll` que les mots se coupaient.
//
// LES BOUTONS D'UNE FENÊTRE SUPERPOSÉE (14/10/2026, ligne 34.93). Cinquième règle. Sur téléphone, la barre du bas (`.sidebar nav` chez
// le client, `.nav-groupes` au cabinet : `position: fixed; z-index: 40`) passait pour recouvrir la dernière rangée de boutons des
// fenêtres (voile `position: fixed; z-index: 50`, carte à 90–92 % de la hauteur) : sur les captures d'A2a et d'A6b1, cette rangée est
// coupée au bord de la carte, juste au-dessus de la barre. Mesuré, la carte la coupe (elle défile en interne), la barre ne la
// recouvre pas : aucun ancêtre d'un voile ne crée de contexte d'empilement (la barre du client est confinée dans `.sidebar`, `sticky;
// z-index: 10` ; celle du cabinet est à 40 dans la racine), et le voile est au-dessus des deux — 0 bouton recouvert sur 162 sondés au
// cabinet et sur 80 chez le client, à toutes les passes du banc (de 390 à 1 440 px, volets et passe du client comprise). La mesure
// reste : la carte de la fenêtre ouverte (celle de la visite, `fenetre`, sinon `[aria-modal="true"]` ; celle du dessus s'il y en a
// plusieurs) est défilée de bout en bout, chaque bouton et chaque lien visible est sondé au centre et au milieu de ses quatre bords
// (`elementFromPoint`), et un bouton qu'aucune position ne dégage — par la barre du bas, ou par tout élément qui n'est ni lui, ni son
// descendant, ni son ancêtre — est une faute, comptée avec les débordements (le banc échoue). Éprouvée par un défaut planté, les
// barres du bas posées AU-DESSUS des fenêtres : à 390 px, 20 boutons recouverts au cabinet et 10 chez le client ; à 720 px, 17 et 12.
// Une ligne de plus dit le compte avant le total.
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import {
  BASE_DU_BANC, SECTION_LIBRE, contrePassationFaite, contrePassationOuverte, contrePassationRetiree, ecritureLibrePassee, ecritureLibreRetiree, ecrituresFigeesOuvertes, ecrituresLibresSemees,
  ensembleDeLExerciceClos, exportOuvert, panneauFerme, pieceCiteeFigeeOuverte, reglagesEnregistres, saisieLibreRemplie,
} from './ecrituresLibres.mjs'
import { mesurerLesBoutons, mesurerLesDebordements } from './mesures.mjs'
import { boutonOuGeste, ouvrirLeMenuDeLigne } from './menuDeLigne.mjs'
import { RELEVES_D_AOUT_EN_OFX, RELEVES_OFX } from './relevesOfx.mjs'
import { attendreLEtat } from './attente.mjs'
import { PDFDocument, StandardFonts } from 'pdf-lib'

// LA CAISSE (ligne 26.6, étape C4) : `CAISSE=1` joue l'onglet Caisse et la fiche de son versement d'espèces, le drapeau
// `CAISSE_EXPORTEE` (src/lib/caisse.ts) levé dans la copie de travail le temps du banc — jamais commité. Baissé, l'adresse
// /caisse retombe sur la Vue d'ensemble : ces visites ne se jouent donc pas, et le total d'hier est inchangé.
const CAISSE = process.env.CAISSE === '1'
const ONGLETS = [
  'checklist', 'documents', 'pieces', 'factures', 'banque', 'ecritures', 'statistiques', 'bilan', 'revision', 'tva', 'immobilisations',
  'cotisations', 'cloture', 'estimation', 'financement', 'supplements', 'packs', 'informations', 'virements', 'acces',
  ...(CAISSE ? ['caisse'] : []),
]
// Les onglets qu'un dossier tenu en ENGAGEMENT (d8) rend autrement : le réglage du modèle et le
// brouillon en 401/411, la Clôture sans 2035, les factures sans règlement de la Checklist et de Banque,
// le chiffre d'affaires facturé de l'Estimation, les comptes de tiers de la Balance des comptes, et le Bilan d'une
// société, dont l'exercice en cours attend la validation du précédent.
const ONGLETS_ENGAGEMENT = ['ecritures', 'cloture', 'checklist', 'banque', 'estimation', 'statistiques', 'bilan']
// Les fenêtres de facturation (formulaire, aperçu, transmission) sont SUPERPOSÉES : leur voile est un `div` en
// `position: fixed`, posé par un style en ligne, et leur carte son seul enfant. Aucune classe ne les désigne — celle de la
// plateforme du client en porte une, `.plateforme-client` —, mais sur l'onglet Factures aucun autre élément n'est ainsi posé.
// L'APERÇU fait exception (08/10/2026) : sa mise en page est une classe, `.facture-apercu-voile`, pour que l'impression puisse
// la défaire — un style en ligne l'emporterait sur `@media print` ; le voile est donc désigné des deux manières. `:is()` en
// fait un seul sélecteur, que `FENETRE_FACTURE` et le `${fenetre} *` de la mesure prolongent sans changer de sens.
const VOILE_FACTURE = ':is(div[style*="position: fixed"], .facture-apercu-voile)'
const FENETRE_FACTURE = `${VOILE_FACTURE} > .card`
// Les fenêtres d'ARTICLE (espace client, étape A2b : le choix, la saisie, les deux confirmations) se posent PAR-DESSUS celle de la
// facture, qu'elles ne remplacent pas : seules elles portent un rôle (`dialog`, `alertdialog`), ce qui les désigne sans désigner
// la carte du formulaire, que `FENETRE_FACTURE` prend en premier.
// Depuis le 02/12/2026, les fenêtres de la vente (la facture, son aperçu, son avoir, ses encaissements, l'e-mail) portent aussi le
// rôle `dialog`, sous un titre `fenetre-vente-…` (lib/focusApresGeste.ts) : elles s'écartent d'ici, la carte d'un article restant la
// seule désignée. Le même jour, les fenêtres du cabinet (Super PDP, la plateforme du client, la transmission, la confirmation d'une
// suppression, l'import, la catégorisation, l'ajout de documents, Financement et Suppléments) les ont suivies, sous un titre
// `fenetre-…` : toutes s'écartent par ce préfixe — la situation intermédiaire sous ses confirmations, comme la facture.
const FENETRE_ARTICLE = 'div[style*="position: fixed"] > .card:is([role="dialog"], [role="alertdialog"]):not([aria-labelledby^="fenetre-"])'
// La fenêtre du plan de trésorerie (Financement) : un voile `position: fixed` et sa carte (un dialogue depuis le 02/12/2026).
const FENETRE_ARTICLE_OU_PLAN = 'div[style*="position: fixed"] > .card'
// LA SECTION « ÉCRITURES DE L'EXPERT-COMPTABLE » (EL5), sur le cabinet infirmier : vide, une saisie équilibrée (la pièce citée
// choisie), un déséquilibre refusé avant le clic, l'écriture passée relue dans la liste, son retrait (voir ecrituresLibres.mjs).
const VISITES_DES_ECRITURES_LIBRES = [
  {
    dossier: 'd1', onglet: 'ecritures', nom: 'ecritures-libres/vide',
    apres: async (page) => {
      const section = SECTION_LIBRE(page)
      await section.getByText(/^Aucune écriture libre dans l’exercice/).waitFor({ timeout: 10000 })
      await section.scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd1', onglet: 'ecritures', nom: 'ecritures-libres/saisie',
    apres: async (page) => {
      const section = await saisieLibreRemplie(page)
      await section.getByText(/: équilibrée\.$/).waitFor({ timeout: 10000 })
      await section.getByRole('button', { name: 'Passer l’écriture', exact: true }).scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd1', onglet: 'ecritures', nom: 'ecritures-libres/desequilibre',
    apres: async (page) => {
      const section = await saisieLibreRemplie(page, { desequilibre: true, piece: false })
      await section.getByText(/^L’écriture n’est pas équilibrée/).waitFor({ timeout: 10000 })
      await section.getByRole('button', { name: 'Passer l’écriture', exact: true }).scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd1', onglet: 'ecritures', nom: 'ecritures-libres/passee',
    apres: async (page) => {
      const section = await ecritureLibrePassee(page)
      await section.getByText(/^Pièce citée : 05\/09\/2026 — Énergie Services/).scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd1', onglet: 'ecritures', nom: 'ecritures-libres/retiree',
    apres: async (page) => { await (await ecritureLibreRetiree(page)).scrollIntoViewIfNeeded() },
  },
  // EL6 : deux écritures libres passées (le 108000 et le 486000, l'une avec son extourne ; `ecrituresLibresSemees`), puis leur
  // marque sous le libellé d'un compte de la Balance, au bout de sa ligne dans le détail du Bilan, le fait de la preuve d'un compte
  // de la Révision et la référence de son détail ; enfin le travail « écritures libres » du programme de l'Ensemble, sur l'exercice
  // 2025 terminé de la société (d8, `ensembleDeLExerciceClos`).
  {
    dossier: 'd1', onglet: 'ecritures', nom: 'ecritures-libres/semees',
    apres: async (page) => { await ecrituresLibresSemees(page); await SECTION_LIBRE(page).scrollIntoViewIfNeeded() },
  },
  {
    dossier: 'd1', onglet: 'statistiques', nom: 'ecritures-libres/balance',
    apres: async (page) => {
      await page.getByText(/^dont écriture libre n° EL2026-0002/).first().waitFor({ timeout: 10000 })
      await page.getByText(/^dont écriture libre n° EL2026-0001/).first().scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd1', onglet: 'bilan', nom: 'ecritures-libres/bilan',
    apres: async (page) => {
      await page.getByText('Détail par compte', { exact: true }).click()
      await page.getByText(/dont écriture libre n° EL2026-0002/).first().scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd1', onglet: 'revision', nom: 'ecritures-libres/revision-preuve',
    apres: async (page) => {
      await page.getByRole('button', { name: 'Ouvrir le compte 108000', exact: true }).click()
      await page.getByText(/^1 écriture libre de l’expert-comptable porte/).first().scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd1', onglet: 'revision', nom: 'ecritures-libres/revision-detail',
    apres: async (page) => {
      await panneauFerme(page)
      await page.getByRole('button', { name: 'Ouvrir le compte 486000', exact: true }).click()
      await page.getByText(/^Le détail \(/).first().click()
      await page.getByText(/État des écritures libres 2026, n° EL2026-0002/).first().scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd8', onglet: 'revision', nom: 'ecritures-libres/revision-ensemble',
    apres: async (page) => { await ensembleDeLExerciceClos(page) },
  },
  // EL7 : la contre-passation d'une écriture libre figée, sur l'exercice 2025 validé de la kinésithérapeute (d9, le levier
  // `banc-ecritures-figees` ; voir ecrituresLibres.mjs) — la liste, « Contre-passer » sur l'une et le refus de l'extournée dit avant le
  // clic ; le formulaire, le motif manquant refusé ; une date dans l'exercice validé refusée ; la contre-passation faite, sa mention
  // sous l'écriture d'origine ; puis l'écriture neuve de 2026 qui la cite, et son « Retirer ».
  {
    dossier: 'd9', onglet: 'ecritures', nom: 'ecritures-libres/figees',
    apres: async (page) => { await (await ecrituresFigeesOuvertes(page)).getByText(/^Une écriture extournée au 1er janvier suivant ne se contre-passe pas/).scrollIntoViewIfNeeded() },
  },
  {
    dossier: 'd9', onglet: 'ecritures', nom: 'ecritures-libres/contre-passer',
    apres: async (page) => { await (await contrePassationOuverte(page)).getByText(/^Le motif de l’écriture tient/).scrollIntoViewIfNeeded() },
  },
  {
    dossier: 'd9', onglet: 'ecritures', nom: 'ecritures-libres/contre-passer-date-figee',
    apres: async (page) => {
      const formulaire = await contrePassationOuverte(page, { date: '2025-12-31', motif: 'Comptée deux fois' })
      await formulaire.getByText(/^Cette date est dans un exercice validé/).scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd9', onglet: 'ecritures', nom: 'ecritures-libres/contre-passee',
    apres: async (page) => { await (await contrePassationFaite(page)).getByText(/^Contre-passée par EL2026-0001/).scrollIntoViewIfNeeded() },
  },
  {
    dossier: 'd9', onglet: 'ecritures', nom: 'ecritures-libres/contre-passation-2026',
    apres: async (page) => {
      await contrePassationFaite(page)
      await (await ecrituresFigeesOuvertes(page, '2026')).getByText(/^Contre-passe EL2025-0001/).scrollIntoViewIfNeeded()
    },
  },
  // Le retrait de la contre-passation encore ouverte (2026), EL2025-0001 de nouveau offerte à « Contre-passer » ; puis la fiche de la
  // pièce que cite EL2025-0002, figée : la phrase « sa citation ne se retire plus », mesurée dans le corps de la fiche (26/11/2026).
  {
    dossier: 'd9', onglet: 'ecritures', nom: 'ecritures-libres/contre-passation-retiree',
    apres: async (page) => { await (await contrePassationRetiree(page)).getByRole('button', { name: 'Contre-passer', exact: true }).first().scrollIntoViewIfNeeded() },
  },
  {
    dossier: 'd9', onglet: 'pieces', nom: 'ecritures-libres/piece-citee-figee', fenetre: '.fiche-piece-corps',
    apres: async (page) => { await (await pieceCiteeFigeeOuverte(page)).scrollIntoViewIfNeeded() },
  },
]

// LES RÉGLAGES DE L'EXPORT VERS UN LOGICIEL COMPTABLE (EXP-Q4 (A)), à côté du FEC de l'onglet Écritures du cabinet infirmier (d1 ;
// voir ecrituresLibres.mjs) : la lecture lente (« Lecture… »), tout « à saisir » et l'export refusé qui nomme ce qui manque, les
// réglages enregistrés, l'export rouvert prérempli, puis la lecture refusée, qui ne préremplit ni n'enregistre rien. Dans cet ordre :
// la table du faux garde d'une visite à l'autre ce qui a été enregistré.
const VISITES_DE_L_EXPORT = [
  {
    dossier: 'd1', onglet: 'ecritures', nom: 'export-logiciel/lecture',
    apres: async (page) => { await (await exportOuvert(page, 'lente')).getByText(/^Lecture des réglages/).scrollIntoViewIfNeeded() },
  },
  {
    dossier: 'd1', onglet: 'ecritures', nom: 'export-logiciel/a-saisir',
    apres: async (page) => { await (await exportOuvert(page)).getByText('Rien ne peut partir :', { exact: true }).scrollIntoViewIfNeeded() },
  },
  {
    dossier: 'd1', onglet: 'ecritures', nom: 'export-logiciel/enregistre',
    apres: async (page) => { await (await reglagesEnregistres(page)).getByText(/^Réglages enregistrés/).scrollIntoViewIfNeeded() },
  },
  {
    dossier: 'd1', onglet: 'ecritures', nom: 'export-logiciel/prerempli',
    apres: async (page) => { await (await exportOuvert(page)).getByText(/^Les réglages gardés pour ce dossier/).scrollIntoViewIfNeeded() },
  },
  {
    dossier: 'd1', onglet: 'ecritures', nom: 'export-logiciel/illisibles',
    apres: async (page) => {
      await (await exportOuvert(page, 'refusee')).getByText(/n’ont pas pu être lus/).scrollIntoViewIfNeeded()
      // Le levier retiré : il ne joue que sur cette lecture, et la mesure suit.
      await page.evaluate(() => localStorage.removeItem('banc-reglages-export'))
    },
  },
]

// LES ÉCRANS OUVERTS DEPUIS LE 13/11/2026 (27/11/2026) : deux comptes bancaires (MCB1 à MCB7), les paiements de l'assurance maladie et
// le facturé (NOE4, NOE5b, BOR4, BOR5), la page des modules des cabinets (OPT4), « Avant de valider l'exercice » (Révision). Deux leviers
// du faux Supabase (fauxSupabase.ts, lus à chaque appel) donnent ce que le dossier d'avant n'a pas : `banc-comptes` (un compte principal et
// un compte d'épargne, les mouvements et les relevés partagés entre eux) et `banc-super` (le compte du banc est super-administrateur).
// Un levier se pose, la page se recharge pour le lire, puis il se RETIRE : la visite suivante est celle d'un seul compte, comme hier.
const avecLevier = async (page, cle, valeur) => {
  await page.evaluate(([c, v]) => localStorage.setItem(c, v), [cle, valeur])
  await page.reload()
  await attendreLEtat(page)
}
const sansLevier = (page, cle) => page.evaluate((c) => localStorage.removeItem(c), cle)
const sansPanneau = async (page) => {
  const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
  if (await fermer.count()) await fermer.first().click()
}
// LES TROIS CASES DE L'ACCÈS ET CE QU'ELLES OUVRENT, CÔTÉ CABINET (étapes B1, B3a, B5, B8, juin à décembre 2026, en production le
// 03/12/2026) : les deux sections de l'onglet Documents administratifs — « Documents mis à disposition » (une liasse lue par deux
// accès, une attestation au titre et au nom de fichier longs, des comptes retirés) et « Demandes au client » (une ouverte et
// relancée, une en retard, une répondue, une close) —, la section « Ce que le client en dit » de la fiche d'un achat (son échéance,
// les déclarations de paiement), « Notes de frais du client » (un brouillon, une soumise, une approuvée, une refusée), et l'onglet
// Accès aux HUIT cases. Mesurées contre le panneau central ; placées avant les visites de l'e-reporting, qui posent l'horloge.
const VISITES_DES_TROIS_CASES = [
  {
    dossier: 'd1', onglet: 'documents', nom: 'documents/mis-a-disposition',
    apres: async (page) => {
      const titre = page.getByRole('heading', { name: 'Documents mis à disposition' })
      await titre.waitFor({ timeout: 10000 })
      await page.getByText('Liasse fiscale 2025').first().waitFor({ timeout: 10000 })
      await titre.scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd1', onglet: 'documents', nom: 'documents/demandes-au-client',
    apres: async (page) => {
      const titre = page.getByRole('heading', { name: 'Demandes au client' })
      await titre.waitFor({ timeout: 10000 })
      await page.getByText(/Relevé de la carte professionnelle/).first().waitFor({ timeout: 10000 })
      await titre.scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd1', onglet: 'pieces', nom: 'achats/fiche-d-un-achat',
    apres: async (page) => {
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      await page.getByRole('cell', { name: 'Énergie Services' }).first().click()
      const section = page.getByText('Ce que le client en dit', { exact: true })
      await section.waitFor({ timeout: 10000 })
      await section.scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd1', onglet: 'pieces', nom: 'frais/notes-de-frais-du-client',
    apres: async (page) => {
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      const titre = page.getByRole('heading', { name: 'Notes de frais du client' })
      await titre.waitFor({ timeout: 10000 })
      await titre.scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd1', onglet: 'acces', nom: 'acces/huit-cases',
    apres: async (page) => {
      // Les phrases de ce que chaque case ouvre sont repliées sous un titre : on le déplie, c'est le pire cas de la mesure.
      await page.locator('.ce-que-ouvrent-les-cases > summary').click()
      const phrase = page.locator('#ce-que-dit-la-case-achats')
      await phrase.waitFor({ timeout: 10000 })
      await phrase.scrollIntoViewIfNeeded()
    },
  },
  // KM2027-Q1 (la n° 60, en production, `BAREME_DU_DERNIER_MILLESIME_PREVU` levé : servie nue) : une note de
  // kilomètres du 10/01/2027 soumise au barème de 2026, que le levier `banc-notes-2027` ajoute au cabinet infirmier (lu au chargement
  // du faux : la page se recharge, puis le levier se retire — le banc d'origine revient au prochain chargement).
  {
    dossier: 'd1', onglet: 'pieces', nom: 'frais/note-au-dernier-bareme',
    apres: async (page) => {
      await page.evaluate(() => localStorage.setItem('banc-notes-2027', '1'))
      await page.reload()
      await page.evaluate(() => localStorage.removeItem('banc-notes-2027'))
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      const ligne = page.getByText(/au barème de 2026 \(celui de 2027 n’était pas encore dans l’application\)/)
      await ligne.waitFor({ timeout: 10000 })
      await ligne.scrollIntoViewIfNeeded()
    },
  },
]

// LA RELANCE PAR E-MAIL D'UNE DEMANDE ET LE DÉPART D'UN CLIENT (B3b et INAL5, en production le 04/12/2026, 290 et 291). La
// fenêtre « Relancer par e-mail » d'une demande du cabinet infirmier (d1), dont les DEUX accès portent une adresse : le choix
// de l'accès, vide puis fait, mesurés contre la carte. Puis la carte « Le départ du client » de l'onglet Informations : le
// cabinet infirmier, sans exercice validé (aucune voie possible, ses refus dits) ; la kinésithérapeute (d9), son exercice 2025
// validé, sans paquet téléchargé (la suppression retenue), puis sous le levier `banc-depart` du faux (fauxSupabase.ts,
// `departDuBanc`) : `remis` (la suppression offerte, et sa confirmation, qui nomme le paquet téléchargé) et `conserve` (la
// conservation posée jusqu'au 31/12/2035). Le levier se pose, la page se recharge, puis il se RETIRE. La confirmation de la
// suppression vient en DERNIER : restée ouverte sur la même route, son voile intercepterait le bouton « Assistant » de la visite
// suivante, avant tout `apres` ; l'e-reporting, qui suit, change d'onglet. Avant l'e-reporting.
const FENETRE_SUPPRESSION = '[aria-labelledby="fenetre-confirmation-suppression"]'
const FENETRE_DU_DEPART = '[aria-labelledby="fenetre-depart-du-client"]'
const carteDuDepart = async (page, texte) => {
  const carte = page.getByTestId('depart-du-client')
  await carte.getByText(texte).first().waitFor({ timeout: 10000 })
  await carte.scrollIntoViewIfNeeded()
}
const VISITES_DU_DEPART_ET_DE_LA_RELANCE = [
  {
    dossier: 'd1', onglet: 'documents', nom: 'demandes/relance-par-email', fenetre: FENETRE_ARTICLE,
    apres: async (page) => {
      await page.getByRole('heading', { name: 'Demandes au client' }).waitFor({ timeout: 10000 })
      await page.getByRole('button', { name: 'Relancer par e-mail', exact: true }).first().click()
      await page.locator(FENETRE_ARTICLE).getByText('Choisissez l’accès à qui l’e-mail part.').first().waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd1', onglet: 'documents', nom: 'demandes/relance-par-email-choisie', fenetre: FENETRE_ARTICLE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('heading', { name: 'Demandes au client' }).waitFor({ timeout: 10000 })
      await page.getByRole('button', { name: 'Relancer par e-mail', exact: true }).first().click()
      const fenetre = page.locator(FENETRE_ARTICLE)
      await fenetre.getByLabel('Accès à relancer').selectOption({ label: 'secretariat.cabinet-moreau@exemple.fr' })
      await fenetre.getByText(/L’e-mail part à secretariat\.cabinet-moreau@exemple\.fr/).waitFor({ timeout: 10000 })
    },
  },
  // Le bouton du paquet d'archive d'un exercice validé (INAL3a), dans la rangée d'exports de l'onglet Écritures de d9, exercice 2025 :
  // mesuré avec ses voisins, sans le cliquer (le geste `gestes/paquet-d-archive` de gestes.mjs le joue).
  {
    dossier: 'd9', onglet: 'ecritures', nom: 'depart/bouton-du-paquet-d-archive',
    apres: async (page) => {
      await exercice('2025')(page)
      const bouton = page.getByRole('button', { name: 'Paquet d’archive 2025', exact: true })
      await bouton.waitFor({ timeout: 15000 })
      await bouton.scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd9', onglet: 'informations', nom: 'depart/paquet-manquant',
    apres: (page) => carteDuDepart(page, /Il manque le paquet de l’exercice 2025/),
  },
  // La fenêtre de la conservation (04/12/2026, à la place de `window.confirm`) : ouverte et mesurée, sans rien écrire. La visite
  // suivante passe au cabinet infirmier (d1) : la fenêtre, tenue pour le dossier qui l'a ouverte, ne s'y montre pas, et son voile
  // n'intercepte pas le bouton « Assistant ».
  {
    dossier: 'd9', onglet: 'informations', nom: 'depart/confirmer-la-conservation', fenetre: FENETRE_DU_DEPART,
    apres: async (page) => {
      await sansPanneau(page)
      await carteDuDepart(page, /Il manque le paquet de l’exercice 2025/)
      await page.getByTestId('depart-du-client').getByRole('button', { name: 'Conserver le dossier dix ans', exact: true }).click()
      await page.locator(FENETRE_DU_DEPART).getByText(/ne se supprimera pas avant cette date/).waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd1', onglet: 'informations', nom: 'depart/sans-exercice-valide',
    apres: async (page) => { await fermerLesFenetres(page); await carteDuDepart(page, /aucun exercice n’est validé/) },
  },
  {
    dossier: 'd9', onglet: 'informations', nom: 'depart/paquets-remis',
    apres: async (page) => {
      await avecLevier(page, 'banc-depart', 'remis')
      await carteDuDepart(page, /Tous les paquets sont téléchargés/)
      await page.getByRole('button', { name: 'Supprimer ce dossier définitivement', exact: true }).waitFor({ timeout: 10000 })
      await sansLevier(page, 'banc-depart')
    },
  },
  {
    dossier: 'd9', onglet: 'informations', nom: 'depart/conserve',
    apres: async (page) => {
      await avecLevier(page, 'banc-depart', 'conserve')
      await carteDuDepart(page, /Le dossier est conservé jusqu’au 31\/12\/2035/)
      await page.getByText(/Ce dossier est conservé jusqu’au 31\/12\/2035\s:\sil ne se supprime pas avant/).waitFor({ timeout: 10000 })
      await sansLevier(page, 'banc-depart')
    },
  },
  {
    dossier: 'd9', onglet: 'informations', nom: 'depart/confirmer-la-suppression', fenetre: FENETRE_SUPPRESSION,
    apres: async (page) => {
      await avecLevier(page, 'banc-depart', 'remis')
      await sansPanneau(page)
      await page.getByRole('button', { name: 'Supprimer ce dossier définitivement', exact: true }).click()
      await page.locator(FENETRE_SUPPRESSION).getByText(/ont été téléchargés : vérifiez qu’ils ont été remis au client/).waitFor({ timeout: 10000 })
      await sansLevier(page, 'banc-depart')
    },
  },
]

const VISITES_DES_ECRANS_RECENTS = [
  {
    dossier: 'd1', onglet: 'informations', nom: 'comptes/informations',
    apres: async (page) => {
      await avecLevier(page, 'banc-comptes', '1')
      await page.getByText(/^Compte épargne professionnelle \(livret de trésorerie\)$/).first().waitFor({ timeout: 10000 })
      await page.getByRole('heading', { name: 'Comptes bancaires' }).scrollIntoViewIfNeeded()
      await sansLevier(page, 'banc-comptes')
    },
  },
  {
    dossier: 'd1', onglet: 'banque', nom: 'comptes/import-choix',
    apres: async (page) => {
      await avecLevier(page, 'banc-comptes', '1')
      await page.getByLabel('Compte bancaire dont ce relevé est l’extrait').waitFor({ timeout: 10000 })
      await page.getByLabel('Compte bancaire dont ce relevé est l’extrait').scrollIntoViewIfNeeded()
      await sansLevier(page, 'banc-comptes')
    },
  },
  {
    dossier: 'd1', onglet: 'banque', nom: 'noemie/paiements',
    apres: async (page) => {
      await page.getByRole('heading', { name: 'Paiements de l’assurance maladie' }).scrollIntoViewIfNeeded()
      await page.getByText('Les paiements importés').waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd1', onglet: 'banque', nom: 'noemie/facture',
    apres: async (page) => {
      await page.getByRole('heading', { name: 'Facturé à l’assurance maladie' }).scrollIntoViewIfNeeded()
      await page.getByText('Le facturé importé').waitFor({ timeout: 10000 })
    },
  },
  // Derrière `DU_CONTRE_PAYE_PREVU`, baissé jusqu'à un premier import réel (DU-Q1) : jouée sous `BANC_DRAPEAUX=DU_CONTRE_PAYE_PREVU`,
  // sinon « non jouée (drapeau baissé) », hors du total, comme `client/ma-banque-du-contre-paye` — elle se comptait jusqu'au
  // 04/12/2026 comme une faute de la visite, l'écart « connu » de chaque passe cabinet, sans rien qui déborde.
  {
    dossier: 'd1', onglet: 'banque', nom: 'noemie/du-contre-paye', drapeau: 'DU_CONTRE_PAYE_PREVU',
    apres: async (page) => {
      const titre = page.getByRole('heading', { name: /assurance maladie doit/ })
      await titre.waitFor({ timeout: 10000 })
      await titre.scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd1', onglet: 'banque', nom: 'noemie/fiche-credit-associe', fenetre: '.fiche-mouvement-corps',
    apres: async (page) => {
      await sansPanneau(page)
      await page.getByRole('button', { name: 'Tous', exact: true }).click()
      await page.locator('tr.clickable', { hasText: 'VIR CPAM REMBOURSEMENTS AOUT' }).first().click()
      await page.getByText(/Paiement de l’assurance maladie/).first().waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd1', onglet: 'banque', nom: 'noemie/fiche-credit-propose', fenetre: '.fiche-mouvement-corps',
    apres: async (page) => {
      await sansPanneau(page)
      await page.locator('tr.clickable', { hasText: 'VIR CPAM TIERS PAYANT SEPT' }).first().click()
      await page.locator('.fiche-mouvement-corps').waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd1', onglet: 'revision', nom: 'revision/avant-de-valider',
    apres: async (page) => {
      const section = page.getByRole('region', { name: 'Avant de valider l’exercice' })
      await section.waitFor({ timeout: 10000 })
      await section.scrollIntoViewIfNeeded()
    },
  },
  {
    chemin: '#/comptes-master', nom: 'modules/page-des-cabinets', sansAssistant: true,
    apres: async (page) => {
      await avecLevier(page, 'banc-super', '1')
      // Sans le levier, la route n'existait pas à l'arrivée : la page s'est redirigée, on y revient une fois super-administrateur.
      await page.goto(`${BASE}#/comptes-master`)
      const titre = page.getByRole('heading', { name: 'Modules des cabinets' })
      await titre.waitFor({ timeout: 10000 })
      await titre.scrollIntoViewIfNeeded()
      await sansLevier(page, 'banc-super')
    },
  },
  // LES DEUX PURGES DE MINIMISATION (RGPD5-Q1 et Q2) et la carte de la sauvegarde avec son attestation (SAUVQ1-Q1), dans l'onglet
  // Informations du cabinet infirmier (d1, code NAF de la division 86 : les deux sections se montent), puis « À facturer » et les jours
  // facturés après la fin d'une lettre (LM7R-Q2). Les leviers du faux (`banc-purges`, `banc-attestation`, `banc-honoraires`) se posent,
  // la page se recharge, puis se retirent.
  {
    dossier: 'd1', onglet: 'informations', nom: 'purges/comptes',
    apres: async (page) => {
      await page.getByRole('button', { name: 'Purger les empreintes', exact: true }).waitFor({ timeout: 10000 })
      await page.getByRole('button', { name: 'Purger les conversations', exact: true }).scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd1', onglet: 'informations', nom: 'purges/rien-a-purger',
    apres: async (page) => {
      await avecLevier(page, 'banc-purges', 'zero')
      await page.getByTestId('purge-conversations').getByText(/^Aucune conversation/).first().waitFor({ timeout: 10000 })
      await page.getByTestId('purge-conversations').scrollIntoViewIfNeeded()
      await sansLevier(page, 'banc-purges')
    },
  },
  {
    dossier: 'd1', onglet: 'informations', nom: 'purges/illisibles',
    apres: async (page) => {
      await avecLevier(page, 'banc-purges', 'illisible')
      await page.getByTestId('purge-empreintes').getByText(/n’a pas pu être lu/).waitFor({ timeout: 10000 })
      await page.getByTestId('purge-conversations').scrollIntoViewIfNeeded()
      await sansLevier(page, 'banc-purges')
    },
  },
  {
    dossier: 'd1', onglet: 'informations', nom: 'purges/faite',
    apres: async (page) => {
      await page.reload()
      page.once('dialog', (d) => { void d.accept() })
      await page.getByRole('button', { name: 'Purger les conversations', exact: true }).click()
      await page.getByTestId('purge-conversations').getByRole('status').waitFor({ timeout: 10000 })
      await page.getByTestId('purge-conversations').scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd1', onglet: 'informations', nom: 'purges/refusee',
    apres: async (page) => {
      await avecLevier(page, 'banc-purges', 'refus')
      page.once('dialog', (d) => { void d.accept() })
      await page.getByRole('button', { name: 'Purger les empreintes', exact: true }).click()
      await page.getByTestId('purge-empreintes').getByRole('status').waitFor({ timeout: 10000 })
      await page.getByTestId('purge-empreintes').scrollIntoViewIfNeeded()
      await sansLevier(page, 'banc-purges')
    },
  },
  {
    dossier: 'd1', onglet: 'informations', nom: 'sauvegarde/attestee',
    apres: async (page) => {
      await page.getByRole('button', { name: 'Télécharger la sauvegarde', exact: true }).click()
      // Le texte de l'attestation FAITE, jamais le seul repère : une sauvegarde aux liens perdus porte le même repère sous une autre
      // phrase (SAUVQ1-R1), et la visite la prenait pour attestée (02/12/2026).
      await page.getByTestId('attestation-de-la-sauvegarde').getByText(/^Sa date est gardée en base/).waitFor({ timeout: 30000 })
      await page.getByRole('heading', { name: 'Sauvegarde des données' }).scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd1', onglet: 'informations', nom: 'sauvegarde/attestation-refusee',
    apres: async (page) => {
      await avecLevier(page, 'banc-attestation', 'refus')
      await page.getByRole('button', { name: 'Télécharger la sauvegarde', exact: true }).click()
      await page.getByTestId('attestation-de-la-sauvegarde').getByText(/n’a pas pu être gardée en base/).waitFor({ timeout: 30000 })
      await page.getByRole('heading', { name: 'Sauvegarde des données' }).scrollIntoViewIfNeeded()
      await sansLevier(page, 'banc-attestation')
    },
  },
  {
    dossier: 'd1', onglet: 'factures', nom: 'honoraires/jours-apres-la-fin',
    apres: async (page) => {
      await avecLevier(page, 'banc-honoraires', '1')
      await page.getByText(/après la fin de la lettre au 30\/06\/2026/).first().waitFor({ timeout: 10000 })
      await page.getByRole('heading', { name: 'À facturer' }).scrollIntoViewIfNeeded()
      await sansLevier(page, 'banc-honoraires')
    },
  },
  // LA CARTE « PREMIÈRE ANNÉE TENUE » (NEUF3-Q3 (A), `PremiereAnneeTenueCard`, 03/12/2026), sous l'identité du dossier : « non dite » sur
  // le cabinet infirmier (d1), dite sur Marc Petit (d3) ; puis la saisie ouverte, avec le refus de la borne dit avant le clic.
  {
    dossier: 'd1', onglet: 'informations', nom: 'premiere-annee/non-dite',
    apres: async (page) => {
      const titre = page.getByRole('heading', { name: 'Première année tenue' })
      await titre.waitFor({ timeout: 10000 })
      await page.getByText('Non dite', { exact: true }).waitFor({ timeout: 10000 })
      await titre.scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd3', onglet: 'informations', nom: 'premiere-annee/dite',
    apres: async (page) => {
      const titre = page.getByRole('heading', { name: 'Première année tenue' })
      await titre.waitFor({ timeout: 10000 })
      await page.getByText('2026', { exact: true }).first().waitFor({ timeout: 10000 })
      await titre.scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd1', onglet: 'informations', nom: 'premiere-annee/saisie-refusee',
    apres: async (page) => {
      await page.getByRole('button', { name: 'Dire la première année tenue' }).click()
      const champ = page.getByLabel('Première année tenue', { exact: true })
      await champ.fill('1999')
      await page.locator('.error-text').filter({ hasText: /\S/ }).first().waitFor({ timeout: 10000 })
      await champ.scrollIntoViewIfNeeded()
    },
  },
]

// LES ÉCRANS DU LOT 50 (04/12/2026) : l'onglet Écritures regroupé par écriture (en-têtes de bloc, puis un tri par clic qui remet la
// liste à plat), la carte « Texte délimité paramétrable » de l'export vers un logiciel (préréglage, éditeur des colonnes, aperçu), l'export
// par période d'ACD (un mois choisi, les mois non couverts), la Vue d'ensemble (l'avis du seuil du micro-BNC, la recherche des factures
// reçues hors de la plateforme) et la 2035 de Clôture (BT sous BK). Deux leviers du faux Supabase (`banc-micro-bnc`,
// `banc-hors-plateforme`) donnent ce que le cabinet infirmier n'a pas ; un levier se retire à la fin de sa visite.
async function delimiteOuvert(page) {
  const carte = await exportOuvert(page)
  await carte.locator('select').filter({ has: page.locator('option[value="delimite"]') }).first().selectOption('delimite')
  const delimite = EXPORT_LOGICIEL_DELIMITE(page)
  await delimite.getByRole('group', { name: /Les colonnes/ }).or(delimite.getByText(/^Ces réglages ne sont pas mémorisés/)).first().waitFor({ timeout: 10000 })
  return delimite
}
const EXPORT_LOGICIEL_DELIMITE = (page) => page.getByLabel('Export vers un logiciel comptable', { exact: true }).last()
async function prereglageChoisi(page) {
  const carte = await delimiteOuvert(page)
  const liste = carte.locator('label', { hasText: /^Préréglage/ }).locator('select')
  await liste.selectOption({ index: 1 })
  await carte.getByRole('note', { name: 'Le préréglage' }).waitFor({ timeout: 10000 })
  return carte
}
const VISITES_DU_LOT_50 = [
  {
    dossier: 'd1', onglet: 'ecritures', nom: 'lot50/ecritures-regroupees',
    apres: async (page) => {
      await panneauFerme(page)
      const entete = page.locator('tr.entete-d-ecriture').first()
      await entete.waitFor({ timeout: 10000 })
      await entete.scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd1', onglet: 'ecritures', nom: 'lot50/ecritures-tri-a-plat',
    apres: async (page) => {
      await panneauFerme(page)
      await page.locator('tr.entete-d-ecriture').first().waitFor({ timeout: 10000 })
      // Replié en fiches (téléphone), l'en-tête n'est plus à l'écran : le tri passe par « Trier par ».
      const entete = page.locator('thead').getByRole('button', { name: /Montant/ }).first()
      if (await entete.isVisible()) await entete.click()
      else await page.locator('label.tri-replie select').first().selectOption({ label: 'Montant, du plus petit au plus grand' }).catch(async () => { await page.locator('label.tri-replie select').first().selectOption({ index: 3 }) })
      await page.waitForTimeout(300)
      if ((await page.locator('tr.entete-d-ecriture').count()) > 0) throw new Error('un tri choisi devait remettre la liste à plat')
      await page.locator('table.table-empilable-etroite').first().scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd1', onglet: 'ecritures', nom: 'lot50/delimite-prereglage',
    apres: async (page) => { await (await prereglageChoisi(page)).getByRole('note', { name: 'Le préréglage' }).scrollIntoViewIfNeeded() },
  },
  {
    dossier: 'd1', onglet: 'ecritures', nom: 'lot50/delimite-editeur-des-colonnes',
    apres: async (page) => {
      const carte = await prereglageChoisi(page)
      await carte.getByRole('button', { name: 'Monter la colonne 3', exact: true }).click()
      await carte.getByRole('button', { name: 'Descendre la colonne 1', exact: true }).click()
      await carte.getByRole('button', { name: 'Retirer la colonne 2', exact: true }).click()
      const ajout = carte.locator('label', { hasText: /^Ajouter une colonne/ }).locator('select')
      await ajout.selectOption({ index: 1 })
      await carte.getByRole('group', { name: /^Les colonnes/ }).scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd1', onglet: 'ecritures', nom: 'lot50/delimite-refus-sur-comptes-confondus',
    apres: async (page) => {
      const carte = await prereglageChoisi(page)
      await carte.getByLabel(/^Longueur des comptes/).fill('8')
      // Chaque réglage que le préréglage laisse « à choisir » reçoit sa première option, jusqu'à ce que rien ne manque.
      for (let i = 0; i < 12; i += 1) {
        const manque = carte.locator('fieldset', { has: page.locator('legend', { hasText: 'à choisir' }) }).filter({ has: page.locator('input[type="radio"]') })
        if ((await manque.count()) === 0) break
        await manque.first().locator('input[type="radio"]').first().check()
      }
      for (const code of ['AN', 'AC', 'BQ', 'OD']) {
        const champ = carte.getByLabel(`Code du journal ${code} dans le logiciel`, { exact: true })
        if ((await champ.count()) > 0 && (await champ.inputValue()) === '') await champ.fill(code)
      }
      // Sur le cabinet infirmier, les comptes 108 et 108000 se confondent à toute longueur : l'export se refuse, en nommant les deux
      // comptes (le refus se mesure) ; l'aperçu des lignes ne s'offre que sur un FEC sans collision, qu'aucun dossier du banc n'a.
      await carte.getByText('Rien ne peut partir :', { exact: true }).waitFor({ timeout: 10000 })
      await carte.getByText('Rien ne peut partir :', { exact: true }).scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd1', onglet: 'ecritures', nom: 'lot50/export-par-periode',
    apres: async (page) => {
      const carte = await exportOuvert(page)
      await carte.locator('label', { hasText: /^Écritures exportées/ }).locator('select').selectOption({ index: 1 })
      await page.waitForTimeout(600)
      await carte.getByRole('group', { name: 'La période' }).scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd1', onglet: 'checklist', nom: 'lot50/micro-bnc',
    apres: async (page) => {
      await avecLevier(page, 'banc-micro-bnc', '1')
      try {
        const avis = page.getByRole('region', { name: 'Régime déclaratif spécial (micro-BNC)' })
        await avis.waitFor({ timeout: 10000 })
        await avis.scrollIntoViewIfNeeded()
      } finally {
        await sansLevier(page, 'banc-micro-bnc')
      }
    },
  },
  {
    dossier: 'd1', onglet: 'checklist', nom: 'lot50/factures-hors-plateforme',
    apres: async (page) => {
      await avecLevier(page, 'banc-hors-plateforme', '1')
      try {
        await page.getByRole('button', { name: 'Chercher les factures reçues hors de la plateforme', exact: true }).click()
        await page.getByText(/^Pièce du 12\/09\/2026/).waitFor({ timeout: 10000 })
        await page.getByText(/^Pièce du 12\/09\/2026/).scrollIntoViewIfNeeded()
      } finally {
        await sansLevier(page, 'banc-hors-plateforme')
      }
    },
  },
  {
    dossier: 'd1', onglet: 'cloture', nom: 'lot50/2035-bt-sous-bk',
    apres: async (page) => {
      const bk = page.getByText(/^BK\b/).first()
      await bk.waitFor({ timeout: 10000 })
      await bk.scrollIntoViewIfNeeded()
    },
  },
]

// LES ÉCRANS NEUFS DU LOT 51, OFFERTS (04/12/2026) : la carte « Facture électronique : où en sont vos dossiers » du tableau de bord
// (FE-013), l'état préparatoire de la DAS2 (Clôture), l'évaluation du blanchissage à domicile (BNC-067, la section des écritures de
// l'expert-comptable, deux articles et la trace du calcul), et trois points de la Vue d'ensemble : les chèques du passage d'année
// (BNC-027), les amendes classées en charge (BNC-048) et la DAS2 de l'an dernier. Le levier `banc-lot51` (fauxSupabase.ts) donne au
// cabinet infirmier ce qui les fait paraître, puis se retire. Le point de la DAS2 ne se dit qu'avant la date limite des versements de
// l'an dernier : sa visite, la DERNIÈRE du groupe, fige l'horloge au 15 février 2027 — juste avant les visites de l'e-reporting, qui
// posent la leur. Placées après le menu de ligne des factures, avant l'e-reporting.
// LES ÉCRANS DERRIÈRE LES DRAPEAUX DES MIGRATIONS PRÉPARÉES DU 04/12/2026, éprouvés au banc avant leur levée : la sortie d'un bien, le
// véhicule aux frais réels, la part non déductible et les déductions du médecin sont LEVÉS dans `src/` (10/12/2026) : leurs visites se
// jouent servi nu, sans `drapeau:` ; seules celles dont la constante est encore baissée (les cases CD et CG, `CASES_SCM_ET_ETABLISSEMENT_PREVUES`,
// et les saisies de la 2035, `SAISIES_2035_EXPORTEES`) ne se jouent que servies avec leur drapeau (`BANC_DRAPEAUX=…`), sinon « non jouée
// (drapeau baissé) », hors du total ; celle du journal des exports se joue toujours depuis que son drapeau est levé
// (`JOURNAL_DES_EXPORTS_PREVU`, 07/12/2026, sa migration en production, 298). Le faux Supabase sert leurs tables sous le même drapeau : la sortie du scooter de
// tournée (d1), la berline louée de l'atelier aux frais réels (d7), la part d'usage personnel de l'abonnement téléphonique (p1), la
// généraliste d13 et ses déductions, les cases CD et CG, un export ACD noté.
// La fiche de sortie d'un bien du registre, ouverte (jamais refermée : une visite qui suit sur la même adresse ne recharge pas la
// page, et le bouton bascule) ; la ligne est celle du registre, qui porte le bouton — le tableau des dotations nomme aussi le bien.
async function sortieOuverte(page, libelle, bouton) {
  await panneauFerme(page)
  const geste = page.locator('tr', { hasText: libelle }).getByRole('button', { name: bouton, exact: true }).first()
  await geste.waitFor({ timeout: 20000 })
  if (await geste.getAttribute('aria-expanded') !== 'true') await geste.click()
}

const VISITES_DES_DRAPEAUX_DU_4_DECEMBRE = [
  {
    dossier: 'd1', onglet: 'immobilisations', nom: 'drapeaux/sortie-d-un-bien',
    apres: async (page) => {
      await sortieOuverte(page, 'Scooter de tournée', 'Sortie')
      const calcul = page.getByRole('table', { name: 'Calcul de la sortie de Scooter de tournée' })
      await calcul.waitFor({ timeout: 20000 })
      await calcul.scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd1', onglet: 'immobilisations', nom: 'drapeaux/sortir-un-bien',
    apres: async (page) => {
      await sortieOuverte(page, 'Fauteuil de soins', 'Sortir ce bien')
      const date = page.getByLabel(/^Date de sortie/)
      await date.waitFor({ timeout: 20000 })
      await date.fill('2026-09-01')
      await page.getByLabel(/^Prix de cession/).fill('1200')
      await page.getByRole('table', { name: 'Calcul de la sortie de Fauteuil de soins' }).waitFor({ timeout: 20000 })
    },
  },
  {
    dossier: 'd1', onglet: 'immobilisations', nom: 'drapeaux/ecriture-de-la-sortie',
    apres: async (page) => {
      await sortieOuverte(page, 'Scooter de tournée', 'Sortie')
      const phrase = page.locator('[data-ecriture-de-la-sortie]')
      await phrase.waitFor({ timeout: 20000 })
      await phrase.scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd7', onglet: 'informations', nom: 'drapeaux/vehicules-au-reel',
    apres: async (page) => {
      const titre = page.getByText(/^Véhicules aux frais réels \(plafond/).first()
      await titre.waitFor({ timeout: 20000 })
      await page.getByText(/^« Berline en location longue durée »/).first().waitFor({ timeout: 20000 })
      await titre.scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd7', onglet: 'cloture', nom: 'drapeaux/vehicules-de-la-case-cc',
    apres: async (page) => {
      const ligne = page.getByText(/^Berline en location longue durée :/).first()
      await ligne.waitFor({ timeout: 20000 })
      await ligne.scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd1', onglet: 'pieces', nom: 'drapeaux/part-non-deductible',
    apres: async (page) => {
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      await page.getByRole('cell', { name: 'Télécom Plus' }).first().click()
      const section = page.getByText('Part non déductible', { exact: true })
      await section.waitFor({ timeout: 20000 })
      await section.scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd13', onglet: 'cloture', nom: 'drapeaux/deductions-du-medecin',
    apres: async (page) => {
      const titre = page.getByText(/^Déductions du médecin conventionné — 2026/).first()
      await titre.waitFor({ timeout: 20000 })
      await titre.scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd13', onglet: 'cloture', nom: 'drapeaux/deductions-du-medecin-modifier',
    apres: async (page) => {
      const titre = page.getByText(/^Déductions du médecin conventionné — 2026/).first()
      await titre.waitFor({ timeout: 20000 })
      const section = page.locator('section, .card', { has: titre }).last()
      await section.getByRole('button', { name: 'Modifier', exact: true }).click()
      await section.getByRole('combobox').first().waitFor({ timeout: 20000 })
      await titre.scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd1', onglet: 'cloture', nom: 'drapeaux/cases-scm-et-etablissement', drapeau: 'CASES_SCM_ET_ETABLISSEMENT_PREVUES',
    apres: async (page) => {
      const cd = page.getByText(/^CD — Bénéfice Société civile de moyens/).first()
      await cd.waitFor({ timeout: 20000 })
      await cd.scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd1', onglet: 'ecritures', nom: 'drapeaux/journal-des-exports',
    apres: async (page) => { await (await exportOuvert(page)).getByText(/^Déjà exportée le /).scrollIntoViewIfNeeded() },
  },
  // LES PIÈCES « AUTRES » D'UN DOSSIER DE SANTÉ (PATIENT-Q, levés le 25/12/2026 : servies nues) ET LES NUMÉROS DE SÉCURITÉ SOCIALE
  // (`REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE` baissé : « non jouée » sans `BANC_DRAPEAUX`). Le faux sert au cabinet infirmier (86.90D) deux pièces « autres » validées qui
  // nomment un patient (le 14/09, rapprochée ; le 20/09), une « autre » à valider (le 24/09) et deux pièces du pack (une vente au fichier
  // hors du dossier, une « autre » sans date). « Générer » écrit la première sous « Pièce du 14/09/2026 », jamais sous le nom lu.
  {
    dossier: 'd1', onglet: 'ecritures', nom: 'drapeaux/tiers-tu-des-ecritures',
    apres: async (page) => {
      await avecLevier(page, 'banc-ecritures', '1')
      try {
        await page.getByRole('button', { name: /^Générer les écritures manquantes/ }).click()
        const ligne = page.getByText('Pièce du 14/09/2026').first()
        await ligne.waitFor({ timeout: 20000 })
        if (await page.locator('.main').getByText('Mme Lucie Garnier').count()) throw new Error('le nom du patient est passé aux écritures')
        await ligne.scrollIntoViewIfNeeded()
      } finally {
        await sansLevier(page, 'banc-ecritures')
      }
    },
  },
  // La fiche de la pièce « autre » à valider : ni « Proposer une catégorie » (la jumelle `REFUS_DES_PIECES_AUTRES_EN_SANTE`), ni rien
  // qui déborde ; le bouton reste sur une facture du même dossier (LogiSoins), ce que la visite n'exige pas.
  {
    dossier: 'd1', onglet: 'pieces', nom: 'drapeaux/fiche-autre-sans-proposition',
    apres: async (page) => {
      await panneauFerme(page)
      await page.locator('tr', { hasText: 'Mme Anaïs Robin' }).first().click()
      await page.getByText('Justificatif 22 sur 22').waitFor({ timeout: 20000 })
      if (await page.getByRole('button', { name: /Proposer une catégorie/ }).count()) throw new Error('« Proposer une catégorie » offert sur une pièce « autre »')
    },
  },
  // Le pack de septembre, généré sous `banc-ecritures` (le seau `packs` accepte alors le dépôt) : l'avertissement nomme la pièce sans
  // date « Pièce — … », jamais le patient lu.
  {
    dossier: 'd1', onglet: 'packs', nom: 'drapeaux/pack-sans-nom-de-patient',
    apres: async (page) => {
      await avecLevier(page, 'banc-ecritures', '1')
      try {
        await page.locator('#debut').fill('2026-09-01')
        await page.locator('#fin').fill('2026-09-30')
        await page.getByRole('button', { name: 'Générer le pack' }).click()
        const avis = page.getByText(/^Pack généré, mais/).first()
        await avis.waitFor({ timeout: 30000 })
        const texte = await avis.textContent() ?? ''
        if (/Paul Patient|Jeanne Patiente/.test(texte)) throw new Error('le nom d’un patient est passé à l’avertissement du pack')
        await avis.scrollIntoViewIfNeeded()
      } finally {
        await sansLevier(page, 'banc-ecritures')
      }
    },
  },
  // Le dépôt du cabinet d'un document que la lecture dit porteur d'un numéro de sécurité sociale (« BANC-REFUS: … », le 422 codé
  // d'`extract-piece`) : « Non importé : … », rien déposé, et la phrase du rejeu qui le range parmi les refus définitifs.
  {
    dossier: 'd1', onglet: 'pieces', nom: 'drapeaux/numero-de-securite-sociale-au-depot', drapeau: 'REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE',
    fenetre: '[aria-labelledby="fenetre-ajouter-documents"]',
    apres: async (page) => {
      await fermerLesFenetres(page)
      // La lecture fictive d'`extract-piece` ne répond que sous `banc-ecritures` ; rien ne s'écrit, le refus vient avant le stockage.
      await avecLevier(page, 'banc-ecritures', '1')
      try {
        await page.getByRole('button', { name: '+ Ajouter des documents', exact: true }).click()
        const fenetre = page.locator('[aria-labelledby="fenetre-ajouter-documents"]')
        await fenetre.waitFor({ timeout: 10000 })
        await fenetre.locator('input[type=file][multiple]').setInputFiles(DOCUMENT_AU_NUMERO_DE_SECURITE_SOCIALE)
        await fenetre.getByRole('button', { name: /^Importer 1 fichier/ }).click()
        await fenetre.getByText(/^Non importé : ce document porte un numéro de sécurité sociale/).waitFor({ timeout: 20000 })
      } finally {
        await sansLevier(page, 'banc-ecritures')
      }
    },
  },
]

// UN DOCUMENT FICTIF QUE LA LECTURE DU BANC DIT PORTEUR D'UN NUMÉRO DE SÉCURITÉ SOCIALE (aucun numéro n'y est écrit) : la balise
// « BANC-REFUS » rend le 422 codé d'`extract-piece` (`lectureFictiveDuBanc`, fauxSupabase.ts). Écrit à la main, le texte en clair (pdf-lib
// l'écrirait en hexadécimal, que la lecture fictive ne lit pas), les décalages comptés pour que pdf.js l'ouvre au dépôt (`sansBordereau`).
// Le nom long éprouve le retour à la ligne.
function documentAuNumeroEnPdf() {
  const lignes = ['FEUILLE DE SOINS FICTIVE DU BANC', 'BANC-REFUS: numero_de_securite_sociale']
  const flux = `BT /F1 12 Tf 72 760 Td 14 TL ${lignes.map((l) => `(${l}) Tj T*`).join(' ')} ET`
  const objets = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${flux.length} >>\nstream\n${flux}\nendstream`,
  ]
  let texte = '%PDF-1.4\n'
  const decalages = []
  objets.forEach((o, i) => { decalages.push(texte.length); texte += `${i + 1} 0 obj\n${o}\nendobj\n` })
  const xref = texte.length
  texte += `xref\n0 ${objets.length + 1}\n0000000000 65535 f \n${decalages.map((d) => `${String(d).padStart(10, '0')} 00000 n \n`).join('')}`
  texte += `trailer\n<< /Size ${objets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(texte, 'latin1')
}
export const DOCUMENT_AU_NUMERO_DE_SECURITE_SOCIALE = {
  name: 'feuille-de-soins-fictive-au-nom-volontairement-long-pour-le-retour-a-la-ligne.pdf', mimeType: 'application/pdf',
  buffer: documentAuNumeroEnPdf(),
}

// DEUX BOUTONS QUE LE BANC NE MONTRAIT PAS (06/12/2026), chacun sous un levier du faux Supabase (`semisDuBanc`, fauxSupabase.ts) qui sème
// des données pour cette visite seule et se retire ensuite : Clôture avec un exercice déjà clôturé (« ↻ Effacer les textes lus devenus
// inutiles »), et la fiche d'un débit dont un encaissement précède de plus de 92 jours (« Voir tous les encaissements (n) », CHOIX-Q2).
// Avant `VISITES_DU_LOT_51`, qui fige l'horloge.
const VISITES_DES_SEMIS = [
  {
    dossier: 'd1', onglet: 'cloture', nom: 'semis/cloture-effacer-les-textes',
    apres: async (page) => {
      try {
        await avecLevier(page, 'banc-cloture', '1')
        const bouton = page.getByRole('button', { name: /Effacer les textes lus devenus inutiles/ }).first()
        await bouton.waitFor({ timeout: 10000 })
        await bouton.scrollIntoViewIfNeeded()
      } finally {
        await sansLevier(page, 'banc-cloture')
      }
    },
  },
  {
    dossier: 'd12', onglet: 'banque', nom: 'semis/debit-tous-les-encaissements', fenetre: '.fiche-mouvement-corps',
    apres: async (page) => {
      try {
        await avecLevier(page, 'banc-encaissements-anciens', '1')
        await fermerLesFenetres(page)
        await sansPanneau(page)
        await page.getByRole('button', { name: 'Tous', exact: true }).click()
        await page.locator('tr.clickable', { hasText: 'RETOUR CHEQUE IMPAYE REMISE 0068' }).first().click()
        const voir = page.getByRole('button', { name: /^Voir tous les encaissements \(\d+\)$/ })
        await voir.waitFor({ timeout: 10000 })
        await voir.scrollIntoViewIfNeeded()
      } finally {
        await sansLevier(page, 'banc-encaissements-anciens')
      }
    },
  },
]
const VISITES_DU_LOT_51 = [
  {
    chemin: '#/dossiers', nom: 'lot51/reception-des-dossiers', sansAssistant: true,
    apres: async (page) => {
      const carte = page.locator('.widget', { hasText: 'Facture électronique : où en sont vos dossiers' })
      await carte.locator('.ligne-priorite').first().waitFor({ timeout: 10000 })
      await carte.scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd1', onglet: 'cloture', nom: 'lot51/etat-das2',
    apres: async (page) => {
      await avecLevier(page, 'banc-lot51', '1')
      try {
        const etat = page.getByRole('region', { name: 'Honoraires versés (DAS2)' })
        await etat.getByText('Claire Remplaçante, infirmière libérale').first().waitFor({ timeout: 10000 })
        await etat.scrollIntoViewIfNeeded()
      } finally {
        await sansLevier(page, 'banc-lot51')
      }
    },
  },
  {
    dossier: 'd1', onglet: 'ecritures', nom: 'lot51/blanchissage',
    apres: async (page) => {
      await panneauFerme(page)
      const section = SECTION_LIBRE(page)
      await section.waitFor({ timeout: 10000 })
      await section.getByRole('button', { name: 'Évaluer le blanchissage à domicile', exact: true }).click()
      const blanchissage = page.getByRole('region', { name: 'Blanchissage à domicile' })
      await blanchissage.getByLabel(/^Source du tarif/).fill('Blanchisserie du Vieux-Port, tarif affiché relevé le 3 janvier 2026')
      await blanchissage.getByRole('button', { name: 'Ajouter un article', exact: true }).click()
      const articles = [['Tuniques de soins', '5', '46', '3,20'], ['Pantalons de soins', '5', '46', '3,50']]
      for (const [i, [designation, parSemaine, semaines, tarif]] of articles.entries()) {
        await blanchissage.getByLabel('Article', { exact: true }).nth(i).fill(designation)
        await blanchissage.getByLabel('Pièces par semaine', { exact: true }).nth(i).fill(parSemaine)
        await blanchissage.getByLabel('Semaines d’exercice', { exact: true }).nth(i).fill(semaines)
        await blanchissage.getByLabel('Prix d’une pièce (€)', { exact: true }).nth(i).fill(tarif)
      }
      await blanchissage.getByLabel('Trace du calcul').waitFor({ timeout: 10000 })
      await blanchissage.scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd1', onglet: 'checklist', nom: 'lot51/cheques-et-amendes',
    apres: async (page) => {
      await avecLevier(page, 'banc-lot51', '1')
      try {
        await page.getByText(/chèques? passés? au relevé entre le 1er/).first().waitFor({ timeout: 10000 })
        await page.getByText(/amendes? probables? classées? en charge/).first().waitFor({ timeout: 10000 })
        await page.getByText(/chèques? passés? au relevé entre le 1er/).first().scrollIntoViewIfNeeded()
      } finally {
        await sansLevier(page, 'banc-lot51')
      }
    },
  },
  {
    dossier: 'd1', onglet: 'checklist', nom: 'lot51/das2-a-deposer',
    apres: async (page) => {
      await page.clock.setFixedTime(new Date('2027-02-15T10:00:00+01:00'))
      await avecLevier(page, 'banc-lot51', '1')
      try {
        await page.getByText(/au-delà du seuil de la DAS2/).first().waitFor({ timeout: 10000 })
        await page.getByText(/au-delà du seuil de la DAS2/).first().scrollIntoViewIfNeeded()
      } finally {
        await sansLevier(page, 'banc-lot51')
      }
    },
  },
]

// LE REJEU D'UN LOT DU CABINET (IMPORTLOT-REJEU-Q1 (A), lib/rejeuDuLot.ts, 17/12/2026) : « Importer un dossier complet » et « Ajouter des
// documents » ouvrent leur fenêtre, reçoivent deux CSV fictifs et les envoient ; sous les leviers `banc-ecritures` (le sous-dossier du
// répertoire se crée) et `banc-depot-en-erreur` (le seau répond 429, un échec passager), les deux fichiers restent EN ERREUR
// et le bouton « Réessayer les fichiers en erreur (2) » paraît, avec la phrase qui dit ce qui se réessaie. Les leviers se retirent à la fin.
const DEUX_CSV_EN_ERREUR = [
  { name: 'releve-fictif-octobre-nom-volontairement-long-pour-le-passage-a-la-ligne.csv', mimeType: 'text/csv', buffer: Buffer.from('Date;Libellé\n02/10/2026;VIR FICTIF\n', 'utf8') },
  { name: 'releve-fictif-novembre.csv', mimeType: 'text/csv', buffer: Buffer.from('Date;Libellé\n03/11/2026;VIR FICTIF DEUX\n', 'utf8') },
]
const avecLeDepotEnPanne = async (page) => {
  await page.evaluate(() => { localStorage.setItem('banc-ecritures', '1'); localStorage.setItem('banc-depot-en-erreur', '1') })
  await page.reload()
  await attendreLEtat(page)
}
const sansLeDepotEnPanne = (page) => page.evaluate(() => { localStorage.removeItem('banc-ecritures'); localStorage.removeItem('banc-depot-en-erreur') })
const VISITES_DU_REJEU_DU_LOT = [
  {
    dossier: 'd1', onglet: 'pieces', nom: 'rejeu/importer-un-dossier-complet', fenetre: '[aria-labelledby="fenetre-import-dossier"]',
    apres: async (page) => {
      await fermerLesFenetres(page)
      await avecLeDepotEnPanne(page)
      await page.getByRole('button', { name: /Importer un dossier complet/ }).click()
      const fenetre = page.locator('[aria-labelledby="fenetre-import-dossier"]')
      await fenetre.waitFor({ timeout: 10000 })
      // Le champ du dossier (`webkitdirectory`) ne prend qu'un répertoire sous Playwright, et son envoi se bloque à 390 px : les deux CSV
      // lui sont donnés comme un navigateur les donne, par un `DataTransfer` et l'évènement `change` (aucun sous-dossier à créer).
      try {
        await fenetre.locator('input[type=file]').evaluate((champ, fichiers) => {
          const lot = new DataTransfer()
          for (const f of fichiers) lot.items.add(new File([f.texte], f.name, { type: 'text/csv' }))
          champ.files = lot.files
          champ.dispatchEvent(new Event('change', { bubbles: true }))
        }, DEUX_CSV_EN_ERREUR.map((f) => ({ name: f.name, texte: f.buffer.toString('utf8') })))
        await fenetre.getByRole('button', { name: /^Importer 2 fichiers$/ }).click()
        await fenetre.getByRole('button', { name: /^Réessayer les fichiers en erreur \(2\)$/ }).waitFor({ timeout: 20000 })
      } finally {
        await sansLeDepotEnPanne(page)
      }
    },
  },
  {
    dossier: 'd1', onglet: 'documents', nom: 'rejeu/ajouter-des-documents', fenetre: '[aria-labelledby="fenetre-ajouter-documents"]',
    apres: async (page) => {
      await fermerLesFenetres(page)
      await avecLeDepotEnPanne(page)
      await page.getByRole('button', { name: '+ Ajouter des documents', exact: true }).click()
      const fenetre = page.locator('[aria-labelledby="fenetre-ajouter-documents"]')
      await fenetre.waitFor({ timeout: 10000 })
      try {
        await fenetre.locator('input[type=file]').setInputFiles(DEUX_CSV_EN_ERREUR)
        await fenetre.getByRole('button', { name: /^Importer 2 fichiers$/ }).click()
        await fenetre.getByRole('button', { name: /^Réessayer les fichiers en erreur \(2\)$/ }).waitFor({ timeout: 20000 })
      } finally {
        await sansLeDepotEnPanne(page)
      }
    },
  },
]

// LE POINT `rapproches-sans-contrepartie` (BANQUE-SANSCONTRE-Q1 (A)) de la Vue d'ensemble : le cabinet infirmier (d1) porte trois mouvements
// rapprochés d'une pièce validée sans écriture de banque ; la ligne, son bouton « Générer les écritures manquantes » (lien vers Écritures,
// sans exercice) ; le clic mène à l'onglet Écritures, que la visite attend.
const VISITES_DU_POINT_SANS_CONTREPARTIE = [
  {
    dossier: 'd1', onglet: 'checklist', nom: 'rapproches-sans-contrepartie/vue-d-ensemble',
    apres: async (page) => {
      await fermerLesFenetres(page)
      const ligne = page.getByText(/mouvements? rapprochés? dont l’écriture de banque manque/).first()
      await ligne.waitFor({ timeout: 10000 })
      await ligne.scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd1', onglet: 'checklist', nom: 'rapproches-sans-contrepartie/vers-les-ecritures',
    apres: async (page) => {
      const bouton = page.getByRole('button', { name: 'Générer les écritures manquantes', exact: true }).first()
      await bouton.waitFor({ timeout: 10000 })
      await bouton.scrollIntoViewIfNeeded()
      await bouton.click()
      await page.waitForURL(/\/dossiers\/d1\/ecritures/, { timeout: 10000 })
    },
  },
]

// LA DATE DU SOLDE D'OUVERTURE À L'IMPORT D'UN RELEVÉ ET LE RELEVÉ QUI NE TIENT PLUS (REL-BQ1, la n° 55 en production depuis le
// 18/12/2026, `COUVERTURE_RELUE_PREVUE` levé), sous le levier `banc-convention` du faux (août et septembre 2026 déjà contrôlés au
// cabinet infirmier, septembre ne tenant plus) : la carte « Un relevé ne tient plus depuis son import » ; puis trois CSV FICTIFS
// donnés à l'import, sans rien importer — octobre avec une opération le jour du solde d'ouverture (le fichier prouve le matin), octobre
// ouvert sur le solde de clôture de septembre (l'enchaînement le prouve), novembre qui ne s'enchaîne à rien (la question, l'import la
// réclamant avant le clic) — et la question répondue ; puis les trois mêmes relevés en PDF (`convention/pdf-*`). Le levier se retire
// à la fin de chaque visite.
const RELEVE_DE_LA_CONVENTION = {
  fichier: {
    name: 'releve-fictif-octobre-2026-avec-une-operation-le-premier.csv',
    texte: 'Date;Libellé;Montant\n01/10/2026;SOLDE CREDITEUR AU 01/10/2026;4 200,00\n01/10/2026;VIR CPAM TIERS PAYANT;320,00\n'
      + '06/10/2026;CB PHARMACIE CENTRALE;-45,90\n31/10/2026;SOLDE CREDITEUR AU 31/10/2026;4 474,10\n',
  },
  enchainement: {
    name: 'releve-fictif-octobre-2026.csv',
    texte: 'Date;Libellé;Montant\n01/10/2026;SOLDE CREDITEUR AU 01/10/2026;5 000,00\n03/10/2026;VIR CPAM TIERS PAYANT OCTOBRE;1 250,40\n'
      + '06/10/2026;CB PHARMACIE CENTRALE;-45,90\n31/10/2026;SOLDE CREDITEUR AU 31/10/2026;6 204,50\n',
  },
  question: {
    name: 'releve-fictif-novembre-2026.csv',
    texte: 'Date;Libellé;Montant\n01/11/2026;SOLDE CREDITEUR AU 01/11/2026;6 900,00\n04/11/2026;VIR CPAM TIERS PAYANT NOVEMBRE;980,00\n'
      + '12/11/2026;PRLV ASSURANCE PRO SANTE;-312,00\n30/11/2026;SOLDE CREDITEUR AU 30/11/2026;7 568,00\n',
  },
}
const CARTE_DE_L_IMPORT = (page) => page.locator('.card', { hasText: 'Importer un relevé bancaire' }).first()
async function deposerLeReleveDeLaConvention(page, cas) {
  const carte = CARTE_DE_L_IMPORT(page)
  const { name, texte } = RELEVE_DE_LA_CONVENTION[cas]
  await carte.locator('input[type=file]').first().setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(texte, 'utf8') })
  await carte.getByText('Ce que l’import lira').waitFor({ timeout: 10000 })
  return carte
}
// LE CHEMIN PDF des mêmes trois relevés : chaque ligne du CSV imprimée telle quelle, « date libellé montant », une ligne de texte par
// ligne de relevé (le montant signé, le format « signe » de l'écran d'import), par pdf-lib. L'écran les lit par pdf.js, comme un relevé
// déposé, et pose (ou non) la même question sous son tableau.
async function releveEnPdf(texte) {
  const doc = await PDFDocument.create()
  const police = await doc.embedFont(StandardFonts.Helvetica)
  const page = doc.addPage([595, 842])
  let y = 780
  for (const ligne of texte.trim().split('\n').slice(1)) {
    page.drawText(ligne.split(';').join('   '), { x: 40, y, size: 9, font: police })
    y -= 18
  }
  return Buffer.from(await doc.save())
}
async function deposerLeReleveDeLaConventionEnPdf(page, cas) {
  const carte = CARTE_DE_L_IMPORT(page)
  await carte.getByRole('button', { name: 'PDF', exact: true }).click()
  const { name, texte } = RELEVE_DE_LA_CONVENTION[cas]
  await carte.locator('input[type=file][accept^=".pdf"]').setInputFiles({ name: name.replace(/\.csv$/, '.pdf'), mimeType: 'application/pdf', buffer: await releveEnPdf(texte) })
  await carte.getByRole('button', { name: /^(?:Importer \d+ lignes?|Aucune ligne à importer)$/ }).waitFor({ timeout: 15000 })
  return carte
}
// Ce que chaque cas doit montrer : la question et le refus sous le bouton, ou aucun des deux et le bouton actif.
async function conventionALEcran(carte, { question }) {
  const vue = await carte.getByText(/^Le solde d’ouverture de ce relevé, au /).count()
  const refus = await carte.getByText('Dites d’abord la date du solde d’ouverture de ce relevé (ci-dessus) : l’import l’attend.').count()
  const actif = await carte.getByRole('button', { name: /^(?:Importer \d+ lignes?|Aucune ligne à importer)$/ }).isEnabled()
  if (question && (vue !== 1 || refus !== 1 || actif)) throw new Error(`la question attendue manque (question ${vue}, refus ${refus}, bouton ${actif ? 'actif' : 'désactivé'})`)
  if (!question && (vue !== 0 || refus !== 0 || !actif)) throw new Error(`une question inattendue (question ${vue}, refus ${refus}, bouton ${actif ? 'actif' : 'désactivé'})`)
}
const VISITES_DE_LA_CONVENTION = [
  {
    dossier: 'd1', onglet: 'banque', nom: 'convention/releve-qui-ne-tient-plus',
    apres: async (page) => {
      await avecLevier(page, 'banc-convention', '1')
      try {
        const titre = page.getByRole('heading', { name: /^Un relevé ne tient plus depuis son import/ })
        await titre.waitFor({ timeout: 10000 })
        await titre.scrollIntoViewIfNeeded()
      } finally {
        await sansLevier(page, 'banc-convention')
      }
    },
  },
  ...['fichier', 'enchainement', 'question'].map((cas) => ({
    dossier: 'd1', onglet: 'banque', nom: `convention/import-${cas}`,
    apres: async (page) => {
      await avecLevier(page, 'banc-convention', '1')
      try {
        const carte = await deposerLeReleveDeLaConvention(page, cas)
        await conventionALEcran(carte, { question: cas === 'question' })
        // La question (son titre en tête) ou, sans elle, le bouton qu'elle aurait retenu.
        await (cas === 'question' ? carte.getByRole('group', { name: /^Le solde d’ouverture de ce relevé/ })
          : carte.getByRole('button', { name: /^(?:Importer \d+ lignes?|Aucune ligne à importer)$/ })).scrollIntoViewIfNeeded()
      } finally {
        await sansLevier(page, 'banc-convention')
      }
    },
  })),
  ...['fichier', 'enchainement', 'question'].map((cas) => ({
    dossier: 'd1', onglet: 'banque', nom: `convention/pdf-${cas}`,
    apres: async (page) => {
      await avecLevier(page, 'banc-convention', '1')
      try {
        const carte = await deposerLeReleveDeLaConventionEnPdf(page, cas)
        await conventionALEcran(carte, { question: cas === 'question' })
        if (cas === 'question') {
          const question = carte.getByRole('group', { name: /^Le solde d’ouverture de ce relevé, au 01\/11\/2026/ })
          await question.scrollIntoViewIfNeeded()
          // La réponse rend le bouton ; la capture garde la question répondue.
          await question.getByRole('radio', { name: /Je ne sais pas/ }).check()
          if (!(await carte.getByRole('button', { name: /^(?:Importer \d+ lignes?|Aucune ligne à importer)$/ }).isEnabled())) throw new Error('le bouton reste désactivé après la réponse (PDF)')
        } else {
          await carte.getByRole('button', { name: /^(?:Importer \d+ lignes?|Aucune ligne à importer)$/ }).scrollIntoViewIfNeeded()
        }
      } finally {
        await sansLevier(page, 'banc-convention')
      }
    },
  })),
  // LE REMÈDE DU RELEVÉ (REL-BQ1-Q10 (A), `REMEDE_DU_RELEVE_PREVU`, levé le 20/12/2026 : servie nue), sous les leviers
  // `banc-convention` et `banc-remede` : la section « Les mouvements que leur import n’a pas écrits » de la carte — les deux mouvements
  // de l'OFX importé après le relevé offerts, l'un sous un libellé compatible avec son jumeau, l'autre « sous un autre libellé » ; les
  // trois importés avant refusés, chacun pour sa raison (le libellé, le fichier daté autrement, aucun jumeau), écrite sur sa ligne avant
  // tout clic ; puis la confirmation du second, qui nomme son jumeau « sous un autre libellé », refusée : rien n'est retiré.
  {
    dossier: 'd1', onglet: 'banque', nom: 'convention/remede-du-releve',
    apres: async (page) => {
      await avecLevier(page, 'banc-convention', '1')
      await avecLevier(page, 'banc-remede', '1')
      try {
        const section = page.getByRole('heading', { name: 'Les mouvements que leur import n’a pas écrits' })
        await section.waitFor({ timeout: 10000 })
        const liste = page.getByRole('list', { name: /^Mouvements en trop du relevé « releve-fictif-septembre-2026\.csv »$/ })
        await liste.waitFor({ timeout: 10000 })
        const bouton = { name: 'Retirer ce mouvement', exact: true }
        const ligneDe = (libelle) => liste.locator('li').filter({ hasText: libelle })
        const attendu = [
          ['VIR CPAM TIERS PAYANT SEPT OFX', true, /Le relevé porte un mouvement du même jour et du même montant : « VIR CPAM TIERS PAYANT »/],
          ['VIREMENT ASSURANCE MALADIE OFX', true, /du même jour et du même montant, sous un autre libellé : « VIR CPAM TIERS PAYANT SEPT »/],
          ['PRELEVEMENT ABONNEMENT INTERNET', false, /sous un tout autre libellé — ce peut être une autre opération/],
          ['CB PHARMA DISTRIB SUD 10/09', false, /ne date pas ses opérations comme le relevé/],
          ['CB ENERGIE SERVICES 05/09', false, /sans mouvement du relevé au même jour et au même montant/],
        ]
        const lignes = await liste.locator('li').count()
        if (lignes !== attendu.length) throw new Error(`${attendu.length} mouvements en trop attendus (${lignes})`)
        for (const [libelle, offert, phrase] of attendu) {
          const li = ligneDe(libelle)
          if ((await li.count()) !== 1) throw new Error(`la ligne « ${libelle} » manque`)
          if ((await li.getByRole('button', bouton).count()) !== (offert ? 1 : 0)) throw new Error(`« ${libelle} » : ${offert ? 'non offert' : 'offert à tort'}`)
          if (!phrase.test(((await li.textContent()) ?? '').replace(/\s+/g, ' '))) throw new Error(`« ${libelle} » : la phrase attendue manque (${phrase})`)
        }
        // La confirmation du mouvement au libellé incompatible : elle nomme son jumeau « sous un autre libellé » ; refusée, rien ne part.
        let confirmation = null
        page.once('dialog', (d) => { confirmation = d.message(); void d.dismiss() })
        await ligneDe('VIREMENT ASSURANCE MALADIE OFX').getByRole('button', bouton).click()
        await page.waitForTimeout(300)
        if (confirmation === null || !/sous un autre libellé : « VIR CPAM TIERS PAYANT SEPT »/.test(confirmation)) {
          throw new Error(`la confirmation ne nomme pas le jumeau sous un autre libellé : ${String(confirmation).slice(0, 200)}`)
        }
        console.log(`  convention/remede-du-releve, la confirmation : ${confirmation.replace(/\n+/g, ' / ')}`)
        if ((await liste.getByRole('button', bouton).count()) !== 2) throw new Error('un mouvement est parti malgré la confirmation refusée')
        await ligneDe('VIREMENT ASSURANCE MALADIE OFX').scrollIntoViewIfNeeded()
      } finally {
        await sansLevier(page, 'banc-remede')
        await sansLevier(page, 'banc-convention')
      }
    },
  },
  {
    dossier: 'd1', onglet: 'banque', nom: 'convention/import-question-repondue',
    apres: async (page) => {
      await avecLevier(page, 'banc-convention', '1')
      try {
        const carte = await deposerLeReleveDeLaConvention(page, 'question')
        await carte.getByRole('radio', { name: /Le soir du 01\/11\/2026/ }).check()
        if (await carte.getByText(/^Dites d’abord la date du solde d’ouverture/).count()) throw new Error('le refus reste après la réponse')
        const bouton = carte.getByRole('button', { name: /^(?:Importer \d+ lignes?|Aucune ligne à importer)$/ })
        if (!(await bouton.isEnabled())) throw new Error('le bouton reste désactivé après la réponse')
        await bouton.scrollIntoViewIfNeeded()
      } finally {
        await sansLevier(page, 'banc-convention')
      }
    },
  },
]

// LES RELEVÉS OFX ET QIF, DONNÉS À L'IMPORT (19/12/2026) : le chemin que le premier praticien réel prendra sans doute, jamais vu dans un
// navigateur avant ce passage (le banc n'importait que du CSV et du PDF). Contenu FICTIF construit ici, sous le levier `banc-convention` du
// faux (septembre 2026 se clôt le 30/09 sur 5 000,00 € au compte du cabinet infirmier, d1). `CONTROLE_DE_L_OFX_PAR_L_ENCHAINEMENT_PREVU`
// est levé dans l'application depuis le 20/12/2026 (OFX-COUV-Q1 (A), OFXV-Q1 (A), OFXV-Q3 (B)) : les visites sont servies nues (le banc ne
// baisse aucun drapeau ; l'import d'hier, drapeau baissé, reste éprouvé par BanqueTab.test.tsx). L'OFX d'octobre, qui s'ouvre sur la clôture
// de septembre, se dit contrôlé ; celui qui commence le 30/09, jour où septembre se clôt le soir, s'enchaîne « veille au soir » et n'importe
// pas son opération de ce jour, dit avant le clic ; celui de novembre, qui ne s'enchaîne à rien, demande le solde du matin, et le solde
// saisi dit avant le clic s'il boucle — l'import retenu tant qu'il ne boucle pas. Le QIF ne porte aucun solde : il n'est jamais contrôlé.
async function deposerUnReleveOfx(page, cas) {
  const carte = CARTE_DE_L_IMPORT(page)
  const { name, mimeType, texte } = RELEVES_OFX[cas]
  await carte.locator('input[type=file]').first().setInputFiles({ name, mimeType, buffer: Buffer.from(texte, 'utf8') })
  await carte.getByText(/^Fichier lu : /).waitFor({ timeout: 10000 })
  await carte.getByText('Ce que l’import lira').waitFor({ timeout: 10000 })
  return carte
}
const PHRASE_D_ENCHAINEMENT = /^Le solde d’ouverture de ce relevé est celui du relevé précédent de ce compte/
const QUESTION_DE_L_OFX = /^Le solde d’ouverture de ce relevé OFX, au matin du /
const BOUTON_IMPORTER = /^(?:Importer \d+ lignes?|Aucune ligne à importer)$/
// Ce que l'aperçu doit montrer, par cas ; une faute lève, la visite se dit « non jouée » avec sa raison.
const PHRASE_DE_LA_JONCTION = /^1 opération du fichier datée du 30\/09\/2026 ne s’importe pas : le relevé précédent « releve-fictif-septembre-2026\.csv », clos le soir de ce jour, la compte déjà/
async function ofxALEcran(carte, cas) {
  const phrase = await carte.getByText(PHRASE_D_ENCHAINEMENT).count()
  const question = await carte.getByRole('group', { name: QUESTION_DE_L_OFX }).count()
  const refus = await carte.getByText(/^Le solde d’ouverture de ce relevé est demandé ci-dessus/).count()
  const jonction = await carte.getByText(PHRASE_DE_LA_JONCTION).count()
  const actif = await carte.getByRole('button', { name: BOUTON_IMPORTER }).isEnabled()
  const attendu = cas === 'qif' ? { phrase: 0, question: 0, refus: 0, jonction: 0, actif: true }
    : cas === 'enchaine' ? { phrase: 1, question: 0, refus: 0, jonction: 0, actif: true }
      : cas === 'jonction' ? { phrase: 1, question: 0, refus: 0, jonction: 1, actif: true }
        : { phrase: 0, question: 1, refus: 1, jonction: 0, actif: false }
  const vu = { phrase, question, refus, jonction, actif }
  if (JSON.stringify(vu) !== JSON.stringify(attendu)) throw new Error(`${cas} : attendu ${JSON.stringify(attendu)}, vu ${JSON.stringify(vu)}`)
  // OFXV-Q1 (A) : l'opération du jour de jonction hors du lot, le bouton le compte.
  if (cas === 'jonction' && !(await carte.getByRole('button', { name: 'Importer 2 lignes' }).count())) throw new Error('jonction : le bouton ne compte pas 2 lignes')
  // L'aperçu signé : le crédit en positif, le débit en négatif, avant tout clic.
  const apercu = ((await carte.textContent()) ?? '').replace(/[\u202f\u00a0]/g, ' ')
  for (const signe of RELEVES_OFX[cas].signes) if (!apercu.includes(signe)) throw new Error(`${cas} : le montant signé « ${signe} » manque à l’aperçu`)
}
const VISITES_DE_L_OFX = [
  ...['enchaine', 'jonction', 'demande', 'qif'].map((cas) => ({
    dossier: 'd1', onglet: 'banque', nom: `ofx/apercu-${cas}`,
    apres: async (page) => {
      await avecLevier(page, 'banc-convention', '1')
      try {
        const carte = await deposerUnReleveOfx(page, cas)
        await ofxALEcran(carte, cas)
        await (carte.getByRole('group', { name: QUESTION_DE_L_OFX }).or(carte.getByRole('button', { name: BOUTON_IMPORTER }))).first().scrollIntoViewIfNeeded()
      } finally {
        await sansLevier(page, 'banc-convention')
      }
    },
  })),
  // CE QUE L'APERÇU DIT DEPUIS LE 25/12/2026, chaque avis attendu puis mis sous les yeux : le jour que le contrôle d'un OFX laisse
  // ouvert (OFXJOUR-Q1 (B) : l'OFX d'octobre, sans réponse de la banque après le 31/10), les jours qu'aucun relevé contrôlé ne couvre
  // avant le fichier (celui de novembre : tout octobre), et l'opération datée d'un jour qu'un relevé contrôlé couvre déjà
  // (IMPORT-TARDIF-Q1 (A) : un QIF qui porte une opération du 13/08). Rien n'est importé.
  ...[
    ['jour-laisse-ouvert', 'enchaine', /^Le prochain fichier de ce compte doit commencer le 31\/10\/2026 :/],
    ['jours-sans-releve', 'demande', /aucun jour n’est couvert par un relevé contrôlé de ce compte/],
    ['import-dans-un-mois-couvert', 'tardif', /dans des jours qu’un relevé contrôlé couvre déjà/],
  ].map(([nom, cas, phrase]) => ({
    dossier: 'd1', onglet: 'banque', nom: `ofx/${nom}`,
    apres: async (page) => {
      await avecLevier(page, 'banc-convention', '1')
      try {
        const carte = await deposerUnReleveOfx(page, cas)
        if (cas === 'demande') {
          await carte.getByRole('radio', { name: /^Je saisis le solde du matin du 01\/11\/2026/ }).check()
          await carte.getByLabel(/^Solde au matin du 01\/11\/2026, en euros/).fill('6900,00')
        }
        const avis = carte.getByText(phrase).first()
        await avis.waitFor({ timeout: 10000 })
        await avis.scrollIntoViewIfNeeded()
      } finally {
        await sansLevier(page, 'banc-convention')
      }
    },
  })),
  // L'OFX qui n'enchaîne pas : le solde saisi dit avant le clic s'il boucle (juste, puis faux, puis illisible), le bouton rendu par la
  // réponse — un solde qui ne boucle pas le retient (OFXV-Q3 (B)), « Je n’ai pas ce solde » le rend.
  {
    dossier: 'd1', onglet: 'banque', nom: 'ofx/solde-saisi',
    apres: async (page) => {
      await avecLevier(page, 'banc-convention', '1')
      try {
        const carte = await deposerUnReleveOfx(page, 'demande')
        await carte.getByRole('radio', { name: /^Je saisis le solde du matin du 01\/11\/2026/ }).check()
        const champ = carte.getByLabel(/^Solde au matin du 01\/11\/2026, en euros/)
        await champ.fill('6900,00')
        await carte.getByText(/il boucle, et ses jours compteront comme couverts/).waitFor({ timeout: 5000 })
        if (!(await carte.getByRole('button', { name: BOUTON_IMPORTER }).isEnabled())) throw new Error('le bouton reste désactivé après un solde lisible')
        // Le solde comptable de l'OFX est daté du 30/11, dernier jour de sa liste, sans `DTSERVER` qui le dise clos : le contrôle s'arrête
        // à la veille au soir (`clotureDuControle`, ofxAuTrenteEtUn.test.ts), et la phrase nomme ce solde-là (la visite attendait « le
        // solde comptable du 30/11/2026 indique », écrit avant cette règle, et ne se jouait plus : délai de 5 s, 20/12/2026).
        await champ.fill('6800,00')
        await carte.getByText(/alors que le solde du soir du 29\/11\/2026 \(le solde comptable du 30\/11\/2026, moins les opérations du fichier datées de ce jour\) indique/).waitFor({ timeout: 5000 })
        await carte.getByText(/^Avec le solde d’ouverture saisi, le relevé ne boucle pas \(écart de /).waitFor({ timeout: 5000 })
        if (await carte.getByRole('button', { name: BOUTON_IMPORTER }).isEnabled()) throw new Error('un solde qui ne boucle pas laisse le bouton actif (OFXV-Q3)')
        await champ.fill('abc')
        await champ.blur()
        await carte.getByText(/^Le solde d’ouverture saisi ne se lit pas comme un montant/).waitFor({ timeout: 5000 })
        if (await carte.getByRole('button', { name: BOUTON_IMPORTER }).isEnabled()) throw new Error('un solde illisible laisse le bouton actif')
        await champ.fill('6900,00')
        await carte.getByRole('button', { name: BOUTON_IMPORTER }).scrollIntoViewIfNeeded()
      } finally {
        await sansLevier(page, 'banc-convention')
      }
    },
  },
  // Les trois imports, sous `banc-ecritures` : le clic, puis ce que l'alerte de fin dit du contrôle de solde (le texte est joint au compte rendu).
  ...['enchaine', 'demande', 'qif'].map((cas) => ({
    dossier: 'd1', onglet: 'banque', nom: `ofx/import-${cas}`,
    apres: async (page) => {
      await avecLevier(page, 'banc-convention', '1')
      await avecLevier(page, 'banc-ecritures', '1')
      try {
        const carte = await deposerUnReleveOfx(page, cas)
        if (cas === 'demande') {
          await carte.getByRole('radio', { name: /^Je saisis le solde du matin du 01\/11\/2026/ }).check()
          await carte.getByLabel(/^Solde au matin du 01\/11\/2026, en euros/).fill('6900,00')
        }
        let alerte = null
        page.once('dialog', (d) => { alerte = d.message(); void d.accept() })
        await carte.getByRole('button', { name: BOUTON_IMPORTER }).click()
        await carte.getByRole('button', { name: BOUTON_IMPORTER }).waitFor({ state: 'detached', timeout: 15000 })
        await page.waitForTimeout(500)
        const dite = alerte ?? '(aucune alerte)'
        console.log(`  ofx/import-${cas} : ${dite.replace(/\n+/g, ' / ')}`)
        // Contrôlé (enchaîné ou saisi), l'import ne dit jamais « sans vérification » (le QIF n'a aucun solde à dire).
        if (cas !== 'qif' && /sans vérification/i.test(dite)) throw new Error(`l’import contrôlé se dit sans vérification : ${dite.slice(0, 120)}`)
      } finally {
        await sansLevier(page, 'banc-ecritures')
        await sansLevier(page, 'banc-convention')
      }
    },
  })),
  // LES JUMEAUX À L'IMPORT (lib/jumeauxALImport.ts, `JUMEAUX_A_L_IMPORT_PREVUS`, levé le 20/12/2026 sur JUMEAUX-Q1 (A) : servies nues), sous le
  // levier `banc-convention` (août contrôlé, et il tient) : août redonné en OFX (relevesOfx.mjs, `RELEVES_D_AOUT_EN_OFX`), rien importé.
  // `concordant` : quatre jumeaux probables, leur case décochée (« Importer quand même »), un possible aux libellés différents, coché ;
  // une case recochée, puis le possible décoché, « N lignes entreront » suivant chaque fois. `date-autrement` : le fichier ne porte plus
  // les opérations du relevé d'août jour pour jour — les trois autres deviennent possibles (`releve_different`), cochés, aucun probable.
  ...[['concordant', 'concordant'], ['date-autrement', 'dateAutrement']].map(([cas, cle]) => ({
    dossier: 'd1', onglet: 'banque', nom: `jumeaux/import-${cas}`,
    apres: async (page) => {
      await avecLevier(page, 'banc-convention', '1')
      try {
        const carte = CARTE_DE_L_IMPORT(page)
        const { name, mimeType, texte } = RELEVES_D_AOUT_EN_OFX[cle]
        await carte.locator('input[type=file]').first().setInputFiles({ name, mimeType, buffer: Buffer.from(texte, 'utf8') })
        await carte.getByText('Ce que l’import lira').waitFor({ timeout: 10000 })
        const ligne = (libelle) => carte.locator('li').filter({ hasText: `« ${libelle} »` }).filter({ has: page.getByRole('checkbox') })
        const etat = async (libelle) => {
          const li = ligne(libelle)
          if ((await li.count()) !== 1) throw new Error(`${cas} : le jumeau « ${libelle} » manque à la liste`)
          const t = ((await li.textContent()) ?? '').replace(/\s+/g, ' ')
          return { coche: await li.getByRole('checkbox').isChecked(), probable: t.includes('Importer quand même'), texte: t }
        }
        // Ce qui entrera, que la phrase sous l'aperçu dit — et le bouton le même nombre, par le même calcul (banc du 19/12/2026 : il
        // comptait les opérations du fichier, doubles compris, et ne suivait pas les cases).
        const nombreAImporter = async () => {
          const n = Number(((await carte.textContent()) ?? '').replace(/\s+/g, ' ').match(/(\d+) lignes? (?:entrera|entreront)\./)?.[1] ?? NaN)
          const dit = ((await carte.getByRole('button', { name: BOUTON_IMPORTER }).textContent()) ?? '').trim()
          if (dit !== `Importer ${n} ligne${n > 1 ? 's' : ''}`) throw new Error(`${cas} : le bouton dit « ${dit} », la phrase ${n} ligne(s)`)
          return n
        }
        const phrase = ((await carte.textContent()) ?? '').replace(/\s+/g, ' ')
        if (!/Chacune ne retrouve qu’un mouvement/.test(phrase)) throw new Error(`${cas} : la phrase des jumeaux manque`)
        const compatibles = ['PRLV URSSAF COTISATIO', 'CB PAPETERIE MODER', 'VERSEMENT ESPECES', 'PRLV ECHEANCE PRET VEH']
        const autre = await etat('VIREMENT ASSURANCE MALADIE')
        if (autre.probable || !autre.coche || !autre.texte.includes('— libellés différents')) throw new Error(`${cas} : le possible aux libellés différents : ${autre.texte}`)
        if (await ligne('FRAIS TENUE DE COMPTE').count()) throw new Error(`${cas} : le double exact passe pour un jumeau`)
        if (cas === 'concordant') {
          for (const l of compatibles) {
            const e = await etat(l)
            if (!e.probable || e.coche) throw new Error(`concordant : « ${l} » n’est pas un jumeau probable décoché : ${e.texte}`)
          }
          if (!/probablement déjà au relevé sous un autre libellé/.test(phrase)) throw new Error('concordant : la phrase des probables manque')
          const avant = await nombreAImporter()
          await ligne('CB PAPETERIE MODER').getByRole('checkbox').check()
          if (!(await etat('CB PAPETERIE MODER')).coche || (await nombreAImporter()) !== avant + 1) throw new Error('concordant : la case recochée ne compte pas')
          await ligne('VIREMENT ASSURANCE MALADIE').getByRole('checkbox').uncheck()
          if ((await etat('VIREMENT ASSURANCE MALADIE')).coche || (await nombreAImporter()) !== avant) throw new Error('concordant : le possible décoché ne se retire pas')
          console.log(`  jumeaux/import-concordant : ${avant} ligne(s) à importer avant tout clic, ${avant + 1} la papeterie recochée, ${avant} le virement décoché`)
        } else {
          for (const l of compatibles.filter((x) => x !== 'CB PAPETERIE MODER')) {
            const e = await etat(l)
            if (e.probable || !e.coche || !e.texte.includes('— le fichier ne porte pas les mêmes opérations que le relevé contrôlé de ce jour')) {
              throw new Error(`date-autrement : « ${l} » n’est pas un possible « releve_different » coché : ${e.texte}`)
            }
          }
          if (await ligne('CB PAPETERIE MODER').count()) throw new Error('date-autrement : l’achat du 23 retrouve un jumeau')
          if (/probablement déjà au relevé/.test(phrase)) throw new Error('date-autrement : un probable reste')
          console.log(`  jumeaux/import-date-autrement : ${await nombreAImporter()} ligne(s) à importer, aucun probable`)
        }
        await carte.getByRole('button', { name: BOUTON_IMPORTER }).scrollIntoViewIfNeeded()
      } finally {
        await sansLevier(page, 'banc-convention')
      }
    },
  })),
]

// LES ÉCRANS DU 18/12/2026 : la fenêtre « Nouveau dossier » et son champ « Première année tenue » (dit, puis refusé), la carte des mouvements
// non classés au-dessus de la 2035 de Clôture, la carte « Début d'activité et ACRE » de Cotisations, et un `ChampNombre` REFUSÉ (le message
// sous le champ, dit au départ du champ) dans la caisse, une ligne de devis et l'onglet TVA.
const refuserUnNombre = async (page, champ, saisie) => {
  await champ.fill(saisie)
  await champ.blur()
  await page.locator('.champ-nombre-refus').first().waitFor({ timeout: 10000 })
  // Le blur a rendu le focus au document : un lecteur qui lit le refus reste dans le champ, et fenetres.mjs juge le focus d'une fenêtre ouverte.
  await champ.focus()
}
const VISITES_DU_18_DECEMBRE = [
  {
    nom: 'nouveau-dossier/premiere-annee', chemin: '#/dossiers?nouveau=1', sansAssistant: true,
    fenetre: '[aria-labelledby="fenetre-nouveau-dossier"]',
    apres: async (page) => {
      await page.getByRole('dialog', { name: 'Nouveau dossier' }).waitFor({ timeout: 10000 })
      await page.getByLabel('Première année tenue', { exact: true }).waitFor({ timeout: 10000 })
    },
  },
  {
    nom: 'nouveau-dossier/premiere-annee-refusee', chemin: '#/dossiers?nouveau=1', sansAssistant: true,
    fenetre: '[aria-labelledby="fenetre-nouveau-dossier"]',
    apres: async (page) => {
      await page.getByRole('dialog', { name: 'Nouveau dossier' }).waitFor({ timeout: 10000 })
      await page.getByLabel('Première année tenue', { exact: true }).fill('1999')
      await page.locator('#premiere-annee-nouveau-dossier-aide.error-text').waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd1', onglet: 'cloture', nom: 'cloture/mouvements-non-classes',
    apres: async (page) => {
      const carte = page.locator('[data-testid^="non-classes-"]').first()
      await carte.waitFor({ timeout: 10000 })
      await carte.scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd1', onglet: 'cotisations', nom: 'cotisations/debut-et-acre',
    apres: async (page) => {
      const titre = page.getByRole('heading', { name: 'Début d’activité et ACRE' })
      await titre.waitFor({ timeout: 10000 })
      await titre.scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd1', onglet: 'caisse', nom: 'champ-nombre/caisse',
    apres: async (page) => { await refuserUnNombre(page, page.locator('#caisse-montant'), 'abc') },
  },
  {
    dossier: 'd7', onglet: 'factures', nom: 'champ-nombre/ligne-de-devis', fenetre: '[aria-labelledby="devis-titre"]',
    apres: async (page) => {
      await page.getByRole('tab', { name: /^Devis/ }).click()
      await page.getByRole('button', { name: '+ Nouveau devis', exact: true }).click()
      await refuserUnNombre(page, page.getByLabel('Quantité de la ligne 1'), '1,234.5')
    },
  },
  {
    dossier: 'd7', onglet: 'tva', nom: 'champ-nombre/tva',
    apres: async (page) => {
      const champ = page.locator('#tva-credit')
      await champ.waitFor({ timeout: 10000 })
      await refuserUnNombre(page, champ, 'abc')
      await champ.scrollIntoViewIfNeeded()
    },
  },
]

export const VISITES = [
  // L'onglet TVA sur le seul dossier assujetti tenu en trésorerie : sur le cabinet infirmier, exonéré,
  // il ne montrerait qu'un message, et la vérification ne verrait jamais la déclaration elle-même.
  ...ONGLETS.map((onglet) => ({ dossier: onglet === 'tva' ? 'd7' : 'd1', onglet, nom: onglet })),
  ...ONGLETS_ENGAGEMENT.map((onglet) => ({ dossier: 'd8', onglet, nom: `engagement/${onglet}` })),
  // LA FICHE D'UN DOCUMENT dans le volet (onglet Documents administratifs, 16/11/2026) : l'attestation, son aperçu, sa
  // catégorie et ses deux gestes ; à 1 440 et 1 280 pixels elle rétrécit le panneau central, en dessous elle se superpose.
  {
    dossier: 'd1', onglet: 'documents', nom: 'documents/fiche',
    apres: async (page) => {
      await page.getByText('attestation-vigilance-urssaf-2026.png').first().click()
      await page.locator('.fiche-document').waitFor({ timeout: 10000 })
    },
  },
  // La connexion bancaire, une récupération faite : l'aperçu de ce qui entrerait — son tableau, son
  // libellé long, ses boutons — n'apparaît qu'après un clic, donc aucune visite ordinaire ne le voit.
  {
    dossier: 'd1', onglet: 'banque', nom: 'banque/récupération',
    apres: (page) => page.getByRole('button', { name: 'Récupérer les mouvements' }).click(),
  },
  // Et un dossier sans banque, la liste des banques ouverte : le choix de la banque et de l'espace.
  {
    dossier: 'd2', onglet: 'banque', nom: 'banque/connecter',
    apres: (page) => page.getByRole('button', { name: 'Connecter une banque' }).click(),
  },
  // Le relevé entier : les pastilles d'un mouvement rapproché, affecté, ventilé ou réglé en groupe ne
  // paraissent pas sous « Non rapprochés », le filtre par défaut.
  {
    dossier: 'd1', onglet: 'banque', nom: 'banque/tous',
    apres: (page) => page.getByRole('button', { name: 'Tous', exact: true }).click(),
  },
  // LE MODE DE RÈGLEMENT D'UN MOUVEMENT (EXP58-Q1, `MODE_DE_REGLEMENT_PREVU` levé) dans la fiche du volet : le mode posé et le
  // choix qui le corrige, sur le prélèvement de l'opérateur (« Prélèvement » posé dans le faux Supabase).
  {
    dossier: 'd1', onglet: 'banque', nom: 'banque/mode-de-reglement',
    apres: async (page) => {
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      await page.locator('tr.clickable', { hasText: 'PRLV SEPA TELECOM PLUS' }).first().click()
      await page.getByRole('heading', { name: 'Mode de règlement' }).waitFor({ timeout: 10000 })
      await page.getByText(/^Posé : Prélèvement/).waitFor({ timeout: 10000 })
    },
  },
  // Le dossier assujetti : ses recettes du relevé, taxées ou sans taux — la pastille « TVA à choisir », le
  // taux d'une recette affectée —, leurs écritures au 445710, et le point de la Checklist qui les compte.
  {
    dossier: 'd7', onglet: 'banque', nom: 'assujetti/banque',
    apres: (page) => page.getByRole('button', { name: 'Tous', exact: true }).click(),
  },
  // Le STATUT DE TVA (ligne 28.5) : sa carte et celle de la facturation électronique, dans l'onglet TVA d'un dossier
  // exonéré, d'un dossier en franchise et d'un dossier à préciser — ouverte en édition —, puis celle d'un redevable
  // qu'on change ; le point « à préciser » du paramétrage de la Vue d'ensemble.
  { dossier: 'd1', onglet: 'tva', nom: 'statut/exonéré' },
  { dossier: 'd3', onglet: 'tva', nom: 'statut/franchise' },
  // La case du numéro de TVA intracommunautaire (décision du cabinet du 08/10/2026), que la carte ne propose qu'en édition,
  // à un dossier en franchise ou exonéré — ici cochée, avec le numéro que la carte calcule du SIREN du dossier. La route est
  // celle de la visite précédente, que la page ne recharge pas : la carte y est peut-être déjà en édition, et son bouton
  // « Changer le statut » alors absent.
  {
    dossier: 'd3', onglet: 'tva', nom: 'statut/franchise-modifier',
    apres: async (page) => {
      const changer = page.getByRole('button', { name: 'Changer le statut', exact: true })
      if (await changer.count()) await changer.click()
      await page.locator('#statut-tva-numero').waitFor({ timeout: 10000 })
    },
  },
  { dossier: 'd2', onglet: 'tva', nom: 'statut/à-préciser' },
  { dossier: 'd2', onglet: 'checklist', nom: 'statut/vue-d-ensemble' },
  {
    dossier: 'd7', onglet: 'tva', nom: 'statut/changer',
    apres: async (page) => {
      await page.getByRole('button', { name: 'Changer le statut', exact: true }).click()
      await page.getByRole('button', { name: 'Exonéré (art. 261 à 261 E du CGI)', exact: true }).click()
    },
  },
  { dossier: 'd7', onglet: 'ecritures', nom: 'assujetti/ecritures' },
  { dossier: 'd7', onglet: 'checklist', nom: 'assujetti/checklist' },
  // La carte « Espace client : ce qui a bougé » (étape B9b) : les gestes récents du titulaire de l'atelier (articles et clients créés
  // ou modifiés ces derniers jours, voir `ilYAJours` dans fauxSupabase.ts), listés sous leur phrase du compte. La visite attend la
  // fin de la lecture : sans elle, la carte ne montrerait que ses squelettes.
  {
    dossier: 'd7', onglet: 'checklist', nom: 'espace-client/journal',
    apres: (page) => page.locator('[role="list"][aria-label="Gestes du client"]').waitFor({ timeout: 10000 }),
  },
  // (Sur téléphone l'encart se replie en tuile : la ligne est dans la page mais cachée, d'où l'attente de sa présence, non de sa vue.)
  // L'encart « Facture électronique » du cabinet, avec la ligne « E-reporting » de C3 (la prochaine période de chaque objet, lue sur
  // les phases que la fonction de l'état rend) : l'atelier (d7) a un régime confirmé — ses ventes déclarées, ses achats et ses
  // paiements « prêts » — et le cabinet infirmier (d1) n'en a aucun, la phrase la plus longue. Chacune attend la fin de la lecture.
  {
    dossier: 'd7', onglet: 'checklist', nom: 'facture-electronique/ereporting-periodes',
    apres: (page) => page.locator('section.encart-fe .encart-fe-titre', { hasText: /^E-reporting$/ }).waitFor({ state: 'attached', timeout: 10000 }),
  },
  {
    dossier: 'd1', onglet: 'checklist', nom: 'facture-electronique/ereporting-sans-regime',
    apres: (page) => page.locator('section.encart-fe .encart-fe-titre', { hasText: /^E-reporting$/ }).waitFor({ state: 'attached', timeout: 10000 }),
  },
  // La carte « Saisies du cabinet » de Clôture (2035S4 et S5), derrière `SAISIES_2035_EXPORTEES` — le banc la lève par
  // `BANC_DRAPEAUX=SAISIES_2035_EXPORTEES` (vite.config.ts) ; baissée, la carte n'existe pas et les trois visites se disent « non jouées
  // (drapeau baissé) », hors du total (elles se comptaient jusqu'au 04/12/2026 comme fautes, sans rien qui déborde). Un champ par case
  // (seize, chacun sous sa phrase de la notice, les notes annexes de CC et CL) ; puis un montant illisible, dont le refus se dit
  // sous le bouton ; puis l'exercice validé de d9, qui ne montre que ce qu'il porte.
  {
    dossier: 'd1', onglet: 'cloture', nom: 'cloture/saisies-du-cabinet', drapeau: 'SAISIES_2035_EXPORTEES',
    apres: (page) => page.getByText(/^Saisies du cabinet — \d{4}$/).first().waitFor({ timeout: 10000 }),
  },
  {
    dossier: 'd1', onglet: 'cloture', nom: 'cloture/saisies-refus', drapeau: 'SAISIES_2035_EXPORTEES',
    apres: async (page) => {
      await page.getByText(/^Saisies du cabinet — \d{4}$/).first().waitFor({ timeout: 10000 })
      await page.locator('input[id^="saisie-"][id$="-CC"]').first().fill('douze euros cinquante')
      await page.getByText(/^Le montant de CC ne se lit pas/).first().waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd9', onglet: 'cloture', nom: 'cloture/saisies-figees', drapeau: 'SAISIES_2035_EXPORTEES',
    apres: async (page) => {
      await exercice('2025')(page)
      await page.getByText('Saisies du cabinet — 2025', { exact: true }).waitFor({ timeout: 10000 })
      await page.getByText(/^L’exercice 2025 est figé : ses saisies ne changent plus\./).waitFor({ timeout: 10000 })
    },
  },
  // « Publier au client » (C4a, ses écrans en C4b), sous la situation intermédiaire de Financement et derrière
  // `SITUATIONS_PUBLIEES_EXPORTEES` (baissé, la section n'existe pas et la visite le dit). La fenêtre de l'atelier (d7, assujetti) :
  // le refus dit avant le clic, sous le bouton grisé, et ses deux situations publiées en tableau. Puis, sur le cabinet infirmier
  // (d1, exonéré), les deux confirmations : celle de la publication et celle du retrait, qui nomment ce qui part.
  {
    dossier: 'd7', onglet: 'financement', nom: 'situations-publiees/fenetre', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await ouvrirLaSituation(page)
      await page.getByText(/^Ce dossier est assujetti à la TVA/).first().waitFor({ timeout: 10000 })
      await page.getByRole('button', { name: 'Retirer', exact: true }).first().waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd1', onglet: 'financement', nom: 'situations-publiees/confirmer-publication', fenetre: FENETRE_ARTICLE,
    apres: async (page) => {
      await ouvrirLaSituation(page)
      await page.getByRole('button', { name: /^(Publier cette situation|Remplacer la situation)/ }).click()
      // La confirmation elle-même : la fenêtre de la situation, dessous, est un dialogue elle aussi depuis le 02/12/2026.
      await page.locator(FENETRE_ARTICLE).first().waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd1', onglet: 'financement', nom: 'situations-publiees/confirmer-retrait', fenetre: FENETRE_ARTICLE,
    apres: async (page) => {
      await ouvrirLaSituation(page)
      await page.getByRole('button', { name: 'Retirer', exact: true }).first().click()
      // La confirmation elle-même : la fenêtre de la situation, dessous, est un dialogue elle aussi depuis le 02/12/2026.
      await page.locator(FENETRE_ARTICLE).first().waitFor({ timeout: 10000 })
    },
  },
  // Sa TVA LIQUIDÉE (lib/liquidationTva.ts) : la fiche du prélèvement rapproché de la déclaration du deuxième trimestre,
  // et celle du complément, à traiter, qui propose la même déclaration dont il paie exactement le reste. Une fiche ne
  // s'ouvre que sur un clic.
  {
    dossier: 'd7', onglet: 'banque', nom: 'assujetti/paiement-tva',
    apres: async (page) => {
      await page.getByRole('button', { name: 'Tous', exact: true }).click()
      await page.locator('tr.clickable', { hasText: 'DGFIP TVA 2T2026' }).first().click()
    },
  },
  // La page ne se recharge pas d'une visite à l'autre : la fiche du prélèvement est encore ouverte, et sous 1 280 pixels
  // le volet se pose sur le relevé. On la ferme d'abord, comme on le ferait à la main.
  {
    dossier: 'd7', onglet: 'banque', nom: 'assujetti/complément-tva',
    apres: async (page) => {
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      await page.locator('tr.clickable', { hasText: 'DGFIP COMPLEMENT TVA' }).first().click()
    },
  },
  // Sa Clôture : la concordance de la 2035 avec les écritures, dont le bien sans nature est l'écart.
  { dossier: 'd7', onglet: 'cloture', nom: 'assujetti/cloture' },
  // Le dossier basculé (d12) : sa Clôture porte le volet social d'une profession relevant de la CIPAV (ligne 27.1,
  // `PROFESSIONS_CIPAV_PREVUES` levé le 11/11/2026), et son onglet Factures la section « Factures de l'ancien logiciel »
  // (A8d2b, `IMPORT_DES_FACTURES_OFFERT` levé le même jour).
  { dossier: 'd12', onglet: 'cloture', nom: 'cipav/cloture' },
  { dossier: 'd12', onglet: 'factures', nom: 'import/factures-de-l-ancien-logiciel' },
  // L'IMPORT D'UN RELEVÉ PAR FICHIER (MVP, 28/11/2026), que le banc n'ouvrait pas : un CSV FICTIF à cinq colonnes — Débit, Crédit
  // et le solde courant, une ligne « SOLDE PRECEDENT » —, son aperçu, les listes de choix des colonnes sous leur titre d'en-tête et ce
  // que l'import lira, ramenés à l'écran. Le fichier est donné à la page : rien ne s'importe tant qu'on ne clique pas.
  {
    dossier: 'd1', onglet: 'banque', nom: 'import/releve-csv',
    apres: async (page) => {
      const carte = page.locator('.card', { hasText: 'Importer un relevé bancaire' }).first()
      await carte.locator('input[type=file]').first().setInputFiles({
        name: 'releve-fictif-octobre.csv', mimeType: 'text/csv',
        buffer: Buffer.from('Date;Libellé;Débit;Crédit;Solde\n01/10/2026;SOLDE PRECEDENT;;;1 000,00\n'
          + '02/10/2026;VIR CPAM REMBOURSEMENTS SEPT;;1 250,40;2 250,40\n05/10/2026;CB PHARMACIE CENTRALE;45,90;;2 204,50\n'),
      })
      await carte.getByText('Ce que l’import lira').waitFor({ timeout: 10000 })
      await carte.locator('#colDate').scrollIntoViewIfNeeded()
    },
  },
  // Le registre des immobilisations déplié : le tableau d'amortissement d'un bien, le formulaire qui le
  // modifie et celui d'une nature n'apparaissent qu'après un clic. Puis un bien sans nature et plusieurs
  // candidates (dossier assujetti), et une dotation d'un exercice fini qui manque (engagement).
  {
    dossier: 'd1', onglet: 'immobilisations', nom: 'immobilisations/tableau',
    apres: (page) => page.getByRole('button', { name: 'Tableau', exact: true }).first().click(),
  },
  {
    dossier: 'd1', onglet: 'immobilisations', nom: 'immobilisations/modifier',
    apres: (page) => page.getByRole('button', { name: 'Modifier', exact: true }).first().click(),
  },
  {
    dossier: 'd1', onglet: 'immobilisations', nom: 'immobilisations/nature',
    apres: (page) => page.getByRole('button', { name: '+ Nature', exact: true }).first().click(),
  },
  // LE CUMUL REPRIS D'UN BIEN (EXP58-Q5, `CUMUL_REPRIS_PREVU` levé) : le formulaire d'un bien repris, son champ « Amortissements
  // cumulés au 31/12/2025 » et sa phrase.
  {
    dossier: 'd1', onglet: 'immobilisations', nom: 'immobilisations/bien-repris',
    apres: async (page) => {
      await page.getByRole('button', { name: 'Ajouter un bien repris', exact: true }).click()
      await page.getByText(/^Amortissements cumulés au /).first().waitFor({ timeout: 10000 })
    },
  },
  // LE PLAN DE TRÉSORERIE ET « PUBLIER AU CLIENT » (C8-Q2, `PREVISIONS_PUBLIEES_PREVUES` levé) : la ligne de raccord du plan, puis,
  // sous les échéances, l'avertissement d'un raccord de plus de 31 jours (la banque du faux Supabase s'arrête au 25/09/2026), le
  // bouton qui remplace la prévision publiée au client et son geste « Retirer ». Le plan est la deuxième « Générer » de l'onglet.
  {
    dossier: 'd1', onglet: 'financement', nom: 'financement/plan-publier', fenetre: FENETRE_ARTICLE_OU_PLAN,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('button', { name: 'Générer', exact: true }).nth(1).click()
      await page.getByRole('heading', { name: 'Publier au client' }).waitFor({ timeout: 10000 })
      await page.getByText(/^La banque n’est à jour dans les comptes qu’au /).waitFor({ timeout: 10000 })
      await page.getByRole('button', { name: /^Remplacer la prévision publiée le /, }).waitFor({ timeout: 10000 })
    },
  },
  { dossier: 'd7', onglet: 'immobilisations', nom: 'assujetti/immobilisations' },
  { dossier: 'd8', onglet: 'immobilisations', nom: 'engagement/immobilisations' },
  // La VALIDATION d'un exercice : la kinésithérapeute, dont 2025 est validé — la carte de l'exercice validé et son
  // empreinte vérifiée, puis ce que la validation fige dans chaque écran — et 2026 en cours ; l'ostéopathe, dont 2025
  // est validable ; la société en engagement, que sa dotation 2025 manquante bloque. L'exercice 2025 se choisit dans
  // l'en-tête du dossier.
  { dossier: 'd9', onglet: 'cloture', nom: 'validation/en-cours' },
  { dossier: 'd9', onglet: 'cloture', nom: 'validation/validé', apres: exercice('2025') },
  {
    dossier: 'd9', onglet: 'cloture', nom: 'validation/empreinte',
    apres: async (page) => {
      await exercice('2025')(page)
      await page.getByRole('button', { name: 'Vérifier l’empreinte', exact: true }).click()
    },
  },
  { dossier: 'd10', onglet: 'cloture', nom: 'validation/validable', apres: exercice('2025') },
  { dossier: 'd8', onglet: 'cloture', nom: 'validation/bloquée', apres: exercice('2025') },
  { dossier: 'd9', onglet: 'ecritures', nom: 'figé/ecritures', apres: exercice('2025') },
  {
    dossier: 'd9', onglet: 'banque', nom: 'figé/banque',
    apres: async (page) => {
      await exercice('2025')(page)
      await page.getByRole('button', { name: 'Tous', exact: true }).click()
    },
  },
  {
    dossier: 'd9', onglet: 'pieces', nom: 'figé/fiche',
    apres: async (page) => {
      await exercice('2025')(page)
      await page.getByRole('cell', { name: 'Assurance Pro Santé' }).first().click()
    },
  },
  {
    dossier: 'd9', onglet: 'immobilisations', nom: 'figé/immobilisations',
    apres: (page) => page.getByRole('button', { name: 'Tableau', exact: true }).first().click(),
  },
  // La carte Véhicules suit l'exercice du dossier, que les visites précédentes ont déjà mis sur 2025 (la page ne se
  // recharge pas d'une visite à l'autre) ; sinon, elle propose elle-même « 2025 · 1 ».
  {
    dossier: 'd9', onglet: 'informations', nom: 'figé/véhicules',
    apres: async (page) => {
      const bouton = page.getByRole('button', { name: /^2025 ·/ })
      if (await bouton.count()) await bouton.first().click()
    },
  },
  { dossier: 'd9', onglet: 'cotisations', nom: 'figé/cotisations' },
  // L'ÉCHÉANCE PAYÉE DEPUIS LE COMPTE PERSONNEL (ligne 26.6, phase C) : la fenêtre de l'appel d'octobre, une date saisie —
  // la phrase de confirmation, la plus longue, qui nomme l'échéance, les comptes et l'exercice. Mesurée contre sa carte.
  {
    dossier: 'd1', onglet: 'cotisations', nom: 'cotisations/compte-personnel', fenetre: 'div[role="dialog"]',
    apres: async (page) => {
      await page.getByRole('button', { name: 'Payée depuis le compte personnel…' }).first().click()
      await page.getByLabel('Date du paiement').fill('2026-10-06')
      await page.getByRole('button', { name: 'Déclarer le paiement' }).waitFor({ timeout: 10000 })
    },
  },
  { dossier: 'd9', onglet: 'virements', nom: 'figé/virements' },
  // Le REPORT DES SOLDES (ligne 34) : l'ouverture que la validation de l'ostéopathe écrira, ses soldes dépliés dans la
  // carte ; puis l'exercice 2026 de la kinésithérapeute, ouvert par ses soldes reportés, et celui de l'ostéopathe, qui
  // attend la validation de 2025.
  {
    dossier: 'd10', onglet: 'cloture', nom: 'report/aperçu',
    apres: async (page) => {
      await exercice('2025')(page)
      await page.getByText('Voir les soldes reportés').first().click()
    },
  },
  { dossier: 'd9', onglet: 'ecritures', nom: 'report/écritures', apres: exercice('2026') },
  { dossier: 'd9', onglet: 'statistiques', nom: 'report/balance', apres: exercice('2026') },
  { dossier: 'd10', onglet: 'ecritures', nom: 'report/en-attente', apres: exercice('2026') },
  { dossier: 'd10', onglet: 'statistiques', nom: 'report/en-attente-balance', apres: exercice('2026') },
  // LE BILAN (ligne 33, lib/bilan.ts) : celui de la société en engagement pour 2025, son premier exercice — l'écran de studio
  // et sa dette au 404000 —, celui de la kinésithérapeute pour 2026, ouvert par ses soldes reportés, l'exercice de l'ostéopathe
  // qui attend la validation de 2025, et le détail par compte du cabinet infirmier, déplié — ses listes, ses libellés longs.
  { dossier: 'd8', onglet: 'bilan', nom: 'bilan/engagement-2025', apres: exercice('2025') },
  // LA RÉVISION DES SOLDES (ligne 41, étape R3) : la kinésithérapeute, dont 2025 est validé et porte trois décisions — un solde
  // accepté sur motif, un bien justifié par sa facture, une anomalie à revoir — ; le panneau « justifier » de la banque, puis
  // celui du bien, son historique et sa citation ; l'ostéopathe, dont 2025 attend ses décisions, et son 2026 en cours.
  { dossier: 'd9', onglet: 'revision', nom: 'revision/validé', apres: exercice('2025') },
  {
    dossier: 'd9', onglet: 'revision', nom: 'revision/panneau',
    apres: async (page) => {
      await exercice('2025')(page)
      await page.getByRole('button', { name: 'Ouvrir le compte 512000', exact: true }).click()
    },
  },
  {
    dossier: 'd9', onglet: 'revision', nom: 'revision/historique',
    apres: async (page) => {
      // La page ne se recharge pas : le panneau de la visite précédente est encore ouvert, et sous 1 280 pixels il se pose
      // sur les cartes. On le ferme d'abord, comme on le ferait à la main.
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      await exercice('2025')(page)
      await page.getByRole('button', { name: 'Ouvrir le compte 218300', exact: true }).click()
    },
  },
  // LES CYCLES DE LA RÉVISION (étape R4, phase C) : le panneau d'un cycle conclu et revu — son programme exécuté, son
  // journal, sa revue —, puis celui de la synthèse, dont la conclusion est longue et que les autres cycles retiennent.
  {
    dossier: 'd9', onglet: 'revision', nom: 'revision/cycle',
    apres: async (page) => {
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      await exercice('2025')(page)
      await page.getByRole('button', { name: 'Ouvrir le cycle Trésorerie', exact: true }).click()
    },
  },
  {
    dossier: 'd9', onglet: 'revision', nom: 'revision/cycle-ensemble',
    apres: async (page) => {
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      await exercice('2025')(page)
      await page.getByRole('button', { name: 'Ouvrir le cycle Ensemble', exact: true }).click()
    },
  },
  // LA REVUE ANALYTIQUE (étape R5, phase C) : la section de la kinésithérapeute — un seuil remplacé, son tableau face aux repères
  // de 2024, les recettes mois par mois —, le panneau d'une ligne expliquée, puis celui d'une ligne « à revoir » (ses chiffres ont
  // changé depuis son explication).
  {
    dossier: 'd9', onglet: 'revision', nom: 'revision/revue-ligne',
    apres: async (page) => {
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      await exercice('2025')(page)
      await page.getByRole('button', { name: 'Ouvrir la ligne Total des recettes', exact: true }).click()
    },
  },
  {
    dossier: 'd9', onglet: 'revision', nom: 'revision/revue-à-revoir',
    apres: async (page) => {
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      await exercice('2025')(page)
      await page.getByRole('button', { name: 'Revoir la ligne Résultat', exact: true }).click()
    },
  },
  { dossier: 'd10', onglet: 'revision', nom: 'revision/à-justifier', apres: exercice('2025') },
  { dossier: 'd10', onglet: 'revision', nom: 'revision/en-cours', apres: exercice('2026') },
  // LE DOSSIER PERMANENT (étape R7, phase C) : la section de la kinésithérapeute — une lettre de mission en deux versions au titre
  // LONG, un bail dont la citation a perdu son empreinte, une description sans date, un contrat retiré, l'information sur
  // l'organisation comptable —, puis les deux volets : « Consigner une entrée » (avec la recherche d'une pièce à citer) et la
  // « Nouvelle version » de la lettre au long titre.
  { dossier: 'd9', onglet: 'revision', nom: 'revision/dossier-permanent', apres: exercice('2025') },
  {
    dossier: 'd9', onglet: 'revision', nom: 'revision/dossier-permanent-consigner',
    apres: async (page) => {
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      await exercice('2025')(page)
      await page.getByRole('button', { name: 'Consigner une entrée', exact: true }).click()
      await page.getByPlaceholder('Chercher un justificatif, un document…').fill('SCI')
    },
  },
  {
    dossier: 'd9', onglet: 'revision', nom: 'revision/dossier-permanent-version',
    apres: async (page) => {
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      await exercice('2025')(page)
      await page.getByRole('button', { name: /^Nouvelle version de Lettre de mission reconduite/ }).click()
    },
  },
  // R7C2 : le dossier permanent sous « Toutes » (aucun exercice choisi : la partie annuelle demande d'en choisir un, la section
  // s'offre et regarde AUJOURD'HUI), puis la « Nouvelle version » du contrat dont la citation a CHANGÉ (l'état de la citation, le
  // dire avant le clic, le bouton grisé tant que rien ne diffère), puis le même volet une fois le titre modifié.
  {
    dossier: 'd9', onglet: 'revision', nom: 'revision/dossier-permanent-toutes',
    apres: async (page) => {
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      await page.getByRole('tab', { name: 'Toutes', exact: true }).first().click()
      await page.waitForTimeout(400)
    },
  },
  {
    dossier: 'd9', onglet: 'revision', nom: 'revision/dossier-permanent-version-changee',
    apres: async (page) => {
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      await page.getByRole('tab', { name: 'Toutes', exact: true }).first().click()
      await page.getByRole('button', { name: /^Nouvelle version de Contrat d’assurance/ }).click()
    },
  },
  {
    dossier: 'd9', onglet: 'revision', nom: 'revision/dossier-permanent-version-changee-modifiee',
    apres: async (page) => {
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      await page.getByRole('tab', { name: 'Toutes', exact: true }).first().click()
      await page.getByRole('button', { name: /^Nouvelle version de Contrat d’assurance/ }).click()
      await page.getByLabel('Titre').fill('Contrat d’assurance de responsabilité civile professionnelle, avenant de 2026')
    },
  },
  { dossier: 'd9', onglet: 'bilan', nom: 'bilan/report', apres: exercice('2026') },
  // La COLONNE DE L'EXERCICE PRÉCÉDENT (2025 validé ouvre 2026) : une colonne de plus à chaque tableau, et le détail par
  // compte déplié, où chaque montant porte celui de 2025 entre parenthèses.
  {
    dossier: 'd9', onglet: 'bilan', nom: 'bilan/report-détail',
    apres: async (page) => {
      await exercice('2026')(page)
      await page.getByText('Détail par compte').click()
    },
  },
  { dossier: 'd10', onglet: 'bilan', nom: 'bilan/en-attente', apres: exercice('2026') },
  {
    dossier: 'd1', onglet: 'bilan', nom: 'bilan/détail',
    apres: async (page) => {
      await exercice('2026')(page)
      await page.getByText('Détail par compte').click()
    },
  },
  // Le LETTRAGE FAIT À LA MAIN dans les comptes de tiers de la société en engagement : la barre qui lettre ensemble
  // n'apparaît qu'une pièce cochée — seule, elle demande la suivante ; à deux, elle dit le reste et offre le bouton.
  // L'exercice en cours se rechoisit : les visites de la validation ont laissé 2025 dans l'en-tête.
  {
    dossier: 'd8', onglet: 'statistiques', nom: 'lettrage/une-pièce',
    apres: async (page) => {
      await exercice('2026')(page)
      await page.getByRole('checkbox', { name: /Cocher corsaire-facture-0828/ }).first().check()
    },
  },
  {
    dossier: 'd8', onglet: 'statistiques', nom: 'lettrage/deux-pièces',
    apres: async (page) => {
      await exercice('2026')(page)
      await page.getByRole('checkbox', { name: /Cocher corsaire-facture-0828/ }).first().check()
      await page.getByRole('checkbox', { name: /Cocher corsaire-avoir-0920/ }).first().check()
    },
  },
  // La PLATEFORME DU CLIENT (ligne 28.5) : sa fenêtre après une recherche — le plan d'import, un nom de fichier long,
  // l'avertissement de double import —, puis le formulaire qui relie celle d'un dossier sans SIRET, prérempli pour
  // Super PDP, et la fiche d'une facture reçue. La fenêtre est SUPERPOSÉE à l'écran : elle se mesure contre sa propre
  // carte (`fenetre`), pas contre le panneau central, qu'elle n'a pas à tenir. Les deux visites changent de dossier
  // entre elles, ce qui referme la fenêtre.
  {
    dossier: 'd1', onglet: 'pieces', nom: 'plateforme/recherche', fenetre: '.plateforme-client',
    apres: async (page) => {
      await page.getByRole('button', { name: 'Plateforme du client', exact: true }).click()
      await page.getByRole('button', { name: 'Chercher les nouvelles factures', exact: true }).click()
    },
  },
  {
    dossier: 'd2', onglet: 'pieces', nom: 'plateforme/relier', fenetre: '.plateforme-client',
    apres: async (page) => {
      await page.getByRole('button', { name: 'Plateforme du client', exact: true }).click()
      await page.getByRole('button', { name: 'Relier la plateforme du client', exact: true }).click()
      await page.getByRole('button', { name: 'Préremplir pour Super PDP', exact: true }).click()
    },
  },
  {
    dossier: 'd1', onglet: 'pieces', nom: 'plateforme/fiche',
    apres: (page) => page.getByRole('cell', { name: 'Laboratoire Biosanté Provence' }).first().click(),
  },
  // LA VENTE COMPTÉE DEUX FOIS (ligne 28.6) : la fiche d'une pièce jumelle de F2026-0013 que porte aussi une autre pièce —
  // sa pastille, ce qu'elle veut dire, et le nom de fichier long de l'autre pièce. La fiche de la visite d'avant est encore
  // ouverte (même route), et sur téléphone elle couvre la liste : on la ferme d'abord.
  {
    dossier: 'd1', onglet: 'pieces', nom: 'jumelle/fiche',
    apres: async (page) => {
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      await page.getByRole('cell', { name: 'Résidence Les Cèdres SAS' }).first().click()
    },
  },
  // LA FICHE « FOURNISSEUR ÉTABLI HORS DE FRANCE » (ligne 28.5, e-reporting, étape e3) : celle d'un abonnement en dollars,
  // deux versions, l'identifiant et la ventilation ; puis la SAISIE de celle d'un studio établi au Portugal — ses
  // propositions et leurs extraits, ses champs en rangées, le refus dit avant le clic —, qui ne paraît qu'au clic.
  {
    dossier: 'd1', onglet: 'pieces', nom: 'hors-de-france/fiche',
    apres: async (page) => {
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      await page.getByRole('cell', { name: 'Nuage Logiciel Ltd' }).first().click()
      await page.getByText('Versions précédentes (1)').first().click()
    },
  },
  {
    dossier: 'd1', onglet: 'pieces', nom: 'hors-de-france/saisie',
    apres: async (page) => {
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      await page.getByRole('cell', { name: 'Studio Lumière Lisboa' }).first().click()
      await page.getByRole('button', { name: 'Saisir la fiche', exact: true }).click()
      await page.getByLabel('Pays du fournisseur').selectOption('US')
    },
  },
  // LES FACTURES ÉMISES (ligne 28.5, étape c4) : le tableau de l'onglet est mesuré par la visite ordinaire, mais ce que
  // l'étape a ajouté ne paraît qu'à un clic, dans une fenêtre. Chacune est SUPERPOSÉE : elle se mesure contre sa propre carte
  // (`fenetre`), pas contre le panneau central. Les quatre visites du cabinet infirmier restent sur la MÊME route, que la page ne recharge pas :
  // la fenêtre de l'une serait encore ouverte à l'arrivée de la suivante, et son voile interceptant le clic, celui-ci
  // expirerait. Chacune commence donc par fermer ce qui est ouvert (`fermerLesFenetres`), comme on le ferait à la main.
  //
  // Le formulaire d'une facture neuve, tous ses champs ouverts : un organisme public (SIREN, adresse de facturation
  // électronique, code service, numéro d'engagement), des biens et des services sur une période, livrés ailleurs
  // (adresse, code postal, ville, pays). Laissé vide, il montre aussi ce qu'il refuse et ce qui empêcherait la facture de partir.
  {
    dossier: 'd1', onglet: 'factures', nom: 'factures/nouvelle', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('button', { name: '+ Nouvelle facture', exact: true }).click()
      await page.locator('select#type-client').selectOption('organisme_public')
      await page.locator('select#nature-operation').selectOption('mixte')
      await page.locator('select#prestation').selectOption('periode')
      await page.locator('#livraison-ailleurs').check()
      await page.locator('#livraison-pays').waitFor({ timeout: 10000 })
    },
  },
  // L'aperçu imprimable de la facture à l'organisme public : son nom très long, ses mentions (SIREN, opérations, période, code
  // service, numéro d'engagement) et son tableau de lignes.
  {
    dossier: 'd1', onglet: 'factures', nom: 'factures/apercu', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await boutonDeFacture(page, 'F2026-0012', 'Aperçu').click()
      await page.getByRole('cell', { name: /Soins infirmiers à domicile/ }).waitFor({ timeout: 10000 })
    },
  },
  // L'aperçu d'une facture qui a FIGÉ ses mentions (étape A7b) : son logo vérifié, l'identité de l'entrepreneur individuel et
  // sa longue mention de l'Ordre, l'unité et la référence de chaque ligne, les conditions de paiement, le RIB, le pied de page.
  {
    dossier: 'd1', onglet: 'factures', nom: 'factures/apercu-figee', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await boutonDeFacture(page, 'F2026-0015', 'Aperçu').click()
      await page.getByAltText('Logo').waitFor({ timeout: 10000 })
    },
  },
  // La transmission de la même facture : son dépôt refusé, au détail long, et son envoi par Super PDP sans issue connue
  // depuis plus d'un quart d'heure — le bouton « Abandonner », que seule cette transmission-là offre.
  {
    dossier: 'd1', onglet: 'factures', nom: 'factures/transmettre', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await boutonDeFacture(page, 'F2026-0012', 'Transmettre').click()
      await page.getByRole('button', { name: 'Abandonner', exact: true }).waitFor({ timeout: 10000 })
    },
  },
  // Et celle d'une facture partie par Super PDP : l'historique de ses statuts, et « Actualiser le statut Super PDP ».
  {
    dossier: 'd1', onglet: 'factures', nom: 'factures/super-pdp', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await boutonDeFacture(page, 'F2026-0013', 'Transmettre').click()
      await page.getByText('Facture acceptée par le destinataire').waitFor({ timeout: 10000 })
    },
  },
  // LA FACTURE D'UN REDEVABLE QUE RIEN N'A TRANSMISE (dossier d7, 08/10/2026). Toutes celles du cabinet infirmier sont à 0 %,
  // exonérées, et déjà parties ou refusées : le banc ne voyait ni un aperçu qui imprime le numéro de TVA de l'émetteur, ni ce
  // que la fenêtre de transmission offre à une facture jamais envoyée. La route change de dossier : la fenêtre de la visite
  // précédente est refermée, mais `fermerLesFenetres` ne coûte rien.
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/apercu-redevable', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await boutonDeFacture(page, 'F2026-0007', 'Aperçu').click()
      await page.getByText(/N° TVA intracommunautaire FR/).waitFor({ timeout: 10000 })
    },
  },
  // Sa fenêtre de transmission : aucune transmission à lister, ses deux canaux reliés — « Envoyer par Super PDP » et
  // « Déposer sur… » s'ajoutent à « Fermer » dans la rangée du bas, la plus chargée de la fenêtre. On attend le DERNIER
  // des boutons, qui n'apparaît qu'une fois les deux canaux relus.
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/transmettre-neuve', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await boutonDeFacture(page, 'F2026-0007', 'Transmettre').click()
      await page.getByRole('button', { name: /^Déposer sur / }).waitFor({ timeout: 10000 })
    },
  },
  // LES ENCAISSEMENTS DE LA MÊME FACTURE (ligne 28.5, étape d3) : la pastille « Encaissée en partie — … sur … » de la liste,
  // puis la fenêtre — l'obligation refusée d'une facture mixte, le reste par taux, deux encaissements dont un retiré (huit
  // colonnes repliées en fiches), la saisie, ses deux tableaux et le refus dit avant le clic. On attend le bouton
  // d'enregistrement, le dernier à paraître, une fois tout relu.
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/encaissements', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await boutonDeFacture(page, 'F2026-0007', 'Encaissements').click()
      await page.getByRole('button', { name: 'Enregistrer l’encaissement', exact: true }).waitFor({ timeout: 10000 })
    },
  },
  // LA DÉCLARATION DE SES ENCAISSEMENTS (ligne 28.5, étape d4), sur F2026-0008, acceptée par la plateforme du client : la
  // colonne « Déclaration » — déclaré avec une note longue, contre-passé, une contre-passation et un chèque à déclarer —,
  // puis l'étape « Déclaré sur la plateforme » du chèque (ce qu'il faut saisir, la vérification du refus de l'acheteur,
  // la note), celle de la contre-passation (ses montants négatifs, son motif en commentaire), et le formulaire
  // « Contre-passer » du virement déclaré. On attend le bouton de l'étape, le dernier à paraître.
  ...[
    { nom: 'factures/declarer', bouton: 'Déclaré sur la plateforme', rang: 'last', attendu: 'Inscrire la déclaration' },
    { nom: 'factures/declarer-contre-passation', bouton: 'Déclaré sur la plateforme', rang: 'first', attendu: 'Inscrire la déclaration' },
    { nom: 'factures/contre-passer', bouton: 'Contre-passer', rang: 'first', attendu: 'Enregistrer la contre-passation' },
  ].map(({ nom, bouton, rang, attendu }) => ({
    dossier: 'd7', onglet: 'factures', nom, fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await boutonDeFacture(page, 'F2026-0008', 'Encaissements').click()
      await page.getByRole('button', { name: bouton, exact: true })[rang]().click()
      await page.getByRole('button', { name: attendu, exact: true }).waitFor({ timeout: 10000 })
    },
  })),
  // LE CYCLE DE VIE DES FACTURES ÉMISES (ligne 28.5, étape d7, phase C). L'onglet après « Lire les statuts de la
  // plateforme » : la rangée qui nomme la plateforme, le bilan du relevé — un refus en tête, ses données écartées, un 601
  // et son détail long, un échec —, et les pastilles « Cycle de vie · … » des factures. Puis F2026-0009, refusée par
  // l'acheteur : sa transmission refusée avant le clic, et ses encaissements (ses statuts, le refus en tête). Enfin la
  // fenêtre de la plateforme du cabinet infirmier après « Relire les statuts depuis le début », dont la confirmation est
  // acceptée comme on l'accepterait à la main.
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/statuts-relevés',
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('button', { name: 'Lire les statuts de la plateforme', exact: true }).click()
      await page.getByRole('heading', { name: /^Statuts lus sur / }).waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/refusée-transmettre', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await boutonDeFacture(page, 'F2026-0009', 'Transmettre').click()
      await page.getByText(/^Refusée sur la plateforme du client/).waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/refusée-encaissements', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await boutonDeFacture(page, 'F2026-0009', 'Encaissements').click()
      await page.getByText('Statuts lus sur la plateforme du client', { exact: true }).waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd1', onglet: 'pieces', nom: 'plateforme/relire-statuts', fenetre: '.plateforme-client',
    apres: async (page) => {
      page.once('dialog', (d) => d.accept())
      await page.getByRole('button', { name: 'Plateforme du client', exact: true }).click()
      await page.getByRole('button', { name: 'Relire les statuts depuis le début', exact: true }).click()
      await page.getByRole('heading', { name: /^Statuts lus sur / }).waitFor({ timeout: 10000 })
    },
  },
  // « MA BANQUE », CÔTÉ CABINET (espace client, étape P9b) : la fiche d'un mouvement du cabinet infirmier pour lequel le
  // client a proposé une pièce — en tête, ses signaux, une proposition retirée —, le fil (une question, une réponse longue)
  // et « Demander au client » ; plein écran sur téléphone. Puis le relevé filtré sur « Proposés par le client ». La page ne
  // se recharge pas d'une visite à l'autre : un volet resté ouvert se ferme d'abord.
  {
    dossier: 'd1', onglet: 'banque', nom: 'banque/proposé-par-le-client',
    apres: async (page) => {
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      await page.locator('tr.clickable', { hasText: 'PRLV SEPA GARAGE DU CENTRE' }).first().click()
      await page.getByRole('heading', { name: 'Pièce proposée par le client' }).waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd1', onglet: 'banque', nom: 'banque/filtre-proposés',
    apres: async (page) => {
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      await page.getByRole('checkbox', { name: 'Proposés par le client' }).check()
    },
  },
  // « RÈGLEMENTS » (espace client, étape A3) : la vue de l'onglet Factures de l'atelier — ses filtres, ses totaux par moyen et
  // par mois, et la liste de tous ses encaissements (neuf colonnes repliées en fiches), la contre-passation négative, le
  // retiré, la déclaration et son détail long. On attend le tableau, le dernier à paraître, une fois tout lu.
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/règlements',
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('tab', { name: 'Règlements', exact: true }).click()
      await page.getByRole('table', { name: 'Règlements' }).waitFor({ timeout: 10000 })
    },
  },
  // « ARTICLES » (espace client, étape A2a) : le catalogue de l'atelier (d7) dans la vue « Articles » de l'onglet Factures — six
  // articles fictifs dont un prix à six décimales, une désignation et une description longues, une référence absente —, avec
  // « par le client » sur ceux que son titulaire a créés ou retirés en dernier ; puis le filtre « Retirés » ; puis la saisie
  // d'un article neuf (une désignation longue, une référence refusée, le refus du module dit avant le clic) et celle d'un
  // article lu à modifier. Chaque visite choisit sa vue : la page ne se recharge pas entre deux visites du même onglet.
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/articles',
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('tab', { name: 'Articles', exact: true }).click()
      await page.getByRole('table', { name: 'Articles' }).waitFor({ timeout: 10000 })
      // Les accès du dossier se lisent à part : « par le client » paraît quand ils sont revenus.
      await page.getByText('par le client').first().waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/articles-retirés',
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('tab', { name: 'Articles', exact: true }).click()
      await page.getByRole('table', { name: 'Articles' }).waitFor({ timeout: 10000 })
      await page.getByRole('checkbox', { name: 'Retirés', exact: true }).check()
      await page.getByText(/^Retiré le /).first().waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/articles-nouveau', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('tab', { name: 'Articles', exact: true }).click()
      await page.getByRole('button', { name: '+ Nouvel article', exact: true }).click()
      await page.locator('#article-designation').fill('Intervention de dépannage en urgence, déplacement, main-d’œuvre et fournitures courantes comprises, le soir et le week-end')
      await page.locator('#article-reference').fill('CONS-H')
      await page.locator('#article-prix').fill('douze')
      await page.getByText(/^La référence « CONS-H » est déjà celle/).waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/articles-modifier', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('tab', { name: 'Articles', exact: true }).click()
      await page.locator('tr', { hasText: 'AUDIT-FORFAIT' }).getByRole('button', { name: 'Modifier', exact: true }).click()
      await page.getByRole('heading', { name: 'Modifier l’article' }).waitFor({ timeout: 10000 })
    },
  },
  // « CLIENTS » (espace client, étape A4b1) : le fichier des clients de l'atelier (d7) dans la vue « Clients » de l'onglet Factures —
  // sept clients fictifs en cours ou retirés (une entreprise à l'e-mail long, un organisme public à code service, une association avec
  // son SIREN seul, un particulier au nom très long, un client établi hors de France, deux retirés) et UN EFFACÉ qui ne doit paraître
  // nulle part —, avec « par le client » sur ceux que son titulaire a créés ou retirés en dernier ; puis le filtre « Retirés » ; puis la
  // saisie d'un client neuf (un organisme public, le SIRET d'un autre refusé, le refus du module dit avant le clic), celle d'un client lu
  // à modifier, et la confirmation de l'effacement. Chaque visite choisit sa vue : la page ne se recharge pas entre deux visites du même
  // onglet — la visite suivante qui veut les factures (`ouvrirLaFacture`) reprend la vue « Factures ».
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/clients',
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('tab', { name: 'Clients', exact: true }).click()
      await page.getByRole('table', { name: 'Clients' }).waitFor({ timeout: 10000 })
      // Les accès du dossier se lisent à part : « par le client » paraît quand ils sont revenus.
      await page.getByText('par le client').first().waitFor({ timeout: 10000 })
      // Un contact effacé ne se montre jamais.
      if ((await page.getByText(/Contact effacé/).count()) > 0) throw new Error('un contact effacé paraît dans la liste des clients')
    },
  },
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/clients-retirés',
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('tab', { name: 'Clients', exact: true }).click()
      await page.getByRole('table', { name: 'Clients' }).waitFor({ timeout: 10000 })
      await page.getByRole('checkbox', { name: 'Retirés', exact: true }).check()
      await page.getByText(/^Retiré le /).first().waitFor({ timeout: 10000 })
      if ((await page.getByText(/Contact effacé/).count()) > 0) throw new Error('un contact effacé paraît sous « Retirés »')
    },
  },
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/clients-nouveau', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('tab', { name: 'Clients', exact: true }).click()
      await page.getByRole('button', { name: '+ Nouveau client', exact: true }).click()
      await page.locator('#contact-nom').fill('Service des achats d’une communauté de communes fictive, nom volontairement long pour éprouver le passage à la ligne')
      await page.locator('#contact-type').selectOption('organisme_public')
      await page.locator('#contact-adresse').fill('Hôtel de la communauté, place de la Mairie, 13999 Démoville')
      await page.locator('#contact-siren').fill('123456782')
      await page.locator('#contact-siret').fill('12345678200010')
      await page.getByText(/^Le SIRET « 12345678200010 » est déjà celui du contact « Société Alpha Conseil »/).waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/clients-modifier', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('tab', { name: 'Clients', exact: true }).click()
      await page.locator('tr', { hasText: 'Commune de Démoville' }).getByRole('button', { name: 'Modifier', exact: true }).click()
      await page.getByRole('heading', { name: 'Modifier le client' }).waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/clients-effacer', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('tab', { name: 'Clients', exact: true }).click()
      await page.locator('tr', { hasText: 'Commune de Démoville' }).getByRole('button', { name: 'Effacer', exact: true }).click()
      await page.getByRole('alertdialog').getByRole('heading', { name: /^Effacer le client/ }).waitFor({ timeout: 10000 })
    },
  },
  // Le cabinet infirmier (d1), dossier de SOINS : la ligne d'information au-dessus de la liste, le signalement d'un particulier et
  // d'un client établi hors de France rangés avant le passage aux soins (A4-Q4), « Effacer » offert ; puis, sous « Retirés », un
  // particulier retiré dont « Reprendre » est grisé ; puis la fenêtre d'un particulier rangé avant, qui dit son refus avant le clic.
  {
    dossier: 'd1', onglet: 'factures', nom: 'factures/clients-soins',
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('tab', { name: 'Clients', exact: true }).click()
      await page.getByRole('table', { name: 'Clients' }).waitFor({ timeout: 10000 })
      await page.getByText(/^Ce dossier dispense des soins exonérés/).waitFor({ timeout: 10000 })
      await page.getByText(/^Rangé avant que le dossier passe aux soins exonérés/).first().waitFor({ timeout: 10000 })
      await page.getByRole('checkbox', { name: 'Retirés', exact: true }).check()
      await page.getByText(/^Retiré le /).first().waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd1', onglet: 'factures', nom: 'factures/clients-soins-modifier', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('tab', { name: 'Clients', exact: true }).click()
      await page.locator('tr', { hasText: 'Particulier fictif rangé avant les soins' }).getByRole('button', { name: 'Modifier', exact: true }).click()
      await page.getByText(/^Un dossier qui dispense des soins exonérés/).waitFor({ timeout: 10000 })
    },
  },
  // « UN CLIENT DANS LA FACTURE » (espace client, étape A4b2), sur l'atelier (d7, redevable) et son fichier de clients : le choix ouvert
  // (cinq clients en cours, dont un au nom très long, chacun avec l'échéance que son délai donnerait), le formulaire rempli par un
  // organisme public (code service, échéance, provenance) puis la date d'émission changée (l'échéance qui se propose, jamais
  // appliquée), la confirmation d'un client déjà saisi, et « Enregistrer ce client » (la saisie préremplie, le SIRET d'un autre refusé
  // et NOMMÉ avant le clic) ; puis le cabinet infirmier (d1, dossier de SOINS) : l'information sous le type « particulier », le bouton
  // refusé, et le choix, qui n'offre pas ceux que la règle refuse et le dit. Les fenêtres de client se mesurent contre leur propre
  // carte (`FENETRE_ARTICLE` désigne toute fenêtre à rôle posée par-dessus celle de la facture) ; le formulaire, contre la sienne.
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/client-choix', fenetre: FENETRE_ARTICLE,
    apres: async (page) => {
      await ouvrirLaFactureDesClients(page)
      await page.getByRole('button', { name: 'Choisir un client', exact: true }).click()
      await page.getByRole('dialog', { name: 'Choisir un client' }).getByRole('button', { name: /^Société Alpha Conseil/ }).waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/client-ligne', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await ouvrirLaFactureDesClients(page)
      await choisirUnClient(page, /^Commune de Démoville/)
      await page.locator('#date-emission').fill('2026-12-01')
      await page.getByRole('button', { name: 'Recalculer l’échéance', exact: true }).waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/client-remplacer', fenetre: FENETRE_ARTICLE,
    apres: async (page) => {
      await ouvrirLaFactureDesClients(page)
      await page.locator('#tiers-nom').fill('Cliente saisie à la main, au nom volontairement long pour éprouver le passage à la ligne de la confirmation')
      await page.locator('#tiers-siret').fill('10000020700017')
      await page.locator('#tiers-adresse').fill('Une adresse saisie à la main, 13999 Démoville')
      await choisirUnClient(page, /^Société Alpha Conseil/)
      await page.getByRole('alertdialog', { name: 'Remplacer le client de la facture ?' }).waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/client-enregistrer', fenetre: FENETRE_ARTICLE,
    apres: async (page) => {
      await ouvrirLaFactureDesClients(page)
      await page.locator('#tiers-nom').fill('Cliente saisie à la main, au nom volontairement long pour éprouver le passage à la ligne de la fenêtre')
      await page.locator('#tiers-siren').fill('123456782')
      await page.locator('#tiers-siret').fill('12345678200010')
      await page.locator('#type-client').selectOption('assujetti')
      await page.locator('#tiers-adresse').fill('Une adresse saisie à la main, 13999 Démoville')
      await page.getByRole('button', { name: 'Enregistrer ce client', exact: true }).click()
      await page.getByRole('heading', { name: 'Nouveau client' }).waitFor({ timeout: 10000 })
      await page.getByText(/^Le SIRET « 12345678200010 » est déjà celui du contact « Société Alpha Conseil »/).waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd1', onglet: 'factures', nom: 'factures/client-soins', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await ouvrirLaFactureDesClients(page)
      await page.locator('#tiers-nom').fill('Particulier fictif saisi à la main')
      await page.locator('#type-client').selectOption('non_assujetti')
      await page.getByRole('note').filter({ hasText: /^Ce dossier dispense des soins exonérés/ }).waitFor({ timeout: 10000 })
      if (!(await page.getByRole('button', { name: 'Enregistrer ce client', exact: true }).isDisabled())) {
        throw new Error('« Enregistrer ce client » n’est pas refusé avant le clic sur un particulier d’un dossier de soins')
      }
    },
  },
  {
    dossier: 'd1', onglet: 'factures', nom: 'factures/client-soins-choix', fenetre: FENETRE_ARTICLE,
    apres: async (page) => {
      await ouvrirLaFactureDesClients(page)
      await page.getByRole('button', { name: 'Choisir un client', exact: true }).click()
      await page.getByRole('dialog', { name: 'Choisir un client' }).getByRole('note').filter({ hasText: /clients rangés avant que le dossier passe aux soins/ })
        .waitFor({ timeout: 10000 })
    },
  },
  // « ADRESSE DE RÉCEPTION » (espace client, étape A6b1), côté cabinet : le bouton de Justificatifs ouvre la fenêtre — l'adresse
  // courante à venir de l'atelier (d7), son historique de trois versions (un identifiant et un nom de plateforme LONGS, « par le
  // client »), le lien du portail —, puis le formulaire d'une nouvelle adresse (un identifiant qui s'écrit de deux façons : la maille
  // reste à choisir) ; le cabinet infirmier (d1) n'a qu'une version non vérifiée, et le dossier sans SIRET (d4) dit pourquoi rien
  // ne se déclare. Chaque fenêtre se mesure contre sa propre carte.
  {
    dossier: 'd7', onglet: 'pieces', nom: 'pieces/adresse-réception', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('button', { name: 'Adresse de réception', exact: true }).click()
      await page.getByRole('table', { name: 'Historique des adresses' }).waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd7', onglet: 'pieces', nom: 'pieces/adresse-réception-nouvelle', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('button', { name: 'Adresse de réception', exact: true }).click()
      await page.getByRole('button', { name: 'Déclarer une nouvelle adresse', exact: true }).click()
      await page.locator('#adresse-identifiant').fill('987654324_98765432400019')
      await page.getByText(/^Cet identifiant s’écrit de 2 façons/).waitFor({ timeout: 10000 })
      await page.getByRole('radio', { name: /Vérifiée sur le portail/ }).check()
      await page.locator('#adresse-verifiee-le').waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd1', onglet: 'pieces', nom: 'pieces/adresse-réception-seule', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('button', { name: 'Adresse de réception', exact: true }).click()
      await page.getByText('Non vérifiée : simple déclaration').first().waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd4', onglet: 'pieces', nom: 'pieces/adresse-réception-sans-siret', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('button', { name: 'Adresse de réception', exact: true }).click()
      await page.getByRole('button', { name: 'Déclarer l’adresse', exact: true }).click()
      await page.getByText(/^Le dossier n'a pas de SIREN/).waitFor({ timeout: 10000 })
    },
  },
  // LA CARTE « FACTURE ÉLECTRONIQUE » de la Vue d'ensemble (espace client, étape A6b2), aux mots du cabinet : le cabinet infirmier
  // (d1) a sa plateforme et une adresse non vérifiée, « Active » ; l'atelier (d7) une adresse à venir, « À compléter » ; un dossier
  // sans rien relié ni déclaré (d2) dit ce qui manque. Chaque visite attend l'état : la carte lit en base, après la Vue d'ensemble.
  ...[['d1', 'Active'], ['d7', 'À compléter : 1 point'], ['d2', 'À compléter : 2 points']].map(([dossier, etat]) => ({
    dossier, onglet: 'checklist', nom: `checklist/facture-électronique-${dossier}`,
    apres: (page) => page.locator('section.encart-fe .widget-sous-titre', { hasText: etat }).waitFor({ timeout: 10000 }),
  })),
  // L'AVIS DU DERNIER CHANGEMENT DU RIB, en tête de la Vue d'ensemble (espace client, étape A5b3b), aux mots du cabinet : un RIB proposé
  // depuis un accès client, il y a trois jours sur l'atelier (d7) et il y a quarante jours sur le cabinet infirmier (d1 : il attend
  // toujours son geste) ; un RIB posé par le cabinet (d2) ; un retrait (d3) et son conseil ; une réponse illisible, la ligne
  // discrète (d4) ; le dernier jour des trente (d5) ; le trente et unième, qui ne dit plus rien (d6). Chaque visite attend l'avis (ou,
  // pour d6, la carte qui se lit après lui).
  ...[['d7', 'section.avis-rib-attente'], ['d1', 'section.avis-rib-attente'], ['d2', 'section.avis-rib'], ['d3', 'section.avis-rib'],
    ['d4', 'section.avis-rib-discret'], ['d5', 'section.avis-rib']].map(([dossier, avis]) => ({
    dossier, onglet: 'checklist', nom: `checklist/avis-rib-${dossier}`,
    apres: (page) => page.locator(avis).first().waitFor({ timeout: 10000 }),
  })),
  {
    dossier: 'd6', onglet: 'checklist', nom: 'checklist/avis-rib-d6-rien',
    apres: (page) => page.locator('section.encart-fe .widget-sous-titre', { hasNotText: 'Chargement' }).waitFor({ timeout: 10000 }),
  },
  // LES RIB PROPOSÉS QUI ATTENDENT LE CABINET, en tête de son tableau de bord (espace client, étape A5b3d) : trois dossiers (un archivé au
  // nom long, le cabinet infirmier depuis quarante jours, l'atelier depuis trois), leur conseil dit une fois ; puis, par le levier
  // `banc-rib-liste` de la doublure (localStorage, lu à chaque appel), la fonction qui REFUSE et la valeur illisible — la ligne
  // discrète, le motif en infobulle —, et la liste vide, qui ne dit rien. La première visite remet la liste complète (le levier survit
  // aux visites dans le contexte du navigateur).
  {
    chemin: '#/dossiers', nom: 'tableau-de-bord/rib-a-confirmer', sansAssistant: true,
    apres: async (page) => {
      await page.evaluate(() => localStorage.removeItem('banc-rib-liste'))
      await page.reload()
      await page.locator('section.ribs-a-confirmer-tete.avis-rib-attente').waitFor({ timeout: 10000 })
    },
  },
  ...['refusee', 'illisible'].map((levier) => ({
    chemin: '#/dossiers', nom: `tableau-de-bord/rib-a-confirmer-${levier}`, sansAssistant: true,
    apres: async (page) => {
      await page.evaluate((l) => localStorage.setItem('banc-rib-liste', l), levier)
      await page.reload()
      await page.locator('section.ribs-a-confirmer-tete.avis-rib-discret').waitFor({ timeout: 10000 })
    },
  })),
  {
    chemin: '#/dossiers', nom: 'tableau-de-bord/rib-a-confirmer-vide', sansAssistant: true,
    apres: async (page) => {
      await page.evaluate(() => localStorage.setItem('banc-rib-liste', 'vide'))
      await page.reload()
      await page.getByText('Dossiers suivis').waitFor({ timeout: 10000 })
      await page.waitForTimeout(600)
      if ((await page.locator('section.ribs-a-confirmer-tete').count()) > 0) throw new Error('une liste vide ne doit rien dire')
      await page.evaluate(() => localStorage.removeItem('banc-rib-liste'))
    },
  },
  // L'ENTRÉE DANS L'ÉQUIPE D'UN CLIENT D'UN DOSSIER DU CABINET (23Q2Q2-Q1), sur la page de l'équipe : le formulaire d'ajout rempli
  // de l'adresse — longue — de l'accès du dossier archivé (d11), le rôle « Comptable en chef » ; la fonction du banc refuse avec son
  // marqueur (voir fauxSupabase.ts), et la page ouvre sa confirmation, qui nomme l'adresse, le rôle et ce que la personne perd.
  // La fenêtre se mesure contre sa carte, ses deux boutons sondés.
  {
    chemin: '#/equipe', nom: 'equipe/entree-a-confirmer', sansAssistant: true, fenetre: FENETRE_ARTICLE,
    apres: async (page) => {
      await page.getByRole('button', { name: '+ Ajouter un membre' }).click()
      await page.getByLabel('Email').fill('secretariat.de-la-societe-civile-de-moyens@example.test')
      await page.getByLabel('Mot de passe').fill('Mot-de-passe-fictif-1')
      // `exact` : le sélecteur du rôle de chaque membre s'appelle « Rôle actuel : … ».
      await page.getByLabel('Rôle', { exact: true }).selectOption('comptable_en_chef')
      await page.getByRole('button', { name: 'Créer le compte' }).click()
      await page.getByRole('alertdialog').getByRole('heading', { name: "Faire entrer ce client dans l'équipe ?" }).waitFor({ timeout: 10000 })
    },
  },
  // « UN ARTICLE DANS LA FACTURE » (espace client, étape A2b), sur l'atelier (d7, redevable) et son catalogue : le choix ouvert (cinq
  // articles en cours, la recherche), une ligne remplie par un article à la désignation longue (sa provenance, « Mettre l'article à
  // ce prix » dès que le prix change), la confirmation d'une ligne déjà saisie, celle du nouveau prix d'un article au prix à six
  // décimales, et la saisie d'un article tiré d'une ligne. Les fenêtres d'article se mesurent contre leur propre carte
  // (`FENETRE_ARTICLE`) ; la ligne remplie, contre celle du formulaire.
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/article-choix', fenetre: FENETRE_ARTICLE,
    apres: async (page) => {
      await ouvrirLaFacture(page)
      await page.getByRole('button', { name: 'Choisir un article, ligne 1', exact: true }).click()
      await page.getByRole('button', { name: /^Joint torique de remplacement/ }).waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/article-ligne', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await ouvrirLaFacture(page)
      await choisirUnArticle(page, /^Audit de l’organisation commerciale/)
      await ligneDuFormulaire(page, 0).locator('input[data-champ-nombre]').nth(1).fill('1300')
      await page.getByRole('button', { name: 'Mettre l’article à ce prix, ligne 1', exact: true }).waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/article-remplacer', fenetre: FENETRE_ARTICLE,
    apres: async (page) => {
      await ouvrirLaFacture(page)
      await ligneDuFormulaire(page, 0).locator('input').first().fill('Intervention de dépannage en urgence, déplacement et main-d’œuvre, le soir')
      await ligneDuFormulaire(page, 0).locator('input[data-champ-nombre]').nth(1).fill('12.5')
      await choisirUnArticle(page, /^Séance de conseil en gestion/)
      await page.getByRole('alertdialog', { name: 'Remplacer le contenu de la ligne ?' }).waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/article-prix', fenetre: FENETRE_ARTICLE,
    apres: async (page) => {
      await ouvrirLaFacture(page)
      await choisirUnArticle(page, /^Joint torique de remplacement/)
      await ligneDuFormulaire(page, 0).locator('input[data-champ-nombre]').nth(1).fill('0.2')
      await page.getByRole('button', { name: 'Mettre l’article à ce prix, ligne 1', exact: true }).click()
      await page.getByRole('alertdialog', { name: 'Mettre l’article à ce prix ?' }).waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/article-enregistrer', fenetre: FENETRE_ARTICLE,
    apres: async (page) => {
      await ouvrirLaFacture(page)
      await ligneDuFormulaire(page, 0).locator('input').first().fill('Intervention de dépannage en urgence, déplacement et main-d’œuvre, le soir')
      await ligneDuFormulaire(page, 0).locator('input[data-champ-nombre]').nth(1).fill('0.123456')
      await page.getByRole('button', { name: 'Enregistrer comme article, ligne 1', exact: true }).click()
      await page.getByRole('heading', { name: 'Nouvel article' }).waitFor({ timeout: 10000 })
    },
  },
  // « IMPORTER DES CLIENTS » (espace client, étape A4b3b), sur l'atelier (d7) : la fenêtre ouverte, avant tout fichier ; un fichier
  // dont deux colonnes restent à choisir et dont la colonne du type porte une valeur non reconnue (l'aperçu attend) ; un fichier
  // dont des lignes sont refusées (le SIRET d'un client déjà rangé, une adresse absente, un délai en mots, un nom très long) ; un
  // fichier prêt. Les fichiers sont FICTIFS et donnés à la page par Playwright : rien ne part, la fenêtre ne fait que lire.
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/clients-import', fenetre: FENETRE_FACTURE,
    apres: async (page) => { await ouvrirLImport(page, null) },
  },
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/clients-import-correspondance', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await ouvrirLImport(page, IMPORT_CORRESPONDANCE)
      await page.getByText(/^L’aperçu attend : les colonnes/).waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/clients-import-refus', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await ouvrirLImport(page, IMPORT_REFUS)
      await page.locator('#contacts-import-type-unique').selectOption('assujetti')
      await page.getByText(/^Ligne 1 : Le SIRET « 12345678200010 » est déjà celui du contact « Société Alpha Conseil »/).waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/clients-import-prêt', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await ouvrirLImport(page, IMPORT_PRET)
      await page.locator('#contacts-import-type-unique').selectOption('assujetti')
      await page.getByRole('button', { name: 'Importer 3 clients', exact: true }).waitFor({ timeout: 10000 })
    },
  },
  // « EXPORTER LA FICHE » (espace client, étape A4b3c), sur l'atelier (d7) : la liste des clients avec le geste sur chaque ligne (quatre
  // boutons par ligne : la rangée passe à la ligne), la phrase unique au-dessus d'elle, puis, après le clic, le message qui nomme le
  // fichier. Le fichier se compose dans le navigateur (rien ne part) et Chromium le télécharge sans fenêtre.
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/clients-exporter',
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('tab', { name: 'Clients', exact: true }).click()
      await page.getByRole('table', { name: 'Clients' }).waitFor({ timeout: 10000 })
      await page.getByText(/^« Exporter la fiche » télécharge toute la fiche d’un contact/).waitFor({ timeout: 10000 })
      await page.locator('tr', { hasText: 'Commune de Démoville' }).getByRole('button', { name: 'Exporter la fiche', exact: true }).click()
      await page.getByText(/^Fiche de « Commune de Démoville[^»]*» exportée : fiche-client-commune-de-demoville-[a-z0-9-]+-\d{4}-\d{2}-\d{2}\.csv\./).waitFor({ timeout: 10000 })
      // Le clic a fait défiler jusqu'à la ligne : la capture montre aussi la phrase et le message, au-dessus de la liste.
      await page.getByText(/^« Exporter la fiche » télécharge/).scrollIntoViewIfNeeded()
    },
  },
  // LE CODE CLIENT (EXP58-Q2, `CODES_DES_CLIENTS_PREVUS` levé le 25/11/2026), sur l'atelier (d7) : la phrase du code au-dessus de la
  // liste, et « Code client C0000… » sous le nom de chaque fiche — dont le particulier au nom très long et l'établi hors de France.
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/clients-codes',
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('tab', { name: 'Clients', exact: true }).click()
      await page.getByRole('table', { name: 'Clients' }).waitFor({ timeout: 10000 })
      await page.getByText(/^Code client C\d{5}$/).first().waitFor({ timeout: 10000 })
      await page.getByText(/^Chaque client reçoit à sa création un code/).scrollIntoViewIfNeeded()
    },
  },
  // « PARAMÈTRES » (espace client, étape A5b1) : les paramètres de facturation de l'atelier (d7) dans la cinquième vue de l'onglet
  // Factures — le sélecteur à cinq boutons, qui passe à la ligne ; la courante, dont le RIB n'est que PROPOSÉ par son titulaire
  // (« par le client »), le RIB confirmé d'avant en vigueur, l'historique ; puis le formulaire « Modifier les paramètres », et la
  // confirmation du RIB, qui le nomme.
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/parametres',
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('tab', { name: 'Paramètres', exact: true }).click()
      await page.getByText('Paramètres en cours', { exact: true }).waitFor({ timeout: 10000 })
      await page.getByText(/^Proposé par le client le /).first().waitFor({ timeout: 10000 })
      await page.getByRole('table', { name: 'Historique des paramètres' }).waitFor({ timeout: 10000 })
      // Le logo des factures (étape A5c2a) : le fichier relu dans le seau, son empreinte recalculée, puis l'image.
      await page.getByAltText('Logo des factures', { exact: true }).waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/parametres-modifier', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('tab', { name: 'Paramètres', exact: true }).click()
      await page.getByRole('button', { name: 'Modifier les paramètres', exact: true }).click()
      await page.getByRole('heading', { name: 'Modifier les paramètres' }).waitFor({ timeout: 10000 })
      await page.locator('#parametres-delai').fill('61')
      await page.getByText('Le délai de paiement est un nombre entier de jours, de 0 à 60.').waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/parametres-confirmer', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('tab', { name: 'Paramètres', exact: true }).click()
      await page.getByRole('button', { name: 'Confirmer le RIB', exact: true }).click()
      await page.getByRole('alertdialog').getByText('FR12 9999 9000 0100 0000 0000 200').waitFor({ timeout: 10000 })
    },
  },
  // Le retrait du logo des factures (étape A5c2a) : la confirmation dans la page, qui dit ce qui change, ce qui reste (le fichier
  // dans l'espace du dossier, la trace dans l'historique) et que les factures ne l'impriment pas encore.
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/parametres-retirer-logo', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('tab', { name: 'Paramètres', exact: true }).click()
      await page.getByAltText('Logo des factures', { exact: true }).waitFor({ timeout: 10000 })
      await page.getByRole('button', { name: 'Retirer le logo', exact: true }).click()
      await page.getByRole('alertdialog').getByText(/^Le fichier reste dans l’espace du dossier/).waitFor({ timeout: 10000 })
    },
  },
  // L'IDENTITÉ LÉGALE du dossier (espace client, étape A5b2), dans la carte « Identité du dossier » de l'onglet Informations : une
  // société (forme et capital), un entrepreneur individuel (la dénomination PROPOSÉE avec sa raison, le capital absent), la forme
  // dont le libellé de l'INSEE est le plus long (141 caractères, dans le `<select>`) avec un capital de treize chiffres, un capital
  // illisible (le refus dit, « Enregistrer » grisé), et un dossier dont la lecture n'a pas porté les quatre colonnes.
  {
    dossier: 'd8', onglet: 'informations', nom: 'informations/identite',
    apres: async (page) => {
      await page.locator('#identite-capital').waitFor({ timeout: 10000 })
      await page.locator('#identite-forme').scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd1', onglet: 'informations', nom: 'informations/identite-ei',
    apres: async (page) => {
      // La dénomination du cabinet infirmier porte déjà la mention (« Claire Moreau EI ») : la carte ne propose plus rien
      // (28/11/2026). Une dénomination effacée fait paraître la proposition que la visite mesure.
      await page.locator('#identite-denomination').waitFor({ timeout: 10000 })
      await page.locator('#identite-denomination').fill('')
      await page.getByRole('button', { name: /^Utiliser « /u }).waitFor({ timeout: 10000 })
      await page.locator('#identite-forme').scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd5', onglet: 'informations', nom: 'informations/identite-longue',
    apres: async (page) => {
      await page.locator('#identite-forme').waitFor({ timeout: 10000 })
      await page.locator('#identite-capital').scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd8', onglet: 'informations', nom: 'informations/identite-refus',
    apres: async (page) => {
      await page.locator('#identite-capital').fill('12,345')
      await page.getByText(/^Le capital n’est pas un montant que l’écran sait lire/u).waitFor({ timeout: 10000 })
      await page.getByText(/^Le capital n’est pas un montant que l’écran sait lire/u).scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd6', onglet: 'informations', nom: 'informations/identite-non-lue',
    apres: async (page) => {
      await page.getByText(/n’ont pas été lus avec ce dossier/u).waitFor({ timeout: 10000 })
    },
  },
  // LA CARTE « SOURCE DES VENTES » (chantier EC-Q3, étape VF8b), sous l'identité du dossier : le cabinet infirmier (d1),
  // dont les ventes se comptent par leurs pièces, et la consultante d12, basculée. Drapeau baissé, l'état et sa raison ;
  // levé le temps d'un banc, ce que la bascule change, le moment conseillé et le geste — ou le refus qui le retient.
  {
    dossier: 'd1', onglet: 'informations', nom: 'informations/source-des-ventes',
    apres: async (page) => {
      const etat = page.getByText(/^Les ventes de ce dossier se comptent par leurs pièces/u)
      await etat.waitFor({ timeout: 10000 })
      await etat.scrollIntoViewIfNeeded()
    },
  },
  {
    dossier: 'd12', onglet: 'informations', nom: 'informations/source-des-ventes-basculee',
    apres: async (page) => {
      const etat = page.getByText(/^Les factures de ce dossier sont la source de leurs ventes depuis le/u)
      await etat.waitFor({ timeout: 10000 })
      await etat.scrollIntoViewIfNeeded()
    },
  },
  // L'ONGLET ACCÈS D'UN DOSSIER BASCULÉ (chantier EC-Q3, étape VF8d) : la consultante d12, dont l'accès porte « Ventes » et
  // « Banque », et la phrase qui dit ce que comptent les factures du client. Celui du cabinet infirmier (d1, non basculé : la
  // case « Ventes » cochée se décoche, décochée elle est grisée) est la visite `acces` des onglets.
  {
    dossier: 'd12', onglet: 'acces', nom: 'acces/dossier-bascule',
    apres: async (page) => {
      await page.locator('.ce-que-ouvrent-les-cases > summary').click()
      await page.getByText(/Les factures de ce dossier sont la source de leurs ventes/u).first().waitFor({ timeout: 10000 })
    },
  },
  // LA CAISSE, la fiche d'un crédit dont le libellé dit un versement d'espèces (étape C4) : l'alerte qui le dit, le solde de la
  // caisse ce jour-là, « Versement d'espèces » ; puis celle d'un versement déjà classé, ses mots sur la caisse. L'onglet lui-même
  // est visité avec les autres (`ONGLETS`). Mesurées contre le corps de la fiche ; placées avant le relevé du dossier basculé, dont la première visite
  // ferme le volet que celles-ci laissent ouvert (sous 1 280 px il se superpose et intercepterait les clics des visites d'avant).
  ...(CAISSE ? [
    {
      dossier: 'd1', onglet: 'banque', nom: 'caisse/fiche-versement', fenetre: '.fiche-mouvement-corps',
      apres: async (page) => {
        const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
        if (await fermer.count()) await fermer.first().click()
        await page.locator('tr.clickable', { hasText: 'VERSEMENT ESPECES GUICHET' }).first().click()
        await page.getByText(/Avant ce mouvement, la caisse du/).first().waitFor({ timeout: 10000 })
      },
    },
    {
      dossier: 'd1', onglet: 'banque', nom: 'caisse/fiche-classe', fenetre: '.fiche-mouvement-corps',
      apres: async (page) => {
        const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
        if (await fermer.count()) await fermer.first().click()
        await page.getByRole('button', { name: 'Tous', exact: true }).click()
        await page.locator('tr.clickable', { hasText: 'VERSEMENT ESPECES AGENCE' }).first().click()
        await page.getByText(/Dans la caisse : sans ce mouvement/).first().waitFor({ timeout: 10000 })
      },
    },
  ] : []),
  // LE RELEVÉ D'UN DOSSIER BASCULÉ (ligne 28.65, chantier EC-Q3, étape VF5a1), sur la consultante d12 — archivé, il n'est vu
  // que de ces visites : la pastille d'un mouvement RÉSERVÉ à l'encaissement d'une facture, « proposé par le client », puis le
  // relevé entier et celle, verte, d'un mouvement CLASSÉ par ses encaissements ; enfin la fiche de chacun, sans section de
  // classement — une carte, ses encaissements, les mots de la garde —, mesurée contre le corps de la fiche (`fenetre`) : la
  // fiche entière n'a pas de marge, et ses bords tombent exactement sur les siens. La page ne se recharge pas
  // d'une visite à l'autre : un volet resté ouvert se ferme d'abord. Avant les visites de l'e-reporting, qui figent l'horloge.
  ...[
    { nom: 'banque-basculee/releve', fenetre: undefined, tous: false, mouvement: null, attendu: /^Réservé à l’encaissement de la facture F2026-0022/ },
    { nom: 'banque-basculee/tous', fenetre: undefined, tous: true, mouvement: null, attendu: /^Encaissements de factures — F2026-0021/ },
    // Étape VF5a2 : la carte des règles d'affectation dit le virement réservé qu'elle écarte, dépliée sur les mots de la garde.
    {
      nom: 'banque-basculee/lot-des-regles', fenetre: undefined, tous: false, mouvement: null,
      ouvrir: /^Affectation par les règles — 1 mouvement écarté/, attendu: /: Ce mouvement justifie un encaissement de la facture F2026-0022/,
    },
    {
      nom: 'banque-basculee/fiche-reserve', fenetre: '.fiche-mouvement-corps', tous: false, mouvement: 'VIR SEPA SARL HORIZON LOGISTIQUE',
      attendu: /^Réservé à des encaissements de factures$/,
    },
    {
      nom: 'banque-basculee/fiche-classe', fenetre: '.fiche-mouvement-corps', tous: true, mouvement: 'VIR SEPA CABINET DURAND',
      attendu: /^Classé par ses encaissements de factures$/,
    },
  ].map(({ nom, fenetre, tous, mouvement, ouvrir, attendu }) => ({
    dossier: 'd12', onglet: 'banque', nom, fenetre,
    apres: async (page) => {
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      if (tous) await page.getByRole('button', { name: 'Tous', exact: true }).click()
      if (ouvrir) await page.locator('summary', { hasText: ouvrir }).first().click()
      if (mouvement) await page.locator('tr.clickable', { hasText: mouvement }).first().click()
      await page.getByText(attendu).first().waitFor({ timeout: 10000 })
    },
  })),
  // LA FICHE D'UN CRÉDIT : « ENCAISSEMENT D'UNE FACTURE » (étape VF5c). Les deux fiches ci-dessus portent désormais leur geste —
  // « Classer par ses encaissements », « Retirer ce classement ». Puis un crédit LIBRE, la remise du chèque de F2026-0023 :
  // l'encaissement enregistré sans mouvement à lui rattacher, choisi, et la facture qui reste à encaisser ; enfin la fenêtre
  // des encaissements de F2026-0024, ouverte depuis cette fiche sur ce crédit, IMPOSÉ — mesurée contre sa carte.
  {
    dossier: 'd12', onglet: 'banque', nom: 'banque-basculee/fiche-credit-libre', fenetre: '.fiche-mouvement-corps',
    apres: async (page) => {
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      await page.locator('tr.clickable', { hasText: 'REMISE DE CHEQUES 0057' }).first().click()
      await page.getByText(/^Rattacher un encaissement enregistré sans mouvement$/).first().waitFor({ timeout: 10000 })
      await page.getByLabel('Encaissement à rattacher', { exact: true }).selectOption('eb3')
      await page.getByLabel('Facture à encaisser', { exact: true }).selectOption('fb4')
    },
  },
  // LES CANDIDATS DU RELEVÉ (étape VF5e) : le virement de la maison de santé, un crédit LIBRE dont la fiche propose EN TÊTE
  // la facture source qui l'attend, F2026-0024 — ses deux signaux, son bouton —, mesurée contre le corps de la fiche.
  {
    dossier: 'd12', onglet: 'banque', nom: 'banque-basculee/fiche-credit-candidat', fenetre: '.fiche-mouvement-corps',
    apres: async (page) => {
      await fermerLesFenetres(page)
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      await page.locator('tr.clickable', { hasText: 'VIR SEPA MAISON DE SANTE DES COTEAUX' }).first().click()
      await page.getByText(/^Proposés par ses ventes facturées$/).first().waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd12', onglet: 'banque', nom: 'banque-basculee/encaissement-impose', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      await page.locator('tr.clickable', { hasText: 'REMISE DE CHEQUES 0057' }).first().click()
      await page.getByLabel('Facture à encaisser', { exact: true }).selectOption('fb4')
      await page.getByRole('button', { name: 'Enregistrer…', exact: true }).click()
      await page.getByText(/^Imposé par la fiche du mouvement/).waitFor({ timeout: 10000 })
    },
  },
  // LA FENÊTRE DES ENCAISSEMENTS D'UNE FACTURE SOURCE (ligne 28.65, chantier EC-Q3, étape VF5b), sur la consultante d12 :
  // F2026-0024 et son avoir validé — le reste net de l'avoir, la colonne qui le dit, la phrase de l'avoir —, puis la
  // contre-passation de son chèque déclaré, qui cite le retour du chèque impayé : la liste des débits libres, et le débit
  // qu'elle dépasserait de 0,50 €, dit « ne pourra pas se classer ». Avant les visites de l'e-reporting, qui figent l'horloge.
  {
    dossier: 'd12', onglet: 'factures', nom: 'factures-basculees/encaissements', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await boutonDeFacture(page, 'F2026-0024', 'Encaissements').click()
      await page.getByText(/la base plafonne ses encaissements au total net de ses avoirs validés/).waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd12', onglet: 'factures', nom: 'factures-basculees/contre-passer-debit', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await boutonDeFacture(page, 'F2026-0024', 'Encaissements').click()
      await page.getByRole('button', { name: 'Contre-passer', exact: true }).first().click()
      await page.locator('#contre-passation-date').fill('2026-10-14')
      await page.locator('#contre-passation-motif').fill('Chèque revenu impayé : provision insuffisante, rejeté par la banque du client')
      await page.locator('#contre-passation-debit').selectOption('b5')
      await page.getByText(/^Ce mouvement ne pourra pas se classer par ses encaissements/).waitFor({ timeout: 10000 })
    },
  },
  // LA FICHE D'UN DÉBIT : L'IMPAYÉ ET LA SOMME RENDUE (étape VF5d). Le retour du chèque impayé de F2026-0024, un débit
  // LIBRE : la contre-passation sans mouvement à lui rattacher et l'encaissement déclaré à contre-passer, choisis ; le
  // retour de deux chèques, RÉSERVÉ par une contre-passation qui ne le fait pas encore, et de quoi le compléter ;
  // l'acompte rendu, CLASSÉ ; enfin la fenêtre des encaissements de F2026-0024, ouverte depuis la fiche du débit libre
  // sur la contre-passation de son chèque, ce débit IMPOSÉ, le motif saisi — mesurée contre sa carte. Après les visites
  // de l'onglet Factures : la fenêtre que la visite d'avant laisse ouverte sur l'onglet Banque, posée sur le corps du
  // document, couvrirait sinon le bouton « Assistant » de la première.
  ...[
    {
      nom: 'banque-basculee/fiche-debit-libre', tous: false, mouvement: 'RETOUR CHEQUE IMPAYE REMISE 0042',
      attendu: /^Contre-passer l’encaissement d’une facture$/, choix: [['Contre-passation à rattacher', 'cb7'], ['Encaissement à contre-passer', 'eb4']],
    },
    {
      nom: 'banque-basculee/fiche-debit-reserve', tous: false, mouvement: 'RETOUR DE 2 CHEQUES IMPAYES REMISE 0049',
      attendu: /^Classer par ses contre-passations$/, choix: [['Contre-passation à rattacher', 'cb7'], ['Encaissement à contre-passer', 'eb4']],
    },
    {
      nom: 'banque-basculee/fiche-debit-classe', tous: true, mouvement: 'VIR SEPA RESTITUTION ACOMPTE LIBRAIRIE DES ARCADES',
      attendu: /^Retirer ce classement$/, choix: [],
    },
  ].map(({ nom, tous, mouvement, attendu, choix }) => ({
    dossier: 'd12', onglet: 'banque', nom, fenetre: '.fiche-mouvement-corps',
    apres: async (page) => {
      await fermerLesFenetres(page)
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      if (tous) await page.getByRole('button', { name: 'Tous', exact: true }).click()
      await page.locator('tr.clickable', { hasText: mouvement }).first().click()
      await page.getByText(attendu).first().waitFor({ timeout: 10000 })
      for (const [liste, valeur] of choix) await page.getByLabel(liste, { exact: true }).selectOption(valeur)
    },
  })),
  {
    dossier: 'd12', onglet: 'banque', nom: 'banque-basculee/contre-passation-imposee', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      await page.locator('tr.clickable', { hasText: 'RETOUR CHEQUE IMPAYE REMISE 0042' }).first().click()
      await page.getByLabel('Encaissement à contre-passer', { exact: true }).selectOption('eb4')
      await page.getByRole('button', { name: 'Contre-passer…', exact: true }).click()
      await page.getByText(/^Imposé par la fiche du débit/).waitFor({ timeout: 10000 })
      await page.locator('#contre-passation-motif').fill('Chèque revenu impayé : provision insuffisante, rejeté par la banque du client')
    },
  },
  // LA PAIRE QUI NE SE DÉCLARE PAS (étape VF5d2) ET LA VUE D'ENSEMBLE D'UN DOSSIER BASCULÉ (étape VF5f), sur la consultante
  // d12 : la fenêtre des encaissements de F2026-0028, facture d'une particulière, dont le chèque jamais déclaré a été
  // contre-passé en citant le débit de son retour — l'encaissement, la contre-passation, la phrase de la paire —, mesurée
  // contre sa carte ; puis la Vue d'ensemble, ses deux points en « attention » (les mouvements réservés à classer, les
  // encaissements sans mouvement du relevé, nommés dans leur détail). Avant les visites de l'e-reporting, qui figent l'horloge.
  {
    dossier: 'd12', onglet: 'factures', nom: 'factures-basculees/paire-non-declaree', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await boutonDeFacture(page, 'F2026-0028', 'Encaissements').click()
      await page.getByText(/^Contre-passé avant d’être déclaré : ni l’encaissement ni sa contre-passation ne se déclarent\.$/).first()
        .waitFor({ timeout: 10000 })
    },
  },
  // LES LOTS DEVANT LA JUMELLE INVERSÉE (ligne 28.65, chantier EC-Q3, étape VF6d), sur la consultante d12 : la sélection des
  // Justificatifs, qui écarte la pièce de vente que la garde G3 refuserait de valider et le dit, dépliée ; puis la carte
  // « Valider et rapprocher » du relevé, qui écarte la même pièce, dépliée sur les mots de la garde.
  {
    dossier: 'd12', onglet: 'pieces', nom: 'justificatifs-bascules/validation-en-lot',
    apres: async (page) => {
      await fermerLesFenetres(page)
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      // La liste du dossier d'abord : la page ne se recharge pas, et celle de la visite d'avant paraît un instant.
      await page.locator('tr', { hasText: 'Verrerie Tournon' }).first().waitFor({ timeout: 10000 })
      await page.getByRole('button', { name: 'Tout sélectionner', exact: true }).click()
      await page.locator('summary', { hasText: /ne se valid(?:e|ent) pas en lot/ }).first().click()
      await page.getByText(/^Valider la sélection \(\d+ sur \d+\)$/).first().waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd12', onglet: 'banque', nom: 'banque-basculee/validation-en-lot',
    apres: async (page) => {
      await fermerLesFenetres(page)
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      await page.locator('summary', { hasText: /^Validation en lot — 1 pièce écartée/ }).first().click()
      await page.getByText(/avant de la valider : les factures de ce dossier sont la source de leurs ventes\.$/).first()
        .waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd12', onglet: 'checklist', nom: 'checklist-basculee/vue-d-ensemble',
    apres: async (page) => {
      await fermerLesFenetres(page)
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      await page.getByText(/^3 mouvements? réservés? à des encaissements de factures, à classer$/).waitFor({ timeout: 10000 })
      await page.getByText(/^5 encaissements? de factures par virement, prélèvement, chèque, carte ou effet sans mouvement du relevé$/)
        .scrollIntoViewIfNeeded()
    },
  },
  // CE QUE CETTE PIÈCE EST (ligne 28.65, chantier EC-Q3, étape VF6c), sur la consultante d12 : la fiche de l'original de
  // F2026-0021 que le pont reconnaît (à désigner : la déclaration refusée, la facture nommée, « Valider » retenu par G3), celle
  // du PDF désigné de F2026-0022 (son journal), celle de la formation déclarée hors des factures (sa déclaration ; plus de gestes
  // restés dans un autre dossier depuis le 02/12/2026 : une pièce ne change plus de dossier, SECU4-Q2). Avant l'e-reporting, qui fige l'horloge.
  ...[
    ['pieces-basculees/a-designer', 'Cabinet Durand, original rendu par la plateforme', /^Cette pièce est la facture F2026-0021 émise/],
    ['pieces-basculees/exemplaire', 'SARL Horizon Logistique, PDF déposé', /^Désignée exemplaire de la facture F2026-0022/],
    ['pieces-basculees/declaree', 'Formation inter-entreprises facturée ailleurs', /^Cette pièce est déclarée vente hors des factures de l’application/],
  ].map(([nom, tiers, attendu]) => ({
    dossier: 'd12', onglet: 'pieces', nom,
    apres: async (page) => {
      await fermerLesFenetres(page)
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      await page.getByRole('cell', { name: tiers }).first().click()
      await page.getByText(attendu).first().waitFor({ timeout: 10000 })
    },
  })),
  // LE PONT PAR RÉGIME (ligne 28.65, chantier EC-Q3, étape VF6e), sur la consultante d12 : la liste des Justificatifs et ses
  // marques — « À désigner », « Exemplaire de la facture », « Vente hors des factures », « Comptée deux fois » d'une facture
  // source —, puis la Vue d'ensemble, sur les deux points neufs (la pièce à désigner, la vente déclarée à vérifier). Avant
  // l'e-reporting, qui fige l'horloge.
  {
    dossier: 'd12', onglet: 'pieces', nom: 'justificatifs-bascules/marques',
    apres: async (page) => {
      await fermerLesFenetres(page)
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      await page.locator('tr', { hasText: 'Maison de santé des Coteaux, original validé' }).first().waitFor({ timeout: 10000 })
      await page.getByText('Comptée deux fois', { exact: true }).first().waitFor({ timeout: 10000 })
      await page.getByText('À désigner : c’est la facture F2026-0021', { exact: true }).first().waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd12', onglet: 'checklist', nom: 'checklist-basculee/jumelle-inversee',
    apres: async (page) => {
      await fermerLesFenetres(page)
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      const aDesigner = page.getByText(/^\d+ pièces? de vente qui correspond(?:ent)? à une facture émise\s: à désigner comme l’exemplaire de cette facture$/)
      await aDesigner.waitFor({ timeout: 10000 })
      await page.getByText(/^1 pièces? déclarées? vente hors des factures dont le montant est celui d’une facture source/)
        .waitFor({ timeout: 10000 })
      await aDesigner.scrollIntoViewIfNeeded()
    },
  },
  // LA VALIDATION D'UN DOSSIER BASCULÉ (ligne 28.65, chantier EC-Q3, étape VF7c), sur la consultante d12 : la carte « Valider
  // l'exercice » de Clôture dit, sous les mots de la base, le premier mouvement réservé, le premier virement sans son
  // mouvement et la première vente facturée pas écrite à jour, chacun suivi de la liste qui les nomme — les phrases les plus
  // longues de la carte. Avant l'e-reporting, qui fige l'horloge.
  {
    dossier: 'd12', onglet: 'cloture', nom: 'cloture-basculee/validation',
    apres: async (page) => {
      await fermerLesFenetres(page)
      const fermer = page.getByRole('button', { name: 'Fermer le panneau', exact: true })
      if (await fermer.count()) await fermer.first().click()
      const reserve = page.getByText(/porte un mouvement du \d\d\/\d\d\/\d{4} réservé à l'encaissement de la facture/)
      await reserve.first().waitFor({ timeout: 10000 })
      await page.getByText(/porte une vente facturée|porte l'écriture proposée d'une vente facturée/).first().waitFor({ timeout: 10000 })
      await reserve.first().scrollIntoViewIfNeeded()
    },
  },
  // « SÉCURITÉ DU COMPTE » (ligne 51.5, étape C7), depuis le menu du compte : les appareils (un confirmé, un inachevé), la
  // confirmation d'un retrait qui nomme l'appareil, puis l'ajout ouvert — le code QR, la clé par groupes, le code refusé.
  // « LICENCES DES COMPOSANTS » (HEIC-Q4), depuis le menu du compte : le composant lu de COMPOSANTS.txt et les quatre liens.
  { chemin: '#/licences-des-composants', nom: 'licences/composants', sansAssistant: true, apres: (page) => page.getByRole('link', { name: 'DEPENDANCES.md' }).waitFor() },
  { chemin: '#/securite', nom: 'securite/appareils', sansAssistant: true, apres: (page) => page.getByText('Téléphone de Jérémy').waitFor() },
  {
    chemin: '#/securite', nom: 'securite/retrait', sansAssistant: true,
    apres: async (page) => { await page.getByRole('button', { name: 'Retirer', exact: true }).first().click(); await page.getByText(/^Retirer « Téléphone de Jérémy » \?/).waitFor() },
  },
  {
    chemin: '#/securite', nom: 'securite/ajout', sansAssistant: true,
    apres: async (page) => {
      await page.getByRole('button', { name: /Ajouter l’appareil/ }).click()
      await page.locator('img.qr-second-facteur').waitFor()
      await page.getByLabel('Code à six chiffres').fill('12 34')
    },
  },
  ...VISITES_DES_ECRITURES_LIBRES,
  ...VISITES_DE_L_EXPORT,
  ...VISITES_DES_ECRANS_RECENTS,
  ...VISITES_DES_TROIS_CASES,
  ...VISITES_DU_DEPART_ET_DE_LA_RELANCE,
  ...VISITES_DU_LOT_50,
  // LE MENU « … » D'UNE LIGNE DE FACTURE ÉMISE (gestes secondaires rangés sous lui) : ouvert sur F2026-0007, validée, son panneau
  // `fixed` hors du tableau doit tenir dans l'écran (rien de rogné, rien qui déborde) à toutes les largeurs.
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/menu-de-ligne',
    apres: async (page) => {
      await fermerLesFenetres(page)
      await ouvrirLeMenuDeLigne(page.locator('tr', { hasText: 'F2026-0007' }))
      await page.getByRole('menuitem', { name: 'Encaissements', exact: true }).waitFor({ timeout: 10000 })
    },
  },
  // LA REMISE D'UNE LIGNE (RL3 à RL5 ; `remises_des_lignes` en production depuis le 10/12/2026), sur l'atelier (d7) : l'aperçu de F2026-0031,
  // dont la première ligne porte une remise et son motif sous sa désignation et le HT net dans sa colonne, puis le formulaire d'un
  // brouillon de la même forme, sa colonne « Remise » et l'avis qui la suit.
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/apercu-remise', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await boutonDeFacture(page, 'F2026-0031', 'Aperçu').click()
      await page.locator('[data-remise]').first().waitFor({ timeout: 10000 })
    },
  },
  {
    dossier: 'd7', onglet: 'factures', nom: 'factures/formulaire-remise', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.locator('tr', { hasText: 'Brasserie des Monts' }).first().click()
      await page.getByLabel('Remise, ligne 1').first().waitFor({ timeout: 10000 })
    },
  },
  // Les drapeaux du 04/12/2026 AVANT le lot 51 : `lot51/das2-a-deposer` fixe l'horloge de la page au 15/02/2027, et rien ne la
  // rend — après lui, l'exercice en cours est 2027, et le véhicule de 2026 de d7 ne se montre plus.
  ...VISITES_DES_DRAPEAUX_DU_4_DECEMBRE,
  ...VISITES_DES_SEMIS,
  ...VISITES_DU_REJEU_DU_LOT,
  ...VISITES_DU_POINT_SANS_CONTREPARTIE,
  ...VISITES_DE_LA_CONVENTION,
  ...VISITES_DE_L_OFX,
  ...VISITES_DU_LOT_51,
  ...VISITES_DU_18_DECEMBRE,
  // L'E-REPORTING (ligne 28.5, étape e5c), sur l'atelier (d7, redevable) : la fenêtre « Régime, périodes et déclarations » de
  // la carte de l'onglet TVA — le régime et son histoire, les trois objets, leurs périodes —, puis le détail d'un achat
  // DÉCLARÉ dont la fiche a changé (« À rectifier » et ses causes, la rectificative à déclarer), celui d'une vente déclarée à
  // jour, celui de paiements à déclarer (le formulaire, rempli d'une note longue), et le formulaire d'un nouveau régime. Les
  // données du banc sont de novembre 2027 (voir `EREPORTING_D7`) : ces visites, les DERNIÈRES, posent l'horloge au 5 novembre
  // 2027 — un temps figé reste posé pour la suite —, et la carte des visites précédentes se mesure à la date réelle.
  ...[
    { nom: 'ereporting/fenetre', pas: async () => {}, attendu: null },
    {
      nom: 'ereporting/rectifier',
      pas: async (page) => {
        await page.getByRole('button', { name: /^Achats/ }).click()
        await page.locator('tr', { hasText: 'octobre 2027' }).getByRole('button', { name: 'Détail', exact: true }).click()
      },
      attendu: 'Déclarer la rectificative',
    },
    {
      nom: 'ereporting/ventes-a-jour',
      pas: async (page) => {
        await page.getByRole('button', { name: /^Ventes/ }).click()
        await page.locator('tr', { hasText: 'octobre 2027' }).getByRole('button', { name: 'Détail', exact: true }).click()
      },
      attendu: /Empreinte du contenu figé/,
    },
    {
      nom: 'ereporting/declarer-paiements',
      pas: async (page) => {
        await page.getByRole('button', { name: /^Paiements/ }).click()
        await page.locator('tr', { hasText: 'octobre 2027' }).getByRole('button', { name: 'Détail', exact: true }).click()
        await page.getByLabel('Plateforme sur laquelle la période a été déclarée').fill('Plateforme fictive de démonstration')
        await page.getByLabel('Note (facultative)').fill(
          'Déposée sur la plateforme du dossier le 5 novembre 2027 à 10 h 12, accusé de réception conservé avec la référence de l’envoi',
        )
      },
      attendu: 'Déclarée sur la plateforme',
    },
    {
      nom: 'ereporting/confirmer-regime',
      pas: async (page) => {
        await page.getByRole('button', { name: 'Confirmer un régime…', exact: true }).click()
      },
      attendu: 'Confirmer le régime',
    },
  ].map(({ nom, pas, attendu }) => ({
    dossier: 'd7', onglet: 'tva', nom, fenetre: 'div[role="dialog"]',
    apres: async (page) => {
      await page.clock.setFixedTime(new Date('2027-11-05T10:00:00+01:00'))
      if ((await page.locator('div[role="dialog"]').count()) > 0) {
        await page.locator('div[role="dialog"]').getByRole('button', { name: 'Fermer', exact: true }).last().click()
        await page.waitForTimeout(200)
      }
      await page.getByRole('button', { name: 'Régime, périodes et déclarations', exact: true }).click()
      await page.getByRole('heading', { name: 'E-reporting du dossier' }).waitFor({ timeout: 10000 })
      await page.getByRole('table', { name: /^Périodes : / }).waitFor({ timeout: 10000 })
      await pas(page)
      if (attendu !== null) await page.getByRole('button', { name: attendu }).or(page.getByText(attendu)).first().waitFor({ timeout: 10000 })
    },
  })),
]

// « MES VENTES › FACTURES » (espace client, étape P4a) : l'onglet Factures en mode client, sur l'atelier de conseil (d7), et
// ses fenêtres — celles du cabinet, aux mots du client : une facture neuve (l'adresse de l'émetteur sans la case du cabinet),
// la transmission, les encaissements (sans « Banque », le relevé n'est pas lu et la fenêtre le dit), la déclaration et la
// contre-passation, l'avoir, l'aperçu. Puis l'accueil et « Mes pièces », pour la barre du bas du téléphone et ses cinq
// entrées (`nav`). La page ne se recharge pas d'une visite à l'autre : chacune ferme d'abord ce qui est ouvert.
export const VISITES_CLIENT = [
  { chemin: '#/mes-ventes', nom: 'client/mes-ventes', nav: true },
  // « Mon échéancier » (ligne 51.5, étape C1), ouvert à tout accès : les dates, et les montants des cotisations sous « Banque »
  // (la passe `client-banque`). La barre du bas y gagne son entrée.
  { chemin: '#/mon-echeancier', nom: 'client/mon-echeancier', nav: true, apres: (page) => page.locator('.echeance').first().waitFor({ timeout: 10000 }) },
  // « Mon analyse » (étape B9a), ouverte aux accès « Ventes » ou « Banque » : ses indicateurs (chiffre d'affaires facturé, créances,
  // solde du dernier relevé contrôlé, avec « Banque ») puis ses états de synthèse, lus dans les factures et les encaissements de
  // l'atelier. La visite attend la fin des lectures.
  {
    chemin: '#/mon-analyse', nom: 'client/mon-analyse', nav: true,
    apres: (page) => page.getByRole('heading', { name: 'Tes indicateurs' }).waitFor({ timeout: 10000 }),
  },
  // « Mes comptes » (étape C4b), derrière `SITUATIONS_PUBLIEES_EXPORTEES` — levé par `BANC_DRAPEAUX` (vite.config.ts), le banc donne
  // alors la case « Comptes » à l'accès de l'atelier ; baissé, la route n'existe pas et la visite le dit. Deux situations publiées :
  // la plus récente, face à N−1 (deux cartes de totaux, un tableau à trois colonnes aux postes longs) ; puis la plus ancienne, que son
  // cabinet n'a pas publiée avec l'exercice précédent. La barre du bas du téléphone gagne une entrée (`nav`).
  {
    chemin: '#/mes-comptes', nom: 'client/mes-comptes', nav: true,
    apres: (page) => page.getByRole('heading', { name: /^Situation arrêtée au/ }).waitFor({ timeout: 10000 }),
  },
  {
    chemin: '#/mes-comptes', nom: 'client/mes-comptes-sans-n-1', nav: true,
    apres: async (page) => {
      await page.getByRole('heading', { name: /^Situation arrêtée au/ }).waitFor({ timeout: 10000 })
      await page.locator('#comptes-situation').selectOption('sp-1')
      await page.getByText(/ton cabinet ne l’a pas publiée avec l’exercice précédent/).waitFor({ timeout: 10000 })
    },
  },
  // La carte « Ton dossier chez ton cabinet » de l'accueil (étape C2) : une ligne par exercice, sa phase aux mots du client. Puis
  // l'encart « Facture électronique » avec sa ligne « E-reporting » (C3) et celle des statuts non relus depuis plus de sept jours.
  {
    chemin: '#/accueil', nom: 'client/accueil-etat-du-dossier',
    apres: (page) => page.locator('ul.liste-etat-dossier li').first().waitFor({ timeout: 10000 }),
  },
  {
    chemin: '#/accueil', nom: 'client/accueil-ereporting',
    apres: async (page) => {
      await page.locator('section.encart-fe .encart-fe-titre', { hasText: /^E-reporting$/ }).waitFor({ state: 'attached', timeout: 10000 })
      await page.locator('section.encart-fe .encart-fe-titre', { hasText: /^Statuts des factures$/ }).waitFor({ state: 'attached', timeout: 10000 })
    },
  },
  // « Licences des composants » (HEIC-Q4) : la même page qu'au cabinet, tutoyée.
  {
    chemin: '#/licences-des-composants', nom: 'client/licences-des-composants', nav: true,
    apres: (page) => page.getByText(/^Tu trouveras ci-dessous/).waitFor(),
  },
  // « Sécurité du compte » (ligne 51.5, étape C7) : la même page qu'au cabinet, tutoyée, l'ajout ouvert.
  {
    chemin: '#/securite', nom: 'client/securite', nav: true,
    apres: async (page) => {
      await page.getByRole('button', { name: /Ajouter l’appareil/ }).click()
      await page.locator('img.qr-second-facteur').waitFor()
    },
  },
  // L'étape P4b : l'accueil et ses tuiles « À encaisser » et « À déclarer », puis les fenêtres que « Tes plateformes »
  // ouvre en mode client — la plateforme agréée de l'atelier (reliée), sa modification, et Super PDP (configuré).
  // L'accueil sans `nav` : sur téléphone, il cache la barre du bas (ses tuiles en tiennent lieu, `app-nav-accueil-client`
  // dans index.css), et la barre se mesure sur les autres écrans du client.
  // L'encart « Facture électronique » (étape A6b2) s'y ajoute : il ne lit son état qu'une fois les ventes lues, donc la visite
  // l'attend — sur téléphone, sa tuile (le titre et l'état en une ligne), sur ordinateur sa carte entière.
  {
    chemin: '#/accueil', nom: 'client/accueil',
    apres: (page) => page.locator('section.encart-fe .widget-sous-titre', { hasText: /^(Active|À compléter)/ }).waitFor({ timeout: 10000 }),
  },
  // L'avis du dernier changement du RIB de ses factures (étape A5b3a/b), sous la salutation : un RIB proposé depuis un accès de son
  // dossier, il y a trois jours (d7) — « Ventes » dans les deux passes, avec ou sans « Banque » — et son lien vers « Mes ventes ».
  {
    chemin: '#/accueil', nom: 'client/accueil-avis-rib',
    apres: (page) => page.locator('section.avis-rib-attente').waitFor({ timeout: 10000 }),
  },
  {
    chemin: '#/mes-ventes', nom: 'client/plateforme', fenetre: '.plateforme-client',
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('button', { name: 'Gérer ta plateforme', exact: true }).click()
      await page.getByRole('button', { name: 'Tester la connexion', exact: true }).waitFor({ timeout: 10000 })
    },
  },
  {
    chemin: '#/mes-ventes', nom: 'client/plateforme-modifier', fenetre: '.plateforme-client',
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('button', { name: 'Gérer ta plateforme', exact: true }).click()
      await page.getByRole('button', { name: 'Modifier', exact: true }).click()
      await page.getByRole('button', { name: 'Enregistrer', exact: true }).waitFor({ timeout: 10000 })
    },
  },
  {
    chemin: '#/mes-ventes', nom: 'client/superpdp', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('button', { name: 'Gérer Super PDP', exact: true }).click()
      await page.getByRole('button', { name: 'Changer les identifiants', exact: true }).waitFor({ timeout: 10000 })
    },
  },
  {
    chemin: '#/mes-ventes', nom: 'client/nouvelle', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('button', { name: '+ Nouvelle facture', exact: true }).click()
      await page.locator('select#type-client').selectOption('organisme_public')
      await page.locator('select#nature-operation').selectOption('mixte')
      await page.locator('#tiers-nom').waitFor({ timeout: 10000 })
    },
  },
  {
    chemin: '#/mes-ventes', nom: 'client/transmettre', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await boutonDeFacture(page, 'F2026-0007', 'Transmettre').click()
      await page.getByRole('button', { name: /^Déposer sur / }).waitFor({ timeout: 10000 })
    },
  },
  {
    chemin: '#/mes-ventes', nom: 'client/encaissements', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await boutonDeFacture(page, 'F2026-0007', 'Encaissements').click()
      await page.getByRole('button', { name: 'Enregistrer l’encaissement', exact: true }).waitFor({ timeout: 10000 })
    },
  },
  ...[
    { nom: 'client/declarer', bouton: 'Déclaré sur la plateforme', rang: 'last', attendu: 'Inscrire la déclaration' },
    // VOC-Q1 (A) : le client lit « Annuler » et « Enregistrer l’annulation » (la contre-passation est un mot du cabinet).
    { nom: 'client/contre-passer', bouton: 'Annuler', rang: 'first', attendu: /^Enregistrer l.annulation$/ },
  ].map(({ nom, bouton, rang, attendu }) => ({
    chemin: '#/mes-ventes', nom, fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await boutonDeFacture(page, 'F2026-0008', 'Encaissements').click()
      await page.getByRole('button', { name: bouton, exact: true })[rang]().click()
      await page.getByRole('button', { name: attendu, exact: true }).waitFor({ timeout: 10000 })
    },
  })),
  {
    chemin: '#/mes-ventes', nom: 'client/avoir', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await boutonDeFacture(page, 'F2026-0007', 'Avoir').click()
      await page.getByRole('button', { name: /^Valider l.avoir$/ }).waitFor({ timeout: 10000 })
    },
  },
  {
    chemin: '#/mes-ventes', nom: 'client/apercu', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await boutonDeFacture(page, 'F2026-0007', 'Aperçu').click()
      await page.getByText(/N° TVA intracommunautaire FR/).waitFor({ timeout: 10000 })
    },
  },
  { chemin: '#/mes-pieces', nom: 'client/mes-pieces', nav: true },
  { chemin: '#/ma-simulation', nom: 'client/ma-simulation', nav: true },
  // « Mes ventes › Règlements » (étape A3) : la même vue, aux mots du client ; sans « Banque », le mouvement du virement
  // de F2026-0008 se dit sans être nommé.
  {
    chemin: '#/mes-ventes', nom: 'client/règlements', nav: true,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('tab', { name: 'Règlements', exact: true }).click()
      await page.getByRole('table', { name: 'Règlements' }).waitFor({ timeout: 10000 })
    },
  },
  // « Ton adresse de réception » (étape A6b1) : le bloc de « Tes plateformes » (mesuré avec « Mes ventes », plus haut), sa fenêtre aux
  // mots du client — l'adresse à venir, l'historique sans « par le client » — et le formulaire d'une nouvelle adresse.
  {
    chemin: '#/mes-ventes', nom: 'client/adresse-réception', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      // La visite d'avant a pu laisser « Règlements » ou « Articles » : « Tes plateformes » est au-dessus des factures.
      const vue = page.getByRole('tab', { name: 'Factures', exact: true })
      if ((await vue.count()) > 0) await vue.first().click()
      await page.getByRole('button', { name: 'Gérer ton adresse', exact: true }).click()
      await page.getByRole('table', { name: 'Historique des adresses' }).waitFor({ timeout: 10000 })
    },
  },
  {
    chemin: '#/mes-ventes', nom: 'client/adresse-réception-nouvelle', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      // La visite d'avant a pu laisser « Règlements » ou « Articles » : « Tes plateformes » est au-dessus des factures.
      const vue = page.getByRole('tab', { name: 'Factures', exact: true })
      if ((await vue.count()) > 0) await vue.first().click()
      await page.getByRole('button', { name: 'Gérer ton adresse', exact: true }).click()
      await page.getByRole('button', { name: 'Déclarer une nouvelle adresse', exact: true }).click()
      await page.locator('#adresse-identifiant').fill('987654324_98765432400019')
      await page.getByText(/^Cet identifiant s’écrit de 2 façons/).waitFor({ timeout: 10000 })
      await page.getByRole('radio', { name: /Confirmée par la plateforme/ }).check()
      await page.locator('#adresse-verifiee-le').waitFor({ timeout: 10000 })
    },
  },
  // « Mes ventes › Articles » (étape A2a) : le même catalogue aux mots du client — sans « par le client », ton cabinet le lit
  // aussi —, puis la saisie d'un article neuf, aux libellés du client.
  {
    chemin: '#/mes-ventes', nom: 'client/articles', nav: true,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('tab', { name: 'Articles', exact: true }).click()
      await page.getByRole('table', { name: 'Articles' }).waitFor({ timeout: 10000 })
      await page.getByRole('checkbox', { name: 'Retirés', exact: true }).check()
      await page.getByText(/^Retiré le /).first().waitFor({ timeout: 10000 })
    },
  },
  {
    chemin: '#/mes-ventes', nom: 'client/articles-nouveau', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('tab', { name: 'Articles', exact: true }).click()
      await page.getByRole('button', { name: '+ Nouvel article', exact: true }).click()
      await page.locator('#article-designation').fill('Intervention de dépannage en urgence, déplacement, main-d’œuvre et fournitures courantes comprises')
      await page.locator('#article-reference').fill('CONS-H')
      await page.getByText(/^La référence « CONS-H » est déjà celle/).waitFor({ timeout: 10000 })
    },
  },
  // « Mes ventes › Clients » (étape A4b1) : le même fichier aux mots du client — sans « par le client », ton cabinet le lit aussi —,
  // sous « Retirés » ; puis la saisie d'un client neuf aux libellés du client (le SIRET d'un autre refusé) ; puis la confirmation de
  // l'effacement, aux mots du client (« Tes factures… »).
  {
    chemin: '#/mes-ventes', nom: 'client/clients', nav: true,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('tab', { name: 'Clients', exact: true }).click()
      await page.getByRole('table', { name: 'Clients' }).waitFor({ timeout: 10000 })
      await page.getByRole('checkbox', { name: 'Retirés', exact: true }).check()
      await page.getByText(/^Retiré le /).first().waitFor({ timeout: 10000 })
      if ((await page.getByText(/Contact effacé/).count()) > 0) throw new Error('un contact effacé paraît dans la liste des clients')
    },
  },
  {
    chemin: '#/mes-ventes', nom: 'client/clients-nouveau', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('tab', { name: 'Clients', exact: true }).click()
      await page.getByRole('button', { name: '+ Nouveau client', exact: true }).click()
      await page.locator('#contact-nom').fill('Service des achats d’une communauté de communes fictive, nom volontairement long pour éprouver le passage à la ligne')
      await page.locator('#contact-type').selectOption('assujetti')
      await page.locator('#contact-adresse').fill('Hôtel de la communauté, place de la Mairie, 13999 Démoville')
      await page.locator('#contact-siren').fill('123456782')
      await page.locator('#contact-siret').fill('12345678200010')
      await page.getByText(/^Le SIRET « 12345678200010 » est déjà celui du contact « Société Alpha Conseil »/).waitFor({ timeout: 10000 })
    },
  },
  {
    chemin: '#/mes-ventes', nom: 'client/clients-effacer', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('tab', { name: 'Clients', exact: true }).click()
      await page.locator('tr', { hasText: 'Commune de Démoville' }).getByRole('button', { name: 'Effacer', exact: true }).click()
      await page.getByRole('alertdialog').getByText(/^Tes factures qui le nomment gardent leur copie/).waitFor({ timeout: 10000 })
    },
  },
  // « Un client dans la facture » (étape A4b2), aux mots du client : le choix, la ligne remplie puis l'échéance proposée après une date
  // d'émission changée, la confirmation d'un client déjà saisi, et « Enregistrer ce client » (le SIRET d'un autre refusé, nommé).
  {
    chemin: '#/mes-ventes', nom: 'client/client-choix', fenetre: FENETRE_ARTICLE,
    apres: async (page) => {
      await ouvrirLaFactureDesClients(page)
      await page.getByRole('button', { name: 'Choisir un client', exact: true }).click()
      await page.getByRole('dialog', { name: 'Choisir un client' }).getByRole('button', { name: /^Société Alpha Conseil/ }).waitFor({ timeout: 10000 })
    },
  },
  {
    chemin: '#/mes-ventes', nom: 'client/client-ligne', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await ouvrirLaFactureDesClients(page)
      await choisirUnClient(page, /^Commune de Démoville/)
      await page.locator('#date-emission').fill('2026-12-01')
      await page.getByRole('button', { name: 'Recalculer l’échéance', exact: true }).waitFor({ timeout: 10000 })
    },
  },
  {
    chemin: '#/mes-ventes', nom: 'client/client-remplacer', fenetre: FENETRE_ARTICLE,
    apres: async (page) => {
      await ouvrirLaFactureDesClients(page)
      await page.locator('#tiers-nom').fill('Cliente saisie à la main, au nom volontairement long pour éprouver le passage à la ligne de la confirmation')
      await page.locator('#tiers-siret').fill('10000020700017')
      await page.locator('#tiers-adresse').fill('Une adresse saisie à la main, 13999 Démoville')
      await choisirUnClient(page, /^Société Alpha Conseil/)
      await page.getByRole('alertdialog', { name: 'Remplacer le client de la facture ?' }).waitFor({ timeout: 10000 })
    },
  },
  {
    chemin: '#/mes-ventes', nom: 'client/client-enregistrer', fenetre: FENETRE_ARTICLE,
    apres: async (page) => {
      await ouvrirLaFactureDesClients(page)
      await page.locator('#tiers-nom').fill('Cliente saisie à la main, au nom volontairement long pour éprouver le passage à la ligne de la fenêtre')
      await page.locator('#tiers-siren').fill('123456782')
      await page.locator('#tiers-siret').fill('12345678200010')
      await page.locator('#type-client').selectOption('assujetti')
      await page.locator('#tiers-adresse').fill('Une adresse saisie à la main, 13999 Démoville')
      await page.getByRole('button', { name: 'Enregistrer ce client', exact: true }).click()
      await page.getByRole('heading', { name: 'Nouveau client' }).waitFor({ timeout: 10000 })
      await page.getByText(/^Le SIRET « 12345678200010 » est déjà celui du contact « Société Alpha Conseil »/).waitFor({ timeout: 10000 })
    },
  },
  // « Un article dans la facture » (étape A2b), aux mots du client : le choix, la ligne remplie, la confirmation d'une ligne déjà
  // saisie, celle du nouveau prix, et la saisie d'un article tiré d'une ligne.
  {
    chemin: '#/mes-ventes', nom: 'client/article-choix', fenetre: FENETRE_ARTICLE,
    apres: async (page) => {
      await ouvrirLaFacture(page)
      await page.getByRole('button', { name: 'Choisir un article, ligne 1', exact: true }).click()
      await page.getByRole('button', { name: /^Joint torique de remplacement/ }).waitFor({ timeout: 10000 })
    },
  },
  {
    chemin: '#/mes-ventes', nom: 'client/article-ligne', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await ouvrirLaFacture(page)
      await choisirUnArticle(page, /^Audit de l’organisation commerciale/)
      await ligneDuFormulaire(page, 0).locator('input[data-champ-nombre]').nth(1).fill('1300')
      await page.getByRole('button', { name: 'Mettre l’article à ce prix, ligne 1', exact: true }).waitFor({ timeout: 10000 })
    },
  },
  {
    chemin: '#/mes-ventes', nom: 'client/article-remplacer', fenetre: FENETRE_ARTICLE,
    apres: async (page) => {
      await ouvrirLaFacture(page)
      await ligneDuFormulaire(page, 0).locator('input').first().fill('Intervention de dépannage en urgence, déplacement et main-d’œuvre, le soir')
      await ligneDuFormulaire(page, 0).locator('input[data-champ-nombre]').nth(1).fill('12.5')
      await choisirUnArticle(page, /^Séance de conseil en gestion/)
      await page.getByRole('alertdialog', { name: 'Remplacer le contenu de la ligne ?' }).waitFor({ timeout: 10000 })
    },
  },
  {
    chemin: '#/mes-ventes', nom: 'client/article-prix', fenetre: FENETRE_ARTICLE,
    apres: async (page) => {
      await ouvrirLaFacture(page)
      await choisirUnArticle(page, /^Joint torique de remplacement/)
      await ligneDuFormulaire(page, 0).locator('input[data-champ-nombre]').nth(1).fill('0.2')
      await page.getByRole('button', { name: 'Mettre l’article à ce prix, ligne 1', exact: true }).click()
      await page.getByRole('alertdialog', { name: 'Mettre l’article à ce prix ?' }).waitFor({ timeout: 10000 })
    },
  },
  {
    chemin: '#/mes-ventes', nom: 'client/article-enregistrer', fenetre: FENETRE_ARTICLE,
    apres: async (page) => {
      await ouvrirLaFacture(page)
      await ligneDuFormulaire(page, 0).locator('input').first().fill('Intervention de dépannage en urgence, déplacement et main-d’œuvre, le soir')
      await ligneDuFormulaire(page, 0).locator('input[data-champ-nombre]').nth(1).fill('0.123456')
      await page.getByRole('button', { name: 'Enregistrer comme article, ligne 1', exact: true }).click()
      await page.getByRole('heading', { name: 'Nouvel article' }).waitFor({ timeout: 10000 })
    },
  },
  // « Importer des clients » (étape A4b3b), aux mots du client : la fenêtre, la correspondance, les refus, l'aperçu prêt.
  {
    chemin: '#/mes-ventes', nom: 'client/clients-import', fenetre: FENETRE_FACTURE,
    apres: async (page) => { await ouvrirLImport(page, null) },
  },
  {
    chemin: '#/mes-ventes', nom: 'client/clients-import-correspondance', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await ouvrirLImport(page, IMPORT_CORRESPONDANCE)
      await page.getByText(/^L’aperçu attend : les colonnes/).waitFor({ timeout: 10000 })
    },
  },
  {
    chemin: '#/mes-ventes', nom: 'client/clients-import-refus', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await ouvrirLImport(page, IMPORT_REFUS)
      await page.locator('#contacts-import-type-unique').selectOption('assujetti')
      await page.getByText(/^Ligne 1 : Le SIRET « 12345678200010 » est déjà celui du contact « Société Alpha Conseil »/).waitFor({ timeout: 10000 })
    },
  },
  {
    chemin: '#/mes-ventes', nom: 'client/clients-import-prêt', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await ouvrirLImport(page, IMPORT_PRET)
      await page.locator('#contacts-import-type-unique').selectOption('assujetti')
      await page.getByRole('button', { name: 'Importer 3 clients', exact: true }).waitFor({ timeout: 10000 })
    },
  },
  // « Exporter la fiche » (étape A4b3c), aux mots du client : la phrase tutoyée, le geste sur chaque ligne, le message après le clic.
  {
    chemin: '#/mes-ventes', nom: 'client/clients-exporter',
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('tab', { name: 'Clients', exact: true }).click()
      await page.getByRole('table', { name: 'Clients' }).waitFor({ timeout: 10000 })
      await page.getByText(/^« Exporter la fiche » télécharge toute la fiche d’un de tes clients/).waitFor({ timeout: 10000 })
      await page.locator('tr', { hasText: 'Commune de Démoville' }).getByRole('button', { name: 'Exporter la fiche', exact: true }).click()
      await page.getByText(/^Fiche de « Commune de Démoville[^»]*» exportée : fiche-client-commune-de-demoville-[a-z0-9-]+-\d{4}-\d{2}-\d{2}\.csv\./).waitFor({ timeout: 10000 })
      await page.getByText(/^« Exporter la fiche » télécharge/).scrollIntoViewIfNeeded()
    },
  },
  // Le code client (EXP58-Q2), aux mots du client : la phrase tutoyée, et le code sous le nom de chaque fiche.
  {
    chemin: '#/mes-ventes', nom: 'client/clients-codes',
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('tab', { name: 'Clients', exact: true }).click()
      await page.getByRole('table', { name: 'Clients' }).waitFor({ timeout: 10000 })
      await page.getByText(/^Code client C\d{5}$/).first().waitFor({ timeout: 10000 })
      await page.getByText(/^Chacun de tes clients reçoit à sa création un code/).scrollIntoViewIfNeeded()
    },
  },
  // « Paramètres » (étape A5b1), aux mots du client : son RIB proposé « en attente de la confirmation de ton cabinet », sans
  // « Confirmer le RIB » ; puis le formulaire, qui dit ce que deviendra le RIB changé.
  {
    chemin: '#/mes-ventes', nom: 'client/parametres',
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('tab', { name: 'Paramètres', exact: true }).click()
      await page.getByText('Paramètres en cours', { exact: true }).waitFor({ timeout: 10000 })
      await page.getByText(/en attente de la confirmation de ton cabinet\.$/).first().waitFor({ timeout: 10000 })
      if ((await page.getByRole('button', { name: 'Confirmer le RIB' }).count()) > 0) throw new Error('« Confirmer le RIB » paraît chez le client')
      // Le logo des factures (étape A5c2a), aux mots du client : la passe du client voit la courante sans logo (fauxSupabase.ts dit
      // pourquoi), le bloc dit qu'aucun n'est posé et offre le choix d'un fichier.
      await page.getByText('Ton cabinet voit ce logo et peut le changer, comme toi.', { exact: false }).waitFor({ timeout: 10000 })
      await page.getByText('Aucun logo n’est posé.', { exact: true }).waitFor({ timeout: 10000 })
    },
  },
  {
    chemin: '#/mes-ventes', nom: 'client/parametres-modifier', fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      await fermerLesFenetres(page)
      await page.getByRole('tab', { name: 'Paramètres', exact: true }).click()
      await page.getByRole('button', { name: 'Modifier les paramètres', exact: true }).click()
      await page.getByRole('heading', { name: 'Modifier les paramètres' }).waitFor({ timeout: 10000 })
      await page.locator('#parametres-iban').fill('FR93 9999 9000 0100 0000 0000 100')
      await page.getByText(/^Le RIB change : il ne sera que proposé/).waitFor({ timeout: 10000 })
    },
  },
]

// « Ma banque » (espace client, étape P9), pour la seule passe `client-banque` : le relevé, puis le détail d'un mouvement
// sur lequel le cabinet a posé une question (le fil, la précision à écrire, les pièces à envoyer), puis celui d'un
// mouvement pour lequel une pièce est déjà envoyée.
// LA PASSE DU MEMBRE DE L'ÉQUIPE QUI EST AUSSI CLIENT D'UN DOSSIER (23Q2Q2Q1-Q1) : « Comptable » du cabinet, assigné au cabinet
// infirmier (d1) et à l'atelier (d7), client de Marc Petit (d3). La liste du cabinet — le tableau de bord et la barre latérale —
// ne montre que les deux premiers ; l'adresse directe du troisième dit qu'il ne lui est pas ouvert, sans onglet ni assistant.
// Chaque visite VÉRIFIE ce qu'elle mesure : une liste qui montrerait Marc Petit, ou une page qui monterait ses onglets, fait
// tomber le banc au lieu d'être mesurée.
const NOMS_DU_MEMBRE = ['Atelier Bernard Conseil', 'Cabinet infirmier Moreau']
// LA PASSE `client-documents` (étapes B1 à B8 et LM6, en production le 03/12/2026) : le compte du banc porte « Achats » et
// « Documents » sans « Ventes », « Banque » ni « Caisse » — la barre du bas n'a donc que ses entrées de base, et les cinq entrées
// neuves (`nav-hors-barre-du-bas`) se joignent par les tuiles de l'accueil. Les écrans : « Mes documents » (une liasse lue, une
// attestation au nom de fichier long), « Mes demandes » (une ouverte et en retard, une répondue, une close), « Mes achats » (un
// paiement déclaré, un retiré, une échéance dépassée), « Mes notes de frais » (un brouillon, une soumise, une approuvée, une
// refusée) et « Mes lettres de mission » (la dernière proposée, l'ancienne acceptée sur papier). `nav: 'sans-ventes'` : la
// mesure de la barre du bas n'exige pas l'entrée « Mes ventes ».
export const VISITES_DOCUMENTS_CLIENT = [
  { chemin: '#/accueil', nom: 'client/accueil-documents', nav: false, apres: (page) => page.locator('.main').getByText('Mes demandes', { exact: true }).first().waitFor({ timeout: 10000 }) },
  { chemin: '#/mes-documents', nom: 'client/mes-documents', nav: 'sans-ventes', apres: (page) => page.getByText('Liasse fiscale 2025').first().waitFor({ timeout: 10000 }) },
  { chemin: '#/mes-demandes', nom: 'client/mes-demandes', nav: 'sans-ventes', apres: (page) => page.getByText(/Relevé de la carte professionnelle/).first().waitFor({ timeout: 10000 }) },
  { chemin: '#/mes-achats', nom: 'client/mes-achats', nav: 'sans-ventes', apres: (page) => page.locator('li.card').first().waitFor({ timeout: 10000 }) },
  { chemin: '#/mes-notes-de-frais', nom: 'client/mes-notes-de-frais', nav: 'sans-ventes', apres: (page) => page.getByText(/Taxi pour rejoindre le cabinet/).first().waitFor({ timeout: 10000 }) },
  { chemin: '#/mes-lettres-de-mission', nom: 'client/mes-lettres-de-mission', nav: 'sans-ventes', apres: (page) => page.getByRole('heading', { name: /^Lettre proposée le/ }).first().waitFor({ timeout: 10000 }) },
  // PATIENT-DOC-Q1 (`REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE` baissé : « non jouée » sans `BANC_DRAPEAUX`) : la consigne du dossier de santé
  // nomme ce qui porte le numéro d'un patient, puis un document que la lecture dit en porter un se refuse, tutoyé, sans rien déposer.
  {
    chemin: '#/mes-pieces', nom: 'client/numero-de-securite-sociale-au-depot', nav: 'sans-ventes', drapeau: 'REFUS_DES_NUMEROS_DE_SECURITE_SOCIALE',
    apres: async (page) => {
      // La lecture fictive d'`extract-piece` ne répond que sous `banc-ecritures` ; le refus vient avant le stockage, rien ne s'écrit.
      await avecLevier(page, 'banc-ecritures', '1')
      try {
        await page.getByText(/numéro de sécurité sociale d’un patient ne se dépose pas ici non plus/).first().waitFor({ timeout: 10000 })
        await page.locator('input[type=file][multiple]').first().setInputFiles(DOCUMENT_AU_NUMERO_DE_SECURITE_SOCIALE)
        const refus = page.getByText(/il peut porter des données de santé, il ne se dépose donc pas ici/).first()
        await refus.waitFor({ timeout: 20000 })
        await refus.scrollIntoViewIfNeeded()
      } finally {
        await sansLevier(page, 'banc-ecritures')
      }
    },
  },
  // KM2027-Q1 (la n° 60, en production, `BAREME_DU_DERNIER_MILLESIME_PREVU` levé : servie nue) : le 15/01/2027,
  // une note de kilomètres saisie, dont l'avis dit le barème de 2026. La DERNIÈRE de la passe : elle fige l'horloge de la page.
  {
    chemin: '#/mes-notes-de-frais', nom: 'client/note-au-dernier-bareme', nav: 'sans-ventes',
    apres: async (page) => {
      await page.clock.setFixedTime(new Date('2027-01-15T10:00:00+01:00'))
      await page.reload()
      await page.getByRole('button', { name: 'Nouvelle note', exact: true }).click()
      const carte = page.getByLabel('Nouvelle note de frais')
      await carte.getByLabel('Nature').selectOption('kilometres')
      await carte.getByLabel('Motif').fill('Tournée des patients de Saint-Martin-de-Crau, trois visites à domicile')
      await carte.getByLabel('Distance (km)').fill('45')
      await carte.getByLabel('Véhicule').selectOption('voiture')
      await carte.getByLabel('Puissance fiscale (CV)').fill('3')
      await carte.getByLabel('Électrique').selectOption('non')
      const avis = carte.getByText(/ta note se calcule au dernier, celui de 2026/)
      await avis.waitFor({ timeout: 10000 })
      await avis.scrollIntoViewIfNeeded()
    },
  },
]

export const VISITES_MEMBRE = [
  {
    nom: 'membre/tableau-de-bord', chemin: '#/dossiers', sansAssistant: true,
    apres: async (page) => {
      await page.locator('.cellule-identite-nom').first().waitFor()
      const noms = (await page.locator('.cellule-identite-nom').allTextContents()).sort()
      if (JSON.stringify(noms) !== JSON.stringify(NOMS_DU_MEMBRE)) throw new Error(`tableau de bord du membre : ${noms.join(', ')}`)
      if ((await page.getByText('Marc Petit').count()) > 0) throw new Error('tableau de bord du membre : Marc Petit paraît')
    },
  },
  {
    nom: 'membre/barre-laterale', dossier: 'd1', onglet: 'pieces',
    apres: async (page) => {
      // Sur téléphone, la barre latérale devient la barre du haut, sans liste des dossiers : la vérification ne vaut qu'au-delà.
      const liste = page.getByRole('region', { name: 'Dossiers' })
      if (!(await liste.isVisible())) return
      await liste.getByText('Atelier Bernard Conseil').waitFor()
      if ((await liste.getByText('Marc Petit').count()) > 0) throw new Error('barre latérale du membre : Marc Petit paraît')
    },
  },
  {
    nom: 'membre/dossier-ferme', dossier: 'd3', onglet: 'checklist', sansAssistant: true,
    apres: async (page) => {
      await page.getByText(/ne vous est pas ouvert dans l’espace du cabinet/).waitFor()
      if ((await page.locator('.nav-groupes').count()) > 0) throw new Error('dossier fermé : la barre des onglets paraît')
      if ((await page.getByRole('button', { name: 'Assistant', exact: true }).count()) > 0) throw new Error('dossier fermé : l’assistant paraît')
    },
  },
]

// LA PASSE DU CABINET NEUF (`cabinet-neuf`, 02/12/2026) : le premier jour d'un autre cabinet d'expertise comptable, tel que
// `create-cabinet` le crée — le socle seul des modules, le chef seul dans l'équipe, aucun dossier —, puis son premier dossier, tout
// juste créé et vide, ouvert onglet par onglet. Le levier `banc-cabinet-neuf` du faux Supabase (`vide`, puis `dossier-neuf`) se lit au
// chargement d'un module : chaque visite le pose et recharge la page s'il change (`cabinetNeuf`). Aucun module n'est ouvert, donc ni
// le bouton « Assistant » ni son volet (`sansAssistant` partout). Chaque visite VÉRIFIE ce qu'elle mesure : une phrase attendue qui
// manque fait tomber la visite au lieu d'être mesurée.
const cabinetNeuf = async (page, valeur) => {
  if ((await page.evaluate(() => localStorage.getItem('banc-cabinet-neuf'))) === valeur) return
  await page.evaluate((v) => localStorage.setItem('banc-cabinet-neuf', v), valeur)
  await page.reload()
  await attendreLEtat(page)
}
const ongletNeuf = (onglet, verifier) => ({
  nom: `cabinet-neuf/dossier-${onglet}`, chemin: `#/dossiers/dn/${onglet}`, sansAssistant: true,
  apres: async (page) => {
    await cabinetNeuf(page, 'dossier-neuf')
    await page.getByRole('heading', { name: 'Anne Durand' }).first().waitFor({ timeout: 10000 })
    if (verifier) await verifier(page)
  },
})
const AVIS_DU_MODULE = (module) => `[data-module-ferme="${module}"]`
export const VISITES_CABINET_NEUF = [
  {
    nom: 'cabinet-neuf/tableau-de-bord', chemin: '#/dossiers', sansAssistant: true,
    apres: async (page) => {
      await cabinetNeuf(page, 'vide')
      await page.getByText('Aucun dossier client pour l’instant : « Nouveau dossier » crée le premier.').waitFor({ timeout: 10000 })
    },
  },
  {
    nom: 'cabinet-neuf/nouveau-dossier', chemin: '#/dossiers?nouveau=1', sansAssistant: true,
    fenetre: '[aria-labelledby="fenetre-nouveau-dossier"]',
    apres: async (page) => {
      await cabinetNeuf(page, 'vide')
      await page.getByRole('dialog', { name: 'Nouveau dossier' }).waitFor({ timeout: 10000 })
      await page.getByText('Le cabinet n’a pas de modèle de plan').waitFor()
    },
  },
  {
    nom: 'cabinet-neuf/equipe', chemin: '#/equipe', sansAssistant: true,
    apres: async (page) => {
      await cabinetNeuf(page, 'vide')
      await page.getByText('Seul chef du cabinet').waitFor({ timeout: 10000 })
      if ((await page.getByRole('button', { name: 'Retirer', exact: true }).count()) > 0) throw new Error('équipe : le seul chef peut se retirer')
    },
  },
  {
    nom: 'cabinet-neuf/apparence', chemin: '#/apparence', sansAssistant: true,
    apres: async (page) => {
      await cabinetNeuf(page, 'vide')
      await page.getByRole('heading', { name: 'Modules de votre cabinet' }).waitFor({ timeout: 10000 })
      await page.getByText('Aucun des 8 modules n’est ouvert à votre cabinet.').waitFor()
    },
  },
  ongletNeuf('checklist', async (page) => {
    await page.getByText('Documents attendus').first().waitFor()
    if ((await page.locator('.encart-fe').getByRole('button', { name: 'Régler dans Justificatifs' }).count()) > 0) {
      throw new Error('Vue d’ensemble : l’encart de la facture électronique mène à Justificatifs, sans son module')
    }
    await page.locator(AVIS_DU_MODULE('facture_electronique')).waitFor()
  }),
  ongletNeuf('pieces', async (page) => { await page.getByText(/^Aucune pièce( pour cet exercice)? : déposez des justificatifs/).waitFor() }),
  // Le dossier neuf, sans relevé (relecture du 18/12/2026) : « Aucun écart » en une phrase plutôt que trois zéros, et la liste vide
  // qui renvoie à l'import du premier relevé, jamais « dans ce filtre ».
  ongletNeuf('banque', async (page) => {
    await page.locator(AVIS_DU_MODULE('connexion_bancaire')).waitFor()
    await page.getByText(/^Aucun écart : aucun mouvement à rapprocher/).waitFor()
    await page.getByText(/^Aucun mouvement bancaire dans le dossier\s*: importez le premier relevé/).waitFor()
    if ((await page.getByText('Aucun mouvement bancaire dans ce filtre.').count()) > 0) throw new Error('Banque : « dans ce filtre » d’un dossier sans relevé')
  }),
  ongletNeuf('ecritures', async (page) => { await page.locator(AVIS_DU_MODULE('tenue')).waitFor() }),
  ongletNeuf('tva', async (page) => { await page.getByRole('heading', { name: 'Statut de TVA' }).waitFor() }),
  ongletNeuf('informations', async (page) => {
    await page.getByRole('heading', { name: 'Identité du dossier' }).waitFor()
    for (const titre of ['Source des ventes', 'Numérotation des factures', 'Dossier du cabinet']) {
      if ((await page.getByRole('heading', { name: titre, exact: true }).count()) > 0) throw new Error(`Informations : « ${titre} » sans son module`)
    }
  }),
  // L'adresse directe d'un onglet fermé : l'avis de son module, à la place de l'onglet.
  ongletNeuf('factures', async (page) => {
    await page.locator(AVIS_DU_MODULE('facturation')).getByText(/L’onglet «\s*Factures émises\s*» appartient au module «\s*Facturation\s*»/).waitFor()
  }),
  {
    nom: 'cabinet-neuf/tableau-de-bord-un-dossier', chemin: '#/dossiers', sansAssistant: true,
    apres: async (page) => {
      await cabinetNeuf(page, 'dossier-neuf')
      await page.locator('.cellule-identite-nom', { hasText: 'Anne Durand' }).first().waitFor({ timeout: 10000 })
    },
  },
]

// « MA CAISSE » (ligne 26.6, étape C12a), pour la seule passe `client-caisse` : l'accueil et sa tuile ; la caisse du mois en cours
// (sans mouvement : la phrase), puis celle de septembre 2026 — le report, les recettes du cabinet et celle du praticien, ses deux
// gestes, le versement en banque ; la correction de sa recette, le formulaire repris ; un prélèvement qui viderait la caisse,
// refusé avant le clic sous les mots de la base.
// Une visite qui suit une autre à la même adresse retrouve sa fenêtre ouverte (le saut à la même ancre ne recharge rien) : on relit.
async function pageRelue(page) {
  await page.reload()
  await attendreLEtat(page)
}
// La fenêtre d'import des paiements de l'assurance maladie du praticien, son fichier choisi (un nom long) et la part obligatoire
// réglée colonne par colonne : l'aperçu, une journée à sept chiffres. Rien ne part avant le clic (le banc n'écrit pas).
const PAIEMENTS_DU_PRATICIEN = 'Facture;Journée AMO;Montant AMO;Régime;Caisse\n1;12/10/2026;23,50;1;131\n2;12/10/2026;1234567,89;1;131\n3;13/10/2026;18,00;1;131\n'
async function paiementsDuPraticienRegles(page) {
  await pageRelue(page)
  await page.getByRole('button', { name: 'Importer un fichier de paiements', exact: true }).click()
  const fenetre = page.getByRole('dialog', { name: 'Importer des paiements de l’assurance maladie' })
  await fenetre.locator('#paiements-am-fichier').setInputFiles({
    name: 'export-des-paiements-de-l-assurance-maladie-du-mois-d-octobre-2026-version-definitive.csv', mimeType: 'text/csv',
    buffer: Buffer.from(PAIEMENTS_DU_PRATICIEN),
  })
  const part = fenetre.locator('fieldset', { hasText: 'Part obligatoire' })
  await part.locator('legend input[type=checkbox]').check()
  await part.getByLabel('Journée comptable').selectOption({ label: 'Journée AMO' })
  await part.getByLabel('Montant payé').selectOption({ label: 'Montant AMO' })
  await fenetre.getByRole('button', { name: 'Importer 2 paiements', exact: true }).waitFor({ timeout: 10000 })
  return fenetre
}
const choisirSeptembre = async (page) => {
  await page.locator('#caisse-mois').selectOption('9')
  await page.getByRole('heading', { name: 'Septembre 2026' }).waitFor({ timeout: 10000 })
}
// UNE FONCTION REFUSÉE, DITE AU PRATICIEN SANS LE MESSAGE DE LA BASE (PRAT2, 02/12/2026) : sur le modèle des `client/*-refusees`,
// sous le levier `banc-fonction-refusee` (fauxSupabase.ts : 42501, comme PostgREST), l'écran dit ce que le refus empêche ; le motif
// brut (« permission denied for function … ») ne vit que dans l'infobulle de la phrase. Le levier se retire ensuite, pour que les
// visites suivantes, qui rechargent la page, lisent comme avant.
const visiteSousFonctionRefusee = ({ nom, chemin, nav, fonction, attendu }) => ({
  chemin, nom, nav,
  apres: async (page) => {
    await page.evaluate((f) => localStorage.setItem('banc-fonction-refusee', f), fonction)
    await page.reload()
    try {
      const phrase = page.getByText(attendu).first()
      await phrase.waitFor({ timeout: 10000 })
      await phrase.scrollIntoViewIfNeeded()
      const texte = await page.locator('.main').innerText()
      if (/permission denied|42501/.test(texte)) throw new Error('le message brut de la base se lit à l’écran du praticien')
      if (!(await phrase.getAttribute('title'))) throw new Error('le motif du refus manque à l’infobulle')
    } finally {
      await page.evaluate(() => localStorage.removeItem('banc-fonction-refusee'))
    }
  },
})

export const VISITES_CAISSE_CLIENT = [
  { chemin: '#/accueil', nom: 'client/caisse-accueil', apres: async (page) => { await page.getByRole('link', { name: /Ma caisse/ }).first().waitFor({ timeout: 10000 }) } },
  // « Mon échéancier » (étape C1) sur le cabinet infirmier, avec « Banque » : ses cotisations et leurs montants, et la carte de
  // l'accueil, sous les sept entrées de la barre du bas (huit avec la sienne).
  { chemin: '#/accueil', nom: 'client/echeancier-accueil', apres: (page) => page.locator('.echeance').first().waitFor({ timeout: 10000 }) },
  // L'état du dossier (C2) et la ligne d'e-reporting (C3) du cabinet infirmier, sans régime confirmé : la phrase la plus longue.
  { chemin: '#/accueil', nom: 'client/etat-du-dossier-caisse', apres: (page) => page.locator('ul.liste-etat-dossier li').first().waitFor({ timeout: 10000 }) },
  {
    chemin: '#/accueil', nom: 'client/ereporting-sans-regime-caisse',
    apres: (page) => page.locator('section.encart-fe .encart-fe-titre', { hasText: /^E-reporting$/ }).waitFor({ state: 'attached', timeout: 10000 }),
  },
  { chemin: '#/mon-echeancier', nom: 'client/mon-echeancier-caisse', nav: true, apres: (page) => page.locator('.echeance').first().waitFor({ timeout: 10000 }) },
  { chemin: '#/ma-caisse', nom: 'client/ma-caisse', nav: true, apres: async (page) => { await page.getByText(/^Ta caisse n’a bougé aucun jour d|^Au \d/).first().waitFor({ timeout: 10000 }) } },
  { chemin: '#/ma-caisse', nom: 'client/ma-caisse-septembre', nav: true, apres: choisirSeptembre },
  {
    chemin: '#/ma-caisse', nom: 'client/ma-caisse-correction', nav: true,
    apres: async (page) => {
      await choisirSeptembre(page)
      await page.getByRole('button', { name: 'Corriger', exact: true }).first().click()
      await page.getByRole('button', { name: 'Remplacer', exact: true }).waitFor({ timeout: 10000 })
    },
  },
  {
    chemin: '#/ma-caisse', nom: 'client/ma-caisse-refus', nav: true,
    apres: async (page) => {
      await choisirSeptembre(page)
      await page.locator('#caisse-genre').selectOption('prelevement')
      await page.locator('#caisse-date').fill('2026-09-02')
      await page.locator('#caisse-montant').fill('5000')
      await page.getByText(/^Ce prélèvement de 5[\s\u202f\u00a0]?000,00[\s\u202f\u00a0]€ rendrait la caisse négative/).waitFor({ timeout: 10000 })
    },
  },
  {
    chemin: '#/ma-caisse', nom: 'client/ma-caisse-nombre-refuse', nav: true,
    apres: async (page) => {
      await choisirSeptembre(page)
      await refuserUnNombre(page, page.locator('#caisse-montant'), 'abc')
    },
  },
  // LE PAIEMENT D'UNE PIÈCE PAR LA CAISSE, DEPUIS « MES PIÈCES » (étape C12b) : la pièce payée « par toi », son paiement ouvert
  // avec « Retirer » ; puis le formulaire d'une autre pièce, un montant qui viderait la caisse, refusé avant le clic.
  {
    chemin: '#/mes-pieces', nom: 'client/mes-pieces-caisse', nav: true,
    apres: async (page) => {
      await page.getByText(/^Payée en espèces le 20\/09\/2026, 27,35\s€ \(par toi\)$/).waitFor({ timeout: 10000 })
      await page.locator('tr', { hasText: 'p7.pdf' }).getByRole('button', { name: 'Espèces de ta caisse', exact: true }).click()
      await page.getByRole('button', { name: 'Retirer', exact: true }).waitFor({ timeout: 10000 })
    },
  },
  {
    chemin: '#/mes-pieces', nom: 'client/mes-pieces-caisse-refus', nav: true,
    apres: async (page) => {
      await page.locator('tr', { hasText: 'p1.pdf' }).getByRole('button', { name: 'Je l’ai payée en espèces', exact: true }).click()
      await page.getByLabel('Jour où tu as payé').fill('2026-09-21')
      await page.getByLabel('Montant de tes espèces (€)').fill('5000')
      await page.getByText(/^Ce paiement de 5[\s\u202f\u00a0]?000,00[\s\u202f\u00a0]€ rendrait la caisse négative/).waitFor({ timeout: 10000 })
    },
  },
  // L'ORIGINAL D'UNE FACTURE REPRISE (A8Q5Q3Q2Q2-Q1) : le geste s'offre encore sur sa ligne, mais le formulaire dit, avant le
  // clic et aux mots de la base, que le cabinet enregistre lui-même ce paiement — et n'offre ni le montant ni « Enregistrer ».
  {
    chemin: '#/mes-pieces', nom: 'client/mes-pieces-caisse-reprise', nav: true,
    apres: async (page) => {
      await page.locator('tr', { hasText: 'F2025-0412-RESIDENCE-LES-TILLEULS.pdf' })
        .getByRole('button', { name: 'Je l’ai encaissée en espèces', exact: true }).click()
      await page.getByText('Le paiement en espèces de cette pièce ne se saisit pas depuis ton espace : ton cabinet l\'enregistre.', { exact: true })
        .waitFor({ timeout: 10000 })
    },
  },
  {
    chemin: '#/ma-caisse', nom: 'client/ma-caisse-paiement', nav: true,
    apres: async (page) => {
      await choisirSeptembre(page)
      await page.getByText(/^Paiement de la pièce déposée le 21\/08\/2026/).waitFor({ timeout: 10000 })
    },
  },
  // « MA BANQUE » DU CABINET INFIRMIER (NOE4, BOR4, BOR5), avec « Banque » : les paiements de l'assurance maladie, le facturé et ce que
  // l'assurance maladie doit, aux mots du client — une section par visite, ramenée à l'écran.
  ...[
    { nom: 'client/ma-banque-paiements-assurance-maladie', titre: 'Paiements de l’assurance maladie', attendu: 'Les paiements importés' },
    { nom: 'client/ma-banque-facture-assurance-maladie', titre: 'Facturé à l’assurance maladie', attendu: 'Le facturé importé' },
    // Derrière `DU_CONTRE_PAYE_PREVU`, baissé jusqu'à un premier import réel : jouée sous `BANC_DRAPEAUX=DU_CONTRE_PAYE_PREVU`,
    // sinon dite « non jouée (drapeau baissé) », hors du total (la section n'existe pas, ce n'est pas une faute de l'écran).
    { nom: 'client/ma-banque-du-contre-paye', titre: /assurance maladie te doit|assurance maladie doit/, attendu: null, drapeau: 'DU_CONTRE_PAYE_PREVU' },
  ].map(({ nom, titre, attendu, drapeau }) => ({
    chemin: '#/ma-banque', nom, nav: true, drapeau,
    apres: async (page) => {
      const entete = page.getByRole('heading', { name: titre }).first()
      await entete.waitFor({ timeout: 10000 })
      await entete.scrollIntoViewIfNeeded()
      if (attendu) await page.getByText(attendu).first().waitFor({ timeout: 10000 })
    },
  })),
  // LES IMPORTS DU PRATICIEN DANS « MA BANQUE », SA SAISIE D'UN MOIS ET LE REFUS D'UN DÉPÔT (relecture du parcours du praticien au
  // téléphone, 18/12/2026) : aucune visite n'ouvrait les deux fenêtres d'import de l'assurance maladie côté client, ni la saisie d'un
  // mois de « Ma caisse », ni le refus d'un dépôt de « Mes pièces ». Un nom de fichier long et un montant à sept chiffres, exprès.
  {
    chemin: '#/ma-banque', nom: 'client/ma-banque-import-paiements', nav: true, fenetre: '[aria-labelledby="paiements-am-import-titre"]',
    apres: async (page) => { await paiementsDuPraticienRegles(page) },
  },
  {
    chemin: '#/ma-banque', nom: 'client/ma-banque-import-paiements-confirmation', nav: true, fenetre: '[aria-labelledby="paiements-am-import-titre"]',
    apres: async (page) => {
      const fenetre = await paiementsDuPraticienRegles(page)
      await fenetre.getByRole('button', { name: 'Importer 2 paiements', exact: true }).click()
      await fenetre.getByRole('button', { name: 'Confirmer l’import', exact: true }).waitFor({ timeout: 10000 })
    },
  },
  {
    chemin: '#/ma-banque', nom: 'client/ma-banque-import-facture-refus', nav: true, fenetre: '[aria-labelledby="facture-am-import-titre"]',
    apres: async (page) => {
      await pageRelue(page)
      await page.getByRole('button', { name: 'Importer des bordereaux de télétransmission', exact: true }).click()
      const fenetre = page.getByRole('dialog', { name: 'Importer des bordereaux de télétransmission' })
      await fenetre.locator('input[type=file]').setInputFiles({
        name: 'bordereau-de-teletransmission-du-12-octobre-2026-lot-000123-cabinet-infirmier.pdf', mimeType: 'application/pdf',
        buffer: Buffer.from('%PDF-1.4\n%%EOF\n'),
      })
      await fenetre.getByText(/^Un fichier de l’envoi est refusé/).waitFor({ timeout: 15000 })
    },
  },
  {
    chemin: '#/ma-caisse', nom: 'client/ma-caisse-saisir-un-mois', nav: true,
    apres: async (page) => {
      await pageRelue(page)
      await page.getByRole('button', { name: 'Saisir un mois…', exact: true }).click()
      await page.getByRole('button', { name: 'Ajouter une ligne', exact: true }).click()
      await page.getByLabel('Montant, ligne 2').fill('1234567,89')
      await page.getByText(/^Opération n° 1 : /).waitFor({ timeout: 10000 })
    },
  },
  {
    chemin: '#/mes-pieces', nom: 'client/mes-pieces-depot-refuse', nav: true,
    apres: async (page) => {
      await pageRelue(page)
      await page.locator('.main input[type=file][multiple]').first().setInputFiles([
        { name: 'IMG_0042.HEIC', mimeType: 'image/heic', buffer: Buffer.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63]) },
        { name: 'facture-fournisseur-materiel-medical-pansements-et-compresses-steriles-octobre-2026-0000123456.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from('PK') },
      ])
      await page.getByRole('alert').filter({ hasText: /IMG_0042\.HEIC/ }).waitFor({ timeout: 10000 })
    },
  },
  // UNE LECTURE REFUSÉE, DITE AU PRATICIEN SANS LE MESSAGE DE LA BASE (relecture adverse du 02/12/2026) : sous le levier
  // `banc-lecture-refusee`, l'accueil (ses ventes) et « Mes informations » disent ce que le refus empêche ; le motif brut
  // (« permission denied for table … ») ne vit que dans l'infobulle. La visite le vérifie, et le levier se retire ensuite pour
  // que les visites suivantes lisent comme avant (la page n'est rechargée qu'ici).
  ...[
    // L'accueil du téléphone cache la barre du bas, à dessein (ses tuiles la remplacent, `app-nav-accueil-client`) : pas de `nav`.
    { nom: 'client/accueil-ventes-refusees', chemin: '#/accueil', nav: false, table: 'factures_emises', attendu: /^Tes ventes n’ont pas pu être toutes lues :/ },
    { nom: 'client/mes-informations-refusees', chemin: '#/mes-informations', nav: true, table: 'informations_dossier', attendu: /^Tes réponses n’ont pas pu être chargées/ },
  ].map(({ nom, chemin, nav, table, attendu }) => ({
    chemin, nom, nav,
    apres: async (page) => {
      await page.evaluate((t) => localStorage.setItem('banc-lecture-refusee', t), table)
      await page.reload()
      try {
        const phrase = page.getByText(attendu).first()
        await phrase.waitFor({ timeout: 10000 })
        await phrase.scrollIntoViewIfNeeded()
        const texte = await page.locator('.main').innerText()
        if (/permission denied|42501/.test(texte)) throw new Error('le message brut de la base se lit à l’écran du praticien')
        if (!(await phrase.getAttribute('title'))) throw new Error('le motif du refus manque à l’infobulle')
      } finally {
        await page.evaluate(() => localStorage.removeItem('banc-lecture-refusee'))
      }
    },
  })),
  // Sous `droits_sur_le_dossier` refusée : « Ma caisse » se ferme, « Mes pièces » tait la caisse (et n'offre aucun paiement).
  ...[
    { nom: 'client/ma-caisse-fonction-refusee', chemin: '#/ma-caisse', attendu: /^Ta caisse ne s’affiche pas : / },
    { nom: 'client/mes-pieces-fonction-refusee', chemin: '#/mes-pieces', attendu: /^Ta caisse n’a pas pu être lue/ },
  ].map((v) => visiteSousFonctionRefusee({ ...v, nav: true, fonction: 'droits_sur_le_dossier' })),
]

export const VISITES_BANQUE_CLIENT = [
  { chemin: '#/ma-banque', nom: 'client/ma-banque', nav: true },
  // « Mon année » : ses douze mois repliés sous le cumul (parcours téléphone du 04/12/2026), dépliés ici pour être mesurés.
  {
    chemin: '#/ma-banque', nom: 'client/ma-banque-mois-deplies', nav: true,
    apres: async (page) => {
      const resume = page.getByText('Le détail, mois par mois', { exact: true })
      await resume.waitFor({ timeout: 10000 })
      await resume.click()
      await page.locator('table[aria-label^="Mois par mois"]').first().waitFor({ state: 'visible', timeout: 10000 })
    },
  },
  // « MA TRÉSORERIE À 90 JOURS » (ligne 51.5, étape C8 ; drapeau levé le 15/11/2026, C8-Q1) : la case « Banque » l'ouvre, sur
  // la société affichée ; la projection, ses lignes, et ce qui n'est pas compté. AVANT les visites du dossier basculé, qui
  // rechargent la page et changent la société du compte.
  {
    chemin: '#/ma-tresorerie', nom: 'client/ma-tresorerie', nav: true,
    apres: async (page) => {
      await page.getByRole('heading', { name: 'Ma trésorerie à 90 jours' }).waitFor({ timeout: 10000 })
    },
  },
  ...[
    { nom: 'client/ma-banque-question', libelle: 'VIR SEPA EMIS LOYER BUREAU SEPTEMBRE' },
    { nom: 'client/ma-banque-envoi', libelle: 'CB RESTAURANT LE COMPTOIR DES HALLES' },
  ].map(({ nom, libelle }) => ({
    chemin: '#/ma-banque', nom, nav: true,
    apres: async (page) => {
      await page.locator('tr', { hasText: libelle }).getByRole('button', { name: 'Ouvrir', exact: true }).click()
      await page.getByRole('button', { name: 'Envoyer la précision', exact: true }).waitFor({ timeout: 10000 })
    },
  })),
  // « MA BANQUE » COMPTE PAR COMPTE (MCB7), sur l'atelier avec « Banque » : le levier `banc-comptes` donne deux comptes — « Tes comptes »,
  // « Mon année » et « Comparer les années » compte par compte, la liste des mouvements avec sa colonne et son choix de compte.
  {
    chemin: '#/ma-banque', nom: 'client/ma-banque-comptes', nav: true,
    apres: async (page) => {
      await avecLevier(page, 'banc-comptes', '1')
      await page.getByRole('heading', { name: 'Tes comptes' }).waitFor({ timeout: 10000 })
      await sansLevier(page, 'banc-comptes')
    },
  },
  {
    chemin: '#/ma-banque', nom: 'client/ma-banque-comptes-mouvements', nav: true,
    apres: async (page) => {
      await avecLevier(page, 'banc-comptes', '1')
      const titre = page.getByRole('heading', { name: 'Tes mouvements' })
      await titre.waitFor({ timeout: 10000 })
      await titre.scrollIntoViewIfNeeded()
      await sansLevier(page, 'banc-comptes')
    },
  },
  // UN COMPTE OUVERT EN COURS DE MOIS (25/12/2026), sous `banc-comptes=ouverture` : le compte d'épargne de l'atelier, ouvert le
  // 12/03/2026, son premier relevé contrôlé commençant ce jour-là. « Mon année » de ce compte, mois dépliés, dit mars « depuis le
  // 12/03/2026 » ; « Comparer les années » le porte en point creux, et sa ligne du tableau replié porte le même libellé.
  {
    chemin: '#/ma-banque', nom: 'client/ma-banque-compte-ouvert-en-cours-de-mois', nav: true,
    apres: async (page) => {
      await avecLevier(page, 'banc-comptes', 'ouverture')
      const choix = page.locator('#banque-annee-compte')
      await choix.waitFor({ timeout: 10000 })
      await choix.selectOption('cb-d7-2')
      const annee = page.locator('#banque-annee-analyse')
      if ((await annee.inputValue()) !== '2026') await annee.selectOption('2026')
      await page.getByText('Le détail, mois par mois', { exact: true }).click()
      await page.getByText('depuis le 12/03/2026', { exact: true }).first().waitFor({ timeout: 10000 })
      await page.getByTestId('comparer-les-annees').scrollIntoViewIfNeeded()
      await sansLevier(page, 'banc-comptes')
    },
  },
  // Sous `droits_sur_le_dossier` refusée (PRAT2) : chaque écran de la banque, des ventes, des comptes et de l'échéancier se ferme
  // sur sa phrase, le motif en infobulle — AVANT les visites du dossier basculé, qui rechargent la page sur une autre société.
  ...[
    { nom: 'client/ma-banque-fonction-refusee', chemin: '#/ma-banque', attendu: /^Ta banque ne s’affiche pas : / },
    { nom: 'client/mes-ventes-fonction-refusee', chemin: '#/mes-ventes', attendu: /^Tes factures ne s’affichent pas : / },
    { nom: 'client/mes-comptes-fonction-refusee', chemin: '#/mes-comptes', attendu: /^Tes comptes ne s’affichent pas : / },
    { nom: 'client/mon-echeancier-fonction-refusee', chemin: '#/mon-echeancier', attendu: /^Ton accès n’a pas pu être vérifié : rien ne s’affiche/ },
  ].map((v) => visiteSousFonctionRefusee({ ...v, nav: true, fonction: 'droits_sur_le_dossier' })),
  // L'encart « Facture électronique » de l'accueil sous `etat_facture_electronique` refusée (PRAT2-Q3 (A)) : « Lecture impossible »,
  // le motif en infobulle — la ligne d'état, que la tuile du téléphone montre seule. Sans `nav` : l'accueil cache la barre du bas.
  visiteSousFonctionRefusee({
    nom: 'client/accueil-facture-electronique-fonction-refusee', chemin: '#/accueil', nav: false,
    fonction: 'etat_facture_electronique', attendu: /^Lecture impossible$/,
  }),
  // LA FENÊTRE DES ENCAISSEMENTS D'UNE FACTURE SOURCE, CHEZ LE CLIENT (ligne 28.65, étape VF5b), sur le dossier basculé (d12),
  // que la clé `banc-client-basculee` donne au compte du banc avec « Ventes » et « Banque » — EN DERNIER : la page se recharge
  // pour la lire, et le compte n'a plus que cette société. Les exercices validés, qu'il ne lit pas, se disent jugés par la base ;
  // puis la contre-passation qui cite son débit, et le débit qu'elle dépasserait, dit « ne pourra pas se classer ».
  ...[
    { nom: 'client/encaissements-facture-source', contrePasser: false, attendu: /^Les exercices que ton cabinet a validés ne se lisent pas/ },
    { nom: 'client/contre-passer-debit', contrePasser: true, attendu: /^Ce mouvement ne pourra pas se classer par ses encaissements/ },
  ].map(({ nom, contrePasser, attendu }) => ({
    chemin: '#/mes-ventes', nom, fenetre: FENETRE_FACTURE,
    apres: async (page) => {
      if ((await page.evaluate(() => localStorage.getItem('banc-client-basculee'))) !== '1') {
        await page.evaluate(() => localStorage.setItem('banc-client-basculee', '1'))
        await page.reload()
        await attendreLEtat(page)
      }
      await fermerLesFenetres(page)
      await boutonDeFacture(page, 'F2026-0024', 'Encaissements').click()
      if (contrePasser) {
        // VOC-Q1 (A) : le client lit « Annuler » (la contre-passation est un mot du cabinet) ; celui d'une ligne vient avant le pied.
        await page.getByRole('button', { name: 'Annuler', exact: true }).first().click()
        await page.locator('#contre-passation-date').fill('2026-10-14')
        await page.locator('#contre-passation-motif').fill('Chèque revenu impayé : provision insuffisante')
        await page.locator('#contre-passation-debit').selectOption('b5')
      }
      await page.getByText(attendu).waitFor({ timeout: 10000 })
    },
  })),
  // « MA BANQUE » D'UN CLIENT « VENTES » (ligne 28.65, étape VF5g), sur le même dossier basculé : le relevé, où un virement
  // réservé se dit « Encaissement enregistré — ton cabinet le classe » et un virement classé « Encaissement de tes
  // factures » ; puis le détail du crédit réservé, sans pièce à envoyer, et celui du débit réservé par une contre-passation.
  // Étape VF8h : le détail du virement mixte classé, qui nomme la facture d'avant avec la facture source, sur la même ligne.
  ...[
    { nom: 'client/ma-banque-ventes', libelle: null, attendu: 'Encaissement enregistré — ton cabinet le classe' },
    { nom: 'client/ma-banque-credit-reserve', libelle: 'VIR SEPA SARL HORIZON LOGISTIQUE', attendu: /Facture : F2026-0022\.$/ },
    { nom: 'client/ma-banque-debit-reserve', libelle: 'RETOUR DE 2 CHEQUES IMPAYES', attendu: /est enregistré sur ce débit : ton cabinet le classera/ },
    { nom: 'client/ma-banque-virement-mixte', libelle: 'VIR SEPA BUREAU ETUDES DU CANAL', attendu: /Factures : F2026-0012, F2026-0029\.$/ },
  ].map(({ nom, libelle, attendu }) => ({
    chemin: '#/ma-banque', nom, nav: true,
    apres: async (page) => {
      if ((await page.evaluate(() => localStorage.getItem('banc-client-basculee'))) !== '1') {
        await page.evaluate(() => localStorage.setItem('banc-client-basculee', '1'))
        await page.reload()
        await attendreLEtat(page)
      }
      if (libelle) await page.locator('tr', { hasText: libelle }).getByRole('button', { name: 'Ouvrir', exact: true }).click()
      await page.getByText(attendu).first().waitFor({ timeout: 10000 })
    },
  })),
]


// Le bouton d'une ligne du tableau des factures, désignée par son numéro.
function boutonDeFacture(page, numero, nom) {
  // La ligne dont la PREMIÈRE cellule porte le numéro : l'avoir qui cite sa facture porte aussi ce numéro dans une autre cellule.
  return boutonOuGeste(page.locator('tr').filter({ has: page.locator('td:first-child', { hasText: new RegExp(`^\\s*${numero}\\b`) }) }), nom)
}

// Ferme les fenêtres de facturation qu'une visite précédente a laissées ouvertes : « Annuler » sur le formulaire, « Fermer »
// sur l'aperçu et sur la transmission. Une fenêtre qui n'a ni l'un ni l'autre est une faute du banc, dite plutôt que
// attendue jusqu'à l'expiration d'un clic.
async function fermerLesFenetres(page) {
  // Les fenêtres d'ARTICLE (étape A2b), posées par-dessus celle de la facture, se ferment d'abord : leur voile intercepterait le
  // clic sur le « Annuler » du formulaire. Chacune a le sien.
  const dialogues = page.locator('[role="dialog"], [role="alertdialog"]')
  for (let i = 0; i < 3 && (await dialogues.count()) > 0; i++) {
    // La DERNIÈRE est celle du dessus : la fenêtre de la facture, qui porte aussi le rôle depuis le 02/12/2026, vient avant la sienne.
    const annuler = dialogues.last().getByRole('button', { name: 'Annuler', exact: true })
    if ((await annuler.count()) === 0) break
    // Le DERNIER « Annuler » est celui du pied de la fenêtre : côté client, le geste d'une ligne de la fenêtre des encaissements
    // s'appelle aussi « Annuler » (VOC-Q1 (A)) et vient avant.
    await annuler.last().click()
    await page.waitForTimeout(200)
  }
  const voile = page.locator(VOILE_FACTURE)
  for (let i = 0; i < 5 && (await voile.count()) > 0; i++) {
    const fermer = voile.first().getByRole('button', { name: /^(Annuler|Fermer)$/ })
    if ((await fermer.count()) === 0) throw new Error('une fenêtre de facturation est ouverte sans bouton « Annuler » ni « Fermer »')
    await fermer.last().click()
    await page.waitForTimeout(200)
  }
}

// La situation intermédiaire de l'onglet Financement, ouverte (« Générer », le premier des quatre) avec sa section « Publier au
// client » : les fenêtres d'une visite d'avant se ferment d'abord, la page ne se recharge pas d'une visite à l'autre.
async function ouvrirLaSituation(page) {
  await fermerLesFenetres(page)
  await page.getByRole('button', { name: 'Générer', exact: true }).first().click()
  await page.getByRole('heading', { name: 'Publier au client' }).waitFor({ timeout: 10000 })
}

// Le formulaire d'une facture neuve, ouvert une fois les articles du dossier lus (« Choisir un article » n'existe qu'alors). Dans
// « Mes ventes », la vue « Factures » du sélecteur est reprise d'abord : la visite d'avant a pu laisser « Articles ».
async function ouvrirLaFacture(page) {
  await fermerLesFenetres(page)
  const vue = page.getByRole('tab', { name: 'Factures', exact: true })
  if ((await vue.count()) > 0) await vue.first().click()
  await page.getByRole('button', { name: '+ Nouvelle facture', exact: true }).click()
  await page.locator('#tiers-nom').waitFor({ timeout: 10000 })
  await page.getByRole('button', { name: 'Choisir un article, ligne 1', exact: true }).waitFor({ timeout: 10000 })
}

// Le formulaire d'une facture neuve, ouvert une fois les clients du dossier lus (« Choisir un client » n'existe qu'alors ; étape A4b2).
// Même reprise de la vue « Factures » que `ouvrirLaFacture` : une visite d'avant a pu laisser « Clients ».
async function ouvrirLaFactureDesClients(page) {
  await fermerLesFenetres(page)
  const vue = page.getByRole('tab', { name: 'Factures', exact: true })
  if ((await vue.count()) > 0) await vue.first().click()
  await page.getByRole('button', { name: '+ Nouvelle facture', exact: true }).click()
  await page.locator('#tiers-nom').waitFor({ timeout: 10000 })
  await page.getByRole('button', { name: 'Choisir un client', exact: true }).waitFor({ timeout: 10000 })
}

// Choisit un client dans la fenêtre du choix.
async function choisirUnClient(page, nom) {
  await page.getByRole('button', { name: 'Choisir un client', exact: true }).click()
  await page.getByRole('dialog', { name: 'Choisir un client' }).getByRole('button', { name: nom }).click()
}

// « Importer des clients » (étape A4b3b) : la vue « Clients », la fenêtre, et un fichier FICTIF donné à la page, ou aucun.
async function ouvrirLImport(page, texte) {
  await fermerLesFenetres(page)
  await page.getByRole('tab', { name: 'Clients', exact: true }).click()
  await page.getByRole('button', { name: 'Importer des clients', exact: true }).click()
  await page.getByRole('heading', { name: 'Importer des clients' }).waitFor({ timeout: 10000 })
  if (texte == null) return
  await page.locator('#contacts-import-fichier').setInputFiles({ name: 'clients.csv', mimeType: 'text/csv', buffer: Buffer.from(texte, 'utf8') })
  await page.getByRole('table', { name: 'Colonnes du fichier' }).waitFor({ timeout: 10000 })
}

// Les trois fichiers de l'import, FICTIFS : des noms longs pour le passage à la ligne, des identifiants des essais du dépôt.
const IMPORT_CORRESPONDANCE = 'Nom;Type;Adresse;SIREN;SIRET;Téléphone portable du contact principal;Courriel de facturation\n'
  + 'Société Bêta Ingénierie;une entreprise établie en France;3 rue des Essais, 13999 Démoville;;;06 00 00 00 00;compta@beta.example\n'
  + 'Établissement public fictif de coopération intercommunale, nom volontairement long;Collectivité;Hôtel de la communauté;;;;\n'
  + 'Association Gamma;Particulier;1 place Fictive;987654324;;;\n'
const IMPORT_REFUS = 'Nom;Adresse;SIREN;SIRET;E-mail;Délai\n'
  + 'Doublon fictif de la société Alpha;Zone d’activité des Essais;123456782;12345678200010;;30\n'
  + 'Client sans adresse;;;;;\n'
  + 'Client au délai écrit en mots, nom volontairement long pour éprouver le passage à la ligne de l’aperçu;Rue Fictive;;;;trente jours\n'
  + 'Client prêt;Rue Fictive;;;client.pret@exemple.example;45\n'
const IMPORT_PRET = 'Nom;Adresse;SIREN;SIRET;E-mail;Délai;Observations\n'
  + 'Société Delta Services, nom volontairement long pour éprouver le passage à la ligne de l’aperçu;4 rue Fictive, 13999 Démoville;;;delta@exemple.example;30;Relance au trentième jour\n'
  + 'Société Epsilon;5 rue Fictive;;;;0;\n'
  + 'Société Zêta;6 rue Fictive;;;;60;\n'

// Une ligne du formulaire de facture : la page porte, derrière lui, le tableau des factures, dont les lignes sont aussi des `tr`.
function ligneDuFormulaire(page, n) {
  return page.locator(`${FENETRE_FACTURE} tbody tr`).nth(n)
}

// Choisit un article dans la fenêtre du choix : la ligne 1 s'ouvre sur lui.
async function choisirUnArticle(page, nom) {
  await page.getByRole('button', { name: 'Choisir un article, ligne 1', exact: true }).click()
  await page.getByRole('dialog', { name: 'Choisir un article' }).getByRole('button', { name: nom }).click()
}

// Choisit un exercice dans le sélecteur de l'en-tête du dossier, dont les boutons sont des onglets.
function exercice(annee) {
  return async (page) => {
    await page.getByRole('tab', { name: annee, exact: true }).first().click()
    await page.waitForTimeout(400)
  }
}

// La passe d'un contexte : les largeurs des volets choisies, le compte du banc en membre de l'équipe ou en client (fenetres.mjs
// la reprend, avec les visites ci-dessus, exportées pour lui).
export async function preparerLaPasse(contexte, options) {
  await contexte.addInitScript(({ barre, panneau, client, membre, neuf }) => {
  // Le cabinet neuf : sans dossier d'abord ; ses visites changent ensuite le levier elles-mêmes, qu'un rechargement ne remet pas.
  if (neuf && localStorage.getItem('banc-cabinet-neuf') === null) localStorage.setItem('banc-cabinet-neuf', 'vide')
  if (barre) localStorage.setItem('jd-precompta-largeur-barre', barre)
  if (panneau) localStorage.setItem('jd-precompta-largeur-panneau', panneau)
  // Le compte du banc en « Comptable » du cabinet, assigné à d1 et d7, client de d3 (voir fauxSupabase.ts).
  if (membre) localStorage.setItem('banc-membre', '1')
  // Le compte du banc en client, rattaché à l'atelier avec « Ventes » (voir fauxSupabase.ts), qui est la société affichée.
  if (client === 'client-caisse') {
    // « Ma caisse » : le seul cabinet infirmier, avec « Caisse » (voir fauxSupabase.ts).
    localStorage.setItem('banc-client', '1')
    localStorage.setItem('banc-client-caisse', '1')
    localStorage.setItem('jd-precompta-dossier-actif', 'd1')
  } else if (client === 'client-documents') {
    // Les cases « Documents », « Achats » et « Notes de frais » du cabinet infirmier, sans « Ventes » ni « Banque » (voir fauxSupabase.ts).
    localStorage.setItem('banc-client', '1')
    localStorage.setItem('banc-client-documents', '1')
    localStorage.setItem('jd-precompta-dossier-actif', 'd1')
  } else if (client) {
    localStorage.setItem('banc-client', '1')
    localStorage.setItem('banc-client-ventes', client === 'client-banque' ? 'banque' : 'sans-banque')
    localStorage.setItem('jd-precompta-dossier-actif', 'd7')
  }
}, options)
}

const BASE = BASE_DU_BANC
// Lancé seul, le banc mesure ; importé (fenetres.mjs), il ne prête que ses visites.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
const largeur = Number(process.argv[2] ?? 1440)
// La passe du client : `client` (la case « Ventes » seule), `client-banque` (et « Banque »), `client-caisse` (« Ma caisse »,
// sur le cabinet infirmier) ou `client-documents` (« Documents », « Achats » et « Notes de frais », sur le même).
const passeClient = process.argv.slice(3).find((a) => a === 'client' || a === 'client-banque' || a === 'client-caisse' || a === 'client-documents') ?? null
// La passe du membre de l'équipe qui est aussi client d'un dossier (23Q2Q2Q1-Q1) : `membre`.
const passeMembre = passeClient === null && process.argv.slice(3).includes('membre')
// La passe du cabinet neuf (le premier jour d'un autre cabinet) : `cabinet-neuf`.
const passeNeuve = passeClient === null && !passeMembre && process.argv.slice(3).includes('cabinet-neuf')
const avecPanneau = process.argv[3] !== 'sans' && passeClient === null
// LE PANNEAU DE DROITE N'EST OUVERT QUE LÀ OÙ IL RÉTRÉCIT LE PANNEAU CENTRAL (08/10/2026). Sous 1 280 pixels
// (`SEUIL_VOLET_EN_LIGNE`, lib/largeurVolets.ts) il se SUPERPOSE à la page (voir CLAUDE.md, « Le panneau de droite ») :
// il n'enlève rien au panneau mesuré, et son voile intercepte les clics des visites à `apres` — à 1 024 pixels, la
// première expirait. Sur téléphone, le bouton « Assistant » est masqué (celui du mobile s'appelle « Ouvrir l'assistant ») :
// le chercher plantait le banc dès la première visite. Le total dit ce qui a été fait, pour qu'un « fermé » demandé et un
// « fermé » imposé ne se confondent pas.
const LARGEUR_DU_PANNEAU_A_COTE = 1280
const panneauOuvert = avecPanneau && largeur >= LARGEUR_DU_PANNEAU_A_COTE
const choisies = Object.fromEntries(process.argv.slice(4).map((a) => a.split('=')).filter(([, v]) => /^\d+$/.test(v ?? '')))

const RACINE_NAVIGATEURS = '/opt/pw-browsers'
const revision = existsSync(RACINE_NAVIGATEURS)
  ? readdirSync(RACINE_NAVIGATEURS).filter((d) => /^chromium-\d+$/.test(d)).sort().pop()
  : undefined
const executable = process.env.CHROMIUM ?? (revision
  // La révision préinstallée range son exécutable sous `chrome-linux` ou, plus récente, sous `chrome-linux64`.
  ? ['chrome-linux', 'chrome-linux64'].map((d) => `${RACINE_NAVIGATEURS}/${revision}/${d}/chrome`).find((f) => existsSync(f))
  : undefined)

const navigateur = await chromium.launch({ executablePath: executable })
const contexte = await navigateur.newContext({ viewport: { width: largeur, height: 900 } })
await preparerLaPasse(contexte, { barre: choisies.barre ?? null, panneau: choisies.panneau ?? null, client: passeClient, membre: passeMembre, neuf: passeNeuve })
// Aucune requête hors du serveur local (voir le piège du mandataire dans vitrine.mjs).
await contexte.route(/^https?:\/\//, (r) => (r.request().url().startsWith(BASE) ? r.continue() : r.abort()))
let page = await contexte.newPage()
let total = 0
let fenetresSondees = 0
let boutonsSondes = 0
let boutonsRecouverts = 0
const visitesDuClient = passeClient === 'client-caisse' ? VISITES_CAISSE_CLIENT
  : passeClient === 'client-documents' ? VISITES_DOCUMENTS_CLIENT
  : passeClient === 'client-banque' ? [...VISITES_CLIENT, ...VISITES_BANQUE_CLIENT] : VISITES_CLIENT
// `VISITES=ecritures-libres` : ne jouer que les visites dont le nom commence ainsi (la mise au point d'un écran) ; le total le dit.
const prefixe = process.env.VISITES ?? ''
const jouees = (passeNeuve ? VISITES_CABINET_NEUF : passeMembre ? VISITES_MEMBRE : passeClient ? visitesDuClient : VISITES).filter((v) => v.nom.startsWith(prefixe))
if (prefixe !== '') console.log(`${jouees.length} visite(s) jouée(s) : celles qui commencent par « ${prefixe} »`)
let nonJouees = 0
for (const { dossier, onglet, chemin, nom, apres, fenetre, nav, sansAssistant, drapeau } of jouees) {
  // UNE PAGE QUI S'EFFONDRE (mémoire de la machine partagée) se rouvre et la visite se rejoue, une fois : le banc ne s'arrête plus au milieu.
  try {
    await page.goto(`${BASE}${chemin ?? `#/dossiers/${dossier}/${onglet}`}`)
  } catch (e) {
    if (!/crashed|closed/i.test(String(e?.message ?? e))) throw e
    await page.close().catch(() => {})
    page = await contexte.newPage()
    await page.goto(`${BASE}${chemin ?? `#/dossiers/${dossier}/${onglet}`}`)
  }
  await attendreLEtat(page)
  // UNE VISITE DERRIÈRE UN DRAPEAU (`drapeau`) ne se joue que si le banc le sert levé — la balise `banc-drapeaux` que
  // vite.config.ts pose dans la page le dit ; baissé, elle se dit « non jouée », hors du total, et le total la compte à part.
  if (drapeau) {
    const leves = (await page.locator('meta[name="banc-drapeaux"]').getAttribute('content', { timeout: 3000 }).catch(() => null)) ?? ''
    if (!leves.split(',').includes(drapeau)) {
      nonJouees += 1
      console.log(`${nom} : non jouée (drapeau baissé : servir avec BANC_DRAPEAUX=${drapeau})`)
      continue
    }
  }
  // Le bouton « Assistant » est celui d'un dossier : le tableau de bord n'en a pas (`sansAssistant`), son volet de droite reste fermé.
  if (panneauOuvert && !sansAssistant) {
    const bouton = page.getByRole('button', { name: 'Assistant', exact: true })
    if ((await bouton.getAttribute('aria-pressed')) !== 'true') await bouton.click()
  }
  await page.waitForTimeout(300)
  // UNE VISITE QUI NE SE JOUE PAS EST UNE FAUTE DE LA VISITE, PAS LA FIN DU PASSAGE (28/11/2026) : un écran derrière un drapeau
  // baissé (`cloture/saisies-du-cabinet` sans `BANC_DRAPEAUX=SAISIES_2035_EXPORTEES`), un texte attendu qui a changé — `apres`
  // levait, et le passage s'arrêtait au milieu sans total, les visites suivantes jamais mesurées. Elle se compte et se nomme.
  if (apres) {
    try {
      await apres(page)
    } catch (e) {
      const raison = String(e?.message ?? e).split('\n')[0].slice(0, 160)
      total += 1
      console.log(`${nom} : \n   la visite ne s’est pas jouée (${raison})`)
      continue
    }
    await page.waitForTimeout(300)
  }
  // `CAPTURES=<dossier>` : une image de chaque visite jouée (nom de la visite, « / » devenu « _ »), pour la regarder après la mesure.
  if (process.env.CAPTURES) {
    mkdirSync(process.env.CAPTURES, { recursive: true })
    await page.screenshot({ path: `${process.env.CAPTURES}/${nom.replaceAll('/', '_')}-${largeur}.png` })
  }
  const fautes = await mesurerLesDebordements(page, fenetre ?? null, nav ?? false)
  // Les boutons de la fenêtre ouverte, APRÈS le reste : la carte y est défilée jusqu'en bas, ce qui déplace ce que les règles
  // ci-dessus mesurent.
  const sondage = await mesurerLesBoutons(page, fenetre ?? null)
  fautes.push(...sondage.fautes)
  fenetresSondees += sondage.fenetres
  boutonsSondes += sondage.boutons
  boutonsRecouverts += sondage.recouverts
  total += fautes.length
  console.log(`${nom} : ${fautes.length ? '\n   ' + fautes.join('\n   ') : 'rien ne déborde'}`)
}
await navigateur.close()
const volets = Object.entries(choisies).map(([k, v]) => `${k} ${v}`).join(', ')
const etatDuPanneau = panneauOuvert ? 'ouvert'
  : avecPanneau ? `fermé (sous ${LARGEUR_DU_PANNEAU_A_COTE} px il se superpose au lieu de rétrécir le panneau central : l’ouvrir ne mesurerait rien de plus)`
  : 'fermé'
console.log(`\n${boutonsRecouverts} bouton(s) de fenêtre superposée recouvert(s), sur ${boutonsSondes} sondés dans ${fenetresSondees} fenêtre(s).`)
console.log(`\n${total} débordement(s) à ${largeur} px, panneau de droite ${etatDuPanneau}${volets ? ` (largeurs choisies : ${volets})` : ''}${passeClient ? `, passe du client (${passeClient})` : ''}${passeMembre ? ', passe du membre de l’équipe' : ''}${passeNeuve ? ', passe du cabinet neuf' : ''}${nonJouees ? ` ; ${nonJouees} visite(s) non jouée(s), drapeau baissé` : ''}.`)
process.exitCode = total > 0 ? 1 : 0
}
