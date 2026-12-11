/**
 * The diagram editor's webview (media/editor.js, media/editor.css) in headless Chromium (Playwright's, which
 * `npm install` brings for the web test), without VS Code: `acquireVsCodeApi` is a stub, and a host in this
 * process answers the webview's messages as src/fsmEditorProvider.ts does, through fsm-editor-common (an edit is
 * written and read back, its model sent back as an update; the grammar's checks; validation).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Browser, Page, chromium } from 'playwright';
import { LostError, checkText, readMachine, submachineSummaries, validate, writeMachine } from '../../src/common';
import { FsmModel, MachineInfo, hasDefaultEntry, machineConnectionPoints, machineName } from '../../src/model';
import { root } from './harness';

const HTML = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>FSM Editor</title></head>
<body>
  <div id="app" data-panels='{"toolbox":true,"props":true}'>
    <div id="toolbar"></div>
    <div id="main">
      <aside id="toolbox-pane" class="side left"><div class="side-head"><span>Toolbox</span></div><div id="toolbox"></div></aside>
      <div id="canvas-wrap">
        <svg id="canvas" tabindex="0"><g id="world"></g></svg>
        <div id="problems" hidden></div>
        <div id="toast" hidden><span id="toast-text"></span><button id="toast-close" title="Close" aria-label="Close">×</button></div>
        <div id="parse-error" hidden></div>
      </div>
      <aside id="props-pane" class="side right"><div class="side-head"><span>Properties</span></div><div id="props" class="props"></div></aside>
    </div>
    <div id="statusbar"></div>
  </div>
</body>
</html>`;

/** VS Code's theme variables the stylesheet reads, so that the page looks like a light theme. */
const THEME = `:root { --vscode-font-family: sans-serif; --vscode-font-size: 13px; --vscode-editor-background: #fff;
  --vscode-foreground: #333; --vscode-editor-foreground: #333; --vscode-sideBar-background: #f3f3f3;
  --vscode-panel-border: #ccc; --vscode-focusBorder: #0078d4; --vscode-button-background: #0078d4;
  --vscode-button-foreground: #fff; --vscode-input-background: #fff; --vscode-input-foreground: #333;
  --vscode-input-border: #ccc; --vscode-errorForeground: #e51400; }`;

let browser: Browser | undefined;

/** The browser shared by the tests of a file; `closeBrowser()` in its `after`. */
export async function launch(): Promise<Browser> {
  browser ??= await chromium.launch();
  return browser;
}

export async function closeBrowser(): Promise<void> {
  await browser?.close();
  browser = undefined;
}

export interface OpenOptions {
  readonly?: boolean;
  /** Text measured with fsm-cli's estimate, as Visual Studio's and JetBrains' Core do, not with the font:
   * the drawing doesn't depend on the machine's fonts, and can be compared with theirs. */
  estimateText?: boolean;
  width?: number;
  height?: number;
  /** The other machines of the workspace, by their path from this one (`Payment.fsm`): the submachines it can use. */
  machines?: Record<string, FsmModel>;
  /** VS Code's theme variables, as `--vscode-*` names and values (a light theme by default). */
  theme?: Record<string, string>;
  /** Which side panels are shown, as the provider writes them into the page (its global state). */
  panels?: { toolbox: boolean; props: boolean };
  /** The theme's kind, as VS Code puts it on the webview's body: `vscode-light` (the default), `vscode-dark`, `vscode-high-contrast`, `vscode-high-contrast-light`. */
  themeKind?: string;
}

export class Webview {
  /** Every message the webview posted, in order. */
  readonly posted: any[] = [];
  /** The model texts the webview sent as edits, as written and read back. */
  readonly edits: FsmModel[] = [];
  /** The two files each edit was written as. */
  readonly files: { model: string; layout: string }[] = [];
  /** The toasts the host sent (an edit the format can't hold). */
  readonly toasts: string[] = [];
  /** The system clipboard, as the context menu's Cut, Copy and Paste reach it through the extension. */
  clipboard = '';
  private text: string;
  private exports = 0;

