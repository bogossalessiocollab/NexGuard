// V48 — Rôles de couleur : les membres choisissent la couleur de leur pseudo avec un menu.
// Réglage dans /config panneau → « Rôles de couleur ». Identifiants des composants : ngcol:
// - le staff choisit jusqu'à 24 rôles de couleur (ou crée 10 couleurs prêtes en un clic) ;
// - NexGuard publie un menu dans un salon ; chaque membre choisit sa couleur (ou « Aucune couleur ») ;
// - une seule couleur à la fois : les autres couleurs de la liste sont retirées toutes seules ;
// - rôle requis facultatif (ex. Booster, VIP, niveau 10) : s'il est perdu, la couleur est retirée toute seule ;
// - sécurité : jamais un rôle avec des permissions de staff, jamais un rôle au-dessus de NexGuard
//   ou au-dessus du membre du staff qui l'ajoute, jamais un rôle géré par un bot ou @everyone ;
// - délai anti-spam de 3 s par membre, tout est noté dans le salon des journaux.
import {ActionRowBuilder,ButtonBuilder,ButtonStyle,ChannelSelectMenuBuilder,RoleSelectMenuBuilder,StringSelectMenuBuilder,ChannelType,EmbedBuilder,MessageFlags,PermissionFlagsBits as P} from 'discord.js';
import {getGuild,save} from './store.js';

export const PREFIX='ngcol:';
export const MAX_COLORS=24;          // + « Aucune couleur » = 25 choix, la limite d'un menu Discord
export const COOLDOWN=3000;
const E={flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}};
const NO_MENTIONS={parse:[]};
export const isColorId=id=>typeof id==='string'&&id.startsWith(PREFIX);
const CHANNEL_TYPES=[ChannelType.GuildText,ChannelType.GuildAnnouncement];
export const PRESETS=[
 ['🎨 Rouge',0xe74c3c],['🎨 Orange',0xe67e22],['🎨 Jaune',0xf1c40f],['🎨 Vert',0x2ecc71],['🎨 Turquoise',0x1abc9c],
 ['🎨 Bleu',0x3498db],['🎨 Violet',0x9b59b6],['🎨 Rose',0xff6fae],['🎨 Blanc',0xfffffe],['🎨 Noir',0x111111],
];
// Permissions qui ne doivent jamais être données par un menu ouvert à tous.
const DANGEROUS=['Administrator','ManageGuild','ManageRoles','ManageChannels','BanMembers','KickMembers','ModerateMembers',
 'ManageMessages','MentionEveryone','ManageWebhooks','ManageNicknames','ManageEvents','ManageThreads','ViewAuditLog','ManageGuildExpressions','MoveMembers','MuteMembers','DeafenMembers'];

// ---------- Données ----------
const sid=x=>typeof x==='string'&&/^[\w-]{1,32}$/.test(x)?x:null;
export function settings(s){
 const v=(s.colorRoles&&typeof s.colorRoles==='object'&&!Array.isArray(s.colorRoles))?s.colorRoles:(s.colorRoles={});
 v.on=v.on===true;
 v.roles=[...new Set((Array.isArray(v.roles)?v.roles:[]).map(sid).filter(Boolean))].slice(0,MAX_COLORS);
 v.required=sid(v.required);
 if(!v.panel||typeof v.panel!=='object'||!sid(v.panel.channel))v.panel=null;
 else v.panel={channel:v.panel.channel,message:sid(v.panel.message)};
 if(!v.uses||typeof v.uses!=='object'||Array.isArray(v.uses))v.uses={};
 for(const [k,n] of Object.entries(v.uses))if(!v.roles.includes(k)||!Number.isInteger(n)||n<0)delete v.uses[k];
 return v;
}
export const isActive=s=>!!(s?.colorRoles?.on&&Array.isArray(s.colorRoles.roles)&&s.colorRoles.roles.length);

