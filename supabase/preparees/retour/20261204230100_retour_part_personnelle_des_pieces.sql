-- RETOUR DE 20261204230000_part_personnelle_des_pieces (conception 64, PARTND) — À COLLER, et seulement sur l'accord du cabinet :
-- il DÉTRUIT les neuf colonnes de la part personnelle de `pieces`, leur contrainte, la garde, son déclencheur et les trois
-- fonctions. Ce qu'il rend : la base d'avant, où une pièce entre entière dans la 2035. Il se refuse tant qu'une pièce porte une
-- part : les relever (un SELECT), les retirer une à une par l'écran (`retirer_part_personnelle` ; une pièce qu'une écriture
-- validée cite ne se retire pas : ce retour ne se joue alors pas), puis le coller. Baisser d'abord `PART_NON_DEDUCTIBLE_PREVUE`.

do $garde$
begin
  if not exists (select 1 from pg_attribute a where a.attrelid = 'public.pieces'::regclass and a.attname = 'part_personnelle_raison'
                   and not a.attisdropped) then
    raise exception 'retour_part_personnelle_des_pieces : la migration part_personnelle_des_pieces n''est pas en base.';
  end if;
  if exists (select 1 from public.pieces where part_personnelle_raison is not null) then
    raise exception 'retour_part_personnelle_des_pieces : des pièces portent une part personnelle ; les relever et la retirer d''abord.';
  end if;
end
$garde$;

drop function public.retirer_part_personnelle(uuid);
drop function public.poser_part_d_usage_mixte(uuid, integer, integer, bigint);
drop function public.poser_part_des_repas(uuid, integer, integer, integer, integer, bigint);
drop trigger pieces_part_personnelle on public.pieces;
drop function public.garder_part_personnelle();
alter table public.pieces drop constraint pieces_part_personnelle;
alter table public.pieces
  drop column part_personnelle_raison,
  drop column part_personnelle_centimes,
  drop column repas_nombre,
  drop column repas_valeur_domicile_centimes,
  drop column repas_limite_centimes,
  drop column usage_pro_numerateur,
  drop column usage_pro_denominateur,
  drop column part_personnelle_posee_par,
  drop column part_personnelle_posee_le;
