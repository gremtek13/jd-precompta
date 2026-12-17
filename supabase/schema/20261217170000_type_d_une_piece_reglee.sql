-- UNE PIÈCE RÉGLÉE GARDE SON TYPE, EN BASE (préparée n° 54 ; décision du cabinet PIECETYPEQ1-Q1 (A), le 14/12/2026 : « Oui, la
-- préparer maintenant ; elle ne s'appliquera que sur votre accord à sa fiche »). PRÉPARÉE le 17/12/2026, PAS APPLIQUÉE.
-- Le retour : supabase/preparees/retour/20261217104600_retour_type_d_une_piece_reglee.sql ; l'essai :
-- supabase/essais/typeDUnePieceReglee.sql (une réplique, ou la production en une transaction : il ne laisse rien) ; le module qui
-- dit ses refus avant le clic : src/lib/typeDUnePieceReglee.ts (PIECE-TYPE-Q1 (A), la règle d'écran du 14/12/2026), confronté à ce
-- texte par src/lib/typeDUnePieceReglee.test.ts. Aucun drapeau : l'écran refuse déjà, sous les mêmes mots, avant le clic.
--
-- LA RÈGLE. Le type d'une pièce décide du sens de ce qui s'écrit d'elle : une dépense au débit d'une charge, une recette au crédit
-- d'un produit (le bénéfice d'un BNC est l'excédent des recettes sur les dépenses, CGI, art. 93, 1), la banque ou la caisse en face.
-- Une pièce rapprochée d'un mouvement du relevé, ou réglée par la part d'un virement groupé, a son écriture composée sur ce sens ;
-- une pièce payée par la caisse a son opération écrite dans un sens que la pièce a décidé (une dépense sort de la caisse, une
-- recette y entre). Changer son type ensuite inverserait le sens d'une écriture ou d'une opération déjà passée.
--
-- LE DÉFAUT. Seul l'écran le refusait (la fiche d'une pièce, `refusDuTypeDUnePieceReglee`) : un membre du cabinet qui écrit dans
-- `pieces` par l'API, sans l'écran, passait. La garde de la caisse (`garder_piece_payee_par_la_caisse`) ne retient que « d'achat
-- ou de vente » : une pièce payée par la caisse passait d'achat à vente, et une pièce rapprochée changeait de type sans rien qui
-- la retienne.
--
-- CE QU'ELLE POSE, rien d'autre : une garde `security definer` (elle lit le relevé, les parts et la caisse hors de la RLS : une
-- lecture filtrée par une policy rendrait zéro ligne, et la garde laisserait passer), qu'aucun rôle de l'API n'exécute, et son
-- déclencheur `pieces_reglees_gardent_leur_type` (BEFORE UPDATE par ligne, sans liste de colonnes, quand le type change : un
-- déclencheur qui nomme ses colonnes ne tire que si l'écriture les nomme). Le changement de type d'une pièce se refuse, pour tout
-- auteur — le cabinet, le super-administrateur, le propriétaire hors de la RLS, l'upsert dont la ligne en conflit se met à jour —,
-- en 23514, sous les mots de l'écran et dans son ordre, quand :
--   (1) un mouvement du relevé rapproché la cite, ou la part d'un mouvement rapproché et marqué « virement groupé » la règle (la
--       règle de `paiementsDesPieces`, src/lib/rattachement.ts, que l'écran lit) : « Cette pièce est rapprochée d’un mouvement du
--       relevé : son type ne change pas, il inverserait le sens d’une écriture déjà passée. Annulez d’abord le rapprochement dans
--       Banque, puis changez le type. » ;
--   (2) sinon, un paiement de la caisse non retiré la règle : « Un paiement de la caisse règle cette pièce : son type ne change pas,
--       il inverserait le sens d’une opération déjà écrite. Retirez d’abord ce paiement, puis changez le type. »
-- Deux prédicats y redisent une contrainte de la table, gardés pour la parité avec l'écran : le statut d'un mouvement marqué
-- « virement groupé » (`lignes_bancaires_reglement_groupe_rapproche`), le genre d'une opération qui cite une pièce
-- (`operations_caisse_piece`). Un mouvement qui cite la pièce sans être rapproché, la part d'un mouvement que rien ne marque
-- « virement groupé », un paiement retiré : rien ne se refuse, comme à l'écran.
--
-- SON RANG. Le nom range la garde après `pieces_exemplaire_de_facture` et `pieces_payees_par_la_caisse`, qui disent leurs mots
-- d'abord, comme la fiche (`refusDuFormulaireDeLaPiece`, puis `refusDuTypeDeLaPiece`) : l'exemplaire d'une facture reste une
-- pièce de vente, et une pièce payée par la caisse reste d'achat ou de vente ; et avant `pieces_vers_un_autre_dossier`, qui reste
-- la dernière (SECU4-Q2). LE VIREMENT MIXTE (le crédit classé par ses encaissements qui paie l'exemplaire d'une facture d'avant la
-- bascule, les parts `encaissees` de `paiementsDesPieces`) n'a pas de prédicat ici : cette pièce est l'exemplaire désigné de sa facture, dont la
-- garde de l'exemplaire refuse tout changement de type, et la désignation ne se défait pas sous un tel mouvement
-- (`defaire_exemplaire_facture`, VF5H-Q1) ; la garde de tête relit les deux à l'empreinte.
--
-- LA COURSE. La ligne de la pièce est verrouillée par la mise à jour qui change son type. Le paiement par la caisse verrouille la
-- même ligne en partage (`regler_piece_par_la_caisse`, `remplacer_paiement_par_la_caisse`, `for share`) : les deux se suivent, et
-- la garde lit le paiement engagé avant elle (une lecture neuve à chaque instruction, au niveau READ COMMITTED de PostgREST et de
-- l'éditeur). Le rapprochement (une mise à jour du mouvement, par l'écran) et la part d'un virement groupé ne prennent sur la pièce
-- que le verrou de la clé étrangère (`for key share`), que la mise à jour du type ne heurte pas : un rapprochement et un changement
-- de type engagés au même instant peuvent passer tous deux. Cette garde ne peut le fermer seule (elle ne verrouille pas un
-- mouvement qui ne cite pas encore la pièce) ; la fermer demanderait un verrou partagé de la pièce posé par les gardes du relevé et
-- des parts (une question au cabinet).
--
-- CE QU'ELLE NE CHANGE PAS : ni table, ni colonne, ni donnée, ni policy, ni droit ouvert ; aucune fonction remplacée. L'insertion
-- n'est pas jugée : la restauration réinsère les pièces avant les mouvements, les parts et la caisse, et n'écrit jamais un type par
-- une mise à jour. Une écriture qui garde le type (la fiche renvoie toujours le sien) ne tire pas. Un exercice validé reste refusé
-- par sa garde, qui tire avant.
--
-- COMMENT ELLE S'APPLIQUE : PAR L'OUTIL — aucune instruction de retrait ni de vidage, aucune barre oblique inverse, aucune fonction
-- remplacée ; indépendante des préparées de la chaîne. Le jour de son application, le fichier entre dans supabase/schema/ sous la
-- version que porte sa ligne d'historique, texte inchangé ; typeDUnePieceReglee.sql, caisse.sql (l'étape 214c attend alors son
-- refus) et exemplairesDesFactures.sql se rejouent ; rls.sql n'est pas touché (aucune policy). SON RETOUR se colle (le mot qui
-- retire retient l'outil) : l'écran seul refuse de nouveau.

-- ══ 0. La garde de tête ══════════
do $garde$
declare
  v_f text;
begin
  if to_regprocedure('public.garder_type_d_une_piece_reglee()') is not null
     or exists (select 1 from pg_trigger t where t.tgrelid = 'public.pieces'::regclass
                 and t.tgname = 'pieces_reglees_gardent_leur_type') then
    raise exception 'La migration type_d_une_piece_reglee est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  -- Les colonnes qu'elle lit : le type de la pièce, le mouvement rapproché, la part d'un virement groupé, le paiement de la caisse.
  select string_agg(c.tab || '.' || c.col, ', ') into v_f from (values
    ('public.pieces', 'type_piece'), ('public.lignes_bancaires', 'piece_id'), ('public.lignes_bancaires', 'statut'),
    ('public.lignes_bancaires', 'reglement_groupe'), ('public.reglements_groupes', 'piece_id'),
    ('public.reglements_groupes', 'ligne_bancaire_id'), ('public.operations_caisse', 'piece_id'),
    ('public.operations_caisse', 'genre'), ('public.operations_caisse', 'retire_le')
  ) as c(tab, col)
  where not exists (select 1 from pg_attribute a where a.attrelid = to_regclass(c.tab) and a.attname = c.col and not a.attisdropped);
  if v_f is not null then
    raise exception 'type_d_une_piece_reglee : une colonne qu''elle lit manque (%) : relire la base.', v_f;
  end if;
  -- Les déclencheurs devant lesquels elle se range : la porte ; la garde de l'exemplaire et celle de la caisse, qui disent leurs
  -- mots avant elle ; la dernière, qui juge le dossier de la pièce.
  if not exists (select 1 from pg_trigger t where t.tgrelid = 'public.pieces'::regclass and t.tgname = '_acces_avant_les_gardes'
                   and t.tgenabled = 'O' and t.tgfoid = to_regprocedure('public.acces_avant_les_gardes()'))
     or not exists (select 1 from pg_trigger t where t.tgrelid = 'public.pieces'::regclass and t.tgname = 'pieces_exemplaire_de_facture'
                      and t.tgenabled = 'O' and t.tgfoid = to_regprocedure('public.garder_exemplaire_facture()'))
     or not exists (select 1 from pg_trigger t where t.tgrelid = 'public.pieces'::regclass and t.tgname = 'pieces_payees_par_la_caisse'
                      and t.tgenabled = 'O' and t.tgfoid = to_regprocedure('public.garder_piece_payee_par_la_caisse()'))
     or not exists (select 1 from pg_trigger t where t.tgrelid = 'public.pieces'::regclass and t.tgname = 'pieces_vers_un_autre_dossier'
                      and t.tgenabled = 'O' and t.tgfoid = to_regprocedure('public.garder_dossier_de_depot()')) then
    raise exception 'type_d_une_piece_reglee : la porte, la garde de l''exemplaire, la garde de la caisse ou la dernière garde de la pièce manque : relire la base.';
  end if;
  -- Les fonctions dont elle suppose le comportement, à l'empreinte de leur corps (les retours chariot écartés), relevées le
  -- 17/12/2026 sur une copie de réplique égale à la production (324) : la porte ; la garde de l'exemplaire et la fonction qui
  -- défait sa désignation (le virement mixte) ; la garde de la caisse (ses mots d'abord) ; les deux fonctions qui paient une pièce
  -- par la caisse sous le verrou partagé de sa ligne (la course fermée de ce côté).
  select string_agg(f.nom, ', ') into v_f from (values
    ('public.acces_avant_les_gardes()', 'a9296ffcbe160a66a6c377a1e97cdde8'),
    ('public.garder_exemplaire_facture()', 'e0ce7b41a98b1aca6b1c3b2c8edbf2c5'),
    ('public.defaire_exemplaire_facture(uuid, uuid)', '3c5c9b44ce0fd28e1e18b4996e4b8985'),
    ('public.garder_piece_payee_par_la_caisse()', 'f23d930eb520580ec9d8eb82fad4cfeb'),
    ('public.regler_piece_par_la_caisse(uuid, uuid, date, numeric)', '3987a4b258357279f6c6204dcd822188'),
    ('public.remplacer_paiement_par_la_caisse(uuid, uuid, date, numeric)', 'ff72f955a6793f7e9b27f2f8c77e763c')
  ) as f(nom, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure(f.nom)) is distinct from f.empreinte;
  if v_f is not null then
    raise exception 'type_d_une_piece_reglee : une fonction qu''elle suppose n''est plus celle sur laquelle elle a été écrite (%) : relire la migration.', v_f;
  end if;
end
$garde$;

-- ══ 1. La garde : une pièce réglée garde son type ══════════
create function public.garder_type_d_une_piece_reglee() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- 1. Rapprochée : un mouvement du relevé rapproché qui la cite, ou la part d'un mouvement rapproché et marqué « virement
  --    groupé » (la règle de `paiementsDesPieces`, que l'écran lit). D'abord, comme à l'écran.
  if exists (select 1 from public.lignes_bancaires l where l.piece_id = old.id and l.statut = 'rapprochee')
     or exists (select 1 from public.reglements_groupes g join public.lignes_bancaires l on l.id = g.ligne_bancaire_id
                 where g.piece_id = old.id and l.statut = 'rapprochee' and l.reglement_groupe) then
    raise exception 'Cette pièce est rapprochée d’un mouvement du relevé : son type ne change pas, il inverserait le sens d’une écriture déjà passée. Annulez d’abord le rapprochement dans Banque, puis changez le type.'
      using errcode = '23514';
  end if;
  -- 2. Payée par la caisse : un paiement qui n'est pas retiré. La ligne de la pièce est déjà verrouillée par cette mise à jour :
  --    un paiement engagé sous le verrou partagé de la même ligne a fini, et se lit.
  if exists (select 1 from public.operations_caisse o where o.piece_id = old.id and o.genre = 'paiement' and o.retire_le is null) then
    raise exception 'Un paiement de la caisse règle cette pièce : son type ne change pas, il inverserait le sens d’une opération déjà écrite. Retirez d’abord ce paiement, puis changez le type.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.garder_type_d_une_piece_reglee() from public, anon, authenticated, service_role;
comment on function public.garder_type_d_une_piece_reglee() is
  'PIECETYPEQ1-Q1 (A), préparée n° 54 : le type d''une pièce rapprochée d''un mouvement du relevé, réglée par la part d''un virement groupé, ou payée par la caisse ne change pas, pour tout auteur, sous les mots de l''écran (src/lib/typeDUnePieceReglee.ts).';
create trigger pieces_reglees_gardent_leur_type
  before update on public.pieces
  for each row when (old.type_piece is distinct from new.type_piece) execute function public.garder_type_d_une_piece_reglee();

-- ══ 2. La garde de fin ══════════
do $fin$
begin
  if not exists (select 1 from pg_trigger t
                  where t.tgrelid = 'public.pieces'::regclass and t.tgname = 'pieces_reglees_gardent_leur_type'
                    and t.tgenabled = 'O' and t.tgfoid = 'public.garder_type_d_une_piece_reglee()'::regprocedure
                    and pg_get_triggerdef(t.oid) = 'CREATE TRIGGER pieces_reglees_gardent_leur_type BEFORE UPDATE ON public.pieces FOR EACH ROW WHEN ((old.type_piece IS DISTINCT FROM new.type_piece)) EXECUTE FUNCTION garder_type_d_une_piece_reglee()')
     or not exists (select 1 from pg_proc p
                     where p.oid = 'public.garder_type_d_une_piece_reglee()'::regprocedure
                       and p.prosecdef and p.proconfig @> array['search_path=public']
                       and md5(replace(p.prosrc, chr(13), '')) = '0a7397a70f2458f72d05ae39ffabc20a')
     or has_function_privilege('anon', 'public.garder_type_d_une_piece_reglee()', 'execute')
     or has_function_privilege('authenticated', 'public.garder_type_d_une_piece_reglee()', 'execute')
     or has_function_privilege('service_role', 'public.garder_type_d_une_piece_reglee()', 'execute') then
    raise exception 'Garde de fin : le déclencheur ou la fonction de la pièce réglée qui garde son type ne sont pas ceux que la migration pose.';
  end if;
  -- Son rang parmi les BEFORE de la pièce : après la porte, la garde de l'exemplaire et celle de la caisse ; avant la dernière, qui
  -- juge le dossier de la pièce.
  if (select string_agg(t.tgname, ',' order by t.tgname collate "C") from pg_trigger t
       where t.tgrelid = 'public.pieces'::regclass and not t.tgisinternal and (t.tgtype & 2) <> 0)
     !~ '^_acces_avant_les_gardes,(.*,)?pieces_exemplaire_de_facture,(.*,)?pieces_payees_par_la_caisse,(.*,)?pieces_reglees_gardent_leur_type,(.*,)?pieces_vers_un_autre_dossier$' then
    raise exception 'Garde de fin : la garde de la pièce réglée qui garde son type ne tire pas à son rang (après la porte, l''exemplaire et la caisse, avant la dernière).';
  end if;
end
$fin$;
