# Export du schéma — à relire, jamais à croire sur parole

Les migrations du projet Supabase `mztayrhfgtsfjqighlue`, une par fichier, dans l'ordre de leur
application. Ce sont les instructions exactes telles que la base les a enregistrées — pas une
reconstitution, pas un `pg_dump` réarrangé.

## Pourquoi ce dossier existe

Le plan de reprise (`PLAN_DE_REPRISE.md`) nommait sa propre faiblesse principale : le schéma ne
vivait que dans l'historique des migrations du projet Supabase, qui disparaît avec lui. Sur une base
entièrement neuve, il n'y avait donc rien à appliquer — on aurait eu les données sans la forme pour
les recevoir. C'est cette faiblesse-là que ce dossier ferme.

## Ce que ce dossier N'EST PAS

**La source de vérité reste la base.** Les migrations continuent de s'appliquer par l'outil MCP
Supabase (`apply_migration`), jamais depuis ces fichiers, et il n'y a pas de Supabase CLI dans ce
dépôt. Un fichier ajouté ici n'applique rien ; une migration appliquée là-bas n'apparaît pas ici
toute seule.

Un export qui dérive en silence serait pire que pas d'export : on croirait pouvoir reconstruire, et
on découvrirait le trou le jour où il coûte le plus cher. D'où le contrôle ci-dessous.

## Vérifier qu'il n'a pas dérivé, et le régénérer

Le contrôle tient en une requête. Elle rend une ligne par migration, empreinte et nom :

```sql
select md5(rtrim(replace(array_to_string(statements, E'\n'), E'\r\n', E'\n'), E'\n') || E'\n') || '  ' || version || '_' || name
from supabase_migrations.schema_migrations order by version;
```

Et la même empreinte, côté dépôt :

```bash
cd supabase/schema
for f in *.sql; do printf '%s  %s\n' "$(md5sum "$f" | cut -c1-32)" "${f%.sql}"; done | sort -k2
```

Les deux listes doivent coïncider exactement — même nombre de lignes, mêmes empreintes. Le `rtrim`
puis le `\n` ajouté d'un côté, la convention « un fichier texte se termine par exactement un saut de
ligne » de l'autre : les deux se comparent sur le contenu, pas sur un espace de fin.

**Et une seule conversion, les fins de ligne `\r\n` ramenées à `\n`, côté base.** Une migration que le
cabinet colle dans l'éditeur SQL de Supabase (quand `apply_migration` attend une confirmation qui
n'arrive pas) peut y arriver avec des fins de ligne `\r\n` : c'est ce qui s'est passé le 06/10/2026
pour `compte_de_bilan_du_releve`, dont le texte enregistré ne diffère du fichier que par là — vérifié
ligne à ligne, 235 lignes —, puis pour `liquidation_de_la_tva` (621 lignes, même empreinte une fois les
fins de ligne ramenées à `\n`). L'historique garde ce qui s'est réellement exécuté, et le fichier du dépôt
reste en `\n` : un retour chariot dans un fichier du dépôt ne survivrait pas au premier éditeur (la
même règle que pour le corps de `generate_code_email` dans le socle). Les 84 migrations d'avant n'en
contiennent aucun : la conversion ne change pas leur empreinte (`168bbdce…` avec et sans elle).

### Le raccourci : UNE valeur à comparer plutôt que cinquante-six

Comparer 56 lignes à l'œil est exactement le genre de vérification qu'on finit par survoler — et une
vérification survolée vaut zéro. L'empreinte AGRÉGÉE rend un seul nombre de chaque côté :

```sql
select count(*) as migrations,
       md5(string_agg(md5(rtrim(replace(array_to_string(statements, E'\n'), E'\r\n', E'\n'), E'\n') || E'\n')
                      || '  ' || version || '_' || name, E'\n' order by version)) as empreinte_globale
from supabase_migrations.schema_migrations;
```

```bash
cd supabase/schema
for f in $(ls *.sql | sort); do printf '%s  %s\n' "$(md5sum "$f" | cut -c1-32)" "${f%.sql}"; done \
  | head -c -1 | md5sum | cut -c1-32
```

**Le `head -c -1` n'est pas un détail, c'est LE piège de ce raccourci** : `string_agg` joint sans
saut de ligne final, la boucle shell en pose un. Sans lui les deux empreintes diffèrent toujours, et
on conclut à une dérive qui n'existe pas — ce qui est la pire issue possible pour un contrôle, parce
qu'on cesse alors de le croire. Vérifié en s'y faisant prendre.

**Une seule forme sert dans tout ce fichier, celle-ci** : l'agrégat de la requête ci-dessus (`string_agg(… order by version)`,
sans saut de ligne final) et la boucle shell qui en retire le saut de ligne final par `head -c -1`, sur les fichiers triés par nom. C'est celle des valeurs relevées en
production et sur les répliques (170 à 297 fichiers). La forme voisine — la même boucle de lignes passée telle quelle à
`md5sum`, ou `md5(string_agg(…) || E'\n')` côté base — est tout aussi cohérente d'un côté à l'autre, et rend une AUTRE valeur
(`e0bc3dfdf2af339129674a79a776c38e` à 269 fichiers, `98e4daae449cf2bb8deb557d3eeebd1d` à 272) : aucun paragraphe ne l'emploie, et
une valeur de cette forme ne se compare jamais à celles d'ici.

Les deux empreintes égales ⇒ aucune dérive, et on n'a lu que deux chaînes. Elles diffèrent ⇒ on
déroule la comparaison ligne à ligne ci-dessus pour savoir LAQUELLE a bougé.

Pour régénérer un fichier absent ou divergent, lire son SQL et le réécrire tel quel :

```sql
select replace(array_to_string(statements, E'\n'), E'\r\n', E'\n')
from supabase_migrations.schema_migrations where version = '<version>';
```

**Vérifié par empreinte le 10/10/2026**, après `plan_comptable_des_dossiers` (ligne 43, étape PC1 ; 20 648 caractères,
empreinte `698beb34b2890f235bd801a004c86811`, le fichier égal au texte enregistré) : 110 fichiers, 110 migrations,
empreinte globale `18219c5557253791c0d31ee653f74d98` des deux côtés, aucune divergence — la base en porte alors 112 :
`pieces_hors_de_france` (ligne 28.5, étape e2) et `banque_du_client` (espace client, étape P7), appliquées par d'autres
étapes dont les fichiers voyagent avec leurs correctifs, sont écartées de la requête (`where version not in
('20261010081009', '20261010095439')`) le temps que ces fichiers rejoignent l'export ; leurs textes enregistrés sont
ceux de ces fichiers (empreintes `5f81e12e…` et `43acdab7…`). Plus tôt le même jour : 109 fichiers, 109 migrations, empreinte globale
`bca0367fd76a0f479274a8abddf7d2c9` des deux côtés, aucune divergence — rejoué après
`retrait_du_paiement_personnel` (ligne 26.6), la dernière, collée par le cabinet dans l'éditeur SQL (elle supprime des
lignes dans le corps de sa fonction) : son texte enregistré porte des fins de ligne `\r\n`, et le fichier, tiré de la
base par la requête ci-dessus, en est la conversion en `\n` (4 126 caractères, empreinte
`87853d28976cd18fc204efb4bd159f04` avec le saut de ligne final). Le 09/10/2026 : 108, `a1a29e2f0b4c5bdef3edbdec4044b0cb`,
après `droits_des_acces_clients` (espace client, étape P1 ; 9 081 caractères, empreinte `301dc1bc6629996749d8da55f3614a52`,
le fichier égal au texte enregistré), la dernière, qui suit `notes_internes_du_cabinet` (P0) et les cinq migrations du
jour (`identite_des_factures_recues`, `paiement_personnel_des_cotisations`, `revision_des_soldes`,
`compte_amortissement_meme_ventilation`, `commentaire_compte_notes_de_frais_pcg_2026`) ; toutes dans l'export.

**Rejoué le 10/10/2026 après `pieces_hors_de_france`** (ligne 28.5, étape e2, version `20261010081009`) :
108 fichiers dans l'export de cette étape, empreinte `04b98b1aff5dbefc07aea42074727fe8`, égale à celle
des migrations de la production privée de `droits_des_acces_clients` (`20261009224031`) et de
`retrait_du_paiement_personnel` (`20261010071154`) — deux migrations d'autres chantiers, appliquées la
veille au soir et le matin même, que leurs auteurs ajoutent à l'export ; la production en porte alors
110 (empreinte globale `4d2d9d78fca8dadf3d40ba5985886f1a`), et l'égalité des 110 se rejoue quand les
trois fichiers sont réunis.

**Rejoué le 10/10/2026 après `banque_du_client`** (espace client, étape P7, version `20261010095439`) :
111 fichiers, empreinte globale `672fb2ee33556d0e19e8ec20e1a3c025`, égale à celle des migrations de la
production privée de `plan_comptable_des_dossiers` (`20261010092601`, chantier PC1, appliquée le matin
même, que son auteur ajoute à l'export) ; la production en porte 112 (empreinte globale
`0a4e465a1faa75132de290bc53aa1cc9`), égale aux fichiers une fois le sien réuni. Le fichier est le texte
enregistré (23 337 caractères, aucun retour chariot, empreinte `43acdab78bd45c77872a10de646bfd9e` avec le
saut de ligne final).

**Rejoué le 10/10/2026 après `lectures_bancaires_au_droit_banque`** (espace client, étape P7, la seconde
migration, version `20261010115358`) : 113 fichiers, empreinte globale `1a365b20ed384b7be186dad6f43564c0`,
égale à celle des migrations de la production privée de `revision_des_cycles` (`20261010110733`, ligne 41,
étape R4, appliquée trois quarts d'heure plus tôt, que son auteur ajoute à l'export) ; la production en
porte 114 (empreinte globale `73b955fc8e4847365c0ccc3b128c45fb`), égale aux fichiers une fois le sien
réuni. Le fichier est le texte enregistré (3 398 caractères, aucun retour chariot, empreinte
`26919b01787e7ce2cec59b165ebdbc71` avec le saut de ligne final).

**Rejoué le 10/10/2026 après `revision_des_cycles`** (ligne 41, étape R4, version `20261010110733`), son
fichier réuni à l'export : 114 fichiers, 114 migrations, empreinte globale
`73b955fc8e4847365c0ccc3b128c45fb` des deux côtés, aucune divergence. Le fichier est le texte enregistré,
octet pour octet (31 737 caractères, saut de ligne final compris, aucun retour chariot, empreinte
`d943dfed6d701712b5c66ec3e41bdf0a`).

**Rejoué le 10/10/2026 après `ventes_du_client` puis `ventes_du_client_facturation`** (espace client, étape P2,
versions `20261010123950` et `20261010130643`), leurs fichiers réunis à l'export : 116 fichiers, 116 migrations,
empreinte globale `deea18c0ff552ddece515c1c35e6c116` des deux côtés, aucune divergence. Le premier fichier est le texte
enregistré, octet pour octet (34 959 caractères, saut de ligne final compris, aucun retour chariot, empreinte
`e60ccc6d6386a6e9379cd640bbdb27c0`). Le second a été collé par le cabinet dans l'éditeur SQL (son texte supprime les
lignes d'une facture et un brouillon) : son texte enregistré porte 311 fins de ligne `\r\n` (17 860 caractères), et le
fichier, tiré de la base par la requête ci-dessus, en est la conversion en `\n` (17 549 caractères, saut de ligne final
compris, empreinte `db69535853d481c652dbf271254280b1`).

**Rejoué le 11/10/2026 après `revue_analytique`** (ligne 41, étape R5), sur la réplique de l'étape (égale à la production
à 116 migrations, `signature.sql`, neuf familles), la migration appliquée avec sa ligne d'historique sous la version
PROVISOIRE `20261011999999` — à remplacer, nom du fichier compris, par celle que l'historique de production lui donne,
et le contrôle à rejouer en production : 117 fichiers, 117 migrations, empreinte globale
`4322160e675f10466b2ebd6eb6cf56b2` des deux côtés, aucune divergence (sans elle : 116, `deea18c0…`, la production du
jour). Le fichier est le texte appliqué, octet pour octet (40 480 caractères, 41 221 octets, saut de ligne final
compris, aucun retour chariot, empreinte `0e4c83a7bd096f96cb03475565e8ff46`) : c'est l'empreinte que la ligne
d'historique doit rendre.

**Préparé le 11/10/2026, PAS ENCORE APPLIQUÉ : `regimes_ereporting_et_pieces_ecartees`** (ligne 28.5, étape e5a). Son
fichier porte une version PROVISOIRE, `20261011120000` : `apply_migration` lui donnera la sienne, et le fichier se
RENOMME à cette version avant la fusion — le texte ne change pas (31 067 caractères, 31 876 octets, saut de ligne final
compris, aucun retour chariot, empreinte `d26bbb0cbef54284f7894b40f1952220`), l'empreinte globale si, la version y
entrant. Sur la réplique de l'étape, égale à la production à 116 migrations (empreinte globale `deea18c0…`, ci-dessus)
puis munie de celle-ci et de sa ligne d'historique à la version provisoire : 117 fichiers, 117 migrations, empreinte
globale `efdcade0290bcb29b198bf9604f9582d` des deux côtés. Après l'application, le contrôle se rejoue contre la
production, la version réelle au nom du fichier.

**Rejoué le 11/10/2026 en production, les deux migrations appliquées** : `revue_analytique` sous la version
`20261011090828`, puis `regimes_ereporting_et_pieces_ecartees` sous `20261011091325`, leurs fichiers renommés à ces
versions, textes inchangés (`0e4c83a7…` et `d26bbb0c…`, les empreintes que rendent leurs lignes d'historique) :
118 fichiers, 118 migrations, empreinte globale `a03b7f0b653a01f7a1e9e1c79a321546` des deux côtés, aucune divergence.

**Préparé le 11/10/2026, PAS ENCORE APPLIQUÉ : `declarations_ereporting`** (ligne 28.5, étape e5b1). Son fichier porte une
version PROVISOIRE, `20261011150000` : `apply_migration` lui donnera la sienne, et le fichier se RENOMME à cette version
avant la fusion — le texte ne change pas (40 799 caractères, 41 670 octets, saut de ligne final compris, aucun retour
chariot, empreinte `3deb437355c47f1e184baa9829e0e600`), l'empreinte globale si, la version y entrant. Il ne contient
aucune instruction de suppression (`delete` n'y paraît que dans `on delete cascade`, `tg_op = 'DELETE'` et
`before … delete`) : `apply_migration` ne devrait pas attendre de confirmation. Sur la réplique de l'étape, égale à la
production à 118 migrations (empreinte globale `a03b7f0b…`, ci-dessus) puis munie de celle-ci et de sa ligne
d'historique à la version provisoire : 119 fichiers, 119 migrations, empreinte globale
`fa2c86cf48b00d6d02875f2b863aceaa` des deux côtés. Après l'application, le contrôle se rejoue contre la production, la
version réelle au nom du fichier.

**Rejoué le 11/10/2026 après `declarations_ereporting`** (ligne 28.5, étape e5b1), appliquée par la session sous la
version `20261011124310`, sans confirmation demandée ; son fichier a quitté la version provisoire pour celle-ci, texte
inchangé (`3deb4373…`, l'empreinte que rend sa ligne d'historique) : 119 fichiers, 119 migrations, empreinte globale
`29fedc2f680740d16956cecb0393b57c` des deux côtés, aucune divergence.

**Rejoué le 11/10/2026 après `la_base_lit_le_plan_1` à `_6`** (ligne 43, étape PC2), contre la production : la première
appliquée par `apply_migration` (version `20261011155133`), les cinq autres collées par le cabinet dans l'éditeur SQL,
chacune avec sa ligne d'historique (versions `20261011155350` à `20261011155446`) ; leurs fichiers portent ces versions :
125 fichiers, 125 migrations, empreinte globale `d0d719528f34fe7e1ce0443426113829` des deux côtés, aucune divergence. Les
six fichiers sont les textes enregistrés, fins de ligne ramenées à `\n` (19 227, 18 851, 15 265, 14 971, 14 847 et
15 058 caractères, saut de ligne final compris ; empreintes `85768e0b…`, `ef3bce0a…`, `128da939…`, `23816b86…`,
`7e7fa53f…` et `1f8947d5…`) : le premier l'est octet pour octet ; les cinq collés portent dans l'historique une fin de
ligne `\r\n` à chacune de leurs lignes (381, 295, 279, 286 et 294).

**Rejoué le 12/10/2026 après `dossier_permanent`** (ligne 41, étape R7), appliquée par la session sous la version
`20261012070920`, sans confirmation demandée (`delete` n'y paraît que dans `on delete cascade`, `tg_op = 'DELETE'` et
`before insert or update or delete`) ; son fichier a quitté la version PROVISOIRE `20261011999999` pour celle-ci, texte
inchangé (29 953 caractères, 30 591 octets, saut de ligne final compris, aucun retour chariot, empreinte
`7931ad9634eb96e27e0f308dffdd73a7`, celle que rend sa ligne d'historique) : 126 fichiers, 126 migrations, empreinte
globale `133cb02effac27af65c391846c60be79` des deux côtés, aucune divergence. Sur la réplique de l'étape, égale à la
production à 125 migrations (`d0d71952…`, ci-dessus) puis munie de celle-ci à la version provisoire : 126 fichiers, 126
migrations, empreinte globale `e927392aa7fc199d665b3dcbb62ac296` des deux côtés.

**Préparé le 12/10/2026, PAS ENCORE APPLIQUÉ : `bornes_du_stockage`** (ligne 22.6). Son fichier porte une version
PROVISOIRE, `20261012200000` : `apply_migration` lui donnera la sienne, et le fichier se RENOMME à cette version dans la
demande qui suit l'application — elle vient APRÈS la fusion, l'ordre est inverse de celui des autres migrations
préparées —, sans que le texte change (2 653 caractères, 2 698 octets, saut de ligne final compris, aucun retour
chariot, empreinte `c5b7acf5e028ff621d4b0813c49768da`). Aucune instruction de suppression : un bloc qui exige les trois
seaux, puis trois `update storage.buckets … where id = …` (la taille et les types de chacun) ; le rôle des migrations
(`postgres`) contourne la RLS de `storage.buckets` et a le droit d'écrire ces deux colonnes, que les déclencheurs
`protect_bucket_control_*` ne gardent pas (ils ne gardent que le cycle de vie). Elle s'applique APRÈS le déploiement de
l'application et de `receive-email` qui portent les mêmes bornes. Ni le socle ni l'inventaire ne lisent les seaux :
`supabase/essais/bornesStockage.sql` les juge, après l'application. Jusqu'à elle, l'export compte un fichier de plus que
l'historique de la production (127 pour 126).

**Rejoué le 13/10/2026 après `bornes_du_stockage`** (ligne 22.6), appliquée par la session sous la version
`20261013043646`, sans confirmation demandée (trois `update … where id = …`, aucune suppression), le lendemain du
déploiement de l'application et de `receive-email` qui portent les mêmes bornes, et après la réponse du cabinet à
S226-Q1 (20 Mio) ; son fichier a quitté la version PROVISOIRE `20261012200000` pour celle-ci, texte inchangé
(2 653 caractères, empreinte `c5b7acf5e028ff621d4b0813c49768da`, celle que rend sa ligne d'historique) : 127 fichiers,
127 migrations, empreinte globale `df2085177f71e382f8e8761b496d784d` des deux côtés, aucune divergence. Le socle (78
instructions, `91ae95ec…`) et l'inventaire (1 875 objets, `ae3d8044…`) sont inchangés, égaux des deux côtés : la
migration n'écrit que deux colonnes de trois lignes de `storage.buckets`, qu'aucun des trois contrôles ne lit ;
`supabase/essais/bornesStockage.sql` les juge, et rend « ok » à ses cinq lignes.

**Rejoué le 13/10/2026 après `pieces_jointes_ecartees`** (ligne 22.7), appliquée par la session sous la version
`20261013061933`, sans confirmation demandée (`delete` n'y paraît que dans `on delete cascade`), AVANT la fusion du
correctif qui lit la table ; son fichier a quitté la version PROVISOIRE `20261013200000` pour celle-ci, texte inchangé
(9 258 caractères, empreinte `38c6cd0fc87d17b9626c3806673cf179`, celle que rend sa ligne d'historique) : 128 fichiers,
128 migrations, empreinte globale `fba7cc1afb1e304fcdeaf7784ed3dd2e` des deux côtés, aucune divergence. Le socle est
inchangé (78 instructions, `91ae95ec…`) ; l'inventaire compte 1 896 objets, `e20c0b51100a3f97348b9578afe9f69e` des deux
côtés — la migration en ajoute 21 : huit colonnes, sept contraintes, un déclencheur, deux policies, deux fonctions et la
RLS de sa table. `signature.sql` rend en production, famille par famille, ce que l'étape avait relevé sur sa réplique
après la migration (colonnes 780, contraintes 585, déclencheurs 53, fonctions 154 et leurs droits 154, index 218,
policies 145, tables 76 et leur RLS 76).

**Rejoué le 13/10/2026 après `pieces_jointes_ecartees_depot`** (ligne 22.8), appliquée par la session sous la version
`20261013103407` sur l'accord du cabinet (S228-Q1), sans confirmation demandée (le détecteur de l'outil n'a retenu ni
son `drop constraint` ni son `drop not null`), AVANT la fusion du correctif qui écrit et lit la raison `depot` ; son
fichier a quitté la version PROVISOIRE `20261013220000` pour celle-ci, texte inchangé (4 199 caractères, empreinte
`56135d38a531ed7a5b234a47c0556a0f`, celle que rend sa ligne d'historique) : 129 fichiers, 129 migrations, empreinte
globale `a33646ecf1e5ddb7202ad6d15c977ddd` des deux côtés, aucune divergence. Le socle est inchangé (78 instructions,
`91ae95ec…`) ; l'inventaire compte 1 897 objets, `a33f203240bbb9c6d9ecb40e3c384add` des deux côtés — la contrainte
`pieces_jointes_ecartees_poids_connu` en plus, la contrainte remplacée gardant son nom. `signature.sql` rend en
production ce que l'étape avait relevé sur sa réplique après la migration : seules les colonnes (780, la nullabilité du
poids) et les contraintes (586) ont changé. L'essai `supabase/essais/piecesJointesEcartees.sql`, rejoué en production
sans ses lignes de commentaire (52 511 caractères, reçus tels quels), rend ses verdicts justes, mutations comprises, et
rien n'est resté en base.

**Rejoué le 13/10/2026 après `pieces_jointes_ecartees_vide`** (ligne 22.91), appliquée par la session sous la version
`20261013121915` sur l'accord du cabinet (S229-Q1), sans confirmation demandée (le détecteur de l'outil n'a retenu aucun
de ses deux `drop constraint`), AVANT la fusion du correctif qui écrit et lit la raison `vide` ; son fichier a quitté la
version PROVISOIRE `20261013230000` pour celle-ci, texte inchangé (4 574 caractères, empreinte
`3e8799909379f895988dc4a81aed470c`, celle que rend sa ligne d'historique) : 130 fichiers, 130 migrations, empreinte
globale `cd7850e31b6d20f5859bc851f5d8dfa3` des deux côtés, aucune divergence. Le socle (78 instructions, `91ae95ec…`) et
l'inventaire (1 897 objets, `a33f2032…`) sont inchangés, égaux des deux côtés : les deux contraintes remplacées gardent
leur nom. `signature.sql` rend en production ce que l'étape avait relevé sur sa réplique après la migration : seule la
famille des contraintes a changé (586, `8b1d3543…`), les huit autres égales à celles d'avant. L'essai
`supabase/essais/piecesJointesEcartees.sql`, rejoué en production sans ses lignes de commentaire (60 892 caractères,
reçus tels quels), rend ses 57 verdicts justes, mutations comprises, et rien n'est resté en base.

**Rejoué le 13/10/2026 après `pieces_jointes_ecartees_au_client`** (ligne 22.9), appliquée par la session sous la
version `20261013174021` sur l'accord du cabinet (S228B-Q1), sans confirmation demandée (aucune suppression), AVANT la
fusion de l'écran qui la lit ; son fichier a quitté la version PROVISOIRE `20261013235000` pour celle-ci, texte inchangé
(5 751 caractères, empreinte `bd9f20870264c17ac2e0dc0535028ee1`, celle que rend sa ligne d'historique) : 131 fichiers,
131 migrations, empreinte globale `e1d6d37e8e4d6c1e19dc18b0fb43486b` des deux côtés, aucune divergence. Le socle est
inchangé (78 instructions, `91ae95ec…`) ; l'inventaire compte 1 898 objets, `5535f404cd873f4c1a10278001bf3885` des deux
côtés — la fonction `pieces_jointes_ecartees_du_client` en plus. `signature.sql` rend en production ce que l'étape avait
relevé sur sa réplique après la migration : seules les fonctions (155, `e9e596fe…`) et leurs droits (155, `93544847…`)
ont changé, les sept autres familles égales à celles d'avant. L'essai `supabase/essais/piecesJointesEcartees.sql`,
rejoué en production sans ses lignes de commentaire (82 909 caractères, reçus tels quels), rend ses 81 verdicts justes,
mutations comprises, et rien n'est resté en base.

**Rejoué le 14/10/2026 après `articles`** (espace client, étape A1), appliquée par la session sous la version
`20261014063058` sur l'accord du cabinet (A1-Q1), sans confirmation demandée (aucune suppression), AVANT la mise en
ligne de la bascule qui la lit ; son fichier a quitté la version PROVISOIRE `20261014090000` pour celle-ci, texte
inchangé (20 536 caractères, empreinte `53ec69461cf88f6459ccf30ad9b29290`, celle que rend sa ligne d'historique) :
132 fichiers, 132 migrations, empreinte globale `789570a96cec5ac570ee7d1ae0fd3ea0` des deux côtés, aucune divergence. Le
socle est inchangé (78 instructions, `91ae95ec…`) ; l'inventaire compte 1 932 objets, `d500773486b79a3b24e3adb38d2fe46a`
des deux côtés — la table `articles`, ses quinze colonnes, ses douze contraintes, ses trois policies, sa RLS et ses
trois fonctions en plus. `signature.sql` rend en production ce que l'étape avait relevé sur sa réplique après la
migration : huit familles changent, les déclencheurs non. L'essai `supabase/essais/articles.sql`, rejoué en production
sans ses lignes de commentaire (60 638 caractères, reçus tels quels), rend ses 159 verdicts justes, mutations comprises,
et rien n'est resté en base ; `rls.sql`, sa copie adaptée (60 193 caractères, `b49cdaf6…`), 35 lignes, 0 en faute, 33
mutations sur 33.

**Rejoué le 14/10/2026 après `adresses_reception`** (espace client, étape A6a), appliquée par la session sous la version
`20261014143141` sur l'accord du cabinet (A6-Q1), sans confirmation demandée (aucune suppression), AVANT la mise en
ligne de la bascule qui la lit ; son fichier a quitté la version PROVISOIRE `20261014160000` pour celle-ci, texte
inchangé (25 674 caractères, empreinte `bed56842e960b3b04ef6beccc137fc9e`, celle que rend sa ligne d'historique) :
133 fichiers, 133 migrations, empreinte globale `410fe6d20dea5da17d11042814d32185` des deux côtés, aucune divergence. Le
socle est inchangé (78 instructions, `91ae95ec…`) ; l'inventaire compte 1 964 objets, `e21ba280643354680eda94553cfd19c3`
des deux côtés — la table `adresses_reception`, ses onze colonnes, ses onze contraintes, ses deux index, sa garde et son
déclencheur, ses trois policies, sa RLS et ses deux fonctions en plus. `signature.sql` rend en production ce que l'étape
avait relevé sur sa réplique après la migration : les neuf familles changent. L'essai
`supabase/essais/etatFactureElectronique.sql`, rejoué en production sans ses lignes de commentaire (65 027 caractères,
reçus tels quels), rend ses 129 verdicts justes, mutations comprises, et rien n'est resté en base ; `rls.sql`, sa copie
adaptée (63 449 caractères, `990deaf1…`), 35 lignes, 0 en faute, 35 mutations sur 35.

**Rejoué le 15/10/2026 après `contacts`** (espace client, étape A4a), appliquée par la session sous la version
`20261015070431` sur l'accord du cabinet (A4-Q6), sans confirmation demandée (aucune suppression), AVANT la mise en
ligne de la bascule qui la lit ; son fichier a quitté la version PROVISOIRE `20261015090000` pour celle-ci, texte
inchangé (34 682 caractères, empreinte `c3e40fea599d388822fe457b73955b6a`, celle que rend sa ligne d'historique) :
134 fichiers, 134 migrations, empreinte globale `c9cda2ac36b708e6996da2d527e2a240` des deux côtés, aucune divergence. Le
socle est inchangé (78 instructions, `91ae95ec…`) ; l'inventaire compte 2 015 objets, `5f618670d9c591b1cce51e23533903ef`
des deux côtés — la table `contacts`, ses vingt et une colonnes, ses vingt-deux contraintes, ses trois policies, sa RLS
et ses quatre fonctions en plus. `signature.sql` rend en production ce que l'étape avait relevé sur sa réplique après la
migration : huit familles changent, pas les déclencheurs. L'essai `supabase/essais/contacts.sql`, rejoué en production
sans ses lignes de commentaire (86 512 caractères, reçus tels quels), rend ses 224 verdicts justes, mutations comprises,
et rien n'est resté en base ; `rls.sql`, sa copie adaptée (65 724 caractères, `0705e4a7…`), 35 lignes, 0 en faute, 37
mutations sur 37.

**Rejoué le 15/10/2026 après `importer_contacts`** (espace client, étape A4b3a), appliquée par la session sous la
version `20261015170232` sur l'accord du cabinet (A4B3-Q5), sans confirmation demandée (aucune suppression), AVANT la
mise en ligne de la bascule qui la nomme ; son fichier a quitté la version PROVISOIRE `20261015140000` pour celle-ci,
texte inchangé (8 716 caractères, empreinte `746ef49dbda068efbd09ad484d32e1b2`, celle que rend sa ligne d'historique) :
135 fichiers, 135 migrations, empreinte globale `9db4d12c2d2860d2bb10d5acfeb846a4` des deux côtés, aucune divergence. Le
socle est inchangé (78 instructions, `91ae95ec…`) ; l'inventaire compte 2 016 objets, `d152ddd597f1ce7b28692bdd86b8ad88`
des deux côtés — la fonction `importer_contacts` en plus. `signature.sql` rend en production ce que l'étape avait relevé
sur sa réplique après la migration : deux familles changent, les fonctions et leurs droits. L'essai
`supabase/essais/importContacts.sql`, rejoué en production sans ses lignes de commentaire (42 036 caractères, reçus tels
quels), rend ses 73 verdicts justes, mutations comprises, et rien n'est resté en base — à son second passage : le
premier comparait un contrôle à un message que la session avait mal recopié, et sa ligne « 0 » le disait (HISTORIQUE.md,
« L'IMPORT D'UN FICHIER DE CLIENTS, EN BASE »).

**Rejoué le 16/10/2026 après `parametres_facturation`** (espace client, étape A5a), appliquée par la session sous la
version `20261016064317` sur l'accord du cabinet (A5-Q1), sans confirmation demandée (aucune suppression : le mot n'y
paraît que dans la cascade et la garde), AVANT la mise en ligne de la bascule qui la lit ; son fichier a quitté la
version PROVISOIRE `20261016080000` pour celle-ci, texte inchangé (38 450 caractères, empreinte
`4acf9cbd940ec7d5072e2a01f6c45ff7`, celle que rend sa ligne d'historique) : 136 fichiers, 136 migrations, empreinte
globale `8e9f22d28681ab79500a7016488e5d55` des deux côtés, aucune divergence. Le socle est inchangé (78 instructions,
`91ae95ec…`) ; l'inventaire compte 2 071 objets, `8ae741818f072e89fefe83835e096552` des deux côtés — la table
`parametres_facturation`, ses dix-sept colonnes, ses dix-neuf contraintes, deux index, sa garde (le déclencheur et sa
fonction), ses trois policies, sa RLS et ses deux fonctions, et les quatre colonnes de `dossiers` avec leurs cinq
contraintes, en plus (55 objets). `signature.sql` rend en production ce que l'étape avait relevé sur sa réplique après
la migration : les neuf familles changent. L'essai `supabase/essais/parametresFacturation.sql`, rejoué en production
sans ses lignes de commentaire (82 633 caractères, reçus tels quels), rend ses 204 verdicts justes, mutations comprises,
et rien n'est resté en base ; `rls.sql`, sa copie adaptée (68 363 caractères, `747866d5…`), 35 lignes, 0 en faute, 39
mutations sur 39.

**Rejoué le 17/10/2026 après `dernier_changement_de_rib`** (espace client, étape A5b3a), appliquée par la session sous
la version `20261016220724` sur l'accord du cabinet (A5B3-Q1), sans confirmation demandée (le texte ne retire rien),
AVANT la mise en ligne de la bascule qui la lit ; son fichier a quitté la version PROVISOIRE `20261016180000` pour
celle-ci, texte inchangé (14 420 caractères, empreinte `5a9dda4beb988c79dad67e2481f1c9d0`, celle que rend sa ligne
d'historique) : 137 fichiers, 137 migrations, empreinte globale `753eda2ca2dce594b5bcdacd0204108f` des deux côtés,
aucune divergence. Le socle est inchangé (78 instructions, `91ae95ec…`) ; l'inventaire compte 2 072 objets,
`987a12dcc11d47b3eb310e022f989e6d` des deux côtés — la fonction, en plus. `signature.sql` rend en production ce que
l'étape avait relevé sur sa réplique après la migration : seules les fonctions (170, `56bfa578…`) et leurs droits
d'exécution (170, `0af37f59…`) changent. L'essai `supabase/essais/dernierChangementDeRib.sql`, rejoué en production sans
ses lignes de commentaire (47 554 caractères, reçus tels quels, `fecdd4f3…`), rend ses 98 verdicts justes, mutations
comprises, et rien n'est resté en base ; `rls.sql` n'a pas été rejoué en production — la migration ne pose ni table ni
policy, et la réplique l'a rendu identique sans elle et avec elle : 35 lignes, 0 en faute, 39 mutations sur 39.

**Rejoué le 17/10/2026 après `logo_des_factures`** (espace client, étape A5c1), appliquée par la session sous la version
`20261017120403` sur l'accord du cabinet (A5C-Q1), sans confirmation demandée (le mot « delete » n'y paraît que dans la
policy qui dit QUI supprime un fichier), AVANT la mise en ligne de la bascule qui la lit ; son fichier a quitté la
version PROVISOIRE `20261017120000` pour celle-ci, et il porte le texte que rend sa ligne d'historique (27 904
caractères, empreinte `ef14fed6ceb407e6598af2e06b9653b2`) — le fichier préparé moins le point-virgule final de sa
dernière instruction (un `comment on function`), omis en le transcrivant vers l'outil, sans effet sur ce que la base a
posé : 138 fichiers, 138 migrations, empreinte globale `ead3478579601fce363bdf790bfeb920` des deux côtés, aucune
divergence. Le socle est inchangé (78 instructions, `91ae95ec…`) ; l'inventaire compte 2 080 objets,
`7939e5104bf063d6faf7bf06df7cb30c` des deux côtés — les deux colonnes du logo, leurs trois contraintes et les trois
policies du seau `ventes`, en plus. `signature.sql` rend en production ce que l'étape avait relevé sur sa réplique après
la migration : les colonnes (850, `7280745b…`), les contraintes (658, `aa4ece0d…`) et les fonctions (170, `29fee672…`)
changent, ainsi que la signature du stockage (onze policies, quatre seaux). L'essai
`supabase/essais/logoDesFactures.sql`, rejoué en production sans ses lignes de commentaire (54 455 caractères, reçus
tels quels, `1c8690ba…`), rend ses 126 verdicts justes, mutations comprises, et rien n'est resté en base ; ceux que la
fonction remplacée concerne aussi : `parametresFacturation.sql` (204 verdicts) et `dernierChangementDeRib.sql` (98),
justes, et `bornesStockage.sql`, les quatre seaux « ok » ; `rls.sql`, sa copie adaptée (81 101 caractères, `506f61be…`),
46 lignes, 0 en faute, 43 mutations sur 43.

**Rejoué le 18/10/2026 après `exemplaires_des_factures`** (chantier EC-Q3, étape VF1a), appliquée par la session sous la
version `20261018142041` sur l'accord du cabinet (VF1A-Q1), sans confirmation demandée (aucun des mots que le détecteur
retient), AVANT la mise en ligne de la bascule qui la lit ; son fichier a quitté la version PROVISOIRE `20261018120000`
sous laquelle sa réplique l'avait éprouvée, et il porte le texte appliqué, octet pour octet (17 700 caractères, 18 234
octets, saut de ligne final compris, aucun retour chariot) : sa ligne d'historique rend son empreinte,
`4413a7330c46f3bd0216c760519577f5`. 140 fichiers, 140 migrations, empreinte globale `d22b3bc540aea2dfef7db79b108ba889`
des deux côtés, aucune divergence. Le socle est inchangé (78 instructions, `91ae95ec…` — la migration ne touche aucune
table du socle) ; l'inventaire compte 2 088 objets, `6a5c889df10eaa2fb3c8ce47b0eb083f` des deux côtés (2 081 avant elle)
— une colonne, sa clé, un index, un déclencheur et trois fonctions, en plus. `signature.sql` rend en production ce que
l'étape avait relevé sur sa réplique après la migration : les colonnes (851), les contraintes (659), les index (231), les
déclencheurs (56), les fonctions et leurs droits (174) changent ; les policies (157, `58878930…`), la RLS (80,
`9e8ffc97…`) et les droits des tables (80, `c7ec7672…`) gardent l'empreinte d'avant. L'essai
`supabase/essais/exemplairesDesFactures.sql`, rejoué en production sans ses lignes de commentaire (40 417 caractères,
reçus tels quels, `c1d06812…`), rend ses 102 verdicts justes, mutations comprises, et rien n'est resté en base ;
`rls.sql`, rejoué entier sur la réplique avant et après la migration (46 lignes, 0 en faute, 43 mutations sur 43,
sorties identiques), ne l'est pas en production : la migration ne crée ni ne change aucune policy, ce que le contrôle 156
de l'essai vérifie en production (les quatre policies de `pieces`, `95217063…`, celles d'avant).

**Rejoué le 19/10/2026 après `source_de_la_vente` et `encaissements_de_la_vente_facturee`** (chantier EC-Q3, étape VF2),
accordées par le cabinet (VF2-Q1). La première, appliquée par la session sous la version `20261018201312`, sans
confirmation demandée ; la seconde, qui retire deux contraintes et une signature de fonction (aucune donnée), retenue par
le détecteur, puis collée par le cabinet dans l'éditeur SQL sous la version `20261019070229` — dans un texte qui vérifiait
sa propre empreinte et la présence de la première, et posait sa ligne d'historique. Les deux fichiers portent les textes
appliqués, octet pour octet (15 343 et 67 129 caractères, aucun retour chariot) : leurs lignes d'historique rendent
`afd3abea…` et `719aaf05…`. 142 fichiers, 142 migrations, empreinte globale `4dacd12eddaf5676031e86f83c40b274` des deux
côtés, aucune divergence. Le socle est RÉGÉNÉRÉ (80 instructions, `5d53eea28b1dc7dca878423222ed744d` des deux côtés ; 78
avant) : les migrations ajoutent à deux de ses tables, `ecritures_brouillon` et `lignes_bancaires`, trois colonnes, deux
clés, deux index partiels et une contrainte, et en remplacent une ; l'inventaire compte 2 111 objets,
`5cf5d6e54235089da651c868beccc2d2` des deux côtés (2 088 avant elles). `signature.sql` : les colonnes (856), les
contraintes (662), les index (233), les déclencheurs (60), les fonctions et leurs droits (183) changent ; les policies
(157, `58878930…`), la RLS (80, `9e8ffc97…`) et les droits des tables (80, `c7ec7672…`) gardent l'empreinte d'avant.
L'essai `supabase/essais/ventesFacturees.sql`, rejoué en production sans ses lignes de commentaire (59 764 caractères,
reçus tels quels, `1a9d47e6…`), rend ses 164 verdicts justes, mutations comprises, et rien n'est resté en base ;
`rls.sql`, rejoué entier sur une réplique dont les neuf familles égalaient la production (46 lignes, 0 en faute, 43
mutations sur 43), ne l'est pas en production : les migrations ne créent ni ne changent aucune policy.

**Rejoué le 20/10/2026 après `ecritures_de_la_vente_facturee`** (chantier EC-Q3, étape VF4b), accordée par le cabinet.
Retenue par le détecteur (deux corps de fonction suppriment des écritures proposées), collée par le cabinet dans
l'éditeur SQL sous la version `20261020114708` — dans un texte qui vérifiait sa propre empreinte et la présence de la
migration de VF2, et posait sa ligne d'historique ; son fichier a quitté la version PROVISOIRE `20261020120000` sous
laquelle sa réplique l'avait éprouvée, et porte le texte appliqué, octet pour octet (77 820 caractères, aucun retour
chariot) : sa ligne d'historique rend `1543496d09923573d9aa9cc105f94b8b`. 143 fichiers, 143 migrations, empreinte
globale `39103e7c58c2f2a31c4d58685e1b8357` des deux côtés, aucune divergence. Le socle est inchangé (80 instructions,
`5d53eea2…`) : la migration n'ajoute à ses tables qu'un déclencheur d'`ecritures_brouillon`, qu'il ne relève pas.
L'inventaire compte 2 122 objets, `b2666bf360d0922b1c40cdbd6a14a8b1` des deux côtés (2 111 avant elle), après une
correction d'`inventaire.py`, qui comptait les paramètres `out` dans la signature d'une fonction
(`ecriture_attendue_vente_facturee` y recevait /6 quand la base dit /3 : même nombre d'objets, empreintes différentes).
`signature.sql` : les colonnes (857), les contraintes (663), les déclencheurs (61), les fonctions et leurs droits (191)
changent ; les index (233, `8184f0dc…`), les policies (157, `58878930…`), la RLS (80, `9e8ffc97…`) et les droits des
tables (80, `c7ec7672…`) gardent l'empreinte d'avant. Les droits des fonctions diffèrent de ceux de la réplique : les
privilèges par défaut de Supabase donnent en production l'exécution de toute fonction neuve à `service_role`, comme pour
celles de VF2. L'essai `supabase/essais/ecrituresVentesFacturees.sql`, rejoué en production sans ses lignes de
commentaire (59 906 caractères, reçus tels quels, `86060716…`), rend ses 165 verdicts justes, et rien n'est resté en
base ; les quatre essais au jeu de départ en production dont le texte ne porte aucune suppression aussi (`compteBilan`,
`virementPersonnel`, `dotations`, `laBaseLitLePlan`) ; six autres, dont le texte porte une suppression que l'outil
retient, se rejoueront avec le lot qui change leurs fonctions (R1). `rls.sql`, rejoué entier sur la réplique avant et
après la migration (46 lignes, 0 en faute, 43 mutations sur 43), ne l'est pas en production : la migration ne crée ni ne
change aucune policy.

**Rejoué le 21/10/2026 après `lignes_propres_au_mouvement`** (chantier EC-Q3, le lot de R1), accordée par le cabinet.
Retenue par le détecteur (les dix-huit corps de fonction suppriment des écritures, comme avant), collée par le cabinet
dans l'éditeur SQL sous la version `20261021195226` — dans un texte qui vérifiait sa propre empreinte et la présence de
la migration de VF4b, refusait une seconde application et posait sa ligne d'historique ; son fichier a quitté la version
PROVISOIRE `20261021120000` sous laquelle sa réplique l'avait éprouvée, et porte le texte appliqué, octet pour octet (73
306 caractères, aucun retour chariot) : sa ligne d'historique rend `76c37897015d13b8e23601a9ae8d6b27`. 144 fichiers, 144
migrations, empreinte globale `e1ece0554f7eaf75e1e80732587a439c` des deux côtés, aucune divergence. Le socle (80
instructions, `5d53eea2…`) et l'inventaire (2 122 objets, `b2666bf3…`) sont inchangés : la migration ne crée ni ne
retire aucun objet, elle redéfinit dix-huit fonctions, dont les corps en production sont ceux du fichier, empreinte par
empreinte. L'essai `supabase/essais/ecrituresVentesFacturees.sql`, rejoué en production sans ses lignes de commentaire
(77 712 caractères, reçus tels quels, `ed45d71d…`), rend ses 176 verdicts justes, et rien n'est resté en base. Les
cinquante-six essais, dont les six qui portent une suppression que l'outil retient (`affectation`,
`cotisationRapprochee`, `echeanceEmprunt`, `reglementGroupe`, `reglesAffectation`, `ventilation`), ont été rejoués sur
une réplique dont les neuf familles égalaient la production, avant et après la migration : leurs verdicts sont
identiques, hors des douze que le lot change. `rls.sql`, rejoué entier sur la réplique (46 lignes, 0 en faute, 43
mutations sur 43), ne l'est pas en production : la migration ne crée ni ne change aucune policy.

**Rejoué le 22/10/2026 après `contre_passation_banque`** (chantier EC-Q3, le correctif de la contre-passation), accordée
par le cabinet. Appliquée par `apply_migration`, sans confirmation demandée (le texte ne porte ni suppression, ni
`drop`, ni `truncate`), sous la version `20261022185455` ; son fichier a quitté la version PROVISOIRE `20261022180000`
sous laquelle sa réplique l'avait éprouvée, et porte le texte appliqué, octet pour octet (13 564 caractères, aucun
retour chariot) : sa ligne d'historique rend `21e792e4be469bbb9e89a8299dacf78e`. 145 fichiers, 145 migrations, empreinte
globale `9783a976c53560c02069b631b7ca0399` des deux côtés, aucune divergence. Le socle (80 instructions, `5d53eea2…`) et
l'inventaire (2 122 objets, `b2666bf3…`) sont inchangés : la migration ne crée ni ne retire aucun objet, elle redéfinit
`annuler_encaissement`, dont le corps en production est celui du fichier (`280da760…`), son commentaire et ses droits
gardés. `signature.sql` : seule la famille « fonctions » change (191, `d44b4741…` puis `5a51f41d…`), et les neuf
familles égalent celles de la réplique après la migration. L'essai `supabase/essais/ventesFacturees.sql`, rejoué en
production sans ses lignes de commentaire (61 813 caractères, reçus tels quels, `7f0248f2…`), rend ses 172 verdicts
justes, et rien n'est resté en base. `rls.sql`, rejoué entier sur la réplique (46 lignes, 0 en faute, 43 mutations sur
43), ne l'est pas en production : la migration ne crée ni ne change aucune policy.

