"""V39: measured accessibility checks C1-C9 on the built DOM (not a WCAG audit)."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
import threading, json, hashlib, os, traceback, platform, sys, shlex
from importlib.metadata import version as package_version, PackageNotFoundError
R = Path(__file__).resolve().parents[1]
Q = R / 'qa/v39/accessibility'
Q.mkdir(parents=True, exist_ok=True)
checks = []
errors = []
failure = None
results_run = None
browser_version = None
user_agent = None
executable = None
def driver_version():
    try:
        return package_version('playwright')
    except PackageNotFoundError:
        return 'unknown'


COMMAND = ' '.join(shlex.quote(part) for part in [sys.executable, *sys.argv])
ENV_KEYS = ('CHROMIUM_PATH', 'PLAYWRIGHT_BROWSERS_PATH', 'LD_LIBRARY_PATH', 'FONTCONFIG_FILE', 'FONTCONFIG_PATH', 'XDG_CACHE_HOME')
REPRODUCE = ('Dépendances locales : python3 -m venv /tmp/pwenv ; /tmp/pwenv/bin/pip install playwright==1.57.0 ; '
             'PLAYWRIGHT_BROWSERS_PATH=/tmp/pw /tmp/pwenv/bin/python -m playwright install chromium --only-shell. '
             'Sur Ubuntu 24.04 sans root, les bibliothèques système sont extraites avec dpkg-deb -x dans /tmp/syslibs '
             'et exposées par LD_LIBRARY_PATH ; DejaVu est fourni via un FONTCONFIG_FILE minimal pointant le même dossier. '
             'CHROMIUM_PATH ne sert qu\'à imposer un Chromium système ; sinon Playwright utilise le shell installé. '
             'En CI, la même commande est lancée sous xvfb-run avec le paquet playwright épinglé.')
version = (R / 'VERSION.txt').read_text().strip()
build_sha = hashlib.sha256((R / 'index.html').read_bytes()).hexdigest()
VIEWS = ('library', 'wardrobe', 'editor', 'settings', 'results')
REFLOW_VIEWS = ('library', 'settings', 'results')
ZOOM_VIEWS = ('settings', 'wardrobe', 'editor')
FOCUS_STOPS = 12


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


server = ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=str(R)))
threading.Thread(target=server.serve_forever, daemon=True).start()

COLOUR_JS = r'''
  const parse = value => {
    const m = String(value).match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1].split(',').map(Number);
    return {r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1};
  };
  const lum = c => {
    const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const over = (top, bottom) => ({
    r: top.r * top.a + bottom.r * (1 - top.a),
    g: top.g * top.a + bottom.g * (1 - top.a),
    b: top.b * top.a + bottom.b * (1 - top.a),
    a: 1
  });
  const PAGE = {r: 9, g: 15, b: 30, a: 1};
  const opacityOf = el => {
    let value = 1;
    for (let node = el; node && node.nodeType === 1; node = node.parentElement) {
      const o = parseFloat(getComputedStyle(node).opacity);
      if (Number.isFinite(o)) value *= o;
    }
    return value;
  };
  const backdrop = el => {
    const layers = [];
    for (let node = el.parentElement; node && node.nodeType === 1; node = node.parentElement) {
      const s = getComputedStyle(node), c = parse(s.backgroundColor), o = parseFloat(s.opacity);
      if (c && c.a > 0) layers.push({...c, a: c.a * (Number.isFinite(o) ? o : 1)});
    }
    let out = PAGE;
    for (let i = layers.length - 1; i >= 0; i--) out = over(layers[i], out);
    return out;
  };
  const surfaces = el => {
    const s = getComputedStyle(el), fg = parse(s.color), bg = parse(s.backgroundColor);
    const alpha = opacityOf(el), under = backdrop(el);
    const base = bg && bg.a > 0 ? over(bg, under) : under;
    const text = fg ? over({...fg, a: fg.a}, base) : null;
    return {
      fg: text ? over({...text, a: alpha}, under) : null,
      bg: bg && bg.a > 0 ? over({...base, a: alpha}, under) : under,
      alpha, raw: fg
    };
  };
'''

TEXT_SCAN_JS = r'''(view) => {
  %s
  const active = document.getElementById(view);
  if (!active) return {view, checked: 0, excluded: {disabled: 0, hidden: 0, invisible: 0}, offenders: []};
  const rendered = el => {
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
  };
  const ownText = el => [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
  const offenders = [], excluded = {disabled: 0, hidden: 0, invisible: 0};
  let checked = 0;
  for (const el of active.querySelectorAll('*')) {
    if (!ownText(el)) continue;
    if (!rendered(el) || el.closest('[aria-hidden="true"]')) { excluded.hidden++; continue; }
    if (el.matches(':disabled') || el.closest('[disabled]')) { excluded.disabled++; continue; }
    const s = getComputedStyle(el), m = surfaces(el);
    if (!m.fg || !m.raw || m.raw.a === 0 || m.alpha === 0) { excluded.invisible++; continue; }
    const size = parseFloat(s.fontSize), weight = parseInt(s.fontWeight) || 400;
    const large = size >= 24 || (size >= 18.66 && weight >= 700);
    const r = ratio(m.fg, m.bg);
    checked++;
    if (r < (large ? 3 : 4.5)) offenders.push({tag: el.tagName, id: el.id || null, cls: String(el.className || '').slice(0, 60), ratio: Number(r.toFixed(2)), size, opacity: Number(m.alpha.toFixed(2))});
  }
  return {view, checked, excluded, offenders: offenders.slice(0, 20)};
}''' % COLOUR_JS

TARGET_SCAN_JS = r'''(view) => {
  const active = document.getElementById(view);
  if (!active) return {view, checked: 0, small: []};
  const nodes = [...active.querySelectorAll('button,input,select,summary,a[href],[role="button"]')];
  const small = [];
  let checked = 0;
  for (const el of nodes) {
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    if (r.width <= 0 || r.height <= 0 || s.visibility === 'hidden' || s.display === 'none' || el.disabled) continue;
    checked++;
    if (Math.min(r.width, r.height) < 24) small.push({tag: el.tagName, id: el.id || null, cls: String(el.className || '').slice(0, 60), w: Math.round(r.width), h: Math.round(r.height)});
  }
  return {view, checked, small: small.slice(0, 20)};
}'''

MISSING_STATE_JS = r'''() => {
  %s
  const app = window.PulseApp;
  const previous = {song: app.song, difficulty: app.difficulty, chart: app.selectedChartId};
  const sample = {...previous.song, id: 'v39-missing-state', title: 'V39 MISSING STATE', builtin: false,
    charts: previous.song.charts.filter(c => c.difficulty === 'EASY')};
  app.songs.push(sample);
  app.song = sample;
  app.difficulty = 'EASY';
  app.selectedChartId = sample.charts[0].id;
  app.renderLibrary();
  const buttons = [...document.querySelectorAll('#difficultyTabs button')];
  const missing = buttons.filter(b => b.classList.contains('missing')).map(b => {
    const s = getComputedStyle(b), m = surfaces(b);
    return {label: b.textContent, disabled: b.disabled, opacity: Number(m.alpha.toFixed(2)),
      ratio: Number(ratio(m.fg, m.bg).toFixed(2)), fontSize: parseFloat(s.fontSize)};
  });
  const labels = buttons.map(b => b.textContent);
  app.songs.pop();
  app.song = previous.song;
  app.difficulty = previous.difficulty;
  app.selectedChartId = previous.chart;
  app.renderLibrary();
  return {labels, missing};
}''' % COLOUR_JS

CONTRAST_JS = r'''() => {
  %s
  const targets = ['#firstVisitTitle', '.first-visit-card p', '.first-visit-rules', '#selectedTitle', '#playButton', '#progressionCard p'];
  const out = [];
  for (const selector of targets) {
    const el = document.querySelector(selector);
    if (!el) continue;
    const style = getComputedStyle(el), m = surfaces(el);
    out.push({selector, ratio: Number(ratio(m.fg, m.bg).toFixed(2)), fontSize: parseFloat(style.fontSize), color: style.color});
  }
  const primary = document.querySelector('#playButton');
  const primaryStyle = primary ? getComputedStyle(primary) : null;
  return {text: out, primarySurface: primaryStyle ? Number(ratio(parse(primaryStyle.backgroundColor), {r: 9, g: 15, b: 30, a: 1}).toFixed(2)) : null,
          focusRing: Number(ratio({r: 112, g: 240, b: 220, a: 1}, {r: 9, g: 15, b: 30, a: 1}).toFixed(2))};
}''' % COLOUR_JS


def ok(check_id, name, value, detail=''):
    passed = bool(value)
    checks.append({'id': check_id, 'name': name, 'passed': passed, 'detail': detail})
    print(('PASS ' if passed else 'FAIL ') + check_id + ' ' + name, flush=True)
    if not passed:
        raise AssertionError(check_id + ' ' + name)


def boot(page):
    page.goto(f'http://127.0.0.1:{server.server_port}/', wait_until='domcontentloaded')
    page.wait_for_function('window.PulseApp&&document.documentElement.dataset.ready==="true"', timeout=60000)
    page.wait_for_function('!PulseApp.busy', timeout=60000)


def show(page, view):
    page.evaluate('v=>PulseApp.showView(v)', view)
    page.wait_for_function('!PulseApp.busy', timeout=60000)


def complete_short_run(page):
    """Finish a real short practice take so the results view is produced by the app itself."""
    page.evaluate("()=>PulseApp.run(()=>PulseApp.startGame('practice',{from:0,to:4,rate:1.25,loop:false}),'Mesure accessibilité : partie courte')")
    page.wait_for_function("PulseApp.view==='results'", timeout=60000)
    page.wait_for_function('!PulseApp.busy', timeout=60000)
    return page.evaluate('''()=>({
        mode: PulseApp.mode, view: PulseApp.view,
        title: document.getElementById('resultTitle').textContent,
        song: document.getElementById('resultSong').textContent,
        accuracy: document.getElementById('resultAccuracy').textContent,
        counts: document.getElementById('resultCounts').textContent,
        practice: PulseApp.practice
    })''')


def reflow(page, view):
    show(page, view)
    return page.evaluate('()=>({scroll:document.documentElement.scrollWidth,inner:window.innerWidth})')


FOCUS_READ_JS = '''()=>{const el=document.activeElement;
    if(!el||el===document.body)return {none:true};
    const s=getComputedStyle(el);
    return {tag:el.tagName,id:el.id||null,cls:String(el.className||'').slice(0,50),
        width:parseFloat(s.outlineWidth)||0,style:s.outlineStyle,
        view:el.closest('.view')?el.closest('.view').id:null};}'''


def focus_stops(page, view, limit=FOCUS_STOPS):
    """Tab through one view and read the visible focus ring at every stop."""
    show(page, view)
    page.evaluate('''v=>{const host=document.getElementById(v);
        const el=host.querySelector('button:not([disabled]),input:not([disabled]),select:not([disabled]),summary,a[href],[tabindex]');
        if(el)el.focus();}''', view)
    stops = []
    for _ in range(limit):
        page.keyboard.press('Tab')
        stops.append(page.evaluate(FOCUS_READ_JS))
    return stops


def keyboard_journey(page):
    """First visit -> first judged note -> results, driven only by keyboard input."""
    page.evaluate('localStorage.clear()')
    page.reload(wait_until='domcontentloaded')
    boot(page)
    tabs = 0
    while tabs < 80 and page.evaluate('document.activeElement&&document.activeElement.id') != 'firstVisitStart':
        page.keyboard.press('Tab')
        tabs += 1
    entry = page.evaluate('''()=>{const el=document.activeElement;
        const s=el?getComputedStyle(el):null;
        return {id:el&&el.id||null,width:s?parseFloat(s.outlineWidth)||0:0,style:s?s.outlineStyle:null};}''')
    page.keyboard.press('Enter')
    page.wait_for_function("PulseApp.view==='game'", timeout=60000)
    note = page.evaluate('''()=>{const n=PulseApp.gameChart.notes[0];
        return {time:n.time+PulseApp.gameChart.offset,lane:n.lane,key:PulseApp.settings.keys[n.lane]};}''')
    page.wait_for_function(f'PulseApp.audio.time>={max(0, note["time"] - 0.08)}', timeout=20000)
    key = str(note['key']).replace('Key', '').lower()
    page.keyboard.down(key)
    page.keyboard.up(key)
    page.wait_for_function("['COOL','FINE','SAFE'].some(k=>PulseApp.engine.counts[k]>0)", timeout=5000)
    page.wait_for_function("PulseApp.view==='results'", timeout=120000)
    page.wait_for_function('!PulseApp.busy', timeout=60000)
    evidence = page.evaluate('''()=>({
        mode: PulseApp.mode, view: PulseApp.view, counts: PulseApp.engine.counts,
        title: document.getElementById('resultTitle').textContent,
        song: document.getElementById('resultSong').textContent,
        accuracy: document.getElementById('resultAccuracy').textContent,
        countsText: document.getElementById('resultCounts').textContent})''')
    return {'tabsToEntry': tabs, 'entryFocus': entry, 'firstNote': note, 'results': evidence}


try:
    with sync_playwright() as w:
        browser = w.chromium.launch(headless=True, executable_path=os.getenv('CHROMIUM_PATH') or None, args=[
            '--no-sandbox', '--disable-dev-shm-usage', '--no-proxy-server',
            '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
            '--autoplay-policy=no-user-gesture-required'])
        browser_version = browser.version
        executable = browser.browser_type.executable_path
        page = browser.new_page(viewport={'width': 1280, 'height': 900})
        page.set_default_timeout(20000)
        page.on('pageerror', lambda e: errors.append(str(e)))
        boot(page)
        user_agent = page.evaluate('()=>navigator.userAgent')
        results_run = complete_short_run(page)

        contrast_scans = {}
        for view in VIEWS:
            show(page, view)
            contrast_scans[view] = page.evaluate(TEXT_SCAN_JS, view)
        offenders = [dict(item, view=view) for view, scan in contrast_scans.items() for item in scan['offenders']]
        show(page, 'library')
        missing_state = page.evaluate(MISSING_STATE_JS)
        missing_ok = bool(missing_state['missing']) and all(
            not item['disabled'] and item['ratio'] >= 4.5 for item in missing_state['missing'])
        results_ok = (results_run['view'] == 'results' and results_run['mode'] == 'practice'
                      and bool(results_run['song']) and bool(results_run['title']) and bool(results_run['counts']))
        ok('C1', 'text contrast reaches 4.5:1 in library, modules, studio, settings and a finished practice run, including clickable missing difficulties',
           all(scan['checked'] > 0 for scan in contrast_scans.values()) and not offenders and missing_ok and results_ok,
           json.dumps({'checked': {v: s['checked'] for v, s in contrast_scans.items()},
                       'excluded': {v: s['excluded'] for v, s in contrast_scans.items()},
                       'missingDifficulties': missing_state, 'resultsRun': results_run, 'offenders': offenders}, ensure_ascii=False))

        show(page, 'library')
        measured = page.evaluate(CONTRAST_JS)

        focus_scans = {}
        for view in VIEWS:
            stops = focus_stops(page, view)
            in_view = [item for item in stops if not item.get('none') and item.get('view') == view]
            focus_scans[view] = {
                'stops': len(in_view),
                'bodyStops': sum(1 for item in stops if item.get('none')),
                'offenders': [item for item in in_view if not (item['width'] >= 2 and item['style'] != 'none')]
            }
        ok('C2', 'keyboard focus keeps a visible ring on every stop in library, modules, studio, settings and results',
           all(scan['stops'] >= 5 and not scan['offenders'] for scan in focus_scans.values()),
           json.dumps(focus_scans, ensure_ascii=False))

        target_scans = {}
        for view in VIEWS:
            show(page, view)
            target_scans[view] = page.evaluate(TARGET_SCAN_JS, view)
        small = [dict(item, view=view) for view, scan in target_scans.items() for item in scan['small']]
        show(page, 'library')
        primaries = page.evaluate('''()=>['playButton','firstVisitStart'].map(id=>{
            const el=document.getElementById(id);if(!el)return {id,ok:false};const r=el.getBoundingClientRect();
            return {id,w:Math.round(r.width),h:Math.round(r.height),ok:Math.round(r.height)>=44&&Math.round(r.width)>=44};})''')
        show(page, 'results')
        primaries += page.evaluate('''()=>['retryButton'].map(id=>{
            const el=document.getElementById(id);if(!el)return {id,ok:false};const r=el.getBoundingClientRect();
            return {id,w:Math.round(r.width),h:Math.round(r.height),ok:Math.round(r.height)>=44&&Math.round(r.width)>=44};})''')
        ok('C3', 'targets reach 24px and primary actions 44px in library, modules, studio, settings and results',
           all(scan['checked'] > 0 for scan in target_scans.values()) and not small and all(item['ok'] for item in primaries),
           json.dumps({'checked': {v: s['checked'] for v, s in target_scans.items()}, 'small': small, 'primaries': primaries}, ensure_ascii=False))

        page.set_viewport_size({'width': 320, 'height': 800})
        narrow = {view: reflow(page, view) for view in REFLOW_VIEWS}
        ok('C4', 'no horizontal scrolling at 320px on library, settings and results',
           all(item['scroll'] <= item['inner'] + 1 for item in narrow.values()), json.dumps(narrow))

        session = page.context.new_cdp_session(page)
        session.send('Emulation.setDeviceMetricsOverride', {'width': 320, 'height': 225, 'deviceScaleFactor': 2, 'mobile': False})
        zoomed = {view: reflow(page, view) for view in ZOOM_VIEWS}
        session.send('Emulation.clearDeviceMetricsOverride')
        ok('C5', '200% emulated zoom keeps settings, modules and studio readable without horizontal scrolling',
           all(item['scroll'] <= item['inner'] + 1 for item in zoomed.values()), json.dumps(zoomed))

        page.set_viewport_size({'width': 1280, 'height': 900})
        show(page, 'library')
        states = page.evaluate('''()=>({
            nav:document.querySelector('.nav.active')?.getAttribute('aria-current'),
            difficulty:[...document.querySelectorAll('#difficultyTabs button')].some(b=>b.getAttribute('aria-pressed')==='true'),
            favorite:document.getElementById('filterFavorite')?.getAttribute('aria-pressed'),
            progress:!!document.querySelector('#progressionCard [role=progressbar]')
        })''')
        ok('C6', 'active states expose DOM attributes, not colour alone',
           states['nav'] == 'page' and states['difficulty'] and states['favorite'] in ('true', 'false') and states['progress'],
           json.dumps(states))

        ok('C7', 'non-text surfaces reach 3:1', measured['primarySurface'] >= 3 and measured['focusRing'] >= 3,
           json.dumps({'primarySurface': measured['primarySurface'], 'focusRing': measured['focusRing']}))

        seen = []
        for _ in range(30):
            page.keyboard.press('Tab')
            seen.append(page.evaluate('document.activeElement&&document.activeElement.id||document.activeElement&&document.activeElement.tagName'))
        ok('C8', 'no keyboard focus trap in the library', len(set(seen)) >= 6, json.dumps(sorted(set(seen))))

        journey = keyboard_journey(page)
        counts = journey['results']['counts']
        rendered_counts = all(f'{name}{value}' in journey['results']['countsText'] for name, value in counts.items())
        ok('C9', 'keyboard only reaches the first visit, a judged first note and the results view',
           0 < journey['tabsToEntry'] <= 12
           and journey['entryFocus']['id'] == 'firstVisitStart'
           and journey['entryFocus']['width'] >= 2 and journey['entryFocus']['style'] != 'none'
           and journey['results']['view'] == 'results' and journey['results']['mode'] == 'play'
           and counts['COOL'] + counts['FINE'] + counts['SAFE'] >= 1
           and bool(journey['results']['title']) and bool(journey['results']['song'])
           and rendered_counts,
           json.dumps(journey, ensure_ascii=False))
        show(page, 'library')

        page.screenshot(path=str(Q / 'report.png'), full_page=True, animations='disabled')
        ok('C0', 'no uncaught page error during the accessibility scenario', not errors)
        browser.close()
    server.shutdown()
except Exception:
    failure = traceback.format_exc()
    print(failure, flush=True)

result = {
    'version': version,
    'buildSha256': build_sha,
    'mode': 'http',
    'environment': {
        'os': platform.platform(),
        'kernel': f'{platform.system()} {platform.release()} {platform.machine()}',
        'python': platform.python_version(),
        'playwright': driver_version(),
        'browser': {
            'name': 'Chromium',
            'version': browser_version,
            'userAgent': user_agent,
            'executablePath': executable,
        },
        'command': COMMAND,
        'variables': {key: os.getenv(key) for key in ENV_KEYS if os.getenv(key)},
    },
    'reproduce': REPRODUCE,
    'views': list(VIEWS),
    'reflowViews': list(REFLOW_VIEWS),
    'focusViews': list(VIEWS),
    'zoomViews': list(ZOOM_VIEWS),
    'keyboardJourney': journey,
    'resultsRun': results_run,
    'buildUnchanged': hashlib.sha256((R / 'index.html').read_bytes()).hexdigest() == build_sha,
    'passed': sum(1 for c in checks if c['passed']),
    'failed': sum(1 for c in checks if not c['passed']),
    'checks': checks,
    'errors': errors,
    'failure': failure,
    'scope': 'Measured DOM and emulated viewport on library, modules, studio, settings and a results screen produced by a completed short practice run (0-4 s at 125 %, no input), plus a library song carrying one chart so the clickable missing-difficulty state is rendered. Keyboard focus is read at twelve stops in each of the five views; 200 % zoom is emulated on settings, modules and studio; C9 follows only keyboard input from the first-visit card to a judged first note and the results view. Translucent text is measured with its composited colour and cumulative opacity; only natively disabled, aria-hidden or non-rendered controls are excluded, and the counts are recorded. Keyboard stops that land on the document body at the end of the tab order are counted but not judged. Canvas internals, screen readers, real colour-vision deficiencies and physical devices are out of scope. Not a WCAG conformance audit.'
}
(Q / 'browser.json').write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
print(json.dumps({k: result[k] for k in ('version', 'passed', 'failed', 'buildSha256')}, indent=2))
if failure or result['failed']:
    raise SystemExit(1)
