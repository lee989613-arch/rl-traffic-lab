import {parseMetricsCsv,csvTable} from "./metrics-csv.js";
import {mountAcademy,lessons,escapeHtml as esc} from "./academy.js";
import {mountEditor,configErrors,compatible,numField,bindFields} from "./config.js";
import {comparison,player,validateReplay,label,metrics,fnum} from "./replay.js";
import {lineChart} from "./map.js";
import {records,updateRecord,downloadJson,download,readLocal,writeLocal} from "./store.js";

const links=[
  ["overview","学习总览","M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z"],
  ["academy","RL 算法学院","M3 5c4-1 7 0 9 2v14c-3-2-6-3-9-2z M21 5c-4-1-7 0-9 2v14c3-2 6-3 9-2z"],
  ["phases","交叉口与相位编辑器","M8 3v5H3m13-5v5h5M3 16h5v5m13-5h-5v5 M10 12h4m-2-2v4"],
  ["lab","动画仿真实验室","M3 4h18v14H3z M9 22h6 M10 8l5 3-5 3z"],
  ["python","Python 代码与训练","m8 6-6 6 6 6m8-12 6 6-6 6M14 3l-4 18"],
  ["archive","结果对比及实验档案","M3 3v18h18 M7 17v-4m5 4V8m5 9V4"]
];
const icons=Object.fromEntries(links.map(([id,,path])=>[id,'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>']));
const nav=document.querySelector("#navigation"), main=document.querySelector("main");
const $=id=>document.getElementById(id);
const navButton=$("nav-toggle");
navButton.onclick=()=>{const open=nav.classList.toggle("open");navButton.setAttribute("aria-expanded",String(open));};
nav.innerHTML=links.map(([id,title])=>'<a class="nav-link" href="#'+id+'">'+icons[id]+title+'</a>').join('');
let presets,demo,config,replay,ready=false,live=false,cancelPage=()=>{}, toastTimer, busy=false, lastOperation="", pageEpoch=0, lastSaved="";
const course=readLocal("course",{}), stash=readLocal("plans",[]);

