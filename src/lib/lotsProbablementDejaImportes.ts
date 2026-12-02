import type { BordereauLu } from './bordereauDeTeletransmission'
import type { EspaceVentes } from './espaceVentes'
import { factureDesBordereaux, type ParametresDuFacture } from './factureAssuranceMaladie'
import { LIBELLES_DES_PARTS_DU_FACTURE, montantDit, organismeDuFactureDit } from './factureAssuranceMaladieVue'
import { formatDate } from './format'
import type { LectureComplete } from './lectureComplete'
import type { FactureAssuranceMaladie } from './types'

// UN LOT PROBABLEMENT DÉJÀ IMPORTÉ, DIT AVANT LE CLIC (SANTE-Q1 (A), 02/12/2026 ; conception 59, BOR4). Le numéro d'un lot n'est
// jamais gardé : la base n'en garde qu'une empreinte, sous une clé du dossier qu'aucun rôle de l'API ne lit, et c'est elle seule
// qui refuse, à la confirmation, un lot déjà importé (tout l'envoi avec lui). Avant le clic, l'écran ne peut donc rien SAVOIR ;
// il peut seulement RAPPROCHER ce qu'il lit déjà — les totaux importés du dossier, des dates, des entiers et une part — des lots
// de l'envoi. Ce module le fait et rend une ATTENTION : jamais un refus, jamais un bouton retiré ; « la base tranchera ».
//
// LA RÈGLE, en centimes entiers et par égalité stricte, sans aucune tolérance :
//   1. UN LOT de l'envoi (le rang de son bordereau) ressemble à un lot déjà en base quand CHACUNE de ses parts non nulles a, dans
//      UN MÊME import, un total d'un seul lot (`nombre_de_lots` = 1) au même jour de création, au même organisme (le régime et
//      la caisse ; pour la mutuelle, l'organisme complémentaire non dit), à la même part et au même montant. Un total de
//      plusieurs lots ne dit le montant d'aucun d'eux : il ne se compare pas lot à lot.
//   2. PLUSIEURS LOTS de l'envoi d'un même jour, d'un même organisme et d'une même part (un agrégat de BOR2 de deux lots ou plus)
//      ressemblent à des lots déjà en base quand un total a le même jour, le même organisme, la même part, le même montant ET le
//      même nombre de lots : le cas d'un envoi choisi une seconde fois, quand un même jour porte plusieurs lots d'une caisse.
//   Un critère qui diffère, et rien n'est dit. Le régime de chaque lot est celui de BOR2 (`factureDesBordereaux` rejoué sur le
//   lot seul, avec le choix de son organisme) : aucune règle recopiée.
//
// RIEN N'EST AFFIRMÉ SUR UNE LECTURE PARTIELLE : les totaux en base lus en partie, le module ne compare rien et le dit
// (`non_juge`) — il ne tait pas un doublon qu'il n'a pas pu chercher en laissant croire qu'il n'y en a pas, et n'en invente pas.
// Un envoi qui n'est pas prêt (refusé, régimes à choisir) ne se compare pas non plus.
//
// UN MODULE PUR, ET SANS SORTIE (bordereauDeTeletransmissionSansSortie.test.ts le garde) : ni base, ni horloge (le jour est dans
// les paramètres), ni journal. Il ne lit ni ne rend aucun numéro de lot : il n'appelle pas `pourLAppelDImport`, et ne cite que
// le RANG d'un bordereau dans l'envoi, comme les refus de BOR2.

/** Un total en base, tel que l'écran le lit déjà (aucune colonne de plus). */
export type TotalEnBasePourLaComparaison = Pick<FactureAssuranceMaladie,
  'import_id' | 'date_creation_lot' | 'part' | 'regime' | 'caisse' | 'organisme_complementaire' | 'montant_centimes' | 'nombre_de_lots'>

/** Une part d'un lot ou d'un groupe de lots de l'envoi, dite. */
export interface PartSemblable {
  part: FactureAssuranceMaladie['part']
  montantCentimes: number
}

/** Ce qui, dans l'envoi, ressemble à des lots déjà en base : les rangs des bordereaux, leur jour, leur organisme, leurs parts. */
export interface Semblable {
  /** Les rangs des bordereaux dans l'envoi (un seul pour la règle 1, deux ou plus pour la règle 2), croissants. */
  rangs: readonly number[]
  date: string
  /** Le régime et la caisse de la part obligatoire ; nuls quand le lot n'en a pas. */
  regime: number | null
  caisse: number | null
  parts: readonly PartSemblable[]
}

