/* MAP-07. User-specified, openly licensed timing catalogs only. Local search.
 * Nothing is requested on startup and no title, media or fingerprint is sent.
 */
(function(root){
    'use strict';
    const licenses=['CC0-1.0','CC-BY-4.0','CC-BY-SA-4.0'];
    const limit=4*1048576;
    function endpoint(value) {
        const url=new URL(value);
        const local=['127.0.0.1','[::1]','localhost'].includes(url.hostname);
        if ((url.protocol!=='https:' && !(local && url.protocol==='http:')) ||
            url.username || url.password || url.search || url.hash || url.href.length>2048 ||
            !/\.pulsecharts$/i.test(url.pathname))
            throw Error('Indique un lien HTTPS direct vers un fichier .pulsecharts sans paramètres ni identifiants.');
        return url.href;
    }
    function parse(raw,url) {
        const C=root.PulseCore;
        const pack=C.validateCatalog(raw);
        if(!pack.entries.length)throw Error('Le catalogue est vide.');
        const publication=endpoint(url);
        for (const [i,e] of pack.entries.entries()){
            const license=raw.entries[i].license;
            if(!licenses.includes(license) || !e.author.trim() || !String(raw.entries[i].edition||'').trim())
                throw Error('Entrée '+(i+1)+' · Auteur, édition et licence CC0-1.0, CC-BY-4.0 ou CC-BY-SA-4.0 requis.');
            if(e.charts.some(c=>c.scene||c.audioAsset||c.videoAsset||c.audio||c.lyrics))
                throw Error('Le catalogue distant est réservé aux données de jeu sans médias, paroles ou scène.');
            e.license=license;
            e.sourceUrl=publication;
            e.remote=true;
        }
        return pack;
    }
    async function read(response) {
        if(!response.ok||!response.body)throw Error('Catalogue inaccessible. Vérifie le lien ou importe un fichier local.');
        if(Number(response.headers.get('content-length'))>limit)throw Error('Catalogue en ligne limité à 4 Mio.');
        const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
        let total=0,text='';
        try{
            for(;;){
                const {done,value}=await reader.read();
                if(done)break;
                total+=value.byteLength;
                if(total>limit)throw Error('Catalogue en ligne limité à 4 Mio.');
                text+=decoder.decode(value,{stream:true});
            }
            return JSON.parse(text+decoder.decode());
        } finally {await reader.cancel().catch(()=>{});}
    }
    function controls(app) {
        const $=id=>document.getElementById(id);
        const host=$('catalogImport').parentElement;
        host.insertAdjacentHTML('afterend',`<details class="catalog-source">
            <summary>Consulter un catalogue partagé</summary>
            <p>Colle le lien d’un catalogue autorisé de partitions. La recherche se fait ici. Seul le fichier demandé est téléchargé, sans transmettre ton audio, ton titre ou tes empreintes.</p>
            <label>Adresse HTTPS du fichier .pulsecharts<input type="url" autocomplete="off" id="catalogURL" placeholder="https://…/concert.pulsecharts"></label>
            <label class="check"><input type="checkbox" id="catalogPermission">J’ai vérifié la source et les droits des partitions.</label>
            <div class="buttons"><button id="catalogFetch">Consulter</button><button id="catalogAbort" hidden>Annuler</button></div>
            <p id="catalogSourceStatus" role="status"></p><div class="audit-list" id="catalogRemote"></div>
            </details>`);
        const button=$('catalogFetch'),cancel=$('catalogAbort'),status=$('catalogSourceStatus'),list=$('catalogRemote');
        const owner=app.song,modal=$('modal');
        button.onclick=async()=>{
            if(!$('catalogPermission').checked){status.textContent='Vérifie les droits avant de consulter ce catalogue.';return;}
            const control=new AbortController();
            const abort=()=>control.abort();
            cancel.onclick=abort;
            button.disabled=true;cancel.hidden=false;
            modal.addEventListener('close',abort,{once:true});
            const timer=setTimeout(abort,15000);
            list.replaceChildren();status.textContent='Lecture du catalogue…';
            try {
                const url=endpoint($('catalogURL').value);
                const response=await fetch(url,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
                    cache:'no-store',signal:control.signal});
                const pack=parse(await read(response),url);
                if(!button.isConnected||!modal.open||owner!==app.song||control.signal.aborted)return;
                status.textContent=pack.title+' · '+pack.entries.length+' entrée(s). Vérifie les licences avant de conserver ce catalogue.';
                const search=document.createElement('input');
                search.type='search';search.placeholder='Filtrer par titre, artiste, édition';
                search.setAttribute('aria-label','Rechercher dans le catalogue partagé');
                const matches=document.createElement('div'),save=document.createElement('button');
                matches.className='catalog-list';
                const draw=()=>{
                    const C=root.PulseCore,q=C.normalizeTitle(search.value);
                    matches.replaceChildren();
                    for(const e of pack.entries){
                        if(!C.normalizeTitle([e.title,e.artist,e.edition,e.author].join(' ')).includes(q))continue;
                        const row=document.createElement('p');
                        row.textContent=[e.title,e.edition,e.author,e.license,C.matchCatalog(e,owner).reason].join(' · ');
                        matches.append(row);
                    }
                    if(!matches.childElementCount)matches.textContent='Aucun résultat. Essaie un autre titre.';
                };
                search.oninput=draw;
                draw();
                save.textContent='Conserver ce catalogue hors ligne';
                save.onclick=()=>app.run(async()=>{
                    if(!button.isConnected || !$('catalogPermission').checked)throw Error('Confirme les droits du catalogue.');
                    const state={id:'v4-catalog',entries:root.PulseCore.mergeCatalog(app.catalogState.entries,pack.entries).entries};
                    await app.store.put('settings',state);
                    app.catalogState=state;
                    if(button.isConnected&&modal.open)app.catalogDialog();
                    app.toast('Catalogue enregistré. Examine une entrée pour choisir les partitions à ajouter.');
                },'Enregistrement local du catalogue…');
                list.append(search,matches,save);
            } catch(e){
                status.textContent=control.signal.aborted?'Lecture interrompue. Réessaie ou importe le fichier localement.':
                    'Catalogue non enregistré. '+e.message;
            } finally {
                clearTimeout(timer);
                modal.removeEventListener('close',abort);
                button.disabled=false;cancel.hidden=true;
            }
        };
    }
    const api={endpoint,parse,read,controls};
    root.PulseChartSource=api;
    if(typeof module!=='undefined')module.exports=api;
})(globalThis);
