// V33.8 — Kit « Studio Roblox » : complète un serveur de studio en quelques salons, sans rien supprimer.
// Rôles « Règlement accepté » et « Joueur·euse », bouton d'acceptation du règlement, signature de la charte
// par les développeurs, support par tickets configuré, espace staff et journaux, salons utiles au développement.
import {ChannelType,PermissionFlagsBits as P,ActionRowBuilder,ButtonBuilder,ButtonStyle,EmbedBuilder,ModalBuilder,TextInputBuilder,TextInputStyle,MessageFlags,RoleSelectMenuBuilder} from 'discord.js';
import {getGuild,save} from './store.js';
import {tierOf} from './roles-organizer.js';
import {snapshotGuild} from './security-v30.js';
import {addFaq} from './tickets-faq.js';
import {charterOf} from './charters.js';

// Le kit n'est proposé que sur le serveur partenaire (demande du propriétaire).
export const KIT_GUILDS=['1582134123793752236'];
export const kitAllowed=id=>KIT_GUILDS.includes(String(id||''));
const norm=s=>String(s||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const hasWords=(name,words)=>{const n=` ${norm(name)} `;return words.every(w=>n.includes(w));};
const E={flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}};

export const KIT={
 roles:{
  accepted:{name:'✅ Règlement accepté',match:[['reglement','accept'],['rules','accept']],color:0x2ecc71,hoist:false},
  player:{name:'🎮 Joueur·euse',match:[['joueur'],['joueuse'],['player']],color:0x5865f2,hoist:true}
 },
 devChannels:[
  {key:'taches',name:'📋・tâches',match:[['tache'],['todo'],['avancement']],topic:'Qui fait quoi : une tâche par message, avec ✅ quand c’est terminé.'},
  {key:'bugs',name:'🐛・bugs',match:[['bug']],topic:'Bugs trouvés dans Roblox Studio ou en test : où, comment le reproduire, capture.'},
  {key:'ressources',name:'📦・ressources',match:[['ressource'],['asset']],topic:'Plugins, modèles, textures, sons et docs utiles (rien de volé, rien de leaké).'},
  {key:'planning',name:'🗓️・planning',match:[['planning'],['roadmap']],topic:'Objectifs, étapes et dates importantes du projet.'},
  {key:'idees',name:'💡・idées',match:[['idee'],['idees']],topic:'Idées pour le jeu : une idée par message, l’équipe réagit avec 👍 ou 👎.'}
 ],
 // Salons de la communauté en lecture seule : seuls les fondateurs et gérants y publient.
 communityChannels:[
  {key:'apercus',name:'👀・aperçus',match:[['apercu'],['teaser'],['sneak']],topic:'Aperçus officiels du jeu, autorisés par le créateur ou un gérant.'},
  {key:'sondages',name:'📊・sondages',match:[['sondage'],['vote']],topic:'Sondages du studio : réponds avec les réactions.'}
 ]
};
const findRole=(guild,matchers)=>[...guild.roles.cache.values()].find(r=>!r.managed&&matchers.some(m=>hasWords(r.name,m)));
const findChannel=(guild,matchers,types)=>[...guild.channels.cache.values()].find(c=>(!types||types.includes(c.type))&&matchers.some(m=>hasWords(c.name,m)));
const teamRoles=(guild,maxTier)=>[...guild.roles.cache.values()].filter(r=>!r.managed&&r.id!==guild.id&&tierOf(r.name)>=0&&tierOf(r.name)<=maxTier);

