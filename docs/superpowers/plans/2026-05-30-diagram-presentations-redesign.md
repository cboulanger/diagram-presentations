# Diagram Presentations Redesign — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the monolithic single-HTML-per-talk pattern with a shared engine + per-talk annotated `.mmd` source built by a Node.js CLI.

**Architecture:** A `build.js` CLI reads an annotated `diagram.mmd` (delta steps + type declarations) and a `config.yaml`, expands deltas into cumulative Mermaid strings with theme-injected styles, and writes a lean `index.html` that loads `shared/engine.js` and `shared/engine.css`. All colour decisions live in `shared/themes/dark.yaml`; the `.mmd` source contains zero raw colours.

**Tech Stack:** Node.js 18+ (built-in test runner), `js-yaml` (one dependency), Mermaid 10.9 (CDN), no bundler.

---

## File Map

| Action | Path | Responsibility |
|--------|------|----------------|
| Create | `package.json` | project metadata, single dep js-yaml, test script |
| Create | `lib/mmd.js` | parse annotated .mmd → events; expand events → STEPS array (pure functions) |
| Create | `tests/mmd.test.js` | unit tests for lib/mmd.js |
| Create | `build.js` | CLI: file I/O → calls lib/mmd.js → writes index.html |
| Create | `shared/engine.css` | layout, buttons, fonts — uses CSS custom properties for colours |
| Create | `shared/engine.js` | navigation, zoom, render — reads `STEPS` + `CONFIG` globals |
| Create | `shared/themes/dark.yaml` | colour palette + mermaid config |
| Create | `presentations/_template/diagram.mmd` | starter .mmd for new talks |
| Create | `presentations/_template/config.yaml` | starter config |
| Create | `presentations/how-the-web-works/diagram.mmd` | demo: reveals Browser→HTTP→Server→DB |
| Create | `presentations/how-the-web-works/config.yaml` | demo config |
| Generate | `presentations/how-the-web-works/index.html` | output of build step |
| Create | `presentations/rechtssoziologie/diagram.mmd` | migrated from examples/ |
| Create | `presentations/rechtssoziologie/config.yaml` | migrated config |
| Generate | `presentations/rechtssoziologie/index.html` | output of build step |
| Modify | `README.md` | full rewrite for new workflow |
| Modify | `.gitignore` | add node_modules |
| Delete | `template.html` | superseded by presentations/_template/ |
| Delete | `examples/rechtssoziologie.html` | superseded by presentations/rechtssoziologie/ |

---

## Task 1: Scaffolding

**Files:**
- Create: `package.json`
- Modify: `.gitignore`

- [ ] **Step 1: Create package.json**

```json
{
  "name": "diagram-presentations",
  "version": "1.0.0",
  "description": "Diagram-based interactive presentations with step-by-step revealing",
  "scripts": {
    "test": "node --test tests/mmd.test.js",
    "build": "node build.js"
  },
  "dependencies": {
    "js-yaml": "^4.1.0"
  }
}
```

- [ ] **Step 2: Update .gitignore**

```
.DS_Store
node_modules/
.superpowers/
```

- [ ] **Step 3: Install dependencies**

```bash
npm install
```

Expected: creates `node_modules/` and `package-lock.json`, output ends with `added 5 packages`.

- [ ] **Step 4: Commit**

```bash
git add package.json package-lock.json .gitignore
git commit -m "chore: add package.json with js-yaml dependency"
```

---

## Task 2: lib/mmd.js — write failing tests first

**Files:**
- Create: `lib/mmd.js` (stub only — just enough for require to succeed)
- Create: `tests/mmd.test.js`

- [ ] **Step 1: Create lib/mmd.js stub**

```javascript
'use strict';

function parseMmd(source) {
  throw new Error('not implemented');
}

function expandSteps(events, typeMap, clickMap, theme, direction) {
  throw new Error('not implemented');
}

module.exports = { parseMmd, expandSteps };
```

- [ ] **Step 2: Create tests/mmd.test.js**

```javascript
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseMmd, expandSteps } = require('../lib/mmd');

const THEME = {
  nodeTypes: {
    intro:   { fill: '#2d4a7a', stroke: '#6a9fd8', color: '#fff' },
    key:     { fill: '#4a3a1a', stroke: '#d8aa40', color: '#fff', 'stroke-width': '2px' },
    process: { fill: '#2d5a4a', stroke: '#6ad8a0', color: '#fff' },
  }
};

// ── parseMmd ──────────────────────────────────────────────────────────────

test('parseMmd: extracts @type declarations', () => {
  const src = `
