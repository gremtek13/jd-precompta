-- LE RETOUR DE LA MIGRATION n° 40, `registre_sans_part_personnelle` (supabase/schema/20261209124107_registre_sans_part_personnelle.sql, 308).
-- À COLLER, sur l'accord du cabinet (le mot qui retire retient l'outil) : il retire les deux déclencheurs du registre sans part et
-- leurs fonctions, rien d'autre — ni table, ni colonne, ni donnée. Ce qu'il rend : la base d'avant, où les fonctions de pose
-- refusent seules une part sur une pièce au registre (leur lecture, sans verrou), et où seul l'écran (`refusCandidate` d'Immobilisations)
-- retient l'inscription d'une pièce qui porte une part. Baisser d'abord `REGISTRE_SANS_PART_EN_BASE_PREVU` (la restauration cesse
-- de refuser d'avance une sauvegarde qui porte une paire). Aucune barre oblique inverse.

do $garde$
begin
  if to_regprocedure('public.garder_piece_du_registre_sans_part()') is null or to_regprocedure('public.garder_part_hors_du_registre()') is null
     or not exists (select 1 from pg_trigger where tgrelid = 'public.immobilisations'::regclass
                     and tgname = 'immobilisations_tient_sa_piece_sans_part')
     or not exists (select 1 from pg_trigger where tgrelid = 'public.pieces'::regclass
                     and tgname = 'pieces_part_personnelle_hors_du_registre') then
    raise exception 'La migration registre_sans_part_personnelle n''est pas en base : rien à retirer.';
  end if;
end
$garde$;

-- (b) la pièce citée par un bien ne porte pas de part
drop trigger pieces_part_personnelle_hors_du_registre on public.pieces;
drop function public.garder_part_hors_du_registre();
-- (a) le bien ne prend pas pour pièce une pièce qui porte une part
drop trigger immobilisations_tient_sa_piece_sans_part on public.immobilisations;
drop function public.garder_piece_du_registre_sans_part();

do $fin$
begin
  if to_regprocedure('public.garder_piece_du_registre_sans_part()') is not null or to_regprocedure('public.garder_part_hors_du_registre()') is not null
     or exists (select 1 from pg_trigger where tgrelid = 'public.immobilisations'::regclass
                 and tgname = 'immobilisations_tient_sa_piece_sans_part')
     or exists (select 1 from pg_trigger where tgrelid = 'public.pieces'::regclass
                 and tgname = 'pieces_part_personnelle_hors_du_registre') then
    raise exception 'Garde de fin : un déclencheur du registre sans part est encore en base.';
  end if;
end
$fin$;
