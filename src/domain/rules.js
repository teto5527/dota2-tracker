const ROLE_MAX = 35, TMAX = 20, PAIR_T = 10, ALL = 99;
const W_CORE = {gold_per_min:.2, last_hits_per_min:.15, xp_per_min:.1, kills_per_min:.1, deaths_per_min:.15, hero_damage_per_min:.15, tower_damage:.1, assists_per_min:.05};
const W_SUP = {xp_per_min:.15, gold_per_min:.1, kills_per_min:.1, deaths_per_min:.2, assists_per_min:.3, hero_damage_per_min:.15};

// Team gold deficit at the sampled minute. Stricter events retain their own floor.
function deficitThreshold(minute,floor=3000){
  return Math.max(floor,Math.min(12000,200*minute));
}