/** Ce que le kit va faire sur ce serveur (rien n'est modifié ici). */
export function planKit(guild){
 const s=getGuild(guild.id);const out={create:[],update:[],warn:[]};
 for(const [k,r] of Object.entries(KIT.roles))if(!findRole(guild,r.match))out.create.push(`rôle ${r.name}`);else out.update.push(`rôle existant utilisé : ${findRole(guild,r.match).name} (donné avec le bouton du règlement)`);
 const rules=findChannel(guild,[['reglement'],['regles'],['rules']],[ChannelType.GuildText]);
 if(rules)out.update.push(`#${rules.name} : lisible par tous, bouton « ✅ J’accepte le règlement » + « ✍️ Signer la charte »`);else out.warn.push('Aucun salon « règlement » trouvé : il sera créé.');
 const com=findChannel(guild,[['communaute'],['community']],[ChannelType.GuildCategory]);
 if(com)out.update.push(`catégorie ${com.name} : accès donné aux membres qui ont accepté le règlement`);
 const det=findChannel(guild,[['detente'],['chill']],[ChannelType.GuildVoice]);if(det)out.update.push(`vocal ${det.name} : accès pour les joueurs`);
 const dev=findChannel(guild,[['developpement'],['development'],['dev']],[ChannelType.GuildCategory]);
 for(const c of KIT.devChannels){if(!findChannel(guild,c.match))out.create.push(`#${c.name}${dev?` dans ${dev.name}`:''}`);}
 for(const c of KIT.communityChannels){if(!findChannel(guild,c.match))out.create.push(`#${c.name}${com?` dans ${com.name}`:''} (lecture seule pour les joueurs)`);}
 if(!findChannel(guild,[['vocal','staff']],[ChannelType.GuildVoice]))out.create.push('vocal 🔊・vocal-staff dans 🔒 STAFF');
 if(!findChannel(guild,[['ouvrir','ticket'],['support']],[ChannelType.GuildText]))out.create.push('catégorie 🎫 SUPPORT + #📩・ouvrir-un-ticket (panel des tickets)');
 if(!findChannel(guild,[['ticket']],[ChannelType.GuildCategory])||!s.config?.ticketCategory)out.create.push('catégorie 🎫 TICKETS (privée, pour les tickets ouverts)');
 if(!findChannel(guild,[['staff']],[ChannelType.GuildText]))out.create.push('catégorie 🔒 STAFF + #💼・staff + #📜・logs');
 out.update.push('tickets configurés : rôle du staff, catégorie, journaux, questions et réponses FAQ adaptées à Roblox Studio');
 const staff=teamRoles(guild,1);if(!staff.length)out.warn.push('Aucun rôle Fondateur / Gérant reconnu : l’espace staff ne sera visible que par les administrateurs.');
 if(!guild.members.me?.permissions?.has?.([P.ManageChannels,P.ManageRoles]))out.warn.push('NexGuard a besoin des permissions **Gérer les salons** et **Gérer les rôles**.');
 return out;
}
export function planKitText(p){
 return [p.create.length?`**À créer**\n${p.create.map(x=>`➕ ${x}`).join('\n')}`:'',p.update.length?`**À régler**\n${p.update.map(x=>`🔧 ${x}`).join('\n')}`:'',p.warn.length?`**Attention**\n${p.warn.map(x=>`⚠️ ${x}`).join('\n')}`:''].filter(Boolean).join('\n\n').slice(0,3500);
}

async function ensureRole(guild,def){
 const found=findRole(guild,def.match);if(found){if(def.hoist&&!found.hoist)await found.setHoist(true).catch(()=>{});return found;}
 return guild.roles.create({name:def.name,color:def.color,hoist:def.hoist,mentionable:false,permissions:[],reason:'Kit studio NexGuard'});
}
async function ensureCategory(guild,matchers,name,overwrites){
 const found=findChannel(guild,matchers,[ChannelType.GuildCategory]);if(found)return found;
 return guild.channels.create({name,type:ChannelType.GuildCategory,permissionOverwrites:overwrites,reason:'Kit studio NexGuard'});
}
async function ensureText(guild,matchers,name,parent,extra={}){
 const found=findChannel(guild,matchers,[ChannelType.GuildText,ChannelType.GuildAnnouncement]);if(found)return found;
 return guild.channels.create({name,type:ChannelType.GuildText,parent:parent?.id,reason:'Kit studio NexGuard',...extra});
}
const allowView=(id,more=[])=>({id,allow:[P.ViewChannel,P.ReadMessageHistory,...more]});

