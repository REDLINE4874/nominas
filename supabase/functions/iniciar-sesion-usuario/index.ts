import {createClient} from 'npm:@supabase/supabase-js@2';

const cors={
 'Access-Control-Allow-Origin':'*',
 'Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type',
 'Access-Control-Allow-Methods':'POST, OPTIONS',
};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{
 status,
 headers:{...cors,'Content-Type':'application/json'},
});

Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:cors});
 if(req.method!=='POST')return json({error:'Método no permitido'},405);

 try{
  const body=await req.json().catch(()=>null);
  if(!body||typeof body!=='object')return json({error:'Solicitud inválida'},400);
  const input=body as {usuario?:unknown;password?:unknown};
  const usuario=typeof input.usuario==='string'?input.usuario.trim().toLowerCase():'';
  const password=typeof input.password==='string'?input.password:'';
  if(!/^[a-z0-9][a-z0-9._-]{2,29}$/.test(usuario)||!password)
   return json({error:'Usuario o contraseña incorrectos.'},401);

  const url=Deno.env.get('SUPABASE_URL')!;
  const admin=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{
   auth:{persistSession:false,autoRefreshToken:false},
  });
  const{data:account,error:lookupError}=await admin
   .from('usuarios')
   .select('id')
   .eq('usuario',usuario)
   .maybeSingle();
  if(lookupError){
   console.error('Error al buscar el usuario para iniciar sesión:',lookupError);
   return json({error:'No se pudo iniciar sesión. Intenta de nuevo.'},500);
  }
  if(!account)return json({error:'Usuario o contraseña incorrectos.'},401);

  const{data:userData,error:userError}=await admin.auth.admin.getUserById(account.id);
  if(userError||!userData.user?.email){
   console.error('No se pudo recuperar el correo de la cuenta vinculada:',userError);
   return json({error:'No se pudo iniciar sesión. Intenta de nuevo.'},500);
  }

  const auth=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,{
   auth:{persistSession:false,autoRefreshToken:false},
  });
  const{data,error}=await auth.auth.signInWithPassword({
   email:userData.user.email,
   password,
  });
  if(error||!data.session)return json({error:'Usuario o contraseña incorrectos.'},401);
  return json({session:data.session});
 }catch(error){
  console.error('Error al iniciar sesión con usuario:',error);
  return json({error:'No se pudo iniciar sesión. Intenta de nuevo.'},500);
 }
});
