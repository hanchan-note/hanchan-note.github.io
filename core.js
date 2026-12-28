/* ===== 計算のしくみ（画面と切り離してテストできるようにしてある） ===== */
const RULE_PRESETS = {
  m4f:{label:"四麻A（25000持ち30000返し・ウマ10-30）", note:"着順の差が大きいルール。1着を取ると大きく増える", mode:4, start:25000, ret:30000, uma:[30,10,-10,-30], rate:50, chipRate:100, fee:0, tie:"seat", tobi:0, round:"56"},
  m4g:{label:"四麻B（25000持ち30000返し・ウマ5-10）", note:"着順の差が小さいルール。素の点数の差が効きやすい", mode:4, start:25000, ret:30000, uma:[10,5,-5,-10], rate:50, chipRate:100, fee:0, tie:"seat", tobi:0, round:"56"},
  m3f:{label:"三麻A（35000持ち40000返し・ウマ20・トビ賞10）", note:"三人打ち。2着は増減なしで、1着と3着に大きく差がつく", mode:3, start:35000, ret:40000, uma:[20,0,-20], rate:50, chipRate:200, fee:0, tie:"seat", tobi:10},
  m4: {label:"四麻（25000持ち30000返し・ウマ10-30）", mode:4, start:25000, ret:30000, uma:[30,10,-10,-30], rate:50, chipRate:0, fee:0},
  m4b:{label:"四麻（25000持ち25000返し・ウマ5-10）", mode:4, start:25000, ret:25000, uma:[10,5,-5,-10], rate:50, chipRate:0, fee:0},
  m3: {label:"三麻（35000持ち40000返し・ウマなし）", mode:3, start:35000, ret:40000, uma:[0,0,0], rate:50, chipRate:100, fee:0},
  m3u:{label:"三麻（35000持ち40000返し・ウマ15）", mode:3, start:35000, ret:40000, uma:[15,0,-15], rate:50, chipRate:100, fee:0},
};
const round1 = x => Math.round(x*10)/10;
// チップ1枚の既定：千点50Pなら四麻100P・三麻200P、千点100Pなら500P
function chipFor(mode,rate){ const r=Number(rate); return r===100?500:Math.round(r*(mode===3?4:2)); }

// 1半荘の結果：scores = {pid: 点数}。席順 order は同点のとき上家を上にするか、ウマを分けるかに使う
// 端数の扱い。"56" は五捨六入（32500→32000、32600→33000）、"45" は四捨五入、空はそのまま。箱下は絶対値で丸める
function roundScore(s,how){
  if(how!=="56"&&how!=="45") return s;
  return Math.sign(s)*Math.floor((Math.abs(s)+(how==="56"?400:500))/1000)*1000;
}
// 同じ点数の人の組。記録のときに上の人を選んでもらう
function tieGroups(scores){
  const by={}; Object.entries(scores).forEach(([id,v])=>(by[v]=by[v]||[]).push(id));
  return Object.values(by).filter(x=>x.length>1);
}
// 整数 total を people の人数で分ける。割り切れない分は先頭の人から1ずつ足す
function spread(total,people){
  const n=people.length, base=Math.trunc(total/n), rem=total-base*n;
  return people.map((_,k)=>base+(k<Math.abs(rem)?Math.sign(rem):0));
}
// tobiBy は人を飛ばした人。0点以下の人が1人ごとにトビ賞を払い、tobiBy が受ける。ダブルなら2人分
// rule.tobiDouble は2人以上飛んだときの形。half は1人分を飛んだ人で分ける、low は1人分を一番低い人が払う
function scoreGame(scores, rule, order, tobiBy){
  const ids = Object.keys(scores);
  const n = ids.length;
  const total = ids.reduce((s,id)=>s+Number(scores[id]||0),0);
  // rule.direct はポイントをそのまま入れる形。合計は0で、ウマ・オカは足さない
  const direct = !!rule.direct;
  const expected = direct ? 0 : rule.start*n;
  const sorted = ids.slice().sort((a,b)=> (scores[b]-scores[a]) || ((order||ids).indexOf(a)-(order||ids).indexOf(b)));
  const oka = direct ? 0 : (rule.ret-rule.start)*n/1000;
  const res = {};
  let i=0;
  while(i<n){
    let j=i; while(j+1<n && scores[sorted[j+1]]===scores[sorted[i]]) j++;
    const tie = rule.tie || "split";
    for(let k=i;k<=j;k++){
      const id = sorted[k];
      let umaPart, okaPart, rank, best, worst;
      if(tie==="split"){
        let u=0,o=0; for(let m=i;m<=j;m++){u+=rule.uma[m]||0; if(m===0)o+=oka;}
        umaPart=u/(j-i+1); okaPart=o/(j-i+1); rank=(i+j)/2+1; best=i+1; worst=j+1;
      }else{ umaPart=rule.uma[k]||0; okaPart=k===0?oka:0; rank=k+1; best=worst=k+1; }
      res[id]={rank, best, worst, point: round1(direct ? scores[id]/1000 : (roundScore(scores[id],rule.round)-rule.ret)/1000 + umaPart + okaPart)};
    }
    i=j+1;
  }
  // 丸めや同点の割り算で合計が0からずれるので、1着が残りを受ける。分け合う形で1着が同点なら、同点の人で分ける
  // ポイントをそのまま入れる形でも、10.05 のような小数2桁は小数1桁に丸めるのでずれる
  if(total===expected){
    const diff=Math.round(-ids.reduce((a,id)=>a+res[id].point,0)*10);
    if(diff){
      const tie=rule.tie||"split", top=tie==="split"?sorted.filter(id=>scores[id]===scores[sorted[0]]):[sorted[0]];
      spread(diff,top).forEach((d,k)=>{ res[top[k]].point=round1(res[top[k]].point+d/10); });
    }
  }
  const tobi=Math.max(Number(rule.tobi||0),0);
  if(!direct&&tobi&&tobiBy&&res[tobiBy]&&scores[tobiBy]>0){
    const flown=ids.filter(id=>id!==tobiBy&&scores[id]<=0), how=flown.length>1?rule.tobiDouble:"", low=Math.min(...flown.map(id=>scores[id]));
    // how があるときは1人分を払う人で分ける。割り切れない0.1は点数の低い人から足す
    const payers=(how==="low"?flown.filter(id=>scores[id]===low):flown).sort((a,b)=>scores[a]-scores[b]);
    const pays=how?spread(Math.round(tobi*10),payers).map(d=>d/10):payers.map(()=>tobi);
    payers.forEach((id,k)=>{ res[id].point=round1(res[id].point-pays[k]); res[tobiBy].point=round1(res[tobiBy].point+pays[k]); });
  }
  return {res, total, expected, ok: total===expected};
}

// 円に丸める。人ごとに丸めると合計が1円ずれるので、ずれた分は一番多い人（足りないときは一番少ない人）で合わせる
function roundKeepTotal(rawById){
  const clean = Object.entries(rawById).map(([id,v])=>[id,Math.round(v*1e6)/1e6]);
  const out = Object.fromEntries(clean.map(([id,v])=>[id,Math.round(v)]));
  const target = Math.round(clean.reduce((s,[,v])=>s+v,0));
  let diff = Object.values(out).reduce((a,b)=>a+b,0) - target;
  const order = clean.slice().sort((a,b)=>b[1]-a[1]).map(([id])=>id);
  for(let i=0; diff!==0 && order.length; i++){
    if(diff>0){ out[order[i%order.length]]--; diff--; }
    else{ out[order[order.length-1-i%order.length]]++; diff++; }
  }
  return out;
}

