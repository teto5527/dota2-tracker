const http=require("node:http");
const {timingSafeEqual,randomBytes}=require("node:crypto");
const fs=require("node:fs");
const path=require("node:path");
const PUBLIC="https://teto5527.github.io";
function makeServer({token,session,getSnapshot,root,port=8765}){
  const ownOrigin="http://127.0.0.1:"+port;
  const flows=new Map();
  const reply=(res,code,data)=>res.writeHead(code,{"Content-Type":"application/json"}).end(JSON.stringify(data));
  const files={"/":"index.html","/index.html":"index.html","/VERSION":"VERSION","/sw.js":"sw.js",
    "/manifest.webmanifest":"manifest.webmanifest","/icon-192.png":"icon-192.png","/icon-512.png":"icon-512.png",
    "/icon-maskable-512.png":"icon-maskable-512.png","/apple-touch-icon.png":"apple-touch-icon.png"};
  return http.createServer((req,res)=>{
    res.setHeader("Cache-Control","no-store");
    res.setHeader("X-Content-Type-Options","nosniff");
    if(req.headers.host!=="127.0.0.1:"+port){res.writeHead(403).end();return;}
    const origin=req.headers.origin;
    if(origin && origin!==PUBLIC && origin!==ownOrigin){res.writeHead(403).end();return;}
    const url=new URL(req.url,ownOrigin);
    if(url.pathname.startsWith("/mmr/connect/")){
      // Authentication control is local-origin only, never CORS enabled.
      if(!session || (origin && origin!==ownOrigin) || (req.method==="POST"&&origin!==ownOrigin)){res.writeHead(403).end();return;}
      if(url.pathname==="/mmr/connect/init"&&req.method==="POST"){
        if(req.headers["content-type"]!=="application/json"){res.writeHead(415).end();return;}
        let body="";req.on("data",b=>{body+=b;if(body.length>1024)req.destroy();});
        req.on("end",()=>{try{
          const {account,target,state}=JSON.parse(body);
          if(!Number.isInteger(account)||account<=0||account>0xffffffff||![PUBLIC,ownOrigin].includes(target)||! /^[a-f0-9]{32}$/.test(state)){res.writeHead(400).end();return;}
          for(const [k,v] of flows)if(v.until<Date.now())flows.delete(k);
          if(flows.size>=32){res.writeHead(429).end();return;}
          const key=randomBytes(24).toString("hex");flows.set(key,{account,target,state,until:Date.now()+10*60000});
          reply(res,200,{flow:key});
        }catch{res.writeHead(400).end();}});return;
      }
      const flow=flows.get(req.headers["x-mmr-flow"]);
      if(!flow||flow.until<Date.now()){res.writeHead(403).end();return;}
      if(url.pathname==="/mmr/connect/start"&&req.method==="POST"){
        reply(res,session.start(flow.account)?200:409,session.status(flow.account));return;
      }
      if(url.pathname==="/mmr/connect/status"&&req.method==="GET"){reply(res,200,session.status(flow.account));return;}
      if(url.pathname==="/mmr/connect/share"&&req.method==="POST"){
        const capability=session.share(flow.account);
        if(!capability){res.writeHead(409).end();return;}
        reply(res,200,{type:"d2t-mmr-connected",token:capability,account:flow.account,state:flow.state,target:flow.target});
        flows.delete(req.headers["x-mmr-flow"]);return;
      }
      res.writeHead(404).end();return;
    }
    if(url.pathname==="/mmr/v1"||url.pathname==="/mmr/v1/disconnect"){
      if(origin){res.setHeader("Access-Control-Allow-Origin",origin);res.setHeader("Vary","Origin");}
      if(req.method==="OPTIONS"){
        res.setHeader("Access-Control-Allow-Methods",url.pathname.endsWith("/disconnect")?"POST, OPTIONS":"GET, OPTIONS");
        res.setHeader("Access-Control-Allow-Headers","Authorization");
        res.setHeader("Access-Control-Allow-Private-Network","true");res.writeHead(204).end();return;
      }
      const disconnect=url.pathname.endsWith("/disconnect");
      if(req.method!==(disconnect?"POST":"GET")){res.writeHead(405).end();return;}
      const validToken=session?session.token():token;
      if(!validToken){res.writeHead(401).end();return;}
      const actual=Buffer.from(req.headers.authorization||""), expected=Buffer.from("Bearer "+validToken);
      if(actual.length!==expected.length || !timingSafeEqual(actual,expected)){res.writeHead(401).end();return;}
      const snapshot=getSnapshot();
      if(!snapshot || String(snapshot.account)!==url.searchParams.get("account")){res.writeHead(404).end();return;}
      if(disconnect){if(!session){res.writeHead(404).end();return;}session.close();res.writeHead(204).end();return;}
      res.writeHead(200,{"Content-Type":"application/json"}).end(JSON.stringify(snapshot));return;
    }
    if(url.pathname==="/connect"||url.pathname==="/connect.js"){
      if(req.method!=="GET"||!session){res.writeHead(404).end();return;}
      res.setHeader("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
      res.setHeader("Referrer-Policy","no-referrer");
      fs.readFile(path.join(__dirname,url.pathname==="/connect"?"connect.html":"connect.js"),(err,data)=>{
        if(err){res.writeHead(404).end();return;}
        res.writeHead(200,{"Content-Type":url.pathname==="/connect"?"text/html; charset=utf-8":"text/javascript; charset=utf-8"}).end(data);
      });return;
    }
    if(req.method!=="GET" || !Object.hasOwn(files,url.pathname)){res.writeHead(404).end();return;}
    const file=path.join(root,files[url.pathname]);
    const mime={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".webmanifest":"application/manifest+json",".png":"image/png"};
    fs.readFile(file,(err,data)=>{if(err){res.writeHead(404).end();return;}
      res.writeHead(200,{"Content-Type":mime[path.extname(file)]||"text/plain"}).end(data);});
  });
}
module.exports={makeServer};
