import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ControleSolde } from './soldeReleve'

// Client Supabase simulé (même motif que contrepartieBanque.test.ts) : ce module n'est qu'une
// écriture et une lecture, il n'y a pas de calcul pur à en extraire.
//
// Le faux client est indispensable même ici : `supabase.ts` lève au chargement quand les variables
// d'environnement manquent, donc sans lui ce fichier passerait en local — où un `.env` existe — et
// casserait en CI. Vérifié en rejouant la suite sans `.env`.
const etat = {
  appels: [] as { methode: string; table: string; ligne?: Record<string, unknown>; onConflict?: string }[],
  erreurEcriture: null as { message: string } | null,
  erreurLecture: null as { message: string; code?: string } | null,
  lignes: [] as Record<string, unknown>[],
}

// REL-BQ1-Q3 (A), la préparée n° 55 : le drapeau `COUVERTURE_RELUE_PREVUE` joué par un accesseur — baissé par défaut, comme le
// vrai : l'écriture d'hier, sans la colonne ; levé, la convention du solde d'ouverture toujours nommée, nulle comprise.
const drapeauDeLaCouverture = vi.hoisted(() => ({ leve: false }))
vi.mock('./couvertureRelue', async (original) => {
  const module = await original<typeof import('./couvertureRelue')>()
  return { ...module, get COUVERTURE_RELUE_PREVUE() { return drapeauDeLaCouverture.leve } }
})

// BANQUENEUF4-Q1 (A), la n° 191 : le drapeau `EMPREINTE_DU_RELEVE_PREVUE` joué de même — baissé par défaut, son état d'avant (levé
// depuis le 28/12/2026, 341), gardé éprouvé.
const drapeauDeLEmpreinte = vi.hoisted(() => ({ leve: false }))
vi.mock('./empreinteDuReleve', async (original) => {
  const module = await original<typeof import('./empreinteDuReleve')>()
  return { ...module, get EMPREINTE_DU_RELEVE_PREVUE() { return drapeauDeLEmpreinte.leve } }
})

vi.mock('./supabase', async () => {
  // Les `.eq` sont APPLIQUÉS (filet du 01/01/2027) : un faux client qui les accepte sans les appliquer rendait les contrôles
  // d'un autre dossier avec ceux du dossier lu, et le retrait du filtre sur le dossier passait inaperçu.
  const { filtrer, predicatEq } = await import('../test/filtresPostgrest')
  return {
  supabase: {
    from: (table: string) => ({
      upsert: (ligne: Record<string, unknown>, opts?: { onConflict?: string }) => {
        etat.appels.push({ methode: 'upsert', table, ligne, onConflict: opts?.onConflict })
        return Promise.resolve({ error: etat.erreurEcriture })
      },
      insert: (ligne: Record<string, unknown>) => {
        etat.appels.push({ methode: 'insert', table, ligne })
        return Promise.resolve({ error: etat.erreurEcriture })
      },
      // La lecture passe par `lireTout` (voir lib/lectureComplete.ts) : le faux client doit donc
      // honorer `range` et ANNONCER un `count`. Sans compte annoncé, toute lecture se déclarerait
      // incomplète et le test vérifierait autre chose que ce qu'il croit.
      select: () => {
        const predicats: ReturnType<typeof predicatEq>[] = []
        const chaine: Record<string, unknown> = {}
        Object.assign(chaine, {
          eq: (colonne: string, valeur: unknown) => { predicats.push(predicatEq(colonne, valeur)); return chaine },
          order: () => chaine,
          range: () => chaine,
          then: (suite: (r: unknown) => unknown) => {
            const lignes = filtrer(etat.lignes, predicats)
            return Promise.resolve(
              etat.erreurLecture
                ? { data: null, error: etat.erreurLecture, count: null }
                : { data: lignes, error: null, count: lignes.length },
            ).then(suite)
          },
        })
        return chaine
      },
    }),
  },
  }
})

const { enregistrerControleReleve, chargerRelevesIncoherents, chargerControlesReleves } = await import('./controlesReleves')

const controle = (o: Partial<ControleSolde> = {}): ControleSolde => ({
  soldeInitial: 8270.84, soldeFinal: 20023.55, sommeMouvements: 17112.71,
  attendu: 25383.55, ecart: 5359, coherent: false,
  dateInitiale: '2025-01-01', dateFinale: '2025-12-31', ...o,
})

beforeEach(() => {
  etat.appels = []
  etat.erreurEcriture = null
  etat.erreurLecture = null
  etat.lignes = []
})

