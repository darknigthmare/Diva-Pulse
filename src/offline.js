/* Explicit opt-in. Verification never reloads a view or tells a waiting
 * worker to take over an active game. The cache holds the shell only. */
(function(root){
    'use strict';
    function exchange(worker,type){
        return new Promise((resolve,reject)=>{
            const channel=new MessageChannel();
            const timer=setTimeout(()=>done(null),8000);
            function done(data){
                clearTimeout(timer);
                channel.port1.close();
                if(data?.build&&Array.isArray(data.missing))resolve(data);
                else reject(Error('Cache non vérifié. Reviens en ligne pour préparer les fichiers.'));
            }
            channel.port1.onmessage=event=>done(event.data);
            channel.port1.onmessageerror=()=>done(null);
            try{worker.postMessage({type},[channel.port2])}
            catch{done(null)}
        });
    }
    function installed(worker){
        if(!worker)return Promise.resolve();
        return new Promise((resolve,reject)=>{
            const timer=setTimeout(()=>stop('Vérification trop longue. Vérifie la connexion et réessaie.'),45000);
            function stop(message){
                clearTimeout(timer);
                worker.removeEventListener('statechange',changed);
                if(message)reject(Error(message));else resolve();
            }
            function changed(){
                if(['installed','activating','activated'].includes(worker.state))stop();
                else if(worker.state==='redundant')
                    stop('Fichiers incomplets ou espace insuffisant. La version active reste en place.');
            }
            worker.addEventListener('statechange',changed);
            changed();
        });
    }
    function install(app,$){
        const button=$('enableOffline'),text=$('offlineStatus');
        let service;
        try{service=navigator.serviceWorker}catch{/* The browser may isolate the frame or the local file. */}
        text.setAttribute('role','status');
        text.insertAdjacentHTML('afterend',
            '<div id="shellDetails" hidden><p id="offlineBuild"></p>'+
            '<div class="buttons"><button id="offlineAudit">Contrôler les fichiers</button>'+
            '<button id="offlineRepair" hidden>Réparer le cache</button></div></div>'+
            '<button id="installGame" hidden>Installer sur cet appareil</button>');
        const audit=$('offlineAudit'),repair=$('offlineRepair'),prompt=$('installGame');
        const details=$('shellDetails'),build=$('offlineBuild');
        const available=!!service&&root.isSecureContext&&/^https?:$/.test(location.protocol);
        const scope=available?new URL('./',location.href).href:null;
        const script=available?new URL('sw.js',scope).href:null;
        let running=false,installEvent=null,version=0,verified=false;
        const ours=r=>r?.scope===scope&&[r.active,r.installing,r.waiting].some(w=>w?.scriptURL===script);
        const monitored=new WeakSet();
        const show=(label,state)=>{
            text.textContent=label;text.dataset.state=state;
        };
        function monitor(r){
            if(monitored.has(r))return;
            monitored.add(r);
            r.addEventListener('updatefound',()=>{
                const worker=r.installing;
                if(!worker)return;
                installed(worker).then(()=>{
                    if(!running&&r.active&&worker!==r.active)pending();
                }).catch(err=>{if(!running)show(err.message,'error')});
            });
        }
        const pending=()=>show('Mise à jour vérifiée. Termine la partie, ferme tous les onglets du jeu puis rouvre-le.','waiting');
        function display(r,report){
            verified=!report.missing.length;
            prompt.hidden=!installEvent||!verified;
            const update=!!(r.waiting&&r.active);
            build.textContent=(update?'Mise à jour ':'Version ')+report.version+' · build '+report.build.slice(0,12)+
                ' · '+(report.count-report.missing.length)+'/'+report.count+' fichiers vérifiés.';
            build.dataset.hash=report.build;
            details.hidden=false;
            button.textContent='Rechercher une mise à jour';
            repair.hidden=!report.missing.length;
            if(report.missing.length){
                show('Cache incomplet. Reviens en ligne puis utilise « Réparer le cache ».','incomplete');
            }else if(update)pending();
            else show('Jeu prêt hors ligne. Les médias de la bibliothèque restent séparés du cache. Garde une copie .pulsebundle.','ready');
        }
        async function run(action){
            if(running)return;
            if(!available){
                show('Utilise le lanceur local ou une adresse HTTPS avec le dossier complet. Le HTML autonome reste jouable.','unavailable');
                return;
            }
            const ticket=++version;
            running=true;
            const focused=document.activeElement;
            for(const b of [button,audit,repair])b.disabled=true;
            show(action==='repair'?'Réparation des fichiers du jeu…':'Vérification des fichiers du jeu…','checking');
            try{
                let r=await service.getRegistration(scope);
                if(action==='prepare'){
                    if(ours(r)){
                        monitor(r);
                        if(!r.waiting&&!r.installing)await r.update();
                    }else{
                        if(r?.scope===scope)throw Error('Une autre application contrôle cette adresse. Utilise le lanceur du jeu.');
                        r=await service.register('./sw.js',{scope:'./',updateViaCache:'none'});
                    }
                }
                if(!ours(r))throw Error('Prépare le mode hors ligne avant le contrôle.');
                monitor(r);
                const candidate=r.installing;
                if(candidate)await installed(candidate);
                const worker=r.waiting||r.active||candidate;
                if(!worker||worker.scriptURL!==script)throw Error('Aucun cache prêt. Vérifie le dossier du jeu.');
                const report=await exchange(worker,action==='repair'?'PULSE_SHELL_REPAIR':'PULSE_SHELL_INFO');
                if(ticket===version)display(r,report);
            }catch(err){
                const help=action==='prepare'?' Vérifie la connexion ou le lanceur et réessaie.':'';
                show('Vérification impossible. '+err.message+help,'error');
                if(!details.hidden)repair.hidden=false;
            }finally{
                running=false;
                for(const b of [button,audit,repair])b.disabled=false;
                if(document.activeElement===document.body&&[button,audit,repair].includes(focused))
                    (focused.hidden?button:focused).focus({preventScroll:true});
            }
        }
        button.onclick=()=>run('prepare');
        audit.onclick=()=>run('audit');
        repair.onclick=()=>run('repair');
        if(!available)return;
        root.addEventListener('beforeinstallprompt',event=>{
            event.preventDefault();installEvent=event;prompt.hidden=!verified;
        });
        root.addEventListener('appinstalled',()=>{installEvent=null;prompt.hidden=true});
        prompt.onclick=async()=>{
            const ev=installEvent;
            if(!ev)return;
            try{
                installEvent=null;prompt.hidden=true;
                await ev.prompt();
                const choice=await ev.userChoice;
                app.toast(choice.outcome==='accepted'?'Installation acceptée sur cet appareil.':'Installation annulée.');
            }catch{app.toast('Installation indisponible. Utilise le menu du navigateur.',true)}
        };
        // Reopening an existing installation must also work in airplane mode.
        service.getRegistration(scope).then(async r=>{
            if(version||!ours(r))return;
            monitor(r);
            const worker=r.waiting||r.active;
            if(!worker)return;
            button.textContent='Rechercher une mise à jour';
            const report=await exchange(worker,'PULSE_SHELL_INFO');
            if(!version)display(r,report);
        }).catch(()=>{
            if(!version)show('Prépare le mode hors ligne pour vérifier les fichiers de cette version.','unknown');
        });
    }
    root.PulseOffline={install};
})(globalThis);
