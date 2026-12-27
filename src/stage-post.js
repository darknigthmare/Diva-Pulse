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
uniform sampler2D image, glow;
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
vec3 bright(vec2 p){
    vec3 rgb=texture(image,p).rgb;
    float peak=max(rgb.r,max(rgb.g,rgb.b));
    return rgb*smoothstep(.64,.99,peak);
}
// Depth-only SSAO in world units. Reject distant geometry across silhouettes.
float occlusion(vec3 p,vec3 n){
    vec2 ray=vec2(.93,.37);
    float sum=0.;
    float radius=clamp(.24/length(p-eye),.003,.045);
    for(int i=0;i<8;i++){
        vec2 st=uv+ray*vec2(pixel.x/pixel.y,1.)*radius*(.18+.115*float(i));
        ray=mat2(-.7374,.6755,-.6755,-.7374)*ray;
        vec3 delta=position(st,texture(depth,st).r)-p;
        float d=length(delta);
        sum+=max(0.,dot(n,delta)/max(d,.001)-.14)*(1.-smoothstep(.04,.40,d));
    }
    return min(.38,sum*.16);
}
// Reflection on the two horizontal stage decks. Fade at the viewport edge
// and reject depth gaps instead of stretching an offscreen object.
vec3 reflection(vec3 p,vec3 n){
    if(n.y<.93 || min(abs(p.y-.04),abs(p.y+.075))>.008 || eye.y<=p.y) return vec3(0.);
    vec3 r=reflect(normalize(p-eye),vec3(0.,1.,0.));
    float previous=0.,lastT=0.;
    for(int i=1;i<=16;i++){
        float t=.05*float(i)+.026*float(i*i);
        vec4 q=vp*vec4(p+r*t,1.);
        if(q.w<=0.)break;
        vec2 st=q.xy/q.w*.5+.5;
        float edge=min(min(st.x,1.-st.x),min(st.y,1.-st.y));
        if(edge<=0.)break;
        vec3 hit=position(st,texture(depth,st).r);
        float gap=length(eye-p-r*t)-length(eye-hit);
        if(gap>0. && previous<=0. && gap<.15+.055*float(i) && hit.y>p.y+.035){
            // Refine a crossing in the original depth texture, stopping at silhouettes.
            float nearT=lastT,farT=t;
            for(int j=0;j<4;j++){
                float mid=(nearT+farT)*.5;
                vec3 probe=p+r*mid;
                vec4 projected=vp*vec4(probe,1.);
                vec2 at=projected.xy/projected.w*.5+.5;
                float z=texture(depth,at).r;
                if(projected.z/projected.w*.5+.5>z){farT=mid;st=at;}
                else nearT=mid;
            }
            hit=position(st,texture(depth,st).r);
            if(hit.y<p.y+.025 || length(p+r*farT-hit)>.18)break;
            float fade=smoothstep(.0,.065,edge)*(1.-smoothstep(3.,7.5,t));
            vec2 blur=vec2(0.,pixel.y*1.6);
            vec3 c=texture(image,st).rgb*.5+
                (texture(image,st+blur).rgb+texture(image,st-blur).rgb)*.25;
            return c*fade*(.065+.21*pow(1.-r.y,2.));
        }
        previous=gap;lastT=t;
    }
    return vec3(0.);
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
        float area=length(n);
        n/=max(area,.0000001);
        if(optics.x)base.rgb=antialias(base.rgb);
        if(optics.y && z<1.)base.rgb=lens(base.rgb,p);
        if(z<1. && area>.0000001){
            if(strength.y>0.)base.rgb*=1.-strength.y*occlusion(p,n);
            if(strength.z>0.)base.rgb+=strength.z*reflection(p,n);
        }
        vec3 halo=.35*strength.x*texture(glow,uv).rgb;
        frag=vec4(base.rgb+halo*(1.-base.rgb),base.a);
    }
}`;

class StagePost {
    constructor(gl){
        this.gl=gl;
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
            for(const key of ['pass','image','glow','depth','vp','inverseVP','eye','focus','optics','strength','pixel'])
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
        this.bytes=0;
    }
    resize(w,h){
        const gl=this.gl, current=this.targets[0];
        if(current?.w===w && current.h===h)return;
        this.release();
        // Keep the stage samplers (0–3) untouched. No readback in a frame.
        gl.activeTexture(gl.TEXTURE4);
        const attach=(format,slot,filter)=>{
            const texture=gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D,texture);
            gl.texStorage2D(gl.TEXTURE_2D,1,format,w,h);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,filter);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,filter);
            for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])
                gl.texParameteri(gl.TEXTURE_2D,axis,gl.CLAMP_TO_EDGE);
            gl.framebufferTexture2D(gl.FRAMEBUFFER,slot,gl.TEXTURE_2D,texture,0);
            this.bytes+=w*h*4;
            return texture;
        };
        try{
            for(let i=0;i<3;i++){
                const t={w,h,fbo:gl.createFramebuffer()};
                this.targets.push(t);
                gl.bindFramebuffer(gl.FRAMEBUFFER,t.fbo);
                t.color=attach(gl.RGBA8,gl.COLOR_ATTACHMENT0,gl.LINEAR);
                if(!i)t.depth=attach(gl.DEPTH_COMPONENT24,gl.DEPTH_ATTACHMENT,gl.NEAREST);
                if(!t.fbo||!t.color||(!i&&!t.depth)||gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)
                    throw Error('Cible de rendu haute qualité indisponible.');
                if(!i){w=Math.ceil(w/4);h=Math.ceil(h/4);}
            }
        } catch(e){this.release();throw e;}
        finally{
            gl.bindFramebuffer(gl.FRAMEBUFFER,null);
            gl.bindTexture(gl.TEXTURE_2D,null);
            gl.activeTexture(gl.TEXTURE0);
        }
    }
    compose(stage,vp,inverseVP,strength=stage.postWeights||[1,1,1],optics=[true,true]){
        const gl=this.gl,u=this.u,[scene,a,b]=this.targets;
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
        };
        gl.useProgram(this.program);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.BLEND);
        try{
            gl.uniform1i(u.image,4); gl.uniform1i(u.glow,5); gl.uniform1i(u.depth,6);
            gl.uniformMatrix4fv(u.vp,false,vp);
            gl.uniformMatrix4fv(u.inverseVP,false,inverseVP);
            gl.uniform3fv(u.eye,stage.eye);
            gl.uniform3fv(u.focus,stage.target);
            gl.uniform2i(u.optics,...optics);
            gl.uniform3fv(u.strength,strength);
            pass(0,scene,a);pass(1,a,b);pass(2,b,a);
            bind(5,a.color);bind(6,scene.depth);
            pass(3,scene,null);
        } finally{
            for(const slot of [4,5,6])bind(slot,null);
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
