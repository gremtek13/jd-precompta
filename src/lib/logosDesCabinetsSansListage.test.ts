import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fichiersDuSchema, fichiersPrepares } from '../test/schema'
import { policiesDuSchema, vautPour, type ReleveDesPolicies } from '../test/policiesDuSchema'

// LE SEAU PUBLIC DES LOGOS NE SE LISTE PLUS QUE PAR SON CABINET (NEUF-Q1 (A), la relecture adverse du premier jour d'un
// cabinet neuf, 02/12/2026). Sous la lecture d'hier (`cabinet_logos_lecture_publique`, sans clause TO, au seul prédicat du
// seau), tout rôle, sans session, LISTE le seau `cabinet-logos` — les identifiants de tous les cabinets. La migration
// `logos_des_cabinets_sans_listage` la remplace par une lecture `to authenticated` au cabinet du logo (`admin_du_cabinet`),
// la forme du chemin jugée d'abord ; l'adresse publique sert toujours l'image, ce que la RLS ne voit pas. Ce garde de source
// confronte au même texte la migration, son retour, les essais qui la jugent (cabinetNeuf.sql, les blocs SM et LG de
// rls.sql) et le banc des préparées ; et il garde ce qui fonde la décision : aucun écran ne liste ni ne télécharge un logo
// par l'API. Il vaut avant comme après la mise en production : la migration se cherche dans supabase/preparees ou dans
// l'export. Récit : HISTORIQUE.md, « 02/12/2026 — NEUF-Q1 (A) : LE SEAU DES LOGOS NE SE LISTE PLUS (PRÉPARÉE, PAS
// APPLIQUÉE) ».

const RACINE = new URL('../../', import.meta.url).pathname
const lire = (chemin: string) => readFileSync(`${RACINE}${chemin}`, 'utf8')
const NOM = 'logos_des_cabinets_sans_listage'

/** Le fichier `<version>_<nom>.sql` d'un dossier, s'il y est (un seul). */
function fichierDe(dossier: string, nom: string): string | null {
  const trouves = readdirSync(`${RACINE}${dossier}`).filter((n) => new RegExp(`^\\d{14}_${nom}\\.sql$`).test(n))
  expect(trouves.length, `${dossier} : ${nom}`).toBeLessThanOrEqual(1)
  return trouves.length === 1 ? `${dossier}/${trouves[0]}` : null
}

const RANGEE = fichierDe('supabase/schema', NOM)
const MIGRATION = RANGEE ?? fichierDe('supabase/preparees', NOM)
const RETOUR = fichierDe('supabase/preparees/retour', `retour_${NOM}`)

// La production d'avant : l'export sans la migration (elle n'y est pas tant qu'elle est préparée).
const AVANT = () => policiesDuSchema(fichiersDuSchema().filter((f) => f.chemin !== RANGEE))
// Après elle : l'export et la migration, puis toute la base de demain (l'export et toutes les préparées).
const APRES = () => policiesDuSchema([...fichiersDuSchema().filter((f) => f.chemin !== RANGEE), { chemin: MIGRATION!, texte: lire(MIGRATION!) }])
const DEMAIN = () => policiesDuSchema([...fichiersDuSchema(), ...fichiersPrepares()])

/** Les policies permissives de storage.objects qui ouvrent la lecture du seau des logos : celles dont le prédicat ne
 *  commence pas par le seau d'un AUTRE seau (une policy qui ne nomme aucun seau les atteint tous). */
function lecteursDuSeau(releve: ReleveDesPolicies): string[] {
  return [...releve.policies.values()]
    .filter((p) => p.table === 'storage.objects' && p.permissive && vautPour(p, 'select'))
    .filter((p) => {
      const seau = /^\(*\s*bucket_id\s*=\s*'([^']+)'/.exec(p.using ?? '')?.[1]
      return seau === undefined || seau === 'cabinet-logos'
    })
    .map((p) => p.nom)
    .sort()
}

/** La constante `nom constant text := '…';` d'un texte (la première), doublements de l'apostrophe compris. */
function constante(texte: string, nom: string): string | undefined {
  return new RegExp(String.raw`\b${nom} constant text := ('(?:[^']|'')*');`).exec(texte)?.[1]
}