export function rulesMessage(guild){
 const e=new EmbedBuilder().setColor(0x2ecc71).setTitle('✍️ Valide ton entrée')
  .setDescription([`Tu as lu le règlement et la charte de **${guild.name}** ?`,'',
   '✅ **J’accepte le règlement** : tu reçois le rôle **Règlement accepté** et l’accès au serveur.',
   '✍️ **Signer la charte** (développeurs) : remplis ta signature officielle, elle est envoyée aux fondateurs et gérants. Le rôle de développeur est donné ensuite par l’équipe.'].join('\n'))
  .setFooter({text:'NexGuard • Accepter, c’est s’engager à respecter le règlement'});
 const row=new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId('ngrule:accept').setEmoji('✅').setLabel('J’accepte le règlement').setStyle(ButtonStyle.Success),
  new ButtonBuilder().setCustomId('ngrule:sign').setEmoji('✍️').setLabel('Signer la charte (développeurs)').setStyle(ButtonStyle.Primary));
 const charter=(charterOf(guild.id)||[]).map(text=>new EmbedBuilder().setColor(0x8e44ad).setDescription(String(text).slice(0,4096)));
 return {embeds:[...charter,e],components:[row]};
}
function ticketPanelText(guild){
 return [`Bienvenue au support de **${guild.name}**.`,'',
  '🐛 **Signalement** : un bug dans le jeu ou un problème avec un joueur',
  '❓ **Question** : sur le jeu, les mises à jour ou le studio',
  '🤝 **Partenariat** : collaboration avec un autre studio ou créateur',
  '💻 **Projet** : rejoindre l’équipe (scripteur, builder, designer, son, scénario…)',
  '','Clique sur le bouton : un salon privé s’ouvre avec l’équipe.'].join('\n');
}