export type LotsDejaImportes =
  | { etat: 'non_juge' }
  | { etat: 'aucun' }
  | { etat: 'probables'; semblables: readonly Semblable[] }

// La clé d'un total : le jour, la part, l'organisme. La part complémentaire de l'envoi est « non dite » : elle ne rencontre qu'un
// total dont l'organisme complémentaire est nul.
function cleDUnePart(date: string, part: FactureAssuranceMaladie['part'], regime: number | null, caisse: number | null): string {
  return part === 'obligatoire' ? `${date}|obligatoire|${regime}|${caisse}` : `${date}|complementaire`
}

function cleEnBase(t: TotalEnBasePourLaComparaison): string | null {
  if (t.part === 'obligatoire') {
    if (t.regime === null || t.caisse === null) return null
    return cleDUnePart(t.date_creation_lot, 'obligatoire', t.regime, t.caisse)
  }
  if (t.organisme_complementaire !== null) return null
  return cleDUnePart(t.date_creation_lot, 'complementaire', null, null)
}

const estUnEntier = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n)

interface PartDUnLot {
  cle: string
  part: FactureAssuranceMaladie['part']
  regime: number | null
  caisse: number | null
  montantCentimes: number
}

/**
 * Les lots de l'envoi qui ressemblent à des lots déjà en base (les deux règles de l'en-tête), ou `non_juge` sur une lecture
 * partielle, ou `aucun`. Les paramètres sont ceux de BOR2, tels que l'écran les donne à `factureDesBordereaux`.
 */
export function lotsProbablementDejaImportes(
  bordereaux: readonly BordereauLu[],
  parametres: ParametresDuFacture,
  enBase: Pick<LectureComplete<TotalEnBasePourLaComparaison>, 'lignes' | 'complete'>,
): LotsDejaImportes {
  if (!enBase.complete) return { etat: 'non_juge' }
  if (factureDesBordereaux(bordereaux, parametres).etat !== 'pret') return { etat: 'aucun' }

  // Les totaux en base, indexés par clé, montant et nombre de lots : l'ensemble des imports qui en portent un.
  const index = new Map<string, Set<string>>()
  for (const t of enBase.lignes) {
    const cle = cleEnBase(t)
    if (cle === null || !estUnEntier(t.montant_centimes) || !estUnEntier(t.nombre_de_lots)) continue
    const k = `${cle}|${t.montant_centimes}|${t.nombre_de_lots}`
    const imports = index.get(k) ?? new Set<string>()
    imports.add(t.import_id)
    index.set(k, imports)
  }
  if (index.size === 0) return { etat: 'aucun' }

  // Chaque lot, seul, par BOR2 : ses parts sous leur organisme.
  const lots: { rang: number; date: string; parts: PartDUnLot[] }[] = []
  for (const [i, b] of bordereaux.entries()) {
    const choix = parametres.regimesChoisis.filter((c) => c.code === b.organisme.code && c.libelle === b.organisme.libelle)
    const seul = factureDesBordereaux([b], { aujourdHui: parametres.aujourdHui, regimesChoisis: choix })
    if (seul.etat !== 'pret') continue
    lots.push({
      rang: i + 1,
      date: b.creeLe,
      parts: seul.agregats.map((a) => {
        const regime = a.part === 'obligatoire' ? a.regime : null
        const caisse = a.part === 'obligatoire' ? a.caisse : null
        return { cle: cleDUnePart(a.date, a.part, regime, caisse), part: a.part, regime, caisse, montantCentimes: a.montantCentimes }
      }),
    })
  }

  const semblables: Semblable[] = []
  const dejaDits = new Set<number>()

  // Règle 1 : toutes les parts d'un lot, chacune un total d'un seul lot, dans un même import.
  for (const lot of lots) {
    if (lot.parts.length === 0) continue
    const importsDesParts = lot.parts.map((p) => index.get(`${p.cle}|${p.montantCentimes}|1`) ?? new Set<string>())
    const unImportCommun = [...importsDesParts[0]].some((id) => importsDesParts.every((s) => s.has(id)))
    if (!unImportCommun) continue
    const obligatoire = lot.parts.find((p) => p.part === 'obligatoire')
    semblables.push({
      rangs: [lot.rang], date: lot.date, regime: obligatoire?.regime ?? null, caisse: obligatoire?.caisse ?? null,
      parts: lot.parts.map((p) => ({ part: p.part, montantCentimes: p.montantCentimes })),
    })
    dejaDits.add(lot.rang)
  }

  // Règle 2 : les lots d'un même jour, d'un même organisme et d'une même part, au même nombre et au même montant.
  const groupes = new Map<string, { part: PartDUnLot; date: string; rangs: number[]; montantCentimes: number }>()
  for (const lot of lots) {
    for (const p of lot.parts) {
      const g = groupes.get(p.cle)
      if (g === undefined) groupes.set(p.cle, { part: p, date: lot.date, rangs: [lot.rang], montantCentimes: p.montantCentimes })
      else {
        g.rangs.push(lot.rang)
        g.montantCentimes += p.montantCentimes
      }
    }
  }
  for (const g of groupes.values()) {
    if (g.rangs.length < 2) continue
    if (g.rangs.every((r) => dejaDits.has(r))) continue
    if (!index.has(`${g.part.cle}|${g.montantCentimes}|${g.rangs.length}`)) continue
    semblables.push({
      rangs: [...g.rangs].sort((a, b) => a - b), date: g.date, regime: g.part.regime, caisse: g.part.caisse,
      parts: [{ part: g.part.part, montantCentimes: g.montantCentimes }],
    })
  }

  if (semblables.length === 0) return { etat: 'aucun' }
  semblables.sort((a, b) => a.rangs[0] - b.rangs[0] || a.rangs.length - b.rangs.length)
  return { etat: 'probables', semblables }
}

