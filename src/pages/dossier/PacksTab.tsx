import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { ajouterMois, dernierJourDuMois, formatDate, formatMoney, premierJourDuMoisCourant } from '../../lib/format'
import { generatePack } from '../../lib/packGenerator'
import { lireTout } from '../../lib/lectureComplete'
import BandeauLecturePartielle from '../../components/BandeauLecturePartielle'
import type { Pack, Piece } from '../../lib/types'
import { finDePhrase, messageErreur } from '../../lib/messageErreur'
import { telechargerDuStockage } from '../../lib/apercu'
import { useDerniereLecture } from '../../lib/derniereLecture'
import { accorderLeGroupe, forme } from '../../lib/pluriel'
import { refusRenduParLaBase, retirerEtVerifier } from '../../lib/stockage'
import { gesteDuCabinetCoupe } from '../../lib/coupureDuReseau'

// Période proposée par défaut : le mois précédent en entier. Calculée sur le calendrier civil plutôt
// que via `Date.toISOString()`, qui rendait la veille du bon jour à Paris (minuit local = 22 h UTC la
// veille en été) — la période démarrait et finissait un jour trop tôt, et le pack ratait les pièces
// datées du dernier jour du mois.
function premierJourMoisPrecedent(): string {
  return ajouterMois(premierJourDuMoisCourant(), -1)
}
function dernierJourMoisPrecedent(): string {
  return dernierJourDuMois(premierJourMoisPrecedent())
}

