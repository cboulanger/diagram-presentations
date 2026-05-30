# Diagram Presentations — Redesign Spec

**Date:** 2026-05-30  
**Status:** Approved

---

## Problem

The current implementation has three structural problems:

1. Every presentation HTML file contains a full copy of the JS engine and CSS — ~250 lines duplicated per talk.
2. Each diagram step contains the full accumulated Mermaid definition, so a 9-step talk has 9× duplication of the same nodes/edges.
3. Content (diagram steps), styling (node colours), and engine (navigation/zoom logic) are all mixed in one file.

---

## Goals

1. **Shared engine** — one `engine.js` + `engine.css` loaded by all presentations; never duplicated.
2. **Delta authoring** — authors write only what is *new* at each step; the build tool generates the cumulative Mermaid strings.
3. **Content/style separation** — node colours are defined in a theme YAML file; the `.mmd` source file contains zero raw colour values.
4. **Images and links** — Mermaid `click` directives pass through for hyperlinks; HTML labels with `securityLevel: 'loose'` enable `<img>` tags in node labels.
5. **Build step is acceptable** — each presentation lives in its own directory; a `node build.js <dir>` command generates `index.html`.

---

## Non-goals

- Server-side rendering or a watch/dev server (out of scope for now)
- PDF export or presenter notes
- Hot-reloading

---

## File Structure

```
diagram-presentations/
├── build.js                       ← CLI build tool (single entry point)
├── package.json                   ← one dep: js-yaml
│
├── shared/
│   ├── engine.js                  ← navigation, zoom, render logic
│   ├── engine.css                 ← layout, buttons, fonts, background
│   └── themes/
│       └── dark.yaml              ← default colour theme
│
└── presentations/
    ├── how-the-web-works/         ← demo presentation
    │   ├── diagram.mmd            ← source of truth (author edits this)
    │   ├── config.yaml            ← title, theme, direction
    │   └── index.html             ← GENERATED — never edit by hand
    └── _template/                 ← starter copied for new talks
        ├── diagram.mmd
        └── config.yaml
```

---

## config.yaml

```yaml
title: "How the Web Works"
theme: dark          # references shared/themes/<theme>.yaml
direction: TD        # Mermaid flowchart direction: TD | LR | BT | RL
allowHtmlLabels: false  # set true to enable <img> in node labels (securityLevel: loose)
```

---

## shared/themes/dark.yaml

```yaml
background: "#1a1a2e"
foreground: "#eee"
font: "Georgia, serif"

mermaid:
  theme: dark
  themeVariables:
    background:          "#1a1a2e"
    primaryColor:        "#2d4a7a"
    edgeLabelBackground: "#1a1a2e"

nodeTypes:
  intro:        { fill: "#2d4a7a", stroke: "#6a9fd8", color: "#fff" }
  process:      { fill: "#2d5a4a", stroke: "#6ad8a0", color: "#fff" }
  key:          { fill: "#4a3a1a", stroke: "#d8aa40", color: "#fff", stroke-width: "2px" }
  data:         { fill: "#4a1a4a", stroke: "#c86ad8", color: "#fff" }
  intermediate: { fill: "#5a3a1a", stroke: "#d8884a", color: "#fff" }
  result:       { fill: "#1a4a1a", stroke: "#4ad86a", color: "#fff" }
  ghost:        { fill: "none",    stroke: "none",    color: "#aaa" }
```

---

## diagram.mmd — Annotation Syntax

The `.mmd` file is valid Mermaid. All additions live in `%%` comments that the build tool strips before passing content to Mermaid.

The `flowchart TD` header at the top of the file is included for IDE syntax highlighting only. The build tool ignores it and generates its own `flowchart <direction>` header using `direction` from `config.yaml`.

### Annotations

| Annotation | Meaning |
|---|---|
| `%% @type ID typename` | Assign a named style type to node `ID`. Resolved from the theme at build time. Declare anywhere in the file (top recommended). |
| `%% @step` | Start a new reveal step. Lines below (until the next annotation) are the *delta* — new nodes/edges only. Unnumbered: sequential. |
| `%% @zoom ID scale` | Insert a zoom step targeting node `ID` at `scale`× magnification. |
| `%% @unzoom` | Insert a zoom-out step (returns to full-diagram view). |
| `click ID "URL" "tooltip"` | Standard Mermaid click directive — passed through unchanged. Repeated in every step where that node is present. |

