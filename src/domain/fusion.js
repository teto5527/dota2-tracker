// The primary source owns the slot namespace. Other sources only fill
// compatible fields. In particular STRATZ gold samples are net worth.
const MATCH_SOURCES=["replay","opendota","stratz"];
function matchProvenance(raw,source){
  const sources=MATCH_SOURCES.filter(s=>s===source || (Array.isArray(raw?.sources) && raw.sources.includes(s)));
  const fields=Object.fromEntries(Object.entries(raw?.fields || {}).filter(([key,s])=>
    /^(?:[0-9]+\.)?[a-zA-Z]+(?:\.[0-9]+)?$/.test(key) && sources.includes(s)));
  const verified=Array.isArray(raw?.verified)?raw.verified.filter(k=>typeof k==="string"):[];
  const conflicts=Array.isArray(raw?.conflicts)?raw.conflicts.filter(c=>
    Number.isInteger(c?.slot) && typeof c.field==="string" && sources.includes(c.source) &&
    Number.isFinite(c.value)):[];
  return {sources,fields,verified,conflicts};
}

// Replay rates use a fractional game clock. A small difference is
// compatible with the API rate, but does not establish exact agreement.
function reconcileRateConflicts(match){
  const meta=match.provenance;
  if(!meta?.conflicts?.length) return;
  const conflicts=meta.conflicts.filter(c=>{
    if(c.source!=="replay" || !["gpm","xpm"].includes(c.field) ||
       meta.fields?.[c.slot+"."+c.field]!=="opendota") return true;
    const rate=match.players.find(p=>p.slot===c.slot)?.[c.field];
    if(!(rate>0 && c.value>0)) return true;
    return Math.abs(rate-c.value)>Math.min(5,Math.max(1,rate*.01));
  });
  if(conflicts.length!==meta.conflicts.length) match.provenance={...meta,conflicts};
}

function fieldQuality(match,p,key,minute){
  const path=p.slot+"."+key;
  const meta=match.provenance;
  const source=meta?.fields[path+"."+minute] ?? meta?.fields[path] ?? match.src;
  const value=minute==null?p[key]:p[key]?.[minute];
  const missing=value==null || p.missing?.includes(key) || (Array.isArray(value) && !value.length);
  const status=missing?"missing":meta?.conflicts.some(c=>c.slot===p.slot && c.field===key)?"conflicting":
    meta?.verified.includes(path)?"verified":source==="replay" && ["gpm","xpm"].includes(key)?"estimated":"observed";
  return {source:missing?null:source,status,value:missing?null:value};
}

