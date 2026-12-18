const VERSION = "__VERSION__";
const API = "https://api.opendota.com/api";
const CDN = "https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/";
const HEROES = /*@HEROES@*/{};
const ITEMS = /*@ITEMS@*/{};
const K = {cache:"d2t_matches_v3", form:"d2t_form_v3", extra:"d2t_heroes_extra", pq:"d2t_parse_queue_v1", sz:"d2t_stratz_v1", snap:"d2t_last_list_v1", usage:"d2t_usage_v1", peers:"d2t_peers_v1", recent:"d2t_recent_v1", draft:"d2t_draft_v1"};
const LANES = [{id:3, name:"上路"}, {id:2, name:"中路"}, {id:1, name:"下路"}];
const TMAX = 20, PAIR_T = 10, ALL = 99, TS = [10, 20, ALL];
const RANKS = ["未定级","先锋","卫士","中军","统帅","传奇","万古流芳","超凡入圣","冠绝一世"];
const MODES = {1:"全英雄选择",2:"队长模式",3:"随机征召",4:"单一征召",5:"全英雄随机",16:"队长征召",18:"技能征召",22:"全英雄选择",23:"加速模式"};
const POSN = {1:"核心",2:"中单",3:"劣势路核心",4:"游走辅助",5:"辅助"};
const V = {stomp:["碾压","good"], win:["优势","good"], draw:["均势","even"], lose:["劣势","bad"], stomped:["被碾压","bad"]};
const VORD = ["stomp","win","draw","lose","stomped"];
const VCOL = {stomp:"#3fd59a", win:"#8fcdb2", draw:"#71838e", lose:"#e8a090", stomped:"#ee5a40"};
const GOODV = v => v === "stomp" || v === "win", BADV = v => v === "lose" || v === "stomped";
const PROJECT = ["match_id","player_slot","radiant_win","duration","game_mode","lobby_type","hero_id","start_time","version","kills","deaths","assists",
  "gold_per_min","xp_per_min","last_hits","denies","hero_damage","tower_damage","item_0","item_1","item_2","item_3","item_4","item_5","party_size"];
const BM = [["gold_per_min","GPM"],["xp_per_min","XPM"],["last_hits_per_min","正补/分钟"],["kills_per_min","击杀/分钟"],["deaths_per_min","死亡/分钟（少为好）"],
  ["assists_per_min","助攻/分钟"],["hero_damage_per_min","英雄伤害/分钟"],["tower_damage","建筑伤害"]];
const W_CORE = {gold_per_min:.2, last_hits_per_min:.15, xp_per_min:.1, kills_per_min:.1, deaths_per_min:.15, hero_damage_per_min:.15, tower_damage:.1, assists_per_min:.05};
const W_SUP = {xp_per_min:.15, gold_per_min:.1, kills_per_min:.1, deaths_per_min:.2, assists_per_min:.3, hero_damage_per_min:.15};

const S = {acc:null, profile:null, wl:null, peers:null, rows:[], T:10, tab:"overview", f:{hero:"", pos:"", res:"", lane:""},
  open:new Set(), dtab:{}, sort:{}, win:8, stomp:20, run:0, loading:false, intro:false, auto:true, showN:30, fOpen:false, szUse:false, szErr:null, szMiss:new Set(), imp:[]};
let cache = {}, EXTRA = {};
