// Bind user preferences once at the application boundary.
const filtered = () => filterRows(S.rows,S.f);
const agg = rows => aggregateRows(rows,S.T);
const stateData = rows => sessionData(rows,S.rows);
const tiltNow = () => detectTilt(S.rows,nowS());
const draftData = () => buildDraftData(S.rows,currentRules());
const gapStats = (rows,minute) => countGaps(rows,minute,currentRules());

// Scope memoization to a render, including when two queries have equal lengths.
const baselineCache = new Map();
function ghostOf(row){
  if(!baselineCache.has(row)) baselineCache.set(row,buildBaseline(row,S.rows,hname));
  return baselineCache.get(row);
}
const paceAt = (row,minute) => relativePace(row,minute,ghostOf(row));
