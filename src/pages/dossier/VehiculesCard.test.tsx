import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AnneeProvider } from '../../context/AnneeContext'
import type { ModeleComptable } from '../../lib/engagement'
import type { EcritureBrouillon, VehiculeDossier } from '../../lib/types'
import VehiculesCard from './VehiculesCard'
import { NON_VALIDEE } from '../../test/ecritures'
import { AvecExercicesValides } from '../../test/exercicesValides'
import { PLAN_DECALE, PLAN_PAR_DEFAUT, PREFIXES_DECALES } from '../../lib/planComptable'
import { LIBELLES_PAR_DEFAUT, PREFIXES_PAR_DEFAUT } from '../../test/modeles'

// Premier test d'ÉCRAN du dépôt. Il existe parce que les défauts qu'il vise ne sont visibles dans
// aucun test de src/lib : la logique appelée derrière était juste dans les deux cas.
//
// Depuis la ligne 26.6, étape b (lib/forfaitKilometrique.ts), la carte écrit aussi le FORFAIT KILOMÉTRIQUE de
// chaque ligne du cadre 7, par la fonction de la base, et retire un véhicule par la base, qui emporte son
// forfait. Ce que ce test garde et qu'aucun test de `src/lib` ne peut garder : ce que la carte APPELLE, avec
// quoi, sous quel verrou, et ce qu'elle dit — avant le clic comme après un refus.
//
// Le faux client Supabase est déclaré par `vi.hoisted` et non par un simple `const` : `vi.mock` est
// remonté en tête de fichier, mais les imports ESM sont évalués AVANT le corps du module — la
// fabrique du mock lirait donc une variable encore en zone morte.
const faux = vi.hoisted(() => ({
  vehicules: [] as VehiculeDossier[],
  ecritures: [] as EcritureBrouillon[],
  aNouveaux: [] as { id: string; dossier_id: string; date: string }[],
  inserts: [] as Record<string, unknown>[],
  // La promesse de l'insertion est gardée en attente : c'est l'attente réseau réelle, celle
  // pendant laquelle un second clic arrive. La résoudre tout de suite supprimerait la fenêtre
  // même que le verrou est censé fermer.
  resoudreInsert: null as null | (() => void),
  modifiees: [] as Record<string, unknown>[],
  rpcs: [] as { nom: string; args: Record<string, unknown> }[],
  // Les refus de la base, par véhicule.
  refusRpc: {} as Record<string, string>,
  // Lecture partielle d'une table : le serveur cesse de rendre des lignes au-delà de ce rang, en annonçant le
  // vrai total (voir lib/lectureComplete.ts).
  muetApres: {} as Record<string, number>,
  // Retient la RÉPONSE de chaque lecture après un appel à la base : de quoi tenir le verrou pendant la
  // relecture qui suit l'écriture.
  retenirLectures: false,
  relacher: null as (() => void) | null,
  retenue: null as Promise<void> | null,
  // VERS-Q1 : la base tient `updated_at` à chaque mise à jour ; le faux en pose une neuve, de plus en plus tard.
  versions: 0,
  // Retient la réponse des mises à jour : deux champs quittés coup sur coup ne doivent jamais partir ensemble (VERS-Q2).
  retenirMisesAJour: false,
  misesAJourEnVol: 0,
  enVolAuPlus: 0,
  relacherMiseAJour: null as (() => void) | null,
  // Le refus de la PROCHAINE mise à jour (une coupure, un délai) : une erreur de la base, pas une ligne changée depuis.
  refusMiseAJour: null as string | null,
  // L'insertion d'un véhicule partie sans réponse : la base l'a écrit (la ligne entre au faux), la réponse seule se perd.
  insertCoupe: false,
}))

// La section des véhicules aux frais réels a son test (VehiculesAuReel.test.tsx) : ici, ce qu'elle dit de l'exercice à la carte,
// joué à la main — nul d'ordinaire, comme une lecture pas encore revenue.
const reel = vi.hoisted(() => ({ auReel: null as boolean | null }))
vi.mock('./VehiculesAuReel', async () => {
  const { useEffect } = await import('react')
  return {
    default: function SectionFeinte({ surLAnneeAuReel }: { surLAnneeAuReel: (auReel: boolean | null) => void }) {
      useEffect(() => { surLAnneeAuReel(reel.auReel) }, [surLAnneeAuReel])
      return null
    },
  }
})

