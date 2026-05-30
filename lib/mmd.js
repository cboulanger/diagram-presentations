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
