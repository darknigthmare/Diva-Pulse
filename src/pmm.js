/* Read MikuMikuDance projects locally. See docs/PROJETS_MMD.md for the
 * layout references, discarded editor state and the conversion to VMD. */
(function(root){
    'use strict';
    const Codec=root.PulseMotionCodec||(typeof require==='function'&&require('./motion-codec.js'));
    function parseProject(buffer,{skeleton}={}){
        if(!buffer?.byteLength||buffer.byteLength>48*1048576)throw Error('PMM vide ou trop grand (48 Mio maximum).');
        const view=new DataView(buffer),bytes=new Uint8Array(buffer),decoder=new TextDecoder('shift-jis');
        let cursor=0,budget=250000,ikBudget=250000,maxFrame=0;
        const warnings=new Set();
        function take(n){
            const start=cursor;
            if(n<0||!Number.isSafeInteger(n)||start+n>bytes.length)throw Error('PMM tronqué · octet '+start);
            cursor+=n;
            return start;
        }
        const u8=()=>bytes[take(1)],i32=()=>view.getInt32(take(4),true);
        function f(){
            const n=view.getFloat32(take(4),true);
            if(!Number.isFinite(n)||Math.abs(n)>1e8)throw Error('PMM · coordonnée invalide.');
            return n;
        }
        const vec=()=>[f(),f(),f()],xyz=()=>[f(),f(),-f()],angles=()=>[-f(),-f(),f()];
        function str(n=u8()){
            const offset=take(n);
            return decoder.decode(bytes.subarray(offset,cursor)).split('\0',1)[0].trim();
        }
        const file=()=>str(256).replace(/\\/g,'/').split('/').pop();
        function count(max,kind,value=i32()){
            if(value<0||value>max)throw Error('PMM · nombre de '+kind+' invalide, limite '+max+'.');
            return value;
        }
        const version=Number(/^Polygon Movie maker 000([12])$/.exec(str(30))?.[1]);
        if(!version)throw Error('Entête PMM inconnue. Utilise un projet PMM 1 ou 2.');
        const v2=version===2,width=i32(),height=i32();
        take(4);
        const fov=f();
        take(v2?8:7); // visible panels and selected model
        const nModels=count(4,'modèles',u8());
        if(!v2)take(nModels*20);

        // Bone and morph tracks share a key table. The first records are the
        // tracks themselves. Later records can be in arbitrary file order.
        function keys(read,names=null,max=100000) {
            const initial=names?names.length:1;
            const result=[],previous=[],owner=[];
            function readOne(indexed) {
                if(--budget<0)throw Error('PMM limité à 250 000 clés.');
                if(indexed)i32();
                const frame=count(30*86400,'trames'),prev=i32(),next=i32();
                if(prev<0||next<0)throw Error('Lien de clé PMM négatif.');
                maxFrame=Math.max(maxFrame,frame);
                previous.push(prev);
                owner.push(indexed?-1:result.length);
                result.push({frame,...read()});
            }
            for(let i=0;i<initial;i++)readOne(false);
            const extra=count(Math.min(max-initial,budget),'clés');
            for(let i=0;i<extra;i++)readOne(true);
            if(names)for(let i=0;i<result.length;i++){
                let j=i;
                const path=[];
                while(owner[j]===-1){
                    owner[j]=-2;path.push(j);j=previous[j];
                }
                if(!(owner[j]>=0))throw Error('Chaîne de clés PMM absente ou cyclique.');
                for(const k of path)owner[k]=owner[j];
                result[i].name=names[owner[j]];
            }
            return result;
        }
        function model(){
            const index=u8(),name=v2?str():str(20),nameEn=v2?str():'',path=file();
            let boneNames,morphNames,ikIndices,outsideCount=0;
            if(v2){
                u8(); // fixed UI tracks
                boneNames=Array.from({length:count(4096,'os')},()=>str());
                morphNames=Array.from({length:count(10000,'morphs')},()=>str());
                ikIndices=Array.from({length:count(4096,'commandes IK')},()=>i32());
                outsideCount=count(4096,'parents externes');
                take(4*outsideCount);
                if(outsideCount)warnings.add('Les liens entre deux squelettes sont ignorés.');
            }else{
                const source=skeleton?.(path);
                if(!source)throw Error('PMM 1 · joins le modèle PMD qui définit les pistes de '+(path||name)+'.');
                boneNames=source.bones.map(b=>b.name);
                morphNames=source.pmmMorphNames||source.morphs.map(m=>m.name);
                ikIndices=source.bones.flatMap((b,i)=>b.ik?[i]:[]);
            }
            const order=u8(),visible=!!u8();
            take(20);take(u8());take(8);
            const bones=keys(()=>{
                const curves=Array.from({length:4},()=>[u8(),u8(),u8(),u8()]);
                const pos=xyz(),rot=[...angles(),f()];
                if(Math.hypot(...rot)<1e-8)throw Error('Rotation PMM nulle.');
                u8();
                if(v2&&u8())warnings.add('Désactivation de la physique par clé non reprise.');
                return {pos,rot,interp:Codec.boneBytes(curves)};
            },boneNames,250000);
            const morphs=keys(()=>{
                const weight=f();u8();
                return {weight};
            },morphNames,250000);
            const displays=keys(()=>{
                const visible=!!u8();
                if((ikBudget-=ikIndices.length)<0)throw Error('PMM · trop de commandes IK.');
                const ik=ikIndices.map(i=>({name:boneNames[i],enabled:!!u8()}));
                if(ik.some(k=>!k.name))throw Error('PMM · commande IK sans os correspondant.');
                take(8*outsideCount+1);
                return {visible,ik};
            });
            take((v2?31:34)*boneNames.length+4*morphNames.length+ikIndices.length+outsideCount*16);
            if(v2)take(7);
            return {index,name,nameEn,path,order,visible,boneNames,bones,morphs,displays};
        }
        const models=Array.from({length:nModels},model);
        if(new Set(models.map(m=>m.index)).size!==nModels)throw Error('Identifiant de modèle PMM répété.');
        const cameras=keys(()=>{
            const distance=f(),pos=xyz(),rot=angles();
            if(v2){
                const parent=i32();i32();
                if(parent>=0)warnings.add('Caméra attachée à un modèle · seule sa trajectoire locale est reprise.');
            }
            const interp=Codec.cameraBytes(Array.from({length:6},()=>[u8(),u8(),u8(),u8()]));
            const perspective=!u8(),fov=i32();
            u8();
            return {distance,pos,rot,interp,perspective,fov};
        });
        take(37);
        const lights=keys(()=>{
            const color=vec(),direction=xyz();u8();
            return {color,direction};
        });
        take(24+5);
        const nAccessories=count(16,'accessoires',u8());
        take(100*nAccessories);
        const accessories=Array.from({length:nAccessories},()=>{
            const index=u8(),name=str(100),path=file(),order=u8();
            const animation=keys(()=>{
                const alpha=u8(),parent=i32(),bone=i32(),pos=xyz(),rot=angles(),scale=f(),shadow=!!u8();
                u8();
                return {visible:!!(alpha&1),opacity:Math.max(0,1-(alpha>>1)/100),parent,bone,pos,rot,scale,shadow};
            },null,10000).sort((a,b)=>a.frame-b.frame);
            take(v2?39:38);
            return {index,name,path,order,animation};
        });
        take(16);
        const cameraMode=u8(),loop=!!u8(),beginEnabled=!!u8(),endEnabled=!!u8(),begin=i32(),end=i32();
        const audioEnabled=!!u8(),audio=file();
        // Never keep an absolute path, nor attempt to load a referenced file.
        take(12);const video=file();take(4+12);const background=file();take(1+3+16);
        if(audioEnabled||video||background)warnings.add('Audio et fonds externes exclus. Le morceau sélectionné reste la référence.');
        let physics=0,gravity=[],shadows=[];
        if(v2){
            u8();physics=u8();take(21);
            gravity=keys(()=>{
                const noise=!!u8(),amplitude=i32(),acceleration=f(),direction=xyz();u8();
                return {noise,amplitude,acceleration,direction};
            });
            if(gravity.length>1)warnings.add('Gravité animée non reprise.');
            take(5);
            shadows=keys(()=>{
                const mode=u8(),distance=f();u8();
                if(mode>2)throw Error('Mode d’ombre PMM invalide.');
                return {mode,distance};
            });
            take(12+1+8+64+3+4);
            if(cursor<bytes.length&&u8())take(5*nModels);
        }
        if(cursor<bytes.length)warnings.add('Données supplémentaires de l’éditeur ignorées.');
        return {version,width,height,fov,models,cameras,lights,shadows,gravity,physics,accessories,
            maxFrame,cameraMode,loop,begin:beginEnabled?begin:0,end:endEnabled?end:maxFrame,
            audio:audioEnabled?audio:'',warnings:[...warnings]};
    }
    const api={parseProject};
    root.PulsePMM=api;
    if(typeof module!=='undefined')module.exports=api;
})(globalThis);
