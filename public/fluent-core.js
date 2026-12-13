(() => {
'use strict';
const num = (v) => {
  const s = String(v ?? '').trim().replace(/[−–]/g, '-').replace(/([0-9])[dD]([+-]?\d+)$/, '$1e$2');
  return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s) && Number.isFinite(Number(s)) ? Number(s) : null;
};
const finite = (x) => typeof x === 'number' && Number.isFinite(x);
const nword = '[+-]?(?:\\d[\\d,]*(?:\\.\\d*)?|\\.\\d+)(?:[eEdD][+-]?\\d+)?';
const normalize = (x) => String(x ?? '').toLowerCase().trim().replace(/₂/g,'2').replace(/λ/g,'lambda').replace(/[–—−]/g,'-');
const pressure = (v,u) => ({pa:.001,kpa:1,mpa:1000,bar:100,hpa:.1,mbar:.1}[normalize(u)] ?? null) * v;
const fields = {
 gridSize:'单元数', operating:'求解操作压力 (kPa)', outletGauge:'出口表压 (kPa)', p:'绝对压力 (kPa)', gravity:'重力向量 (m/s²)',
 model:'燃烧模型', turbulence:'湍流模型', steady:'求解模式', flamelet:'火焰面类型', thermal:'能量处理', pv:'进度变量', pdf:'PDF 表文件',
 hash:'PDF 表 SHA-256', loss:'最大热损失比例', gain:'最大热增益比例', coTransport:'独立 CO 输运', outlet:'CO 取样面',
 weighting:'CO 加权方式', dt:'时间步长 (s)', average:'报告平均步数', cadence:'采样频率设置', version:'Fluent 版本',
 lambdaInput:'指定 λ', afr:'理论空燃比', measuredAir:'空气流率 (kg/s)', measuredFuel:'燃油流率 (kg/s)',
 measuredPrimary:'一次风 (kg/s)', measuredSecondary:'二次风 (kg/s)', split:'二次风率 (%)', wall:'壁面热边界', mech:'化学反应机理'
};
const compareKeys = ['gridSize','p','operating','outletGauge','gravity','steady','model','turbulence','flamelet','thermal','pv','loss','gain','pdf','hash','mech','coTransport','outlet','weighting','average','cadence','wall','measuredAir','measuredFuel','measuredPrimary','measuredSecondary','split','dt','version'];
const empty = () => ({facts:{},warnings:[],series:[],definitions:[],files:[]});
function fact(target,k,value,file,line='',kind='read'){
  if(!(k in fields) || value === null || value === '' || value === undefined) return;
  const entry = {value, file, line:String(line).trim().slice(0,240), kind};
  const list = target.facts[k] ??= [];
  if(!list.some(o=>o.value===value && o.file===file && o.kind===kind) && list.length<24) list.push(entry);
}
function chosen(run,k){
  const list=run.facts[k] ?? [];
  const same=(a,b)=>typeof a==='number'&&typeof b==='number'?Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(a),Math.abs(b)):normalize(a).replace(/\s+/g,' ')===normalize(b).replace(/\s+/g,' ');
  const actual=list.filter(x=>x.kind!=='hint');
  const usable=actual.length?actual:list;
  return {value:usable[0]?.value??null,kind:usable[0]?.kind??null,conflict:usable.some(o=>!same(o.value,usable[0].value)),sources:usable};
}
const punit = '(MPa|kPa|mbar|hPa|Pa|bar)';
function metadata(text,file,out){
  const detail = /^\s*(?:models|model settings|boundary conditions|solver controls|material properties|input summary|case settings|setup summary|flamelet generated manifold|燃烧模型|边界条件|求解控制)\s*[:=]?\s*$/im.test(text);
  const explicit = [];
  const byLine=text.split(/\r\n|\n|\r/);
  for(const src of byLine){
    const l=src.trim();
    if(!l || l.length>1000) continue;
    const add=(k,v,kind)=>fact(out,k,v,file,l,kind);
    const wh=l.match(/\b(Minimum|Maximum)\s+PDF\s+table\s+enthalpy\s+exceeded\s+in\s+([\d,]+)\s+cells?\b(?:\s+(?:on|in)\s+zone\s+([-\w.]+))?/i);
    if(wh){
      const e={side:wh[1].toLowerCase(), count:Number(wh[2].replace(/,/g,'')),zone:wh[3]??'未注明',file};
      const prev=out.warnings.find(x=>x.file===file&&x.zone===e.zone&&x.side===e.side);
      if(prev){prev.hits++;prev.max=Math.max(prev.max,e.count);prev.count=e.count;}
      else if(out.warnings.length<300) out.warnings.push({...e,hits:1,max:e.count});
      continue;
    }
    explicit.push(l);
    let m;
    if((m=l.match(/^\s*(?:total\s+(?:number\s+of\s+)?cells|number\s+of\s+cells|cell count|cells|总单元数|单元数|网格单元数)\s*[:=\t]\s*([\d,]+)(?:\s|$)/i))) add('gridSize',Number(m[1].replace(/,/g,'')));
    else if((m=l.match(/^\s*([\d,]+)\s+(?:mixed\s+|fluid\s+|total\s+)?cells?\s*[,.;]?\s*$/i))) add('gridSize',Number(m[1].replace(/,/g,'')));
    if((m=l.match(new RegExp('^\\s*(?:(species(?: model)?|fgm|flamelet)\\s+)?(operating pressure|operation pressure|操作压力|运行压力|(?:ambient )?absolute pressure|绝对压力|环境绝对压力|pressure outlet gauge pressure|outlet gauge pressure|出口表压)(?:\\s*\\[\\s*'+punit+'\\s*\\]|\\s*\\(\\s*'+punit+'\\s*\\))?\\s*[:=\\t]?\\s*('+nword+')\\s*'+punit+'?\\s*$', 'i')))){
      if(!m[1]){const key=/gauge|表压/i.test(m[2])?'outletGauge':/operat|操作|运行/i.test(m[2])?'operating':'p'; const u=m[6]||m[3]||m[4]; const v=num(m[5].replace(/,/g,'')); if(u&&v!==null&&(key!=='p'||v>0)) add(key,pressure(v,u));}
    }
    if((m=l.match(/^(?:gravity(?: acceleration)?|重力(?:加速度)?)\s*[:=\t]\s*([^;\r\n]+)$/i))){
      const vals=m[1].match(new RegExp(nword,'g'));
      if(vals?.length>=3) add('gravity',vals.slice(0,3).map(x=>Number(x.replace(/,/g,''))).join(', '));
    }
    const names=[
      ['model','(?:combustion model|species model|燃烧模型|组分模型)'],['turbulence','(?:turbulence(?: model)?|viscous model|湍流模型)'],
      ['steady','(?:time(?: formulation| model)?|flow time model|simulation type|solver time|求解模式|定常\\/瞬态)'],
      ['flamelet','(?:flamelet type|火焰面类型)'],['thermal','(?:energy treatment|thermal treatment|能量处理)'],
      ['pv','(?:progress variable(?: definition)?|反应进度变量(?:定义)?)'],['loss','(?:max(?:imum)?\\.? heat loss(?: fraction)?|最大热损失比例)'],
      ['gain','(?:max(?:imum)?\\.? heat gain(?: fraction)?|最大热增益比例)'],['wall','(?:wall thermal condition|thermal bc|壁面热边界)'],
      ['average','(?:average over(?: \\((?:timesteps|iterations)\\))?|平均步数)'],['cadence','(?:get data every|采样频率)'],
      ['mech','(?:chemistry mechanism|chemical mechanism|化学反应机理)']
    ];
    for(const [k,r] of names){
      m=l.match(new RegExp('^'+r+'\\s*[:=\\t]\\s*(.{1,170})$','i'));
      if(m && (k!=='steady'||/steady|transient|稳态|定常|瞬态/i.test(m[1]))) add(k,m[1]);
    }
    if((m=l.match(/^(?:ansys\s+)?fluent(?:\s+version)?\s*[:=]?\s*(\d{4}\s*R[123]|\d{2,}\.\d+(?:\.\d+)?)/i))) add('version',m[1]);
    if((m=l.match(/(?:^|\b)(?:SHA-?256(?:\s+of\s+PDF)?|PDF\s+SHA-?256)\s*[:=]\s*([a-f0-9]{64})(?![a-f0-9])/i))) add('hash',m[1].toLowerCase());
    if((m=l.match(/(?:reading(?:\s+pdf(?:\s+table)?)?\s+["']|^(?:pdf(?:\s+(?:table|file|filename|path))?|FGM table)\s*[:=]\s*["']?)([^"'\r\n]+?\.pdf(?:\.gz)?)/i))) add('pdf',m[1].trim());
    if(/^(?:fgm scalar transport|(?:independent|transported) co|独立\s*co\s*输运)\s*[:=\t]/i.test(l)){
      const sval=l.split(/[:=\t]/).slice(1).join(':').trim();
      if(/^(?:off|false|disabled|no|关闭|否|未开启)$/i.test(sval)) add('coTransport','关闭');
      else if(/^(?:on|true|enabled|yes|开启|是)$/i.test(sval)&&/co/i.test(l.split(/[:=\t]/)[0])||/\bco\b/i.test(sval)) add('coTransport','开启');
    }
    if((m=l.match(new RegExp('^(?:time step size|time-step size|delta-time|时间步长)\\s*[:=\\t]\\s*('+nword+')\\s*(?:\\[?s\\]?|seconds?)?$','i')))) add('dt',num(m[1]));
    if((m=l.match(new RegExp('^(?:lambda|excess air(?: coefficient| ratio)?|过量空气系数|λ)\\s*[:=\\t]\\s*('+nword+')\\s*$','i')))) add('lambdaInput',num(m[1]));
    if((m=l.match(new RegExp('^(?:stoich(?:iometric)?\\.? (?:air[- /]fuel ratio|AFR)|理论空燃比)\\s*[:=\\t]\\s*('+nword+')\\s*$','i')))) add('afr',num(m[1]));
    if((m=l.match(new RegExp('^(primary air|secondary air|total air|inlet air|fuel|diesel|一次风|二次风|总空气|空气|柴油|燃料)\\s*(?:mass (?:flow(?: rate)?)|质量流率|质量流量)\\s*(?:\\(\\s*(kg\\s*\\/\\s*s|kg\\s*\\/\\s*h|g\\s*\\/\\s*s)\\s*\\)|\\[\\s*(kg\\s*\\/\\s*s|kg\\s*\\/\\s*h|g\\s*\\/\\s*s)\\s*\\])?\\s*[:=\\t]\\s*('+nword+')\\s*(kg\\s*\\/\\s*s|kg\\s*\\/\\s*h|g\\s*\\/\\s*s)?\\s*$','i')))){
      const key=/primary|一次风/i.test(m[1])?'measuredPrimary':/secondary|二次风/i.test(m[1])?'measuredSecondary':/air|空气/i.test(m[1])?'measuredAir':'measuredFuel';
      const unit=(m[5]||m[2]||m[3]||'').replace(/\s/g,'').toLowerCase(),v=num(m[4]);if(unit&&v!==null&&v>=0)add(key,v*({'kg/s':1,'kg/h':1/3600,'g/s':1/1000}[unit]));
    }
  }
  if(detail&&!out.facts.model&&explicit.some(l=>/flamelet generated manifold|\bfgm\b/i.test(l))) fact(out,'model','FGM',file,'摘要含 Flamelet Generated Manifold');
  if(!out.facts.gridSize){
    const g=file.match(/(?:^|[^0-9])(\d+(?:\.\d+)?)\s*(万|[kKmM])(?=$|[^a-z0-9])/);
    if(g){const scale=({万:10000,k:1000,m:1000000})[g[2].toLowerCase()];if(scale)fact(out,'gridSize',Math.round(Number(g[1])*scale),file,'来自文件名，非读取网格','hint');}
  }
}
const lex = s => (s.match(/"(?:""|[^"])*"|[^\s()]+/g)??[]).map(x=>x.startsWith('"')?x.slice(1,-1).replace(/""/g,'"'):x);
function axisType(raw){
  const s=normalize(raw).replace(/\s+/g,' ');
  if(/flow[- _]?time|流动时间|物理时间|\btime\s*[\[(]\s*(s|sec)\s*[\])]|^time\s*\/\s*s$|^time[_ -]s$/.test(s)) return 'seconds';
  if(/^(?:iteration|iterations|iter[._ ]?|迭代(?:步|次数)?|niter)(?:\s*\([^)]*\))?$/.test(s)) return 'iteration';
  if(/^(?:time[- _]?step(?: index)?|timestep|时间步(?:编号)?|步数)$/.test(s)) return 'step';
  return /^time$|^时间$/.test(s)?'timeUnknown':null;
}
const axisName={seconds:'流动时间 (s)',iteration:'迭代步',step:'时间步编号',timeUnknown:'时间列（单位未确认）',row:'数据行'};
function identify(raw,file=''){
  const s=normalize(raw), a=normalize(file);
  const species=/(^|[^a-z])co\s*2([^a-z0-9]|$)|二氧化碳|carbon dioxide/.test(s)?'CO₂':
    /(^|[^a-z])co([^a-z0-9]|$)|一氧化碳|carbon monoxide/.test(s)?'CO':
    /(^|[^a-z])o\s*2([^a-z0-9]|$)|氧气|\boxygen\b/.test(s)?'O₂':
    /(^|[^a-z])h\s*2\s*o([^a-z0-9]|$)|水蒸气|water vapor/.test(s)?'H₂O':null;
  const kind=species??(/residual|残差|^continuity$|^[xyz]?-?velocity$|^premixc|^energy$|^epsilon$|^k$/.test(s)||/residual|残差/.test(a)?'残差':/temp|温度/.test(s)?'温度':'其他');
  let unit='?',hint=false;
  if(/kg\s*\/\s*kg|mass[- _]+fraction|质量分数/.test(s))unit='kg/kg';
  else if(/mass\s*%|wt\s*%|质量百分数/.test(s))unit='mass%';
  else if(/\bppmv\b|\bppm\b.*(?:mole|vol)|(?:mole|vol).*\bppm\b/.test(s))unit='ppmv';
  else if(/\bppm\b/.test(s))unit='ppm?';
  else if(/vol\.?\s*%|mole\s*%|体积百分|摩尔百分/.test(s))unit='vol%';
  else if(/mole[- _]+fraction|volume[- _]+fraction|mol\s*\/\s*mol|摩尔分数|体积分数/.test(s))unit='mol/mol';
  else if(/mass[- _](?:co2?|o2|h2o)(?:[^a-z0-9]|$)/.test(s)){unit='kg/kg';hint=true;}
  else if(kind==='温度'&&/\bkelvin\b|[\[(]\s*k\s*[\])]/.test(s))unit='K';
  else if(kind==='温度'&&/°c|℃|[\[(]\s*c\s*[\])]/.test(s))unit='°C';
  else if (kind==='残差')unit='residual';
  const basis=/(?:^|[\W_])dry(?=$|[\W_])|干基/.test(s)?'干基':/(?:^|[\W_])wet(?=$|[\W_])|湿基/.test(s)?'湿基':'未知';
  const method=/\b(?:transported|scalar[-_ ]co|co[-_ ]transport|premixed combustion)\b|独立输运/.test(s)?'独立输运':/lookup|look.?up|co[-_ ]tab|查表/.test(s)?'查表':'未注明';
  const smoothing=/instantaneous|瞬时|(?:^|[-_ ])raw(?:$|[-_ ])/.test(s)?'瞬时':/rolling|moving average|smoothed|滑动平均/.test(s)?'滑动平均':'未注明';
  return {kind, unit, hint, basis, method:kind==='CO'?method:'未注明',smoothing,label:String(raw).slice(0,220)};
}
function definitionRows(rows,file,out){
  if(rows.length<2)return false;
  const h=rows[0].map(normalize),ix=h.findIndex(x=>/^(?:name|report(?: definition)? name|报告名称|名称)$/.test(x)), v=h.findIndex(x=>/field variable|variable|变量/.test(x)), s=h.findIndex(x=>/surface|表面|面区/.test(x)), w=h.findIndex(x=>/report type|reduction|报告类型/.test(x)), av=h.findIndex(x=>/average over|平均步数/.test(x));
  if(ix<0||(v<0&&s<0)||(w<0&&v<0))return false;
  for(const row of rows.slice(1,151)){
    const name=String(row[ix]??'').trim(), f=String(row[v]??''), surface=String(row[s]??''), weighting=String(row[w]??''), avg=num(row[av]);
    if(!name)continue;
    out.definitions.push({name,f,surface,weighting,avg,file});
  }
  return true;
}
function addTable(headers,rows,file,out,headerFromName=false){
  if(!headers.length||!rows.length)return;
  if(rows.length>300000||rows.length*Math.min(headers.length,80)>1500000)throw Error("单个监测表过大，请在 Fluent 或表格工具中分段导出（不截断原始数据）。");
  if(definitionRows([headers,...rows],file,out))return;
  const ca=headers.map(axisType);let axis=ca.indexOf('seconds');
  if(axis<0)axis=ca.findIndex(v=>v!==null);
  const mode=axis>=0?ca[axis]:'row';
  for(let j=0;j<Math.min(headers.length,80);j++){
    if(ca[j]||/^(?:delta[-_ ]time|iters[-_ ]per[-_ ]timestep)$/.test(normalize(headers[j])))continue;
    const desc=identify(headers[j],file), points=[];
    for(let i=0;i<Math.min(rows.length,300000);i++){
      const row=rows[i], y=num(row[j]), x=axis>=0?num(row[axis]):i+1;
      if(x!==null)points.push({x,y,row:i+1});
    }
    if(!points.some(p=>p.y!==null))continue;
    out.series.push({...desc,axis:mode,axisLabel:axisName[mode],file,points,headerFromName});
  }
}
function textReport(text,file,out){
  const ls=text.replace(/^\ufeff/,'').split(/\r\n|\n|\r/);
  let start=-1,header=null;
  for(let i=0;i<Math.min(ls.length,350);i++){
    const l=ls[i].trim(), tok=lex(l);
    if(tok.length>=2&&axisType(tok[0])&&(!/[,;\t]/.test(l)||/^\(\s*"/.test(l))&&(l[0]==='"'||l.startsWith('("')||/\.out$/i.test(file))){
      const next=lex(ls[i+1]??'');
      const nextLine=(ls[i+1]??'').trim();
      if(next.length===tok.length&&axisType(next[0])&&nextLine.startsWith('(')){header=next;start=i+2;break;}
      if(next.length>=2&&num(next[0])!==null){header=tok;start=i+1;break;}
    }
  }
  if(header){
    const rows=[];
    for(const l of ls.slice(start)){const a=lex(l.trim());if(a.length>=2&&num(a[0])!==null)rows.push(a);}
    addTable(header,rows,file,out);return rows.length>0;
  }
  if(/\.xy$/i.test(file)){
    const ax=ls.map(x=>x.match(/^\s*\(labels\s+"([^"]+)"\s+"([^"]+)"\s*\)/i)).find(Boolean);
    const rows=ls.map(x=>lex(x.trim())).filter(r=>r.length===2&&num(r[0])!==null&&num(r[1])!==null);
    const starts=ls.filter(l=>/^\s*\(\(xy\/key\/label/i.test(l)).length;
    if(rows.length&&starts<=1){addTable(ax?[ax[1],ax[2]]:['x',file.replace(/\.[^.]+$/,'')],rows,file,out,!ax);return true;}
    if(starts>1)throw Error('XY 文件含多条数据段，先从 Fluent 分别导出或使用 CSV 保留各曲线名称。');
  }
  if(/\t/.test(text)&&definitionRows(ls.filter(l=>l.trim()).map(l=>l.split(/\t/).map(x=>x.trim())),file,out))return true;
  if(/(?:^|\r?\n)\s*iter(?:ation)?\s+continuity\s+/i.test(text)){
    let cols=null, rows=[];
    for(const l of ls){
      const a=lex(l.trim());
      if(/^iter(?:ation)?$/i.test(a[0]??'')&&/^continuity$/i.test(a[1]??'')){if(!cols)cols=a;continue;}
      if(cols&&a.length>=cols.length-1&&num(a[0])!==null&&a.slice(1,Math.min(4,cols.length)).every(x=>num(x)!==null))rows.push(a);
    }
    if(cols&&rows.length){addTable(cols.map((x,i)=>i===0?'Iteration':i===cols.length-1&&/^time\/iter$/.test(x)?'time/iter':'Residual '+x),rows,file,out);return true;}
  }
  if(!window.ImportFGM)return false;
  try{
    const t=window.ImportFGM.detectMatrix(window.ImportFGM.textMatrix(text));
    if(t.headerIndex<0)return false;
    const a=t.headers.some(axisType);
    const located=t.rows.filter(row=>row.filter(v=>num(v)!==null).length>=2).length;
    if(t.headers.length>=2&&(a||located>=Math.max(2,Math.ceil(t.rows.length*0.7)))){
      addTable(t.headers,t.rows,file,out);return true;
    }
  }catch(e){if(/单个监测表过大/.test(e.message))throw e;}
  return false;
}
function decoded(buf){
  const u=new Uint8Array(buf), enc=u[0]===255&&u[1]===254?'utf-16le':u[0]===254&&u[1]===255?'utf-16be':'utf-8';
  const text=new TextDecoder(enc).decode(u);return enc==='utf-8'&&text.includes('\ufffd')?new TextDecoder('gb18030').decode(u):text;
}
async function ingest(file){
  const name=file.name;
  if(/\.(?:cas|dat|msh)(?:\.h5|\.gz)?$|\.h5$/i.test(name))return {file:name,status:'native',parts:empty()};
  if(file.size>24*1024*1024)throw Error('单个文本限制 24 MiB；请按监测区间拆分后再导入。');
  const out=empty();
  if(/\.xlsx$/i.test(name)){
    const sheets=await window.ImportFGM.readFile(file);
    for(const sh of sheets){
      try{const t=window.ImportFGM.detectMatrix(sh.matrix);addTable(t.headers,t.rows,name+' / '+sh.name,out);}catch{}
    }
  }else{
    const text=decoded(await file.arrayBuffer());
    if(/\.json$/i.test(name)){
      const d=JSON.parse(text);
      if(d?.schema==='fgm-fluent-case-v1' && Array.isArray(d.facts)){
        for(const f of d.facts.slice(0,130))if(typeof f.value==='string'||finite(f.value))fact(out,f.key,f.value,name,String(f.source??'本机提取'),f.kind==='hint'?'hint':'read');
        if(Array.isArray(d.warnings)) for(const w of d.warnings.slice(0,15))if(typeof w==='string') out.files.push(w.slice(0,400));
      }else if(Array.isArray(d.headers)&&Array.isArray(d.rows))addTable(d.headers.slice(0,80),d.rows,name,out);
      else throw Error('JSON 须来自 FGM 本机算例提取器或「导出分析 JSON」。');
    }else{
      metadata(text,name,out);
      textReport(text,name,out);
    }
  }
  return {file:name,status:out.series.length||Object.keys(out.facts).length||out.definitions.length||out.warnings.length?'ok':'unknown',parts:out};
}
function combine(inputs,custom={}){
  const out=empty();
  for(const input of inputs){
    const d=input.parts;out.warnings.push(...d.warnings);out.series.push(...d.series);out.definitions.push(...d.definitions);out.files.push(...d.files);
    for(const [k,list] of Object.entries(d.facts))for(const a of list)fact(out,k,a.value,a.file,a.line,a.kind);
  }
  out.series=out.series.map((original,i)=>{
    let s={...original}, d=out.definitions.filter(d=>normalize(d.name)===normalize(s.label));
    if(d.length===1){
      d=d[0];
      const e=identify(d.f,d.file);s.definition=d;
      if(e.kind!=='其他')s.kind=e.kind;if(e.unit!=='?'&&!e.hint){s.unit=e.unit;s.hint=false;}
      if(e.basis!=='未知')s.basis=e.basis;if(e.method!=='未注明')s.method=e.method;
      if(s.smoothing==='未注明'){if(d.avg===1)s.smoothing='瞬时';else if(d.avg>1)s.smoothing='定义含平均；原始/平均待核对';}
    }
    return {...s,...(custom[i]??{})};
  });
  const defs=out.series.filter(s=>s.kind==='CO'&&s.definition);
  for(const s of defs){const d=s.definition;if(d.surface)fact(out,'outlet',d.surface,d.file,d.name);if(d.weighting)fact(out,'weighting',d.weighting,d.file,d.name);if(d.avg!==null)fact(out,'average',d.avg,d.file,d.name);}
  const op=chosen(out,'operating'),g=chosen(out,'outletGauge');
  if(chosen(out,'p').value===null&&finite(op.value)&&finite(g.value)&&!op.conflict&&!g.conflict&&op.value+g.value>0)fact(out,'p',op.value+g.value,'按 Fluent 边界换算','操作压力 + 出口表压；不是实测环境压力','derived');
  const mp=chosen(out,'measuredPrimary'),ms=chosen(out,'measuredSecondary');
  if(finite(mp.value)&&finite(ms.value)&&!mp.conflict&&!ms.conflict&&mp.value+ms.value>0){
    if(chosen(out,'split').value===null)fact(out,'split',ms.value/(mp.value+ms.value)*100,'由一次风、二次风流率计算','','derived');
    if(chosen(out,'measuredAir').value===null)fact(out,'measuredAir',mp.value+ms.value,'一次风 + 二次风','','derived');
  }
  const air=chosen(out,'measuredAir'),fuel=chosen(out,'measuredFuel'),afr=chosen(out,'afr');
  if(chosen(out,'lambdaInput').value===null&&[air,fuel,afr].every(o=>finite(o.value)&&o.value>0&&!o.conflict))fact(out,'lambdaInput',air.value/(fuel.value*afr.value),'由流率和已读理论空燃比计算','','derived');
  return out;
}
function windowed(s,percent=20){
  const ks=Array.isArray(s?.points)?s.points:[];
  const p=Math.max(1,Math.min(100,Number(percent)||20));
  return ks.slice(Math.max(0,ks.length-Math.max(1,Math.ceil(ks.length*p/100))));
}
function summary(s,percent){
  const w=windowed(s,percent), d=w.filter(p=>finite(p.y));
  if(!d.length)return null;
  let sum=0, lo=Infinity,hi=-Infinity, ti=0,tr=0, dup=0,back=0;
  for(let i=0;i<d.length;i++){const p=d[i];sum+=p.y;lo=Math.min(lo,p.y);hi=Math.max(hi,p.y);}
  const mean=sum/d.length, drift=d.length>1?(d.slice(Math.floor(d.length/2)).reduce((a,p)=>a+p.y,0)/Math.ceil(d.length/2)-d.slice(0,Math.floor(d.length/2)).reduce((a,p)=>a+p.y,0)/Math.floor(d.length/2)):null;
  const dt=w.slice(1).map((p,i)=>p.x-w[i].x), positive=dt.filter(v=>v>0).sort((a,b)=>a-b), mid=positive[Math.floor(positive.length/2)]??0;
  let spacingUnequal=false, gap=false;
  for(let i=1;i<w.length;i++){
    const del=dt[i-1];
    if(del===0)dup++;if(del<0)back++;
    if(del>0&&mid){if(Math.abs(del-mid)>Math.max(1e-10,mid*.02))spacingUnequal=true;if(del>5*mid)gap=true;}
    if(s.axis==='seconds'&&del>0&&finite(w[i-1].y)&&finite(w[i].y)){ti+=(w[i-1].y+w[i].y)*del/2;tr+=del;}
  }
  return {n:d.length,total:w.length,mean,min:lo,max:hi,peak:hi-lo,drift,sd:Math.sqrt(d.reduce((a,p)=>a+(p.y-mean)**2,0)/d.length),start:w[0].x,end:w.at(-1).x,dup,back,gap,spacingUnequal,timeMean:(s.axis==='seconds'&&tr>0&&!dup&&!back&&!gap&&d.length===w.length)?ti/tr:null};
}
function reduced(points,limit=1800){
  if(points.length<=limit)return points;
  const buckets=Math.max(1,Math.floor((limit-2)/2)), step=Math.ceil(points.length/buckets), keep=new Set([0,points.length-1]);
  for(let a=0;a<points.length;a+=step){
    let min=a, max=a;
    for(let j=a+1;j<Math.min(a+step,points.length);j++){if(points[j].y<points[min].y)min=j;if(points[j].y>points[max].y)max=j;}
    keep.add(min);keep.add(max);
  }
  return [...keep].sort((a,b)=>a-b).map(i=>points[i]);
}
const safeCell=x=>{let value=String(x??'');if(typeof x!=='number'&&/^[\t\r\n ]*[=+@-]/.test(value)&&num(value)===null)value="'"+value;return '"'+value.replace(/"/g,'""')+'"';};
function csv(rows){return '\ufeff'+rows.map(r=>r.map(safeCell).join(',')).join('\r\n')+'\r\n';}
window.FGMIntake={num,finite,fields,compareKeys,chosen,metadata,textReport,axisName,identify,ingest,combine,windowed,summary,reduced,csv,empty};
})();
