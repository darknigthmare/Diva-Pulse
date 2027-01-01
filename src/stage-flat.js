/* ART-01. The six local performers remain selectable when creating a WebGL
 * context fails. Project the same arm rotations onto a light Canvas stage. */
(function(root){
    'use strict';
    const ink='#0b112d',cream='#fff0d4',gold='#ffd77b';
    function line(g,color,w,...points){
        g.strokeStyle=color;g.lineWidth=w;g.beginPath();g.moveTo(points[0],points[1]);
        for(let i=2;i<points.length;i+=2)g.lineTo(points[i],points[i+1]);
        g.stroke();
    }
    function oval(g,color,x,y,w,h=w,angle=0){
        g.beginPath();g.ellipse(x,y,w,h,angle,0,Math.PI*2);
        g.fillStyle=color;g.fill();
    }
    function rect(g,color,x,y,w,h,r=2){
        g.beginPath();
        if(g.roundRect)g.roundRect(x,y,w,h,r);else g.rect(x,y,w,h);
        g.fillStyle=color;g.fill();
    }
    function poly(g,color,...p){
        g.fillStyle=color;g.beginPath();g.moveTo(p[0],p[1]);
        for(let i=2;i<p.length;i+=2)g.lineTo(p[i],p[i+1]);
        g.closePath();g.fill();
    }
    function diamond(g,color,x,y,r){
        poly(g,color,x,y-r,x+r,y,x,y+r,x-r,y);
    }
    function singer(g,a,owner,slot,expression,edge){
        const {id,hair,streak}=a;
        const sun=id==='solea',bloom=id==='corail';
        if(sun){
            oval(g,hair,13,-37,24,18);
            for(let i=0;i<6;i++)oval(g,i%3===0?streak:hair,13+17*Math.cos(i),-37+11*Math.sin(i),8);
        }
        oval(g,hair,0,bloom?2:-5,28,bloom?31:26);
        for(const s of [-1,1]){
            oval(g,a.skin,23*s,0,4.4,6);
            oval(g,ink,25*s,0,3.8,5.5);
            oval(g,edge,26*s,0,2.4,3);
            if(sun){
                g.lineWidth=1.2;g.strokeStyle=gold;
                g.beginPath();g.ellipse(26*s,12,5,8,0,0,Math.PI*2);g.stroke();
            }else line(g,gold,1,25*s,3,25*s,15);
            diamond(g,sun?cream:edge,25*s,sun?20:15,2.8);
        }
        // Match the variable-width UV mapping on the 3D head. Repaint
        // only after the expression, gaze or assigned actor has changed.
        g.save();
        oval(g,a.skin,0,0,23,26);
        g.clip();
        const paint=root.PulsePerformerArt.portrait2D(owner,a,slot,expression);
        g.drawImage(paint,126,21,132,142,-25,-26,50,53);
        g.restore();
        if(sun){
            for(let i=0;i<5;i++){
                const v=.39+.266*i,x=-29*Math.sin(v),y=-14-21*Math.cos(v);
                line(g,gold,2.9,-12,-12,x,y);
                oval(g,edge,x,y,2.8);
            }
            for(let i=0;i<4;i++)oval(g,i===2?streak:hair,-13+i*11,-17,8,13,.42);
            oval(g,hair,21,-4,4,9,-.3);
        }else if(bloom){
            for(const s of [-1,1])oval(g,hair,23*s,4,5,25,-.086*s);
            for(let i=-2;i<=2;i++)oval(g,hair,7*i,-19+Math.abs(i),5,9,.24);
            for(let i=0;i<5;i++)oval(g,i%2?edge:cream,21+6*Math.sin(i*1.257),-17+6*Math.cos(i*1.257),3.1,4.6,-i*1.257);
            oval(g,gold,21,-17,3.4);
        }else{
            for(let i=0;i<5;i++)oval(g,i===1?streak:hair,-17+7*i,-10-3*i,7,17,.75);
            for(let i=0;i<2;i++)line(g,i?cream:edge,1.9,17,-12+4*i,25,-14+4*i);
        }
        line(g,ink,1.4,-25,0,-23,10,-10,13);
        oval(g,ink,-9,13,3.3,1.9);
        oval(g,edge,-8,13,.75);
    }
    function panel(g,a,pose,trim,enamel){
        const {blink=0,gaze=0,vertical=0,open=0}=pose;
        rect(g,enamel,-34,-26,68,51,17);
        rect(g,cream,-30,-22,60,44,15);
        rect(g,ink,-28,-20,56,40,13);
        for(const s of [-1,1]){
            oval(g,ink,33*s,0,6,12);
            rect(g,trim,35*s-2,-9,4,17);
            const aperture=Math.max(1,(1-blink)*6);
            oval(g,a.light,11*s+gaze*2,-2-vertical*1.4,3,aperture);
            oval(g,trim,s*18,6,3,1.3);
            if(a.id==='prisme'){
                line(g,cream,8,25*s,-20,33*s,-43);
                line(g,trim,3,28*s,-25,33*s,-39);
            }
            if(a.id==='silex'){
                line(g,trim,1,35*s,7,35*s,21);
                diamond(g,a.light,35*s,23,4);
            }
        }
        for(const i of [-1,0,1]){
            const h=2+open*(i?5:9);
            rect(g,trim,3.8*i-1,10-h/2,2,h);
        }
        if(a.id==='ambra'){
            rect(g,enamel,-36,-35,72,13,6);
            rect(g,ink,-32,-25,64,8,4);
            line(g,trim,3,-30,-24,30,-24);
            diamond(g,cream,0,-30,5);
        }else if(a.id==='silex'){
            g.beginPath();g.ellipse(0,-36,27,6,-.16,0,Math.PI*2);
            g.strokeStyle=trim;g.lineWidth=3;g.stroke();
        }
    }
    function draw(g,app,slot,actor,{phase,time,still,show,swing,bounce}){
        if(actor?.authorModel){
            g.save();rect(g,'#172337',-62,-177,124,80,8);
            g.fillStyle=actor.accent;g.font='600 11px sans-serif';g.textAlign='center';
            g.fillText(actor.name.slice(0,20),0,-145);
            g.fillStyle='#c2cede';g.font='9px sans-serif';g.fillText('Modèle 3D requis',0,-122);g.restore();
            return true;
        }
        if(!actor?.coat&&!actor?.case)return false;
        const robot=!!actor.case,scene=app.song.scene,costume=scene.costumes?.[slot]||scene.costume;
        const {main,dark,edge}=robot?root.PulseEnsemble.palette(actor,costume):
            root.PulsePerformers.palette(actor,costume);
        const skirt=actor.id==='corail'||actor.id==='silex';
        const sun=actor.id==='solea',coat=actor.id==='corail'?cream:main;
        const clip=show&&!scene.autoShow?.overrides?.choreography?show.dances[slot]:null;
        const style=still?'pose':clip?.style||scene.dance||'idol';
        const pose=root.PulsePerformers.expression(app.stage,time,slot,show?.form?.lead??0,show,still);
        const joints=root.PulseDanceRoutine.vocalist(phase+(clip?.phase||0),style,clip?.energy??1,scene.cast?.length>1);
        const S=root.PulseSkeleton;
        const limbs=joints.map(([q,b],j)=>{
            const s=j?1:-1;
            const [dx,dy]=S.rotate(q,[0,-33,0]),[ex,ey]=S.rotate(S.multiply(q,b),[0,-33,0]);
            const x=s*25+dx,y=-160-dy;
            return {s,x,y,px:x+ex,py:y-ey};
        });
        if(actor.id==='ambra'||actor.id==='onde'){
            poly(g,robot?'#df444b':main,-15,-166,-35,-172,-52-19*swing,-106,-33-22*swing,-114);
        }
        for(const {s,x,y} of limbs){
            const knee=s*12+swing*13,foot=17*s;
            // Keep the sole planted as the torso bobs on the beat.
            line(g,sun?cream:dark,18,11*s,-100,knee,-53,foot,-9-bounce);
            line(g,sun||skirt?cream:main,19,knee,-43,foot,-12-bounce);
            line(g,edge,4,knee-7,-44,knee+7,-44);
            rect(g,dark,foot-10,-13-bounce,21,14,5);
            rect(g,edge,foot-10,-5-bounce,21,5);
            line(g,robot?dark:actor.skin,11,25*s,-160,x,y);
            line(g,main,robot?18:20,25*s,-160,25*s+.57*(x-25*s),-160+.57*(y+160));
            oval(g,edge,25*s+.62*(x-25*s),-160+.62*(y+160),4);
        }
        rect(g,sun?cream:dark,-22,-114,44,22,7);
        poly(g,coat,-23,-169,23,-169,18,-116,-18,-116);
        for(const s of [-1,1]){
            poly(g,sun||robot?cream:actor.id==='corail'?main:dark,s*17,-168,s*6,-168,0,-150,s*18,-159);
            if(!robot)line(g,edge,1.5,s*13,-146,s*12,-117);
        }
        if(skirt){
            poly(g,main,-19,-116,19,-116,34,-74,-34,-74);
            for(let i=-2;i<=2;i++)line(g,edge,2,i*7,-111,i*12,-78);
            line(g,edge,3,-32,-77,32,-77);
        }
        line(g,dark,7,-19,-114,19,-114);
        line(g,edge,2,-20,-114,20,-114);
        diamond(g,gold,0,-114,4);
        diamond(g,ink,0,-151,9);
        diamond(g,edge,0,-151,5.7);
        line(g,edge,2,0,-142,0,-120);
        rect(g,actor.id==='ambra'?'#d83343':edge,-15,-181,30,13,5);
        g.save();g.translate(0,-201);g.rotate(swing*.19);
        if(robot)panel(g,actor,pose,edge,main);
        else singer(g,actor,app.stage,slot,pose,edge);
        g.restore();
        for(const {x,y,px,py} of limbs){
            const glove=robot||actor.id==='onde'||costume==='noir';
            line(g,glove?dark:actor.skin,robot?14:11,x,y,px,py);
            oval(g,edge,px*.77+x*.23,py*.77+y*.23,robot?8.3:6.7);
            oval(g,robot?cream:glove?dark:actor.skin,px,py,robot?8.7:6.8);
        }
        return true;
    }
    function worldBackdrop(g,w,h,center,base,width,scene,a,b,phase,lights){
        const shades={foundry:'#293338',cathedral:'#302440',abyss:'#103d4e',greenhouse:'#294439'};
        if(!Object.hasOwn(shades,scene))return false;
        const wash=g.createLinearGradient(0,0,0,h);
        wash.addColorStop(0,'#070d19');wash.addColorStop(.7,shades[scene]);wash.addColorStop(1,'#0c1822');
        g.fillStyle=wash;g.fillRect(0,0,w,h);
        const horizon=base-h*.14;
        rect(g,scene==='abyss'?'#12333d':scene==='greenhouse'?'#25362d':'#1c2430',0,horizon,w,h-horizon,0);
        g.save();g.translate(center,base);g.scale(w/12,h/7.2);
        g.lineCap='round';g.lineJoin='round';
        if(scene==='foundry'){
            for(const side of [-1,1]){
                const x=side*4.25,metal=g.createLinearGradient(x-.65,0,x+.65,0);
                metal.addColorStop(0,'#263843');metal.addColorStop(.4,'#71858c');metal.addColorStop(1,'#1b2c37');
                rect(g,metal,x-.64,-4.5,1.28,4.05,.27);
                oval(g,'#819398',x,-4.45,.64,.16);
                oval(g,'#394e56',x,-.48,.64,.16);
                for(const y of [-4.25,-3.3,-1.55,-.7]){
                    line(g,a+'aa',.045,x-.63,y,x+.63,y);
                    oval(g,'#b3c1b6',x-.49,y,.035);
                }
                rect(g,'#46525b',side>0?3.2:-5.15,-.88,1.95,.18,.025);
                for(let i=0;i<4;i++)line(g,a+'b0',.045,side*(3.25+i*.45),-.95,side*(3.5+i*.45),-.95);
                line(g,'#9baca8',.07,side*5.1,-.9,side*5.1,-1.9,side*3.1,-1.9);
            }
            rect(g,'#4e5e67',-3.65,-2.8,7.3,.19,.035);
            line(g,'#a4b9b4',.07,-3.65,-3.65,3.65,-3.65);
            for(let x=-3.6;x<=3.6;x+=.6)line(g,'#7c9496',.055,x,-3.65,x,-2.75);
            for(const y of [-4.6,-5.04]){
                line(g,'#829a9c',.16,-4.2,y,4.2,y);
                for(let x=-3;x<=3;x+=1.2){
                    g.beginPath();g.ellipse(x,y,.15,.15,0,0,Math.PI*2);g.strokeStyle=a;g.lineWidth=.035;g.stroke();
                }
            }
        }else if(scene==='cathedral'){
            for(let depth=2;depth>=0;depth--){
                const radius=4.8-depth*.68,spring=-3.0-depth*.13,peak=-6+depth*.35;
                for(const side of [-1,1]){
                    rect(g,depth%2?'#8b839c':'#b0a7b9',side*radius-.14,spring,.28,-spring,.04);
                    rect(g,'#c7bac7',side*radius-.24,-.14,.48,.2,.04);
                    for(const offset of [-.08,.08])line(g,'#d7c8cf',.025,side*radius+offset,spring,side*radius+offset,-.13);
                }
                g.beginPath();g.moveTo(-radius,spring);
                g.quadraticCurveTo(-radius,peak+.65,0,peak);
                g.quadraticCurveTo(radius,peak+.65,radius,spring);
                g.strokeStyle=depth%2?b+'a0':'#bcb0c8';g.lineWidth=depth===0?.19:.12;g.stroke();
            }
            const cy=-4.05,radius=1.28,colours=[a,b,'#f1bd76','#8bb7cf'];
            for(let i=0;i<16;i++){
                const angle=i*Math.PI/8,x=Math.cos(angle),y=Math.sin(angle);
                g.beginPath();g.moveTo(0,cy);
                g.quadraticCurveTo(x*radius-y*.28,cy+y*radius+x*.28,x*radius,cy+y*radius);
                g.quadraticCurveTo(x*radius+y*.28,cy+y*radius-x*.28,0,cy);
                g.fillStyle=colours[i%4]+(lights?'cf':'75');g.fill();
            }
            for(const radius of [1.32,.55]){
                g.beginPath();g.ellipse(0,cy,radius,radius,0,0,Math.PI*2);
                g.strokeStyle='#d5c49e';g.lineWidth=.045;g.stroke();
            }
            for(const side of [-1,1])for(let i=0;i<3;i++){
                const x=side*(2.25+i*.48);
                poly(g,(i%2?a:b)+'90',x-.14,-2.4,x-.14,-3.65,x,-4.05,x+.14,-3.65,x+.14,-2.4);
            }
        }else if(scene==='abyss'){
            for(const side of [-1,1])for(let cluster=0;cluster<3;cluster++){
                const x=side*(3.2+cluster*.82),y=-.16-cluster*.42;
                oval(g,cluster%2?'#295964':'#214552',x,y,1.0,.38);
                for(let branch=0;branch<4;branch++){
                    const bx=x+(branch-1.5)*.24,tip=y-1.15-(branch%3)*.51;
                    g.beginPath();g.moveTo(bx,y);g.bezierCurveTo(bx-side*.36,tip+.8,bx+side*.4,tip+.52,bx+side*.18,tip);
                    g.strokeStyle=branch%2?b+'a0':a+'a0';g.lineWidth=.09;g.stroke();
                    g.beginPath();g.moveTo(bx,y-.45);g.quadraticCurveTo(bx-side*.4,tip+.6,bx-side*.55,tip+.4);g.stroke();
                    oval(g,branch%2?a:b,bx+side*.18,tip,.20,.085);
                }
                for(let leaf=0;leaf<3;leaf++){
                    g.beginPath();g.moveTo(x,y);g.bezierCurveTo(x-side*.8,y-.5,x-side*.1,y-1.3,x+side*(leaf-.6)*.25,y-1.8);
                    g.bezierCurveTo(x+side*.8,y-1.2,x+side*.6,y-.4,x,y);g.fillStyle=(leaf%2?a:b)+'49';g.fill();
                }
            }
            for(let i=0;i<9;i++){
                const x=(i-4)*.68,y=-3.55-(i%3)*.35;
                g.beginPath();g.moveTo(x,-1.0);g.bezierCurveTo(x-.23,-2.1,x+.24,y+.5,x,y);
                g.strokeStyle='#3c7885';g.lineWidth=.055;g.stroke();
                oval(g,(i%2?a:b)+(lights?'dc':'70'),x,y,.27,.09);
            }
            if(lights)for(let i=0;i<22;i++)oval(g,(i%2?a:b)+'77',Math.sin(i*15.3)*5.5,
                -2.0+Math.cos(i*9.7)*2.1,.022+.012*Math.sin(phase*.2+i)**2);
        }else{
            for(let depth=2;depth>=0;depth--){
                const radius=5.1-depth*.65,spring=-3.35,peak=-6.1+depth*.45;
                g.beginPath();g.moveTo(-radius,0);g.lineTo(-radius,spring);
                g.bezierCurveTo(-radius,peak,radius,peak,radius,spring);g.lineTo(radius,0);
                if(depth===2){g.fillStyle=b+'12';g.fill();}
                g.strokeStyle=depth%2?'#a1bfaa':'#c3d6bc';g.lineWidth=depth===0?.12:.075;g.stroke();
            }
            for(let i=-2;i<=2;i++)line(g,'#8baa98',.04,i*2.35,-3.75-Math.cos(i*.5)*1.45,i*1.6,-3.75-Math.cos(i*.5)*.82);
            for(const side of [-1,1])for(let terrace=0;terrace<2;terrace++){
                const x=side*(3.65+terrace*.6),y=-.2-terrace*.8;
                oval(g,'#8b9b7a',x,y,.94,.33);
                oval(g,'#aeb99b',x,y-.12,1.02,.29);
                oval(g,'#506c4e',x,y-.16,.86,.22);
                for(let i=0;i<5;i++){
                    const dx=(i-2)*.24,tip=y-1.2-(i%3)*.32;
                    g.beginPath();g.moveTo(x,y-.2);g.quadraticCurveTo(x+dx-.48,tip+.4,x+dx,tip);
                    g.quadraticCurveTo(x+dx+.45,tip+.25,x,y-.2);g.fillStyle=i%2?a+'b0':'#589e80';g.fill();
                    line(g,b+'55',.018,x,y-.2,x+dx,tip+.1);
                }
            }
            for(const side of [-1,1]){
                const x=side*2.6;line(g,'#b5c3a9',.025,x,-5.4,x,-4.3);
                poly(g,'#b5a180',x-.28,-4.3,x+.28,-4.3,x+.18,-4.0,x-.18,-4.0);
                for(let i=0;i<3;i++){
                    g.beginPath();g.moveTo(x+(i-1)*.12,-4.0);
                    g.bezierCurveTo(x-.32,-3.6,x+.3,-3.2,x+(i-1)*.15,-2.8);
                    g.strokeStyle='#78ad87';g.lineWidth=.025;g.stroke();
                    oval(g,a+'aa',x+(i-1)*.15,-3.1,.07,.17,.4*i);
                }
            }
        }
        g.restore();
        for(let i=0;i<2;i++){
            g.beginPath();g.ellipse(center,base+h*.016,width*(.82+i*.16),h*(.06+i*.022),0,0,Math.PI*2);
            if(!i){g.fillStyle=scene==='abyss'?'#1e515b':scene==='greenhouse'?'#3b5744':'#293441';g.fill();}
            g.strokeStyle=(i?b:a)+(lights?'aa':'65');g.lineWidth=i?1:2.4;g.stroke();
        }
        return true;
    }
    function backdrop(g,w,h,app,scene,phase){
        const narrow=root.innerWidth<=800;
        const wardrobe=app.view==='wardrobe',menu=wardrobe||app.view==='library';
        const center=w*(!menu||narrow?.5:wardrobe?.61:.66);
        const base=h*(menu&&narrow?.736:.78);
        const song=app.song.scene,venue=root.PulseHouse.normalize(song.venue);
        const palette=root.PulseHouse.LOOKS[venue.look];
        const local=root.PulseStage.STAGES.find(x=>x.id===scene)||root.PulseStage.STAGES[0];
        const a=palette.a||local.a,b=palette.b||local.b;
        const lights=song.lights!==false;
        const cast=song.cast||[];
        const span=cast.length===1?.37:.43;
        const width=w*span;
        const scale=Math.min(base/311,w/(cast.length===1?238:narrow?396:492));
        const spacing=Math.max(.6,Math.min(1.7,song.spacing||1));
        const spread=Math.min(width*.66,134*scale*spacing);
        const beat=.5+.5*Math.cos(phase*Math.PI*2);
        if(worldBackdrop(g,w,h,center,base,width,scene,a,b,phase,lights))return {center,base,scale,spread};
        const wash=g.createLinearGradient(0,0,0,h);
        wash.addColorStop(0,'#060d1c');
        wash.addColorStop(.59,scene==='sakura'?'#39213b':scene==='rooftop'?'#292444':'#132339');
        wash.addColorStop(1,'#0b1124');
        g.fillStyle=wash;g.fillRect(0,0,w,h);
        if(scene==='arena'||scene==='orbital'){
            // Circular truss behind the performers, interrupted at the light bar.
            g.save();
            g.translate(center,base-h*.31);
            const radius=Math.min(.32*h,width*.71);
            for(let i=0;i<3;i++){
                g.strokeStyle=i===0?a+'b8':b+'51';
                g.lineWidth=i===0?2.8:1.6;
                g.beginPath();
                g.ellipse(0,0,radius+i*14,(radius+i*14)*(scene==='orbital'?.46:1),
                    scene==='orbital'?-.49:0,Math.PI*.67,Math.PI*2.33);
                g.stroke();
            }
            g.restore();
        }else{
            oval(g,scene==='sakura'?'#ffe9c9':'#e6ecff',center+width*.57,h*.22,Math.min(w,h)*.068);
        }
        for(let i=-17;i<=17;i++){
            const wide=scene==='rooftop',gap=w/(wide?25:31),x=center+gap*i;
            const size=h*(wide?.08+.21*Math.abs(Math.sin(i*54+venue.seed)):
                .02+.09*Math.sin(i*2.4+phase*.56)**2);
            rect(g,(i%3?a:b)+(wide?'38':'5e'),x-gap*.32,base-h*.186-size,gap*.64,size,1);
            if(wide)line(g,b+'90',1.8,x-gap*.24,base-h*.177-size,x+gap*.24,base-h*.177-size);
        }
        if(lights){
            for(let i=-2;i<=2;i++){
                const dx=center+width*.49*i;
                const end=dx+Math.sin(phase*.21+i)*width*.36;
                const color=i%2?a:b;
                const spot=g.createLinearGradient(0,0,0,base);
                spot.addColorStop(0,color+'59');spot.addColorStop(1,color+'00');
                poly(g,spot,dx-3,0,dx+3,0,end+width*.26,base,end-width*.26,base);
            }
        }
        const horizon=base-h*.18;
        rect(g,'#0b172a',0,horizon,w,h-horizon,0);
        for(let i=0;i<18;i++)line(g,a+'25',1,center,horizon,(i/17)*w,h);
        for(let i=0;i<9;i++){
            const y=horizon+(h-horizon)*i*i/64;
            line(g,b+'24',1,0,y,w,y);
        }
        for(let i=0;i<3;i++){
            g.beginPath();g.ellipse(center,base+h*.016,width*(.82+i*.11),h*(.06+i*.016),0,0,Math.PI*2);
            if(i===0){g.fillStyle='#18273b';g.fill()}
            g.strokeStyle=i===0?a:b;g.lineWidth=i?1:2.4;
            g.globalAlpha=(i?.23:.67)+beat*.1;g.stroke();g.globalAlpha=1;
        }
        if(scene==='sakura'){
            for(let i=0;i<35;i++){
                const x=w*(.5+.49*Math.sin(i*38+phase*.024));
                const y=h*(.5+.37*Math.cos(i*13+phase*.061));
                oval(g,i%2?'#f572989e':'#ffbcca85',x,y,3.8,1.9,i+phase*.099);
            }
        }
        return {center,base,scale,spread};
    }
    // Only one small portrait per performer, reused when the picker is rebuilt.
    const icons=new Map();
    function icon(actor){
        if(!actor.coat&&!actor.case)return null;
        if(!icons.has(actor.id)){
            const image=document.createElement('canvas');
            image.width=96;image.height=96;
            image.setAttribute('aria-hidden','true');
            const g=image.getContext('2d');
            if(!g)return null;
            g.translate(48,actor.case?56:62);
            const scale=actor.case?1.13:1.26;
            g.scale(scale,scale);g.lineCap='round';g.lineJoin='round';
            if(actor.case)panel(g,actor,{},actor.accent,actor.case);
            else singer(g,actor,{},0,{smile:.5},actor.accent);
            icons.set(actor.id,image);
        }
        return icons.get(actor.id);
    }
    root.PulseFlatCast={draw,backdrop,icon};
})(globalThis);
