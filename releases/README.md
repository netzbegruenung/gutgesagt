# Releases

Eine Datei je Release, `releases/vX.Y.Z.md`: ihr Inhalt wird der Text des Forgejo-Releases
(oben „**Was:**“ und „**Warum:**“, je Thema ein `<details>`-Abschnitt). **Wer einen Pull Request
mit einer neuen Datei merged, gibt dieses Release frei**: Nach grünem `ci` auf `main` legt
`.woodpecker/release-anlegen.yaml` Tag und Release an, die Tag-Pipeline baut die Images, und
eine Produktion, die den Releases folgt, rollt sie ohne weiteren Schritt aus.

Ablauf und Regeln: `docs/DEPLOYMENT.md`, „Releases“.
