/* ART-01. Procedural albedo, never a camera or a decoded portrait. The eyes
 * and lips are drawn in the head's own UV space, then lit on the 3D surface. */
(function(root){
    'use strict';
    function canvas(w,h){
        const surface=document.createElement('canvas');
        surface.width=w;
        surface.height=h;
        return surface.getContext('2d',{alpha:false,willReadFrequently:true});
    }
    function create(gl){
        const texture=gl.createTexture();
        if(!texture)throw Error('Texture du costume indisponible.');
        const previous=gl.getParameter(gl.TEXTURE_BINDING_2D);
        try{
            gl.bindTexture(gl.TEXTURE_2D,texture);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
        }finally{gl.bindTexture(gl.TEXTURE_2D,previous);}
        return texture;
    }
    function update(gl,card){
        // The skinning palette and the shadow map may still be bound when
        // a portrait changes. Leave the caller's active texture slot intact.
        const previous=gl.getParameter(gl.TEXTURE_BINDING_2D);
        try{
            gl.bindTexture(gl.TEXTURE_2D,card.texture);
            if(!card.initialized){
                gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,card.ctx.canvas);
                card.initialized=true;
            }else gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,card.ctx.canvas);
            gl.generateMipmap(gl.TEXTURE_2D);
        }finally{gl.bindTexture(gl.TEXTURE_2D,previous);}
    }
    function oval(g,x,y,w,h,fill,angle=0){
        g.fillStyle=fill;
        g.beginPath();
        g.ellipse(x,y,w,h,angle,0,Math.PI*2);
        g.fill();
    }
    function path(g,data,fill,stroke,width=1){
        const line=new Path2D(data);
        if(fill){g.fillStyle=fill;g.fill(line);}
        if(stroke){g.strokeStyle=stroke;g.lineWidth=width;g.stroke(line);}
    }
    function eye(g,a,side,p){
        const iris=a.iris;
        const lid=Math.max(.018,(1-.98*p.blink)*(1-p.soften));
        const lean=side*p.slope*.8+(a.id==='onde'?.07:-.05);
        g.save();
        g.translate(side*66,166);
        g.scale(side,1);
        g.rotate(lean);
        // The socket stays put through a blink. All highlights share the
        // clipped aperture so a glance cannot detach from the whites.
        const center=side*p.gaze*11-3,cy=-1-p.vertical*7;
        g.save();
        g.translate(0,10*(1-lid));
        g.scale(1,lid);
        const hood='M-38 4 Q-27 -35 19 -28 Q35 -24 42 -21 C43 8 32 25 3 26 C-21 27 -34 17 -38 4 Z';
        path(g,hood,'#fff9f8','#753f51',1);
        g.clip(new Path2D(hood));
        g.fillStyle='#efe5f5';
        g.fillRect(-45,-37,90,26);
        oval(g,center,cy,26,30,'#221b37');
        const wash=g.createLinearGradient(0,-18,0,32);
        wash.addColorStop(0,'#2c2142');
        wash.addColorStop(.51,iris);
        wash.addColorStop(1,a.accent);
        oval(g,center,cy,23,26,wash);
        oval(g,center,cy-5,11,19,'#1a1435');
        oval(g,center-3,cy+18,10,3,'#fff7c0',-.3);
        oval(g,center-side*10,cy-12,7,7,'#fff');
        oval(g,center+side*13,cy+4,3.8,3.8,'#fffef9');
        g.restore();
        // Swept upper lid and a fine lower wing, independent of the iris.
        g.translate(0,10*(1-lid));
        g.save();
        g.scale(1,Math.max(.15,lid));
        path(g,'M-40 7 Q-36 -29 1 -34 Q20 -37 39 -26 L54 -32 L42 -18 L51 -20 L39 -10 Q35 -27 9 -26 Q-23 -27 -40 7Z','#241931');
        g.restore();
        if(lid<.18)path(g,'M-37 0 Q0 7 42 -4',null,'#241931',5);
        if(lid>.55)path(g,'M28 18 l9 3 M34 13 l8 1',null,'#75445c',2);
        g.translate(0,-10*(1-lid)-p.lift*7);
        g.rotate(side*p.slope);
        path(g,'M-35 -49 Q4 -68 41 -49 Q4 -58 -31 -43 Z',a.brow);
        g.restore();
    }
    function portrait(g,a,p){
        g.save();
        g.scale(g.canvas.width/768,g.canvas.height/320);
        g.translate(384,0);
        const skin=g.createLinearGradient(0,26,0,322);
        skin.addColorStop(0,a.blush);
        skin.addColorStop(.39,a.skin);
        skin.addColorStop(.82,a.skin);
        skin.addColorStop(1,a.blush);
        g.fillStyle=skin;
        g.fillRect(-384,0,768,320);
        g.lineCap='round';
        for(const side of [-1,1]){
            const x=side*98,y=202-6*p.smile;
            const blush=g.createRadialGradient(x,y,0,x,y,49);
            blush.addColorStop(0,a.blush+'88');
            blush.addColorStop(1,a.blush+'00');
            oval(g,x,y,49,26,blush);
            if(a.id==='corail'){
                for(let i=0;i<5;i++)oval(g,x+side*(i*9-17),y+Math.sin(i*2.39+side)*4,1.8,1.6,'#ac6549');
            }
            eye(g,a,side,p);
        }
        path(g,'M-6 202 Q-1 206 4 201',null,a.blush,3);
        oval(g,-2,195,5,2,'#fff1c8');
        g.translate(0,233-p.smile*6);
        const width=30+12*p.smile+Math.max(-12,Math.min(16,p.width*490));
        const lip=3+p.smile*8;
        g.scale(Math.max(.45,width/32),1);
        g.fillStyle=a.lip;
        g.strokeStyle=a.lip;
        g.lineWidth=2.8;
        g.beginPath();
        g.moveTo(-32,-lip);
        g.bezierCurveTo(-15,1-p.open*19,15,1-p.open*19,32,-lip);
        g.bezierCurveTo(16,3+p.open*31,-16,3+p.open*31,-32,-lip);
        g.fill();
        g.stroke();
        if(p.open>.25){
            g.clip();
            oval(g,0,18*p.open,20,7,'#ff8480');
            oval(g,0,-13*p.open-3,25,9,'#fff7ee');
        }
        g.restore();
    }
    function expression(card,pose){
        // Quantize only the paint, not the authored keys or viseme timings.
        const p={},q=(value=0)=>Math.round(value*32)/32;
        for(const k of ['open','blink','smile','gaze','vertical','slope','soften','lift'])p[k]=q(pose[k]);
        p.width=Math.round((pose.width??(-.016*p.open))*500)/500;
        const key=Object.values(p).join('/');
        if(key===card.pose)return;
        card.pose=key;
        portrait(card.ctx,card.actor,p);
        if(card.gl)update(card.gl,card);
    }
    // A reduced print is sufficient for the two-dimensional stage, where
    // the whole head occupies about 48 logical pixels.
    function portrait2D(owner,actor,slot,pose){
        const store=owner.flatPortraits??=[];
        const card=store[slot]??={ctx:canvas(384,160)};
        if(card.actor!==actor){card.actor=actor;card.pose=null;}
        expression(card,pose);
        return card.ctx.canvas;
    }
    function face(stage,actor,slot){
        const store=stage.performerFaces??=[];
        const gl=stage.gl;
        let card=store[slot];
        if(!card||card.generation!==stage.contextGeneration){
            card=store[slot]={gl,texture:create(gl),ctx:canvas(768,320),generation:stage.contextGeneration};
        }
        if(card.actor!==actor){card.actor=actor;card.pose=null;}
        expression(card,{});
        return card;
    }
    // Jacquard and embroidered piping. One immutable print per costume
    // family, with the actual colour applied by the stage palette.
    function fabric(stage,id){
        const store=stage.performerFabric??=new Map();
        const gl=stage.gl;
        let entry=store.get(id);
        if(entry?.generation===stage.contextGeneration)return entry.texture;
        const g=canvas(384,192);
        g.fillStyle='#eeeef8';g.fillRect(0,0,384,192);
        for(let j=0;j<6;j++)for(let i=0;i<16;i++){
            g.save();
            g.translate(i*24+(j%2?0:12),j*27+16);
            if(id==='solea'){
                oval(g,0,0,5,5,'#fff7db');
                for(let k=0;k<8;k++){g.rotate(Math.PI/4);oval(g,0,8,1,2.4,'#c7abc3');}
            }else if(id==='onde'){
                path(g,'M-12 0 Q-6 -9 0 0 T12 0 M-12 4 Q-6 -5 0 4 T12 4',null,'#9bafd2',2);
            }else{
                for(let k=0;k<5;k++){g.rotate(Math.PI*.4);oval(g,0,5,2.6,4.7,'#d19fa9');}
                oval(g,0,0,2,2,'#fff4c2');
            }
            g.restore();
        }
        for(const y of [6,166,183]){
            g.fillStyle='#b295ac';g.fillRect(0,y,384,3);
            g.fillStyle='#fff9cb';g.fillRect(0,y-3,384,2);
        }
        entry={texture:create(gl),ctx:g,generation:stage.contextGeneration};
        update(gl,entry);
        store.set(id,entry);
        return entry.texture;
    }
    root.PulsePerformerArt={face,expression,fabric,portrait2D};
})(globalThis);
