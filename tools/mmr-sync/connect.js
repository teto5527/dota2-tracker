"use strict";
const params=new URLSearchParams(location.search);
const account=Number(params.get("account")),target=params.get("origin"),state=params.get("state");
const start=document.getElementById("start"),share=document.getElementById("share"),status=document.getElementById("status"),qr=document.getElementById("qr");
document.getElementById("account").textContent="Dota account ID: "+account;
let flow=null,timer=null,busy=false;
const request=async(path,method="GET",body)=>{
  const headers=flow?{"X-MMR-Flow":flow}:{"Content-Type":"application/json"};
  const r=await fetch("/mmr/connect/"+path,{method,headers,body:body?JSON.stringify(body):undefined,cache:"no-store"});
  if(!r.ok)throw Error("Local connection is unavailable.");
  return r.json();
};
function display(s){
  qr.hidden=s.phase!=="qr";if(!qr.hidden&&/^data:image\/png;base64,/.test(s.qr||""))qr.src=s.qr;else qr.removeAttribute("src");
  share.hidden=s.phase!=="connected";
  start.disabled=!["idle","error"].includes(s.phase);
  status.textContent=({idle:"Ready / 已就绪",starting:"Requesting QR… / 正在请求二维码",qr:"Scan with Steam Mobile / 请扫码",
    connecting:"Signing in… / 正在登录",connected:"Steam verified. Allow the Tracker to read MMR. / 已授权 Steam，请允许同步。",
    unavailable:"Another account is connected. / 另一个账户已连接。",error:s.message})[s.phase]||"Waiting…";
}
async function poll(){if(busy||!flow)return;busy=true;try{display(await request("status"));}catch{status.textContent="Local connection interrupted / 本地连接中断";}finally{busy=false;}}
start.onclick=async()=>{start.disabled=true;try{display(await request("start","POST"));}catch{status.textContent="Cannot start Steam authorization / 无法启动授权";start.disabled=false;}};
share.onclick=async()=>{
  share.disabled=true;
  try{
    const result=await request("share","POST");
    if(result.target!==target||result.account!==account||result.state!==state||!window.opener)throw Error("Missing Tracker window");
    window.opener.postMessage({type:result.type,account,state,token:result.token},target);
    clearInterval(timer);share.hidden=true;status.textContent="MMR connected. Return to the Tracker. / 已连接，请返回 Tracker。";
    setTimeout(()=>window.close(),700);
  }catch{status.textContent="Could not return to Tracker. Reopen Connect Steam from the Tracker. / 请从 Tracker 重新打开连接。";}
};
(async()=>{
  try{
    if(!window.opener||!Number.isInteger(account)||account<=0||!["https://teto5527.github.io",location.origin].includes(target)||! /^[a-f0-9]{32}$/.test(state||""))throw Error("invalid flow");
    flow=(await request("init","POST",{account,target,state})).flow;
    await poll();timer=setInterval(poll,1500);
  }catch{status.textContent="Open this page from Connect Steam in the Tracker. / 请从 Tracker 的连接 Steam 入口打开。";}
})();
