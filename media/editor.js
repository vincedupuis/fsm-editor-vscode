// @ts-check
/* global acquireVsCodeApi */
(function () {
  'use strict';

  // eslint-disable-next-line no-undef
  const vscode = acquireVsCodeApi();

  const GRID = 10;
  const NAME_H = 24;
  const LINE_H = 14;
  const PSEUDO = new Set([
    'initial', 'shallowHistory', 'deepHistory', 'choice', 'junction',
    'fork', 'join', 'entryPoint', 'exitPoint', 'terminate',
  ]);
  const TYPE_LABEL = {
    state: 'State', final: 'Final State', initial: 'Initial', shallowHistory: 'Shallow History',
    deepHistory: 'Deep History', choice: 'Choice', junction: 'Junction', fork: 'Fork', join: 'Join',
    entryPoint: 'Entry Point', exitPoint: 'Exit Point', terminate: 'Terminate', comment: 'Comment',
    connectionPointRef: 'Connection Point Reference',
  };
  /** Pseudostate kinds that can be swapped for one another from the properties panel. */
  const SWAPPABLE = [
    ['initial', 'shallowHistory', 'deepHistory', 'choice', 'junction', 'terminate'],
    ['fork', 'join'],
    ['entryPoint', 'exitPoint'],
  ];

  // ---------------------------------------------------------------- icons
  const I = (body) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
  const ICONS = {
    state: I('<rect x="3" y="6" width="18" height="12" rx="4"/>'),
    composite: I('<rect x="2" y="3" width="20" height="18" rx="4"/><line x1="2" y1="8" x2="22" y2="8"/><rect x="6" y="11" width="7" height="6" rx="2"/>'),
    orthogonal: I('<rect x="2" y="3" width="20" height="18" rx="4"/><line x1="2" y1="8" x2="22" y2="8"/><line x1="2" y1="14.5" x2="22" y2="14.5" stroke-dasharray="2.5 2"/>'),
    submachine: I('<rect x="2" y="5" width="20" height="14" rx="4"/><rect x="11" y="12" width="4" height="3" rx="1"/><rect x="17" y="12" width="3" height="3" rx="1"/><line x1="15" y1="13.5" x2="17" y2="13.5"/>'),
    final: I('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4.5" fill="currentColor" stroke="none"/>'),
    initial: I('<circle cx="12" cy="12" r="5.5" fill="currentColor" stroke="none"/>'),
    shallowHistory: I('<circle cx="12" cy="12" r="8.5"/><path d="M9 8v8M15 8v8M9 12h6"/>'),
    deepHistory: I('<circle cx="12" cy="12" r="8.5"/><path d="M7.5 8v8M12.5 8v8M7.5 12h5M16.5 8.5v4M14.7 9.5l3.6 2M18.3 9.5l-3.6 2"/>'),
    choice: I('<path d="M12 4l8 8-8 8-8-8z"/>'),
    junction: I('<circle cx="12" cy="12" r="4.5" fill="currentColor" stroke="none"/>'),
    fork: I('<line x1="12" y1="2" x2="12" y2="9"/><rect x="3" y="9" width="18" height="3.5" fill="currentColor" stroke="none"/><line x1="7" y1="12.5" x2="7" y2="21"/><line x1="17" y1="12.5" x2="17" y2="21"/>'),
    join: I('<line x1="7" y1="2" x2="7" y2="11"/><line x1="17" y1="2" x2="17" y2="11"/><rect x="3" y="11" width="18" height="3.5" fill="currentColor" stroke="none"/><line x1="12" y1="14.5" x2="12" y2="22"/>'),
    entryPoint: I('<path d="M2 12h5M17 12h5" opacity=".5"/><circle cx="12" cy="12" r="5"/>'),
    exitPoint: I('<path d="M2 12h5M17 12h5" opacity=".5"/><circle cx="12" cy="12" r="5"/><path d="M9.2 9.2l5.6 5.6M14.8 9.2l-5.6 5.6"/>'),
    terminate: I('<path d="M6 6l12 12M18 6L6 18" stroke-width="2"/>'),
    connectionPointRef: I('<rect x="2" y="5" width="14" height="14" rx="3.5"/><circle cx="16" cy="9" r="3" fill="var(--vscode-sideBar-background, #fff)"/><circle cx="16" cy="16" r="3" fill="var(--vscode-sideBar-background, #fff)"/><path d="M14.2 14.2l3.6 3.6M17.8 14.2l-3.6 3.6"/>'),
    transition: I('<path d="M3 18L20 5"/><path d="M13 5h7v7"/>'),
    region: I('<rect x="2" y="3" width="20" height="18" rx="4"/><line x1="2" y1="12" x2="22" y2="12" stroke-dasharray="2.5 2"/><path d="M12 15v4M10 17h4"/>'),
    comment: I('<path d="M4 3h11l5 5v13H4z"/><path d="M15 3v5h5"/><path d="M7 12h9M7 16h7"/>'),
    select: I('<path d="M5 3l14 8-6 1.5L10 19z"/>'),
    undo: I('<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 010 10h-3"/>'),
    redo: I('<path d="M15 14l5-5-5-5"/><path d="M20 9H9a5 5 0 000 10h3"/>'),
    zoomIn: I('<circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5M8 11h6M11 8v6"/>'),
    zoomOut: I('<circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5M8 11h6"/>'),
    fit: I('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
    export: I('<path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 14v6h14v-6"/>'),
    json: I('<path d="M8 4c-2 0-2 2-2 4s-2 4-2 4 2 0 2 4 0 4 2 4M16 4c2 0 2 2 2 4s2 4 2 4-2 0-2 4 0 4-2 4"/>'),
    code: I('<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/>'),
    trace: I('<path d="M3 12h4l3-7 4 14 3-7h4"/>'),
    trash: I('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'),
    close: I('<path d="M7 7l10 10M17 7L7 17"/>'),
    sideLeft: I('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>'),
    sideLeftOn: I('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M4 5h5v14H4z" fill="currentColor" stroke="none"/>'),
    sideRight: I('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>'),
    sideRightOn: I('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 5h5v14h-5z" fill="currentColor" stroke="none"/>'),
  };

  // ---------------------------------------------------------------- toolbox
  const uidRegion = () => ({ id: uid('r'), name: '' });
  const TOOLS = [
    {
      group: 'States',
      items: [
        { id: 'state', label: 'State', key: 's', create: () => ({ type: 'state', name: uniqueName('State'), w: 140, h: 60, regions: [] }) },
        { id: 'composite', label: 'Composite State', create: () => ({ type: 'state', name: uniqueName('Composite'), w: 280, h: 190, regions: [uidRegion()] }) },
        { id: 'orthogonal', label: 'Orthogonal State', create: () => ({ type: 'state', name: uniqueName('Orthogonal'), w: 340, h: 250, regions: [uidRegion(), uidRegion()], regionLayout: 'vertical' }) },
        { id: 'submachine', label: 'Submachine State', create: () => ({ type: 'state', name: uniqueName('Sub'), submachine: machines[0] ? machines[0].href : '', w: 170, h: 60, regions: [] }) },
        { id: 'connectionPointRef', label: 'Connection Point Ref', create: () => ({ type: 'connectionPointRef', name: '', ref: '', pointKind: 'entry', w: 16, h: 16 }) },
        { id: 'final', label: 'Final State', key: 'x', create: () => ({ type: 'final', name: '', w: 26, h: 26 }) },
      ],
    },
    {
      group: 'Pseudostates',
      items: [
        { id: 'initial', label: 'Initial', key: 'i', create: () => ({ type: 'initial', name: '', w: 20, h: 20 }) },
        { id: 'shallowHistory', label: 'Shallow History', key: 'h', create: () => ({ type: 'shallowHistory', name: '', w: 26, h: 26 }) },
        { id: 'deepHistory', label: 'Deep History', create: () => ({ type: 'deepHistory', name: '', w: 26, h: 26 }) },
        { id: 'choice', label: 'Choice', key: 'c', create: () => ({ type: 'choice', name: '', w: 28, h: 28 }) },
        { id: 'junction', label: 'Junction', key: 'j', create: () => ({ type: 'junction', name: '', w: 14, h: 14 }) },
        { id: 'fork', label: 'Fork', create: () => ({ type: 'fork', name: '', w: 90, h: 8 }) },
        { id: 'join', label: 'Join', create: () => ({ type: 'join', name: '', w: 90, h: 8 }) },
        { id: 'entryPoint', label: 'Entry Point', create: () => ({ type: 'entryPoint', name: '', w: 16, h: 16 }) },
        { id: 'exitPoint', label: 'Exit Point', create: () => ({ type: 'exitPoint', name: '', w: 16, h: 16 }) },
        { id: 'terminate', label: 'Terminate', create: () => ({ type: 'terminate', name: '', w: 20, h: 20 }) },
      ],
    },
    {
      group: 'Connections',
      items: [
        { id: 'transition', label: 'Transition', key: 't', mode: true },
        { id: 'region', label: 'Add Region', key: 'r', mode: true },
      ],
    },
    {
      group: 'Annotations',
      items: [{ id: 'comment', label: 'Comment', key: 'n', create: () => ({ type: 'comment', name: '', text: 'Note', w: 160, h: 64, anchors: [] }) }],
    },
  ];
  const TOOL_BY_ID = new Map(TOOLS.flatMap((g) => g.items).map((t) => [t.id, t]));
  /** Whether the machine may have what tool `id` makes: a protocol state machine has no history pseudostates. */
  const toolAllowed = (id) => !(model && model.kind === 'protocol' && (id === 'shallowHistory' || id === 'deepHistory'));

  // ---------------------------------------------------------------- state
  /** @type {any} */ let model = null;
  let lastText = null;
  /** A diagram that can't be changed (an older version of a file, in a diff). */
  let readonly = false;
  /**
   * The diagram diff or merge this diagram is a pane of, or null: its role (old, new; incoming, current, result), the
   * marks of its elements by id (added, removed, changed; conflict, merged, resolved), what changed in each, and the
   * list to step through. Sent by the extension.
   */
  let diff = null;
  /** The view was set by the other pane: not sent back. */
  let viewFromPartner = false;
  /** The file has merge conflicts that the diagram merge can't open: offer VS Code's text merge editor. */
  let mergeFallback = false;
  /** Problems found by the extension's validation. */
  let issues = [];
  /** Those plus the editor's own layout warnings (overlapping elements), refreshed by each render. */
  let allIssues = [];
  let issuesById = new Map();
  let selection = new Set();
  /**
   * The Trace Player's highlights, or null without a trace: by element id, the colors of the instances where it is
   * active, taken (transitions and the pseudostates on their way) or current (-1: the only instance of this machine).
   */
  let trace = null;
  /** Instance colors of the Trace Player (classes trace-c0… in editor.css). */
  const TRACE_COLORS = 6;
  const saved = vscode.getState() || {};
  let view = saved.view || { x: 40, y: 40, zoom: 1 };
  let tool = null;
  let toolSticky = false;
  let drag = null;
  let spaceDown = false;
  let pasteCount = 0;
  let firstLoad = !saved.view;
  /** Machines referenced by submachine states (keyed by href), supplied by the extension. */
  let submachines = {};
  /** State machines in the workspace that can be used as submachines: [{ href, name, file, points }]. */
  let machines = [];
  /** Display name of the machine a submachine href points to. */
  const machineLabel = (href) =>
    (submachines[href] && submachines[href].name) ||
    (machines.find((m) => m.href === href) || {}).name ||
    String(href).replace(/^.*\//, '').replace(/\.fsm$/, '');
  /** Name of the point `id` in the machine referenced by `state`. */
  const pointName = (state, id) => ((state && submachinePoints(state).find((q) => q.id === id)) || {}).name || '';

  const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
  const svg = /** @type {SVGSVGElement} */ (/** @type {unknown} */ ($('canvas')));
  const world = $('world');
  const wrap = $('canvas-wrap');
  const toolboxEl = $('toolbox');
  const propsPane = $('props');
  /** Where the properties are being built: the side panel, or the body of the properties window. */
  let propsEl = propsPane;
  const PANES = { toolbox: $('toolbox-pane'), props: $('props-pane') };
  /** Shown side panels, the same in every diagram editor (kept by the extension). */
  let panels = { toolbox: true, props: true };
  try {
    panels = { ...panels, ...JSON.parse($('app').dataset.panels || '{}') };
  } catch {
    // keep both panels
  }
  const statusEl = $('statusbar');
  const toolbarEl = $('toolbar');
  const problemsEl = $('problems');
  const toastEl = $('toast');
  const toastTextEl = $('toast-text');
  const parseErrorEl = $('parse-error');

  // ---------------------------------------------------------------- model index
  let V = new Map();
  let T = new Map();
  let regionOwner = new Map();

  function reindex() {
    V = new Map();
    T = new Map();
    regionOwner = new Map();
    for (const v of model.vertices) {
      V.set(v.id, v);
      for (const r of v.regions || []) regionOwner.set(r.id, v);
    }
    for (const t of model.transitions) T.set(t.id, t);
  }

  /** Vertices glued to the border of a state: entry/exit points of a state and connection point references. */
  const isCP = (v) => v.type === 'connectionPointRef' || ((v.type === 'entryPoint' || v.type === 'exitPoint') && V.has(v.parent));
  const isPointType = (t) => t === 'entryPoint' || t === 'exitPoint' || t === 'connectionPointRef';
  const refKind = (v) => (v.pointKind === 'exit' ? 'exit' : 'entry');
  /** The machine's top state, which holds everything else: the vertex without a parent. Its name is the machine's. */
  const topState = () => model.vertices.find((v) => !v.parent);
  const isTop = (v) => !!v && !v.parent;

  function owner(v) {
    return (isCP(v) ? V.get(v.parent) : regionOwner.get(v.parent)) || null;
  }
  function ancestors(v) {
    const out = [];
    const seen = new Set([v.id]);
    let o = owner(v);
    while (o && !seen.has(o.id)) {
      seen.add(o.id);
      out.push(o);
      o = owner(o);
    }
    return out;
  }
  const depth = (v) => ancestors(v).length;
  const isInside = (v, id) => ancestors(v).some((a) => a.id === id);
  /**
   * Are `a` and `b` in different regions of the innermost state containing both, as a fork's targets and a join's
   * sources must be (14.5.6.7)?
   */
  function orthogonal(a, b) {
    const lca = ancestors(a).find((x) => isInside(b, x.id));
    if (!lca) return false;
    const ra = stateRegionOf(a, lca);
    const rb = stateRegionOf(b, lca);
    return ra !== null && rb !== null && ra !== rb;
  }
  const descendants = (v) => model.vertices.filter((x) => x !== v && isInside(x, v.id));

  function uid(prefix) {
    let id;
    do id = `${prefix}_${Math.random().toString(36).slice(2, 8)}`;
    while (V.has(id) || T.has(id) || regionOwner.has(id));
    return id;
  }
  function uniqueName(base) {
    const names = usedNames();
    if (!names.has(base)) return base;
    for (let i = 2; ; i++) if (!names.has(base + i)) return base + i;
  }

  // ---------------------------------------------------------------- names
  // Names are the elements' identity in the file: unique in the machine (the elements', its top state's, which is the
  // machine's, the regions' of a state with several), unique on their state for points. A name ending with * is generated (the extension
  // gives one to what has none) and isn't shown.
  const isGenerated = (n) => typeof n === 'string' && n.endsWith('*');
  /** A name as the diagram shows it: nothing for a generated one. */
  const shown = (n) => (isGenerated(n) ? '' : n || '');

  /** A character twice as wide as a Latin letter: Chinese, Japanese and Korean characters, their punctuation, full-width forms. */
  const isWide = (c) =>
    (c >= 0x1100 && c <= 0x115f) || (c >= 0x2e80 && c <= 0x303e) || (c >= 0x3041 && c <= 0x33ff) || (c >= 0x3400 && c <= 0x4dbf) ||
    (c >= 0x4e00 && c <= 0x9fff) || (c >= 0xa000 && c <= 0xa4cf) || (c >= 0xac00 && c <= 0xd7a3) || (c >= 0xf900 && c <= 0xfaff) ||
    (c >= 0xfe30 && c <= 0xfe4f) || (c >= 0xff00 && c <= 0xff60) || (c >= 0xffe0 && c <= 0xffe6);

  /** A character of no width of its own: a combining accent, a Hebrew or Arabic vowel point, a Devanagari or Thai vowel or tone mark, a zero-width space or joiner, a direction mark, a variation selector. */
  const isMark = (c) =>
    (c >= 0x0300 && c <= 0x036f) || (c >= 0x0483 && c <= 0x0489) || (c >= 0x0591 && c <= 0x05bd) ||
    c === 0x05bf || (c >= 0x05c1 && c <= 0x05c2) || (c >= 0x05c4 && c <= 0x05c5) || c === 0x05c7 ||
    (c >= 0x0610 && c <= 0x061a) || (c >= 0x064b && c <= 0x065f) || c === 0x0670 ||
    (c >= 0x06d6 && c <= 0x06dc) || (c >= 0x06df && c <= 0x06e4) || (c >= 0x06e7 && c <= 0x06e8) ||
    (c >= 0x06ea && c <= 0x06ed) || (c >= 0x0900 && c <= 0x0902) || c === 0x093a || c === 0x093c ||
    (c >= 0x0941 && c <= 0x0948) || c === 0x094d || (c >= 0x0951 && c <= 0x0957) ||
    (c >= 0x0962 && c <= 0x0963) || c === 0x0e31 || (c >= 0x0e34 && c <= 0x0e3a) ||
    (c >= 0x0e47 && c <= 0x0e4e) || (c >= 0x200b && c <= 0x200f) || (c >= 0xfe00 && c <= 0xfe0f);

  /** Estimated width of a text, fsm-cli's (`estimate_width`): 6.6 px a UTF-16 unit, two for a wide character, none for a mark. */
  function estimateWidth(text) {
    let units = 0;
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      units += isWide(c) ? 2 : isMark(c) ? 0 : 1;
    }
    return units * 6.6;
  }
  const NAMED = new Set(['state', 'choice', 'junction', 'fork', 'join', 'final', 'terminate', 'comment']);
  /** The names in use in the machine, but those of `except` (an element or region). */
  function usedNames(except) {
    const names = new Set();
    const regions = (list) => {
      if (list.length > 1) for (const r of list) if (r !== except && r.name) names.add(r.name);
    };
    for (const v of model.vertices) {
      if (v !== except && NAMED.has(v.type) && v.name) names.add(v.name);
      regions(v.regions || []);
    }
    return names;
  }
  /**
   * The check of a name field for `e` (an element, a region or a point): no spaces, '.' or '*', unique.
   * An empty name gives the element a generated one (the top state, whose name is the machine's, needs a name).
   */
  function nameCheck(e) {
    return (val) => {
      const n = String(val).trim();
      if (/[.*\s]/.test(n)) return { ok: false, error: "A name can't contain spaces, '.' or '*'." };
      if (!n) return e === topState() ? { ok: false, error: 'The state machine needs a name.' } : { ok: true, value: '' };
      if (n === shown(e.name)) return { ok: true, value: n };
      if (e.type === 'entryPoint' || e.type === 'exitPoint') {
        const mates = model.vertices.filter((p) => p !== e && (p.type === 'entryPoint' || p.type === 'exitPoint') && p.parent === e.parent);
        const reserved = n === 'initial' || n === 'history' || n === 'deepHistory';
        if (mates.some((p) => p.name === n) || reserved) return { ok: false, error: `'${n}' can't name this point: ${reserved ? 'it names initial and history pseudostates' : 'another point of its state has it'}.` };
        return { ok: true, value: n };
      }
      if (usedNames(e).has(n)) return { ok: false, error: `'${n}' is already used in this state machine: names are unique.` };
      return { ok: true, value: n };
    };
  }

  // ---------------------------------------------------------------- labels
  function transitionLabel(t) {
    const trig = (t.triggers || []).join(', ');
    if (model.kind === 'protocol') {
      let s = '';
      if (t.precondition) s += `[${t.precondition}] `;
      s += trig;
      if (t.postcondition) s += ` / [${t.postcondition}]`;
      return s.trim();
    }
    let s = trig;
    if (t.guard) s += ` [${t.guard}]`;
    if (t.action) s += ` / ${t.action}`;
    return s.trim();
  }

  /** The label as stacked lines: events, then [guard], then / action (protocol machines: [pre], event, / [post]), each with the item it shows. */
  function transitionLabelItems(t) {
    const trig = (t.triggers || []).join(', ');
    const items = model.kind === 'protocol'
      ? [['precondition', t.precondition ? `[${t.precondition}]` : ''], ['triggers', trig], ['postcondition', t.postcondition ? `/ [${t.postcondition}]` : '']]
      : [['triggers', trig], ['guard', t.guard ? `[${t.guard}]` : ''], ['action', t.action ? `/ ${t.action}` : '']];
    return items.filter(([, text]) => text).map(([key, text]) => ({ key, text }));
  }
  const transitionLabelLines = (t) => transitionLabelItems(t).map((l) => l.text);

  const LABEL_LINE_HEIGHT = 13;

  /** Parses "t1, t2 [guard] / action" (or "[pre] t / [post]" for protocol machines). */
  /** May transitions leaving `source` use the [else] guard? */
  /** Are the transitions leaving `source` branches, which may have [else]: of a choice, a junction, an exit point or an exit reference? */
  const allowsElse = (source) =>
    !!source && (source.type === 'choice' || source.type === 'junction' || source.type === 'exitPoint' || (source.type === 'connectionPointRef' && source.pointKind === 'exit'));

  // ---------------------------------------------------------------- grammar
  /**
   * The text grammar's checks are fsm-editor-common's, which runs in the extension host: each check is a request,
   * answered with the normalized text or the message (`checkText` of its interface).
   */
  const grammar = { next: 0, waiting: new Map() };
  function checkText(kind, text, allowElse = false) {
    const requestId = ++grammar.next;
    return new Promise((resolve) => {
      grammar.waiting.set(requestId, resolve);
      vscode.postMessage({ type: 'checkText', requestId, kind, text: String(text ?? ''), allowElse });
    });
  }

  /**
   * Checks "t1, after(2s) [guard] / action" (or "[pre] t / [post]" for protocol machines) for transition `t`: the
   * message when any part breaks the grammar, else `apply`, which sets the parts on a transition.
   */
  async function labelChange(t, text) {
    if (model.kind === 'protocol') {
      const m = /^\s*(?:\[([^\]]*)\])?([^/]*?)\s*(?:\/\s*\[([^\]]*)\])?\s*$/.exec(text);
      if (!m) return { error: 'Write the label as [precondition] event / [postcondition].' };
      const branch = allowsElse(V.get(t.source));
      const [pre, trig, post] = await Promise.all([checkText(branch ? 'guard' : 'condition', m[1], branch), checkText('triggers', m[2]), checkText('condition', m[3])]);
      if (!pre.ok) return { error: `Precondition: ${pre.error}` };
      if (!trig.ok) return { error: `Trigger: ${trig.error}` };
      if (!post.ok) return { error: `Postcondition: ${post.error}` };
      const s = V.get(t.source);
      if (isStart(s) && (pre.value || trig.value.length || post.value)) return { error: startOnly(s) };
      if (trig.value.length && !takesTriggers(s, V.get(t.target))) return { error: NO_TRIGGERS };
      if (pre.value && !takesGuard(s, V.get(t.target))) return { error: noGuard() };
      if (pre.value === 'else' && elseTaken(s, t)) return { error: elseTakenMessage(s) };
      return {
        apply: (x) => {
          x.precondition = pre.value;
          x.triggers = trig.value;
          x.postcondition = post.value;
        },
      };
    }
    const slash = indexOutsideBrackets(text, '/');
    const head = slash >= 0 ? text.slice(0, slash) : text;
    const g = /\[([^\]]*)\]\s*$/.exec(head);
    const [trig, guard, action] = await Promise.all([
      checkText('triggers', g ? head.slice(0, g.index) : head),
      checkText('guard', g ? g[1] : '', allowsElse(V.get(t.source))),
      checkText('actions', slash >= 0 ? text.slice(slash + 1) : ''),
    ]);
    if (!trig.ok) return { error: `Trigger: ${trig.error}` };
    if (!guard.ok) return { error: `Guard: ${guard.error}` };
    if (!action.ok) return { error: `Action: ${action.error}` };
    const s = V.get(t.source);
    if (isStart(s) && (trig.value.length || guard.value)) return { error: startOnly(s) };
    if (trig.value.length && !takesTriggers(s, V.get(t.target))) return { error: NO_TRIGGERS };
    if (guard.value && !takesGuard(s, V.get(t.target))) return { error: noGuard() };
    if (guard.value === 'else' && elseTaken(s, t)) return { error: elseTakenMessage(s) };
    return {
      apply: (x) => {
        x.triggers = trig.value;
        x.guard = guard.value;
        x.action = action.value;
      },
    };
  }
  function indexOutsideBrackets(s, ch) {
    let d = 0;
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '[') d++;
      else if (s[i] === ']') d = Math.max(0, d - 1);
      else if (s[i] === ch && d === 0) return i;
    }
    return -1;
  }

  /** The lines of a state's internal activities compartment, with the color each is drawn in. */
  function activityItems(v) {
    const out = [];
    const add = (text, key) => out.push({ text, color: itemColor(v, key) });
    if (v.entry) add(`entry / ${v.entry}`, 'entry');
    if (v.exit) add(`exit / ${v.exit}`, 'exit');
    if (v.doActivity) add(`do / ${v.doActivity}`, 'doActivity');
    for (const d of v.deferrable || []) add(`${d} / defer`, 'deferrable');
    for (const t of model.transitions) {
      if (t.kind === 'internal' && t.source === v.id && t.target === v.id) {
        out.push({ text: transitionLabel(t) || '(internal)', color: colorOf(t.color) || colorOf(v.color) });
      }
    }
    return out;
  }
  const activityLines = (v) => activityItems(v).map((l) => l.text);

  // ---------------------------------------------------------------- colors
  /** Colors offered by the properties panel, readable on light and dark backgrounds. */
  const PALETTE = [
    '#e5484d', '#f76b15', '#d4a20b', '#30a46c', '#12a594', '#0090ff',
    '#3e63dd', '#8e4ec6', '#d6409f', '#a18072', '#8b8d98', '#5b5bd6',
  ];
  const isColor = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/.test(c);
  const colorOf = (c) => (isColor(c) ? c : null);
  /** Color of one item of a state or transition: its own, else the element's. */
  const itemColor = (e, key) => colorOf(e.itemColors && e.itemColors[key]) || colorOf(e.color);
  /** Background color of a composite state's regions (not inherited from the state's own color). */
  const backgroundOf = (v) => colorOf(v.itemColors && v.itemColors.background);
  /** Fill of a state in the SVG export (`.shape` in EXPORT_CSS). */
  const EXPORT_FILL = '#fdfdfd';
  /** Fill of a colored shape: a light tint of its color over the shape background. */
  function tint(c, exporting) {
    if (!exporting) return `color-mix(in srgb, ${c} 16%, var(--fsm-state))`;
    const mix = (i) => Math.round(parseInt(c.slice(i, i + 2), 16) * 0.16 + 0xfd * 0.84).toString(16).padStart(2, '0');
    return `#${mix(1)}${mix(3)}${mix(5)}`;
  }
  const styleAttr = (...decls) => {
    const d = decls.filter(Boolean).join(';');
    return d ? ` style="${d}"` : '';
  };

  // ---------------------------------------------------------------- geometry
  const center = (v) => ({ x: v.x + v.w / 2, y: v.y + v.h / 2 });
  const snap = (n) => Math.round(n / GRID) * GRID;
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const inRect = (r, p) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

  /** The internal activities as drawn: each line wrapped to the width of the state. */
  function activityRows(v) {
    return activityItems(v).flatMap((l) => commentLines(l.text, v.w - 16).map((text) => ({ text, color: l.color })));
  }

  /** A protocol state's invariant is shown under its name, in square brackets (UML 14.4.4.1); another state's below it, in braces. */
  const invariantInside = (v) => !!v.invariant && model.kind === 'protocol';

  function headerHeight(v) {
    let h = NAME_H + (v.stereotype ? 12 : 0) + (invariantInside(v) ? 12 : 0);
    const n = activityRows(v).length;
    if (n) h += n * LINE_H + 6;
    return h;
  }

  /**
   * Extents of a state's regions along its region layout, out of `total`: their own sizes, the last one
   * taking the rest, or equal parts when some size is missing or they leave nothing for the last one.
   */
  function regionSizes(regs, total) {
    const own = regs.slice(0, -1).map((r) => r.size);
    const sum = own.reduce((a, b) => a + (b || 0), 0);
    if (own.every((n) => typeof n === 'number' && n > 0) && sum < total) return [...own, total - sum];
    return regs.map(() => total / regs.length);
  }

  function regionRects(v) {
    const regs = v.regions || [];
    if (!regs.length) return [];
    const top = v.y + Math.min(headerHeight(v), v.h - 20);
    const bh = v.y + v.h - top;
    const horizontal = v.regionLayout === 'horizontal';
    const sizes = regionSizes(regs, horizontal ? v.w : bh);
    let at = horizontal ? v.x : top;
    return regs.map((r, i) => {
      const rect = horizontal
        ? { id: r.id, name: r.name, x: at, y: top, w: sizes[i], h: bh }
        : { id: r.id, name: r.name, x: v.x, y: at, w: v.w, h: sizes[i] };
      at += sizes[i];
      return rect;
    });
  }

  /** Deepest region under `p`, ignoring the states in `exclude`. */
  function regionAt(p, exclude) {
    const states = model.vertices
      .filter((v) => v.type === 'state' && (v.regions || []).length && !exclude.has(v.id))
      .sort((a, b) => depth(b) - depth(a));
    for (const s of states) {
      for (const r of regionRects(s)) if (inRect(r, p)) return r;
    }
    return null;
  }

  /** Deepest region that holds the whole box `b`, ignoring the states in `exclude`. */
  function regionHolding(b, exclude) {
    const states = model.vertices
      .filter((v) => v.type === 'state' && (v.regions || []).length && !exclude.has(v.id))
      .sort((a, b2) => depth(b2) - depth(a));
    for (const s of states) {
      for (const r of regionRects(s)) {
        if (b.x >= r.x - 1e-6 && b.y >= r.y - 1e-6 && b.x + b.w <= r.x + r.w + 1e-6 && b.y + b.h <= r.y + r.h + 1e-6) return r;
      }
    }
    return null;
  }

  /** Whether region `id` is region `outer` or lies inside it, at any depth. */
  function regionWithin(id, outer) {
    if (id === outer) return true;
    // Each state once: a region id used twice (a file edited by hand) can make a state its own ancestor.
    const seen = new Set();
    for (let o = regionOwner.get(id); o && !seen.has(o); o = regionOwner.get(o.parent)) {
      seen.add(o);
      if (o.parent === outer) return true;
    }
    return false;
  }

  function stateAt(p, exclude) {
    const states = model.vertices
      .filter((v) => v.type === 'state' && !exclude.has(v.id) && inRect({ x: v.x - 6, y: v.y - 6, w: v.w + 12, h: v.h + 12 }, p))
      .sort((a, b) => depth(b) - depth(a));
    return states[0] || null;
  }

  function borderPoint(s, p) {
    const x = clamp(p.x, s.x, s.x + s.w);
    const y = clamp(p.y, s.y, s.y + s.h);
    const d = [Math.abs(x - s.x), Math.abs(s.x + s.w - x), Math.abs(y - s.y), Math.abs(s.y + s.h - y)];
    const m = Math.min(...d);
    if (m === d[0]) return { x: s.x, y };
    if (m === d[1]) return { x: s.x + s.w, y };
    if (m === d[2]) return { x, y: s.y };
    return { x, y: s.y + s.h };
  }

  function snapToBorder(cp, s, p) {
    const b = borderPoint(s, p);
    cp.x = b.x - cp.w / 2;
    cp.y = b.y - cp.h / 2;
  }

  function shapeKind(v) {
    switch (v.type) {
      case 'state':
      case 'comment':
      case 'fork':
      case 'join':
        return 'rect';
      case 'choice':
        return 'diamond';
      default:
        return 'circle';
    }
  }

  /** Point where the ray from the center of `v` towards `p` leaves its outline. */
  function clip(v, p) {
    const c = center(v);
    const dx = p.x - c.x;
    const dy = p.y - c.y;
    if (!dx && !dy) return c;
    const k = shapeKind(v);
    if (k === 'circle') {
      const d = Math.hypot(dx, dy);
      const r = Math.min(v.w, v.h) / 2;
      return { x: c.x + (dx / d) * r, y: c.y + (dy / d) * r };
    }
    if (k === 'diamond') {
      const t = 1 / (Math.abs(dx) / (v.w / 2) + Math.abs(dy) / (v.h / 2));
      return { x: c.x + dx * t, y: c.y + dy * t };
    }
    const tx = dx ? v.w / 2 / Math.abs(dx) : Infinity;
    const ty = dy ? v.h / 2 / Math.abs(dy) : Infinity;
    const t = Math.min(tx, ty);
    return { x: c.x + dx * t, y: c.y + dy * t };
  }

  /**
   * An external or local self-transition of a state: a loop with three right angles over one of its corners, but a
   * composite state's local one, drawn inside it (insideRoute).
   */
  function isLoop(t) {
    if (t.source !== t.target || t.kind === 'internal') return false;
    const s = V.get(t.source);
    return !!s && s.type === 'state' && !(t.kind === 'local' && (s.regions || []).length > 0);
  }

  /**
   * A transition drawn inside a state along its border, as UML's figure of local transitions draws them (14.2.4.9):
   * a composite state's local transition to itself, from one of its entry points to the state itself, or a local one
   * from the state to one of its exit points; null for other transitions. Its bend points are its corners; without
   * any, it goes in from the border (or the point), along it, and back out: along the bottom edge for the state to
   * itself, towards the middle of the point's edge for a point.
   */
  function insideRoute(t, s, g) {
    const local = t.kind === 'local';
    const selfLocal = s === g && local && s.type === 'state' && (s.regions || []).length > 0;
    const fromPoint = s.type === 'entryPoint' && isCP(s) && s.parent === g.id;
    const toPoint = local && g.type === 'exitPoint' && isCP(g) && g.parent === s.id;
    if (!selfLocal && !fromPoint && !toPoint) return null;
    const st = fromPoint ? g : s;
    const pts = (t.points || []).map((p) => ({ x: p.x, y: p.y }));
    if (pts.length) {
      const start = fromPoint ? clip(s, pts[0]) : borderPoint(st, pts[0]);
      const end = toPoint ? clip(g, pts[pts.length - 1]) : borderPoint(st, pts[pts.length - 1]);
      return [start, ...pts, end];
    }
    const depth = Math.min(24, st.h / 3, st.w / 3);
    const p = fromPoint ? s : toPoint ? g : null;
    if (!p) {
      const y = st.y + st.h;
      const a = st.x + st.w * 0.3;
      const b = st.x + st.w * 0.55;
      return [{ x: a, y }, { x: a, y: y - depth }, { x: b, y: y - depth }, { x: b, y }];
    }
    // The point's edge, the way into the state from it, and the way along it, towards the edge's middle.
    const on = borderPoint(st, center(p));
    const vertical = on.x === st.x || on.x === st.x + st.w;
    const nx = vertical ? (on.x === st.x ? 1 : -1) : 0;
    const ny = vertical ? 0 : on.y === st.y ? 1 : -1;
    const middle = center(st);
    const length = Math.min(48, (vertical ? st.h : st.w) / 3);
    const ux = vertical ? 0 : middle.x >= on.x ? length : -length;
    const uy = vertical ? (middle.y >= on.y ? length : -length) : 0;
    const inner = { x: on.x + nx * depth, y: on.y + ny * depth };
    const along = { x: inner.x + ux, y: inner.y + uy };
    const back = { x: on.x + ux, y: on.y + uy };
    return fromPoint ? [clip(p, inner), inner, along, back] : [back, along, inner, clip(p, inner)];
  }

  /** Smallest distance between a state and the far corner of its self-transition loop, and between its ends and that corner of the state. */
  const LOOP_MIN_GAP = 10;

  /** Whether a loop starts on the state's top or bottom edge: clockwise over its top-right or bottom-left corner. */
  const startsOnTopOrBottom = (f) => f.right !== f.below;

  /**
   * A state's self-transition loop: the state's corner it goes over (`right`, `below`), its far
   * corner (`cx`, `cy`), and where it meets the state's top or bottom edge (`hx`) and its side (`vy`).
   * Its bend points are its three corners, or only its far corner, or none for the default loop
   * over the top-right corner. The far corner's quadrant around the state's center picks the
   * state's corner.
   */
  function loopFrame(t, s) {
    const pts = t.points || [];
    const gap = Math.max(18, Math.min(30, s.w / 3));
    const far = pts.length === 1 || pts.length === 3 ? pts[(pts.length - 1) / 2] : { x: s.x + s.w + gap, y: s.y - gap };
    const right = far.x >= s.x + s.w / 2;
    const below = far.y > s.y + s.h / 2;
    const f = {
      right,
      below,
      cx: far.x,
      cy: far.y,
      hx: right ? s.x + s.w * 0.72 : s.x + s.w * 0.28,
      vy: below ? s.y + s.h - Math.min(s.h * 0.3, 22) : s.y + Math.min(s.h * 0.3, 22),
    };
    if (pts.length === 3) {
      const [h, v] = startsOnTopOrBottom(f) ? [pts[0], pts[2]] : [pts[2], pts[0]];
      f.hx = h.x;
      f.vy = v.y;
    }
    return clampLoop(f, s);
  }

  /** Keeps a loop's far corner outside the state, and its ends on the state's edges away from the corner it goes over. */
  function clampLoop(f, s) {
    return {
      right: f.right,
      below: f.below,
      cx: f.right ? Math.max(f.cx, s.x + s.w + LOOP_MIN_GAP) : Math.min(f.cx, s.x - LOOP_MIN_GAP),
      cy: f.below ? Math.max(f.cy, s.y + s.h + LOOP_MIN_GAP) : Math.min(f.cy, s.y - LOOP_MIN_GAP),
      hx: f.right ? clamp(f.hx, s.x, s.x + s.w - LOOP_MIN_GAP) : clamp(f.hx, s.x + LOOP_MIN_GAP, s.x + s.w),
      vy: f.below ? clamp(f.vy, s.y, s.y + s.h - LOOP_MIN_GAP) : clamp(f.vy, s.y + LOOP_MIN_GAP, s.y + s.h),
    };
  }

  /** A loop's three corners, in the order it is drawn. */
  function loopCorners(f) {
    const h = { x: f.hx, y: f.cy };
    const far = { x: f.cx, y: f.cy };
    const v = { x: f.cx, y: f.vy };
    return startsOnTopOrBottom(f) ? [h, far, v] : [v, far, h];
  }

  /** Points of a state's self-transition loop, clockwise around the state's corner. */
  function loopRoute(t, s) {
    const f = loopFrame(t, s);
    const onTopOrBottom = { x: f.hx, y: f.below ? s.y + s.h : s.y };
    const onSide = { x: f.right ? s.x + s.w : s.x, y: f.vy };
    return startsOnTopOrBottom(f) ? [onTopOrBottom, ...loopCorners(f), onSide] : [onSide, ...loopCorners(f), onTopOrBottom];
  }

  /**
   * Drags corner `index` (in drawing order) of a state's self-transition loop to `q`. The far
   * corner resizes the loop and moves it to the state's corner in its quadrant; each other corner
   * moves its leg and slides the leg's end along the state's edge. The loop then keeps its three
   * corners as bend points.
   */
  function moveLoopCorner(t, s, index, q) {
    const f = loopFrame(t, s);
    if (index === 1) {
      const right = q.x >= s.x + s.w / 2;
      const below = q.y > s.y + s.h / 2;
      // Moved to another corner of the state, the loop is mirrored.
      if (right !== f.right) f.hx = 2 * s.x + s.w - f.hx;
      if (below !== f.below) f.vy = 2 * s.y + s.h - f.vy;
      Object.assign(f, { right, below, cx: q.x, cy: q.y });
    } else if ((index === 0) === startsOnTopOrBottom(f)) {
      f.hx = q.x;
      f.cy = q.y;
    } else {
      f.cx = q.x;
      f.vy = q.y;
    }
    t.points = loopCorners(clampLoop(f, s));
  }

  /** A transition whose target doesn't exist (a reference that names nothing): drawn as a short arrow ending in a marker. */
  const isDangling = (t) => V.has(t.source) && !V.has(t.target) && t.kind !== 'internal';
  function route(t) {
    const s = V.get(t.source);
    const g = V.get(t.target);
    if (s && !g && t.kind !== 'internal') {
      const pts = (t.points || []).map((p) => ({ x: p.x, y: p.y }));
      const end = pts.length ? pts.pop() : { x: s.x + s.w + 46, y: s.y + s.h / 2 };
      return [clip(s, pts[0] || end), ...pts, end];
    }
    if (!s || !g) return null;
    const inside = insideRoute(t, s, g);
    if (inside) return inside;
    if (isLoop(t)) return loopRoute(t, s);
    const pts = (t.points || []).map((p) => ({ x: p.x, y: p.y }));
    if (s === g && !pts.length) {
      // Other self transitions: a loop over the top-right corner.
      const gap = Math.max(18, Math.min(30, s.w / 3));
      const a = { x: s.x + s.w * 0.72, y: s.y - gap };
      const b = { x: s.x + s.w + gap, y: s.y - gap };
      const c = { x: s.x + s.w + gap, y: s.y + Math.min(s.h * 0.3, 22) };
      const start = s.type === 'state' ? { x: a.x, y: s.y } : clip(s, a);
      const end = s.type === 'state' ? { x: s.x + s.w, y: c.y } : clip(s, c);
      return [start, a, b, c, end];
    }
    let start;
    let end;
    if (isInside(g, s.id)) {
      start = borderPoint(s, pts[0] || center(g));
      end = clip(g, pts.length ? pts[pts.length - 1] : start);
      // UML 14.2.4.9: an external transition leaves its source's border before coming back inside; a local one
      // starts on the border, inside.
      if (t.kind !== 'local') {
        const hook = outwardHook(s, start, pts[0] || end);
        return [start, ...hook, ...pts, pts.length ? end : clip(g, hook[1])];
      }
    } else if (isInside(s, g.id)) {
      end = borderPoint(g, pts.length ? pts[pts.length - 1] : center(s));
      start = clip(s, pts[0] || end);
    } else {
      start = clip(s, pts[0] || center(g));
      end = clip(g, pts.length ? pts[pts.length - 1] : center(s));
    }
    return [start, ...pts, end];
  }

  /** How far an external transition into its source's inside goes out of the border, and along it. */
  const HOOK = 16;

  /**
   * The two corners of an external transition from a composite state `s` to what it contains: out of the border
   * at `start`, then along it towards `next` (the next point inside), from where it goes back in.
   */
  function outwardHook(s, start, next) {
    const vertical = start.x === s.x || start.x === s.x + s.w;
    const out = vertical ? { x: start.x === s.x ? -1 : 1, y: 0 } : { x: 0, y: start.y === s.y ? -1 : 1 };
    const along = vertical ? { x: 0, y: next.y >= start.y ? 1 : -1 } : { x: next.x >= start.x ? 1 : -1, y: 0 };
    const a = { x: start.x + out.x * HOOK, y: start.y + out.y * HOOK };
    return [a, { x: a.x + along.x * HOOK, y: a.y + along.y * HOOK }];
  }

  /** The number of points `route` adds after its start that aren't bend points of `t` (an outward hook's corners). */
  function hookLength(t) {
    const s = V.get(t.source);
    const g = V.get(t.target);
    return s && g && s !== g && t.kind !== 'local' && t.kind !== 'internal' && isInside(g, s.id) ? 2 : 0;
  }

  function polylineMid(pts) {
    let total = 0;
    for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    let half = total / 2;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len >= half && len > 0) {
        const k = half / len;
        return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, dx: b.x - a.x, dy: b.y - a.y };
      }
      half -= len;
    }
    return { x: pts[0].x, y: pts[0].y, dx: 1, dy: 0 };
  }

  /** Label position and alignment: beside the middle of the line, above it or to its left. */
  function labelPos(t, pts) {
    const m = polylineMid(pts);
    const off = t.labelOffset || { x: 0, y: 0 };
    const len = Math.hypot(m.dx, m.dy) || 1;
    let nx = -m.dy / len;
    let ny = m.dx / len;
    if (ny > 0.2 || (Math.abs(ny) <= 0.2 && nx > 0)) {
      nx = -nx;
      ny = -ny;
    }
    const anchor = nx < -0.5 ? 'end' : nx > 0.5 ? 'start' : 'middle';
    return { x: m.x + nx * 6 + off.x, y: m.y + ny * 6 + off.y + (ny < -0.5 ? -2 : 4), anchor, up: ny < -0.5 };
  }

  function distToSegment(p, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    const t = l2 ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / l2, 0, 1) : 0;
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  }

  // ---------------------------------------------------------------- rendering
  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  }
  const n1 = (n) => Math.round(n * 10) / 10;

  function issueClass(id) {
    const list = issuesById.get(id);
    if (!list) return '';
    if (list.some((i) => i.severity === 'error')) return 'has-error';
    if (list.some((i) => i.severity === 'warning')) return 'has-warning';
    return '';
  }

  /**
   * Classes of the Trace Player's highlight: active state, taken transition or pseudostate on their way, current
   * element, and the color of the (first) instance it is highlighted for when the machine has several.
   */
  function traceClasses(id) {
    if (!trace) return [];
    const out = [];
    const active = trace.active.get(id);
    const taken = trace.taken.get(id);
    if (active) out.push('trace-active');
    if (taken) out.push('trace-taken');
    if (trace.current.has(id)) out.push('trace-current');
    const color = (active || taken || [-1])[0];
    if (color >= 0) out.push(`trace-c${color % TRACE_COLORS}`);
    return out;
  }

  /** A dot per instance in the color of each, above the top right corner of a state active in several instances. */
  function traceDots(v) {
    const colors = trace && trace.active.get(v.id);
    if (!colors || colors.length < 2) return '';
    return colors.map((c, i) => `<circle class="trace-dot trace-c${c % TRACE_COLORS}" cx="${n1(v.x + v.w - 6 - (colors.length - 1 - i) * 11)}" cy="${n1(v.y - 7)}" r="4"/>`).join('');
  }

  function textLine(x, y, cls, text, anchor = 'middle', color = null) {
    return `<text class="${cls}" x="${n1(x)}" y="${n1(y)}" text-anchor="${anchor}"${styleAttr(color && `fill:${color}`)}>${esc(text)}</text>`;
  }

  let measureCtx;
  /** Width of comment text, in the font of `.v-comment text`. */
  function commentTextWidth(text) {
    if (!measureCtx) {
      measureCtx = document.createElement('canvas').getContext('2d');
      measureCtx.font = '11px -apple-system,"Segoe UI",Helvetica,Arial,sans-serif';
    }
    return measureCtx.measureText(text).width;
  }

  /** Splits a comment's text into the lines drawn in its box, wrapping at spaces (or inside words too long for a line). */
  function commentLines(text, width) {
    const lines = [];
    for (const para of text.split('\n')) {
      let line = '';
      for (const word of para.replace(/\r$/, '').split(' ')) {
        const candidate = line ? `${line} ${word}` : word;
        if (!line || commentTextWidth(candidate) <= width) {
          line = candidate;
        } else {
          lines.push(line);
          line = word;
        }
        while (line.length > 1 && commentTextWidth(line) > width) {
          let k = line.length - 1;
          while (k > 1 && commentTextWidth(line.slice(0, k)) > width) k--;
          lines.push(line.slice(0, k));
          line = line.slice(k);
        }
      }
      lines.push(line);
    }
    return lines;
  }

  function renderVertex(v, exporting) {
    const cls = ['vertex', `v-${v.type}`];
    if (!exporting) {
      if (selection.has(v.id)) cls.push('selected');
      const ic = issueClass(v.id);
      if (ic) cls.push(ic);
      if (drag && drag.dropState === v.id) cls.push('drop-target');
      cls.push(...traceClasses(v.id));
      if (diff && diff.marks[v.id]) cls.push(`diff-${diff.marks[v.id]}`);
    }
    let s = `<g class="${cls.join(' ')}" data-id="${esc(v.id)}">`;
    const { x, y, w, h } = v;
    const cx = x + w / 2;
    const cy = y + h / 2;
    const r = Math.min(w, h) / 2;
    // The element's color (an initial or history pseudostate's is its transition's); selection and problem
    // highlights keep their own outline.
    const pseudo = v.type === 'initial' || v.type === 'shallowHistory' || v.type === 'deepHistory';
    const c = colorOf(pseudo ? model.transitions.find((t) => t.source === v.id)?.color : v.color);
    const oc = c && cls.length === 2 ? c : null;
    const shapeSt = styleAttr(c && `fill:${tint(c, exporting)}`, oc && `stroke:${oc}`);
    const fillSt = styleAttr(oc && `fill:${oc}`);
    const strokeSt = (width) => styleAttr(oc && `stroke:${oc}`, width && `stroke-width:${width}`);
    const sepSt = styleAttr(c && `stroke:${c}`);
    switch (v.type) {
      case 'state': {
        const lines = activityRows(v);
        const regions = regionRects(v);
        let st = shapeSt;
        if (regions.length) {
          // Composite state: its color tints the header, its background color the regions.
          const base = exporting ? EXPORT_FILL : 'var(--fsm-state)';
          const bg = backgroundOf(v);
          const head = c ? tint(c, exporting) : base;
          const body = bg ? tint(bg, exporting) : base;
          if (head !== body) {
            const id = `fsm-fill-${++fillSeq}`;
            const at = Math.round(((regions[0].y - y) / h) * 10000) / 10000;
            s += `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">`
              + `<stop offset="${at}" style="stop-color:${head}"/><stop offset="${at}" style="stop-color:${body}"/></linearGradient></defs>`;
            st = styleAttr(`fill:url(#${id})`, oc && `stroke:${oc}`);
          }
        }
        s += `<rect class="shape" x="${x}" y="${y}" width="${w}" height="${h}" rx="10"${st}/>`;
        // UML 14.4.4.1: the keyword «protocol» next to a protocol state machine's name, its top state's.
        const title = shown(v.name) + (v.submachine ? ` : ${machineLabel(v.submachine)}` : isTop(v) && model.kind === 'protocol' ? ' «protocol»' : '');
        const centered = !regions.length && !lines.length;
        const inv = invariantInside(v);
        const invText = inv ? `[${v.invariant}]` : '';
        // Centered, the name (and its stereotype) move up to make room for the invariant under it.
        const up = centered && inv ? 6 : 0;
        let ty = y + 16;
        if (v.stereotype) {
          s += textLine(cx, y + (centered ? h / 2 - 4 - up : 13), 'stereo', `«${v.stereotype}»`, 'middle', c);
          ty += 12;
        }
        if (centered) {
          const ny = y + h / 2 + (v.stereotype ? 10 : 4) - up;
          s += textLine(cx, ny, 'name', title, 'middle', c);
          if (inv) s += textLine(cx, ny + 12, 'invariant', invText, 'middle', itemColor(v, 'invariant'));
        } else {
          s += textLine(cx, ty, 'name', title, 'middle', c);
          if (inv) s += textLine(cx, ty + 12, 'invariant', invText, 'middle', itemColor(v, 'invariant'));
          let ly = y + NAME_H + (v.stereotype ? 12 : 0) + (inv ? 12 : 0);
          if (lines.length) {
            s += `<line class="sep" x1="${x}" y1="${ly}" x2="${x + w}" y2="${ly}"${sepSt}/>`;
            for (const l of lines) {
              ly += LINE_H;
              s += textLine(x + 8, ly, 'activity', l.text, 'start', l.color);
            }
          }
        }
        if (regions.length) {
          const top = regions[0].y;
          s += `<line class="sep" x1="${x}" y1="${n1(top)}" x2="${x + w}" y2="${n1(top)}"${sepSt}/>`;
          regions.forEach((rr, i) => {
            if (i > 0) {
              s += v.regionLayout === 'horizontal'
                ? `<line class="sep dashed" x1="${n1(rr.x)}" y1="${n1(rr.y)}" x2="${n1(rr.x)}" y2="${n1(rr.y + rr.h)}"${sepSt}/>`
                : `<line class="sep dashed" x1="${n1(rr.x)}" y1="${n1(rr.y)}" x2="${n1(rr.x + rr.w)}" y2="${n1(rr.y)}"${sepSt}/>`;
            }
            if (shown(rr.name) && regions.length > 1) s += textLine(rr.x + 6, rr.y + 12, 'region-name', rr.name, 'start', c);
            if (!exporting && drag && drag.dropRegion === rr.id) {
              s += `<rect class="drop-region" x="${n1(rr.x)}" y="${n1(rr.y)}" width="${n1(rr.w)}" height="${n1(rr.h)}"/>`;
            }
          });
        }
        if (v.submachine) {
          const gx = x + w - 26;
          const gy = y + h - 14;
          const glyphSt = styleAttr(c && `stroke:${c}`, 'stroke-width:1.2');
          s += `<rect class="stroke" x="${gx}" y="${gy}" width="8" height="6" rx="2"${glyphSt}/>`;
          s += `<rect class="stroke" x="${gx + 13}" y="${gy}" width="8" height="6" rx="2"${glyphSt}/>`;
          s += `<line class="stroke" x1="${gx + 8}" y1="${gy + 3}" x2="${gx + 13}" y2="${gy + 3}"${glyphSt}/>`;
        }
        if (v.invariant && !inv) s += textLine(x + 4, y + h + 14, 'invariant', `{${v.invariant}}`, 'start', itemColor(v, 'invariant'));
        break;
      }
      case 'final':
        s += `<circle class="shape" cx="${cx}" cy="${cy}" r="${r}"${shapeSt}/><circle class="fill" cx="${cx}" cy="${cy}" r="${Math.max(2, r - 5)}"${fillSt}/>`;
        break;
      case 'initial':
      case 'junction':
        s += `<circle class="fill" cx="${cx}" cy="${cy}" r="${r}"${fillSt}/>`;
        break;
      case 'shallowHistory':
      case 'deepHistory':
        s += `<circle class="shape" cx="${cx}" cy="${cy}" r="${r}"${shapeSt}/>`;
        s += textLine(cx, cy + 4, 'glyph', v.type === 'deepHistory' ? 'H*' : 'H', 'middle', c);
        break;
      case 'choice':
        s += `<path class="shape" d="M${cx},${y} L${x + w},${cy} L${cx},${y + h} L${x},${cy} Z"${shapeSt}/>`;
        break;
      case 'fork':
      case 'join':
        s += `<rect class="fill" x="${x}" y="${y}" width="${w}" height="${h}" rx="1"${fillSt}/>`;
        break;
      case 'connectionPointRef':
      case 'entryPoint':
        if (v.type === 'connectionPointRef' && refKind(v) === 'exit') {
          const k = r * 0.62;
          s += `<circle class="shape" cx="${cx}" cy="${cy}" r="${r}"${shapeSt}/>`;
          s += `<path class="stroke" d="M${cx - k},${cy - k} L${cx + k},${cy + k} M${cx + k},${cy - k} L${cx - k},${cy + k}"${strokeSt(1.3)}/>`;
        } else {
          s += `<circle class="shape" cx="${cx}" cy="${cy}" r="${r}"${shapeSt}/>`;
        }
        break;
      case 'exitPoint': {
        const k = r * 0.62;
        s += `<circle class="shape" cx="${cx}" cy="${cy}" r="${r}"${shapeSt}/>`;
        s += `<path class="stroke" d="M${cx - k},${cy - k} L${cx + k},${cy + k} M${cx + k},${cy - k} L${cx - k},${cy + k}"${strokeSt(1.3)}/>`;
        break;
      }
      case 'terminate':
        s += `<rect class="hit" x="${x}" y="${y}" width="${w}" height="${h}"/>`;
        s += `<path class="stroke" d="M${x},${y} L${x + w},${y + h} M${x + w},${y} L${x},${y + h}"${strokeSt(2)}/>`;
        break;
      case 'comment': {
        const f = 12;
        s += `<path class="shape" d="M${x},${y} H${x + w - f} L${x + w},${y + f} V${y + h} H${x} Z"${shapeSt}/>`;
        s += `<path class="stroke" d="M${x + w - f},${y} V${y + f} H${x + w}"${strokeSt(1)}/>`;
        const lines = commentLines(String(v.text ?? ''), w - 16);
        lines.forEach((l, i) => {
          if (16 + i * 14 < h) s += textLine(x + 8, y + 17 + i * 14, '', l, 'start', c);
        });
        break;
      }
    }
    const caption = shown(v.type === 'connectionPointRef' ? pointName(V.get(v.parent), v.ref) || v.ref || '?' : v.name);
    if (caption && v.type !== 'state' && v.type !== 'comment') {
      const below = v.type === 'fork' || v.type === 'join' ? y + h + 13 : y + h + 12;
      s += textLine(cx, below, 'activity', caption, 'middle', c);
    }
    if (!exporting && Math.min(w, h) < 20 && v.type !== 'fork' && v.type !== 'join') {
      s += `<rect class="hit" x="${cx - 11}" y="${cy - 11}" width="22" height="22"/>`;
    } else if (!exporting && (v.type === 'fork' || v.type === 'join') && Math.min(w, h) < 14) {
      s += `<rect class="hit" x="${x - 4}" y="${y - 5}" width="${w + 8}" height="${h + 10}"/>`;
    }
    if (!exporting) s += traceDots(v);
    return s + '</g>';
  }

  function arrowHead(a, b) {
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    const L = 10;
    const W = 0.42;
    const p1 = { x: b.x - L * Math.cos(ang - W), y: b.y - L * Math.sin(ang - W) };
    const p2 = { x: b.x - L * Math.cos(ang + W), y: b.y - L * Math.sin(ang + W) };
    return `M${n1(p1.x)},${n1(p1.y)} L${n1(b.x)},${n1(b.y)} L${n1(p2.x)},${n1(p2.y)}`;
  }

  function renderTransition(t, exporting) {
    if (t.kind === 'internal' && t.source === t.target && V.get(t.source)?.type === 'state') return '';
    const pts = route(t);
    if (!pts) return '';
    const d = 'M' + pts.map((p) => `${n1(p.x)},${n1(p.y)}`).join(' L');
    const cls = ['transition'];
    if (!exporting) {
      if (selection.has(t.id)) cls.push('selected');
      const ic = issueClass(t.id);
      if (ic) cls.push(ic);
      cls.push(...traceClasses(t.id));
      if (diff && diff.marks[t.id]) cls.push(`diff-${diff.marks[t.id]}`);
    }
    let s = `<g class="${cls.join(' ')}" data-id="${esc(t.id)}">`;
    // Selection and problem highlights keep their own line color.
    const oc = cls.length === 1 ? colorOf(t.color) : null;
    const lineSt = styleAttr(oc && `stroke:${oc}`);
    if (!exporting) s += `<path class="hit" d="${d}"/>`;
    s += `<path class="line" d="${d}"${lineSt}/>`;
    if (isDangling(t)) {
      // The target names nothing: a marker instead of an arrow head.
      const e = pts[pts.length - 1];
      s += `<circle class="dangling" cx="${n1(e.x)}" cy="${n1(e.y)}" r="6"/><path class="dangling" d="M${n1(e.x - 3)},${n1(e.y - 3)} L${n1(e.x + 3)},${n1(e.y + 3)} M${n1(e.x + 3)},${n1(e.y - 3)} L${n1(e.x - 3)},${n1(e.y + 3)}"/>`;
    } else s += `<path class="arrow" d="${arrowHead(pts[pts.length - 2], pts[pts.length - 1])}"${lineSt}/>`;
    const lines = transitionLabelItems(t);
    if (lines.length) {
      const lp = labelPos(t, pts);
      const y0 = lp.y - (lp.up ? (lines.length - 1) * LABEL_LINE_HEIGHT : 0);
      const spans = lines.map((l, i) => {
        const lc = itemColor(t, l.key);
        return `<tspan x="${n1(lp.x)}" dy="${i ? LABEL_LINE_HEIGHT : 0}"${styleAttr(lc && `fill:${lc}`)}>${esc(l.text)}</tspan>`;
      }).join('');
      s += `<text class="tlabel" data-label="${esc(t.id)}" x="${n1(lp.x)}" y="${n1(y0)}" text-anchor="${lp.anchor}">${spans}</text>`;
    }
    if (!exporting && selection.has(t.id) && selection.size === 1) {
      const loop = isLoop(t);
      (loop ? loopCorners(loopFrame(t, V.get(t.source))) : t.points || []).forEach((p, i) => {
        s += `<circle class="wp" data-wp="${esc(t.id)}:${i}" cx="${p.x}" cy="${p.y}" r="4.5"/>`;
      });
      // Its ends: dragged onto another element, they reconnect it.
      if (!(drag && drag.kind === 'reconnect' && drag.t === t)) {
        for (const [end, p] of [['source', pts[0]], ['target', pts[pts.length - 1]]]) {
          s += `<circle class="tend" data-end="${esc(t.id)}:${end}" cx="${n1(p.x)}" cy="${n1(p.y)}" r="4.5"/>`;
        }
      }
    }
    return s + '</g>';
  }

  function renderAnchors(v) {
    let s = '';
    for (const a of v.anchors || []) {
      // The top state is around every comment: no line.
      if (isTop(V.get(a))) continue;
      // An internal transition drawn in its state's compartment: the line goes to the state; a region: to its area.
      const t = T.get(a);
      const target = V.get(a) || regionRectOf(a) || (t && t.kind === 'internal' && t.source === t.target && V.get(t.source)?.type === 'state' ? V.get(t.source) : null);
      let p = null;
      if (target) p = center(target);
      else if (T.has(a)) {
        const pts = route(T.get(a));
        if (pts) p = polylineMid(pts);
      }
      if (!p) continue;
      const from = clip(v, p);
      const to = target ? clip(target, from) : p;
      s += `<line class="anchor" x1="${n1(from.x)}" y1="${n1(from.y)}" x2="${n1(to.x)}" y2="${n1(to.y)}"/>`;
    }
    return s;
  }

  const RESIZABLE = new Set(['state', 'comment', 'fork', 'join']);

  function renderOverlay() {
    let s = '';
    // The lines between regions: dragged, they resize the region before them.
    for (const v of model.vertices) {
      const rects = regionRects(v);
      for (let i = 0; i < rects.length - 1; i++) {
        const r = rects[i];
        const handle = `sep:${esc(v.id)}:${i}`;
        s += v.regionLayout === 'horizontal'
          ? `<rect class="region-sep sep-x" data-handle="${handle}" x="${n1(r.x + r.w - 3)}" y="${n1(r.y)}" width="6" height="${n1(r.h)}"/>`
          : `<rect class="region-sep sep-y" data-handle="${handle}" x="${n1(r.x)}" y="${n1(r.y + r.h - 3)}" width="${n1(r.w)}" height="6"/>`;
      }
    }
    const sel = [...selection].map((id) => V.get(id)).filter(Boolean);
    for (const v of sel) {
      s += `<rect class="sel-box" x="${v.x - 4}" y="${v.y - 4}" width="${v.w + 8}" height="${v.h + 8}" rx="3"/>`;
    }
    // The groups of the selected elements: a dotted rectangle around their members.
    for (const g of new Set(sel.map((v) => v.group).filter(Boolean))) {
      const b = unionBox(groupMembers(g));
      if (b) s += `<rect class="group-box" x="${n1(b.x - 10)}" y="${n1(b.y - 10)}" width="${n1(b.w + 20)}" height="${n1(b.h + 20)}" rx="4"/>`;
    }
    if (sel.length === 1 && selection.size === 1) {
      const v = sel[0];
      if (RESIZABLE.has(v.type)) {
        for (const c of ['nw', 'ne', 'sw', 'se']) {
          const hx = c.includes('w') ? v.x - 8 : v.x + v.w - 1;
          const hy = c.includes('n') ? v.y - 8 : v.y + v.h - 1;
          s += `<rect class="handle handle-${c}" data-handle="resize-${c}" x="${hx}" y="${hy}" width="9" height="9" rx="1.5"/>`;
        }
      }
      if (canStartFrom(v)) {
        const hx = v.x + v.w + 18;
        const hy = v.y + v.h / 2;
        s += `<circle class="connect-handle" data-handle="connect" cx="${hx}" cy="${hy}" r="7"><title>Drag to connect</title></circle>`;
        s += `<path class="connect-handle-arrow" d="M${hx - 3},${hy} H${hx + 3} M${hx + 0.5},${hy - 2.5} L${hx + 3},${hy} L${hx + 0.5},${hy + 2.5}"/>`;
      }
    }
    if (drag && drag.kind === 'connect' && drag.cur) {
      const target = drag.hover && V.get(drag.hover);
      const from = clip(drag.source, target ? center(target) : drag.cur);
      const to = target ? clip(target, from) : drag.cur;
      s += `<line class="rubber" x1="${n1(from.x)}" y1="${n1(from.y)}" x2="${n1(to.x)}" y2="${n1(to.y)}"/>`;
    }
    if (drag && drag.kind === 'reconnect') {
      // From the bend point next to the dragged end, or from the element at the other end.
      const t = drag.t;
      const pts = t.points && t.points.length && !isLoop(t) ? t.points : [];
      const target = drag.hover && V.get(drag.hover);
      const toward = target ? center(target) : drag.cur;
      const near = drag.end === 'source' ? pts[0] : pts[pts.length - 1];
      const fixed = V.get(drag.end === 'source' ? t.target : t.source);
      const from = near || (fixed ? clip(fixed, toward) : toward);
      const to = target ? clip(target, from) : drag.cur;
      s += `<line class="rubber" x1="${n1(from.x)}" y1="${n1(from.y)}" x2="${n1(to.x)}" y2="${n1(to.y)}"/>`;
    }
    if (drag && drag.kind === 'band' && drag.cur) {
      const r = normRect(drag.start, drag.cur);
      s += `<rect class="band" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}"/>`;
    }
    return s;
  }

  function normRect(a, b) {
    return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
  }

  function sortedVertices() {
    return model.vertices
      .map((v, i) => ({ v, i, d: depth(v) + (isCP(v) ? 0.5 : 0) }))
      .sort((a, b) => a.d - b.d || a.i - b.i)
      .map((o) => o.v);
  }

  /** Numbers the fill gradients of composite states within one scene. */
  let fillSeq = 0;
  function scene(exporting) {
    fillSeq = 0;
    const parts = [];
    const sorted = sortedVertices();
    for (const v of sorted) parts.push(renderVertex(v, exporting));
    for (const v of sorted) if (v.type === 'comment') parts.push(renderAnchors(v));
    for (const t of model.transitions) parts.push(renderTransition(t, exporting));
    return parts.join('');
  }

  let frame = 0;
  function render() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    if (!model) {
      world.innerHTML = '';
      return;
    }
    reindex();
    indexIssues();
    world.setAttribute('transform', `translate(${n1(view.x)},${n1(view.y)}) scale(${view.zoom})`);
    world.innerHTML = scene(false) + renderOverlay();
    const g = GRID * 2 * view.zoom;
    wrap.style.backgroundSize = `${g}px ${g}px`;
    wrap.style.backgroundPosition = `${view.x % g}px ${view.y % g}px`;
    svg.classList.toggle('tool-armed', !!tool);
    renderToolbarState();
    renderStatus();
  }
  function indexIssues() {
    allIssues = [...issues, ...overlapIssues()];
    issuesById = new Map();
    for (const i of allIssues) {
      const l = issuesById.get(i.id) || [];
      l.push(i);
      issuesById.set(i.id, l);
    }
  }
  function scheduleRender() {
    if (!frame) frame = requestAnimationFrame(render);
  }

  // ---------------------------------------------------------------- persistence
  function commit(opts = {}) {
    // The document can't be read: writing the model shown before would replace the text being fixed.
    if (!parseErrorEl.hidden) return;
    if (readonly) {
      // A read-only diagram (an older version of the file): back to what it shows.
      if (lastText) model = normalize(JSON.parse(lastText));
      reindex();
      resetHeaders();
      render();
      if (opts.props) renderProps();
      toast('This diagram is read-only.');
      return;
    }
    reindex();
    cleanGroups();
    keepHeaders();
    const text = JSON.stringify(model, null, 2) + '\n';
    lastText = text;
    vscode.postMessage({ type: 'edit', text });
    render();
    if (opts.props) renderProps();
  }

  function saveView() {
    vscode.setState({ ...(vscode.getState() || {}), view });
    // The panes of a diff or merge scroll and zoom together.
    if (diff && !viewFromPartner) vscode.postMessage({ type: 'view', view });
  }

  function normalizeColors(e) {
    if (!isColor(e.color)) delete e.color;
    if (e.itemColors && typeof e.itemColors === 'object') {
      for (const k of Object.keys(e.itemColors)) if (!isColor(e.itemColors[k])) delete e.itemColors[k];
      if (!Object.keys(e.itemColors).length) delete e.itemColors;
    } else delete e.itemColors;
  }

  function normalize(m) {
    m.vertices = Array.isArray(m.vertices) ? m.vertices : [];
    m.transitions = Array.isArray(m.transitions) ? m.transitions : [];
    m.kind = m.kind === 'protocol' ? 'protocol' : 'behavioral';
    delete m.extends; // state machine extension (inheritance) is not supported
    for (const v of m.vertices) {
      v.name = v.name ?? '';
      v.regions = v.regions ?? [];
      v.w = Number(v.w) || 40;
      v.h = Number(v.h) || 40;
      v.x = Number(v.x) || 0;
      v.y = Number(v.y) || 0;
      normalizeColors(v);
    }
    for (const t of m.transitions) {
      t.triggers = t.triggers ?? [];
      t.guard = t.guard ?? '';
      t.action = t.action ?? '';
      t.kind = t.kind ?? 'external';
      normalizeColors(t);
    }
    return m;
  }

  window.addEventListener('message', (e) => {
    const msg = e.data;
    if (msg.type === 'checkedText') {
      const resolve = grammar.waiting.get(msg.requestId);
      grammar.waiting.delete(msg.requestId);
      resolve?.(msg.result);
      return;
    }
    if (msg.type === 'panels') {
      panels = msg.panels;
      renderPanels();
    } else if (msg.type === 'update') {
      issues = msg.issues || [];
      submachines = msg.submachines || {};
      machines = msg.machines || [];
      readonly = !!msg.readonly;
      document.body.classList.toggle('readonly', readonly);
      if (msg.error) {
        // Reloaded once readable again, even as the same text: what was changed meanwhile wasn't written.
        lastText = null;
        mergeFallback = !!msg.mergeFallback;
        showParseError(msg.error, msg.problems);
        return;
      }
      parseErrorEl.hidden = true;
      if (msg.text !== lastText) {
        lastText = msg.text;
        try {
          model = normalize(JSON.parse(msg.text));
        } catch (err) {
          showParseError(String(err));
          return;
        }
        reindex();
        resetHeaders();
        indexIssues();
        selection = new Set([...selection].filter((id) => V.has(id) || T.has(id)));
        if (firstLoad) {
          firstLoad = false;
          requestAnimationFrame(() => fit());
        }
        renderProps();
      } else if (!propsPane.contains(document.activeElement) && !propsPop?.el.contains(document.activeElement) && !colorPop) {
        if (model) {
          reindex();
          indexIssues();
        }
        renderProps();
      }
      render();
      if (!problemsEl.hidden) renderProblems();
    } else if (msg.type === 'clipboard') {
      if (msg.requestId !== clipboard.request) return;
      try {
        const data = JSON.parse(msg.text);
        if (data && data.fsmClipboard && Array.isArray(data.vertices) && data.vertices.length) {
          clipboard.data = data;
          if (clipboard.button) clipboard.button.disabled = false;
        }
      } catch {
        // not state machine elements
      }
    } else if (msg.type === 'extractCheck') {
      if (msg.requestId !== extractCheck.request || !extractCheck.button) return;
      extractCheck.button.disabled = !!msg.problem;
      extractCheck.button.title = msg.problem || '';
    } else if (msg.type === 'trace') {
      const view = msg.highlight;
      if (view && view.instances.length) {
        trace = { instances: view.instances, active: new Map(), taken: new Map(), current: new Set(), event: '' };
        const add = (map, id, color) => (map.get(id) || map.set(id, []).get(id)).push(color);
        for (const inst of view.instances) {
          for (const id of inst.active) add(trace.active, id, inst.color);
          for (const id of [...inst.taken, ...inst.via]) add(trace.taken, id, inst.color);
          for (const id of inst.current) trace.current.add(id);
        }
        // The event of the instance of the current record, else of the first instance that has one.
        const at = view.instances.find((i) => i.current.length) || view.instances.find((i) => i.event);
        trace.event = (at && at.event) || '';
      } else trace = null;
      render();
    } else if (msg.type === 'toast') {
      toast(String(msg.message));
    } else if (msg.type === 'diff') {
      diff = msg.diff;
      renderDiffBar();
      render();
      renderProps();
    } else if (msg.type === 'diffView') {
      view = msg.view;
      viewFromPartner = true;
      try {
        saveView();
      } finally {
        viewFromPartner = false;
      }
      render();
    } else if (msg.type === 'reveal') {
      if (msg.id && (V.has(msg.id) || T.has(msg.id))) {
        selection = new Set([msg.id]);
        reveal(msg.id);
        renderProps();
      } else selection = new Set();
      render();
    } else if (msg.type === 'contextMenuItem') {
      // For the tests (the extension's test API): an item of the empty canvas's context menu, clicked once enabled
      // (Paste is, once the extension has read the clipboard).
      showContextMenu(svg, window.innerWidth / 2, window.innerHeight / 2);
      const button = [...(contextMenu?.querySelectorAll('.ctx-item') ?? [])].find((b) => b.textContent === msg.label);
      const click = (tries) => {
        if (!button?.isConnected) return;
        if (!button.disabled) button.click();
        else if (tries > 0) setTimeout(() => click(tries - 1), 50);
      };
      click(100);
    } else if (msg.type === 'requestSvg') {
      // The tests' check of the canvas's geometry against fsm-cli's drawings: Export as SVG is fsm-cli's.
      vscode.postMessage({ type: 'svg', requestId: msg.requestId, svg: exportSvg() });
    } else if (msg.type === 'requestPng') {
      drawPng(msg.svg).then(
        (png) => vscode.postMessage({ type: 'png', requestId: msg.requestId, png }),
        (err) => vscode.postMessage({ type: 'png', requestId: msg.requestId, error: String((err && err.message) || err) }),
      );
    }
  });

  /** The screen of a file that can't be read: its problems (`problems`: line and message), and Open as Text. */
  function showParseError(error, problems) {
    parseErrorEl.hidden = false;
    parseErrorEl.innerHTML = '';
    const h = document.createElement('div');
    h.textContent = problems && problems.length ? 'This file cannot be displayed: it is not a valid state machine file.' : 'This file cannot be displayed:';
    const c = document.createElement('code');
    c.textContent = problems && problems.length ? problems.map((p) => `Line ${p.line}: ${p.message}`).join('\n') : error;
    const b = document.createElement('button');
    b.className = 'pbtn primary';
    b.textContent = 'Open as Text';
    b.onclick = () => vscode.postMessage({ type: 'command', command: 'fsmEditor.openAsText' });
    parseErrorEl.append(h, c, b);
    if (mergeFallback) {
      // A file with merge conflicts whose sides can't be read as machines: VS Code's text merge editor.
      const m = document.createElement('button');
      m.className = 'pbtn';
      m.textContent = 'Open in the Text Merge Editor';
      m.onclick = () => vscode.postMessage({ type: 'mergeText' });
      parseErrorEl.append(m);
    }
  }

  // ---------------------------------------------------------------- export
  const EXPORT_CSS = `
text{font-family:-apple-system,"Segoe UI",Helvetica,Arial,sans-serif;fill:#1f1f1f;font-size:12px}
.shape{fill:#fdfdfd;stroke:#333;stroke-width:1.4}
.fill{fill:#333}
.stroke{fill:none;stroke:#333;stroke-width:1.6}
.sep{stroke:#333;stroke-width:1;opacity:.8}
.sep.dashed{stroke-dasharray:7 4}
.name{font-weight:600}
.activity,.tlabel{font-size:11px}
.stereo,.region-name{font-size:10px;font-style:italic;opacity:.8}
.invariant{font-size:11px;font-style:italic}
.glyph{font-size:11px;font-weight:700}
.v-comment .shape{fill:#fbf3cf}
.v-comment text{font-size:11px}
.hit{fill:transparent}
.anchor{fill:none;stroke:#333;stroke-width:1;stroke-dasharray:4 3;opacity:.7}
.line,.arrow{fill:none;stroke:#333;stroke-width:1.3;stroke-linejoin:round}
.dangling{fill:#fff;stroke:#c00;stroke-width:1.4}
.tlabel{paint-order:stroke;stroke:#fff;stroke-width:4px;stroke-linejoin:round}`;

  function contentBounds() {
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    const addP = (x, y) => {
      x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x); y2 = Math.max(y2, y);
    };
    for (const v of model.vertices) {
      addP(v.x, v.y);
      addP(v.x + v.w, v.y + v.h + ((v.invariant && !invariantInside(v)) || (shown(v.name) && v.type !== 'state') ? 16 : 0));
    }
    for (const t of model.transitions) {
      const pts = route(t);
      if (!pts) continue;
      for (const p of pts) addP(p.x, p.y);
      const lines = transitionLabelLines(t);
      if (lines.length) {
        const lp = labelPos(t, pts);
        const w = Math.max(...lines.map(estimateWidth));
        const x0 = lp.anchor === 'end' ? lp.x - w : lp.anchor === 'start' ? lp.x : lp.x - w / 2;
        const y0 = lp.y - (lp.up ? (lines.length - 1) * LABEL_LINE_HEIGHT : 0);
        addP(x0, y0 - 12);
        addP(x0 + w, y0 + (lines.length - 1) * LABEL_LINE_HEIGHT + 4);
      }
    }
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  }

  function exportSvg() {
    reindex();
    const b = contentBounds();
    const pad = 20;
    const vb = `${n1(b.x - pad)} ${n1(b.y - pad)} ${n1(b.w + pad * 2)} ${n1(b.h + pad * 2)}`;
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="${Math.ceil(b.w + pad * 2)}" height="${Math.ceil(b.h + pad * 2)}">
<title>${esc(topState().name || 'State machine')}</title>
<style>${EXPORT_CSS}</style>
<rect x="${n1(b.x - pad)}" y="${n1(b.y - pad)}" width="${n1(b.w + pad * 2)}" height="${n1(b.h + pad * 2)}" fill="#fff"/>
${scene(true)}
</svg>
`;
  }

  /** Largest side of a canvas the browser draws reliably. */
  const PNG_MAX_SIDE = 16384;

  /**
   * An SVG document (Export as PNG's: fsm-cli's drawing, with its font) drawn at twice its size (less for a very large
   * diagram), as a base64-encoded PNG: the browser draws its text, with the computer's fonts for the characters the
   * document's font lacks.
   */
  function drawPng(svgText) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth || 400;
        const h = img.naturalHeight || 300;
        const scale = Math.min(2, PNG_MAX_SIDE / Math.max(w, h));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('No canvas to draw the diagram on.'));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, ''));
      };
      img.onerror = () => reject(new Error('The diagram could not be drawn as an image.'));
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgText);
    });
  }

  // ---------------------------------------------------------------- view
  function toWorld(e) {
    const r = svg.getBoundingClientRect();
    return { x: (e.clientX - r.left - view.x) / view.zoom, y: (e.clientY - r.top - view.y) / view.zoom };
  }

  function zoomAt(factor, sx, sy) {
    const z = clamp(view.zoom * factor, 0.15, 4);
    const k = z / view.zoom;
    view.x = sx - (sx - view.x) * k;
    view.y = sy - (sy - view.y) * k;
    view.zoom = z;
    saveView();
    render();
  }
  function zoomCenter(factor) {
    const r = svg.getBoundingClientRect();
    zoomAt(factor, r.width / 2, r.height / 2);
  }

  function fit() {
    if (!model) return;
    reindex();
    const r = svg.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const b = contentBounds();
    const pad = 40;
    const z = clamp(Math.min((r.width - pad * 2) / Math.max(b.w, 1), (r.height - pad * 2) / Math.max(b.h, 1)), 0.2, 1.5);
    view.zoom = z;
    view.x = (r.width - b.w * z) / 2 - b.x * z;
    view.y = (r.height - b.h * z) / 2 - b.y * z;
    saveView();
    render();
  }

  function reveal(id) {
    const v = V.get(id);
    let p = v ? center(v) : null;
    if (!p && T.has(id)) {
      const pts = route(T.get(id));
      if (pts) p = polylineMid(pts);
    }
    if (!p) return;
    const r = svg.getBoundingClientRect();
    view.x = r.width / 2 - p.x * view.zoom;
    view.y = r.height / 2 - p.y * view.zoom;
    saveView();
  }

  // ---------------------------------------------------------------- tools
  function setTool(id, sticky = false) {
    if (id && !toolAllowed(id)) return;
    tool = id && tool === id && !sticky ? null : id;
    toolSticky = !!tool && sticky;
    for (const el of toolboxEl.querySelectorAll('.tb-item')) {
      el.classList.toggle('active', el.getAttribute('data-tool') === tool);
    }
    render();
    if (tool) {
      if (tool === 'transition') toast('Drag from a source to a target. Esc to cancel.');
      else if (tool === 'region') toast('Click a state to add a region to it.');
    }
  }
  function toolDone() {
    if (!toolSticky) setTool(null);
  }

  /** The region of the top state at `p`, or the one nearest to it: what is added outside of it goes in there, and it grows. */
  function topRegionAt(p) {
    const away = (r) => Math.hypot(p.x - clamp(p.x, r.x, r.x + r.w), p.y - clamp(p.y, r.y, r.y + r.h));
    return regionRects(topState()).reduce((a, b) => (away(b) < away(a) ? b : a)).id;
  }

  function createVertex(toolId, p) {
    const def = TOOL_BY_ID.get(toolId);
    if (!def || !def.create) return;
    reindex();
    const v = Object.assign({ id: uid('v'), name: '', parent: '', x: 0, y: 0 }, def.create());
    if (isPointType(v.type)) {
      // Not on another state: on the top state, a point of the state machine itself.
      const s = stateAt(p, new Set()) || topState();
      if (s.submachine && v.type !== 'connectionPointRef') {
        // On a submachine state, UML uses a reference to the submachine's own entry/exit point.
        const kind = v.type === 'exitPoint' ? 'exit' : 'entry';
        v.type = 'connectionPointRef';
        v.pointKind = kind;
        v.ref = '';
        toast(`Added a connection point reference: pick the ${kind} point of '${machineLabel(s.submachine)}' it refers to.`);
      }
      if (v.type === 'connectionPointRef') {
        if (!s.submachine) {
          toast('Connection point references go on the border of a submachine state.');
          return;
        }
        const free = freePoints(s);
        const pick = free.find((q) => !v.ref && q.kind === v.pointKind) || free[0];
        if (pick) {
          v.ref = pick.id;
          v.pointKind = pick.kind;
        }
      }
      if (v.type !== 'connectionPointRef' && !(s.regions || []).length) {
        toast(`Only composite states have entry and exit points: add a region to '${shown(s.name) || 'the state'}' first.`);
        return;
      }
      v.parent = s.id;
      snapToBorder(v, s, p);
      // The machines using this one name its points.
      if (isTop(s)) v.name = uniqueName(v.type === 'entryPoint' ? 'in' : 'out');
    } else {
      v.x = snap(p.x - v.w / 2);
      v.y = snap(p.y - v.h / 2);
      const r = regionAt(p, new Set());
      v.parent = r ? r.id : topRegionAt(p);
      const problem = regionProblem([v], v.parent);
      if (problem) {
        toast(problem);
        return;
      }
    }
    model.vertices.push(v);
    reindex();
    fitInRegion(v, null, false);
    selection = new Set([v.id]);
    commit({ props: true });
    toolDone();
    if (v.type === 'state' || v.type === 'comment') setTimeout(() => startInlineEdit(v.id), 0);
  }

  /** Entry/exit points of a submachine state's referenced machine, as far as the extension could resolve them. */
  function submachinePoints(state) {
    const info = state.submachine ? submachines[state.submachine] : null;
    return info && info.found ? info.points : [];
  }
  function refsOf(state) {
    return model.vertices.filter((v) => v.type === 'connectionPointRef' && v.parent === state.id);
  }
  /** Points of the submachine not yet referenced on `state`. */
  function freePoints(state) {
    const used = new Set(refsOf(state).map((r) => r.ref));
    return submachinePoints(state).filter((q) => !used.has(q.id));
  }

  /** Adds a reference for every unreferenced point: entries on the left border, exits on the right. */
  function addAllReferences(state, only) {
    const free = only ? [only] : freePoints(state);
    if (!free.length) return;
    for (const kind of ['entry', 'exit']) {
      const list = free.filter((q) => q.kind === kind);
      const existing = refsOf(state).filter((r) => refKind(r) === kind).length;
      const total = list.length + existing;
      list.forEach((q, i) => {
        const v = { id: uid('v'), type: 'connectionPointRef', name: '', ref: q.id, pointKind: kind, parent: state.id, x: 0, y: 0, w: 16, h: 16, regions: [] };
        const y = state.y + (state.h * (existing + i + 1)) / (total + 1);
        snapToBorder(v, state, { x: kind === 'entry' ? state.x : state.x + state.w, y });
        model.vertices.push(v);
        V.set(v.id, v);
      });
    }
    // Leave room for the captions under the points.
    const old = boxOf(state);
    state.h = Math.max(state.h, 40 + 24 * Math.max(free.filter((q) => q.kind === 'entry').length, free.filter((q) => q.kind === 'exit').length));
    fitInRegion(state, old, false);
    commit({ props: true });
  }

  function addRegion(state) {
    state.regions = state.regions || [];
    const old = boxOf(state);
    if (!state.regions.length) {
      // Make room for the region below the name compartment.
      state.w = Math.max(state.w, 220);
      state.h = Math.max(state.h, headerHeight(state) + 120);
      state.regions.push({ id: uid('r'), name: '' });
      layoutHeader.set(state.id, headerHeight(state));
    } else {
      // The new region comes after the others, which keep their sizes.
      keepRegionSizes(state);
      const size = state.regionLayout === 'horizontal' ? 160 : 100;
      if (state.regionLayout === 'horizontal') state.w += size;
      else state.h += size;
      state.regions.push({ id: uid('r'), name: '', size });
    }
    reindex();
    followBorder(state, old);
    fitInRegion(state, old, false);
    selection = new Set([state.id]);
    commit({ props: true });
  }

  function removeRegion(state, regionId) {
    if (isTop(state) && state.regions.length === 1) return; // always composite
    // Its last region: the state would keep entry or exit points that only composite states have.
    if ((state.regions || []).length === 1 && model.vertices.some((p) => p.parent === state.id && (p.type === 'entryPoint' || p.type === 'exitPoint'))) {
      toast(`'${shown(state.name) || 'The state'}' has entry or exit points, which only composite states have: remove them first.`);
      return;
    }
    const doomed = new Set();
    for (const v of model.vertices) {
      if (v.parent === regionId) {
        doomed.add(v.id);
        for (const d of descendants(v)) doomed.add(d.id);
      }
    }
    const i = state.regions.findIndex((r) => r.id === regionId);
    if (i >= 0 && state.regions.length > 1) {
      // The state shrinks by the region's size, and the later regions move back with their contents.
      const old = boxOf(state);
      keepRegionSizes(state);
      const size = state.regions[i].size;
      const horizontal = state.regionLayout === 'horizontal';
      shiftRegions(state, i + 1, state.regions.length - 1, horizontal ? -size : 0, horizontal ? 0 : -size);
      if (horizontal) state.w -= size;
      else state.h -= size;
      followBorder(state, old);
    }
    state.regions = state.regions.filter((r) => r.id !== regionId);
    removeVertices(doomed);
    commit({ props: true });
  }

  // ---------------------------------------------------------------- layout
  // Elements inside a composite state's region stay inside it: what would leave it grows the region,
  // its state and the states around it in turn, and moving back during the same drag undoes that.

  /** Space kept between a region's border and the elements in it. */
  const FIT_MARGIN = 10;
  /** Smallest extent of a region along its state's region layout. */
  const MIN_REGION = 40;
  /**
   * Header height each composite state's regions were laid out for (by state id): when its internal
   * activities change it, the state grows or shrinks by the difference and its regions' contents move
   * with them. Reset whenever the model comes from the document.
   */
  let layoutHeader = new Map();

  const boxOf = (v) => ({ x: v.x, y: v.y, w: v.w, h: v.h });

  /** Records the current header height of every composite state. */
  function resetHeaders() {
    layoutHeader = new Map();
    for (const v of model.vertices) if ((v.regions || []).length) layoutHeader.set(v.id, headerHeight(v));
  }

  /** Geometry of every element (with region sizes and bend points), for `restoreLayout`. */
  function layoutSnapshot() {
    return {
      vertices: model.vertices.map((v) => ({ v, box: boxOf(v), sizes: (v.regions || []).map((r) => r.size) })),
      points: model.transitions.map((t) => ({ t, points: t.points && t.points.map((q) => ({ ...q })) })),
      headers: new Map(layoutHeader),
    };
  }
  function restoreLayout(snap) {
    for (const { v, box, sizes } of snap.vertices) {
      Object.assign(v, box);
      (v.regions || []).forEach((r, i) => {
        if (sizes[i] === undefined) delete r.size;
        else r.size = sizes[i];
      });
    }
    for (const { t, points } of snap.points) {
      if (points) t.points = points.map((q) => ({ ...q }));
      else delete t.points;
    }
    layoutHeader = new Map(snap.headers);
  }

  /** The vertices in region `id`, at any depth. */
  function regionContents(id) {
    const ids = new Set();
    for (const v of model.vertices) {
      if (v.parent !== id) continue;
      ids.add(v.id);
      for (const d of descendants(v)) ids.add(d.id);
    }
    return ids;
  }

  /** Bounding box of the vertices directly in region `id`, or null when it is empty. */
  function contentsBox(id) {
    const kids = model.vertices.filter((v) => v.parent === id);
    if (!kids.length) return null;
    const x = Math.min(...kids.map((v) => v.x));
    const y = Math.min(...kids.map((v) => v.y));
    return { x, y, right: Math.max(...kids.map((v) => v.x + v.w)), bottom: Math.max(...kids.map((v) => v.y + v.h)) };
  }

  /** Moves the vertices `ids` by `dx`, `dy`, with the bend points of the transitions between them. */
  function shiftVertices(ids, dx, dy) {
    if ((!dx && !dy) || !ids.size) return;
    for (const v of model.vertices) {
      if (!ids.has(v.id)) continue;
      v.x += dx;
      v.y += dy;
    }
    for (const t of model.transitions) {
      if (t.points && t.points.length && ids.has(t.source) && ids.has(t.target)) t.points = t.points.map((q) => ({ x: q.x + dx, y: q.y + dy }));
    }
  }

  /** Moves the contents of `s`'s regions `from`..`to` (inclusive) by `dx`, `dy`. */
  function shiftRegions(s, from, to, dx, dy) {
    const ids = new Set();
    s.regions.forEach((r, i) => {
      if (i >= from && i <= to) for (const id of regionContents(r.id)) ids.add(id);
    });
    shiftVertices(ids, dx, dy);
  }

  /** Keeps the points on the border of `s` on the edge they were on when its box was `old`. */
  function followBorder(s, old) {
    for (const cp of model.vertices) {
      if (cp.parent !== s.id || !isCP(cp)) continue;
      const c = center(cp);
      const d = [Math.abs(c.x - old.x), Math.abs(old.x + old.w - c.x), Math.abs(c.y - old.y), Math.abs(old.y + old.h - c.y)];
      const m = Math.min(...d);
      const p = m === d[0] ? { x: s.x, y: c.y } : m === d[1] ? { x: s.x + s.w, y: c.y } : m === d[2] ? { x: c.x, y: s.y } : { x: c.x, y: s.y + s.h };
      snapToBorder(cp, s, p);
    }
  }

  /** Stores the drawn size of each of `s`'s regions, so that they can change one by one. */
  function keepRegionSizes(s) {
    const horizontal = s.regionLayout === 'horizontal';
    regionRects(s).forEach((r, i) => {
      s.regions[i].size = horizontal ? r.w : r.h;
    });
  }

  /**
   * Changes the size of region `i` of `s` by `d` at its far end (bottom, or right side by side): the
   * state changes with it and the later regions move with their contents.
   */
  function resizeRegionEnd(s, i, d) {
    if (!d) return;
    keepRegionSizes(s);
    s.regions[i].size += d;
    if (s.regionLayout === 'horizontal') {
      s.w += d;
      shiftRegions(s, i + 1, s.regions.length - 1, d, 0);
    } else {
      s.h += d;
      shiftRegions(s, i + 1, s.regions.length - 1, 0, d);
    }
  }

  /**
   * Grows region `i` of `s` by `d` = { l, r, t, b } (each >= 0) on its sides: the state grows on the
   * same sides, and what lies beyond the region in its state moves with that side.
   */
  function growRegion(s, i, d) {
    const old = boxOf(s);
    keepRegionSizes(s);
    if (s.regionLayout === 'horizontal') {
      s.y -= d.t;
      s.h += d.t + d.b;
      if (d.l) {
        s.x -= d.l;
        s.w += d.l;
        s.regions[i].size += d.l;
        shiftRegions(s, 0, i - 1, -d.l, 0);
      }
      resizeRegionEnd(s, i, d.r);
    } else {
      s.x -= d.l;
      s.w += d.l + d.r;
      if (d.t) {
        s.y -= d.t;
        s.h += d.t;
        s.regions[i].size += d.t;
        shiftRegions(s, 0, i - 1, 0, -d.t);
      }
      resizeRegionEnd(s, i, d.b);
    }
    followBorder(s, old);
    keepHeader(s);
  }

  /**
   * After a change of `s`'s header height (its internal activities, or its width rewrapping them),
   * moves its bottom edge by the difference: its regions keep their sizes and their contents move
   * with them. Returns whether it changed.
   */
  function keepHeader(s) {
    if (!(s.regions || []).length) return false;
    const h = headerHeight(s);
    const before = layoutHeader.get(s.id);
    layoutHeader.set(s.id, h);
    if (before === undefined || before === h) return false;
    const old = boxOf(s);
    s.h += h - before;
    shiftRegions(s, 0, s.regions.length - 1, 0, h - before);
    followBorder(s, old);
    return true;
  }

  /** `keepHeader` for every composite state, growing the states around those that grew. */
  function keepHeaders() {
    for (const s of model.vertices.filter((v) => (v.regions || []).length).sort((a, b) => depth(b) - depth(a))) {
      const old = boxOf(s);
      if (keepHeader(s)) fitInRegion(s, old, false);
    }
  }

  /**
   * Grows the region holding `v` (with its state, and the states around it in turn) so that `v` lies
   * inside it with the margin. `old` is `v`'s box before the change, or null for a new element: where it
   * already came closer to the region's border, that smaller gap is kept. The growth is a multiple of
   * the grid unless `exact`.
   */
  function fitInRegion(v, old, exact) {
    if (isCP(v)) return;
    const s = regionOwner.get(v.parent);
    // A state in its own regions (a region id used twice in a file edited by hand) would grow forever.
    if (!s || s === v || isInside(s, v.id)) return;
    const i = s.regions.findIndex((r) => r.id === v.parent);
    const R = regionRects(s)[i];
    const gap = (g) => (old ? Math.min(FIT_MARGIN, g) : FIT_MARGIN);
    const gl = gap(old ? old.x - R.x : 0);
    const gr = gap(old ? R.x + R.w - old.x - old.w : 0);
    const gt = gap(old ? old.y - R.y : 0);
    const gb = gap(old ? R.y + R.h - old.y - old.h : 0);
    const up = (n) => (n <= 1e-6 ? 0 : exact ? n : Math.ceil(n / GRID - 1e-6) * GRID);
    const d = {
      l: up(R.x + gl - v.x),
      r: up(v.x + v.w + gr - R.x - R.w),
      t: up(R.y + gt - v.y),
      b: up(v.y + v.h + gb - R.y - R.h),
    };
    if (!d.l && !d.r && !d.t && !d.b) return;
    const before = boxOf(s);
    growRegion(s, i, d);
    fitInRegion(s, before, exact);
  }

  /**
   * How far each edge of composite state `s` can move inward without leaving any of its contents
   * outside their region: the largest left and top, the smallest right and bottom. A gap already
   * smaller than the margin is kept, and each region keeps at least MIN_REGION.
   */
  function resizeLimits(s) {
    const rects = regionRects(s);
    const n = rects.length;
    const boxes = rects.map((r) => contentsBox(r.id));
    const all = boxes.filter(Boolean);
    const union = all.length
      ? { x: Math.min(...all.map((b) => b.x)), y: Math.min(...all.map((b) => b.y)), right: Math.max(...all.map((b) => b.right)), bottom: Math.max(...all.map((b) => b.bottom)) }
      : null;
    // The edge at `edge` may come up to `content` minus the margin, or stay where it is when already closer.
    const lo = (content, edge) => Math.max(content - FIT_MARGIN, Math.min(edge, content));
    const hi = (content, edge) => Math.min(content + FIT_MARGIN, Math.max(edge, content));
    const first = rects[0];
    const last = rects[n - 1];
    const header = first.y - s.y;
    const lim = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
    if (s.regionLayout === 'horizontal') {
      lim.left = first.x + first.w - MIN_REGION;
      if (boxes[0]) lim.left = Math.min(lim.left, lo(boxes[0].x, first.x));
      lim.right = last.x + MIN_REGION;
      if (boxes[n - 1]) lim.right = Math.max(lim.right, hi(boxes[n - 1].right, last.x + last.w));
      lim.top = s.y + s.h - MIN_REGION - header;
      lim.bottom = first.y + MIN_REGION;
      if (union) {
        lim.top = Math.min(lim.top, lo(union.y, first.y) - header);
        lim.bottom = Math.max(lim.bottom, hi(union.bottom, s.y + s.h));
      }
    } else {
      if (union) {
        lim.left = lo(union.x, s.x);
        lim.right = hi(union.right, s.x + s.w);
      }
      lim.top = first.y + first.h - MIN_REGION - header;
      if (boxes[0]) lim.top = Math.min(lim.top, lo(boxes[0].y, first.y) - header);
      lim.bottom = last.y + MIN_REGION;
      if (boxes[n - 1]) lim.bottom = Math.max(lim.bottom, hi(boxes[n - 1].bottom, last.y + last.h));
    }
    return lim;
  }

  /**
   * Switches `s` between stacked and side-by-side regions: they share it equally again, any region too
   * small for its contents grows (with the state), and each region's contents move with it.
   */
  function setRegionLayout(s, layout) {
    const old = boxOf(s);
    const before = regionRects(s);
    // Each region's contents, relative to the region's top-left corner.
    const rel = before.map((r) => {
      const b = contentsBox(r.id);
      return b ? { right: b.right - r.x, bottom: b.bottom - r.y } : { right: 0, bottom: 0 };
    });
    const n = before.length;
    s.regionLayout = layout;
    for (const r of s.regions) delete r.size;
    const body = s.h - (before[0].y - s.y);
    if (layout === 'horizontal') {
      const sizes = rel.map((c) => Math.max(s.w / n, c.right + FIT_MARGIN, MIN_REGION));
      s.w = sizes.reduce((a, b) => a + b, 0);
      s.regions.forEach((r, i) => (r.size = sizes[i]));
      s.h = headerHeight(s) + Math.max(body, ...rel.map((c) => c.bottom + FIT_MARGIN));
    } else {
      s.w = Math.max(s.w, ...rel.map((c) => c.right + FIT_MARGIN));
      const sizes = rel.map((c) => Math.max(body / n, c.bottom + FIT_MARGIN, MIN_REGION));
      s.regions.forEach((r, i) => (r.size = sizes[i]));
      s.h = headerHeight(s) + sizes.reduce((a, b) => a + b, 0);
    }
    layoutHeader.set(s.id, headerHeight(s));
    const after = regionRects(s);
    before.forEach((r, i) => shiftVertices(regionContents(r.id), after[i].x - r.x, after[i].y - r.y));
    followBorder(s, old);
    fitInRegion(s, old, false);
  }

  /** Warnings for elements whose boxes overlap, other than a state and what it contains; comments don't count. */
  function overlapIssues() {
    const out = [];
    const vs = model.vertices.filter((v) => v.type !== 'comment');
    const describe = (v) => (shown(v.name) ? `'${v.name}'` : `a ${TYPE_LABEL[v.type].toLowerCase()}`);
    for (let i = 0; i < vs.length; i++) {
      const a = vs[i];
      for (let j = i + 1; j < vs.length; j++) {
        const b = vs[j];
        if (!(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h)) continue;
        if (isInside(a, b.id) || isInside(b, a.id)) continue;
        out.push({ id: a.id, severity: 'warning', message: `Overlaps ${describe(b)}.` });
        out.push({ id: b.id, severity: 'warning', message: `Overlaps ${describe(a)}.` });
      }
    }
    return out;
  }

  /**
   * Aligns the selected elements (without a selected ancestor) with `anchorId`: on its horizontal center
   * line when `horizontally`, else on its vertical one. Elements on a state's border don't align. Each
   * element moves with its contents and stays in its region; the enclosing composite states grow so that
   * their regions still hold their elements. Returns false, changing nothing, when fewer than two elements
   * are selected or when elements of different regions of one state would overlap along its region layout.
   */
  function align(anchorId, horizontally) {
    const items = alignable();
    const clicked = V.get(anchorId);
    if (!clicked) return false;
    const anchor = ancestors(clicked).filter((a) => selection.has(a.id)).pop() || clicked;
    if (items.length < 2 || !items.includes(anchor)) return false;

    const snap0 = layoutSnapshot();
    const moved = [];
    const roots = selectionRoots();
    for (const v of items) {
      const dx = horizontally ? 0 : center(anchor).x - center(v).x;
      const dy = horizontally ? center(anchor).y - center(v).y : 0;
      if (dx === 0 && dy === 0) continue;
      // A group follows its only selected member, unless the anchor is in it: aligning several members of a
      // group, or members with the anchor's group, moves just them.
      const mates = v.group && v.group !== anchor.group && roots.filter((x) => x.group === v.group).length === 1
        ? groupMembers(v.group).filter((m) => m !== v)
        : [];
      const ids = new Set();
      for (const x of [v, ...mates]) {
        moved.push({ v: x, old: boxOf(x) });
        ids.add(x.id);
        for (const d of descendants(x)) ids.add(d.id);
      }
      shiftVertices(ids, dx, dy);
    }
    if (!moved.length) return false;

    // Innermost first: a state that grows may no longer fit in its own region.
    moved.sort((a, b) => depth(b.v) - depth(a.v));
    for (const { v, old } of moved) fitInRegion(v, old, true);
    const along = (v) => (horizontally ? center(v).y : center(v).x);
    const off = items.find((v) => Math.abs(along(v) - along(anchor)) > 0.5);
    if (off) {
      // Growing one region moved the others: elements in different regions of one state can't line up.
      restoreLayout(snap0);
      const shared = ancestors(off).find((a) => isInside(anchor, a.id));
      toast(`The elements cannot be aligned: they would leave their regions of '${shared ? shared.name : ''}'.`);
      return false;
    }
    commit({ props: true });
    return true;
  }

  /** The selected elements (without a selected ancestor) that Align moves: all but those on a state's border. */
  const alignable = () => selectionRoots().filter((v) => !isCP(v));

  /** Selected elements without a selected ancestor, which lead a move. */
  function selectionRoots() {
    return [...selection].map((id) => V.get(id)).filter((v) => v && !ancestors(v).some((a) => selection.has(a.id)));
  }

  function removeVertices(ids, transitionIds = new Set()) {
    model.vertices = model.vertices.filter((v) => !ids.has(v.id));
    model.transitions = model.transitions.filter((t) => !transitionIds.has(t.id) && !ids.has(t.source) && !ids.has(t.target));
    const alive = new Set([...model.vertices.map((v) => v.id), ...model.transitions.map((t) => t.id), ...allRegions().map((r) => r.id)]);
    for (const v of model.vertices) {
      // An anchor that named nothing in the file (U+E001/U+E002 and its reference) is kept as it is.
      if (v.anchors) v.anchors = v.anchors.filter((a) => alive.has(a) || /^[\ue001\ue002]/.test(a));
    }
    selection = new Set([...selection].filter((id) => alive.has(id)));
  }

  /** Deletes the selected elements, with what they contain: all but the top state, which is the state machine. */
  function deleteSelection() {
    if (!selection.size) return;
    const top = topState();
    if (selection.size === 1 && selection.has(top.id)) {
      toast(`'${top.name}' can't be deleted: it is the state machine's top state.`);
      return;
    }
    const vs = new Set();
    const ts = new Set();
    for (const id of selection) {
      const v = V.get(id);
      if (v === top) continue;
      if (v) {
        vs.add(id);
        for (const d of descendants(v)) vs.add(d.id);
      } else if (T.has(id)) ts.add(id);
    }
    removeVertices(vs, ts);
    selection.clear();
    commit({ props: true });
  }

  function connect(source, targetId) {
    if (source.type === 'comment') {
      if (targetId === source.id) return;
      source.anchors = source.anchors || [];
      if (!source.anchors.includes(targetId)) source.anchors.push(targetId);
      selection = new Set([source.id]);
      commit({ props: true });
      return;
    }
    const target = V.get(targetId);
    if (!target) return;
    if (target.type === 'comment') {
      target.anchors = target.anchors || [];
      if (!target.anchors.includes(source.id)) target.anchors.push(source.id);
      commit({ props: true });
      return;
    }
    // An initial or history pseudostate has one transition: drawn again, it moves to the new target (to the same one, nothing changes).
    const existing = startTransition(source);
    if (existing) {
      selection = new Set([existing.id]);
      if (existing.target === target.id) {
        renderProps();
        render();
      } else reconnect(existing, 'target', target);
      return;
    }
    const problem = connectProblem(source, target);
    if (problem) {
      toast(problem);
      return;
    }
    // UML: a transition leaving an entry point is local.
    const t = { id: uid('t'), source: source.id, target: target.id, kind: source.type === 'entryPoint' ? 'local' : 'external', triggers: [], guard: '', action: '' };
    model.transitions.push(t);
    selection = new Set([t.id]);
    commit({ props: true });
    if (source.type === 'state') setTimeout(() => startInlineEdit(t.id), 0);
  }

  /** Initial and history pseudostates: the file holds their one transition's target and action only. */
  const isStart = (v) => !!v && (v.type === 'initial' || v.type === 'shallowHistory' || v.type === 'deepHistory');
  /** Does `t` have triggers, a guard, conditions or a kind other than external? */
  const beyondAction = (t) => !!((t.triggers || []).length || t.guard || t.precondition || t.postcondition || (t.kind || 'external') !== 'external');
  const startOnly = (v) => `A transition leaving a${v.type === 'initial' ? 'n initial' : ' history'} pseudostate holds its target and an action only.`;
  /** May a transition from `source` to `target` have triggers? Only one leaving a state (a pseudostate's are taken at once), and not into a join. */
  const takesTriggers = (source, target) => !!source && source.type === 'state' && !(target && target.type === 'join');
  const NO_TRIGGERS = 'A transition leaving a pseudostate, or entering a join, cannot have triggers.';
  /**
   * May a transition from `source` to `target` have a guard (a precondition, in a protocol machine)? Not one leaving an
   * initial or history pseudostate, a fork or an entry point (whose transitions are all taken), or entering a join.
   */
  const takesGuard = (source, target) =>
    !!source && !isStart(source) && source.type !== 'fork' && source.type !== 'entryPoint' && !(target && target.type === 'join');
  const noGuard = () => `A transition leaving a fork or an entry point, or entering a join, cannot have a ${model.kind === 'protocol' ? 'precondition' : 'guard'}.`;
  /** The region of `state` holding `v`, itself or through the states around it. */
  function stateRegionOf(v, state) {
    for (const w of [v, ...ancestors(v)]) if (state && regionOwner.get(w.parent) === state) return w.parent;
    return null;
  }
  /**
   * The kinds transition `t` can be, its own included: external; internal, leaving a state; local, from a composite
   * state or an entry point to what it contains.
   */
  function kindOptions(t) {
    const s = V.get(t.source);
    const local = localOk(s, V.get(t.target));
    // UML: a transition leaving an entry point is local, never external.
    const external = !s || s.type !== 'entryPoint';
    return ['external', 'local', 'internal'].filter((k) => k === (t.kind || 'external') || (k === 'external' && external) || (k === 'local' && local) || (k === 'internal' && !!s && s.type === 'state'));
  }
  /** May a transition from `s` to `g` be local: from a composite state or an entry point to what it contains (not to the state itself)? */
  function localOk(s, g) {
    const container = s && (s.type === 'entryPoint' ? s.parent : s.id);
    // To the state itself, its border, as UML's figure of local transitions draws it (14.2.4.9).
    return !!s && ((s.type === 'state' && (s.regions || []).length > 0) || s.type === 'entryPoint') && !!g && (isInside(g, container) || g.id === container);
  }
  const ELSE_ONLY = '[else] is only allowed on the branches of a choice, junction, exit point or exit reference.';
  /** Every region. */
  const allRegions = () => model.vertices.flatMap((v) => v.regions || []);
  /** The area of region `id`, or null when there is none. */
  function regionRectOf(id) {
    const owner = regionOwner.get(id);
    const r = owner && regionRects(owner).find((x) => x.id === id);
    // A box like a state's, for the anchor's line to end on its border.
    return r ? { ...r, type: 'state' } : null;
  }
  /** What a comment's connection ends on under the pointer: an element or a transition, the region of a composite state around it, or the state machine (its top state, with one region) on empty canvas. */
  function anchorTargetUnder(e, p) {
    const id = vertexUnder(e);
    const v = id && V.get(id);
    if (v && v.type === 'state' && (v.regions || []).length > (isTop(v) ? 1 : 0) && inRegionArea(v, p)) return regionRects(v).find((r) => inRect(r, p))?.id ?? id;
    return id || topState().id;
  }
  /** Does another branch of `s` (a choice, junction, exit point or exit reference) than `t` have [else] (its guard, or in a protocol machine its precondition)? */
  const elseTaken = (s, t) => model.transitions.some((x) => x !== t && x.source === s.id && ((model.kind === 'protocol' ? x.precondition : x.guard) || '').trim() === 'else');
  const elseTakenMessage = (s) => `This ${s.type === 'connectionPointRef' ? 'exit reference' : TYPE_LABEL[s.type].toLowerCase()} already has an [else] branch.`;
  /** The transitions leaving an entry or exit point that break its rule (inside its state; outside it), with the message. */
  function pointViolations() {
    const out = new Map();
    for (const t of model.transitions) {
      const p = V.get(t.source);
      const g = V.get(t.target);
      const s = p && (p.type === 'entryPoint' || p.type === 'exitPoint') ? V.get(p.parent) : null;
      if (!s || !g) continue;
      const nm = (x) => `'${shown(x.name) || TYPE_LABEL[x.type]}'`;
      const inside = isInside(g, s.id);
      if (p.type === 'entryPoint' && !inside) out.set(t.id, `${nm(g)} is the target of entry point '${shown(p.name)}': it stays inside ${nm(s)}.`);
      // An exit point may lead back to its own state, or to one of its entry points (14.2.4.9).
      const back = g === s || (g.type === 'entryPoint' && g.parent === s.id);
      if (p.type === 'exitPoint' && inside && !back) out.set(t.id, `${nm(g)} is the target of exit point '${shown(p.name)}': it stays outside ${nm(s)}, or is ${nm(s)} itself or one of its entry points.`);
    }
    return out;
  }
  /** Why moving vertices to the regions of `moves` (vertex → region id) would break the rule of a point's transition, or null. */
  function moveProblem(moves) {
    const before = pointViolations();
    const old = new Map([...moves.keys()].map((v) => [v, v.parent]));
    for (const [v, r] of moves) v.parent = r;
    reindex();
    const after = pointViolations();
    for (const [v, r] of old) v.parent = r;
    reindex();
    return [...after].find(([id]) => !before.has(id))?.[1] ?? null;
  }

  /**
   * Can a transition be drawn from `v` (its ⊕ handle, the transition tool)? Not from a final state, a terminate, an entry
   * reference or an exit point of the state machine.
   */
  const canStartFrom = (v) =>
    !(v.type === 'final' || v.type === 'terminate' || (v.type === 'connectionPointRef' && refKind(v) === 'entry') || (v.type === 'exitPoint' && isTop(V.get(v.parent))));
  /** The one transition of an initial or history pseudostate, which drawing from it again moves to the new target. */
  const startTransition = (v) => (isStart(v) ? model.transitions.find((t) => t.source === v.id) : undefined);

  /** Can a connection drawn from `source` end on element `id` (a vertex, or a transition for a comment's anchor)? */
  function canConnect(source, id) {
    if (source.type === 'comment') return id !== source.id && (V.has(id) || T.has(id) || allRegions().some((r) => r.id === id));
    const target = V.get(id);
    if (!target) return false;
    if (target.type === 'comment') return true;
    const existing = startTransition(source);
    if (existing) return canReconnect(existing, 'target', target);
    return !connectProblem(source, target);
  }

  /** Can the `end` ('source' or 'target') of `t` move to vertex `v`? */
  function canReconnect(t, end, v) {
    if (t[end] === v.id) return true;
    const source = end === 'source' ? v : V.get(t.source);
    const target = end === 'target' ? v : V.get(t.target);
    return !!source && !!target && !transitionProblem(t, source, target);
  }

  /** Can `t` be reversed (its target becomes its source)? */
  function canReverse(t) {
    const s = V.get(t.source);
    const g = V.get(t.target);
    return !!s && !!g && !transitionProblem(t, g, s);
  }

  /**
   * Why transition `t` can't go from `source` to `target` (reconnected or reversed), or null when it can: as drawing it
   * would be, and as the file holds it.
   */
  function transitionProblem(t, source, target) {
    const problem = connectProblem(source, target, t);
    if (problem) return problem;
    if (t.kind === 'internal' && source !== target) return 'An internal transition stays on its state.';
    if (t.kind === 'local' && !localOk(source, target)) return 'A local transition goes from a composite state or an entry point to what it contains.';
    if (source.type === 'entryPoint' && t.kind !== 'local') return 'A transition leaving an entry point is local.';
    if (isStart(source) && beyondAction(t)) return startOnly(source);
    if ((t.guard || '').trim() === 'else' && !allowsElse(source)) return ELSE_ONLY;
    if (model.kind === 'protocol' && (t.precondition || '').trim() === 'else' && !allowsElse(source)) return ELSE_ONLY;
    if (allowsElse(source) && ((model.kind === 'protocol' ? t.precondition : t.guard) || '').trim() === 'else' && elseTaken(source, t)) return elseTakenMessage(source);
    if ((t.triggers || []).length && !takesTriggers(source, target)) return NO_TRIGGERS;
    if ((t.guard || (model.kind === 'protocol' && t.precondition)) && !takesGuard(source, target)) return noGuard();
    return null;
  }

  /**
   * Why vertices `vs` can't all be in region `regionId`, or null when they can: a region has one initial, one shallow
   * and one deep history pseudostate at most (the file holds one).
   */
  function regionProblem(vs, regionId) {
    const ids = new Set(vs.map((v) => v.id));
    for (const type of ['initial', 'shallowHistory', 'deepHistory']) {
      const n = vs.filter((v) => v.type === type).length;
      if (n && (n > 1 || model.vertices.some((x) => x.parent === regionId && x.type === type && !ids.has(x.id)))) {
        return `This region already has ${type === 'initial' ? 'an initial pseudostate' : `a ${TYPE_LABEL[type].toLowerCase()}`}.`;
      }
    }
    return null;
  }

  /** Why pseudostate `v` can't become a `type`, or null when it can. */
  function typeProblem(v, type) {
    if (type === v.type) return null;
    const outs = model.transitions.filter((t) => t.source === v.id);
    const as = { ...v, type };
    if (type === 'terminate' && outs.length) return 'A terminate cannot have outgoing transitions.';
    if (type === 'fork' || type === 'join' || type === 'entryPoint' || type === 'exitPoint') {
      const ins = model.transitions.filter((t) => t.target === v.id);
      for (const t of outs) {
        const problem = transitionProblem(t, as, V.get(t.target) || as);
        if (problem) return problem;
      }
      for (const t of ins) {
        const problem = V.get(t.source) ? transitionProblem(t, V.get(t.source), as) : null;
        if (problem) return problem;
      }
    }
    if (!isStart(as)) return null;
    if (type === 'initial' && model.transitions.some((t) => t.target === v.id)) return 'An initial pseudostate cannot be the target of a transition.';
    if (outs.length > 1) return `A${type === 'initial' ? 'n initial pseudostate' : ' history pseudostate'} has one transition only.`;
    if (outs.some(beyondAction)) return startOnly(as);
    return regionProblem([as], v.parent);
  }

  /** Why a transition can't go from `source` to `target`, or null when it can (`moving`: the transition being reconnected). */
  function connectProblem(source, target, moving = null) {
    if (source.type === 'connectionPointRef' && refKind(source) === 'entry') {
      return 'An entry reference only receives transitions; execution continues inside the submachine.';
    }
    if (target.type === 'connectionPointRef' && refKind(target) === 'exit') {
      return 'An exit reference only has outgoing transitions; it is reached when the submachine exits.';
    }
    if (source.type === 'final' || source.type === 'terminate') {
      return `A ${TYPE_LABEL[source.type].toLowerCase()} cannot have outgoing transitions.`;
    }
    if (target.type === 'initial') return 'An initial pseudostate cannot be the target of a transition.';
    if (source.type === 'fork' && target.type !== 'state' && target.type !== 'final') return 'A transition leaving a fork must target a state.';
    if (target.type === 'join' && source.type !== 'state') return 'A transition entering a join must come from a state.';
    const others = (ts) => ts.filter((t) => t !== moving && !(drag && drag.kind === 'reconnect' && drag.t === t));
    if (source.type === 'fork' && others(model.transitions.filter((t) => t.source === source.id)).some((t) => V.has(t.target) && !orthogonal(V.get(t.target), target))) {
      return 'The targets of a fork are in different orthogonal regions.';
    }
    if (target.type === 'join' && others(model.transitions.filter((t) => t.target === target.id)).some((t) => V.has(t.source) && !orthogonal(V.get(t.source), source))) {
      return 'The sources of a join are in different orthogonal regions.';
    }
    if (source.type === 'exitPoint' && isTop(V.get(source.parent))) return 'An exit point of the state machine has no outgoing transitions: the submachine state using it continues from its reference.';
    if (source.type === 'entryPoint' && V.has(source.parent) && !isInside(target, source.parent) && target.id !== source.parent) return 'A transition leaving an entry point goes to a vertex inside its state, or to the state itself.';
    // Its state is left through it: from inside, or from the state itself.
    if (target.type === 'exitPoint' && V.has(target.parent) && source.id !== target.parent && !isInside(source, target.parent)) return 'A transition entering an exit point comes from inside its state, or from the state itself.';
    if (source.type === 'entryPoint' && V.has(source.parent)) {
      // To one of its state's exit points, the state is left at once: that is the entry point's only transition.
      const ownExit = (v) => !!v && v.type === 'exitPoint' && v.parent === source.parent;
      const outs = others(model.transitions.filter((t) => t.source === source.id));
      if (outs.length && (ownExit(target) || outs.some((t) => ownExit(V.get(t.target))))) return "An entry point leading to an exit point of its state has no other transition.";
    }
    // Back into the same state, as an external self-transition may (14.2.4.9): an exit point to its state or one of its
    // entry points, and the submachine state or one of its exit references to an entry reference.
    if (source.type === 'exitPoint' && V.has(source.parent) && isInside(target, source.parent) && !(target.type === 'entryPoint' && target.parent === source.parent)) return 'A transition leaving an exit point goes to a vertex outside its state, to the state itself or to one of its entry points.';
    if (target.type === 'connectionPointRef' && refKind(target) === 'entry' && isInside(source, target.parent) && !(source.type === 'connectionPointRef' && refKind(source) === 'exit' && source.parent === target.parent)) return 'A transition into an entry reference comes from outside its submachine state, from the state itself or from one of its exit references.';
    if (source.type === 'entryPoint') {
      // One transition into each region of its state.
      const state = V.get(source.parent);
      const region = stateRegionOf(target, state);
      const others = model.transitions.filter((t) => t.source === source.id && t !== moving && !(drag && drag.kind === 'reconnect' && drag.t === t));
      if (region && others.some((t) => V.get(t.target) && stateRegionOf(V.get(t.target), state) === region)) return 'An entry point has one transition into each region.';
    }
    if (source.type === 'initial' || source.type === 'shallowHistory' || source.type === 'deepHistory') {
      const others = model.transitions.filter((t) => t.source === source.id && t !== moving && !(drag && drag.kind === 'reconnect' && drag.t === t));
      if (others.length) return `A${source.type === 'initial' ? 'n initial pseudostate' : ' history pseudostate'} has one transition only.`;
    }
    return null;
  }

  /**
   * Moves the `end` ('source' or 'target') of `t` to vertex `v`. Its bend points stay, unless it
   * becomes or stops being a state's self-transition loop, whose bend points are its corners.
   */
  function reconnect(t, end, v) {
    if (t[end] === v.id) return;
    const source = end === 'source' ? v : V.get(t.source);
    const target = end === 'target' ? v : V.get(t.target);
    if (!source || !target) return;
    const problem = transitionProblem(t, source, target);
    if (problem) {
      toast(problem);
      render();
      return;
    }
    const wasLoop = isLoop(t);
    t[end] = v.id;
    if (isLoop(t) !== wasLoop) delete t.points;
    commit({ props: true });
  }

  // ---------------------------------------------------------------- clipboard
  function collectSelection() {
    const ids = new Set();
    for (const id of selection) {
      const v = V.get(id);
      // Not the top state: it is the state machine.
      if (!v || isTop(v)) continue;
      ids.add(id);
      for (const d of descendants(v)) ids.add(d.id);
    }
    if (!ids.size) return null;
    const vertices = model.vertices.filter((v) => ids.has(v.id));
    const transitions = model.transitions.filter((t) => ids.has(t.source) && ids.has(t.target));
    return JSON.parse(JSON.stringify({ fsmClipboard: 1, vertices, transitions }));
  }

  /**
   * Adds a copy of clipboard `data`. Without `at` (keyboard paste, duplicate), each element goes into its
   * original's region when there is one, offset further at each repeat; with `at` (context menu), the
   * copy's top-left corner goes there, into the region under it. Regions grow to hold the copy.
   */
  function pasteData(data, at) {
    if (!data || !Array.isArray(data.vertices)) return;
    reindex();
    // A connection point reference whose state is neither copied nor in this diagram is left out, with its transitions.
    const copied = new Set(data.vertices.map((v) => v.id));
    const vertices = data.vertices.filter((v) => v.type !== 'connectionPointRef' || copied.has(v.parent) || V.has(v.parent));
    if (!vertices.length) return;
    const map = new Map();
    for (const v of vertices) {
      map.set(v.id, uid('v'));
      for (const r of v.regions || []) map.set(r.id, uid('r'));
    }
    // Parents copied in a cycle (crafted clipboard text): nothing would be a root.
    if (!vertices.some((v) => !map.has(v.parent))) return;
    // Before the comments, whose anchors may be copied transitions.
    for (const t of data.transitions || []) if (map.has(t.source) && map.has(t.target)) map.set(t.id, uid('t'));
    let offX;
    let offY;
    let target = null;
    if (at) {
      const roots = vertices.filter((v) => !map.has(v.parent));
      offX = snap(at.x) - Math.min(...roots.map((v) => v.x));
      offY = snap(at.y) - Math.min(...roots.map((v) => v.y));
      target = regionAt(at, new Set())?.id ?? topRegionAt(at);
    } else {
      pasteCount++;
      offX = offY = 20 * pasteCount;
    }
    const off = { x: offX, y: offY };
    const added = [];
    const groups = new Map();
    for (const src of vertices) {
      const v = JSON.parse(JSON.stringify(src));
      v.id = map.get(src.id);
      // A copied group is a new group; a lone copied member belongs to none (see cleanGroups).
      if (v.group) {
        if (!groups.has(v.group)) groups.set(v.group, uid('g'));
        v.group = groups.get(v.group);
      }
      v.x += off.x;
      v.y += off.y;
      // Names are unique: a copy takes the next free one (Idle2); a generated one is given again by the extension.
      const fresh = (n) => (!n || isGenerated(n) ? '' : uniqueName(n));
      if (NAMED.has(v.type)) v.name = fresh(v.name);
      v.regions = (v.regions || []).map((r) => ({ ...r, id: map.get(r.id), name: fresh(r.name) }));
      if (map.has(v.parent)) v.parent = map.get(v.parent);
      else if (isPointType(v.type)) {
        // On the border of a state that isn't copied: back onto its border, from where the offset put it; onto the
        // top state's, when it isn't in this diagram (a reference is left out, above).
        const s = V.get(v.parent) || topState();
        v.parent = s.id;
        snapToBorder(v, s, center(v));
      } else if (at) v.parent = target;
      else if (!regionOwner.has(v.parent)) v.parent = topRegionAt(center(v));
      // A region has one initial, one shallow and one deep history pseudostate at most: a copy that would be a second is left out.
      if (!map.has(src.parent) && regionProblem([v], v.parent)) {
        map.delete(src.id);
        continue;
      }
      model.vertices.push(v);
      added.push(v);
    }
    if (!added.length) return;
    for (const src of data.transitions || []) {
      if (!map.has(src.source) || !map.has(src.target)) {
        map.delete(src.id);
        continue;
      }
      const t = JSON.parse(JSON.stringify(src));
      t.id = map.get(src.id);
      // Copied by an earlier version: its action was called effect.
      if (t.action === undefined && typeof t.effect === 'string') t.action = t.effect;
      delete t.effect;
      t.source = map.get(src.source);
      t.target = map.get(src.target);
      if (t.points) t.points = t.points.map((p) => ({ x: p.x + off.x, y: p.y + off.y }));
      model.transitions.push(t);
    }
    for (const v of added) if (v.anchors) v.anchors = v.anchors.map((a) => map.get(a)).filter(Boolean);
    reindex();
    const addedIds = new Set(added.map((v) => v.id));
    const roots = added.filter((v) => !ancestors(v).some((a) => addedIds.has(a.id)));
    for (const v of roots) fitInRegion(v, null, false);
    selection = new Set(roots.map((v) => v.id));
    commit({ props: true });
  }

  const isEditable = (el) => !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);

  document.addEventListener('copy', (e) => {
    if (isEditable(document.activeElement) || !model) return;
    const data = collectSelection();
    if (!data) return;
    e.clipboardData?.setData('text/plain', JSON.stringify(data));
    e.preventDefault();
    pasteCount = 0;
  });
  document.addEventListener('cut', (e) => {
    if (isEditable(document.activeElement) || !model) return;
    const data = collectSelection();
    if (!data) return;
    e.clipboardData?.setData('text/plain', JSON.stringify(data));
    e.preventDefault();
    pasteCount = 0;
    deleteSelection();
  });
  document.addEventListener('paste', (e) => {
    if (isEditable(document.activeElement) || !model) return;
    const text = e.clipboardData?.getData('text/plain');
    if (!text) return;
    try {
      const data = JSON.parse(text);
      if (data && data.fsmClipboard) {
        e.preventDefault();
        pasteData(data);
      }
    } catch {
      // not ours
    }
  });

  // ---------------------------------------------------------------- pointer
  function hitTarget(el) {
    const e = /** @type {Element} */ (el);
    const handle = e.closest('[data-handle]');
    if (handle) return { kind: 'handle', handle: handle.getAttribute('data-handle') };
    const wp = e.closest('[data-wp]');
    if (wp) {
      const [id, i] = String(wp.getAttribute('data-wp')).split(':');
      return { kind: 'wp', id, index: Number(i) };
    }
    const end = e.closest('[data-end]');
    if (end) {
      const [id, which] = String(end.getAttribute('data-end')).split(':');
      return { kind: 'end', id, end: which };
    }
    const label = e.closest('[data-label]');
    if (label) return { kind: 'label', id: label.getAttribute('data-label') };
    const item = e.closest('[data-id]');
    if (item) {
      const id = item.getAttribute('data-id');
      return { kind: V.has(id) ? 'vertex' : 'transition', id };
    }
    return { kind: 'empty' };
  }

  function vertexUnder(e) {
    for (const el of document.elementsFromPoint(e.clientX, e.clientY)) {
      const item = el.closest && el.closest('[data-id]');
      if (!item) continue;
      const id = item.getAttribute('data-id');
      if (V.has(id) || T.has(id)) return id;
    }
    return null;
  }

  /** The topmost state or pseudostate under the pointer, through transitions and comments. */
  function connectableUnder(e) {
    for (const el of document.elementsFromPoint(e.clientX, e.clientY)) {
      const item = el.closest && el.closest('[data-id]');
      const v = item && V.get(item.getAttribute('data-id'));
      if (v && v.type !== 'comment') return v.id;
    }
    return null;
  }

  /** Width of a composite state's contour, in screen pixels: a press there takes the state, as its title bar does. */
  const CONTOUR = 6;
  /** The element `id` under `p`, for a transition's end: none in the top state's regions, which are the empty canvas. */
  const endAt = (id, p) => (id && isTop(V.get(id)) && inRegionArea(V.get(id), p) ? null : id);
  /** Is `p` inside one of composite state `v`'s regions, away from its contour? There, a press is on empty canvas. */
  function inRegionArea(v, p) {
    const m = CONTOUR / view.zoom;
    return p.x > v.x + m && p.x < v.x + v.w - m && p.y < v.y + v.h - m && regionRects(v).some((r) => inRect(r, p));
  }

  /** Time and position of the last plain pointerdown, for double-click detection. */
  let lastDown = null;
  /** Longest time between the two clicks of a double-click, in ms. */
  const DOUBLE_CLICK = 500;
  /** The properties window an Alt+click on a submachine state opens once no second click made it a double-click. */
  let propsTimer = null;

  svg.addEventListener('pointerdown', (e) => {
    if (!model) return;
    svg.focus();
    commitInlineEdit();
    hideProblems();
    clearTimeout(propsTimer);
    propsTimer = null;
    const p = toWorld(e);
    let hit = hitTarget(e.target);

    if (e.button === 1 || e.button === 2 || spaceDown || tool) lastDown = null;
    if (e.button === 1 || e.button === 2 || spaceDown) {
      // A right-button press that doesn't move opens the context menu.
      drag = { kind: 'pan', sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y, right: e.button === 2 && !spaceDown, middle: e.button === 1 && !spaceDown, moved: false, start: p, target: e.target };
      svg.classList.add('panning');
      capture(e);
      e.preventDefault();
      return;
    }

    if (tool) {
      const def = TOOL_BY_ID.get(tool);
      if (tool === 'transition') {
        if (hit.kind === 'vertex' && endAt(hit.id, p)) {
          if (canStartFrom(V.get(hit.id))) startConnect(V.get(hit.id), p);
        } else toast('Start the transition on a state or pseudostate.');
      } else if (tool === 'region') {
        const s = hit.kind === 'vertex' ? V.get(hit.id) : stateAt(p, new Set());
        if (s && s.type === 'state') {
          if (s.submachine) toast('A submachine state cannot own regions.');
          else addRegion(s);
          toolDone();
        } else toast('Click a state to add a region to it.');
      } else if (def && def.create) {
        createVertex(tool, p);
      }
      e.preventDefault();
      return;
    }

    // A composite state moves by its title bar and its contour: its regions are empty canvas, for a selection band
    // and for a double-click adding a state; a click there (without a drag) takes the state.
    let area = null;
    if (hit.kind === 'vertex' && inRegionArea(V.get(hit.id), p)) {
      area = hit.id;
      hit = { kind: 'empty' };
    }

    // Alt+click on an element opens its properties in a window (on a state, once released without moving: Alt+drag
    // moves it off the grid; on a submachine state, once no second click made it an Alt+double-click).
    const altClick = e.button === 0 && e.altKey && !e.shiftKey && !e.ctrlKey && !e.metaKey && !tool;
    if (altClick && (hit.kind === 'transition' || hit.kind === 'label')) {
      lastDown = null;
      e.preventDefault();
      openPropsPop(hit.id, e.clientX, e.clientY);
      return;
    }

    // Double-clicks are detected here: the render below replaces the element under the pointer,
    // so the browser never fires dblclick on a diagram item.
    const dbl = e.button === 0 && lastDown && e.timeStamp - lastDown.time < DOUBLE_CLICK && Math.hypot(e.clientX - lastDown.x, e.clientY - lastDown.y) < 5;
    lastDown = dbl ? null : { time: e.timeStamp, x: e.clientX, y: e.clientY };
    if (dbl && altClick && hit.kind === 'vertex') {
      // Alt+double-click on a submachine state opens its submachine; on another element, it is an Alt+click.
      const v = V.get(hit.id);
      if (v.type === 'state' && v.submachine) {
        e.preventDefault();
        vscode.postMessage({ type: 'openSubmachine', href: v.submachine });
        return;
      }
    } else if (dbl && doubleClick(e, hit, p)) {
      e.preventDefault();
      return;
    }

    switch (hit.kind) {
      case 'handle': {
        if (hit.handle.startsWith('sep:')) {
          const k = hit.handle.lastIndexOf(':');
          const s = V.get(hit.handle.slice(4, k));
          const i = Number(hit.handle.slice(k + 1));
          if (s && i < s.regions.length - 1) {
            const undo = layoutSnapshot();
            keepRegionSizes(s);
            drag = { kind: 'region', v: s, i, start: p, size0: s.regions[i].size, snap: layoutSnapshot(), undo };
          }
          break;
        }
        const v = V.get([...selection][0]);
        if (!v) break;
        if (hit.handle.startsWith('resize-')) {
          const undo = layoutSnapshot();
          if ((v.regions || []).length) keepRegionSizes(v);
          drag = { kind: 'resize', corner: hit.handle.slice(7), v, start: p, x0: v.x, y0: v.y, w0: v.w, h0: v.h, snap: layoutSnapshot(), undo };
        }
        else startConnect(v, p);
        break;
      }
      case 'wp':
        drag = { kind: 'wp', t: T.get(hit.id), index: hit.index, undo: layoutSnapshot() };
        break;
      case 'end':
        drag = { kind: 'reconnect', t: T.get(hit.id), end: hit.end, cur: p, hover: null };
        break;
      case 'label': {
        const t = T.get(hit.id);
        selection = new Set([t.id]);
        drag = { kind: 'label', t, start: p, off0: { ...(t.labelOffset || { x: 0, y: 0 }) }, had: !!t.labelOffset, moved: false };
        renderProps();
        break;
      }
      case 'vertex':
      case 'transition': {
        const id = /** @type {string} */ (hit.id);
        const additive = e.shiftKey || e.metaKey || e.ctrlKey;
        let clickedSelected = false;
        if (additive) {
          if (selection.has(id)) selection.delete(id);
          else selection.add(id);
        } else if (!selection.has(id)) {
          selection = new Set([id]);
        } else clickedSelected = true;
        renderProps();
        if (hit.kind === 'vertex' && selection.has(id)) {
          startMove(p, e.altKey, clickedSelected ? id : null);
          if (altClick) drag.props = { id, x: e.clientX, y: e.clientY };
        }
        break;
      }
      default:
        if (!(e.shiftKey || e.metaKey || e.ctrlKey)) selection.clear();
        drag = { kind: 'band', start: p, cur: null, additive: e.shiftKey || e.metaKey || e.ctrlKey, base: new Set(selection), area, props: altClick ? { x: e.clientX, y: e.clientY } : null };
        renderProps();
    }
    if (drag) capture(e);
    render();
  });

  function capture(e) {
    try {
      svg.setPointerCapture(e.pointerId);
    } catch {
      // synthetic or already released pointer
    }
  }

  function startConnect(source, p) {
    drag = { kind: 'connect', source, cur: p, hover: null };
  }

  /**
   * Region a moved element is dropped into: the deepest one holding its whole box, when that is its own
   * region or lies inside it (an element never leaves its region by a drag); null to keep its region.
   */
  function dropRegionOf(v, exclude) {
    const r = regionHolding(v, exclude);
    return r && r.id !== v.parent && regionWithin(r.id, v.parent) ? r : null;
  }

  function startMove(p, noSnap, clickedId) {
    const moving = new Map();
    const roots = [];
    // The selected elements and the other members of their groups, which move with them.
    const picked = withGroupMates([...selection].map((id) => V.get(id)).filter(Boolean));
    const pickedIds = new Set(picked.map((v) => v.id));
    for (const v of picked) {
      if (ancestors(v).some((a) => pickedIds.has(a.id))) continue;
      roots.push(v);
      moving.set(v.id, v);
      for (const d of descendants(v)) moving.set(d.id, d);
    }
    const items = [...moving.values()].map((v) => ({ v, x0: v.x, y0: v.y }));
    const trans = model.transitions
      .filter((t) => t.points && t.points.length && moving.has(t.source) && moving.has(t.target))
      .map((t) => ({ t, pts0: t.points.map((q) => ({ ...q })) }));
    const boxes = new Map(roots.map((v) => [v.id, boxOf(v)]));
    drag = { kind: 'move', start: p, items, trans, roots, moving, moved: false, noSnap, clickedId, snap: layoutSnapshot(), boxes };
  }

  window.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const p = toWorld(e);
    switch (drag.kind) {
      case 'pan':
        if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 3) return;
        drag.moved = true;
        view.x = drag.vx + e.clientX - drag.sx;
        view.y = drag.vy + e.clientY - drag.sy;
        break;
      case 'move': {
        let dx = p.x - drag.start.x;
        let dy = p.y - drag.start.y;
        if (!drag.moved && Math.hypot(dx, dy) * view.zoom < 3) return;
        drag.moved = true;
        const lead = drag.roots[0];
        if (lead && !e.altKey && !isCP(lead)) {
          const it = drag.items.find((i) => i.v === lead);
          dx = snap(it.x0 + dx) - it.x0;
          dy = snap(it.y0 + dy) - it.y0;
        }
        // From the layout at the start: the regions grown for the previous position shrink back.
        restoreLayout(drag.snap);
        for (const it of drag.items) {
          it.v.x = it.x0 + dx;
          it.v.y = it.y0 + dy;
        }
        for (const tr of drag.trans) tr.t.points = tr.pts0.map((q) => ({ x: q.x + dx, y: q.y + dy }));
        // Connection points dragged on their own stay glued to their state's border.
        if (drag.roots.length === 1 && isCP(lead)) {
          const s = V.get(lead.parent);
          if (s) snapToBorder(lead, s, p);
        } else {
          for (const r of drag.roots) fitInRegion(r, drag.boxes.get(r.id), e.altKey);
        }
        const exclude = new Set(drag.moving.keys());
        // A region that would get a second initial or history pseudostate isn't offered.
        const into = lead && drag.roots.every((r) => !isCP(r)) ? dropRegionOf(dropBox(lead), exclude) : null;
        const accepted = into && !regionProblem(lead.group ? groupMembers(lead.group) : [lead], into.id) ? into : null;
        const rr = lead && drag.roots.every((r) => !isCP(r)) ? accepted || regionRects(regionOwner.get(lead.parent) || {}).find((r) => r.id === lead.parent) : null;
        drag.dropRegion = rr ? rr.id : null;
        drag.dropState = rr ? regionOwner.get(rr.id)?.id : null;
        break;
      }
      case 'resize': {
        restoreLayout(drag.snap);
        const v = drag.v;
        const start = boxOf(v);
        const west = drag.corner.includes('w');
        const north = drag.corner.includes('n');
        const dx = p.x - drag.start.x;
        const dy = p.y - drag.start.y;
        const n = (v.regions || []).length;
        const horizontal = v.regionLayout === 'horizontal';
        const minW = v.type === 'fork' || v.type === 'join' ? 6 : 40;
        let lim = n ? resizeLimits(v) : null;
        if (west) {
          // The right edge stays put.
          const right = drag.x0 + drag.w0;
          v.x = Math.min(right - minW, e.altKey ? drag.x0 + dx : snap(drag.x0 + dx));
          if (lim) v.x = Math.min(v.x, lim.left);
          v.w = right - v.x;
          // Side by side, the left edge resizes the first region.
          if (n > 1 && horizontal) v.regions[0].size -= v.x - drag.x0;
        } else {
          v.w = Math.max(minW, e.altKey ? drag.w0 + dx : snap(v.x + drag.w0 + dx) - v.x);
          if (lim) v.w = Math.max(v.w, lim.right - v.x);
        }
        // After the width: the wrapped text depends on it.
        if (n) {
          keepHeader(v);
          lim = resizeLimits(v);
        }
        const y1 = v.y;
        const h1 = v.h;
        const minH = v.type === 'fork' || v.type === 'join' ? 6 : v.type === 'state' ? headerHeight(v) + (n ? 20 : 6) : 30;
        if (north) {
          // The bottom edge stays put.
          const bottom = y1 + h1;
          v.y = Math.min(bottom - minH, e.altKey ? drag.y0 + dy : snap(drag.y0 + dy));
          if (lim) v.y = Math.min(v.y, lim.top);
          v.h = bottom - v.y;
          // Stacked, the top edge resizes the first region.
          if (n > 1 && !horizontal) v.regions[0].size -= v.y - y1;
        } else {
          v.h = Math.max(minH, e.altKey ? h1 + dy : snap(v.y + h1 + dy) - v.y);
          if (lim) v.h = Math.max(v.h, lim.bottom - v.y);
        }
        followBorder(v, start);
        fitInRegion(v, start, e.altKey);
        break;
      }
      case 'region': {
        // The line after region i: the region resizes, its state with it, and the later regions move.
        restoreLayout(drag.snap);
        const v = drag.v;
        const start = boxOf(v);
        const horizontal = v.regionLayout === 'horizontal';
        const r = regionRects(v)[drag.i];
        const from = horizontal ? r.x : r.y;
        const end0 = from + drag.size0;
        const delta = horizontal ? p.x - drag.start.x : p.y - drag.start.y;
        let end = end0 + (e.altKey ? delta : snap(delta));
        let min = from + MIN_REGION;
        const c = contentsBox(r.id);
        if (c) {
          const far = horizontal ? c.right : c.bottom;
          min = Math.max(min, Math.min(far + FIT_MARGIN, Math.max(end0, far)));
        }
        end = Math.max(end, min);
        resizeRegionEnd(v, drag.i, end - end0);
        followBorder(v, start);
        keepHeader(v);
        fitInRegion(v, start, e.altKey);
        break;
      }
      case 'connect':
        drag.cur = p;
        // Only where the connection can end: elsewhere it follows the pointer, and dropping it there draws nothing.
        drag.hover = drag.source.type === 'comment' ? anchorTargetUnder(e, p) : endAt(vertexUnder(e), p);
        if (drag.hover !== null && !canConnect(drag.source, drag.hover)) drag.hover = null;
        break;
      case 'reconnect': {
        drag.cur = p;
        const v = V.get(endAt(connectableUnder(e), p) || '');
        drag.hover = v && canReconnect(drag.t, drag.end, v) ? v.id : null;
        break;
      }
      case 'wp': {
        const q = e.altKey ? { x: p.x, y: p.y } : { x: snap(p.x), y: snap(p.y) };
        if (isLoop(drag.t)) moveLoopCorner(drag.t, V.get(drag.t.source), drag.index, q);
        else drag.t.points[drag.index] = q;
        break;
      }
      case 'label':
        drag.moved = true;
        drag.t.labelOffset = { x: Math.round(drag.off0.x + p.x - drag.start.x), y: Math.round(drag.off0.y + p.y - drag.start.y) };
        break;
      case 'band': {
        drag.cur = p;
        const r = normRect(drag.start, p);
        const next = new Set(drag.additive ? drag.base : []);
        for (const v of model.vertices) {
          if (isTop(v)) continue;
          if (v.x >= r.x && v.y >= r.y && v.x + v.w <= r.x + r.w && v.y + v.h <= r.y + r.h) next.add(v.id);
        }
        for (const t of model.transitions) if (next.has(t.source) && next.has(t.target)) next.add(t.id);
        selection = next;
        break;
      }
    }
    scheduleRender();
  });

  /** Ends the drag without committing it: what it changed goes back to how it was when it started. */
  function cancelDrag() {
    const d = drag;
    drag = null;
    svg.classList.remove('panning');
    if (d.undo || d.snap) restoreLayout(d.undo || d.snap);
    if (d.kind === 'label') {
      if (d.had) d.t.labelOffset = { ...d.off0 };
      else delete d.t.labelOffset;
    } else if (d.kind === 'pan') {
      view.x = d.vx;
      view.y = d.vy;
    } else if (d.kind === 'band') {
      selection = new Set(d.base);
      renderProps();
    }
  }

  window.addEventListener('pointerup', (e) => {
    if (!drag) return;
    const d = drag;
    drag = null;
    svg.classList.remove('panning');
    switch (d.kind) {
      case 'pan':
        saveView();
        render();
        if (d.right && !d.moved) showContextMenu(d.target, e.clientX, e.clientY);
        // A middle click (no drag) on an element opens its properties in a window, as Alt+click does.
        if (d.middle && !d.moved && !tool) {
          const hit = hitTarget(d.target);
          const v = hit.kind === 'vertex' ? V.get(hit.id) : null;
          if (v || hit.kind === 'transition' || hit.kind === 'label') openPropsPop(hit.id, e.clientX, e.clientY);
        }
        break;
      case 'move':
        if (!d.moved) {
          if (d.props) {
            const { id, x, y } = d.props;
            const v = V.get(id);
            if (v && v.type === 'state' && v.submachine) {
              propsTimer = setTimeout(() => {
                propsTimer = null;
                if (V.has(id)) openPropsPop(id, x, y);
              }, DOUBLE_CLICK);
              render();
            } else openPropsPop(id, x, y);
            break;
          }
          if (d.clickedId) {
            selection = new Set([d.clickedId]);
            renderProps();
          }
          render();
          break;
        }
        reindex();
        for (const v of d.roots) {
          if (isCP(v)) continue;
          const exclude = new Set(d.moving.keys());
          if (v.group) {
            // A group drops as a whole: into the region that holds all its members, or nowhere.
            if (v !== d.roots.find((r) => r.group === v.group)) continue;
            const rr = dropRegionOf(dropBox(v), exclude);
            if (rr && !regionProblem(groupMembers(v.group), rr.id)) {
              const problem = moveProblem(new Map(groupMembers(v.group).map((m) => [m, rr.id])));
              if (problem) toast(problem);
              else for (const m of groupMembers(v.group)) m.parent = rr.id;
            }
            continue;
          }
          const rr = dropRegionOf(v, exclude);
          if (rr && !regionProblem([v], rr.id)) {
            const problem = rr.id !== v.parent ? moveProblem(new Map([[v, rr.id]])) : null;
            if (problem) toast(problem);
            else v.parent = rr.id;
          }
        }
        commit({ props: true });
        break;
      case 'resize':
      case 'region':
      case 'wp':
        commit();
        break;
      case 'label':
        if (d.moved) commit();
        else render();
        break;
      case 'connect': {
        const target = d.source.type === 'comment' ? anchorTargetUnder(e, toWorld(e)) : endAt(vertexUnder(e), toWorld(e));
        if (target !== null && canConnect(d.source, target)) connect(d.source, target);
        else render();
        toolDone();
        break;
      }
      case 'reconnect': {
        const v = V.get(endAt(connectableUnder(e), toWorld(e)) || '');
        if (v && canReconnect(d.t, d.end, v)) reconnect(d.t, d.end, v);
        else render();
        break;
      }
      case 'band':
        // A click in a composite state's area (no band drawn): the state, as a click on it.
        if (d.area && (!d.cur || Math.hypot(d.cur.x - d.start.x, d.cur.y - d.start.y) * view.zoom < 3) && V.has(d.area)) {
          if (d.props) {
            openPropsPop(d.area, d.props.x, d.props.y);
            break;
          }
          selection = new Set(d.base);
          if (!d.additive) selection = new Set([d.area]);
          else if (selection.has(d.area)) selection.delete(d.area);
          else selection.add(d.area);
        }
        renderProps();
        render();
        break;
    }
  });

  /** Double-click actions; returns false when the target has none. */
  function doubleClick(e, hit, p) {
    if (hit.kind === 'wp') {
      const t = T.get(hit.id);
      if (isLoop(t)) delete t.points; // back to the default loop
      else t.points.splice(hit.index, 1);
      if (t.points && !t.points.length) delete t.points;
      commit();
    } else if (hit.kind === 'label') {
      startInlineEdit(hit.id);
    } else if (hit.kind === 'transition') {
      const t = T.get(hit.id);
      if (isLoop(t)) return false; // a self-transition loop has no bend points but its corners
      addWaypoint(t, p);
    } else if (hit.kind === 'vertex') {
      startInlineEdit(hit.id);
    } else if (hit.kind === 'empty') {
      createVertex('state', p);
    } else return false;
    return true;
  }

  function addWaypoint(t, p) {
    const pts = route(t);
    if (!pts) return;
    const hook = hookLength(t);
    if (!t.points || !t.points.length) t.points = pts.slice(1 + hook, -1).map((q) => ({ x: Math.round(q.x), y: Math.round(q.y) }));
    const full = route(t);
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < full.length - 1; i++) {
      const dd = distToSegment(p, full[i], full[i + 1]);
      if (dd < bestD) {
        bestD = dd;
        best = i;
      }
    }
    // A segment of the hook (or the one leaving it) puts the new point first.
    t.points.splice(Math.max(0, best - hook), 0, { x: snap(p.x), y: snap(p.y) });
    selection = new Set([t.id]);
    commit({ props: true });
  }

  // A mouse wheel zooms around the pointer and a horizontal scroll (tilt wheel) pans; a trackpad
  // pans in both directions and pinches (Ctrl+wheel) to zoom. Browsers don't say which device sent
  // a wheel event, so one event that looks like a trackpad's makes its burst of events (no gap over
  // 250 ms) a trackpad scroll. Firefox reports a mouse wheel in lines. Chromium and WebKit also
  // give the legacy wheelDelta (wheel notches × 120): on macOS a trackpad's is exactly -3 times its
  // pixel delta, and elsewhere a mouse wheel moves whole notches while a touchpad doesn't.
  const macWheel = /Mac/.test(navigator.platform || navigator.userAgent);
  let wheelBurstEnd = 0;
  let wheelTrackpad = false;
  function isTrackpadWheel(/** @type {WheelEvent} */ e) {
    if (e.deltaMode !== 0) return false;
    if (e.deltaX && e.deltaY) return true;
    const w = /** @type {any} */ (e);
    const wx = w.wheelDeltaX || 0;
    const wy = w.wheelDeltaY || 0;
    if (!wx && !wy) return true;
    return macWheel ? wx === -3 * e.deltaX && wy === -3 * e.deltaY : wx % 120 !== 0 || wy % 120 !== 0;
  }

  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = svg.getBoundingClientRect();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? r.height : 1;
    const dx = e.deltaX * unit;
    const dy = e.deltaY * unit;
    if (e.timeStamp > wheelBurstEnd) wheelTrackpad = false;
    wheelBurstEnd = e.timeStamp + 250;
    if (isTrackpadWheel(e)) wheelTrackpad = true;
    if (e.ctrlKey || (macWheel && e.metaKey)) {
      // Pinch (Chromium sends it as Ctrl+wheel), Ctrl+wheel, or Cmd+wheel on macOS, where the
      // system keeps Ctrl+scroll for its own zoom: clamped so that a mouse notch doesn't jump.
      if (dy) zoomAt(Math.exp(-clamp(dy, -25, 25) * 0.01), e.clientX - r.left, e.clientY - r.top);
    } else if (wheelTrackpad) {
      view.x -= dx;
      view.y -= dy;
      saveView();
      scheduleRender();
    } else if (Math.abs(dx) > Math.abs(dy)) {
      view.x -= dx;
      saveView();
      scheduleRender();
    } else if (dy) {
      zoomAt(Math.exp(-dy * 0.0022), e.clientX - r.left, e.clientY - r.top);
    }
  }, { passive: false });

  svg.addEventListener('contextmenu', (e) => e.preventDefault());

  // Drag & drop from the toolbox
  wrap.addEventListener('dragover', (e) => {
    if (e.dataTransfer && [...e.dataTransfer.types].includes('application/x-fsm-tool')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }
  });
  wrap.addEventListener('drop', (e) => {
    const id = e.dataTransfer?.getData('application/x-fsm-tool');
    if (!id || !model || !toolAllowed(id)) return;
    e.preventDefault();
    createVertex(id, toWorld(e));
  });

  // ---------------------------------------------------------------- keyboard
  function selectAll() {
    selection = new Set(model.vertices.filter((v) => !isTop(v)).map((v) => v.id));
    renderProps();
    render();
  }

  // VS Code's Edit › Select All runs the page's select-all in a focused webview, which starts with a selectstart
  // event; one that starts while a button is down is a text selection made with the mouse.
  let buttonsDown = 0;
  window.addEventListener('pointerdown', (e) => (buttonsDown = e.buttons), true);
  window.addEventListener('pointerup', (e) => (buttonsDown = e.buttons), true);
  document.addEventListener('selectstart', (e) => {
    const active = document.activeElement;
    if (buttonsDown || isEditable(active) || (active && propsPop?.el.contains(active)) || !model) return;
    e.preventDefault();
    selectAll();
  });

  window.addEventListener('keydown', (e) => {
    if (isEditable(/** @type {Element} */ (e.target)) || propsPop?.el.contains(/** @type {Node} */ (e.target)) || !model) return;
    const mod = e.metaKey || e.ctrlKey;
    if (e.key === ' ' && !spaceDown) {
      spaceDown = true;
      svg.classList.add('space');
      e.preventDefault();
      return;
    }
    if (mod) {
      const k = e.key.toLowerCase();
      if (k === 'a') {
        selectAll();
        e.preventDefault();
      } else if (k === 'd') {
        const data = collectSelection();
        if (data) {
          pasteCount = 0;
          pasteData(data);
        }
        e.preventDefault();
      } else if (k === '=' || k === '+') {
        zoomCenter(1.2);
        e.preventDefault();
      } else if (k === '-') {
        zoomCenter(1 / 1.2);
        e.preventDefault();
      } else if (k === '0') {
        fit();
        e.preventDefault();
      }
      return;
    }
    switch (e.key) {
      case 'Delete':
      case 'Backspace':
        deleteSelection();
        e.preventDefault();
        return;
      case 'Escape':
        if (drag) {
          cancelDrag();
          render();
        } else if (tool) setTool(null);
        else {
          selection.clear();
          renderProps();
          render();
        }
        hideProblems();
        return;
      case 'Enter':
      case 'F2':
        if (selection.size === 1) {
          startInlineEdit([...selection][0]);
          e.preventDefault();
        }
        return;
      case 'f':
        fit();
        return;
      case 'g':
        toggleGroup();
        return;
      case 'v':
        setTool(null);
        return;
    }
    const byKey = [...TOOL_BY_ID.values()].find((t) => t.key === e.key.toLowerCase());
    if (byKey && !e.altKey) setTool(byKey.id, e.shiftKey);
  });
  window.addEventListener('keyup', (e) => {
    if (e.key === ' ') {
      spaceDown = false;
      svg.classList.remove('space');
    }
  });
  window.addEventListener('blur', () => {
    spaceDown = false;
    svg.classList.remove('space');
  });

  // ---------------------------------------------------------------- inline editing
  let inline = null;

  function startInlineEdit(id) {
    commitInlineEdit();
    reindex();
    const v = V.get(id);
    const t = T.get(id);
    if (!v && !t) return;
    if (v && v.type === 'connectionPointRef') {
      propsEl.querySelector('select')?.focus();
      return;
    }
    if (v && PSEUDO.has(v.type) && v.type !== 'entryPoint' && v.type !== 'exitPoint' && v.type !== 'choice' && v.type !== 'junction' && v.type !== 'fork' && v.type !== 'join') {
      // Unnamed markers: open the properties panel instead.
      propsEl.querySelector('input')?.focus();
      return;
    }
    let box;
    let value;
    let multiline = false;
    if (v) {
      if (v.type === 'comment') {
        box = { x: v.x, y: v.y, w: v.w, h: v.h };
        value = v.text ?? '';
        multiline = true;
      } else if (v.type === 'state') {
        const atTop = (v.regions || []).length || activityLines(v).length;
        const y = atTop ? v.y + (v.stereotype ? 14 : 2) : v.y + v.h / 2 - 12 + (v.stereotype ? 6 : 0);
        box = { x: v.x + 4, y, w: v.w - 8, h: 24 };
        value = shown(v.name);
      } else {
        box = { x: v.x + v.w / 2 - 60, y: v.y + v.h + 2, w: 120, h: 22 };
        value = shown(v.name);
      }
    } else {
      const pts = route(t);
      if (!pts) return;
      const lp = labelPos(t, pts);
      box = { x: lp.anchor === 'end' ? lp.x - 220 : lp.anchor === 'start' ? lp.x : lp.x - 110, y: lp.y - 16, w: 220, h: 22 };
      value = transitionLabel(t);
    }
    const el = document.createElement(multiline ? 'textarea' : 'input');
    el.className = 'inline-edit';
    el.value = value;
    el.style.left = `${box.x * view.zoom + view.x}px`;
    el.style.top = `${box.y * view.zoom + view.y}px`;
    el.style.width = `${Math.max(80, box.w * view.zoom)}px`;
    el.style.height = `${Math.max(22, box.h * view.zoom)}px`;
    if (t) el.placeholder = model.kind === 'protocol' ? '[isReady()] event / [isDone()]' : 'event, after(2s) [isReady()] / doIt()';
    wrap.appendChild(el);
    inline = { el, id, cancelled: false };
    el.focus();
    el.select();
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        inline.cancelled = true;
        commitInlineEdit();
        svg.focus();
      } else if (e.key === 'Enter' && (!multiline || e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        // Keep editing when the label breaks the grammar.
        if (commitInlineEdit(true)) svg.focus();
      }
      e.stopPropagation();
    });
    el.addEventListener('blur', () => commitInlineEdit());
  }

  /** Applies the inline editor. Returns false when it stays open because of an invalid label. */
  function commitInlineEdit(fromKey = false) {
    if (!inline) return true;
    const { el, id, cancelled } = inline;
    const v = V.get(id);
    const t = T.get(id);
    if (t && !cancelled && model && transitionLabel(t) !== el.value.trim()) {
      const text = el.value;
      const done = labelChange(t, text);
      // The transition as the model has it once the grammar answers (the model may have been reloaded meanwhile).
      const apply = (r) => {
        const x = T.get(id);
        if (!x || !model) return;
        r.apply(x);
        commit({ props: true });
      };
      if (fromKey) {
        // Enter: the box stays open until the grammar answers, and when the label breaks it.
        void done.then((r) => {
          if (!inline || inline.el !== el) return;
          if (r.error) {
            el.classList.add('invalid');
            el.title = r.error;
            toast(r.error);
            return;
          }
          inline = null;
          el.remove();
          apply(r);
          svg.focus();
        });
        return false;
      }
      inline = null;
      el.remove();
      void done.then((r) => (r.error ? toast(`Label not changed. ${r.error}`) : apply(r)));
      return true;
    }
    inline = null;
    el.remove();
    if (cancelled || !model) return true;
    if (v) {
      if (v.type === 'comment') {
        if (v.text === el.value) return true;
        v.text = el.value;
      } else {
        if (shown(v.name) === el.value.trim()) return true;
        const ok = nameCheck(v)(el.value);
        if (!ok.ok) {
          toast(`Name not changed. ${ok.error}`);
          return true;
        }
        v.name = ok.value;
      }
    } else {
      return true;
    }
    commit({ props: true });
    return true;
  }

  // ---------------------------------------------------------------- properties panel
  function h(tag, attrs = {}, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'className') el.className = v;
      else if (v !== undefined && v !== null && v !== false) el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children.flat()) if (c != null) el.append(c);
    return el;
  }

  function textField(label, value, onChange, opts = {}) {
    const input = opts.multiline
      ? h('textarea', { rows: opts.rows || 3, placeholder: opts.placeholder || '' })
      : h('input', { type: 'text', placeholder: opts.placeholder || '' });
    input.value = value ?? '';
    const error = h('div', { className: 'field-error' });
    input.addEventListener('change', async () => {
      if (!opts.check) {
        onChange(input.value);
        return;
      }
      // Refuse text that breaks the grammar; keep it in the field so it can be fixed.
      const r = await opts.check(input.value);
      if (!r.ok) {
        input.classList.add('invalid');
        error.textContent = r.error;
        return;
      }
      input.classList.remove('invalid');
      error.textContent = '';
      input.value = Array.isArray(r.value) ? r.value.join(', ') : r.value;
      onChange(r.value);
    });
    if (!opts.multiline) {
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') input.blur();
      });
    }
    const head = opts.color
      ? h('div', { className: 'field-head' }, h('label', {}, label), colorButton(opts.color.value, opts.color.onChange, `Color of ${opts.color.what}`))
      : h('label', {}, label);
    return h('div', { className: 'field' }, head, input, error);
  }

  // ---------------------------------------------------------------- properties window
  /** The floating properties window opened from the context menu or with Alt+click: `id` is the element it shows, null for the machine. */
  let propsPop = null;
  document.addEventListener('pointerdown', (e) => {
    const target = /** @type {Node} */ (e.target);
    if (propsPop && !propsPop.el.contains(target) && !colorPop?.contains(target) && !contextMenu?.contains(target)) closePropsPop();
  }, true);
  document.addEventListener('keydown', (e) => {
    // Registered before the context menu and color picker handlers, which close themselves first.
    const target = /** @type {Element} */ (e.target);
    if (propsPop && e.key === 'Escape' && !contextMenu && !colorPop && (propsPop.el.contains(target) || !isEditable(target))) {
      e.stopPropagation();
      closePropsPop();
      svg.focus();
    }
  }, true);

  /** Opens the properties of element `id` (null: the machine) in a window at (cx, cy), selecting the element. */
  function openPropsPop(id, cx, cy) {
    closePropsPop();
    selection = id ? new Set([id]) : new Set();
    const close = h('button', { className: 'tbtn', title: 'Close (Esc)', onclick: () => closePropsPop() });
    close.innerHTML = ICONS.close;
    const body = h('div', { className: 'props' });
    const el = h('div', { className: 'props-pop', role: 'dialog', 'aria-label': 'Properties', tabindex: '-1' },
      h('div', { className: 'side-head' }, h('span', {}, 'Properties'), close), body);
    propsPop = { el, body, id };
    document.body.append(el);
    renderProps();
    render();
    const w = el.offsetWidth;
    const top = clamp(cy, 4, Math.max(4, window.innerHeight - el.offsetHeight - 4));
    el.style.left = `${clamp(cx, 4, Math.max(4, window.innerWidth - w - 4))}px`;
    el.style.top = `${top}px`;
    el.style.maxHeight = `${window.innerHeight - top - 4}px`;
    el.focus();
  }

  function closePropsPop() {
    if (!propsPop) return;
    const { el } = propsPop;
    propsPop = null;
    // Apply the field being edited (its change event) before the window goes away.
    const active = /** @type {HTMLElement} */ (document.activeElement);
    if (active && el.contains(active)) active.blur();
    el.remove();
  }

  // ---------------------------------------------------------------- context menu
  let contextMenu = null;
  /** Clipboard of the context menu: its last read (by request number), and the menu's Paste item. */
  const clipboard = { request: 0, data: null, button: null };

  function clipboardCopy(cut) {
    const data = collectSelection();
    if (!data) return;
    vscode.postMessage({ type: 'clipboardWrite', text: JSON.stringify(data) });
    pasteCount = 0;
    if (cut) deleteSelection();
  }

  /** The selected elements (without a selected ancestor) and their groups, when they all lie in a region of a composite state other than the top one. */
  function leavingElements() {
    const roots = withGroupMates(selectionRoots());
    if (!roots.length || !roots.every((v) => !isCP(v) && !isTop(v) && !isTop(regionOwner.get(v.parent)))) return [];
    // Not when a region would get a second initial or history pseudostate.
    const into = new Map();
    for (const v of roots) {
      const r = regionOwner.get(v.parent).parent;
      into.set(r, [...(into.get(r) || []), v]);
    }
    return [...into].some(([r, vs]) => regionProblem(vs, r)) ? [] : roots;
  }
  const canLeaveParent = () => leavingElements().length > 0;

  /** Moves the selected elements up one level, out of their composite state, without moving them on the diagram. */
  function leaveParent() {
    const roots = leavingElements();
    if (!roots.length) return;
    const problem = moveProblem(new Map(roots.map((v) => [v, regionOwner.get(v.parent).parent])));
    if (problem) {
      toast(problem);
      return;
    }
    for (const v of roots) v.parent = regionOwner.get(v.parent).parent;
    commit({ props: true });
  }

  /**
   * Extract to Submachine: the extension checks the selection (src/extract.ts) when the context menu opens,
   * which enables the menu item or puts the reason it can't in its tooltip. On a click, it asks for the new
   * machine's name and makes the change.
   */
  const extractCheck = { request: 0, button: null };

  function extractSelection() {
    vscode.postMessage({ type: 'extract', ids: [...selection], text: JSON.stringify(model) });
  }

  // ---------------------------------------------------------------- groups
  /** Members of group `id`, in file order. */
  const groupMembers = (id) => (id ? model.vertices.filter((v) => v.group === id) : []);

  /** Box around vertices `vs`, or null when there are none. */
  function unionBox(vs) {
    if (!vs.length) return null;
    const x = Math.min(...vs.map((v) => v.x));
    const y = Math.min(...vs.map((v) => v.y));
    return { x, y, w: Math.max(...vs.map((v) => v.x + v.w)) - x, h: Math.max(...vs.map((v) => v.y + v.h)) - y };
  }

  /** `vs` with the other members of their groups, each once. */
  function withGroupMates(vs) {
    const out = new Map(vs.map((v) => [v.id, v]));
    for (const v of vs) for (const m of groupMembers(v.group)) if (!out.has(m.id)) out.set(m.id, m);
    return [...out.values()];
  }

  /** The box a moved element drops by: with a group, the box around all its members. */
  function dropBox(v) {
    return { ...(v.group ? unionBox(groupMembers(v.group)) : boxOf(v)), parent: v.parent };
  }

  /**
   * The elements a Group makes one group of: the selected ones and their groups' other members, when there
   * are at least two, in one region, none on a state's border, and they aren't already one group.
   */
  function groupable() {
    const vs = withGroupMates(selectionRoots());
    if (vs.length < 2 || vs.some((v) => isCP(v) || v.parent !== vs[0].parent)) return [];
    return vs[0].group && vs.every((v) => v.group === vs[0].group) ? [] : vs;
  }
  const canGroup = () => groupable().length > 0;
  const canUngroup = () => [...selection].some((id) => V.get(id)?.group);

  function groupSelection() {
    const vs = groupable();
    if (!vs.length) return;
    const id = uid('g');
    for (const v of vs) v.group = id;
    commit({ props: true });
  }

  /** Dissolves the groups of the selected elements. */
  function ungroupSelection() {
    const ids = new Set([...selection].map((id) => V.get(id)?.group).filter(Boolean));
    if (!ids.size) return;
    for (const v of model.vertices) if (ids.has(v.group)) delete v.group;
    commit({ props: true });
  }

  /** G: ungroups the selection when an element of it is in a group, groups it otherwise. */
  function toggleGroup() {
    if (canUngroup()) ungroupSelection();
    else if (canGroup()) groupSelection();
    else toast('Select two or more elements in the same region to group them.');
  }

  /**
   * Drops the group memberships the diagram can't show, as normalizeGroups (src/model.ts) does: on a state's
   * border, of the top state, outside the region of the group's first member, or in a group of one.
   */
  function cleanGroups() {
    const parents = new Map();
    const counts = new Map();
    for (const v of model.vertices) {
      if (typeof v.group !== 'string' || !v.group || isCP(v) || isTop(v)) {
        delete v.group;
        continue;
      }
      const parent = parents.get(v.group);
      if (parent === undefined) parents.set(v.group, v.parent);
      else if (parent !== v.parent) {
        delete v.group;
        continue;
      }
      counts.set(v.group, (counts.get(v.group) || 0) + 1);
    }
    for (const v of model.vertices) if (v.group && counts.get(v.group) < 2) delete v.group;
  }

  function closeContextMenu() {
    if (contextMenu) contextMenu.remove();
    contextMenu = null;
  }
  document.addEventListener('pointerdown', (e) => {
    if (contextMenu && !contextMenu.contains(/** @type {Node} */ (e.target))) closeContextMenu();
  }, true);
  document.addEventListener('keydown', (e) => {
    if (contextMenu && e.key === 'Escape') {
      e.stopPropagation();
      closeContextMenu();
    }
  }, true);
  window.addEventListener('blur', closeContextMenu);

  /**
   * The menu of a right-click on an element or on empty canvas (`target`, the element pressed), as the top state is.
   * A right-click on an element selects it unless it is already selected.
   */
  function showContextMenu(target, cx, cy) {
    closeContextMenu();
    if (tool) return;
    const hit = hitTarget(target);
    const on = hit.kind === 'vertex' || hit.kind === 'transition' || hit.kind === 'label' || hit.kind === 'wp' ? hit.id
      : hit.kind === 'handle' && selection.size === 1 ? [...selection][0]
      : null;
    const id = isTop(V.get(on)) ? null : on;
    if (id && !selection.has(id)) {
      selection = new Set([id]);
      renderProps();
      render();
    }
    const item = (label, onclick, disabled = false) =>
      h('button', {
        className: 'ctx-item',
        role: 'menuitem',
        disabled,
        onclick: () => {
          closeContextMenu();
          onclick();
        },
      }, label);
    const items = [];
    const sep = () => h('div', { className: 'ctx-sep', role: 'separator' });
    const v = id ? V.get(id) : null;
    if (v && !isCP(v)) {
      const canAlign = alignable().length >= 2;
      items.push(
        item('Align Horizontally', () => align(v.id, true), !canAlign),
        item('Align Vertically', () => align(v.id, false), !canAlign),
        sep(),
      );
    }
    if (v && !isCP(v)) items.push(item('Group', groupSelection, !canGroup()), item('Ungroup', ungroupSelection, !canUngroup()), sep());
    if (canLeaveParent()) items.push(item('Leave Parent', leaveParent), sep());
    if (v && !isCP(v)) {
      // Enabled once the extension has checked the selection.
      const extract = item('Extract to Submachine…', extractSelection, true);
      const requestId = ++extractCheck.request;
      extractCheck.button = extract;
      vscode.postMessage({ type: 'extractCheck', requestId, ids: [...selection], text: JSON.stringify(model) });
      items.push(extract, sep());
    }
    const at = toWorld({ clientX: cx, clientY: cy });
    const copyable = !!collectSelection();
    const paste = item('Paste', () => pasteData(clipboard.data, at), true);
    items.push(
      item('Cut', () => clipboardCopy(true), !copyable),
      item('Copy', () => clipboardCopy(false), !copyable),
      paste,
      sep(),
    );
    // Paste is offered once the extension has read the clipboard.
    const requestId = ++clipboard.request;
    clipboard.data = null;
    clipboard.button = paste;
    vscode.postMessage({ type: 'clipboardRead', requestId });
    if (id) items.push(item('Delete', deleteSelection), sep());
    items.push(item('Properties…', () => openPropsPop(id, cx, cy)));
    contextMenu = h('div', { className: 'ctx-menu', role: 'menu' }, ...items);
    contextMenu.addEventListener('contextmenu', (e) => e.preventDefault());
    document.body.append(contextMenu);
    const mw = contextMenu.offsetWidth;
    const mh = contextMenu.offsetHeight;
    contextMenu.style.left = `${clamp(cx, 4, window.innerWidth - mw - 4)}px`;
    contextMenu.style.top = `${cy + mh + 4 > window.innerHeight ? Math.max(4, cy - mh) : cy}px`;
  }

  // ---------------------------------------------------------------- color picker
  let colorPop = null;
  let colorAnchor = null;
  function closeColorPopover() {
    if (colorPop) colorPop.remove();
    colorPop = null;
    colorAnchor = null;
  }
  document.addEventListener('mousedown', (e) => {
    const target = /** @type {Node} */ (e.target);
    if (colorPop && !colorPop.contains(target) && !colorAnchor?.contains(target)) closeColorPopover();
  }, true);
  document.addEventListener('keydown', (e) => {
    if (colorPop && e.key === 'Escape') {
      e.stopPropagation();
      closeColorPopover();
    }
  }, true);

  /** A swatch showing `value` (null: the default color) that opens a palette; `onChange` gets a color or null. */
  function colorButton(value, onChange, title) {
    const btn = h('button', { className: `swatch-btn${value ? '' : ' none'}`, title, style: value ? `background:${value}` : null });
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      if (colorPop && colorAnchor === btn) return closeColorPopover();
      openColorPopover(btn, value, title, onChange);
    });
    return btn;
  }

  function openColorPopover(anchor, value, title, onChange) {
    closeColorPopover();
    const pick = (c) => {
      closeColorPopover();
      if (c !== value) onChange(c);
    };
    const custom = h('input', { type: 'color', title: 'Custom color' });
    custom.value = value || '#0090ff';
    custom.addEventListener('change', () => pick(custom.value.toLowerCase()));
    colorPop = h('div', { className: 'color-pop', role: 'dialog', 'aria-label': title },
      h('div', { className: 'color-pop-title' }, title),
      h('div', { className: 'color-pop-grid' }, ...PALETTE.map((c) =>
        h('button', { className: `swatch${c === value ? ' current' : ''}`, title: c, style: `background:${c}`, onclick: () => pick(c) }))),
      h('div', { className: 'color-pop-row' },
        h('label', { className: 'color-custom', title: 'Custom color' }, custom, 'Custom…'),
        h('button', { className: 'pbtn', onclick: () => pick(null), disabled: !value }, 'Default')),
    );
    colorAnchor = anchor;
    colorPop.addEventListener('keydown', (e) => e.stopPropagation()); // keep diagram shortcuts out of the palette
    document.body.append(colorPop);
    const r = anchor.getBoundingClientRect();
    const pw = colorPop.offsetWidth;
    const ph = colorPop.offsetHeight;
    colorPop.style.left = `${clamp(r.right - pw, 4, window.innerWidth - pw - 4)}px`;
    colorPop.style.top = `${r.bottom + 4 + ph > window.innerHeight ? Math.max(4, r.top - ph - 4) : r.bottom + 4}px`;
  }

  /** Sets (or with null, clears) the color of `e`, or of its item `key`. */
  function setColor(e, key, c) {
    if (!key) {
      if (c) e.color = c;
      else delete e.color;
    } else {
      const items = { ...(e.itemColors || {}) };
      if (c) items[key] = c;
      else delete items[key];
      if (Object.keys(items).length) e.itemColors = items;
      else delete e.itemColors;
    }
    commit({ props: true });
  }
  const colorOpt = (e, key, what) => ({ value: colorOf(key ? e.itemColors && e.itemColors[key] : e.color), what, onChange: (c) => setColor(e, key, c) });

  /** The row of the element's own color (`key` null), or of its item `key`, named `label`. */
  function colorField(e, what, key = null, label = 'Color') {
    const o = colorOpt(e, key, what);
    return h('div', { className: `field row color-field${label === 'Color' ? '' : ' wide'}` },
      h('label', {}, label),
      colorButton(o.value, o.onChange, `${label} of ${what}`),
      h('span', { className: 'muted' }, o.value || 'Default'));
  }

  const CHECK = {
    actions: (s) => checkText('actions', s),
    condition: (s) => checkText('condition', s),
    triggers: (s) => checkText('triggers', s),
    events: (s) => checkText('events', s),
    name: (s) => checkText('name', s),
  };

  function selectField(label, value, options, onChange) {
    const sel = h('select', {}, ...options.map(([v, l]) => h('option', { value: v }, l)));
    sel.value = value;
    sel.addEventListener('change', () => onChange(sel.value));
    return h('div', { className: 'field' }, h('label', {}, label), sel);
  }


  function issuesFor(...ids) {
    const list = ids.flatMap((id) => issuesById.get(id) || []);
    if (!list.length) return null;
    return h('div', {}, h('h4', {}, 'Problems'), ...list.map((i) => h('div', { className: `issue ${i.severity}` }, i.message)));
  }

  /** Rebuilds the side panel, and the properties window if it still shows the selection. */
  function renderProps() {
    closeColorPopover();
    if (model) reindex();
    if (propsPop) {
      const id = propsPop.id;
      const shown = id ? selection.size === 1 && selection.has(id) && (V.has(id) || T.has(id)) : selection.size === 0;
      if (!model || !shown) closePropsPop();
    }
    try {
      for (const el of propsPop ? [propsPane, propsPop.body] : [propsPane]) {
        propsEl = el;
        el.innerHTML = '';
        if (model) buildProps();
      }
    } finally {
      propsEl = propsPane;
    }
  }

  function buildProps() {
    const ids = [...selection];
    // In a diff or merge: what changed in the selected element.
    const lines = diff && ids.length === 1 ? diff.details[ids[0]] : null;
    if (lines && lines.length) {
      propsEl.append(h('h4', {}, diff.role === 'result' || diff.role === 'incoming' || diff.role === 'current' ? 'Differs between the two sides' : 'Changes'), ...lines.map((l) => h('div', { className: 'diff-line' }, l)));
    }
    if (ids.length > 1) {
      propsEl.append(
        h('h3', {}, `${ids.length} elements selected`),
        h('p', { className: 'muted' }, 'Drag to move them together. Ctrl/Cmd+D duplicates, Ctrl/Cmd+C and V copy between diagrams.'),
      );
      return;
    }
    if (ids.length === 1 && V.has(ids[0]) && !isTop(V.get(ids[0]))) return vertexProps(V.get(ids[0]));
    if (ids.length === 1 && T.has(ids[0])) return transitionProps(T.get(ids[0]));
    machineProps();
  }

  /** The properties of the state machine, shown when nothing or its top state is selected: its own, then its top state's. */
  function machineProps() {
    const top = topState();
    const set = (k) => (val) => {
      model[k] = val;
      commit();
    };
    propsEl.append(
      h('h3', {}, 'State Machine'),
      textField('Name', top.name, (val) => {
        top.name = val;
        commit();
      }, { check: nameCheck(top) }),
      // Chosen when the machine is created.
      h('div', { className: 'field' }, h('label', {}, 'Kind'), h('div', { className: 'muted' }, model.kind === 'protocol' ? 'Protocol state machine' : 'Behavioral state machine')),
      textField('Context', model.context, set('context'), { check: CHECK.name, placeholder: 'e.g. DoorController' }),
      textField('Documentation', model.documentation, set('documentation'), { multiline: true, rows: 4 }),
    );
    colorFields(top, 'the state machine');
    stateProps(top);
    const mi = issuesFor('', top.id);
    if (mi) propsEl.append(mi);
    propsEl.append(
      h('h4', {}, 'Tips'),
      h('div', { className: 'muted', }, ...[
        ['Double-click', 'empty canvas to add a state; a name or label to edit it.'],
        ['Drag', 'the ⊕ handle of a selected element to draw a transition.'],
        ['Double-click', 'a transition to add a bend point, a bend point to remove it.'],
        ['Alt+click', '(or middle-click) an element to edit its properties in a window; Alt+double-click a submachine state to open its machine.'],
        ['Drag', 'an end of a selected transition onto another element to reconnect it.'],
        ['Drag', 'a corner of a selected self-transition to reshape its loop; the far corner moves it to another corner of the state.'],
        ['Drop', 'an element entirely inside a region to nest it. It then stays in its region, which grows to hold it; right-click › Leave Parent takes it out.'],
        ['Drag', 'the line between two regions to resize the region before it.'],
        ['Drag', 'a composite state by its title bar or its border; dragging inside its regions selects what it encloses, a click there selects the state.'],
        ['Right-drag', 'Space+drag, middle-drag or two fingers pan; the wheel or a pinch zooms; F fits.'],
        ['Shift+click', 'a tool keeps it active.'],
        ['Label syntax', model.kind === 'protocol' ? '[isReady()] event / [isDone()]' : 'event, after(2s) [isReady() && !isBusy()] / doIt(); log()'],
        ['Behaviors', 'are calls without arguments, e.g. start(); there are no variables.'],
        ['Time', 'after(500ms), after(2s), after(5m) or after(1h).'],
      ].map(([k, v]) => h('div', {}, h('kbd', {}, k), ' ', v))),
    );
  }

  function vertexProps(v) {
    propsEl.append(h('h3', {}, TYPE_LABEL[v.type] || v.type));
    const group = SWAPPABLE.find((g) => g.includes(v.type));
    if (group) {
      // Only the kinds the file can hold this pseudostate as, with its transitions and region, and the machine can have.
      propsEl.append(selectField('Kind', v.type, group.filter((t) => !typeProblem(v, t) && (t === v.type || toolAllowed(t))).map((t) => [t, TYPE_LABEL[t]]), (t) => {
        const c = center(v);
        const old = boxOf(v);
        v.type = t;
        const def = TOOL_BY_ID.get(t)?.create?.();
        if (def) {
          v.w = def.w;
          v.h = def.h;
          v.x = c.x - v.w / 2;
          v.y = c.y - v.h / 2;
        }
        fitInRegion(v, old, false);
        commit({ props: true });
      }));
    }
    if (v.type === 'connectionPointRef') {
      refProps(v);
    } else if (v.type === 'comment') {
      propsEl.append(textField('Text', v.text, (val) => {
        v.text = val;
        commit();
      }, { multiline: true, rows: 5 }));
      const anchors = (v.anchors || []).map((a) => V.get(a) || T.get(a) || allRegions().find((r) => r.id === a)).filter(Boolean);
      propsEl.append(h('h4', {}, 'Annotated elements'));
      if (!anchors.length) propsEl.append(h('div', { className: 'muted' }, 'Drag the ⊕ handle onto an element to attach this comment.'));
      for (const a of anchors) {
        propsEl.append(h('div', { className: 'row' },
          h('span', { style: 'flex:1' }, isTop(V.get(a.id)) ? 'The state machine' : a.source ? `Transition ${transitionLabel(a) || ''}` : a.type ? shown(a.name) || TYPE_LABEL[a.type] : `Region ${shown(a.name) || '(unnamed)'}`),
          h('button', { className: 'pbtn icon', title: 'Detach', onclick: () => {
            v.anchors = v.anchors.filter((x) => x !== a.id);
            commit({ props: true });
          } }, '✕'),
        ));
      }
    } else if (!isStart(v)) {
      // Initial and history pseudostates have no name in the file.
      propsEl.append(textField('Name', shown(v.name), (val) => {
        v.name = val;
        commit();
      }, { check: nameCheck(v), placeholder: isGenerated(v.name) ? 'none shown (a generated name)' : '' }));
    }
    colorFields(v, v.type === 'comment' ? 'the comment' : shown(v.name) || 'the element');
    if (v.type === 'state') stateProps(v);
    const vi = issuesFor(v.id);
    if (vi) propsEl.append(vi);
  }

  /** The color of vertex `v`, described as `what`. */
  function colorFields(v, what) {
    // A composite state has a color for its header and one for its regions.
    if (v.type === 'state' && (v.regions || []).length) {
      propsEl.append(colorField(v, what, null, 'Title color'), colorField(v, what, 'background', 'Background color'));
    } else if (v.type !== 'initial' && v.type !== 'shallowHistory' && v.type !== 'deepHistory') {
      // Initial and history pseudostates take their transition's color.
      propsEl.append(colorField(v, what));
    }
  }

  /** The properties of state `v`: its behaviors, submachine (none for the top state), regions and internal transitions. */
  function stateProps(v) {
    const set = (k) => (val) => {
      if (val === '' || (Array.isArray(val) && !val.length)) delete v[k];
      else v[k] = val;
      commit();
    };
    propsEl.append(
      textField('Stereotype', v.stereotype, set('stereotype'), { check: CHECK.name, placeholder: 'e.g. Critical' }),
      h('h4', {}, 'Behaviors'),
      // A protocol state machine's states have no entry, exit or do behaviors (shown when they do, to remove them).
      ...(model.kind !== 'protocol' || v.entry ? [textField('entry /', v.entry, set('entry'), { check: CHECK.actions, placeholder: 'e.g. start(); log()', color: colorOpt(v, 'entry', 'entry') })] : []),
      ...(model.kind !== 'protocol' || v.exit ? [textField('exit /', v.exit, set('exit'), { check: CHECK.actions, placeholder: 'e.g. stop()', color: colorOpt(v, 'exit', 'exit') })] : []),
      ...(model.kind !== 'protocol' || v.doActivity ? [textField('do /', v.doActivity, set('doActivity'), { check: CHECK.actions, placeholder: 'e.g. poll()', color: colorOpt(v, 'doActivity', 'do') })] : []),
      textField('Deferrable events', (v.deferrable || []).join(', '), set('deferrable'), { check: CHECK.events, placeholder: 'evA, evB', color: colorOpt(v, 'deferrable', 'the deferrable events') }),
      textField('State invariant', v.invariant, set('invariant'), { check: CHECK.condition, placeholder: 'e.g. isRunning() && !isFaulty()', color: colorOpt(v, 'invariant', 'the state invariant') }),
    );

    if (!isTop(v)) submachineProps(v);

    if (!v.submachine) {
      propsEl.append(h('h4', {}, (v.regions || []).length > 1 ? 'Orthogonal regions' : 'Regions'));
      (v.regions || []).forEach((r, i) => {
        const input = h('input', { type: 'text', placeholder: v.regions.length > 1 ? `Region ${i + 1}` : 'no name' });
        input.value = shown(r.name);
        input.addEventListener('change', () => {
          const ok = nameCheck(r)(input.value);
          if (!ok.ok) {
            toast(ok.error);
            input.value = shown(r.name);
            return;
          }
          r.name = ok.value;
          commit();
        });
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') input.blur();
        });
        propsEl.append(h('div', { className: 'row field' }, input,
          // The top state keeps a region: it is always composite.
          ...(isTop(v) && v.regions.length === 1 ? [] : [h('button', { className: 'pbtn icon', title: 'Remove region and its contents', onclick: () => removeRegion(v, r.id) }, '✕')])));
      });
      propsEl.append(h('button', { className: 'pbtn', onclick: () => addRegion(v) }, '+ Add region'));
      if ((v.regions || []).length > 1) {
        propsEl.append(selectField('Region layout', v.regionLayout || 'vertical', [['vertical', 'Stacked (top to bottom)'], ['horizontal', 'Side by side']], (val) => {
          if (val === (v.regionLayout || 'vertical')) return;
          setRegionLayout(v, val);
          commit();
        }));
      }
    }

    const internal = model.transitions.filter((t) => t.kind === 'internal' && t.source === v.id && t.target === v.id);
    propsEl.append(h('h4', {}, 'Internal transitions'));
    for (const t of internal) {
      const input = h('input', { type: 'text' });
      input.value = transitionLabel(t);
      input.addEventListener('change', async () => {
        const r = await labelChange(t, input.value);
        input.classList.toggle('invalid', !!r.error);
        input.title = r.error || '';
        if (r.error) toast(r.error);
        else if (model.transitions.includes(t)) {
          r.apply(t);
          input.value = transitionLabel(t);
          commit();
        }
      });
      const ic = colorOpt(t, null, 'the internal transition');
      propsEl.append(h('div', { className: 'row field' }, input,
        colorButton(ic.value, ic.onChange, `Color of ${transitionLabel(t) || 'the internal transition'}`),
        h('button', { className: 'pbtn icon', title: 'Remove', onclick: () => {
          model.transitions = model.transitions.filter((x) => x !== t);
          commit({ props: true });
        } }, '✕')));
    }
    propsEl.append(h('button', { className: 'pbtn', onclick: () => {
      model.transitions.push({ id: uid('t'), source: v.id, target: v.id, kind: 'internal', triggers: ['event'], guard: '', action: 'action()' });
      commit({ props: true });
    } }, '+ Add internal transition'));
  }

  /** The submachine of state `v`, and its connection point references. */
  function submachineProps(v) {
    propsEl.append(h('h4', {}, 'Submachine'));
    const current = v.submachine || '';
    // Only what the file can hold: a state with regions or its own entry and exit points isn't offered a submachine,
    // and a submachine state with connection point references isn't offered none.
    const points = model.vertices.filter((p) => p.parent === v.id);
    const canBeSub = !(v.regions || []).length && points.every((p) => p.type === 'connectionPointRef');
    const canBePlain = !points.some((p) => p.type === 'connectionPointRef');
    const options = [];
    if (!current || canBePlain) options.push(['', '(none: not a submachine state)']);
    if (current || canBeSub) options.push(...machines.map((m) => [m.href, `${m.name} (${m.file})`]));
    if (current && !machines.some((m) => m.href === current)) options.push([current, `${machineLabel(current)} (not found)`]);
    propsEl.append(selectField('Referenced state machine', current, options, (val) => {
      if (val) v.submachine = val;
      else delete v.submachine;
      commit({ props: true });
    }));
    if (!current && !canBeSub && machines.length) {
      propsEl.append(h('div', { className: 'muted field' }, 'Remove its regions and its entry and exit points to make it a submachine state.'));
    }
    if (current && !canBePlain) {
      propsEl.append(h('div', { className: 'muted field' }, 'Remove its connection point references to make it a plain state.'));
    }
    if (!machines.length && !current) {
      propsEl.append(h('div', { className: 'muted field' }, 'No other state machine (.fsm) was found in the workspace.'));
    }
    if (v.submachine) {
      propsEl.append(h('button', { className: 'pbtn', onclick: () => vscode.postMessage({ type: 'openSubmachine', href: v.submachine }) }, `Open ${machineLabel(v.submachine)}`));
      submachineRefsSection(v);
    }
  }

  function refProps(v) {
    const st = V.get(v.parent);
    const href = (st && st.submachine) || '';
    const info = href ? submachines[href] : null;
    const machine = href ? machineLabel(href) : '';
    propsEl.append(h('div', { className: 'muted field' },
      st ? `On ${shown(st.name) || 'a state'}; refers to a point of ${machine || '(no submachine set)'}.` : 'Not attached to a state.'));
    const pts = st ? submachinePoints(st) : [];
    if (pts.length) {
      const cur = `${refKind(v)}:${v.ref || ''}`;
      const opts = pts.map((q) => [`${q.kind}:${q.id}`, `${shown(q.name) || '(unnamed)'} (${q.kind} point)`]);
      if (!pts.some((q) => `${q.kind}:${q.id}` === cur)) opts.unshift([cur, v.ref ? `${v.ref} (missing)` : '— choose a point —']);
      propsEl.append(selectField('Referenced point', cur, opts, (val) => {
        const i = val.indexOf(':');
        v.pointKind = val.slice(0, i);
        v.ref = val.slice(i + 1);
        commit({ props: true });
      }));
    } else {
      const why = !href
        ? ''
        : !info
          ? 'Looking up the submachine…'
          : !info.found
            ? `${machine} was not found, so its points cannot be listed.`
            : `${machine} has no entry or exit points.`;
      if (why) propsEl.append(h('div', { className: 'muted field' }, why));
      propsEl.append(
        textField('Referenced point name', v.ref, (val) => {
          v.ref = val.trim();
          commit();
        }),
        selectField('Direction', refKind(v), [['entry', 'Entry point'], ['exit', 'Exit point']], (val) => {
          v.pointKind = val;
          commit({ props: true });
        }),
      );
    }
    if (href) {
      propsEl.append(h('button', { className: 'pbtn', onclick: () => vscode.postMessage({ type: 'openSubmachine', href }) }, `Open ${machine}`));
    }
  }

  function submachineRefsSection(v) {
    const info = submachines[v.submachine];
    propsEl.append(h('h4', {}, 'Connection point references'));
    if (!info) {
      propsEl.append(h('div', { className: 'muted' }, 'Looking up the submachine…'));
      return;
    }
    if (!info.found) {
      propsEl.append(h('div', { className: 'muted' }, `${machineLabel(v.submachine)} was not found. Pick another state machine above.`));
      return;
    }
    propsEl.append(h('div', { className: 'muted field' }, `From ${info.file}`));
    if (!info.points.length) {
      propsEl.append(h('div', { className: 'muted' }, `${machineLabel(v.submachine)} has no entry or exit points. Add them in that machine, on the border of its top state.`));
      return;
    }
    const refs = refsOf(v);
    for (const q of info.points) {
      const ref = refs.find((r) => r.ref === q.id);
      propsEl.append(h('div', { className: 'row field' },
        h('span', { style: 'flex:1' }, `${q.kind === 'entry' ? '○' : '⊗'} ${shown(q.name) || '(unnamed)'}`, h('span', { className: 'muted' }, ` · ${q.kind}`)),
        ref
          ? h('button', { className: 'pbtn icon', title: 'Select the reference', onclick: () => {
            selection = new Set([ref.id]);
            renderProps();
            render();
          } }, 'Select')
          : h('button', { className: 'pbtn icon', title: 'Add a reference on the border', onclick: () => addAllReferences(v, q) }, 'Add'),
      ));
    }
    if (freePoints(v).length > 1) {
      propsEl.append(h('button', { className: 'pbtn', onclick: () => addAllReferences(v) }, 'Add all references'));
    }
  }

  function transitionProps(t) {
    const s = V.get(t.source);
    const g = V.get(t.target);
    const nm = (v) => (v ? shown(v.name) || TYPE_LABEL[v.type] : '?');
    const set = (k) => (val) => {
      t[k] = val;
      commit();
    };
    // Leaving an initial or history pseudostate: the file holds its target and action only.
    const start = isStart(s);
    propsEl.append(
      h('h3', {}, 'Transition'),
      h('div', { className: 'muted field' }, `${nm(s)} → ${nm(g)}`),
    );
    // Only the kinds the transition can be, and triggers only where it can have them (or has them, to remove them).
    const KIND_LABEL = { external: 'External', local: 'Local', internal: 'Internal' };
    const kinds = kindOptions(t);
    if (!start && kinds.length > 1) propsEl.append(selectField('Kind', t.kind, kinds.map((k) => [k, KIND_LABEL[k]]), (val) => {
        t.kind = val;
        if (val === 'internal') {
          t.target = t.source;
          delete t.points;
        }
        commit({ props: true });
      }));
    propsEl.append(colorField(t, 'the transition'));
    // Internal transitions drawn in their state's compartment take a single color.
    const inCompartment = t.kind === 'internal' && t.source === t.target && s && s.type === 'state';
    const item = (key, what) => (inCompartment ? undefined : colorOpt(t, key, what));
    if (!start && (takesTriggers(s, g) || t.triggers.length)) {
      propsEl.append(
        textField('Triggers', t.triggers.join(', '), set('triggers'), { check: CHECK.triggers, placeholder: 'event, after(500ms), after(2s)', color: item('triggers', 'the triggers') }),
      );
    }
    if (model.kind === 'protocol') {
      // A protocol transition's precondition is its guard: `else` on a choice's or junction's branch.
      if (takesGuard(s, g) || t.precondition) propsEl.append(
        textField('Precondition', t.precondition, set('precondition'), {
          check: (val) => (allowsElse(s) && String(val).trim() === 'else' && elseTaken(s, t) ? Promise.resolve({ ok: false, error: elseTakenMessage(s) }) : allowsElse(s) ? checkText('guard', val, true) : CHECK.condition(val)),
          placeholder: allowsElse(s) ? 'e.g. isOpen(), or else' : 'e.g. isOpen()',
          color: item('precondition', 'the precondition'),
        }),
      );
      if (!start) propsEl.append(
        textField('Postcondition', t.postcondition, set('postcondition'), { check: CHECK.condition, placeholder: 'e.g. isClosed()', color: item('postcondition', 'the postcondition') }),
      );
      // A protocol transition has no guard or action: shown when it has one, to remove it.
      if (t.guard) propsEl.append(textField('Guard', t.guard, set('guard'), { check: (val) => checkText('guard', val, allowsElse(s)), color: item('guard', 'the guard') }));
      if (t.action) propsEl.append(textField('Action', t.action, set('action'), { check: CHECK.actions, color: item('action', 'the action') }));
    } else {
      if (takesGuard(s, g) || t.guard) {
        propsEl.append(textField('Guard', t.guard, set('guard'), {
          check: (val) => (allowsElse(s) && String(val).trim() === 'else' && elseTaken(s, t) ? Promise.resolve({ ok: false, error: elseTakenMessage(s) }) : checkText('guard', val, allowsElse(s))),
          placeholder: allowsElse(s) ? 'e.g. hasDisc() && !isJammed(), or else' : 'e.g. hasDisc() && !isJammed()',
          color: item('guard', 'the guard'),
        }));
      }
      propsEl.append(
        textField('Action', t.action, set('action'), { check: CHECK.actions, placeholder: 'e.g. notify(); log()', color: item('action', 'the action') }),
      );
      // Pre/postconditions only count in a protocol state machine: shown when the transition has them, to remove them.
      if (t.precondition) propsEl.append(textField('Precondition', t.precondition, set('precondition'), { check: CHECK.condition, color: item('precondition', 'the precondition') }));
      if (t.postcondition) propsEl.append(textField('Postcondition', t.postcondition, set('postcondition'), { check: CHECK.condition, color: item('postcondition', 'the postcondition') }));
    }
    propsEl.append(h('h4', {}, 'Routing'));
    propsEl.append(
      h('button', { className: 'pbtn', onclick: () => {
        delete t.points;
        delete t.labelOffset;
        commit({ props: true });
      } }, 'Straighten'),
    );
    // Reversed, the target becomes the source: offered when it could be drawn that way.
    if (canReverse(t)) {
      propsEl.append(h('button', { className: 'pbtn', onclick: () => {
        [t.source, t.target] = [t.target, t.source];
        // A self-transition loop's bend points are its corners, in drawing order: reversed, they would reshape it.
        if (t.points && !isLoop(t)) t.points.reverse();
        commit({ props: true });
      } }, 'Reverse'));
    }
    const ti = issuesFor(t.id);
    if (ti) propsEl.append(ti);
  }

  // ---------------------------------------------------------------- diff and merge
  const ROLE_LABEL = { old: 'Old', new: 'New', incoming: 'Incoming', current: 'Current', result: 'Result' };
  /** The bar of a diff or merge pane: its role, the changes to step through and, in the result, the conflicts. */
  function renderDiffBar() {
    let bar = document.getElementById('diffbar');
    if (!diff) {
      if (bar) bar.remove();
      return;
    }
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'diffbar';
      wrap.appendChild(bar);
    }
    bar.innerHTML = '';
    const send = (msg) => () => vscode.postMessage(msg);
    bar.append(h('span', { className: 'diff-role' }, ROLE_LABEL[diff.role] || diff.role), h('span', { className: 'muted' }, diff.title || ''));
    if (diff.role === 'old' || diff.role === 'new') {
      bar.append(
        h('span', {}, diff.count ? `${diff.count} change${diff.count === 1 ? '' : 's'}` : 'No changes'),
        h('button', { className: 'pbtn icon', title: 'Previous change', disabled: !diff.count, onclick: send({ type: 'diffNav', dir: -1 }) }, '◀'),
        h('button', { className: 'pbtn icon', title: 'Next change', disabled: !diff.count, onclick: send({ type: 'diffNav', dir: 1 }) }, '▶'),
      );
      const box = h('input', { type: 'checkbox' });
      box.checked = !!diff.showLayout;
      box.addEventListener('change', send({ type: 'diffLayout', show: box.checked }));
      bar.append(h('label', { className: 'diff-toggle' }, box, ' Show layout changes'));
      return;
    }
    bar.append(
      h('span', {}, diff.count ? `${diff.count} conflict${diff.count === 1 ? '' : 's'}` : 'No conflicts'),
      h('button', { className: 'pbtn icon', title: 'Previous conflict', disabled: !diff.count, onclick: send({ type: 'diffNav', dir: -1 }) }, '◀'),
      h('button', { className: 'pbtn icon', title: 'Next conflict', disabled: !diff.count, onclick: send({ type: 'diffNav', dir: 1 }) }, '▶'),
    );
    if (diff.role !== 'result') return;
    bar.append(
      h('button', { className: 'pbtn', onclick: send({ type: 'mergeAll', side: 'incoming' }) }, 'Take All Incoming'),
      h('button', { className: 'pbtn', onclick: send({ type: 'mergeAll', side: 'current' }) }, 'Keep All Current'),
      h('button', { className: 'pbtn primary', onclick: send({ type: 'mergeComplete' }) }, 'Complete Merge'),
    );
    const list = h('div', { className: 'merge-list' });
    for (const c of diff.conflicts || []) {
      const row = h('div', { className: `merge-row${c.choice ? ' chosen' : ''}` },
        h('span', { className: 'merge-label', title: (c.details || []).join('\n'), onclick: send({ type: 'diffGo', key: c.key }) }, `${c.label} · ${c.how}`),
        h('button', { className: `pbtn small${c.choice === 'incoming' ? ' on' : ''}`, onclick: send({ type: 'mergeChoose', key: c.key, side: 'incoming' }) }, 'Take Incoming'),
        h('button', { className: `pbtn small${c.choice === 'current' ? ' on' : ''}`, onclick: send({ type: 'mergeChoose', key: c.key, side: 'current' }) }, 'Keep Current'),
      );
      list.append(row);
    }
    bar.append(list);
  }

  // ---------------------------------------------------------------- chrome
  function buildToolbox() {
    for (const group of TOOLS) {
      toolboxEl.append(h('div', { className: 'tb-title' }, group.group));
      for (const t of group.items) {
        const btn = h('button', {
          className: 'tb-item',
          'data-tool': t.id,
          draggable: t.mode ? null : 'true',
          title: `${t.label}${t.key ? ` (${t.key.toUpperCase()})` : ''}${t.mode ? '' : ' — click then click the canvas, or drag onto it'}`,
        });
        btn.innerHTML = ICONS[t.id] || '';
        btn.append(h('span', {}, t.label));
        if (t.key) btn.append(h('span', { className: 'key' }, t.key.toUpperCase()));
        btn.addEventListener('click', (e) => setTool(t.id, e.shiftKey));
        if (!t.mode) {
          btn.addEventListener('dragstart', (e) => {
            e.dataTransfer?.setData('application/x-fsm-tool', t.id);
            if (e.dataTransfer) e.dataTransfer.effectAllowed = 'copy';
          });
        }
        toolboxEl.append(btn);
      }
    }
    toolboxEl.append(h('div', { className: 'tb-hint' }, 'Shift+click a tool to keep it active. Esc returns to selection.'));
  }

  let zoomLabel;
  let titleLabel;
  const panelToggles = {};
  function buildToolbar() {
    const btn = (icon, title, onclick, text) => {
      const b = h('button', { className: 'tbtn', title, onclick });
      b.innerHTML = ICONS[icon] || '';
      if (text) b.append(text);
      return b;
    };
    const cmd = (command) => () => vscode.postMessage({ type: 'command', command });
    titleLabel = h('span', { className: 'title' });
    zoomLabel = h('span', { className: 'zoom' });
    toolbarEl.append(
      titleLabel,
      btn('undo', 'Undo (Ctrl/Cmd+Z)', cmd('undo')),
      btn('redo', 'Redo (Ctrl/Cmd+Shift+Z)', cmd('redo')),
      h('span', { className: 'sep' }),
      btn('zoomOut', 'Zoom out (Ctrl/Cmd+-)', () => zoomCenter(1 / 1.2)),
      zoomLabel,
      btn('zoomIn', 'Zoom in (Ctrl/Cmd+=)', () => zoomCenter(1.2)),
      btn('fit', 'Fit diagram (F)', () => fit()),
      h('span', { className: 'sep' }),
      btn('trash', 'Delete selection (Del)', () => deleteSelection()),
      h('span', { className: 'spacer' }),
      btn('trace', 'Show the Trace Player: replay a log on the diagrams', cmd('fsmEditor.tracePlayer.focus'), 'Trace'),
      btn('code', 'Generate code from a template', cmd('fsmEditor.generateCode'), 'Code'),
      btn('export', 'Export as SVG', cmd('fsmEditor.exportSvg'), 'SVG'),
      btn('export', 'Export as PNG', cmd('fsmEditor.exportPng'), 'PNG'),
      h('span', { className: 'sep' }),
      btn('json', 'Open as Text: the model file (JSON) in the text editor', cmd('fsmEditor.openAsText'), 'JSON'),
      h('span', { className: 'sep' }),
      (panelToggles.toolbox = btn('sideLeft', 'Toggle Toolbox', () => setPanel('toolbox', !panels.toolbox))),
      (panelToggles.props = btn('sideRight', 'Toggle Properties', () => setPanel('props', !panels.props))),
    );
    for (const [p, title] of [['toolbox', 'Close Toolbox'], ['props', 'Close Properties']]) {
      const b = btn('close', title, () => setPanel(p, false));
      PANES[p].querySelector('.side-head').append(b);
    }
  }

  // ---------------------------------------------------------------- side panels
  function setPanel(p, shown) {
    panels = { ...panels, [p]: shown };
    renderPanels();
    vscode.postMessage({ type: 'panels', panels });
  }
  function renderPanels() {
    PANES.toolbox.hidden = !panels.toolbox;
    PANES.props.hidden = !panels.props;
    panelToggles.toolbox.innerHTML = ICONS[panels.toolbox ? 'sideLeftOn' : 'sideLeft'];
    panelToggles.props.innerHTML = ICONS[panels.props ? 'sideRightOn' : 'sideRight'];
  }

  function renderToolbarState() {
    for (const el of toolboxEl.querySelectorAll('.tb-item')) el.hidden = !toolAllowed(el.getAttribute('data-tool'));
    if (tool && !toolAllowed(tool)) setTool(null);
    if (zoomLabel) zoomLabel.textContent = `${Math.round(view.zoom * 100)}%`;
    // UML 14.4.4.1: the keyword «protocol» next to a protocol state machine's name.
    if (titleLabel && model) titleLabel.textContent = `${topState().name || 'State machine'}${model.kind === 'protocol' ? ' «protocol»' : ''}`;
  }

  function renderStatus() {
    const e = allIssues.filter((i) => i.severity === 'error').length;
    const w = allIssues.filter((i) => i.severity === 'warning').length;
    const inf = allIssues.length - e - w;
    statusEl.innerHTML = '';
    const prob = h('span', { className: 'problems', title: 'Show problems', onclick: toggleProblems },
      h('span', { className: e ? 'e' : '' }, `✕ ${e}`), '  ',
      h('span', { className: w ? 'w' : '' }, `⚠ ${w}`), inf ? `  ℹ ${inf}` : '');
    statusEl.append(
      prob,
      h('span', { className: 'spacer' }),
      trace ? h('span', { className: 'trace-status', title: 'Trace Player' }, `▶ Trace${trace.event ? ` · event ${trace.event}` : ''}`,
        ...trace.instances.filter((i) => i.color >= 0).map((i) => h('span', { className: `trace-key trace-c${i.color % TRACE_COLORS}` }, `● ${i.label}`))) : '',
      h('span', {}, tool ? `Tool: ${TOOL_BY_ID.get(tool)?.label}${toolSticky ? ' (sticky)' : ''}` : selection.size ? `${selection.size} selected` : ''),
    );
  }

  function toggleProblems() {
    if (problemsEl.hidden) {
      renderProblems();
      problemsEl.hidden = false;
    } else hideProblems();
  }
  function hideProblems() {
    problemsEl.hidden = true;
  }
  function renderProblems() {
    problemsEl.innerHTML = '';
    if (!allIssues.length) {
      problemsEl.append(h('div', { className: 'empty' }, 'No problems. The state machine is well-formed.'));
      return;
    }
    const order = { error: 0, warning: 1, info: 2 };
    for (const i of [...allIssues].sort((a, b) => order[a.severity] - order[b.severity])) {
      problemsEl.append(h('div', { className: `item ${i.severity}`, onclick: () => {
        if (i.id) {
          selection = new Set([i.id]);
          reveal(i.id);
        } else selection.clear();
        renderProps();
        render();
      } }, i.message));
    }
  }

  // Stays until its × is clicked or the next toast replaces it.
  function toast(msg) {
    toastTextEl.textContent = msg;
    toastEl.hidden = false;
  }
  const toastClose = $('toast-close');
  toastClose.addEventListener('mousedown', (e) => e.preventDefault()); // keeps the canvas's focus
  toastClose.addEventListener('click', () => (toastEl.hidden = true));

  new ResizeObserver(() => scheduleRender()).observe(wrap);

  buildToolbox();
  buildToolbar();
  renderPanels();
  vscode.postMessage({ type: 'ready' });
})();
