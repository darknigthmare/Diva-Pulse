/* VMD 2.0 writer. The internal axes are right-handed, as in PulseMMD.parseVmd.
 * Keep raw interpolation bytes when the curve hasn't been edited. */
(function(root){
    'use strict';
    let reverse;
    function sjis(text) {
        const bytes=[];
        for (const char of String(text)) {
            const c=char.codePointAt(0);
            if(c>0&&c<128){bytes.push(c);continue;}
            if(!reverse){
                const dec=new TextDecoder('shift-jis'),buf=new Uint8Array(2);
                reverse=new Map();
                const save=data=>{
                    const key=dec.decode(data);
                    if(!key.includes('\uFFFD')&&!reverse.has(key))reverse.set(key,Array.from(data));
                };
                for(let a=128;a<256;a++){
                    buf[0]=a;
                    save(buf.subarray(0,1));
                    if((a>=129&&a<=159)||(a>=224&&a<=252)){
                        for(let b=64;b<=252;b++){buf[1]=b;save(buf);}
                    }
                }
            }
            const pair=reverse.get(char);
            if(!pair||!c)throw Error('Nom incompatible avec le codage japonais VMD · '+text);
            bytes.push(...pair);
        }
        return bytes;
    }

    // MMD stores four overlapping copies of the 16 interpolation control bytes.
    function boneBytes(curves) {
        const bytes=new Uint8Array(64);
        for(let i=0;i<4;i++)for(let j=0;j<4;j++)bytes[4*j+i]=curves[i][j];
        for(let row=1;row<4;row++)bytes.set(bytes.slice(row,16),16*row);
        return bytes;
    }
    // VMD camera channels use x0,x1,y0,y1. PMM uses x0,y0,x1,y1.
    const cameraBytes=curves=>new Uint8Array(curves.flatMap(([x0,y0,x1,y1])=>[x0,x1,y0,y1]));
    const linear=[20,20,107,107];
    const boneDefault=boneBytes(Array(4).fill(linear)),cameraDefault=cameraBytes(Array(6).fill(linear));
    function curve(key,channel,camera=false) {
        if(channel<0||channel>=(camera?6:4)||!Number.isInteger(channel))throw Error('Canal de courbe inconnu.');
        const bytes=key.interp;
        if(!bytes?.length)return linear.slice();
        return Array.from({length:4},(_,j)=>bytes[camera?4*channel+[0,2,1,3][j]:channel+4*j]);
    }
    // Restrict an incoming cubic to a time window. Solve for the two
    // parameters, then use endpoint derivatives to reconstruct its handles.
    function curveSection(bytes,from,to){
        if(from===0&&to===1)return bytes;
        if(from<0||to>1||!(to>from))throw Error('Fenêtre de courbe invalide.');
        const [x,y,u,v]=bytes.map(n=>Math.max(0,Math.min(1,n/127)));
        if(x===y&&u===v)return linear.slice();
        const point=(a,b,t)=>3*t*(1-t)*((1-t)*a+t*b)+t*t*t;
        const tangent=(a,b,t)=>a*(1-t)**2+2*(b-a)*t*(1-t)+(1-b)*t*t;
        function solve(k){
            if(k===0||k===1)return k;
            let lo=0,hi=1;
            for(let i=0;i<36;i++){
                const mid=(lo+hi)/2;
                if(point(x,u,mid)<k)lo=mid;else hi=mid;
            }
            return hi;
        }
        const start=solve(from),end=solve(to);
        const byte=n=>Math.max(0,Math.min(127,Math.round(127*n)));
        function handles(a,b){
            const range=point(a,b,end)-point(a,b,start);
            if(range<1e-12)return [20,107];
            const scale=(end-start)/range;
            return [byte(scale*tangent(a,b,start)),byte(1-scale*tangent(a,b,end))];
        }
        const ax=handles(x,u),ay=handles(y,v);
        return [ax[0],ay[0],ax[1],ay[1]];
    }
    function setCurve(key,channel,values,camera=false) {
        curve(key,channel,camera);
        if(values.length!==4||!values.every(x=>Number.isInteger(x)&&x>=0&&x<=127))throw Error('Courbe VMD hors des limites 0–127.');
        const all=Array.from({length:camera?6:4},(_,i)=>i===channel?Array.from(values):curve(key,i,camera));
        key.interp=camera?cameraBytes(all):boneBytes(all);
    }

    function writeVmd(motion) {
        const {bones=[],morphs=[],cameras=[],lights=[],shadows=[],displays=[]}=motion;
        let size=50,ikCount=0;
        for(const [keys,stride,max] of [[bones,111,250000],[morphs,23,250000],[cameras,61,100000],
                                        [lights,28,100000],[shadows,9,100000],[displays,9,100000]]){
            if(!Array.isArray(keys)||keys.length>max)throw Error('Trop de clés pour le VMD.');
            size+=4+stride*keys.length;
        }
        for(const key of displays){
            const ik=key.ik||[];
            if(!Array.isArray(ik)||ik.length>4096||(ikCount+=ik.length)>250000)throw Error('Trop de commandes IK.');
        }
        const buffer=new ArrayBuffer(size+21*ikCount),bytes=new Uint8Array(buffer),view=new DataView(buffer);
        let cursor=0;
        const names=new Map();
        function name(s,width){
            if(typeof s!=='string'||!s.trim()||s.length>width)throw Error('Nom VMD absent ou trop long · '+s);
            if(!names.has(s))names.set(s,sjis(s));
            const val=names.get(s);
            if(val.length>width)throw Error('Nom VMD limité à '+width+' octets japonais · '+s);
            bytes.set(val,cursor);cursor+=width;
        }
        function u32(n){
            if(!Number.isInteger(n)||n<0||n>0xffffffff)throw Error('Index ou image VMD hors limites.');
            view.setUint32(cursor,n,true);cursor+=4;
        }
        function f(n){
            if(!Number.isFinite(n)||!Number.isFinite(Math.fround(n)))throw Error('Nombre VMD invalide.');
            view.setFloat32(cursor,n,true);cursor+=4;
        }
        function xyz(v){f(v[0]);f(v[1]);f(-v[2]);}
        function euler(v){f(-v[0]);f(-v[1]);f(v[2]);}
        function interpolation(k,def){
            const interp=k.interp||def;
            if(interp.length!==def.length||!interp.every(n=>Number.isInteger(n)&&n>=0&&n<=255))
                throw Error('Longueur ou valeur de courbe VMD incorrecte.');
            bytes.set(interp,cursor);cursor+=interp.length;
        }
        name('Vocaloid Motion Data 0002',30);
        name(motion.model||((cameras.length||lights.length)&&!bones.length?'カメラ・照明':'Diva Pulse'),20);
        u32(bones.length);
        for(const k of bones){
            if(Math.hypot(...k.rot)<1e-8)throw Error('Quaternion nul.');
            name(k.name,15);u32(k.frame);xyz(k.pos);euler(k.rot);f(k.rot[3]);interpolation(k,boneDefault);
        }
        u32(morphs.length);
        for(const k of morphs){name(k.name,15);u32(k.frame);f(k.weight);}
        u32(cameras.length);
        for(const k of cameras){
            u32(k.frame);f(k.distance);xyz(k.pos);euler(k.rot);interpolation(k,cameraDefault);
            u32(Math.round(k.fov));bytes[cursor++]=+(k.perspective===false);
        }
        u32(lights.length);
        for(const k of lights){u32(k.frame);for(let i=0;i<3;i++)f(k.color[i]);xyz(k.direction);}
        u32(shadows.length);
        for(const k of shadows){
            if(![0,1,2].includes(k.mode))throw Error('Type d’ombre VMD inconnu.');
            u32(k.frame);bytes[cursor++]=k.mode;f(k.distance);
        }
        u32(displays.length);
        for(const k of displays){
            u32(k.frame);bytes[cursor++]=+(k.visible!==false);u32(k.ik?.length||0);
            for(const it of k.ik||[]){name(it.name,20);bytes[cursor++]=+(it.enabled!==false);}
        }
        if(cursor!==bytes.length)throw Error('Taille de la motion VMD incohérente.');
        return buffer;
    }

    const api={sjis,boneBytes,cameraBytes,curve,curveSection,setCurve,writeVmd};
    root.PulseMotionCodec=api;
    if(typeof module!=='undefined')module.exports=api;
})(globalThis);
