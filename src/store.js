import fs from 'node:fs';
const file = 'data/state.json';
let state = { guilds: {} };
try { state = JSON.parse(fs.readFileSync(file, 'utf8')); }
catch (e) {
 if (fs.existsSync(file)) {
  console.error('État NexGuard illisible :',e.message);
  try { state = JSON.parse(fs.readFileSync(file+'.bak','utf8')); console.warn('État restauré depuis la sauvegarde.'); }
  catch { console.error('Sauvegarde indisponible : ne pas écraser le fichier illisible.'); process.exit(1); }
 }
}
if (!state || typeof state!=='object' || !state.guilds || typeof state.guilds!=='object') state={guilds:{}};
export function getGuild(id) { return state.guilds[id] ??= {config:{}, warnings:{}, xp:{}, tickets:{}, joins:[]}; }
let pending=null;
function flush(){if(pending){clearTimeout(pending);pending=null;}fs.mkdirSync('data',{recursive:true});const temp=file+'.tmp';fs.writeFileSync(temp,JSON.stringify(state));
 // Sauvegarde du dernier état valide avant remplacement atomique.
 if(fs.existsSync(file)){
  try{JSON.parse(fs.readFileSync(file,'utf8'));fs.copyFileSync(file,file+'.bak');}
  catch(e){console.error('État existant illisible : écriture interrompue.',e.message);throw e;}
 }
 fs.renameSync(temp,file);}
/** Écrit l'état immédiatement (avant un redémarrage volontaire). */
export function saveNow(){flush();}
export function save(){if(!pending){pending=setTimeout(()=>{try{flush();}catch(e){console.error('Sauvegarde échouée:',e);}},500);pending.unref?.();}}
process.once('beforeExit',flush);
process.once('SIGINT',()=>{flush();process.exit(0);});
process.once('SIGTERM',()=>{flush();process.exit(0);});

