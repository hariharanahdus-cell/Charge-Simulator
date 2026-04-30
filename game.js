
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const W = canvas.width, H = canvas.height;

// Game state
const SRC = {x:20,y:20,w:64,h:64};
const TGT = {x:436,y:436,w:64,h:64};
const K = 22000;
const WALLS = [
  {x:140,y:80,w:20,h:160},
  {x:360,y:280,w:20,h:160},
  {x:200,y:260,w:160,h:20},
  {x:80,y:360,w:140,h:20}
];

let phase='setup', posCount=2, negCount=2, useWalls=true;
let charges=[], striker=null, trail=[], toPlace=[];
let placing=null, placeIdx=0;
let dragging=false, dragStart={x:0,y:0}, dragCur={x:0,y:0};
let mousePos={x:0,y:0};
let gameTimer=0, gameTimeLeft=20, timerInterval=null;
let animId=null;
// User walls
let userWalls=[], drawingWall=null, wallDrawMode=false;

// Arrow key aiming
let aimAngle = Math.PI * 0.75; // default: down-right
let aimPower = 50; // 0-100%
const keysDown = {};

document.addEventListener('keydown', e => {
  keysDown[e.key] = true;
  if (phase === 'aim') {
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); fireByKeyboard(); }
    if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) e.preventDefault();
  }
});
document.addEventListener('keyup', e => { keysDown[e.key] = false; });

function updateKeyAim() {
  if (phase !== 'aim') return;
  if (keysDown['ArrowLeft'])  aimAngle -= 0.035;
  if (keysDown['ArrowRight']) aimAngle += 0.035;
  if (keysDown['ArrowUp'])    aimPower = Math.min(100, aimPower + 1.2);
  if (keysDown['ArrowDown'])  aimPower = Math.max(5,   aimPower - 1.2);
  document.getElementById('powerFill').style.width = aimPower + '%';
}

function fireByKeyboard() {
  if (!striker || phase !== 'aim') return;
  const mult = parseFloat(document.getElementById('powerMult').value);
  const spd  = Math.min((aimPower / 100) * 6 * mult, 6);
  startRunning(Math.cos(aimAngle) * spd, Math.sin(aimAngle) * spd);
  document.getElementById('powerFill').style.width = '0%';
}

function setPhase(p){
  phase=p;
  const b=document.getElementById('phaseBadge');
  const labels={setup:'SETUP',placing:'PLACING',aim:'AIM & SHOOT',running:'RUNNING',win:'⚡ WIN!',lose:'✕ LOSE'};
  const cls={setup:'phase-setup',placing:'phase-placing',aim:'phase-aim',running:'phase-running',win:'phase-end',lose:'phase-end'};
  b.textContent=labels[p]||p;
  b.className=cls[p]||'phase-setup';
  document.getElementById('placeBtn').style.display=(p==='setup')?'block':'none';
}

function adjCount(type,d){
  if(phase!=='setup') return;
  if(type==='pos'){posCount=Math.max(0,Math.min(20,posCount+d));document.getElementById('posCount').textContent=posCount;}
  else{negCount=Math.max(0,Math.min(20,negCount+d));document.getElementById('negCount').textContent=negCount;}
}

function startPlacing(){
  useWalls=useWalls; // already set by setPresetWalls
  charges=[];
  toPlace=[];
  for(let i=0;i<posCount;i++) toPlace.push({q:1,color:'#ff5722'});
  for(let i=0;i<negCount;i++) toPlace.push({q:-1,color:'#00e5ff'});
  placeIdx=0;
  if(toPlace.length===0){startAim();return;}
  setPhase('placing');
}

function startAim(){
  striker={
    x:SRC.x+SRC.w/2, y:SRC.y+SRC.h/2,
    vx:0, vy:0, r:12, q:1
  };
  trail=[];
  aimAngle = Math.PI * 0.75; // reset aim to default
  aimPower = 50;
  setPhase('aim');
  if(animId) cancelAnimationFrame(animId);
  animId=requestAnimationFrame(loop);
}

function startRunning(vx,vy){
  striker.vx=vx; striker.vy=vy;
  setPhase('running');
  gameTimer=0; gameTimeLeft=20;
  timerInterval=setInterval(()=>{
    gameTimer++;
    gameTimeLeft--;
    if(gameTimeLeft<=0 && phase==='running') endGame('lose');
  },1000);
}

