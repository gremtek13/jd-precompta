import { beforeAll, describe, expect, it } from 'vitest'
import {
  CAISSE_DU_CLIENT_EXPORTEE, CASE_DOSSIER_EXPORTEE, CASES_DES_DROITS, CLE_PUBLIABLE, CLE_SECRETE, DROITS_DU_DOSSIER, ID, PERSONNES, SECRET_WEBHOOK,
  SITUATIONS_PUBLIEES_EXPORTEE, TROIS_CASES_EXPORTEE,
  casesDesDroitsSelon, chargerFonction, decrire, droitsDuDossierSelon,
  depensesDe, fuitesDans, muter, mondeDeReference, nouveauMonde, preflightDe, prechauffer, requeteDe, signerWebhook,
  slugsDesFonctions, sourceDe, verifierWebhookSvix, verifyJwtDe, type Monde,
} from './fonctionsEdge'
import { definitionsSql, derniereDefinitionSql, fichiersDuSchema, fichiersPrepares } from './schema'

// LE HARNAIS SE TESTE AUSSI : un faux qui accepte tout rendrait chaque contrat vert. Chaque faux est éprouvé ici par ce
// qu'il doit REFUSER — un hôte non déclaré, un filtre qu'il ne sait pas appliquer, une table inconnue, une clé étrangère
// rompue, une signature fausse, une clé qui n'est pas la bonne — et par ce qu'il doit rendre comme le vrai service.
//
// Les faux se jouent au travers d'une petite fonction de SOURCE, chargée comme les vraies : c'est le seul chemin par lequel
// une fonction les voit, et le harnais n'en offre pas d'autre.

/** Une fonction d'essai : elle exécute le corps qu'on lui donne, avec `client` (clé secrète) et `appelant` (publishable + porteur). */
function sonde(corps: string, monde: Monde = mondeDeReference()) {
  const source = `import { createClient } from "npm:@supabase/supabase-js@2"
Deno.serve(async (req) => {
  const client = createClient(Deno.env.get("SUPABASE_URL"), "${CLE_SECRETE}")
  const appelant = createClient(Deno.env.get("SUPABASE_URL"), "${CLE_PUBLIABLE}", { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } })
  const resultat = await (async () => { ${corps} })()
  return Response.json(resultat ?? null)
})`
  const fonction = chargerFonction('create-cabinet', monde, { source })
  return {
    monde,
    rendre: async (personne?: keyof typeof PERSONNES) => {
      const r = await fonction.appeler(requeteDe('create-cabinet', { personne: personne ?? null, corps: {} }))
      if (r.exception) throw r.exception
      return r.json as Record<string, unknown>
    },
  }
}

describe.each(slugsDesFonctions())('%s se charge', (slug) => {
  beforeAll(() => prechauffer(sourceDe(slug)))

  it('avec UN gestionnaire, sa vraie source et son verify_jwt, sans rien demander au monde', () => {
    const monde = mondeDeReference()
    const f = chargerFonction(slug, monde)
    expect(f.source).toBe(sourceDe(slug))
    expect(f.verifyJwt).toBe(verifyJwtDe(slug))
    expect(monde.journal).toEqual([])
  })
})

describe('le chargement d’une fonction', () => {
  it('le harnais voit les seize fonctions du dépôt — le plancher', () => {
    expect(slugsDesFonctions().length).toBeGreaterThanOrEqual(16)
  })

  it('refuse un import qu’il ne déclare pas, et un second Deno.serve', () => {
    expect(() => chargerFonction('create-cabinet', nouveauMonde(), { source: 'import x from "npm:inconnu@1"\nDeno.serve(() => x)' }))
      .toThrow(/Import non déclaré/)
    expect(() => chargerFonction('create-cabinet', nouveauMonde(), { source: 'Deno.serve(() => 1)\nDeno.serve(() => 2)' }))
      .toThrow(/deux fois/)
    expect(() => chargerFonction('create-cabinet', nouveauMonde(), { source: 'const a = 1' })).toThrow(/aucun Deno.serve/)
  })

  it('résout un import PAR DÉFAUT comme le compilateur l’enveloppe (`__importDefault`)', async () => {
    const monde = nouveauMonde()
    monde.modele = () => ({ content: [{ type: 'text', text: 'ok' }] })
    const source = `import AnthropicBedrock from "npm:@anthropic-ai/bedrock-sdk@0.33.4"
Deno.serve(async () => Response.json(await new AnthropicBedrock({ awsRegion: "eu-west-1" }).messages.create({ model: "m" })))`
    const r = await chargerFonction('create-cabinet', monde, { source }).appeler(requeteDe('create-cabinet'))
    expect(r.json).toEqual({ content: [{ type: 'text', text: 'ok' }] })
    expect(monde.journal.map(decrire)).toEqual(['client bedrock', 'modèle'])
  })

  it('l’horloge de la fonction se décale sans toucher à celle de la suite', async () => {
    const monde = nouveauMonde()
    monde.decalageHorloge = -365 * 86_400_000
    const source = 'Deno.serve(() => Response.json({ maintenant: Date.now(), objet: new Date().getTime(), fixe: new Date(0).getTime() }))'
    const r = (await chargerFonction('create-cabinet', monde, { source }).appeler(requeteDe('create-cabinet'))).json as Record<string, number>
    expect(Date.now() - r.maintenant).toBeGreaterThan(364 * 86_400_000)
    expect(Date.now() - r.objet).toBeGreaterThan(364 * 86_400_000)
    expect(r.fixe).toBe(0)
  })

  it('une exception laissée à Deno.serve rend ce que rend la plateforme : 500, en texte brut, et elle se compte', async () => {
    const monde = nouveauMonde()
    const r = await chargerFonction('create-cabinet', monde, { source: 'Deno.serve(() => { throw new TypeError("boum") })' })
      .appeler(requeteDe('create-cabinet'))
    expect([r.statut, r.texte, r.entetes.get('access-control-allow-origin')]).toEqual([500, 'Internal Server Error', null])
    expect(monde.exceptions).toHaveLength(1)
  })

  it('mute une source en mémoire, et refuse une ancre absente ou ambiguë', () => {
    expect(muter('a b a', [['b', 'c']])).toBe('a c a')
    expect(() => muter('a b a', [['a', 'c']])).toThrow(/2 fois/)
    expect(() => muter('a b a', [['z', 'c']])).toThrow(/0 fois/)
  })
})

describe('le réseau est fermé', () => {
  it('un hôte non déclaré lève, et la tentative se compte comme une dépense', async () => {
    const { rendre, monde } = sonde('try { await fetch("https://ailleurs.invalid/x") } catch (e) { return { leve: String(e) } }')
    expect((await rendre()).leve).toMatch(/Réseau fermé/)
    expect(monde.journal.filter((e) => e.genre === 'reseau')).toEqual([{ genre: 'reseau', hote: 'ailleurs.invalid', methode: 'GET', chemin: '/x', declare: false }])
    expect(depensesDe(monde.journal).map(decrire)).toEqual(['réseau GET ailleurs.invalid/x'])
  })

  it('un hôte déclaré reçoit une vraie Request, en-têtes et corps compris', async () => {
    const monde = mondeDeReference()
    monde.hotes['service.invalid'] = async (requete) => Response.json({ methode: requete.method, cle: requete.headers.get('x-cle'), corps: await requete.text() })
    const { rendre } = sonde('return await (await fetch("https://service.invalid/a?b=1", { method: "POST", headers: { "x-cle": "v" }, body: "contenu" })).json()', monde)
    expect(await rendre()).toEqual({ methode: 'POST', cle: 'v', corps: 'contenu' })
  })
})

