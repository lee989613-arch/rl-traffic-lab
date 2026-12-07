import {lineChart} from "./map.js";
import {lessonNotes} from "./lesson-notes.js";

const lesson = (name, formula, vars, code, question, options, correct, feedback) =>
  ({name,formula,vars,code,question,options,correct,feedback});

export const lessons = [
 lesson("Agent · 智能体","aₜ ~ π(· | sₜ)",{"aₜ":"本步的动作","π":"选择动作的规则","sₜ":"本步的状态"},"legal = env.actions()\naction = policy(env)\nassert action in legal","本实验里的智能体是什么？",["信号控制器","一辆排队汽车","交通需求生成器"],0,"信号控制器负责选择动作。车辆和需求生成器属于环境。"),
 lesson("Environment · 环境","(sₜ₊₁, rₜ₊₁) ~ p(· | sₜ, aₜ)",{"p":"转移与奖励的概率分布","sₜ₊₁":"下一状态","rₜ₊₁":"执行动作后收到的奖励","sₜ, aₜ":"输入的状态和动作"},"state = env.reset(seed=2026)\nstate, reward, done, frame = env.step(0, snapshot=True)","相同动作在不同回合为什么可能有不同结果？",["采样的车辆到达可能不同","Q 值高时环境会加快车速"],0,"不同到达序列会改变后续队列。"),
 lesson("State · 状态","b(q) = 𝟙[q ≥ 1] + 𝟙[q ≥ 4] + 𝟙[q ≥ 9]",{"q":"队列车辆数","b":"分箱编码 0～3","𝟙":"条件为真取 1，否则取 0"},"def queue_bin(q):\n    return sum(q >= edge for edge in (1, 4, 9))","队列有 6 辆时对应哪个编码？",["1","2","3"],1,"6 同时达到阈值 1 和 4，共计 2。"),
 lesson("Action · 动作","aₜ ∈ A(sₜ)",{"A(sₜ)":"当前的合法动作集合","aₜ":"本步选择的动作","sₜ":"观测状态"},"legal = env.actions()\n# 0 保持；k + 1 请求进入第 k + 1 相位\nassert action in legal","处于黄灯时可以立即强制跳到另一相位吗？",["可以","当前只允许继续过渡"],1,"过渡期间只允许动作 0，让黄灯和全红正常完成。"),
 lesson("Reward · 奖励","r = −wq·q/10 − ww·W/10 − ws·S/4 + wf·F/4 − wc·C",{"q":"当前队列数","W":"本步累计车秒","S":"本步停车事件","F":"本步通过停止线车辆","C":"发起切换时为 1","w":"五项权重"},"r = -wq*q/10 - ww*wait/10 - ws*stops/4\nr += wf*passed/4 - wc*switched","调高通行奖励后的交通指标怎样得到？",["直接按权重比例变化","重新训练后在相同测试条件下测量"],1,"权重变化可能影响动作和交通轨迹，需要重新运行。"),
 lesson("Policy · 策略","π(a|s) = ε/|A| + (1−ε)·𝟙[a = a*]",{"ε":"进入随机探索的概率","A":"合法动作集合","a*":"按固定规则处理并列后得到的贪心动作"},"action = rng.choice(legal) if rng.random() < epsilon else max(legal, key=row.__getitem__)","两个合法动作，ε=0.2 时，非贪心动作的概率？",["0.2","0.1","0.8"],1,"随机分支占 0.2，其中一半选到非贪心动作。"),
 lesson("价值函数","Gₜ = Σₖ γᵏ rₜ₊ₖ₊₁\nQπ(s,a) = Eπ[Gₜ | sₜ=s, aₜ=a]",{"Gₜ":"从当前时刻开始的回报","γ":"折扣因子","k":"未来奖励距当前的步数","Qπ":"遵循策略 π 的动作价值"},"gain = sum(gamma**k * reward for k, reward in enumerate(rewards))","γ=0 时回报包含哪些奖励？",["只含下一次收到的奖励","包含未来所有奖励且权重相同"],0,"γ=0 消除了更远的项。"),
 lesson("MDP · 马尔可夫决策过程","MDP = (S, A, P, R, γ)",{"S":"状态空间","A":"动作空间","P":"转移规律","R":"奖励规律","γ":"折扣因子"},"s = env.reset(seed=2026)\nlegal = env.actions()\nnext_s, r, done, _ = env.step(legal[0])","只有总排队数而看不到当前绿灯方向，会丢失重要信息吗？",["会","不会"],0,"相同队列总量下，当前放行方向不同，合法动作和下一步都可能不同。"),
 lesson("贝尔曼方程","Q*(s,a) = E[r + γ maxₐ′ Q*(s′,a′)]",{"Q*":"最优动作价值","r":"立即奖励","γ":"折扣因子","s′":"下一状态","a′":"在下一状态合法的候选动作"},"target = reward + gamma * max(next_row[a] for a in next_legal)","终止状态的后续价值应取多少？",["0","取本回合最高奖励"],0,"回合已经结束，没有可继续累积的奖励。"),
 lesson("TD · 时序差分","δ = r + γV(s′) − V(s)\nV(s) ← V(s) + αδ",{"δ":"目标与旧估计的差","r":"这一步奖励","V":"状态价值","γ":"折扣因子","α":"向目标移动的比例"},"delta = reward + gamma * next_value - value\nvalue += alpha * delta","α=0.5，TD 误差为 −2，旧估计变化多少？",["增加 1","减少 1","减少 2"],1,"增量为 αδ，即 −1。"),
 lesson("Q-learning","Q(s,a) ← Q(s,a) + α[r + γ maxₐ′ Q(s′,a′) − Q(s,a)]",{"Q(s,a)":"本次要写回的表格单元","α":"学习率","r":"即时奖励","γ":"折扣因子","s′":"下一个状态","a′":"下一个状态的合法动作"},"best = 0 if done else max(q[next_s][a] for a in next_legal)\nq[s][a] += alpha * (r + gamma * best - q[s][a])","更新目标找最大 Q 时应检查什么？",["只检查当前状态","检查下一状态的合法动作"],1,"黄灯、最小绿灯和最大绿灯都可能改变下一状态的动作掩码。"),
 lesson("DQN · 深度 Q 网络","y = r + γ(1−d) maxₐ′ Qθ⁻(s′,a′)\nL = Huber(Qθ(s,a), y)",{"y":"训练目标","r":"即时奖励","γ":"折扣因子","d":"终止标记","θ":"在线网络参数","θ⁻":"目标网络参数","a′":"下一状态合法动作"},"with torch.no_grad():\n    best = target(next_states).masked_fill(~masks, -torch.inf).max(1).values\n    y = rewards + gamma * (~done).float() * best\nloss = torch.nn.functional.smooth_l1_loss(predicted, y)","目标网络在 DQN 中的作用？",["让学习目标的更新更稳定","取消交通相位安全约束"],0,"合法动作掩码仍需执行。目标网络负责生成相对稳定的学习目标。")
];