function endGame(result){
  clearInterval(timerInterval);
  setPhase(result);
  // Post score
  const name=document.getElementById('playerName').value.trim()||'Anonymous';
  fetch('/api/score',{
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({result,obstacleCount:charges.length,timeSeconds:gameTimer,playerName:name})
  }).then(()=>{loadStats();loadLeaderboard();}).catch(()=>{});
}

function fullReset(){
  clearInterval(timerInterval);
  if(animId) cancelAnimationFrame(animId);
  charges=[]; striker=null; trail=[]; toPlace=[];
  placeIdx=0; dragging=false; gameTimer=0; gameTimeLeft=20;
  posCount=2; negCount=2; aimAngle=Math.PI*0.75; aimPower=50;
  userWalls=[]; drawingWall=null;
  document.getElementById('posCount').textContent='2';
  document.getElementById('negCount').textContent='2';
  document.getElementById('powerFill').style.width='0%';
  setPresetWalls(true);
  setWallDrawMode(false);
  setPhase('setup');
  document.getElementById('placeBtn').style.display='block';
  animId=requestAnimationFrame(loop);
}
function setPresetWalls(on){
  useWalls=on;
  const onBtn=document.getElementById('wallOnBtn');
  const offBtn=document.getElementById('wallOffBtn');
  if(!onBtn||!offBtn) return;
  onBtn.className='wall-tog'+(on?' wall-tog-on':'');
  offBtn.className='wall-tog'+(!on?' wall-tog-off':'');
}
function setWallDrawMode(on){
  wallDrawMode=on;
  const btn=document.getElementById('wallDrawBtn');
  if(!btn) return;
  btn.style.borderColor=on?'#00e5ff':'#1a3060';
  btn.style.color=on?'#00e5ff':'#8899bb';
  btn.textContent=on?'✏ DRAWING WALL':'✏ DRAW WALL';
  canvas.style.cursor=on?'crosshair':'crosshair';
}
function clearUserWalls(){
  userWalls=[];
  drawingWall=null;
}

// Canvas events
function getPos(e){
  const r=canvas.getBoundingClientRect();
  const src=e.touches?e.touches[0]:e;
  return {x:src.clientX-r.left, y:src.clientY-r.top};
}

function onDown(e){
  e.preventDefault();
  const p=getPos(e);
  if(phase==='setup' && wallDrawMode){
    drawingWall={x1:p.x,y1:p.y,x2:p.x,y2:p.y}; return;
  }
  if(phase==='placing'){
    placeCharge(p); return;
  }
  if(phase==='aim'){
    const sx=striker.x, sy=striker.y;
    const inSrc=p.x>=SRC.x&&p.x<=SRC.x+SRC.w&&p.y>=SRC.y&&p.y<=SRC.y+SRC.h;
    const onStr=Math.hypot(p.x-sx,p.y-sy)<striker.r+10;
    if(inSrc||onStr){dragging=true;dragStart=p;dragCur=p;}
  }
}

function onMove(e){
  e.preventDefault();
  const p=getPos(e);
  mousePos=p;
  if(drawingWall){drawingWall.x2=p.x;drawingWall.y2=p.y;}
  if(dragging){dragCur=p;updatePowerBar();}
}

function onUp(e){
  e.preventDefault();
  if(drawingWall && phase==='setup' && wallDrawMode){
    const dw=drawingWall;
    const rx=Math.min(dw.x1,dw.x2), ry=Math.min(dw.y1,dw.y2);
    const rw=Math.abs(dw.x2-dw.x1), rh=Math.abs(dw.y2-dw.y1);
    if(rw>10 && rh>10) userWalls.push({x:rx,y:ry,w:rw,h:rh});
    drawingWall=null; return;
  }
  if(dragging&&phase==='aim'){
    dragging=false;
    const dx=dragStart.x-dragCur.x, dy=dragStart.y-dragCur.y;
    const dist=Math.hypot(dx,dy);
    if(dist<5) return;
    const mult=parseFloat(document.getElementById('powerMult').value);
    const spd=Math.min(dist*0.07*mult,6);
    const nx=dx/dist, ny=dy/dist;
    document.getElementById('powerFill').style.width='0%';
    startRunning(nx*spd,ny*spd);
  }
}

