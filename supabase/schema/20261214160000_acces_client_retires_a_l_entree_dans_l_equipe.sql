-- L'ENTRÉE DANS L'ÉQUIPE RETIRE LES ACCÈS CLIENT DU COMPTE, DANS LE MÊME GESTE (ACCEQ-Q1, tranchée par le cabinet le 14/12/2026 :
-- « (A) L'entrée dans l'équipe retire les accès client du compte, dans le même geste, et le dit dans la confirmation »). Migration
-- PRÉPARÉE n° 48, pas appliquée : elle suppose la n° 46 (`acces_client_hors_de_l_equipe`, en production depuis le 14/12/2026, 315),
-- qu'elle ne remplace pas. Son essai : supabase/essais/accesClientRetiresALEntreeDansLEquipe.sql (joué sans elle, ses lignes
-- CONSTAT disent l'accès qui reste ; avec elle, retiré) ; son retour :
-- supabase/preparees/retour/20261214160100_retour_acces_client_retires_a_l_entree_dans_l_equipe.sql. Le module qui redit ce
-- qu'elle change à l'écran, et le drapeau qui l'attend : src/lib/accesRetiresALEntreeDansLEquipe.ts
-- (`ACCES_RETIRES_A_L_ENTREE_PREVU`, baissé) ; `create-team-member`, sa constante `ACCES_RETIRES_A_L_ENTREE_EN_BASE`, baissée.
--
-- CE QU'ELLE RENVERSE. 23Q2Q2-Q1 (26/10/2026) : le client d'un dossier du cabinet entre dans l'équipe après une confirmation,
-- « ses accès restent en base », et « Retirer » de l'équipe lui rend son espace client ; 23Q2Q2Q1-Q1 (C), le retrait de ses
-- accès à l'entrée, avait été écarté. L'en-tête de la n° 46 le rappelait : ces accès « dormants » ouvrent toujours, en base, la
-- branche client de la RLS (`client_du_dossier`, la fiche, et sous ses cases les pièces et les fichiers) à un membre que le chef
-- n'a peut-être pas assigné au dossier, et leurs cases se cochent encore. ACCEQ-Q1 (A) ferme cet état à sa source.
--
-- CE QU'ELLE POSE, pour tout auteur :
--   1. `retirer_les_acces_client_de_l_equipe()`, une fonction de déclencheur `security definer` (elle retire des lignes de
--      `memberships` que la RLS cache à l'appelant ; sous la clé du service, il n'y a pas d'appelant), `search_path` fixé,
--      qu'aucun rôle de l'API n'exécute ;
--   2. `cabinet_admins_acces_client_retires`, un déclencheur AFTER ROW INSERT OR UPDATE OF user_id sur `cabinet_admins` : il tire
--      après la RLS (aucune policy d'insertion : un compte connecté est refusé en 42501 avant lui ; seuls la clé du service —
--      `create-team-member`, `create-cabinet` —, le propriétaire et l'éditeur SQL écrivent l'équipe). Une ligne d'équipe insérée,
--      ou portée sur un autre compte, retire TOUS les accès client de ce compte, dans la même transaction : si l'entrée échoue,
--      rien n'est retiré ; si le retrait échouait, l'entrée échouerait avec lui. Le rôle d'un membre changé, non.
--
-- LA TRACE. Chaque accès retiré passe par les trois déclencheurs de `memberships` qui le suivent déjà quand le cabinet retire un
-- accès de l'onglet Accès : `tracer_les_acces` (« acces », « retrait »), `tracer_les_droits` (ses cases cochées, en
-- « retrait ») et `retenir_l_adresse_d_un_acces_retire` (son adresse, P1T-E2). Leur auteur est `auth.uid()` : nul sous la clé du
-- service, donc « Sans session » dans l'historique de l'onglet Accès, comme une ouverture d'avant P1TQ2-Q1. Nommer le chef
-- derrière ce retrait demanderait une attestation (le procédé de P1TQ2-Q1) : c'est la question ACCEQ-Q4, au cabinet, rien ici.
--
-- « RETIRER » DE L'ÉQUIPE NE REND PLUS L'ESPACE CLIENT. Il n'y a plus rien à rendre : le compte n'a plus d'accès. Retiré de
-- l'équipe, il redevient un compte ordinaire, que l'onglet Accès rattache de nouveau à un dossier par `create-client-access`, sur
-- la confirmation qui nomme l'adresse (23-Q2), dossier par dossier, cases comprises. La confirmation de l'entrée le dit, sous le
-- drapeau de l'écran.
--
-- LA RESTAURATION, INCHANGÉE. Elle réinsère, sous la session du super-administrateur, les accès d'un dossier tels que la
-- sauvegarde les porte, et la n° 46 l'excepte. Une sauvegarde prise AVANT l'entrée d'un client dans l'équipe, restaurée APRÈS,
-- remet donc son accès « dormant » : l'onglet Accès le montre, et le cabinet le retire à la main. Écarter cet accès à la
-- restauration serait une règle de plus de `restaurerSauvegarde` et de `verifierRestauration` (côté application, sans migration) :
-- c'est la question ACCEQ-Q5, au cabinet. Elle n'écrit jamais `cabinet_admins` : ce déclencheur ne la voit pas.
--
-- LES COURSES (l'en-tête de la n° 46 laissait la fermeture de l'état dormant à ACCEQ-Q1). Un accès écrit pendant qu'un compte
-- entre dans l'équipe, dans deux transactions : le déclencheur prend sur `memberships` le verrou SHARE ROW EXCLUSIVE, qui exclut
-- toute écriture de la table jusqu'à la fin de la transaction, et s'exclut lui-même (PostgreSQL 17, « Explicit Locking »,
-- « Table-Level Locks ») ; puis il retire, d'une instruction qui prend son propre instantané (une fonction VOLATILE, en lecture
-- validée : « Transaction Isolation », « Function Volatility Categories »). L'accès écrit AVANT : le retrait attend sa
-- validation, le voit et le retire. L'accès écrit APRÈS : son écriture attend la fin de l'entrée, et la garde de la n° 46, qui
-- lit `cabinet_admins` d'un nouvel instantané, voit la ligne d'équipe validée et le refuse (23514). Un verrou consultatif par
-- compte demanderait de remplacer la garde de la n° 46 pour qu'elle le prenne aussi ; le verrou de table, le temps d'une entrée
-- dans l'équipe (quelques-unes par an), ne la touche pas. Deux entrées simultanées se suivent ; aucune ne prend un verrou que
-- l'autre tient dans l'ordre inverse.
--
-- CE QU'ELLE NE CHANGE PAS : la n° 46 et sa garde, le corps d'aucune fonction, aucune policy, aucun droit, aucune table, aucune
-- colonne ; la trace et ses déclencheurs ; le retrait d'un membre de l'équipe (`cabinet_admins_delete`), qui ne retire ni ne
-- rend rien ; un compte qui devient super-administrateur (`super_admins`, l'éditeur seul) garde ses accès, que la n° 46 refuse
-- seulement d'ouvrir (hors de la question). Aucune ligne d'hier n'est lue ni réécrite : la garde de tête refuse de s'appliquer
-- tant qu'un membre d'une équipe porte un accès client (aucun en production le 14/12/2026), au lieu de les retirer sans que le
-- cabinet l'ait décidé.
--
-- CE QU'ELLE SUPPOSE, que sa garde de tête vérifie : la garde de la n° 46 et son déclencheur, au corps que la production porte
-- (md5 8bd056b4…, les retours chariot d'un collage écartés) ; les trois déclencheurs de la trace sur le retrait d'un accès ;
-- `cabinet_admins.user_id` ; aucun objet de cette migration ; aucun membre d'une équipe qui porte un accès client.
--
-- À COLLER : son texte retire des lignes (`delete`), et l'outil le retient. Son retour retire la fonction et le déclencheur : il
-- se colle aussi. VERSION PROVISOIRE : le fichier prendra la version que portera sa ligne d'historique.
--
-- RISQUES. Un essai qui fait entrer dans une équipe un compte qui porte un accès client voit cet accès retiré. Rejoués sur une
-- copie de la réplique à 315, avant et après elle, les 118 essais qui nomment `cabinet_admins` : quatorze, qui faisaient entrer
-- le compte client d'essai dans une équipe puis lisaient ou visaient un de ses accès, tombaient ; ils sont adaptés avec elle,
-- valables avant comme après — le membre d'essai (ESSAIS-Q1) y joue le chef qui n'est pas super-administrateur et le membre
-- affecté (accesOuvertsParLaFonctionSeule, achatsClient, adresseDesAccesRetires et sa version Suppression, auteurDesOuvertures,
-- caseDossier, documentsCabinet, droitsAcces, factures, traceDesDroits et sa version Suppression), un compte jetable le fait sur
-- une réplique (departDuClient, dossierDuCabinet), et l'accès d'essai se repose par la porte de la restauration quand l'état
-- jugé est celui d'un membre qui porte un accès (originauxDesImports) ; les dix autres qui tombent sur cette copie tombent de
-- même sans elle. `create-team-member` n'en voit rien : son insertion réussit ou échoue d'un bloc, et ses mots d'échec (« rien
-- n'a changé ») restent vrais. Le client entré dans l'équipe perd ses lectures de client tout de suite, sous sa session ouverte,
-- et non plus « à la réouverture de l'application ».
--
-- L'ORDRE DE MISE EN PRODUCTION : collée, puis son essai, celui de la n° 46 et `supabase/essais/rls.sql` rejoués, puis les trois
-- contrôles de l'export ; puis, dans un même temps, `ACCES_RETIRES_A_L_ENTREE_PREVU` levé (la confirmation de l'entrée) et
-- `create-team-member` redéployée sa constante levée. Avant le drapeau, la confirmation dirait encore « ses accès restent » : ne
-- pas laisser ce temps s'étirer.
--
-- ÉCARTÉS. (a) Le retrait dans `create-team-member` seule : le propriétaire, l'éditeur SQL ou une autre fonction sous la clé du
-- service y échapperaient, et deux écritures (le retrait, puis l'entrée) ne seraient pas d'un seul tenant. (b) Une garde qui
-- refuse l'entrée tant que le compte a un accès (ACCEQ-Q1 (B), non retenue). (c) Neutraliser l'accès sans le retirer (un drapeau
-- sur `memberships`, lu par chaque prédicat de la RLS) : toutes les policies de la branche client à reprendre, pour garder une
-- ligne que rien ne lirait. (d) Retirer, à l'application, les accès dormants d'hier : une suppression que le cabinet n'a pas
-- décidée ; la garde de tête refuse à la place.

-- ══ 0. La garde de tête ══════════
do $garde$
declare
  v_empreinte text;
  v_dormants integer;
  v_traces text;
begin
  if to_regprocedure('public.retirer_les_acces_client_de_l_equipe()') is not null
     or exists (select 1 from pg_trigger t where t.tgrelid = 'public.cabinet_admins'::regclass
                  and t.tgname = 'cabinet_admins_acces_client_retires') then
    raise exception 'La migration acces_client_retires_a_l_entree_dans_l_equipe est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  select md5(replace(p.prosrc, chr(13), '')) into v_empreinte
    from pg_proc p where p.oid = to_regprocedure('public.garder_acces_hors_de_l_equipe()');
  if v_empreinte is distinct from '8bd056b426699faa593e2334061b29f2'
     or not exists (select 1 from pg_trigger t where t.tgrelid = 'public.memberships'::regclass
                      and t.tgname = 'memberships_hors_de_l_equipe' and not t.tgisinternal) then
    raise exception 'acces_client_retires_a_l_entree_dans_l_equipe : la garde de la n° 46 (garder_acces_hors_de_l_equipe, md5 %) ou son déclencheur n''est plus celle que cette migration suppose : relire la migration.',
      coalesce(v_empreinte, 'absente');
  end if;
  -- Les trois déclencheurs qui suivent le retrait d'un accès : AFTER ROW, sur la suppression (le bit 8 du type).
  select string_agg(t.tgname, ',' order by t.tgname) into v_traces
    from pg_trigger t
   where t.tgrelid = 'public.memberships'::regclass and not t.tgisinternal and (t.tgtype & 8) = 8
     and t.tgname in ('memberships_trace_des_droits', 'memberships_trace_des_droits_acces', 'memberships_trace_des_droits_adresse');
  if v_traces is distinct from 'memberships_trace_des_droits,memberships_trace_des_droits_acces,memberships_trace_des_droits_adresse' then
    raise exception 'acces_client_retires_a_l_entree_dans_l_equipe : la trace du retrait d''un accès n''est plus en place (%) : relire la migration.',
      coalesce(v_traces, 'aucun déclencheur');
  end if;
  if not exists (select 1 from pg_attribute a where a.attrelid = 'public.cabinet_admins'::regclass
                   and a.attname = 'user_id' and not a.attisdropped) then
    raise exception 'acces_client_retires_a_l_entree_dans_l_equipe : cabinet_admins.user_id n''est pas en base : relire la migration.';
  end if;
  select count(*) into v_dormants
    from public.memberships m where exists (select 1 from public.cabinet_admins c where c.user_id = m.user_id);
  if v_dormants > 0 then
    raise exception 'acces_client_retires_a_l_entree_dans_l_equipe : % accès client de membres d''une équipe sont en base ; la migration ne les retire pas d''elle-même : le cabinet les retire depuis l''onglet Accès de leur dossier, ou décide de leur sort, puis la migration se recolle.',
      v_dormants;
  end if;
end
$garde$;

-- ══ 1. Le retrait ══════════
create function public.retirer_les_acces_client_de_l_equipe()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  -- Le rôle d'un membre changé, sur le même compte : rien à retirer.
  if tg_op = 'UPDATE' and new.user_id = old.user_id then
    return null;
  end if;
  -- Un accès en cours d'écriture pour ce compte est attendu, et retiré avec les autres ; un accès écrit après voit la ligne
  -- d'équipe, et la garde de la n° 46 le refuse (voir l'en-tête, « LES COURSES »).
  lock table public.memberships in share row exclusive mode;
  delete from public.memberships m where m.user_id = new.user_id;
  return null;
end
$function$;

revoke execute on function public.retirer_les_acces_client_de_l_equipe() from public, anon, authenticated;

comment on function public.retirer_les_acces_client_de_l_equipe() is
  'ACCEQ-Q1 (préparée 48) : l''entrée d''un compte dans l''équipe d''un cabinet (cabinet_admins, à l''insertion ou en changeant de compte) retire tous ses accès client (memberships), dans la même transaction, pour tout auteur ; la trace les suit comme un retrait. Verrou SHARE ROW EXCLUSIVE sur memberships contre la course avec la garde de la n° 46.';

create trigger cabinet_admins_acces_client_retires
  after insert or update of user_id on public.cabinet_admins
  for each row execute function public.retirer_les_acces_client_de_l_equipe();

-- ══ 2. La garde de fin : le déclencheur en place, et ni anon ni authenticated n'exécutent sa fonction ══════════
do $fin$
begin
  if not exists (select 1 from pg_trigger t where t.tgrelid = 'public.cabinet_admins'::regclass
                   and t.tgname = 'cabinet_admins_acces_client_retires'
                   and t.tgfoid = 'public.retirer_les_acces_client_de_l_equipe()'::regprocedure) then
    raise exception 'acces_client_retires_a_l_entree_dans_l_equipe : le déclencheur n''est pas en place : rien n''est appliqué.';
  end if;
  if has_function_privilege('anon', 'public.retirer_les_acces_client_de_l_equipe()', 'execute')
     or has_function_privilege('authenticated', 'public.retirer_les_acces_client_de_l_equipe()', 'execute') then
    raise exception 'acces_client_retires_a_l_entree_dans_l_equipe : un rôle de l''API exécute encore la fonction du retrait : rien n''est appliqué.';
  end if;
end
$fin$;
