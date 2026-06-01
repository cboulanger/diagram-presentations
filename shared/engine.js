/* Presentation engine — reads STEPS, CONFIG, and POPUPS globals injected by build.js */

mermaid.initialize({
  startOnLoad: false,
  ...(CONFIG.mermaid || {}),
  flowchart: { curve: 'basis', useMaxWidth: true },
});

let current = 0;
let _appliedZoom   = null;  // { zoom, scale } currently on screen
let _popupOpen     = false;
let _currentSlide  = 0;
let userScale      = 1.0;   // manual zoom factor from slider, persists across steps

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

  // getBoundingClientRect includes any existing CSS transform, so positions would be wrong
  // if the SVG is already scaled/translated. Temporarily clear the transform (with transitions
  // disabled) to measure natural positions, then restore the transition before applying new transform.
  const prevTransition = svg.style.transition;
  svg.style.transition = 'none';
  svg.style.transform  = '';
  svg.getBoundingClientRect(); // force reflow so the clear takes effect before measuring

  const svgRect  = svg.getBoundingClientRect();
  const nodeRect = nodeEl.getBoundingClientRect();
  if (nodeRect.width === 0 && nodeRect.height === 0) {
    svg.style.transition = prevTransition;
    console.warn('Zoom target has zero size:', nodeId);
    return;
  }
  const cx = (nodeRect.left + nodeRect.width  / 2) - svgRect.left;
  const cy = (nodeRect.top  + nodeRect.height / 2) - svgRect.top;
  // transform-origin: center center — correct formula is scale*(center - nodePos)
  const tx = scale * (svgRect.width  / 2 - cx);
  const ty = scale * (svgRect.height / 2 - cy);
  svg.style.transition = prevTransition;
  svg.style.transform  = `translate(${tx}px, ${ty}px) scale(${scale})`;
}

// Returns the nearest zoom object at or before index, or null if unzoom/none found.
function getActiveZoom(index) {
  for (let i = index; i >= 0; i--) {
    const s = STEPS[i];
    if (typeof s === 'object') return (s.zoom && s.scale) ? s : null;
  }
  return null;
}

// Apply annotation zoom (if any) combined with the user's manual scale.
function applyEffectiveZoom(az, svg) {
  if (!svg) return;
  if (az) {
    applyZoom(az.zoom, az.scale * userScale);
  } else if (userScale !== 1.0) {
    svg.style.transform = `scale(${userScale})`;
  } else {
    svg.style.transform = '';
  }
}

function setUserScale(value) {
  userScale = parseFloat(value);
  const label = document.getElementById('zoom-label');
  if (label) label.textContent = userScale.toFixed(2) + '×';
  const svg = document.querySelector('#mermaid-target svg');
  if (!svg) return;
  // Disable transition for immediate slider response; applyZoom will also see 'none' and skip animation.
  const prevTransition = svg.style.transition;
  svg.style.transition = 'none';
  applyEffectiveZoom(getActiveZoom(current), svg);
  svg.getBoundingClientRect(); // flush so the instant transform is committed
  svg.style.transition = prevTransition;
}

// ── Popup ──────────────────────────────────────────────────────────────────

function _findSvgNode(svg, nodeId) {
  let el = svg.querySelector(`g.node[id*="${nodeId}"]`)
           || svg.querySelector(`g[id*="flowchart-${nodeId}-"], g[id="${nodeId}"]`);
  if (!el) {
    for (const g of svg.querySelectorAll('g')) {
      const t = g.querySelector(':scope > title');
      if (t && t.textContent.trim() === nodeId) { el = g; break; }
    }
  }
  return el;
}

function attachPopupHandlers() {
  const popups = (typeof POPUPS !== 'undefined') ? POPUPS : {};
  if (!Object.keys(popups).length) return;
  const svg = document.querySelector('#mermaid-target svg');
  if (!svg) return;
  for (const [nodeId, slides] of Object.entries(popups)) {
    const normalized = Array.isArray(slides) ? slides
      : typeof slides === 'string' ? [{ url: slides, caption: null }]
      : [slides];
    const el = _findSvgNode(svg, nodeId);
    if (!el) continue;
    el.style.cursor = 'pointer';
    el.classList.add('has-popup');
    el.addEventListener('click', e => { e.stopPropagation(); openPopup(normalized); });
  }
}

const _IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|bmp|avif|tiff?)(\?.*)?$/i;

function _slideContent(url) {
  if (_IMAGE_EXT.test(url)) {
    const wrap = document.createElement('div');
    wrap.className = 'popup-img-wrap';
    const img = document.createElement('img');
    img.src = url;
    wrap.appendChild(img);
    return wrap;
  }
  const iframe = document.createElement('iframe');
  iframe.src = url;
  iframe.setAttribute('X_sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups');
  return iframe;
}

function openPopup(slides) {
  const backdrop = document.getElementById('popup-backdrop');
  if (!backdrop) return;
  const track = document.getElementById('popup-track');
  track.innerHTML = '';
  track.style.transform = '';
  _currentSlide = 0;
  for (const { url, caption } of slides) {
    const slide = document.createElement('div');
    slide.className = 'popup-slide';
    slide.appendChild(_slideContent(url));
    if (caption) {
      const cap = document.createElement('p');
      cap.className = 'popup-caption';
      cap.textContent = caption;
      slide.appendChild(cap);
    }
    track.appendChild(slide);
  }
  const ind = document.getElementById('popup-indicator');
  ind.hidden = slides.length < 2;
  if (slides.length > 1) ind.textContent = `1 / ${slides.length}`;
  _updatePopupNav(slides.length);
  backdrop.classList.add('open');
  document.getElementById('popup-panel').classList.add('open');
  _popupOpen = true;
}