**Rejoué le 23/10/2026 après `impaye_non_declare`** (chantier EC-Q3, étape VF5d2), accordée par le cabinet. Appliquée
par `apply_migration`, sans confirmation demandée (le texte ne porte ni suppression, ni `drop`, ni `truncate`), sous la
version `20261023063657` ; son fichier a quitté la version PROVISOIRE `20261022230000` sous laquelle sa réplique l'avait
éprouvée, et porte le texte appliqué, octet pour octet (13 951 caractères, aucun retour chariot) : sa ligne d'historique
rend `2c1daa4697c23527f2d71c489f4e56f2`. 146 fichiers, 146 migrations, empreinte globale
`c096ac1d6e2bcf64d3bf5ee3d438ec37` des deux côtés, aucune divergence. Le socle (80 instructions, `5d53eea2…`) et
l'inventaire (2 122 objets, `b2666bf3…`) sont inchangés : la migration ne crée ni ne retire aucun objet, elle redéfinit
`annuler_encaissement`, dont le corps en production est celui du fichier (`93cd70fc…`), son commentaire réécrit
(`7721f9f6…`) et ses droits gardés. `signature.sql` : seule la famille « fonctions » change (191, `5a51f41d…` puis
`d24edf75…`), et les neuf familles égalent celles de la réplique après la migration. L'essai
`supabase/essais/ventesFacturees.sql`, rejoué en production sans ses lignes de commentaire (66 060 caractères, reçus
tels quels, `7587424e…`), rend ses 187 verdicts justes, et rien n'est resté en base ; les trois autres essais du lot ne
le sont que sur la réplique, les fonctions qu'ils éprouvent n'ayant pas changé, hors celle-ci. `rls.sql`, rejoué entier
sur la réplique (46 lignes, 0 en faute, 43 mutations sur 43), ne l'est pas en production : la migration ne crée ni ne
change aucune policy.

**Rejoué le 24/10/2026 après `virement_mixte` et `jumelle_inversee`** (chantier EC-Q3, étapes VF5h et VF6b), accordées
par le cabinet. Appliquées par `apply_migration`, sans confirmation demandée, sous les versions `20261024052038` et
`20261024052424` ; leurs fichiers ont quitté les versions PROVISOIRES `20261023200000` et `20261023210000` sous lesquelles
leurs répliques les avaient éprouvées, et portent les textes appliqués, octet pour octet (aucun retour chariot) : leurs
lignes d'historique rendent `ebbcd8407ecc3338ca625afc397afb8c` et `5a1394d473db7a60cb551b64f451438a`. 148 fichiers, 148
migrations, empreinte globale `19c0e53c5514e71e7af8c80874106e79` des deux côtés, aucune divergence. Le socle est inchangé
(80 instructions, `5d53eea2…`) ; l'inventaire compte 2 155 objets (`855735eaca8d59e2464550dcfd598e7b`, des deux côtés,
2 122 avant). `signature.sql` : les neuf familles égalent celles de la réplique de VF6b munie des deux migrations, où
tous les essais ont été joués entiers ; en production, un contrôle ciblé de la table neuve, aucun essai entier
(HISTORIQUE.md, « LE VIREMENT MIXTE ET LA JUMELLE INVERSÉE EN PRODUCTION »).

**Rejoué le 26/10/2026 après `registre_virement_mixte`, `frontiere_des_encaissements`,
`validation_des_ventes_facturees`, `gel_des_designations` et `reglage_des_ventes`** (chantier EC-Q3, étapes VF5h2, VF7a,
VF7b, VF7e et VF8a), accordées par le cabinet. Appliquées dans cet ordre par `apply_migration`, sans confirmation
demandée, sous les versions `20261026000145`, `20261026000313`, `20261026000623`, `20261026000808` et `20261026000858` ;
leurs fichiers ont quitté les versions PROVISOIRES `20261024120000`, `20261025120000`, `20261025180000`,
`20261026090000` et `20261026120000` sous lesquelles leurs répliques les avaient éprouvées, et portent les textes
appliqués, octet pour octet (aucun retour chariot) : leurs lignes d'historique rendent
`65c118eb783c46f2230e4543c1ca0c17`, `387889c034a62b5a63ce62102d295ab0`, `b5c3dad446ff6cbbb96ef6045ed816ce`,
`3a1cf57ac45fc9829a116126730c6502` et `783cf05937bb40c1e0478471c94977eb`. 153 fichiers, 153 migrations, empreinte
globale `e63d2d172770ace9fcdcbcfcb52a8820` des deux côtés, aucune divergence. Le socle est inchangé (80 instructions,
`5d53eea2…`) ; l'inventaire compte 2 163 objets (`b20a312cfd61acc4cebeeb7737e05325`, des deux côtés, 2 155 avant) — une
fonction et deux déclencheurs de VF7a, deux fonctions de VF7b, deux de VF7e, une colonne de VF8a. `signature.sql` : les
neuf familles égalent celles de la réplique de VF8a munie des cinq migrations, où tous les essais ont été joués entiers
— colonnes 866 (`23b2bc60…`), déclencheurs 69 (`aa7a762c…`), fonctions 202 (`0837e89d…`) et leurs droits 202
(`f61b1cd0…`), les cinq autres familles inchangées ; en production, aucun essai entier : aucune des cinq ne crée ni ne
change de policy ni de droit d'une table (HISTORIQUE.md, « LES CINQ MIGRATIONS DE VF5H2, VF7 ET VF8A EN PRODUCTION »).

**Rejoué le 26/10/2026 après `insertion_des_encaissements`** (chantier EC-Q3, VF5H2-Q1 et VF5H2Q1-Q1), appliquée par
`apply_migration` sous la version `20261026150044`, sur l'accord du cabinet, sans confirmation demandée ; son fichier a
quitté la version provisoire `20261027120000` pour celle-ci, texte inchangé — sa ligne d'historique rend
`2bd728f7dccc41c7ddae9c08e087e17f`, celle du fichier éprouvé. 154 fichiers, 154 migrations, empreinte globale
`9549d833111e4ef18949ba48f7061e66` des deux côtés. Le socle (80 instructions, `5d53eea2…`) et l'inventaire (2 163
objets, `b20a312c…`) sont inchangés, des deux côtés : la migration remplace le corps d'une garde sous son nom.
`signature.sql` : seule la famille « fonctions » change (202, `0837e89d…` puis `d9a632284f551bdf9adb2a93edf19f58`), la
valeur de la réplique de l'étape, où tous les essais ont été joués entiers (HISTORIQUE.md, « L'INSERTION DIRECTE D'UN
ENCAISSEMENT SUR UN MOUVEMENT CLASSÉ PAR SES ENCAISSEMENTS », « LA MIGRATION DE VF5H2-Q1 EN PRODUCTION »).

**Rejoué le 27/10/2026 après `index_des_avoirs`, `simulation_des_ventes_facturees` et
`contre_passation_sur_mouvement_fige`** (chantier EC-Q3, VF8E-Q1, VF8e, VF5H2Q1-Q2 et VF5H2Q1Q2-Q1), accordées par le
cabinet le même jour. Appliquées dans cet ordre par `apply_migration`, sans confirmation demandée, sous les versions
`20261027055007`, `20261027055129` et `20261027055337` ; leurs fichiers ont quitté les versions PROVISOIRES
`20261027125000`, `20261027130000` et `20261027140000`, texte inchangé — leurs lignes d'historique rendent
`512638ba6449edbbc89db08e7405296b`, `af60959ca9b13192e43ad588d47b9372` et `98cf7f7ce93f87746af9a188a7dd5b43`, celles des
fichiers éprouvés. 157 fichiers, 157 migrations, empreinte globale `2efe95460fac2c1ce0831142a7509c2d` des deux côtés
(155 et `a167b589…` après l'index, 156 et `603970bc…` après VF8e). Le socle est inchangé (80 instructions,
`5d53eea2…`) ; l'inventaire compte 2 165 objets (`2fd670d3adffb76e3e91ed6887d55875`, des deux côtés, 2 163 avant) —
l'index et la fonction de VF8e ; la garde des encaissements change de corps sous son nom. `signature.sql`, migration par
migration, les valeurs des répliques de l'étape : après l'index, la seule famille « index » (237 `08ef14df…` puis 238
`b9aae28f2e5278de99fc4e617687a011`) ; après VF8e, « fonctions » (202 `d9a63228…` puis 203
`af77709d031abfe1f1b12222eba56e2b`) et « droits des fonctions » (202 `f61b1cd0…` puis 203
`9a52af9e70d503d0f49955c58d164cf7`) ; après la garde, la seule famille « fonctions » (203,
`68fb1b62ba09ebf84c0e774503170649`) ; les six autres familles inchangées. En production, l'essai de la simulation
(`simulationDesVentesFacturees.sql`, sans ses lignes de commentaire) : ses 29 contrôles justes, rien n'est resté ;
`rls.sql` n'y est pas rejoué entier — aucune des trois ne crée ni ne change de policy ni de droit d'une table, et
l'essai rejoue en production, profil par profil, ce que son bloc SI juge (HISTORIQUE.md, « LES TROIS MIGRATIONS DE
VF8E-Q1, VF8E ET VF5H2Q1-Q2 EN PRODUCTION »).

**Rejoué le 27/10/2026 après `equipe_par_son_role` et `ventes_sur_dossier_bascule`** (23Q2Q2-Q3, et le chantier EC-Q3,
étape VF8f), accordées par le cabinet le même jour. Appliquées dans cet ordre par `apply_migration`, sans confirmation
demandée, sous les versions `20261027163235` et `20261027163348` ; leurs fichiers ont quitté les versions PROVISOIRES
`20261027150000` et `20261027160000`, texte inchangé — leurs lignes d'historique rendent
`59c621d0f9f18cc1ce6fd51fb0d52673` et `2bd30520d0a476b5dc398504f0e5e8f3`, celles des fichiers éprouvés. 159 fichiers,
159 migrations, empreinte globale `b70ba907b6a1d1c1d5add7be7580ec20` des deux côtés (158 et `263ea84a…` après la
première). Le socle est inchangé (80 instructions, `5d53eea2…`) ; l'inventaire compte 2 167 objets
(`bb1ddbf6fce1bf2b5e0a0a4593c143c7`, des deux côtés, 2 165 avant) — la garde et son déclencheur ; `equipe_par_son_role`
n'y change rien. `signature.sql`, migration par migration, les valeurs des répliques de l'étape : après
`equipe_par_son_role`, la seule famille « droits_tables » (81, `79e266f1…` puis `c58e26d3cf2f938e22b5f9fc7cd45b8b`) ;
après `ventes_sur_dossier_bascule`, « déclencheurs » (69 `aa7a762c…` puis 70 `31f83f17445c6e1c5d04f6d92dafdde5`),
« fonctions » (203 `68fb1b62…` puis 204 `9dbbaf011e085b810dd069181df59a50`) et « droits des fonctions » (203 `9a52af9e…`
puis 204 `a2b5e8ad9d4bc00d03e94dadf6d280d1`) ; les cinq autres familles inchangées. En production, le texte reçu vérifié
par son empreinte : `droitsAcces.sql` entier, sans ses lignes de commentaire (53 876 caractères, `2f8b8661…`), ses 65
lignes justes, rien n'est resté ; les blocs EQ et VS de `rls.sql`, sans le contrôle EQ3 ni la mutation M-EQ2 (une
suppression et un retrait de droit, que l'outil retient), 0 en faute, 6 mutations sur 6 (HISTORIQUE.md, « LES DEUX
MIGRATIONS DE 23Q2Q2-Q3 ET VF8F EN PRODUCTION »).

**Appliqué le 29/10/2026 : `mentions_figees`, puis `iban_hors_des_parametres`** (espace client, étape A7a, ligne 51.5 :
la facture fige ses mentions ; A7-Q1 à A7-Q3, puis A7Q-Q1). La première, COLLÉE par le cabinet — le corps
d'`enregistrer_facture` supprime les lignes qu'il remplace —, porte la version de l'heure du collage, `20261029214359`,
et sa ligne d'historique rend `3951edd8840aa8e1a8f3b613bd0045a3` ; la seconde, appliquée ensuite par l'outil,
`20261029214732`, rend `582096c994fca10adc592f636aaeea77`. Leurs fichiers, préparés sous les versions provisoires
`20261028120000` et `20261028130000`, sont renommés à leur version, texte inchangé. Les trois contrôles, relus en
production le jour même : 161 fichiers, 161 migrations, `ebc55ced3b67e87916dd5bf155f31ebd` des deux côtés ; le socle
inchangé (80 instructions, `5d53eea2…`) ; l'inventaire, 2 210 objets, `9c98c43514b87cafedad6d2324cee799` des deux côtés
(2 167 avant) — vingt-neuf colonnes, onze contraintes, trois fonctions ; la contrainte remplacée, `enregistrer_facture`
et `enregistrer_parametres_facturation` changent sous leur nom. `signature.sql`, en production : « colonnes » 895
`05cda372…`, « contraintes » 681 `5ade7583…`, « fonctions » 207 `2a91cbe0…`, « droits des fonctions » 207 `6438f4dc…`,
les cinq autres inchangées — les valeurs de la réplique de l'étape munie des deux, où leurs essais sont passés entiers
(HISTORIQUE.md, « LES DEUX MIGRATIONS D'A7 EN PRODUCTION »).

**Appliqué le 30/10/2026 : `caisse`, puis `caisse_retrait_et_versement`** (ligne 26.6, étapes C1 et C1b ; HISTORIQUE.md,
« LA CAISSE EN PRODUCTION : LES DEUX MIGRATIONS ET LE DRAPEAU LEVÉ »). Sur l'accord du cabinet, `caisse` par l'outil
(version `20261030073812`, sa ligne d'historique `20bbd94ff38cf78b297896c697ffdaea`), puis `caisse_retrait_et_versement`,
collée par le cabinet (version `20261030123801`, `6104e62c7ed5ee81ce4f1c81c40eb5cd`) ; leurs fichiers quittent
`supabase/preparees/` pour entrer ici sous ces versions, textes inchangés, et le socle se régénère (la colonne
d'`ecritures_brouillon`, sa clé, sa contrainte et son index). Les trois contrôles, égaux des deux côtés : 163 fichiers et
163 migrations, `4f380da572afcd602eb480203ac5a898` ; le socle, 81 instructions, `5d636a96f2a2fb373d668da5c26f6554` ;
l'inventaire, 2 284 objets, `efbc0207c63081b484ebfc07eb7a538c`. `signature.sql` en production, avant (les neuf familles
d'après A7), après la première (« fonctions » et « droits des fonctions » 215, `866f0ee9…` et `94bc8f4a…`, les sept
autres déjà à leurs valeurs finales) et après la seconde : « colonnes » 911 `13d1263c3f4d08381411d33ccb2e3e72`,
« contraintes » 710 `ce4cd645805f61594330230eb9a69fa1`, « déclencheurs » 82 `86c12843…`, « fonctions » 217
`7372ffd259a85ef62b5a2bbb1ab2c780`, « droits des fonctions » 217 `8ea236a6697c3a1e57a1ec2a666dfa4b`, « index » 244
`9704c175…`, « policies » 161 `6e6e0706…`, « RLS » 82 `5fb5dc41…`, « droits des tables » 82 `36d97923…` — chaque fois
égales à celles d'une réplique de la production du jour (161 migrations, A7 comprise) munie des mêmes migrations, où
les essais de la caisse sont passés entiers.

**Appliqué le 30/10/2026 : `especes_sans_mouvement`** (ligne 26.6, étape C6 : le resserrement de la caisse ;
HISTORIQUE.md, « LA CAISSE : LE RESSERREMENT EN PRODUCTION (C6, LIGNE 26.6) »). Sur l'accord du cabinet, par l'outil :
version `20261030224203`, sa ligne d'historique `40e539ff4eb5da4062fd70c89a7e503a`, l'empreinte du fichier, fins de
ligne comprises ; sa garde de tête a trouvé le corps qu'elle exige (`16af5858…`). Le fichier quitte
`supabase/preparees/` pour entrer ici sous cette version, texte inchangé ; son retour arrière reste dans
`supabase/preparees/retour/`. La garde des encaissements rend `31fdfcc86b476669612b459555e94f13` ; aucun encaissement en
espèces n'est en base, aucun ne cite donc un crédit (relu après l'application). Les trois contrôles, égaux des deux
côtés : 164 fichiers et 164 migrations, `3a31b7307c5cbe1f33722786cf1ec7c2` ; le socle inchangé, 81 instructions,
`5d636a96f2a2fb373d668da5c26f6554` ; l'inventaire inchangé, 2 284 objets, `efbc0207c63081b484ebfc07eb7a538c` — la garde
change sous son nom. `signature.sql` en production : la seule famille « fonctions » change, 217 `7372ffd2…` puis
`3800368f333f960c6b366acc8a666531`, les huit autres inchangées — les valeurs de la réplique de l'étape munie d'elle, où
l'essai de la caisse, `rls.sql` et la batterie des encaissements sont passés entiers. Aucun essai n'est rejoué en
production : celui de la caisse écrit et retire des lignes, que l'outil retient.

**Préparé le 29/10/2026 (appliqué le 30/10/2026, ci-dessus) : `caisse`** (ligne 26.6, étape C1 : la caisse d'un dossier
BNC, MVP-D2).
Son fichier vit HORS de l'export, dans `supabase/preparees/`, sous une version PROVISOIRE, `20261029120000`, après
celles d'A7 : il crée une table, que `sauvegardeTables.test.ts` et `sauvegardeRelations.test.ts` exigeraient au plan de
sauvegarde du jour, et l'étape C2 l'y met, derrière son drapeau. Elle s'applique par l'outil — ni table, ni colonne, ni
donnée retirée ; le mot n'y paraît que dans les clés, les événements des déclencheurs et `tg_op` —, avec C2, jamais
avant. Le fichier entre alors ici sous la version que porte sa ligne d'historique, texte inchangé, et cette ligne doit
rendre `20bbd94ff38cf78b297896c697ffdaea` ; le socle se RÉGÉNÈRE (la colonne d'`ecritures_brouillon`, sa clé, sa
contrainte et son index) : 81 instructions, `5d636a96f2a2fb373d668da5c26f6554` des deux côtés, 80 avant. `socle.sql`
écarte depuis ce jour les déclencheurs de contrainte (contype « t »), que `pg_get_constraintdef` rend « TRIGGER … » et
qu'aucun `create table` n'accepte — la migration en pose trois sur `lignes_bancaires` — ; la production n'en a aucun sur
une table du socle, et rend toujours 80, `5d53eea2…`. Tant qu'elle n'est pas appliquée, l'export ne la porte pas, et ses
trois contrôles sont ceux de la production. Sur la réplique de l'étape (la production à 159 migrations, son historique
et ses neuf familles égaux à ceux de la production, relus le 29/10/2026), munie d'elle sous sa version provisoire, et
sur un miroir de l'export qui la porte avec le socle régénéré : 160 fichiers, 160 migrations,
`511623c998535817acf8933731c4fdb3` des deux côtés ; avec les deux d'A7, dans les trois ordres, 162,
`24972780cdd2e299994c9d1823cf65d1` (`5756720a…` avant A7Q-Q1, qui change le texte de `mentions_figees`). L'inventaire
compte 2 239 objets (`5593b39b1dc6c83adb9af83410259cbc`, des deux côtés ; 2 167 avant), 2 282 avec A7
(`fad54caa6f05492dfaacec2759190c44`) — seize colonnes, vingt-neuf contraintes (dont
les dix déclencheurs de contrainte, que le catalogue range aussi parmi elles), quatre index, douze déclencheurs, deux
policies, huit fonctions et la RLS de la table. `signature.sql` : les neuf familles changent — « colonnes » (866
`23b2bc60…` puis 882 `63eeb954a7edf0fdd2fb6592102c7a8d`), « contraintes » (670 `d63ab39f…` puis 699
`0ff69a21901c397707f773dfb3bc7708`), « déclencheurs » (70 `31f83f17…` puis 82 `86c12843b3544c3dae5e1e1767c7ba7e`),
« fonctions » (204 `9dbbaf01…` puis 212 `ebcdaf5dcba1f8a55d080755f86e5243`), « droits des fonctions » (204 `a2b5e8ad…`
puis 212 `ddcdda6933f81c9e51ec32b5d0b9b26a`), « index » (238 `b9aae28f…` puis 244 `9704c1759b5115786dc9fa0a1fb7d2ce`),
« policies » (159 `c6aae852…` puis 161 `6e6e070636b1770aaf5b955967753801`), « RLS » (81 `6450be96…` puis 82
`5fb5dc41656d97b950a8b000736361e0`) et « droits des tables » (81 `c58e26d3…` puis 82 `36d9792358e1c399ac1fccf6d7bcc642`)
— et reviennent à la production, historique compris, après son retour arrière ; les trois ordres avec A7 rendent une
même signature (HISTORIQUE.md, « LA CAISSE, EN BASE : LA MIGRATION `CAISSE` (C1, LIGNE 26.6) »).

**Préparé le 29/10/2026 (collé le 30/10/2026, ci-dessus) : `caisse_retrait_et_versement`** (ligne 26.6, étape C1b : le
retrait, le remplacement et le versement d'espèces). Son fichier vit HORS de l'export, dans `supabase/preparees/`, sous une version
PROVISOIRE, `20261029130000`, après celle de `caisse`, qu'il exige (sa garde de tête refuse une base sans elle). Il se
COLLE — le corps de ses deux fonctions retire les lignes du brouillon d'une opération retirée — : le texte à coller
vérifie son empreinte, refuse une seconde application et une base dont l'historique ne porte pas `caisse`, et pose la
ligne d'historique sous la version de l'heure du collage ; le fichier entre alors ici RENOMMÉ à cette version, texte
inchangé, avec `caisse` et l'étape C2, et sa ligne doit rendre `6104e62c7ed5ee81ce4f1c81c40eb5cd`, fins de ligne
ramenées à `\n`. Tant qu'il n'est pas collé, l'export ne le porte pas, et ses trois contrôles sont ceux de la
production. Sur la réplique de l'étape (la production à 159 migrations, son historique et ses neuf familles égaux à ceux
de la production, relus le 29/10/2026), munie de `caisse` puis de lui par l'outil sous sa version provisoire, et sur un
miroir de l'export qui porte les deux avec le socle régénéré de `caisse` : 161 fichiers, 161 migrations,
`467b06632f13f2f8b6934a3e82ea8685` des deux côtés ; collé (version `20261029192809`), le fichier renommé à sa version,
`e65694ca1227b8790131ea2d4715d8aa` des deux côtés ; avec les deux d'A7, dans les trois ordres, 163,
`ea2050ef82470daa3322fdbc0ef0ded4`. Le socle est celui de `caisse` (81 instructions, `5d636a96…`) : il ne touche aucune
table. L'inventaire compte 2 241 objets (`bd1bb32aab9a61a2c1cce99fd40a9ffe`, des deux côtés ; 2 239 avec `caisse`
seule), 2 284 avec A7 (`efbc0207c63081b484ebfc07eb7a538c`) — ses deux fonctions ; `refus_compte_de_bilan` et
`ecrire_mouvement_compte_bilan` changent sous leur nom. `signature.sql` : deux familles changent, « fonctions » (212
`ebcdaf5d…` puis 214 `35f11dc2312bae3b36591ea1c7f9ed11`) et « droits des fonctions » (212 `ddcdda69…` puis 214
`dba5babf0c9b5aac470f06fae25e7ded`), les sept autres inchangées ; collé ou appliqué par l'outil, la même signature ;
elles reviennent à celles d'après `caisse`, historique compris, après son retour arrière ; les trois ordres avec A7
rendent une même signature (HISTORIQUE.md, « LA CAISSE, EN BASE : LE RETRAIT, LE REMPLACEMENT ET LE VERSEMENT D'ESPÈCES
(C1B, LIGNE 26.6) »).

**Préparé le 30/10/2026 (appliqué le 30/10/2026, ci-dessus) : `especes_sans_mouvement`** (ligne 26.6, étape C6 : le
resserrement de la caisse — un encaissement en espèces ne cite aucun crédit du relevé). Son fichier vit HORS de
l'export, dans `supabase/preparees/`, sous une version PROVISOIRE, `20261030180000`, après celles de la caisse (20 736
caractères, 21 116 octets, 291 lignes, `40e539ff4eb5da4062fd70c89a7e503a`, ni barre oblique inverse ni retour chariot).
Il s'applique PAR L'OUTIL : ni `drop`, ni `delete from`, ni `truncate`, ni `grant` ni `revoke` — le mot de la
suppression n'y paraît que dans `tg_op = 'DELETE'`, comme dans la garde d'hier, que l'outil a passée le 27/10/2026 sans
demander de confirmation. Sa garde de tête exige le corps de la garde des encaissements que
`contre_passation_sur_mouvement_fige` a posé (`16af585818378356e7b4e58521dbe665`, la production), sinon elle refuse en
le disant — une seconde application aussi ; puis `create or replace function public.garder_encaissement_facture()` (OID,
propriétaire, droits et déclencheur gardés), sa définition d'hier au caractère près, une règle INSÉRÉE après celle qui
veut un crédit pour un encaissement et un débit pour une contre-passation : un encaissement de moyen « espèces » qui
cite un crédit (un mouvement de montant positif) se refuse en 23514, « Un encaissement en espèces ne cite aucun crédit
du relevé : il s'enregistre sans mouvement, et le dépôt des espèces en banque se classe à part. » — à l'insertion comme
au rattachement, de toute facture, le super-administrateur compris ; passent sa contre-passation (elle cite un débit) et
la restauration (une ligne INSÉRÉE par le super-administrateur sous son instant de création d'avant la transaction, la
porte de `garder_la_caisse`). Corps neuf : 14 813 caractères, `31fdfcc86b476669612b459555e94f13`. Le fichier entre ici
sous la version que portera sa ligne d'historique, texte inchangé, et cette ligne doit rendre `40e539ff…`. Son RETOUR
ARRIÈRE (`supabase/preparees/retour/20261030180100_retour_especes_sans_mouvement.sql`, 15 603 caractères,
`76a479a1f7bb39efe997b27b1440f2a8`) : sa garde de tête exige `31fdfcc8…`, puis la garde d'hier au caractère près, par
`create or replace` — rien ne s'y retire ; appliqué par l'outil, il pose sa propre ligne d'historique à la suite
(retirer celle de la migration serait une suppression, à accorder). Aucune donnée ne se perd, dans un sens ni dans
l'autre. Tant qu'elle n'est pas appliquée, l'export ne la porte pas, et ses trois contrôles sont ceux de la production
(163 fichiers, `4f380da5…` ; socle 81, `5d636a96…` ; inventaire 2 284, `efbc0207…`). Sur la réplique de l'étape (la
production du jour, 163 migrations, ses neuf familles égales à celles de la production, relues le 30/10/2026), munie
d'elle sous sa version provisoire, et sur un miroir de l'export qui la porte : 164 fichiers et 164 migrations, égaux nom
par nom (`b22c6cc8eb9209007eac89457a681c37` pour le miroir, un agrégat que la version réelle changera) ; le socle
inchangé (81 instructions, `5d636a96…`) ; l'inventaire inchangé (2 284 objets, `efbc0207…`) — la garde change sous son
nom. `signature.sql` : la seule famille « fonctions » change (217, `7372ffd2…` puis `3800368f333f960c6b366acc8a666531`),
les huit autres inchangées, « droits des fonctions » et « déclencheurs » compris ; elles reviennent toutes à la
production après le retour arrière, qu'une seconde application refuse comme la migration (HISTORIQUE.md, « LA CAISSE :
LE RESSERREMENT (C6, LIGNE 26.6) (PRÉPARÉE, PAS APPLIQUÉE) »).

