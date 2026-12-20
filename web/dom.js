// A very small view layer: describe what the page should look like, and only the differences are changed.
const SVG = 'http://www.w3.org/2000/svg';

export function h(tag, props, ...kids) {
  const flat = [];
  (function add(list) { for (const k of list) { if (Array.isArray(k)) add(k); else if (k !== null && k !== undefined && k !== false && k !== true && k !== '') flat.push(typeof k === 'object' ? k : { text: String(k) }); } })(kids);
  return { tag, props: props || {}, kids: flat, key: props?.key };
}

function setProp(el, k, v, old) {
  if (k === 'key' || k === 'ref' || k === 'init') return;
  if (k.startsWith('on')) { const t = k.slice(2); el._on ||= {}; if (!(t in el._on)) el.addEventListener(t, e => el._on[t]?.(e)); el._on[t] = v; return; }
  if (k === 'value') { if (document.activeElement !== el && el.value !== String(v ?? '')) el.value = v ?? ''; return; }
  if (k === 'checked' || k === 'indeterminate') { el[k] = !!v; return; }
  if (v === old) return;
  if (k === 'style' && v && typeof v === 'object') { for (const p of Object.keys(old || {})) if (!(p in v)) el.style.removeProperty(p); for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x); return; }
  if (v === null || v === undefined || v === false) el.removeAttribute(k); else el.setAttribute(k, v === true ? '' : v);
}
function make(v, svg) {
  if (v.text !== undefined) return (v.el = document.createTextNode(v.text));
  const isSvg = svg || v.tag === 'svg', el = (v.el = isSvg ? document.createElementNS(SVG, v.tag) : document.createElement(v.tag));
  for (const [k, x] of Object.entries(v.props)) if (k !== 'value') setProp(el, k, x);
  for (const c of v.kids) el.append(make(c, isSvg));
  if ('value' in v.props) setProp(el, 'value', v.props.value);
  if ('init' in v.props) el.value = v.props.init ?? '';
  if (v.props.ref) queueMicrotask(() => el.isConnected && v.props.ref(el));
  return el;
}
const same = (a, b) => a && b && a.tag === b.tag && a.key === b.key && (a.text === undefined) === (b.text === undefined);

export function patch(parent, was, next, svg = false) {
  const keyed = new Map(was.filter(v => v.key !== undefined).map(v => [v.key, v])), used = new Set();
  const loose = was.filter(v => v.key === undefined); let li = 0;
  const pairs = next.map(n => {
    let o = null;
    if (n.key !== undefined) o = keyed.get(n.key); else { while (li < loose.length && !same(loose[li], n)) li++; o = loose[li++]; }
    if (!same(o, n)) o = null; if (o) used.add(o); return [o, n];
  });
  for (const o of was) if (!used.has(o)) o.el.remove();
  let at = null;
  for (let i = pairs.length - 1; i >= 0; i--) {
    const [o, n] = pairs[i];
    if (!o) parent.insertBefore(make(n, svg), at);
    else {
      n.el = o.el;
      if (n.text !== undefined) { if (n.text !== o.text) n.el.data = n.text; }
      else {
        for (const k of Object.keys(o.props)) if (!(k in n.props)) setProp(n.el, k, null, o.props[k]);
        for (const [k, x] of Object.entries(n.props)) if (k !== 'value') setProp(n.el, k, x, o.props[k]);
        patch(n.el, o.kids, n.kids, svg || n.tag === 'svg');
        if ('value' in n.props) setProp(n.el, 'value', n.props.value);
      }
      if (n.el.nextSibling !== at || n.el.parentNode !== parent) parent.insertBefore(n.el, at);
    }
    at = n.el;
  }
}
export function mount(root) { let cur = []; return tree => { const next = [tree].flat().filter(Boolean); patch(root, cur, next); cur = next; }; }