function updatePowerBar(){
  const dx=dragStart.x-dragCur.x, dy=dragStart.y-dragCur.y;
  const dist=Math.hypot(dx,dy);
  const pct=Math.min(dist/120*100,100);
  document.getElementById('powerFill').style.width=pct+'%';
}

canvas.addEventListener('mousedown',onDown);
canvas.addEventListener('mousemove',onMove);
canvas.addEventListener('mouseup',onUp);
canvas.addEventListener('touchstart',onDown,{passive:false});
canvas.addEventListener('touchmove',onMove,{passive:false});
canvas.addEventListener('touchend',onUp,{passive:false});

function placeCharge(p){
  if(placeIdx>=toPlace.length) return;
  if(p.x>=SRC.x&&p.x<=SRC.x+SRC.w&&p.y>=SRC.y&&p.y<=SRC.y+SRC.h) return;
  if(p.x>=TGT.x&&p.x<=TGT.x+TGT.w&&p.y>=TGT.y&&p.y<=TGT.y+TGT.h) return;
  if(useWalls){for(const w of WALLS){if(p.x>=w.x&&p.x<=w.x+w.w&&p.y>=w.y&&p.y<=w.y+w.h) return;}}
  charges.push({x:p.x,y:p.y,r:14,...toPlace[placeIdx]});
  placeIdx++;
  if(placeIdx>=toPlace.length) startAim();
}

// Physics
function physics(){
  if(!striker||phase!=='running') return;
  // Coulomb from obstacle charges
  for(const c of charges){
    const dx=striker.x-c.x, dy=striker.y-c.y;
    const r2=Math.max(dx*dx+dy*dy,400);
    const r=Math.sqrt(r2);
    // same sign repels, opposite attracts
    const F=(K*c.q)/r2; // striker q=+1
    striker.vx+=F*(dx/r)*0.016;
    striker.vy+=F*(dy/r)*0.016;
  }
  // Target attraction — always stronger than total obstacle count
  const tgtStrength = 1.5 + charges.length * 0.4;
  const tx=TGT.x+TGT.w/2-striker.x, ty=TGT.y+TGT.h/2-striker.y;
  const tr2=Math.max(tx*tx+ty*ty,400);
  const tF=(K*tgtStrength)/tr2;
  const tR=Math.sqrt(tr2);
  striker.vx+=tF*(tx/tR)*0.016;
  striker.vy+=tF*(ty/tR)*0.016;

  // Drag
  striker.vx*=0.988; striker.vy*=0.988;

  // Speed cap
  const spd=Math.hypot(striker.vx,striker.vy);
  if(spd>6){striker.vx=striker.vx/spd*6;striker.vy=striker.vy/spd*6;}

  striker.x+=striker.vx; striker.y+=striker.vy;

  // Boundary bounce
  if(striker.x-striker.r<0){striker.x=striker.r;striker.vx=Math.abs(striker.vx)*0.65;}
  if(striker.x+striker.r>W){striker.x=W-striker.r;striker.vx=-Math.abs(striker.vx)*0.65;}
  if(striker.y-striker.r<0){striker.y=striker.r;striker.vy=Math.abs(striker.vy)*0.65;}
  if(striker.y+striker.r>H){striker.y=H-striker.r;striker.vy=-Math.abs(striker.vy)*0.65;}

  // Wall collisions (preset + user)
  const allW=[...(useWalls?WALLS:[]),...userWalls];
  for(const w of allW){
    if(striker.x+striker.r>w.x&&striker.x-striker.r<w.x+w.w&&striker.y+striker.r>w.y&&striker.y-striker.r<w.y+w.h){
      const overL=striker.x+striker.r-w.x;
      const overR=w.x+w.w-striker.x+striker.r;
      const overT=striker.y+striker.r-w.y;
      const overB=w.y+w.h-striker.y+striker.r;
      const m=Math.min(overL,overR,overT,overB);
      if(m===overL){striker.x=w.x-striker.r;striker.vx=-Math.abs(striker.vx)*0.65;}
      else if(m===overR){striker.x=w.x+w.w+striker.r;striker.vx=Math.abs(striker.vx)*0.65;}
      else if(m===overT){striker.y=w.y-striker.r;striker.vy=-Math.abs(striker.vy)*0.65;}
      else{striker.y=w.y+w.h+striker.r;striker.vy=Math.abs(striker.vy)*0.65;}
    }
  }

  // Obstacle charge collisions
  for(const c of charges){
    const dx=striker.x-c.x, dy=striker.y-c.y;
    const dist=Math.hypot(dx,dy);
    const minD=striker.r+c.r;
    if(dist<minD&&dist>0){
      const nx=dx/dist, ny=dy/dist;
      striker.x=c.x+nx*minD; striker.y=c.y+ny*minD;
      const dot=striker.vx*nx+striker.vy*ny;
      striker.vx=(striker.vx-2*dot*nx)*0.65;
      striker.vy=(striker.vy-2*dot*ny)*0.65;
    }
  }

  // Trail
  trail.push({x:striker.x,y:striker.y,a:1});
  if(trail.length>60) trail.shift();

  // Win check
  if(striker.x>TGT.x&&striker.x<TGT.x+TGT.w&&striker.y>TGT.y&&striker.y<TGT.y+TGT.h){
    endGame('win'); return;
  }

  // Lose check: stopped OR timeout
  if(spd<0.08){endGame('lose'); return;}
}

