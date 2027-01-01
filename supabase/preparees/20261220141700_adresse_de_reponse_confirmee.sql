-- L'ADRESSE DE RÉPONSE POSÉE PAR LE CLIENT NE VAUT QUE POUR SES PROPRES ENVOIS TANT QUE LE CABINET NE L'A PAS CONFIRMÉE
-- (MAIL-REPONSE-Q2 (C), réponse du cabinet du 20/12/2026 sur la recommandation). Migration PRÉPARÉE n° 66, pas appliquée.
-- VERSION PROVISOIRE : le fichier prendra la version que portera sa ligne d'historique. Son essai :
-- supabase/essais/adresseDeReponseConfirmee.sql (EN ATTENTE avant) ; celui de 323, supabase/essais/adresseDeReponse.sql, la suit
-- (son contrôle 18 lit l'adresse en vigueur dès que la colonne d'état est là). Son retour :
-- supabase/preparees/retour/20261220141800_retour_adresse_de_reponse_confirmee.sql. Le module qui la redit :
-- src/lib/adresseDeReponseConfirmee.ts (`ADRESSE_DE_REPONSE_CONFIRMEE_PREVUE`, BAISSÉ), confronté à ce texte par
-- src/lib/adresseDeReponseConfirmee.test.ts. La constante de send-email, BAISSÉE : `ADRESSE_DE_REPONSE_CONFIRMEE_EN_BASE`.
--
-- LE CONSTAT (relecture adverse des migrations 315 à 326, reproduit sur une copie, 18/12/2026). Depuis 323, un client « Ventes »
-- saisit l'adresse de réponse des e-mails de son dossier, et elle vaut aussitôt pour TOUS les e-mails du dossier, les factures et
-- les relances que le cabinet envoie comprises. Un compte de client volé y met son adresse : les réponses des débiteurs aux
-- relances du cabinet arrivent au voleur. Le RIB, lui, reste « proposé » tant que le cabinet ne l'a pas confirmé (MEG1-Q12).
--
-- CE QU'ELLE POSE, sur la règle du RIB.
--   1. Quatre colonnes de `parametres_facturation` : l'état de l'adresse (« proposee », « confirmee », nul sans adresse), le compte
--      qui l'a posée, celui qui l'a confirmée et l'instant de la confirmation ; trois contraintes les tiennent ensemble. Les
--      versions déjà en base les reçoivent : l'adresse d'une version qui la reprend inchangée de la précédente en reprend l'état ;
--      sinon, posée par le cabinet du dossier (un super-administrateur, le chef du cabinet ou un membre affecté au dossier, la règle
--      d'`admin_du_dossier`), elle est confirmée à l'instant de sa version ; posée par un client, elle n'est que proposée.
--   2. `enregistrer_parametres_facturation` REMPLACÉE, sur le corps en production (md5 9c951ff2…, celui que 323 a posé, que la garde
--      de tête vérifie) : l'état de l'adresse se pose après celui du RIB, par la même règle — sans adresse, aucun ; inchangée, elle
--      garde son état, qui l'a posée et sa confirmation ; changée par le cabinet du dossier, confirmée d'emblée ; changée par un
--      client « Ventes », proposée. Le reste du corps, à la lettre : aucun refus ne change ni ne bouge.
--   3. `garder_parametres_facturation` REMPLACÉE (md5 6ee94e98…) : une seconde mise à jour admise, la confirmation de l'adresse
--      proposée de la version courante, une fois, rien d'autre de changé ; une version insérée sans l'état de son adresse — la
--      restauration d'une sauvegarde d'avant cette migration — la reçoit comme le remplissage : reprise inchangée de la version
--      qu'elle remplace, elle en garde l'état et qui l'a posée ; sinon PROPOSÉE par son auteur, jamais confirmée d'office. Le
--      message d'hier, à la lettre.
--   4. `confirmer_adresse_de_reponse(dossier, version)` : le cabinet du dossier seul confirme l'adresse proposée de la version
--      courante, sous le verrou des paramètres du dossier, comme `confirmer_rib`.
--   5. `adresse_de_reponse_du_dossier(dossier)` REMPLACÉE (md5 fa3add11…) : l'adresse EN VIGUEUR — celle de la version courante si
--      elle n'est pas proposée, sinon celle de la dernière version d'avant qui ne l'est pas —, ou nulle. Le send-email déployé la
--      lit déjà : dès cette migration, une adresse proposée ne vaut plus pour personne, le temps que la constante se lève.
--   6. `adresse_de_reponse_de_l_envoi(dossier, expéditeur)` : pour l'e-mail que ce compte envoie, l'adresse proposée de la version
--      courante s'il l'a posée lui-même, sinon l'adresse en vigueur ; au rôle du service seul (send-email, sa constante levée).
--
-- CE QUI A ÉTÉ CHOISI, ET POURQUOI. « Ses propres envois » : ceux du COMPTE qui l'a posée, le plus étroit — un autre accès client
-- du même dossier envoie sous l'adresse en vigueur (MAIL-REPONSE-Q3, posée au cabinet). L'adresse en vigueur remonte la chaîne
-- des versions, comme `ribEnVigueur` : une proposition ne retire pas la confirmée d'avant. Une adresse RETIRÉE par le client n'est
-- pas une adresse posée : sans adresse, send-email répond comme hier à qui envoie, le cabinet pour ses propres e-mails, et rien ne
-- part vers un tiers. La lecture de 323 change d'emblée de sens, plutôt qu'une seconde lecture seule : c'est le risque que la
-- fiche nomme, et il se ferme à l'application de la migration, sans attendre un redéploiement.
--
-- CE QU'ELLE NE CHANGE PAS : les refus de la saisie et leur ordre ; la confirmation du RIB ; une version sans adresse ; les
-- factures figées (A7a ne fige pas l'adresse de réponse : elle n'est pas imprimée) ; aucune policy, aucun droit d'une table.
--
-- À APPLIQUER PAR L'OUTIL : aucune instruction n'y retire quoi que ce soit (le `tg_op = 'DELETE'` de la garde, déjà en base, passe
-- le détecteur). L'ORDRE : cette migration ; puis, dans un même commit, le fichier rangé dans l'export sous sa version
-- d'historique, la constante de send-email levée, le drapeau de l'application levé (l'état de l'adresse et « Confirmer l'adresse »
-- dans les paramètres) ; send-email déployée depuis ce commit.

-- ══ 0. La garde de tête ══════════
do $garde$
begin
  if exists (select 1 from pg_attribute a where a.attrelid = 'public.parametres_facturation'::regclass
              and a.attname = 'adresse_de_reponse_etat' and not a.attisdropped)
     or to_regprocedure('public.confirmer_adresse_de_reponse(uuid, uuid)') is not null
     or to_regprocedure('public.adresse_de_reponse_de_l_envoi(uuid, uuid)') is not null then
    raise exception 'La migration adresse_de_reponse_confirmee est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  -- Les corps qu'elle remplace : ceux de la production le jour de sa préparation (323), les retours chariot d'un collage écartés.
  if coalesce((select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
                where p.oid = to_regprocedure('public.enregistrer_parametres_facturation(uuid, uuid, jsonb)')), '')
     <> '9c951ff27a44459edf65fdfb43a71d98' then
    raise exception 'enregistrer_parametres_facturation n''est plus le corps sur lequel cette migration a été préparée : la reprendre sur le corps du jour.';
  end if;
  if coalesce((select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
                where p.oid = to_regprocedure('public.garder_parametres_facturation()')), '')
     <> '6ee94e98de7317165a1e2e05e6044181' then
    raise exception 'garder_parametres_facturation n''est plus le corps sur lequel cette migration a été préparée : la reprendre sur le corps du jour.';
  end if;
  if coalesce((select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
                where p.oid = to_regprocedure('public.adresse_de_reponse_du_dossier(uuid)')), '')
     <> 'fa3add1172770dc984a12cbaff92c0b3' then
    raise exception 'adresse_de_reponse_du_dossier n''est plus le corps sur lequel cette migration a été préparée : la reprendre sur le corps du jour.';
  end if;
  -- La règle du cabinet du dossier, que le remplissage des versions déjà en base redit pour leur auteur : celle d'hier.
  if coalesce((select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
                where p.oid = to_regprocedure('public.admin_du_dossier(uuid)')), '')
     <> '30e9b7246cb939741fe58f4ffc27adf4' then
    raise exception 'admin_du_dossier n''est plus la règle sur laquelle cette migration a été préparée : la reprendre sur le corps du jour.';
  end if;
  if not exists (select 1 from pg_trigger t where t.tgrelid = 'public.parametres_facturation'::regclass
                  and t.tgname = 'parametres_facturation_gardes' and not t.tgisinternal and t.tgenabled = 'O') then
    raise exception 'La garde parametres_facturation_gardes n''est pas en base, ou pas active : la migration ne se joue pas sans elle.';
  end if;
end
$garde$;

-- ══ 1. Les colonnes ══════════
alter table public.parametres_facturation
  add column adresse_de_reponse_etat text,
  add column adresse_de_reponse_posee_par uuid,
  add column adresse_de_reponse_confirmee_par uuid,
  add column adresse_de_reponse_confirmee_le timestamptz;

comment on column public.parametres_facturation.adresse_de_reponse_etat is
  'MAIL-REPONSE-Q2 (C) : « proposee » (posée par un client « Ventes », elle ne vaut que pour les e-mails que son compte envoie, tant que le cabinet ne l''a pas confirmée) ou « confirmee » ; nul sans adresse de réponse.';
comment on column public.parametres_facturation.adresse_de_reponse_posee_par is
  'MAIL-REPONSE-Q2 (C) : le compte qui a posé l''adresse de réponse de la version (repris d''une version à la suivante tant qu''elle ne change pas).';

-- ══ 2. Les versions déjà en base ══════════
-- Dans l'ordre de la chaîne, la garde suspendue le temps du remplissage (elle refuse toute mise à jour d'une version) : une
-- adresse reprise inchangée de la version précédente en reprend l'état ; sinon celle qu'a posée le cabinet du dossier est
-- confirmée à l'instant de sa version, celle d'un client proposée.
alter table public.parametres_facturation disable trigger parametres_facturation_gardes;
do $remplissage$
declare
  v record;
  v_avant public.parametres_facturation;
  v_du_cabinet boolean;
