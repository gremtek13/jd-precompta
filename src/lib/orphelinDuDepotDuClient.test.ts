import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { definitionsSql, fichiersDuSchema, fichiersPrepares } from '../test/schema'
import { cheminDuDepot } from './depotDesHonoraires'
import { slugify } from './format'
import { cheminDuDepotDuClient } from './orphelinDuDepot'
import { cheminDuProcesVerbal } from './procesVerbalDAffectation'

// LE CLIENT RETIRE LE FICHIER QU'IL VIENT DE DÉPOSER, QUAND AUCUNE LIGNE NE LE DÉSIGNE (DEPOT-CLIENT-Q1 (A), tranchée par le
// cabinet le 01/12/2026 ; la migration `orphelin_du_depot_du_client`, qui élargit un droit du client, collée par le cabinet le
// même jour sur DEPOT-CLIENT-migration (A) : en production depuis le 01/12/2026, 276, rangée dans l'export sous sa version
// `20261201143000`, texte inchangé). Ce test confronte son texte à ce qui l'entoure, sans base :
//   - elle vit dans l'export, une seule fois, sous la version et l'empreinte que la ligne d'historique de la production porte ;
//   - la FORME que sa policy ouvre au retrait est celle que le dépôt du client compose (`cheminDuDepotDuClient`, lib/depot.ts),
//     pour tout nom de fichier, et aucune autre forme de chemin de l'application ne s'y range par erreur ;
//   - le prédicat que sa garde de fin attend, tel que le catalogue le rend, est celui que son retour, le bloc PF et le bloc OD de
//     rls.sql attendent, au caractère près ;
//   - l'empreinte du corps de `fichier_designe` que son retour exige est celle du corps qu'elle pose ;
//   - l'essai (supabase/essais/depotOrphelinDuClient.sql) mute des fragments que portent la policy rendue et la fonction ;
//   - sa voie : à coller (le mot de la commande de la policy), ni barre oblique inverse ni retour chariot.
// La preuve en base est l'essai, sur une réplique, et le bloc OD de rls.sql. Récit : HISTORIQUE.md, « 01/12/2026 —
// DEPOT-CLIENT-Q1 ».

const md5 = (texte: string) => createHash('md5').update(texte, 'utf8').digest('hex')
const RACINE = new URL('../../', import.meta.url).pathname
const lire = (chemin: string) => readFileSync(`${RACINE}${chemin}`, 'utf8')
const NOM = 'orphelin_du_depot_du_client'

function laMigration(): { chemin: string; texte: string } {
  const motif = new RegExp(`/\\d{14}_${NOM}\\.sql$`)
  const trouvees = [...fichiersPrepares(), ...fichiersDuSchema()].filter((f) => motif.test(f.chemin))
  expect(trouvees.map((f) => f.chemin), `la migration ${NOM}, préparée OU dans l’export`).toHaveLength(1)
  return trouvees[0]
}
const RETOUR = () => lire(`supabase/preparees/retour/20261201143100_retour_${NOM}.sql`)
const ESSAI = () => lire('supabase/essais/depotOrphelinDuClient.sql')
const RLS = () => lire('supabase/essais/rls.sql')

/** Le texte d'une constante SQL déclarée `nom constant text := '…'`, ses apostrophes rendues simples. */
function constante(texte: string, nom: string): string[] {
  return [...texte.matchAll(new RegExp(`${nom} constant text := '((?:[^']|'')*)';`, 'g'))].map((m) => m[1].replace(/''/g, "'"))
}

/** L'expression régulière que la policy applique au nom de l'objet, telle que la migration l'écrit (son texte). */
function texteDeLaForme(): string {
  const texte = laMigration().texte
  const debut = texte.search(/create\s+policy\s+pieces_storage_orphelin_du_deposant\b/i)
  expect(debut, 'la policy du déposant, posée par la migration').toBeGreaterThan(0)
  const m = /when name ~ '([^']+)'/.exec(texte.slice(debut))
  expect(m, 'la forme du chemin, jugée dans le case de la policy').not.toBeNull()
  // Une expression de PostgreSQL de cette forme (classes, bornes, ancres) se lit à l'identique en JavaScript, sensible à la casse
  // comme `~`.
  expect(m![1]).toMatch(/^[\]^[0-9a-zA-Z{},._/$*-]+$/)
  return m![1]
}
const formeDeLaPolicy = () => new RegExp(texteDeLaForme())

const DOSSIER = 'de90a000-0000-4000-8000-0000000000a1'

describe('la migration en production (276, collée le 01/12/2026)', () => {
  it('vit dans l’export, hors des préparées, sous sa version et l’empreinte de sa ligne d’historique', () => {
    const { chemin, texte } = laMigration()
    expect(chemin.endsWith(`supabase/schema/20261201143000_${NOM}.sql`), chemin).toBe(true)
    expect(fichiersPrepares().filter((f) => f.chemin.includes(NOM))).toEqual([])
    // L'historique garde le texte sans son saut de ligne final : son empreinte relevée en production par la session.
    expect(texte.endsWith(';\n')).toBe(true)
    expect(md5(texte.slice(0, -1))).toBe('46c486527eadd227f74d7e836e22f338')
  })
})

