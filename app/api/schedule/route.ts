import { and, asc, eq, sql } from "drizzle-orm";
import { env } from "cloudflare:workers";
import { getDb } from "../../../db";
import { reservations, scheduleBlocks } from "../../../db/schema";
import { assignOperators } from "../../../lib/operator-roster";
import { canEditFixed, fixedBlocksForBooking, fixedOccursOn, fixedRunsOn } from "../../../lib/fixed-schedule";
const DEFAULTS=[
{startTime:"08:00",endTime:"09:00",title:"Preparación Para Ellas",program:"PARA ELLAS",color:"#D1709A",kind:"preparación"},{startTime:"09:00",endTime:"11:00",title:"Para Ellas · En vivo",program:"PARA ELLAS",color:"#D1709A",kind:"en vivo"},{startTime:"11:00",endTime:"11:15",title:"Avance informativo y grabación avance informativo",program:"NOTICIERO MEDIO DIA",color:"#D45B55",kind:"vivo + grabación"},{startTime:"12:00",endTime:"12:15",title:"Grabación cápsulas Espectáculos · Cultura",program:"NOTICIERO MEDIO DIA",color:"#E5A23B",kind:"grabación"},{startTime:"12:30",endTime:"14:00",title:"Noticiero · En vivo",program:"NOTICIERO MEDIO DIA",color:"#4976BA",kind:"en vivo"},{startTime:"18:00",endTime:"20:00",title:"De tu taco · En vivo",program:"DE TU TACO",color:"#2F9678",kind:"en vivo"},{startTime:"20:00",endTime:"20:30",title:"Preparación editorial",program:"ON",color:"#7650A8",kind:"preparación"},{startTime:"20:30",endTime:"21:00",title:"Editorial ON",program:"ON",color:"#7650A8",kind:"grabación"},{startTime:"21:00",endTime:"22:00",title:"ON · En vivo",program:"ON",color:"#7650A8",kind:"en vivo"}];
const RADIO=[
{startTime:"06:00",endTime:"08:00",title:"A Primera Hora",program:"A PRIMERA HORA",color:"#4976BA",kind:"en vivo",weekdays:"1,2,3,4,5",resource:"radio"},{startTime:"08:00",endTime:"09:00",title:"Influyentes",program:"INFLUYENTES",color:"#D45B55",kind:"en vivo",weekdays:"1,2,3,4,5",resource:"radio"},{startTime:"09:00",endTime:"11:00",title:"Simple y Claro",program:"SIMPLE Y CLARO",color:"#56A68A",kind:"en vivo",weekdays:"1,2,3,4,5",resource:"radio"},{startTime:"11:00",endTime:"12:30",title:"Diez La Última Jugada",program:"DIEZ LA ULTIMA JUGADA",color:"#E5A23B",kind:"en vivo",weekdays:"1,2,3,4,5",resource:"radio"},{startTime:"14:00",endTime:"16:00",title:"Aquí Estoy",program:"A QUI ESTOY",color:"#8D6CC4",kind:"en vivo",weekdays:"1,2,3,4,5",resource:"radio"},{startTime:"16:00",endTime:"18:00",title:"Doble Perspectiva",program:"DOBLE PERSPECTIVA",color:"#4B9A9A",kind:"en vivo",weekdays:"1,2,3,4,5",resource:"radio"},{startTime:"18:00",endTime:"19:00",title:"Dinero",program:"DINERO",color:"#B48735",kind:"en vivo",weekdays:"1,2,3,4,5",resource:"radio"},{startTime:"19:00",endTime:"20:00",title:"Noticiero",program:"NOTICIERO NOCHE",color:"#345F91",kind:"en vivo",weekdays:"1,2,3,4,5",resource:"radio"},{startTime:"08:00",endTime:"12:00",title:"¡Qué Semana!",program:"¡QUÉ SEMANA!",color:"#C65B86",kind:"en vivo",weekdays:"6",resource:"radio"},{startTime:"12:00",endTime:"13:00",title:"A Todo Motor",program:"A TODO MOTOR",color:"#D47735",kind:"en vivo",weekdays:"6",resource:"radio"},{startTime:"13:00",endTime:"14:00",title:"Noticiero Fin de Semana",program:"NOTICIERO FIN DE SEMANA",color:"#3D75A8",kind:"en vivo",weekdays:"6",resource:"radio"}];
type AssignedMember={name:string;role:string};
const parseStaff=(value:string)=>{try{return JSON.parse(value||"[]") as AssignedMember[]}catch{return []}};
const minutes=(value:string)=>{const [hour,minute]=value.split(":").map(Number);return hour*60+minute};
function validateBlock(value:{program?:string;title?:string;resource?:string;startTime?:string;endTime?:string;weekdays?:string}){if(!value.program?.trim()||!value.title?.trim())return "Indique el programa y el nombre visible del bloque.";if(!["radio","estudio","exteriores","chroma"].includes(value.resource||""))return "Seleccione Estudio I, Estudio II, Exteriores o Chroma.";if(!value.startTime||!value.endTime||minutes(value.startTime)>=minutes(value.endTime))return "La hora de fin debe ser posterior a la hora de inicio.";if(!value.weekdays?.split(",").filter(Boolean).length)return "Seleccione al menos un día para la frecuencia.";return ""}
async function seed(){
  const db=getDb(),existing=await db.select().from(scheduleBlocks);
  // Las filas inactivas cuentan como existentes para impedir que se vuelvan a sembrar.
  if(!existing.length)await db.insert(scheduleBlocks).values(DEFAULTS.map(block=>({...block,resource:"estudio"})));
  if(!existing.some(block=>block.resource==="radio")){
    // D1 permite hasta 100 parámetros por sentencia.
    await db.batch([db.insert(scheduleBlocks).values(RADIO.slice(0,6)),db.insert(scheduleBlocks).values(RADIO.slice(6))]);
  }
  const rows=await db.select().from(scheduleBlocks);
  for(const block of rows.filter(item=>item.active&&!parseStaff(item.assignedStaff).length)){
    const firstDay=Number(block.weekdays.split(",")[0]),dayOffset=firstDay===0?6:firstDay-1,date=`2026-07-${String(20+dayOffset).padStart(2,"0")}`;
    const assignedStaff=(await assignOperators(date,block.resource,block.program,block.startTime,block.endTime)).map(({name,role})=>({name,role}));
    if(assignedStaff.length)await db.update(scheduleBlocks).set({assignedStaff:JSON.stringify(assignedStaff)}).where(and(eq(scheduleBlocks.id,block.id),eq(scheduleBlocks.active,true),eq(scheduleBlocks.assignedStaff,block.assignedStaff)));
  }
}
export async function GET(){try{if((env as unknown as Record<string,string>).SEED_DEMO_DATA==="true"){await seed();}const blocks=await getDb().select().from(scheduleBlocks).orderBy(asc(scheduleBlocks.startTime));return Response.json({blocks:blocks.map(block=>({...block,assignedStaff:parseStaff(block.assignedStaff)}))})}catch(e){return Response.json({error:e instanceof Error?e.message:"Error"},{status:500})}}
export async function POST(request:Request){try{const p=await request.json() as typeof DEFAULTS[number]&{assignedStaff?:AssignedMember[]};const issue=validateBlock(p);if(issue)return Response.json({error:issue},{status:400});const [block]=await getDb().insert(scheduleBlocks).values({...p,dateExceptions:{},program:p.program.trim().toUpperCase(),title:p.title.trim(),assignedStaff:JSON.stringify(p.assignedStaff||[])}).returning();return Response.json({block:{...block,assignedStaff:parseStaff(block.assignedStaff)}},{status:201})}catch(e){return Response.json({error:e instanceof Error?e.message:"Error"},{status:500})}}
async function updateOccurrence(request:Request, {id,date,action}:{id:number;date:string;action:string}){
  if(!canEditFixed(request.headers.get("x-ed-user-role")||""))return Response.json({error:"Modificación de grilla no autorizada."},{status:403});
  const day = typeof date==="string" && /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T12:00:00Z`) : null;
  if(!day || Number.isNaN(day.getTime()) || day.toISOString().slice(0,10)!==date || !["omit","omit-weekday","restore"].includes(action))
    return Response.json({error:"Fecha o acción inválida."},{status:400});
  const db=getDb(), [before]=await db.select().from(scheduleBlocks).where(eq(scheduleBlocks.id,id));
  if(!before)return Response.json({error:"Bloque inexistente."},{status:404});
  if(!fixedOccursOn(before,date))return Response.json({error:"El bloque no tiene programación activa para esa fecha."},{status:409});
  if(action==="restore"&&!fixedRunsOn(before,date)){
    const bookings=await db.select().from(reservations).where(and(eq(reservations.date,date),eq(reservations.locationType,before.resource)));
    const restored={...before,dateExceptions:{}};
    const conflict=bookings.some(booking=>!["cancelada","denegada"].includes(booking.status)
      && !(booking.fixedOverride&&["aprobada","retrasada","completada"].includes(booking.status))
      && fixedBlocksForBooking([restored],booking).length>0);
    if(conflict)return Response.json({error:"Hay una reserva en esa franja o en su margen operativo. La fecha sigue omitida."},{status:409});
  }
  const datePath=`$."${date}"`;
  const dateExceptions=action==="omit-weekday"
    ? sql`json_set(${scheduleBlocks.dateExceptions}, ${datePath}, 'omit', ${`$."weekday:${date}"`}, 'omit')`
    : sql`json_set(${scheduleBlocks.dateExceptions}, ${datePath}, ${action})`;
  const [block]=await db.update(scheduleBlocks).set({dateExceptions}).where(and(eq(scheduleBlocks.id,id),eq(scheduleBlocks.active,true),eq(scheduleBlocks.weekdays,before.weekdays))).returning();
  if(!block)return Response.json({error:"La programación cambió. Vuelva a abrir el bloque."},{status:409});
  return Response.json({block:{...block,assignedStaff:parseStaff(block.assignedStaff)}});
}
export async function PATCH(request:Request){
  try{
    const p=await request.json() as typeof DEFAULTS[number]&{id:number;resource:string;weekdays:string;active?:boolean;assignedStaff?:AssignedMember[];action?:string;date?:string};
    if(!p.id)return Response.json({error:"Bloque inválido."},{status:400});
    if(p.action)return await updateOccurrence(request,{id:p.id,date:p.date||"",action:p.action});
    const issue=validateBlock(p);if(issue)return Response.json({error:issue},{status:400});
    const {resource,weekdays,active,startTime,endTime,kind,color}=p;
    const [block]=await getDb().update(scheduleBlocks).set({resource,weekdays,active,startTime,endTime,kind,color,program:p.program.trim().toUpperCase(),title:p.title.trim(),assignedStaff:JSON.stringify(p.assignedStaff||[])}).where(eq(scheduleBlocks.id,p.id)).returning();
    if(!block)return Response.json({error:"Bloque inexistente."},{status:404});
    return Response.json({block:{...block,assignedStaff:parseStaff(block.assignedStaff)}});
  }catch(e){return Response.json({error:e instanceof Error?e.message:"Error"},{status:500})}
}
export async function DELETE(request:Request){try{const p=await request.json() as {id:number};if(!p.id)return Response.json({error:"Bloque inválido."},{status:400});const [block]=await getDb().update(scheduleBlocks).set({active:false}).where(eq(scheduleBlocks.id,p.id)).returning({id:scheduleBlocks.id});if(!block)return Response.json({error:"Bloque inexistente."},{status:404});return Response.json({ok:true})}catch(e){return Response.json({error:e instanceof Error?e.message:"No se pudo desactivar el horario."},{status:500})}}
