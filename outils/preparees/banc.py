#!/usr/bin/env python3
"""LE BANC DES MIGRATIONS PRÉPARÉES : la répétition de supabase/preparees sur une COPIE de réplique, jamais en production
(docs/conceptions/60-migrations-preparees-etat-au-27-11.md, « La répétition refaite à 284 » ; REPET5-Q1 (A)).

Le tableau (ordre, dépendances, essais, statut de chaque préparée) vit dans tableau.json, sa seule source. Trois passes :
  seules [no…]  chaque préparée sur une base neuve, après ses seules dépendances (« apres ») : elle s'applique sous une ligne
                d'historique ; une seconde application se refuse ; ses essais et les « communs » sont justes ; rls.sql entier
                est juste ; son retour (sous sa ligne d'historique ; celui de C7 en deux temps) rend la signature étendue
                d'avant elle (signature.sql et signature_etendue.sql), aux « ecarts_voulus » près ; elle se réapplique.
                Une préparée « refusee » doit refuser de s'appliquer sous les mots de « refus_attendu ».
  chaine [no…]  toutes, dans « ordre_de_la_chaine » (ou l'ordre donné), chacune sous sa ligne d'historique ; rls.sql ; les
                essais de chacune, les communs et ceux de « communs_de_la_chaine » (joués là seulement, une fois) ; les trois contrôles de la base (dérive, socle, inventaire) ; puis les
                retours à rebours, chacun sous sa ligne d'historique : la signature étendue de départ rendue, rls.sql juste.
  rebours [no…] chaque dépendance déclarée (A dans « apres » de B ; celles qui touchent les numéros donnés), sur une base
                neuve : A, B et ce que B suppose en base, le retour de A se refuse par sa garde de tête (P0001) ; puis les
                retours à rebours jusqu'à celui de A rendent la signature étendue d'avant A (retoursDesPreparees.test.ts
                exige la garde du texte seul, ce banc la joue). Et chaque migration M de l'export que B suppose, son retour
                resté sous retour/ (« suppose_en_production » de B, 01/01/2027) : B et ce qu'elle suppose en base, le retour
                de M se refuse (P0001) ; les retours à rebours, puis celui de M, passent ; M réappliquée rend la signature
                étendue de départ.
  tous          tous les essais de supabase/essais, chacun sur une base neuve (trois à la fois au plus, --travailleurs), copiée
                de la base telle que la réplique porte la production (« avant »), puis de la même, la chaîne entière appliquée
                (« apres ») ; chaque verdict (juste, en faute, impossible) confronté au nombre près à la liste fermée « tous »
                du tableau : un essai pas juste hors de la liste, ou une exception qui ne tombe plus, est une faute.
  tout          seules, chaine, rebours, puis tous (tous, sans numéros seulement).
Un essai est JUSTE quand psql rend 0, sans ERROR, sans verdict « f », sans « en faute » ni « NE MORD PAS » ; rls.sql quand
ses vérifications sont toutes justes et que toutes ses mutations mordent. Un bloc EN ATTENTE se compte, il n'est pas une faute.

Usage (en root ou sous l'utilisateur postgres ; PostgreSQL 17, la grappe d'une COPIE de réplique, base modèle `mere`) :
  cp -a <replique> <copie> && rm -f <copie>/postmaster.pid
  python3 -I outils/preparees/banc.py --grappe <copie> --port <port> --sorties <dossier> [--bin /usr/lib/postgresql/17/bin]
      [--modele mere] [--proprietaire proprietaire] [--garder] [--travailleurs 3] seules|chaine|rebours|tous|tout [no …]
Le banc démarre la grappe s'il la trouve arrêtée (socket dans un dossier temporaire) et l'arrête alors à la fin ; il ne crée
et ne supprime que des bases nommées banc_prep_* ; il refuse une grappe nommée replique_* (une réplique mère se copie
d'abord) et le port 5432. Il rend 0 si tout est juste, 1 sur une faute, 2 s'il ne peut pas conclure.
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor

ICI = os.path.dirname(os.path.abspath(__file__))
RACINE = os.path.dirname(os.path.dirname(ICI))
PREP = os.path.join(RACINE, 'supabase', 'preparees')
SCHEMA = os.path.join(RACINE, 'supabase', 'schema')
ESSAIS = os.path.join(RACINE, 'supabase', 'essais')
TABLEAU = json.load(open(os.path.join(ICI, 'tableau.json'), encoding='utf-8'))
PAR_NO = {p['no']: p for p in TABLEAU['preparees']}
PREFIXE = 'banc_prep_'
COUPURE_DU_RETOUR = '-- ══ SECOND TEMPS'
BALISE = '$historique_du_banc$'
# Les lignes d'historique du banc suivent toute version réelle. Une chaîne repart de cette version, quelle que soit la passe
# qui l'a précédée : sous « tout », les seules avançaient le compteur, et la dérive d'une même chaîne changeait d'une passe à
# l'autre (« 300 fc02ec5b… » contre « 300 bbb0aef1… » à 284), là où l'export simulé range chaque préparée sous 2999010100000N.
VERSION_DU_BANC = 29990101000000


class Arret(Exception):
    """Le banc ne peut pas conclure (code 2)."""


class Banc:
    def __init__(self, a):
        self.a = a
        self.bin = a.bin
        self.sous = ['runuser', '-u', 'postgres', '--'] if os.geteuid() == 0 else []
        self.tmp = tempfile.mkdtemp(prefix='banc_preparees_')
        os.chmod(self.tmp, 0o755)
        self.sock = os.path.join(self.tmp, 'sock')
        os.makedirs(self.sock)
        if self.sous:
            shutil.chown(self.tmp, 'postgres', 'postgres')
            shutil.chown(self.sock, 'postgres', 'postgres')
        self.demarree_ici = False
        self.version = VERSION_DU_BANC
        os.makedirs(a.sorties, exist_ok=True)
        self.journal = open(os.path.join(a.sorties, 'journal.jsonl'), 'a', encoding='utf-8')
        self.fautes = 0
        # La passe « tous » joue ses essais sur plusieurs fils : chacun dépose ses textes dans son dossier, et la création des
        # copies (create database … template) passe une à une.
        self.local = threading.local()
        self.verrou_des_copies = threading.Lock()

    # ── La grappe ────────────────────────────────────────────────────────────────────────────────────────────────────
    def pg_ctl(self, *args):
        return subprocess.run(self.sous + [os.path.join(self.bin, 'pg_ctl'), '-D', self.a.grappe, *args],
                              capture_output=True, text=True)

    def demarrer(self):
        if self.pg_ctl('status').returncode == 0:
            pid = open(os.path.join(self.a.grappe, 'postmaster.pid')).read().splitlines()
            # les lignes 4 et 5 du fichier : le port et le dossier de la socket de la grappe déjà démarrée
            if len(pid) < 5 or not pid[4]:
                raise Arret('la grappe tourne, mais son postmaster.pid ne dit pas sa socket')
            self.a.port, self.sock = int(pid[3]), pid[4]
            return
        r = self.pg_ctl('-o', f'-p {self.a.port} -k {self.sock} -c listen_addresses=', '-l',
                        os.path.join(self.tmp, 'pg.log'), '-w', 'start')
        if r.returncode != 0:
            raise Arret('la grappe ne démarre pas : ' + (r.stderr or r.stdout)[-400:])
        self.demarree_ici = True

    def arreter(self):
        if self.demarree_ici:
            self.pg_ctl('-m', 'fast', '-w', 'stop')

    # ── psql ─────────────────────────────────────────────────────────────────────────────────────────────────────────
    def psql(self, base, texte=None, fichier=None, une_transaction=False, arret=False, tuples=False, timeout=5400):
        args = self.sous + [os.path.join(self.bin, 'psql'), '-h', self.sock, '-p', str(self.a.port), '-U', 'postgres',
                            '-d', base, '-X', '-A']
        if tuples:
            args.append('-t')
        if une_transaction:
            args.append('-1')
        if arret:
            args += ['-v', 'ON_ERROR_STOP=1']
        args += ['-f', fichier or '-']
        r = subprocess.run(args, input=None if fichier else texte, capture_output=True, text=True, timeout=timeout)
        return r.returncode, r.stdout, r.stderr

    def deposer(self, nom, texte):
        """psql tourne sous postgres : le texte passe par un fichier qu'il peut lire (dans le dossier du fil qui joue)."""
        dossier = getattr(self.local, 'dossier', None) or self.tmp
        chemin = os.path.join(dossier, nom)
        with open(chemin, 'w', encoding='utf-8') as f:
            f.write(texte)
        os.chmod(chemin, 0o644)
        return chemin

    def creer_base(self, base):
        assert base.startswith(PREFIXE)
        self.psql('postgres', f'drop database if exists {base} with (force);', tuples=True)
        rc, _, e = self.psql('postgres', f'create database {base} template {self.a.modele} owner {self.a.proprietaire};',
                             tuples=True)
        if rc != 0 or 'ERROR' in e:
            raise Arret(f'création de {base} : {e.strip()[:300]}')

    def supprimer_base(self, base):
        assert base.startswith(PREFIXE)
        if not self.a.garder:
            self.psql('postgres', f'drop database if exists {base} with (force);', tuples=True)

    def pre_requete_a_zero(self):
        """C7 pose la pré-requête de PostgREST sur le rôle `authenticator`, pour toute la grappe : chaque base la reçoit
        d'une ardoise nette."""
        self.psql('postgres', "do $$ begin if to_regrole('authenticator') is not null then "
                              "execute 'alter role authenticator reset pgrst.db_pre_request'; end if; end $$;", tuples=True)

    # ── Appliquer, défaire ───────────────────────────────────────────────────────────────────────────────────────────
    def appliquer_texte(self, base, texte, nom=None, verbeux=False):
        """Comme l'outil : une transaction, sous le propriétaire ; une ligne d'historique quand `nom` est donné ; `verbeux`,
        l'erreur porte son code (P0001 : un refus de PL/pgSQL, une garde)."""
        if BALISE in texte:
            raise Arret('la balise de l\'historique paraît dans un texte')
        s = ('\\set VERBOSITY verbose\n' if verbeux else '') + 'begin;\n' + f'set local role {self.a.proprietaire};\n'
        s += texte + '\n;\nreset role;\n'
        if nom:
            self.version += 1
            s += (f"insert into supabase_migrations.schema_migrations (version, name, statements) values "
                  f"('{self.version}', '{nom}', array[{BALISE}{texte.rstrip(chr(10))}{BALISE}]);\n")
        s += 'commit;\n'
        rc, _, e = self.psql(base, fichier=self.deposer('appliquer.sql', s), arret=True, tuples=True)
        err = ' '.join(l for l in e.splitlines() if 'ERROR' in l or 'DETAIL' in l)[:500]
        return rc == 0 and 'ERROR' not in e, err

    def appliquer(self, base, no, historique=True):
        p = PAR_NO[no]
        return self.appliquer_texte(base, lire(os.path.join(PREP, p['fichier'])),
                                    p['fichier'][15:-4] if historique else None)

    def seconde_application(self, base, no):
        p = PAR_NO[no]
        s = 'begin;\n' + f'set local role {self.a.proprietaire};\n' + lire(os.path.join(PREP, p['fichier'])) + '\n;\nrollback;\n'
        rc, _, e = self.psql(base, fichier=self.deposer('seconde.sql', s), arret=True, tuples=True)
        return rc != 0 and 'ERROR' in e, ' '.join(l for l in e.splitlines() if 'ERROR' in l)[:300]

    def retour(self, base, no, verbeux=False):
        p = PAR_NO[no]
        texte = lire(os.path.join(PREP, 'retour', p['retour']))
        nom = p['retour'][15:-4]
        if p.get('retour_en_deux_temps'):
            i = texte.index(COUPURE_DU_RETOUR)
            ok1, e1 = self.appliquer_texte(base, texte[:i], verbeux=verbeux)
            if not ok1:
                return False, 'premier temps : ' + e1
            ok2, e2 = self.appliquer_texte(base, texte[i:], nom, verbeux=verbeux)
            return ok2, ('second temps : ' + e2) if not ok2 else ''
        return self.appliquer_texte(base, texte, nom, verbeux=verbeux)

    def talon(self, base):
        rc, o, e = self.psql(base, fichier=self.deposer('talon.sql', lire(os.path.join(ICI, 'talon_auth_mfa.sql'))),
                             tuples=True)
        if rc != 0 or 'ERROR' in e or 'talon|t|t|t|t' not in o:
            raise Arret('le talon ne se pose pas : ' + (e or o)[-300:])

    # ── Juger ────────────────────────────────────────────────────────────────────────────────────────────────────────
    def signature(self, base):
        sortie = ''
        for nom, chemin in (('signature.sql', os.path.join(ESSAIS, 'signature.sql')),
                            ('signature_etendue.sql', os.path.join(ICI, 'signature_etendue.sql'))):
            rc, o, e = self.psql(base, fichier=self.deposer(nom, lire(chemin)), tuples=True)
            if rc != 0 or 'ERROR' in e:
                raise Arret(f'{nom} ne se joue pas : {e.strip()[:300]}')
            sortie += o
        return sortie

    def essai(self, base, nom, etiquette, jetable=False, deja_seme=False):
        """Joue un essai sur `base` et le juge. `jetable` : la base est déjà une copie que le banc jettera (passe « tous ») — le
        semis s'y pose directement, sans seconde copie."""
        chemin = os.path.join(ESSAIS, nom + '.sql')
        if not os.path.exists(chemin):
            raise Arret(f"l'essai {nom} n'existe pas")
        texte = lire(chemin)
        une = (nom in TABLEAU['en_une_transaction'] or 'psql -1' in texte[:6000]
               or (re.search(r"set_config\('essai\.[^']*', [^;]*, true\)", texte) is not None
                   and re.search(r'(?mi)^begin;', texte) is None))
        # Un essai qui suppose ce que la réplique ne sème pas (le second accès du client d'essai, que la production porte :
        # droitsAcces) se joue sur une COPIE de la base, munie de son semis, puis jetée : la base de la passe reste telle
        # que la réplique la porte pour les essais qui suivent (la règle des familles du banc du leurre, outils/leurre/).
        semis = None if deja_seme else TABLEAU.get('semis', {}).get(nom)
        cible = base
        if semis and not jetable:
            cible = base + '_semis'
            self.psql('postgres', f'drop database if exists {cible} with (force);', tuples=True)
            rc, _, e = self.psql('postgres', f'create database {cible} template {base} owner {self.a.proprietaire};',
                                 tuples=True)
            if rc != 0 or 'ERROR' in e:
                raise Arret(f'la copie de {base} pour le semis de {nom} : {e.strip()[:300]}')
        try:
            if semis:
                try:
                    self.semer(cible, nom, semis)
                except Arret:
                    if not jetable:
                        self.supprimer_base(cible)
                    raise
            # Un essai qui lit un autre essai à côté de lui (« \ir situationsPubliees.sql », situationsPublieesMutations) le
            # trouve à côté de lui dans le dossier de dépôt (25/12/2026 : il ne le trouvait pas, et le banc ne le jouait pas).
            for inclus in sorted(set(re.findall(r'(?m)^\\ir\s+(\S+)\s*$', texte))):
                if os.sep in inclus or not os.path.exists(os.path.join(ESSAIS, inclus)):
                    raise Arret(f"l'essai {nom} lit {inclus}, qui n'est pas un essai à côté de lui")
                self.deposer(inclus, lire(os.path.join(ESSAIS, inclus)))
            rc, o, e = self.psql(cible, fichier=self.deposer(nom + '.sql', texte), une_transaction=une)
        finally:
            if semis and not jetable:
                self.psql('postgres', f'drop database if exists {cible} with (force);', tuples=True)
        self.garder_sortie(f'{etiquette}__{nom}', o, e)
        lignes = o.splitlines()
        verdicts = [verdict(l) for l in lignes]
        fautives = [l for l in lignes if ligne_en_faute(l)]
        r = {'rc': rc, 'lignes': len(lignes),
             'vrais': verdicts.count('t'),
             'faux': verdicts.count('f'),
             'en_faute': len(fautives),
             'en_attente': sum(1 for l in lignes if 'EN ATTENTE' in l),
             'ne_mord_pas': sum(1 for l in lignes if 'NE MORD PAS' in l),
             'impossible': 'ESSAI_IMPOSSIBLE' in o or 'ESSAI_IMPOSSIBLE' in e,
             'bilan': bilan(lignes),
             'fautives': [l[:240] for l in fautives + [x for x, v in zip(lignes, verdicts) if v == 'f']][:4],
             'erreurs': [l[:200] for l in e.splitlines() if 'ERROR' in l][:3]}
        r['juste'] = rc == 0 and not r['erreurs'] and r['faux'] == 0 and r['en_faute'] == 0 and r['ne_mord_pas'] == 0
        return r

    def semer(self, base, nom, semis):
        """Pose le semis d'un essai sur `base`. Un fichier SQL (celui de sa famille du banc du leurre), ou, pour un essai qui
        suppose un dossier basculé et semé par les fonctions (restauration), « Démonstration » collée comme le cabinet l'a
        collée en production (outils/leurre/banc.py, monter_demonstration) puis le fichier de son complément."""
        if isinstance(semis, dict):
            if semis.get('demonstration'):
                self.coller_la_demonstration(base)
            semis = semis['puis']
        rc, _, e = self.psql(base, fichier=self.deposer('semis_' + nom + '_' + os.path.basename(semis),
                                                        lire(os.path.join(RACINE, semis))), arret=True, tuples=True)
        if rc != 0 or 'ERROR' in e:
            raise Arret(f'le semis {semis} de {nom} ne se pose pas : {e.strip()[:300]}')

    def coller_la_demonstration(self, base):
        """Le script de « Démonstration » sur `base`, d'un bloc, par le super-utilisateur, l'adresse du chef du cabinet de
        `test` à la ligne du paramètre ; la nature commune au 215400 qu'il exige posée d'abord si la copie ne la porte pas
        (une réplique semée avant le 17/12/2026). Les constantes sont celles du banc du leurre, qui le colle de même : ce
        fichier ne porte ni adresse ni identifiant."""
        leurre = banc_du_leurre()
        rc, o, e = self.psql(base, "select u.email from cabinet_admins a join auth.users u on u.id = a.user_id "
                                   "join dossiers d on d.cabinet_id = a.cabinet_id "
                                   f"where d.id = '{leurre.DOSSIER_TEST}' and a.role = 'comptable_en_chef' order by 1;",
                             tuples=True)
        chefs = [l for l in o.splitlines() if l.strip()]
        if rc != 0 or len(chefs) != 1:
            raise Arret(f'{base} : le cabinet de `test` a {len(chefs)} chef(s) ; le collage de « Démonstration » en veut un')
        texte = lire(leurre.SCRIPT_DEMONSTRATION)
        if texte.count(leurre.PARAMETRE_DEMONSTRATION) != 1:
            raise Arret('la ligne du paramètre de « Démonstration » manque, ou paraît plus d\'une fois')
        nature = ("do $$ begin if not exists (select 1 from natures_immobilisation where dossier_id is null and "
                  "compte_immobilisation = '215400') then " + leurre.NATURE_215400.rstrip(';').replace("'", "''").join(
                      ["execute '", "'"]) + "; end if; end $$;\n")
        texte = nature + texte.replace(leurre.PARAMETRE_DEMONSTRATION, leurre.PARAMETRE_DEMONSTRATION.replace(
            'ADRESSE DU CHEF DU CABINET', chefs[0].replace("'", "''")))
        rc, _, e = self.psql(base, fichier=self.deposer('demonstration.sql', texte), arret=True, tuples=True)
        if rc != 0 or 'ERROR' in e:
            raise Arret(f'{base} : « Démonstration » ne se colle pas : {e.strip()[-300:]}')

    def rls(self, base, etiquette):
        rc, o, e = self.psql(base, fichier=self.deposer('rls.sql', lire(os.path.join(ESSAIS, 'rls.sql'))))
        self.garder_sortie(f'{etiquette}__rls', o, e)
        lignes = o.splitlines()
        fautes = verifs = 0
        for l in lignes:
            m = re.search(r'\|(\d+) en faute / (\d+) vérifications', l)
            if m:
                fautes += int(m.group(1))
                verifs += int(m.group(2))
        mutations = [l for l in lignes if l.startswith('MUTATIONS|')]
        r = {'rc': rc, 'invariants': sum(1 for l in lignes if l.startswith('INVARIANTS|')), 'verifications': verifs,
             'en_faute': fautes, 'mutations': len(mutations),
             'mordent': sum(1 for l in mutations if '|le contrôle mord|' in l),
             'en_attente': sum(1 for l in lignes if l.startswith('INVARIANTS|') and 'EN ATTENTE' in l),
             'erreurs': [l[:200] for l in e.splitlines() if 'ERROR' in l][:3]}
        r['juste'] = (rc == 0 and not r['erreurs'] and fautes == 0 and verifs > 0 and r['mutations'] > 0
                      and r['mordent'] == r['mutations'])
        return r

    def controles(self, base):
        """Les trois contrôles de l'export, lus sur la base (supabase/schema/README.md)."""
        r = {}
        rc, o, e = self.psql(base, "select count(*) || ' ' || md5(string_agg(md5(rtrim(replace(array_to_string(statements, "
                             "E'\\n'), E'\\r\\n', E'\\n'), E'\\n') || E'\\n') || '  ' || version || '_' || name, E'\\n' "
                             "order by version)) from supabase_migrations.schema_migrations;", tuples=True)
        r['derive'] = o.strip()
        for nom in ('socle', 'inventaire'):
            rc, o, e = self.psql(base, fichier=self.deposer(nom + '.sql', lire(os.path.join(ESSAIS, nom + '.sql'))),
                                 tuples=True)
            r[nom] = o.strip().splitlines()[-1] if o.strip() else ('ERREUR ' + e.strip()[:200])
        return r

    def garder_sortie(self, nom, o, e):
        with open(os.path.join(self.a.sorties, nom + '.out'), 'w', encoding='utf-8') as f:
            f.write(o + '\n--STDERR--\n' + e)

    def consigner(self, genre, res):
        res['juste'] = bool(res.get('juste'))
        if not res['juste']:
            self.fautes += 1
        self.journal.write(json.dumps({'genre': genre, 'heure': time.strftime('%H:%M:%S'), **res}, ensure_ascii=False) + '\n')
        self.journal.flush()
        print(f"{genre:7} {res.get('no') or res.get('etiquette'):>8}  {'JUSTE' if res['juste'] else 'EN FAUTE'}  "
              + resume(res), flush=True)

    # ── Les passes ───────────────────────────────────────────────────────────────────────────────────────────────────
    def seule(self, no):
        p = PAR_NO[no]
        base = PREFIXE + 's' + re.sub(r'\W', '', no)
        res = {'no': no, 'nom': p['nom'], 'fichier': p['fichier']}
        self.creer_base(base)
        try:
            self.pre_requete_a_zero()
            if p.get('talon'):
                self.talon(base)
            for d in p['apres']:
                ok, err = self.appliquer(base, d)
                if not ok:
                    raise Arret(f'sa dépendance {d} ne s\'applique pas : {err}')
            avant = self.signature(base)
            ok, err = self.appliquer(base, no)
            res['applique'] = ok
            if p['statut'] == 'refusee':
                res['refus'] = err
                res['juste'] = (not ok) and p['refus_attendu'] in err
                return res
            if not ok:
                res['erreur'] = err
                return res
            res['seconde_refusee'], res['seconde'] = self.seconde_application(base, no)
            res['essais'] = {e: self.essai(base, e, 'seule' + no) for e in dedoublonner(p['essais'] + TABLEAU['communs'])}
            res['rls'] = self.rls(base, 'seule' + no)
            res['retour'], res['retour_erreur'] = self.retour(base, no)
            ecarts = ecarts_de_signature(avant, self.signature(base), p.get('ecarts_voulus', []))
            res['signature_rendue'] = not ecarts
            res['ecarts'] = ecarts[:8]
            res['reapplique'], res['reapplique_erreur'] = self.appliquer(base, no, historique=False)
            res['juste'] = (res['seconde_refusee'] and all(r['juste'] for r in res['essais'].values())
                            and res['rls']['juste'] and res['retour'] and res['signature_rendue'] and res['reapplique'])
            return res
        finally:
            self.pre_requete_a_zero()
            self.supprimer_base(base)

    def chaine(self, ordre):
        base = PREFIXE + 'chaine'
        res = {'etiquette': 'chaine', 'ordre': ordre}
        self.version = VERSION_DU_BANC
        self.creer_base(base)
        try:
            self.pre_requete_a_zero()
            if any(PAR_NO[no].get('talon') for no in ordre):
                self.talon(base)
            depart = self.signature(base)
            res['depart'] = self.controles(base)
            res['application'] = []
            for no in ordre:
                ok, err = self.appliquer(base, no)
                res['application'].append([no, ok, err])
                if not ok:
                    return res
            res['bout'] = self.controles(base)
            res['rls'] = self.rls(base, 'chaine')
            essais = dedoublonner([e for no in ordre for e in PAR_NO[no]['essais']] + TABLEAU['communs']
                                  + TABLEAU.get('communs_de_la_chaine', []))
            res['essais'] = {e: self.essai(base, e, 'chaine') for e in essais}
            res['retours'] = []
            for no in reversed(ordre):
                ok, err = self.retour(base, no)
                res['retours'].append([no, ok, err])
                if not ok:
                    return res
            voulus = [v for no in ordre for v in PAR_NO[no].get('ecarts_voulus', [])]
            ecarts = ecarts_de_signature(depart, self.signature(base), voulus)
            res['signature_rendue'] = not ecarts
            res['ecarts'] = ecarts[:8]
            res['rls_apres_retours'] = self.rls(base, 'chaine_retours')
            res['apres_retours'] = self.controles(base)
            res['juste'] = (res['rls']['juste'] and all(r['juste'] for r in res['essais'].values())
                            and res['signature_rendue'] and res['rls_apres_retours']['juste']
                            and res['apres_retours']['socle'] == res['depart']['socle']
                            and res['apres_retours']['inventaire'] == res['depart']['inventaire'])
            return res
        finally:
            self.pre_requete_a_zero()
            self.supprimer_base(base)

    def a_rebours(self, a, b):
        """A et B (qui suppose A) en base, avec ce que B suppose : le retour de A se refuse par sa garde de tête (P0001), rien
        de défait ; les retours de B et de ce qui suit A, à rebours, puis celui de A, rendent la signature d'avant A."""
        base = PREFIXE + 'r' + re.sub(r'\W', '', a) + '_' + re.sub(r'\W', '', b)
        res = {'etiquette': f'{a}<-{b}'}
        jeu = fermeture(b) + [b]
        rang = jeu.index(a)
        self.creer_base(base)
        try:
            self.pre_requete_a_zero()
            if any(PAR_NO[n].get('talon') for n in jeu):
                self.talon(base)
            for n in jeu[:rang]:
                ok, err = self.appliquer(base, n)
                if not ok:
                    raise Arret(f'{n}, que {b} suppose, ne s\'applique pas : {err}')
            avant = self.signature(base)
            for n in jeu[rang:]:
                ok, err = self.appliquer(base, n)
                if not ok:
                    res['erreur'] = f'{n} ne s\'applique pas : {err}'
                    return res
            ok, err = self.retour(base, a, verbeux=True)
            res['refus'] = err
            res['refuse_par_la_garde'] = (not ok) and 'P0001' in err
            res['retours'] = []
            for n in reversed(jeu[rang:]):
                ok, err = self.retour(base, n)
                res['retours'].append([n, ok, err])
                if not ok:
                    return res
            voulus = [v for n in jeu[rang:] for v in PAR_NO[n].get('ecarts_voulus', [])]
            ecarts = ecarts_de_signature(avant, self.signature(base), voulus)
            res['signature_rendue'] = not ecarts
            res['ecarts'] = ecarts[:8]
            res['juste'] = res['refuse_par_la_garde'] and res['signature_rendue']
            return res
        finally:
            self.pre_requete_a_zero()
            self.supprimer_base(base)


    def a_rebours_en_production(self, m, b):
        """M, une migration de l'export (la réplique la porte), et B qui la suppose : B et ce qu'elle suppose en base, le retour
        de M, resté sous retour/, se refuse par sa garde de tête (P0001), rien de défait ; les retours de B et de ce qu'elle
        suppose, à rebours, puis celui de M passent ; M réappliquée rend la signature de départ."""
        base = PREFIXE + 'rp' + m['migration'][:14] + '_' + re.sub(r'\W', '', b)
        res = {'etiquette': f"{m['migration'][:14]}<-{b}"}
        jeu = fermeture(b) + [b]
        retour_de_m = lire(os.path.join(PREP, 'retour', m['retour']))
        self.creer_base(base)
        try:
            self.pre_requete_a_zero()
            if any(PAR_NO[n].get('talon') for n in jeu):
                self.talon(base)
            avant = self.signature(base)
            for n in jeu:
                ok, err = self.appliquer(base, n)
                if not ok:
                    res['erreur'] = f'{n} ne s\'applique pas : {err}'
                    return res
            ok, err = self.appliquer_texte(base, retour_de_m, m['retour'][15:-4], verbeux=True)
            res['refus'] = err
            res['refuse_par_la_garde'] = (not ok) and 'P0001' in err
            res['retours'] = []
            for n in reversed(jeu):
                ok, err = self.retour(base, n)
                res['retours'].append([n, ok, err])
                if not ok:
                    return res
            ok, err = self.appliquer_texte(base, retour_de_m, m['retour'][15:-4])
            res['retours'].append([m['retour'][:14], ok, err])
            if not ok:
                return res
            res['reapplique'], err = self.appliquer_texte(base, lire(os.path.join(SCHEMA, m['migration'])))
            if not res['reapplique']:
                res['erreur'] = f"{m['migration']} ne se réapplique pas : {err}"
                return res
            voulus = [v for n in jeu for v in PAR_NO[n].get('ecarts_voulus', [])]
            ecarts = ecarts_de_signature(avant, self.signature(base), voulus)
            res['signature_rendue'] = not ecarts
            res['ecarts'] = ecarts[:8]
            res['juste'] = res['refuse_par_la_garde'] and res['signature_rendue']
            return res
        finally:
            self.pre_requete_a_zero()
            self.supprimer_base(base)

    # ── La passe « tous » ────────────────────────────────────────────────────────────────────────────────────────────
    def tous(self, ordre):
        """Tous les essais de supabase/essais, chacun sur une base neuve, deux fois : copiés de la base telle que la réplique
        porte la production (« avant »), puis de la même après toute la chaîne (« apres ») — d'où se distinguent un essai en
        faute à cause d'une préparée et un essai en faute de toute façon. Chaque essai sous son semis (« semis ») et dans sa
        transaction (« en_une_transaction »), comme ailleurs ; rls.sql sous son juge. Le verdict de chaque essai — juste, en
        faute, impossible (« ESSAI_IMPOSSIBLE » : le jeu qu'il cherche manque) — se confronte, au nombre près, à la liste
        fermée « tous » du tableau : un essai pas juste hors de la liste est une faute, une exception qui ne tombe plus (ou
        tombe autrement) aussi."""
        attendus = TABLEAU['tous']
        noms = sorted(f[:-4] for f in os.listdir(ESSAIS) if f.endswith('.sql'))
        res = {'etiquette': 'tous', 'ordre': ordre, 'nombre_d_essais': len(noms), 'phases': {}}
        talon = any(PAR_NO[no].get('talon') for no in ordre)
        for phase, chaine in (('avant', []), ('apres', ordre)):
            debut = time.time()
            etat = PREFIXE + 'tous_' + phase
            self.version = VERSION_DU_BANC
            self.prets = {}
            self.creer_base(etat)
            try:
                # Les copies des essais semés « avant_la_chaine », une à une, AVANT la chaîne de l'état et avant tout essai :
                # C7 pose la pré-requête de PostgREST sur le rôle `authenticator`, pour toute la grappe, et sa garde se refuse
                # quand elle la trouve déjà posée (25/12/2026 : la copie de restauration s'y arrêtait, l'état l'ayant posée).
                for rang, nom in enumerate(noms):
                    if semis_avant_la_chaine(nom):
                        self.pre_requete_a_zero()
                        self.prets[nom] = self.preparer_avant_la_chaine(phase, rang, nom, chaine, talon)
                self.pre_requete_a_zero()
                if talon:
                    self.talon(etat)
                for no in chaine:
                    ok, err = self.appliquer(etat, no)
                    if not ok:
                        res['phases'][phase] = {'erreur': f'{no} ne s\'applique pas : {err}'}
                        return res
                if chaine:
                    demonstration = self.demonstration_apres_la_chaine(etat, phase)
                verdicts = {}
                with ThreadPoolExecutor(max_workers=self.a.travailleurs) as pool:
                    for nom, v in zip(noms, pool.map(lambda x: self.essai_sur_copie(etat, phase, *x), enumerate(noms))):
                        verdicts[nom] = v
            finally:
                self.pre_requete_a_zero()
                self.supprimer_base(etat)
                for copie, _ in self.prets.values():
                    if copie:
                        self.supprimer_base(copie)
            res['phases'][phase] = juger_les_verdicts(verdicts, attendus[phase])
            if chaine:
                res['phases'][phase]['demonstration_apres_la_chaine'] = demonstration
                res['phases'][phase]['juste'] = res['phases'][phase]['juste'] and demonstration['verdict'] == 'juste'
            res['phases'][phase]['secondes'] = round(time.time() - debut)
        res['juste'] = all(p.get('juste') for p in res['phases'].values())
        return res

    def demonstration_apres_la_chaine(self, etat, phase):
        """« Démonstration » collée APRÈS toute la chaîne, sur une copie de l'état : le geste du cabinet qui la recollerait (après
        une suppression, ou dans un autre projet) une fois les préparées en production. Jusqu'au 25/12/2026, le script s'y
        refusait (« 0 ligne(s) de ecritures_brouillon reconnue(s) sur 480 » : la 13, la 14, la 15 et la 69 ajoutent une colonne
        au brouillon) ; il nomme depuis ses colonnes connues. Juste, ou en faute et sa raison."""
        copie = f'{PREFIXE}t{phase[0]}_demo'
        erreur = self.creer_copie(copie, etat)
        if erreur:
            return {'verdict': 'en faute', 'detail': erreur}
        try:
            self.coller_la_demonstration(copie)
            return {'verdict': 'juste', 'detail': ''}
        except Arret as ex:
            return {'verdict': 'en faute', 'detail': str(ex)[:300]}
        finally:
            self.supprimer_base(copie)

    def creer_copie(self, copie, modele):
        with self.verrou_des_copies:
            self.psql('postgres', f'drop database if exists {copie} with (force);', tuples=True)
            rc, _, e = self.psql('postgres', f'create database {copie} template {modele} owner {self.a.proprietaire};',
                                 tuples=True)
        return None if rc == 0 and 'ERROR' not in e else f'la copie ne se crée pas : {e.strip()[:200]}'

    def preparer_avant_la_chaine(self, phase, rang, nom, chaine, talon):
        """Un semis « avant_la_chaine » (« Démonstration », que la production porte depuis le 16/12/2026) se pose comme la
        production l'a reçu : sur la base d'avant les préparées, qui s'appliquent ensuite sur sa copie. Le collage APRÈS la
        chaîne, qui se refusait jusqu'au 25/12/2026, se juge à part (`demonstration_apres_la_chaine`). Rend (la copie, None) ou
        (None, la raison de son échec)."""
        copie = f'{PREFIXE}t{phase[0]}_{rang:03d}'
        erreur = self.creer_copie(copie, self.a.modele)
        if erreur:
            return None, erreur
        try:
            if talon:
                self.talon(copie)
            self.semer(copie, nom, TABLEAU['semis'][nom])
        except Arret as ex:
            self.supprimer_base(copie)
            return None, str(ex)[:300]
        for no in chaine:
            ok, err = self.appliquer(copie, no)
            if not ok:
                self.supprimer_base(copie)
                return None, f'{no} ne s\'applique pas après le semis : {err}'[:300]
        return copie, None

    def essai_sur_copie(self, etat, phase, rang, nom):
        """Un essai sur sa base neuve, copiée de `etat` (ou préparée avant la chaîne), puis jetée ; « juste », « en faute » ou
        « impossible », et son détail."""
        if not hasattr(self.local, 'dossier'):
            self.local.dossier = tempfile.mkdtemp(prefix='fil_', dir=self.tmp)
            os.chmod(self.local.dossier, 0o755)
        deja_seme = nom in self.prets
        if deja_seme:
            copie, erreur = self.prets[nom]
        else:
            copie = f'{PREFIXE}t{phase[0]}_{rang:03d}'
            erreur = self.creer_copie(copie, etat)
        if erreur:
            return {'verdict': 'en faute', 'detail': erreur}
        try:
            if nom == 'rls':
                r = self.rls(copie, 'tous_' + phase)
                return {'verdict': 'juste' if r['juste'] else 'en faute',
                        'detail': f"{r['verifications']} vérifications, {r['en_faute']} en faute, {r['mordent']} mutations "
                                  f"sur {r['mutations']} qui mordent" + (f", {r['erreurs']}" if r['erreurs'] else '')}
            try:
                r = self.essai(copie, nom, 'tous_' + phase, jetable=True, deja_seme=deja_seme)
            except Arret as ex:
                return {'verdict': 'en faute', 'detail': str(ex)[:300]}
            v = 'impossible' if r['impossible'] else 'juste' if r['juste'] else 'en faute'
            return {'verdict': v, 'detail': '' if v == 'juste' else ' ; '.join(r['fautives'] + r['erreurs'])[:400]}
        finally:
            self.supprimer_base(copie)
            if deja_seme:
                self.prets[nom] = (None, None)