export const escapeHtml = s => String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const field = (label,id,value,min,max,step) => '<label class="field"><span>'+label+'</span><input id="'+id+'" type="number" value="'+value+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>';
let selected=0, rowData=[[0.5,0.7],[1.0,1.4]], updates=0, toyState=0, selection=null;
const scenarios=[
  {title:"南北绿灯 · 4 秒",legal:[0],hold:[0,-0.4],change:null},
  {title:"南北绿灯 · 12 秒",legal:[0,1],hold:[1,-0.8],change:[2,-1.3]},
  {title:"南北黄灯",legal:[0],hold:[3,-0.9],change:null},
  {title:"全红结束 · 东西绿灯",legal:[0],hold:[0,0.6],change:null}
];

function toy(panel,onChange) {
  const names=["保持","切换"];
  function refresh() {
    const state=scenarios[toyState];
    panel.querySelector("#toy-state").value=toyState;
    for(const button of panel.querySelectorAll("[data-toy-action]")) button.disabled=!state.legal.includes(Number(button.dataset.toyAction));
  }
  panel.innerHTML='<h3>简化 MDP 演示</h3><p>用四个精选场景观察动作限制。这里会跳到下一个示意场景，奖励是预设值；逐秒运行和实际奖励可在动画实验室查看。</p><div class="fields"><label class="field"><span>当前状态</span><select id="toy-state">'+scenarios.map((s,i)=>'<option value="'+i+'">'+s.title+'</option>').join('')+'</select></label></div><div class="actions section">'+names.map((x,i)=>'<button data-toy-action="'+i+'">'+x+'</button>').join('')+'</div><p id="toy-out" role="status">选择动作观察即时奖励。</p>';
  panel.querySelector("select").onchange=e=>{toyState=+e.target.value;refresh();onChange?.();};
  panel.querySelectorAll("[data-toy-action]").forEach(b=>b.onclick=()=>{
    const state=scenarios[toyState],action=Number(b.dataset.toyAction);
    const [next,r]=action===0?state.hold:state.change;
    panel.querySelector("#toy-out").textContent=state.title+" → "+names[action]+" → "+scenarios[next].title+"，r = "+r;
    toyState=next;refresh();
  });
  refresh();
}