// ---------- Couleurs ----------
const num=r=>Number(r?.colors?.primaryColor??r?.color??0)||0;
export const hex=n=>'#'+Number(n||0).toString(16).padStart(6,'0');
/** Petit rond de couleur le plus proche (pour le menu). */
export function dot(n){
 n=Number(n)||0;if(!n)return '⚪';
 const r=(n>>16)&255,g=(n>>8)&255,b=n&255,max=Math.max(r,g,b),min=Math.min(r,g,b),l=(max+min)/2;
 if(max-min<30)return l>200?'⚪':l<70?'⚫':'🔘';
 let h;const d=max-min;
 if(max===r)h=((g-b)/d)%6;else if(max===g)h=(b-r)/d+2;else h=(r-g)/d+4;
 h=(h*60+360)%360;
 if(l<90&&h>15&&h<60)return '🟤';
 if(h<15||h>=340)return '🔴';if(h<45)return '🟠';if(h<70)return '🟡';if(h<170)return '🟢';if(h<255)return '🔵';if(h<300)return '🟣';return '🌸';
}

// ---------- Contrôles de sécurité ----------
const roleOf=(guild,id)=>guild?.roles?.cache?.get?.(id)||null;
export function dangerousPerms(role){
 const p=role?.permissions;if(!p?.has)return [];
 return DANGEROUS.filter(k=>{try{return p.has(P[k]);}catch{return false;}});
}
/** Pourquoi NexGuard ne peut pas donner ce rôle ('' si tout va bien). */
export function botProblem(guild,role){
 if(!role)return 'rôle introuvable (supprimé ?)';
 if(role.id===guild?.id)return '@everyone ne peut pas servir de couleur';
 if(role.managed)return 'rôle géré par Discord ou par un bot';
 const me=guild?.members?.me;
 if(!me)return '';
 if(me.permissions?.has&&!me.permissions.has(P.ManageRoles))return 'il manque à NexGuard la permission « Gérer les rôles »';
 const top=me.roles?.highest?.position;
 if(Number.isFinite(top)&&!(role.position<top))return 'le rôle est au-dessus du rôle de NexGuard (place NexGuard plus haut)';
 return '';
}
/** Le membre du staff peut-il gérer ce rôle ? (propriétaire, ou rôle plus haut que celui-ci) */
export function staffCanManage(guild,member,role){
 if(!member||!role)return false;
 if(guild?.ownerId&&member.id===guild.ownerId)return true;
 const top=member.roles?.highest?.position;
 return Number.isFinite(top)?role.position<top:true;
}
/** Vérifie qu'un rôle peut entrer dans la liste. Renvoie '' ou la raison du refus. */
export function checkCandidate(guild,member,role){
 const b=botProblem(guild,role);if(b)return b;
 const d=dangerousPerms(role);if(d.length)return `il donne des permissions de staff (${d.slice(0,3).join(', ')}${d.length>3?'…':''})`;
 if(!staffCanManage(guild,member,role))return 'il est au-dessus de ton rôle le plus haut';
 return '';
}

// ---------- Choix d'un membre (sans Discord) ----------
/**
 * Calcule ce qui change pour un membre qui choisit `choice` (id d'un rôle de la liste, ou 'none').
 * Renvoie {error} ou {add:id|null, remove:[ids]}.
 */
export function planPick(v,memberRoleIds,choice){
 const has=new Set(memberRoleIds||[]);
 if(choice!=='none'&&!v.roles.includes(choice))return {error:'Cette couleur n’est plus proposée. Le staff a peut-être mis le menu à jour.'};
 const remove=v.roles.filter(id=>id!==choice&&has.has(id));
 const add=choice!=='none'&&!has.has(choice)?choice:null;
 return {add,remove};
}
const recent=new Map();
export const _resetCooldown=()=>recent.clear();
export function onCooldown(guildId,userId,now=Date.now()){
 const k=guildId+':'+userId,t=recent.get(k);
 if(t!==undefined&&now-t<COOLDOWN)return true;
 recent.set(k,now);
 if(recent.size>5000)for(const [key,at] of recent)if(now-at>COOLDOWN)recent.delete(key);
 return false;
}

