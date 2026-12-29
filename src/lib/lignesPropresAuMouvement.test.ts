import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fichiersDuSchema, fichiersPrepares } from '../test/schema'

// LES LIGNES D'UN MOUVEMENT QUE LE RELEVÉ TOUCHE SONT SES LIGNES PROPRES (le lot de R1, chantier EC-Q3, ligne 28.6 ;
// migration `lignes_propres_au_mouvement`). Un mouvement libéré peut porter encore les lignes d'une vente facturée — la
// banque d'un encaissement contre-passé sans mouvement, celle de sa contre-passation, celles d'un encaissement retiré
// jusqu'à leur retrait —, qui ne s'écrivent et ne se retirent que par leurs deux fonctions (G5). Une fonction du relevé,
// ou le navigateur, qui supprimerait, jugerait ou vérifierait les lignes d'un mouvement en les comptant butait sur G5 (le
// mouvement ne se classait plus), ou refuserait à tort ; c'est le défaut que la migration a fermé dans les dix-huit
// fonctions du relevé, et `retirerContrepartieBanque` dans le navigateur.
//
// Ce garde-ci voit la PROCHAINE copie : il part de TOUTES les fonctions de l'export (la dernière définition de chacune,
// celle que la base exécute) et de tout le code du navigateur, pas d'une liste — une migration qui redéfinirait l'une
// des dix-huit depuis un corps d'avant (PC4 en reprendra), ou une fonction neuve qui supprimerait les lignes d'un
// mouvement, vire au rouge ici avant d'être collée. Un plancher distingue « aucune faute » d'un lecteur devenu aveugle.

const RACINE = new URL('../../', import.meta.url)

