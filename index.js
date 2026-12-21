// Démarrage NexGuard : récupère la dernière version publiée sur GitHub, puis lance le bot.
// Les fichiers .env, data/ et node_modules ne sont jamais touchés (ils ne sont pas suivis par git).
// Pour désactiver la mise à jour automatique : variable NEXGUARD_AUTO_UPDATE=0 dans le .env de l'hébergeur.
import {execFileSync} from 'node:child_process';
import {existsSync,readFileSync,writeFileSync,unlinkSync} from 'node:fs';
import {createHash} from 'node:crypto';
try{if(typeof process.loadEnvFile==='function'&&existsSync('.env'))process.loadEnvFile('.env');}catch{}
const REPO=process.env.NEXGUARD_REPO||'https://github.com/bogossalessiocollab/NexGuard.git';
const BRANCH=process.env.NEXGUARD_BRANCH||'main';
// Redémarrage rapide : le bot vient de télécharger lui-même la nouvelle version, inutile de recommencer.
let fastBoot=false;
try{const f=JSON.parse(readFileSync('data/.fast-boot.json','utf8'));unlinkSync('data/.fast-boot.json');
 const head=execFileSync('git',['rev-parse','HEAD'],{timeout:10000}).toString().trim();
 fastBoot=f.hash===head&&Date.now()-f.at<10*60000;}catch{}
if(fastBoot)console.log('[NexGuard] Redémarrage rapide sur la nouvelle version.');
if(!fastBoot&&process.env.NEXGUARD_AUTO_UPDATE!=='0'&&!process.env.NEXGUARD_SKIP_UPDATE){
 try{
  const git=(...a)=>execFileSync('git',a,{stdio:'inherit',timeout:120000});
  if(!existsSync('.git')){git('init','-q');git('remote','add','origin',REPO);}
  git('fetch','--depth','1','origin',BRANCH);
  git('reset','--hard','FETCH_HEAD');
  // npm install seulement si les dépendances ont changé (démarrage beaucoup plus rapide).
  const pkg=JSON.parse(readFileSync('package.json','utf8'));const pkgHash=createHash('sha1').update(JSON.stringify([pkg.dependencies||{},pkg.optionalDependencies||{}])).digest('hex');
  let installed='';try{installed=readFileSync('node_modules/.nexguard-pkg','utf8');}catch{}
  if(installed!==pkgHash||!existsSync('node_modules/discord.js')){
   execFileSync('npm',['install','--omit=dev','--no-audit','--no-fund'],{stdio:'inherit',timeout:300000});
   try{writeFileSync('node_modules/.nexguard-pkg',pkgHash);}catch{}
  }
  console.log('[NexGuard] Code à jour depuis GitHub.');
 }catch(e){console.error('[NexGuard] Mise à jour GitHub impossible, démarrage avec la version déjà installée :',e.message);}
}
await import('./src/index.js');
