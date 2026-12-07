import {dirs,names,turns,drawMap,phaseColors,stageColor} from "./map.js";
import {escapeHtml as esc} from "./academy.js";

export const numField = (label, path, value, min, max, step=1) => '<label class="field"><span>'+label+'</span><input type="number" data-config="'+path+'" value="'+esc(value)+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>';
const clone = v => JSON.parse(JSON.stringify(v));
const moveName = m => names[m[0]]+turns[m[1]];
const numeric = (x,lo,hi,int=false)=>typeof x==="number"&&Number.isFinite(x)&&x>=lo&&x<=hi&&(!int||Number.isInteger(x));
const moves = dirs.flatMap(d=>Object.keys(turns).map(t=>d+t));
export function configErrors(c) {
  const errors=[], covered=new Set();
  const check=(v,lo,hi,label,int=false)=>{if(!numeric(v,lo,hi,int))errors.push(label+"应在 "+lo+"–"+hi+" 内"+(int?"，并为整数":""));};
  if (!c || !Array.isArray(c.phases) || c.phases.length<2 || c.phases.length>6) return ["需有 2–6 个相位"];
  for(const [i,p] of c.phases.entries()) {
    const label="相位 "+(i+1)+" ";
    if(typeof p.name!=="string"||!p.name.trim()||p.name.length>48)errors.push(label+"需有 1–48 字的名称");
    check(p.min,1,120,label+"最小绿灯",true);
    check(p.max,p.min,180,label+"最大绿灯",true);
    check(p.fixed,p.min,p.max,label+"固定绿灯",true);
    if(!Array.isArray(p.moves)||!p.moves.length||new Set(p.moves).size!==p.moves.length||p.moves.some(m=>!moves.includes(m))) {
      errors.push(label+"需配置有效且不重复的放行流向");
      continue;
    }
    p.moves.forEach(m=>covered.add(m));
    for(const [j,a] of p.moves.entries()) for(const b of p.moves.slice(j+1)) {
      const opposite=Math.abs(dirs.indexOf(a[0])-dirs.indexOf(b[0]))===2;
      if(a[0]!==b[0]&&(!opposite||((a[1]==="L")!==(b[1]==="L"))))errors.push(label+moveName(a)+"与"+moveName(b)+"冲突");
    }
  }
  for(const d of dirs) {
    const a=c.approaches[d], label=names[d]+"进口";
    check(a.lanes,1,4,label+"车道数",true);check(a.length,40,250,label+"车道长",true);
    check(a.rate,0,3600,label+"到达率");check(a.speed,10,65,label+"车速");
    let total=0;
    for(const [t,n] of Object.entries(turns)){
      check(a.turns[t],0,100,label+n+"比例");total+=a.turns[t];
      if(a.rate>0 && a.turns[t]>0&&!covered.has(d+t))errors.push("未覆盖流向："+label+n);
    }
    if(Math.abs(total-100)>1e-6)errors.push(label+"转向比例之和须为 100%");
  }
  check(c.duration,30,1200,"仿真时长",true);check(c.warmup,0,c.duration-1,"预热时长",true);
  check(c.yellow,1,12,"黄灯",true);check(c.allRed,1,12,"全红",true);
  check(c.seed,0,2147483647,"测试种子",true);
  if(![.5,1].includes(c.dt??1))errors.push("仿真步长须为 0.5 或 1 秒");
  for(const key of ["queue","wait","stop","flow","switch"])check(c.weights[key],0,20,key+" 权重");
  for(const [key,min,max,int] of [["episodes",1,500,true],["alpha",.001,1],["gamma",0,1],["epsilon",0,1],["decay",.5,1],["trainSeed",0,2147483647,true]])check(c.train[key],min,max,key+" 参数",int);
  if(c.seed>=c.train.trainSeed && c.seed<c.train.trainSeed+c.train.episodes)errors.push("测试种子落入训练区间，请改用独立种子");
  return errors;
}

