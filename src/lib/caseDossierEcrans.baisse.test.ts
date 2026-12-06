import { describe, expect, it, vi } from 'vitest'

// B6b, L'ÉTAT D'AVANT LA CASE « DOSSIER » : `CASE_DOSSIER_PREVUE` est levé depuis que la migration est rangée dans l'export
// (296) ; l'état baissé — celui du jour où la colonne n'existait pas — reste éprouvé tant que son code existe, forcé ici par
// `vi.mock` : les sept cases, la forme à huit, les colonnes d'hier, la sauvegarde telle quelle. Les constantes des modules
// (`DOMAINES`, `MODULE_DE_LA_CASE`…) se calculent à leur chargement : elles lisent ici le drapeau forcé. L'état levé se joue
// dans caseDossierEcrans.test.ts.
vi.mock('./caseDossier', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./caseDossier')>()),
  CASE_DOSSIER_PREVUE: false,
}))

const { AUCUN_DROIT, DOMAINES, demandeDeChangement, domainesSelonLesMigrations, formeDeChangerDroitsAcces, formeDeChangerDroitsAccesSelon, refusDeLaCaseDossierDansLAcces } =
  await import('./droitsAcces')
const { CASE_DOSSIER_PREVUE, colonnesAvecLaCaseDossier } = await import('./caseDossier')
const { MODULE_DE_LA_CASE, MODULE_DES_CASES_PREPAREES } = await import('./modulesDuCabinet')
const { droitsDeLaTraceSelon } = await import('./traceDesDroitsVue')
const { avecLaCaseDossierALaRestauration, contenuALaRestauration } = await import('./sauvegarde')

describe('le drapeau baissé, forcé : rien ne change', () => {
  it('le drapeau lu par les modules est bien le drapeau forcé', () => {
    expect(CASE_DOSSIER_PREVUE).toBe(false)
  })

  it('les cases, leur module, la forme de `changer_droits_acces` et les colonnes lues sont celles d’hier', () => {
    expect(DOMAINES.map((d) => d.domaine)).toEqual(domainesSelonLesMigrations(true, true).map((d) => d.domaine))
    expect(DOMAINES.some((d) => d.domaine === 'dossier')).toBe(false)
    expect(Object.keys(MODULE_DE_LA_CASE)).not.toContain('dossier')
    expect(MODULE_DES_CASES_PREPAREES).toEqual({ dossier: 'socle' })
    expect(formeDeChangerDroitsAccesSelon(true, true, false)).toBe(formeDeChangerDroitsAcces(true, true))
    expect(demandeDeChangement('m1', 'banque', true)).not.toHaveProperty('p_dossier')
    expect(colonnesAvecLaCaseDossier('dossier_id, droit_ventes', false)).toBe('dossier_id, droit_ventes')
    expect(droitsDeLaTraceSelon(false)).not.toContain('dossier')
    // La garde redite se tait : ni la colonne ni la garde n'existaient en base.
    expect(refusDeLaCaseDossierDansLAcces({ ...AUCUN_DROIT }, 'banque', true, false)).toBeNull()
  })

  it('la sauvegarde restaure telle quelle : aucune clé de plus', () => {
    const contenu = { memberships: [{ id: 'm1', droit_banque: true }], documents_divers: [{ id: 'doc1' }] }
    expect(avecLaCaseDossierALaRestauration(contenu, false)).toBe(contenu)
    expect(contenuALaRestauration(contenu, false)).toEqual(contenu)
  })
})