/** Installe le kit. Ne supprime rien ; les permissions existantes ne sont que complétées. */
export async function applyKit(guild){
 if(!kitAllowed(guild?.id))return {ok:false,error:'Le kit studio est réservé au serveur partenaire de NexGuard.'};
 const s=getGuild(guild.id);s.config??={};const me=guild.members.me;const done=[];const errors=[];
 if(!me?.permissions?.has?.([P.ManageChannels,P.ManageRoles]))return {ok:false,error:'NexGuard a besoin des permissions **Gérer les salons** et **Gérer les rôles**.'};
 try{const data=snapshotGuild(guild);s.backups??=[];const entry={name:`Avant le kit studio (${new Date().toLocaleDateString('fr-FR',{timeZone:'Europe/Brussels'})})`,at:Date.now(),by:'NexGuard',auto:true,data};
  const k=s.backups.findIndex(b=>b.auto);if(k>=0)s.backups[k]=entry;else if(s.backups.length<3)s.backups.push(entry);else return {ok:false,error:'Fais d’abord de la place pour une sauvegarde (`/structure supprimer`) : 3 maximum.'};save();}
 catch(e){return {ok:false,error:`Sauvegarde impossible, rien n’a été modifié (${e.message}).`};}
 const step=async(label,fn)=>{try{await fn();done.push(label);}catch(e){errors.push(`${label} : ${String(e.message||e).slice(0,120)}`);}};
 const everyone=guild.roles.everyone.id;const staff=teamRoles(guild,1);const team=teamRoles(guild,3);
 let accepted,player;
 await step('rôles Règlement accepté et Joueur·euse',async()=>{accepted=await ensureRole(guild,KIT.roles.accepted);player=await ensureRole(guild,KIT.roles.player);s.config.rulesRoles=[accepted.id,player.id];});
 if(!accepted)return {ok:false,error:errors.join('\n')};
 const botAllow={id:me.id,allow:[P.ViewChannel,P.SendMessages,P.ManageChannels,P.ReadMessageHistory,P.EmbedLinks]};
 // Règlement lisible par tous + bouton
 await step('salon du règlement',async()=>{
  let rules=findChannel(guild,[['reglement'],['regles'],['rules']],[ChannelType.GuildText]);
  if(!rules)rules=await guild.channels.create({name:'📜・règlement',type:ChannelType.GuildText,reason:'Kit studio NexGuard'});
  await rules.permissionOverwrites.edit(everyone,{ViewChannel:true,ReadMessageHistory:true,SendMessages:false});
  await rules.permissionOverwrites.edit(me.id,{ViewChannel:true,SendMessages:true,EmbedLinks:true});
  const old=s.config.studioKit?.rulesMessage&&await rules.messages.fetch(s.config.studioKit.rulesMessage).catch(()=>null);
  if(old)await old.edit(rulesMessage(guild));else{const m=await rules.send(rulesMessage(guild));s.config.studioKit={...(s.config.studioKit||{}),rulesChannel:rules.id,rulesMessage:m.id};}
 });
 // Communauté et vocal détente pour ceux qui ont accepté
 await step('accès à la communauté',async()=>{
  const com=findChannel(guild,[['communaute'],['community']],[ChannelType.GuildCategory]);if(!com)return;
  await com.permissionOverwrites.edit(accepted.id,{ViewChannel:true,ReadMessageHistory:true});
  for(const c of guild.channels.cache.values())if(c.parentId===com.id)await c.permissionOverwrites.edit(accepted.id,{ViewChannel:true,ReadMessageHistory:true}).catch(()=>{});
  const det=findChannel(guild,[['detente'],['chill']],[ChannelType.GuildVoice]);
  if(det){await det.permissionOverwrites.edit(accepted.id,{ViewChannel:true,Connect:true,Speak:true});if(det.parent)await det.parent.permissionOverwrites.edit(accepted.id,{ViewChannel:true}).catch(()=>{});}
 });
 // Développement : 3 salons utiles (ils héritent des permissions de la catégorie)
 await step('salons de développement',async()=>{
  const dev=findChannel(guild,[['developpement'],['development']],[ChannelType.GuildCategory]);
  for(const c of KIT.devChannels){if(findChannel(guild,c.match))continue;
   const ch=await guild.channels.create({name:c.name,type:ChannelType.GuildText,parent:dev?.id,topic:c.topic,reason:'Kit studio NexGuard'});
   if(dev)await ch.lockPermissions().catch(()=>{});}
 });
 // Communauté : aperçus officiels et sondages (les joueurs lisent et réagissent, l'équipe dirigeante publie)
 await step('salons aperçus et sondages',async()=>{
  const com=findChannel(guild,[['communaute'],['community']],[ChannelType.GuildCategory]);
  for(const c of KIT.communityChannels){if(findChannel(guild,c.match))continue;
   await guild.channels.create({name:c.name,type:ChannelType.GuildText,parent:com?.id,topic:c.topic,reason:'Kit studio NexGuard',permissionOverwrites:[
    {id:everyone,deny:[P.ViewChannel,P.SendMessages]},botAllow,
    {id:accepted.id,allow:[P.ViewChannel,P.ReadMessageHistory,P.AddReactions],deny:[P.SendMessages,P.CreatePublicThreads,P.CreatePrivateThreads]},
    ...team.filter(r=>tierOf(r.name)>=2).map(r=>({id:r.id,allow:[P.ViewChannel,P.ReadMessageHistory,P.AddReactions],deny:[P.SendMessages]})),
    ...staff.map(r=>allowView(r.id,[P.SendMessages,P.EmbedLinks,P.AttachFiles]))]});}
 });
 // Staff + journaux
 let logs;
 await step('espace staff et journaux',async()=>{
  const ow=[{id:everyone,deny:[P.ViewChannel]},botAllow,...staff.map(r=>allowView(r.id,[P.SendMessages]))];
  const cat=await ensureCategory(guild,[['staff']],'🔒 STAFF',ow);
  await ensureText(guild,[['staff']],'💼・staff',cat);
  logs=await ensureText(guild,[['logs'],['journaux']],'📜・logs',cat);
  if(!findChannel(guild,[['vocal','staff']],[ChannelType.GuildVoice]))await guild.channels.create({name:'🔊・vocal-staff',type:ChannelType.GuildVoice,parent:cat.id,reason:'Kit studio NexGuard'}).then(v=>v.lockPermissions?.().catch(()=>{})).catch(()=>{});
  if(!s.config.logs)s.config.logs=logs.id;
 });
 // Support et tickets
 await step('support et tickets',async()=>{
  const owSupport=[{id:everyone,deny:[P.ViewChannel]},botAllow,allowView(accepted.id),...team.map(r=>allowView(r.id))];
  const sup=await ensureCategory(guild,[['support']],'🎫 SUPPORT',owSupport);
  const open=await ensureText(guild,[['ouvrir','ticket']],'📩・ouvrir-un-ticket',sup,{permissionOverwrites:[...owSupport,{id:accepted.id,allow:[P.ViewChannel,P.ReadMessageHistory],deny:[P.SendMessages]}]});
  const tick=(s.config.ticketCategory&&await guild.channels.fetch(s.config.ticketCategory).catch(()=>null))||findChannel(guild,[['ticket']],[ChannelType.GuildCategory]);
  const tickets=tick||await guild.channels.create({name:'🎫 TICKETS',type:ChannelType.GuildCategory,permissionOverwrites:[{id:everyone,deny:[P.ViewChannel]},botAllow,...staff.map(r=>allowView(r.id,[P.SendMessages]))],reason:'Kit studio NexGuard'});
  s.config.ticketCategory=tickets.id;
  if(!s.config.staffRole){const pick=staff.find(r=>tierOf(r.name)===1)||staff[0];if(pick)s.config.staffRole=pick.id;}
  if(!s.config.ticketLogs&&logs)s.config.ticketLogs=logs.id;
  s.config.ticketPanel={...(s.config.ticketPanel||{}),title:`🎫 Support — ${guild.name}`.slice(0,100),text:ticketPanelText(guild),color:0x8e44ad};
  s.config.ticketQuestions={...(s.config.ticketQuestions||{}),
   signalement:['Quel jeu et à quel endroit ?','Que s’est-il passé exactement ?','Pseudo Roblox concerné (si joueur)'],
   projet:['Ton pseudo Roblox','Ta spécialité (script, build, design, son…)','Lien vers tes créations (portfolio)'],
   partenariat:['Nom de ton studio ou projet','Que proposes-tu ?']};
  s.ticketFaq??=[];
  if(!s.ticketFaq.some(f=>f.title==='Rejoindre l’équipe de développement'))addFaq(s,{keys:'recrutement, recrute, rejoindre, candidature, postuler, developpeur, scripteur, builder',title:'Rejoindre l’équipe de développement',answer:'Merci de ton intérêt ! Indique ton pseudo Roblox, ta spécialité et un lien vers tes créations. Les fondateurs et gérants étudient chaque demande ; si tu es retenu, tu devras signer la charte de développement.'});
  if(!s.ticketFaq.some(f=>f.title==='Date de sortie du jeu'))addFaq(s,{keys:'sortie, sort quand, date, release, quand sort',title:'Date de sortie du jeu',answer:'Le projet est confidentiel jusqu’à sa sortie officielle : toutes les annonces sont publiées dans le salon des annonces. Merci de ta patience !'});
  const pc=s.config.ticketPanel;const embed=new EmbedBuilder().setColor(pc.color).setTitle(pc.title).setDescription(pc.text).setFooter({text:'NexGuard • Support'});
  const btn=new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ng:open').setLabel('🎫 Ouvrir un ticket').setStyle(ButtonStyle.Primary));
  const old=s.config.studioKit?.ticketMessage&&await open.messages.fetch(s.config.studioKit.ticketMessage).catch(()=>null);
  if(old)await old.edit({embeds:[embed],components:[btn]});else{const m=await open.send({embeds:[embed],components:[btn]});s.config.studioKit={...(s.config.studioKit||{}),ticketMessage:m.id};}
 });
 s.config.studioKit={...(s.config.studioKit||{}),at:Date.now()};save();
 return {ok:done.length>0,done,errors};
}

