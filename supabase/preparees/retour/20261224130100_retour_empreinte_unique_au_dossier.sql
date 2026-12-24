-- LE RETOUR DE LA MIGRATION n° 72, `empreinte_unique_au_dossier` (COURSES-BASE-Q1 (A), préparée le 24/12/2026 sous
-- `20261224130000`, PAS APPLIQUÉE : supabase/preparees/20261224130000_empreinte_unique_au_dossier.sql). À COLLER, dans une
-- transaction, sur l'accord du cabinet (son texte porte le mot qui retient l'outil) : il retire les deux contraintes
-- `pieces_empreinte_unique_au_dossier` et `documents_divers_empreinte_unique_au_dossier`, et rien d'autre — ni ligne, ni
-- colonne, ni index d'avant (`pieces_dossier_hash_idx` et `documents_divers_dossier_hash_idx` sont restés), ni policy, ni droit.
-- C'est un RELÂCHEMENT : la course se rouvre — deux sessions qui déposent le même fichier au même instant refont deux pièces,
-- comme hier, les écrans relisant seuls l'empreinte avant d'écrire. Baisser d'abord EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE
-- (src/lib/empreinteUniqueAuDossier.ts) et sa jumelle de `plateforme-agreee` ; levés sans la contrainte, ils ne changent rien
-- (aucun 23505 ne porte plus son nom), sauf la restauration, qui refuserait encore une sauvegarde portant un doublon que la base
-- accepterait.
-- Il se refuse si la migration n'est pas en base, ou pas entière : aucune préparée ne cite ces deux contraintes. Le retrait des
-- deux contraintes prend les deux tables en ACCESS EXCLUSIVE, comme la pose : sa garde pose d'abord le même délai d'attente de
-- trois secondes par verrou (`lock_timeout`, la règle des n° 58 et 60) ; sous un verrou qu'on ne lui cède pas, il échoue entier
-- au lieu de faire attendre les écrans derrière lui, et se recolle à un moment calme.

do $garde$
begin
  perform set_config('lock_timeout', '3s', true);
  if (select count(*) from pg_constraint c
       where (c.conrelid = 'public.pieces'::regclass and c.conname = 'pieces_empreinte_unique_au_dossier')
          or (c.conrelid = 'public.documents_divers'::regclass and c.conname = 'documents_divers_empreinte_unique_au_dossier')) <> 2 then
    raise exception 'retour_empreinte_unique_au_dossier : la migration empreinte_unique_au_dossier n''est pas en base, ou pas entière : rien à défaire.';
  end if;
end
$garde$;

alter table public.pieces drop constraint pieces_empreinte_unique_au_dossier;
alter table public.documents_divers drop constraint documents_divers_empreinte_unique_au_dossier;
