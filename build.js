'use strict';

const fs   = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const { parseMmd, expandSteps } = require('./lib/mmd');

const MERMAID_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/mermaid/10.9.0/mermaid.min.js';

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
  const { typeMap, clickMap, events } = parseMmd(mmdSource);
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
