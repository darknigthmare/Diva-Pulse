/* V27 secondary dynamics: bounded, model-local position based dynamics.
 * Joint impulses use principal moments in the current body frame.
 * Physics is deliberately opt-in. V28 queues sampled targets across slow frames.
 * A bounded catch-up budget preserves momentum; explicit seeks still reset history.
 */
(function(root){
'use strict';
const S=root.PulseSkeleton||(typeof require==='function'?require('./skeleton.js'):null);
const Segments=root.PulseSegmentContact||(typeof require==='function'&&require('./segment-contact.js'));
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const mul=(v,s)=>[v[0]*s,v[1]*s,v[2]*s];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],length=v=>Math.hypot(v[0],v[1],v[2]);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const qi=q=>[-q[0],-q[1],-q[2],q[3]], qm=S.multiply;
function rotate(q,v){const [x,y,z,w]=q,tx=2*(y*v[2]-z*v[1]),ty=2*(z*v[0]-x*v[2]),tz=2*(x*v[1]-y*v[0]);return [v[0]+w*tx+y*tz-z*ty,v[1]+w*ty+z*tx-x*tz,v[2]+w*tz+x*ty-y*tx];}
const compose=(a,b)=>({p:add(a.p,rotate(a.q,b.p)),q:qm(a.q,b.q)});
const inverse=a=>{const q=qi(a.q);return {p:rotate(q,mul(a.p,-1)),q};};
const mix=(a,b,t)=>({p:a.p.map((v,k)=>v+(b.p[k]-v)*t),q:qm(S.power(qm(b.q,qi(a.q)),t),a.q)});
function rotationVector(q){q=S.normal(q);if(q[3]<0)q=q.map(x=>-x);const n=length(q.slice(0,3));if(n<1e-10)return [0,0,0];return mul(q.slice(0,3),2*Math.atan2(n,q[3])/n);}
function rotationFromVector(v){const n=length(v);return n<1e-10?[0,0,0,1]:[...mul(v,Math.sin(n/2)/n),Math.cos(n/2)];}
function bounded(v,max){const n=length(v);return n>max?mul(v,max/n):v;}
function normalize(raw={}){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Réglages de dynamique secondaire invalides.');
 if(raw.format!==undefined)throw Error('Format de dynamique secondaire inconnu. Utiliser les réglages V27.');
 if(raw.version!==undefined&&raw.version!==27)throw Error('Version de dynamique secondaire inconnue. Utiliser des réglages V27.');
 const n=(key,d,lo,hi)=>{const v=raw[key]===undefined?d:Number(raw[key]);if(!Number.isFinite(v)||v<lo||v>hi)throw Error('Dynamique secondaire : '+key+' hors plage.');return v;};
 return {version:27,enabled:raw.enabled===true,gravity:n('gravity',9.8,0,100),damping:n('damping',.08,0,.95),iterations:Math.round(n('iterations',6,2,12)),ground:raw.ground===true,collisions:raw.collisions!==false,strength:n('strength',1,0,1)};
}
const radius=b=>b.shape===0?b.size[0]:b.shape===1?length(b.size):b.size[0]+b.size[1]/2;
// Homogeneous solid in PMX model units. A capsule is a cylinder of length
// h plus two hemispheres. Each cap centroid lies 3r/8 beyond the cylinder.
function inverseInertia(body){
 if(!body.mode||!body.mass)return [0,0,0];
 const [r,h,z]=body.size,rr=r*r;
 let principal;
 if(body.shape===1)principal=[(h*h+z*z)/3,(rr+z*z)/3,(rr+h*h)/3];
 else if(body.shape===2){
  const cap=4*r/(3*h+4*r);
  const transverse=(1-cap)*(.25*rr+h*h/12)+cap*(.4*rr+h*h/4+.375*h*r);
  principal=[transverse,(.5-.1*cap)*rr,transverse];
 }else principal=[.4*rr,.4*rr,.4*rr];
 return principal.map(x=>1/(body.mass*Math.max(1e-6,x)));
}
function response(body,axis){
 if(!body.invMass)return [0,0,0];
 const m=body.inertia;
 if(body.info.shape===0)return mul(axis,m[0]);
 const v=rotate(qi(body.q),axis);
 return rotate(body.q,[v[0]*m[0],v[1]*m[1],v[2]*m[2]]);
}
// Velocity Verlet uses two half-kicks, independent of the number of
// projection passes. Very stiff axis springs use implicit Euler.
function elasticImpulse(k,offset,speed,inverseMass,h){
 if(!k||inverseMass<=0)return 0;
 const kh=k*h;
 const frequency2=h*kh*inverseMass;
 const impulse=frequency2<=.25?kh*offset:kh*(offset+h*speed)/(1+frequency2);
 return clamp(impulse,-30/inverseMass,30/inverseMass);
}
function springs(j,a,b,h){
 const fa=compose(a,j.frameA),fb=compose(b,j.frameB);
 const rel=S.toEuler(qm(qi(fa.q),fb.q)),offset=sub(fb.p,fa.p);
 const ra=sub(fa.p,a.p),rb=sub(fb.p,b.p);
 for(let i=0;i<3;i++){
  const linear=j.springPosition[i],angular=j.springRotation[i];
  if(!linear&&!angular)continue;
  const axis=[0,0,0];axis[i]=1;
  const n=rotate(fa.q,axis);
  if(linear){
   const ca=cross(ra,n),cb=cross(rb,n),ia=response(a,ca),ib=response(b,cb);
   const inv=a.positionMass+b.positionMass+dot(ia,ca)+dot(ib,cb);
   const speed=dot(n,sub(b.v,a.v))+dot(cb,b.w)-dot(ca,a.w);
   const force=elasticImpulse(linear,dot(n,offset),speed,inv,h);
   a.v=add(a.v,mul(n,force*a.positionMass));b.v=sub(b.v,mul(n,force*b.positionMass));
   a.w=add(a.w,mul(ia,force));b.w=sub(b.w,mul(ib,force));
  }
  if(angular){
   const ia=response(a,n),ib=response(b,n);
   const torque=elasticImpulse(angular,rel[i],dot(n,sub(b.w,a.w)),dot(n,add(ia,ib)),h);
   a.w=add(a.w,mul(ia,torque));b.w=sub(b.w,mul(ib,torque));
  }
 }
}
// Effective mass at an offset anchor. The three components of a ball
// joint are coupled. Projecting one scalar along the current deviation can
// alternate between tangential and radial errors for long, light pendulums.
function pivotImpulse(a,b,ra,rb,delta){
 const m=a.positionMass+b.positionMass;
 function apply(axis){
  let x=mul(axis,m);
  if(a.invMass)x=add(x,cross(response(a,cross(ra,axis)),ra));
  if(b.invMass)x=add(x,cross(response(b,cross(rb,axis)),rb));
  return x;
 }
 const x=apply([1,0,0]),y=apply([0,1,0]),z=apply([0,0,1]);
 const yz=cross(y,z),det=dot(x,yz);
 if(det>1e-12*dot(x,x)**.5*dot(y,y)**.5*dot(z,z)**.5)
  return [dot(delta,yz)/det,dot(delta,cross(z,x))/det,dot(delta,cross(x,y))/det];
 // Locked positions (mode 2) can leave a singular rotational subspace.
 const n=mul(delta,1/length(delta)),w=dot(n,apply(n));
 return w>1e-12?mul(delta,1/w):[0,0,0];
}
// Enforce velocity compatibility after positional projection. A chord
// velocity has an inward component at the beginning of the next swing.
function closeVelocity(j,a,b,h){
 if(a.contact||b.contact)return;
 const ra=rotate(a.q,j.frameA.p),rb=rotate(b.q,j.frameB.p);
 function velocity(body,r,frame){
  if(!body.invMass)return mul(sub(add(body.p,r),add(body.oldP,rotate(body.oldQ,frame.p))),1/h);
  const v=body.positionMass?body.v:mul(sub(body.p,body.oldP),1/h);
  return add(v,cross(body.w,r));
 }
 const delta=sub(velocity(b,rb,j.frameB),velocity(a,ra,j.frameA));
 if(dot(delta,delta)<1e-14)return;
 const impulse=pivotImpulse(a,b,ra,rb,delta);
 a.v=bounded(add(a.v,mul(impulse,a.positionMass)),100);
 b.v=bounded(sub(b.v,mul(impulse,b.positionMass)),100);
 a.w=bounded(add(a.w,response(a,cross(ra,impulse))),30);
 b.w=bounded(sub(b.w,response(b,cross(rb,impulse))),30);
}
function collisionAllowed(a,b){return !!((a.mask&(1<<b.group))&&(b.mask&(1<<a.group)));}
function projectSphere(point,r,shape,pose){
 const local=rotate(qi(pose.q),sub(point,pose.p));let normal,depth;
 if(shape.shape===1){
  const closest=local.map((v,k)=>clamp(v,-shape.size[k],shape.size[k])),delta=sub(local,closest),dist=length(delta);
  if(dist>1e-9){if(dist>=r)return null;normal=mul(delta,1/dist);depth=r-dist;}
  else{let axis=0;for(let k=1;k<3;k++)if(shape.size[k]-Math.abs(local[k])<shape.size[axis]-Math.abs(local[axis]))axis=k;normal=[0,0,0];normal[axis]=local[axis]<0?-1:1;depth=r+shape.size[axis]-Math.abs(local[axis]);}
 }else{
  const closest=shape.shape===2?[0,clamp(local[1],-shape.size[1]/2,shape.size[1]/2),0]:[0,0,0],delta=sub(local,closest),dist=length(delta),limit=r+shape.size[0];if(dist>=limit)return null;
  normal=dist>1e-9?mul(delta,1/dist):[1,0,0];depth=limit-dist;
 }
 return {normal:rotate(pose.q,normal),depth};
}
// Long hair strands are capsules. Narrow phase uses the closest points of
// their world-space centre lines. Spheres are zero-length segments.
function strandContact(a,b){
 const axis=o=>rotate(o.q,[0,o.info.shape===2?o.info.size[1]:0,0]);
 const u=axis(a),v=axis(b),offset=sub(sub(a.p,mul(u,.5)),sub(b.p,mul(v,.5)));
 const uu=dot(u,u),uv=dot(u,v),vv=dot(v,v),ur=dot(u,offset),vr=dot(v,offset);
 const det=uu*vv-uv*uv;
 let s=det>1e-12?clamp((uv*vr-vv*ur)/det,0,1):0;
 const t=vv>1e-12?clamp((uv*s+vr)/vv,0,1):0;
 if(uu>1e-12)s=clamp((uv*t-ur)/uu,0,1);
 const delta=sub(add(offset,mul(u,s)),mul(v,t)),d=length(delta);
 const depth=a.info.size[0]+b.info.size[0]-d;
 if(depth<=0)return null;
 if(d>1e-9)return {normal:mul(delta,1/d),depth};
 let normal=cross(u,v);
 if(length(normal)<1e-9)normal=rotate(a.info.shape===2?a.q:b.q,[1,0,0]);
 return {normal:mul(normal,1/length(normal)),depth};
}
// Squared distance from a segment to an oriented box is convex along the segment.
// Find its minimum in box coordinates, including end caps and rotated boxes.
function boxDistance(center,u,size){
 let lo=-.5,hi=.5;
 for(let i=0;i<26;i++){
  const t=(lo+hi)*.5;
  let slope=0;
  for(let k=0;k<3;k++){
   const x=center[k]+u[k]*t;
   slope+=u[k]*(x-clamp(x,-size[k],size[k]));
  }
  if(slope<0)lo=t;else hi=t;
 }
 const closest=add(center,mul(u,hi));
 const delta=closest.map((v,k)=>v-clamp(v,-size[k],size[k])),d=length(delta);
 return {d,delta};
}
function strandBox(strand,box){
 const inv=qi(box.q),center=rotate(inv,sub(strand.p,box.p)),size=box.info.size;
 const u=rotate(inv,rotate(strand.q,[0,strand.info.size[1],0]));
 const radius=strand.info.size[0];
 const {d,delta}=boxDistance(center,u,size);
 if(d>=radius)return null;
 if(d>1e-8)return {normal:rotate(box.q,mul(delta,1/d)),depth:radius-d};
 // Segment crosses the box. Separate along the least expensive local box axis.
 const overlap=size.map((s,k)=>s+radius+Math.abs(u[k])*.5-Math.abs(center[k]));
 const depth=Math.min(...overlap),k=overlap.indexOf(depth),axis=[0,0,0];
 axis[k]=center[k]<0?-1:1;
 return {normal:rotate(box.q,axis),depth};
}
function hierarchy(bones,local){
 const result=Array(bones.length),seen=new Uint8Array(bones.length),order=[];
 function visit(i){if(seen[i]===2)return result[i];if(seen[i]===1)throw Error('Cycle de squelette physique.');seen[i]=1;const a={p:[...local[i].p],q:S.normal(local[i].q)},parent=bones[i].parent;result[i]=parent>=0?compose(visit(parent),a):a;seen[i]=2;order.push(i);return result[i];}
 for(let i=0;i<bones.length;i++)visit(i);return {world:result,order};
}
function inspect(data){
 const bodies=data?.bodies||[],joints=data?.joints||[],warnings=[...(data?.warnings||[])];
 const dynamic=bodies.filter(b=>b.mode!==0&&b.mass>0).length;
 if(bodies.length>128||joints.length>256)warnings.push('Limite de simulation : 128 corps / 256 articulations par modèle. Le modèle reste affichable sans dynamique.');
 if(bodies.some(b=>b.shape===1&&b.mode===1))warnings.push('Boîtes dynamiques contre le sol et les autres boîtes approchées par une enveloppe sphérique.');
 if(bodies.some(b=>b.mode!==0&&b.mass===0))warnings.push('Un corps dynamique de masse nulle reste fixe.');
 if(joints.some(j=>j.type!==0||j.a<0||j.b<0||j.a===j.b))warnings.push('Articulations non standard, fixes au monde ou auto-liées ignorées.');
 const counts=new Map();for(const b of bodies)if(b.mode&&b.mass>0&&b.bone>=0)counts.set(b.bone,(counts.get(b.bone)||0)+1);
 if([...counts.values()].some(n=>n>1))warnings.push('Plusieurs corps pilotent le même os : seul le premier est réinjecté dans le squelette.');
 const layers=data?.cloths||[],points=layers.flatMap(l=>l.points);
 const clothVertices=points.length,clothAnchors=points.filter(p=>p.anchor!=null).length;
 const clothWeights=[0,1,2].map(type=>points.filter(p=>p.type===type).length);
 return {bodies:bodies.length,dynamic,kinematic:bodies.length-dynamic,joints:joints.length,supportedJoints:joints.filter(j=>j.type===0&&j.a>=0&&j.b>=0&&j.a!==j.b).length,softBodies:data?.softBodies||0,clothLayers:layers.length,clothVertices,clothAnchors,clothWeights,canSimulate:(dynamic>0||clothVertices>0)&&bodies.length<=128&&joints.length<=256,warnings:[...new Set(warnings)]};
}
// Model-space position of the unmodified bind vertex under the BDEF palette.
function skinnedPoint(p,targets){
 let result=[0,0,0];
 for(const {target,bind,factor} of p.influences){
  const pose=Array.isArray(targets)?targets[target]:targets;
  result=add(result,mul(add(pose.p,rotate(pose.q,bind)),factor));
 }
 return result;
}
// Weighted rotations are not orthogonal. Invert their linear combination,
// never a weighted sum of inverses. Leave collapsed joints on the source skin.
function skinFrame(p,targets){
 const origin=skinnedPoint(p,targets);
 if(!p.type){
  const {q}=Array.isArray(targets)?targets[p.target]:targets;
  return {origin,apply:v=>rotate(q,v),undo:v=>rotate(qi(q),v)};
 }
 const apply=v=>{
  let result=[0,0,0];
  for(const {target,factor} of p.influences){
   const pose=Array.isArray(targets)?targets[target]:targets;
   result=add(result,mul(rotate(pose.q,v),factor));
  }
  return result;
 };
 const a=apply([1,0,0]),b=apply([0,1,0]),c=apply([0,0,1]),bc=cross(b,c);
 const det=dot(a,bc);
 if(Math.abs(det)<.001)return {origin,apply,undo:null};
 const rows=[bc,cross(c,a),cross(a,b)].map(r=>mul(r,1/det));
 return {origin,apply,undo:v=>rows.map(r=>dot(v,r))};
}
// Shared per-tick narrow-phase cap. Falls back to endpoint contacts on overload.
function reserveSweep(stats){
 if(stats.sweepTests>=512){stats.sweepBudgetReached=true;return false;}
 stats.sweepTests++;return true;
}
// Conservative advancement on the offset surface of a convex rigid primitive.
// Relative motion is linear in body coordinates over one fixed step. This is
// exact for translation and an approximation for a rapidly rotating collider.
function sweepBody(point,margin,body,stats){
 const r=body.radius+margin;
 for(let k=0;k<3;k++){
  const a=point.old[k]-body.oldP[k],b=point.p[k]-body.p[k];
  if(Math.min(a,b)>r||Math.max(a,b)<-r)return null;
 }
 const start=rotate(qi(body.oldQ),sub(point.old,body.oldP));
 const end=rotate(qi(body.q),sub(point.p,body.p)),travel=sub(end,start);
 const {shape,size}=body.info,limit=Math.max(1e-6,margin+(shape===1?0:size[0]));
 if(dot(travel,travel)<Math.max(limit*limit*.25,1e-12)||!reserveSweep(stats))return null;
 let t=0;
 for(let i=0;i<10;i++){
  const q=add(start,mul(travel,t));
  const closest=shape===1?q.map((v,k)=>clamp(v,-size[k],size[k])) :
   [0,shape===2?clamp(q[1],-size[1]*.5,size[1]*.5):0,0];
  const delta=sub(q,closest),d=length(delta);
  if(d<1e-9)return null;
  const normal=mul(delta,1/d),approach=-dot(normal,travel);
  if(approach<=1e-9)return null;
  if(d-limit<1e-7){
   const depth=limit-dot(normal,sub(end,closest));
   return depth>0?{depth,normal:rotate(body.q,normal)}:null;
  }
  t+=(d-limit)/approach;
  if(t>1)return null;
 }
 return null;
}
function bodySegment(body){
 const edge=body.segment||=Segments.edge({weight:0},{weight:0},{data:body.info},body.info.size[0]);
 edge.body=true;
 const radius=body.info.shape===2?body.info.size[1]*.5:0;
 const offset=rotate(body.q,[0,radius,0]),previous=rotate(body.oldQ,[0,radius,0]);
 edge.a.old=sub(body.oldP,previous);edge.b.old=add(body.oldP,previous);
 edge.a.p=sub(body.p,offset);edge.b.p=add(body.p,offset);
 return edge;
}
function sweepStrands(a,b,r,stats){
 if(stats.edgeSweepBudgetReached)return null;
 const first=bodySegment(a),second=bodySegment(b);
 const hit=Segments.contact(first.a,first.b,second.a,second.b,r,stats);
 if(hit&&hit.time>0&&hit.time<1){stats.strandImpacts++;stats.sweptContacts++;return hit;}
 return null;
}
// Interpolate both ends in the box frame, including the box motion.
// The contact plane bounds the approach of every point along the capsule.
function sweepStrandBox(strand,box,stats){
 const {a,b}=bodySegment(strand),r=strand.info.size[0],size=box.info.size;
 const start=qi(box.oldQ),end=qi(box.q);
 const x=rotate(start,sub(a.old,box.oldP)),y=rotate(start,sub(b.old,box.oldP));
 const u=rotate(end,sub(a.p,box.p)),v=rotate(end,sub(b.p,box.p));
 const dx=sub(u,x),dy=sub(v,y);
 if(Math.max(dot(dx,dx),dot(dy,dy))<r*r*.0625||!reserveSweep(stats))return null;
 let time=0;
 for(let step=0;step<16;step++){
  const p=add(x,mul(dx,time)),q=add(y,mul(dy,time));
  const {d,delta}=boxDistance(mul(add(p,q),.5),sub(q,p),size);
  if(d<1e-9)return null;
  const n=mul(delta,1/d);
  if(d<=r+1e-7){
   if(time<=0)return null;
   const support=dot(n.map(Math.abs),size),depth=r+support-Math.min(dot(n,u),dot(n,v));
   if(depth<=0)return null;
   stats.strandImpacts++;stats.sweptContacts++;
   return {normal:rotate(box.q,n),depth};
  }
  const closing=-Math.min(dot(n,dx),dot(n,dy));
  if(closing<=1e-10)return null;
  time+=(d-r)/closing;
  if(time>1)return null;
 }
 return null;
}
class Cloth{
 constructor(data,items,joints){
  this.data=data;
  this.positions=new Float32Array(data.end-data.first);
  this.normals=new Float32Array(this.positions.length);
  this.posed=new Float32Array(this.positions.length);
  this.points=data.points.map(p=>{
   const influences=p.influences.map(influence=>{
    const {bone}=influence;
    if(!joints.has(bone))joints.set(bone,items.length+joints.size);
    return {...influence,target:joints.get(bone)};
   });
   const body=items[p.anchor]?.bind;
   const offset=body?rotate(qi(body.q),sub(p.initial,body.p)):null;
   return {...p,influences,target:joints.get(p.bone),offset,weight:p.pinned?0:data.points.length/data.mass,adjacent:new Set([p.index])};
  });
  const indexed=new Map(this.points.map(p=>[p.index,p])),seen=new Set();
  this.links=[];this.faces=[];this.edges=[];
  const t=data.triangles;
  for(let i=0;i<t.length;i+=3)for(let k=0;k<3;k++){
   const a=indexed.get(t[i+k]),b=indexed.get(t[i+(k+1)%3]);
   if(!k)this.faces.push([a,b,indexed.get(t[i+2])]);
   a.adjacent.add(b.index);b.adjacent.add(a.index);
   const key=Math.min(a.index,b.index)*350000+Math.max(a.index,b.index);
   if(seen.has(key)||a===b)continue;
   seen.add(key);
   this.edges.push(Segments.edge(a,b,this));
   if(a.pinned&&b.pinned)continue;
   this.links.push({a,b,rest:length(sub(b.initial,a.initial))});
  }
  this.bends=0;
  if(data.bend){
   // PMX B-Link connects vertices at a prescribed shortest graph distance.
   // Keep structural neighbors separate from these longer bending springs.
   const flex=clamp(data.angularStiffness||0,0,1);
   for(const a of this.points){
    const reached=new Set([a.index]);
    let frontier=[a.index];
    for(let depth=0;depth<data.bend&&frontier.length;depth++){
     const next=[];
     for(const i of frontier)for(const j of indexed.get(i).adjacent){
      if(!reached.has(j)){reached.add(j);next.push(j);}
     }
     frontier=next;
    }
    for(const i of frontier){
     const b=indexed.get(i);
     if(a.index>=i||a.pinned&&b.pinned||!flex)continue;
     if(this.bends>=384){this.bendLimit=true;break;}
     this.links.push({a,b,rest:length(sub(b.initial,a.initial)),flex});this.bends++;
    }
    if(this.bendLimit)break;
   }
  }
 }
 move(p,targets,items){
  const body=items[p.anchor];
  p.p=p.offset?add(body.p,rotate(body.q,p.offset)):skinnedPoint(p,targets);
 }
 reset(targets,items){
  this.moved=false;this.skinFallbacks=0;
  for(const p of this.points){
   this.move(p,targets,items);p.v=[0,0,0];
  }
 }
 advance(world,targets){
  this.moved=true;
  const {h,items,settings}=world;
  for(const p of this.points){
   p.old=p.p;p.support=null;
   if(p.pinned){this.move(p,targets,items);continue;}
   p.v[1]-=settings.gravity*h;
   p.p=add(p.p,mul(p.v,h));
  }
 }
 solve(world,sweep){
   const {items,settings}=world,stiffness=clamp(this.data.stiffness,0,1);
   for(const {a,b,rest,flex} of this.links){
    const ap=a.p,bp=b.p,dx=bp[0]-ap[0],dy=bp[1]-ap[1],dz=bp[2]-ap[2];
    const dist=Math.sqrt(dx*dx+dy*dy+dz*dz);
    if(dist<1e-8)continue;
    const f=(flex??stiffness)*(1-rest/dist)*(a.pinned||b.pinned?1:.5);
    if(!a.pinned){ap[0]+=dx*f;ap[1]+=dy*f;ap[2]+=dz*f;}
    if(!b.pinned){bp[0]-=dx*f;bp[1]-=dy*f;bp[2]-=dz*f;}
   }
   for(const p of this.points){
    if(p.pinned)continue;
    if(settings.collisions)for(const body of items){
     if(!collisionAllowed(this.data,body.info))continue;
     if(sweep&&!world.stats.sweepBudgetReached){
      const impact=sweepBody(p,this.data.margin,body,world.stats);
      if(impact){
       p.p=add(p.p,mul(impact.normal,impact.depth));p.support=body.info;
       world.stats.sweptContacts++;world.stats.contacts++;
      }
     }
     const r=body.radius+this.data.margin,dx=p.p[0]-body.p[0],dy=p.p[1]-body.p[1],dz=p.p[2]-body.p[2];
     if(dx*dx+dy*dy+dz*dz>=r*r)continue;
     const hit=projectSphere(p.p,this.data.margin,body.info,body);
     if(hit){p.p=add(p.p,mul(hit.normal,hit.depth));p.support=body.info;world.stats.contacts++;}
    }
    if(settings.ground&&p.p[1]<this.data.margin){p.p[1]=this.data.margin;world.stats.contacts++;}
   }
 }
 finish({settings,h}){
  const damping=(1-settings.damping)*(1-clamp(this.data.damping,0,1));
  for(const p of this.points){
   if(p.p.some(x=>!Number.isFinite(x)||Math.abs(x)>1000000))throw Error('Déformation du tissu hors limite.');
   if(p.pinned)continue;
   p.v=bounded(mul(sub(p.p,p.old),damping/h),30);
  }
 }
 // Undo the animation transform before GPU skinning. Keep existing morph offsets.
 deform(source,normals,pose,strength){
  const {first,end,triangles}=this.data;
  this.skinFallbacks=0;
  this.positions.set(source.subarray(first,end));
  this.normals.set(normals.subarray(first,end));
  for(const p of this.points){
   const index=p.index*3-first;
   this.normals.fill(0,index,index+3);
   const frame=skinFrame(p,pose);
   p.undo=frame.undo;
   if(p.undo&&(!p.pinned||p.offset)){
    const delta=p.undo(sub(p.p,frame.origin));
    if(delta.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e6))
     for(let k=0;k<3;k++)this.positions[index+k]+=delta[k]*strength;
    else p.undo=null;
   }
   if(!p.undo)this.skinFallbacks++;
   // A triangle can span several animated bones. Accumulate normals in a shared frame.
   const local=p.initial.map((v,k)=>this.positions[index+k]-v);
   this.posed.set(add(frame.origin,frame.apply(local)),index);
  }
  // PMX conversion reflects Z. Preserve the source winding even as the sheet flips.
  for(let i=0;i<triangles.length;i+=3){
   const face=(positions,offset)=>{
    const vertex=k=>{const j=3*triangles[i+k]-offset;return positions.subarray(j,j+3);};
    const a=vertex(0);
    return cross(sub(vertex(1),a),sub(vertex(2),a));
   };
   const normal=face(this.posed,first),base=3*triangles[i];
   const sign=dot(face(source,0),normals.subarray(base,base+3))<0?-1:1;
   for(let k=0;k<3;k++)for(let axis=0;axis<3;axis++)this.normals[3*triangles[i+k]-first+axis]+=sign*normal[axis];
  }
  for(const p of this.points){
   const i=3*p.index-first,normal=this.normals.subarray(i,i+3),d=length(normal);
   if(d>1e-8&&p.undo){
    const local=p.undo(mul(normal,1/d));
    normal.set(mul(local,1/length(local)));
   }
   else normal.set(normals.subarray(i+first,i+first+3));
  }
 }
}
// Bracket a side change on a linearly moving triangle. Only accept impact
// inside the face at that time, even when the vertex ends beyond the edge.
function sweptFace(p,a,b,c,before){
 const at=(v,t)=>v.old.map((x,k)=>x+(v.p[k]-x)*t);
 let lo=0,hi=1;
 for(let i=0;i<12;i++){
  const t=(lo+hi)*.5,origin=at(a,t);
  const ab=sub(at(b,t),origin),ac=sub(at(c,t),origin),ap=sub(at(p,t),origin);
  const n=cross(ab,ac),side=dot(n,ap);
  if(i===11||Math.abs(side)<1e-12){
   const norm=dot(n,n);
   if(norm<1e-18)return null;
   const v=dot(cross(ap,ac),n)/norm,w=dot(cross(ab,ap),n)/norm,u=1-v-w;
   return Math.min(u,v,w)>=-1e-6?[u,v,w]:null;
  }
  if(before*side>0)lo=t;else hi=t;
 }
}
// Two-way PBD contact at the projected vertex. Distribute reaction over
// the opposing face by barycentric coordinates, keeping pinned mass infinite.
function separateLayers(layer,other,stats){
 // A zero PMX margin still needs a side at impact for the following step.
 const gap=Math.max(1e-6,layer.data.margin+other.data.margin);
 for(const [a,b,c] of other.faces){
  const lo=a.p.map((x,k)=>Math.min(x,b.p[k],c.p[k],a.old[k],b.old[k],c.old[k])-gap);
  const hi=a.p.map((x,k)=>Math.max(x,b.p[k],c.p[k],a.old[k],b.old[k],c.old[k])+gap);
  for(const p of layer.points){
   const x=p.p;
   if(Math.max(x[0],p.old[0])<lo[0]||Math.max(x[1],p.old[1])<lo[1]||Math.max(x[2],p.old[2])<lo[2]||
      Math.min(x[0],p.old[0])>hi[0]||Math.min(x[1],p.old[1])>hi[1]||Math.min(x[2],p.old[2])>hi[2])continue;
   if(layer===other&&(p.adjacent.has(a.index)||p.adjacent.has(b.index)||p.adjacent.has(c.index)))continue;
   if(stats.faceTests>=4096){stats.faceBudgetReached=true;return;}
   stats.faceTests++;
   const ab=sub(b.p,a.p),ac=sub(c.p,a.p),ap=sub(x,a.p);
   const n=cross(ab,ac),area=length(n);
   if(area<1e-9)continue;
   const d=dot(n,ap)/area;
   const before=dot(sub(p.old,a.old),cross(sub(b.old,a.old),sub(c.old,a.old)));
   const swept=Math.abs(d)>=gap;
   if(swept&&(before*d>=0||Math.abs(before)<1e-12||!reserveSweep(stats)))continue;
   let v=dot(cross(ap,ac),n)/(area*area),w=dot(cross(ab,ap),n)/(area*area),u=1-v-w;
   // A previous constraint may have nudged a hem just beyond the face.
   // Test the nearest point of each edge to keep the boundary watertight.
   let thickness=gap;
   if(swept){
    const weights=sweptFace(p,a,b,c,before);
    if(!weights)continue;
    [u,v,w]=weights;
   }else if(Math.min(u,v,w)<0){
    let best=gap*gap;
    for(let i=0;i<3;i++){
     const from=[a,b,c][i].p,to=[b,c,a][i].p;
     const edge=sub(to,from),t=clamp(dot(sub(x,from),edge)/dot(edge,edge),0,1);
     const delta=sub(sub(x,from),mul(edge,t)),d2=dot(delta,delta);
     if(d2>=best)continue;
     best=d2;
     [u,v,w]=i===0?[1-t,t,0]:i===1?[0,1-t,t]:[t,0,1-t];
    }
    if(best>=gap*gap)continue;
    thickness=Math.sqrt(Math.max(0,gap*gap-best+d*d));
   }
   const sum=p.weight+u*u*a.weight+v*v*b.weight+w*w*c.weight;
   if(sum<1e-10)continue;
   const sign=Math.sign(before)||Math.sign(d)||1;
   // Near a pinned corner, tiny barycentric weights must not amplify a
   // single correction into a large impulse on the opposite free vertex.
   const largest=Math.max(p.weight,u*a.weight,v*b.weight,w*c.weight);
   const delta=mul(n,clamp((sign*thickness-d)/sum,-1/largest,1/largest)/area);
   if(p.weight)p.p=add(x,mul(delta,p.weight));
   if(a.weight)a.p=sub(a.p,mul(delta,u*a.weight));
   if(b.weight)b.p=sub(b.p,mul(delta,v*b.weight));
   if(c.weight)c.p=sub(c.p,mul(delta,w*c.weight));
   stats.contacts++;
   if(swept)stats.sweptContacts++;
   if(layer===other)stats.selfContacts++;else stats.layerContacts++;
  }
 }
}
class World{
 constructor(data,bones,settings={}){
  this.settings=normalize(settings);this.data=data||{bodies:[],joints:[]};this.report=inspect(data);if(!this.report.canSimulate)throw Error('Aucun corps dynamique simulable, ou budget dépassé.');
  this.bones=bones;this.h=1/60;this.maxStepsPerUpdate=12;this.maxBacklog=1;this.frames=[];this.stats={steps:0,sampledSteps:0,poseFallbacks:0,resets:0,reason:'initial',contacts:0,stepsThisFrame:0,backlogSeconds:0,maxBacklogSeconds:0,catchUpFrames:0,overloadResets:0};this.disposed=false;this.inputTime=null;this.simTime=null;
  this.items=this.data.bodies.map(b=>({info:b,bind:{p:[...b.position],q:S.fromEuler(b.rotation)},offset:{p:sub(b.position,b.bone>=0?bones[b.bone].pos:[0,0,0]),q:S.fromEuler(b.rotation)},radius:radius(b),invMass:b.mode&&b.mass>0?1/b.mass:0,inertia:inverseInertia(b),positionMass:b.mode===1&&b.mass>0?1/b.mass:0,p:[...b.position],q:S.fromEuler(b.rotation),v:[0,0,0],w:[0,0,0]}));
  for(const b of this.items){
   const gain=Math.sqrt(1-this.settings.damping);
   b.linearGain=gain*Math.pow(1-b.info.linearDamping,this.h*.5);
   b.angularGain=gain*Math.pow(1-b.info.angularDamping,this.h*.5);
  }
  this.joints=this.data.joints.filter(j=>j.type===0&&j.a>=0&&j.b>=0&&j.a!==j.b).map(j=>{const pose={p:j.position,q:S.fromEuler(j.rotation)};return {...j,frameA:compose(inverse(this.items[j.a].bind),pose),frameB:compose(inverse(this.items[j.b].bind),pose)};});
  this.pivots=this.joints.filter(j=>!j.linear.min.some(Boolean)&&!j.linear.max.some(Boolean));
  // A fixed anchor describes the full circular translation of its
  // attached body. Integrate that path directly to avoid chord damping.
  for(const j of this.pivots){
   const a=this.items[j.a],b=this.items[j.b];
   if(!a.invMass&&b.positionMass)b.pivot=j.frameB.p;
   if(!b.invMass&&a.positionMass)a.pivot=j.frameA.p;
  }
  this.springs=this.joints.filter(j=>j.springPosition.some(Boolean)||j.springRotation.some(Boolean));
  this.clothJoints=new Map();
  this.cloths=(data.cloths||[]).map(d=>new Cloth(d,this.items,this.clothJoints));
  this.cloth=this.cloths[0]||null;
  this.stats.bendingLinks=this.cloths.reduce((n,layer)=>n+layer.bends,0);
  this.stats.bendLimit=this.cloths.some(layer=>layer.bendLimit);
  this.edges=this.cloths.flatMap(layer=>layer.edges);
  this.edgeBodies=this.cloth?this.items.filter(b=>b.info.shape!==1):[];
  this.edgeWork=Segments.workspace(this.edges.length+this.edgeBodies.length);
  this.layerPairs=[];
  for(const layer of this.cloths)for(const other of this.cloths)
   if(collisionAllowed(layer.data,other.data))this.layerPairs.push([layer,other]);
 }
 continuous(targets,previous){
  return targets.every((t,i)=>length(sub(t.p,previous[i].p))<=Math.max(5,(this.items[i]?.radius||0)*12));
 }
 targets(local,{world,order}=hierarchy(this.bones,local)){
  this.order=order;
  const list=this.items.map(b=>b.info.bone>=0?compose(world[b.info.bone],b.offset):b.bind);
  for(const i of this.clothJoints.keys())list.push(world[i]);
  return list;
 }
 resetClothStats(){
  Segments.reset(this.stats);this.stats.strandImpacts=0;
  this.stats.layerContacts=0;this.stats.faceTests=0;this.stats.faceBudgetReached=false;
  this.stats.selfContacts=0;this.stats.sweptContacts=0;this.stats.sweepTests=0;this.stats.sweepBudgetReached=false;
 }
 reset(time,targets,reason='reset'){
  this.resetClothStats();
  this.items.forEach((b,i)=>{b.p=[...targets[i].p];b.q=[...targets[i].q];b.v=[0,0,0];b.w=[0,0,0];});this.inputTime=time;this.simTime=time;this.epoch=time;this.tickIndex=0;this.lastStepTargets=this.previousTargets=targets;this.frames=[{time,targets}];this.stats.resets++;this.stats.reason=reason;this.stats.contacts=0;this.stats.stepsThisFrame=0;this.stats.backlogSeconds=0;
  for(const layer of this.cloths)layer.reset(targets,this.items);
 }
 joint(j){
  const a=this.items[j.a],b=this.items[j.b];let fa=compose(a,j.frameA),fb=compose(b,j.frameB);
  const relative=rotate(qi(fa.q),sub(fb.p,fa.p));
  const goal=relative.map((v,k)=>clamp(v,j.linear.min[k],j.linear.max[k]));
  const correction=rotate(fa.q,sub(relative,goal)),distance=length(correction);
  if(distance>1e-9){
   const ra=sub(fa.p,a.p),rb=sub(fb.p,b.p);
   const force=pivotImpulse(a,b,ra,rb,correction);
   const ia=response(a,cross(ra,force)),ib=response(b,cross(rb,force));
   a.p=add(a.p,mul(force,a.positionMass));b.p=sub(b.p,mul(force,b.positionMass));
   a.q=qm(rotationFromVector(bounded(ia,.35)),a.q);
   b.q=qm(rotationFromVector(bounded(mul(ib,-1),.35)),b.q);
  }
  fa=compose(a,j.frameA);fb=compose(b,j.frameB);
  const relq=qm(qi(fa.q),fb.q),limited=S.constrain(relq,j.angular.min,j.angular.max);
  const delta=rotationVector(qm(qm(fa.q,limited),qi(fb.q))),angle=length(delta);
  if(angle>1e-9){
   const n=mul(delta,1/angle),ia=response(a,n),ib=response(b,n);
   const sum=dot(n,add(ia,ib));
   if(sum>1e-12){
    a.q=qm(rotationFromVector(bounded(mul(ia,-angle/sum),angle)),a.q);
    b.q=qm(rotationFromVector(bounded(mul(ib,angle/sum),angle)),b.q);
   }
  }
 }
 collide(sweep=false){
  for(let i=0;i<this.items.length;i++){
   const a=this.items[i];if(!a.positionMass)continue;
   if(this.settings.ground){
    const height=a.info.shape===2?a.info.size[0]+Math.abs(rotate(a.q,[0,a.info.size[1]/2,0])[1]):a.radius;
    if(a.p[1]<height){a.p[1]=height;a.contact=[0,1,0];this.stats.contacts++;}
   }
   if(!this.settings.collisions)continue;
   for(let j=0;j<this.items.length;j++){
    if(i===j)continue;const b=this.items[j];if(!collisionAllowed(a.info,b.info))continue;
    if(b.positionMass&&j<i)continue;
    // Conservative broad phase avoids local shape transforms for distant pairs.
    const rr=a.radius+b.radius,dx=a.p[0]-b.p[0],dy=a.p[1]-b.p[1],dz=a.p[2]-b.p[2];
    let hit;
    if(sweep&&(a.info.shape===2||b.info.shape===2)){
     const far=[dx,dy,dz].some((d,k)=>Math.abs(d)>rr&&Math.sign(d)*(a.oldP[k]-b.oldP[k])>rr);
     if(!far){
      if(a.info.shape===1){
       hit=sweepStrandBox(b,a,this.stats);if(hit)hit.normal=mul(hit.normal,-1);
      }else if(b.info.shape===1)hit=sweepStrandBox(a,b,this.stats);
      else hit=sweepStrands(a,b,a.info.size[0]+b.info.size[0],this.stats);
     }
    }
    if(!hit){
     if(dx*dx+dy*dy+dz*dz>=rr*rr)continue;
     if(a.info.shape===2&&b.info.shape===1)hit=strandBox(a,b);
     else if(a.info.shape===1&&b.info.shape===2){
      hit=strandBox(b,a);if(hit)hit.normal=mul(hit.normal,-1);
     }
     else if(a.info.shape===2||b.info.shape===2)hit=strandContact(a,b);
     else if(a.info.shape===1&&b.info.shape===0){
      hit=projectSphere(b.p,b.radius,a.info,a);if(hit)hit.normal=mul(hit.normal,-1);
     }
     else if(a.info.shape===0&&b.info.shape===1)hit=projectSphere(a.p,a.radius,b.info,b);
     else if(!b.positionMass)hit=projectSphere(a.p,a.radius,b.info,b);
     else{const delta=sub(a.p,b.p),d=length(delta),gap=a.radius+b.radius-d;if(gap>0)hit={normal:d>1e-9?mul(delta,1/d):[1,0,0],depth:gap};}
    }
    if(!hit)continue;const total=a.positionMass+b.positionMass;a.p=add(a.p,mul(hit.normal,hit.depth*a.positionMass/total));if(b.positionMass)b.p=sub(b.p,mul(hit.normal,hit.depth*b.positionMass/total));a.contact=hit.normal;b.contact=mul(hit.normal,-1);this.stats.contacts++;
   }
  }
 }
 tick(targets){
  const h=this.h;this.stats.contacts=0;this.resetClothStats();
  for(let i=0;i<this.items.length;i++){
   const b=this.items[i];b.oldP=[...b.p];b.oldQ=[...b.q];b.contact=null;
   if(!b.invMass){b.p=[...targets[i].p];b.q=[...targets[i].q];continue;}
   b.v=mul(b.v,b.linearGain);b.w=mul(b.w,b.angularGain);
   if(b.positionMass)b.v[1]-=.5*this.settings.gravity*h;
   else b.p=[...targets[i].p];
  }
  for(const j of this.springs)springs(j,this.items[j.a],this.items[j.b],h*.5);
  for(const j of this.pivots)closeVelocity(j,this.items[j.a],this.items[j.b],h);
  for(const b of this.items)if(b.invMass){
   if(b.positionMass)b.p=add(b.p,mul(b.v,h));
   b.q=qm(rotationFromVector(mul(b.w,h)),b.q);
   if(b.pivot){
    const from=rotate(b.oldQ,b.pivot),to=rotate(b.q,b.pivot);
    b.p=add(b.p,sub(add(from,mul(cross(b.w,from),h)),to));
   }
  }
  for(let i=0;i<this.settings.iterations;i++){for(const j of this.joints)this.joint(j);this.collide(i===0);}
  for(const b of this.items){if(!b.invMass)continue;
   b.w=bounded(mul(rotationVector(qm(b.q,qi(b.oldQ))),1/h),30);
   if(b.pivot&&!b.contact){
    const from=rotate(b.oldQ,b.pivot),to=rotate(b.q,b.pivot);
    const anchorV=mul(sub(add(b.p,to),add(b.oldP,from)),1/h);
    b.v=bounded(sub(anchorV,cross(b.w,to)),100);
   }else b.v=bounded(mul(sub(b.p,b.oldP),1/h),100);
   if(b.positionMass)b.v[1]-=.5*this.settings.gravity*h;
  }
  for(const j of this.springs)springs(j,this.items[j.a],this.items[j.b],h*.5);
  for(const b of this.items){if(!b.invMass)continue;
   b.v=bounded(mul(b.v,b.linearGain),100);b.w=bounded(mul(b.w,b.angularGain),30);
   if(b.contact){const speed=dot(b.v,b.contact);if(speed<0)b.v=sub(b.v,mul(b.contact,(1+b.info.restitution)*speed));const n=mul(b.contact,dot(b.v,b.contact));b.v=add(n,mul(sub(b.v,n),1-clamp(b.info.friction*.03,0,.8)));}
   if([...b.p,...b.q,...b.v,...b.w].some(x=>!Number.isFinite(x)||Math.abs(x)>1000000))throw Error('Dynamique arrêtée : sortie non finie ou hors limite.');
  }
  for(const j of this.pivots)closeVelocity(j,this.items[j.a],this.items[j.b],h);
  if(this.cloth){
   for(const layer of this.cloths)layer.advance(this,targets);
   const contacts=this.edges.slice();
   if(this.settings.collisions)for(const body of this.edgeBodies){
    contacts.push(bodySegment(body));
   }
   for(let pass=0;pass<this.settings.iterations;pass++){
    if(this.settings.collisions&&pass>=this.settings.iterations-2)for(const [layer,other] of this.layerPairs){
     if(this.stats.faceBudgetReached)break;
     separateLayers(layer,other,this.stats);
    }
    for(const layer of this.cloths)layer.solve(this,pass===0||pass===this.settings.iterations-1);
    if(this.settings.collisions&&pass>=this.settings.iterations-2&&!this.stats.edgeBudgetReached)
     Segments.cloth(contacts,this.stats,collisionAllowed,this.edgeWork);
   }
   for(const layer of this.cloths)layer.finish(this);
  }
  this.stats.steps++;
 }
 update(time,local,sampleAt=null){
  if(this.disposed)throw Error('Simulation fermée.');if(!Number.isFinite(time))throw Error('Horloge physique invalide.');
  const animation=hierarchy(this.bones,local),targets=this.targets(local,animation),delta=this.inputTime===null?0:time-this.inputTime;
  this.stats.stepsThisFrame=0;
  if(this.inputTime===null||delta< -1e-8||delta>this.maxBacklog+1e-8){
   this.reset(time,targets,this.inputTime===null?'initial':delta<0?'retour / boucle':'saut temporel');
  }else if(!this.continuous(targets,this.previousTargets)){
   this.reset(time,targets,'déplacement discontinu');
  }else if(delta>1e-8){
   // Keep the poses bracketing simulation time, not just the two latest render frames.
   // A paused timestamp never drains a debt: audio pause must also freeze the pose.
   this.frames.push({time,targets});
   if(time-this.simTime>this.maxBacklog+1e-8||this.frames.length>128){
    this.stats.overloadResets++;
    this.reset(time,targets,this.frames.length>128?'surcharge de poses en attente':'surcharge : retard supérieur à 1 s');
   }else{
    while(this.simTime+this.h<=time+1e-8&&this.stats.stepsThisFrame<this.maxStepsPerUpdate){
     const next=this.epoch+(++this.tickIndex)*this.h;
     while(this.frames.length>2&&this.frames[1].time<=next+1e-8)this.frames.shift();
     const first=this.frames[0],last=this.frames[1]||first;
     const current=Math.abs(next-last.time)<=1e-8?last:Math.abs(next-first.time)<=1e-8?first:null;
     let stepTargets=current?.targets;
     if(!stepTargets&&sampleAt){
      const pose=sampleAt(next);
      if(pose){
       stepTargets=this.targets(pose);
       this.stats.sampledSteps++;
      }else this.stats.poseFallbacks++;
     }
     if(!stepTargets){
      const alpha=last.time>first.time?clamp((next-first.time)/(last.time-first.time),0,1):1;
      stepTargets=first.targets.map((v,i)=>mix(v,last.targets[i],alpha));
     }
     // Two similar rendered endpoints can hide a teleport inside the clip.
     // Reset at the visible time, without applying the spurious impulse.
     if(sampleAt&&!this.continuous(stepTargets,this.lastStepTargets)){
      const completed=this.stats.stepsThisFrame;
      this.reset(time,targets,'déplacement discontinu entre deux images');
      this.stats.stepsThisFrame=completed;
      break;
     }
     this.tick(stepTargets);
     this.lastStepTargets=stepTargets;
     this.simTime=next;this.stats.stepsThisFrame++;
    }
    this.inputTime=time;this.previousTargets=targets;
    this.stats.backlogSeconds=Math.max(0,time-this.simTime);
    this.stats.maxBacklogSeconds=Math.max(this.stats.maxBacklogSeconds,this.stats.backlogSeconds);
    if(this.stats.backlogSeconds>=this.h-1e-8)this.stats.catchUpFrames++;
   }
  }
  const output=local.map(t=>({p:[...t.p],q:[...t.q]})),animated=animation.world,physical=new Map();
  for(const b of this.items){if(!b.invMass||b.info.bone<0||physical.has(b.info.bone))continue;let t=compose(b,inverse(b.offset));if(b.info.mode===2)t.p=[...animated[b.info.bone].p];physical.set(b.info.bone,mix(animated[b.info.bone],t,this.settings.strength));}
  const evaluated=[];for(const i of this.order){const parent=this.bones[i].parent,base=parent>=0?evaluated[parent]:{p:[0,0,0],q:[0,0,0,1]};if(physical.has(i)){evaluated[i]=physical.get(i);output[i]=compose(inverse(base),evaluated[i]);}else evaluated[i]=compose(base,output[i]);}
  // Undo the final skinning pose, including any bones driven by rigid bodies.
  if(this.cloth){
   this.clothPose=[];
   for(const [bone,target] of this.clothJoints)this.clothPose[target]=evaluated[bone];
  }
  return output;
 }
 dispose(){this.items.length=0;this.joints.length=0;this.springs.length=0;this.pivots.length=0;this.cloth=null;this.cloths.length=0;this.layerPairs.length=0;this.edges.length=0;this.edgeWork=null;this.edgeBodies.length=0;this.clothJoints.clear();this.lastStepTargets=this.previousTargets=null;this.frames.length=0;this.disposed=true;}
}
root.PulseSecondaryPhysics={World,normalize,inspect,projectSphere,collisionAllowed,hierarchy,math:{inverseInertia,response,add,sub,mul,rotate,compose,inverse,mix,rotationVector,rotationFromVector}};
if(typeof module!=='undefined')module.exports=root.PulseSecondaryPhysics;
})(typeof window!=='undefined'?window:globalThis);
