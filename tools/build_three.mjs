// Rebuild the pinned MIT library for an offline standalone document.
import { build } from 'esbuild';
import { readFile,writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const license=await readFile(new URL('../node_modules/three/LICENSE',import.meta.url),'utf8');
const pkg=JSON.parse(await readFile(new URL('../node_modules/three/package.json',import.meta.url),'utf8'));
if(pkg.version!=='0.188.0')throw Error('Three.js revision must match the reviewed release.');
await build({entryPoints:['vendor/three-entry.mjs'],bundle:true,format:'iife',globalName:'PulseThree',
    minify:true,target:'es2022',supported:{'template-literal':false},legalComments:'inline',banner:{js:'/*! Three.js '+pkg.version+'\n'+license+'\n*/'},outfile:'vendor/three-runtime.js'});
await writeFile('vendor/THREE-LICENSE.txt',license);
const record=JSON.parse(await readFile('vendor/three-source.json','utf8'));
record.runtimeSha256=createHash('sha256').update(await readFile('vendor/three-runtime.js')).digest('hex');
await writeFile('vendor/three-source.json',JSON.stringify(record,null,2)+'\n');
console.log('Pinned Three.js '+pkg.version+' bundled for offline use.');
