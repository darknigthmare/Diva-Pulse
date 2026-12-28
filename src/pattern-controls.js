/* Control profiles and note readability. Pure functions shared by the
 * AutoMap worker and the chart inspector. Times below are chart seconds. */
(function(root){
    'use strict';
    const EPS=1e-7;
    const profiles=Object.freeze({
        original:'Disposition libre',keyboard:'Clavier',pad:'Manette',thumbs:'Deux pouces'
    });
    function profile(value='original'){
        if(typeof value!=='string'||!Object.hasOwn(profiles,value))throw Error('Profil de commandes inconnu.');
        return value;
    }
    const side=lane=>lane<3?0:1;
    const reach=lane=>lane<4?'face':'shoulder';
    const cap=Object.freeze({original:4,keyboard:3,pad:2,thumbs:2});
    const freeHand=.14;
    const retrigger=.11;
    const minRead=.35;

    function chooseLane(device,wanted,last,gap,alternate){
        if(device==='original'||last<0)return wanted;
        if(device==='thumbs'&&gap<freeHand-EPS&&side(last)===side(wanted)){
            return side(last)===0?3:alternate%3;
        }
        if(gap<retrigger-EPS&&wanted===last){
            return wanted>=4?alternate%4:(wanted+1+alternate%3)%4;
        }
        return wanted;
    }
    function allowChord(device,group,lane,before,after){
        if(group.length>=cap[device])return false;
        if(device==='original'||device==='keyboard')return true;
        if(Math.min(before,after)<freeHand-EPS)return false;
        return device!=='thumbs'||side(group[0].lane)!==side(lane);
    }

    // Work in fractions of the 16:9 playfield width, just like drawNotes.
    // The positions of both incoming symbols are linear in chart time.
    // Minimize squared relative distance during their common flight.
    function flight(n,approach=n.approach){
        const angle=(n.angle??((n.lane*57+n.time*19)%360-180))*Math.PI/180;
        const speed=(n.distance??.65)/approach;
        return {x:n.x,y:n.y*9/16,u:Math.sin(angle)*speed,v:-Math.cos(angle)*speed,
            time:n.time,from:n.time-approach};
    }
    function crossing(a,b){
        const start=Math.max(a.from,b.from),end=Math.min(a.time,b.time)-.008;
        if(end<=start)return false;
        const du=a.u-b.u,dv=a.v-b.v;
        const x=a.x+(a.time-start)*a.u-b.x-(b.time-start)*b.u;
        const y=a.y+(a.time-start)*a.v-b.y-(b.time-start)*b.v;
        const dt=Math.max(0,Math.min(end-start,(x*du+y*dv)/(du*du+dv*dv||1)));
        const dx=x-dt*du,dy=y-dt*dv;
        if(dx*dx+dy*dy>.04*.04)return false;
        // Include the symbol radius near an edge, identically in either order.
        const px=(a.x+(a.time-start-dt)*a.u+b.x+(b.time-start-dt)*b.u)/2;
        const py=(a.y+(a.time-start-dt)*a.v+b.y+(b.time-start-dt)*b.v)/2;
        return px>=-.023&&px<=1.023&&py>=-.023&&py<=9/16+.023;
    }

    // Retain every chart's birth level, position and timeline. Choose an
    // approach angle only once, testing it at each speed that can show it.
    function direct(notes,levels){
        const arrivals=levels.map(()=>[]);
        for(const {note:n,birth} of notes){
            let best=Infinity,angle=0;
            const original=n.angle??((n.lane*57+n.time*19)%360-180);
            let distance=n.distance??.56;
            for(let t=birth;t<levels.length;t++){
                const flights=arrivals[t];
                while(flights.length&&flights[0].time<=n.time-levels[t].approach)flights.shift();
            }
            choose:for(const length of [distance,.42,.29,.2]){
              n.distance=length;
              for(const step of [0,25,-25,55,-55,85,-85,115,-115,145,-145,180]){
                n.angle=original+step;
                let collisions=0;
                for(let t=birth;t<levels.length&&collisions<best;t++){
                    const next=flight(n,levels[t].approach);
                    for(const prev of arrivals[t]){
                        if(crossing(next,prev))collisions++;
                        if(collisions>=best)break;
                    }
                }
                if(collisions<best){best=collisions;angle=n.angle;distance=length;}
                if(!best)break choose;
              }
            }
            n.angle=angle;
            n.distance=distance;
            for(let t=birth;t<levels.length;t++)arrivals[t].push(flight(n,levels[t].approach));
        }
    }

    function place(charts,levels,follow=false){
        const rounded=v=>Math.round(v*1e6)/1e6;
        // Assign positions once in chronological order across the whole family.
        // Late targets remain reserved through the widest judgment window.
        const first=new Map(),placed=new Map(),last=[];
        const points=[];
        for(let x=0;x<7;x++)for(let y=0;y<(follow?4:3);y++){
            points.push({x:rounded(.14+.12*x),y:rounded((follow?.233+.174*y:.259+.218*y)+.016*Math.sin(x*1.21))});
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
                levels[Math.max(k.tier,tier)].approach+.185).map(k=>k.point));
            let best=Infinity,point;
            for(const p of points){
                if(busy.has(p))continue;
                // Prefer a short arc from the preceding target on each level.
                // Simultaneous hits read best in a horizontal pair.
                let cost=follow?2.5*distance(p,n):0;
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
        const notes=charts.at(-1).notes;
        for(const n of notes)Object.assign(n,placed.get(n.id));
        direct(notes.map(n=>({note:n,birth:first.get(n.id)})),levels);
        for(const n of notes)placed.set(n.id,{x:n.x,y:n.y,angle:n.angle,distance:n.distance});
        for(const c of charts)for(const n of c.notes)Object.assign(n,placed.get(n.id));
    }

    function chainEnds(notes){
        const next=new Map(),ends=new Map();
        for(let i=notes.length-1;i>=0;i--){
            const n=notes[i];
            if(n.lane>=4&&(n.type==='chain'||n.type==='slide')){
                const end=n.type==='chain'?n.time+Math.min(n.duration||.3,5):n.time;
                // Each later link on the same arrow replaces its predecessor.
                ends.set(n,next.get(n.lane)??end);
            }
            if(n.lane>=4&&n.type==='chain')next.set(n.lane,ends.get(n));
            else next.delete(n.lane);
        }
        return ends;
    }

    function audit(notes){
        const result={peak:0,thumb:0,pad:0,keyboard:0,shortRead:0,travel:0,rapid:0,
            crossings:0,obscured:0,arrows:0,links:0,overlaps:0,limited:false,hints:[]};
        const holds=new Map(),ends=chainEnds(notes),previous=new Map(),hands=[null,null];
        const flights=[];
        function hint(n,code,message){
            if(result.hints.length>=80){result.limited=true;return;}
            result.hints.push({noteId:n.id,time:n.time,code,message,severity:'info'});
        }
        for(let i=0;i<notes.length;){
            const first=notes[i],lanes=new Set(),pressed=new Set();
            for(const [lane,end] of holds){
                if(end<=first.time+EPS)holds.delete(lane);else lanes.add(lane);
            }
            do{
                const n=notes[i++],lane=n.lane,hand=side(lane);
                const prev=previous.get(lane);
                const linked=lane>=4&&n.type==='chain'&&prev&&['chain','slide'].includes(prev.type);
                if(linked)result.links++;
                if(pressed.has(lane)||lanes.has(lane)&&!linked){
                    result.overlaps++;
                    hint(n,'OCCUPIED','Une commande est déjà tenue. Termine le maintien plus tôt ou change la touche de la nouvelle note.');
                }
                if(!linked){
                    const last=hands[hand];
                    if(last&&n.time>last.time+EPS&&n.time-last.time<freeHand-EPS){
                        result.travel++;
                        hint(n,'THUMB_TRAVEL','Deux pouces · alterne les côtés ou laisse au moins 140 ms au même pouce.');
                    }
                    if(prev&&n.time>prev.time+EPS&&n.time-prev.time<retrigger-EPS){
                        result.rapid++;
                        hint(n,'RETRIGGER','Deux frappes rapprochées sur une touche. Choisis une autre touche ou espace les frappes de 110 ms.');
                    }
                    hands[hand]=n;
                }
                previous.set(lane,n);pressed.add(lane);lanes.add(lane);
                if(n.type==='hold')holds.set(lane,n.time+Math.min(n.duration||5,5));
                if(ends.has(n)){
                    if(n.type==='slide')result.arrows++;
                    // A chain pressed as a head uses the manual 5 s fallback.
                    // An automatic link on the same lane can replace it earlier.
                    const release=n.type==='chain'&&!linked&&!n.duration?
                        Math.max(ends.get(n),n.time+5):ends.get(n);
                    if(release>n.time)holds.set(lane,release);
                }
                if(n.approach<minRead){
                    result.shortRead++;
                    hint(n,'READ_TIME','Lecture · allonge l’approche du symbole à 350 ms ou plus.');
                }
                const f=flight(n);
                if(flights.length>=48){
                    if(flights[0].time>f.from)result.limited=true;
                    flights.shift();
                }
                let near=false,blocked=false;
                for(const other of flights){
                    if(other.time<=f.from)continue;
                    if(!near&&crossing(other,f))near=true;
                    const x=f.x-other.x,y=f.y-other.y;
                    if(n.time-other.time<.35&&x*x+y*y<.05*.05)blocked=true;
                }
                if(near){
                    result.crossings++;
                    hint(n,'FLIGHT_CROSS','Trajectoires proches · tourne une flèche d’approche pour séparer les symboles.');
                }
                if(blocked){
                    result.obscured++;
                    hint(n,'READ_TARGET','Cibles superposées à moins de 350 ms. Décale la seconde cible sur la scène.');
                }
                flights.push(f);
            }while(i<notes.length&&notes[i].time-first.time<EPS);
            result.peak=Math.max(result.peak,lanes.size);
            const left=[...lanes].filter(l=>!side(l)).length;
            if(left>1||lanes.size-left>1){
                result.thumb++;
                hint(first,'TWO_THUMBS','Deux pouces · répartis les frappes de chaque côté ou prévois un troisième doigt.');
            }
            if([...lanes].filter(l=>reach(l)==='face').length>2){
                result.pad++;
                hint(first,'PAD_GRIP','Manette · répartis les formes entre croix et boutons ou prépare un raccourci d’accord.');
            }
            if(lanes.size>3){
                result.keyboard++;
                hint(first,'KEY_ROLLOVER','Clavier · teste les touches simultanées ou crée un raccourci pour cet accord.');
            }
        }
        return result;
    }

    const api={profiles,profile,chooseLane,allowChord,place,audit};
    root.PulsePatterns=api;
    if(typeof module!=='undefined')module.exports=api;
})(globalThis);
