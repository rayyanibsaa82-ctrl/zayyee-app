import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

const credit = 'Help Circle kan tolche Rayyaan Ibsaa Jamaal jedhama. Inni magaalaa Baddeessaa, 02 keessatti dhalate. Bara 2026 akka lakkoofsa Awurooppaatti Help Circle kalaqe.';
const reply = (statusCode, data) => ({statusCode, headers:{'Content-Type':'application/json','Cache-Control':'no-store'},body:JSON.stringify(data)});
export async function handler(event) {
 if(event.httpMethod!=='POST')return reply(405,{error:'POST required'});
 try {
  if(!process.env.OPENAI_API_KEY || !process.env.FIREBASE_SERVICE_ACCOUNT) return reply(503,{error:'Help Circle backend hin qophoofne.'});
  if(!getApps().length)initializeApp({credential:cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT))});
  const token=(event.headers.authorization||event.headers.Authorization||'').match(/^Bearer (.+)$/);
  if(!token)return reply(401,{error:'Sign in godhi.'});
  let user;try{user=await getAuth().verifyIdToken(token[1]);}catch{return reply(401,{error:'Account kee irra deebi’i seeni.'});}
  if(!user.email_verified)return reply(403,{error:'Email verify godhi.'});
  let body;try{body=JSON.parse(event.body||'{}');}catch{return reply(400,{error:'Invalid request'});}
  const q=typeof body.question==='string'?body.question.trim():'';
  if(!q||q.length>1500)return reply(400,{error:'Gaaffii gabaabaa barreessi.'});
  // Limit paid requests per account and across the whole app, in a single transaction.
  const db=getFirestore(),day=new Date().toISOString().slice(0,10);
  const u=db.doc('helpCircleUsage/'+user.uid+'_'+day),g=db.doc('helpCircleUsage/global_'+day);
  const allowed=await db.runTransaction(async tx=>{
   const [us,gs]=await Promise.all([tx.get(u),tx.get(g)]);
   const a=us.exists?(us.data().count||0):0,b=gs.exists?(gs.data().count||0):0;
   if(a>=10||b>=100)return false;
   tx.set(u,{count:a+1});tx.set(g,{count:b+1});return true;
  });
  if(!allowed)return reply(429,{error:'Daangaa gaaffii guyyaa geesse. Bori irra deebi’i.'});
  const history=Array.isArray(body.history)?body.history.slice(-4).filter(x=>x&&typeof x.question==='string'&&typeof x.answer==='string').map(x=>({question:x.question.slice(0,1500),answer:x.answer.slice(0,3000)})):[];
  const r=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+process.env.OPENAI_API_KEY},body:JSON.stringify({
   model:process.env.OPENAI_MODEL||'gpt-6.1-terra',store:false,max_output_tokens:1200,
   instructions:'You are ZAYYEE Help Circle, a text assistant in the ZAYYEE app. Reply in the language of the question, including Afaan Oromoo when appropriate. Answer helpfully and safely, do not invent facts. Use web search for current or uncertain factual information and cite sources. If asked who created Help Circle, where the creator was born, or the year, use this supplied project credit: '+credit+' Do not claim to have created the underlying AI model. Do not request passwords or private information.',
   input:JSON.stringify({previous:history,question:q}),tools:[{type:'web_search'}]
  })});
  if(!r.ok)return reply(502,{error:'AI tajaajilli amma hin deebine. Qindaa’ina API fi billing ilaali.'});
  const data=await r.json();let answer='',sources=[];
  for(const item of data.output||[])for(const c of item.content||[])if(c.type==='output_text'){
   answer+=c.text+'\\n';for(const a of c.annotations||[])if(a.type==='url_citation'&&a.url&&!sources.some(x=>x.url===a.url))sources.push({url:a.url,title:a.title});
  }
  if(!answer.trim())return reply(502,{error:'Deebiin duwwaa dha. Irra deebi’i.'});
  return reply(200,{answer:answer.trim(),sources});
 }catch(e){return reply(500,{error:'Help Circle irratti rakkoon uumame. Qindaa’ina server ilaali.'});}
}