  private constructor(
    readonly page: Page,
    model: FsmModel,
    private readonly readonly: boolean,
    private readonly others: Record<string, FsmModel>,
  ) {
    this.text = JSON.stringify(model);
  }

  static async open(model: FsmModel, opts: OpenOptions = {}): Promise<Webview> {
    const page = await (await launch()).newPage({ viewport: { width: opts.width ?? 1400, height: opts.height ?? 900 } });
    const view = new Webview(page, model, !!opts.readonly, opts.machines ?? {});
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.exposeFunction('__host', (msg: any) => view.onMessage(msg));
    await page.setContent(HTML.replace('<body>', `<body class="${opts.themeKind ?? 'vscode-light'}">`)
      .replace(`data-panels='{"toolbox":true,"props":true}'`, `data-panels='${JSON.stringify(opts.panels ?? { toolbox: true, props: true })}'`));
    await page.addStyleTag({
      content: opts.theme ? `:root { --vscode-font-family: sans-serif; --vscode-font-size: 13px; ${Object.entries(opts.theme).map(([k, v]) => `${k}: ${v};`).join(' ')} }` : THEME,
    });
    await page.addStyleTag({ path: join(root, 'media/editor.css') });
    await page.addScriptTag({
      content: `window.acquireVsCodeApi = () => { let state; return { postMessage: (m) => window.__host(m),
        getState: () => state, setState: (s) => { state = s; } }; };`,
    });
    if (opts.estimateText) {
      // fsm-cli's estimate_width (as media/editor.js's estimateWidth): 6.6 px a UTF-16 unit, two for a wide character,
      // none for a mark.
      await page.addScriptTag({
        content: `CanvasRenderingContext2D.prototype.measureText = function (t) {
          const wide = (c) => (c >= 0x1100 && c <= 0x115f) || (c >= 0x2e80 && c <= 0x303e) || (c >= 0x3041 && c <= 0x33ff) || (c >= 0x3400 && c <= 0x4dbf) ||
            (c >= 0x4e00 && c <= 0x9fff) || (c >= 0xa000 && c <= 0xa4cf) || (c >= 0xac00 && c <= 0xd7a3) || (c >= 0xf900 && c <= 0xfaff) ||
            (c >= 0xfe30 && c <= 0xfe4f) || (c >= 0xff00 && c <= 0xff60) || (c >= 0xffe0 && c <= 0xffe6);
          const mark = (c) => (c >= 0x0300 && c <= 0x036f) || (c >= 0x0483 && c <= 0x0489) || (c >= 0x0591 && c <= 0x05bd) ||
            c === 0x05bf || (c >= 0x05c1 && c <= 0x05c2) || (c >= 0x05c4 && c <= 0x05c5) || c === 0x05c7 ||
            (c >= 0x0610 && c <= 0x061a) || (c >= 0x064b && c <= 0x065f) || c === 0x0670 ||
            (c >= 0x06d6 && c <= 0x06dc) || (c >= 0x06df && c <= 0x06e4) || (c >= 0x06e7 && c <= 0x06e8) ||
            (c >= 0x06ea && c <= 0x06ed) || (c >= 0x0900 && c <= 0x0902) || c === 0x093a || c === 0x093c ||
            (c >= 0x0941 && c <= 0x0948) || c === 0x094d || (c >= 0x0951 && c <= 0x0957) ||
            (c >= 0x0962 && c <= 0x0963) || c === 0x0e31 || (c >= 0x0e34 && c <= 0x0e3a) ||
            (c >= 0x0e47 && c <= 0x0e4e) || (c >= 0x200b && c <= 0x200f) || (c >= 0xfe00 && c <= 0xfe0f);
          let units = 0;
          for (let i = 0; i < String(t).length; i++) {
            const c = String(t).charCodeAt(i);
            units += wide(c) ? 2 : mark(c) ? 0 : 1;
          }
          return { width: units * 6.6 };
        };`,
      });
    }
    await page.addScriptTag({ path: join(root, 'media/editor.js') });
    await page.waitForSelector('#world g.vertex', { timeout: 10000 }).catch(() => undefined);
    // The first load fits the view in the next animation frame, after the first drawing: positions read before it
    // (a busy machine, the test files running side by side) would be stale once it moves the diagram.
    await page.evaluate(() => new Promise((r) => (globalThis as any).requestAnimationFrame(() => (globalThis as any).requestAnimationFrame(r))));
    if (errors.length) throw new Error(`the webview failed: ${errors.join('; ')}`);
    view.errors = errors;
    return view;
  }

