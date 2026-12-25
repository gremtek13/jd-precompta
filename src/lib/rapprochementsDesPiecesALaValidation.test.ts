import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { acquisitionsDesBiens } from './amortissements'
import type { MotifSansObjet } from './ecritures'
import { lireLeTableau } from '../test/retoursDesPreparees'

// LE FILET DES RAPPROCHEMENTS DES PIÈCES À LA VALIDATION (VALID-RAPP-Q1 ; la migration 75, en production depuis le 25/12/2026, par
// l'outil, 337, sous 20261225111411) confronté à la génération qu'il suppose :
// il ne juge que les pièces dont « Générer » écrit la ligne de banque, et une pièce que la génération laisse de côté sans
// qu'aucun préalable bloquant ne le dise retiendrait la validation sous un remède (« générer ses écritures ») sans effet. La
// relecture adverse du 25/12/2026 l'a trouvé pour le bien repris (`acquisitionsDesBiens`, son motif `repris`) : chaque raison de
// la génération (`MotifSansObjet`, lib/ecritures.ts) reçoit ici sa décision, et une raison de plus ne compile pas sans elle.
// Puis le délai d'attente d'un verrou de la pose et du retour (la règle des n° 58 et 60), et l'ordre de leur application : la 76
// d'abord (336), puis la 75 (337).
// Ce que la base en fait, l'essai le joue : supabase/essais/rapprochementsDesPiecesALaValidation.sql (une réplique seulement).
const RACINE = process.cwd()
const NOM = 'rapprochements_des_pieces_a_la_validation'
const trouver = (nom: string) => ['supabase/schema', 'supabase/preparees'].flatMap((d) => readdirSync(resolve(RACINE, d))
  .filter((n) => new RegExp(`^\\d{14}_${nom}\\.sql$`).test(n)).map((n) => `${d}/${n}`))
const LA_MIGRATION = trouver(NOM)
const MIGRATION = readFileSync(resolve(RACINE, LA_MIGRATION[0]), 'utf8')
const RETOUR = readFileSync(resolve(RACINE, `supabase/preparees/retour/20261225110100_retour_${NOM}.sql`), 'utf8')

/** Le corps d'une fonction (son `prosrc`) dans un texte de migration, à partir de sa définition. */
function corps(texte: string, fonction: string): string {
  const debut = texte.search(new RegExp(`create (?:or replace )?function public\\.${fonction}\\(\\)`, 'i'))
  expect(debut, fonction).toBeGreaterThanOrEqual(0)
  const ouverture = texte.indexOf('as $$', debut) + 'as $$'.length
  return texte.slice(ouverture, texte.indexOf('$$', ouverture))
}
const FILET = corps(MIGRATION, 'garder_rapprochements_des_pieces_a_la_validation')
/** La sélection des mouvements jugés, de son `select` à son `order by`, ses espaces réduits. */
const SELECTION = (() => {
  const debut = FILET.indexOf('for v_mouvement in')
  return FILET.slice(debut, FILET.indexOf('order by l.date, l.id', debut)).replace(/\s+/g, ' ')
})()

/** Ce que le filet fait de chaque raison pour laquelle la génération n'écrit rien d'une pièce validée (`motifSansObjet`) : la
 *  clause qui l'écarte de la sélection, ou pourquoi il la juge quand même. */
const MOTIFS: Record<MotifSansObjet, { ecartee: string } | { jugee: string }> = {
  exemplaire_d_une_facture_source: {
    ecartee: 'and not exists (select 1 from public.factures_emises f where f.id = p.facture_id and f.dossier_id = v_dossier and f.source_de_la_vente)',
  },
  bien_sans_nature: {
    ecartee: 'and not exists (select 1 from public.immobilisations i left join public.natures_immobilisation n on n.id = i.nature_id where i.piece_id = p.id and i.dossier_id = v_dossier and n.compte_immobilisation is null)',
  },
  bien_repris: {
    ecartee: 'and not exists (select 1 from public.immobilisations i where i.piece_id = p.id and i.dossier_id = v_dossier and i.date_acquisition < v_ouverture)',
  },
  sans_montant: { ecartee: 'and p.montant_ttc is not null and p.montant_ttc <> 0' },
  // Jugées : la génération n'en écrit rien non plus, mais l'écran retient déjà leur validation, et le filet garde la banque d'un
  // appel direct.
  sans_categorie: { jugee: 'le préalable `sans-categorie`, bloquant' },
  categorie_sans_compte: {
    jugee: 'en trésorerie, la concordance ou `exclusions-2035`, bloquants ; en engagement, `comptes-manquants-retenus`, bloquant (VALID-RAPP-Q4 (A), 25/12/2026)',
  },
}