// Trajectory simulation preview
function simulatePath(){
  if(!striker) return [];
  const mult=parseFloat(document.getElementById('powerMult').value);
  const spd0=Math.min((aimPower/100)*6*mult,6);
  let sx=striker.x,sy=striker.y;
  let vx=Math.cos(aimAngle)*spd0,vy=Math.sin(aimAngle)*spd0;
  const pts=[{x:sx,y:sy}];
  const allW=[...(useWalls?WALLS:[]),...userWalls];
  const R=12;
  for(let i=0;i<600;i++){
    for(const c of charges){
      const dx=sx-c.x,dy=sy-c.y;
      const r2=Math.max(dx*dx+dy*dy,400),r=Math.sqrt(r2);
      const F=(K*c.q)/r2;
      vx+=F*(dx/r)*0.016; vy+=F*(dy/r)*0.016;
    }
    const tx=TGT.x+TGT.w/2-sx,ty=TGT.y+TGT.h/2-sy;
    const tr2=Math.max(tx*tx+ty*ty,400),tR2=Math.sqrt(tr2);
    vx+=(K*1.5)/tr2*(tx/tR2)*0.016;
    vy+=(K*1.5)/tr2*(ty/tR2)*0.016;
    vx*=0.988; vy*=0.988;
    const s=Math.hypot(vx,vy);
    if(s>6){vx=vx/s*6;vy=vy/s*6;}
    sx+=vx; sy+=vy;
    if(sx<R){sx=R;vx=Math.abs(vx)*0.65;}
    if(sx>W-R){sx=W-R;vx=-Math.abs(vx)*0.65;}
    if(sy<R){sy=R;vy=Math.abs(vy)*0.65;}
    if(sy>H-R){sy=H-R;vy=-Math.abs(vy)*0.65;}
    for(const w of allW){
      if(sx+R>w.x&&sx-R<w.x+w.w&&sy+R>w.y&&sy-R<w.y+w.h){
        const oL=sx+R-w.x,oR=w.x+w.w-sx+R,oT=sy+R-w.y,oB=w.y+w.h-sy+R;
        const m=Math.min(oL,oR,oT,oB);
        if(m===oL){sx=w.x-R;vx=-Math.abs(vx)*0.65;}
        else if(m===oR){sx=w.x+w.w+R;vx=Math.abs(vx)*0.65;}
        else if(m===oT){sy=w.y-R;vy=-Math.abs(vy)*0.65;}
        else{sy=w.y+w.h+R;vy=Math.abs(vy)*0.65;}
      }
    }
    if(i%5===0) pts.push({x:sx,y:sy});
    if(s<0.1) break;
    if(sx>TGT.x&&sx<TGT.x+TGT.w&&sy>TGT.y&&sy<TGT.y+TGT.h){pts.push({x:sx,y:sy,win:true});break;}
  }
  return pts;
}

// Drawing
function drawGrid(){
  ctx.strokeStyle='#0d1f3c';ctx.lineWidth=1;
  for(let x=0;x<=W;x+=40){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke();}
  for(let y=0;y<=H;y+=40){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke();}
}