export default function PacksTab({ dossierId, dossierNom }: { dossierId: string; dossierNom: string }) {
  const [packs, setPacks] = useState<Pack[]>([])
  const [periodeDebut, setPeriodeDebut] = useState(premierJourMoisPrecedent())
  const [periodeFin, setPeriodeFin] = useState(dernierJourMoisPrecedent())
  // `sansDate` est compté À PART et jamais fondu dans les autres : une pièce sans date n'appartient
  // à AUCUNE période (`gte`/`lte` écarte les NULL), donc la rattacher à celle-ci serait la compter
  // dans chaque pack. Elle n'était simplement pas comptée du tout ici — alors que le générateur, lui,
  // la recense déjà et la remonte après coup. L'opérateur choisissait donc une période, lisait
  // « 4 pièces », et apprenait après génération qu'il en existait 18 autres.
  //
  // L'aperçu garde la période pour laquelle il a été lu, et le motif d'une lecture partielle avec lui : voir `apercu` plus bas.
  const [preview, setPreview] = useState<{
    debut: string; fin: string; nbValidees: number; nbAValider: number; totalCentimes: number; sansDate: number; motif: string | null
  } | null>(null)
  // L'historique des packs, lu en entier ou non. Tronqué, il cache un pack déjà généré — donc déjà
  // envoyé au comptable, peut-être — et invite à le régénérer : les mêmes pièces lui partiraient
  // deux fois. Vide sur une lecture refusée, il affirmait « aucun pack » au lieu de le dire.
  const [motifPacks, setMotifPacks] = useState<string | null>(null)
  // Vrai tant que la PREMIÈRE lecture de l'historique n'est pas revenue : avant elle, la liste est vide faute d'avoir été
  // lue, et l'écran disait « Aucun pack généré pour l'instant. » au premier rendu — d'un dossier dont les packs sont peut-être
  // déjà partis au comptable. Il ne vaut que pour la première lecture : `loadPacks()` repart après une génération, et
  // l'historique déjà lu reste sous les yeux jusqu'à la relecture.
  const [chargementPacks, setChargementPacks] = useState(true)
  const [generating, setGenerating] = useState(false)
  // Verrou d'exécution en `useRef` : `setGenerating(true)` ne prend effet qu'au rendu suivant, donc `disabled={generating}`
  // laissait passer deux clics du même rendu — deux archives, deux lignes `packs`, deux livrables identiques dont l'un part
  // au comptable. Relâché APRÈS la relecture de l'historique : avant, l'écran rendrait le bouton sur une liste qui ne porte
  // pas encore le pack qu'il vient de générer, et inviterait à le refaire.
  const generationEnCours = useRef(false)
  const [error, setError] = useState<string | null>(null)

  // Seule la dernière lecture partie écrit : une relecture plus ancienne, revenue après, ne remplace rien (lib/derniereLecture.ts).
  const commencerLecture = useDerniereLecture()
  async function loadPacks() {
    const courante = commencerLecture()
    const lecture = await lireTout<Pack>((debut, fin) =>
      supabase.from('packs').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).order('generated_at', { ascending: false }).order('id').range(debut, fin),
    )
    if (!courante()) return
    setPacks(lecture.lignes)
    setMotifPacks(lecture.complete ? null : lecture.motif)
    setChargementPacks(false)
  }

  // L'APERÇU EST ANNULABLE, et c'est ce qui manquait. Ses dépendances ne sont pas `dossierId`
  // comme partout ailleurs : ce sont les DEUX DATES, que l'opérateur change à la main, écran
  // ouvert, plusieurs fois de suite. Deux changements rapprochés lancent donc deux lectures qui se
  // chevauchent, et c'est la DERNIÈRE ARRIVÉE qui écrit — pas la dernière demandée.
  //
  // ET LA COURSE PENCHE TOUJOURS DU MÊME CÔTÉ, ce qui la rend pire qu'un tirage au sort : `lireTout`
  // fait d'autant plus d'allers-retours que la période est large, donc la lecture de la période
  // LARGE est la plus lente. Rétrécir la période — « finalement, juillet seul » — est le geste
  // courant, et c'est précisément celui qui laisse à l'écran le compte et le total de la période
  // d'avant, sous des dates qui en annoncent une autre.
  //
  // Ce que ça coûte : l'opérateur lit « 22 pièces validées — 1 697,39 € », génère, et le pack ne
  // contient pas cela. C'est le même écran dont l'aperçu était déjà « plus optimiste que le
  // générateur qui allait refuser juste après » — et le motif de l'aperçu se trompe de la même façon,
  // une lecture périmée pouvant effacer le bandeau d'une période réellement partielle.
  //
  // Le garde est le drapeau d'annulation déjà utilisé par l'aperçu de `FichePiece` : la lecture
  // continue (on ne peut pas rappeler une requête partie), mais elle n'écrit plus.
  async function loadPreview(estPerimee: () => boolean = () => false) {
    // Lue par tranches : l'aperçu annonce ce que contiendra un livrable envoyé au comptable, et
    // `packGenerator` REFUSE déjà de produire un pack sur une lecture incomplète. L'aperçu, lui,
    // affichait un total tronqué sans le dire — donc plus optimiste que le générateur qui allait
    // refuser juste après.
    const lecture = await lireTout<Pick<Piece, 'statut' | 'montant_ttc'>>((debut, fin) =>
      supabase.from('pieces').select('statut, montant_ttc', { count: 'exact' })
        .eq('dossier_id', dossierId)
        .gte('date_piece', periodeDebut).lte('date_piece', periodeFin)
        .order('id').range(debut, fin),
    )
    // Les pièces sans date, par une requête à part : `gte`/`lte` ne les rend jamais, une comparaison
    // avec NULL n'étant jamais vraie en SQL. Même lecture que `packGenerator`, pour que l'écran et
    // le livrable disent la même chose au même moment.
    const sansDate = await lireTout<{ id: string }>((debut, fin) =>
      supabase.from('pieces').select('id', { count: 'exact' })
        .eq('dossier_id', dossierId).eq('statut', 'validee').is('date_piece', null)
        .order('id').range(debut, fin),
    )
    // Le contrôle est posé APRÈS les deux lectures et AVANT la première écriture : c'est le seul
    // endroit qui vaille, puisque la course se joue sur l'ordre d'ARRIVÉE. Le poser avant les
    // lectures ne verrait rien — à ce moment-là, la demande est encore la plus récente.
    if (estPerimee()) return
    const rows = lecture.lignes
    setPreview({
      debut: periodeDebut,
      fin: periodeFin,
      motif: lecture.complete && sansDate.complete ? null : (lecture.motif ?? sansDate.motif),
      nbValidees: rows.filter((r) => r.statut === 'validee').length,
      nbAValider: rows.filter((r) => r.statut === 'a_valider').length,
      // En centimes entiers, comme le récapitulatif du pack (lib/packGenerator.ts) : une somme de flottants n'est pas un total.
      totalCentimes: rows.filter((r) => r.statut === 'validee').reduce((s, r) => s + Math.round((r.montant_ttc ?? 0) * 100), 0),
      sansDate: sansDate.lignes.length,
    })
  }

  useEffect(() => { loadPacks() }, [dossierId])
  useEffect(() => {
    let perimee = false
    loadPreview(() => perimee)
    return () => { perimee = true }
  }, [dossierId, periodeDebut, periodeFin])

  // L'aperçu d'une AUTRE période ne dit rien de celle-ci : dès que les dates changent, il ne se montre plus — ni compte,
  // ni total, ni bandeau de la période d'avant —, et « Générer » attend la lecture de la nouvelle, au lieu de les laisser
  // sous les nouvelles dates jusqu'à son retour.
  const apercu = preview !== null && preview.debut === periodeDebut && preview.fin === periodeFin ? preview : null

  async function handleGenerate() {
    // Posé avant le `try` : dedans, le `return` du deuxième clic sortirait par le `finally` et relâcherait le verrou du
    // premier, encore en cours.
    if (generationEnCours.current) return
    generationEnCours.current = true
    setGenerating(true)
    setError(null)
    try {
      // Le compte d'abord (relecture adverse du 12/12/2026) : lu après la génération, une session expirée laissait l'archive et
      // le récapitulatif déposés sans ligne qui les désigne, et `user!` levait un message en anglais.
      const { data: userData } = await supabase.auth.getUser()
      const auteur = userData.user?.id ?? null
      if (auteur === null) {
        setError('Votre session n’est plus ouverte : reconnectez-vous, puis générez le pack. Rien n’a été déposé.')
        return
      }
      const { nbPieces, totalTtc, storagePathZip, storagePathExcel, manquantes, sansDate } = await generatePack(dossierId, dossierNom, periodeDebut, periodeFin)
      // Le ZIP et l'Excel sont déjà dans le stockage à ce stade : sans cette ligne, ils y restent
      // sans que rien ne pointe dessus. Taire l'échec laissait l'écran afficher une génération
      // réussie et une liste inchangée, sans expliquer pourquoi.
      const { error: packError } = await supabase.from('packs').insert({
        dossier_id: dossierId,
        periode_debut: periodeDebut,
        periode_fin: periodeFin,
        generated_by: auteur,
        storage_path_zip: storagePathZip,
        storage_path_excel: storagePathExcel,
        nb_pieces: nbPieces,
        total_ttc: totalTtc,
      })
      if (packError) {
        // L'ARCHIVE ET LE RÉCAPITULATIF SONT DÉJÀ DÉPOSÉS, et la ligne qui les désigne n'est pas écrite (relecture adverse du
        // 12/12/2026) : ils restaient au stockage sans un mot. La règle des dépôts du cabinet (lib/retraitDuDepot.ts,
        // DEPOT-CABINET-Q1) : retirés sur un refus RENDU par la base seulement, le retrait vérifié et dit ; sans réponse — une
        // coupure —, la ligne a peut-être été écrite : rien n'est retiré, l'écran le dit et relit l'historique.
        if (refusRenduParLaBase(packError)) {
          const bilan = await retirerEtVerifier('packs', [storagePathZip, storagePathExcel], 'PacksTab', dossierId)
          setError(`${finDePhrase(messageErreur(packError, 'Le pack n’a pas pu être enregistré.'))} ${
            bilan.restes.length === 0
              ? 'L’archive et le récapitulatif déposés ont été retirés.'
              : 'L’archive et le récapitulatif déposés n’ont pas pu être retirés : ils restent dans le stockage, sans pack qui les désigne.'}`)
          return
        }
        setError(gesteDuCabinetCoupe(packError, 'le pack est peut-être enregistré')
          ?? `${finDePhrase(messageErreur(packError, 'La base n’a rien rendu.'))} On ne sait pas si le pack a été enregistré : l’archive et le récapitulatif n’ont pas été retirés. Relisez l’historique avant de le régénérer.`)
        await loadPacks()
        return
      }
      // Le pack est généré et enregistré, mais peut-être incomplet. Deux manques distincts, tous deux
      // à dire ici et pas seulement dans une feuille du classeur : un fichier qu'on n'a pas pu
      // récupérer, et une pièce validée sans date — celle-ci n'entre dans aucune période, donc dans
      // aucun pack, et rien ne le signalait jusqu'ici.
      const avertissements: string[] = []
      if (manquantes.length > 0) {
        // Un fichier manque pour plus d'une raison (introuvable, chemin hors du dossier, original d'une facture reprise) : la
        // raison de chacun est dans le récapitulatif, jamais « introuvable » de tous (relecture adverse du 12/12/2026).
        avertissements.push(`${accorderLeGroupe(manquantes.length, 'fichier[s] [n’a|n’ont] pas pu être ajouté[s] à l’archive')} : ${manquantes.slice(0, 3).join(', ')}${manquantes.length > 3 ? '…' : '.'} La raison de chacun est dans le récapitulatif, feuilles « Pièces manquantes » et « Factures reprises ».`)
      }
      if (sansDate.length > 0) {
        avertissements.push(`${accorderLeGroupe(sansDate.length, 'pièce[s] validée[s] de ce dossier [n\'a|n\'ont] pas de date')} : ${forme(sansDate.length, 'elle ne figure', 'elles ne figurent')} dans aucun pack, quelle que soit la période — ${sansDate.slice(0, 3).join(', ')}${sansDate.length > 3 ? '…' : '.'} ${forme(sansDate.length, 'Lui', 'Leur')} donner une date pour ${forme(sansDate.length, 'qu\'elle y entre', 'qu\'elles y entrent')}. Voir l'onglet « Pièces sans date ».`)
      }
      if (avertissements.length > 0) setError(`Pack généré, mais : ${avertissements.join(' ')}`)
      await loadPacks()
    } catch (err) {
      setError(messageErreur(err, 'La génération a échoué.'))
    } finally {
      generationEnCours.current = false
      setGenerating(false)
    }
  }

  // LISAIT SON ERREUR PUIS FAISAIT `return` — donc le bouton de téléchargement d'un pack ne faisait
  // visiblement RIEN, sur le livrable qu'on envoie au comptable. Même défaut que l'export
  // d'InformationsTab, sur l'autre chemin de téléchargement du MÊME fichier.
  const telechargementEnCours = useRef(false)
  async function download(path: string) {
    if (telechargementEnCours.current) return
    telechargementEnCours.current = true
    try {
      // Le nom du fichier est celui que `generatePack` a composé dans le chemin (Pack_<dossier>_<période>.zip, Recap.xlsx), jamais une saisie.
      const resultat = await telechargerDuStockage('packs', path, 60, dossierId, path.slice(path.lastIndexOf('/') + 1))
      if (!resultat.ok) setError(resultat.message)
    } finally {
      telechargementEnCours.current = false
    }
  }

  return (
    <>
      <div className="card" style={{ marginBottom: 20 }}>
        <h3 style={{ marginTop: 0 }}>Générer un pack</h3>
        <div className="field-row">
          <div className="field">
            <label htmlFor="debut">Du</label>
            <input id="debut" type="date" value={periodeDebut} onChange={(e) => setPeriodeDebut(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="fin">Au</label>
            <input id="fin" type="date" value={periodeFin} onChange={(e) => setPeriodeFin(e.target.value)} />
          </div>
        </div>

        {apercu && (
          <p className="muted">
            {accorderLeGroupe(apercu.nbValidees, 'pièce[s] validée[s]')} — {formatMoney(apercu.totalCentimes / 100)}
            {apercu.nbAValider > 0 && (
              <span style={{ color: 'var(--color-warning)' }}> · {accorderLeGroupe(apercu.nbAValider, 'pièce[s] encore à valider')} dans cette période, {forme(apercu.nbAValider, 'non incluse', 'non incluses')}</span>
            )}
            {apercu.sansDate > 0 && (
              <span style={{ color: 'var(--color-warning)' }}>
                {' '}· {accorderLeGroupe(apercu.sansDate, 'pièce[s] validée[s]')} sans date — {forme(apercu.sansDate, 'elle n’entre', 'elles n’entrent')} dans AUCUNE
                période et {forme(apercu.sansDate, 'sera recensée', 'seront recensées')} à part dans le récapitulatif
              </span>
            )}
          </p>
        )}

        <BandeauLecturePartielle
          quoi="Les pièces de la période"
          motif={apercu?.motif ?? null}
          consequence={
            'Le compte et le total ci-dessus portent donc sur une partie des pièces. La génération ' +
            'du pack refusera de toute façon tant que la lecture est partielle.'
          }
        />

        {error && <p className="error-text">{error}</p>}

        <button className="btn btn-primary" onClick={handleGenerate} disabled={generating || !apercu || apercu.nbValidees === 0}>
          {generating ? 'Génération…' : 'Générer le pack'}
        </button>
      </div>

      <h3>Historique</h3>
      <BandeauLecturePartielle
        quoi="Les packs déjà générés"
        accord="lus"
        motif={motifPacks}
        consequence={
          'Un pack peut donc manquer à l’historique ci-dessous sans avoir disparu : avant d’en ' +
          'régénérer un pour une période, vérifiez qu’il n’a pas déjà été envoyé.'
        }
      />
      {/* Repliée en fiches sous 520 pixels de carte (08/10/2026) : sur téléphone, les boutons « ZIP » et « Excel » de chaque pack
          passaient derrière un défilement latéral que rien n'annonce. */}
      <div className="card table-scroll" style={{ padding: 0 }}>
        {chargementPacks ? (
          // Ni l'historique ni « Aucun pack… » : tant que rien n'a été lu, ni l'un ni l'autre ne serait vrai.
          <p className="muted" style={{ padding: 20 }}>Chargement…</p>
        ) : packs.length === 0 ? (
          // « Aucun pack » seulement sur une lecture COMPLÈTE : une lecture refusée rend aussi une
          // liste vide, et l'affirmation deviendrait fausse au lieu d'une panne dite.
          <div className="empty-state">
            {motifPacks ? 'L’historique n’a pas pu être lu.' : 'Aucun pack généré pour l\'instant.'}
          </div>
        ) : (
          <div className="tableau-adaptable">
            <table className="table-empilable-etroite">
              <thead>
                <tr>
                  <th>Période</th>
                  <th>Générée le</th>
                  <th>Pièces</th>
                  <th>Total</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {packs.map((p) => (
                  <tr key={p.id}>
                    <td data-libelle="Période">{formatDate(p.periode_debut)} → {formatDate(p.periode_fin)}</td>
                    <td data-libelle="Générée le">{formatDate(p.generated_at)}</td>
                    <td data-libelle="Pièces">{p.nb_pieces}</td>
                    <td data-libelle="Total">{formatMoney(p.total_ttc)}</td>
                    <td className="td-boutons" style={{ display: 'flex', gap: 8 }}>
                      <button className="btn btn-outline btn-sm" onClick={() => download(p.storage_path_zip)}>ZIP</button>
                      <button className="btn btn-outline btn-sm" onClick={() => download(p.storage_path_excel)}>Excel</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  )
}
