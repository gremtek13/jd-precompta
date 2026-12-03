// LES TROIS CASES DE PLUS D'UN ACCÈS CLIENT (espace client, ligne 51.5, étape B1 ; MEG2-Q1) : « Achats », « Notes de frais »
// et « Documents ». La migration `trois_cases_de_l_acces` (supabase/schema/20261203154947) est en production depuis le
// 03/12/2026 ; elle vient après `trace_des_droits` (P1-trace) et `situations_publiees` (C4a). Le drapeau suit l'export :
// l'onglet Accès et AuthContext demandent les trois colonnes, et l'onglet appelle la forme à huit de
// `changer_droits_acces`. Levé, il suppose `SITUATIONS_PUBLIEES_EXPORTEES` (troisCasesDeLAcces.test.ts). B1 seule n'ouvrait
// rien : B2, B4 et B7 s'en servent.
export const TROIS_CASES_EXPORTEES = true
