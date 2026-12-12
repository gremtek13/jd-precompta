import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { lireTout } from '../../lib/lectureComplete'
import { motifDeLaLecture, motifSelonLEspace } from '../../lib/motifAuClient'
import { montantsEnregistres, phraseDeLaRemise } from '../../lib/remiseParLigne'
import { mentionsImprimees, numeroTvaImprime, type DossierCii } from '../../lib/factureCii'
import { formatDate, formatMoney, formaterPrixUnitaire, formaterQuantite } from '../../lib/format'
import type { FactureEmise, FactureLigne } from '../../lib/types'
import { MENTIONS_FIGEES_EXPORTEES } from '../../lib/mentionsFigees'
import { ceQueLaFactureInternationaleImprime } from '../../lib/factureInternationaleVue'
import {
  FACTURE_D_AVANT, LOGO_EN_LECTURE, ceQueLaFactureImprime, logoNonImprime, motifDuLogoNonImprime, tauxImprime as tauxLisible, uniteImprimee,
} from '../../lib/mentionsFigeesVue'
import { lireLeLogo } from '../../lib/logoDesFacturesLecture'
import type { LogoLu } from '../../lib/logoDesFactures'
import { acompteSansLecture, lireLAcompteDeLaFacture } from '../../lib/acompteDeLaFactureLecture'
import { ceQueLAcompteImprime, type LectureAcompte } from '../../lib/acompteDeLaFactureVue'
import { useFocusDeLaFenetre } from '../../lib/focusApresGeste'
import type { EspaceVentes } from '../../lib/espaceVentes'
import { FACTURE_DEJA_PAYEE_PREVUE, mentionDeLaFactureDejaPayee } from '../../lib/factureDejaPayee'

// Aperçu imprimable d'une facture validée — pas de génération PDF côté serveur pour l'instant (voir
// discussion sur la transmission via une plateforme agréée, pas encore branchée) : la boîte de
// dialogue d'impression du navigateur ("Enregistrer en PDF") suffit à obtenir un fichier envoyable en
// attendant. Seul .facture-imprimable reste à l'impression (voir index.css) : tout le reste de l'appli
// (menu, boutons, autres onglets) en est retiré, et la facture se pagine comme un document.
//
// SA MISE EN PAGE N'EST JAMAIS EN LIGNE (voile, carte, rangée de boutons : index.css, avant le bloc d'impression). Un style en
// ligne l'emporte sur toute règle de feuille, `@media print` comprise : le `display: flex` de la rangée des boutons les
// faisait imprimer sur chaque facture, et ceux du voile et de la carte la faisaient imprimer tronquée (FactureApercu.test.tsx).
//
// Le dossier tel que la page l'a lu : son statut de TVA décide du numéro imprimé sous l'émetteur d'une facture d'AVANT, qui ne
// le fige pas (la facture électronique le prend de même).
//
// UNE FACTURE QUI A FIGÉ SES MENTIONS (étape A7b ; `mentions_figees` vrai, lib/mentionsFigeesVue.ts) n'imprime que SES
// colonnes : le nom légal et l'identité, le numéro de TVA que la base a écrit — jamais recalculé —, les conditions de paiement,
// le RIB confirmé, les mentions complémentaires et le pied de page, le logo vérifié à son empreinte figée, le numéro
// d'engagement pour tout acheteur, l'unité et la référence de chaque ligne. Rien n'y est relu du dossier : `dossier` ne sert
// plus qu'à une facture d'avant, qui s'imprime comme hier, et dont l'écran — jamais le papier — dit qu'elle n'a pas figé ses
// mentions (`.facture-imprimable-avis`, que l'impression retire).
//
// LE MANDAT (étape P4) : une facture figée dont `mandataire_nom` n'est pas nul — le cabinet l'a validée — imprime « Facture établie par
// <cabinet> au nom et pour le compte de <nom légal> » (« Avoir établi par … »), juste sous l'identité de l'émetteur, dans les deux
// espaces ; nul, ou facture d'avant, rien. Aucune mise en page en ligne.
//
// L'ACOMPTE D'UN DEVIS (étape P5b4b, derrière `ACOMPTES_PREVUS`) : la facture d'acompte, la finale et l'avoir d'un acompte
// impriment leur titre et leurs références tels que `ceQueLAcompteImprime` (lib/acompteDeLaFactureVue.ts) les décide, sur
// la lecture de lib/acompteDeLaFactureLecture.ts gardée avec la facture lue. Drapeau baissé, ou sans acompte, rien ne
// change ; pas encore lue ou illisible, l'écran le dit et l'impression ne s'offre pas.
// QUI REGARDE (`espace`, obligatoire) : au client, le motif de la base sort des phrases pour l'infobulle (PRAT-Q1 (A)).
/** Ce que l'écran dit tant que l'impression attend la vérification du logo figé. */
const IMPRESSION_RETENUE_PAR_LE_LOGO = 'Le logo se vérifie… L’impression s’offrira une fois sa vérification finie, le logo imprimé s’il est vérifié.'

