/* ART-01. Continuous profiles for the studio cast, measured in stage units.
 * The original joint origins and facial UV layout remain the animation contract. */
(function (root) {
    'use strict';
    const TAU = Math.PI * 2;
    const profiles = {
        head: [
            [-.318,.002,.003,.121],[-.308,.061,.075,.121],[-.29,.108,.122,.098],
            [-.237,.171,.189,.076],[-.168,.237,.239,.038],[-.08,.273,.264,.015],
            [-.038,.283,.274,.006],[.008,.29,.278,0],[.073,.29,.284,-.004],
            [.144,.277,.28,-.015],[.228,.233,.242,-.021],[.289,.166,.183,-.025],
            [.333,.091,.102,-.03],[.35,.002,.003,-.03]
        ],
        tunic: [
            [-.389,.231,.16],[-.381,.28,.19],[-.23,.243,.16],[-.142,.214,.15],
            [-.045,.22,.151],[.115,.258,.174,.009],[.233,.294,.206,.029],
            [.332,.287,.192,.019],[.43,.327,.16],[.475,.301,.145],
            [.514,.188,.128],[.532,.098,.094]
        ],
        yoke: [[-.123,.239,.116,.005],[-.086,.303,.162],[-.029,.318,.183],
            [.082,.304,.195],[.166,.275,.173],[.213,.257,.16]],
        thigh: [[-.63,.081,.09],[-.571,.093,.092],[-.49,.104,.104],[-.245,.132,.137],
            [-.09,.141,.15],[.036,.138,.146],[.093,.081,.089]],
        shin: [[-.604,.075,.092],[-.472,.075,.078],[-.37,.085,.092,-.008],
            [-.196,.109,.116,-.024],[-.105,.096,.105,-.015],[.008,.092,.093]],
        boot: [[-.56,.092,.101],[-.515,.099,.098],[-.409,.093,.104,-.009],
            [-.199,.117,.127,-.025],[-.058,.114,.122,-.012],[-.04,.113,.121,-.011]],
        trouser: [[-.535,.158,.18,.014],[-.519,.163,.183,.015],[-.436,.154,.166,.016],
            [-.203,.123,.14,-.018],[-.039,.111,.117,-.007],[.019,.111,.112]],
        jacket: [[-.205,.248,.18],[-.175,.296,.211],[-.06,.307,.221],
            [.193,.341,.245,.023],[.277,.341,.239,.026],[.437,.357,.182],
            [.501,.308,.181],[.544,.212,.149]],
        skirt: [[-.427,.429,.355],[-.397,.419,.348],[-.321,.406,.334],
            [-.195,.372,.283],[-.058,.323,.247],[.071,.299,.212],[.155,.249,.178]],
        sleeve: [[-.387,.098,.096],[-.36,.129,.124],[-.28,.151,.148],[-.109,.162,.169],
            [-.011,.141,.152],[.049,.108,.112],[.094,.036,.041]],
        forearm: [[-.374,.055,.049],[-.344,.054,.052],[-.185,.069,.073],
            [-.086,.082,.08],[-.013,.079,.078],[.018,.067,.071]],
        'hair-lock': [[-1,.001,.001,.10,.045],[-.95,.02,.005,.10,.043],
            [-.83,.062,.010,.09,.028],[-.62,.095,.012,.07,0],
            [-.37,.10,.015,.048,-.012],[-.12,.095,.014,.025,-.005],[0,.09,.013,0,0]],
        palm: [[-.13,.022,.012],[-.119,.041,.022],[-.081,.054,.025],
            [-.025,.05,.024],[.015,.035,.021]],
        finger: [[-1,.002,.002],[-.96,.041,.042],[-.85,.055,.055],
            [-.61,.062,.059],[-.48,.06,.062],[-.23,.067,.063],[0,.068,.066]],
        shoe: [[-.075,.105,.174,.003],[-.07,.119,.197,.003],[-.052,.12,.20,0],
            [-.021,.113,.187,.003],[.012,.094,.153,-.014],[.047,.063,.095,-.047],
            [.075,.045,.054,-.057]],
        leaf: [[-.5,.008,.008,0,.074],[-.27,.263,.14,0,.038],[-.05,.413,.225,.083],
            [.162,.494,.208,.067,-.02],[.352,.364,.152,.029],[.5,.009,.009]],
        lapel: [[-.5,.005,.006],[ -.32,.092,.036],[.06,.16,.043],[.31,.119,.038],[.5,.008,.008]],
        tie: [[-.5,.003,.004],[ -.4,.068,.012],[.25,.04,.016],[.5,.038,.015]],
        'coat-panel': [[-.5,.14,.026,.025],[-.46,.159,.035,.021],
            [-.12,.149,.032,.006],[.26,.126,.026,-.008],[.5,.11,.022,-.012]]
    };
    const keys = [...Object.keys(profiles), 'hair-cap'];
    const prepared = new Map();
    function prepare(name) {
        if (prepared.has(name)) return prepared.get(name);
        const source = profiles[name];
        const rows = source.map(row => Array.from({length:5}, (_,i) => row[i] || 0));
        const slopes = rows.map(() => [0,0,0,0,0]);
        // Monotone cubic Hermite derivatives prevent a narrow wrist or nose
        // profile from overshooting into an inverted section between samples.
        for (let col=1; col<5; col++) {
            for (let i=0; i<rows.length; i++) {
                if (!i) slopes[i][col]=(rows[1][col]-rows[0][col])/(rows[1][0]-rows[0][0]);
                else if (i===rows.length-1)
                    slopes[i][col]=(rows[i][col]-rows[i-1][col])/(rows[i][0]-rows[i-1][0]);
                else {
                    const h0=rows[i][0]-rows[i-1][0], h1=rows[i+1][0]-rows[i][0];
                    const d0=(rows[i][col]-rows[i-1][col])/h0, d1=(rows[i+1][col]-rows[i][col])/h1;
                    const w0=2*h1+h0, w1=h1+2*h0;
                    slopes[i][col]=d0*d1<=0 ? 0 : (w0+w1)/(w0/d0+w1/d1);
                }
            }
        }
        const model={rows,slopes};
        prepared.set(name,model);
        return model;
    }
    function rowAt(model,y) {
        const {rows,slopes}=model;
        let i=0;
        while(i<rows.length-2 && y>rows[i+1][0]) i++;
        const h=rows[i+1][0]-rows[i][0], t=(y-rows[i][0])/h, t2=t*t, t3=t2*t;
        return [y,...[1,2,3,4].map(col =>
            (2*t3-3*t2+1)*rows[i][col]+(t3-2*t2+t)*h*slopes[i][col]
            +(-2*t3+3*t2)*rows[i+1][col]+(t3-t2)*h*slopes[i+1][col])];
    }
    function surface(name,model,v,angle) {
        if (name==='hair-cap') {
            const hem=-.16+.31*Math.exp(-angle*angle/1.05);
            const polar=(1-v)*Math.acos((hem-.045)/.338)+.003;
            const flow=1+.006*Math.cos(angle*26+Math.sin(polar)*2)*Math.sin(polar);
            return [Math.sin(angle)*Math.sin(polar)*.318*flow,
                .045+.338*Math.cos(polar),-.020+Math.cos(angle)*Math.sin(polar)*.320*flow];
        }
        const rows=model.rows;
        const y=rows[0][0]+v*(rows.at(-1)[0]-rows[0][0]);
        const [,rx,rz,dz,dx]=rowAt(model,y);
        let fold=1;
        if(name==='skirt') fold+=.045*Math.cos(16*angle)*Math.min(1,Math.max(0,(.119-y)*3.2));
        if(name==='hair-lock') fold+=.014*Math.cos(8*angle+v*1.7)*Math.sin(v*Math.PI);
        let z=dz+rz*fold*Math.cos(angle);
        if(name==='head') {
            const gaussian=(cy,sy,ca,sa)=>Math.exp(-(((y-cy)/sy)**2)-((angle-ca)/sa)**2);
            z+=.018*gaussian(.005,.15,0,.15)+.04*gaussian(-.059,.037,0,.11);
            z+=.006*gaussian(-.148,.021,0,.25);
            for(const side of [-1,1]) {
                z-=.009*gaussian(.008,.05,side*.4,.21);
                z+=.016*gaussian(-.09,.07,side*.56,.25);
            }
        }
        return [dx+rx*fold*Math.sin(angle),y,z];
    }
    function shape(name,tier=0) {
        if(!keys.includes(name)||!Number.isInteger(tier)||tier<0||tier>2)
            throw Error('Sculpture de studio inconnue ou détail invalide.');
        const model=name==='hair-cap'?null:prepare(name);
        const radial=(name==='head'?[64,40,24]:name==='hair-cap'?[64,40,24]:
            name==='skirt'?[64,40,24]:name==='finger'?[10,8,6]:
            name==='hair-lock'?[18,12,8]:name==='palm'?[20,14,10]:[28,18,12])[tier];
        const subdivisions=(name==='finger'||name==='hair-lock'?[2,1,1]:[3,2,1])[tier];
        const samples=[];
        if(model) {
            const rows=model.rows, lo=rows[0][0],span=rows.at(-1)[0]-lo;
            for(let i=0;i<rows.length-1;i++)
                for(let j=0;j<subdivisions;j++) samples.push((rows[i][0]+(rows[i+1][0]-rows[i][0])*j/subdivisions-lo)/span);
            samples.push(1);
        }else {
            const count=[24,16,10][tier];
            for(let i=0;i<=count;i++)samples.push(i/count);
        }
        const positions=[],normals=[],uv=[],indices=[];
        const last=samples.length-1;
        for(let i=0;i<=last;i++)for(let j=0;j<=radial;j++) {
            const v=samples[i],angle=TAU*(j/radial-.5);
            const point=surface(name,model,v,angle);
            const l=surface(name,model,v,angle-.00001),r=surface(name,model,v,angle+.00001);
            const down=surface(name,model,Math.max(0,v-.00001),angle);
            const up=surface(name,model,Math.min(1,v+.00001),angle);
            const a=r.map((x,k)=>x-l[k]),b=up.map((x,k)=>x-down[k]);
            const normal=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
            const length=Math.hypot(...normal);
            positions.push(...point);
            normals.push(...normal.map(x=>x/length));
            uv.push(j/radial+(name==='head'?.45*Math.sin(angle)/TAU:0),1-v);
            const k=i*(radial+1)+j,next=k+radial+1;
            if(i<last&&j<radial)indices.push(k,k+1,next,next,k+1,next+1);
        }
        // Separate cap vertices preserve the sharp crease at sewn hems and soles.
        for(const row of [0,last]) {
            if(!row && (name==='skirt'||name==='hair-cap'))continue;
            const sign=row===0?-1:1,center=positions.length/3;
            const rim=Array.from({length:radial},(_,j)=>positions.slice((row*(radial+1)+j)*3,(row*(radial+1)+j)*3+3));
            const middle=[0,0,0];
            for(const point of rim)for(let k=0;k<3;k++)middle[k]+=point[k]/radial;
            positions.push(...middle);normals.push(0,sign,0);uv.push(.5,row===0?.97:.03);
            for(let j=0;j<radial;j++) {
                positions.push(...rim[j]);normals.push(0,sign,0);
                uv.push(.5+.4*Math.sin(j/radial*TAU),.5+.4*Math.cos(j/radial*TAU));
                const a=center+1+j,b=center+1+(j+1)%radial;
                if(row===0)indices.push(center,b,a);else indices.push(center,a,b);
            }
        }
        return {positions:new Float32Array(positions),normals:new Float32Array(normals),
            uv:new Float32Array(uv),indices:new Uint32Array(indices)};
    }
    function mesh(stage,key,tier=0) {
        const id='studio-sculpt-'+key+'-'+tier;
        if(!stage.geos.has(id)) {
            const geo=stage.upload(shape(key,tier));
            geo.studioSculpt=key;
            stage.geos.set(id,geo);
        }
        return stage.geos.get(id);
    }
    const api={keys,shape,mesh};
    root.PulseStudioGeometry=api;
    if(typeof module==='object'&&module.exports)module.exports=api;
})(globalThis);
