/* PER-01/02. Counts allocations owned by the stage, not the browser or GPU driver. */
(function(root){
    'use strict';
    const MiB=1048576;
    function profile(touch,memoryGiB){
        const compact=!!touch||(memoryGiB>0&&memoryGiB<=4);
        const small=memoryGiB>0&&memoryGiB<=2;
        return {name:small?'léger':compact?'compact':'bureau',
            textureLimit:(small?72:compact?128:384)*MiB,
            geometryLimit:(small?28:compact?64:160)*MiB,
            triangles:small?110000:compact?220000:620000,
            dynamics:small?20:compact?42:96,
            size:small?1024:compact?2048:8192};
    }
    function mipBytes(w,h,mipmaps=true){
        if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||w>32768||h>32768)
            throw Error('Dimensions de texture invalides.');
        let bytes=0;
        for(;;){
            bytes+=w*h*4;
            if(!mipmaps||w===1&&h===1)return bytes;
            w=Math.max(1,w>>1);h=Math.max(1,h>>1);
        }
    }
    function fit(w,h,max,available,mipmaps=true){
        // Keep aspect and halve both axes together. Account for all mip levels.
        let bytes=mipBytes(w,h,mipmaps),lod=0;
        while(w>max||h>max||bytes>available){
            if(w===1&&h===1)return null;
            w=Math.max(1,w>>1);h=Math.max(1,h>>1);lod++;
            bytes=mipBytes(w,h,mipmaps);
        }
        return {w,h,bytes,lod};
    }
    // Inspect declared dimensions before creating a native bitmap. Varying
    // extensions such as .spa and .sph are resolved by the embedded raster.
    function dimensions(type,width,height){
        if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||
            width>8192||height>8192||width*height>16777216)
            throw Error('Texture limitée à 8 192 pixels par côté et 16 777 216 pixels au total.');
        return {type,width,height};
    }
    function rasterHeader(input){
        const b=input instanceof Uint8Array?input:new Uint8Array(input);
        const d=new DataView(b.buffer,b.byteOffset,b.byteLength);
        const u16=i=>d.getUint16(i,true),u32=i=>d.getUint32(i,true);
        const u24=i=>u16(i)+(b[i+2]<<16);
        const tag=(i,s)=>[...s].every((c,j)=>b[i+j]===c.charCodeAt(0));
        if(b.length>=24&&d.getUint32(0)===0x89504e47&&d.getUint32(4)===0x0d0a1a0a&&
            d.getUint32(8)===13&&tag(12,'IHDR'))
            return dimensions('image/png',d.getUint32(16),d.getUint32(20));
        if(b.length>=26&&tag(0,'BM')){
            const dib=u32(14);
            if(dib===12)return dimensions('image/bmp',u16(18),u16(20));
            if(dib>=40)return dimensions('image/bmp',d.getInt32(18,true),Math.abs(d.getInt32(22,true)));
        }
        if(b.length>=25&&tag(0,'RIFF')&&tag(8,'WEBP')){
            if(tag(12,'VP8L')&&b[20]===47)
                return dimensions('image/webp',1+(u32(21)&16383),1+((u32(21)>>>14)&16383));
            if(b.length>=30&&tag(12,'VP8 ')&&b[23]===157&&b[24]===1&&b[25]===42)
                return dimensions('image/webp',u16(26)&16383,u16(28)&16383);
            if(b.length>=30&&tag(12,'VP8X'))
                return dimensions('image/webp',1+u24(24),1+u24(27));
        }
        if(b[0]===255&&b[1]===216){
            let i=2;
            while(i+4<=b.length&&b[i]===255){
                while(b[i]===255)i++;
                const marker=b[i++];
                if(marker===217||marker===218||i+2>b.length)break;
                if(marker===1||marker>=208&&marker<=216)continue;
                const len=d.getUint16(i);
                if(len<2)break;
                if(marker>=192&&marker<=207&&![196,200,204].includes(marker)&&len>=8&&i+7<=b.length)
                    return dimensions('image/jpeg',d.getUint16(i+5),d.getUint16(i+3));
                i+=len;
            }
        }
        throw Error('En-tête de texture inconnu, tronqué ou trop long. Utilise PNG, JPEG, BMP, WebP ou TGA.');
    }
    async function bitmap(blob,mime){
        if(!blob?.size||blob.size>80*MiB)throw Error('Texture vide ou supérieure à 80 Mio.');
        const header=rasterHeader(await blob.slice(0,1048576).arrayBuffer());
        if(mime&&mime!==header.type)throw Error('Type de texture GLB différent du contenu.');
        // File metadata must not change the decoder used for local data.
        const image=blob.type===header.type?blob:blob.slice(0,blob.size,header.type);
        const result=root.createImageBitmap?await root.createImageBitmap(image):await new Promise((resolve,reject)=>{
            const element=new Image(),url=URL.createObjectURL(image);
            element.onload=()=>{URL.revokeObjectURL(url);resolve(element)};
            element.onerror=()=>{URL.revokeObjectURL(url);reject(Error('Décodage de texture impossible.'))};
            element.src=url;
        });
        // EXIF orientation can swap width and height.
        if(!((header.width===result.width&&header.height===result.height)||
             (header.width===result.height&&header.height===result.width))){
            result.close?.();
            throw Error('Taille de la texture décodée incohérente.');
        }
        return result;
    }
    async function resample(image,target,tga){
        if(!target?.lod)return image;
        const {w,h}=target;
        if(!tga&&root.createImageBitmap){
            try{
                const bitmap=await root.createImageBitmap(image,{resizeWidth:w,resizeHeight:h,resizeQuality:'high'});
                if(bitmap.width===w&&bitmap.height===h)return bitmap;
                bitmap.close();
            }catch(_){/* Some WebKit releases only implement the basic overload. */}
        }
        const canvas=(width,height)=>{
            const c=root.document.createElement('canvas');
            c.width=width;c.height=height;
            return c;
        };
        let source=image;
        if(tga){
            source=canvas(image.width,image.height);
            source.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(image.data.buffer,
                image.data.byteOffset,image.data.byteLength),image.width,image.height),0,0);
        }
        const dest=canvas(w,h),ctx=dest.getContext('2d',{alpha:true});
        ctx.imageSmoothingQuality='high';
        ctx.drawImage(source,0,0,w,h);
        return tga?{width:w,height:h,data:ctx.getImageData(0,0,w,h).data,hasAlpha:image.hasAlpha}:dest;
    }
    const number=x=>Number.isFinite(x)&&x>0?x:0;
    function pressure(metrics,limits){
        const {geometryBytes=0,textureBytes=0,triangles=0,dynamics=0}=metrics;
        const max=Math.max(geometryBytes/limits.geometryLimit,textureBytes/limits.textureLimit,
            triangles/limits.triangles,dynamics/limits.dynamics);
        const minimum=max>=1.55?2:max>=.85?1:0;
        const warnings=[];
        if(geometryBytes>=limits.geometryLimit*.85)warnings.push('géométrie');
        if(textureBytes>=limits.textureLimit*.85)warnings.push('textures');
        if(triangles>=limits.triangles*.85)warnings.push('triangles');
        if(dynamics>=limits.dynamics*.85)warnings.push('corps physiques');
        const message=warnings.length?
            'Budget '+limits.name+' proche ou dépassé pour '+warnings.join(', ')+'. Palier adaptatif minimal '+minimum+'/2.':'';
        return {minimum,message};
    }
    function forecast(reports,limits){
        let geometryBytes=0,triangles=0,dynamics=0,vertices=0;
        for(const m of reports){
            const s=m?.stats;
            if(!s)continue;
            vertices+=number(s.vertices);triangles+=number(s.triangles);
            // Position, normal, UV, 4 indices, weights, type, SDEF and possible edge width.
            geometryBytes+=number(s.vertices)*(s.subUV?116:108)+number(s.triangles)*(s.triangles>=45000?36:12);
            dynamics+=number(m.physics?.bodies);
        }
        const metrics={vertices,triangles,geometryBytes,dynamics};
        return {profile:limits.name,...metrics,...pressure(metrics,limits)};
    }
    function countGeos(list){
        let geometryBytes=0,instanceBytes=0;
        for(const g of new Set(list)){
            geometryBytes+=number(g.bufferBytes);
            instanceBytes+=number(g.instanceBatch?.data?.byteLength);
        }
        return {geometryBytes,instanceBytes};
    }
    function census(models){
        const owners=new Set(models.filter(Boolean));
        const buffers=new Set();
        let textureBytes=0,triangles=0,vertices=0,dynamics=0,bones=0,cpuArrays=0,textureReductions=0;
        const geos=[];
        function count(a){
            if(!ArrayBuffer.isView(a)||buffers.has(a.buffer))return;
            buffers.add(a.buffer);
            cpuArrays+=a.buffer.byteLength;
        }
        for(const m of owners){
            textureBytes+=number(m.textureBytes);
            textureReductions+=number(m.textureReductions);
            triangles+=number(m.triangles);
            dynamics+=number(m.pmx?.physics?.bodies?.length);
            bones+=number(m.bones?.length);
            for(const g of m.geos||[]){
                if(!g.sharedVertexBuffers)vertices+=number(g.positions?.length)/3;
                geos.push(g);
                for(const v of Object.values(g))count(v);
            }
            if(m.pmx)for(const v of Object.values(m.pmx))count(v);
        }
        return {models:owners.size,loads:[...owners].map(m=>m.measured).filter(Boolean),textureBytes,textureReductions,...countGeos(geos),vertices,triangles,dynamics,bones,cpuArrays};
    }
    function lower(kind,tier){
        if(!tier)return kind;
        if(kind==='ceramic')return tier>1?'ceramic-low':'ceramic-mid';
        if(kind==='sphere')return tier>1?'pebble':'orb';
        if(kind==='cylinder')return tier>1?'rod':'tube';
        if(kind==='ring')return tier>1?'halo-low':'halo-mid';
        return kind;
    }
    function describe(m){
        const mb=n=>(n/MiB).toFixed(1);
        return m.models+' modèle(s) · '+m.vertices.toLocaleString('fr')+' sommets · '+
            m.triangles.toLocaleString('fr')+' triangles · '+m.dynamics+' corps. '+
            'Géométrie GPU '+mb(m.geometryBytes)+' Mio · textures '+mb(m.textureBytes)+
            ' Mio · tableaux CPU suivis '+mb(m.cpuArrays)+' Mio.';
    }
    // Time an actual opening frame before scheduling the count-in. Measuring
    // JavaScript submission alone misses work still queued by the compositor.
    async function openingFrame(gl,draw,active,now=()=>performance.now(),
                                next=()=>new Promise(resolve=>setTimeout(resolve,8))){
        const valid=()=>active()&&!gl.isContextLost?.();
        if(!valid()||!gl.fenceSync||!gl.clientWaitSync)return null;
        const start=now();
        if(!draw()||!valid())return null;
        const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
        if(!fence)return null;
        try{
            gl.flush();
            // Always return control to the browser. WebGL never signals a
            // fresh sync object while this task is still on the stack.
            for(let attempt=0;attempt<125;attempt++){
                await next();
                if(!valid())return null;
                const state=gl.clientWaitSync(fence,0,0);
                if(state===gl.WAIT_FAILED)return null;
                const ms=Math.round(now()-start);
                if(state!==gl.TIMEOUT_EXPIRED)return {ms,pending:false};
                if(ms>=1000)return {ms,pending:true};
            }
            return {ms:Math.round(now()-start),pending:true};
        }finally{
            if(!gl.isContextLost?.())gl.deleteSync(fence);
        }
    }
    // Never block the audio and input loop on a previous 3D frame. A lost
    // context invalidates pending fences, so the owner replaces this gate.
    class FrameGate{
        constructor(gl){
            this.gl=gl;this.token=null;this.skipped=0;this.forced=0;
        }
        begin(now,active){
            const gl=this.gl;
            if(!this.token)return true;
            if(active){
                const result=gl.clientWaitSync(this.token,0,0);
                if(result===gl.TIMEOUT_EXPIRED&&now>=this.time&&now-this.time<1000){
                    this.skipped++;return false;
                }
                if(result===gl.TIMEOUT_EXPIRED||result===gl.WAIT_FAILED)this.forced++;
            }
            this.clear();
            return true;
        }
        end(now){
            const gl=this.gl;
            if(this.token||!gl.fenceSync||!gl.clientWaitSync||gl.isContextLost?.())return;
            this.time=now;
            this.token=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
            if(this.token)gl.flush();
        }
        clear(){
            if(!this.token)return;
            if(!this.gl.isContextLost?.())this.gl.deleteSync(this.token);
            this.token=null;
        }
    }
    const api={FrameGate,openingFrame,profile,mipBytes,fit,rasterHeader,bitmap,resample,pressure,forecast,countGeos,census,lower,describe};
    root.PulseResources=api;
    if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof globalThis==='undefined'?window:globalThis);