**Préparé le 31/10/2026, PAS ENCORE APPLIQUÉ : `champs_bnc_du_fec`** (ligne 26.6, étape e, lot FEC22b ; MVP-D5 : les
quatre champs du FEC d'un BNC en trésorerie, figés à la validation). Son fichier vit HORS de l'export, dans
`supabase/preparees/`, sous une version PROVISOIRE, `20261031180000` (55 132 caractères, 56 011 octets, 788 lignes,
`844d59be0fa50951dab41e54bc318f77`, ni barre oblique inverse ni retour chariot ; amendé le 01/11/2026 : les quatre
postes neufs de la 2035, étape 2035S1, dans ses listes fermées — HISTORIQUE.md, « LE FEC D'UN BNC : LES QUATRE POSTES
NEUFS DE LA 2035 DANS LES LISTES FERMÉES (FEC22B ET LE FILET) »). Il s'applique PAR L'OUTIL : ni `drop`,
ni `delete from`, ni `truncate`, ni `grant` ni `revoke` — « DELETE » n'y vient que du `tg_op` de la garde G5 reprise,
« dropped » que d'`attisdropped`, comme dans `caisse`. Sa garde de tête exige les corps que l'export laisse à
`valider_exercice` (`d241891f…`, `validation_des_ventes_facturees`), `empreinte_exercice` (`3e095e9b…`,
`report_des_soldes`) et `garder_lignes_de_la_vente_facturee` (`905446cc…`, `virement_mixte`), et refuse une seconde
application ; puis cinq colonnes nulles sur `ecritures_brouillon` (`date_reglement`, `mode_reglement`,
`nature_operation`, `poste_rattache`, `identification_client`) et une contrainte, `ecritures_brouillon_champs_bnc_du_fec`,
qui prolonge `ecritures_brouillon_validation_complete` sans la réécrire — un poste sur un produit (classe 7) s'il se
range sous une recette, sur une charge (classe 6) sous une dépense, les débours (AB) et les honoraires rétrocédés (AC)
compris, cases qui se retranchent des recettes et ne reçoivent qu'une dépense (`cadreCompatible`, lib/cases2035.ts,
depuis la 2035 corrigée du 31/10/2026) ; puis les trois fonctions par `create or
replace` (OID, propriétaire, droits et déclencheurs gardés), chacune celle d'hier au caractère près hors de ce qu'elle
ajoute (`champsBncFiges.test.ts` le défait et compare) — corps neufs `1827b6b7…` (hier `a7844d5c…`, sans les quatre
postes), `d5221142…`, `52320c1e…`. Le fichier entre ici sous la version que portera sa ligne d'historique, texte
inchangé, et cette ligne doit rendre `844d59be…` ; le socle se RÉGÉNÈRE (les cinq colonnes et la contrainte dans le
`create table` d'`ecritures_brouillon`). Son RETOUR ARRIÈRE
(`supabase/preparees/retour/20261031180100_retour_champs_bnc_du_fec.sql`, 29 292 caractères,
`21338634a5c1d62fe0a88008e3043bb2`) : sa garde de tête exige les trois corps neufs et refuse dès qu'une ligne porte l'un
des champs (il détruirait ce qu'une validation a figé), puis les trois fonctions d'hier au caractère près et, en
dernier, la contrainte et les cinq colonnes RETIRÉES — destructif : il se présente au cabinet et se colle. Tant que la
migration n'est pas appliquée, l'export ne la porte pas, et ses trois contrôles sont ceux de la production (164
fichiers, `3a31b730…` ; socle 81, `5d636a96…` ; inventaire 2 284, `efbc0207…`). Sur la réplique de l'étape (la
production du jour, 164 migrations, ses neuf familles égales à celles de la production), munie d'elle sous sa version
provisoire — le texte amendé le 01/11/2026, appliqué comme l'outil après que son retour eut défait celui du 31/10 — :
165 migrations, `418935203b1fd624c805202564786868` (un agrégat que la version réelle changera) ; côté base, le socle, 81
instructions, `bfe9dce858d27e4520ef875e4f7f9515`, celui que le socle régénéré devra rendre ; l'inventaire, 2 290
objets, `98bfa4c11a8f57a65b68501ad7192c9c` — cinq colonnes et une contrainte : il compte des noms, l'amendement ne le
change pas. `signature.sql` : trois familles changent, « colonnes » (911 `13d1263c…` puis 916
`821f83873fb42961174db84bb7076099`), « contraintes » (710 `ce4cd645…` puis 711 `bb3381738da8da2d0f55e7f5ca2e389d`) et
« fonctions » (217, `3800368f…` puis `ca4328088b4fb7877fbd4b97ed2ac1b7`), les six autres inchangées, « droits des
fonctions » et « déclencheurs » compris ; elles reviennent toutes à la production après le retour arrière, qu'une
seconde application refuse comme la migration. Le texte du 31/10, sans les quatre postes, rendait « contraintes »
`52e83bda…`, « fonctions » `3e97b806…`, l'historique `fce74e5f…` et le socle `780ac3ed…`, ceux-là confrontés aussi à un
miroir de l'export qui la portait, le socle régénéré ; ce miroir n'a pas été remonté pour l'amendement.
Un exercice validé avant elle se vérifie encore après elle, et après son retour arrière : l'empreinte n'ajoute son champ
qu'à une ligne qui porte l'un des cinq (HISTORIQUE.md, « LES QUATRE CHAMPS DU FEC D'UN BNC, EN BASE (FEC22B) (PRÉPARÉE,
PAS APPLIQUÉE) »).

**Préparé le 31/10/2026, PAS ENCORE APPLIQUÉ : `paiement_par_la_caisse`** (ligne 26.6, étape C8 : le paiement d'une pièce
par la caisse, et la caisse bornée par son ouverture ; MVP-D2, CAISSE-Q4). Son fichier vit HORS de l'export, dans
`supabase/preparees/`, sous une version PROVISOIRE, `20261031120000`, après les trois migrations de la caisse, qu'il exige
(73 755 caractères, 74 881 octets, 1 142 lignes, `0accdea9c4c444e318cf8ef74825f37f`, ni barre oblique inverse ni retour
chariot ; corrigé le 01/11/2026 par la relecture de C8 et C9 — le reste au centime d'un paiement, la pièce supprimée sous
la contrepartie de son paiement : HISTORIQUE.md, « LA CAISSE : LA RELECTURE DE C8 ET C9, ET SES CORRECTIONS » ; les
agrégats de la réplique relevés plus bas sont ceux du texte du 31/10, ceux d'après les trois migrations du jour sont au
paragraphe du filet). Il s'applique PAR L'OUTIL : ni `drop`, ni `delete from`, ni `truncate` ; ses `revoke` ne retirent que les droits
que Postgres donne d'office aux trois fonctions qu'il crée, comme ceux de `caisse` ; le mot de la suppression n'y paraît
que dans `tg_op = 'DELETE'` et les événements d'un déclencheur. Sa garde de tête refuse une seconde application, une base
sans les trois migrations de la caisse, et dix-huit fonctions (la dernière, `encaissement_justifie_son_mouvement`, depuis la relecture) qui ne seraient plus à l'empreinte relue en production le
31/10/2026 ; puis quatre corps par `create or replace` (`premier_jour_negatif_de_la_caisse`, `garder_la_caisse`,
`garder_ecriture_de_caisse`, `enregistrer_operation_caisse` : OID, propriétaire, droits et déclencheurs gardés), trois
fonctions neuves (`regler_piece_par_la_caisse`, exécutable par un compte connecté ; `garder_piece_payee_par_la_caisse` et
`garder_caisse_depuis_l_ouverture`, par personne) et deux déclencheurs (`pieces_payees_par_la_caisse`,
`lignes_bancaires_sur_la_caisse_depuis_l_ouverture`) ; aucune table, colonne, contrainte ni policy. Le fichier entre ici
sous la version que portera sa ligne d'historique, texte inchangé, et cette ligne doit rendre `0accdea9…` ; le drapeau
`PAIEMENT_PAR_LA_CAISSE_EXPORTE` se lève dans le même commit. Son RETOUR ARRIÈRE
(`supabase/preparees/retour/20261031120100_retour_paiement_par_la_caisse.sql`, 30 868 octets,
`bdca96f15c0c605fe3b7c6da2d0c2842`) : sa garde de tête exige les sept corps de la migration à leur empreinte et refuse dès
qu'un paiement par la caisse existe ; il rend les quatre corps d'hier et retire les trois fonctions et les deux
déclencheurs — des objets, à accorder par le cabinet, et à coller avec sa ligne d'historique. Tant qu'elle n'est pas
appliquée, l'export ne la porte pas, et ses trois contrôles sont ceux de la production (164 fichiers, `3a31b730…` ; socle
81, `5d636a96…` ; inventaire 2 284, `efbc0207…`). Sur la réplique de l'étape (la production du jour, 164 migrations, ses
neuf familles égales à celles que la production a rendues le 30/10/2026), munie d'elle sous sa version provisoire, et sur
l'export qui la porte — le fichier DÉPLACÉ de `supabase/preparees/`, le drapeau levé, la suite entière verte, en
simulation — : 165 fichiers et 165 migrations, `5c171d4ab4fdbfe00c5b7ef83db7afad` des deux côtés (un agrégat que la
version réelle changera) ; le socle inchangé (81 instructions, `5d636a96…`) ; l'inventaire 2 289 objets
(`af6df144d2048842edf7620ad28d1f81`, des deux côtés) — trois fonctions et deux déclencheurs. `signature.sql` : trois
familles changent, « déclencheurs » (82 `86c12843…` puis 84 `8f00438b06152d6c2db2f18b5c6fdea7`), « fonctions » (217
`3800368f…` puis 220 `e2fc90560453b3e5a2c296a2f5b25c5f`) et « droits des fonctions » (217 `8ea236a6…` puis 220
`410d7470d418786fde9f2db4ebcd9ef7`), les six autres inchangées ; elles reviennent toutes à la production après le retour
arrière, qu'une seconde application refuse comme la migration (HISTORIQUE.md, « LA CAISSE : LE PAIEMENT D'UNE PIÈCE PAR
LA CAISSE, EN BASE (C8, LIGNE 26.6) »).

**Préparé le 01/11/2026, PAS ENCORE APPLIQUÉ : `validation_des_paiements_par_la_caisse`** (ligne 26.6 ; la relecture de
C8 et C9, le défaut 1 : le filet de la validation). Son fichier vit HORS de l'export, dans `supabase/preparees/`, sous une
version PROVISOIRE, `20261101100000` (42 854 caractères, 43 470 octets, 617 lignes, `7c098f630a75b54fe66d305390b20155`,
ni barre oblique inverse ni retour chariot), APRÈS C8 et FEC22b, qu'il exige. Il s'applique PAR L'OUTIL : une seule
définition, `valider_exercice` par `create or replace`, le corps que FEC22b lui laisse (`1827b6b7…`, que sa garde de tête
exige) plus un refus (23514) juste avant que la fonction n'écrive — un paiement vivant de l'exercice par la caisse dont la
contrepartie entière manque au brouillon ; corps neuf `02750f93…`. Son RETOUR ARRIÈRE
(`supabase/preparees/retour/20261101100100_retour_validation_des_paiements_par_la_caisse.sql`, 36 867 octets,
`46be291b924bdb50c6eb21a72d68eb51`) exige ce corps neuf et rend le corps, le commentaire et les droits de FEC22b ; rien
n'est retiré. Le jour de l'application : C8, puis FEC22b, puis lui, chacun par l'outil, puis les trois contrôles de
l'export. Sur la réplique de FEC22b, depuis l'état de la production (164 migrations, `3a31b730…`), les trois appliquées
dans cet ordre : le socle 81 instructions, `bfe9dce8…` (celui que le socle régénéré devra rendre) ; l'inventaire 2 295
objets, `5ac4309b…` ; `signature.sql` : « colonnes » 916 `821f8387…`, « contraintes » 711 `bb338173…`, « déclencheurs »
84 `8f00438b…`, « fonctions » 220 `e3cc1631…`, « droits des fonctions » 220 `410d7470d418786fde9f2db4ebcd9ef7`, les quatre
autres familles celles de la production (HISTORIQUE.md, « LA CAISSE : LA RELECTURE DE C8 ET C9, ET SES CORRECTIONS », « LE
FEC D'UN BNC : LES QUATRE POSTES NEUFS DE LA 2035 DANS LES LISTES FERMÉES (FEC22B ET LE FILET) »). Les « droits des
fonctions » sont ceux des trois migrations appliquées par le PROPRIÉTAIRE des tables, comme l'outil les applique en
production : relevés le 01/11/2026 sur le modèle « apres » du banc du leurre ; la valeur `1f3389b2…` notée d'abord venait
d'une application par le super-utilisateur de la réplique, sous qui les fonctions neuves ne reçoivent pas les droits par
défaut du schéma (HISTORIQUE.md, « LE BANC DU LEURRE SUR LES ESSAIS DU 01/11/2026 (C8, FEC22B, LE FILET) »).

**Préparé le 01/11/2026, PAS ENCORE APPLIQUÉ : `caisse_du_client`** (ligne 26.6, étape C10 : le droit « Caisse » d'un accès
client et la saisie des espèces par le praticien ; MVP-D2, CAISSE-Q1, CAISSE2-Q2 et Q3). Son fichier vit HORS de l'export,
dans `supabase/preparees/`, sous une version PROVISOIRE, `20261101200000` (62 836 caractères, 64 071 octets, 942 lignes,
`fcc9540203b6f919b20024ef4b630ffa`, ni barre oblique inverse ni retour chariot), APRÈS C8, FEC22b et le filet, qu'il exige
(sa garde de tête épingle vingt-deux corps, dont `valider_exercice` tel que le filet le laisse, `02750f93…`). Il
s'applique PAR L'OUTIL : ni `drop`, ni `delete`, ni `truncate` ; ses `revoke` ne retirent que les droits que Postgres donne
d'office aux six fonctions qu'il crée. Ce qu'il pose : deux colonnes (`memberships.droit_caisse`, booléen non nul faux par
défaut ; `dossiers.categorie_recettes_client`, nulle, sans clé étrangère) ; cinq corps par `create or replace`
(`client_du_dossier`, `droits_sur_le_dossier`, `changer_droits_acces` à trois paramètres, `qui_ecrit_la_caisse`,
`enregistrer_operation_caisse` : OID, propriétaire et droits gardés) ; six fonctions neuves (`gere_la_caisse`,
`changer_droits_acces` à quatre paramètres et `caisse_du_client`, exécutables par un compte connecté ; trois gardes,
`garder_droit_caisse`, `garder_statut_tva_de_la_caisse`, `garder_categorie_recettes_client`, par personne) ; trois
déclencheurs APRÈS la ligne (`memberships_droit_caisse`, `dossiers_statut_tva_de_la_caisse` — sur toute mise à jour qui
CHANGE le statut, la clause `when` —, `dossiers_categorie_recettes_client`) ; une policy PERMISSIVE de lecture,
`operations_caisse_lecture_caisse` (`for select to authenticated using (client_du_dossier(dossier_id, 'caisse'))`) — UNE
POLICY QUI OUVRE UNE LECTURE AU CLIENT, à accorder par le cabinet avant l'application. Le fichier entre ici sous la version
que portera sa ligne d'historique, texte inchangé, et cette ligne doit rendre `fcc95402…`. Son RETOUR ARRIÈRE
(`supabase/preparees/retour/20261101200100_retour_caisse_du_client.sql`, 24 352 caractères, 24 664 octets, 445 lignes,
`297863ca77affe5103f23821dce374b5`) : sa garde de tête exige les onze corps de la migration à leur empreinte, et refuse
tant qu'un accès porte la case ou qu'un dossier porte une nature ; il rend les cinq corps d'hier et les commentaires de
production, puis retire la policy, les trois déclencheurs, les six fonctions et les deux colonnes — DESTRUCTIF dès
qu'une case est cochée, à accorder, et à coller avec sa ligne d'historique. Tant qu'elle n'est pas appliquée, l'export ne
la porte pas, et ses trois contrôles sont ceux de la production (164 fichiers, `3a31b730…` ; socle 81, `5d636a96…` ;
inventaire 2 284, `efbc0207…`). Sur la réplique de l'étape (la production du jour, `f_prod164`, munie de C8, de FEC22b et
du filet, puis d'elle, chacune par le PROPRIÉTAIRE des tables, comme l'outil, avec sa ligne d'historique), et sur l'export
qui porte les quatre — leurs fichiers DÉPLACÉS de `supabase/preparees/`, en simulation — : la dérive, 168 fichiers et 168
migrations, `6ee2379c9b9e581a51b886b6390a7328` des deux côtés (un agrégat que les versions réelles changeront ; 167,
`601c8e9c…`, avec les trois seules) ; le socle inchangé par elle (81 instructions, `bfe9dce8…` côté base avant comme après
elle — la régénération que FEC22b demande reste la sienne) ; l'inventaire 2 307 objets, `93edc60a9d6ed80c3dabb0e988ab9db8`
côté base (2 295 avec les trois), douze de plus — deux colonnes, trois déclencheurs, une policy, six fonctions —, le même
écart côté fichiers (2 290 puis 2 302 : les cinq colonnes de FEC22b sur `ecritures_brouillon` y manquent tant que le socle
n'est pas régénéré). `signature.sql`, après les quatre : « colonnes » 918 `ccc284d4af552aa42cf281a0fd944812`,
« contraintes » 711 `bb338173…` (inchangée), « déclencheurs » 87 `0d648fb17f5ba5c89af25fd1664f4a92`, « droits des
fonctions » 226 `5e15c24f2782c3ee706160ad705fd6d2`, « droits des tables » 82 `36d97923…`, « fonctions » 226
`f8f50bb44dfa2d4782f836711a4e7b2d`, « index » 244 `9704c175…`, « policies » 162 `c881b044ef658f79d6048a7dbb6b5870`,
« rls » 82 `5fb5dc41…` ; elles reviennent à celles des trois après le retour arrière, qu'une seconde application refuse
comme la migration (HISTORIQUE.md, « LA CAISSE : LE DROIT « CAISSE », EN BASE (C10, LIGNE 26.6) (PRÉPARÉE, PAS
APPLIQUÉE) »). Le jour de l'application : C8, FEC22b, le filet, puis elle, chacune par l'outil, puis les trois contrôles ;
puis `caisse.sql`, `droitsAcces.sql` et `rls.sql` se jouent en production, entiers.

**Appliquées le 02/11/2026**, sur l'accord du cabinet, dans cet ordre, chacune par l'outil et à l'empreinte de son
fichier (la ligne d'historique relue, les retours chariot écartés) : `20261102075951_paiement_par_la_caisse`
(`0accdea9…`), `20261102080337_champs_bnc_du_fec` (`844d59be…`), `20261102080758_validation_des_paiements_par_la_caisse`
(`7c098f63…`), `20261102081129_caisse_du_client` (`fcc95402…`) ; leurs fichiers passent de `supabase/preparees/` (où ne
restent que les retours arrière et leur dossier) à l'export, textes inchangés. Les trois contrôles : la dérive, 168
fichiers et 168 migrations, `86d12ffbfdb9232f57b4989c7b161548` des deux côtés ; le socle, 81 instructions,
`bfe9dce858d27e4520ef875e4f7f9515` des deux côtés — la seule instruction changée, le `create table` d'`ecritures_brouillon`,
reçoit les cinq colonnes de FEC22b et sa contrainte sous le rendu de la production ; l'inventaire, 2 307 objets,
`93edc60a9d6ed80c3dabb0e988ab9db8` des deux côtés. `signature.sql` en production rend les neuf familles de la réplique
ci-dessus, au caractère près. Les essais en production : les blocs CP et CC de `rls.sql`, d'un seul appel (26 074
caractères reçus, `7eeef8bb…`, le texte construit), 9 lignes de verdict, 0 en faute, 5 mutations sur 5 qui mordent ;
`validationDesPaiementsParLaCaisse.sql` entier, plus une ligne TEXTE (17 183 caractères, `3981c03f…`), 13 verdicts sur
13 ; rien n'est resté. Comme `caisse.sql` le 30/10/2026, `caisse.sql` et `droitsAcces.sql` ne sont PAS rejoués en
production : la production rend les neuf familles de la réplique où ils sont passés entiers, le corps de chaque fonction
compris (HISTORIQUE.md, « LA CAISSE ET LE FEC D'UN BNC EN PRODUCTION : LES QUATRE MIGRATIONS DU 02/11/2026 »).

**Préparé le 02/11/2026, APPLIQUÉ, COLLÉ PAR LE CABINET LE 03/11/2026 (version `20261103114023`) : `sens_des_regles_ignorees`** (REGLES-Q1 : une règle « toujours ignorer »
retient le sens du mouvement qui l'a créée, et `rapprocher_cotisation` refuse un mouvement ignoré). Son fichier vit HORS
de l'export, dans `supabase/preparees/`, sous une version PROVISOIRE, `20261102120000` (17 772 caractères, 18 227 octets,
270 lignes, `5dd503780f887d06379bffe81b847325`, ni barre oblique inverse ni retour chariot). Il SE COLLE dans l'éditeur SQL
de Supabase, dans une transaction, avec sa ligne d'historique : son texte retire la clé unique d'hier (`drop constraint
regles_bancaires_ignorees_dossier_id_motif_key`, remplacée dans la même transaction par une clé qui admet tout ce qu'elle
admettait), et le corps de `rapprocher_cotisation` supprime des écritures, comme hier. Ce qu'il pose : la colonne
`regles_bancaires_ignorees.sens` (texte nul, sans valeur par défaut ; nulle, les deux sens — toute règle d'avant) et sa
contrainte `regles_bancaires_ignorees_sens` (« encaissement » ou « decaissement ») ; la clé
`regles_bancaires_ignorees_unique`, UNIQUE NULLS NOT DISTINCT (dossier_id, motif, sens) ; `rapprocher_cotisation` par
`create or replace`, le corps d'hier (`a2a5c675…`, que sa garde de tête exige) plus un refus (22023) entre celui d'un
mouvement classé et celui du zéro — corps neuf `bf920662bc500bc4fcf23aba0ce829e3`, droits gardés. Ni policy, ni droit, ni
déclencheur. Son RETOUR ARRIÈRE (`supabase/preparees/retour/20261102120100_retour_sens_des_regles_ignorees.sql`, 12 049
caractères, 12 289 octets, 213 lignes, `1c7503e300945abf88665aff2e039502`) exige le corps neuf, se refuse tant qu'un motif
d'un dossier porte plus d'une règle, rend le corps et la clé d'hier, puis retire les deux contraintes et la colonne —
DESTRUCTIF (le sens des règles créées entre-temps), à accorder, et à coller avec sa ligne d'historique ; l'application, son
drapeau baissé, le précède. Tant qu'il n'est pas appliqué, l'export ne le porte pas, et ses trois contrôles sont ceux de la
production (168, `86d12ffb…` ; socle 81, `bfe9dce8…` ; inventaire 2 307, `93edc60a…`). Sur la réplique de l'étape (la
production du jour : `f_prod164` munie des quatre migrations du 02/11/2026 par le PROPRIÉTAIRE des tables, chacune avec sa
ligne d'historique — 168 migrations, `86d12ffb…`, et les neuf familles de `signature.sql` de la production), munie de lui
comme l'outil, puis par le texte même à coller, en fins de ligne `\n` comme en `\r\n` (la ligne d'historique rend
`5dd50378…` dans les trois cas) : son essai `sensDesReglesIgnorees.sql` 20 verdicts sur 20, EN ATTENTE sans lui, ses neuf
mutations de la migration tuées ; `rls.sql` entier, 90 invariants à 0 en faute, 68 mutations sur 68, la même sortie
qu'avant lui ; `cotisationRapprochee.sql` et `laBaseLitLePlan.sql` (sur le jeu de départ du banc), `cotisationPersonnelle.sql`,
`ecrituresVentesFacturees.sql` et `retraitPaiementPersonnel.sql` : la même sortie avant et après, aucune faute.
`signature.sql` après lui : « colonnes » 919 `2848a5f98f19cf994666807b3e6fa72c`, « contraintes » 712
`e06f758dde80a1733fcbd79f77d9d982`, « déclencheurs » 87 `0d648fb1…`, « droits des fonctions » 226 `5e15c24f…`, « droits
des tables » 82 `36d97923…`, « fonctions » 226 `b8f2981724702535ba4d39fc7d56ba92`, « index » 244
`b4ac00a714c13f87220f1f6f238449c5`, « policies » 162 `c881b044…`, « rls » 82 `5fb5dc41…` — quatre familles changent
(colonnes, contraintes, fonctions, index) ; elle revient à celle de la production après le retour arrière, qu'une seconde
application refuse comme la migration. Côté base, après lui : la dérive 169 migrations (`bb040e67…` sous la version
provisoire, qu'un collage changera) ; l'inventaire 2 309 objets, `ee3f607f83b57293ac1e6f5450e2eeba` (la colonne et la
contrainte du sens) ; LE SOCLE, 81 instructions, `cea19cff4e8ac063dad556e140530a31` : `regles_bancaires_ignorees` est
l'une des douze tables nées hors migration, et son `create table` (supabase/schema/socle/1_tables_sans_migration.sql)
change — la colonne et ses deux contraintes, la clé d'hier partie. Le socle N'EST PAS touché aujourd'hui : le jour de
l'application, cette instruction se RE-REND depuis la base de la production, et le socle doit rendre cette empreinte des
deux côtés. Ce jour-là : le collage, la ligne d'historique relue à l'empreinte du fichier (les retours chariot écartés), le
fichier dans l'export sous sa version, le socle re-rendu, les trois contrôles ; `sensDesReglesIgnorees.sql` et `rls.sql`
en production ; puis `SENS_DES_REGLES_IGNOREES_EXPORTE` levé et `types.ts` basculé (`sens` obligatoire) (HISTORIQUE.md,
« LE SENS DES RÈGLES « TOUJOURS IGNORER » ET LA COTISATION D'UN MOUVEMENT IGNORÉ, EN BASE (REGLES-Q1) (PRÉPARÉE, PAS
APPLIQUÉE) »).
**Collé le 03/11/2026** par le cabinet dans l'éditeur SQL de Supabase, depuis un téléphone, avec sa ligne d'historique —
après `facture_dates_centimes_mention_tva` (`20261102112003`, par l'outil), qui ne touche ni `regles_bancaires_ignorees` ni
`rapprocher_cotisation`. La ligne `20261103114023` : un seul texte, 18 042 caractères bruts — les 17 772 du fichier et 270
retours chariot, un par ligne —, `5dd50378…` une fois les retours chariot écartés, l'empreinte du fichier, qui entre dans
l'export sous cette version, texte inchangé (`\n`). Le corps de `rapprocher_cotisation` porte aussi les `\r\n` du collage :
`md5(replace(prosrc, chr(13), ''))` rend `bf920662…`, le corps neuf, et `signature.sql`, qui ramène les `\r\n` à `\n`, le
compte comme tel. Le socle re-rendu depuis la production : la seule instruction changée, le `create table` de
`regles_bancaires_ignorees` (la colonne `sens`, `regles_bancaires_ignorees_unique` et `regles_bancaires_ignorees_sens` ; la
clé d'hier partie). Les trois contrôles, en production (des lectures du catalogue et de l'historique) et dans l'export : la
dérive, 170 fichiers et 170 migrations, `ccbeaaba1a6ffb577e33d7dd9fec89ef` des deux côtés ; le socle, 81 instructions,
`cea19cff4e8ac063dad556e140530a31` des deux côtés ; l'inventaire, 2 309 objets, `ee3f607f83b57293ac1e6f5450e2eeba` des deux
côtés — les valeurs de la réplique de la préparation. `signature.sql` en production : « colonnes » 919 `2848a5f9…`,
« contraintes » 712 `e06f758d…`, « déclencheurs » 87 `0d648fb1…`, « droits des fonctions » 226 `5e15c24f…`, « droits des
tables » 82 `36d97923…`, « fonctions » 226 `74ad96403aca12fb879bae86e3558685`, « index » 244 `b4ac00a7…`, « policies » 162
`c881b044…`, « rls » 82 `5fb5dc41…`. Les huit premières sont celles que la préparation annonçait ; « fonctions » n'est ni
`b8f29817…` (REGLES seule sur la production à 168) ni `0cb2485a…` (la facture seule) : elle porte les deux. Une réplique de
la production du jour le prouve, famille par famille : `regles_prod168` (la production à 168, ses neuf familles relues)
copiée, munie de la facture comme l'outil (sous sa version réelle, par le propriétaire des tables : « fonctions »
`0cb2485a…`, les huit autres inchangées), puis du COLLAGE tel que le cabinet l'a fait — la transaction, le texte, la ligne
d'historique sous `20261103114023`, le tout en `\r\n`, par le propriétaire des tables : la même ligne d'historique (un
texte, 18 042 caractères, `5dd50378…`), le même corps (`bf920662…`, ses retours chariot compris), la dérive 170 `ccbeaaba…`,
le socle 81 `cea19cff…`, l'inventaire 2 309 `ee3f607f…`, et les neuf familles de la production au caractère près
(HISTORIQUE.md, « LE SENS DES RÈGLES « TOUJOURS IGNORER » EN PRODUCTION (REGLES-Q1) »). `SENS_DES_REGLES_IGNOREES_EXPORTE`
est levé et `types.ts` basculé (`sens` obligatoire) dans le même commit ; le retour arrière reste dans
`supabase/preparees/retour/`, inchangé (il exige `bf920662…`).

**Préparé le 31/10/2026, repris le 02/11/2026 pour FACTURE-Q1, APPLIQUÉ PAR L'OUTIL LE 02/11/2026 (version `20261102112003`) :
`facture_dates_centimes_mention_tva`** (la correction de la facture : la date dans l'ordre de sa série, le demi-centime
d'une ligne, la mention de TVA). Son fichier, préparé dans `supabase/preparees/` sous la version provisoire `20261102130000`,
est entré dans l'export sous sa version, texte inchangé (18 818 caractères,
19 253 octets, 259 lignes, `1be629b4cae0dbf4e9f01fef8c09067b`, ni barre oblique inverse ni retour chariot). Il passe PAR
L'OUTIL : deux fonctions remplacées sous leur nom, aucune table, colonne, donnée, policy ni droit ; aucune instruction de
suppression — le mot n'y paraît que dans `tg_op = 'DELETE'`, que le détecteur d'`apply_migration` laisse passer (mesuré le
09/10/2026). `centimes_ligne_facture` calcule sur les décimaux exacts, le demi éloigné de zéro (corps `c693e499…`) ;
`garder_factures_validees`, la garde d'hier au caractère près plus quatre variables et un bloc (corps
`d79a5f95f74afe0077049c4b2531ebe3`), refuse à la validation, en 22023 : une facture d'un dossier au statut de TVA à préciser
ou exonéré sans article, À UN ACCÈS « VENTES » SEULEMENT (FACTURE-Q1, tranchée le 02/11/2026 contre la recommandation qui
la refusait à tout auteur ; FACTURE-Q2) ; pour tout auteur, la mention de TVA absente (FACTURE-Q3), une date à venir, une
date antérieure à la plus récente de la série. Sa garde de tête exige les deux corps de la production du jour
(`e3dfa6dc…`, `9b5b63d7…` — ceux du 31/10/2026 : les quatre migrations du 02/11/2026 n'y touchent pas), un seul nom de
chaque, les colonnes de `mentions_figees`. Son RETOUR ARRIÈRE
(`supabase/preparees/retour/20261102130100_retour_facture_dates_centimes_mention_tva.sql`, 7 986 caractères, 8 126 octets,
158 lignes, `a4e13fd28c7f1ff6f13eda7ba0b4bce3`) exige les deux corps neufs et rend ceux d'hier ; il ne retire rien. Avant
lui, les trois contrôles étaient ceux de la production à 168 migrations (`86d12ffb…` ; socle 81, `bfe9dce8…` ; inventaire
2 307, `93edc60a…`). Sur la réplique de l'étape (`f_prod164` munie des quatre migrations
du 02/11/2026 par le propriétaire des tables, chacune avec sa ligne d'historique : 168 migrations, `86d12ffb…`, les neuf
familles de `signature.sql` de la production), munie de lui comme l'outil : `factures.sql` 145 verdicts sur 145 avant et
après lui — le client « Ventes » refusé (107), le cabinet qui valide encore (M107, 107a, et le chef du cabinet jetable,
58), l'avoir du client non jugé (107c) —, ses treize mutations de la migration tuées, dont le texte du 31/10/2026 (le
cabinet refusé) ; les 65 autres essais, la même sortie avant et après lui hors de `encaissementsFactures` 100 (le centime
exact) et des débuts d'identifiants tirés de `transmissionsFactures` (`devis.sql` impossible sans ses migrations,
`sensDesReglesIgnorees.sql` en attente de la sienne, `ventesClient.sql` 0c en faute avant comme après, et déjà sur la tête
— la liste des fonctions sous `gere_les_ventes` a grandi) ; `rls.sql` entier, 90 invariants à 0 en faute, 68 mutations
sur 68, la même sortie avant et après ;
`validationExercice.sql` (`psql -1`) 246 sur 246 ; le banc du leurre SÛR sur les sept essais adaptés, avant et après.
`signature.sql` après lui : seule la famille « fonctions » change, 226 `0cb2485a94079136bf8b079de323d1a5` ; les huit
autres, celles de la production. Côté base, après lui : la dérive 169 migrations, `e6ebaf63b709ab922684eb5da62f7e9d` sous
la version provisoire (l'export et ce fichier rendent la même) ; le socle et l'inventaire inchangés (81, `bfe9dce8…` ;
2 307, `93edc60a…`). Le retour arrière ramène la signature à celle de la production ; une seconde application, et le retour
sans la migration, se refusent par leur garde, rien d'écrit. Le jour de l'application, dans la même heure : la lecture du
jour (des booléens), la migration par l'outil, le fichier dans l'export sous sa version, les trois contrôles, `factures.sql`
en production, les trois Edge Functions qui recopient `calculerLigne` (`send-email`, `plateforme-agreee`,
`superpdp-emit`) redéployées, et la fusion du front (HISTORIQUE.md, « LA FACTURE : LA DATE DANS L'ORDRE DE SA SÉRIE, LE
DEMI-CENTIME ET LA MENTION DE TVA, REPRISE POUR FACTURE-Q1 (PRÉPARÉE, PAS APPLIQUÉE) »).
**Appliqué le 02/11/2026** par `apply_migration` : la ligne d'historique `20261102112003`, `1be629b4…` et 18 818
caractères, celles du fichier ; la lecture du jour d'avant, vraie hors du booléen du dossier du client (six factures F2026
du 09 et du 10/09/2026, qui feraient tomber le bloc SI de `rls.sql`, daté du 10/01/2026 dans la même série : l'essai se
corrige à part) ; `signature.sql` en production après lui, la famille « fonctions » seule changée, 226 `0cb2485a…`, la
valeur de la réplique, les huit autres inchangées ; les trois contrôles : la dérive, 169 fichiers et 169 migrations,
`e5863aa7271b53077d6ac388619e1209` des deux côtés ; l'inventaire inchangé (2 307, `93edc60a…`) ; le socle, qu'il ne touche
pas, inchangé avec la signature (HISTORIQUE.md, « LA FACTURE : LA MIGRATION EN PRODUCTION (FACTURE-Q1) »).

