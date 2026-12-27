const test=require('node:test');
const assert=require('node:assert/strict');
const F=require('../../src/face-core'),P=require('../../src/phonetic-cues'),D=require('../../src/face-drafts');
const near=(x,y,e=1e-8)=>assert.ok(Math.abs(x-y)<e,x+' != '+y);
const textGrid=(name='phones')=>[
    'File type = "ooTextFile"','Object class = "TextGrid"',
    'item [1]:','class = "IntervalTier"','name = "words"',
    'intervals [1]:','xmin = 0','xmax = .4','text = "mot"',
    'item [2]:','class = "IntervalTier"','name = "'+name+'"',
    'intervals [1]:','xmin = 0','xmax = .1','text = "m"',
    'intervals [2]:','xmin = 0.1','xmax = 0.4','text = "oː"'
].join('\n');
const make=(extra={})=>F.validate({mode:'viseme',duration:3,visemes:P.parse(textGrid()).cues,...extra});
const key=(time,emotion,amount=1,x=0,y=0)=>({time,emotion,amount,x,y});
const acting={auto:true,rate:1.2,intensity:.65,keys:[key(1,'focus',.6,-1,.3),key(2,'joy',.4,1,-.1)]};

test('Praat selects phones, including IPA length marks and nasal vowels, independently of word tiers',()=>{
    const track=make();
    assert.equal(track.version,28);
    assert.deepEqual(track.visemes,[{from:0,to:.1,vowel:'MBP',weight:1},{from:.1,to:.4,vowel:'O',weight:1}]);
    assert.deepEqual(['ɛ̃','ø','ɑ̃','u','ɔ̃','ɪ','ʒ','tʃ'].map(v=>P.shapeFor(v)),['E','E','A','U','O','I','CH','CH']);
    assert.throws(()=>P.parse(textGrid('words')),/phones/);
    near(F.sample(track,.04),0);
    near(F.sample(track,.2),.82*.8);
    near(F.sample(track,.1),.82*.4);
});
test('HTK ticks, decimal labels and both Rhubarb formats preserve the same lips',()=>{
    const expected=make().visemes;
    const fixtures=[['0 1000000 M\n1000000 4000000 OW1','x.lab'],
        ['0\t0,100\tb\n0,100\t0,400\tO','x.txt'],
        [JSON.stringify({mouthCues:[{start:0,end:.1,value:'A'},{start:.1,end:.4,value:'E'}]})],
        ['0\tA\n0.1\tE\n0.4\tX','x.tsv']];
    for(const [text,name] of fixtures)assert.deepEqual(P.parse(text,name).cues,expected);
    assert.deepEqual(['A','B','C','D','E','F','G','H','X'].map(v=>P.shapeFor(v,'rhubarb')),
        ['MBP','S','E','A','O','U','FV','L','REST']);
});
test('PocketSphinx words contain timed phonemes. Silences, neutral consonants and unknowns stay distinct',()=>{
    const raw=JSON.stringify({w:[{w:['SIL','M','IH1','S','K','<unk>'].map((t,i)=>({t,b:.1*i,d:.1}))}]});
    const p=P.parse(raw);
    assert.equal(p.duration,.6);
    assert.equal(p.neutralCount,1);
    assert.deepEqual(p.unknown,['<unk>']);
    assert.deepEqual(p.cues.map(c=>c.vowel),['MBP','I','S']);
    const held=make({visemes:[{from:.11,to:.3,vowel:'A'}]});
    assert.deepEqual(F.availableCues(held,p.cues),[p.cues[2]]);
});
test('Malformed intervals and nested unknowns cannot replace a track',()=>{
    for(const text of ['','\0','0 0 A','1 0 A','0 1 A\n.9 1.5 E','0 9000 A','0 .001 A',
        '0 1 other','0 X\n.25 D','{}','{','{"w":[{"t":"word"}]}','{"mouthCues":[null]}',
        '{"w":[{"w":[null]}]}','{"mouthCues":[{"start":"0","end":1,"value":"A"}]}',
        '0 .1 A\n'.repeat(10001),'x'.repeat(2097153)])assert.throws(()=>P.parse(text));
    for(const data of [{channels:[],acting},{channels:{BC:'口'}},{channels:{A:3}},{channels:{A:''}},
        {channels:JSON.parse('{"__proto__":"xx"}')},{acting:null},{acting:{...acting,rate:10}},
        {acting:{...acting,keys:[key(1,'joy'),key(1,'focus')]}},
        {acting:{...acting,keys:[key(.2,'focus',2)]}},{acting:{...acting,keys:[key(.2,'focus',1,4)]}},
        {acting:{...acting,keys:[key(.2,'toString')]}},{acting:{...acting,keys:Array(2001)}}])
        assert.throws(()=>make(data));
});
test('Move by one frame without retiming another cue. Explicitly reject a blocked boundary',()=>{
    const track=make(),[first,last]=track.visemes;
    for(const fps of [24,25,30,50,60]){
        const moved=P.step(last,'both',1,fps);
        near(moved.from,last.from+1/fps);
        near(moved.to,last.to+1/fps);
        assert.deepEqual(P.step(moved,'both',-1,fps),last);
    }
    assert.throws(()=>make({visemes:[first,P.step(last,'from',-1,30)]}),/chevauch/);
    assert.throws(()=>P.step(last,'from',1,0));
    near(last.from,.1);
});
test('Voice accents and authored expressions have separate clocks. Rewind, accessibility and draft migration are exact',()=>{
    const track=make({acting,channels:{O:'round'},blink:true,sourceAsset:'guide',sourceKind:'voice-guide'});
    const early=F.actingAt(track,.2),middle=F.actingAt(track,1.5);
    assert.ok(early.weights.joy>0);
    near(middle.x,0);near(middle.y,.065);
    near(middle.weights.focus,.195);near(middle.weights.joy,.13);
    assert.deepEqual(F.actingAt({...track,offset:.55},1.5),middle);
    assert.deepEqual(F.actingAt(track,.2),early);
    const rest=F.expression(track,.2,{reduceMotion:true});
    near(rest.open,.656);near(rest.gaze,0);near(rest.blink,0);
    const [copy]=D.remap([{songId:'a',cursor:.3,updated:1,track:JSON.parse(JSON.stringify(track))}],
        new Map([['a','b']]),new Map([['guide','voice']]));
    assert.deepEqual(copy.track,{...track,sourceAsset:'voice'});
    assert.equal(F.actingAt(track,3).x,0);
});
test('Six expressions do not close eyes. Automatic blinks are short even at the slowest cadence',()=>{
    for(const emotion of F.EMOTIONS){
        const track=make({duration:12,acting:{...acting,keys:[key(0,emotion)],rate:.4},blink:true});
        let run=0,total=0;
        for(let i=0;i<1200;i++){
            const p=F.expression(track,i/100);
            if(p.blink>0){run++;total++;}else run=0;
            assert.ok(run<=15);
            assert.ok(Math.abs(p.soften)<.4);
        }
        assert.ok(total>0&&total<60);
    }
});
test('Mapped lips, brow and gaze respect group ownership during a crossfade and preserve the other performer',()=>{
    const morphs=['Closed','Round','Blink','Brow','Left','Up'].map(name=>({name,type:1}));
    morphs.push({name:'Mood',type:0,items:[{index:3,weight:1}]});
    const model={pmx:{morphs},morphByName:new Map(morphs.map(m=>[m.name,m]))};
    const track=make({acting:{...acting,keys:[key(0,'focus',1,-1,.3)]},
        channels:{O:'Round',MBP:'Closed',focus:'Brow',left:'Left',up:'Up'}});
    const prev={morphTracks:new Map([['Mood',[]]])};
    const pose={morphs:new Map([['Mood',.33]])};
    F.apply(model,pose,track,.19,{previous:prev});
    near(pose.morphs.get('Round'),.8);near(pose.morphs.get('Left'),.65);near(pose.morphs.get('Up'),.195);
    assert.deepEqual(model.faceDiagnostic.actingBlocked,['focus']);assert.ok(!pose.morphs.has('Brow'));
    const other={morphs:new Map()};
    F.apply(model,other,track,.19,{slot:1});assert.equal(other.morphs.size,0);
    F.apply(model,pose,track,.05);near(pose.morphs.get('Closed'),.8);near(pose.morphs.get('Brow'),.65);
    const blocked={morphs:new Map()};
    F.apply(model,blocked,{...track,channels:{...track.channels,focus:'Blink'}},.19);
    assert.ok(!blocked.morphs.has('Blink'));
});

