import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { definitionsSql, fichiersDuSchema } from '../test/schema'
import { DELAI_AVANT_ABANDON_MS, ETATS_ACTIFS } from './transmissionsFactures'

// UNE TRANSMISSION D'UN DOSSIER QUE L'APPELANT NE GÈRE PAS SE DIT INTROUVABLE, ET NE SE VERROUILLE PAS (ODA-Q1 (A), 01/12/2026,
// sur la recommandation, en autonomie). La migration `transmission_d_ailleurs_introuvable` (appliquée par l'outil le 01/12/2026
// sur ODA-migration (A) : en production depuis le 01/12/2026, 277, rangée dans l'export sous sa version `20261201152235`, texte
// inchangé ; son retour reste dans supabase/preparees/retour/) remplace `abandonner_transmission` par son corps
// de production (`ventes_du_client`), à la seule recherche près : elle juge le droit (`gere_les_ventes`, sur le dossier de la
// transmission) dans la même requête, et le refus d'accès qui la suivait disparaît. Ce test confronte son texte au corps que
// l'export porte avant elle, et ce que le module redit (le quart d'heure, l'état « envoi ») au corps qu'elle pose ; les essais
// (objetsDAilleurs.sql, abandonTransmission.sql 2 et 3, ventesClient.sql 33 et 34) la jouent sur une réplique, au marqueur
// `ODA-Q1` du corps, et l'épreuve des deux sessions (HISTORIQUE.md, 01/12/2026) le verrou. Aucun drapeau : aucun module ne
// redit ces deux refus, la fenêtre de transmission montre le message de la base tel quel.

const md5 = (texte: string) => createHash('md5').update(texte, 'utf8').digest('hex')
const NOM = /^\d{14}_transmission_d_ailleurs_introuvable\.sql$/
const RETOUR_NOM = /^\d{14}_retour_transmission_d_ailleurs_introuvable\.sql$/
const FONCTION = 'abandonner_transmission'
/** Le corps de production d'avant la migration : celui de `ventes_du_client` (10/10/2026). */
const PRODUCTION = 'ef3d14aea99a07be17c6c8535ff52e3b'
/** Le corps qu'elle pose. */
const POSE = '490a58e297560205a2167cac30343c1e'

function trouves(motif: RegExp, dossiers: readonly string[]): string[] {
  return dossiers.flatMap((d) => {
    const chemin = resolve(process.cwd(), d)
    return existsSync(chemin) ? readdirSync(chemin).filter((n) => motif.test(n)).map((n) => `${d}/${n}`) : []
  })
}
const OU = trouves(NOM, ['supabase/preparees', 'supabase/schema'])
const MIGRATION = OU.length === 1 ? readFileSync(resolve(process.cwd(), OU[0]), 'utf8') : ''
const RETOURS = trouves(RETOUR_NOM, ['supabase/preparees/retour'])
const RETOUR = RETOURS.length === 1 ? readFileSync(resolve(process.cwd(), RETOURS[0]), 'utf8') : ''
const essai = (nom: string) => readFileSync(resolve(process.cwd(), `supabase/essais/${nom}.sql`), 'utf8')

