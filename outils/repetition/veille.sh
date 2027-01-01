#!/usr/bin/env bash
# LA VEILLE DU PREMIER DOSSIER RÉEL, EN BASE (25/12/2026) — toutes les passes de outils/repetition/ rejouées d'un coup, chacune sur
# une COPIE NEUVE d'une réplique, sous l'horloge voulue, puis un tableau « passe | verdicts | code ».
#
# Mode d'emploi, depuis la racine du dépôt, en root (le serveur tourne sous le propriétaire de la réplique, par `runuser`) ou sous
# ce propriétaire :
#
#     outils/repetition/veille.sh <répertoire d'une réplique ARRÊTÉE> [--horloge=AAAA-MM-JJ] [--port=54700] [--sorties=<dossier>]
#                                 [--passes=jour-j,praticien,…] [--avec-les-preparees] [--copie=<chemin>]
#
#   <réplique>            le répertoire de données d'une réplique PostgreSQL 17, arrêtée ; elle n'est jamais démarrée ni
#                         modifiée : chaque passe la copie (`cp -a`) à côté d'elle, démarre la copie, la joue, l'arrête et la
#                         supprime — une copie à la fois (le disque est compté).
#   --horloge=AAAA-MM-JJ  le jour sous lequel tout tourne, le serveur de la copie ET l'outil sous libfaketime (paquet `faketime`,
#                         10 h UTC) ; par défaut le 15/01/2027, la veille visée. Trois passes se jouent toujours sous la leur,
#                         que le tableau dit : l'e-reporting le 05/11/2027 (les factures d'une PME n'y entrent qu'à partir du
#                         01/09/2027) ; l'assurance maladie et le bien repris le 10/02/2027 (elles valident 2025 PUIS 2026, et la
#                         base refuse un exercice qui n'est pas clos : l'outil refuse une horloge d'avant février 2027).
#                         ATTENTION : la passe `deux-comptes` exige elle aussi une horloge de 2027 (sous une date de 2026, l'outil
#                         sort en code 1 : « L'outil se joue sous une horloge de 2027 ») ; et l'étape 12o de `second-compte` (l'année
#                         en OFX enchaînés, jusqu'au fichier de janvier daté du 15) ne se joue qu'à partir du 16/01 : sous une
#                         horloge d'avant, elle se dit AUTREMENT dans la sortie de la passe ; et ce qui l'attend ne se joue pas
#                         non plus (les prélèvements de janvier de 12j, la preuve du 512000 au 31/12, 12s et 12u de
#                         `tout-le-parcours`) : des constats, que le RÉSUMÉ de la passe compte depuis le 01/01/2027 (code 0 quand
#                         même). Pour éprouver 12s — le parcours du cabinet —, jouer `second-compte,tout-le-parcours` sous le 20/01.
#   --port=N              le port TCP de la copie, sur 127.0.0.1 (54700 par défaut).
#   --sorties=<dossier>   la sortie entière de chaque passe, dans <dossier>/<passe>.txt (par défaut un dossier sous /tmp).
#   --passes=a,b,…        les passes à jouer, dans cet ordre (par défaut toutes, ci-dessous).
#   --avec-les-preparees  avant chaque passe, les préparées du jour J posées sur la copie (`--jour-j --preparees-seules`).
#   --copie=<chemin>      où poser la copie de chaque passe (par défaut `veille_<pid>` à côté de la réplique) ; refusé s'il existe.
#
# Les passes : jour-j (le document du jour J, puis --second-compte, --praticien et --fonctions sur la même base), praticien,
# fonctions (sous --attendus=dc-final, le défaut établi de la n° 101), second-compte, tout-le-parcours, deux-comptes, imports,
# revision, facturation, deux-facteurs, espace-client, cotisations-et-biens, sauvegarde, ereporting, assurance-maladie,
# bien-repris-et-deux-comptes. La colonne « verdicts »
# compte les lignes que la passe ouvre par un verdict (PASSE, REFUSÉ, DÉFAUT, COMME ÉCRITE, AUTREMENT, IMPOSSIBLE, ✓, ✗ ; les deux
# dernières passes écrivent les leurs entre crochets, [PASSE], [REFUSÉ], [DIT], [QUESTION], [DÉFAUT]) et redit sa
# dernière ligne ; le code est celui de la passe (0 : rien de non attendu). Le script sort en 1 si une passe ne rend pas 0.
# Le récit : HISTORIQUE.md, « LA VEILLE DU PREMIER DOSSIER RÉEL, EN BASE ».
set -u
RACINE=$(cd "$(dirname "$0")/../.." && pwd)
SOURCE=""; HORLOGE=2027-01-15; PORT=54700; SORTIES=""; AVEC_LES_PREPAREES=0; COPIE=""
PASSES="jour-j,praticien,fonctions,second-compte,tout-le-parcours,deux-comptes,imports,revision,facturation,deux-facteurs,espace-client,cotisations-et-biens,sauvegarde,ereporting,assurance-maladie,bien-repris-et-deux-comptes"
for a in "$@"; do
  case "$a" in
    --horloge=*) HORLOGE=${a#--horloge=} ;;
    --port=*) PORT=${a#--port=} ;;
    --sorties=*) SORTIES=${a#--sorties=} ;;
    --passes=*) PASSES=${a#--passes=} ;;
    --avec-les-preparees) AVEC_LES_PREPAREES=1 ;;
    --copie=*) COPIE=${a#--copie=}; COPIE=${COPIE%/} ;;
    -*) echo "veille : option inconnue $a" >&2; exit 2 ;;
    *) SOURCE=${a%/} ;;
  esac
