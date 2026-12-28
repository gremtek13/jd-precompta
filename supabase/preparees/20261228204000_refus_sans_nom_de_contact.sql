-- PATIENTSQL-Q2 (A) — LES REFUS DE LA BASE NE NOMMENT PLUS UN CONTACT (la préparée n° 204, `refus_sans_nom_de_contact`).
-- PRÉPARÉE le 28/12/2026, PAS APPLIQUÉE : la réponse du cabinet (PATIENTSQL-Q2 (A), une préparée par famille) l'appelle, son
-- application attend le oui du cabinet sur sa fiche (REFUSSANSCONTACT-migration). Le retour :
-- supabase/preparees/retour/20261228204100_retour_refus_sans_nom_de_contact.sql ; l'essai : supabase/essais/refusSansNomDeContact.sql
-- (réplique seule) ; le module qui nomme le contact à l'écran comme la base : src/lib/contactSansSonNom.ts (le drapeau
-- `REFUS_SANS_NOM_DE_CONTACT_EN_BASE`, baissé jusqu'à l'application), et ceux qui redisent ce refus avant le clic
-- (lib/contacts.ts, lib/fichesLiees.ts) ; le texte confronté à l'export, à l'essai et à l'écran :
-- src/lib/refusSansNomDeContact.test.ts.
--
-- CE QU'ELLE CORRIGE. La famille des contacts de PATIENTSQL-Q2, après celle des fichiers (la n° 141). Relevés sur le catalogue
-- d'une copie de la réplique égale à la production (340) : chaque `raise` de chaque fonction, ses valeurs lues une à une. Deux
-- refus, de deux fonctions, citent un contact : « Le SIRET « … » est déjà celui du contact « <son nom> » : un établissement
-- ne se range qu'une fois par dossier. », dans `enregistrer_contact` et dans `delier_fiche_liee` ; `importer_contacts` relaie
-- le premier (« Ligne N : … ») sans le composer. Aucun autre refus ne cite le nom, le prénom, la dénomination, l'adresse ni
-- l'e-mail d'un contact ou du client d'une facture. Un refus part à l'appelant, et aussi au journal de la base : une ERROR, son
-- message entier, que Supabase garde et que l'outil des journaux relit (`query_logs`). Le contact cité porte un SIRET : une
-- entreprise, mais une entreprise individuelle porte le nom d'une personne (RGPD, art. 5, 1, c, la minimisation).
--
-- CE QU'ELLE POSE, rien d'autre : deux fonctions remplacées, chacune au corps de la production (340) au caractère près, sauf
-- son refus qui nommait le contact :
--   - `enregistrer_contact` (l'enregistrement d'un contact) : supabase/schema/20261214153014_version_lue_des_articles_et_des_contacts.sql, md5 95648535… ;
--   - `delier_fiche_liee` (le déliement d'une fiche, LM3-Q1 (B)) : supabase/schema/20261112140920_fiche_liee_au_dossier_du_client.sql, md5 01d3d80d… ;
-- L'autre contact s'y nomme par son CODE (« C00003 »), que la base pose à sa création et qui ne change plus
-- (`codes_des_clients`, 253 ; `contacts.code_client`, non nul, `^C[0-9]{5}$`), suivi de « (retiré) » quand il l'est, comme
-- hier ; l'onglet des clients montre ce code dans les deux espaces (« Code client », lib/codesDesClients.ts). Le SIRET reste :
-- c'est la saisie de l'appelant. Sans guillemets autour du code. Même code (23505), même place dans l'ordre des refus, la
-- phrase finie comme hier. Les droits d'exécution, `security definer`, le chemin de recherche, le propriétaire et le
-- commentaire de chaque fonction restent (`create or replace`) ; la garde de fin les relit.
--
-- CE QU'ELLE NE CHANGE PAS : aucune table, aucune colonne, aucune donnée, aucune policy, aucun droit, aucun déclencheur ; aucun
-- autre refus ; ce que chaque fonction accepte et écrit est ce qu'elle acceptait et écrivait hier. `importer_contacts` n'est pas
-- remplacée : elle relaie le message d'`enregistrer_contact`, qui suit.
--
-- COMMENT ELLE S'APPLIQUE : PAR L'OUTIL — aucune instruction ne retire rien. Indépendante des autres préparées : aucune ne
-- remplace ces deux fonctions (la 140, la 141 et la 205 comprises) ; au banc, après la 141 dans la chaîne, pour l'ordre seul.
-- VERSION PROVISOIRE : le fichier prendra la version que portera sa ligne d'historique. Le jour du oui, dans le même commit :
-- le drapeau `REFUS_SANS_NOM_DE_CONTACT_EN_BASE` se lève et le fichier entre dans supabase/schema/ ; puis son essai, et les
-- essais qui suivent les mots que la base porte (contacts, importContacts, fichesLieesAuxDossiers) se rejouent, et les trois
-- contrôles de l'export ; `rls.sql` n'est pas touché (aucune policy).
--
-- SON RETOUR rend les deux corps de la production (le nom du contact), par l'outil aussi ; le drapeau se baisse d'abord.

-- ══ 0. La garde de tête ══════════
do $garde$
declare
  v_f text;
begin
  -- Déjà en base : une des deux fonctions porte le corps que cette migration pose.
  if exists (select 1 from (values
    ('enregistrer_contact(uuid, uuid, jsonb)', '873e2d310b172961b5585d8dbe91fa53'),
    ('delier_fiche_liee(uuid, uuid, timestamptz)', '196433f185e5116e0d2541153e8946e1')
  ) as c(f, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('public.' || c.f)) = c.empreinte) then
    raise exception 'La migration refus_sans_nom_de_contact est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  -- La colonne que les refus neufs lisent : le code d'un contact, non nul.
  if not exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.contacts') and a.attname = 'code_client'
                   and a.attnotnull and not a.attisdropped) then
    raise exception 'refus_sans_nom_de_contact : la colonne contacts.code_client manque, ou n''est pas tenue non nulle : relire la base.';
  end if;
  -- Les deux fonctions qu'elle remplace, aux corps que la production porte (REPET-Q2), les retours chariot écartés. Un autre
  -- remplaçant collé avant elle se reprend.
  select string_agg(c.f, ', ' order by c.f) into v_f from (values
    ('enregistrer_contact(uuid, uuid, jsonb)', '9564853592223baf08a7f7040fa050c8'),
    ('delier_fiche_liee(uuid, uuid, timestamptz)', '01d3d80d81fc10daf5587b07d64f317d')
  ) as c(f, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('public.' || c.f)) is distinct from c.empreinte;
  if v_f is not null then
    raise exception 'refus_sans_nom_de_contact : % n''est plus ce que cette migration remplace : relire la migration avant de la coller.', v_f;
  end if;