function drawBox(b,color,label,subLabel){
  ctx.save();
  ctx.strokeStyle=color;ctx.lineWidth=2;
  ctx.shadowColor=color;ctx.shadowBlur=12;
  ctx.strokeRect(b.x,b.y,b.w,b.h);
  ctx.fillStyle=color+'22';
  ctx.fillRect(b.x,b.y,b.w,b.h);
  ctx.restore();
  ctx.fillStyle=color;
  ctx.font='bold 22px Share Tech Mono';
  ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.shadowColor=color;ctx.shadowBlur=15;
  ctx.fillText(label,b.x+b.w/2,b.y+b.h/2-(subLabel?6:0));
  if(subLabel){
    ctx.font='bold 10px Share Tech Mono';
    ctx.shadowBlur=8;
    ctx.fillText(subLabel,b.x+b.w/2,b.y+b.h/2+10);
  }
  ctx.shadowBlur=0;
}

function drawOneWall(w, userMade){
  ctx.save();
  ctx.fillStyle=userMade?'#0d1a2a':'#0d1f3c';
  ctx.fillRect(w.x,w.y,w.w,w.h);
  // Hatch pattern clipped to wall rect
  ctx.beginPath();
  ctx.rect(w.x,w.y,w.w,w.h);
  ctx.clip();
  ctx.strokeStyle=userMade?'#1a3a4a':'#2a3a5a';
  ctx.lineWidth=1;
  const sz=10, maxD=Math.max(w.w,w.h)+10;
  ctx.beginPath();
  for(let i=-maxD;i<maxD*2;i+=sz){
    ctx.moveTo(w.x+i, w.y);
    ctx.lineTo(w.x+i+maxD, w.y+maxD);
  }
  ctx.stroke();
  ctx.restore();
  // Border on top
  ctx.strokeStyle=userMade?'#00aacc':'#4a5a7a';
  ctx.lineWidth=userMade?1.5:1;
  ctx.strokeRect(w.x,w.y,w.w,w.h);
}
function drawWalls(){
  if(useWalls){for(const w of WALLS) drawOneWall(w,false);}
  for(const w of userWalls) drawOneWall(w,true);
  // Preview wall being drawn
  if(drawingWall){
    const dw=drawingWall;
    const rx=Math.min(dw.x1,dw.x2),ry=Math.min(dw.y1,dw.y2);
    const rw=Math.abs(dw.x2-dw.x1),rh=Math.abs(dw.y2-dw.y1);
    ctx.save();
    ctx.setLineDash([5,4]);
    ctx.strokeStyle='rgba(0,229,255,0.7)';ctx.lineWidth=2;
    ctx.fillStyle='rgba(0,229,255,0.08)';
    ctx.fillRect(rx,ry,rw,rh);
    ctx.strokeRect(rx,ry,rw,rh);
    ctx.restore();
  }
}

function drawCharge(c){
  const col=c.q>0?'#ff5722':'#00e5ff';
  const g=ctx.createRadialGradient(c.x,c.y,0,c.x,c.y,c.r);
  g.addColorStop(0,col+'cc');g.addColorStop(1,col+'11');
  ctx.beginPath();ctx.arc(c.x,c.y,c.r,0,Math.PI*2);
  ctx.fillStyle=g;ctx.fill();
  ctx.strokeStyle=col;ctx.lineWidth=2;
  ctx.shadowColor=col;ctx.shadowBlur=12;
  ctx.stroke();ctx.shadowBlur=0;
  ctx.fillStyle=col;ctx.font='bold 13px Share Tech Mono';
  ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillText(c.q>0?'＋':'－',c.x,c.y);
}

function drawStriker(){
  if(!striker) return;
  // Trail
  for(let i=0;i<trail.length;i++){
    const t=trail[i];
    const a=(i/trail.length)*0.6;
    ctx.beginPath();ctx.arc(t.x,t.y,striker.r*(i/trail.length)*0.8,0,Math.PI*2);
    ctx.fillStyle=`rgba(255,87,34,${a*0.3})`;ctx.fill();
  }
  // Field lines
  if(phase==='running'){
    const now=Date.now()/1000;
    for(let i=0;i<6;i++){
      const angle=(i/6)*Math.PI*2+now;
      const len=28+Math.sin(now*3+i)*5;
      ctx.beginPath();
      ctx.moveTo(striker.x+Math.cos(angle)*striker.r,striker.y+Math.sin(angle)*striker.r);
      ctx.lineTo(striker.x+Math.cos(angle)*len,striker.y+Math.sin(angle)*len);
      ctx.strokeStyle='rgba(255,87,34,0.4)';ctx.lineWidth=1.5;ctx.stroke();
    }
  }
  // Body
  const g=ctx.createRadialGradient(striker.x-3,striker.y-3,1,striker.x,striker.y,striker.r);
  g.addColorStop(0,'#ffcc88');g.addColorStop(0.5,'#ff5722');g.addColorStop(1,'#ff5722aa');
  ctx.beginPath();ctx.arc(striker.x,striker.y,striker.r,0,Math.PI*2);
  ctx.fillStyle=g;ctx.fill();
  ctx.strokeStyle='#ff8c00';ctx.lineWidth=2;
  ctx.shadowColor='#ff5722';ctx.shadowBlur=20;ctx.stroke();ctx.shadowBlur=0;
  ctx.fillStyle='#fff';ctx.font='bold 11px Share Tech Mono';
  ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillText('＋',striker.x,striker.y);
}