def lire(chemin):
    with open(chemin, encoding='utf-8') as f:
        return f.read()


_LEURRE = []


def banc_du_leurre():
    """outils/leurre/banc.py, chargé une fois, pour ses constantes (le dossier `test`, le script de « Démonstration », sa ligne
    du paramètre, la nature commune au 215400) : ce fichier n'en recopie aucune."""
    if not _LEURRE:
        import importlib.util
        spec = importlib.util.spec_from_file_location('banc_du_leurre', os.path.join(RACINE, 'outils', 'leurre', 'banc.py'))
        module = importlib.util.module_from_spec(spec)
        sys.dont_write_bytecode = True  # aucun __pycache__ laissé dans outils/leurre
        spec.loader.exec_module(module)
        _LEURRE.append(module)
    return _LEURRE[0]


def verdict(ligne):
    """Le verdict d'une ligne d'essai : le premier champ « t » ou « f » parmi les trois qui suivent le premier (le numéro ou
    le libellé du contrôle ; « 1001|M1. …|mord|t|… » pour une mutation). Un « f » plus loin est une valeur, pas un verdict.
    Un champ de verdict qui COMMENCE par « EN FAUTE » (« seau|EN FAUTE : taille … », bornesStockage ; « f|qui|EN FAUTE|… »,
    fonctionsDuDossierParDAutres) est un « f », sauf sur la ligne d'une mutation, où « EN FAUTE » est l'attendu ou l'observé
    (« M1. …|EN FAUTE (membre)|EN FAUTE|la mutation mord ») : qu'elle morde ou non, ne_mord_pas le juge. Un champ qui le
    contient plus loin (« …|le contrôle mord|attendu EN FAUTE, observé … ») reste une valeur. Une ligne sans « | » de la forme
    « 4 la fonction d'hier retirée : t » (identifiantDuFichierEreporting) porte son verdict en fin de ligne (répétition à
    284 : ces deux formes passaient pour justes, quoi qu'elles disent)."""
    if '|' not in ligne:
        m = re.match(r'^\d+[a-z]? .* : ([tf])$', ligne)
        return m.group(1) if m else None
    champs = ligne.split('|')
    mutation = any('mord' in c.lower() for c in champs[1:])
    for champ in champs[1:4]:
        if champ in ('t', 'f'):
            return champ
        if champ.startswith('EN FAUTE') and not mutation:
            return 'f'
        if champ == 'ok' or 'EN FAUTE' in champ:  # « controle|libellé|ok|observé… » : la suite est une valeur
            return None
    return None


