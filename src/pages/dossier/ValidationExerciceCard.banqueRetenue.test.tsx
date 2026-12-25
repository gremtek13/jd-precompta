import { PLAN_PAR_DEFAUT } from '../../lib/planComptable'
import { render, screen } from '@testing-library/react'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import ValidationExerciceCard from './ValidationExerciceCard'
import { composer, tirerLAnnee, type Composition } from '../../test/repetitionTiree'
import { prealablesPourLaRevision } from '../../lib/prealablesDeLaRevision'
import { cycleDuControle } from '../../lib/revisionCycles'
import type { DemandeDeValidation } from '../../lib/validationExercice'

// VALID-BANQUE-Q1 (préparé le 19/12/2026, tranché le 19/12/2026 par le cabinet, « Bloquer quand un relevé contrôlé finit le 31 décembre », le drapeau levé le même jour) dans les écrans qui montrent les préalables : la carte « Valider
// l'exercice » de Clôture et l'onglet Révision (`prealablesPourLaRevision`, la même liste), sur l'année tirée dont avril est
// réimporté en OFX, ses doublons classés (la variante a2 de la répétition en base). Le drapeau dans ses deux états.
vi.mock('../../lib/supabase', () => ({ supabase: { rpc: () => Promise.resolve({ data: null, error: null }) } }))
const drapeau = vi.hoisted(() => ({ leve: null as boolean | null }))
vi.mock('../../lib/banqueAuReleveRetenue', async (original) => {
  const vrai = await original<typeof import('../../lib/banqueAuReleveRetenue')>()
  return { ...vrai, get BANQUE_AU_RELEVE_BLOQUANTE_PREVUE() { return drapeau.leve ?? vrai.BANQUE_AU_RELEVE_BLOQUANTE_PREVUE } }
})
// VALID-RELEVE-Q2 (A), levé le 25/12/2026 : avril réimporté retiendrait aussi par son relevé qui ne tient plus ; ce fichier isole
// VALID-BANQUE-Q1, le drapeau du relevé baissé (ses deux états : lib/relevesQuiNeTiennentPlusRetenus.test.ts).
vi.mock('../../lib/relevesQuiNeTiennentPlus', async (original) => {
  const vrai = await original<typeof import('../../lib/relevesQuiNeTiennentPlus')>()
  return { ...vrai, RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU: false }
})

const compositions = new Map<boolean, Composition>()
beforeAll(() => {
  const annee = tirerLAnnee(20251231)
  for (const leve of [false, true]) {
    drapeau.leve = leve
    try { compositions.set(leve, composer(annee, { avrilReimporte: true })) } finally { drapeau.leve = null }
  }
}, 120_000)

// La demande que Clôture tire de la numérotation : la carte n'offre son bouton qu'avec elle (son contenu ne compte pas ici).
const DEMANDE: DemandeDeValidation = { p_lignes: [], p_a_nouveaux: [], p_declaration: null }
const monter = (leve: boolean) => render(
  <ValidationExerciceCard plan={PLAN_PAR_DEFAUT} dossierId="d1" annee={2025} valide={null} etat={compositions.get(leve)!.validation}
    demande={DEMANDE} reportesEcrits={null} estChef onValide={async () => {}} onRefus={async () => {}} onNavigate={() => {}} />,
)

describe('VALID-BANQUE-Q1 : avril entré deux fois, dans Clôture et dans Révision', () => {
  it('drapeau baissé : la carte avertit et laisse valider ; Révision le range parmi les attentions', () => {
    monter(false)
    expect(screen.getByText(/ne concorde pas avec le relevé du 01\/12\/2025 au 31\/12\/2025/)).toBeTruthy()
    expect(screen.queryByText(/il fait foi, et la validation se retient/)).toBeNull()
    expect((screen.getByRole('button', { name: 'Valider l’exercice 2025' }) as HTMLButtonElement).disabled).toBe(false)
    const r = prealablesPourLaRevision({ enCours: false, motif: null, validation: { valide: null, etat: compositions.get(false)!.validation } })
    expect(r.etat === 'lus' && r.attentions.map((p) => p.id)).toContain('banque-au-releve')
    expect(r.etat === 'lus' && r.bloquants.map((p) => p.id)).not.toContain('banque-au-releve-retenue')
  })

  it('drapeau levé : la carte retient, l’écart et le mois à chercher dits ; Révision le range parmi les bloquants, en trésorerie', () => {
    monter(true)
    expect(screen.getByText(/il fait foi, et la validation se retient tant que l’écart demeure\./)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Valider l’exercice 2025' }) as HTMLButtonElement).disabled).toBe(true)
    const r = prealablesPourLaRevision({ enCours: false, motif: null, validation: { valide: null, etat: compositions.get(true)!.validation } })
    expect(r.etat === 'lus' && r.bloquants.map((p) => p.id)).toContain('banque-au-releve-retenue')
    expect(r.etat === 'lus' && r.attentions.map((p) => p.id)).not.toContain('banque-au-releve')
    expect(cycleDuControle('banque-au-releve-retenue', 'tresorerie')).toBe('tresorerie')
  })
})
