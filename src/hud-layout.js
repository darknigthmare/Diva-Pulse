/* A layout is a permutation of three blocks on the top rail. The rails keep
 * feedback outside the note field and never change the input coordinates. */
(function(root){
    'use strict';
    const names={T:'Titre',C:'Combo',S:'Statistiques'};
    const sides=['left','center','right'];
    function move(order,block,to){
        const chars=[...order],i=chars.indexOf(block);
        if(i<0||!Number.isInteger(to)||to<0||to>=chars.length)return order;
        chars.splice(i,1);
        chars.splice(to,0,block);
        return chars.join('');
    }
    function apply(game,view){
        for(const letter of Object.keys(names))game.style.removeProperty('--order-'+letter);
        for(const key of ['hudVerdict','hudOrder','hudScale','hudReverse','hudCombo'])delete game.dataset[key];
        if(!view)return;
        if(view.order!=='TCS'){
            game.dataset.hudOrder=view.order;
            game.dataset.hudCombo=sides[view.order.indexOf('C')];
            for(const letter of view.order)game.style.setProperty('--order-'+letter,view.order.indexOf(letter));
        }
        if(view.verdict!=='center')game.dataset.hudVerdict=view.verdict;
        if(view.scale!=='normal')game.dataset.hudScale=view.scale;
        if(view.scoreFirst)game.dataset.hudReverse='true';
    }
    function install(app,$,save){
        const orientation=root.matchMedia('(orientation:portrait)');
        const current=()=>orientation.matches?'portrait':'landscape';
        const defaults=root.PulseQuality.hudViews;
        const read=()=>defaults(app.settings.hudViews)||defaults();
        const active=()=>app.settings.hudSkin!=='v37';
        const applyLive=()=>apply($('game'),active()?read()[current()]:null);
        const box=document.createElement('details');
        box.id='hudDesk';
        box.innerHTML=`<summary>Placer mes repères</summary>
          <div class="rail-tools">
            <label>Écran à modifier<select id="hudOrientation">
              <option value="landscape">Paysage</option><option value="portrait">Portrait</option>
            </select></label>
            <label>Texte des valeurs<select id="hudScale">
              <option value="normal">Normal</option><option value="large">Agrandir</option>
              <option value="compact">Compact</option>
            </select></label>
          </div>
          <p id="hudDragHelp">Fais glisser un bloc du haut ou sélectionne-le et déplace-le avec les flèches. La pause, les cibles et les touches gardent leur place.</p>
          <div id="hudBoard" aria-label="Aperçu de la disposition" role="group">
            <div id="hudRail" aria-describedby="hudDragHelp" role="group" aria-label="Ordre de lecture">
             <button type="button" data-block="T"><small>Titre</small>Orbite</button>
             <button type="button" data-block="C"><small>Combo</small>128</button>
             <button type="button" data-block="S"><small>Statistiques</small><span id="hudFigures">98,5 %</span></button>
             <span class="rail-pause" aria-hidden="true">Ⅱ</span>
            </div>
            <div class="rail-stage" aria-hidden="true"><i>△</i><i>○</i><i>×</i></div>
            <div id="hudLower" aria-hidden="true"><span>COOL</span><b>△ HOLD <i></i></b></div>
            <div class="rail-timeline" aria-hidden="true"><i></i></div>
          </div>
          <div id="hudMove">
           <button type="button" id="hudMoveLeft" aria-label="Déplacer le bloc vers la gauche">←</button>
           <span id="hudSelected" role="status"></span>
           <button type="button" id="hudMoveRight" aria-label="Déplacer le bloc vers la droite">→</button>
          </div>
          <div class="rail-tools">
            <label>Jugement<select id="hudVerdict"><option value="left">Gauche</option>
              <option value="center">Centre</option><option value="right">Droite</option>
            </select></label>
            <label>Ordre des valeurs<select id="hudScoreOrder">
              <option value="accuracy">Précision puis score</option><option value="score">Score puis précision</option>
            </select></label>
          </div>
          <p>Les maintiens se placent du côté libre. Si l’écran est très court ou étroit, le jeu empile ou décale certains repères pour les protéger.</p>
          <div class="buttons">
           <button type="button" id="hudSave" class="primary">Appliquer</button>
           <button type="button" id="hudCopy">Copier vers l’autre format</button>
           <button type="button" id="hudUndo">Annuler les modifications</button>
          </div>
          <p id="hudLayoutStatus" role="status"></p>`;
        $('hudReset').before(box);
        const rail=$('hudRail'),blocks=[...rail.querySelectorAll('button')];
        let draft=read(),mode=current(),selected='C',dirty=false,drag=null;
        const value=()=>draft[mode];
        const description=()=>mode==='portrait'?'portrait':'paysage';
        const status=text=>{$('hudLayoutStatus').textContent=text};
        function preview(){
            const v=value();
            $('hudOrientation').value=mode;
            $('hudScale').value=v.scale;
            $('hudVerdict').value=v.verdict;
            $('hudScoreOrder').value=v.scoreFirst?'score':'accuracy';
            $('hudBoard').dataset.orientation=mode;
            $('hudBoard').dataset.scale=v.scale;
            $('hudFigures').textContent=v.scoreFirst?'00095120':'98,5 %';
            $('hudLower').dataset.side=v.verdict;
            for(const b of blocks){
                const k=b.dataset.block,i=v.order.indexOf(k);
                b.style.order=i;
                b.setAttribute('aria-pressed',String(k===selected));
                b.setAttribute('aria-label',names[k]+', position '+(i+1)+' sur 3');
            }
            const i=v.order.indexOf(selected);
            $('hudSelected').textContent=names[selected]+' · '+(i+1)+' / 3';
            $('hudMoveLeft').setAttribute('aria-disabled',String(i===0));
            $('hudMoveRight').setAttribute('aria-disabled',String(i===2));
            $('hudSave').setAttribute('aria-disabled',String(!dirty));
            $('hudUndo').setAttribute('aria-disabled',String(!dirty));
            $('hudCopy').textContent='Copier vers le '+(mode==='landscape'?'portrait':'paysage');
        }
        function change(patch){
            Object.assign(value(),patch);
            dirty=JSON.stringify(draft)!==JSON.stringify(read());
            preview();
            status(dirty?'Aperçu en '+description()+'. Applique pour conserver les deux formats.':'Disposition enregistrée.');
        }
        function step(d){
            const v=value(),next=move(v.order,selected,v.order.indexOf(selected)+d);
            if(next!==v.order)change({order:next});
        }
        function relative(event){
            const bounds=rail.getBoundingClientRect();
            const end=rail.lastElementChild.getBoundingClientRect().left||bounds.right;
            return Math.max(0,Math.min(2,Math.floor(3*(event.clientX-bounds.left)/Math.max(1,end-bounds.left))));
        }
        function stopDrag(ev,cancel){
            if(!drag||drag.id!==ev.pointerId)return;
            const source=drag;
            drag=null;
            if(cancel)change({order:source.order});
            if(source.button.hasPointerCapture(ev.pointerId))source.button.releasePointerCapture(ev.pointerId);
        }
        for(const b of blocks){
            const select=()=>{selected=b.dataset.block;preview()};
            b.onclick=select;
            b.onkeydown=ev=>{
                if(!['ArrowLeft','ArrowRight'].includes(ev.key))return;
                ev.preventDefault();select();step(ev.key==='ArrowRight'?1:-1);
            };
            b.onpointerdown=ev=>{
                if(drag||ev.button!==0||!ev.isPrimary)return;
                select();
                b.setPointerCapture(ev.pointerId);
                drag={id:ev.pointerId,order:value().order,button:b};
            };
            b.onpointermove=ev=>{
                if(drag?.id!==ev.pointerId)return;
                const order=move(drag.order,b.dataset.block,relative(ev));
                if(order!==value().order)change({order});
            };
            b.onpointerup=ev=>stopDrag(ev,false);
            b.onpointercancel=b.onlostpointercapture=ev=>stopDrag(ev,true);
        }
        $('hudMoveLeft').onclick=()=>step(-1);
        $('hudMoveRight').onclick=()=>step(1);
        $('hudOrientation').onchange=()=>{
            mode=$('hudOrientation').value;
            preview();status(dirty?'Aperçu en '+description()+'. Modifications en attente.':'Aperçu en '+description()+'.');
        };
        $('hudScale').onchange=()=>change({scale:$('hudScale').value});
        $('hudVerdict').onchange=()=>change({verdict:$('hudVerdict').value});
        $('hudScoreOrder').onchange=()=>change({scoreFirst:$('hudScoreOrder').value==='score'});
        $('hudCopy').onclick=()=>{
            draft[mode==='landscape'?'portrait':'landscape']={...value()};change({});
            if(dirty)status('Disposition copiée. Applique pour enregistrer les deux formats.');
        };
        function reset(){
            draft=read();dirty=false;
            preview();status('Disposition enregistrée pour cet appareil.');
        }
        $('hudUndo').onclick=()=>{if(dirty){reset();status('Retour aux deux dispositions enregistrées.')}};
        $('hudSave').onclick=async()=>{
            if(!dirty||drag)return;
            const validated=defaults(draft);
            if(!validated)return status('Vérifie les deux formats avant d’appliquer.');
            if(await save({hudViews:validated}))reset();
            else status('Échec de l’enregistrement. Aperçu conservé ici. Réessaie ou annule les modifications.');
        };
        orientation.addEventListener('change',applyLive);
        function sync(){
            box.hidden=!active();
            if(!dirty)draft=read();
            $('hudBoard').dataset.hudSkin=app.settings.hudSkin||'classic';
            preview();applyLive();
        }
        return {sync,reset};
    }
    const api={move,apply,install};
    root.PulseHudDesk=api;
    if(typeof module==='object'&&module.exports)module.exports=api;
})(globalThis);
