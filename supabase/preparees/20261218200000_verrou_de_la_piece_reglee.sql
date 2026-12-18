-- LA PIÈCE RÉGLÉE SOUS LE VERROU PARTAGÉ DE SA LIGNE : LA COURSE DU TYPE FERMÉE CÔTÉ RELEVÉ (préparée n° 57). PRÉPARÉE le
-- 18/12/2026, PAS APPLIQUÉE. Elle ferme la course que la n° 54 (`type_d_une_piece_reglee`, en production depuis le 17/12/2026, 325 :
-- supabase/schema/20261217170000_type_d_une_piece_reglee.sql) laissait ouverte de ce côté, et disait elle-même : « la fermer
-- demanderait un verrou partagé de la pièce posé par les gardes du relevé et des parts (une question au cabinet) ». Le retour :
-- supabase/preparees/retour/20261218200100_retour_verrou_de_la_piece_reglee.sql ; l'essai : supabase/essais/verrouDeLaPieceReglee.sql.
-- Aucun drapeau, aucun écran : l'application ne change pas.
--
-- LA COURSE, ÉTABLIE le 18/12/2026 à DEUX SESSIONS sur une copie de la réplique égale à la production (326), le chef du cabinet
-- sous la RLS dans les deux (dblink, sans pause : la seconde session est dite « bloquée » quand `pg_blocking_pids` nomme la
-- première). La session A fait son geste sans valider, la session B le sien : B n'attend pas A, les deux valident, et la pièce reste
-- réglée sous un type changé — le changement de type pendant un règlement, et le règlement pendant un changement de type, pour le
-- rapprochement de l'écran (`piece_id` et `statut` d'un mouvement), le virement groupé (`regler_pieces_par_mouvement`), le statut
-- seul d'un mouvement qui citait déjà la pièce, la marque « virement groupé » seule, une part insérée sur un mouvement déjà marqué.
-- La cause : ces écritures ne prennent sur la pièce que le verrou de la clé étrangère (`for key share`), et rien du tout quand la
-- clé ne change pas ; la mise à jour du type (`for no key update`) ne le heurte pas, et la garde de la n° 54, qui lit le relevé et
-- les parts sur un instantané neuf, ne voit pas un règlement que l'autre session n'a pas encore validé. Côté caisse, la course était
-- déjà fermée (`regler_piece_par_la_caisse` et `remplacer_paiement_par_la_caisse` lisent la pièce `for share`) : B attend A, puis
-- se refuse — vu de même.
--
-- CE QU'ELLE POSE :
--   1. `verrouiller_la_piece_reglee()`, une fonction de déclencheur `security definer` (elle verrouille hors de la RLS : une ligne
--      qu'une policy cacherait ne serait pas verrouillée, sans un mot), qu'aucun rôle de l'API n'exécute. Elle prend le verrou
--      PARTAGÉ (`for share`) de chaque pièce qu'une écriture fait régler : sur `lignes_bancaires`, la pièce citée et celles des parts
--      du mouvement, dans l'ordre de leurs identifiants ; sur `reglements_groupes`, le mouvement de la part (une marque « virement
--      groupé » posée par une autre session se suit : sa mise à jour heurte ce verrou), puis sa pièce. Ce verrou heurte celui de la
--      mise à jour du type : engagée avant le règlement, celle-ci l'attend, puis la garde de la n° 54 lit le règlement validé et
--      refuse ; engagée après, le règlement l'attend, et suit le type validé avant lui — l'ordre « type, puis règlement », où la
--      garde n'a rien à refuser.
--   2. Ses quatre déclencheurs AFTER par ligne, non différés (le verrou se prend à la fin de l'instruction et se tient jusqu'à la
--      fin de la transaction ; un déclencheur AFTER lit la ligne telle qu'elle est écrite, après les BEFORE qui la changent, et ne
--      tire qu'une fois la policy passée) : l'insertion d'un mouvement rapproché qui cite une pièce ou porte la marque ; la mise à
--      jour qui l'y fait entrer (son statut, sa pièce ou sa marque changés) ; l'insertion d'une part qui cite une pièce ; la mise à
--      jour qui change sa pièce ou son mouvement. Une condition (`when`) les garde muets sur tout le reste : l'import d'un relevé
--      ne met rien en file.
--   3. `regler_pieces_par_mouvement` remplacée, à l'identique sauf une instruction : le verrou partagé des pièces de ses parts,
--      pris AVANT de lire leur dossier, leur montant et leur type (sous la RLS de l'appelant : elle reste `security invoker`, et une
--      pièce qu'il ne voit pas se refuse ensuite, comme hier). Sans elle, un changement de type engagé avant le règlement laisserait
--      celui-ci juger le sens d'une part sur le type d'avant, attendre à l'insertion des parts, puis passer sous le type changé.
--
-- CE QU'ELLE NE CHANGE PAS : ni table, ni colonne, ni donnée, ni policy, ni droit ; aucun refus nouveau (ceux de
-- `regler_pieces_par_mouvement` sont ceux d'hier, aux mêmes mots, lus après le verrou). Ce qu'elle change : une écriture du relevé
-- ou d'une part qui règle une pièce attend une mise à jour de cette pièce en cours — toute mise à jour, le verrou partagé heurtant
-- aussi celle d'un autre champ —, et inversement, le temps d'une transaction (quelques millisecondes sous l'écran). Un interblocage
-- devient possible entre un virement groupé et une mise à jour qui prendrait plusieurs de ses pièces dans un autre ordre :
-- PostgreSQL le détecte et annule l'une des deux (40P01), l'autre passe ; rien ne s'écrit à moitié.
--
-- CE QU'ELLE NE FERME PAS : l'écran compose l'écriture de banque d'un rapprochement (`synchroniserContrepartieBanque`) sur la pièce
-- qu'il a lue, et sa mise à jour du mouvement ne dit pas quel type il a lu. Un type changé et validé AVANT le rapprochement (un autre
-- onglet, une autre session) n'est donc pas vu par la base : c'est l'ordre légitime « type, puis règlement ». Le fermer demande que
-- l'écran retienne la version de la pièce qu'il a lue (une question au cabinet).
--
-- COMMENT ELLE S'APPLIQUE : À COLLER, dans une transaction, avec sa ligne d'historique — le corps remplacé de
-- `regler_pieces_par_mouvement` retire des lignes (`delete`), et le mot retient l'outil. VERSION PROVISOIRE : le fichier prendra
-- la version que portera sa ligne d'historique. Son retour se colle aussi. Indépendante des préparées de la chaîne. Ensuite : son
-- essai et ceux que le tableau du banc lui donne (outils/preparees/tableau.json : la garde du type, les règlements, la pièce citée,
-- la caisse, la banque du client, les exemplaires), `reglementGroupe.sql` (qui cherche le jeu de départ de la production),
-- rejoués, puis les trois contrôles de l'export ; `rls.sql` n'est pas touché (aucune policy). Le jour où elle s'applique,
-- `verrouDeLaPieceReglee` sort de la famille « apres » de outils/leurre/regles.json.

-- ══ 0. La garde de tête ══════════
do $garde$
declare
  v_f text;
begin
  if to_regprocedure('public.verrouiller_la_piece_reglee()') is not null
     or exists (select 1 from pg_trigger t where not t.tgisinternal and t.tgname in (
          'lignes_bancaires_verrou_de_la_piece_reglee_insertion', 'lignes_bancaires_verrou_de_la_piece_reglee_modification',
          'reglements_groupes_verrou_de_la_piece_reglee_insertion', 'reglements_groupes_verrou_de_la_piece_reglee_modification')) then
    raise exception 'La migration verrou_de_la_piece_reglee est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  -- Les colonnes que ses déclencheurs, sa fonction et le virement groupé remplacé lisent.
  select string_agg(c.tab || '.' || c.col, ', ') into v_f from (values
    ('public.pieces', 'id'), ('public.pieces', 'type_piece'), ('public.lignes_bancaires', 'id'), ('public.lignes_bancaires', 'piece_id'),
    ('public.lignes_bancaires', 'statut'), ('public.lignes_bancaires', 'reglement_groupe'), ('public.reglements_groupes', 'piece_id'),
    ('public.reglements_groupes', 'ligne_bancaire_id')
  ) as c(tab, col)
  where not exists (select 1 from pg_attribute a where a.attrelid = to_regclass(c.tab) and a.attname = c.col and not a.attisdropped);
  if v_f is not null then
    raise exception 'verrou_de_la_piece_reglee : une colonne qu''elle lit manque (%) : relire la base.', v_f;
  end if;
  -- La garde qu'elle sert : celle de la n° 54 et son déclencheur, à l'empreinte de son corps (les retours chariot écartés) — elle
  -- lit le relevé et les parts sur un instantané neuf, une fois la ligne de la pièce verrouillée par la mise à jour du type.
  if not exists (select 1 from pg_trigger t where t.tgrelid = 'public.pieces'::regclass and t.tgname = 'pieces_reglees_gardent_leur_type'
                   and t.tgenabled = 'O' and t.tgfoid = to_regprocedure('public.garder_type_d_une_piece_reglee()'))
     or (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
          where p.oid = to_regprocedure('public.garder_type_d_une_piece_reglee()')) is distinct from '0a7397a70f2458f72d05ae39ffabc20a' then
    raise exception 'verrou_de_la_piece_reglee : la garde de la n° 54 (type_d_une_piece_reglee) manque, ou n''est plus celle que ce verrou sert : relire la migration.';
  end if;
  -- La fonction qu'elle remplace, au corps que la production porte (REPET-Q2) : un autre remplaçant collé avant elle se reprend.
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.regler_pieces_par_mouvement(uuid, jsonb)')) is distinct from 'fd756733e5a0a65ee90c8a68ede0ca49' then
    raise exception 'verrou_de_la_piece_reglee : regler_pieces_par_mouvement n''est plus celle que cette migration remplace : relire la migration avant de la coller.';
  end if;
end
$garde$;

-- ══ 1. Le verrou partagé de la pièce réglée, et ses quatre déclencheurs ══════════
create function public.verrouiller_la_piece_reglee() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'lignes_bancaires' then
    -- Le mouvement devient rapproché en citant une pièce, ou rapproché et marqué « virement groupé » (les conditions de ses deux
    -- déclencheurs) : la pièce qu'il cite et celles de ses parts, dans l'ordre de leurs identifiants.
    perform 1 from public.pieces p
     where p.id = new.piece_id
        or (new.reglement_groupe and p.id in (select g.piece_id from public.reglements_groupes g where g.ligne_bancaire_id = new.id))
     order by p.id
       for share of p;
  else
    -- La part cite une pièce : son mouvement d'abord, sous le même verrou partagé — la marque « virement groupé » qu'une autre
    -- session poserait se suit, sa mise à jour heurtant ce verrou —, puis sa pièce.
    perform 1 from public.lignes_bancaires l where l.id = new.ligne_bancaire_id for share of l;
    perform 1 from public.pieces p where p.id = new.piece_id for share of p;
  end if;
  return null;
end;
$$;
revoke all on function public.verrouiller_la_piece_reglee() from public, anon, authenticated, service_role;
comment on function public.verrouiller_la_piece_reglee() is
  'Préparée n° 57 : le verrou partagé (for share) de la pièce qu''une écriture du relevé ou d''une part fait régler, que la mise à jour de son type heurte : la garde de la n° 54 (garder_type_d_une_piece_reglee) lit alors le règlement validé, ou le règlement attend le type validé.';
create trigger lignes_bancaires_verrou_de_la_piece_reglee_insertion
  after insert on public.lignes_bancaires
  for each row when (new.statut = 'rapprochee' and (new.piece_id is not null or new.reglement_groupe))
  execute function public.verrouiller_la_piece_reglee();
create trigger lignes_bancaires_verrou_de_la_piece_reglee_modification
  after update on public.lignes_bancaires
  for each row when (new.statut = 'rapprochee' and (new.piece_id is not null or new.reglement_groupe)
    and (old.statut is distinct from new.statut or old.piece_id is distinct from new.piece_id
         or old.reglement_groupe is distinct from new.reglement_groupe))
  execute function public.verrouiller_la_piece_reglee();
create trigger reglements_groupes_verrou_de_la_piece_reglee_insertion
  after insert on public.reglements_groupes
  for each row when (new.piece_id is not null)
  execute function public.verrouiller_la_piece_reglee();
create trigger reglements_groupes_verrou_de_la_piece_reglee_modification
  after update on public.reglements_groupes
  for each row when (new.piece_id is not null
    and (old.piece_id is distinct from new.piece_id or old.ligne_bancaire_id is distinct from new.ligne_bancaire_id))
  execute function public.verrouiller_la_piece_reglee();

-- ══ 2. Le virement groupé : le verrou partagé des pièces de ses parts, avant leur lecture ══════════
-- Le corps de production (fd756733…, supabase/schema/20261021195226_lignes_propres_au_mouvement.sql), une instruction ajoutée
-- avant le contrôle du dossier des pièces ; ses droits (`authenticated` l'exécute) et son commentaire restent.
create or replace function public.regler_pieces_par_mouvement(
  p_ligne_bancaire_id uuid,
  p_parts jsonb
) returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_ligne public.lignes_bancaires%rowtype;
  v_part record;
  v_somme numeric := 0;
  v_nb_parts integer;
  v_nb_pieces integer;
  v_nom text;
  v_nb integer;
begin
  select * into v_ligne from public.lignes_bancaires where id = p_ligne_bancaire_id for update;
  if not found or not admin_du_dossier(v_ligne.dossier_id) then
    raise exception 'Accès refusé à ce mouvement.' using errcode = '42501';
  end if;
  if v_ligne.piece_id is not null or v_ligne.cotisation_id is not null or v_ligne.categorie_id is not null
     or v_ligne.emprunt_id is not null or v_ligne.ventilee or v_ligne.prelevement_personnel then
    raise exception 'Ce mouvement est rapproché d''une pièce, d''une cotisation ou d''un emprunt, affecté à une catégorie, ventilé ou classé en virement personnel : annule d''abord ce classement.'
      using errcode = '22023';
  end if;
  if v_ligne.montant = 0 then
    raise exception 'Un mouvement de zéro euro ne règle rien.' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.ecritures_brouillon
    where ligne_bancaire_id = p_ligne_bancaire_id and facture_id is null and encaissement_id is null and statut <> 'proposee'
  ) then
    raise exception 'Une écriture de ce mouvement est validée : son règlement ne se remplace plus.' using errcode = '23514';
  end if;

  -- Les parts : au moins deux — une seule serait un rapprochement simple, qui a sa forme à lui —, chacune
  -- une pièce et un montant non nul au centime (la colonne arrondirait en silence), une part par pièce.
  if jsonb_typeof(p_parts) is distinct from 'array' or jsonb_array_length(p_parts) < 2 then
    raise exception 'Un règlement groupé porte au moins deux pièces.' using errcode = '22023';
  end if;
  for v_part in
    select (e->>'piece_id')::uuid as piece_id, (e->>'montant')::numeric as montant
    from jsonb_array_elements(p_parts) as e
  loop
    if v_part.piece_id is null then
      raise exception 'Chaque part désigne une pièce.' using errcode = '22023';
    end if;
    if v_part.montant is null or v_part.montant = 0 or v_part.montant <> round(v_part.montant, 2) then
      raise exception 'Chaque part porte un montant non nul, au centime.' using errcode = '22023';
    end if;
    v_somme := v_somme + v_part.montant;
  end loop;
  select count(*), count(distinct (e->>'piece_id')::uuid)
    into v_nb_parts, v_nb_pieces
  from jsonb_array_elements(p_parts) as e;
  if v_nb_pieces <> v_nb_parts then
    raise exception 'La même pièce figure deux fois : réunis ses parts en une.' using errcode = '22023';
  end if;
  -- Le verrou partagé de chaque pièce des parts, AVANT d'en lire le dossier, le montant et le type (`verrou_de_la_piece_reglee`) : un
  -- changement de type engagé avant ce règlement est attendu, puis lu tel qu'il a été validé ; engagé après, il attend la fin de ce
  -- règlement, et la garde de la n° 54 (`garder_type_d_une_piece_reglee`) le refuse alors.
  perform 1 from public.pieces p
   where p.id in (select (e->>'piece_id')::uuid from jsonb_array_elements(p_parts) as e)
   order by p.id
     for share of p;
  if exists (
    select 1 from jsonb_array_elements(p_parts) as e
     where not exists (
       select 1 from public.pieces p
        where p.id = (e->>'piece_id')::uuid and p.dossier_id = v_ligne.dossier_id
     )
  ) then
    raise exception 'Cette pièce n''existe pas pour ce dossier.' using errcode = '22023';
  end if;

  -- Une pièce sans montant lu ne se règle pas en partie : rien ne dirait ce qu'il en reste. Et chaque part
  -- va dans le sens qui RÈGLE sa pièce. La première pièce fautive dans l'ordre des parts, comme l'écran.
  select coalesce(nullif(regexp_replace(trim(p.tiers), '\s+', ' ', 'g'), ''), p.nom_fichier) into v_nom
    from jsonb_array_elements(p_parts) with ordinality as e(part, rang)
    join public.pieces p on p.id = (e.part->>'piece_id')::uuid
   where p.montant_ttc is null or p.montant_ttc = 0
   order by e.rang
   limit 1;
  if found then
    raise exception 'La pièce « % » n''a pas de montant lu : saisis-le avant de la régler avec d''autres.', v_nom
      using errcode = '22023';
  end if;
  select coalesce(nullif(regexp_replace(trim(p.tiers), '\s+', ' ', 'g'), ''), p.nom_fichier) into v_nom
    from jsonb_array_elements(p_parts) with ordinality as e(part, rang)
    join public.pieces p on p.id = (e.part->>'piece_id')::uuid
   where sign((e.part->>'montant')::numeric)
         <> case when p.type_piece = 'vente' then sign(p.montant_ttc) else -sign(p.montant_ttc) end
   order by e.rang
   limit 1;
  if found then
    raise exception 'La part de la pièce « % » va dans le mauvais sens : une dépense se règle par une sortie, une recette par une entrée, un avoir à l''inverse.', v_nom
      using errcode = '22023';
  end if;

  -- Les montants dits DANS LE SENS DU MOUVEMENT, comme l'écran les fait saisir : « 800,00 € au lieu des
  -- 900,00 € » d'un paiement, pas « -800,00 € au lieu des -900,00 € ».
  if v_somme <> v_ligne.montant then
    raise exception 'Les parts font % € au lieu des % € du mouvement.',
      replace(to_char(v_somme * sign(v_ligne.montant), 'FM999999999990.00'), '.', ','),
      replace(to_char(abs(v_ligne.montant), 'FM999999999990.00'), '.', ',')
      using errcode = '22023';
  end if;

  update public.lignes_bancaires
     set statut = 'rapprochee', reglement_groupe = true
   where id = p_ligne_bancaire_id;

  delete from public.reglements_groupes where ligne_bancaire_id = p_ligne_bancaire_id;
  insert into public.reglements_groupes (dossier_id, ligne_bancaire_id, piece_id, montant)
  select v_ligne.dossier_id, p_ligne_bancaire_id, (e->>'piece_id')::uuid, (e->>'montant')::numeric
  from jsonb_array_elements(p_parts) as e;
  get diagnostics v_nb = row_count;

  -- Les écritures d'un règlement précédent de ce mouvement : l'application écrit celles des nouvelles parts.
  delete from public.ecritures_brouillon where ligne_bancaire_id = p_ligne_bancaire_id and facture_id is null and encaissement_id is null;

  return v_nb;
end;
$$;

-- ══ 3. La garde de fin ══════════
do $fin$
begin
  if not exists (select 1 from pg_proc p
                  where p.oid = 'public.verrouiller_la_piece_reglee()'::regprocedure
                    and p.prosecdef and p.proconfig @> array['search_path=public']
                    and md5(replace(p.prosrc, chr(13), '')) = '993019af760e064b7637379bbd9d5bd5')
     or has_function_privilege('anon', 'public.verrouiller_la_piece_reglee()', 'execute')
     or has_function_privilege('authenticated', 'public.verrouiller_la_piece_reglee()', 'execute')
     or has_function_privilege('service_role', 'public.verrouiller_la_piece_reglee()', 'execute') then
    raise exception 'Garde de fin : la fonction du verrou de la pièce réglée n''est pas celle que la migration pose.';
  end if;
  if (select string_agg(pg_get_triggerdef(t.oid), ' ; ' order by t.tgname collate "C") from pg_trigger t
       where t.tgfoid = 'public.verrouiller_la_piece_reglee()'::regprocedure and not t.tgisinternal and t.tgenabled = 'O')
     is distinct from 'CREATE TRIGGER lignes_bancaires_verrou_de_la_piece_reglee_insertion AFTER INSERT ON public.lignes_bancaires FOR EACH ROW WHEN (((new.statut = ''rapprochee''::text) AND ((new.piece_id IS NOT NULL) OR new.reglement_groupe))) EXECUTE FUNCTION verrouiller_la_piece_reglee()'
       || ' ; CREATE TRIGGER lignes_bancaires_verrou_de_la_piece_reglee_modification AFTER UPDATE ON public.lignes_bancaires FOR EACH ROW WHEN (((new.statut = ''rapprochee''::text) AND ((new.piece_id IS NOT NULL) OR new.reglement_groupe) AND ((old.statut IS DISTINCT FROM new.statut) OR (old.piece_id IS DISTINCT FROM new.piece_id) OR (old.reglement_groupe IS DISTINCT FROM new.reglement_groupe)))) EXECUTE FUNCTION verrouiller_la_piece_reglee()'
       || ' ; CREATE TRIGGER reglements_groupes_verrou_de_la_piece_reglee_insertion AFTER INSERT ON public.reglements_groupes FOR EACH ROW WHEN ((new.piece_id IS NOT NULL)) EXECUTE FUNCTION verrouiller_la_piece_reglee()'
       || ' ; CREATE TRIGGER reglements_groupes_verrou_de_la_piece_reglee_modification AFTER UPDATE ON public.reglements_groupes FOR EACH ROW WHEN (((new.piece_id IS NOT NULL) AND ((old.piece_id IS DISTINCT FROM new.piece_id) OR (old.ligne_bancaire_id IS DISTINCT FROM new.ligne_bancaire_id)))) EXECUTE FUNCTION verrouiller_la_piece_reglee()' then
    raise exception 'Garde de fin : les déclencheurs du verrou de la pièce réglée ne sont pas ceux que la migration pose.';
  end if;
  if not exists (select 1 from pg_proc p
                  where p.oid = 'public.regler_pieces_par_mouvement(uuid, jsonb)'::regprocedure
                    and not p.prosecdef and p.proconfig @> array['search_path=public']
                    and md5(replace(p.prosrc, chr(13), '')) = '321cc58c4280cfd53e1e644185e1eb36')
     or not has_function_privilege('authenticated', 'public.regler_pieces_par_mouvement(uuid, jsonb)', 'execute')
     or has_function_privilege('anon', 'public.regler_pieces_par_mouvement(uuid, jsonb)', 'execute') then
    raise exception 'Garde de fin : regler_pieces_par_mouvement n''est pas celle que la migration pose.';
  end if;
end
$fin$;
