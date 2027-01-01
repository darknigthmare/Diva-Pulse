/* Optional Three.js presentation backend. Stage remains the animation and frame clock owner. */
(function(root){
    'use strict';
    const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
    const same=(a,b)=>a?.length===b?.length&&a.every((v,i)=>v===b[i]);
    const three=()=>{
        if(!root.PulseThree?.WebGLRenderer)throw Error('Three.js hors ligne indisponible.');
        return root.PulseThree;
    };
    function inverse(T,array){
        const m=new T.Matrix4().fromArray(array);
        // Match Stage's treatment of a singular authored transform.
        return Math.abs(m.determinant())<1e-10?m.identity():m.invert();
    }
    function cameraMatrices(vp,viewMatrix,T=three()){
        const world=inverse(T,viewMatrix);
        return {world:world.toArray(),view:Array.from(viewMatrix),
            projection:new T.Matrix4().fromArray(vp).multiply(world).toArray()};
    }
    function buildPalette(n,data,T=three()){
        const skin=n.skin,count=skin.joints.length;
        if(!count||skin.inverse?.length!==count)throw Error('Palette de squelette incomplète.');
        if(!data||data.length!==count*16)data=new Float32Array(count*16);
        const invWorld=inverse(T,n.world),m=new T.Matrix4(),ib=new T.Matrix4();
        let rigid=true,singularCount=0;
        for(let i=0;i<count;i++){
            m.fromArray(skin.joints[i].world).premultiply(invWorld).multiply(ib.fromArray(skin.inverse[i]));
            data.set(m.elements,i*16);
            if(!root.PulseSkinning.rigid(m.elements))rigid=false;
            if(root.PulseSkinning.singular(m.elements))singularCount++;
        }
        return {data,rigid,singularCount};
    }
    function patchShader(shader,{skin=false,uniforms={},surface=false,layer=false,depth=false,instanced=false}={}){
        const T=three();
        Object.assign(shader.uniforms,uniforms);
        let declarations='',begin='';
        if(skin){
            if(!root.PulseSkinning?.glsl)throw Error('Skinning GPU MMD indisponible.');
            declarations+=`attribute vec4 joints; attribute vec4 weights;
attribute float skinType; attribute vec3 sdefC; attribute vec3 sdefR0; attribute vec3 sdefR1;
uniform highp sampler2D uPulseBones;
mat4 bone(int j){return mat4(texelFetch(uPulseBones,ivec2(0,j),0),texelFetch(uPulseBones,ivec2(1,j),0),texelFetch(uPulseBones,ivec2(2,j),0),texelFetch(uPulseBones,ivec2(3,j),0));}
${root.PulseSkinning.glsl}\n`;
            begin+='vec3 pulseP=position,pulseN=normal; advancedSkin(pulseP,pulseN);\nif(dot(pulseN,pulseN)<1e-16)pulseN=vec3(0.,1.,0.);\n';
            shader.vertexShader=shader.vertexShader
                .replace('#include <beginnormal_vertex>',T.ShaderChunk.beginnormal_vertex.replace('vec3( normal )','vec3( pulseN )'))
                .replace('#include <begin_vertex>',T.ShaderChunk.begin_vertex.replaceAll('vec3( position )','vec3( pulseP )'));
        }
        if(instanced&&!depth){
            declarations+='attribute float instancePulseGlow; varying float vPulseGlow;\n';
            begin+='vPulseGlow=instancePulseGlow;\n';
            shader.fragmentShader='varying float vPulseGlow;\n'+shader.fragmentShader;
            shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',
                '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*max(0.,vPulseGlow);');
        }
        shader.vertexShader=declarations+shader.vertexShader.replace(/void\s+main\s*\(\s*\)\s*\{/,match=>match+'\n'+begin);
        if(depth){
            // RGBA-packed depth does not otherwise multiply material opacity.
            shader.fragmentShader='uniform float uPulseOpacity,uPulseAlphaCutoff;\n'+shader.fragmentShader;
            shader.fragmentShader=shader.fragmentShader.replace('#include <alphatest_fragment>',
                'if(diffuseColor.a*uPulseOpacity<uPulseAlphaCutoff)discard;');
        }else{
            if(surface){
                shader.fragmentShader=`uniform vec4 uPulseTexMul,uPulseTexAdd;
vec3 pulseTint(vec3 c){vec3 q=mix(vec3(1.),c*uPulseTexMul.rgb,uPulseTexMul.a);return clamp(q+(q-vec3(1.))*uPulseTexAdd.a,0.,1.)+uPulseTexAdd.rgb;}
`+shader.fragmentShader;
                shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',
                    T.ShaderChunk.map_fragment.replace('diffuseColor *= sampledDiffuseColor;',
                        'sampledDiffuseColor.rgb=sRGBTransferEOTF(vec4(pulseTint(sRGBTransferOETF(sampledDiffuseColor).rgb),1.)).rgb;\ndiffuseColor *= sampledDiffuseColor;'));
            }
            if(layer)shader.fragmentShader=shader.fragmentShader.replace('#include <alphatest_fragment>',
                '#include <alphatest_fragment>\nif(diffuseColor.a>=.98)discard;');
        }
        return shader;
    }
    function category(n){
        if(n.materialPBR)return {skin:7,hair:8,fabric:9,metal:10}[n.materialPBR.preset]||0;
        if(n.studioSurface&&!(n.studioSurface==='skin'&&n.material!==1))
            return {skin:7,hair:8,fabric:9,metal:10}[n.studioSurface]||0;
        return n.material||n.renderGeo?.sceneryMaterial||n.geo?.sceneryMaterial||0;
    }
    class Renderer{
        constructor(stage){
            const T=this.T=three();
            if(!stage?.gl||!stage.canvas)throw Error('Contexte WebGL2 de la scène absent.');
            if(!root.PulseSkinning)throw Error('Référence de skinning absente.');
            this.stage=stage;this.gl=stage.gl;this.generation=stage.contextGeneration;
            this.frame=0;this.epoch=0;this.disposed=false;
            this.meshes=new Map();this.groups=new Map();this.geometries=new Map();
            this.attributes=new Map();this.textures=new Map();this.palettes=new Map();
            this.skinTypeCounts=new WeakMap();
            this.report={backend:'three',revision:T.REVISION,rendered:false,fallback:null};
            const contextAttributes=stage.gl.getContextAttributes?.()||{};
            this.renderer=new T.WebGLRenderer({canvas:stage.canvas,context:stage.gl,
                alpha:true,antialias:contextAttributes.antialias??true,
                premultipliedAlpha:contextAttributes.premultipliedAlpha??true});
            this.renderer.setPixelRatio(1);
            this.renderer.outputColorSpace=T.SRGBColorSpace;
            this.renderer.toneMapping=T.ACESFilmicToneMapping;
            this.renderer.toneMappingExposure=1;
            this.renderer.shadowMap.enabled=true;
            this.renderer.shadowMap.type=T.PCFShadowMap;
            this.renderer.debug.onShaderError=(gl,program,vertex,fragment)=>{
                this.shaderError=[gl.getProgramInfoLog(program),gl.getShaderInfoLog(vertex),gl.getShaderInfoLog(fragment)]
                    .filter(Boolean).join('\n').slice(0,3000)||'Compilation du shader Three.js impossible.';
            };
            this.scene=new T.Scene();this.scene.matrixAutoUpdate=false;this.scene.matrixWorldAutoUpdate=false;
            this.scene.fog=new T.FogExp2(0x151d2b,.018);
            this.camera=new T.Camera();this.camera.matrixAutoUpdate=false;this.camera.matrixWorldAutoUpdate=false;
            this.size=new T.Vector2();this.color=new T.Color();this.matrix=new T.Matrix4();
            this.key=new T.DirectionalLight(0xffffff,3);
            this.fill=new T.HemisphereLight(0xb9d7ff,0x23182d,.65);
            this.key.shadow.bias=-.00015;this.key.shadow.normalBias=.018;
            this.key.shadow.camera.near=.1;this.key.shadow.camera.far=45;
            this.scene.add(this.key,this.key.target,this.fill);
            this._environment();
        }
        _environment(){
            const T=this.T;
            if(!T.RoomEnvironment){this.environmentError='RoomEnvironment absent.';return;}
            let room,pmrem;
            try{
                this.renderer.resetState();
                room=new T.RoomEnvironment();pmrem=new T.PMREMGenerator(this.renderer);
                this.environment=pmrem.fromScene(room,.04,.1,100,{size:256});
                this.scene.environment=this.environment.texture;
                this.scene.environmentIntensity=.65;
            }catch(e){this.environmentError=e.message||String(e);}
            finally{room?.dispose();pmrem?.dispose();this.renderer.setRenderTarget(null);this.renderer.resetState();}
        }
        _owners(){
            const models=this.stage.director?[...(this.stage.director.models||[]),...(this.stage.director.accessories||[])]:
                this.stage.custom?[this.stage.custom]:[];
            const geos=new Map(),parts=new Map();
            for(const m of models){for(const g of m.geos||[])geos.set(g,m);for(const n of m.parts||[])parts.set(n,m);}
            return n=>parts.get(n)||geos.get(n.geo)||null;
        }
        _attribute(base,array,size,name,dynamic=false){
            if(!array||array.length%size)throw Error('Attribut de géométrie incomplet : '+name);
            let entries=this.attributes.get(base);
            if(!entries)this.attributes.set(base,entries=new Map());
            let record=entries.get(name);
            if(!record){
                record={attribute:new this.T.BufferAttribute(array,size)};entries.set(name,record);
                if(dynamic)record.attribute.setUsage(this.T.DynamicDrawUsage);
            }
            if(record.attribute.array.length!==array.length)throw Error('Taille de géométrie animée incohérente.');
            if(record.attribute.array!==array||dynamic&&record.frame!==this.frame){
                record.attribute.array=array;record.attribute.needsUpdate=true;
            }
            record.frame=this.frame;
            return record.attribute;
        }
        _geometry(n,owner){
            const source=n.renderGeo||n.geo;
            if(!source?.positions||!source.normals||!source.indices)throw Error('Géométrie source non disponible pour Three.js.');
            let record=this.geometries.get(source);
            if(!record){
                const geometry=new this.T.BufferGeometry();
                // PMX/PMD conversion changes handedness. Preserve outward normals when fixing winding.
                const indices=n.surface?source.indices.slice():source.indices;
                if(n.surface)for(let i=0;i<indices.length;i+=3)[indices[i+1],indices[i+2]]=[indices[i+2],indices[i+1]];
                geometry.setIndex(new this.T.BufferAttribute(indices,1));
                record={geometry};this.geometries.set(source,record);
            }
            const geometry=record.geometry;
            record.frame=this.frame;
            const arrays={position:[source.positions,owner?.renderPositions||source.positions,3],
                normal:[source.normals,owner?.renderNormals||source.normals,3],
                uv:[source.uv,owner?.renderSurface?.uv||source.uv,2]};
            for(const [name,[base,array,size]] of Object.entries(arrays))if(array)
                geometry.setAttribute(name,this._attribute(base,array,size,name,!!owner?.pmx));
            if(n.skin){
                for(const [name,key,size] of [['joints','joints',4],['weights','weights',4],['skinType','skinTypes',1],
                    ['sdefC','sdefC',3],['sdefR0','sdefR0',3],['sdefR1','sdefR1',3]]){
                    const array=source[key]||(record[key]||=new Float32Array(source.positions.length/3*size));
                    geometry.setAttribute(name,this._attribute(source[key]||array,array,size,name));
                }
            }
            return geometry;
        }
        _palette(n){
            const T=this.T,skin=n.skin;
            let records=this.palettes.get(skin);
            if(!records)this.palettes.set(skin,records=[]);
            let record=records.find(r=>r.frame===this.frame&&same(r.world,n.world));
            if(record){skin.rigid=record.rigid;skin.singularCount=record.singularCount;return record;}
            record=records.find(r=>r.frame!==this.frame);
            if(!record){
                const data=new Float32Array(skin.joints.length*16);
                const texture=new T.DataTexture(data,4,skin.joints.length,T.RGBAFormat,T.FloatType);
                texture.minFilter=texture.magFilter=T.NearestFilter;texture.generateMipmaps=false;texture.flipY=false;
                record={data,texture};records.push(record);
            }
            Object.assign(record,buildPalette(n,record.data,T));
            skin.rigid=record.rigid;skin.singularCount=record.singularCount;
            record.world=Array.from(n.world);record.frame=this.frame;record.texture.needsUpdate=true;
            return record;
        }
        _source(native){return native?.pulseMaterialSource?native:this.stage.textureSources?.get(native)||this.gl.pulseTextureSources?.get(native);}
        _anisotropy(){
            const budget=root.PulseTextureQuality?.budget({quality:this.stage.quality,mobile:this.stage.touchDisplay,tier:this.level||0})||(this.stage.touchDisplay?2:4);
            return Math.min(this.renderer.capabilities.getMaxAnisotropy(),budget);
        }
        _disposeTexture(record){
            record.cancelled=true;record.texture?.dispose();record.ownedImage?.close?.();
        }
        _texture(native,role,mmd){
            if(!native)return null;
            const source=this._source(native);
            if(!source){this.textureProblem='Source de texture non conservée.';return null;}
            let variants=this.textures.get(native);
            if(!variants)this.textures.set(native,variants=new Map());
            const key=role+':'+!!mmd;
            let record=variants.get(key);
            if(record&&(record.sourceImage!==source.image||record.sourceBlob!==source.blob||record.sourceData!==source.data)){
                this._disposeTexture(record);variants.delete(key);record=null;
            }
            if(!record){
                record={sourceImage:source.image,sourceBlob:source.blob,sourceData:source.data,frame:this.frame,pending:true};
                variants.set(key,record);
                this._decode(record,source,role,mmd);
            }
            record.frame=this.frame;
            if(record.texture&&source.image&&(source.version===undefined||source.version!==record.version)){
                record.texture.needsUpdate=true;record.version=source.version;
            }
            if(record.texture&&record.texture.anisotropy!==this._anisotropy()){
                record.texture.anisotropy=this._anisotropy();record.texture.needsUpdate=true;
            }
            if(record.error)this.textureProblem=record.error;
            if(record.pending)this.pendingTextures++;
            return record.texture||null;
        }
        async _decode(record,source,role,mmd){
            const T=this.T,R=root.PulseResources,epoch=this.epoch;
            let image;
            try{
                let data=source.data,width=source.width||source.w,height=source.height||source.h;
                image=source.image;
                if(!image&&!data){
                    if(!source.blob)throw Error('Données de texture absentes.');
                    image=source.tga?root.PulseMMDCompat.parseTGA(await source.blob.arrayBuffer()):await R.bitmap(source.blob);
                    if(width&&height&&(width!==image.width||height!==image.height)){
                        const original=image;
                        try{image=await R.resample(image,{w:width,h:height,lod:1},!!source.tga);}
                        finally{original.close?.();}
                    }
                    width=image.width;height=image.height;
                    if(source.tga){data=image.data;image=null;}
                    else record.ownedImage=image;
                }
                width=width||image?.width;height=height||image?.height;
                if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||
                    width>this.renderer.capabilities.maxTextureSize||height>this.renderer.capabilities.maxTextureSize)
                    throw Error('Dimensions de texture Three.js hors budget.');
                if(this.disposed||record.cancelled||epoch!==this.epoch){record.ownedImage?.close?.();return;}
                let texture;
                if(data){
                    if(data.length!==width*height*4)throw Error('Texture RGBA incomplète.');
                    const bytes=data instanceof Uint8Array?data:new Uint8Array(data.buffer,data.byteOffset,data.byteLength);
                    texture=new T.DataTexture(bytes,width,height,T.RGBAFormat,T.UnsignedByteType);
                }else texture=new T.Texture(image);
                texture.flipY=false;texture.colorSpace=role==='color'?T.SRGBColorSpace:T.NoColorSpace;
                texture.wrapS=texture.wrapT=source.image?T.ClampToEdgeWrapping:T.RepeatWrapping;
                texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipmapLinearFilter;texture.generateMipmaps=true;
                texture.anisotropy=this._anisotropy();
                if(mmd){texture.repeat.y=-1;texture.offset.y=1;texture.updateMatrix();}
                texture.needsUpdate=true;record.texture=texture;record.version=source.version;record.bytes=Math.ceil(width*height*4*4/3);
            }catch(e){record.error=e.message||String(e);record.ownedImage?.close?.();record.ownedImage=null;}
            finally{record.pending=false;}
        }
        _uniforms(){
            const T=this.T;
            return {uPulseBones:{value:null},uRigidPalette:{value:true},uPulseOpacity:{value:1},uPulseAlphaCutoff:{value:.5},
                uPulseTexMul:{value:new T.Vector4(1,1,1,1)},uPulseTexAdd:{value:new T.Vector4()}};
        }
        _material(n,uniforms,{layer=false,depth=false,instanced=false}={}){
            const T=this.T,beam=category(n)===2;
            const material=depth?new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking}):
                beam?new T.MeshBasicMaterial():new T.MeshPhysicalMaterial();
            const options={skin:!!n.skin,uniforms,surface:!!n.surface,layer,depth,instanced};
            material.onBeforeCompile=shader=>patchShader(shader,options);
            material.customProgramCacheKey=()=>`pulse-three-188-v1:${options.skin}:${options.surface}:${layer}:${depth}:${instanced}`;
            material.forceSinglePass=true;
            return material;
        }
        _syncMaterial(material,n,{layer=false,split=false,instanced=false}={}){
            const T=this.T,type=category(n),beam=type===2,c=n.color||[1,1,1,1];
            const gltf=type===3&&!n.surface,alphaMode=n.alphaMode||'OPAQUE';
            material.color.setRGB(instanced?1:c[0],instanced?1:c[1],instanced?1:c[2],type===3?T.LinearSRGBColorSpace:T.SRGBColorSpace);
            material.opacity=gltf&&alphaMode==='OPAQUE'?1:clamp(c[3]??1,0,1);
            const side=n.surface&&n.cull?T.FrontSide:T.DoubleSide;
            const transparent=gltf?alphaMode==='BLEND':layer||!split&&(material.opacity<.98||!!n.alphaTexture)||beam;
            const alphaTest=gltf?(alphaMode==='MASK'?n.alphaCutoff??.5:0):split&&!layer ? .98 : .02;
            const map=this._texture(n.texture,'color',!!n.surface);
            if(material.side!==side||material.transparent!==transparent||!!material.map!==!!map||material.alphaTest!==alphaTest)
                material.needsUpdate=true;
            material.side=side;material.shadowSide=side;material.transparent=transparent;
            material.depthWrite=!transparent;material.alphaTest=alphaTest;material.map=map;
            if(beam){material.blending=T.AdditiveBlending;material.depthWrite=false;return;}
            const pbr=n.materialPBR,metal=this._texture(n.metalMap,'data',false),normal=this._texture(pbr?.normalSource||n.normalMap,'data',!!n.surface);
            const roughness=pbr?.roughnessSource?this._texture(pbr.roughnessSource,'data',!!n.surface):metal;
            if(!!material.metalnessMap!==!!metal||!!material.normalMap!==!!normal||!!material.roughnessMap!==!!roughness)material.needsUpdate=true;
            material.metalnessMap=metal;material.roughnessMap=roughness;material.normalMap=normal;
            const strength=pbr?.normalScale??n.normalScale??1;
            material.normalScale.set(strength,strength*(pbr?.normalY==='directx'?-1:1));
            material.roughness=pbr?.roughness??n.pbr?.[0]??(type===10?.24:type===8?.33:type===7||type===1?.54:type===9?.78:
                n.surface?clamp(Math.sqrt(2/((n.surface.specPower||0)+2)),.32,.9):.62);
            material.metalness=pbr?.metalness??n.pbr?.[1]??(type===10?.78:0);
            material.clearcoat=type===8?.08:0;material.clearcoatRoughness=.35;
            material.sheen=type===9?.22:0;material.sheenColor.copy(material.color);material.sheenRoughness=.8;
            // Derivative tangents follow the existing UVs; no new hair geometry is generated.
            material.anisotropy=type===8&&this.level===0?.3:0;
            material.ior=type===7||type===1?1.4:1.5;
            material.emissive.copy(material.color);material.emissiveIntensity=instanced?0:Math.max(0,n.glow||0);
            material.envMapIntensity=type===10?1:.75;
        }
        _world(mesh,array){mesh.matrix.fromArray(array);mesh.matrixWorld.copy(mesh.matrix);}
        _mesh(n,owner){
            const T=this.T,geometry=this._geometry(n,owner);
            let record=this.meshes.get(n);
            if(!record){
                const uniforms=this._uniforms(),material=this._material(n,uniforms);
                const mesh=new T.Mesh(geometry,material),depth=this._material(n,uniforms,{depth:true});
                mesh.matrixAutoUpdate=false;mesh.matrixWorldAutoUpdate=false;mesh.frustumCulled=false;
                mesh.customDepthMaterial=depth;this.scene.add(mesh);
                mesh.onBeforeShadow=()=>{this.shadowDraws++;};
                record={mesh,material,depth,uniforms};this.meshes.set(n,record);
            }
            record.frame=this.frame;record.mesh.geometry=geometry;this._world(record.mesh,n.world);
            const split=!!n.surface&&(!!n.alphaTexture||(n.color?.[3]??1)<.98);
            this._syncMaterial(record.material,n,{split});
            record.uniforms.uPulseOpacity.value=record.material.opacity;
            record.uniforms.uPulseAlphaCutoff.value=category(n)===3&&!n.surface?
                n.alphaMode==='MASK'?n.alphaCutoff??.5:n.alphaMode==='BLEND'?.5:0:.5;
            record.uniforms.uPulseTexMul.value.fromArray(n.surface?.textureMul||[1,1,1,1]);
            record.uniforms.uPulseTexAdd.value.fromArray(n.surface?.textureAdd||[0,0,0,0]);
            if(n.skin){
                const palette=this._palette(n);
                record.uniforms.uPulseBones.value=palette.texture;record.uniforms.uRigidPalette.value=palette.rigid;
            }
            record.mesh.castShadow=this.shadows&&!n.noCast&&!n.skipShadow&&category(n)!==2;
            record.mesh.receiveShadow=this.shadows&&!n.noReceive;
            if(split&&!record.layer){
                const material=this._material(n,record.uniforms,{layer:true});
                const layer=new T.Mesh(geometry,material);
                layer.matrixAutoUpdate=false;layer.matrixWorldAutoUpdate=false;layer.frustumCulled=false;
                this.scene.add(layer);record.layer=layer;
            }
            if(record.layer){
                record.layer.visible=split;
                if(split){record.layer.geometry=geometry;this._world(record.layer,n.world);
                    record.layer.receiveShadow=record.mesh.receiveShadow;
                    this._syncMaterial(record.layer.material,n,{layer:true,split});}
            }
            return record.mesh;
        }
        _instances(batch,nodes,owner){
            const T=this.T,n=nodes[0],geometry=this._geometry(n,owner);
            let record=this.groups.get(batch);
            if(record&&(record.capacity<nodes.length||record.sourceGeometry!==geometry)){
                this._disposeGroup(record);this.groups.delete(batch);record=null;
            }
            if(!record){
                const capacity=nodes.length,copy=new T.BufferGeometry();
                for(const [name,attribute] of Object.entries(geometry.attributes))copy.setAttribute(name,attribute);
                copy.setIndex(geometry.index);
                const glow=new T.InstancedBufferAttribute(new Float32Array(capacity),1);
                glow.setUsage(T.DynamicDrawUsage);copy.setAttribute('instancePulseGlow',glow);
                const uniforms=this._uniforms(),material=this._material(n,uniforms,{instanced:true});
                const mesh=new T.InstancedMesh(copy,material,capacity);
                mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
                mesh.matrixAutoUpdate=false;mesh.matrixWorldAutoUpdate=false;mesh.frustumCulled=false;
                mesh.customDepthMaterial=this._material(n,uniforms,{depth:true});this.scene.add(mesh);
                mesh.onBeforeShadow=()=>{this.shadowDraws++;};
                record={mesh,glow,capacity,sourceGeometry:geometry};this.groups.set(batch,record);
            }
            record.frame=this.frame;record.mesh.count=nodes.length;
            this._syncMaterial(record.mesh.material,{...n,color:[1,1,1,1],glow:0},{instanced:true});
            for(let i=0;i<nodes.length;i++){
                this.matrix.fromArray(nodes[i].world);record.mesh.setMatrixAt(i,this.matrix);
                this.color.setRGB(...nodes[i].color.slice(0,3),T.SRGBColorSpace);record.mesh.setColorAt(i,this.color);
                record.glow.array[i]=Math.max(0,nodes[i].glow||0);
            }
            record.mesh.instanceMatrix.needsUpdate=true;record.mesh.instanceColor.needsUpdate=true;record.glow.needsUpdate=true;
            record.mesh.castShadow=this.shadows&&!n.noCast&&!n.skipShadow;record.mesh.receiveShadow=this.shadows&&!n.noReceive;
            this.instanceCount+=nodes.length;
        }
        _disposeMesh(record){
            this.scene.remove(record.mesh);record.material.dispose();record.depth.dispose();
            if(record.layer){this.scene.remove(record.layer);record.layer.material.dispose();}
        }
        _disposeGroup(record){
            this.scene.remove(record.mesh);record.mesh.dispose();record.mesh.geometry.dispose();
            record.mesh.material.dispose();record.mesh.customDepthMaterial.dispose();
        }
        _prune(){
            for(const [n,r] of this.meshes)if(r.frame!==this.frame){this._disposeMesh(r);this.meshes.delete(n);}
            for(const [b,r] of this.groups)if(r.frame!==this.frame){this._disposeGroup(r);this.groups.delete(b);}
            for(const [g,r] of this.geometries)if(r.frame!==this.frame){r.geometry.dispose();this.geometries.delete(g);}
            for(const [a,entries] of this.attributes){for(const [name,r] of entries)if(r.frame!==this.frame)entries.delete(name);if(!entries.size)this.attributes.delete(a);}
            for(const [native,variants] of this.textures){
                for(const [key,r] of variants)if(r.frame!==this.frame){this._disposeTexture(r);variants.delete(key);}
                if(!variants.size)this.textures.delete(native);
            }
            for(const [skin,records] of this.palettes){
                const keep=records.filter(r=>{if(r.frame===this.frame)return true;r.texture.dispose();return false;});
                if(keep.length)this.palettes.set(skin,keep);else this.palettes.delete(skin);
            }
        }
        render(list,{vp,viewMatrix,width,height,firstActor=0,level=0,lightColor=[1,1,1],
            lightDirection=[.42,.78,.46],lightIntensity=1}={}){
            this.report.rendered=false;this.report.fallback=null;this.report.error=null;
            if(this.disposed){this.report.fallback='disposed';return false;}
            if(this.gl.isContextLost()||this.generation!==this.stage.contextGeneration){this.report.fallback='context-lost';return false;}
            this.frame++;this.level=level;this.pendingTextures=0;this.textureProblem=null;this.instanceCount=0;
            const ownerOf=this._owners();
            if(list.some(n=>ownerOf(n)?.clothActive)){
                this._prune();this.shadows=false;
                this.report.fallback='cloth-native';return false;
            }
            this.shadows=level<2&&this.stage.lights!==false&&this.stage.shadowMode!==0&&list.length>firstActor;
            try{
                if(!vp||!viewMatrix||!(width>0&&height>0))throw Error('Caméra Three.js incomplète.');
                const T=this.T,matrices=cameraMatrices(vp,viewMatrix,T);
                this.camera.matrixWorld.fromArray(matrices.world);this.camera.matrix.copy(this.camera.matrixWorld);
                this.camera.matrixWorldInverse.fromArray(matrices.view);
                this.camera.projectionMatrix.fromArray(matrices.projection);
                this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
                this.camera.position.setFromMatrixPosition(this.camera.matrixWorld);
                this.camera.isOrthographicCamera=Math.abs(matrices.projection[15]-1)<1e-6;
                this.camera.isPerspectiveCamera=!this.camera.isOrthographicCamera;
                const target=this.stage.target||[0,1.3,0],length=Math.hypot(...lightDirection)||1;
                this.key.target.position.fromArray(target);this.key.target.updateMatrixWorld(true);
                this.key.position.fromArray(target.map((v,i)=>v+lightDirection[i]/length*18));this.key.updateMatrixWorld(true);
                this.key.color.setRGB(...lightColor,T.LinearSRGBColorSpace);this.key.intensity=Math.max(0,lightIntensity)*3;
                this.fill.updateMatrixWorld(true);this.key.castShadow=this.shadows;
                const shadowSize=this.stage.quality>=2&&!this.stage.touchDisplay&&level===0?2048:1024;
                if(this.key.shadow.mapSize.x!==shadowSize){this.key.shadow.map?.dispose();this.key.shadow.map=null;this.key.shadow.mapSize.set(shadowSize,shadowSize);}
                const span=Math.max(5,Math.min(18,this.stage.shadowSpan||10));
                Object.assign(this.key.shadow.camera,{left:-span,right:span,top:span,bottom:-span});this.key.shadow.camera.updateProjectionMatrix();
                this.renderer.shadowMap.enabled=this.shadows;
                this.scene.fog.density=this.stage.reducedEffects?0:.018;
                const batches=new Map();
                for(const n of list){
                    const batch=n.instanceBatch;
                    if(batch&&!n.skin&&!n.texture&&!n.surface&&!n.material&&!n.noCast&&!n.noReceive&&!n.skipShadow&&(n.color?.[3]??1)===1){
                        let nodes=batches.get(batch);if(!nodes)batches.set(batch,nodes=[]);nodes.push(n);
                    }else this._mesh(n,ownerOf(n));
                }
                for(const [batch,nodes] of batches){
                    // A native batch may select a different mesh under the adaptive LOD.
                    if(nodes.length>1&&nodes.every(n=>(n.renderGeo||n.geo)===(nodes[0].renderGeo||nodes[0].geo)))this._instances(batch,nodes,ownerOf(nodes[0]));
                    else for(const n of nodes)this._mesh(n,ownerOf(n));
                }
                this._prune();
                if(this.pendingTextures||this.textureProblem){
                    this.report.fallback=this.textureProblem?'texture-source':'textures-pending';this.report.error=this.textureProblem;return false;
                }
                this.renderer.resetState();this.renderer.setRenderTarget(null);
                this.renderer.getSize(this.size);
                if(this.size.x!==width||this.size.y!==height)this.renderer.setSize(width,height,false);
                this.renderer.setViewport(0,0,width,height);this.renderer.setScissorTest(false);
                this.renderer.setClearColor(0x000000,0);this.renderer.info.reset();this.shadowDraws=0;
                this.renderer.render(this.scene,this.camera);
                if(this.shaderError)throw Error(this.shaderError);
                for(const n of list)if(n.receipt&&(n.color?.[3]??1)>=.02){
                    const r=n.receipt,frame=this.stage.frame??this.frame;
                    if(n.lastSubmission===frame)continue;
                    if(r.frame!==frame){r.frame=frame;r.surfaces=r.triangles=r.litSurfaces=r.outlines=0;}
                    r.surfaces++;r.triangles+=(n.renderGeo||n.geo).indices.length/3;
                    if(Math.max(...(n.color||[1,1,1]).slice(0,3))>.88)r.litSurfaces++;
                    n.lastSubmission=frame;
                }
                this.report.rendered=true;this.report.fallback=null;
                return true;
            }catch(e){this.report.fallback='render-error';this.report.error=e.message||String(e);return false;}
            finally{this.renderer.setRenderTarget(null);this.renderer.resetState();}
        }
        diagnostics(){
            let textureBytes=0,pending=0,textureErrors=0,paletteCount=0,nonRigidPalettes=0,geometryBytes=0;
            let texturedMeshes=0,gpuSkinnedMeshes=0,sdefVertices=0,qdefVertices=0;
            const arrays=new Set();
            for(const variants of this.textures.values())for(const r of variants.values()){textureBytes+=r.bytes||0;pending+=+r.pending;textureErrors+=+!!r.error;}
            for(const records of this.palettes.values())for(const r of records){paletteCount++;nonRigidPalettes+=+!r.rigid;}
            for(const r of this.geometries.values())for(const a of [...Object.values(r.geometry.attributes),r.geometry.index])if(a&&!arrays.has(a.array)){arrays.add(a.array);geometryBytes+=a.array.byteLength;}
            const skinStreams=new Set();
            for(const [n,r] of this.meshes){
                texturedMeshes+=+!!r.material.map;gpuSkinnedMeshes+=+!!n.skin;
                const types=(n.renderGeo||n.geo)?.skinTypes;
                if(types&&!skinStreams.has(types)){
                    skinStreams.add(types);
                    let counts=this.skinTypeCounts.get(types);
                    if(!counts){counts=[0,0];for(const type of types){counts[0]+=+(type===3);counts[1]+=+(type===4);}this.skinTypeCounts.set(types,counts);}
                    sdefVertices+=counts[0];qdefVertices+=counts[1];
                }
            }
            return {...this.report,frames:this.frame,meshes:this.meshes.size,instanceBatches:this.groups.size,instances:this.instanceCount||0,
                geometries:this.geometries.size,geometryBytes,textureBytes,pendingTextures:pending,textureErrors,
                texturedMeshes,gpuSkinnedMeshes,sdefVertices,qdefVertices,
                palettes:paletteCount,nonRigidPalettes,gpuSkinning:true,cpuSkinning:false,
                environment:!!this.environment,environmentError:this.environmentError||null,
                shadowSize:this.shadows?this.key.shadow.mapSize.x:0,toneMapping:'ACESFilmic',
                drawCalls:this.renderer.info.render.calls,triangles:this.renderer.info.render.triangles,
                instanceDraws:this.groups.size,shadowDraws:this.shadowDraws||0,
                limitations:['PBR replaces MMD toon and sphere shading','FogExp2 approximates atmospheric haze']};
        }
        releaseTextures(nativeTextures=null){
            if(!nativeTextures)this.epoch++;
            const selected=nativeTextures||Array.from(this.textures.keys());
            for(const native of selected){
                const variants=this.textures.get(native);
                if(variants)for(const r of variants.values())this._disposeTexture(r);
                this.textures.delete(native);
            }
        }
        dispose(){
            if(this.disposed)return;
            this.disposed=true;this.releaseTextures();
            for(const r of this.meshes.values())this._disposeMesh(r);
            for(const r of this.groups.values())this._disposeGroup(r);
            for(const r of this.geometries.values())r.geometry.dispose();
            for(const records of this.palettes.values())for(const r of records)r.texture.dispose();
            this.meshes.clear();this.groups.clear();this.geometries.clear();this.attributes.clear();this.palettes.clear();
            this.environment?.dispose();this.key.shadow.map?.dispose();this.key.shadow.mapPass?.dispose();
            this.renderer.dispose();
        }
    }
    root.PulseThreeStage={Renderer,cameraMatrices,buildPalette,patchShader};
    if(typeof module!=='undefined')module.exports=root.PulseThreeStage;
})(globalThis);
