import { useSaisieModifiee } from '../../lib/clavierDesFenetres'
import ChampNombre from '../../components/ChampNombre'
import { MONTANT_POSITIF, TAUX_AU_CENTIEME, nombreEnSaisie, nombreSaisi, refusDesSaisies } from '../../lib/saisieDecimale'
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { formatDate, formatMoney } from '../../lib/format'
import { useDateDuJourProposee } from '../../lib/jourDeParis'
import { finDePhrase, messageErreur } from '../../lib/messageErreur'
import {
  LABEL_STATUT_SUPPLEMENT, LABEL_TYPE_SUPPLEMENT, type Supplement, type TypeSupplement,
} from '../../lib/supplements'
import {
  LABEL_TYPE_MOUVEMENT_CCA, soldeCca, type CompteCourantAssocie, type MouvementCca, type TypeMouvementCca,
} from '../../lib/cca'
import { lireTout } from '../../lib/lectureComplete'
import BandeauLecturePartielle from '../../components/BandeauLecturePartielle'
import { useDerniereLecture } from '../../lib/derniereLecture'
import { AUCUNE_LIGNE_RETIREE, retenirLaVersionLue } from '../../lib/versionLue'
import { gesteDuCabinetCoupe } from '../../lib/coupureDuReseau'
import { useFocusDeLaFenetre } from '../../lib/focusApresGeste'

interface FactureOption { id: string; numero: string | null; tiers_nom: string }

// UNE MISE À JOUR QUI NE REND AUCUNE LIGNE N'EST PAS FAITE (lib/versionLue.ts) : la ligne a changé depuis sa lecture (la version
// retenue ne correspond plus), a été supprimée, ou la base l'a écartée. Dit à la place d'un succès supposé.
const CHANGEE_DEPUIS = 'La fiche a changé depuis son ouverture (modifiée ou supprimée ailleurs), ou la base a refusé de l’écrire : rien n’a été enregistré. Fermez la fenêtre : la liste est relue.'

/** Le message d'une écriture refusée de ces fenêtres : la coupure dite comme telle (le geste a pu être fait), sinon le refus en français. */
function messageDeLEcriture(erreur: unknown, peutEtre: string, repli: string): string {
  return gesteDuCabinetCoupe(erreur, peutEtre) ?? messageErreur(erreur, repli)
}

