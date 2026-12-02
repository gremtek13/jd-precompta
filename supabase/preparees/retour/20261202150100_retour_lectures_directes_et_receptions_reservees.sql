-- RETOUR DE `lectures_directes_et_receptions_reservees` (EDGE-Q1 (A), EDGE-Q2 (A)) : les deux journaux, leurs gardes et leurs
-- trois fonctions retirés. À COLLER : il retire des tables et des fonctions (« drop »), que l'outil d'application retient ; dans
-- une transaction, sur l'accord du cabinet, APRÈS que les deux constantes des fonctions sont rebaissées et les fonctions
-- redéployées (sinon extract-piece rendrait 503 à chaque lecture directe, et receive-email écarterait chaque pièce jointe). Ce
-- qu'il détruit : le compteur des lectures directes du jour (le plafond repart de zéro) et les réservations des pièces jointes
-- reçues (un rejeu de Resend, dans le jour qui suit, se traiterait comme une première réception ; le dédoublonnage par l'empreinte
-- du fichier tient toujours). Aucune donnée d'un dossier. La migration se réapplique ensuite telle quelle.

do $garde$
begin
  if to_regclass('public.lectures_directes_d_extract_piece') is null or to_regclass('public.receptions_reservees') is null then
    raise exception 'La migration lectures_directes_et_receptions_reservees n''est pas en base : rien à retirer.';
  end if;
  if exists (select 1 from pg_constraint c
              where c.confrelid in ('public.lectures_directes_d_extract_piece'::regclass, 'public.receptions_reservees'::regclass)) then
    raise exception 'Une clé étrangère d''ailleurs cite un des deux journaux : relire la base avant de les retirer.';
  end if;
end
$garde$;

drop function public.achever_une_reception(text);
drop function public.reserver_une_reception(uuid, text);
drop function public.compter_une_lecture_directe(uuid, integer);
drop table public.receptions_reservees;
drop table public.lectures_directes_d_extract_piece;
drop function public.garder_receptions_reservees();
drop function public.garder_lectures_directes_d_extract_piece();

do $fin$
begin
  if to_regclass('public.lectures_directes_d_extract_piece') is not null or to_regclass('public.receptions_reservees') is not null
     or exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
                 and p.proname in ('compter_une_lecture_directe', 'reserver_une_reception', 'achever_une_reception',
                                   'garder_lectures_directes_d_extract_piece', 'garder_receptions_reservees')) then
    raise exception 'Le retour de lectures_directes_et_receptions_reservees n''a pas tout retiré.';
  end if;
end
$fin$;
