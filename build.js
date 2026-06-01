'use strict';

const fs   = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const { parseMmd, expandSteps } = require('./lib/mmd');


function build(presentationDir) {
  const absDir   = path.resolve(presentationDir);
  const repoRoot = path.resolve(__dirname);

  const config    = yaml.load(fs.readFileSync(path.join(absDir, 'config.yaml'), 'utf8'));
  const themeName = config.theme          || 'dark';
  const direction = config.direction      || 'TD';
  const lang      = config.lang           || 'en';
  const allowHtml = config.allowHtmlLabels || false;

  const theme = yaml.load(
    fs.readFileSync(path.join(repoRoot, 'shared', 'themes', `${themeName}.yaml`), 'utf8')
  );

  const mmdSource = fs.readFileSync(path.join(absDir, 'diagram.mmd'), 'utf8');
  const { typeMap, clickMap, popupMap, events, warnings } = parseMmd(mmdSource);
  for (const w of warnings) console.warn(`Warning: ${w}`);
  const steps = expandSteps(events, typeMap, clickMap, theme, direction);

  const mermaidConfig = {
    ...(theme.mermaid || {}),
    startOnLoad: false,
    flowchart: { curve: 'basis', useMaxWidth: true },
  };
  if (allowHtml) mermaidConfig.securityLevel = 'loose';

  const engineConfig = { mermaid: mermaidConfig };

  // Always use forward slashes in HTML href/src attributes
  const relShared = path.relative(absDir, path.join(repoRoot, 'shared'))
                        .split(path.sep).join('/');

  const html = renderHtml({
    title:      config.title || 'Presentation',
    lang,
    background: theme.background || '#1a1a2e',
    foreground: theme.foreground || '#eee',
    font:       theme.font       || 'Georgia, serif',
    steps,
    config: engineConfig,
    relShared,
    popups:     popupMap,
  });

  const outPath = path.join(absDir, 'index.html');
  fs.writeFileSync(outPath, html, 'utf8');
  console.log(`Built: ${outPath}`);
}

function renderHtml({ title, lang, background, foreground, font, steps, config, relShared, popups }) {
  const stepsJson  = JSON.stringify(steps, null, 2);
  const configJson = JSON.stringify(config, null, 2);
  const popupsJson = JSON.stringify(popups || {});

  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="UTF-8">
<title>${title}</title>
<script src="${relShared}/mermaid.min.js"></script>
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
  <span id="controls-sep"></span>
  <input type="range" id="zoom-slider" min="0.25" max="4" step="0.05" value="1" oninput="setUserScale(this.value)" title="Zoom">
  <span id="zoom-label">1.00×</span>
</div>

<div id="popup-backdrop"></div>
<div id="popup-panel">
  <button id="popup-close" onclick="closePopup()">&#x2715;</button>
  <div id="popup-gallery">
    <button id="popup-prev" onclick="_navigatePopup(-1)">&#x2039;</button>
    <button id="popup-next" onclick="_navigatePopup(1)">&#x203a;</button>
    <div id="popup-track"></div>
  </div>
  <p id="popup-indicator" hidden></p>
</div>

<script>
const STEPS  = ${stepsJson};
const CONFIG = ${configJson};
const POPUPS = ${popupsJson};
</script>
<script src="${relShared}/engine.js"></script>
</body>
</html>`;
}

function watch(presentationDir) {
  const absDir = path.resolve(presentationDir);
  const targets = [
    path.join(absDir, 'diagram.mmd'),
    path.join(absDir, 'config.yaml'),
  ];

  const mtimes = {};
  for (const f of targets) {
    try { mtimes[f] = fs.statSync(f).mtimeMs; } catch { mtimes[f] = 0; }
  }

  console.log(`Watching ${absDir} …`);

  setInterval(() => {
    let changed = false;
    for (const f of targets) {
      try {
        const t = fs.statSync(f).mtimeMs;
        if (t !== mtimes[f]) { mtimes[f] = t; changed = true; }
      } catch { /* file temporarily missing, ignore */ }
    }
    if (changed) {
      try { build(presentationDir); }
      catch (e) { console.error('Build error:', e.message); }
    }
  }, 500);
}

const args    = process.argv.slice(2);
const doWatch = args.includes('--watch') || args.includes('-w');
const arg     = args.find(a => !a.startsWith('-'));

if (!arg) {
  console.error('Usage: node build.js <presentation-directory> [--watch|-w]');
  process.exit(1);
}

build(arg);
if (doWatch) watch(arg);
