<p align="center">
  <img src="mvp/frontend/gutgesagt-frontend/public/marke/logo-v2.svg" alt="Gut gesagt logo: speech bubble with a thumbs up" width="96" height="96">
</p>

<h1 align="center">Gut gesagt</h1>

<p align="center">
  <strong>Never lost for words again: good arguments, always and everywhere.</strong><br>
  Good replies to statements online, collected and improved by many.<br>
  <a href="https://gutgesagt.netzbegruenung.de">gutgesagt.netzbegruenung.de</a>
</p>

<p align="center">
  🇩🇪 <a href="README.md">Deutsche Fassung</a>
</p>

"Gut gesagt" is German for "well said". The app itself is in German.

## 💬 What it is about

Under a post, someone writes a statement like "Wind turbines kill the birds!". A good reply
often comes to mind only later. Gut gesagt helps you find one fast, copy it and post it. The
mission: together we collect, check and share good arguments from people for people, so that
many single voices become a strong one and everyone can join the conversation with confidence.
Gut gesagt is run by Netzbegrünung; what it is for and where its limits are is in
[`docs/VISION.md`](docs/VISION.md) (German).

- **Replies for the people reading along.** A reply speaks to the undecided readers, not to the
  person who posted the statement.
- **Short, medium or long.** Many replies come in several versions: short for chats and
  information stands, medium for the comment section, long with the reasoning.
- **In different tones.** Factual, humorous, personal or friendly.
- **With sources.** Background facts name where they come from, so every number can be checked.
- **Made by many.** People write the replies; others rate, use and improve them. Similarity,
  votes and usage decide which reply comes first, not an official line.
- **Free to use.** Whoever contributes puts their own wording under
  [CC0](https://creativecommons.org/publicdomain/zero/1.0/deed.en). Everyone may copy, adapt and
  post it without asking.
- **Clear rules for how we treat each other.** Four rules of conduct are shown when joining and
  in the help, for example: "We reply to statements, never to people or groups."

## 🧭 How it works: find → copy → impact

The core path has three steps, and on these pages the reply has the floor: no banners, no
invitations in between.

1. **Find.** Paste the text from the web into the search field, or type it in. Gut gesagt shows
   matching replies, even when the statement is worded differently. Pick length and tone.
2. **Copy.** Copy the reply and post it; if it has a source, the link is right below it. The first copy of
   a visit grows a small seedling, and the app asks: "Gepostet?" (Posted?)
3. **Impact.** With an account you write your own replies and see how often others use them.
   The invitation to an account comes only after copying, not before.

Searching and copying work without signing in. To write replies or save finds, you sign in
with a Netzbegrünung account or an account from an invitation. Contributors see their own
achievements first under "Meine" and "Fortschritt"; open items are only shown in grey.

## 🤝 Get involved

- **Content:** right in the app. If a reply is missing, write it yourself or save a link as a find so
  that others can turn it into a reply.
- **Feedback and questions:** use the "Feedback" button in the app or write to
  [gutgesagt@netzbegruenung.de](mailto:gutgesagt@netzbegruenung.de).
- **Code:** development happens on Forgejo
  ([git.verdigado.com/Netzbegruenung/gutgesagt](https://git.verdigado.com/Netzbegruenung/gutgesagt)).
  GitHub ([netzbegruenung/gutgesagt](https://github.com/netzbegruenung/gutgesagt)) is a
  read-only mirror. How to get started: [CONTRIBUTING](.github/CONTRIBUTING.md).
- **Security vulnerabilities:** please do not report them publicly; follow
  [SECURITY](SECURITY.md).

## 🛠️ Technology

```mermaid
flowchart LR
  B[Browser] --> F[Frontend<br>Angular, Nginx]
  F --> BFF[BFF<br>.NET + YARP]
  BFF --> S[Semantic search<br>Python, FastAPI]
  S --> Q[(Qdrant<br>vectors)]
  S --> P[(PostgreSQL<br>app data)]
```

- **Frontend:** Angular, served by Nginx.
- **BFF** (Backend for Frontend): .NET with YARP, handles sign-in and forwards requests.
- **Semantic search:** Python with FastAPI. Qdrant stores the vectors, PostgreSQL the other data.
- **Own language models, own servers.** The search understands meaning, not just words, using
  multilingual E5 embeddings. An NLI model helps recognise when the same statement is worded
  differently. spaCy gives hints on form while you write. These specialised models run
  locally inside the service. A general-purpose language model would only be used where no
  specialised tool fits, and then on the project's own infrastructure, never with external
  providers. Search texts and contributions stay on the project's own servers, which is good for
  privacy.
- **Switches:** nine features can be turned on and off without new code (two packages, seven
  single switches); what was on in production and has no legal condition attached has been a
  fixed basic function since the switch diet of 14.12.2026. List, upper bounds and admin values:
  [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), section "Schalter nach dem Umbau".

### Quick start

Requirement: Docker with Docker Compose.

```bash
git clone https://github.com/netzbegruenung/gutgesagt.git gutgesagt
cd gutgesagt/mvp
docker compose -f docker-compose.dev.yml build
docker compose -f docker-compose.dev.yml up
```

The app then runs at [http://localhost:8080](http://localhost:8080). To sign in with the test
account, copy a configuration file before starting; how to do that and how to develop single
parts is in [CONTRIBUTING](.github/CONTRIBUTING.md).

### More documentation

| Topic | File |
|-------|------|
| What Gut gesagt is for and where its limits are (German) | [`docs/VISION.md`](docs/VISION.md) |
| Terms, word list for visible texts (German) | [`GLOSSARY.md`](GLOSSARY.md), [`scripts/sichtbare-woerter.txt`](scripts/sichtbare-woerter.txt) |
| Architecture, environment variables, switches | [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) |
| Developing and testing | [`docs/DEV_GUIDE.md`](docs/DEV_GUIDE.md), [`docs/DEV-SETUP.md`](docs/DEV-SETUP.md) |
| Operations and releases | [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) |
| State and direction | [`docs/STATUS.md`](docs/STATUS.md), [`docs/ROADMAP.md`](docs/ROADMAP.md), [milestones on Forgejo](https://git.verdigado.com/Netzbegruenung/gutgesagt/milestones) |

Everything else is in [`docs/`](docs/).

## 📄 License

The code is licensed under the [GNU Affero General Public License v3.0](LICENSE). Authors put
their own wording in the app under CC0.

The hand in the logo, favicon, rating badge and vote buttons is the "Thumbs up" emoji from
[Fluent Emoji](https://github.com/microsoft/fluentui-emoji) (MIT, Copyright Microsoft
Corporation), see [FLUENT-EMOJI-LIZENZ.txt](mvp/frontend/gutgesagt-frontend/public/marke/FLUENT-EMOJI-LIZENZ.txt).
The profile pictures are Fluent Emoji 3D as well, see
[public/avatars/FLUENT-EMOJI-LIZENZ.txt](mvp/frontend/gutgesagt-frontend/public/avatars/FLUENT-EMOJI-LIZENZ.txt).
