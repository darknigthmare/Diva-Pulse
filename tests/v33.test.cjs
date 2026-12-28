'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const F=require('../src/feedback33.js'),C=require('../src/core.js');
const event=(rating='COOL',lane=0)=>({rating,note:{lane,x:.4,y:.5,type:'tap'}});
test('V33 settings are finite and clamped, unknown sounds use Pulse',()=>{assert.deepEqual(F.options({vfxIntensity:NaN,sfxStyle:'other',missSound:'yes'}),{vfxIntensity:.7,sfxStyle:'pulse',missSound:false});assert.equal(F.options({vfxIntensity:99}).vfxIntensity,1);assert.equal(F.options({vfxIntensity:-1}).vfxIntensity,0)});
for(const rating of ['COOL','FINE','SAFE','SAD','MISS','WRONG'])for(const style of F.STYLES)test(`V33 ${style} ${rating} PCM is finite bounded and de-clicked`,()=>{const spec=F.soundSpec(event(rating,3),style),data=F.pcm(spec,48000);assert(data.length<=12000);assert(data.every(Number.isFinite));assert(Math.max(...data)<=1&&Math.min(...data)>=-1);assert(data.some(x=>Math.abs(x)>.01));assert.equal(data[0],0);assert.equal(data.at(-1),0);assert.deepEqual(F.pcm(spec,48000),data)});
test('V33 lane identity and judgment affect sound without random drift',()=>{assert.notDeepEqual(F.pcm(F.soundSpec(event('COOL',0)),44100),F.pcm(F.soundSpec(event('FINE',0)),44100));assert.notEqual(F.soundSpec(event('COOL',0)).frequency,F.soundSpec(event('COOL',5)).frequency)});
test('V33 tap, slide, hold and chain have distinct repeatable transients without touching the event',()=>{
 for(const style of F.STYLES){
  const samples=['tap','slide','hold','chain'].map(type=>{
   const e=event();e.note.type=type;
   const before=JSON.stringify(e),spec=F.soundSpec(e,style),data=F.pcm(spec,48000);
   assert.equal(JSON.stringify(e),before);
   assert.deepEqual(F.pcm(spec,48000),data);
   assert.equal(data.at(-1),0);
   assert(data.every(v=>Number.isFinite(v)&&Math.abs(v)<=1));
   return data.slice(0,480);
  });
  assert.notDeepEqual(samples[0],samples[1]);
  assert.notDeepEqual(samples[0],samples[2]);
  assert.notDeepEqual(samples[1],samples[3]);
 }
});
for(const value of [NaN,Infinity,-1,0,7999,192001])test('V33 invalid sample rate '+value+' is refused',()=>assert.throws(()=>F.pcm(F.soundSpec(event()),value)));
test('V33 malformed sound and events are refused',()=>{assert.throws(()=>F.pcm({duration:NaN},48000));assert.equal(F.cue(event(),NaN),null);assert.equal(F.cue({rating:'UNKNOWN'},0),null);assert.equal(F.soundSpec({rating:'UNKNOWN'}),null)});
test('V33 event positions cannot poison canvas geometry',()=>{const c=F.cue({rating:'COOL',note:{lane:9,x:Infinity,y:NaN}},12);assert.equal(c.visible,false);assert(Number.isFinite(c.x)&&Number.isFinite(c.y));assert.equal(c.lane,0)});
function liveFeedback(){
 const el={insertAdjacentHTML(){},addEventListener(){}};
 const sandbox={document:{documentElement:{dataset:{}},getElementById:()=>el},matchMedia:()=>({matches:false})};
 const source=require('node:fs').readFileSync(require.resolve('../src/feedback33.js'),'utf8');
 sandbox.PulseExtensions=require('../src/app-extensions.js');
 require('node:vm').runInNewContext(source,sandbox);
 const app={settings:{graphicsQuality:1.5},audio:audio()};
 for(const name of ['applySettings','renderSettings','frame','startGame','showView','pause','finish','pressSource'])app[name]=()=>{};
 sandbox.PulseFeedback33.install(app);
 return app;
}
test('V33 ballistic particles respect age, settings and a frame budget under 10000 hits',()=>{
 const app=liveFeedback(),f=app.feedback33.effects;
 const draw=now=>{
  const points=[];
  const ctx={save(){},restore(){},beginPath(){},stroke(){},moveTo(){},arc(){},lineTo(x,y){points.push([x,y])}};
  app.drawFeedback33(ctx,{x:0,y:0,width:400,height:300},20,now,1);
  return points;
 };
 f.push(event(),0);
 const start=draw(0),mid=draw(90),later=draw(180);
 assert.equal(start.length,8);assert.deepEqual(draw(180),later);
 for(let i=0;i<8;i++){
  assert(Math.abs(later[i][0]-2*mid[i][0]+start[i][0])<1e-6);
  assert(later[i][1]-2*mid[i][1]+start[i][1]>0,'downward acceleration');
 }
 for(const key of ['reduceMotion','reducedEffects']){
  app.settings[key]=true;assert.equal(draw(180).length,0);app.settings[key]=false;
 }
 f.clear();
 for(let i=0;i<10000;i++)f.push(event(),i);
 assert.equal(f.items.length,F.MAX_EFFECTS);assert.equal(f.dropped,10000-F.MAX_EFFECTS);
 assert.equal(draw(10000).length,F.MAX_SPARKS);
 assert.equal(draw(20000).length,0);assert.equal(f.items.length,0);
});
test('V33 cues expire exactly and negative ages are not animated',()=>{const f=new F.Effects();f.push(event(),10);assert.equal(f.frame(9).length,0);f.push(event(),10);assert.equal(f.frame(369).length,1);assert.equal(f.frame(370).length,0)});
test('V33 effect queue ignores malformed events without growing',()=>{const f=new F.Effects();assert.equal(f.push({},0),null);assert.equal(f.items.length,0);f.push(event(),0);assert.deepEqual(f.frame(NaN),[])});
test('V33 combo accent survives pause, uses one prewarmed sound and resets on failure or restart',()=>{
 const app=liveFeedback(),{effects:f,sounds}=app.feedback33;
 sounds.prewarm();
 const before=app.audio.buffers.length;
 for(let i=0;i<24;i++)f.push(event(),i);
 app.pause();assert.equal(f.items.length,0);
 const e=event();e.note.type='hold';const original=JSON.stringify(e);
 app.consumeFeedback33(e,25);
 assert.equal(JSON.stringify(e),original);
 assert.equal(f.items[0].milestone,25);
 assert.equal(app.audio.sources.length,1);assert(app.audio.sources[0].playbackRate.value>1);
 e.note.type='chain';app.consumeFeedback33(e,26);
 assert.equal(app.audio.sources[1].playbackRate.value,1);
 assert.equal(app.audio.buffers.length,before);
 f.push(event('MISS'),30);assert.equal(f.combo,0);
 f.clear();assert.equal(f.milestone,0);assert.equal(f.items.length,0);
});
function audio(){const buffers=[],sources=[],ctx={sampleRate:48000,state:'running',createBuffer(ch,n,sr){const b={copyToChannel(data){b.data=data}};buffers.push(b);return b},createGain(){return {gain:{value:1},connect(){},disconnect(){}}},createBufferSource(){const s={playbackRate:{value:1},connect(){},disconnect(){s.disconnected=true},start(){s.started=true},stop(){s.stopped=true}};sources.push(s);return s}};return {ctx,sfxGain:{},sfxVolume:.18,buffers,sources}}
test('V33 sound polyphony and buffer cache are bounded',()=>{const a=audio(),s=new F.SoundBank(a);for(let i=0;i<50;i++)s.play(event(),{hitSound:true});assert.equal(s.voices.size,F.MAX_VOICES);assert.equal(a.buffers.length,1);assert.equal(s.stats.dropped,50-F.MAX_VOICES);s.stop();assert.equal(s.voices.size,0);assert(a.sources.every(x=>x.stopped&&x.disconnected));s.stop()});
test('V33 ended voice disconnects and becomes reusable',()=>{const a=audio(),s=new F.SoundBank(a);s.play(event(),{});a.sources[0].onended();assert.equal(s.voices.size,0);assert.equal(a.sources[0].disconnected,true);assert.equal(s.play(event(),{}),true);assert.equal(a.buffers.length,1)});
for(const [label,mutate,settings] of [['mute',()=>{},{hitSound:false}],['zero volume',a=>a.sfxVolume=0,{}],['suspended context',a=>a.ctx.state='suspended',{}],['errors opt-out',()=>{},{missSound:false}]])test('V33 '+label+' produces no source',()=>{const a=audio();mutate(a);const s=new F.SoundBank(a);assert.equal(s.play(event(label==='errors opt-out'?'MISS':'COOL'),settings),false);assert.equal(a.sources.length,0)});
test('V33 error sound requires explicit opt-in',()=>{const a=audio(),s=new F.SoundBank(a);assert(s.play(event('MISS'),{missSound:true}));assert.equal(a.sources.length,1)});
test('V33 synthesis failure releases its voice slot',()=>{const a=audio();a.ctx.createBufferSource=()=>({connect(){throw Error('context gone')},disconnect(){}});const s=new F.SoundBank(a);assert.equal(s.play(event(),{}),false);assert.equal(s.voices.size,0)});
function engine(){return new C.JudgeEngine({title:'Probe',bpm:120,notes:[{id:'h',time:1,lane:0,type:'hold',duration:2,x:.5,y:.5}]},{noFail:true})}
for(const [lane,t] of [[-1,1],[6,1],[.5,1],[0,NaN],[0,Infinity]])test(`V33 invalid engine press ${lane}/${t} is a no-op`,()=>{const e=engine(),before=JSON.stringify(e.result());assert.equal(e.press(lane,t),null);assert.equal(JSON.stringify(e.result()),before);assert.equal(e.held.size,0)});
test('V33 non-finite release does not poison hold bonus or release a valid hold',()=>{const e=engine();e.press(0,1);e.release(0,NaN);assert(e.held.has(0));e.update(1.5);assert.equal(e.holdBonus,100);e.release(0,1.5);assert.equal(e.held.size,0)});
test('V33 presentation does not alter judgment result, replay log or chart signature',()=>{const e=engine();e.press(0,1);e.update(2);const before=JSON.stringify(e.result()),sig=C.chartSignature?.(e.chart);const f=new F.Effects();for(const x of e.events){f.push(x,0);F.pcm(F.soundSpec(x),48000)}assert.equal(JSON.stringify(e.result()),before);assert.equal(C.chartSignature?.(e.chart),sig)});
