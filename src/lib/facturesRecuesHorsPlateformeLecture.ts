import { supabase } from './supabase'
import { lireTout } from './lectureComplete'
import { messageErreur } from './messageErreur'
import { sirenDe } from './factureCii'
import {
  DEBUT_DE_LA_RECEPTION_OBLIGATOIRE, estExaminee, facturesHorsPlateforme, type PieceExaminee, type RechercheHorsPlateforme,
  type TexteLuDUnePiece,
} from './facturesRecuesHorsPlateforme'

// LA LECTURE DE FE-007 (lib/facturesRecuesHorsPlateforme.ts) : le SIREN du dossier, ses pièces d'achat datées depuis le 01/09/2026,
// puis les textes lus des seules pièces arrivées hors de la plateforme, par tranches. Elle ne rejette jamais : une lecture qui
// n'est pas entière rend `incomplete`, et rien ne se conclut. Elle part d'un clic de la Vue d'ensemble, jamais à l'ouverture.

/** Au plus, les identifiants d'une requête `in` : l'adresse de PostgREST reste courte. */
const PAR_REQUETE = 100

export async function chercherLesFacturesHorsPlateforme(dossierId: string): Promise<RechercheHorsPlateforme> {
  try {
    const { data: dossier, error } = await supabase.from('dossiers').select('siret').eq('id', dossierId).maybeSingle()
    if (error || !dossier) {
      return { etat: 'incomplete', dossierId, motif: `le dossier : ${error ? messageErreur(error, 'lecture refusée') : 'introuvable'}` }
    }
    const sirenDuDossier = sirenDe((dossier as { siret: string | null }).siret)
    const pieces = await lireTout<PieceExaminee>((debut, fin) =>
      supabase.from('pieces').select('id, source, type_piece, date_piece', { count: 'exact' })
        .eq('dossier_id', dossierId).eq('type_piece', 'achat').gte('date_piece', DEBUT_DE_LA_RECEPTION_OBLIGATOIRE)
        .order('id').range(debut, fin),
    )
    if (!pieces.complete) return { etat: 'incomplete', dossierId, motif: `les pièces : ${pieces.motif ?? 'lecture incomplète'}` }
    const examinees = pieces.lignes.filter(estExaminee)
    const ids = examinees.map((p) => p.id)
    const textes: TexteLuDUnePiece[] = []
    for (let i = 0; i < ids.length; i += PAR_REQUETE) {
      const tranche = ids.slice(i, i + PAR_REQUETE)
      const lu = await lireTout<TexteLuDUnePiece & { id: string }>((debut, fin) =>
        supabase.from('piece_textes_ocr').select('id, piece_id, texte', { count: 'exact' })
          .eq('dossier_id', dossierId).in('piece_id', tranche).order('id').range(debut, fin),
      )
      if (!lu.complete) return { etat: 'incomplete', dossierId, motif: `les textes lus : ${lu.motif ?? 'lecture incomplète'}` }
      textes.push(...lu.lignes)
    }
    const { factures, sansTexte } = facturesHorsPlateforme(examinees, textes, sirenDuDossier)
    return { etat: 'trouvees', dossierId, factures, sansTexte }
  } catch (e) {
    return { etat: 'incomplete', dossierId, motif: messageErreur(e, 'lecture interrompue') }
  }
}
