import {jsPDF} from "jspdf";

type DutyRow = {
  id:number; active:boolean; date:string; staffName:string; role:string;
  resource:string; startTime:string; endTime:string; notes:string;
};

export function createDutyPdf(items:DutyRow[], labelResource:(value:string)=>string) {
  const rows=items.filter(row=>row.active).sort((a,b)=>
    a.startTime.localeCompare(b.startTime)||a.staffName.localeCompare(b.staffName,"es"));
  const date=rows[0]?.date;
  if(!date||rows.some(row=>row.date!==date)) throw Error("El comunicado requiere una única fecha activa");
  const dateText=new Date(date+"T12:00:00").toLocaleDateString("es-BO",{weekday:"long",day:"2-digit",month:"long",year:"numeric"});
  const issued=new Date().toLocaleDateString("es-BO",{day:"2-digit",month:"long",year:"numeric"});
  const reference=`TF-${date.replaceAll("-","")}-${String(Math.min(...rows.map(row=>row.id))).padStart(4,"0")}`;
  const doc=new jsPDF({unit:"mm",format:"a4",compress:true});
  doc.setProperties({title:"TURNO · "+dateText,author:"EL DEBER · Operaciones"});
  const ink="#15283a",navy="#183755",muted="#52677c",red="#d9272e",line="#cdd9e3";
  const font=(size:number,bold=false,color=ink)=>doc.setFont("helvetica",bold?"bold":"normal").setFontSize(size).setTextColor(color);
  const wrap=(text:string,width:number):string[]=>doc.splitTextToSize(text,width);
  const unique=(values:string[])=>[...new Set(values.filter(Boolean))];
  let y=0;
  function header(){
    doc.setFillColor(red).rect(14,14,14,14,"F");
    font(16,true,"#ffffff").text("ED",21,23,{align:"center"});
    font(12,true).text("EL DEBER · OPERACIONES",32,20);
    font(7,false,muted).text("GESTIÓN DE USO DE ESTUDIOS Y GRABACIONES",32,25);
    font(10,true).text(reference,196,20,{align:"right"});
    font(8,false,muted).text("Emitido el "+issued,196,25,{align:"right"});
    doc.setDrawColor(red).setLineWidth(.7).line(14,32,196,32);
    font(9,true,muted).text("C O M U N I C A C I Ó N   I N T E R N A",105,42,{align:"center"});
    font(18,true).text("TURNO · "+dateText,105,52,{align:"center",maxWidth:182});
    doc.setDrawColor(line).setLineWidth(.25).line(14,277,196,277);
    font(8,false,muted).text("Documento interno · EL DEBER",14,282).text(reference,196,282,{align:"right"});
    y=63;
  }
  function space(height:number){
    if(y+height<=273)return false;
    doc.addPage();
    header();
    return true;
  }
  function section(title:string){
    font(10,true,navy).text(title,14,y+5);
    y+=9;
  }
  function fact(x:number,width:number,title:string,lines:string[],height:number){
    doc.setDrawColor(line).rect(x,y,width,height);
    doc.setFillColor(navy).rect(x,y,1,height,"F");
    font(8,true,muted).text(title,x+4,y+5);
    font(10,true).text(lines,x+4,y+11);
  }
  header();
  font(10).text("Por medio del presente se comunica la asignación del siguiente turno. El personal detallado deberá presentarse en el horario indicado y coordinar previamente los requerimientos de la actividad con la Jefatura de Operaciones.",14,y,{maxWidth:182});
  y+=15;
  fact(14,182,"FECHA",[dateText],15);
  y+=18;
  const times=unique(rows.map(row=>row.startTime+" a "+row.endTime));
  const places=unique(rows.map(row=>labelResource(row.resource)));
  for(let i=0;i<Math.max(times.length,places.length);i+=24){
    const left=times.slice(i,i+24),right=places.slice(i,i+24);
    const height=11+Math.max(left.length,right.length)*4.2;
    space(height);
    fact(14,89,"HORARIO",left,height);
    fact(107,89,"ESPACIO",right,height);
    y+=height+5;
  }
  function tableHeader(){
    section("PERSONAL ASIGNADO");
    doc.setFillColor(navy).rect(14,y,182,9,"F");
    font(9,true,"#ffffff").text("N.º",17,y+6).text("PERSONAL",30,y+6).text("FUNCIÓN",96,y+6).text("HORARIO",161,y+6);
    y+=9;
  }
  space(30);
  tableHeader();
  rows.forEach((row,index)=>{
    font(10,true);
    const names=wrap(row.staffName,61),roles=wrap(row.role,60);
    for(let i=0;i<Math.max(names.length,roles.length);i+=38){
      const name=names.slice(i,i+38),role=roles.slice(i,i+38);
      const height=5+4.3*Math.max(name.length,role.length);
      if(space(height))tableHeader();
      doc.setDrawColor(line).rect(14,y,182,height);
      font(10).text(String(index+1),17,y+6).text(role,96,y+6).text(row.startTime+"–"+row.endTime,161,y+6);
      font(10,true).text(name,30,y+6);
      y+=height;
    }
  });
  y+=5;
  font(10);
  const notes=wrap(unique(rows.map(row=>row.notes)).join(" · ")||"Sin observaciones.",174);
  while(notes.length){
    space(22);
    section("OBSERVACIONES");
    const block=notes.splice(0,Math.floor((273-y-6)/4.3));
    const height=6+block.length*4.3;
    doc.setDrawColor(line).rect(14,y,182,height);
    font(10).text(block,18,y+6);
    y+=height;
  }
  return doc;
}
