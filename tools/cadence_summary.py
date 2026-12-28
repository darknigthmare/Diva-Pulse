#!/usr/bin/env python3
"""Compare repeated tests/frame_recovery.py runs of the same game and chart.

Read complete trials, including failures. An unavailable audio counter never
becomes a successful trial. The thresholds of the original tests still apply.
"""
from argparse import ArgumentParser
from hashlib import sha256
import json
import math
import os
import subprocess
import sys
from pathlib import Path
import re
from statistics import median


def require(condition, message):
    if not condition:
        raise ValueError(message)


def percentiles(raw):
    values = [raw[k] for k in ('p50', 'p95', 'p99', 'max')]
    require(all(type(v) in (float, int) and math.isfinite(v) and v >= 0 for v in values)
            and sorted(values) == values, 'Percentiles incohérents')
    return values


def measurement(row, mode):
    s, r = row['setup'], row['report']
    require(mode in ('original', 'output', 'reserve', 'reserve-output'), 'Mode inconnu')
    require(s['buffering']['active'] is mode.startswith('reserve') and
            not s['buffering']['pending'] and s['outputClock'] is mode.endswith('output') and
            (not s['outputClock'] or s['supportsOutput']), 'Option inactive pendant la prise')
    audio = r.get('audio') or {}
    count = audio.get('underrunEvents', audio.get('glitchCount'))
    require(count is None or (type(count) is int and count >= 0), 'Compteur invalide')
    duration = audio.get('underrunDuration', audio.get('glitchDuration'))
    require(duration is None or (type(duration) in (float, int) and math.isfinite(duration)
                                 and duration >= 0), 'Durée audio invalide')
    matched, expected = row['matched'], row['expected']
    require(type(matched) is int and type(expected) is int and expected > 0
            and 0 <= matched <= expected, 'Nombre de jugements invalide')
    valid = (row['valid'] is True and row['total'] == row['judged'] and row['total'] > 10
             and matched == expected == row['feedbackMs']['total']
             and (not row['flat'] or (not r.get('opening') and not row['changes'])))
    return dict(valid=valid, matched=matched, expected=expected, events=count,
                interruptionMs=None if duration is None else round(duration*1000, 3),
                baseMs=s['buffering']['baseMs'], outputMs=round(s['outputLatency']*1000, 3)
                if s.get('outputLatency') is not None else None,
                displayMs=percentiles(r['displayMs']), feedbackMs=percentiles(row['feedbackMs']),
                held3D=bool(r.get('sceneHold')), drops=row['drops'])


def aggregate(rows):
    observed = [v['events'] for v in rows if v['events'] is not None]
    return dict(
        attempts=len(rows), valid=sum(r['valid'] for r in rows),
        expected=sum(r['expected'] for r in rows), matched=sum(r['matched'] for r in rows),
        clear=observed.count(0), missing=len(rows)-len(observed),
        interrupted=sum(count > 0 for count in observed),
        events=sum(observed) if observed else None,
        held3D=sum(r['held3D'] for r in rows),
        medianOfFeedbackP50Ms=round(median(r['feedbackMs'][0] for r in rows), 3),
        maxFeedbackP95Ms=max(r['feedbackMs'][1] for r in rows),
        maxDisplayP99Ms=max(r['displayMs'][2] for r in rows))


def summarize(files):
    source = None
    profiles, versions, inputs, groups = {}, set(), [], {}
    for path in files:
        raw = path.read_bytes()
        digest = sha256(raw).hexdigest()
        require(digest not in versions, 'Même essai fourni deux fois')
        versions.add(digest)
        report = json.loads(raw)
        sha, runs, mode = report['sha256'], report['runs'], report['audio']
        require(re.fullmatch(r'[0-9a-f]{64}', sha), 'Empreinte invalide')
        require(runs and len(runs) == len({row['profile'] for row in runs}), 'Liste de profils invalide')
        if source is None:
            source = (sha, report['duration'])
        require(source == (sha, report['duration']), 'Build ou durée différents')
        group = groups.setdefault(mode, {})
        for row in runs:
            s, r, name = row['setup'], row['report'], row['profile']
            label = {key:s[key] for key in ('engine', 'gpu', 'notes', 'chart', 'mode', 'channels')}
            label.update({key:r[key] for key in ('classification', 'viewport', 'dpr', 'sampleRate')})
            label.update(flat=row['flat'], phone=row['phone'], expected=row['expected'])
            if not inputs:
                profiles[name] = label
            require(profiles.get(name) == label, 'Appareil ou partition différents pour '+name)
            group.setdefault(name, []).append(measurement(row, mode))
        require(len(profiles) == len(runs), 'Profil manquant')
        inputs.append(dict(audio=mode, sha256=digest, order=[r['profile'] for r in runs]))
    require(source, 'Aucun relevé')
    summaries = {}
    for mode, group in groups.items():
        counts = aggregate([r for part in group.values() for r in part])
        summaries[mode] = dict(total=counts, profiles={k:aggregate(v) for k,v in group.items()})
    return dict(schema=1, build=source[0], seconds=source[1], profiles=profiles,
                series=inputs, percentileColumns=['p50','p95','p99','max'],
                summary=summaries, measurements=groups)


# Each option and each viewport occurs once at each position. Keep the
# folder order independent of the run order so the hashes are reproducible.
MODES = ('original', 'output', 'reserve', 'reserve-output')
ORDERS = ((0,1,3,2), (1,2,0,3), (2,3,1,0), (3,0,2,1))
PROFILES = ('mobile desktop portrait plain', 'plain portrait desktop mobile',
            'portrait mobile plain desktop', 'desktop plain mobile portrait')


def collect(directory):
    root = Path(__file__).resolve().parents[1]
    directory = directory.resolve()
    directory.mkdir(parents=True, exist_ok=False)
    files = {}
    failed = False
    for block, order in enumerate(ORDERS):
        for index in order:
            mode = MODES[index]
            dest = directory/(mode+'-'+str(block))
            dest.mkdir()
            env = dict(os.environ, PULSE_FRAME_SECONDS='21', PULSE_FRAME_AUDIO=mode,
                       PULSE_FRAME_PROFILES=PROFILES[block], PULSE_QA_DIR=str(dest))
            print(f'{block+1}/{len(ORDERS)} · {mode}', file=sys.stderr, flush=True)
            with (dest/'run.log').open('wb') as log:
                job = subprocess.run([sys.executable,'tests/frame_recovery.py'], cwd=root,
                                     env=env, stdout=log, stderr=subprocess.STDOUT)
            failed |= job.returncode != 0
            path = dest/'frame-recovery.json'
            if not path.is_file():
                raise ValueError(f'Essai incomplet. Consulter {dest}/run.log')
            files[index,block] = path
    return [files[key] for key in sorted(files)], failed


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('files', nargs='*', type=Path)
    parser.add_argument('--measure', type=Path, help='Run 64 trials into a new directory.')
    args = parser.parse_args()
    if bool(args.files)==bool(args.measure):
        parser.error('Fournir les relevés ou --measure avec un nouveau dossier.')
    try:
        files, failed = collect(args.measure) if args.measure else (args.files,False)
        report = summarize(files)
    except (OSError, KeyError, ValueError, TypeError) as error:
        parser.error(str(error))
    print(json.dumps(report, indent=2, ensure_ascii=False, allow_nan=False))
    for mode in report['summary'].values():
        total = mode['total']
        if total['valid'] != total['attempts'] or total['clear'] != total['attempts']:
            return 1
    return int(failed)


if __name__ == '__main__':
    raise SystemExit(main())