%% @type A intro
%% @type B key
%% @step
A["Node A"]
`;
  const { typeMap } = parseMmd(src);
  assert.deepEqual(typeMap, { A: 'intro', B: 'key' });
});

test('parseMmd: splits content on @step markers', () => {
  const src = `
%% @step
A["Node A"]
%% @step
A --> B["Node B"]
`;
  const { events } = parseMmd(src);
  assert.equal(events.length, 2);
  assert.equal(events[0].kind, 'step');
  assert.deepEqual(events[0].lines, ['A["Node A"]']);
  assert.equal(events[1].kind, 'step');
  assert.deepEqual(events[1].lines, ['A --> B["Node B"]']);
});

test('parseMmd: recognises @zoom with nodeId and scale', () => {
  const src = `%% @zoom HTTP 3.5`;
  const { events } = parseMmd(src);
  assert.deepEqual(events[0], { kind: 'zoom', nodeId: 'HTTP', scale: 3.5 });
});

test('parseMmd: recognises @unzoom', () => {
  const src = `%% @unzoom`;
  const { events } = parseMmd(src);
  assert.deepEqual(events[0], { kind: 'unzoom' });
});

test('parseMmd: collects click lines in clickMap, not in step lines', () => {
  const src = `
%% @step
A["Node A"]
click A "https://example.com" "Example"
`;
  const { clickMap, events } = parseMmd(src);
  assert.equal(clickMap['A'], 'click A "https://example.com" "Example"');
  assert.deepEqual(events[0].lines, ['A["Node A"]']);
});

test('parseMmd: strips flowchart header from step content', () => {
  const src = `
flowchart TD
%% @step
A["Node A"]
`;
  const { events } = parseMmd(src);
  assert.ok(events[0].lines.every(l => !/^flowchart/.test(l)));
});

test('parseMmd: ignores unknown %% comments', () => {
  const src = `
%% this is just a comment
%% @step
A["Node A"]
`;
  const { events } = parseMmd(src);
  assert.equal(events.length, 1);
  assert.deepEqual(events[0].lines, ['A["Node A"]']);
});

// ── expandSteps ───────────────────────────────────────────────────────────

test('expandSteps: step 1 contains only its own lines', () => {
  const events = [
    { kind: 'step', lines: ['A["Node A"]'] },
    { kind: 'step', lines: ['A --> B["Node B"]'] },
  ];
  const steps = expandSteps(events, {}, {}, THEME, 'TD');
  assert.ok(steps[0].includes('A["Node A"]'));
  assert.ok(!steps[0].includes('B["Node B"]'));
});

test('expandSteps: step 2 accumulates step 1 content', () => {
  const events = [
    { kind: 'step', lines: ['A["Node A"]'] },
    { kind: 'step', lines: ['A --> B["Node B"]'] },
  ];
  const steps = expandSteps(events, {}, {}, THEME, 'TD');
  assert.ok(steps[1].includes('A["Node A"]'));
  assert.ok(steps[1].includes('A --> B["Node B"]'));
});

test('expandSteps: injects style line for typed node present in step', () => {
  const events = [{ kind: 'step', lines: ['A["Node A"]'] }];
  const steps = expandSteps(events, { A: 'intro' }, {}, THEME, 'TD');
  assert.ok(steps[0].includes('style A fill:#2d4a7a,stroke:#6a9fd8,color:#fff'));
});

test('expandSteps: does not inject style for node not yet present', () => {
  const events = [{ kind: 'step', lines: ['A["Node A"]'] }];
  const steps = expandSteps(events, { A: 'intro', B: 'key' }, {}, THEME, 'TD');
  assert.ok(!steps[0].includes('style B'));
});

test('expandSteps: style injected in all steps after node appears', () => {
  const events = [
    { kind: 'step', lines: ['A["Node A"]'] },
    { kind: 'step', lines: ['A --> B["Node B"]'] },
  ];
  const steps = expandSteps(events, { A: 'intro', B: 'key' }, {}, THEME, 'TD');
  assert.ok(steps[1].includes('style A'));
  assert.ok(steps[1].includes('style B'));
});

test('expandSteps: click line added to step where node first appears', () => {
  const events = [{ kind: 'step', lines: ['A["Node A"]'] }];
  const clickMap = { A: 'click A "https://example.com" "Example"' };
  const steps = expandSteps(events, {}, clickMap, THEME, 'TD');
  assert.ok(steps[0].includes('click A "https://example.com"'));
});

test('expandSteps: click line propagates to all later steps', () => {
  const events = [
    { kind: 'step', lines: ['A["Node A"]'] },
    { kind: 'step', lines: ['A --> B["Node B"]'] },
  ];
  const clickMap = { A: 'click A "https://example.com" "Example"' };
  const steps = expandSteps(events, {}, clickMap, THEME, 'TD');
  assert.ok(steps[0].includes('click A'));
  assert.ok(steps[1].includes('click A'));
});

test('expandSteps: @zoom produces { zoom, scale } object', () => {
  const events = [
    { kind: 'step', lines: ['A["Node A"]'] },
    { kind: 'zoom', nodeId: 'A', scale: 3.5 },
  ];
  const steps = expandSteps(events, {}, {}, THEME, 'TD');
  assert.deepEqual(steps[1], { zoom: 'A', scale: 3.5 });
});

test('expandSteps: @unzoom produces { zoom: null }', () => {
  const events = [{ kind: 'unzoom' }];
  const steps = expandSteps(events, {}, {}, THEME, 'TD');
  assert.deepEqual(steps[0], { zoom: null });
});

test('expandSteps: uses direction from argument in flowchart header', () => {
  const events = [{ kind: 'step', lines: ['A["Node A"]'] }];
  const steps = expandSteps(events, {}, {}, THEME, 'LR');
  assert.ok(steps[0].startsWith('flowchart LR'));
});

test('expandSteps: style with multiple properties including stroke-width', () => {
  const events = [{ kind: 'step', lines: ['A["Node A"]'] }];
  const steps = expandSteps(events, { A: 'key' }, {}, THEME, 'TD');
  assert.ok(steps[0].includes('stroke-width:2px'));
});
```

