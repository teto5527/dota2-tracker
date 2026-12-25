const http=require("node:http");
const {timingSafeEqual}=require("node:crypto");
const fs=require("node:fs");
const path=require("node:path");
const PUBLIC="https://teto5527.github.io";
function makeServer({token,getSnapshot,root,port=8765}){
  const ownOrigin="http://127.0.0.1:"+port;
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
    if(url.pathname==="/mmr/v1"){
      if(origin){res.setHeader("Access-Control-Allow-Origin",origin);res.setHeader("Vary","Origin");}
      if(req.method==="OPTIONS"){
        res.setHeader("Access-Control-Allow-Methods","GET, OPTIONS");
        res.setHeader("Access-Control-Allow-Headers","Authorization");
        res.setHeader("Access-Control-Allow-Private-Network","true");res.writeHead(204).end();return;
      }
      if(req.method!=="GET"){res.writeHead(405).end();return;}
      const actual=Buffer.from(req.headers.authorization||""), expected=Buffer.from("Bearer "+token);
      if(actual.length!==expected.length || !timingSafeEqual(actual,expected)){res.writeHead(401).end();return;}
      const snapshot=getSnapshot();
      if(!snapshot || String(snapshot.account)!==url.searchParams.get("account")){res.writeHead(404).end();return;}
      res.writeHead(200,{"Content-Type":"application/json"}).end(JSON.stringify(snapshot));return;
    }
    if(req.method!=="GET" || !Object.hasOwn(files,url.pathname)){res.writeHead(404).end();return;}
    const file=path.join(root,files[url.pathname]);
    const mime={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".webmanifest":"application/manifest+json",".png":"image/png"};
    fs.readFile(file,(err,data)=>{if(err){res.writeHead(404).end();return;}
      res.writeHead(200,{"Content-Type":mime[path.extname(file)]||"text/plain"}).end(data);});
  });
}
module.exports={makeServer};
