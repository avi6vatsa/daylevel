/** Read a typed number: 6.5, 6,5 and 1,500 all mean what people expect. Null if it isn't one. */
export function readNumber(text) {
  let t = String(text).trim().replace(/[\s\u00a0\u202f]/g, '');
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, ''); else if (/^-?\d*,\d+$/.test(t)) t = t.replace(',', '.');
  return /^-?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : null;
}
