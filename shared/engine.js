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

  // Try class-based selector first, then id-pattern, then <title> text (works across Mermaid versions)
  let nodeEl = svg.querySelector(`g.node[id*="${nodeId}"]`)
             || svg.querySelector(`g[id*="flowchart-${nodeId}-"], g[id="${nodeId}"]`);
  if (!nodeEl) {
    for (const g of svg.querySelectorAll('g')) {
      const t = g.querySelector(':scope > title');
      if (t && t.textContent.trim() === nodeId) { nodeEl = g; break; }
    }
  }
  if (!nodeEl) { console.warn('Zoom target not found:', nodeId); return; }

  const svgRect  = svg.getBoundingClientRect();
  const nodeRect = nodeEl.getBoundingClientRect();
  if (nodeRect.width === 0 && nodeRect.height === 0) { console.warn('Zoom target has zero size:', nodeId); return; }
  const cx = (nodeRect.left + nodeRect.width  / 2) - svgRect.left;
  const cy = (nodeRect.top  + nodeRect.height / 2) - svgRect.top;
  // transform-origin: center center — correct formula is scale*(center - nodePos)
  const tx = scale * (svgRect.width  / 2 - cx);
  const ty = scale * (svgRect.height / 2 - cy);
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