- [ ] **Step 3: Run tests — verify they all fail**

```bash
npm test
```

Expected: all tests fail with `Error: not implemented`.

- [ ] **Step 4: Commit stub + tests**

```bash
git add lib/mmd.js tests/mmd.test.js
git commit -m "test: add failing unit tests for mmd parser and step expander"
```

---

## Task 3: lib/mmd.js — implement until tests pass

**Files:**
- Modify: `lib/mmd.js`

- [ ] **Step 1: Implement parseMmd and expandSteps**

Replace the entire contents of `lib/mmd.js` with:

```javascript
'use strict';

/**
 * Parse an annotated .mmd source file.
 *
 * Returns:
 *   typeMap  — { nodeId: typename }
 *   clickMap — { nodeId: 'click NodeID "URL" "tooltip"' }
 *   events   — ordered array of { kind:'step', lines[] }
 *                                | { kind:'zoom', nodeId, scale }
 *                                | { kind:'unzoom' }
 */
function parseMmd(source) {
  const typeMap  = {};
  const clickMap = {};
  const events   = [];
  let currentStep = null;

  for (const rawLine of source.split('\n')) {
    const line = rawLine.trim();
    if (line === '') continue;

    // flowchart header — kept for IDE highlighting, ignored by build tool
    if (/^flowchart\s+/i.test(line)) continue;

    // %% @type NodeID typename
    const typeMatch = line.match(/^%%\s*@type\s+(\S+)\s+(\S+)/);
    if (typeMatch) {
      typeMap[typeMatch[1]] = typeMatch[2];
      continue;
    }

    // %% @step
    if (/^%%\s*@step\b/.test(line)) {
      currentStep = [];
      events.push({ kind: 'step', lines: currentStep });
      continue;
    }

    // %% @zoom NodeID scale
    const zoomMatch = line.match(/^%%\s*@zoom\s+(\S+)\s+([\d.]+)/);
    if (zoomMatch) {
      events.push({ kind: 'zoom', nodeId: zoomMatch[1], scale: parseFloat(zoomMatch[2]) });
      continue;
    }

    // %% @unzoom
    if (/^%%\s*@unzoom\b/.test(line)) {
      events.push({ kind: 'unzoom' });
      continue;
    }

    // any other %% comment — skip
    if (/^%%/.test(line)) continue;

    // click directive — collect in clickMap, not in step content
    const clickMatch = line.match(/^click\s+(\S+)\s/);
    if (clickMatch) {
      clickMap[clickMatch[1]] = line;
      continue;
    }

    // regular diagram content — add to current step
    if (currentStep !== null) {
      currentStep.push(line);
    }
  }

  return { typeMap, clickMap, events };
}

/**
 * Expand parsed events into the STEPS array consumed by the presentation engine.
 *
 * Each diagram step is a full Mermaid definition string (accumulated deltas +
 * injected style/click lines). Zoom/unzoom events become plain objects.
 */
function expandSteps(events, typeMap, clickMap, theme, direction) {
  const steps       = [];
  const accumulated = []; // all diagram content lines seen so far

  for (const event of events) {
    if (event.kind === 'step') {
      accumulated.push(...event.lines);

      const out = [`flowchart ${direction}`];

      // Diagram content
      for (const l of accumulated) {
        out.push(`  ${l}`);
      }

      // Style lines — one per typed node that is present in accumulated content
      for (const [nodeId, typename] of Object.entries(typeMap)) {
        if (!nodeAppearsIn(nodeId, accumulated)) continue;
        const styles = theme.nodeTypes && theme.nodeTypes[typename];
        if (!styles) continue;
        const props = Object.entries(styles).map(([k, v]) => `${k}:${v}`).join(',');
        out.push(`  style ${nodeId} ${props}`);
      }

      // Click directives — for every node with a registered click that is now present
      for (const [nodeId, directive] of Object.entries(clickMap)) {
        if (nodeAppearsIn(nodeId, accumulated)) {
          out.push(`  ${directive}`);
        }
      }

      steps.push(out.join('\n'));

    } else if (event.kind === 'zoom') {
      steps.push({ zoom: event.nodeId, scale: event.scale });

    } else if (event.kind === 'unzoom') {
      steps.push({ zoom: null });
    }
  }

  return steps;
}

/** True if nodeId appears as a whole word in any of the given lines. */
function nodeAppearsIn(nodeId, lines) {
  const re = new RegExp(`\\b${nodeId}\\b`);
  return lines.some(l => re.test(l));
}

module.exports = { parseMmd, expandSteps };
```

