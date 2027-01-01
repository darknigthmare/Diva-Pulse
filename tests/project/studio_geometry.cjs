/* Native geometry checks independent of a WebGL driver. */
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const G=require('../../src/studio-geometry.js');

test('The sculpted surfaces have finite coordinates, unit normals and outward winding at every detail level',()=>{
    for(const name of G.keys){
        let count=Infinity;
        for(let tier=0;tier<3;tier++){
            const {positions:p,normals:n,uv:t,indices:f}=G.shape(name,tier);
            assert.equal(p.length,n.length,name);
            assert.equal(t.length,p.length/3*2,name);
            assert.ok(p.every(Number.isFinite),name);
            assert.ok(n.every(Number.isFinite),name);
            assert.ok(t.every(x=>Number.isFinite(x)&&x>=-1e-6&&x<=1.000001),name);
            assert.ok(f.length>0&&f.length<count,name+' LOD budget');
            count=f.length;
            for(let i=0;i<n.length;i+=3)assert.ok(Math.abs(Math.hypot(n[i],n[i+1],n[i+2])-1)<1e-6,name);
            for(let i=0;i<f.length;i+=3){
                assert.ok(f[i]<p.length/3&&f[i+1]<p.length/3&&f[i+2]<p.length/3,name);
                const a=f[i]*3,b=f[i+1]*3,c=f[i+2]*3;
                const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2];
                const l=p[c]-p[a],m=p[c+1]-p[a+1],o=p[c+2]-p[a+2];
                const cross=[y*o-z*m,z*l-x*o,x*m-y*l];
                assert.ok(Math.hypot(...cross)>1e-12,name+' degenerate triangle '+i/3+' LOD '+tier);
                const dot=cross.reduce((sum,v,k)=>sum+v*(n[a+k]+n[b+k]+n[c+k]),0);
                assert.ok(dot>0,name+' inverted triangle '+i/3+' LOD '+tier+' = '+dot);
            }
        }
    }
});
test('The face UVs preserve expression placement and the cap exposes the eyes',()=>{
    const head=G.shape('head'), cap=G.shape('hair-cap');
    const p=head.positions;
    for(let i=0;i<p.length/3;i++){
        const y=p[i*3+1],u=head.uv[i*2],v=head.uv[i*2+1];
        if(y>-.30&&y<.32&&Math.abs(u-.5)<1e-6){
            assert.ok(Math.abs(v-(.35-y)/.668)<1e-6);
        }
    }
    for(let i=0;i<cap.positions.length;i+=3){
        const [x,y,z]=cap.positions.slice(i,i+3);
        if(Math.abs(x)<.1&&z>.1)assert.ok(y>.10,'Hair must remain above the expressive eye region');
    }
    const headDepth=[];
    for(let i=0;i<p.length;i+=3)if(Math.abs(p[i])<.001&&p[i+2]>.1)headDepth.push([p[i+1],p[i+2]]);
    assert.ok(headDepth.some(([y,z])=>y>-.09&&y<-.03&&z>.30),'Nose is an actual forward surface');
});
test('Shoes, hands and locks stay in their published animation coordinates',()=>{
    const bounds=name=>{
        const p=G.shape(name).positions;
        return [0,1,2].map(k=>{
            const v=Array.from(p).filter((_,i)=>i%3===k);
            return [Math.min(...v),Math.max(...v)];
        });
    };
    const shoe=bounds('shoe'),palm=bounds('palm'),lock=bounds('hair-lock');
    assert.ok(shoe[0][0]>=-.121&&shoe[0][1]<=.121);
    assert.ok(shoe[1][0]>=-.076&&shoe[1][1]<=.076);
    assert.ok(shoe[2][0]>=-.202&&shoe[2][1]<=.202);
    assert.ok(palm[1][0]>=-.131&&palm[1][1]<=.016);
    assert.ok(lock[1][0]>=-1.00001&&lock[1][1]===0);
});
test('Every surface is shared across cast slots while detail tiers have independent buffers',()=>{
    const stage={geos:new Map(),upload:source=>({source})};
    for(let repeat=0;repeat<4;repeat++)for(const key of G.keys)for(let tier=0;tier<3;tier++){
        const a=G.mesh(stage,key,tier),b=G.mesh(stage,key,tier);
        assert.equal(a,b);
        assert.equal(a.studioSculpt,key);
    }
    assert.equal(stage.geos.size,G.keys.length*3);
    assert.throws(()=>G.shape('missing'));
    assert.throws(()=>G.shape('head',-1));
    assert.throws(()=>G.shape('head',.5));
});
test('The fitted scalp remains outside the skull where the fringe meets the forehead',()=>{
    const head=G.shape('head'), cap=G.shape('hair-cap');
    const radial=64,stride=radial+1;
    const headRows=head.positions.length/3/stride-2;
    const capRows=cap.positions.length/3/stride-1;
    for(let i=0;i<capRows;i++)for(let j=0;j<=radial;j++){
        const k=(i*stride+j)*3;
        const y=cap.positions[k+1];
        if(y>.32)continue;
        const angle=Math.PI*2*(j/radial-.5),sin=Math.sin(angle),cos=Math.cos(angle);
        let row=0;
        while(row<headRows-2&&head.positions[((row+1)*stride+j)*3+1]<y)row++;
        const a=(row*stride+j)*3,b=((row+1)*stride+j)*3;
        const t=(y-head.positions[a+1])/(head.positions[b+1]-head.positions[a+1]);
        const hx=head.positions[a]+(head.positions[b]-head.positions[a])*t;
        const hz=head.positions[a+2]+(head.positions[b+2]-head.positions[a+2])*t;
        const gap=(cap.positions[k]-hx)*sin+(cap.positions[k+2]-hz)*cos;
        assert.ok(gap>.003,'Scalp intersects skull at ring '+i+', meridian '+j+' gap '+gap);
    }
});
