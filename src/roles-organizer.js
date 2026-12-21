// V33.7 — Organisation des rôles de l'équipe : ordre logique (Fondateurs → Gérants → Développeurs → spécialités)
// et affichage séparé dans la liste des membres. Une sauvegarde est faite avant tout changement.
import {PermissionFlagsBits as P} from 'discord.js';
import {snapshotGuild} from './security-v30.js';
import {save} from './store.js';

export const TIERS=[
 {key:'fondateurs',label:'👑 Fondateurs',words:['fondateur','fondatrice','founder','owner','proprietaire','createur','ceo','co-fondateur','cofondateur']},
 {key:'gerants',label:'🛠️ Gérants / direction',words:['gerant','gerante','manager','directeur','directrice','direction','admin','administrateur','responsable','lead','chef','superviseur']},
 {key:'developpeurs',label:'💻 Développeurs',words:['developpeur','developpeuse','developer','dev','scripteur','scripter','programmeur','codeur','coder','luau','roblox-dev']},
 {key:'specialites',label:'🎨 Spécialités',words:['builder','build','batisseur','constructeur','design','designer','graphiste','ui','ux','sound','son','audio','musique','musicien','compositeur','writer','scenariste','story','redacteur','ecrivain','animateur','animator','animation','modeleur','modeler','3d','testeur','tester','qa','beta']}
];
const norm=s=>String(s||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
/** Rang d'un rôle selon son nom (0 = fondateurs … 3 = spécialités), ou -1 si ce n'est pas un rôle d'équipe. */
export function tierOf(name){
 const words=norm(name).replace(/[^a-z0-9-]+/g,' ').split(/\s+/).filter(Boolean);
 for(let t=0;t<TIERS.length;t++){
  if(TIERS[t].words.some(w=>words.includes(w)||words.some(x=>x.length>4&&w.length>4&&(x.startsWith(w)||w.startsWith(x)))))return t;
 }
 return -1;
}
/**
 * Calcule le nouvel ordre. roles = [{id,name,position,managed,hoist}] ; top = position du rôle le plus haut de NexGuard.
 * Seuls les rôles sous celui de NexGuard (et non gérés par un bot) bougent ; les autres gardent leur ordre relatif, sous l'équipe.
 */
export function planRoles(roles,top,everyoneId){
 const movable=roles.filter(r=>r.id!==everyoneId&&!r.managed&&r.position<top).sort((a,b)=>b.position-a.position);
 const slots=movable.map(r=>r.position);// mêmes emplacements, du plus haut au plus bas
 const team=movable.filter(r=>tierOf(r.name)>=0).sort((a,b)=>tierOf(a.name)-tierOf(b.name)||b.position-a.position);
 const others=movable.filter(r=>tierOf(r.name)<0);
 const order=[...team,...others];
 const positions=order.map((r,k)=>({id:r.id,name:r.name,from:r.position,position:slots[k],tier:tierOf(r.name)}));
 const hoist=team.filter(r=>!r.hoist).map(r=>r.id);
 const locked=roles.filter(r=>r.id!==everyoneId&&!r.managed&&r.position>=top&&tierOf(r.name)>=0).map(r=>r.name);
 return {positions,moves:positions.filter(p=>p.from!==p.position),hoist,team:team.map(r=>({id:r.id,name:r.name,tier:tierOf(r.name)})),others:others.map(r=>r.name),locked};
}
export function planFromGuild(guild){
 const me=guild.members.me;const top=me?.roles?.highest?.position??0;
 const roles=[...guild.roles.cache.values()].map(r=>({id:r.id,name:r.name,position:r.position,managed:!!r.managed,hoist:!!r.hoist}));
 return planRoles(roles,top,guild.roles.everyone?.id||guild.id);
}
export function planText(plan){
 if(!plan.team.length)return 'Aucun rôle d’équipe reconnu. Les noms doivent contenir par exemple : Fondateur, Gérant, Développeur, Builder, Designer, Sound designer, Scénariste, Testeur.';
 const lines=[];
 TIERS.forEach((t,k)=>{const rs=plan.team.filter(r=>r.tier===k);if(rs.length)lines.push(`**${t.label}** : ${rs.map(r=>`<@&${r.id}>`).join(', ')}`);});
 if(plan.others.length)lines.push(`**Autres rôles** (ordre conservé, placés en dessous) : ${plan.others.slice(0,15).map(n=>`\`${n.slice(0,30)}\``).join(', ')}${plan.others.length>15?'…':''}`);
 if(plan.locked.length)lines.push(`⚠️ Rôles au-dessus de NexGuard (impossible à déplacer, monte le rôle de NexGuard) : ${plan.locked.map(n=>`\`${n.slice(0,30)}\``).join(', ')}`);
 lines.push('',`➡️ ${plan.moves.length} rôle(s) à déplacer • ${plan.hoist.length} rôle(s) à afficher séparément`);
 return lines.join('\n').slice(0,3800);
}
/** Applique le plan : sauvegarde, positions, affichage séparé. */
export async function applyRoles(guild,s){
 const me=guild.members.me;
 if(!me?.permissions?.has?.(P.ManageRoles))return {ok:false,error:'NexGuard a besoin de la permission **Gérer les rôles**.'};
 const plan=planFromGuild(guild);
 try{const data=snapshotGuild(guild);s.backups??=[];const entry={name:`Avant l’organisation des rôles (${new Date().toLocaleDateString('fr-FR',{timeZone:'Europe/Brussels'})})`,at:Date.now(),by:'NexGuard',auto:true,data};
  const k=s.backups.findIndex(b=>b.auto);if(k>=0)s.backups[k]=entry;else if(s.backups.length<3)s.backups.push(entry);else return {ok:false,error:'Fais d’abord de la place pour une sauvegarde (`/structure supprimer`) : 3 sauvegardes maximum.'};save();}
 catch(e){return {ok:false,error:`Sauvegarde impossible, rien n’a été modifié (${e.message}).`};}
 let moved=0,hoisted=0;const errors=[];
 if(plan.moves.length){
  try{await guild.roles.setPositions(plan.positions.map(p=>({role:p.id,position:p.position})));moved=plan.moves.length;}
  catch(e){errors.push(`ordre : ${e.message}`);}
 }
 for(const id of plan.hoist){const r=guild.roles.cache.get(id);if(!r)continue;await r.setHoist(true,'Organisation des rôles NexGuard').then(()=>hoisted++).catch(e=>errors.push(`${r.name} : ${e.message}`));}
 return {ok:!errors.length||moved+hoisted>0,moved,hoisted,errors};
}