describe('la base applique ce qu’on lui demande', () => {
  function base() {
    const monde = mondeDeReference()
    monde.base.pieces = [
      { id: 'b1000000-0000-4000-8000-000000000001', dossier_id: ID.dossier, tiers: 'Alpha', montant_ttc: 10, date_piece: '2026-01-02', statut: 'validee' },
      { id: 'b2000000-0000-4000-8000-000000000002', dossier_id: ID.dossier, tiers: 'beta', montant_ttc: 30, date_piece: null, statut: 'a_valider' },
      { id: 'b3000000-0000-4000-8000-000000000003', dossier_id: ID.dossierAutreCabinet, tiers: 'Gamma', montant_ttc: 20, date_piece: '2026-03-04', statut: 'validee' },
    ]
    return monde
  }

  it('les filtres, le tri (NULLS LAST en croissant), la tranche et le compte annoncé', async () => {
    const { rendre } = sonde(`
      const a = await client.from("pieces").select("tiers", { count: "exact" }).eq("dossier_id", "${ID.dossier}").order("date_piece").range(0, 0)
      const b = await client.from("pieces").select("id").in("tiers", ["Alpha", "Gamma"]).gte("montant_ttc", 15)
      const c = await client.from("pieces").select("tiers").ilike("tiers", "%ET%")
      const d = await client.from("pieces").select("tiers").not("date_piece", "is", null).lte("date_piece", "2026-02-01")
      const e = await client.from("pieces").select("id", { count: "exact", head: true }).neq("statut", "validee")
      return { a, b: b.data, c: c.data, d: d.data, e }`, base())
    const r = await rendre()
    expect(r.a).toMatchObject({ data: [{ tiers: 'Alpha' }], count: 2, error: null })
    expect(r.b).toEqual([{ id: 'b3000000-0000-4000-8000-000000000003' }])
    expect(r.c).toEqual([{ tiers: 'beta' }])
    expect(r.d).toEqual([{ tiers: 'Alpha' }])
    expect(r.e).toMatchObject({ data: null, count: 1 })
  })

  it('une ligne unique : PGRST116 sur zéro (single) ou plusieurs lignes, rien sur zéro (maybeSingle)', async () => {
    const { rendre } = sonde(`return {
      zero: await client.from("pieces").select("id").eq("tiers", "Personne").single(),
      peutEtre: await client.from("pieces").select("id").eq("tiers", "Personne").maybeSingle(),
      deux: await client.from("pieces").select("id").eq("dossier_id", "${ID.dossier}").maybeSingle(),
    }`, base())
    const r = await rendre()
    expect(r.zero).toMatchObject({ data: null, error: { code: 'PGRST116' } })
    expect(r.peutEtre).toMatchObject({ data: null, error: null })
    expect(r.deux).toMatchObject({ data: null, error: { code: 'PGRST116' } })
  })

  it('rend au plus « Max rows » lignes, sans le dire — le compte, lui, reste exact', async () => {
    const monde = base()
    monde.maxLignes = 2
    const { rendre } = sonde('return await client.from("pieces").select("id", { count: "exact" })', monde)
    expect(await rendre()).toMatchObject({ count: 3 })
    expect(((await rendre()).data as unknown[]).length).toBe(2)
  })

  // Une ressource embarquée par la clé étrangère de la table vers elle (étape VF9C-Q1 : `lister_ecritures` lit la pièce de
  // chaque ligne) : `pieces(…)` est la jointure à gauche de PostgREST — la ligne sans pièce reste, sa pièce à null, et le
  // compte annoncé ne bouge pas ; `pieces!inner(…)` l'écarte. Une relation que le schéma ne porte pas LÈVE.
  it('une ressource embarquée : `relation(…)` garde la ligne sans elle, à null ; `relation!inner(…)` l’écarte', async () => {
    const monde = base()
    monde.base.ecritures_brouillon = [
      { id: 'ec000000-0000-4000-8000-000000000001', dossier_id: ID.dossier, date: '2026-01-02', piece_id: 'b1000000-0000-4000-8000-000000000001', libelle: 'Alpha' },
      { id: 'ec000000-0000-4000-8000-000000000002', dossier_id: ID.dossier, date: '2026-01-03', piece_id: null, libelle: 'Relevé' },
    ]
    const { rendre } = sonde(`return {
      gauche: await client.from("ecritures_brouillon").select("libelle, piece_id, pieces(tiers, montant_ttc)", { count: "exact" }).order("date"),
      interne: await client.from("ecritures_brouillon").select("libelle, pieces!inner(tiers)", { count: "exact" }).order("date"),
    }`, monde)
    const r = await rendre()
    expect(r.gauche).toMatchObject({
      count: 2, error: null,
      data: [
        { libelle: 'Alpha', piece_id: 'b1000000-0000-4000-8000-000000000001', pieces: { tiers: 'Alpha', montant_ttc: 10 } },
        { libelle: 'Relevé', piece_id: null, pieces: null },
      ],
    })
    expect(Object.keys((r.gauche as { data: Record<string, unknown>[] }).data[0])).toEqual(['libelle', 'piece_id', 'pieces'])
    expect(r.interne).toMatchObject({ count: 1, data: [{ libelle: 'Alpha', pieces: { tiers: 'Alpha' } }] })
    // Adapté à VF9CQ1B : l'embarquement inverse est modélisé (le test suivant) ; une relation que le schéma ne porte pas lève.
    await expect(sonde('return await client.from("pieces").select("id, memberships(role)")').rendre()).rejects.toThrow(/aucune clé entre « pieces » et « memberships »/)
  })

  // VF9CQ1B : le mouvement d'une ligne du brouillon embarque ses propres lignes — une ressource embarquée dans une autre, et
  // par la clé étrangère qui la cite : PostgREST rend alors une LISTE, vide quand rien ne cite la ligne. Deux clés entre deux
  // tables (une table qui se cite elle-même) rendraient l'embarquement ambigu, et une jointure interne imbriquée n'est pas
  // modélisée : les deux lèvent.
  it('une ressource embarquée dans une autre, et des enfants embarqués : une liste, vide quand rien ne cite la ligne', async () => {
    const monde = base()
    const M1 = 'ba000000-0000-4000-8000-000000000001'
    const M2 = 'ba000000-0000-4000-8000-000000000002'
    monde.base.lignes_bancaires = [
      { id: M1, dossier_id: ID.dossier, date: '2026-01-05', montant: -45, encaissements_de_factures: false },
      { id: M2, dossier_id: ID.dossier, date: '2026-01-06', montant: 30, encaissements_de_factures: false },
    ]
    monde.base.ecritures_brouillon = [
      { id: 'ec000000-0000-4000-8000-000000000001', dossier_id: ID.dossier, date: '2026-01-05', compte: '706000', ligne_bancaire_id: M1, facture_id: null, libelle: 'Alpha' },
      { id: 'ec000000-0000-4000-8000-000000000002', dossier_id: ID.dossier, date: '2026-01-05', compte: '512000', ligne_bancaire_id: M1, facture_id: null, libelle: 'Alpha' },
      { id: 'ec000000-0000-4000-8000-000000000003', dossier_id: ID.dossier, date: '2026-01-07', compte: '681100', ligne_bancaire_id: null, facture_id: null, libelle: 'Dotation' },
    ]
    const { rendre } = sonde(`return {
      imbrique: await client.from("ecritures_brouillon").select("compte, lignes_bancaires(montant, ecritures_brouillon(compte, facture_id))").order("id"),
      enfants: await client.from("lignes_bancaires").select("id, ecritures_brouillon(compte)", { count: "exact" }).order("id"),
      interne: await client.from("lignes_bancaires").select("id, ecritures_brouillon!inner(compte)", { count: "exact" }).order("id"),
    }`, monde)
    const r = await rendre()
    const deM1 = { montant: -45, ecritures_brouillon: [{ compte: '706000', facture_id: null }, { compte: '512000', facture_id: null }] }
    expect(r.imbrique).toMatchObject({ error: null, data: [{ compte: '706000', lignes_bancaires: deM1 }, { compte: '512000', lignes_bancaires: deM1 }, { compte: '681100', lignes_bancaires: null }] })
    expect(r.enfants).toMatchObject({ count: 2, data: [{ id: M1, ecritures_brouillon: [{ compte: '706000' }, { compte: '512000' }] }, { id: M2, ecritures_brouillon: [] }] })
    expect(r.interne).toMatchObject({ count: 1, data: [{ id: M1 }] })
    await expect(sonde('return await client.from("encaissements_factures").select("id, encaissements_factures(id)")').rendre()).rejects.toThrow(/plusieurs clés entre « encaissements_factures » et « encaissements_factures »/)
    await expect(sonde('return await client.from("ecritures_brouillon").select("id, lignes_bancaires(id, ecritures_brouillon!inner(compte))")').rendre()).rejects.toThrow(/jointure interne imbriquée/)
  })

  it('une table que le schéma exporté ne connaît pas : PGRST205, comme PostgREST', async () => {
    const { rendre } = sonde('return await client.from("cabinet_admin").select("user_id")')
    expect(await rendre()).toMatchObject({ data: null, error: { code: 'PGRST205' } })
  })

  it('un filtre qu’il ne sait pas appliquer LÈVE plutôt que d’être ignoré', async () => {
    const { rendre } = sonde('return await client.from("pieces").select("id").or("montant_ttc.gt.5")')
    await expect(rendre()).rejects.toThrow(/n'est pas modélisé/)
  })

  it('la clé primaire et les contraintes d’unicité refusent un doublon (23505), tout ou rien', async () => {
    const { rendre, monde } = sonde(`return await client.from("memberships").insert([
      { user_id: "${PERSONNES.chef.id}", dossier_id: "${ID.dossier}", role: "client" },
      { user_id: "${PERSONNES.client.id}", dossier_id: "${ID.dossier}", role: "client" },
    ])`)
    expect(await rendre()).toMatchObject({ error: { code: '23505' } })
    expect(monde.base.memberships).toHaveLength(1)
  })

  it('les clés étrangères du schéma : une ligne absente refuse l’insertion, un parent désigné refuse la suppression', async () => {
    const { rendre, monde } = sonde(`return {
      orpheline: await client.from("memberships").insert({ user_id: "${PERSONNES.inscrit.id}", dossier_id: "d9000000-0000-4000-8000-000000000009", role: "client" }),
      parent: await client.from("cabinets").delete().eq("id", "${ID.cabinet}"),
      cascade: await client.from("dossiers").delete().eq("id", "${ID.dossierVoisin}"),
    }`)
    const r = await rendre()
    expect(r.orpheline).toMatchObject({ error: { code: '23503' } })
    expect(r.parent).toMatchObject({ error: { code: '23503' } })
    expect(monde.base.cabinets).toHaveLength(2)
    // Une assignation suit son dossier (ON DELETE CASCADE dans le schéma exporté).
    expect(r.cascade).toMatchObject({ error: null })
    expect(monde.base.dossier_assignations.map((a) => a.dossier_id)).toEqual([ID.dossier])
  })

  it('upsert sur sa clé, update et delete rendent les lignes touchées', async () => {
    const { rendre, monde } = sonde(`return {
      upsert: await client.from("superpdp_credentials").upsert({ dossier_id: "${ID.dossier}", client_id: "a", client_secret: "s" }).select("client_id"),
      encore: await client.from("superpdp_credentials").upsert({ dossier_id: "${ID.dossier}", client_id: "b", client_secret: "s" }).select("client_id"),
      maj: await client.from("dossiers").update({ nom: "Renommé" }).eq("id", "${ID.dossier}").select("nom").maybeSingle(),
    }`)
    const r = await rendre()
    expect(r.encore).toMatchObject({ data: [{ client_id: 'b' }] })
    expect(monde.base.superpdp_credentials).toHaveLength(1)
    expect(r.maj).toMatchObject({ data: { nom: 'Renommé' } })
  })

  // Depuis B6c (297, faux-clients#1 du 01/01/2027) : sans la case « Dossier », le client ne lit que les pièces dont il est l'auteur —
  // le faux lui ouvrait tout le dossier, la règle d'avant.
  it('la RLS d’un jeton d’utilisateur : le client voit SES dépôts, tout SON dossier sous « Dossier », l’inscrit rien, l’anonyme rien des catégories', async () => {
    const monde = base()
    monde.base.pieces[1].uploaded_by = PERSONNES.client.id
    monde.base.categories = [{ id: 'c0000000-0000-4000-8000-000000000001', dossier_id: null, code: 'x' }]
    const lire = 'return { pieces: (await appelant.from("pieces").select("tiers")).data, categories: (await appelant.from("categories").select("code")).data }'
    expect(await sonde(lire, monde).rendre('client')).toEqual({ pieces: [{ tiers: 'beta' }], categories: [{ code: 'x' }] })
    expect(await sonde(lire, monde).rendre('inscrit')).toEqual({ pieces: [], categories: [{ code: 'x' }] })
    expect(await sonde(lire, monde).rendre('chefAutreCabinet')).toEqual({ pieces: [{ tiers: 'Gamma' }], categories: [{ code: 'x' }] })
    monde.base.memberships[0].droit_dossier = true
    expect(await sonde(lire, monde).rendre('client')).toEqual({ pieces: [{ tiers: 'Alpha' }, { tiers: 'beta' }], categories: [{ code: 'x' }] })
    const anonyme = 'const c = createClient(Deno.env.get("SUPABASE_URL"), "' + CLE_PUBLIABLE + '"); return (await c.from("categories").select("code")).data'
    expect(await sonde(anonyme, monde).rendre()).toEqual([])
  })

  // faux-clients#1 (01/01/2027) : le faux appliquait aux pièces, aux textes lus et aux catégories la RLS d'avant B6c — un accès
  // quelconque lisait tout le dossier, quand la base ne lui rend que ses propres dépôts. Ses prédicats, confrontés à l'export.
  it('la RLS du faux sur pieces, piece_textes_ocr et categories suit 297 (lectures_du_client_resserrees)', async () => {
    const monde = base()
    const [alpha, beta, gamma] = monde.base.pieces
    alpha.uploaded_by = PERSONNES.client.id
    monde.base.documents_divers = [
      { id: 'd1000000-0000-4000-8000-000000000001', dossier_id: ID.dossier, deposant: PERSONNES.client.id },
      { id: 'd2000000-0000-4000-8000-000000000002', dossier_id: ID.dossier, deposant: PERSONNES.chef.id },
    ]
    monde.base.piece_textes_ocr = [
      { id: 't1000000-0000-4000-8000-000000000001', dossier_id: ID.dossier, piece_id: alpha.id, document_id: null, texte: 'a' },
      { id: 't2000000-0000-4000-8000-000000000002', dossier_id: ID.dossier, piece_id: beta.id, document_id: null, texte: 'b' },
      { id: 't3000000-0000-4000-8000-000000000003', dossier_id: ID.dossier, piece_id: null, document_id: monde.base.documents_divers[0].id, texte: 'c' },
      { id: 't4000000-0000-4000-8000-000000000004', dossier_id: ID.dossier, piece_id: null, document_id: monde.base.documents_divers[1].id, texte: 'd' },
      { id: 't5000000-0000-4000-8000-000000000005', dossier_id: ID.dossierAutreCabinet, piece_id: gamma.id, document_id: null, texte: 'e' },
    ]
    monde.base.categories = [
      { id: 'c0000000-0000-4000-8000-000000000001', dossier_id: null, code: 'x' },
      { id: 'c0000000-0000-4000-8000-000000000002', dossier_id: ID.dossier, code: 'y' },
      { id: 'c0000000-0000-4000-8000-000000000003', dossier_id: ID.dossierAutreCabinet, code: 'z' },
    ]
    const lire = 'return { pieces: (await appelant.from("pieces").select("tiers").order("tiers")).data.map((p) => p.tiers), '
      + 'textes: (await appelant.from("piece_textes_ocr").select("texte").order("texte")).data.map((t) => t.texte), '
      + 'categories: (await appelant.from("categories").select("code").order("code")).data.map((c) => c.code) }'
    // Sans « Dossier » : ses dépôts, leur texte et celui de ses documents, les seules catégories communes.
    expect(await sonde(lire, monde).rendre('client')).toEqual({ pieces: ['Alpha'], textes: ['a', 'c'], categories: ['x'] })
    expect(await sonde(lire, monde).rendre('chef')).toEqual({ pieces: ['Alpha', 'beta'], textes: ['a', 'b', 'c', 'd'], categories: ['x', 'y'] })
    expect(await sonde(lire, monde).rendre('chefAutreCabinet')).toEqual({ pieces: ['Gamma'], textes: ['e'], categories: ['x', 'z'] })
    expect(await sonde(lire, monde).rendre('inscrit')).toEqual({ pieces: [], textes: [], categories: ['x'] })
    // Sous « Dossier » : le dossier entier, comme le cabinet.
    monde.base.memberships[0].droit_dossier = true
    expect(await sonde(lire, monde).rendre('client')).toEqual({ pieces: ['Alpha', 'beta'], textes: ['a', 'b', 'c', 'd'], categories: ['x', 'y'] })
    // Un dépôt d'un autre dossier ne s'ouvre pas par son auteur : l'accès est au dossier de la ligne.
    monde.base.memberships[0].droit_dossier = false
    gamma.uploaded_by = PERSONNES.client.id
    expect((await sonde(lire, monde).rendre('client')).pieces).toEqual(['Alpha'])

    // Les prédicats recopiés, confrontés à la dernière définition de chaque policy dans l'export.
    const derniere = (nom: string, table: string) => {
      const motif = new RegExp(`(?:create|alter) policy "?${nom}"? on public\\.${table}\\b[\\s\\S]*?;`, 'gi')
      const trouvees = fichiersDuSchema().flatMap(({ chemin, texte }) => [...texte.matchAll(motif)].map((m) => ({ chemin, texte: m[0].replace(/\s+/g, ' ') })))
      expect(trouvees.length, nom).toBeGreaterThan(0)
      return trouvees[trouvees.length - 1]
    }
    const pieces = derniere('pieces_select', 'pieces')
    expect(pieces.chemin).toMatch(/_lectures_du_client_resserrees\.sql$/)
    expect(pieces.texte).toContain("public.admin_du_dossier(dossier_id) or public.client_du_dossier(dossier_id, 'dossier') "
      + "or (uploaded_by = (select auth.uid()) and public.client_du_dossier(dossier_id, 'membre'))")
    const textes = derniere('piece_textes_ocr_select', 'piece_textes_ocr')
    expect(textes.chemin).toMatch(/_lectures_du_client_resserrees\.sql$/)
    expect(textes.texte).toContain("public.admin_du_dossier(dossier_id) or public.client_du_dossier(dossier_id, 'dossier')")
    expect(textes.texte).toContain('p.uploaded_by = (select auth.uid())')
    expect(textes.texte).toContain('d.deposant = (select auth.uid())')
    expect(textes.texte).toContain("and public.client_du_dossier(dossier_id, 'membre')")
    const categories = derniere('categories_select', 'categories')
    expect(categories.chemin).toMatch(/_lectures_du_client_resserrees\.sql$/)
    expect(categories.texte).toContain("dossier_id is null or public.admin_du_dossier(dossier_id) or public.client_du_dossier(dossier_id, 'dossier')")
  })

  // faux-clients#2 (01/01/2027) : un filtre sur une colonne embarquée s'applique à ELLE ; seule `!inner` écarte le parent sans
  // elle, comme PostgREST. Le faux l'écartait sous toute jointure : un oubli de `!inner` dans une fonction passait au vert.
  it('un filtre sur une colonne embarquée sans !inner garde le parent, la ressource à null ou ses enfants filtrés', async () => {
    const monde = base()
    const [alpha, , gamma] = monde.base.pieces
    monde.base.piece_textes_ocr = [
      { id: 't1000000-0000-4000-8000-000000000001', dossier_id: ID.dossier, piece_id: alpha.id, document_id: null, texte: 'a' },
      { id: 't5000000-0000-4000-8000-000000000005', dossier_id: ID.dossierAutreCabinet, piece_id: gamma.id, document_id: null, texte: 'e' },
    ]
    const { rendre } = sonde(`
      const gauche = await client.from("piece_textes_ocr").select("texte, pieces(dossier_id)", { count: "exact" }).eq("pieces.dossier_id", "${ID.dossier}").order("texte")
      const interne = await client.from("piece_textes_ocr").select("texte, pieces!inner(dossier_id)", { count: "exact" }).eq("pieces.dossier_id", "${ID.dossier}").order("texte")
      const enfants = await client.from("pieces").select("tiers, piece_textes_ocr(texte)").eq("piece_textes_ocr.texte", "a").order("tiers")
      const enfantsInterne = await client.from("pieces").select("tiers, piece_textes_ocr!inner(texte)").eq("piece_textes_ocr.texte", "a").order("tiers")
      return { gauche: [gauche.data, gauche.count], interne: [interne.data, interne.count], enfants: enfants.data, enfantsInterne: enfantsInterne.data }`, monde)
    expect(await rendre()).toEqual({
      gauche: [[{ texte: 'a', pieces: { dossier_id: ID.dossier } }, { texte: 'e', pieces: null }], 2],
      interne: [[{ texte: 'a', pieces: { dossier_id: ID.dossier } }], 1],
      enfants: [{ tiers: 'Alpha', piece_textes_ocr: [{ texte: 'a' }] }, { tiers: 'Gamma', piece_textes_ocr: [] }, { tiers: 'beta', piece_textes_ocr: [] }],
      enfantsInterne: [{ tiers: 'Alpha', piece_textes_ocr: [{ texte: 'a' }] }],
    })
    // Une ressource que la sélection n'embarque pas ne se filtre pas : PostgREST refuse, le faux aussi.
    const sansEmbarquement = sonde(`return await client.from("piece_textes_ocr").select("texte").eq("pieces.dossier_id", "${ID.dossier}")`, monde)
    await expect(sansEmbarquement.rendre()).rejects.toThrow(/que la sélection n’embarque pas/)
  })

  it('admin_du_dossier : le chef, l’assigné et le super-admin ; ni le voisin, ni l’autre chef, ni le client', async () => {
    const lire = `return (await appelant.rpc("admin_du_dossier", { p_dossier_id: "${ID.dossier}" })).data`
    const admis: Record<string, unknown> = {}
    for (const p of Object.keys(PERSONNES) as (keyof typeof PERSONNES)[]) admis[p] = await sonde(lire).rendre(p)
    expect(admis).toEqual({ chef: true, comptableAssigne: true, comptableNonAssigne: false, chefAutreCabinet: false, client: false, inscrit: false, superAdmin: true })
  })

  it('droits_sur_le_dossier : le cabinet, le client selon ses cases et sur SON dossier, personne d’autre', async () => {
    const lire = `return (await appelant.rpc("droits_sur_le_dossier", { p_dossier_id: "${ID.dossier}" })).data`
    const cases = (ventes: boolean, banque: boolean, dossier: string = ID.dossier) => {
      const monde = mondeDeReference()
      Object.assign(monde.base.memberships[0], { droit_ventes: ventes, droit_banque: banque, dossier_id: dossier })
      return monde
    }
    // La clé `caisse` le jour où la migration `caisse_du_client` (étape C10) entre dans l'export : le cabinet du dossier, ou
    // un accès qui porte la case — qu'aucun accès du monde de référence ne porte.
    // De même la clé `comptes` depuis que `situations_publiees` (étape C4a) est dans l'export : le cabinet du dossier, ou un
    // accès qui porte la case — qu'aucun accès du monde de référence ne porte ; elle suit donc la clé `caisse`.
    // Puis les clés `achats`, `frais` et `documents` depuis que `trois_cases_de_l_acces` (étape B1) est dans l'export (en
    // production depuis le 03/12/2026, 285) : de même le cabinet du dossier, ou un accès qui porte la case ; elles suivent donc
    // la clé `comptes`. Puis la clé `dossier` depuis que `case_dossier_de_l_acces` (B6a) est dans l'export (296) : de même ; elle
    // suit donc les trois clés de B1.
    const avecDossier = (o: Record<string, boolean>, valeur: boolean) => (CASE_DOSSIER_EXPORTEE ? { ...o, dossier: valeur } : o)
    const avecTroisCases = (o: Record<string, boolean>, valeur: boolean) =>
      avecDossier(TROIS_CASES_EXPORTEE ? { ...o, achats: valeur, frais: valeur, documents: valeur } : o, valeur)
    const avecComptes = (o: Record<string, boolean>, comptes: boolean) =>
      avecTroisCases(SITUATIONS_PUBLIEES_EXPORTEE ? { ...o, comptes } : o, comptes)
    const avecCaisse = (o: Record<string, boolean>, caisse: boolean) =>
      avecComptes(CAISSE_DU_CLIENT_EXPORTEE ? { ...o, caisse } : o, caisse)
    const tout = avecCaisse({ cabinet: true, membre: false, ventes: true, banque: true }, true)
    const rien = avecCaisse({ cabinet: false, membre: false, ventes: false, banque: false }, false)
    const lus: Record<string, unknown> = {}
    for (const p of Object.keys(PERSONNES) as (keyof typeof PERSONNES)[]) lus[p] = await sonde(lire).rendre(p)
    expect(lus).toEqual({
      chef: tout, comptableAssigne: tout, superAdmin: tout, comptableNonAssigne: rien, chefAutreCabinet: rien, inscrit: rien,
      client: avecCaisse({ cabinet: false, membre: true, ventes: false, banque: false }, false),
    })
    expect(await sonde(lire, cases(true, false)).rendre('client')).toEqual(avecCaisse({ cabinet: false, membre: true, ventes: true, banque: false }, false))
    expect(await sonde(lire, cases(false, true)).rendre('client')).toEqual(avecCaisse({ cabinet: false, membre: true, ventes: false, banque: true }, false))
    // Ses deux cases cochées sur un AUTRE dossier ne lui donnent rien sur celui-ci.
    expect(await sonde(lire, cases(true, true, ID.dossierVoisin)).rendre('client')).toEqual(rien)
    // La case « Caisse » (étape C11, la migration dans l'export) : la clé `caisse` du client, et elle seule ; sur un autre
    // dossier, rien.
    if (CAISSE_DU_CLIENT_EXPORTEE) {
      const caisse = (dossier: string = ID.dossier) => {
        const monde = mondeDeReference()
        Object.assign(monde.base.memberships[0], { droit_caisse: true, dossier_id: dossier })
        return monde
      }
      expect(await sonde(lire, caisse()).rendre('client'))
        .toEqual(avecComptes({ cabinet: false, membre: true, ventes: false, banque: false, caisse: true }, false))
      expect(await sonde(lire, caisse(ID.dossierVoisin)).rendre('client')).toEqual(rien)
    }
    // La case « Dossier » (B6a, la migration dans l'export) : la clé `dossier` du client, et elle seule ; sur un autre dossier,
    // rien.
    if (CASE_DOSSIER_EXPORTEE) {
      const dossierEntier = (dossier: string = ID.dossier) => {
        const monde = mondeDeReference()
        Object.assign(monde.base.memberships[0], { droit_dossier: true, dossier_id: dossier })
        return monde
      }
      expect(await sonde(lire, dossierEntier()).rendre('client'))
        .toEqual({ ...avecCaisse({ cabinet: false, membre: true, ventes: false, banque: false }, false), dossier: true })
      expect(await sonde(lire, dossierEntier(ID.dossierVoisin)).rendre('client')).toEqual(rien)
    }
    // Sous la clé de service, `auth.uid()` est nul : rien, pour personne.
    const service = `return (await client.rpc("droits_sur_le_dossier", { p_dossier_id: "${ID.dossier}" })).data`
    expect(await sonde(service).rendre('chef')).toEqual(rien)
  })

  it('une clé qui n’est pas celle du projet : 401 « Invalid API key », et aucune donnée', async () => {
    const { rendre } = sonde('return await createClient(Deno.env.get("SUPABASE_URL"), "sb_publishable_autre").from("pieces").select("id")', base())
    expect(await rendre()).toMatchObject({ data: null, error: { message: 'Invalid API key' } })
  })

  // jourb-9#4 (01/01/2027) : la branche d'une panne `apresEcriture` écrivait la ligne sous le jeton d'un utilisateur, qu'aucune
  // RLS d'écriture ne modélise — un scénario passait au vert sur une écriture que la base aurait refusée.
  it('une panne « apresEcriture » sous le jeton d’un utilisateur lève comme le chemin ordinaire, et n’écrit rien', async () => {
    const ecrire = 'return await appelant.from("superpdp_credentials").insert({ dossier_id: "' + ID.dossier + '", client_id: "a", client_secret: "s" })'
    const ordinaire = base()
    await expect(sonde(ecrire, ordinaire).rendre('chef')).rejects.toThrow(/n'est pas modélisée/)
    const monde = base()
    monde.pannes.push({ table: 'superpdp_credentials', operation: 'insert', erreur: { message: 'perdue' }, apresEcriture: true })
    await expect(sonde(ecrire, monde).rendre('chef')).rejects.toThrow(/n'est pas modélisée/)
    expect(monde.base.superpdp_credentials ?? []).toHaveLength(0)
  })

  it('une panne posée frappe la demande qui lui correspond, après en avoir laissé passer `sauter`', async () => {
    const monde = base()
    monde.pannes.push({ table: 'pieces', operation: 'select', sauter: 1, fois: 1, erreur: { message: 'délai dépassé' } })
    const { rendre } = sonde('const l = () => client.from("pieces").select("id"); return [(await l()).error, (await l()).error, (await l()).error]', monde)
    expect(await rendre()).toEqual([null, { message: 'délai dépassé' }, null])
  })
})

// `ventes_facturees_de_l_exercice` (étape VF9c : l'assistant la lit par tranches). Le faux ne recompose rien — le scénario
// pose les sources en défaut — : il tient la porte de la fonction (le rôle du service seul), sa période (la frontière des
// exercices validés exclue, le 31 décembre de l'année), son ordre, et ce que PostgREST fait de lignes rendues par une
// fonction comme de celles d'une table : le tri demandé, la tranche, le compte annoncé, le plafond sans le dire.
describe('ventes_facturees_de_l_exercice : la porte, la période, l’ordre et les tranches (étape VF9c)', () => {
  const source = (o: { jour: string; source: string; source_id: string; dossier_id?: string }) => ({
    dossier_id: ID.dossier, etat: 'a_ecrire', motif: null, detail: null, nom: `nom de ${o.source_id}`, ...o,
  })
  function bascule(): Monde {
    const monde = mondeDeReference()
    Object.assign(monde.base.dossiers[0], { ventes_par_les_factures: true, ventes_par_les_factures_depuis: '2025-01-05T09:00:00Z' })
    monde.base.exercices_valides = [{ dossier_id: ID.dossier, annee: 2024 }]
    monde.sourcesEnDefaut = [
      source({ jour: '2026-03-02', source: 'mouvement', source_id: 'b-1' }),
      source({ jour: '2026-03-02', source: 'encaissement', source_id: 'c-1' }),
      source({ jour: '2026-03-02', source: 'facture', source_id: 'z-1' }),
      source({ jour: '2026-03-02', source: 'avoir', source_id: 'a-1' }),
      source({ jour: '2026-01-15', source: 'facture', source_id: 'y-1' }),
      source({ jour: '2026-01-15', source: 'facture', source_id: 'x-1' }),
      // Figée par l'exercice 2024, et au-delà du 31 décembre 2026 : hors de la période.
      source({ jour: '2024-12-31', source: 'facture', source_id: 'fige' }),
      source({ jour: '2027-01-01', source: 'facture', source_id: 'apres' }),
      // Celle d'un autre dossier : jamais rendue.
      source({ jour: '2026-02-01', source: 'facture', source_id: 'voisin', dossier_id: ID.dossierVoisin }),
    ]
    return monde
  }
  const appel = (cle: 'client' | 'appelant', suite = '', args = `{ p_dossier_id: "${ID.dossier}", p_annee: 2026 }`) =>
    `const r = await ${cle}.rpc("ventes_facturees_de_l_exercice", ${args}, { count: "exact" })${suite}; return { data: r.data, error: r.error, count: r.count }`

  it('le rôle du service seul l’exécute : une session, même du chef du cabinet, reçoit 42501', async () => {
    expect(await sonde(appel('appelant'), bascule()).rendre('chef'))
      .toMatchObject({ data: null, error: { code: '42501', message: 'permission denied for function ventes_facturees_de_l_exercice' } })
    expect((await sonde(appel('client'), bascule()).rendre('chef')).error).toBeNull()
  })

  it('rend, dans l’ordre de la base — le jour, le genre, l’identifiant —, les sources de la période, sans le dossier', async () => {
    const r = await sonde(appel('client'), bascule()).rendre('chef')
    expect((r.data as { source_id: string }[]).map((l) => l.source_id)).toEqual(['x-1', 'y-1', 'z-1', 'a-1', 'c-1', 'b-1'])
    expect(r.count).toBe(6)
    expect(Object.keys((r.data as Record<string, unknown>[])[0]).sort()).toEqual(['detail', 'etat', 'jour', 'motif', 'nom', 'source', 'source_id'])
  })

  it('rien pour un dossier qui n’a pas basculé, ni pour une année nulle', async () => {
    const monde = bascule()
    monde.base.dossiers[0].ventes_par_les_factures = false
    expect(await sonde(appel('client'), monde).rendre('chef')).toMatchObject({ data: [], count: 0 })
    expect(await sonde(appel('client', '', `{ p_dossier_id: "${ID.dossier}", p_annee: null }`), bascule()).rendre('chef'))
      .toMatchObject({ data: [], count: 0 })
  })

  it('trie, tranche et compte comme une table ; son plafond tronque sans le dire, le compte annoncé reste le total', async () => {
    const tranche = await sonde(appel('client', '.order("jour").order("source").order("source_id").range(1, 2)'), bascule()).rendre('chef')
    expect((tranche.data as { source_id: string }[]).map((l) => l.source_id)).toEqual(['y-1', 'a-1'])
    expect(tranche.count).toBe(6)
    const monde = bascule()
    monde.maxLignes = 4
    const plafonnee = await sonde(appel('client'), monde).rendre('chef')
    expect((plafonnee.data as unknown[]).length).toBe(4)
    expect(plafonnee.count).toBe(6)
  })

  it('une forme qu’il ne modélise pas LÈVE : un argument de trop, un tri sur une fonction qui rend une valeur, une fonction inconnue', async () => {
    await expect(sonde(appel('client', '', `{ p_dossier_id: "${ID.dossier}", p_annee: 2026, p_autre: 1 }`), bascule()).rendre('chef'))
      .rejects.toThrow(/ventes_facturees_de_l_exercice\(.*\) n'est pas modélisé/)
    await expect(sonde(`return (await client.rpc("admin_du_dossier", { p_dossier_id: "${ID.dossier}" }).order("id")).data`).rendre('chef'))
      .rejects.toThrow(/un tri, une tranche ou un compte sur « admin_du_dossier »/)
    await expect(sonde('return (await client.rpc("fonction_inconnue", {})).data').rendre('chef'))
      .rejects.toThrow(/la fonction SQL « fonction_inconnue » n'est pas modélisée/)
  })
})

describe('le service d’authentification et l’administration des comptes', () => {
  it('lit le jeton porteur comme GoTrue : « Bearer » ou « bearer », une espace, rien après', async () => {
    const lire = 'return (await appelant.auth.getUser()).data.user?.id ?? null'
    expect(await sonde(lire).rendre('chef')).toBe(PERSONNES.chef.id)
    const monde = mondeDeReference()
    for (const entete of [`Basic ${PERSONNES.chef.jeton}`, `Bearer  ${PERSONNES.chef.jeton}`, `Bearer ${PERSONNES.chef.jeton} `, `Bearer ${CLE_PUBLIABLE}`]) {
      const source = `import { createClient } from "npm:@supabase/supabase-js@2"
Deno.serve(async () => Response.json((await createClient(Deno.env.get("SUPABASE_URL"), "${CLE_PUBLIABLE}", { global: { headers: { Authorization: ${JSON.stringify(entete)} } } }).auth.getUser()).data.user))`
      const r = await chargerFonction('create-cabinet', monde, { source }).appeler(requeteDe('create-cabinet'))
      expect(r.json, entete).toBeNull()
    }
  })

  it('sans en-tête ni jeton : « Auth session missing! », sans rien demander au service', async () => {
    const { rendre, monde } = sonde('return (await client.auth.getUser()).error')
    expect(await rendre()).toMatchObject({ message: 'Auth session missing!' })
    expect(monde.journal.filter((e) => e.genre === 'session')).toEqual([])
  })

  it('l’administration des comptes refuse une autre clé que la secrète', async () => {
    const { rendre } = sonde('return (await appelant.auth.admin.createUser({ email: "x@y.invalid", password: "p" })).error')
    expect(await rendre('chef')).toMatchObject({ status: 403 })
  })

  it('un compte qui existe déjà (sans égard à la casse) : 422, comme GoTrue', async () => {
    const { rendre } = sonde(`return (await client.auth.admin.createUser({ email: "${PERSONNES.chef.email.toUpperCase()}", password: "p" })).error`)
    expect(await rendre()).toMatchObject({ status: 422 })
  })
})

describe('la signature d’un webhook Svix', () => {
  const corps = '{"type":"email.received"}'
  const maintenant = () => Math.floor(Date.now() / 1000)
  const lire = (entetes: Record<string, string>) => ({ id: entetes['svix-id'], timestamp: entetes['svix-timestamp'], signature: entetes['svix-signature'] })

  it('accepte ce que le secret du projet a signé, et rend le corps lu', () => {
    expect(verifierWebhookSvix(corps, lire(signerWebhook(corps)), SECRET_WEBHOOK, maintenant())).toEqual({ type: 'email.received' })
  })

  it('refuse un autre secret, un autre corps, un autre identifiant, un horodatage hors des cinq minutes', () => {
    const entetes = signerWebhook(corps)
    expect(() => verifierWebhookSvix(corps, lire(signerWebhook(corps, { secret: `whsec_${btoa('autre')}` })), SECRET_WEBHOOK, maintenant())).toThrow(/No matching/)
    expect(() => verifierWebhookSvix(`${corps} `, lire(entetes), SECRET_WEBHOOK, maintenant())).toThrow(/No matching/)
    expect(() => verifierWebhookSvix(corps, { ...lire(entetes), id: 'autre' }, SECRET_WEBHOOK, maintenant())).toThrow(/No matching/)
    expect(() => verifierWebhookSvix(corps, lire(signerWebhook(corps, { horodatageS: maintenant() - 301 })), SECRET_WEBHOOK, maintenant())).toThrow(/too old/)
    expect(() => verifierWebhookSvix(corps, { ...lire(entetes), signature: undefined }, SECRET_WEBHOOK, maintenant())).toThrow(/Missing/)
  })

  it('accepte une signature parmi plusieurs (rotation du secret)', () => {
    const entetes = signerWebhook(corps)
    const double = { ...lire(entetes), signature: `v1,${btoa('fausse')} ${entetes['svix-signature']}` }
    expect(verifierWebhookSvix(corps, double, SECRET_WEBHOOK, maintenant())).toEqual({ type: 'email.received' })
  })
})

describe('la passerelle et les requêtes', () => {
  beforeAll(() => prechauffer(sourceDe('banque-connexion')))

  it('à verify_jwt = true, la passerelle refuse sans jeton, ou un jeton qu’elle ne sait pas lire, et laisse passer le préflight', async () => {
    const monde = mondeDeReference()
    const f = chargerFonction('banque-connexion', monde)
    expect(f.verifyJwt).toBe(true)
    expect(await f.appeler(requeteDe('banque-connexion', { corps: {} }))).toMatchObject({ statut: 401, parLaPasserelle: true })
    expect(await f.appeler(requeteDe('banque-connexion', { corps: {}, entetes: { Authorization: `Bearer ${CLE_PUBLIABLE}` } }))).toMatchObject({ statut: 401, parLaPasserelle: true })
    expect(await f.appeler(preflightDe('banque-connexion', ['apikey']))).toMatchObject({ statut: 200, parLaPasserelle: false })
    expect(monde.journal).toEqual([])
  })

  it('la requête du navigateur porte la clé publishable par défaut, la session quand il y en a une', () => {
    const r = requeteDe('agent-comptable', { personne: 'chef', corps: { a: 1 } })
    expect([r.headers.get('apikey'), r.headers.get('Authorization'), r.headers.get('Content-Type')])
      .toEqual([CLE_PUBLIABLE, `Bearer ${PERSONNES.chef.jeton}`, 'application/json'])
    expect(requeteDe('agent-comptable', { apikey: null }).headers.get('apikey')).toBeNull()
  })

  it('une fuite se voit entière pour un secret, par morceaux pour une valeur de pièce', () => {
    const monde = nouveauMonde()
    monde.sensibles.push('Quarzbuch Zelintor')
    expect(fuitesDans(`clé ${CLE_SECRETE}`, monde, false)).toEqual([CLE_SECRETE])
    expect(fuitesDans('Unexpected token, ..."{"tiers": Quarzbuc"...', monde, true)).toEqual(['Quarzbuch Zelintor'])
    expect(fuitesDans('Unexpected token, ..."{"tiers": Quarzbuc"...', monde, false)).toEqual([])
    expect(fuitesDans('sb_secret_… attendu', monde, true)).toEqual([])
  })
})

// ── LE MONDE RÉPOND À droits_sur_le_dossier COMME LA MIGRATION P1 L'ÉCRIT ────────────────────────────────────────────
// Les contrats des fonctions de la vente (étape P3) jugent un client par ce que le monde lui rend. Un faux qui
// ouvrirait « Ventes » à tout accès, ou qui lirait une case pour l'autre, ferait passer pour juste une fonction qui
// accepte qui elle veut. Le faux est donc tiré de DONNÉES (`CASES_DES_DROITS`, `DROITS_DU_DOSSIER`), et ces données se
// confrontent ici au texte de la DERNIÈRE définition de chaque fonction SQL dans le schéma exporté.

/** Un terme d'appel : `public.admin_du_dossier(p_dossier_id)`, ou `public.client_du_dossier(p_dossier_id, 'ventes')`. */
const TERME_SQL = /^public\.(\w+)\(p_dossier_id(?:,\s*'(\w+)')?\)$/

/** L'expression d'une fonction `language sql` : ce qui suit son `select`. */
function expressionDe(definition: string): string {
  const corps = definition.slice(definition.indexOf('$$') + 2).trim()
  if (!corps.startsWith('select ')) throw new Error(`corps sans select : ${corps.slice(0, 60)}`)
  return corps.slice('select '.length).trim()
}

/** Les termes d'une disjonction, `gere_les_ventes` et `gere_la_banque` déroulées dans leur propre définition. */
function termesDe(expression: string, definitionDe: (nom: string) => string): string[] {
  return expression.split(/\s+or\s+/).flatMap((brut) => {
    const m = TERME_SQL.exec(brut.trim())
    if (!m) throw new Error(`terme illisible : ${brut}`)
    if (m[1] === 'admin_du_dossier' && !m[2]) return ['admin_du_dossier']
    if (m[1] === 'client_du_dossier' && m[2]) return [`client_du_dossier:${m[2]}`]
    if ((m[1] === 'gere_les_ventes' || m[1] === 'gere_la_banque' || m[1] === 'gere_la_caisse') && !m[2]) {
      return termesDe(expressionDe(definitionDe(m[1])), definitionDe)
    }
    throw new Error(`fonction inattendue : ${m[1]}`)
  })
}

/** Les clés de `jsonb_build_object` et leurs termes ; rien ne doit rester hors des paires lues. */
function droitsDeLaDefinition(definitionDe: (nom: string) => string): Record<string, string[]> {
  const expression = expressionDe(definitionDe('droits_sur_le_dossier'))
  const ouverture = 'jsonb_build_object('
  if (!expression.startsWith(ouverture) || !expression.endsWith(')')) throw new Error(`forme inattendue : ${expression}`)
  // Une clé vaut un appel, ou une disjonction d'appels (« comptes », migration `situations_publiees`, étape C4a).
  const appel = String.raw`public\.\w+\(p_dossier_id(?:,\s*'\w+')?\)`
  const paires = new RegExp(`'(\\w+)',\\s*(${appel}(?:\\s+or\\s+${appel})*)`, 'g')
  const interieur = expression.slice(ouverture.length, -1)
  if (interieur.replace(paires, '').replace(/[\s,]/g, '') !== '') throw new Error(`reste illisible : ${interieur}`)
  return Object.fromEntries([...interieur.matchAll(paires)].map((m) => [m[1], termesDe(m[2], definitionDe)]))
}

/** Le `case p_droit` de `client_du_dossier` : la case lue pour chaque droit, et le reste à faux. */
function casesDeLaDefinition(definition: string): Record<string, string | true> {
  const corps = definition.slice(definition.indexOf('$$') + 2)
  if (!/m\.dossier_id = p_dossier_id/.test(corps) || !/m\.user_id = auth\.uid\(\)/.test(corps)) {
    throw new Error('client_du_dossier ne lit plus l’accès de l’appelant à ce dossier')
  }
  if (!/else false\s+end/.test(corps)) throw new Error('client_du_dossier n’a plus « else false »')
  return Object.fromEntries([...corps.matchAll(/when '(\w+)' then (true|m\.(\w+))/g)].map((m) => [m[1], m[3] ?? true]))
}

describe('droits_sur_le_dossier : le faux est tiré du texte de la migration (étape P1)', () => {
  it('ses quatre clés, et chacune le OU des fonctions que la migration appelle', () => {
    expect(droitsDeLaDefinition(derniereDefinitionSql)).toEqual(DROITS_DU_DOSSIER)
  })

  it('client_du_dossier : l’accès de l’appelant à CE dossier, la case de chaque droit, et faux pour tout autre mot', () => {
    expect(casesDeLaDefinition(derniereDefinitionSql('client_du_dossier'))).toEqual(CASES_DES_DROITS)
  })

  it('la confrontation mord : une case échangée, un terme de plus, une condition retirée se voient', () => {
    const vraie = derniereDefinitionSql('client_du_dossier')
    expect(casesDeLaDefinition(vraie.replace('then m.droit_ventes', 'then m.droit_banque'))).not.toEqual(CASES_DES_DROITS)
    expect(() => casesDeLaDefinition(vraie.replace('and m.user_id = auth.uid()', ''))).toThrow(/appelant/)
    const ouverte = (nom: string) => nom === 'gere_les_ventes'
      ? derniereDefinitionSql(nom).replace("'ventes')", "'ventes') or public.client_du_dossier(p_dossier_id, 'membre')")
      : derniereDefinitionSql(nom)
    expect(droitsDeLaDefinition(ouverte)).not.toEqual(DROITS_DU_DOSSIER)
  })

  // LE MOT « CAISSE » (la migration `caisse_du_client`, étape C10) : préparée, elle n'est pas le schéma ; le faux la suit le
  // jour où elle entre dans l'export. Ses deux états, et le second confronté dès aujourd'hui au texte préparé — la DERNIÈRE
  // définition de chaque fonction, l'export et les migrations préparées dans l'ordre de leurs noms.
  it('le mot « caisse » : le faux suit l’export, et son état du jour de l’application est celui du texte préparé', () => {
    const exportee = fichiersDuSchema().some((f) => /\/\d{14}_caisse_du_client\.sql$/.test(f.chemin))
    const preparee = fichiersPrepares().some((f) => /\/\d{14}_caisse_du_client\.sql$/.test(f.chemin))
    expect(exportee !== preparee, 'la migration caisse_du_client, préparée OU dans l’export').toBe(true)
    expect(CAISSE_DU_CLIENT_EXPORTEE).toBe(exportee)
    expect(casesDesDroitsSelon(false, false, false, false)).toEqual({ membre: true, ventes: 'droit_ventes', banque: 'droit_banque' })
    expect(Object.keys(droitsDuDossierSelon(false, false, false, false))).toEqual(['cabinet', 'membre', 'ventes', 'banque'])
    // Le mot « comptes » (la migration `situations_publiees`, étape C4a, en production) : ses deux états, le second confronté au
    // texte préparé avec celui de la caisse — la dernière définition est la sienne.
    expect(Object.keys(droitsDuDossierSelon(true, false, false, false))).toEqual(['cabinet', 'membre', 'ventes', 'banque', 'caisse'])
    expect(casesDesDroitsSelon(true, true, false, false)).toMatchObject({ caisse: 'droit_caisse', comptes: 'droit_comptes' })
    const situationsExportee = fichiersDuSchema().some((f) => /\/\d{14}_situations_publiees\.sql$/.test(f.chemin))
    const situationsPreparee = fichiersPrepares().some((f) => /\/\d{14}_situations_publiees\.sql$/.test(f.chemin))
    expect(situationsExportee !== situationsPreparee, 'la migration situations_publiees, préparée OU dans l’export').toBe(true)
    expect(SITUATIONS_PUBLIEES_EXPORTEE).toBe(situationsExportee)
    // Dans l'ordre où elles s'appliquent : l'export, puis les préparées — jamais par le nom : `situations_publiees`, entrée
    // dans l'export sous 20261107164102, précède B1, préparée sous un nom plus ancien (20261107140000).
    // B6a (`case_dossier_de_l_acces`, rangée dans l'export sous 296) ajoute le mot « dossier » : le faux le porte depuis
    // (`CASE_DOSSIER_EXPORTEE`, qui suit l'export), et son état d'avant se confronte au texte d'avant B6a — celui de B1 —, la
    // clé en plus et rien d'autre.
    const estB6a = (chemin: string) => /\/\d{14}_case_dossier_de_l_acces\.sql$/.test(chemin)
    expect(fichiersDuSchema().some((f) => estB6a(f.chemin)) !== fichiersPrepares().some((f) => estB6a(f.chemin)),
      'la migration case_dossier_de_l_acces, préparée OU dans l’export').toBe(true)
    expect(CASE_DOSSIER_EXPORTEE).toBe(fichiersDuSchema().some((f) => estB6a(f.chemin)))
    const tous = [...fichiersDuSchema(), ...fichiersPrepares()]
    // La lecture de `derniereDefinitionSql`, capitales comprises, sur l'export puis les préparées.
    const derniere = (fonction: string) => definitionsSql(fonction, tous).at(-1)!.definition
    const avantB6a = (fonction: string) => definitionsSql(fonction, tous.filter((f) => !estB6a(f.chemin))).at(-1)!.definition
    expect(Object.keys(droitsDeLaDefinition(derniere)).filter((k) => !(k in droitsDuDossierSelon(true, true, true, false))))
      .toEqual(['dossier'])
    expect(droitsDeLaDefinition(derniere)).toEqual(droitsDuDossierSelon(true, true, true, true))
    expect(casesDeLaDefinition(derniere('client_du_dossier'))).toEqual(casesDesDroitsSelon(true, true, true, true))
    expect(droitsDeLaDefinition(avantB6a)).toEqual(droitsDuDossierSelon(true, true, true, false))
    expect(casesDeLaDefinition(avantB6a('client_du_dossier'))).toEqual(casesDesDroitsSelon(true, true, true, false))
    // Et la confrontation mord sur ce texte-là aussi : la case de « Caisse » lue dans celle de « Ventes », celle de « Dossier »
    // dans celle de « Documents ».
    expect(casesDeLaDefinition(derniere('client_du_dossier').replace('then m.droit_caisse', 'then m.droit_ventes')))
      .not.toEqual(casesDesDroitsSelon(true, true, true, true))
    expect(casesDeLaDefinition(derniere('client_du_dossier').replace('then m.droit_dossier', 'then m.droit_documents')))
      .not.toEqual(casesDesDroitsSelon(true, true, true, true))
  })
})
