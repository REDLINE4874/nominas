import {createClient} from 'npm:@supabase/supabase-js@2';

const cors={
 'Access-Control-Allow-Origin':'*',
 'Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type',
};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{
 status,
 headers:{...cors,'Content-Type':'application/json'},
});

Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:cors});
 try{
  const url=Deno.env.get('SUPABASE_URL')!;
  const caller=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,{
   global:{headers:{Authorization:req.headers.get('Authorization')??''}},
  });
  const{data:{user}}=await caller.auth.getUser();
  if(!user)return json({error:'No autenticado'},401);

  const body=await req.json().catch(()=>null);
  if(!body||typeof body!=='object')return json({error:'Solicitud inválida'},400);
  const input=body as {email?:unknown;password?:unknown;usuario?:unknown};
  const username=typeof input.usuario==='string'?input.usuario.trim().toLowerCase():'';
  const email=typeof input.email==='string'?input.email.trim():'';
  const password=input.password;
  if(!/^[a-z0-9][a-z0-9._-]{2,29}$/.test(username))
   return json({error:'El usuario debe tener entre 3 y 30 caracteres: letras, números, punto, guion o guion bajo'},400);
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
   return json({error:'Correo inválido'},400);
  if(typeof password!=='string'||password.length<8)
   return json({error:'La contraseña debe tener al menos 8 caracteres'},400);

  const admin=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const{data,error}=await admin.auth.admin.createUser({
   email,password,email_confirm:true,
  });
  if(error)return json({error:error.message},400);

  const{error:linkError}=await admin.from('usuarios').insert({
   id:data.user.id,
   usuario:username,
  });
  if(linkError){
   const{error:deleteError}=await admin.auth.admin.deleteUser(data.user.id);
   if(deleteError)console.error('No se pudo eliminar la cuenta sin usuario asociado:',deleteError);
   return json({
    error:linkError.code==='23505'
     ?'Ese usuario ya está en uso.'
     :'No se pudo asociar el usuario con la cuenta de correo.',
   },linkError.code==='23505'?409:500);
  }
  return json({ok:true});
 }catch(error){
  console.error('Error al crear el usuario:',error);
  return json({error:String((error as Error).message??error)},500);
 }
});
