/* Explicit offline conversion. Geometry, bones, weights, morphs and display groups stay byte-identical. */
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {createRequire}=require('node:module');
const localRequire=createRequire(path.join(__dirname,'../src/mmd-core.js'));
const root=path.join(__dirname,'..');
function removePhysics(input){
    const bytes=Uint8Array.from(input);
    let position;
    const world={require:localRequire,TextDecoder,TextEncoder,
        PulsePhysicsData:{readPmx(buffer,offset,info){position={offset,info};return null;}}};
    vm.runInNewContext(fs.readFileSync(path.join(root,'src/mmd-core.js'),'utf8'),world);
    world.PulseMMD.parsePmx(bytes.buffer,{full:true});
    if(!position)throw Error('Modèle PMX requis.');
    let at=position.offset;
    const view=new DataView(bytes.buffer);
    const need=n=>{if(!Number.isSafeInteger(n)||n<0||at+n>bytes.length)throw Error('Groupe d’affichage tronqué.');};
    const number=()=>{need(4);const n=view.getInt32(at,true);at+=4;return n;};
    const string=()=>{const n=number();need(n);at+=n;};
    const groups=number();if(groups<0||groups>10000)throw Error('Trop de groupes.');
    for(let i=0;i<groups;i++){
        string();string();need(1);at++;
        const entries=number();if(entries<0||entries>100000)throw Error('Trop d’entrées.');
        for(let j=0;j<entries;j++){
            need(1);const kind=bytes[at++];if(kind>1)throw Error('Groupe invalide.');
            const size=kind?position.info.morphSize:position.info.boneSize;need(size);at+=size;
        }
    }
    const converted=Buffer.concat([Buffer.from(bytes.subarray(0,at)),Buffer.alloc(position.info.version>2.05?12:8)]);
    const checked=localRequire('./mmd-core.js').parsePmx(converted.buffer.slice(converted.byteOffset,converted.byteOffset+converted.byteLength),{full:true});
    return {bytes:converted,preservedBytes:at,vertices:checked.vertexCount};
}
if(require.main===module){
    const [, ,input,output]=process.argv;
    if(!input||!output)throw Error('Usage: node tools/remove_mmd_physics.cjs ORIGINAL.pmx COPIE.pmx');
    const result=removePhysics(fs.readFileSync(input));
    fs.writeFileSync(output,result.bytes,{flag:'wx'});
    console.log(JSON.stringify({preservedBytes:result.preservedBytes,vertices:result.vertices,output}));
}
module.exports={removePhysics};
