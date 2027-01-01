import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reglerPieceSurBanque } from './reglementBanque'
import type { LigneBancaire, Piece } from './types'

// LE CHEMIN D'ÉCRITURE, et il n'était gardé par rien — c'est une mutation qui l'a dit : « aucun
// alignement en euros » (le code tel qu'il était avant la décision du 23/09/2026) laissait les
// seize tests du chantier au VERT. Le CALCUL était couvert (alignementBanque.test.ts), le SIGNAL
// aussi (les deux écrans) ; ce que personne ne vérifiait est que la pièce soit réellement écrite.
// `base` : les pièces en base, chacune posée par `piece()` ; la mise à jour y APPLIQUE ses filtres (audit du 28/11/2026).
const faux = vi.hoisted(() => ({ maj: [] as Record<string, unknown>[], erreur: null as unknown, base: new Map<string, Record<string, unknown>>() }))

vi.mock('./supabase', () => ({
  supabase: {
    from: (table: string) => {
      if (table !== 'pieces') throw new Error(`Table non attendue dans ce test : ${table}`)
      return {
        update: (payload: Record<string, unknown>) => {
          faux.maj.push(payload)
          const predicats: ((l: Record<string, unknown>) => boolean)[] = []
          const chaine = {
            eq: (c: string, v: unknown) => { predicats.push((l) => l[c] === v); return chaine },
            is: (c: string, v: null) => { predicats.push((l) => v === null && l[c] == null); return chaine },
            select: () => chaine,
            maybeSingle: () => {
              if (faux.erreur) return Promise.resolve({ data: null, error: faux.erreur })
              const visee = [...faux.base.values()].find((l) => predicats.every((p) => p(l)))
              if (visee) Object.assign(visee, payload)
              return Promise.resolve({ data: visee ? { id: visee.id } : null, error: null })
            },
          }
          return chaine
        },
      }
    },
  },
}))

function piece(o: Partial<Piece> = {}): Piece {
  const p: Piece = {
    id: 'p1', dossier_id: 'd1', uploaded_by: null, source: 'upload',
    storage_path: 'd1/f.pdf', nom_fichier: 'f.pdf', storage_hash: null,
    date_piece: '2026-03-10', tiers: 'Fournisseur', montant_ht: 100, montant_tva: 20,
    montant_ttc: 120, devise: 'EUR', montant_devise: null, taux_change: null,
    conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'achat',
    statut: 'validee', confiance: null, superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null,
    identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, vente_hors_des_factures: false,
    created_at: '2026-03-10T09:00:00Z', updated_at: '2026-03-10T09:00:00Z', ...o,
  }
  faux.base.set(p.id, { ...p })
  return p
}

function ligne(montant: number): LigneBancaire {
  return {
    id: 'l1', dossier_id: 'd1', compte_bancaire_id: 'cb-essai', date: '2026-03-12', montant,
    libelle: 'PRLV FOURNISSEUR', libelle_brut: null, statut: 'rapprochee',
    piece_id: 'p1', cotisation_id: null, categorie_id: null, taux_tva: null, prelevement_personnel: false, source_fichier: null,
    emprunt_id: null, emprunt_echeance: null, emprunt_interets: null, emprunt_assurance: null, ventilee: false, reglement_groupe: false, compte_bilan: null, declaration_tva_id: null, id_externe: null,
    created_at: '2026-03-12T09:00:00Z',
    encaissements_de_factures: false,
  }
}

beforeEach(() => { faux.maj = []; faux.erreur = null })

