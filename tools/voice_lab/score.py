#!/usr/bin/env python3
"""Measure the shipped JS proposals at the midpoint of each aligned phone.

The Node process receives audio only. The scorer does not pass its
transcript, label timings, expected class or speaker identity to the game.
"""
import argparse
from base64 import b64encode
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import subprocess
from align import ROOT_SHA, REVISION, read_wav, verify

SRC = Path(__file__).resolve().parents[2]/'src'
SCRIPT = r"""
const F=require('./face-core');
const rl=require('node:readline').createInterface({input:process.stdin,crlfDelay:Infinity});
rl.on('line',line=>{
    const pcm=Buffer.from(line,'base64');
    const audio=Float32Array.from({length:pcm.length/2},(_,i)=>pcm.readInt16LE(2*i)/32768);
    const {envelope,candidates,speech}=F.analyze([audio],16000,true);
    const normalize=visemes=>F.validate({mode:'viseme',duration:envelope.duration,visemes}).visemes;
    if(!Array.isArray(speech))throw Error('Missing spoken guide estimator');
    process.stdout.write(JSON.stringify([normalize(candidates),normalize(speech),normalize(speech.filter(c=>c.clear))])+'\n');
});
"""
# Mirror the visual mapping from phonetic-cues.js. Count W and Y separately
# from the five sustained vowels even though they have the same visible pose.
CATEGORIES = {
    'A':'AA AE AH AY AW', 'E':'EH EY ER', 'I':'IH IY', 'O':'AO OW OY', 'U':'UH UW',
    'MBP':'M B P', 'FV':'F V', 'L':'L D T N TH DH', 'S':'S Z', 'CH':'CH JH SH ZH',
    'silence':'SIL', 'glide':'W Y', 'other':'K G NG R HH'
}
SHAPES = {key:value for value,phones in CATEGORIES.items() for key in phones.split()}
VOWELS = tuple(CATEGORIES)[:5]
CONSONANTS = tuple(CATEGORIES)[5:10]


def predict(pcm):
    output = subprocess.check_output(['node','-e',SCRIPT], cwd=SRC,
        input=b''.join(b64encode(block)+b'\n' for block in pcm))
    return [json.loads(row) for row in output.splitlines()]


def points(notes, centers):
    # At a shared boundary visemeAt gives priority to the incoming shape.
    pos = 0
    for phone, time in centers:
        while pos<len(notes) and notes[pos]['to']<=time:
            pos += 1
        guessed = notes[pos]['vowel'] if pos<len(notes) and notes[pos]['from']<=time else None
        yield SHAPES[phone], guessed


def summary(matrix, groups):
    known = sum(count for (actual,guess),count in matrix.items() if actual in groups)
    proposed = sum(count for (actual,guess),count in matrix.items() if actual in groups and guess)
    correct = sum(matrix[c,c] for c in groups)
    return dict(expected=known,proposed=proposed,exact=correct)


def score(records):
    matrix = Counter()
    by_speaker = {}
    suggestions = 0
    length = 0
    for speaker, cues, markers in records:
        guesses = list(points(cues,markers))
        matrix.update(guesses)
        by_speaker.setdefault(speaker,Counter()).update(guesses)
        suggestions += len(cues)
        length += sum(round((c['to']-c['from'])*100) for c in cues)
    # Retain short, quiet and difficult sounds in the denominator, even
    # if they fall outside the last complete frame of input.
    totals = {name:summary(matrix,group) for name,group in
              [('vowels',VOWELS),('consonants',CONSONANTS),('silence',['silence'])]}
    totals['closures'] = summary(matrix,['MBP'])
    totals['vowelsBySpeaker'] = [summary(by_speaker[k],VOWELS) for k in sorted(by_speaker)]
    totals['proposals'] = suggestions
    totals['seconds'] = length/100
    totals['phonemes'] = sum(matrix.values())
    totals['distribution'] = {
        tag: {g or 'none':n for (t,g),n in matrix.items() if t==tag} for tag in CATEGORIES
    }
    return totals


def measure(clips):
    results = [[],[],[]]
    predictions = predict(pcm for speaker,pcm,markers in clips)
    for (speaker,pcm,markers), alternatives in zip(clips,predictions,strict=True):
        for result, cues in zip(results,alternatives,strict=True):
            result.append((speaker,cues,markers))
    return dict(zip(('sustained','speech','filtered'),map(score,results),strict=True))


def run(root, part, records, alignment):
    raw = (alignment/(part+'.json')).read_bytes()
    info = json.loads(raw)
    expected = {p:s for p,s,t in records}
    seen = [p for p,labels in info['data']+info['excluded']]
    if (info['digest']!=ROOT_SHA or info['revision']!=REVISION or info['set']!=part or
            set(seen)!=expected.keys() or len(seen)!=len(expected)):
        raise ValueError(f'Alignment mismatch in {part}')
    clips = []
    for path,labels in info['data']:
        pcm = read_wav(root/'wav'/(path+'.wav'))
        markers = [(p,(start+duration/2)/100) for p,start,duration in labels]
        clips.append((expected[path],pcm,markers))
    return dict(split=part,aligner=info['aligner'],alignmentSHA256=sha256(raw).hexdigest(),
                exclusions=len(info['excluded']),retried=info['retried'],recordings=len(clips),
                duration=sum(len(pcm) for _,pcm,_ in clips)/32000,
                speakers=len({s for s,_,_ in clips}),**measure(clips))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('corpus',type=Path)
    parser.add_argument('alignments',type=Path)
    parser.add_argument('--test', action='store_true',help='Include the independent test split.')
    args = parser.parse_args()
    sets = verify(args.corpus)
    parts = ['development','test'] if args.test else ['development']
    report = {
        'corpus':'CMU AN4', 'revision':REVISION, 'digest':ROOT_SHA,
        'method':'Midpoint of each aligned phone including unlabelled predictions. W and Y counted as glides.',
        'training':{'recordings':len(sets['learning']),'speakers':len({s for _,s,_ in sets['learning']})},
        'sources':{name:sha256((SRC/name).read_bytes()).hexdigest() for name in
                   ('face-core.js','spoken-shapes.js','voice-weights.js')},
        'results':[run(args.corpus,part,sets[part],args.alignments) for part in parts]
    }
    print(json.dumps(report,indent=2,ensure_ascii=False,sort_keys=True))


if __name__=='__main__':
    main()
