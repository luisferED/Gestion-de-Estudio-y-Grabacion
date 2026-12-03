import { eq } from "drizzle-orm";
import { getDb } from "../../../db";
import { technicalStaff } from "../../../db/schema";
import { assignOperators, requiresManualAssignment } from "../../../lib/operator-roster";

export async function GET(request:Request){
  const url=new URL(request.url),date=url.searchParams.get("date")||"",resource=url.searchParams.get("resource")||"",program=url.searchParams.get("program")||"",start=url.searchParams.get("start")||"",end=url.searchParams.get("end")||"",roles=(url.searchParams.get("roles")||"").split("|").filter(Boolean);
  const canListChromaStaff=resource==="chroma"&&["administrador","jefe_operaciones","productor"].includes(request.headers.get("x-ed-user-role")||"");
  const manualStaff=canListChromaStaff
    ? (await getDb().select({id:technicalStaff.id,name:technicalStaff.name,role:technicalStaff.role}).from(technicalStaff).where(eq(technicalStaff.active,true))).filter(person=>roles.includes(person.role))
    : [];
  return Response.json({assignments:await assignOperators(date,resource,program,start,end,roles),mode:requiresManualAssignment(date,resource)?"jefe_operaciones":"automatico",manualStaff});
}
