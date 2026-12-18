# Changelog

## Group photos and video privacy — 2026-12-18

- Added guided group capture with a configurable Smart shutter, a media tray and a four-person sample photo.
- Added targeted area scans, an interactive 3D landmark viewer and OBJ export.
- Added photo comparison, filters, contact sheets, CSV reports and ZIP downloads.
- Added fixed mask regions, three mask styles and silent video export for clips up to three minutes.
- Updated the floating controls, keyboard interactions and mobile layout. Added a light theme.

## Face detection — 2026-12-16

- Added a Detect workspace for photos, clips and live camera feeds with up to 12 faces, temporary tracks and a small-face scan for photos.
- Added an inspector for landmarks, pose, facial movement and photo quality, plus per-face crops and blur controls.
- Added video scanning, face-count timelines, a best-frame picker and local PNG, JSON and CSV downloads.
- Included a generated group photo and nine-second sample clip. Kept Studio, Redact and Attendance in the main navigation.

## Faces Studio — 2026-12-14

- Added a local browser studio with ten modes, a generated demo portrait, camera and photo inputs, and processed image and video export.
- Kept Redact and Attendance available in the workspace navigation and through their original hash links.
- Bundled tracking and visual assets in the static site and added Node tests to CI.

## 3.5.0 — 2026-12-01

### Added

- Keys `1` through `9` keep or cover the face with that id.
- Export boxes downloads a JSON list of the detected faces and the extra boxes. The file stays in this browser.

## 3.4.0 — 2026-12-01

### Added

- A roster under the meter lists each detected face. Click a chip to keep that face or cover it again.
- `k` keeps every face, or covers them all when they are already kept.
- `-` and `=` nudge mask strength by one step.

## 3.3.0 — 2026-12-01

### Added

- Mask strength, 1–5, changes the blur radius and the pixel size. The default of 3 matches the previous look.
- `c` cycles a small set of solid mask colors. Hold space to peek at the whole original, then release to return to the reveal bar.
- Downloads are named from the open shot, as `redacted-<name>.png`.

## 3.2.0 — 2026-12-01

### Added

- Solid masks take a color. The default stays black.
- Open several images at once. Previous and Next, or the arrow keys, step through that queue.
- `[` and `]` nudge the reveal bar by 5 points.

## 3.1.0 — 2026-12-01

### Added

- Faces Studio on the Pages demo: full-bleed title, glass controls, scan frame, and a faces-seen meter.
- A reveal bar compares the original photo with the redacted frame. Cover percent is shown in the HUD.
- Attendance desk brand uses the same gold and mint palette.

## 3.0.0 — 2026-09-02

Merged **face-recognition-attendance** into this repo. One product, **Faces**:
privacy redaction *and* local attendance.

### Added
- Unified CLI `faces redact …` and `faces attendance …` (old `face-detection` and `attendance` scripts still work).
- Attendance package: LBPH enroll/mark, SQLite, kiosk PIN, calendar, local JSON API, Tkinter GUI.
- Studio nav: Redact (in-tab) and Attendance (desk). GitHub Pages ships both.
- `tests/attendance/` from the attendance suite.

### Changed
- Requires Python 3.10+ and `opencv-contrib-python` (LBPH).
- Product version 3.0.0.

## 2.4.0 — 2026-08-31

### Added
- GitHub Pages demo at https://sebby1770.github.io/face-detection-app/ (Chrome/Edge FaceDetector, click-to-keep a host, drag extra boxes).
- Browser demo: ellipse vs box, feather, drag-and-drop, HUD, keys `s`/`b`/`p`/`e`/`f`/`z`.

## 2.3.1 — 2026-08-31

### Added
- After a run, print the track IDs that were seen so `--keep-ids` / `--redact-ids` is guesswork-free.

## 2.3.0 — 2026-08-31

### Added

- Review HUD lists current track IDs (`IDs: 1,2,5`) so `--keep-ids` / `--redact-ids` can be chosen from the preview window
- Held tracks with detector misses show `hold #N m/H` using `--hold-frames` (for example `hold #3 1/2`)
- Preview key `f` toggles feather between 0 and 8; still images reprocess from the untouched source
- `--min-size N` drops detections whose width or height is below N pixels before tracking (default 0)
- Coverage summary and totals include unique ID observations (`id observations`) and files with no faces

### Privacy

- `--min-size` can hide small true faces as well as noise. Review output before sharing, especially when IDs are used to keep a host visible.

## 2.2.0 — 2026-08-31

### Added

- Landmark-aware ellipse masks: with YuNet's 5 points (eyes, nose, mouth corners), the ellipse expands ~0.55× bbox height above the eyes and ~0.35× below the mouth, plus 0.25× bbox width on the landmark x-range
- Preview keys: `e` toggles box/ellipse, `p` toggles pixelate (same remember-previous-mode behavior as `b` / blur)
- Empty-frame HUD line `NO FACE this frame` when a preview frame has no tracks
- Coverage totals include `warning` when `miss_frame_rate >= 0.25`; batch and CLI print a coverage summary and emit that warning to stderr

### Privacy

- Landmark ellipses still depend on a correct detection. Review output; a high empty-frame rate is a miss signal, not a guarantee that the media had no faces.

## 2.1.0 — 2026-08-31

### Fixed

- Still-image preview no longer double-counts the first frame in session analytics (`--export-stats`)
- `--identify` now errors instead of implying face-crop export is available

### Changed

- Ellipse masks stretch 1.20× vertically and 1.08× horizontally, clamped to the frame
- Coverage JSON records skipped existing outputs, files with no faces, miss-frame rate, and total frames
- Batch prints how many files were skipped and mentions `--overwrite`

### Privacy

- This release does not export face crops. Use `--review` then `--keep-ids` / `--redact-ids`.

## 2.0.0 — 2026-08-31

Privacy-first Face Privacy Redactor 2.0. Defaults stay a solid black box, 25% padding, two-frame hold, and no diagnostic overlays on saved media.

### Added

- Ellipse masks (`--mask ellipse`) and optional feathered edges (`--feather N`)
- Directory batch redaction that mirrors relative paths, plus `--coverage` JSON
- Selective `--redact-ids` / `--keep-ids` (keep wins when an ID is in both lists)
- `--review` window HUD, `--export-stats` session JSON, and optional pose yaw indicators
- Positional source path as an alias of `--input`
- `--pixelate` shortcut alongside `--blur`
- Packaging metadata, `face-detection` console script, and CI on Python 3.9 and 3.12

### Changed

- Interactive HUD can show peak/unique counts; recordings and snapshots remain clean unless `--overlays` is set

### Privacy

- Face crops are not exported. `--identify` is reserved and does not enable a gallery in this release.
- Detection can still miss faces. Review output before sharing.