function fuseMatches(a,b){
  if(!a || !b || !a.id || a.id!==b.id || a.players.length!==10 || b.players.length!==10 ||
    (a.dur && b.dur && Math.abs(a.dur-b.dur)>5) ||
    (a.winnerKnown && b.winnerKnown && a.rw!==b.rw)) return null;
  const [main,extra]=MATCH_SOURCES.indexOf(a.src)<=MATCH_SOURCES.indexOf(b.src)?[a,b]:[b,a];
  const known=id=>id && !["0","4294967295"].includes(String(id));
  const pairs=main.players.map(p=>{
    const options=extra.players.filter(q=>p.hero && p.hero===q.hero && p.rad===q.rad &&
      (p.slot===q.slot || extra.src==="stratz") && !(known(p.acc) && known(q.acc) && String(p.acc)!==String(q.acc)));
    return options.length===1?options[0]:null;
  });
  if(pairs.includes(null) || new Set(pairs.map(q=>q.slot)).size!==10 ||
    new Set(main.players.map(p=>p.slot)).size!==10) return null;
  const meta=matchProvenance(main.provenance,main.src);
  for(const source of extra.provenance?.sources || [extra.src])
    if(!meta.sources.includes(source)) meta.sources.push(source);
  const result={...main,provenance:meta};
  if(!main.dur && extra.dur){ result.dur=extra.dur; meta.fields.dur=extra.src; }
  const inherit=(field,source=extra.src)=>{meta.fields[field]=extra.provenance?.fields[field] ?? source;};
  for(const key of ["start","mode","lobby","radiantScore","direScore","averageRank"]){
    if(result[key]==null && extra[key]!=null){ result[key]=extra[key]; inherit(key); }
  }
  if(!main.winnerKnown && extra.winnerKnown){
    result.rw=extra.rw;
    result.winnerKnown=true;
    inherit("rw");
  }
  if(extra.events && !main.events){ result.events=extra.events; inherit("events"); }
  if(extra.events && main.events){
    result.events={...main.events};
    for(const key of ["fights","objectives","combat","support","buildings","absences","buybacks"]){
      if(!main.events[key]?.length && extra.events[key]?.length) result.events[key]=extra.events[key];
    }
  }
  if(extra.src==="opendota" && extra.start && main.src==="replay"){
    result.start=extra.start;
    inherit("start");
  }
  if(!main.ga?.length && extra.ga?.length){ result.ga=extra.ga; inherit("ga"); }
  if(!main.xa?.length && extra.xa?.length){ result.xa=extra.xa; inherit("xa"); }
  result.players=main.players.map((p,i)=>{
    const q=pairs[i], out={...p,missing:[...(p.missing || [])]};
    const path=key=>p.slot+"."+key;
    function copy(key){
      out[key]=q[key];
      out.missing=out.missing.filter(k=>k!==key);
      meta.fields[path(key)]=extra.provenance?.fields[q.slot+"."+key] ?? extra.src;
    }
    for(const key of ["k","d","a","lh","dn","hd","td","nw","gpm","xpm","level","heal","totalXp"]){
      const other=fieldQuality(extra,q,key);
      if(!Number.isFinite(other.value)) continue;
      if(fieldQuality(main,p,key).status==="missing"){ copy(key); continue; }
      const preferred=other.source==="opendota" && main.src==="replay";
      // Resolve differing scopes only on three-way agreement: replay total,
      // OpenDota allied targets and the complete per-minute healing series.
      if(key==="heal" && preferred && Number.isFinite(q.allyHeal) && q.allyHeal<q.heal &&
        other.status!=="conflicting"){
        const prior=meta.conflicts.find(c=>c.slot===p.slot && c.field===key && c.source==="replay");
        const replayTotal=fieldQuality(main,p,key).source==="replay" ? p.heal : prior?.value;
        if(replayTotal===q.allyHeal){
          out.heal=replayTotal;
          out.allyHeal=replayTotal;
          out.missing=out.missing.filter(k=>k!=="heal");
          meta.fields[path("allyHeal")]=other.source;
          out.reportedHeal=q.heal;
          meta.fields[path(key)]="replay";
          if(prior) meta.conflicts=meta.conflicts.filter(c=>c!==prior);
          meta.fields[path("reportedHeal")]=other.source;
          if(!meta.verified.includes(path(key))) meta.verified.push(path(key));
          continue;
        }
      }
      if(fieldQuality(main,p,key).source===other.source) continue;
      if(p[key]===q[key]){
        if(!meta.verified.includes(path(key))) meta.verified.push(path(key));
      }else{
        const source=preferred?fieldQuality(main,p,key).source:other.source;
        const value=preferred?p[key]:q[key];
        if(!meta.conflicts.some(c=>c.slot===p.slot && c.field===key && c.source===source))
          meta.conflicts.push({slot:p.slot,field:key,source,value});
      }
      if(preferred) copy(key);
    }
    if(Number.isFinite(q.allyHeal) && q.allyHeal>=0 &&
       !meta.conflicts.some(c=>c.slot===p.slot && c.field==="heal")) copy("allyHeal");
    if(Number.isFinite(q.reportedSelfHeal) && q.reportedSelfHeal>=0) copy("reportedSelfHeal");
    if(out.a!==p.a || p.missing?.includes("a")) out.hasAssists=!out.missing.includes("a");
    for(const key of ["name","acc","rank","bm","nt","lane","lr","declaredPosition","conduct","siege","activity","tactics"])
      if(!out[key] && q[key]) copy(key);
    if(!out.items.some(Boolean) && q.items.some(Boolean)) copy("items");
    if(!known(out.acc) && known(q.acc)) copy("acc");
    for(const key of ["g","x","lht","dnt","hdt","tdt","nwt","healt","levels"]){
      if(key==="g" && extra.src==="stratz" && main.src!=="stratz") continue;
      const values=key==="nwt" && extra.src==="stratz"?q.g:q[key];
      if(!values?.length) continue;
      if(!p[key]?.some(Number.isFinite) && values.some(Number.isFinite)){
        out[key]=[...values];
        inherit(path(key));
        continue;
      }
      const merged=[...(p[key] || [])];
      values.forEach((v,t)=>{
        if(Number.isFinite(v) && !Number.isFinite(merged[t])){
          merged[t]=v;
          inherit(path(key)+"."+t);
        }
      });
      out[key]=merged;
    }
    if(extra.src==="opendota" || extra.provenance?.sources.includes("opendota")){
      out.phaseData=p.phaseData || q.phaseData;
      if(!p.lossTimes && q.dl?.length===out.d && q.deathLoss?.length===out.d){
        // Costs and timestamps form one log. Never zip separate sources by index.
        if(p.dl?.length!==out.d) copy("dl");
        out.lossTimes=q.lossTimes ?? q.dl;
        meta.fields[path("lossTimes")]=extra.provenance?.fields[q.slot+".lossTimes"] ?? extra.src;
        copy("deathLoss");
        out.hasDeaths=true;
      }
      if(q.assistTimes?.length===out.a){
        copy("assistTimes");
        if((q.assistLog?.length??0)>(p.assistLog?.length??0)) copy("assistLog");
      }
      if(q.hasKills && q.kl.length===out.k && p.kl.length!==out.k){
        copy("kl"); out.hasKills=true;
      }
    }
    if(extra.src==="stratz"){
      // STRATZ uses team-local ordering. Translate victims into the primary
      // slot namespace and keep each log paired with its own timestamps.
      if(q.assistTimes?.length===out.a && !out.assistTimes){
        copy("assistTimes");
        if((q.assistLog?.length || 0)>(out.assistLog?.length || 0)){
          copy("assistLog");
          out.assistLog=q.assistLog.map(([t,id])=>[t,main.players[pairs.findIndex(x=>x.slot===id)]?.slot])
            .filter(([,slot])=>Number.isInteger(slot));
        }
      }
      if(q.hasKills && q.kl.length===out.k && (!p.hasKills || p.kl.length!==out.k ||
          (main.src==="stratz" && !p.kl.some(e=>e[1]) && q.kl.some(e=>e[1])))){
        copy("kl"); out.hasKills=true;
      }
      if(q.hasDeaths && q.dl?.length===out.d){
        if(!p.hasDeaths || p.dl?.length!==out.d){ copy("dl"); out.hasDeaths=true; }
        if(!p.deathLoss?.some(Number.isFinite) && q.deathLoss?.some(Number.isFinite)){
          copy("deathLoss"); out.lossTimes=q.dl; meta.fields[path("lossTimes")]=extra.src;
        }
      }
    }
    if(extra.src==="replay"){
      if(!out.damage10 && q.damage10) copy("damage10");
      for(const key of ["assistTimes","assistLog","kda"])
        if(!out[key]?.length && q[key]?.length && out.a===q.a) copy(key);
    }
    return out;
  });
  prepareMatch(result);
  result.fixedPos=result.players.every(p=>p.positionMethod==="reported");
  return result;
}