vi.mock('../../lib/supabase', async () => {
  const { filtrer, predicatEq, predicatNot } = await import('../../test/filtresPostgrest')
  type Predicat = (ligne: Record<string, unknown>) => boolean
  // Ce que font les deux fonctions de la base (supabase/schema/…_forfait_kilometrique_ecrit) : le forfait d'une
  // ligne du cadre 7 remplace celui qui y était écrit — une écriture vide le retire —, au 31 décembre de son
  // exercice ; et le retrait d'un véhicule emporte son forfait.
  function executerRpc(nom: string, args: Record<string, unknown>) {
    faux.rpcs.push({ nom, args })
    const id = args.p_vehicule_id as string
    if (faux.refusRpc[id]) return Promise.resolve({ data: null, error: { message: faux.refusRpc[id] } })
    const vehicule = faux.vehicules.find((v) => v.id === id)!
    if (nom === 'ecrire_forfait_kilometrique') {
      faux.ecritures = faux.ecritures.filter((e) => e.vehicule_id !== id)
      faux.ecritures.push(...(args.p_ecritures as { compte: string; sens: 'debit' | 'credit'; montant: number; libelle: string }[])
        .map((e, i): EcritureBrouillon => ({
          id: `rpc-${faux.rpcs.length}-${i}`, dossier_id: 'dossier-de-test', piece_id: null, ligne_bancaire_id: null,
          immobilisation_id: null, vehicule_id: id, declaration_tva_id: null, cotisation_id: null, encaissement_id: null, facture_id: null, ...NON_VALIDEE, date: `${vehicule.annee}-12-31`, compte: e.compte, libelle: e.libelle,
          montant: e.montant, sens: e.sens, statut: 'proposee', created_at: '2026-10-04T10:00:00Z',
        })))
    } else if (nom === 'retirer_vehicule') {
      faux.ecritures = faux.ecritures.filter((e) => e.vehicule_id !== id)
      faux.vehicules = faux.vehicules.filter((v) => v.id !== id)
    }
    if (faux.retenirLectures) faux.retenue = new Promise<void>((r) => { faux.relacher = r })
    return Promise.resolve({ data: 1, error: null })
  }
  return {
    supabase: {
      rpc: (nom: string, args: Record<string, unknown>) => executerRpc(nom, args),
      // Une chaîne NEUVE par appel, et non une seule partagée par le module : une écriture laisserait sinon la
      // chaîne dans son mode pour tous les appels suivants.
      from: (table: string) => {
        const c: Record<string, unknown> = {}
        let operation = 'select'
        let valeur: Record<string, unknown> = {}
        let debut = 0
        let fin = Number.MAX_SAFE_INTEGER
        // Les filtres qui décident de ce que la carte voit sont APPLIQUÉS (voir src/test/filtresPostgrest.ts) :
        // accepté sans effet, le filtre `.not('vehicule_id', 'is', null)` retiré laisserait ce test vert.
        const predicats: Predicat[] = []
        Object.assign(c, {
          select: () => c,
          insert: (v: Record<string, unknown>) => {
            faux.inserts.push(v)
            if (faux.insertCoupe) {
              const ecrit: VehiculeDossier = {
                ...faux.vehicules[0], id: 'v-ecrit', annee: Number(v.annee), modele: 'Écrit sans réponse', km_professionnel: 0,
              }
              faux.vehicules = [...faux.vehicules, ecrit]
              return Promise.resolve({ data: null, error: { message: 'TypeError: Load failed' } })
            }
            return new Promise((resoudre) => { faux.resoudreInsert = () => resoudre({ data: null, error: null }) })
          },
          update: (v: Record<string, unknown>) => { operation = 'update'; valeur = v; faux.modifiees.push(v); return c },
          eq: (colonne: string, v: unknown) => {
            if (colonne !== 'dossier_id') predicats.push(predicatEq(colonne, v))
            return c
          },
          not: (colonne: string, operateur: string, v: unknown) => { predicats.push(predicatNot(colonne, operateur, v)); return c },
          // La version lue d'une valeur vide (VERS-Q2) : `.is(colonne, null)`.
          is: (colonne: string, v: null) => { predicats.push(predicatEq(colonne, v)); return c },
          order: () => c,
          range: (d: number, f: number) => { debut = d; fin = f; return c },
          // La mise à jour d'un champ rend la ligne écrite (`.select('id').maybeSingle()`, audit du 28/11/2026) — aucune
          // quand ses filtres n'en désignent pas.
          // VERS-Q2 : elle rend aussi la version que la base vient de poser (`select('id, updated_at')`).
          maybeSingle: async () => {
            if (operation === 'update') {
              faux.misesAJourEnVol += 1
              faux.enVolAuPlus = Math.max(faux.enVolAuPlus, faux.misesAJourEnVol)
              if (faux.retenirMisesAJour) await new Promise<void>((r) => { faux.relacherMiseAJour = r })
              faux.misesAJourEnVol -= 1
              if (faux.refusMiseAJour !== null) {
                const message = faux.refusMiseAJour
                faux.refusMiseAJour = null
                return { data: null, error: { message } }
              }
            }
            const visee = faux.vehicules.find((x) => predicats.every((p) => p(x as unknown as Record<string, unknown>)))
            if (operation !== 'update' || !visee) return { data: visee ? { id: visee.id } : null, error: null }
            faux.versions += 1
            const ecrite = { ...visee, ...valeur, updated_at: `2026-11-30T10:00:${String(faux.versions).padStart(2, '0')}Z` }
            faux.vehicules = faux.vehicules.map((x) => (x === visee ? ecrite : x))
            return { data: { id: ecrite.id, updated_at: ecrite.updated_at }, error: null }
          },
          then: (suite: (r: { data: unknown[] | null; error: unknown; count: number }) => unknown) => {
            if (operation === 'update') {
              faux.vehicules = faux.vehicules.map((x) =>
                predicats.every((p) => p(x as unknown as Record<string, unknown>)) ? { ...x, ...valeur } : x)
              return Promise.resolve({ data: null, error: null, count: 0 }).then(suite)
            }
            const source: readonly unknown[] =
              table === 'vehicules' ? faux.vehicules
                : table === 'ecritures_brouillon' ? faux.ecritures
                  : table === 'a_nouveaux' ? faux.aNouveaux
                    : []
            const toutes = filtrer(source, predicats)
            const rendu = toutes.slice(debut, Math.min(fin + 1, toutes.length, faux.muetApres[table] ?? Infinity))
            return (faux.retenue ?? Promise.resolve())
              .then(() => ({ data: rendu, error: null, count: toutes.length }))
              .then(suite)
          },
        })
        return c
      },
    },
  }
})

// Typé sans `as` : le compilateur confronte chaque champ du jeu d'essai à la table.
const vehicule = (o: Partial<VehiculeDossier> = {}): VehiculeDossier => ({
  id: 'v1', dossier_id: 'dossier-de-test', annee: 2025, modele: 'Peugeot 308', type: 'voiture', puissance_fiscale: 6,
  bareme: 'bnc', motorisation: 'thermique', carburant: 'diesel', km_professionnel: 12_000, inscrit_immobilisations: false,
  amortissements_a_reintegrer: null, created_at: '2026-01-05T10:00:00Z', updated_at: '2026-01-05T10:00:00Z', ...o,
})

// Le forfait tel que la base l'écrit : le 625110 au débit, le compte du dirigeant au crédit, au 31 décembre.
// 12 000 km d'une 6 CV thermique en 2025 : 12 000 × 0,374 + 1 457 = 5 945 €.
function forfait(montant: number, o: Partial<EcritureBrouillon> = {}, compte = '108000'): EcritureBrouillon[] {
  const base = {
    dossier_id: 'dossier-de-test', piece_id: null, ligne_bancaire_id: null, immobilisation_id: null, vehicule_id: 'v1', declaration_tva_id: null, cotisation_id: null, ...NON_VALIDEE,
    date: '2025-12-31', libelle: 'Indemnités kilométriques 2025 — Peugeot 308', montant, statut: 'proposee' as const,
    created_at: '2026-01-02T09:00:00Z',
  }
  return [
    { ...base, id: 'ik-d', compte: '625110', sens: 'debit', encaissement_id: null, facture_id: null, ...o },
    { ...base, id: 'ik-c', compte, sens: 'credit', encaissement_id: null, facture_id: null, ...o },
  ]
}

