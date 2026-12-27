/* One local error at a time. Never retain the failed operation, files or stack. */
(function(root){
    'use strict';
    const $=id=>document.getElementById(id);
    const bounded=(value,max=1200)=>String(value??'').slice(0,max);
    function guidance(issue,store){
        if(store.invalidated)return 'La connexion au stockage est fermée. Garde cet onglet ouvert pour copier le diagnostic avant de relancer le jeu.';
        if(store.readOnly)return 'Cette fenêtre est en lecture seule. Ferme l’autre fenêtre du jeu, puis rouvre celle-ci pour modifier la bibliothèque.';
        if(issue.code==='QuotaExceededError')return 'Exporte une copie vérifiée puis libère de l’espace sur cet appareil. Conserve les originaux tant que la copie n’a pas été vérifiée.';
        if(issue.code==='NotAllowedError')return 'Vérifie les autorisations du navigateur puis relance la commande depuis le jeu.';
        if(issue.picker)return 'Vérifie le format et la taille du fichier. Choisis ensuite une copie saine dans le sélecteur.';
        if(issue.setting)return 'La valeur précédente reste active. Vérifie le stockage local avant de réessayer.';
        return 'Reviens à la commande pour corriger la saisie ou changer de fichier. Tu peux conserver le détail de cette erreur avant de reprendre.';
    }
    function install(app){
        const modal=$('modal'),bar=$('toastBar'),toast=$('toast'),open=$('issueOpen');
        const dialog=$('issueDialog'),result=$('issueResult'),detail=$('issueDetail');
        const retry=$('issueRetry'),backup=$('issueBackup'),last=$('lastIssue'),cancel=$('issueCancel');
        let timer,latest,current,working=false,returnId;
        function hide(){
            clearTimeout(timer);
            toast.hidden=true;
            open.hidden=true;
        }
        // Native modals make all other document controls inert, regardless of z-index.
        function place(){
            const host=modal.open?modal:document.body;
            if(bar.parentElement!==host)host.append(bar);
        }
        modal.addEventListener('close',place);
        function show(text,error,duration,context={}){
            clearTimeout(timer);
            place();
            toast.textContent=text;
            toast.className=error?'error':'';
            toast.hidden=false;
            open.hidden=!error||app.view==='game'&&!app.paused;
            if(error){
                latest={message:bounded(text),code:bounded(context.code||'Erreur',64),
                    title:bounded(context.title||'Action interrompue',110).replace(/…$/,''),
                    picker:context.picker,songId:context.songId,setting:context.setting,
                    focus:document.activeElement?.id};
                last.hidden=false;
            }
            timer=setTimeout(()=>{if(document.activeElement!==open)hide();},duration);
        }
        function valid(issue){
            if(!issue||app.busy||app.view==='game')return false;
            if(issue.picker)return !!$(issue.picker)&&app.song?.id===issue.songId;
            const s=issue.setting;
            return !!s&&!app.preferenceWrite&&!app.store.readOnly&&!app.store.invalidated&&
                app.settings[s.id]===s.previous&&s.value!==s.previous;
        }
        function busy(on){
            working=on;
            for(const b of dialog.querySelectorAll('button'))b.disabled=on&&b!==cancel;
            if(!on)cancel.hidden=true;
        }
        function inspect(){
            if(!latest||dialog.open)return;
            current=latest;
            returnId=document.activeElement===last?last.id:current.focus;
            const issue=current;
            $('issueTitle').textContent=issue.title;
            $('issueMessage').textContent=issue.message;
            $('issueAdvice').textContent=guidance(issue,app.store);
            result.textContent='';
            detail.value=['Diva Pulse '+root.PulseCore.VERSION,issue.title,
                issue.code+(issue.setting?' · '+issue.setting.id:''),issue.message].join('\n');
            retry.hidden=!valid(issue);
            retry.textContent=issue.picker?'Choisir un autre fichier':'Réessayer ce réglage';
            backup.hidden=app.view==='game'||app.store.invalidated||!app.exportBundle||!$('startupHelp').hidden;
            $('issueNote').hidden=backup.hidden;
            dialog.showModal();
            hide();
        }
        // A browser may restore the first button of an underlying dialog if
        // the opening toast has disappeared. Focus the editing field in the
        // same action, before a queued close event or a subsequent user click.
        function leave(){
            const target=returnId&&$(returnId);
            returnId=null;
            current=null;
            dialog.close();
            if(target?.isConnected&&!target.disabled)target.focus({preventScroll:true});
        }
        dialog.addEventListener('keydown',e=>{
            e.stopPropagation();
            if(e.key==='Escape'&&!e.isComposing){
                e.preventDefault();
                if(!working)leave();
            }
        });
        dialog.addEventListener('cancel',e=>{
            e.preventDefault();
            if(!working)leave();
        });
        dialog.addEventListener('close',()=>{
            if(dialog.open)return;
            current=null;
            if(returnId&&(document.activeElement===document.body||document.activeElement===modal))
                $(returnId)?.focus?.({preventScroll:true});
            returnId=null;
            detail.value='';
            for(const id of ['issueTitle','issueMessage','issueAdvice','issueResult'])$(id).textContent='';
        });
        open.onclick=last.onclick=inspect;
        $('issueBack').onclick=leave;
        $('issueDismiss').onclick=()=>{
            // The native close event is queued. Forget the visible diagnostic now.
            detail.value='';
            if(current===latest){
                latest=null;
                last.hidden=true;
                toast.textContent='';
                hide();
            }
            leave();
        };
        $('issueCopy').onclick=async()=>{
            const issue=current;
            try{
                await navigator.clipboard.writeText(detail.value);
                if(current===issue)result.textContent='Détail copié.';
            }catch{
                if(current!==issue)return;
                detail.focus();
                detail.select();
                result.textContent='Texte sélectionné. Copie-le avec le menu de ton appareil ou Ctrl+C.';
            }
        };
        cancel.onclick=()=>app.analysisAbort?.abort();
        backup.onclick=async()=>{
            if(app.busy||working)return;
            busy(true);
            cancel.hidden=false;
            result.textContent='Vérification des fichiers locaux…';
            try{
                const blob=await app.run(()=>app.exportBundle(),'Export de secours');
                result.textContent=blob?'Téléchargement demandé. Vérifie le fichier .pulsebundle reçu.':toast.textContent;
            }finally{busy(false);}
        };
        retry.onclick=async()=>{
            if(!valid(current)){
                result.textContent='La sélection ou le réglage a changé. Reviens à la commande.';
                retry.hidden=true;
                return;
            }
            if(current.picker){
                const input=$(current.picker);
                leave();
                input.click();
                return;
            }
            const {id,value}=current.setting;
            busy(true);
            try{
                await app.savePreferences({[id]:value});
            }catch(error){
                result.textContent='Réglage non enregistré. '+bounded(error.message);
                return;
            }finally{busy(false);}
            app.applySettings();
            const field=$(id);
            if(field.type==='checkbox')field.checked=value;
            else field.value=value;
            if(current===latest){latest=null;last.hidden=true;}
            leave();
            show(app.store.persistent?'Réglage enregistré.':'Réglage temporaire pour cette session.',false,4500);
        };
        function startup(error){
            console.error(error);
            modal.close();
            $('app').hidden=true;
            $('busy').hidden=true;
            $('startupHelp').hidden=false;
            $('startupRetry').onclick=()=>location.reload();
            $('startupRetry').focus();
            $('startupMessage').textContent=bounded(error.message);
            show(error.message,true,5000,{title:'Démarrage interrompu',code:error.name});
            hide();
            $('startupDetail').onclick=inspect;
            $('issueDismiss').hidden=true;
        }
        return {show,place,startup};
    }
    root.PulseNotices={install};
})(globalThis);
