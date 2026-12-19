function countGaps(rows,minute){
  const trends=minute===10 ? rows.map(r=>laneGoldTrend(r.an?.myL,r.m)).filter(Boolean) : [];
  return {n:trends.length,worse:trends.filter(g=>g.change<0).length};
}
