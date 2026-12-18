// Static keys are unique within a view. Text is escaped before rendering.
function metricHelp(key,label,text){
  return `<span class="ui-help"><button type="button" aria-label="${esc(label)}" aria-expanded="false" aria-describedby="hint-${key}"></button><span role="tooltip" id="hint-${key}" hidden>${esc(text)}</span></span>`;
}
function bindHeroFallback(root){
  root.addEventListener("error",event=>{
    const img=event.target;
    if(!img.matches?.("img[data-initials]")) return;
    const fallback=document.createElement("span");
    fallback.className=img.className+" hero-fallback";
    fallback.title=img.title;
    fallback.textContent=img.dataset.initials;
    fallback.setAttribute("aria-label",img.title);
    fallback.setAttribute("role","img");
    img.replaceWith(fallback);
  },true);
}

function bindMetricHelp(root){
  let active=null;
  function hide(){
    if(!active) return;
    delete active.dataset.pinned;
    active.nextElementSibling.hidden=true;
    active.setAttribute("aria-expanded","false");
    active=null;
  }
  function show(button){
    if(active!==button) hide();
    active=button;
    const tip=button.nextElementSibling, r=button.getBoundingClientRect();
    button.setAttribute("aria-expanded","true");
    tip.hidden=false;
    const left=Math.min(innerWidth-tip.offsetWidth-12,r.left+r.width/2-tip.offsetWidth/2);
    tip.style.left=Math.max(12,left)+"px";
    tip.style.top=(r.bottom+tip.offsetHeight+12<innerHeight ? r.bottom+6 : Math.max(8,r.top-tip.offsetHeight-6))+"px";
  }
  root.addEventListener("pointerover",e=>{
    const b=e.target.closest(".ui-help button");
    if(b && e.pointerType==="mouse") show(b);
  });
  root.addEventListener("pointerout",e=>{
    if(active && e.pointerType==="mouse" && e.target===active && document.activeElement!==active) hide();
  });
  root.addEventListener("focusin",e=>{
    if(e.target.matches(".ui-help button:focus-visible")) show(e.target);
  });
  root.addEventListener("focusout",e=>{ if(e.target===active) hide(); });
  document.addEventListener("click",e=>{
    const b=e.target.closest(".ui-help button");
    if(!b) hide();
    else if(active!==b || !b.dataset.pinned){
      show(b);
      b.dataset.pinned="true";
    }else hide();
  });
  document.addEventListener("keydown",e=>{ if(e.key==="Escape") hide(); });
  window.addEventListener("resize",hide);
  window.addEventListener("scroll",hide,{passive:true});
}
