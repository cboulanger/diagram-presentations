# diagram-presentations

Interactive diagram presentations that reveal nodes step-by-step with animated zoom.
No build server — just run one command, then open an HTML file in a browser.

**Navigate** with arrow keys, spacebar, or the on-screen buttons.

---

## Quick start

1. Copy `presentations/_template/` and rename the directory:

   ```bash
   cp -r presentations/_template presentations/my-talk
   ```

2. Edit `presentations/my-talk/diagram.mmd` — add your nodes and annotations (see below).
3. Edit `presentations/my-talk/config.yaml` — set the title.
4. Build:

   ```bash
   node build.js presentations/my-talk
   ```

5. Open `presentations/my-talk/index.html` in a browser.

---

## Setup (first time only)

```bash
npm install
```

Installs `js-yaml` — the single dependency.

---

## diagram.mmd — authoring format

The `.mmd` file is a standard Mermaid flowchart with `%%` comment annotations.
The `flowchart TD` header at the top is for IDE syntax highlighting only —
the build tool uses `direction` from `config.yaml`.

### Writing steps

Use `%% @step` to mark the start of each reveal step.
Write only the **new** nodes and edges added at that step — the build tool
accumulates all previous content automatically.

```mermaid
flowchart TD

%% @type A intro
%% @type B process

%% @step
A["First concept"]

%% @step
A --> B["Second concept"]
```

### Annotation reference

| Annotation | Effect |
| --- | --- |
| `%% @type NodeID typename` | Assign a colour type to a node. Declare anywhere in the file; top of file recommended. |
| `%% @step` | Start a new reveal step. Lines below (until the next annotation) are the delta for this step. |
| `%% @zoom NodeID scale` | Insert a zoom step centred on `NodeID` at `scale`× magnification (e.g. `3.5`). |
| `%% @unzoom` | Insert a step that zooms back out to the full diagram. |
| `%% @prune NodeID` | Remove `NodeID` (and any nodes that become orphaned as a result) from all subsequent steps. |
| `click NodeID "URL" "tooltip"` | Standard Mermaid — makes the node a clickable link. Repeated automatically in all steps where the node is present. |
| `%% @popup NodeID URL` | Makes the node open an iframe popup showing `URL` when clicked. The popup takes 80% of the viewport (above the controls bar) and closes on click-outside or Escape. |

### Node types (dark theme)

| Type | Colour | Shape | Suggested use |
| --- | --- | --- | --- |
| `intro` | Blue | rectangle | Title / introductory nodes |
| `question` | Amber (bold border) | comment (curly brace) | Research questions |
| `method` | Green | rectangle | Methods, approaches |
| `quote` | Lavender | rectangle | Quotations, citations |
| `example` | Orange | rectangle | Concrete examples, cases |
| `data` | Purple | rectangle | Empirical data, sources |
| `theory` | Teal | rectangle | Theoretical frameworks |
| `result` | Bright green | rectangle | Findings, conclusions |
| `ghost` | Invisible | rectangle | Annotation anchors |

Types can optionally carry a `shape` property in the theme YAML, which rewrites the
node's Mermaid v11 shape at build time.  Any [Mermaid v11 shape name](https://mermaid.js.org/syntax/flowchart.html#complete-list-of-new-shapes-in-mermaid)
is accepted, e.g.:

```yaml
nodeTypes:
  question: { fill: "#4a3a1a", stroke: "#d8b840", color: "#fff", stroke-width: "2px", shape: "comment" }
```

### Images in node labels

Set `allowHtmlLabels: true` in `config.yaml`, then use an HTML `<img>` tag
inside the node label string:

```text
HTTP["<img src='logo.png' width='60'/><br/>HTTP / HTTPS"]
```

This enables `securityLevel: 'loose'` in Mermaid. Fine for local presentations;
avoid for publicly hosted files.

---

## config.yaml reference

```yaml
title: "My Presentation"   # page title shown in browser tab
theme: dark                # theme file: shared/themes/<theme>.yaml
direction: TD              # flowchart direction: TD | LR | BT | RL
lang: en                   # HTML lang attribute (default: en)
allowHtmlLabels: false     # set true to enable <img> tags in node labels
```

---

## Adding a new colour theme

1. Copy `shared/themes/dark.yaml` to `shared/themes/<name>.yaml`.
2. Edit the values (see reference below).
3. Set `theme: <name>` in your presentation's `config.yaml`.

### Theme file reference

```yaml
background: "#1a1a2e"   # page background colour
foreground: "#eee"       # default text colour
font: "Georgia, serif"   # font stack for the page

mermaid:                 # passed verbatim to mermaid.initialize()
  theme: dark            # Mermaid built-in theme (dark | default | forest | neutral)
  themeVariables:        # fine-grained Mermaid colour overrides
    background: "#1a1a2e"
    primaryColor: "#2d4a7a"
    edgeLabelBackground: "#1a1a2e"

nodeTypes:               # one entry per named type used with @type in .mmd files
  intro:
    fill: "#2d4a7a"      # node background  (CSS colour)
    stroke: "#6a9fd8"    # node border      (CSS colour)
    color: "#fff"        # label text       (CSS colour)
    stroke-width: "2px"  # border width     (optional, any CSS length)
    shape: "comment"     # Mermaid v11 shape name (optional — see below)
```

**`shape`** rewrites the node's bracket syntax to Mermaid v11's `@{ shape, label }` form
at build time, so the node renders with that shape instead of the default rectangle.
Any name from the [Mermaid v11 shape list](https://mermaid.js.org/syntax/flowchart.html#complete-list-of-new-shapes-in-mermaid) is accepted (e.g. `comment`, `diamond`, `stadium`, `hexagon`).
Omit the key entirely to keep the shape defined in the `.mmd` source file.

---

## Repository structure

```text
diagram-presentations/
├── build.js                  ← CLI: node build.js <presentation-dir>
├── package.json
├── lib/
│   └── mmd.js                ← parser + step expander (pure functions)
├── tests/
│   └── mmd.test.js           ← unit tests: npm test
├── shared/
│   ├── engine.js             ← navigation, zoom, render
│   ├── engine.css            ← layout and controls
│   └── themes/
│       └── dark.yaml         ← default colour theme
└── presentations/
    ├── _template/            ← copy this to start a new talk
    ├── how-the-web-works/    ← demo (zoom, links, image)
    └── rechtssoziologie/     ← example: Wissenschaftsgeschichte der Rechtssoziologie
```
