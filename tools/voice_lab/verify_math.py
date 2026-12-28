#!/usr/bin/env python3
"""Compare model features and posteriors with the shipped offline JS."""
from base64 import b64decode
import json
import numpy as np
import subprocess
from model import context, features, forward
from score import SRC


def floats(s,dtype='<f4'):
    return np.frombuffer(b64decode(s), dtype=dtype)


def decode(payload):
    net=[]
    for layer in payload['layers']:
        weights=floats(layer['weights'],'i1').reshape(layer['outputs'],-1).T
        net.extend([weights*floats(layer['scale']),floats(layer['bias'])])
    return net


def compare(samples,params):
    y=features(samples)
    values=(y-floats(params['mean']))*floats(params['scale'])
    scores=np.mean([forward(context(values,model['offsets']),decode(model))[-1]
                    for model in params['models']],axis=0)
    script="""
    const F=require('./spoken-shapes'),fs=require('node:fs');
    const raw=fs.readFileSync(0), signal=new Float32Array(raw.buffer,raw.byteOffset,raw.byteLength/4);
    const data=F.features(signal);
    process.stdout.write(Buffer.from(data.raw.buffer).toString('base64')+'\\n');
    process.stdout.write(Buffer.from(F.infer(data.raw,data.count).buffer).toString('base64')+'\\n');
    """
    lines=subprocess.check_output(['node','-e',script],cwd=SRC,input=samples.tobytes()).splitlines()
    for signal,expected in zip(lines,[y,scores],strict=True):
        values=floats(signal).reshape(expected.shape)
        np.testing.assert_allclose(values,expected,rtol=0.,atol=1e-5)
        print('max abs error',np.abs(values-expected).max())


def run():
    code="console.log(JSON.stringify(require('./voice-weights')))"
    params=json.loads(subprocess.check_output(['node','-e',code],cwd=SRC))
    rng=np.random.default_rng(42)
    for x in [np.zeros(1600,np.float32),rng.standard_normal(8000,dtype=np.float32),
              (.2*np.sin(np.arange(9920)*.113)).astype('float32')]:
        compare(x,params)


if __name__=='__main__':
    run()