begin
  for v in
    with recursive rangs as (
      select p.id, 1 as rang from public.parametres_facturation p where p.remplace_id is null
      union all
      select s.id, r.rang + 1 from rangs r join public.parametres_facturation s on s.remplace_id = r.id
    )
    select p.id, p.remplace_id, p.dossier_id, p.auteur, p.cree_le, p.adresse_de_reponse
      from public.parametres_facturation p join rangs r on r.id = p.id
     where p.adresse_de_reponse is not null
     order by r.rang, p.id
  loop
    v_avant := null;
    if v.remplace_id is not null then
      select * into v_avant from public.parametres_facturation a where a.id = v.remplace_id;
    end if;
    if v_avant.id is not null and v_avant.adresse_de_reponse is not distinct from v.adresse_de_reponse
       and v_avant.adresse_de_reponse_etat is not null then
      update public.parametres_facturation p
         set adresse_de_reponse_etat = v_avant.adresse_de_reponse_etat,
             adresse_de_reponse_posee_par = v_avant.adresse_de_reponse_posee_par,
             adresse_de_reponse_confirmee_par = v_avant.adresse_de_reponse_confirmee_par,
             adresse_de_reponse_confirmee_le = v_avant.adresse_de_reponse_confirmee_le
       where p.id = v.id;
    else
      v_du_cabinet := exists (select 1 from public.super_admins sa where sa.user_id = v.auteur)
        or exists (select 1 from public.cabinet_admins ca join public.dossiers d on d.id = v.dossier_id and d.cabinet_id = ca.cabinet_id
                    where ca.user_id = v.auteur
                      and (ca.role = 'comptable_en_chef'
                           or exists (select 1 from public.dossier_assignations da where da.dossier_id = v.dossier_id and da.user_id = v.auteur)));
      update public.parametres_facturation p
         set adresse_de_reponse_etat = case when v_du_cabinet then 'confirmee' else 'proposee' end,
             adresse_de_reponse_posee_par = v.auteur,
             adresse_de_reponse_confirmee_par = case when v_du_cabinet then v.auteur end,
             adresse_de_reponse_confirmee_le = case when v_du_cabinet then v.cree_le end
       where p.id = v.id;
    end if;
  end loop;
