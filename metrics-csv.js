import {label,metrics,fnum} from "./replay.js";
import {escapeHtml as esc} from "./academy.js";

export function parseMetricsCsv(text) {
  const [head,...lines]=text.replace(/^\uFEFF/,"").trim().split(/\r?\n/);
  const keys=head.split(",");
  if(keys[0]!=="method"||keys[1]!=="test_seed"||keys.length!==new Set(keys).size
    ||!metrics.every(([k])=>keys.includes(k))||!lines.length||lines.length>3) {
    throw new Error("请使用本项目导出的 metrics.csv");
  }
  const seen=new Set(), rows=[];
  for(const line of lines) {
    const [method,seed,...values]=line.split(",");
    const nums=values.map(v=>v.trim()===""?NaN:Number(v));
    if(!Object.prototype.hasOwnProperty.call(label,method)||seen.has(method)||!/^[0-9]+$/.test(seed)
      ||nums.length!==keys.length-2||nums.some(v=>!Number.isFinite(v)))throw new Error("CSV 指标行无效");
    seen.add(method);
    rows.push({method,seed:Number(seed),data:Object.fromEntries(keys.slice(2).map((k,i)=>[k,nums[i]]))});
  }
  if(rows.some(r=>r.seed!==rows[0].seed))throw new Error("表内测试种子不一致");
  return rows;
}

export function csvTable(rows,name) {
  return '<p>'+esc(name)+' · 种子 '+rows[0].seed+'</p><div class="table-wrap"><table><thead><tr><th>指标</th>'+
    rows.map(r=>'<th>'+label[r.method]+'</th>').join('')+'</tr></thead><tbody>'+
    metrics.map(([k,l,u])=>'<tr><th scope="row">'+l+(u?" · "+u:"")+'</th>'+rows.map(r=>'<td class="num">'+fnum(r.data[k])+'</td>').join('')+'</tr>').join('')+
    '</tbody></table></div>';
}