// その他の項目（1人分の増減）：祝儀・トビ賞など。金額×その人の回数
function extraOf(s,id){
  return (s.extras||[]).reduce((sum,x)=>sum+Number(x.price||0)*Number((x.counts||{})[id]||0),0);
}
// 項目ごとの回数の合計。0でなければ、受け取る相手のいない分がある
function extraGap(x){ return Object.values(x.counts||{}).reduce((a,b)=>a+Number(b||0),0); }
function chipGap(s){ return s.members.reduce((a,id)=>a+Number((s.chips||{})[id]||0),0); }

// 手入力の数字を読む。スマホの数字キーに「-」が無いので 5- も ▲5 もマイナスとして読む
function parseSigned(v){
  const s=String(v??"").replace(/[０-９．]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xFEE0)).replace(/[,，\s]/g,"");
  const m=s.match(/^([-−ー▲△]?)(\d+\.?\d*|\.\d+)([-−ー▲△]?)$/);
  if(!m) return null;
  const n=Number(m[2]);
  return (m[1]||m[3]) && n!==0 ? -n : n;
}
// ウマを読む。四麻は 5-10 か 5,10 で 10,5,-5,-10 に、三麻は 20 で 20,0,-20 にする。順に全部書いてもよい。読めない・合計が0でないときは null
function parseUma(v,mode){
  const s=String(v??"").replace(/[０-９．]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xFEE0)).trim();
  const m=s.match(/^(\d+\.?\d*)[-−ー~〜](\d+\.?\d*)$/);
  const x=(m?[m[1],m[2]]:s.split(/[,、\s\/]+/).filter(Boolean)).map(parseSigned);
  if(!x.length||x.includes(null)) return null;
  let u=null;
  if(x.length===mode) u=x;
  else if(x.length===1&&x[0]>=0) u=mode===3?[x[0],0,-x[0]]:[x[0]*2,x[0],-x[0],-x[0]*2];
  else if(mode===4&&x.length===2&&x[0]>=0&&x[1]>=0){ const a=Math.min(...x), b=Math.max(...x); u=[b,a,-a,-b]; }
  if(!u||u.reduce((a,b)=>a+b,0)!==0) return null;
  return u.map(n=>n===0?0:n);
}
const umaHelp=mode=>mode===4?"ウマは 5-10、5,10、10,5,-5,-10 のどれかの形で入れてください（合計は0）":"ウマは 20 か 20,0,-20 の形で入れてください（合計は0）";
// 拡張の試用。1回だけで、コードを入れたことがある人には出さない。終わり方は期限つきのコードと同じ
const TRIAL_DAYS=30;
const canTrial=s=>!s.unlocked&&!s.trialUsed;
function startTrial(s,now){ if(!canTrial(s)) return false; Object.assign(s,{unlocked:true,unlockUntil:now+TRIAL_DAYS*864e5,trial:true,trialUsed:true}); return true; }
// 見本が残っているか。見本の回に半荘を足した人の分は本人の記録として残す
function hasSample(d){ return (d.sessions||[]).some(s=>s.sample)||(d.players||[]).some(p=>p.sample); }
function clearSample(d){
  d.sessions=d.sessions.filter(s=>{ if(!s.sample) return true; if(s.games.length>(s.sampleN||3)){ delete s.sample; return true; } return false; });
  const used=new Set(d.sessions.flatMap(s=>s.members));
  d.players=d.players.filter(p=>{ if(!p.sample) return true; if(used.has(p.id)){ delete p.sample; return true; } return false; });
  const alive=id=>d.players.some(p=>p.id===id);
  if(d.settings.me&&!alive(d.settings.me)) d.settings.me="";
  if(d.settings.lastMembers) d.settings.lastMembers=d.settings.lastMembers.filter(alive);
  d.sample=false;
  return d;
}

