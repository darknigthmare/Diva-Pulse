/* Offscreen concert pass. The HUD is a separate canvas, never sampled here. */
(function(root){
'use strict';
const vertex=`#version 300 es
out vec2 uv;
void main(){
    uv=vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    gl_Position=vec4(uv*2.-1.,0.,1.);
}`;
const fragment=`#version 300 es
precision highp float;
in vec2 uv;
out vec4 frag;
uniform int pass;
uniform sampler2D image, glow, wideGlow;
uniform bool hdr, broad, contacts, compact;
uniform float contactGain;
uniform vec3 lightDir,stageTint;
uniform highp sampler2D depth;
uniform mat4 vp, inverseVP;
uniform vec3 eye, strength;
uniform vec2 pixel;
uniform vec3 focus;
uniform bvec2 optics;
vec3 position(vec2 p,float z){
    vec4 world=inverseVP*vec4(vec3(p,z)*2.-1.,1.);
    return world.xyz/world.w;
}
vec3 filmic(vec3 c){
    // Accumulate all radiance before the one display transfer.
    vec3 x=max(c,vec3(0.))*.82;
    x=clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);
    return mix(12.92*x,1.055*pow(x,vec3(1./2.4))-.055,step(.0031308,x));
}
vec3 bright(vec2 p){
    vec3 rgb=texture(image,p).rgb;
    float peak=max(rgb.r,max(rgb.g,rgb.b));
    if(!hdr)return rgb*smoothstep(.64,.99,peak);
    // Soft knee in linear light. Luminance alone loses saturated LEDs.
    float l=max(.78*peak,dot(rgb,vec3(.2126,.7152,.0722)));
    float x=clamp(l-.62,0.,.68);
    float excess=max(l-.96,x*x/1.36);
    return min(rgb,vec3(24.))*(excess/max(l,.0001));
}
float border(vec2 st){
    return min(min(st.x,1.-st.x),min(st.y,1.-st.y));
}
// Reconstruct a normal using the closer neighbour on each axis. A single
// derivative across a silhouette can otherwise join the cheek to the sky.
vec3 slope(vec2 offset,vec3 p){
    vec2 a=uv+offset,b=uv-offset;
    vec3 dp=position(a,texture(depth,a).r)-p;
    vec3 dm=p-position(b,texture(depth,b).r);
    return dot(dp,dp)<dot(dm,dm)?dp:dm;
}
float occlusion(vec3 p,vec3 n){
    vec2 ray=vec2(.93,.37);
    float sum=0.;
    float radius=clamp(.24/length(p-eye),.003,.045);
    int taps=compact?8:12;
    for(int i=0;i<12;i++){
        if(i>=taps)break;
        vec2 st=uv+ray*vec2(pixel.x/pixel.y,1.)*radius*(.16+.84*float(i+1)/float(taps));
        ray=mat2(-.7374,.6755,-.6755,-.7374)*ray;
        if(border(st)<0.)continue;
        float z=texture(depth,st).r;
        if(z>=1.)continue;
        vec3 delta=position(st,z)-p;
        float d=length(delta);
        sum+=max(0.,dot(n,delta)/max(d,.001)-.14)*(1.-smoothstep(.04,.40,d));
    }
    return min(.38,sum*1.28/float(taps));
}
// Short screen-space shadow towards the same light used by the depth map.
// Offset along the surface normal, bound blocker thickness in world units
// and fade at the last samples to avoid a hard horizon on the floor.
float contact(vec3 p,vec3 n){
    float facing=dot(n,lightDir);
    if(facing<=.08)return 0.;
    vec3 start=p+n*clamp(.003+.001*length(p-eye),.004,.022);
    float shadow=0.;
    int taps=compact?5:9;
    for(int i=1;i<=9;i++){
        if(i>taps)break;
        float u=float(i)/float(taps),dist=.012+.42*u*u;
        vec3 probe=start+lightDir*dist;
        vec4 q=vp*vec4(probe,1.);
        if(q.w<=0.)break;
        vec2 st=q.xy/q.w*.5+.5;
        float edge=border(st);
        if(edge<0.)break;
        float z=texture(depth,st).r;
        if(z>=q.z/q.w*.5+.5)continue;
        vec3 hit=position(st,z);
        float gap=length(probe-hit);
        float blocker=smoothstep(.003,.012,gap)*(1.-smoothstep(.07,.22,gap));
        shadow=max(shadow,blocker*(1.-smoothstep(.10,.44,dist))*smoothstep(0.,.025,edge));
    }
    return .44*shadow*smoothstep(.08,.38,facing);
}
vec3 reflection(vec3 p,vec3 n){
    if(n.y<.93 || min(abs(p.y-.04),abs(p.y+.075))>.008 || eye.y<=p.y) return vec3(0.);
    vec3 r=reflect(normalize(p-eye),vec3(0.,1.,0.));
    float rough=p.y<0.?.56:.26;
    float fresnel=.063+.27*pow(1.-clamp(r.y,0.,1.),3.);
    // A broad analytic environment lobe replaces reflections that leave
    // the frame. It has no history, so a seek cannot leave a ghost image.
    float glint=pow(max(0.,dot(r,lightDir)),mix(80.,16.,rough));
    vec3 sky=(stageTint*stageTint)*(.012+.028*max(0.,r.y))+.45*glint;
    vec3 fallback=sky*fresnel;
    float previous=0.,lastT=0.;
    int taps=compact?12:22;
    for(int i=1;i<=22;i++){
        if(i>taps)break;
        float u=float(i)/float(taps);
        float t=.66*u+7.*u*u;
        vec4 q=vp*vec4(p+r*t,1.);
        if(q.w<=0.)break;
        vec2 st=q.xy/q.w*.5+.5;
        float edge=border(st);
        if(edge<=0.)break;
        float z=texture(depth,st).r;
        vec3 hit=position(st,z);
        float gap=length(eye-p-r*t)-length(eye-hit);
        if(gap>0. && previous<=0. && gap<.15+.95*u && hit.y>p.y+.035){
            float nearT=lastT,farT=t;
            for(int j=0;j<5;j++){
                float mid=(nearT+farT)*.5;
                vec4 projected=vp*vec4(p+r*mid,1.);
                vec2 at=projected.xy/projected.w*.5+.5;
                if(projected.z/projected.w*.5+.5>texture(depth,at).r){farT=mid;st=at;}
                else nearT=mid;
            }
            hit=position(st,texture(depth,st).r);
            float error=length(p+r*farT-hit);
            if(hit.y<p.y+.025 || error>.18)break;
            float fade=smoothstep(0.,.065,edge)*(1.-smoothstep(3.,7.5,t))*(1.-smoothstep(.05,.18,error));
            vec2 blur=pixel*rough*(1.9+min(5.,t*1.4));
            vec3 c=texture(image,st).rgb*.4+
                (texture(image,st+blur).rgb+texture(image,st-blur).rgb+
                 texture(image,st+vec2(-blur.x,blur.y)).rgb+texture(image,st+vec2(blur.x,-blur.y)).rgb)*.15;
            return mix(fallback,c*fresnel*(1.-.33*rough),fade);
        }
        previous=gap;lastT=t;
    }
    return fallback;
}
// Single-sample depth targets do not inherit canvas MSAA. Smooth high
// contrast edges along their local tangent before adding the light veil.
vec3 antialias(vec3 base){
    vec2 h=pixel;
    vec3 lum=vec3(.299,.587,.114);
    float a=dot(texture(image,uv-h).rgb,lum);
    float b=dot(texture(image,uv+vec2(h.x,-h.y)).rgb,lum);
    float c=dot(texture(image,uv+vec2(-h.x,h.y)).rgb,lum);
    float d=dot(texture(image,uv+h).rgb,lum);
    float center=dot(base,lum);
    float low=min(center,min(min(a,b),min(c,d)));
    float high=max(center,max(max(a,b),max(c,d)));
    if(high-low<max(.04,high*.10))return base;
    vec2 dir=vec2(c+d-a-b,a+c-b-d);
    float bias=max(.008,(a+b+c+d)*.03125);
    dir=pixel*clamp(dir/(min(abs(dir.x),abs(dir.y))+bias),vec2(-6.),vec2(6.));
    vec3 inner=(texture(image,uv+dir/6.).rgb+texture(image,uv-dir/6.).rgb)*.5;
    vec3 outer=inner*.5+(texture(image,uv+dir*.5).rgb+texture(image,uv-dir*.5).rgb)*.25;
    float luma=dot(outer,lum);
    return mix(base,(luma<low||luma>high)?inner:outer,.85);
}
// Signed distance to a focus plane through the camera target. Reject samples
// across depth discontinuities so the foreground stays sharp against the haze.
vec3 lens(vec3 base,vec3 p){
    vec3 axis=focus-eye;
    float focal=max(.1,length(axis));
    axis/=focal;
    float dist=dot(p-eye,axis);
    float radius=smoothstep(.15,.80,abs(dist-focal)/focal)*min(3.,.004/pixel.y);
    if(radius<.35)return base;
    vec3 sum=base;
    float total=1.;
    vec2 delta=vec2(1.,0.);
    for(int i=0;i<8;i++){
        vec2 st=uv+delta*pixel*radius;
        delta=mat2(.707107,.707107,-.707107,.707107)*delta;
        float z=texture(depth,st).r;
        float other=dot(position(st,z)-eye,axis);
        float w=1.-smoothstep(.06,.18,abs(dist-other)/max(.1,dist));
        sum+=texture(image,st).rgb*w;
        total+=w;
    }
    return sum/total;
}
void main(){
    if(pass==0){
        vec2 d=pixel;
        frag=vec4(.25*(bright(uv+d)+bright(uv-d)+bright(uv+vec2(-d.x,d.y))+bright(uv+vec2(d.x,-d.y))),1.);
    }else if(pass==4){
        vec2 d=pixel*.65;
        frag=vec4((texture(image,uv+d).rgb+texture(image,uv-d).rgb+
            texture(image,uv+vec2(-d.x,d.y)).rgb+texture(image,uv+vec2(d.x,-d.y)).rgb)*.25,1.);
    }else if(pass<3){
        vec2 d=pass==1?vec2(pixel.x,0.):vec2(0.,pixel.y);
        vec3 c=texture(image,uv).rgb*.227027;
        c+=(texture(image,uv+d*1.384615).rgb+texture(image,uv-d*1.384615).rgb)*.316216;
        c+=(texture(image,uv+d*3.230769).rgb+texture(image,uv-d*3.230769).rgb)*.070270;
        frag=vec4(c,1.);
    }else{
        vec4 base=texture(image,uv);

        float z=texture(depth,uv).r;
        vec3 p=position(uv,z);
        vec3 n=cross(dFdx(p),dFdy(p));
        if(!compact&&z<1.)n=cross(slope(vec2(pixel.x,0.),p),slope(vec2(0.,pixel.y),p));
        float area=length(n);
        n/=max(area,.0000001);
        if(optics.x)base.rgb=antialias(base.rgb);
        if(optics.y && z<1.)base.rgb=lens(base.rgb,p);
        if(z<1. && area>.0000001){
            if(strength.y>0.)base.rgb*=1.-strength.y*occlusion(p,n);
            if(contacts)base.rgb*=1.-contactGain*contact(p,n);
            if(strength.z>0.)base.rgb+=strength.z*reflection(p,n);
        }
        vec3 halo=strength.x*texture(glow,uv).rgb;
        if(hdr){
            if(broad)halo=mix(halo,strength.x*texture(wideGlow,uv).rgb,.42);
            frag=vec4(filmic(base.rgb+.28*halo),base.a);
        }else frag=vec4(base.rgb+.35*halo*(1.-base.rgb),base.a);
    }
}`;

class StagePost {
    constructor(gl){
        this.gl=gl;
        this.supported=!!(gl.getExtension('EXT_color_buffer_float')||gl.getExtension('EXT_color_buffer_half_float'));
        this.hdr=false;this.fallback='';this.calls=0;
        this.program=gl.createProgram();
        try{
            for(const [kind,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
                const shader=gl.createShader(kind);
                try{
                    gl.shaderSource(shader,source);
                    gl.compileShader(shader);
                    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
                    gl.attachShader(this.program,shader);
                } finally {gl.deleteShader(shader);}
            }
            gl.linkProgram(this.program);
            if(!gl.getProgramParameter(this.program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(this.program));
            this.u={};
            for(const key of ['pass','image','glow','wideGlow','depth','hdr','broad','lightDir','stageTint','contacts','contactGain','compact','vp','inverseVP','eye','focus','optics','strength','pixel'])
                this.u[key]=gl.getUniformLocation(this.program,key);
        } catch(e){gl.deleteProgram(this.program);throw e;}
        this.targets=[];
        this.bytes=0;
    }
    release(){
        const gl=this.gl;
        for(const t of this.targets){
            gl.deleteFramebuffer(t.fbo);
            gl.deleteTexture(t.color);
            if(t.depth)gl.deleteTexture(t.depth);
        }
        this.targets.length=0;
        this.bytes=0;this.hdr=false;this.calls=0;
    }
    resize(w,h,{hdr=true,compact=false}={}){
        if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w*h>2560*1440)
            throw Error('Définition de concert hors limites.');
        const gl=this.gl,current=this.targets[0];
        if(current?.w===w&&current.h===h&&this.requested===hdr&&this.compact===compact)return;
        this.release();
        this.requested=hdr;this.compact=compact;
        this.fallback='';
        const limit=(compact?14:56)*1048576;
        // RGBA16F (not RGBA32F) is filterable and blendable under WebGL 2
        // once a half-float colour attachment can be rendered to.
        const floating=hdr&&this.supported&&StagePost.bytesFor(w,h,true,!compact)<=limit;
        if(hdr&&!floating)this.fallback=this.supported?'budget mémoire':'format flottant indisponible';
        if(StagePost.bytesFor(w,h,false,false)>limit)throw Error('Budget des cibles de concert dépassé.');
        try{
            gl.activeTexture(gl.TEXTURE4);
            if(floating){
                try{this.allocate(w,h,true,!compact);return;}
                catch(e){
                    this.release();
                    if(gl.isContextLost())throw e;
                    this.fallback='cible 16 bits refusée';
                }
            }
            this.allocate(w,h,false,false);
        }catch(e){this.release();throw e;}
        finally{
            gl.bindFramebuffer(gl.FRAMEBUFFER,null);
            gl.bindTexture(gl.TEXTURE_2D,null);
            gl.activeTexture(gl.TEXTURE0);
        }
    }
    static bytesFor(w,h,hdr,broad){
        const colour=hdr?8:4,pixels=k=>Math.ceil(w/k)*Math.ceil(h/k);
        return (colour+4)*w*h+2*colour*(pixels(4)+(broad?pixels(8):0));
    }
    allocate(width,height,hdr,broad){
        const gl=this.gl;
        this.hdr=hdr;
        const attach=(t,depth)=>{
            const texture=gl.createTexture();
            if(!texture)throw Error('Mémoire de texture indisponible.');
            t[depth?'depth':'color']=texture;
            const format=depth?gl.DEPTH_COMPONENT24:hdr?gl.RGBA16F:gl.RGBA8;
            const slot=depth?gl.DEPTH_ATTACHMENT:gl.COLOR_ATTACHMENT0;
            const filter=depth?gl.NEAREST:gl.LINEAR;
            gl.bindTexture(gl.TEXTURE_2D,texture);
            gl.texStorage2D(gl.TEXTURE_2D,1,format,t.w,t.h);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,filter);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,filter);
            for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])
                gl.texParameteri(gl.TEXTURE_2D,axis,gl.CLAMP_TO_EDGE);
            gl.framebufferTexture2D(gl.FRAMEBUFFER,slot,gl.TEXTURE_2D,texture,0);
            this.bytes+=t.w*t.h*(hdr&&!depth?8:4);
        };
        for(const scale of broad?[1,4,4,8,8]:[1,4,4]){
            const t={w:Math.ceil(width/scale),h:Math.ceil(height/scale),fbo:gl.createFramebuffer()};
            if(!t.fbo)throw Error('Mémoire de framebuffer indisponible.');
            this.targets.push(t);
            gl.bindFramebuffer(gl.FRAMEBUFFER,t.fbo);
            attach(t,false);
            if(scale===1)attach(t,true);
            if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)
                throw Error('Cible de rendu haute qualité indisponible.');
        }
    }
    compose(stage,vp,inverseVP,strength=stage.postWeights||[1,1,1],optics=[true,true]){
        const gl=this.gl,u=this.u,[scene,a,b,c,d]=this.targets;
        this.calls=0;
        const bind=(unit,texture)=>{
            gl.activeTexture(gl.TEXTURE0+unit);
            gl.bindTexture(gl.TEXTURE_2D,texture);
        };
        const pass=(index,from,to)=>{
            gl.bindFramebuffer(gl.FRAMEBUFFER,to?.fbo||null);
            gl.viewport(0,0,to?.w||scene.w,to?.h||scene.h);
            gl.uniform1i(u.pass,index);
            gl.uniform2f(u.pixel,1/from.w,1/from.h);
            bind(4,from.color);
            gl.drawArrays(gl.TRIANGLES,0,3);
            this.calls++;
        };
        gl.useProgram(this.program);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.BLEND);
        try{
            gl.uniform1i(u.image,4); gl.uniform1i(u.glow,5); gl.uniform1i(u.depth,6);
            gl.uniform1i(u.wideGlow,8);
            gl.uniform1i(u.hdr,this.hdr);
            gl.uniform1i(u.broad,!!c);
            gl.uniform1i(u.compact,this.compact);
            gl.uniform3fv(u.lightDir,stage.vmdDirection||[-1/3,2/3,2/3]);
            gl.uniform3fv(u.stageTint,stage.concertTint||[.4,.85,.98]);
            gl.uniform1i(u.contacts,stage.contactShadows!==false&&!!stage.shadow);
            gl.uniform1f(u.contactGain,stage.contactGain??1);
            gl.uniformMatrix4fv(u.vp,false,vp);
            gl.uniformMatrix4fv(u.inverseVP,false,inverseVP);
            gl.uniform3fv(u.eye,stage.eye);
            gl.uniform3fv(u.focus,stage.target);
            gl.uniform2i(u.optics,...optics);
            gl.uniform3fv(u.strength,strength);
            if(strength[0]>0){
                pass(0,scene,a);pass(1,a,b);pass(2,b,a);
                if(c){pass(4,a,c);pass(1,c,d);pass(2,d,c);}
            }
            bind(5,a.color);bind(6,scene.depth);bind(8,c?.color||a.color);
            pass(3,scene,null);
        } finally{
            for(const slot of [4,5,6,8])bind(slot,null);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindFramebuffer(gl.FRAMEBUFFER,null);
            gl.viewport(0,0,scene.w,scene.h);
            gl.enable(gl.BLEND);
            gl.enable(gl.DEPTH_TEST);
            gl.useProgram(stage.program);
        }
    }
}
root.PulseStagePost=StagePost;
})(globalThis);
