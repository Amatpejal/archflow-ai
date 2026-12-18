# ArchFlow AI

AI-assisted solution architecture workbench. Requirements → impact → solution → diagrams → review → **editable Word HLD**.
Static, local-first PWA: no build step, no backend, no dependencies. Works on GitHub Pages.

## Run locally
```bash
cd archflow-ai
python3 -m http.server 8080      # or: npx serve .
# open http://localhost:8080
```
(ES modules and the service worker need `http://`, not `file://`.)

## Publish to GitHub Pages
1. Create a repo, copy the contents of this folder to its root, push.
2. Settings → Pages → Deploy from branch → `main` / root.
3. Open `https://<user>.github.io/<repo>/` and use "Install app" for the PWA.
All paths are relative, so project sub-paths work. Bump `VERSION` in `sw.js` on each release.

## Workflow
| Tab | What it does |
|---|---|
| Overview | Project info (project/CR/SR/initiative), status, scope, objectives, deliverables, progress |
| Requirements | Paste text or upload .docx/.txt/.md/.csv/.html; extract FR, NFR, business rules, constraints, dependencies, gaps, clarification questions, technical considerations |
| Impact | The 10 impact categories + risks/dependencies, with architect validation |
| Solution | Approach, options, impacted systems (from the repository), integrations, decisions, assumptions |
| Diagrams | Context, high-level architecture, integration, data-flow, sequence – generated from the Solution tab, draggable, export SVG/PNG |
| Review | Rule-based (offline) and AI review with severity, recommendations, resolve tracking, quality score |
| HLD | 18 sections, templates, live preview, incomplete-section detection, per-section edit/regenerate, **.docx** export with embedded diagrams, Markdown, print/PDF |

Repository (reusable systems + integrations, CSV import), Knowledge Base (patterns, decisions, past designs, search) and a context-aware Assistant drawer are available everywhere.

## AI trust model
* Anything from AI or the offline rules arrives as **proposed** (amber) and must be accepted, edited or rejected. Items you type are **confirmed**.
* AI prompts instruct the model to use only supplied facts and to flag unknown systems as candidates.
* Everything except open-ended AI generation works **offline**.

## AI setup (no keys in the repo)
Settings → AI integration:
* **Secure proxy (recommended)** – deploy `worker/proxy.js` to Cloudflare Workers (free tier). It stores the API key as a secret, restricts the origin to your Pages URL and optionally requires an access token. Put the worker URL in *Endpoint*.
* **Direct** – personal use only; paste a key at runtime (kept in session storage unless you tick "remember"). Needs a provider that allows browser CORS (Anthropic, Gemini and OpenAI-compatible endpoints do).

## Data
IndexedDB in the browser (projects, repository, knowledge, templates, uploaded files). Settings → Backup downloads one JSON containing everything; each project can also be exported alone. Clearing site data deletes your work, so back up regularly (the dashboard reminds you).

## Structure
```
index.html  manifest.webmanifest  sw.js  icons/  worker/proxy.js
css/app.css
js/  model.js db.js ai.js offline.js diagram.js hld.js docx.js zip.js md.js util.js ui.js app.js
js/views/  dashboard projects requirements impact solution diagrams review hldview repo kb settings assistant
```
## Path to enterprise
`db.js` is the only persistence seam – re-implement its small API (`put/del/get/saveSoon`) against a server (and add auth) to go multi-user; AI already routes through a proxy-capable layer; the HLD/DOCX engine is pure functions over the project model.