describe('le filet ne juge que les pièces dont la génération écrit la ligne de banque', () => {
  it('chaque motif que le filet écarte l’est par sa clause, dans la sélection des mouvements', () => {
    expect(LA_MIGRATION).toHaveLength(1)
    for (const [motif, decision] of Object.entries(MOTIFS)) {
      if ('ecartee' in decision) expect(SELECTION, motif).toContain(decision.ecartee)
    }
    // Le contrôle : la clause du bien repris retirée, son motif n'est plus écarté.
    const clause = (MOTIFS.bien_repris as { ecartee: string }).ecartee
    expect(SELECTION.replace(clause, '')).not.toContain(clause)
  })

  it('le bien repris : celui d’`acquisitionsDesBiens`, acquis avant l’ouverture des à-nouveaux — sans ouverture, aucun', () => {
    // L'ouverture du filet, la date des premiers à-nouveaux, comme l'écran la lit (prealablesValidation.ts, EcrituresTab.tsx).
    expect(FILET.replace(/\s+/g, ' ')).toContain('select min(a.date) into v_ouverture from public.a_nouveaux a where a.dossier_id = v_dossier;')
    const bien = { piece_id: 'p', nature_id: 'n', date_acquisition: '2024-12-20' }
    const natures = [{ id: 'n', compte_immobilisation: '218300' }]
    expect(acquisitionsDesBiens([bien], natures, '2025-01-01').get('p')?.motif).toBe('repris')
    // Le jour même de l'ouverture n'est pas repris : la comparaison est stricte des deux côtés.
    expect(acquisitionsDesBiens([{ ...bien, date_acquisition: '2025-01-01' }], natures, '2025-01-01').get('p')?.motif).toBeNull()
    expect(acquisitionsDesBiens([bien], natures, null).get('p')?.motif).toBeNull()
    expect(SELECTION).toContain('i.date_acquisition < v_ouverture)')
  })
})

// La pose du déclencheur prend `exercices_valides` en SHARE ROW EXCLUSIVE, son retrait en ACCESS EXCLUSIVE (mesurés sur une copie
// le 25/12/2026) : chaque écran du dossier lit cette table. Sous un verrou qu'on ne leur cède pas, l'une et l'autre échouent
// entières au bout de trois secondes au lieu de faire attendre les validations, puis les lectures, derrière elles.
describe('le délai d’attente d’un verrou, posé en premier', () => {
  it('la pose et le retour posent d’abord un délai de trois secondes par verrou, avant le déclencheur', () => {
    const delai = "perform set_config('lock_timeout', '3s', true);"
    const cas: [string, string, RegExp][] = [
      ['la pose', MIGRATION, /create constraint trigger exercices_valides_releves_des_pieces\b/i],
      ['le retour', RETOUR, /drop trigger exercices_valides_releves_des_pieces\b/i],
    ]
    for (const [nom, texte, declencheur] of cas) {
      const garde = texte.slice(texte.indexOf('do $garde$'))
      const corpsDeLaGarde = garde.slice(garde.indexOf('\nbegin\n') + '\nbegin\n'.length)
      // La première instruction, sous son commentaire.
      expect(corpsDeLaGarde.split('\n').map((l) => l.trim()).find((l) => l !== '' && !l.startsWith('--')), nom).toBe(delai)
      expect(texte.split(delai), nom).toHaveLength(2)
      expect(texte.indexOf(delai), nom).toBeLessThan(texte.search(declencheur))
    }
  })
})

// L'ordre de leur application : sans la 76 (`banque_propre_des_pieces`, VALID-RAPP-Q3), une pièce payée par un compte au 512
// propre n'a jamais sa ligne de banque, et le remède que le refus du filet nomme est impossible. Toutes deux en production depuis
// le 25/12/2026, la 76 d'abord : l'export les range sous les versions de leurs lignes d'historique, dans cet ordre, et le banc des
// préparées (outils/preparees/tableau.json) ne les porte plus.
describe('la 76 avant la 75', () => {
  it('rangées dans l’export dans l’ordre de leur application, sorties du tableau du banc, et l’en-tête de la 75 le dit', () => {
    expect(LA_MIGRATION).toEqual([`supabase/schema/20261225111411_${NOM}.sql`])
    expect(trouver('banque_propre_des_pieces')).toEqual(['supabase/schema/20261225111243_banque_propre_des_pieces.sql'])
    const tableau = lireLeTableau()
    for (const no of ['75', '76']) {
      expect(tableau.ordre_de_la_chaine, no).not.toContain(no)
      expect(tableau.preparees.some((p) => p.no === no), no).toBe(false)
    }
    expect(MIGRATION).toContain("SON ORDRE AVEC LA 76 (`banque_propre_des_pieces`, VALID-RAPP-Q3) : APRÈS ELLE.")
  })
})
