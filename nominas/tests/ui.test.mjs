// Prueba de humo de la UI con jsdom y Supabase simulado. Uso: node tests/ui.test.mjs (requiere jsdom)
import {JSDOM} from 'jsdom';import fs from 'fs';import path from 'path';import assert from 'assert';import {fileURLToPath} from 'node:url';
const root=path.resolve(fileURLToPath(new URL('..',import.meta.url)));
const toISO=date=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
const currentMonday=new Date();currentMonday.setDate(currentMonday.getDate()-((currentMonday.getDay()+6)%7));
const currentWeek=toISO(currentMonday),previousMonday=new Date(currentMonday);previousMonday.setDate(previousMonday.getDate()-7);
const previousWeek=toISO(previousMonday);
const PID='p1',F={profiles:[{id:'u1',rol:'administrador',nombre:'Admin'}],
 ejecutivos:[{id:'e1',nombre:'Ana María López',esquema:'BASE',horario:'9-3',activo:true},{id:'e2',nombre:'Ana Sofía Reyes',esquema:'COMISIONISTA',horario:null,activo:true}],
 administrativos:[{id:'a1',nombre:'Carla',activo:true}],
 personal_archivado:[{id:'luis',tipo:'ADMIN',nombre:'Luis Daniel',created_at:'2025-01-01',fecha_baja:'2025-01-02'}],
 asistencia_registros:[{semana_inicio:'2025-01-06',tipo:'ADMIN',empleado_id:'luis',dias:[{p:7}]}],
 asistencia_semanas:[{inicio:previousWeek,meta:30},{inicio:currentWeek,meta:30}],asistencia_comentarios:[],
 mov_ejecutivos:[{id:'m1',periodo_id:PID,ejecutivo_id:'e1',ventas:6,bonos:'100',faltas:1,retardos:2},{id:'m2',periodo_id:PID,ejecutivo_id:'e2',ventas:5,bonos:'100',faltas:1,retardos:1}],
 mov_administrativos:[{id:'m3',periodo_id:PID,admin_id:'a1',ventas:5,salario_base:'1500'}],nominas:[],nomina_detalle:[],nomina_auditoria:[]};
const calls=[];
const mk=t=>{let single=false;const b={select:()=>b,eq:()=>b,order:()=>b,upsert:(o)=>{calls.push(['upsert',t,o]);return b},insert:(o)=>{calls.push(['insert',t,o]);return b},update:(o)=>{calls.push(['update',t,o]);return b},maybeSingle:()=>{single=true;return b},
 then:(ok,ko)=>Promise.resolve({data:single?(F[t][0]??null):F[t],error:null}).then(ok,ko)};return b};
const win=new JSDOM(fs.readFileSync(root+'/index.html','utf8').replace(/<script[^>]*src[^>]*><\/script>/g,''),{runScripts:'outside-only',url:'http://localhost/index.html',pretendToBeVisual:true}).window;
const reload=[];win.matchMedia=()=>({matches:false});win.HTMLDialogElement.prototype.showModal=function(){this.open=true};win.HTMLDialogElement.prototype.close=function(){this.open=false};
win.sessionStorage.setItem('nominas-login-pending','1');
win.supabase={createClient:()=>({from:mk,rpc:async(n,a)=>{calls.push(['rpc',n,a]);return{data:n==='get_periodo'?PID:null,error:null}},functions:{invoke:async(n,o)=>{calls.push(['fn',n,o]);return{data:{ok:true},error:null}}},
 auth:{getSession:async()=>({data:{session:{user:{id:'u1',email:'a@b.c'}}}}),getUser:async()=>({data:{user:{id:'u1',email:'a@b.c'}},error:null}),onAuthStateChange(){},signOut:async()=>{}}})};