// La dernière définition de chaque fonction de l'export, quel que soit le délimiteur de son corps (comme celui de
// planComptable.test.ts) : le corps seul, ce que `pg_proc.prosrc` porte en base.
function dernieresDefinitions(fichiers: { texte: string }[] = fichiersDuSchema()): Map<string, string> {
  const corps = new Map<string, string>()
  for (const { texte } of fichiers) {
    for (const m of texte.matchAll(/create (?:or replace )?function public\.(\w+)\(/gi)) {
      const ouverture = /\bas\s+(\$\w*\$)/i.exec(texte.slice(m.index))
      if (!ouverture) throw new Error(`Corps de ${m[1]} introuvable dans le schéma exporté.`)
      const debut = m.index + ouverture.index + ouverture[0].length
      const fin = texte.indexOf(ouverture[1], debut)
      if (fin < 0) throw new Error(`Fin du corps de ${m[1]} introuvable dans le schéma exporté.`)
      corps.set(m[1], texte.slice(debut, fin))
    }
  }
  return corps
}

/** Les instructions d'un corps qui désignent des lignes d'écriture par leur mouvement (« ligne_bancaire_id = … » ou
 *  « in (…) ») — une suppression, une lecture, une insertion qui les recopierait ; jamais la liste de colonnes d'une
 *  insertion, ni un argument (`p_ligne_bancaire_id`), qui nomment le mouvement sans rien désigner. */
function instructionsSurLesLignesDUnMouvement(corps: string): string[] {
  return corps.split(';').filter((instruction) =>
    /\becritures_brouillon\b/.test(instruction) && /\bligne_bancaire_id\s*(?:=|in\s*\()/i.test(instruction))
}

/** Ce qu'une telle instruction doit écarter : les lignes d'une vente facturée, qui portent une facture ou un encaissement. */
function ecarteLaVenteFacturee(instruction: string): boolean {
  return /\bfacture_id\s+is\s+null\b/i.test(instruction) && /\bencaissement_id\s+is\s+null\b/i.test(instruction)
}

const DIX_HUIT = [
  'affecter_mouvement_bancaire', 'classer_virement_personnel', 'ecrire_mouvement_compte_bilan', 'rapprocher_cotisation',
  'rapprocher_declaration_tva', 'rapprocher_echeance_emprunt', 'regler_pieces_par_mouvement',
  'retirer_affectation_mouvement_bancaire', 'retirer_declaration_tva', 'retirer_echeance_emprunt',
  'retirer_mouvement_compte_bilan', 'retirer_rapprochement_cotisation', 'retirer_rapprochement_declaration_tva',
  'retirer_reglement_groupe', 'retirer_ventilation_mouvement_bancaire', 'retirer_virement_personnel',
  'supprimer_echeance_cotisation', 'ventiler_mouvement_bancaire',
]

// LES EXCEPTIONS, chacune avec sa raison et son nombre d'instructions. Les gardes des n° 61 et 62 (MOUV-DATE-Q1, MOUV-SUPPR-Q1,
// en production depuis le 20/12/2026, 330 et 332) ne touchent aucune ligne : elles REFUSENT de changer la date ou le montant d'un
// mouvement, ou de le supprimer, dès qu'une ligne du brouillon le cite — une ligne propre, d'une pièce OU d'une vente facturée
// (l'en-tête de la 61 le dit) : écarter les lignes d'une vente facturée ouvrirait le changement d'un mouvement qu'elles citent.
const JUGENT_TOUTE_LIGNE_SANS_RIEN_TOUCHER: Readonly<Record<string, number>> = {
  garder_date_et_montant_d_un_mouvement_ecrit: 1,
  garder_suppression_d_un_mouvement_lie: 1,
  // La n° 128 (`retrait_d_un_import_de_releve`, en production depuis le 29/12/2026, 348) recopie à la lettre le jugement de la 62 :
  // un mouvement que n'importe quelle ligne du brouillon cite est lié, et l'import ne se retire pas — elle juge, sans rien toucher.
  retirer_import_de_releve: 1,
}
// Le filet de la n° 75 (VALID-RAPP-Q1, en production depuis le 25/12/2026, 337) JUGE, sans rien toucher, les lignes d'UNE PIÈCE qui
// citent le mouvement : `e.piece_id = v_mouvement.piece_id`, la pièce que le mouvement rapproche (lue par une jointure sur `pieces`).
// Une égalité n'est jamais vraie sur une pièce nulle, et aucune ligne d'une vente facturée ne porte de pièce (`ecrire_vente_facturee`
// les écrit sans pièce, G5 refuse toute autre écriture) : la restriction que la règle du navigateur, plus bas, admet de même. Il compte
// toute l'écriture de cette pièce sur le mouvement, et seulement elle. Le nombre compte les seules instructions qui demandent
// l'exception : celles qui écartent la vente facturée suivent la règle — ainsi du second jugement que la préparée 131
// (`paiement_de_la_dette_reprise`, BIENREPRIS-Q1 (C)) ajoute à ce filet, le premier recopié à l'octet (le dernier `it` la range).
const JUGENT_LES_LIGNES_D_UNE_PIECE: Readonly<Record<string, number>> = {
  garder_rapprochements_des_pieces_a_la_validation: 1,
}

type Visee = { nom: string; instruction: string }
const viseesDe = (definitions: Map<string, string>): Visee[] => [...definitions].flatMap(([nom, corps]) =>
  instructionsSurLesLignesDUnMouvement(corps).map((instruction) => ({ nom, instruction })))
const fautesDe = (visees: Visee[]): string[] => visees.filter((v) => !ecarteLaVenteFacturee(v.instruction)
  && !(v.nom in JUGENT_TOUTE_LIGNE_SANS_RIEN_TOUCHER) && !(v.nom in JUGENT_LES_LIGNES_D_UNE_PIECE))
  .map((v) => `${v.nom} : ${v.instruction.replace(/\s+/g, ' ').trim().slice(0, 120)}`)

/** Les exceptions des gardes qui jugent les lignes d'une pièce, au nombre près ; aucune de leurs instructions n'écrit. */
function exceptionsDesPieces(visees: Visee[], definitions: Map<string, string>): void {
  for (const [nom, nombre] of Object.entries(JUGENT_LES_LIGNES_D_UNE_PIECE)) {
    const siennes = visees.filter((v) => v.nom === nom)
    const exceptees = siennes.filter((v) => !ecarteLaVenteFacturee(v.instruction))
    expect(exceptees, nom).toHaveLength(nombre)
    for (const v of siennes) expect(v.instruction, nom).not.toMatch(/\b(?:delete|insert|update)\b/i)
    for (const v of exceptees) {
      // La pièce, par une égalité, et aucune disjonction qui la contournerait.
      expect(v.instruction, nom).toMatch(/\be\.piece_id\s*=\s*v_mouvement\.piece_id\b/i)
      expect(v.instruction, nom).not.toMatch(/\bor\b/i)
    }
    expect(definitions.get(nom), nom).toMatch(/\bjoin\s+public\.pieces\s+p\s+on\s+p\.id\s*=\s*l\.piece_id\b/i)
  }
}

describe('les fonctions de la base ne touchent que les lignes propres d’un mouvement', () => {
  const definitions = dernieresDefinitions()
  const visees = viseesDe(definitions)

  it('chaque instruction qui désigne les lignes d’un mouvement écarte celles d’une vente facturée', () => {
    expect(fautesDe(visees)).toEqual([])
  })

  it('les exceptions, au nombre près : des gardes qui jugent, sans supprimer, écrire ni recopier', () => {
    for (const [nom, nombre] of Object.entries(JUGENT_TOUTE_LIGNE_SANS_RIEN_TOUCHER)) {
      const siennes = visees.filter((v) => v.nom === nom)
      expect(siennes, nom).toHaveLength(nombre)
      for (const v of siennes) {
        expect(v.instruction, nom).not.toMatch(/\b(?:delete|insert|update)\b/i)
        expect(v.instruction, nom).toMatch(/\bexists\s*\(\s*select\s+1\s+from\s+public\.ecritures_brouillon\b/i)
      }
    }
    exceptionsDesPieces(visees, definitions)
  })

  it('rangée d’avance, la préparée 131 (le filet repris et le paiement de la dette reprise) ne demande aucune exception de plus', () => {
    // L'export, plus elle : ce que la base exécutera le jour de son collage. Rangée, le filtre ne rend plus rien, et l'export seul
    // la porte — le test reste vrai.
    const simulees = dernieresDefinitions([...fichiersDuSchema(),
      ...fichiersPrepares().filter((f) => /\/\d{14}_paiement_de_la_dette_reprise\.sql$/.test(f.chemin))])
    const siennes = viseesDe(simulees)
    expect(fautesDe(siennes)).toEqual([])
    exceptionsDesPieces(siennes, simulees)
    // Le filet repris : le jugement de la 75 (l'exception) et celui de la dette reprise, qui écarte la vente facturée.
    const filet = siennes.filter((v) => v.nom === 'garder_rapprochements_des_pieces_a_la_validation')
    expect(filet.map((v) => ecarteLaVenteFacturee(v.instruction))).toEqual([false, true])
    // La fonction du geste : trois instructions, dont la seule suppression, aux lignes de la pièce qui citent le mouvement.
    const geste = siennes.filter((v) => v.nom === 'ecrire_paiement_de_la_dette_reprise')
    expect(geste).toHaveLength(3)
    expect(geste.filter((v) => /\bdelete\b/i.test(v.instruction))).toHaveLength(1)
    for (const v of geste) expect(v.instruction).toMatch(/\bpiece_id\s*=\s*v_ligne\.piece_id\b/i)
    // Le contrôle : sa clause de la vente facturée retirée, sa suppression vire au rouge.
    const plante = new Map(simulees)
    plante.set('ecrire_paiement_de_la_dette_reprise', simulees.get('ecrire_paiement_de_la_dette_reprise')!
      .replace('and piece_id = v_ligne.piece_id and facture_id is null and encaissement_id is null', 'and piece_id = v_ligne.piece_id'))
    expect(plante.get('ecrire_paiement_de_la_dette_reprise')).not.toBe(simulees.get('ecrire_paiement_de_la_dette_reprise'))
    expect(fautesDe(viseesDe(plante))).toHaveLength(1)
  })

  it('le plancher : les dix-huit du relevé, et les deux de la vente facturée, quarante-six instructions', () => {
    // Au 21/10/2026 : trois instructions dans chacune des sept qui classent et écrivent (juger, supprimer, vérifier),
    // deux dans le règlement groupé et dans chacune des dix qui déclassent, plus les deux de la vente facturée qui
    // désignent un mouvement source (`ecrire_vente_facturee` qui en remplace les lignes, `retirer_ecriture_vente_facturee`
    // qui les compte puis les retire).
    expect(visees.length).toBeGreaterThanOrEqual(46)
    const nommees = new Set(visees.map((v) => v.nom))
    for (const nom of [...DIX_HUIT, 'ecrire_vente_facturee', 'retirer_ecriture_vente_facturee']) expect(nommees, nom).toContain(nom)
  })

  it('le lecteur voit une suppression, une lecture, une insertion qui recopie, pas une liste de colonnes ; et le filtre oublié', () => {
    const corps = `begin
      delete from public.ecritures_brouillon where ligne_bancaire_id = p_ligne_bancaire_id and piece_id is null;
      select sum(montant) into v from public.ecritures_brouillon where ligne_bancaire_id in (select id from x);
      insert into public.ecritures_brouillon (dossier_id, ligne_bancaire_id) values (d, p_ligne_bancaire_id);
      insert into public.ecritures_brouillon (dossier_id, compte) select dossier_id, compte from public.ecritures_brouillon
        where ligne_bancaire_id = m;
      update public.lignes_bancaires set statut = 'rapprochee' where id = p_ligne_bancaire_id;
    end`
    const vues = instructionsSurLesLignesDUnMouvement(corps)
    expect(vues).toHaveLength(3)
    expect(vues.map(ecarteLaVenteFacturee)).toEqual([false, false, false])
    expect(ecarteLaVenteFacturee('delete from public.ecritures_brouillon where ligne_bancaire_id = m and piece_id is null '
      + 'and facture_id is null and encaissement_id is null')).toBe(true)
    expect(ecarteLaVenteFacturee('… and facture_id is null')).toBe(false)
    expect(ecarteLaVenteFacturee('… and encaissement_id is null')).toBe(false)
  })
})

// LE NAVIGATEUR. Toute suppression d'écritures que le code de l'application adresse aux lignes d'un MOUVEMENT, sans les
// restreindre à une pièce, écarte celles d'une vente facturée. Restreinte à une pièce, elle ne peut pas les toucher :
// aucune ligne d'une vente facturée ne porte de pièce (`ecrire_vente_facturee` les écrit sans pièce, G5 refuse toute
// autre écriture).
function sources(): { chemin: string; texte: string }[] {
  const trouves: { chemin: string; texte: string }[] = []
  const parcourir = (dossier: URL, prefixe: string) => {
    for (const entree of readdirSync(dossier, { withFileTypes: true })) {
      if (entree.name === 'test') continue
      const suivant = new URL(`${entree.name}${entree.isDirectory() ? '/' : ''}`, dossier)
      if (entree.isDirectory()) { parcourir(suivant, `${prefixe}${entree.name}/`); continue }
      if (!/\.tsx?$/.test(entree.name) || /\.test\.tsx?$/.test(entree.name)) continue
      trouves.push({ chemin: `${prefixe}${entree.name}`, texte: readFileSync(suivant, 'utf8') })
    }
  }
  parcourir(new URL('src/', RACINE), 'src/')
  return trouves
}

/** La chaîne d'appels qui suit un `.from('ecritures_brouillon')`, appel par appel, parenthèses appariées. */
function chaineDesAppels(texte: string, debut: number): string[] {
  const appels: string[] = []
  let i = debut
  for (;;) {
    const suite = /^\s*\.(\w+)\(/.exec(texte.slice(i))
    if (!suite) return appels
    let profondeur = 0
    let j = i + suite[0].length - 1
    for (; j < texte.length; j++) {
      if (texte[j] === '(') profondeur++
      else if (texte[j] === ')' && --profondeur === 0) break
    }
    appels.push(texte.slice(i, j + 1).trim())
    i = j + 1
  }
}

/** Une suppression adressée aux lignes d'un mouvement, sans pièce : elle doit porter les deux filtres. */
function suppressionsParMouvement(texte: string): { appels: string[]; ecarte: boolean }[] {
  const trouvees: { appels: string[]; ecarte: boolean }[] = []
  for (const m of texte.matchAll(/\.from\(\s*['"]ecritures_brouillon['"]\s*\)/g)) {
    const appels = chaineDesAppels(texte, m.index + m[0].length)
    const delete_ = appels.some((a) => /^\.delete\(/.test(a))
    const parMouvement = appels.some((a) => /^\.(eq|in)\(\s*['"]ligne_bancaire_id['"]/.test(a))
    const parPiece = appels.some((a) => /^\.(eq|in)\(\s*['"]piece_id['"]/.test(a))
    if (!delete_ || !parMouvement || parPiece) continue
    const filtre = (colonne: string) => appels.some((a) => new RegExp(`^\\.is\\(\\s*['"]${colonne}['"]\\s*,\\s*null\\s*\\)$`).test(a))
    trouvees.push({ appels, ecarte: filtre('facture_id') && filtre('encaissement_id') })
  }
  return trouvees
}

describe('le navigateur ne supprime que les lignes propres d’un mouvement', () => {
  it('chaque suppression adressée aux lignes d’un mouvement écarte celles d’une vente facturée — et il y en a une', () => {
    const toutes = sources().flatMap(({ chemin, texte }) => suppressionsParMouvement(texte).map((s) => ({ chemin, ...s })))
    expect(toutes.filter((s) => !s.ecarte).map((s) => `${s.chemin} : ${s.appels.join('')}`)).toEqual([])
    // Le plancher : `retirerContrepartieBanque`, en engagement (src/lib/contrepartieBanque.ts).
    expect(toutes.map((s) => s.chemin)).toContain('src/lib/contrepartieBanque.ts')
  })

  it('le lecteur suit la chaîne, et voit le filtre oublié ou une suppression restreinte à une pièce', () => {
    const bonne = "await supabase.from('ecritures_brouillon').delete().eq('ligne_bancaire_id', id)\n  .is('facture_id', null).is('encaissement_id', null)"
    expect(suppressionsParMouvement(bonne)).toEqual([{ appels: [".delete()", ".eq('ligne_bancaire_id', id)", ".is('facture_id', null)", ".is('encaissement_id', null)"], ecarte: true }])
    expect(suppressionsParMouvement("await supabase.from('ecritures_brouillon').delete().eq('ligne_bancaire_id', id)")[0].ecarte).toBe(false)
    expect(suppressionsParMouvement("supabase.from('ecritures_brouillon').delete().eq('ligne_bancaire_id', id).is('facture_id', null)")[0].ecarte).toBe(false)
    expect(suppressionsParMouvement("supabase.from('ecritures_brouillon').delete().eq('piece_id', p).eq('ligne_bancaire_id', id)")).toEqual([])
    expect(suppressionsParMouvement("supabase.from('ecritures_brouillon').select('id').eq('ligne_bancaire_id', id)")).toEqual([])
  })
})
