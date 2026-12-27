/* Cartes de nuit. Original compositions for Diva Pulse.
 * The score is also the time reference for the audio and chart benchmarks.
 * Beat offsets in each phrase use twelve ticks per quarter note. */
(function(root) {
    'use strict';
    const album = [
        {
            id:'quai', title:'Dernier quai', bpm:96, meter:4, bars:24, swing:2/3,
            style:'Swing de nuit', color:'#ffb660', artist:'Diva Pulse · Cartes de nuit',
            summary:'Piano électrique, contrebasse et balais. Écoute le balancement des croches.',
            sections:[[0,'Allumage'],[4,'Sur le quai'],[12,'Les fenêtres'],[16,'Dernier départ'],[22,'Écho']],
            seed:4327, cast:['ambra','silex'], look:'braise', stage:'rooftop', rests:[[11,3,1]],
            previewBar:4, focus:'Contretemps et accords', tempo:'96 BPM'
        },
        {
            id:'parhelie', title:'Parhélie', bpm:124, meter:4, bars:32, swing:.5,
            style:'Électro pop', color:'#6af4df', artist:'Diva Pulse · Cartes de nuit',
            summary:'Les voix de synthèse rejoignent la basse. Le rythme accélère avant le refrain.',
            sections:[[0,'Entrée'],[4,'Couplet'],[12,'Ascension'],[16,'Deux soleils'],[24,'Vide'],[28,'Réponse']],
            seed:7811, cast:['prisme','ambra','silex'], look:'lagune', stage:'arena', rests:[[15,2,2],[27,3,1]],
            previewBar:16, focus:'Accélération et chaînes', tempo:'124 à 144 BPM'
        },
        {
            id:'verre', title:'Verre filé', bpm:92, meter:3, bars:36, swing:.5,
            style:'Valse de chambre', color:'#c7a6ff', artist:'Diva Pulse · Cartes de nuit',
            summary:'Un célesta sur des cordes pincées. La pulsation s’étire à la fin de chaque phrase.',
            sections:[[0,'Éveil'],[4,'Spirale'],[12,'Jeu de miroirs'],[20,'Suspension'],[24,'Clair de lune'],[32,'Retour']],
            seed:3819, cast:['silex'], look:'aurore', stage:'sakura', rests:[[23,2,1]],
            previewBar:12, focus:'Mesure à trois temps et rubato', tempo:'72 à 112 BPM'
        }
    ];

    // The first pitch is the bass. Upper voices are voiced individually,
    // leaving a space for the tune and for the passing notes in the bass.
    const quai = [
        [36,55,62,63,70], [41,57,60,63,67], [34,56,60,62,65], [39,55,58,62,65],
        [32,55,58,60,63], [38,53,56,60,65], [31,53,56,59,62], [36,51,55,58,62],
        [41,56,60,63,67], [40,56,59,62,65], [39,55,58,62,65], [31,53,57,59,63]
    ];
    const soleil = [
        [38,57,60,64,65], [34,53,57,60,62], [41,57,60,64,67], [36,55,62,64,67],
        [43,58,62,65,69], [38,57,62,64,65], [34,57,60,62,65], [33,52,55,61,64]
    ];
    const verre = [
        [40,55,59,64,66], [35,54,57,62,66], [36,55,59,62,64], [43,55,59,62,69],
        [33,52,59,60,64], [38,54,57,60,64], [31,50,54,59,64], [35,54,57,63,66]
    ];
    // Triplets of [onset tick, pitch, length in ticks] form the lead phrases.
    const walk = [
        [8,67,3,12,70,7,20,74,3,24,75,11,44,74,3],
        [0,72,17,20,69,3,24,67,5,32,63,4,36,65,5],
        [0,68,6,8,70,3,12,72,7,24,74,6,32,72,3,36,65,9],
        [0,67,10,12,70,4,20,67,3,24,65,5,32,62,3,36,63,11],
        [0,72,7,8,70,3,12,67,10,24,63,11,44,65,3],
        [0,68,17,20,72,3,24,77,5,32,75,3,36,72,9],
        [0,71,7,8,74,3,12,77,7,24,80,5,32,79,3,36,74,5,44,71,3],
        [0,70,6,8,67,3,12,63,10,24,62,10,36,60,8],
        [0,65,7,8,68,3,12,72,10,24,67,5,32,68,3,36,72,9],
        [0,71,6,8,68,3,12,64,7,20,62,3,24,65,10,36,68,9],
        [0,70,5,8,74,3,12,77,11,24,75,7,32,70,3,36,67,9],
        [0,65,7,8,63,3,12,59,5,20,62,3,24,67,10,36,71,9]
    ];
    const sun = [
        [0,69,8,9,72,2,12,76,5,18,77,8,30,76,5,36,69,9],
        [0,70,11,15,69,2,18,65,5,24,62,14,42,65,4],
        [0,67,5,6,69,9,18,72,4,24,76,8,33,74,2,36,72,9],
        [0,67,8,12,64,5,18,67,5,24,74,14,42,76,4],
        [0,77,11,12,74,5,18,70,8,30,69,5,36,67,8],
        [0,69,17,18,76,5,24,77,8,36,81,9],
        [0,77,5,6,74,5,12,72,8,21,70,2,24,69,6,33,65,2,36,62,8],
        [0,64,8,12,67,5,18,69,4,24,73,9,36,76,10]
    ];
    const spiral = [
        [0,71,10,12,76,5,18,79,5,24,78,8],
        [0,74,17,18,71,4,24,69,5,30,66,4],
        [0,67,5,6,72,5,12,76,9,24,83,9],
        [0,81,5,6,79,5,12,74,9,24,71,11],
        [0,72,10,12,71,5,18,69,5,24,64,9],
        [0,66,5,6,69,5,12,74,5,18,76,5,24,72,9],
        [0,71,16,18,69,5,24,67,5,30,62,4],
        [0,66,9,12,69,5,18,71,5,24,75,10]
    ];

    function pulse(id, bar) {
        if(id==='quai') return 96;
        if(id==='parhelie') return bar<12 ? 124 : bar<16 ? [128,132,136,140][bar-12] : 144;
        return [92,96,98,94,100,100,98,96,102,100,96,84,
                104,108,110,110,108,112,108,102,98,92,86,78,
                100,102,106,108,108,106,102,96,94,90,82,72][bar];
    }

    function compose(id) {
        const track=album.find(t=>t.id===id);
        if(!track)throw Error('Morceau original introuvable.');
        const {bars,meter}=track;
        const tempoMap=[{time:0,bpm:track.bpm}], beats=[], measures=[], events=[];
        let cursor=meter*60/track.bpm;
        for(let i=0;i<bars;i++){
            const bpm=pulse(id,i), beat=60/bpm;
            if(tempoMap.at(-1).bpm!==bpm)tempoMap.push({time:cursor,bpm});
            measures.push({time:cursor,bpm,beat});
            for(let j=0;j<meter;j++)beats.push({time:cursor+beat*j,bar:i,beat:j,bpm});
            cursor+=beat*meter;
        }
        const duration=cursor+2;
        const start=i=>i<bars?measures[i].time:cursor;
        const sections=track.sections.map(([bar,label],i)=>({
            label,from:start(bar),to:i+1<track.sections.length?start(track.sections[i+1][0]):duration
        }));
        const rests=track.rests.map(([i,b,n])=>({
            from:start(i)+b*measures[i].beat,to:start(i)+(b+n)*measures[i].beat
        }));
        const jazz=id==='quai', electro=id==='parhelie';
        const harmonies=jazz?quai:electro?soleil:verre, melody=jazz?walk:electro?sun:spiral;
        for(let bar=0;bar<bars;bar++){
            const {beat,time}=measures[bar], last=bar===bars-1;
            const variation=jazz?bar%12:electro?bar%8:(bar+4)%8;
            const n=last?0:variation;
            const chord=harmonies[n], low=chord[0], tones=chord.slice(1);
            const next=harmonies[bar===bars-2?0:(n+1)%harmonies.length][0];
            const full=jazz?(bar>=4&&bar<22&&bar!==12):electro?(bar>=4&&bar<24||bar>=28):(bar>=4&&bar<32&&bar!==20);
            const lift=jazz?bar>=16:electro?bar>=16&&bar<24||bar>=28:bar>=12&&bar<20||bar>=24&&bar<32;
            const silent=track.rests.find(r=>r[0]===bar);
            const stop=silent?12*silent[1]:12*meter;
            // Each attack has its own pitch, dynamic and position in the stereo field.
            function play(part,tick,key,ticks,level,pan=0){
                if(tick>=stop)return;
                const end=Math.min(tick+ticks,stop);
                events.push({time:time+beat*tick/12,length:beat*(end-tick)/12,
                    part,key,bar,tick,level,pan});
            }
            function keys(part,tick,len,gain){
                tones.forEach((key,i)=>play(part,tick,key,len,gain*(i===0?1:.86),-.55+i*.28));
            }
            if(last){
                play(electro?'sub':'bass',0,low,stop,.24);
                keys(jazz?'tines':electro?'wash':'bow',0,stop,.10);
                const final=jazz?72:electro?74:76;
                play(jazz?'vibes':electro?'vowel':'glass',0,final,stop-2,.16,.08);
                if(electro)play('kick',0,38,10,.5);
                continue;
            }
            if(jazz){
                // Offbeat comping alternates between anticipating and answering the bass.
                for(const tick of [[0,20,36],[8,24,44],[0,32],[8,20,36]][bar%4])
                    keys('tines',tick,bar<4?12:7,bar<4?.071:.057);
                for(let j=0;j<4;j++){
                    const tick=j*12;
                    const line=[low,low+(bar%3===0?3:7),low+(bar%3===0?7:12),next+(bar%2?1:-1)];
                    if(!(j%2)||full)play('bass',tick,line[j],full?10:21,.24-(j%2)*.045,-.06);
                    if(!full)continue;
                    play(j%2?'brush':'kick',tick,38,9,j%2?.13:.31);
                    play('ride',tick,82,7,j%2?.072:.045,.42);
                    play('hat',tick+8,78,3,j%2?.061:.046,.30);
                    if(lift||j===3)play('rim',tick+4,73,3,j===3?.063:.028,-.47);
                }
                if(bar%4===3)play('brush',32,40,9,.096,-.22);
                if(bar>=12&&bar<16)keys('wash',0,48,.032);
            } else if(electro){
                keys('wash',0,48,full?.044:.058);
                for(let j=0;j<4;j++){
                    const tick=12*j;
                    if(full||j===0)play('kick',tick,36,9,full?.52:.32);
                    if(full&&j%2)play('snare',tick,40,7,.21,.03);
                    if(full)play('hat',tick+6,82,5,.112,.33);
                    play('sub',tick+(full?6:0),low+(j===3&&lift?12:0),full?5:10,full?.29:.18);
                    if(full&&(bar%2===0||lift))play('sub',tick+3,low,2,.141);
                    for(let k=0;k<4;k++){
                        if(!full&&k%2)continue;
                        const ix=[0,2,1,3,2,1,3,0][(4*j+k+bar)%8];
                        play('pulse',tick+k*3,tones[ix]+(k===3&&lift?12:0),2.7,
                            (k%2?.048:.078)*(full?1:.76),k%2?-.56:.57);
                    }
                    if(lift)play('hat',tick+9,80,2,.046,-.49);
                }
                if(bar===14||bar===15||bar===31)
                    for(let tick=0;tick<stop;tick+=bar===14?6:3)
                        play('snare',tick,40,3,.06+.095*tick/stop,.12);
                if([4,12,16,24,28].includes(bar))play('air',0,80,29,.116,-.4);
            } else {
                // Three distinct waltz beats. Muted off-beat notes stay quieter than the tune.
                keys('bow',0,35,full?.049:.058);
                play('bass',0,low,full?17:28,.205,-.13);
                for(let j=0;j<6;j++){
                    const tick=j*6;
                    const ix=[0,2,1,3,2,1][j];
                    if(full||!(j%2))play('pluck',tick,tones[ix],5,.103-(j%2)*.035,j%2?-.51:.37);
                    if(lift)play('glass',tick+3,tones[(ix+2)%4]+12,3,.032,j%2?.44:-.36);
                }
                if(full){
                    play('kick',0,33,8,.182);
                    play('rim',12,64,5,.059,.4);
                    play('hat',24,72,5,.041,-.26);
                }
            }
            const line=melody[n];
            const voice=jazz?(bar>=12&&bar<16?'reed':'vibes'):
                        electro?(bar===12||bar===13||lift?'vowel':'lead'):(lift?'reed':'glass');
            for(let i=0;i<line.length;i+=3){
                const tick=line[i], pitch=line[i+1], length=line[i+2];
                if((jazz||electro)&&bar<2&&i%6)continue;
                play(voice,tick,pitch,length,voice==='vowel'?.224:voice==='reed'?.132:.158,.08);
                if(lift&&length>=8)play(jazz?'tines':electro?'lead':'glass',tick,pitch-12,length,.074,-.25);
            }
        }
        events.sort((a,b)=>a.time-b.time);
        return {track,duration,tempoMap,sections,measures,beats,rests,events};
    }
    const api={album,compose};
    root.PulseOriginalScore=api;
    if(typeof module!=='undefined')module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