win.CFG={SUPABASE_URL:'http://x',SUPABASE_ANON_KEY:'k'};
win.eval(['calculations','supabase','utils','periodo','dashboard','plantillas','movimientos','nominas','historial','ajustes','asistencia','app','auth'].map(f=>fs.readFileSync(`${root}/js/${f}.js`,'utf8').replace(/^if\(typeof module.*$/m,'')).join('\n'));// un solo eval: emula el ámbito compartido de <script> clásicos
const wait=()=>new Promise(r=>setTimeout(r,50)),$=s=>win.document.querySelector(s),txt=()=>$('#main').textContent;let n=0;const ok=m=>console.log('ok',++n,m);
await wait();assert(!$('#app').hidden);ok('sesión válida muestra la app');
assert.equal($('[data-v=config]').getAttribute('aria-label'),'Configuración');ok('configuración está disponible en navegación');
assert.match($('[data-v=movimientos] .nav-label').textContent,/Sueldo admin/);ok('navegación nombra la captura de sueldo administrativo');
$('[data-v=asistencia]').click();await wait();assert.equal($('#seguimiento .week-summary b').getAttribute('aria-live'),'polite');assert.equal($('#est').hidden,true);assert.equal($('#seguimiento [data-week-step="-1"]').disabled,false);assert.equal($('#seguimiento [data-week-step="1"]').disabled,true);$('#seguimiento [data-week-step="-1"]').click();await wait();assert.equal($('#sem').value,previousWeek);$('#seguimiento [data-week-step="1"]').click();await wait();assert.equal($('#sem').value,currentWeek);ok('flechas navegan semanas disponibles y desactivan el límite');
$('#seguimiento [data-w="meta"]').value='31';$('#seguimiento [data-w="meta"]').dispatchEvent(new win.Event('input',{bubbles:true}));$('#seguimiento [data-week-step="-1"]').click();await wait();assert.equal($('#sem').value,currentWeek);assert.match($('#est').textContent,/Guarda los cambios/);ok('flechas respetan los cambios sin guardar');
await new Promise(resolve=>setTimeout(resolve,1200));assert(calls.some(call=>call[0]==='upsert'&&call[1]==='asistencia_semanas'));assert(calls.some(call=>call[0]==='upsert'&&(call[1]==='mov_ejecutivos'||call[1]==='mov_administrativos')));assert(!$('#est').classList.contains('unsaved'));assert.equal($('#est').hidden,false);await new Promise(resolve=>setTimeout(resolve,4200));assert.equal($('#est').hidden,false);assert($('#est').classList.contains('saved'));ok('guardado automático deja visible su estado en la barra fija');
F.nominas.push({id:'n1',periodos:{inicio:'2025-01-06',fin:'2025-01-12'}});
F.nomina_detalle.push({id:'d1',nomina_id:'n1',nombre:'Carla',tipo:'ADMIN',esquema:null,horario:null,salario_base:1500,salario_base_semanal:1500,bonos:0,faltas:0,retardos:0,ventas:0,tarifa:400,comision:0,descuentos:0,excedente_descuento:0,pago_final:1500,pagado:false,corregido:false,dias_baja:0});
$('[data-v=historial]').click();await wait();$('.dropdown-option[data-value="n1"]').click();await wait();
const employeeRow=$('.payroll tbody [data-col="name"]').closest('tr');
assert(employeeRow.querySelector('[data-col="total"]'));assert(employeeRow.querySelector('[data-col="details"] [data-payroll-detail]'));assert(employeeRow.querySelector('[data-col="actions"] [data-a]'));assert(employeeRow.querySelector('[data-col="actions"] [data-c]'));assert.equal($('.payroll-mobile-actions'),null);ok('historial pone datos y acciones en una sola fila');
employeeRow.querySelector('[data-a]').click();await wait();assert.match($('#dlg').textContent,/Historial de cambios: Carla/);assert.match($('#dlg').textContent,/aún no tiene correcciones registradas/);$('#closeAudit').click();
employeeRow.querySelector('[data-c]').click();await wait();assert.equal($('#cs').value,'1500');$('#cv').value='2';$('#cb').value='25.5';$('#cs').value='2000';$('#cm').value='Ajuste de sueldo';$('#cf').dispatchEvent(new win.Event('submit',{cancelable:true}));await wait();
assert(calls.some(c=>c[0]==='rpc'&&c[1]==='corregir_detalle'&&c[2].p_detalle==='d1'&&c[2].p_salario===2000));ok('corregir guarda el salario desde las acciones móviles');
F.nominas.pop();F.nomina_detalle.pop();$('[data-v=nomina]').click();await wait();
assert.match(txt(),/\$7,350\.00|7,350/);assert.match(txt(),/Vista previa/);ok('dashboard: total $7,350 (2000+1850+3500) en vista previa');
$('[data-v=dashboard]').click();await wait();assert.deepEqual([...win.document.querySelectorAll('.dashboard-section--sales .dashboard-stat')].map(card=>card.textContent),['Ventas de ejecutivos11','Ventas administrativas12','Ventas totales23']);ok('dashboard incluye ventas de Luis archivado sin sumarlo a nómina');
for(const v of['ejecutivos','administrativos','movimientos','nomina','historial','config']){$(`[data-v=${v}]`).click();await wait();assert(!/Error|undefined/.test(txt()),v+': '+txt().slice(0,120));}
ok('todas las vistas renderizan sin errores');
$('[data-v=nomina]').click();await wait();assert.match(txt(),/Ana/);assert.match(txt(),/\$2,000\.00/);assert.match(txt(),/\$1,850\.00/);assert.match(txt(),/\$3,500\.00/);assert.deepEqual([...win.document.querySelectorAll('.payroll [data-col="name"] b')].slice(0,2).map(name=>name.textContent),['Ana María','Ana Sofía']);assert.equal($('.payroll [data-payroll-detail]').dataset.name,'Ana María López');ok('nómina abrevia nombres repetidos y conserva el nombre completo');
win.confirm=()=>true;$('#gen').click();await wait();assert(calls.some(c=>c[0]==='rpc'&&c[1]==='generar_nomina'&&c[2].p_periodo===PID));ok('generar llama a la RPC con el periodo');
$('[data-v=movimientos]').click();await wait();assert.equal(win.document.querySelector('.mov[data-t="e"]'),null);assert.match(txt(),/bonos de ejecutivos se capturan desde Asistencia/);ok('captura de ejecutivos centralizada en asistencia');
$('[data-v=ejecutivos]').click();await wait();$('#nw').click();await wait();$('#fn').value='Nuevo';$('#fe').value='COMISIONISTA';$('#fe').dispatchEvent(new win.Event('change'));$('#df').dispatchEvent(new win.Event('submit',{cancelable:true}));await wait();
const ins=calls.find(c=>c[0]==='insert'&&c[1]==='ejecutivos');assert.deepEqual(ins[2],{nombre:'Nuevo',esquema:'COMISIONISTA',horario:null});ok('alta de comisionista sin horario');
$('[data-v=config]').click();await wait();$('#un').value='nuevo.usuario';$('#ue').value='x@y.co';$('#up').value='12345678';$('#nu').dispatchEvent(new win.Event('submit',{cancelable:true}));await wait();assert.deepEqual(calls.find(c=>c[0]==='fn')[2].body,{usuario:'nuevo.usuario',email:'x@y.co',password:'12345678'});ok('formulario crea usuario vinculado al correo');
console.log('UI OK');