function qDemo(panel, replay) {
  panel.innerHTML='<h3>Q 表工作台</h3><p>第一行是当前状态 s，第二行是下一状态 s′。两行的「保持」「切换」在这个算例中都合法。选出动作后，单步写回只改第一行对应的格子。独立计算可以复算公式，且不会改表。</p><div class="table-wrap"><table><thead><tr><th>状态</th><th>保持</th><th>切换</th></tr></thead><tbody>'+rowData.map((r,i)=>'<tr><td>'+["s · 南北排队","s′ · 东西排队"][i]+'</td>'+r.map((v,j)=>'<td><input type="number" step="any" aria-label="状态 '+i+' 动作 '+j+' Q值" value="'+v+'" data-q="'+i+','+j+'"></td>').join('')+'</tr>').join('')+'</tbody></table></div>'+
  '<div class="fields">'+field("即时奖励 r","qr",0.6,-100,100,.1)+field("学习率 α","qa",.25,0,1,.05)+field("折扣 γ","qg",.94,0,1,.01)+field("探索 ε","qe",.25,0,1,.05)+field("计算器旧 Q 值","q-old",.5,-100,100,.1)+field("计算器下一状态最大 Q","q-best",1.4,-100,100,.1)+'</div>'+
  '<div class="actions section"><button id="q-draw">ε-greedy 选动作</button><button id="q-update" class="primary">单步写回</button><button id="q-episode">再抽样并更新</button><button id="q-calc">独立计算</button></div><p class="formula" id="q-out" role="status">选择 ε-greedy 或手动计算。</p>'+
  (replay?.training?'<h3 class="section">Python 训练奖励</h3><p>'+replay.training.rewards.length+' 回合 · '+escapeHtml(replay.config.name)+' · '+(replay.training.states)+' 个到访 Q 表状态</p>'+lineChart([{values:replay.training.rewards,color:"#2563b8"}],"Episode"):"");
  const val=id=>panel.querySelector("#"+id).valueAsNumber;
  const output=panel.querySelector("#q-out");
  const parameters=()=>{
    const vals=[val("qr"),val("qa"),val("qg"),val("qe")];
    if(!vals.every(Number.isFinite) || vals.slice(1).some(x=>x<0||x>1)) {output.textContent="请输入有效数字，α、γ、ε 应在 0–1。";return null;}
    return vals;
  };
  panel.querySelectorAll("[data-q]").forEach(e=>e.onchange=()=>{const [i,j]=e.dataset.q.split(",").map(Number);if(Number.isFinite(e.valueAsNumber))rowData[i][j]=e.valueAsNumber;else e.value=rowData[i][j];});
  const draw=eps=>{
    const explore=Math.random()<eps;
    selection=explore?Math.floor(Math.random()*2):Number(rowData[0][1]>rowData[0][0]);
    return (explore?"探索":"利用")+"，选择"+["保持","切换"][selection];
  };
  const calc=(old,best,r,a,g)=>{
    const target=r+g*best, delta=target-old, next=old+a*delta;
    const f=x=>Number(x.toFixed(5));
    return [next,"目标 = "+f(r)+" + "+f(g)+" × "+f(best)+" = "+f(target)+"；TD 误差 = "+f(delta)+"；新 Q = "+f(old)+" + "+f(a)+" × "+f(delta)+" = "+f(next)];
  };
  const update=(newAction)=>{
    const params=parameters();if(!params)return;
    const [r,a,g,e]=params;
    const prefix=selection===null||newAction ? draw(e) : ["保持","切换"][selection];
    const [next,steps]=calc(rowData[0][selection],Math.max(...rowData[1]),r,a,g);
    rowData[0][selection]=next;
    panel.querySelector('[data-q="0,'+selection+'"]').value=+next.toFixed(6);
    output.textContent="第 "+(++updates)+" 次写回 · "+prefix+"。"+steps;
    selection=null;
  };
  panel.querySelector("#q-draw").onclick=()=>{const p=parameters();if(p)output.textContent=draw(p[3]);};
  panel.querySelector("#q-update").onclick=()=>update(false);
  panel.querySelector("#q-episode").onclick=()=>update(true);
  panel.querySelector("#q-calc").onclick=()=>{const p=parameters();if(p&&Number.isFinite(val("q-old"))&&Number.isFinite(val("q-best")))output.textContent=calc(val("q-old"),val("q-best"),...p.slice(0,3))[1];};
}

