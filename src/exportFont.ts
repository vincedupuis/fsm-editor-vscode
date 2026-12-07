/**
 * The font of Export as PNG: fsm-cli's (`common/fonts`, Fsm Sans, Arial's widths), put into fsm-cli's SVG before the
 * webview draws it as an image, so that its text looks as in `fsm export`'s PNG; characters the font lacks (Chinese)
 * come from the computer's fonts.
 */

/** The font's files in `common/fonts`, with the weight and style of each. */
export const FONT_FILES: readonly { file: string; weight: number; style: 'normal' | 'italic' }[] = [
  { file: 'FsmSans-Regular.ttf', weight: 400, style: 'normal' },
  { file: 'FsmSans-Bold.ttf', weight: 700, style: 'normal' },
  { file: 'FsmSans-Italic.ttf', weight: 400, style: 'italic' },
];

/**
 * The style rules declaring the font from its files' bytes (in `FONT_FILES`' order), every text in it; a character
 * it lacks is taken from the computer's sans-serif font first (not the browser's default, a serif font).
 */
export function fontStyle(files: readonly Uint8Array[]): string {
  const faces = FONT_FILES.map(
    (f, i) => `@font-face{font-family:"Fsm Sans";font-weight:${f.weight};font-style:${f.style};src:url(data:font/ttf;base64,${encodeBase64(files[i])})}`,
  );
  return `${faces.join('')}text{font-family:"Fsm Sans",sans-serif}`;
}

/** An SVG document of fsm-cli's with the font's style rules added to its own. */
export function withFont(svg: string, style: string): string {
  const end = svg.indexOf('</style>');
  if (end < 0) throw new Error('the drawing has no style sheet.');
  return svg.slice(0, end) + style + svg.slice(end);
}

/** Base64 text of bytes, in the desktop and the web extension hosts alike. */
export function encodeBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}
