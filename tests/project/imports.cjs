/* Local archive handling, image header bounds and shared morph paths. */
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const S=require('../../src/mmd-surface.js');
const M=require('../../src/mmd-core.js');
const K=require('../../src/mmd-compat.js');
const P=require('../../src/mmd-package.js');
const R=require('../../src/scene-resources.js');
const {zip}=require('../v21-fixtures.cjs');
const file=bytes=>new File([bytes],'mes modèles.zip');

function unicodeZip(local,path,flags=0,invalid=false){
    const original=Buffer.from(local),utf8=Buffer.from(path);
    const data=zip([{name:original,data:'content'}],{flags});
    const end=Buffer.from(data.subarray(-22)),central=end.readUInt32LE(16);
    const prefix=Buffer.from(data.subarray(0,data.length-22));
    const extra=Buffer.alloc(9+utf8.length);
    extra.writeUInt16LE(0x7075);extra.writeUInt16LE(5+utf8.length,2);
    extra[4]=1;extra.writeUInt32LE(invalid?0:P.crc32(original),5);
    utf8.copy(extra,9);
    prefix.writeUInt16LE(extra.length,central+30);
    end.writeUInt32LE(end.readUInt32LE(12)+extra.length,12);
    return Buffer.concat([prefix,extra,end]);
}

test('Info-ZIP Unicode path wins over undecodable legacy name but requires its checksum', async()=>{
    const archive=unicodeZip(Buffer.from([0x81,0x20,0xff]),'Étoile/舞台/衣装 ②.pmx');
    const result=await P.unpackZip(file(archive));
    assert.equal(result.files[0].webkitRelativePath,'Étoile/舞台/衣装 ②.pmx');
    const plain=unicodeZip('honest.png','other.png',0,true);
    assert.equal(P.listZip(plain).entries[0].name,'honest.png');
    assert.throws(()=>P.listZip(unicodeZip('role.tga','other.tga',2048)),/contradictoires/);
    assert.throws(()=>P.listZip(unicodeZip('role.tga','../../other.tga')),/Chemin ZIP/);
});

test('Unicode normalisation, Japanese directories, spaces, parent and case resolve unambiguously',()=>{
    const chosen={name:'Nuit/衣装/Étoile 右.TGA',role:'texture'};
    const files=[{name:'Autre/étoile 右.tga',role:'texture'},chosen];
    const resolved=K.resolveTexture(files,'Nuit/Modèles/リグ.pmx','..\\衣装\\E\u0301TOILE 右.tga');
    assert.equal(resolved.file,chosen);
    assert.equal(K.resolveTexture(files,'リグ.pmx','étoile 右.tga').file,null);
    assert.equal(K.resolveTexture([{...chosen,role:'model'}],'Nuit/actor.pmx','衣装/étoile 右.tga').file,null);
    assert.throws(()=>P.listZip(zip([{name:'Nuit\\e\u0301.TGA',data:'a'},{name:'nuit/É.tga',data:'b'}])),/dupliqué/);
    for(const bad of ['/absolute','proto://data','//root','./../../file','a\x01b'])assert.throws(()=>K.pathKey(bad));
});

test('ZIP bounds apply to stored data, headers and final cancellation, with no result on abort',async()=>{
    const legacy=zip([{name:'v.pmx',data:'contents'}],{method:0});
    legacy.writeUInt32LE(2,18);
    assert.throws(()=>P.listZip(legacy),/incohérentes/);
    const raw=zip([{name:'v.pmx',data:'abcde'}]);
    assert.throws(()=>P.listZip(raw,{limits:{file:4}}),/hors limite/);
    const c=new AbortController();
    await assert.rejects(P.unpackZip(file(raw),{signal:c.signal,progress:()=>c.abort()}),/annulé/);
    let read=false;
    await assert.rejects(P.unpackZip({size:5,arrayBuffer(){read=true;}},{signal:c.signal}),/annulé/);
    assert.equal(read,false);
});