def bilan(lignes):
    """Pour le résumé seulement, quand l'essai ne rend pas ses verdicts en « t » ou « f » (le jugement reste celui de
    verdict et de ligne_en_faute) : le bilan qu'il écrit lui-même, le dernier lu (« 0 en faute / 25 étapes », « BILAN|…|0 / 31 ;
    5 / 5| », ou la ligne en capitales des balayages du catalogue, « FONCTIONS DU DOSSIER PAR D'AUTRES : … · 0 en faute · …
    fonctions », « DEUX SOCIÉTÉS : 934 sondes · 0 en faute »), sinon la somme de ses lignes INVARIANTS (« N en faute / M
    vérifications ») et de ses mutations qui mordent, sinon ses verdicts « ok ». Un balayage qui écrit plusieurs lignes en
    capitales les rend toutes, dans l'ordre (objetsDAilleurs : « OBJETS D'AILLEURS : … ; DEUX SOCIÉTÉS : … » ; seule la
    seconde paraissait, et ses « sans cible » ne se lisaient dans aucun relevé, prep-12#1)."""
    trouve = None
    capitales = []
    for l in lignes:
        m = re.search(r'^BILAN\|[^|]*\|(\d+) / (\d+) ; (\d+) / (\d+)', l)
        if m:
            trouve = f'{m.group(1)} en faute / {m.group(2)} ; {m.group(3)} mutations sur {m.group(4)} qui mordent'
            continue
        if l.startswith(('MUTATIONS|', 'INVARIANTS|', 'mutation|')):
            continue
        if re.search(r"^[A-ZÀ-Ý' ]{8,} : .*\b\d+ en faute\b", l):
            capitales.append(l.strip())
            trouve = ' ; '.join(capitales)
            continue
        m = re.search(r'(\d+) en faute / (\d+)( [^|]*)?', l)
        if m:
            trouve = m.group(0).strip(' |')
    if trouve:
        return trouve
    inv = [re.search(r'\|(\d+) en faute / (\d+) vérifications', l) for l in lignes if l.startswith('INVARIANTS|')]
    inv = [m for m in inv if m]
    mutations = [l for l in lignes if l.startswith(('MUTATIONS|', 'mutation|'))]
    if inv:
        return (f'{sum(int(m.group(1)) for m in inv)} en faute / {sum(int(m.group(2)) for m in inv)} vérifications'
                + (f' ; {sum(1 for l in mutations if re.search(r"(^|[|])(le contrôle )?mord([|]|$)", l))} mutations sur '
                   f'{len(mutations)} qui mordent' if mutations else ''))
    ok = sum(1 for l in lignes if '|' in l and 'ok' in l.split('|')[1:4])
    if ok:
        return f'{ok} ok' + (f' ; {sum(1 for l in mutations if "|mord|" in l)} mutations sur {len(mutations)} qui mordent'
                             if mutations else '')
    return None


