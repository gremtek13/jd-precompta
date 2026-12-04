import { describe, expect, it, vi } from 'vitest'

// LA RESTAURATION SOUS LA CASE « DOSSIER » LEVÉE (B6b, relecture adverse du 04/12/2026) : caseDossierEcrans.test.ts juge
// `contenuALaRestauration` par son paramètre, mais rien ne prouvait que `planReinsertion` — ce que la restauration ÉCRIT —
// l'appelle sous le drapeau : remis à `sansAnciennesNotes`, la suite restait verte, et une sauvegarde d'avant B6a se serait
// restaurée avec des accès sans « Dossier » (le défaut de la colonne, faux) sous « Banque », et des documents au nom du
// super-administrateur qui restaure. Le drapeau levé ici par `vi.mock`, le plan lu tel que la restauration l'envoie.
vi.mock('./caseDossier', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./caseDossier')>()),
  CASE_DOSSIER_PREVUE: true,
}))

const { planReinsertion } = await import('./sauvegarde')

describe('le plan de réinsertion sous la case « Dossier » levée', () => {
  it('une sauvegarde d’avant B6a : l’accès part avec la case vraie, le document avec un déposant nul', () => {
    const sauvegarde = {
      memberships: [
        { id: 'm1', dossier_id: 'd', user_id: 'u1', droit_banque: true },
        { id: 'm2', dossier_id: 'd', user_id: 'u2', droit_banque: false, droit_dossier: false },
      ],
      documents_divers: [{ id: 'doc1', dossier_id: 'd' }, { id: 'doc2', dossier_id: 'd', deposant: 'u2' }],
    }
    const plan = planReinsertion(sauvegarde)
    const lignes = (table: string) => plan.etapes.filter((e) => e.table === table).flatMap((e) => e.lignes)
    expect(lignes('memberships')).toEqual([
      { id: 'm1', dossier_id: 'd', user_id: 'u1', droit_banque: true, droit_dossier: true },
      { id: 'm2', dossier_id: 'd', user_id: 'u2', droit_banque: false, droit_dossier: false },
    ])
    expect(lignes('documents_divers')).toEqual([
      { id: 'doc1', dossier_id: 'd', deposant: null },
      { id: 'doc2', dossier_id: 'd', deposant: 'u2' },
    ])
    // La sauvegarde reçue reste intacte : la vérification et `liensPerdus` la relisent telle quelle.
    expect(sauvegarde.memberships[0]).not.toHaveProperty('droit_dossier')
    expect(sauvegarde.documents_divers[0]).not.toHaveProperty('deposant')
  })
})