function toast(message) {
  clearTimeout(toastTimer);const el=$("toast");el.textContent=message;el.classList.add("show");
  toastTimer=setTimeout(()=>el.classList.remove("show"),4400);
}
function local(key,value) {try{writeLocal(key,value);}catch{toast("浏览器存储不可用，请导出文件保存。");}}
const activePage=()=>links.some(([route])=>route===location.hash.slice(1))?location.hash.slice(1):"overview";
const copy=v=>JSON.parse(JSON.stringify(v));
function useConfig(c) {config=c;local("config",c);}
function savePlan(c) {
  if(configErrors(c).length){toast("请先完成配置检查。");return;}
  const i=stash.findIndex(p=>p.name===c.name);
  if(i>=0)stash[i]=copy(c);else stash.unshift(copy(c));
  local("plans",stash);toast("已保存相位方案："+c.name);
}
const exportConfig=(c=config)=>downloadJson("config.json",c);
const exportReplay=(r=replay)=>downloadJson("replay.json",r);
function page(title,lead,over="",action="") {
  return '<div class="page-head"><div>'+(over?'<p class="eyebrow">'+over+'</p>':'')+'<h1>'+title+'</h1><p>'+lead+'</p></div>'+(action?'<div class="actions">'+action+'</div>':'')+'</div>';
}
function routeLink(id,title,type="button") {return '<a class="'+type+'" href="#'+id+'">'+title+'</a>';}
function compatibility(c=config) {
  if(!replay?.runs.q)return "当前回放尚无 Q-learning 模型。";
  if(!compatible(c,replay.config))return "当前配置与已打开回放的 Q-learning 策略不兼容。改动已进入导出配置，须重新训练。";
  if(c.seed!==replay.config.seed)return "环境与回放的策略设置一致，测试种子已变更。请重新评估后比较。";
  if(JSON.stringify(c.train)!==JSON.stringify(replay.config.train))return "训练参数已变更。当前回放仍对应原训练参数。";
  return "当前环境、奖励和回放配置一致。";
}
function overview() {
  const completed=Object.values(course).filter(x=>x===true).length;
  const route=[
    ["academy","学懂 RL 基础","从状态、动作到 Q 表更新"],
    ["phases","配置交叉口相位","检查放行流向、冲突与灯时"],
    ["python","运行 Python 训练","生成模型、奖励和评估快照"],
    ["lab","回放信号与车辆","核对排队、等待和放行"],
    ["archive","比较并存档","在同一测试种子下解释差异"]
  ];
  main.innerHTML=page("学习总览","从强化学习概念出发，配置一个四进口路口，用 Python 训练并评估信号控制。","智慧交通 / 强化学习",routeLink("academy","开始学习 →","button primary"))+
    '<div class="grid"><div id="overview-map"></div><div class="stack"><section class="card"><div class="card-head"><div><h2>学习路线</h2><p>依次完成五个练习环节</p></div></div>'+route.map(([id,title,desc])=>'<a class="route-item" href="#'+id+'"><span class="route-icon">'+icons[id]+'</span><span><strong>'+title+'</strong><small>'+desc+'</small></span><span>›</span></a>').join('')+'</section>'+
    '<section class="card"><div class="card-head"><h2>章节进度</h2><span class="badge">'+completed+' / '+lessons.length+'</span></div><div class="progress" role="progressbar" aria-label="已通过章节" aria-valuemin="0" aria-valuemax="'+lessons.length+'" aria-valuenow="'+completed+'"><span style="width:'+100*completed/lessons.length+'%"></span></div><p>答对随堂题后，进度保存在此浏览器。</p>'+routeLink("academy","继续课程 →","text-link")+'</section></div></div>'+
    '<section class="section"><h2 class="section-title">快速进入</h2><div class="cards">'+[
      ["phases","选择相位数","载入 2、3、4 相位预设或从现有方案自定义。"],
      ["python","训练并导出","用本地 Python 运行 Q-learning，生成独立测试数据。"],
      ["archive","看对比结果","核对 Python 评估的队列、等待、停车与放行。"]
    ].map(([id,title,desc])=>'<a class="card quick" href="#'+id+'"><span class="shortcut-icon">'+icons[id]+'</span><div><h3>'+title+'</h3><p>'+desc+'</p></div></a>').join('')+'</div></section>';
  const dt=replay.config.dt??1;
  return player($("overview-map"),replay,{compact:true,initial:Math.floor(Math.min(44,replay.config.duration)/dt)*dt});
}
function lab() {
  main.innerHTML=page("动画仿真实验室","根据 Python 快照回放车辆、信号和队列。可拖动时间轴，核对黄灯及全红过渡。","交通回放",routeLink("phases","编辑相位","button")+'<button id="replay-export">导出回放 JSON</button>')+
    '<div class="grid"><div id="full-player"></div><div class="stack"><section class="card"><div class="card-head"><h2>回放来源</h2><span class="badge">'+(replay===demo?"教学预置":"已载入")+'</span></div><p>'+esc(replay.config.name)+' · '+replay.config.phases.length+' 相位 · 测试种子 '+replay.config.seed+'</p><label class="field"><span>导入 Python replay.json</span><input type="file" id="replay-import" accept=".json,application/json"></label><p id="import-status" role="status"></p><button id="demo-restore">载入教学回放</button></section>'+
    '<section class="card"><h2>对照当前配置</h2><p>'+esc(compatibility())+'</p><p>回放使用随文件保存的相位、流量与信号约束。要用编辑后的方案，请运行 Python 后导入新文件。</p>'+routeLink("python","进入 Python 实验 →","text-link")+'</section><section class="card"><h2>观察任务</h2><p>暂停在一次黄灯或全红。用单步验证放行累计数，再比较绿灯期间的队列消散。</p></section></div></div>';
  $("replay-export").onclick=()=>exportReplay();
  $("demo-restore").onclick=()=>{replay=demo;render();};
  $("replay-import").onchange=async e=>{
    const status=$("import-status"),file=e.target.files[0];if(!file)return;
    try{if(file.size>100*1024*1024)throw new Error("文件超过 100 MB");replay=validateReplay(JSON.parse((await file.text()).replace(/^\uFEFF/,"")));render();toast("已载入 "+file.name);}
    catch(error){status.textContent="导入失败。"+error.message;status.className="notice error";}
  };
  return player($("full-player"),replay,{onArchive:saveRun});
}

