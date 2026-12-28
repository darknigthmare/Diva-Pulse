/* ART-05. Time comes from the chart. Sampling never depends on the preceding frame. */
(function(root){
    'use strict';
    const TAU = Math.PI * 2;
    const PROGRAMS = {
        lagune: {
            title: 'Lagune',
            description: 'Un travelling latéral suit les vagues. La lumière passe du turquoise au bleu nuit.',
            bars: 8, fill: [.32,.96], second: [.60,.77,1.0], source: [.58,-.83,-.75],
            wash: [2.8,3.8,1.25,1.15],
            // Yaw in degrees, radius, lens height and point of interest, in metres.
            framing: [[-25,9.3,2.52,1.35],[-9,8.2,2.25,1.44],[24,9.3,2.58,1.35],[8,8.5,2.2,1.43]]
        },
        braise: {
            title: 'Braise',
            description: 'Des plans bas se rapprochent par paliers. Un contre-jour corail relève les accents dorés.',
            bars: 4, fill: [.15,.98], second: [1,.60,.52], source: [-.74,-.70,-.58],
            wash: [2.1,1.95,1.48,1.62],
            framing: [[17,8.4,1.54,1.48],[6,6.8,1.38,1.57],[-19,8.6,2.13,1.56],[-11,7.1,1.49,1.58]]
        },
        aurore: {
            title: 'Aurore',
            description: 'Un mouvement de grue découvre les gradins. Le violet se fond dans une lumière vert pâle.',
            bars: 12, fill: [.25,.94], second: [.68,1,.84], source: [.24,-.94,-.53],
            wash: [2.55,3.38,.92,1.95],
            framing: [[-12,9.4,3.55,1.32],[19,8.5,5.75,1.10],[12,8.7,3.55,1.34],[-17,8.8,2.54,1.52]]
        }
    };
    const fraction = t => t-Math.floor(t);
    const mix = (a,b,t) => a+(b-a)*t;
    const smooth = t => t*t*(3-2*t);
    const clamp = t => Math.max(0,Math.min(1,t));

    function sample(id, look, beat, still=false){
        if(!Object.hasOwn(PROGRAMS,id)||!look?.key)return null;
        const program=PROGRAMS[id];
        const cycle=still||!Number.isFinite(beat)?0:fraction(beat/(program.bars*4));
        const phase=cycle*TAU;
        const blend=.5-.5*Math.cos(phase);
        const turn=Math.sin(phase);
        const key=look.key.map((v,i)=>mix(v,program.second[i],blend));
        const gain=look.gain*(1-.07*blend);
        const [x,y,z]=program.source;
        const source=[x+.14*turn,y,z-.09*blend];
        const [sx,sy,sz,power]=program.wash;
        const wash=[sx*Math.cos(phase*2),sy+.32*turn,sz+.48*Math.sin(phase*2),
            power*(1+.18*Math.cos(phase*4))];
        const position=cycle*4;
        const index=Math.min(3,Math.floor(position));
        const a=program.framing[index],b=program.framing[(index+1)%4];
        const t=position-index;
        // Hold the opening of a Braise shot for a beat, then ease towards the next mark.
        const ease=smooth(id==='braise'?clamp((t-.25)/.75):t);
        return {id, cycle, key, gain, source, wash, fill:program.fill,
            framing:a.map((v,i)=>mix(v,b[i],ease))};
    }

    function camera(frame,aspect,span){
        const [yaw,radius,height,aim]=frame;
        const angle=yaw*TAU/360;
        // The portrait viewport needs room for partners, including an outstretched arm.
        const extent=Math.max(0,Number.isFinite(span)?span:0);
        const width=Math.max(.35,Number.isFinite(aspect)?aspect:1);
        const distance=Math.max(radius,(extent+.95)/(.285*width)+extent*Math.abs(Math.sin(angle)));
        return {eye:[Math.sin(angle)*distance,height,Math.cos(angle)*distance],target:[0,aim,0]};
    }

    function circle(beat,aspect,span){
        const cycle=fraction((Number.isFinite(beat)?beat:0)/64);
        const angle=TAU*cycle;
        return camera([360*cycle,8.9,3.15+.48*Math.sin(2*angle),1.46],aspect,span);
    }

    const api={PROGRAMS, sample, camera, circle};
    if(typeof module==='object'&&module.exports)module.exports=api;
    root.PulseStageDirection=api;
})(typeof globalThis!=='undefined'?globalThis:this);
