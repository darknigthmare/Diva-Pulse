"""PER-01. Missing data, bad counters and changed profiles must not improve the report."""
from copy import deepcopy
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from tools.cadence_summary import summarize, collect, MODES


def run(name, events):
    levels = dict(p50=9, p95=26, p99=38, max=77, total=62)
    return dict(profile=name, setup=dict(engine='test', gpu='test', notes=193, chart='HARD',
                mode='autoplay', channels=2, buffering=dict(active=False, pending=False, baseMs=10),
                outputClock=False, supportsOutput=True), flat=False, phone=name=='mobile',
                report=dict(classification='emulated', viewport=[800,520], dpr=1,
                            sampleRate=44100, displayMs=levels,
                            audio=dict(underrunEvents=events)),
                matched=62, expected=62, valid=True, total=63, judged=63,
                feedbackMs=levels, changes=[], drops=[])


def fixture(events=0):
    return dict(sha256='a'*64, duration=21, audio='original',
                runs=[run('desktop', 0), run('mobile', events)])


def summarize_values(*values):
    with tempfile.TemporaryDirectory() as folder:
        paths = []
        for i, data in enumerate(values):
            path = Path(folder)/str(i)
            path.write_text(json.dumps(data))
            paths.append(path)
        return summarize(paths)


class CadenceTests(unittest.TestCase):
    def test_interrupted_runs_and_events(self):
        second = fixture(12)
        second['runs'].reverse()
        result = summarize_values(fixture(), second, fixture(1))
        total = result['summary']['original']['total']
        self.assertEqual((total['attempts'],total['clear'],total['interrupted'],total['events']),
                         (6,4,2,13))
        self.assertEqual(total['matched'], 372)
        self.assertEqual(total['valid'], 6)

    def test_missing_and_invalid_audio(self):
        trial = fixture()
        trial['runs'][0]['report']['audio'] = None
        trial['runs'][1]['report']['audio'] = {'glitchCount':0}
        total = summarize_values(trial)['summary']['original']['total']
        self.assertEqual((total['clear'],total['missing'],total['interrupted']), (1,1,0))
        for bad in [True, -1, .2, '0', {}]:
            with self.assertRaises(ValueError):
                summarize_values(fixture(bad))

    def test_invalid_notes_and_unavailable_latency(self):
        trial = fixture()
        trial['runs'][1]['matched'] = 61
        total = summarize_values(trial)['summary']['original']['total']
        self.assertEqual(total['valid'], 1)
        trial['runs'][1]['feedbackMs']['p50'] = None
        with self.assertRaises(ValueError):
            summarize_values(trial)

    def test_measure_all_modes_and_keep_failed_runs(self):
        order, profiles = [], []
        def execute(command, *, env, **kwargs):
            order.append(env['PULSE_FRAME_AUDIO'])
            profiles.append(env['PULSE_FRAME_PROFILES'].split())
            (Path(env['PULSE_QA_DIR'])/'frame-recovery.json').write_text('{}')
            return SimpleNamespace(returncode=int(len(order)==1))
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp)/'fresh'
            with patch('tools.cadence_summary.subprocess.run', side_effect=execute):
                files, failed = collect(dest)
                with self.assertRaises(FileExistsError):
                    collect(dest)
            self.assertTrue(failed)
            self.assertEqual(len(set(files)), 16)
            self.assertTrue(all(path.is_file() for path in files))
            for i in range(4):
                self.assertEqual(set(order[i::4]), set(MODES))
                self.assertEqual({row[i] for row in profiles[::4]}, {'mobile','portrait','desktop','plain'})
                self.assertEqual(set(order[i*4:i*4+4]), set(MODES))

    def test_consistent_inputs_and_real_options(self):
        first = fixture()
        with self.assertRaises(ValueError):
            summarize_values(first, deepcopy(first))
        for change in [dict(sha256='b'*64),dict(duration=22),dict(audio='output'),
                       dict(runs=first['runs'][1:]),dict(runs=first['runs']*2)]:
            with self.assertRaises(ValueError):
                summarize_values(first, dict(first, **change))
        other = fixture()
        other['runs'][1]['report']['dpr'] = 3
        with self.assertRaises(ValueError):
            summarize_values(first, other)


if __name__ == '__main__':
    unittest.main()
