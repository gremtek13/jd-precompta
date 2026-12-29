// LE DRAPEAU DU BIEN OUBLIÉ À LA REPRISE, INSCRIT APRÈS LA VALIDATION (BIENREPRIS2-Q1 (B), réponse du cabinet du 27/12/2026), à
// part de lib/bienReprisApresLaValidation.ts : lib/amortissements.ts le lit, et ce module-là importe d'elle. Une feuille : aucun
// import.
//
// BAISSÉ. La n° 142 `bien_repris_apres_la_validation` est en production depuis le 29/12/2026 (347, collée :
// supabase/schema/20261228100000_…), mais l'accord du cabinet (BIENREPRIS2-migration (A)) lève le drapeau plus tard. Baissé, l'écran
// refuse tout bien acquis dans un exercice figé, comme hier ; la base, elle, l'accepte désormais avec son cumul. Levé, le formulaire « Ajouter un
// bien repris » d'un dossier dont un exercice est validé propose le cumul au dernier 31 décembre validé, et les moteurs (les
// dotations du registre, leurs écritures, la 2035 et sa 2035-SD) ne comptent aucune dotation d'un exercice que le cumul couvre.
// Il se lève le jour de l'application, après la copie de l'assistant (`agent-comptable`, sa copie de `dotationsDuRegistre`) mise
// au même état, puis l'assistant se redéploie ; avant lui, l'écriture d'une sortie (lib/ecrituresDeLaSortie.ts) et la concordance
// (lib/concordance2035.ts) reconnaissent ce cumul (ce qui reste, dit dans la préparée).
export const BIEN_REPRIS_APRES_LA_VALIDATION_PREVU: boolean = false
