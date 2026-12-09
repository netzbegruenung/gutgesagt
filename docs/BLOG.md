# Blog: ein Blogbeitrag je Neuerung, daraus alle Kanäle

Entscheidung 09.12.2026: Jede Neuerung wird einmal als Blogbeitrag geschrieben; Blogseite, RSS,
Mastodon, Chatbegrünung und Instagram entstehen aus derselben Datei. Begriffe: Blogbeitrag und
Kanalfassung im `GLOSSARY.md`.

## Ablauf

1. **Entwurf anlegen**, sobald der Release-PR steht oder der Tag gesetzt ist:

   ```sh
   FORGEJO_TOKEN=<Token mit read:repository> scripts/beitrag-entwurf.sh v1.0.9
   ```

   Das Skript nimmt die PRs aus `scripts/changelog.sh` (ohne Tag: Stand `origin/main`), liest
   ihre Beschreibungen über die Forgejo-API und legt `blog/entwuerfe/<heute>-v1-0-9.md` nach
   `blog/_vorlage.md` an. Die Bilder der PRs (ohne „vorher …“) lädt es nach
   `blog/bilder/_kandidaten/v1-0-9/`; der Ordner steht in `blog/.gitignore`. Im Entwurf stehen
   die PRs mit ihren Bildern als Kommentar. Der Token geht nur an `git.verdigado.com`.
2. **Schreiben**: 3–5 Neuigkeiten wählen, die ohne Schalter wirken; die Bilder nach
   `blog/bilder/v1-0-9/` verschieben; je Neuigkeit ein Satz nach der Leitfrage „Warum ist das
   geil?“; „Als Nächstes“; die drei Kanalfassungen. Keine Personendaten, auch nicht in Bildern.
3. **Prüfen** und ansehen:

   ```sh
   python3 scripts/blog_bauen.py --nur-pruefen --entwuerfe
   python3 scripts/blog_bauen.py --entwuerfe --ziel build/blog-vorschau
   ```

4. **Veröffentlichen**: die Datei von `blog/entwuerfe/` nach `blog/` verschieben (PR). Erst
   dann steht der Blogbeitrag auf der Übersicht und im Feed.

## Form (prüft `scripts/blog_bauen.py`)

- Frontmatter: `titel`, `datum` (JJJJ-MM-TT), `version` (v1.2.3), `bild` und `bild_alt`
  (Titelbild), `kurz` (ein Satz für Übersicht und Feed).
- 3–5 Neuigkeiten als `### Überschrift`, je ein Bild mit Alt-Text und ein Satz.
- Eine Zeile `Als Nächstes: …`. Höchstens 300 Wörter ohne die Kanalfassungen.
- Bilder nur lokal unter `blog/bilder/`, nie von außen.
- Kanalfassungen als Abschnitte am Ende, nicht auf der Seite:
  - `## Kanal: Mastodon`: Post, höchstens 500 Zeichen, darunter `Alt-Texte:` mit
    `- <bild>: <Text>` (höchstens 4 Bilder).
  - `## Kanal: Chatbegrünung`: `Zeile: …` für den Kanal, `Thread: …` für den Thread.
  - `## Kanal: Instagram`: ein Satz, reine Promo, keine Technik.

Ein Verstoß bricht den Bau ab, auch für Entwürfe: einen Entwurf erst committen, wenn
`--nur-pruefen --entwuerfe` grün ist.

## Die Seite

`scripts/blog_bauen.py` (nur Standardbibliothek) schreibt nach `build/blog/`: `index.html`, je
Blogbeitrag `<datei>/index.html`, `feed.xml` (RSS 2.0, absolute Links auf
`https://gutgesagt.net/blog/`, änderbar mit `--basis-url`), `blog.css`, Schriften, Logo und
Bilder. Alle Pfade sind relativ, die Seite läuft also unter `/blog/` wie aus dem Archiv.

- Kein Skript, keine Cookies, kein Tracking, keine fremden Schriften, keine externen
  Requests; `referrer` steht auf `no-referrer`.
- Farben aus `custom-theme.scss` (hell `:root`, dunkel `html[data-theme='dark']`), gewählt
  über `prefers-color-scheme`; Schriften GrueneType und PT Sans aus `public/fonts/` des
  Frontends. Die Tests prüfen die Kontraste nach WCAG 2.2 AA in beiden Schemata.
- Entwürfe nur mit `--entwuerfe`: Marke „Entwurf“, `noindex`, nie im Feed.

## CI

`.woodpecker/blog.yaml` läuft bei Änderungen unter `blog/`, am Generator, an Theme, Schriften
oder Marke: Bau der Seite, Bau mit Entwürfen (prüft sie), Archiv `build/blog.tar.gz` mit
Inhaltsliste und Prüfsumme im Log. Woodpecker hat keinen Artefakt-Speicher: das Archiv lebt nur
im Lauf. Der Workflow ist keine Pflicht für `main`. Hochgeladen wird noch nichts.

## Bei dir: Upload nach gutgesagt.net/blog

Für den späteren Upload-Schritt (eigener PR, sobald das hier steht):

1. Auf dem Webserver von gutgesagt.net einen SFTP-Zugang nur für das Verzeichnis von `/blog/`
   anlegen (eigener Schlüssel, kein Shell-Zugang).
2. In Woodpecker unter Repository → Settings → Secrets anlegen:
   - `blog_sftp_key`: privater Schlüssel, Events nur `push` (nie `pull_request`).
   - `blog_sftp_ziel`: `<user>@<host>:<pfad>`, Events nur `push`.
3. Dem Wichtel Bescheid geben; der Schritt lädt dann nur bei Push auf `main` hoch.
