import { sirenValide, siretValide } from './factureCii'

// LE SIRET D'UN DOSSIER, TEL QU'IL S'ENREGISTRE ET CE QUE L'ÉCRAN EN DIT AVANT LE CLIC (relecture adverse du 12/12/2026 : les
// premières minutes du premier dossier réel).
//
// Un SIRET se recopie le plus souvent tel qu'il s'imprime, « 123 456 789 00012 ». « Nouveau dossier » et la carte de l'identité
// l'enregistraient avec ses espaces : l'application le relisait (`sirenDuDossier` retire les blancs), mais la base, qui ne
// reconnaît un SIREN ou un SIRET qu'à sa forme (`d.siret ~ '^[0-9]{14}$'`, dans les fonctions de la validation et du FEC à
// vingt-deux champs), le tenait pour absent — sans rien dire. Les blancs se retirent donc à l'enregistrement, tous, y compris
// l'espace insécable d'un copier-coller.
//
// Le reste ne se corrige pas : un SIRET de treize chiffres, une lettre, une clé de contrôle fausse se DISENT sous le champ,
// sans retenir l'enregistrement — le champ est facultatif, le cabinet peut le vider ou le corriger, et la clé de Luhn connaît
// des exceptions que l'application ne sait pas toutes (La Poste est prise en compte par `siretValide`).

/** Le SIRET tel qu'il part en base : sans aucun blanc, nul quand il ne reste rien. */
export function siretDuDossierAEnregistrer(saisie: string): string | null {
  const net = saisie.replace(/\s/g, '')
  return net === '' ? null : net
}

/** Ce que l'écran dit du SIRET saisi, avant le clic ; nul quand il n'y a rien à dire (vide, ou un SIRET bien formé). */
export function avisDuSiretDuDossier(saisie: string): string | null {
  const net = siretDuDossierAEnregistrer(saisie)
  if (net === null) return null
  if (!/^\d+$/.test(net)) {
    return 'Un SIRET ne s’écrit qu’en chiffres (les espaces sont retirés à l’enregistrement) : tel quel, l’application ne le '
      + 'reconnaîtra pas — ni la 2035, ni le FEC, ni la facture électronique.'
  }
  if (net.length === 9) {
    return sirenValide(net)
      ? 'Neuf chiffres : c’est un SIREN. La 2035 attend le SIRET de l’établissement, quatorze chiffres.'
      : 'Neuf chiffres dont la clé de contrôle ne correspond pas : une faute de frappe est probable. Le SIRET de l’établissement '
        + 'a quatorze chiffres.'
  }
  if (net.length !== 14) {
    return `Un SIRET a quatorze chiffres ; celui-ci en a ${net.length} : tel quel, l’application ne le reconnaîtra pas — ni la `
      + '2035, ni le FEC, ni la facture électronique.'
  }
  if (!siretValide(net)) {
    return 'La clé de contrôle de ce SIRET ne correspond pas : une faute de frappe est probable. Vérifiez-le sur l’avis de '
      + 'situation au répertoire SIRENE.'
  }
  return null
}