### Example

```
flowchart TD

%% @type Browser  intro
%% @type HTTP     key
%% @type Server   process
%% @type DB       data

%% @step
Browser["🌐 Browser"]

%% @step
Browser --> HTTP["HTTP / HTTPS"]
click HTTP "https://developer.mozilla.org/en-US/docs/Web/HTTP" "MDN: HTTP"

%% @zoom HTTP 3.5
%% @unzoom

%% @step
HTTP --> Server["Web Server"]
click Server "https://en.wikipedia.org/wiki/Web_server" "Wikipedia: Web server"

%% @step
Server --> DB["Database"]
```

### What the build tool generates per diagram step

The author never writes this — it is the output baked into `index.html`:

```js
// Step 3 (accumulated steps 1 + 2 + 3):
`flowchart TD
  Browser["🌐 Browser"]
  Browser --> HTTP["HTTP / HTTPS"]
  HTTP --> Server["Web Server"]
  style Browser fill:#2d4a7a,stroke:#6a9fd8,color:#fff
  style HTTP     fill:#4a3a1a,stroke:#d8aa40,color:#fff,stroke-width:2px
  style Server   fill:#2d5a4a,stroke:#6ad8a0,color:#fff
  click HTTP "https://developer.mozilla.org/..." "MDN: HTTP"
  click Server "https://en.wikipedia.org/..." "Wikipedia: Web server"`
```

---

## Build Pipeline (build.js)

```
node build.js presentations/my-talk
```

Steps:

1. Read `config.yaml` → title, theme name, direction, `allowHtmlLabels`
2. Read `shared/themes/<theme>.yaml` → node type palette + Mermaid config
3. Parse `diagram.mmd`:
   a. Scan whole file for `%% @type ID typename` → build type map
   b. Split on `%% @step`, `%% @zoom`, `%% @unzoom` → ordered event list
   c. Collect `click ID "URL"` lines per node ID → link map (a `click` line is attributed to the node it references and included in every accumulated step from that node's first appearance onward)
4. Expand events into `STEPS` array:
   - `@step` → accumulate delta onto running node/edge list; inject `style` + `click` lines for every present node; wrap in `flowchart <direction>`
   - `@zoom ID scale` → push `{ zoom: 'ID', scale: N }`
   - `@unzoom` → push `{ zoom: null }`
5. Write `index.html`:
   - `<link href="../../shared/engine.css">`
   - Mermaid CDN `<script>`
   - `<script>const STEPS=[...]; const CONFIG={...};</script>`
   - `<script src="../../shared/engine.js">`

If `allowHtmlLabels: true`, `CONFIG.mermaid.securityLevel = 'loose'` is set, enabling `<img>` tags in node labels.

---

## shared/engine.js Responsibilities

The engine is the existing runtime logic extracted into a shared file. It reads `STEPS` and `CONFIG` injected by the build tool.

- `mermaid.initialize(CONFIG.mermaid)`
- `render(index)` — re-render diagram or apply zoom
- `step(dir)` — navigate forward / back
- Keyboard handler — arrow keys, spacebar
- `applyZoom(nodeId, scale)` — translate + scale SVG to centre on node

No logic changes from the current implementation — only the source of `STEPS`/`CONFIG` changes (build-injected vs. inline).

---

## Demo Presentation

**"How the Web Works"** (`presentations/how-the-web-works/`)

Reveals Browser → HTTP → Server → Database layer by layer.

Features demonstrated:
- Sequential step-by-step reveal
- Zoom into the HTTP node, then zoom out
- `click` links on Browser, HTTP, Server, DB (Wikipedia / MDN)
- `<img>` in the HTTP node label (small HTTP logo, `allowHtmlLabels: true`)

---

## README.md

Rewritten to document the new workflow:

1. Copy `presentations/_template/` and rename the directory
2. Edit `diagram.mmd` — add `@type` declarations, then `@step` / `@zoom` / `@unzoom` annotations
3. Edit `config.yaml` — set title and (optionally) theme
4. Run `node build.js presentations/<your-talk>`
5. Open `presentations/<your-talk>/index.html` in a browser

Also documents the annotation reference table and the available node types from the default dark theme.

---

## Migration of Existing Presentations

`examples/rechtssoziologie.html` will be migrated to `presentations/rechtssoziologie/` as part of this work, demonstrating the new format on an existing real talk.