const trainFields = [["训练回合","episodes",1,500,1],["学习率 α","alpha",.001,1,.001],["折扣 γ","gamma",0,1,.01],["探索 ε","epsilon",0,1,.01],["ε 衰减","decay",.5,1,.001],["训练起始种子","trainSeed",0,2147483647,1]];
const weightFields=[["排队 wq","queue"],["等待 ww","wait"],["停车 ws","stop"],["通行 wf","flow"],["切换 wc","switch"]];
const snippets=[
  ["1. 环境建模","配置确定绿灯、冲突矩阵和可服务的交通需求。","from traffic_lab.config import preset\nfrom traffic_lab.simulator import TrafficEnv, fixed_action\n\nenv = TrafficEnv(preset(2))\nstate = env.reset(seed=2026)\nstate, reward, done, frame = env.step(fixed_action(env), snapshot=True)","simulator.py"],
  ["2. Q-learning 训练","训练按不同种子推进环境，不生成动画帧。","python -m traffic_lab train --config config.json --out out","experiments.py"],
  ["3. 独立评估","模型配置相同，测试种子从训练种子区间外选择。","python -m traffic_lab evaluate --config config.json --model out/model.json --out out","__main__.py"],
  ["4. 绘图与回放","out 目录中的 replay.json 导入动画实验室。指定 --plot 同时生成 Matplotlib PNG。","python -m pip install -r requirements-plot.txt\npython -m traffic_lab evaluate --config config.json --model out/model.json --out out --plot",null],
  ["进阶 · PyTorch DQN","可选命令行教学实现，含经验回放、目标网络与合法动作掩码。页面只显示导入的真实 DQN 评估数据。","python -m pip install -r requirements-dqn.txt\npython -m traffic_lab.dqn --preset 2 --episodes 60 --out out/dqn","dqn.py"]
];

