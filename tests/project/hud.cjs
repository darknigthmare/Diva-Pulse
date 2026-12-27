const test=require('node:test');
const assert=require('node:assert/strict');
require('../../src/core.js');
require('../../src/services.js');
const {move,apply}=require('../../src/hud-layout.js');
const {hudViews,preferences}=require('../../src/quality.js');
const orders=['TCS','TSC','STC','SCT','CTS','CST'];
test('Both independent HUD profiles validate all permutations without accepting hidden properties',()=>{
    for(const order of orders)for(const verdict of ['left','center','right'])
        for(const scale of ['normal','compact','large'])for(const scoreFirst of [true,false]){
            const p=hudViews();
            p.portrait={order,verdict,scale,scoreFirst};
            const {value}=preferences({hudViews:p},{strict:true});
            assert.deepEqual(value.hudViews,p);
            p.portrait.order='!!!';
            assert.equal(value.hudViews.portrait.order,order);
            assert.equal(value.hudViews.landscape.order,'TCS');
        }
    for(const bad of [{order:'TTT'},{order:null},{scale:1.9},{unknown:1},{scoreFirst:1},{verdict:'outer'}]){
        const v=hudViews();Object.assign(v.portrait,bad);
        assert.equal(hudViews(v),null);
        assert.throws(()=>preferences({hudViews:v},{strict:true}),/hudViews/);
        const {value,warnings}=preferences({hudViews:v});
        assert.deepEqual(warnings,['hudViews']);assert.deepEqual(value.hudViews,hudViews());
    }
    for(const v of [null,1,{},[],{...hudViews(),wide:true},Object.create(hudViews())])assert.equal(hudViews(v),null);
});
test('Every drag is reversible, keyboard at either edge has no side effects',()=>{
    for(const order of orders)for(const block of 'TCS')for(let i=-1;i<4;i++){
        const next=move(order,block,i);
        assert.ok(orders.includes(next));
        if(i<0||i>2)assert.equal(next,order);
        else assert.equal(next[i],block);
        assert.equal(move(next,block,order.indexOf(block)),order);
    }
    assert.equal(move('TCS','bad',0),'TCS');
});
test('A reset or reference view removes all style overrides but leaves the palette and inputs untouched',()=>{
    const props=new Map(),initial={hudSkin:'lagoon',touchLayout:'split'};
    const game={dataset:{...initial},style:{removeProperty:k=>props.delete(k),setProperty:(k,v)=>props.set(k,v)}};
    apply(game,{order:'CST',scale:'large',verdict:'right',scoreFirst:true});
    assert.equal(props.get('--order-C'),0);assert.equal(game.dataset.hudVerdict,'right');
    assert.equal(game.dataset.hudReverse,'true');
    apply(game,hudViews().landscape);
    assert.deepEqual(game.dataset,initial);assert.equal(props.size,0);
    apply(game,null);assert.deepEqual(game.dataset,initial);
});

const C=require('../../src/creator.js');
const {analyze,csv}=require('../../src/take-report.js');
function take(){
    const chart=C.validateChart({id:'timeline',title:'=DoNotCopy()',offset:.25,notes:[
        {id:'a',time:.75,lane:1},{id:'b',time:2.4,lane:0,type:'hold',duration:1.75},
        {id:'c',time:3.75,lane:4,type:'slide'},{id:'d',time:4,lane:4,type:'chain',duration:.1},
        {id:'e',time:4.25,lane:4,type:'chain',duration:.1},{id:'f',time:7,lane:3}
    ]});
    const engine=new C.JudgeEngine(chart,{noFail:true});
    engine.press(2,.97);engine.release(2,.98);
    engine.press(1,.98);engine.release(1,1.05);
    engine.press(0,2.67);engine.release(0,3.8);
    engine.press(4,4.03);engine.release(4,4.7);
    engine.update(8);
    return {chart,result:engine.finish(),mode:'play',song:{duration:8}};
}
test('Real engine groups by target time, preserves WRONG outside lane counts and filters chain timing',()=>{
    const completion=take(),frozen=structuredClone(completion);
    const {summary:g,parts,holdBonus}=analyze(completion);
    assert.deepEqual(completion,frozen);assert.deepEqual(parts.map(p=>p.all.count),[2,4]);
    assert.deepEqual(parts.map(p=>p.wrong),[1,0]);
    assert.equal(g.all.n,3);assert.equal(g.all.count,6);assert.equal(g.all.good,5);
    assert.equal(g.all.MISS,1);assert.equal(g.all.early,1);assert.equal(g.all.late,2);
    assert.equal(g.types.chain.n,0);assert.equal(g.types.chain.count,2);assert.equal(g.types.chain.median,null);
    assert.equal(Math.round(g.all.median),20);assert.equal(Math.round(g.all.p90),30);
    assert.ok(holdBonus>0);
    const stats=C.measuredTiming(completion.chart,completion.result.log);
    assert.equal(stats.n,3);assert.equal(stats.median,g.all.median);
    assert.equal(C.measuredTiming(completion.chart,completion.result.log,'autoplay').n,0);
    assert.equal(analyze({...completion,mode:'autoplay'}).summary.all.n,0);
});
test('Automatic zeroes cannot generate a calibration recommendation',()=>{
    const input=take();
    const log=Array.from({length:24},()=>({noteId:'d',rating:'COOL',error:0}));
    assert.equal(C.measuredTiming(input.chart,log).suggestion,null);
    for(let i=0;i<12;i++)log.push({noteId:'a',rating:'FINE',error:-42});
    assert.equal(C.measuredTiming(input.chart,log).suggestion,-42);
    assert.equal(C.measuredTiming(input.chart,log,'autoplay').suggestion,null);
});
test('A bounded timeline covers a clipped practice interval and CSV only has known labels or numbers',()=>{
    const sample=take();
    const data=analyze({...sample,mode:'practice',practice:{from:.5,to:22}});
    assert.deepEqual(data.parts.map(p=>[p.from,p.to]),[[.5,4.25],[4.25,8]]);
    const text=csv(data),rows=text.trim().split('\r\n').map(l=>l.split(','));
    assert.equal(text.includes(sample.chart.title),false);
    assert.ok(rows.every(r=>r.length===rows[0].length));
    assert.equal(rows[1][10],'1');
    assert.equal(rows.find(r=>r[0]==='prise'&&r[3]==='chain')[15],'');
    const empty=analyze({...sample,result:{log:[],holdBonus:0},song:{duration:0}});
    assert.equal(empty.summary.all.p90,null);assert.equal(empty.parts.length,1);
    assert.equal(analyze({...sample,song:{duration:90*60}}).parts.length,8);
});
