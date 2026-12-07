import {dirs,names,stages,drawMap,stageColor,lineChart} from "./map.js";
import {escapeHtml as esc} from "./academy.js";
import {configErrors} from "./config.js";

export const metrics = [
  ["avgQueue","平均排队","辆"],["maxQueue","最大排队","辆"],["avgWait","平均等待","秒/辆"],
  ["avgStops","平均停车","次/辆"],["passed","通过停止线","辆"],["throughput","通行率","辆/小时"],
  ["switches","发起切换","次"],["reward","测量段奖励",""]
];
export const label = {fixed:"固定配时",q:"Q-learning",dqn:"DQN"};
export const fnum=(v,places=2)=>Number(v).toLocaleString("zh-CN",{maximumFractionDigits:places});
const finite=(v)=>typeof v==="number"&&Number.isFinite(v);
const movePattern=/^[NESW][LSR]$/;
const counters=["arrived","passed","exited","wait","stops","switches"];
const eventMap={arrived:"arrived",passed:"passed",exited:"exited",stopped:"stops"};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

export function validateReplay(r) {
  if(!r||r.schema!=="rl-traffic-lab/v1"||typeof r.engine!=="string"||!r.config||!r.runs)throw new Error("需要 Python 项目生成的 rl-traffic-lab/v1 文件");
  const errors=configErrors(r.config);
  if(errors.length)throw new Error(errors.join("；"));
  const config=r.config, dt=config.dt??1, expected=config.duration/dt+1;
  const methods=Object.keys(r.runs);
  if(!methods.includes("fixed")||methods.some(k=>!Object.prototype.hasOwnProperty.call(label,k)))throw new Error("控制器类型无效");
  let reference=null;
  for(const method of methods) {
    const run=r.runs[method];
    if(!Array.isArray(run.frames)||run.frames.length!==expected||!run.metrics||metrics.some(([k])=>!finite(run.metrics[k])))throw new Error("快照数或指标格式无效");
    let old=null;
    for(const [i,frame] of run.frames.entries()) {
      if(!frame||frame.t!==i*dt||!Number.isInteger(frame.phase)||!config.phases[frame.phase]
        ||!Number.isInteger(frame.target)||!config.phases[frame.target]||!Object.prototype.hasOwnProperty.call(stages,frame.stage)
        ||!finite(frame.elapsed)||!finite(frame.remaining)||!frame.totals||!frame.events||!frame.queue||!Array.isArray(frame.vehicles))throw new Error("快照字段无效，位置 "+i);
      const reconstructed=Object.fromEntries(dirs.map(d=>[d,0]));
      const ids=new Set();
      for(const v of frame.vehicles) {
        if(!Array.isArray(v)||v.length!==7||!Number.isInteger(v[0])||v[0]<1||ids.has(v[0])||!movePattern.test(v[1])
           ||!Number.isInteger(v[2])||v[2]<0||v[2]>=config.approaches[v[1][0]].lanes
           ||!finite(v[3])||!finite(v[4])||![0,1].includes(v[5])||![0,1].includes(v[6]))throw new Error("车辆记录无效，位置 "+i);
        ids.add(v[0]);
        if(v[5])reconstructed[v[1][0]]++;
      }
      if(dirs.some(d=>frame.queue[d]!==reconstructed[d]))throw new Error("车辆停车状态与排队数不一致，位置 "+i);
      for(const k of counters)if(!finite(frame.totals[k])||frame.totals[k]<(old?.totals[k]??0))throw new Error("累计统计无效，位置 "+i);
      if(i>0) {
        for(const [key,count] of Object.entries(eventMap))if(!Array.isArray(frame.events[key])||frame.events[key].length!==frame.totals[count]-old.totals[count])throw new Error("事件数与累计指标不一致，位置 "+i);
        if(frame.stage!=="green"&&frame.events.passed.length)throw new Error("过渡阶段出现车辆放行");
        if(frame.totals.wait-old.totals.wait!==dt*dirs.reduce((n,d)=>n+frame.queue[d],0))throw new Error("排队与等待增量不一致，位置 "+i);
        if(reference) {
          const arrivals=f=>f.events.arrived.map(id=>f.vehicles.find(v=>v[0]===id)?.slice(0,3));
          if(!same(arrivals(frame),arrivals(reference[i])))throw new Error("两个控制器的到达序列不一致");
        }
      }
      old=frame;
    }
    const warm=run.frames[config.warmup/dt], end=run.frames[run.frames.length-1], m=run.metrics;
    for(const k of counters)if(m[k]!==end.totals[k]-warm.totals[k])throw new Error("测量段指标与快照不一致");
    const sample=run.frames.slice(config.warmup/dt+1);
    const sampleQueues=sample.map(frame=>dirs.reduce((n,d)=>n+frame.queue[d],0));
    const observed=new Set(sample.flatMap(f=>[...f.vehicles.map(v=>v[0]),...f.events.exited]));
    const checks={observed:observed.size,seconds:config.duration-config.warmup,maxQueue:Math.max(...sampleQueues),avgQueue:m.wait/(config.duration-config.warmup),
      avgWait:m.wait/Math.max(1,observed.size),avgStops:m.stops/Math.max(1,observed.size),throughput:m.passed*3600/(config.duration-config.warmup)};
    if(Object.entries(checks).some(([k,v])=>!finite(m[k])||Math.abs(m[k]-v)>1e-7))throw new Error("汇总指标口径不一致");
    reference=run.frames;
  }
  if(r.training&&(!Array.isArray(r.training.rewards)||!r.training.rewards.length||r.training.rewards.length>500||r.training.rewards.some(v=>!finite(v))))throw new Error("奖励序列格式无效");
  return r;
}

