import { $, clamp, element, icon, timecode } from '../studio/ui.js?v=3';

export function createPlayback(media) {
  let samples, summary;
  const video = media.video;
  const canvas = $('trace');

  function configure({ moving, live }) {
    $('smart').hidden = $('capture').hidden = !live;
    $('transport').hidden = !moving;
    $('viewer').parentElement.classList.toggle('motion', moving);
    $('scan').hidden = $('scrub').hidden = $('duration').hidden = live;
    $('timeline').hidden = true;
    $('events').replaceChildren();
    samples = summary = null;
    if (!moving) return;
    $('scan').innerHTML = icon('chart-column') + 'Scan video';
    $('best').disabled = true;
    delete $('play').dataset.symbol;
    if (!live) {
      $('scrub').max = video.duration;
      $('duration').textContent = timecode(video.duration);
    }
  }
  function chart() {
    if (!samples?.length) return;
    const width = canvas.width = Math.max(1, canvas.clientWidth * 2);
    const ctx = canvas.getContext('2d');
    const peak = Math.max(1, ...samples.map(s => s.count));
    const step = width / samples.length;
    ctx.fillStyle = '#ffffff10';
    ctx.fillRect(0, 0, width, 52);
    ctx.fillStyle = '#79f5ceae';
    samples.forEach((s, i) => {
      const height = 48 * s.count / peak;
      ctx.fillRect(i * step, 52 - height, Math.ceil(step) - (step > 5 ? 1 : 0), height);
    });
    if (summary) {
      ctx.fillStyle = 'white';
      ctx.fillRect(clamp(video.currentTime / video.duration) * (width - 4), 0, 4, 52);
    }
  }
  function timeline(data, stats) {
    samples = data;
    summary = stats;
    $('timeline').hidden = !data.length;
    $('events').hidden = !stats;
    canvas.style.cursor = stats ? 'pointer' : 'default';
    if (stats) {
      $('scan').innerHTML = icon('refresh-cw') + 'Rescan';
      $('summary').textContent = stats.samples + ' samples · Peak ' + stats.peak + ' · Faces in ' + Math.round(stats.coverage * 100) + '%';
      $('events').replaceChildren(...stats.segments.map(segment => {
        const text = segment.count === 1 ? '1 face' : segment.count + ' faces';
        const button = element('button', '', timecode(segment.start) + ' · ' + text);
        button.title = 'Jump to ' + segment.start.toFixed(2) + 's';
        button.onclick = () => media.seek(segment.start);
        return button;
      }));
    } else {
      $('summary').textContent = 'Recent samples · Peak ' + Math.max(...data.map(s => s.count));
    }
    chart();
  }
  function position() {
    if (!media.current?.moving) return;
    const stopped = media.paused;
    const play = $('play');
    const glyph = stopped ? 'play' : 'pause';
    if (play.dataset.symbol !== glyph) {
      play.dataset.symbol = glyph;
      play.innerHTML = icon(glyph);
      play.title = media.current.live ? (stopped ? 'Resume preview' : 'Freeze frame') : (stopped ? 'Play' : 'Pause');
      play.setAttribute('aria-label', play.title);
    }
    $('best').disabled = !media.best;
    $('position').textContent = timecode(media.frame.time);
    if (!media.current.live) {
      $('scrub').value = video.currentTime;
      chart();
    }
  }
  canvas.onclick = event => {
    if (!summary) return;
    const i = Math.floor(event.offsetX / canvas.clientWidth * samples.length);
    media.seek(samples[clamp(i, 0, samples.length - 1)].time);
  };
  $('play').onclick = () => media.toggle();
  $('scrub').oninput = () => media.seek($('scrub').valueAsNumber);
  $('scan').onclick = () => media.scan();
  new ResizeObserver(chart).observe(canvas);
  return { configure, timeline, position };
}
