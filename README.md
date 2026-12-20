# Radar courses Uber Eats

Un radar pour livreurs Uber Eats qui estime le prix et la rentabilité réelle d'une course avant de l'accepter : verdict **GO / LIMITE / REFUSE** en net réel par heure, avec le prix minimum qu'il faudrait pour atteindre ta cible.

## Ce que fait le radar

- **Estimation du prix** à partir de la grille Uber France : 2 € de prise en charge + 0,85 €/km en province (0,80 €/km à Paris) + 1 € de remise au client, minimum 3 € par course. Tous les paramètres sont modifiables dans les réglages.
- **Prix proposé par l'appli** : si tu saisis l'offre réelle affichée par Uber, le radar juge cette offre et montre l'écart avec l'estimation de la grille.
- **Net réel** : attente au restaurant et attente entre courses, frais de service Uber de 5 % (hors pourboire), cotisations micro-entrepreneur et coût du véhicule sont retirés avant le verdict. Le radar affiche le net par course, le net par heure en course, le net par heure réel avec attente et le net au kilomètre.
- **Prix moyen de référence** : 4,90 € par course, 13,7 minutes en moyenne et 14,1 minutes d'attente entre courses (indicateurs d'activité Uber Eats 2025), affichés comme référence datée, jamais comme un prix en direct.
- **Historique des vraies courses** : en enregistrant tes courses réelles, le radar calcule ton prix moyen, ton net par heure et calibre ses estimations sur tes chiffres. Un objectif de session indique combien de courses il faut pour rentrer avec un montant net donné.

## La barre de distance

L'approche du restaurant et la livraison au client tiennent dans **une seule barre de distance totale**.

1. Au moment de la proposition, tu n'as qu'une seule distance : l'estimation générale. Tu règles juste le total, et la répartition approche restaurant / livraison client se fait **automatiquement** dans la barre (environ 30 % / 70 %, puis selon la répartition réelle apprise de tes courses).
2. Quand tu connais le détail, tu passes en **distances réelles** : tu renseignes un premier tronçon, l'autre se calcule tout seul depuis le total estimé.
3. Quand tu renseignes le second tronçon, les deux distances réelles sont conservées, le total devient leur somme et le verdict se recalcule dessus.

## Carburant automatique (voiture)

Pour le véhicule voiture, le prix du carburant se met à jour automatiquement avec le prix actuel : le radar récupère les prix officiels des stations à moins de 8 km de Douai depuis le flux public [data.economie.gouv.fr](https://data.economie.gouv.fr) (gazole, E10, SP95, SP98, E85), affiche la médiane et calcule le coût au kilomètre depuis ta consommation et ton usure. Rafraîchissement à l'ouverture si le relevé a plus de 12 heures, chaque matin par une tâche planifiée, ou à la main avec le bouton « Mettre à jour ». En cas d'échec, le dernier relevé est conservé : aucun prix n'est inventé.

La zone est réglée sur **Province** par défaut (0,85 €/km).

## Limites

- **Pas d'offres Uber en direct** : Uber ne publie pas de flux public des offres proposées aux livreurs. Le radar juge donc l'offre que tu lui donnes, ou estime à partir de la grille officielle, plutôt que d'inventer un prix en temps réel. Les boosts et primes ne sont pas prédits : tu saisis le multiplicateur ou la prime réellement affichés dans ton appli.
- Les chiffres de référence (grille, prix moyen, cotisations) sont datés, sourcés dans l'appli et modifiables, car Uber et la réglementation peuvent les faire évoluer.
- L'historique démarre vide : il ne contient que les courses que tu enregistres toi-même.

## Version GitHub Pages

Une version statique autonome du radar vit dans [`docs/index.html`](docs/index.html), destinée à GitHub Pages
(source : branche `main`, dossier `/docs`) à l'adresse :
**https://nyxover.github.io/radar-courses-uber-eats/**

À parité avec l'espace Muse, sans serveur : mêmes trois onglets **Radar / Historique / Réglages**,
même verdict GO / LIMITE / REFUSE avec balayage radar, détail du calcul ligne par ligne, objectif de
session, prix moyen actuel de référence et sources. Barre de distance totale avec répartition
automatique approche restaurant / livraison client puis distances réelles recalculées, zone province à
0,85 €/km, grille Uber 2 € + 0,85 €/km + 1 € (minimum 3 €), carburant automatique via l'API publique
officielle data.economie.gouv.fr (médiane des stations à moins de 8 km de Douai, prix modifiable à la
main en cas d'échec). Historique complet des courses (ajout, modification, suppression), prix moyen
réel, net par heure, graphique du net par jour et calibration des estimations sur tes vraies courses :
tout vit dans le navigateur (localStorage), qui apprend aussi ta répartition approche / livraison.
Aucune donnée ne quitte le navigateur, aucun compte nécessaire.

## Structure du projet

Application TypeScript construite comme un espace Muse :

- `client/` — interface React (radar, barre de distance, historique, réglages)
- `server/src/actions.ts` — actions serveur (estimation, historique, calibration, prix carburant)
- `server/src/schema.ts` — schéma de données
- `drizzle/` — migrations SQL
- `space.json` — métadonnées de l'espace

## Soutien

Si le radar t'aide à refuser les courses qui ne paient pas, tu peux soutenir son auteur sur Ko-fi : https://ko-fi.com/nyxover

## Sources

- Grille tarifaire : [Uber France, suivi des revenus livreurs](https://www.uber.com/fr/en/deliver/basics/earnings/tracking-your-earnings/)
- Minimum 3 € par course : [Uber France newsroom](https://www.uber.com/fr/fr/newsroom/une-enveloppe-de-2-millions-deuros-pour-renforcer-les-conditions-dactivite-des-livreurs/)
- Prix moyen et temps moyens : [indicateurs d'activité Uber Eats 2025](https://www.uber.com/fr/fr/blog/indicateurs-dactivite-des-plateformes-mentionnes-a-larticle-l-1326-3-du-code-des-transports-pour-lannee-2025/)
- Prix des carburants : [data.economie.gouv.fr](https://data.economie.gouv.fr)