// セットの中の人を入れ替える。点数・チップ・その他の項目はそのまま引き継ぐ。入れ替える先がもう参加していたらしない
function swapPlayer(s,from,to){
  if(!s.members.includes(from)||s.members.includes(to)) return false;
  const rekey=o=>o&&Object.fromEntries(Object.entries(o).map(([k,v])=>[k===from?to:k,v]));
  s.members=s.members.map(id=>id===from?to:id);
  (s.games||[]).forEach(g=>{ g.scores=rekey(g.scores); if(g.chips) g.chips=rekey(g.chips); if(g.order) g.order=g.order.map(id=>id===from?to:id); if(g.tobiBy===from) g.tobiBy=to; });
  if(s.chips) s.chips=rekey(s.chips);
  if(s.chipBase) s.chipBase=rekey(s.chipBase);
  (s.extras||[]).forEach(x=>{ if(x.counts) x.counts=rekey(x.counts); });
  if(s.venue) ['host','payer'].forEach(k=>{ if(s.venue[k]===from) s.venue[k]=to; });
  return true;
}
// 半荘ごとのチップ。合計は s.chips のまま持ち、始める前の枚数は chipBase に残して足す
function syncGameChips(s){
  if(!s.chipByGame) return;
  s.chips=Object.fromEntries(s.members.map(id=>[id,round1((s.games||[]).reduce((a,g)=>a+Number((g.chips||{})[id]||0),Number((s.chipBase||{})[id]||0)))]));
}
function startGameChips(s){ s.chipByGame=true; s.chipBase={...(s.chips||{})}; syncGameChips(s); }
function stopGameChips(s){ syncGameChips(s); delete s.chipByGame; delete s.chipBase; (s.games||[]).forEach(g=>{ delete g.chips; }); }
// バックアップを戻すときの解放。期限の長い方（期限なしが一番長い）を残し、試用の印も同じ方から取る
function mergeUnlock(cur,file){
  const c=cur||{}, f=file||{}, len=s=>!s.unlocked?-1:s.unlockUntil||Infinity;
  const k=len(c)>=len(f)?c:f, out={unlocked:!!k.unlocked,unlockUntil:k.unlockUntil};
  out.trial=k.trial; out.trialUsed=c.trialUsed||f.trialUsed;
  return out;
}
// 同じ回を、半荘の多い方に入れ替えてよいか。いまの半荘が全部相手にも同じ順で入っていて、チップ・場代・その他の項目も失わないときだけ
function canExtend(a,b){
  const flat=o=>JSON.stringify(Object.entries(o||{}).filter(([,v])=>Number(v)).map(([k,v])=>[k,Number(v)]).sort()), none="[]";
  const keeps=(x,y)=>flat(x)===none||flat(x)===flat(y);
  const ex=s=>Object.fromEntries((s.extras||[]).flatMap(e=>Object.entries(e.counts||{}).map(([k,v])=>[`${e.name}|${k}`,v])));
  const raw=o=>JSON.stringify(Object.entries(o).map(([k,v])=>[k,Number(v)]).sort());
  return a.games.every((g,i)=>raw(g.scores)===raw(b.games[i].scores)&&keeps(g.chips,b.games[i].chips))&&keeps(a.chips,b.chips)&&keeps(ex(a),ex(b))
    &&(!Number((a.venue||{}).amount||0)||JSON.stringify(a.venue)===JSON.stringify(b.venue));
}
// 別の端末の記録を足す。同じ人は名前で見分ける。同じ回は id か中身で見分け、二重に入れない
// 同じ id の回は半荘が多い方を残す。ただし、いまの記録が消えるときは入れ替えず、differ で数える。フリーは端末の持ち主の成績なので opt.free のときだけ足す
function mergeBackup(d,o,opt={}){
  const out={sets:0,updated:0,differ:0,same:0,players:0,free:0,rules:0}, map={}, taken=new Set();
  const theirs=(o.sessions||[]).filter(s=>!s.sample), used=new Set(theirs.flatMap(s=>s.members));
  (o.players||[]).filter(p=>used.has(p.id)&&d.players.some(x=>x.id===p.id)).forEach(p=>{ map[p.id]=p.id; taken.add(p.id); });
  // 同じ回に、もうその人として読む人がいるか。2人を1人にしてしまわないために見る
  const clash=(id,t)=>theirs.some(s=>s.members.includes(id)&&s.members.some(m=>m!==id&&map[m]===t));
  (o.players||[]).filter(p=>used.has(p.id)&&!map[p.id]).forEach(p=>{
    if(p.guest){ ensureGuest(d,p.id); map[p.id]=p.id; return; }
    // この端末でほかの人にまとめた人は、まとめた先の人として読む
    const merged=(d.merged||{})[p.id];
    if(merged&&d.players.some(x=>x.id===merged)&&!clash(p.id,merged)){ map[p.id]=merged; return; }
    const same=d.players.find(x=>!x.guest&&!x.sample&&!taken.has(x.id)&&x.name===p.name&&!clash(p.id,x.id));
    if(same){ map[p.id]=same.id; taken.add(same.id); return; }
    const{sample,...copy}=p; d.players.push(copy); map[p.id]=p.id; taken.add(p.id); out.players++;
  });
  const to=id=>map[id]||id, rekey=x=>x&&Object.fromEntries(Object.entries(x).map(([k,v])=>[to(k),v]));
  const mapped=x=>{ const s=JSON.parse(JSON.stringify(x));
    s.members=s.members.map(to); s.chips=rekey(s.chips)||{}; if(s.chipBase) s.chipBase=rekey(s.chipBase);
    s.games.forEach(g=>{ g.scores=rekey(g.scores); if(g.chips) g.chips=rekey(g.chips); if(g.order) g.order=g.order.map(to); if(g.tobiBy) g.tobiBy=to(g.tobiBy); });
    (s.extras||[]).forEach(e=>{ e.counts=rekey(e.counts)||{}; });
    if(s.venue) ['host','payer'].forEach(k=>{ if(s.venue[k]) s.venue[k]=to(s.venue[k]); });
    return s; };
  const key=s=>`${s.date}|${s.members.slice().sort()}|${s.games.map(g=>JSON.stringify(Object.entries(g.scores).sort()))}`;
  const seen=new Set(d.sessions.map(key));
  theirs.forEach(x=>{ const s=mapped(x), i=d.sessions.findIndex(y=>y.id===s.id);
    if(i>=0){ if(s.games.length<=d.sessions[i].games.length) out.same++; else if(canExtend(d.sessions[i],s)){ d.sessions[i]=s; out.updated++; } else out.differ++; return; }
    if(seen.has(key(s))){ out.same++; return; }
    d.sessions.push(s); seen.add(key(s)); out.sets++; });
  if(opt.free&&o.free&&d.free) (o.free.games||[]).forEach(g=>{ if(!d.free.games.some(x=>x.id===g.id)){ d.free.games.push(JSON.parse(JSON.stringify(g))); out.free++; } });
  d.rules=d.rules||[];
  (o.rules||[]).forEach(r=>{ if(!d.rules.some(x=>x.name===r.name)){ d.rules.push(JSON.parse(JSON.stringify(r))); out.rules++; } });
  return out;
}
// ゲストや二重に作った人の記録を全部まとめる。同じ回に2人ともいる回は動かせないので残し、その数を返す
function mergePlayer(d,from,to){
  let moved=0, skipped=0;
  d.sessions.filter(s=>s.members.includes(from)).forEach(s=>{ if(swapPlayer(s,from,to)) moved++; else skipped++; });
  if(skipped) return {moved,skipped};
  // 同じファイルをあとで足しても、まとめた人が戻らないように覚えておく。ゲストは別の日に別の人かもしれないので覚えない
  if(!(d.players.find(p=>p.id===from)||{}).guest){
    d.merged=d.merged||{};
    Object.keys(d.merged).forEach(k=>{ if(d.merged[k]===from) d.merged[k]=to; });
    d.merged[from]=to; delete d.merged[to];
  }
  d.players=d.players.filter(p=>p.id!==from);
  if(d.settings.me===from) d.settings.me=to;
  const map=x=>[...new Set(x.map(id=>id===from?to:id))];
  if(d.settings.lastMembers) d.settings.lastMembers=map(d.settings.lastMembers);
  (d.saved||[]).forEach(sv=>{ if(sv.filter&&sv.filter.members) sv.filter.members=map(sv.filter.members); });
  return {moved,skipped};
}

// 点数を読む。999以下は単位を掛ける（千点単位なら 30→30000、32.5→32500、5-→-5000）、それより大きければそのまま
// 点数の入力単位。四麻は100点棒があるので 300 で 30000点、三麻は 30 で 30000点。ポイントで入れる形は数のまま
const scoreUnit=r=>r&&r.mode===4&&!r.direct?100:1000;
function parseScore(v,unit=1000){
  const n=parseSigned(v);
  if(n===null) return null;
  // 999 までは単位を掛ける（四麻 300 → 30000点、三麻 300 → 300000点）。1000 からはそのままの点数
  return Math.round(Math.abs(n)<=999 ? n*unit : n);
}
// 記録した点数を入力欄に戻す形。parseScore で同じ点数に読めるよう、999 を超えるときはそのままの点数で出す（四麻 120000点 → "120000"）
function scoreText(sc,unit=1000){
  const q=sc/unit;
  return String(Math.abs(q)<=999 ? q : sc);
}

// フリーの1半荘：自分の点数と着順だけで出す。ゲーム代は負け分と同じく引く。feeTop はトップだけ違う店のため
// r.tobi はトビ賞。0点以下で払い、tobiWin（人を飛ばした）でもらう
function freeResult(score, rank, chips, r, tobiWin){
  const oka=(r.ret-r.start)*r.mode/1000, tobi=Math.max(Number(r.tobi||0),0);
  // 0点以下の人は人を飛ばせないので、tobiWin は数えない
  const point=round1((roundScore(score,r.round)-r.ret)/1000 + (r.uma[rank-1]||0) + (rank===1?oka:0) - (score<=0?tobi:0) + (tobiWin&&score>0?tobi:0));
  const fee=Number(rank===1 && r.feeTop!==undefined && r.feeTop!=="" ? r.feeTop : r.fee||0);
  const gain=point*r.rate + Number(chips||0)*r.chipRate;
  return {point, fee, total:Math.round(Math.round(gain*1e6)/1e6 - fee)};
}

// フリーの半荘をまとめる。ラスは半荘ごとのルールの人数で見る
function freeSummary(games){
  const x=games.map(g=>freeResult(g.score,g.rank,g.chips,g.rule,g.tobiWin)), n=games.length||1;
  return {games:games.length, point:round1(x.reduce((a,v)=>a+v.point,0)), total:x.reduce((a,v)=>a+v.total,0),
    avgRank:games.length?games.reduce((a,g)=>a+g.rank,0)/n:null,
    top:games.filter(g=>g.rank===1).length/n, lastAvoid:1-games.filter(g=>g.rank===g.rule.mode).length/n};
}
// 日ごとにまとめる。新しい日が先
function freeDays(games){
  return [...new Set(games.map(g=>g.date))].sort().reverse().map(date=>{const items=games.filter(g=>g.date===date); return {date,items,...freeSummary(items)};});
}
// 成績タブの条件のうち、フリーに当てはまるものだけで絞る。場所・面子・手で選んだ回は人の記録なので、フリーは出さない
function filterFree(games, f){
  if((f.tags&&f.tags.length)||(f.members&&f.members.length)||(f.pick&&f.pick.length)) return [];
  return games.filter(g=>(!f.from||g.date>=f.from)&&(!f.to||g.date<=f.to)&&(!f.mode||String(g.rule.mode)===String(f.mode))&&(!(f.rates&&f.rates.length)||f.rates.includes(Number(g.rule.rate))));
}

