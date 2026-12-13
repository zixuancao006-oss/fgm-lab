(() => {
'use strict';
const C=window.FGMIntake;
const el=id=>document.getElementById(id), esc=x=>String(x??'').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
const nameOf=x=>x.replace(/(?:\.cas\.h5|\.dat\.h5|\.cas\.gz|\.[^.]+)$/i,'').replace(/[-_](?:rfile|report[-_]?file|transcript|input[-_]?summary|monitor|case[-_]?meta|residuals?)(?:[-_]\d+)*$/i,'');
const fmt=x=>typeof x==='number'&&Number.isFinite(x)?Math.abs(x)>0&&(Math.abs(x)<.001||Math.abs(x)>1e7)?x.toExponential(4):Number(x.toPrecision(7)).toLocaleString('en-US',{maximumFractionDigits:7}):x??'未取得';
const select=(list,chosen,format=x=>x)=>list.map(v=>'<option'+(v===chosen?' selected':'')+' value="'+esc(v)+'">'+esc(format(v))+'</option>').join('');
const states=Object.fromEntries(['A','B'].map(k=>[k,{files:[],custom:{},index:0,percent:20,auto:true,run:C.empty(),busy:false,saved:false,ver:0}]));
const ui=el('fluent');
ui.innerHTML=
'<div class="fi-hero"><div><div class="fi-eyebrow">FGM LAB / FLUENT WORKFLOW</div><h2>导入算例，先把证据对齐。</h2><p>用报告、监测文件和日志还原工况。每个值保留来源；分不清的量，不拿来硬算。</p></div><div class="fi-hero-tag"><span>浏览器内解析</span><span>保存前不上传原始文件</span></div></div>'+
'<div class="fi-steps"><span><b>01</b> 加入文件</span><span><b>02</b> 看曲线和差异</span><span><b>03</b> 保存或导出</span></div>'+
'<div class="fi-columns" id="fiColumns"></div>'+
'<section class="fi-card fi-comparison" id="fiCompare" aria-labelledby="fiCompareTitle"><div class="fi-cardhead"><div><div class="fi-eyebrow">CASE DIFF</div><h2 id="fiCompareTitle">两套算例核对</h2></div><button type="button" class="secondary" id="fiDiff" disabled>导出对照 CSV</button></div><div id="fiComparison" class="fi-empty">把两套网格的文件分别放入 A、B。先看设置是否一致，再比较出口 CO。</div></section>'+
'<details class="fi-card fi-guide" id="fiGuide"><summary>Fluent 要导出哪些文件？原生算例怎么读？</summary><div class="fi-guide-body"><ol><li><b>最少一份：</b>把 Fluent Report File 的 <code>.out</code> 拖进来。一起拖入 CO、O₂、CO₂、出口温度和残差文件也可以，多个同名通道不会覆盖。</li><li><b>需要核对网格：</b>再添加 Input Summary（<code>Solution → Run Calculation → Input Summary</code>，保存文本）和计算日志（<code>.trn/.log</code>）。已导出的 Report Definitions TSV 一起加入，可用来核对报表名称、字段、表面及加权方式。大型 <code>.cas.h5</code> 可以用 Fluent 的 <code>File → Read → Case/Mesh Lightweight</code> 在另一个会话查看设置，再导出摘要。</li><li><b>直接用已有算例：</b>下载 <a href="/fluent-case-extract.py" download>本机只读提取器</a>。已安装 Python 和 <code>h5py</code> 时，把脚本和算例放在同一目录，运行 <code>python fluent-case-extract.py "你的算例.cas.h5"</code>；再拖入生成的 <code>*.fgm-case.json</code>。脚本不启动 Fluent、不联网，不读取流场解；某些版本只提取元数据，没提取到的设置用 Input Summary 补足。<code>python -m pip install h5py</code> 只在尚未安装依赖时需要。</li></ol><p><b>区别：</b><code>.dat.h5</code> 是某一时刻的流场数据，不能凭它重建历史监测曲线；<code>.pdf.gz</code> 是化学表，不是普通报表。测量数据仍可走 <a href="#import">通用文件导入</a>。</p></div></details>';
function card(k){
 const second=k==='B';return '<article class="fi-card" id="fiCard'+k+'"><div class="fi-cardhead"><div><div class="fi-eyebrow">CASE '+k+(second?' · 可选':' · 主算例')+'</div><h2 id="fiName'+k+'">'+(second?'对照算例':'分析算例')+'</h2></div><button type="button" class="secondary fi-clear" id="fiClear'+k+'" hidden>移除本组文件</button></div>'+
 '<label class="fi-drop" id="fiDrop'+k+'" for="fiFile'+k+'"><span class="fi-upload" aria-hidden="true">⇧</span><span><strong>选择或拖入 '+k+' 组 Fluent 文件</strong><small>可同时选择 .out、.txt、.trn、.log、.csv、.tsv、.xy、.json、.xlsx</small></span></label><input type="file" id="fiFile'+k+'" multiple class="fi-file-input" accept=".out,.txt,.trn,.log,.csv,.tsv,.xy,.json,.xlsx,.cas,.gz,.h5,.dat,.msh" aria-label="选择算例 '+k+' 文件">'+
 '<div id="fiLive'+k+'" class="fi-live" role="status" aria-live="polite"></div><div id="fiBody'+k+'"></div></article>';
}
el('fiColumns').innerHTML=['A','B'].map(card).join('');
function filenameGuess(state){
 return nameOf(state.files.find(f=>f.file.endsWith('.fgm-case.json'))?.file??state.files.find(f=>f.parts?.facts?.gridSize?.some(v=>v.kind==='read'))?.file??state.files.find(f=>f.status==='native')?.file??state.files.find(f=>f.status==='ok')?.file??'未命名算例');
}
function bestIndex(series){
 const a=series.map((s,i)=>({i,score:(s.kind==='CO'?100:s.kind==='残差'?0:30)+(s.unit!=='?'?10:0)+(s.method!=='未注明'?4:0)+(/outlet|出口|out\b/i.test(s.label)?3:0)+(s.smoothing==='瞬时'?2:0)})).sort((x,y)=>y.score-x.score);
 return a[0]?.i??0;
}
async function accept(k,files){
 const s=states[k]; if(s.busy)return;
 s.busy=true;
 let msg=el('fiLive'+k);
 const picked=[...files];const next=[];
 const known=new Set(s.files.map(f=>f.key));
 for(const f of picked){
   const key=[f.name,f.size,f.lastModified].join(':');
   if(known.has(key))continue; known.add(key);next.push([f,key]);
 }
 if(s.files.length+next.length>36){msg.textContent='每组最多 36 个文件；请分拆不同算例或移除多余文件。';s.busy=false;return;}
 msg.textContent='正在本机解析文件…';
 for(const [f,key] of next){
   try{const result=await C.ingest(f);const existing=s.files.reduce((n,x)=>n+x.parts.series.reduce((c,t)=>c+t.points.length,0),0);const incoming=result.parts.series.reduce((n,t)=>n+t.points.length,0);if(existing+incoming>2400000)throw Error('本组监测点总数超过 240 万，请分批分析。');s.files.push({...result,key});}
   catch(e){s.files.push({file:f.name,key,status:'error',error:e.message,parts:C.empty()});}
 }
 const wasEmpty=s.run.series.length===0;
 s.run=C.combine(s.files,s.custom);
 if(wasEmpty||s.auto)s.index=bestIndex(s.run.series);
 s.saved=false;s.ver++;
 s.busy=false;el('fiFile'+k).value='';render(k);
 msg.textContent=next.length?'已读取 '+next.length+' 个文件。':'这些文件已在本组。';
}
for(const k of ['A','B']){
 const q=el('fiFile'+k), drop=el('fiDrop'+k);
 q.addEventListener('change',()=>accept(k,q.files));
 for(const ev of ['dragenter','dragover'])drop.addEventListener(ev,e=>{e.preventDefault();drop.classList.add('fi-drag');});
 drop.addEventListener('dragleave',()=>drop.classList.remove('fi-drag'));
 drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('fi-drag');if(e.dataTransfer.files.length)accept(k,e.dataTransfer.files);});
 el('fiClear'+k).addEventListener('click',()=>{const s=states[k];if(s.busy)return;Object.assign(s,{files:[],custom:{},index:0,percent:20,auto:true,run:C.empty(),saved:false,ver:s.ver+1});render(k);el('fiLive'+k).textContent='本组已清空；没有删除已保存工况。';});
}
function selected(k){return states[k].run.series[states[k].index];}
function statusText(s){return {ok:'已识别',native:'原生二进制',unknown:'待核对',error:'未读取'}[s.status];}
function pill(s,k){
 return '<li><span class="fi-doc">'+esc(s.file)+'</span><span class="fi-chip '+esc(s.status)+'">'+esc(statusText(s))+'</span>'+
 (s.error?'<small>'+esc(s.error)+'</small>':s.status==='native'?'<small>此文件不进数据库。用下方本机提取器或在 Fluent 导出摘要。</small>':s.status==='unknown'?'<small>未找到可核实的设置或监测表头；保留原文件。</small>':'')+'</li>';
}
function factsTable(run,keys){
 const rows=keys.map(k=>[k,C.chosen(run,k)]).filter(([k,a])=>a.value!==null);
 if(!rows.length)return '<p class="fi-note">没读到算例设置。添加 Input Summary、日志或本机提取 JSON 即可，不用逐项填写。</p>';
 return '<div class="fi-over"><table><thead><tr><th>项目</th><th>识别值</th><th>来源</th></tr></thead><tbody>'+rows.map(([k,a])=>'<tr><td>'+esc(C.fields[k])+'</td><td>'+esc(vtext(a))+'</td><td>'+esc(a.sources.map(i=>i.file+(i.kind==='hint'?'（文件名提示）':i.kind==='derived'?'（换算）':'')).filter((p,i,a)=>a.indexOf(p)===i).join('；'))+'</td></tr>').join('')+'</tbody></table></div>';
}
function vtext(a){
 if(a.value===null)return '未取得';
 if(a.conflict)return '冲突：'+[...new Set(a.sources.map(i=>fmt(i.value)))].join(' / ');
 return (a.kind==='hint'?'疑似：':'')+fmt(a.value);
}
function plotSvg(series,percent,title){
 const w=C.windowed(series,percent), a=w.filter(p=>C.finite(p.y));
 if(!a.length)return '';
 let xmin=w[0].x,xmax=w[0].x,ymin=Infinity,ymax=-Infinity;
 for(const p of w){xmin=Math.min(xmin,p.x);xmax=Math.max(xmax,p.x);if(C.finite(p.y)){ymin=Math.min(ymin,p.y);ymax=Math.max(ymax,p.y);}}
 if(xmin===xmax){xmin-=.5;xmax+=.5;}
 if(ymin===ymax){const d=Math.max(Math.abs(ymin)*.05,1e-12);ymin-=d;ymax+=d;}
 const W=740,H=304,L=95,R=26,T=52,B=58;
 const sx=x=>L+(x-xmin)/(xmax-xmin)*(W-L-R),sy=y=>H-B-(y-ymin)/(ymax-ymin)*(H-T-B);
 let segs=[],run=[];
 let i=0;
 for(const p of w){
   if(!C.finite(p.y)||run.length&&p.x<=run.at(-1).x){if(run.length)segs.push(run);run=[];}
   if(C.finite(p.y))run.push(p);
 }
 if(run.length)segs.push(run);
 const clip=segs.flatMap(s=>[C.reduced(s,Math.max(50,Math.floor(5000*s.length/a.length)))]);
 let axis='';
 for(let j=0;j<=4;j++){
   const x=xmin+(xmax-xmin)*j/4,y=ymin+(ymax-ymin)*j/4;
   axis+='<path d="M'+sx(x)+' '+(H-B)+'v5 M'+(L-5)+' '+sy(y)+'h5" stroke="#202c32"/>'+
     '<text x="'+sx(x)+'" y="'+(H-B+23)+'" text-anchor="middle">'+esc(fmt(x))+'</text><text x="'+(L-9)+'" y="'+(sy(y)+4)+'" text-anchor="end">'+esc(fmt(y))+'</text>';
 }
 const pts=clip.reduce((n,s)=>n+s.length,0), line=clip.map(s=>s.length===1?'<circle cx="'+sx(s[0].x)+'" cy="'+sy(s[0].y)+'" r="2.5" fill="#09786a"/>':'<path d="'+s.map((p,j)=>(j?'L':'M')+sx(p.x).toFixed(3)+' '+sy(p.y).toFixed(3)).join(' ')+'" fill="none" stroke="#09786a" stroke-width="1.7"/>').join('');
 const unit=series.hint?'kg/kg？待确认':series.unit==='?'?'单位未知':series.unit==='ppm?'?'ppm（口径待核）':series.unit==='residual'?'残差':series.unit;
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+W+' '+H+'" width="'+W+'" height="'+H+'" role="img" aria-label="'+esc(title)+'" font-family="Arial, sans-serif" font-size="12" fill="#25333a">'+
 '<rect width="100%" height="100%" fill="#fff"/><text x="'+L+'" y="24" font-size="15" font-weight="600">'+esc(title.slice(0,76))+'</text>'+
 '<text x="'+L+'" y="43" font-size="11">'+esc(unit+' · '+series.basis+' · '+series.smoothing)+'</text><path d="M'+L+' '+T+'V'+(H-B)+'H'+(W-R)+'" fill="none" stroke="#202c32"/>'+axis+line+
 '<text x="'+(L+(W-L-R)/2)+'" y="'+(H-11)+'" text-anchor="middle">'+esc(series.axisLabel)+'</text><text x="'+(W-R)+'" y="43" font-size="10" text-anchor="end">'+pts+'/'+a.length+' 点'+(pts<a.length?' · 保留局部峰谷':'')+'</text></svg>';
}
function safeSaveName(s){return String(s??'FGM').replace(/[\\/:*?"<>|]/g,'_').slice(0,90);}
function saveBlob(name,content,type){
 const link=document.createElement('a'),url=URL.createObjectURL(new Blob([content],{type}));link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function render(k){
 const s=states[k], r=s.run, v=selected(k), has=s.files.length>0, title=filenameGuess(s);
 el('fiName'+k).textContent=has?title:k==='A'?'分析算例':'对照算例';el('fiClear'+k).hidden=!has;
 if(!has){el('fiBody'+k).innerHTML='<p class="fi-empty">'+(k==='A'?'从一份出口 CO 报告开始。':'可选：拖入另一套网格、另一种 CO 模型或另一组相同条件的算例。')+'</p>';compare();return;}
 const st=v?C.summary(v,s.percent):null;
 const vars=[...new Set(r.series.map(x=>x.kind))];
 const warnings=r.warnings.map(w=>'<li>'+esc(w.side==='minimum'?'最低':'最高')+'焓越界：区域 '+esc(w.zone)+'，末次 '+esc(fmt(w.count))+' 个单元，最大 '+esc(fmt(w.max))+'，出现 '+esc(w.hits)+' 次。<small>'+esc(w.file)+'</small></li>').join('');
 const nFacts=Object.keys(r.facts).length;
 let body='<ul class="fi-files">'+s.files.map(x=>pill(x,k)).join('')+'</ul>';
 const possibleNative=s.files.some(f=>f.status==='native');
 if(r.files.length)body+='<p class="fi-note">'+esc(r.files.join(' '))+'</p>';
 if(possibleNative)body+='<p class="fi-note"><a href="/fluent-case-extract.py" download>下载本机提取器</a>，或在 Fluent 轻量读取算例后导出 Input Summary。<button type="button" class="fi-inline" data-fi="guide">查看步骤</button></p>';
 if(warnings)body+='<div class="fi-alert"><strong>日志检测到 PDF 表焓越界</strong><ul>'+warnings+'</ul><p>并非全域统计。建议在 Fluent 查看超限区域与反应区是否重合，不按日志次数累加。</p></div>';
 if(!warnings&&s.files.some(x=>/\.(trn|log)$/i.test(x.file)))body+='<p class="fi-note">所导入的日志未匹配焓越界警告；仅说明本次文件没有可识别记录。</p>';
 if(v&&st){
   const counts=vars.map(kind=>kind+' '+r.series.filter(x=>x.kind===kind).length).join(' · ');
   const diag=[v.hint?'单位来自报告名，保存前请确认。':'',v.kind==='CO'&&v.unit==='?'?'报告未给出 CO 单位，先按原值绘图。':'',v.kind==='CO'&&v.smoothing==='未注明'?'未确认 Fluent 是否已做移动平均。':'',st.back?'采样轴回退：可能有重启或拼接。':'',st.dup?'有重复横轴值：未合并。':'',st.spacingUnequal?'采样间距不等。':'',st.gap?'存在较长间隔，不计算时间加权均值。':'',v.axis==='iteration'?'迭代步不是物理时间。':''].filter(Boolean);
   body+='<div class="fi-series"><div class="fi-eyebrow">MONITOR · '+esc(counts)+'</div><div class="fi-controls"><label>当前监测量<select data-fi="series" aria-label="'+k+' 组监测量">'+r.series.map((x,i)=>'<option value="'+i+'"'+(i===s.index?' selected':'')+'>'+esc(x.label+' · '+x.file)+'</option>').join('')+'</select></label><label>统计窗口<select data-fi="window" aria-label="'+k+' 组统计窗口">'+select([10,20,30,50,100],s.percent,x=>x===100?'所有数据':'末段 '+x+'% 的行')+'</select></label></div>'+
   '<p class="fi-caption">'+esc(v.file)+' · '+esc(v.axisLabel)+' '+esc(fmt(st.start))+'–'+esc(fmt(st.end))+' · '+st.n+'/'+st.total+' 个有效点</p>'+
   '<div class="fi-metrics"><div><small>行均值</small><b>'+esc(fmt(st.mean))+'</b></div><div><small>采样峰峰值</small><b>'+esc(fmt(st.peak))+'</b></div><div><small>前后半段均值差</small><b>'+esc(fmt(st.drift??'—'))+'</b></div>'+(st.timeMean===null?'':'<div><small>时间均值（梯形）</small><b>'+esc(fmt(st.timeMean))+'</b></div>')+'</div>'+
   '<div class="fi-plot">'+plotSvg(v,s.percent,v.label)+'</div>'+
   (diag.length?'<p class="fi-note">'+esc(diag.join(' '))+'</p>':'')+
   (v.kind==='CO'?'<details class="fi-options"'+(v.hint||v.unit==='?'||v.unit==='ppm?'?' open':'')+'><summary>核对 CO 口径（仅缺失项需要选）</summary><div class="fi-controls"><label>单位<select data-fi="unit">'+select(['?','ppm?','kg/kg','mass%','ppmv','mol/mol','vol%'],v.unit,u=>u==='?'?'未注明':u==='ppm?'?'ppm（基准待核对）':u)+(v.hint?'<option selected disabled>疑似 '+esc(v.unit)+' · 请确认</option>':'')+'</select></label><label>干／湿基<select data-fi="basis">'+select(['未知','干基','湿基'],v.basis)+'</select></label><label>CO 定义<select data-fi="method">'+select(['未注明','查表','独立输运'],v.method)+'</select></label></div></details>':'')+
   '<div class="fi-actions"><button type="button" class="secondary" data-fi="svg">曲线 SVG</button><button type="button" class="secondary" data-fi="csv">监测 CSV</button><button type="button" class="secondary" data-fi="studio">科研出图</button></div></div>';
 }
 body+='<details class="fi-options"'+(v?'':' open')+'><summary>算例设置和证据 · '+nFacts+' 项</summary>'+factsTable(r,[...C.compareKeys,'lambdaInput','afr'])+'</details>';
 if(nFacts||v){body+='<div class="fi-actions fi-persist"><button type="button" data-fi="save"'+(s.saved?' disabled':'')+'>'+(s.saved?'已保存本组':'保存本组工况摘要')+'</button><button type="button" class="secondary" data-fi="summary">导出诊断摘要</button></div><p class="fi-caption">保存工况摘要和取值来源。有效物理时间序列用时间加权均值；不完整时间窗不写入浓度。原始文件仍由你保留。</p>';}
 el('fiBody'+k).innerHTML=body;compare();
}
const keyDiff=(a,b,k)=>{
 const A=C.chosen(a,k),B=C.chosen(b,k);
 if(A.conflict||B.conflict)return {A,B,state:'组内冲突'};
 if(A.value===null||B.value===null||A.kind==='hint'||B.kind==='hint')return {A,B,state:'证据不足'};
 const plain=x=>String(x).trim().toLowerCase().replace(/\s+/g,' ');
 const same=typeof A.value==='number'&&typeof B.value==='number'?Math.abs(A.value-B.value)<=1e-8*Math.max(1,Math.abs(A.value),Math.abs(B.value)):plain(A.value)===plain(B.value);
 return {A,B,state:same?k==='pdf'?'同名不等于同表':'一致':'不同'};
};
function compare(){
 const a=states.A,b=states.B, box=el('fiComparison'),ready=a.files.some(x=>x.status==='ok')&&b.files.some(x=>x.status==='ok');
 el('fiDiff').disabled=!ready;
 if(!ready){box.className='fi-empty';box.textContent='把两套网格的文件分别放入 A、B。先看设置是否一致，再比较出口 CO。';return;}
 const rows=C.compareKeys.map(k=>({k,...keyDiff(a.run,b.run,k)})).filter(x=>x.A.value!==null||x.B.value!==null||['gridSize','hash','coTransport','outlet','weighting'].includes(x.k));
 const diff=rows.filter(x=>x.state==='不同'&&x.k!=='gridSize');
 const av=selected('A'),bv=selected('B'),as=av&&C.summary(av,a.percent),bs=bv&&C.summary(bv,b.percent);
 const comparable=av?.kind==='CO'&&bv?.kind==='CO'&&as&&bs&&av.unit===bv.unit&&!['?','ppm?'].includes(av.unit)&&!av.hint&&!bv.hint&&av.basis===bv.basis&&av.basis!=='未知'&&av.method===bv.method&&av.method!=='未注明'&&av.axis===bv.axis&&a.percent===b.percent;
 const coordinates=comparable?'<p class="fi-note">CO 同单位、同基准、同定义时的描述性差异（A−B）：'+esc(fmt(as.mean-bs.mean))+' '+esc(av.unit)+'。仍需核对表面、加权、统计窗口及收敛性。</p>':'<p class="fi-note">暂不自动算 CO 差值：需两边均选 CO，且确认单位、干湿基、CO 定义和窗口口径。</p>';
 box.className='';box.innerHTML='<p class="fi-compare-intro"><strong>'+diff.length+' 项非网格设置显示不同。</strong> “证据不足”不等于一致；即使已读项目相同，也不是网格无关性结论。</p>'+coordinates+
 '<div class="fi-over"><table><thead><tr><th>核对项</th><th>A · '+esc(filenameGuess(a))+'</th><th>B · '+esc(filenameGuess(b))+'</th><th>结果</th></tr></thead><tbody>'+
 rows.map(x=>'<tr><td>'+esc(C.fields[x.k])+'</td><td>'+esc(vtext(x.A))+'</td><td>'+esc(vtext(x.B))+'</td><td><span class="fi-chip '+(x.state==='不同'||x.state==='组内冲突'?'different':x.state==='一致'?'ok':'unknown')+'">'+esc(x.state)+'</span></td></tr>').join('')+'</tbody></table></div>';
}
function evidence(r){return Object.fromEntries(Object.entries(r.facts).filter(([k])=>k in C.fields).map(([k,l])=>[k,l.slice(0,4)]));}
function draft(k){
 const s=states[k], r=s.run, v=selected(k), st=v?C.summary(v,s.percent):null, co=r.series.filter(t=>t.kind==='CO');
 const d={name:filenameGuess(s),source:'Fluent',conv:'未评估',mode:'固定质量流率',coBasis:'未知',basis:'未知',coTransport:'未记录',notes:'Fluent 文件自动提取。未识别字段留空；未自动判断收敛。',fgmImported:true,evidence:evidence(r)};
 for(const field of ['gridSize','p','dt','lambdaInput','afr','measuredAir','measuredFuel','measuredPrimary','measuredSecondary','split','coTransport']){
   const f=C.chosen(r,field);if(!f.conflict&&f.kind!=='hint'&&f.value!==null)d[field]=f.value;
 }
 const avgMethod=v?.axis==='seconds'&&st?.timeMean!==null?'时间加权（梯形）':'行均值';
 const comparableTime=(subject,stats)=>subject?.axis!=='seconds'||stats?.timeMean!==null;
 const useMean=x=>x.timeMean??x.mean;
 const stat=v&&st?{meanMethod:avgMethod,label:v.label,file:v.file,unit:v.unit,basis:v.basis,method:v.method,smoothing:v.smoothing,axis:v.axis,windowPercent:s.percent,n:st.n,mean:st.mean,peak:st.peak,timeMean:st.timeMean,start:st.start,end:st.end}:null;
 if(stat){d.fgmReport=stat;d.window=v.axisLabel+' '+fmt(st.start)+'–'+fmt(st.end);if(v.kind==='CO'&&!v.hint&&comparableTime(v,st)&&(co.length===1||!s.auto)){
   if(v.unit==='kg/kg'||v.unit==='mass%'){
     let f=v.unit==='mass%'?.01:1;if(st.min*f>=0&&st.max*f<=1){d.mass_co=useMean(st)*f;d.mass_amp=st.peak*f;d.massBasis_co=v.basis;}
   }else if(['ppmv','vol%','mol/mol'].includes(v.unit)){
     let f=v.unit==='vol%'?10000:v.unit==='mol/mol'?1000000:1;if(st.min>=0&&st.max*f<=1000000){d.co=useMean(st)*f;d.amp=st.peak*f;d.coBasis=v.basis;}
   }
 } }
 for(const [species,k] of [['O₂','o2'],['CO₂','co2']]){
   const valid=r.series.filter(t=>t.kind===species&&!t.hint&&['ppmv','vol%','mol/mol'].includes(t.unit)&&t.basis==='干基');
   if(valid.length===1){const t=valid[0],z=C.summary(t,s.percent),f=t.unit==='ppmv'?1e-4:t.unit==='mol/mol'?100:1;if(z&&comparableTime(t,z)&&(!v||t.axis===v.axis&&st?.start===z.start&&st?.end===z.end)&&z.min>=0&&z.max*f<=100){d[k]=useMean(z)*f;if(k==='co2')d.basis='干基';}}
 }
 d.settings=C.compareKeys.map(k=>[C.fields[k],C.chosen(r,k)]).filter(([,a])=>a.value!==null).map(([l,a])=>l+'：'+vtext(a)).join('\n').slice(0,15000);
 return d;
}
el('fiDiff').addEventListener('click',()=>{
 const a=states.A.run,b=states.B.run;
 const rows=[['核对项目',filenameGuess(states.A),filenameGuess(states.B),'结果','A 来源','B 来源']];
 for(const k of C.compareKeys){const x=keyDiff(a,b,k);rows.push([C.fields[k],vtext(x.A),vtext(x.B),x.state,x.A.sources.map(y=>y.file).join('；'),x.B.sources.map(y=>y.file).join('；')]);}
 saveBlob('FGM-算例对照.csv',C.csv(rows),'text/csv;charset=utf-8');
});
for(const k of ['A','B']){
 const wrap=el('fiCard'+k); const s=states[k];
 wrap.addEventListener('change',e=>{
   const key=e.target.dataset.fi;if(!key)return;
   if(key==='series'){s.index=Number(e.target.value);s.auto=false;}
   else if(key==='window')s.percent=Number(e.target.value);
   else if(['unit','basis','method'].includes(key)){
     const prev=s.custom[s.index]??{};s.custom[s.index]={...prev,[key]:e.target.value,...(key==='unit'?{hint:false}:{})};s.run=C.combine(s.files,s.custom);
   }else return;
   s.saved=false;s.ver++;render(k);
 });
 wrap.addEventListener('click',async e=>{
  const b=e.target.closest('button[data-fi]');if(!b)return;
  const k2=b.dataset.fi,v=selected(k), file=safeSaveName(filenameGuess(s));
  if(k2==='guide'){el('fiGuide').open=true;el('fiGuide').scrollIntoView({behavior:'smooth',block:'nearest'});return;}
  if(k2==='svg'&&v){saveBlob(file+'-监测.svg',plotSvg(v,s.percent,v.label),'image/svg+xml;charset=utf-8');return;}
  if(k2==='studio'&&v){
    const u=v.hint?'kg/kg？待确认':v.unit==='?'?'单位未知':v.unit==='ppm?'?'ppm（待确认）':v.unit==='residual'?'残差':v.unit;
    const points=C.windowed(v,s.percent);
    const raw=points.map(p=>[p.x,p.y]);
    window.FGMImportPlot={source:'Fluent',name:v.file,headers:[v.axisLabel,v.label+' ('+u+'，'+v.basis+')'],maps:[{key:'x',unit:'原值'},{key:v.kind==='CO'?'co':'',unit:'原值'}],raw,normalized:[],tail:raw.length,start:0,end:raw.length};
    el('figType').value='monitor';el('figSource').value='import';el('figTitle').value=v.label.slice(0,80);el('figXLabel').value=v.axisLabel;el('figYLabel').value=v.kind+' ('+u+')';
    el('figSource').dispatchEvent(new Event('change'));el('figX').value='raw0';el('figY').value='raw1';el('figGroup').value='';el('figRefresh').click();location.hash='figures';return;
  }
  if(k2==='csv'){
    const rows=[['source_file','channel','axis_kind','axis_value','value','unit','basis','method','signal_type','in_selected_row_window']];
    for(const t of s.run.series){const start=t.points.length-C.windowed(t,s.percent).length;for(let i=0;i<t.points.length;i++){const p=t.points[i];rows.push([t.file,t.label,t.axis,p.x,p.y,t.hint?t.unit+' (unconfirmed)':t.unit,t.basis,t.method,t.smoothing,i>=start?1:0]);}}
    saveBlob(file+'-监测.csv',C.csv(rows),'text/csv;charset=utf-8');return;
  }
  if(k2==='summary'){
    const d=draft(k),all=s.run.series.map(x=>({file:x.file,channel:x.label,unit:x.unit,basis:x.basis,method:x.method,smoothing:x.smoothing,axis:x.axis,stats:C.summary(x,s.percent)}));
    saveBlob(file+'-FGM诊断.json',JSON.stringify({case:d,files:s.files.map(x=>({name:x.file,status:x.status})),enthalpyWarnings:s.run.warnings,monitors:all},null,2),'application/json');return;
  }
  if(k2==='save'){
    if(s.saving||s.saved)return;
    s.saving=true;b.disabled=true;const originalVer=s.ver, d=draft(k);el('fiLive'+k).textContent='正在保存工况摘要…';
    try{
      const response=await fetch('/api/cases',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:d})});
      if(!response.ok)throw Error('保存未完成（HTTP '+response.status+'）。请检查站点登录状态。');
      const x=await response.json();if(!x.id)throw Error('服务器未返回工况编号。');
      if(originalVer===s.ver){s.saved=true;render(k);}
      if(typeof load==='function')await load();
      el('fiLive'+k).textContent='工况摘要已保存。'+(d.co===undefined&&d.mass_co===undefined&&v?.kind==='CO'?' CO 口径未确认或未选定，未写入数值字段。':'');
    }catch(err){el('fiLive'+k).textContent=err.message;b.disabled=false;}
    finally{s.saving=false;}
  }
 });
 render(k);
}
})();