  /** Script errors of the page since it opened. */
  errors: string[] = [];

  /** The model the webview shows, as the host last sent it. */
  get model(): FsmModel {
    return JSON.parse(this.text);
  }

  async close(): Promise<void> {
    await this.page.close();
  }

  /** A message to the webview, as the extension posts it. */
  async send(msg: unknown): Promise<void> {
    await this.page.evaluate((m) => (globalThis as any).postMessage(m, '*'), msg as any);
  }

  private async update(): Promise<void> {
    // As the provider lists the workspace's machines and resolves the submachine states' paths (all in one folder).
    const machines: MachineInfo[] = Object.entries(this.others).map(([href, m]) => ({ href, name: machineName(m), file: href, points: machineConnectionPoints(m), defaultEntry: hasDefaultEntry(m) }));
    const submachines = await submachineSummaries('', this.model, async (_, path) => {
      const m = this.others[path];
      return m ? { key: path, name: machineName(m), file: path, points: machineConnectionPoints(m), defaultEntry: hasDefaultEntry(m), model: m } : null;
    });
    let issues: unknown[] = [];
    try {
      issues = validate(this.model, submachines);
    } catch {
      // as the provider: an update without issues
    }
    return this.send({ type: 'update', text: this.text, issues, submachines, machines, readonly: this.readonly });
  }

  private async onMessage(msg: any): Promise<void> {
    this.posted.push(msg);
    switch (msg?.type) {
      case 'ready':
        await this.update();
        break;
      case 'edit': {
        try {
          const written = writeMachine(JSON.parse(msg.text));
          const read = readMachine(written.modelText, written.layoutText);
          if ('problems' in read) throw new Error(JSON.stringify(read.problems));
          this.text = JSON.stringify(read.model);
          this.files.push({ model: written.modelText, layout: written.layoutText });
          this.edits.push(read.model);
        } catch (e) {
          const message = e instanceof LostError ? e.message : `the edit can't be written: ${(e as Error).message}`;
          this.toasts.push(message);
          await this.send({ type: 'toast', message });
        }
        await this.update();
        break;
      }
      case 'checkText': {
        let result: unknown;
        try {
          result = checkText(String(msg.kind), String(msg.text ?? ''), !!msg.allowElse);
        } catch (e) {
          result = { ok: false, error: (e as Error).message };
        }
        await this.send({ type: 'checkedText', requestId: msg.requestId, result });
        break;
      }
      case 'clipboardWrite':
        this.clipboard = String(msg.text);
        break;
      case 'clipboardRead':
        await this.send({ type: 'clipboard', requestId: msg.requestId, text: this.clipboard });
        break;
    }
  }

  /** Waits until `probe` holds (polled), else fails with `what`. */
  async until(what: string, probe: () => boolean, timeoutMs = 5000): Promise<void> {
    const end = Date.now() + timeoutMs;
    while (!probe()) {
      if (Date.now() > end) throw new Error(`timed out: ${what}`);
      await new Promise((r) => setTimeout(r, 20));
    }
  }

  /** Waits for the next edit after `count` edits, and gives its model. */
  async nextEdit(count = this.edits.length): Promise<FsmModel> {
    await this.until('an edit', () => this.edits.length > count);
    await this.page.waitForTimeout(50); // the update rendered
    return this.edits[this.edits.length - 1];
  }

