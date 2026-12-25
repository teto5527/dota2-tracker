// Minimal protobuf wire reader for the read-only Dota GC history call.
// Schema: SteamTracking/GameTracking-Dota2 Protobufs/dota_gcmessages_client.proto.
const varint = n => {
  n = BigInt.asUintN(64, BigInt(n));
  const bytes = [];
  do { bytes.push(Number(n & 127n) | (n > 127n ? 128 : 0)); n >>= 7n; } while(n);
  return Buffer.from(bytes);
};
const field = (n,v) => Buffer.concat([varint(n*8),varint(v)]);
function fields(buffer){
  if(!Buffer.isBuffer(buffer) || buffer.length>1024*1024) throw Error("Invalid GC payload");
  let at=0; const result=[];
  const read=()=>{let v=0n;for(let i=0;i<10;i++){if(at>=buffer.length) throw Error("Truncated varint");
    const b=buffer[at++];if(i===9 && b>1) throw Error("Varint overflow");
    v|=BigInt(b&127)<<BigInt(7*i);if(!(b&128)) return v;}throw Error("Invalid varint");};
  while(at<buffer.length){
    const tag=read(), n=Number(tag>>3n), wire=Number(tag&7n);
    if(n<1 || n>536870911) throw Error("Invalid protobuf field");
    let value;
    if(wire===0) value=read();
    else if(wire===2 || wire===1 || wire===5){
      const len=wire===2?Number(read()):wire===1?8:4;
      if(!Number.isSafeInteger(len)||len<0||at+len>buffer.length) throw Error("Truncated field");
      value=buffer.subarray(at,at+len);at+=len;
    }else throw Error("Unsupported wire type");
    result.push({n,wire,value});
  }
  return result;
}
function historyRequest(account, cursor, requestId){
  return Buffer.concat([field(1,account),...(cursor?[field(2,cursor)]:[]),field(3,20),field(5,requestId)]);
}
function decodeHistory(buffer,requestId){
  const entries=fields(buffer), id=entries.find(f=>f.n===2 && f.wire===0);
  if(id && id.value!==BigInt(requestId)) return null;
  const matches=[];
  for(const row of entries.filter(f=>f.n===1 && f.wire===2)){
    const data=fields(row.value);
    const val=n=>data.find(f=>f.n===n && f.wire===0)?.value;
    const matchId=val(1), start=Number(val(2)), lobby=Number(val(8)), before=Number(val(7));
    if(!matchId || matchId>BigInt(Number.MAX_SAFE_INTEGER) || !Number.isSafeInteger(start)||start<=0) throw Error("Invalid match identity");
    const delta=val(6), change=delta===undefined?null:Number(BigInt.asIntN(32,delta));
    // Proto2 absent is not zero; low-confidence and suppressed ratings stay unknown.
    const exact=lobby===7 && Number.isInteger(before)&&before>0&&before<=100000 &&
      Number.isInteger(change)&&Math.abs(change)<=1000&&before+change>0;
    matches.push({id:Number(matchId),start,lobby,change:exact?change:null,before:exact?before:null});
  }
  return matches;
}
module.exports={varint,field,fields,historyRequest,decodeHistory,hello:()=>field(7,1)};
