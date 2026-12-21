const T={String:3,Integer:4,Boolean:5,User:6,Channel:7,Role:8,Mentionable:9,Number:10,Attachment:11};
function B(json={}){const p=new Proxy({},{get(_,k){
 if(k==='toJSON')return()=>json;
 if(k==='addSubcommand')return f=>{const s=B({type:1,options:[]});f(s);(json.options??=[]).push(s.toJSON());return p;};
 if(k==='addSubcommandGroup')return f=>{const s=B({type:2,options:[]});f(s);(json.options??=[]).push(s.toJSON());return p;};
 const m=/^add(\w+)Option$/.exec(k);if(m)return f=>{const s=B({type:T[m[1]]});typeof f==='function'?f(s):null;(json.options??=[]).push(s.toJSON());return p;};
 if(k==='addComponents'||k==='addOptions')return(...c)=>{(json[k==='addComponents'?'components':'options']??=[]).push(...c.flat().map(x=>x?.toJSON?x.toJSON():x));return p;};
 if(k==='addChoices')return(...c)=>{(json.choices??=[]).push(...c.flat());return p;};
 if(typeof k==='string'&&k.startsWith('set'))return v=>{json[k[3].toLowerCase()+k.slice(4)]=v;return p;};
 return(...a)=>p;}});return p;}
export class SlashCommandBuilder{constructor(){return B({});}}
const anyObj=()=>new Proxy({},{get:(_,k)=>typeof k==='string'?k:undefined});
export const PermissionFlagsBits=new Proxy({},{get:(_,k)=>1n});
export const ChannelType=new Proxy({GuildText:0,DM:1,GuildVoice:2,GroupDM:3,GuildCategory:4,GuildAnnouncement:5,AnnouncementThread:10,PublicThread:11,PrivateThread:12,GuildStageVoice:13,GuildDirectory:14,GuildForum:15,GuildMedia:16},{get:(t,k)=>t[k]??0});
export const AuditLogEvent={ChannelDelete:12,RoleDelete:32,MemberBanAdd:22,MemberKick:20,WebhookCreate:50},ButtonStyle=anyObj(),TextInputStyle=anyObj(),ActivityType=anyObj(),PresenceUpdateStatus=anyObj(),Events=anyObj(),GatewayIntentBits=anyObj(),Partials=anyObj(),MessageFlags={Ephemeral:64},Routes={};
class G{constructor(){return B({});}}
export const AttachmentBuilder=G,UserSelectMenuBuilder=G,ChannelSelectMenuBuilder=G,RoleSelectMenuBuilder=G,ActionRowBuilder=G,ButtonBuilder=G,EmbedBuilder=G,ModalBuilder=G,StringSelectMenuBuilder=G,TextInputBuilder=G,REST=G,Client=G;
