"""PER-05. PMX cloth and strands driven by a real motion at irregular render times."""
import hashlib
import json
from model_corpus import IMPORT
from project_http import project,check,ROOT,OUT

MEASURE="""()=>{
    const a=PulseApp,s=a.stage,m=s.director?.models[0]||s.custom;
    s.secondarySettings=PulseSecondaryPhysics.normalize({enabled:true});
    s.autoShowPlan=null;
    const source=JSON.stringify([a.song.scene,a.song.charts]);
    function pose(t){
        if(s.director)s.animateDirector(t);else s.animateMMD(m,t);
        if(m.secondaryError||!m.secondaryWorld)throw Error(m.secondaryError||'Missing dynamics');
        return m.secondaryWorld;
    }
    function start(){
        m.secondaryWorld?.dispose();m.secondaryWorld=null;
        return pose(0);
    }
    function positions(w){
        return w.items.flatMap(b=>b.p).concat(w.cloths.flatMap(l=>l.points.flatMap(p=>p.p)));
    }
    const snapshot=w=>JSON.stringify([positions(w),w.inputTime,w.simTime,w.frames,w.items.map(b=>[b.q,b.v,b.w]),
        w.cloths.map(l=>l.points.map(p=>p.v)),w.stats.backlogSeconds,w.stats.steps,w.stats.resets]);
    function replay(name,dts,reference){
        const w=start(),states=[],tick=w.tick.bind(w);
        const row={name,frames:0,peakSteps:0,peakQueue:0,peakDelay:0,peakSpeed:0,peakLength:0,peakCoord:0,
            edges:0,maxDiff:0,budgets:0,steps:0};
        let sum2=0,n=0;
        w.tick=targets=>{
            tick(targets);
            const state=positions(w),ref=reference?.[states.length];
            if(ref){
                for(let i=0;i<state.length;i++){
                    const delta=state[i]-ref[i];
                    row.maxDiff=Math.max(row.maxDiff,Math.abs(delta));
                    sum2+=delta*delta;n++;
                }
            }
            states.push(state);
            for(const x of state)row.peakCoord=Math.max(row.peakCoord,Math.abs(x));
            for(const layer of w.cloths){
                for(const p of layer.points)row.peakSpeed=Math.max(row.peakSpeed,Math.hypot(...p.v));
                for(const {a,b,rest,flex} of layer.links)if(!flex){
                    const d=Math.hypot(a.p[0]-b.p[0],a.p[1]-b.p[1],a.p[2]-b.p[2]);
                    row.peakLength=Math.max(row.peakLength,d/rest);
                }
            }
            const q=w.stats;
            row.edges+=q.edgeContacts;
            row.budgets+=Number(q.edgeBudgetReached||q.edgeSweepBudgetReached||q.faceBudgetReached||q.sweepBudgetReached);
        };
        let time=0;
        while(time<2-1e-10){
            time=Math.min(2,time+dts[row.frames%dts.length]);
            pose(time);
            row.frames++;
            row.peakSteps=Math.max(row.peakSteps,w.stats.stepsThisFrame);
            row.peakQueue=Math.max(row.peakQueue,w.frames.length);
            row.peakDelay=Math.max(row.peakDelay,w.stats.backlogSeconds);
        }
        row.steps=w.stats.steps;row.resets=w.stats.resets;
        row.sampled=w.stats.sampledSteps;row.fallback=w.stats.poseFallbacks;
        row.rms=n?Math.sqrt(sum2/n):0;
        row.tail=w.stats.backlogSeconds;
        return {row,states};
    }
    const ref=replay('60 Hz',[1/60]);
    const alternating=[1/30,1/144,1001/60000,1/24,1/90,1/12,1/240,1/75];
    const rows=[ref.row];
    for(const [name,deltas] of [['30 Hz',[1/30]],['59.94 Hz',[1001/60000]],['144 Hz',[1/144]],
        ['alternance',alternating],['retard de 840 ms',[.84,...Array(80).fill(1/60)]]]){
        const next=replay(name,deltas,ref.states);
        rows.push(next.row);
    }
    const repeat=replay('reprise',alternating,ref.states).row;
    const exact=JSON.stringify({...repeat,name:'alternance'})===JSON.stringify(rows[4]);
    const w=start(),initial=snapshot(w);
    const marks=[];
    function sample(event,t){
        pose(t);
        const r=w.stats;
        marks.push({event,seconds:t,steps:r.stepsThisFrame,delay:r.backlogSeconds,queued:w.frames.length,
            reason:r.reason,resets:r.resets,overloads:r.overloadResets,peak:Math.max(...positions(w).map(Math.abs))});
    }
    sample('retard',.84);
    const hold=snapshot(w);
    for(let i=0;i<72;i++)pose(.84);
    const held=hold===snapshot(w);
    sample('reprise',.86);
    sample('surcharge',1.72);
    sample('après surcharge',1.82);
    sample('saut',7);
    sample('retour',0);
    const rewind=JSON.parse(snapshot(w)),first=JSON.parse(initial);
    // Cumulative counters remain available across a reset. All physical
    // state, the input queue and both clocks must match the initial pose.
    const reset=JSON.stringify(rewind.slice(0,-2))===JSON.stringify(first.slice(0,-2))&&
        rewind.at(-2)>first.at(-2)&&rewind.at(-1)>first.at(-1);
    for(let i=1;i<=128;i++)pose(i/20000);
    sample('file pleine',.0065);
    sample('fin',.1065);
    return {model:m.pmx.name,bodies:w.items.length,layers:w.cloths.map(l=>l.points.length),rows,marks,
        exact,held,reset,unchanged:source===JSON.stringify([a.song.scene,a.song.charts]),error:s.gl.getError()};
}"""

