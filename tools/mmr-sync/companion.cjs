const {randomBytes,randomInt}=require("node:crypto");
const {execFile}=require("node:child_process");
const {promisify}=require("node:util");
const path=require("node:path");
const {makeServer}=require("./server.cjs");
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
  if(await gameRunning()){console.error("Close Dota 2 before starting the Companion.");return;}
  const SteamUser=require("steam-user"), {LoginSession,EAuthTokenPlatformType}=require("steam-session");
  const qr=require("qrcode-terminal");
  const token=randomBytes(24).toString("hex");
  let snapshot=null,client=null,stopping=false;
  const server=makeServer({token,getSnapshot:()=>snapshot,root:path.resolve(__dirname,"../..")});
  await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(8765,"127.0.0.1",resolve);});
  console.log("Tracker: http://127.0.0.1:8765/  (or the existing GitHub Pages site)");
  console.log("MMR pairing code (do not share): "+token);
  const stop=()=>{if(stopping)return;stopping=true;try{client?.gamesPlayed([]);client?.logOff();}catch{}server.close();};
  process.on("SIGINT",stop);process.on("SIGTERM",stop);
  try{
    const auth=new LoginSession(EAuthTokenPlatformType.SteamClient,{machineFriendlyName:"Dota2 Tracker MMR Sync"});auth.loginTimeout=120000;
    const authenticated=new Promise((resolve,reject)=>{auth.once("authenticated",resolve);auth.once("timeout",()=>reject(Error("QR expired")));auth.once("error",()=>reject(Error("Steam QR authentication failed")));});
    authenticated.catch(()=>{}); // startWithQR itself may fail before we await the event.
    const challenge=await auth.startWithQR();
    console.log("Scan with the Steam mobile app. Only approve if you initiated this session.");
    qr.generate(challenge.qrChallengeUrl,{small:true});await authenticated;
    client=new SteamUser({dataDirectory:null,autoRelogin:false,renewRefreshTokens:false});
    client.on("error",()=>{console.error("Steam connection lost. Restart companion to sign in again.");stop();});
    client.on("disconnected",()=>{if(!stopping)stop();});
    await waitEvent(client,"loggedOn",()=>true,30000,()=>client.logOn({refreshToken:auth.refreshToken}));
    const account=client.steamID.accountid;
    if(!Number.isInteger(account)||account<=0) throw Error("Steam account identity missing");
    console.log("Signed in. Dota account ID: "+account);
    snapshot={version:1,account,source:"steam-gc",updatedAt:null,status:"waiting",matches:[]};
    let wasBusy=true,last=0;
    while(!stopping){
      const busy=await gameRunning()||client.playingState?.blocked;
      if(busy){wasBusy=true;snapshot={...snapshot,status:"waiting"};}
      else if(wasBusy || Date.now()-last>=15*60000){
        wasBusy=false;last=Date.now();snapshot={...snapshot,status:"syncing"};
        try{const matches=await pullHistory(client,account);
          snapshot={...snapshot,updatedAt:Date.now(),status:"ready",matches};
          console.log("MMR sync complete: "+matches.length+" ranked matches, "+matches.filter(m=>m.change!==null).length+" exact changes.");
        }catch{snapshot={...snapshot,status:"error"};console.warn("MMR sync unavailable; retained previous data. Will retry later.");}
      }
      await sleep(15000);
    }
  }finally{stop();}
}
if(require.main===module)main().catch(()=>{console.error("Companion could not start or authenticate. Check dependencies, network and Steam status.");process.exitCode=1;});
module.exports={pullHistory,waitEvent,gameRunning};
