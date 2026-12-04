import {JSDOM} from 'jsdom';
import fs from 'fs';
import path from 'path';
import assert from 'assert';
import {fileURLToPath} from 'node:url';

const root=path.resolve(fileURLToPath(new URL('..',import.meta.url)));
const html=fs.readFileSync(root+'/login.html','utf8').replace(/<script[^>]*src[^>]*><\/script>/g,'');
const win=new JSDOM(html,{runScripts:'outside-only',url:'http://localhost/login.html'}).window;
win.calls=[];
win.eval(`
 const sb={
  functions:{
   invoke:async(name,options)=>{
    window.calls.push([name,options]);
    return{data:null,error:new Error('Function failed')};
   },
  },
  auth:{setSession:async()=>({error:null})},
 };
 ${fs.readFileSync(root+'/js/login.js','utf8')}
`);

win.document.querySelector('#identifier').value='MiUsuario';
win.document.querySelector('#pass').value='secret123';
win.document.querySelector('#lform').dispatchEvent(
 new win.Event('submit',{cancelable:true}),
);
await new Promise(resolve=>setTimeout(resolve,20));
assert.deepEqual(win.calls[0],[
 'iniciar-sesion-usuario',
 {body:{usuario:'MiUsuario',password:'secret123'}},
]);
assert.equal(
 win.document.querySelector('#lerr').textContent,
 'Usuario o contraseña incorrectos.',
);
console.log('Login OK');
