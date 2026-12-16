# Faces

**Live site:** [https://sebby1770.github.io/face-detection-app/](https://sebby1770.github.io/face-detection-app/)

Detect faces in photos, video and live camera feeds. Select a face to inspect it, scan a clip for changes in the group or save the clearest shot. The browser processes the media on your device.

## Face detection

Run the static site from the repository root with Python 3.

```sh
python3 -m http.server 4780 --bind 127.0.0.1 --directory web
```

Visit [localhost:4780](http://localhost:4780/). No build or API key is needed. Camera access requires HTTPS or localhost.

1. **Select a face** in the group photo or thumbnail strip. Inspect facial movements, head pose, lighting and sharpness. Switch between numbered boxes, mesh, points and blur. Zoom to a face or download a square crop.
2. **Try the [sample clip](https://sebby1770.github.io/face-detection-app/#video)** or choose **Group photo → Sample clip**. Press **Scan video** to see the face count change at three and six seconds. Click a segment or the chart to jump to that moment. **Best frame** favors the largest group, then a combination of sharpness, lighting, framing, head pose and eye openness. This heuristic helps compare shots from a scene. It does not measure detection confidence.
3. **Open media** accepts multiple images and videos. You can also drag files in or paste an image. **Start camera** tracks live and keeps a rolling history of up to 1,500 samples. Freezing the preview leaves the camera running. Choose **Stop camera** to release it.
4. **Export results** saves the full processed frame as PNG, measurements as CSV or landmarks as JSON. A timeline export includes samples with zero faces. Positions are relative to the unmirrored source frame. Photos are scaled to at most 2,880 pixels on the longest side and video to 1,600.

Detect uses the [bundled MediaPipe model](web/studio/vendor/README.md) to find up to 12 faces per frame. The [sample photos](web/detect/assets/friends.md) include precomputed landmarks for a fast first view. The sample video, camera and local files run through the detector. For photos, an optional extra pass scans overlapping regions for smaller faces. Video scanning uses roughly three samples per second up to 300 evenly spaced observations per file.

**Privacy and limits.** Track numbers follow position and motion within a session. They can change after occlusions, cuts or seeking and do not identify people. Small faces and brief appearances can be missed. Check every mask before sharing, and use Redact for manual corrections. Measurement files can contain sensitive data even when exported from a blurred preview. Closing the tab clears the session. Downloads remain on your device.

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
