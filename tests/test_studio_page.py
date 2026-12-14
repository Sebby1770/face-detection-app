"""The Pages studio keeps the reveal comparison, the face meter, and the 3.2 controls."""

from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "web"


def test_studio_markup_has_reveal_and_meter() -> None:
    home = (ROOT / "index.html").read_text(encoding="utf-8")
    assert 'href="./redact.html#redact"' in home
    assert 'href="./redact.html#attendance"' in home
    html = (ROOT / "redact.html").read_text(encoding="utf-8")
    css = (ROOT / "styles.css").read_text(encoding="utf-8")
    js = (ROOT / "app.js").read_text(encoding="utf-8")
    assert 'id="reveal"' in html
    assert 'id="meter"' in html
    assert 'id="mask-color"' in html
    assert 'id="queue-prev"' in html
    assert 'id="queue-next"' in html
    assert 'id="queue-label"' in html
    assert "multiple" in html
    assert "Cover the room." in html
    assert "Faces studio 3.5" in html
    assert 'id="export-boxes"' in html
    assert "function toggleFaceId(" in js
    assert "function boxesJson()" in js
    assert 'id="roster"' in html
    assert "function paintRoster()" in js
    assert "function toggleKeepAll()" in js
    assert "function nudgeStrength(" in js
    assert "#roster" in css
    assert 'id="strength"' in html
    assert "function maskStrength()" in js
    assert "function cycleMaskColor()" in js
    assert "function downloadName()" in js
    assert "state.peek" in js
    assert "@keyframes sweep" in css
    assert ".stage .scan" in css
    assert ".queue" in css
    assert "function maskColor()" in js
    assert "function nudgeReveal(" in js
    assert "function stepQueue(" in js
    assert "ctx.fillStyle = maskColor()" in js
