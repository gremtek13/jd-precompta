-- LE RETOUR DE LA MIGRATION n° 41, `justificatif_au_nom_de_l_entreprise` (MANQ2-Q2 (A) ;
-- supabase/schema/20261209124216_justificatif_au_nom_de_l_entreprise.sql, 309).
-- DESTRUCTIF — À COLLER, et seulement sur l'accord du cabinet (le mot qui retire retient l'outil) : il retire la forme à quinze
-- paramètres d'`enregistrer_note_de_frais`, les deux contraintes et la colonne `notes_de_frais.justificatif_au_nom_de`, AVEC CE
-- QUE CHAQUE NOTE EN DIT (« entreprise », « beneficiaire »). Rien d'autre : les notes restent, leurs montants, leurs pièces et
-- leurs passages aussi ; la forme d'hier, à quatorze paramètres, reste telle quelle. Il ne se refuse pas sur les valeurs dites :
-- une note soumise ne se réécrit plus (la garde des notes), il ne se jouerait donc jamais. Avant de le coller, relever ce qui
-- se perd (une lecture : `select id, dossier_id, etat, justificatif_au_nom_de from public.notes_de_frais where
-- justificatif_au_nom_de is not null`). Une sauvegarde faite pendant que la colonne existe la porte (le plan lit la table
-- entière) : après ce retour, elle ne se restaure plus telle quelle — PostgREST refuse une colonne qu'il ne connaît pas, et
-- la restauration n'écarte d'elle-même que les anciennes colonnes des notes (`sansAnciennesNotes`) ; la restaurer avant, ou
-- remettre la migration. Baisser d'abord `JUSTIFICATIF_AU_NOM_DE_PREVU` (src/lib/notesDeFrais.ts) : l'écran cesse de lire
-- la colonne et d'appeler la forme à quinze paramètres. Ce qu'il rend : la base d'avant, où une note ne dit rien de son
-- justificatif. Aucune barre oblique inverse.

do $garde$
begin
  if to_regprocedure('public.enregistrer_note_de_frais(uuid, uuid, integer, date, text, text, numeric, numeric, text, uuid, integer, text, integer, boolean, text)') is null
     or not exists (select 1 from pg_attribute a where a.attrelid = 'public.notes_de_frais'::regclass
                      and a.attname = 'justificatif_au_nom_de' and not a.attisdropped) then
    raise exception 'La migration justificatif_au_nom_de_l_entreprise n''est pas (entière) en base : rien à retirer.';
  end if;
end
$garde$;

drop function public.enregistrer_note_de_frais(uuid, uuid, integer, date, text, text, numeric, numeric, text, uuid, integer, text, integer, boolean, text);
alter table public.notes_de_frais
  drop constraint notes_de_frais_justificatif_des_kilometres,
  drop constraint notes_de_frais_justificatif_au_nom_de,
  drop column justificatif_au_nom_de;

do $fin$
begin
  if to_regprocedure('public.enregistrer_note_de_frais(uuid, uuid, integer, date, text, text, numeric, numeric, text, uuid, integer, text, integer, boolean, text)') is not null
     or exists (select 1 from pg_attribute a where a.attrelid = 'public.notes_de_frais'::regclass
                  and a.attname = 'justificatif_au_nom_de' and not a.attisdropped)
     or exists (select 1 from pg_constraint c where c.conrelid = 'public.notes_de_frais'::regclass
                  and c.conname in ('notes_de_frais_justificatif_au_nom_de', 'notes_de_frais_justificatif_des_kilometres'))
     or to_regprocedure('public.enregistrer_note_de_frais(uuid, uuid, integer, date, text, text, numeric, numeric, text, uuid, integer, text, integer, boolean)') is null then
    raise exception 'Garde de fin : le retour de justificatif_au_nom_de_l_entreprise n''a pas rendu la base d''avant.';
  end if;
end
$fin$;
