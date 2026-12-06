// Démarrage NexGuard : récupère la dernière version publiée sur GitHub, puis lance le bot.
// Les fichiers .env, data/ et node_modules ne sont jamais touchés (ils ne sont pas suivis par git).
// Pour désactiver la mise à jour automatique : variable NEXGUARD_AUTO_UPDATE=0 dans le .env de l'hébergeur.
import {execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
try{if(typeof process.loadEnvFile==='function'&&existsSync('.env'))process.loadEnvFile('.env');}catch{}
const REPO=process.env.NEXGUARD_REPO||'https://github.com/bogossalessiocollab/NexGuard.git';
const BRANCH=process.env.NEXGUARD_BRANCH||'main';
if(process.env.NEXGUARD_AUTO_UPDATE!=='0'&&!process.env.NEXGUARD_SKIP_UPDATE){
 try{
  const git=(...a)=>execFileSync('git',a,{stdio:'inherit',timeout:120000});
  if(!existsSync('.git')){git('init','-q');git('remote','add','origin',REPO);}
  git('fetch','--depth','1','origin',BRANCH);
  git('reset','--hard','FETCH_HEAD');
  execFileSync('npm',['install','--omit=dev','--no-audit','--no-fund'],{stdio:'inherit',timeout:300000});
  console.log('[NexGuard] Code à jour depuis GitHub.');
 }catch(e){console.error('[NexGuard] Mise à jour GitHub impossible, démarrage avec la version déjà installée :',e.message);}
}
await import('./src/index.js');
