/* ---------- 工具 ---------- */
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const bad = n => n == null || isNaN(n);
const fmt = n => bad(n) ? "—" : Math.round(n).toLocaleString("en-US");
const fmt1 = n => bad(n) ? "—" : n.toFixed(1);
const sign = n => { if(bad(n)) return "—"; const r = Math.round(n); return (r > 0 ? "+" : r < 0 ? "−" : "") + Math.abs(r).toLocaleString("en-US"); };
const kf = v => { const a = Math.abs(v), t = a >= 1000 ? (a / 1000).toFixed(a >= 9950 ? 0 : 1) + "k" : String(Math.round(a)); return (v > 0 ? "+" : v < 0 ? "−" : "") + t; };
const kAbs = v => bad(v) ? "—" : v >= 10000 ? (v / 1000).toFixed(1) + "k" : fmt(v);
const cls = n => n > 0 ? "up" : n < 0 ? "down" : "flat";
const dv = n => bad(n) ? '<span class="flat">—</span>' : `<span class="${cls(Math.round(n))}">${sign(n)}</span>`;
const pc = (a, b) => b ? Math.round(a / b * 100) + "%" : "—";
const avg = a => { a = a.filter(x => !bad(x)); return a.length ? a.reduce((s, x) => s + x, 0) / a.length : null; };
const at = (arr, t) => arr && arr.length ? arr[Math.min(t, arr.length - 1)] : 0;
const atn = (arr, t) => arr && arr.length ? arr[Math.min(t, arr.length - 1)] : null;
const kdaR = (k, d, a) => (k + a) / Math.max(1, d);
const dur = s => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
function ago(ts){
  const s = Date.now() / 1000 - ts;
  if(s < 3600) return Math.max(1, Math.round(s / 60)) + " 分钟前";
  if(s < 86400) return Math.round(s / 3600) + " 小时前";
  if(s < 86400 * 30) return Math.round(s / 86400) + " 天前";
  const d = new Date(ts * 1000); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
}
