import { beforeAll, describe, expect, it } from 'vitest'
import { derniereDefinitionSql, fichiersPrepares } from '../test/schema'
import {
  IMPERATIFS, RENOMMES, TUTOIEMENT, dernieresDefinitions, juger, lire, litteraux,
  type Definition, type Exception, type Trouvaille,
} from '../test/refusDeLaBase'

// LES REFUS DES MIGRATIONS PRÉPARÉES (VOUV-Q1, suite du 04/12/2026) : registreDesRefusDeLaBase.test.ts ne lit que l'export
// `supabase/schema/` ; les préparées (`supabase/preparees/*.sql`, hors de `retour/`) sont des refus qui NAÎTRONT à leur collage.
// Ce test les lit de la même façon (la détection est celle de `src/test/refusDeLaBase.ts`, écrite une fois) : un refus NEUF
// d'une préparée qui tutoie est une faute dès aujourd'hui, pour ne pas reporter au registre un texte qu'on vient d'écrire.
//
// Chaque fichier se lit SEUL (les préparées se jouent seules ou en chaîne : une fonction qu'une autre remplace compte dans
// chacune). Les retours (`retour/`) ne sont pas lus : ils redisent le texte d'hier, que le registre de l'export garde.
//
// Une exception se range sous sa raison. « même texte que la production » : la préparée redit mot pour mot un refus qui vit déjà
// dans l'export — que le registre de l'export reprendra avec la migration du registre ; le changer ici seul le ferait diverger
// de l'écran, des essais et des retours. La forme à neuf de `changer_droits_acces` (B6a) en était une jusqu'à son collage (296) :
// rangée dans l'export, son refus est gardé par registreDesRefusDeLaBase.test.ts, et plus aucune préparée ne la redéfinit. De même
// `repondre_a_la_demande`, que B6c reprenait au mot près (le client seul l'appelle, et le client se tutoie) jusqu'à son
// application (297) : ses deux exceptions sont tombées avec elle. La préparée 42 (RL1, 08/12/2026) en portait une de nouveau :
// `garder_montants_a_la_validation`, reprise pour lire les lignes nettes de leur remise, redisait son refus d'hier au mot près —
// tombée avec son collage (311, 10/12/2026) : rangée dans l'export, la fonction n'est plus redéfinie par aucune préparée.

const MEME_TEXTE = 'même texte que la production : repris avec la migration du registre'
const RENOMME = 'libellé renommé à l\'écran (LIB-Q6) : même texte que la production, repris avec la migration du registre'

