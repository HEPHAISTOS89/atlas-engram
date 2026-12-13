# Avis final à l’aveugle — deux secteurs inédits

**Transfert partiel, pas de validation générale de RBC.** Au premier passage, **7/8 cellules**, **4/6 questions** et **3/3 contrôles** satisfont le [protocole scellé](final-plan.json). Sur les quatre questions qui exigeaient une réponse positive, seules **deux** réussissent. Les deux autres succès sont des refus justifiés sur un exercice absent. Il ne s’agit pas d’une note officielle du [défi](https://hackthenorth2026.devpost.com/).

## Premier passage conservé

Plan scellé à 23:39:40 UTC, exécution à 23:40:26 UTC le 12 décembre 2026. Empreinte `aada8b2014a5cf08bf8181b951886872b132012e50bbac72f99579ec4d5b3764` avant et après. Deux PDF complets, 279 pages, une seule collection MCP locale, 5 723 entrées, zéro formule fournie. Les deux empreintes des couches texte concordent. Les dates de connaissance fixées au 1er juillet 2026 sont conventionnelles. Aucun dossier écarté ni remplacé.

| Dossier et preuves | Observations |
|---|---|
| [Bunge Global SA](https://investors.bunge.com/~/media/Files/B/Bunge-IR/documents/shareholder-meeting-materials/bunge-2025-annual-report.pdf), négoce agricole, 186 pages | **3/4.** P. 85, l. 8 : ventes 2024 → 2025 de 53 108 à 70 329 M USD. L. 21 : résultat net de 1 188 à 843 M USD. Le système a confondu 22 M de résultat d’affiliés dans une analyse sectorielle (p. 42 l. 41) avec les 843 M consolidés également confirmés p. 86 l. 6 et p. 88 l. 7. Le conflit artificiel bloque le calcul au lieu d’affirmer un faux résultat. |
| [Service Corporation International](https://sciannualmeeting.com/media/chjnaibt/SCIAnnualReport2025.pdf), services funéraires, 93 pages | **4/4.** P. 44 l. 11 et 27 : chiffre d’affaires de 4 186 379 à 4 309 234 et résultat net de 518 753 à 542 845, en **milliers** de dollars américains. Deux taux justes : +2,9346 % et +4,6442 %, écart de 1,7096 point. |

Le classement commun est exact : Bunge arrive en tête pour la croissance des ventes (+32,4264 %). Les deux revenus 2028 sont refusés. En revanche, la comparaison interne Bunge échoue (résultat net attendu : −29,0404 %) et l’acquisition de Viterra Limited reste sans réponse alors que la date du **2 juillet 2025** est explicite p. 92 l. 6. Aucun contrôle temporel ou retrait ne ressuscite de preuve cachée ; les deux contrôles Bunge sont peu discriminants car les réponses initiales étaient déjà absentes ou bloquées.

## Contrôles distincts, hors score aveugle

- **WSP** : `node research/consulting.ts` passe, 4/4 cellules, 3/3 questions et 2/2 contrôles sur le PDF déjà exploité. La réparation ne remplace pas le premier échec.
- **F5** : TD toujours identifié, 12/12 références identiques après réextraction des PDF. Les deux ajouts documentent la devise ([TD](https://www.td.com/content/dam/tdcom/canada/about-td/pdf/quarterly-results/2025/q2/2025-q2-earnings-newsrelease-en.pdf), p. 1 l. 7) et le groupe des six banques ([BSIF](https://www.osfi-bsif.gc.ca/en/print/pdf/node/2298), p. 1 l. 14). Le retrait de la lettre ou le paquet initial de six pièces ramènent le résultat à une piste, non à un fait certifié.
- **Entreprises tierces** : l’exemple précédemment attribué au mauvais auteur passe à Unknown, sans citation. Le témoin positif reste une piste. Les deux rétractations sont détectées et les projections refusées.

[Reçus, questions inédites, calculs, identifiants et empreintes](final-result.json). Sources numérotées depuis la première page PDF ; lignes dans l’ordre d’extraction pdfjs-dist 6.5.438. Les priorités sont la séparation du résultat d’affiliés et du résultat consolidé, puis la lecture des actes datés malgré les variantes de formulation. Une nouvelle mesure de transfert nécessitera d’autres dossiers.