export function mountAcademy(root, progress, save, replay) {
  root.innerHTML='<div class="academy"><aside class="card topic-list" aria-label="课程章节"></aside><div class="stack" id="lesson"></div></div>';
  const nav=root.querySelector(".topic-list");
  function render() {
    nav.innerHTML=lessons.map((l,i)=>'<button data-topic="'+i+'" '+(selected===i?'aria-current="true"':'')+'><span class="topic-number">'+String(i+1).padStart(2,"0")+'</span>'+l.name+(progress[i]===true?" ✓":"")+'</button>').join('');
    nav.querySelectorAll("button").forEach(b=>b.onclick=()=>{selected=+b.dataset.topic;render();nav.querySelector('[aria-current="true"]')?.focus();});
    const l=lessons[selected], notes=lessonNotes[selected], body=root.querySelector("#lesson");
    body.innerHTML='<article class="card lesson-card"><div class="card-head"><h2>'+l.name+'</h2><span class="badge">'+(progress[selected]?"已通过":"第 "+(selected+1)+" 节")+'</span></div>'+
      '<p class="lesson-intro">'+escapeHtml(notes.concept)+'</p>'+
      '<section class="worked-example" aria-labelledby="worked-title"><h3 id="worked-title">'+escapeHtml(notes.title)+'</h3><ol>'+
      notes.steps.map(([label,text])=>'<li><strong>'+escapeHtml(label)+'</strong><p>'+escapeHtml(text)+'</p></li>').join('')+
      '</ol></section>'+
      '<section class="lesson-formula" aria-label="公式解读"><h3>公式解读</h3><div class="formula">'+escapeHtml(l.formula)+'</div>'+
      '<dl class="variable-list">'+Object.entries(l.vars).map(([k,v])=>'<dt>'+escapeHtml(k)+'</dt><dd>'+escapeHtml(v)+'</dd>').join('')+
      '</dl><p>'+escapeHtml(notes.formulaNote)+'</p></section><details><summary>查看 Python 代码</summary><pre><code>'+escapeHtml(l.code)+'</code></pre></details></article>'+
     '<article class="card" id="topic-demo"></article><article class="card"><h3>随堂练习</h3><p>'+l.question+'</p><div class="quiz-options">'+l.options.map((o,i)=>'<label><input type="radio" name="quiz" value="'+i+'" '+(progress[selected]===true&&i===l.correct?"checked":"")+'>'+o+'</label>').join('')+'</div><div class="actions"><button id="check">检查答案</button>'+(selected<lessons.length-1?'<button id="next-topic">下一节 →</button>':'<a href="#python" class="button">进入 Python 实验 →</a>')+'</div><p id="feedback" role="status"></p></article>';
    const demo=body.querySelector("#topic-demo");
    if([5,9,10].includes(selected)) qDemo(demo,replay);
    else if(selected===2) {
      demo.innerHTML='<h3>队列分箱</h3><label class="field"><span>排队车辆数</span><input type="range" min="0" max="16" value="6"></label><p class="formula" aria-live="polite"></p>';
      const draw=()=>{const q=+demo.querySelector("input").value;demo.querySelector("p").textContent=q+" 辆 → 编码 "+[1,4,9].filter(x=>q>=x).length;};demo.querySelector("input").oninput=draw;draw();
    } else if(selected===4 || selected===6 || selected===8 || selected===11) {
      const examples={4:["队列权重",1,w=>-w*6/10-.35*.6+.6*.25,"6 辆排队，6 车秒，1 辆放行"],6:["折扣因子 γ",.9,g=>1+g*2+g*g*3,"未来奖励依次为 1、2、3"],8:["折扣因子 γ",.9,g=>-.5+g*2,"即时奖励 −0.5，下一状态最大合法 Q 为 2"],11:["下步最高合法 Q",.9,q=>-.5+.94*q,"即时奖励 −0.5，γ=0.94，未终止（损失目标演示）"]};
      const [label,v,fn,hint]=examples[selected];
      demo.innerHTML='<h3>数值演示</h3><p>'+hint+'</p><label class="field"><span>'+label+'</span><input type="range" min="0" max="'+(selected===4||selected===11?3:1)+'" step=".05" value="'+v+'"></label><p class="formula" aria-live="polite"></p>';
      const draw=()=>{const n=+demo.querySelector("input").value;demo.querySelector(".formula").textContent=label+" = "+n+" → "+Number(fn(n).toFixed(4));};demo.querySelector("input").oninput=draw;draw();
    } else toy(demo);
    body.querySelector("#check").onclick=()=>{
      const answer=body.querySelector("input[name=quiz]:checked"), feedback=body.querySelector("#feedback");
      if(!answer){feedback.textContent="请先选择一个答案。";return;}
      const ok=+answer.value===l.correct;
      if(ok){progress[selected]=true;save();nav.querySelector('[aria-current="true"]').textContent=String(selected+1).padStart(2,"0")+" "+l.name+" ✓";body.querySelector(".badge").textContent="已通过";}
      feedback.textContent=(ok?"回答正确。":"再想一想。")+l.feedback;
    };
    const next=body.querySelector("#next-topic");if(next)next.onclick=()=>{selected++;render();root.scrollIntoView({block:"start"});};
  }
  render();
}