function jpeg(w,h){
    const data=Buffer.from([255,216,255,225,0,6,1,2,3,4,255,255,194,0,11,8,0,0,0,0,1,1,17,0]);
    data.writeUInt16BE(h,16);data.writeUInt16BE(w,18);return data;
}
function bitmap(w,h){
    const data=Buffer.alloc(54);
    data.write('BM');data.writeUInt32LE(40,14);data.writeInt32LE(w,18);data.writeInt32LE(h,22);return data;
}
function webp(tag,w,h){
    const data=Buffer.alloc(30);
    data.write('RIFF');data.write('WEBP'+tag,8);
    if(tag==='VP8X'){data.writeUIntLE(w-1,24,3);data.writeUIntLE(h-1,27,3);}
    if(tag==='VP8L'){data[20]=47;data.writeUInt32LE(((h-1)<<14)|(w-1),21);}
    if(tag==='VP8 '){data.set([157,1,42],23);data.writeUInt16LE(w,26);data.writeUInt16LE(h,28);}
    return data;
}

test('PNG, JPEG with metadata, BMP and three WebP headers are bounded before native decoding',async()=>{
    const png=require('node:fs').readFileSync('icons/icon-192.png');
    assert.deepEqual(R.rasterHeader(png),{type:'image/png',width:192,height:192});
    assert.deepEqual(R.rasterHeader(jpeg(124,345)),{type:'image/jpeg',width:124,height:345});
    assert.deepEqual(R.rasterHeader(bitmap(888,-666)),{type:'image/bmp',width:888,height:666});
    for(const type of ['VP8 ','VP8L','VP8X']){
        assert.deepEqual(R.rasterHeader(webp(type,321,123)),{type:'image/webp',width:321,height:123});
        assert.throws(()=>R.rasterHeader(webp(type,8191,5000)),/pixels/);
    }
    const original=global.createImageBitmap;
    let calls=0;
    global.createImageBitmap=async()=>{calls++;return {width:5,height:7};};
    try{
        await assert.rejects(R.bitmap(new Blob([png]),'image/jpeg'),/Type de texture/);
        png.writeUInt32BE(50000,16);
        for(const bytes of [png,jpeg(9000,1),bitmap(8000,-8000),jpeg(1,1).subarray(0,9),new Uint8Array()]){
            await assert.rejects(R.bitmap(new Blob([bytes])),/pixels|tête|vide/);
        }
        assert.equal(calls,0);
        await assert.rejects(R.bitmap(new Blob([jpeg(5,8)])),/incohérente/);
        assert.equal(calls,1);
    }finally{global.createImageBitmap=original;}
});

test('Repeated group branches are composed in dependency order, preserving additive and signed weights',()=>{
    const morphs=[{name:'leaf',type:1,items:[]}];
    let reads=0;
    for(let i=1;i<=128;i++){
        const it={index:i-1,get weight(){reads++;return .5;}};
        morphs.push({name:'g'+i,type:0,items:[it,it]});
    }
    const m={pmx:{morphs},morphByName:new Map(morphs.map(o=>[o.name,o]))};
    S.validate(m.pmx);
    assert.equal(S.expand(m,new Map([['leaf',.125],['g8',-.25],['g128',.75]])).get(morphs[0]),.625);
    reads=0;
    assert.equal(S.expand(m,new Map([['g128',1]])).get(morphs[0]),1);
    assert.equal(reads,256);
    morphs[2].items[0].index=128;
    assert.throws(()=>S.validate(m.pmx),/Cycle/);
    morphs[2].items=[{index:1,weight:100000}];
    assert.throws(()=>S.validate(m.pmx),/Amplification/);
});

test('Truncated PMX, PMD and VMD sections fail without mutating the source file',()=>{
    for(const [name,parse] of [['Vela.pmx',M.parsePmx],['Kilo.pmd',M.parsePmd]]){
        const src=require('node:fs').readFileSync('examples/orbite/'+name);
        const initial=Uint8Array.from(src).buffer;
        for(const cut of [5,17,40,150,Math.floor(src.length*.75),src.length-1]){
            assert.throws(()=>parse(initial.slice(0,cut),{full:true}),/PMX|PMD|limite|tronqué/);
        }
        assert.deepEqual(Buffer.from(initial),src);
    }
    const b=Buffer.alloc(57);
    b.write('Vocaloid Motion Data 0002');
    b.writeUInt32LE(0xffffffff,50);
    assert.throws(()=>M.parseVmd(Uint8Array.from(b).buffer,{full:true}),/hors limite/);
});
