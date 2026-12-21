// NexGuard V30 — mise à jour automatique : toutes les 2 minutes (V32.1), le bot compare sa version à celle de GitHub.
// Si une nouvelle version existe, il sauvegarde tout puis s'arrête avec le code 1 : Wispbyte le relance,
// et le lanceur (index.js à la racine) récupère la nouvelle version avant de démarrer.
// Désactivation : NEXGUARD_AUTO_UPDATE=0 dans le .env de l'hébergeur.
import {execFile} from 'node:child_process';
import {existsSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {saveNow} from './store.js';

const BRANCH=process.env.NEXGUARD_BRANCH||'main';
const GUARD='data/.auto-update.json';
const run=(cmd,args)=>new Promise((res,rej)=>execFile(cmd,args,{timeout:30000},(e,out)=>e?rej(e):res(String(out).trim())));

/** Faut-il redémarrer ? Jamais deux fois pour le même commit en moins de 30 minutes (évite les boucles). */
export function shouldRestart(local,remote,guard,now=Date.now()){
 if(!local||!remote||!/^[0-9a-f]{40}$/.test(remote)||local===remote)return false;
 if(guard?.hash===remote&&now-guard.at<30*60000)return false;
 return true;
}
export async function checkForUpdate(){
 if(process.env.NEXGUARD_AUTO_UPDATE==='0'||!existsSync('.git'))return null;
 const local=await run('git',['rev-parse','HEAD']).catch(()=>null);
 const remote=(await run('git',['ls-remote','origin',`refs/heads/${BRANCH}`]).catch(()=>''))?.split(/\s/)[0];
 let guard=null;try{guard=JSON.parse(readFileSync(GUARD,'utf8'));}catch{}
 return {local,remote,restart:shouldRestart(local,remote,guard)};
}
let updating=false;
/** Vrai pendant l'installation d'une mise à jour : les commandes reçoivent un message d'attente. */
export function isUpdating(){return updating;}
export const UPDATING_MESSAGE='🔄 **Installation de la mise à jour de NexGuard…**\nLe bot redémarre dans quelques secondes. Réessaie ta commande dans **10 secondes** !';
const sh=(cmd,args,timeout=60000)=>new Promise((res,rej)=>execFile(cmd,args,{timeout},(e,out)=>e?rej(e):res(String(out).trim())));

/**
 * V32.1 : la nouvelle version est téléchargée PENDANT que le bot tourne (il répond « installation en cours »),
 * puis le bot redémarre en quelques secondes sans tout retélécharger.
 */
export async function installUpdate(remote){
 const before=existsSync('package.json')?readFileSync('package.json','utf8'):'';
 await sh('git',['fetch','--depth','1','origin',BRANCH]);
 await sh('git',['reset','--hard','FETCH_HEAD']);
 const after=existsSync('package.json')?readFileSync('package.json','utf8'):'';
 const deps=x=>{try{const j=JSON.parse(x);return JSON.stringify([j.dependencies||{},j.optionalDependencies||{}]);}catch{return x;}};
 if(deps(before)!==deps(after))await sh('npm',['install','--omit=dev','--no-audit','--no-fund'],240000);
 mkdirSync('data',{recursive:true});
 writeFileSync('data/.fast-boot.json',JSON.stringify({hash:remote,at:Date.now()}));
}

export const MIN_UPTIME_S=180;
/** Fichiers qui ne demandent pas de redémarrer le bot (site web, documentation, tests). */
export function needsRestart(files){
 const list=(files||[]).filter(Boolean);
 if(!list.length)return true;// on ne sait pas : on redémarre par prudence
 return list.some(f=>!/^(site\/|docs\/|tests\/|scripts\/|[^/]+\.md$|\.gitignore$|COMMANDES|INSTRUCTIONS|README)/.test(f));
}
/** Télécharge la nouvelle version et dit si elle touche au code du bot. */
async function codeChanged(){
 await sh('git',['fetch','--depth','1','origin',BRANCH]);
 const out=await sh('git',['diff','--name-only','HEAD','FETCH_HEAD']).catch(()=>'');
 const files=out.split('\n').map(x=>x.trim()).filter(Boolean);
 return {files,restart:needsRestart(files)};
}
export function startAutoUpdate(client,{everyMs=2*60000}={}){
 if(process.env.NEXGUARD_AUTO_UPDATE==='0')return null;
 const tick=async()=>{
  if(updating)return;
  // Wispbyte ne relance pas un bot qui s'arrête deux fois en moins d'une minute environ (protection anti-boucle) :
  // on attend donc au moins 3 minutes après un démarrage avant d'installer une nouvelle version.
  if(process.uptime()<MIN_UPTIME_S)return;
  const r=await checkForUpdate().catch(()=>null);if(!r?.restart)return;
  // Changement du site ou de la documentation seulement : on met les fichiers à jour SANS redémarrer le bot.
  const diff=await codeChanged().catch(()=>null);
  if(diff&&!diff.restart){
   await sh('git',['reset','--hard','FETCH_HEAD']).catch(()=>{});
   console.log(`[NexGuard] Mise à jour sans redémarrage (${diff.files.length} fichier(s) du site ou de la documentation).`);
   return;
  }
  updating=true;
  // Sécurité : quoi qu'il arrive, le bot redémarre au plus tard 90 s après le début de l'installation.
  setTimeout(()=>process.exit(1),90000);
  console.log(`[NexGuard] Nouvelle version sur GitHub (${r.remote.slice(0,7)}) : installation…`);
  try{client.user?.setPresence?.({activities:[{name:'🔄 Mise à jour en cours…',type:4,state:'🔄 Mise à jour en cours…'}]});}catch{}
  try{mkdirSync('data',{recursive:true});writeFileSync(GUARD,JSON.stringify({hash:r.remote,at:Date.now()}));}catch{}
  const t0=Date.now();
  try{await installUpdate(r.remote);console.log(`[NexGuard] Mise à jour téléchargée en ${((Date.now()-t0)/1000).toFixed(1)} s, redémarrage rapide.`);}
  catch(e){console.error('[NexGuard] Téléchargement en direct impossible, le lanceur s’en chargera :',e.message);}
  try{saveNow();}catch(e){console.error('Sauvegarde avant mise à jour :',e.message);}
  await new Promise(r=>setTimeout(r,1500));// laisse partir les derniers messages « installation en cours »
  await Promise.race([client.destroy().catch(()=>{}),new Promise(r=>setTimeout(r,3000))]);
  process.exit(1);// code 1 : Wispbyte relance le bot sur la nouvelle version
 };
 const timer=setInterval(()=>tick().catch(()=>{}),everyMs);timer.unref?.();
 setTimeout(()=>tick().catch(()=>{}),(MIN_UPTIME_S+5)*1000).unref?.();
 return timer;
}
