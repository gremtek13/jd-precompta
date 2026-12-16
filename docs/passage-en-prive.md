# Passer le dépôt en privé

Préparé le 16/12/2026 sur la demande du cabinet. Rien n'est basculé : ce document dit ce que la bascule change, ce
qu'elle coûte, et l'ordre des gestes. La visibilité du dépôt est un réglage du cabinet, sur GitHub.

## Ce que « public » veut dire aujourd'hui

Tout le monde peut lire et cloner le code, les conceptions, CLAUDE.md et HISTORIQUE.md. Aucune licence n'accompagne le
dépôt : personne n'a le droit de le réutiliser, mais rien ne l'empêche techniquement. Ni secret ni donnée n'y sont (les
clés vivent chez Supabase ; la clé du navigateur est publique par nature ; les jeux de données sont fictifs).

Le passage en privé ne rattrape pas ce qui a déjà été cloné ou mis en cache ailleurs.

## Ce qui dépend du dépôt public — mesuré le 16/12/2026

1. **L'hébergement du site** (GitHub Pages, `deploy.yml`). Pages ne sert un dépôt privé que sous un abonnement payant du
   compte (GitHub Pro). Sans lui, le site cesse d'être publié le jour de la bascule.
2. **Le déploiement de treize Edge Functions**, par une ligne qui importe leur fichier du dépôt à un commit. L'hébergeur
   ne peut pas lire un dépôt privé : le prochain déploiement de ces fonctions échouerait. Les versions EN LIGNE ne sont
   pas touchées — le déploiement compose le module importé dans le paquet de la fonction (documentation de Supabase,
   « Edge Functions Architecture » : le paquet porte le graphe complet des modules). Cela se lit dans la documentation ;
   ce n'est pas éprouvé, et se vérifie le jour même (étape 5).
3. **Les minutes de GitHub Actions.** Gratuites et sans plafond pour un dépôt public ; comptées pour un dépôt privé
   (3 000 minutes par mois sous GitHub Pro, le reste facturé à la minute). Du 1er au 16 décembre 2026 :

   | Flux | Lancements | Minutes |
   | --- | --- | --- |
   | Tests, sur un push | 280 | 10 177 |
   | Tests, sur une demande de fusion | 136 | 4 605 |
   | Mise en ligne | 90 | 1 000 |

   Soit environ 15 800 minutes en seize jours, de l'ordre de 30 000 par mois — dix fois ce que l'abonnement inclut. Les
   machines offertes aux dépôts privés sont aussi plus petites : la même suite y prendra plus de minutes.
4. Rien d'autre : aucun lien de l'application, aucun essai, aucun outil ne lit le dépôt par son adresse publique
   (`supabase/essais/allerretour.py` lit le clone).

## Ce qui est préparé

- `.github/workflows/deployer-fonction.yml` : le déploiement d'une fonction depuis le dépôt lui-même, lancé à la main,
  une fonction et un commit de `main` à la fois, par la CLI de Supabase à une version écrite. Il attend un secret du
  dépôt, `SUPABASE_ACCESS_TOKEN`. Tant que le secret n'existe pas, il échoue sans rien changer. Il n'a pas encore tourné :
  son premier lancement se fait AVANT la bascule, sur une petite fonction (`taux-change-bce`), pour le savoir bon tant
  que l'ancienne voie existe encore.

## Ce qui reste à décider (le cabinet)

**Les minutes de test.** Trois voies, qui se combinent :

- (A) Ne plus lancer les tests deux fois par commit : aujourd'hui chaque commit d'une demande de fusion est testé une
  fois pour le push et une fois pour la demande. Garder la demande de fusion et `main` seuls retire environ la moitié
  des minutes, sans rien retirer de ce qui est vérifié avant une fusion.
- (B) Payer le dépassement (de l'ordre de quelques dizaines à deux cents dollars par mois selon (A), au tarif à la
  minute de GitHub à relire le jour même).
- (C) Une machine du cabinet qui exécute les tests (« self-hosted runner ») : gratuit en minutes, mais une machine
  allumée à tenir.

Décidé par le cabinet le 16/12/2026, et fait : (A), et deux fuseaux (Paris et UTC) par demande de fusion, les quatre une fois par
semaine sur `main`. Ordre de grandeur attendu : 6 000 à 8 000 minutes par mois, à mesurer sur deux semaines avant la bascule.

## L'ordre des gestes, le jour de la bascule

1. Le cabinet prend GitHub Pro (réglages du compte, « Billing and plans »).
2. Le cabinet crée chez Supabase un jeton d'accès à portée restreinte (compte, « Access Tokens » ; portées
   `edge_functions_write`, `edge_functions_read`, `projects_read`) et le pose dans le dépôt (réglages, « Secrets and
   variables », « Actions », nom `SUPABASE_ACCESS_TOKEN`). Le jeton ne passe jamais par la conversation.
3. La session lance `deployer-fonction.yml` sur `taux-change-bce` au commit de `main`, relit la copie en ligne
   (`allerretour.py`), `verify_jwt` et un appel sans session.
4. Le cabinet passe le dépôt en privé (réglages, tout en bas, « Change repository visibility »).
5. La session vérifie : le site répond ; `deploy.yml` passe sur un commit ; chaque fonction répond comme avant à un
   appel sans session ; la protection de `main` est toujours là ; la session lit et pousse encore.
6. La session met à jour CLAUDE.md, PLAN_DE_REPRISE.md (§4, point 8) et `docs/changement-de-nom.md` : la voie de
   déploiement devient ce flux, pour les seize fonctions.

Revenir en arrière : repasser le dépôt en public rétablit tout tel quel.