done
[ -n "$SOURCE" ] && [ -f "$SOURCE/PG_VERSION" ] || { echo "veille : le répertoire d'une réplique, s'il vous plaît (PG_VERSION introuvable)" >&2; exit 2; }
[ -f "$SOURCE/postmaster.pid" ] && { echo "veille : la réplique $SOURCE tourne (postmaster.pid) : arrêtez-la, elle ne se copie qu'arrêtée" >&2; exit 2; }
[[ "$HORLOGE" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || { echo "veille : --horloge attend AAAA-MM-JJ" >&2; exit 2; }
LIBFAKETIME=/usr/lib/x86_64-linux-gnu/faketime/libfaketimeMT.so.1
[ -f "$LIBFAKETIME" ] || { echo "veille : libfaketime absente ($LIBFAKETIME)" >&2; exit 2; }
BIN=/usr/lib/postgresql/$(cat "$SOURCE/PG_VERSION")/bin
PROPRIETAIRE=$(stat -c %U "$SOURCE")
[ -z "$SORTIES" ] && SORTIES=$(mktemp -d /tmp/veille-XXXXXX)
mkdir -p "$SORTIES"
[ -z "$COPIE" ] && COPIE="$(dirname "$SOURCE")/veille_$$"
[ -e "$COPIE" ] && { echo "veille : la copie $COPIE existe déjà : elle ne s'écrase pas" >&2; exit 2; }
[ "$(readlink -f "$COPIE")" = "$(readlink -f "$SOURCE")" ] && { echo "veille : la copie ne peut pas être la réplique" >&2; exit 2; }
URL="postgresql://postgres@127.0.0.1:$PORT/mere"
if [ "$(id -u)" = 0 ] && [ "$PROPRIETAIRE" != root ]; then SOUS=(runuser -u "$PROPRIETAIRE" --); else SOUS=(); fi

demarrer() {  # $1 : le jour de l'horloge
  "${SOUS[@]}" env LD_PRELOAD="$LIBFAKETIME" FAKETIME="@$1 10:00:00" "$BIN/pg_ctl" -D "$COPIE" -l "$COPIE/veille.log" \
    -o "-p $PORT -k $COPIE -c listen_addresses=127.0.0.1" -w start >/dev/null
}
arreter() { [ -f "$COPIE/postmaster.pid" ] && "${SOUS[@]}" "$BIN/pg_ctl" -D "$COPIE" -m fast -w stop >/dev/null; rm -rf "$COPIE"; }
trap arreter EXIT

commande_de() {  # la ligne de lancer.mjs de chaque passe
  case "$1" in
    jour-j) echo "--jour-j $URL --avec-les-passes --sorties=$SORTIES" ;;
    fonctions) echo "--fonctions $URL --attendus=dc-final" ;;
    deux-facteurs) echo "--deux-facteurs --grappe=$COPIE --port=$PORT --sorties=$SORTIES/deux-facteurs" ;;
    second-compte|tout-le-parcours) echo "$URL --$1" ;;
    praticien|deux-comptes|imports|revision|facturation|espace-client|cotisations-et-biens|sauvegarde|ereporting|assurance-maladie|bien-repris-et-deux-comptes) echo "--$1 $URL" ;;
    *) return 1 ;;
  esac
}

