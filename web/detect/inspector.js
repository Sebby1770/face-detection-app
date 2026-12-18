import { $, element, icon } from '../studio/ui.js?v=3';
import { showPose } from '../studio/mesh.js?v=2';
import { color, drawCrop, label } from './preview.js?v=3';

const measurements = {
  signals: [
    ['Smile', 'smile', '#78efd1', f => f.smile],
    ['Eyes open', 'eye', '#8bbfff', f => 1 - (f.blinkLeft + f.blinkRight) / 2],
    ['Brow raise', 'scan-eye', '#c2a3ff', f => f.browRaise],
    ['Jaw open', 'circle-dot', '#ffb585', f => f.jawOpen],
  ],
  quality: [
    ['Shot score', 'aperture', '#78efd1', (_, q) => q.score / 100],
    ['Sharpness', 'focus', '#8bbfff', (_, q) => q.sharpness / 100],
    ['Brightness', 'sun', '#ffc591', (_, q) => q.light / 100],
  ],
};

function metric([name, glyph, hue]) {
  const row = element('div', 'signal');
  const nameplate = element('span');
  nameplate.innerHTML = icon(glyph) + name;
  const track = element('div', 'track');
  const bar = element('div');
  bar.style.setProperty('--color', hue);
  track.append(bar);
  row.append(nameplate, track, element('strong'));
  return row;
}

export function createInspector(select) {
  const list = $('portraits');
  let tab = 'signals', selected, frame, lastPaint, lastIds, blurred;
  function showTab(name) {
    tab = name;
    for (const button of $('tabs').children) button.setAttribute('aria-pressed', button.dataset.tab === name);
    $('angles').hidden = tab !== 'pose';
    $('metrics').hidden = tab === 'pose';
    $('tip').hidden = tab !== 'quality';
    $('metrics').replaceChildren(...(measurements[tab] || []).map(metric));
    if (frame?.faces.length) details();
  }

  function details() {
    const index = frame.faces.findIndex(face => face.id === selected);
    if (index < 0) return;
    const face = frame.faces[index], q = frame.quality[index];
    $('score').textContent = q.score;
    $('score').style.setProperty('--quality', q.score + '%');
    $('subject').textContent = label(selected);
    $('subject-color').style.setProperty('--color', color(selected));
    $('dimensions').textContent = Math.round(face.width * frame.canvas.width) + ' × ' +
      Math.round(face.height * frame.canvas.height) + ' px  ·  ' + face.points.length + ' landmarks';
    if (tab === 'pose') showPose(face, frame.mirror);
    else {
      measurements[tab].forEach(([, , , value], i) => {
        const row = $('metrics').children[i];
        const pct = Math.round(value(face, q) * 100) + '%';
        row.lastChild.textContent = pct;
        row.querySelector('.track div').style.width = pct;
      });
      if (tab === 'quality') $('tip').textContent = q.tip;
    }
  }

  function render(next, id, hide, refresh = false) {
    const ids = next.faces.map(face => face.id).join(',');
    const changed = ids !== lastIds || next.canvas !== frame?.canvas;
    const switched = selected !== id;
    const now = performance.now();
    const draw = refresh || changed || switched || hide !== blurred || !lastPaint || now - lastPaint > 120;
    frame = next;
    selected = id;
    blurred = hide;
    if (!draw) return;
    lastPaint = now;
    if (changed) {
      lastIds = ids;
      $('count').textContent = frame.faces.length;
      $('prev').disabled = $('next').disabled = frame.faces.length < 2;
      $('analysis').hidden = list.hidden = !frame.faces.length;
      $('no-results').hidden = !!frame.faces.length;
      list.replaceChildren(...frame.faces.map(face => {
        const button = element('button');
        button.style.setProperty('--color', color(face.id));
        const thumb = element('canvas');
        thumb.width = thumb.height = 192;
        thumb.setAttribute('aria-hidden', 'true');
        button.append(thumb, element('span', '', label(face.id)));
        button.onclick = () => select(face.id);
        return button;
      }));
    }
    $('save-face').disabled = blurred;
    frame.faces.forEach((face, i) => {
      const button = list.children[i];
      const thumb = button.firstChild;
      button.setAttribute('aria-pressed', selected === face.id);
      if (blurred) {
        const ctx = thumb.getContext('2d');
        ctx.fillStyle = '#2f404c';
        ctx.fillRect(0, 0, 192, 192);
        ctx.fillStyle = color(face.id);
        ctx.font = 'bold 48px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(face.id, 96, 112);
      } else drawCrop(thumb, frame.canvas, face, frame.mirror);
      if ((switched || changed) && selected === face.id && list.scrollWidth > list.clientWidth) {
        list.scrollLeft += button.getBoundingClientRect().left - list.getBoundingClientRect().left - (list.clientWidth - button.clientWidth) / 2;
      }
    });
    details();
  }
  function step(direction) {
    const faces = frame?.faces;
    if (!faces?.length) return;
    const index = faces.findIndex(face => face.id === selected);
    select(faces[(index + direction + faces.length) % faces.length].id);
  }
  for (const button of $('tabs').children) button.onclick = () => showTab(button.dataset.tab);
  $('prev').onclick = () => step(-1);
  $('next').onclick = () => step(1);
  $('shot').onclick = () => showTab('quality');
  showTab('signals');
  return { render, step };
}
