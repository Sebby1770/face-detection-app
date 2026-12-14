import { $, timecode } from './ui.js';

function save(blob, extension) {
  const link = document.createElement('a');
  link.download = 'faces-' + new Date().toISOString().replace(/[:.]/g, '-') + '.' + extension;
  link.href = URL.createObjectURL(blob);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30_000);
}

// Export only the final composite. No microphone or raw video track is attached.
export function createCapture(canvas, toast) {
  let recording;
  const record = $('record');
  const supported = !!(canvas.captureStream && window.MediaRecorder);
  record.disabled = !supported;
  if (!supported) record.title = 'Recording unavailable here';

  function stop() {
    if (!recording) return;
    const { recorder, timer } = recording;
    recording = null;
    clearInterval(timer);
    if (recorder.state !== 'inactive') recorder.stop();
    recorder.stream.getVideoTracks().forEach(track => track.stop());
    $('recording').hidden = true;
    record.setAttribute('aria-pressed', 'false');
    record.setAttribute('aria-label', 'Record clip');
    record.title = 'Record clip (R)';
  }

  function toggle(audioStream) {
    if (recording) return stop();
    if (!supported) return;
    const stream = canvas.captureStream(30);
    for (const track of audioStream?.getAudioTracks() ?? []) stream.addTrack(track);
    try {
      const recorder = new MediaRecorder(stream);
      const chunks = [];
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = () => {
        if (recording?.recorder === recorder) stop();
        if (!chunks.length) return toast('No video captured. Try again.');
        const type = chunks[0].type;
        save(new Blob(chunks, { type }), type.includes('mp4') ? 'mp4' : 'webm');
        toast('Clip saved');
      };
      recorder.onerror = () => toast('The browser could not finish recording.');
      recorder.start(1000);
      const start = performance.now();
      const timer = setInterval(() => {
        const elapsed = (performance.now() - start) / 1000;
        $('recording').textContent = timecode(elapsed);
        if (elapsed >= 300) stop();
      }, 200);
      recording = { recorder, timer };
      $('recording').textContent = '00:00';
      $('recording').hidden = false;
      record.setAttribute('aria-pressed', 'true');
      record.setAttribute('aria-label', 'Stop and save clip');
      record.title = 'Stop and save clip (R)';
    } catch {
      stream.getVideoTracks().forEach(track => track.stop());
      toast('This browser could not start recording.');
    }
  }

  $('capture').onclick = () => canvas.toBlob(blob => {
    if (blob) {
      save(blob, 'png');
      toast('Snapshot saved');
    } else toast('Could not capture this frame.');
  });
  return { toggle, stop, get recording() { return Boolean(recording); } };
}
