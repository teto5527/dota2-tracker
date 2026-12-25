// Steam credentials and the QR stay inside the local process and local connect page.
const {randomBytes}=require("node:crypto");
function createSession({makeAuth,makeClient,renderQr,waitEvent,pullHistory,isBusy,sleep=ms=>new Promise(r=>setTimeout(r,ms))}){
  let generation=0,auth=null,client=null,token=null,snapshot=null,shared=false;
  let status={phase:"idle",account:null,qr:null};
  function close(){
    generation++;
    const a=auth,c=client;auth=null;client=null;token=null;snapshot=null;shared=false;
    status={phase:"idle",account:null,qr:null};
    try{a?.cancelLoginAttempt();}catch{}
    try{c?.gamesPlayed([]);c?.logOff();}catch{}
  }
  function fail(id,account,message){
    if(id!==generation)return;
    close();status={phase:"error",account,qr:null,message};
  }
  async function connect(account,id){
    try{
      if(await isBusy())throw Error("Close Dota 2 before connecting Steam.");
      if(id!==generation)return;
      const a=auth=makeAuth();
      const authenticated=new Promise((resolve,reject)=>{
        a.once("authenticated",resolve);
        a.once("timeout",()=>reject(Error("QR expired. Try again.")));
        a.once("error",()=>reject(Error("Steam QR authentication failed.")));
      });
      authenticated.catch(()=>{});
      const challenge=await a.startWithQR();
      if(id!==generation)return;
      const qr=await renderQr(challenge.qrChallengeUrl);
      if(id!==generation)return;
      status={phase:"qr",account,qr};
      await authenticated;
      if(id!==generation)return;
      status={phase:"connecting",account,qr:null};
      if(a.steamID && Number(a.steamID.accountid)!==account)throw Error("Steam account does not match the loaded Dota account.");
      if(await isBusy())throw Error("Close Dota 2 before connecting Steam.");
      if(id!==generation)return;
      const c=client=makeClient();
      c.on("error",()=>fail(id,account,"Steam disconnected. Connect again."));
      c.on("disconnected",()=>fail(id,account,"Steam disconnected. Connect again."));
      await waitEvent(c,"loggedOn",()=>true,30000,()=>c.logOn({refreshToken:a.refreshToken}));
      if(id!==generation)return;
      if(Number(c.steamID?.accountid)!==account)throw Error("Steam account does not match the loaded Dota account.");
      auth=null;token=randomBytes(24).toString("hex");
      snapshot={version:1,account,source:"steam-gc",updatedAt:null,status:"waiting",matches:[]};
      status={phase:"connected",account,qr:null};
      let wasBusy=true,last=0;const shareDeadline=Date.now()+120000;
      while(id===generation){
        // Steam sign-in alone does not grant access to match history.
        if(!shared){
          if(Date.now()>shareDeadline){fail(id,account,"MMR authorization expired. Connect again.");return;}
          await sleep(1000);continue;
        }
        const busy=await isBusy()||c.playingState?.blocked;
        if(id!==generation)return;
        if(busy){wasBusy=true;snapshot={...snapshot,status:"waiting"};}
        else if(wasBusy||Date.now()-last>=15*60000){
          wasBusy=false;last=Date.now();snapshot={...snapshot,status:"syncing"};
          try{
            const matches=await pullHistory(c,account);
            if(id!==generation)return;
            snapshot={...snapshot,updatedAt:Date.now(),status:"ready",matches};
          }catch{if(id!==generation)return;snapshot={...snapshot,status:"error"};}
        }
        await sleep(15000);
      }
    }catch(e){
      const allowed=["Close Dota 2 before connecting Steam.","QR expired. Try again.","Steam QR authentication failed.","Steam account does not match the loaded Dota account."];
      fail(id,account,allowed.includes(e.message)?e.message:"Steam connection failed. Check network and try again.");
    }
  }
  return {
    start(account){
      if(!Number.isInteger(account)||account<=0||account>0xffffffff)return false;
      if(!["idle","error"].includes(status.phase))return status.account===account;
      const id=++generation;status={phase:"starting",account,qr:null};
      void connect(account,id);return true;
    },
    status(account){return status.account===account?{...status}:["idle","error"].includes(status.phase)?{phase:"idle",account,qr:null}:{phase:"unavailable",account,qr:null,message:"Another Steam account is connected or connecting."};},
    share(account){if(status.phase!=="connected"||status.account!==account)return null;shared=true;return token;},
    snapshot:()=>snapshot,
    token:()=>shared?token:null,
    close
  };
}
module.exports={createSession};
