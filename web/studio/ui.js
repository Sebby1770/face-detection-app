export const $ = id => document.getElementById(id);
export const icon = name => '<svg class="icon" aria-hidden="true"><use href="./studio/assets/icons.svg?v=2#' + name + '"></use></svg>';
export const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
export const timecode = seconds => [Math.floor(seconds / 60), Math.floor(seconds % 60)]
  .map(number => String(number).padStart(2, '0')).join(':');

export function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

export function controls(root, context = {}) {
  function add(node) {
    root.append(node);
    return node;
  }

  function choice(type, label, value, options, onChange) {
    const group = add(element('div', 'choice ' + type));
    if (label) group.append(element('span', 'field-label', label));
    const items = element('div', 'items');
    items.setAttribute('role', 'group');
    items.setAttribute('aria-label', label);
    group.append(items);
    for (const [key, name] of Object.entries(options)) {
      const item = element('button');
      item.setAttribute('aria-pressed', key === String(value));
      if (type === 'swatches') {
        item.style.setProperty('--swatch', key);
        item.title = name;
        item.setAttribute('aria-label', name);
        item.innerHTML = icon('check');
      } else {
        item.textContent = name;
      }
      item.onclick = () => {
        for (const button of items.children) button.setAttribute('aria-pressed', button === item);
        onChange(key);
      };
      items.append(item);
    }
    return group;
  }

  return {
    root, ...context,
    section: title => add(element('h3', 'subheading', title)),
    note: text => add(element('p', 'note', text)),
    button(label, onClick, primary = false) {
      const button = add(element('button', primary ? 'action primary' : 'action', label));
      button.onclick = onClick;
      return button;
    },
    segments: (...args) => choice('segments', ...args),
    swatches: (...args) => choice('swatches', ...args),
    toggle(label, checked, onChange) {
      const row = add(element('label', 'toggle'));
      const box = element('input');
      box.type = 'checkbox';
      box.role = 'switch';
      box.checked = checked;
      box.onchange = () => onChange(box.checked);
      row.append(element('span', '', label), box);
      return row;
    },
    select(label, value, options, onChange) {
      const row = add(element('label', 'select', label));
      const select = element('select');
      for (const [key, name] of Object.entries(options)) select.add(new Option(name, key));
      select.value = value;
      select.onchange = () => onChange(select.value);
      row.append(select);
      return row;
    },
    range(label, value, min, max, step, suffix, onChange) {
      const row = add(element('label', 'range'));
      const input = element('input');
      const readout = element('span', 'readout');
      const header = element('span', 'field-label', label);
      header.append(readout);
      Object.assign(input, { type: 'range', min, max, step, value });
      input.setAttribute('aria-label', label);
      const refresh = () => {
        readout.textContent = input.value + suffix;
        input.style.setProperty('--level', 100 * (input.value - min) / (max - min) + '%');
      };
      refresh();
      input.oninput = () => {
        refresh();
        onChange(input.valueAsNumber);
      };
      row.append(header, input);
      return row;
    },
  };
}