function drawAimLine(){
  if(!striker || phase!=='aim') return;

  let nx, ny, lineLen;

  if(dragging){
    // Mouse drag overrides arrow-key aim
    const dx=dragStart.x-dragCur.x, dy=dragStart.y-dragCur.y;
    const dist=Math.hypot(dx,dy);
    if(dist<5){ drawKeyAimLine(); return; }
    nx=dx/dist; ny=dy/dist;
    lineLen=Math.min(dist,120);
  } else {
    drawKeyAimLine(); return;
  }

  renderAimArrow(nx, ny, lineLen, 'rgba(255,200,100,0.85)');
}

function drawKeyAimLine(){
  if(!striker) return;
  const nx=Math.cos(aimAngle), ny=Math.sin(aimAngle);
  const lineLen=40 + (aimPower/100)*80;

  // Trajectory preview dots
  const pts=simulatePath();
  for(let i=0;i<pts.length;i++){
    const t=pts[i];
    const frac=i/pts.length;
    const r=Math.round(255-frac*200);
    const g2=Math.round(frac*200);
    const a=(0.6*(1-frac*0.5));
    const col=t.win ? `rgba(0,255,136,${a})` : `rgba(${r},${g2},255,${a})`;
    ctx.beginPath();ctx.arc(t.x,t.y,2.5,0,Math.PI*2);
    ctx.fillStyle=col;
    ctx.fill();
  }

  // Pulsing glow aim arrow
  const pulse=0.6+0.4*Math.sin(Date.now()/250);
  renderAimArrow(nx, ny, lineLen, `rgba(0,229,255,${pulse})`);

  // Keyboard hint
  ctx.save();
  ctx.fillStyle='rgba(0,229,255,0.45)';
  ctx.font='11px Share Tech Mono';
  ctx.textAlign='center'; ctx.textBaseline='bottom';
  ctx.fillText('◄ ► Rotate  ▲ ▼ Power  SPACE Fire  (or drag striker)',W/2,H-6);
  ctx.restore();
}

function renderAimArrow(nx, ny, len, color){
  const sx=striker.x, sy=striker.y;
  const ex=sx+nx*len, ey=sy+ny*len;
  ctx.save();
  ctx.setLineDash([6,5]);
  ctx.strokeStyle=color; ctx.lineWidth=2;
  ctx.shadowColor=color; ctx.shadowBlur=8;
  ctx.beginPath(); ctx.moveTo(sx,sy); ctx.lineTo(ex,ey); ctx.stroke();
  ctx.restore();
  // Arrow head
  ctx.beginPath();
  ctx.moveTo(ex, ey);
  ctx.lineTo(ex-nx*10+ny*6, ey-ny*10-nx*6);
  ctx.lineTo(ex-nx*10-ny*6, ey-ny*10+nx*6);
  ctx.closePath();
  ctx.fillStyle=color; ctx.shadowColor=color; ctx.shadowBlur=10;
  ctx.fill(); ctx.shadowBlur=0;
}

function drawGhostCharge(){
  if(phase!=='placing'||placeIdx>=toPlace.length) return;
  const c=toPlace[placeIdx];
  const col=c.q>0?'#ff5722':'#00e5ff';
  ctx.globalAlpha=0.5;
  ctx.beginPath();ctx.arc(mousePos.x,mousePos.y,14,0,Math.PI*2);
  ctx.strokeStyle=col;ctx.lineWidth=2;ctx.setLineDash([4,3]);ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle=col;ctx.font='bold 13px Share Tech Mono';
  ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillText(c.q>0?'＋':'－',mousePos.x,mousePos.y);
  ctx.globalAlpha=1;
}

