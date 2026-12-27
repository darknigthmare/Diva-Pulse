/* A read-only overhead projection shares its cursor with the full VMD
 * inspector. Only the explicit correction buttons add a history entry. */
(function(root){
    'use strict';
    const T=root.PulseMotionRoute,E=root.PulseMotionEdit;
    const $=id=>document.getElementById(id);
    const number=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:4});
    const fmt=n=>number.format(Math.abs(n)<.00005?0:n);
    const markup=`
        <details id="mdTravel">
          <summary>Trajectoire et boucle de danse</summary>
          <div class="md-route-grid">
            <section>
              <label>Point suivi<select id="mdRouteAnchor"></select></label>
              <div id="mdRouteMeasure" hidden>
                <div class="md-route-legend"><span>Brouillon</span><span id="mdRouteRef" hidden>Repère</span></div>
                <svg id="mdRouteMap" viewBox="0 0 540 240" aria-hidden="true">
                  <path id="mdRouteGrid"/><path id="mdRouteAxes"/>
                  <path id="mdRouteOther"/><path id="mdRoutePath"/>
                  <circle id="mdRouteStart" r="7"/><rect id="mdRouteEnd" width="10" height="10"/>
                  <circle id="mdRouteDot" r="6"/>
                </svg>
                <div class="md-route-legend"><span>+X →　+Z ↓</span><span id="mdRouteScale"></span></div>
                <input type="range" min="0" step="1" id="mdRouteSeek" aria-label="Image de la trajectoire">
                <div id="mdRouteAt"></div>
                <div id="mdRouteTotal"></div>
                <button id="mdRouteShow">Voir la pose</button>
              </div>
            </section>
            <section>
              <strong>Déplacement du modèle</strong>
              <p>Les distances partent de la première image, en unités MMD. La position sur scène et la caméra restent indépendantes.</p>
              <div class="buttons"><button id="mdRouteExport">Exporter le tracé</button>
                <button id="mdRoutePick">Comparer un tracé…</button>
                <input hidden type="file" id="mdRouteFile" accept=".json,application/json" aria-label="Fichier de trajectoire">
              </div>
              <div id="mdRouteMatch" hidden>
                <p id="mdRouteInfo"></p>
                <div class="buttons"><button id="mdRouteApply">Appliquer le tracé</button>
                  <button id="mdRouteClear">Retirer le repère</button></div>
              </div>
              <div class="buttons"><button id="mdStill">Danser sur place</button><button id="mdLoop">Refermer le tracé</button></div>
              <p>« Sur place » maintient le point suivi. « Refermer » répartit l’écart final sur toute la danse. Vérifie les appuis après la correction.</p>
            </section>
          </div>
          <div id="mdRouteWarning" class="path-alert" role="status"></div>
          <div id="mdRouteMessage" role="status"></div>
          <div class="md-row">
            <label>Raccord final (images)<input type="number" id="mdSeamFrames" step="1" value="8" min="2" max="60"></label>
            <button id="mdSeam">Raccorder les poses</button>
            <button id="mdLoopAll" class="primary">Boucler le tracé et les poses</button>
          </div>
          <p>Le raccord rapproche les os et le visage de la pose de départ. Le tracé se ferme d’abord en mode complet. Les commutateurs IK et la visibilité restent inchangés.</p>
        </details>`;
    function projection(routes){
        let x0=0,x1=0,z0=0,z1=0;
        for(const r of routes)for(const [x,z] of r.points){
            x0=Math.min(x,x0);x1=Math.max(x,x1);
            z0=Math.min(z,z0);z1=Math.max(z,z1);
        }
        const scale=Math.min(490/(x1-x0),194/(z1-z0),500);
        const point=([x,z])=>[270+(x-(x1+x0)/2)*scale,120+(z-(z1+z0)/2)*scale];
        const line=({points,frames})=>{
            const every=Math.max(1,Math.ceil(frames/1200)),path=[];
            for(let i=0;i<frames;i+=every)path.push(point(points[i]).map(c=>c.toFixed(2)).join(' '));
            path.push(point(points[frames]).map(c=>c.toFixed(2)).join(' '));
            return 'M'+path.join('L');
        };
        // Choose a readable decimal grid with the same scale on both axes.
        const base=10**Math.floor(Math.log10(42/scale));
        const spacing=base*[1,2,5,10].find(v=>v*base*scale>=41.99);
        const [x,z]=point([0,0]),step=spacing*scale;
        let grid='';
        for(let i=x%step;i<=540;i+=step)grid+='M'+i+' 0V240';
        for(let i=z%step;i<=240;i+=step)grid+='M0 '+i+'H540';
        return {point,line,grid,spacing,axes:'M'+x+' 0V240M0 '+z+'H540'};
    }
    function mount({read,bind,choose,sampler,refresh,seek,protect}){
        let session,active,reference,transform,caption,revision=0;
        const panel=$('mdTravel');
        const anchor=()=>$('mdRouteAnchor').value;
        const status=(text,error=false)=>{
            $('mdRouteMessage').textContent=text;
            $('mdRouteMessage').classList.toggle('path-alert',error);
        };
        const position=(id,[x,y])=>{
            const dot=$(id);
            dot.setAttribute('cx',x);dot.setAttribute('cy',y);
        };
        function cursor(frame){
            if(!panel.open||!active||!transform)return;
            const i=Math.min(active.frames,frame),p=active.points[i];
            const desc='Image '+i+' / '+active.frames+' · X '+fmt(p[0])+' · Z '+fmt(p[1]);
            $('mdRouteAt').textContent=desc+(frame!==i?' · fin de la danse':'');
            $('mdRouteSeek').value=i;
            $('mdRouteSeek').setAttribute('aria-valuetext',desc);
            position('mdRouteDot',transform.point(p));
        }
        const summary=r=>{
            const {distance,gap}=T.summary(r);
            return 'Parcours '+fmt(distance)+' · écart final '+fmt(gap);
        };
        function plot(){
            const compare=reference&&reference.frames===active.frames&&reference.anchor===active.anchor;
            transform=projection(compare?[active,reference]:[active]);
            const {point,line,grid,axes,spacing}=transform;
            $('mdRouteGrid').setAttribute('d',grid);
            $('mdRouteAxes').setAttribute('d',axes);
            $('mdRouteScale').textContent='1 carreau = '+fmt(spacing);
            $('mdRouteOther').setAttribute('d',compare?line(reference):'');
            $('mdRoutePath').setAttribute('d',line(active));
            position('mdRouteStart',point([0,0]));
            const [x,z]=point(active.points.at(-1));
            $('mdRouteEnd').setAttribute('x',x-5);$('mdRouteEnd').setAttribute('y',z-5);
            $('mdRouteSeek').max=active.frames;
            $('mdRouteTotal').textContent=summary(active);
            $('mdRouteRef').hidden=!compare;
            $('mdRouteMatch').hidden=!reference;
            $('mdRouteApply').disabled=!compare;
            $('mdRouteInfo').textContent=!reference?'':compare?caption+' · '+summary(reference):
                'Repère incompatible · vérifie la durée et le point suivi.';
            cursor(read().frame);
        }
        function sync(){
            const data=read();
            if(!data.session)return;
            revision++;
            if(session!==data.session){
                session=data.session;reference=null;
                choose($('mdRouteAnchor'),T.anchors(data.model).map(b=>[b.name,b.name]));
            }
            active=null;transform=null;
            if(!panel.open)return;
            let warn='';
            try{
                active=T.measure(session.current,data.model,sampler,anchor());
                const gap=T.switchGap(session.current);
                if(gap.visibility||gap.altered.length)
                    warn='Boucle complète indisponible. Harmonise '+[gap.visibility?'la visibilité':'',gap.altered.length?'les IK ('+gap.altered.join(', ')+')':''].filter(Boolean).join(' et ')+' au début et à la fin.';
                plot();
            }catch(e){active=null;warn=e.message;}
            $('mdRouteWarning').textContent=warn;
            status('');
            $('mdRouteMeasure').hidden=!active;
            $('mdLoopAll').disabled=!!warn;
            if(!active)$('mdRouteMatch').hidden=true;
            for(const id of ['mdRouteExport','mdRoutePick','mdStill','mdLoop'])$(id).disabled=!active;
        }
        function guarded(id,fn,event){
            bind(id,async()=>{
                try{await fn();}catch(e){if(panel.isConnected)status(e.message,true);}
            },event);
        }
        function edit(mode,seam){
            const {model}=read(),start=session.current,prior=active;
            let result=start;
            if(mode)result=E.rootMotion(result,mode,sampler,model,{anchor:anchor(),route:reference});
            if(seam)result=E.closePose(result,$('mdSeamFrames').valueAsNumber,sampler);
            if(result===start){status('Le point suivi est déjà à la position demandée.');return;}
            session.apply(result);
            if(prior&&!reference){reference=prior;caption='Avant correction';}
            refresh('Brouillon modifié. Vérifie la boucle ou annule la correction.');
        }
        panel.ontoggle=sync;
        guarded('mdRouteAnchor',()=>{reference=null;sync();},'onchange');
        guarded('mdRouteSeek',()=>seek($('mdRouteSeek').valueAsNumber),'oninput');
        guarded('mdRouteShow',()=>$('mdStage').scrollIntoView({block:'center'}));
        guarded('mdStill',()=>edit('stationary',false));
        guarded('mdLoop',()=>edit('loop',false));
        guarded('mdLoopAll',()=>edit('loop',true));
        guarded('mdSeam',()=>edit(null,true));
        guarded('mdRouteApply',()=>edit('restore',false));
        guarded('mdRouteClear',()=>{reference=null;sync();});
        guarded('mdRouteExport',()=>{
            root.PulseServices.download(JSON.stringify(active),'Diva-Pulse.pulsetrajectory.json');
            status('Tracé exporté · '+active.anchor+' · '+(active.frames+1)+' positions.');
        });
        guarded('mdRoutePick',()=>$('mdRouteFile').click());
        guarded('mdRouteFile',async()=>{
            const input=$('mdRouteFile'),file=input.files[0],ticket=++revision;
            if(!file)return;
            input.value='';
            if(file.size>12*1024*1024)throw Error('Le tracé dépasse 12 Mio.');
            const text=await file.text();
            if(revision!==ticket)return;
            protect();
            let route;
            try{route=T.validate(JSON.parse(text));}
            catch{throw Error('Tracé invalide. Choisis un fichier .pulsetrajectory.json exporté ici.');}
            if(route.frames!==active.frames||route.anchor!==active.anchor)
                throw Error('Ce tracé attend '+route.anchor+' et une fin à l’image '+route.frames+'.');
            reference=route;caption='Tracé importé';
            plot();status('Comparaison prête. Le brouillon reste intact jusqu’à « Appliquer le tracé ».');
        },'onchange');
        $('mdRouteMap').onclick=e=>{
            const matrix=e.currentTarget.getScreenCTM();
            if(!active||!matrix)return;
            const hit=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
            let best=Infinity,at=0;
            for(const [i,p] of active.points.entries()){
                const [x,z]=transform.point(p),d=(hit.x-x)**2+(hit.y-z)**2;
                if(d<best){best=d;at=i;}
            }
            seek(at);
        };
        return {cursor,sync};
    }
    root.PulseRoutePanel={markup,mount};
})(globalThis);
