/* ART-02 / ART-05. A single full-screen triangle, no textures or external assets.
 * Star fields repeat after a whole revolution. Light is linear until the final pass. */
(function(root){
    'use strict';
    const vertex=`#version 300 es
precision highp float;
uniform mat4 view;
uniform vec2 lens;
out vec3 ray;
void main(){
    vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.;
    ray=transpose(mat3(view))*vec3(p*lens,-1.);
    gl_Position=vec4(p,.9999999,1.);
}`;

    const fragment=`#version 300 es
precision highp float;
in vec3 ray;
uniform bool hdr;
uniform int look;
uniform vec4 sky;
out vec4 frag;
const float TAU=6.28318530718;
float hash(vec2 p){
    vec3 n=fract(vec3(p.xyx)*vec3(.1031,.11369,.13787));
    n+=dot(n,n.yzx+19.19);
    return fract((n.x+n.y)*n.z);
}
float band(float x,float edge,float width){
    return 1.-smoothstep(edge-width,edge+width,abs(x));
}
float stars(float a,float y,float repeat,float phase){
    vec2 cell=vec2(a*repeat/TAU,y*repeat/TAU);
    vec2 key=floor(cell);
    key.x=mod(key.x,repeat);
    float s=hash(key);
    vec2 pos=.15+.70*vec2(hash(key+12.),hash(key+32.));
    float size=clamp(sky.z*repeat/TAU,.018,.12);
    float r=length(fract(cell)-pos);
    float spot=band(r,.014+s*.025,size);
    return step(.65,s)*spot*(.33+.14*sin(phase+s*TAU));
}
vec3 lagune(float a,float y,float t){
    float px=sky.z;
    float wave=.007*sin(17.*a+2.*t)+.018*sin(6.*a-t);
    float arc=sin(a*3.+1.2);
    float ridge=.02+.016*arc+.014*sin(9.*a)+.009*sin(25.*a);
    float island=.024+.027*sin(a*5.)+.014*sin(17.*a)+.009*sin(34.*a);
    vec3 tide=vec3(.013,.32,.34);
    vec3 blue=vec3(.019,.065,.20);
    vec3 c=vec3(.0018,.006,.02)+blue*exp(-abs(y)*5.);
    c+=tide*(.64+.31*arc)*exp(-abs(y)*15.);
    c+=stars(a,y,224.,t)*vec3(.64,.90,1.)*smoothstep(.045,.15,y);
    vec2 moon=vec2(2.*sin((a+.25-.5*TAU)*.5),y-.133);
    float r=length(moon);
    c+=vec3(.18,.56,.63)*exp(-20.*r);
    c+=vec3(.38,.76,.76)*(band(r,.034,px)+.28*band(r-.046,.0008,px));
    c=mix(c,vec3(.015,.081,.123),1.-smoothstep(ridge-px,ridge+px,y));
    c=mix(c,vec3(.005,.028,.050),1.-smoothstep(island-px,island+px,y));
    if(y<0.){
        float reflection=sin(224.*y+3.*t+wave*104.);
        float path=exp(-19.*abs(moon.x+wave*.85))*smoothstep(-.4,.15,reflection);
        float ripples=smoothstep(.35,1.,reflection)*(.53+.33*sin(31.*a+80.*y));
        c=vec3(.003,.012,.031)+exp(y*15.)*(blue*.61+tide*(path+ripples*.24));
    }
    return c;
}
vec3 braise(float a,float y,float t){
    float px=sky.z;
    float az=2.*sin((a-.27-.5*TAU)*.5);
    float distanceToSun=length(vec2(az,y-.109));
    vec3 gold=vec3(1.,.51,.114);
    vec3 fire=vec3(.67,.052,.025);
    vec3 c=vec3(.018,.004,.021)+fire*.54*exp(-abs(y)*9.);
    c+=gold*.49*exp(-distanceToSun*9.);
    float mask=smoothstep(-.4,.12,cos(392.*y))+smoothstep(.094,.1,y);
    c+=gold*band(distanceToSun,.059,px)*min(mask,1.);
    float blocks=a*96./TAU;
    float h=.022+.071*hash(vec2(mod(floor(blocks),96.),8.));
    float jagged=.69+.31*abs(sin(a*7.));
    float roof=h*jagged;
    vec3 city=vec3(.038,.006,.022)+fire*.036*step(.5,fract(blocks));
    city+=gold*.64*band(fract(blocks)-.17,.014,.017)*step(.019,y);
    city+=fire*.73*band(y-roof,.001,px);
    c=mix(c,city,1.-smoothstep(roof-px,roof+px,y));
    float tier=abs(sin(16.*a))*.017;
    c=mix(c,vec3(.009,.002,.013)+fire*.33*exp(-abs(y-tier)*43.),1.-smoothstep(.0,.024,y-tier));
    c+=gold*.8*stars(a,y-.015*sin(t),139.,t*2.);
    return c;
}
vec3 aurore(float a,float y,float t){
    float px=sky.z;
    float x=8.*a;
    float fold=sin(3.*a+t);
    float height=.13+.067*fold+.016*sin(19.*a+2.*t);
    float r=y-height;
    vec3 violet=vec3(.23,.059,.42);
    vec3 polar=vec3(.087,.64,.41);
    vec3 c=vec3(.005,.008,.036)+violet*.36*exp(-abs(y)*7.);
    float filament=.6+.19*sin(142.*a+4.*fold)+.09*sin(411.*a+3.*fold);
    float veil=exp(-abs(r)*10.)*smoothstep(-.017,.015,r)*filament;
    c+=mix(violet,polar,.5+.49*sin(x+.6+fold))*veil;
    c+=polar*.23*exp(-abs(r+.009)*86.);
    c+=vec3(.72,.80,.85)*stars(a,y,302.,t)*smoothstep(.02,.07,y);
    float ridge=.023+.04*abs(sin(x+.5))+.014*abs(sin(x*5.));
    float peak=.011+.041*abs(sin(5.*a-.24))+.010*abs(sin(x*3.));
    c=mix(c,vec3(.039,.032,.097),1.-smoothstep(ridge-px,ridge+px,y));
    c=mix(c,vec3(.008,.010,.042),1.-smoothstep(peak-px,peak+px,y));
    c+=violet*.46*exp(-abs(y-peak)*119.);
    c+=polar*.30*exp(-abs(y)*88.)*(.65+.35*fold);
    return c;
}
vec3 landscape(){
    vec3 d=normalize(ray);
    float azimuth=dot(d.xz,d.xz)>1e-8?atan(d.x,-d.z)+sky.w:0.;
    float y=d.y+sky.y;
    float phase=sky.x;
    if(look==1)return lagune(azimuth,y,phase);
    if(look==2)return braise(azimuth,y,phase);
    return aurore(azimuth,y,phase);
}`;

    const modes={lagune:1,braise:2,aurore:3};

    // Reuse the stage's transfer function in the 8-bit path. The HDR target
    // receives radiance and applies the same film curve only during composition.
    function create(gl,film){
        const program=gl.createProgram();
        const output=`void main(){
    vec3 light=landscape();
    frag=vec4(hdr?light:filmic(light),1.);
}`;
        try{
            for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment+film+output]]){
                const shader=gl.createShader(type);
                try{
                    gl.shaderSource(shader,source);
                    gl.compileShader(shader);
                    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
                    gl.attachShader(program,shader);
                } finally {gl.deleteShader(shader);}
            }
            gl.linkProgram(program);
            if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
            const loc=name=>gl.getUniformLocation(program,name);
            const view=loc('view'), lens=loc('lens'), sky=loc('sky'), hdr=loc('hdr'), look=loc('look');
            return {
                draw(stage,cue,matrix,fov,aspect,linear){
                    const tan=Math.tan(fov*.5);
                    gl.useProgram(program);
                    gl.depthMask(false);
                    try {
                        gl.uniformMatrix4fv(view,false,matrix);
                        gl.uniform2f(lens,aspect*tan,tan);
                        gl.uniform4f(sky,cue.cycle*2*Math.PI,Math.min(.33,Math.max(0,stage.eye[1]/25)),
                            2*tan/stage.canvas.height,((stage.venue.seed??37)%19-9)*.006);
                        gl.uniform1i(look,modes[cue.id]);
                        gl.uniform1i(hdr,linear?1:0);
                        gl.drawArrays(gl.TRIANGLES,0,3);
                    } finally {
                        gl.depthMask(true);
                        gl.useProgram(stage.program);
                    }
                },
                release(){gl.deleteProgram(program);}
            };
        } catch(e) {
            gl.deleteProgram(program);
            throw e;
        }
    }

    root.PulseHorizon={create};
})(typeof globalThis!=='undefined'?globalThis:this);