// ---------- Vues ----------
const memberIds=m=>{const c=m?.roles?.cache;if(!c)return Array.isArray(m?.roles)?m.roles:[];return typeof c.keys==='function'?[...c.keys()]:[];};
export function colorList(guild,v){
 return v.roles.map(id=>{const r=roleOf(guild,id);return {id,role:r,name:r?.name||'Rôle supprimé',color:num(r)};});
}
export function menuPayload(guild,s){
 const v=settings(s);const list=colorList(guild,v).filter(c=>c.role);
 const lines=['Choisis la couleur de ton pseudo dans le menu ci-dessous. Tu peux en changer quand tu veux : l’ancienne couleur est retirée toute seule.',''];
 for(const c of list)lines.push(`${dot(c.color)} <@&${c.id}>`);
 if(!list.length)lines.push('_Aucune couleur pour le moment._');
 if(v.required)lines.push('',`🔒 Réservé aux membres qui ont le rôle <@&${v.required}>.`);
 const e=new EmbedBuilder().setColor(list[0]?.color||0x5865f2).setTitle('🎨 Choisis ta couleur').setDescription(lines.join('\n').slice(0,4096)).setFooter({text:'Rôles de couleur • NexGuard'});
 const components=[];
 if(list.length){
  const menu=new StringSelectMenuBuilder().setCustomId(`${PREFIX}pick`).setPlaceholder('🎨 Choisis ta couleur').setMinValues(1).setMaxValues(1)
   .addOptions(...list.map(c=>({label:c.name.slice(0,100),value:c.id,description:`Couleur ${hex(c.color)}`,emoji:dot(c.color)})),
    {label:'Aucune couleur',value:'none',description:'Retirer ma couleur',emoji:'❌'});
  components.push(new ActionRowBuilder().addComponents(menu));
 }
 return {embeds:[e],components,allowedMentions:NO_MENTIONS};
}

