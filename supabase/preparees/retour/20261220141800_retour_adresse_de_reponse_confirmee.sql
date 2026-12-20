-- LE RETOUR DE LA MIGRATION n° 66, `adresse_de_reponse_confirmee` (supabase/preparees/20261220141700_adresse_de_reponse_confirmee.sql).
-- À COLLER, sur l'accord du cabinet (les mots qui retirent retiennent l'outil). CE QU'IL DÉTRUIT : les quatre colonnes de l'état
-- de l'adresse de réponse (l'état, le compte qui l'a posée, celui qui l'a confirmée et l'instant) et leurs trois contraintes —
-- qui a proposé ou confirmé chaque adresse ne se retrouve plus —, et les deux fonctions qu'elle a créées
-- (`confirmer_adresse_de_reponse`, `adresse_de_reponse_de_l_envoi`). CE QU'IL REND : les trois corps de 323, à la lettre — une
-- adresse posée par un client « Ventes » vaut de nouveau aussitôt pour tous les e-mails du dossier, ceux du cabinet compris :
-- c'est le risque que MAIL-REPONSE-Q2 ferme. Aucune adresse ne change. L'ORDRE : la constante de send-email
-- (`ADRESSE_DE_REPONSE_CONFIRMEE_EN_BASE`) rebaissée et send-email redéployée D'ABORD (levée, elle appelle une fonction que ce
-- retour retire : ses e-mails partiraient en 503) ; le drapeau de l'application rebaissé ; puis ce retour.

do $garde$
begin
  if not exists (select 1 from pg_attribute a where a.attrelid = 'public.parametres_facturation'::regclass
                  and a.attname = 'adresse_de_reponse_etat' and not a.attisdropped)
     or to_regprocedure('public.confirmer_adresse_de_reponse(uuid, uuid)') is null
     or to_regprocedure('public.adresse_de_reponse_de_l_envoi(uuid, uuid)') is null then
    raise exception 'La migration adresse_de_reponse_confirmee n''est pas en base, ou pas entière : rien à retirer ainsi.';
  end if;
  -- Les corps que la migration a posés : une migration d'après qui les aurait repris se retire d'abord.
  if coalesce((select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
                where p.oid = to_regprocedure('public.enregistrer_parametres_facturation(uuid, uuid, jsonb)')), '')
     <> 'c75a71c301593eb695e70c9932ca57f2' then
    raise exception 'enregistrer_parametres_facturation n''est plus le corps que la migration a posé : retirer d''abord la migration qui l''a repris.';
  end if;
  if coalesce((select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
                where p.oid = to_regprocedure('public.garder_parametres_facturation()')), '')
     <> '04ce5f2c0f22a382a8cc8e70bbb725cd' then
    raise exception 'garder_parametres_facturation n''est plus le corps que la migration a posé : retirer d''abord la migration qui l''a repris.';
  end if;
  if coalesce((select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
                where p.oid = to_regprocedure('public.adresse_de_reponse_du_dossier(uuid)')), '')
     <> 'ca1808e6d905c67d29f8e958256c03b5' then
    raise exception 'adresse_de_reponse_du_dossier n''est plus le corps que la migration a posé : retirer d''abord la migration qui l''a repris.';
  end if;
end
$garde$;

-- La lecture de send-email, l'adresse de la version courante (323) ; puis la saisie et la garde d'hier, avant les colonnes.
CREATE OR REPLACE FUNCTION public.adresse_de_reponse_du_dossier(p_dossier uuid)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select p.adresse_de_reponse
    from public.parametres_facturation p
   where p.dossier_id = p_dossier
     and not exists (select 1 from public.parametres_facturation s where s.remplace_id = p.id)
$function$;

comment on function public.adresse_de_reponse_du_dossier(uuid) is
  'MAIL-REPONSE-Q1 : l''adresse de réponse de la version courante des paramètres de facturation du dossier (celle qu''aucune ne remplace), ou nulle. Au rôle du service seul : send-email.';

drop function public.adresse_de_reponse_de_l_envoi(uuid, uuid);
drop function public.confirmer_adresse_de_reponse(uuid, uuid);

CREATE OR REPLACE FUNCTION public.enregistrer_parametres_facturation(p_dossier_id uuid, p_remplace_id uuid, p_parametres jsonb)
 RETURNS parametres_facturation
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

  -- L'écriture : les colonnes énumérées ; l'auteur et l'instant posés par la base.
  insert into public.parametres_facturation (dossier_id, delai_paiement_jours, moyen_prefere, escompte, penalites,
                                             mentions_complementaires, pied_de_page, iban, bic, titulaire_compte, rib_etat,
                                             rib_confirme_par, rib_confirme_le, remplace_id, auteur, logo_chemin, logo_sha256,
                                             adresse_de_reponse)
  values (p_dossier_id, v_delai, v_moyen, v_escompte, v_penalites, v_mentions, v_pied, v_iban, v_bic, v_titulaire, v_etat,
          v_confirme_par, v_confirme_le, p_remplace_id, auth.uid(), v_logo_chemin, v_logo_sha256, v_adresse)
  returning * into v_ecrite;
  return v_ecrite;
end
$function$;

CREATE OR REPLACE FUNCTION public.garder_parametres_facturation()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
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
    raise exception 'Une version des paramètres de facturation ne se modifie pas : une nouvelle version la remplace ; seul le RIB proposé de la version courante se confirme, une fois.'
      using errcode = '23514';
  end if;
  if new.remplace_id is not null
     and not exists (select 1 from public.parametres_facturation p where p.id = new.remplace_id and p.dossier_id = new.dossier_id) then
    raise exception 'Une version des paramètres de facturation en remplace une de son dossier.' using errcode = '23514';
  end if;
  return new;
end
$function$;

alter table public.parametres_facturation
  drop constraint parametres_facturation_adresse_de_reponse_etat,
  drop constraint parametres_facturation_adresse_de_reponse_posee,
  drop constraint parametres_facturation_adresse_de_reponse_confirmee,
  drop column adresse_de_reponse_etat,
  drop column adresse_de_reponse_posee_par,
  drop column adresse_de_reponse_confirmee_par,
  drop column adresse_de_reponse_confirmee_le;

do $fin$
begin
  if exists (select 1 from pg_attribute a where a.attrelid = 'public.parametres_facturation'::regclass and not a.attisdropped
              and a.attname in ('adresse_de_reponse_etat', 'adresse_de_reponse_posee_par', 'adresse_de_reponse_confirmee_par',
                                'adresse_de_reponse_confirmee_le'))
     or to_regprocedure('public.confirmer_adresse_de_reponse(uuid, uuid)') is not null
     or to_regprocedure('public.adresse_de_reponse_de_l_envoi(uuid, uuid)') is not null
     or (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
          where p.oid = 'public.enregistrer_parametres_facturation(uuid, uuid, jsonb)'::regprocedure) <> '9c951ff27a44459edf65fdfb43a71d98'
     or (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
          where p.oid = 'public.garder_parametres_facturation()'::regprocedure) <> '6ee94e98de7317165a1e2e05e6044181'
     or (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
          where p.oid = 'public.adresse_de_reponse_du_dossier(uuid)'::regprocedure) <> 'fa3add1172770dc984a12cbaff92c0b3' then
    raise exception 'Garde de fin : la base n''est pas revenue à 323 (colonnes, fonctions ou corps).';
  end if;
end
$fin$;
