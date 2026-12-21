// Relay only opaque packets to one configured server.
const http=require('node:http')
module.exports=async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store')
 const fail=n=>{if(!res.writableEnded)res.status(n).end()}
 if(req.method!=='POST'||req.headers['content-type']!=='application/json')return fail(405)
 const target=process.env.KRASH_NODE||''
 if(!/^node[0-9]+\.waifly\.com:[0-9]{4,5}$/.test(target))return fail(503)
 const [hostname,port]=target.split(':')
 const box=req.body?.box
 if(typeof box!=='string'||box.length>24576||!/^(health|[a-f0-9]{24}\.[A-Za-z0-9+/=]{40,})$/.test(box))return fail(400)
 const up=http.request({hostname,port,path:'/control',method:'POST',headers:{'Content-Length':Buffer.byteLength(box),'Content-Type':'text/plain'},timeout:24000},r=>{
  let data=''
  r.setEncoding('utf8')
  r.on('data',s=>{data+=s;if(data.length>550000)up.destroy()})
  r.on('aborted',()=>fail(502))
  r.on('end',()=>{
   if(res.writableEnded)return
   if(r.statusCode===401)return fail(401)
   if(r.statusCode!==200)return fail(502)
   if(box==='health')return res.status(data==='ok'?200:502).json({ready:data==='ok'})
   res.status(200).json({box:data})
  })
 })
 up.on('timeout',()=>up.destroy())
 up.on('error',()=>fail(502))
 up.end(box)
}
