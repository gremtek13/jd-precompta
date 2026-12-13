import { useSaisieModifiee } from '../../lib/clavierDesFenetres'
import { useRef, useState, type CSSProperties } from 'react'
import { supabase } from '../../lib/supabase'
import { formatMoney } from '../../lib/format'
import { grouperParTiers, piecesSansTiers, type GroupeTiers } from '../../lib/suggestionTiers'
import type { Categorie, Piece, TiersCategorie, TiersCategorieCabinet } from '../../lib/types'
import { finDePhrase, messageErreur } from '../../lib/messageErreur'
import { estUneCoupureDuReseau, gesteDuCabinetCoupe } from '../../lib/coupureDuReseau'
import { useFocusDeLaFenetre } from '../../lib/focusApresGeste'
import { accorder, accorderLeGroupe, forme } from '../../lib/pluriel'

// Catégorisation en masse, un arbitrage par fournisseur plutôt qu'un par pièce. Sur un import réel,
// 58 pièces à catégoriser ne portaient que 28 tiers distincts — c'est ce rapport que cet écran
// exploite, et il s'améliore à chaque passage puisque chaque choix devient une règle réutilisée.
//
// Tout arrive pré-rempli, rien n'est enregistré sans le clic : c'est un écran de vérification, pas
// de saisie. L'origine de chaque proposition est affichée pour que le regard se porte là où il
// faut — une règle déjà choisie par le cabinet ne se relit pas comme un mot-clé deviné.

interface Props {
  dossierId: string
  cabinetId: string | null
  pieces: Piece[]
  categories: Categorie[]
  reglesDossier: TiersCategorie[]
  reglesCabinet: TiersCategorieCabinet[]
  onClose: () => void
  onApplied: () => void
}

const overlayStyle: CSSProperties = {
  position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, zIndex: 50,
}

const BADGE: Record<GroupeTiers['origine'], { texte: string; classe: string; aide: string }> = {
  regle: { texte: 'Règle connue', classe: 'badge badge-ok', aide: 'Catégorie déjà choisie pour ce tiers sur une pièce précédente.' },
  motcle: { texte: 'À vérifier', classe: 'badge badge-neutral', aide: "Déduit d'un mot du nom du fournisseur — contrôle rapide conseillé." },
  aucune: { texte: 'À choisir', classe: 'badge badge-danger', aide: 'Rien de connu pour ce tiers.' },
}

