#!/usr/bin/env python3
"""Compare optional local, annotated speech to face envelopes, estimates and imported timings.

Provide a directory of 16-bit mono WAV clips and matching name.phone.json
PocketSphinx alignments. No networking, audio playback or speech recognition.
"""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import wave

ROOT=Path(__file__).resolve().parents[1]
SCRIPT=r"""
const F=require('./src/face-core'),P=require('./src/phonetic-cues');
const input=JSON.parse(require('node:fs').readFileSync(0,'utf-8'));
const guide=Float32Array.from(Int16Array.from(input.samples),x=>x/32768);
const {envelope,candidates,speech}=F.analyze([guide],input.rate,true);
const {cues,unknown}=P.parse(input.labels);
const track=F.validate({mode:'viseme',visemes:cues,duration:envelope.duration});
const model={pmx:{morphs:['あ','え','い','お','う','ん','FV','L','S','CH'].map(name=>({name,type:1}))}};
const points=cues.map(c=>{
    const t=(c.from+c.to)/2,pose={morphs:new Map()};
    F.apply(model,pose,track,t);
    const shape=F.visemeAt(track,t);
    if(Math.abs(shape.weights[c.vowel]-.8)>1e-6||model.faceDiagnostic.fallback||
        model.faceDiagnostic.missing||Math.abs(model.faceDiagnostic.open-.8)>1e-6)
        throw Error('Mismatch at '+t);
    return [t,c.vowel,model.faceDiagnostic.mouth];
});
const tracks=[candidates,speech,speech.filter(q=>q.clear)].map(visemes=>
    F.validate({mode:'viseme',visemes,duration:envelope.duration}));
const mix=F.validate({mode:'audio',envelope,duration:envelope.duration});
const values=input.times.map(t=>[F.sample(mix,t),...tracks.map(track=>Object.keys(F.visemeAt(track,t).weights)[0]||null)]);
console.log(JSON.stringify({points,values,unknown,candidates:candidates.length}));
"""
# Explicit expectation independent of the importer's IPA/ARPABET dictionary.
VOWELS={'A':'AA AE AH AY AW','E':'EH EY ER','I':'IH IY','O':'AO OW OY','U':'UH UW'}
CONSONANTS={'MBP':'M B P','FV':'F V','L':'L D T N TH DH','S':'S Z','CH':'CH JH SH ZH'}
MORPHS={'A':'あ','E':'え','I':'い','O':'お','U':'う','MBP':'ん'}


def measure(path):
    wav=path.with_name(path.name[:-11]+'.wav')
    with wave.open(str(wav),'rb') as clip:
        assert clip.getnchannels()==1 and clip.getsampwidth()==2
        assert clip.getnframes()<=clip.getframerate()*30
        rate=clip.getframerate()
        pcm=clip.readframes(clip.getnframes())
    raw=path.read_text(encoding='utf-8')
    signals=[]
    for word in json.loads(raw)['w']:
        for phone in word['w']:
            label=phone['t'].rstrip('012')
            vowel=next((v for v,labels in VOWELS.items() if label in labels.split()),None)
            signals.append((phone['b']+phone['d']/2,vowel,label))
    data=dict(rate=rate,samples=memoryview(pcm).cast('h').tolist(),labels=raw,times=[t for t,_,_ in signals])
    answer=json.loads(subprocess.check_output(['node','-e',SCRIPT],input=json.dumps(data).encode(),cwd=ROOT))
    m=dict(phones=len(signals),aligned=len(answer['points']),vowels=0,opens=0,estimated=0,
           matches=0,closures=0,rests=0,falseVoicing=0,proposals=answer['candidates'])
    for name in ('speech','filtered'):
        for field in ('Vowels','VowelMatches','Consonants','ConsonantMatches','ClosureMatches','FalseVoicing'):
            m[name+field]=0
    m['consonants']=0
    for (t,vowel,label),(open_value,guess,spoken,selected) in zip(signals,answer['values'],strict=True):
        group=next((v for v,labels in CONSONANTS.items() if label in labels.split()),None)
        m['consonants']+=int(group is not None)
        for key,prediction in (('speech',spoken),('filtered',selected)):
            if vowel:
                m[key+'Vowels']+=int(prediction is not None)
                m[key+'VowelMatches']+=int(prediction==vowel)
            elif group:
                m[key+'Consonants']+=int(prediction is not None)
                m[key+'ConsonantMatches']+=int(prediction==group)
                m[key+'ClosureMatches']+=int(prediction==group=='MBP')
            elif label=='SIL':
                m[key+'FalseVoicing']+=int(prediction is not None)
        if label=='SIL':
            m['rests']+=1
            m['falseVoicing']+=int(guess is not None)
        elif vowel or label in ('M','B','P'):
            shape=vowel or 'MBP'
            authored=[p for p in answer['points'] if abs(p[0]-t)<1e-5]
            assert len(authored)==1 and authored[0][1:]==[shape,MORPHS[shape]],(t,authored,label)
            if vowel:
                m['vowels']+=1
                m['opens']+=int(open_value>.05)
                m['estimated']+=int(guess is not None)
                m['matches']+=int(guess==vowel)
            else:
                m['closures']+=1
    return dict(name=wav.name,sha256=hashlib.sha256(wav.read_bytes()).hexdigest(),
                labels=hashlib.sha256(raw.encode()).hexdigest(),duration=len(pcm)/(2*rate),
                unknown=answer['unknown'],**m)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder',type=Path)
    reports=[measure(p) for p in sorted(parser.parse_args().folder.glob('*.phone.json'))]
    if not reports:
        parser.error('No .phone.json files in the provided folder')
    sums={k:round(sum(r[k] for r in reports),3) for k,v in reports[0].items() if isinstance(v,(int,float))}
    print(json.dumps({'clips':reports,'total':sums},indent=2,ensure_ascii=False))
