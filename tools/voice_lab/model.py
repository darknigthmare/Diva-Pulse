#!/usr/bin/env python3
"""Train the compact, speaker-independent visual vowel estimator on AN4 speech.

Python 3.12, numpy 2.2.6. Source material and training are not runtime dependencies.
"""
import argparse
from base64 import b64encode
from hashlib import sha256
import json
from pathlib import Path
import numpy as np
from align import ROOT_SHA, REVISION, read_wav, verify

SEED = 37271
LABELS = {
    'sil': 'SIL',
    'A':'AA AE AH AY AW',
    'E':'EH EY ER',
    'I':'IH IY Y',
    'O':'AO OW OY',
    'U':'UH UW W',
    'MBP':'M B P',
    'FV':'F V',
    'L':'L D T N TH DH',
    'S':'S Z',
    'CH':'CH JH SH ZH',
    'other':''
}
TARGETS = {p:i for i, labels in enumerate(LABELS.values()) for p in labels.split()}
BANDS = 24
# Broad and narrow time context pick up vowels and fast closures
# differently. Both share the acoustic front end and training partition.
WINDOWS = (
    ((-8,-3,-1,0,1,3,8), (112,56), .44, .25),
    ((-3,-1,0,1,3), (80,48), .35, .17),
)
FEATURES = BANDS+2


def mel():
    edges = np.geomspace(760.,4575.,BANDS+2) - 700
    bins = np.arange(129)*8000/256
    result = []
    for a,b,c in zip(edges, edges[1:], edges[2:]):
        weights = np.maximum(0,np.minimum((bins-a)/(b-a),(c-bins)/(c-b)))
        result.append(weights / weights.sum())
    return np.array(result).T


BANK = mel()
WINDOW = np.hamming(256)


