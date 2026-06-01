'use strict';

/**
 * Parse an annotated .mmd source file.
 *
 * Returns:
 *   typeMap  — { nodeId: typename }
 *   clickMap — { nodeId: 'click NodeID "URL" "tooltip"' }
 *   events   — ordered array of { kind:'step', lines[], prunes[] }
 *                                | { kind:'zoom', nodeId, scale }
 *                                | { kind:'unzoom' }
 *   warnings — placement errors to print at build time
 *
 * @prune placement rule: must appear BEFORE the @step it applies to (between
 * two step blocks), never inside one. Wrong placement produces a warning and
 * the annotation is ignored.
 */
function parseMmd(source) {
  const typeMap      = {};
  const clickMap     = {};
  const popupMap     = {};
  const events       = [];
  const warnings     = [];
  let currentStepEvent      = null;
  let currentStepHasContent = false;
  let pendingPrunes  = []; // prunes waiting for the next @step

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

    // %% @step — consume any pending prunes
    if (/^%%\s*@step\b/.test(line)) {
      currentStepEvent = { kind: 'step', lines: [], prunes: [...pendingPrunes] };
      pendingPrunes = [];
      currentStepHasContent = false;
      events.push(currentStepEvent);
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

    // %% @prune NodeID
    // Valid only between steps (before the @step it should apply to).
    // Inside a step block (after @step, before content) is an error.
    const pruneMatch = line.match(/^%%\s*@prune\s+(\S+)/);
    if (pruneMatch) {
      const nodeId = pruneMatch[1];
      if (currentStepEvent && !currentStepHasContent) {
        warnings.push(
          `@prune ${nodeId}: must be placed BEFORE @step, not inside one — move it above the @step line.`
        );
      } else {
        pendingPrunes.push(nodeId);
      }
      continue;
    }

    // %% @popup NodeID URL ["caption"]  (may appear multiple times for the same node)
    const popupMatch = line.match(/^%%\s*@popup\s+(\S+)\s+(\S+)(?:\s+"([^"]*)")?/);
    if (popupMatch) {
      const entry = { url: popupMatch[2], caption: popupMatch[3] || null };
      if (!popupMap[popupMatch[1]]) popupMap[popupMatch[1]] = [];
      popupMap[popupMatch[1]].push(entry);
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
    if (currentStepEvent !== null) {
      currentStepEvent.lines.push(line);
      currentStepHasContent = true;
    }
  }

  // Prunes with no subsequent @step are silently unreachable
  for (const nodeId of pendingPrunes) {
    warnings.push(`@prune ${nodeId}: no @step follows this annotation — pruning has no effect.`);
  }

  return { typeMap, clickMap, popupMap, events, warnings };
}

/**
 * Given a base set of explicitly pruned node IDs, compute the transitive
 * closure: also prune any node whose ALL incoming edges originate from
 * already-pruned nodes (orphaned subtrees).
 */
function computeAllPruned(base, lines) {
  if (base.size === 0) return base;

  const edges    = [];
  const allNodes = new Set();

  for (const line of lines) {
    const src = line.match(/^(\w+)/);
    const tgt = line.match(/(?:-->|\.->|==>|--[ox])\s*(\w+)/);
    if (src && tgt) {
      edges.push({ from: src[1], to: tgt[1] });
      allNodes.add(src[1]);
      allNodes.add(tgt[1]);
    } else if (src) {
      allNodes.add(src[1]);
    }
  }

  const pruned = new Set(base);
  let changed = true;
  while (changed) {
    changed = false;
    for (const node of allNodes) {
      if (pruned.has(node)) continue;
      const incoming = edges.filter(e => e.to === node);
      if (incoming.length > 0 && incoming.every(e => pruned.has(e.from))) {
        pruned.add(node);
        changed = true;
      }
    }
  }
  return pruned;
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
  const pruned      = new Set(); // explicitly pruned node IDs

  for (const event of events) {
    if (event.kind === 'step') {
      // Apply prunes declared in this step before building its output.
      for (const nodeId of (event.prunes || [])) pruned.add(nodeId);

      accumulated.push(...event.lines);

      // Compute transitive pruning then filter visible lines.
      const allPruned = computeAllPruned(pruned, accumulated);
      const pruneRe   = allPruned.size > 0
        ? new RegExp(`\\b(${[...allPruned].join('|')})\\b`)
        : null;
      const visible = pruneRe
        ? accumulated.filter(l => !pruneRe.test(l))
        : accumulated;

      const out = [`flowchart ${direction}`];

      // Rewrite node shape syntax for typed nodes that have a shape defined.
      for (const l of visible) {
        let rewritten = l;
        for (const [nodeId, typename] of Object.entries(typeMap)) {
          const styles = theme.nodeTypes && theme.nodeTypes[typename];
          if (styles && styles.shape) {
            rewritten = rewriteShapeInLine(rewritten, nodeId, styles.shape);
          }
        }
        out.push(`  ${rewritten}`);
      }

      // Style lines — one per typed node that is present in visible content.
      // 'shape' is a build-time directive, not a CSS property — exclude it.
      for (const [nodeId, typename] of Object.entries(typeMap)) {
        if (!nodeAppearsIn(nodeId, visible)) continue;
        const styles = theme.nodeTypes && theme.nodeTypes[typename];
        if (!styles) continue;
        const props = Object.entries(styles)
          .filter(([k]) => k !== 'shape')
          .map(([k, v]) => `${k}:${v}`).join(',');
        if (props) out.push(`  style ${nodeId} ${props}`);
      }

      // Click directives — for every node with a registered click that is now present
      for (const [nodeId, directive] of Object.entries(clickMap)) {
        if (nodeAppearsIn(nodeId, visible)) {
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

/**
 * Rewrite a single Mermaid diagram line, replacing the bracket-based shape
 * syntax for `nodeId` with Mermaid v11's `@{ shape: ..., label: "..." }` form.
 *
 * Handles all common bracket variants: ["..."], (["..."]), (("...")), ("..."),
 * {{"..."}}.  Unquoted labels and exotic shapes are left unchanged.
 * The nodeId may appear anywhere in the line (standalone or as an edge endpoint).
 */
function rewriteShapeInLine(line, nodeId, shapeName) {
  const id = nodeId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const sub = (re, fn) => { const r = line.replace(re, fn); if (r !== line) { line = r; return true; } return false; };
  const repl = (_, prefix, label) => `${prefix}@{ shape: ${shapeName}, label: "${label}" }`;
  /* eslint-disable no-unused-expressions */
  sub(new RegExp(`(\\b${id})\\s*\\(\\["([^"]*)"\\]\\)`), repl) ||  // (["..."]) stadium
  sub(new RegExp(`(\\b${id})\\s*\\(\\("([^"]*)"\\)\\)`), repl) ||  // (("...")) double-circle
  sub(new RegExp(`(\\b${id})\\s*\\{\\{"([^"]*)"\\}\\}`), repl) ||  // {{"..."}} hexagon
  sub(new RegExp(`(\\b${id})\\s*\\["([^"]*)"\\]`),       repl) ||  // ["..."] rect
  sub(new RegExp(`(\\b${id})\\s*\\("([^"]*)"\\)`),       repl);    // ("...") rounded
  /* eslint-enable no-unused-expressions */
  return line;
}

module.exports = { parseMmd, expandSteps, rewriteShapeInLine };
