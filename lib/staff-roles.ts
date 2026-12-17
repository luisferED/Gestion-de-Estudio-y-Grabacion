export const ROLES=["REALIZADOR","SONIDISTA","OPERADOR DE VTR","CAMARÓGRAFO","ASISTENTE DE SONIDO","TÉCNICO","ILUMINADOR","TITULADOR"];
export const canCreateRole = (role?: string | null) =>
  role === "administrador" || role === "jefe_operaciones";
export function normalizeRole(value: unknown) {
  return typeof value === "string" ? value.normalize("NFC").trim().replace(/\s+/gu, " ").toUpperCase().normalize("NFC") : "";
}
export function reservedRole(name: string) {
  return ROLES.includes(name) || name.normalize("NFD").replace(/\p{M}/gu, "") === "TECNICO";
}