- [ ] **Step 2: Run tests — verify they all pass**

```bash
npm test
```

Expected: all 18 tests pass, output ends with `pass 18`.

- [ ] **Step 3: Commit**

```bash
git add lib/mmd.js
git commit -m "feat: implement mmd parser and step expander"
```

---

## Task 4: shared/engine.css

**Files:**
- Create: `shared/engine.css`

- [ ] **Step 1: Create shared/engine.css**

Extracted from `template.html`, colours replaced with CSS custom properties so the build tool can inject per-theme values via `:root` overrides in the generated HTML.

```css
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

body {
  background: var(--pres-bg, #1a1a2e);
  color: var(--pres-fg, #eee);
  font-family: var(--pres-font, 'Georgia', serif);
  height: 100vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  user-select: none;
}

#diagram-container {
  width: 90vw;
  max-width: 900px;
  display: flex;
  align-items: center;
  justify-content: center;
}

#diagram-container svg {
  max-height: 80vh;
  width: auto;
  transition: transform 0.6s cubic-bezier(0.4, 0, 0.2, 1);
  transform-origin: center center;
}

#controls {
  position: fixed;
  bottom: 24px;
  display: flex;
  gap: 16px;
  align-items: center;
}

button {
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.3);
  color: var(--pres-fg, #eee);
  padding: 8px 20px;
  border-radius: 20px;
  cursor: pointer;
  font-size: 14px;
  transition: background 0.2s;
}
button:hover  { background: rgba(255, 255, 255, 0.2); }
button:disabled { opacity: 0.3; cursor: default; }

#step-indicator {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.4);
  min-width: 60px;
  text-align: center;
}
```

- [ ] **Step 2: Commit**

```bash
git add shared/engine.css
git commit -m "feat: add shared engine CSS with CSS-variable theme support"
```

---

## Task 5: shared/themes/dark.yaml

**Files:**
- Create: `shared/themes/dark.yaml`

