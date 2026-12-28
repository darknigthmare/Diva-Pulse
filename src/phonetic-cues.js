/* Local phone alignment import. Times in this module are on the guide clock.
 * No recording, transcript or label ever leaves the current document. */
(function(root){
    'use strict';
    const limit=10000;
    const round=t=>Math.round(t*1e6)/1e6;
    const groups={
        A:'A AA AE AH AX AXR AY AW a ɑ æ ɐ ʌ ɒ ɜ ɑ̃ aɪ aʊ',
        E:'E EH EY ER ɛ e ə œ ø ɛ̃ œ̃ ɚ ɝ eɪ',
        I:'I IH IX IY Y i ɪ j',
        O:'O AO OW OY o ɔ ɔ̃ oʊ ɔɪ',
        U:'U UH UW UX W u ʊ y w ɥ',
        MBP:'M EM B P m b p',
        FV:'F V f v',
        L:'L EL D T N EN TH DH l d t n ð θ',
        S:'S Z s z',
        CH:'CH SH JH ZH ʃ ʒ tʃ dʒ',
        REST:'REST SIL SP SPN PAU <sil> <eps> sil sp _ - #'
    };
    const dictionary=new Map();
    for(const [shape,labels] of Object.entries(groups)){
        for(const label of labels.split(' '))dictionary.set(label,shape);
        dictionary.set(shape,shape);
    }
    const neutral=new Set('K G NG R HH H Q DX NX k g ŋ r ʁ ɹ ɾ h ʔ'.split(' '));
    const rhubarb=new Map(Object.entries({A:'MBP',B:'S',C:'E',D:'A',E:'O',F:'U',G:'FV',H:'L',X:'REST'}));
    function shapeFor(label,format){
        if(typeof label!=='string'||label.length>160)throw Error('Étiquette phonétique invalide.');
        const value=label.trim().normalize('NFC');
        if(format==='rhubarb')return rhubarb.get(value);
        if(!value)return 'REST';
        const k=value.replace(/[012]$/,'').replace(/[ːˑ]$/,'');
        return dictionary.get(k)||(neutral.has(k)?'NEUTRAL':undefined);
    }
    function jsonIntervals(raw){
        let data;
        try{data=JSON.parse(raw);}catch{throw Error('Fichier JSON phonétique illisible.');}
        if(Array.isArray(data?.mouthCues)){
            if(data.mouthCues.length>limit)throw Error('Maximum de 10 000 repères.');
            return {format:'rhubarb',rows:data.mouthCues.map(c=>[c?.start,c?.end,c?.value])};
        }
        if(Array.isArray(data?.w)){
            const rows=[];
            for(const word of data.w){
                if(!Array.isArray(word?.w))throw Error('Alignement par phonèmes requis. Les mots seuls ne suffisent pas.');
                for(const p of word.w){
                    if(rows.length>=limit)throw Error('Maximum de 10 000 repères.');
                    if(typeof p?.d!=='number')throw Error('Durée de phonème manquante.');
                    rows.push([p.b,p.b+p.d,p.t]);
                }
            }
            return {format:'pocketsphinx',rows};
        }
        throw Error('Format JSON attendu · Rhubarb mouthCues ou PocketSphinx avec phonèmes.');
    }
    function textGrid(lines){
        const tiers=[];
        let tier=null,row=null;
        for(const line of lines){
            if(/^item\s*\[\d+\]\s*:/.test(line)){
                if(tiers.length>=64)throw Error('Trop de niveaux TextGrid.');
                tier={name:'',rows:[]};tiers.push(tier);row=null;
            }else if(tier){
                if(/^intervals\s*\[\d+\]\s*:/.test(line)){
                    row=[];tier.rows.push(row);continue;
                }
                const m=/^(name|class|xmin|xmax|text)\s*=\s*(.*)$/.exec(line);
                if(!m)continue;
                let v=m[2];
                if(m[1]==='xmin'||m[1]==='xmax'){
                    if(row)row[m[1]==='xmin'?0:1]=decimal(v);
                }else{
                    if(!/^"(?:[^"]|"")*"$/.test(v))throw Error('Étiquette TextGrid non délimitée.');
                    v=v.slice(1,-1).replaceAll('""','"');
                    if(m[1]==='text'&&row)row[2]=v;
                    else tier[m[1]]=v;
                }
            }
        }
        const intervals=tiers.filter(t=>t.class==='IntervalTier'&&t.rows.length);
        const phones=intervals.filter(t=>/(?:^|[^a-z])(?:ph(?:on(?:e|eme|ème)s?)?|ipa|sons?)(?:$|[^a-z])/i.test(t.name));
        const pool=phones.length?phones:intervals;
        if(pool.length!==1)throw Error('Conserver un seul niveau « phones » dans le TextGrid long.');
        return {format:'textgrid',rows:pool[0].rows};
    }
    function decimal(v){
        if(!/^(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:[eE][+-]?\d+)?$/.test(v))
            throw Error('Temps de repère illisible.');
        return Number(v.replace(',','.'));
    }
    function labels(lines,path){
        const pieces=lines.filter(line=>line&&!line.startsWith('#')).map(s=>s.split(/\s+/));
        if(pieces.length>limit)throw Error('Maximum de 10 000 repères.');
        if(pieces.length&&pieces.every(x=>x.length===2)){
            // Rhubarb TSV lists transitions and a final rest.
            if(pieces.at(-1)[1]!=='X')throw Error('Une piste TSV de transitions doit se terminer par X.');
            return {format:'rhubarb',rows:pieces.slice(0,-1).map(([time,label],i)=>
                [decimal(time),decimal(pieces[i+1][0]),label])};
        }
        if(pieces.some(row=>row.length!==3))throw Error('Trois colonnes attendues · début, fin et phonème.');
        const htk=/\.lab$/i.test(path)&&pieces.every(([a,b])=>/^\d+$/.test(a)&&/^\d+$/.test(b))
            &&pieces.some(([,b])=>+b>=100000);
        const scale=htk?1e-7:1;
        return {format:htk?'htk':'labels',rows:pieces.map(([a,b,label])=>[decimal(a)*scale,decimal(b)*scale,label])};
    }
    function parse(text,name=''){
        if(typeof text!=='string'||!text.trim()||text.length>2097152||text.includes('\0'))
            throw Error('Fichier de repères vide, binaire ou supérieur à 2 Mio.');
        const source=text.trim(),json=source.startsWith('{');
        const lines=json?[]:source.split(/\r\n?|\n/).map(x=>x.trim());
        if(lines.length>100000)throw Error('Fichier de repères trop long.');
        const {format,rows}=json?jsonIntervals(source):/TextGrid/.test(lines.slice(0,3).join(' '))?
            textGrid(lines):labels(lines,name);
        if(!rows.length||rows.length>limit)throw Error('De 1 à 10 000 repères attendus.');
        const cues=[],unknown=new Set();
        let previous=0,neutralCount=0,short=0;
        for(const [a,b,label] of rows){
            if(!Number.isFinite(a)||!Number.isFinite(b)||a<0||b<=a||b>7200)
                throw Error('Repère hors de la plage de deux heures.');
            const from=round(a),to=round(b);
            if(from<previous)throw Error('Repères superposés ou dans le désordre.');
            previous=to;
            const vowel=shapeFor(label,format);
            if(!vowel){unknown.add(label);continue;}
            if(vowel==='REST')continue;
            if(vowel==='NEUTRAL'){neutralCount++;continue;}
            if(to-from<.00999999){short++;continue;}
            cues.push({from,to,vowel,weight:1});
        }
        if(!cues.length)throw Error('Aucun repère visuel utilisable dans cette piste.');
        return {format,cues,unknown:[...unknown],neutralCount,short,duration:previous};
    }
    // Move one boundary in display frames, rather than silently moving
    // adjacent cues. The caller validates and reports any overlap.
    function step(cue,edge,direction,fps){
        if(!['from','to','both'].includes(edge)||![24,25,30,50,60].includes(fps)||
            ![-1,1].includes(direction))throw Error('Pas de correction invalide.');
        const moved={...cue};
        for(const k of ['from','to'])if(edge===k||edge==='both')
            moved[k]=Math.round((cue[k]+direction/fps)*1e12)/1e12;
        return moved;
    }
    const api={parse,shapeFor,step};
    root.PulsePhonetics=api;
    if(typeof module!=='undefined')module.exports=api;
})(globalThis);
