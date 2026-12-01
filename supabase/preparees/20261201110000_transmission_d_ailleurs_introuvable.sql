-- UNE TRANSMISSION D'UN DOSSIER QUE L'APPELANT NE GÈRE PAS SE DIT INTROUVABLE, ET NE SE VERROUILLE PAS (ODA-Q1 (A), sur la
-- recommandation, en autonomie : le cabinet l'a demandé le 30/11/2026) — PRÉPARÉE le 01/12/2026, PAS APPLIQUÉE ; l'accord du
-- cabinet sur la fiche « ODA-migration » reste exigé. PAR L'OUTIL : son texte ne porte aucune instruction de retrait, ni de
-- ligne ni d'objet. Après `ventes_du_client` (10/10/2026), en production, dont elle remplace `abandonner_transmission`, et
-- elle seule. Le récit : HISTORIQUE.md, « 01/12/2026 — ODA-Q1 : UNE TRANSMISSION D'AILLEURS SE DIT INTROUVABLE (PRÉPARÉE, PAS
-- APPLIQUÉE) » ; les essais : supabase/essais/objetsDAilleurs.sql (réplique seulement : sa faute connue ODA-Q1 tombe),
-- abandonTransmission.sql (2 et 3) et ventesClient.sql (33 et 34), au marqueur `ODA-Q1` du corps ; le retour :
-- supabase/preparees/retour/20261201110100_retour_transmission_d_ailleurs_introuvable.sql ; le test qui confronte ce texte au
-- corps en production : src/lib/transmissionDAilleursIntrouvable.test.ts.
--
-- LE DÉFAUT, CONSTATÉ SUR UNE RÉPLIQUE À 273 PUIS À 275 (supabase/essais/objetsDAilleurs.sql, sa seule faute connue). La
-- fonction lit et verrouille (`for update`) la transmission désignée AVANT de juger le droit. À un compte connecté qui ne gère
-- pas les ventes de son dossier, une transmission d'un autre dossier ou d'un autre cabinet répond « Accès refusé à ce
-- dossier. » (42501), un identifiant qu'aucune ligne ne porte « Transmission introuvable. » (P0002) : il apprend qu'elle
-- existe ailleurs. Et il prend un verrou sur une ligne qu'il ne peut pas atteindre — son appel attend la transaction qui la
-- tient, ce que le temps de la réponse dit aussi. Les identifiants sont tirés au hasard : le risque pratique est très faible,
-- mais c'était la seule des 125 fonctions éprouvées qui distinguait l'objet d'ailleurs d'un objet inexistant.
--
-- LA RÈGLE (A). La recherche juge le droit dans la même requête : la condition que la fonction applique depuis
-- `ventes_du_client` (`gere_les_ventes` : le cabinet du dossier, ou un accès « Ventes » de ce dossier), sur le dossier de la
-- transmission. Une transmission d'un dossier que l'appelant ne gère pas répond exactement comme un identifiant qu'aucune
-- ligne ne porte (« Transmission introuvable. », P0002, les mêmes mots), et ne se verrouille pas : quand la clause de
-- verrouillage est au sommet d'une requête, les lignes verrouillées sont exactement celles qu'elle rend (documentation de
-- PostgreSQL 17, SELECT, « The Locking Clause » : « the rows that are locked are exactly those that are returned by the
-- query »). Règlement (UE) 2016/679, art. 32 § 1 b) (la confidentialité des systèmes de traitement) : rien n'est dit à qui
-- n'a pas le droit de le savoir.
--
-- CE QU'ELLE CHANGE, ET SEULEMENT CELA : dans `abandonner_transmission`, la recherche de la transmission porte le droit (une
-- condition de plus dans sa clause `where`, la requête écrite sur trois lignes, un commentaire au-dessus qui porte le
-- marqueur `ODA-Q1` que les essais lisent), et le refus « Accès refusé à ce dossier. » (42501) qui la suivait disparaît :
-- il jugeait le même droit, sur le même dossier, juste après la recherche qui vient de le juger. Le reste du corps à
-- l'octet : l'état « envoi », le quart d'heure, l'échec écrit et son détail (le cabinet ou le client, mot pour mot), le
-- retour. Même signature, mêmes droits (authenticated seul, ni l'anonyme ni PUBLIC), même sécurité, même chemin
-- (`create or replace` les garde ; la garde de fin les relit) ; le commentaire de la fonction dit la règle, et qui abandonne
-- depuis `ventes_du_client` (le sien d'avant disait encore « un membre du cabinet »). Ni table, ni colonne, ni policy, ni
-- donnée. Une conséquence, dite : un client du dossier SANS le droit « Ventes » reçoit lui aussi « Transmission
-- introuvable. » au lieu de « Accès refusé à ce dossier. » — il ne lit pas les transmissions (la policy de lecture exige ce
-- droit) : il ne peut pas savoir qu'elle existe, et la fonction ne le lui dit plus.
--
-- L'ÉCRAN NE CHANGE PAS, AUCUN DRAPEAU : aucun module ne redit ces deux refus (la fenêtre de transmission montre le message de
-- la base tel quel, `messageErreur`) ; `lib/transmissionsFactures.ts` ne redit que l'état « envoi » et le quart d'heure,
-- inchangés. L'écran n'offre l'abandon que sur une transmission qu'il a lue, donc d'un dossier dont l'appelant gère les ventes.
--
-- ÉCARTÉES : (B), ne rien changer (l'identifiant est indevinable, la faute restait comptée dans l'essai) ; garder, après la
-- recherche, le refus 42501 d'hier (deux jugements du même droit : le second ne se dirait que dans une course où le droit
-- est retiré entre deux instructions, à un appelant qui vient de lire la ligne — rien à protéger, un refus de plus à
-- tenir) ; juger le droit avant la recherche (il faudrait le dossier, que seule la transmission donne : la lire d'abord,
-- c'est le défaut).
--
-- L'ORDRE. Aucune autre préparée ne remplace `abandonner_transmission` ni n'en vérifie le corps (conception 60) : elle
-- s'applique seule sur la production du jour, dans n'importe quel ordre avec les autres préparées du tableau, avant ou après
-- la double authentification (20 ne touche pas cette fonction).
--
-- VERSION : celle que l'outil lui donnera (son nom de fichier n'est qu'un rang) ; le fichier entre dans `supabase/schema/`
-- le jour de son application, texte inchangé. Ni barre oblique inverse, ni retour chariot.

-- ══ 0. La garde de tête ══════════
-- Elle refuse une seconde application, et un corps qui ne serait plus celui de la production d'aujourd'hui — à l'empreinte de
-- son corps, les retours chariot d'un collage écartés (REPET-Q2 : un autre remplaçant appliqué avant elle la ferait refuser,
-- au lieu d'écraser son travail).
do $garde$
declare
  v_nombre integer;
  v_empreinte text;
begin
  select count(*) into v_nombre from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = 'abandonner_transmission';
  select md5(replace(p.prosrc, chr(13), '')) into v_empreinte from pg_proc p
   where p.oid = to_regprocedure('public.abandonner_transmission(uuid)');
  if v_empreinte = '490a58e297560205a2167cac30343c1e' then
    raise exception 'La migration transmission_d_ailleurs_introuvable est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  if v_nombre <> 1 or v_empreinte is distinct from 'ef3d14aea99a07be17c6c8535ff52e3b' then
    raise exception 'La fonction public.abandonner_transmission(uuid) n''est plus celle que cette migration remplace (empreinte attendue ef3d14ae…) : la refaire sur le corps en production.';
  end if;
end
$garde$;

-- ══ 1. L'abandon, la transmission cherchée sous le droit (ODA-Q1) ══════════
-- Le corps de production (`ventes_du_client`), à l'octet, hors de la recherche qui juge désormais le droit et du refus d'accès
-- qu'elle remplace.
create or replace function public.abandonner_transmission(p_transmission_id uuid)
returns public.transmissions_factures
language plpgsql
security definer
set search_path = public
as $$
declare
  v_transmission public.transmissions_factures;
begin
  -- ODA-Q1 : la recherche juge le droit, celui que la fonction applique depuis ventes_du_client (le cabinet du dossier, ou un
  -- accès « Ventes » de ce dossier), sur le dossier de la transmission. Une transmission d'un dossier que l'appelant ne gère
  -- pas se dit introuvable, comme un identifiant qu'aucune ligne ne porte, et ne se verrouille pas : seules les lignes que la
  -- requête rend se verrouillent.
  select * into v_transmission from public.transmissions_factures t
   where t.id = p_transmission_id and public.gere_les_ventes(t.dossier_id)
   for update;
  if not found then
    raise exception 'Transmission introuvable.' using errcode = 'P0002';
  end if;
  if v_transmission.etat <> 'envoi' then
    raise exception 'Seule une transmission dont l''issue est inconnue s''abandonne (celle-ci est « % »).', v_transmission.etat
      using errcode = '22023';
  end if;
  if v_transmission.cree_le > now() - interval '15 minutes' then
    raise exception 'Une transmission ne s''abandonne qu''un quart d''heure après son départ : la plateforme la reçoit peut-être encore.'
      using errcode = '22023';
  end if;
  update public.transmissions_factures
     set etat = 'echec',
         detail = case when public.admin_du_dossier(v_transmission.dossier_id)
                    then 'Abandonnée par le cabinet, qui a vérifié que la plateforme ne l''a pas reçue : la facture peut repartir.'
                    else 'Abandonnée par le client, qui a vérifié que la plateforme ne l''a pas reçue : la facture peut repartir.'
                  end
   where id = p_transmission_id
  returning * into v_transmission;
  return v_transmission;
end
$$;

comment on function public.abandonner_transmission(uuid) is
  'Passe en échec une transmission restée « envoi » (issue inconnue) depuis plus d''un quart d''heure, pour qui gère les ventes de son dossier (le cabinet, ou un accès « Ventes » de ce dossier) et a vérifié sur la plateforme que la facture ne l''a pas atteinte : la facture peut alors repartir ; son détail dit qui l''a abandonnée. Une transmission d''un dossier que l''appelant ne gère pas se dit introuvable (P0002), comme un identifiant qu''aucune ligne ne porte, et ne se verrouille pas (ODA-Q1).';

-- ══ 2. La garde de fin ══════════
-- Le corps posé, à son empreinte ; aux droits du propriétaire, son chemin fixé, exécuté par authenticated, ni par l'anonyme ni
-- par PUBLIC ; son commentaire dit la règle.
do $fin$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.abandonner_transmission(uuid)')) is distinct from '490a58e297560205a2167cac30343c1e' then
    raise exception 'Le corps de public.abandonner_transmission(uuid) n''est pas celui que la migration pose.';
  end if;
  if (select count(*) from pg_proc p
       where p.oid = to_regprocedure('public.abandonner_transmission(uuid)')
         and p.prosecdef and p.proconfig = array['search_path=public']
         and not has_function_privilege('anon', p.oid, 'execute')
         and has_function_privilege('authenticated', p.oid, 'execute')
         and not exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0)
         and obj_description(p.oid, 'pg_proc') like '%(ODA-Q1).') <> 1 then
    raise exception 'La fonction public.abandonner_transmission(uuid) n''a plus la sécurité, le chemin, les droits ou le commentaire que la migration suppose.';
  end if;
end
$fin$;