**Appliqué le 04/11/2026 : `correction_du_paiement_par_la_caisse`, version `20261104133623`** (C12B-Q1, sur l'accord du
cabinet). Par l'outil : la ligne d'historique rend `fd9978cc8e1a9d44a7feb90d947f72c7` (17 939 caractères, une
instruction), celle du fichier, qui entre ici sous cette version, texte inchangé ; le corps de la fonction, `ff72f955…`,
est celui qu'attend le retour arrière. Les trois contrôles, égaux des deux côtés : la dérive, 171 fichiers et 171
migrations, `6f9dac54cf7c049516b5db39d9523688` ; le socle, 81 instructions, `cea19cff…` ; l'inventaire, 2 310 objets,
`c4002f200f425581d1847c63ac9eba2f`. `signature.sql` en production : « fonctions » 227 `1a3df823…` et « droits des
fonctions » 227 `fb74b916…`, celles de la réplique migrée, les sept autres familles celles de `regles_prod170` (colonnes
919 `2848a5f9…`, contraintes 712 `e06f758d…`, déclencheurs 87 `0d648fb1…`, droits des tables 82 `36d97923…`, index 244
`b4ac00a7…`, policies 162 `c881b044…`, rls 82 `5fb5dc41…`). Joués en production par l'outil : le bloc CQ de `rls.sql`
(CQ, CQ1 à CQ3 sans faute, M-CQ1 et M-CQ2 qui mordent) et `validationDesPaiementsParLaCaisse.sql` entier (20 étapes sur
20, la base ayant reçu le texte construit, 16 523 caractères, `308ce88b…`) ; rien n'est resté. `caisse.sql` (346 Ko) et
`rls.sql` entier ne passent pas par l'outil : leur verdict est celui de la réplique, dont la production porte la
signature. L'historique de ce qui précède suit, inchangé.

