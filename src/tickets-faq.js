// V31.5 — FAQ automatique des tickets.
// Le staff enregistre des réponses (mots-clés → réponse). À l'ouverture d'un ticket, NexGuard
// propose la réponse qui correspond le mieux à la demande, avec deux boutons pour le membre.
import {ActionRowBuilder,ButtonBuilder,ButtonStyle,EmbedBuilder,MessageFlags,PermissionFlagsBits as P} from 'discord.js';
import {getGuild,save} from './store.js';

export const FAQ_MAX=15;
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
/** « remboursement, rembourser , paiement » → ['remboursement','rembourser','paiement'] */
export function parseKeywords(text){return [...new Set(String(text||'').split(/[,;\n]/).map(x=>norm(x).trim()).filter(x=>x.length>=2&&x.length<=40))].slice(0,10);}
/** Renvoie l'entrée FAQ dont le plus de mots-clés apparaissent dans le texte (au moins un). */
export function matchFaq(list,text){
 const t=` ${norm(text).replace(/[^\p{L}\p{N}]+/gu,' ')} `;let best=null,score=0;
 for(const e of list||[]){
  const n=(e.keys||[]).filter(k=>t.includes(` ${k.replace(/[^\p{L}\p{N}]+/gu,' ').trim()} `)||(k.length>=5&&t.includes(k))).length;
  if(n>score){best=e;score=n;}
 }
 return best;
}
export function addFaq(s,{keys,title,answer},max=FAQ_MAX){
 s.ticketFaq??=[];const k=parseKeywords(keys);
 if(!k.length||!String(title||'').trim()||!String(answer||'').trim())return {ok:false,error:'Il faut au moins un mot-clé, un titre et une réponse.'};
 if(s.ticketFaq.length>=max)return {ok:false,error:`Maximum ${max} réponses : supprimes-en une d’abord.`};
 const id=Date.now().toString(36)+Math.random().toString(36).slice(2,5);
 s.ticketFaq.push({id,keys:k,title:String(title).trim().slice(0,80),answer:String(answer).trim().slice(0,1500),used:0,solved:0});
 return {ok:true,id};
}
export function removeFaq(s,id){const before=(s.ticketFaq||[]).length;s.ticketFaq=(s.ticketFaq||[]).filter(e=>e.id!==id);return s.ticketFaq.length<before;}

/** Appelé juste après la création d'un ticket. */
export async function suggestFaq(channel,s,ticket){
 if(s.config?.ticketFaqOff||!(s.ticketFaq||[]).length)return false;
 const text=[ticket.reason,...(ticket.answers||[]).map(a=>a.a)].join(' ');
 const e=matchFaq(s.ticketFaq,text);if(!e)return false;
 e.used=(e.used||0)+1;ticket.faq=e.id;save();
 const embed=new EmbedBuilder().setColor(0x5865f2).setTitle(`💡 ${e.title}`).setDescription(e.answer).setFooter({text:'Réponse automatique • un membre du staff reste disponible'});
 const row=new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId('ngfaq:yes').setEmoji('✅').setLabel('Ça répond à ma question').setStyle(ButtonStyle.Success),
  new ButtonBuilder().setCustomId('ngfaq:no').setEmoji('🙋').setLabel('J’ai besoin du staff').setStyle(ButtonStyle.Secondary));
 await channel.send({content:`<@${ticket.owner}>, voici peut-être la réponse à ta question :`,embeds:[embed],components:[row],allowedMentions:{users:[ticket.owner]}}).catch(()=>{});
 return true;
}

export async function handleFaqButtons(i){
 if(!i.isButton?.()||!String(i.customId||'').startsWith('ngfaq:'))return false;
 const s=getGuild(i.guildId),t=s.tickets?.[i.channelId];
 const E={flags:MessageFlags.Ephemeral};
 if(!t){await i.reply({content:'Ce ticket n’existe plus.',...E});return true;}
 const staff=i.memberPermissions?.has(P.ManageChannels)||(s.config.staffRole&&i.member?.roles?.cache?.has(s.config.staffRole));
 if(i.user.id!==t.owner&&!staff){await i.reply({content:'Seul l’auteur du ticket peut répondre.',...E});return true;}
 const e=(s.ticketFaq||[]).find(x=>x.id===t.faq);
 if(i.customId==='ngfaq:yes'){
  if(e)e.solved=(e.solved||0)+1;t.faqSolved=true;save();
  await i.update({components:[]}).catch(()=>{});
  await i.channel.send({content:`✅ <@${t.owner}> indique que la réponse automatique a résolu sa demande. Le staff peut fermer le ticket.`,allowedMentions:{parse:[]}}).catch(()=>{});
 } else {
  t.faqSolved=false;save();
  await i.update({components:[]}).catch(()=>{});
  await i.channel.send({content:'🙋 D’accord, un membre du staff va te répondre ici. Tu peux déjà ajouter des détails ou des captures.',allowedMentions:{parse:[]}}).catch(()=>{});
 }
 return true;
}

/** Nombre de tickets ouverts et non pris en charge, créés avant celui-ci. */
export function queuePosition(tickets,channelId){
 const me=tickets?.[channelId];if(!me)return 0;
 return Object.entries(tickets).filter(([id,t])=>id!==channelId&&t.status!=='closed'&&!t.claimedBy&&(t.created||0)<(me.created||0)).length;
}

/** V40.1 : message « file d'attente » tenu à jour dans chaque ticket non pris en charge. */
export function queueText(pos){return pos<=1?'🕓 **En attente d’un membre du staff**\nTu es **le prochain** dans la file : un membre de l’équipe va prendre ton ticket très bientôt.':`🕓 **En attente d’un membre du staff**\nPosition dans la file : **${pos}** — ${pos-1} ticket(s) en attente avant le tien. Merci de patienter, l’équipe arrive.`;}
export const CLAIMED_TEXT='✅ **Ton ticket est pris en charge** : un membre de l’équipe s’occupe de ta demande.';
export async function refreshQueue(guild,s){
 let changed=false;
 for(const [cid,t] of Object.entries(s.tickets||{})){
  if(t.status==='closed'||!t.created)continue;
  const want=t.claimedBy?'claimed':String(queuePosition(s.tickets,cid)+1);
  if(t.queueShown===want)continue;
  if(t.claimedBy&&!t.queueMsg){t.queueShown=want;changed=true;continue;}
  const c=guild.channels.cache.get(cid)||await guild.channels.fetch(cid).catch(()=>null);if(!c?.send)continue;
  const content=t.claimedBy?CLAIMED_TEXT:queueText(Number(want));
  let m=t.queueMsg?await c.messages.fetch(t.queueMsg).catch(()=>null):null;
  if(m)await m.edit({content}).catch(()=>{});else{m=await c.send({content,allowedMentions:{parse:[]}}).catch(()=>null);if(m)t.queueMsg=m.id;}
  t.queueShown=want;changed=true;
 }
 if(changed)save();
}
