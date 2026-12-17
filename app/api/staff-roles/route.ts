import { env } from "cloudflare:workers";
import { canCreateRole, normalizeRole, reservedRole } from "../../../lib/staff-roles";

export async function GET() {
  const rows = await env.DB.prepare("SELECT name FROM staff_roles ORDER BY name").all<{name:string}>();
  return Response.json({roles: rows.results.map(row => row.name)}, {headers:{"Cache-Control":"no-store"}});
}

export async function POST(request: Request) {
  if (!canCreateRole(request.headers.get("x-ed-user-role")))
    return Response.json({error:"Sin permiso para crear cargos."}, {status:403});
  const body = await request.json().catch(() => null) as {name?:unknown} | null;
  const name = normalizeRole(body?.name);
  if (name.length < 2 || name.length > 80 || !/^[\p{L}\p{N}][\p{L}\p{M}\p{N} .()&/-]*$/u.test(name))
    return Response.json({error:"Ingrese un cargo válido de 2 a 80 caracteres."}, {status:400});
  const duplicate = () => Response.json({error:"El cargo ya existe."}, {status:409});
  if (reservedRole(name)) return duplicate();
  const result = await env.DB.prepare("INSERT INTO staff_roles (name) VALUES (?) ON CONFLICT(name) DO NOTHING").bind(name).run();
  return result.meta.changes ? Response.json({name}, {status:201}) : duplicate();
}