// Aucune du 10 au 14/12/2026 : le « change son statut de TVA » de `garder_montants_a_la_validation` (FACT2-Q2, en production
// depuis 278), que la préparée 42 (RL1) redisait mot pour mot, s'est rangé dans l'export avec elle (311). Le registre de l'export
// le garde (registreDesRefusDeLaBase.test.ts).
// Le 14/12/2026, la préparée 49 (CAISSE-NUM, `numero_de_la_facture_tu_au_client`) en a porté sept le temps d'une journée : elle
// redisait `regler_piece_par_la_caisse`, ses six refus d'hier au mot près et son refus neuf, qui ne se dit qu'au client « Caisse »
// sans « Ventes ». Appliquée par l'outil le même jour (318) et rangée dans l'export, ses sept exceptions sont tombées avec elle :
// le registre de l'export garde les six d'hier (« à reprendre ») et reçoit la phrase neuve sous « client seul ».
// Le 18/12/2026, la préparée 57 (`verrou_de_la_piece_reglee`) en a porté trois : elle redisait `regler_pieces_par_mouvement` au
// mot près, une seule instruction ajoutée (le verrou partagé des pièces de ses parts). Collée par le cabinet le 24/12/2026 (333) et
// rangée dans l'export, ses trois exceptions sont tombées avec elle : le registre de l'export garde ces refus « à reprendre ».
// Depuis le 25/12/2026, la préparée 74 (CAISSE74, `caisse_hors_des_pieces_reglees_par_le_releve`) redit `regler_piece_par_la_caisse` :
// ses six refus d'hier et la phrase de la 49 au mot près (le registre de l'export les garde) ; et ses deux refus neufs, qui ne se
// disent qu'au client (`qui_ecrit_la_caisse` rend « client »), le cabinet recevant les siens au vouvoiement — le client se tutoie.
// Rangée dans l'export, ses exceptions tombent avec elle, et le registre de l'export reçoit les deux phrases neuves sous « client seul ».
const CLIENT_SEUL = 'client seul : tutoiement conforme à NEUF-Q4 (A), à garder'
// Depuis le 25/12/2026, la préparée 122 (COURSES122, `courses_de_la_chronologie_et_des_demandes`) redit deux fonctions de la
// production au mot près, une instruction de plus chacune (un verrou) : `garder_signe_et_chronologie_a_la_validation`, son refus
// du total négatif (« établis un avoir », le texte de l'export, 279), et `repondre_a_la_demande`, ses deux refus au client — qui
// se tutoie (B6c, 297). Rangée dans l'export, ses exceptions tombent avec elle.
const EXCEPTIONS_TUTOIEMENT: readonly Exception[] = [
  { fonction: 'garder_signe_et_chronologie_a_la_validation', extrait: 'Le total TTC de cette facture est négatif', nombre: 1, raison: MEME_TEXTE },
  { fonction: 'repondre_a_la_demande', extrait: 'Cette demande est close : ton cabinet n\'attend plus de réponse.', nombre: 1, raison: MEME_TEXTE },
  { fonction: 'repondre_a_la_demande', extrait: 'Ce fichier n\'est pas un dépôt que tu as fait pour cette demande.', nombre: 1, raison: MEME_TEXTE },
  { fonction: 'regler_piece_par_la_caisse', extrait: 'pas une pièce de ce dossier : relis ses pièces.', nombre: 1, raison: MEME_TEXTE },
  { fonction: 'regler_piece_par_la_caisse', extrait: 'caisse, c\'est un achat : change d\'abord son type.', nombre: 1, raison: MEME_TEXTE },
  { fonction: 'regler_piece_par_la_caisse', extrait: 'l\'encaissement en espèces de la facture.', nombre: 1, raison: MEME_TEXTE },
  { fonction: 'regler_piece_par_la_caisse', extrait: 'dépasseraient son montant : relis ses paiements.', nombre: 1, raison: MEME_TEXTE },
  { fonction: 'regler_piece_par_la_caisse', extrait: 'ne s\'équilibrerait pas. Vérifie le montant de tes espèces, ou demande à ton cabinet.', nombre: 1, raison: MEME_TEXTE },
  { fonction: 'regler_piece_par_la_caisse', extrait: '% € — ou corrige d\'abord le montant de la pièce.', nombre: 1, raison: MEME_TEXTE },
  { fonction: 'regler_piece_par_la_caisse', extrait: 's\'enregistre sur la facture, par ton cabinet.', nombre: 1, raison: MEME_TEXTE },
  { fonction: 'regler_piece_par_la_caisse', extrait: 'Si tu l\'as vraiment réglée en espèces, dis-le à ton cabinet.', nombre: 1, raison: CLIENT_SEUL },
  { fonction: 'regler_piece_par_la_caisse', extrait: 'au-delà de son montant : vérifie le montant de tes espèces, ou demande à ton cabinet.', nombre: 1, raison: CLIENT_SEUL },
  // Depuis le 25/12/2026, la préparée 140 (REFUSSANSTIERS, `refus_sans_tiers`, PATIENT-SQL-Q1) redit `regler_pieces_par_mouvement`
  // au mot près, sauf la pièce de deux refus, nommée par sa date et son montant au lieu de son tiers : ses trois refus qui tutoient
  // le cabinet sont ceux de la production (333, le registre de l'export les garde « à reprendre »), la fin de leurs phrases intacte.
  // Rangée dans l'export, ses exceptions tombent avec elle.
  { fonction: 'regler_pieces_par_mouvement', extrait: 'personnel : annule d\'abord ce classement.', nombre: 1, raison: MEME_TEXTE },
  { fonction: 'regler_pieces_par_mouvement', extrait: 'pièce figure deux fois : réunis ses parts en une.', nombre: 1, raison: MEME_TEXTE },
  { fonction: 'regler_pieces_par_mouvement', extrait: 'lu : saisis-le avant de la régler avec d\'autres.', nombre: 1, raison: MEME_TEXTE },
]
// Le « ignorer » de `valider_exercice` : la phrase redit celle de la production. Le « (BNC, 2035) » de l'inventaire (INV2, INV4,
// INV3, six fonctions) n'est plus une exception depuis le 04/12/2026 : ces fonctions ne vivent pas en production, leur refus a
// reçu les mots de LIB-Q3 dans les trois préparées, leurs essais et `lib/inventaire.ts`, les empreintes reportées.
const EXCEPTIONS_RENOMMES: readonly Exception[] = [
  { fonction: 'valider_exercice', extrait: 'à traiter : les ignorer avant la validation.', nombre: 1, raison: RENOMME },
  // La préparée 140 : le « virement personnel » de la production (333), au mot près.
  { fonction: 'regler_pieces_par_mouvement', extrait: 'personnel : annule d\'abord ce classement.', nombre: 1, raison: RENOMME },
]

