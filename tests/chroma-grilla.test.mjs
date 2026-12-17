import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

test('Chroma lifecycle and fixed-date exceptions on isolated D1 with approved migrations', async () => {
  const bundled = await build({
    stdin: { contents: `
      import * as reservations from './app/api/reservations/route';
      import * as schedule from './app/api/schedule/route';
      import * as metrics from './app/api/metrics/route';
      import * as operators from './app/api/operators/route';
      import * as programs from './app/api/programs/route';
      import * as roles from './app/api/staff-roles/route';
      import * as staff from './app/api/staff/route';
      import * as shifts from './app/api/work-shifts/route';
      import * as duty from './app/api/duty-shifts/route';
      const routes = {duty,reservations,schedule,metrics,operators,programs,roles,staff,shifts};
      export default {fetch(request) {
        const route = routes[new URL(request.url).pathname.slice(1)];
        return route[request.method](request);
      }};
    `, resolveDir: process.cwd() },
    bundle: true, write: false, format: 'esm', platform: 'neutral',
    external: ['cloudflare:workers', 'node:*'],
  });
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: true, script: bundled.outputFiles[0].text,
    compatibilityDate: '2026-07-29', compatibilityFlags: ['nodejs_compat'],
    d1Databases: { DB: '00000000-0000-4000-8000-000000000000' },
    bindings: { SEED_DEMO_DATA: 'true' },
  }));
  try {
    const db = await mf.getD1Database('DB');
    const manifest = JSON.parse(await readFile('tools/migrations-approved.json', 'utf8'));
    assert.equal(Object.keys(manifest).length, 26);
    for (const name of Object.keys(manifest).sort()) {
      const sql = await readFile('drizzle/' + name, 'utf8');
      const statements = name.startsWith('0021_')
        ? sql.match(/CREATE TRIGGER[\s\S]*?END;/g)
        : sql.replace(/^\s*--.*$/gm, '').split(';').map(s=>s.trim()).filter(Boolean);
      for (const statement of statements) await db.prepare(statement).run();
    }
    await db.prepare("INSERT INTO users(email,name,program,role) VALUES ('ops@example.test','Ops','Fixture','jefe_operaciones'),('owner@example.test','Owner','Fixture','produccion'),('producer@example.test','Producer','Fixture','productor')").run();
    await db.prepare("INSERT INTO technical_staff(name,role,active) VALUES ('ACTIVE PERSON','SONIDISTA',1),('INACTIVE PERSON','SONIDISTA',0)").run();
    const send = async (resource, method, payload, role='jefe_operaciones', email='ops@example.test') => {
      const response = await mf.dispatchFetch('http://fixture.test/' + resource, {
        method, headers: {'x-ed-user-email':email,'x-ed-user-role':role,'content-type':'application/json'},
        ...(payload ? {body:JSON.stringify(payload)} : {}),
      });
      return {status:response.status, data:await response.json()};
    };
    const expect = (response, status) => (assert.equal(response.status, status, JSON.stringify(response.data)), response.data);
    const date = '2026-11-18';
    const fixture = {date,startTime:'11:30',endTime:'12:00',title:'Fixture',program:'Fixture',
      requester:'Owner',requesterEmail:'owner@example.test',locationType:'chroma',crewDetail:'SONIDISTA'};
    const post = (values={}) => send('reservations','POST',{...fixture,...values});
    const chroma = expect(await post({manualAssignments:[{role:'SONIDISTA',name:'ACTIVE PERSON'}]}),201);
    assert.deepEqual(chroma.reservation.assignedOperators,[]);
    assert.equal(chroma.emailStatus,'pendiente_configuracion');
    for (const locationType of ['estudio','radio','exteriores'])
      expect(await post({locationType,locationDetail:'Fixture'}),201);
    expect(await post({startTime:'12:14',endTime:'12:45'}),409);
    const second = expect(await post({startTime:'12:15',endTime:'12:45'}),201).reservation;

    const params = 'operators?resource=chroma&roles=SONIDISTA';
    assert.deepEqual(expect(await send(params,'GET',null,'produccion'),200).manualStaff,[]);
    const roster = expect(await send(params,'GET',null,'productor','producer@example.test'),200);
    assert.equal(roster.mode,'jefe_operaciones');
    assert.deepEqual(roster.assignments,[]);
    assert.deepEqual(roster.manualStaff.map(person=>person.name),['ACTIVE PERSON']);

    const edit = {...fixture,id:chroma.reservation.id,notes:'Edited',
      manualAssignments:[{role:'SONIDISTA',name:'ACTIVE PERSON',startTime:'06:00',endTime:'07:00'}]};
    const unprivileged = expect(await send('reservations','PATCH',edit,'produccion','owner@example.test'),200).reservation;
    assert.deepEqual(unprivileged.assignedOperators,[]);
    expect(await send('reservations','PATCH',{...edit,manualAssignments:[{role:'SONIDISTA',name:'INACTIVE PERSON'}]}),400);
    const assigned = expect(await send('reservations','PATCH',edit,'productor','producer@example.test'),200).reservation;
    assert.equal(assigned.notes,'Edited');
    assert.deepEqual(assigned.assignedOperators,[{name:'ACTIVE PERSON',role:'SONIDISTA',startTime:'11:30',endTime:'12:00'}]);
    const {manualAssignments, ...noteEdit} = edit;
    assert.deepEqual(expect(await send('reservations','PATCH',noteEdit),200).reservation.assignedOperators,assigned.assignedOperators);
    expect(await send('reservations','PATCH',{id:assigned.id,action:'approve'},'produccion','owner@example.test'),403);
    assert.equal(expect(await send('reservations','PATCH',{id:assigned.id,action:'approve'}),200).reservation.status,'aprobada');
    expect(await send('reservations','PUT',{id:assigned.id,actorEmail:'ops@example.test',actualStartTime:'11:35',actualEndTime:'11:50'}),200);
    const cancelled = expect(await send('reservations','DELETE',{id:second.id,reason:'Otro',detail:'Fixture cancellation'},'produccion','owner@example.test'),200);
    assert.equal(cancelled.reservation.status,'cancelada');
    assert.equal(cancelled.emailStatus,'pendiente_configuracion');

    const before = expect(await send('schedule','GET'),200).blocks;
    const fixed = before.find(block=>block.resource==='estudio'&&block.startTime==='12:00');
    const openMidday = {locationType:'estudio',date:'2026-11-25',startTime:'12:00',endTime:'12:15'};
    const blocked = expect(await post(openMidday),403);
    assert.match(blocked.error,/grilla fija/i);
    expect(await send('schedule','DELETE',{id:fixed.id}),200);
    expect(await send('schedule','DELETE',{id:fixed.id}),200);
    const after = expect(await send('schedule','GET'),200).blocks;
    assert.deepEqual(after.find(block=>block.id===fixed.id),{...fixed,active:false});
    assert.deepEqual(after.filter(block=>block.id!==fixed.id),before.filter(block=>block.id!==fixed.id));
    expect(await post(openMidday),201);
    expect(await post({...openMidday,date:'2026-11-26',startTime:'12:30',endTime:'12:45'}),403);

    const races = await Promise.all([post({date:'2026-11-27'}),post({date:'2026-11-27'})]);
    assert.deepEqual(races.map(response=>response.status).sort(),[201,409]);
    const counts = await db.prepare("SELECT count(*) n FROM reservations WHERE date='2026-11-27' AND location_type='chroma'").first();
    assert.equal(counts.n,1);
    const report = expect(await send('metrics?month=2026-11','GET'),200);
    assert.deepEqual(Object.keys(report.byResource).sort(),['chroma','estudio','exteriores','radio']);
    assert.equal(report.byResource.chroma.recordingRequestedHours,1.5);
    assert.equal(report.byResource.chroma.recordingActualHours,0.25);
    assert.ok(Math.abs(report.byResource.chroma.recordingUtilizationPct-100/6)<1e-10);
    assert.equal(report.byResource.chroma.cancelled,1);
    const program = expect(await send('programs','POST',{name:'Grilla temporal',color:'#4976BA'}),201).program;
    const chromaBlock = expect(await send('schedule','POST',{resource:'chroma',program:program.name,title:'Chroma fijo',
      weekdays:'3',kind:'grabación',color:'#4976BA',startTime:'14:00',endTime:'15:00',
      assignedStaff:[{name:'ACTIVE PERSON',role:'SONIDISTA'}]}),201).block;
    expect(await post({date:'2026-11-25',startTime:'15:14',endTime:'15:45'}),403);
    expect(await send('programs','DELETE',{id:program.id}),200);
    const retained = expect(await send('schedule','GET'),200).blocks.find(block=>block.id===chromaBlock.id);
    assert.deepEqual(retained,{...chromaBlock,active:false});
    expect(await post({date:'2026-11-25',startTime:'15:14',endTime:'15:45'}),201);

    const createFixed=title=>send('schedule','POST',{resource:'estudio',program:title,title,weekdays:'1,2,3,4,5',
      kind:'grabacion',color:'#4976BA',startTime:title==='BULLA'?'15:00':'17:00',endTime:title==='BULLA'?'16:00':'18:00'});
    const bulla=expect(await createFixed('BULLA'),201).block;
    const other=expect(await createFixed('ON'),201).block;
    const wednesday='2026-12-09';
    const change=(action,date=wednesday,role='jefe_operaciones')=>send('schedule','PATCH',{id:bulla.id,action,date},role);
    const bookBulla=(date,startTime='15:00',endTime='15:30')=>post({locationType:'estudio',date,startTime,endTime});
    for(const role of ['produccion','productor','jefe_produccion','visor',''])expect(await change('omit',wednesday,role),403);
    expect(await change('omit','2026-02-30'),400);
    expect(await change('omit','2026-12-12'),409);
    expect(await bookBulla(wednesday),403);
    assert.deepEqual(expect(await change('omit'),200).block,{...bulla,dateExceptions:{[wednesday]:'omit'}});
    for(const date of ['2026-12-08','2026-12-10','2026-12-16'])expect(await bookBulla(date),403);
    expect(await post({locationType:'estudio',date:wednesday,startTime:'17:00',endTime:'17:30'}),403);
    expect(await bookBulla(wednesday),201);
    expect(await change('restore'),409);
    assert.deepEqual(expect(await send('schedule','GET'),200).blocks.find(block=>block.id===other.id),other);

    const from='2026-12-16', following='2026-12-23';
    expect(await change('omit-weekday',from,'administrador'),200);
    expect(await bookBulla('2026-12-02'),403);
    expect(await bookBulla('2026-12-17'),403);
    expect(await change('restore',following),200);
    expect(await bookBulla(following),403);
    expect(await bookBulla('2026-12-30'),201);
    // The original block and its 15-minute buffer remain on a restored date.
    expect(await bookBulla(following,'16:14','16:15'),403);
    expect(await bookBulla(following,'16:15','16:45'),201);
    const restored=expect(await send('schedule','GET'),200).blocks.find(block=>block.id===bulla.id);
    expect(await send('schedule','PATCH',{...restored,title:'BULLA EDITADO',dateExceptions:{}}),200);
    assert.deepEqual(expect(await send('schedule','GET'),200).blocks.find(block=>block.id===bulla.id).dateExceptions,restored.dateExceptions);

    const insert=()=>db.prepare("INSERT INTO reservations(title,program,location_type,date,start_time,end_time,requester,requester_email) VALUES ('Fixture','Fixture','chroma','2026-12-01','08:00','09:00','Owner','owner@example.test')").run();
    const writes = await Promise.allSettled([insert(),insert()]);
    assert.equal(writes.filter(result=>result.status==='fulfilled').length,1);
    assert.match(String(writes.find(result=>result.status==='rejected')?.reason),/RESERVATION_TIME_CONFLICT/);
    expect(await send('roles','POST',{name:'Colorista'},'productor'),403);
    expect(await send('roles','POST',{name:' técnico '}),409);
    expect(await send('roles','POST',{name:'TECNICO'}),409);
    expect(await send('roles','POST',{name:'sonidista'}),409);
    expect(await send('roles','POST',{name:'  Colorista  sénior '}),201);
    expect(await send('roles','POST',{name:'COLORISTA SÉNIOR'},'administrador'),409);
    const role='COLORISTA SÉNIOR';
    assert.deepEqual(expect(await send('roles','GET',null,'operador'),200).roles,[role]);
    const member=expect(await send('staff','POST',{name:'Ana Prueba',role,studios:'estudio'}),201).member;
    assert.equal(member.role,role);
    const shift=expect(await send('shifts','POST',{staffName:member.name,role,resource:'estudio',
      weekdays:'1,2,3,4,5',startTime:'08:00',endTime:'10:00'}),201).shift;
    assert.equal(shift.role,role);
    const tech=expect(await send('staff','POST',{name:'Prueba Técnica',role:'TÉCNICO',studios:'estudio'}),201).member;
    const duty={date:'2026-12-19',label:'Prueba',resource:'estudio',startTime:'08:00',endTime:'12:00'};
    expect(await send('duty','POST',{...duty,staff:[tech]}),400);
    const team=[member,...Array.from({length:11},(_,i)=>({name:'PERSONA '+i,role}))];
    for(const person of team.slice(1)) expect(await send('staff','POST',person),201);
    const weekday={...duty,date:'2026-12-17',staff:team};
    const created=expect(await send('duty','POST',weekday),201).assignments;
    assert.equal(created.length,12);
    assert.ok(created.every(row=>row.multiplierX100===100 && row.equivalentHours===4 && row.turnCategory==='Turno extraordinario'));
    expect(await send('duty','POST',{...weekday,staff:[member,member]}),400);
    expect(await send('duty','POST',{...weekday,staff:[member,tech]}),400);
    const id=created[0].id;
    const edited=expect(await send('duty','PATCH',{...created[0],date:'2026-12-18',endTime:'13:00'}),200).assignment;
    assert.equal(edited.equivalentHours,5);
    expect(await send('duty','DELETE',{id}),200);
    const rows=expect(await send('duty?month=2026-12','GET'),200).assignments;
    assert.equal(rows.filter(row=>row.date===weekday.date && row.active).length,11);
    assert.equal(rows.find(row=>row.id===id).active,false);
    const assignedDuty=expect(await send('duty','POST',{...duty,staff:[member]}),201);
    assert.deepEqual(assignedDuty.assignments.map(item=>item.role),[role]);
    const booking=expect(await post({locationType:'estudio',date:'2026-12-14',crewDetail:role}),201);
    assert.equal(booking.reservation.crewDetail,role);
    assert.equal((await db.prepare('SELECT count(*) n FROM smtp_settings').first()).n,0);
    assert.ok((await db.prepare('SELECT count(*) n FROM audit_logs WHERE reservation_id=?').bind(assigned.id).first()).n>=4);
  } finally {
    await mf.dispose();
  }
});
