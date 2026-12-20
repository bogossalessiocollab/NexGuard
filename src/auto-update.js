// NexGuard V30 — mise à jour automatique : toutes les 10 minutes, le bot compare sa version à celle de GitHub.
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
export function startAutoUpdate(client,{everyMs=10*60000}={}){
 if(process.env.NEXGUARD_AUTO_UPDATE==='0')return null;
 const tick=async()=>{
  const r=await checkForUpdate().catch(()=>null);if(!r?.restart)return;
  console.log(`[NexGuard] Nouvelle version sur GitHub (${r.remote.slice(0,7)}) : redémarrage pour l’installer.`);
  try{mkdirSync('data',{recursive:true});writeFileSync(GUARD,JSON.stringify({hash:r.remote,at:Date.now()}));}catch{}
  try{saveNow();}catch(e){console.error('Sauvegarde avant mise à jour :',e.message);}
  try{await client.destroy();}catch{}
  process.exit(1);// code 1 : Wispbyte relance le bot, qui installe la nouvelle version
 };
 const timer=setInterval(()=>tick().catch(()=>{}),everyMs);timer.unref?.();
 setTimeout(()=>tick().catch(()=>{}),60000).unref?.();
 return timer;
}
