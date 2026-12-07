export const dirs = ["N", "E", "S", "W"];
export const names = {N:"北", E:"东", S:"南", W:"西"};
export const turns = {L:"左转", S:"直行", R:"右转"};
export const stages = {green:"绿灯", yellow:"黄灯", all_red:"全红"};
export const phaseColors = ["#66b886","#5d9cbb","#a290d1","#dc9474","#77b7b1","#aeb95d"];
export const stageColor = (phase, stage) => stage === "green" ? phaseColors[phase] : stage === "yellow" ? "#e4bc59" : "#d66b65";
const palette = ["#72dcca","#ffd379","#81c7ff","#e8eee4","#99d6a0","#c3a5eb"];
const boundary = 53;
const matrix = (x, y, index) => [[x,y],[-y,x],[-x,-y],[y,-x]][index];
const cubic = (a,b,c,d,u) => (1-u)**3*a+3*(1-u)**2*u*b+3*(1-u)*u*u*c+u**3*d;

export function drawMap(canvas, config, frame, {preview = false, labels = true, next = null, alpha = 0} = {}) {
  const narrow = canvas.clientWidth < 500;
  const width = narrow ? 540 : 720, height = 350;
  const scale = Math.min(devicePixelRatio || 1, 2);
  if (canvas.width !== width * scale || canvas.height !== height * scale) {
    canvas.width = width * scale;
    canvas.height = height * scale;
  }
  const g = canvas.getContext("2d");
  g.setTransform(scale, 0, 0, scale, 0, 0);
  const cx = width / 2, cy = height / 2;
  g.translate(cx, cy);
  const laneCount = d => config.approaches[d].lanes;
  const strip = (lane, count) => (lane + 0.5) * 44 / count;
  const reach = [cy, cx, cy, cx];
  const line = (x1,y1,x2,y2,color,w=1,dash=[]) => {
    g.strokeStyle=color;g.lineWidth=w;g.setLineDash(dash);
    g.beginPath();g.moveTo(x1,y1);g.lineTo(x2,y2);g.stroke();g.setLineDash([]);
  };
  const rect=(x,y,w,h,color)=>{g.fillStyle=color;g.fillRect(x,y,w,h);};
  const round=(x,y,w,h,r,color)=>{g.fillStyle=color;g.beginPath();if(g.roundRect)g.roundRect(x,y,w,h,r);else g.rect(x,y,w,h);g.fill();};
  rect(-cx,-cy,width,height,"#1a3354");
  for (let y=-cy+7;y<cy;y+=15) for (let x=-cx+7;x<cx;x+=15) rect(x,y,1,1,"#455c7b");
  for (let i=0;i<4;i++) {
    g.save();g.rotate(i*Math.PI/2);
    rect(-boundary-4,-reach[i],(boundary+4)*2,reach[i]-boundary,"#566f8c");
    rect(-boundary,-reach[i],2*boundary,reach[i]-boundary,"#2b405c");
    rect(-44,-reach[i],88,reach[i]-boundary,"#354b65");
    line(0,-reach[i],0,-boundary-5,"#d2b46a",1.3,[7,6]);
    for (let j=1;j<laneCount(dirs[i]);j++) {
      let x=44*j/laneCount(dirs[i]);
      line(x,-reach[i],x,-boundary-8,"#8198b2",1,[6,6]);
      line(-x,-reach[i],-x,-boundary-8,"#8198b2",1,[6,6]);
    }
    line(-44,-boundary-2,-2,-boundary-2,"#eaf0f8",2);
    for(let x=-40;x<43;x+=8) rect(x,-boundary+1,4,7,"#687d98");
    g.restore();
  }
  rect(-boundary+8,-boundary+8,(boundary-8)*2,(boundary-8)*2,"#2a3c56");
  const phase = config.phases[frame.phase];
  function route(move,lane,u) {
    const from=dirs.indexOf(move[0]), end=(from+({L:1,S:2,R:3}[move[1]]))%4;
    const lanePos=strip(lane,laneCount(move[0]));
    if(u<0) return matrix(-lanePos,-boundary+u*1.21,from);
    if(u>1) return matrix(lanePos,-boundary-(u-1)*106,end);
    const a=matrix(-lanePos,-boundary,from), b=matrix(-lanePos,-boundary+58,from);
    const c=matrix(lanePos,-boundary+58,end), d=matrix(lanePos,-boundary,end);
    return [cubic(a[0],b[0],c[0],d[0],u),cubic(a[1],b[1],c[1],d[1],u)];
  }
  if(preview && frame.stage==="green") {
    for(const move of phase.moves) {
      g.beginPath();g.strokeStyle="#96c8ff";g.lineWidth=2.1;g.setLineDash([5,4]);
      for(let i=0;i<=22;i++){const point=route(move,0,i/20);if(i===0)g.moveTo(...point);else g.lineTo(...point);}
      g.stroke();g.setLineDash([]);
      const [x,y]=route(move,0,1.25),[a,b]=route(move,0,1.16);
      g.save();g.translate(x,y);g.rotate(Math.atan2(y-b,x-a));g.fillStyle="#96c8ff";
      g.beginPath();g.moveTo(5,0);g.lineTo(-3,4);g.lineTo(-3,-4);g.fill();g.restore();
    }
  }
  const nextVehicles=next && alpha>0 ? new Map(next.vehicles.map(v=>[v[0],v])) : null;
  for (const [id,move,lane,pos,,stopped,crossing] of frame.vehicles || []) {
    const successor=nextVehicles?.get(id);
    let u=pos;
    if(successor && successor[6]===crossing) u += (successor[3]-pos)*alpha;
    if (!crossing && u===0) u=-0.001;
    const [x,y]=route(move,lane,u);
    const [a,b]=route(move,lane,u+0.02);
    const heading=Math.atan2(b-y,a-x);
    g.save();g.translate(x,y);g.rotate(heading);
    const color=stopped?"#ffbd63":palette[id%palette.length];
    round(-8,-4,16,8,2.4,"#12243c");round(-7.5,-3.5,15,7,2,color);
    rect(0,-2.5,3,5,"#2d4968");rect(6,-2.6,1,1.3,"#f9f5ca");rect(6,1,1,1.3,"#f9f5ca");
    if(stopped)rect(-8,-2,1.2,4,"#e77363");
    g.restore();
  }
  for(let i=0;i<4;i++){
    const dir=dirs[i];
    const [x,y]=matrix(-boundary-11,-boundary-15,i);
    round(x-9,y-12,18,24,5,"#132842");
    for(const [k,t] of ["L","S","R"].entries()){
      const permitted=phase.moves.includes(dir+t)&&frame.stage!=="all_red";
      const color=permitted?(frame.stage==="green"?"#b9f684":"#f5cd5e"):"#d46e64";
      g.fillStyle=color;g.beginPath();g.arc(x,y-7+k*7,2.3,0,Math.PI*2);g.fill();
    }
    const [lx,ly]=matrix(-72,-reach[i]+42,i);
    g.font="600 12px Microsoft YaHei, sans-serif";g.textAlign="center";g.textBaseline="middle";
    if(labels){
      round(lx-22,ly-10,44,20,5,"#142e4c");
      g.fillStyle="#d8e7fb";g.fillText(preview ? names[dir]+"进口" : dir+" "+(frame.queue?.[dir]??0),lx,ly);
    }
  }
  canvas.setAttribute("aria-label",preview ? "相位放行路线预览" :
    "第 "+frame.t+" 秒，"+phase.name+stages[frame.stage]+"，排队 "+dirs.map(d=>names[d]+frame.queue[d]).join(" "));
}