// ルールの説明：返しちょうどで終わったときの着順ごとの増減。オカは1着に足す
function ruleNote(r){
  const oka=(r.ret-r.start)*r.mode/1000, f=v=>(v>0?"+":v<0?"−":"±")+Math.abs(v);
  return `${r.ret}点で終わったときの増減：${r.uma.map((u,i)=>`${i+1}着 ${f(u+(i===0?oka:0))}`).join("・")}${oka?`（1着はオカ${oka}込み）`:""}`;
}

// 点数の早見表：ルールごとに、点数と着順で結果（チップなし・トビ賞のやり取りは0点以下で払う分だけ・ゲーム代込み）を出す
// 起こらない組み合わせは null。k着の点数は合計÷k を超えず、1着は持ち点を下回らない
const QUICK_SCORES=[60,50,45,40,35,30,25,20,15,10,5,1,0,-5,-10];
// 起こらない着順と点数の組み合わせ。2着の点数の2倍が全員の合計を超える、1着が持ち点より下、など
// 本当に起こらない組み合わせ。トップは平均（持ち点）以上、ラスは平均以下。箱下があるので、間の着順と大きな点数は起こりうる（四麻25000持ちのトップ12万点など）
const impossibleScore=(score,rank,r)=>(rank===1&&score<r.start) || (rank===r.mode&&score>r.start);
// 早見表に出さない、箱下がないと起こらない組み合わせ
const unusualScore=(score,rank,r)=>score*rank>r.start*r.mode || impossibleScore(score,rank,r);
function quickTable(r){
  return QUICK_SCORES.map(k=>{ const score=k*1000;
    return {score, cells:Array.from({length:r.mode},(_,i)=>{ const rank=i+1;
      if(unusualScore(score,rank,r)) return null;
      return freeResult(score,rank,0,r).total; })}; });
}

// バックアップの中身のまとめ。戻す前後で見比べ、code が同じなら記録は1文字も違わない
function backupSummary(d){
  const sets=d.sessions||[], free=(d.free&&d.free.games)||[], dates=[...sets.map(s=>s.date),...free.map(g=>g.date)].sort();
  return {sets:sets.length, setGames:sets.reduce((a,s)=>a+s.games.length,0), freeGames:free.length, players:(d.players||[]).length, rules:(d.rules||[]).length, last:dates[dates.length-1]||"",
    code:fnv1a(JSON.stringify([d.players||[],sets,free,d.rules||[]])).toString(36).toUpperCase()};
}

// 無料で登録できるメンバーの数。見本の人は数えない。上限を超えたデータ（バックアップから戻した分など）も使えて、止めるのは追加だけ
const FREE_PLAYERS=5;
function canAddPlayer(d){ return isUnlocked(d.settings) || (d.players||[]).filter(p=>!p.sample&&!p.guest).length<FREE_PLAYERS; }
// 1回だけの人。使ったときだけ登録し、上限には数えない。同じゲストは別の日でも同じ1人になる
const GUESTS=["guest1","guest2","guest3"];
function ensureGuest(d,id){ if(GUESTS.includes(id)&&!d.players.some(p=>p.id===id)) d.players.push({id,name:"ゲスト"+id.slice(5),color:"#8a8f8a",guest:true}); }

// メンバーを最近打った順に並べる。前回のメンバーを先頭に、一度も打っていない人は登録順で最後に
function playersByRecent(d){
  const ss=(d.sessions||[]).slice().reverse().sort((a,b)=>b.date.localeCompare(a.date));
  const ids=[...new Set([...((d.settings&&d.settings.lastMembers)||[]),...ss.flatMap(s=>s.members)])];
  const by=id=>(d.players||[]).find(p=>p.id===id);
  return [...ids.map(by).filter(Boolean),...(d.players||[]).filter(p=>!ids.includes(p.id))];
}

// セッションの一覧：セットの会とフリーの日を1本に並べる。保存の形は変えず、見るときだけ混ぜる
// total は自分の収支。セットで自分が決まっていない、または自分がいない回は null
function logEntries(d){
  const me=d.settings&&d.settings.me;
  const sets=(d.sessions||[]).map(s=>{ const t=sessionTotals(s);
    return {kind:"set",id:s.id,date:s.date,title:s.title||"",place:(s.tags||[]).join(" "),games:(s.games||[]).length,mode:s.rule.mode,rate:s.rule.rate,total:me&&t[me]?t[me].yen:null}; });
  const frees=freeDays((d.free&&d.free.games)||[]).map(x=>({kind:"free",id:"free:"+x.date,date:x.date,title:"",place:"",games:x.games,total:x.total}));
  return [...sets,...frees].sort((a,b)=>b.date.localeCompare(a.date)||a.kind.localeCompare(b.kind));
}
function logTotals(es){
  return {count:es.length, games:es.reduce((a,e)=>a+e.games,0), total:es.reduce((a,e)=>a+(e.total||0),0), unknown:es.filter(e=>e.total===null).length};
}
// カレンダー：日ごとの合計と、その日にある種類
function dayMap(es){
  const m={};
  es.forEach(e=>{ const x=m[e.date]||(m[e.date]={total:0,known:false,kinds:[],entries:[]});
    if(e.total!==null){ x.total+=e.total; x.known=true; }
    if(!x.kinds.includes(e.kind)) x.kinds.push(e.kind);
    x.entries.push(e); });
  return m;
}
// 月の格子。日曜始まりで、先頭の空きは null。ym は "2026-10"
function monthGrid(ym){
  const [y,mo]=ym.split("-").map(Number), blank=new Date(Date.UTC(y,mo-1,1)).getUTCDay(), last=new Date(Date.UTC(y,mo,0)).getUTCDate();
  return [...Array(blank).fill(null),...Array.from({length:last},(_,i)=>`${ym}-${String(i+1).padStart(2,"0")}`)];
}
function shiftMonth(ym,n){ const [y,mo]=ym.split("-").map(Number), d=new Date(Date.UTC(y,mo-1+n,1)); return d.toISOString().slice(0,7); }

