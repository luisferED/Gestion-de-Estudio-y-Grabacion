import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';

const source=await readFile(new URL('../lib/duty-pdf.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source.replace('"jspdf"',JSON.stringify(import.meta.resolve('jspdf'))),
  {compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {createDutyPdf}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const row={id:1,active:true,date:'2026-12-17',staffName:'ANA PRUEBA',role:'COLORISTA SÉNIOR',
  startTime:'08:00',endTime:'12:00',resource:'estudio',notes:'Revisar consola'};

test('PDF de turno de jueves y sábado sin depender de una ventana emergente',()=>{
  for(const [date,day] of [['2026-12-17','jueves'],['2026-12-19','sábado']]){
    const pdf=createDutyPdf([{...row,date},{...row,date:'2026-12-20',active:false}],v=>v);
    const bytes=Buffer.from(pdf.output('arraybuffer'));
    assert.equal(bytes.subarray(0,5).toString(),'%PDF-');
    assert.match(bytes.toString('latin1'),new RegExp('TURNO · '+day+', '+date.slice(-2)+' de diciembre de 2026'));
    assert.equal(pdf.getNumberOfPages(),1);
  }
});

test('El comunicado pagina grupos grandes y no mezcla fechas activas',()=>{
  const rows=Array.from({length:60},(_,id)=>({...row,id,staffName:'OPERADOR '+id}));
  assert.ok(createDutyPdf(rows,v=>v).getNumberOfPages()>1);
  assert.throws(()=>createDutyPdf([row,{...row,date:'2026-12-18'}],v=>v));
  assert.throws(()=>createDutyPdf([{...row,active:false}],v=>v));
});
