/* Local, bounded DirectX .x reader for MMD scenery and rigid accessories.
 * Parse data objects only. Never resolve a path outside the selected files. */
(function(root){
    'use strict';
    const error=message=>{throw Error('DirectX .x · '+message);};
    const decode=bytes=>{
        try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}
        catch{return new TextDecoder('shift-jis').decode(bytes);}
    };
    function textReader(bytes){
        const text=decode(bytes);
        const part=/[\s;,]+|(?:\/\/|#)[^\n\r]*|\/\*[\s\S]*?\*\/|[{}]|"[^"]*"|[^\s;,"{}]+/y;
        return ()=>{
            while(part.lastIndex<text.length){
                const m=part.exec(text);
                if(!m)error('chaîne ou commentaire non terminé.');
                const t=m[0];
                if(t.length>4096&&!/^(?:\s|#|\/\/|\/\*)/.test(t))error('champ trop long.');
                if(/^[\s;,#]|^\/[/*]/.test(t))continue;
                return t[0]==='"'?t.slice(1,-1):t;
            }
            return null;
        };
    }
    function binaryReader(bytes,precision){
        const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
        let cursor=0,list=0,integers=false;
        function take(n){
            const start=cursor;
            if(start+n>bytes.length)error('bloc binaire tronqué.');
            cursor+=n;return start;
        }
        const u32=()=>d.getUint32(take(4),true);
        return ()=>{
            for(;;){
                if(list){
                    list--;
                    if(integers)return u32();
                    return precision===32?d.getFloat32(take(4),true):d.getFloat64(take(8),true);
                }
                if(cursor===bytes.length)return null;
                const tag=d.getUint16(take(2),true);
                switch(tag){
                    case 1:case 2:{
                        const n=u32();
                        if(n>4096)error('nom binaire trop long.');
                        const start=take(n);
                        return decode(bytes.subarray(start,cursor)).replace(/\0.*$/,'');
                    }
                    case 3:return u32();
                    case 5:take(16);return 'guid';
                    case 6:case 7:
                        list=u32();integers=tag===6;
                        if(list>6000000)error('table binaire trop longue.');
                        continue;
                    case 10:return '{';
                    case 11:return '}';
                    case 0:case 19:case 20:continue;
                    case 31:return 'template';
                    default:
                        if((tag>=12&&tag<=18)||(tag>=40&&tag<=52))return 'declaration';
                        error('jeton binaire inconnu '+tag+'.');
                }
            }
        };
    }

    // Matrices are stored in row-major order for row vectors. Applying them
    // as transposed column transforms makes parent * local the combined map.
    const identity=[1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
    const mul=(a,b)=>a.map((_,i)=>[0,1,2,3].reduce((s,k)=>s+a[4*k+i%4]*b[4*(i>>2)+k],0));
    const delta=(a,b)=>a.map((x,i)=>x-b[i]);
    const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
    function norm(v){
        const d=Math.hypot(...v);
        return d>1e-10?v.map(x=>x/d):[0,1,0];
    }
    function transform(m) {
        const a=m.slice(0,3),b=m.slice(4,7),c=m.slice(8,11);
        const n=[cross(b,c),cross(c,a),cross(a,b)];
        const det=n[0].reduce((s,x,i)=>s+x*a[i],0);
        if(!Number.isFinite(det)||Math.abs(det)<1e-12||Math.abs(m[15]-1)>1e-5||
            [m[3],m[7],m[11]].some(x=>Math.abs(x)>1e-5))error('transformation singulière ou perspective.');
        return {reverse:det<0,point:p=>a.map((x,i)=>{
                    const v=x*p[0]+b[i]*p[1]+c[i]*p[2]+m[i+12];
                    if(!Number.isFinite(v)||Math.abs(v)>1000000)error('géométrie hors limites.');
                    return v;
                }),normal:p=>norm(a.map((_,i)=>(p[0]*n[0][i]+p[1]*n[1][i]+p[2]*n[2][i])/det))};
    }

    function parseX(buffer){
        if(!buffer||buffer.byteLength<16||buffer.byteLength>24*1048576)error('taille hors limites (24 Mio maximum).');
        const bytes=new Uint8Array(buffer),header=decode(bytes.subarray(0,16));
        const match=/^xof 030[23](txt |bin )(0032|0064)$/.exec(header);
        if(!match)error('version ou compression non prise en charge. Exporte en texte ou binaire sans compression.');
        const read=match[1]==='bin '?binaryReader(bytes.subarray(16),Number(match[2])):textReader(bytes.subarray(16));
        let current,tokenCount=0,objects=0,vertices=0,triangles=0,normalCount=0;
        const peek=()=>current===undefined?(current=read()):current;
        function pop(){
            if(++tokenCount>7000000)error('fichier trop complexe.');
            const v=peek();
            if(v===null)error('fin prématurée.');
            current=undefined;return v;
        }
        const expect=t=>{if(pop()!==t)error('délimiteur '+t+' attendu.');};
        function number(){
            const token=pop(),n=Number(token);
            if(token===''||!Number.isFinite(n)||Math.abs(n)>10000000)error('nombre hors limites.');
            return n;
        }
        function count(max,min=0){
            const n=number();
            if(!Number.isInteger(n)||n<min||n>max)error('index ou compteur incohérent (maximum '+max+').');
            return n;
        }
        const vector=(n=3)=>Array.from({length:n},number);
        const block=()=>{
            if(++objects>50000)error('trop d’objets.');
            const name=peek()==='{'?'':String(pop());
            expect('{');return name;
        };
        function skip(){
            block();
            let depth=1;
            while(depth){
                const t=pop();
                if(t==='{')depth++;
                if(t==='}')depth--;
                if(depth>64)error('imbrication trop profonde.');
            }
        }
        const warnings=new Set(),materials=new Map(),plain={
            name:'Neutre',color:[.8,.82,.9,1],power:12,specular:[.2,.2,.2],emission:[0,0,0],texture:''};
        function unknown(tag){
            if(tag==='template'){skip();return;}
            if(tag==='SkinWeights'||tag==='AnimationSet')warnings.add('Skin et animation DirectX ignorés. Objet rigide uniquement.');
            else if(tag!=='Header')warnings.add('Blocs DirectX non reconnus ignorés.');
            skip();
        }
        function material(){
            const name=block(),color=vector(4),power=number(),specular=vector(),emission=vector();
            let texture='';
            while(peek()!=='}'){
                const tag=pop();
                if(String(tag).toLowerCase()==='texturefilename'){
                    block();texture=String(pop()).replace(/\\+/g,'/');expect('}');
                    if(/^\/|^[a-z]+:|[\x00-\x1f]/i.test(texture)){
                        texture=texture.split('/').pop();
                        warnings.add('Chemin de texture absolu réduit au nom du fichier.');
                    }
                }else unknown(tag);
            }
            pop();
            const value={name,color,power,specular,emission,texture};
            if(name)materials.set(name,value);
            return value;
        }
        function materialList(mesh){
            block();
            const n=count(512,1),nf=count(mesh.faces.length);
            if(nf!==1&&nf!==mesh.faces.length)error('matériau manquant sur une face.');
            mesh.slots=Array.from({length:nf},()=>count(n-1));
            mesh.materials=[];
            for(let i=0;i<n;i++){
                if(peek()==='{'){pop();mesh.materials.push(String(pop()));expect('}');}
                else {expect('Material');mesh.materials.push(material());}
            }
            expect('}');
        }
        function mesh(){
            const name=block(),n=count(350000-vertices,3);
            vertices+=n;
            const points=Array.from({length:n},()=>vector());
            const faces=Array.from({length:count(500000-triangles,1)},()=>{
                const corners=count(256,3);
                if((triangles+=corners-2)>500000)error('plus de 500 000 triangles.');
                return Array.from({length:corners},()=>count(n-1));
            });
            const result={name,points,faces,slots:[0],materials:[plain]};
            while(peek()!=='}'){
                const tag=pop();
                if(tag==='MeshMaterialList')materialList(result);
                else if(tag==='MeshTextureCoords'){
                    block();count(n,n);result.uv=Array.from({length:n},()=>vector(2));expect('}');
                }else if(tag==='MeshNormals'){
                    block();
                    const size=count(500000-normalCount,1);normalCount+=size;
                    result.normals=Array.from({length:size},()=>vector());
                    count(faces.length,faces.length);
                    result.faceNormals=faces.map(face=>Array.from({length:count(face.length,face.length)},()=>count(size-1)));
                    expect('}');
                }else unknown(tag);
            }
            pop();return result;
        }
        function frame(depth=0){
            if(depth>32)error('hiérarchie trop profonde.');
            if(depth)block();
            const item={matrix:identity,children:[],meshes:[]};
            while(peek()!==null&&peek()!=='}'){
                const tag=pop();
                if(tag==='Frame')item.children.push(frame(depth+1));
                else if(tag==='FrameTransformMatrix'){block();item.matrix=vector(16);expect('}');}
                else if(tag==='Mesh')item.meshes.push(mesh());
                else if(tag==='Material')material();
                else unknown(tag);
            }
            if(depth)expect('}');
            return item;
        }
        const tree=frame();
        if(peek()!==null||!triangles)error('maillage absent ou objet incomplet.');
        const out=[],groups=new Map();
        function visit(item,parent){
            const matrix=mul(parent,item.matrix),x=transform(matrix);
            for(const m of item.meshes){
                const points=m.points.map(x.point),cache=new Map();
                const slots=m.materials.map(v=>{
                    const mat=typeof v==='string'?materials.get(v):v;
                    if(!mat)error('référence de matériau absente · '+v);
                    if(!groups.has(mat))groups.set(mat,{...mat,indices:[]});
                    if(groups.size>512)error('plus de 512 matériaux.');
                    return groups.get(mat);
                });
                m.faces.forEach((face,i)=>{
                    const target=slots[m.slots[i]??m.slots[0]].indices;
                    const normal=norm(cross(delta(points[face[1]],points[face[0]]),delta(points[face[2]],points[face[0]])));
                    if(x.reverse)for(let k=0;k<3;k++)normal[k]*=-1;
                    const corners=face.map((index,j)=>{
                        const ni=m.faceNormals?.[i][j],key=index+':'+(ni??-i-1);
                        if(cache.has(key))return cache.get(key);
                        if(out.length>=350000)error('plus de 350 000 sommets après séparation des normales.');
                        cache.set(key,out.length);
                        out.push({p:points[index],n:ni===undefined?normal:x.normal(m.normals[ni]),uv:m.uv?.[index]||[0,0]});
                        return out.length-1;
                    });
                    if(corners.length>4)warnings.add('Polygones triangulés en éventail. Vérifie les faces concaves.');
                    for(let j=2;j<corners.length;j++){
                        target.push(corners[0],corners[x.reverse?j:j-1],corners[x.reverse?j-1:j]);
                    }
                });
            }
            for(const child of item.children)visit(child,matrix);
        }
        visit(tree,identity);
        return {vertices:out,materials:[...groups.values()].filter(g=>g.indices.length),triangles,warnings:[...warnings]};
    }

    // A one-bone PMX keeps the same material/texture, import, rendering,
    // disposal and archive paths as native models. Coordinates are still LH.
    function rigidPmx(mesh,name){
        const enc=new TextEncoder(),textures=[...new Set(mesh.materials.map(m=>m.texture).filter(Boolean))];
        let size=1024+mesh.vertices.length*38+mesh.triangles*12;
        for(const m of mesh.materials)size+=160+enc.encode(m.name).length;
        for(const t of textures)size+=4+enc.encode(t).length;
        name=String(name).slice(0,100);
        const bytes=new Uint8Array(size),d=new DataView(bytes.buffer);
        let o=0;
        const b=x=>{bytes[o++]=x;},u16=x=>{d.setUint16(o,x,true);o+=2;};
        const i=x=>{d.setInt32(o,x,true);o+=4;},f=x=>{d.setFloat32(o,x,true);o+=4;};
        const str=s=>{const v=enc.encode(s);i(v.length);bytes.set(v,o);o+=v.length;};
        bytes.set([80,77,88,32]);o=4;f(2);
        [8,1,0,4,2,2,1,1,1].forEach(b);str(name);str('');str('DirectX · Diva Pulse');str('');
        i(mesh.vertices.length);
        for(const v of mesh.vertices){v.p.forEach(f);v.n.forEach(f);v.uv.forEach(f);b(0);b(0);f(1);}
        i(3*mesh.triangles);
        for(const m of mesh.materials)m.indices.forEach(i);
        i(textures.length);textures.forEach(str);
        i(mesh.materials.length);
        for(const m of mesh.materials){
            str(m.name||'Surface');str('');m.color.forEach(f);m.specular.forEach(f);f(m.power);
            m.emission.forEach((x,j)=>f(Math.min(1,x+m.color[j]*.35)));b(15);
            [0,0,0,1,0].forEach(f);u16(textures.indexOf(m.texture));u16(-1);b(0);b(1);b(0);
            str('');i(m.indices.length);
        }
        i(1);str('Centre');str('Root');[0,0,0].forEach(f);b(-1);i(0);u16(30);
        [0,1,0].forEach(f);i(0);i(0);i(0);i(0);
        return bytes.buffer.slice(0,o);
    }
    const api={parseX,rigidPmx};
    root.PulseDirectX=api;
    if(typeof module!=='undefined')module.exports=api;
})(globalThis);