- [ ] **Step 1: Create shared/themes/dark.yaml**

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
  intro:        { fill: "#2d4a7a", stroke: "#6a9fd8",  color: "#fff" }
  process:      { fill: "#2d5a4a", stroke: "#6ad8a0",  color: "#fff" }
  key:          { fill: "#4a3a1a", stroke: "#d8aa40",  color: "#fff", stroke-width: "2px" }
  data:         { fill: "#4a1a4a", stroke: "#c86ad8",  color: "#fff" }
  intermediate: { fill: "#5a3a1a", stroke: "#d8884a",  color: "#fff" }
  result:       { fill: "#1a4a1a", stroke: "#4ad86a",  color: "#fff" }
  ghost:        { fill: "none",    stroke: "none",     color: "#aaa" }
```

- [ ] **Step 2: Commit**

```bash
git add shared/themes/dark.yaml
git commit -m "feat: add dark theme YAML with semantic node type palette"
```

---

## Task 6: shared/engine.js

**Files:**
- Create: `shared/engine.js`

This is the existing runtime logic from `template.html` extracted verbatim, with two changes:
1. `mermaid.initialize()` reads from the `CONFIG` global injected by the build tool.
2. Body background/colour/font are applied via CSS custom properties set by the build tool.

- [ ] **Step 1: Create shared/engine.js**

```javascript
/* Presentation engine — reads STEPS and CONFIG globals injected by build.js */

mermaid.initialize({
  startOnLoad: false,
  ...(CONFIG.mermaid || {}),
  flowchart: { curve: 'basis', useMaxWidth: true },
});

let current = 0;

function lastDiagramIndex(index) {
  for (let i = index; i >= 0; i--) {
    if (typeof STEPS[i] === 'string') return i;
  }
  return 0;
}

function applyZoom(nodeId, scale) {
  const svg = document.querySelector('#mermaid-target svg');
  if (!svg) return;

  if (!nodeId || !scale) {
    svg.style.transform = '';
    return;
  }

  const nodeEl = svg.querySelector(`[id*="flowchart-${nodeId}-"], [id="${nodeId}"]`)
               || svg.querySelector(`g.node[id*="${nodeId}"]`);
  if (!nodeEl) { console.warn('Zoom target not found:', nodeId); return; }

  const svgRect  = svg.getBoundingClientRect();
  const nodeRect = nodeEl.getBoundingClientRect();
  const cx = (nodeRect.left + nodeRect.width  / 2) - svgRect.left;
  const cy = (nodeRect.top  + nodeRect.height / 2) - svgRect.top;
  const tx = svgRect.width  / 2 - cx * scale;
  const ty = svgRect.height / 2 - cy * scale;
  svg.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
}

async function render(index) {
  const s = STEPS[index];
  const isZoom = typeof s === 'object';

  if (isZoom) {
    const diagIdx = lastDiagramIndex(index - 1);
    const target  = document.getElementById('mermaid-target');
    if (typeof STEPS[diagIdx] === 'string') {
      if (target.dataset.renderedStep !== String(diagIdx)) {
        target.removeAttribute('data-processed');
        target.innerHTML = STEPS[diagIdx];
        target.setAttribute('class', 'mermaid');
        await mermaid.run({ nodes: [target] });
        target.dataset.renderedStep = String(diagIdx);
      }
    }
    applyZoom(s.zoom, s.scale);
  } else {
    const svg = document.querySelector('#mermaid-target svg');
    if (svg) svg.style.transform = '';
    const target = document.getElementById('mermaid-target');
    target.removeAttribute('data-processed');
    target.innerHTML = s;
    target.setAttribute('class', 'mermaid');
    await mermaid.run({ nodes: [target] });
    target.dataset.renderedStep = String(index);
  }

  document.getElementById('step-indicator').textContent = `${index + 1} / ${STEPS.length}`;
  document.getElementById('btn-prev').disabled  = index === 0;
  document.getElementById('btn-next').disabled  = index === STEPS.length - 1;
}

function step(dir) {
  const next = current + dir;
  if (next < 0 || next >= STEPS.length) return;
  current = next;
  render(current);
}

document.addEventListener('keydown', e => {
  if (['ArrowRight', 'ArrowDown', ' '].includes(e.key)) { e.preventDefault(); step(1); }
  if (['ArrowLeft',  'ArrowUp'        ].includes(e.key)) { e.preventDefault(); step(-1); }
});