describe('enregistrerControleReleve', () => {
  it('écrit le contrôle avec sa période et son écart', () => {
    // Les chiffres sont ceux du relevé réel du dossier de test : c'est cet écart de 5 359,00 € que
    // l'ancienne alerte annonçait puis détruisait au premier clic.
    return enregistrerControleReleve('d1', 'releve-2025.csv', controle(), null).then(() => {
      expect(etat.appels[0].ligne).toMatchObject({
        dossier_id: 'd1', source_fichier: 'releve-2025.csv',
        solde_initial: 8270.84, solde_final: 20023.55, ecart: 5359, coherent: false,
        periode_debut: '2025-01-01', periode_fin: '2025-12-31',
      })
    })
  })

  it('baissé, la convention du solde n’est jamais nommée, même donnée (REL-BQ1 : la colonne n’existe pas avant sa migration)', async () => {
    await enregistrerControleReleve('d1', 'releve-2025.csv', controle(), null, 'matin')
    await enregistrerControleReleve('d1', 'releve-2025.csv', controle(), null)
    expect(etat.appels.map((a) => Object.keys(a.ligne as object).includes('convention_du_solde'))).toEqual([false, false])
  })

  it('levé, la convention du solde est toujours nommée : la donnée, sinon nulle (absente par défaut)', async () => {
    drapeauDeLaCouverture.leve = true
    try {
      await enregistrerControleReleve('d1', 'releve-2025.csv', controle(), null, 'veille_au_soir')
      await enregistrerControleReleve('d1', 'releve-2025.csv', controle(), null, null)
      await enregistrerControleReleve('d1', 'releve-2025.csv', controle(), null)
    } finally {
      drapeauDeLaCouverture.leve = false
    }
    expect(etat.appels.map((a) => (a.ligne as Record<string, unknown>).convention_du_solde)).toEqual(['veille_au_soir', null, null])
    expect(etat.appels.every((a) => Object.keys(a.ligne as object).includes('convention_du_solde'))).toBe(true)
  })

  it('baissé, l’empreinte du fichier n’est jamais nommée, même donnée (BANQUENEUF4 : la colonne n’existe pas avant sa migration)', async () => {
    await enregistrerControleReleve('d1', 'releve-2025.csv', controle(), null, null, 'ab'.repeat(32))
    await enregistrerControleReleve('d1', 'releve-2025.csv', controle(), null)
    expect(etat.appels.map((a) => Object.keys(a.ligne as object).includes('empreinte_du_fichier'))).toEqual([false, false])
  })

  it('levé, l’empreinte est toujours nommée : la donnée, sinon nulle — et nulle aussi hors de la forme que la base garde', async () => {
    drapeauDeLEmpreinte.leve = true
    const empreinte = '0123456789abcdef'.repeat(4)
    try {
      await enregistrerControleReleve('d1', 'releve-2025.csv', controle(), null, null, empreinte)
      await enregistrerControleReleve('d1', 'releve-2025.csv', controle(), null, 'matin', null)
      await enregistrerControleReleve('d1', 'releve-2025.csv', controle(), null)
      // Des majuscules, une longueur fausse : la contrainte refuserait la ligne, et le contrôle entier avec elle.
      await enregistrerControleReleve('d1', 'releve-2025.csv', controle(), null, null, empreinte.toUpperCase())
      await enregistrerControleReleve('d1', 'releve-2025.csv', controle(), null, null, empreinte.slice(1))
    } finally {
      drapeauDeLEmpreinte.leve = false
    }
    expect(etat.appels.map((a) => (a.ligne as Record<string, unknown>).empreinte_du_fichier)).toEqual([empreinte, null, null, null, null])
    expect(etat.appels.every((a) => Object.keys(a.ligne as object).includes('empreinte_du_fichier'))).toBe(true)
    // Le même upsert : réimporter le même nom remplace l'empreinte avec le contrôle.
    expect(etat.appels.every((a) => a.methode === 'upsert' && a.onConflict === 'dossier_id,source_fichier')).toBe(true)
  })

  it('sans compte connu, ne nomme pas la colonne du compte (MCB2 : drapeau baissé, elle n’existe pas encore)', async () => {
    await enregistrerControleReleve('d1', 'releve-2025.csv', controle(), null)
    expect(Object.keys(etat.appels[0].ligne as object)).not.toContain('compte_bancaire_id')
  })

  it('avec le compte du relevé, l’écrit sur le contrôle (MCB2)', async () => {
    await enregistrerControleReleve('d1', 'releve-2025.csv', controle(), 'cb-2')
    expect(etat.appels[0].ligne).toMatchObject({ dossier_id: 'd1', source_fichier: 'releve-2025.csv', compte_bancaire_id: 'cb-2' })
  })

  it('remplace le contrôle quand le même fichier est réimporté', async () => {
    // Sans `onConflict`, réimporter un relevé empilerait un second contrôle et l'écran annoncerait
    // deux relevés en écart là où il n'y en a qu'un.
    await enregistrerControleReleve('d1', 'releve-2025.csv', controle(), null)
    expect(etat.appels[0].methode).toBe('upsert')
    expect(etat.appels[0].onConflict).toBe('dossier_id,source_fichier')
  })

  it('passe par le même upsert quand le relevé n’a pas de nom de fichier', async () => {
    // Pas de branche séparée : la contrainte unique est TOTALE, et deux NULL n'étant jamais égaux en
    // SQL, un relevé sans nom ne conflictue avec rien et s'insère. Une branche `insert` dédiée aurait
    // été du code mort à maintenir.
    await enregistrerControleReleve('d1', null, controle(), null)
    expect(etat.appels[0].methode).toBe('upsert')
    expect(etat.appels[0].ligne).toMatchObject({ source_fichier: null })
  })

  it('n’échoue jamais l’import quand l’écriture du contrôle échoue', async () => {
    // Best-effort assumé : le garde-fou ne doit pas détruire ce qu'il garde. L'échec est journalisé,
    // jamais avalé en silence.
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {})
    etat.erreurEcriture = { message: 'permission denied' }
    // Le refus est RENDU, pour que l'écran d'import le dise (relecture du 12/12/2026) ; une écriture réussie rend `null`.
    await expect(enregistrerControleReleve('d1', 'x.csv', controle(), null)).resolves.toBe('permission denied')
    expect(journal).toHaveBeenCalled()
    journal.mockRestore()
  })
})

