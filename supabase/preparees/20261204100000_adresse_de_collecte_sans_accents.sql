-- CODEMAIL — L'ADRESSE DE COLLECTE D'UN DOSSIER NEUF SANS ACCENTS MANGÉS. PRÉPARÉE le 04/12/2026, PAS APPLIQUÉE : elle attend la
-- réponse du cabinet à CODEMAIL-migration (page « Arbitrages du cabinet »). Le récit : HISTORIQUE.md, « 04/12/2026 — CODEMAIL :
-- L'ADRESSE DE COLLECTE SANS ACCENTS MANGÉS (PRÉPARÉE, PAS APPLIQUÉE) » ; l'essai : supabase/essais/adresseDeCollecteSansAccents.sql
-- (EN ATTENTE sans elle) ; le retour : supabase/preparees/retour/20261204100100_retour_adresse_de_collecte_sans_accents.sql.
--
-- LE CAS. Le code de collecte (`dossiers.code_email`, la partie locale de `<code>@<domaine de collecte>`, src/lib/adresseCollecte.ts)
-- est posé par le déclencheur `trg_generate_code_email` (BEFORE INSERT) quand l'insertion ne le donne pas, c'est-à-dire à chaque
-- dossier que le cabinet crée. Sa fonction, `generate_code_email`, née hors migration (supabase/schema/socle/2_objets_sans_migration.sql),
-- remplace tout ce qui n'est pas une lettre ASCII ou un chiffre par un tiret : « Démonstration » devient `d-monstration-…`,
-- « Hélène » `h-l-ne-…`, « Cabinet médical (Lyon) » `cabinet-m-dical-lyon--…`. L'adresse se lit comme une faute de frappe, et un
-- client à qui on la dicte la recopie mal.
--
-- CE QU'ELLE CHANGE : le corps de `generate_code_email`, rien d'autre (même nom, même signature, même langage, même `search_path`,
-- toujours SECURITY INVOKER et volatile ; le déclencheur, la contrainte unique `dossiers_code_email_key` et la colonne inchangés).
-- Le code d'un dossier NEUF se compose ainsi, du nom du dossier :
--   1. `normalize(…, NFC)` : un « é » saisi en deux points de code (e + accent combinant, ce que rendent certains copier-coller
--      depuis macOS) redevient un seul caractère, que la table qui suit reconnaît. La fonction est celle du catalogue (PostgreSQL 13
--      et suivants) et n'exige qu'une base en UTF8, ce que la garde de tête vérifie ;
--   2. les cinq ligatures et lettres doubles du français et de l'allemand, par `replace` : œ → oe, Œ → OE, æ → ae, Æ → AE, ß → ss ;
--   3. une TRANSLITTÉRATION par `translate`, sur une LISTE FERMÉE écrite en clair (soixante lettres latines accentuées, minuscules
--      puis capitales, chacune vers sa lettre sans accent) : celles du français (à â ä ç é è ê ë î ï ô ö ù û ü ÿ), et celles des
--      noms qu'un cabinet français rencontre (espagnol, portugais, polonais, tchèque, turc, roumain, scandinave). Une lettre hors de
--      la liste (un idéogramme, une lettre grecque, un émoji) reste traitée comme hier : un séparateur. Pas d'`unaccent` : l'extension
--      n'est pas installée en production (lu le 04/12/2026, `pg_extension`), et l'installer pour une seule fonction ferait dépendre
--      la création de tout dossier d'un dictionnaire hors de la base ;
--   4. `lower`, puis tout ce qui n'est pas `[a-z0-9]` devient un seul tiret (la règle d'hier) ;
--   5. NOUVEAU : les tirets de tête et de fin retirés (« (Test) » donnait `-test--…`), la base coupée à 48 caractères (puis ses
--      tirets de fin retirés de nouveau) : avec le tiret et les six caractères tirés de l'identifiant, le code tient en 55 caractères,
--      sous les 64 octets qu'une partie locale d'adresse ne doit pas dépasser (RFC 5321, § 4.5.3.1.1) — hier, un nom de plus de 57
--      caractères donnait une adresse que l'on n'avait pas le droit d'écrire. Une base vide (nom vide, ou fait seulement de signes ou
--      d'émojis) devient « dossier », comme un nom nul hier ;
--   6. le suffixe d'hier, inchangé : un tiret et les six premiers caractères de l'identifiant du dossier.
--
-- CE QU'ELLE NE CHANGE PAS : AUCUN CODE EXISTANT. La fonction ne joue qu'à l'insertion, et seulement quand le code est nul ; aucune
-- ligne n'est mise à jour. Une adresse déjà donnée à un client continue de recevoir (`receive-email` cherche le dossier par
-- `code_email` exact, en minuscules). Une restauration qui réinsère un dossier avec son code le garde tel quel. Les codes rendus
-- restent dans la forme que l'écran accepte (`FORME_D_UN_CODE`, src/lib/adresseCollecte.ts : lettres, chiffres, tirets).
--
-- DEUX NOMS, UN MÊME CODE : « Démonstration » et « Demonstration » donnent désormais la même base (hier : `d-monstration` et
-- `demonstration`). Deux dossiers n'ont le même code que si les six premiers caractères de leurs identifiants (tirés au hasard,
-- `gen_random_uuid()`) coïncident aussi, une chance sur 16 777 216 par paire de même base ; la contrainte unique refuse alors
-- l'insertion (23505), rien n'est écrit, et une nouvelle tentative tire un autre identifiant. C'est le comportement d'hier pour
-- deux noms identiques ; l'essai le prouve.
--
-- L'EXPORT, LE JOUR DE L'APPLICATION : le fichier entre dans supabase/schema/ sous la version de sa ligne d'historique, texte
-- inchangé ; la fonction est un objet du SOCLE, dont l'instruction se RE-REND depuis la base (supabase/essais/socle.sql) dans
-- supabase/schema/socle/2_objets_sans_migration.sql — le corps change, sans les fins de ligne Windows d'hier ; puis les trois
-- contrôles de supabase/schema/README.md (dérive, socle, inventaire : l'inventaire ne compte que des objets, il ne bouge pas).
--
-- COMMENT ELLE S'APPLIQUE : aucune instruction de retrait ni de vidage, aucune barre oblique inverse, aucune table créée — PAR
-- L'OUTIL. Indépendante des autres migrations préparées : aucune ne touche `generate_code_email` ni son déclencheur.

-- ══ 0. La garde de tête : le corps remplacé est celui de la production, ou rien ══════════════════════════════════════════════
-- Le corps de production (né hors migration, enregistré avec des fins de ligne Windows, que l'empreinte écarte) : 990ac43e…, celui
-- que le socle porte. Un autre corps (une autre migration passée avant elle, ou celle-ci déjà appliquée) : elle se refuse.
do $garde$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_catalog.pg_proc p
       where p.oid = to_regprocedure('public.generate_code_email()')) is distinct from '990ac43ef6ed06d4516fcb67eecc512d' then
    raise exception 'CODEMAIL : generate_code_email n''est plus celle que cette migration remplace (absente, changée, ou déjà remplacée) : rien n''est changé.';
  end if;
  if (select p.prosecdef::text || ' ' || p.provolatile::text || ' ' || coalesce(array_to_string(p.proconfig, ';'), '-')
        from pg_catalog.pg_proc p where p.oid = to_regprocedure('public.generate_code_email()'))
     is distinct from 'false v search_path=public, pg_temp' then
    raise exception 'CODEMAIL : les attributs de generate_code_email (security definer, volatilité, search_path) ont changé : rien n''est changé.';
  end if;
  if (select string_agg(pg_catalog.pg_get_triggerdef(t.oid), ' ; ') from pg_catalog.pg_trigger t
       where t.tgfoid = to_regprocedure('public.generate_code_email()') and not t.tgisinternal)
     is distinct from 'CREATE TRIGGER trg_generate_code_email BEFORE INSERT ON public.dossiers FOR EACH ROW EXECUTE FUNCTION generate_code_email()' then
    raise exception 'CODEMAIL : le déclencheur trg_generate_code_email n''est plus celui que cette migration suppose : rien n''est changé.';
  end if;
  if pg_catalog.getdatabaseencoding() <> 'UTF8' then
    raise exception 'CODEMAIL : la base n''est pas en UTF8 ; normalize() y refuserait la création de tout dossier : rien n''est changé.';
  end if;
end
$garde$;

-- ══ 1. Le corps ════════════════════════════════════════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.generate_code_email()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_base text;
begin
  if new.code_email is null then
    v_base := normalize(coalesce(new.nom, ''), NFC);
    v_base := replace(replace(replace(replace(replace(v_base, 'œ', 'oe'), 'Œ', 'OE'), 'æ', 'ae'), 'Æ', 'AE'), 'ß', 'ss');
    v_base := translate(v_base,
      'àáâãäåāăąçćčďđèéêëēėęěìíîïīįıñńňòóôõöøōőŕřśšşťţùúûüūůűųýÿžźżÀÁÂÃÄÅĀĂĄÇĆČĎĐÈÉÊËĒĖĘĚÌÍÎÏĪĮİÑŃŇÒÓÔÕÖØŌŐŔŘŚŠŞŤŢÙÚÛÜŪŮŰŲÝŸŽŹŻ',
      'aaaaaaaaacccddeeeeeeeeiiiiiiinnnoooooooorrsssttuuuuuuuuyyzzzAAAAAAAAACCCDDEEEEEEEEIIIIIIINNNOOOOOOOORRSSSTTUUUUUUUUYYZZZ');
    v_base := btrim(regexp_replace(lower(v_base), '[^a-z0-9]+', '-', 'g'), '-');
    v_base := rtrim(left(v_base, 48), '-');
    if v_base = '' then
      v_base := 'dossier';
    end if;
    new.code_email := v_base || '-' || substr(new.id::text, 1, 6);
  end if;
  return new;
end;
$function$;

-- ══ 2. La garde de fin : le corps posé est celui de ce fichier, ses attributs et le déclencheur intacts ═════════════════════
do $fin$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_catalog.pg_proc p
       where p.oid = to_regprocedure('public.generate_code_email()')) is distinct from '047e953c4a32828c8654cc688b2f46eb' then
    raise exception 'CODEMAIL : le corps posé n''est pas celui de la migration.';
  end if;
  if (select p.prosecdef::text || ' ' || p.provolatile::text || ' ' || coalesce(array_to_string(p.proconfig, ';'), '-')
        from pg_catalog.pg_proc p where p.oid = to_regprocedure('public.generate_code_email()'))
     is distinct from 'false v search_path=public, pg_temp' then
    raise exception 'CODEMAIL : les attributs de generate_code_email ne sont plus ceux d''hier.';
  end if;
  if not exists (select 1 from pg_catalog.pg_trigger t where t.tgname = 'trg_generate_code_email'
                  and t.tgrelid = 'public.dossiers'::regclass and t.tgfoid = to_regprocedure('public.generate_code_email()')) then
    raise exception 'CODEMAIL : le déclencheur trg_generate_code_email ne vise plus la fonction.';
  end if;
end
$fin$;