export default function CategoriserTiersModal({
  dossierId, cabinetId, pieces, categories, reglesDossier, reglesCabinet, onClose, onApplied,
}: Props) {
  const groupes = grouperParTiers(pieces, categories, reglesDossier, reglesCabinet)
  const sansTiers = piecesSansTiers(pieces)

  // Choix en cours, initialisés aux propositions. Un choix explicite du cabinet écrase la
  // proposition ; une chaîne vide signifie « je ne tranche pas », et la ligne sera ignorée.
  const [choix, setChoix] = useState<Record<string, string>>(() =>
    Object.fromEntries(groupes.map((g) => [g.tiersNormalise, g.categorieProposee ?? ''])),
  )
  const [enCours, setEnCours] = useState(false)
  // Le verrou est un `useRef`, posé avant le premier `await` : `enCours` (un état) ne prend effet qu'au rendu suivant, et deux
  // clics du même rendu lançaient deux lots, dont le second comptait « non écrites » les pièces que le premier venait de ranger.
  const verrou = useRef(false)
  const choixAChange = useSaisieModifiee(choix, true)
  // Le focus, Tab et Échap de la fenêtre (FEN-Q1 : lib/focusApresGeste.ts, lib/clavierDesFenetres.ts).
  const fenetre = useFocusDeLaFenetre<HTMLDivElement>({
    fermer: onClose,
    enCours: enCours,
    saisieModifiee: choixAChange ? 'les catégories choisies' : null,
  })
  const [erreur, setErreur] = useState<string | null>(null)

  const retenus = groupes.filter((g) => choix[g.tiersNormalise])
  const nbPieces = retenus.reduce((n, g) => n + g.pieceIds.length, 0)

  async function appliquer() {
    if (retenus.length === 0 || verrou.current) return
    verrou.current = true
    setEnCours(true)
    setErreur(null)
    // Ce que la base a déjà reçu quand un appel échoue : les fournisseurs faits en entier (pièces ET règle), et les pièces de celui
    // en cours. Le lot s'arrête à l'échec et le dit (« N sur M ») ; la liste des pièces est relue dès que la base a pu écrire.
    let faits = 0
    let piecesDuCourantEcrites = false
    try {
      // Les pièces qu'une autre session a catégorisées depuis la lecture, ou que la base écarte (audit du 28/11/2026).
      let nonEcrites = 0
      for (const groupe of retenus) {
        const categorieId = choix[groupe.tiersNormalise]

        // La catégorie des pièces d'abord : c'est le seul effet qui compte vraiment pour le
        // brouillon comptable. Vérifiée, jamais supposée — sans ce contrôle, un refus RLS laisserait
        // l'écran annoncer « N pièces catégorisées » sur des lignes restées vides.
        // Sur les pièces encore sans catégorie seulement, et les lignes rendues lues (audit du 28/11/2026) : le groupe a été
        // fait sur la liste LUE, et une catégorie posée depuis, dans un autre onglet, était écrasée sans un mot.
        // Le nombre écrit se lit par son compte (une collection ne se lit qu'avec lui, `lecturesPaginees.test.ts`) ; sans compte
        // rendu, rien n'est réputé écrit.
        const { count: ecrites, error: erreurPieces } = await supabase
          .from('pieces').update({ categorie_id: categorieId }, { count: 'exact' }).in('id', groupe.pieceIds).is('categorie_id', null)
        if (erreurPieces) throw erreurPieces
        piecesDuCourantEcrites = true
        nonEcrites += groupe.pieceIds.length - (ecrites ?? 0)

        // Puis la règle, pour que le prochain import se catégorise tout seul. Volontairement après :
        // si elle échoue, les pièces sont déjà catégorisées et on n'a rien perdu d'irremplaçable.
        const { error: erreurRegle } = await supabase.from('tiers_categories').upsert(
          { dossier_id: dossierId, tiers_normalise: groupe.tiersNormalise, categorie_id: categorieId },
          { onConflict: 'dossier_id,tiers_normalise' },
        )
        if (erreurRegle) throw erreurRegle

        // Catégorie globale (dossier_id null) : la correspondance vaut au-delà de ce client — une
        // mutuelle, une banque reviennent d'un dossier à l'autre. Même raisonnement que
        // FichePiece, d'où la règle cabinet en plus.
        const categorieChoisie = categories.find((c) => c.id === categorieId)
        if (cabinetId && categorieChoisie && categorieChoisie.dossier_id === null) {
          const { error: erreurCabinet } = await supabase.from('tiers_categories_cabinet').upsert(
            { cabinet_id: cabinetId, tiers_normalise: groupe.tiersNormalise, categorie_id: categorieId },
            { onConflict: 'cabinet_id,tiers_normalise' },
          )
          if (erreurCabinet) throw erreurCabinet
        }
        faits += 1
        piecesDuCourantEcrites = false
      }
      onApplied()
      // Une pièce non écrite se DIT, et la fenêtre reste : la liste relue montre ce que l'autre session a choisi.
      if (nonEcrites > 0) {
        setErreur(`${nonEcrites} pièce${nonEcrites > 1 ? 's n’ont' : ' n’a'} pas reçu ${nonEcrites > 1 ? 'leur' : 'sa'} catégorie : `
          + 'catégorisée' + (nonEcrites > 1 ? 's' : '') + ' depuis la lecture de la liste, ou écartée' + (nonEcrites > 1 ? 's' : '') + ' par la base. Les autres sont catégorisées, et leurs règles retenues.')
        return
      }
      onClose()
    } catch (err) {
      // UNE RÉPONSE PERDUE EN COURS DE LOT N'EST PAS UN ÉCHEC (relecture adverse du lot 5, 13/12/2026). Les fournisseurs d'avant sont
      // faits et le courant a pu l'être sans que la réponse revienne : la phrase dit « N sur M » et que le suivant l'est peut-être,
      // et la liste des pièces est RELUE (sinon l'onglet montrait encore sans catégorie ce que le lot a rangé, et un nouveau lot
      // rejouait des fournisseurs faits). Un refus de la base dit de même ce qui est fait ; sans rien d'écrit, la liste est juste.
      const coupure = estUneCoupureDuReseau(err)
      const total = retenus.length
      const nombre = `${faits} ${forme(faits, 'fournisseur')} sur ${total} ${forme(faits, 'catégorisé')}`
      const baseAPuEcrire = faits > 0 || piecesDuCourantEcrites || coupure
      if (coupure) {
        const peutEtre = faits === 0 ? 'le premier fournisseur est peut-être catégorisé' : `${nombre}, et le suivant l’est peut-être aussi`
        setErreur(gesteDuCabinetCoupe(err, peutEtre, 'la liste des pièces'))
      } else {
        const fait = faits === 0 && !piecesDuCourantEcrites
          ? 'Aucun fournisseur n’est encore catégorisé.'
          : `${faits} ${forme(faits, 'fournisseur')} sur ${total} ${faits > 1 ? 'déjà catégorisés' : 'déjà catégorisé'}`
            + `${piecesDuCourantEcrites ? ', et les pièces du fournisseur en cours le sont aussi, sans leur règle' : ''}. La liste des pièces est relue.`
        setErreur(`${finDePhrase(messageErreur(err))} ${fait}`)
      }
      if (baseAPuEcrire) onApplied()
    } finally {
      verrou.current = false
      setEnCours(false)
    }
  }

  return (
    <div style={overlayStyle}>
      <div ref={fenetre} className="card" role="dialog" aria-modal="true" aria-labelledby="fenetre-categoriser-tiers" style={{ width: 'min(880px, 96vw)', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}>
        <h2 id="fenetre-categoriser-tiers" style={{ marginTop: 0, marginBottom: 4 }}>Catégoriser par fournisseur</h2>
        <p className="muted" style={{ marginTop: 0 }}>
          Un choix par fournisseur au lieu d'un par pièce. Chaque ligne est pré-remplie ; votre choix
          catégorise toutes ses pièces d'un coup et devient une règle pour les prochains imports.
        </p>

        {groupes.length === 0 ? (
          <div className="empty-state">Aucune pièce sans catégorie ne porte de tiers exploitable.</div>
        ) : (
          // Repliée en fiches sous 520 pixels d'enveloppe (08/10/2026) : sur téléphone, le choix de la catégorie — ce pour quoi la
          // fenêtre s'ouvre — passait derrière un défilement latéral, et la fenêtre ne se remplissait qu'à l'aveugle.
          <div className="table-scroll tableau-adaptable" style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
            <table className="table-empilable-etroite">
              <thead>
                <tr>
                  <th>Fournisseur</th>
                  <th style={{ textAlign: 'right' }}>Pièces</th>
                  <th style={{ textAlign: 'right' }}>Total TTC</th>
                  <th>Origine</th>
                  <th>Catégorie</th>
                </tr>
              </thead>
              <tbody>
                {groupes.map((g) => {
                  const badge = BADGE[g.origine]
                  return (
                    <tr key={g.tiersNormalise}>
                      <td data-libelle="Fournisseur" style={{ maxWidth: 260, overflowWrap: 'anywhere' }}>
                        {/* Une `div` : repliée, la cellule est une rangée flex, et chaque enfant direct y serait une pièce à part. */}
                        <div>
                          {g.libelle}
                          {g.variantes.length > 0 && (
                            // Le regroupement réunit les graphies qu'un OCR produit pour un même
                            // fournisseur. Les montrer permet de le contester : c'est une déduction,
                            // pas un fait, et elle porte ici sur plusieurs pièces d'un coup.
                            <div
                              className="muted"
                              style={{ fontSize: '0.85em', marginTop: 2 }}
                              title={g.variantes.join('\n')}
                            >
                              aussi lu « {g.variantes.map((v) => v.replace(/\s+/g, ' ')).join(' », « ')} »
                            </div>
                          )}
                          {!g.fournisseurIdentifiable && (
                            // « CARTE BANCAIRE », « m sa » : l'OCR a lu autre chose que le
                            // fournisseur. Rien ne sera regroupé là-dessus, et une règle apprise sur
                            // un tel nom ne servirait jamais.
                            <div style={{ fontSize: '0.85em', marginTop: 2, color: 'var(--color-warning)' }}>
                              ⚠ ce nom n'identifie aucun fournisseur — vérifiez la pièce
                            </div>
                          )}
                        </div>
                      </td>
                      <td data-libelle="Pièces" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{g.pieceIds.length}</td>
                      <td data-libelle="Total TTC" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                        {/* Un montant non lu reste « — » : afficher 0,00 € ferait croire à une facture à zéro. */}
                        {g.totalTtc == null ? '—' : formatMoney(g.totalTtc)}
                      </td>
                      <td data-libelle="Origine"><span className={badge.classe} title={badge.aide}>{badge.texte}</span></td>
                      <td data-libelle="Catégorie">
                        <select
                          style={{ border: '1px solid var(--color-border)', borderRadius: 8, padding: '5px 8px', maxWidth: 220 }}
                          value={choix[g.tiersNormalise] ?? ''}
                          onChange={(e) => setChoix((prev) => ({ ...prev, [g.tiersNormalise]: e.target.value }))}
                        >
                          <option value="">— Ne pas catégoriser —</option>
                          {categories.map((c) => <option key={c.id} value={c.id}>{c.libelle}</option>)}
                        </select>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {sansTiers.length > 0 && (
          <p className="muted" style={{ fontSize: '0.88rem', marginBottom: 0 }}>
            {accorderLeGroupe(sansTiers.length, 'pièce[s] sans tiers lisible [ne peut|ne peuvent] pas être [regroupée|regroupées] ici — [elle reste|elles restent]')}{' '}
             à traiter une par une depuis la liste.
          </p>
        )}

        {erreur && <p className="error-text">{erreur}</p>}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 14 }}>
          <button type="button" className="btn btn-outline" disabled={enCours} onClick={onClose}>Annuler</button>
          <button type="button" className="btn btn-primary" disabled={enCours || retenus.length === 0} onClick={appliquer}>
            {enCours ? 'Application…' : `Catégoriser ${accorder(nbPieces, 'pièce')}`}
          </button>
        </div>
      </div>
    </div>
  )
}