export default function FactureApercu({ facture, dossier, espace, onClose }: {
  facture: FactureEmise; dossier: DossierCii; espace: EspaceVentes; onClose: () => void
}) {
  // Le focus, Tab et Échap de la fenêtre (FEN-Q1 : lib/focusApresGeste.ts, lib/clavierDesFenetres.ts).
  const fenetre = useFocusDeLaFenetre<HTMLDivElement>({
    fermer: onClose,
    enCours: false,
    saisieModifiee: null,
  })
  const [lignes, setLignes] = useState<FactureLigne[] | null>(null)
  // Numéro de la facture corrigée, affiché uniquement pour un avoir (voir facture_origine_id) — une
  // requête à part plutôt qu'une jointure : FacturesTab connaît déjà cette info pour ses propres
  // lignes de tableau (elle a toute la liste en mémoire), mais l'aperçu peut aussi être ouvert seul.
  // Gardé AVEC la facture corrigée lue : une réponse arrivée pour une autre ne s'inscrit pas ; introuvable ou sans numéro, elle
  // est « non lue » comme une lecture refusée.
  const [origineLue, setOrigineLue] = useState<{ id: string; numero: string | null } | null>(null)
  const [lignesIllisibles, setLignesIllisibles] = useState<string | null>(null)
  // Les mentions de la facture électronique (ligne 28.5, étape c4) : celles qu'elle porte, et seulement elles — une
  // facture d'avant les a nulles, et rien ne s'y imprime à leur place.
  const figee = MENTIONS_FIGEES_EXPORTEES ? ceQueLaFactureImprime(facture) : null
  const dAvant = MENTIONS_FIGEES_EXPORTEES && figee === null
  const mentions = figee ? figee.mentions : mentionsImprimees(facture)
  const numeroTva = figee ? figee.numeroTva : numeroTvaImprime(facture, dossier)
  // Le client établi hors de France (étape e7b) : de ses seules colonnes figées, la mention de son régime comprise ; nul pour une
  // facture d'avant, un brouillon, ou drapeau baissé — l'aperçu d'hier.
  const international = ceQueLaFactureInternationaleImprime(facture)
  const mentionDejaPayee = FACTURE_DEJA_PAYEE_PREVUE ? mentionDeLaFactureDejaPayee(facture) : null

  // LE LOGO FIGÉ, relu dans le seau des ventes et montré seulement APRÈS que son empreinte recalculée a été trouvée égale à
  // celle que la facture a figée (lib/logoDesFacturesLecture.ts). L'image est une URL d'objet créée avec la réponse et
  // révoquée au nettoyage ; une réponse arrivée pour un autre logo ne s'inscrit pas.
  const logoChemin = figee?.logo?.chemin ?? null
  const logoEmpreinte = figee?.logo?.empreinte ?? null
  const [logoLu, setLogoLu] = useState<{ cle: string; lu: LogoLu; url: string | null } | null>(null)
  useEffect(() => {
    if (logoChemin === null || logoEmpreinte === null) return
    let annule = false
    let url: string | null = null
    lireLeLogo({ chemin: logoChemin, empreinte: logoEmpreinte }).then((lu) => {
      if (annule) return
      url = lu.etat === 'verifie' ? URL.createObjectURL(lu.corps) : null
      setLogoLu({ cle: `${logoChemin}|${logoEmpreinte}`, lu, url })
    })
    return () => {
      annule = true
      if (url !== null) URL.revokeObjectURL(url)
      setLogoLu(null)
    }
  }, [logoChemin, logoEmpreinte])
  const logoCourant = logoLu?.cle === `${logoChemin}|${logoEmpreinte}` ? logoLu : null
  const avisLogo = logoChemin === null ? null : logoCourant === null ? LOGO_EN_LECTURE : logoNonImprime(logoCourant.lu, espace)
  const motifDuLogo = logoCourant === null ? null : motifDuLogoNonImprime(logoCourant.lu)
  // L'unité ne prend une colonne que sur une facture figée dont une ligne en porte une.
  // L'acompte, lu pour CETTE facture : une réponse arrivée pour une autre ne s'applique pas ; le drapeau baissé, sans lecture.
  const [acompteLu, setAcompteLu] = useState<LectureAcompte | null>(null)
  useEffect(() => {
    let annule = false
    lireLAcompteDeLaFacture({ id: facture.id, dossier_id: facture.dossier_id, type: facture.type, facture_origine_id: facture.facture_origine_id })
      .then((lu) => { if (!annule) setAcompteLu(lu) })
    return () => { annule = true }
  }, [facture.id, facture.dossier_id, facture.type, facture.facture_origine_id])
  const acompteCourant = (acompteLu?.factureId === facture.id ? acompteLu : null) ?? acompteSansLecture(facture.id)
  const acompteImprime = ceQueLAcompteImprime(facture, acompteCourant)
  const avisAcompte = acompteImprime.etat === 'retenu' ? acompteImprime.avis : null

  const avecUnite = figee !== null && (lignes ?? []).some((l) => l.unite != null)
  const colonnes = avecUnite ? 7 : 6

  // CET APERÇU EST LE DOCUMENT QU'ON IMPRIME ET QU'ON ENVOIE (voir .facture-imprimable).
  // `data ?? []` sur une lecture refusée y produisait un tableau de lignes VIDE sous des totaux
  // bien présents — une facture qui se contredit elle-même, sur le seul document légal que cet
  // écran produise. On dit qu'on n'a pas lu, plutôt que d'imprimer un vide qui ressemble à zéro.
  //
  // ET ELLES SE LISENT EN ENTIER (relecture adverse du 12/12/2026) : par `lireTout` (lib/lectureComplete.ts), tri total terminé
  // par la clé. Une lecture que le plafond de PostgREST aurait tronquée sans le dire imprimait une facture amputée de ses
  // dernières lignes sous des totaux entiers ; lue en partie, elle se dit comme une lecture refusée, et l'impression attend.
  useEffect(() => {
    // Les lignes d'une facture quittée ne s'écrivent pas sous une autre (audit des courses du 28/11/2026).
    let annule = false
    // Le refus de la base, s'il en est un : son message seul, comme hier, plutôt que le récit de la lecture interrompue.
    let refus: { message: string } | null = null
    lireTout<FactureLigne>((debut, fin) => supabase.from('facture_lignes').select('*', { count: 'exact' })
      .eq('facture_id', facture.id).order('ordre').order('id').range(debut, fin)
      .then((r) => { if (r.error) refus = r.error; return r }))
      .then((lu) => {
        if (annule) return
        if (!lu.complete) {
          setLignesIllisibles(refus !== null
            ? motifDeLaLecture("Les lignes n'ont pas pu être lues", refus)
            : motifDeLaLecture("Les lignes n'ont pas pu être lues en entier", { message: lu.motif ?? 'lecture incomplète' }))
          return
        }
        setLignesIllisibles(null)
        setLignes(lu.lignes)
      }, (e: unknown) => {
        if (!annule) setLignesIllisibles(motifDeLaLecture("Les lignes n'ont pas pu être lues", e))
      })
    return () => { annule = true }
  }, [facture.id])

  // Le numéro de la facture corrigée : sur un avoir, c'est une référence qui part au client. Une
  // lecture refusée le faisait simplement disparaître de l'aperçu, donc de l'impression.
  useEffect(() => {
    const id = facture.facture_origine_id
    if (!id) return
    let annule = false
    supabase.from('factures_emises').select('numero').eq('id', id).maybeSingle()
      .then(({ data, error }) => { if (!annule) setOrigineLue({ id, numero: error ? null : (data?.numero ?? null) }) })
    return () => { annule = true }
  }, [facture.facture_origine_id])
  const origineCourante = origineLue !== null && origineLue.id === facture.facture_origine_id ? origineLue : null
  const numeroOrigine = origineCourante === null ? null : (origineCourante.numero ?? '— non lu')
  const referenceDOrigine = facture.type === 'avoir' && (acompteImprime.etat !== 'imprime' || acompteImprime.referenceDOrigine)

  // L'IMPRESSION ATTEND CE QU'ELLE IMPRIME (relecture adverse du 27/11/2026) : les lignes revenues et lues — sinon le tableau
  // dit « Chargement… » ou l'erreur sous des totaux bien présents —, et, sur un avoir, le numéro de la facture qu'il corrige,
  // la référence que le client reçoit. Elle attendait déjà l'acompte ; un PDF enregistré avant ces lectures partait faux.
  // ET LE LOGO FIGÉ (relecture adverse du 12/12/2026) : un PDF enregistré pendant sa vérification partait sans lui. L'impression
  // attend qu'il soit vérifié, refusé ou absent — une vérification qui échoue ne retient rien : la facture s'imprime sans logo,
  // comme hier, sous l'avis qui le dit —, et l'écran dit pourquoi elle attend.
  const logoEnVerification = logoChemin !== null && logoCourant === null
  const impressionRetenue = logoEnVerification || avisAcompte !== null || lignes === null || lignesIllisibles !== null
    || (referenceDOrigine && (origineCourante === null || origineCourante.numero === null))
  // Le raccourci du navigateur (Ctrl+P, Cmd+P) imprime la même carte (index.css) : retenu comme le bouton.
  useEffect(() => {
    if (!impressionRetenue) return
    const retenir = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'p' || e.key === 'P')) e.preventDefault()
    }
    window.addEventListener('keydown', retenir)
    return () => window.removeEventListener('keydown', retenir)
  }, [impressionRetenue])

  return (
    <div className="facture-apercu-voile">
      <div ref={fenetre} className="card facture-imprimable" role="dialog" aria-modal="true" aria-labelledby="fenetre-vente-apercu">
        <div className="facture-imprimable-actions">
          <button type="button" className="btn btn-outline btn-sm" onClick={onClose}>Fermer</button>
          <button type="button" className="btn btn-primary btn-sm" disabled={impressionRetenue} title={logoEnVerification ? IMPRESSION_RETENUE_PAR_LE_LOGO : undefined} onClick={() => window.print()}>Imprimer / Enregistrer en PDF</button>
        </div>
        {(dAvant || avisLogo || avisAcompte) && (
          <div className="facture-imprimable-avis" role="note">
            {/* Pourquoi l'impression attend, en texte (un `title` ne se voit pas au doigt) ; l'impression retire ces avis. */}
            {logoEnVerification && <p data-impression-retenue>{IMPRESSION_RETENUE_PAR_LE_LOGO}</p>}
            {dAvant && <p>{FACTURE_D_AVANT}</p>}
            {avisLogo && <p title={motifDuLogo ?? undefined}>{avisLogo}</p>}
            {avisAcompte && <p>{avisAcompte}</p>}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 20, flexWrap: 'wrap', marginBottom: 24 }}>
          {/* L'émetteur prend la place qui reste, et sa ligne la plus longue (une autre mention de l'identité) passe à la ligne
              plutôt que de pousser le numéro de la facture sous lui. */}
          <div style={{ flex: '1 1 260px', minWidth: 0 }}>
            {logoCourant?.url && <img className="facture-logo" src={logoCourant.url} alt="Logo" />}
            <strong>{figee ? figee.nom : facture.emetteur_nom}</strong>
            {facture.emetteur_adresse && <div className="muted" style={{ whiteSpace: 'pre-line' }}>{facture.emetteur_adresse}</div>}
            {facture.emetteur_siret && <div className="muted">SIRET {facture.emetteur_siret}</div>}
            {figee?.identite.map((t) => <div key={t} className="muted" style={{ whiteSpace: 'pre-line' }}>{t}</div>)}
            {numeroTva && <div className="muted">N° TVA intracommunautaire {numeroTva}</div>}
            {figee?.mandat && <div className="muted">{figee.mandat}</div>}
          </div>
          {/* Aligné à droite à côté de l'émetteur, à gauche sous lui sur un téléphone (index.css, `.facture-entete-numero`). */}
          <div className="facture-entete-numero">
            <h2 id="fenetre-vente-apercu" style={{ margin: 0 }}>{acompteImprime.etat === 'imprime' ? acompteImprime.titre : facture.type === 'avoir' ? 'AVOIR' : 'FACTURE'} {facture.numero}</h2>
            {referenceDOrigine && (
              <div className="muted">En référence à la facture {numeroOrigine ?? '…'}</div>
            )}
            {acompteImprime.etat === 'imprime' && acompteImprime.references.map((r) => <div key={r} className="muted">{r}</div>)}
            <div className="muted">Émise le {formatDate(facture.date_emission)}</div>
            {facture.date_echeance && <div className="muted">Échéance le {formatDate(facture.date_echeance)}</div>}
          </div>
        </div>

        <div style={{ marginBottom: 20 }}>
          <span className="muted" style={{ display: 'block', marginBottom: 2 }}>Facturé à</span>
          <strong>{facture.tiers_nom}</strong>
          {facture.tiers_adresse && <div className="muted" style={{ whiteSpace: 'pre-line' }}>{facture.tiers_adresse}</div>}
          {facture.tiers_siret && <div className="muted">SIRET {facture.tiers_siret}</div>}
          {international?.pays && <div className="muted">Pays : {international.pays}</div>}
          {international?.numeroTva && <div className="muted">N° TVA {international.numeroTva}</div>}
        </div>

        {mentions.length > 0 && (
          <div className="muted" style={{ marginBottom: 20 }}>
            {mentions.map((m) => <div key={m.libelle}>{m.libelle} : {m.texte}</div>)}
          </div>
        )}

        {/* Sur téléphone, six colonnes dans 316 pixels coupaient les mots en leur milieu (« DÉSIG / NATIO / N », une désignation à
            une syllabe par ligne) : sous 520 pixels d'enveloppe, chaque ligne devient une fiche, la désignation en tête, sans
            libellé. Pas `table-empilable`, dont le seuil de 860 pixels replierait aussi la facture IMPRIMÉE : l'enveloppe d'une
            page A4 mesure de 650 à 680 pixels, et le document qu'on envoie aurait perdu ses colonnes. Au-dessus de 520 pixels —
            l'impression comprise — le tableau garde ses colonnes, dont la désignation prend la place que les chiffres laissent
            (`table-layout: auto`, voir index.css). */}
        <div className="table-scroll tableau-adaptable">
          <table className="table-empilable-etroite">
            <thead>
              <tr>
                <th>Désignation</th><th>Qté</th>{avecUnite && <th>Unité</th>}<th>PU HT</th><th>TVA</th><th>Total HT</th><th>Total TTC</th>
              </tr>
            </thead>
            <tbody>
              {lignesIllisibles ? (
                // La phrase d'abord, le message de la base entre parenthèses au cabinet, en infobulle au client (PRAT3-Q1, PRAT-Q1).
                <tr><td colSpan={colonnes} className="error-text" title={motifSelonLEspace(espace, lignesIllisibles).infobulle}>
                  {motifSelonLEspace(espace, lignesIllisibles).texte}
                </td></tr>
              ) : lignes === null ? (
                <tr><td colSpan={colonnes} className="muted">Chargement…</td></tr>
              ) : (
                lignes.map((l) => {
                  // Le HT et le TTC nets de la remise de la ligne (RL3, RL-Q5 (A)) ; sans remise, ceux de `calculerLigne`, au centime près.
                  const c = montantsEnregistres(l, facture.type === 'avoir')
                  const remise = phraseDeLaRemise(l)
                  return (
                    <tr key={l.id}>
                      <td>
                        {l.designation}
                        {figee && l.reference && <div className="muted">Réf. {l.reference}</div>}
                        {/* Sous la ligne, la remise et son motif ; la colonne du HT porte le net (RL-Q5 (A)). Aucune ligne n'en porte
                            le drapeau baissé : la lecture `*` ne rend pas une colonne que la base n'a pas. */}
                        {remise && <div className="muted" data-remise>Remise ({remise.raison}) : −{'\u00a0'}{formatMoney(remise.euros)}</div>}
                      </td>
                      <td data-libelle="Qté">{formaterQuantite(l.quantite)}</td>
                      {avecUnite && <td data-libelle="Unité">{uniteImprimee(l)}</td>}
                      {/* Un prix unitaire n'est jamais arrondi en silence (jusqu'à six décimales, BT-146) ; un MONTANT reste au centime. */}
                      <td data-libelle="PU HT">{formaterPrixUnitaire(l.prix_unitaire_ht)}</td>
                      <td data-libelle="TVA">{tauxLisible(l.taux_tva)}</td>
                      <td data-libelle="Total HT">{formatMoney(c.montant_ht)}</td>
                      <td data-libelle="Total TTC">{formatMoney(c.montant_ttc)}</td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
          <div style={{ minWidth: 220 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span className="muted">Total HT</span><span>{formatMoney(facture.montant_ht)}</span></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span className="muted">Total TVA</span><span>{formatMoney(facture.montant_tva)}</span></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, marginTop: 4 }}><span>Total TTC</span><span>{formatMoney(facture.montant_ttc)}</span></div>
            {/* La facture déjà payée à son émission (MANQ2-Q1 (A), MANQ2Q1-Q3 (A)) : sa case, figée avec elle, imprimée sous les
                totaux ; rien le drapeau baissé ni sur une autre facture. */}
            {mentionDejaPayee && <div className="muted" data-mention="deja-payee" style={{ marginTop: 4 }}>{mentionDejaPayee}</div>}
          </div>
        </div>

        {figee && figee.conditions.length > 0 && (
          <div className="muted" style={{ marginTop: 20 }}>
            {figee.conditions.map((c) => <div key={c}>{c}</div>)}
          </div>
        )}
        {figee?.rib && (
          <div style={{ marginTop: 12 }}>
            <span className="muted" style={{ display: 'block' }}>Coordonnées bancaires</span>
            <div>IBAN {figee.rib.iban}</div>
            {figee.rib.bic && <div>BIC {figee.rib.bic}</div>}
            {figee.rib.titulaire && <div>Titulaire du compte : {figee.rib.titulaire}</div>}
          </div>
        )}

        {international?.mention && (
          <p className="muted" style={{ marginTop: 24, fontSize: '0.8rem' }}>{international.mention}</p>
        )}
        {facture.mentions_legales && (
          <p className="muted" style={{ marginTop: international?.mention ? 4 : 24, whiteSpace: 'pre-line', fontSize: '0.8rem' }}>{facture.mentions_legales}</p>
        )}
        {figee?.complementaires && (
          <p className="muted" style={{ marginTop: 12, whiteSpace: 'pre-line', fontSize: '0.8rem' }}>{figee.complementaires}</p>
        )}
        {figee?.piedDePage && (
          <p className="muted" style={{ marginTop: 16, whiteSpace: 'pre-line', fontSize: '0.75rem', textAlign: 'center' }}>{figee.piedDePage}</p>
        )}
      </div>
    </div>
  )
}
