"""Four new stage acoustics in native Web Audio; no music or external sample."""
import json
from project_http import project,check,OUT

with project(880,650) as page:
    result=page.evaluate('''async()=>{
        const ids=['foundry','cathedral','abyss','greenhouse'],rate=48000,offset=2400;
        const ctx=new OfflineAudioContext(8,rate*3.2,rate),merge=ctx.createChannelMerger(8);
        merge.connect(ctx.destination);
        const buffer=ctx.createBuffer(1,1,rate);buffer.getChannelData(0)[0]=.5;
        const rows=ids.map((id,i)=>{
            const room=new PulseRoomAudio.Room(()=>({stage:id})),source=ctx.createBufferSource();
            const stereo=ctx.createGain(),split=ctx.createChannelSplitter(2);
            stereo.channelCount=2;stereo.channelCountMode='explicit';stereo.connect(split);
            split.connect(merge,0,i*2);split.connect(merge,1,i*2+1);source.buffer=buffer;
            const disconnect=room.route(ctx,source,stereo,{rating:'COOL',note:{lane:1,x:.5,y:.5}},
                {soundSpace:'speakers',hallPreset:'stage',hallWet:.5,stageSpread:1});
            source.start(offset/rate);return {id,room,disconnect};
        });
        const audio=await ctx.startRendering();
        return rows.map(({id,room,disconnect},i)=>{
            const channels=[0,1].map(side=>{
                const data=audio.getChannelData(i*2+side);let first=-1,reflection=-1,last=-1,energy=0,peak=0;
                for(let j=0;j<data.length;j++){
                    const v=Math.abs(data[j]);if(!Number.isFinite(v)||v>1)throw Error('Clipped or invalid sample');
                    if(v>1e-6&&first<0)first=j-offset;
                    if(v>1e-5&&j>offset+8&&reflection<0)reflection=j-offset;
                    if(v>1e-5)last=j-offset;
                    energy+=v*v;peak=Math.max(v,peak);
                }
                return {first,reflection,last,energy,peak};
            });
            const status=room.last;disconnect?.();room.stop();
            if(room.buses.size)throw Error('Room bus leak');
            return {id,status,channels};
        });
    }''')
    for row in result:
        ms={'foundry':13,'cathedral':39,'abyss':28,'greenhouse':17}[row['id']]
        left,right=row['channels']
        check(row['id']+' follows the scene, preserves dry attack and renders stereo reflections',
              row['status']['hall']==row['id'] and left['first']==right['first']==0
              and abs(left['reflection']-ms*48)<=2 and left['reflection']<right['reflection']
              and left['energy']>0 and left['last']>ms*48)
    check('Four different bounded room tails',len({r['channels'][0]['last'] for r in result})==4)
    (OUT/'world-audio.json').write_text(json.dumps(result,ensure_ascii=False,indent=2))