// セッションの集計：ポイント合計・チップ・その他の項目・ゲーム代
// net＝人の間でやり取りする額（ゲーム代を含まない）、yen＝収支（net−ゲーム代）
// 場代の分け方。equal は割り勘、win は勝ち額に応じて、top は収支が一番の人が全部払う
// win は勝った人の順番が変わらない。場代が勝ち額の合計より多いときは、足りない分を割り勘にする
function venueShares(nets,amount,how){
  const ids=Object.keys(nets), n=ids.length, a=Number(amount||0);
  if(!n||!a) return Object.fromEntries(ids.map(id=>[id,0]));
  const W=ids.reduce((x,id)=>x+Math.max(nets[id],0),0);
  // 一番の人が同点なら、その人たちで等分する
  if(how==="top"){ const mx=Math.max(...ids.map(id=>nets[id])), tops=ids.filter(id=>nets[id]===mx), r=roundKeepTotal(Object.fromEntries(tops.map(id=>[id,a/tops.length]))); return Object.fromEntries(ids.map(id=>[id,r[id]||0])); }
  // 勝ち額が0の人には、端数の1Pも付けない
  if(how==="win"&&W>0&&a<=W){ const win=ids.filter(id=>nets[id]>0), r=roundKeepTotal(Object.fromEntries(win.map(id=>[id,nets[id]*a/W]))); return Object.fromEntries(ids.map(id=>[id,r[id]||0])); }
  if(how==="win"&&W>0) return roundKeepTotal(Object.fromEntries(ids.map(id=>{const w=Math.max(nets[id],0); return [id,w+(a-W)/n];})));
  return roundKeepTotal(Object.fromEntries(ids.map(id=>[id,a/n])));
}
// 場代を引いたあとに、収支の順番が入れ替わるか。胴元は場代を受け取って上がるのが当たり前なので比べない
function venueFlips(t){
  const ids=Object.keys(t).filter(id=>t[id].fee>=0);
  return ids.some(a=>ids.some(b=>t[a].net>t[b].net&&t[a].yen<t[b].yen));
}
function sessionTotals(s){
  const t = {};
  s.members.forEach(id=>t[id]={point:0, games:0, ranks:[], spans:[], chips:Number((s.chips||{})[id]||0), extra:extraOf(s,id), fee:Number(s.rule.fee||0), net:0, yen:0});
  (s.games||[]).forEach(g=>{
    const r = scoreGame(g.scores, s.rule, g.order||s.members, g.tobiBy);
    // 点数の合計が合わない半荘（記録のあとに持ち点を変えたなど）は計算に入れない。画面は「合計ずれ」と出す
    if(!r.ok) return;
    Object.entries(r.res).forEach(([id,v])=>{ if(!t[id])return; t[id].point=round1(t[id].point+v.point); t[id].games++; t[id].ranks.push(v.rank); t[id].spans.push({best:v.best,worst:v.worst,n:s.rule.mode}); });
  });
  const net = roundKeepTotal(Object.fromEntries(Object.entries(t).map(([id,v])=>[id, v.point*s.rule.rate + v.chips*s.rule.chipRate + v.extra])));
  // 胴元がいれば、場代は胴元の外の人で分けて、胴元が全部受け取る
  const venue=s.venue||{}, host=venueHost(s), others=host?Object.fromEntries(Object.entries(net).filter(([id])=>id!==host)):net, vs=venueShares(others,venue.amount,venue.how);
  if(host) vs[host]=-Object.values(vs).reduce((a,b)=>a+b,0);
  Object.entries(t).forEach(([id,v])=>{ v.net=net[id]; v.fee+=vs[id]||0; v.yen=v.net-v.fee; });
  return t;
}

const STAT_LINE="この成績は、無料のアプリ「半荘ノート」で出しました https://hanchan-note.github.io/";
const APP_LINE="この精算は、無料のアプリ「半荘ノート」で出しました https://hanchan-note.github.io/";
// LINE などへ貼る精算の文。name は id から名前を返す関数
function settleText(s,name){
  const t=sessionTotals(s), [,m,d]=s.date.split("-").map(Number), p=v=>v.toLocaleString("ja-JP")+"P";
  const lines=[`${m}/${d} 半荘ノート`,...s.members.slice().sort((a,b)=>t[b].yen-t[a].yen).map(id=>`${name(id)} ${t[id].yen===0?"±0P":(t[id].yen>0?"+":"−")+p(Math.abs(t[id].yen))}`)];
  lines.push(...settlePay(s,t).map(x=>`${name(x.from)} → ${name(x.to)} ${p(x.yen)}`));
  const payer=venuePayer(s,t), unit=settleUnit(s);
  const host=venueHost(s);
  if(host) lines.push(`※場代${p(-t[host].fee+Number(s.rule.fee||0))}は胴元の${name(host)}が受け取るので、各自の場代の分を足して渡します`);
  else if(payer) lines.push(`※場代${p(venueTotal(s,t))}は${name(payer)}がまとめて店へ払うので、各自の場代の分を足して渡します`);
  else if(s.members.some(id=>t[id].fee)) lines.push("※場代は収支から引いてあり、やり取りには入れていません");
  if(unit>1) lines.push(`※やり取りは${unit}P単位で、端数は${name(roundHolder(s,t))}が受けます`);
  // 同じ卓の人がアドレスを開いても、記録は記録した人の端末にしかない。結果へのリンクと読まれないよう、アプリの紹介として書く
  lines.push("",APP_LINE);
  return lines.join("\n");
}

// 胴元：卓のメンバーの1人が場代を受け取る。いなければ空
function venueHost(s){
  const v=s.venue||{};
  return Number(v.amount||0)&&s.members.includes(v.host)?v.host:"";
}
// LINE などへ貼る、1人分の成績の文。四麻と三麻は着順の意味が違うので分けて出す
// conds は画面で選んでいる条件の言葉。free はフリーの半荘で、本人の分だけ渡す
function statText(sessions,id,name,{conds=[],free=[]}={}){
  const p=v=>v===0?"±0P":(v>0?"+":"−")+Math.abs(v).toLocaleString("ja-JP")+"P", pt=v=>(v>0?"+":v<0?"−":"±")+Math.abs(v).toFixed(1), pc=(v,g)=>`${(v*100).toFixed(0)}%（${Math.round(v*g)}回）`;
  const day=d=>d.split("-").map(Number).join("/"), mine=sessions.filter(s=>s.members.includes(id)), all=playerStats(mine,4)[id];
  // 回数と期間は、集計に入る半荘が1つでもある回だけで数える（年のふりかえりと同じ）
  const done=mine.filter(s=>{ const t=sessionTotals(s); return s.members.some(m=>t[m].games); });
  const games=all?all.games:0, dates=[...done.map(s=>s.date),...free.map(g=>g.date)].sort();
  const lines=[conds.length?`${name}の成績`:`${name}の通算成績`];
  if(!dates.length) return [...lines,"記録はまだありません","",STAT_LINE].join("\n");
  lines.push(dates[0]===dates[dates.length-1]?day(dates[0]):`${day(dates[0])}〜${day(dates[dates.length-1])}`);
  if(conds.length) lines.push(`条件：${conds.join("、")}`);
  if(games) lines.push("",`【セット】${done.length}回・${games}半荘`,`収支 ${p(all.yen)}`);
  if(games) [4,3].forEach(m=>{ const x=playerStats(mine.filter(s=>s.rule.mode===m),m)[id]; if(!x||!x.games) return;
    lines.push("",`■${m===3?"三麻":"四麻"} ${x.games}半荘`,`ポイント ${pt(x.point)}`,`平均着順 ${x.avgRank.toFixed(2)}`,`トップ率 ${pc(x.top,x.spans.length)}`,`2着率 ${pc(x.second,x.spans.length)}`,`3着率 ${pc(x.third,x.spans.length)}`);
    if(m===4) lines.push(`4着率 ${pc(1-x.lastAvoid,x.spans.length)}`); });
  if(free.length) lines.push("",`【フリー】${free.length}半荘`,`収支 ${p(freeSummary(free).total)}`);
  [4,3].forEach(m=>{ const g=free.filter(x=>x.rule.mode===m); if(!g.length) return; const f=freeSummary(g), r=k=>pc(g.filter(x=>x.rank===k).length/g.length,g.length);
    lines.push("",`■${m===3?"三麻":"四麻"} ${g.length}半荘`,`ポイント ${pt(f.point)}`,`平均着順 ${f.avgRank.toFixed(2)}`,`トップ率 ${r(1)}`,`2着率 ${r(2)}`,`3着率 ${r(3)}`);
    if(m===4) lines.push(`4着率 ${r(4)}`); });
  return [...lines,"",STAT_LINE].join("\n");
}