const envKeys=["approaches","phases","yellow","allRed","duration","warmup","weights"];
function stable(x) {
  if(Array.isArray(x)) return x.map(stable);
  if(x&&typeof x==="object")return Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])]));
  return x;
}
export function compatible(a,b) {
  return !!a&&!!b&&envKeys.every(k=>JSON.stringify(stable(a[k]))===JSON.stringify(stable(b[k])))&&(a.dt??1)===(b.dt??1);
}
export function bindFields(root,c,changed) {
  for(const el of root.querySelectorAll("[data-config]")) {
    el.addEventListener("input",()=>{
      const path=el.dataset.config.split("."),key=path.pop();
      const parent=path.reduce((data,p)=>data[p],c);
      parent[key]=el.type==="number"?el.valueAsNumber:el.tagName==="SELECT"?Number(el.value):el.value;
      changed();
    });
  }
}
function notice(errors) {
  return errors.length?'<div class="notice error"><b>还不能运行</b><ul>'+errors.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></div>':'<div class="notice">覆盖、冲突和时长检查均已通过。</div>';
}

let phaseIndex=0, custom=false;
export function mountEditor(root, initial, presets, hooks) {
  let c=initial,cancel=()=>{},timer=null;
  custom=custom||c.phases.length>4;
  function render() {
    cancel();
    phaseIndex=Math.min(phaseIndex,c.phases.length-1);
    root.innerHTML='<div class="grid"><div class="stack">'+
      '<section class="card"><div class="card-head"><h2>相位数与方案</h2><span class="badge">教学参数</span></div><div class="actions" id="preset-buttons">'+[2,3,4,"自定义"].map(n=>'<button type="button" data-preset="'+n+'" aria-pressed="'+(n==="自定义"?custom:!custom&&n===c.phases.length)+'">'+(typeof n==="number"?n+" 相位":n)+'</button>').join('')+'</div>'+
      (custom?'<div class="fields"><label class="field"><span>自定义相位数</span><select id="phase-count">'+[2,3,4,5,6].map(n=>'<option '+(n===c.phases.length?"selected":"")+'>'+n+'</option>').join('')+'</select></label></div>':'')+
      '<div class="fields"><label class="field"><span>方案名称</span><input data-config="name" maxlength="72" value="'+esc(c.name)+'"></label>'+numField("黄灯（秒）","yellow",c.yellow,1,12)+numField("全红（秒）","allRed",c.allRed,1,12)+'</div></section>'+
      '<section class="card"><h2>进口与交通需求</h2><p>以百分比为转向开关。设为 0 表示关闭；有流量的进口须由相位覆盖。</p>'+
      '<div class="table-wrap"><table><thead><tr><th>进口</th><th>车道</th><th>长度 m</th><th>到达率 辆/h</th><th>速度 km/h</th><th>左 %</th><th>直 %</th><th>右 %</th></tr></thead><tbody>'+dirs.map(d=>{const a=c.approaches[d],pre="approaches."+d+".";return '<tr><th scope="row">'+names[d]+'</th>'+[["车道","lanes",1,4],["长度","length",40,250],["到达率","rate",0,3600],["车速","speed",10,65],["左转","turns.L",0,100],["直行","turns.S",0,100],["右转","turns.R",0,100]].map(([label,key,min,max])=>'<td>'+numField(names[d]+label,pre+key,key.startsWith("turns.")?a.turns[key[key.length-1]]:a[key],min,max,["rate","speed"].includes(key)?"any":1)+'</td>').join('')+'</tr>';}).join('')+'</tbody></table></div>'+
      '<div class="fields">'+numField("测试种子","seed",c.seed,0,2147483647)+numField("仿真（秒）","duration",c.duration,30,1200)+numField("预热（秒）","warmup",c.warmup,0,1199)+'<label class="field"><span>步长（秒）</span><select data-config="dt"><option '+((c.dt??1)===1?"selected":"")+'>1</option><option '+(c.dt===.5?"selected":"")+'>0.5</option></select></label></div></section>'+
      '<div class="stack" id="phases">'+c.phases.map((p,i)=>'<section class="card phase-card '+(i===phaseIndex?"selected":"")+'" data-card="'+i+'"><div class="card-head"><h3>相位 '+(i+1)+'</h3><div class="actions"><button data-preview="'+i+'">预览</button><button data-shift="'+i+',-1" '+(i===0?"disabled":"")+' aria-label="相位 '+(i+1)+' 上移">↑</button><button data-shift="'+i+',1" '+(i===c.phases.length-1?"disabled":"")+' aria-label="相位 '+(i+1)+' 下移">↓</button></div></div>'+
        '<div class="fields"><label class="field"><span>相位名称</span><input data-config="phases.'+i+'.name" maxlength="48" value="'+esc(p.name)+'"></label>'+numField("最小绿灯 秒","phases."+i+".min",p.min,1,120)+numField("最大绿灯 秒","phases."+i+".max",p.max,1,180)+numField("固定绿灯 秒","phases."+i+".fixed",p.fixed,1,180)+'</div>'+
        '<div class="move-grid">'+dirs.map(d=>'<fieldset><legend>'+names[d]+'进口</legend>'+Object.entries(turns).map(([t,name])=>'<label><input type="checkbox" data-move="'+i+','+d+t+'" '+(p.moves.includes(d+t)?"checked":"")+'>'+name+'</label>').join('')+'</fieldset>').join('')+'</div><p class="phase-summary" data-phase-summary="'+i+'"></p></section>').join('')+'</div></div>'+
      '<div class="stack"><section class="card map-card"><div class="card-head"><h2>相位预览</h2><button id="preview-cycle">轮转预览</button></div><div class="map-panel"><canvas id="preview-map"></canvas><div class="map-overlay"><span class="map-tag" id="preview-tag"></span></div></div><div class="map-controls"><div id="preset-timeline"></div><p>时间轴为固定配时的一周期。黄色与红色段分别是黄灯和全红。</p></div></section>'+
      '<section class="card stack"><h2>方案检查</h2><div id="config-check" aria-live="polite"></div><div class="phase-summary" id="compat"></div><div class="actions"><button id="save-plan" class="primary">保存方案</button><button id="export-config">导出配置 JSON</button></div><label class="field"><span>导入配置 JSON</span><input id="config-import" type="file" accept=".json,application/json"></label><a class="text-link" href="#python">设置 Python 训练 →</a></section>'+
      '<section class="card"><h2>状态与动作</h2><p id="state-space"></p><p>最小绿灯前与切换期间只允许保持。达到最大绿灯后按列表顺序切换。其他时刻可申请任一非当前相位。</p><p>冲突检查使用教学矩阵。同进口可共放；对向只允许保护左转配对或直右组合；相邻进口互斥。</p></section></div></div>';
    const canvas=root.querySelector("canvas");
    const preview=(stage="green",show=phaseIndex,seconds=null)=>{
      const safe=clone(c);
      for(const d of dirs)if(!numeric(safe.approaches[d].lanes,1,4,true))safe.approaches[d].lanes=1;
      const frame={stage,phase:show,vehicles:[]};
      drawMap(canvas,safe,frame,{preview:true});
      root.querySelector("#preview-tag").textContent="P"+(show+1)+" "+c.phases[show].name+" · "+({green:"绿灯",yellow:"黄灯",all_red:"全红"}[stage])+(seconds===null?"":" · "+seconds+" s");
    };
    const stop=()=>{clearInterval(timer);timer=null;const b=root.querySelector("#preview-cycle");if(b)b.textContent="轮转预览";};
    const segments=()=>c.phases.flatMap((p,i)=>[[i,"green",p.fixed],[i,"yellow",c.yellow],[i,"all_red",c.allRed]]);
    const resize=new ResizeObserver(()=>{if(!timer)preview();});resize.observe(canvas);
    cancel=()=>{clearInterval(timer);timer=null;resize.disconnect();};
    function update() {
      stop();
      const errors=configErrors(c);
      root.querySelector("#config-check").innerHTML=notice(errors);
      root.querySelector("#save-plan").disabled=errors.length>0;
      root.querySelector("#export-config").disabled=errors.length>0;
      root.querySelector("#preview-cycle").disabled=errors.length>0;
      root.querySelector("#compat").textContent=hooks.compat(c);
      root.querySelector("#state-space").textContent="当前 "+c.phases.length+" 个相位队列分箱。Q 表每行 "+(c.phases.length+1)+" 个动作值（保持 + "+c.phases.length+" 个目标相位）。";
      for(const [i,p] of c.phases.entries())root.querySelector('[data-phase-summary="'+i+'"]').textContent=p.moves.map(moveName).join("、")+" · 黄灯 "+c.yellow+" 秒 · 全红 "+c.allRed+" 秒";
      const s=segments(),total=s.reduce((n,v)=>n+v[2],0);
      root.querySelector("#preset-timeline").innerHTML=total>0&&s.every(v=>v[2]>0)?'<div class="time-track">'+s.map(([i,stage,sec])=>'<span style="flex:'+sec+';background:'+stageColor(i,stage)+'" title="P'+(i+1)+' '+sec+'秒"></span>').join('')+'</div><div class="phase-summary">'+c.phases.map((p,i)=>'<span class="phase-chip" style="border-left:3px solid '+phaseColors[i]+'">P'+(i+1)+' '+p.fixed+'s</span>').join('')+' · 周期 '+total+' s</div>':'<p>请检查灯时。</p>';
      preview();hooks.change(c);
    }
    bindFields(root,c,update);
    root.querySelectorAll("[data-preset]").forEach(b=>b.onclick=()=>{
      const value=b.dataset.preset;custom=value==="自定义";
      if(!custom){const next=clone(presets[Number(value)-2]);next.train=clone(c.train);next.weights=clone(c.weights);c=next;phaseIndex=0;}
      render();
    });
    const picker=root.querySelector("#phase-count");
    if(picker)picker.onchange=()=>{const n=Number(picker.value);
      if(n<c.phases.length)c.phases.length=n;
      else while(c.phases.length<n)c.phases.push({name:"相位 "+(c.phases.length+1),moves:[],min:6,max:25,fixed:10});
      render();
    };
    root.querySelectorAll("[data-preview]").forEach(b=>b.onclick=()=>{
      phaseIndex=+b.dataset.preview;stop();
      for(const card of root.querySelectorAll("[data-card]"))card.classList.toggle("selected",Number(card.dataset.card)===phaseIndex);
      preview();});
    root.querySelectorAll("[data-shift]").forEach(b=>b.onclick=()=>{
      const [i,step]=b.dataset.shift.split(",").map(Number), j=i+step;
      [c.phases[i],c.phases[j]]=[c.phases[j],c.phases[i]];phaseIndex=j;render();
    });
    root.querySelectorAll("[data-move]").forEach(b=>b.onchange=()=>{
      const [i,m]=b.dataset.move.split(","), p=c.phases[i];
      p.moves=b.checked?[...p.moves,m].sort():p.moves.filter(x=>x!==m);
      phaseIndex=+i;for(const card of root.querySelectorAll("[data-card]"))card.classList.toggle("selected",Number(card.dataset.card)===phaseIndex);update();
    });
    root.querySelector("#preview-cycle").onclick=()=>{
      if(timer){stop();preview();return;}
      const seg=segments();let i=0,sec=0;
      const tick=()=>{const [phase,stage,duration]=seg[i];preview(stage,phase,duration-sec);
        if(++sec>=duration){i=(i+1)%seg.length;sec=0;}};
      timer=setInterval(tick,1000);root.querySelector("#preview-cycle").textContent="暂停轮转";tick();
    };
    root.querySelector("#save-plan").onclick=()=>hooks.save(clone(c));
    root.querySelector("#export-config").onclick=()=>hooks.export(c);
    root.querySelector("#config-import").onchange=async e=>{
      try{const next=JSON.parse(await e.target.files[0].text()), e2=configErrors(next);if(e2.length)throw new Error(e2.join("；"));c=next;custom=true;phaseIndex=0;render();}
      catch(error){hooks.error("配置导入失败。"+error.message);}
    };
    update();
  }
  render();
  return ()=>cancel();
}