**Préparé le 04/11/2026, PAS ENCORE APPLIQUÉ : `correction_du_paiement_par_la_caisse`** (C12B-Q1, ligne 26.6 : corriger
un paiement en espèces d'un seul geste). Son fichier vit HORS de l'export, dans `supabase/preparees/`, sous une version
PROVISOIRE, `20261104120000` (17 939 caractères, 18 293 octets, 230 lignes, `fd9978cc8e1a9d44a7feb90d947f72c7`, ni barre
oblique inverse ni retour chariot), après les migrations de la caisse en base, qu'il suppose (sa garde de tête épingle
treize corps à leur empreinte, dont `regler_piece_par_la_caisse` `c8b8e39e…` et `retirer_operation_caisse` `459ca429…`).
Il s'applique PAR L'OUTIL : ni `drop`, ni `delete`, ni `truncate` ; ses `revoke` ne retirent que les droits que Postgres
donne d'office à la fonction qu'il crée. Ce qu'il pose : une fonction, `remplacer_paiement_par_la_caisse(uuid, uuid,
date, numeric)`, aux droits du propriétaire, exécutable par un compte connecté, ni par l'anonyme ni par PUBLIC — et rien
d'autre : aucune table, colonne, contrainte, policy ni déclencheur, aucun corps d'hier. Le fichier entre ici sous la
version que portera sa ligne d'historique, texte inchangé, et cette ligne doit rendre `fd9978cc…`. Son RETOUR ARRIÈRE
(`supabase/preparees/retour/20261104120100_retour_correction_du_paiement_par_la_caisse.sql`, 3 236 caractères, 3 350
octets, 43 lignes, `48593f82392085dbafd68cbb57d80ad0`) : sa garde exige la fonction à l'empreinte de son corps
(`ff72f955…`), puis la retire (`drop function`) — à accorder, et à coller avec sa ligne d'historique ; les corrections
déjà faites restent valables. Tant qu'elle n'est pas appliquée, l'export ne la porte pas, et ses trois contrôles sont
ceux de la production, égaux des deux côtés sur `regles_prod170` (170 fichiers, `ccbeaaba…` ; socle 81, `cea19cff…` ;
inventaire 2 309, `ee3f607f…`). Sur la réplique de l'étape (`regles_prod170` munie d'elle par le PROPRIÉTAIRE des
tables, comme l'outil, avec sa ligne d'historique) et sur l'export qui la porte — son fichier DÉPLACÉ, en simulation — :
la dérive, 171 fichiers et 171 migrations, `a0d1c1bc1c724609200f7cbc65c54641` des deux côtés (un agrégat que la version
réelle changera) ; le socle inchangé (81, `cea19cff…`) ; l'inventaire 2 310 objets, `c4002f200f425581d1847c63ac9eba2f`
des deux côtés — la fonction de plus. `signature.sql` : « fonctions » 227 `1a3df82347f4f8afab121594818bfed8` et « droits
des fonctions » 227 `fb74b916b5c6030d3b42df8eaea93252` changent seules, et reviennent à celles de la production après le
retour arrière (HISTORIQUE.md, « LA CAISSE : CORRIGER UN PAIEMENT EN ESPÈCES D'UN SEUL GESTE (C12B-Q1) (PRÉPARÉE, PAS
APPLIQUÉE) »). Le jour de l'application : elle, par l'outil, puis les trois contrôles ; puis `caisse.sql`,
`validationDesPaiementsParLaCaisse.sql` et le bloc CQ de `rls.sql` se jouent en production, `caisseSuppression.sql` sur
une réplique.

**En production le 16/11/2026 au soir, quatre migrations (231 à 234), par l'outil, sur l'accord du cabinet** :
`20261116174425_piece_d_un_paiement_dans_son_dossier` (A8Q5-Q4, `e7c022ae…`), `20261116174644_plancher_a_l_ecart_d_alignement`
(A8Q5Q3Q2-Q3, `57d5f5c0…`), `20261116174819_especes_du_client_hors_des_reprises` (A8Q5Q3Q2Q2-Q1, `b67184a6…`),
`20261116174937_auteur_des_ouvertures_d_acces` (P1TQ2-Q1, `052904f7…`), chacune entrée ici sous sa version, texte inchangé,
l'empreinte de sa ligne d'historique égale à celle du fichier. Les trois contrôles, égaux des deux côtés : la dérive, 234
fichiers et 234 migrations, `17d67c7ac6db91e4ffc8dfa60e7180bb` ; le socle, 83 instructions, `d02e468d124c948803d3e9b831092ca3`
(inchangé) ; l'inventaire, 3 211 objets, `9a97d1ee6165cfe7471bbeaa323a1bd3`. Leurs retours restent dans
`supabase/preparees/retour/` (HISTORIQUE.md, « QUATRE MIGRATIONS EN PRODUCTION (231 À 234) »).

**En production le 26/11/2026, `20261126065131_fichier_cite_par_une_ecriture_libre` (254), par l'outil, sur l'accord du
cabinet (RA253-migration (A))** : `fichier_fige` garde dans le stockage le fichier d'une pièce qu'une écriture libre cite (corps
`5e7016c0…`). Préparé sous la version provisoire `20261125200000`, le fichier entre ici sous sa version, texte inchangé : la
ligne d'historique rend `66c3fcea6815eaa1c5cda9549c50771e` (10 251 caractères, sans le saut de ligne final), celle du fichier.
Les trois contrôles attendus, égaux dans le dépôt et sur une copie de `replique_227` portée à 254 : la dérive, 254 fichiers,
`8727d024eac14a49246970221114dab6` ; le socle, 84 instructions, `e54200f470db2f9199c62707d1df3f70` ; l'inventaire, 3 518
objets, `a6475fb053efb7708ffeb60aac80a936` — les deux derniers inchangés (un corps remplacé, aucun nom). Son retour reste dans
`supabase/preparees/retour/` (HISTORIQUE.md, « RA253 : LE FICHIER D'UNE PIÈCE CITÉE EN PRODUCTION (254) »).

**En production le 27/11/2026, `20261127053521_frontiere_de_la_tenue` (255), par l'outil, sur l'accord du cabinet
(OPT6-migration (A))** : `garder_frontiere_de_la_tenue` et ses quatre déclencheurs AFTER ROW refusent la validation, la
publication d'une situation et l'écriture libre aux dossiers d'un cabinet sans la tenue. Préparé sous la version provisoire
`20261126120000`, le fichier entre ici sous sa version, texte inchangé : la ligne d'historique rend
`e1f243dc55a4c7e66826d0516199a93d` (7 881 caractères, sans le saut de ligne final), celle du fichier. Les trois contrôles, égaux
dans le dépôt et relevés en production : la dérive, 255 fichiers, `7f7b434cf22b5ad03f303a321e86198a` ; l'inventaire, 3 523 objets,
`2d71d9f163e0413fb406328793425f0f` ; le socle, 84 instructions, `e54200f470db2f9199c62707d1df3f70` côté dépôt (inchangé, à relever
en production). Son retour reste dans `supabase/preparees/retour/` (HISTORIQUE.md, « OPT6 EN PRODUCTION (255) »).

**En production le 27/11/2026, `20261127055505_compte_propre_hors_des_exercices_valides` (256) et
`20261127055603_sous_dossier_dans_son_dossier` (257), par l'outil, sur l'accord du cabinet (REPET2-Q1 (A))** : le filet de
MCB6Q2-Q1 (un compte autre que le principal ne tient pas son 512 depuis une année validée), appliqué avant l'ouverture éclatée,
et la garde de DOCF-Q1-B (le sous-dossier d'un document ou d'une pièce dans son dossier). Préparés sous `20261111235700` et
`20261117150000`, les fichiers entrent ici sous leur version, texte inchangé : `84bc036db033fc47815677bc340cbf67` (7 884
caractères) et `79345cf64ae700fde8e8c034ae09fd3e` (16 658 caractères), sans le saut de ligne final, ceux des lignes
d'historique. Les trois contrôles côté dépôt : la dérive, 257 fichiers, `a77f41f17642cb032eabd1d0780a57ed` ; le socle, 84
instructions, `e54200f470db2f9199c62707d1df3f70` (inchangé) ; l'inventaire, 3 530 objets, `09aea267a8d1771abdb7a001856519a6` — à
comparer à la production. Leurs retours restent dans `supabase/preparees/retour/`.

**En production le 27/11/2026, MCB5g : `20261127055700_ouverture_eclatee_par_compte` (258), COLLÉE par le cabinet (son texte
nomme un `delete`, REPET2-Q1 (A)), et `20261127142727_ouverture_eclatee_a_la_validation` (259), par l'outil (MCB5G-Q2)** :
l'écriture qui éclate au 1er janvier l'ouverture de la banque entre les 512 des comptes bancaires (la colonne
`ecritures_brouillon.ouverture_compte_bancaire_id`, sa clé, sa contrainte, son index, la paire avec l'écriture libre posée par
son bloc `$autres_sources$`, quatre fonctions et une garde), puis le filet de `exercices_valides` qui refuse une validation
dont l'éclatement n'est pas à jour. Préparés sous `20261111235000` et `20261111235500`, les fichiers entrent ici sous leur
version, texte inchangé : `872afe9211e7c1ee12f4e819f226323d` (29 265 caractères) et `ef9e47e0b017dafb2a1d981ae03c5580`
(9 348 caractères), sans le saut de ligne final, ceux des lignes d'historique. 258 touche une table du socle : la ligne
`create table public.ecritures_brouillon` et un index du brouillon sont régénérés du catalogue d'une copie de `replique_227`
portée à 259 par les fichiers de l'export (la colonne, la clé `ecritures_brouillon_ouverture_compte_bancaire`, les
contraintes `ecritures_brouillon_ouverture_eclatee` et `ecritures_brouillon_libre_hors_de_l_ouverture`, l'index
`ecritures_brouillon_ouverture_compte_bancaire_id_idx`). Les trois contrôles, égaux dans le dépôt et sur cette copie : la
dérive, 259 fichiers, `a540bcd9df4c6db834f977fd90262a4f` ; l'inventaire, 3 542 objets, `58b4a5993117143c5ac411323ba3f705` (les
deux, relevés en production le 27/11/2026) ; le socle, 85 instructions, `585debf740c5f74f4e2669a0d4ebcc9c` — à relever en
production. Sans le socle régénéré, l'inventaire des fichiers rendait 3 540 : la colonne (que la reconstruction ne compte
qu'avec la table du socle) et la contrainte de paire, que 258 crée dans un bloc `do` que l'inventaire ne lit pas, ne
s'y comptent que par le rendu du catalogue. Leurs retours restent dans `supabase/preparees/retour/` (HISTORIQUE.md, « MCB5G EN
PRODUCTION (258, 259) »).

**En production le 27/11/2026 au soir, `20261127213748_piece_d_une_ecriture_libre_dans_son_dossier` (260) et
`20261127214813_ouverture_suivante_a_la_validation` (261), par l'outil, sur l'accord du cabinet (SECU4-Q1 (A), MCBR-Q2 (A))** :
la garde qui tient dans son dossier la pièce qu'une écriture libre cite (une fonction, un déclencheur sur `ecritures_libres` et
un sur `pieces`), puis le filet différé de `exercices_valides` qui refuse la validation dont l'ouverture suivante ne
s'éclaterait pas (une fonction, un déclencheur de contrainte). Préparés sous `20261127200000` et `20261127190000`, les fichiers
entrent ici sous leur version, texte inchangé : `d64d3aa00c7f49f421ca475cba83f596` (13 604 caractères) et
`30ebb2cd445a528859f0787fbc4f9b28` (10 667 caractères), sans le saut de ligne final, ceux des lignes d'historique. Aucune ne
touche le socle : ni `ecritures_libres` ni `exercices_valides` n'en sont, et de `pieces`, dont deux colonnes sont du complément,
le socle ne porte que ces deux colonnes, leurs contraintes et leurs index, aucun de ses déclencheurs. Les trois contrôles, égaux dans le
dépôt, sur une copie de `replique_227` portée à 261 par les fichiers de l'export et sur l'export rejoué dans une base vide : la
dérive, 261 fichiers, `84978ecbcc00e808a9953b09ce3c5dad` ; l'inventaire, 3 548 objets, `c69af6cf57de4a878285b732538d99f2` (six
de plus : deux fonctions, trois déclencheurs, et la contrainte que le catalogue range pour le déclencheur de contrainte) ; le
socle, 85 instructions, `585debf740c5f74f4e2669a0d4ebcc9c` (inchangé) — les trois à relever en production. Leurs retours restent
dans `supabase/preparees/retour/` (HISTORIQUE.md, « SECU4-Q1 ET MCBR-Q2 EN PRODUCTION (260, 261) »).

**En production le 28/11/2026, `20261128112518_periode_des_imports_assurance_maladie` (262),
`20261128112611_ni_piece_ni_document_ne_change_de_dossier` (263) et `20261128112707_banque_partagee_a_la_validation` (264), par
l'outil, sur l'accord du cabinet (NOE4R-migrations (A), SECU4Q2-migration (A), MCBR2Q2-migration (A))** : le corps
d'`importer_paiements_assurance_maladie`, qui date un import par ses seuls paiements insérés (NOE4R-Q1) ; la garde qui ne laisse
ni une pièce ni un document changer de dossier, pour tout auteur (une fonction, un déclencheur sur `pieces` et un sur
`documents_divers`, SECU4-Q2) ; le filet différé de `exercices_valides` qui refuse la validation dont le 512 du principal, partagé
au 31 décembre avec un second compte, n'est pas fait par leurs relevés (une fonction, un déclencheur de contrainte, MCBR2-Q2).
Préparés sous `20261127215000`, `20261127230000` et `20261127231000`, les fichiers entrent ici sous leur version, texte inchangé :
`7cc09cb0d5836d4b1338624f007ed983` (13 797 caractères), `4718f04c2fa187e229cfbcf9652d1698` (12 688) et
`ab1d3ebb3448cc196053eeffeb0e155f` (13 509), sans le saut de ligne final, ceux des lignes d'historique. Aucune ne touche le
socle : 262 ne remplace qu'un corps ; de `documents_divers`, table du socle, et de `pieces`, le socle ne porte aucun déclencheur ;
`exercices_valides` n'en est pas. Les trois contrôles, égaux dans le dépôt, sur une copie de `replique_227` portée à 264 par les
fichiers de l'export et sur l'export rejoué dans une base vide : la dérive, 264 fichiers, `0db830a08324a6d067ef6fba51b38d37` ;
l'inventaire, 3 554 objets, `0ef6c24bb9ea15748de555fff2646526` (six de plus : deux fonctions, trois déclencheurs, et la contrainte
que le catalogue range pour le déclencheur de contrainte ; 262 n'en ajoute aucun) ; le socle, 85 instructions,
`585debf740c5f74f4e2669a0d4ebcc9c` (inchangé) — les trois à relever en production. Leurs retours restent dans
`supabase/preparees/retour/` (HISTORIQUE.md, « TROIS MIGRATIONS EN PRODUCTION (262 À 264) »).

**En production le 29/11/2026, `20261129063258_consommations_de_l_assistant` (265), par l'outil, sur l'accord du cabinet
(ASSISTQ1-migration (A))** : le journal de consommation de l'assistant, que `agent-comptable` écrit seule sous la clé du service
(la table sous RLS sans policy permissive, aucun droit aux rôles de l'API, sa garde, `consommation_de_l_assistant(p_depuis)` au
super-administrateur seul). Préparé sous la version provisoire `20261127232000`, le fichier entre ici sous sa version, texte
inchangé : la ligne d'historique rend `92731bb66c79fc24bbd492ccb504ec6f` (19 605 caractères, sans le saut de ligne final),
celle du fichier. Elle ne touche aucune table du socle. Les trois contrôles, égaux dans le dépôt et sur une copie de
`replique_227` portée à 265 (l'export à 261, puis les trois du matin sous leurs versions de production, `20261128112518`,
`20261128112611` et `20261128112707`, puis elle) : la dérive, 265 fichiers, `d9c88fa2c570591e8f7eb80e14619bf1` ;
l'inventaire, 3 572 objets, `6224d8e739c624f48ece7e0824d20e43` (dix-huit de plus que les 3 554 de 264, `0ef6c24b…`) ; le socle,
85 instructions, `585debf740c5f74f4e2669a0d4ebcc9c` (inchangé) — les trois à relever en production. Son retour reste dans
`supabase/preparees/retour/` (HISTORIQUE.md, « ASSIST-Q1 EN PRODUCTION (265) »).

**En production le 29/11/2026, `20261128220000_remplacement_des_journees_assurance_maladie` (266), collée par le cabinet dans
l'éditeur SQL avec sa ligne d'historique (NOE4R-Q2 (B) ; le retrait des paiements remplacés est un `delete` dans le corps de sa
fonction)** : la trace `remplacements_assurance_maladie` (sous RLS, lue par le cabinet du dossier et par le client « Banque »,
NOE4RQ2-Q1 ; sa garde ; la restrictive `deux_facteurs` sous condition) et `remplacer_journees_assurance_maladie`, après
`periode_des_imports_assurance_maladie` (262), dont sa garde de tête exige le corps. Préparé sous la version provisoire
`20261127215500`, le fichier entre ici sous sa version, texte inchangé : `d578b16a5f9e3a4e658c50139bb4eada` (31 775 caractères,
sans le saut de ligne final), celle que la session a relevée sur la ligne d'historique. Elle ne touche
aucune table du socle. Les trois contrôles, égaux dans le dépôt et relevés en production par la session le 29/11/2026 : la dérive,
266 fichiers, `e9c37210fa3945cecfc84908c54975fb` ; l'inventaire, 3 606 objets, `2a7f6b1ae2fedd8657899e4af02fe4a8` (trente-quatre
de plus que les 3 572 de 265, `6224d8e7…`) ; le socle, 85 instructions, `585debf740c5f74f4e2669a0d4ebcc9c` (inchangé). Son retour
reste dans `supabase/preparees/retour/` (HISTORIQUE.md, « NOE4R-Q2 EN PRODUCTION (266) »).

**En production le 29/11/2026, `20261129101029_honoraires_restaures_avant_la_designation` (267), par l'outil (HR-Q1-migration
(A))** : deux fonctions remplacées, aucun objet neuf. Préparé sous la version provisoire `20261128100000`, le fichier entre ici
sous sa version, texte inchangé : `9f8bae90f78879d67d0084f57459a020` (15 181 caractères, sans le saut de ligne final), celle que
la session a relevée sur la ligne d'historique. Elle ne touche aucune table du socle. Les trois contrôles, égaux dans le dépôt et
relevés en production par la session le 29/11/2026 : la dérive, 267 fichiers, `45535e96a1b7308ce7f59245c8a9be81` ; l'inventaire,
3 606 objets, `2a7f6b1ae2fedd8657899e4af02fe4a8` (inchangé : des corps remplacés, aucun nom nouveau) ; le socle, 85 instructions,
`585debf740c5f74f4e2669a0d4ebcc9c` (inchangé). Son retour reste dans `supabase/preparees/retour/` (HISTORIQUE.md, « HR-Q1 EN
PRODUCTION (267) »).

**En production le 29/11/2026, `20261129140202_un_jour_de_forfait_pour_toute_la_chaine` (268) et
`20261129140356_sauvegardes_telechargees` (269), par l'outil (LM7RQ1-migration (A), SAUVQ1-migration (A))** : la première
remplace une fonction (`garder_honoraires_factures`), aucun objet neuf ; la seconde pose `sauvegardes_telechargees`, sa lecture,
son index, sa borne et `attester_sauvegarde_telechargee`, et la restrictive `deux_facteurs` sous condition (absente : la double
authentification n'est pas en base). Préparés sous les versions provisoires `20261129120000` et `20261129121000`, les fichiers
entrent ici sous leur version, textes inchangés : `d20ddedd27265953802edbf753e37e06` (10 197 caractères) et
`2f9b22bbde303a75c3537141ee16c456` (10 850), sans le saut de ligne final, celles que la session a relevées sur les lignes
d'historique. Aucune ne touche une table du socle. Les trois contrôles attendus dans le dépôt : la dérive, 269 fichiers,
`d6587be954072a5f1784ca90859c7577` ; l'inventaire, 3 618 objets, `014cb3b589eca44b18ece48a0c746556` (douze de plus que 267, ceux
de `sauvegardes_telechargees` ; la garde remplacée ne change aucun nom) ; le socle, 85 instructions,
`585debf740c5f74f4e2669a0d4ebcc9c` (inchangé). Leurs retours restent dans `supabase/preparees/retour/` (HISTORIQUE.md, « LM7R-Q1
ET SAUVQ1-Q1 EN PRODUCTION (268, 269) »).

**En production le 29/11/2026, `20261129160000_purges_de_minimisation` (270), collée par le cabinet (RGPD5-Q1 et Q2 (A)), et le
30/11/2026, `20261130082310_version_tenue_par_la_base` (271) et `20261130090136_message_de_l_import_apres_la_purge` (272), par
l'outil (VERS-Q1 (A), RGPD5Q1-migration (A))** : la première pose les deux sélections et
les quatre fonctions des purges de minimisation (le compte et la purge des empreintes des lots, puis des conversations de
l'assistant), au cabinet du dossier seul ; la seconde pose `updated_at` sur `dossiers` et `emprunts`, `tenir_la_version()` et le
déclencheur `_version_tenue_par_la_base` sur cinq tables ; la troisième remplace le seul message du refus d'un lot sous un import
sans registre dans `importer_factures_assurance_maladie` (aucun objet neuf). Préparés sous les versions provisoires
`20261129122000`, `20261129123000` et `20261129124000`, les fichiers entrent ici sous leur version, textes inchangés :
`dca9826d0857e6785a1fd757e5b3aeef`, `b3c4eabd2924a6337acd0daadc0f02ba` et `c9e690fb83de121b101c30236cc0729c`, sans le saut de ligne final, celles que la session a relevées sur les lignes d'historique.
Aucune ne touche une table du socle au-delà d'une colonne et d'un déclencheur (`dossiers`, `pieces`, `informations_dossier`,
`vehicules`, `emprunts`) : l'inventaire les compte, le socle reste. Les trois contrôles attendus dans le dépôt : la dérive, 272
fichiers, `ffea50a5017bc7e927a8e38faf3483bf` ; l'inventaire, 3 632 objets, `e7629a93f11374d741d29c0d77294ffa` (quatorze de plus que
269 : six pour les purges, huit pour la version tenue ; la fonction remplacée ne change aucun nom) ; le socle, 85 instructions, `585debf740c5f74f4e2669a0d4ebcc9c` (inchangé).
Leurs retours restent dans `supabase/preparees/retour/` (HISTORIQUE.md, « RGPD5, VERS-Q1 ET RGPD5Q1-Q1 EN PRODUCTION (270 À 272) »).

**En production le 30/11/2026, `20261130191628_version_tenue_des_reperes_et_du_previsionnel` (273), par l'outil (RETVERS-Q1 (A),
RETVERS-migration (A))** : `updated_at` sur `references_annuelles` et `references_postes_annuels`, et le déclencheur
`_version_tenue_par_la_base` (la `tenir_la_version()` de 271) sur elles et sur `previsionnels_bancaires`. Préparé sous la version
provisoire `20261130150000`, le fichier entre ici sous sa version, texte inchangé : `8bb5915cde18677d51a72434e9d0afa8` sans le saut de
ligne final, celle que la session a relevée sur la ligne d'historique. Elle touche deux tables du socle : leur `create table` y prend
`updated_at timestamp with time zone default now() not null` en dernière colonne, comme `socle.sql` la rend. Les trois contrôles
attendus dans le dépôt : la dérive, 273 fichiers, `7adb0d2a8cf1115ce308bb214e470a3f` ; l'inventaire, 3 637 objets,
`c1ce4a1c44fa4e071a13419f0267de3f` (cinq de plus que 272 : deux colonnes et trois déclencheurs) ; le socle, 85 instructions,
`5e5d02c45d2f75b299dbe723fdc85ce9` (régénéré). Égaux, base et fichiers, sur une copie de `replique_272` portée à 273 (gardée,
`replique_273`) et sur l'export rejoué dans une grappe neuve (`reprise/rejouer.py` : 273 migrations, 102 objets du socle, 0
reprise ; `signature.sql` égal sur ses neuf familles). Son retour reste dans `supabase/preparees/retour/` (HISTORIQUE.md,
« RETVERS-Q1 EN PRODUCTION (273) »).

**En production le 01/12/2026, `20261201074947_continuation_des_forfaits` (274), par l'outil (LM7RR-Q1 (A), LM7RR-migration (A)), puis
`20261130160000_paiements_identiques_dans_un_exercice_valide` (275), collée par le cabinet (NOEAM-Q1 (A), NOEAM-migration (A))** : la
première admet la clé `continue` d'une ligne de forfait (`honoraires_valides` remplacée), remplace la garde des liens
`garder_honoraires_factures` (au corps de 268 moins le forfait comparé à tout) et pose `forfaits_relies` et la garde de la lettre
`garder_continuation_des_forfaits` avec son déclencheur ; la seconde remplace `importer_paiements_assurance_maladie` et
`remplacer_journees_assurance_maladie` (corps `d47f7690…` et `b6a2f01c…`), aucun objet neuf. Appliquée APRÈS la première, la seconde
porte une version ANTÉRIEURE (sa version de préparation, gardée par le collage) : elle se range avant dans l'ordre des fichiers et
de l'agrégat, ce que la dérive ne voit pas (elle trie par version des deux côtés) ; le rejeu de l'export la joue dans cet ordre, sans
écart (les deux ne touchent aucun objet commun). Les fichiers entrent ici sous leurs versions, textes inchangés :
`9e694ba1cc9902829c51c822e8a83d28` et `0836d0bde9905de5475678a775b82122` sans le saut de ligne final, celles que la session a relevées
sur les lignes d'historique. Aucune ne touche une table du socle. Les trois contrôles attendus dans le dépôt : la dérive, 275
fichiers, `055fd4cb2d868fa23afa4f85e7435a42` (274 : `56a7d1957bcf90ac35ec8fa84becc293`) ; l'inventaire, 3 640 objets,
`98e0feeaad56dba5ecfdb8c6969b1305` (trois de plus que 273 : deux fonctions et un déclencheur ; les quatre fonctions remplacées ne
changent aucun nom) ; le socle, 85 instructions, `5e5d02c45d2f75b299dbe723fdc85ce9` (inchangé). Égaux, base et fichiers, sur une
copie de `replique_273` portée à 274 (gardée, `replique_274`) puis à 275 dans l'ordre de la production (gardée, `replique_275`), et
sur l'export rejoué dans une grappe neuve (`reprise/rejouer.py` : 275 migrations, 102 objets du socle, 0 reprise ; `signature.sql`
égal sur ses neuf familles). Leurs retours restent dans `supabase/preparees/retour/` (HISTORIQUE.md, « LM7RR-Q1 ET NOEAM-Q1 EN
PRODUCTION (274, 275) »).

**En production le 01/12/2026, `20261201143000_orphelin_du_depot_du_client` (276), collée par le cabinet (DEPOT-CLIENT-Q1 (A),
DEPOT-CLIENT-migration (A))** : elle pose `fichier_designe(text)` (`security definer`, corps `37dd5e62…`) et la policy de suppression
`pieces_storage_orphelin_du_deposant` sur le seau `pieces` ; aucune table, aucun corps remplacé, aucune table du socle. Le fichier entre
ici sous sa version, texte inchangé : `46c486527eadd227f74d7e836e22f338` sans le saut de ligne final, l'empreinte que la session a
relevée sur la ligne d'historique. Les trois contrôles attendus dans le dépôt : la dérive, 276 fichiers,
`9f9e1a4b2be14b465040518a8de14433` ; l'inventaire, 3 642 objets, `fde6e373b93a73af412b6da86a021be4` (deux de plus que 275 : la
fonction et la policy) ; le socle, 85 instructions, `5e5d02c45d2f75b299dbe723fdc85ce9` (inchangé). Égaux, base et fichiers, sur une
copie de `replique_275` portée à 276 (gardée, `replique_276`). Son retour reste dans `supabase/preparees/retour/` (HISTORIQUE.md,
« DEPOT-CLIENT-Q1 EN PRODUCTION (276) »).

**En production le 01/12/2026, `20261201152235_transmission_d_ailleurs_introuvable` (277), par l'outil (ODA-Q1 (A), ODA-migration
(A))** : elle remplace le corps d'`abandonner_transmission(uuid)` (celui de `ventes_du_client`, `ef3d14ae…`, vérifié en tête) par
le sien, `490a58e297560205a2167cac30343c1e` en production : la transmission se cherche sous le droit, et une transmission d'un dossier
que l'appelant ne gère pas se dit introuvable, sans verrou ; aucune table, aucun objet neuf, aucune table du socle. Le fichier entre
ici sous sa version, texte inchangé : `b68e3c43ab1dbbac76e4e1cbf4b93f9b` sans le saut de ligne final, l'empreinte que la session a
relevée sur la ligne d'historique. Les trois contrôles attendus dans le dépôt : la dérive, 277 fichiers,
`cfbac72a79501f17b45351f33590b717` (celle que la session a relevée en production) ; l'inventaire, 3 642 objets,
`fde6e373b93a73af412b6da86a021be4`, et le socle, 85 instructions, `5e5d02c45d2f75b299dbe723fdc85ce9` (tous deux inchangés : un corps
remplacé). Égaux, base et fichiers, sur une copie de `replique_276` portée à 277 (gardée, `replique_277`). Son retour reste dans
`supabase/preparees/retour/` (HISTORIQUE.md, « ODA-Q1 EN PRODUCTION (277) »).

**En production le 03/12/2026, `20261203072427_montants_et_taux_a_la_validation` (278), par l'outil (FACT2-Q1 et Q2)** : une fonction et un
déclencheur, aucune donnée, aucune autre fonction, aucune policy. À la validation d'une facture, quel que soit l'auteur : aucune ligne
au taux positif quand elle fige le statut « franchise » ou « exonéré » (aux mots de `refusTauxPositif`), puis, d'une facture comme
d'un avoir, l'en-tête (HT, TVA, TTC) égal à la somme de ses lignes au centime (`centimes_ligne_facture`). Fichier sous sa version,
`ac468ae6…` sans le saut de ligne final. Essai : `montantsEtTauxALaValidation.sql` (HISTORIQUE.md, « CINQ MIGRATIONS EN PRODUCTION
(278 À 282) »).

**En production le 03/12/2026, `20261203072507_signe_et_chronologie_a_la_validation` (279), par l'outil (FACT2-Q3 et Q4 (A))** : une
fonction et un déclencheur, indépendants de 278 : une facture au total négatif se refuse pour tout auteur (un avoir n'en est pas jugé),
et un accès « Ventes » ne date plus une facture d'avant la plus récente validée du dossier, toutes séries (le cabinet et une session sans
compte ne sont pas jugés). Fichier sous sa version, `88a9b27d…` sans le saut de ligne final. Essai : `signeEtChronologieALaValidation.sql`
(même entrée).

**En production le 03/12/2026, `20261203072733_citations_dans_leur_dossier` (280), par l'outil (CATDOS-Q1 (B))** : ce qu'une ligne d'un
dossier cite est de son dossier, commune ou du sien, pour huit colonnes (la catégorie d'une pièce, d'un mouvement ou d'un tiers, la nature
d'un bien, l'échéance de cotisation d'un document ou d'un mouvement, la déclaration de TVA d'un mouvement ou d'une écriture) ; le cité ne
change pas de dossier. Des déclencheurs, aucune table. Fichier sous sa version, `821a3d08…` sans le saut de ligne final. Essai :
`citationsDansLeurDossier.sql` (même entrée).

**En production le 03/12/2026, `20261203072917_citations_entre_dossiers` (281), par l'outil (CATDOS2-Q1 (A))** : les onze autres
citations d'une ligne (l'immobilisation, le mouvement, la pièce et le véhicule d'une écriture du brouillon ; le devis et la facture d'un
e-mail envoyé ; la facture d'un évènement de Super PDP, d'un supplément et d'origine d'une facture ; la pièce d'un bien ; l'emprunt d'un
mouvement), tenues dans leur dossier sur la forme de 280, dont sa garde de tête exige l'application. Fichier sous sa version,
`a0ca06a1…` sans le saut de ligne final. Essai : `citationsEntreDossiers.sql` (réplique seulement : il balaie toutes les clés étrangères
entre deux tables d'un dossier, depuis le catalogue ; même entrée).

**En production le 03/12/2026, `20261203073025_lectures_directes_et_receptions_reservees` (282), par l'outil (EDGE-Q1 et Q2 (A))** : deux
journaux que `extract-piece` et `receive-email` écrivent seules sous la clé du service, sans policy permissive ni droit d'API, avec la
restrictive `deux_facteurs` sous condition : `lectures_directes_d_extract_piece` (un compteur par compte et par jour de Paris,
`compter_une_lecture_directe(compte, plafond)` l'avançant d'un en une instruction) et la réservation de chaque pièce jointe reçue ; aucune
fonction `security definer`. Fichier sous sa version, `c562ec31…` sans le saut de ligne final. Essai :
`lecturesDirectesEtReceptionsReservees.sql`, bloc LR de `rls.sql`. Les trois contrôles attendus après 278 à 282 : dérive 282 fichiers
`64eb6dd8f6994f139e5050fcf6234bf7`, inventaire 3 705 objets `5c93f4f508e80d908a664f2d929ebe07`, socle 85 instructions `5e5d02c4…`
(inchangé).

**En production le 03/12/2026, `20261203090000_logos_des_cabinets_sans_listage` (283), collée (NEUF-Q1 (A) : elle retire une policy, que
l'outil retiendrait)** : le seau public des logos ne se liste plus que par son cabinet : la lecture sans clause `to` part, une lecture
`to authenticated` au cabinet du logo la remplace, la forme du chemin jugée avant `admin_du_cabinet` ; l'image reste servie par
l'adresse publique. Fichier sous sa version, `5b45d653…` sans le saut de ligne final (le texte enregistré à son saut de ligne près).
Essais : étapes 2b à 2f de `cabinetNeuf.sql`, S1bis, SM et bloc LG de `rls.sql`. Dérive 283 fichiers `a6906c25fc61a619b50eac86f380414c`,
inventaire 3 705 objets `725b347dfd4aa6757acb1cae31805ff8`, socle inchangé (HISTORIQUE.md, « NEUF-Q1 EN PRODUCTION (283) »).

**En production le 03/12/2026, `20261203134249_premiere_annee_tenue` (284), par l'outil (NEUF3Q3-migration (A))** : `dossiers.premiere_annee_tenue`,
un `integer` nullable sans défaut (nul : tout se réclame comme hier) et la contrainte `dossiers_premiere_annee_tenue_bornee` (entre 2000
et 2100) ; aucune table, aucune policy. Fichier sous sa version, `582fe5cd…` sans le saut de ligne final. Essai : `premiereAnneeTenue.sql`,
26 verdicts justes sur 26 en production. Dérive 284 `df80db6a…`, inventaire 3 707 objets `5a2f4735…`, socle inchangé (HISTORIQUE.md,
« NEUF3-Q3 EN PRODUCTION (284), NEUF3Q3-Q1 (A) ET NEUFQ3-Q1 (A) »).

**En production le 03/12/2026, `20261203154947_trois_cases_de_l_acces` (285), par l'outil (B1-Q1 « Oui, après C4a »)** : trois colonnes
de `memberships` (`droit_achats`, `droit_frais`, `droit_documents`, fausses par défaut), `client_du_dossier` et `droits_sur_le_dossier`
qui connaissent leurs mots, `changer_droits_acces` à huit paramètres (les formes à trois, quatre et cinq la rappellent) et la trace des
droits qui les connaît ; aucune table, aucune policy : les cases ne rouvrent rien tant que B2, B4 et B7 ne s'en servent pas. Le fichier
entre ici sous sa version, texte inchangé : `d5edd62c…` sans le saut de ligne final, l'empreinte de la ligne d'historique. Essai :
`troisCasesDeLAcces.sql`, bloc TC de `rls.sql` (HISTORIQUE.md, « CINQ MIGRATIONS EN PRODUCTION (285 À 289) »).

**En production le 03/12/2026, `20261203155725_documents_et_demandes` (286), par l'outil (MEG2-Q9, B2-Q1 à Q4)** : cinq tables
(`documents_cabinet`, `lectures_documents`, `demandes_cabinet`, `demandes_reponses`, `relances_demandes`), le seau PRIVÉ
`documents-cabinet` (le fichier sous l'empreinte de son contenu, jamais son nom), cinq gardes `garder_*`, `document_du_cabinet_publie`
et sept fonctions (`publier_document_du_cabinet`, `retirer_document_du_cabinet`, `marquer_document_lu`, `ouvrir_demande`,
`clore_demande`, `relancer_demande`, `repondre_a_la_demande`) : le client « Documents » lit les documents publiés et accuse leur lecture ;
tout accès lit les demandes ; l'état d'une demande se déduit. Fichier sous sa version, `89e1cdb7…` sans le saut de ligne final. Essai :
`documentsCabinet.sql`, bloc DM de `rls.sql`.

**En production le 03/12/2026, `20261203160231_achats_du_client` (287), par l'outil (MEG2-Q4 et Q5)** : trois colonnes de `pieces`
(`date_echeance`, `echeance_fixee_par`, `echeance_fixee_le` : une échéance ne vient que d'une facture électronique reçue, puis de
`fixer_echeance_piece`), deux tables (`paiements_declares`, une proposition « je l'ai payée » qui n'écrit ni relevé ni écriture, retirée
une fois ; `pieces_vues`, la première vue d'un accès « Achats »), trois gardes et quatre fonctions (`fixer_echeance_piece`,
`declarer_paiement_piece`, `retirer_paiement_declare`, `marquer_vues`). Fichier sous sa version, `bfd305ba…` sans le saut de ligne final.
Essai : `achatsClient.sql`, bloc AC de `rls.sql`.

**En production le 03/12/2026, `20261203160830_notes_de_frais` (288), par l'outil (MEG2-Q6 à Q8)** : une table, `notes_de_frais` (auteur,
salarié sans accès saisi par le dirigeant, nature fermée, TTC et TVA déclarée, kilomètres vérifiés au barème de l'année par
`indemnite_kilometrique_centimes`, états brouillon, soumise, approuvée, refusée, remboursée, retirée, une version), deux gardes, six
fonctions (`enregistrer_note_de_frais`, `soumettre_`, `retirer_`, `approuver_`, `refuser_`, `rembourser_note_de_frais`) et le rôle
`personnel` au 421000 du plan ; une ligne ne s'écrit que par ses fonctions ou la restauration. Fichier sous sa version, `f43786e1…` sans le
saut de ligne final. Essai : `notesDeFrais.sql`, bloc NF de `rls.sql`.

**En production le 03/12/2026, `20261203161241_lettres_du_client` (289), par l'outil (LM6)** : une seule fonction, `lettres_de_mission_du_client(dossier)`
(`security definer`, `stable`, aux connectés), qui rend en une valeur les lettres PROPOSÉES au client « Documents » du dossier — jamais un
brouillon, ni le dossier du cabinet, ni les auteurs —, avec l'empreinte recalculée ; l'acceptation en ligne reste fermée (LM-Q10). Sa garde
de tête exige LM1, B1 et LM4. Fichier sous sa version, `da3e84de…` sans le saut de ligne final. Les trois contrôles attendus après 285 à 289
(copie de `replique_284` portée pas à pas) : dérive 289 fichiers `4be00aee…`, socle 85 instructions `5e5d02c4…` (inchangé), inventaire
3 965 objets `3997557b…` ; `rls.sql` entier 334 · 1 506 · 0 · 205 sur 205.

**En production le 04/12/2026, `20261203180000_relance_des_demandes_par_email` (290), collée par le cabinet (B3b, B3B-migration)** :
elle remplace la contrainte `emails_envoyes_type_check` (qui admet aussi `relance_demande`, sous son nom d'hier) et pose
`journaliser_relance_de_demande` (le rôle du service seul) ; aucune table, aucune table du socle. Le fichier entre ici sous sa
version, texte inchangé : `95eb308378e1c392caab81598e6f4fe7` sans le saut de ligne final (8 904 octets), l'empreinte que la session a
relevée sur la ligne d'historique. Les trois contrôles attendus dans le dépôt : la dérive, 290 fichiers,
`b5b3f13025934cdbb2b29ec6e335c52a` (celle que la session a relevée en production) ; l'inventaire, 3 966 objets,
`58750dcd7791d9522dbd73521c6d526f` (un de plus que 289 : la fonction) ; le socle, 85 instructions, `5e5d02c45d2f75b299dbe723fdc85ce9`
(inchangé). Égaux, base et fichiers, sur une copie de `replique_284` portée à 290 dans l'ordre de la production
(`copie_b3b_inal5`) ; `relanceDesDemandesParEmail.sql` 20/20, 4 mutations sur 4 ; `relancesDesFactures.sql` 14/14, 4 sur 4. Son
retour reste dans `supabase/preparees/retour/` (HISTORIQUE.md, « 04/12/2026 — B3B EN PRODUCTION (290) »).

**En production le 04/12/2026, `20261203180500_depart_du_client` (291), collée par le cabinet (INAL5, INAL-Q6)** : elle pose
`paquets_d_archive_telecharges` et `conservations_des_dossiers`, leurs fonctions (l'enregistrement d'un paquet, la pose et la levée
d'une conservation) et les gardes d'un dossier conservé et de sa suppression ; aucune table du socle. Le fichier entre ici sous sa
version, texte inchangé : `e6d4b7d9484a76631cd13d22827cc2dd` sans le saut de ligne final, l'empreinte que la session a relevée sur la
ligne d'historique. Les trois contrôles attendus dans le dépôt : la dérive, 291 fichiers, `31365c914340303721055ab1a7f41ea5` (celle
que la session a relevée en production) ; l'inventaire, 4 014 objets, `309f71713d6d543538dc79c0525de40a` (48 de plus que 290) ; le
socle, 85 instructions, `5e5d02c45d2f75b299dbe723fdc85ce9` (inchangé). Égaux, base et fichiers, sur la même copie portée à 291,
la migration appliquée sous le rôle `proprietaire` ; `departDuClient.sql` 49/49, 4 mutations sur 4 ; `rls.sql` entier, 342
invariants sans faute, 207 mutations sur 207, le bloc DP joué. Son retour reste dans `supabase/preparees/retour/` (HISTORIQUE.md,
« 04/12/2026 — INAL5 EN PRODUCTION (291) »).

**En production le 04/12/2026, `20261204111313_adresse_de_collecte_sans_accents` (292), par l'outil (CODEMAIL)** : elle remplace
le corps de `generate_code_email`, un objet du SOCLE (né hors migration), rien d'autre ; aucun code existant ne change. Le fichier
entre ici sous sa version, texte inchangé : la ligne d'historique garde le saut de ligne final, `c669b9d47b3b5b8071fdc62d48ab7fc9`,
l'empreinte du fichier (`f6733291…` sans lui). L'instruction du socle se re-rend de la base dans
`socle/2_objets_sans_migration.sql`, sans les fins de ligne Windows du corps d'hier ; ce corps et son déclencheur passent dans
`reprise/objets_d_hier.sql`, posés avant elle par `rejouer.py`, dont la règle 1 lui laisse le déclencheur (son nom paraît dans le
texte de sa garde de tête). Les trois contrôles, égaux en production et dans le dépôt : la dérive, 292 fichiers,
`35c9c628f53685bc4e02a05c61fdd717` ; l'inventaire, 4 014 objets, `309f71713d6d543538dc79c0525de40a` (inchangé : un corps ne
change aucun nom) ; le socle, 85 instructions, `9f871c56dec569dbe96c9abb109f2a5d` (re-rendu). `adresseDeCollecteSansAccents.sql`
17/17 en production. Son retour reste dans `supabase/preparees/retour/` (HISTORIQUE.md, « 04/12/2026 — ACCES1 ET CODEMAIL EN
PRODUCTION (292, 293) »).

**En production le 04/12/2026, `20261204112757_acces_ouverts_par_la_fonction_seule` (293), par l'outil (ACCES1)** : la policy
`memberships_write` (l'insertion d'un accès) au seul super-administrateur, `to authenticated` ; aucune table, colonne, fonction
ni déclencheur. Elle entre ici sous sa version, texte inchangé : la ligne d'historique, `1bc96737e54bb0296e0273a3fee5c2f0`,
l'empreinte du fichier. Les trois contrôles, égaux en production et dans le dépôt : la dérive, 293 fichiers,
`19a4cc51aee78a6378a5275949610773` ; l'inventaire et le socle inchangés (4 014 `309f7171…`, 85 `9f871c56…` : la policy garde son
nom, et `memberships` n'est pas du socle). `accesOuvertsParLaFonctionSeule.sql` 10/10 en production ; `droitsAcces.sql` suit
désormais les deux états (74, 81, 128 : 42501 ; les mutations 91 et 151 sous le super-administrateur). Son retour reste dans
`supabase/preparees/retour/`.

**En production le 04/12/2026, `20261204190000_plan_depuis_la_balance` (294), collée par le cabinet (PC6)** : remplace
`enregistrer_a_nouveaux` ; aucune table, colonne ni policy. Elle entre ici sous sa version, texte inchangé : la ligne d'historique,
une seule instruction, `6b6ed989662b03aea899d485d54d4d88` sans le saut final, `c61430deb2579c61c6790ef2ac8480fb` avec (l'empreinte
du fichier), ses `\r\n` ramenés à `\n` (brute, `c72f1367…`). Collée depuis un iPhone, le corps posé de la fonction porte aussi des
`\r\n` : `d8a35aae…` brut, `4ba4d3f5…` sans les retours chariot, celui du fichier — la famille « fonctions » de `signature.sql` les ramène,
494 `d8ea81a5…`, et la garde du retour les retire. Les trois contrôles, égaux en production et dans le dépôt : la dérive, 294
fichiers, `4d93460535b705e2e1b3f7f4e7dbc9ac` ; l'inventaire et le socle inchangés (4 014 `309f7171…`, 85 `9f871c56…`).
`planDepuisLaBalance.sql` 29/29 sur une copie portée à 294. Son retour reste dans `supabase/preparees/retour/`.

**En production le 04/12/2026, `20261204203955_refus_libere_le_justificatif` (295), par l'outil (NDFREF)** : remplace
`refuser_note_de_frais` (`7e9c2dc3…`) et `garder_note_de_frais` (`3964d0f0…`), libère les notes déjà refusées (aucune en
production), récrit trois commentaires ; aucune table, colonne ni policy. Elle entre ici sous sa version, texte inchangé : la ligne
d'historique, une seule instruction, 12 483 caractères, `da81925394e8c1aa05d00d660596f4cb`, l'empreinte du fichier préparé. Les trois
contrôles, égaux en production et dans le dépôt : la dérive, 295 fichiers, `968e3b3b51a6a5eff36e32d5ab768620` ; l'inventaire et le
socle inchangés (4 014 `309f7171…`, 85 `9f871c56…`). Sur une copie de `copie_a_293` portée à 295 (PC6 puis NDFREF, chacune sous sa
ligne d'historique) : les mêmes trois valeurs et les deux corps ; `refusLibereLeJustificatif.sql` 17/17 (quatre mutations
mordent), `notesDeFrais.sql` 84/84, `rls.sql` 343 · 1 531 · 0 · 207 sur 207, 8 EN ATTENTE. Son retour reste dans
`supabase/preparees/retour/`.

**Collée par le cabinet, `20261205180000_case_dossier_de_l_acces` (296, B6a)** — le commit qui la range ici ne se fusionne
qu'après le collage, une fois la ligne d'historique et les trois valeurs ci-dessous lues en production (son texte porte un
`drop constraint` : l'outil ne l'applique pas). Elle pose `memberships.droit_dossier` (vraie pour chaque accès d'avant elle,
fausse par défaut), sa garde `garder_droit_dossier` (« Banque », « Caisse » et « Achats » la supposent, 23514), la forme à neuf
de `changer_droits_acces` (celles à huit, cinq, quatre et trois l'appellent), `lit_le_dossier`, `doublon_au_depot`,
`documents_divers.deposant` et son index ; elle récrit `client_du_dossier`, `droits_sur_le_dossier`, `tracer_les_droits` et la
contrainte du droit de la trace ; aucune policy. Elle entre ici sous sa version, texte inchangé à l'octet (34 478 caractères,
une seule instruction, `0b42ccfb5b101685b7de51f3914f5631`, l'empreinte du fichier préparé). `documents_divers` étant du socle,
`socle/1_tables_sans_migration.sql` est rendu de nouveau (la colonne et l'index). Les trois contrôles attendus, relevés sur une
copie de `copie_a_293` portée à 295 (PC6, NDFREF) puis à 296 par le bloc à coller joué tel quel sous `proprietaire` (le rôle de
l'éditeur SQL, `postgres`, sur la réplique), égaux au dépôt : la dérive, 296 fichiers, `e16a9e73e1cfd55acd1574f73839a332` ; le
socle, 86 instructions, `f999c1286182ce85c99eff1624d4244f` ; l'inventaire, 4 022 objets, `e909108ec159a23077f3158418e33e50`
(huit de plus : deux colonnes, un index, un déclencheur, quatre fonctions). Le bloc rejoué se refuse sous la garde de tête ;
`caseDossier.sql` 79/79, `rls.sql` 343 · 1 531 · 0 · 207 sur 207, 8 EN ATTENTE. Son retour reste dans
`supabase/preparees/retour/`.

**Par l'outil, `20261206191106_lectures_du_client_resserrees` (297, B6c)** — VERSION PROVISOIRE, celle de la répétition : le
fichier prend la version que porte sa ligne d'historique, et le commit qui le range ici ne se fusionne qu'après l'application.
Elle resserre les lectures du client : vingt et une policies récrites en place (`alter policy`, toutes `to authenticated`) — sans
« Dossier », un accès ne lit plus que ses propres dépôts (`uploaded_by`, `deposant`, le fichier d'une de ses lignes) et ce que
ses autres cases lui ouvrent ; son dépôt exige son auteur et un fichier neuf à lui —, deux fonctions neuves
(`fichier_de_ses_depots`, `fichier_neuf_de_l_appelant`), quatre récrites à « Dossier » (`couverture_du_releve`,
`pieces_jointes_ecartees_du_client`, `honoraires_deposes_au_dossier`, `repondre_a_la_demande`) ; aucune table, colonne, ligne,
index ni déclencheur. Elle entre ici sous sa version, texte inchangé à l'octet (49 587 caractères, une seule instruction,
`b03f407ebeed24a52bd5ddd3d85ac63d`, l'empreinte du fichier préparé). Dix de ses policies étant du socle,
`socle/1_tables_sans_migration.sql` est rendu de nouveau ; et sa garde de tête relisant la forme d'hier de huit d'entre elles, que
seul le socle pose, `reprise/objets_d_hier.sql` les lui donne (le bloc « avant » de sa version) : l'export rejoué dans une grappe
neuve redonne la base portée à 297 (« 297 migrations rejouées, 98 objets du socle intercalés, 8 forme(s) provisoire(s), 0
reprise(s) » — `sous_dossiers_select` et `tiers_categories_select`, dont la forme du socle cite des fonctions à venir, reçoivent
la forme provisoire de la règle 4 devant `multi_cabinet_rls`, qui les retire puis les crée ; neuf familles de `signature.sql` sur
neuf). Les trois contrôles attendus, relevés sur une copie de `copie_a_293` portée à 296 puis à 297 par le texte appliqué comme
l'outil l'applique (sous `proprietaire`, avec sa ligne d'historique), égaux au dépôt : la dérive, 297 fichiers,
`00de9575369a013dfc6870f459903d2d` sous la version de l'historique, `20261206191106` (relevée en production le 06/12/2026 après l'application par l'outil, avec le socle et l'inventaire, égaux ; l'empreinte de la ligne d'historique, `b03f407ebeed24a52bd5ddd3d85ac63d`, celle du fichier) ; le socle,
86 instructions, `4936b53e8a7928588a1f87973703f90a` ; l'inventaire, 4 024 objets, `96dbae4bc50691277f9f6bea03b21351` (deux
fonctions de plus). Une seconde application se refuse sous la garde de tête ; `lecturesDuClientResserrees.sql` 100/100,
`caseDossier.sql` 79/79, `rls.sql` 346 · 1 573 · 0 · 216 sur 216, 7 EN ATTENTE. Son retour reste dans
`supabase/preparees/retour/` (un élargissement, à coller).

**Par l'outil, `20261207140015_exports_vers_un_logiciel` (298, EXPJ)** — appliquée le 07/12/2026 sur
l'accord du cabinet (EXPJ-migration (A), 07/12/2026, après EXPPER-Q3 (A)). Le journal des exports vers un logiciel comptable : une
table neuve (`exports_vers_un_logiciel`, une ligne par fichier parti, aucune colonne de texte libre), sa garde aux droits de
l'appelant (sans la porte d'accès devant les gardes, qui ne vise qu'une garde `security definer`), la fonction qui note
(`noter_export_vers_un_logiciel`, aux droits du propriétaire, l'accès jugé avant toute lecture), deux policies à `authenticated`
(la lecture au cabinet du dossier, la réinsertion au super-administrateur), aucune branche client ; la restrictive `deux_facteurs`
sous condition, pas posée (la double authentification exigée n'est pas en base ; sa boucle la posera). Aucune fonction ni table
d'hier remplacée, aucune ligne écrite, aucune table du socle touchée. Elle entre ici sous sa version, texte inchangé à l'octet
(24 604 caractères, une seule instruction, `47d5231bc750128aad88f037416d51e4`, l'empreinte du fichier préparé). Les trois
contrôles attendus, relevés sur une copie de `copie_a_293` portée à 297 (dérive `00de9575…`, celle de la production) puis à 298
par le texte appliqué comme l'outil l'applique (sous `proprietaire`, avec sa ligne d'historique), égaux au dépôt : la dérive, 298
fichiers, `4259880fb8f4ad91098b03b1565e72a6` sous la version provisoire — elle suit la version de l'historique, et se relève en
production après l'application ; le socle, 86 instructions, `4936b53e8a7928588a1f87973703f90a` (inchangé) ; l'inventaire,
4 052 objets, `b24436deb2e773131a39651200f98b25` (vingt-huit de plus : treize colonnes, huit contraintes, un index, un
déclencheur, deux policies, deux fonctions, la RLS). Les corps posés : `noter_export_vers_un_logiciel` `583d41f8…`,
`garder_exports_vers_un_logiciel` `1c9ca2c7…`, ceux qu'attend le retour. Une seconde application se refuse sous la garde de tête ;
`exportsVersUnLogiciel.sql` 0 en faute sur 51, douze mutations sur douze ; `accesAvantLesGardes.sql` 24/24 ;
`validationExercice.sql` 250/250 ; `rls.sql` 346 · 1 581 · 0 · 216 sur 216, 7 EN ATTENTE ; les seize autres préparées en chaîne
sur cette base, justes (C7 en dernier pose la restrictive sur la table neuve : DF1, 148 tables). Son retour reste dans
`supabase/preparees/retour/` (destructif : il retire la table, à coller, et se refuse tant que le journal porte une ligne).

## CE QUE CETTE EMPREINTE PROUVE, ET CE QU'ELLE NE PROUVE PAS

Elle compare les **fichiers** aux **migrations**. Elle ne dit rien de ce que les migrations
**reconstruisent** — et c'est une distinction qui a coûté cher.

**Mesuré le 22/09/2026** : l'historique de migrations ne porte que **30 `create table` pour 41
tables**. Douze tables ont été créées hors `apply_migration` (éditeur SQL, `execute_sql`) et
n'existaient donc dans aucun fichier — parmi elles `lignes_bancaires`, la plus grosse table du
projet, et `ecritures_brouillon`, le cœur comptable dont sortent le FEC et la balance. L'empreinte
était verte pendant tout ce temps, parce qu'elle répondait à une autre question que celle qu'on lui
posait. Une vérification qui prouve une chose plus faible que celle qu'on lui prête est la panne que
ce dépôt connaît sous plusieurs noms ; celle-ci portait sur le plan de reprise.

Le trou est comblé par le **socle**, deux instantanés du schéma vivant générés depuis `pg_catalog`.
Ils vivent dans un SOUS-DOSSIER pour rester hors de l'empreinte ci-dessus, qui ne balaie que
`supabase/schema/*.sql` : ce ne sont pas des migrations, ils ne figurent pas dans l'historique, et ils
ne s'appliquent pas tout seuls.

- **`socle/1_tables_sans_migration.sql`** — les douze tables, avec leurs contraintes, index, RLS et
  policies.
- **`socle/2_objets_sans_migration.sql`** — **le second trou, trouvé le 29/09/2026** : six colonnes et
  cinq objets ajoutés hors `apply_migration` à des tables que les migrations CRÉENT. La table était
  dans l'export, une partie d'elle non — dont `categories.compte_comptable` et `poste_2035` (les deux
  portes vers l'écriture et la 2035), `pieces.storage_hash` (l'empreinte du dédoublonnage et de la
  piste d'audit), `dossiers.assujetti_tva` et l'adresse de collecte par e-mail. Le premier fichier ne
  pouvait pas les voir : il ne regardait que les tables absentes des migrations.

Quatre contrôles les tiennent, et aucun ne remplace les autres :

- **`supabase/essais/socle.py` + `socle.sql`** — rejouent la génération depuis la base et comparent
  le socle au caractère près (78 instructions, empreinte `f01053c781688bbfbee8c70ac43924a6` des
  deux côtés le 09/10/2026, rejoué à l'intégration des trois migrations du jour, puis inchangé après
  `notes_internes_du_cabinet`, `droits_des_acces_clients` et, le 10/10/2026, `retrait_du_paiement_personnel` puis
  `plan_comptable_des_dossiers`, qui ne touchent aucune table du socle ; les trois objets que
  `paiement_personnel_des_cotisations` ajoute à `cotisations_declarees` et `ecritures_brouillon`, deux
  tables du socle, y sont), à une conversion près, dite dans les deux fichiers : les fins de ligne `\r\n` d'un
  corps de fonction.
  Une contrainte ou un index qu'une MIGRATION crée sur une colonne du complément n'en fait pas partie :
  il est dans l'export, au fichier de sa migration, et la génération l'écarte en cherchant son nom dans
  l'historique. Sans cette règle, `dossiers_statut_tva_coherent` (07/10/2026), qui lie le statut de TVA
  à `assujetti_tva`, aurait été comptée deux fois.
- **`supabase/essais/inventaire.py` + `inventaire.sql`** — comparent NOM PAR NOM tout le catalogue à
  ce que l'export reconstruit : colonnes, contraintes, index, déclencheurs, policies, fonctions, RLS
  (1 430 objets dans l'export le 10/10/2026 après `plan_comptable_des_dossiers`, empreinte
  `cccfb25cfc26abe211942930a5be473b` ; elle en ajoute 38 : quatorze colonnes,
  quatorze contraintes, un index, un déclencheur, deux policies, quatre fonctions et la RLS de ses deux tables ; la base
  en compte alors 1 564, exactement l'export et les migrations des deux autres étapes du jour — `pieces_hors_de_france`
  et `banque_du_client`, rejouées depuis leurs fichiers —, empreinte `cf9ba7dbe87c1a96bc79be53c9cdee1d` des deux côtés.
  Plus tôt : 1 392 objets, empreinte `a81a947319e4f30b6e1525bdf3ce45d7` des deux côtés le 10/10/2026, rejoué après
  `retrait_du_paiement_personnel`, qui en ajoute un : sa fonction ; 1 391 avant, après `droits_des_acces_clients`,
  qui en ajoutait 7 : les deux colonnes des droits de `memberships` et cinq fonctions ;
  1 384 avant, après `notes_internes_du_cabinet`, qui en ajoutait 19 : sept colonnes, sept contraintes, un index, un
  déclencheur, une policy, une fonction et la RLS de sa table). C'est le seul qui voie un
  objet créé hors migration ET hors socle, donc celui qui a trouvé le second trou. Il compare des
  noms, pas des définitions : un type, une policy ou un corps de fonction changés hors migration lui
  échappent. Un déclencheur de CONTRAINTE (`create constraint trigger`) y compte deux fois, comme
  déclencheur et comme contrainte, parce que le catalogue le range aussi dans `pg_constraint` (type
  `t`) : le premier, `factures_emises_avoir_sans_brouillon` (07/10/2026), a d'abord fait voir 1 116
  objets en base contre 1 115 dans l'export.
- **`src/lib/sauvegardeTables.test.ts`** — refuse, à chaque build, qu'une table du schéma manque au
  plan de sauvegarde ou l'inverse. C'est lui qui aurait attrapé `exercices_clotures`, créée le matin
  même et absente des trois sites de `sauvegarde.ts`.
- **`src/lib/sauvegardeRelations.test.ts`** — refuse, à chaque build, que le graphe de la sauvegarde
  (`RELATIONS`) diffère des clés étrangères de l'export, action à la suppression comprise. C'est en
  l'écrivant que le second trou est apparu : la clé de `pieces.sous_dossier_id` n'existait dans aucun
  fichier.

Les deux essais se rejouent à la main après toute migration : la CI n'a pas accès à la base.

**Rejoués le 10/10/2026 après `pieces_hors_de_france`** (ligne 28.5, étape e2) : le socle est inchangé
(78 instructions, `f01053c781688bbfbee8c70ac43924a6` des deux côtés — la migration ne touche aucune table
du socle) ; l'inventaire compte 1 468 objets, empreinte `81cdc82ae5d44444c52c0eaad5b0d216` des deux
côtés, la production prise sans les huit objets de ces deux migrations d'autres chantiers (deux colonnes
de `memberships`, six fonctions ; 1 476 objets en tout, `8ebeee2fda0acdb92a76b43a2ebd646d`).
`pieces_hors_de_france` en ajoute 84 : trente colonnes, trente-quatre contraintes, quatre index, trois
déclencheurs, quatre policies, sept fonctions et la RLS de ses deux tables.

**Rejoués le 10/10/2026 après `banque_du_client`** (espace client, étape P7) : le socle est inchangé
(78 instructions, `f01053c781688bbfbee8c70ac43924a6` des deux côtés — la migration ne touche aucune table
du socle) ; l'inventaire compte 1 526 objets, empreinte `62a97d519c9a761311ca9834f5d5effa` des deux
côtés, la production prise sans les 38 objets de `plan_comptable_des_dossiers` (1 564 objets en tout).
`banque_du_client` en ajoute 50 : seize colonnes, douze contraintes, six index, deux déclencheurs, six
policies — dont la lecture de `controles_releves_bancaires` à la case « Banque » —, six fonctions et la
RLS de ses deux tables.

**Rejoués le 10/10/2026 après `lectures_bancaires_au_droit_banque`** (espace client, étape P7) : le socle
CHANGE, et c'est attendu — la migration réécrit la lecture des mouvements par un accès client, une policy
de `lignes_bancaires`, l'une des douze tables du socle ; sa ligne est régénérée depuis le catalogue
(`for select to authenticated`, `client_du_dossier(dossier_id, 'banque'::text)`), et les deux côtés
rendent 78 instructions, `91ae95ec73c3b7bdc9f4307b5443144f`. L'inventaire compte 1 564 objets dans les
fichiers (`cf9ba7dbe87c1a96bc79be53c9cdee1d`) : la migration n'en ajoute aucun, elle modifie trois
policies sans les renommer ; la production en porte 1 637 (`9628a4d3da780aabddc40c22569eedcf`), égale aux
fichiers une fois celui de `revision_des_cycles` réuni (ses 73 objets).

**Rejoués le 10/10/2026 après `revision_des_cycles`** (ligne 41, étape R4), son fichier réuni : le socle est
inchangé (78 instructions, `91ae95ec73c3b7bdc9f4307b5443144f` des deux côtés — la migration ne touche aucune
table du socle) ; l'inventaire compte 1 637 objets, empreinte `9628a4d3da780aabddc40c22569eedcf` des deux
côtés. `revision_des_cycles` en ajoute 73 : vingt-sept colonnes, vingt-quatre contraintes, quatre index, trois
déclencheurs, six policies, six fonctions et la RLS de ses trois tables.

**Rejoués le 10/10/2026 après `ventes_du_client` puis `ventes_du_client_facturation`** (espace client, étape P2), leurs
fichiers réunis : le socle est inchangé (78 instructions, `91ae95ec73c3b7bdc9f4307b5443144f` des deux côtés — les deux
migrations ne touchent aucune table du socle) ; l'inventaire compte 1 650 objets, empreinte
`a2c522361a91e2a44641098ec1e1e2c6` des deux côtés. Elles en ajoutent 13 : deux colonnes (`factures_emises.valide_par`,
`transmissions_factures.cree_par`), une contrainte, neuf policies — les lectures au droit « Ventes » — et une fonction,
`supprimer_brouillon_facture` ; les huit fonctions qu'elles réécrivent gardent leur nom, et l'inventaire, qui compare
des noms, ne les voit pas changer.

**Rejoués le 11/10/2026 après `revue_analytique`** (ligne 41, étape R5), sur la réplique de l'étape, son fichier réuni :
le socle est inchangé (78 instructions, `91ae95ec73c3b7bdc9f4307b5443144f` des deux côtés — la migration ne touche aucune
table du socle) ; l'inventaire compte 1 712 objets, empreinte `326c3b413ea6b27f0dabd931a96685fb` des deux côtés (1 650,
`a2c52236…`, sans elle). `revue_analytique` en ajoute 62 : vingt et une colonnes, vingt et une contraintes, quatre
index, deux déclencheurs, quatre policies, huit fonctions et la RLS de ses deux tables. À rejouer en production après
l'application.

**Rejoués le 11/10/2026 sur la réplique de l'étape, pour `regimes_ereporting_et_pieces_ecartees`** (ligne 28.5, étape
e5a, préparée, pas encore appliquée) : le socle est inchangé (78 instructions, `91ae95ec73c3b7bdc9f4307b5443144f` des
deux côtés — la migration ne touche aucune table du socle, et le déclencheur qu'elle pose sur `pieces` vit dans son
fichier) ; l'inventaire compte 1 711 objets, empreinte `5fffd292bf513892e264ba674d261f73` des deux
côtés (la réplique sans la migration : 1 650, `a2c52236…`, la production d'aujourd'hui). La migration en ajoute 61 :
vingt-deux colonnes, dix-sept contraintes, cinq index, trois déclencheurs, quatre policies, huit fonctions et la RLS de
ses deux tables. Après l'application, les deux contrôles se rejouent contre la production.

**Rejoués le 11/10/2026 en production, les deux migrations appliquées** : le socle est inchangé (78 instructions,
`91ae95ec73c3b7bdc9f4307b5443144f` des deux côtés) ; l'inventaire compte 1 773 objets, empreinte
`4b6f605bfd59c002202749f83e4450ed` des deux côtés — les 1 650 de P2, plus les 62 de `revue_analytique` et les 61 de
`regimes_ereporting_et_pieces_ecartees`.

**Rejoués le 11/10/2026 pour `declarations_ereporting`** (ligne 28.5, étape e5b1), sur la réplique de l'étape puis
contre la production après l'application : le socle est inchangé (78 instructions,
`91ae95ec73c3b7bdc9f4307b5443144f` des deux côtés — la
migration ne touche aucune table du socle, et le déclencheur qu'elle pose sur `pieces` vit dans son fichier) ;
l'inventaire compte 1 834 objets, empreinte `417e33d59ae5172b0c4b6ab2f0e5a72a` des deux côtés (la réplique sans la
migration : 1 773, `4b6f605b…`, la production d'aujourd'hui). La migration en ajoute 61 : vingt et une colonnes, vingt
et une contraintes, cinq index, trois déclencheurs, quatre policies, cinq fonctions et la RLS de ses deux tables. La
période d'e1 en SQL (`periode_ereporting`) rend une table et non des paramètres de sortie : l'inventaire, qui compte les
arguments d'une fonction dans sa parenthèse, en aurait compté quatre là où le catalogue en compte deux. En production,
après l'application : les mêmes valeurs, socle 78 `91ae95ec…` et inventaire 1 834 `417e33d5…` des deux côtés.

**Rejoués le 11/10/2026 contre la production après `la_base_lit_le_plan_1` à `_6`** (ligne 43, étape PC2) : le socle est
inchangé (78 instructions, `91ae95ec73c3b7bdc9f4307b5443144f` des deux côtés) et l'inventaire aussi (1 834 objets,
`417e33d59ae5172b0c4b6ab2f0e5a72a` des deux côtés). Les six migrations ne créent rien : elles remplacent quatorze corps de
fonction, sous les mêmes noms et les mêmes arguments, et sept commentaires de fonction (qu'aucun des trois contrôles ne
lit) — seule la famille « fonctions » de `signature.sql` change.

**Rejoués le 11/10/2026 sur la réplique de l'étape, pour `dossier_permanent`** (ligne 41, étape R7), les six fichiers de PC2 réunis à l'export : le socle est inchangé (78 instructions,
`91ae95ec73c3b7bdc9f4307b5443144f` des deux côtés — la migration ne touche aucune table du socle ; la fonction qu'elle
remplace, `garder_source_citee`, et les déclencheurs de l'étape R1 sur `pieces` et `documents_divers` vivent dans leur
fichier) ; l'inventaire compte 1 875 objets, empreinte `ae3d8044360b924ddd75867c967236e6` des deux côtés (la réplique
sans la migration : 1 834, `417e33d5…`, la production d'aujourd'hui). La migration en ajoute 41 : seize colonnes, quinze
contraintes, trois index, un déclencheur, deux policies, trois fonctions et la RLS de sa table ; `garder_source_citee`,
remplacée sous le même nom, n'en ajoute aucun. L'inventaire de la base compte les policies du stockage : sur une
réplique qui n'en a pas le talon, il rend 8 objets de moins des deux côtés de la migration. Après l'application, les
deux contrôles se rejouent contre la production. En production, après
l'application (12/10/2026, version `20261012070920`) : les mêmes valeurs, socle 78 `91ae95ec…` et inventaire 1 875
`ae3d8044…` des deux côtés.

## Restaurer un schéma à partir d'ici — RÉPÉTÉ LE 07/11/2026

**L'export a été rejoué dans une base vide le 07/11/2026** (une grappe PostgreSQL 17 neuve, en ICU en-US comme la
production) et la base obtenue est égale à la production : `signature.sql` neuf familles sur neuf, l'inventaire, le
socle, la dérive et le relevé complet des droits. L'ordre « les migrations dans l'ordre de leur nom, puis le socle »
ne passe pas — il bute dès `20260904160206`, qui pose une policy sur `references_annuelles`, une table que seul le socle
crée — ni l'inverse, le socle étant un instantané d'aujourd'hui. Ce qui passe vit dans `reprise/` : les fondations
d'une grappe nue, la doublure de pg_net, les objets d'hier, l'écart que ni les migrations ni le socle ne portent
(`pieces.uploaded_by`, nullable en production), les onze catégories communes de la production (dix jusqu’au 29/12/2026) sous leurs identifiants,
comptes et postes (`categories_communes.sql`, une DONNÉE, posée en dernier depuis le 01/12/2026, REPBASE-Q1 : sans elle,
la restauration d'un dossier y réinsère ses catégories communes en double), et `rejouer.py`, qui intercale le socle objet
par objet (ses règles en tête). Le mode d'emploi et ses pièges : `PLAN_DE_REPRISE.md`, §4, étape 2 ; le récit : HISTORIQUE.md, « L'EXPORT
REJOUÉ DANS UNE BASE VIDE ». Les fichiers de `reprise/` ne sont ni des migrations ni le socle : ni la dérive ni
`socle.py` ni `inventaire.py` ne les lisent.

Deux choses que ces fichiers ne recréent pas, et qu'il faut avoir sous la main avant :

- **les comptes `auth.users`**, avec leurs UUID d'origine — plusieurs migrations posent des clés
  étrangères vers eux, dont quatre en NOT NULL ;
- **les secrets et l'extension `pg_net`** selon ce que l'hébergeur fournit par défaut.

Le reste est dans `PLAN_DE_REPRISE.md`.
APPLIQUÉE le 07/12/2026 sous `20261207140015` : la ligne d'historique `47d5231b…`, les deux corps `583d41f8…` et `1c9ca2c7…`, la table vide ; relevés en production et égaux au dépôt : la dérive, 298 fichiers, `e0ca6908aa9f4321949d2cad8254cd49` ; l'inventaire, 4 052 objets, `b24436deb2e773131a39651200f98b25` ; le socle non rejoué (aucune de ses tables touchée).

**Par l'outil, `20261207144325_part_personnelle_des_pieces` (299, PARTND)** — appliquée le 07/12/2026 sur l'accord du cabinet
(PARTND-migration (A)), texte inchangé à l'octet (une instruction, `986b85fd611f3a6719e1c303765bc37c`, l'empreinte du fichier
préparé et de la ligne d'historique). Neuf colonnes nulles de `pieces`, la contrainte `pieces_part_personnelle`, la garde
`garder_part_personnelle` et trois fonctions aux droits de l'appelant ; rien ne se retire. Relevés en production et égaux au
dépôt : la dérive, 299 fichiers, `44142b859608117ad2eb8467ecda237c` ; l'inventaire, 4 067 objets,
`04a8cb4530d86fdb65174a1e5f94694b` (quinze de plus) ; le socle non rejoué (86 `4936b53e…` côté dépôt, inchangé). Son retour reste
dans `supabase/preparees/retour/` (destructif, à coller, refusé tant qu'une pièce porte une part).

**Par l'outil, `20261207154518_deductions_du_medecin` (300, MEDS2)** — appliquée le 07/12/2026 sur l'accord du cabinet (MEDS2-migration (A)), texte inchangé à l'octet (`0e4e43292143edf924ef60c291acfead`, l'empreinte du fichier préparé et de la ligne d'historique). Une table, sa policy du cabinet, sa garde et la porte ; rien ne se retire. Relevés en production et égaux au dépôt : la dérive, 300 fichiers, `ed87dd01aaa4c1cfbddb29e76ae00c18` ; l'inventaire, 4 092 objets, `45a8ea98fdfc77acbcbc3f3371e3514d` ; le socle non rejoué. Son retour reste dans `supabase/preparees/retour/` (destructif, à coller, refusé tant qu'une ligne existe).

**Par l'outil, `20261208052821_compte_au_plan_general` (302, PCG3-Q4), `20261208052854_achats_regles_par_le_releve` (303, ACHREG-Q2)
et `20261208052947_categories_couvertes_par_les_2_pourcent` (304, MEDS3)** — appliquées le 08/12/2026 sur l'accord du cabinet
(PCG3Q4-migration, ACHREGQ2-migration et COUV-migration (A)), textes inchangés à l'octet (`2a765cbf54069ec99cd4ac6042f7e562`,
`5676d5e77dcd360408a12a0a8ff5b01c`, `720a737741abbb2c8839216202f6818c` : l'empreinte du fichier préparé et de la ligne
d'historique). 302 : la contrainte `ecritures_brouillon_compte_au_plan_general` sur une table du socle, que
`socle/1_tables_sans_migration.sql` porte désormais (son retour la lui retirerait aussi) ; 303 : une fonction `security definer`
qui ne rend que des identifiants de pièces ; 304 : une table, sa policy du cabinet, sa garde et la porte. Rien ne se retire.
L'export n'a toujours pas le fichier de la 301 (`sorties_d_immobilisations`, `20261207182648`), gardé dans `supabase/preparees/`
jusqu'à la levée des sorties. Relevés en production et égaux au dépôt : la dérive sans elle, 303 fichiers et 303 migrations,
`06db0873f0a012b9ddd3e9fe2a0d207f` (son fichier compté sous sa version, 304 et 304, `e8771f6a128b992d0d7f341fe1a9d418`) ; le
socle, 86 instructions, `12bb2d7b2eae7ab9f38461ec5f62019b` ; l'inventaire, 4 109 objets, `7fed31607c8d5d0b82343205b697a520` côté
dépôt, et 4 142, `00d078f7c4e2a8519148d5d8f1089409`, la valeur de la production, avec le fichier de la 301 (ses 33 objets). Les
mêmes valeurs sur une copie de `copie_a_293` portée à 304 par ces fichiers. Leurs trois retours restent dans
`supabase/preparees/retour/`, à coller (304, destructif, refusé tant qu'une marque existe).
**Par l'outil, `20261208071623_vehicules_au_reel` puis `20261208071654_bareme_hors_des_vehicules_au_reel` (305 et 306, la préparée 28 et la 35).** Appliquées le 08/12/2026, la 28 avant la 35 (VEHPLAF7-migration (A)), empreintes d'historique égales aux fichiers (`f8084f9a35c4745b418cc4ef6351bb9b` et `35e9f1d7794462e893be77ed53850e6a`, une instruction chacune ; la 35 vérifie l'empreinte du corps de la garde que la 28 pose) ; chaque fichier se RENOMME ensuite à la version que l'outil lui donne, texte inchangé. Rejouées sous ces versions sur une copie de réplique égale à la production à 304 (dérive `e8771f6a128b992d0d7f341fe1a9d418`, inventaire 4 142 `00d078f7c4e2a8519148d5d8f1089409`), chacune avec sa ligne d'historique : la dérive, 306 fichiers — cet export et les quatre fichiers de 301 à 304 tirés de l'historique de la copie, que leur rangement apporte —, `d9d5b8192117c080bcd47db4bf300910` des deux côtés, à relever de nouveau sous les versions réelles ; l'inventaire, 4 185 objets, `abe19387891d51cccca06951afa49f98` des deux côtés (43 de plus : la table sous RLS, ses dix-huit colonnes, dix-sept contraintes, un index et sa policy, trois déclencheurs — dont celui de la 35 sur `vehicules` — et deux fonctions) ; le socle non touché par elles (côté base, 86 `12bb2d7b…` avant et après). Ce socle-là n'est plus celui du fichier depuis la 302 : la contrainte `ecritures_brouillon_compte_au_plan_general` manque à la création de `ecritures_brouillon` dans `1_tables_sans_migration.sql` (86 `4936b53e…` côté dépôt), à re-rendre avec le rangement de la 37. Leurs retours restent dans `supabase/preparees/retour/` : celui de la 35 d'abord ; celui de la 28, destructif, à coller, refusé tant que la 35 est en base. **Relevé en production après l'application (08/12/2026, versions réelles `20261208071623` et `20261208071654`) :** la dérive, 305 fichiers et 305 migrations hors de la 301 (dont le fichier attend la levée des sorties), `2d18370542827bd8766b873e5015a2d8` des deux côtés ; l'inventaire, 4 185 objets `abe19387891d51cccca06951afa49f98` en base, 4 152 `e244ee9d163e13d52410fbe2977b1a57` dans l'export — les 33 objets d'écart sont ceux de la n° 26.
**Par l'outil, `20261208100203_natures_de_recette_et_seuils_propres` (307, la préparée 39).** Appliquée le 08/12/2026 par `apply_migration`, nom `natures_de_recette_et_seuils_propres`, texte égal au fichier (md5 `53124e6699be2cd556f1be877cdaceff`, 17 160 octets, aucune suppression), sur TVA4Q1-migration (B) : deux tables au cabinet seul (`professions_a_seuils_propres`, `natures_de_recette_pour_la_franchise`), leurs gardes `security definer`, la porte `_acces_avant_les_gardes` posée en clair et la restrictive `deux_facteurs` sous condition. Empreinte de la ligne d'historique égale au fichier, une instruction. En production à 307 : la dérive hors de la 301, 306 des deux côtés, `5178307758ee5c72d8d3ef2c2e1411c9` ; l'inventaire, 4 212 objets en base (`66af85c01708f29dbda11e7e77d51adc`), 4 179 dans l'export (`065b7dbad757128700ff86756354cec4`), l'écart étant les 33 objets de la n° 26 ; le socle inchangé. Rejouée avant le rangement sur une copie de `copie_a_293` portée à 306 (fonctions 512, policies 287, colonnes 1 554, déclencheurs 301, contraintes 1 209, empreintes égales à la production) : `banc.py seules 39` juste, `restauration.sql` IDENTIQUE avec une case et deux natures semées, `rls.sql` 0 en faute (1 629 vérifications, 216 mutations sur 216). Son retour reste dans `supabase/preparees/retour/` (un `drop` des deux tables, à coller : il efface les cases et les natures posées).

**Par l'outil, `20261209124107_registre_sans_part_personnelle` (308, la préparée 40) et `20261209124216_justificatif_au_nom_de_l_entreprise`
(309, la préparée 41).** Appliquées le 09/12/2026 sur l'accord du cabinet (PARTNDR-migration (A), MANQ2Q2-migration (A)), textes
inchangés à l'octet (`97c92bea9195f3fb0acdf950b6b0213f` et `fde2575e975c038a95d95830e6ff28d5` : l'empreinte du fichier préparé et de la
ligne d'historique). 308 : deux fonctions `security definer` qu'aucun rôle de l'API n'exécute et leurs deux déclencheurs, l'un sur
`immobilisations` (une table du socle : un déclencheur n'en est pas, le socle ne change pas), l'autre sur `pieces` ; 309 : la colonne
`notes_de_frais.justificatif_au_nom_de`, ses deux contraintes et une seconde forme d'`enregistrer_note_de_frais`, à quinze paramètres
(celle à quatorze reste). Rien ne se retire. Relevés en production le 09/12/2026, en lecture seule, et égaux au dépôt : la dérive hors
de la 301 (dont le fichier attend la levée des sorties), 308 fichiers et 308 migrations, `8df898f34af4f6446c8df1575c4b0052` ; le
socle, 86 instructions, `12bb2d7b2eae7ab9f38461ec5f62019b` ; l'inventaire, 4 220 objets en base, `8434ae2cb3c1f73017d47b53bea4fca1`,
égal à l'export augmenté du fichier de la 301 (4 187 `e416170db5768ef659555fc6dcf6912c` sans lui : les 33 objets de la n° 26). Les
mêmes valeurs sur une copie de `copie_a_293` portée à 309 par ces fichiers, où les essais sont justes (`registreSansPartPersonnelle`
17/17, `justificatifAuNomDeLEntreprise` 28/28, `notesDeFrais` 84/84, `refusLibereLeJustificatif` 17/17, `partPersonnelleDesPieces`
30/30, `cumulReprisDesBiens` 34/34, `accesAvantLesGardes` 24/24, `validationExercice` 250/250, les quatre balayages du catalogue
0 en faute) et `rls.sql` 0 en faute (346 invariants, 1 629 vérifications, 216 mutations sur 216, 7 EN ATTENTE). Leurs retours
restent dans `supabase/preparees/retour/`, à coller (celui de la 309, destructif : il efface ce que chaque note dit de son
justificatif).

**Collées par le cabinet, `20261210090100_nature_taxable_des_recettes` (310, la préparée 43) et `20261210100000_remises_des_lignes`
(311, la préparée 42).** Collées le 10/12/2026 dans l'éditeur SQL, sur l'accord du cabinet (TVACMPQ1-migration (A), RL-migration (A)),
chacune avec sa ligne d'historique ; textes inchangés à l'octet (`d0b97af1be2dc7adc37db82e8fae0cbc` et `3c1e589559ca38855fd6ca64e825c6e1` :
l'empreinte du fichier préparé et celle de la ligne d'historique, fins de ligne ramenées à `\n`). 310 : la contrainte des natures de
recette élargie à `taxable` et le commentaire de la table récrit ; ni table, ni colonne, ni fonction. 311 : les colonnes
`facture_lignes.remise_centimes` et `remise_motif` et leurs contraintes, `centimes_ligne_remisee`, la garde des remises et son
déclencheur, et les corps neufs d'`enregistrer_facture`, `montants_par_taux_facture` et `garder_montants_a_la_validation`. Aucune ne
touche le socle. Relevés en production le 10/12/2026, en lecture seule, et égaux au dépôt : la dérive hors de la 301 (dont le fichier
attend la levée des sorties), 310 fichiers et 310 migrations, `6500893b000f1a2518f54556a4b8b82f` ; l'inventaire, 4 228 objets en
base, `e18b8b66c39934168dd8d2a9071e718f`, égal à l'export augmenté du fichier de la 301 (4 195 `8d4543e27702b2a6da880967767964c0`
sans lui : les 33 objets de la n° 26) ; le socle, côté dépôt, 86 `12bb2d7b2eae7ab9f38461ec5f62019b`, inchangé. Leurs essais et
`rls.sql` n'ont pas été rejoués lors du rangement (à jouer par la session principale). Leurs retours restent dans
`supabase/preparees/retour/`, à coller (celui de la 311 refusé tant qu'une ligne porte une remise, celui de la 310 tant qu'une
catégorie porte « taxable »).

**La sortie d'un bien : `20261207182648_sorties_d_immobilisations` (301, la préparée 26, par l'outil), `20261210150000_ecritures_des_sorties`
(312, la préparée 30, collée par le cabinet), `20261210150457_sorties_a_la_validation` (313, la 33, par l'outil) et
`20261210150542_biens_sortis_figes` (314, la 34, par l'outil).** La 26, en production depuis le 07/12/2026, avait son fichier gardé hors
de l'export jusqu'à la levée des sorties ; elle y entre avec les trois autres, textes inchangés à l'octet. La 30 a été collée le
10/12/2026 dans l'éditeur SQL avec sa ligne d'historique (SORTIE3-migration (A)), sous la version fixée dans son bloc ; la 33 puis la 34
par `apply_migration` le même jour, sur le message du cabinet, l'outil leur donnant l'heure du moment (les fichiers, rangés d'abord sous
des versions provisoires, `20261210160000` et `20261210170000`, sont renommés à celles-ci, contenu inchangé). Empreintes des lignes
d'historique égales aux fichiers : `20e08451e73bbfa95cbc18a5aa67650c` (36 408 octets), `16090980aff77316180e64a76c79d1ee`,
`708f23046e56eb74e9027a688fb367a6`. Le socle se régénère avec la 30 (la colonne `ecritures_brouillon.sortie_id`, sa clé, ses contraintes,
son index). Relevés en production le 10/12/2026, en lecture seule, et égaux au dépôt, la 301 comprise pour la première fois : la dérive,
314 fichiers et 314 migrations, `78e75b07581347ecc26464212119c24b` ; le socle, 87 instructions, `b37609403224202e902926e05434c95e` ;
l'inventaire, 4 248 objets, `9cc83366fb4e8f07ff1b7ddfd356c5cd`. Leurs essais et `rls.sql` n'ont pas été rejoués en production (justes
sur une copie de `copie_a_293` portée à 311 puis à 314, RLSPREM-Q1 ouverte). Leurs quatre retours restent dans
`supabase/preparees/retour/`, à rejouer à rebours (34, 33, 30, 26), celui de la 30 refusé tant que la 33 est en base.

**Par l'outil, `20261214083443_acces_client_hors_de_l_equipe` (315, la préparée 46).** Appliquée le 14/12/2026 par `apply_migration`
sur l'accord du cabinet (ACCEQ-migration (A)), texte inchangé à l'octet (`161d4aebf8627dff753147d9b8475b13`, 11 087 octets : l'empreinte
du fichier préparé et celle de la ligne d'historique, une instruction qui garde sa fin de ligne) ; le fichier, préparé sous
`20261212143000`, se renomme à la version que l'outil lui a donnée, contenu inchangé. Une garde `security definer`,
`garder_acces_hors_de_l_equipe()`, `search_path` fixé, qu'aucun rôle de l'API n'exécute (corps `8bd056b426699faa593e2334061b29f2`),
et son déclencheur AFTER ROW INSERT OR UPDATE OF user_id, dossier_id sur `memberships` (une table du socle : un déclencheur n'en est
pas, le socle ne change pas) ; ni table, ni colonne, ni policy, ni droit ; rien ne se retire, aucun accès d'hier n'est relu. Relevés
en production le 14/12/2026, en lecture seule, et égaux au dépôt : la dérive, 315 fichiers et 315 migrations,
`8148ee80e0995c27190b8f6d38865a27` ; le socle, 87 instructions, `b37609403224202e902926e05434c95e` ; l'inventaire, 4 250 objets,
`6021955a30840b417a354dfb18666ff2` (la garde et son déclencheur de plus qu'à 314) ; `signature.sql` égal sur ses neuf familles à
la copie qui suit (déclencheurs 316, fonctions 526). Les mêmes valeurs sur une copie semée de la réplique mère, rebâtie le
14/12/2026 à 314 (`rejouer.py`, `signature.sql` égal à la production), portée à 315 par ce fichier sous sa ligne d'historique, où
les essais sont justes (`accesClientHorsDeLEquipe` 19/19 avec la migration, `accesOuvertsParLaFonctionSeule` 10/10, `droitsAcces`
115/115, `dossierDuCabinet` 0 en faute sur 31 étapes, `adresseDesAccesRetires` 33/33, `auteurDesOuvertures` 39/39,
`traceDesDroits` 54/54, `caisse` 687/687, `factures` 145/145, `signeEtChronologieALaValidation` 16 et ses 4 mutations sur 4,
`ventesFacturees` 339/339, `validationExercice` 250/250, les quatre balayages du catalogue 0 en faute) et `rls.sql` 0 en faute
(350 invariants, 1 633 vérifications, 219 mutations sur 219, 7 EN ATTENTE). Ni l'essai ni `rls.sql` n'ont été rejoués en
production lors du rangement. Son retour reste dans `supabase/preparees/retour/` (le `drop` du déclencheur et de la garde, à
coller, après avoir baissé `ACCES_CLIENT_HORS_DE_L_EQUIPE_PREVU`).

**Collées par le cabinet, `20261212090000_date_d_emission_exigee` (316, la préparée 45) puis `20261212090200_facture_deja_payee`
(317, la préparée 44).** Collées le 14/12/2026 dans l'éditeur SQL, dans cet ordre, sur l'accord du cabinet (DATEEM-migration (A)),
chacune avec sa ligne d'historique sous la version de son fichier — antérieure à celle de la 46 : l'export, comme la dérive, les
range avant elle ; textes inchangés à l'octet (`272649e33c9fe313b856ee28f38cee5f`, 62 090 octets, et `9fd08418550e4e25ece128a6cd0088d7`,
64 868 octets : l'empreinte du fichier et celle de la ligne d'historique, fins de ligne ramenées à `\n` ; les lignes collées portent
des retours chariot, comme les corps des deux fonctions, que les gardes des préparées ôtent avant de comparer). 316 :
`date_d_emission_a_enregistrer(jsonb, boolean)`, neuve, INVOKER, `stable`, au chemin fixé, qu'aucun rôle de l'API n'exécute (corps
`6f073cab40e7042fbd8c4045259253a8`), et le corps d'`enregistrer_facture` qui l'appelle : une facture ou un avoir ne se valide plus
sans sa date d'émission (22023, aux mots de l'écran), un brouillon sans date se date du jour de Paris. 317 : la colonne
`factures_emises.deja_payee` (booléenne, fausse d'emblée, jamais nulle), la contrainte `factures_emises_deja_payee_d_une_facture`, et
le corps d'`enregistrer_facture` repris sur celui de la 45 (54 586 caractères, `ff8f1dd6c498b3c88c4b7163af77bda8`) ; la garde du gel
inchangée (`d79a5f95…`). Ni table, ni policy, aucun droit ouvert ; le socle ne change pas. Relevés en production le 14/12/2026, en lecture
seule, et égaux au dépôt : la dérive, 317 fichiers et 317 migrations, `03628de2e7023df6990f268199dfe589` ; le socle, 87 instructions,
`b37609403224202e902926e05434c95e` ; l'inventaire, 4 253 objets, `7c72f8b5692d3f0c68ac5f1444ddf6bb` (la fonction de la date, la colonne
et la contrainte de plus qu'à 315) ; `signature.sql` égal sur ses neuf familles à la copie qui suit (colonnes 1 568, contraintes 1 227,
fonctions 527). Les mêmes valeurs sur une copie de la copie semée à 315 (hors du dépôt, son semis complété par le correctif de c10), portée à 317
par les deux blocs collés sous leurs lignes d'historique, où sont justes `dateDEmissionExigee` (19 et 8 mutations sur 8),
`factureDejaPayee` (18 et 8 sur 8), `factures` 145/145 (`psql -1`), `mentionsFigees` (213, 23 sur 23), `remisesDesLignes` (49, 13 sur
13), `acomptesDesDevis` (129, 39 sur 39), `devis` (190, 17 sur 17), `numerotationContinue` 67/67, `validationExercice` 250/250,
`ventesFacturees` 339/339, trente-trois autres essais et les quatre balayages du catalogue ; `rls.sql` 0 en faute (352 invariants,
1 635 vérifications, 219 mutations sur 219, 9 EN ATTENTE) ; au banc du leurre, les deux essais, désormais joués en production, SÛRS.
`factureInternationale` et `deuxFacteurs`, essais de préparées que la copie ne porte pas (e7a, la 20), n'y prouvent rien ; la chaîne
juge le second avec la 20. Dix essais en faute sur cette copie le sont à l'identique sur la même base ramenée à 315 par les deux retours :
sept qui ne trouvent pas leur jeu de départ dans le semis (`abandonTransmission`, `encaissementsFactures`, `statutsFacturesRecus`,
`transmissionsEncaissements`, `transmissionsFactures`, `notesInternes` ; `cabinetNeuf`, de réplique seulement), `restauration` (4
sur 19, « rien n'est prouvé »), et deux listes de déclencheurs du brouillon qui ignorent ceux de la sortie d'un bien
(`ecrituresVentesFacturees` 151, `reglerLePlanDuDossier` 142 ; `ecritures_brouillon_sortie_lignes`, ses jumeaux et
`ecritures_brouillon_tient_sa_citation_sortie`, posés par la 312). Le banc des préparées sur cette copie : 47 à 53 seules justes,
e7a refusée par sa garde de tête (son `enregistrer_facture` de novembre, à reprendre sur le corps du jour : pas une empreinte seule),
la chaîne des seize juste (inventaire 4 738 au bout, `rls.sql` 248 mutations sur 248), ses retours à rebours rendant la signature de
317. Les deux retours ramènent `signature.sql` à celle de 315 sur ses neuf familles ; ils restent dans `supabase/preparees/retour/`, à
coller, celui de la 44 d'abord (refusé tant qu'une facture porte la case), puis celui de la 45 ; celui de la 42 ne se joue qu'après
eux. `FACTURE_DEJA_PAYEE_PREVUE` et les deux `FACTURE_DEJA_PAYEE_EN_BASE` restent baissés jusqu'à l'essai d'une facture cochée sur le
bac à sable de Super PDP (MANQ2Q1-Q1 (B)) ; la 45 n'avait pas de drapeau.

**Par l'outil, `20261214145507_numero_de_la_facture_tu_au_client` (318, la préparée 49) puis
`20261214145638_remede_de_la_sortie_reportee` (319, la préparée 50).** Appliquées le 14/12/2026 par `apply_migration`, dans cet
ordre, sur l'accord du cabinet (CAISSE-NUM-migration (A), SORTIE-MSG-migration (A)), chacune sous la ligne d'historique que l'outil
date : les fichiers, préparés sous `20261214160200` et `20261214160400`, se renomment à ces versions ; textes inchangés à l'octet
(`0a10f961875c6984ab03ab0fe6b91895`, 18 603 octets, et `b5474e2622f1a361bfb863a0c0506520`, 19 119 octets : l'empreinte du fichier et
celle de la ligne d'historique). 318 : le corps de `regler_piece_par_la_caisse` (`3987a4b258357279f6c6204dcd822188`, au lieu de
`c8b8e39e…`, celui de 165) et son commentaire — l'exemplaire d'une facture source que le client « Caisse » sans « Ventes » paie en
espèces se refuse sans le numéro de la facture, son cabinet pour remède (22023, au rang du refus d'hier, avant la date) ; le chef et
le client « Ventes » le lisent sous le numéro, comme hier. 319 : le corps de `garder_sorties_a_la_validation`
(`803c3449ba540641d3160d898b5c782e`, au lieu de `75f7af86…`, celui de 313) et son commentaire — le remède de la sortie reportée dont
l'écriture est encore datée, adouci, le geste le plus léger d'abord (SORTIE-REPORTEE-Q1 (A)). Ni table, ni colonne, ni policy, aucun
droit ouvert ; deux fonctions `security definer`, au chemin fixé, leurs droits d'exécution inchangés. Relevés en production le
14/12/2026, en lecture seule, et égaux au dépôt comme à une copie de la copie semée à 317 portée à 319 par les deux textes sous leurs
lignes d'historique : la dérive, 319 fichiers et 319 migrations, `d20eb02c5f6741e691fba57b55b6968b` ; le socle, 87 instructions,
`b37609403224202e902926e05434c95e`, et l'inventaire, 4 253 objets, `7c72f8b5692d3f0c68ac5f1444ddf6bb`, inchangés depuis 317 ;
`signature.sql`, égal sur ses neuf familles, qui ne change depuis 317 que celle des fonctions (527, `e88b2dc7ceacc6cbe3e10d7c1773eed7`) ;
les deux corps en base, `3987a4b2…` et `803c3449…`. Sur cette copie, `caisse` est juste
(693 verdicts, les contrôles 290 à 290e joués, sans EN ATTENTE ; à 317, 690 et la ligne qui attendait la 49),
`sortiesALaValidation` aussi (0 en faute sur 24, 11 mutations sur 11 : SV-B9 attend le remède adouci, et la mutation M11, qui rend
celui d'hier, mord ; à 317, 10 sur 10 et SV-B9 sur le remède d'hier), `rls.sql` 0 en faute (352 invariants, 1 635 vérifications,
219 mutations sur 219, 9 EN ATTENTE), et les six autres essais que le tableau du banc leur donnait, justes
(`caisseSuppression`, `especesDuClientHorsDesReprises`, `pieceDUnPaiementDansSonDossier`, `reglementsDeLaPieceCitee`,
`validationDesPaiementsParLaCaisse` ; `banquePartageeALaValidation` 0 en faute sur 17, 8 mutations sur 8). Le banc des préparées sur
cette copie : 47, 48, 51, 52 et 53 seules justes (seconde application refusée, signature rendue par le retour, réapplication) ; la
chaîne des quatorze juste (319 au départ ; au bout, la dérive 333, le socle 102 et l'inventaire 4 738, `rls.sql` 248 mutations sur
248, 52 essais justes), ses retours à rebours rendant la signature et les trois contrôles de 319. Ni les essais ni `rls.sql` n'ont été
rejoués en production par ce rangement. Les deux retours restent dans `supabase/preparees/retour/`, par l'outil (aucune instruction
de retrait), indépendants l'un de l'autre et joués à rebours sur la copie — celui de la 50, puis celui de la 49 —, ramenant
`signature.sql` à celle de 317 sur ses neuf familles ; chacun se refuse ensuite par sa garde de tête. Chacun se joue son drapeau
baissé d'abord (`REMEDE_DE_LA_SORTIE_REPORTEE_PREVU`, `NUMERO_TU_AU_CLIENT_SANS_VENTES_PREVU`), et son fichier quitte l'export. Les
deux drapeaux sont levés avec ce rangement : l'écran dit le remède adouci, et l'ordre des refus du paiement d'une pièce par la caisse
porte le refus neuf ; le registre des refus de la base reçoit la phrase « client seul ».

**Par l'outil, `20261214153014_version_lue_des_articles_et_des_contacts` (320, la préparée 47).** Appliquée le 14/12/2026 par
`apply_migration`, sur l'accord du cabinet (VERSART-migration (A)), sous la ligne d'historique que l'outil date : le fichier, préparé
sous `20261214150000`, se renomme à cette version ; texte inchangé à l'octet (`d443325316f44675e4243c7ae11314e7`, 31 511 octets :
l'empreinte du fichier et celle de la ligne d'historique). 320 : les corps d'`enregistrer_article` (`03e8169fd47c17b11ba0141f876afd77`,
au lieu de `28abb027…`) et d'`enregistrer_contact` (`9564853592223baf08a7f7040fa050c8`, au lieu de `14869272…`), recopiés de
`pg_get_functiondef` (leurs corps s'ouvrent désormais par `$function$`), et leurs commentaires — une modification qui porte
`version_lue` ne s'écrit que sur la version de la ligne lue : une autre, une microseconde d'écart comprise, se refuse (22023, « … a
changé depuis sa lecture : le relire avant de l'enregistrer. ») ; une version qui n'est pas une date, de même (« La version lue … se
donne par la date de sa dernière modification. ») ; une saisie sans la clé s'écrit comme hier, et `importer_contacts` refuse
toujours la clé. Ni table, ni colonne, ni policy, aucun droit ouvert ; deux fonctions `security definer`, au chemin fixé, leurs droits
d'exécution inchangés. Relevés en production le 14/12/2026, en lecture seule, et égaux au dépôt comme à une copie de la copie semée à
317 portée à 320 par les trois textes de 318, 319 et 320 sous leurs lignes d'historique : la dérive, 320 fichiers et 320 migrations,
`9df4a93d1ee67abbc0ee8f5af434e95d` ; le socle, 87 instructions, `b37609403224202e902926e05434c95e`, et l'inventaire, 4 253 objets,
`7c72f8b5692d3f0c68ac5f1444ddf6bb`, inchangés depuis 317 ; `signature.sql`, égal sur ses neuf familles, qui ne change depuis 319 que
celle des fonctions (527, `55841d21ed8860bcb83a7dfac59bcb55`) ; les deux corps en base, `03e8169f…` et `9564853…`. Sur cette copie,
`versionLueDesArticlesEtDesContacts` est juste (26 contrôles et 15 mutations sur 15 qui mordent, sa ligne « 00 » disant la
migration présente, sans EN ATTENTE), comme les sept autres essais que le tableau du banc lui donnait (`articles` 149 et 10 sur 10,
`contacts` 209 et 15 sur 15, `importContacts` 61 et 12 sur 12, `fichesLieesAuxDossiers` 0 en faute sur 76 étapes, `codesDesClients`
30 verdicts justes, `devisCitentUnContact` 26 et 2 sur 2, `ventesClient` 83 et 7 sur 7) et les communs (`validationExercice` 250/250, les quatre balayages
du catalogue 0 en faute) ; `rls.sql` 0 en faute (352 invariants, 1 635 vérifications, 219 mutations sur 219, 9 EN ATTENTE) ; au banc
du leurre, `versionLueDesArticlesEtDesContacts`, désormais joué en production, et `importContacts`, dont un libellé change, SÛRS. Le
banc des préparées sur cette copie : 48, 51, 52 et 53 seules justes (seconde application refusée, signature rendue par le retour,
réapplication) ; la chaîne des treize juste (320 au départ ; au bout, la dérive 333, le socle 102 et l'inventaire 4 738, `rls.sql`
248 mutations sur 248, 45 essais justes), ses retours à rebours rendant la signature, le socle et l'inventaire de 320. Ni les essais
ni `rls.sql` n'ont été rejoués en production par ce rangement. Son retour reste dans `supabase/preparees/retour/`, par l'outil (aucune
instruction de retrait) : joué sur la copie, il rend les deux corps de 319 (`28abb027…`, `14869272…`) et la signature de 319 sur ses
neuf familles (les fonctions, `e88b2dc7…`), l'essai n'y laissant que sa ligne EN ATTENTE ; il se refuse ensuite par sa garde de tête,
et la 47 réappliquée rend la signature de 320. Il se joue `VERSION_LUE_DES_FICHES_PREVUE` baissé d'abord et l'écran déployé, avant
celui de LM3, et son fichier quitte l'export. Le drapeau est levé avec ce rangement : chaque modification d'un article ou d'un
contact (sa fenêtre, la fiche liée au dossier d'un client, le prix d'un article remis depuis une facture) donne la version qu'elle a
lue, et l'écran dit le refus sur la fiche relue, dans les deux espaces ; aucune Edge Function n'appelle ces deux fonctions.

**Par l'outil, `20261214161347_envois_reserves_et_issue_inconnue` (321, la préparée 51) puis
`20261214161447_pages_lues_a_la_reception` (322, la préparée 53).** Appliquées le 14/12/2026 par `apply_migration`, dans cet ordre,
sur l'accord du cabinet (MAILPLAFOND-migration (A), EXTRACTPAGES-migration (A) ; le plafond des pages, 10 000 par dossier et par
jour de Paris, EXTRACTPAGES-Q2 (A)), chacune sous la ligne d'historique que l'outil date : les fichiers, préparés sous
`20261214163000` et `20261214163400`, se renomment à ces versions ; textes inchangés à l'octet (`1a66e2b8d9c0e26a4a1aec4b9b3689ac`,
16 811 octets, et `90de6ffb0ac2f3dd9a28a26633181c62`, 16 293 octets : l'empreinte du fichier et celle de la ligne d'historique). 321
(MAIL-PLAFOND-Q1 (A), MAIL-ISSUE-Q1 (A)) : la table `envois_du_jour` (le dossier, en cascade, le jour de Paris et le nombre
d'e-mails, sous RLS, sans droit des rôles de l'API ni policy permissive — la restrictive `deux_facteurs` ne se pose qu'avec la
double authentification), sa garde `garder_envois_du_jour` et son déclencheur, `reserver_un_envoi` et `rendre_un_envoi` au rôle du
service seul ; la colonne `emails_envoyes.issue_inconnue`, non nulle, fausse par défaut, sous la contrainte
`emails_envoyes_issue_inconnue_sans_resend`. 322 (EXTRACT-PAGES-Q1 (B)) : la table `pages_du_jour` (le dossier, le jour de Paris et
les pages lues pour la réception, même règle), sa garde `garder_pages_du_jour` et son déclencheur, `reserver_des_pages` et
`regler_des_pages` au rôle du service seul. Aucun droit ouvert à une session, aucune policy ajoutée. Relevés en production le
14/12/2026, en lecture seule, et égaux au dépôt comme à une copie de la copie semée à 317 portée à 322 par les cinq textes de 318 à
322 sous leurs lignes d'historique : la dérive, 322 fichiers et 322 migrations, `d2219c2a67ef9950eedd2b82b96c97a4` ; le socle, 87
instructions, `b37609403224202e902926e05434c95e`, inchangé depuis 317 ; l'inventaire, 4 277 objets,
`c57d429e4f33135c650a914b97af9a1a` (24 de plus qu'à 320) ; `signature.sql`, égal sur ses neuf familles (colonnes 1 575 `1a1c9a5d…`,
contraintes 1 234 `1f98c51f…`, déclencheurs 318 `8267033e…`, droits des fonctions 533 `3fe54b4c…`, droits des tables 144
`df553318…`, fonctions 533 `39f31c1d…`, index 422 `d4932c4b…`, policies 272 `e1ccf892…`, inchangées depuis 320, RLS 144
`be8439dd…`). Sur cette copie, `envoisReservesEtIssueInconnue` est juste (7 étapes, sans EN ATTENTE) et `pagesLuesALaReception`
aussi (6 étapes), comme les autres essais que le tableau du banc leur donnait (`envoiDesDevis` 26 et 5 mutations sur 5,
`relanceDesDemandesParEmail` 21 et 4 sur 4, `relancesDesFactures` 14 et 4 sur 4) et les communs (`validationExercice` 250/250,
`fonctionsDuDossierParDAutres` 0 en faute sur 528 appels et 132 fonctions, `citationsEntreDossiers` 0 en faute sur 158,
`droitsHorsRls` juste, `objetsDAilleurs` 0 en faute sur 1 074 sondes) ; `rls.sql` 0 en faute (354 invariants, 1 653 vérifications,
223 mutations sur 223, 7 EN ATTENTE : les blocs ER et PJ joués, leurs mutations M-ER1 et M-PJ1 qui mordent ; à 320, 352, 1 635, 219
et 9) ; `restauration.sql`, inchangé, IDENTIQUE (128 tables, 17 lignes), ses verdicts ceux de 320, les deux compteurs à leur rang du
plan prévu ; au banc du leurre, les deux essais, désormais joués en production, SÛRS. Le banc des préparées sur cette copie : 48 et
52 seules justes (seconde application refusée, signature rendue par le retour, réapplication) ; la chaîne des onze juste (322 au
départ ; au bout, la dérive 333, le socle 102 et l'inventaire 4 738, `rls.sql` 248 mutations sur 248, 40 essais justes), ses retours
à rebours rendant la signature, le socle et l'inventaire de 322. Ni les essais ni `rls.sql` n'ont été rejoués en production par ce
rangement. Les deux retours restent dans `supabase/preparees/retour/`, À COLLER (ils retirent des tables, des fonctions et, pour la
51, la colonne) : joués sur la copie, celui de la 53 puis celui de la 51, ils ramènent `signature.sql` à celle de 320 sur ses neuf
familles, les deux essais n'y laissant que leur ligne EN ATTENTE ; chacun se refuse ensuite par sa garde de tête, et les deux
migrations réappliquées rendent la signature de 322. Chacun se joue ses constantes rebaissées et ses fonctions redéployées d'abord —
`send-email` pour la 51 ; pour la 53, `extract-piece` d'abord, puis `receive-email` —, et son fichier quitte l'export. Les drapeaux
sont levés avec ce rangement : `ENVOIS_RESERVES_EN_BASE` (src/lib/envoisReserves.ts et `send-email`) et
`PAGES_LUES_A_LA_RECEPTION_EN_BASE` (src/lib/pagesLuesALaReception.ts, `extract-piece` et `receive-email`) ; les deux compteurs
entrent au plan de sauvegarde, hors de l'export d'un dossier (un dossier restauré repart sans compteur). Les fonctions se déploient
depuis ce commit : `send-email` ; `receive-email` AVANT `extract-piece` — dans l'ordre inverse, une `extract-piece` levée refuserait
en 400 chaque lecture que `receive-email` ne rattache pas encore à son dossier : la pièce jointe se déposerait sans lecture, et la
photo d'un bordereau de télétransmission, que seule la lecture reconnaît, se stockerait au lieu d'être écartée.

**Par l'outil, `20261214173518_adresse_de_reponse` (323, la préparée 52).** Appliquée le 14/12/2026 par `apply_migration`, sur
l'accord du cabinet (MAILREPONSE-migration (A) : par l'outil, avec son écran, puis la fonction d'envoi redéployée), sous la ligne
d'historique que l'outil date : le fichier, préparé sous `20261214163200`, se renomme à cette version ; texte inchangé à l'octet
(`1a9d3b95c77562cab9d4fc15fe06916f`, 25 913 octets : l'empreinte du fichier et celle de la ligne d'historique). MAIL-REPONSE-Q1
(A) : la colonne `parametres_facturation.adresse_de_reponse`, texte, nulle permise, sous la contrainte
`parametres_facturation_adresse_de_reponse_forme` (une seule adresse, 254 caractères au plus) ; `enregistrer_parametres_facturation`
remplacée, sa garde de tête vérifiant le corps remplacé (`e645b47c…`) et celle de fin le corps posé (`9c951ff2…`, 16 672
caractères, relevé tel en production) : la clé admise après celles du logo, jugée au dixième rang (absente, l'adresse de la version
remplacée ; nulle, aucune ; sinon sa forme, 22023) ; `adresse_de_reponse_du_dossier`, la lecture de `send-email`, au rôle du service
seul. Aucune policy ni aucun droit de table changé ; la colonne n'a aucun droit à elle (relevé en production comme sur la copie) et
se lit par qui lit déjà les paramètres. Relevés en production le 14/12/2026, en lecture seule, et égaux au dépôt comme à une copie
de la copie semée à 317 portée à 323 par les six textes de 318 à 323 sous leurs lignes d'historique (portée à 322, elle rendait la
signature que ce fichier donne pour 322) : la dérive, 323 fichiers et 323 migrations, `a99c757ab1ae2188795a8d3d6f750c3b` ; le
socle, 87 instructions, `b37609403224202e902926e05434c95e`, inchangé depuis 317 ; l'inventaire, 4 280 objets,
`cdf888df164a417bda76bdfdc9e26946` (3 de plus qu'à 322 : la colonne, la contrainte, la fonction) ; `signature.sql`, égal sur ses
neuf familles (colonnes 1 576 `f7c42059…`, contraintes 1 235 `e5c51e59…`, déclencheurs 318 `8267033e…`, droits des fonctions 534
`fd4907fd…`, droits des tables 144 `df553318…`, fonctions 534 `5d872d11…`, index 422 `d4932c4b…`, policies 272 `e1ccf892…`, RLS
144 `be8439dd…`). Sur cette copie, `adresseDeReponse` est juste (24 contrôles et 4 mutations sur 4, sans EN ATTENTE), comme les
essais des paramètres et des e-mails (`parametresFacturation` 192 et 12 sur 12, `ibanHorsDesParametres` 24 et 4 sur 4,
`logoDesFactures` 116 et 11 sur 11, `logoDesFacturesSuppression` 16 et 3 sur 3, `originauxDesImports` 54 et 7 sur 7,
`dernierChangementDeRib` 93 et 5 sur 5, `dossiersAuRibAConfirmer` 60 et 5 sur 5, `mentionsFigees` 213 et 23 sur 23,
`ventesClient` 83 et 7 sur 7, `droitsAcces` 115, `envoiDesDevis` 26 et 5 sur 5, `envoisReservesEtIssueInconnue` 7,
`relanceDesDemandesParEmail` 21 et 4 sur 4, `relancesDesFactures` 14 et 4 sur 4) et les communs (`validationExercice` 250/250,
`fonctionsDuDossierParDAutres` 0 en faute sur 528 appels et 132 fonctions, `citationsEntreDossiers` 0 en faute sur 158,
`droitsHorsRls` juste, `objetsDAilleurs` 0 en faute sur 1 074 sondes) ; `rls.sql` 0 en faute (354 invariants, 1 653 vérifications,
223 mutations sur 223, 7 EN ATTENTE, comme à 322) ; `restauration.sql`, inchangé, IDENTIQUE (128 tables, 17 lignes), puis encore
IDENTIQUE (19 lignes) une fois posées par la fonction, sur le dossier `test` de la base de l'essai, deux versions des paramètres,
l'une portant une adresse et l'autre la gardant sans la nommer ; au banc du leurre, `adresseDeReponse`, désormais joué en
production, SÛR (28 verdicts, aucun écart, aucun motif, aucune écriture du leurre). Le banc des préparées sur cette copie : la 48
seule juste (seconde application refusée, signature rendue par le retour, réapplication) ; la chaîne des dix juste (323 au
départ ; au bout, la dérive 333, le socle 102 et l'inventaire 4 738, `rls.sql` 376 invariants, 1 893 vérifications, 248 mutations
sur 248, sans EN ATTENTE), ses retours à rebours rendant la signature, le socle et l'inventaire de 323. Ni les essais ni `rls.sql`
n'ont été rejoués en production par ce rangement. Le retour reste dans `supabase/preparees/retour/`, À COLLER (il retire la colonne
et la fonction de lecture) : joué sur une base de la copie, il rend le corps de 322 (`e645b47c…`, 15 388 caractères) et la
signature de 322 sur ses neuf familles ; il se refuse ensuite par sa garde de tête, et la 52 réappliquée rend la signature de 323,
une seconde application refusée par la sienne. Il se joue `ADRESSE_DE_REPONSE_EN_BASE` rebaissée et `send-email` redéployée
d'abord, puis `ADRESSE_DE_REPONSE_PREVUE` rebaissé et l'application publiée, et son fichier quitte l'export. Les drapeaux sont
levés avec ce rangement : `ADRESSE_DE_REPONSE_PREVUE` (src/lib/adresseDeReponse.ts : le champ du formulaire des paramètres, dans
les deux espaces, et sa ligne sur leur carte) et `ADRESSE_DE_REPONSE_EN_BASE` (`send-email`) ; la colonne est déjà au plan de
sauvegarde, les paramètres se lisant en entier. `send-email` se déploie depuis ce commit (`verify_jwt` à `false`, comme
`supabase/config.toml`) : elle lit alors l'adresse, sous la clé du service, avant le plafond et avant d'envoyer une facture, un
devis ou la relance d'une facture, et une lecture illisible rend 503 sans rien envoyer ni réserver ; tant que la version en ligne
n'est pas redéployée, ces e-mails répondent au compte qui les envoie, comme avant, et une adresse saisie dans l'écran reste sans
effet.

**Collée par le cabinet, `20261214160000_acces_client_retires_a_l_entree_dans_l_equipe` (324, la préparée 48).** Collée le
15/12/2026 dans l'éditeur SQL, sur l'accord du cabinet (ACCEQ-Q1 (A) : l'entrée dans l'équipe retire les accès client du compte ;
le texte retire des lignes de `memberships` dans le corps de sa fonction, et l'outil l'aurait retenu), avec sa ligne d'historique
sous la version de son fichier — antérieure à celle de la 51 : l'export, comme la dérive, la range entre la 47 (320) et la 51
(321) ; texte inchangé à l'octet (`f99d2b2b223f534e2116b492908f2407`, 14 667 octets : l'empreinte du fichier et celle de la ligne
d'historique, fins de ligne ramenées à `\n` ; la ligne collée porte des retours chariot, comme le corps de la fonction, que la
garde de fin et la garde de tête du retour ôtent avant de comparer : `fb3d8a04dd53ec12370242ecfe6cae21`). La fonction
`retirer_les_acces_client_de_l_equipe()`, neuve, `security definer`, au chemin fixé (`public`), qu'aucun rôle de l'API n'exécute
(seul le rôle du service, par le défaut du schéma), et son commentaire ; le déclencheur `cabinet_admins_acces_client_retires`,
AFTER INSERT OR UPDATE OF user_id ON `cabinet_admins`, FOR EACH ROW : le compte qui entre dans une équipe perd tous ses accès
client, dans la même transaction, pour tout auteur, sous le verrou SHARE ROW EXCLUSIVE de `memberships` ; un rôle changé ne retire
rien. La n° 46 intacte (`8bd056b4…`) ; ni table, ni colonne, ni policy, aucun droit ouvert ; le socle ne change pas ; au collage,
aucun accès client d'un compte d'équipe (la garde de tête l'exigeait, relu en production après : aucun). Relevés en production le
15/12/2026, en lecture seule, et égaux au dépôt : la dérive, 324 fichiers et 324 migrations, `ec8ce09ef784ffc635c3ba1d31d9ebf4` ; le
socle, 87 instructions, `b37609403224202e902926e05434c95e`, inchangé depuis 317 ; l'inventaire, 4 282 objets,
`0de2777c9610a46c14554f247e40e5f7` (2 de plus qu'à 323 : la fonction et le déclencheur) ; `signature.sql`, égal sur ses neuf
familles (colonnes 1 576 `f7c42059…`, contraintes 1 235 `e5c51e59…`, déclencheurs 319 `e248413b…`, droits des fonctions 535
`a3a01e8b…`, droits des tables 144 `df553318…`, fonctions 535 `49b5007d…`, index 422 `d4932c4b…`, policies 272 `e1ccf892…`, RLS
144 `be8439dd…`). Les mêmes valeurs sur une copie de la copie semée à 317, portée à 323 par les six textes de 318 à 323 sous leurs
lignes d'historique (elle y rendait la signature que ce fichier donne pour 323), puis à 324 par le texte de la 48 tel que le
cabinet l'a collé (fins de ligne `\r\n`, sans le saut final : la même ligne d'historique, le même corps brut `3949b502…`) ; et sur
l'export rejoué dans une grappe neuve (`reprise/rejouer.py` : 324 migrations rejouées, 98 objets du socle intercalés, 8 formes
provisoires, 0 reprise), la dérive, le socle, l'inventaire et `signature.sql` sur ses neuf familles. Sur cette copie, `accesClientRetiresALEntreeDansLEquipe` est juste avec la migration (10 étapes et 4 mutations sur 4 ; portée à 323,
sans elle, ses lignes CONSTAT disaient l'accès qui reste), comme les essais que le tableau du banc lui donnait
(`accesClientHorsDeLEquipe` 19, `accesOuvertsParLaFonctionSeule` 10, `achatsClient` 64, `adresseDesAccesRetires` 33,
`adresseDesAccesRetiresSuppression` 14, `auteurDesOuvertures` 39, `caseDossier` 80, `departDuClient` 0 en faute sur 49,
`documentsCabinet` 83, `dossierDuCabinet` 0 en faute sur 31 étapes, `droitsAcces` 115 avec le semis du second accès, `factures`
145 (`psql -1`), `originauxDesImports` 54 et 7 sur 7, `traceDesDroits` 54, `traceDesDroitsSuppression` 18) et les communs
(`validationExercice` 250/250, `fonctionsDuDossierParDAutres` 0 en faute sur 528 appels et 132 fonctions, `citationsEntreDossiers`
0 en faute sur 158, `droitsHorsRls` juste, `objetsDAilleurs` 0 en faute sur 1 074 sondes) ; `rls.sql` 0 en faute (354 invariants,
1 653 vérifications, 223 mutations sur 223, 7 EN ATTENTE, comme à 323) ; `restauration.sql`, inchangé, IDENTIQUE (128 tables, 17
lignes) ; au banc du leurre, les douze essais joués en production dont ce rangement retouche un commentaire (les deux de la 46 et
de la 48, 20 et 16 verdicts, et dix qui disaient « la préparée 48 ») SÛRS : aucun écart, aucun motif, aucune écriture du leurre ;
les quatre autres, de réplique seulement, justes sur la copie. Le banc des préparées sur cette copie : la chaîne des neuf juste (324 au départ ; au
bout, la dérive 333, le socle 102 et l'inventaire 4 738, `rls.sql` 376 invariants, 1 893 vérifications, 248 mutations sur 248, sans
EN ATTENTE), ses retours à rebours rendant la signature, le socle et l'inventaire de 324 ; e7a toujours refusée. Le tableau ne sème
plus rien : la 48 était seule à nommer `droitsAcces`. Ni les essais ni `rls.sql` n'ont été rejoués en production par ce rangement.
Le retour reste dans `supabase/preparees/retour/`, À COLLER (il retire le déclencheur et la fonction ; aucune donnée) : joué sur
une base de la copie, il rend la signature de 323 sur ses neuf familles (la signature étendue n'en diffère que du commentaire de
la fonction), les deux essais justes, celui de la 48 dans son état d'avant ; il se refuse ensuite par sa garde de tête (P0001), et
la 48 réappliquée rend la signature de 324, une seconde application refusée par la sienne. Il se joue
`ACCES_RETIRES_A_L_ENTREE_EN_BASE` rebaissée et `create-team-member` redéployée d'abord, puis `ACCES_RETIRES_A_L_ENTREE_PREVU`
rebaissé et l'application publiée, et son fichier quitte l'export ; les accès retirés entre-temps ne reviennent pas (l'onglet Accès
les rouvre). Les drapeaux sont levés avec ce rangement : `ACCES_RETIRES_A_L_ENTREE_PREVU` (src/lib/accesRetiresALEntreeDansLEquipe.ts :
la confirmation de l'entrée d'un client dans l'équipe dit le retrait de ses accès, et plus « ses accès restent ») et
`ACCES_RETIRES_A_L_ENTREE_EN_BASE` (`create-team-member` : la phrase du premier refus, 409, l'annonce ; le marqueur, le statut et
ce que la fonction écrit ne changent pas) ; rien n'entre au plan de sauvegarde. `create-team-member` se déploie depuis ce commit
(`verify_jwt` à `false`, comme `supabase/config.toml`) ; tant que la version en ligne n'est pas redéployée, son premier refus dit
encore « et rien n'a été changé », que la page de l'équipe n'affiche pas : sur le marqueur, elle ouvre sa confirmation, qui dit déjà
le retrait.

**Par l'outil, `20261217170000_type_d_une_piece_reglee` (325, la préparée 54).** Appliquée le 17/12/2026 par `apply_migration`, sur
l'accord du cabinet (PIECETYPE-migration (A)), sous la ligne d'historique que l'outil date : le fichier, préparé sous
`20261217104500`, se renomme à cette version ; texte inchangé à l'octet (`409175cbe967c5a5ebded3dfc8de2064`, 15 352 octets :
l'empreinte du fichier et celle de la ligne d'historique). 325 : la garde `garder_type_d_une_piece_reglee()` (`security definer`, au
chemin fixé, qu'aucun rôle de l'API n'exécute ; corps `0a7397a70f2458f72d05ae39ffabc20a`) et son déclencheur
`pieces_reglees_gardent_leur_type`, BEFORE UPDATE par ligne sur `pieces`, sans liste de colonnes, sous la condition que le type
change, rangé par son nom après la garde de l'exemplaire et celle de la caisse, avant la dernière (`pieces_vers_un_autre_dossier`) —
le type d'une pièce rapprochée d'un mouvement du relevé, ou réglée par la part d'un virement groupé, se refuse sous les mots de
l'écran (23514, « Cette pièce est rapprochée d'un mouvement du relevé : … »), celui d'une pièce payée par la caisse de même (« Un
paiement de la caisse règle cette pièce : … »), pour tout auteur ; l'insertion (la restauration) n'est pas jugée. Ni table, ni
colonne, ni policy, aucun droit ouvert, aucune fonction remplacée. Relevés en production le 17/12/2026, en lecture seule, et égaux au
dépôt : la dérive, 325 fichiers et 325 migrations, `80b7a5816358c4c9a1601b9a5811b741` ; le socle, 87 instructions,
`b37609403224202e902926e05434c95e`, inchangé ; l'inventaire, 4 284 objets, `9e366f4117971e770d2ecb78dcbac155` (une fonction et un
déclencheur de plus). Une copie de la copie semée à 324, portée à 325 par le texte de la migration sous sa ligne d'historique, rend la
même dérive. Les essais : `typeDUnePieceReglee` joué EN PRODUCTION par `execute_sql` (son en-tête de commentaires omis, la dernière
lecture tronquant ce qu'elle observe à soixante caractères), 22 contrôles justes, « rien n'est resté » compris ; sur la copie, le
même (22 justes), `caisse` 693 justes sans EN ATTENTE (214c dans l'état « avec elle » : refusée sous les mots de l'écran) et
`exemplairesDesFactures` 323 justes (`psql -1`, sous le propriétaire). Ni `rls.sql`, ni les quatre autres essais que le tableau du banc
lui donnait, ni le banc du leurre n'ont été rejoués par ce rangement ; en production, seul `typeDUnePieceReglee` l'a été. Son retour reste dans `supabase/preparees/retour/`, À COLLER (il retire le déclencheur et
la fonction ; aucune donnée) ; il se joue sans drapeau à baisser (l'écran refusait avant la base), et son fichier quitte l'export.
Aucune Edge Function n'écrit le type d'une pièce : rien à redéployer ; rien n'entre au plan de sauvegarde.

**Par l'outil, `20261218152118_convention_du_solde_et_couverture_relue` (326, la préparée 55).** Appliquée le 18/12/2026 par
`apply_migration`, sur l'accord du cabinet (REL-BQ1-migration (A) : par l'outil, le drapeau levé dans le même commit, après la
restauration rejouée et REL-BQ1-Q6 tranchée), sous la ligne d'historique `20261218152118` ; texte inchangé à l'octet
(`91c5e280c091a5e15abe1441a0053b8f`, 20 611 octets : l'empreinte du fichier et celle de la ligne d'historique). 326 : la colonne
`controles_releves_bancaires.convention_du_solde` (texte, nulle d'emblée, sans défaut ; la contrainte
`controles_releves_bancaires_convention_du_solde` n'admet que `matin` et `veille_au_soir`), la convention du solde d'ouverture que
l'import garde quand le fichier ou l'enchaînement avec le relevé précédent du compte la prouvent, ou que le cabinet la dit
(REL-BQ1-Q2, Q3 et Q6 (A)) — les contrôles d'avant restent nuls (Q7 (A)) ; et `couverture_du_releve(uuid)` remplacée (corps
`d3e5352f10209e09bd6a928ddc7118be`, celui d'hier `6644243629fc7c29f678237ff66a5158`), mêmes droits, même contrôle d'accès en tête
(le cabinet et le client « Dossier ») : elle relit chaque relevé contrôlé cohérent et daté sous sa convention — la gardée d'abord,
sinon le chaînage de ses soldes — et un mois qu'un relevé qui ne tient plus laisse sans autre relevé qui tienne n'est plus reçu, la
règle de `lib/couvertureRelue.ts`. Sa garde de tête vérifie les corps de `couverture_du_releve`, `admin_du_dossier` et
`client_du_dossier` ; sa garde de fin, le corps posé et les deux policies de la table, inchangées. Ni table, ni policy, aucun droit
ouvert. Sur une copie de la copie semée à 324, portée à 325 puis à 326 par le texte des deux migrations sous leurs lignes
d'historique, appliquées par le propriétaire : la dérive, 326 fichiers et 326 migrations, `8ec3488d53109263313793ba214a2c98`, égale au
dépôt ; le socle, 87 instructions, `b37609403224202e902926e05434c95e`, inchangé ; l'inventaire, 4 286 objets,
`553a299a1168c75da4ca4e7fef0bcd5d` (la colonne et sa contrainte de plus) — relevés égaux en production, en lecture seule, le 18/12/2026, après
l'application. Les essais, sur la copie : `conventionDuSoldeEtCouvertureRelue` 25 contrôles justes, « rien n'est resté » compris,
`couvertureDuReleveParCompte` 14, `banqueClient` 86, `caseDossier` 80, `lecturesDuClientResserrees` 100, `comptesBancaires` 38
(`psql -1`, sous le propriétaire), `validationExercice` 250 et `droitsHorsRls` 20 (sous le super-utilisateur), sans EN ATTENTE ;
`fonctionsDuDossierParDAutres` (528 appels, 0 en faute), `citationsEntreDossiers` (0 en faute sur 158 lignes) et `objetsDAilleurs`
(162 couples et 1 074 sondes, 0 en faute) ; `restauration.sql` en entier, trois contrôles de relevé fictifs semés dans `test` (deux
qui gardent leur convention, `matin` et `veille_au_soir`, un nul) : IDENTIQUE sur 128 tables, et son contrôle neuf, « chaque contrôle
qui garde la convention de son solde d'ouverture, restauré avec elle », 2 sur 2 (une mutation qui change la convention restaurée le
met en faute, 1 sur 2) ; le retour joué ensuite sur la copie rend la fonction d'hier (`6644243629fc7c29f678237ff66a5158`), et le
contrôle se dit EN ATTENTE. Le banc du leurre : les 168 essais de la production (les deux « apres » exceptés) SÛRS sur la copie à 326.
Le banc des préparées, passe « chaine », sur la même copie : JUSTE, `rls.sql` 248 mutations sur 248 au bout de la chaîne et 223 sur
223 après ses retours (7 EN ATTENTE), la signature rendue. Le plan de sauvegarde ne change pas : la table y est déjà, recopiée ligne
entière (`select('*')`).
`COUVERTURE_RELUE_PREVUE` se lève dans ce commit (REL-BQ1-Q5 (A)) : chaque lecteur relit ses contrôles, l'import garde la
convention. Son retour reste dans `supabase/preparees/retour/`, À COLLER (il retire la colonne, et avec elle chaque convention
gardée, et rend la fonction d'hier) ; le drapeau se rebaisse d'abord, l'application en ligne, puis le fichier quitte l'export.
Aucune Edge Function ne lit la colonne ni la fonction : rien à redéployer.

**Par l'outil, `20261218202731_convention_du_solde_aux_seuls_voisins` (327, la préparée 56).** Appliquée le 18/12/2026 par
`apply_migration`, sur l'accord du cabinet (REL-BQ1-Q9 (A), REL-BQ1-Q9-migration (A)), sous la ligne d'historique que l'outil
date : le fichier, préparé sous `20261218190000`, se renomme à cette version ; texte inchangé à l'octet
(`e787637b08e6aaf6b271dc2a9e82604e`, 13 167 octets : l'empreinte du fichier et celle de la ligne d'historique). 327 :
`couverture_du_releve(uuid)` remplacée (corps `76d212d379d12db05759647f1114c66c`, celui de la n° 55
`d3e5352f10209e09bd6a928ddc7118be`) — le corps de la n° 55 moins la CTE `du_compte`, sa jointure et ses deux `coalesce` : la
convention d'un relevé sans convention gardée se lit au chaînage de son précédent, sinon de ses suivants, jamais au vote de tout
le compte (la règle de `lib/couvertureRelue.ts` sous `CONVENTION_AUX_SEULS_VOISINS_PREVUE`) ; mêmes signature, droits et contrôle
d'accès en tête. Sa garde de tête refuse une seconde application, exige la colonne `convention_du_solde` de la n° 55 et vérifie
les corps de `couverture_du_releve`, `admin_du_dossier` et `client_du_dossier` ; sa garde de fin, le corps posé et ses droits.
Ni table, ni colonne, ni policy, aucun droit ouvert, aucune donnée. Relevés en production le 18/12/2026, en lecture seule, après
l'application, et égaux au dépôt : la dérive, 327 fichiers et 327 migrations, `47664d45b981b499ea8c7f00293842de` ; le socle,
87 instructions, `b37609403224202e902926e05434c95e`, inchangé ; l'inventaire, 4 286 objets, `553a299a1168c75da4ca4e7fef0bcd5d`,
inchangé (un corps remplacé n'y change rien). Une copie de la copie semée à 324, portée à 325, 326 puis 327 par le texte des
trois migrations sous leurs lignes d'historique, appliquées par le propriétaire, rend les trois mêmes. Les essais, sur la copie
à 327 (`psql -1`) : `conventionDuSoldeAuxSeulsVoisins` 9 contrôles justes, « rien n'est resté » compris,
`conventionDuSoldeEtCouvertureRelue` 25, `couvertureDuReleveParCompte` 14, `banqueClient` 86, `caseDossier` 80,
`lecturesDuClientResserrees` 100, `comptesBancaires` 38, sans EN ATTENTE. Sur une base jetable de la copie : le retour de la
n° 55 se refuse à 327 (sa garde : la fonction n'est plus celle qu'elle a posée) ; celui de la n° 56 rend le corps de la 55, son
essai se dit alors EN ATTENTE et ceux de la 55 (25) et de `couvertureDuReleveParCompte` (14) restent justes, et le retour de la
55 passe (joué à blanc) ; la n° 56 réappliquée rend la signature de départ et son essai juste (9), une seconde application se
refuse. Le banc des préparées, passe « tout », sur la copie à 327 : 0 en faute — les dix seules JUSTES (retour, signature
rendue, réappliquées), e7a refusée comme attendu (REPET-Q1), la chaîne 12 à 18, 29, 57, 20 JUSTE (`rls.sql` 248 mutations sur
248 au bout, 0 EN ATTENTE, et 223 sur 223 après ses retours, 7 EN ATTENTE ; la signature rendue), les deux passes à rebours
refusées par la garde. Le banc du leurre, sur la copie à 327 munie de la nature commune au 215400 : les sept essais qui
touchent `couverture_du_releve`, celui de la n° 56 compris (sorti de la famille « apres »), SÛRS, « Démonstration » collée
comprise, le témoin vu de ses cinq façons. Aucune préparée restante ne suppose le corps de la n° 55 dans sa garde de tête.
`CONVENTION_AUX_SEULS_VOISINS_PREVUE` se lève dans ce commit (REL-BQ1-Q9 (A)) ; l'état d'avant (le vote du compte) reste joué
par un accesseur (`couvertureRelue`, `conventionAuxSeulsVoisins`, `derouleDeLaDemonstration` : des deux contrôles de mars 2025
de « Démonstration », celui que son identifiant range second ne couvre plus rien, son jumeau couvre le mois). Son retour reste
dans `supabase/preparees/retour/`, PAR L'OUTIL (il rend le corps de la 55 et ne retire rien) : le drapeau se rebaisse d'abord,
l'application en ligne ; il se joue avant celui de la n° 55, que sa garde retient jusque-là, puis le fichier quitte l'export.
Aucune Edge Function ne lit la fonction : rien à redéployer ; rien n'entre au plan de sauvegarde.

**Par l'outil, `20261219134926_policies_anciennes_aux_seuls_connectes` (328, la préparée 58).** Appliquée le 19/12/2026 par
`apply_migration`, sur l'accord du cabinet (POLPUB-Q1 (A), POLPUB-migration (A)), sous la ligne d'historique que l'outil
date : le fichier, préparé sous `20261219120000`, se renomme à cette version ; texte inchangé à l'octet
(`057720664079e7f4f31e8fcc4e2decff`, 20 433 octets : l'empreinte du fichier et celle de la ligne d'historique). 328 :
cinquante-trois `alter policy … to authenticated` — les cinquante policies d'avant la règle sur trente-cinq tables de `public`,
et trois de `storage.objects` (`cabinet_logos_ecriture_chef`, `cabinet_logos_suppression_chef`, `pieces_storage_insert`),
quittent le rôle `public`, anon compris ; leur prédicat, leur commande et leur nature permissive restent (un `alter policy` sans
`using` ni `with check` les garde). Sa garde de tête pose un délai d'attente de verrou de trois secondes, refuse une seconde
application, vérifie les cinquante-trois (table, nom, commande, empreinte des deux expressions) et garde leurs identifiants dans
un réglage local à la transaction ; sa garde de fin exige qu'aucune policy de `public` ni de `storage` ne reste au rôle `public`
et que les mêmes identifiants soient à `authenticated` seul (`46022df49c29495476c0621916c5bb4f`). Ni table, ni colonne, ni
fonction, aucun droit ouvert, aucune donnée. Le socle suit : ses dix-sept policies (`socle/1_tables_sans_migration.sql`) passent
`to authenticated`, telles que le catalogue les rend. Relevés en production le 19/12/2026, en lecture seule, après
l'application, et égaux au dépôt : la dérive, 328 fichiers et 328 migrations, `bdd9c75ae46cdcb2f60c3793c0f51f4f` ; le socle,
87 instructions, `df62e2e9c650f1f3bc533c54db492255` (`b3760940…` à 327 : ses dix-sept clauses `to`) ; l'inventaire, 4 286
objets, `553a299a1168c75da4ca4e7fef0bcd5d`, inchangé (le rôle d'une policy n'y entre pas) ; 289 policies de `public` et de
`storage`, aucune au rôle `public` (`f27616fc5eff40f85b06ef8ef8c0f408`, les rôles par leur nom). L'export rejoué dans une base
vide (`reprise/rejouer.py`, sur une grappe neuve, supprimée ensuite) : 328 migrations, 98 objets du socle intercalés, 8 formes
provisoires, 0 reprise ; la signature égale à celle de la production sur ses neuf familles (policies 272, `6509ed84…`), les 289
policies à la même empreinte. En production, par `execute_sql`, dans leurs transactions annulées : le bloc PU de `rls.sql`
(5 365 caractères, `6775d8ca18865cb030c0d072bec36196`) dit « aucune », 0 en faute, M-PU1 et M-PU2 mordent, rien n'est resté ;
`relancesDesFactures` 14 contrôles justes et 4 mutations sur 4, `conventionDuSoldeEtCouvertureRelue` 25,
`relanceDesDemandesParEmail` 21 et 4 sur 4, `envoiDesDevis` 26 et 5 sur 5, `identiteFacturesRecues` 37 (son contrôle 36 sur
l'empreinte d'après la 58), `restaurationEtSuppressionDUnDossier` 6 après sa correction (plus bas), « rien n'est resté »
compris chaque fois. Ne s'y rejouent pas : `rls.sql` entier et `exemplairesDesFactures`, trop longs pour être recopiés dans un
appel de l'outil (837 816 et quelque 144 000 octets sans leurs lignes de commentaire), et `banqueClient`, qui s'arrête sur
ESSAI_IMPOSSIBLE avant toute écriture (son jeu de départ veut que le client d'essai n'ait aucun accès à `test`, et il en a un) :
joués, comme à la 55 et à la 56, sur une copie de la copie semée à 324, portée à 328 par le texte des quatre migrations sous
leurs lignes d'historique, appliquées par le propriétaire. Elle rend les trois mêmes contrôles ; `rls.sql` entier, 355
invariants et 1 654 vérifications, 0 en faute, 225 mutations sur 225, 7 EN ATTENTE (AF, DF, EX, ID, IV, PV, ST), le bloc PU
« aucune » ; les huit essais justes (`banqueClient` 86, `exemplairesDesFactures` 323, les six autres comme en production) ; les
communs (`validationExercice` 250, `fonctionsDuDossierParDAutres` 528 appels sur 132 fonctions, `citationsEntreDossiers` 0 sur
158, `droitsHorsRls` 20, `objetsDAilleurs` 0 en faute sur 1 074 sondes). Un défaut d'essai, relevé par ce rejeu :
`restaurationEtSuppressionDUnDossier` prenait l'empreinte des policies de `piece_commentaires` sur `polroles::text`, des oid, et
l'oid d'`authenticated` n'est pas le même en production (16485) et sur une réplique (16386) ; ses deux empreintes, celle de B6c
(entrée le 12/12/2026) et celle de la 58, ne tenaient que sur une réplique, et son contrôle 1 était en faute en production. Il lit désormais
les rôles par leur nom (`public` écrit « 0 ») : `c6f38a6a0340433d9d01504d2b69b2a8` sous B6c avant la 58,
`1225d78a60d5f1d247f98ad00cc9db7c` après elle, celle d'avant B6c inchangée ; juste en production (6), sur une copie à 324 puis
à 328 (6, la même empreinte qu'en production), et SÛR au banc du leurre (la copie à 328 munie de la nature commune au 215400 :
0 écart, 0 motif, 0 écriture du leurre, « Démonstration » collée comprise, le témoin vu de ses cinq façons). Le relevé des
policies de `dossiers` (`dossiersOuverts.test.ts`) levait sur tout `alter policy` de la table : il rejoue désormais celui qui ne
porte qu'une clause `to`, lève sur toute autre forme ou une policy inconnue, et exige `dossiers_select` à `authenticated` (cinq
défauts plantés mordent). La 58 sort du tableau des préparées et de l'ordre de la chaîne (restent les onze de la chaîne, la 59 comprise, et e7a).
Son retour reste dans `supabase/preparees/retour/`, PAR L'OUTIL, sur l'accord du cabinet (un élargissement : les
cinquante-trois reviennent à `public`) ; il se joue avant les retours de `stockage_sans_mise_a_jour`,
`logos_des_cabinets_sans_listage` et `piece_figee_dans_le_stockage`, puis le fichier quitte l'export et le socle revient à
`to public`. Aucune Edge Function, aucun drapeau, rien au plan de sauvegarde.

**Par l'outil, `20261219160713_cotisations_a_la_validation` (329, la préparée 59).** Appliquée le 19/12/2026 par
`apply_migration`, sur l'accord du cabinet (VALID-COTIS-Q1 (A), VALIDCOTIS-migration (A)), sous la ligne d'historique que
l'outil date : le fichier, préparé sous `20261219150000`, se renomme à cette version ; texte inchangé à l'octet
(`594f9081d84757cc0f70d32aeed76226`, 20 019 octets, sans retour chariot : l'empreinte du fichier et celle de la ligne
d'historique). 329 : une fonction, `garder_cotisations_a_la_validation()` (`security definer`, `search_path` à `public`, son
exécution retirée à `public`, `anon`, `authenticated` et `service_role` ; corps `27eb84c64bef93db1c7c30c49c0f9aad`), et un
déclencheur de contrainte différé, `exercices_valides_releves_des_cotisations` (après l'insertion dans `exercices_valides`,
`deferrable initially deferred`, `when (current_user <> 'authenticated')`), le troisième des quatre filets différés de la
validation dans leur ordre de nom (après l'ouverture suivante et la banque partagée, avant les sorties écrites) : un exercice
dont une échéance rapprochée n'a pas son écriture — les lignes propres au mouvement (ni pièce, ni facture, ni encaissement),
recomposées comme `rapprocher_cotisation` les écrit, au centime exact et à la date du mouvement — ne se valide plus. Ni table,
ni colonne, ni policy, aucun droit ouvert, aucune donnée. Relevés en production le 19/12/2026, en lecture seule, après
l'application, et égaux au dépôt : la dérive, 329 fichiers et 329 migrations, `debc65a19491ba6b953c0b0d2b12dc32` ; le socle,
87 instructions, `df62e2e9c650f1f3bc533c54db492255`, inchangé ; l'inventaire, 4 289 objets,
`32ed46a2acdcb816467bc1147de89d23` (4 286 à 328 : la fonction, le déclencheur et sa contrainte). Le déclencheur activé et
différé, la fonction sans droit d'exécution pour `anon`, `authenticated` ni `service_role`. Dans les dossiers d'essai :
« Démonstration », 27 mouvements rapprochés d'une échéance (14 dans 2025, l'exercice validé, 13 dans 2026), tous à leur
écriture au centime — un recollage de son fichier, qui valide 2025, passerait le filet ; `test`, aucun. En production, par
`execute_sql`, dans leurs transactions annulées : `regularisationDesCotisations`, 56 étapes justes (sa validation de 2025,
les différés jugés aussitôt, passe le filet), `autresImpotsDesCotisations`, 27 dont « rien n'est resté », et aucun de leurs
dossiers jetables relu ensuite. Ne s'y rejouent pas : `cotisationsALaValidation`, `sortiesALaValidation`,
`banquePartageeALaValidation` et `ouvertureSuivanteALaValidation` (sur une réplique seulement) ; `validationExercice`,
`cotisationPersonnelle`, `retraitPaiementPersonnel`, `liquidationTva` et `piecesHorsDeFrance`, que leur garde de départ
arrête sur ESSAI_IMPOSSIBLE avant toute écriture (elle prend le premier accès du client d'essai par identifiant, et c'est
celui de `test` : RLSPREM-Q1 ; relu en base, aucun n'a été envoyé) ;
`caisse`, `ventesFacturees` et `ecrituresVentesFacturees`, trop longs pour être recopiés dans un appel de l'outil (337 296,
127 464 et 97 569 octets sans leurs lignes de commentaire ; `validationExercice` aussi, 149 090) ; `parametresDesCotisations`
et `gardesDeLaValidation`, laissés à la copie. Tous joués sur une copie de la copie semée à 324, portée à 329 par le texte des
cinq migrations sous leurs lignes d'historique, appliquées par le propriétaire, et qui rend les trois mêmes contrôles :
`cotisationsALaValidation` 0 en faute sur 38 et 11 mutations sur 11, `sortiesALaValidation` 0 sur 24 et 11 sur 11,
`banquePartageeALaValidation` 0 sur 17 et 8 sur 8, `ouvertureSuivanteALaValidation` 0 sur 13 et 5 sur 5,
`gardesDeLaValidation` 21, `retraitPaiementPersonnel` 24, `regularisationDesCotisations` 56, `autresImpotsDesCotisations` 27,
`parametresDesCotisations` 62, `cotisationPersonnelle` 91, `cotisationRapprochee` 51, `liquidationTva` 75,
`piecesHorsDeFrance` 197, `ecrituresVentesFacturees` 209, `ventesFacturees` 339, `caisse` 694 (une étape EN ATTENTE de la
61), et les communs (`validationExercice` 250, `fonctionsDuDossierParDAutres` 528 appels sur 132 fonctions,
`citationsEntreDossiers` 0 en faute sur 158, `droitsHorsRls` 20, `objetsDAilleurs` 0 en faute sur 1 074 sondes). `rls.sql`
ne se rejoue pas : aucune policy ne change. La 59 sort du tableau des préparées et de l'ordre de la chaîne (restent les douze
de la chaîne et e7a). `COTISATIONS_A_LA_VALIDATION_PREVUES` levé (`src/lib/cotisationRapprochee.ts`) : l'écran juge comme la
base, l'état d'avant joué par les fonctions `…Selon`. Son retour reste dans `supabase/preparees/retour/`, à coller sur l'accord
du cabinet (le mot qui retire retient l'outil), le drapeau rebaissé d'abord et l'application en ligne. Aucune Edge Function
(la copie de `cotisationsAEcrire` dans `agent-comptable` garde le jugement d'hier, à deux centimes près), rien au plan de
sauvegarde.

**Collées par le cabinet, `20261220123000_mouvement_ecrit_garde_sa_date` (330, la préparée 61),
`20261220130000_bareme_du_dernier_millesime_publie` (331, la préparée 60) et `20261220133000_mouvement_lie_ne_se_supprime_pas`
(332, la préparée 62).** Collées le 20/12/2026 dans l'éditeur SQL, sur l'accord du cabinet (MOUV-DATE-Q1 (A), KM2027-migration (A),
MOUVSUPPR-migration (A)), chacune sous la ligne d'historique donnée avec elle : les fichiers, préparés sous `20261219170000`,
`20261219160000` et `20261219180000`, se renomment à ces versions, texte inchangé à l'octet. Le texte collé est le fichier sans son
dernier saut de ligne, en fins de ligne `\r\n` : ramené à `\n`, son empreinte (`md5(replace(statements[1], chr(13), ''))`) est celle
du fichier sans son dernier saut de ligne — `8ae552bfdab3f5cb5b26c9ca555220a5` (14 007 octets), `2ea9f5fe23e71d30b8a21d857cfe2654`
(40 711) et `1ff1f2e9ba3f6422148ea20dc8e99ca5` (14 820) —, et le contrôle de dérive, qui pose lui-même le saut de ligne final, les
compte égaux. 330 : `garder_date_et_montant_d_un_mouvement_ecrit()` (corps `2c2b77f3…`, exécution retirée à `public`, `anon`,
`authenticated` et `service_role`) et le déclencheur BEFORE UPDATE `lignes_bancaires_une_fois_ecrites_gardent_date_et_montant` : un
mouvement rapproché, classé ou cité ne change plus de date ni de montant. 331 : `millesime_du_bareme_des_notes(integer)` (corps
`ca7f13d3…`, à `authenticated`), la colonne `notes_de_frais.millesime_du_bareme` et sa contrainte `notes_de_frais_millesime_du_bareme`,
et les deux formes d'`enregistrer_note_de_frais` et `soumettre_note_de_frais` remplacées : une note de kilomètres datée après le dernier
millésime du barème que la base tient prend ce dernier et le garde (aucune note en base, aucune colonne remplie). 332 :
`garder_suppression_d_un_mouvement_lie()` (corps `374c3cf8…`, exécution retirée aux quatre rôles) et le déclencheur BEFORE DELETE
`lignes_bancaires_liees_ne_se_suppriment_pas`, le jugement de la 61 à la lettre : un mouvement lié ne se supprime qu'avec son dossier.
Ni table, ni policy, aucun droit ouvert hors de la fonction de la 60, aucune donnée. Relevés en production le 20/12/2026, en lecture
seule, et égaux au dépôt : la dérive, 332 fichiers et 332 migrations, `726ada6469faef79344f4ff34bb08573` ; le socle, 87 instructions,
`df62e2e9c650f1f3bc533c54db492255`, inchangé (les deux déclencheurs de `lignes_bancaires`, table du socle, sont aux fichiers de leurs
migrations) ; l'inventaire, 4 296 objets, `9cbebfb0017699f955705321700af27e` (4 289 à 329 : trois fonctions, deux déclencheurs, une
colonne, une contrainte). Les essais de leurs jeux (le tableau des préparées d'hier) restent à rejouer, en production pour ceux qui ne
font qu'annuler, sur une copie portée à 332 pour les autres ; `rls.sql` ne se rejoue pas : aucune policy ne change. Les trois sortent
du tableau des préparées et de l'ordre de la chaîne (restent les treize de la chaîne et e7a), et le semis des sept essais qui modifient
un mouvement de `test` avec la 61. Leurs retours restent dans `supabase/preparees/retour/`, à coller sur l'accord du cabinet (le mot
qui retire retient l'outil) ; celui de la 60, `BAREME_DU_DERNIER_MILLESIME_PREVU` rebaissé d'abord et l'application en ligne. Aucune
Edge Function à redéployer pour elles ; rien au plan de sauvegarde (la colonne de la 60 est sur `notes_de_frais`, déjà au plan, que
la sauvegarde recopie par `select('*')`).

**Collée par le cabinet, `20261220120000_verrou_de_la_piece_reglee` (333, la préparée 57).** Collée le 24/12/2026 dans l'éditeur
SQL, sur l'accord du cabinet (VERROU57-migration (A)), sous la ligne d'historique donnée avec elle : le fichier, préparé sous
`20261218200000`, se renomme à cette version, texte inchangé à l'octet (ses commentaires « PRÉPARÉE, PAS APPLIQUÉE » font partie du
texte appliqué). Son empreinte (`md5(replace(statements[1], chr(13), ''))`) est celle du fichier sans son dernier saut de ligne,
`eb7c7952e2835e9ca3436e609077df35` (22 136 octets). **Sa version précède celles des 61, 60 et 62 (330 à 332), appliquées avant elle** :
la dérive range les deux côtés par version, et le rejeu de l'export (`reprise/rejouer.py`, par nom) comme l'inventaire jouent la 57
avant la 61 ; ses objets ne croisent pas les leurs (sa garde de tête ne lit que la garde de la n° 54 et le corps de
`regler_pieces_par_mouvement`, qu'aucune des trois ne touche ; ses déclencheurs sont AFTER, les leurs BEFORE), et l'ordre ne change
rien. Ce qu'elle pose : `verrouiller_la_piece_reglee()` (corps `993019af…`, `security definer`, exécution retirée aux quatre rôles),
ses quatre déclencheurs AFTER par ligne sur `lignes_bancaires` et `reglements_groupes`, et `regler_pieces_par_mouvement(uuid, jsonb)`
remplacée (corps `321cc58c…` au lieu de `fd756733…`, une instruction ajoutée : le verrou partagé des pièces de ses parts). Ni table,
ni policy, ni droit ouvert, aucune donnée. Relevés en production le 24/12/2026, en lecture seule, et égaux au dépôt : la dérive, 333
fichiers et 333 migrations, `9bcfb7711d4d72367dc7e64f590d2064` ; le socle, 87 instructions, `df62e2e9c650f1f3bc533c54db492255`,
inchangé ; l'inventaire, 4 301 objets, `b59bf340441193293d7bf1c7750deed8` (4 296 à 332 : une fonction, quatre déclencheurs). Sur une
copie de la réplique portée à 333 (`c181_333`), son essai et ceux de son entrée du tableau sont justes, et le banc des préparées
restantes en chaîne aussi. Elle sort du tableau des préparées et de l'ordre de la chaîne (restent les seize de la chaîne et e7a), son
essai de la famille « apres » du banc du leurre. Son retour reste dans `supabase/preparees/retour/`, à coller sur l'accord du cabinet
(le mot qui retire retient l'outil) ; c'est un relâchement : la course de la n° 54 se rouvre côté relevé. Aucune Edge Function à
redéployer, rien au plan de sauvegarde.

**Collée par le cabinet, `20261220143000_date_de_depot_tenue_par_la_base` (334, la préparée 64).** Collée le 24/12/2026 dans l'éditeur
SQL, sur l'accord du cabinet (DATEDEPOT-migration (A)), sous la ligne d'historique donnée avec elle : le fichier, préparé sous
`20261219200000`, se renomme à cette version, texte inchangé à l'octet (ses commentaires « PRÉPARÉE, PAS APPLIQUÉE » font partie du
texte appliqué). Son empreinte (`md5(replace(statements[1], chr(13), ''))`) est celle du fichier sans son dernier saut de ligne,
`111d272c71cc90029a5df87a183ff567` (14 154 octets). Sa version suit toutes les autres : elle est la dernière de l'export. Ce qu'elle
pose : `tenir_la_date_de_creation()` (`security invoker`, son chemin vide, exécution retirée aux quatre rôles) et ses trois déclencheurs
`_date_de_depot_tenue_par_la_base`, BEFORE par ligne, à l'insertion et à la mise à jour de `pieces` et `documents_divers`, à l'insertion
seule de `piece_commentaires` : une date de dépôt fournie sous la RLS devient l'instant de la transaction, l'insertion du
super-administrateur (la restauration) garde la sienne. Ni table, ni colonne, ni policy, ni droit ouvert, aucune donnée réécrite.
Relevés en production le 24/12/2026, en lecture seule, et égaux au dépôt : la dérive, 334 fichiers et 334 migrations,
`ed6260d8ba66b27f6d530935c585bff1` ; le socle, 87 instructions, `df62e2e9c650f1f3bc533c54db492255`, inchangé ; l'inventaire, 4 305
objets, `26edb1bb78b31cb0e78a455864b6225f` (4 301 à 333 : une fonction, trois déclencheurs). Sur une copie de la réplique portée à 334
(`c182_334`), son essai et ceux de son entrée du tableau sont justes ; la 63, qui supposait l'ordre « 63 puis 64 », s'applique après
elle (sa garde de fin admet `_date_de_depot_tenue_par_la_base` avant ses gardes), et la chaîne des préparées restantes est juste. Elle
sort du tableau des préparées et de l'ordre de la chaîne (restent les quinze de la chaîne et e7a). Son retour reste dans
`supabase/preparees/retour/`, à coller sur l'accord du cabinet (le mot qui retire retient l'outil) ; aucune date ne change à son
retour. Aucune Edge Function à redéployer, rien au plan de sauvegarde.

**Collée par le cabinet, `20261220140000_piece_citee_par_une_ecriture_libre_figee` (335, la préparée 63) ; par l'outil,
`20261225111243_banque_propre_des_pieces` (336, la préparée 76), puis `20261225111411_rapprochements_des_pieces_a_la_validation`
(337, la préparée 75).** Le 25/12/2026, sur l'accord du cabinet (PIECECITEE-migration (A), BANQUEPROPRE-migration (A),
VALIDRAPP-migration (A)), chaque fichier, préparé sous `20261219190000`, `20261225120000` et `20261225110000`, se renomme à la
version de sa ligne d'historique, texte inchangé à l'octet (leurs commentaires « PRÉPARÉE, PAS APPLIQUÉE » font partie du texte
appliqué). Leurs empreintes (`md5(replace(statements[1], chr(13), ''))`) : la 63, collée, celle du fichier sans son dernier saut de
ligne, `86de60d3c448979d790db867d7f760ca` (19 720 octets) ; la 76 et la 75, par l'outil, celles des fichiers,
`e07a845aed68e5e2d557a20bccf0dafb` (7 703 octets) et `e5274f46d6030394154d6567d35450ff` (17 704 octets). **La version de la 63
précède celle de la 64 (334), appliquée avant elle** : la dérive range les deux côtés par version, et le rejeu de l'export
(`reprise/rejouer.py`) comme l'inventaire jouent la 63 avant la 64. L'ordre ne change rien, joué sur une copie de la réplique à 334 :
le retour de la 64 (l'inventaire de 333 rendu, 4 301 objets, `b59bf340…`), puis la 63, la 64, la 76 et la 75 dans l'ordre des noms,
chacune sans refus — la garde de tête de la 64 n'écarte qu'un déclencheur BEFORE nommé avant le sien, sa garde de fin veut la porte
et la tenue en tête et `pieces_vers_un_autre_dossier` en dernier, ce que la garde de la 63 laisse ; celle de la 63 admet la tenue
entre la porte et ses gardes — et `signature.sql` rend les neuf familles de la production. Ce qu'elles posent : la 63,
`garder_piece_citee_par_une_ecriture_libre_figee()` (corps `c6f0caf4…`, `security definer`, exécution retirée aux quatre rôles) et
son déclencheur `pieces_citees_par_une_ecriture_libre_figee`, BEFORE DELETE OR UPDATE par ligne sur `pieces` ; la 76,
`garder_comptes_des_pieces()` remplacée (corps `118b73c0…` au lieu de `f6915d0b…`, une branche ajoutée : sous le rôle `banque`, la
ligne qui cite un mouvement de son dossier au compte de `compte_de_banque_du_mouvement`) ; la 75,
`garder_rapprochements_des_pieces_a_la_validation()` (corps `a8eb3128…`, `security definer`, inexécutable par l'API) et son
déclencheur de contrainte `exercices_valides_releves_des_pieces`, AFTER INSERT, différé, muet sous le rôle `authenticated`. Ni table,
ni colonne, ni policy, ni droit ouvert, aucune donnée. Relevés en production le 25/12/2026, en lecture seule, et égaux au dépôt : la
dérive, 337 fichiers et 337 migrations, `77990acb1660732230ec964e38addc35` ; le socle, 87 instructions,
`df62e2e9c650f1f3bc533c54db492255`, inchangé ; l'inventaire, 4 310 objets, `027be98c9b3406c3c235c1507de129a3` (4 305 à 334 : deux
fonctions, deux déclencheurs, la contrainte du déclencheur différé) ; `signature.sql`, égal sur ses neuf familles à une copie de la
réplique portée à 337 par ces trois fichiers sous leurs lignes d'historique (`c184_337`, gardée arrêtée). Sur cette copie, les essais
de leurs trois entrées du tableau, les communs, `ecartsDeReglement` et `dateDeDepotTenueParLaBase` sont justes (28), `rls.sql` aussi
(1 655 vérifications, 0 en faute, 225 mutations sur 225), et le banc des vingt préparées restantes en chaîne (80 essais justes,
`rls.sql` juste, les retours à la signature de départ). Elles sortent du tableau des préparées et de l'ordre de la chaîne (restent
les vingt de la chaîne et e7a ; la 74 reste préparée). Leurs retours restent dans `supabase/preparees/retour/`, celui de la 75 avant
celui de la 76 : ceux de la 63 et de la 75 à coller sur l'accord du cabinet (le mot qui retire retient l'outil), celui de la 76 par
l'outil — aucune ligne de la production ne dépend d'elle aujourd'hui (0 ligne de pièce au 512 propre qu'elle admet). Aucune Edge
Function à redéployer, rien au plan de sauvegarde.

**Par l'outil, `20261227085430_caisse_hors_des_pieces_reglees_par_le_releve` (338, la préparée 74).** Le 27/12/2026, sur l'accord du
cabinet dans la conversation (CAISSE74-migration), le fichier, préparé sous `20261225100000`, se renomme à la version de sa ligne
d'historique, texte inchangé à l'octet (son commentaire « PRÉPARÉE, PAS APPLIQUÉE » fait partie du texte appliqué). Son empreinte, celle
du fichier : `6fe0fdb403e0b56bfbcc6506893c9f01` (26 323 octets). Relevé avant : 337 migrations, `regler_piece_par_la_caisse` au corps
de la n° 49 (`3987a4b2…`), la garde de tête satisfaite. Ce qu'elle pose : cette seule fonction remplacée (corps `5b8c02cc…`,
`security definer`, `search_path=public`, exécutable par les connectés seuls — ce que sa garde de fin exige) — la pièce lue `for no
key update` après le verrou de la caisse, la section 8 bis (une pièce que le relevé règle déjà : 23514) et la section 9 ter (une
pièce validée payée au-delà de son reste avec le relevé : 22023) — et son commentaire. Ni table, ni colonne, ni policy, ni droit,
aucune donnée. Relevés en production le 27/12/2026, en lecture seule, et égaux au dépôt : la dérive, 338 fichiers et 338 migrations,
`13ff9bacf85d39d0e570e32691ac7fbb` ; le socle, 87 instructions, `df62e2e9c650f1f3bc533c54db492255`, inchangé ; l'inventaire, 4 310
objets, `027be98c9b3406c3c235c1507de129a3`, inchangé (une fonction remplacée sous son nom). Sur une copie de la réplique à 337 portée
à 338 par ce fichier sous sa ligne d'historique (`c189_338`, gardée arrêtée ; même empreinte d'historique et même corps qu'en
production), chacun sur une base copiée d'elle, au juge du banc : les neuf essais de son entrée du tableau (`caisseHorsDesPiecesRegleesParLeReleve`,
`caisse` — 695 étapes justes, aucune EN ATTENTE —, `validationDesPaiementsParLaCaisse`, `coursesADeuxSessions`,
`especesDuClientHorsDesReprises`, `typeDUnePieceReglee`, `reglementsDeLaPieceCitee`, `pieceDUnPaiementDansSonDossier`,
`caisseSuppression`), les cinq communs et `rls.sql` (1 655 vérifications, 0 en faute, 225 mutations sur 225) sont justes.
`signature.sql` n'a pas été rejoué contre la production, ni le banc des vingt-cinq préparées restantes en chaîne. Elle sort du tableau
des préparées et de l'ordre de la chaîne (restent les vingt-cinq de la chaîne et e7a). `CAISSE_HORS_DES_PIECES_REGLEES_EN_BASE` levé
dans le même commit (`lib/paiementParLaCaisse.ts`) ; le registre des refus de l'export reçoit ses deux phrases au client sous « client
seul » (dix-neuf). Son retour reste dans `supabase/preparees/retour/`, par l'outil, le drapeau baissé d'abord. Aucune Edge Function à
redéployer, rien au plan de sauvegarde. Aucun de ses essais ne se joue en production (réplique seule ; `caisse.sql` est trop long pour
un appel de l'outil).

**Par l'outil, `20261228102733_reprise_d_acompte_differee` (339, la préparée 119) et `20261228102809_courses_de_la_chronologie_et_des_demandes`
(340, la préparée 122).** Le 28/12/2026, sur l'accord du cabinet dans la conversation (ses réponses (A) aux fiches REPRISEACOMPTE-migration
et COURSES122-migration du 27/12/2026, puis « Oui » et « Feu » ; un premier appel, sous le mode automatique de la session, avait été
refusé par son garde-fou et n'a rien écrit), les deux fichiers, préparés sous `20261226060000` et `20261226100000`, se renomment à la
version de leur ligne d'historique, textes inchangés à l'octet. Leurs empreintes, celles des fichiers : `7c1b57d8ab0857cc986a407e61fab5ab`
(6 238 octets) et `b2d16ea925745b34b8c6589513f9ccf8` (10 516 octets). Relevé avant : 338 migrations. Ce que la 119 pose : la clé
`facture_lignes_reprise_facture_id_fkey` différable et différée d'emblée (relevée `condeferrable` et `condeferred` vrais), et son
commentaire ; rien d'autre. Ce que la 122 pose : `garder_signe_et_chronologie_a_la_validation` (corps `819f46e1…`, un verrou consultatif
par dossier en tête) et `repondre_a_la_demande` (corps `d64af02d…`, la demande lue `for share`) remplacées, leurs droits gardés ; ni
table, ni policy, aucune donnée. Relevés en production le 28/12/2026, en lecture seule, et égaux au dépôt : la dérive, 340 fichiers et
340 migrations, `7a96c88c6c03db1ad6d0e1651b141d6b` ; le socle, 87 instructions, `df62e2e9c650f1f3bc533c54db492255`, inchangé ;
l'inventaire, 4 310 objets, `027be98c9b3406c3c235c1507de129a3`, inchangé (aucun objet neuf). Le matin même, au banc des préparées, chacune
seule sur une copie de la réplique à 338 : appliquée, sa seconde application refusée, ses essais, les cinq communs et `rls.sql` (1 655
vérifications, 0 en faute, 225 mutations sur 225) justes, son retour rendant la signature d'avant ; puis les deux, par leur bloc à
coller, sur une autre copie (`c196_coll`, arrêtée) : mêmes empreintes d'historique et mêmes corps qu'en production. `signature.sql` n'a
pas été rejoué contre la production, ni le banc des vingt-trois préparées restantes en chaîne. Elles sortent du tableau des préparées et
de l'ordre de la chaîne (restent les vingt-trois de la chaîne et e7a). Aucun drapeau ; le registre des refus des préparées perd les
trois exceptions de la 122, que le registre de l'export garde. Leurs retours restent dans `supabase/preparees/retour/`, par l'outil.
Aucune Edge Function à redéployer, rien au plan de sauvegarde. Leurs essais sont de réplique seule.

**Par l'outil, `20261228190650_empreinte_du_fichier_d_un_releve` (341, la préparée 191) et `20261228190834_refus_sans_nom_de_contact`
(342, la préparée 204).** Le 28/12/2026, sur l'accord du cabinet dans la conversation (ses réponses (A) aux fiches BANQUENEUF4-migration
et REFUSSANSCONTACT-migration, puis « oui applique la 191 et la 204 »), les deux fichiers, préparés sous `20261228191000` et
`20261228204000`, se renomment à la version de leur ligne d'historique, textes inchangés à l'octet. Leurs empreintes, celles des
fichiers : `723038f25d1c99937ad62c34ac44d5c4` (8 244 octets) et `22fa68851f78b6c6351f7e7d32b4f821` (29 929 octets). Ce que la 191 pose :
la colonne `controles_releves_bancaires.empreinte_du_fichier` (texte, nullable, sans défaut), sa contrainte
`controles_releves_bancaires_empreinte_du_fichier` (`^[0-9a-f]{64}$`) et son commentaire ; aucune policy changée. Ce que la 204 pose :
`enregistrer_contact` (corps `873e2d31…`) et `delier_fiche_liee` (corps `196433f1…`) remplacées, leurs droits gardés : le refus d'un
SIRET déjà rangé nomme l'autre contact par son code, « (retiré) » s'il l'est, jamais par son nom ; ni table, ni policy, aucune donnée.
Relevés en production le 28/12/2026, en lecture seule, et égaux au dépôt : la dérive, 342 fichiers et 342 migrations,
`e9502949149aa643255a59ea79a3d3db` ; le socle, 87 instructions, `df62e2e9c650f1f3bc533c54db492255`, inchangé ; l'inventaire, 4 312
objets, `7ec5e7769a70cd1f617e9cc208fd4b51` (4 310 → 4 312 : la colonne et sa contrainte). Joué en production, dans sa transaction
annulée : `empreinteDuFichierDUnReleve.sql`, 17 étapes sur 17. Sur une copie de la réplique à 340 portée à 342 par ces deux fichiers
sous leurs lignes d'historique (`c219_340`, arrêtée ; même dérive et mêmes corps qu'en production), chacun sur une base copiée d'elle, au
juge du banc : `empreinteDuFichierDUnReleve`, `conventionDuSoldeEtCouvertureRelue`, `couvertureDuReleveParCompte`,
`retraitDUnImportDeReleve` (EN ATTENTE de la 128), `refusSansNomDeContact` (13 invariants, 4 mutations sur 4), `contacts`,
`importContacts`, `fichesLieesAuxDossiers`, `codesDesClients`, `versionLueDesArticlesEtDesContacts`, `ventesClient`, les communs et
`rls.sql` (1 655 vérifications, 0 en faute, 225 mutations sur 225) sont justes. `reprise/rejouer.py` rejoué dans une grappe neuve : « 342
migrations rejouées, 98 objets du socle intercalés, 8 forme(s) provisoire(s), 0 reprise(s) » en vingt-six secondes, `signature.sql`
égal sur ses neuf familles à la copie portée à 342, et la dérive, le socle et l'inventaire de la base rebâtie ceux de la production.
`signature.sql` n'a pas été rejoué contre la production, ni le banc des vingt-huit préparées restantes en chaîne. Elles sortent du
tableau des préparées et de l'ordre de la chaîne (restent les vingt-huit de la chaîne et e7a). `EMPREINTE_DU_RELEVE_PREVUE`
(`lib/empreinteDuReleve.ts`) et `REFUS_SANS_NOM_DE_CONTACT_EN_BASE` (`lib/contactSansSonNom.ts`) levés dans le même commit, leurs états
d'avant gardés éprouvés ; aucune jumelle dans les Edge Functions, aucune à redéployer ; rien au plan de sauvegarde qui ne lise déjà la
table entière. Leurs retours restent dans `supabase/preparees/retour/` : celui de la 191 retire la colonne (à coller, le drapeau baissé
d'abord), celui de la 204 remet les corps d'avant (par l'outil, le drapeau baissé d'abord).

**Collées, `20261226140000_refus_sans_tiers` (343, la préparée 140) et `20261226131000_paiement_de_la_dette_reprise` (344, la préparée
131) ; par l'outil, `20261229133746_refus_sans_nom_de_fichier` (345, la préparée 141) et `20261229133925_refus_sans_numero_de_reprise`
(346, la préparée 205) ; et une donnée, la onzième catégorie commune.** Le 29/12/2026, sur l'accord du cabinet (PATIENT-SQL-Q1 (A),
PAIEMENTDETTE-migration, et dans la conversation pour la 141 et la 205), dans cet ordre d'application : 140, 131, 141, 205. La 140 et
la 131 gardent la version sous laquelle elles étaient préparées (leurs lignes d'historique, collées en CRLF, la portent) ; la 141 et
la 205, préparées sous `20261226141000` et `20261228205000`, prennent la version de leur ligne. Textes inchangés à l'octet :
`2c212265cb1678b15943917b7afb1a5a`, `ba5ec0ea9557e353922a36dc9cd1b7a6`, `6fa39dbcdfd896a15caa29920ef02583`,
`c574838a56d20ad6052186caef1dc558` (les empreintes des lignes, fins de ligne ramenées à `\n`). LES VERSIONS ANTÉRIEURES : la 140
(`20261226140000`) et la 131 (`20261226131000`) se rangent AVANT la 74 (`20261227085430`) et les migrations du 28/12, appliquées
pourtant avant elles ; rien n'en dépend — la 140 remplace `regler_pieces_par_mouvement` au corps de la n° 57 (333,
`20261220120000`), que nulle migration d'après ne reprend, la 131 `garder_rapprochements_des_pieces_a_la_validation` au corps de la
n° 75 (337, `20261225111411`), de même ; `rejouer.py` le prouve (plus bas), comme pour la 63 sous `20261220140000`. Ce qu'elles
posent : la 140, `regler_pieces_par_mouvement` (corps `0e7ee186…`) dont deux refus nomment la pièce par sa date et son montant,
jamais par son tiers ni son fichier ; la 131, `ecrire_paiement_de_la_dette_reprise(uuid, jsonb)` (corps `cb5a38a7…`) et le filet de
la 75 repris (`70d31a61…`), deux refus de plus et la borne de la dette reprise rejugée ; la 141, six fonctions dont quatorze refus
nomment la pièce par sa date et son montant TTC ; la 205, trois de ces fonctions reprises, la facture reprise nommée par sa date
d'émission et son montant au lieu de son numéro. Ni table, ni colonne, ni policy, aucune donnée. La donnée, collée par le cabinet le
même jour (IJ-GAINS-Q2 (A)) : « Indemnités journalières » (`4abe6334-ca42-4c20-ad63-5a430f3f0eb0`, code `indemnites_journalieres`,
ordre 92, compte `758100`, poste « Indemnités journalières »), commune ; `reprise/categories_communes.sql` la porte (onze). Relevés en
production le 29/12/2026, en lecture seule, à 346, et égaux au dépôt : la dérive, 346 fichiers et 346 migrations,
`02c3ed35bc2ff6ef545e447c015c03a7` (à 343, plus tôt, `5cf8c6fc1e427177ee655869c3719c33`) ; le socle, 87 instructions,
`df62e2e9c650f1f3bc533c54db492255`, inchangé ; l'inventaire, 4 313 objets, `ce41f825d7be2e93d056f39105e11c78` (4 312 → 4 313 : la
fonction de la 131). Sur une copie de la réplique à 340 portée à 346 dans l'ordre d'application (190650, 190834, 140, 131, 141, 205,
puis la onzième catégorie ; `c220_340`, arrêtée ; même dérive et mêmes corps qu'en production), chacun sur une base copiée d'elle, au
juge du banc : `refusSansTiers` (15 invariants, 7 mutations sur 7), `reglementGroupe` (51, son semis), `verrouDeLaPieceReglee` (24),
`typeDUnePieceReglee`, `coursesADeuxSessions`, `paiementDeLaDetteReprise` (39, 15 sur 15), `paiementDeLaDetteRepriseADeuxSessions`,
les six filets différés (`rapprochementsDesPiecesALaValidation`, `banquePropreDesPieces`, `cotisationsALaValidation`,
`sortiesALaValidation`, `banquePartageeALaValidation`, `ouvertureSuivanteALaValidation`), `refusSansNomDeFichier` (26, 12 sur 12),
`refusSansNumeroDeReprise` (15, 8 sur 8), les neuf essais des pièces et des factures reprises, `validationExercice`, les quatre
balayages et `rls.sql` (1 655 vérifications, 0 en faute, 225 mutations sur 225) sont justes, sans EN ATTENTE. `reprise/rejouer.py`
rejoué dans une grappe neuve : « 346 migrations rejouées, 98 objets du socle intercalés, 8 forme(s) provisoire(s), 0 reprise(s) »
en vingt-neuf secondes, la 131 et la 140 à leur rang de version, `signature.sql` égal sur ses neuf familles à la copie portée à 346,
et la dérive, le socle, l'inventaire et les onze catégories communes de la base rebâtie ceux de la production. Elles sortent du
tableau des préparées et de l'ordre de la chaîne (restent les vingt-quatre de la chaîne et e7a). `REFUS_SANS_TIERS_EN_BASE`
(`lib/reglementGroupe.ts`), `PAIEMENT_DE_LA_DETTE_REPRISE_PREVU` (`lib/paiementDeLaDetteReprise.ts`), `REFUS_SANS_NOM_DE_FICHIER_EN_BASE`
(`lib/pieceSansNomDeFichier.ts`) et `REFUS_SANS_NUMERO_DE_REPRISE_EN_BASE` (`lib/factureRepriseSansSonNumero.ts`) levés dans le même
commit, leurs états d'avant gardés éprouvés ; aucune jumelle dans les Edge Functions, aucune à redéployer (l'assistant ne lit pas le
paiement de la dette reprise). Leurs retours restent dans `supabase/preparees/retour/` : celui de la 205 avant celui de la 141 ;
celui de la 131 avant celui de la 75 ; la 140 et la 131 se collent (le mot de la suppression), la 141 et la 205 par l'outil, chaque
drapeau baissé d'abord.

**Collées le même jour, `20261228100000_bien_repris_apres_la_validation` (347, la préparée 142),
`20261226120000_retrait_d_un_import_de_releve` (348, la 128), `20261224200000_solde_d_ouverture_d_un_compte_ajoute` (349, la 69,
préparée sous `20261222100000`, prend la version de sa ligne), `20261228192000_reunion_des_echeances_de_cotisation` (350, la 192) et
`20261228216000_refus_sans_numero_des_reprises` (351, la 216).** Textes inchangés à l'octet : `84f8229a…`, `8409ef85…`, `800b1ac1…`,
`70125253…`, `125ca202…`. La 128 crée la table `retraits_d_imports_de_releve` (sa policy, sa restrictive, sa porte, sa garde) ; la 69
ajoute à `ecritures_brouillon` — une table du SOCLE — la colonne `compte_bancaire_ajoute_id`, sa clé vers `comptes_bancaires`,
quatre contraintes, son index et trois déclencheurs : `socle/1_tables_sans_migration.sql` porte la colonne, la clé et l'index dans
la forme que le catalogue rend (le socle passe de 87 à 88 instructions ; sans lui, `inventaire.py` voyait une colonne de moins que la
base). La 142, la 192 et la 216 remplacent des corps. L'ORDRE DES VERSIONS n'est pas celui de l'application (la 69 passe avant la 63,
la 76 et la 75, la 128 avant la 140) : `rejouer.py` rebâtit l'export dans l'ordre des versions sans qu'aucune garde de tête refuse.
Relevés en production, en lecture seule, et égaux au dépôt : à 350, l'inventaire, 4 362 objets, `6d9c82533bbb51ead15269af901ff8cc` ;
à 351, le socle, 88 instructions, `eb9a3f00d725549c715b8c2e68ba3896`, la dérive et l'inventaire (ci-dessous). Sur la copie de la
réplique portée à 351 dans l'ordre d'application (… 205, puis 142, 128, 69, 192, 216) : les essais des lignes du tableau de chacune
(dont `bienReprisApresLaValidation`, `retraitDUnImportDeReleve` 84 et 32 sur 32, `soldeDOuvertureDUnCompteAjoute`,
`reunionDesEcheancesDeCotisation`, `reunionDesEcheancesADeuxSessions`, `refusSansNumeroDesReprises` 17 et 11 sur 11, les essais des
factures reprises), `restauration.sql`, les balayages et `rls.sql` (1 663 vérifications, 0 en faute, 225 mutations sur 225) justes.
Elles sortent du tableau des préparées (restent les dix-neuf de la chaîne et e7a). Drapeaux : `REUNION_DES_ECHEANCES_EN_BASE_PREVUE`
et `REFUS_SANS_NUMERO_DES_REPRISES_EN_BASE` levés au rangement ; `RETRAIT_D_UN_IMPORT_PREVU` et `SOLDE_D_OUVERTURE_PREVU`, avec la
jumelle de ce dernier dans `agent-comptable` (à redéployer), levés sur la réponse du cabinet ; `BIEN_REPRIS_APRES_LA_VALIDATION_PREVU`
reste baissé (BIENREPRIS2-migration (A)). Leurs retours restent dans `supabase/preparees/retour/`.

**Collée le même jour, `20261228215000_retrait_d_une_echeance_de_cotisation` (352, la préparée 215, COURSES3Q2-migration (A)).**
Texte inchangé à l'octet, `366ac323…` (la ligne d'historique et le fichier) ; elle crée `retirer_echeance_de_cotisation(uuid, uuid,
jsonb, uuid)` (corps `3c3ba23f…`, `md5(replace(prosrc, chr(13), ''))`), aucune table, aucune policy, rien du socle. Relevés en
production, en lecture seule, égaux au dépôt à 352 : la dérive, 352 fichiers, `a78a9d170fb60689549e9f743df376de` ; le socle, 88
instructions, `eb9a3f00d725549c715b8c2e68ba3896` (inchangé) ; l'inventaire, 4 363 objets, `d62e8957cff091b264e71ec9d76bb5e5`.
`rejouer.py` dans une grappe neuve : 352 migrations rejouées, 98 objets du socle intercalés, 8 formes provisoires, 0 reprise ;
`signature.sql` égal à la production sur ses neuf familles. Sur une copie de réplique portée à 353 (la production plus la 217) : les
essais de sa ligne du tableau (`retraitDUneEcheanceDeCotisation` 21 sur 21, `retraitDUneEcheanceADeuxSessions` 10 contrôles et 6
mutations sur 6, `reunionDesEcheancesADeuxSessions`, `coursesADeuxSessionsEtendues`, `cotisationRapprochee`, `cotisationPersonnelle`,
`retraitPaiementPersonnel`, `cotisationsALaValidation`, `accesAvantLesGardes`) et `rls.sql` (1 663 vérifications, 0 en faute, 225
mutations sur 225) justes. Elle sort du tableau des préparées (restent les dix-huit de la chaîne et e7a) ; `RETRAIT_D_UNE_ECHEANCE_EN_BASE_PREVU`
(`lib/retraitDUneEcheanceEnBase.ts`) levé au rangement, l'état d'avant gardé éprouvé ; aucune jumelle en Edge Function. Son retour
reste dans `supabase/preparees/retour/` (un `drop function`, à coller, le drapeau baissé d'abord).
