/* The full V37 studio retains the original silhouettes from the supplied
 * project. The separate Créations package omits this entire module. */
(function(root){
    'use strict';
    const AVATARS = [{ id: 'miku', name: 'MIKU', full: 'Hatsune Miku', hair: '#42dbcd', accent: '#29e5d1', style: 'twintails', outfit: 'skirt', skin: '#ffe5d4' }, { id: 'rin', name: 'RIN', full: 'Kagamine Rin', hair: '#ffd76b', accent: '#ffbc40', style: 'bow', outfit: 'shorts', skin: '#ffe7d7' }, { id: 'len', name: 'LEN', full: 'Kagamine Len', hair: '#ffe079', accent: '#ffce50', style: 'spikes', outfit: 'shorts', skin: '#ffe4ce' }, { id: 'luka', name: 'LUKA', full: 'Megurine Luka', hair: '#f2a6cf', accent: '#ed92ca', style: 'long', outfit: 'dress', skin: '#ffe5db' }, { id: 'kaito', name: 'KAITO', full: 'KAITO', hair: '#508ee5', accent: '#51a5ff', style: 'short', outfit: 'coat', skin: '#ffe6d2' }, { id: 'meiko', name: 'MEIKO', full: 'MEIKO', hair: '#874d46', accent: '#f36f80', style: 'bob', outfit: 'skirt', skin: '#ffe1c9' }];
    function rig(stage,id,costume,{node,add,quatEuler}){
        let a = AVATARS.find(a => a.id === id) || AVATARS[0], r = node(id), skin = a.skin, hair = a.hair, accent = a.accent, dark = costume === 'snow' ? '#f4f4ff' : costume === 'noir' ? '#17151f' : '#252839', cloth = costume === 'neon' ? '#253247' : costume === 'snow' ? '#f0f3ff' : costume === 'noir' ? '#30263c' : a.id === 'meiko' ? '#bb4259' : a.id === 'kaito' ? '#eff2ff' : '#c8d2e2';
        let body = add(r, node('hip', [0, 1.33, 0])), torso = add(body, node('torso', [0, .39, 0]));
        const m = (par, k, c, p, s, g = 0) => {
            const part = stage.mesh(par, k, c, p, s, g);
            if (c === skin) part.material = 1;
            return part;
        };
        m(torso, 'sphere', cloth, [0, .14, 0], [.65, .94, .38]);
        m(body, 'sphere', dark, [0, -.015, 0], [.64, .35, .37]);
        m(torso, 'cylinder', skin, [0, .67, 0], [.16, .25, .16]);
        let head = add(torso, node('head', [0, .91, .01]));
        m(head, 'sphere', skin, [0, 0, .02], [.56, .66, .52]);
        m(head, 'sphere', hair, [0, .105, -.055], [.61, .58, .53]);
        const eyes = [];
        for (const side of [-1, 1]) {
            m(head, 'sphere', skin, [side * .279, -.01, 0], [.08, .14, .07]);
            const white=m(head, 'sphere', '#fffaff', [side * .113, .005, .246], [.155, .135, .045]);
            const iris=m(head, 'sphere', a.accent, [side * .108, .004, .271], [.071, .107, .023]);
            const pupil=m(head, 'sphere', '#142438', [side * .109, .01, .284], [.032, .079, .012]);
            const glint=m(head, 'sphere', '#ffffff', [side * .094, .038, .293], [.023, .028, .008]);
            let lash = m(head, 'sphere', '#403142', [side * .115, .067, .261], [.175, .028, .025]);
            lash.q = quatEuler(0, 0, -side * .08);
            const cheek=m(head, 'sphere', '#f9a2ad', [side * .18, -.097, .236], [.091, .025, .015]);
            eyes.push({white,iris,pupil,glint,lash,cheek,side});
        }
        m(head, 'sphere', '#ffeede', [0, -.06, .286], [.038, .045, .037]);
        const mouth=m(head, 'sphere', '#965965', [0, -.14, .259], [.081, .014, .012]);
        for (let i = 0; i < 7; i++) {
            let fringe = m(head, 'cone', hair, [(i - 3) * .068, .139, .22], [.16, .34 + (i % 3) * .04, .115]);
            fringe.q = quatEuler(0, 0, Math.PI + (i - 3) * .06);
        }
        for (const side of [-1, 1]) {
            m(head, 'box', dark, [side * .309, .05, -.005], [.085, .18, .19]);
            m(head, 'box', accent, [side * .354, .051, .015], [.018, .12, .105], .5);
        }
        m(head, 'cylinder', dark, [-.237, -.083, .196], [.026, .22, .026]).q = quatEuler(.6, 0, -.95);
        m(head, 'sphere', dark, [-.13, -.137, .294], [.065, .04, .04]);
        const tails = [];
        if (a.style === 'twintails' || a.style === 'long') {
            for (const side of [-1, 1]) {
                let t = add(head, node('hair-tail', [side * (a.style === 'long' ? .20 : .30), .16, -.10]));
                tails.push(t);
                m(t, 'box', accent, [0, 0, 0], [.13, .13, .16], .2);
                for (let i = 0; i < 3; i++) {
                    let seg = add(t, node('hair-segment', [side * .065, -.31, -.04]));
                    m(seg, 'sphere', hair, [0, -.21, 0], [.24 - i * .03, .79 - i * .07, .21]);
                    t = seg;
                }
            }
        }
        if (['bob', 'short', 'spikes', 'bow'].includes(a.style)) {
            for (const side of [-1, 1]) {
                m(head, 'sphere', hair, [side * .22, -.04, -.1], [.21, a.style === 'bob' ? .53 : .32, .39]);
            }
            if (a.style === 'spikes')
                for (let i = 0; i < 6; i++) {
                    let n = m(head, 'cone', hair, [(i - 2.5) * .09, .37, -.04], [.17, .4, .16]);
                    n.q = quatEuler(0, 0, (2.5 - i) * .2);
                }
            if (a.style === 'bow') {
                for (const side of [-1, 1]) {
                    let n = m(head, 'sphere', '#faf7ef', [side * .14, .42, .04], [.34, .17, .15]);
                    n.q = quatEuler(0, 0, side * .50);
                }
                m(head, 'sphere', '#ffffff', [0, .4, .055], [.11, .14, .12]);
            }
        }
        if (a.outfit === 'skirt' || a.outfit === 'dress' || costume === 'snow') {
            let skirt = m(body, 'cone', dark, [0, -.16, 0], [.97, a.outfit === 'dress' ? .65 : .43, .70]);
            skirt.q = quatEuler(0, 0, 0);
            m(body, 'cylinder', accent, [0, -.36, 0], [.97, .035, .70], .25);
        }
        if (a.outfit === 'coat') {
            for (const side of [-1, 1])
                m(body, 'box', cloth, [side * .23, -.34, -.1], [.27, .9, .22]);
            m(torso, 'box', accent, [0, .58, .215], [.6, .14, .08]);
            m(torso, 'box', accent, [-.25, .16, .237], [.15, .76, .04]);
        }
        if (a.outfit !== 'coat') {
            m(torso, 'cone', accent, [0, .26, .222], [.13, .52, .03], costume === 'neon' ? .5 : 0).q = quatEuler(Math.PI, 0, 0);
            m(torso, 'box', accent, [0, -.27, .02], [.65, .065, .40], .25);
        }
        const arms = [], legs = [];
        for (const side of [-1, 1]) {
            let shoulder = add(torso, node('arm', [side * .36, .43, 0]));
            arms.push(shoulder);
            m(shoulder, 'sphere', cloth, [0, -.06, 0], [.25, .29, .29]);
            m(shoulder, 'cylinder', skin, [0, -.25, 0], [.15, .45, .15]);
            let elbow = add(shoulder, node('elbow', [0, -.45, 0]));
            shoulder.elbow = elbow;
            m(elbow, 'sphere', skin, [0, 0, 0], [.16, .16, .16]);
            m(elbow, 'cylinder', a.id === 'miku' || costume === 'noir' ? dark : skin, [0, -.2, 0], [.17, .40, .17]);
            m(elbow, 'box', accent, [0, -.35, .025], [.19, .075, .20], .3);
            m(elbow, 'sphere', skin, [0, -.45, .01], [.15, .20, .10]);
            let hip = add(body, node('leg', [side * .185, -.10, 0]));
            legs.push(hip);
            if (a.outfit === 'shorts')
                m(hip, 'cylinder', dark, [0, -.15, 0], [.29, .39, .30]);
            m(hip, 'cylinder', skin, [0, -.32, 0], [.215, .65, .215]);
            let knee = add(hip, node('knee', [0, -.60, 0]));
            hip.knee = knee;
            m(knee, 'sphere', skin, [0, 0, 0], [.21, .20, .21]);
            m(knee, 'cylinder', a.id === 'luka' ? skin : dark, [0, -.29, 0], [.20, .58, .22]);
            knee.shoe=m(knee, 'sphere', dark, [0, -.57, .08], [.245, .15, .40]);
            m(knee, 'box', accent, [0, -.49, .184], [.16, .04, .045], .25);
        }
        if (costume === 'neon')
            for (const side of [-1, 1])
                m(torso, 'box', accent, [side * .28, .27, .20], [.047, .47, .027], .8);
        if (costume === 'snow')
            m(torso, 'sphere', '#ffffff', [0, .61, .02], [.73, .20, .47]);
        if (costume === 'noir') {
            m(head, 'cylinder', dark, [0, .35, 0], [.85, .075, .65]);
            m(head, 'cylinder', dark, [0, .46, 0], [.48, .23, .40]);
            m(head, 'cylinder', accent, [0, .385, 0], [.49, .04, .41], .2);
        }
        r.parts = { body, torso, head, arms, legs, tails, eyes, mouth };r.baseX=r.p[0];
        r.avatar = a;
        return r;
    }
    function flat(g,scene,i,cast,phase,swing,accent){
        // Stylized stage mannequin with separate limbs and hair, not official art.
        g.strokeStyle='#192b42';g.lineWidth=20;for(const side of [-1,1]){g.beginPath();g.moveTo(side*15,-100);g.lineTo(side*(18+swing*10),-52);g.lineTo(side*27,0);g.stroke();g.strokeStyle=accent;g.lineWidth=3;g.beginPath();g.moveTo(side*27,-4);g.lineTo(side*40,-4);g.stroke();g.strokeStyle='#192b42';g.lineWidth=20;}
        g.fillStyle=scene.costumes?.[i]==='snow'?'#d5e2ec':'#1b3048';g.beginPath();g.moveTo(-23,-175);g.lineTo(23,-175);g.lineTo(22,-125);g.lineTo(39,-94);g.lineTo(-39,-94);g.lineTo(-22,-125);g.closePath();g.fill();g.strokeStyle=accent;g.lineWidth=3;g.beginPath();g.moveTo(-38,-96);g.lineTo(38,-96);g.stroke();
        g.strokeStyle='#cfbaca';g.lineWidth=12;for(const side of [-1,1]){g.beginPath();g.moveTo(side*24,-167);g.lineTo(side*(43+Math.sin(phase+i)*8),-137-side*swing*30);g.lineTo(side*55,-153-side*swing*65);g.stroke();}
        g.fillStyle='#e0c9d1';g.beginPath();g.ellipse(0,-201,23,29,0,0,Math.PI*2);g.fill();g.fillStyle=accent;g.beginPath();g.ellipse(0,-213,25,21,0,Math.PI,Math.PI*2);g.lineTo(24,-202);g.lineTo(12,-217);g.lineTo(4,-199);g.lineTo(-8,-216);g.lineTo(-21,-201);g.closePath();g.fill();
        if(['miku','luka'].includes(cast[i]))for(const side of [-1,1]){g.fillStyle=accent;g.beginPath();g.moveTo(side*21,-210);g.bezierCurveTo(side*54,-189,side*(43+swing*20),-139,side*36,-99);g.lineTo(side*27,-112);g.bezierCurveTo(side*29,-155,side*25,-181,side*18,-195);g.closePath();g.fill();}
        g.fillStyle='#10263c';for(const side of [-1,1]){g.beginPath();g.ellipse(side*8,-201,3,5,0,0,Math.PI*2);g.fill();}g.strokeStyle='#97687d';g.lineWidth=1.5;g.beginPath();g.arc(0,-191,4,0,Math.PI);g.stroke();
    }
    const api={cast:AVATARS,rig,flat};
    root.PulseStudioRoster=api;
    if(typeof module==='object'&&module.exports)module.exports=api;
})(globalThis);
