/* ART-02. Build static V37 scenery in the original draw order.
 * The stage owns geometry, GPU resources and the per-frame animation. */
(function(root){
    'use strict';
    // Clip a finite eye-to-subject segment against an expanded box in world metres.
    // The margin includes one shoulder and the path from the sternum to the head.
    function crosses(bounds, eye, actor) {
        let start = 0, end = 1;
        for (let axis = 0; axis < 3; axis++) {
            const margin = axis === 1 ? 1.05 : .50;
            const low = bounds[axis] - margin, high = bounds[axis+3] + margin;
            const d = actor[axis] - eye[axis];
            if (Math.abs(d) < 1e-8) {
                if (eye[axis] < low || eye[axis] > high) return false;
                continue;
            }
            const a = (low - eye[axis]) / d, b = (high - eye[axis]) / d;
            start = Math.max(start, Math.min(a,b));
            end = Math.min(end, Math.max(a,b));
            if (start > end) return false;
        }
        return true;
    }

    function protect(stage, actors) {
        const {obstacles, eye} = stage;
        let count = 0;
        for (const obstacle of obstacles) {
            const hidden = !!actors && actors.some(actor => crosses(obstacle.bounds,eye,actor));
            if (hidden) count++;
            if (hidden === obstacle.hidden) continue;
            obstacle.hidden = hidden;
            for (const mesh of obstacle.parts) mesh.screened = hidden;
        }
        stage.screenedSets = count;
    }

    function mount(stage, id, preset, {node, add, quatEuler, rng}){
        if(root.PulseStageWorlds?.mount(stage,id,preset,{node,add,quatEuler,rng}))return;
        const r = node('environment'), m = (k, c, p, s, g = 0) => stage.mesh(r, k, c, p, s, g);
        stage.environment = r;
        stage.obstacles = [];
        stage.screenedSets = 0;
        // A speaker or tree has several meshes. Withdraw all of them at the same time.
        function assembled(name, bounds, index, parent=r) {
            stage.obstacles.push({name, bounds, parts:parent.children.slice(index), hidden:false});
        }
        stage.bars = [];
        stage.particles = [];
        stage.house=null;stage.classicAudience=[];stage.houseReport=null;
        stage.concertFX=add(r,node('concert-fx'));stage.beams=[];stage.lightsticks=[];
        if(id==='arena'||id==='rooftop'){
          for(let i=0;i<6;i++){const pivot=add(stage.concertFX,node('spotlight',[(i-2.5)*1.25,4.6,-3.3]));
            stage.mesh(pivot,'box','#283347',[0,0,0],[.3,.25,.35]);
            const beam=stage.mesh(pivot,'cone',i%2?preset.a:preset.b,[0,-2.5,0],[2.0,5,2.0],.8,.05);
            beam.material = 2;
            stage.beams.push({pivot,beam,index:i});
            const x = pivot.p[0];
            assembled('spot', [x-.24,4.35,-3.55,x+.24,4.9,-3.05], -1, stage.concertFX);
            assembled('cone', [x-1.6,-.4,-5.2,x+1.6,4.6,-1.7], -1, pivot);
          }
          for(let i=0;i<34;i++){const x=(i%17-8)*.5,z=3.8+Math.floor(i/17)*.7;
            const head=stage.mesh(stage.concertFX,'sphere','#131c30',[x,.22,z],[.35,.4,.32]);
            const stick=stage.mesh(stage.concertFX,'cylinder',i%3?preset.a:preset.b,[x+.15,.55,z],[.045,.45,.045],1.1);
            stage.lightsticks.push(stick);stage.classicAudience.push(head,stick);
          }
        }

        m('box', '#101425', [0, -.2, 0], [15, .25, 13]);
        m('cylinder', '#151e31', [0, -.06, 0], [7, .2, 6]);
        m('ring', preset.a, [0, .046, 0], [3.1, 1, 2.5], .45);
        m('ring', preset.b, [0, .05, 0], [3.6, 1, 2.9], .25);
        for (let i = -4; i <= 4; i++) {
            m('box', '#223449', [i * 1.4, -.065, 0], [.018, .01, 12], .2);
            m('box', '#223449', [0, -.063, i * 1.2], [13, .01, .015], .2);
        }
        if (id === 'arena') {
            const wall = r.children.length;
            m('box', '#0a1022', [0, 3, -4], [10, 5, .3]);
            m('ring', preset.a, [0, 3.1, -3.75], [2.4, 2.4, 2.4], .5).q = quatEuler(Math.PI / 2, 0, 0);
            m('ring', preset.b, [0, 3.1, -3.70], [1.85, 1.85, 1.85], .4).q = quatEuler(Math.PI / 2, 0, 0);
            for (let i = 0; i < 19; i++) {
                let b = m('box', i % 2 ? preset.a : preset.b, [(i - 9) * .45, 1.4, -3.5], [.19, 1, .12], .4);
                stage.bars.push(b);
            }
            assembled('wall', [-5.1,.2,-4.25,5.1,5.8,-3.34], wall);
            for (const side of [-1, 1]) {
                const speaker = r.children.length;
                m('box', '#292f41', [side * 4.25, 1.2, -1], [.8, 2.5, .65]);
                for (let i = 0; i < 3; i++)
                    m('sphere', '#0b101e', [side * 4.25, .45 + i * .75, -.65], [.60, .6, .10]);
                const x = 4.25 * side;
                assembled('speaker', [x-.45,-.08,-1.37,x+.45,2.50,-.50], speaker);
                m('box', preset.a, [side * 4.1, 4, -3], [.12, 3, .1], .8);
                assembled('pole', [side*4.1-.08,2.45,-3.1,side*4.1+.08,5.55,-2.9], -1);
            }
        }
        if (id === 'rooftop' || id === 'orbital') {
            const random = rng(514);
            for (let i = 0; i < 40; i++) {
                let h = 1 + random() * 7, x = (i - 20) * .65, z = -8 - random() * 9;
                const building = r.children.length;
                m('box', i % 2 ? '#172238' : '#202b49', [x, h / 2 - 1, z], [.6, h, .8]);
                if (i % 2 === 0)
                    for (let j = 0; j < 3; j++)
                        m('box', preset.a, [x, j + h / 3 - 1, z + .42], [.05, .10, .02], .7);
                assembled('building', [x-.31,-1,z-.43,x+.31,Math.max(h-1,2+h/3),z+.46], building);
            }
            const rail = r.children.length;
            m('box', '#37465f', [0, .4, -4.7], [11, .10, .12]);
            for (let i = -5; i <= 5; i++)
                m('box', '#29394d', [i, .15, -4.7], [.06, .5, .06]);
            assembled('rail', [-5.6,-.1,-4.8,5.6,.47,-4.6], rail);
        }
        if (id === 'sakura') {
            for (const side of [-1, 1]) {
                const tree = r.children.length;
                m('cylinder', '#805562', [side * 3.8, 1.4, -1.5], [.28, 3, .30]);
                for (let i = 0; i < 6; i++) {
                    let a = i / 6 * Math.PI * 2;
                    m('sphere', i % 2 ? '#d776af' : '#f4aecf', [side * 3.8 + Math.cos(a) * .8, 2.9 + Math.sin(a) * .4, -1.5 + Math.sin(i * 2) * .6], [1.7, 1, 1.4]);
                }
                const x = side*3.8, z = side*2.65;
                assembled('tree', [x-1.68,-.1,-2.85,x+1.68,3.83,-.15], tree);
                m('cylinder', '#334951', [side * 2.65, .22, 1.3], [.32, .5, .32]);
                m('sphere', '#f1c3b1', [side * 2.65, .60, 1.3], [.30, .4, .3], .6);
                assembled('lantern', [z-.18,-.05,1.1,z+.18,.81,1.5], -2);
            }
            for (let i = 0; i < 24; i++) {
                let p = m('sphere', i % 2 ? preset.a : '#e8d6ef', [0, 0, 0], [.055, .025, .025], .3);
                p.particle = i;
                stage.particles.push(p);
            }
        }
        if (id === 'orbital') {
            m('sphere', '#6c83bc', [4, 6, -12], [6, 6, 6], .1);
            let n = m('ring', preset.a, [4, 6, -12], [4.7, 4.7, 4.7], .4);
            n.q = quatEuler(.35, 0, .5);
            assembled('planet', [-1,1,-17,9,11,-7], -2);
            for (let i = 0; i < 30; i++)
                m('sphere', '#bacdfb', [Math.sin(i * 23) * 15, 2 + (i % 7), -9 - (i % 5)], [.05, .05, .05], .8);
        }
        for (const side of [-1, 1])
            for (let i = 0; i < 3; i++) {
                let beam = m('cylinder', i % 2 ? preset.a : preset.b, [side * (3 + i * .7), 3, -3], [.025, 6, .025], .8);
                beam.q = quatEuler(0, 0, side * (.20 + i * .08));
                const x = beam.p[0];
                assembled('strip', [x-1.14,0,-3.03,x+1.14,6,-2.97], -1);
            }
        stage.prepareInstances(r);
    }

    const layout = {mount, crosses, protect};
    if (typeof module !== 'undefined' && module.exports) module.exports = layout;
    root.PulseStageLayout = layout;
})(typeof globalThis !== 'undefined' ? globalThis : this);