function python() {
  main.innerHTML=page("Python 代码与训练","从车辆环境的 reset / step 到训练与独立评估。修改配置后，用本地 Python 重新计算。","可复现实验",'<a class="button primary" href="./rl-traffic-lab-python.zip" download>下载 Python 项目 ↓</a>')+
    '<div class="grid"><div class="stack"><section class="card"><div class="card-head"><h2>Q-learning 训练参数</h2><span class="badge" id="run-config"></span></div><div class="fields">'+trainFields.map(([name,k,l,h,s])=>numField(name,"train."+k,config.train[k],l,h,s)).join('')+'</div><p>训练按起始种子连续取样；测试用交叉口编辑器里的独立种子。</p></section>'+
    '<section class="card"><h2>奖励权重</h2><div class="fields">'+weightFields.map(([name,k])=>numField(name,"weights."+k,config.weights[k],0,20,.05)).join('')+'</div><p>排队数和步内等待车秒分别除以 10，停车和放行事件数分别除以 4。发起切换时 C=1。</p><div id="reward-preview" class="formula"></div><p>这里仅预览单步公式。历史回放和评估指标继续使用运行时保存的权重。</p></section>'+
    '<section class="card"><h2>执行实验</h2><div id="run-check" class="section" aria-live="polite"></div><div class="actions section"><button id="run-comparison" class="primary">训练并测试</button><button id="run-fixed">只跑固定配时</button><button id="export-run-config">导出 config.json</button></div><p id="run-log" role="status"></p><p id="execution-hint"></p></section>'+
    '<section class="card"><h2>Episode 奖励曲线</h2>'+(replay.training?'<p>已打开的回放 · '+esc(replay.config.name)+' · '+replay.training.rewards.length+' 回合</p>'+lineChart([{values:replay.training.rewards,color:"#2563b8"}],"Episode"):'<p>此回放没有训练记录。导入对比实验后可看曲线。</p>')+'</section></div>'+
    '<div class="stack"><section class="card"><h2>本地运行</h2><p>解压项目后，在项目目录运行。核心仿真、训练与本地网页需要 Python 3.10+。</p><pre><code>python -m traffic_lab.server\n# 打开 http://127.0.0.1:8765\n\n# 或在命令行生成全套结果\npython -m traffic_lab run --config config.json --out out</code></pre><p>在 Sites 中，导出配置后运行命令，再导入 out/replay.json。</p><a class="text-link" href="./guide.md" download>下载操作说明与 API 格式 ↓</a></section>'+
    '<section class="card stack"><h2>代码路线</h2>'+snippets.map(([title,text,code,file])=>'<details><summary>'+title+'</summary><p>'+text+'</p><pre><code>'+esc(code)+'</code></pre>'+(file?'<p><a class="text-link" href="./source/'+file+'" download>下载 '+file+' ↓</a></p>':'')+'</details>').join('')+'</section>'+
    '<section class="card"><h2>排查与练习</h2><p>出现未覆盖流向时，关掉对应转向需求或增加合法的放行相位。模型不兼容时重新训练。</p><p>固定需求、相位和测试种子，只降低探索率，再比较训练曲线及评估指标。</p></section></div></div>';
  const refresh=()=>{
    useConfig(config);const e=configErrors(config), w=config.weights;
    $("run-config").textContent=config.phases.length+" 相位";
    $("run-check").className="section notice"+(e.length?" error":"");
    $("run-check").textContent=e.length?e.join("；"):compatibility();
    $("run-comparison").disabled=busy||!live||!!e.length;$("run-fixed").disabled=busy||!live||!!e.length;$("export-run-config").disabled=!!e.length;
    $("reward-preview").textContent="示例 6 辆排队、6 车秒、1 次停车、2 辆放行、1 次切换 → r = "+fnum(-w.queue*.6-w.wait*.6-w.stop*.25+w.flow*.5-w.switch,4);
    $("execution-hint").textContent=live?"本地 Python API 已连接，训练不含动画渲染。":"当前为 Sites 静态部署。请启动本地 Python 或在命令行运行，再导入实际回放。";
    $("run-log").textContent=busy?"Python 正在计算，请稍候…":lastOperation;
  };
  bindFields(main,config,refresh);refresh();
  $("export-run-config").onclick=()=>exportConfig();
  $("run-comparison").onclick=()=>run("compare",refresh);
  $("run-fixed").onclick=()=>run("fixed",refresh);
}
async function run(mode,refresh) {
  if(busy||!live||configErrors(config).length)return;
  busy=true;lastOperation="";refresh();
  try{
    const response=await fetch("./api/experiment",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({mode,config})});
    const data=await response.json();if(!response.ok)throw new Error(data.error||"Python 请求失败");
    replay=validateReplay(data);
    lastOperation="Python 计算完成。已载入回放，可进入动画实验室或对比页。";
    toast(lastOperation);
  } catch(error){lastOperation="运行失败。"+error.message;toast(lastOperation);}
  finally{busy=false;if(activePage()==="python")render();}
}
function csv(r) {
  const keys=Object.keys(r.runs.fixed.metrics);
  return "\uFEFF"+["method,test_seed,"+keys.join(","),...Object.entries(r.runs).map(([k,results])=>[k,r.config.seed,...keys.map(x=>results.metrics[x])].join(","))].join("\r\n");
}
function markdown(r,note="") {
  const methods=Object.keys(r.runs);
  return ["# "+r.config.name,"","- 引擎："+r.engine,"- 相位数："+r.config.phases.length,"- 测试种子："+r.config.seed,"- 仿真 / 预热："+r.config.duration+" / "+r.config.warmup+" 秒","- 奖励权重："+JSON.stringify(r.config.weights),"- 训练："+(r.training?JSON.stringify(r.training.parameters):"无"),"",
    "| 指标 | "+methods.map(k=>label[k]).join(" | ")+" |","| --- | "+"--- | ".repeat(methods.length),...metrics.map(([k,name,unit])=>"| "+name+" "+unit+" | "+methods.map(m=>fnum(r.runs[m].metrics[k])).join(" | ")+" |"),"","## 实验结论","",note||"待记录。",""].join("\n");
}
async function saveRun(r=replay) {
  try{
    const id=window.crypto?.randomUUID?.()??String(Date.now());
    const note=$("experiment-note")?.value||"";
    await updateRecord({id,date:new Date().toISOString(),name:r.config.name,replay:r,note});
    lastSaved=r.config.name;toast("已保存实验参数、指标和回放。");
    if(activePage()==="archive")render();
  }catch(error){toast("保存失败。"+error.message);}
}
function archive() {
  const epoch=pageEpoch;
  const notes=readLocal("notes",{algorithm:"",question:"",conclusion:""});
  main.innerHTML=page("结果对比及实验档案","保持路口、放行约束和测试到达序列一致，再比较控制策略。记录对照结果与原因。","实验记录",routeLink("lab","回放实验","button")+'<button class="primary" id="save-run">存入档案</button>')+
    '<div class="grid"><div class="stack" id="comparison"></div><div class="stack"><section class="card stack"><h2>导出本次实验</h2><div class="actions"><button id="out-csv">CSV 指标</button><button id="out-json">JSON 回放</button><button id="out-md">Markdown 记录</button></div><label class="field"><span>本次实验结论</span><textarea id="experiment-note" rows="3" placeholder="记录同一测试种子下的指标差异。">'+esc(notes.conclusion)+'</textarea></label></section>'+
    '<section class="card stack"><h2>实验档案</h2><p>数据保存在当前浏览器。'+(lastSaved?" 最近保存："+esc(lastSaved):"")+'</p><div class="stack" id="history"><p>正在读取…</p></div></section>'+
    '<section class="card stack"><h2>导入指标表</h2><label class="field"><span>选择 metrics.csv</span><input type="file" id="in-csv" accept=".csv,text/csv"></label><p>CSV 仅含汇总指标。完整配置和回放请导入 JSON。</p><div id="csv-view" aria-live="polite"></div></section><section class="card stack"><h2>相位方案</h2><div class="stack">'+(stash.length?stash.map((p,i)=>'<div class="record"><h3>'+esc(p.name)+'</h3><div class="actions"><button data-load-plan="'+i+'">打开</button><button data-export-plan="'+i+'">JSON</button><button data-remove-plan="'+i+'">删除</button></div></div>').join(''):'<p>去相位编辑器保存一套方案。</p>')+'</div></section>'+
    '<section class="card stack"><h2>学习笔记</h2><label class="field"><span>算法笔记</span><textarea rows="2" data-note="algorithm">'+esc(notes.algorithm)+'</textarea></label><label class="field"><span>待解决问题</span><textarea rows="2" data-note="question">'+esc(notes.question)+'</textarea></label></section></div></div>';
  comparison($("comparison"),replay);
  const savedCsv=readLocal("metrics-csv",null);
  if(savedCsv)$("csv-view").innerHTML=csvTable(savedCsv.rows,savedCsv.name);
  $("in-csv").onchange=async e=>{
    const file=e.target.files[0], panel=$("csv-view");
    if(!file)return;
    try{
      if(file.size>100000)throw new Error("指标表超过 100 KB");
      const rows=parseMetricsCsv(await file.text());
      local("metrics-csv",{rows,name:file.name});panel.className="";panel.innerHTML=csvTable(rows,file.name);
    }catch(error){panel.className="notice error";panel.textContent=error.message;}
  };
  $("save-run").onclick=()=>saveRun();
  $("out-csv").onclick=()=>download("metrics.csv",csv(replay),"text/csv");
  $("out-json").onclick=()=>exportReplay();
  $("out-md").onclick=()=>download("experiment.md",markdown(replay,$("experiment-note").value));
  $("experiment-note").oninput=e=>{notes.conclusion=e.target.value;local("notes",notes);};
  main.querySelectorAll("[data-note]").forEach(x=>x.oninput=()=>{notes[x.dataset.note]=x.value;local("notes",notes);});
  main.querySelectorAll("[data-load-plan]").forEach(x=>x.onclick=()=>{useConfig(copy(stash[x.dataset.loadPlan]));location.hash="phases";});
  main.querySelectorAll("[data-export-plan]").forEach(x=>x.onclick=()=>exportConfig(stash[x.dataset.exportPlan]));
  main.querySelectorAll("[data-remove-plan]").forEach(x=>x.onclick=()=>{stash.splice(+x.dataset.removePlan,1);local("plans",stash);render();});
  records().then(items=>{
    if(epoch!==pageEpoch)return;
    $("history").innerHTML=items.length?items.map((r,i)=>'<article class="record"><h3>'+esc(r.name)+'</h3><small>'+esc(new Date(r.date).toLocaleString("zh-CN"))+' · 种子 '+r.replay.config.seed+'</small>'+(r.note?'<p>'+esc(r.note)+'</p>':'')+'<div class="actions"><button data-read="'+i+'">打开</button><button data-download="'+i+'">JSON</button><button data-md="'+i+'">记录</button><button data-del="'+i+'">删除</button></div></article>').join(''):'<p>保存一次实验后，档案会出现在这里。</p>';
    main.querySelectorAll("[data-read]").forEach(x=>x.onclick=()=>{const r=items[x.dataset.read];replay=r.replay;notes.conclusion=r.note;local("notes",notes);render();});
    main.querySelectorAll("[data-download]").forEach(x=>x.onclick=()=>exportReplay(items[x.dataset.download].replay));
    main.querySelectorAll("[data-md]").forEach(x=>x.onclick=()=>{const r=items[x.dataset.md];download("experiment.md",markdown(r.replay,r.note));});
    main.querySelectorAll("[data-del]").forEach(x=>x.onclick=async()=>{try{await updateRecord(items[x.dataset.del],true);if(activePage()==="archive")render();}catch(error){toast(error.message);}});
  }).catch(error=>{if(epoch===pageEpoch)$("history").textContent="无法读取档案。"+error.message;});
}