export function player(root,replay,{compact=false,initial=0,method="fixed",onArchive=null}={}) {
  let playing=false, loop=0, last=null, t=initial, view=true, speed=1;
  if(!replay.runs[method])method="fixed";
  const methods=Object.keys(replay.runs);
  root.innerHTML='<section class="card map-card"><div class="card-head"><div><h2>'+(compact?"交叉口实况回放":"四进口交叉口")+'</h2><p>教学级简化仿真 · Python 评估快照</p></div><label class="field"><span class="muted">控制器</span><select id="method" aria-label="控制器">'+methods.map(k=>'<option value="'+k+'" '+(k===method?"selected":"")+'>'+label[k]+'</option>').join('')+'</select></label></div>'+
    '<div class="map-panel"><canvas></canvas><div class="map-overlay"><span class="map-tag"><span class="dot" id="signal-dot"></span><span id="scene-phase"></span></span><span class="map-tag map-clock" id="scene-time"></span></div><div class="map-legend"><span><i class="legend-mark" style="background:#77d6cc"></i>行驶</span><span><i class="legend-mark" style="background:#ffbd63"></i>停车</span><span>信号灯 · 左 / 直 / 右</span></div></div>'+
    '<div class="map-controls"><div class="actions"><div class="actions"><button id="play" class="primary">▶ 开始</button><button id="step">单步</button><button id="reset">重置</button></div><div class="actions"><label class="inline small">速度 <select id="speed" aria-label="播放速度"><option>1×</option><option>2×</option><option>4×</option></select></label>'+(!compact?'<button id="view" aria-pressed="true">队列标注</button>':'')+'</div></div>'+
    '<input id="seek" type="range" min="0" aria-label="回放时间"><div class="time-track" id="timeline"></div>'+
    '<div class="stats"><div class="stat"><small>当前排队 · 辆</small><strong id="stat-q"></strong></div><div class="stat"><small>累计到达 / 放行 · 辆</small><strong id="stat-f"></strong></div><div class="stat"><small>累计等待 · 车秒</small><strong id="stat-w"></strong></div><div class="stat"><small>累计停车 · 次</small><strong id="stat-s"></strong></div></div></div></section>'+
    (!compact?'<section class="card section"><div class="card-head"><div><h2>各进口排队时序</h2><p id="queue-legend"></p></div>'+(onArchive?'<button id="archive-replay">存入实验档案</button>':'')+'</div><div id="queue-chart"></div></section>':'');
  const $=s=>root.querySelector(s), canvas=$("canvas"),seek=$("#seek"),btn=$("#play");
  const config=replay.config, dt=config.dt??1;
  const frames=()=>replay.runs[method].frames;
  seek.max=config.duration;seek.step=dt;
  const total=config.duration;
  function display() {
    const index=Math.min(frames().length-1,Math.floor(t/dt));
    const frame=frames()[index];
    const next=frames()[index+1],alpha=playing?(t-frame.t)/dt:0;
    drawMap(canvas,config,frame,{labels:view,next,alpha});
    $("#scene-phase").textContent="P"+(frame.phase+1)+" "+config.phases[frame.phase].name+" · "+stages[frame.stage]+" · "+frame.elapsed+" s"+(frame.stage==="green"?" · 上限余 "+frame.remaining+" s":" · 余 "+frame.remaining+" s");
    $("#signal-dot").style.background=stageColor(frame.phase,frame.stage);
    $("#scene-time").textContent=fnum(frame.t,1)+" / "+total+" s";
    seek.value=frame.t;seek.setAttribute("aria-valuetext",frame.t+" 秒");
    $("#timeline i").style.left=Math.min(99.9,frame.t/total*100)+"%";
    $("#stat-q").textContent=dirs.reduce((n,d)=>n+frame.queue[d],0);
    $("#stat-f").textContent=frame.totals.arrived+" / "+frame.totals.passed;
    $("#stat-w").textContent=fnum(frame.totals.wait,1);
    $("#stat-s").textContent=frame.totals.stops;
    $("#step").disabled=frame.t>=total;
  }
  function timeline() {
    const bars=[];
    for(const frame of frames().slice(1)) {
      const old=bars[bars.length-1];
      if(old?.phase===frame.phase&&old.stage===frame.stage)old.time+=dt;
      else bars.push({phase:frame.phase,stage:frame.stage,time:dt});
    }
    $("#timeline").innerHTML=bars.map(({phase,stage,time})=>'<span style="flex:'+time+';background:'+stageColor(phase,stage)+'" title="P'+(phase+1)+' '+stages[stage]+' '+time+'秒"></span>').join('')+'<i></i>';
    if(!compact){
      const colors=["#2563b8","#4096ac","#865cb6","#be853a"];
      $("#queue-legend").innerHTML=dirs.map((d,i)=>'<span class="phase-chip" style="border-left:3px solid '+colors[i]+'">'+names[d]+'进口</span>').join('')+' · 测试种子 '+config.seed+' · 前 '+config.warmup+' 秒预热';
      $("#queue-chart").innerHTML=lineChart(dirs.map((d,i)=>({color:colors[i],values:frames().map(f=>f.queue[d])})),"仿真时间 / s");
    }
  }
  function pause() {playing=false;last=null;cancelAnimationFrame(loop);btn.textContent=t>=total?"↻ 重播":"▶ 继续";}
  const tick=now=>{
    if(last!==null)t=Math.min(total,t+Math.min(now-last,140)*speed/1000);
    last=now;
    if(t>=total)pause();
    display();
    if(playing)loop=requestAnimationFrame(tick);
  };
  btn.onclick=()=>{if(playing){pause();display();return;}if(t>=total)t=0;playing=true;last=null;btn.textContent="Ⅱ 暂停";loop=requestAnimationFrame(tick);};
  $("#step").onclick=()=>{pause();t=Math.min(total,(Math.floor(t/dt)+1)*dt);display();if(t>=total)pause();};
  $("#reset").onclick=()=>{t=0;pause();btn.textContent="▶ 开始";display();};
  seek.oninput=()=>{t=+seek.value;pause();display();};
  $("#speed").onchange=e=>{speed=parseInt(e.target.value,10);};
  $("#method").onchange=e=>{method=e.target.value;timeline();display();};
  if(!compact)$("#view").onclick=e=>{view=!view;e.target.setAttribute("aria-pressed",String(view));display();};
  if(onArchive)$("#archive-replay").onclick=()=>onArchive(replay);
  const resize=new ResizeObserver(()=>display());resize.observe(canvas);
  timeline();display();
  return ()=>{pause();resize.disconnect();};
}

