// LE DRAPEAU DES VENTES DU CLIENT, À PART DE lib/encaissementsFactures.ts (19/12/2026). La coque (App.tsx, Layout.tsx) le lit
// au démarrage : l'importer de lib/encaissementsFactures.ts tirait dans le morceau d'entrée tout ce module et ce qu'il importe.
// lib/encaissementsFactures.ts le réexporte sous le même nom : ses appelants, et les tests qui le forcent par `vi.mock` de ce
// module, restent valables ; seuls les fichiers du démarrage l'importent d'ici (coqueSansModuleLourd.test.ts). Une feuille :
// aucun import.

// LES VENTES DU CLIENT SONT-ELLES DANS L'EXPORT ? (espace client, étape P2.) La migration `ventes_du_client` fait
// accepter par les fonctions des encaissements le client qui porte le droit « Ventes », et donne à
// `enregistrer_encaissement` un refus NEUF, au rang 2 : le mouvement bancaire ne se désigne qu'avec le droit « Banque ».
// Appliquée en production le 10/10/2026 (20261010123950), puis `ventes_du_client_facturation` (20261010130643) ;
// l'export porte les deux depuis. Ce module dit ce refus à son rang (`mouvement_sans_banque`) — sans effet sur le cabinet,
// qui porte les deux droits —, et encaissementsFactures.test.ts le confronte au texte de la fonction : au texte entier
// tant que ceci est `true`, et le test vire au rouge si l'export et ce drapeau cessent de dire la même chose.
export const VENTES_DU_CLIENT_EXPORTEES: boolean = true
