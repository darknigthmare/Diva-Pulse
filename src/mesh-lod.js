/* Conservative indexed LOD for dense PMX/PMD surfaces. Reuse the original
 * position, normal, UV, skin and morph buffers. Collapse only rigid neighbours. */
(function(root){
    'use strict';
    function topology(m){
        const {positions:p,normals:n,uv,joints,weightTypes,edgeScales,vertexCount:N}=m;
        const fixed=new Uint8Array(N);
        let low=Infinity,high=-Infinity;
        for(let i=0;i<N;i++){
            // BDEF1 rings only. Any potentially non-rigid influence is a boundary.
            if(weightTypes?.[i])fixed[i]=1;
            low=Math.min(low,p[3*i+1]);high=Math.max(high,p[3*i+1]);
        }
        for(const morph of m.morphs||[]){
            if(morph.type===1||morph.type>=3&&morph.type<=7)
                for(const item of morph.items||[])fixed[item.index]=1;
        }
        for(const cloth of m.physics?.cloths||[])
            for(const [a,b] of cloth.runs||[])fixed.fill(1,Math.floor(a/3),Math.ceil(b/3));
        const first=new Int32Array(N).fill(-1),locked=new Uint8Array(N),destination=new Int32Array(N);
        const mark=new Uint32Array(N),frequency=new Uint8Array(N);
        const fan=new Int32Array(64),adjacent=new Int32Array(64);
        const height=high-low;
        let stamp=0;
        function simplify(input,level){
            const next=new Int32Array(input.length),active=new Uint32Array(input.length);
            let count=0;
            for(let i=0;i<input.length;i++){
                const v=input[i];
                if(first[v]<0){
                    active[count++]=v;destination[v]=v;locked[v]=fixed[v];
                }
                next[i]=first[v];first[v]=i;
            }
            function ring(v,list){
                ++stamp;
                let size=0,faces=0;
                for(let i=first[v];i!==-1;i=next[i]){
                    if(++faces>32)return 0;
                    const start=i-i%3;
                    for(let k=1;k<=2;k++){
                        const b=input[start+(i+k)%3];
                        if(b===v||fixed[b]||joints[4*b]!==joints[4*v])return 0;
                        if(mark[b]!==stamp){
                            mark[b]=stamp;frequency[b]=1;list[size++]=b;
                        }else if(++frequency[b]>2)return 0;
                    }
                }
                if(size<4||size!==faces)return 0;
                for(let i=0;i<size;i++)if(frequency[list[i]]!==2)return 0;
                return size;
            }
            // Keep at least a fifth of the projected area of each surviving face.
            function preserves(a,b){
                let deleted=0;
                for(let i=first[a];i!==-1;i=next[i]){
                    const t=i-i%3,u=input[t+(i+1)%3],v=input[t+(i+2)%3];
                    if(b===u||b===v){deleted++;continue}
                    const x=v*3,y=u*3;
                    const dx=p[x]-p[y],dy=p[x+1]-p[y+1],dz=p[x+2]-p[y+2];
                    const ax=p[a*3]-p[y],ay=p[a*3+1]-p[y+1],az=p[a*3+2]-p[y+2];
                    const bx=p[b*3]-p[y],by=p[b*3+1]-p[y+1],bz=p[b*3+2]-p[y+2];
                    const nx=dy*az-dz*ay,ny=dz*ax-dx*az,nz=dx*ay-dy*ax;
                    const old=nx*nx+ny*ny+nz*nz;
                    const dot=nx*(dy*bz-dz*by)+ny*(dz*bx-dx*bz)+nz*(dx*by-dy*bx);
                    if(!(old>1e-18&&dot>.2*old))return false;
                }
                return deleted===2;
            }
            const maxDistance=(height/(level===1?80:47))**2;
            const maxError=height/(level===1?1250:660);
            for(let i=0;i<count;i++){
                const a=active[i];
                if(locked[a])continue;
                const m=ring(a,fan);
                let best=-1,score=maxDistance;
                for(let j=0;j<m;j++){
                    const b=fan[j],x=3*a,y=3*b;
                    if(locked[b]||edgeScales&&edgeScales[a]!==edgeScales[b])continue;
                    const dx=p[x]-p[y],dy=p[x+1]-p[y+1],dz=p[x+2]-p[y+2];
                    const distance=dx*dx+dy*dy+dz*dz;
                    if(distance<=0||distance>=score)continue;
                    if(Math.abs(n[x]*dx+n[x+1]*dy+n[x+2]*dz)>maxError)continue;
                    if(n[x]*n[y]+n[x+1]*n[y+1]+n[x+2]*n[y+2]<.965)continue;
                    if(uv&&(Math.abs(uv[a*2]-uv[b*2])>.06||Math.abs(uv[a*2+1]-uv[b*2+1])>.06))continue;
                    // The intersection of the two links must be exactly the two
                    // opposite vertices. This also rejects open or branched edges.
                    const q=ring(b,adjacent);
                    if(!q)continue;
                    let common=0;
                    for(let k=0;k<m;k++)if(mark[fan[k]]===stamp)common++;
                    if(common!==2||!preserves(a,b))continue;
                    best=b;score=distance;
                }
                if(best<0)continue;
                destination[a]=best;
                locked[a]=1;
                // Two substitutions must never alter the same triangle in a pass.
                for(let j=0;j<m;j++)locked[fan[j]]=1;
            }
            for(let i=0;i<count;i++)first[active[i]]=-1;
            const out=new Uint32Array(input.length);
            let cursor=0;
            for(let i=0;i<input.length;i+=3){
                const a=destination[input[i]],b=destination[input[i+1]],c=destination[input[i+2]];
                if(a===b||b===c||c===a){
                    // Retain original degenerates, which can be intentional strip separators.
                    if(input[i]!==input[i+1]&&input[i+1]!==input[i+2]&&input[i+2]!==input[i])continue;
                }
                out[cursor++]=a;out[cursor++]=b;out[cursor++]=c;
            }
            return cursor===input.length?input:out.slice(0,cursor);
        }
        return {simplify,fixed};
    }
    const pause=()=>root.scheduler?.yield?root.scheduler.yield():new Promise(resolve=>setTimeout(resolve,0));
    async function prepare(m,current=()=>true){
        if(m.indices.length<135000||!m.vertexCount||!m.joints||!m.normals)return [];
        const {simplify}=topology(m);
        const levels=[];
        let last=performance.now();
        for(const mat of m.materials){
            const set=[];
            levels.push(set);
            if(mat.indexCount<3000||mat.diffuse?.[3]<.98)continue;
            let source=m.indices.subarray(mat.indexStart,mat.indexStart+mat.indexCount);
            for(const tier of [1,2]){
                const chunks=[];
                let size=0;
                for(let start=0;start<source.length;start+=36000){
                    if(!current())return [];
                    const part=source.subarray(start,Math.min(start+36000,source.length));
                    let group=simplify(part,tier);
                    if(tier===2&&group.length<.88*part.length)group=simplify(group,tier);
                    chunks.push(group);size+=group.length;
                    if(performance.now()-last>=7){await pause();last=performance.now()}
                }
                if(size>.96*source.length)continue;
                source=new Uint32Array(size);
                let offset=0;
                for(const group of chunks){source.set(group,offset);offset+=group.length}
                set[tier]=source;
            }
        }
        return levels;
    }
    const api={topology,prepare};
    root.PulseMeshLOD=api;
    if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof globalThis==='undefined'?window:globalThis);