function drawPlacingInfo(){
  if(phase!=='placing'||placeIdx>=toPlace.length) return;
  const c=toPlace[placeIdx];
  const col=c.q>0?'#ff5722':'#00e5ff';
  ctx.fillStyle=col;
  ctx.font='14px Share Tech Mono';
  ctx.textAlign='left';ctx.textBaseline='top';
  ctx.fillText(`Place ${c.q>0?'＋':'－'} charge (${placeIdx+1}/${toPlace.length})`,8,8);
}

function drawTimer(){
  if(phase!=='running') return;
  const left=gameTimeLeft;
  const danger=left<=5;
  const col=danger?'#ff5722':'#00e5ff';
  ctx.save();
  ctx.font='bold 15px Orbitron';
  ctx.textAlign='right';ctx.textBaseline='top';
  ctx.fillStyle=col;
  if(danger){ctx.shadowColor=col;ctx.shadowBlur=12;}
  ctx.fillText(`⏱ ${left}s`,W-8,8);
  ctx.shadowBlur=0;
  // Timer bar
  const barW=(left/20)*W;
  ctx.fillStyle=danger?'rgba(255,87,34,0.25)':'rgba(0,229,255,0.15)';
  ctx.fillRect(0,0,barW,3);
  ctx.restore();
}
function drawOverlay(){
  if(phase!=='win'&&phase!=='lose') return;
  ctx.fillStyle='rgba(4,8,15,0.78)';ctx.fillRect(0,0,W,H);
  const msg=phase==='win'?'⚡ CAPTURED!':'✕ ESCAPED';
  const col=phase==='win'?'#00e5ff':'#ff5722';
  ctx.font='bold 40px Orbitron';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillStyle=col;ctx.shadowColor=col;ctx.shadowBlur=30;
  ctx.fillText(msg,W/2,H/2-20);ctx.shadowBlur=0;
  ctx.font='16px Share Tech Mono';ctx.fillStyle='#8899bb';
  ctx.fillText(`Time: ${gameTimer}s`,W/2,H/2+20);
  ctx.font='13px Orbitron';ctx.fillStyle='#8899bb';
  ctx.fillText('Click FULL RESET to play again',W/2,H/2+50);
}

let lastTime=0;
function loop(ts){
  updateKeyAim();
  ctx.clearRect(0,0,W,H);
  drawGrid();
  drawBox(SRC,'#ff5722','+','q=+1');
  // Target box charge value scales with obstacles
  const tgtQ=(1.5 + charges.length * 0.4).toFixed(1);
  drawBox(TGT,'#00e5ff','−',`q=−${tgtQ}`);
  drawWalls();
  for(const c of charges) drawCharge(c);
  drawGhostCharge();
  drawStriker();
  drawAimLine();
  drawPlacingInfo();
  drawTimer();
  drawOverlay();
  if(phase==='running') physics();
  animId=requestAnimationFrame(loop);
}

// API calls
function loadStats(){
  fetch('/api/stats').then(r=>r.json()).then(d=>{
    document.getElementById('stTotal').textContent=d.totalGames;
    document.getElementById('stWins').textContent=d.totalWins;
    document.getElementById('stRate').textContent=d.winRate+'%';
    document.getElementById('stBest').textContent=d.bestTime!=null?d.bestTime+'s':'—';
  }).catch(()=>{});
}

function loadLeaderboard(){
  fetch('/api/scores').then(r=>r.json()).then(scores=>{
    const wins=scores.filter(s=>s.result==='win').sort((a,b)=>a.timeSeconds-b.timeSeconds).slice(0,5);
    const lb=document.getElementById('leaderboard');
    if(!wins.length){lb.innerHTML='<span style="color:#8899bb;font-size:0.7rem">No wins yet</span>';return;}
    lb.innerHTML=wins.map((w,i)=>`
      <div class="lb-row">
        <span class="lb-name">${i+1}. ${w.playerName}</span>
        <span class="lb-time">${w.timeSeconds}s</span>
      </div>`).join('');
  }).catch(()=>{});
}

// Init
setPhase('setup');
loadStats();
loadLeaderboard();
animId=requestAnimationFrame(loop);
