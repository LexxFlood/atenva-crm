import {all,get} from './db.js';
import {googleStatus} from './google-calendar.js';
import {whatsappDeliveryStatus} from './whatsapp.js';
import {metaOauthStatus} from './integrations.js';
import {buildAgendaNotices,agendaTasks} from './agenda-notices.js';
const preference="CASE WHEN json_valid(pref.value) THEN pref.value ELSE '{}' END";
export function inboxNotifications(companyId,userId){
 const field=name=>`json_extract(${preference},'$.${name}')`,prefix=`inbox:${companyId}:${userId}:`,from=`FROM conversations c JOIN contacts ct ON ct.id=c.contact_id LEFT JOIN settings pref ON pref.key=?||c.id`,where=`WHERE ct.company_id=? AND (c.unread_count>0 OR ${field('manual_unread')}=1) AND COALESCE(${field('archived')},0)=0 AND COALESCE(${field('muted_until')},'')!='forever' AND COALESCE(julianday(${field('muted_until')})>julianday('now'),0)=0 AND NOT(COALESCE(${field('deleted_before')},0)!=0 AND COALESCE((SELECT MAX(id) FROM messages WHERE conversation_id=c.id),0)<=MAX(0,COALESCE(${field('deleted_before')},0)))`;
 const params=[prefix,companyId],total=Number(get(`SELECT COUNT(*) AS n ${from} ${where}`,params).n);
 const conversations=all(`SELECT c.id,ct.name,CASE WHEN ${field('manual_unread')}=1 THEN MAX(1,c.unread_count) ELSE c.unread_count END AS unread_count,(SELECT substr(content,1,300) FROM messages WHERE conversation_id=c.id ORDER BY julianday(created_at) DESC,id DESC LIMIT 1) AS last_message ${from} ${where} ORDER BY COALESCE(${field('pinned')},0) DESC,julianday(c.last_message_at) DESC,c.id DESC LIMIT 4`,params);
 return {conversations,total};
}
export function notificationSummary(companyId,userId){const delivery=whatsappDeliveryStatus(companyId),google=googleStatus(companyId);return {workflow:all("SELECT a.id,a.title,a.description,a.severity,a.deal_id FROM workflow_alerts a WHERE a.company_id=? AND a.status='open' AND(a.assigned_to=? OR a.assigned_to IS NULL) ORDER BY a.id DESC LIMIT 8",[companyId,userId]),inbox:inboxNotifications(companyId,userId),agenda:buildAgendaNotices(agendaTasks(companyId)),whatsapp:{connected:delivery.configured,reachable:delivery.configured||metaOauthStatus().configured},google:{configured:google.configured,connected:google.connected}};}
