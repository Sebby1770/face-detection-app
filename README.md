# Faces

**Live site:** [https://sebby1770.github.io/face-detection-app/](https://sebby1770.github.io/face-detection-app/)

Detect faces in photos, video and live camera feeds. Select a face to inspect it, scan a clip for changes in the group or save the clearest shot. The browser processes the media on your device.

## Face detection

Run the static site from the repository root with Python 3.

```sh
python3 -m http.server 4780 --bind 127.0.0.1 --directory web
```

Visit [localhost:4780](http://localhost:4780/). No build or API key is needed. Camera access requires HTTPS or localhost.

### Try it without a camera

| Task | How to try it |
| --- | --- |
| Explore one face | Select a numbered box or thumbnail in [Coast trip](https://sebby1770.github.io/face-detection-app/). Switch between boxes, mesh, points and masks. **3D view** lets you rotate a face with the pointer or arrow keys. Export its approximate, unmirrored wireframe as an OBJ containing points and edges. |
| Compare two group shots | Open [Batch review](https://sebby1770.github.io/face-detection-app/#review). Uncheck **Studio portrait** and choose **Compare**. The two cards show averages across each group. Select a photo to inspect individual faces. |
| Find a moment in a clip | Open the [sample video](https://sebby1770.github.io/face-detection-app/#video) and choose **Scan video**. Click the chart or a time to jump. The sample changes from one face to two at three seconds and to three at six seconds. |
| Mask a video | Choose **Mask** and select blur, pixelation or solid fill. **Draw mask** adds a rectangle that stays in the same place throughout the clip. Choose **Export results → Masked video**. Keep the tab visible while it processes in real time. |

### Your own photos, video and camera

- **Open media** replaces the tray. Use **+** to append files, or drag files in and paste images. On a photo, use the scan icon in the upper right to draw a box around a small face that was missed. Include some space around the head. The additional detections follow that file into batch review.
- **Batch review** works on photos in the tray. Sort by face count, shot quality, name or original order. Filter for groups, possible blinks, empty shots or errors. Export selected shots as a contact sheet, CSV report or ZIP of individual crops, annotated images or masked images. Sheets use 12 photos per page. ZIP exports are limited to 256 MiB.
- **Start camera** enables tracking and keeps up to 1,500 recent samples. **Capture** adds a still to the tray. **Smart shutter** waits for the requested group size and optional open eyes, smiles and steady poses. A broken condition restarts the countdown. Captures include masks when the Mask overlay is visible. Freezing leaves the camera on. Stop the camera to release it. Opening Batch review stops the camera.
- **Best frame** favors more visible faces, then uses sharpness, lighting, framing, head pose and eye openness to compare shots. The score is a heuristic for choosing a frame within a scene. It does not measure detection confidence.
- **Export results** includes full-frame PNG, measurement CSV and landmark JSON. Timeline exports include samples with zero faces. Coordinates refer to the unmirrored source. Photos are processed at up to 2,880 pixels on the long side, video at 1,600. Masked video exports are silent, limited to three minutes and 1,280 pixels on the long side. Recording support and output format depend on the browser.

### Privacy and detection limits

Detect uses the [bundled MediaPipe model](web/studio/vendor/README.md) to find up to 12 visible faces. The [coastal group](web/detect/assets/coast.md) and [other samples](web/detect/assets/friends.md) use synthetic images. Sample stills have precomputed landmarks for fast loading. Local uploads, the sample clip and live video run through the detector. An extra scan of overlapping photo regions helps find small faces. Video timelines use roughly three samples per second, capped at 300 observations per file.

Track numbers follow position and motion. They can change across cuts, overlaps or seeking and do not identify people. **Check every mask before sharing.** Small faces and quick appearances may be missed. When no face is detected, Mask covers the entire frame. Masked ZIPs include fixed regions and cover every detected face, including temporarily revealed ones. Contact sheets, crops and annotated exports show original imagery. Measurements and OBJ files can also be sensitive. Hiding overlays produces a clean preview and clean image export.

Media and measurements stay in the browser session. Only the light or dark theme preference is saved by Detect. Refresh to clear the session. Files you downloaded remain on your device.

## Faces Studio

Choose [Studio](https://sebby1770.github.io/face-detection-app/studio.html) for the ten interactive modes. The demo starts with a [generated portrait](web/studio/assets/portrait.md) and its precomputed landmarks. Choose **Demo image → Open local image** to try a photo or **Start camera** for live tracking.

| Mode | How to use it |
| --- | --- |
| Mesh | Inspect up to three faces. Switch between the triangle mesh, points and contours. Adjust opacity and color, show boxes and read yaw, pitch and roll. |
| Effects | Choose lighting, a lens and a reaction. Smile, wink, raise your eyebrows or open your mouth to trigger sparkles or hearts. |
| Try-on | Try “gold aviators and soft blush”, “make them smaller”, “blonde bob”, “remove glasses” or “clear all”. A local phrase parser edits tracked overlays. Hair is illustrated and the previews are approximate. |
| Synth | Enable sound. Raise your eyebrows for pitch, open your mouth for a brighter low-pass filter and tilt to pan. Use the pointer on a still image. |
| Parallax | Lean or move closer to change the viewing position in a WebGL scene. Recenter from your normal seat. On stills, move the pointer. A 3D point cloud provides a fallback. |
| Controls | Paste a script, tilt to scroll and wink to click play or pause. In Targets, aim with head direction and estimated gaze, then wink or dwell to score. Controls operate inside this app. |
| Focus | Set your seated position. Watch drift, active tracking time, blink rate and optional break reminders. These are personal cues with no medical interpretation. |
| Trainer | Practice holding a neutral expression. Each round starts with a one-second reference. Brow tension, lip pressure, mouth motion and rapid blink pairs affect the score. The score cannot tell whether someone is lying. |
| Shield | Share just the studio window. A second detected face, a turned head, an averted gaze or lost tracking blurs or hides the feed. Use **Lock preview** to cover it manually. This mode only protects the studio output. Small or obscured faces can be missed, and the background mask is approximate. |
| Framing | Tune face height and follow speed. Open your mouth wide or raise your brows for a simulated dolly zoom using feathered foreground masks. |

### Capture and privacy

The studio processes your camera, local photos, scripts and prompts in the tab. It loads the [bundled MediaPipe runtime and model](web/studio/vendor/README.md) from the same origin when you first select a camera or local photo. The largest detected face drives the single-person tools. The studio does not request microphone access or send frames to a server. Stop the camera to release it. Switching modes keeps the current input and resets temporary sessions.

- **S** downloads the processed frame as a PNG. **R** starts or stops local recording for up to five minutes. Clips use the browser's supported WebM or MP4 format. Enable Synth sound before recording to include music. Controls and prompter text stay out of the capture.
- Switching modes or inputs, resetting a mode or hiding the tab ends a recording and downloads it. Save before navigating away.
- **M** toggles mirroring. **F** expands the full frame. **H** hides the expanded controls for screen sharing. **Esc** restores the workspace. **?** opens the guide.

The studio uses [Manrope](web/studio/assets/manrope-LICENSE.txt) and [Lucide icons](web/studio/assets/lucide-LICENSE.txt). All assets ship with the site.

## Redact and Attendance

| Mode | What it does |
| --- | --- |
| **Redact** | YuNet / Haar detection, solid / blur / pixelate masks, webcam, images, video, folders |
| **Attendance** | Enroll students, LBPH recognition, SQLite present/late/excused, kiosk PIN, calendar, local API |

The Redact desk redacts in the tab (Chrome/Edge face detector), shows a reveal comparison and a face meter, tints solid masks, sets blur and pixel strength, and steps through a queue of opened shots. A roster keeps or covers each face, and keys 1–9 toggle a face by id. Export boxes saves that list as JSON. Hold space to peek at the original. It also hosts the attendance desk. Point the desk at a local API with `faces attendance serve`.

## Install

```bash
git clone https://github.com/Sebby1770/face-detection-app.git
cd face-detection-app
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
pip install -e .
```

YuNet downloads into `./models/` on first redact run (`python download_model.py` to pre-fetch).

## CLI

```bash
faces --help

# Privacy redaction
faces redact portrait.jpg --output out.png --headless
faces redact --input interview.mp4 --output out.mp4 --headless --redaction pixelate

# Attendance
faces attendance                         # Tkinter GUI
faces attendance students add --roll 1 --name Ada
faces attendance mark --roll 1
faces attendance report digest --date today
faces attendance serve --port 8768
```

Original entry points still work: `python face_detection.py`, `python -m attendance.cli`.

### Redact flags

See `faces redact --help`. Conservative defaults: solid black masks, 25% padding, two-frame dropout hold. `--keep-ids` leaves a host visible.

### Attendance commands

Same surface as before: `train`, `register-folder`, `import-students`, `mark`, `report`, `calendar`, `streaks`, `holidays`, `alerts`, `backup`, `restore-db`, `doctor`, `export`, PIN kiosk, and the loopback JSON API.

## Tests

```bash
pip install -r requirements-dev.txt
python -m pytest -q
```

The browser modules use Node 22. Run their tests with `node --test tests/js/*.test.mjs`. Neither suite requires a camera. Python CI uses `opencv-contrib-python-headless`.

## Layout

```
face_detection.py   redact CLI
detectors.py        YuNet + Haar
pipeline.py         redaction + overlay
attendance/         recognition, SQLite, GUI, API
faces.py            unified dispatcher
web/                Pages site, redaction and attendance desks
web/detect/         face inspector, video timeline and sample media
web/studio/         on-device tracking, modes and assets
```

## License

MIT for the application. Bundled third-party assets retain their own licenses.