with project() as p:
    p.evaluate("PulseApp.showView('settings')")
    p.evaluate(IMPORT,'couture/Defile.zip')
    result=p.evaluate(MEASURE)
    result['build']=hashlib.sha256((ROOT/'index.html').read_bytes()).hexdigest()
    result['host']=p.context.browser.version
    result['source']='tests/dynamics_cadence.py'
    (OUT/'dynamics-cadence.json').write_text(json.dumps(result,ensure_ascii=False,indent=2,allow_nan=False)+'\n')
    rows=result['rows']
    for row in rows:
        print(row)
    marks=result['marks']
    for point in marks:
        print(point)
    check('Authored two-layer dress and four moving braid segments, no clip or chart edit',
          result['model']=='Vela Parade' and result['layers']==[72,72] and result['bodies']==9 and
          result['unchanged'] and result['error']==0)
    check('Each render cadence reaches exactly 120 simulation steps in 2 s without an extra reset',
          all(r['steps']==120 and r['resets']==1 and r['tail']<1e-7 for r in rows))
    check('Controlled velocities, coordinates, link lengths and contacts at every inner step',
          all(r['peakLength']<1.6 and r['peakCoord']<40 and r['peakSpeed']<=30.00001
              and r['edges']>0 for r in rows))
    check('Render stalls catch up with at most 12 steps per draw and a bounded queue',
          all(r['peakSteps']<=12 and r['peakQueue']<=128 and r['peakDelay']<=1 for r in rows)
          and .62<rows[-1]['peakDelay']<.65)
    check('Intermediate VMD poses match 60 Hz even after a stalled draw and respect all collision budgets',
          all(r['rms']<1e-9 and r['maxDiff']<1e-8 and r['edges']==rows[0]['edges'] and not r['budgets']
              and not r['fallback'] for r in rows)
          and all(r['sampled']>0 for r in rows[1:]) and rows[0]['sampled']==0)
    check('A repeated variable cadence returns the exact same numerical report',result['exact'])
    check('Pause retains all velocities and queued poses. Resume drains part of the old delay',
          result['held'] and marks[1]['steps']==12 and .44<marks[1]['delay']<marks[0]['delay'])
    check('Simulated overload clears the queue, reports its cause and advances six steps on recovery',
          marks[2]['overloads']==1 and 'surcharge' in marks[2]['reason'] and marks[2]['delay']==0
          and marks[2]['queued']==1 and marks[3]['steps']==6)
    check('Both directions of a seek are explicit and a return restores rest positions and velocities',
          result['reset'] and 'saut' in marks[4]['reason'] and 'retour' in marks[5]['reason'])
    check('Sub-frame saturation drops the backlog with a distinct alert and no divergence on recovery',
          marks[6]['overloads']==2 and 'poses' in marks[6]['reason'] and marks[7]['steps']==6
          and all(m['queued']<=128 and m['peak']<40 for m in marks))