def ligne_en_faute(ligne):
    """Les formes de faute des essais : « *** EN FAUTE *** », « N en faute » (N > 0), un BILAN « N / cas ; a / b » qui en
    compte (N > 0, ou a < b mutations qui mordent). Une mutation qui mord dit « EN FAUTE » de ce qu'elle plante : pas une faute
    (« M1. …|le rang 12|1 en faute (12)|la mutation mord », situationsPublieesMutations, répétition à 284)."""
    if 'NE MORD PAS' in ligne:
        return True
    # restauration.sql : son verdict par table (« ECART|… »), son arrêt (« ARRET|sur … ») et la ligne « EN FAUTE|0|0|les clés
    # étrangères n'ont pas été recopiées… » ont leur mot en PREMIER champ, que verdict ne lit pas (25/12/2026 : ces trois
    # formes passaient pour justes).
    if re.match(r'(ECART|ARRET|EN FAUTE)\|', ligne):
        return True
    if re.search(r'(^|\|)((le contrôle|la mutation) )?mord(\||$)', ligne):
        return False
    m = re.search(r'^BILAN\|[^|]*\|(\d+) / \d+ ; (\d+) / (\d+)', ligne)
    if m:
        return int(m.group(1)) > 0 or int(m.group(2)) < int(m.group(3))
    return bool(re.search(r'\*\*\* EN FAUTE \*\*\*|(^|[^\d])[1-9]\d* en faute', ligne))