def samples(pcm):
    x = np.frombuffer(pcm,dtype='<i2').astype('float64') / 32768
    blocks = x[:len(x)//640*640].reshape(-1,320,2).mean(axis=-1)
    return (blocks-blocks.mean(axis=1,keepdims=True)).reshape(-1).astype('float32')


def features(signal):
    # A 32 ms Hamming window at 8 kHz, evaluated every 10 ms.
    audio = signal.astype('float64')
    frames = np.lib.stride_tricks.sliding_window_view(np.pad(audio,(89,88)),257)[::80]
    f = frames[:,1:]
    rms = np.sqrt(np.mean(f*f,axis=1))
    ref = max(.001,np.sort(rms)[int(.95*(len(rms)-1))])
    crossings = np.count_nonzero(f[:,1:]*f[:,:-1]<0,axis=1)/255.
    transformed = np.fft.rfft((f-.93*frames[:,:-1])*WINDOW)
    spectrum = np.log(1e-10+(transformed.real**2+transformed.imag**2)@BANK)
    spectrum -= spectrum.mean(axis=1,keepdims=True)
    mask = rms>max(.001,ref*.06)
    if mask.any():
        spectrum -= .6*spectrum[mask].mean(axis=0,keepdims=True)
    amp = np.maximum(-6,np.log((rms+1e-6)/ref))
    return np.column_stack((spectrum,amp,crossings)).astype('float32')


def context(raw,offsets):
    t = np.arange(len(raw))
    return np.hstack([raw[(t+j).clip(0,len(raw)-1)] for j in offsets])


def label_frames(phones, size):
    y = np.zeros(size, dtype='int32')
    centers = []
    for label,start,duration in phones:
        index = TARGETS.get(label,len(LABELS)-1)
        y[start:start+duration] = index
        if start+duration//2 < size:
            centers.append((start+duration//2,index))
    return y,np.array(centers,dtype='int32')


def load_split(root, alignment, part):
    record = (alignment/(part+'.json')).read_bytes()
    info = json.loads(record)
    if (info['digest']!=ROOT_SHA or info['set']!=part or info['revision']!=REVISION or
            len(info['data'])+len(info['excluded'])!=info['recordings']):
        raise ValueError(f'Alignment mismatch in {part}')
    inputs,targets,centers,offset = [],[],[],0
    for name,phones in info['data']:
        f=features(samples(read_wav(root/'wav'/(name+'.wav'))))
        y,mids=label_frames(phones,len(f))
        inputs.append(f)
        targets.append(y)
        mids[:,0]+=offset
        centers.append(mids)
        offset+=len(f)
    print(part, len(inputs), offset, 'frames',sha256(record).hexdigest(), flush=True)
    return inputs,np.hstack(targets),np.vstack(centers)


def normalize(train,offsets):
    original=train.reshape(-1,len(offsets),FEATURES)[:,len(offsets)//2]
    mean = original.mean(axis=0,dtype='float64').astype('float32')
    scale = (1/original.std(axis=0,dtype='float64').clip(min=1e-5)).astype('float32')
    return mean,scale


def softmax(values):
    e=np.exp(values-values.max(axis=1,keepdims=True))
    return e/e.sum(axis=1,keepdims=True)


def forward(x,net):
    w1,b1,w2,b2,w3,b3=net
    h1=np.maximum(0,x@w1+b1)
    h2=np.maximum(0,h1@w2+b2)
    return h1,h2,softmax(h2@w3+b3)


def gradients(x,y,net,weights):
    h1,h2,grad = forward(x,net)
    grad[np.arange(len(y)),y]-=1
    grad *= weights[y,None]/len(y)
    d2 = (grad@net[4].T)*(h2>0)
    d1 = (d2@net[2].T)*(h1>0)
    return [x.T@d1,d1.sum(0), h1.T@d2,d2.sum(0), h2.T@grad,grad.sum(0)]


def assess(x,y,centers,net):
    p = forward(x,net)[-1]
    pred = p.argmax(axis=1)
    actual = centers[:,1]
    guess = pred[centers[:,0]]
    hits = np.bincount(actual[actual==guess],minlength=len(LABELS))
    counts = np.bincount(actual,minlength=len(LABELS))
    recalls = hits/np.maximum(counts,1)
    loss = -np.log(p[np.arange(len(y)),y].clip(min=1e-7)).mean()
    return dict(loss=round(float(loss),5), frames=round(float((pred==y).mean()),4),
                vowels=round(float(hits[1:6].sum()/max(1,counts[1:6].sum())),4),
                vowelMean=round(float(recalls[1:6].mean()),4),
                perClass=dict(zip(LABELS,recalls.round(3).tolist())))


def learn(train,dev,offsets,hidden,weight,noise,epochs):
    rng=np.random.default_rng(SEED)
    x,y,_=train
    mean,scale=normalize(x,offsets)
    for featureset in (train[0],dev[0]):
        featureset -= np.tile(mean,len(offsets))
        featureset *= np.tile(scale,len(offsets))
    net=[]
    before=x.shape[1]
    for after in (*hidden,len(LABELS)):
        net.extend([rng.normal(0,(2/before)**.5,(before,after)).astype('float32'),
                    np.zeros(after,dtype='float32')])
        before=after
    freq=np.bincount(y,minlength=len(LABELS))/len(y)
    weights=(np.maximum(.005,freq)**-weight).astype('float32')
    weights/=freq@weights
    print('Frames by class',dict(zip(LABELS,np.bincount(y,minlength=len(LABELS)).tolist())))
    first=[np.zeros_like(p) for p in net]
    second=[np.zeros_like(p) for p in net]
    step,best,batch=0,None,512
    for epoch in range(epochs):
        shuffle=rng.permutation(len(y))
        lr=.002 if epoch<epochs*.6 else (.0007 if epoch<epochs*.9 else .0003)
        for start in range(0,len(y),batch):
            ix=shuffle[start:start+batch]
            xb=x[ix]
            xb+=rng.standard_normal(size=xb.shape,dtype='float32')*.03
            band=rng.standard_normal(size=(len(ix),1,FEATURES),dtype='float32')
            xb.reshape(len(ix),len(offsets),FEATURES)[:]+=noise*band
            grad=gradients(xb,y[ix],net,weights)
            step+=1
            alpha=lr*(1-.999**step)**.5/(1-.9**step)
            for p,g,m,v in zip(net,grad,first,second,strict=True):
                m*=.9
                m+=.1*g
                v*=.999
                v+=.001*g*g
                p-=alpha*m/(np.sqrt(v)+1e-8)
        report=assess(*dev,net)
        metric=.55*report['vowelMean']+.35*report['vowels']-.1*report['loss']
        print('Epoch',epoch+1,report, flush=True)
        if best is None or metric>best[0]:
            best=(metric,[p.copy() for p in net],epoch+1)
    print('Selected epoch',best[2])
    return best[1],mean,scale,best[2]


def compact(net,mean,scale,epoch):
    def packed(array):
        return b64encode(array.tobytes()).decode('ascii')
    layers=[]
    for w,b in zip(net[::2],net[1::2],strict=True):
        factors=np.maximum(np.abs(w).max(axis=0)/127,1e-10).astype('<f4')
        q=np.rint(w.T/factors[:,None]).clip(-127,127).astype('int8')
        layers.append(dict(weights=packed(q), bias=packed(b.astype('<f4')),
                           scale=packed(factors), outputs=len(b)))
    return dict(labels=list(LABELS), epoch=epoch, mean=packed(mean.astype('<f4')),
                scale=packed(scale.astype('<f4')), layers=layers)


def train(root, directory, output, epochs):
    sets=verify(root)
    train_sets=[]
    for part in ('learning','development'):
        expected={path for path,speaker,text in sets[part]}
        info=json.loads((directory/(part+'.json')).read_bytes())
        seen=[row[0] for row in info['data']+info['excluded']]
        if set(seen)!=expected or len(seen)!=len(expected):
            raise ValueError('Unexpected training partition')
        train_sets.append(load_split(root,directory,part))
    models=[]
    for offsets,hidden,weight,noise in WINDOWS:
        splits=[(np.vstack([context(raw,offsets) for raw in rows]),targets,centers)
                for rows,targets,centers in train_sets]
        params=compact(*learn(*splits,offsets,hidden,weight,noise,epochs))
        models.append(dict(offsets=offsets,epoch=params.pop('epoch'),layers=params.pop('layers')))
        if len(models)==1:
            payload=params
        elif payload!=params:
            raise ValueError('Different feature normalization')
    payload['models']=models
    output.write_text(json.dumps(payload,separators=(',',':'))+'\n',encoding='utf8')
    print('Model', output.stat().st_size, sha256(output.read_bytes()).hexdigest())


if __name__ == '__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('corpus',type=Path)
    parser.add_argument('alignments',type=Path)
    parser.add_argument('output',type=Path)
    parser.add_argument('--epochs',type=int,default=20)
    args=parser.parse_args()
    train(args.corpus,args.alignments,args.output,args.epochs)