render(0);
```

- [ ] **Step 2: Commit**

```bash
git add shared/engine.js
git commit -m "feat: add shared presentation engine JS"
```

---

## Task 7: build.js

**Files:**
- Create: `build.js`

- [ ] **Step 1: Create build.js**

```javascript
'use strict';

const fs   = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const { parseMmd, expandSteps } = require('./lib/mmd');

const MERMAID_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/mermaid/10.9.0/mermaid.min.js';

function build(presentationDir) {
  const absDir  = path.resolve(presentationDir);
  const repoRoot = path.resolve(__dirname);

  const config    = yaml.load(fs.readFileSync(path.join(absDir, 'config.yaml'), 'utf8'));
  const themeName = config.theme     || 'dark';
  const direction = config.direction || 'TD';
  const lang      = config.lang      || 'en';
  const allowHtml = config.allowHtmlLabels || false;

  const theme = yaml.load(
    fs.readFileSync(path.join(repoRoot, 'shared', 'themes', `${themeName}.yaml`), 'utf8')
  );

  const mmdSource = fs.readFileSync(path.join(absDir, 'diagram.mmd'), 'utf8');
  const { typeMap, clickMap, events } = parseMmd(mmdSource);
  const steps = expandSteps(events, typeMap, clickMap, theme, direction);

  const mermaidConfig = {
    ...(theme.mermaid || {}),
    startOnLoad: false,
    flowchart: { curve: 'basis', useMaxWidth: true },
  };
  if (allowHtml) mermaidConfig.securityLevel = 'loose';

  const engineConfig = {
    mermaid: mermaidConfig,
  };

  const relShared = path.relative(absDir, path.join(repoRoot, 'shared'))
                        .split(path.sep).join('/'); // always forward slashes in HTML

  const html = renderHtml({
    title: config.title || 'Presentation',
    lang,
    background: theme.background || '#1a1a2e',
    foreground: theme.foreground || '#eee',
    font:       theme.font       || 'Georgia, serif',
    steps,
    config: engineConfig,
    relShared,
  });

  const outPath = path.join(absDir, 'index.html');
  fs.writeFileSync(outPath, html, 'utf8');
  console.log(`Built: ${outPath}`);
}