end
$garde$;

-- ══ 1. L'enregistrement d'un contact : l'autre contact nommé par son code ══════════
-- Le corps de production (95648535…, supabase/schema/20261214153014_version_lue_des_articles_et_des_contacts.sql), son refus du
-- SIRET pris nommé autrement.
create or replace function public.enregistrer_contact(p_dossier_id uuid, p_contact_id uuid, p_contact jsonb)
returns public.contacts
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existant public.contacts;
  v_lien uuid;
  v_client public.dossiers;
  v_autre public.contacts;
  v_ecrit public.contacts;
  v_nom text;
  v_adresse text;
  v_type text;
  v_siren text;
  v_siret text;
  v_adresse_electronique text;
  v_code_service text;
  v_email text;
  v_delai numeric;
  v_observations text;
  v_soins boolean;
  v_somme int;
  v_chiffre int;
  v_cle boolean;
  i int;
begin
  if not public.gere_les_ventes(p_dossier_id) or not exists (select 1 from public.dossiers d where d.id = p_dossier_id) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  -- Deux écritures du même dossier ne se croisent pas : la seconde attend la première, puis voit son SIRET (rang 7).
  perform pg_advisory_xact_lock(hashtextextended('jd.contacts:' || p_dossier_id::text, 0));

  -- 2, 3 et 4. Le contact, dans ce dossier ; retiré, il se reprend avant de se modifier ; effacé, il ne se modifie plus.
  if p_contact_id is not null then
    select * into v_existant from public.contacts c where c.id = p_contact_id and c.dossier_id = p_dossier_id for update;
    if not found then
      raise exception 'Contact introuvable dans ce dossier.' using errcode = 'P0002';
    end if;
    if v_existant.retire_le is not null then
      raise exception 'Ce contact est retiré : le reprendre avant de le modifier.' using errcode = '22023';
    end if;
    if v_existant.efface_le is not null then
      raise exception 'Ce contact est effacé : il ne se modifie plus.' using errcode = '22023';
    end if;
    -- 4 ter. La version lue (VERSART-Q1, préparée 47) : la date de la dernière modification que l'écran a lue (`modifie_le`,
    -- nulle pour un contact jamais modifié), sous la clé `version_lue`. Donnée, elle est celle de la ligne, relue sous le
    -- verrou ci-dessus : sinon une autre écriture est passée depuis la lecture (une modification, une reprise, un déliement), et
    -- l'enregistrement de la fiche entière l'effacerait. Absente, l'enregistrement s'écrit comme hier (un écran qui ne la donne
    -- pas). Une création ne la lit pas : l'import non plus, qui ne crée que des contacts.
    if p_contact ? 'version_lue' then
      if coalesce(jsonb_typeof(p_contact->'version_lue'), 'null') not in ('null', 'string')
         or (jsonb_typeof(p_contact->'version_lue') = 'string' and not pg_input_is_valid(p_contact->>'version_lue', 'timestamptz')) then
        raise exception 'La version lue d''un contact se donne par la date de sa dernière modification.' using errcode = '22023';
      end if;
      if (p_contact->>'version_lue')::timestamptz is distinct from v_existant.modifie_le then
        raise exception 'Ce contact a changé depuis sa lecture : le relire avant de l''enregistrer.' using errcode = '22023';
      end if;
    end if;
  end if;

  -- 4 bis. Le lien au dossier d'un client (LM3, LM-Q3 : son dossier est la source de son identité). Une clé
  -- `dossier_client_id` non nulle LIE la fiche : dans le dossier du cabinet seul (LM1) ; à un autre dossier du même
  -- cabinet ; posé à la création, il ne change plus ici — ni lier une fiche qui ne l'est pas, ni délier (`delier_fiche_liee`
  -- seule, qui recopie l'identité du dossier : LM3-Q1 (B)), ni changer de dossier ; un dossier n'a qu'une fiche, retirées comprises (23505, comme un SIRET). Une fiche liée dont le dossier a
  -- disparu ne se modifie plus : elle se retire et s'efface.
  if coalesce(jsonb_typeof(p_contact->'dossier_client_id'), 'null') <> 'null' then
    if jsonb_typeof(p_contact->'dossier_client_id') <> 'string' or not pg_input_is_valid(p_contact->>'dossier_client_id', 'uuid') then
      raise exception 'Le dossier du client se désigne par son identifiant.' using errcode = '22023';
    end if;
    v_lien := (p_contact->>'dossier_client_id')::uuid;
  end if;
  if v_lien is not null and not public.est_dossier_du_cabinet(p_dossier_id) then
    raise exception 'Une fiche ne se lie au dossier d''un client que dans le dossier du cabinet.' using errcode = '22023';
  end if;
  if p_contact_id is not null and v_lien is distinct from v_existant.dossier_client_id then
    raise exception 'Le lien d''une fiche au dossier de son client se pose à sa création et ne change plus : une autre fiche se crée.'
      using errcode = '22023';
  end if;
  if v_lien is not null then
    select c.* into v_client from public.dossiers c join public.dossiers k on k.id = p_dossier_id
     where c.id = v_lien and c.cabinet_id = k.cabinet_id and c.id <> k.id;
    if not found then
      raise exception 'Le client est un dossier de ce cabinet, autre que le dossier du cabinet.' using errcode = '22023';
    end if;
    select * into v_autre from public.contacts c
     where c.dossier_id = p_dossier_id and c.dossier_client_id = v_lien and c.id is distinct from p_contact_id;
    if found then
      raise exception 'Ce dossier a déjà sa fiche de facturation%.',
        case when v_autre.retire_le is not null then ' (retirée : la reprendre)' else '' end
        using errcode = '23505';
    end if;
  end if;

  if v_lien is null then
    -- 5. Le nom, puis l'adresse. Un champ se lit par son TYPE JSON d'abord : un nombre n'est pas un texte.
    if jsonb_typeof(p_contact->'nom') is distinct from 'string' or btrim(p_contact->>'nom', E' \t\n\r') = '' then
      raise exception 'Le nom du contact est à renseigner.' using errcode = '22023';
    end if;
    v_nom := p_contact->>'nom';
    if char_length(v_nom) > 200 then
      raise exception 'Le nom du contact tient en deux cents caractères au plus.' using errcode = '22023';
    end if;
    if jsonb_typeof(p_contact->'adresse') is distinct from 'string' or btrim(p_contact->>'adresse', E' \t\n\r') = '' then
      raise exception 'L''adresse du contact est à renseigner.' using errcode = '22023';
    end if;
    v_adresse := p_contact->>'adresse';
    if char_length(v_adresse) > 1000 then
      raise exception 'L''adresse du contact tient en mille caractères au plus.' using errcode = '22023';
    end if;

    -- 6. Le type : l'un des quatre de la facture.
    if jsonb_typeof(p_contact->'type_client') is distinct from 'string'
       or p_contact->>'type_client' not in ('assujetti', 'organisme_public', 'non_assujetti', 'etranger') then
      raise exception 'Le type du contact est l''un des quatre de la facture : une entreprise établie en France, un organisme public, un particulier ou un autre non-assujetti, un client établi hors de France.'
        using errcode = '22023';
    end if;
    v_type := p_contact->>'type_client';

    -- 7. Les identifiants, dans l'ordre de la facture : le SIREN, puis le SIRET — aucun pour un client établi hors de France.
    if v_type = 'etranger'
       and (coalesce(jsonb_typeof(p_contact->'siren'), 'null') <> 'null' or coalesce(jsonb_typeof(p_contact->'siret'), 'null') <> 'null') then
      raise exception 'Un client établi hors de France n''a ni SIREN ni SIRET.' using errcode = '22023';
    end if;
    if coalesce(jsonb_typeof(p_contact->'siren'), 'null') <> 'null' then
      if jsonb_typeof(p_contact->'siren') <> 'string' or p_contact->>'siren' !~ '^[0-9]{9}$' then
        raise exception 'Le SIREN du contact s''écrit en neuf chiffres.' using errcode = '22023';
      end if;
      v_siren := p_contact->>'siren';
      -- La clé de Luhn : en partant de la droite, un chiffre sur deux doublé (moins neuf au-delà de neuf) ; la somme est un
      -- multiple de dix.
      v_somme := 0;
      for i in 1 .. 9 loop
        v_chiffre := substr(v_siren, 10 - i, 1)::int;
        if i % 2 = 0 then
          v_chiffre := v_chiffre * 2;
          if v_chiffre > 9 then
            v_chiffre := v_chiffre - 9;
          end if;
        end if;
        v_somme := v_somme + v_chiffre;
      end loop;
      if v_somme % 10 <> 0 then
        raise exception 'Le SIREN du contact ne passe pas sa clé de contrôle.' using errcode = '22023';
      end if;
    end if;
    if coalesce(jsonb_typeof(p_contact->'siret'), 'null') <> 'null' then
      if jsonb_typeof(p_contact->'siret') <> 'string' or p_contact->>'siret' !~ '^[0-9]{14}$' then
        raise exception 'Le SIRET du contact s''écrit en quatorze chiffres.' using errcode = '22023';
      end if;
      v_siret := p_contact->>'siret';
      -- Les établissements de La Poste (SIREN 356000000), trop nombreux pour la clé de Luhn, ont un SIRET dont la somme des
      -- chiffres est un multiple de cinq ; son siège (35600000000048) garde la clé de Luhn (INSEE ; src/lib/factureCii.ts).
      v_somme := 0;
      if left(v_siret, 9) = '356000000' and v_siret <> '35600000000048' then
        for i in 1 .. 14 loop
          v_somme := v_somme + substr(v_siret, i, 1)::int;
        end loop;
        v_cle := v_somme % 5 = 0;
      else
        for i in 1 .. 14 loop
          v_chiffre := substr(v_siret, 15 - i, 1)::int;
          if i % 2 = 0 then
            v_chiffre := v_chiffre * 2;
            if v_chiffre > 9 then
              v_chiffre := v_chiffre - 9;
            end if;
          end if;
          v_somme := v_somme + v_chiffre;
        end loop;
        v_cle := v_somme % 10 = 0;
      end if;
      if not v_cle then
        raise exception 'Le SIRET du contact ne passe pas sa clé de contrôle.' using errcode = '22023';
      end if;
      if v_siren is null then
        raise exception 'Un SIRET se donne avec le SIREN qu''il commence : renseigner aussi le SIREN du contact.' using errcode = '22023';
      end if;
      if left(v_siret, 9) <> v_siren then
        raise exception 'Le SIRET du contact ne commence pas par son SIREN.' using errcode = '22023';
      end if;
      select * into v_autre from public.contacts c
       where c.dossier_id = p_dossier_id and c.siret = v_siret and c.id is distinct from p_contact_id;
      if found then
        -- Ce refus nomme l'autre contact par son code (C00001…, posé par la base à sa création, codes_des_clients), jamais par
        -- son nom (refus_sans_nom_de_contact, la préparée n° 204, PATIENTSQL-Q2) : un refus part aussi au journal de la base, et
        -- le nom d'un client peut être celui d'une personne.
        raise exception 'Le SIRET « % » est déjà celui du contact % : un établissement ne se range qu''une fois par dossier.',
          v_siret,
          v_autre.code_client || case when v_autre.retire_le is not null then ' (retiré)' else '' end
          using errcode = '23505';
      end if;
    end if;
  else
    -- 5 à 7, pour une fiche liée : ni nom, ni adresse, ni type, ni identifiants, ni code service — ils se lisent du
    -- dossier (`identites_des_fiches_liees`). Le type et le SIREN que le dossier donne (ceux que `facturer_honoraires`,
    -- LM7, compose : une entreprise établie en France quand il a un SIRET, sinon un non-assujetti) jugent l'adresse de
    -- facturation électronique au rang 8 ; ils ne s'écrivent pas.
    if exists (select 1 from unnest(array['nom', 'adresse', 'type_client', 'siren', 'siret', 'code_service']) k
                where coalesce(jsonb_typeof(p_contact->k), 'null') <> 'null') then
      raise exception 'Une fiche liée au dossier d''un client ne porte ni nom, ni adresse, ni type, ni SIREN, ni SIRET, ni code service : ils se lisent de son dossier.'
        using errcode = '22023';
    end if;
    v_siren := left(case when v_client.siret ~ '^[0-9]{14}$' then v_client.siret end, 9);
    v_type := case when v_client.siret ~ '^[0-9]{14}$' then 'assujetti' else 'non_assujetti' end;
  end if;

  -- 8. L'adresse de facturation électronique : à une entreprise ou à un organisme public, à la forme de l'annuaire, le
  -- SIREN du contact en tête quand il est donné ; puis le code service, à un organisme public.
  if coalesce(jsonb_typeof(p_contact->'adresse_electronique'), 'null') <> 'null' then
    if v_type not in ('assujetti', 'organisme_public') then
      raise exception 'Une adresse de facturation électronique ne se donne qu''à une entreprise établie en France ou à un organisme public.'
        using errcode = '22023';
    end if;
    if jsonb_typeof(p_contact->'adresse_electronique') <> 'string'
       or p_contact->>'adresse_electronique' !~ '^[0-9]{9}(_[0-9]{14}(_[-_/@a-zA-Z0-9]{1,100})?|_[-_.@a-zA-Z0-9]{1,100})?$' then
      raise exception 'L''adresse de facturation électronique s''écrit SIREN, SIREN_SIRET, SIREN_SIRET_code de routage ou SIREN_suffixe, sans espace ni accent.'
        using errcode = '22023';
    end if;
    v_adresse_electronique := p_contact->>'adresse_electronique';
    if v_siren is not null and left(v_adresse_electronique, 9) <> v_siren then
      raise exception 'L''adresse de facturation électronique du contact ne commence pas par son SIREN.' using errcode = '22023';
    end if;
  end if;
  if coalesce(jsonb_typeof(p_contact->'code_service'), 'null') <> 'null' then
    if v_type <> 'organisme_public' then
      raise exception 'Un code service ne se donne qu''à un organisme public.' using errcode = '22023';
    end if;
    if jsonb_typeof(p_contact->'code_service') <> 'string' or btrim(p_contact->>'code_service', E' \t\n\r') = ''
       or char_length(p_contact->>'code_service') > 100 then
      raise exception 'Le code service est à renseigner en cent caractères au plus.' using errcode = '22023';
    end if;
    v_code_service := p_contact->>'code_service';
  end if;

  -- 9. L'e-mail : une adresse valable au sens du WHATWG, de 254 caractères au plus.
  if coalesce(jsonb_typeof(p_contact->'email'), 'null') <> 'null' then
    if jsonb_typeof(p_contact->'email') <> 'string' or char_length(p_contact->>'email') > 254
       or p_contact->>'email' !~ '^[a-zA-Z0-9.!#$%&''*+/=?^_`{|}~-]+@[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$' then
      raise exception 'L''e-mail du contact n''est pas une adresse valable (par exemple nom@exemple.fr) de 254 caractères au plus.'
        using errcode = '22023';
    end if;
    v_email := p_contact->>'email';
  end if;

  -- 10. Le délai de paiement : un nombre entier de jours, de 0 à 60. Le `case` lit le nombre seulement quand c'en est un
  -- (entre parenthèses : sans elles, plpgsql couperait la condition au premier `then`).
  if coalesce(jsonb_typeof(p_contact->'delai_paiement_jours'), 'null') <> 'null' then
    if (case when jsonb_typeof(p_contact->'delai_paiement_jours') <> 'number' then true
             else (p_contact->>'delai_paiement_jours')::numeric not between 0 and 60
                  or (p_contact->>'delai_paiement_jours')::numeric <> trunc((p_contact->>'delai_paiement_jours')::numeric) end) then
      raise exception 'Le délai de paiement du contact est un nombre entier de jours, de 0 à 60.' using errcode = '22023';
    end if;
    v_delai := (p_contact->>'delai_paiement_jours')::numeric;
  end if;

  -- 11. Les observations : un texte de mille caractères au plus.
  if coalesce(jsonb_typeof(p_contact->'observations'), 'null') <> 'null' then
    if jsonb_typeof(p_contact->'observations') <> 'string' or char_length(p_contact->>'observations') > 1000 then
      raise exception 'Les observations du contact sont un texte de mille caractères au plus.' using errcode = '22023';
    end if;
    v_observations := p_contact->>'observations';
  end if;

  -- 12. La règle des soins (MEG1-Q10, hypothèse ; A4-Q1 à A4-Q3) : un dossier qui dispense des soins exonérés ne range ni
  -- particulier — un non-assujetti sans SIREN —, ni client établi hors de France.
  -- Une fiche liée ne garde aucune identité (LM3) : la règle des soins, qui écarte des patients, n'a rien à y juger.
  select coalesce(d.article_exoneration = 'cgi_261_4_1', false) and v_lien is null into v_soins
    from public.dossiers d where d.id = p_dossier_id;
  if v_soins and v_type = 'non_assujetti' and v_siren is null then
    raise exception 'Un dossier qui dispense des soins exonérés (art. 261, 4, 1° du CGI) ne range pas de particulier dans ses contacts : ce seraient ses patients. Un autre non-assujetti, une association par exemple, s''y range avec son SIREN.'
      using errcode = '22023';
  end if;
  if v_soins and v_type = 'etranger' then
    raise exception 'Un dossier qui dispense des soins exonérés (art. 261, 4, 1° du CGI) ne range pas de client établi hors de France dans ses contacts : il pourrait être un particulier, donc un patient.'
      using errcode = '22023';
  end if;

  -- L'écriture : les colonnes énumérées ; le genre, l'auteur et l'instant posés par la base.
  if p_contact_id is null then
    insert into public.contacts (dossier_id, genre, type_client, nom, adresse, siren, siret, adresse_electronique,
                                 code_service, email, delai_paiement_jours, observations, cree_par, dossier_client_id)
    values (p_dossier_id, 'client', case when v_lien is null then v_type end, v_nom, v_adresse,
            case when v_lien is null then v_siren end, v_siret, v_adresse_electronique,
            v_code_service, v_email, v_delai, v_observations, auth.uid(), v_lien)
    returning * into v_ecrit;
  else
    update public.contacts c
       set type_client = case when v_lien is null then v_type end, nom = v_nom, adresse = v_adresse,
           siren = case when v_lien is null then v_siren end, siret = v_siret,
           adresse_electronique = v_adresse_electronique, code_service = v_code_service, email = v_email,
           delai_paiement_jours = v_delai, observations = v_observations, modifie_par = auth.uid(), modifie_le = now()
     where c.id = p_contact_id
    returning * into v_ecrit;
  end if;
  return v_ecrit;
