// Tiny mustache-style renderer: {{x}} escaped, {{{x}}} raw, {{#x}}…{{/x}} (truthy or list),
// {{^x}}…{{/x}} (falsy or empty list), {{.}} current item. Missing keys throw.
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);

function lookup(stack, path) {
  if (path === '.') return stack[stack.length - 1];
  const parts = path.split('.');
  for (let i = stack.length - 1; i >= 0; i--) {
    let v = stack[i];
    if (v === null || typeof v !== 'object' || !(parts[0] in v)) continue;
    for (const p of parts) v = v?.[p];
    return v;
  }
  return undefined;
}

function findClose(tpl, name, from) {
  const n = name.replace(/\./g, '\\.');
  const re = new RegExp(`\\{\\{([#^/])${n}\\}\\}`, 'g');
  re.lastIndex = from;
  let depth = 1, m;
  while ((m = re.exec(tpl))) {
    depth += m[1] === '/' ? -1 : 1;
    if (depth === 0) return m.index;
  }
  throw new Error(`Unclosed section "${name}"`);
}

function run(tpl, stack) {
  let out = '', i = 0;
  const tag = /\{\{(\{?)([#^/]?)\s*([\w.]+|\.)\s*\}?\}\}/g;
  for (;;) {
    tag.lastIndex = i;
    const m = tag.exec(tpl);
    if (!m) return out + tpl.slice(i);
    out += tpl.slice(i, m.index);
    const [whole, raw, kind, name] = m;
    const after = m.index + whole.length;
    if (kind === '/') throw new Error(`Unexpected close "${name}"`);
    if (kind === '#' || kind === '^') {
      const close = findClose(tpl, name, after);
      const inner = tpl.slice(after, close);
      const v = lookup(stack, name);
      const empty = !v || (Array.isArray(v) && v.length === 0);
      if (kind === '^') out += empty ? run(inner, stack) : '';
      else if (Array.isArray(v)) out += v.map((item) => run(inner, [...stack, item])).join('');
      else if (!empty) out += run(inner, typeof v === 'object' ? [...stack, v] : stack);
      i = close + `{{/${name}}}`.length;
      continue;
    }
    const v = lookup(stack, name);
    if (v === undefined || v === null) throw new Error(`Missing key "${name}"`);
    out += raw ? String(v) : escapeHtml(v);
    i = after;
  }
}

export function render(tpl, data) {
  return run(tpl, [data]);
}