function renderHtml({ title, lang, background, foreground, font, steps, config, relShared }) {
  const stepsJson  = JSON.stringify(steps, null, 2);
  const configJson = JSON.stringify(config, null, 2);

  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="UTF-8">
<title>${title}</title>
<script src="${MERMAID_CDN}"></script>
<link rel="stylesheet" href="${relShared}/engine.css">
<style>
:root {
  --pres-bg:   ${background};
  --pres-fg:   ${foreground};
  --pres-font: ${font};
}
</style>
</head>
<body>

<div id="diagram-container">
  <div id="mermaid-target"></div>
</div>

<div id="controls">
  <button id="btn-prev" onclick="step(-1)" disabled>← Back</button>
  <span id="step-indicator">1 / ?</span>
  <button id="btn-next" onclick="step(1)">Next →</button>
</div>

<script>
const STEPS  = ${stepsJson};
const CONFIG = ${configJson};
</script>
<script src="${relShared}/engine.js"></script>
</body>
</html>`;
}

const arg = process.argv[2];
if (!arg) {
  console.error('Usage: node build.js <presentation-directory>');
  process.exit(1);
}
build(arg);
```

- [ ] **Step 2: Commit**

```bash
git add build.js
git commit -m "feat: add build.js CLI — reads annotated .mmd, writes index.html"
```

---

## Task 8: Starter template

**Files:**
- Create: `presentations/_template/diagram.mmd`
- Create: `presentations/_template/config.yaml`

- [ ] **Step 1: Create presentations/_template/config.yaml**

```yaml
title: "My Presentation"
theme: dark
direction: TD
allowHtmlLabels: false
```

- [ ] **Step 2: Create presentations/_template/diagram.mmd**

```
flowchart TD

%% ── Type declarations ──────────────────────────────────────────────────────
%% Available types: intro | process | key | data | intermediate | result | ghost
%% @type A intro
%% @type B process

%% ── Steps ──────────────────────────────────────────────────────────────────

%% @step
A["First concept"]

%% @step
A --> B["Second concept"]

%% Zoom example (uncomment to use):
%% @zoom B 3
%% @unzoom

%% Link example (uncomment to use):
%% click A "https://example.com" "tooltip text"
```

- [ ] **Step 3: Commit**

```bash
git add presentations/_template/
git commit -m "feat: add starter template for new presentations"
```

---

## Task 9: Demo presentation — "How the Web Works"

**Files:**
- Create: `presentations/how-the-web-works/config.yaml`
- Create: `presentations/how-the-web-works/diagram.mmd`

- [ ] **Step 1: Create presentations/how-the-web-works/config.yaml**

```yaml
title: "How the Web Works"
theme: dark
direction: TD
allowHtmlLabels: true
```

- [ ] **Step 2: Create presentations/how-the-web-works/diagram.mmd**

This demo exercises every feature: sequential reveal, zoom, click links, and an `<img>` label.

```
flowchart TD

%% @type Browser intro
%% @type HTTP    key
%% @type Server  process
%% @type DB      data

%% @step
Browser["🌐 Browser"]
click Browser "https://en.wikipedia.org/wiki/Web_browser" "Wikipedia: Web browser"

%% @step
Browser --> HTTP["<img src='https://upload.wikimedia.org/wikipedia/commons/thumb/5/5b/HTTP_logo.svg/80px-HTTP_logo.svg.png' width='60'/><br/>HTTP / HTTPS"]
click HTTP "https://developer.mozilla.org/en-US/docs/Web/HTTP" "MDN: HTTP"

%% @zoom HTTP 3.5
%% @unzoom

%% @step
HTTP --> Server["⚙️ Web Server"]
click Server "https://en.wikipedia.org/wiki/Web_server" "Wikipedia: Web server"

%% @step
Server --> DB["🗄️ Database"]
click DB "https://en.wikipedia.org/wiki/Database" "Wikipedia: Database"
```

- [ ] **Step 3: Run the build**

```bash
node build.js presentations/how-the-web-works
```

Expected output:
```
Built: /path/to/diagram-presentations/presentations/how-the-web-works/index.html
```

- [ ] **Step 4: Open in browser and verify**

Open `presentations/how-the-web-works/index.html` in a browser. Verify:
- Step 1 shows only the Browser node (styled blue)
- Step 2 shows Browser + HTTP (styled amber/key), with HTTP label containing the logo image
- Step 3 (zoom) zooms into the HTTP node
- Step 4 (unzoom) returns to full view
- Step 5 shows Server added (styled green)
- Step 6 shows DB added (styled purple)
- Clicking the Browser/HTTP/Server/DB nodes opens the respective Wikipedia/MDN page in a new tab
- Arrow keys and spacebar navigate correctly

- [ ] **Step 5: Commit**

```bash
git add presentations/how-the-web-works/diagram.mmd presentations/how-the-web-works/config.yaml presentations/how-the-web-works/index.html
git commit -m "feat: add 'How the Web Works' demo presentation"
```

---

## Task 10: Migrate rechtssoziologie

**Files:**
- Create: `presentations/rechtssoziologie/config.yaml`
- Create: `presentations/rechtssoziologie/diagram.mmd`

- [ ] **Step 1: Create presentations/rechtssoziologie/config.yaml**

```yaml
title: "DH – Rechtstheorie"
theme: dark
direction: TD
lang: de
```

- [ ] **Step 2: Create presentations/rechtssoziologie/diagram.mmd**

Delta-format conversion of `examples/rechtssoziologie.html`. Each step contains only the new lines relative to the previous step.

```
flowchart TD

%% @type WG  intro
%% @type DH  intro
%% @type WP  process
%% @type ZIT key
%% @type IG  ghost
%% @type VT  ghost
%% @type DAT data
%% @type KI  data
%% @type GNF intermediate
%% @type KG  result

%% @step
WG["Wissenschaftsgeschichte<br/>der Rechtssoziologie"]

%% @step
WG --> DH["DH — Rechtstheorie"]

%% @step
DH --> WP["Wissensproduktion<br/>in der RT"]

%% @step
WP --> ZIT["Zitationen"]
WP -. "≠ Ideengeschichte" .-> IG[" "]

%% @step
ZIT -. "≠ Volltext<br/>≠ dato-reg" .-> VT[" "]

%% @step
DH -- "tech / question" --> DAT(["Daten"])

%% @step
DAT -- "vorhanden" --> KI(["KI"])

%% @step
DAT -- "nicht vorhanden" --> GNF["Grabild<br/>Name<br/>Fossil"]
ZIT --> GNF

%% @step
GNF --> KG(["KG"])

%% @zoom KG 3.5
%% @unzoom
```

- [ ] **Step 3: Run the build**

```bash
node build.js presentations/rechtssoziologie
```

Expected: `Built: .../presentations/rechtssoziologie/index.html`

- [ ] **Step 4: Verify in browser**

Open `presentations/rechtssoziologie/index.html`. Verify:
- Matches the behaviour of the original `examples/rechtssoziologie.html` step for step
- 11 total steps (9 diagram + zoom + unzoom)
- WG node appears first, KG last; zoom into KG on step 10

- [ ] **Step 5: Commit**

```bash
git add presentations/rechtssoziologie/
git commit -m "feat: migrate rechtssoziologie to delta-annotated format"
```

---

## Task 11: Rewrite README.md

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Replace README.md with the new content**

```markdown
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

```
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
|---|---|
| `%% @type NodeID typename` | Assign a colour type to a node. Declare anywhere in the file; top of file recommended. |
| `%% @step` | Start a new reveal step. Lines below (until the next annotation) are the delta for this step. |
| `%% @zoom NodeID scale` | Insert a zoom step centred on `NodeID` at `scale`× magnification (e.g. `3.5`). |
| `%% @unzoom` | Insert a step that zooms back out to the full diagram. |
| `click NodeID "URL" "tooltip"` | Standard Mermaid — makes the node a clickable link. Repeated automatically in all steps where the node is present. |

### Node types (dark theme)

| Type | Colour | Suggested use |
|---|---|---|
| `intro` | Blue | Title / introductory nodes |
| `process` | Green | Actions, processes |
| `key` | Amber | Key concepts (bold border) |
| `data` | Purple | Input data, sources |
| `intermediate` | Orange | Intermediate results |
| `result` | Bright green | Final results, outputs |
| `ghost` | Invisible | Annotation anchors |

### Images in node labels

Set `allowHtmlLabels: true` in `config.yaml`, then use an HTML `<img>` tag
inside the node label string:

```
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
2. Edit the `background`, `foreground`, `font`, `mermaid`, and `nodeTypes` values.
3. Set `theme: <name>` in your presentation's `config.yaml`.

---

## Repository structure

```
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
```

- [ ] **Step 2: Commit**

```bash
git add README.md
git commit -m "docs: rewrite README for new build-based workflow"
```

---

## Task 12: Clean up old files

**Files:**
- Delete: `template.html`
- Delete: `examples/rechtssoziologie.html`
- Delete: `examples/` (directory, now empty)

- [ ] **Step 1: Remove old files**

```bash
git rm template.html examples/rechtssoziologie.html
rmdir examples
```

- [ ] **Step 2: Verify nothing is broken**

```bash
npm test
node build.js presentations/how-the-web-works
node build.js presentations/rechtssoziologie
```

Expected: all tests pass; both builds succeed without errors.

- [ ] **Step 3: Final commit**

```bash
git add -A
git commit -m "chore: remove legacy single-file templates superseded by build pipeline"
```

---

## Self-review checklist (completed inline)

**Spec coverage:**
- [x] Shared engine (no duplication) → Tasks 4, 6
- [x] Delta authoring (no step repetition) → Tasks 2–3 (`expandSteps`)
- [x] Content/style separation via theme YAML → Tasks 5, 3
- [x] `click` links pass-through → Tasks 2–3, 9
- [x] `<img>` in labels via `allowHtmlLabels` → Tasks 7, 9
- [x] Build step with `node build.js <dir>` → Task 7
- [x] Demo presentation with all features → Task 9
- [x] Migrate rechtssoziologie → Task 10
- [x] Rewrite README → Task 11
- [x] `_template` starter → Task 8
- [x] New theme by adding YAML → documented in README (Task 11)

**Type consistency:** `parseMmd` returns `{ typeMap, clickMap, events }` and `expandSteps` consumes exactly those three plus `theme` and `direction` — consistent across Tasks 2, 3, and 7.

**No placeholders:** all steps contain complete code or exact commands.
