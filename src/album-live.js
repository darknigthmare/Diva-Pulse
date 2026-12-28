/* Cartes de nuit. The clip, accents and mouth positions all refer to the
 * written score. No inference from the loudness of a finished recording. */
(function(root){
    'use strict';
    const direction={
        quai:{
            // Bar, camera angle, pitch, energy, lead movement, colour.
            keys:[[0,-11,11,.46,'step',[1,.74,.46]],[4,21,6,.68,'wave',[1,.49,.33]],
                [12,-17,13,.4,'reach',[.68,.65,1]],[16,8,7,.81,'clap',[1,.78,.39]],
                [22,-6,9,.4,'pose',[1,.56,.27]]],
            second:['pose','step','wave','clap','reach']
        },
        parhelie:{
            keys:[[0,-21,14,.32,'pose',[.31,1,.97]],[4,15,7,.74,'idol',[.56,.69,1]],
                [12,26,17,.81,'reach',[.67,.33,1]],[16,-9,5,.95,'clap',[.39,1,.81]],
                [24,-18,11,.45,'wave',[.44,.52,.9]],[28,14,9,.86,'step',[1,.61,.41]]],
            second:['wave','step','idol','clap','pose','reach']
        },
        verre:{
            keys:[[0,13,10,.35,'wave',[.88,.64,1]],[4,-19,7,.51,'step',[.74,.61,1]],
                [12,15,12,.66,'reach',[.84,1,.83]],[20,5,16,.22,'pose',[.43,.57,.99]],
                [24,-21,8,.61,'wave',[.92,.55,.88]],[32,4,10,.34,'reach',[.67,.63,1]]],
            second:[]
        }
    };
    function face(score){
        const {track,duration,events,sections}=score;
        const visemes=[],sung=track.id==='parhelie';
        const keys=sections.map(({from},i)=>({
            time:from,emotion:['gentle','joy','focus','surprise','gentle','joy'][i],
            amount:.76,x:[.1,-.38,.42,0,-.3,0][i],y:i===2?.37:0
        }));
        if(sung){
            for(const e of events)if(e.part==='vowel'){
                visemes.push({from:e.time,to:e.time+e.length-.002,
                    vowel:['A','E','I','O','U'][root.PulseAlbumSynth.vowel(e)],weight:.92});
            }
        }
        return root.PulseFace.validate({
            mode:sung?'viseme':'manual',duration,slot:sung?0:-1,blink:true,seed:track.seed,
            sourceKind:'manual',sourceName:track.title,visemes,
            acting:{auto:false,keys},respectVmd:true
        });
    }
    function clip(song,score){
        const {track,measures}=score;
        const {keys,second}=direction[track.id];
        const A=root.PulseAutoShow;
        const mood=track.id==='verre'?'calm':track.id==='quai'?'balanced':'concert';
        const p=A.generate(song,{seed:track.seed,mood});
        p.mode='manual';
        p.stageTrack=[{time:0,stage:track.stage}];
        p.cameraTrack=[];p.lightTrack=[];
        const index=time=>Math.max(0,keys.findLastIndex(([bar])=>measures[bar].time<=time+1e-6));
        for(const [i,[bar,yaw,pitch,energy,,color]] of keys.entries()){
            const time=i?measures[bar].time:0;
            const finish=i+1<keys.length?measures[keys[i+1][0]].time:song.duration;
            const distance=[0,5.75,7.92,9.12][p.count];
            const target=[0,1.52,0];
            p.cameraTrack.push({time,yaw,pitch,distance,target,fov:43,easing:'smooth'},
                {time:time+(finish-time)*.76,yaw:-yaw*.74,pitch:pitch+2.8,distance:distance+.46,
                    fov:44,target,easing:'smooth'});
            p.lightTrack.push({time,color,intensity:.67+.64*energy,easing:'smooth'});
        }
        p.danceTracks.forEach((lane,slot)=>{
            for(const step of lane){
                const i=index(step.start);
                const [,,,energy,style]=keys[i];
                step.style=step.start<measures[0].time?'pose':slot?second[i]:style;
                step.energy=energy;
                step.phase=step.style==='clap'?0:-slot*.25;
                step.transition=Math.min(step.end-step.start,.48);
            }
        });
        p.locks=Object.fromEntries(A.TRACKS.map(t=>[t,true]));
        p.overrides={};
        p.warnings=[];
        return A.validate(p);
    }
    function song(app,score,{id,assetId,hash,waveform,seconds}){
        const {track}=score;
        const scene=app.cleanSceneV3({
            cast:[...track.cast],costumes:['classic','classic','classic'],
            venue:{look:track.look,crowd:track.id==='verre'?'small':'full',props:true,seed:track.seed},
            stage:track.stage,faceTrack:face(score)
        });
        const item={
            id,title:track.title,artist:track.artist,duration:seconds,bpm:track.bpm,
            charts:root.PulseAlbumCharts.arrange(score),scene,
            audioHash:hash,audioAsset:assetId,accent:track.color,waveform,lyrics:[],favorite:false,
            release:{id:'cartes-de-nuit',track:track.id,version:1}
        };
        item.scene.autoShow=clip(item,score);
        return item;
    }
    const api={face,clip,song};
    root.PulseAlbumLive=api;
    if(typeof module!=='undefined')module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