export function panelView(guild,s,notice=''){
 const v=settings(s);const list=colorList(guild,v);
 const lines=[
  'Les membres choisissent **la couleur de leur pseudo** dans un menu. Une seule couleur à la fois : l’ancienne est retirée toute seule.','',
  `${v.on?'🟢':'🔴'} **État** : ${v.on?'actif':'désactivé'}`,
  `📍 **Menu publié** : ${v.panel?`<#${v.panel.channel}>`:'_pas encore — choisis un salon ci-dessous_'}`,
  `🔒 **Rôle requis** : ${v.required?`<@&${v.required}> (la couleur est retirée si le membre le perd)`:'aucun — ouvert à tous'}`,
  '',`🎨 **Couleurs** (${list.length}/${MAX_COLORS})`];
 if(!list.length)lines.push('_Aucune. Ajoute des rôles avec le premier menu, ou clique sur « Créer 10 couleurs »._');
 for(const c of list){
  const pb=c.role?(botProblem(guild,c.role)||(dangerousPerms(c.role).length?'donne des permissions de staff':'')):'rôle supprimé';
  lines.push(`${dot(c.color)} ${c.role?`<@&${c.id}>`:'~~rôle supprimé~~'} · ${hex(c.color)} · choisi ${v.uses[c.id]||0} fois${pb?` · ⚠️ ${pb}`:''}`);
 }
 lines.push('','💡 Une couleur ne s’affiche que si son rôle est **au-dessus** des autres rôles colorés du membre : place les rôles de couleur juste sous NexGuard.');
 const e=new EmbedBuilder().setColor(list.find(c=>c.color)?.color||0x99aab5).setTitle('🎨 Rôles de couleur').setDescription(lines.join('\n').slice(0,4096)).setFooter({text:'Visible uniquement par toi • NexGuard'});
 const rows=[];
 rows.push(new ActionRowBuilder().addComponents(new RoleSelectMenuBuilder().setCustomId(`${PREFIX}add`).setPlaceholder('➕ Ajouter des rôles de couleur').setMinValues(1).setMaxValues(10)));
 if(list.length)rows.push(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(`${PREFIX}del`).setPlaceholder('➖ Retirer une couleur de la liste').setMinValues(1).setMaxValues(1)
  .addOptions(...list.map(c=>({label:c.name.slice(0,100),value:c.id,emoji:dot(c.color)})))));
 const req=new RoleSelectMenuBuilder().setCustomId(`${PREFIX}req`).setPlaceholder('🔒 Rôle requis (vide = ouvert à tous)').setMinValues(0).setMaxValues(1);
 if(v.required)req.setDefaultRoles(v.required);
 rows.push(new ActionRowBuilder().addComponents(req));
 rows.push(new ActionRowBuilder().addComponents(new ChannelSelectMenuBuilder().setCustomId(`${PREFIX}pub`).setPlaceholder('📤 Publier le menu dans un salon').setChannelTypes(...CHANNEL_TYPES).setMinValues(1).setMaxValues(1)));
 const free=MAX_COLORS-list.length;
 rows.push(new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`${PREFIX}on`).setEmoji(v.on?'⏸️':'▶️').setLabel(v.on?'Désactiver':'Activer').setStyle(v.on?ButtonStyle.Secondary:ButtonStyle.Success).setDisabled(!v.on&&!list.length),
  new ButtonBuilder().setCustomId(`${PREFIX}presets`).setEmoji('✨').setLabel(`Créer ${Math.min(PRESETS.length,Math.max(free,0))} couleurs prêtes`).setStyle(ButtonStyle.Primary).setDisabled(free<=0),
  new ButtonBuilder().setCustomId(`${PREFIX}refresh`).setEmoji('🔄').setLabel('Mettre à jour le menu').setStyle(ButtonStyle.Secondary).setDisabled(!v.panel),
  new ButtonBuilder().setCustomId('ngcfg:page:accueil').setEmoji('⬅️').setLabel('Réglages').setStyle(ButtonStyle.Secondary)));
 return {content:notice||null,embeds:[e],components:rows.slice(0,5)};
}

// ---------- Discord ----------
async function logTo(guild,s,text){
 const id=s.config?.logs;if(!id)return;
 const c=guild?.channels?.cache?.get?.(id)||await guild?.channels?.fetch?.(id).catch(()=>null);
 await c?.send?.({content:String(text).slice(0,1900),allowedMentions:NO_MENTIONS}).catch(()=>{});
}
const fromMessage=i=>i.isMessageComponent?.()||(i.isModalSubmit?.()&&i.isFromMessage?.());
async function show(i,payload){
 if(i.deferred)return i.editReply(payload);
 if(fromMessage(i))return i.update(payload);
 const p={...payload};if(p.content==null)delete p.content;return i.reply({...p,...E});
}
async function channelOf(guild,id){return id?(guild?.channels?.cache?.get?.(id)||await guild?.channels?.fetch?.(id).catch(()=>null)||null):null;}
function sendProblem(channel,guild){
 if(!channel||typeof channel.send!=='function')return 'ce salon ne reçoit pas de messages';
 const me=guild?.members?.me;if(!me||typeof channel.permissionsFor!=='function')return '';
 const p=channel.permissionsFor(me),miss=[];
 if(!p?.has?.(P.ViewChannel))miss.push('« Voir le salon »');
 if(!p?.has?.(P.SendMessages))miss.push('« Envoyer des messages »');
 if(!p?.has?.(P.EmbedLinks))miss.push('« Intégrer des liens »');
 return miss.length?`il manque à NexGuard ${miss.join(', ')}`:'';
}
/** Met à jour le menu déjà publié (après un changement de la liste). Renvoie 'ok', 'none' ou 'gone'. */
export async function refreshMenu(guild,s){
 const v=settings(s);if(!v.panel?.message)return 'none';
 const ch=await channelOf(guild,v.panel.channel);
 const msg=ch?.messages?await ch.messages.fetch(v.panel.message).catch(()=>null):null;
 if(!msg?.edit){v.panel=null;save();return 'gone';}
 return msg.edit(menuPayload(guild,s)).then(()=>'ok',()=>'gone');
}

