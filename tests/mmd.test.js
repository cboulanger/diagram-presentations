'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseMmd, expandSteps, rewriteShapeInLine } = require('../lib/mmd');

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

test('parseMmd: collects @popup annotations in popupMap as array', () => {
  const src = `
%% @popup A https://example.com
%% @step
A["Node A"]
`;
  const { popupMap, events } = parseMmd(src);
  assert.deepEqual(popupMap['A'], [{ url: 'https://example.com', caption: null }]);
  assert.deepEqual(events[0].lines, ['A["Node A"]']);
});

test('parseMmd: @popup with optional caption string', () => {
  const src = `
%% @popup A https://example.com "See also: the example site"
%% @step
A["Node A"]
`;
  const { popupMap } = parseMmd(src);
  assert.deepEqual(popupMap['A'], [{ url: 'https://example.com', caption: 'See also: the example site' }]);
});

test('parseMmd: multiple @popup directives for same node accumulate into array', () => {
  const src = `
%% @popup A https://example.com/1 "First slide"
%% @popup A https://example.com/2 "Second slide"
%% @popup A https://example.com/3
%% @step
A["Node A"]
`;
  const { popupMap } = parseMmd(src);
  assert.deepEqual(popupMap['A'], [
    { url: 'https://example.com/1', caption: 'First slide' },
    { url: 'https://example.com/2', caption: 'Second slide' },
    { url: 'https://example.com/3', caption: null },
  ]);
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

// ── @prune ────────────────────────────────────────────────────────────────

test('parseMmd: @prune before @step is attached to the next step', () => {
  const src = `
%% @step
A["Node A"]
%% @prune A
%% @step
B["Node B"]
`;
  const { events, warnings } = parseMmd(src);
  assert.equal(warnings.length, 0);
  assert.deepEqual(events[1].prunes, ['A']);
});

test('parseMmd: @prune inside a step emits a warning and is ignored', () => {
  const src = `
%% @step
%% @prune A
A["Node A"]
`;
  const { events, warnings } = parseMmd(src);
  assert.deepEqual(events[0].prunes, []);
  assert.equal(warnings.length, 1);
  assert.ok(warnings[0].includes('@prune A'));
});

test('expandSteps: pruned node absent from the step it is declared in', () => {
  // @prune is placed inside step 2 — A must be gone in step 2, not step 3.
  const events = [
    { kind: 'step', lines: ['A["Node A"]'],              prunes: []    },
    { kind: 'step', lines: ['A --> B["Node B"]'],        prunes: []    },
    { kind: 'step', lines: ['C["Node C"]'],              prunes: ['A'] },
  ];
  const steps = expandSteps(events, {}, {}, THEME, 'TD');
  assert.ok( steps[0].includes('A["Node A"]'));   // step 1: A present
  assert.ok( steps[1].includes('A["Node A"]'));   // step 2: A still present
  assert.ok(!steps[2].includes('A'));             // step 3: A gone
  assert.ok( steps[2].includes('C["Node C"]'));   // unrelated node survives
});

test('expandSteps: prune cascades to orphaned subnodes', () => {
  // B is only reachable via A; when A is pruned, B must also disappear.
  const events = [
    { kind: 'step', lines: ['A["Node A"]'],       prunes: []    },
    { kind: 'step', lines: ['A --> B["Node B"]'], prunes: []    },
    { kind: 'step', lines: ['C["Node C"]'],       prunes: ['A'] },
  ];
  const steps = expandSteps(events, {}, {}, THEME, 'TD');
  assert.ok(!steps[2].includes('A'));
  assert.ok(!steps[2].includes('B'));   // orphaned — only parent was A
  assert.ok( steps[2].includes('C'));   // root node with no pruned parents
});

test('expandSteps: prune does not cascade to nodes with other incoming edges', () => {
  // B has incoming edges from both A (pruned) and C (not pruned) — B survives.
  const events = [
    { kind: 'step', lines: ['A["Node A"]', 'C["Node C"]', 'A --> B["Node B"]', 'C --> B'], prunes: []    },
    { kind: 'step', lines: [],                                                              prunes: ['A'] },
  ];
  const steps = expandSteps(events, {}, {}, THEME, 'TD');
  assert.ok(!steps[1].includes('A["Node A"]'));  // A is gone
  assert.ok( steps[1].includes('C["Node C"]'));  // C survives
  assert.ok( steps[1].includes('C --> B'));       // edge from C to B survives
});

test('expandSteps: prune suppresses style injection for removed node', () => {
  const events = [
    { kind: 'step', lines: ['A["Node A"]'], prunes: []    },
    { kind: 'step', lines: ['B["Node B"]'], prunes: ['A'] },
  ];
  const steps = expandSteps(events, { A: 'intro', B: 'key' }, {}, THEME, 'TD');
  assert.ok(!steps[1].includes('style A'));
  assert.ok( steps[1].includes('style B'));
});

// ── shape rewriting ───────────────────────────────────────────────────────

test('rewriteShapeInLine: rewrites ["..."] rect syntax', () => {
  const result = rewriteShapeInLine('A["My Question"]', 'A', 'comment');
  assert.equal(result, 'A@{ shape: comment, label: "My Question" }');
});

test('rewriteShapeInLine: rewrites (["..."]) stadium syntax', () => {
  const result = rewriteShapeInLine('A(["My Question"])', 'A', 'comment');
  assert.equal(result, 'A@{ shape: comment, label: "My Question" }');
});

test('rewriteShapeInLine: rewrites inline node definition in edge line', () => {
  const result = rewriteShapeInLine('X --> A["My Question"]', 'A', 'comment');
  assert.equal(result, 'X --> A@{ shape: comment, label: "My Question" }');
});

test('rewriteShapeInLine: does not rewrite other node IDs in the same line', () => {
  const result = rewriteShapeInLine('AB["Something"] --> A["My Question"]', 'A', 'comment');
  assert.ok(result.includes('AB["Something"]'), 'AB must be unchanged');
  assert.ok(result.includes('A@{ shape: comment'));
});

test('rewriteShapeInLine: preserves label with HTML and special chars', () => {
  const result = rewriteShapeInLine('A["Line1\\n(close reading)"]', 'A', 'comment');
  assert.equal(result, 'A@{ shape: comment, label: "Line1\\n(close reading)" }');
});

test('rewriteShapeInLine: leaves line unchanged when node has no shape definition', () => {
  const result = rewriteShapeInLine('A["text"]', 'B', 'comment');
  assert.equal(result, 'A["text"]');
});

test('expandSteps: shape property rewrites node definition in output', () => {
  const THEME_WITH_SHAPE = {
    nodeTypes: { question: { fill: '#4a3a1a', stroke: '#d8b840', color: '#fff', shape: 'comment' } }
  };
  const events = [{ kind: 'step', lines: ['A["My Question"]'], prunes: [] }];
  const steps = expandSteps(events, { A: 'question' }, {}, THEME_WITH_SHAPE, 'TD');
  assert.ok(steps[0].includes('A@{ shape: comment, label: "My Question" }'), 'shape syntax injected');
  assert.ok(!steps[0].includes('A["My Question"]'), 'original bracket syntax gone');
});

test('expandSteps: shape property is excluded from style line', () => {
  const THEME_WITH_SHAPE = {
    nodeTypes: { question: { fill: '#4a3a1a', stroke: '#d8b840', color: '#fff', shape: 'comment' } }
  };
  const events = [{ kind: 'step', lines: ['A["My Question"]'], prunes: [] }];
  const steps = expandSteps(events, { A: 'question' }, {}, THEME_WITH_SHAPE, 'TD');
  assert.ok(!steps[0].includes('shape:comment'), 'shape must not appear in CSS style line');
  assert.ok(steps[0].includes('style A fill:#4a3a1a'), 'CSS props still injected');
});
