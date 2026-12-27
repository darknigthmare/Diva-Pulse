"""Measure frame intervals for the isolated WebGL scene under SwiftShader."""
import hashlib
import json
import math
import os
from pathlib import Path
import sys

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SOURCES = ['core.js', 'skinning.js', 'skeleton.js', 'stage.js']
SAMPLE = """async ([stage, adaptive]) => {
    const s = new PulseStage.Stage(document.querySelector('canvas'));
    if (!s.available) throw Error(s.initError || 'WebGL2 required');
    s.cameraMode = 'front';
    s.dance = 'idol';
    s.setStage(stage);
    s.quality = 2;
    s.cinematicLighting = true;
    s.adaptiveRendering = adaptive;
    const marks = [], levels = [];
    for (let i = 0; i <= 144; i++) {
        const ts = await new Promise(resolve => requestAnimationFrame(resolve));
        if (i >= 24) marks.push(performance.now());
        if (i === 144) break;
        s.budget.observe(ts, true, adaptive);
        if (i >= 24) levels.push(s.budget.level);
        s.render(2.2+i/60, 120, {preview:true});
    }
    if (s.gl.getError() || s.gl.isContextLost()) throw Error('WebGL error');
    return {lastFrame:s.diagnostics(), levels,
        intervals:marks.slice(1).map((t,i) => Math.round(100*(t-marks[i]))/100)};
}"""


def measure(browser, stage, adaptive):
    page = browser.new_page(viewport={'width': 480, 'height': 270}, device_scale_factor=1)
    try:
        page.set_content('<style>body{margin:0}canvas{display:block;width:480px;height:270px}</style><canvas></canvas>')
        for source in SOURCES:
            page.add_script_tag(path=ROOT / 'src' / source)
        row = page.evaluate(SAMPLE, [stage, adaptive])
    finally:
        page.close()
    times = sorted(row['intervals'])
    assert len(times) == len(row['levels']) == 120
    percentiles = {f'p{q}': times[math.ceil(q*len(times)/100)-1] for q in (50, 95, 99)}
    print(stage, 'adaptatif' if adaptive else 'fixe', percentiles, file=sys.stderr, flush=True)
    return dict(stage=stage, adaptive=adaptive, **percentiles, **row)


def main():
    report = {
        'html': hashlib.sha256((ROOT / 'index.html').read_bytes()).hexdigest(),
        'sources': {s: hashlib.sha256((ROOT / 'src' / s).read_bytes()).hexdigest() for s in SOURCES},
        'settings': 'SwiftShader 480x270, high, 120 BPM, front/idol, no HUD or audio. '
                    '120 rAF intervals (ms) after 24 warm-up frames. Game budget thresholds.',
        'samples': [],
    }
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),
            args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        report['chromium'] = browser.version
        # Reverse the order on the second stage to vary the starting conditions.
        for stage, order in [('sakura', (False, True)), ('arena', (True, False))]:
            for adaptive in order:
                report['samples'].append(measure(browser, stage, adaptive))
        browser.close()
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    main()
