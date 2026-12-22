// Draws each kind of task and reads the student's answer back.
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k in el && !['list', 'form'].includes(k) && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter((x) => x != null && x !== false).map((x) => (x instanceof Node ? x : String(x))));
  return el;
}
let n = 0;
const uid = () => `i${++n}`;
export function select(label, options, value, onchange, blank = 'Choose one') {
  const id = uid();
  return h('div', { class: 'field' }, h('label', { for: id }, label), h('select', { id, onchange: (e) => onchange(e.target.value) }, blank && h('option', { value: '' }, blank), options.map((o) => h('option', { value: o, selected: o === value }, o))));
}
export function input(label, attrs = {}, value = '', onchange = () => {}) {
  const id = uid();
  const el = h('input', { id, ...attrs, oninput: (e) => onchange(e.target.value) });
  el.value = value;
  return h('div', { class: 'field' }, h('label', { for: id }, label), el);
}
export function table(cols, rows, caption) {
  return h('div', { class: 'scroll', tabindex: '0', role: 'region', 'aria-label': caption || 'Table' }, h('table', {}, caption && h('caption', {}, caption), h('thead', {}, h('tr', {}, cols.map((c) => h('th', { scope: 'col' }, c)))), h('tbody', {}, rows.map((r) => h('tr', {}, r.map((c) => h('td', { class: 'wrap' }, c)))))));
}
export function exhibit(x) {
  if (x.type === 'log') return h('section', {}, h('h2', {}, x.caption), h('pre', { class: 'log', tabindex: '0', 'aria-label': x.caption }, x.lines.join('\n')));
  if (x.type === 'table') return table(x.cols, x.rows, x.caption);
  return h('section', { class: 'sheet stack' }, h('h2', {}, x.caption), h('ul', { style: 'margin:0;padding-left:1.2rem' }, x.items.map((t) => h('li', {}, t))));
}
const facts = (list) => (list.every(([k]) => !k) ? (list.length > 1 ? h('ul', {}, list.map(([, v]) => h('li', {}, v))) : h('p', {}, list[0][1])) : h('dl', {}, list.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))));