def semis_avant_la_chaine(nom):
    semis = TABLEAU.get('semis', {}).get(nom)
    return isinstance(semis, dict) and bool(semis.get('avant_la_chaine'))


def juger_les_verdicts(verdicts, exceptions):
    """Les verdicts d'une phase de la passe « tous » contre sa liste fermée d'exceptions (essai → verdict attendu, raison) :
    juste quand les essais qui ne sont pas justes sont exactement les exceptions, chacune sous le verdict qu'elle attend."""
    compte = {v: sorted(n for n, r in verdicts.items() if r['verdict'] == v) for v in ('juste', 'en faute', 'impossible')}
    inattendus = {n: r for n, r in verdicts.items() if r['verdict'] != 'juste' and n not in exceptions}
    tombent_autrement = {n: {'attendu': x['verdict'], 'observe': verdicts[n]['verdict'] if n in verdicts else 'absent'}
                         for n, x in exceptions.items() if n not in verdicts or verdicts[n]['verdict'] != x['verdict']}
    return {'justes': len(compte['juste']), 'en_faute': compte['en faute'], 'impossibles': compte['impossible'],
            'exceptions': len(exceptions), 'inattendus': inattendus, 'exceptions_qui_ne_tombent_plus': tombent_autrement,
            'juste': not inattendus and not tombent_autrement}


