"""MMD-15. Rebuild previews from their private drafts after a GPU interruption."""
from project_http import project,check,OUT
from model_corpus import IMPORT

with project(1120,830) as p:
    p.set_default_timeout(45000)
    p.evaluate("""async()=>{
        window.a=PulseApp;window.s=a.stage;
        await a.showView('settings');
        s.previewLimit=[560,315];s.adaptiveRendering=false;
        window.waitLost=(gl)=>{
            const ext=gl.getExtension('WEBGL_lose_context');
            window.restore=()=>ext.restoreContext();
            return new Promise(resolve=>{
                gl.canvas.addEventListener('webglcontextlost',()=>resolve(true),{once:true});
                ext.loseContext();
            });
        };
    }""")
    p.evaluate(IMPORT,'orbite/Orbite.zip')
    p.evaluate("""async()=>{
        window.originalDuration=a.song.duration;
        window.source=JSON.stringify(a.song.scene);
        await a.openMMDDirector();
    }""")
    p.wait_for_function('!a.busy&&!dSpacing.disabled')
    p.evaluate("""()=>{
        dSpacing.value='2.75';dSpacing.dispatchEvent(new Event('change'));
        dPreview.click();
    }""")
    p.wait_for_function('!a.busy&&s.director?.config?.spacing===2.75')
    p.evaluate("""()=>{
        dTime.value='1.25';
        dTime.dispatchEvent(new Event('input'));
        window.expected=dPreviewCanvas.toDataURL();
        return waitLost(s.gl);
    }""")
    p.wait_for_function('!s.available')
    check('Director retains the edited spacing, cursor and unsaved state',
          p.evaluate("modal.open&&+dSpacing.value===2.75&&+dTime.value===1.25&&JSON.stringify(a.song.scene)===source"))
    p.evaluate('restore()')
    p.wait_for_function('s.available&&!a.sceneRestoring&&s.director?.models?.length===2')
    info=p.evaluate('[s.director.config.spacing,dTime.value,directorMessage.innerText,dPreviewCanvas.toDataURL()===expected,s.gl.getError()]')
    print('Director',info)
    check('Director redraws its draft, not the last published choreography',
          info[0]==2.75 and float(info[1])==1.25 and info[3] and info[4]==0 and
          p.evaluate("JSON.stringify(a.song.scene)===source&&!a.directorAudition?.playing"))
    p.evaluate("""async()=>{
        const prepare=a.prepareAudio.bind(a);
        await a.audio.init();await prepare();
        let entered;
        const reading=new Promise(resolve=>entered=resolve);
        a.prepareAudio=()=>{
            a.prepareAudio=prepare;
            return new Promise(resolve=>{window.finishRead=resolve;entered()});
        };
        dPlay.click();
        await reading;
        await waitLost(s.gl);
        finishRead();
    }""")
    p.wait_for_function('!a.busy&&!s.available')
    check('A late audio preparation cannot start the interrupted Director preview',
          p.evaluate("!a.directorAudition?.playing && !a.audio.playing"))
    p.evaluate('restore()')
    p.wait_for_function("s.available&&!a.sceneRestoring&&s.director?.config?.spacing===2.75")
    check('The restored Director preview waits for an explicit new listening command',
          p.evaluate("!a.directorAudition?.playing&&+dTime.value===1.25&&!a.audio.playing"))
    p.evaluate("a.closeModal()")
    p.wait_for_function('!modal.open&&s.director?.config?.spacing!==2.75')
    check('Sub-sample rounding in the audio buffer does not regenerate Auto Show',
          p.evaluate("a.song.duration===originalDuration&&JSON.stringify(a.song.scene)===source"))
    p.evaluate("""()=>{
        window.poseLog=[];
        const draw=PulseStage.Stage.prototype.render;
        PulseStage.Stage.prototype.render=function(t,bpm,args){
            const result=draw.call(this,t,bpm,args);
            if(this.canvas.id==='mdStage'){
                const actor=this.director?.models[0];
                const arm=actor?.bones.find(b=>b.name==='左腕');
                poseLog.push({time:t,pass:this.frame,generation:this.contextGeneration,
                    position:arm?.p,rotation:arm?.q,settings:[this.canvas.width,this.canvas.height,this.lod],
                    attachments:this.director?.accessories.length,eye:this.eye,draws:this.drawCalls,
                    key:actor?.sampledMotion?.boneTracks.get('左腕')?.find(k=>k.frame===37)?.pos});
            }
            return result;
        };
        openMotionDesk.click();
    }""")
    p.wait_for_function('!a.busy&&document.getElementById("mdFrame")&&!mdWorkspace.hidden')
    p.select_option('#mdName','左腕')
    p.fill('#mdFrame','37')
    p.locator('#mdFrame').press('Tab')
    p.fill('#md_pos1','1.25')
    p.fill('#md_rot2','24')
    p.click('#mdSet')
    p.wait_for_function('!mdSave.disabled')
    p.evaluate("""()=>{
        const gl=window.motionGL=mdStage.getContext('webgl2');
        gl.finish();
        return true;
    }""")
    p.wait_for_function('mdPreviewStatus.innerText===""&&poseLog.at(-1)?.key?.[1]===1.25')
    check('Frame 37 draws the privately edited left arm with the prop',p.evaluate(
        "poseLog.at(-1).time===37/30&&poseLog.at(-1).attachments===1&&poseLog.at(-1).position[1]===1.25"))
    p.evaluate("""()=>{
        window.first=mdStage.toDataURL();
        md_pos1.focus();md_pos1.value='1.75';
        return waitLost(motionGL);
    }""")
    p.wait_for_function('motionGL.isContextLost()')
    check('The private VMD preview identifies a context loss and leaves editing enabled',
          p.is_visible('#mdPreviewStatus') and '3D' in p.inner_text('#mdPreviewStatus') and
          p.is_enabled('#mdSet') and p.is_enabled('#mdSave'))
    p.evaluate('restore()')
    p.wait_for_function('!motionGL.isContextLost()&&poseLog.at(-1)?.generation>0 || mdPreviewStatus.innerText.includes("indisponible")')
    check('VMD preview returns to the exact same rendered pose and prop pixels',
          p.evaluate('mdStage.toDataURL()===first'))
    fields=p.evaluate("""()=>[+md_pos1.value,document.activeElement.id,mdName.value,+mdFrame.value,
              mdSave.disabled,JSON.stringify(a.song.scene)===source,motionGL.getError()]""")
    print("restored fields",fields)
    check('VMD draft, unsaved input, frame and selection survive the rebuild',
          fields==[1.75,'md_pos1','左腕',37,False,True,0])
    p.click('#mdUndo')
    check('Undo still reaches the pre-interruption original',
          p.is_enabled('#mdRedo') and p.is_disabled('#mdSave'))
    p.click('#mdLeave')
    p.wait_for_function('!modal.open')
    p.evaluate("a.openFaceTrack()")
    p.wait_for_function('a.actingDesk&&document.getElementById("faceCursor25")')
    p.evaluate("""()=>{
        faceGain25.value='1.7';faceGain25.dispatchEvent(new Event('input'));
        faceCursor25.value='1.25';faceCursor25.dispatchEvent(new Event('input'));
    }""")
    p.wait_for_function("""()=>s.faceTrack?.gain===1.7&&a.facePreviewTime===1.25&&
        s.director?.models[0].sampledFrame===37.5&&s.director.models[0].faceFrame?.index>=0&&
        faceStage25.getContext("2d").getImageData(310,131,1,1).data[3]===255""")
    p.evaluate("""()=>{
        window.portrait=faceStage25.toDataURL();
        return waitLost(s.gl);
    }""")
    p.evaluate('restore()')
    p.wait_for_function("s.available&&!a.sceneRestoring&&s.director?.models.length===2")
    p.wait_for_function("s.faceTrack?.gain===1.7&&s.director.models[0].faceFrame?.index>=0")
    check('Facial draft returns to the same portrait without publishing it',
          p.evaluate("""()=>faceStage25.toDataURL()===portrait&&a.facePreviewTime===1.25&&
              JSON.stringify(a.song.scene)===source&&s.gl.getError()===0"""))
    p.evaluate('a.closeModal()')
    p.evaluate("miRelay.click()")
    p.wait_for_function('!a.busy&&document.getElementById("miTogether")')
    p.evaluate('waitLost(miCanvas.getContext("webgl2"))')
    check('Losing the temporary preview invalidates its draw report without touching the chosen files',
          p.evaluate("""()=>!a.lastMMDPreview.rendered&&a.lastMMDPreview.interrupted&&miCanvas.hidden&&
              miMessage.innerText.includes('interrompu')&&miTogether.checked&&!miPreview.disabled&&
              JSON.stringify(a.song.scene)===source"""))
    p.evaluate('miPreview.click()')
    p.wait_for_function('!a.busy&&a.lastMMDPreview.rendered')
    check('Explicit retry returns the duo using a new context',
          p.evaluate("""()=>a.lastMMDPreview.members.length===2&&!miCanvas.hidden&&
              miCanvas.getContext('webgl2').getError()===0&&JSON.stringify(a.song.scene)===source"""))
    p.click('#miCancel')
    check('No interruption in any editor publishes the draft or changes the stored media',
          p.evaluate("""async()=>{
              const stored=await a.store.get('songs',a.song.id);
              return JSON.stringify(stored.scene)===source&&JSON.stringify(a.song.scene)===source&&
                  !modal.open&&!a.frameError;
          }"""))
