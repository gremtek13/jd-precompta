import { describe, expect, it } from 'vitest'
import { lireTout } from './lectureComplete'

// Faux serveur paginé. `plafond` est le nombre maximum de lignes qu'il accepte de rendre en une
// requête, quoi qu'on lui demande — c'est le « Max rows » de PostgREST, et c'est lui qui rend ce
// module nécessaire.
function serveur(total: number, plafond: number, options: { annonce?: boolean; echecA?: number } = {}) {
  const lignes = Array.from({ length: total }, (_, i) => ({ id: i }))
  const appels: [number, number][] = []
  return {
    appels,
    tranche(debut: number, fin: number) {
      appels.push([debut, fin])
      if (options.echecA != null && appels.length > options.echecA) {
        return Promise.resolve({ data: null, error: { message: 'connexion perdue' }, count: null })
      }
      const taille = Math.min(fin - debut + 1, plafond)
      return Promise.resolve({
        data: lignes.slice(debut, debut + taille),
        error: null,
        count: options.annonce === false ? null : total,
      })
    },
  }
}

describe('lireTout — une collection entière, et la preuve qu’elle l’est', () => {
  it('rend tout en une tranche quand la table tient dedans', async () => {
    const s = serveur(120, 500)
    const { lignes, complete, motif } = await lireTout(s.tranche, 500)
    expect(lignes).toHaveLength(120)
    expect(complete).toBe(true)
    expect(motif).toBeNull()
  })

  it('recolle les tranches successives', async () => {
    const s = serveur(1200, 500)
    const { lignes, complete } = await lireTout(s.tranche, 500)
    expect(lignes).toHaveLength(1200)
    expect(lignes[1199]).toEqual({ id: 1199 })
    expect(complete).toBe(true)
  })

  it('continue quand le PLAFOND du serveur est plus petit que la tranche demandée', async () => {
    // Le cas que le socle de sauvegarde ne sait pas traiter : il s'arrête sur une tranche courte,
    // puis refuse. Ici il faut continuer — une tranche courte ne prouve pas la fin de la table.
    const s = serveur(900, 300)
    const { lignes, complete } = await lireTout(s.tranche, 500)
    expect(lignes).toHaveLength(900)
    expect(complete).toBe(true)
    // On avance de ce qui a été RENDU : 0, 300, 600 — et pas une requête de plus, le compte
    // annoncé disant que le compte y est. Une tranche vide de confirmation serait un aller-retour
    // payé pour rien.
    expect(s.appels.map(([debut]) => debut)).toEqual([0, 300, 600])
  })

  it('dit incomplet quand le serveur s’arrête avant le total annoncé', async () => {
    // Le serveur annonce 900 et n'en rend que 300, puis plus rien. La liste n'est pas fausse, elle
    // est PARTIELLE — et c'est la seule chose qu'un appelant doive savoir.
    const lignes900 = Array.from({ length: 300 }, (_, i) => ({ id: i }))
    let appel = 0
    const { lignes, complete, motif } = await lireTout<{ id: number }>(() => {
      appel++
      return Promise.resolve({ data: appel === 1 ? lignes900 : [], error: null, count: 900 })
    }, 500)
    expect(lignes).toHaveLength(300)
    expect(complete).toBe(false)
    expect(motif).toContain('300 lignes lues sur 900')
  })

  it('dit incomplet quand la base n’annonce aucun total', async () => {
    // Sans compte annoncé, « il n'y a rien de plus » et « le serveur ne rend plus rien » sont
    // indiscernables : on ne peut donc pas se dire complet.
    const s = serveur(120, 500, { annonce: false })
    const { lignes, complete, motif } = await lireTout(s.tranche, 500)
    expect(lignes).toHaveLength(120)
    expect(complete).toBe(false)
    expect(motif).toContain("n'a pas annoncé de total")
  })

  it('rend ce qui a été lu, et le motif, quand une tranche échoue', async () => {
    const s = serveur(1200, 500, { echecA: 1 })
    const { lignes, complete, motif } = await lireTout(s.tranche, 500)
    expect(lignes).toHaveLength(500)
    expect(complete).toBe(false)
    expect(motif).toBe('lecture interrompue après 500 lignes : la base n’a pas rendu la suite de la liste, code inconnu')
    expect(motif).not.toContain('connexion perdue')
  })

  it('un refus de la base se dit en français avec son seul CODE, jamais le message du moteur', async () => {
    let appel = 0
    const tranche = async () => (appel++ === 0
      ? { data: [1], error: null, count: 3 }
      : { data: null, error: { message: 'permission denied for table memberships', code: '42501' }, count: null })
    const { lignes, complete, motif } = await lireTout(tranche, 1)
    expect([lignes, complete]).toEqual([[1], false])
    expect(motif).toBe('lecture interrompue après 1 ligne : la base n’a pas rendu la suite de la liste, code 42501')
    expect(motif).not.toMatch(/permission|denied|memberships/)
  })

  it('un code qui n’a pas la forme d’un code se dit « code inconnu », jamais recopié', async () => {
    for (const code of ['', 'a b', '42501; drop', 'x'.repeat(41), 42501, null, undefined, { c: 1 }]) {
      const { motif } = await lireTout(async () => ({ data: null, error: { message: 'refus', code }, count: null }))
      expect(motif, String(code)).toBe('lecture interrompue après 0 ligne : la base n’a pas rendu la suite de la liste, code inconnu')
    }
    const { motif } = await lireTout(async () => ({ data: null, error: { message: 'refus', code: 'PGRST_301' }, count: null }))
    expect(motif).toBe('lecture interrompue après 0 ligne : la base n’a pas rendu la suite de la liste, code PGRST_301')
  })

  it('une connexion coupée se dit en français, et qu’il suffit de relire, jamais le message du moteur', async () => {
    let appel = 0
    const tranche = async () => (appel++ === 0
      ? { data: [1, 2], error: null, count: 4 }
      : { data: null, error: { message: 'TypeError: Load failed' }, count: null })
    const { complete, motif } = await lireTout(tranche, 2)
    expect(complete).toBe(false)
    expect(motif).toBe('lecture interrompue après 2 lignes : la connexion à internet s’est coupée pendant la lecture : il suffit de relire, ou de recharger la page')
    expect(motif).not.toMatch(/TypeError|Load failed/)
  })

  describe('une liste qu’une écriture change entre deux tranches (lectures-socle#1, 01/01/2027)', () => {
    // Un serveur VIVANT : ses lignes restent triées par identifiant (le tri total), et `ecrire` passe entre deux tranches, au
    // rang d'appel donné — une autre session qui importe un relevé, `receive-email` qui dépose, un retrait. Chaque tranche
    // relit la table telle qu'elle est À CET INSTANT, comme PostgREST (une requête HTTP par tranche, aucun instantané commun).
    function serveurVivant(ids: number[], ecrire: (appel: number, table: number[]) => void) {
      const table = [...ids].sort((a, b) => a - b)
      const appels: [number, number][] = []
      return {
        appels,
        table,
        tranche(debut: number, fin: number) {
          ecrire(appels.length, table)
          table.sort((a, b) => a - b)
          appels.push([debut, fin])
          return Promise.resolve({ data: table.slice(debut, fin + 1).map((id) => ({ id })), error: null, count: table.length })
        },
      }
    }
    // 620 mouvements, d'identifiants 0, 10, 20… : la place d'en glisser d'autres avant la position 500.
    const SIX_CENT_VINGT = Array.from({ length: 620 }, (_, i) => i * 10)
    const ids = (lignes: { id: number }[]) => lignes.map((l) => l.id)

    it('une insertion avant la position lue : relue, la liste est celle d’un même instant — ni doublon, ni ligne neuve absente', async () => {
      // Le scénario du relecteur : 40 lignes neuves, dont 32 se rangent avant la position 500. Sans la relecture, la seconde
      // tranche rendait les positions 500 à 659 de la liste neuve, dont 32 déjà lues : 660 lignes, « complète », 32 doublons.
      const s = serveurVivant(SIX_CENT_VINGT, (appel, table) => {
        if (appel !== 1) return
        for (let k = 0; k < 32; k++) table.push(k * 10 + 5)
        for (let k = 0; k < 8; k++) table.push(6200 + k)
      })
      const { lignes, complete, motif } = await lireTout<{ id: number }>(s.tranche, 500)
      expect([complete, motif]).toEqual([true, null])
      expect(ids(lignes)).toEqual(s.table)
      expect(new Set(ids(lignes)).size).toBe(660)
    })

    it('une suppression avant la position lue : relue, la ligne retirée n’y est plus et celle qui a glissé y est', async () => {
      // Le compte passe de 620 à 619 et la longueur recollée lui est égale : la ligne 5000 glissait en position 499, déjà
      // dépassée, et la ligne 0, retirée, restait dans la liste.
      const s = serveurVivant(SIX_CENT_VINGT, (appel, table) => {
        if (appel === 1) table.splice(0, 1)
      })
      const { lignes, complete } = await lireTout<{ id: number }>(s.tranche, 500)
      expect(complete).toBe(true)
      expect(ids(lignes)).toEqual(s.table)
      expect(ids(lignes)).not.toContain(0)
      expect(ids(lignes)).toContain(5000)
    })

    it('un compte inchangé, mais une ligne déjà reçue qui revient (une insertion avant, une suppression après) : relue', async () => {
      const s = serveurVivant(SIX_CENT_VINGT, (appel, table) => {
        if (appel !== 1) return
        table.push(5)
        table.splice(table.indexOf(6190), 1)
      })
      const { lignes, complete } = await lireTout<{ id: number }>(s.tranche, 500)
      expect(complete).toBe(true)
      expect(ids(lignes)).toEqual(s.table)
      expect(new Set(ids(lignes)).size).toBe(620)
    })

    it('une liste qui change encore pendant la relecture se dit partielle, jamais complète — et la lecture s’arrête', async () => {
      // Une reprise qui dépose des centaines de pièces d'affilée : chaque passe voit la table grandir. Deux passes, pas une de
      // plus, puis l'aveu ; l'écran affiche son bandeau et ne commande rien.
      const s = serveurVivant(SIX_CENT_VINGT, (appel, table) => {
        if (appel % 2 === 1) table.push(-appel)
      })
      const { complete, motif } = await lireTout<{ id: number }>(s.tranche, 500)
      expect(complete).toBe(false)
      expect(motif).toBe('la liste a changé pendant la lecture, et encore pendant sa relecture : il suffit de relire, ou de recharger la page')
      expect(s.appels.map(([debut]) => debut)).toEqual([0, 500, 0, 500])
    })

    it('des lignes sans identifiant : le compte seul juge', async () => {
      let appel = 0
      const lot = (n: number, depart: number) => Array.from({ length: n }, (_, i) => ({ montant: depart + i }))
      const { lignes, complete } = await lireTout<{ montant: number }>(async (debut) => {
        appel++
        // Première passe : 3 annoncées, une quatrième arrivée avant la seconde tranche. Relecture : 4, stable.
        if (appel === 1) return { data: lot(2, 0), error: null, count: 3 }
        if (appel === 2) return { data: lot(2, 2), error: null, count: 4 }
        return { data: lot(Math.min(2, 4 - debut), debut), error: null, count: 4 }
      }, 2)
      expect(complete).toBe(true)
      expect(lignes).toEqual(lot(4, 0))
      expect(appel).toBe(4)
    })

    it('une lecture d’une seule tranche n’est jamais relue : une requête est un instantané', async () => {
      // Deux lignes de même identifiant DANS une tranche ne viennent pas d'une écriture concurrente : rien n'est jugé, la
      // lecture d'hier à l'octet.
      let appels = 0
      const { lignes, complete } = await lireTout<{ id: number }>(async () => {
        appels++
        return { data: [{ id: 1 }, { id: 1 }], error: null, count: 2 }
      })
      expect([lignes, complete, appels]).toEqual([[{ id: 1 }, { id: 1 }], true, 1])
    })

    it('une tranche refusée pendant la relecture se dit comme d’habitude, par son code', async () => {
      let appel = 0
      const { complete, motif } = await lireTout<{ id: number }>(async (debut) => {
        appel++
        if (appel === 3) return { data: null, error: { message: 'x', code: '42501' }, count: null }
        return { data: [{ id: debut }], error: null, count: appel === 1 ? 2 : 3 }
      }, 1)
      expect(complete).toBe(false)
      expect(motif).toBe('lecture interrompue après 0 ligne : la base n’a pas rendu la suite de la liste, code 42501')
    })
  })

  it('ne boucle pas indéfiniment sur un total annoncé trop grand', async () => {
    // Un compte annoncé plus grand que ce que le serveur rendra jamais : sans l'arrêt sur tranche
    // vide, la boucle ne se terminerait pas. Le test vaut autant par son verdict que par le fait
    // qu'il rende la main.
    const s = serveur(10, 500)
    const { lignes, complete } = await lireTout(
      (debut, fin) => s.tranche(debut, fin).then((r) => ({ ...r, count: 10_000 })),
      500,
    )
    expect(lignes).toHaveLength(10)
    expect(complete).toBe(false)
  })
})