// Returns { el, answer(), missing() }. `saved` restores a draft; `locked` shows a finished answer.
export function drawTask(task, saved, changed = () => {}, locked = false) {
  const lock = (el) => { if (locked) el.querySelectorAll('input,select,button').forEach((x) => { x.disabled = true; }); return el; };
  const obj = saved && typeof saved === 'object' && !Array.isArray(saved) ? structuredClone(saved) : {};
  if (task.type === 'classify') {
    const el = h('div', { class: 'cases' }, task.items.map((it) => h('section', { class: 'case' }, h('div', { class: 'stack' }, h('h3', {}, it.title), facts(it.facts)), h('div', { class: 'stack' }, task.fields.map((f) => select(f.label, f.options, obj[it.id]?.[f.id], (v) => { (obj[it.id] ??= {})[f.id] = v; changed(obj); }))))));
    return { el: lock(el), answer: () => obj, missing: () => task.items.reduce((m, it) => m + task.fields.filter((f) => !obj[it.id]?.[f.id]).length, 0) };
  }
  if (task.type === 'select') {
    const on = new Set(Array.isArray(saved) ? saved : []);
    const body = h('tbody', {}, task.rows.map((r) => {
      const id = uid();
      const tr = h('tr', { class: on.has(r.id) ? 'on' : '' }, h('td', {}, h('input', { type: 'checkbox', id, checked: on.has(r.id), 'aria-label': `Mark ${r.cells[0]} ${r.cells[1]}`, onchange: (e) => { on[e.target.checked ? 'add' : 'delete'](r.id); tr.className = e.target.checked ? 'on' : ''; changed([...on]); } })), r.cells.map((c, i) => h('td', { class: 'wrap' }, i ? c : h('label', { for: id }, c))));
      return tr;
    }));
    const el = h('div', { class: 'stack' }, h('div', { class: 'scroll', tabindex: '0', role: 'region', 'aria-label': 'Items to check' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Mark'), task.cols.map((c) => h('th', { scope: 'col' }, c)))), body)), task.emptyLabel && h('p', { class: 'soft' }, task.emptyLabel));
    return { el: lock(el), answer: () => [...on], missing: () => 0 };
  }
  if (task.type === 'matrix') {
    const el = h('div', { class: 'cases' }, task.rows.map((r) => {
      const on = new Set(Array.isArray(obj[r.id]) ? obj[r.id] : []);
      return h('fieldset', { class: 'case' }, h('legend', { class: 'sr' }, r.label), h('div', { class: 'stack' }, h('h3', {}, r.label), h('p', {}, r.detail)), h('div', {}, task.cols.map((c) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: on.has(c), onchange: (e) => { on[e.target.checked ? 'add' : 'delete'](c); obj[r.id] = [...on]; changed(obj); } }), c))));
    }));
    return { el: lock(el), answer: () => obj, missing: () => task.rows.filter((r) => !obj[r.id]?.length).length };
  }
  if (task.type === 'fields') {
    const el = h('div', { class: 'sheet fields' }, task.fields.map((f) => { const set = (v) => { obj[f.id] = v; changed(obj); }; return f.kind === 'select' ? select(f.label, f.options, obj[f.id], set) : input(f.label, { type: 'text', inputmode: f.kind === 'number' ? 'decimal' : 'text', autocomplete: 'off' }, obj[f.id] ?? '', set); }));
    return { el: lock(el), answer: () => obj, missing: () => task.fields.filter((f) => !obj[f.id]).length };
  }
  if (task.type === 'config') {
    const el = h('div', { class: 'sheet fields' }, task.settings.map((s) => { obj[s.id] ??= s.current; return select(s.label, s.options, obj[s.id], (v) => { obj[s.id] = v; changed(obj); }, null); }));
    return { el: lock(el), answer: () => obj, missing: () => 0 };
  }
  if (task.type === 'rank') {
    let order = Array.isArray(saved) && saved.length === task.items.length ? [...saved] : task.items.map((x) => x.id);
    const el = h('ol', { class: 'rank' });
    const draw = (focus) => {
      el.replaceChildren(...order.map((id, i) => {
        const it = task.items.find((x) => x.id === id);
        const move = (d) => () => { const j = i + d; [order[i], order[j]] = [order[j], order[i]]; changed(order); draw([id, d]); document.getElementById('live').textContent = `${it.title} is now number ${j + 1}`; };
        return h('li', { 'data-id': id }, h('div', {}, h('h3', {}, it.title), h('p', {}, it.detail)), h('div', { class: 'row' }, h('button', { class: 'quiet', type: 'button', 'data-d': '-1', disabled: locked || i === 0, 'aria-label': `Move ${it.title} up`, onclick: move(-1) }, 'Up'), h('button', { class: 'quiet', type: 'button', 'data-d': '1', disabled: locked || i === order.length - 1, 'aria-label': `Move ${it.title} down`, onclick: move(1) }, 'Down')));
      }));
      if (focus) { const li = el.querySelector(`[data-id="${focus[0]}"]`); (li.querySelector(`[data-d="${focus[1]}"]:not(:disabled)`) || li.querySelector('button:not(:disabled)'))?.focus(); }
    };
    draw();
    return { el, answer: () => order, missing: () => 0 };
  }
  // Firewall rules
  const rules = Array.isArray(saved) ? structuredClone(saved) : [];
  const list = h('div', { class: 'rules' });
  const add = h('button', { type: 'button', class: 'quiet', onclick: () => { rules.push({ action: '', src: '', dst: '', svc: '' }); changed(rules); draw(); list.lastElementChild.querySelector('select').focus(); } }, 'Add a rule');
  const draw = () => {
    list.replaceChildren(...rules.map((r, i) => {
      const f = (label, key, options) => select(label, options, r[key], (v) => { r[key] = v; changed(rules); });
      const act = (label, fn, off) => h('button', { type: 'button', class: 'quiet', disabled: off, 'aria-label': `${label} rule ${i + 1}`, onclick: () => { fn(); changed(rules); draw(); add.disabled ? list.querySelector('select')?.focus() : add.focus(); } }, label);
      return h('section', { class: 'rule', 'aria-label': `Rule ${i + 1}` }, h('b', {}, `Rule ${i + 1}`), f('Action', 'action', ['Allow', 'Deny']), f('From', 'src', task.src), f('To', 'dst', task.dst), f('Service', 'svc', task.svc), h('div', { class: 'row' }, act('Up', () => { [rules[i - 1], rules[i]] = [rules[i], rules[i - 1]]; }, i === 0), act('Remove', () => rules.splice(i, 1))));
    }));
    if (!rules.length) list.append(h('p', { class: 'sheet' }, locked ? 'No rules were written.' : 'There are no rules yet, so all traffic is blocked. Add the first one.'));
    add.disabled = locked || rules.length >= task.max;
    lock(list);
  };
  draw();
  return { el: h('div', { class: 'stack' }, h('h2', {}, `Your rules (up to ${task.max})`), list, !locked && h('div', {}, add)), answer: () => rules, missing: () => rules.reduce((m, r) => m + ['action', 'src', 'dst', 'svc'].filter((k) => !r[k]).length, 0) };
}
