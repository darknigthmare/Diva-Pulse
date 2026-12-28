"""Linux memory measurements for a dedicated local Chromium test profile."""
from contextlib import contextmanager
from hashlib import sha256
import json
import os
from pathlib import Path
from statistics import median
import tempfile
from threading import Event, Thread
from time import monotonic
from playwright.sync_api import sync_playwright
from project_http import ARGS, OUT, ROOT, READY
from scene_http import serve_build


MIB = 1024 ** 2


def stats(session, collect=False):
    if collect:
        session.send('HeapProfiler.collectGarbage')
    js = session.send('Runtime.getHeapUsage')
    return {'heapMiB': round(js['usedSize']/MIB, 2),
            'buffersMiB': round(js.get('backingStorageSize',0)/MIB, 2),
            **session.send('Memory.getDOMCounters')}


def browser_ids(browser):
    session = browser.new_browser_cdp_session()
    try:
        return [p['id'] for p in session.send('SystemInfo.getProcessInfo')['processInfo']]
    finally:
        session.detach()


def proportional_mib(ids):
    # Only the processes reported by this disposable browser. Count shared pages pro rata.
    kib = 0
    for pid in ids:
        try:
            with Path(f'/proc/{pid}/smaps_rollup').open() as f:
                kib += int(next(line.split()[1] for line in f if line.startswith('Pss:')))
        except (FileNotFoundError, ProcessLookupError, StopIteration):
            continue
    return round(kib/1024, 2)


@contextmanager
def observe(p, report, label, interval=.1):
    session = p.context.new_cdp_session(p)
    ids = browser_ids(p.context.browser)
    start = stats(session, collect=True)
    samples = [proportional_mib(ids)]
    if not samples[0]:
        raise RuntimeError('Linux smaps_rollup is required for an actual memory report')
    stop = Event()

    def sample():
        while not stop.wait(interval):
            samples.append(proportional_mib(ids))

    monitor = Thread(target=sample, daemon=True)
    monitor.start()
    begin = monotonic()
    try:
        yield
    finally:
        duration = round((monotonic()-begin)*1000)
        stop.set()
        monitor.join()
        samples.append(proportional_mib(ids))
        before_gc = stats(session)
        end = stats(session, collect=True)
        session.detach()
        report[label] = {'ms':duration,'pssIntervalMs':round(interval*1000),
                         'start':start,'beforeGC':before_gc,'afterGC':end,
                         'pssMiB':{'start':samples[0],'max':max(samples),'median':round(median(samples),2),
                                   'last':samples[-1],'peakIncrease':round(max(samples)-samples[0],2),
                                   'sampleCount':len(samples)}}
        print(label, duration, 'ms', report[label]['pssMiB'], end, flush=True)


@contextmanager
def isolated_browser(width=800, height=520):
    """The caller can close and reopen Chrome while retaining this one test origin."""
    OUT.mkdir(exist_ok=True, parents=True)
    errors = []
    with serve_build() as url, sync_playwright() as driver, tempfile.TemporaryDirectory() as profile:
        def launch():
            ctx = driver.chromium.launch_persistent_context(
                profile, executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),
                args=ARGS+['--disable-dev-shm-usage'], viewport=dict(width=width,height=height))
            # Some Chromium versions restore tabs from the previous test process.
            # Only one page may own the writer lock in this private profile.
            p = ctx.new_page()
            for old in ctx.pages:
                if old is not p:
                    old.close()
            p.on('pageerror', lambda e: errors.append(str(e)))
            p.set_default_timeout(90000)
            p.goto(url, wait_until='domcontentloaded')
            p.wait_for_function(READY)
            p.evaluate("window.a=PulseApp;a.showView('settings')")
            if not p.evaluate('a.store.persistent && !a.store.readOnly'):
                print('Test pages',len(ctx.pages),p.evaluate("""async()=>({
                    storage:a.store.persistent,writer:a.store.writerGuard,reason:a.store.reason,
                    invalidated:a.store.invalidated,locks:(await navigator.locks.query()).held.length,
                    count:a.songs.length
                })"""))
                raise AssertionError('Expected native read-write IndexedDB')
            return p
        yield launch
        assert not errors, errors[:4]


def save_report(p, report, name):
    report['browser'] = p.context.browser.version
    report['buildSha256'] = sha256((ROOT/'index.html').read_bytes()).hexdigest()
    report['measure'] = ('Linux Chromium, SwiftShader, new local profile. PSS in MiB at stated intervals '
                         'for the initial PID list of each phase. Memory counters from CDP, after GC where noted.')
    (OUT/name).write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n')