/** Le corps tel que la base le garde (`prosrc`) : ce qui suit le délimiteur ouvrant, les retours chariot écartés. */
function corpsDe(definition: string): string {
  const ouverture = /\$(\w*)\$/.exec(definition)!
  return definition.slice(ouverture.index + ouverture[0].length).replace(/\r\n/g, '\n')
}
const unique = (texte: string) => {
  const d = definitionsSql(FONCTION, [{ chemin: 'x', texte }])
  expect(d).toHaveLength(1)
  return d[0].definition
}
/** Les fichiers de l'export AVANT cette migration (rangée, elle en est exclue). */
const exportAvant = () => fichiersDuSchema().filter((f) => !NOM.test(f.chemin.replace(/^.*\//, '')))
/** La dernière définition de l'export avant elle : celle qu'elle remplace. */
const enProduction = () => {
  const d = definitionsSql(FONCTION, exportAvant())
  return d[d.length - 1].definition
}
const sansCommentaires = (c: string) => c.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n')
const garde = (texte: string, etiquette: string) => new RegExp(`do \\$${etiquette}\\$([\\s\\S]*?)\\$${etiquette}\\$`).exec(texte)?.[1] ?? ''
const COMMENTAIRE = /comment on function public\.abandonner_transmission\(uuid\) is\n {2}'(?:[^']|'')*';/

// La recherche d'hier, puis le refus d'accès qui la suivait ; et celle de la migration, qui juge le même droit.
const RECHERCHE_D_HIER = `  select * into v_transmission from public.transmissions_factures t where t.id = p_transmission_id for update;
  if not found then
    raise exception 'Transmission introuvable.' using errcode = 'P0002';
  end if;
  if not public.gere_les_ventes(v_transmission.dossier_id) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
`
const RECHERCHE = `  select * into v_transmission from public.transmissions_factures t
   where t.id = p_transmission_id and public.gere_les_ventes(t.dossier_id)
   for update;
  if not found then
    raise exception 'Transmission introuvable.' using errcode = 'P0002';
  end if;
`

describe('la migration en production (277, par l’outil, le 01/12/2026)', () => {
  it('vit dans l’export, hors des préparées, sous sa version et l’empreinte de sa ligne d’historique', () => {
    expect(OU).toEqual(['supabase/schema/20261201152235_transmission_d_ailleurs_introuvable.sql'])
    // L'historique garde le texte sans son saut de ligne final : son empreinte relevée en production par la session.
    expect(MIGRATION.endsWith(';\n')).toBe(true)
    expect(md5(MIGRATION.slice(0, -1))).toBe('b68e3c43ab1dbbac76e4e1cbf4b93f9b')
    // Le corps que la production porte depuis, relevé par la session (retours chariot écartés) : celui qu'elle pose.
    expect(md5(corpsDe(unique(MIGRATION)))).toBe(POSE)
  })
})

describe('la migration, à un seul endroit, et son retour à côté', () => {
  it('préparée, ou rangée sous sa version le jour de son application ; par l’outil (aucun mot de retrait) ; sans barre oblique inverse ni retour chariot', () => {
    expect(OU).toHaveLength(1)
    expect(RETOURS).toHaveLength(1)
    for (const texte of [MIGRATION, RETOUR]) {
      // PAR L'OUTIL : `apply_migration` attend une confirmation sur un texte qui porte une suppression, même en commentaire.
      expect(texte).not.toMatch(/\b(delete|drop|truncate)\b/i)
      expect(texte).toContain('PAR L\'OUTIL')
      expect(texte).not.toMatch(/[\\\r]/)
      // Elle ne remplace que cette fonction, et ne crée ni ne change rien d'autre (hors des commentaires, qui en parlent).
      const instructions = sansCommentaires(texte)
      expect([...instructions.matchAll(/\bcreate\b/gi)]).toHaveLength(1)
      expect(instructions).toMatch(/create or replace function public\.abandonner_transmission\(p_transmission_id uuid\)/i)
      expect(instructions).not.toMatch(/\b(grant|revoke|alter|policy|table)\b/i)
    }
  })
})

describe('le corps : celui de production, à la seule recherche près (rien d’autre ne change)', () => {
  it('la garde de tête nomme le corps de production et refuse le sien ; la garde de fin vérifie celui qu’elle pose', () => {
    const avant = enProduction()
    const apres = unique(MIGRATION)
    expect(md5(corpsDe(avant))).toBe(PRODUCTION)
    expect(md5(corpsDe(apres))).toBe(POSE)
    expect(garde(MIGRATION, 'garde')).toContain(`'${PRODUCTION}'`)
    expect(garde(MIGRATION, 'garde')).toContain(`= '${POSE}'`)
    expect(garde(MIGRATION, 'fin')).toContain(`'${POSE}'`)
  })

  it('hors de la recherche et de son commentaire, l’octet d’hier : la signature, la sécurité, le chemin, l’état, le quart d’heure, le détail, le retour', () => {
    const avant = enProduction()
    const apres = unique(MIGRATION)
    expect(avant.split(RECHERCHE_D_HIER)).toHaveLength(2)
    expect(sansCommentaires(apres)).toBe(avant.replace(RECHERCHE_D_HIER, RECHERCHE))
    // Le seul commentaire du corps : celui de la recherche, qui porte le marqueur que les essais lisent.
    const commentaires = corpsDe(apres).split('\n').filter((l) => l.trim().startsWith('--'))
    expect(commentaires.length).toBeGreaterThan(0)
    expect(commentaires[0]).toMatch(/^ {2}-- ODA-Q1 : /)
    expect(corpsDe(apres).indexOf(commentaires[commentaires.length - 1])).toBeLessThan(corpsDe(apres).indexOf(RECHERCHE))
    expect(corpsDe(avant)).not.toContain('ODA-Q1')
  })

  it('le droit jugé dans la recherche est celui d’hier, sur le dossier de la transmission ; un objet d’ailleurs répond comme un inexistant, sans verrou', () => {
    const corps = corpsDe(unique(MIGRATION))
    // Le même prédicat que le refus d'hier, sur la ligne cherchée (son dossier) au lieu de la ligne lue.
    expect(RECHERCHE_D_HIER).toContain('public.gere_les_ventes(v_transmission.dossier_id)')
    expect(RECHERCHE).toContain('and public.gere_les_ventes(t.dossier_id)')
    // Une seule réponse avant l'état : « Transmission introuvable. » (P0002), celle d'un identifiant qu'aucune ligne ne porte.
    const avantLEtat = corps.slice(0, corps.indexOf('if v_transmission.etat <> \'envoi\' then'))
    expect([...avantLEtat.matchAll(/raise exception '([^']*)' using errcode = '(\w+)'/g)].map((m) => `${m[2]} ${m[1]}`))
      .toEqual(['P0002 Transmission introuvable.'])
    expect(corps).not.toContain('Accès refusé')
    // Un seul verrou, celui de la requête qui porte le droit : aucune instruction ne verrouille la ligne avant ce jugement.
    expect([...corps.matchAll(/\bfor\s+(update|no key update|share|key share)\b/gi)]).toHaveLength(1)
    const requete = corps.slice(corps.indexOf('select * into v_transmission'), corps.indexOf('for update'))
    expect(requete).toContain('public.gere_les_ventes(t.dossier_id)')
    expect(requete).not.toContain(';')
    expect(corps.indexOf('select * into v_transmission')).toBeLessThan(corps.indexOf('update public.transmissions_factures'))
  })

  it('le module redit ce que la base garde, inchangé : le quart d’heure et l’état « envoi »', () => {
    const corps = corpsDe(unique(MIGRATION))
    expect(corps).toContain(`if v_transmission.cree_le > now() - interval '${DELAI_AVANT_ABANDON_MS / 60_000} minutes' then`)
    expect(corps).toContain('if v_transmission.etat <> \'envoi\' then')
    expect(ETATS_ACTIFS).toContain('envoi')
  })

  it('le commentaire de la fonction dit la règle et qui abandonne ; la garde de fin le relit', () => {
    const commentaire = COMMENTAIRE.exec(MIGRATION)?.[0] ?? ''
    expect(commentaire).toContain('(le cabinet, ou un accès « Ventes » de ce dossier)')
    expect(commentaire).toContain('se dit introuvable (P0002)')
    expect(commentaire).toMatch(/\(ODA-Q1\)\.';$/)
    expect(garde(MIGRATION, 'fin')).toContain('like \'%(ODA-Q1).\'')
  })

  it('le retour rend le corps et le commentaire de production à l’octet ; ses gardes, l’inverse de celles de la migration', () => {
    const rendu = unique(RETOUR)
    expect(rendu).toBe(enProduction())
    expect(md5(corpsDe(rendu))).toBe(PRODUCTION)
    const hier = exportAvant().map((f) => COMMENTAIRE.exec(f.texte)?.[0]).filter(Boolean)
    expect(COMMENTAIRE.exec(RETOUR)?.[0]).toBe(hier[hier.length - 1])
    expect(garde(RETOUR, 'garde')).toContain(`'${POSE}'`)
    expect(garde(RETOUR, 'fin')).toContain(`'${PRODUCTION}'`)
  })
})

describe('l’écran ne change pas, aucun drapeau ; les essais suivent la règle que la base porte', () => {
  it('aucun module ne redit les refus de l’abandon : la fenêtre de transmission montre le message de la base', () => {
    const fenetre = readFileSync(resolve(process.cwd(), 'src/pages/dossier/TransmissionFactureModal.tsx'), 'utf8')
    const appel = fenetre.slice(fenetre.indexOf('supabase.rpc(\'abandonner_transmission\''))
    expect(appel.slice(0, 400)).toMatch(/if \(error\) setErreur\(messageErreur\(error, /)
    const lib = resolve(process.cwd(), 'src/lib')
    const redisent = readdirSync(lib).filter((n) => /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n))
      .filter((n) => readFileSync(`${lib}/${n}`, 'utf8').includes('Transmission introuvable'))
    expect(redisent).toEqual([])
  })

  it('les trois essais lisent le marqueur du corps : la faute connue tombe, les contrôles 2, 3, 33 et 34 suivent la règle', () => {
    const marqueur = /p\.prosrc like '%ODA-Q1%' from pg_proc p\s+where p\.oid = to_regprocedure\('public\.abandonner_transmission\(uuid\)'\)/
    const oda = essai('objetsDAilleurs')
    expect(oda).toMatch(marqueur)
    expect(oda).toMatch(/insert into oda_fautes_connues\s+select 'abandonner_transmission', 'p_transmission_id',[\s\S]*?where not coalesce\(/)
    for (const nom of ['abandonTransmission', 'ventesClient']) {
      const texte = essai(nom)
      expect(texte, nom).toMatch(marqueur)
      expect(texte, nom).toContain('oda constant boolean')
      expect([...texte.matchAll(/case when oda then 'P0002' else '42501' end/g)], nom).toHaveLength(2)
      expect([...texte.matchAll(/case when oda then 'Transmission introuvable\.' else 'Accès refusé à ce dossier\.' end/g)], nom).toHaveLength(2)
    }
    // Le contrôle 0c de ventesClient.sql lit les deux formes du contrôle par `gere_les_ventes` : sa liste ne change pas.
    expect(essai('ventesClient')).toContain('p.prosrc ~ \'(if not|and) public\\.gere_les_ventes\\(\'')
    // Le marqueur n'est dans le corps qu'avec la migration : le corps de production ne le porte pas.
    expect(corpsDe(enProduction())).not.toContain('ODA-Q1')
    expect(corpsDe(unique(MIGRATION))).toContain('ODA-Q1')
  })
})