function lirePrepares(): Definition[] {
  return fichiersPrepares().flatMap((f) => dernieresDefinitions([f]))
}

describe('les refus des migrations préparées vouvoient le cabinet', () => {
  let nombreDeFichiers = 0
  let definitions: Definition[] = []
  let tutoyants: Trouvaille[] = []
  let renommes: Trouvaille[] = []
  beforeAll(() => {
    nombreDeFichiers = fichiersPrepares().length
    definitions = lirePrepares()
    tutoyants = lire(definitions, [TUTOIEMENT, IMPERATIFS])
    renommes = lire(definitions, [RENOMMES])
  })

  it('le relevé part de TOUTES les préparées et n’est pas aveugle (plancher)', () => {
    // Dix fichiers et 55 définitions depuis que les quatre migrations de la sortie d'un bien (26, 30, 33, 34) sont rangées dans
    // l'export avec leur application : leurs refus vivent désormais au registre de l'export.
    expect(nombreDeFichiers).toBeGreaterThanOrEqual(10)
    expect(definitions.length).toBeGreaterThanOrEqual(55)
    // Plus aucune préparée ne tutoie depuis que la 49 (CAISSE-NUM) est rangée dans l'export (318), comme après la 42 (RL1, 311),
    // et la 57 (333), qui redisait des refus d'hier au mot près : ni plus ni moins de fonctions que celles que nomment les
    // exceptions ; le scanner mord (plus bas).
    expect([...new Set(tutoyants.map((t) => t.fonction))].sort()).toEqual([...new Set(EXCEPTIONS_TUTOIEMENT.map((e) => e.fonction))].sort())
    expect(renommes.some((t) => t.fonction === 'valider_exercice' && /ignorer/i.test(t.texte))).toBe(true)
    // L'inventaire est lu (ses six fonctions, dans leurs trois préparées) : son refus en trésorerie n'échappe pas au relevé.
    for (const f of ['enregistrer_operation_inventaire', 'retirer_operation_inventaire', 'enregistrer_provision', 'retirer_provision',
      'enregistrer_evaluation_provision', 'declarer_inventaire']) {
      expect(definitions.some((d) => d.fonction === f && d.texte.includes('un dossier tenu en comptabilité de trésorerie')), f).toBe(true)
    }
  })

  it('aucun refus de préparée qui tutoie hors des exceptions, et chaque exception garde son nombre exact', () => {
    expect(juger(tutoyants, EXCEPTIONS_TUTOIEMENT)).toEqual([])
  })

  it('aucun libellé renommé à l’écran dans une préparée hors des exceptions', () => {
    expect(juger(renommes, EXCEPTIONS_RENOMMES)).toEqual([])
  })

  it('chaque exception nomme une fonction lue et un extrait présent dans un de ses littéraux', () => {
    for (const [liste, trouvees] of [[EXCEPTIONS_TUTOIEMENT, tutoyants], [EXCEPTIONS_RENOMMES, renommes]] as const) {
      for (const e of liste) {
        expect(trouvees.some((t) => t.fonction === e.fonction && t.chaine.includes(e.extrait)), `${e.fonction} « ${e.extrait} »`).toBe(true)
        expect(e.nombre, e.extrait).toBeGreaterThan(0)
      }
    }
  })

  it('`garder_montants_a_la_validation` a quitté les préparées (la 42 rangée dans l’export, 311), son refus dans l’export', () => {
    expect(fichiersPrepares().some((f) => f.chemin.endsWith('_remises_des_lignes.sql'))).toBe(false)
    expect(definitions.some((d) => d.fonction === 'garder_montants_a_la_validation')).toBe(false)
    expect(litteraux(derniereDefinitionSql('garder_montants_a_la_validation')).some((c) => c.includes(': change'))).toBe(true)
  })

  it('la 49 a quitté les préparées (rangée dans l’export, 318), sa phrase neuve dans l’export ; seule la 74 redit `regler_piece_par_la_caisse`', () => {
    expect(fichiersPrepares().some((f) => f.chemin.endsWith('_numero_de_la_facture_tu_au_client.sql'))).toBe(false)
    expect([...new Set(definitions.filter((d) => d.fonction === 'regler_piece_par_la_caisse').map((d) => d.fichier.replace(/^.*supabase\/preparees\//, '')))])
      .toEqual(['20261225100000_caisse_hors_des_pieces_reglees_par_le_releve.sql'])
    expect(litteraux(derniereDefinitionSql('regler_piece_par_la_caisse')).some((c) => c.includes('s\'enregistre sur la facture, par ton cabinet.'))).toBe(true)
  })

  it('la 57 a quitté les préparées (rangée dans l’export, 333), ses refus dans l’export ; seule la 140 redit `regler_pieces_par_mouvement`', () => {
    expect(fichiersPrepares().some((f) => f.chemin.endsWith('_verrou_de_la_piece_reglee.sql'))).toBe(false)
    expect([...new Set(definitions.filter((d) => d.fonction === 'regler_pieces_par_mouvement').map((d) => d.fichier.replace(/^.*supabase\/preparees\//, '')))])
      .toEqual(['20261226140000_refus_sans_tiers.sql'])
    expect(litteraux(derniereDefinitionSql('regler_pieces_par_mouvement')).some((c) => c.includes('personnel : annule d\'abord ce classement.'))).toBe(true)
  })

  it('la forme à neuf de `changer_droits_acces` a quitté les préparées (B6a rangée dans l’export, 296)', () => {
    expect(fichiersPrepares().some((f) => f.chemin.endsWith('case_dossier_de_l_acces.sql'))).toBe(false)
    expect(definitions.some((d) => d.fonction === 'changer_droits_acces')).toBe(false)
  })

  it('`repondre_a_la_demande` aussi (B6c rangée dans l’export, 297) — redite depuis par la seule 122, au mot près', () => {
    expect(fichiersPrepares().some((f) => f.chemin.endsWith('lectures_du_client_resserrees.sql'))).toBe(false)
    expect(fichiersPrepares().filter((f) => dernieresDefinitions([f]).some((d) => d.fonction === 'repondre_a_la_demande'))
      .map((f) => f.chemin.split('/').pop())).toEqual(['20261226100000_courses_de_la_chronologie_et_des_demandes.sql'])
  })
})

describe('le scanner des préparées mord (défaut planté)', () => {
  it('un refus neuf d’une préparée qui tutoie est une faute, une exception qui ne s’applique plus aussi', () => {
    const f = { chemin: 'planté.sql', texte: "create or replace function public.f() returns void language plpgsql as $$\nbegin\nraise exception 'Les exercices ont changé depuis leur lecture. Relis-les.';\nend\n$$;\n" }
    const trouvees = lire(dernieresDefinitions([f]), [TUTOIEMENT, IMPERATIFS])
    expect(juger(trouvees, [])).toHaveLength(1)
    const e: Exception = { fonction: 'f', extrait: 'Relis-les', nombre: 1, raison: MEME_TEXTE }
    expect(juger(trouvees, [e])).toEqual([])
    expect(juger([], [e])).toHaveLength(1)
  })

  it('un refus neuf d’une préparée qui porte « (BNC, 2035) » est une faute', () => {
    const f = { chemin: 'planté.sql', texte: "create or replace function public.g() returns void language plpgsql as $$\nbegin\nraise exception '%', 'L’inventaire ne s’écrit qu’en comptabilité d’engagement : un dossier en trésorerie (BNC, 2035) n’en reçoit aucun.';\nend\n$$;\n" }
    const trouvees = lire(dernieresDefinitions([f]), [RENOMMES])
    expect(trouvees.map((t) => t.texte)).toEqual(['(BNC, 2035)'])
    expect(juger(trouvees, [])).toHaveLength(1)
  })
})