describe('chargerRelevesIncoherents', () => {
  it('rend les relevés en écart', async () => {
    etat.lignes = [{ id: 'c1', dossier_id: 'd1', ecart: 5359, coherent: false }]
    expect(await chargerRelevesIncoherents('d1')).toHaveLength(1)
  })

  it('lève quand la lecture échoue, au lieu de répondre « aucun écart »', async () => {
    // Le piège déjà rencontré ailleurs dans ce projet : un `data` nul est indiscernable d'un « rien
    // trouvé ». Rendre une liste vide ferait passer une lecture refusée pour un dossier sain — soit
    // exactement le silence que ce contrôle existe pour rompre.
    etat.erreurLecture = { message: 'permission denied', code: '42501' }
    // Le message porte désormais le motif rendu par `lireTout`, et il doit continuer de citer la
    // cause réelle : un refus RLS qui ressort en « lecture incomplète » sans dire pourquoi
    // n'apprendrait rien à qui le lit. Depuis le 12/12/2026, la cause est le CODE de l'erreur, jamais
    // le message du moteur (anglais, et nom de la table).
    await expect(chargerRelevesIncoherents('d1')).rejects.toThrow('Lecture des contrôles de relevé incomplète')
    await expect(chargerRelevesIncoherents('d1')).rejects.toThrow('la base n’a pas rendu la suite de la liste, code 42501')
    await expect(chargerRelevesIncoherents('d1')).rejects.not.toThrow('permission denied')
  })
})

describe('Filet du 01/01/2027 — les contrôles lus sont ceux du dossier (filet-controles-releves#1)', () => {
  // Sous la RLS, le chef lit les contrôles de TOUS les dossiers de son cabinet : sans le filtre sur le dossier, le relevé
  // incohérent d'un dossier d'essai (5 359,00 € d'écart) retiendrait la validation du dossier réel (`releve-incoherent`).
  const DEUX_DOSSIERS = [
    { id: 'c1', dossier_id: 'd1', coherent: true, ecart: 0 },
    { id: 'c2', dossier_id: 'd2', coherent: false, ecart: 5359 },
  ]

  it('chargerControlesReleves ne rend que les contrôles du dossier lu', async () => {
    etat.lignes = DEUX_DOSSIERS
    expect((await chargerControlesReleves('d1')).map((r) => r.id)).toEqual(['c1'])
    expect((await chargerControlesReleves('d2')).map((r) => r.id)).toEqual(['c2'])
  })

  it('chargerRelevesIncoherents ne rend pas le relevé en écart d’un autre dossier', async () => {
    etat.lignes = DEUX_DOSSIERS
    expect(await chargerRelevesIncoherents('d1')).toEqual([])
    expect((await chargerRelevesIncoherents('d2')).map((r) => r.id)).toEqual(['c2'])
  })
})
