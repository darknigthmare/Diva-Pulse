/* Statistics are derived from the completed take. No access to live input
 * state, no synthetic chain timings and no regrading of the performance. */
(function(root){
    'use strict';
    const C=root.PulseCore;
    const types={tap:'Frappe',hold:'Maintien',slide:'Glissé',chain:'Chaîne'};
    const ratings=['COOL','FINE','SAFE','SAD','MISS'];
    const empty=()=>({COOL:0,FINE:0,SAFE:0,SAD:0,MISS:0,count:0,errors:[]});
    const group=(from,to)=>({from,to,wrong:0,all:empty(),
        types:Object.fromEntries(Object.keys(types).map(type=>[type,empty()]))});
    function summarize(row){
        const {errors,...counts}=row;
        const {n,median,deviation,early,center,late}=C.timingStats(errors);
        const absolute=errors.map(Math.abs).sort((a,b)=>a-b);
        return {...counts,good:row.COOL+row.FINE,n,early,center,late,
            median:n?median:null,deviation:n?deviation:null,
            p90:n?absolute[Math.ceil(.9*n)-1]:null};
    }
    function finish(g){
        for(const [type,raw] of Object.entries(g.types))g.types[type]=summarize(raw);
        g.all=summarize(g.all);
        return g;
    }
    function analyze({chart,result,mode,song,practice}){
        const from=mode==='practice'?Math.max(0,practice?.from||0):0;
        const to=Math.max(from,Math.min(song.duration,mode==='practice'?practice?.to??song.duration:song.duration));
        const count=Math.max(1,Math.min(8,Math.ceil((to-from)/4)));
        const edge=i=>from+(to-from)*i/count;
        const summary=group(from,to),parts=Array.from({length:count},(_,i)=>group(edge(i),edge(i+1)));
        const notes=new Map(chart.notes.map(n=>[n.id,n]));
        for(const hit of result.log){
            const note=notes.get(hit.noteId);
            const time=note?note.time+(chart.offset||0):hit.time;
            const index=to>from&&Number.isFinite(time)?C.clamp(Math.floor((time-from)/(to-from)*count),0,count-1):0;
            const part=parts[index];
            if(hit.rating==='WRONG'){summary.wrong++;part.wrong++;continue}
            if(!note||!ratings.includes(hit.rating)||!Object.hasOwn(types,note.type))continue;
            for(const row of [summary.all,summary.types[note.type],part.all,part.types[note.type]]){
                row[hit.rating]++;row.count++;
                if(mode!=='autoplay'&&note.type!=='chain'&&hit.rating!=='MISS'&&Number.isFinite(hit.error))
                    row.errors.push(hit.error);
            }
        }
        return {summary:finish(summary),parts:parts.map(finish),holdBonus:result.holdBonus,mode};
    }
    function csv(data){
        // No song title or other free text is interpolated into spreadsheet cells.
        const lines=[['zone','debut_s','fin_s','geste','notes',...ratings,'WRONG','frappes_mesurees',
            'avance','centre','retard','mediane_ms','ecart_type_ms','p90_absolu_ms']];
        for(const [i,g] of [data.summary,...data.parts].entries()){
            for(const [type,r] of [['ensemble',g.all],...Object.entries(g.types)]){
                if(!r.count&&type!=='ensemble')continue;
                lines.push([i||'prise',g.from,g.to,type,r.count,...ratings.map(k=>r[k]),
                    type==='ensemble'?g.wrong:null,r.n,r.early,r.center,r.late,r.median,r.deviation,r.p90]);
            }
        }
        return lines.map(line=>line.map(v=>typeof v==='number'?Number(v.toFixed(5)):v).join(',')).join('\r\n')+'\r\n';
    }
    function panel(app,completion){
        const data=analyze(completion),{summary,parts}=data;
        const el=document.createElement('details');
        el.id='takeReport';el.open=true;
        el.innerHTML=`<summary>Passages et gestes</summary>
          <p>Les barres indiquent la part de COOL et FINE. Sélectionne un passage pour l’examiner.</p>
          <div class="take-chart" role="group" aria-label="Passages du morceau"></div>
          <h3 id="passageTitle" role="status"></h3>
          <div class="take-timing"></div>
          <table aria-label="Jugements par geste">
           <thead><tr><th>Geste</th><th>Notes</th><th>COOL<br>+ FINE</th><th>MISS</th><th>Médiane</th></tr></thead>
           <tbody></tbody>
          </table>
          <p class="take-notes"></p>
          <p>Un décalage négatif indique une frappe en avance. La zone centrale inclut ±5 ms. Les mesures de temps excluent les chaînes, les ratés, les erreurs sans cible et la lecture automatique.</p>
          <div class="buttons">
            <button type="button" id="rehearsePassage">Répéter ce passage à 75 %</button>
            <button type="button" id="takeCsv">Exporter le bilan CSV</button>
          </div>`;
        const select=s=>el.querySelector(s),buttons=[],chart=select('.take-chart'),bar=select('.take-timing');
        const rehearse=select('#rehearsePassage'),body=select('tbody');
        const records=[summary,...parts];
        const stamp=t=>app.formatTime(t);
        const span=g=>stamp(g.from)+' – '+stamp(g.to);
        const signed=n=>n===null?'—':(n>0?'+':'')+n.toLocaleString('fr-FR',{minimumFractionDigits:1,maximumFractionDigits:1});
        const share=r=>r.count?Math.round(100*r.good/r.count):null;
        let selected=0;
        for(const [i,g] of records.entries()){
            const b=document.createElement('button'),value=share(g.all);
            b.type='button';
            b.textContent=i?i:'Tout';
            b.style.setProperty('--good',(value??0)+'%');
            b.dataset.empty=String(!g.all.count);
            const description=(i?'Passage '+i+' · '+span(g):'Prise complète')+' · '+
                (value===null?'aucune note':value+' % de COOL et FINE');
            b.setAttribute('aria-label',description);b.title=description;
            b.onclick=()=>update(i);buttons.push(b);chart.append(b);
        }
        function update(i){
            selected=i;
            const g=records[i],r=g.all,p=share(r);
            buttons.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
            select('#passageTitle').textContent=(i?'Passage '+i+' · '+span(g):'Prise complète')+
                (p===null?' · aucune note':' · '+p+' % de COOL et FINE');
            bar.replaceChildren();
            if(r.n){
                const track=document.createElement('div'),labels=document.createElement('div');
                track.className='take-balance';track.setAttribute('aria-hidden','true');
                labels.className='take-key';
                for(const [name,count] of [['Avance',r.early],['Centre',r.center],['Retard',r.late]]){
                    const strip=document.createElement('i'),text=document.createElement('span');
                    strip.style.width=(100*count/r.n)+'%';text.textContent=name+' '+count;
                    track.append(strip);labels.append(text);
                }
                const sentence=document.createElement('p');
                sentence.textContent='Sur '+r.n+' frappe'+(r.n===1?' mesurée':'s mesurées')+
                    ', 90 % des écarts absolus sont de '+r.p90.toLocaleString('fr-FR',{maximumFractionDigits:2})+' ms ou moins.';
                bar.append(track,labels,sentence);
            }else{
                bar.textContent=data.mode==='autoplay'?'Lecture automatique. Aucun décalage mesuré.':'Aucune frappe mesurable ici.';
            }
            body.replaceChildren();
            for(const [type,row] of Object.entries(g.types)){
                if(!row.count)continue;
                const tr=body.insertRow(),th=document.createElement('th');
                th.scope='row';th.textContent=types[type];tr.dataset.gesture=type;tr.append(th);
                for(const v of [row.count,row.good,row.MISS,signed(row.median)])tr.insertCell().textContent=v;
            }
            select('table').hidden=!r.count;
            select('.take-notes').textContent='Erreurs sans cible (WRONG) · '+g.wrong+
                (i?'':'   /   Bonus de maintien · '+data.holdBonus+' pts');
            rehearse.hidden=!i||!r.count||!['play','practice'].includes(completion.mode)||g.to<=g.from;
        }
        rehearse.onclick=()=>{
            const g=records[selected],live=app.chart;
            if(!selected||!g.all.count||!completion.current()||app.song?.id!==completion.song.id||
               live?.id!==completion.chart.id||C.chartSignature(live)!==C.chartSignature(completion.chart)){
                app.toast('La partition a changé. Reviens à la bibliothèque pour relancer un entraînement.',true);return;
            }
            app.run(()=>app.startGame('practice',{from:g.from,to:g.to,rate:.75,loop:true,countClicks:true}),
                'Préparation du passage…');
        };
        select('#takeCsv').onclick=()=>root.PulseServices.download(csv(data),'diva-pulse-prise.csv','text/csv;charset=utf-8');
        update(0);
        return el;
    }
    const api={analyze,csv,panel};
    root.PulseTakeReport=api;
    if(typeof module==='object'&&module.exports)module.exports=api;
})(globalThis);