  /** The webview's SVG export of its canvas (Export as SVG draws fsm-cli's), for the geometry's check. */
  async svg(): Promise<string> {
    const requestId = ++this.exports;
    await this.send({ type: 'requestSvg', requestId });
    await this.until('the SVG export', () => this.posted.some((m) => m.type === 'svg' && m.requestId === requestId));
    return this.posted.find((m) => m.type === 'svg' && m.requestId === requestId).svg;
  }

  /** An SVG document drawn as a PNG (base64), as Export as PNG asks the webview for it. */
  async png(svg: string): Promise<string> {
    const requestId = ++this.exports;
    await this.send({ type: 'requestPng', requestId, svg });
    await this.until('the PNG export', () => this.posted.some((m) => m.type === 'png' && m.requestId === requestId));
    const m = this.posted.find((x) => x.type === 'png' && x.requestId === requestId);
    if (m.error) throw new Error(m.error);
    return m.png;
  }

  /** Screen position of a point of the diagram (model coordinates), through the current zoom and pan. */
  async toScreen(x: number, y: number): Promise<{ x: number; y: number }> {
    return this.page.evaluate(([px, py]) => {
      const m = (globalThis as any).document.getElementById('world').getScreenCTM();
      return { x: m.a * px + m.e, y: m.d * py + m.f };
    }, [x, y]);
  }

  /** The view's pan and zoom, as drawn. */
  async view(): Promise<{ x: number; y: number; zoom: number }> {
    const t = (await this.page.locator('#world').getAttribute('transform')) ?? '';
    const m = /translate\(([-\d.]+),([-\d.]+)\) scale\(([-\d.]+)\)/.exec(t);
    if (!m) throw new Error(`no view transform: ${t}`);
    return { x: Number(m[1]), y: Number(m[2]), zoom: Number(m[3]) };
  }

  /** A drag with the left button (or `button`) from one screen point to another, in steps. */
  async drag(from: { x: number; y: number }, to: { x: number; y: number }, button: 'left' | 'middle' | 'right' = 'left'): Promise<void> {
    await this.page.mouse.move(from.x, from.y);
    await this.page.mouse.down({ button });
    await this.page.mouse.move(to.x, to.y, { steps: 10 });
    await this.page.mouse.up({ button });
  }

  /** Selects an element as the extension's reveal does (a transition is hard to hit with the mouse). */
  async select(id: string): Promise<void> {
    await this.send({ type: 'reveal', id });
    await this.page.waitForTimeout(50);
  }

  /** The input of the properties panel's field `label` (its exact text). */
  field(label: string) {
    return this.page
      .locator('#props .field')
      .filter({ has: this.page.locator(`label:text-is(${JSON.stringify(label)})`) })
      .locator('input, textarea, select')
      .first();
  }

  /** The message under the properties panel's field `label`, empty when its text was taken. */
  async fieldError(label: string): Promise<string> {
    const field = this.page.locator('#props .field').filter({ has: this.page.locator(`label:text-is(${JSON.stringify(label)})`) }).first();
    return ((await field.locator('.field-error').textContent()) ?? '').trim();
  }

  /** Screen position of a model point (its center when given a vertex id). */
  async screenOf(id: string): Promise<{ x: number; y: number }> {
    const box = await this.page.locator(`#world g.vertex[data-id="${id}"]`).first().boundingBox();
    if (!box) throw new Error(`no vertex ${id} on screen`);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }
}

/** A machine of the examples folder, read as the extension reads it. */
export function example(name: string): FsmModel {
  const r = readMachine(readFileSync(join(root, 'examples', `${name}.fsm`), 'utf8'), readFileSync(join(root, 'examples', `${name}.fsm.layout`), 'utf8'));
  if ('problems' in r) throw new Error(JSON.stringify(r.problems));
  return r.model;
}
