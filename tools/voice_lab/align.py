#!/usr/bin/env python3
"""Force-align the transcripts of a local CMU AN4 checkout for use by the viseme lab.

The game never needs PocketSphinx or the source recordings. Keep this output local.
"""
import argparse
from hashlib import sha256
from importlib.metadata import version
import json
from pathlib import Path
import re
import wave

ROOT_SHA = '15f18769600f37c59aa1eebb44f6f60d345fa20e79537a971bdfb97656822158'
REVISION = 'b567d132f43304e70a2b2eca6077f22255311812'


def read_split(root, part):
    prefix = root/'etc'/f'an4_{part}'
    lines = prefix.with_suffix('.transcription').read_text(encoding='ascii').splitlines()
    files = prefix.with_suffix('.fileids').read_text(encoding='ascii').splitlines()
    result = []
    for path, line in zip(files, lines, strict=True):
        match = re.fullmatch(r'\s*(?:<s>\s*)?(.+?)\s*(?:</s>)?\s+\(([^)]*)\)\s*', line)
        if not match or Path(path).name != match.group(2):
            raise ValueError(f'Transcription incohérente pour {path}')
        folder, speaker, name = path.split('/')
        if not all(re.fullmatch(r'[A-Za-z0-9_-]+', v) for v in (folder, speaker, name)):
            raise ValueError(path)
        result.append((path, speaker, match.group(1)))
    return result


def verify(root):
    train = read_split(root, 'train')
    test = read_split(root, 'test')
    speakers = sorted({s for _,s,_ in train}, key=lambda s:sha256(s.encode()).digest())
    if set(speakers) & {s for _,s,_ in test}:
        raise ValueError('Une voix du test apparaît dans l’apprentissage')
    files = ['LICENSE','README.md','etc/an4.dic']
    files += ['etc/an4_'+s+'.'+e for s in ('train','test') for e in ('fileids','transcription')]
    files += ['wav/'+name+'.wav' for name,_,_ in train+test]
    actual = sha256()
    for path in sorted(files):
        actual.update(path.encode('utf8')+b'\0')
        actual.update(sha256((root/path).read_bytes()).digest())
    if actual.hexdigest() != ROOT_SHA:
        raise ValueError(f'Utiliser la version {REVISION} du corpus AN4, fichiers originaux requis.')
    return {
        'learning': [(p,s,t) for p,s,t in train if s not in speakers[:10]],
        'development': [(p,s,t) for p,s,t in train if s in speakers[:10]],
        'test': test
    }


def read_wav(path):
    with wave.open(str(path), 'rb') as f:
        if f.getnchannels()!=1 or f.getsampwidth()!=2 or f.getframerate()!=16000:
            raise ValueError(f'Un fichier mono 16 kHz 16 bits est requis pour {path}')
        return f.readframes(f.getnframes())


def align(decoder, pcm, transcript):
    decoder.set_align_text(transcript)
    for step in (0,1):
        if step:
            decoder.set_alignment()
        decoder.start_utt()
        decoder.process_raw(pcm, full_utt=True)
        decoder.end_utt()
    # Copy the native iterator's values within the lifetime of each word.
    labels = []
    words = []
    for word in decoder.get_alignment():
        if word.name[0] not in '<[':
            words.append(re.sub(r'\(\d+\)$', '', word.name))
        for phone in word:
            if phone.duration > 0:
                labels.append((phone.name, phone.start, phone.duration))
    if words != transcript.split() or not labels:
        raise ValueError(f'Transcription incomplète ({len(words)} mots alignés)')
    return labels


def run(root, part, rows, out):
    from pocketsphinx import Decoder
    # Normalize over each whole recording and keep the path constrained
    # to the given words. Allow a wider search when the first path fails.
    config = dict(dict=str(root/'etc/an4.dic'),lm=None,loglevel='ERROR',
                  bestpath=False,cmn='batch')
    decoder = Decoder(**config)
    retried = 0
    accepted = []
    excluded = []
    for path, _, text in rows:
        pcm = read_wav(root/'wav'/(path+'.wav'))
        try:
            labels = align(decoder, pcm, text)
        except (RuntimeError, ValueError):
            retried += 1
            fallback = Decoder(**config, beam=1e-100, wbeam=1e-100, pbeam=1e-100)
            try:
                labels = align(fallback, pcm, text)
            except (RuntimeError, ValueError) as err:
                excluded.append([path,str(err)])
                continue
        accepted.append([path,labels])
    result = dict(revision=REVISION, digest=ROOT_SHA, set=part,
                  aligner=version('pocketsphinx'), recordings=len(rows),
                  speakers=len({s for _,s,_ in rows}), retried=retried, excluded=excluded, data=accepted)
    data = json.dumps(result,ensure_ascii=False,separators=(',',':'),sort_keys=True).encode()+b'\n'
    (out/(part+'.json')).write_bytes(data)
    print(part, len(accepted), 'aligned', len(excluded), 'excluded',sha256(data).hexdigest())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('corpus', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--test', action='store_true', help='Align the separate test set instead of the training splits.')
    args = parser.parse_args()
    sets = verify(args.corpus)
    args.output.mkdir(exist_ok=True, parents=True)
    for name in (['test'] if args.test else ['development','learning']):
        run(args.corpus, name, sets[name], args.output)


if __name__ == '__main__':
    main()
