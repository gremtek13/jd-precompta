# Relecture adverse du 26/12/2026 : les défauts confirmés qui restent à corriger

Cent relecteurs ont lu cent périmètres de l'application ; chaque constat a été relu par un vérificateur chargé de le
réfuter. Personne ne les a exécutés : chaque correction commence par le test qui reproduit le défaut. Les sept
premiers groupes sont corrigés (HISTORIQUE.md, « 26/12/2026 — CENT RELECTEURS ADVERSES ») ; ceux-ci attendent le
signal du cabinet. Les numéros de ligne valent pour le commit `a5780e95b`. Une ligne corrigée se retire d'ici.

Aucun ne reste (01/01/2027) : depot-praticien#2, établi par la lecture du code (trois lectures de « Mes pièces » à la fois, et
chaque photo décodée par libheif gardait sa pleine taille jusqu'à la fin de son encodage), est corrigé — une conversion par libheif
à la fois (`src/lib/conversionHeic.ts`, `FILE_DE_LIBHEIF`) ; preparees-72-74#1, la limite de l'écran nommée (l'avoir d'achat, dans
`src/lib/especesSurUnePieceRegleeParLeReleve.ts`) et rejouée (`supabase/essais/caisseHorsDesPiecesRegleesParLeReleve.sql`, étapes 15
et 16) ; le dire avant le clic demanderait une migration de `achats_regles_par_le_releve`.

## Laissés hors des corrections

Onze constats changent ce que l'application décide : ils sont sur la page des arbitrages du cabinet, sous « Relecture
adverse du 26/12/2026 » (CARMF-DISPENSE-Q1, IMPORT-FUTUR-Q2, SIM-MOIS-Q1, IJ-GAINS-Q1, RAPP4-Q1, RECEP-PASSAGER-Q1,
PIECE-TEXTE-Q1, MAIL-ISSUE-Q2, TTCSEUL-Q1, REGLEIGNORE-Q2, ASSIST-TARIF-Q1).