def dedoublonner(liste):
    vus, sortie = set(), []
    for x in liste:
        if x not in vus:
            vus.add(x)
            sortie.append(x)
    return sortie


def fermeture(no):
    """Les préparées que `no` suppose, de proche en proche, dans l'ordre de la chaîne."""
    vues, pile = set(), list(PAR_NO[no]['apres'])
    while pile:
        d = pile.pop()
        if d not in vues:
            vues.add(d)
            pile.extend(PAR_NO[d]['apres'])
    return [n for n in TABLEAU['ordre_de_la_chaine'] if n in vues]


def dependances_declarees(numeros):
    """Les couples (A, B) où B suppose A (« apres »), B à répéter ; ceux qui touchent `numeros` quand il y en a."""
    return [(a, p['no']) for p in TABLEAU['preparees'] if p['statut'] == 'a_repeter' for a in p['apres']
            if not numeros or a in numeros or p['no'] in numeros]


def dependances_en_production(numeros):
    """Les couples (M, B) où B suppose M, une migration de l'export dont le retour est resté sous retour/ (« suppose_en_production »),
    B à répéter ; ceux de B parmi `numeros` quand il y en a."""
    return [(m, p['no']) for p in TABLEAU['preparees'] if p['statut'] == 'a_repeter'
            for m in p.get('suppose_en_production', []) if not numeros or p['no'] in numeros]