// ── En mots ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const rangsDits = (rangs: readonly number[]) =>
  rangs.length === 1 ? String(rangs[0]) : `${rangs.slice(0, -1).join(', ')} et ${rangs[rangs.length - 1]}`

function semblableDit(s: Semblable): string {
  const organisme = s.regime !== null
    ? organismeDuFactureDit({ part: 'obligatoire', regime: s.regime, caisse: s.caisse, organisme_complementaire: null })
    : organismeDuFactureDit({ part: 'complementaire', regime: null, caisse: null, organisme_complementaire: null })
  const parts = s.parts.map((p) => `${LIBELLES_DES_PARTS_DU_FACTURE[p.part].toLowerCase()} ${montantDit(p.montantCentimes)}`).join(', ')
  if (s.rangs.length === 1) {
    return `le bordereau ${s.rangs[0]} de l’envoi (lot créé le ${formatDate(s.date)}, ${organisme} : ${parts})`
  }
  return `les bordereaux ${rangsDits(s.rangs)} de l’envoi (${s.rangs.length} lots créés le ${formatDate(s.date)}, ${organisme} : `
    + `${parts} à eux tous)`
}

/** La phrase d'attention, dans les mots de l'espace, ou nulle quand il n'y a rien à dire. Jamais un refus. */
export function lotsDejaImportesDits(r: LotsDejaImportes, espace: EspaceVentes): string | null {
  const client = espace === 'client'
  if (r.etat === 'aucun') return null
  if (r.etat === 'non_juge') {
    return client
      ? 'Tes lots déjà importés ne sont pas tous lus : rien ne se compare ici à ton envoi. La base tranchera quand tu confirmeras.'
      : 'Les lots déjà importés ne sont pas tous lus : rien ne se compare ici à l’envoi. La base tranchera à la confirmation.'
  }
  const plusieurs = r.semblables.length > 1 || r.semblables[0].rangs.length > 1
  const liste = r.semblables.map(semblableDit).join(' ; ')
  const tete = `Probablement déjà importé${plusieurs ? 's' : ''} : ${liste}. `
  const pourquoi = `${plusieurs ? 'Ils ont' : 'Il a'} le même jour de création, le même organisme, la même part et le même montant `
    + 'qu’un lot déjà importé (plusieurs lots d’un même jour : aussi le même nombre de lots). '
  const base = client
    ? 'Rien n’est refusé ici : seule la base connaît tes lots importés, et elle tranchera quand tu confirmeras — un lot déjà '
      + 'importé y fait refuser tout l’envoi. Si c’est le cas, retire de l’envoi le fichier qui le porte.'
    : 'Rien n’est refusé ici : seule la base connaît les lots importés, et elle tranchera à la confirmation — un lot déjà '
      + 'importé y fait refuser tout l’envoi. Si c’est le cas, retirer de l’envoi le fichier qui le porte.'
  return tete + pourquoi + base
}
