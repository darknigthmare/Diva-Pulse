"""PER-03: real local download, integrity, abort and reopening a large library."""
from hashlib import sha256
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from project_http import check
from resource_probe import MIB, isolated_browser, observe, save_report


# Configurable real payload. Files are independent stereo PCM fixtures, not songs.
size = int(os.getenv('PULSE_CAPACITY_MIB', '256'))
if not 16 <= size <= 768 or size % 16:
    raise ValueError('PULSE_CAPACITY_MIB must be a multiple of 16 between 16 and 768')
report = dict(payloadMiB=size, media=size//16, chunkMiB=1)
SEED = """async count=>{
    const seed=a.songs.find(s=>s.builtin);
    for(let i=0;i<count;i++){
        const id='pcm-'+i,title='Mire '+(i+1),n=16*1048576;
        const bytes=new Uint8Array(n),data=new DataView(bytes.buffer);
        const tag=(i,s)=>bytes.set(new TextEncoder().encode(s),i);
        const u32=(i,x)=>data.setUint32(i,x,true),u16=(i,x)=>data.setUint16(i,x,true);
        tag(0,'RIFF');u32(4,n-8);tag(8,'WAVEfmt ');u32(16,16);
        u16(20,1);u16(22,2);u32(24,24000);u32(28,96000);u16(32,4);u16(34,16);
        tag(36,'data');u32(40,n-44);
        // Low-level decorrelated channel noise differentiates every file and every block.
        let state=17+i;
        for(let j=44;j<n;j+=4){
            state=(Math.imul(state,1664525)+1013904223)>>>0;
            bytes[j]=state>>>24;bytes[j+2]=(state>>>16)&255;
        }
        const blob=new Blob([bytes],{type:'audio/wav'});
        const song={...structuredClone(seed),id:'capacity-'+i,title,builtin:false,
            demoId:null,audioAsset:id,duration:(n-44)/96000};
        await a.store.atomic([['assets',{id,name:title+'.wav',kind:'audio',blob}],['songs',song]]);
        a.songs.push(song);
    }
    return a.songs.length;
}"""
INTERRUPT = """()=>{
    const el=document.getElementById('busyText');
    window.interrupted=null;
    const observer=new MutationObserver(()=>{
        if(!el.textContent.includes('Mio'))return;
        observer.disconnect();
        const button=document.getElementById('cancelAnalysis');
        interrupted=[button.hidden,el.textContent];
        button.click();
    });
    observer.observe(el,{childList:true});
}"""


def expected_blocks(path):
    # Independent verifier reads the file actually written by the download manager.
    with path.open('rb') as f:
        header = f.read(44)
        assert header[:8] == b'PULSEB25'
        raw = f.read(int.from_bytes(header[8:12],'little'))
        check('Header digest matches the exact downloaded manifest',sha256(raw).digest()==header[12:])
        meta = json.loads(raw)
        assert meta['version']==1 and meta['chunkSize']==MIB
        media = meta['library']['assets']
        assert len(media) == report['media']
        for row in media:
            assert row['size']==16*MIB and len(row['hashes'])==16
            for digest in row['hashes']:
                assert sha256(f.read(MIB)).hexdigest()==digest
        assert not f.read(1)
        return {row['name']:row['hashes'] for row in media}


with TemporaryDirectory() as temp, isolated_browser() as launch:
    p = launch()
    downloads = []
    p.on('download',lambda data: downloads.append(data.suggested_filename))
    before = p.evaluate(SEED,report['media'])
    check('All test media persisted in native IndexedDB',p.evaluate(
        "async n=>(await a.store.all('assets')).length===n",report['media']))
    # Avoid counting the seed allocations in the export or readback profile.
    p.context.close()
    p = launch()
    p.on('download',lambda data: downloads.append(data.suggested_filename))
    p.evaluate(INTERRUPT)
    p.click('#bundleExport25')
    p.wait_for_function('!a.busy && window.interrupted')
    check('Export cancelled at first block without download or success marker',p.evaluate(
        "a.analysisAbort.signal.aborted && !interrupted[0] && !a.lastBundleExport") and not downloads)
    path=Path(temp)/'capacity.pulsebundle'
    with observe(p,report,'download'):
        with p.expect_download() as save:
            p.click('#bundleExport25')
        save.value.save_as(path)
        p.wait_for_function('!a.busy && a.lastBundleExport')
    report['archiveBytes'] = path.stat().st_size
    known = expected_blocks(path)
    check('Independent SHA-256 verification of every media block',sum(map(len,known.values()))==size)
    p.evaluate(INTERRUPT)
    p.set_input_files('#backupInput',path)
    p.wait_for_function('!a.busy && window.interrupted')
    check('Reading cancelled before confirmation or mutation',p.evaluate("""n=>
        a.analysisAbort.signal.aborted && !interrupted[0] && !a.lastBundleRead &&
        !document.querySelector('#confirmRestore') && a.songs.length===n""",before))
    with observe(p,report,'review'):
        p.set_input_files('#backupInput',path)
        p.wait_for_selector('#confirmRestore')
    check('Real file is checked before any write',p.evaluate("""n=>
        a.lastBundleRead.bytes===n*1048576 && a.lastBundleRead.assets===n/16""",size))
    with observe(p,report,'restore'):
        p.click('#confirmRestore')
        p.wait_for_function("!a.busy")
    check('Confirmation remaps all songs and assets once',p.evaluate("""n=>
        a.songs.length===2*n && !document.getElementById('modal').open""",before))
    p.context.close()
    p = launch()
    with observe(p,report,'reopen'):
        outcome = p.evaluate("""async known=>{
            const songs=a.songs.filter(s=>s.id.startsWith('capacity-')||s.title.startsWith('Mire '));
            let verified=0;
            const media=new Set();
            for(const s of songs){
                const row=await a.store.get('assets',s.audioAsset);
                if(!row||row.name!==s.title+'.wav'||media.has(row.id))throw Error('Missing media '+s.title);
                media.add(row.id);
                const chunks=await PulseBundle.hashes(row.blob);
                if(JSON.stringify(chunks)!==JSON.stringify(known[row.name]))throw Error('Damaged '+s.title);
                verified+=chunks.length;
            }
            return {copies:songs.length,blocks:verified,unique:media.size};
        }""",known)
    check('Originals and restored copies survive full process restart with distinct IDs',
          outcome==dict(copies=size//8,blocks=2*size,unique=size//8))
    report['afterRestart']=outcome
    save_report(p,report,'archive-capacity.json')
    p.context.close()
