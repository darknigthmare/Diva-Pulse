/* Non-destructive retargeting. Basis changes are computed in rest space,
 * never accumulated from the last displayed pose. */
(function(root){
    'use strict';
    const S=root.PulseSkeleton||(typeof require==='function'&&require('./skeleton.js'));
    const identity=[0,0,0,1];
    const inverse=([x,y,z,w])=>[-x,-y,-z,w];
    const add=(a,b)=>a.map((x,i)=>x+b[i]);
    const sub=(a,b)=>a.map((x,i)=>x-b[i]);
    const scale=(v,s)=>v.map(x=>x*s);
    const cross=([x,y,z],[u,v,w])=>[y*w-z*v,z*u-x*w,x*v-y*u];
    const unit=v=>scale(v,1/(Math.hypot(...v)||1));
    const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
    function rotate(q,v){
        const t=scale(cross(q,v),2);
        return add(add(v,scale(t,q[3])),cross(q,t));
    }
    function between(u,v){
        if(!u||!v||Math.hypot(...u)<1e-6||Math.hypot(...v)<1e-6)return identity;
        const a=unit(u),b=unit(v),cos=a.reduce((s,x,i)=>s+x*b[i],0);
        if(cos<-.999999)return [...unit(cross(a,Math.abs(a[0])<.9?[1,0,0]:[0,1,0])),0];
        return S.normal([...cross(a,b),1+cos]);
    }

    const clean=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/^mixamorig[:_]?/,'').replace(/[\s.:_-]/g,'');
    const aliases=new Map();
    function define(role,names){for(const name of names)aliases.set(clean(name),role);}
    define('root',['全ての親','すべての親','root','master','motherbone']);
    define('center',['センター','centre','center','hips','hip','pelvis']);
    define('groove',['グルーブ','groove']);
    define('pelvis',['下半身','lowerbody']);
    define('spine',['上半身','upperbody','spine','torso']);
    define('chest',['上半身2','upperbody2','spine1','chest']);
    define('upperchest',['上半身3','upperbody3','spine2','upperchest']);
    define('neck',['首','neck']);define('head',['頭','head']);define('eyes',['両目','eyes']);
    const paired=[
        ['eye','目','eye'],['shoulder','肩','shoulder','clavicle'],['arm','腕','arm','upperarm'],
        ['forearm','ひじ','肘','forearm','elbow','lowerarm'],['wrist','手首','wrist','hand'],
        ['thigh','足','upperleg','upleg','thigh'],['shin','ひざ','膝','leg','knee','calf','shin','lowerleg'],
        ['ankle','足首','foot','ankle'],['toe','つま先','toe','toebase'],
        ['footIK','足IK','足首IK','footik','legik','ikfoot'],['toeIK','つま先IK','toeik','iktoe']
    ];
    for(const [side,jp] of [['left','左'],['right','右']]){
        for(const [part,...words] of paired){
            const names=[];
            for(const word of words)for(const tag of [jp,side,side[0]])names.push(tag+word,word+tag);
            define(side+'.'+part,names);
        }
    }
    const role=name=>aliases.get(clean(name))||null;
    const relatives=new Map([
        ['center','spine'],['spine','neck'],['chest','neck'],['neck','head'],
        ...['left','right'].flatMap(s=>[['shoulder','arm'],['arm','forearm'],['forearm','wrist'],
            ['thigh','shin'],['shin','ankle'],['ankle','toe']].map(([a,b])=>[s+'.'+a,s+'.'+b]))
    ]);
    const valid3=v=>Array.isArray(v)&&v.length===3&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<100000);
    function profile(model){
        const bones=model.bones.map(b=>({name:b.name,alias:b.nameEn||'',parent:b.parent,pos:[...b.pos],
            ...(b.localAxes?{localAxes:{x:[...b.localAxes.x],z:[...b.localAxes.z]}}:{})}));
        if(bones.length>1024||bones.some(b=>!valid3(b.pos)))throw Error('Profil de squelette hors limites.');
        return {version:1,name:model.name||'',bones};
    }
    function describe(profile){
        const bones=profile?.bones||[];
        if(!Array.isArray(bones)||bones.length>1024)throw Error('Squelette invalide.');
        const exact=new Map(),normal=new Map(),parts=new Map();
        const register=(map,key,b)=>{
            if(!key)return;
            if(map.has(key)&&map.get(key)!==b)map.set(key,null);
            else map.set(key,b);
        };
        for(const b of bones){
            if(!valid3(b.pos)||typeof b.name!=='string')throw Error('Os invalide dans le profil.');
            if(b.localAxes&&(!valid3(b.localAxes.x)||!valid3(b.localAxes.z)))
                throw Error('Axes de repos invalides · '+b.name);
            register(exact,b.name,b);
            for(const n of [b.name,b.alias]){
                if(!n)continue;
                register(normal,clean(n),b);
                register(parts,role(n),b);
            }
        }
        const resolve=name=>exact.get(name)||normal.get(clean(name))||parts.get(role(name));
        const direction=b=>{
            if(!b)return null;
            const key=role(b.name)||role(b.alias);
            const child=parts.get(relatives.get(key));
            if(child)return sub(child.pos,b.pos);
            const parent=bones[b.parent];
            return parent&&!['root','center','groove'].includes(key)?sub(b.pos,parent.pos):null;
        };
        const head=parts.get('head'),foot=parts.get('left.ankle')||parts.get('right.ankle');
        const height=head&&foot?Math.hypot(...sub(head.pos,foot.pos)):0;
        // A single longitudinal vector does not describe rotation about
        // that vector. Use paired landmarks to recover the body's roll
        // and heading before solving for the direction of each segment.
        let basis=null;
        const center=parts.get('center')||parts.get('pelvis');
        if(head&&center){
            const y=sub(head.pos,center.pos);
            for(const joint of ['thigh','shoulder','arm','ankle']){
                const left=parts.get('left.'+joint),right=parts.get('right.'+joint);
                if(!left||!right)continue;
                const x=unit(sub(left.pos,right.pos)),z=cross(x,unit(y));
                if(Math.hypot(...z)<.5)continue;
                basis=S.axes({x,z});
                if(basis)break;
            }
        }
        return {resolve,direction,height,parts,basis};
    }

    function mapping(names,source,target,edits=[]){
        const src=describe(source),dst=describe(target),seen=new Set();
        const manual=new Map(edits.map(e=>[e.from,e]));
        const ratio=src.height&&dst.height?clamp(dst.height/src.height,.1,10):1;
        const world=src.basis&&dst.basis?S.multiply(dst.basis,inverse(src.basis)):identity;
        const rows=[];
        for(const from of new Set(names)){
            const edit=manual.get(from),a=src.resolve(from);
            const b=edit?.to!==undefined?edit.to&&dst.resolve(edit.to):dst.resolve(from)||dst.resolve(a?.alias);
            const calibration=edit?.degrees||[0,0,0],gain=edit?.gain??1;
            if(!valid3(calibration)||calibration.some(v=>Math.abs(v)>180)||!Number.isFinite(gain)||gain<.01||gain>10)
                throw Error('Correction hors limites · '+from);
            const body=role(from)||role(a?.alias);
            const u=src.direction(a),v=dst.direction(b);
            const global=body?.endsWith('IK')||['root','center','groove'].includes(body);
            const left=a?.localAxes&&S.axes(a.localAxes),right=b?.localAxes&&S.axes(b.localAxes);
            let frame=world;
            if(!global){
                if(left&&right)frame=S.multiply(right,inverse(left));
                else if(u&&v)frame=S.multiply(between(rotate(world,u),v),world);
            }
            let factor=ratio;
            if(!global&&u&&v&&Math.hypot(...u)>.001&&Math.hypot(...v)>.001)
                factor=clamp(Math.hypot(...v)/Math.hypot(...u),.1,10);
            const correction=S.fromEuler(calibration.map(x=>x*Math.PI/180));
            const to=b?.name||'',collision=!!to&&seen.has(to);
            const row={from,to,collision,ratio:factor*gain,frame,correction,manual:!!edit,
                exact:from===to,neutral:!!source&&!!a&&!!b};
            if(to)seen.add(to);
            rows.push(row);
        }
        return rows;
    }
    function transform(key,row){
        const {frame,correction,ratio,to}=row;
        const q=S.multiply(frame,S.multiply(key.rot,inverse(frame)));
        return {...key,name:to,pos:scale(rotate(frame,key.pos),ratio),rot:S.multiply(correction,q)};
    }
    function remap(motion,rows,{partial=false}={}){
        const map=new Map(rows.map(r=>[r.from,r]));
        if(rows.some(r=>r.collision))throw Error('Deux pistes visent le même os. Désactive ou corrige un alias.');
        if(!partial&&rows.some(r=>!r.to))throw Error('Certaines pistes ne correspondent pas au modèle choisi.');
        const bones=[];
        for(const k of motion.bones){
            const row=map.get(k.name);
            if(row?.to)bones.push(transform(k,row));
        }
        if(!bones.length&&motion.bones.length)throw Error('Aucun os associé au modèle.');
        const displays=motion.displays.map(d=>({...d,ik:d.ik.map(k=>({...k,name:map.get(k.name)?.to||k.name}))}));
        const draft={...motion,bones,displays};
        if(motion.stance)draft.stance=motion.stance.map(mark=>({...mark,name:map.get(mark.name)?.to||mark.name}));
        return draft;
    }

    function canTransfer(source,target,motion){
        const a=source?.info?.rig,b=target?.info?.rig,features=motion?.info?.motionFeatures;
        if(!a||!b||!features?.boneNames?.length||features.truncated)return false;
        const rows=mapping([...features.boneNames,...(features.ikNames||[])],a,b);
        const toggles=new Set(features.ikNames);
        const targets=target.info.ikNames&&new Set(target.info.ikNames);
        if(targets&&rows.some(r=>toggles.has(r.from)&&!targets.has(r.to)))return false;
        // No guessed loss of a limb or unsupported facial track when pasting.
        return rows.every(r=>r.to&&r.neutral&&!r.collision)&&
            (features.morphNames||[]).every(name=>target.info.morphNames?.includes(name));
    }
    function compileFor(motion,source,target){
        const rows=mapping([...motion.boneTracks.keys(),...(motion.ikTracks?.keys()||[])],source,target);
        const changed=rows.filter(r=>r.to&&!r.collision&&(!r.exact||Math.abs(r.ratio-1)>.00001||Math.abs(r.frame[3])<.999999));
        if(!changed.length||rows.some(r=>r.collision))return motion;
        const names=new Map(rows.map(r=>[r.from,r.to]));
        const boneTracks=new Map();
        for(const r of rows){
            const track=motion.boneTracks.get(r.from);
            if(!track)continue;
            const k=r.to||r.from;
            boneTracks.set(k,r.to?track.map(v=>transform(v,r)):track);
        }
        const ikTracks=new Map();
        for(const [name,keys] of motion.ikTracks||[]){
            const to=names.get(name)||name;
            ikTracks.set(to,to===name?keys:keys.map(k=>({...k,name:to})));
        }
        return {...motion,boneTracks,ikTracks,retargeted:changed.length,unmapped:rows.filter(r=>!r.to).length};
    }

    const api={profile,describe,mapping,remap,role,canTransfer,transform,compileFor,between,rotate};
    root.PulseRigMap=api;
    if(typeof module!=='undefined')module.exports=api;
})(globalThis);
