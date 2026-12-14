-- L'ENREGISTREMENT D'UN ARTICLE OU D'UN CONTACT REFUSÉ QUAND LA FICHE A CHANGÉ DEPUIS SA LECTURE, EN BASE (VERSART-Q1 (A),
-- réponse du cabinet du 14/12/2026 : « la base refuse l'enregistrement quand la fiche a changé depuis sa lecture, et l'écran le
-- dit »). Migration PRÉPARÉE n° 47, pas appliquée : elle ne dépend d'aucune autre préparée, et aucune ne touche ses deux
-- fonctions. Son essai : supabase/essais/versionLueDesArticlesEtDesContacts.sql (sans la migration, sa seule ligne « EN ATTENTE ») ;
-- son retour : supabase/preparees/retour/20261214150100_retour_version_lue_des_articles_et_des_contacts.sql ; son module jumeau, qui redit ses deux refus et
-- porte le drapeau de l'écran (`VERSION_LUE_DES_FICHES_PREVUE`, baissé) : src/lib/versionLueDesFiches.ts, confronté à ce texte
-- par src/lib/versionLueDesFiches.test.ts.
--
-- LE DÉFAUT. `enregistrer_article` et `enregistrer_contact` écrivent la fiche ENTIÈRE que l'écran a remplie depuis sa lecture.
-- Deux personnes qui ouvrent la même fiche (le cabinet et le client « Ventes », ou deux onglets) : la seconde à enregistrer
-- efface en silence ce que la première a changé — le prix, le taux, l'adresse, le SIRET —, sans que rien ne le dise. Le verrou de
-- la ligne (`for update`) ordonne les deux écritures ; il ne dit pas que la seconde a été remplie avant la première.
--
-- CE QU'ELLE POSE : les deux fonctions REMPLACÉES, et rien d'autre. Dans la branche d'une modification, après le verrou de la
-- ligne et les refus d'hier (l'accès, la fiche introuvable, retirée, effacée), une clé neuve de la saisie, `version_lue` : la
-- date de la dernière modification que l'écran a lue (`modifie_le`, nulle pour une fiche jamais modifiée). Donnée, elle se compare
-- à celle de la ligne, en `timestamptz` (une même date sous une autre écriture passe) : différente, le refus 22023
-- « … a changé depuis sa lecture : le relire avant de l'enregistrer. », que l'écran dit et sur lequel il relit la fiche ;
-- illisible (ni une chaîne qui soit une date, ni nulle), un refus 22023 qui le dit. La forme de « La lettre a changé depuis sa
-- lecture » (`enregistrer_lettre_de_mission`, LM4) et de `delier_fiche_liee` (LM3-Q1 (B)), qui comparent déjà `modifie_le`.
-- CE QU'ELLE NE CHANGE PAS : ni table, ni colonne, ni policy, ni droit (`create or replace` garde l'OID, les droits et le
-- commentaire de chaque fonction) ; les autres refus, leur ordre et leurs mots ; `modifie_le = now()` à chaque modification, que
-- la reprise et le déliement posent aussi. Une saisie SANS la clé s'écrit comme hier : l'écran d'aujourd'hui ne la donne pas, et
-- ne la donnera qu'avec le drapeau levé ; une création ne la lit pas, ni `importer_contacts` (des créations, qui refuse déjà
-- toute clé qu'elle ne connaît pas). Exiger la clé de toute modification attend la réponse du cabinet (VERSART-Q2).
--
-- PAR L'OUTIL : le texte ne porte aucun mot qui retire ; ses barres obliques inverses sont celles des corps d'aujourd'hui
-- (`E' \t\n\r'`, une expression rationnelle), aucune n'ouvre un échappement Unicode — l'empreinte de la ligne d'historique le
-- vérifiera.

-- ══ La garde de tête ══
-- Les deux corps qu'elle remplace sont ceux de la production au 14/12/2026 (enregistrer_article : celui de la migration `articles`,
-- 20261014063058 ; enregistrer_contact : celui de `fiche_liee_au_dossier_du_client`, 20261112140920) ; un autre remplaçant collé
-- avant elle se refuse au lieu d'être écrasé, et une seconde application se refuse.
do $garde$
declare
  v_f text;
begin
  if exists (select 1 from pg_proc p
              where p.oid in (to_regprocedure('public.enregistrer_article(uuid, uuid, jsonb)'),
                              to_regprocedure('public.enregistrer_contact(uuid, uuid, jsonb)'))
                and strpos(p.prosrc, 'version_lue') > 0) then
    raise exception 'La migration version_lue_des_articles_et_des_contacts est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  select string_agg(f.nom, ', ') into v_f from (values
    ('public.enregistrer_article(uuid, uuid, jsonb)', '28abb027805d9a4690c60e0bb027344a'),
    ('public.enregistrer_contact(uuid, uuid, jsonb)', '14869272db5d5f6aaf9f51ac289d7140')
  ) as f(nom, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure(f.nom)) is distinct from f.empreinte;
  if v_f is not null then
    raise exception 'La migration version_lue_des_articles_et_des_contacts : une fonction qu''elle remplace n''est plus celle sur laquelle elle a été écrite (%) : relire la migration.', v_f;
  end if;