/** Un membre perd le rôle requis : ses couleurs sont retirées. */
export async function onColorMemberUpdate(before,after){
 const m=after;if(!m?.guild)return false;
 const raw=getGuild(m.guild.id).colorRoles;
 if(!raw?.on||!raw.required||!Array.isArray(raw.roles)||!raw.roles.length)return false;
 const had=memberIds(before),now=memberIds(m);
 if(!had.includes(raw.required)||now.includes(raw.required))return false;
 const remove=raw.roles.filter(id=>now.includes(id));
 if(!remove.length)return false;
 const ok=await m.roles.remove(remove,'Rôles de couleur NexGuard : rôle requis perdu').then(()=>true,()=>false);
 if(ok)await logTo(m.guild,getGuild(m.guild.id),`🎨 Couleur retirée à <@${m.id}> : il n’a plus le rôle requis <@&${raw.required}>.`);
 return ok;
}

async function createPresets(i,s,v){
 const guild=i.guild,me=guild?.members?.me;
 if(me?.permissions?.has&&!me.permissions.has(P.ManageRoles))return '⛔ Il manque à NexGuard la permission **Gérer les rôles**.';
 const free=MAX_COLORS-v.roles.length;if(free<=0)return `⛔ La liste est pleine (${MAX_COLORS} couleurs).`;
 const top=me?.roles?.highest?.position;
 let made=0,reused=0;const fails=[];
 for(const [name,color] of PRESETS.slice(0,free)){
  const existing=[...(guild.roles?.cache?.values?.()||[])].find(r=>r.name===name);
  if(existing){if(!v.roles.includes(existing.id)&&!checkCandidate(guild,i.member,existing)){v.roles.push(existing.id);reused++;}continue;}
  const r=await guild.roles.create({name,color,permissions:[],hoist:false,mentionable:false,reason:`Rôles de couleur NexGuard — par ${i.user?.id||'staff'}`}).catch(e=>{fails.push(String(e?.message||e).slice(0,100));return null;});
  if(!r)continue;
  if(Number.isFinite(top)&&top>1)await r.setPosition?.(top-1).catch(()=>{});   // juste sous NexGuard : la couleur se voit
  v.roles.push(r.id);made++;
 }
 save();
 await logTo(guild,s,`🎨 ${i.user} a créé ${made} rôle(s) de couleur${reused?` (et repris ${reused} rôle(s) existant(s))`:''}.`);
 if(!made&&!reused)return `⛔ Aucune couleur créée${fails[0]?` : ${fails[0]}`:''}.`;
 return `✨ ${made} couleur(s) créée(s)${reused?`, ${reused} reprise(s)`:''}. Publie le menu dans un salon pour que les membres choisissent.${fails.length?`\n⚠️ ${fails.length} échec(s) : ${fails[0]}`:''}`;
}