test('Blink groups including nested mouth leaves cannot become a sustained expression',()=>{
    const morphs=[{name:'blink',type:1},{name:'A',type:1},
        {name:'outer',type:0,items:[{index:3}]},{name:'inner',type:0,items:[{index:0},{index:2}]}];
    const model={pmx:{morphs}};
    const track=make({acting:{...acting,keys:[key(0,'focus')]},channels:{focus:'outer'}});
    const pose={morphs:new Map()};
    F.apply(model,pose,track,.5);
    assert.ok(!pose.morphs.has('outer'));
    assert.deepEqual(model.faceDiagnostic.actingBlocked,['focus']);
});
test('Facial VMD resamples acting at 30 Hz, compresses steady keys, omits occupied groups and all audio',async()=>{
    const B=require('../../src/face-motion'),M=require('../../src/mmd-core');
    const morphs=['ん','お','まばたき','笑い','真面目','視線左','視線上','視線右','視線下'].map(name=>({name,type:1}));
    morphs.push({name:'Mood',type:0,items:[{index:3}]});
    const clip={morphTracks:new Map([['Mood',[]]])};
    const m={pmx:{name:'Lumi',morphs},directorClips:[{motion:clip}]};
    const track=make({acting,blink:true});
    const payload=await B.bake(m,track);
    assert.ok(payload.count<90*payload.channels.length);
    assert.ok(payload.skipped.includes('joy')&&!payload.channels.includes('笑い'));
    assert.ok(['ん','お','まばたき','真面目','視線左'].every(n=>payload.channels.includes(n)));
    const copy=M.parseVmd(payload.buffer,{full:true});
    assert.equal(copy.bones.length,0);assert.equal(copy.morphs.length,payload.count);
    assert.equal(m.faceDiagnostic,undefined);
    for(let frame=0;frame<=90;frame++){
        const expected={morphs:new Map()};
        F.apply(m,expected,track,frame/30,{current:clip});
        for(const name of payload.channels){
            const keys=copy.morphs.filter(k=>k.name===name);
            const left=keys.filter(k=>k.frame<=frame).at(-1)||keys[0];
            const right=keys.find(k=>k.frame>=frame)||keys.at(-1);
            const u=left===right?0:(frame-left.frame)/(right.frame-left.frame);
            near(left.weight*(1-u)+right.weight*u,expected.morphs.get(name)||0,1e-6);
        }
    }
    await assert.rejects(B.bake(m,{...track,mode:'off'}));
    await assert.rejects(B.bake(m,{...track,slot:2}));
    await assert.rejects(B.bake(m,track,{onProgress:()=>{throw Error('interrupted');}}),/interrupted/);
});

test('Short spoken-like formants work between quiet gaps, 40 ms impulses remain unlabelled',()=>{
    for(const duration of [.04,.08,.105]){
        const sampleRate=16000,pcm=new Float32Array(sampleRate);
        const pairs=[[710,1350],[470,2020],[310,2400],[500,1000],[295,760]];
        for(const [k,pair] of pairs.entries()){
            const start=Math.round(sampleRate*(.2*k+.04));
            for(let j=0;j<duration*sampleRate;j++){
                const t=j/sampleRate;
                for(let f=135;f<=3500;f+=135){
                    const strength=.04*(.12/(f/135)+pair.reduce((a,b)=>a+Math.exp(-((f-b)**2)/(2*88**2)),0));
                    pcm[start+j]+=strength*Math.sin(2*Math.PI*f*(t+.0001*Math.sin(t*90)));
                }
            }
        }
        const {candidates}=F.analyze([pcm],sampleRate,true);
        assert.deepEqual(candidates.map(x=>x.vowel),duration<.05?[]:F.VOWELS);
        for(const [i,c] of candidates.entries()){
            assert.ok(Math.abs(c.from-i*.2-.04)<=.011&&Math.abs(c.to-i*.2-.04-duration)<=.011);
        }
    }
});