end
$$;

-- ══ 2. Le déliement d'une fiche : l'autre contact nommé par son code ══════════
-- Le corps de production (01d3d80d…, supabase/schema/20261112140920_fiche_liee_au_dossier_du_client.sql), son refus du SIRET pris
-- nommé autrement.
create or replace function public.delier_fiche_liee(p_dossier_id uuid, p_contact_id uuid, p_modifie_le timestamptz)
returns public.contacts
language plpgsql
security definer
set search_path = public
as $$
declare
  v_fiche public.contacts;
  v_client public.dossiers;
  v_autre public.contacts;
  v_nom text;
  v_siret text;
  v_siren text;
  v_type text;
  v_ecrit public.contacts;
begin
  if not public.admin_du_dossier(p_dossier_id) or not exists (select 1 from public.dossiers d where d.id = p_dossier_id) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('jd.contacts:' || p_dossier_id::text, 0));
  select * into v_fiche from public.contacts c where c.id = p_contact_id and c.dossier_id = p_dossier_id for update;
  if not found then
    raise exception 'Contact introuvable dans ce dossier.' using errcode = 'P0002';
  end if;
  if v_fiche.retire_le is not null then
    raise exception 'Ce contact est retiré : le reprendre avant de le modifier.' using errcode = '22023';
  end if;
  if v_fiche.dossier_client_id is null then
    raise exception 'Cette fiche n''est pas liée au dossier d''un client : rien ne se délie.' using errcode = '22023';
  end if;
  if p_modifie_le is distinct from v_fiche.modifie_le then
    raise exception 'La fiche a changé depuis sa lecture : relire avant de la délier.' using errcode = '22023';
  end if;
  select c.* into v_client from public.dossiers c join public.dossiers k on k.id = p_dossier_id
   where c.id = v_fiche.dossier_client_id and c.cabinet_id = k.cabinet_id and c.id <> k.id;
  if not found then
    raise exception 'Le dossier de ce client n''est plus dans ce cabinet : rien ne se recopie. La fiche se retire ou s''efface.'
      using errcode = '22023';
  end if;
  -- L'identité, composée comme `identites_des_fiches_liees` (et `facturer_honoraires`, LM7).
  v_nom := coalesce(nullif(btrim(v_client.denomination_imprimee), ''), v_client.nom);
  v_siret := case when v_client.siret ~ '^[0-9]{14}$' then v_client.siret end;
  v_siren := left(v_siret, 9);
  v_type := case when v_siret is not null then 'assujetti' else 'non_assujetti' end;
  if v_nom is null or btrim(v_nom, E' \t\n\r') = '' or char_length(v_nom) > 200 then
    raise exception 'Le nom que donne le dossier de ce client est vide ou dépasse deux cents caractères : le corriger dans son identité avant de délier la fiche.'
      using errcode = '22023';
  end if;
  if v_client.adresse is null or btrim(v_client.adresse, E' \t\n\r') = '' or char_length(v_client.adresse) > 1000 then
    raise exception 'Le dossier de ce client n''a pas d''adresse (ou une de plus de mille caractères) : la renseigner dans son identité avant de délier la fiche.'
      using errcode = '22023';
  end if;
  if v_fiche.adresse_electronique is not null
     and (v_siren is null or left(v_fiche.adresse_electronique, 9) <> v_siren) then
    raise exception 'L''adresse de facturation électronique de la fiche ne va plus avec l''identité du dossier (une entreprise, son SIREN en tête) : la corriger ou la retirer avant de délier la fiche.'
      using errcode = '22023';
  end if;
  if v_siret is not null then
    select * into v_autre from public.contacts c
     where c.dossier_id = p_dossier_id and c.siret = v_siret and c.id <> p_contact_id;
    if found then
      -- Ce refus nomme l'autre contact par son code (C00001…, posé par la base à sa création, codes_des_clients), jamais par
      -- son nom (refus_sans_nom_de_contact, la préparée n° 204, PATIENTSQL-Q2) : un refus part aussi au journal de la base, et
      -- le nom d'un client peut être celui d'une personne.
      raise exception 'Le SIRET « % » est déjà celui du contact % : un établissement ne se range qu''une fois par dossier.',
        v_siret,
        v_autre.code_client || case when v_autre.retire_le is not null then ' (retiré)' else '' end
        using errcode = '23505';
    end if;
  end if;
  update public.contacts c
     set dossier_client_id = null, nom = v_nom, adresse = v_client.adresse, type_client = v_type, siren = v_siren,
         siret = v_siret, delie_le = now(), delie_par = auth.uid(), modifie_le = now(), modifie_par = auth.uid()
   where c.id = p_contact_id
  returning * into v_ecrit;
  return v_ecrit;
end
$$;

-- ══ 3. La garde de fin ══════════
do $fin$
declare
  v_f text;
begin
  select string_agg(c.f, ', ' order by c.f) into v_f from (values
    ('enregistrer_contact(uuid, uuid, jsonb)', '873e2d310b172961b5585d8dbe91fa53', true, false),
    ('delier_fiche_liee(uuid, uuid, timestamptz)', '196433f185e5116e0d2541153e8946e1', true, false)
  ) as c(f, empreinte, connecte, anonyme)
  where not exists (select 1 from pg_proc p
                     where p.oid = to_regprocedure('public.' || c.f)
                       and p.prosecdef and p.proconfig @> array['search_path=public']
                       and md5(replace(p.prosrc, chr(13), '')) = c.empreinte)
     or has_function_privilege('authenticated', to_regprocedure('public.' || c.f), 'execute') is distinct from c.connecte
     or has_function_privilege('anon', to_regprocedure('public.' || c.f), 'execute') is distinct from c.anonyme;
  if v_f is not null then
    raise exception 'Garde de fin : % n''est pas ce que la migration refus_sans_nom_de_contact pose.', v_f;
  end if;
end
$fin$;