export function lineChart(series, xLabel) {
  const vals=series.flatMap(s=>s.values);
  if(!vals.length) return '<p class="muted">暂无数据</p>';
  const w=560,h=165,left=48,right=14,top=13,bottom=28;
  const min=Math.min(0,...vals),max=Math.max(0,...vals);
  const y=v=>top+(max-v)/Math.max(max-min,1)*(h-top-bottom);
  const x=(i,n)=>left+i/Math.max(n-1,1)*(w-left-right);
  const grid=Array.from({length:4},(_,i)=>min+(max-min)*i/3);
  return '<svg class="chart" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+xLabel+'趋势">'+
    grid.map(v=>'<path d="M'+left+' '+y(v)+'H'+(w-right)+'" stroke="#e1e9f4"/><text x="43" y="'+(y(v)+3)+'" text-anchor="end" fill="#516783" font-size="10">'+Math.round(v)+'</text>').join('')+
    series.map(({values,color})=>'<polyline fill="none" stroke="'+color+'" stroke-width="2" stroke-linejoin="round" points="'+values.map((v,i)=>x(i,values.length).toFixed(1)+','+y(v).toFixed(1)).join(' ')+'"/>').join('')+
    '<text x="'+(w-right)+'" y="'+(h-7)+'" fill="#516783" font-size="11" text-anchor="end">'+xLabel+'</text></svg>';
}

