/* V34: informational hold gauge and audio-interruption handling. No score writes.
 * A hidden document never resumes automatically. Cosmetic sounds remain optional.
 */
(function(root){
'use strict';
function holds(engine,time){
 if(!Number.isFinite(time))return [];
 return [...(engine?.activeHolds?.entries()||[])].slice(0,6).flatMap(([lane,h])=>{
  if(!Number.isInteger(lane)||lane<0||lane>5||!h?.note||!Number.isFinite(h.start)||!Number.isFinite(h.end)||h.end<=h.start||time<h.start||time>=h.end)return [];
  return [{lane,id:h.note.id,start:h.start,end:h.end,progress:Math.max(0,Math.min(1,(time-h.start)/(h.end-h.start)))}];
 });
}
// Use the engine's signed error in chart seconds. A held chain can advance
// automatically, so its zero error is not evidence of a perfectly timed press.
function showTiming(el,hit,windows){
 const ms=Math.round(Math.abs(hit.error)*1000),late=windows[3];
 const direction=ms===0?'JUSTE':hit.error<0?'AVANCE':'RETARD';
 el.style.setProperty('--target',100*windows[0]/late+'%');
 el.style.setProperty('--marker',50+50*Math.max(-1,Math.min(1,hit.error/late))+'%');
 document.getElementById('timingValue').textContent=direction+' · '+ms+' ms';
}
function installHudOptions(app,$,wrap){
 const panel=document.createElement('section');
 panel.id='hudOptions';panel.className='settings-card';
 panel.innerHTML=`<div class="eyebrow">LIVE / INTERFACE</div>
  <h2>REPÈRES DE JEU</h2>
  <div class="hud-preferences">
   <label>Habillage du HUD<select id="hudSkin">
    <option value="classic">Classique · repères latéraux</option><option value="v37">V37 · HUD, éclats et frappes d’origine</option><option value="dusk">Crépuscule · rose et indigo</option><option value="contrast">Contraste · or sur noir</option>
    <option value="copper">Cuivre · ambre et grenat</option><option value="lagoon">Lagon · écume et pétrole</option>
   </select></label>
   <label>Commandes tactiles<select id="touchLayout">
    <option value="classic">Classiques · V37</option><option value="large">Grandes touches</option><option value="split">Deux pouces · 3 + 3</option>
   </select></label>
  </div>
  <div id="hudSample" aria-hidden="true"><div>APERÇU <b>98.50%</b></div><i></i><strong>COOL</strong></div>
  <p id="hudReferenceHelp" hidden>V37 reprend les boutons et les effets de frappe d’origine. Sur un petit écran, les paroles peuvent croiser le jugement. Choisis « Classique » pour les séparer et personnaliser les positions. Le bilan reste disponible après la partie.</p>
  <p>Les couleurs des six touches restent celles des notes. Active « Afficher les commandes tactiles » pour les utiliser en jeu.</p>
  <label class="check"><input type="checkbox" id="hudDetails"> Afficher le compteur en direct et les bilans par touche, geste et passage après la partie</label>
  <button id="hudReset" class="secondary">Rétablir les repères par défaut</button>`;
 $('settings').append(panel);
 const reference=app.referenceHud=root.PulseHudV37?.reference(app,$);
 const desk=root.PulseHudDesk?.install(app,$,save);
 const link=document.createElement('button');
 link.textContent='HUD';
 link.onclick=()=>{$('hudSkin').focus({preventScroll:true});panel.scrollIntoView({block:'start'});};
 $('settings').querySelector('.settings-shortcuts')?.append(link);
 function sync(){
  const {hudSkin='classic',touchLayout='classic',hudDetails=false}=app.settings;
  $('hudSkin').value=hudSkin;
  $('touchLayout').value=touchLayout;
  $('hudDetails').checked=hudDetails;
  $('game').dataset.hudSkin=$('hudSample').dataset.hudSkin=hudSkin;
  reference?.select(hudSkin==='v37');
  if(reference)$('hudReferenceHelp').hidden=!reference.active;
  $('game').dataset.touchLayout=reference?.active?'classic':touchLayout;
  $('touchLayout').disabled=!!reference?.active;
  $('hudCount').hidden=!!reference?.active||!hudDetails||!app.engine;
  desk?.sync();
 }
 async function save(changes){
  const controls=panel.querySelectorAll('input,select,button');
  const focused=document.activeElement;
  for(const el of controls)el.disabled=true;
  try{await app.savePreferences(changes);return true;}
  catch(error){app.toast(error.message,true);return false;}
  finally{
   for(const el of controls)el.disabled=false;
   sync();
   if(document.activeElement===document.body&&panel.contains(focused))focused.focus({preventScroll:true});
  }
 }
 for(const id of ['hudSkin','touchLayout','hudDetails']){
  const el=$(id);
  el.onchange=()=>save({[id]:el.type==='checkbox'?el.checked:el.value});
 }
 $('hudReset').onclick=async()=>{
  const values={hudSkin:'classic',touchLayout:'classic',hudDetails:false};
  if(desk)values.hudViews=root.PulseQuality.hudViews();
  if(await save(values))desk?.reset();
 };
 wrap('applySettings',old=>{old();sync();});
 wrap('renderSettings',old=>{old();sync();});
 wrap('finish',async(old,...args)=>{
  const completion=await old(...args);
  if(completion?.result&&completion.current()&&app.view==='results'&&app.settings.hudDetails){
   const output=$('performanceStats');
   output.append(laneReport(completion));
   if(root.PulseTakeReport)output.append(root.PulseTakeReport.panel(app,completion));
  }
  return completion;
 });
 sync();
}
function laneReport({chart,result,mode}){
 // Only use the frozen take. WRONG has no target note, and the engine
 // can register a chain automatically with a synthetic zero error.
 const C=root.PulseCore;
 const chains=new Set(chart.notes.filter(n=>n.type==='chain').map(n=>n.id));
 const lanes=C.LANES.map(()=>({total:0,good:0,miss:0,errors:[]}));
 for(const hit of result.log){
  const row=lanes[hit.lane];
  if(!row||hit.rating==='WRONG')continue;
  row.total++;
  if(hit.rating==='COOL'||hit.rating==='FINE')row.good++;
  if(hit.rating==='MISS')row.miss++;
  else if(mode!=='autoplay'&&!chains.has(hit.noteId)&&Number.isFinite(hit.error))row.errors.push(hit.error);
 }
 const details=document.createElement('details');
 details.id='laneReport';details.open=true;
 details.innerHTML=`<summary>Bilan par touche</summary>
  <table aria-label="Jugements par touche"><thead><tr><th>Touche</th><th>Notes</th><th>COOL<br>+ FINE</th><th>MISS</th><th>Médiane</th></tr></thead><tbody></tbody></table>
  <p>Décalage des frappes en ms. − en avance, + en retard. Hors chaînes, notes ratées et lecture automatique. Les erreurs WRONG sans note cible restent dans le total général.</p>`;
 const rows=details.querySelector('tbody');
 lanes.forEach(({total,good,miss,errors},i)=>{
  if(!total)return;
  const tr=rows.insertRow();
  tr.dataset.lane=i;
  const name=document.createElement('th');
  name.scope='row';name.textContent=C.LANES[i];name.setAttribute('aria-label',C.LANE_NAMES[i]);tr.append(name);
  const value=errors.length?Math.round(C.timingStats(errors).median*10)/10:null;
  const median=value===null?'—':(value>0?'+':'')+value.toLocaleString('fr-FR',{minimumFractionDigits:1});
  for(const v of [total,good,miss,median])tr.insertCell().textContent=v;
 });
 return details;
}
function installHud(app,$){
 const counter=$('hudCount');
 const stats=$('gameStats'),life=$('lifeFill'),combo=$('comboBox'),readout=$('hitReadout'),timing=$('timingFeedback');
 let engine,score,processed,streak,health,shown;
 app.drawLiveHud=ts=>{
  if(app.referenceHud?.active){engine=undefined;app.referenceHud.draw(ts);return;}
  const e=app.engine;
  if(engine!==e){
   engine=e;score=processed=streak=health=shown=undefined;
   stats.hidden=!e;combo.hidden=true;readout.style.visibility='hidden';
   counter.hidden=!e||!app.settings.hudDetails;
  }
  if(!e)return;
  // HOLD points can accrue between judgments without changing accuracy.
  if(score!==e.score+e.holdBonus){
   score=e.score+e.holdBonus;
   $('gameScore').textContent=String(score).padStart(8,'0');
  }
  if(processed!==e.processed){
   processed=e.processed;
   if(!counter.hidden)counter.textContent=processed+'/'+e.total+' notes';
   $('gameAccuracy').textContent=processed?(e.score/(processed*1000)*100).toFixed(2)+'%':'—';
  }
  if(health!==e.life){
   health=e.life;
   const low=health<60;
   life.style.width=health/255*100+'%';
   life.parentElement.setAttribute('aria-valuenow',health);
   stats.classList.toggle('low-life',low);
   $('lifeLabel').textContent=low?'VIE !':'VIE';
   $('lifeValue').textContent=health===1?'<1%':Math.round(health/255*100)+'%';
  }
  if(streak!==e.combo){
   streak=e.combo;combo.hidden=streak<2;
   $('combo').textContent=combo.hidden?'':streak;
   const step=streak?((streak-1)%25)+1:0;
   combo.style.setProperty('--combo-progress',step*4+'%');
   combo.dataset.band=streak>=100?'100':streak>=50?'50':streak>=25?'25':'0';
   combo.title=streak+' coups · prochain palier à '+(streak+25-step+(step===25?25:0));
  }
  const hit=app.lastJudgment&&ts-app.lastJudgment.when<520?app.lastJudgment:null;
  if(hit===shown)return;
  // Reserve the verdict slot so lyrics and active HOLD gauges stay still between hits.
  shown=hit;readout.style.visibility=hit?'visible':'hidden';
  $('judgment').textContent=hit?.rating||'';
  if(!hit)return;
  readout.dataset.rating=hit.rating;
  timing.hidden=!app.settings.earlyLate||app.mode==='autoplay'||!hit.note||hit.note.type==='chain'||
   !['COOL','FINE','SAFE','SAD'].includes(hit.rating)||!Number.isFinite(hit.error);
  if(!timing.hidden)showTiming(timing,hit,e.windows);
 };
}
function install(app){
 const $=id=>document.getElementById(id),wrap=(key,fn)=>{const old=app[key].bind(app);app[key]=(...a)=>fn(old,...a);};
 installHudOptions(app,$,wrap);
 installHud(app,$);
 let boundContext=null,epoch=0,takeEpoch=0,lastPaint=0;
 const stopPreview=()=>{
  epoch++;
  if(app.directorAudition?.playing){app.pauseDirectorAudition();if($('directorMessage'))$('directorMessage').textContent='Écoute mise en pause. Reprendre explicitement pour continuer.';}
  if(app.editor?.listening||app.editor?.recording)app.editor.stop();
  // Preparing the next loop is paused internally but still needs the pause UI.
  if(app.view==='game'&&(!app.paused||app.pitchPreparing))app.pause();
  app.cancelPitch?.();
  app.feedback33?.sounds.stop();
 };
 const interrupted=()=>{if(boundContext&&boundContext.state!=='running')stopPreview();};
 const attach=()=>{const ctx=app.audio.ctx;if(ctx===boundContext)return;if(boundContext)boundContext.removeEventListener?.('statechange',interrupted);boundContext=ctx;ctx?.addEventListener?.('statechange',interrupted);};
 // Statechange can be delayed, so reconcile before inputs and rendering too.
 const reconcile=()=>{attach();if((document.hidden||boundContext?.state==='interrupted'||boundContext?.state==='suspended'||boundContext?.state==='closed')&&((app.view==='game'&&((!app.paused&&app.audio.playing)||app.pitchPreparing))||app.directorAudition?.playing||app.editor?.listening))stopPreview();};
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stopPreview();});
 window.addEventListener('pagehide',stopPreview);
 wrap('resume',async(old,...args)=>{try{return await old(...args);}catch(e){app.toast('Reprise audio impossible : '+e.message,true);return false;}});
 const init=app.audio.init.bind(app.audio);app.audio.init=async(...args)=>{const c=await init(...args);attach();return c;};
 const content=document.createElement('div');content.id='holdMeter34';content.setAttribute('aria-label','Progression des maintiens');content.hidden=true;
 const cells=[];
 for(let lane=0;lane<6;lane++){
  const el=document.createElement('div');el.className='hold-cell34';el.hidden=true;
  const text=document.createElement('span'),bar=document.createElement('span'),fill=document.createElement('i');bar.className='hold-bar34';bar.append(fill);el.append(text,bar);content.append(el);cells.push({el,text,fill,last:-1});
 }
 $('gameReadouts').append(content);
 $('feedbackSettings33').insertAdjacentHTML('beforeend','<label class="check"><input id="holdGauge34" type="checkbox"> Jauges de maintien lisibles, même sans éclats</label><p>La jauge suit le maintien réel. Elle n’attribue aucun bonus supplémentaire et reste immobile en pause. Une interruption audio impose une reprise manuelle.</p>');
 const sync=()=>{$('holdGauge34').checked=app.settings.holdGauge!==false;};
 wrap('applySettings',old=>{old();sync();if(app.settings.holdGauge===false)content.hidden=true;});
 wrap('renderSettings',old=>{old();sync();});
 $('holdGauge34').onchange=()=>app.run(async()=>{try{await app.savePreferences({holdGauge:$('holdGauge34').checked});app.applySettings();}finally{sync();}},'Enregistrement de la jauge…');
 const clear=()=>{content.hidden=true;for(const c of cells){c.el.hidden=true;c.last=-1;}};
 const paint=ts=>{
  if(app.view!=='game'||app.settings.holdGauge===false||app.finishing){clear();return;}
  if(app.paused)return;
  if(ts-lastPaint<70)return;lastPaint=ts;
  const list=holds(app.engine,app.engine?.lastTime??app.audio.time),active=new Set(list.map(h=>h.lane));content.hidden=!list.length;
  for(let i=0;i<6;i++)if(!active.has(i)){cells[i].el.hidden=true;cells[i].last=-1;}
  for(const h of list){const c=cells[h.lane],pct=Math.floor(h.progress*100);c.el.hidden=false;
   if(pct!==c.last){c.last=pct;c.text.textContent=root.PulseCore.LANES[h.lane]+' HOLD '+pct+' %';c.fill.style.transform=`scaleX(${h.progress})`;}
  }
 };
 wrap('frame',(old,ts)=>{reconcile();const out=old(ts);paint(ts);return out;});
 wrap('pressSource',(old,...args)=>{reconcile();if(app.view==='game'&&(document.hidden||app.audio.ctx?.state!=='running'))return;return old(...args);});
 wrap('showView',(old,view,...args)=>{epoch++;takeEpoch++;if(view!=='game')clear();return old(view,...args);});
 wrap('startGame',async(old,...args)=>{epoch++;takeEpoch++;clear();const result=await old(...args);attach();if(document.hidden||app.audio.ctx?.state!=='running')stopPreview();try{app.feedback33?.sounds.prewarm?.(app.settings);}catch{/* Cosmetic preparation must not stop an otherwise playable song. */}return result;});
 // The core resume rechecks the epoch as well as chart identity after init.
 app.liveEpoch34=()=>epoch;
 app.liveTakeEpoch=()=>takeEpoch;
 app.drawHoldGauges34=paint;app.reconcileAudio34=reconcile;sync();
 document.documentElement.dataset.live34Ready='true';
}
root.PulseLive34={holds,install};if(typeof module!=='undefined')module.exports=root.PulseLive34;
})(globalThis);