// 場代を店へまとめて払う人。選んでいなければ収支が一番の人、"each" は各自が払うので空を返す。胴元がいれば店へは払わないので空
function venuePayer(s,t=sessionTotals(s)){
  const v=s.venue||{};
  if(!Number(v.amount||0)||v.payer==="each"||venueHost(s)) return "";
  return s.members.includes(v.payer)?v.payer:s.members.reduce((a,b)=>t[b].yen>t[a].yen?b:a);
}
const settleUnit=s=>Number((s.venue||{}).unit??100);
// 店へ払う総額。上の表の場代の列の合計と同じ
const venueTotal=(s,t=sessionTotals(s))=>s.members.reduce((a,id)=>a+t[id].fee,0);
// 丸めの端数を受ける人。胴元か店へ払う人がいればその人、いなければ一番勝った人
const roundHolder=(s,t=sessionTotals(s))=>venueHost(s)||venuePayer(s,t)||s.members.reduce((a,b)=>t[b].net>t[a].net?b:a);
// 一人ずつの受け渡しの合計を unit 単位に四捨五入する。全員の合計が変わらないように、端数は holder が受ける
function roundBal(bal,unit,holder){
  if(unit<=1) return bal;
  const out={}, ids=Object.keys(bal), total=ids.reduce((a,id)=>a+bal[id],0);
  ids.filter(id=>id!==holder).forEach(id=>{out[id]=Math.sign(bal[id])*Math.round(Math.abs(bal[id])/unit)*unit;});
  out[holder]=total-Object.values(out).reduce((a,b)=>a+b,0);
  return out;
}
// セットのやり取り。店へ払う人がいれば場代の分も人の間で集める。収支の表は丸めず、渡す額だけ人ごとの合計で丸める
function settlePay(s,t=sessionTotals(s)){
  // 胴元がいれば、場代も人の間で渡すので収支そのまま
  const payer=venuePayer(s,t), host=venueHost(s), bal={};
  // 胴元のときは、ルールのゲーム代（各自が店へ払う）を除いた場代の分だけ足す
  s.members.forEach(id=>{bal[id]=payer?t[id].yen:host?t[id].net-(t[id].fee-Number(s.rule.fee||0)):t[id].net;});
  if(payer) bal[payer]+=venueTotal(s,t);
  return settle(roundBal(bal,settleUnit(s),roundHolder(s,t)));
}
// 精算：払う回数が少なくなるように、一番負けた人から一番勝った人へ順に払う
function settle(yenById){
  const pos = Object.entries(yenById).filter(([,v])=>v>0).map(([id,v])=>({id,v})).sort((a,b)=>b.v-a.v);
  const neg = Object.entries(yenById).filter(([,v])=>v<0).map(([id,v])=>({id,v:-v})).sort((a,b)=>b.v-a.v);
  const out=[]; let i=0,j=0;
  while(i<neg.length && j<pos.length){
    const x=Math.min(neg[i].v,pos[j].v);
    if(x>0) out.push({from:neg[i].id,to:pos[j].id,yen:x});
    neg[i].v-=x; pos[j].v-=x;
    if(neg[i].v===0)i++; if(pos[j].v===0)j++;
  }
  return out;
}

// 絞り込み：期間・四麻/三麻・レート・場所/タグ・面子・手で選んだセッション
// 組み合わせの集計は拡張機能。無料で使える絞りは期間、四麻と三麻、セットとフリー
const basicFilter=f=>({...f,rates:[],tags:[],members:[],pick:[]});
function filterSessions(sessions, f){
  return sessions.filter(s=>{
    if(f.from && s.date < f.from) return false;
    if(f.to && s.date > f.to) return false;
    if(f.mode && String(s.rule.mode)!==String(f.mode)) return false;
    if(f.rates && f.rates.length && !f.rates.includes(Number(s.rule.rate))) return false;
    if(f.tags && f.tags.length && !f.tags.some(t=>(s.tags||[]).includes(t))) return false;
    if(f.members && f.members.length && !f.members.every(id=>s.members.includes(id))) return false;
    if(f.pick && f.pick.length && !f.pick.includes(s.id)) return false;
    return true;
  });
}

// 着順ごとの回数。同着は分け合う
function rankDist(spans,n){ return Array.from({length:n},(_,k)=>spans.reduce((a,r)=>a+(k+1>=r.best&&k+1<=r.worst?1/(r.worst-r.best+1):0),0)); }
// 4人で回す三麻。その半荘に点数がない人が抜けた人
const outOf=(s,g)=>s.members.find(id=>!(id in g.scores))||null;
// 次に抜ける人。前の半荘で抜けた人の次の人で、違うときは画面で選び直す
function nextOut(s){
  if(s.members.length<=s.rule.mode) return null;
  const g=s.games[s.games.length-1]; if(!g) return s.members[s.members.length-1];
  return s.members[(s.members.indexOf(outOf(s,g))+1)%s.members.length];
}
// 人ごとの成績。同着はトップ・連対・ラスをその順位に含め、着順の割合は分け合う
function playerStats(sessions, n){
  const st={};
  sessions.slice().sort((a,b)=>a.date.localeCompare(b.date)).forEach(s=>{
    const t=sessionTotals(s);
    Object.entries(t).forEach(([id,v])=>{
      const p = st[id] || (st[id]={games:0,point:0,yen:0,chips:0,ranks:[],spans:[],hist:[]});
      p.games+=v.games; p.point=round1(p.point+v.point); p.yen+=v.yen; p.chips+=v.chips; p.ranks.push(...v.ranks); p.spans.push(...v.spans);
      p.hist.push({date:s.date, yen:p.yen});
    });
  });
  Object.values(st).forEach(p=>{
    // 1半荘も打っていない人（4人で回す三麻で抜けた人など）は割合を出さない
    const g=p.spans.length;
    p.avgRank = p.ranks.length? p.ranks.reduce((a,b)=>a+b,0)/p.ranks.length : null;
    p.top = g ? p.spans.filter(r=>r.best===1).length/g : null;
    // 2着率・3着率も、同着ならその順位に含める（2026-12-13 本人「2着3着率も作って欲しい」）
    p.second = g ? p.spans.filter(r=>r.best<=2&&r.worst>=2).length/g : null;
    p.third = g ? p.spans.filter(r=>r.best<=3&&r.worst>=3).length/g : null;
    p.rentai = g ? p.spans.filter(r=>r.best<=2).length/g : null;
    p.lastAvoid = g ? 1 - p.spans.filter(r=>r.worst===r.n).length/g : null;
    p.dist = rankDist(p.spans,n);
  });
  return st;
}

function toCSV(rows){ return rows.map(r=>r.map(c=>{const s=String(c??""); return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;}).join(",")).join("\r\n"); }

/* ===== 解放コード：HN2＋中身7バイトと署名64バイト。秘密鍵は手元の tools/ にだけあり、ここには確かめる鍵しかない
   中身は 版1・期限2（2026-01-01 からの日数、0 は期限なし）・番号4。作り方は tools/make_codes.js ===== */
const CODE_PUB="BDNb6MxF1tA4n_4-hTgDnN9Kc53jmGOvr4i11bdMsnvCaf9Y9rpzhRy3LRYV4B7-v8Qrjn5wSx7JMHUa35vFFd4", CODE_EPOCH=Date.UTC(2026,0,1);
const b64u=s=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
// 流出したコードの番号（16進8桁）。ここにあるコードは新しく入れられない。すでに解放した端末はそのまま使える
// 番号は node tools/stop_code.js で調べる。止めたら新しいコードを作り、PDF を差し替える
const STOPPED_CODES=[];
async function verifyCode(code,pub=CODE_PUB,now=Date.now(),stopped=STOPPED_CODES){
  const m=/^HN2([A-Za-z0-9_-]{95})$/.exec(String(code||"").replace(/\s/g,""));
  if(!m) return {ok:false};
  try{
    const b=b64u(m[1]), body=b.slice(0,7), key=await crypto.subtle.importKey("raw",b64u(pub),{name:"ECDSA",namedCurve:"P-256"},false,["verify"]);
    if(body[0]!==2 || !await crypto.subtle.verify({name:"ECDSA",hash:"SHA-256"},key,b.slice(7),body)) return {ok:false};
    const days=body[1]*256+body[2], until=days?CODE_EPOCH+days*864e5:0;
    if(stopped.includes(codeNumber(body))) return {ok:false,stopped:true};
    return until&&now>=until?{ok:false,expired:true,until}:{ok:true,until};
  }catch(e){ return {ok:false}; }
}
const codeNumber=body=>[...body.slice(3,7)].map(x=>x.toString(16).padStart(2,"0")).join("");
// 解放の状態。期限つきのコードは期限が過ぎると閉じる。記録はそのまま残る
const isUnlocked=(s,now=Date.now())=>!!(s&&s.unlocked)&&(!s.unlockUntil||now<s.unlockUntil);
function fnv1a(s){ let h=0x811c9dc5; for(let i=0;i<s.length;i++){ h^=s.charCodeAt(i); h=Math.imul(h,0x01000193)>>>0; } return h; }

