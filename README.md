# diagram-presentations

Self-contained HTML presentations for revealing diagrams node-by-node, with animated zoom steps. No build tools, no server — just open an HTML file in a browser.

**Navigate** with arrow keys, spacebar, or the on-screen buttons.

---

## Quick start

1. Copy `template.html` and rename it for your talk (e.g. `my-talk.html`).
2. Edit the `STEPS` array near the top of the file — that is the only section you need to touch.
3. Open the file in a browser and present.

---

## Defining steps

Each entry in `STEPS` is either a **diagram step** or a **zoom step**.

### Diagram steps

A diagram step is a complete Mermaid `flowchart TD` definition representing the diagram *up to and including* that moment in the talk. Each step should be the previous step with one or more nodes/edges added.

```js
const STEPS = [

  // Step 1 — one node
  `flowchart TD
    A["My first concept"]
    style A fill:#2d4a7a,stroke:#6a9fd8,color:#fff`,

  // Step 2 — add a connection
  `flowchart TD
    A["My first concept"]
    A --> B["My second concept"]
    style A fill:#2d4a7a,stroke:#6a9fd8,color:#fff
    style B fill:#2d5a4a,stroke:#6ad8a0,color:#fff`,

];
```

Mermaid node IDs (the short names like `A`, `B`, `WG`) are declared at the start of each line:

```
NodeID["Display label"]
NodeID(["Oval label"])   ← rounded/oval shape
NodeID["Box label"]      ← rectangle (default)
```

### Zoom steps

Insert a zoom object anywhere between diagram steps:

```js
{ zoom: 'B', scale: 3 }   // zoom in on the node with Mermaid ID "B"
{ zoom: null }             // zoom back out to full view
```

`scale` is a number — `2` doubles the size, `3` triples it, etc. The transition is animated. You can zoom in and out multiple times in a sequence.

**Important:** the `zoom` value must match the Mermaid node *ID* (the short identifier in your diagram definition), not the display label.

```js
// Given this diagram line:  KG(["Knowledge Graph"])
// The zoom ID is:           'KG'
{ zoom: 'KG', scale: 3.5 },
```

### Full example with zoom

```js
const STEPS = [

  `flowchart TD
    A["Concept A"]
    style A fill:#2d4a7a,stroke:#6a9fd8,color:#fff`,

  `flowchart TD
    A["Concept A"]
    A --> B["Concept B"]
    style A fill:#2d4a7a,stroke:#6a9fd8,color:#fff
    style B fill:#2d5a4a,stroke:#6ad8a0,color:#fff`,

  // Zoom into B to discuss it in detail
  { zoom: 'B', scale: 3.5 },

  // Zoom back out before continuing
  { zoom: null },

  `flowchart TD
    A["Concept A"]
    A --> B["Concept B"]
    B --> C["Concept C"]
    style A fill:#2d4a7a,stroke:#6a9fd8,color:#fff
    style B fill:#2d5a4a,stroke:#6ad8a0,color:#fff
    style C fill:#4a3a1a,stroke:#d8aa40,color:#fff`,

];
```

---

## Node styles

The template uses a dark theme. A few ready-made colour schemes:

| Purpose | `style` value |
|---|---|
| Default / intro | `fill:#2d4a7a,stroke:#6a9fd8,color:#fff` |
| Process / action | `fill:#2d5a4a,stroke:#6ad8a0,color:#fff` |
| Key concept (box) | `fill:#4a3a1a,stroke:#d8aa40,color:#fff,stroke-width:2px` |
| Input data | `fill:#4a1a4a,stroke:#c86ad8,color:#fff` |
| Intermediate result | `fill:#5a3a1a,stroke:#d8884a,color:#fff` |
| Final result | `fill:#1a4a1a,stroke:#4ad86a,color:#fff` |
| Invisible (annotations) | `fill:none,stroke:none,color:#aaa` |

---

## Edge labels and dotted lines

```
A --> B                        plain arrow
A -- "label" --> B             labelled arrow
A -. "annotation" .-> B       dotted arrow (good for exclusions / side notes)
```

---

## Repo structure

```
diagram-presentations/
├── README.md           ← this file
├── template.html       ← blank starting point for a new talk
└── examples/
    └── rechtssoziologie.html   ← Wissenschaftsgeschichte der Rechtssoziologie
```

---

## Dependencies

[Mermaid 10.9](https://mermaid.js.org) is loaded from the Cloudflare CDN. No installation required. The files work offline once the CDN script has been cached by the browser.