end
$garde$;

-- ══ 1. L'enregistrement d'un article : la version lue, après « retiré » ══
CREATE OR REPLACE FUNCTION public.enregistrer_article(p_dossier_id uuid, p_article_id uuid, p_article jsonb)
 RETURNS articles
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_existant public.articles;
  v_autre public.articles;
  v_ecrit public.articles;
  v_reference text;
  v_designation text;
  v_description text;
  v_unite text;
  v_prix numeric;
  v_taux numeric;
  v_nature text;
begin
  if not public.gere_les_ventes(p_dossier_id) or not exists (select 1 from public.dossiers d where d.id = p_dossier_id) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  -- 2 et 3. (Le rang 1, l'accès, ci-dessus : avant de rien lire.)
  if p_article_id is not null then
    select * into v_existant from public.articles a where a.id = p_article_id and a.dossier_id = p_dossier_id for update;
    if not found then
      raise exception 'Article introuvable dans ce dossier.' using errcode = 'P0002';
    end if;
    if v_existant.retire_le is not null then
      raise exception 'Cet article est retiré : le reprendre avant de le modifier.' using errcode = '22023';
    end if;
    -- 3 bis. La version lue (VERSART-Q1, préparée 47) : la date de la dernière modification que l'écran a lue (`modifie_le`,
    -- nulle pour un article jamais modifié), sous la clé `version_lue`. Donnée, elle est celle de la ligne, relue sous le
    -- verrou ci-dessus : sinon une autre écriture est passée depuis la lecture, et l'enregistrement de la fiche entière l'effacerait.
    -- Absente, l'enregistrement s'écrit comme hier (un écran qui ne la donne pas). Une création ne la lit pas.
    if p_article ? 'version_lue' then
      if coalesce(jsonb_typeof(p_article->'version_lue'), 'null') not in ('null', 'string')
         or (jsonb_typeof(p_article->'version_lue') = 'string' and not pg_input_is_valid(p_article->>'version_lue', 'timestamptz')) then
        raise exception 'La version lue d''un article se donne par la date de sa dernière modification.' using errcode = '22023';
      end if;
      if (p_article->>'version_lue')::timestamptz is distinct from v_existant.modifie_le then
        raise exception 'Cet article a changé depuis sa lecture : le relire avant de l''enregistrer.' using errcode = '22023';
      end if;
    end if;
  end if;

  -- 4. La désignation, puis la description. Un champ se lit par son TYPE JSON d'abord : un nombre n'est pas un texte.
  if jsonb_typeof(p_article->'designation') is distinct from 'string'
     or btrim(p_article->>'designation', E' \t\n\r') = '' then
    raise exception 'La désignation de l''article est à renseigner.' using errcode = '22023';
  end if;
  v_designation := p_article->>'designation';
  if char_length(v_designation) > 1000 then
    raise exception 'La désignation de l''article tient en mille caractères au plus.' using errcode = '22023';
  end if;
  if coalesce(jsonb_typeof(p_article->'description'), 'null') <> 'null' then
    if jsonb_typeof(p_article->'description') <> 'string' or char_length(p_article->>'description') > 4000 then
      raise exception 'La description de l''article est un texte de quatre mille caractères au plus.' using errcode = '22023';
    end if;
    v_description := p_article->>'description';
  end if;

  -- 5. La référence : sa forme, puis son unicité dans le dossier — l'article qui la porte nommé par sa désignation
  -- (quatre-vingts caractères au plus), et dit retiré s'il l'est.
  if coalesce(jsonb_typeof(p_article->'reference'), 'null') <> 'null' then
    if jsonb_typeof(p_article->'reference') <> 'string'
       or char_length(p_article->>'reference') not between 1 and 100
       or btrim(p_article->>'reference', E' \t\n\r') <> p_article->>'reference' then
      raise exception 'La référence de l''article tient en un à cent caractères, sans blanc au début ni à la fin.'
        using errcode = '22023';
    end if;
    v_reference := p_article->>'reference';
    select * into v_autre from public.articles a
     where a.dossier_id = p_dossier_id and a.reference = v_reference and a.id is distinct from p_article_id;
    if found then
      raise exception 'La référence « % » est déjà celle de l''article « % »% : une référence ne sert qu''une fois par dossier.',
        v_reference,
        case when char_length(v_autre.designation) > 80 then left(v_autre.designation, 79) || '…' else v_autre.designation end,
        case when v_autre.retire_le is not null then ' (retiré)' else '' end
        using errcode = '23505';
    end if;
  end if;

  -- 6. L'unité, de la liste fermée ; absente, l'unité générique.
  if coalesce(jsonb_typeof(p_article->'unite'), 'null') = 'null' then
    v_unite := 'C62';
  elsif jsonb_typeof(p_article->'unite') <> 'string'
        or p_article->>'unite' not in ('C62', 'H87', 'HUR', 'DAY', 'WEE', 'MON', 'ANN', 'KGM', 'MTR', 'MTK', 'LTR', 'KMT', 'LS') then
    raise exception 'L''unité de l''article n''est pas de la liste des unités admises.' using errcode = '22023';
  else
    v_unite := p_article->>'unite';
  end if;

  -- 7. Le prix unitaire hors taxes : un nombre, positif ou nul, à six décimales au plus, sous dix milliards d'euros.
  if jsonb_typeof(p_article->'prix_unitaire_ht') is distinct from 'number' then
    raise exception 'Le prix unitaire hors taxes de l''article est à renseigner.' using errcode = '22023';
  end if;
  v_prix := (p_article->>'prix_unitaire_ht')::numeric;
  if v_prix < 0 or v_prix <> round(v_prix, 6) or v_prix >= 10000000000 then
    raise exception 'Le prix unitaire hors taxes de l''article est positif ou nul, à six décimales au plus, sous dix milliards d''euros.'
      using errcode = '22023';
  end if;

  -- 8. Le taux : un nombre, que la DGFiP admet (G1.24).
  if jsonb_typeof(p_article->'taux_tva') is distinct from 'number' then
    raise exception 'Le taux de TVA de l''article est à renseigner.' using errcode = '22023';
  end if;
  v_taux := (p_article->>'taux_tva')::numeric;
  if v_taux not in (0, 0.9, 1.05, 1.75, 2.1, 5.5, 7, 8.5, 9.2, 9.6, 10, 13, 19.6, 20, 20.6) then
    raise exception 'Le taux de % %% n''est pas un taux de TVA admis.', replace(trim_scale(v_taux)::text, '.', ',')
      using errcode = '22023';
  end if;

  -- 9. La nature.
  if jsonb_typeof(p_article->'nature') is distinct from 'string' or p_article->>'nature' not in ('biens', 'services') then
    raise exception 'La nature de l''article est « biens » ou « services ».' using errcode = '22023';
  end if;
  v_nature := p_article->>'nature';

  -- L'écriture : les colonnes énumérées ; l'auteur et l'instant posés par la base. La référence prise entre-temps par une
  -- autre session se dit comme le rang 5.
  begin
    if p_article_id is null then
      insert into public.articles (dossier_id, reference, designation, description, unite, prix_unitaire_ht, taux_tva, nature,
                                   cree_par)
      values (p_dossier_id, v_reference, v_designation, v_description, v_unite, v_prix, v_taux, v_nature, auth.uid())
      returning * into v_ecrit;
    else
      update public.articles a
         set reference = v_reference, designation = v_designation, description = v_description, unite = v_unite,
             prix_unitaire_ht = v_prix, taux_tva = v_taux, nature = v_nature, modifie_par = auth.uid(), modifie_le = now()
       where a.id = p_article_id
      returning * into v_ecrit;
    end if;
  exception when unique_violation then
    select * into v_autre from public.articles a
     where a.dossier_id = p_dossier_id and a.reference = v_reference and a.id is distinct from p_article_id;
    if not found then
      raise;
    end if;
    raise exception 'La référence « % » est déjà celle de l''article « % »% : une référence ne sert qu''une fois par dossier.',
      v_reference,
      case when char_length(v_autre.designation) > 80 then left(v_autre.designation, 79) || '…' else v_autre.designation end,
      case when v_autre.retire_le is not null then ' (retiré)' else '' end
      using errcode = '23505';
  end;
  return v_ecrit;
