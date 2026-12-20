// LES COLONNES D'UNE LETTRE DE MISSION LUES DEPUIS LE DOSSIER D'UN CLIENT : une feuille sans import, que
// lib/lettresDeMissionVue.ts réexporte sous le même nom. Le tableau de bord du cabinet la lit par les dossiers sans lettre en
// vigueur (lib/lettresDeMissionLecture.ts, lib/missionsDuClient.ts), sans tirer l'écran des lettres
// (tableauDeBordSansModuleLourd.test.ts).

/** Les colonnes qu'on lit d'une lettre depuis le dossier d'un client : ni honoraires, ni textes, ni identités. */
export const COLONNES_SANS_MONTANT =
  'id, remplace_id, dossier_client_id, missions, date_effet, fin_initiale, reconduction_tacite, proposee_le, acceptee_le, refusee_le, retiree_le, fin_au'