export function comparison(root,replay) {
  const keys=Object.keys(replay.runs), config=replay.config;
  const desc=esc(config.name)+" · "+config.phases.length+" 相位 · 测试种子 "+config.seed+" · "+config.duration+" 秒（前 "+config.warmup+" 秒预热）";
  const table='<table><thead><tr><th>指标</th>'+keys.map(k=>'<th>'+label[k]+'</th>').join('')+(keys.includes("q")?'<th>Q − 固定</th>':'')+'</tr></thead><tbody>'+
    metrics.map(([k,name,unit])=>'<tr><th scope="row">'+name+(unit?" · "+unit:"")+'</th>'+keys.map(m=>'<td class="num">'+fnum(replay.runs[m].metrics[k])+'</td>').join('')+(keys.includes("q")?'<td class="num">'+fnum(replay.runs.q.metrics[k]-replay.runs.fixed.metrics[k])+'</td>':'')+'</tr>').join('')+'</tbody></table>';
  const color={fixed:"#235bb0",q:"#63a0e8",dqn:"#865cb6"};
  const charts=[["avgQueue","平均排队 · 辆"],["avgWait","平均等待 · 秒/辆"],["avgStops","平均停车 · 次/辆"],["passed","通过停止线 · 辆"]].map(([k,name])=>{
    const max=Math.max(1,...keys.map(m=>replay.runs[m].metrics[k]));
    return '<div class="stat"><small>'+name+'</small><div class="algo-bars">'+keys.map(m=>'<div><span class="small">'+label[m]+' · '+fnum(replay.runs[m].metrics[k])+'</span><div class="bar" style="width:'+100*replay.runs[m].metrics[k]/max+'%;background:'+color[m]+'"></div></div>').join('')+'</div></div>';
  }).join('');
  root.innerHTML='<section class="card"><div class="card-head"><div><h2>同条件测试指标</h2><p>'+desc+'</p></div><span class="badge">'+esc(replay.engine)+'</span></div><div class="table-wrap">'+table+'</div><p>等待和停车按测量段内出现过的所有车辆平均，含期末未完成车辆。放行以通过停止线为准。入口到达序列在各策略间配对。</p></section>'+
    '<section class="card"><h2>指标对照</h2><div class="stats">'+charts+'</div></section>'+
    '<section class="card"><h2>总队列变化</h2><p>'+keys.map(k=>'<span class="phase-chip" style="border-left:3px solid '+color[k]+'">'+label[k]+'</span>').join('')+'</p>'+lineChart(keys.map(k=>({color:color[k],values:replay.runs[k].frames.map(f=>dirs.reduce((n,d)=>n+f.queue[d],0))})),"仿真时间 / s")+'</section>';
}