LIGNES=(); ECHEC=0
IFS=, read -r -a LISTE <<< "$PASSES"
for passe in "${LISTE[@]}"; do
  args=$(commande_de "$passe") || { echo "veille : passe inconnue « $passe »" >&2; exit 2; }
  case "$passe" in  # l'horloge imposée d'une passe (l'en-tête)
    ereporting) jour=2027-11-05 ;;
    assurance-maladie|bien-repris-et-deux-comptes) jour=2027-02-10 ;;
    *) jour=$HORLOGE ;;
  esac
  debut=$(date +%s)
  echo "== $passe (horloge du $jour, copie $COPIE)"
  cp -a "$SOURCE" "$COPIE" && rm -f "$COPIE/postmaster.pid" "$COPIE/postmaster.opts"
  if ! demarrer "$jour"; then echo "veille : la copie ne démarre pas (port $PORT pris ?)" >&2; exit 2; fi
  if [ "$(psql "$URL" -X -At -c "select (now() at time zone 'Europe/Paris')::date")" != "$jour" ]; then echo "veille : la copie ne lit pas le $jour" >&2; exit 2; fi
  sortie="$SORTIES/$passe.txt"
  : > "$sortie"
  if [ "$AVEC_LES_PREPAREES" = 1 ] && [ "$passe" != jour-j ]; then
    (cd "$RACINE" && env LD_PRELOAD="$LIBFAKETIME" FAKETIME="@$jour 10:00:00" node outils/repetition/lancer.mjs --jour-j "$URL" --preparees-seules) >> "$sortie" 2>&1
  fi
  # shellcheck disable=SC2086
  (cd "$RACINE" && env LD_PRELOAD="$LIBFAKETIME" FAKETIME="@$jour 10:00:00" node outils/repetition/lancer.mjs $args) >> "$sortie" 2>&1
  code=$?
  arreter
  [ "$code" = 0 ] || ECHEC=1
  # Une passe qui écrit ses verdicts entre crochets les redit dans sa TABLE finale : seules les lignes entre crochets se comptent.
  if grep -qE '^[[:space:]]*\[(PASSE|REFUSÉ|DIT|QUESTION|DÉFAUT)\]' "$sortie"; then
    verdicts=$(grep -oE '^[[:space:]]*\[(PASSE|REFUSÉ|DIT|QUESTION|DÉFAUT)\]' "$sortie" | tr -d '[] ' | sort | uniq -c | awk '{printf "%s%s %d", sep, $2, $1; sep=", "}')
  else
    verdicts=$(sed -E 's/^[[:space:]]+//' "$sortie" | grep -oE '^(PASSE|REFUSÉ[^ ]*( [A-Z]+)?|DÉFAUT|COMME ÉCRITE|AUTREMENT|IMPOSSIBLE|✓|✗)' | sed -E 's/,$//' | sort | uniq -c | awk '{n=$1; $1=""; sub(/^ /,""); printf "%s%s %d", sep, $0, n; sep=", "}')
  fi
  # Leur dernière ligne nomme le cabinet laissé : la ligne du résumé la remplace.
  derniere=$(grep -E '^RÉSUMÉ' "$sortie" | tail -1 | cut -c1-140)
  [ -z "$derniere" ] && derniere=$(grep -v '^\s*$' "$sortie" | grep -vE '^\s+at |^Node\.js' | tail -1 | cut -c1-140)
  LIGNES+=("$passe | $jour | ${verdicts:-—} ; « $derniere » | $code | $(( $(date +%s) - debut )) s")
  echo "   code $code — $sortie"
done

echo
echo "LA VEILLE, SOUS LE $HORLOGE (l'e-reporting sous le 2027-11-05, l'assurance maladie et le bien repris sous le 2027-02-10) — réplique $SOURCE"
echo "passe | horloge | verdicts | code | durée"
for l in "${LIGNES[@]}"; do echo "$l"; done
exit $ECHEC
