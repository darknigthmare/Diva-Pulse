/* VMD editor transactions. All indexes are in 30 Hz source frames. No
 * operation changes a song, chart, timer, replay or stored source file. */
(function(root){
    'use strict';
    const Codec=root.PulseMotionCodec||(typeof require==='function'&&require('./motion-codec.js'));
    const Rig=root.PulseRigMap||(typeof require==='function'&&require('./rig-map.js'));
    const M=root.PulseMMD||(typeof require==='function'&&require('./mmd-core.js'));
    const channels=['bones','morphs','cameras','lights','shadows','displays'];
    const named=kind=>kind==='bones'||kind==='morphs';
    const scenic=kind=>['cameras','lights','shadows'].includes(kind);
    const validFrame=n=>Number.isSafeInteger(n)&&n>=0&&n<=7200*30;
    function id(kind,k){return named(kind)?k.name+'\0'+k.frame:k.frame;}
    function empty(model='Diva Pulse'){
        return {model,bones:[],morphs:[],cameras:[],lights:[],shadows:[],displays:[]};
    }
    function initial(kind,name,frame){
        switch(kind){
            case 'bones':return {name,frame,pos:[0,0,0],rot:[0,0,0,1]};
            case 'morphs':return {name,frame,weight:0};
            case 'cameras':return {frame,distance:-35,pos:[0,8,0],rot:[0,0,0],fov:40,perspective:true};
            case 'lights':return {frame,color:[1,1,1],direction:[-.3,-.7,-.6]};
            case 'shadows':return {frame,mode:1,distance:.005};
            case 'displays':return {frame,visible:true,ik:[]};
            default:throw Error('Piste VMD inconnue.');
        }
    }
    function validateKey(kind,k){
        if(!validFrame(k.frame))throw Error('Image hors limites, entre 0 et 216 000.');
        if(named(kind)&&!k.name?.trim())throw Error('Choisis un nom de piste.');
        for(const v of ['pos','rot','direction','color']){
            if(k[v]&&(!Array.isArray(k[v])||k[v].length!==(v==='rot'&&kind==='bones'?4:3)||
                 !k[v].every(n=>Number.isFinite(n)&&Math.abs(n)<100000)))throw Error('Transformation non valide.');
        }
        if(k.weight!==undefined&&(k.weight<0||k.weight>1))throw Error('Le poids doit être compris entre 0 et 1.');
        if(k.fov!==undefined&&(k.fov<1||k.fov>179))throw Error('Angle caméra entre 1° et 179°.');
        if(k.color?.some(n=>n<0||n>1))throw Error('Couleur hors limites.');
        Codec.writeVmd({[kind]:[k]});
    }
    function sorted(rows){
        return rows.slice().sort((a,b)=>a.frame-b.frame);
    }
    function track(motion,kind,name){
        if(!channels.includes(kind))throw Error('Piste inconnue.');
        return sorted(named(kind)?motion[kind].filter(k=>k.name===name):motion[kind]);
    }
    function at(motion,kind,name,frame,sampler){
        const list=track(motion,kind,name),key=list.find(k=>k.frame===frame);
        if(key)return structuredClone(key);
        const base=initial(kind,name,frame);
        if(!list.length)return base;
        let sample;
        if(kind==='bones'||kind==='cameras'||kind==='morphs'){
            const mode={bones:'bone',cameras:'camera',morphs:'morph'}[kind];
            sample=sampler._mmdSample(list,frame,mode);
        }else sample=M.keyAt(list,frame,kind==='lights'||kind==='shadows')||list[0];
        return {...base,...structuredClone(sample),frame};
    }
    function change(state,kind,key,oldId=null){
        if(!channels.includes(kind))throw Error('Piste inconnue.');
        const group=state[kind],value=key?structuredClone(key):null;
        if(value)validateKey(kind,value);
        const prev=group.filter(k=>id(kind,k)===oldId);
        if(oldId!==null&&prev.length!==1)throw Error('La clé source manque ou est ambiguë.');
        const kept=group.filter(k=>id(kind,k)!==oldId);
        if(value){
            if(kept.some(k=>id(kind,k)===id(kind,value)))throw Error('Une clé occupe déjà cet instant.');
            kept.push(value);
        }
        if(kept.length>(named(kind)?250000:100000))throw Error('Piste trop longue.');
        return {...state,[kind]:kept};
    }
    function split(state){
        const actor=empty(state.model),scene=empty('カメラ・照明');
        for(const kind of channels)(scenic(kind)?scene:actor)[kind]=sorted(state[kind]);
        return {actor,scene};
    }
    function names(state,kind){return [...new Set(state[kind].map(k=>k.name))];}
    function detectContacts(motion,window=4){
        const result=[];
        for(const name of names(motion,'bones').filter(n=>Rig.role(n)?.endsWith('footIK'))){
            const keys=track(motion,'bones',name);
            const ground=keys.reduce((a,k)=>Math.min(a,k.pos[1]),Infinity);
            let start=null;
            for(let i=1;i<=keys.length;i++){
                const a=keys[i-1],b=keys[i],dt=b?b.frame-a.frame:0;
                const planted=b&&dt>0&&Math.max(a.pos[1],b.pos[1])-ground<=.12&&
                    Math.hypot(a.pos[0]-b.pos[0],a.pos[2]-b.pos[2])/dt<.045;
                if(planted&&start===null)start=a.frame;
                if(!planted&&start!==null){
                    if(a.frame-start>=window)result.push({name,from:start,to:a.frame});
                    start=null;
                }
            }
        }
        return result.sort((a,b)=>a.from-b.from);
    }
    function lockContact(state,{name,from,to},sampler,pelvis=true){
        const list=track(state,'bones',name);
        if(!validFrame(from)||!validFrame(to)||to<=from||!list.length||!Rig.role(name)?.endsWith('footIK'))
            throw Error('Indique une piste IK du pied et deux images croissantes.');
        const anchor=at(state,'bones',name,from,sampler);
        const keys=state.bones.filter(k=>k.name!==name||k.frame<from||k.frame>to);
        const affected=list.filter(k=>k.frame>=from&&k.frame<=to);
        const first=affected[0],last=affected.at(-1);
        if(first?.frame!==from)affected.unshift(anchor);
        if(last?.frame!==to)affected.push(at(state,'bones',name,to,sampler));
        for(const k of affected)keys.push({...k,pos:anchor.pos.slice()});
        // Keep the planted ankle within reach. Limit the pelvis lift to avoid
        // displacing the other leg or accumulating a correction on reapply.
        if(pelvis){
            const center=names(state,'bones').find(n=>Rig.role(n)==='center');
            for(let i=0;i<keys.length;i++){
                const k=keys[i];
                if(k.name!==center||k.frame<from||k.frame>to)continue;
                const foot=sampler._mmdSample(list,k.frame,'bone');
                const dy=Math.max(-.35,Math.min(.35,anchor.pos[1]-foot.pos[1]));
                keys[i]={...k,pos:[k.pos[0],k.pos[1]+dy,k.pos[2]]};
            }
        }
        return {...state,bones:keys};
    }

    function rootMotion(state,mode,sampler){
        if(!['stationary','loop'].includes(mode))throw Error('Mode de déplacement inconnu.');
        const list=names(state,'bones'),moving=n=>{
            const keys=track(state,'bones',n);
            return keys.length>1&&keys.some(k=>[0,2].some(i=>Math.abs(k.pos[i]-keys[0].pos[i])>.0001));
        };
        const rootName=['root','center','groove'].map(r=>list.find(n=>Rig.role(n)===r&&moving(n))).find(Boolean);
        if(!rootName)throw Error('Aucun déplacement horizontal de la racine.');
        const keys=track(state,'bones',rootName),a=keys[0],b=keys.at(-1);
        const root=Rig.role(rootName)==='root';
        const applies=key=>key.name===rootName||(!root&&/\.(footIK|toeIK)$/.test(Rig.role(key.name)||''));
        const bones=state.bones.map(k=>{
            if(!applies(k))return k;
            const f=Math.max(0,Math.min(1,(k.frame-a.frame)/(b.frame-a.frame)));
            const sample=mode==='stationary'?sampler._mmdSample(keys,k.frame,'bone'):b;
            const pos=k.pos.map((v,i)=>i===1?v:v-(sample.pos[i]-a.pos[i])*(mode==='loop'?f:1));
            if(k.name===rootName&&mode==='loop'&&k.frame===b.frame)return {...k,pos:a.pos.slice(),rot:a.rot.slice()};
            return {...k,pos};
        });
        return {...state,bones};
    }

    // Split the incoming Bézier at the first new frame so the lead-in keeps
    // its original timing, up to VMD's 7-bit control point quantization.
    function prefixCurve(bytes,fraction){
        const [x,y,u,v]=bytes.map(a=>a/127);
        if(fraction>=1||fraction<=0)return bytes;
        const split=(a,b,t)=>{
            const r=t*a,s=a+t*(b-a),q=b+t*(1-b);
            const second=r+t*(s-r);
            return [r,second,second+t*(s+t*(q-s)-second)];
        };
        let lo=0,hi=1;
        for(let i=0;i<36;i++){
            const mid=(lo+hi)/2;
            if(split(x,u,mid)[2]<fraction)lo=mid;else hi=mid;
        }
        const ax=split(x,u,hi),ay=split(y,v,hi);
        const byte=(p,i)=>Math.max(0,Math.min(127,Math.round(p[i]*127/(p[2]||1))));
        return [byte(ax,0),byte(ay,0),byte(ax,1),byte(ay,1)];
    }
    function closePose(state,frames,sampler){
        const tracks=M.compileMotions([state]);
        const end=[tracks.displayTracks,...tracks.boneTracks.values(),...tracks.morphTracks.values()]
            .reduce((n,keys)=>Math.max(n,keys.at(-1)?.frame||0),0);
        if(!Number.isInteger(frames)||frames<2||frames>60||frames>=end)
            throw Error('Raccord de 2 à 60 images, plus court que la danse.');
        const start=end-frames,out={...state};
        const blend=(a,b,t)=>a+(b-a)*t;
        for(const [kind,map] of [['bones',tracks.boneTracks],['morphs',tracks.morphTracks]]){
            if(!map.size)continue;
            const list=[];
            for(const [name,keys] of map){
                const first=keys[0];
                if(keys.length===1){list.push(first);continue;}
                let last,after;
                for(const k of keys){
                    if(k.frame<start){list.push(k);last=k;}
                    else if(!after)after=k;
                }
                if(list.length+frames+1>250000)throw Error('Raccord trop dense. Réduis le nombre d’images.');
                for(let frame=start;frame<=end;frame++){
                    const u=(frame-start)/frames,t=u*u*(3-2*u);
                    if(kind==='morphs'){
                        const k=sampler._mmdSample(keys,frame,'morph');
                        list.push({name,frame,weight:blend(k.weight,first.weight,t)});
                        continue;
                    }
                    const pose=sampler._mmdSample(keys,frame,'bone');
                    const k={name,frame,pos:pose.pos.map((v,i)=>blend(v,first.pos[i],t)),
                        rot:root.PulseStage.math.slerp(pose.rot,first.rot,t)};
                    if(frame===start&&after?.interp&&last){
                        const f=(frame-last.frame)/(after.frame-last.frame);
                        k.interp=Codec.boneBytes([0,1,2,3].map(i=>prefixCurve(Codec.curve(after,i),f)));
                    }
                    list.push(k);
                }
            }
            out[kind]=list;
        }
        return out;
    }

    class Session {
        constructor(motion){
            this.base=motion;this.current=motion;
            this.undo=[];this.redo=[];
        }
        get dirty(){return this.current!==this.base;}
        get changes(){
            const changed=channels.filter(k=>this.current[k]!==this.base[k]);
            return {actor:changed.some(k=>!scenic(k))||this.current.stance!==this.base.stance,
                scene:changed.some(scenic)};
        }
        apply(next){
            if(next===this.current)return;
            const total=channels.reduce((sum,k)=>sum+next[k].length,0);
            if(total>500000||next.bones.length>250000)throw Error('Trop de clés dans le studio.');
            const limit=Math.min(60,Math.max(1,Math.floor(600000/(total||1))));
            this.undo.push(this.current);this.undo=this.undo.slice(-limit);
            this.current=next;this.redo=[];
        }
        set(kind,key,old=null){this.apply(change(this.current,kind,key,old? id(kind,old):null));}
        back(){if(this.undo.length){this.redo.push(this.current);this.current=this.undo.pop();}}
        forward(){if(this.redo.length){this.undo.push(this.current);this.current=this.redo.pop();}}
    }
    const api={Session,channels,empty,initial,at,track,split,names,change,detectContacts,lockContact,rootMotion,prefixCurve,closePose};
    root.PulseMotionEdit=api;
    if(typeof module!=='undefined')module.exports=api;
})(globalThis);
