/* Cartes de nuit. One arrangement per song, written in the same beat
 * coordinates as the players. Add notes without moving any inherited target. */
(function(root){
    'use strict';
    const C=root.PulseCore||(typeof require==='function'?require('./automap-core.js'):null);
    const rounded=v=>Math.round(v*1e6)/1e6;
    const plans={
        // Lane call and response in four-bar phrases. Each row is a bar.
        quai:[[0,1,2,3],[2,1,0,3],[1,2,3,2],[0,2,1,3]],
        parhelie:[[1,3,0,2],[3,2,1,0],[2,1,3,0],[1,0,2,3]],
        verre:[[0,1,3],[2,3,1],[0,2,3],[1,3,2]]
    };
    function targets(score){
        const {track,events,measures}=score;
        const hits=new Map();
        for(const e of events){
            const key=e.bar*48+e.tick;
            const prev=hits.get(key);
            // Share the attack when several instruments play together.
            if(!prev||prev.level<e.level)hits.set(key,e);
        }
        const groups=[];
        for(const e of hits.values()){
            const {bar,tick,time,part}=e;
            if(bar===0&&tick<12)continue;
            const beat=Math.floor(tick/12),sub=tick%12,phrase=bar%4;
            const line=plans[track.id][phrase];
            const lane=line[beat];
            let tier=4;
            if(sub===0){
                tier=(beat===0||beat===2&&(track.meter===4||!(bar%2)))?0:1;
                if(bar%4===3&&beat===3&&track.id==='quai')tier=1;
            }else if(sub===(track.id==='quai'?8:6)){
                tier=(beat===0||beat===1||phrase===3&&beat===2)?2:3;
            }else if(sub===4||sub===3&&beat===2)tier=3;
            if(track.id==='quai'&&sub===4&&beat===3&&phrase!==0)tier=4;
            if(track.id==='quai'&&sub===8&&beat===3&&phrase===1)tier=4;
            const key=track.id+'-'+bar+'-'+tick;
            const note={eventId:key,time:rounded(time),audioTime:rounded(time),part,
                lane:sub?(lane+(sub===3||sub===4?1:2))%4:lane,type:'tap',duration:0};
            const stops=track.rests.some(([i,t])=>i===bar&&tick+12>=t*12);
            if(tick===0&&bar===track.bars-1){
                note.type='hold';note.duration=rounded(2*measures[bar].beat);
                tier=1;
            }else if(!sub&&beat===1&&phrase===1&&!stops){
                note.type='hold';note.lane=3;note.duration=rounded(measures[bar].beat*1.38);
            }
            groups.push({bar,beat,tick,sub,time:note.time,tier,note});
        }
        // The middle beat between a slide and its link is always a free
        // left-hand target. A player can keep the same thumb on the arrow.
        for(let i=2;i<track.bars-1;i+=4){
            const tick=track.id==='quai'?8:6;
            const a=groups.find(g=>g.bar===i&&g.tick===tick);
            const b=groups.find(g=>g.bar===i&&g.tick===tick+12);
            if(!a||!b)continue;
            const lane=4+((i-2)/4)%2;
            Object.assign(a.note,{type:'slide',lane});
            Object.assign(b.note,{type:'chain',lane,duration:.11});
        }
        return groups;
    }

    function fits(notes,extra,tier){
        const profile=C.AUTOMAP_PROFILES[tier],t=extra.time;
        const near=notes.filter(n=>Math.abs(n.time-t)<=4.00001);
        const simultaneous=near.filter(n=>Math.abs(n.time-t)<1e-6);
        if(simultaneous.length>=profile.maxChord)return false;
        for(const n of near){
            const gap=Math.abs(n.time-t);
            if(gap>1e-6&&gap<profile.gap-1e-6)return false;
            if(n.lane!==extra.lane)continue;
            const earlier=n.time<t?n:extra;
            if(gap<Math.max(.16,earlier.duration+.065)-1e-6)return false;
        }
        const times=near.map(n=>n.time).concat(t).sort((a,b)=>a-b);
        for(const [span,limit] of [[1,profile.peak],[4,Math.ceil(profile.sustained*4)]]){
            for(let i=limit;i<times.length;i++)
                if(times[i]-times[i-limit]<=span+.000001)return false;
        }
        return true;
    }

    function place(charts){
        // Assign positions once in chronological order across the whole family.
        // Late targets remain reserved through the widest judgment window.
        const first=new Map(),placed=new Map(),last=[];
        const points=[];
        for(let x=0;x<7;x++)for(let y=0;y<3;y++){
            points.push({x:rounded(.14+.12*x),y:rounded(.259+.218*y+.016*Math.sin(x*1.21))});
        }
        for(const [tier,c] of charts.entries())for(const n of c.notes){
            if(!first.has(n.id))first.set(n.id,tier);
        }
        const distance=(p,q)=>Math.hypot(p.x-q.x,(p.y-q.y)*.5625);
        const queue=[];
        for(const n of charts.at(-1).notes){
            const tier=first.get(n.id);
            while(queue.length&&n.time-queue[0].time>2.6)queue.shift();
            const busy=new Set(queue.filter(k=>n.time-k.time<
                C.AUTOMAP_PROFILES[Math.max(k.tier,tier)].approach+.185).map(k=>k.point));
            let best=Infinity,point;
            for(const p of points){
                if(busy.has(p))continue;
                // Prefer a short arc from the preceding target on each level.
                // Simultaneous hits read best in a horizontal pair.
                let cost=0;
                for(let l=tier;l<charts.length;l++){
                    const prev=last[l];
                    if(!prev){
                        cost+=distance(p,{x:.18,y:.43});
                        continue;
                    }
                    const dt=n.time-prev.time;
                    const d=distance(prev.point,p);
                    const chord=dt<.00001;
                    const target=chord?.15:.145+Math.min(.102,dt*.12);
                    cost+=chord?3*Math.abs(d-target)+Math.abs(prev.point.y-p.y):
                        Math.abs(target-d)/(.1+dt)+Math.max(0,d-.41)*2/(.02+dt);
                }
                if(cost<best){point=p;best=cost;}
            }
            if(!point)throw Error('Zone de lecture saturée.');
            const now={time:n.time,tier,point};
            for(let l=tier;l<charts.length;l++)last[l]=now;
            queue.push(now);
            placed.set(n.id,point);
        }
        // A fast move may end up at the far end of the grid when the
        // nearest cells are still occupied. Consider each legal alternative
        // (including exchanging places) against both its incoming and outgoing
        // transitions on all five charts.
        const crowd=new Map(),edges=new Map();
        for(const n of charts.at(-1).notes){
            crowd.set(n.id,new Set());
            edges.set(n.id,[]);
        }
        for(const c of charts){
            const ns=c.notes;
            for(let i=0;i<ns.length;i++){
                const n=ns[i],p=ns[i-1];
                for(let j=i-1;j>=0&&n.time-ns[j].time<n.approach+.185;j--){
                    crowd.get(n.id).add(ns[j].id);
                    crowd.get(ns[j].id).add(n.id);
                }
                if(!p)continue;
                const dt=n.time-p.time;
                for(const [x,y] of [[n,p],[p,n]])edges.get(x.id).push({next:y.id,dt});
            }
        }
        function cost(id){
            const p=placed.get(id);
            let sum=0;
            for(const {next,dt} of edges.get(id)){
                const q=placed.get(next),d=distance(p,q);
                if(dt<.00001)sum+=Math.abs(d-.15)*8+Math.abs(p.y-q.y)*4+30000*Math.max(0,d-.29)**2;
                else{
                    sum+=Math.abs(d-.163)/(.12+dt);
                    if(dt<.25)sum+=100000*Math.max(0,d-.33)**2;
                    if(dt<.45)sum+=46000*Math.max(0,d-.43)**2;
                }
            }
            return sum;
        }
        for(let pass=0;pass<4;pass++){
            let changed=false;
            for(const [id,conflicts] of crowd){
                const current=placed.get(id);
                const before=cost(id);
                if(before<25)continue;
                let replace=null,delta=0;
                for(const p of points){
                    if(p===current)continue;
                    const used=[...conflicts].filter(k=>placed.get(k)===p);
                    const swap=used[0];
                    if(used.length>1||swap&&[...crowd.get(swap)].some(k=>k!==id&&placed.get(k)===current))continue;
                    const baseline=before+(swap?cost(swap):0);
                    if(swap)placed.set(swap,current);
                    placed.set(id,p);
                    const change=cost(id)+(swap?cost(swap):0)-baseline;
                    if(swap)placed.set(swap,p);
                    placed.set(id,current);
                    if(change<delta-1e-6){replace={swap,p};delta=change;}
                }
                if(!replace)continue;
                if(replace.swap)placed.set(replace.swap,current);
                placed.set(id,replace.p);
                changed=true;
            }
            if(!changed)break;
        }
        for(const c of charts)for(const n of c.notes)Object.assign(n,placed.get(n.id));
    }

    function arrange(score){
        const {track,tempoMap,sections}=score, groups=targets(score), notes=[];
        const occupied=groups.filter(g=>g.note.type==='hold'||g.note.type==='slide').map(g=>{
            const end=g.note.type==='hold'?g.time+g.note.duration:
                groups.find(c=>c.bar===g.bar&&c.note.type==='chain').time+.11;
            return {start:g.time,end};
        });
        function insert(g,tier,chord=false){
            const fixed=g.note.type!=='tap'&&!chord;
            const right=occupied.some(r=>g.time>=r.start-.001&&g.time<=r.end+.06);
            const first=chord?(g.note.lane===3?(g.bar+1)%3:3):g.note.lane;
            const choices=fixed||chord?[first]:[first,(first+1)%4,(first+3)%4,(first+2)%4];
            if(!fixed&&!chord){
                const repeats=lane=>notes.reduce((sum,n)=>{
                    const gap=Math.abs(n.time-g.time);
                    return sum+(n.lane===lane&&gap<.55?1/(gap+.01):0);
                },0);
                choices.sort((a,b)=>repeats(a)-repeats(b));
            }
            for(const lane of choices){
                if(!fixed&&right&&lane>=3)continue;
                const n={...g.note,id:g.note.eventId+(chord?'-duo':''),lane};
                if(!fits(notes,n,tier))continue;
                notes.push(n);
                if(!chord)g.note=n;
                return true;
            }
            return false;
        }
        const charts=[];
        for(let tier=0;tier<5;tier++){
            const profile=C.AUTOMAP_PROFILES[tier];
            for(const g of groups){
                if(g.tier!==tier)continue;
                if(!insert(g,tier)){
                    // A dense fill can move up one difficulty. It never shifts
                    // off its recorded attack, nor can it drop a slide link.
                    if(g.note.type!=='tap')throw Error('Geste incompatible '+g.note.eventId);
                    g.tier++;
                }
            }
            if(tier>=2){
                for(const g of groups){
                    if(g.tier>tier||g.note.type!=='tap'||g.bar===0)continue;
                    if(!((tier===2&&g.tick===0&&g.bar%4===0)||
                        (tier===3&&g.tick===0&&g.bar%4===3)||
                        (tier===4&&g.tick===24&&g.bar%4===0)))continue;
                    insert(g,tier,true);
                }
            }
            notes.sort((a,b)=>a.time-b.time||a.lane-b.lane);
            charts.push(C.validateChart({
                id:'nuit-'+track.id+'-'+tier,title:track.title,source:'demo',
                bpm:track.bpm,tempoMap,sections,offset:0,gridOffset:0,
                meterMap:[{beat:0,numerator:track.meter,denominator:4}],
                difficulty:profile.difficulty,
                notes:notes.map(n=>({...n,approach:profile.approach})),
                author:track.artist
            }));
        }
        place(charts);
        return charts;
    }
    const api={arrange};
    root.PulseAlbumCharts=api;
    if(typeof module!=='undefined')module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