function _updatePopupNav(count) {
  const gallery = document.getElementById('popup-gallery');
  gallery.classList.toggle('can-prev', _currentSlide > 0);
  gallery.classList.toggle('can-next', _currentSlide < count - 1);
}

function _navigatePopup(dir) {
  const track = document.getElementById('popup-track');
  const count = track.children.length;
  _currentSlide = Math.max(0, Math.min(count - 1, _currentSlide + dir));
  track.style.transform = `translateX(${-_currentSlide * 100}%)`;
  document.getElementById('popup-indicator').textContent = `${_currentSlide + 1} / ${count}`;
  _updatePopupNav(count);
}

function closePopup() {
  if (!_popupOpen) return;
  const backdrop = document.getElementById('popup-backdrop');
  if (!backdrop) return;
  backdrop.classList.remove('open');
  document.getElementById('popup-panel').classList.remove('open');
  _popupOpen = false;
  setTimeout(() => { document.getElementById('popup-track').innerHTML = ''; }, 300);
}

document.getElementById('popup-backdrop')?.addEventListener('click', closePopup);

// ── Render ─────────────────────────────────────────────────────────────────

async function render(index) {
  const s = STEPS[index];
  const isZoom = typeof s === 'object';
  const diagIdx = isZoom ? lastDiagramIndex(index - 1) : index;
  const target = document.getElementById('mermaid-target');
  const az = getActiveZoom(index);
  const needsRerender = typeof STEPS[diagIdx] === 'string' &&
                        target.dataset.renderedStep !== String(diagIdx);
  const sameZoom = az && _appliedZoom &&
                   az.zoom === _appliedZoom.zoom && az.scale === _appliedZoom.scale;

  // Auto-unzoom: smoothly unzoom before switching to a different zoom target.
  const changingZoomTarget = !sameZoom && _appliedZoom && az && az.zoom !== _appliedZoom.zoom;
  if (changingZoomTarget) {
    const svg = target.querySelector('svg');
    if (svg) {
      svg.style.transition = 'transform 0.3s ease-in-out';
      svg.style.transform = userScale !== 1.0 ? `scale(${userScale})` : '';
      await new Promise(r => setTimeout(r, 300));
      svg.style.transition = '';
    }
  }

  if (needsRerender) {
    const prevTransform = sameZoom ? (target.querySelector('svg')?.style.transform ?? '') : '';

    // Cross-fade: hide instantly, re-render, fade in.
    target.style.transition = '';
    target.style.opacity = '0';
    target.removeAttribute('data-processed');
    target.innerHTML = STEPS[diagIdx];
    target.setAttribute('class', 'mermaid');
    await mermaid.run({ nodes: [target] });
    target.dataset.renderedStep = String(diagIdx);
    attachPopupHandlers();

    // Apply zoom before fade-in to avoid a flash of unzoomed content.
    const newSvg = target.querySelector('svg');
    if (newSvg) {
      if (sameZoom && prevTransform) newSvg.style.transform = prevTransform;
      else applyEffectiveZoom(az, newSvg);
    }

    target.style.transition = 'opacity 0.3s ease-in-out';
    target.style.opacity = '1';
  }

  // For non-rerender steps, apply (or clear) zoom when it changed.
  if (!sameZoom && !needsRerender) {
    applyEffectiveZoom(az, target.querySelector('svg'));
  }

  if (!sameZoom) _appliedZoom = az ? { zoom: az.zoom, scale: az.scale } : null;

  document.getElementById('step-indicator').textContent = `${index + 1} / ${STEPS.length}`;
  document.getElementById('btn-prev').disabled  = index === 0;
  document.getElementById('btn-next').disabled  = index === STEPS.length - 1;
}

function stepFromHash() {
  const m = location.hash.match(/^#step=(\d+)$/);
  if (!m) return 0;
  return Math.max(0, Math.min(STEPS.length - 1, parseInt(m[1], 10) - 1));
}

function step(dir) {
  const next = current + dir;
  if (next < 0 || next >= STEPS.length) return;
  current = next;
  history.replaceState(null, '', `#step=${current + 1}`);
  render(current);
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { e.preventDefault(); closePopup(); return; }
  if (_popupOpen) {
    if (e.key === 'ArrowLeft')  { e.preventDefault(); _navigatePopup(-1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); _navigatePopup(1); }
    return;
  }
  if (['ArrowRight', 'ArrowDown', ' '].includes(e.key)) { e.preventDefault(); step(1); }
  if (['ArrowLeft',  'ArrowUp'        ].includes(e.key)) { e.preventDefault(); step(-1); }
});

window.addEventListener('hashchange', () => {
  const n = stepFromHash();
  if (n !== current) { current = n; render(current); }
});

current = stepFromHash();
history.replaceState(null, '', `#step=${current + 1}`);
render(current);
