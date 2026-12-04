-- L'ADRESSE DE COLLECTE D'UN DOSSIER NEUF SANS ACCENTS MANGÉS (CODEMAIL ; la migration `adresse_de_collecte_sans_accents`, préparée
-- et en production le 04/12/2026, par l'outil : supabase/schema/20261204111313_adresse_de_collecte_sans_accents.sql). Le récit :
-- HISTORIQUE.md, « 04/12/2026 — CODEMAIL : L'ADRESSE DE COLLECTE SANS ACCENTS MANGÉS (PRÉPARÉE, PAS APPLIQUÉE) », « 04/12/2026 —
-- ACCES1 ET CODEMAIL EN PRODUCTION (292, 293) ». À rejouer après toute migration qui touche `dossiers`, ses
-- déclencheurs ou `generate_code_email`. SANS LA MIGRATION (le corps d'hier en place), il se dit EN ATTENTE.
--
-- Ce qui se prouve ici, et ne se relit pas : le code que la base pose à l'insertion d'un dossier sans code, pour des noms accentués
-- (français et au-delà), des ligatures, un accent saisi en deux points de code, des apostrophes, des espaces, des émojis, un nom vide
-- ou fait de blancs, un nom trop long pour une adresse ; un code donné par l'insertion (la restauration) gardé tel quel ; un nom
-- ASCII codé comme hier ; un nom changé après coup qui ne change pas le code (le déclencheur ne joue qu'à l'insertion) ; et deux noms
-- qui donnent le même code, refusés par la contrainte unique (23505), rien d'écrit.
--
-- Des dossiers jetables du cabinet du dossier `test` (préfixe `c0de5a00-0000-4000-8000`), posés par le propriétaire hors de la RLS :
-- l'essai éprouve un déclencheur, pas une policy. Chaque étape se joue dans sa sous-transaction et s'y ANNULE (`ANNULATION_ETAPE`) ; le
-- jeu s'annule à la fin (`ANNULATION_ESSAI_GLOBALE`), et « rien n'est resté » le relit. Les verdicts voyagent dans un réglage LOCAL à
-- la transaction (`essai.adresse_de_collecte`) : le fichier se joue d'un seul appel, ne crée ni table ni fonction, ne contient aucune
-- instruction de suppression, ne met jamais à jour sans `where`, et ne rend rien qui dépende d'une ligne hors de ses dossiers. Hors de
-- l'outil d'exécution, il se joue en UNE transaction (`psql -1`). Aucun échappement : l'accent combinant s'écrit `chr(769)`.
do $essai$
declare
  d1 constant text := 'c0de5a00-0000-4000-8000-0000000000a1';
  d2 constant text := 'c0de5a00-0000-4000-8000-0000000000a2';
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  -- La migration se reconnaît à sa translittération, pas à l'empreinte de son corps : un corps qui en dériverait (une mutation, une
  -- reprise) se juge ici au lieu de se dire EN ATTENTE.
  appliquee constant boolean := (select position('translate(' in p.prosrc) > 0 from pg_catalog.pg_proc p
                                  where p.oid = to_regprocedure('public.generate_code_email()'));
  e record; v_code text; v_msg text;
  verdicts jsonb := '[]'::jsonb;
begin
  if not appliquee then
    perform set_config('essai.adresse_de_collecte', jsonb_build_array(jsonb_build_object('rang', 0,
      'etape', '0. EN ATTENTE de la migration adresse_de_collecte_sans_accents (CODEMAIL)', 'ok', true,
      'observe', 'absente : un dossier neuf reçoit encore un code aux accents remplacés par des tirets ; l''essai se joue dès qu''elle y est'))::text, true);
    return;
  end if;
  if cabinet is null then
    raise exception 'Le dossier test est introuvable : l''essai ne prouverait rien.';
  end if;

  begin
    -- Chaque étape : un nom inséré sans code (ou avec le code de `donne`), le code attendu, et, pour la collision, un second nom.
    for e in
      select * from (values
        (1, '1. « Démonstration » : les accents translittérés, plus de tiret à leur place', 'Démonstration', null::text, null::text, 'demonstration-c0de5a'),
        (2, '2. « Hélène Côté » : un prénom et un nom', 'Hélène Côté', null, null, 'helene-cote-c0de5a'),
        (3, '3. une apostrophe, une ligature, des parenthèses : aucun tiret de fin doublé', 'Cabinet médical de l''Œuvre (Lyon)', null, null, 'cabinet-medical-de-l-oeuvre-lyon-c0de5a'),
        (4, '4. un accent saisi en deux points de code (e puis l''accent combinant), ramené par NFC', 'He' || chr(769) || 'le' || chr(768) || 'ne', null, null, 'helene-c0de5a'),
        (5, '5. ß, æ, ç, ñ, ø, ł hors liste : ss, ae, c, n, o, et un séparateur', 'Straße Æsir Façade Niño Ørsted Łódź', null, null, 'strasse-aesir-facade-nino-orsted-odz-c0de5a'),
        (6, '6. des émojis au milieu : un séparateur, comme hier', 'Soins 🩺 à domicile ✨', null, null, 'soins-a-domicile-c0de5a'),
        (7, '7. un nom fait d''émojis seuls : « dossier »', '🩺✨', null, null, 'dossier-c0de5a'),
        (8, '8. un nom vide : « dossier »', '', null, null, 'dossier-c0de5a'),
        (9, '9. un nom fait de blancs et de signes : « dossier »', '   ...  ', null, null, 'dossier-c0de5a'),
        (10, '10. un nom de 80 caractères : la base coupée à 48, sans tiret de fin, le code sous 64 octets',
             'Société civile de moyens des infirmières et infirmiers du quartier Saint-Éloi', null, null,
             'societe-civile-de-moyens-des-infirmieres-et-infi-c0de5a'),
        (15, '15. la coupure à 48 tombe sur un tiret : il part avec elle', repeat('a', 47) || ' suite', null, null, repeat('a', 47) || '-c0de5a'),
        (16, '16. un nom qui commence par un signe (des guillemets) : aucun tiret de tête ; œ minuscule en oe', '« Les Tilleuls » sœurs', null, null, 'les-tilleuls-soeurs-c0de5a'),
        (11, '11. un nom ASCII : le code d''hier, à l''identique', 'Test 2026', null, null, 'test-2026-c0de5a'),
        (12, '12. un code donné par l''insertion (la restauration) : gardé tel quel', 'Démonstration', 'd-monstration-c0de5a', null, 'd-monstration-c0de5a'),
        (13, '13. le nom changé après coup : le code ne bouge pas (le déclencheur ne joue qu''à l''insertion)', 'Démonstration', null, 'Démonstration renommée', 'demonstration-c0de5a'),
        (14, '14. deux noms, un même code (« Démonstration » puis « Demonstration », mêmes six premiers caractères) : refusé, 23505',
             'Démonstration', null, 'COLLISION:Demonstration', '23505 duplicate key value violates unique constraint "dossiers_code_email_key"%')
      ) as t(rang, etape, nom, donne, ensuite, attendu)
      order by rang
    loop
      v_code := 'OK';
      v_msg := null;
      begin
        begin
          insert into dossiers (id, nom, cabinet_id, code_email) values (d1::uuid, e.nom, cabinet, e.donne);
          if e.ensuite like 'COLLISION:%' then
            insert into dossiers (id, nom, cabinet_id) values (d2::uuid, substr(e.ensuite, 11), cabinet);
          elsif e.ensuite is not null then
            update dossiers set nom = e.ensuite where id = d1::uuid;
          end if;
          select code_email into v_msg from dossiers where id = d1::uuid;
        exception when others then
          v_code := 'REFUS';
          v_msg := sqlstate || ' ' || sqlerrm;
        end;
        raise exception 'ANNULATION_ETAPE';
      exception when others then
        if sqlerrm <> 'ANNULATION_ETAPE' then
          v_code := 'ESSAI';
          v_msg := sqlstate || ' ' || sqlerrm;
        end if;
      end;
      verdicts := verdicts || jsonb_build_object('rang', e.rang, 'etape', e.etape,
        'ok', case when e.attendu like '23505%' then v_code = 'REFUS' and v_msg like e.attendu
                   else v_code = 'OK' and v_msg = e.attendu and v_msg ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and octet_length(v_msg) <= 64 end,
        'observe', v_code || ' ' || coalesce(v_msg, '-'));
    end loop;
    raise exception 'ANNULATION_ESSAI_GLOBALE';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI_GLOBALE' then
      raise;
    end if;
  end;

  verdicts := verdicts || jsonb_build_object('rang', 99, 'etape', '99. rien n''est resté : ni l''un ni l''autre des dossiers jetables',
    'ok', not exists (select 1 from dossiers where id in (d1::uuid, d2::uuid)), 'observe', 'relu');
  perform set_config('essai.adresse_de_collecte', verdicts::text, true);
end
$essai$;

select v.rang, v.etape, v.ok, v.observe
from jsonb_to_recordset(current_setting('essai.adresse_de_collecte')::jsonb) as v(rang integer, etape text, ok boolean, observe text)
order by v.rang;