// ---------- Validation des signatures par les fondateurs et gérants ----------
export function signComponents(uid,roles=[]){
 const sel=new RoleSelectMenuBuilder().setCustomId(`ngrule:signroles:${uid}`).setPlaceholder('Rôles Discord à donner si la signature est acceptée').setMinValues(0).setMaxValues(5);
 if(roles.length)sel.setDefaultRoles(...roles);
 return [new ActionRowBuilder().addComponents(sel),new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`ngrule:signok:${uid}`).setEmoji('✅').setLabel('Accepter').setStyle(ButtonStyle.Success),
  new ButtonBuilder().setCustomId(`ngrule:signno:${uid}`).setEmoji('❌').setLabel('Refuser').setStyle(ButtonStyle.Danger))];
}
/** Seuls les fondateurs, les gérants (ou les administrateurs) valident une signature. */
export function canReview(i){
 if(i.user?.id===i.guild?.ownerId||i.memberPermissions?.has?.(P.Administrator)||i.memberPermissions?.has?.(P.ManageGuild))return true;
 return [...(i.member?.roles?.cache?.values?.()||[])].some(r=>{const t=tierOf(r.name);return t===0||t===1;});
}
/** Vérifie qu'un rôle peut être donné sans risque. Renvoie un texte d'erreur ou ''. */
export function roleProblem(role,me,clicker,isOwner){
 if(!role)return 'rôle introuvable';
 if(role.managed)return `${role.name} est géré par un bot`;
 if(role.permissions?.has?.(P.Administrator))return `${role.name} est un rôle administrateur`;
 if((me?.roles?.highest?.position??0)<=role.position)return `${role.name} est au-dessus du rôle de NexGuard`;
 if(!isOwner&&(clicker?.roles?.highest?.position??0)<=role.position)return `${role.name} est au-dessus de ton propre rôle`;
 return '';
}
async function decideSignature(i,uid,accept,reason=''){
 const s=getGuild(i.guildId);const sig=s.charterSignatures?.[uid];
 if(!sig){await i.reply({content:'Signature introuvable.',...E});return;}
 if(sig.status&&sig.status!=='pending'){await i.reply({content:`Cette signature a déjà été ${sig.status==='accepted'?'acceptée':'refusée'}.`,...E});return;}
 const member=await i.guild.members.fetch(uid).catch(()=>null);
 let given=[],problems=[];
 if(accept){
  if(!member){await i.reply({content:'⚠️ Cette personne n’est plus sur le serveur.',...E});return;}
  for(const id of sig.roles||[]){const r=i.guild.roles.cache.get(id);const p=roleProblem(r,i.guild.members.me,i.member,i.user.id===i.guild.ownerId);if(p)problems.push(p);else given.push(id);}
  if(given.length){const ok=await member.roles.add(given,`Charte signée — acceptée par ${i.user.tag}`).then(()=>true).catch(()=>false);if(!ok){problems.push('Discord a refusé d’ajouter les rôles');given=[];}}
 }
 sig.status=accept?'accepted':'refused';sig.by=i.user.id;sig.decidedAt=Date.now();if(reason)sig.reason=reason.slice(0,300);save();
 const base=i.message?.embeds?.[0];const data=base?.data||base?.toJSON?.()||{};
 const embed=new EmbedBuilder(data);
 const fields=(data.fields||[]).filter(f=>f.name!=='Décision');
 embed.setFields(...fields,{name:'Décision',value:(accept?`✅ **Acceptée** par <@${i.user.id}>${given.length?` — rôles donnés : ${given.map(r=>`<@&${r}>`).join(', ')}`:' — aucun rôle donné'}`:`❌ **Refusée** par <@${i.user.id}>${reason?`\nRaison : ${reason.slice(0,300)}`:''}`)+(problems.length?`\n⚠️ ${problems.join(' ; ').slice(0,400)}`:'')+(accept?'\n🎮 Pense au rôle dans le **groupe Roblox**.':'')}).setColor(accept?0x2ecc71:0xe74c3c);
 await i.update({embeds:[embed],components:[]});
 await member?.send?.(accept?`✅ Ta signature de la charte sur **${i.guild.name}** a été **acceptée**. Bienvenue dans l’équipe de développement !${given.length?' Tes rôles Discord ont été ajoutés.':''} Ton rôle dans le groupe Roblox sera donné par un fondateur ou un gérant.`:`❌ Ta signature de la charte sur **${i.guild.name}** n’a pas été acceptée.${reason?` Raison : ${reason.slice(0,300)}`:''}`).catch(()=>{});
}

