const test=require("node:test");
const assert=require("node:assert/strict");
const {EventEmitter}=require("node:events");
const {varint,field,decodeHistory,historyRequest,fields}=require("./protocol.cjs");
const {pullHistory}=require("./companion.cjs");
const {makeServer}=require("./server.cjs");
const {createSession}=require("./session.cjs");
const {waitEvent}=require("./companion.cjs");
const nested=(n,b)=>Buffer.concat([varint(n*8+2),varint(b.length),b]);
function match(id,lobby,change,before){
  return nested(1,Buffer.concat([field(1,id),field(2,1700000000+id),field(8,lobby),
    ...(change===undefined?[]:[field(6,change)]),...(before===undefined?[]:[field(7,before)])]));
}
test("GC response preserves signed, zero and missing rank changes",()=>{
  const response=Buffer.concat([match(1,7,-37,4500),match(2,7,0,4463),match(3,7,undefined,4463),
    match(4,7,28,undefined),match(5,0,25,4500),match(6,7,25,0),field(2,42)]);
  const records=decodeHistory(response,42);
  assert.deepEqual(records.map(m=>m.change),[-37,0,null,null,null,null]);
  assert.equal(records[0].before,4500);
  assert.equal(decodeHistory(response,41),null);
  assert.throws(()=>decodeHistory(Buffer.from([10,20,1]),42));
  assert.deepEqual(fields(historyRequest(555,12345,2)).map(f=>[f.n,Number(f.value)]),[[1,555],[2,12345],[3,20],[5,2]]);
});
test("read-only GC transport, no forced gaming session, always releases on finish",async()=>{
  const c=new EventEmitter();const plays=[], requests=[];
  c.gamesPlayed=(apps,force)=>{plays.push({apps,force});if(apps.length)queueMicrotask(()=>c.emit("appLaunched",570));};
  c.sendToGC=(app,type,header,body)=>{requests.push([app,type,body]);queueMicrotask(()=>type===4006?
    c.emit("receivedFromGC",570,4004,Buffer.alloc(0)):
    c.emit("receivedFromGC",570,7409,Buffer.concat([match(10,7,32,4000),match(11,0,25,4000),field(2,fields(body).find(f=>f.n===5).value)])));};
  const result=await pullHistory(c,555,async()=>false);
  assert.deepEqual(result.map(m=>m.id),[10]);assert.equal(result[0].change,32);
  assert.deepEqual(plays,[{apps:[570],force:false},{apps:[],force:undefined}]);
  assert.deepEqual(requests.map(r=>r[1]),[4006,7408]);
  await assert.rejects(pullHistory(c,555,async()=>true),/running/);assert.equal(plays.length,2);
});
test("loopback server gates account, origin and pairing token",async()=>{
  const port=18765, token="x".repeat(48);
  const server=makeServer({token,port,root:__dirname,getSnapshot:()=>({account:555,matches:[]})});
  await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(port,"127.0.0.1",resolve);});
  try{
    const url="http://127.0.0.1:"+port+"/mmr/v1?account=";
    const headers={Authorization:"Bearer "+token,Origin:"https://teto5527.github.io"};
    assert.equal((await fetch(url+555)).status,401);
    assert.equal((await fetch(url+556,{headers})).status,404);
    assert.equal((await fetch(url+555,{headers:{...headers,Origin:"https://evil.example"}})).status,403);
    assert.equal((await fetch(url+555,{headers})).status,200);
    const pre=await fetch(url+555,{method:"OPTIONS",headers:{Origin:headers.Origin}});
    assert.equal(pre.status,204);assert.equal(pre.headers.get("access-control-allow-origin"),headers.Origin);
    assert.equal((await fetch(url+555,{method:"POST",headers})).status,405);
  }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
test("web authorization is local-only, explicit and bound to the requesting account",async()=>{
  const port=18766, origin="http://127.0.0.1:"+port, target="https://teto5527.github.io";
  let connected=false,closed=false;
  const token="f".repeat(48),account=555,state="a".repeat(32);
  const session={start:id=>id===account,status:id=>({phase:connected?"connected":"qr",account:id,qr:connected?null:"data:image/png;base64,test"}),
    share:id=>connected&&id===account?token:null,token:()=>connected?token:null,close:()=>{closed=true;connected=false;}};
  const server=makeServer({session,getSnapshot:()=>({account,matches:[]}),port,root:__dirname});
  await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(port,"127.0.0.1",resolve);});
  try{
    assert.equal((await fetch(origin+"/connect")).status,200);
    const body=JSON.stringify({account,target,state});
    const init=(o,b=body)=>fetch(origin+"/mmr/connect/init",{method:"POST",headers:{Origin:o,"Content-Type":"application/json"},body:b});
    assert.equal((await init(target)).status,403);
    assert.equal((await init(origin,JSON.stringify({account,target:"https://evil.example",state}))).status,400);
    const {flow}=await (await init(origin)).json();
    const req=(p,method="GET",o=origin)=>fetch(origin+"/mmr/connect/"+p,{method,headers:{Origin:o,"X-MMR-Flow":flow}});
    assert.equal((await req("status","GET",target)).status,403);
    assert.equal((await req("start","POST")).status,200);
    assert.equal((await (await req("status")).json()).phase,"qr");
    assert.equal((await req("share","POST")).status,409);
    connected=true;
    const result=await (await req("share","POST")).json();
    assert.deepEqual(result,{type:"d2t-mmr-connected",account,target,state,token});
    assert.equal((await req("share","POST")).status,403);
    assert.equal((await fetch(origin+"/mmr/v1/disconnect?account=556",{method:"POST",headers:{Origin:target,Authorization:"Bearer "+token}})).status,404);
    assert.equal((await fetch(origin+"/mmr/v1/disconnect?account=555",{method:"POST",headers:{Origin:target,Authorization:"Bearer "+token}})).status,204);
    assert.equal(closed,true);
  }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
test("session starts only on request, displays QR, rejects wrong account and revokes on disconnect",async()=>{
  let auth,client,logoffs=0;
  const session=createSession({
    makeAuth:()=>{auth=new EventEmitter();auth.startWithQR=async()=>({qrChallengeUrl:"https://s.team/q/test"});auth.cancelLoginAttempt=()=>{};auth.refreshToken="secret";return auth;},
    makeClient:()=>{client=new EventEmitter();client.steamID={accountid:555};client.logOn=()=>queueMicrotask(()=>client.emit("loggedOn"));client.gamesPlayed=()=>{};client.logOff=()=>{logoffs++;};return client;},
    renderQr:async()=>"data:image/png;base64,test",waitEvent,pullHistory:async()=>[],isBusy:async()=>false,sleep:()=>new Promise(()=>{})
  });
  const tick=()=>new Promise(r=>setImmediate(r));
  assert.equal(session.status(555).phase,"idle");assert.equal(auth,undefined);
  assert.equal(session.start(555),true);await tick();
  assert.equal(session.status(555).phase,"qr");assert.equal(session.status(556).qr,null);assert.equal(session.share(555),null);
  auth.steamID={accountid:556};auth.emit("authenticated");await tick();
  assert.equal(session.status(555).phase,"error");assert.equal(session.share(555),null);assert.equal(client,undefined);
  assert.equal(session.start(555),true);await tick();
  auth.steamID={accountid:555};auth.emit("authenticated");await tick();
  assert.equal(session.status(555).phase,"connected");assert.equal(session.token(),null);assert.match(session.share(555),/^[a-f0-9]{48}$/);
  assert.equal(session.share(556),null);session.close();assert.equal(session.share(555),null);assert.equal(logoffs,1);
});