end
$function$;

-- ══ 2. L'enregistrement d'un contact : la version lue, après « effacé » ══
CREATE OR REPLACE FUNCTION public.enregistrer_contact(p_dossier_id uuid, p_contact_id uuid, p_contact jsonb)
 RETURNS contacts
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
        raise exception 'Le SIRET « % » est déjà celui du contact « % »% : un établissement ne se range qu''une fois par dossier.',
          v_siret,
          case when char_length(v_autre.nom) > 80 then left(v_autre.nom, 79) || '…' else v_autre.nom end,
          case when v_autre.retire_le is not null then ' (retiré)' else '' end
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
$function$;

-- ══ La garde de fin ══
do $fin$
begin
  if (select string_agg(md5(replace(p.prosrc, chr(13), '')) || '|' || p.prosecdef::text || '|' || array_to_string(p.proconfig, ',')
                        || '|' || has_function_privilege('anon', p.oid, 'execute')::text
                        || '|' || has_function_privilege('authenticated', p.oid, 'execute')::text, ',' order by p.proname)
        from pg_proc p
       where p.oid in ('public.enregistrer_article(uuid, uuid, jsonb)'::regprocedure, 'public.enregistrer_contact(uuid, uuid, jsonb)'::regprocedure))
     is distinct from '03e8169fd47c17b11ba0141f876afd77|true|search_path=public|false|true,9564853592223baf08a7f7040fa050c8|true|search_path=public|false|true' then
    raise exception 'Garde de fin : la migration version_lue_des_articles_et_des_contacts n''est pas en place comme écrite.';
  end if;
end
$fin$;