// ---------- Boutons du règlement ----------
export async function handleRulesButtons(i){
 const id=String(i.customId||'');if(!id.startsWith('ngrule:'))return false;
 const s=getGuild(i.guildId);
 if(id==='ngrule:accept'){
  const roles=(s.config?.rulesRoles||[]).filter(r=>i.guild.roles.cache.has(r));
  if(!roles.length){await i.reply({content:'⚠️ Le rôle « Règlement accepté » n’est pas configuré. Préviens un gérant.',...E});return true;}
  if(roles.every(r=>i.member.roles.cache.has(r))){await i.reply({content:'✅ Tu as déjà accepté le règlement.',...E});return true;}
  const ok=await i.member.roles.add(roles,'Règlement accepté').then(()=>true).catch(()=>false);
  await i.reply({content:ok?`✅ Merci ! Tu as accepté le règlement de **${i.guild.name}** : bienvenue 🎮`:'⚠️ Impossible de te donner le rôle (NexGuard doit être placé au-dessus de ce rôle). Préviens un gérant.',...E});
  if(ok){s.rulesAccepted??={};s.rulesAccepted[i.user.id]=Date.now();save();}
  return true;
 }
 if(id==='ngrule:sign'){
  const field=(k,label,max,style=TextInputStyle.Short,ph)=>{const t=new TextInputBuilder().setCustomId(k).setLabel(label).setStyle(style).setRequired(true).setMaxLength(max);if(ph)t.setPlaceholder(ph);return new ActionRowBuilder().addComponents(t);};
  await i.showModal(new ModalBuilder().setCustomId('ngrule:signsubmit').setTitle('Signature de la charte')
   .addComponents(field('roblox','Ton pseudo Roblox',40),field('game','Nom du jeu / projet',80),
    field('engage','Écris : Je m’engage à respecter la charte',60,TextInputStyle.Short,'Je m’engage à respecter la charte')));
  return true;
 }
 if(/^ngrule:(signroles|signok|signno|signnosubmit):/.test(id)){
  const [,kind,uid]=id.split(':');
  if(!canReview(i)){await i.reply({content:'⛔ Seuls les fondateurs et les gérants peuvent valider une signature.',...E});return true;}
  if(kind==='signroles'){const sig=s.charterSignatures?.[uid];if(sig){sig.roles=(i.values||[]).slice(0,5);save();}await i.deferUpdate();return true;}
  if(kind==='signok'){await decideSignature(i,uid,true);return true;}
  if(kind==='signno'){await i.showModal(new ModalBuilder().setCustomId(`ngrule:signnosubmit:${uid}`).setTitle('Refuser la signature').addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('reason').setLabel('Raison (envoyée en privé, facultatif)').setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(300))));return true;}
  if(kind==='signnosubmit'){let r='';try{r=i.fields.getTextInputValue('reason').trim();}catch{}await decideSignature(i,uid,false,r);return true;}
 }
 if(id==='ngrule:signsubmit'){
  const v=k=>i.fields.getTextInputValue(k).trim();
  if(!norm(v('engage')).includes('je m engage a respecter la charte')){await i.reply({content:'✍️ Recopie exactement : « Je m’engage à respecter la charte ».',...E});return true;}
  s.charterSignatures??={};s.charterSignatures[i.user.id]={roblox:v('roblox').slice(0,40),game:v('game').slice(0,80),at:Date.now()};save();
  const staffId=[...i.guild.channels.cache.values()].find(c=>c.type===ChannelType.GuildText&&hasWords(c.name,['staff']))?.id||s.config?.logs;
  const c=staffId&&await i.guild.channels.fetch(staffId).catch(()=>null);
  const e=new EmbedBuilder().setColor(0x8e44ad).setTitle('✍️ Charte de développement signée').setDescription([
   `**Discord** : <@${i.user.id}> (${i.user.tag})`,`**Roblox** : ${v('roblox')}`,`**Projet** : ${v('game')}`,'',
   `Je soussigné(e) **${v('roblox')}** (Discord : ${i.user.tag}) déclare avoir lu, compris et accepté sans réserve la Charte Officielle de Développement de **${i.guild.name}** pour le projet **${v('game')}**.`].join('\n').slice(0,4000)).setTimestamp();
  const devRole=[...(i.guild.roles?.cache?.values?.()||[])].find(r=>!r.managed&&tierOf(r.name)===2);
  s.charterSignatures[i.user.id].roles=devRole?[devRole.id]:[];s.charterSignatures[i.user.id].status='pending';save();
  e.addFields({name:'Décision',value:'⏳ En attente — choisis les rôles à donner, puis **Accepter** ou **Refuser**.\n🎮 Le rôle dans le **groupe Roblox** reste à donner par un fondateur ou un gérant.'});
  await c?.send?.({embeds:[e],components:signComponents(i.user.id,s.charterSignatures[i.user.id].roles),allowedMentions:{parse:[]}}).catch(()=>{});
  await i.reply({content:'✍️ Signature enregistrée et envoyée aux fondateurs et gérants. Tu recevras un message privé dès qu’elle sera acceptée.',...E});
  return true;
 }
 return false;
}
