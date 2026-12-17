import {useEffect, useState} from "react";
import {appFetch} from "../lib/app-path";
import {ROLES} from "../lib/staff-roles";

export function useStaffRoles(enabled: boolean) {
  const [roles,setRoles] = useState(ROLES);
  const [failed,setFailed] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    appFetch("/api/staff-roles").then(async response => {
      if (!response.ok) throw Error();
      const data = await response.json() as {roles:string[]};
      if (active) {
        setRoles(current => [...new Set([...current,...data.roles])]);
        setFailed(false);
      }
    }).catch(() => {if (active) setFailed(true)});
    return () => { active = false };
  },[enabled]);
  return {roles,failed,add:(name:string)=>setRoles(current=>[...new Set([...current,name])])};
}
