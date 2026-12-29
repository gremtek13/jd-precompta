import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { ReleveQuiNeTientPlus } from './relevesQuiNeTiennentPlus'
import {
  confirmationDuRetrait, phraseDesPropositionsEcartees, propositionsEcarteesDuMouvement, refusDesCitations,
  REMEDE_SANS_LES_PROPOSITIONS_ECARTEES_PREVU, type CitationsDesMouvements, type ControleDuRemede, type MouvementEnTrop,
} from './remedeDuReleve'

// REMEDE-PROP-Q1 (recommandation (A), posée au cabinet le 25/12/2026, pas tranchée) : une pièce proposée par le client puis
// écartée par le cabinet retenait le retrait d'un mouvement entré deux fois, pour toujours. Ce que le module dit (la confirmation,
// le décompte) et ce que la base fait d'une proposition à la suppression de son mouvement, confronté aux textes. L'écran, la
// lecture et les deux états du drapeau : src/pages/dossier/RemedeDuReleve.test.tsx. Données FICTIVES.
const RACINE = new URL('../../', import.meta.url).pathname
const lire = (chemin: string) => readFileSync(resolve(RACINE, chemin), 'utf8')
const sansCommentaires = (sql: string) => sql.replace(/--.*$/gm, '')

const vide = (): CitationsDesMouvements => ({
  encaissements: new Set(), ecritures: new Set(), precisions: new Set(), justificatifs: new Set(), assuranceMaladie: new Set(),
  ventilations: new Set(), reglementsGroupes: new Set(),
})

const CONTROLE: ControleDuRemede = {
  id: 'controle-juin', compte_bancaire_id: 'cb-1', source_fichier: 'releve-juin.csv', periode_debut: '2026-06-01',
  periode_fin: '2026-06-30', created_at: '2026-07-02T10:00:00Z',
}
const RELEVE: ReleveQuiNeTientPlus<ControleDuRemede> = { controle: CONTROLE, nomDuCompte: null, convention: 'matin', ecartCentimes: -4250 }
const EN_TROP: MouvementEnTrop = {
  ligne: {
    id: 'edf-ofx', compte_bancaire_id: 'cb-1', date: '2026-06-10', libelle: 'EDF', montant: -42.5, statut: 'non_rapprochee',
    source_fichier: 'export.ofx', created_at: '2026-07-05T09:00:00Z', id_externe: null, piece_id: null, cotisation_id: null,
    categorie_id: null, emprunt_id: null, compte_bilan: null, declaration_tva_id: null, ventilee: false, reglement_groupe: false,
    encaissements_de_factures: false, prelevement_personnel: false,
  },
  jumeau: null, libelleCompatible: false, fichierConcorde: true, importeApres: true, feraitTenir: true, rapprocheLEcart: true,
  avecLesAutresDesignes: false, refus: null,
}

describe('REMEDE-PROP-Q1 : le module', () => {
  it('le drapeau est levé : REMEDE-PROP-Q1 (A), tranchée par le cabinet le 27/12/2026', () => {
    expect(REMEDE_SANS_LES_PROPOSITIONS_ECARTEES_PREVU).toBe(true)
  })

  it('DÉFAUT REMEDE-PROP-Q1 (l’état d’hier, baissé) : une proposition lue dans `justificatifs`, écartée ou non, retient le retrait', () => {
    expect(refusDesCitations('edf-ofx', { ...vide(), justificatifs: new Set(['edf-ofx']) }))
      .toBe('Le client a proposé une pièce pour ce mouvement : écartez d’abord la proposition.')
  })

  it('la confirmation sans décompte (le chemin par défaut) est celle d’hier, à l’octet, comme sous zéro', () => {
    const hier = confirmationDuRetrait(EN_TROP, RELEVE)
    expect(confirmationDuRetrait(EN_TROP, RELEVE, 0)).toBe(hier)
    expect(hier).not.toContain('Le client avait fait')
    expect(hier.endsWith('\nLe mouvement disparaît du relevé du dossier ; cela ne se défait pas.')).toBe(true)
  })

  it('une ou plusieurs propositions écartées se disent par leur nombre, accordé, avant la dernière ligne', () => {
    // REMEDEPROP-Q2 (A), 28/12/2026 : et leurs traces, qui quittent le journal de l'espace client, dites aussi.
    expect(phraseDesPropositionsEcartees(1)).toBe('Le client avait fait 1 proposition de pièce pour ce mouvement, écartée depuis : '
      + 'elle partira avec lui.\nLes traces de cette proposition quitteront aussi le journal de l’espace client : « Mon analyse » du '
      + 'client et la carte « Espace client : ce qui a bougé » ne diront plus le justificatif proposé ni la proposition retirée.\n')
    expect(phraseDesPropositionsEcartees(3)).toBe('Le client avait fait 3 propositions de pièce pour ce mouvement, écartées depuis : '
      + 'elles partiront avec lui.\nLes traces de ces propositions quitteront aussi le journal de l’espace client : « Mon analyse » du '
      + 'client et la carte « Espace client : ce qui a bougé » ne diront plus le justificatif proposé ni la proposition retirée.\n')
    const hier = confirmationDuRetrait(EN_TROP, RELEVE)
    const avec = confirmationDuRetrait(EN_TROP, RELEVE, 1)
    const derniere = '\nLe mouvement disparaît du relevé du dossier ; cela ne se défait pas.'
    expect(avec).toBe(hier.slice(0, -derniere.length) + phraseDesPropositionsEcartees(1) + derniere)
  })

  it('le décompte d’un mouvement : zéro sans citations ni décompte (le drapeau baissé)', () => {
    expect(propositionsEcarteesDuMouvement('edf-ofx', null)).toBe(0)
    expect(propositionsEcarteesDuMouvement('edf-ofx', undefined)).toBe(0)
    expect(propositionsEcarteesDuMouvement('edf-ofx', vide())).toBe(0)
    expect(propositionsEcarteesDuMouvement('edf-ofx', { ...vide(), justificatifsEcartes: new Map([['edf-ofx', 2]]) })).toBe(2)
    expect(propositionsEcarteesDuMouvement('autre', { ...vide(), justificatifsEcartes: new Map([['edf-ofx', 2]]) })).toBe(0)
  })
})

