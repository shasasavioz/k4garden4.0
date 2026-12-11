// lib/sanitizeSvg.js
// Ricostruisce l'SVG da zero tenendo SOLO tag e attributi sicuri.
// Cosi' un'icona manomessa (nel database o scritta dall'AI) non puo' eseguire codice.

const TAG_OK = new Set(['svg', 'g', 'path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon']);
const ATTR_OK = new Set([
  'viewbox', 'xmlns', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin',
  'stroke-dasharray', 'opacity', 'fill-opacity', 'stroke-opacity', 'fill-rule', 'clip-rule',
  'd', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'width', 'height', 'x1', 'y1', 'x2', 'y2',
  'points', 'transform',
]);
const VIETATO = /javascript:|data:|vbscript:|url\s*\(|expression\s*\(|&#|[<>]/i;

export function sanitizeSvg(input) {
  if (typeof input !== 'string') return '';
  const s = input.trim();
    if (!s || s.length > 20000 || !/^<svg[\s>\/]/i.test(s)) return '';

  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s[^<>]*?)?)\s*(\/?)>/g;
  const out = [];
  const pila = [];
  let m;
  while ((m = re.exec(s)) !== null) {
    const chiusura = m[1] === '/';
    const tag = m[2].toLowerCase();
    if (!TAG_OK.has(tag)) continue;

    if (chiusura) {
      if (pila.length && pila[pila.length - 1] === tag) {
        pila.pop();
        out.push(`</${tag}>`);
      }
      continue;
    }

    const attrs = [];
    const reA = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let a;
    while ((a = reA.exec(m[3])) !== null) {
      const nome = a[1].toLowerCase();
      const valore = a[2] !== undefined ? a[2] : a[3];
      if (!ATTR_OK.has(nome) || VIETATO.test(valore)) continue;
      attrs.push(`${nome === 'viewbox' ? 'viewBox' : nome}="${valore.replace(/"/g, '&quot;')}"`);
    }
    const autoChiuso = m[4] === '/';
    out.push(`<${tag}${attrs.length ? ' ' + attrs.join(' ') : ''}${autoChiuso ? ' /' : ''}>`);
    if (!autoChiuso) pila.push(tag);
  }
  while (pila.length) out.push(`</${pila.pop()}>`);

  const res = out.join('');
  return res.startsWith('<svg') ? res : '';
}


// Adatta l'icona al riquadro: i tuoi disegni 64x64 devono stare dentro il quadrato qualunque sia la sua dimensione.
// Toglie width/height dal tag <svg> (restano nel viewBox) e, se manca il viewBox, lo imposta a 0 0 64 64.
export function adattaSvg(svg) {
  if (typeof svg !== 'string' || !svg) return '';
  return svg.replace(/^<svg\b([^>]*)>/i, (m, attrs) => {
    let a = attrs.replace(/\s(width|height)\s*=\s*("[^"]*"|'[^']*')/gi, '');
    if (!/\sviewbox\s*=/i.test(a)) a += ' viewBox="0 0 64 64"';
    if (!/preserveAspectRatio/i.test(a)) a += ' preserveAspectRatio="xMidYMid meet"';
    return `<svg${a} style="width:100%;height:100%;display:block">`;
  });
}