async function pick(i,s){
 const v=settings(s);const choice=i.values?.[0];
 const say=t=>i.reply({content:t,...E}).catch(()=>{});
 if(!v.on){await say('⏸️ Les rôles de couleur sont désactivés sur ce serveur pour le moment.');return;}
 const member=i.member;
 if(!member?.roles?.add){await say('⛔ Impossible de lire ton profil sur ce serveur. Réessaie dans un instant.');return;}
 if(onCooldown(i.guildId,i.user.id)){await say('⏳ Doucement ! Attends quelques secondes avant de changer encore de couleur.');return;}
 const ids=memberIds(member);
 if(v.required&&!ids.includes(v.required)&&!i.memberPermissions?.has?.(P.ManageGuild)){await say(`🔒 Les couleurs sont réservées aux membres qui ont le rôle <@&${v.required}>.`);return;}
 const plan=planPick(v,ids,choice);
 if(plan.error){await say(`⛔ ${plan.error}`);return;}
 if(plan.add){
  const role=roleOf(i.guild,plan.add);
  const pb=botProblem(i.guild,role)||(dangerousPerms(role).length?'ce rôle donne des permissions de staff':'');
  if(pb){await say(`⛔ Je ne peux pas te donner cette couleur : ${pb}. Préviens le staff.`);await logTo(i.guild,s,`🎨 ⚠️ Couleur <@&${plan.add}> impossible à donner à ${i.user} : ${pb}.`);return;}
 }
 if(!plan.add&&!plan.remove.length){await say(choice==='none'?'✅ Tu n’as déjà aucune couleur.':`✅ Tu as déjà la couleur <@&${choice}>.`);return;}
 try{
  if(plan.remove.length)await member.roles.remove(plan.remove,'Rôles de couleur NexGuard');
  if(plan.add)await member.roles.add(plan.add,'Rôles de couleur NexGuard');
 }catch(e){await say('⛔ Discord a refusé le changement de rôle. Vérifie que NexGuard a « Gérer les rôles » et que son rôle est au-dessus des couleurs.');return;}
 if(plan.add){v.uses[plan.add]=(v.uses[plan.add]||0)+1;save();}
 await say(plan.add?`🎨 Nouvelle couleur : <@&${plan.add}>${plan.remove.length?' (l’ancienne a été retirée)':''}.`:'❌ Ta couleur a été retirée.');
}

