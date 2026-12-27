"""Launch the standalone game on a private HTTP origin. All data stays in a disposable profile."""
from contextlib import contextmanager
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
from scene_http import serve_build

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(os.environ.get('PULSE_QA_DIR', ROOT/'qa/v37/project'))
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
        '--autoplay-policy=no-user-gesture-required']
READY = ('window.PulseApp && document.documentElement.dataset.live34Ready==="true" && '
         'document.documentElement.dataset.gameReady==="true" && !PulseApp.busy')


def check(label, result):
    if not result:
        raise AssertionError(label)
    print('PASS', label, flush=True)


@contextmanager
def project(width=900, height=650, *, engine='chromium', quota=None, back_cache=False, **options):
    OUT.mkdir(exist_ok=True, parents=True)
    with serve_build() as url, sync_playwright() as pw:
        browser = (pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'), args=ARGS,
                                      ignore_default_args=['--disable-back-forward-cache'] if back_cache else None)
                   if engine=='chromium' else getattr(pw,engine).launch())
        context = dict(viewport=dict(width=width,height=height),**options)
        p = browser.new_context(**context).new_page() if back_cache else browser.new_page(**context)
        errors = []
        p.on('pageerror', lambda e: errors.append(str(e)))
        try:
            if quota is not None:
                # IndexedDB caches the available space on its first commit.
                p.goto(url+'manifest.webmanifest')
                session=p.context.new_cdp_session(p)
                session.send('Storage.overrideQuotaForOrigin',dict(origin=url.rstrip('/'),quotaSize=quota))
            p.goto(url, wait_until='domcontentloaded')
            p.wait_for_function(READY)
            yield p
            assert not errors, errors[:5]
        finally:
            browser.close()