describe('reglerPieceSurBanque — une pièce en euros', () => {
  it('aligne la pièce sur le débit réel quand l’écart tient sous le seuil', async () => {
    const rendue = await reglerPieceSurBanque(piece(), [ligne(-120.06)])

    expect(faux.maj).toHaveLength(1)
    expect(faux.maj[0].montant_ttc).toBeCloseTo(120.06, 10)
    expect(rendue.piece.montant_ttc).toBeCloseTo(120.06, 10)
  })

  // UNE PIÈCE EN EUROS N'A AUCUN TAUX DE CHANGE, et lui en écrire un la ferait passer pour
  // convertie — donc afficher un cours qui n'a jamais existé sur un document en euros.
  it('n’écrit ni taux de change ni source de conversion', async () => {
    const rendue = await reglerPieceSurBanque(piece(), [ligne(-120.06)])

    expect(faux.maj[0]).not.toHaveProperty('taux_change')
    expect(faux.maj[0]).not.toHaveProperty('conversion_source')
    expect(rendue.piece.conversion_source).toBeNull()
  })

  // GARDE SYMÉTRIQUE — sans elle, « on aligne » serait satisfait par une fonction qui écrase
  // TOUJOURS, y compris sur un paiement partiel, ce que toute cette décision existe pour éviter.
  it('n’écrit RIEN sur un écart large : un paiement partiel n’est pas une erreur de saisie', async () => {
    const rendue = await reglerPieceSurBanque(piece({ montant_ttc: 1000, montant_ht: null, montant_tva: null }), [ligne(-500)])

    expect(faux.maj).toHaveLength(0)
    expect(rendue.piece.montant_ttc).toBe(1000)
  })

  it('n’écrit rien quand les montants sont déjà identiques', async () => {
    await reglerPieceSurBanque(piece(), [ligne(-120)])
    expect(faux.maj).toHaveLength(0)
  })

  // Le chemin d'origine, inchangé et sans seuil : le montant posé au taux BCE n'est qu'un
  // provisoire, donc le débit réel le remplace quel que soit l'écart.
  it('garde le chemin DEVISE sans seuil, avec son taux', async () => {
    const rendue = await reglerPieceSurBanque(
      piece({ devise: 'USD', montant_devise: 140, montant_ttc: 120, montant_ht: null, montant_tva: null }),
      [ligne(-131.2)],
    )

    expect(faux.maj).toHaveLength(1)
    expect(faux.maj[0].taux_change).toBeDefined()
    expect(faux.maj[0].conversion_source).toBe('banque')
    expect(rendue.piece.conversion_source).toBe('banque')
  })

  // PAYÉE EN PLUSIEURS FOIS, ELLE SE RÈGLE SUR LE TOTAL. Réglée sur un paiement seul, une pièce de 40 € payée 20 +
  // 19,99 gardait un centime que rien n'écrit — son écriture déséquilibrée, la validation de son exercice refusée.
  it('aligne la pièce sur le TOTAL de ses paiements quand il tient sous le seuil', async () => {
    const quarante = piece({ montant_ht: 33.33, montant_tva: 6.67, montant_ttc: 40 })
    const rendue = await reglerPieceSurBanque(quarante, [ligne(-20), ligne(-19.99)])

    expect(faux.maj).toHaveLength(1)
    expect(faux.maj[0]).toMatchObject({ montant_ttc: 39.99, montant_tva: 6.67, montant_ht: 33.32 })
    expect(rendue.piece.montant_ttc).toBe(39.99)
  })

  // GARDE SYMÉTRIQUE : un paiement seul, quand d'autres la paient aussi, n'en est qu'une fraction — rien ne bouge
  // quand le total fait la pièce, ni quand il en reste à payer au-delà du seuil.
  it('ne l’aligne pas sur un paiement seul : le total fait foi', async () => {
    await reglerPieceSurBanque(piece({ montant_ht: 33.33, montant_tva: 6.67, montant_ttc: 40 }), [ligne(-20), ligne(-20)])
    await reglerPieceSurBanque(piece({ montant_ttc: 1000, montant_ht: null, montant_tva: null }), [ligne(-500), ligne(-300)])
    expect(faux.maj).toHaveLength(0)
  })

  it('n’écrit rien quand les paiements s’annulent', async () => {
    await reglerPieceSurBanque(piece(), [ligne(-120), ligne(120)])
    expect(faux.maj).toHaveLength(0)
  })

  // En DEVISE, la pièce passe au total payé : réglée sur son seul dernier paiement, elle n'en valait qu'une part.
  it('règle une pièce en devise payée en deux fois sur le total des deux débits', async () => {
    const rendue = await reglerPieceSurBanque(
      piece({ devise: 'USD', montant_devise: 140, montant_ttc: 120, montant_ht: null, montant_tva: null }),
      [ligne(-60), ligne(-71.2)],
    )
    expect(faux.maj).toHaveLength(1)
    expect(faux.maj[0].montant_ttc).toBe(131.2)
    expect(rendue.piece.conversion_source).toBe('banque')
  })

  // Le total se prend au centime : additionnés tels quels, 0,10 et 0,20 font 0,30000000000000004, et le taux d'une pièce
  // en devise se calculerait sur un débit que la banque n'a pas fait.
  it('calcule le taux d’une pièce en devise sur le total au centime', async () => {
    await reglerPieceSurBanque(
      piece({ devise: 'USD', montant_devise: 0.36, montant_ttc: 0.3, montant_ht: null, montant_tva: null }),
      [ligne(-0.1), ligne(-0.2)],
    )
    expect(faux.maj[0].taux_change).toBe(0.36 / 0.3)
  })

  // Non bloquant : le rapprochement lui-même est déjà écrit, donc remonter l'erreur ici déferait
  // un rapprochement correct. La pièce garde son montant d'origine.
  // AUDIT DU 28/11/2026 : les montants lus se retiennent. Corrigée depuis un autre onglet, la pièce était réalignée sur un
  // règlement calculé des montants d'avant, qui remplaçaient sans un mot la correction.
  it('une pièce corrigée depuis sa lecture n’est pas réalignée, et reste telle qu’on l’a lue', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const lue = piece()
    faux.base.get('p1')!.montant_ttc = 150
    const rendue = await reglerPieceSurBanque(lue, [ligne(-120.06)])
    expect(rendue.piece.montant_ttc).toBe(120)
    expect(faux.base.get('p1')!.montant_ttc).toBe(150)
  })

  it('rend la pièce intacte si l’écriture échoue, et rend le refus de la base à dire (sql-15#1)', async () => {
    faux.erreur = { code: '23514', message: 'Cette pièce porte une part personnelle : retirez-la avant de changer son montant, son type ou la date d\'un repas, puis posez-la de nouveau.' }
    const erreurs = vi.spyOn(console, 'error').mockImplementation(() => {})
    const rendue = await reglerPieceSurBanque(piece(), [ligne(-120.06)])
    expect(rendue.piece.montant_ttc).toBe(120)
    expect(rendue.nonAlignee).toMatch(/^Cette pièce porte une part personnelle/)
    expect(erreurs).not.toHaveBeenCalled()
  })

  // jourc-7#2, jourc-10#2, jourc-15#1 : une réponse perdue n'est pas un refus — la base a peut-être aligné la pièce. Elle ne se
  // dit pas « n'a pas suivi la banque » : elle se lève, pour que l'appelant dise « peut-être » et qu'un lot s'arrête.
  it('une coupure, ou une passerelle en panne, se lève au lieu d’être dite « n’a pas suivi »', async () => {
    faux.erreur = { code: '', message: 'TypeError: Failed to fetch' }
    await expect(reglerPieceSurBanque(piece({ montant_ttc: 40.01, montant_ht: null, montant_tva: null }), [ligne(-40)])).rejects.toBe(faux.erreur)
    faux.erreur = { code: '', message: '502 Bad Gateway' }
    await expect(reglerPieceSurBanque(piece({ montant_ttc: 40.01, montant_ht: null, montant_tva: null }), [ligne(-40)])).rejects.toBe(faux.erreur)
  })

  it('aligné, rien à dire', async () => {
    expect((await reglerPieceSurBanque(piece(), [ligne(-120.06)])).nonAlignee).toBeNull()
  })
})

