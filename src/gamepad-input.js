/* One Gamepad API snapshot per frame. A port change is never a press. */
(function(root){
    'use strict';
    const BUTTONS = [[3,0],[2,1],[0,2],[1,3],[12,0],[14,1],[13,2],[15,3],[4,4],[5,5]];
    const keyOf = pad => JSON.stringify([pad.index ?? 0, String(pad.id || '')]);
    const nameOf = pad => String(pad.id || 'Manette').slice(0,55);
    const $ = id => document.getElementById(id);
    function snapshot(pad, previous){
        const held = new Map(), pressed = button => !!pad.buttons?.[button]?.pressed;
        for(const [button,lane] of BUTTONS)if(pressed(button))held.set('pad-'+button,lane);
        for(const [sign,lane] of [[-1,4],[1,5]]){
            const key = 'pad-axis-'+sign;
            // Keep a direction through small variations at the edge of the dead zone.
            const limit = previous.has(key) ? .42 : .60;
            if([0,2].some(i => (pad.axes?.[i] || 0)*sign > limit))held.set(key,lane);
        }
        for(const button of [6,7])if(pressed(button)){
            for(const lane of button===6 ? [0,1] : [2,3])held.set('chord-pad-'+button+'-'+lane,lane);
        }
        return {held,pause:pressed(9)};
    }
    class PadHub {
        constructor(app){
            this.app=app;
            this.port=null;
            this.previous=new Map();
            this.routed=new Set();
            this.start=false;
            this.blockFirst=false;
            this.ports=$('padSelect');
            this.ports.onchange=()=>{
                if(this.app.view!=='settings')return;
                this.forget();
                this.port=this.ports.value;
                this.blockFirst=true;
            };
        }
        forget(){
            for(const key of this.routed)this.app.releaseSource(key);
            this.routed.clear();
            this.previous.clear();
            this.port=null;
            this.start=false;
        }
        disconnect(pad){
            if(!this.port || (pad && keyOf(pad)!==this.port))return;
            const a=this.app;
            this.blockFirst=true;
            if(a.view==='game' && !a.paused && !a.finishing){
                a.pauseForDevice('Manette déconnectée. Relâche les boutons avant de reprendre. Tu peux aussi continuer au clavier ou au tactile.');
            }else if(a.view==='editor' && a.editor.recording){
                this.forget();
                a.editor.stop();
                a.toast('Manette déconnectée. Enregistrement arrêté.',true);
                return;
            }
            this.forget();
        }
        display(pads,pad,warning){
            const status=$('gamepadStatus');
            const label=warning || (pad ? nameOf(pad) : 'Aucune manette détectée');
            if(status.textContent!==label)status.textContent=label;
            if(this.app.view!=='settings')return;
            const list=JSON.stringify(pads.map(keyOf));
            if(this.list!==list){
                this.list=list;
                this.ports.replaceChildren(...pads.map(p=>new Option(
                    String((p.index??0)+1)+' · '+nameOf(p),keyOf(p))));
                $('padChoice').hidden=pads.length<2;
            }
            if(pad && this.ports.value!==this.port)this.ports.value=this.port;
            const display=$('padMonitor');
            if(display.hidden!==!pad)display.hidden=!pad;
            if(!pad)return;
            const symbols=[...new Set(this.previous.values())].map(index=>root.PulseCore.LANES[index]);
            const text=(pad.mapping==='standard'?'Standard':'Disposition à vérifier')+
                ' · '+(symbols.length?symbols.join(' + '):this.start?'Pause':'Teste les boutons et les sticks');
            if(display.textContent!==text)display.textContent=text;
        }
        poll(){
            let pads=[],warning='';
            try{
                if(!navigator.getGamepads)warning='Manette indisponible dans ce navigateur';
                else pads=Array.from(navigator.getGamepads()).filter(p=>p && p.connected!==false);
            }catch(_){
                // Permissions Policy can disable Gamepad API, including on an otherwise usable page.
                warning='Accès manette bloqué. Le clavier et le tactile restent disponibles.';
            }
            const pad=this.port ? pads.find(p=>keyOf(p)===this.port) : pads[0];
            if(!pad){
                this.disconnect();
                this.display(pads,null,warning);
                return;
            }
            this.port=keyOf(pad);
            const {held,pause}=snapshot(pad,this.previous), app=this.app;
            const start=pause && !this.start && !this.blockFirst;
            const active=!this.blockFirst && !app.busy && !start && (
                (app.view==='game' && !app.paused && !app.finishing && ['play','practice'].includes(app.mode)) ||
                (app.view==='editor' && app.editor.recording));
            const before=this.previous, blocked=this.blockFirst;
            this.previous=held;
            this.start=pause;
            this.blockFirst=false;
            this.display(pads,pad,warning);
            if(app.calibration){
                // All simultaneous buttons on a controller represent one tap.
                if(!blocked && [...held.keys()].some(key=>!before.has(key)))app.calibrationTap(performance.now(),'pad');
                return;
            }
            if(start && app.view==='game' && !app.busy && !app.finishing){
                if(app.paused)app.resume().catch(error=>app.toast(error.message,true));
                else app.pause();
            }
            // Read inactive buttons too. A note held across a pause, a focus change or
            // a new take needs a release before it can count towards a different target.
            const enabled=key=>active && (!key.startsWith('chord-') || app.settings.padChords);
            const stamp=performance.now();
            for(const [key,lane] of held){
                if(enabled(key) && !before.has(key)){
                    app.pressSource(key,lane,stamp);
                    if(app.heldSources.has(key))this.routed.add(key);
                }
            }
            for(const key of this.routed){
                if(!held.has(key) || !enabled(key)){
                    this.routed.delete(key);
                    app.releaseSource(key,stamp);
                }
            }
        }
    }
    root.PulseGamepad={PadHub,snapshot};
    if(typeof module!=='undefined')module.exports=root.PulseGamepad;
})(globalThis);