function render() {
  if(!ready)return;
  pageEpoch++;cancelPage();cancelPage=()=>{};
  const id=activePage();$("breadcrumb").textContent=links.find(([key])=>key===id)[1];
  for(const a of nav.querySelectorAll("a")){
    const active=a.hash==="#"+id;a.classList.toggle("active",active);
    if(active)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current");
  }
  if(id==="overview")cancelPage=overview();
  else if(id==="academy"){main.innerHTML=page("RL 算法学院","从智能体、状态和动作读起，动手更新 Q 表，再理解 DQN 的训练目标。","RL 交互课程")+'<div id="academy-body"></div>';mountAcademy($("academy-body"),course,()=>local("course",course),replay);}
  else if(id==="phases"){main.innerHTML=page("交叉口与相位编辑器","编辑放行流向、固定灯时和需求。预览相位轮转并检查冲突。","信号控制",routeLink("python","前往训练 →","button primary"))+'<div id="editor"></div>';cancelPage=mountEditor($("editor"),config,presets,{change:useConfig,save:savePlan,export:exportConfig,compat:compatibility,error:toast});}
  else if(id==="lab")cancelPage=lab();
  else if(id==="python")python();
  else archive();
}
window.addEventListener("hashchange",()=>{
  if(location.hash==="#main"){main.focus();return;}
  nav.classList.remove("open");navButton.setAttribute("aria-expanded","false");render();window.scrollTo(0,0);main.focus({preventScroll:true});
});
const getJson=async path=>{const r=await fetch(path);if(!r.ok)throw new Error(path+" ("+r.status+")");return r.json();};
async function start(){
try{
  [presets,demo]=await Promise.all([getJson("./presets.json"),getJson("./demo.json")]);
  validateReplay(demo);replay=demo;
  const saved=readLocal("config",null);
  config=copy(presets[0]);
  try{if(saved&&!configErrors(saved).length)config=saved;}catch{}
  ready=true;render();
  getJson("./api/health").then(x=>{if(x.engine!=="traffic-q-v1")return;live=true;$("engine-status").textContent="本地 API 已连接";if(activePage()==="python")render();})
    .catch(()=>{}).finally(()=>{if(!live)$("engine-status").textContent="Python JSON 回放";});
}catch(error){main.innerHTML='<p class="notice error">无法载入实验数据。'+esc(error.message)+'</p>';}


}
start();
window.addEventListener("pageshow", event=>{if(event.persisted) location.reload();});