// Deuxième brique du brainstorm "facturation et gestion de supplément" (voir CLAUDE.md) : les
// prestations ponctuelles en plus de la mission courante (création/fermeture de société, situation
// intermédiaire...) et le suivi des comptes courants d'associés, deux besoins différents regroupés
// dans un même onglet car tous deux hors du flux de facturation habituel (voir FacturesTab).
export default function SupplementsTab({ dossierId }: { dossierId: string }) {
  const [supplements, setSupplements] = useState<Supplement[]>([])
  const [lectureIncomplete, setLectureIncomplete] = useState<string | null>(null)
  // Le motif de chaque liste lue en partie, à part du bandeau commun : le vide ne s'affirme que d'une liste lue en entier, et
  // un solde ne se tire que d'un historique lu en entier (relecture adverse du 12/12/2026).
  const [motifSupplements, setMotifSupplements] = useState<string | null>(null)
  const [motifComptes, setMotifComptes] = useState<string | null>(null)
  const [motifMouvements, setMotifMouvements] = useState<string | null>(null)
  // Verrou des deux suppressions de l'onglet : deux clics du même rendu supprimaient la ligne, puis disaient « déjà retirée ».
  const suppressionEnCours = useRef(false)
  const [comptes, setComptes] = useState<CompteCourantAssocie[]>([])
  const [mouvements, setMouvements] = useState<MouvementCca[]>([])
  const [facturesDispo, setFacturesDispo] = useState<FactureOption[]>([])
  const [loading, setLoading] = useState(true)

  const [editingSupplement, setEditingSupplement] = useState<Supplement | 'new' | null>(null)
  const [facturerSupplement, setFacturerSupplement] = useState<Supplement | null>(null)
  const [editingCompte, setEditingCompte] = useState<CompteCourantAssocie | 'new' | null>(null)
  const [compteOuvert, setCompteOuvert] = useState<CompteCourantAssocie | null>(null)

  // Seule la dernière lecture partie écrit : une relecture plus ancienne, revenue après, ne remplace rien (lib/derniereLecture.ts).
  const commencerLecture = useDerniereLecture()
  async function load() {
    const courante = commencerLecture()
    setLoading(true)
    const [lectureSupplements, lectureComptes, lectureFactures] = await Promise.all([
      lireTout<Supplement>((debut, fin) =>
        supabase.from('supplements').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('date_demande', { ascending: false }).order('id').range(debut, fin),
      ),
      lireTout<CompteCourantAssocie>((debut, fin) =>
        supabase.from('comptes_courants_associes').select('*', { count: 'exact' })
          .eq('dossier_id', dossierId).order('nom_associe').order('id').range(debut, fin),
      ),
      lireTout<FactureOption>((debut, fin) =>
        supabase.from('factures_emises').select('id, numero, tiers_nom', { count: 'exact' })
          .eq('dossier_id', dossierId).order('date_emission', { ascending: false }).order('id').range(debut, fin),
      ),
    ])
    if (!courante()) return
    setSupplements(lectureSupplements.lignes)
    setComptes(lectureComptes.lignes)
    setFacturesDispo(lectureFactures.lignes)
    // Mouvements de tous les comptes du dossier chargés en une fois (plutôt qu'à l'ouverture de
    // chaque modale) pour pouvoir afficher un solde par compte directement dans la liste de cartes.
    setLectureIncomplete(
      [lectureSupplements, lectureComptes, lectureFactures].find((l) => !l.complete)?.motif ?? null,
    )
    setMotifSupplements(lectureSupplements.complete ? null : lectureSupplements.motif)
    setMotifComptes(lectureComptes.complete ? null : lectureComptes.motif)
    const comptesIds = lectureComptes.lignes.map((c) => c.id)
    if (comptesIds.length > 0) {
      // Le solde d'un compte courant est TOUJOURS recalculé depuis son historique complet (voir
      // lib/cca.ts) : une lecture tronquée donnerait un solde faux, pas un historique plus court.
      const lectureMouvements = await lireTout<MouvementCca>((debut, fin) =>
        supabase.from('mouvements_cca').select('*', { count: 'exact' })
          .in('compte_id', comptesIds).order('date', { ascending: false }).order('id').range(debut, fin),
      )
      if (!courante()) return
      setMouvements(lectureMouvements.lignes)
      setMotifMouvements(lectureMouvements.complete ? null : lectureMouvements.motif)
      // Écrasé seulement quand CETTE lecture manque : une lecture complète ne doit pas effacer
      // l'incomplétude déjà constatée sur les trois autres. Et c'est la plus coûteuse des quatre —
      // le commentaire ci-dessus le dit depuis toujours au-dessus d'un code qui jetait le drapeau.
      if (!lectureMouvements.complete) setLectureIncomplete(lectureMouvements.motif)
    } else {
      setMouvements([])
      setMotifMouvements(null)
    }
    setLoading(false)
  }
  useEffect(() => { load() }, [dossierId])

  // Une suppression lit la ligne retirée (VERS-Q4, `AUCUNE_LIGNE_RETIREE`) : sans ligne rendue, rien n'a été retiré par ce geste.
  async function supprimerSupplement(s: Supplement) {
    if (suppressionEnCours.current) return
    if (!window.confirm(`Supprimer "${s.libelle}" ?`)) return
    suppressionEnCours.current = true
    try {
      // Refusée, la suppression se DIT : la relecture remet le supplément, et sans un mot on le croirait parti.
      const { data: retire, error: erreurRetrait } = await supabase.from('supplements').delete().eq('id', s.id).select('id').maybeSingle()
      const erreurSuppression = erreurRetrait ?? (retire ? null : AUCUNE_LIGNE_RETIREE)
      if (erreurSuppression) {
        window.alert(gesteDuCabinetCoupe(erreurSuppression, 'la prestation est peut-être supprimée')
          ?? `Le supplément n’a pas pu être supprimé : ${finDePhrase(messageErreur(erreurSuppression, 'refus de la base'))}`)
      }
      await load()
    } finally {
      suppressionEnCours.current = false
    }
  }

  async function supprimerCompte(c: CompteCourantAssocie) {
    if (suppressionEnCours.current) return
    if (!window.confirm(`Supprimer le compte courant de ${c.nom_associe} et tous ses mouvements ? Cette action est irréversible.`)) return
    suppressionEnCours.current = true
    try {
      const { data: retire, error: erreurRetrait } = await supabase.from('comptes_courants_associes').delete().eq('id', c.id).select('id').maybeSingle()
      const erreurSuppression = erreurRetrait ?? (retire ? null : AUCUNE_LIGNE_RETIREE)
      if (erreurSuppression) {
        window.alert(gesteDuCabinetCoupe(erreurSuppression, 'le compte courant est peut-être supprimé')
          ?? `Le compte courant n’a pas pu être supprimé : ${finDePhrase(messageErreur(erreurSuppression, 'refus de la base'))}`)
      }
      await load()
    } finally {
      suppressionEnCours.current = false
    }
  }

  const soldesParCompte = new Map(comptes.map((c) => [c.id, soldeCca(mouvements.filter((m) => m.compte_id === c.id))]))

  return (
    <>
      <BandeauLecturePartielle
        quoi="Les suppléments et les comptes courants"
        accord="lus"
        motif={lectureIncomplete}
        consequence={
          'Un solde de compte courant est TOUJOURS recalculé depuis son historique complet : ' +
          'tronqué, il n’est pas plus court, il est FAUX. Rechargez la page avant de vous y fier.'
        }
      />
      <p className="muted" style={{ marginTop: -8, marginBottom: 20 }}>
        Prestations ponctuelles en plus de la mission courante (création ou fermeture de société,
        situation intermédiaire...) et suivi des comptes courants d'associés — deux volets distincts
        de ce qui reste, en pratique, hors de la facturation récurrente du dossier.
      </p>

      <section style={{ marginBottom: 32 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 10 }}>
          <h3 style={{ margin: 0 }}>Prestations ponctuelles</h3>
          <button className="btn btn-primary btn-sm" onClick={() => setEditingSupplement('new')}>+ Nouvelle prestation</button>
        </div>
        {/* Repliée en fiches sous 860 pixels de carte (08/10/2026) : les trois boutons de chaque prestation — « Marquer facturée »,
            « Modifier », « Supprimer » — passaient derrière un défilement latéral, sur téléphone comme, volet de droite ouvert, dans
            le panneau central. Les colonnes masquées sur téléphone le restent. `table-empilable-en-carte` rend aux fiches le jeu que
            la carte, sans marge, ne leur donne pas. */}
        <div className="card table-scroll" style={{ padding: 0 }}>
          {loading ? (
            <p className="muted" style={{ padding: 20 }}>Chargement…</p>
          ) : supplements.length === 0 ? (
            <div className="empty-state">
              {motifSupplements ? 'Les prestations ponctuelles n’ont pas pu être lues.' : 'Aucune prestation ponctuelle enregistrée.'}
            </div>
          ) : (
            <div className="tableau-adaptable">
              <table className="table-empilable table-empilable-en-carte">
                <thead>
                  <tr><th>Type</th><th className="hide-mobile">Libellé</th><th>Montant HT</th><th>Statut</th><th className="hide-mobile">Demandée le</th><th></th></tr>
                </thead>
                <tbody>
                  {supplements.map((s) => (
                    <tr key={s.id}>
                      <td data-libelle="Type">{LABEL_TYPE_SUPPLEMENT[s.type]}</td>
                      <td className="hide-mobile" data-libelle="Libellé">{s.libelle}</td>
                      <td data-libelle="Montant HT">{formatMoney(s.montant_ht)}</td>
                      <td data-libelle="Statut">
                        <span className={`badge ${s.statut === 'facturee' ? 'badge-ok' : 'badge-neutral'}`}>
                          {LABEL_STATUT_SUPPLEMENT[s.statut]}
                        </span>
                      </td>
                      <td className="hide-mobile" data-libelle="Demandée le">{formatDate(s.date_demande)}</td>
                      <td className="td-actions">
                        {s.statut === 'a_facturer' && (
                          <button className="btn btn-outline btn-sm" onClick={() => setFacturerSupplement(s)}>Marquer facturée</button>
                        )}
                        <button className="btn btn-outline btn-sm" onClick={() => setEditingSupplement(s)}>Modifier</button>
                        <button className="btn btn-danger btn-sm" onClick={() => supprimerSupplement(s)}>Supprimer</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      <section>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 10 }}>
          <h3 style={{ margin: 0 }}>Comptes courants d'associés</h3>
          <button className="btn btn-primary btn-sm" onClick={() => setEditingCompte('new')}>+ Nouveau compte</button>
        </div>
        {loading ? (
          <p className="muted">Chargement…</p>
        ) : comptes.length === 0 ? (
          <div className="card empty-state">
            {motifComptes ? 'Les comptes courants d’associés n’ont pas pu être lus.' : "Aucun compte courant d'associé enregistré."}
          </div>
        ) : (
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
            {comptes.map((c) => (
              <div key={c.id} className="card" style={{ flex: '1 1 220px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <div>
                    <strong>{c.nom_associe}</strong>
                    {c.taux_interet_annuel != null && (
                      <div className="muted" style={{ fontSize: '0.8rem' }}>{c.taux_interet_annuel} % / an (indicatif)</div>
                    )}
                  </div>
                  <button className="btn btn-danger btn-sm" onClick={() => supprimerCompte(c)}>Supprimer</button>
                </div>
                <p style={{ margin: '10px 0 4px' }}>
                  <span className="muted" style={{ fontSize: '0.85rem' }}>Solde actuel</span><br />
                  {motifMouvements
                    // Un solde se recalcule depuis l'historique COMPLET : tiré d'une partie, il serait faux, pas plus court.
                    ? <span className="muted">non calculé : l’historique n’a pas pu être lu en entier</span>
                    : <strong style={{ fontSize: '1.3rem' }}>{formatMoney(soldesParCompte.get(c.id) ?? 0)}</strong>}
                </p>
                <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                  <button className="btn btn-outline btn-sm" onClick={() => setCompteOuvert(c)}>Mouvements</button>
                  <button className="btn btn-outline btn-sm" onClick={() => setEditingCompte(c)}>Modifier</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {editingSupplement && (
        <SupplementFormModal
          dossierId={dossierId}
          supplement={editingSupplement === 'new' ? null : editingSupplement}
          onClose={() => setEditingSupplement(null)}
          onSaved={load}
        />
      )}
      {facturerSupplement && (
        <MarquerFactureeModal
          supplement={facturerSupplement}
          facturesDispo={facturesDispo}
          onClose={() => setFacturerSupplement(null)}
          onSaved={load}
        />
      )}
      {editingCompte && (
        <CompteFormModal
          dossierId={dossierId}
          compte={editingCompte === 'new' ? null : editingCompte}
          onClose={() => setEditingCompte(null)}
          onSaved={load}
        />
      )}
      {compteOuvert && (
        <MouvementsModal
          compte={compteOuvert}
          mouvements={mouvements.filter((m) => m.compte_id === compteOuvert.id)}
          motifLecture={motifMouvements}
          onClose={() => setCompteOuvert(null)}
          onChanged={load}
        />
      )}
    </>
  )
}

function SupplementFormModal({ dossierId, supplement, onClose, onSaved }: {
  dossierId: string; supplement: Supplement | null; onClose: () => void; onSaved: () => void
}) {
  const [type, setType] = useState<TypeSupplement>(supplement?.type ?? 'creation_societe')
  const [libelle, setLibelle] = useState(supplement?.libelle ?? '')
  const [montantHt, setMontantHt] = useState(supplement?.montant_ht != null ? nombreEnSaisie(supplement.montant_ht) : '')
  // La date proposée SUIT le jour tant qu'on n'y a pas touché (lib/jourDeParis.ts) : une fenêtre ouverte la veille ne date pas la
  // demande du jour de son ouverture.
  const [dateDemande, setDateDemande, dateDemandeSaisie] = useDateDuJourProposee(supplement?.date_demande)
  const [notes, setNotes] = useState(supplement?.notes ?? '')
  const [saving, setSaving] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  // Verrou d'exécution en `useRef` : `setSaving(true)` ne prend effet qu'au rendu suivant, donc `disabled={saving}` laissait
  // passer deux soumissions rapprochées (deux « Entrée » suffisent), et `supplements` n'a d'unique que son identifiant —
  // deux prestations à facturer pour une. Posé avant le `try` (dedans, le `return` du deuxième envoi relâcherait celui du
  // premier par le `finally`) ; relâché sans attendre la relecture : la fenêtre se referme sur un succès.
  const enregistrementSupplementEnCours = useRef(false)
  const prestationAChange = useSaisieModifiee({ type, libelle, montantHt, dateDemande: dateDemandeSaisie, texteLibre: notes }, true)
  // Le focus, Tab et Échap de la fenêtre (FEN-Q1 : lib/focusApresGeste.ts, lib/clavierDesFenetres.ts).
  const fenetre = useFocusDeLaFenetre<HTMLDivElement>({
    fermer: onClose,
    enCours: saving,
    saisieModifiee: prestationAChange ? 'la prestation en cours de saisie' : null,
  })

  async function enregistrer(e: FormEvent) {
    e.preventDefault()
    const refusDuMontant = refusDesSaisies([['Montant HT prévu', montantHt, MONTANT_POSITIF]])
    if (refusDuMontant) { setErreur(refusDuMontant); return }
    if (enregistrementSupplementEnCours.current) return
    enregistrementSupplementEnCours.current = true
    setSaving(true)
    setErreur(null)
    try {
      const payload = {
        dossier_id: dossierId,
        type,
        libelle: libelle.trim(),
        montant_ht: nombreSaisi(montantHt, MONTANT_POSITIF),
        date_demande: dateDemande,
        notes: notes.trim() || null,
      }
      // La mise à jour retient la version lue et lit sa ligne (lib/versionLue.ts) : une autre session qui a changé la prestation
      // depuis n'est pas écrasée, et une mise à jour sans ligne rendue ne se dit pas faite.
      const { error } = supplement
        ? await (async () => {
          const reponse = await retenirLaVersionLue(
            supabase.from('supplements').update(payload).eq('id', supplement.id),
            { ...supplement }, ['type', 'libelle', 'montant_ht', 'date_demande', 'statut'],
          ).select('id').maybeSingle()
          return { error: reponse.error ?? (reponse.data ? null : { message: CHANGEE_DEPUIS }) }
        })()
        : await supabase.from('supplements').insert(payload)
      if (error) {
        setErreur(messageDeLEcriture(error, 'la prestation est peut-être enregistrée', 'La prestation n’a pas pu être enregistrée.'))
        return
      }
      onSaved()
      onClose()
    } finally {
      enregistrementSupplementEnCours.current = false
      setSaving(false)
    }
  }

  return (
    <div style={overlayStyle}>
      <div ref={fenetre} className="card" role="dialog" aria-modal="true" aria-labelledby="fenetre-prestation" style={{ width: 'min(480px, 92vw)' }}>
        <h2 id="fenetre-prestation" style={{ marginTop: 0 }}>{supplement ? 'Modifier la prestation' : 'Nouvelle prestation ponctuelle'}</h2>
        <form onSubmit={enregistrer}>
          <div className="field">
            <label htmlFor="sup-type">Type</label>
            <select id="sup-type" value={type} onChange={(e) => setType(e.target.value as TypeSupplement)}>
              {Object.entries(LABEL_TYPE_SUPPLEMENT).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="sup-libelle">Libellé</label>
            <input id="sup-libelle" required value={libelle} onChange={(e) => setLibelle(e.target.value)} placeholder="ex. Création de SASU, dépôt de statuts…" />
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="sup-montant">Montant HT prévu (€, facultatif)</label>
              <ChampNombre id="sup-montant" regles={MONTANT_POSITIF} value={montantHt} onChange={(e) => setMontantHt(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="sup-date">Date de la demande</label>
              <input id="sup-date" type="date" required value={dateDemande} onChange={(e) => setDateDemande(e.target.value)} />
            </div>
          </div>
          <div className="field">
            <label htmlFor="sup-notes">Notes (facultatif)</label>
            <textarea id="sup-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          {erreur && <p className="error-text">{erreur}</p>}
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
            <button type="button" className="btn btn-outline" onClick={onClose} disabled={saving}>Annuler</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}

function MarquerFactureeModal({ supplement, facturesDispo, onClose, onSaved }: {
  supplement: Supplement; facturesDispo: FactureOption[]; onClose: () => void; onSaved: () => void
}) {
  const [factureId, setFactureId] = useState('')
  const [saving, setSaving] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  // Verrou d'exécution en `useRef` (relecture adverse du 12/12/2026) : `disabled={saving}` laissait partir deux confirmations du
  // même rendu, la seconde ne trouvant plus la prestation « à facturer ».
  const facturationEnCours = useRef(false)
  // Le focus, Tab et Échap de la fenêtre (FEN-Q1 : lib/focusApresGeste.ts, lib/clavierDesFenetres.ts).
  const fenetre = useFocusDeLaFenetre<HTMLDivElement>({
    fermer: onClose,
    enCours: saving,
    saisieModifiee: factureId !== '' ? 'la facture choisie' : null,
  })

  async function confirmer() {
    if (facturationEnCours.current) return
    facturationEnCours.current = true
    setSaving(true)
    setErreur(null)
    try {
      // Sur la prestation encore « à facturer », telle qu'elle a été lue, et la ligne écrite lue : sans elle, rien n'est marqué.
      const { data, error: erreurMaj } = await supabase.from('supplements').update({ statut: 'facturee', facture_id: factureId || null })
        .eq('id', supplement.id).eq('statut', 'a_facturer').select('id').maybeSingle()
      const error = erreurMaj ?? (data ? null : { message: CHANGEE_DEPUIS })
      if (error) {
        setErreur(messageDeLEcriture(error, 'la prestation est peut-être marquée facturée', 'La prestation n’a pas pu être marquée facturée.'))
        return
      }
      onSaved()
      onClose()
    } finally {
      facturationEnCours.current = false
      setSaving(false)
    }
  }

  return (
    <div style={overlayStyle}>
      <div ref={fenetre} className="card" role="dialog" aria-modal="true" aria-labelledby="fenetre-prestation-facturee" style={{ width: 'min(440px, 92vw)' }}>
        <h2 id="fenetre-prestation-facturee" style={{ marginTop: 0 }}>Marquer « {supplement.libelle} » comme facturée</h2>
        <div className="field">
          <label htmlFor="sup-facture">Facture correspondante (facultatif)</label>
          <select id="sup-facture" value={factureId} onChange={(e) => setFactureId(e.target.value)}>
            <option value="">Aucune — facturée par un autre moyen</option>
            {facturesDispo.map((f) => <option key={f.id} value={f.id}>{f.numero ?? '(brouillon)'} — {f.tiers_nom}</option>)}
          </select>
        </div>
        {erreur && <p className="error-text">{erreur}</p>}
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={saving}>Annuler</button>
          <button type="button" className="btn btn-primary" onClick={confirmer} disabled={saving}>{saving ? 'Enregistrement…' : 'Confirmer'}</button>
        </div>
      </div>
    </div>
  )
}

function CompteFormModal({ dossierId, compte, onClose, onSaved }: {
  dossierId: string; compte: CompteCourantAssocie | null; onClose: () => void; onSaved: () => void
}) {
  const [nom, setNom] = useState(compte?.nom_associe ?? '')
  const [taux, setTaux] = useState(compte?.taux_interet_annuel != null ? nombreEnSaisie(compte.taux_interet_annuel) : '')
  const [saving, setSaving] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  // Même verrou que la prestation, pour la même raison : deux soumissions du même rendu ouvraient deux comptes courants
  // du même associé (`comptes_courants_associes` n'a d'unique que son identifiant), entre lesquels ses mouvements se
  // partageraient ensuite. Sous un nom à lui : `verrousExecution.test.ts` apparie pose et relâchement par NOM dans le
  // fichier, et deux homonymes s'y couvriraient l'un l'autre.
  const enregistrementCompteEnCours = useRef(false)
  const compteAChange = useSaisieModifiee({ nom, taux }, true)
  // Le focus, Tab et Échap de la fenêtre (FEN-Q1 : lib/focusApresGeste.ts, lib/clavierDesFenetres.ts).
  const fenetre = useFocusDeLaFenetre<HTMLDivElement>({
    fermer: onClose,
    enCours: saving,
    saisieModifiee: compteAChange ? 'le compte courant en cours de saisie' : null,
  })

  async function enregistrer(e: FormEvent) {
    e.preventDefault()
    const refusDuTaux = refusDesSaisies([['Taux d’intérêt annuel', taux, TAUX_AU_CENTIEME]])
    if (refusDuTaux) { setErreur(refusDuTaux); return }
    if (enregistrementCompteEnCours.current) return
    enregistrementCompteEnCours.current = true
    setSaving(true)
    setErreur(null)
    try {
      const payload = {
        dossier_id: dossierId,
        nom_associe: nom.trim(),
        taux_interet_annuel: nombreSaisi(taux, TAUX_AU_CENTIEME),
      }
      // Comme la prestation : la version lue retenue, la ligne écrite lue.
      const { error } = compte
        ? await (async () => {
          const reponse = await retenirLaVersionLue(
            supabase.from('comptes_courants_associes').update(payload).eq('id', compte.id),
            { ...compte }, ['nom_associe', 'taux_interet_annuel'],
          ).select('id').maybeSingle()
          return { error: reponse.error ?? (reponse.data ? null : { message: CHANGEE_DEPUIS }) }
        })()
        : await supabase.from('comptes_courants_associes').insert(payload)
      if (error) {
        setErreur(messageDeLEcriture(error, 'le compte courant est peut-être enregistré', 'Le compte courant n’a pas pu être enregistré.'))
        return
      }
      onSaved()
      onClose()
    } finally {
      enregistrementCompteEnCours.current = false
      setSaving(false)
    }
  }

  return (
    <div style={overlayStyle}>
      <div ref={fenetre} className="card" role="dialog" aria-modal="true" aria-labelledby="fenetre-compte-courant" style={{ width: 'min(420px, 92vw)' }}>
        <h2 id="fenetre-compte-courant" style={{ marginTop: 0 }}>{compte ? 'Modifier le compte' : "Nouveau compte courant d'associé"}</h2>
        <form onSubmit={enregistrer}>
          <div className="field">
            <label htmlFor="cca-nom">Nom de l'associé</label>
            <input id="cca-nom" required value={nom} onChange={(e) => setNom(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="cca-taux">Taux d'intérêt annuel (%, facultatif)</label>
            <ChampNombre id="cca-taux" regles={TAUX_AU_CENTIEME} value={taux} onChange={(e) => setTaux(e.target.value)} />
          </div>
          <p className="muted" style={{ fontSize: '0.82rem' }}>
            Indicatif — les intérêts ne sont pas calculés automatiquement (les conventions varient
            trop d'un cabinet à l'autre), à saisir comme mouvement « Intérêts » une fois déterminés.
          </p>
          {erreur && <p className="error-text">{erreur}</p>}
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
            <button type="button" className="btn btn-outline" onClick={onClose} disabled={saving}>Annuler</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}

// `onChanged` relit le compte (le `load` de l'onglet) : l'ajout attend cette relecture avant de relâcher son verrou.
// `motifLecture` : non nul quand l'historique des mouvements n'a pas été lu en entier — ni solde, ni « aucun mouvement ».
function MouvementsModal({ compte, mouvements, motifLecture, onClose, onChanged }: {
  compte: CompteCourantAssocie; mouvements: MouvementCca[]; motifLecture: string | null; onClose: () => void; onChanged: () => Promise<void>
}) {
  // La date proposée SUIT le jour tant qu'on n'y a pas touché (lib/jourDeParis.ts) : la fenêtre reste ouverte d'un mouvement à
  // l'autre, et une fenêtre ouverte la veille datait le mouvement de la veille.
  const [date, setDate, dateSaisie] = useDateDuJourProposee()
  const [type, setType] = useState<TypeMouvementCca>('apport')
  const [montant, setMontant] = useState('')
  const [libelle, setLibelle] = useState('')
  const [saving, setSaving] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  // Verrou d'exécution en `useRef` : deux soumissions du même rendu ajoutaient deux fois le même mouvement, compté deux
  // fois dans un solde toujours recalculé depuis l'historique complet (`mouvements_cca` n'a d'unique que son identifiant).
  // La fenêtre RESTE ouverte sur ce qu'elle écrit : le verrou ne se relâche qu'après la relecture du compte, sans quoi un
  // nouvel envoi partirait pendant qu'elle montre encore la liste et le solde d'avant. La suppression d'un mouvement le
  // partage (voir `supprimer`).
  const ajoutEnCours = useRef(false)
  const mouvementAChange = useSaisieModifiee({ date: dateSaisie, type, montant, libelle }, true)
  // Le focus, Tab et Échap de la fenêtre (FEN-Q1 : lib/focusApresGeste.ts, lib/clavierDesFenetres.ts).
  const fenetre = useFocusDeLaFenetre<HTMLDivElement>({
    fermer: onClose,
    enCours: saving,
    saisieModifiee: mouvementAChange ? 'le mouvement en cours de saisie' : null,
  })

  async function ajouter(e: FormEvent) {
    e.preventDefault()
    const refusDuMontant = refusDesSaisies([['Montant', montant, MONTANT_POSITIF]])
    if (refusDuMontant) { setErreur(refusDuMontant); return }
    // Le champ prenait `min="0.01"` : un mouvement de zéro ne part pas.
    if (!((nombreSaisi(montant, MONTANT_POSITIF) ?? 0) > 0)) { setErreur('Montant : un montant supérieur à zéro.'); return }
    if (ajoutEnCours.current) return
    ajoutEnCours.current = true
    setSaving(true)
    setErreur(null)
    try {
      const { error } = await supabase.from('mouvements_cca').insert({
        compte_id: compte.id, date, type, montant: nombreSaisi(montant, MONTANT_POSITIF) as number, libelle: libelle.trim() || null,
      })
      if (error) {
        setErreur(messageDeLEcriture(error, 'le mouvement est peut-être ajouté', 'Le mouvement n’a pas pu être ajouté.'))
        return
      }
      setMontant('')
      setLibelle('')
      await onChanged()
    } finally {
      ajoutEnCours.current = false
      setSaving(false)
    }
  }

  async function supprimer(m: MouvementCca) {
    if (!window.confirm('Supprimer ce mouvement ?')) return
    // Sa fonction JUMELLE `ajouter`, trente lignes plus haut, lit bien son erreur ; celle-ci, non —
    // exactement le couple `DocumentsTab.supprimer` / `supprimerSelection`. Le `onChanged()` qui
    // suit recharge, donc la ligne réapparaît : c'est un signal, mais MUET et ambigu, sur une
    // suppression que l'utilisateur vient de CONFIRMER. Le réflexe est alors de reconfirmer, et
    // d'obtenir le même silence — le défaut déjà payé sur `SuperPdpModal.retirer()`.
    // Et le solde d'un compte courant est TOUJOURS recalculé depuis l'historique complet : une
    // ligne qu'on croit retirée et qui reste est un solde que le cabinet croit faux.
    // Sous le verrou de la fenêtre, celui de l'ajout, relâché après la relecture du compte (relecture du 12/12/2026) : le
    // second envoi du même rendu, ne trouvant plus la ligne, faisait dire un refus d'un mouvement bien parti ; et ajouter
    // et supprimer ne partent jamais ensemble sur le même solde.
    if (ajoutEnCours.current) return
    ajoutEnCours.current = true
    try {
      const { data: retire, error: erreurRetrait } = await supabase.from('mouvements_cca').delete().eq('id', m.id).select('id').maybeSingle()
      const error = erreurRetrait ?? (retire ? null : AUCUNE_LIGNE_RETIREE)
      if (error) {
        setErreur(messageDeLEcriture(error, 'le mouvement est peut-être supprimé', "Ce mouvement n'a pas pu être supprimé."))
        return
      }
      setErreur(null)
      await onChanged()
    } finally {
      ajoutEnCours.current = false
    }
  }

  // `mouvements` arrive trié du plus récent au plus ancien (voir load()) — reconstitue le solde
  // après chaque ligne en parcourant dans l'ordre chronologique inverse, puis réaffiche du plus
  // récent au plus ancien comme un relevé, sans redemander à l'utilisateur de les additionner.
  const chronologique = [...mouvements].reverse()
  const avecSolde = chronologique
    .reduce<(MouvementCca & { soldeApres: number })[]>((acc, m) => {
      const precedent = acc.length > 0 ? acc[acc.length - 1].soldeApres : 0
      const soldeApres = Math.round((precedent + (m.type === 'retrait' ? -m.montant : m.montant)) * 100) / 100
      acc.push({ ...m, soldeApres })
      return acc
    }, [])
    .reverse()

  return (
    <div style={overlayStyle}>
      <div ref={fenetre} className="card" role="dialog" aria-modal="true" aria-labelledby="fenetre-mouvements-compte-courant" style={{ width: 'min(600px, 92vw)', maxHeight: '90vh', overflowY: 'auto' }}>
        <h2 id="fenetre-mouvements-compte-courant" style={{ marginTop: 0 }}>Mouvements — {compte.nom_associe}</h2>
        <p className="muted" style={{ marginTop: -8 }}>
          Solde actuel : {motifLecture
            ? <>non calculé : l’historique n’a pas pu être lu en entier ({motifLecture}).</>
            : <strong>{formatMoney(soldeCca(mouvements))}</strong>}
        </p>

        <form onSubmit={ajouter} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 16 }}>
          <div className="field" style={{ flex: '1 1 130px', marginBottom: 0 }}>
            <label htmlFor="mvt-date">Date</label>
            <input id="mvt-date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="field" style={{ flex: '1 1 110px', marginBottom: 0 }}>
            <label htmlFor="mvt-type">Type</label>
            <select id="mvt-type" value={type} onChange={(e) => setType(e.target.value as TypeMouvementCca)}>
              {Object.entries(LABEL_TYPE_MOUVEMENT_CCA).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
          <div className="field" style={{ flex: '1 1 100px', marginBottom: 0 }}>
            <label htmlFor="mvt-montant">Montant (€)</label>
            <ChampNombre id="mvt-montant" regles={MONTANT_POSITIF} required value={montant} onChange={(e) => setMontant(e.target.value)} />
          </div>
          <div className="field" style={{ flex: '2 1 160px', marginBottom: 0 }}>
            <label htmlFor="mvt-libelle">Libellé (facultatif)</label>
            <input id="mvt-libelle" value={libelle} onChange={(e) => setLibelle(e.target.value)} />
          </div>
          <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>{saving ? '…' : 'Ajouter'}</button>
        </form>
        {erreur && <p className="error-text">{erreur}</p>}

        {/* Repliée en fiches sous 860 pixels d'enveloppe (08/10/2026), comme les prestations : le solde et « Supprimer » sortaient de
            la vue, à toute largeur — la fenêtre n'a jamais plus de 600 pixels. Le cadre entoure les fiches, qui gardent leur jeu. */}
        <div className="table-scroll" style={{ border: '1px solid var(--color-border)', borderRadius: 8 }}>
          {mouvements.length === 0 ? (
            <div className="empty-state">{motifLecture ? 'L’historique n’a pas pu être lu en entier.' : 'Aucun mouvement enregistré.'}</div>
          ) : (
            <div className="tableau-adaptable">
              <table className="table-empilable table-empilable-en-carte">
                <thead><tr><th>Date</th><th>Type</th><th>Montant</th><th className="hide-mobile">Libellé</th><th>Solde</th><th></th></tr></thead>
                <tbody>
                  {avecSolde.map((m) => (
                    <tr key={m.id}>
                      <td data-libelle="Date">{formatDate(m.date)}</td>
                      <td data-libelle="Type">{LABEL_TYPE_MOUVEMENT_CCA[m.type]}</td>
                      <td data-libelle="Montant">{m.type === 'retrait' ? '-' : '+'}{formatMoney(m.montant)}</td>
                      <td className="hide-mobile" data-libelle="Libellé">{m.libelle ?? '—'}</td>
                      <td data-libelle="Solde">{motifLecture ? <span className="muted">—</span> : formatMoney(m.soldeApres)}</td>
                      <td className="td-actions"><button className="btn btn-danger btn-sm" onClick={() => supprimer(m)}>Supprimer</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
          <button type="button" className="btn btn-outline" onClick={onClose}>Fermer</button>
        </div>
      </div>
    </div>
  )
}

const overlayStyle: CSSProperties = {
  position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50, padding: 20,
}