describe('la migration logos_des_cabinets_sans_listage (NEUF-Q1 (A))', () => {
  it('se trouve, préparée ou rangée, avec son retour', () => {
    expect(MIGRATION).not.toBeNull()
    expect(RETOUR).not.toBeNull()
  })

  it('avant elle, la lecture publique d’hier est la seule qui atteigne le seau : sans clause TO, au seul prédicat du seau', () => {
    const avant = AVANT()
    expect(lecteursDuSeau(avant)).toEqual(['cabinet_logos_lecture_publique'])
    const p = avant.policies.get('storage.objects.cabinet_logos_lecture_publique')!
    expect([p.permissive, p.commande, p.roles, p.using, p.withCheck]).toEqual([true, 'select', ['public'], "bucket_id = 'cabinet-logos'", null])
  })

  it('après elle, la lecture du cabinet seule : permissive, à authenticated, la forme du chemin jugée avant admin_du_cabinet', () => {
    for (const [etat, releve] of [['l’export et la migration', APRES()], ['la base de demain (toutes les préparées)', DEMAIN()]] as const) {
      expect(lecteursDuSeau(releve), etat).toEqual(['cabinet_logos_lecture_du_cabinet'])
      const p = releve.policies.get('storage.objects.cabinet_logos_lecture_du_cabinet')!
      expect([p.permissive, p.commande, p.roles, p.withCheck], etat).toEqual([true, 'select', ['authenticated'], null])
      expect((p.using ?? '').replace(/\bpublic\./g, ''), etat).toBe(
        "bucket_id = 'cabinet-logos' and case when name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'"
        + ' then admin_du_cabinet(((storage.foldername(name))[1])::uuid) else false end')
      expect(releve.policies.has('storage.objects.cabinet_logos_lecture_publique'), etat).toBe(false)
    }
  })

  it('elle ne touche ni le dépôt ni le retrait du chef, ni aucune autre policy', () => {
    const avant = AVANT().policies
    const apres = APRES().policies
    const autres = (m: Map<string, unknown>) => [...m.keys()].filter((k) => !/\.cabinet_logos_lecture_(publique|du_cabinet)$/.test(k)).sort()
    expect(autres(apres)).toEqual(autres(avant))
    for (const cle of autres(avant)) {
      const { chemin: _a, ...hier } = avant.get(cle)!
      const { chemin: _b, ...demain } = apres.get(cle)!
      expect(demain, cle).toEqual(hier)
    }
  })

  it('son retour rend la lecture d’hier, mot pour mot, et retire la lecture du cabinet', () => {
    const fichiers = [...fichiersDuSchema().filter((f) => f.chemin !== RANGEE), { chemin: MIGRATION!, texte: lire(MIGRATION!) },
      { chemin: RETOUR!, texte: lire(RETOUR!) }]
    const rendue = policiesDuSchema(fichiers).policies
    const hier = AVANT().policies.get('storage.objects.cabinet_logos_lecture_publique')!
    const p = rendue.get('storage.objects.cabinet_logos_lecture_publique')!
    expect([p.permissive, p.commande, p.roles, p.using, p.withCheck]).toEqual([hier.permissive, hier.commande, hier.roles, hier.using, hier.withCheck])
    expect(rendue.has('storage.objects.cabinet_logos_lecture_du_cabinet')).toBe(false)
  })

  it('la voie : la migration et son retour retirent une policy, ils se collent, et le disent ; aucune barre oblique inverse', () => {
    const migration = lire(MIGRATION!)
    const retour = lire(RETOUR!)
    expect(migration).toMatch(/À COLLER dans\s+(--\s+)?l'éditeur SQL/)
    expect(migration).toMatch(/^drop policy cabinet_logos_lecture_publique on storage\.objects;$/im)
    expect(retour).toMatch(/Il se COLLE dans l'éditeur SQL/)
    expect(retour).toMatch(/^drop policy cabinet_logos_lecture_du_cabinet on storage\.objects;$/im)
    expect(retour).toMatch(/ÉLARGISSEMENT/)
    // Les outils MCP décodent les échappements, et un texte collé depuis un téléphone ne doit rien porter qui se réécrive.
    for (const [chemin, texte] of [[MIGRATION!, migration], [RETOUR!, retour]]) expect(texte, chemin).not.toMatch(/[\r\\]/)
  })

  it('sa garde de tête refuse un logo déjà déposé sous un chemin d’une autre forme, au motif même de la lecture', () => {
    const migration = lire(MIGRATION!)
    const tete = migration.slice(0, migration.indexOf('$garde$;'))
    const motif = /name ~ '([^']+)'/.exec(migration.slice(migration.search(/create policy cabinet_logos_lecture_du_cabinet/i)))?.[1]
    expect(motif).toBe('^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/')
    expect(tete).toContain(`where o.bucket_id = 'cabinet-logos' and o.name !~ '${motif}';`)
    expect(tete).toMatch(/if v_hors_forme > 0 then\s+raise exception 'NEUF-Q1 : % logo\(s\)/)
  })

  it('le texte de la lecture du cabinet est le même dans la garde de fin, le retour, et les blocs SM et LG de rls.sql', () => {
    const garde = lire(MIGRATION!).slice(lire(MIGRATION!).indexOf('do $fin$'))
    const tete = lire(RETOUR!).slice(0, lire(RETOUR!).indexOf('$garde$;'))
    const rls = lire('supabase/essais/rls.sql')
    const sm = rls.slice(rls.indexOf('do $sm$'), rls.indexOf('end $sm$;'))
    const lg = rls.slice(rls.indexOf('do $lg$'), rls.indexOf('end $lg$;'))
    const attendu = constante(garde, 'v_lecture')
    expect(attendu).toContain('public.admin_du_cabinet')
    expect(constante(tete, 'v_lecture')).toBe(attendu)
    expect(constante(sm, 'lecture_du_cabinet')).toBe(attendu)
    expect(constante(lg, 'lecture_du_cabinet')).toBe(attendu)
  })

  it('les essais la jugent dans ses deux états, et le banc des préparées la porte', () => {
    const rls = lire('supabase/essais/rls.sql')
    const lg = rls.slice(rls.indexOf('do $lg$'), rls.indexOf('end $lg$;'))
    expect(lg).toContain('EN ATTENTE de la migration logos_des_cabinets_sans_listage')
    for (const m of ['M-LG1', 'M-LG2', 'M-LG3', 'M-LG4']) expect(lg, m).toContain(`'${m} —`)
    expect(rls).toContain('S1bis. le seau des logos se liste encore sans session : EN ATTENTE de la migration logos_des_cabinets_sans_listage')
    const neuf = lire('supabase/essais/cabinetNeuf.sql')
    expect(neuf).toContain("p.polname = 'cabinet_logos_lecture_du_cabinet'")
    expect(neuf).toContain("when 'M5' then execute $f$create policy cn_mutation_logos on storage.objects")
    const tableau = JSON.parse(lire('outils/preparees/tableau.json')) as { preparees: { fichier: string; retour: string; essais: string[] }[] }
    const ligne = tableau.preparees.find((p) => p.fichier.endsWith(`_${NOM}.sql`))
    if (RANGEE === null) {
      expect(ligne?.retour).toBe(RETOUR!.split('/').pop())
      expect(ligne?.essais).toContain('cabinetNeuf')
    }
  })
})

// CE QUI FONDE LA DÉCISION : l'application ne lit un logo que par son adresse publique. Un appel du stockage au seau
// `cabinet-logos` depuis le navigateur n'est que `getPublicUrl` ou `upload` (le dépôt du chef ; le retrait passe par
// `retirerFichiers`, qui rend ses lignes sous la session du chef, de son cabinet) ; les Edge Functions n'y entrent que
// par `delete-cabinet`, sous la clé secrète, hors de la RLS. Une lecture de plus (`list`, `download`, une adresse signée)
// remettrait la question : le client, ni personne hors du cabinet du logo, ne lit plus le seau par l'API.
const METHODES_ADMISES = new Set(['getPublicUrl', 'upload'])

function sources(dossier: string): string[] {
  if (!existsSync(`${RACINE}${dossier}`)) return []
  return (readdirSync(`${RACINE}${dossier}`, { recursive: true }) as string[])
    .map((n) => `${dossier}/${n}`)
    .filter((c) => /\.(ts|tsx)$/.test(c) && !/\.test\.tsx?$/.test(c) && statSync(`${RACINE}${c}`).isFile())
}

describe('l’application ne lit un logo de cabinet que par son adresse publique', () => {
  it('chaque appel au seau cabinet-logos depuis le navigateur est getPublicUrl ou upload', () => {
    const appels: string[] = []
    for (const chemin of sources('src')) {
      const texte = lire(chemin)
      for (const m of texte.matchAll(/\.from\(\s*['"`]cabinet-logos['"`]\s*\)\s*\.\s*(\w+)/g)) appels.push(`${chemin}:${m[1]}`)
      expect(texte, chemin).not.toMatch(/\.from\(\s*['"`]cabinet-logos['"`]\s*\)\s*(?!\.\s*\w)/)
    }
    // Relevés le 02/12/2026 : branding.ts (getPublicUrl), CabinetBrandingPage.tsx (getPublicUrl, upload).
    expect(appels.length).toBeGreaterThanOrEqual(3)
    expect(appels.filter((a) => !METHODES_ADMISES.has(a.split(':').pop()!))).toEqual([])
  })

  it('aucune Edge Function n’entre dans le seau, hors de delete-cabinet sous la clé secrète', () => {
    const qui = sources('supabase/functions').filter((c) => /cabinet-logos/.test(lire(c)))
    expect(qui).toEqual(['supabase/functions/delete-cabinet/index.ts'])
  })
})
