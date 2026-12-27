/* ART-01. The stage and all costumes share these profiles. In each row
 * height, half-width, depth, forward offset and lateral offset are in stage units. */
(function(root){
    'use strict';
    const TAU=Math.PI*2;
    const profiles={
        head:[
            [-.318,.002,.003,.121],[-.308,.061,.075,.121],[-.29,.108,.122,.098],
            [-.237,.171,.189,.076],[-.168,.237,.239,.038],[-.08,.273,.264,.015],
            [-.038,.283,.274,.006],[.008,.29,.278,0],[.073,.29,.284,-.004],
            [.144,.277,.28,-.015],[.228,.233,.242,-.021],[.289,.166,.183,-.025],
            [.333,.091,.102,-.03],[.35,.002,.003,-.03]
        ],
        tunic:[
            [-.389,.231,.16],[-.381,.28,.19],[-.23,.243,.16],[-.142,.214,.15],
            [-.045,.22,.151],[.115,.258,.174,.009],[.233,.294,.206,.029],
            [.332,.287,.192,.019],[.43,.327,.16],[.475,.301,.145],
            [.514,.188,.128],[.532,.098,.094]
        ],
        yoke:[
            [-.123,.239,.116,.005],[-.086,.303,.162],[-.029,.318,.183],
            [.082,.304,.195],[.166,.275,.173],[.213,.257,.16]
        ],
        thigh:[
            [-.63,.081,.09],[-.571,.093,.092],[-.49,.104,.104],[-.245,.132,.137],
            [-.09,.141,.15],[.036,.138,.146],[.093,.081,.089]
        ],
        shin:[
            [-.604,.075,.092],[-.472,.075,.078],[-.37,.085,.092,-.008],
            [-.196,.109,.116,-.024],[-.105,.096,.105,-.015],[.008,.092,.093]
        ],
        boot:[
            [-.56,.092,.101],[-.515,.099,.098],[-.409,.093,.104,-.009],
            [-.199,.117,.127,-.025],[-.058,.114,.122,-.012],[-.04,.113,.121,-.011]
        ],
        trouser:[
            [-.535,.158,.18,.014],[-.519,.163,.183,.015],[-.436,.154,.166,.016],
            [-.203,.123,.14,-.018],[-.039,.111,.117,-.007],[.019,.111,.112]
        ],
        jacket:[
            [-.205,.248,.18],[-.175,.296,.211],[-.06,.307,.221],
            [.193,.341,.245,.023],[.277,.341,.239,.026],[.437,.357,.182],
            [.501,.308,.181],[.544,.212,.149]
        ],
        skirt:[
            [-.427,.429,.355],[-.397,.419,.348],[-.321,.406,.334],
            [-.195,.372,.283],[-.058,.323,.247],[.071,.299,.212],[.155,.249,.178]
        ],
        sleeve:[
            [-.387,.098,.096],[-.36,.129,.124],[-.28,.151,.148],[-.109,.162,.169],
            [-.011,.141,.152],[.049,.108,.112],[.094,.036,.041]
        ],
        forearm:[
            [-.374,.055,.049],[-.344,.054,.052],[-.185,.069,.073],
            [-.086,.082,.08],[-.013,.079,.078],[.018,.067,.071]
        ],
        // A tapered swept lock starts at its root. The same geometry is
        // reflected with a rotation, so both normals and winding survive.
        curl:[
            [-.5,.008,.008,-.064,.202],[-.403,.101,.084,.013,.105],
            [-.281,.183,.152,.073,.023],[-.13,.221,.209,.093,-.012],
            [.066,.247,.199,.081,-.064],[.208,.214,.182,.034,-.062],
            [.409,.119,.117,-.003,-.021],[.5,.011,.01,0,0]
        ],
        leaf:[
            [-.5,.008,.008,0,.074],[-.27,.263,.14,0,.038],[-.05,.413,.225,.083],
            [.162,.494,.208,.067,-.02],[.352,.364,.152,.029],[.5,.009,.009]
        ]
    };
    function point(name,row,t){
        const [y,rx,rz,dz=0,dx=0]=row;
        const fold=name==='skirt'?1+.068*Math.cos(16*t)*Math.min(1,Math.max(0,(.119-y)*3.2)):1;
        const x=dx+rx*fold*Math.sin(t);
        const nose=name==='head'?.031*Math.exp(-((y+.054)**2)/.0019-t*t/.013):0;
        return [x,y,dz+rz*fold*Math.cos(t)+nose];
    }
    function shape(name,tier=0){
        const rows=profiles[name];
        if(!rows)throw Error('Profil de scène inconnu.');
        const segments=(name==='head'?[64,48,32]:name==='skirt'?[96,64,32]:[24,16,10])[tier];
        const positions=[],normals=[],uv=[],indices=[];
        const last=rows.length-1,span=rows[last][0]-rows[0][0];
        for(let i=0;i<rows.length;i++){
            for(let j=0;j<=segments;j++){
                const angle=TAU*(j/segments-.5);
                const p=point(name,rows[i],angle);
                const l=point(name,rows[i],angle-.00001);
                const r=point(name,rows[i],angle+.00001);
                const lower=point(name,rows[Math.max(0,i-1)],angle);
                const upper=point(name,rows[Math.min(last,i+1)],angle);
                const ux=r[0]-l[0],uz=r[2]-l[2];
                const vx=upper[0]-lower[0],vy=upper[1]-lower[1],vz=upper[2]-lower[2];
                const x=-uz*vy,y=uz*vx-ux*vz,z=ux*vy,length=Math.hypot(x,y,z);
                positions.push(...p);
                normals.push(x/length,y/length,z/length);
                // Assign more horizontal pixels to the expressive region.
                uv.push(j/segments+(name==='head'?.45*Math.sin(angle)/TAU:0),
                    (rows[last][0]-p[1])/span);
                const a=i*(segments+1)+j,b=a+segments+1;
                if(i<last&&j<segments)indices.push(a,a+1,b,b,a+1,b+1);
            }
        }
        // Duplicate the rim to keep a sharp normal where cloth turns under
        // a seam. A skirt stays open so feet and bent knees cannot intersect
        // an artificial disk sewn across the hem.
        for(const i of [0,last]){
            if(!i&&name==='skirt')continue;
            const sign=i===0?-1:1,center=positions.length/3;
            const [y,rx,rz,dz=0,dx=0]=rows[i];
            positions.push(dx,y,dz);
            normals.push(0,sign,0);
            uv.push(.5,i===0?.97:.03);
            for(let j=0;j<segments;j++){
                const k=3*(i*(segments+1)+j);
                positions.push(positions[k],y,positions[k+2]);
                normals.push(0,sign,0);
                uv.push(.5+.4*(positions[k]-dx)/rx,(i===0?.97:.03)+.022*(positions[k+2]-dz)/rz);
                const a=center+1+j,b=center+1+(j+1)%segments;
                if(i===0)indices.push(center,b,a);
                else indices.push(center,a,b);
            }
        }
        return {positions:new Float32Array(positions),normals:new Float32Array(normals),
            uv:new Float32Array(uv),indices:new Uint32Array(indices)};
    }
    function mesh(stage,key,tier=0){
        const id='performer-'+key+'-'+tier;
        if(!stage.geos.has(id)){
            const geo=stage.upload(shape(key,tier));
            geo.performer=key;
            stage.geos.set(id,geo);
        }
        return stage.geos.get(id);
    }
    const api={keys:Object.keys(profiles),shape,mesh};
    root.PulsePerformerGeometry=api;
    if(typeof module==='object'&&module.exports)module.exports=api;
})(globalThis);