end
$remplissage$;
alter table public.parametres_facturation enable trigger parametres_facturation_gardes;

alter table public.parametres_facturation
  add constraint parametres_facturation_adresse_de_reponse_etat
    check (adresse_de_reponse_etat in ('proposee', 'confirmee')),
  add constraint parametres_facturation_adresse_de_reponse_posee
    check ((adresse_de_reponse is null) = (adresse_de_reponse_etat is null)
           and (adresse_de_reponse is null) = (adresse_de_reponse_posee_par is null)),
  add constraint parametres_facturation_adresse_de_reponse_confirmee
    check (coalesce(adresse_de_reponse_etat = 'confirmee', false) = (adresse_de_reponse_confirmee_le is not null)
           and (adresse_de_reponse_confirmee_le is null) = (adresse_de_reponse_confirmee_par is null));

-- ══ 3. La saisie : enregistrer_parametres_facturation, l'état de l'adresse ══════════
create or replace function public.enregistrer_parametres_facturation(p_dossier_id uuid, p_remplace_id uuid, p_parametres jsonb)
 returns public.parametres_facturation
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_courante public.parametres_facturation;
  v_ecrite public.parametres_facturation;
  v_inconnu text;
  v_escompte text;
  v_penalites text;
  v_mentions text;
  v_pied text;
  v_delai numeric;
  v_moyen text;
  v_iban text;
  v_bic text;
  v_titulaire text;
  v_converti text;
  v_car text;
  v_etat text;
  v_confirme_par uuid;
  v_confirme_le timestamptz;
  i int;
  v_logo_chemin text;
  v_logo_sha256 text;
  v_objet jsonb;
  v_borne bigint;
  v_types text[];
  v_type text;
  v_libelle text;
  v_adresse text;
  v_etat_adresse text;
  v_adresse_posee_par uuid;
  v_adresse_confirmee_par uuid;
  v_adresse_confirmee_le timestamptz;