// バックアップの形を確かめる。読み込みで今の記録を壊さないように
function isBackup(d){ return !!d && Array.isArray(d.players) && Array.isArray(d.sessions) && d.sessions.every(s=>s && Array.isArray(s.members) && s.rule && Array.isArray(s.games)); }

function gameCount(d){ return (d.sessions||[]).reduce((a,s)=>a+(s.games||[]).length,0)+((d.free&&d.free.games)||[]).length; }

// 端末の中の自動の控え。新しい順に10個まで、1時間に1個まで。見本や空の記録は取らない
const SNAP_GAP=3600e3, SNAP_KEEP=10;
function nextSnaps(snaps,d,now,force){
  if(d.sample || !gameCount(d)) return snaps;
  const text=JSON.stringify(d), last=snaps[0];
  if(last && (last.text===text || (!force && now-last.at<SNAP_GAP))) return snaps;
  return [{at:now,text},...snaps].slice(0,SNAP_KEEP);
}
// ファイルに保存していない半荘の数
function unsavedGames(d){ return Math.max(0,gameCount(d)-Number(d.settings.backupGames||0)); }
// 保存の声をかけるか：設定の半荘数（既定10、0はかけない）だけ増えたとき。「あとで」を押すとそこから数え直す
const NUDGE_DEFAULT=10;
function backupDue(d){
  const every=d.settings.nudgeEvery??NUDGE_DEFAULT;
  if(d.sample || !every) return false;
  return gameCount(d)-Math.max(Number(d.settings.backupGames||0),Number(d.settings.nudgeSkip||0)) >= every;
}


