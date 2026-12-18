// LE DOSSIER DE DÉMONSTRATION AU BANC (levier `banc-demonstration`, 02/12/2026) — le dossier « Démonstration » tel que la base le
// tient une fois `demonstration.sql` collé (2025 validé, 2026 tenu jusqu'au 30 novembre), pour jouer DEROULE.md à l'écran
// (`outils/captures/demonstration.mjs`). Les lignes ne sont pas au dépôt : `outils/demonstration/versLeBanc.mjs` les lit sur une
// réplique où le script est collé et les écrit dans `outils/captures/sorties/demonstration.json` (ignoré), que ce module demande
// au serveur du banc. Sans le levier, il n'est pas même chargé : toute visite d'avant reste à l'octet près.
//
// Le chef et le cabinet que la réplique a tirés deviennent le compte (`u1`) et le cabinet (`cab1`) du banc ; les catégories et les
// natures COMMUNES du banc cèdent la place à celles de la production, que les pièces du dossier citent par leur identifiant.
type Ligne = Record<string, unknown>

export const DOSSIER_DE_DEMONSTRATION = 'de300000-0000-4000-8000-000000003025'

/** Ce que le chargeur rend au faux : le dossier, et son compte bancaire (le faux sert ceux-là, comme pour l'année de charge). */
export interface DemonstrationChargee { readonly dossier: string; readonly comptes: Ligne[] }

// LE FAUX NE TRIE PAS (`order` y est sans effet) : servies dans l'ordre de la réplique, les listes qu'un écran affiche telles que la
// base les rend (les paiements de l'assurance maladie, les pièces) paraissaient mêlées, ce que la production ne montre jamais. Elles
// sont donc rangées ici dans l'ordre de la lecture de leur écran (`PiecesTab` : `date_piece` décroissante ; `lireLesPaiements…` :
// la journée comptable), puis par identifiant ; une autre table, par sa date si elle en a une.
const ORDRE_DES_ECRANS: Record<string, { cle: string; decroissant: boolean }> = {
  pieces: { cle: 'date_piece', decroissant: true },
  paiements_assurance_maladie: { cle: 'date_journee_comptable', decroissant: false },
  factures_emises: { cle: 'date_emission', decroissant: false },
  cotisations_declarees: { cle: 'echeance', decroissant: false },
}
function trierCommeLesEcrans(table: string, lignes: Ligne[]): Ligne[] {
  const ordre = ORDRE_DES_ECRANS[table] ?? { cle: 'date', decroissant: false }
  const texte = (v: unknown) => (v === null || v === undefined ? '' : String(v))
  return [...lignes].sort((a, b) => {
    const c = texte(a[ordre.cle]).localeCompare(texte(b[ordre.cle]))
    return (ordre.decroissant ? -c : c) || texte(a.id).localeCompare(texte(b.id))
  })
}

/**
 * Ajoute le dossier de démonstration aux tables du banc. `client` : le compte du banc devient le praticien du dossier, avec
 * « Ventes », « Banque », « Documents », « Achats » et « Notes de frais » (l'accès que DEROULE.md crée la veille), et son seul accès — l'accueil ne propose pas de choisir.
 */
export async function ajouterLaDemonstration(tables: Record<string, Ligne[]>, client: boolean): Promise<DemonstrationChargee> {
  const reponse = await fetch('/outils/captures/sorties/demonstration.json')
  if (!reponse.ok) throw new Error('Banc : outils/captures/sorties/demonstration.json manque — lancez outils/demonstration/versLeBanc.mjs.')
  const brut = await reponse.text()
  const entete = JSON.parse(brut) as { _banc: { cabinet: string; chef: string } }
  // Le texte entier, une fois : un identifiant tiré pour le chef ou le cabinet ne survit dans aucune colonne (`created_by`,
  // `valide_par`, `importe_par`…), et le banc les lit sous ses propres identifiants.
  const lu = JSON.parse(brut.split(entete._banc.chef).join('u1').split(entete._banc.cabinet).join('cab1')) as Record<string, Ligne[]>
  for (const [table, lignes] of Object.entries(lu)) {
    if (table === '_banc') continue
    if (table === 'categories' || table === 'natures_immobilisation') {
      tables[table] = [...(tables[table] ?? []).filter((l) => l.dossier_id !== null), ...lignes]
      continue
    }
    tables[table] = [...(tables[table] ?? []), ...trierCommeLesEcrans(table, lignes)]
  }
  if (client) {
    // LES CASES DE PLUS DU PARCOURS DU CLIENT (levier `banc-demonstration-cases`, 04/12/2026, outils/captures/demonstrationClient.mjs) :
    // « caisse » et « comptes », séparées par des virgules, cochées EN PLUS des six autres de DEROULE.md, pour montrer « Ma caisse » et
    // « Mes comptes » au téléphone. Sans le levier, l'accès reste celui de DEROULE.md, à l'octet près.
    const cases = (typeof localStorage === 'undefined' ? '' : localStorage.getItem('banc-demonstration-cases') ?? '').split(',')
    tables.memberships = [
      ...(tables.memberships ?? []).filter((m) => m.user_id !== 'u1'),
      {
        id: 'm-u1-demonstration', user_id: 'u1', dossier_id: DOSSIER_DE_DEMONSTRATION, role: 'client', email: 'client@exemple.fr',
        droit_ventes: true, droit_banque: true, droit_caisse: cases.includes('caisse'), droit_comptes: cases.includes('comptes'),
        // Les trois cases que DEROULE.md coche la veille (§ 0) pour la section 5 : documents et demandes, achats, notes de frais.
        droit_documents: true, droit_achats: true, droit_frais: true, droit_dossier: true, created_at: '2026-12-15T09:00:00Z',
      },
    ]
    // LA NATURE DES RECETTES EN ESPÈCES DU PRATICIEN (DEMOCLI-Q1 (A)) : avec « Caisse », la veille, le cabinet la fixe sous la liste
    // des accès — la catégorie de produit sous laquelle il a lui-même saisi les recettes en espèces du script (« Ventes /
    // prestations », 706000). Sans elle, « Ma caisse » disait au téléphone « Ton cabinet n'a pas fixé la nature de tes recettes en
    // espèces », ce que la séance ne montrera pas (vu le 18/12/2026).
    if (cases.includes('caisse')) {
      const recette = (lu.operations_caisse ?? []).find((o) => o.genre === 'recette' && o.categorie_id != null)
      tables.dossiers = (tables.dossiers ?? []).map((d) => (d.id === DOSSIER_DE_DEMONSTRATION && d.categorie_recettes_client == null
        ? { ...d, categorie_recettes_client: recette?.categorie_id ?? null }
        : d))
    }
  }
  return { dossier: DOSSIER_DE_DEMONSTRATION, comptes: lu.comptes_bancaires ?? [] }
}
