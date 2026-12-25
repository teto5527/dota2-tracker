const {randomInt}=require("node:crypto");
const {execFile}=require("node:child_process");
const {promisify}=require("node:util");
const path=require("node:path");
const {makeServer}=require("./server.cjs");
const {createSession}=require("./session.cjs");
const {historyRequest,decodeHistory,hello}=require("./protocol.cjs");
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const run=promisify(execFile);
async function gameRunning(){
  // Fail closed if the OS cannot confirm that Dota is stopped.
  if(process.platform!=="win32") return true;
  try{const {stdout}=await run("tasklist.exe",["/FI","IMAGENAME eq dota2.exe","/FO","CSV","/NH"],{windowsHide:true,timeout:5000});
    return /"dota2\.exe"/i.test(stdout);
  }catch{return true;}
}
function waitEvent(client,event,predicate,timeout=15000,trigger=()=>{}){
  return new Promise((resolve,reject)=>{
    const clean=()=>{clearTimeout(timer);client.removeListener(event,on);client.removeListener("error",fail);client.removeListener("disconnected",fail);client.removeListener("playingState",blocked);};
    const fail=()=>{clean();reject(Error("Steam connection ended"));};
    const blocked=active=>{if(active && event!=="loggedOn"){clean();reject(Error("Steam is playing on another session"));}};
    const on=(...args)=>{try{const data=predicate(...args);if(data!==undefined){clean();resolve(data);}}catch(e){clean();reject(e);}};
    const timer=setTimeout(()=>{clean();reject(Error("Timed out waiting for "+event));},timeout);
    client.on(event,on);client.on("error",fail);client.on("disconnected",fail);client.on("playingState",blocked);
    try{trigger();}catch(e){clean();reject(e);}
  });
}
async function pullHistory(client,account,isBusy=gameRunning){
  const check=async()=>{if(await isBusy()||client.playingState?.blocked) throw Error("Dota or another Steam game is running");};
  await check();
  try{
    await waitEvent(client,"appLaunched",app=>app===570?true:undefined,15000,()=>client.gamesPlayed([570],false));
    await check();
    await waitEvent(client,"receivedFromGC",(app,type)=>app===570&&type===4004?true:undefined,20000,()=>client.sendToGC(570,4006,{},hello()));
    const all=new Map();let cursor=null;
    for(let page=0;page<10;page++){
      await check();
      const requestId=randomInt(1,0x7fffffff);
      const matches=await waitEvent(client,"receivedFromGC",(app,type,data)=>{
        if(app!==570||type!==7409)return;
        return decodeHistory(data,requestId)??undefined;
      },15000,()=>client.sendToGC(570,7408,{},historyRequest(account,cursor,requestId)));
      for(const m of matches) if(m.lobby===7) all.set(m.id,m);
      if(matches.length<20||all.size>=25)break;
      const next=Math.min(...matches.map(m=>m.id));if(cursor!==null&&next>=cursor)break;
      cursor=next;await sleep(1100);
    }
    await check();
    return [...all.values()].sort((a,b)=>b.start-a.start||b.id-a.id).slice(0,50);
  }finally{client.gamesPlayed([]);}
}
async function main(){
  if(process.platform!=="win32") throw Error("The current companion supports Windows only.");
  const SteamUser=require("steam-user"), {LoginSession,EAuthTokenPlatformType}=require("steam-session");
  const qr=require("qrcode");
  const session=createSession({
    makeAuth:()=>{const a=new LoginSession(EAuthTokenPlatformType.SteamClient,{machineFriendlyName:"Dota2 Tracker MMR Sync"});a.loginTimeout=120000;return a;},
    makeClient:()=>new SteamUser({dataDirectory:null,autoRelogin:false,renewRefreshTokens:false}),
    renderQr:url=>qr.toDataURL(url,{width:280,margin:3,errorCorrectionLevel:"M"}),
    waitEvent,pullHistory,isBusy:gameRunning
  });
  const server=makeServer({session,getSnapshot:session.snapshot,root:path.resolve(__dirname,"../..")});
  await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(8765,"127.0.0.1",resolve);});
  console.log("Tracker: http://127.0.0.1:8765/  (or the deployed Tracker)");
  console.log("Open Overview > Connect Steam. No Steam login is started from this terminal.");
  const stop=()=>{session.close();server.close();};
  process.on("SIGINT",stop);process.on("SIGTERM",stop);
}
if(require.main===module)main().catch(()=>{console.error("Companion could not start or authenticate. Check dependencies, network and Steam status.");process.exitCode=1;});
module.exports={pullHistory,waitEvent,gameRunning};
