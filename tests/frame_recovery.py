"""PER-01. Real Chromium Web Audio counters on a disposable software renderer."""
import hashlib
import json
import os

from project_http import OUT, ROOT, check, project


PROFILES = {
    'mobile': (800, 520, True, 1.5, False),
    'portrait': (390, 844, True, 3, False),
    'desktop': (1140, 720, False, 1, False),
    'plain': (800, 520, True, 1.5, True),
}


AUDIO = {
    'original': {'steadyAudio': False, 'outputClock': False},
    'output': {'steadyAudio': False, 'outputClock': True},
    'reserve': {'steadyAudio': True, 'outputClock': False},
    'reserve-output': {'steadyAudio': True, 'outputClock': True},
}


def run(profile, duration, sound):
    width, height, phone, dpr, flat = PROFILES[profile]
    with project(width, height, is_mobile=phone, has_touch=phone, device_scale_factor=dpr) as p:
        p.set_default_timeout(120_000)
        p.evaluate("""sound=>{
            const a=window.a=PulseApp;
            Object.assign(a.settings,sound,{graphicsQuality:0});
            a.applySettings();
            document.querySelector('#openAlbum').click();
        }""", sound)
        p.click('[data-keep="parhelie"]')
        p.wait_for_function('!a.busy&&a.song.release?.track==="parhelie"')
        setup = p.evaluate("""async flat=>{
            await a.showView('settings');
            Object.assign(a.settings,{graphicsQuality:1.5,cinematicLighting:true,concertDetails:true,
                adaptiveRendering:true,hitSound:true,reduceMotion:false,reducedEffects:false,
                plainBackdrop:flat});
            a.applySettings();
            a.difficulty='HARD';
            const start=performance.now();
            await a.startGame('autoplay');
            window.stats=new PulseSessionMeter.Session(a,'emulated');
            window.samples=[];
            window.drops=[];
            const playback=a.audio.ctx.playbackStats;
            const count=()=>playback?.underrunEvents??playback?.glitchCount??0;
            let previous=count();
            const original=a.runMeter.sample;
            a.runMeter.sample=function(ts){
                original.call(this,ts);
                stats.sample(ts,a);
                const now=count();
                if(now>previous){
                    drops.push({clock:+a.audio.time.toFixed(3),events:now-previous,
                        previousFrameMs:samples.length?+(ts-samples.at(-1)[0]).toFixed(2):null});
                }
                previous=now;
                samples.push([ts,a.audio.time,a.stage.frame,a.stage.budget.level,a.engine?.log.length]);
            };
            const g=a.stage.gl,e=g.getExtension('WEBGL_debug_renderer_info');
            return {engine:navigator.userAgent.split('Chrome/')[1]?.split(' ')[0],
                gpu:e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):'undisclosed',
                baseLatency:a.audio.ctx.baseLatency,outputLatency:a.audio.ctx.outputLatency,
                buffering:a.audio.buffering(),outputClock:a.settings.outputClock,
                supportsOutput:typeof a.audio.ctx.getOutputTimestamp==='function',
                samplesZero:a.audio.time,mode:a.mode,channels:a.buffer.numberOfChannels,
                notes:a.gameChart.notes.length,chart:a.gameChart.difficulty,
                beforePlaybackMs:Math.round(performance.now()-start),initialFrame:a.stage.frame};
        }""", flat)
        assert setup['mode'] == 'autoplay' and setup['channels'] == 2, setup
        assert setup['notes'] == 193 and setup['chart'] == 'HARD', setup
        p.wait_for_function('end=>samples.at(-1)?.[1]>=end||a.paused||a.frameError', arg=duration)
        result = p.evaluate("""({end,initialFrame})=>{
            const out=stats.end(a,'sample');
            const clock=a.audio.time,events=a.engine.log;
            const judged=events.filter(q=>q.rating==='COOL');
            const total=events.length,score=a.engine.score;
            const valid=!a.paused&&!a.frameError&&a.audio.playing;
            const tail=new PulseSessionMeter.Samples(),lag=new PulseSessionMeter.Samples();
            const notes=a.gameChart.notes,offset=a.gameChart.offset;
            const targets=new Set(notes.filter(n=>n.time+offset<end-.1).map(n=>n.id));
            const expected=targets.size,matched=new Set();
            let j=0;
            for(let i=0;i<samples.length;i++){
                const s=samples[i];
                if(i&&samples[i-1][1]>=5)tail.add(s[0]-samples[i-1][0]);
                while(j<s[4]){
                    const e=events[j++];
                    if(targets.has(e.noteId)&&e.rating==='COOL'){
                        matched.add(e.noteId);
                        lag.add(Math.max(0,(s[1]-e.time)*1000));
                    }
                }
            }
            const frames=samples.filter((s,i)=>s[2]!== (i?samples[i-1][2]:initialFrame));
            const changes=frames.filter((s,i)=>!i||s[3]!==frames[i-1][3]).map(s=>[+s[1].toFixed(3),s[3]]);
            a.pause();
            return {clock,drops,judged:judged.length,total,score,valid,tail:tail.summary(),changes,
                report:out,last3D:frames.at(-1)?.[1]??null,feedbackMs:lag.summary(),
                expected,matched:matched.size};
        }""", dict(end=duration, initialFrame=setup['initialFrame']))
        print(profile, 'display', result['report']['displayMs'], 'audio', result['report']['audio'],
              'events', result['matched'], result['expected'], 'feedback', result['feedbackMs'])
        return dict(setup=setup, flat=flat, phone=phone, profile=profile, **result)


def main():
    duration = float(os.getenv('PULSE_FRAME_SECONDS', '21'))
    assert 10 <= duration <= 45
    profiles = os.getenv('PULSE_FRAME_PROFILES', 'mobile desktop portrait plain').split()
    choice = os.getenv('PULSE_FRAME_AUDIO', 'original')
    if choice not in AUDIO:
        raise ValueError('PULSE_FRAME_AUDIO must be one of '+', '.join(AUDIO))
    runs = [run(name, duration, AUDIO[choice]) for name in profiles]
    report = dict(sha256=hashlib.sha256((ROOT/'index.html').read_bytes()).hexdigest(),
                  duration=duration, audio=choice, runs=runs)
    (OUT/'frame-recovery.json').write_text(json.dumps(report, indent=2)+'\n')
    for r in runs:
        mode = AUDIO[choice]
        check('Actual context uses the requested mode',
              r['setup']['buffering']['active'] == mode['steadyAudio']
              and not r['setup']['buffering']['pending']
              and r['setup']['outputClock'] == mode['outputClock']
              and (not mode['outputClock'] or r['setup']['supportsOutput']))
        check('Live clock and automatic judgements',
              r['valid'] and r['total'] == r['judged'] and r['total'] > 10
              and r['matched'] == r['expected'] == r['feedbackMs']['total'])
        if r['flat']:
            check('Plain backdrop skips all opening and playback draws',
                  not r['report'].get('opening') and not r['changes'])
        audio = r['report']['audio'] or {}
        events = audio.get('underrunEvents', audio.get('glitchCount'))
        if events is None:
            print('UNAVAILABLE Web Audio incident counters on this browser')
        else:
            check('No underrun reported by Web Audio', events == 0)


if __name__ == '__main__':
    main()