const TRESORERIE: ModeleComptable = { mode: 'tresorerie', compteNotesDeFrais: '467000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }
const ENGAGEMENT: ModeleComptable = { mode: 'engagement', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }

// Les exercices validés que la page du dossier fournit (DossierDetail) : aucun par défaut.
function monter(annee: number | 'toutes', modele = TRESORERIE, valides: readonly number[] = []) {
  return render(
    <AvecExercicesValides annees={valides}>
      <AnneeProvider defaut={annee}>
        <VehiculesCard dossierId="dossier-de-test" modele={modele} />
      </AnneeProvider>
    </AvecExercicesValides>,
  )
}

beforeEach(() => {
  // L'exercice en cours décide de ce que la carte réclame : l'horloge est fixée, et seule `Date` est feinte
  // (feindre les minuteurs gèlerait ceux dont `findByText` dépend).
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-10-04T10:00:00'))
  Object.assign(faux, {
    vehicules: [], ecritures: [], aNouveaux: [], inserts: [], resoudreInsert: null, modifiees: [], rpcs: [], refusRpc: {},
    muetApres: {}, retenirLectures: false, relacher: null, retenue: null,
    versions: 0, retenirMisesAJour: false, misesAJourEnVol: 0, enVolAuPlus: 0, relacherMiseAJour: null, refusMiseAJour: null, insertCoupe: false,
  })
  reel.auReel = null
})

afterEach(() => {
  vi.useRealTimers()
})

describe('VehiculesCard', () => {
  // Relecture adverse du 12/12/2026 : un véhicule aux frais réels dans l'exercice exclut le barème pour tous ses véhicules, et la
  // base refuse alors tout kilomètre au cadre 7. Le champ s'offrait, et le refus ne venait qu'à la sortie du champ.
  it('un exercice qui tient un véhicule aux frais réels n’offre pas les kilomètres du cadre 7, et le dit', async () => {
    faux.vehicules = [vehicule({ km_professionnel: 0 })]
    reel.auReel = true
    monter(2025)
    const km = await screen.findByLabelText(/^Kilomètres professionnels de/) as HTMLInputElement
    await waitFor(() => expect(km.disabled).toBe(true))
    expect(document.querySelector('[data-bareme-exclu]')?.textContent).toMatch(/exclut le barème kilométrique pour tous ses\s+véhicules/)
    cleanup()
    reel.auReel = false
    monter(2025)
    const libre = await screen.findByLabelText(/^Kilomètres professionnels de/) as HTMLInputElement
    expect(libre.disabled).toBe(false)
    expect(document.querySelector('[data-bareme-exclu]')).toBeNull()
  })

  it("n'ajoute qu'un véhicule quand le bouton est cliqué deux fois de suite", async () => {
    monter(2025)
    const bouton = await screen.findByRole('button', { name: /Ajouter un véhicule sur 2025/ })

    // Les deux clics partent dans le MÊME `act`, et c'est tout l'enjeu du test. Deux
    // `fireEvent.click` de suite ne reproduisent PAS un double clic : chacun ouvre son propre `act`,
    // qui rend le composant en sortant — le second clic tombe donc sur un bouton déjà re-rendu, avec
    // un état à jour. Écrit ainsi, ce test restait vert en remettant le verrou dans un `useState`,
    // c'est-à-dire avec le défaut de production réinstallé. Vu par mutation, pas par relecture.
    await act(async () => {
      bouton.click()
      bouton.click()
    })

    expect(faux.inserts).toHaveLength(1)
    expect(faux.inserts[0]).toEqual({ dossier_id: 'dossier-de-test', annee: 2025 })

    faux.resoudreInsert?.()
    await waitFor(() => expect(screen.getByRole('button', { name: /Ajouter un véhicule/ })).toBeDefined())
  })

  // L'inventaire des millésimes (19/12/2026) : le barème des revenus 2026, repris de 2025, se dit sur la carte de 2026, pas sur 2025.
  it('dit, sur l’exercice 2026, que son barème est repris de 2025 et reste à confronter à la publication', async () => {
    monter(2026)
    const avis = await waitFor(() => {
      const p = document.querySelector('[data-bareme-a-confirmer]')
      expect(p).not.toBeNull()
      return p!
    })
    expect(avis.textContent).toMatch(/^Le barème kilométrique des revenus 2026 n’est pas encore publié : l’application applique celui des revenus 2025/)
    cleanup()
    monter(2025)
    await screen.findByText(/^Le barème couvre le carburant/)
    expect(document.querySelector('[data-bareme-a-confirmer]')).toBeNull()
  })

  // VEH-Q1 (04/11/2026) : la carte dit ce que le barème couvre, là où l'option se prend — le carburant rangé sous la catégorie
  // commune « Carburant / déplacements » s'ajoutait au forfait en case BJ sans un mot.
  it('dit ce que le barème couvre, et ce qu’il ne couvre pas', async () => {
    monter(2025)
    const phrase = await screen.findByText(/^Le barème couvre le carburant, l'entretien, les pneus, l'assurance et les réparations du véhicule/)
    // CADRE7-Q1 (17/11/2026) : péages et stationnement en frais de déplacement, hors du cadre 7.
    expect(phrase.textContent).toMatch(/se classent en prélèvement de\s+l'exploitant\. Il ne couvre ni les péages ni le stationnement, qui restent déductibles en frais de déplacement\s+\(ligne 24\), hors du cadre 7\.$/)
  })

  // NOT-095 et FRA-021 (comparaison n° 8) : l'option pour l'ensemble des véhicules, et la batterie d'un véhicule électrique.
  it('dit l’option pour l’ensemble des véhicules, et la recharge d’un véhicule électrique l’année où il y en a un', async () => {
    faux.vehicules = [vehicule()]
    monter(2025)
    await screen.findByLabelText(/Peugeot 308 inscrit au registre/)
    expect(screen.getByText(/pour l'ensemble des véhicules de l'activité/).textContent).toMatch(/ne peut pas employer le\s+barème, même pour ses seules voitures/)
    expect(screen.queryByText(/location de la batterie/)).toBeNull()
    cleanup()
    faux.vehicules = [vehicule({ motorisation: 'electrique', carburant: null })]
    monter(2025)
    expect((await screen.findByText(/location de la batterie sont des frais de carburant/)).textContent).toContain('§ 125')
  })

  // NOT-098 et BNC-069 (comparaisons n° 8 et n° 1) : les quarante premiers kilomètres du trajet depuis le domicile.
  it('dit les quarante premiers kilomètres du trajet depuis le domicile l’année où l’exercice a un véhicule, et se tait sans', async () => {
    monter(2025)
    await screen.findByText(/^Le barème couvre le carburant/)
    expect(screen.queryByText(/quarante premiers kilomètres/)).toBeNull()
    expect(screen.queryByText(/covoiturage/)).toBeNull()
    cleanup()
    faux.vehicules = [vehicule()]
    monter(2025)
    const phrase = await screen.findByText(/^Le trajet entre le domicile et le lieu d’exercice se déduit pour ses quarante premiers kilomètres/)
    expect(phrase.textContent).toContain('BOI-BNC-BASE-40-60-40-10, § 40')
    // NOT-099 (lib/covoiturageProfessionnel.ts) : le covoiturage, dans le même paragraphe que le trajet.
    expect(phrase.textContent).toContain('ne se déduisent que nets de ces remboursements (notice 2035, renvoi 12, citant BOI-BNC-BASE-40-60-40-20, § 25)')
  })

  // Relecture du 06/12/2026 : les trois phrases qui citent le BOFiP des BNC ne se disent qu'à un dossier en trésorerie.
  it('tait la batterie, le trajet et le covoiturage à un dossier en engagement, et les dit en trésorerie', async () => {
    faux.vehicules = [vehicule({ motorisation: 'electrique', carburant: null })]
    monter(2025, ENGAGEMENT)
    await screen.findByLabelText(/Peugeot 308 inscrit au registre/)
    expect(screen.queryByText(/location de la batterie/)).toBeNull()
    expect(screen.queryByText(/quarante premiers kilomètres/)).toBeNull()
    expect(screen.queryByText(/covoiturage/)).toBeNull()
    expect(document.body.textContent).not.toContain('BOI-BNC')
    cleanup()
    faux.vehicules = [vehicule({ motorisation: 'electrique', carburant: null })]
    monter(2025, TRESORERIE)
    expect((await screen.findByText(/location de la batterie sont des frais de carburant/)).textContent).toContain('§ 125')
    expect(screen.getByText(/quarante premiers kilomètres/).textContent).toContain('covoiturage')
  })

  // CADRE7-Q2 (A), 17/11/2026 : les deux champs du véhicule inscrit au registre.
  it('coche « Au registre », puis écrit le montant à réintégrer à la sortie du champ ; décochée, le montant part avec elle', async () => {
    faux.vehicules = [vehicule()]
    monter(2025)
    const montant = await screen.findByLabelText(/Amortissements à réintégrer de Peugeot 308/) as HTMLInputElement
    expect(montant.disabled).toBe(true)
    await act(async () => { fireEvent.click(screen.getByLabelText(/Peugeot 308 inscrit au registre/)) })
    expect(faux.modifiees.at(-1)).toEqual({ inscrit_immobilisations: true })
    const actif = await screen.findByLabelText(/Amortissements à réintégrer de Peugeot 308/) as HTMLInputElement
    await waitFor(() => expect(actif.disabled).toBe(false))
    expect(actif.placeholder).toBe('à saisir')
    fireEvent.change(actif, { target: { value: '1 200,50' } })
    await act(async () => { fireEvent.blur(actif) })
    expect(faux.modifiees.at(-1)).toEqual({ amortissements_a_reintegrer: 1200.5 })
    await act(async () => { fireEvent.click(screen.getByLabelText(/Peugeot 308 inscrit au registre/)) })
    expect(faux.modifiees.at(-1)).toEqual({ inscrit_immobilisations: false, amortissements_a_reintegrer: null })
  })

  // VEH-AMORT-Q1 (A), 20/12/2026 : la règle commune de saisie ; une troisième décimale se refuse (hier, « 1 200,456 » écrivait
  // 1 200,46), dite sous le champ, comme un signe moins, et rien ne s'écrit.
  it('un montant refusé ne s’écrit pas, et se dit sous le champ : le signe, la troisième décimale', async () => {
    faux.vehicules = [vehicule({ inscrit_immobilisations: true })]
    monter(2025)
    const champ = await screen.findByLabelText(/Amortissements à réintégrer de Peugeot 308/)
    fireEvent.change(champ, { target: { value: '-12' } })
    await act(async () => { fireEvent.blur(champ) })
    expect(faux.modifiees).toEqual([])
    expect(screen.getByRole('alert').textContent).toBe('« -12 » : un nombre positif.')
    fireEvent.change(champ, { target: { value: '1 200,456' } })
    await act(async () => { fireEvent.blur(champ) })
    expect(faux.modifiees).toEqual([])
    expect(screen.getByRole('alert').textContent).toBe('« 1 200,456 » : 2 décimales au plus (au centime).')
    expect(champ.getAttribute('inputmode')).toBe('decimal')
  })

  // CADRE7-Q3 (« à déconseiller », 17/11/2026) : au-delà de deux véhicules au barème, un avis, rien de refusé.
  it('dit déconseillé un troisième véhicule au barème, et laisse l’ajouter', async () => {
    faux.vehicules = [vehicule(), vehicule({ id: 'v2', modele: 'Clio' })]
    monter(2025)
    await screen.findByLabelText(/Clio inscrit au registre/)
    expect(screen.queryByText(/déconseillé/)).toBeNull()
    faux.vehicules = [...faux.vehicules, vehicule({ id: 'v3', modele: 'Kangoo' })]
    cleanup()
    monter(2025)
    expect(await screen.findByText(/3 véhicules au barème sur 2025 : déconseillé\./)).toBeDefined()
    expect(screen.getByRole('button', { name: /Ajouter un véhicule sur 2025/ })).toBeDefined()
  })

  it("ne propose aucun ajout tant qu'aucun exercice n'est choisi", async () => {
    monter('toutes')

    // La carte retombait sur l'année civile en cours : des kilomètres partaient alors sur un
    // exercice que personne n'avait demandé. Elle propose désormais les exercices au lieu d'en
    // choisir un — et n'écrit rien tant que le choix n'est pas fait.
    await screen.findByText(/Choisissez l'exercice à renseigner/)
    expect(screen.queryByRole('button', { name: /Ajouter un véhicule/ })).toBeNull()
    expect(faux.inserts).toHaveLength(0)
  })

  it('enregistre un nombre entier de kilomètres, « 12 345 » compris, et refuse « 12345,7 » au lieu de le tronquer', async () => {
    // La colonne est entière en base. Jusqu'au 18/12/2026, la partie entière d'un « 12345,7 » partait sans un mot, et un
    // « 1.234 » tapé pour 1 234 km en devenait 1 : la saisie se lit maintenant par la règle commune (lib/saisieDecimale.ts).
    faux.vehicules = [vehicule()]
    monter(2025)
    const km = await screen.findByDisplayValue('12000')
    await act(async () => { fireEvent.change(km, { target: { value: '12345,7' } }) })
    await act(async () => { fireEvent.blur(km) })
    expect(faux.modifiees).toEqual([])
    expect(screen.getAllByText(/« 12345,7 » : un nombre entier/).length).toBeGreaterThan(0)
    await act(async () => { fireEvent.change(km, { target: { value: '12 345' } }) })
    await act(async () => { fireEvent.blur(km) })
    expect(faux.modifiees.at(-1)).toEqual({ km_professionnel: 12345 })
  })

  // VERS-Q2 (A), 29/11/2026 : la frappe n'écrit plus, la sortie du champ écrit, une fois, la valeur LUE retenue. Rouge avant :
  // chaque frappe partait, et la valeur changée par une autre session entre-temps était écrasée sans un mot.
  it('écrit à la sortie du champ, la valeur lue retenue : une autre session passée entre-temps fait refuser l’écriture', async () => {
    faux.vehicules = [vehicule()]
    monter(2025)
    const km = await screen.findByDisplayValue('12000')
    fireEvent.change(km, { target: { value: '1' } })
    fireEvent.change(km, { target: { value: '15' } })
    fireEvent.change(km, { target: { value: '150' } })
    expect(faux.modifiees).toEqual([])
    // Une autre session écrit 13 000 km pendant que le champ est en cours de saisie.
    faux.vehicules = faux.vehicules.map((x) => ({ ...x, km_professionnel: 13000 }))
    await act(async () => { fireEvent.blur(km) })
    expect(faux.modifiees).toEqual([{ km_professionnel: 150 }])
    expect(faux.vehicules[0].km_professionnel).toBe(13000)
    expect(await screen.findByText(/n’a pas été modifié/)).toBeTruthy()
  })

  // VERS-Q2, 30/11/2026 : la version du véhicule (`updated_at`, tenue par la base) se retient aussi, et celle que l'écriture rend
  // se garde. Rouge avant : la seconde saisie partait de la version d'avant la première, et la base l'aurait refusée.
  it('deux saisies de suite passent : la file n’en laisse partir qu’une, la seconde part de la version rendue par la première', async () => {
    faux.vehicules = [vehicule()]
    faux.retenirMisesAJour = true
    monter(2025)
    const km = await screen.findByDisplayValue('12000')
    const modele = screen.getByDisplayValue('Peugeot 308')
    await act(async () => {
      fireEvent.change(km, { target: { value: '15000' } })
      fireEvent.blur(km)
      fireEvent.change(modele, { target: { value: 'Clio' } })
      fireEvent.blur(modele)
    })
    // La première est en vol ; la seconde attend son tour.
    expect(faux.modifiees).toEqual([{ km_professionnel: 15000 }])
    await act(async () => { faux.relacherMiseAJour?.() })
    await waitFor(() => expect(faux.modifiees).toEqual([{ km_professionnel: 15000 }, { modele: 'Clio' }]))
    await act(async () => { faux.relacherMiseAJour?.() })
    await waitFor(() => expect(faux.vehicules[0]).toMatchObject({ km_professionnel: 15000, modele: 'Clio', updated_at: '2026-11-30T10:00:02Z' }))
    expect(faux.enVolAuPlus).toBe(1)
    expect(screen.queryByText(/n’a pas été modifié/)).toBeNull()
  })

  // Relecture adverse du 30/11/2026 : la première écriture de la file échoue (une coupure), la seconde attend son tour. Rouge
  // avant : la liste se relisait AUSSITÔT, avant que la seconde parte — la carte montrait alors la valeur d'avant de la seconde,
  // pourtant écrite, et le succès de la seconde effaçait le refus de la première, sa saisie perdue sans un mot.
  it('un échec au milieu de la file : la relecture attend la fin de la file, et le refus reste dit', async () => {
    faux.vehicules = [vehicule()]
    faux.retenirMisesAJour = true
    faux.refusMiseAJour = 'délai dépassé'
    monter(2025)
    const km = await screen.findByDisplayValue('12000')
    const modele = screen.getByDisplayValue('Peugeot 308')
    await act(async () => {
      fireEvent.change(km, { target: { value: '15000' } })
      fireEvent.blur(km)
      fireEvent.change(modele, { target: { value: 'Clio' } })
      fireEvent.blur(modele)
    })
    // Les kilomètres échouent ; le modèle part ensuite, de la version lue (rien n'a été écrit).
    await act(async () => { faux.relacherMiseAJour?.() })
    await waitFor(() => expect(faux.modifiees).toEqual([{ km_professionnel: 15000 }, { modele: 'Clio' }]))
    await act(async () => { faux.relacherMiseAJour?.() })
    await waitFor(() => expect(faux.vehicules[0]).toMatchObject({ km_professionnel: 12000, modele: 'Clio' }))
    // La carte montre ce que la base porte : le modèle écrit, les kilomètres d'avant ; et le refus des kilomètres reste dit.
    expect(await screen.findByDisplayValue('Clio')).toBeTruthy()
    expect(await screen.findByDisplayValue('12000')).toBeTruthy()
    expect(screen.queryByDisplayValue('Peugeot 308')).toBeNull()
    expect(screen.getByText(/délai dépassé/)).toBeTruthy()
  })

  it('une ligne changée entre-temps, sur une autre colonne, se refuse par sa version, se dit et se relit', async () => {
    faux.vehicules = [vehicule()]
    monter(2025)
    const km = await screen.findByDisplayValue('12000')
    expect(screen.getByDisplayValue('6')).toBeTruthy()
    // Une autre session change la puissance : les kilomètres lus sont toujours là, la version non.
    faux.vehicules = faux.vehicules.map((x) => ({ ...x, puissance_fiscale: 7, updated_at: '2026-11-30T09:00:00Z' }))
    await act(async () => {
      fireEvent.change(km, { target: { value: '15000' } })
      fireEvent.blur(km)
    })
    expect(faux.modifiees).toEqual([{ km_professionnel: 15000 }])
    expect(faux.vehicules[0]).toMatchObject({ km_professionnel: 12000, puissance_fiscale: 7 })
    expect(await screen.findByText(/n’a pas été modifié : il a changé depuis sa lecture/)).toBeTruthy()
    // La liste relue montre ce que la base porte : la puissance de l'autre session, les kilomètres d'avant.
    expect(await screen.findByDisplayValue('7')).toBeTruthy()
    expect(await screen.findByDisplayValue('12000')).toBeTruthy()
    // Et la saisie suivante part de la version relue : elle passe.
    await act(async () => {
      fireEvent.change(screen.getByDisplayValue('12000'), { target: { value: '15000' } })
      fireEvent.blur(screen.getByDisplayValue('15000'))
    })
    await waitFor(() => expect(faux.vehicules[0].km_professionnel).toBe(15000))
  })
})

describe('retirer un véhicule : ce qui part se dit AVANT de partir', () => {
  // Le bouton « Retirer » vit dans la MÊME ligne que le champ des kilomètres qu'on vient d'éditer,
  // et il partait sans rien demander. Ces kilomètres sont saisis à la main et décident de la case
  // BJ de la 2035 : effacés par distraction, la déduction disparaît sans que personne ne la
  // cherche. C'était la seule suppression de données saisies du projet sans confirmation.
  it('ne retire rien quand la confirmation est refusée', async () => {
    faux.vehicules = [vehicule()]
    window.confirm = () => false
    monter(2025)
    const retirer = await screen.findByRole('button', { name: /^Retirer$/ })
    await act(async () => { retirer.click() })
    expect(faux.rpcs).toEqual([])
  })

  it('NOMME le véhicule et ses kilomètres dans la question posée', async () => {
    // « Êtes-vous sûr ? » se ferme en un clic aussi distrait que le premier : le message doit dire
    // ce qu'on perd, comme partout ailleurs dans ce projet.
    faux.vehicules = [vehicule()]
    let question = ''
    window.confirm = (m?: string) => { question = m ?? ''; return false }
    monter(2025)
    const retirer = await screen.findByRole('button', { name: /^Retirer$/ })
    await act(async () => { retirer.click() })

    expect(question).toContain('Peugeot 308')
    expect(question).toContain('12000')
    expect(question).toContain('2025')
    // Aucun forfait n'est écrit : la question n'en parle pas.
    expect(question).not.toContain('forfait')
  })

  it('NOMME le forfait écrit qui part avec le véhicule', async () => {
    faux.vehicules = [vehicule()]
    faux.ecritures = forfait(5945)
    let question = ''
    window.confirm = (m?: string) => { question = m ?? ''; return false }
    monter(2025)
    const retirer = await screen.findByRole('button', { name: /^Retirer$/ })
    await act(async () => { retirer.click() })
    expect(question).toMatch(/Son forfait écrit au brouillon \(5\s945,00\s€\) part avec lui\./)
  })

  it('dit, sur une lecture partielle des forfaits, qu’il ne sait pas s’il en part un', async () => {
    faux.vehicules = [vehicule()]
    faux.ecritures = forfait(5945)
    faux.muetApres = { ecritures_brouillon: 1 }
    let question = ''
    window.confirm = (m?: string) => { question = m ?? ''; return false }
    monter(2025)
    const retirer = await screen.findByRole('button', { name: /^Retirer$/ })
    await act(async () => { retirer.click() })
    expect(question).toContain('la liste des forfaits n’a pas pu être lue en entier')
  })

  it('retire par la base quand la confirmation est acceptée', async () => {
    // Le garde SYMÉTRIQUE : sans lui, « on ne retire pas sans confirmation » serait satisfait par
    // un bouton qui ne retire JAMAIS. Et c'est la base qui retire — la ligne ET son forfait.
    faux.vehicules = [vehicule()]
    faux.ecritures = forfait(5945)
    window.confirm = () => true
    monter(2025)
    const retirer = await screen.findByRole('button', { name: /^Retirer$/ })
    await act(async () => { retirer.click() })
    expect(faux.rpcs).toEqual([{ nom: 'retirer_vehicule', args: { p_vehicule_id: 'v1' } }])
    await screen.findByText(/Aucun véhicule déclaré sur l'exercice 2025/)
    expect(faux.ecritures).toEqual([])
  })

  it('refuse, avant de demander, de retirer un véhicule dont le forfait est validé', async () => {
    faux.vehicules = [vehicule()]
    faux.ecritures = forfait(5945, { statut: 'validee' })
    let demande = false
    window.confirm = () => { demande = true; return true }
    monter(2025)
    const retirer = await screen.findByRole('button', { name: /^Retirer$/ })
    await act(async () => { retirer.click() })
    expect(demande).toBe(false)
    expect(faux.rpcs).toEqual([])
    expect(screen.getByText('Le forfait de ce véhicule est validé : il ne se retire plus.')).toBeDefined()
  })

  it('dit le refus de la base', async () => {
    faux.vehicules = [vehicule()]
    faux.refusRpc = { v1: 'Accès refusé à ce véhicule.' }
    window.confirm = () => true
    monter(2025)
    const retirer = await screen.findByRole('button', { name: /^Retirer$/ })
    await act(async () => { retirer.click() })
    await screen.findByText('Le véhicule n’a pas pu être retiré : Accès refusé à ce véhicule.')
  })
})

describe('le forfait kilométrique de chaque ligne du cadre 7', () => {
  const colonneForfait = (modele: string) =>
    screen.getByDisplayValue(modele).closest('tr')!.querySelector('[data-libelle="Forfait"]')!.textContent

  it('dit l’état du forfait de chaque véhicule de l’exercice', async () => {
    faux.vehicules = [
      vehicule(),
      vehicule({ id: 'v2', modele: 'Zoé', km_professionnel: 0 }),
      vehicule({ id: 'v3', modele: 'Clio', km_professionnel: 3000, puissance_fiscale: 4 }),
    ]
    faux.ecritures = [
      ...forfait(5945),
      // Le forfait de la Clio a été écrit sur un autre kilométrage.
      ...forfait(100, { vehicule_id: 'v3', declaration_tva_id: null, id: 'x' }).map((e, i) => ({ ...e, id: `v3-${i}` })),
    ]
    monter(2025)
    await screen.findByDisplayValue('Peugeot 308')
    expect(colonneForfait('Peugeot 308')).toBe('Écrit')
    expect(colonneForfait('Zoé')).toBe('Rien à écrire')
    expect(colonneForfait('Clio')).toBe('À réécrire')
  })

  it('dit « dans les à-nouveaux » un exercice antérieur à l’ouverture du dossier', async () => {
    faux.vehicules = [vehicule()]
    faux.aNouveaux = [{ id: 'an1', dossier_id: 'dossier-de-test', date: '2026-01-01' }]
    monter(2025)
    await screen.findByDisplayValue('Peugeot 308')
    expect(colonneForfait('Peugeot 308')).toBe('Dans les à-nouveaux')
    expect(screen.queryByRole('button', { name: /Écrire/ })).toBeNull()
  })

  it('écrit les forfaits de TOUS les exercices par la base, au compte du dirigeant', async () => {
    // L'en-tête montre 2026 ; le forfait de 2025 est à écrire aussi, et il ne se cache pas derrière l'autre année.
    faux.vehicules = [
      vehicule(),
      vehicule({ id: 'v2', annee: 2026, modele: 'Zoé', puissance_fiscale: 5, motorisation: 'electrique', carburant: null, km_professionnel: 20_000 }),
    ]
    monter(2026)
    const bouton = await screen.findByRole('button', { name: 'Écrire les 2' })
    await act(async () => { bouton.click() })

    expect(faux.rpcs).toEqual([
      {
        nom: 'ecrire_forfait_kilometrique',
        args: {
          p_vehicule_id: 'v1',
          p_ecritures: [
            { compte: '625110', sens: 'debit', montant: 5945, libelle: 'Indemnités kilométriques 2025 — Peugeot 308' },
            { compte: '108000', sens: 'credit', montant: 5945, libelle: 'Indemnités kilométriques 2025 — Peugeot 308' },
          ],
        },
      },
      {
        nom: 'ecrire_forfait_kilometrique',
        args: {
          p_vehicule_id: 'v2',
          p_ecritures: [
            { compte: '625110', sens: 'debit', montant: 10_234, libelle: 'Indemnités kilométriques 2026 — Zoé' },
            { compte: '108000', sens: 'credit', montant: 10_234, libelle: 'Indemnités kilométriques 2026 — Zoé' },
          ],
        },
      },
    ])
    // Relu, tout est écrit : la liste des forfaits à écrire disparaît, la colonne le dit.
    await waitFor(() => expect(screen.queryByRole('table', { name: 'Forfaits à écrire' })).toBeNull())
    expect(colonneForfait('Zoé')).toBe('Écrit')
  })

  it('crédite le compte choisi pour le dirigeant en engagement', async () => {
    faux.vehicules = [vehicule()]
    monter(2025, ENGAGEMENT)
    const bouton = await screen.findByRole('button', { name: 'Écrire ce forfait' })
    await act(async () => { bouton.click() })
    const lignes = faux.rpcs[0].args.p_ecritures as { compte: string; sens: string }[]
    expect(lignes.map((l) => [l.compte, l.sens])).toEqual([['625110', 'debit'], ['455000', 'credit']])
  })

  it('retire un forfait qui n’a plus lieu d’être par une écriture vide', async () => {
    faux.vehicules = [vehicule({ km_professionnel: 0 })]
    faux.ecritures = forfait(5945)
    monter(2025)
    const bouton = await screen.findByRole('button', { name: 'Écrire ce forfait' })
    expect(screen.getByRole('table', { name: 'Forfaits à écrire' }).textContent).toContain('À retirer')
    await act(async () => { bouton.click() })
    expect(faux.rpcs).toEqual([{ nom: 'ecrire_forfait_kilometrique', args: { p_vehicule_id: 'v1', p_ecritures: [] } }])
  })

  it('n’écrit qu’une fois sur trois clics, et tient le verrou pendant la relecture', async () => {
    faux.vehicules = [vehicule()]
    faux.retenirLectures = true
    monter(2025)
    const bouton = await screen.findByRole('button', { name: 'Écrire ce forfait' })
    await act(async () => {
      bouton.click()
      bouton.click()
      bouton.click()
    })
    expect(faux.rpcs).toHaveLength(1)
    // La relecture est retenue : le bouton reste grisé, et la ligne ne se modifie pas pendant ce temps.
    expect((screen.getByRole('button', { name: /Écriture…/ }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByDisplayValue('12000') as HTMLInputElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Retirer' }) as HTMLButtonElement).disabled).toBe(true)
    await act(async () => { screen.getByRole('button', { name: /Écriture…/ }).click() })
    expect(faux.rpcs).toHaveLength(1)
    // Et la seconde ceinture : un changement qui arriverait quand même sur la ligne n'écrit rien tant que le lot
    // tient le verrou — modifiée pendant le lot, elle verrait son forfait écrit d'après l'ancien kilométrage.
    fireEvent.change(screen.getByDisplayValue('12000'), { target: { value: '13000' } })
    expect(faux.modifiees).toEqual([])
    faux.retenirLectures = false
    await act(async () => { faux.relacher?.() })
    await waitFor(() => expect(screen.queryByRole('button', { name: /Écri/ })).toBeNull())
    expect(faux.rpcs).toHaveLength(1)
  })

  it('dit les refus de la base sans interrompre le lot', async () => {
    faux.vehicules = [vehicule(), vehicule({ id: 'v2', modele: 'Clio', km_professionnel: 3000 })]
    faux.refusRpc = { v1: 'L’écriture proposée ne correspond pas au forfait 2025 de ce véhicule.' }
    monter(2025)
    const bouton = await screen.findByRole('button', { name: 'Écrire les 2' })
    await act(async () => { bouton.click() })
    expect(faux.rpcs.map((r) => r.args.p_vehicule_id)).toEqual(['v1', 'v2'])
    await screen.findByText(
      'Forfaits écrits : 1 sur 2. Refusé par la base : Peugeot 308 (2025) : L’écriture proposée ne correspond pas au forfait 2025 de ce véhicule.',
    )
  })

  // Relecture adverse de la Clôture (12/12/2026) : un forfait parti sans réponse se disait « Refusé par la base : … », et comptait
  // pour non écrit, alors que la base a pu l'écrire. Relecture du 13/12/2026 : le lot CONTINUAIT après la coupure, les suivants
  // partant dans le même vide ; il s'arrête, comme celui des virements, et dit ce qui n'est pas parti.
  it('un forfait parti sans réponse se dit « peut-être », jamais « refusé par la base » ; le lot s’arrête là', async () => {
    faux.vehicules = [
      vehicule(), vehicule({ id: 'v2', modele: 'Clio', km_professionnel: 3000 }), vehicule({ id: 'v3', modele: 'Zoé', km_professionnel: 4000 }),
    ]
    faux.refusRpc = { v2: 'TypeError: Failed to fetch' }
    monter(2025)
    const bouton = await screen.findByRole('button', { name: 'Écrire les 3' })
    await act(async () => { bouton.click() })
    const phrase = await screen.findByText(/^Forfaits écrits : 1 sur 3 avant la coupure\./)
    expect(phrase.textContent).toBe(
      'Forfaits écrits : 1 sur 3 avant la coupure. La connexion à internet s’est coupée avant la réponse : l’écriture du forfait en cours est '
      + 'peut-être faite, les suivants n’ont pas été envoyés. Relisez la carte une fois le réseau revenu, avant de recommencer.',
    )
    expect(phrase.textContent).not.toMatch(/Refusé|Failed to fetch/)
    // Le troisième n'est jamais parti.
    expect(faux.rpcs.map((r) => r.args.p_vehicule_id)).toEqual(['v1', 'v2'])
  })

  it('un forfait refusé avant la coupure se dit aussi, sous la phrase de la coupure', async () => {
    faux.vehicules = [
      vehicule(), vehicule({ id: 'v2', modele: 'Clio', km_professionnel: 3000 }), vehicule({ id: 'v3', modele: 'Zoé', km_professionnel: 4000 }),
    ]
    faux.refusRpc = { v1: 'Accès refusé à ce véhicule.', v2: 'TypeError: Load failed' }
    monter(2025)
    const bouton = await screen.findByRole('button', { name: 'Écrire les 3' })
    await act(async () => { bouton.click() })
    const phrase = await screen.findByText(/^Forfaits écrits : 0 sur 3 avant la coupure\./)
    expect(phrase.textContent).toMatch(/Avant elle, 1 refus : Peugeot 308 \(2025\) : Accès refusé à ce véhicule\.$/)
    expect(faux.rpcs.map((r) => r.args.p_vehicule_id)).toEqual(['v1', 'v2'])
  })

  it('un véhicule ajouté sans réponse : « peut-être ajouté », et la carte se relit (sinon un second clic en ajoute un autre)', async () => {
    faux.vehicules = [vehicule()]
    faux.insertCoupe = true
    monter(2025)
    const bouton = await screen.findByRole('button', { name: /Ajouter un véhicule sur 2025/ })
    await act(async () => { bouton.click() })
    expect((await screen.findByText(/le véhicule est peut-être ajouté/)).textContent).not.toMatch(/Load failed|n’a pas pu/)
    expect(await screen.findByDisplayValue('Écrit sans réponse')).toBeDefined()
  })

  it('suspend l’écriture sur une lecture partielle, et dit pourquoi', async () => {
    faux.vehicules = [vehicule(), vehicule({ id: 'v2', modele: 'Clio', km_professionnel: 3000 })]
    faux.ecritures = forfait(5945)
    faux.muetApres = { ecritures_brouillon: 1 }
    monter(2025)
    const bouton = await screen.findByRole('button', { name: /Écrire/ })
    expect((bouton as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(/Écriture suspendue : une lecture est partielle/)).toBeDefined()
    expect(screen.getByText(/leur écriture est suspendue jusqu’au rechargement de la page/)).toBeDefined()
    await act(async () => { bouton.click() })
    expect(faux.rpcs).toEqual([])
  })

  it('écrit dès que les lectures sont complètes — le garde symétrique', async () => {
    faux.vehicules = [vehicule()]
    monter(2025)
    const bouton = await screen.findByRole('button', { name: 'Écrire ce forfait' })
    expect((bouton as HTMLButtonElement).disabled).toBe(false)
    expect(screen.queryByText(/Écriture suspendue/)).toBeNull()
  })

  it('dit pourquoi un forfait ne s’écrit pas, sans le proposer', async () => {
    // Le barème 2024 n'est pas renseigné : rien ne se calcule, rien ne s'écrit, et la carte le dit.
    faux.vehicules = [vehicule({ annee: 2024 })]
    monter(2024)
    const table = await screen.findByRole('table', { name: 'Forfaits à écrire' })
    expect(table.textContent).toContain('Le barème kilométrique 2024 n’est pas renseigné dans l’application.')
    // Replié en fiches sur téléphone : chaque cellule dit sa colonne.
    expect([...table.querySelectorAll('tbody td')].map((c) => c.getAttribute('data-libelle'))).toEqual(['Véhicule', 'Exercice', 'Forfait', 'État'])
    // Et sur la ligne du cadre 7 elle-même, là où l'on saisit ce qui le débloquerait.
    expect(colonneForfait('Peugeot 308')).toBe('À écrireLe barème kilométrique 2024 n’est pas renseigné dans l’application.')
    expect(screen.queryByRole('button', { name: /Écrire/ })).toBeNull()
    // Un exercice révolu : la Checklist le réclame, et la carte le dit.
    expect(screen.getByText('1 forfait manque à un exercice fini ou ne suit plus le cadre 7 : la Checklist le réclame.')).toBeDefined()
  })

  it('propose le forfait de l’exercice en cours sans dire que la Checklist le réclame', async () => {
    faux.vehicules = [vehicule({ annee: 2026 })]
    monter(2026)
    await screen.findByRole('button', { name: 'Écrire ce forfait' })
    expect(screen.queryByText(/la Checklist le réclame/)).toBeNull()
  })
})

// UN EXERCICE VALIDÉ FIGE SON CADRE 7 (ligne 26.6, étape d) : ses lignes ne changent plus, ne se retirent plus et ne
// s'ajoutent plus (`garder_vehicule_valide`), et son forfait ne s'écrit plus — aucune écriture au plus tard à la
// frontière. La carte le montre en lecture seule et le dit avec les mots de la base, au lieu de champs refusés.
describe('un exercice validé fige son cadre 7', () => {
  const PHRASE_2025 = 'L\'exercice 2025 est validé : son cadre 7 ne change plus.'
  const colonneForfait = (modele: string) =>
    screen.getByDisplayValue(modele).closest('tr')!.querySelector('[data-libelle="Forfait"]')!.textContent

  it('se montre en lecture seule, sans bouton, et le dit', async () => {
    faux.vehicules = [vehicule()]
    faux.ecritures = forfait(5945, { statut: 'validee' })
    monter(2025, TRESORERIE, [2025])
    const km = await screen.findByDisplayValue('12000')

    expect((km as HTMLInputElement).disabled).toBe(true)
    expect((screen.getByDisplayValue('Peugeot 308') as HTMLInputElement).disabled).toBe(true)
    expect(screen.queryByRole('button', { name: /^Retirer$/ })).toBeNull()
    expect(screen.getByTitle(PHRASE_2025).textContent).toBe('Figé')
    expect(screen.queryByRole('button', { name: /Ajouter un véhicule/ })).toBeNull()
    screen.getByText(PHRASE_2025)
    expect(colonneForfait('Peugeot 308')).toBe('Validé')
  })

  it('un exercice validé sans véhicule n’en reçoit plus', async () => {
    monter(2025, TRESORERIE, [2025])
    await screen.findByText(/Aucun véhicule déclaré sur l'exercice 2025/)
    expect(screen.queryByRole('button', { name: /Ajouter un véhicule/ })).toBeNull()
    screen.getByText(PHRASE_2025)
  })

  it('dit l’exercice validé qui fige un exercice antérieur', async () => {
    faux.vehicules = [vehicule({ annee: 2024 })]
    monter(2024, TRESORERIE, [2025])
    await screen.findByText('L\'exercice 2024 est figé par la validation de l\'exercice 2025 : son cadre 7 ne change plus.')
  })

  it('le forfait d’un exercice validé ne s’écrit plus et ne se réclame plus, et sa ligne dit qu’il manque', async () => {
    faux.vehicules = [vehicule(), vehicule({ id: 'v2', annee: 2026, modele: 'Clio', km_professionnel: 3000 })]
    monter(2025, TRESORERIE, [2025])
    const table = await screen.findByRole('table', { name: 'Forfaits à écrire' })

    expect(screen.getByText('Forfaits kilométriques à écrire (1)')).toBeDefined()
    expect(table.textContent).not.toContain('Peugeot 308')
    expect(screen.queryByText(/la Checklist le réclame/)).toBeNull()
    expect(colonneForfait('Peugeot 308')).toBe('Non écrit')
    await act(async () => { screen.getByRole('button', { name: 'Écrire ce forfait' }).click() })
    expect(faux.rpcs.map((r) => r.args.p_vehicule_id)).toEqual(['v2'])
  })

  // Le garde symétrique : un exercice ouvert se saisit comme avant, même quand un exercice antérieur est validé.
  it('un exercice ouvert se saisit, se retire et s’ajoute encore', async () => {
    faux.vehicules = [vehicule({ annee: 2026 })]
    monter(2026, TRESORERIE, [2025])
    const km = await screen.findByDisplayValue('12000')

    expect((km as HTMLInputElement).disabled).toBe(false)
    screen.getByRole('button', { name: /^Retirer$/ })
    screen.getByRole('button', { name: /Ajouter un véhicule sur 2026/ })
    expect(screen.queryByText(/son cadre 7 ne change plus/)).toBeNull()
    await act(async () => { fireEvent.change(km, { target: { value: '12500' } }); fireEvent.blur(km) })
    expect(faux.modifiees.at(-1)).toEqual({ km_professionnel: 12500 })
  })
})

// LE PLAN DU DOSSIER (ligne 43, étape PC3) : le forfait se compose au compte des indemnités et au compte du dirigeant DU
// PLAN — ceux qu'`ecrire_forfait_kilometrique` relit au même plan depuis l'étape PC2 —, et la carte nomme le premier.
describe('VehiculesCard — sous le plan du dossier', () => {
  it('compose le forfait aux comptes du plan, et la carte nomme le compte des indemnités', async () => {
    faux.vehicules = [vehicule()]
    monter(2025, { mode: 'engagement', compteNotesDeFrais: PLAN_DECALE.associe, plan: PLAN_DECALE, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_DECALES })
    const bouton = await screen.findByRole('button', { name: 'Écrire ce forfait' })
    expect(screen.getByText(/les indemnités au compte 625111, face au compte du dirigeant/)).toBeTruthy()
    await act(async () => { bouton.click() })
    const lignes = faux.rpcs[0].args.p_ecritures as { compte: string; sens: string }[]
    expect(lignes.map((l) => [l.compte, l.sens])).toEqual([['625111', 'debit'], ['455100', 'credit']])
    // Relu, le forfait écrit aux comptes du plan est celui que le cadre 7 attend.
    await waitFor(() => expect(screen.queryByRole('table', { name: 'Forfaits à écrire' })).toBeNull())
  })
})
