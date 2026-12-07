// Shared deterministic Flipline engine used by the browser and Edge Function.
(() => {
const TAU = Math.PI * 2, SIM_DT = 1 / 120;
const RNG=seed=>{let a=seed>>>0;return()=>{a|=0;a=(a+0x6D2B79F5)|0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};};
const DIFFS={chill:{scale:.8,label:'CHILL'},standard:{scale:1,label:'STANDARD'},intense:{scale:1.18,label:'INTENSE'}};
const STAGES=[null,
  {name:'INTRODUCTION',hue:'#2ee6ff',laps:0,sub:'LEARN THE FLIP'},
  {name:'MOVEMENT',hue:'#3dff9e',laps:4,sub:'THE TRACK WAKES UP'},
  {name:'PRECISION',hue:'#ffb62e',laps:8,sub:'THE WALLS MULTIPLY'},
  {name:'CHAOS',hue:'#ff8a2a',laps:13,sub:'EVERYTHING AT ONCE'},
  {name:'MASTERY',hue:'#ff3da6',laps:19,sub:'NO ONE SURVIVES HERE'}];
const stageFor=l=>l>=19?5:l>=13?4:l>=8?3:l>=4?2:1;
const tierFor=c=>c>=26?10:c>=20?8:c>=16?6:c>=12?5:c>=9?4:c>=6?3:c>=3?2:1;
const TIERS=[0,3,6,9,12,16,20,26];
const SHIP_A=.045, HIT_N=.37;
function createGame(seed,diffKey,mode){
  const g={
    seed:seed>>>0,diff:diffKey,mode,dscale:DIFFS[diffKey].scale,
    rw:null,rf:null,
    steps:0,patterns:0,t:0,th:-Math.PI/2,lane:1,lanePos:1,sinceSwitch:9,w:0,
    laps:0,stage:1,genC:-Math.PI/2+1.15,lastForceAng:-99,lastSafe:1,
    ents:[],events:[],phase:'run',eventsLost:0,
    combo:0,mult:1,bestCombo:0,greenCombo:0,bestGreenCombo:0,greenBonusScore:0,nextGreenReward:8,extraLives:0,lives:1,
    chain:0,orbs:0,misses:0,perfects:0,gates:0,switches:0,caches:0,
    banked:0,pending:0,riskStack:0,totalCont:0,
    shield:false,surgeT:0,slowT:0,invulnT:0,
    flawless:true,lapOrbs:0,cpCount:0,nextCache:0
  };
  g.rw=RNG(g.seed);g.rf=RNG((g.seed^0x9e3779b9)>>>0);
  g.w=gSpeed(g);
  g.nextCache=g.genC+TAU*(1.7+g.rw()*1.3);
  return g;
}
const gRisk=g=>1+g.riskStack*.5;
function gSpeed(g){return Math.min(2.75,.84+g.laps*.048+(g.stage-1)*.04+g.totalCont*.05)*g.dscale;}
function ev(g,type,data){g.events.push(Object.assign({type,ang:g.th,lane:g.lanePos},data||{}));}
function addScore(g,base,kind){
  const amt=Math.round(base*g.mult*gRisk(g)*(g.surgeT>0?2:1));
  g.pending+=amt;ev(g,kind,{amt});return amt;
}
function gInput(g,a){
  if(a==='switch'){
    if(g.phase!=='run')return false;
    g.lane=1-g.lane;g.sinceSwitch=0;g.switches++;
    if(g.greenCombo>0){ev(g,'bonusLost',{combo:g.greenCombo});g.greenCombo=0;}
    ev(g,'switch');return true;
  }
  if(a==='bank'){
    if(g.phase!=='checkpoint')return false;
    const amt=g.pending,stack=g.riskStack;
    g.banked+=amt;g.pending=0;g.riskStack=0;g.phase='run';
    ev(g,'bank',{amt,total:g.banked,stack});return true;
  }
  if(a==='cont'){
    if(g.phase!=='checkpoint')return false;
    g.riskStack=Math.min(8,g.riskStack+1);g.totalCont++;g.phase='run';
    ev(g,'cont',{risk:gRisk(g)});return true;
  }
  return false;
}
/* ---- pattern generation (deterministic by track position) ---- */
function genPattern(g){
  g.patterns++;
  let c=g.genC;const r=g.rw;
  const cLap=Math.max(0,Math.floor((c+Math.PI/2)/TAU));
  const st=stageFor(cLap);
  const wRef=Math.min(2.75,.84+cLap*.048+(st-1)*.04)*g.dscale;
  const u=()=>wRef*.44, gap=()=>wRef*.36+.08;
  const force=(ang,safe)=>{
    if(ang-g.lastForceAng<gap()&&safe!==g.lastSafe)ang=g.lastForceAng+gap();
    g.lastForceAng=ang;g.lastSafe=safe;return ang;
  };
  const orb=(a,l)=>g.ents.push({k:'orb',ang:a,lane:l,angOff:0,taken:false,passed:false,dead:false});
  const bar=(a,l,span,kind,opts)=>{
    a=force(a,1-l);
    g.ents.push(Object.assign({k:'bar',ang:a,lane:l,lanePos:l,span,kind,angOff:0,sr:9,passed:false,dead:false,active:true},opts||{}));
    return a;
  };
  const gate=(a,open)=>{
    a=force(a,open);
    g.ents.push({k:'gate',ang:a,open,lanePos:1-open,span:.15,angOff:0,sr:9,scored:false,passed:false,dead:false});
    return a;
  };
  if(c>=g.nextCache){
    const l=r()<.5?0:1;
    g.ents.push({k:'cache',ang:c+u()*.5,lane:l,angOff:0,taken:false,passed:false,dead:false});
    g.genC=c+u()*1.5;g.nextCache=g.genC+TAU*(2+r()*2.5);return;
  }
  const P={
    orbs(){const l=r()<.5?0:1,n=4+Math.floor(r()*3);for(let i=0;i<n;i++)orb(c+i*.24,l);c+=n*.24+u()*.9;},
    single(){const l=r()<.5?0:1;const a=bar(c+u()*.4,l,.17,'static');orb(a-.26,1-l);orb(a+.26,1-l);c=a+.17+u()*1.3;},
    alt(){const l=r()<.5?0:1;const a=bar(c+u()*.3,l,.16,'static');const b=bar(a+Math.max(gap()*2.1,u()*1.9),1-l,.16,'static');orb(a+.3,1-l);c=b+.16+u()*1.2;},
    mover(){const ph=r()*TAU;const safe=Math.sin(ph+c*2)<0?1:0;
      const a=bar(c+u()*.5,safe,.16,'mover',{freq:TAU/2.6,ph});orb(a-.45,safe);c=a+.16+u()*1.5;},
    gate(){const open=r()<.5?0:1;const a=gate(c+u()*.4,open);orb(a-.3,open);c=a+.15+u()*1.4;},
    zig(){const l=r()<.5?0:1,n=5,step=Math.max(.34,gap()*1.1);for(let i=0;i<n;i++)orb(c+i*step,i%2?1-l:l);c+=n*step+u();},
    triple(){const l=r()<.5?0:1,Gp=Math.max(gap()*1.35,u()*1.05);
      const a=bar(c+u()*.3,l,.15,'static'),b=bar(a+Gp,1-l,.15,'static'),d=bar(b+Gp,l,.15,'static');
      orb(a+Gp*.5,1-l);orb(b+Gp*.5,l);c=d+.15+u()*1.3;},
    gate2(){const o=r()<.5?0:1;const a=gate(c+u()*.4,o);const b=gate(a+Math.max(gap()*2,u()*1.7),1-o);orb(a+.32,o);c=b+.15+u()*1.4;},
    wall(){const l=r()<.5?0:1;const a=bar(c+u()*.4,l,.55,'static');orb(a-.15,1-l);orb(a+.1,1-l);orb(a+.35,1-l);c=a+.55+u()*1.2;},
    drift(){const l=r()<.5?0:1;const a=bar(c+u()*.6,l,.16,'drift',{amp:.2,freq:TAU/2.8,ph:r()*TAU});orb(a-.4,1-l);c=a+.36+u()*1.5;},
    pulse(){const l=r()<.5?0:1;const a=bar(c+u()*.5,l,.18,'pulse',{period:1.9,duty:.55,ph:r()*1.9});orb(a,1-l);c=a+.18+u()*1.4;},
    gaunt(){P.mover();g.genC=c;P.gate();c=g.genC;},
    spiral(){const l=r()<.5?0:1,n=8,step=Math.max(.3,gap()*1.05);for(let i=0;i<n;i++)orb(c+i*step,i%2?1-l:l);c+=n*step+u();},
    storm(){P.drift();g.genC=c;P.triple();c=g.genC;}
  };
  const pools=[
    null,
    [['orbs',3],['single',4],['alt',2]],
    [['orbs',2],['single',2],['alt',2],['mover',3],['gate',3],['zig',2]],
    [['single',1],['alt',1],['mover',2],['gate',2],['zig',1],['triple',3],['gate2',3],['wall',2]],
    [['mover',2],['gate',1],['triple',2],['gate2',2],['wall',1],['drift',3],['pulse',3],['gaunt',2],['zig',1]],
    [['triple',2],['gate2',2],['drift',2],['pulse',2],['gaunt',2],['spiral',3],['storm',3],['wall',1]]
  ];
  const pool=pools[st];let tot=0;for(const p of pool)tot+=p[1];
  let pick=r()*tot,fn='single';
  for(const p of pool){pick-=p[1];if(pick<=0){fn=p[0];break;}}
  P[fn]();
  c+=u()*(.5+r()*.6);
  if(r()<.35){const l=r()<.5?0:1;orb(c,l);orb(c+.24,l);c+=.24+u()*.4;}
  const wallInterval=Math.max(2,7-st);
  if(st>1&&g.patterns%wallInterval===0){
    const l=r()<.5?0:1,a=bar(c+u()*.4,l,st>=4?.2:.16,'static');
    orb(a-.22,1-l);c=a+.16+u()*.55;
  }
  g.genC=c;
}
/* ---- crash / collect ---- */
function gCrash(g,e){
  if(g.phase!=='run')return;
  if(g.invulnT>0){e.dead=true;return;}
  if(g.shield){g.shield=false;g.invulnT=1.2;e.dead=true;ev(g,'shield');return;}
  if(g.lives>1){
    g.lives--;g.combo=0;g.mult=1;g.greenCombo=0;g.invulnT=1.6;e.dead=true;ev(g,'life',{lives:g.lives});return;
  }
  g.lives=0;
  g.eventsLost=g.pending;
  g.phase='over';ev(g,'crash',{lost:g.pending});
}
function collectCache(g,e){
  e.taken=true;g.caches++;
  const r=g.rf();
  if(r<.3){g.surgeT=8;ev(g,'cache',{kind:'surge'});}
  else if(r<.6){g.shield=true;ev(g,'cache',{kind:'shield'});}
  else if(r<.85){const amt=addScore(g,1000+Math.floor(g.rf()*2001),'jackpot');ev(g,'cache',{kind:'jackpot',amt});}
  else{g.slowT=3.5;ev(g,'cache',{kind:'slow'});}
}
/* ---- step ---- */
function gStep(g){
  if(g.phase!=='run')return;
  const dt=SIM_DT;
  g.steps++;g.t+=dt;
  g.sinceSwitch+=dt;
  g.surgeT=Math.max(0,g.surgeT-dt);g.slowT=Math.max(0,g.slowT-dt);g.invulnT=Math.max(0,g.invulnT-dt);
  g.w=gSpeed(g);
  const prevTh=g.th;
  g.th+=g.w*dt;
  g.lanePos+=(g.lane-g.lanePos)*Math.min(1,dt*16);
  const lapNow=Math.floor((g.th+Math.PI/2)/TAU);
  if(lapNow>g.laps){
    g.laps=lapNow;
    if(g.flawless&&g.lapOrbs>=3)addScore(g,1000,'flawless');
    g.flawless=true;g.lapOrbs=0;
    ev(g,'lap',{n:g.laps});
    if(g.laps%2===0){g.phase='checkpoint';g.cpCount++;ev(g,'checkpoint',{n:g.cpCount});}
  }
  const st=stageFor(g.laps);
  if(st!==g.stage){g.stage=st;ev(g,'stage',{n:st});}
  while(g.genC<g.th+TAU*1.35)genPattern(g);
  for(const e of g.ents){
    if(e.dead)continue;
    if(e.kind==='mover')e.lanePos=.5+.5*Math.sin(g.t*e.freq+e.ph);
    e.angOff=e.kind==='drift'?Math.sin(g.t*e.freq+e.ph)*e.amp:0;
    if(e.kind==='pulse')e.active=((g.t+e.ph)%e.period)<e.period*e.duty;
    const ea=e.ang+e.angOff;
    if(e.k==='orb'||e.k==='cache'){
      const aw=e.k==='cache'?.1:.07,rw2=e.k==='cache'?.5:.42;
      if(!e.taken&&Math.abs(g.th-ea)<aw&&Math.abs(g.lanePos-e.lane)<rw2){
        if(e.k==='orb'){
          e.taken=true;g.combo++;g.bestCombo=Math.max(g.bestCombo,g.combo);
          g.greenCombo++;g.bestGreenCombo=Math.max(g.bestGreenCombo,g.greenCombo);g.orbs++;g.lapOrbs++;
          const nm=tierFor(g.combo);
          if(nm>g.mult){g.mult=nm;ev(g,'tier',{mult:nm});}
          addScore(g,100,'orb');
          g.greenBonusScore+=addScore(g,25*Math.min(g.greenCombo,20),'greenBonus');
          if(g.greenCombo>=g.nextGreenReward){
            if(g.lives<3){g.lives++;g.extraLives++;ev(g,'lifeGain',{lives:g.lives,streak:g.greenCombo});}
            else if(!g.shield){g.shield=true;ev(g,'bonusReward',{reward:'SHIELD',streak:g.greenCombo});}
            else{g.surgeT=Math.max(g.surgeT,8);ev(g,'bonusReward',{reward:'×2 SURGE',streak:g.greenCombo});}
            g.nextGreenReward+=8;
          }
        }else collectCache(g,e);
      }else if(!e.taken&&!e.passed&&g.th>ea+.12){
        e.passed=true;
        if(e.k==='orb'){
          if(g.combo>=3)ev(g,'comboLost');
          if(g.greenCombo>0)ev(g,'bonusLost',{combo:g.greenCombo});
          g.combo=0;g.mult=1;g.greenCombo=0;g.chain=0;g.flawless=false;g.misses++;
        }else ev(g,'cacheMiss');
      }
      continue;
    }
    if(e.k==='gate'){
      const half=e.span/2+SHIP_A;
      if(Math.abs(g.th-ea)<half){
        if(Math.abs(g.lanePos-(1-e.open))<HIT_N){gCrash(g,e);if(g.phase!=='run')return;}
        else e.sr=Math.min(e.sr,g.sinceSwitch);
      }
      if(!e.scored&&prevTh<ea&&g.th>=ea&&Math.abs(g.lanePos-e.open)<.45){
        e.scored=true;g.gates++;
        if(g.sinceSwitch<=.32){g.perfects++;addScore(g,500,'perfect');}
        else addScore(g,150,'gate');
      }
      if(!e.passed&&g.th>ea+half+.02){
        e.passed=true;g.chain++;
        if(g.chain%8===0)addScore(g,400,'chain');
      }
      continue;
    }
    const half=e.span/2+SHIP_A,dAng=Math.abs(g.th-ea);
    const active=e.kind==='pulse'?e.active:true;
    if(dAng<half){
      if(active&&Math.abs(g.lanePos-e.lanePos)<HIT_N){gCrash(g,e);if(g.phase!=='run')return;}
      e.sr=Math.min(e.sr,g.sinceSwitch);
    }
    if(!e.passed&&g.th>ea+half+.02){
      e.passed=true;
      if(!e.dead){
        g.chain++;
        if(g.chain%8===0)addScore(g,400,'chain');
      }
    }
  }
  if(g.steps%30===0)g.ents=g.ents.filter(e=>!e.dead&&e.ang>g.th-.8);
}
function simulateFliplineReplay(proof) {
  if (!proof || typeof proof !== 'object') return { ok: false, error: 'Missing replay.' };
  const { seed, diff, mode, inputs, score } = proof;
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) return { ok: false, error: 'Invalid seed.' };
  if (!['chill', 'standard', 'intense'].includes(diff)) return { ok: false, error: 'Invalid difficulty.' };
  if (mode !== 'endless') return { ok: false, error: 'Only endless mode is supported by this verifier.' };
  if (!Array.isArray(inputs) || inputs.length > 5000) return { ok: false, error: 'Invalid replay inputs.' };
  if (!Number.isSafeInteger(score) || score < 0 || score > 1000000000) return { ok: false, error: 'Invalid claimed score.' };
  let previousStep = -1;
  for (const item of inputs) {
    if (!item || !Number.isInteger(item.s) || item.s < previousStep || item.s < 0 || item.s > 45000
      || !['switch', 'bank', 'cont'].includes(item.a)) return { ok: false, error: 'Malformed replay input.' };
    previousStep = item.s;
  }
  const g = createGame(seed, diff, mode);
  let inputIndex = 0;
  let steps = 0;
  while (g.phase !== 'over' && steps < 45000) {
    let actionCount = 0;
    while (inputIndex < inputs.length && inputs[inputIndex].s === g.steps) {
      if (++actionCount > 8 || !gInput(g, inputs[inputIndex].a)) return { ok: false, error: 'Replay contains an impossible action.' };
      inputIndex++;
    }
    if (g.phase === 'checkpoint') return { ok: false, error: 'Replay omitted a checkpoint decision.' };
    if (g.phase !== 'run') break;
    gStep(g);
    steps++;
  }
  if (g.phase !== 'over' || steps >= 45000) return { ok: false, error: 'Replay did not reach a valid game over.' };
  if (inputIndex !== inputs.length) return { ok: false, error: 'Replay contains actions after game over.' };
  const verifiedScore = Math.floor(g.banked);
  if (score !== verifiedScore) return { ok: false, error: 'Claimed score does not match replay.', verifiedScore };
  return { ok: true, score: verifiedScore, seed, diff, steps, duration: Number(g.t.toFixed(1)) };
}
globalThis.FliplineSim = {
  TAU, SIM_DT, RNG, DIFFS, STAGES, stageFor, tierFor, TIERS, SHIP_A, HIT_N,
  createGame, gRisk, gSpeed, ev, addScore, gInput, genPattern, gCrash, collectCache, gStep,
  simulateFliplineReplay
};
})();
