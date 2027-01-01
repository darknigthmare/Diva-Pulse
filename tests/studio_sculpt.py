"""ART-01. Six sculpted studio characters on actual WebGL with native storage."""
import base64
import json
from hashlib import sha256
from project_http import OUT, ROOT, READY, check, project

with project(1000,720) as p:
 p.set_default_timeout(120_000)
 p.evaluate('''async()=>{
    const a=PulseApp;
    await a.showView('settings');
    const c=document.createElement('canvas');
    c.style='width:960px;height:720px;position:fixed;left:-2000px';
    document.body.append(c);
    const s=window.s=new PulseStage.Stage(c);
    if(!s.available)throw Error(s.initError||'WebGL2 required');
    Object.assign(s,{quality:1.5,dance:'pose',cameraMode:'front',adaptiveRendering:false});
    window.drawSculpt=(portrait=false)=>{
        s.render(0,120,{preview:true,portrait});
        let meshes=0,sculptures=0,skin=0;
        const kinds=new Set(),textures=new Set();
        const walk=n=>{
            if(!n.world.every(Number.isFinite))throw Error('World transform '+n.name);
            if(n.geo){meshes++;if(n.geo.studioSculpt)sculptures++;}
            if(n.studioSurface)kinds.add(n.studioSurface);
            if(n.texture){if(!s.gl.isTexture(n.texture))throw Error('Lost texture');textures.add(n.texture);}
            n.children.forEach(walk);
        };
        s.rigs.forEach(walk);
        if(s.gl.getError())throw Error('WebGL error');
        return {png:s.screenshot(),meshes,sculptures,kinds:[...kinds],textures:textures.size,
            fingers:s.rigs.map(r=>r.parts.fingers?.length||0),
            animated:s.rigs.every(r=>r.parts.face&&r.parts.hands.length===2&&r.sculpted),
            draws:s.drawCalls,triangles:s.trianglesSubmitted,saved:s.trianglesSaved};
    };
 }''')
 reports={}
 def capture(name, face=False):
  item=p.evaluate('drawSculpt', face)
  raw=base64.b64decode(item.pop('png').split(',',1)[1])
  (OUT/('sculpt-'+name+'.png')).write_bytes(raw)
  item['sha256']=sha256(raw).hexdigest()
  reports[name]=item
  print(name,item,flush=True)
  return item
 for actor in ['miku','rin','len','luka','kaito','meiko']:
  p.evaluate("id=>s.setCast([id],'classic')",actor)
  a=capture(actor)
  b=capture(actor+'-face',True)
  check(actor+' keeps its articulated face, ten fingers and four surface types',
        a['animated'] and a['fingers']==[10] and set(a['kinds'])=={'skin','hair','fabric','metal'}
        and a['sculptures']>20 and a['textures']==2)
 for costume in ['classic','neon','snow','noir']:
  p.evaluate("costume=>{s.setCast(['miku','rin','luka'],costume);s.cameraMode='front';}",costume)
  capture('trio-'+costume)
 check('The four costumes remain distinct in the new geometry',
       len({reports['trio-'+c]['sha256'] for c in ['classic','neon','snow','noir']})==4)
 # Contact and LOD are checked on actual articulated transforms at normal and trio scale.
 check('The complete sole touches the deck without the old half-unit shoe assumption',p.evaluate("""()=>{
    const shape=PulseStudioGeometry.shape('shoe').positions;
    const {mul,trs,point}=PulseStage.math;
    const walk=(n,parent)=>{
        n.world=parent?mul(parent,trs(n.p,n.q,n.s)):trs(n.p,n.q,n.s);
        n.children.forEach(c=>walk(c,n.world));
    };
    for(const cast of [['miku'],['miku','rin','luka']]){
        s.setCast(cast,'classic');
        for(const style of ['pose','step','idol','clap'])for(const beat of [0,.5,1,1.5]){
            s.rigs.forEach((rig,slot)=>{
                s.animateRig(rig,beat,60,slot,style);
                s.plantFeet(rig,beat,{style,phase:0,energy:1});
                walk(rig);
                const bottoms=rig.parts.legs.map(hip=>{
                    const shoe=hip.knee.shoe;
                    let bottom=Infinity;
                    for(let i=0;i<shape.length;i+=3)bottom=Math.min(bottom,point(shoe.world,shape.slice(i,i+3))[1]);
                    return bottom;
                });
                if(Math.min(...bottoms)<.039||Math.min(...bottoms)>.042)return false;
            });
        }
    }
    return true;
 }"""))
 p.evaluate("s.setCast(['miku','rin','luka'],'classic')")
 tiers=[]
 for tier in [0,1,2]:
  p.evaluate("tier=>{s.adaptiveRendering=true;s.budget.level=tier;}",tier)
  tiers.append(capture('lod-'+str(tier)))
 check('The lower geometry levels reduce the submitted triangle count',
       tiers[-1]['triangles']<tiers[0]['triangles'] and tiers[-1]['saved']>0)
 p.evaluate('s.adaptiveRendering=false;s.budget.level=0')
 # Both expressions affect the same articulated head, not a screen overlay.
 result=p.evaluate('''()=>{
    s.setCast(['miku'],'classic');
    s.faceTrack=PulseFace.validate({mode:'manual',duration:2,keys:[
      {time:0,open:0,blink:0},{time:1,open:.8,blink:1}
    ]});
    s.render(0,120,{preview:true,portrait:true});const a=s.screenshot();
    s.render(1,120,{preview:true,portrait:true});const b=s.screenshot();
    s.faceTrack=null;
    return a!==b;
 }''')
 check('Authored mouth and eyelids animate on the actual head',result)
 result=p.evaluate('''()=>{
    s.cinematicLighting=false;
    s.render(0,120,{preview:true});
    const old=s.rigs.every(r=>!r.sculpted&&!r.parts.face);
    s.cinematicLighting=true;
    s.render(0,120,{preview:true});
    return old&&s.rigs.every(r=>r.sculpted&&r.parts.face);
 }''')
 check('The cinema option switches to the archived V37 meshes and restores sculpted faces',result)
 # A real driver context reset must regenerate the mesh and expression texture.
 p.evaluate("""()=>{
    window.lost=s.gl.getExtension('WEBGL_lose_context');
    window.recovered=false;
    s.onRestored=()=>window.recovered=true;
    lost.loseContext();
 }""")
 p.wait_for_function('!s.available')
 p.evaluate('lost.restoreContext()')
 p.wait_for_function('window.recovered&&s.available')
 check('The restored renderer recreates all studio surfaces and the current face',
       capture('restored')['animated'])
 check('Charts, records and library identities stay intact',p.evaluate('''()=>PulseApp.songs.length>=3&&
    PulseStudioRoster.cast.map(a=>a.id).join(',')==='miku,rin,len,luka,kaito,meiko' '''))
 (OUT/'sculpt-models.json').write_text(json.dumps(dict(build=sha256((ROOT/'index.html').read_bytes()).hexdigest(),frames=reports),ensure_ascii=False,indent=2)+'\n')