// sql-15#1 : la garde `garder_part_personnelle` refuse de changer le TTC d'une pièce qui porte une part. Le rapprochement ne
// tente plus l'alignement (aucune mise à jour ne part) et rend la raison, que « Associer » et les lots disent.
describe('reglerPieceSurBanque — une pièce qui porte une part personnelle', () => {
  it('en devise : aucune mise à jour, la raison rendue', async () => {
    const usd = piece({
      devise: 'USD', montant_devise: 30, montant_ttc: 27.6, montant_ht: null, montant_tva: null,
      part_personnelle_raison: 'usage_mixte', part_personnelle_centimes: 1380,
    })
    const rendue = await reglerPieceSurBanque(usd, [ligne(-28.15)])
    expect(faux.maj).toHaveLength(0)
    expect(rendue.piece.montant_ttc).toBe(27.6)
    expect(rendue.nonAlignee).toMatch(/part personnelle, qui garde son TTC/)
  })

  // jourc-7#1, jourc-10#1 : en devise, un règlement se calcule même quand le débit tombe au centime sur le TTC. La garde
  // n'y refuse rien (le TTC ne change pas) : la mise à jour part, la pièce quitte son cours provisoire, rien n'est à dire.
  it('en devise, un débit égal au TTC : la mise à jour part (le taux, la source), rien à dire', async () => {
    const usd = piece({
      devise: 'USD', montant_devise: 30, montant_ttc: 27.6, montant_ht: null, montant_tva: null, conversion_source: 'bce',
      part_personnelle_raison: 'usage_mixte', part_personnelle_centimes: 1380,
    })
    const rendue = await reglerPieceSurBanque(usd, [ligne(-27.6)])
    expect(faux.maj).toHaveLength(1)
    expect(faux.maj[0]).toMatchObject({ montant_ttc: 27.6, conversion_source: 'banque' })
    expect(rendue.nonAlignee).toBeNull()
    expect(rendue.piece.conversion_source).toBe('banque')
  })

  it('en euros, sous le seuil : aucune mise à jour, la raison rendue ; au centime, rien à dire', async () => {
    const note = piece({ montant_ht: null, montant_tva: null, montant_ttc: 45.9, part_personnelle_raison: 'usage_mixte', part_personnelle_centimes: 2295 })
    expect((await reglerPieceSurBanque(note, [ligne(-45.93)])).nonAlignee).toMatch(/part personnelle/)
    expect((await reglerPieceSurBanque(note, [ligne(-45.9)])).nonAlignee).toBeNull()
    expect(faux.maj).toHaveLength(0)
  })
})

// jourc-23#1 : ce que l'écran dit d'une pièce qui n'a pas suivi la banque, les bancs de la répétition le disent aussi. Un appelant
// qui ne prend que `.piece` jette `nonAlignee` en silence : la passe serait moins bavarde que l'écran qu'elle rejoue.
describe('reglerPieceSurBanque — ses appelants lisent `nonAlignee`', () => {
  const fichiers = ['../pages/dossier/BanqueTab.tsx', '../../outils/repetition/parcoursEnBase.mts', '../../outils/repetition/retraitsEnBase.mts']
  it('aucun ne jette le résultat pour sa seule pièce, et chacun lit la raison', () => {
    for (const f of fichiers) {
      const texte = readFileSync(new URL(f, import.meta.url), 'utf8')
      expect(texte, f).toMatch(/reglerPieceSurBanque\(/)
      expect(texte, f).not.toMatch(/\(await reglerPieceSurBanque\([^\n]*\)\)\.piece/)
      expect(texte, f).toMatch(/nonAlignee/)
    }
  })
})
