const test=require("node:test");
const assert=require("node:assert/strict");
const {EventEmitter}=require("node:events");
const {varint,field,decodeHistory,historyRequest,fields}=require("./protocol.cjs");
const {pullHistory}=require("./companion.cjs");
const {makeServer}=require("./server.cjs");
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
