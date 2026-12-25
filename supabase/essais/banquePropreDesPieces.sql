-- ESSAI DE LA BANQUE PROPRE DES PIÈCES (VALID-RAPP-Q3 ; la migration n° 76 `banque_propre_des_pieces`, préparée, puis en
-- production depuis le 25/12/2026, par l'outil, 336 : supabase/schema/20261225111243_banque_propre_des_pieces.sql ; son retour :
-- supabase/preparees/retour/). Le défaut, établi le
-- 25/12/2026 sur une copie de la réplique à 334 : la ligne de banque d'une pièce payée par un mouvement d'un second compte au 512
-- propre, que l'application compose (`planDuMouvement`) et insère sous la session du cabinet, était refusée par
-- `garder_comptes_des_pieces` (PC4).
-- SUR UNE RÉPLIQUE SEULEMENT : il crée deux dossiers fictifs, des comptes, des pièces, des mouvements et des écritures, et falsifie
-- la garde pour ses mutations. Joué ENTIER, en une transaction qui s'annule (`begin` … `rollback`), par psql sous le
-- super-utilisateur :
--   psql -v ON_ERROR_STOP=1 -f supabase/essais/banquePropreDesPieces.sql
-- Sans la migration, une ligne dit que l'essai attend, et rien d'autre. À rejouer après toute migration qui touche
-- `garder_comptes_des_pieces`, `compte_de_banque_du_mouvement`, `compte_du_role`, `comptes_bancaires` ou `lignes_bancaires`.
-- Le jeu, dans un dossier JETABLE du cabinet du dossier `test` (préfixe `76c00000-0000-4000-8000`), en trésorerie, au plan par défaut
-- (512000 au rôle `banque`) : le compte principal, un second compte au 512100 propre depuis le 01/01/2026 ; deux pièces d'achat
-- validées ; un mouvement du principal, deux du second (le 15/12/2025, avant son 512 propre, et le 05/03/2026) ; un second
-- dossier, au second compte aussi au 512100, et son mouvement du 05/03/2026. Chaque écriture s'insère sous la session du chef du
-- cabinet (le rôle de l'API), comme « Générer » et la contrepartie d'un rapprochement l'envoient.
-- Se lit : toute ligne « en faute » est une faute de la migration ; toute mutation qui « NE MORD PAS » est un contrôle qui ne
-- prouve plus rien.

begin;

create temp table bp_verdict (rang serial, controle text, observe text, ok boolean);
create temp table bp_mutation (rang serial, mutation text, observe text, mord boolean);

-- Insère des lignes de pièce sous le chef du cabinet, dans une sous-transaction annulée ; rend « OK » ou « <sqlstate> <message> ».
create function pg_temp.ecrit(p_lignes text) returns text language plpgsql as $$
declare
  v_issue text;
begin
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162', 'role', 'authenticated')::text, true);
    set local role authenticated;
    execute 'insert into ecritures_brouillon (dossier_id, piece_id, ligne_bancaire_id, date, compte, libelle, montant, sens, statut)
      select x.dossier::uuid, x.piece::uuid, nullif(x.ligne, '''')::uuid, x.jour::date, x.compte, ''Achat'', x.montant::numeric, x.sens, ''proposee''
        from (values ' || p_lignes || ') as x(dossier, piece, ligne, jour, compte, montant, sens)';
    v_issue := 'OK';
    raise exception 'ANNULATION_ESSAI';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI' then v_issue := sqlstate || ' ' || sqlerrm; end if;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return v_issue;
end $$;

create function pg_temp.verdict(p_controle text, p_observe text, p_ok boolean) returns void language sql as $$
  insert into bp_verdict (controle, observe, ok) values (p_controle, p_observe, coalesce(p_ok, false))
$$;

-- Une mutation : la garde falsifiée (un remplacement dans son texte), puis l'écriture rejouée, dans une sous-transaction annulée.
create function pg_temp.mute(p_avant text, p_apres text, p_lignes text) returns text language plpgsql as $$
declare
  v_def text := pg_get_functiondef('public.garder_comptes_des_pieces()'::regprocedure);
  v_issue text;
begin
  begin
    if position(p_avant in v_def) = 0 then
      raise exception 'ANCRE_ABSENTE';
    end if;
    execute replace(v_def, p_avant, p_apres);
    v_issue := pg_temp.ecrit(p_lignes);
    raise exception 'ANNULATION_ESSAI';
  exception when others then
    if sqlerrm <> 'ANNULATION_ESSAI' then v_issue := 'la falsification : ' || sqlstate || ' ' || sqlerrm; end if;
  end;
  return v_issue;
end $$;

do $essai$
declare
  cabinet uuid := (select cabinet_id from dossiers where id = '001c7ed7-c23b-4590-901e-693489f8af24');
  d constant uuid := '76c00000-0000-4000-8000-0000000000d1';
  d2 constant uuid := '76c00000-0000-4000-8000-0000000000d2';
  p constant uuid := '76c00000-0000-4000-8000-0000000000e1';
  p2 constant uuid := '76c00000-0000-4000-8000-0000000000e2';
  bp constant uuid := '76c00000-0000-4000-8000-0000000000b1';
  bs constant uuid := '76c00000-0000-4000-8000-0000000000b2';
  lp constant uuid := '76c00000-0000-4000-8000-0000000000a1';
  ls constant uuid := '76c00000-0000-4000-8000-0000000000a2';
  lav constant uuid := '76c00000-0000-4000-8000-0000000000a3';
  l2 constant uuid := '76c00000-0000-4000-8000-0000000000a4';
  refus constant text := '23514 Une ligne de pièce au compte « 512100 » : sous cette racine, le plan de ce dossier tient le rôle « banque » au compte « 512000 ».';
  charge text; banque_second text; issue text;
begin
  if not exists (select 1 from pg_proc where oid = to_regprocedure('public.garder_comptes_des_pieces()')
                   and position('compte_de_banque_du_mouvement' in prosrc) > 0) then
    perform pg_temp.verdict('0. EN ATTENTE de la migration banque_propre_des_pieces (VALID-RAPP-Q3, n° 76)',
      'absente : l''essai se joue dès qu''elle est en base', true);
    return;
  end if;

  -- ══ BP-A. Le catalogue ══
  perform pg_temp.verdict('BP-A1. la garde en definer, son chemin posé, exécutable par aucun rôle de l''API, son déclencheur inchangé',
    (select pg_get_triggerdef(t.oid) from pg_trigger t
      where t.tgrelid = 'public.ecritures_brouillon'::regclass and t.tgname = 'ecritures_brouillon_comptes_des_pieces'),
    exists (select 1 from pg_proc where oid = 'public.garder_comptes_des_pieces()'::regprocedure
             and prosecdef and proconfig @> array['search_path=public'])
      and not has_function_privilege('anon', 'public.garder_comptes_des_pieces()', 'execute')
      and not has_function_privilege('authenticated', 'public.garder_comptes_des_pieces()', 'execute')
      and (select pg_get_triggerdef(t.oid) from pg_trigger t
            where t.tgrelid = 'public.ecritures_brouillon'::regclass and t.tgname = 'ecritures_brouillon_comptes_des_pieces')
          = 'CREATE TRIGGER ecritures_brouillon_comptes_des_pieces BEFORE INSERT OR UPDATE OF compte, piece_id, dossier_id ON public.ecritures_brouillon FOR EACH ROW WHEN ((new.piece_id IS NOT NULL)) EXECUTE FUNCTION garder_comptes_des_pieces()');

  -- ══ Le jeu ══
  insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais)
    values (d, 'ESSAI BANQUE PROPRE', cabinet, 'tresorerie', '455000'), (d2, 'ESSAI BANQUE PROPRE 2', cabinet, 'tresorerie', '455000');
  insert into comptes_bancaires (id, dossier_id, libelle, principal) values (bp, d, 'Compte principal', true);
  insert into comptes_bancaires (id, dossier_id, libelle, compte, compte_propre_depuis) values (bs, d, 'Second', '512100', '2026-01-01');
  insert into comptes_bancaires (dossier_id, libelle, principal) values (d2, 'Compte principal', true);
  insert into comptes_bancaires (id, dossier_id, libelle, compte, compte_propre_depuis)
    values ('76c00000-0000-4000-8000-0000000000b4', d2, 'Second', '512100', '2026-01-01');
  insert into pieces (id, dossier_id, storage_path, nom_fichier, type_piece, statut, date_piece, montant_ttc, montant_ht, montant_tva, tiers)
    values (p, d, d || '/essai-bp.pdf', 'essai-bp.pdf', 'achat', 'validee', '2026-02-10', 120, 120, 0, 'ESSAI BP'),
           (p2, d, d || '/essai-bp2.pdf', 'essai-bp2.pdf', 'achat', 'validee', '2026-02-10', 60, 60, 0, 'ESSAI BP');
  insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut, piece_id) values
    (lp, d, bp, '2026-03-05', 'ESSAI BP PRINCIPAL', -60, 'rapprochee', p2),
    (ls, d, bs, '2026-03-05', 'ESSAI BP SECOND', -120, 'rapprochee', p),
    (lav, d, bs, '2025-12-15', 'ESSAI BP SECOND AVANT', -120, 'non_rapprochee', null);
  insert into lignes_bancaires (id, dossier_id, compte_bancaire_id, date, libelle, montant, statut)
    values (l2, d2, '76c00000-0000-4000-8000-0000000000b4', '2026-03-05', 'ESSAI BP AUTRE DOSSIER', -120, 'non_rapprochee');
  perform pg_temp.verdict('BP-J. la jambe de banque des mouvements : 512000, 512100, 512000 (avant le 512 propre), 512100 (l''autre dossier)',
    concat_ws(', ', compte_de_banque_du_mouvement(lp::uuid), compte_de_banque_du_mouvement(ls::uuid),
      compte_de_banque_du_mouvement(lav::uuid), compte_de_banque_du_mouvement(l2::uuid)),
    concat_ws(', ', compte_de_banque_du_mouvement(lp::uuid), compte_de_banque_du_mouvement(ls::uuid),
      compte_de_banque_du_mouvement(lav::uuid), compte_de_banque_du_mouvement(l2::uuid)) = '512000, 512100, 512000, 512100');

  charge := format($q$(%L, %L, '', '2026-03-05', '606000', 120, 'debit')$q$, d, p);
  banque_second := format($q$(%L, %L, %L, '2026-03-05', '512100', 120, 'credit')$q$, d, p, ls);

  -- ══ BP-B. Ce que l'application écrit passe ══
  issue := pg_temp.ecrit(format($q$(%1$L, %2$L, '', '2026-03-05', '606000', 60, 'debit'), (%1$L, %2$L, %3$L, '2026-03-05', '512000', 60, 'credit')$q$, d, p2, lp));
  perform pg_temp.verdict('BP-B1. la pièce payée par le principal, au 512 du rôle (hier)', issue, issue = 'OK');
  issue := pg_temp.ecrit(charge || ', ' || banque_second);
  perform pg_temp.verdict('BP-B2. « Générer » : la pièce payée par le second, sa banque au 512 propre de son compte', issue, issue = 'OK');
  issue := pg_temp.ecrit(banque_second);
  perform pg_temp.verdict('BP-B3. la contrepartie seule d''un rapprochement, au 512 propre', issue, issue = 'OK');
  issue := pg_temp.ecrit(format($q$(%L, %L, %L, '2026-03-05', '512000', 120, 'credit')$q$, d, p, ls));
  perform pg_temp.verdict('BP-B4. le 512 du rôle pour un mouvement du second passe comme hier (la ligne « à réécrire » de l''écran)', issue, issue = 'OK');
  issue := pg_temp.ecrit(format($q$(%L, %L, %L, '2025-12-15', '512000', 120, 'credit')$q$, d, p, lav));
  perform pg_temp.verdict('BP-B5. un mouvement du second d''avant son 512 propre, au 512 du rôle', issue, issue = 'OK');

  -- ══ BP-C. Ce qui reste refusé, sous les mots d'hier ══
  issue := pg_temp.ecrit(format($q$(%L, %L, '', '2026-03-05', '512100', 120, 'credit')$q$, d, p));
  perform pg_temp.verdict('BP-C1. le 512 propre sans mouvement cité', issue, issue = refus);
  issue := pg_temp.ecrit(format($q$(%L, %L, %L, '2026-03-05', '512100', 60, 'credit')$q$, d, p2, lp));
  perform pg_temp.verdict('BP-C2. le 512 propre pour un mouvement du principal', issue, issue = refus);
  issue := pg_temp.ecrit(format($q$(%L, %L, %L, '2025-12-15', '512100', 120, 'credit')$q$, d, p, lav));
  perform pg_temp.verdict('BP-C3. le 512 propre pour un mouvement d''avant son compte_propre_depuis', issue, issue = refus);
  issue := pg_temp.ecrit(format($q$(%L, %L, %L, '2026-03-05', '512200', 120, 'credit')$q$, d, p, ls));
  perform pg_temp.verdict('BP-C4. un 512 qu''aucun compte ne tient, pour un mouvement du second',
    issue, issue like '23514 Une ligne de pièce au compte « 512200 »%');
  issue := pg_temp.ecrit(format($q$(%L, %L, %L, '2026-03-05', '512100', 120, 'credit')$q$, d, p, l2));
  perform pg_temp.verdict('BP-C5. le 512 propre d''un mouvement d''un AUTRE dossier, où il vaut : refusé par cette garde, avant celle des citations', issue, issue = refus);

  -- ══ Les mutations ══
  issue := pg_temp.mute(' and l.dossier_id = new.dossier_id', '',
    format($q$(%L, %L, %L, '2026-03-05', '512100', 120, 'credit')$q$, d, p, l2));
  insert into bp_mutation (mutation, observe, mord) values ('M1 — sans le dossier du mouvement : cette garde laisse passer celui d''un autre dossier, que seule la garde des citations refuse encore (BP-C5)',
    issue, issue = '23514 Le mouvement d''une écriture est un mouvement de son dossier.');
  issue := pg_temp.mute('new.compte = (select public.compte_de_banque_du_mouvement(l.id) from public.lignes_bancaires l',
    'new.compte in (select c.compte from public.lignes_bancaires l join public.comptes_bancaires c on c.dossier_id = l.dossier_id',
    format($q$(%L, %L, %L, '2026-03-05', '512100', 60, 'credit')$q$, d, p2, lp));
  insert into bp_mutation (mutation, observe, mord) values ('M2 — tout 512 propre du dossier : celui d''un mouvement du principal passe (BP-C2)', issue, issue = 'OK');
  issue := pg_temp.mute('v_role = ''banque'' and new.ligne_bancaire_id is not null', 'false', banque_second);
  insert into bp_mutation (mutation, observe, mord) values ('M3 — sans la branche : le 512 propre se refuse (BP-B3)', issue, issue = refus);
end
$essai$;

select 'INVARIANTS' as tableau, controle as ligne, case when ok then 'juste' else '*** EN FAUTE ***' end as resultat, observe as detail
  from bp_verdict
union all
select 'MUTATIONS', mutation, case when mord then 'le contrôle mord' else '*** NE MORD PAS ***' end, observe
  from bp_mutation
union all
select 'BILAN', 'invariants et mutations',
  (select count(*) filter (where not ok) from bp_verdict) || ' en faute / ' || (select count(*) from bp_verdict) || ' ; '
  || (select count(*) filter (where mord) from bp_mutation) || ' mutations sur ' || (select count(*) from bp_mutation) || ' qui mordent', ''
order by 1 desc, 2;

rollback;