// 年間ふりかえり。今ある集計を並べるだけで、収支・ポイントの計算は sessionTotals・playerStats・freeSummary のまま
// 一番大きいものを1つ返す。同じ値が2つ以上あれば、どれとも言えないので null
function topOne(xs,key){ if(!xs.length) return null; const hi=Math.max(...xs.map(x=>x[key])), at=xs.filter(x=>x[key]===hi); return at.length===1?at[0]:null; }
// その年に、計算に入る半荘があるセッションだけ。始めただけの回や、点数の合計がずれた半荘しか無い回は入れない
const yearOf=x=>x.date.slice(0,4), byDate=(a,b)=>a.date.localeCompare(b.date);
// セットの日付は始めた日なので、12/31 に始めて 1/1 に終わった回は、まるごと始めた年に入る
function reviewSets(sessions,year){ return sessions.filter(s=>yearOf(s)===String(year)).sort(byDate).map(s=>{ const t=sessionTotals(s); return {s,t,games:Object.values(t).reduce((a,v)=>a+v.spans.length,0)/s.rule.mode}; }).filter(x=>x.games); }
function reviewYears(sessions,free=[]){
  const ys=new Set(free.map(yearOf));
  sessions.forEach(s=>{ const y=yearOf(s); if(!ys.has(y)&&Object.values(sessionTotals(s)).some(v=>v.games)) ys.add(y); });
  return [...ys].sort().reverse();
}
// 最初に開く年。1月のうちは、終わったばかりの去年を先に見せる
function reviewStart(years,today){ const y=Number(today.slice(0,4)), jan=today.slice(5,7)==="01"; return [jan?y-1:y,y].map(String).find(v=>years.includes(v))||years[0]||null; }
// 条件に合う半荘が続いた最長。同じ長さなら先のほう
function longest(spans,ok){ let run=0,from="",hi=null; spans.forEach(x=>{ if(!ok(x)){ run=0; return; } if(!run) from=x.date; run++; if(!hi||run>hi.n) hi={n:run,from,to:x.date}; }); return hi; }
const isTop=x=>x.best===1, noLast=x=>x.worst<x.n;
function yearReview(sessions,id,year,{free=[],sets=reviewSets(sessions,year)}={}){
  // 4人で回す三麻などで1半荘も打たなかった回も、場代とチップがあるので入れる。収支の合計を今の集計とそろえるため
  const per=sets.map(x=>({s:x.s,t:x.t[id]})).filter(x=>x.t), fr=free.filter(g=>yearOf(g)===String(year));
  const r={year:String(year),sessions:per.length,games:0,yen:0,plusSessions:0,best:null,worst:null,topStreak:null,noLastStreak:null,mate:null,modes:[],months:[],bestMonth:null,free:null,first:null,last:null};
  const dates=[...per.map(x=>x.s.date),...fr.map(g=>g.date)].sort();
  if(dates.length){ r.first=dates[0]; r.last=dates[dates.length-1]; }
  if(fr.length) r.free={...freeSummary(fr),modes:[4,3].map(m=>({mode:m,...freeSummary(fr.filter(g=>g.rule.mode===m))})).filter(x=>x.games)};
  if(!per.length) return r;
  r.games=per.reduce((a,x)=>a+x.t.games,0); r.yen=per.reduce((a,x)=>a+x.t.yen,0); r.plusSessions=per.filter(x=>x.t.yen>0).length;
  // 同じ収支なら先の回を出す
  per.forEach(x=>{ if(!r.best||x.t.yen>r.best.yen) r.best={date:x.s.date,yen:x.t.yen}; if(!r.worst||x.t.yen<r.worst.yen) r.worst={date:x.s.date,yen:x.t.yen}; });
  // 同着のトップもトップに数える（playerStats のトップ率と同じ）。ラスは、その人の最低の順位が最下位のとき
  const spans=per.flatMap(x=>x.t.spans.map(sp=>({...sp,date:x.s.date})));
  r.topStreak=longest(spans,isTop); r.noLastStreak=longest(spans,noLast);
  // 一番多く同卓した人。ゲストは数えない。同じ回数の人が2人以上なら出さない（いつも同じ面子の会では全員が並ぶため）
  const mates={};
  per.forEach(x=>x.s.members.forEach(o=>{ if(o!==id&&!GUESTS.includes(o)) mates[o]=(mates[o]||0)+1; }));
  r.mate=topOne(Object.entries(mates).map(([o,n])=>({id:o,n})),"n");
  r.modes=[4,3].map(m=>{ const xs=per.filter(x=>x.s.rule.mode===m), ranks=xs.flatMap(x=>x.t.ranks), tops=xs.flatMap(x=>x.t.spans).filter(isTop).length;
    return ranks.length?{mode:m,games:ranks.length,avgRank:ranks.reduce((a,b)=>a+b,0)/ranks.length,top:tops/ranks.length,tops}:null; }).filter(Boolean);
  const mo={}; per.forEach(x=>{ const k=Number(x.s.date.slice(5,7)); mo[k]=(mo[k]||0)+x.t.yen; });
  r.months=Object.keys(mo).map(Number).sort((a,b)=>a-b).map(m=>({month:m,yen:mo[m]}));
  if(r.months.length>1) r.bestMonth=topOne(r.months,"yen");
  return r;
}
// メンバー全員の1年。収支の順に並べる。best は、1人に決まった記録だけ
function yearGroup(sessions,year){
  const sets=reviewSets(sessions,year), cnt={};
  sets.forEach(x=>{ const k=Number(x.s.date.slice(5,7)); cnt[k]=(cnt[k]||0)+1; });
  const ids=[...new Set(sets.flatMap(x=>x.s.members))];
  const rows=ids.map(id=>{ const r=yearReview(sessions,id,year,{sets});
    return {id,yen:r.yen,games:r.games,sessions:r.sessions,tops:r.modes.reduce((a,m)=>a+m.tops,0),day:r.best.yen,dayAt:r.best.date,run:r.topStreak?r.topStreak.n:0,safe:r.noLastStreak?r.noLastStreak.n:0}; }).sort((a,b)=>b.yen-a.yen);
  // ゲストは毎回別の人かもしれないので、ゲストが一番の記録は出さない
  const top=(key,min)=>{ const x=topOne(rows,key); return x&&x[key]>=min&&!GUESTS.includes(x.id)?x:null; };
  return {year:String(year),sessions:sets.length,games:sets.reduce((a,x)=>a+x.games,0),first:sets.length?sets[0].s.date:null,last:sets.length?sets[sets.length-1].s.date:null,
    busyMonth:Object.keys(cnt).length>1?topOne(Object.entries(cnt).map(([m,n])=>({month:Number(m),n})),"n"):null,rows,
    best:{tops:top("tops",1),day:top("day",1),run:top("run",3),safe:top("safe",3)}};
}
const REVIEW_LINE="このふりかえりは、無料のアプリ「半荘ノート」で出しました https://hanchan-note.github.io/";
const signP=v=>v===0?"±0P":(v>0?"+":"−")+Math.abs(v).toLocaleString("ja-JP")+"P";
const mdOf=d=>d.slice(5).split("-").map(Number).join("/");
const spanOf=(a,b)=>a===b?mdOf(a):`${mdOf(a)}〜${mdOf(b)}`;
// 1人分の記録。画面と文で同じ物を使う。よかった回・月は、プラスのときだけ出す。money が false なら収支にかかわる記録を出さない
function reviewBest(r,name,money=true){
  const L=[], run=x=>`最長${x.n}半荘（${spanOf(x.from,x.to)}）`;
  if(money&&r.sessions>1&&r.best.yen>0) L.push(["収支が一番よかった回",`${mdOf(r.best.date)} ${signP(r.best.yen)}`]);
  if(money&&r.bestMonth&&r.bestMonth.yen>0) L.push(["収支が一番よかった月",`${r.bestMonth.month}月 ${signP(r.bestMonth.yen)}`]);
  if(r.topStreak&&r.topStreak.n>2) L.push(["連続トップ",run(r.topStreak)]);
  if(r.noLastStreak&&r.noLastStreak.n>2) L.push(["連続ラス回避",run(r.noLastStreak)]);
  if(r.mate) L.push(["一番多く一緒に打った人",`${name(r.mate.id)}（${r.mate.n}回）`]);
  return L;
}
const modeLine=(m,tops)=>`${m.mode===3?"三麻":"四麻"} ${m.games}半荘${tops?`・トップ${tops}回`:""}・平均着順${m.avgRank.toFixed(2)}`;
// LINE などへ貼る、1人分の1年の文。収支は、頼まれたときだけ最後に入れる
function yearText(r,name,{names=()=>"",money=false}={}){
  const L=[`${name}の${r.year}年`];
  if(!r.first) return [...L,"この年の記録はありません","",REVIEW_LINE].join("\n");
  L.push(spanOf(r.first,r.last));
  if(r.sessions){
    L.push("",`セット ${r.sessions}回・${r.games}半荘`,...r.modes.map(m=>modeLine(m,m.tops)));
    const b=reviewBest(r,names,money); if(b.length) L.push("",`【${r.year}年の記録】`,...b.map(([k,v])=>`${k} ${v}`));
  }
  if(r.free) L.push("",`フリー ${r.free.games}半荘`,...r.free.modes.map(m=>modeLine(m)));
  if(money){ const y=[...(r.sessions?[`セット ${signP(r.yen)}`]:[]),...(r.free?[`フリー ${signP(r.free.total)}`]:[])]; L.push("","【収支】",...y); }
  return [...L,"",REVIEW_LINE].join("\n");
}
// 全員の中で一番の記録。画面と文で同じ物を使う
function groupBest(g,name,money=true){
  const b=g.best, L=[];
  if(money&&b.tops) L.push(["トップの回数",`${name(b.tops.id)} ${b.tops.tops}回`]);
  if(money&&b.day) L.push(["収支が一番よかった回",`${name(b.day.id)} ${signP(b.day.day)}（${mdOf(b.day.dayAt)}）`]);
  if(b.run) L.push(["連続トップ",`${name(b.run.id)} ${b.run.run}半荘`]);
  if(b.safe) L.push(["連続ラス回避",`${name(b.safe.id)} ${b.safe.safe}半荘`]);
  return L;
}
// LINE などへ貼る、メンバー全員の1年の文。収支を入れないときは、代わりにトップの回数を並べる
function yearGroupText(g,name,{money=false}={}){
  const L=[`みんなの${g.year}年`];
  if(!g.rows.length) return [...L,"この年の記録はありません","",REVIEW_LINE].join("\n");
  L.push(spanOf(g.first,g.last),"",`セット ${g.sessions}回・${g.games}半荘`);
  if(g.busyMonth) L.push(`一番多く集まった月 ${g.busyMonth.month}月（${g.busyMonth.n}回）`);
  if(!money) L.push("","【トップの回数】",...g.rows.filter(x=>x.games).sort((a,b)=>b.tops-a.tops).map(x=>`${name(x.id)} ${x.tops}回（${x.games}半荘）`));
  const b=groupBest(g,name,money); if(b.length) L.push("",`【${g.year}年の一番】`,...b.map(([k,v])=>`${k} ${v}`));
  if(money) L.push("","【収支】",...g.rows.map(x=>`${name(x.id)} ${signP(x.yen)}`));
  return [...L,"",REVIEW_LINE].join("\n");
}
if(typeof module!=="undefined") module.exports={mergeUnlock,canExtend,reviewYears,reviewStart,yearReview,yearGroup,reviewBest,groupBest,yearText,yearGroupText,REVIEW_LINE,signP,codeNumber,APP_LINE,STAT_LINE,statText,STOPPED_CODES,settlePay,venuePayer,venueHost,settleUnit,venueTotal,roundHolder,basicFilter,mergeBackup,syncGameChips,startGameChips,stopGameChips,settleText,rankDist,outOf,nextOut,TRIAL_DAYS,canTrial,startTrial,swapPlayer,mergePlayer,parseUma,umaHelp,hasSample,clearSample,parseSigned,parseScore,scoreText,freeResult,scoreGame,roundKeepTotal,extraGap,chipGap,sessionTotals,settle,filterSessions,playerStats,toCSV,RULE_PRESETS,verifyCode,isUnlocked,CODE_EPOCH,isBackup,gameCount,nextSnaps,unsavedGames,backupDue,ruleNote,tieGroups,venueShares,venueFlips,impossibleScore,scoreUnit,roundScore,playersByRecent,FREE_PLAYERS,canAddPlayer,GUESTS,ensureGuest,freeSummary,freeDays,filterFree,chipFor,quickTable,backupSummary,logEntries,logTotals,dayMap,monthGrid,shiftMonth};