def ecarts_de_signature(avant, apres, voulus):
    """Les lignes de la signature étendue qui diffèrent, hors de celles dont le préfixe est un écart voulu."""
    la, lb = avant.splitlines(), apres.splitlines()
    if len(la) != len(lb):
        return [f'{len(la)} lignes avant, {len(lb)} après']
    return [f'{x} != {y}' for x, y in zip(la, lb) if x != y and not any(x.startswith(v) for v in voulus)]


def resume(res):
    morceaux = []
    for phase, p in (res.get('phases') or {}).items():
        if 'erreur' in p:
            morceaux.append(f"{phase} : {p['erreur']}")
            continue
        morceaux.append(f"{phase} ({p['secondes']} s) : {p['justes']} justes, {len(p['en_faute'])} en faute, "
                        f"{len(p['impossibles'])} impossibles, {p['exceptions']} exceptions attendues"
                        + ((' ; HORS DE LA LISTE : ' + ', '.join(f'{n} ({r["verdict"]})' for n, r in p['inattendus'].items()))
                           if p['inattendus'] else '')
                        + (f" ; NE TOMBENT PLUS COMME ATTENDU : {p['exceptions_qui_ne_tombent_plus']}"
                           if p['exceptions_qui_ne_tombent_plus'] else '')
                        + ((' ; « Démonstration » collée après la chaîne : '
                            + ('juste' if p['demonstration_apres_la_chaine']['verdict'] == 'juste'
                               else 'EN FAUTE, ' + p['demonstration_apres_la_chaine']['detail']))
                           if 'demonstration_apres_la_chaine' in p else ''))
    if 'refus' in res:
        morceaux.append('refusée : ' + res['refus'][:160])
    for e, r in (res.get('essais') or {}).items():
        compte = (f"{r['vrais']}/{r['vrais'] + r['faux']}" if r['vrais'] + r['faux'] or not r.get('bilan')
                  else f"[{r['bilan']}]")
        morceaux.append(f"{e} {compte}" + (f" ({r['en_attente']} EN ATTENTE)" if r['en_attente'] else '')
                        + ('' if r['juste'] else ' FAUX'))
    for cle in ('rls', 'rls_apres_retours'):
        r = res.get(cle)
        if r:
            morceaux.append(f"{cle} {r['invariants']} · {r['verifications']} · {r['en_faute']} · {r['mordent']} sur "
                            f"{r['mutations']}, {r['en_attente']} EN ATTENTE")
    for cle in ('seconde_refusee', 'retour', 'refuse_par_la_garde', 'signature_rendue', 'reapplique'):
        if cle in res:
            morceaux.append(f'{cle}={res[cle]}')
    for cle in ('depart', 'bout', 'apres_retours'):
        if cle in res:
            morceaux.append(f"{cle} {res[cle]}")
    for cle in ('erreur', 'retour_erreur', 'ecarts'):
        if res.get(cle):
            morceaux.append(f'{cle}: {res[cle]}')
    for no, ok, err in (res.get('application') or []) + (res.get('retours') or []):
        if not ok:
            morceaux.append(f'{no} refusée : {err}')
    return ' ; '.join(morceaux)


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('--grappe', required=True)
    a.add_argument('--port', required=True, type=int)
    a.add_argument('--sorties', required=True)
    a.add_argument('--bin', default='/usr/lib/postgresql/17/bin')
    a.add_argument('--modele', default='mere')
    a.add_argument('--proprietaire', default='proprietaire')
    a.add_argument('--garder', action='store_true')
    a.add_argument('--travailleurs', type=int, default=3, help='essais joués à la fois par la passe « tous » (1 à 3)')
    a.add_argument('passe', choices=['seules', 'chaine', 'rebours', 'tous', 'tout'])
    a.add_argument('numeros', nargs='*')
    a = a.parse_args()
    if os.path.basename(os.path.normpath(a.grappe)).startswith('replique_') or a.port == 5432:
        print('Refusé : une réplique mère se copie d\'abord (cp -a), et le banc ne joue pas sur le port 5432.')
        return 2
    if not 1 <= a.travailleurs <= 3:
        print('--travailleurs : de 1 à 3 (quatre cœurs, la mémoire partagée avec d\'autres bancs).')
        return 2
    if a.passe == 'tous' and a.numeros:
        print('La passe « tous » joue la chaîne entière : elle ne prend pas de numéros.')
        return 2
    inconnus = [n for n in a.numeros if n not in PAR_NO]
    if inconnus:
        print('Inconnues du tableau : ' + ', '.join(inconnus))
        return 2
    banc = Banc(a)
    try:
        banc.demarrer()
        if a.passe in ('seules', 'tout'):
            for no in a.numeros or [p['no'] for p in TABLEAU['preparees']]:
                banc.consigner('SEULE', banc.seule(no))
        if a.passe in ('chaine', 'tout'):
            ordre = [n for n in a.numeros if PAR_NO[n]['statut'] == 'a_repeter'] if a.numeros else TABLEAU['ordre_de_la_chaine']
            banc.consigner('CHAINE', banc.chaine(ordre))
        if a.passe in ('rebours', 'tout'):
            for dep, sup in dependances_declarees(a.numeros):
                banc.consigner('REBOURS', banc.a_rebours(dep, sup))
            for mig, sup in dependances_en_production(a.numeros):
                banc.consigner('REBOURS', banc.a_rebours_en_production(mig, sup))
        if a.passe == 'tous' or (a.passe == 'tout' and not a.numeros):
            banc.consigner('TOUS', banc.tous(TABLEAU['ordre_de_la_chaine']))
    except Arret as ex:
        print('Le banc ne peut pas conclure : ' + str(ex))
        return 2
    finally:
        banc.arreter()
        shutil.rmtree(banc.tmp, ignore_errors=True)
    print(f'{banc.fautes} en faute.')
    return 1 if banc.fautes else 0


if __name__ == '__main__':
    sys.exit(main())
