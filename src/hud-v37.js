/* V37 presentation from ea1c815. Use one live game, one set of controls and one
 * score. Only the arrangement of the existing readouts changes at the switch. */
(function(root){
    'use strict';
    function reference(app,$){
        const score=$('gameScore'),life=$('lifeFill'),meter=life.parentElement;
        const accuracy=$('gameAccuracy'),stats=$('gameStats'),slots=[...stats.children];
        const streak=$('combo'),label=document.createElement('small'),verdict=$('judgment');
        const panel=$('comboBox'),result=$('hitReadout'),button=$('pauseButton');
        label.textContent='COMBO';
        let active=false,number=-1,previous=null;
        function select(enabled){
            if(active===enabled)return;
            active=enabled;
            $('liveLayout').media=enabled?'not all':'all';
            $('referenceLayout').media=enabled?'all':'not all';
            button.textContent=enabled?'Ⅱ':'';
            panel.hidden=true;
            streak.replaceChildren();
            verdict.textContent='';
            verdict.style.removeProperty('opacity');
            verdict.style.removeProperty('color');
            life.style.removeProperty('background');
            result.style.visibility=enabled?'visible':'hidden';
            $('timingFeedback').hidden=true;
            if(enabled){
                stats.replaceChildren(score,meter,accuracy);
                stats.hidden=false;
                $('notesCanvas').after(verdict);
                $('countdown').after(streak);
                number=-1;previous=null;
            }else{
                slots[0].append(accuracy);
                slots[1].append(score);
                slots[2].querySelector('#lifeValue').before(meter);
                stats.replaceChildren(...slots);
                panel.prepend(streak);
                result.prepend(verdict);
                stats.hidden=!app.engine;
            }
        }
        function draw(ts){
            const e=app.engine,hit=app.lastJudgment;
            if(e){
                const total=String(e.score+e.holdBonus).padStart(8,'0');
                if(total!==score.textContent)score.textContent=total;
                const text=e.processed?(e.score/(e.processed*1000)*100).toFixed(2)+'%':'—';
                if(text!==accuracy.textContent)accuracy.textContent=text;
                if(previous!==e||meter.getAttribute('aria-valuenow')!==String(e.life)){
                    meter.setAttribute('aria-valuenow',e.life);
                    life.style.width=(e.life/255*100)+'%';
                    life.style.background=e.life<60?'#ff8ca4':'#70f0dc';
                }
            }
            if(previous!==e||number!==e?.combo){
                number=e?.combo;
                if(number>1)streak.replaceChildren(String(number),label);
                else streak.replaceChildren();
            }
            previous=e;
            if(hit&&ts-hit.when<520){
                const late=app.settings.earlyLate&&['COOL','FINE','SAFE','SAD'].includes(hit.rating)&&Math.abs(hit.error)>.005;
                const text=hit.rating+(late?(hit.error<0?' · AVANCE':' · RETARD'):'');
                if(verdict.textContent!==text)verdict.textContent=text;
                verdict.style.color=['COOL','FINE'].includes(hit.rating)?'#91ffed':'#ffa1b8';
                verdict.style.opacity=1-(ts-hit.when)/700;
            }else if(verdict.textContent)verdict.textContent='';
        }
        return {select,draw,get active(){return active}};
    }
    root.PulseHudV37={reference};
})(globalThis);
