/* Dependency-free WebGL2 stage, hierarchical character rigs, embedded GLB 2 loader. */
(function (root) {
    'use strict';
    const C = root.PulseCore;
    const MeshLOD=root.PulseMeshLOD||(typeof require==='function'?require('./mesh-lod.js'):null);
    const Resources=root.PulseResources||(typeof require==='function'?require('./scene-resources.js'):null);
    const Direction=root.PulseStageDirection||(typeof require==='function'?require('./stage-direction.js'):null);
    const Layout=root.PulseStageLayout||(typeof require==='function'?require('./stage-layout.js'):null);
    const Worlds=root.PulseStageWorlds||(typeof require==='function'?require('./stage-worlds.js'):null);
    root.PulseHouse ||= typeof require==='function'?require('./concert-house.js'):null;
    root.PulseCameraBounds ||= typeof require==='function'?require('./camera-bounds.js'):null;
    root.PulsePath ||= typeof require==='function'?require('./stage-path.js'):null;
    root.PulseSkinning ||= typeof require==='function'?require('./skinning.js'):null;
    root.PulseSkeleton ||= typeof require==='function'?require('./skeleton.js'):null;
    const I = () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    function mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++)
        for (let r = 0; r < 4; r++)
            o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; }
    function trs(p = [0, 0, 0], q = [0, 0, 0, 1], s = [1, 1, 1]) { let [x, y, z, w] = q, x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2; return new Float32Array([(1 - yy - zz) * s[0], (xy + wz) * s[0], (xz - wy) * s[0], 0, (xy - wz) * s[1], (1 - xx - zz) * s[1], (yz + wx) * s[1], 0, (xz + wy) * s[2], (yz - wx) * s[2], (1 - xx - yy) * s[2], 0, ...p, 1]); }
    function quatEuler(x = 0, y = 0, z = 0) { let c1 = Math.cos(x / 2), c2 = Math.cos(y / 2), c3 = Math.cos(z / 2), s1 = Math.sin(x / 2), s2 = Math.sin(y / 2), s3 = Math.sin(z / 2); return [s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 + s1 * s2 * c3, c1 * c2 * c3 - s1 * s2 * s3]; }
    function inv(a) { const rows = Array.from({ length: 4 }, (_, r) => [a[r], a[4 + r], a[8 + r], a[12 + r], ...Array.from({ length: 4 }, (_, c) => c === r ? 1 : 0)]); for (let c = 0; c < 4; c++) {
        let pivot = c;
        for (let r = c + 1; r < 4; r++)
            if (Math.abs(rows[r][c]) > Math.abs(rows[pivot][c]))
                pivot = r;
        [rows[c], rows[pivot]] = [rows[pivot], rows[c]];
        let d = rows[c][c];
        if (Math.abs(d) < 1e-10)
            return I();
        for (let j = 0; j < 8; j++)
            rows[c][j] /= d;
        for (let r = 0; r < 4; r++)
            if (r !== c) {
                let v = rows[r][c];
                for (let j = 0; j < 8; j++)
                    rows[r][j] -= v * rows[c][j];
            }
    } const out = I(); for (let r = 0; r < 4; r++)
        for (let c = 0; c < 4; c++)
            out[c * 4 + r] = rows[r][4 + c]; return out; }
    const vsub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = a => { let l = Math.hypot(...a) || 1; return a.map(v => v / l); };
    function lookAt(eye, target, up=[0,1,0]) { let z = norm(vsub(eye, target)), x = norm(cross(up, z)), y = cross(z, x); return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]); }
    function perspective(fov, aspect, near = .1, far = 150) { let f = 1 / Math.tan(fov / 2); return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]); }
    function cameraProjection(camera,aspect,far=150){
        if(!camera?.orthographic)return perspective(camera?.fov??.64,aspect,.1,far);
        const scale=1/camera.orthographic;
        return new Float32Array([scale/aspect,0,0,0, 0,scale,0,0, 0,0,-2/(far-.1),0, 0,0,-(far+.1)/(far-.1),1]);
    }
    function mmdCameraPose(worldMatrix,c){
        // Negative MMD distances put the camera in front of the performer.
        // Rotate the camera's up axis too, including the authored roll.
        const [cx,cy,cz]=c.rot.map(Math.cos),[sx,sy,sz]=c.rot.map(Math.sin);
        const dir=[-sy*cx,sx,-cy*cx],axis=[-cy*sz+sy*sx*cz,cx*cz,sy*sz+cy*sx*cz];
        const target=point(worldMatrix,c.pos),distance=Math.abs(c.distance)<.001?-.001:c.distance;
        const eye=point(worldMatrix,c.pos.map((v,i)=>v+dir[i]*distance));
        const up=norm(vsub(point(worldMatrix,axis),point(worldMatrix,[0,0,0])));
        const fov=C.clamp(c.fov||45,15,100)*Math.PI/180;
        const orthographic=c.perspective===false?Math.max(.05,Math.tan(fov/2)*Math.hypot(...vsub(eye,target))):0;
        return {eye,target,up,fov,orthographic};
    }
    function point(m, v) { return [m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12], m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13], m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]]; }
    function slerp(a, b, t) { let d = dot(a, b); if (d < 0) {
        b = b.map(v => -v);
        d = -d;
    } if (d > .9999995)
        return norm(a.map((v, i) => v + (b[i] - v) * t)); let angle = Math.acos(Math.min(1, d)), s = Math.sin(angle); return a.map((v, i) => (Math.sin((1 - t) * angle) * v + Math.sin(t * angle) * b[i]) / s); }
    const rgb = (hex) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
    const qmul=(a,b)=>[a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];
    function node(name = '', p = [0, 0, 0], s = [1, 1, 1]) { return { name, p: [...p], q: [0, 0, 0, 1], s: [...s], children: [], world: I() }; }
    function add(parent, child) { parent.children.push(child); child.parent = parent; return child; }
    function world(n, parent = I()) { if(n.skipWhenHidden&&n.hidden)return; n.world = mul(parent, n.matrix || trs(n.p, n.q, n.s)); for (const ch of n.children)
        world(ch, n.world); }
    function geometry(kind) {
        if(kind.startsWith('ceramic'))return root.PulseEnsemble.shell(kind);
        let p = [], n = [], uv = [], idx = [];
        function vert(x, y, z, nx, ny, nz, u = 0, v = 0) { p.push(x, y, z); n.push(nx, ny, nz); uv.push(u, v); }
        if (kind === 'box') {
            const faces = [[[1, 0, 0], [[.5, -.5, .5], [.5, -.5, -.5], [.5, .5, -.5], [.5, .5, .5]]], [[-1, 0, 0], [[-.5, -.5, -.5], [-.5, -.5, .5], [-.5, .5, .5], [-.5, .5, -.5]]], [[0, 1, 0], [[-.5, .5, .5], [.5, .5, .5], [.5, .5, -.5], [-.5, .5, -.5]]], [[0, -1, 0], [[-.5, -.5, -.5], [.5, -.5, -.5], [.5, -.5, .5], [-.5, -.5, .5]]], [[0, 0, 1], [[-.5, -.5, .5], [.5, -.5, .5], [.5, .5, .5], [-.5, .5, .5]]], [[0, 0, -1], [[.5, -.5, -.5], [-.5, -.5, -.5], [-.5, .5, -.5], [.5, .5, -.5]]]];
            for (const [normal, vs] of faces) {
                let a = p.length / 3;
                vs.forEach((v, i) => vert(...v, ...normal, i % 2, i > 1 ? 1 : 0));
                idx.push(a, a + 1, a + 2, a, a + 2, a + 3);
            }
        }
        else if (kind === 'sphere' || kind==='orb' || kind==='pebble') {
            let rings = kind==='pebble'?5:kind==='orb'?10:18, segments = kind==='pebble'?8:kind==='orb'?14:24;
            for (let y = 0; y <= rings; y++) {
                let a = y / rings * Math.PI;
                for (let x = 0; x <= segments; x++) {
                    let b = x / segments * Math.PI * 2, nx = Math.sin(a) * Math.cos(b), ny = Math.cos(a), nz = Math.sin(a) * Math.sin(b);
                    vert(nx * .5, ny * .5, nz * .5, nx, ny, nz, x / segments, y / rings);
                }
            }
            for (let y = 0; y < rings; y++)
                for (let x = 0; x < segments; x++) {
                    let a = y * (segments + 1) + x, b = a + segments + 1;
                    idx.push(a, b, a + 1, b, b + 1, a + 1);
                }
        }
        else if (kind === 'ring'||kind==='halo-mid'||kind==='halo-low') {
            let seg=kind==='ring'?80:kind==='halo-mid'?56:36, tube=kind==='ring'?8:kind==='halo-mid'?6:4;
            for (let i = 0; i <= seg; i++) {
                let a = i / seg * 2 * Math.PI;
                for (let j = 0; j <= tube; j++) {
                    let b = j / tube * 2 * Math.PI, r = 1 + Math.cos(b) * .025;
                    vert(Math.cos(a) * r, Math.sin(b) * .025, Math.sin(a) * r, Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b), i / seg, j / tube);
                }
            }
            for (let i = 0; i < seg; i++)
                for (let j = 0; j < tube; j++) {
                    let a = i * (tube + 1) + j, b = a + tube + 1;
                    idx.push(a, b, a + 1, b, b + 1, a + 1);
                }
        }
        else {
            const seg = kind==='rod'?7:kind==='tube'?12:24, top = kind === 'cone' ? .06 : .5;
            for (let i = 0; i <= seg; i++) {
                let a = i / seg * 2 * Math.PI;
                for (let y = 0; y < 2; y++) {
                    let radius = y ? top : .5, normal = norm([Math.cos(a), .5 - top, Math.sin(a)]);
                    vert(Math.cos(a) * radius, y - .5, Math.sin(a) * radius, ...normal, i / seg, y);
                }
            }
            for (let i = 0; i < seg; i++) {
                let a = i * 2;
                idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
            }
            for (let y = 0; y < 2; y++) {
                let c = p.length / 3;
                vert(0, y - .5, 0, 0, y ? 1 : -1, 0);
                for (let i = 0; i <= seg; i++) {
                    let a = i / seg * 2 * Math.PI, r = y ? top : .5;
                    vert(Math.cos(a) * r, y - .5, Math.sin(a) * r, 0, y ? 1 : -1, 0);
                }
                for (let i = 0; i < seg; i++)
                    idx.push(c, c + 1 + i + (y ? 1 : 0), c + 1 + i + (y ? 0 : 1));
            }
        }
        return { positions: new Float32Array(p), normals: new Float32Array(n), uv: new Float32Array(uv), indices: new Uint32Array(idx) };
    }
    const studio=root.PulseStudioRoster || (typeof require==='function'?require('./studio-roster.js'):null);
    const AVATARS=studio?[...studio.cast]:[];
    // Full builds keep the historical order. The independent edition starts
    // with its three vocalists and never evaluates the archived drawing code.
    if(!studio&&root.PulsePerformers)AVATARS.push(...root.PulsePerformers.cast);
    if(root.PulseEnsemble)AVATARS.push(...root.PulseEnsemble.cast);
    if(studio&&root.PulsePerformers)AVATARS.push(...root.PulsePerformers.cast);
    if(studio)AVATARS.push(...(root.PulseStudioModels?.cast()||[]));
    const defaultAvatar=AVATARS[0]?.id;
    const SCULPT_MATERIAL={skin:7,hair:8,fabric:9,metal:10};
    const substitutions=new Map(studio?[]:[
        ['miku','solea'],['rin','ambra'],['len','prisme'],
        ['luka','corail'],['kaito','onde'],['meiko','silex']
    ]);
    // Keep an archive's identifiers intact until the player explicitly
    // chooses another actor. Only the displayed performer is substituted.
    function avatar(id){
        const selected=substitutions.get(id)??id;
        return AVATARS.find(a=>a.id===selected)||root.PulseStudioModels?.avatar(selected);
    }
    // Scene colours only fill in when neither Director nor Auto Show specifies a light.
    const FILL = {
        arena: [1,1,1], rooftop: [.78,.86,1], sakura: [1,.82,.77], orbital: [.84,.79,1],
        foundry:[1,.76,.62],cathedral:[.78,.84,1],abyss:[.55,.88,1],greenhouse:[.83,1,.77]
    };
    const STAGES = [{ id: 'arena', name: 'NEON ARENA', sub: 'Scène de concert', a: '#57efe6', b: '#bb7eff' }, { id: 'rooftop', name: 'MIDNIGHT CITY', sub: 'Toits de la ville', a: '#82bdff', b: '#ff84c1' }, { id: 'sakura', name: 'SAKURA GARDEN', sub: 'Jardin suspendu', a: '#ffa8d5', b: '#86edda' }, { id: 'orbital', name: 'GLASS ORBIT', sub: 'Observatoire orbital', a: '#bc9aff', b: '#68d9ff' }, ...(Worlds?.PRESETS||[])];
    const VERT = `#version 300 es
precision highp float;
layout(location=0) in vec3 position; layout(location=1) in vec3 normal; layout(location=2) in vec2 uv; layout(location=3) in vec4 joints; layout(location=4) in vec4 weights;
uniform mat4 uMVP,uModel,uView; uniform bool uSkinned; uniform sampler2D uBones;
layout(location=5) in float skinType; layout(location=6) in vec3 sdefC; layout(location=7) in vec3 sdefR0; layout(location=8) in vec3 sdefR1;
layout(location=9) in mat4 instanceWorld;
layout(location=13) in vec4 instanceTint;
layout(location=14) in float edgeScale;
layout(location=15) in vec2 subUV;
uniform vec3 uOutline;
uniform bool uInstanced;
uniform vec4 uColor;
uniform float uGlow;
out vec3 vNormal; out vec3 vWorld; out vec2 vUV, vSubUV; flat out vec4 vTint;
mat4 bone(int j){return mat4(texelFetch(uBones,ivec2(0,j),0),texelFetch(uBones,ivec2(1,j),0),texelFetch(uBones,ivec2(2,j),0),texelFetch(uBones,ivec2(3,j),0));}
${root.PulseSkinning.glsl}
void main(){
    vec3 p=position,n=normal;
    if(uSkinned){
        advancedSkin(p,n);
        if(dot(n,n)<1e-16)n=vec3(0.,1.,0.);
    }
    mat4 model=uInstanced?instanceWorld:uModel;
    vec4 world=model*vec4(p,1.0);
    // uMVP is view-projection only for instanced geometry.
    gl_Position=uMVP*(uInstanced?world:vec4(p,1.0));
    vWorld=world.xyz; vNormal=normalize(mat3(transpose(inverse(model)))*n); vUV=uv; vSubUV=subUV;
    vTint=uInstanced?instanceTint:vec4(uColor.rgb,uGlow);
    if(uOutline.z>0. && gl_Position.w>0.) {
        // Expand in CSS pixels after skinning, with bounded perspective falloff.
        vec2 dir=(mat3(uView)*vNormal).xy;
        float falloff=clamp(7.5/gl_Position.w,.5,1.5);
        float px=min(5.,uOutline.z*clamp(edgeScale,0.,8.)*falloff);
        gl_Position.xy+=dir/max(length(dir),.0001)*uOutline.xy*px*gl_Position.w;
    }
}`;
    const FILMIC = `vec3 filmic(vec3 c) {
    // Fitted ACES curve, followed by display transfer. Preserve alpha separately.
    vec3 x = max(c,vec3(0.)) * .82;
    x = clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);
    return mix(12.92*x, 1.055*pow(x,vec3(1./2.4))-.055, step(.0031308,x));
}
`;
    const FRAG = `#version 300 es
precision highp float;
in vec3 vNormal, vWorld;
in vec2 vUV, vSubUV;
flat in vec4 vTint;
uniform bool uMMD, uNoReceive, uTwoSides;
uniform vec3 uAmbient;
uniform vec4 uSpecular, uToonMul, uToonAdd;
uniform int uRamp;
uniform sampler2D uToonMap;
uniform vec4 uColor, uTexMul, uTexAdd, uSphereMul, uSphereAdd;
uniform vec3 uEye, uAccent, uLightColor;
uniform float uLightIntensity;
uniform vec2 uDiffuseRange;
uniform vec4 uWash;
uniform mat4 uView, uLightVP;
uniform bool uTexture, uSphere, uDepthPass, uCinema, uShafts, uNativeToon, uLinearOutput;
uniform int uSphereMode, uMaterial;
uniform sampler2D uMap, uSphereMap, uMetalMap;
uniform vec2 uPbr;
uniform bool uMetalTexture;
uniform highp sampler2D uDepth;
uniform float uTexel, uShadowSpan;
out vec4 frag;

uniform vec3 key;
vec3 tint(vec3 c,vec4 m,vec4 a){vec3 q=mix(vec3(1.0),c*m.rgb,m.a);return clamp(q+(q-vec3(1.0))*a.a,0.0,1.0)+a.rgb;}
vec3 linearRGB(vec3 c) {
    return mix(c/12.92, pow(max((c+.055)/1.055,vec3(0.)),vec3(2.4)), step(.04045,c));
}
// A supplied ramp is sampled from the lit top to the dark bottom, without
// wrapping the end texels. Shared ramps use ten locally generated responses.
vec3 toonRamp(float incidence) {
    vec3 band;
    if(uRamp<0) {
        float pad=.5/float(textureSize(uToonMap,0).y);
        band=texture(uToonMap,vec2(.5,clamp(.5-.5*incidence,pad,1.-pad))).rgb;
    } else {
        float id=float(uRamp-1), setId=floor(id/5.);
        float m=mod(id,5.);
        float center=m*.0625-.15;
        float width=.02+.12*setId;
        float ramp=smoothstep(center-width,center+width,incidence);
        vec3 hue=mix(vec3(.71,.75,.86),vec3(.86,.74,.72),m*.25);
        band=mix(hue*(.88+.09*setId),vec3(1.),ramp);
    }
    return linearRGB(tint(band,uToonMul,uToonAdd));
}
// Single directional Cook-Torrance lobe. glTF stores roughness in G and metalness in B.
vec3 gltfLight(vec3 albedo,vec3 n,vec3 view,float lit) {
    vec2 factors=uPbr;
    if(uMetalTexture)factors*=texture(uMetalMap,vUV).gb;
    float rough=clamp(factors.x,.12,1.),metal=clamp(factors.y,0.,1.);
    float nl=max(0.,dot(n,key)),nv=max(.001,dot(n,view));
    vec3 h=(view+key)/max(length(view+key),.0001);
    float nh=clamp(dot(n,h),0.,1.),vh=clamp(dot(view,h),0.,1.);
    float a=rough*rough, a2=a*a,den=nh*nh*(a2-1.)+1.;
    float D=a2/(3.141593*den*den);
    float k=(rough+1.)*(rough+1.)*.125;
    float V=.25/((nv*(1.-k)+k)*(nl*(1.-k)+k));
    vec3 f0=mix(vec3(.04),albedo,metal);
    vec3 F=f0+(1.-f0)*pow(1.-vh,5.);
    vec3 diffuse=(1.-F)*(1.-metal)*albedo/3.141593;
    vec3 ambient=.18*albedo*(1.-metal)+f0*(.13+.14*(1.-rough));
    return (ambient+3.*(diffuse+D*V*F)*nl*lit)*uLightColor*uLightIntensity;
}
${FILMIC}bool inMap(vec3 q) {
    return all(greaterThan(q,vec3(0.))) && all(lessThan(q,vec3(1.)));
}
float visibility(vec3 q, float incidence, out float thickness) {
    thickness = 0.;
    if (uTexel == 0. || !inMap(q)) return 1.;
    if(uLinearOutput&&uTexel<.0015){
        // A tent centred on the receiver moves continuously across texel boundaries.
        // Track the animated footprint in world space, over a 28 m depth range.
        float cosine=clamp(incidence,.12,1.);
        float slope=min(3.,sqrt(max(0.,1.-cosine*cosine))/cosine);
        float bias=.00035+(uShadowSpan/28.)*uTexel*(.45+1.6*slope);
        vec2 f=fract(q.xy/uTexel)-.5;
        float sum=0.,light=0.,depth=0.;
        for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
            vec2 offset=vec2(x,y)-f;
            vec2 tent=1.5-abs(offset);
            float w=tent.x*tent.y;
            float sampleZ=texture(uDepth,q.xy+offset*uTexel).r;
            sum+=w;
            light+=w*step(q.z-bias,sampleZ);
            depth+=sampleZ*w;
        }
        thickness=max(0.,q.z-depth/sum)*28.;
        return light/sum;
    }
    // Four samples around the exact texel centre, weighted continuously.
    // The bias must grow with both the footprint and the receiver's slope.
    // A constant depth offset exposes each face triangle on 256/512 maps.
    vec2 f=fract(q.xy/uTexel-.5);
    vec2 a=q.xy-f*uTexel,b=a+uTexel;
    vec4 w=vec4((1.-f.x)*(1.-f.y),f.x*(1.-f.y),(1.-f.x)*f.y,f.x*f.y);
    vec4 depths=vec4(texture(uDepth,a).r,texture(uDepth,vec2(b.x,a.y)).r,
                     texture(uDepth,vec2(a.x,b.y)).r,texture(uDepth,b).r);
    float cosine=clamp(incidence,.12,1.);
    float slope=min(4.,sqrt(max(0.,1.-cosine*cosine))/cosine);
    float bias=.00026+(uShadowSpan/28.)*uTexel*(.32+1.35*slope);
    thickness=max(0.,q.z-dot(depths,w))*28.;
    return dot(step(vec4(q.z-bias),depths),w);
}
vec3 air(vec3 radiance, vec3 view, vec3 q, float distanceToEye) {
    // Single scattering in a height-dependent haze, with directional forward scattering.
    float density = exp(-.28*max(0.,(uEye.y+vWorld.y)*.5));
    float opacity = 1.-exp(-.025*density*distanceToEye);
    float phase = .75*(1.+pow(abs(dot(view,key)),2.));
    float forward = 1./pow(max(.25,1.36+1.2*dot(view,key)),1.5);
    float shaft = 1.;
    if (uShafts && uTexel>0.) {
        // Integrate light visibility along the last six metres of the camera ray.
        vec3 stride = mat3(uLightVP)*view*(min(distanceToEye,6.)/12.);
        for (int i=0;i<6;i++) {
            vec3 probe = q + stride*(float(i)+.5);
            if (inMap(probe) && probe.z>texture(uDepth,probe.xy).r+.001) shaft-=1./6.;
        }
    }
    vec3 scatter = (.038*phase*linearRGB(uAccent) + .032*forward*uLightColor*shaft)*uLightIntensity;
    return mix(radiance,scatter,opacity);
}
void main() {
    // PMX vertices are stored bottom-up internally. Decoders upload row zero first.
    vec2 sampleUV=uMMD?vec2(vUV.x,1.-vUV.y):vUV;
    vec4 tex = uTexture ? texture(uMap,sampleUV) : vec4(1.);
    float alpha = uColor.a*tex.a;
    if (alpha < (uDepthPass ? .5 : .02)) discard;
    if (uDepthPass) { frag=vec4(0.); return; }
    // MMD mixed textures contribute each pixel to just one pass.
    if ((uMaterial==5 && alpha<.98) || (uMaterial==6 && alpha>=.98)) discard;
    if (uMaterial==4) {
        if (tex.a<.98) discard;
        frag=uLinearOutput?vec4(linearRGB(uColor.rgb),uColor.a):uColor;
        return;
    }
    vec3 pigment = uTexture ? tint(tex.rgb,uTexMul,uTexAdd) : vec3(1.);
    vec3 n=normalize(vNormal), view=normalize(uEye-vWorld);
    if(uMMD&&uTwoSides&&dot(n,view)<0.)n=-n;
    float ndl=dot(n,key), facing=clamp(abs(dot(n,view)),0.,1.);
    float rim=pow(1.-facing,3.), distanceToEye=length(uEye-vWorld);
    vec3 color;
    if (!uCinema) {
        vec3 base=vTint.rgb*pigment;
        float light=.35+floor(max(ndl,0.)*4.)/4.*.65;
        color=base*light*uLightColor*uLightIntensity+uAccent*rim*.20+base*vTint.a;
    } else {
        // glTF baseColorFactor is linear. Palette colours and texture texels are sRGB.
        vec3 albedo=(uMaterial==3 ? vTint.rgb : linearRGB(vTint.rgb))*linearRGB(pigment);
        if (uMaterial==2) {
            // Light shafts fade towards the cone boundary and the floor.
            float column=pow(facing,1.8)*smoothstep(0.,.26,vUV.y);
            vec3 radiance=albedo*uLightColor*1.6;
            frag=vec4(uLinearOutput?radiance:filmic(radiance),column*(.035+.16*vUV.y)*min(uLightIntensity,1.5));
            return;
        }
        vec3 q=(uLightVP*vec4(vWorld,1.)).xyz*.5+.5;
        float thickness;
        float lit=visibility(q,ndl,thickness);
        if(uMMD&&uNoReceive)lit=1.;
        float diffuse=mix(uDiffuseRange.x,uDiffuseRange.y,max(0.,ndl)*lit);
        if(uNativeToon)diffuse=.25+floor(clamp(ndl*lit,0.,1.)*3.999)*.24;
        vec3 lighting=vec3(diffuse);
        if (uMaterial==1) {
            // Thin skin approximation: warm wrapped diffuse and depth-limited transmission.
            float wrap=max(0.,(ndl+.45)/1.45);
            vec3 transmission=exp(-thickness*vec3(5.,12.,24.))*max(0.,-ndl);
            lighting+=vec3(.32,.13,.06)*(wrap-max(ndl,0.))*lit+vec3(.42,.14,.08)*transmission;
        }
        color=albedo*(lighting*uLightColor*uLightIntensity+vTint.a)
              +linearRGB(uAccent)*rim*.065*uLightIntensity;
        if(uMMD){
            // PMX stores an exponent for its direct highlight and a separate
            // ambient colour. Keep both in the same linear pass as the light.
            vec3 irradiance=uLightColor*uLightIntensity;
            float facingLight=max(0.,dot(n,normalize(key+view+vec3(1e-6))));
            float spot=pow(facingLight,max(1.,uSpecular.w))*max(0.,ndl)*lit;
            vec3 band=uRamp==0?vec3(1.):toonRamp(mix(-1.,ndl,lit));
            color=band*color+linearRGB(pigment)*linearRGB(uAmbient)
                  +linearRGB(uSpecular.rgb)*spot*irradiance;
        }
        if(uMaterial==3 && vTint.a==0.)color=gltfLight(albedo,n,view,lit);
        if(uMaterial>=7 && uMaterial<=10){
            // Authored studio surfaces use different lobes under the same linear key light.
            // The broad sky fill preserves the face between the animated stage lights.
            vec3 halfVector=normalize(key+view+vec3(1e-6));
            float nh=max(0.,dot(n,halfVector));
            float nv=max(.01,dot(n,view));
            float nl=max(0.,ndl);
            float sky=.26+.10*max(0.,n.y);
            float rough=uMaterial==7?.54:uMaterial==8?.31:uMaterial==10?.23:.76;
            float a2=pow(rough,4.);
            float denom=nh*nh*(a2-1.)+1.;
            float distribution=a2/(3.141593*denom*denom);
            float k=pow(rough+1.,2.)/8.;
            float geometry=(nv/(nv*(1.-k)+k))*(nl/(nl*(1.-k)+k));
            vec3 f0=uMaterial==10?mix(vec3(.12),albedo,.67):vec3(.035);
            vec3 fresnel=f0+(1.-f0)*pow(1.-max(0.,dot(view,halfVector)),5.);
            vec3 spec=distribution*geometry*fresnel/max(.05,4.*nv*nl);
            float keyDiffuse=nl*lit;
            if(uMaterial==7)keyDiffuse=mix(keyDiffuse,max(0.,(ndl+.32)/1.32)*lit,.36);
            if(uMaterial==8){
                // Fine fibres follow the mesh UVs instead of the screen direction.
                float fibre=sin(vUV.x*1820.+sin(vUV.y*19.)*.7);
                albedo*=.82+.022*fibre+.08*smoothstep(.03,.94,vUV.y);
            }
            color=albedo*(vec3(sky)+uLightColor*uLightIntensity*keyDiffuse)
                +min(spec,vec3(1.7))*uLightColor*uLightIntensity*nl*lit
                +albedo*vTint.a;
            if(uMaterial==7){
                vec3 transmission=exp(-thickness*vec3(5.,12.,24.))*max(0.,-ndl);
                color+=albedo*vec3(.42,.14,.08)*transmission*uLightColor*uLightIntensity;
            }
            if(uMaterial==8){
                vec2 dx=dFdx(vUV),dy=dFdy(vUV);
                vec3 tangent=normalize(dFdy(vWorld)*dx.x-dFdx(vWorld)*dy.x+vec3(1e-8));
                float strand=pow(max(0.,1.-abs(dot(tangent,halfVector))),28.);
                color+=albedo*strand*.16*nl*lit*uLightIntensity;
            }
            color+=linearRGB(uAccent)*rim*(uMaterial==8?.055:.025)*uLightIntensity;
        }
        if(uWash.w>0.){
            // Two moving lights on opposite sides of the apron, in linear RGB.
            vec3 a=uWash.xyz-vWorld, b=vec3(-uWash.x,uWash.y,1.-uWash.z)-vWorld;
            vec3 l=linearRGB(uAccent)*max(0.,dot(n,normalize(a)))/(1.+dot(a,a))
                  +uLightColor*max(0.,dot(n,normalize(b)))/(1.+dot(b,b));
            color+=albedo*l*uWash.w;
        }
        color=air(color,view,q,distanceToEye);
    }
    if(uSphere) {
        vec3 viewNormal=normalize(mat3(uView)*n);
        vec2 suv=uSphereMode==3?vSubUV:viewNormal.xy*.5+.5;
        if(uMMD)suv.y=1.-suv.y;
        vec3 sp=tint(texture(uSphereMap,suv).rgb,uSphereMul,uSphereAdd);
        if(uCinema)sp=linearRGB(sp);
        if(uSphereMode==1||uSphereMode==3)color*=sp;else if(uSphereMode==2)color+=sp;
    }
    if(uCinema)color=uLinearOutput?clamp(color,vec3(0.),vec3(256.)):filmic(color);
    else color=mix(color,vec3(.025,.03,.065),1.-exp(-distanceToEye*.007));
    frag=vec4(color,alpha);
}
`;
    // Measure scene presentation intervals, never audio time. Require sustained
    // pressure before dropping a tier and longer headroom before restoring one.
    class SceneBudget {
        constructor() {
            this.intervals = new Float32Array(120);
            this.count = this.index = 0;
            this.reset();
        }
        reset() {
            this.level = 0;
            this.startTake();
        }
        startTake(opening = []) {
            this.hold = null;
            this.playedMs = 0;
            this.suspend();
            this.opening = opening;
            const last = opening.at(-1);
            if (!last) return;
            if (last.pending || last.ms >= 80) this.level = 2;
            else if (last.ms >= 45) this.level = Math.max(1,this.level);
            if (last.tier === 2 && last.ms >= 160 && opening.length > 1 && opening[0].ms >= 160) {
                this.hold = {afterMs:0,stallMs:last.ms,stalls:2};
            }
        }
        suspend() {
            this.slow = this.fast = 0;
            this.previous = this.drawTier = null;
            this.drawAge = 0;
            this.pressure = this.healthy = this.stalls = 0;
        }
        // Only a new, interactive 3D submission can incur a strike. A delayed
        // fence with a smooth HUD is harmless. There is no driver wait here.
        submitted(tier) {
            this.drawTier = tier;
            this.drawAge = 0;
        }
        protect(elapsed) {
            this.playedMs += elapsed;
            if (elapsed < 65) {
                if (++this.healthy >= 12) {
                    this.pressure = this.stalls = 0;
                }
                if (++this.drawAge >= 12) this.drawTier = null;
                return;
            }
            this.healthy = 0;
            if (this.drawTier === null || this.hold) return;
            const tier = this.drawTier;
            this.drawTier = null;
            if (tier < 2) {
                // A long stall on an active page may exceed the interval
                // sampler's one-second cutoff. Recover as usual after 90 frames.
                if (elapsed >= 100) {
                    this.level = elapsed >= 200 ? 2 : tier + 1;
                    this.slow = this.fast = 0;
                }
                return;
            }
            this.pressure += elapsed >= 120 ? 2 : 1;
            this.stalls++;
            if (this.pressure >= 4) {
                this.hold = {afterMs: Math.round(this.playedMs),
                    stallMs: Math.round(elapsed), stalls: this.stalls};
            }
        }
        observe(now, live, adaptive, interactive = false) {
            if (!adaptive) this.level = 0;
            const elapsed = now - this.previous;
            const jump = this.previous === null || live !== this.live || elapsed <= 0;
            if (jump || !adaptive) this.drawTier = null;
            else if (!live && this.drawTier !== null) {
                // In the library a second-long display gap after a draw is
                // real pressure too. Keep the menu animated at the lower tier.
                if (elapsed >= 100) {
                    this.level = Math.max(this.level,elapsed >= 200 ? 2 : 1);
                    this.drawTier = null;
                    this.slow = this.fast = 0;
                } else if (++this.drawAge >= 12) this.drawTier = null;
            } else if (live && interactive) this.protect(elapsed);
            else this.drawTier = null;
            const gap = jump || elapsed > 1000;
            this.live = live;
            this.previous = now;
            if (gap) {
                this.slow = this.fast = 0;
                return;
            }
            this.intervals[this.index] = elapsed;
            this.index = (this.index + 1) % this.intervals.length;
            this.count = Math.min(this.intervals.length, this.count + 1);
            if (!adaptive) return;
            this.slow = elapsed > (live ? 38 : 55) ? this.slow + 1 : Math.max(0, this.slow - 1);
            this.fast = elapsed < (live ? 24 : 40) ? this.fast + 1 : 0;
            if (this.slow >= 8 || this.fast >= 90) {
                this.level = Math.max(0, Math.min(2, this.level + (this.slow >= 8 ? 1 : -1)));
                this.slow = this.fast = 0;
            }
        }
        static resolution(w,h,dpr,quality,adaptive,touch,level){
            // Preserve the projection and HUD in CSS units. Rounding both axes
            // up at a pixel cap could spuriously disable the concert pass.
            let ratio=Math.min(dpr,quality), pixels=Infinity;
            if(adaptive){
                pixels=touch ? (level===2 ? 512*288 : level===1 ? 768*432 : 1280*720)
                    : (level===2 ? 640*360 : level===1 ? 960*540 : quality>=2 ? 2560*1440 : 1920*1080);
                if(touch)ratio=Math.min(ratio,1.5);
                ratio=Math.min(ratio*(level===2 ? .6 : level===1 ? .8 : 1),Math.sqrt(pixels/(w*h)));
            }
            const round=Math.round(w*ratio)*Math.round(h*ratio)>pixels ? Math.floor : Math.round;
            return [Math.max(1,round(w*ratio)),Math.max(1,round(h*ratio))];
        }
        percentiles() {
            if (!this.count) return null;
            const sorted = this.intervals.slice(0, this.count).sort();
            return [50, 95, 99].map(p => Math.round(sorted[Math.ceil(this.count * p / 100) - 1]));
        }
    }

    class Stage {
        constructor(canvas) {
            this.canvas = canvas;
            this.budget = new SceneBudget();
            this.gl = canvas.getContext('webgl2', { alpha: true, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
            this.available = !!this.gl;
            this.contextGeneration = 0;
            this.geos = new Map();
            this.custom = null;
            this.cast = [defaultAvatar];
            this.costume = 'classic';
            this.stageId = 'arena';
            this.cameraMode = 'auto';
            this.dance = 'idol';
            this.quality = 1.5;
            this.cinematicLighting = true;
            this.hdrLighting=true;this.haloIntensity=1;
            this.contactShadows=this.ambientOcclusion=this.deckReflections=true;
            this.reduceMotion = false;
            this.events = [];this.blend=.5;this.lights=true;this.spacing=1;this.modelRotation=0;this.modelScale=1;
            this.frame = 0;
            this.eye = [0, 2.7, 7.5];
            this.target = [0, 1.6, 0];
            this.root = node('stage');
            if (!this.gl)
                return;
            try{this.initGL();this.setStage('arena');this.setCast([defaultAvatar]);}catch(e){this.available=false;this.initError=e.message;return;}
            canvas.addEventListener('webglcontextlost',event=>{
                event.preventDefault();
                this.available=false;
                this.contextGeneration++;
                this.gpuMeter?.lose();this.gpuMeter=null;
                this.threeRenderer?.dispose();this.threeRenderer=null;this.threeActive=false;this.threeFailedGeneration=null;
                this.frameGate?.clear();
                this.budget.startTake();
                // The driver invalidates every handle. Release CPU simulations
                // without sending any of these names to a future context.
                this.clearDirector();
                this.clearCustom();
                this.onError?.('La scène 3D est interrompue. Le jeu reste disponible sur fond fixe.');
            });
            canvas.addEventListener('webglcontextrestored',()=>{
                try{
                    const {stageId,cast,costume}=this;
                    this.geos=new Map();
                    this.root=node('stage');
                    this.available=true;
                    this.initGL();
                    this.setStage(stageId);
                    this.setCast([...cast],costume);
                    Promise.resolve(this.onRestored?.()).catch(e=>this.onError?.(e.message));
                }catch(e){
                    this.available=false;
                    this.onError?.('Récupération 3D impossible · '+e.message);
                }
            });
        }
        initGL() { const gl = this.gl; this.textureSources=new WeakMap();gl.pulseTextureSources=this.textureSources; function shader(type, code) { const s = gl.createShader(type); gl.shaderSource(s, code); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
            throw Error(gl.getShaderInfoLog(s)); return s; } const vs = shader(gl.VERTEX_SHADER, VERT), fs = shader(gl.FRAGMENT_SHADER, FRAG), p = gl.createProgram(); gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS))
            throw Error(gl.getProgramInfoLog(p)); gl.deleteShader(vs); gl.deleteShader(fs); this.program = p; this.u = {}; for (const k of ['View', 'MVP', 'Model', 'Skinned', 'RigidPalette', 'Bones', 'Color', 'Eye', 'Accent', 'Glow', 'Texture', 'Map', 'MetalMap', 'Pbr', 'MetalTexture', 'Sphere', 'SphereMode', 'SphereMap', 'TexMul', 'TexAdd', 'SphereMul', 'SphereAdd', 'LightColor', 'LightIntensity', 'Cinema', 'NativeToon', 'Material', 'MMD', 'NoReceive', 'TwoSides', 'Ambient', 'Specular', 'Ramp', 'ToonMap', 'ToonMul', 'ToonAdd', 'DepthPass', 'Depth', 'LightVP', 'Texel', 'ShadowSpan', 'Shafts'])
            this.u[k] = gl.getUniformLocation(p, 'u' + k); gl.useProgram(p); gl.uniform1i(this.u.Map, 0); gl.uniform1i(this.u.Bones, 1); gl.uniform1i(this.u.SphereMap, 2); this.boneCapacity=Math.min(1024,gl.getParameter(gl.MAX_TEXTURE_SIZE)); this.boneTex = gl.createTexture(); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.boneTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 4, this.boneCapacity, 0, gl.RGBA, gl.FLOAT, null); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.CULL_FACE);
            this.shadow = null;
            this.shadowUnavailable = false;
            this.post = this.postError = null;
            this.horizon=null;
            this.horizonError='';
            this.u.Wash = gl.getUniformLocation(p,'uWash');
            this.u.DiffuseRange = gl.getUniformLocation(p,'uDiffuseRange');
            this.u.LinearOutput=gl.getUniformLocation(p,'uLinearOutput');
            this.u.Key=gl.getUniformLocation(p,'key');
            gl.uniform3f(this.u.Key,-1/3,2/3,2/3);
            this.vmdDirection=null;
            this.shadowSpan=10;
            gl.uniform1f(this.u.ShadowSpan,this.shadowSpan);
            const ortho = this.lightProjection = I();
            ortho[0] = ortho[5] = 1/5;
            ortho[10] = -2/28;
            ortho[14] = -1;
            this.lightVP = mul(ortho, lookAt([-5,11,10],[0,1,0]));
            gl.uniformMatrix4fv(this.u.LightVP,false,this.lightVP);
            gl.uniform1i(this.u.Depth,3);
            gl.uniform1i(this.u.ToonMap,4);
            gl.uniform1i(this.u.MetalMap,7);
            this.u.Instanced = gl.getUniformLocation(p, 'uInstanced');
            this.u.Outline = gl.getUniformLocation(p, 'uOutline');
            this.lastOwners=null;this.sceneryLOD=0;this.forcedTier=0;
            this.frameGate=new Resources.FrameGate(gl);
            this.instanceBase = I();
            this.instancing = typeof gl.drawElementsInstanced === 'function' && typeof gl.vertexAttribDivisor === 'function';
        }
        upload(data) { const gl = this.gl, vao = gl.createVertexArray(); gl.bindVertexArray(vao); let bufferBytes=data.indices.byteLength;
        const buffers = [],attributes=[]; for (const [loc, array, size] of [[0, data.positions, 3], [1, data.normals, 3], [2, data.uv, 2], [3, data.joints, 4], [4, data.weights, 4], [5,data.skinTypes,1], [6,data.sdefC,3], [7,data.sdefR0,3], [8,data.sdefR1,3], [14,data.edgeScales,1],[15,data.subUV,2]]) {
            if (!array) {
                gl.disableVertexAttribArray(loc);
                gl.vertexAttrib4f(loc, 0, 0, 0, loc === 4 ? 1 : 0);
                continue;
            }
            let b = gl.createBuffer();
            buffers.push(b);attributes[loc]={buffer:b,size};bufferBytes+=array.byteLength;
            gl.bindBuffer(gl.ARRAY_BUFFER, b);
            gl.bufferData(gl.ARRAY_BUFFER, array, gl.STATIC_DRAW);
            gl.enableVertexAttribArray(loc);
            gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
        } const ib = gl.createBuffer(); buffers.push(ib); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.indices, gl.STATIC_DRAW); gl.bindVertexArray(null); return { ...data, vao, buffers, attributes, bufferBytes, indexBuffer:ib, positionBuffer:buffers[0]||null, uvBuffer:data.uv?buffers[2]:null, count: data.indices.length }; }
        uploadMMDPart(shared, indices) {
            const gl=this.gl,vao=gl.createVertexArray();gl.bindVertexArray(vao);
            for(const loc of [0,1,2,3,4,5,6,7,8,14,15]){const a=shared.attributes[loc];if(a){gl.bindBuffer(gl.ARRAY_BUFFER,a.buffer);gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,a.size,gl.FLOAT,false,0,0);}else{gl.disableVertexAttribArray(loc);gl.vertexAttrib4f(loc,0,0,0,loc===4?1:0);}}
            const ib=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);gl.bindVertexArray(null);
            return {...shared,vao,buffers:[ib],bufferBytes:indices.byteLength,indexBuffer:ib,indices,count:indices.length,sharedVertexBuffers:true};
        }
        geo(name) { if (!this.geos.has(name))
            this.geos.set(name, this.upload({...geometry(name),primitive:name})); return this.geos.get(name); }
        resourceLimits(){
            return Resources.profile(this.touchDisplay,root.navigator?.deviceMemory);
        }
        resources(){
            const models=this.director?[...this.director.models,...(this.director.accessories||[])]:this.custom?[this.custom]:[];
            if(!this.lastOwners||models.length!==this.lastOwners.length||models.some((v,i)=>v!==this.lastOwners[i])){
                this.lastOwners=models;
                this.resourceMetrics=Resources.census(models);
            }
            return this.resourceMetrics;
        }
        lodMesh(n,tier){
            if(tier&&n.geo.studioSculpt)return root.PulseStudioGeometry.mesh(this,n.geo.studioSculpt,tier);
            if(tier&&n.geo.performer)return root.PulsePerformerGeometry.mesh(this,n.geo.performer,tier);
            if(tier&&n.geo.variants)return n.geo.variants[tier]||n.geo.variants[1]||n.geo;
            const name=n.geo.primitive;
            if(!name||!tier)return n.geo;
            const key=Resources.lower(name,tier);
            return key===name?n.geo:this.geo(key);
        }
        mesh(parent, kind, color, p = [0, 0, 0], s = [1, 1, 1], glow = 0, alpha = 1) { let n = add(parent, node(kind, p, s)); n.geo = typeof kind === 'string' ? this.geo(kind) : kind; n.color = [...rgb(color), alpha]; n.glow = glow; return n; }
        rig(id, costume, slot=0) {
            const actor=avatar(id)||AVATARS[0];
            const api={node,add,quatEuler};
            if(actor?.authorModel){const pending=node(actor.id);pending.pendingAuthorModel=true;pending.hidden=true;pending.parts={};return pending;}
            if(actor?.coat)return root.PulsePerformers.build(this,actor,costume,slot,api);
            if(actor?.case)return root.PulseEnsemble.build(this,actor,costume,api);
            if(studio&&actor){
                const sculpt=this.cinematicLighting!==false&&root.PulseStudioGeometry&&root.PulsePerformerArt;
                return sculpt?studio.rig(this,actor.id,costume,api,slot):studio.rigLegacy(this,actor.id,costume,api);
            }
            throw Error('Aucun interprète disponible.');
        }
        setCast(ids, costume = this.costume) { this.cast = ids.slice(0, 3); this.costume = costume; this.studioSculpted=this.cinematicLighting!==false; if (!this.available)
            return; this.performers = node('performers'); this.rigs = []; this.cast.forEach((id, i) => { let r = this.rig(id, Array.isArray(costume) ? costume[i] || 'classic' : costume,i); r.p = [this.cast.length === 1 ? 0 : this.cast.length === 2 ? (i === 0 ? -.75 : .75) : [0, -1.65, 1.65][i], 0, this.cast.length === 3 && i > 0 ? -.35 : 0]; if (this.cast.length === 3)
            r.s = [.91, .91, .91]; r.baseX=r.p[0];r.baseZ=r.p[2];add(this.performers, r); this.rigs.push(r); }); }
        // One VAO and stream per repeated primitive, retained across stage changes.
        // Ordinary meshes (including actors) keep their original, non-instanced VAOs.
        prepareInstances(root,tier=this.sceneryLOD||0) {
            this.sceneryLOD=tier;
            this.instanceBatches = [];
            if (!this.instancing) return;
            const gl = this.gl, groups = new Map();
            const visit=n=>{
                n.instanceBatch=null;
                if (n.geo && n.color[3] === 1 && !n.material && !n.texture && !n.sphereTexture && !n.skin && !n.surface) {
                    const geo=this.lodMesh(n,tier);
                    if (!groups.has(geo)) groups.set(geo, []);
                    groups.get(geo).push(n);
                }
                n.children.forEach(visit);
            };
            visit(root);
            for (const [geo, nodes] of groups) {
                if (nodes.length < 2) continue;
                let batch = geo.instanceBatch;
                if (!batch) {
                    const vao = gl.createVertexArray(), buffer = gl.createBuffer();
                    if (!vao || !buffer) {
                        if (vao) gl.deleteVertexArray(vao);
                        if (buffer) gl.deleteBuffer(buffer);
                        continue;
                    }
                    gl.bindVertexArray(vao);
                    geo.attributes.forEach(({buffer, size}, loc) => {
                        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
                        gl.enableVertexAttribArray(loc);
                        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
                    });
                    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, geo.indexBuffer);
                    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
                    // Four world matrix columns and an opaque RGB + glow per instance.
                    for (let i = 0; i < 5; i++) {
                        gl.enableVertexAttribArray(9+i);
                        gl.vertexAttribPointer(9+i, 4, gl.FLOAT, false, 80, 16*i);
                        gl.vertexAttribDivisor(9+i, 1);
                    }
                    gl.bindVertexArray(null);
                    batch = geo.instanceBatch = { vao, buffer, indices: geo.count, material:geo.sceneryMaterial||0 };
                }
                if (!batch.data || batch.data.length < nodes.length * 20) {
                    batch.data = new Float32Array(nodes.length * 20);
                    gl.bindBuffer(gl.ARRAY_BUFFER, batch.buffer);
                    gl.bufferData(gl.ARRAY_BUFFER, batch.data.byteLength, gl.DYNAMIC_DRAW);
                }
                for (const n of nodes) n.instanceBatch = batch;
                this.instanceBatches.push(batch);
            }
            gl.bindBuffer(gl.ARRAY_BUFFER, null);
        }
        drawInstances(vp, list) {
            this.instanceCount = this.instanceDraws = 0;
            // Explicit V37 mode keeps the original CPU matrix multiplication and draw order.
            if (!this.instancing || !this.cinematicLighting || !this.instanceBatches.length) return;
            for (const batch of this.instanceBatches) batch.count = 0;
            // Compact only visible, opaque scenery. Preserve all transparent draw order.
            let keep = 0;
            for (const n of list) {
                const batch = n.instanceBatch;
                if (!batch || n.color[3] !== 1) {
                    list[keep++] = n;
                    continue;
                }
                this.trianglesSubmitted+=batch.indices/3;
                this.trianglesSaved+=(n.geo.count-batch.indices)/3;
                const offset = batch.count++ * 20, data = batch.data;
                data.set(n.world, offset);
                data.set(n.color, offset+16);
                data[offset+19] = n.glow;
            }
            this.instanceCount = list.length - keep;
            list.length = keep;
            if (!this.instanceCount) return;
            const gl = this.gl, u = this.u;
            gl.depthMask(true);
            gl.uniform1i(u.Instanced, 1);
            gl.uniform1i(u.MMD, 0);
            gl.uniform1i(u.Skinned, 0);
            gl.uniform1i(u.Texture, 0);
            gl.uniform1i(u.Sphere, 0);
            gl.uniform1i(u.Material, 0);
            gl.uniform4f(u.Color, 1, 1, 1, 1);
            gl.uniformMatrix4fv(u.Model, false, this.instanceBase);
            gl.uniformMatrix4fv(u.MVP, false, vp);
            for (const batch of this.instanceBatches) {
                if (!batch.count) continue;
                gl.uniform1i(u.Material,batch.material||0);
                gl.bindVertexArray(batch.vao);
                gl.bindBuffer(gl.ARRAY_BUFFER, batch.buffer);
                gl.bufferSubData(gl.ARRAY_BUFFER, 0, batch.data, 0, batch.count * 20);
                gl.drawElementsInstanced(gl.TRIANGLES, batch.indices, gl.UNSIGNED_INT, 0, batch.count);
                this.instanceDraws++;
            }
            gl.uniform1i(u.Instanced, 0);
            gl.bindBuffer(gl.ARRAY_BUFFER, null);
        }
        setStage(id) {
            this.stageId = STAGES.some(x => x.id === id) ? id : 'arena';
            if (!this.available)
                return;
            const preset=STAGES.find(x=>x.id===this.stageId);
            Layout.mount(this,this.stageId,preset,{node,add,quatEuler,rng:C.rng});
        }
        restoreNativeState(){
            const gl=this.gl;if(!gl||gl.isContextLost())return;
            gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.bindVertexArray(null);
            gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LESS);gl.depthMask(true);
            gl.enable(gl.BLEND);gl.blendEquation(gl.FUNC_ADD);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
            gl.disable(gl.CULL_FACE);gl.frontFace(gl.CCW);gl.disable(gl.SCISSOR_TEST);gl.disable(gl.STENCIL_TEST);
            gl.disable(gl.POLYGON_OFFSET_FILL);gl.colorMask(true,true,true,true);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
            // Three may leave comparison-depth textures on native sampler2D units.
            // WebGL validates those bindings even when the shader branch is off.
            for(let unit=0;unit<8;unit++){
                gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,null);gl.bindTexture(gl.TEXTURE_CUBE_MAP,null);
            }
            gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,this.boneTex);gl.activeTexture(gl.TEXTURE0);
            gl.useProgram(this.program);
        }
        setRenderEngine(mode){
            const next=mode==='three'?'three':'webgl2';
            if(this.renderEngine===next)return;
            this.threeRenderer?.dispose();this.threeRenderer=null;this.threeError='';this.threeFailedGeneration=null;this.threeWarmed=false;
            this.renderEngine=next;this.threeActive=false;
            this.budget?.reset();
            if(this.available){this.shadowTarget(0);this.post?.release();this.restoreNativeState();}
        }
        applyTextureQuality(tier=Math.max(this.budget?.level||0,this.forcedTier||0)){
            const Q=root.PulseTextureQuality;if(!Q||!this.available)return;
            const budget=this.cinematicLighting===false||this.reducedEffects?1:Q.budget({quality:this.quality,mobile:this.touchDisplay,tier});
            this.textureQualityBudget=budget;
            this.textureQualityOwner=this.director||this.custom;
            const textures=new Set((this.director?[...this.director.models,...(this.director.accessories||[])]:[this.custom]).flatMap(m=>m?.textures||[]));
            for(const texture of textures)this.textureAnisotropy=Q.apply(this.gl,texture,this.gl.TEXTURE_2D,budget);
        }
        eventAt(time) { let event = null; for (const e of this.events || [])
            if (e.time <= time && (!event || e.time >= event.time))
                event = e; return event; }
        animateRig(r, time, bpm, index, dance, strength=1) {
            const beat = time * bpm / 60, phase = beat * Math.PI, parts = r.parts, { body, torso, head, arms, legs, tails } = parts, amount = (this.reduceMotion ? .18 : 1)*strength, style = dance || 'idol';
            body.p[1] = 1.33 + Math.abs(Math.sin(phase)) * .026 * amount;
            torso.q = quatEuler(Math.sin(phase) * .02, Math.sin(phase / 4 + index) * .12 * amount, Math.sin(phase / 2) * .04 * amount);
            head.q = quatEuler(-.03, Math.sin(phase / 3) * .12 * amount, -Math.sin(phase / 2) * .05 * amount);
            for (let i = 0; i < 2; i++) {
                let side = i === 0 ? -1 : 1, s = Math.sin(phase + (i * Math.PI)), rot = .18 + Math.max(0, s) * .5;
                let x = -.1, z = side * (.2 + rot);
                if (style === 'wave') {
                    z = side * (1.5 + .25 * Math.sin(phase));
                    x = -.2;
                }
                if (style === 'clap') {
                    z = side * .5;
                    x = -1.1;
                }
                if (style === 'reach') {
                    z = side * (1.5 + Math.sin(phase / 2) * .6);
                    x = -.55;
                }
                if (style === 'pose') {
                    z = side * .35;
                    x = i ? -.85 : -.15;
                }
                if (style === 'step') {
                    z = side * .2;
                    x = s * .55;
                }
                arms[i].q = quatEuler(x * amount, 0, z * amount);
                arms[i].elbow.q = quatEuler((-.35 - Math.max(0, -s) * .8) * amount, 0, side * .12);
                legs[i].q = quatEuler(s * .045 * amount, 0, -side * .022);
                legs[i].knee.q = quatEuler(Math.max(0, -s) * .07 * amount, 0, 0);
                const shoe=legs[i].knee.shoe;
                shoe.p[1]=-.57;shoe.p[2]=.08;shoe.q=[0,0,0,1];
            }
            if ((parts.face || parts.meters) && !this.reduceMotion && root.PulseDanceRoutine) {
                const pose=root.PulseDanceRoutine.vocalist(beat,style,strength,this.cast.length>1);
                for(const [i,arm] of arms.entries())[arm.q,arm.elbow.q]=pose[i];
            }
            tails.forEach((n, i) => n.q = quatEuler(Math.sin(phase / 2 + i) * .12 * amount, 0, Math.sin(phase / 2 + i) * .08 * amount));
            r.q = quatEuler(0, style === 'spin' && !this.reduceMotion ? beat * Math.PI / 8 : Math.sin(phase / 8) * .08, 0);
        }
        animateFace(r, time, slot, lead, show) {
            if (r.parts.face) {
                const pose=root.PulsePerformers.expression(this,time,slot,lead,show,this.reduceMotion);
                root.PulsePerformers.animate(r,pose,this.reduceMotion||time<0?0:time,slot,quatEuler);
                return;
            }
            if (!root.PulseFace || (!this.faceTrack && !show && !r.faceActive)) return;
            const {open,blink,smile,gaze,vertical=0,width,slope=0,soften=0,lift=0}=root.PulseFace.expression(this.faceTrack,time,{
                slot,lead,show,seed:this.autoShowPlan?.seed,reduceMotion:this.reduceMotion
            });
            // Rebuild every transform from the neutral pose, including when
            // returning to a manual scene after scrubbing through a blink.
            r.faceActive=!!(show||this.faceTrack);
            if(r.parts.meters)return root.PulseEnsemble.expression(r,{open,blink,smile,gaze,vertical,soften,lift});
            const {eyes,mouth}=r.parts, lid=(1-.98*blink)*(1-soften), shift=.015*gaze;
            mouth.s[0]=.081+.035*smile+(width??(-.016*open));
            mouth.s[1]=.014+.072*open;
            mouth.p[1]=-.14+.012*smile-.018*open;
            for(const {white,iris,pupil,glint,lash,cheek,side} of eyes){
                white.s[1]=.135*lid; iris.s[1]=.107*lid; pupil.s[1]=.079*lid; glint.s[1]=.028*lid;
                iris.p[0]=side*.108+shift; pupil.p[0]=side*.109+shift; glint.p[0]=side*.094+shift;
                const rise=vertical*.013*lid;
                iris.p[1]=.004+rise;glint.p[1]=.038*lid+rise; pupil.p[1]=.01*lid+rise; lash.p[1]=.005+.062*(1-blink)*(1-soften);
                lash.q=quatEuler(0,0,side*(slope*(1-blink)-.08));
                cheek.p[1]=-.097+.019*smile+.012*lift;
                cheek.s[1]=.025+.009*lift;
            }
        }
        plantFeet(r,beat,clip,previous=null,mix=1) {
            const original=!!(r.parts.face||r.parts.meters);
            if(!original&&(!this.cinematicLighting||this.reduceMotion||this.reducedEffects))return;
            // The deck top is at 4 cm in world space. A trio scales each
            // performer about the origin. Express the contact target in rig space.
            const floor=original?(.0401-r.p[1])/r.s[1]:.04;
            // Blend targets, not joint angles. Re-solving after the pose
            // blend keeps the sole level even halfway through a transition.
            const lift=(c,i)=>{
                if(c.style==='pose'||c.style==='clap'||this.reduceMotion||this.reducedEffects)return 0;
                const swing=Math.max(0,Math.sin((beat+c.phase+i)*Math.PI));
                return swing*swing*(c.style==='step'?.17:.065)*(.4+.6*c.energy);
            };
            const {legs,body}=r.parts;
            // A signed transfer guarantees at least one grounded foot
            // even when a new phrase starts on the opposite leg.
            const transfer=c=>lift(c,0)-lift(c,1);
            const step=previous?transfer(previous)*(1-mix)+transfer(clip)*mix:transfer(clip);
            body.p[1]=1.34-(body.p[1]-1.33);
            legs.forEach((hip,i)=>{
                const knee=hip.knee,shoe=knee.shoe;
                const rise=Math.max(0,i?-step:step);
                const down=body.p[1]+hip.p[1]-(floor+(shoe.contactHalfHeight??.5)*shoe.s[1]+rise);
                const forward=.65*rise,thigh=-knee.p[1],shin=.57;
                const bend=Math.acos(C.clamp((down*down+forward*forward-thigh*thigh-shin*shin)/(2*thigh*shin),-1,1));
                const angle=-Math.atan2(forward,down)-Math.atan2(shin*Math.sin(bend),thigh+shin*Math.cos(bend));
                hip.q=quatEuler(angle);knee.q=quatEuler(bend);
                // Rotate about the ankle, not the centre of the shoe mesh.
                const pitch=angle+bend;
                shoe.q=quatEuler(-pitch);
                shoe.p[1]=-shin+.08*Math.sin(pitch);
                shoe.p[2]=.08*Math.cos(pitch);
            });
        }
        animatePhrase(r, slot, show, track) {
            const clip=show.dances[slot],elapsed=show.time-clip.start;
            const pose=c=>{
                const beat=show.beat+c.phase;
                this.animateRig(r,beat,60,slot,c.style,c.style==='pose'?.35:.4+.6*c.energy);
                // Only an authored spin pivots the feet in formation space.
                if(c.style!=='spin'&&this.cinematicLighting&&!this.reduceMotion&&!this.reducedEffects){
                    r.parts.torso.q=qmul(r.q,r.parts.torso.q);
                    r.q=[0,0,0,1];
                }
                if(c.style!=='clap'||!this.cinematicLighting||this.reduceMotion)return;
                // Two equal 0.45-unit arm segments bend in a plane tilted
                // towards the chest. Palm centres meet one diameter apart.
                const reach=.075-.36+(.28+.26*c.energy)*Math.sin(beat*Math.PI)**2;
                const bend=Math.acos(Math.hypot(reach,.59)/.9);
                const yaw=Math.atan2(reach,.59)+bend;
                r.parts.arms.forEach((arm,j)=>{
                    const side=j?1:-1;
                    arm.q=qmul(quatEuler(.35,0,0),qmul(quatEuler(0,side*yaw,0),quatEuler(-Math.PI/2,0,0)));
                    arm.elbow.q=quatEuler(0,0,-side*2*bend);
                });
            };
            const prev=elapsed<clip.transition?track[track.indexOf(clip)-1]:null;
            if(!prev||Math.abs(prev.end-clip.start)>1e-6){
                pose(clip);
                return this.plantFeet(r,show.beat,clip);
            }
            // Continue the outgoing gesture on its own phase and amplitude.
            // Sampling both poses at the same beat also supports backwards seeks.
            const {body,torso,head,arms,legs,tails}=r.parts;
            const nodes=[r,body,torso,head,...arms.flatMap(n=>[n,n.elbow]),...legs.flatMap(n=>[n,n.knee]),...tails];
            pose(prev);
            const rotations=nodes.map(n=>n.q),height=body.p[1];
            pose(clip);
            const t=C.clamp(elapsed/clip.transition,0,1),detailed=this.cinematicLighting&&!this.reduceMotion&&!this.reducedEffects;
            // Stagger the gesture within the authored blend window. A quintic
            // curve makes both velocity and acceleration continuous at its ends.
            const ease=u=>u*u*u*(10+u*(6*u-15));
            const mix=detailed?ease(t):t*t*(3-2*t);
            const gaze=ease(Math.min(1,t/.78)),follow=ease(Math.max(0,(t-.18)/.82));
            body.p[1]=height+(body.p[1]-height)*mix;
            nodes.forEach((n,j)=>{
                const weight=!detailed?mix:n===head?gaze:tails.includes(n)||n.name==='elbow'?follow:mix;
                n.q=slerp(rotations[j],n.q,weight);
            });
            // At a half turn the shortest arc can switch sides in the middle
            // of a blend. Choose the rotation branch at clip start, once in
            // musical time, so backwards seeks and dropped frames agree.
            if(detailed&&(prev.style==='spin')!==(clip.style==='spin')&&this.autoShowPlan?.rhythm){
                const spin=prev.style==='spin'?prev:clip;
                const begin=root.PulseAutoShow.beatAt(this.autoShowPlan,clip.start)+spin.phase;
                const yaw=(show.beat+spin.phase-Math.round(begin/16)*16)*Math.PI/8;
                r.q=quatEuler(0,yaw*(spin===prev?1-mix:mix),0);
            }
            this.plantFeet(r,show.beat,clip,prev,mix);
        }
        reducedCamera(aspect) {
            // A presentation-only, time-independent view of every declared formation.
            // Cache by the layout objects replaced by applyScene; never sample a moving
            // performer or edit the authored camera/formation tracks to calm the view.
            const plan=this.directorPreview===undefined&&this.autoShowPlan?.mode!=='off'?this.autoShowPlan:null,config=this.director?.config;
            const key=[aspect,plan,config,this.rigs,this.cast,this.custom,this.spacing,this.modelScale,this.modelRotation];
            if(this.reducedCameraCache?.key.every((v,i)=>v===key[i]))return this.reducedCameraCache.pose;
            const min=[0,0,0],max=[0,0,0],include=p=>{if(!p)return;for(let i=0;i<3;i++)if(Number.isFinite(p[i])){min[i]=Math.min(min[i],p[i]);max[i]=Math.max(max[i],p[i]);}};
            for(const r of this.rigs||[])include([r.baseX*(this.spacing||1),0,r.baseZ]);
            if(config)for(const p of root.PulseV10Core.positions(config.count,config.spacing))include(p);
            for(const forms of [config?.formations,plan?.formations]){
                if(!forms)continue;
                if(root.PulseFraming)root.PulseFraming.bounds(forms,include);
                else for(const f of forms)for(const p of f.positions||[])include(p);
            }
            const scale=Math.max(1,this.modelScale||1,...(config?.slots||[]).map(s=>s.scale||1)),fov=.64,margin=1.5*scale;
            const target=[(min[0]+max[0])/2,(min[1]+max[1]+3.2*scale)/2,(min[2]+max[2])/2];
            const depth=(max[2]-min[2])/2+margin;
            const distance=Math.max(9,((max[0]-min[0])/2+margin)/(Math.tan(fov/2)*Math.max(.1,aspect)),((max[1]-min[1]+3.2*scale)/2+.5*scale)/Math.tan(fov/2))+depth;
            const base={eye:[target[0],target[1],target[2]+distance],target,fov,far:Math.max(150,distance+depth+10)};
            const scene=this.director||(this.custom?.kind==='mmd'?{
                models:[{...this.custom,directorTransform:{scale:this.modelScale,rotationY:this.modelRotation}}],
                config:{formations:[]}
            }:null);
            const pose=root.PulseCameraBounds.still(base,scene,aspect);
            this.reducedCameraCache={key,pose};return pose;
        }
        diagnostics() {
            if (!this.available) return null;
            return { width: this.canvas.width, height: this.canvas.height, draws: this.drawCalls || 0,
                renderEngine:this.threeActive?'three':'webgl2',requestedEngine:this.renderEngine||'webgl2',
                framing:this.framingReport||null,
                three:this.threeRenderer?.diagnostics()||null,threeError:this.threeError||'',textureAnisotropy:this.textureAnisotropy||1,
                nonRigidPalettes:this.nonRigidPalettes||0,
                ik:(this.director?.models||[this.custom]).map(m=>m?.ikStats).filter(Boolean),
                shadowSize: this.shadow?.size || 0, shadowUnavailable: this.shadowUnavailable,
                shadowSpan:this.shadowSpan, shadowMode:this.shadowMode??null,
                textureBytes:this.resources().textureBytes,
                resources:{...this.resources(),limits:this.resourceLimits(),builtins:Resources.countGeos(this.geos.values()),
                    warning:this.resourceWarning||'',forcedTier:this.forcedTier||0,lod:this.lod||0,
                    trianglesSubmitted:this.trianglesSubmitted||0,trianglesSaved:this.trianglesSaved||0},
                effectBytes: (this.post?.bytes||0) + (this.shadow?.size||0)**2 * 4,
                details: !!this.post?.bytes, detailsUnavailable: !!this.postError, touchDisplay: !!this.touchDisplay,
                skippedSceneFrames:this.frameGate.skipped,expiredSceneFences:this.frameGate.forced,
                direction:this.directionReport,screened:this.screenedSets,
                horizon:!!this.horizonActive,horizonError:this.horizonError,
                audience:this.houseReport,animationMs:this.animationMs||0,submissionMs:this.submissionMs||0,
                hdr: !!this.post?.hdr, hdrFallback:this.post?.bytes?this.post.fallback:'',
                postPasses:this.post?.calls||0,postBytes:this.post?.bytes||0,
                contacts:!!(this.post?.bytes&&this.contactShadows&&this.shadow),
                level: Math.max(this.budget.level,this.forcedTier||0), frames: this.budget.count, percentiles: this.budget.percentiles() };
        }
        concertTarget(enabled) {
            const {width:w,height:h}=this.canvas;
            if(!enabled || !w || !h || w*h>2560*1440 || !root.PulseStagePost || this.postError){
                if(this.post?.bytes)this.post.release();
                return null;
            }
            try{
                this.post ||= new root.PulseStagePost(this.gl);
                this.post.resize(w,h,{hdr:this.hdrLighting,compact:!!(this.touchDisplay&&this.adaptiveRendering)});
                return this.post;
            }catch(e){
                this.postError=e.message||'Rendu indisponible';
                return null;
            }
        }
        shadowTarget(size) {
            const gl = this.gl;
            if (this.shadow?.size === size) return this.shadow;
            if (this.shadow) {
                gl.deleteTexture(this.shadow.texture);
                gl.deleteFramebuffer(this.shadow.framebuffer);
                this.shadow = null;
            }
            if (!size || this.shadowUnavailable) return null;
            const texture = gl.createTexture(), framebuffer = gl.createFramebuffer();
            if (texture && framebuffer) {
                gl.activeTexture(gl.TEXTURE3);
                gl.bindTexture(gl.TEXTURE_2D, texture);
                gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
                gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, texture, 0);
                gl.drawBuffers([gl.NONE]);
                gl.readBuffer(gl.NONE);
                const ready = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
                gl.bindFramebuffer(gl.FRAMEBUFFER, null);
                gl.bindTexture(gl.TEXTURE_2D, null);
                if (ready) return this.shadow = { size, texture, framebuffer };
            }
            gl.deleteFramebuffer(framebuffer);
            gl.deleteTexture(texture);
            this.shadowUnavailable = true;
            return null;
        }
        portraitCamera(slot) {
            const m=this.director?.models?.[slot]||(this.custom?.kind==='mmd'?this.custom:null);
            let head,center=[0,-.045,.24],height=.8;
            if(m){
                if(m.root.hidden)return null;
                if(!m.faceFrame){
                    const index=m.bones.findIndex(b=>/^(?:頭|head|j_bip_c_head|mixamorig:head)$/i.test(b.name));
                    if(index<0)return null;
                    const bind=m.pmx.bones[index].pos;
                    const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
                    for(const morph of m.pmx.morphs){
                        if(morph.type!==1||!/^(?:あ|い|え|お|う|まばたき|mouthopen|jawopen|blink|visemeaa)$/i.test(morph.name))continue;
                        for(const {index} of morph.items)for(let k=0;k<3;k++){
                            const v=m.pmx.positions[3*index+k]-bind[k];
                            if(!Number.isFinite(v))continue;
                            min[k]=Math.min(min[k],v);max[k]=Math.max(max[k],v);
                        }
                    }
                    const found=min.every(Number.isFinite);
                    m.faceFrame={index,center:found?min.map((x,k)=>(x+max[k])*.5):[0,.07/m.baseScale[0],0],
                        size:found?Math.max((max[1]-min[1])*3.35,(max[0]-min[0])*1.63):0};
                }
                const f=m.faceFrame;
                head=m.bones[f.index];center=f.center;
                height=C.clamp(Math.max(.64,m.baseScale[0]*f.size),.64,1.3);
                height*=Math.abs(m.root.s[0]/m.baseScale[0]);
            }else if(!this.custom)head=this.rigs[slot]?.parts.head;
            if(!head?.world)return null;
            const target=point(head.world,center),front=norm(Array.from(head.world.slice(8,11)));
            if(!target.every(Number.isFinite)||Math.abs(front[1])>.98||dot(front,front)<.5)return null;
            const distance=Math.max(.35,height*1.52);
            return {target,eye:target.map((v,k)=>v+front[k]*distance)};
        }
        async finishMenu(active) {
            // On a plain background the last library image can still be in
            // flight. Retire only that work before the count-in, never load
            // the song's scene or submit another draw.
            if(!this.available || !this.adaptiveRendering || !this.gl.fenceSync)return;
            const generation=this.contextGeneration,token=this.opening={};
            const ready=()=>this.opening===token && active() && this.available &&
                this.contextGeneration===generation && this.adaptiveRendering;
            try {
                this.frameGate?.clear();
                await Resources.openingFrame(this.gl,()=>true,ready);
            }finally{
                if(this.opening===token)this.opening=null;
            }
        }
        async prepareOpening(time,bpm,beat,active) {
            if (!this.available || !this.adaptiveRendering || this.directorPreview!==undefined ||
                this.directorClock || !this.gl.fenceSync) return [];
            const generation=this.contextGeneration,token=this.opening={};
            const ready=()=>this.opening===token && active() && this.available &&
                this.contextGeneration===generation && this.adaptiveRendering;
            const frames=[];
            const width=document.documentElement.clientWidth,height=root.innerHeight;
            try {
                this.frameGate?.clear();
                // Unknown hardware starts with a compact opening. Confirm a
                // severe miss with a second low-detail draw, never a busy loop.
                let tier=this.budget.count<8?2:this.budget.level;
                for(let i=0;i<2;i++) {
                    const sample=await Resources.openingFrame(this.gl,()=>{
                        const before=this.frame;
                        this.render(time,bpm,{beat,energy:.5,opening:{width,height,tier}});
                        return before!==this.frame;
                    },ready);
                    if(!sample || !ready())break;
                    frames.push({...sample,tier:Math.max(tier,this.forcedTier)});
                    if(sample.pending || sample.ms<160)break;
                    tier=2;
                }
                return ready()?frames:[];
            } finally {
                if(this.opening===token)this.opening=null;
            }
        }
        render(time = 0, bpm = 120, { menu = false, preview = false, portrait = false, dynamics = false, energy = .4,beat=time*bpm/60, audienceLog=null, combo=0, opening=null, orbitAngle=null } = {}) {
            if (!this.available)
                return;
            // Switching the existing cinema option also restores the archived silhouettes.
            if(studio&&typeof this.studioSculpted==='boolean'&&this.studioSculpted!==(this.cinematicLighting!==false))this.setCast(this.cast,this.costume);
            // V31: sample the audition clock at render time, not from an older UI timer.
            const directorClock=this.directorClock?.();
            if(directorClock){this.directorPreview=directorClock.time;bpm=directorClock.bpm;beat=directorClock.beat;}
            if(this.directorPreview!==undefined){time=this.directorPreview;menu=false;preview=true;if(!directorClock)beat=time*bpm/60;}
            else if(menu&&this.autoShowPlan&&this.autoShowPlan.mode!=='off'){const duration=this.autoShowPlan.duration;time=((time%duration)+duration)%duration;beat=root.PulseAutoShow.beatAt(this.autoShowPlan,time);}
            const plan=this.directorPreview!==undefined?null:this.autoShowPlan, A=root.PulseAutoShow;
            const surfaceW=opening?.width||this.canvas.clientWidth,surfaceH=opening?.height||this.canvas.clientHeight;
            const show=plan&&(!menu||preview)?A.sample(plan,time,{
                reduceMotion:this.reduceMotion,aspect:dynamics?720/320:(surfaceW||960)/(surfaceH||540),
                config:this.director?.config,skipCamera:this.reduceMotion||plan.overrides.camera,
                castPositions:plan.overrides.formations&&!this.director?this.rigs?.map(r=>[r.baseX*(this.spacing||1),0,r.baseZ]):null
            }):null;
            this.lastAutoShowSample=show;
            if(show){energy=show.section?.energy??energy;if(!this.reduceMotion&&!plan.overrides.stage&&show.stage&&show.stage!==this.stageId)this.setStage(show.stage);}
            const gl = this.gl, w = dynamics?720:portrait?640:this.directorPreview!==undefined?960:surfaceW, h = dynamics?320:portrait?280:this.directorPreview!==undefined?432:surfaceH;
            if (!w || !h)
                return;
            const cinema = this.cinematicLighting && !this.reducedEffects && this.quality > 1;
            const nativeEffects=cinema&&this.concertDetails?this.nativeEffects:null;
            const adaptive = cinema && this.adaptiveRendering && this.directorPreview === undefined;
            const limits=this.resourceLimits(),metrics=this.resources();
            const pressure=Resources.pressure(metrics,limits);
            this.resourceWarning=pressure.message;
            this.forcedTier=adaptive?pressure.minimum:0;
            const level = adaptive ? Math.max(opening?.tier??this.budget.level,this.forcedTier) : 0;
            const textureBudget=cinema?root.PulseTextureQuality?.budget({quality:this.quality,mobile:this.touchDisplay,tier:level}):1;
            if(textureBudget!==this.textureQualityBudget||(this.director||this.custom)!==this.textureQualityOwner)this.applyTextureQuality(level);
            const lod=adaptive?Math.max(level,this.touchDisplay?1:0):0;
            this.lod=lod;
            this.trianglesSubmitted=this.trianglesSaved=0;
            // Cap the preview framebuffer independently from material and lighting quality.
            const ratio=dynamics ? 1 : preview&&this.previewLimit
                ? Math.min(root.devicePixelRatio||1,this.previewLimit[0]/w,this.previewLimit[1]/h)
                : root.devicePixelRatio||1;
            const [width,height] = SceneBudget.resolution(w,h,ratio,this.quality,adaptive,this.touchDisplay,level);
            if(this.canvas.width!==width)this.canvas.width=width;
            if(this.canvas.height!==height)this.canvas.height=height;
            gl.viewport(0, 0, this.canvas.width, this.canvas.height);
            gl.clearColor(.017, .026, .05, 1);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            gl.useProgram(this.program);
            let event = menu ? null : this.eventAt(time), mode = event?.camera || this.cameraMode, dance = event?.dance || this.dance;
            if (!this.reduceMotion && event?.stage && event.stage !== this.stageId && (!show||plan.overrides.stage))
                this.setStage(event.stage);
            const animationStart=performance.now();
            if(this.director?.models?.length)this.animateDirector(Math.max(0,time),show&&!plan.overrides.formations?show.form:null);
            if(this.custom?.kind==='mmd'){this.animateMMD(this.custom,Math.max(0,time));const m=this.custom,rot=quatEuler(0,(this.modelRotation||0)*Math.PI/180,0),f=this.modelScale||1;m.root.s=m.baseScale.map(v=>v*f);m.root.q=rot;m.root.p=point(trs([0,0,0],rot,[f,f,f]),m.basePosition);world(m.root);}
            if(this.director&&!menu&&!this.director.activeCamera){const cut=[...(this.director.config.cuts||[])].reverse().find(c=>c.time<=time);if(cut)mode=cut.camera;}
            const preset = STAGES.find(x => x.id === this.stageId);
            const auditorium=!!(cinema&&this.concertDetails&&this.lights&&level<2&&this.instancing&&root.PulseHouse);
            if(auditorium&&!this.house)
                this.house=root.PulseHouse.create(this,preset,{node,add,quatEuler,rgb});
            this.house?.activate(auditorium);
            // A GPU tier drop may hide scenery. Keep the shot on the same musical beat.
            const theme=cinema&&this.concertDetails&&this.lights?root.PulseHouse?.LOOKS[this.venue?.look]:null;
            const cue=Direction.sample(this.venue?.look,theme,beat,this.reduceMotion);
            const extent=()=>{
                if(this.director)return (this.director.models.length-1)*(this.director.config?.spacing||1.7)*.5;
                if(this.custom)return 0;
                return Math.max(0,...this.rigs.map(r=>Math.abs(r.baseX*(this.spacing||1))));
            };
            const pose=(shot,t)=>{
              if(shot==='tour')return this.reduceMotion?pose('front',t):Direction.circle(beat,w/h,extent());
              if(cue&&shot==='auto'&&!this.reduceMotion)return Direction.camera(cue.framing,w/h,extent());
              if(shot==='auto')shot=this.reduceMotion?'front':['front','orbit','wide','close'][Math.floor(Math.max(0,beat)/16)%4];
              if(this.reduceMotion&&shot==='orbit')shot='front';
              let eye=[0,2.55,7.6],target=[0,1.6,0];
              if(shot==='close'){eye=[.3,2.75,4.4];target=[0,2.03,0];}
              if(preview&&shot==='rehearsal'){eye=[0,1.95,5.55];target=[0,1.5,0];}
              if(shot==='wide')eye=[.6,3.7,10];
              if(shot==='high'){eye=[0,7,6];target=[0,1,0];}
              if(shot==='orbit'){const a=Math.sin(t*.15)*.46;eye=[Math.sin(a)*8,2.8,Math.cos(a)*8];}
              if(theme?.aim&&shot!=='close'&&!this.reduceMotion){
                  eye[1]+=theme.aim;
                  eye[2]*=1+theme.aim*.35;
              }
              return {eye,target};
            };
            if(menu)mode=this.cameraMode==='auto'&&!cue?'front':this.cameraMode;
            let current=pose(mode,time);
            if(this.director?.activeCamera&&!menu){current={eye:this.director.activeCamera.eye,target:this.director.activeCamera.target};}
            else if(this.custom?.kind==='mmd'&&this.custom.activeCamera&&!menu){current={eye:this.custom.activeCamera.eye,target:this.custom.activeCamera.target};}
            if(event&&!this.reduceMotion&&this.blend>0&&!(this.custom?.kind==='mmd'&&this.custom.activeCamera)&&!this.director?.activeCamera){
              const index=this.events.indexOf(event),previous=index>0?this.events[index-1].camera:this.cameraMode;
              let mix=C.clamp((time-event.time)/this.blend,0,1);mix=mix*mix*(3-2*mix);
              const old=pose(previous,time);current={eye:current.eye.map((v,i)=>old.eye[i]+(v-old.eye[i])*mix),target:current.target.map((v,i)=>old.target[i]+(v-old.target[i])*mix)};
            }
            let adjusted=false;
            if(show&&!plan.overrides.camera&&show.camera){
                if(!this.reduceMotion&&this.groupFraming!=='off'&&this.groupFraming!=='all'&&(this.director||this.custom?.kind==='mmd')){
                    const actors=this.director?.models||[this.custom];
                    const camera=show.camera;
                    show.camera=root.PulseCameraBounds.follow(camera,actors,this.director?.accessories,w/h);
                    adjusted=show.camera!==camera;
                }
                current={eye:show.camera.eye,target:show.camera.target};
            }
            const inspect=preview&&!this.director&&!this.custom&&Number.isFinite(orbitAngle);
            if(inspect)current=Direction.circle(orbitAngle*64/360,w/h,extent());
            const calmCamera=this.reduceMotion&&!inspect?this.reducedCamera(w/h):null;
            if(calmCamera)current=calmCamera;
            let activeMmdCam=calmCamera||(show&&!plan.overrides.camera?show.camera:null)||this.director?.activeCamera||((this.custom?.kind==='mmd')?this.custom.activeCamera:null);
            const framedModels=this.director?.models||(this.custom?.kind==='mmd'?[this.custom]:[]);
            const groupSafety=this.groupFraming==='all'&&!calmCamera&&!portrait&&framedModels.length>0;
            if(groupSafety){
                const base={...activeMmdCam,...current,fov:activeMmdCam?.fov??.64};
                const fit=root.PulseCameraBounds.follow(base,framedModels,this.director?.accessories,w/h);
                adjusted=fit!==base;activeMmdCam=fit;current=fit;
            }
            this.framingReport={mode:this.groupFraming||'auto',actors:framedModels.filter(m=>!m.root.hidden).length,
                adjusted,orthographic:!!activeMmdCam?.orthographic,
                policy:calmCamera?'still':groupSafety?'all':show&&!plan.overrides.camera?'generated':'authored'};
            this.eye=current.eye;this.target=current.target;this.frame++;
            let viewMatrix=lookAt(this.eye,this.target,activeMmdCam?.up),vp=mul(cameraProjection(activeMmdCam,w/h,activeMmdCam?.far??150),viewMatrix);
            if(lod!==this.sceneryLOD)this.prepareInstances(this.environment,lod);
            const rig=this.director?.models?.find(m=>m.sceneLight)||this.custom;
            const shade=this.director?.models?.find(m=>m.sceneShadow)?.sceneShadow||this.custom?.sceneShadow;
            this.shadowMode=shade?.mode;
            // VMD encodes (10000 - slider) / 100000. Map to the stage's bounded
            // orthographic footprint. Type 2 concentrates it on the performer.
            const scale=shade?.mode?C.clamp(shade.distance,0,.1)/.01125*(shade.mode===2?1.5:1):1;
            const span=4+12/(1+scale);
            const light=(show&&!plan.overrides.lighting?show.light:null)||(this.reduceMotion&&this.director?root.PulseDirector.sampleTrack(this.director.config.lightTrack,0,'light'):this.director?.activeLight)||rig?.sceneLight;
            // MMD stores the incoming light vector. Keep the shadow camera aligned with it.
            const lighting=light?null:cue;
            const d=light?.direction||lighting?.source;
            if(d||this.vmdDirection||span!==(this.shadowSpan??10)){
                this.shadowSpan=span;
                this.lightProjection[0]=this.lightProjection[5]=2/span;
                gl.uniform1f(this.u.ShadowSpan,span);
                this.vmdDirection=d&&Math.hypot(...d)>.0001?norm(d.map(x=>-x)):null;
                const dir=this.vmdDirection||[-1/3,2/3,2/3];
                const origin=dir.map((v,i)=>v*15+(i===1?1:0));
                if(Math.hypot(dir[0],dir[2])<.001)origin[0]+=.015;
                this.lightVP=mul(this.lightProjection,lookAt(origin,[0,1,0]));
                gl.uniform3fv(this.u.Key,dir);
                gl.uniformMatrix4fv(this.u.LightVP,false,this.lightVP);
            }
            const fill=lighting?.fill;
            gl.uniform2f(this.u.DiffuseRange,fill?.[0]??.22,fill?.[1]??.96);
            gl.uniform3fv(this.u.LightColor,light?.color || lighting?.key || (cinema ? FILL[preset.id] : FILL.arena));
            gl.uniform1f(this.u.LightIntensity,light?.intensity??lighting?.gain??1);
            this.directionReport=cue?{id:cue.id,cycle:cue.cycle,fill:fill?.slice()||null,lightTrack:!!light}:null;
            gl.uniform3fv(this.u.Eye, this.eye);
            this.concertTint=auditorium?this.house.tint:rgb(preset.a);
            gl.uniform3fv(this.u.Accent,this.concertTint);
            const decorTime=this.reduceMotion?0:time,decorEnergy=this.reduceMotion?.4:energy;
            this.bars.forEach((b, i) => { let height = .15 + Math.abs(Math.sin(decorTime * 2.7 + i * .43)) * (.8 + decorEnergy * .8); b.s[1] = height; b.p[1] = .55 + height / 2; });
            if(this.concertFX)this.concertFX.hidden=!this.lights;
            this.beams?.forEach(({pivot,index})=>{pivot.q=quatEuler(.1+Math.sin((this.reduceMotion?0:time)*.42+index)*.18,0,Math.sin((this.reduceMotion?0:time)*.65+index*1.2)*.5);});
            this.lightsticks?.forEach((n,i)=>{n.q=quatEuler(0,0,this.reduceMotion?0:Math.sin(beat*Math.PI+i*.4)*.35);});
            this.particles.forEach((p, i) => p.p = [Math.sin(i * 12.3 + decorTime * .15) * 4, 3.7 - ((decorTime * .22 + i * .31) % 3.4), Math.cos(i * 2.7 + decorTime * .13) * 3]);
            if (this.custom) {
                if(this.custom.kind!=='mmd'){this.animateGLB(this.custom, Math.max(0, time));const m=this.custom,rot=quatEuler(0,(this.modelRotation||0)*Math.PI/180,0),f=this.modelScale||1;m.root.s=m.baseScale.map(v=>v*f);m.root.q=rot;m.root.p=point(trs([0,0,0],rot,[f,f,f]),m.basePosition);world(this.custom.root);}
            }
            else {
                this.rigs.forEach((r,i)=>{
                  if(r.pendingAuthorModel){r.hidden=true;return;}
                  const autoDance=show&&!plan.overrides.choreography?show.dances[i]:null;
                  const form=show&&!plan.overrides.formations?show.form:null,pos=form?show.positions[i]:null;
                  r.hidden=form?.visible?.[i]===false;r.p[0]=pos?pos[0]:r.baseX*(this.spacing||1);r.p[2]=pos?pos[2]:r.baseZ;
                  if(autoDance)this.animatePhrase(r,i,show,plan.danceTracks[i]);
                  else {
                      const style=menu&&!preview?'pose':dance;
                      this.animateRig(r,beat*60/bpm,bpm,i,style);
                      if(r.parts.face||r.parts.meters)
                          this.plantFeet(r,beat,{style,phase:0,energy});
                  }
                  this.animateFace(r,time,i,form?.lead??0,autoDance&&form&&this.cinematicLighting&&!this.reducedEffects?show:null);
                });
                world(this.performers);
            }
            if(portrait){
                const slot=this.faceTrack?.slot>=0?this.faceTrack.slot:
                    (this.director?this.faceLead:show?.form?.lead)??0;
                const close=this.portraitCamera(slot);
                if(close){
                    this.eye=close.eye;this.target=close.target;
                    viewMatrix=lookAt(close.eye,close.target);
                    vp=mul(cameraProjection(null,w/h),viewMatrix);
                    gl.uniform3fv(this.u.Eye,this.eye);
                }
            }
            this.houseReport=null;
            // Keep the entire turn clear, even when the concert tier temporarily drops.
            const guard=groupSafety||inspect||!!cue||mode==='tour'||(event&&this.blend>0&&time-event.time<this.blend&&
                (this.events[this.events.indexOf(event)-1]?.camera||this.cameraMode)==='tour');
            if(auditorium||guard){
                const models=this.director?.models?.map(m=>m.root)||
                    (this.custom?[this.custom.root]:this.rigs);
                const motions=this.director?.models||(this.custom?.kind==='mmd'?[this.custom]:null);
                // The fourth component carries the vertical half extent for
                // the audience. Static obstacles use the same xyz centres.
                const actors=motions?motions.map(m=>root.PulseCameraBounds.worldBox(m)).filter(Boolean)
                    .map(box=>[...box.centre,box.half[1]]):
                    models.filter(n=>!n.hidden).map(n=>[n.world[12],n.world[13]+1.24,n.world[14],1.24]);
                if(!actors.length)actors.push(this.target);
                if(guard)Layout.protect(this,actors);
                if(auditorium){
                    const cheer=root.PulseHouse.response(audienceLog,time,combo);
                    this.houseReport=this.house.animate(beat,decorEnergy,cheer,actors,level,adaptive&&this.touchDisplay,vp);
                }
            }
            if(!guard&&this.screenedSets)Layout.protect(this,null);
            world(this.environment);
            const submitStart=performance.now();
            let gpuQuery;
            try{gpuQuery=this.gpuMeter?.begin();}catch{this.gpuMeter?.fail();}
            try{
            this.animationMs=submitStart-animationStart;
            let list = [];
            function collect(n) {if(n.hidden||n.screened)return; if (n.geo)
                list.push(n); n.children.forEach(collect); }
            collect(this.environment);
            const firstActor = list.length;
            if(this.director?.models?.length){
                this.director.models.forEach(m=>collect(m.root));
                this.director.accessories?.forEach(m=>collect(m.root));
            } else collect(this.custom ? this.custom.root : this.performers);
            // Both the depth pass and colour pass use the same selected mesh.
            // Imported levels only re-index rigid islands. The palette, split
            // seams, cloth and morph targets always use the source attributes.
            const focal=this.canvas.height*.5*Math.hypot(vp[1],vp[5],vp[9]);
            for(let i=0;i<list.length;i++){
                const n=list[i];let detail=lod;
                if(adaptive&&i>=firstActor&&n.geo.primitive){
                    const m=n.world;
                    const z=vp[3]*m[12]+vp[7]*m[13]+vp[11]*m[14]+vp[15];
                    const size=Math.max(Math.hypot(m[0],m[1],m[2]),Math.hypot(m[4],m[5],m[6]),Math.hypot(m[8],m[9],m[10]));
                    const projected=focal*size/Math.max(.05,z);
                    // Keep the face and large shapes round on close-ups, including mobile.
                    detail=projected<11?2:projected<42?Math.max(1,lod):Math.min(1,level);
                }
                n.renderGeo=this.lodMesh(n,detail);
            }
            this.threeActive=false;
            if(this.renderEngine==='three'&&cinema&&root.PulseThreeStage&&this.threeFailedGeneration!==this.contextGeneration){
                try{
                    this.threeRenderer ||= new root.PulseThreeStage.Renderer(this);
                    const rendered=this.threeRenderer.render(list,{vp,viewMatrix,width:this.canvas.width,height:this.canvas.height,
                        firstActor,level,lightColor:light?.color||lighting?.key||FILL[preset.id],
                        lightDirection:this.vmdDirection||[-1/3,2/3,2/3],lightIntensity:light?.intensity??lighting?.gain??1});
                    this.restoreNativeState();
                    if(rendered){
                        const info=this.threeRenderer.diagnostics();this.threeActive=true;this.threeError='';
                        if(!this.threeWarmed){this.budget.suspend();this.threeWarmed=true;this.threeWarmupMs=performance.now()-submitStart;}
                        this.drawCalls=info.drawCalls||0;this.trianglesSubmitted=info.triangles||0;
                        this.instanceDraws=info.instanceDraws||0;this.instanceCount=info.instances||0;this.shadowDraws=info.shadowDraws||0;
                        this.edgeDraws=0;this.framePost=false;this.submissionMs=performance.now()-submitStart;
                        return;
                    }
                    const issue=this.threeRenderer.diagnostics();
                    if(issue.fallback==='render-error')throw Error(issue.error||'Rendu Three.js interrompu.');
                    if(issue.fallback==='textures-pending')this.budget.suspend();
                    this.threeError=issue.error||issue.fallback||'Rendu classique de secours.';
                }catch(error){
                    this.threeError=error.message;this.threeFailedGeneration=this.contextGeneration;
                    this.threeRenderer?.dispose();this.threeRenderer=null;this.restoreNativeState();
                }
            }
            this.edgeDraws = 0;
            this.nonRigidPalettes=0;this.paletteUploads=0;const palettes=new Map();let lastPalette=null;
            const draw = (n, matrix, depth, layer=0) => {
                const material=cinema&&n.surface;
                gl.uniform1i(this.u.MMD,!!material);
                const geo=n.renderGeo;
                this.trianglesSubmitted+=geo.count/3;
                this.trianglesSaved+=(n.geo.count-geo.count)/3;
                gl.bindVertexArray(geo.vao);
                gl.uniformMatrix4fv(this.u.MVP, false, mul(matrix, n.world));
                gl.uniform4fv(this.u.Color, n.color || [1, 1, 1, 1]);
                gl.uniform1i(this.u.Texture, !!n.texture);
                if (n.texture) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, n.texture); }
                if (!depth) {
                    // Keep the existing material switch authoritative when skin is disabled.
                    const sculptSurface=cinema&&n.studioSurface&&
                        (n.studioSurface!=='skin'||n.material===1);
                    gl.uniform1i(this.u.Material, layer || (sculptSurface ? SCULPT_MATERIAL[n.studioSurface] : n.material) || (cinema&&geo.sceneryMaterial) || 0);
                    if(n.pbr){
                        gl.uniform2fv(this.u.Pbr,n.pbr);
                        gl.uniform1i(this.u.MetalTexture,!!n.metalMap);
                        if(n.metalMap){gl.activeTexture(gl.TEXTURE7);gl.bindTexture(gl.TEXTURE_2D,n.metalMap);}
                    }
                    gl.uniform4fv(this.u.TexMul,n.surface?.textureMul||[1,1,1,1]);
                    gl.uniform4fv(this.u.TexAdd,n.surface?.textureAdd||[0,0,0,0]);
                    gl.uniform4fv(this.u.SphereMul,n.surface?.sphereMul||[1,1,1,1]);
                    gl.uniform4fv(this.u.SphereAdd,n.surface?.sphereAdd||[0,0,0,0]);
                    if(material){
                        gl.uniform1i(this.u.NoReceive,!!n.noReceive);
                        gl.uniform1i(this.u.TwoSides,!n.cull);
                        gl.uniform3fv(this.u.Ambient,material.ambient);
                        gl.uniform4f(this.u.Specular,...material.specular,material.specPower);
                        gl.uniform1i(this.u.Ramp,n.toonTexture?-1:n.ramp);
                        gl.uniform4fv(this.u.ToonMul,material.toonMul);
                        gl.uniform4fv(this.u.ToonAdd,material.toonAdd);
                        if(n.toonTexture){
                            gl.activeTexture(gl.TEXTURE4);
                            gl.bindTexture(gl.TEXTURE_2D,n.toonTexture);
                        }
                    }
                    const emission=n.surface&&nativeEffects?.has('autoluminous')&&Math.max(...n.color.slice(0,3))>.88 ? .26 : 0;
                    gl.uniform1i(this.u.NativeToon,!!(n.surface&&nativeEffects?.has('toon')));
                    gl.uniform1f(this.u.Glow, (n.glow || 0)+emission);
                    gl.uniform1i(this.u.Sphere, !!n.sphereTexture);
                    gl.uniform1i(this.u.SphereMode, n.sphereMode||0);
                    if(n.sphereTexture){gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,n.sphereTexture);}
                    gl.depthMask(layer !== 6 && (n.color?.[3] ?? 1) >= .98);
                }
                gl.uniform1i(this.u.Skinned, !!n.skin);
                if (n.skin) {
                    let matrices=palettes.get(n.skin);
                    if(!matrices){
                        matrices=n.skin._palette||=new Float32Array(n.skin.joints.length*16);
                        const inverse=inv(n.world);
                        n.skin.rigid=true;
                        n.skin.singularCount=0;
                        for(let i=0;i<n.skin.joints.length;i++){
                            const bone=mul(mul(inverse,n.skin.joints[i].world),n.skin.inverse[i]);
                            if(n.skin.mmd&&!root.PulseSkinning.rigid(bone)){
                                n.skin.rigid=false;
                                if(root.PulseSkinning.singular(bone))n.skin.singularCount++;
                            }
                            matrices.set(bone,i*16);
                        }
                        if(!n.skin.rigid)this.nonRigidPalettes++;
                        palettes.set(n.skin,matrices);
                    }
                    gl.uniform1i(this.u.RigidPalette,n.skin.rigid);
                    gl.activeTexture(gl.TEXTURE1);
                    gl.bindTexture(gl.TEXTURE_2D, this.boneTex);
                    if(lastPalette!==n.skin){gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 4, n.skin.joints.length, gl.RGBA, gl.FLOAT, matrices);lastPalette=n.skin;this.paletteUploads++;}
                }
                if(material&&n.cull){
                    // Right-handed projection reverses PMX's front-facing winding.
                    gl.enable(gl.CULL_FACE);
                    gl.cullFace(gl.FRONT);
                    try{gl.drawElements(gl.TRIANGLES, geo.count, gl.UNSIGNED_INT, 0);}
                    finally{gl.cullFace(gl.BACK);gl.disable(gl.CULL_FACE);}
                }else gl.drawElements(gl.TRIANGLES, geo.count, gl.UNSIGNED_INT, 0);
                // Count each submitted colour surface just once, even when
                // mixed alpha textures require a second pass. This does not
                // establish on-screen coverage or artistic fidelity.
                if(!depth&&n.receipt&&n.lastSubmission!==this.frame&&n.color[3]>=.02&&geo.count){
                    const record=n.receipt;
                    if(record.frame!==this.frame){
                        record.frame=this.frame;
                        record.triangles=record.surfaces=record.litSurfaces=record.outlines=0;
                    }
                    record.surfaces++;
                    record.triangles+=geo.count/3;
                    if(Math.max(n.color[0],n.color[1],n.color[2])>.88)record.litSurfaces++;
                    n.lastSubmission=this.frame;
                }
                const edge = n.surface?.edge;
                if (!depth && layer !== 6 && cinema && edge && n.color[3] >= .98 && geo.count) {
                    this.trianglesSubmitted+=geo.count/3;
                    // The PMX/PMD Z reflection reverses winding. Keep CCW back faces
                    // and reuse the part's VAO, texture and current bone palette.
                    gl.enable(gl.CULL_FACE);
                    gl.depthMask(false);
                    gl.uniform1i(this.u.Material, 4);
                    gl.uniform4fv(this.u.Color, edge.color);
                    gl.uniform3f(this.u.Outline, 2/w, 2/h, edge.size);
                    try {
                        gl.drawElements(gl.TRIANGLES, geo.count, gl.UNSIGNED_INT, 0);
                        this.edgeDraws++;
                        if(n.receipt)n.receipt.outlines++;
                    } finally {
                        gl.uniform3f(this.u.Outline, 0, 0, 0);
                        gl.uniform1i(this.u.Material, n.material || 0);
                        gl.uniform4fv(this.u.Color, n.color);
                        gl.depthMask(true);
                        gl.disable(gl.CULL_FACE);
                    }
                }
            };
            const shadowSize = (this.quality >= 2 && !(adaptive && this.touchDisplay) ? 1024 : 512) >> level;
            const shadow = this.shadowTarget(cinema && this.shadowMode!==0 && level < 2 && this.lights && list.length > firstActor ? shadowSize : 0);
            this.shadowDraws = 0;
            if (shadow) {
                // Both passes share the animated geometry, palette cache and alpha cutouts.
                gl.activeTexture(gl.TEXTURE3);
                gl.bindTexture(gl.TEXTURE_2D, null);
                gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.framebuffer);
                gl.viewport(0, 0, shadow.size, shadow.size);
                gl.clear(gl.DEPTH_BUFFER_BIT);
                gl.uniform1i(this.u.DepthPass, 1);
                try {
                    for (let i=firstActor; i<list.length; i++) {
                        const n = list[i];
                        if (n.skipShadow||n.noCast||(n.color?.[3] ?? 1) < .98) continue;
                        draw(n, this.lightVP, true);
                        this.shadowDraws++;
                    }
                } finally {
                    gl.uniform1i(this.u.DepthPass, 0);
                    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
                    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
                }
                gl.activeTexture(gl.TEXTURE3);
                gl.bindTexture(gl.TEXTURE_2D, shadow.texture);
            }
            const post = this.concertTarget(cinema && this.concertDetails && this.quality >= 2 && !level);
            gl.uniform1i(this.u.LinearOutput,!!post?.hdr);
            if(post){
                if(post.hdr)gl.clearColor(.0032,.0046,.0072,1);
                gl.bindFramebuffer(gl.FRAMEBUFFER,post.targets[0].fbo);
                gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
            }
            // Authored light tracks always take precedence over automatic washes.
            const wash = post && !light && !this.reduceMotion && this.lights;
            const phase = beat*Math.PI*.25;
            if(lighting&&!level)gl.uniform4fv(this.u.Wash,lighting.wash);
            else gl.uniform4f(this.u.Wash,2.4*Math.cos(phase),2.6,1.3+Math.sin(phase),
                wash ? 1.8+.65*Math.cos(beat*Math.PI) : 0);
            gl.uniformMatrix4fv(this.u.View, false, viewMatrix);
            gl.uniform1i(this.u.Cinema, !!cinema);
            gl.uniform1i(this.u.Shafts, !!shadow && level === 0 && this.quality >= 2);
            gl.uniform1f(this.u.Texel, shadow ? 1/shadow.size : 0);
            list.sort((a, b) => (b.color?.[3] ?? 1) - (a.color?.[3] ?? 1));
            this.drawInstances(vp, list);
            const layers=[];
            let extraDraws=0;
            this.horizonActive=false;
            if(!cue&&this.horizon){
                this.horizon.release();
                this.horizon=null;
            }
            if(cue&&!level&&root.PulseHorizon&&!this.horizonError){
                try {
                    this.horizon??=root.PulseHorizon.create(gl,FILMIC);
                    this.horizon.draw(this,cue,viewMatrix,portrait ? .64 : (activeMmdCam?.fov??.64),w/h,post?.hdr);
                    this.horizonActive=true;
                    this.trianglesSubmitted++;
                    extraDraws++;
                } catch(e) {
                    // A backdrop failure must leave the solid scene and the HUD playable.
                    this.horizonError=e.message||'Panorama indisponible';
                }
            }
            for (const n of list) {
                if (n.surface && (n.color[3]<.98 || n.alphaTexture)) {
                    n.viewDepth=root.PulseMMDSurface.viewDepth(n,viewMatrix);
                    layers.push(n);
                    if (n.color[3]<.98) continue;
                    extraDraws++;
                }
                gl.uniformMatrix4fv(this.u.Model, false, n.world);
                draw(n, vp, false, n.alphaTexture ? 5 : 0);
            }
            if(layers.length){
                layers.sort((a,b)=>a.viewDepth-b.viewDepth);
                // Straight-alpha colour, source-over coverage for the transparent canvas.
                gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
                try {
                    for (const n of layers) {
                        gl.uniformMatrix4fv(this.u.Model, false, n.world);
                        draw(n, vp, false, 6);
                    }
                } finally {
                    gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
                    gl.depthMask(true);
                }
            }
            gl.depthMask(true);
            gl.bindVertexArray(null);
            this.contactGain=nativeEffects?.has('shadow')?1.25:1;
            this.frameCinema=!!cinema;
            this.framePost=!!post;
            this.frameEffects=nativeEffects;
            if(post){
                this.postWeights=[
                    this.haloIntensity*((nativeEffects?.has('bloom')?1.35:1)+(nativeEffects?.has('diffusion') ? .2 : 0)),
                    this.ambientOcclusion?(nativeEffects?.has('ssao')?1.35:1):0,
                    this.deckReflections?1:0
                ];
                post.compose(this,vp,inv(vp));
            }
            this.submissionMs=performance.now()-submitStart;
            this.drawCalls = (post?.calls||0) + list.length + extraDraws + this.instanceDraws + this.shadowDraws + this.edgeDraws;
            }finally{try{if(gpuQuery)this.gpuMeter?.end(gpuQuery);}catch{this.gpuMeter?.fail();}}
        }

        async loadMMD(modelBuffer, motionBuffers = [], poseText = null, textureFiles = [], name = 'MMD', preserve = false, previousTextureBytes = 0, motionInfo = [], fit = {}) {
            if (!this.available) throw Error('WebGL 2 indisponible pour MMD.');
            if (!root.PulseMMD) throw Error('Runtime MMD absent.');
            const generation=this.contextGeneration||0;
            const startLoad=performance.now();
            const sig=String.fromCharCode(...new Uint8Array(modelBuffer,0,Math.min(modelBuffer.byteLength,4))),pmx=sig.startsWith('PMX ')?root.PulseMMD.parsePmx(modelBuffer,{full:true}):root.PulseMMD.parsePmd(modelBuffer,{full:true});
            const compatibilityWarnings=root.PulseMMDCompat.validateModel(pmx);
            const parsedAt=performance.now();
            if (pmx.bones.length > this.boneCapacity) throw Error(`Ce modèle MMD contient ${pmx.bones.length} os ; limite du renderer : ${this.boneCapacity}.`);
            if (pmx.vertexCount > 350000 || pmx.indices.length/3 > 500000) throw Error('Modèle MMD trop complexe pour le runtime temps réel.');
            const motions=motionBuffers.map((b,i)=>{
                const data=root.PulseMMD.parseVmd(b,{full:true});
                return motionInfo[i]?.aliases?root.PulseMMDProject.restoreNames(data,motionInfo[i]):data;
            });
            let tracks=root.PulseMMD.compileMotions(motions);
            if(root.PulseRigMap&&tracks.boneTracks.size){
                tracks=root.PulseRigMap.compileFor(tracks,null,root.PulseRigMap.profile(pmx));
                if(tracks.retargeted)compatibilityWarnings.push(tracks.retargeted+' alias d’os appliqués.');
            }
            const pose=poseText?root.PulseMMD.parseVpd(poseText,{full:true}):null;
            const modelRoot=node(name), boneRoot=add(modelRoot,node('mmd-skeleton'));
            const bones=pmx.bones.map((b,i)=>{const parent=b.parent>=0?pmx.bones[b.parent]:null;const base=parent?b.pos.map((x,k)=>x-parent.pos[k]):b.pos;const n=node(b.name,base);n.baseP=[...base];n.baseQ=[0,0,0,1];n.mmdIndex=i;return n});
            for(let i=0;i<bones.length;i++){const pi=pmx.bones[i].parent;if(pi>=0&&pi<bones.length)add(bones[pi],bones[i]);else add(boneRoot,bones[i]);}
            world(modelRoot);const inverse=bones.map(b=>inv(b.world));
            async function tgaOf(blob){return root.PulseMMDCompat.parseTGA(await blob.arrayBuffer());}
            const gl=this.gl, textures=[], warnings=[...compatibilityWarnings], opaque=new Set();
            const uploaded=new Map(), limit=gl.getParameter(gl.MAX_TEXTURE_SIZE);
            const limits=this.resourceLimits();
            let textureReductions=0;
            let textureBytes=0;
            const current=()=>this.available&&generation===this.contextGeneration&&!gl.isContextLost();
            const paths=[...pmx.textures],ramps=new Map();
            for(const mat of pmx.materials){
                if(mat.toonFlag!==1||mat.toon<0||mat.toon>9||ramps.has(mat.toon))continue;
                const path='toon'+String(mat.toon+1).padStart(2,'0')+'.bmp';
                const local=root.PulseMMDCompat.resolveTexture(textureFiles,name,path);
                if(local.file&&!paths.includes(path))paths.push(path);
                ramps.set(mat.toon,local.file?paths.indexOf(path):-1);
            }
            for(const path of paths){
                if(!current())break;
                this.onTextureProgress?.(textures.length+1,pmx.textures.length);
                const resolved=root.PulseMMDCompat.resolveTexture(textureFiles,name,path);
                if(resolved.warning)warnings.push(resolved.warning);
                const file=resolved.file;
                if(!file){textures.push(null);continue;}
                const source=file.blob||file;
                if(uploaded.has(source)){textures.push(uploaded.get(source));continue;}
                let tex=null;
                try {
                    const blob=source,isTGA=/\.tga$/i.test(path);
                    let image=isTGA?await tgaOf(blob):await Resources.bitmap(blob);
                    if(!current()){image.close?.();break;}
                    const left=limits.textureLimit-previousTextureBytes-textureBytes;
                    const target=Resources.fit(image.width,image.height,Math.min(limit,limits.size),left);
                    if(!target||target.lod&&Math.max(target.w,target.h)<4){
                        image.close?.();throw Error('Limite de texture ou de mémoire graphique dépassée.');
                    }
                    if(target.lod){
                        const original=image;
                        try{image=await Resources.resample(original,target,isTGA)}
                        finally{original.close?.()}
                        textureReductions++;
                        warnings.push('Texture adaptée à la scène · '+path+' · '+target.w+' × '+target.h);
                    }
                    const bytes=target.bytes;
                    if(!current()){image.close?.();break;}
                    // Finish decoding before binding. Live rendering also uses the texture units.
                    tex=gl.createTexture();
                    this.textureSources.set(tex,{blob,width:image.width,height:image.height,data:isTGA?image.data:null});
                    gl.activeTexture(gl.TEXTURE0);
                    gl.bindTexture(gl.TEXTURE_2D,tex);
                    if(isTGA){
                        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,image.width,image.height,0,gl.RGBA,gl.UNSIGNED_BYTE,image.data);
                        if(!image.hasAlpha)opaque.add(tex);
                    }else{
                        try{gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);}
                        finally{image.close?.();}
                    }
                    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
                    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
                    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);
                    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);
                    gl.generateMipmap(gl.TEXTURE_2D);
                    if(root.PulseTextureQuality)this.textureAnisotropy=root.PulseTextureQuality.apply(gl,tex,gl.TEXTURE_2D,
                        this.cinematicLighting===false||this.reducedEffects?1:root.PulseTextureQuality.budget({quality:this.quality,mobile:this.touchDisplay,tier:Math.max(this.budget?.level||0,this.forcedTier||0)}));
                    uploaded.set(source,tex);
                    textureBytes+=bytes;
                    textures.push(tex);
                    if(uploaded.size%4===0)await new Promise(resolve=>setTimeout(resolve,0));
                }catch(e){
                    if(tex&&current())gl.deleteTexture(tex);
                    textures.push(null);
                    warnings.push('Texture non chargée : '+path+' ('+e.message+')');
                }
            }
            if(!current())throw Error('Chargement MMD annulé, contexte graphique renouvelé.');
            const lodStart=performance.now();
            let alternates=[];
            if(MeshLOD&&pmx.indices.length>=135000){
                try{alternates=await MeshLOD.prepare(pmx,current)}
                catch(e){warnings.push('Détail original conservé · '+e.message)}
            }
            if(!current())throw Error('Chargement MMD annulé, contexte graphique renouvelé.');
            const lodEnd=performance.now();
            const surface=root.PulseMMDSurface,options=surface.options(pmx);
            const shared=this.upload({
                positions:pmx.positions,normals:pmx.normals,uv:pmx.uv,subUV:pmx.subUV,
                joints:pmx.joints,weights:pmx.weights,skinTypes:Float32Array.from(pmx.weightTypes||Array(pmx.vertexCount).fill(0)),
                sdefC:pmx.sdefC,sdefR0:pmx.sdefR0,sdefR1:pmx.sdefR1,
                edgeScales:pmx.materials.some(m=>m.flags&0x10)?pmx.edgeScales:null,indices:new Uint32Array(0)
            });
            const receipt={frame:null,surfaces:0,triangles:0,litSurfaces:0};
            const geos=[shared],parts=[],skin={joints:bones,inverse,mmd:true};
            for(const mat of pmx.materials){
                const sub=pmx.indices.slice(mat.indexStart,mat.indexStart+mat.indexCount);
                const data=this.uploadMMDPart(shared,sub);
                data.basePositions=pmx.positions;
                geos.push(data);
                const part=add(modelRoot,node('mmd-material'));
                part.geo=data;
                part.receipt=receipt;
                part.surface=surface.baseMaterial(mat);
                part.color=[...part.surface.diffuse];
                const texture=i=>i>=0&&i<pmx.textures.length?textures[i]||null:null;
                part.texture=texture(mat.texture);
                part.sphereTexture=mat.sphereMode===1||mat.sphereMode===2||(mat.sphereMode===3&&pmx.subUV)
                    ?texture(mat.sphere):null;
                part.sphereMode=part.sphereTexture?mat.sphereMode:0;
                part.cull=pmx.kind==='pmx'&&!(mat.flags&1);
                part.noCast=options.flags&&!(mat.flags&4);
                part.noReceive=options.flags&&!(mat.flags&8);
                part.ramp=mat.toonFlag===1&&mat.toon>=0&&mat.toon<10?mat.toon+1:0;
                part.toonTexture=part.ramp?textures[ramps.get(mat.toon)]||null:mat.toonFlag===0?texture(mat.toon):null;
                part.glow=0;
                part.skin=skin;
                parts.push(part);
            }
            const counts=[0,0,0];
            for(let i=0;i<parts.length;i++){
                const p=parts[i],g=p.geo;
                p.alphaTexture=!!p.texture&&!opaque.has(p.texture);
                p.depthSamples=root.PulseMMDSurface.depthSamples(pmx,g.indices);
                counts[0]+=g.count/3;
                for(let tier=1;tier<=2;tier++){
                    const sub=alternates[i]?.[tier];
                    if(sub){
                        const v=this.uploadMMDPart(shared,sub);
                        (g.variants||=[])[tier]=v;geos.push(v);
                    }
                    counts[tier]+=this.lodMesh(p,tier).count/3;
                }
            }
            const morphByName=new Map(pmx.morphs.map(m=>[m.name,m]));
            const cameraBounds=root.PulseCameraBounds.bind(pmx,{ignoreMaterials:fit.ignoreBoundsMaterials||[]});
            const {lo:min,hi:max}=cameraBounds.rest;
            const scale=3/(max[1]-min[1]||1);
            modelRoot.s=[scale,scale,scale];modelRoot.p=[-(min[0]+max[0])/2*scale,-min[1]*scale,-(min[2]+max[2])/2*scale];
            const measured={decodeMs:parsedAt-startLoad,lodMs:lodEnd-lodStart,
                loadMs:performance.now()-startLoad,lodTriangles:counts};
            const loaded={kind:'mmd',cameraBounds,generation,measured,receipt,root:modelRoot,baseScale:[...modelRoot.s],basePosition:[...modelRoot.p],bones,pmx,geos,textures:[...uploaded.values()],textureBytes,textureReductions,parts,...tracks,pose,morphByName,name,triangles:pmx.indices.length/3,warnings,offsetMs:0,rate:1,useCamera:true};
            if(!preserve){this.clearCustom();this.custom=loaded;}this.applyMMDPose(loaded);return {name:pmx.name||name,triangles:loaded.triangles,bones:bones.length,morphs:pmx.morphs.length,motions:motions.length,warnings,model:loaded};
        }
        applyMMDPose(m){if(!m?.pose?.entries)return;const map=new Map(m.bones.map(b=>[b.name,b]));for(const e of m.pose.entries){const b=map.get(e.name);if(!b)continue;b.p=b.baseP.map((x,i)=>x+e.pos[i]);b.q=e.rot}}
        _mmdBezier(x1,y1,x2,y2,t){return root.PulsePath.cubic(x1,y1,x2,y2,t);}
        _mmdCurve(bytes,channel,t,kind='bone'){if(!bytes?.length)return t;let a;if(kind==='camera'){const o=channel*4;a=[bytes[o],bytes[o+2],bytes[o+1],bytes[o+3]]}else{a=[bytes[channel],bytes[channel+4],bytes[channel+8],bytes[channel+12]]}if(a.some(v=>!Number.isFinite(v)))return t;return this._mmdBezier(a[0]/127,a[1]/127,a[2]/127,a[3]/127,t)}
        _mmdSample(arr,frame,kind='bone'){if(!arr?.length)return null;if(frame<=arr[0].frame)return arr[0];if(frame>=arr[arr.length-1].frame)return arr[arr.length-1];let lo=0,hi=arr.length-1;while(lo+1<hi){let mid=(lo+hi)>>1;if(arr[mid].frame<=frame)lo=mid;else hi=mid}const a=arr[lo],b=arr[hi],t=C.clamp((frame-a.frame)/(b.frame-a.frame||1),0,1);if(kind==='morph')return {weight:a.weight+(b.weight-a.weight)*t};if(kind==='camera'){const tx=this._mmdCurve(b.interp,0,t,'camera'),ty=this._mmdCurve(b.interp,1,t,'camera'),tz=this._mmdCurve(b.interp,2,t,'camera'),tr=this._mmdCurve(b.interp,3,t,'camera'),td=this._mmdCurve(b.interp,4,t,'camera'),tf=this._mmdCurve(b.interp,5,t,'camera');return {pos:a.pos.map((x,i)=>x+(b.pos[i]-x)*[tx,ty,tz][i]),rot:a.rot.map((x,i)=>x+(b.rot[i]-x)*tr),distance:a.distance+(b.distance-a.distance)*td,fov:a.fov+(b.fov-a.fov)*tf,perspective:a.perspective};}const tx=this._mmdCurve(b.interp,0,t),ty=this._mmdCurve(b.interp,1,t),tz=this._mmdCurve(b.interp,2,t),tr=this._mmdCurve(b.interp,3,t);return {pos:a.pos.map((x,i)=>x+(b.pos[i]-x)*[tx,ty,tz][i]),rot:slerp(a.rot,b.rot,tr)}}
        _mmdPose(m,motion,frame,expressions=true,stance=null){
            const pose={transforms:m.bones.map(b=>({p:[...b.baseP],q:[...b.baseQ]})),morphs:new Map()};
            const indexes=m.boneIndexes||(m.boneIndexes=new Map(m.bones.map((b,i)=>[b.name,i])));
            for(const e of m.pose?.entries||[]){const i=indexes.get(e.name);if(i!==undefined)pose.transforms[i]={p:m.bones[i].baseP.map((v,j)=>v+e.pos[j]),q:[...e.rot]};}
            const dance=motion.sampleDance?.(frame,stance||undefined);
            for(const [name,track] of dance||motion.boneTracks){
                const i=indexes.get(name);
                if(i===undefined)continue;
                const k=dance?track:this._mmdSample(track,frame,'bone');
                if(k)pose.transforms[i]={p:m.bones[i].baseP.map((v,j)=>v+k.pos[j]),q:[...k.rot]};
            }
            if(!expressions)return pose;
            for(const e of m.pose?.morphs||[])pose.morphs.set(e.name,C.clamp(e.weight,0,1));
            for(const [name,track] of motion.morphTracks){const k=this._mmdSample(track,frame,'morph');if(k)pose.morphs.set(name,C.clamp(k.weight,0,1));}
            return pose;
        }
        // Physics can ask for the pose between two draws. Use the same VMD,
        // fades, bone morphs and early IK as the displayed frame, but never
        // upload a vertex, advance the camera or overwrite the current rig.
        _animatedPose(m,time,samples,work=null){
            const D=root.PulseDirector;
            const motion=samples?.current?.motion||m;
            const local=samples?.current?.local??Math.max(0,(time-(m.offsetMs||0)/1000)*(m.rate||1));
            const loop=samples?.current?.loop??m.loop,frame=D.motionFrame(motion,local,loop);
            const facial=!work||m.jointMorphs;
            const prev=samples?.alpha<1?samples.previous:null;
            const prevFrame=prev?D.motionFrame(prev.motion,prev.local,prev.loop):0;
            const stance=prev?.motion.support&&motion.support?
                root.PulseDanceRoutine.blendSupport(prev.motion.support(prevFrame),motion.support(frame),samples.alpha):null;
            const pose=this._mmdPose(m,motion,frame,facial,stance),bones=pose.transforms;
            if(prev){
                const a=samples.alpha;
                const old=this._mmdPose(m,prev.motion,prevFrame,facial,stance);
                for(let i=0;i<bones.length;i++){
                    const p=bones[i],o=old.transforms[i];
                    p.p=p.p.map((v,k)=>o.p[k]+(v-o.p[k])*a);
                    p.q=slerp(o.q,p.q,a);
                }
                for(const name of new Set([...pose.morphs.keys(),...old.morphs.keys()]))
                    pose.morphs.set(name,(old.morphs.get(name)||0)*(1-a)+(pose.morphs.get(name)||0)*a);
            }
            for(let i=0;i<bones.length;i++)bones[i].baseP=m.bones[i].baseP;
            let weights;
            if(facial){
                const actor=work?Object.create(m):m;
                root.PulseFace?.apply(actor,pose,this.faceTrack,time,{current:motion,previous:samples?.previous?.motion,
                    slot:m.directorSlot??0,lead:samples?.lead??this.faceLead??0,reduceMotion:this.reduceMotion});
                weights=root.PulseMMDSurface.expand(m,pose.morphs);
                for(const [morph,weight] of weights)if(morph.type===2)for(const it of morph.items){
                    const b=bones[it.index];
                    if(!b)continue;
                    b.p=b.p.map((v,i)=>v+it.translation[i]*weight);
                    b.q=norm(qmul(b.q,slerp([0,0,0,1],it.rotation,weight)));
                }
            }
            const skeleton=root.PulseSkeleton;
            const plan=m.appendPlan||=skeleton.compile(m.pmx.bones);
            const enabled=i=>m.useIK!==false&&root.PulseMMD?.keyAt?.(motion.ikTracks?.get(m.bones[i].name),frame)?.enabled!==false;
            const stats=skeleton.solve(m.pmx.bones,bones,plan,{enabled,stats:work});
            return {motion,frame,local,loop,bones,weights,enabled,stats,plan};
        }
        _motionSamples(state,at,config){
            const {current,previous}=state;
            const sample=(clip,t,regular)=>{
                if(clip.sourceBpm&&config.rhythm)
                    return {motion:clip.motion,...root.PulseMotionSync.sourceTime(clip,t,config.rhythm)};
                let local=regular;
                if(clip.musicalClock&&clip.motion?.procedural&&this.autoShowPlan){
                    const beat=t=>root.PulseAutoShow.beatAt(this.autoShowPlan,t);
                    local=clip.danceCycle&&root.PulseDanceRoutine?
                        root.PulseDanceRoutine.local(clip,beat(t)):
                        Math.max(0,(beat(t)-Math.floor(beat(clip.start)+1e-7))*.5)+clip.motionStart;
                }
                return {motion:clip.motion,loop:clip.loop,local};
            };
            return {current:sample(current,at,state.local),alpha:state.alpha,
                previous:previous?sample(previous,previous.danceCycle&&current.danceCycle?at:previous.end,state.previousLocal):null};
        }
        _physicsSampler(m,samples){
            // A single shared IK work allowance for all additional steps of
            // this render. A complex rig retains the bounded endpoint blend.
            const work={steps:0,transforms:0,limited:false,chains:[]};
            const slot=m.directorSlot,cast=this.director;
            m.jointMorphs??=m.pmx.morphs?.some(morph=>morph.type===2)||false;
            if(samples&&cast?.models[slot]!==m)return null;
            return time=>{
                if(work.limited)return null;
                let sample=null;
                if(samples){
                    const state=root.PulseDirector.clipState(m.directorClips||[],time);
                    if(!state)return null;
                    const forms=cast.config.formations||[];
                    let i=forms.length-1;
                    while(i>0&&forms[i].time>time)i--;
                    const active=forms[i];
                    if(active?.visible?.[slot]===false)return null;
                    sample=this._motionSamples(state,time,cast.config);
                    sample.lead=active?.lead;
                    if(m.jointMorphs&&this.faceTrack&&this.autoShowPlan&&!this.autoShowPlan.overrides.formations){
                        const show=root.PulseAutoShow.sample(this.autoShowPlan,time,{skipCamera:true});
                        if(show?.form?.positions?.length===cast.config.count)sample.lead=show.form.lead;
                    }
                }
                const body=this._animatedPose(m,time,sample,work);
                if(work.limited||root.PulseMMD?.keyAt?.(body.motion.displayTracks,body.frame)?.visible===false)return null;
                return body.bones;
            };
        }
        animateMMD(m,time,samples=null){
            const D=root.PulseDirector,keyAt=root.PulseMMD?.keyAt;
            const {motion,frame,local,loop,bones,weights,enabled,stats,plan}=this._animatedPose(m,time,samples);
            if(!samples)m.root.hidden=false;
            m.root.hidden ||= keyAt?.(motion.displayTracks,frame)?.visible===false;
            const sceneFrame=this.reduceMotion?0:D.sceneFrame(motion,samples?time:local,loop,frame);
            m.sceneLight=keyAt?.(motion.lightTracks,sceneFrame,true);
            m.sceneShadow=keyAt?.(motion.shadowTracks,sceneFrame,true);
            m.sampledMotion=motion===m?null:motion;
            m.sampledFrame=frame;
            m.sampledScene=sceneFrame;
            m.activeExpressions=0;
            let work=null;
            m.morphReach=0;
            for(const [morph,weight] of weights){
                if(morph.items.length&&(morph.type===1||morph.type===2||morph.type===3||morph.type===4&&m.pmx.subUV||morph.type===8))m.activeExpressions++;
                if(morph.type===1){
                    if(!work){work=m.vertexScratch||=new Float32Array(m.pmx.positions.length);work.set(m.pmx.positions);}
                    for(const it of morph.items){
                        const k=it.index*3;if(k+2>=work.length)continue;
                        let squared=0;
                        for(let j=0;j<3;j++){
                            work[k+j]+=it.offset[j]*weight;
                            const delta=work[k+j]-m.pmx.positions[k+j];
                            squared+=delta*delta;
                        }
                        if(squared>m.morphReach*m.morphReach)m.morphReach=Math.sqrt(squared);
                    }
                }
            }
            if(work||m.vertexMorphed)for(const buffer of new Set(m.geos.map(g=>g.positionBuffer))){this.gl.bindBuffer(this.gl.ARRAY_BUFFER,buffer);this.gl.bufferSubData(this.gl.ARRAY_BUFFER,0,work||m.pmx.positions);}
            m.vertexMorphed=!!work;
            const surface=root.PulseMMDSurface.evaluate(m.pmx,weights);
            m.renderPositions=work||m.pmx.positions;m.renderNormals=m.pmx.normals;m.renderSurface=surface;
            if(surface.uv||m.uvMorphed)for(const buffer of new Set(m.geos.map(g=>g.uvBuffer).filter(Boolean))){this.gl.bindBuffer(this.gl.ARRAY_BUFFER,buffer);this.gl.bufferSubData(this.gl.ARRAY_BUFFER,0,surface.uv||m.pmx.uv);}
            m.uvMorphed=!!surface.uv;
            if(surface.subUV||m.subUVMorphed){
                const buffer=m.geos[0].attributes[15].buffer;
                this.gl.bindBuffer(this.gl.ARRAY_BUFFER,buffer);
                this.gl.bufferSubData(this.gl.ARRAY_BUFFER,0,surface.subUV||m.pmx.subUV);
            }
            m.subUVMorphed=!!surface.subUV;
            if(surface.materials||m.materialMorphed)m.parts.forEach((p,i)=>{p.surface=surface.materials?.[i]||root.PulseMMDSurface.baseMaterial(m.pmx.materials[i]);p.color=[...p.surface.diffuse];});
            m.materialMorphed=!!surface.materials;
            root.PulseMMDSurface.applyOutlines(m,m.outlineStyle);
            let animated=bones;
            const settings=this.secondarySettings;
            if(settings?.enabled&&!m.root.hidden&&root.PulseSecondaryPhysics){
                const key=JSON.stringify(settings);if(m.secondaryKey!==key){m.secondaryWorld?.dispose();m.secondaryWorld=null;m.secondaryError=null;m.secondaryKey=key;}
                if(!m.secondaryError)try{
                    if(!m.secondaryWorld&&root.PulseSecondaryPhysics.inspect(m.pmx.physics).canSimulate)m.secondaryWorld=new root.PulseSecondaryPhysics.World(m.pmx.physics,m.pmx.bones,settings);
                    if(m.secondaryWorld)animated=m.secondaryWorld.update(time,bones,this._physicsSampler(m,samples));
                }catch(e){m.secondaryWorld?.dispose();m.secondaryWorld=null;m.secondaryError=e.message;}
            }else if(m.secondaryWorld){m.secondaryWorld.dispose();m.secondaryWorld=null;m.secondaryKey=null;}
            for(let i=0;i<m.bones.length;i++){
                m.bones[i].p=animated[i].p;
                m.bones[i].q=animated[i].q;
            }
            m.ikStats=root.PulseSkeleton.solve(m.pmx.bones,m.bones,plan,{enabled,after:true,stats});
            world(m.root);
            const physics=m.secondaryWorld;
            if (m.clothActive || physics?.cloth) {
                const geometry=m.geos[0],gl=this.gl;
                const source=work||m.pmx.positions;
                const deform=physics?.cloth?.moved&&physics.settings.strength>0;
                m.pmx.physics.cloths.forEach(({first,runs},i)=>{
                    const cloth=physics?.cloths[i];
                    if(deform)cloth.deform(source,m.pmx.normals,physics.clothPose,physics.settings.strength);
                    // A PMX may interleave vertices of different fabrics in the same VBO.
                    const upload=(buffer,array)=>{
                        gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
                        for(const [a,b] of runs)gl.bufferSubData(gl.ARRAY_BUFFER,a*4,array,deform?a-first:a,b-a);
                    };
                    upload(geometry.positionBuffer,deform?cloth.positions:source);
                    upload(geometry.attributes[1].buffer,deform?cloth.normals:m.pmx.normals);
                });
                m.clothActive=!!deform;
            }
            m.activeCamera=null;
            if(m.useCamera&&motion.cameraTracks.length){const c=this._mmdSample(motion.cameraTracks,sceneFrame,'camera');if(c){
                m.activeCamera=mmdCameraPose(m.root.world,c);
            }}
        }

        setMMDDirector(models=[], config={}, accessories=[]) {
            this.clearDirector();
            this.director={models,config,accessories,activeCamera:null};
        }
        clearDirector(){
            if(!this.director)return;
            for(const m of [...this.director.models,...(this.director.accessories||[])])this._disposeCustom(m);
            this.director=null;
        }
        animateAttachments(time){
            const {models,config,accessories}=this.director;
            const frame=config.projectLoop&&config.projectFrames>0?time*30%config.projectFrames:time*30;
            for(const m of accessories||[]){
                const k=root.PulseMMDProject.pose(m.attachment,frame);
                const actor=models[k.slot],anchor=k.slot===-1?models[0]?.root:m.anchors[k.slot]?.get(k.bone);
                m.root.hidden=!anchor||actor?.root.hidden||!k.visible||k.opacity<=0||Math.abs(k.scale)<.00001;
                if(m.root.hidden)continue;
                m.root.p=k.pos;m.root.q=quatEuler(...k.rot);m.root.s=[k.scale,k.scale,k.scale];
                world(m.root,anchor.world);
                for(const part of m.parts){
                    part.color[3]=part.surface.diffuse[3]*k.opacity;
                    part.skipShadow=!k.shadow;
                }
            }
        }
        _disposeCustom(m){
            this.lastOwners=null;
            if(!m||m.disposed)return;
            m.disposed=true;
            this.threeRenderer?.releaseTextures(m.textures||[]);
            for(const texture of m.textures||[])this.textureSources?.delete(texture);
            m.secondaryWorld?.dispose();
            m.secondaryWorld=null;
            if(m.generation!==this.contextGeneration||this.gl.isContextLost())return;
            for(const g of m.geos||[]){
                this.gl.deleteVertexArray(g.vao);
                for(const buffer of g.buffers||[])this.gl.deleteBuffer(buffer);
            }
            for(const texture of m.textures||[])this.gl.deleteTexture(texture);
        }
        animateDirector(time,showForm=null){
            if(!this.director)return;const {models,config}=this.director,D=root.PulseDirector;let cam=null;
            const forms=config.formations||[],active=[...forms].reverse().find(f=>f.time<=time)||forms[0];
            const positions=root.PulseV10Core.formationAt(forms,time,config.count,config.spacing);
            this.faceLead=showForm?.positions?.length===config.count?showForm.lead:active?.lead??0;
            for(let i=0;i<models.length;i++){
                const m=models[i],state=D.clipState(m.directorClips||[],time),t=m.directorTransform||{},f=t.scale||1,rot=quatEuler(0,(t.rotationY||0)*Math.PI/180,0),p=positions[i]||[t.x||0,t.y||0,t.z||0];
                m.directorSlot=i;
                m.root.s=m.baseScale.map(v=>v*f);m.root.q=rot;
                const base=point(trs([0,0,0],rot,[f,f,f]),m.basePosition);m.root.p=base.map((v,k)=>v+p[k]);world(m.root);
                m.sceneLight=m.sceneShadow=null;m.root.hidden=!state||active?.visible?.[i]===false;m.activeCamera=null;if(m.root.hidden&&m.secondaryWorld){m.secondaryWorld.dispose();m.secondaryWorld=null;}
                if(state){
                    m.useCamera=config.useCamera!==false&&state.current.camera;
                    this.animateMMD(m,time,this._motionSamples(state,time,config));
                    if(m.activeCamera&&!m.root.hidden)cam=m.activeCamera;
                }
            }
            if(this.director.accessories?.length)this.animateAttachments(time);
            this.director.activeCamera=D.cameraPose(D.sampleTrack(config.cameraTrack,time))||cam;
            this.director.activeLight=D.sampleTrack(config.lightTrack,time,'light');
        }

        async loadGLB(buffer, name = 'Modèle importé', {prepare = false} = {}) {
            if (!this.available)
                throw Error('WebGL 2 indisponible pour importer un modèle.');
            if (buffer.byteLength > 80 * 1024 * 1024)
                throw Error('GLB trop volumineux : limite 80 Mo.');
            const d = new DataView(buffer);
            if (buffer.byteLength < 20 || d.getUint32(0, true) !== 0x46546c67 || d.getUint32(4, true) !== 2)
                throw Error('Fichier GLB 2.0 attendu.');
            if (d.getUint32(8, true) !== buffer.byteLength)
                throw Error('Longueur GLB invalide.');
            let json = null, bin = null;
            for (let p = 12; p < buffer.byteLength;) {
                if (p + 8 > buffer.byteLength) throw Error('En-tête de bloc GLB tronqué.');
                const size = d.getUint32(p, true), type = d.getUint32(p + 4, true);
                if (p + 8 + size > buffer.byteLength)
                    throw Error('Bloc GLB tronqué.');
                if (size % 4) throw Error('Bloc GLB non aligné sur quatre octets.');
                if (p === 12 && type !== 0x4e4f534a) throw Error('Premier bloc GLB au format JSON attendu.');
                if (type === 0x4e4f534a) {
                    if (p !== 12) throw Error('Bloc JSON dupliqué dans le GLB.');
                    try {
                        json = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(new Uint8Array(buffer,p+8,size)));
                    } catch { throw Error('Description JSON du GLB illisible.'); }
                }
                if (type === 0x004e4942) {
                    if (bin) throw Error('Bloc binaire dupliqué dans le GLB.');
                    bin = buffer.slice(p + 8, p + 8 + size);
                }
                p += 8 + size;
            }
            if (!json || !bin)
                throw Error('GLB autonome avec géométrie embarquée requis.');
            if (json.asset?.version !== '2.0' || (json.asset.minVersion !== undefined && json.asset.minVersion !== '2.0'))
                throw Error('Version glTF non prise en charge. Ce lecteur GLB accepte les documents glTF 2.0.');
            if (json.extensionsRequired?.some(x => !['KHR_materials_unlit'].includes(x)))
                throw Error('Extension GLB requise non prise en charge. Exporter sans Draco, Meshopt ou textures KTX2.');
            if ((json.buffers || []).some(b => b.uri))
                throw Error('Ressources externes interdites : exporter un GLB entièrement embarqué.');
            if ((json.nodes || []).length > 4000)
                throw Error('Modèle trop complexe.');
            const dims = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }, sizes = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }, get = { 5120: 'getInt8', 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' };
            function acc(index) { const a = json.accessors?.[index]; if (!a || a.sparse || a.bufferView === undefined)
                throw Error('Accesseur GLB absent ou sparse non pris en charge.'); const view = json.bufferViews[a.bufferView], dim = dims[a.type], size = sizes[a.componentType]; if (!view || !dim || !size || a.count * dim > 20000000)
                throw Error('Accesseur GLB invalide.'); const dv = new DataView(bin), stride = view.byteStride || dim * size, start = (view.byteOffset || 0) + (a.byteOffset || 0), out = new Float32Array(a.count * dim); if (start + (a.count - 1) * stride + dim * size > bin.byteLength)
                throw Error('Accesseur hors du buffer GLB.'); for (let i = 0; i < a.count; i++)
                for (let k = 0; k < dim; k++) {
                    let v = dv[get[a.componentType]](start + i * stride + k * size, true);
                    if (a.normalized) {
                        const den = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[a.componentType];
                        if (den)
                            v = Math.max(-1, v / den);
                    }
                    out[i * dim + k] = v;
                } return out; }
            const textures = [], images=new Map(), geos = [];
            const generation=this.contextGeneration, limit=this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE);
            let textureBytes=0,textureReductions=0;
            try {
                const limits=this.resourceLimits();
                for (const t of json.textures || []) {
                    this.onTextureProgress?.(textures.length+1,json.textures.length);
                    if(images.has(t.source)){textures.push(images.get(t.source));continue;}
                    let image = json.images[t.source];
                    if (!image || image.bufferView === undefined)
                        throw Error('Les textures doivent être embarquées dans le GLB.');
                    if (!['image/png', 'image/jpeg'].includes(image.mimeType))
                        throw Error('Textures PNG ou JPEG embarquées uniquement.');
                    let bv = json.bufferViews[image.bufferView], bytes = bin.slice(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength), blob = new Blob([bytes], { type: image.mimeType || 'image/png' }), bitmap;
                    bitmap=await Resources.bitmap(blob,image.mimeType);
                    try {
                        const mipmapped=this.cinematicLighting!==false&&this.quality>1;
                        const target=Resources.fit(bitmap.width,bitmap.height,Math.min(limit,limits.size),limits.textureLimit-textureBytes,mipmapped);
                        if(!target||target.lod&&Math.max(target.w,target.h)<4)throw Error('Limite de texture ou de mémoire graphique dépassée.');
                        if(target.lod){
                            const original=bitmap;
                            bitmap=await Resources.resample(original,target,false);
                            original.close?.();textureReductions++;
                        }
                        textureBytes+=target.bytes;
                        if(!this.available||generation!==this.contextGeneration)throw Error('Contexte graphique renouvelé.');
                        const gl = this.gl, tex = gl.createTexture();
                        this.textureSources.set(tex,{blob,width:bitmap.width,height:bitmap.height});
                        images.set(t.source,tex);
                        gl.activeTexture(gl.TEXTURE0);
                        gl.bindTexture(gl.TEXTURE_2D, tex);
                        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
                        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
                        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
                        if(mipmapped){gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);}
                        if(mipmapped&&root.PulseTextureQuality)this.textureAnisotropy=root.PulseTextureQuality.apply(gl,tex,gl.TEXTURE_2D,
                            root.PulseTextureQuality.budget({quality:this.quality,mobile:this.touchDisplay,tier:Math.max(this.budget?.level||0,this.forcedTier||0)}));
                        textures.push(tex);
                    } finally { bitmap.close?.(); }
                    if(images.size%4===0)await new Promise(resolve=>setTimeout(resolve,0));
                }
                const nodes = (json.nodes || []).map(n => { let o = node(n.name, n.translation || [0, 0, 0], n.scale || [1, 1, 1]); o.q = n.rotation || [0, 0, 0, 1]; if (n.matrix)
                    o.matrix = new Float32Array(n.matrix); return o; });
                for (let i = 0; i < nodes.length; i++)
                    for (const ch of json.nodes[i].children || []) {
                        if (!nodes[ch] || ch === i || nodes[ch].parent)
                            throw Error('Hiérarchie GLB invalide.');
                        add(nodes[i], nodes[ch]);
                    }
                // Detect malformed cycles before recursive traversal.
                const visiting = new Set(), visited = new Set();
                function visit(i) { if (visiting.has(i))
                    throw Error('Cycle dans la hiérarchie GLB.'); if (visited.has(i))
                    return; visiting.add(i); for (const ch of json.nodes[i].children || [])
                    visit(ch); visiting.delete(i); visited.add(i); }
                nodes.forEach((_, i) => visit(i));
                const rootNode = node(name);
                let roots = json.scenes?.[json.scene || 0]?.nodes || nodes.map((_, i) => i).filter(i => !nodes[i].parent);
                for (const i of roots) {
                    if (!nodes[i])
                        throw Error('Scène GLB invalide.');
                    add(rootNode, nodes[i]);
                }
                const skins = (json.skins || []).map(s => { if (s.joints.length > 256)
                    throw Error('Limite : 256 articulations par squelette.'); let ib = s.inverseBindMatrices === undefined ? null : acc(s.inverseBindMatrices); return { joints: s.joints.map(i => { if (!nodes[i])
                        throw Error('Articulation GLB absente.'); return nodes[i]; }), inverse: s.joints.map((_, i) => ib ? ib.slice(i * 16, i * 16 + 16) : I()) }; });
                if(!this.available||generation!==this.contextGeneration)throw Error("Contexte graphique renouvelé.");
                let triangles = 0;
                for (let i = 0; i < nodes.length; i++) {
                    let source = json.nodes[i];
                    if (source.mesh === undefined)
                        continue;
                    for (const pr of json.meshes[source.mesh].primitives) {
                        if (pr.mode !== undefined && pr.mode !== 4)
                            throw Error('Seules les surfaces triangulées sont prises en charge.');
                        if (pr.targets?.length)
                            throw Error('Morph targets non pris en charge dans cette version ; exporter sans blendshapes.');
                        let p = acc(pr.attributes.POSITION), indices = pr.indices === undefined ? Uint32Array.from({ length: p.length / 3 }, (_, i) => i) : new Uint32Array(acc(pr.indices));
                        if (indices.length % 3 || indices.some(i => i >= p.length / 3))
                            throw Error('Indices GLB invalides.');
                        triangles += indices.length / 3;
                        if (triangles > 500000)
                            throw Error('Limite : 500 000 triangles.');
                        let normals = pr.attributes.NORMAL === undefined ? new Float32Array(p.length) : acc(pr.attributes.NORMAL);
                        if (pr.attributes.NORMAL === undefined) {
                            for (let k = 0; k < indices.length; k += 3) {
                                let a = indices[k], b = indices[k + 1], c = indices[k + 2], n = cross(vsub(Array.from(p.slice(b * 3, b * 3 + 3)), Array.from(p.slice(a * 3, a * 3 + 3))), vsub(Array.from(p.slice(c * 3, c * 3 + 3)), Array.from(p.slice(a * 3, a * 3 + 3))));
                                for (const v of [a, b, c])
                                    for (let j = 0; j < 3; j++)
                                        normals[v * 3 + j] += n[j];
                            }
                            for (let k = 0; k < normals.length; k += 3)
                                normals.set(norm(Array.from(normals.slice(k, k + 3))), k);
                        }
                        let joints = pr.attributes.JOINTS_0 === undefined ? null : acc(pr.attributes.JOINTS_0), weights = pr.attributes.WEIGHTS_0 === undefined ? null : acc(pr.attributes.WEIGHTS_0);
                        if (source.skin !== undefined && (!joints || !weights))
                            throw Error('Poids de squelette manquants.');
                        if (joints && joints.some(j => j >= skins[source.skin]?.joints.length))
                            throw Error('Index de squelette invalide.');
                        let data = this.upload({ positions: p, normals, uv: pr.attributes.TEXCOORD_0 === undefined ? null : acc(pr.attributes.TEXCOORD_0), joints, weights, indices });
                        geos.push(data);
                        let part = add(nodes[i], node('primitive'));
                        part.geo = data;
                        let material = json.materials?.[pr.material] || {}, pbr = material.pbrMetallicRoughness || {};
                        part.material = 3;
                        part.color = pbr.baseColorFactor || [.8, .8, .8, 1];
                        part.texture = textures[pbr.baseColorTexture?.index];
                        part.pbr=[pbr.roughnessFactor??1,pbr.metallicFactor??1];
                        if(!part.pbr.every(x=>Number.isFinite(x)&&x>=0&&x<=1))throw Error('Facteurs PBR invalides.');
                        part.alphaMode=material.alphaMode??'OPAQUE';part.alphaCutoff=material.alphaCutoff??.5;
                        if(!['OPAQUE','MASK','BLEND'].includes(part.alphaMode)||!Number.isFinite(part.alphaCutoff)||part.alphaCutoff<0)
                            throw Error('Transparence GLB invalide.');
                        if(!pbr.metallicRoughnessTexture?.texCoord)part.metalMap=textures[pbr.metallicRoughnessTexture?.index];
                        part.normalScale=material.normalTexture?.scale??1;
                        if(!Number.isFinite(part.normalScale))throw Error('Échelle de normale invalide.');
                        if(!material.normalTexture?.texCoord)part.normalMap=textures[material.normalTexture?.index];
                        part.glow = material.extensions?.KHR_materials_unlit ? .5 : 0;
                        if (source.skin !== undefined)
                            part.skin = skins[source.skin];
                    }
                }
                world(rootNode);
                let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
                function bounds(n) { if (n.geo)
                    for (let k = 0; k < n.geo.positions.length; k += 3) {
                        let p = point(n.world, n.geo.positions.slice(k, k + 3));
                        for (let j = 0; j < 3; j++) {
                            min[j] = Math.min(min[j], p[j]);
                            max[j] = Math.max(max[j], p[j]);
                        }
                    } n.children.forEach(bounds); }
                bounds(rootNode);
                if (!Number.isFinite(min[1]))
                    throw Error('Aucun maillage visible dans ce GLB.');
                let scale = 3 / (max[1] - min[1] || 1);
                rootNode.s = [scale, scale, scale];
                rootNode.p = [-(min[0] + max[0]) / 2 * scale, -min[1] * scale, -(min[2] + max[2]) / 2 * scale];
                const clips = (json.animations || []).map((a, i) => { const channels = a.channels.map(ch => { let s = a.samplers[ch.sampler]; if (s.interpolation && !['LINEAR', 'STEP'].includes(s.interpolation))
                    throw Error('Animations LINEAR ou STEP uniquement : convertir les clés CUBICSPLINE.'); if (!['translation', 'rotation', 'scale'].includes(ch.target.path))
                    throw Error('Piste d’animation GLB non prise en charge.'); const times = acc(s.input), values = acc(s.output), dim = ch.target.path === 'rotation' ? 4 : 3; if (!nodes[ch.target.node] || !times.length || values.length !== times.length * dim || times.some((t, i) => !Number.isFinite(t) || t < 0 || (i > 0 && t <= times[i - 1])) || values.some(v => !Number.isFinite(v)))
                    throw Error('Clés d’animation GLB invalides.'); return { node: nodes[ch.target.node], path: ch.target.path, times, values, interpolation: s.interpolation || 'LINEAR' }; }); return { name: a.name || `Animation ${i + 1}`, duration: Math.max(0, ...channels.map(c => c.times.at(-1))), channels }; });
                const loaded = { generation,root: rootNode,baseScale:[...rootNode.s],basePosition:[...rootNode.p], nodes, clips, clipIndex: 0, textures:[...images.values()], textureBytes, textureReductions, geos, name, triangles };
                const info = { name, triangles, clips: clips.map(c => c.name), skinned: skins.length > 0 };
                // A replacement is published only after the owner's transaction commits.
                if (prepare) return { ...info, model:loaded };
                this.clearCustom();
                this.custom = loaded;
                return info;
            } catch(error) {
                this._disposeCustom({generation,geos,textures:[...images.values()]});
                throw error;
            }
        }
        animateGLB(model, time) { let clip = model.clips[model.clipIndex]; if (!clip)
            return; let t = clip.duration ? time % clip.duration : 0; for (const c of clip.channels) {
            const size = c.path === 'rotation' ? 4 : 3;
            let i = 0;
            while (i < c.times.length - 2 && c.times[i + 1] < t)
                i++;
            let j = Math.min(i + 1, c.times.length - 1), a = Array.from(c.values.slice(i * size, (i + 1) * size)), b = Array.from(c.values.slice(j * size, (j + 1) * size)), f = c.interpolation === 'STEP' || i === j ? 0 : C.clamp((t - c.times[i]) / (c.times[j] - c.times[i] || 1), 0, 1);
            let v = c.path === 'rotation' ? slerp(a, b, f) : a.map((x, k) => x + (b[k] - x) * f);
            delete c.node.matrix;
            c.node[c.path === 'translation' ? 'p' : c.path === 'rotation' ? 'q' : 's'] = v;
        } }
        clearCustom() {
            this._disposeCustom(this.custom);
            this.custom=null;
        }
        screenshot() { return this.canvas.toDataURL('image/png'); }
    }
    root.PulseStage = { Stage, SceneBudget, AVATARS, STAGES, avatar, defaultAvatar, studio, math: { I, mul, trs, inv, lookAt, perspective, cameraProjection, mmdCameraPose, quatEuler, point, slerp }, geometry };
    if (typeof module !== 'undefined')
        module.exports = root.PulseStage;
})(typeof globalThis !== 'undefined' ? globalThis : this);
