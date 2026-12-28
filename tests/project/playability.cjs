/* MAP-02/04. Replay independent button schedules for each elected control profile. */
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('../../src/automap-core.js');
const P=require('../../src/pattern-controls.js');

function mix(seed){
    const random=C.rng(seed),duration=28,onsets=[];
    for(let time=.412;time<duration-.15;){
        onsets.push({time,strength:.3+.7*random(),bands:[random(),random(),random()]});
        time+=random()<.05?.96:.067+random()*.085;
    }
    return {duration,bpm:140,phase:.412,confidence:.85,regions:[{from:0,to:duration}],onsets,
        energy:Array.from({length:duration*10},(_,i)=>({time:i/10,value:.6}))};
}
function play(chart,device,seed){
    const engine=new C.JudgeEngine(chart,{judgmentProfile:'precision'});
    const rand=C.rng(seed),input=[];
    const lastFinger=new Map(),down=new Set();
    for(const n of chart.notes){
        const at=n.time+(rand()-.5)*.021;
        input.push({at,lane:n.lane,press:true});
        input.push({at:at+(n.type==='hold'?n.duration+.015:.052),lane:n.lane,press:false});
    }
    input.sort((a,b)=>a.at-b.at);
    for(const event of input){
        const {at,lane}=event;
        engine.update(at);
        if(!event.press){
            assert.ok(down.delete(lane));
            engine.release(lane,at);
            continue;
        }
        const side=lane<3?'L':'R';
        assert.ok(!down.has(lane));
        if(device==='thumbs'){
            assert.ok(![...down].some(n=>(n<3?'L':'R')===side));
            assert.ok(!lastFinger.has(side)||at-lastFinger.get(side)>.118,'Travel too short');
            lastFinger.set(side,at);
        }
        down.add(lane);
        if(device==='pad')assert.ok([...down].filter(n=>n<4).length<=2);
        if(device==='keyboard')assert.ok(down.size<=3);
        engine.press(lane,at);
    }
    const result=engine.finish();
    assert.equal(result.counts.COOL,chart.notes.length,JSON.stringify(result.counts));
    assert.equal(down.size,0);
}

test('Full hold and slide paths occupy their hands between head, links and release',()=>{
    const sample=C.validateChart({notes:[
        {time:2,type:'slide',lane:5},
        {time:2.5,lane:3,type:'hold',duration:1},
        {time:3,lane:1,type:'tap'},
        {time:3.1,type:'chain',lane:5,duration:.01},
        {time:3.2,type:'tap',lane:2},
        {time:3.7,type:'chain',lane:5,duration:.4},
        {time:3.8,type:'tap',lane:4},
        {time:4.2,type:'tap',lane:3}
    ]});
    const result=P.audit(sample.notes);
    assert.deepEqual([result.links,result.arrows,result.peak,result.thumb],[2,1,3,5]);
    assert.ok(!result.overlaps);
    assert.ok(result.hints.some(h=>h.code==='TWO_THUMBS'&&h.time===3.8));
    assert.ok(result.hints.every(h=>h.time!==4.2||h.code!=='TWO_THUMBS'));
    const direct=C.validateChart({notes:[{time:1,lane:4,type:'chain',duration:0},
        {time:2,lane:3},{time:6.1,lane:3}]});
    assert.equal(P.audit(direct.notes).thumb,1);
    direct.notes.splice(1,0,{time:1.1,lane:4,type:'chain',duration:0});
    assert.equal(P.audit(direct.notes).thumb,0);
});
test('Paths must approach one another at the same instant, on screen',()=>{
    const a={time:2,lane:0,x:.3,y:.5,angle:90,distance:.6,approach:1.6};
    const b={time:2,lane:1,x:.7,y:.5,angle:-90,distance:.6,approach:1.6};
    assert.equal(P.audit([a,b]).crossings,1);
    assert.equal(P.audit([a,{...b,time:4}]).crossings,0);
    assert.equal(P.audit([a,{...b,y:.7}]).crossings,0);
    assert.equal(P.audit([a,{...b,x:.32,time:2.21}]).obscured,1);
    assert.equal(P.audit([a,{...b,approach:.1}]).shortRead,1);
    assert.equal(P.audit([a,{...a,time:2.09}]).rapid,1);
    assert.equal(P.audit([a,{...a,time:2.09}]).travel,1);
    assert.equal(P.audit([a,a]).overlaps,1);
});
test('Validation and analysis stay bounded on a very dense import',()=>{
    assert.throws(()=>C.mappingOptions({device:'unrecognized'}),/commandes/);
    const notes=Array.from({length:4000},(_,i)=>({time:1+i*.001,lane:i%6,x:.3,y:.5,approach:1.5}));
    const audit=P.audit(notes);
    assert.ok(audit.hints.length===80&&audit.limited&&audit.rapid>3900);
});
for(const device of ['thumbs','keyboard','pad']){
    test(device+' · 20 dense families retain every anchor across profiles and input schedules',()=>{
        for(let seed=1;seed<=20;seed++){
            const analysis=mix(seed),opts={device,seed,density:1.4,style:['arc','ribbon','orbit'][seed%3]};
            const result=C.generateChartFamily(analysis,opts),again=C.generateChartFamily(analysis,opts);
            assert.equal(result.familyId,again.familyId);
            assert.ok(result.report.ok&&result.report.sharedAnchors);
            let previous=[];
            for(const [tier,c] of result.charts.entries()){
                const h=P.audit(c.notes);
                assert.equal(c.generator.options.device,device);
                assert.equal(h[device==='thumbs'?'thumb':device],0);
                assert.equal(h.overlaps,0);
                assert.equal(h.rapid,0);
                if(device==='thumbs')assert.equal(h.travel,0);
                assert.equal(c.notes.length,again.charts[tier].notes.length);
                assert.deepEqual(c.notes,again.charts[tier].notes);
                const byId=new Map(c.notes.map(n=>[n.id,n]));
                for(const n of previous)assert.deepEqual({...byId.get(n.id),approach:n.approach},n);
                play(c,device,seed);
                previous=c.notes;
            }
        }
    });
}
