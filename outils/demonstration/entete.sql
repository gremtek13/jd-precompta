-- LE DOSSIER DE DÉMONSTRATION « @@NOM@@ » — un script à COLLER dans l'éditeur SQL de Supabase (projet jd-precompta).
--
-- Un praticien de santé FICTIF, BNC en trésorerie, exonéré de TVA, ventes par les factures : son année 2025 tenue puis VALIDÉE,
-- son année 2026 tenue jusqu'au 30 novembre. Tout est fictif : les fournisseurs sont inventés, aucun patient n'est nommé (une
-- facture dit « Particulier », les soins de l'assurance maladie ne sont que des agrégats par journée).
--
-- AVANT DE COLLER : remplacer, à la ligne « PARAMÈTRE » ci-dessous, le texte entre apostrophes par l'adresse électronique du
-- CHEF du cabinet qui recevra le dossier (celle de sa connexion). Le dossier entre dans SON cabinet, et tout s'écrit sous son
-- nom, par les fonctions de l'application, comme s'il avait fait chaque geste à l'écran.
--
-- Le script se refuse, sans rien écrire : si l'adresse n'est pas remplacée, ou n'est celle d'aucun chef de cabinet ; si le
-- dossier de démonstration existe déjà ; si les catégories communes ou la nature « matériel » de la base ne sont pas celles
-- qu'il attend. Il s'écrit en UNE transaction : un refus en cours de route n'écrit rien. Durée attendue : moins d'une minute.
--
-- Pour le RETIRER : dans l'application, connecté comme SUPER-ADMINISTRATEUR, onglet « Informations » du dossier, carte « Zone
-- dangereuse », « Supprimer ce dossier définitivement » (son exercice 2025 est validé : la suppression du dossier est l'une des
-- deux sorties que la base admet ; et le paquet d'archive de 2025 ne se télécharge pas, aucune pièce n'ayant de fichier, si bien
-- que la base ne laisse partir le dossier que sous le super-administrateur). Rien d'autre n'est touché : ni le cabinet, ni les
-- catégories communes, ni un autre dossier.
--
-- Généré par outils/demonstration/script.mts (mode d'emploi : outils/demonstration/README.md) ; ne pas le modifier à la main,
-- sauf la ligne du paramètre. Les identifiants « dddddddd-… » sont des JETONS : le script les remplace, en jouant chaque geste,
-- par les identifiants que la base aura tirés.

begin;

-- PARAMÈTRE : l'adresse du chef du cabinet.
select set_config('demo.adresse_du_chef', 'ADRESSE DU CHEF DU CABINET', true);

do $demo$
declare v_chefs uuid[]; v_nature uuid; v_communes integer;
begin
  if current_setting('demo.adresse_du_chef') = 'ADRESSE DU CHEF DU CABINET' then
    raise exception 'Démonstration : écrivez d''abord, à la ligne PARAMÈTRE, l''adresse du chef du cabinet.';
  end if;
  select array_agg(a.user_id) into v_chefs from cabinet_admins a join auth.users u on u.id = a.user_id
   where lower(u.email) = lower(trim(current_setting('demo.adresse_du_chef'))) and a.role = 'comptable_en_chef';
  if coalesce(array_length(v_chefs, 1), 0) <> 1 then
    raise exception 'Démonstration : l''adresse « % » n''est celle d''aucun chef de cabinet (ou de plusieurs).', current_setting('demo.adresse_du_chef');
  end if;
  if exists (select 1 from dossiers where id = '@@DOSSIER@@')
     or exists (select 1 from dossiers d join cabinet_admins a on a.cabinet_id = d.cabinet_id where a.user_id = v_chefs[1] and d.nom = '@@NOM@@') then
    raise exception 'Démonstration : le dossier « @@NOM@@ » existe déjà ; supprimez-le depuis l''application avant de le recréer.';
  end if;
  select count(*) into v_communes from (values @@COMMUNES@@) as v(id, code, compte)
    join categories c on c.id = v.id::uuid and c.dossier_id is null and c.code = v.code and c.compte_comptable = v.compte;
  if v_communes <> @@NB_COMMUNES@@ then
    raise exception 'Démonstration : les catégories communes de la base ne sont pas celles qu''attend le script (% sur @@NB_COMMUNES@@).', v_communes;
  end if;
  select id into v_nature from natures_immobilisation where dossier_id is null and compte_immobilisation = '@@NATURE@@' order by id limit 1;
  if v_nature is null then raise exception 'Démonstration : aucune nature d''immobilisation commune au compte @@NATURE@@.'; end if;
  -- Le chef du cabinet, comme le jeton de sa session le dirait : le rôle `authenticated` ne se prend qu'en jouant un geste.
  perform set_config('request.jwt.claims', json_build_object('sub', v_chefs[1], 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('request.jwt.claim.sub', v_chefs[1]::text, true);
  perform set_config('demo.role_d_origine', current_user, true);
  perform set_config('demo.differees', (@@DIFFEREES@@), true);
  perform set_config('demo.chef', v_chefs[1]::text, true);
  perform set_config('demo.nature', v_nature::text, true);
end $demo$;

-- Les fonctions du script, le temps de la session : la table des jetons, leur remplacement, la reconnaissance des lignes
-- nouvelles, et le geste joué sous le chef du cabinet.
@@FONCTIONS@@

insert into pg_temp.demo_ids (jeton, reel) values ('@@J_CHEF@@', current_setting('demo.chef')), ('@@J_NATURE@@', current_setting('demo.nature'))
  on conflict (jeton) do update set reel = excluded.reel;