describe('la forme que la policy du déposant ouvre au retrait', () => {
  const forme = formeDeLaPolicy()

  // Depuis PATIENT-Q2 (A), la clé ne porte plus le nom du fichier (lib/cleDuFichier.ts) : `<horodatage>-<aléatoire>.<extension>`,
  // qui entre dans la forme de la policy sans la changer.
  it('est celle que le dépôt du client compose, pour tout type que le seau admet, sans le nom du fichier', () => {
    for (const horodatage of [Date.now(), 1764600000000, 9999999999999]) {
      for (const type of ['application/pdf', 'image/jpeg', 'image/png', 'text/csv']) {
        const chemin = cheminDuDepotDuClient(DOSSIER, horodatage, type)
        expect(forme.test(chemin), chemin).toBe(true)
        expect(chemin).toMatch(new RegExp(`^${DOSSIER}/${horodatage}-[0-9a-f]{32}\\.(pdf|jpg|png|csv)$`))
      }
    }
  })

  it('n’ouvre aucune autre forme de chemin du seau des pièces : sous-dossier, nom sans horodatage, tiret dans le nom', () => {
    const horsForme = [
      `${DOSSIER}/documents/1764600000000-avis.pdf`, // un avis de cotisation (CotisationsTab), déposé par le cabinet
      cheminDuProcesVerbal(DOSSIER, 'de90a000-0000-4000-8000-000000000a99'), // le procès-verbal d'une affectation (AFF2)
      cheminDuDepot(DOSSIER, 1764600000000, { type: 'facture', numero: 'F2026-0001' }), // la facture d'honoraires du cabinet
      `${DOSSIER}/1764600000000-${slugify('facture.xml')}-lisible.pdf`, // la version lisible d'une facture reçue
      `${DOSSIER}/orphelin.pdf`, `${DOSSIER}/sous/1764600000000-a.pdf`, `${DOSSIER.toUpperCase()}/1764600000000-a.pdf`,
      `essai/1764600000000-a.pdf`, `${DOSSIER}/1764600000000-a.pdf/`, `${DOSSIER}//1764600000000-a.pdf`,
    ]
    for (const chemin of horsForme) expect(forme.test(chemin), chemin).toBe(false)
  })
})

describe('la migration, son retour et les essais lisent le même prédicat', () => {
  const rendu = () => {
    const attendus = constante(laMigration().texte, 'v_orphelin')
    expect(attendus, 'la garde de fin : un prédicat attendu').toHaveLength(1)
    return attendus[0]
  }

  it('le prédicat rendu porte la forme, le propriétaire, la borne d’un quart d’heure, l’appartenance et la désignation', () => {
    const p = rendu()
    expect(p).toContain(`(name ~ '${texteDeLaForme()}'::text)`)
    expect(p).toContain('(owner_id = ( SELECT (auth.uid())::text AS uid))')
    expect(p).toContain("(created_at > (now() - '00:15:00'::interval))")
    expect(p).toContain('(m.user_id = ( SELECT auth.uid() AS uid))')
    expect(p).toContain('(NOT public.fichier_designe(name))')
    expect(p.startsWith("((bucket_id = 'pieces'::text) AND CASE WHEN ")).toBe(true)
    expect(p.endsWith(' ELSE false END)')).toBe(true)
    expect(laMigration().texte).toMatch(/create\s+policy\s+pieces_storage_orphelin_du_deposant\s+on\s+storage\.objects\s+for\s+delete\s+to\s+authenticated\s/i)
    expect(laMigration().texte).toContain("created_at > now() - interval '15 minutes'")
  })

  it('son retour, le bloc PF et le bloc OD de rls.sql l’attendent au caractère près', () => {
    expect(constante(RETOUR(), 'v_orphelin')).toEqual([rendu()])
    expect(constante(RLS(), 'attendu_orphelin')).toEqual([rendu()])
    const rls = RLS()
    const od = rls.slice(rls.indexOf('do $od$'), rls.indexOf('end $od$;'))
    expect(od.length).toBeGreaterThan(1000)
    expect(constante(od, 'attendu_predicat')).toEqual([rendu()])
  })

  it('l’empreinte que le retour exige est celle du corps de fichier_designe que la migration pose', () => {
    const definitions = definitionsSql('fichier_designe', [laMigration()])
    expect(definitions).toHaveLength(1)
    const definition = definitions[0].definition
    const ouverture = /\$(\w*)\$/.exec(definition)!
    const corps = definition.slice(ouverture.index + ouverture[0].length)
    expect(RETOUR()).toContain(`is distinct from '${md5(corps)}'`)
    expect(md5(corps)).toBe('37dd5e62dad0d8e4168e7f65203e3134')
  })

  it('l’essai mute des fragments que portent la policy rendue et la fonction', () => {
    const essai = ESSAI()
    const policy = [...essai.matchAll(/pg_temp\.muter_la_policy\('((?:[^']|'')*)', '/g)].map((m) => m[1].replace(/''/g, "'"))
    expect(policy).toHaveLength(5)
    for (const fragment of policy) expect(rendu(), fragment).toContain(fragment)
    const fonction = [...essai.matchAll(/pg_temp\.muter_la_fonction\('((?:[^']|'')*)', '/g)].map((m) => m[1].replace(/''/g, "'"))
    expect(fonction).toHaveLength(3)
    const definition = definitionsSql('fichier_designe', [laMigration()])[0].definition
    for (const fragment of fonction) expect(definition, fragment).toContain(fragment)
  })

  it('la voie : à coller, sans barre oblique inverse ni retour chariot, et l’essai ne se joue que sur une réplique', () => {
    const texte = laMigration().texte
    expect(texte).toContain('LA VOIE : À COLLER.')
    expect(texte).toMatch(/\bfor delete\b/)
    for (const t of [texte, RETOUR()]) expect(t).not.toMatch(/[\r\\]/)
    expect(RETOUR()).toMatch(/^drop\s+policy\s+pieces_storage_orphelin_du_deposant\s+on\s+storage\.objects;$/im)
    expect(RETOUR()).toMatch(/^drop\s+function\s+public\.fichier_designe\(text\);$/im)
    expect(ESSAI().split('\n').slice(0, 3).join(' ')).toContain('SUR UNE RÉPLIQUE SEULEMENT')
  })
})
