function load(k, d){ try{ const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; }catch(e){ return d; } }
function save(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); return true; }catch(e){ return false; } }
/* ---------- 比赛缓存：优先用 IndexedDB（容量大、不会因为写满被清），不可用时退回 localStorage ---------- */
const CACHE_MAX = 3000, CACHE_MAX_LS = 400, IDB_WAIT = 4001;
let idb = null, idbSaved = new Map(), cacheReady = null;   // 已写入 IndexedDB 的比赛：编号 -> 写入时的对象
function idbOpen(){
  return new Promise(ok => {
    try{
      if(!window.indexedDB) return ok(null);
      const rq = indexedDB.open("d2t", 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore("matches");
      rq.onsuccess = () => ok(rq.result); rq.onerror = () => ok(null); rq.onblocked = () => ok(null);
      setTimeout(() => ok(null), IDB_WAIT);   // 个别 Safari 版本 open 不回调，超时就退回 localStorage
    }catch(e){ ok(null); }
  });
}
const idbReq = rq => new Promise((ok, no) => { rq.onsuccess = () => ok(rq.result); rq.onerror = () => no(rq.error); });
async function initCache(){
  idb = await idbOpen();
  if(!idb){ cache = load(K.cache, {}); return; }
  try{
    const st = idb.transaction("matches").objectStore("matches");
    const [keys, vals] = await Promise.all([idbReq(st.getAllKeys()), idbReq(st.getAll())]);
    cache = {}; keys.forEach((k, i) => { cache[k] = vals[i]; idbSaved.set(String(k), vals[i]); });
    const old = load(K.cache, null);   // 旧版本存在 localStorage 里的缓存，搬过来
    if(old){
      for(const id in old) if(!cache[id]) cache[id] = old[id];
      const saved = await saveCache();
      if(saved && Object.keys(old).every(id => cache[id])){
        try{ localStorage.removeItem(K.cache); }catch{}
      }
    }
  }catch(e){ idb = null; cache = load(K.cache, {}); }
}
// Serialize writes so a later deletion cannot race a pending insertion.
let pendingWrite = Promise.resolve();
function saveCache(){
  pendingWrite = pendingWrite.then(flushCache).catch(error => {
    console.warn("Match storage failed", error);
    setStatus("比赛数据未能保存，请先导出备份。", true);
    return false;
  });
  return pendingWrite;
}

async function flushCache(){
  const limit = idb ? CACHE_MAX : CACHE_MAX_LS;
  const keys = Object.keys(cache);
  const dropped = keys.length > limit
    ? keys.sort((a,b) => (cache[a].start || 0) - (cache[b].start || 0)).slice(0, keys.length - limit)
    : [];
  const snapshot = {...cache};
  const evicted = dropped.map(id => [id, snapshot[id]]);
  for(const id of dropped) delete snapshot[id];

  if(idb){
    const writes = Object.entries(snapshot).filter(([id, value]) => idbSaved.get(id) !== value);
    const deletes = [...idbSaved.keys()].filter(id => !Object.hasOwn(snapshot, id));
    if(writes.length || deletes.length){
      const tx = idb.transaction("matches", "readwrite");
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onabort = tx.onerror = () => reject(tx.error || new Error("Write failed"));
        try{
          const store = tx.objectStore("matches");
          for(const [id, value] of writes) store.put(value, id);
          for(const id of deletes) store.delete(id);
        }catch(error){
          try{ tx.abort(); }catch{}
          reject(error);
        }
      });
      // Record exactly the references submitted to this transaction.
      for(const [id, value] of writes) idbSaved.set(id, value);
      for(const id of deletes) idbSaved.delete(id);
    }
  }else if(!save(K.cache, snapshot)){
    throw new Error("localStorage unavailable or full");
  }
  for(const [id, value] of evicted) if(cache[id] === value) delete cache[id];
  return true;
}
