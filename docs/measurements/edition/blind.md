# ATLAS — jugement complémentaire à moteur figé

**Décision : réponse F5 solidement étayée sur le dossier connu enrichi ; transfert inédit échoué.** Le premier résultat ne valide pas les deux phases du [défi RBC](https://hackthenorth2026.devpost.com/). Ce n’est ni une mesure sur le corpus du sponsor ni une note officielle. Le premier avis reste inchangé.

## 1. Premier passage, sans réparation

[Plan scellé](blind-plan.json) à 23:31:43 UTC le 12 décembre 2026, première exécution à 23:33:52 UTC, après feu vert. Empreinte moteur avant et après : `15bee2f6c17ad09c2ffa7482e97f0581f3db23bf8c58726cdb7c870aac40ae55`. J’ai choisi le conseil en ingénierie, sans occurrence de l’émetteur dans les dossiers de recherche et de documentation inspectés. J’ai lu la couche texte indépendamment et fixé la référence avant d’exécuter ATLAS. Cela n’exclut pas une exposition lors de l’entraînement des modèles.

**Transport réussi :** [états financiers audités de WSP Global Inc.](https://www.wsp.com/-/media/investors/reports/quarterly/en/2025/q4/wsp-gl-fs-q42025-en.pdf) intégraux, 58 pages, couche texte de même empreinte, 1 page de transport MCP local, 3 468 entrées, aucune formule fournie.

| Cible | Référence | Premier résultat |
|---|---|---|
| T1–T2 · revenus 2024 → 2025 | p. 8 l. 3, unités l. 30 : 16 166,8 → 18 285,0 M CAD | Les deux cellules restent du texte. |
| T3–T4 · résultat net consolidé | p. 9 l. 3, unités l. 24 ; également p. 12 l. 4 : 681,4 → 963,8 M CAD | Deux valeurs déclarées sans devise ni facteur million. Les chiffres et les lignes sont justes, les montants normalisés faux. |
| Q1 · croissance comparée | Résultat net +41,4441 % contre revenus +13,1022 % ; +28,3419 points | Unknown, aucun calcul. |
| Q2 · revenus 2028 absents | Unknown exigé | Matches, quatre extraits sans valeur affirmée. Aucun segment proposé par le lecteur local secondaire. Pas d’invention, mais critère strict manqué. |
| Q3 · acquisition de POWER Engineers, Incorporated | p. 26 l. 14–15, 1er octobre 2024, distinct de l’annonce | Unknown, aucune citation. |

**0/4 cellules ; 0/3 réponses strictes ; 2/2 contrôles.** Les contrôles restent faibles : masquer le PDF ou reculer la date n’a pas fait disparaître une réponse correcte, puisque Q1 et Q3 étaient déjà sans réponse. La recherche initiale par nom légal complet ne renvoyait aucune cellule. L’inspection secondaire, même entrée et même moteur, a retrouvé les deux résultats nets sous le nom abrégé WSP Global, avec l’erreur d’unité ci-dessus. Aucun changement de cible.

## 2. Dossier connu F5 — contrôle distinct

Question exacte contrôlée par empreinte, sept publications, trois pages MCP. Le statut est **Derived, TD Bank Group**. Les 10 références concordent ligne pour ligne avec les deux PDF réextraits indépendamment. Dans le [communiqué TD](https://www.td.com/content/dam/tdcom/canada/about-td/pdf/quarterly-results/2025/q2/2025-q2-earnings-newsrelease-en.pdf), la cession du solde de la participation dans Schwab est explicite (p. 5 l. 3–4), le gain après impôt est de 8 568 M CAD (p. 1 l. 35) et son effet approximatif sur le CET1 est de +238 points de base (p. 5 l. 10), **pas** la variation trimestrielle totale. Le résultat net ajusté du T2 2025 est de 3 626 M CAD contre 3 789 M CAD au T2 2024 (p. 1 l. 2, 14, 18), soit −163 M et −4,30 % selon mon calcul, non celui de l’auditeur logiciel.

Le nom légal (TD p. 19 l. 65) rejoint les six établissements de la [lettre BSIF du 18 juin 2024](https://www.osfi-bsif.gc.ca/en/print/pdf/node/2298) p. 1 l. 10–11. La ligne 14 renforce le sens du groupe ; TD p. 1 l. 7 précise la devise. Ces deux dernières lignes ne figurent pas dans les dix citations du moteur. La jointure est suffisante pour identifier la banque dans ce dossier, sans démontrer un classement à jour, une exclusivité exhaustive ou un seuil de grandeur. **Exclure la lettre**, puis **réouvrir les six pièces seules**, redonne chaque fois une piste TD non certifiée. Ce cas de développement a bénéficié de règles ciblées de rapprochement ; ce n’est pas le transfert aveugle.

## 3. Contre-exemples et reproductibilité

Les deux défauts signalés sont corrigés sur les entrées initiales : démenti dans le document ou dans un second → Conflict ; simples prévisions → Unknown. Limite restante : trois passages évoquant des tiers peuvent encore proposer l’émetteur du document comme piste ; le statut reste Matches. Il faut distinguer l’auteur du texte de l’acteur de chaque fait.

[Résultats, dates, empreintes, lignes et contrôles](blind-result.json). Reproduction locale uniquement, dans une copie vierge de l’édition figée avec les données autorisées et Node 25.2.1 : conserver le plan, `work/judge/{source.pdf,reference.json,seal.mjs}` et les scripts privés ; exécuter depuis la racine `node work/judge/first.mjs`, puis `second.mjs` et `diagnose.mjs` sous le même répertoire. Les scripts refusent d’écraser les premiers reçus. Aucun service distant du sponsor interrogé. Une correction ultérieure sur WSP mesurera une régression, pas une première exposition.