describe('REMEDE-PROP-Q1 : ce que la base fait d’une proposition à la suppression de son mouvement', () => {
  const LA_62 = readdirSync(resolve(RACINE, 'supabase/schema')).filter((n) => /^\d{14}_mouvement_lie_ne_se_supprime_pas\.sql$/.test(n))
  const JUGEMENT = /v_raison := case\n[\s\S]*?\n {2}end;/.exec(sansCommentaires(lire(`supabase/schema/${LA_62[0]}`)))?.[0] ?? ''

  it('la garde de la 62 ne juge pas les pièces proposées : qu’elle attende ou soit écartée, la base ne retient rien', () => {
    expect(LA_62).toHaveLength(1)
    expect(JUGEMENT.match(/\bwhen\b/g)).toHaveLength(7)
    expect(JUGEMENT).not.toContain('justificatifs_proposes')
    // Aucune autre migration exportée ne redéfinit la garde (la n° 128, rangée le 29/12/2026, la cite sans la redéfinir).
    const autres = readdirSync(resolve(RACINE, 'supabase/schema')).filter((n) => n.endsWith('.sql') && n !== LA_62[0])
      .filter((n) => /create (or replace )?function public\.garder_suppression_d_un_mouvement_lie\b/i.test(sansCommentaires(lire(`supabase/schema/${n}`))))
    expect(autres).toEqual([])
  })

  it('la proposition part en cascade avec son mouvement, et une écartée reste une ligne datée (`retire_le`)', () => {
    const table = sansCommentaires(lire('supabase/schema/20261010095439_banque_du_client.sql'))
    const creation = /create table public\.justificatifs_proposes \(([\s\S]*?)\n\);/i.exec(table)?.[1] ?? ''
    expect(creation).toMatch(/ligne_bancaire_id uuid not null references public\.lignes_bancaires \(id\) on delete cascade/)
    expect(creation).toMatch(/\bretire_le timestamptz,/)
  })

  it('levé, l’écran retient comme la préparée du retrait d’un import : la seule proposition qui attend (`retire_le is null`)', () => {
    const preparee = sansCommentaires(lire('supabase/schema/20261226120000_retrait_d_un_import_de_releve.sql'))
    expect(preparee).toContain('exists (select 1 from public.justificatifs_proposes c where c.ligne_bancaire_id = m.id and c.retire_le is null)')
    const lecture = lire('src/lib/remedeDuReleveLecture.ts')
    expect(lecture).toMatch(/REMEDE_SANS_LES_PROPOSITIONS_ECARTEES_PREVU\s*\? 'ligne_bancaire_id, retire_le' : 'ligne_bancaire_id'\)/)
    expect(lecture).toContain(".select(colonnesDesPropositions(), { count: 'exact' })")
    expect(lecture).toContain('justificatifs.lignes.filter((l) => l.retire_le == null)')
  })
})