begin
  if not public.gere_les_ventes(p_dossier_id) or not exists (select 1 from public.dossiers d where d.id = p_dossier_id) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  -- Deux saisies du même dossier ne se croisent pas : la seconde attend la première, puis la voit (rang 2).
  perform pg_advisory_xact_lock(hashtextextended('jd.parametres_facturation:' || p_dossier_id::text, 0));

  -- 2. La version remplacée : une version de ce dossier, et la courante — celle qu'aucune ne remplace.
  if p_remplace_id is not null
     and not exists (select 1 from public.parametres_facturation p where p.id = p_remplace_id and p.dossier_id = p_dossier_id) then
    raise exception 'La version à remplacer n''est pas une version des paramètres de facturation de ce dossier.' using errcode = '22023';
  end if;
  select * into v_courante from public.parametres_facturation p
   where p.dossier_id = p_dossier_id
     and not exists (select 1 from public.parametres_facturation s where s.remplace_id = p.id);
  if p_remplace_id is distinct from v_courante.id then
    raise exception 'D''autres paramètres de facturation ont été enregistrés entre-temps (le %) : relire avant d''enregistrer.',
      to_char(v_courante.cree_le at time zone 'Europe/Paris', 'DD/MM/YYYY "à" HH24:MI') using errcode = '22023';
  end if;

  -- 3. La saisie : un objet JSON, aux seuls champs d'une version. Une clé inconnue est REFUSÉE plutôt qu'ignorée : ignorée,
  -- la version s'écrirait en perdant en silence ce que l'écran croyait enregistrer.
  if p_parametres is null or jsonb_typeof(p_parametres) <> 'object' then
    raise exception 'Les paramètres de facturation se donnent en un objet JSON, un champ par paramètre.' using errcode = '22023';
  end if;
  select k into v_inconnu from jsonb_object_keys(p_parametres) k
   where k not in ('delai_paiement_jours', 'moyen_prefere', 'escompte', 'penalites', 'mentions_complementaires', 'pied_de_page',
                   'iban', 'bic', 'titulaire_compte', 'logo_chemin', 'logo_sha256', 'adresse_de_reponse')
   order by k collate "C" limit 1;
  if v_inconnu is not null then
    raise exception 'Le champ « % » n''est pas un paramètre de facturation.',
      case when char_length(v_inconnu) > 80 then left(v_inconnu, 79) || '…' else v_inconnu end using errcode = '22023';
  end if;

  -- 4. Les textes, chacun s'il est donné. Un champ se lit par son TYPE JSON d'abord : un nombre n'est pas un texte.
  if coalesce(jsonb_typeof(p_parametres->'escompte'), 'null') <> 'null' then
    if jsonb_typeof(p_parametres->'escompte') <> 'string' or btrim(p_parametres->>'escompte', E' \t\n\r') = ''
       or char_length(p_parametres->>'escompte') > 300 then
      raise exception 'Les conditions d''escompte sont un texte de trois cents caractères au plus, qui ne soit pas vide.' using errcode = '22023';
    end if;
    v_escompte := p_parametres->>'escompte';
  end if;
  if coalesce(jsonb_typeof(p_parametres->'penalites'), 'null') <> 'null' then
    if jsonb_typeof(p_parametres->'penalites') <> 'string' or btrim(p_parametres->>'penalites', E' \t\n\r') = ''
       or char_length(p_parametres->>'penalites') > 300 then
      raise exception 'Les pénalités de retard sont un texte de trois cents caractères au plus, qui ne soit pas vide.' using errcode = '22023';
    end if;
    v_penalites := p_parametres->>'penalites';
  end if;
  if coalesce(jsonb_typeof(p_parametres->'mentions_complementaires'), 'null') <> 'null' then
    if jsonb_typeof(p_parametres->'mentions_complementaires') <> 'string'
       or btrim(p_parametres->>'mentions_complementaires', E' \t\n\r') = ''
       or char_length(p_parametres->>'mentions_complementaires') > 1000 then
      raise exception 'Les mentions complémentaires sont un texte de mille caractères au plus, qui ne soit pas vide.' using errcode = '22023';
    end if;
    v_mentions := p_parametres->>'mentions_complementaires';
  end if;
  if coalesce(jsonb_typeof(p_parametres->'pied_de_page'), 'null') <> 'null' then
    if jsonb_typeof(p_parametres->'pied_de_page') <> 'string' or btrim(p_parametres->>'pied_de_page', E' \t\n\r') = ''
       or char_length(p_parametres->>'pied_de_page') > 500 then
      raise exception 'Le pied de page est un texte de cinq cents caractères au plus, qui ne soit pas vide.' using errcode = '22023';
    end if;
    v_pied := p_parametres->>'pied_de_page';
  end if;

  -- 5. Le délai de paiement : un nombre entier de jours, de 0 à 60. Le `case` lit le nombre seulement quand c'en est un
  -- (entre parenthèses : sans elles, plpgsql couperait la condition au premier `then`).
  if coalesce(jsonb_typeof(p_parametres->'delai_paiement_jours'), 'null') <> 'null' then
    if (case when jsonb_typeof(p_parametres->'delai_paiement_jours') <> 'number' then true
             else (p_parametres->>'delai_paiement_jours')::numeric not between 0 and 60
                  or (p_parametres->>'delai_paiement_jours')::numeric <> trunc((p_parametres->>'delai_paiement_jours')::numeric) end) then
      raise exception 'Le délai de paiement est un nombre entier de jours, de 0 à 60.' using errcode = '22023';
    end if;
    v_delai := (p_parametres->>'delai_paiement_jours')::numeric;
  end if;

  -- 6. Le moyen de paiement proposé : l'un des huit du registre des encaissements (`encaissements_factures_moyen`).
  if coalesce(jsonb_typeof(p_parametres->'moyen_prefere'), 'null') <> 'null' then
    if jsonb_typeof(p_parametres->'moyen_prefere') <> 'string'
       or p_parametres->>'moyen_prefere' not in ('virement', 'cheque', 'carte', 'prelevement', 'especes', 'effet', 'compensation', 'autre') then
      raise exception 'Le moyen de paiement proposé est l''un des huit du registre des encaissements.' using errcode = '22023';
    end if;
    v_moyen := p_parametres->>'moyen_prefere';
  end if;

  -- 7. Le RIB : l'IBAN — sa forme, puis sa clé —, puis le BIC et le titulaire, qui ne se donnent qu'avec lui.
  if coalesce(jsonb_typeof(p_parametres->'iban'), 'null') <> 'null' then
    if jsonb_typeof(p_parametres->'iban') <> 'string' or p_parametres->>'iban' !~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{1,30}$' then
      raise exception 'L''IBAN s''écrit sans espace, en majuscules : les deux lettres du pays, deux chiffres de contrôle, puis d''un à trente lettres ou chiffres.'
        using errcode = '22023';
    end if;
    v_iban := p_parametres->>'iban';
    -- La clé (ISO 13616, par l'ISO/IEC 7064 MOD 97-10) : les quatre premiers caractères passent à la fin, chaque lettre
    -- devient deux chiffres (A = 10 … Z = 35, son code moins 55), et le nombre, divisé par 97, laisse 1. Un chiffre a un
    -- code de 48 à 57, une lettre de 65 à 90 : la forme vérifiée plus haut n'admet rien d'autre.
    v_converti := '';
    for i in 1 .. char_length(v_iban) loop
      v_car := substr(substr(v_iban, 5) || left(v_iban, 4), i, 1);
      v_converti := v_converti || case when ascii(v_car) <= 57 then v_car else (ascii(v_car) - 55)::text end;
    end loop;
    if v_converti::numeric % 97 <> 1 then
      raise exception 'L''IBAN ne passe pas sa clé de contrôle : une erreur de saisie, sans doute.' using errcode = '22023';
    end if;
  end if;
  if coalesce(jsonb_typeof(p_parametres->'bic'), 'null') <> 'null' then
    if v_iban is null then
      raise exception 'Un BIC se donne avec l''IBAN du compte.' using errcode = '22023';
    end if;
    if jsonb_typeof(p_parametres->'bic') <> 'string' or p_parametres->>'bic' !~ '^[A-Z0-9]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$' then
      raise exception 'Le BIC s''écrit en huit ou onze caractères, sans espace, en majuscules : quatre lettres ou chiffres, les deux lettres du pays, deux lettres ou chiffres, puis trois facultatifs.'
        using errcode = '22023';
    end if;
    v_bic := p_parametres->>'bic';
  end if;
  if coalesce(jsonb_typeof(p_parametres->'titulaire_compte'), 'null') <> 'null' then
    if v_iban is null then
      raise exception 'Le titulaire du compte se donne avec son IBAN.' using errcode = '22023';
    end if;
    if jsonb_typeof(p_parametres->'titulaire_compte') <> 'string' or btrim(p_parametres->>'titulaire_compte', E' \t\n\r') = ''
       or char_length(p_parametres->>'titulaire_compte') > 70 then
      raise exception 'Le titulaire du compte est un texte de soixante-dix caractères au plus, qui ne soit pas vide.' using errcode = '22023';
    end if;
    v_titulaire := p_parametres->>'titulaire_compte';
  end if;

  -- 8. Le logo (étape A5c) : le chemin et l'empreinte, ensemble ou aucun — une clé absente ou nulle vaut « aucun logo », et
  -- une version sans logo le RETIRE ; l'empreinte, puis le chemin, à leur forme ; le chemin dans CE dossier, nommé par son
  -- empreinte. Puis, pour un logo qui n'est pas celui de la version remplacée, le fichier lui-même, tel que le stockage le
  -- range : dans le seau `ventes`, du type que dit son nom, sous la borne du seau — le type et la borne tels que le
  -- catalogue les dit (`storage.buckets`). Un logo INCHANGÉ n'est pas un changement : son fichier a été jugé quand il a
  -- été posé.
  if coalesce(jsonb_typeof(p_parametres->'logo_chemin'), 'null') <> 'null'
     or coalesce(jsonb_typeof(p_parametres->'logo_sha256'), 'null') <> 'null' then
    if coalesce(jsonb_typeof(p_parametres->'logo_chemin'), 'null') = 'null'
       or coalesce(jsonb_typeof(p_parametres->'logo_sha256'), 'null') = 'null' then
      raise exception 'Le logo se donne par son chemin et son empreinte, ensemble.' using errcode = '22023';
    end if;
    if jsonb_typeof(p_parametres->'logo_sha256') <> 'string' or p_parametres->>'logo_sha256' !~ '^[0-9a-f]{64}$' then
      raise exception 'L''empreinte du logo est son SHA-256 : soixante-quatre chiffres hexadécimaux, en minuscules.'
        using errcode = '22023';
    end if;
    v_logo_sha256 := p_parametres->>'logo_sha256';
    if jsonb_typeof(p_parametres->'logo_chemin') <> 'string'
       or p_parametres->>'logo_chemin' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/logos/[0-9a-f]{64}\.(png|jpg)$' then
      raise exception 'Le chemin du logo s''écrit « dossier/logos/empreinte.png » ou « .jpg » : l''identifiant du dossier, puis l''empreinte du fichier, en minuscules.'
        using errcode = '22023';
    end if;
    v_logo_chemin := p_parametres->>'logo_chemin';
    if split_part(v_logo_chemin, '/', 1) <> p_dossier_id::text then
      raise exception 'Le logo est un fichier d''un autre dossier.' using errcode = '22023';
    end if;
    if split_part(split_part(v_logo_chemin, '/', 3), '.', 1) <> v_logo_sha256 then
      raise exception 'Le nom du fichier du logo n''est pas son empreinte.' using errcode = '22023';
    end if;
    if (v_logo_chemin, v_logo_sha256) is distinct from (v_courante.logo_chemin, v_courante.logo_sha256) then
      select o.metadata into v_objet from storage.objects o
       where o.bucket_id = 'ventes' and o.name = v_logo_chemin
       order by o.created_at desc nulls last limit 1;
      if not found then
        raise exception 'Le logo n''est pas dans le seau des ventes du dossier : le déposer d''abord.' using errcode = '22023';
      end if;
      select b.file_size_limit, b.allowed_mime_types into v_borne, v_types from storage.buckets b where b.id = 'ventes';
      -- A8d2a (migration originaux_des_imports) : le seau des ventes porte aussi les originaux des factures reprises,
      -- jusqu'à 20 Mio ; un logo reste sous 500 Kio, la plus petite des deux bornes (celle du seau, si on l'abaisse).
      v_borne := least(v_borne, 512000);
      -- Le type que le stockage a rangé, sans ses paramètres, en minuscules : celui que dit le nom du fichier, et que le
      -- seau admet. Un fichier sans métadonnées n'a pas de type.
      v_type := lower(btrim(split_part(v_objet->>'mimetype', ';', 1)));
      if v_type is distinct from (case when right(v_logo_chemin, 4) = '.png' then 'image/png' else 'image/jpeg' end)
         or (v_types is not null and not (v_type = any (v_types))) then
        raise exception 'Le fichier du logo n''est pas une image PNG ou JPEG du type que dit son nom.' using errcode = '22023';
      end if;
      if coalesce(v_objet->>'size', '') !~ '^[0-9]{1,18}$' or (v_borne is not null and (v_objet->>'size')::bigint > v_borne) then
        raise exception 'Le fichier du logo pèse plus que les % octets que le seau des ventes admet.', v_borne using errcode = '22023';
      end if;
    end if;
  end if;

  -- 9. Un IBAN dans un texte libre (A7-Q3, migration `iban_hors_des_parametres`), quel que soit l'auteur : les conditions
  -- d'escompte, les pénalités de retard, les mentions complémentaires, le pied de page, dans l'ordre du quatrième rang —
  -- reconnu par sa clé (`porte_un_iban`). Un IBAN ne s'imprime sur une facture que par le RIB, que le cabinet confirme.
  select x.libelle into v_libelle
    from (values (1, 'les conditions d''escompte', v_escompte), (2, 'les pénalités de retard', v_penalites),
                 (3, 'les mentions complémentaires', v_mentions), (4, 'le pied de page', v_pied)) as x(rang, libelle, valeur)
   where public.porte_un_iban(x.valeur)
   order by x.rang
   limit 1;
  if v_libelle is not null then
    raise exception 'Un IBAN figure dans % : sur une facture, un IBAN ne s''imprime que dans le RIB des paramètres de facturation, confirmé par le cabinet.',
      v_libelle using errcode = '22023';
  end if;

  -- 10. L'adresse de réponse des e-mails du dossier (MAIL-REPONSE-Q1 (A), migration `adresse_de_reponse`) : absente de la saisie,
  -- celle de la version remplacée — un écran d'avant ne l'efface pas en silence ; nulle, aucune (send-email répond comme hier,
  -- à l'adresse de qui envoie) ; sinon une seule adresse électronique, sans espace ni signe qui en ferait deux, de deux cent
  -- cinquante-quatre caractères au plus (RFC 5321, § 4.5.3.1.3).
  if not (p_parametres ? 'adresse_de_reponse') then
    v_adresse := v_courante.adresse_de_reponse;
  elsif jsonb_typeof(p_parametres->'adresse_de_reponse') <> 'null' then
    if jsonb_typeof(p_parametres->'adresse_de_reponse') <> 'string'
       or char_length(p_parametres->>'adresse_de_reponse') > 254
       or p_parametres->>'adresse_de_reponse' !~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+([.][A-Za-z0-9-]+)*[.][A-Za-z]{2,}$' then
      raise exception 'L''adresse de réponse des e-mails est une seule adresse électronique, sans espace, de deux cent cinquante-quatre caractères au plus : « nom@domaine.fr ».'
        using errcode = '22023';
    end if;
    v_adresse := p_parametres->>'adresse_de_reponse';
  end if;

  -- L'état du RIB (MEG1-Q12, hypothèse) : sans IBAN, aucun ; celui de la version remplacée, inchangé — l'IBAN, le BIC et le
  -- titulaire —, garde son état et sa confirmation ; changé par le cabinet du dossier, il est confirmé d'emblée ; changé
  -- par un client « Ventes », il n'est que PROPOSÉ.
  if v_iban is null then
    v_etat := null;
  elsif v_courante.id is not null
        and (v_iban, v_bic, v_titulaire) is not distinct from (v_courante.iban, v_courante.bic, v_courante.titulaire_compte) then
    v_etat := v_courante.rib_etat;
    v_confirme_par := v_courante.rib_confirme_par;
    v_confirme_le := v_courante.rib_confirme_le;
  elsif public.admin_du_dossier(p_dossier_id) then
    v_etat := 'confirme';
    v_confirme_par := auth.uid();
    v_confirme_le := now();
  else
    v_etat := 'propose';
  end if;

  -- L'état de l'adresse de réponse (MAIL-REPONSE-Q2 (C), migration `adresse_de_reponse_confirmee`), par la règle du RIB : sans
  -- adresse, aucun ; celle de la version remplacée, inchangée, garde son état, qui l'a posée et sa confirmation ; changée par
  -- le cabinet du dossier, elle est confirmée d'emblée ; changée par un client « Ventes », elle n'est que PROPOSÉE : elle ne
  -- vaut que pour les e-mails que son compte envoie, tant que le cabinet ne l'a pas confirmée (`adresse_de_reponse_de_l_envoi`).
  if v_adresse is null then
    v_etat_adresse := null;
  elsif v_courante.id is not null and v_adresse is not distinct from v_courante.adresse_de_reponse then
    v_etat_adresse := v_courante.adresse_de_reponse_etat;
    v_adresse_posee_par := v_courante.adresse_de_reponse_posee_par;
    v_adresse_confirmee_par := v_courante.adresse_de_reponse_confirmee_par;
    v_adresse_confirmee_le := v_courante.adresse_de_reponse_confirmee_le;
  elsif public.admin_du_dossier(p_dossier_id) then
    v_etat_adresse := 'confirmee';
    v_adresse_posee_par := auth.uid();
    v_adresse_confirmee_par := auth.uid();
    v_adresse_confirmee_le := now();
  else
    v_etat_adresse := 'proposee';
    v_adresse_posee_par := auth.uid();
  end if;

  -- L'écriture : les colonnes énumérées ; l'auteur et l'instant posés par la base.
  insert into public.parametres_facturation (dossier_id, delai_paiement_jours, moyen_prefere, escompte, penalites,
                                             mentions_complementaires, pied_de_page, iban, bic, titulaire_compte, rib_etat,
                                             rib_confirme_par, rib_confirme_le, remplace_id, auteur, logo_chemin, logo_sha256,
                                             adresse_de_reponse, adresse_de_reponse_etat, adresse_de_reponse_posee_par,
                                             adresse_de_reponse_confirmee_par, adresse_de_reponse_confirmee_le)
  values (p_dossier_id, v_delai, v_moyen, v_escompte, v_penalites, v_mentions, v_pied, v_iban, v_bic, v_titulaire, v_etat,
          v_confirme_par, v_confirme_le, p_remplace_id, auth.uid(), v_logo_chemin, v_logo_sha256, v_adresse, v_etat_adresse,
          v_adresse_posee_par, v_adresse_confirmee_par, v_adresse_confirmee_le)
  returning * into v_ecrite;
  return v_ecrite;
end
$function$;

-- ══ 4. La garde de la table : la confirmation de l'adresse, et la restauration d'avant ══════════
create or replace function public.garder_parametres_facturation()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
declare
  v_avant public.parametres_facturation;
begin
  if tg_op = 'DELETE' then
    if not exists (select 1 from public.dossiers d where d.id = old.dossier_id) then
      return old;
    end if;
    raise exception 'Une version des paramètres de facturation ne se supprime pas : une nouvelle version la remplace, et l''historique reste.'
      using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' then
    if old.rib_etat = 'propose' and new.rib_etat = 'confirme'
       and new.rib_confirme_par is not null and new.rib_confirme_le is not null
       and to_jsonb(new) - array['rib_etat', 'rib_confirme_par', 'rib_confirme_le']
           = to_jsonb(old) - array['rib_etat', 'rib_confirme_par', 'rib_confirme_le']
       and not exists (select 1 from public.parametres_facturation s where s.remplace_id = old.id) then
      return new;
    end if;
    -- MAIL-REPONSE-Q2 (C) : l'adresse de réponse proposée de la version courante se confirme, une fois, rien d'autre de changé.
    if old.adresse_de_reponse_etat = 'proposee' and new.adresse_de_reponse_etat = 'confirmee'
       and new.adresse_de_reponse_confirmee_par is not null and new.adresse_de_reponse_confirmee_le is not null
       and to_jsonb(new) - array['adresse_de_reponse_etat', 'adresse_de_reponse_confirmee_par', 'adresse_de_reponse_confirmee_le']
           = to_jsonb(old) - array['adresse_de_reponse_etat', 'adresse_de_reponse_confirmee_par', 'adresse_de_reponse_confirmee_le']
       and not exists (select 1 from public.parametres_facturation s where s.remplace_id = old.id) then
      return new;
    end if;
    raise exception 'Une version des paramètres de facturation ne se modifie pas : une nouvelle version la remplace ; seul le RIB proposé de la version courante se confirme, une fois.'
      using errcode = '23514';
  end if;
  if new.remplace_id is not null
     and not exists (select 1 from public.parametres_facturation p where p.id = new.remplace_id and p.dossier_id = new.dossier_id) then
    raise exception 'Une version des paramètres de facturation en remplace une de son dossier.' using errcode = '23514';
  end if;
  -- MAIL-REPONSE-Q2 (C) : une version insérée avec une adresse mais sans son état — la restauration d'une sauvegarde d'avant la
  -- migration `adresse_de_reponse_confirmee`, qui réinsère la chaîne version après version — la reçoit comme le remplissage l'a
  -- donnée aux versions déjà en base : reprise inchangée de la version qu'elle remplace, elle en garde l'état, qui l'a posée et
  -- sa confirmation (prep-66#1 : la version du cabinet qui redisait l'adresse d'un client ne se l'attribue pas) ; sinon, elle
  -- n'est que PROPOSÉE par son auteur, jamais confirmée d'office : elle ne vaut pour un autre envoi que les siens qu'une fois
  -- confirmée par le cabinet.
  if new.adresse_de_reponse is not null and new.adresse_de_reponse_etat is null then
    select * into v_avant from public.parametres_facturation p where p.id = new.remplace_id and p.dossier_id = new.dossier_id;
    if v_avant.id is not null and v_avant.adresse_de_reponse is not distinct from new.adresse_de_reponse
       and v_avant.adresse_de_reponse_etat is not null then
      new.adresse_de_reponse_etat := v_avant.adresse_de_reponse_etat;
      new.adresse_de_reponse_posee_par := v_avant.adresse_de_reponse_posee_par;
      new.adresse_de_reponse_confirmee_par := v_avant.adresse_de_reponse_confirmee_par;
      new.adresse_de_reponse_confirmee_le := v_avant.adresse_de_reponse_confirmee_le;
    else
      new.adresse_de_reponse_etat := 'proposee';
      new.adresse_de_reponse_posee_par := coalesce(new.adresse_de_reponse_posee_par, new.auteur);
      new.adresse_de_reponse_confirmee_par := null;
      new.adresse_de_reponse_confirmee_le := null;
    end if;
  end if;
  return new;
end
$function$;

-- ══ 5. La confirmation, par le cabinet du dossier seul ══════════
create function public.confirmer_adresse_de_reponse(p_dossier_id uuid, p_version_id uuid)
 returns public.parametres_facturation
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_version public.parametres_facturation;
  v_courante public.parametres_facturation;
begin
  if not public.admin_du_dossier(p_dossier_id) or not exists (select 1 from public.dossiers d where d.id = p_dossier_id) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('jd.parametres_facturation:' || p_dossier_id::text, 0));
  select * into v_version from public.parametres_facturation p where p.id = p_version_id and p.dossier_id = p_dossier_id;
  if not found then
    raise exception 'Version des paramètres de facturation introuvable dans ce dossier.' using errcode = 'P0002';
  end if;
  select * into v_courante from public.parametres_facturation p
   where p.dossier_id = p_dossier_id
     and not exists (select 1 from public.parametres_facturation s where s.remplace_id = p.id);
  if v_courante.id is distinct from v_version.id then
    raise exception 'D''autres paramètres de facturation ont été enregistrés entre-temps (le %) : relire avant de confirmer l''adresse de réponse.',
      to_char(v_courante.cree_le at time zone 'Europe/Paris', 'DD/MM/YYYY "à" HH24:MI') using errcode = '22023';
  end if;
  if v_version.adresse_de_reponse is null then
    raise exception 'Cette version n''a pas d''adresse de réponse à confirmer.' using errcode = '22023';
  end if;
  if v_version.adresse_de_reponse_etat = 'confirmee' then
    raise exception 'L''adresse de réponse de cette version est déjà confirmée.' using errcode = '22023';
  end if;
  update public.parametres_facturation p
     set adresse_de_reponse_etat = 'confirmee', adresse_de_reponse_confirmee_par = auth.uid(), adresse_de_reponse_confirmee_le = now()
   where p.id = p_version_id
  returning * into v_version;
  return v_version;
end
$function$;

comment on function public.confirmer_adresse_de_reponse(uuid, uuid) is
  'MAIL-REPONSE-Q2 (C) : le cabinet du dossier confirme l''adresse de réponse proposée par un client « Ventes » sur la version courante des paramètres de facturation ; elle vaut alors pour tous les e-mails du dossier.';

revoke all on function public.confirmer_adresse_de_reponse(uuid, uuid) from public, anon;
grant execute on function public.confirmer_adresse_de_reponse(uuid, uuid) to authenticated, service_role;

-- ══ 6. La lecture de send-email : l'adresse en vigueur ══════════
create or replace function public.adresse_de_reponse_du_dossier(p_dossier uuid) returns text
language sql
stable
set search_path = public
as $$
  with recursive chaine as (
    select p.id, p.remplace_id, p.adresse_de_reponse, p.adresse_de_reponse_etat, 1 as rang
      from public.parametres_facturation p
     where p.dossier_id = p_dossier
       and not exists (select 1 from public.parametres_facturation s where s.remplace_id = p.id)
    union all
    select v.id, v.remplace_id, v.adresse_de_reponse, v.adresse_de_reponse_etat, c.rang + 1
      from chaine c join public.parametres_facturation v on v.id = c.remplace_id and v.dossier_id = p_dossier
     where c.adresse_de_reponse_etat = 'proposee' and c.rang < 100000
  )
  select c.adresse_de_reponse from chaine c
   where c.adresse_de_reponse_etat is distinct from 'proposee'
   order by c.rang
   limit 1
$$;

comment on function public.adresse_de_reponse_du_dossier(uuid) is
  'MAIL-REPONSE-Q1 et Q2 (C) : l''adresse de réponse EN VIGUEUR des paramètres de facturation du dossier — celle de la version courante si elle n''est pas proposée, sinon celle de la dernière version d''avant qui ne l''est pas —, ou nulle. Au rôle du service seul : send-email.';

create function public.adresse_de_reponse_de_l_envoi(p_dossier uuid, p_expediteur uuid) returns text
language sql
stable
set search_path = public
as $$
  select case
           when p.adresse_de_reponse_etat = 'proposee' and p.adresse_de_reponse_posee_par = p_expediteur then p.adresse_de_reponse
           else public.adresse_de_reponse_du_dossier(p_dossier)
         end
    from public.parametres_facturation p
   where p.dossier_id = p_dossier
     and not exists (select 1 from public.parametres_facturation s where s.remplace_id = p.id)
$$;

comment on function public.adresse_de_reponse_de_l_envoi(uuid, uuid) is
  'MAIL-REPONSE-Q2 (C) : l''adresse de réponse de l''e-mail que ce compte envoie pour le dossier — l''adresse proposée de la version courante s''il l''a posée lui-même, sinon l''adresse en vigueur (adresse_de_reponse_du_dossier) —, ou nulle. Au rôle du service seul : send-email.';

revoke execute on function public.adresse_de_reponse_de_l_envoi(uuid, uuid) from public, anon, authenticated;
grant execute on function public.adresse_de_reponse_de_l_envoi(uuid, uuid) to service_role;

-- ══ 7. La garde de fin ══════════
-- Relus au catalogue : les colonnes et leurs contraintes ; chaque corps posé (son empreinte) ; la saisie et la confirmation aux
-- droits du propriétaire, leur chemin fixé, aux connectés et pas à l'anonyme ; les deux lectures aux droits de l'appelant, au
-- rôle du service seul ; la garde de la table active.
do $fin$
begin
  if (select count(*) from pg_attribute a where a.attrelid = 'public.parametres_facturation'::regclass and not a.attisdropped
        and not a.attnotnull and (a.attname, a.atttypid) in (('adresse_de_reponse_etat', 'text'::regtype),
          ('adresse_de_reponse_posee_par', 'uuid'::regtype), ('adresse_de_reponse_confirmee_par', 'uuid'::regtype),
          ('adresse_de_reponse_confirmee_le', 'timestamptz'::regtype))) <> 4
     or (select count(*) from pg_constraint c where c.conrelid = 'public.parametres_facturation'::regclass and c.contype = 'c'
          and c.conname in ('parametres_facturation_adresse_de_reponse_etat', 'parametres_facturation_adresse_de_reponse_posee',
                            'parametres_facturation_adresse_de_reponse_confirmee')) <> 3
     or exists (select 1 from public.parametres_facturation p where p.adresse_de_reponse is not null and p.adresse_de_reponse_etat is null) then
    raise exception 'Les colonnes de l''état de l''adresse de réponse ne sont pas celles que la migration pose.';
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = 'public.enregistrer_parametres_facturation(uuid, uuid, jsonb)'::regprocedure) <> 'c75a71c301593eb695e70c9932ca57f2'
     or not (select p.prosecdef and exists (select 1 from unnest(p.proconfig) c where c = 'search_path=public')
               from pg_proc p where p.oid = 'public.enregistrer_parametres_facturation(uuid, uuid, jsonb)'::regprocedure)
     or has_function_privilege('anon', 'public.enregistrer_parametres_facturation(uuid, uuid, jsonb)', 'execute')
     or not has_function_privilege('authenticated', 'public.enregistrer_parametres_facturation(uuid, uuid, jsonb)', 'execute') then
    raise exception 'enregistrer_parametres_facturation n''est pas celle que la migration pose.';
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = 'public.garder_parametres_facturation()'::regprocedure)
       <> '569556e77acca021aafa37adbf75c5d3'
     or (select p.prosecdef from pg_proc p where p.oid = 'public.garder_parametres_facturation()'::regprocedure)
     or not exists (select 1 from pg_trigger t where t.tgrelid = 'public.parametres_facturation'::regclass
                     and t.tgname = 'parametres_facturation_gardes' and not t.tgisinternal and t.tgenabled = 'O'
                     and t.tgfoid = 'public.garder_parametres_facturation()'::regprocedure) then
    raise exception 'La garde des paramètres de facturation n''est pas celle que la migration pose, ou n''est pas active.';
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = 'public.confirmer_adresse_de_reponse(uuid, uuid)'::regprocedure)
       <> '69aa56450c763ef6885507275825d4d9'
     or not (select p.prosecdef and exists (select 1 from unnest(p.proconfig) c where c = 'search_path=public')
               from pg_proc p where p.oid = 'public.confirmer_adresse_de_reponse(uuid, uuid)'::regprocedure)
     or has_function_privilege('anon', 'public.confirmer_adresse_de_reponse(uuid, uuid)', 'execute')
     or exists (select 1 from pg_proc p cross join lateral aclexplode(p.proacl) a
                 where p.oid = 'public.confirmer_adresse_de_reponse(uuid, uuid)'::regprocedure and a.grantee = 0)
     or not has_function_privilege('authenticated', 'public.confirmer_adresse_de_reponse(uuid, uuid)', 'execute') then
    raise exception 'La fonction confirmer_adresse_de_reponse n''est pas celle que la migration pose.';
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = 'public.adresse_de_reponse_du_dossier(uuid)'::regprocedure)
       <> 'ca1808e6d905c67d29f8e958256c03b5'
     or (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = 'public.adresse_de_reponse_de_l_envoi(uuid, uuid)'::regprocedure)
       <> 'bb7201b3f86f4392555cdf72b1c8f7b4'
     or exists (select 1 from pg_proc p
                 where p.oid in ('public.adresse_de_reponse_du_dossier(uuid)'::regprocedure, 'public.adresse_de_reponse_de_l_envoi(uuid, uuid)'::regprocedure)
                   and (p.prosecdef or not exists (select 1 from unnest(p.proconfig) c where c = 'search_path=public')
                        or has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute')
                        or not has_function_privilege('service_role', p.oid, 'execute')
                        or exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0))) then
    raise exception 'Les lectures de send-email n''ont pas les corps ni les droits que la migration pose : aux droits de l''appelant, leur chemin fixé, au rôle du service seul.';
  end if;
end
$fin$;