// ---------- Point d'entrée ----------
export async function handleColorRoles(i){
 const id=i.customId;if(!isColorId(id))return false;
 const s=getGuild(i.guildId);s.config??={};const v=settings(s);
 const kind=id.slice(PREFIX.length);
 if(kind==='pick'){await pick(i,s);return true;}
 if(!i.memberPermissions?.has?.(P.ManageGuild)||!i.memberPermissions?.has?.(P.ManageRoles)){await i.reply({content:'⛔ Il faut les permissions **Gérer le serveur** et **Gérer les rôles** pour régler les rôles de couleur.',...E}).catch(()=>{});return true;}
 const panel=n=>show(i,panelView(i.guild,s,n));
 const log=t=>logTo(i.guild,s,`🎨 ${i.user} ${t}`);
 const auto=async()=>{const r=await refreshMenu(i.guild,s);return r==='ok'?' Le menu publié a été mis à jour.':r==='gone'?' (Le menu publié a disparu : publie-le de nouveau.)':'';};

 if(kind==='open'){await panel();return true;}
 if(kind==='add'){
  const added=[],refused=[];
  for(const rid of (i.values||[]).slice(0,10)){
   if(v.roles.includes(rid))continue;
   if(v.roles.length>=MAX_COLORS){refused.push(`<@&${rid}> : liste pleine (${MAX_COLORS} max)`);continue;}
   const role=roleOf(i.guild,rid)||i.roles?.get?.(rid)||null;
   if(rid===v.required){refused.push(`<@&${rid}> : c’est le rôle requis`);continue;}
   const why=checkCandidate(i.guild,i.member,role);
   if(why){refused.push(`<@&${rid}> : ${why}`);continue;}
   v.roles.push(rid);added.push(rid);
  }
  save();
  if(added.length)await log(`a ajouté ${added.map(r=>`<@&${r}>`).join(', ')} aux rôles de couleur.`);
  const extra=added.length?await auto():'';
  await panel([added.length?`✅ Ajouté : ${added.map(r=>`<@&${r}>`).join(', ')}.${extra}`:'',refused.length?`⛔ Refusé :\n${refused.map(t=>'• '+t).join('\n')}`:'',!added.length&&!refused.length?'Ces rôles sont déjà dans la liste.':''].filter(Boolean).join('\n').slice(0,1900));return true;
 }
 if(kind==='del'){
  const rid=i.values?.[0];
  if(!v.roles.includes(rid)){await panel('Cette couleur n’est plus dans la liste.');return true;}
  v.roles=v.roles.filter(x=>x!==rid);delete v.uses[rid];if(!v.roles.length)v.on=false;save();
  await log(`a retiré <@&${rid}> des rôles de couleur.`);
  await panel(`➖ <@&${rid}> n’est plus proposé (le rôle existe toujours, les membres qui l’ont le gardent).${await auto()}`);return true;
 }
 if(kind==='req'){
  const rid=i.values?.[0]||null;
  if(rid&&(rid===i.guildId||v.roles.includes(rid))){await panel('⛔ Choisis un autre rôle requis (pas @everyone ni une couleur de la liste).');return true;}
  v.required=rid;save();
  await log(rid?`a réservé les couleurs au rôle <@&${rid}>.`:'a ouvert les couleurs à tous les membres.');
  await panel(`${rid?`🔒 Couleurs réservées à <@&${rid}>. Un membre qui perd ce rôle perd aussi sa couleur.`:'🔓 Couleurs ouvertes à tous les membres.'}${await auto()}`);return true;
 }
 if(kind==='on'){
  if(!v.on&&!v.roles.length){await panel('⛔ Ajoute d’abord au moins une couleur.');return true;}
  v.on=!v.on;save();await log(`a ${v.on?'activé':'désactivé'} les rôles de couleur.`);
  await panel(v.on?`▶️ Rôles de couleur activés.${v.panel?'':' Publie le menu dans un salon pour que les membres choisissent.'}`:'⏸️ Rôles de couleur désactivés : le menu ne donne plus de couleur. Les membres gardent celle qu’ils ont.');return true;
 }
 if(kind==='presets'){
  if(typeof i.deferUpdate==='function'&&fromMessage(i))await i.deferUpdate().catch(()=>{});
  const t=await createPresets(i,s,v);
  if(v.roles.length&&!v.on&&t.startsWith('✨')){v.on=true;save();}
  await panel(`${t}${t.startsWith('✨')?await auto():''}`);return true;
 }
 if(kind==='pub'){
  const cid=i.values?.[0];
  if(!v.roles.length){await panel('⛔ Ajoute d’abord au moins une couleur.');return true;}
  if(typeof i.deferUpdate==='function'&&fromMessage(i))await i.deferUpdate().catch(()=>{});
  const ch=await channelOf(i.guild,cid);
  const pb=ch?sendProblem(ch,i.guild):'salon introuvable';
  if(pb){await panel(`⛔ Menu non publié : ${pb}.`);return true;}
  const msg=await ch.send(menuPayload(i.guild,s)).catch(()=>null);
  if(!msg){await panel('⛔ Discord a refusé l’envoi du menu. Vérifie les permissions de NexGuard dans ce salon.');return true;}
  // L'ancien menu est retiré pour ne pas laisser deux menus en service.
  if(v.panel?.message&&!(v.panel.channel===cid&&v.panel.message===msg.id)){
   const old=await channelOf(i.guild,v.panel.channel);const om=old?.messages?await old.messages.fetch(v.panel.message).catch(()=>null):null;await om?.delete?.().catch(()=>{});
  }
  v.panel={channel:cid,message:msg.id||null};const first=!v.on;v.on=true;save();
  await log(`a publié le menu des couleurs dans <#${cid}>.`);
  await panel(`📤 Menu publié dans <#${cid}>.${first?' Les rôles de couleur sont **activés**.':''}`);return true;
 }
 if(kind==='refresh'){
  if(typeof i.deferUpdate==='function'&&fromMessage(i))await i.deferUpdate().catch(()=>{});
  const r=await refreshMenu(i.guild,s);
  await panel(r==='ok'?'🔄 Menu mis à jour.':r==='gone'?'⚠️ Le menu publié est introuvable (supprimé ?) : publie-le de nouveau dans un salon.':'Aucun menu publié pour le moment.');return true;
 }
 await panel();return true;
}
