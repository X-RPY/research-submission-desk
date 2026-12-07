(() => {
  const baseRender = render;
  let discoveryResults = [];
  let localFileResults = [];

  db.outputs = (db.outputs || []).map(x=>({...x,tags:Array.isArray(x.tags)?x.tags:(typeof x.tags==="string"?x.tags.split(/[;,]/).map(t=>t.trim()).filter(Boolean):[]),indexings:Array.isArray(x.indexings)?x.indexings:(typeof x.indexings==="string"?x.indexings.split(/[;,]/).map(t=>t.trim()).filter(Boolean):[]),keywords:Array.isArray(x.keywords)?x.keywords:(typeof x.keywords==="string"?x.keywords.split(/[;,]/).map(t=>t.trim()).filter(Boolean):[])}));
  db.targets = db.targets || [];
  db.scholarProfile = db.scholarProfile || { url: "", citations: "", h: "", i10: "", updated: "" };
  db.roots = db.roots || [];
  db.responseLogs = db.responseLogs || [];

  const saveLocal = () => { localStorage.setItem("submissions-desk-v1", JSON.stringify(db)); window.queueSharedRecordsSave?.(); };
  const esc2 = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const currentProject = id => db.projects.find(p => p.id === id);
  const formatDate = () => new Date().toISOString().slice(0, 10);
  const codeLinkValues = value => {
    const values = Array.isArray(value) ? value : String(value || "").split(/[;,，；|\n]/);
    return values.map(item => {
      if (item && typeof item === "object") return String(item.url || item.href || "").trim();
      return String(item || "").trim();
    }).filter(Boolean);
  };
  const safeHttpUrl = value => {
    const text = String(value || "").trim();
    if (!/^https?:\/\//i.test(text)) return "";
    try { const parsed = new URL(text); return ["http:", "https:"].includes(parsed.protocol) ? text : ""; }
    catch { return ""; }
  };
  const codeLinkLabel = value => {
    try {
      const host = new URL(value).hostname.toLowerCase().replace(/^www\./, "");
      return host === "github.com" ? "GitHub" : host === "gitlab.com" ? "GitLab" : host === "gitee.com" ? "Gitee" : host;
    } catch { return "代码链接"; }
  };
  const renderCodeLinks = record => {
    const links = codeLinkValues(record.codeLinks || record.codeUrl || record.repositoryUrl).map(safeHttpUrl).filter(Boolean);
    const status = record.codeStatus || (links.length ? "公开状态待核验" : "未检查");
    const statusText = status ? `<small>代码：${esc2(status)}${record.codePath ? ` · 本地目录：${esc2(record.codePath)}` : ""}</small>` : "";
    const linkText = links.length ? `<small>代码仓库 / 归档链接：<span class="code-links">${links.map(url => `<a href="${esc2(url)}" title="${esc2(url)}" target="_blank" rel="noopener noreferrer">${esc2(codeLinkLabel(url))} ↗</a>`).join("")}</span></small>` : "";
    const note = record.codeNotes ? `<small>代码核验备注：${esc2(record.codeNotes)}</small>` : "";
    const folderButton = record.codePath ? `<button class="button open-local-folder" data-path="${esc2(record.codePath)}">打开代码目录</button>` : "";
    return `${statusText}${linkText}${note}${folderButton}`;
  };
  const totalsByType = type => db.outputs.filter(x => x.type === type).length;
  const projects = db.projects;
  const extraStyle = document.createElement("style");
  extraStyle.textContent = ".tag-grid{display:flex;flex-wrap:wrap;gap:7px}.tag-option{display:inline-flex;align-items:center;gap:4px;border:1px solid var(--line);border-radius:4px;padding:5px 8px;background:#fff;font-size:12px}.code-links{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}.code-links a{color:var(--green);text-decoration:underline;overflow-wrap:anywhere}.output-summary>strong{display:block;overflow-wrap:anywhere}.output-summary>small{display:block;overflow-wrap:anywhere}.output-details{margin-top:8px;border-top:1px solid var(--line);padding-top:7px}.output-details>summary{cursor:pointer;color:var(--green);font-size:12px}.output-details[open]>summary{margin-bottom:6px}.output-details>*{overflow-wrap:anywhere}.response-text{white-space:pre-wrap;color:var(--ink);margin:8px 0}.response-meta{color:var(--muted);font-size:12px}.modal{width:min(760px,calc(100vw - 32px));max-height:calc(100dvh - 36px);display:flex;flex-direction:column}.modalbody{min-height:0;overflow:auto;overscroll-behavior:contain}.modalbody>.grid2{align-content:start}.modalbody .formrow{align-content:start;align-self:start;min-width:0}.modalbody .formrow input.field,.modalbody .formrow select.field,.modalbody .formrow textarea{width:100%;min-width:0;min-height:40px}.modalbody .formrow input[type=number]{height:40px;align-self:start}.modalbody .formrow textarea{min-height:90px}.modalfoot{flex:none}.local-result{display:flex;justify-content:space-between;align-items:center;gap:12px;min-width:0;overflow:hidden}.local-result .taskline{flex:1;min-width:0}.local-result .taskline>span{min-width:0;overflow-wrap:anywhere;word-break:break-word}.local-result .button{flex:none}@media(max-width:650px){.modalback{padding:8px}.modal{width:100%;max-height:calc(100dvh - 16px)}.modalbody{padding:14px}.modalbody>.grid2{grid-template-columns:1fr}.modalbody .formrow.full{grid-column:auto}.local-result{align-items:flex-start;flex-direction:column}}";
  document.head.append(extraStyle);

  document.querySelectorAll('#nav button[data-view="targets"]').forEach(button => button.remove());
  document.querySelectorAll("#nav button").forEach(button => {
    if (["outputs", "discovery", "archive", "targets"].includes(button.dataset.view)) return;
  });

  const nav = document.getElementById("nav");
  if (!nav.querySelector('button[data-view="localfiles"]')) {
    const filesButton = document.createElement("button"); filesButton.dataset.view = "localfiles"; filesButton.textContent = "本地文件索引";
    const archiveButton = nav.querySelector('button[data-view="archive"]');
      if (archiveButton) archiveButton.after(filesButton); else nav.append(filesButton);
  }
  if (!nav.querySelector('button[data-view="responses"]')) {
    const responseButton = document.createElement("button");
    responseButton.dataset.view = "responses";
    responseButton.textContent = "审稿回复";
    const targetButton = nav.querySelector('button[data-view="targets"]');
    if (targetButton) targetButton.after(responseButton); else nav.append(responseButton);
  }
  nav.onclick = event => {
    const button = event.target.closest("button[data-view]");
    if (!button) return;
    view = button.dataset.view;
    render();
  };

  render = function () {
    if (db.projects !== projects) { projects.splice(0, projects.length, ...(db.projects || [])); db.projects = projects; }
    db.outputs = (db.outputs || []).map(x=>({...x,tags:Array.isArray(x.tags)?x.tags:(typeof x.tags==="string"?x.tags.split(/[;,]/).map(t=>t.trim()).filter(Boolean):[]),indexings:Array.isArray(x.indexings)?x.indexings:(typeof x.indexings==="string"?x.indexings.split(/[;,]/).map(t=>t.trim()).filter(Boolean):[]),keywords:Array.isArray(x.keywords)?x.keywords:(typeof x.keywords==="string"?x.keywords.split(/[;,]/).map(t=>t.trim()).filter(Boolean):[])}));
    db.targets = db.targets || [];
    db.responseLogs = db.responseLogs || [];
    if (view === "projects" && projectPage === "投稿目标") {
      document.querySelectorAll("#nav button").forEach(b => b.classList.toggle("active", b.dataset.view === "projects"));
      document.getElementById("pageTitle").textContent = "项目总览 · 投稿目标";
      document.getElementById("addBtn").classList.add("hidden");
      document.getElementById("content").innerHTML = outputProjectTargetsPage();
      bindPage();
      return;
    }
    if (!["outputs", "discovery", "archive", "localfiles", "targets", "responses"].includes(view)) {
      const result = baseRender();
      if (view === "projects" && tab === "venues") bindProjectTargetActions();
      return result;
    }
    document.querySelectorAll("#nav button").forEach(b => b.classList.toggle("active", b.dataset.view === view));
    const titles = { outputs: "成果与统计", discovery: "学术检索", archive: "成果归档", localfiles: "本地文件索引", targets: "目标期刊会议", responses: "审稿回复" };
    document.getElementById("pageTitle").textContent = titles[view];
    document.getElementById("addBtn").classList.add("hidden");
    const root = document.getElementById("content");
    root.innerHTML = view === "outputs" ? outputPage() : view === "discovery" ? discoveryPage() : view === "archive" ? archivePage() : view === "localfiles" ? localFilesPage() : view === "targets" ? targetPage() : responsePage();
    if (view === "outputs") document.querySelectorAll(".output-record").forEach(record => {
      if (record.dataset.collapsible === "true") return;
      const summary = document.createElement("div"); summary.className = "output-summary";
      const details = document.createElement("details"); details.className = "output-details";
      const toggle = document.createElement("summary"); toggle.textContent = "展开成果详情";
      details.append(toggle);
      [...record.children].forEach((child, i) => {
        if (i < 2) summary.append(child); else details.append(child);
      });
      record.append(summary, details); record.dataset.collapsible = "true";
    });
    bindPage();
  };

  function outputPage() {
    const verified = db.outputs.filter(x => x.status === "本人已确认");
    const byYear = Object.entries(db.outputs.reduce((acc,x)=>{const year=x.year||"年份未知";acc[year]=(acc[year]||0)+1;return acc},{})).sort((a,b)=>String(b[0]).localeCompare(String(a[0])));
    const citationsBySource = {};
    verified.forEach(x => { const k = x.citationSource || "来源未记录"; citationsBySource[k] = (citationsBySource[k] || 0) + (+x.citations || 0); });
    const list = db.outputs.filter(x => `${x.title} ${x.venue} ${x.doi} ${x.arxiv} ${x.project} ${(x.authors||[]).join?.(" ")||x.authors||""} ${(x.keywords||[]).join(" ")} ${(x.tags||[]).join(" ")} ${(x.indexings||[]).join(" ")} ${x.folder||""} ${x.manuscriptPath||""} ${x.materialPaths||""} ${x.codeStatus||""} ${codeLinkValues(x.codeLinks || x.codeUrl || x.repositoryUrl).join(" ")} ${x.codePath||""} ${x.codeNotes||""}`.toLowerCase().includes((window.outputFilter || "").toLowerCase()));
    const rankTags = ["CCF-A","CCF-B","CCF-C","CORE-A*","CORE-A","CORE-B","CORE-C","CACR-A","CACR-B","CACR-C","SCI-Q1","SCI-Q2","领域顶会","领域顶刊"];
    const rankCounts = rankTags.map(tag=>[tag,db.outputs.filter(x=>(x.tags||[]).includes(tag)).length]).filter(([,n])=>n);
    const indexCounts=[...new Set(db.outputs.flatMap(x=>x.indexings||[]))].sort().map(tag=>[tag,db.outputs.filter(x=>(x.indexings||[]).includes(tag)).length]);
    const codeCounts=["公开","部分公开","有代码但未公开","无代码","公开状态待核验"].map(status=>[status,db.outputs.filter(x=>x.codeStatus===status).length]).filter(([,n])=>n);
    return `<section class="stats">
      <div class="stat"><small>已登记成果</small><b>${db.outputs.length}</b></div>
      <div class="stat"><small>期刊论文</small><b>${totalsByType("期刊")}</b></div>
      <div class="stat"><small>会议论文</small><b>${totalsByType("会议")}</b></div>
      <div class="stat"><small>预印本</small><b>${totalsByType("预印本")}</b></div>
      <div class="stat"><small>软件 / 数据 / 专利</small><b>${db.outputs.filter(x => ["软件", "数据集", "专利"].includes(x.type)).length}</b></div>
      <div class="stat"><small>本人确认成果</small><b>${verified.length}</b></div>
      <div class="stat"><small>待核验记录</small><b>${db.outputs.length-verified.length}</b></div>
      <div class="stat"><small>已发表 / 已接收</small><b>${db.outputs.filter(x=>["已发表","已接收","Published","Accepted"].includes(x.publicationStatus||x.status)).length}</b></div>
      <div class="stat"><small>审稿意见未完成</small><b>${db.responseLogs.filter(x=>x.status!=="已完成"&&x.status!=="不采纳").length}</b></div>
      <div class="stat"><small>Scholar 总引用快照</small><b>${esc2(db.scholarProfile.citations || "未录入")}</b></div>
      <div class="stat"><small>Scholar h-index 快照</small><b>${esc2(db.scholarProfile.h || "未录入")}</b></div>
    </section>
    <div class="layout">
      <section class="panel"><div class="panel-head"><div><h2>个人成果库</h2><p>手动登记单篇成果，或批量导入 AI 按模板整理的 JSON / CSV；导入会按 DOI 和 arXiv ID 检查重复。导入时可选择每条成果创建进行中项目、创建已完成项目，或只登记在成果库；项目详情也可按相同方式导入</p></div><button class="button primary" id="newOutput">＋ 手动登记</button></div>
        <div class="panel-body"><div class="hint" id="recordsSyncState">记录正在同步到本机共享库。</div><div class="toolbar"><input id="outputFilter" class="field" value="${esc2(window.outputFilter || "")}" placeholder="搜索标题、作者、标签、代码仓库或文件位置"><select id="importProjectMode" class="field" aria-label="导入后项目状态"><option value="new">创建进行中项目</option><option value="completed">创建已完成项目</option><option value="library">只登记到成果库</option></select><button class="button" id="importBib">批量导入成果</button><a class="button" href="templates/成果导入模板.json" download>JSON 模板</a><a class="button" href="templates/成果导入模板.csv" download>CSV 模板</a><a class="button" href="templates/AI整理成果提示词.md" download>AI 整理提示词</a><input hidden type="file" id="bibFile" accept=".json,.csv,.bib,.bibtex"></div>
        <div class="hint">年度记录：${byYear.map(([y,n])=>`${esc2(y)}：${n}`).join(" · ")||"暂无成果"}</div>
        ${rankCounts.length?`<div class="hint">分级统计：${rankCounts.map(([tag,n])=>`${esc2(tag)} ${n}`).join(" · ")}</div>`:""}
        ${indexCounts.length?`<div class="hint">收录统计：${indexCounts.map(([tag,n])=>`${esc2(tag)} ${n}`).join(" · ")}</div>`:""}
        ${codeCounts.length?`<div class="hint">代码状态统计（按登记值）：${codeCounts.map(([status,n])=>`${esc2(status)} ${n}`).join(" · ")}</div>`:""}
        ${list.map((x, index) => `<div class="venue output-record"><strong>${esc2(x.title || "无标题")} <span class="badge">${esc2(x.type || "未分类")}</span> <span class="badge">${esc2(x.year || "年份未知")}</span> <span class="badge">${esc2(x.workflowStatus || x.status || "待核实")}</span></strong><small>${esc2((Array.isArray(x.authors)?x.authors.join(", "):x.authors)||"作者未录")} · ${esc2(x.venue || "venue 未录")} · 项目 ${esc2(x.project || "未关联")}</small><small>${x.doi ? `DOI ${esc2(x.doi)} · ` : ""}${x.arxiv ? `arXiv ${esc2(x.arxiv)} · ` : ""}引用 ${esc2(x.citations || 0)}（${esc2(x.citationSource || "来源未知")}，${esc2(x.citationDate || "日期未知")}）</small>${(x.tags||[]).length?`<small>标签：${x.tags.map(t=>`<span class="badge">${esc2(t)}</span>`).join(" ")}</small>`:""}${(x.indexings||[]).length?`<small>收录：${x.indexings.map(t=>`<span class="badge">${esc2(t)}</span>`).join(" ")}</small>`:""}${(x.keywords||[]).length?`<small>关键词：${esc2(x.keywords.join(" · "))}</small>`:""}${x.relation ? `<small>版本关系：${esc2(x.relation)}</small>` : ""}${x.folder||x.manuscriptPath||x.materialPaths?`<small>文件：${esc2(x.folder||"")} ${esc2(x.manuscriptPath||"")} ${esc2(x.materialPaths||"")}</small>`:""}${renderCodeLinks(x)}${x.notes?`<small>备注：${esc2(x.notes)}</small>`:""}${x.url ? `<small><a href="${esc2(x.url)}" target="_blank" rel="noopener">打开记录来源 ↗</a></small>` : ""}${x.folder?`<button class="button open-local-folder" data-path="${esc2(x.folder)}">打开工作文件夹</button>`:""}<button class="button edit-output" data-index="${db.outputs.indexOf(x)}">编辑</button> <button class="button delete-output" data-index="${db.outputs.indexOf(x)}">删除</button></div>`).join("") || `<div class="empty">还没有成果记录。可手动添加，或从学术检索结果导入。</div>`}</div></section>
      <section class="panel"><div class="panel-head"><div><h2>Google Scholar 指标快照</h2><p>Scholar 没有稳定公开作者成果 API；本人主页和指标由你核对录入</p></div></div><div class="panel-body"><div class="grid2"><div class="formrow full"><label>个人 Scholar 主页</label><input id="scholarUrl" class="field" value="${esc2(db.scholarProfile.url)}" placeholder="https://scholar.google.com/citations?user=..."></div><div class="formrow"><label>总引用数</label><input id="scholarCitations" class="field" type="number" value="${esc2(db.scholarProfile.citations)}"></div><div class="formrow"><label>h-index</label><input id="scholarH" class="field" type="number" value="${esc2(db.scholarProfile.h)}"></div><div class="formrow"><label>i10-index</label><input id="scholari10" class="field" type="number" value="${esc2(db.scholarProfile.i10)}"></div><div class="formrow"><label>快照日期</label><input id="scholarUpdated" class="field" type="date" value="${esc2(db.scholarProfile.updated)}"></div></div><div class="form-actions"><button class="button" id="openScholar">打开主页</button><button class="button primary" id="saveScholar">保存指标快照</button></div><p class="hint">不同平台引用统计不可相加。成果表逐条保存引用来源与日期；BibTeX 导入通常不含引用数。</p><hr><h3>各来源引用合计</h3>${Object.entries(citationsBySource).map(([s,n]) => `<div>${esc2(s)}：${n}</div>`).join("") || `<div class="hint">本人确认成果尚无引用快照</div>`}</div></section>
    </div>`;
  }

  function discoveryPage() {
    return `<div class="layout"><section class="panel"><div class="panel-head"><div><h2>学术成果检索</h2><p>arXiv 与 OpenAlex 在线查找作品；核对作者身份后再计入本人成果</p></div></div><div class="panel-body"><div class="grid2"><div class="formrow"><label>标题 / 关键词</label><input id="academicQuery" class="field" placeholder="论文标题、DOI 或关键词"></div><div class="formrow"><label>作者名 / OpenAlex 作者检索</label><input id="academicAuthor" class="field" placeholder="检索候选作者，需核对 ORCID 和作品"></div></div><div class="form-actions"><button class="button" id="arxivSearch">检索 arXiv</button><button class="button primary" id="openalexSearch">检索 OpenAlex</button></div><div id="academicResults" class="subhead">输入标题或作者开始检索</div><div class="sectionbar" style="margin-top:20px"><div><b>Google Scholar</b><div class="hint">导入 Scholar 导出的 BibTeX；指标和作者归属请本人核实。</div></div><button class="button" id="openScholarSearch">打开 Google Scholar ↗</button></div><p class="hint">各平台引用数口径不同，不会合并相加；检索到的同名作者不会自动认定为本人。</p></div></section>
    <section class="panel"><div class="panel-head"><div><h2>期刊 / 会议 CFP 检索</h2><p>通过 ccfcfp.com 只读 MCP 查询；搜索候选后可查看具体届次和投稿轮次</p></div><a class="button" href="https://ccfcfp.com/" target="_blank" rel="noopener">打开 ccfcfp.com ↗</a></div><div class="panel-body"><div class="toolbar"><select id="venueKind" class="field"><option value="conferences">会议</option><option value="journals">期刊</option></select><input id="venueQuery" class="field" placeholder="名称 / 缩写 / 关键词"><select id="venueCategory" class="field"><option value="">全部领域</option><option value="SC">安全与密码</option><option value="CT">计算理论</option><option value="AI">人工智能</option><option value="MX">交叉</option></select><select id="venueRank" class="field"><option value="">全部等级</option><option>A</option><option>B</option><option>C</option></select><button class="button primary" id="venueSearch">检索</button></div><div id="venueResults" class="subhead">填写关键词或选择分类检索会议和期刊。</div><div id="venueDetails"></div><p class="hint">ccfcfp 级别是目录来源记录，不代表目标适配已核验。目录快照时间不等于人工核验时间；历史录用率不等于个人录用概率。</p></div></section></div>`;
  }

  function outputProjectTargetsPage() { return `<div class="sectionbar" style="margin:0 0 14px"><button class="button" id="returnProjectOverview">← 返回项目总览</button><span class="hint">投稿目标按研究项目分组管理</span></div>${targetPage()}`; }

  function bindProjectTargetActions() {
    const add=document.getElementById("addProjectTarget");
    if(add){const projectId=selected;add.onclick=()=>targetDialog({project:projectId,venue:"",kind:"会议",status:"待评估",verified:false})}
    document.querySelectorAll(".edit-project-target").forEach(button=>button.onclick=event=>{event.stopPropagation();const index=+button.dataset.index;targetDialog(db.targets[index],index)});
    document.querySelectorAll(".delete-project-target").forEach(button=>button.onclick=event=>{event.stopPropagation();const index=+button.dataset.index;db.targets.splice(index,1);saveLocal();render()});
  }

  function targetPage() {
    const byProject = projects.map(p => ({ p, items: db.targets.filter(x => x.project === p.id) }));
    const complete = db.targets.filter(x => x.status === "已投稿" || x.actual).length;
    const ranks=["CCF A","CCF B","CCF C","CORE A*","CORE A","CORE B","CORE C","CACR A","CACR B","CACR C"];
    const rankCounts=ranks.map(r=>[r,db.targets.filter(t=>(t.level||"").toUpperCase().replaceAll("-"," ").includes(r)).length]).filter(([,n])=>n);
    return `<section class="stats"><div class="stat"><small>目标组合</small><b>${db.targets.length}</b></div><div class="stat"><small>会议 / 期刊目标</small><b>${db.targets.filter(x=>x.kind==="会议").length} / ${db.targets.filter(x=>x.kind==="期刊").length}</b></div><div class="stat"><small>已核验适配</small><b>${db.targets.filter(x => x.verified).length}</b></div><div class="stat"><small>已实际投稿</small><b>${complete}</b></div><div class="stat"><small>预计投稿日期已设</small><b>${db.targets.filter(x => x.planned).length}</b></div></section>${rankCounts.length?`<div class="hint">目标分级统计：${rankCounts.map(([r,n])=>`${esc2(r)} ${n}`).join(" · ")}。仅按目标记录等级字段计数。</div>`:""}<div class="panel"><div class="panel-head"><div><h2>目标期刊与会议</h2><p>记录优先级、投稿计划、实际日期、官方截稿、届次、目录来源和核验进度</p></div><button class="button primary" id="addTarget">＋ 添加目标</button></div><div class="panel-body">${byProject.map(({p,items}) => `<h3 class="subhead">${esc2(p.id)} · ${esc2(p.name)}</h3>${items.map((t,i) => `<div class="venue"><strong>${esc2(t.venue)} <span class="badge">${esc2(t.kind)}</span> <span class="badge">${esc2(t.level || "级别未核验")}</span> <span class="badge ${t.verified ? "status" : "alert"}">${t.verified ? "已核验" : "待核验"}</span></strong><small>届次/轮次：${esc2(t.edition||"未选届次")} ${t.round?`/ Round ${esc2(t.round)}`:""} · 状态：${esc2(t.conditionNow||t.status||"待评估")}</small><small>预计投稿：${esc2(t.planned || "未设")} · 官方截稿：${esc2(t.deadline || "未核实")} ${esc2(t.deadlineTimezone||"")} · 实际投稿：${esc2(t.actual || "未投稿")}</small>${t.abstractRequirement?`<small>摘要注册要求：${esc2(t.abstractRequirement)}</small>`:""}${t.source?`<small>来源：${esc2(t.source)} · 目录快照：${esc2(t.sourceSnapshot||"未知")}（不等同人工核验时间）</small>`:""}${t.officialUrl?`<small><a href="${esc2(t.officialUrl)}" target="_blank" rel="noopener">官方届次页面 ↗</a> ${t.sourceUrl?`· <a href="${esc2(t.sourceUrl)}" target="_blank" rel="noopener">目录记录 ↗</a>`:""}</small>`:""}<small>${esc2(t.note || "")}</small><button class="button edit-target" data-index="${db.targets.indexOf(t)}">编辑</button> <button class="button delete-target" data-index="${db.targets.indexOf(t)}">删除</button></div>`).join("") || `<div class="hint">尚未添加目标</div>`}`).join("")}</div></div>`;
  }

  function responsePage() {
    const query=(window.responseFilter||"").toLowerCase();
    const rows=db.responseLogs.map((x,index)=>({...x,index})).filter(x=>`${x.paper||""} ${x.venue||""} ${x.reviewer||""} ${x.comment||""} ${x.reply||""} ${x.project||""}`.toLowerCase().includes(query));
    const open=db.responseLogs.filter(x=>!(["已完成","不采纳"].includes(x.status))).length;
    return `<section class="stats"><div class="stat"><small>意见条目</small><b>${db.responseLogs.length}</b></div><div class="stat"><small>待处理</small><b>${open}</b></div><div class="stat"><small>已完成回应</small><b>${db.responseLogs.filter(x=>x.status==="已完成").length}</b></div><div class="stat"><small>关联稿件</small><b>${new Set(db.responseLogs.map(x=>x.paper).filter(Boolean)).size}</b></div></section><section class="panel"><div class="panel-head"><div><h2>审稿意见与逐条回复</h2><p>一条记录对应一位审稿人/编辑的一条意见；保存原文、回应、修改位置及当前状态</p></div><button class="button primary" id="newResponse">＋ 新增意见 / 回复</button></div><div class="panel-body"><input class="field" id="responseFilter" value="${esc2(window.responseFilter||"")}" placeholder="搜索稿件、venue、审稿人或意见">${rows.map(x=>`<div class="review response-record"><strong>${esc2(x.paper||"未命名稿件")} · ${esc2(x.round||"轮次未录")} · ${esc2(x.reviewer||"审稿人未录")}</strong><div class="response-meta">项目 ${esc2(x.project||"未关联")} · ${esc2(x.venue||"venue 未录")} · 状态 ${esc2(x.status||"待处理")} ${x.updated?`· 更新 ${esc2(x.updated)}`:""}</div><div class="response-text"><b>审稿意见：</b>${esc2(x.comment||"")}</div><div class="response-text"><b>作者回应：</b>${esc2(x.reply||"尚未撰写")}</div>${x.manuscriptLocation?`<div class="response-meta">稿件位置：${esc2(x.manuscriptLocation)}</div>`:""}${x.changeLocation?`<div class="response-meta">修改位置：${esc2(x.changeLocation)}</div>`:""}${x.note?`<div class="response-meta">备注：${esc2(x.note)}</div>`:""}<button class="button edit-response" data-index="${x.index}">编辑</button> <button class="button delete-response" data-index="${x.index}">删除</button></div>`).join("")||`<div class="empty">还没有审稿回复记录</div>`}</div></section>`;
  }

  function responseDialog(record={},index=-1) {
    modal(index<0?"新增审稿意见与回复":"编辑审稿意见与回复",`<div class="grid2"><div class="formrow"><label>关联论文</label><input id="rPaper" class="field" value="${esc2(record.paper||"")}" placeholder="论文标题或项目编号"></div><div class="formrow"><label>项目</label><select id="rProject" class="field"><option value="">未关联</option>${projects.map(p=>`<option value="${esc2(p.id)}" ${record.project===p.id?"selected":""}>${esc2(p.id)} · ${esc2(p.name)}</option>`).join("")}</select></div><div class="formrow"><label>投稿 venue</label><input id="rVenue" class="field" value="${esc2(record.venue||"")}"></div><div class="formrow"><label>审稿轮次</label><input id="rRound" class="field" value="${esc2(record.round||"")}" placeholder="例如 R1 / R2"></div><div class="formrow"><label>审稿人 / 编辑</label><input id="rReviewer" class="field" value="${esc2(record.reviewer||"")}" placeholder="Reviewer 1 / AE"></div><div class="formrow"><label>意见编号</label><input id="rItem" class="field" value="${esc2(record.itemId||"")}" placeholder="如 2.3 / Major-1"></div><div class="formrow"><label>状态</label><select id="rStatus" class="field">${["待处理","处理中","已完成","不采纳"].map(s=>`<option ${record.status===s?"selected":""}>${s}</option>`).join("")}</select></div><div class="formrow"><label>回应日期</label><input id="rDate" class="field" type="date" value="${esc2(record.updated||"")}"></div><div class="formrow full"><label>审稿意见原文</label><textarea id="rComment">${esc2(record.comment||"")}</textarea></div><div class="formrow full"><label>作者逐条回应</label><textarea id="rReply">${esc2(record.reply||"")}</textarea></div><div class="formrow full"><label>稿件/工作区位置</label><input id="rManuscript" class="field" value="${esc2(record.manuscriptLocation||"")}" placeholder="主稿目录、文件名或云端链接"></div><div class="formrow full"><label>对应修改位置</label><input id="rChange" class="field" value="${esc2(record.changeLocation||"")}" placeholder="章节、页码、行号、版本号"></div><div class="formrow full"><label>备注 / 尚存问题</label><textarea id="rNote">${esc2(record.note||"")}</textarea></div></div>`,()=>{const entry={...(record||{}),paper:document.getElementById("rPaper").value.trim(),project:document.getElementById("rProject").value,venue:document.getElementById("rVenue").value.trim(),round:document.getElementById("rRound").value.trim(),reviewer:document.getElementById("rReviewer").value.trim(),itemId:document.getElementById("rItem").value.trim(),status:document.getElementById("rStatus").value,updated:document.getElementById("rDate").value,comment:document.getElementById("rComment").value,reply:document.getElementById("rReply").value,manuscriptLocation:document.getElementById("rManuscript").value.trim(),changeLocation:document.getElementById("rChange").value.trim(),note:document.getElementById("rNote").value};if(!entry.paper||!entry.comment)throw alert("请填写稿件名称和审稿意见原文");if(index<0)db.responseLogs.unshift(entry);else db.responseLogs[index]=entry});
  }

  function archivePageLegacy() {
    return `<section class="stats"><div class="stat"><small>归档清单</small><b id="archiveCount">未连接</b></div><div class="stat"><small>本地检索</small><b id="localSearchState">检查中</b></div><div class="stat"><small>Everything</small><b id="everythingState">检测中</b></div><div class="stat"><small>单文件上限</small><b>100 MB</b></div></section><div class="layout"><section class="panel"><div class="panel-head"><div><h2>成果文件归档</h2><p>上传至本机 data/archive，按年/月存放，保留 SHA-256 文件指纹</p></div></div><div class="panel-body"><input type="file" multiple id="archiveUpload"><button class="button primary" id="uploadArchive">上传成果</button><div id="uploadLog" class="hint"></div><div class="subhead">归档检索</div><input class="field" id="archiveQuery" placeholder="文件名关键字"><div id="archiveItems"></div></div></section><section class="panel"><div class="panel-head"><div><h2>电脑成果检索</h2><p>首选 Everything 本机 HTTP/CLI；不可用时扫描你明确添加的文件夹</p></div></div><div class="panel-body"><div class="formrow"><label>允许扫描的目录（每行一个路径）</label><textarea id="scanRoots" placeholder="C:\\Research">${esc2(db.roots.join("\\n"))}</textarea></div><div class="form-actions"><button class="button" id="saveRoots">保存检索目录</button></div><div class="formrow" style="margin-top:14px"><label>Everything CLI 可执行文件（可选）</label><input id="esPath" class="field" placeholder="例如 C:\\Program Files\\Everything\\es.exe"><small class="hint">本机已安装 Everything，但未检测到 es.exe。若启用 HTTP Server，请仅监听本机回环地址。</small></div><div class="formrow" style="margin-top:14px"><label>文件名关键词</label><input id="fileQuery" class="field" placeholder="quantum key agreement .tex"></div><div class="form-actions"><button class="button primary" id="searchFiles">检索文件</button><button class="button" id="aiOrganize">AI 整理所选文件</button></div><div id="searchSource" class="hint"></div><div id="fileResults"></div><div class="formrow" style="margin-top:18px"><label>AI OpenAI-compatible 服务</label><input id="aiEndpoint" class="field" value="http://127.0.0.1:11434/v1/chat/completions"><input id="aiModel" class="field" placeholder="模型名称，例如本地模型 ID"><input id="aiKey" type="password" class="field" placeholder="可选 API Key，不会被本程序保存"><label><input id="aiConsent" type="checkbox"> 我确认只发送已勾选文件的名称、路径和扩展名到该 AI 端点。</label><small class="hint">不会上传文件内容，也不会自动移动/重命名文件；外部端点需二次确认。</small></div></div></section></div>`;
  }

  function archivePage() {
    return `<section class="stats"><div class="stat"><small>归档文件</small><b id="archiveCount">检查中</b></div><div class="stat"><small>本机服务</small><b id="localSearchState">检查中</b></div><div class="stat"><small>单文件上限</small><b>100 MB</b></div></section><section class="panel"><div class="panel-head"><div><h2>归档文件</h2><p>上传到本机 data/archive，按年月存放并记录 SHA-256；此页只管理已归档副本</p></div></div><div class="panel-body"><div class="toolbar"><input type="file" multiple id="archiveUpload"><button class="button primary" id="uploadArchive">上传到归档</button></div><div id="uploadLog" class="hint"></div><div class="subhead">已归档内容</div><input class="field" id="archiveQuery" placeholder="搜索归档文件名或路径"><div id="archiveItems"></div></div></section>`;
  }

  function localFilesPage() {
    return `<section class="stats"><div class="stat"><small>Everything</small><b id="everythingState">检查中</b></div><div class="stat"><small>本地索引状态</small><b id="localSearchState">检查中</b></div><div class="stat"><small>已登记根目录</small><b id="rootCount">${db.roots.length}</b></div></section><div class="layout"><section class="panel"><div class="panel-head"><div><h2>索引电脑中的研究文件</h2><p>Everything 可检索电脑索引；本地扫描仅遍历明确添加的目录</p></div></div><div class="panel-body"><div class="formrow"><label>检索根目录（每行一个完整路径）</label><textarea id="scanRoots" placeholder="C:\\Research">${esc2(db.roots.join("\n"))}</textarea></div><div class="form-actions"><button class="button" id="saveRoots">保存目录</button></div><div class="formrow" style="margin-top:14px"><label>Everything CLI（可选）</label><input id="esPath" class="field" placeholder="C:\\Program Files\\Everything\\es.exe"><small class="hint">也可在 Everything 中启用只监听本机的 HTTP Server。</small></div><div class="toolbar" style="margin-top:16px"><input id="fileQuery" class="field" placeholder="文件名关键词，例如 quantum .tex"><button class="button primary" id="searchFiles">检索</button><button class="button" id="aiOrganize">AI 整理所选</button></div><div id="searchSource" class="hint"></div><div id="fileResults"></div><div class="formrow" style="margin-top:18px"><label>AI OpenAI-compatible 服务</label><input id="aiEndpoint" class="field" value="http://127.0.0.1:11434/v1/chat/completions"><input id="aiModel" class="field" placeholder="模型名称"><input id="aiKey" type="password" class="field" placeholder="可选 API Key，不会由本程序保存"><label><input id="aiConsent" type="checkbox"> 确认将已选文件名、路径和扩展名发送到该端点</label><small class="hint">当前 AI 整理发送文件元数据，不读取或上传文件内容。</small></div></div></section><section class="panel"><div class="panel-head"><div><h2>索引与打开</h2><p>登记工作区后，可在结果中打开文件所在目录</p></div></div><div class="panel-body"><p>添加论文工作区或成果总目录，每行一个完整路径。</p><p>保存后输入文件名、标题关键词或扩展名检索。</p><p>点击“打开所在目录”可在资源管理器中定位文件。</p><p class="hint">网页不会静默读取任意本机文件；索引由本机服务调用 Everything 或扫描已登记目录完成。</p></div></section></div>`;
  }

  function bindPage() {
    const $ = id => document.getElementById(id);
    if (view === "outputs") {
      $("newOutput").onclick = () => outputDialog(); $("importBib").onclick = () => $("bibFile").click();
      $("bibFile").onchange = e => importWorks({file:e.target.files[0],projectMode:$("importProjectMode").value,target:e.target}); $("outputFilter").oninput = e => { window.outputFilter = e.target.value.toLowerCase(); document.querySelectorAll(".output-record").forEach(card => { card.hidden = !card.textContent.toLowerCase().includes(window.outputFilter); }); };
      $("saveScholar").onclick = () => { db.scholarProfile={url:$("scholarUrl").value,citations:$("scholarCitations").value,h:$("scholarH").value,i10:$("scholari10").value,updated:$("scholarUpdated").value}; saveLocal(); render(); };
      $("openScholar").onclick = () => db.scholarProfile.url ? window.open(db.scholarProfile.url,"_blank","noopener") : alert("请先填写个人主页地址");
      document.querySelectorAll(".delete-output").forEach(b=>b.onclick=()=>{db.outputs.splice(+b.dataset.index,1);saveLocal();render()});
      document.querySelectorAll(".edit-output").forEach(b=>b.onclick=()=>outputDialog(db.outputs[+b.dataset.index],+b.dataset.index));
      document.querySelectorAll(".open-local-folder").forEach(b=>b.onclick=()=>openLocalFolder(b.dataset.path));
    }
    if (view === "discovery") {
      $("arxivSearch").onclick=()=>academicSearch("arxiv"); $("openalexSearch").onclick=()=>academicSearch("openalex");
      $("openScholarSearch").onclick=()=>window.open("https://scholar.google.com/","_blank","noopener");
      $("venueSearch").onclick=searchVenues;
    }
    if (view === "targets" || (view === "projects" && projectPage === "投稿目标")) {
      const back=$("returnProjectOverview");if(back)back.onclick=()=>{projectPage="首要";view="projects";render()};
      const addTarget=$("addTarget");if(addTarget)addTarget.onclick=()=>targetDialog();
      document.querySelectorAll(".edit-target,.edit-project-target").forEach(b=>b.onclick=()=>targetDialog(db.targets[+b.dataset.index],+b.dataset.index));
      document.querySelectorAll(".delete-target,.delete-project-target").forEach(b=>b.onclick=()=>{db.targets.splice(+b.dataset.index,1);saveLocal();render()});
      const addProjectTarget=$("addProjectTarget");if(addProjectTarget){const projectId=selected;addProjectTarget.onclick=()=>targetDialog({project:projectId,venue:"",kind:"会议",status:"待评估",verified:false})}
    }
    if (view === "responses") {
      $("newResponse").onclick=()=>responseDialog();
      $("responseFilter").oninput=e=>{window.responseFilter=e.target.value.toLowerCase();document.querySelectorAll(".response-record").forEach(card=>{card.hidden=!card.textContent.toLowerCase().includes(window.responseFilter)})};
      document.querySelectorAll(".edit-response").forEach(b=>b.onclick=()=>responseDialog(db.responseLogs[+b.dataset.index],+b.dataset.index));
      document.querySelectorAll(".delete-response").forEach(b=>b.onclick=()=>{if(confirm("删除这条审稿记录？")){db.responseLogs.splice(+b.dataset.index,1);saveLocal();render()}});
    }
    if (view === "archive") {
      $("uploadArchive").onclick=uploadArchive; $("archiveQuery").oninput=()=>refreshArchive($("archiveQuery").value);
      refreshLocalStatus(); refreshArchive("");
    }
    if (view === "localfiles") {
      $("saveRoots").onclick=saveSearchConfig; $("searchFiles").onclick=searchLocalFiles;
      $("aiOrganize").onclick=aiOrganize; refreshLocalStatus();
    }
  }

  function modal(title, html, saveFn) {
    document.getElementById("modalTitle").textContent=title;
    document.getElementById("modalBody").innerHTML=html;
    const box=document.getElementById("modalback"); box.classList.add("show");
    document.getElementById("saveModal").onclick=()=>{try{saveFn()}catch(error){return}box.classList.remove("show");saveLocal();render()};
  }
  function outputDialog(record={}, index=-1) {
    const multi=(id,items,selected=[])=>items.map(t=>`<label class="tag-option"><input type="checkbox" id="${id}-${esc2(t)}" name="${id}" value="${esc2(t)}" ${selected.includes(t)?"checked":""}> ${esc2(t)}</label>`).join("");
    const tags=record.tags||[], indexings=record.indexings||[];
    const codeLinks = codeLinkValues(record.codeLinks || record.codeUrl || record.repositoryUrl).join("\n");
    const codeStatuses = ["未检查", "无代码", "有代码但未公开", "部分公开", "公开", "公开状态待核验"];
    const codeStatus = record.codeStatus || (codeLinks ? "公开状态待核验" : "未检查");
    modal(index<0?"登记成果":"编辑成果",`<div class="formrow"><label>成果名称</label><input id="oTitle" class="field" value="${esc2(record.title||"")}"></div><div class="grid2"><div class="formrow"><label>成果类型</label><select id="oType" class="field">${["期刊","会议","预印本","书籍章节","软件","数据集","专利","其他"].map(x=>`<option ${record.type===x?"selected":""}>${x}</option>`).join("")}</select></div><div class="formrow"><label>论文进度</label><select id="oWorkflow" class="field">${["未投稿","修改中","投稿准备中","已投稿","在审","修回中","已接收","已发表","已拒稿","已撤稿","归档"].map(x=>`<option ${record.workflowStatus===x?"selected":""}>${x}</option>`).join("")}</select></div><div class="formrow"><label>年份</label><input id="oYear" class="field" type="number" value="${esc2(record.year||"")}"></div><div class="formrow"><label>期刊 / 会议 / venue</label><input id="oVenue" class="field" value="${esc2(record.venue||"")}"><button type="button" class="button" id="matchVenue">按目标 venue 自动匹配等级</button><small class="hint" id="matchStatus">按已保存的投稿目标名称匹配，结果仍可手动调整。</small></div><div class="formrow"><label>DOI</label><input id="oDoi" class="field" value="${esc2(record.doi||"")}"></div><div class="formrow"><label>arXiv ID</label><input id="oArxiv" class="field" value="${esc2(record.arxiv||"")}"></div><div class="formrow"><label>作者（逗号分隔）</label><input id="oAuthors" class="field" value="${esc2(Array.isArray(record.authors)?record.authors.join(", "):record.authors||"")}"></div><div class="formrow"><label>关键词（逗号分隔）</label><input id="oKeywords" class="field" value="${esc2((record.keywords||[]).join(", "))}"></div><div class="formrow"><label>引用数</label><input id="oCitations" class="field" type="number" value="${esc2(record.citations||0)}"></div><div class="formrow"><label>引用来源 / 日期</label><input id="oCitationSource" class="field" value="${esc2(record.citationSource||"手工录入/待核验")}"><input id="oCitationDate" class="field" type="date" value="${esc2(record.citationDate||"")}"></div><div class="formrow"><label>关联项目</label><select id="oProject" class="field"><option value="">未关联</option>${projects.map(p=>`<option value="${esc2(p.id)}" ${record.project===p.id?"selected":""}>${esc2(p.id)} · ${esc2(p.name)}</option>`).join("")}</select></div><div class="formrow"><label>本人归属核验</label><select id="oStatus" class="field">${["待核验","本人已确认","预印本/正式版待合并","非本人/排除"].map(x=>`<option ${record.status===x?"selected":""}>${x}</option>`).join("")}</select></div><div class="formrow full"><label>等级标签（可多选）</label><div class="tag-grid">${multi("oRank",["CCF-A","CCF-B","CCF-C","CORE-A*","CORE-A","CORE-B","CORE-C","CACR-A","CACR-B","CACR-C","SCI-Q1","SCI-Q2","SCI-Q3","SCI-Q4","领域顶会","领域顶刊"],tags)}</div></div><div class="formrow full"><label>收录平台（可多选，可同时选择多个）</label><div class="tag-grid">${multi("oIndex",["arXiv","DBLP","ACM Digital Library","IEEE Xplore","SpringerLink","USENIX","EI","SCI","Scopus","PubMed","其他"],indexings)}</div></div><div class="formrow full"><label>自定义标签（逗号分隔）</label><input id="oTags" class="field" value="${esc2(tags.filter(t=>!/[A-Z][A-Z0-9*-]*-/.test(t)&&!t.startsWith("SCI-")&&!["领域顶会","领域顶刊"].includes(t)).join(", "))}" placeholder="如 理论密码学, 金融应用, QROM"></div><div class="formrow full"><label>工作文件夹</label><input id="oFolder" class="field" value="${esc2(record.folder||"")}" placeholder="完整本地路径"></div><div class="formrow full"><label>主稿件文件 / 云端链接</label><input id="oManuscript" class="field" value="${esc2(record.manuscriptPath||"")}"></div><div class="formrow full"><label>补充材料路径（逗号分隔）</label><input id="oMaterials" class="field" value="${esc2(record.materialPaths||"")}"></div><div class="formrow full"><label>代码公开状态</label><select id="oCodeStatus" class="field">${codeStatuses.map(x=>`<option ${codeStatus===x?"selected":""}>${x}</option>`).join("")}</select><small class="hint">公开状态请依据仓库页面核验；不确定时选“公开状态待核验”。</small></div><div class="formrow full"><label>代码仓库链接（每行一个 GitHub/GitLab/Gitee 等网址）</label><textarea id="oCodeLinks" placeholder="https://github.com/owner/repository">${esc2(codeLinks)}</textarea></div><div class="formrow"><label>本地代码目录</label><input id="oCodePath" class="field" value="${esc2(record.codePath||"")}" placeholder="完整本机文件夹路径"></div><div class="formrow"><label>代码核验备注</label><input id="oCodeNotes" class="field" value="${esc2(record.codeNotes||"")}" placeholder="如：论文主页链接到该仓库"></div><div class="formrow full"><label>版本关系</label><input id="oRelation" class="field" value="${esc2(record.relation||"")}" placeholder="如：同一论文的 arXiv 预印本 / 会议正式版"></div><div class="formrow full"><label>成果来源 URL</label><input id="oUrl" class="field" value="${esc2(record.url||"")}"></div><div class="formrow full"><label>备注</label><textarea id="oNotes">${esc2(record.notes||"")}</textarea></div></div>`,()=>{const out={...(record||{}),title:document.getElementById("oTitle").value.trim(),type:document.getElementById("oType").value,workflowStatus:document.getElementById("oWorkflow").value,year:document.getElementById("oYear").value,venue:document.getElementById("oVenue").value.trim(),doi:document.getElementById("oDoi").value.trim(),arxiv:document.getElementById("oArxiv").value.trim(),citations:document.getElementById("oCitations").value,citationSource:document.getElementById("oCitationSource").value,citationDate:document.getElementById("oCitationDate").value,project:document.getElementById("oProject").value,status:document.getElementById("oStatus").value,authors:document.getElementById("oAuthors").value.split(",").map(x=>x.trim()).filter(Boolean),keywords:document.getElementById("oKeywords").value.split(",").map(x=>x.trim()).filter(Boolean),tags:[...document.querySelectorAll('input[name="oRank"]:checked,input[name="oTags"]')].filter(x=>x.type==="checkbox").map(x=>x.value).concat(document.getElementById("oTags").value.split(",").map(x=>x.trim()).filter(Boolean)),indexings:[...document.querySelectorAll('input[name="oIndex"]:checked')].map(x=>x.value),folder:document.getElementById("oFolder").value.trim(),manuscriptPath:document.getElementById("oManuscript").value.trim(),materialPaths:document.getElementById("oMaterials").value.trim(),codeStatus:document.getElementById("oCodeStatus").value,codeLinks:codeLinkValues(document.getElementById("oCodeLinks").value),codePath:document.getElementById("oCodePath").value.trim(),codeNotes:document.getElementById("oCodeNotes").value.trim(),relation:document.getElementById("oRelation").value.trim(),url:document.getElementById("oUrl").value.trim(),notes:document.getElementById("oNotes").value};if(!out.title)throw alert("成果名称必填");if(out.codeLinks.some(link=>!safeHttpUrl(link)))throw alert("代码仓库链接必须是有效的 http:// 或 https:// 网址，每行填写一个。");if(index<0)db.outputs.push(out);else db.outputs[index]=out});
    document.getElementById("matchVenue").onclick=()=>{const venue=document.getElementById("oVenue").value.trim().toLowerCase();const hit=db.targets.find(t=>t.venue?.trim().toLowerCase()===venue);const note=document.getElementById("matchStatus");if(!hit){note.textContent="未找到同名目标 venue；请先添加/选择目标或手动设置等级。";return}const level=hit.level||"";const m=level.match(/CCF[\s-]*([ABC])/i)||level.match(/CACR[\s-]*([ABC])/i);const core=level.match(/CORE[\s-]*(A\*|A|B|C)/i);const sci=level.match(/SCI[\s-]*Q([1-4])/i);const rank=m?`${level.toUpperCase().startsWith("CACR")?"CACR":"CCF"}-${m[1].toUpperCase()}`:core?`CORE-${core[1].toUpperCase()}`:sci?`SCI-Q${sci[1]}`:null;if(!rank){note.textContent=`匹配到 ${hit.venue}，但等级字段未识别，请手动选择。`;return}const input=document.getElementById(`oRank-${rank}`);if(input)input.checked=true;note.textContent=`已匹配 ${hit.venue} · ${rank}；仍请核对目录来源和版本。`};
  }

  function targetDialog(record={}, index=-1) {
    modal(index<0?"新增投稿目标":"编辑投稿目标",`<div class="grid2"><div class="formrow"><label>关联论文/项目</label><select id="tProject" class="field"><option value="">暂不关联</option>${projects.map(p=>`<option value="${esc2(p.id)}" ${record.project===p.id?"selected":""}>${esc2(p.id)} · ${esc2(p.name)}</option>`).join("")}</select></div><div class="formrow"><label>期刊/会议</label><input id="tVenue" class="field" value="${esc2(record.venue||"")}"></div><div class="formrow"><label>类型</label><select id="tKind" class="field">${["会议","期刊","研讨会","其他"].map(x=>`<option ${record.kind===x?"selected":""}>${x}</option>`).join("")}</select></div><div class="formrow"><label>级别/目标层次</label><input id="tLevel" class="field" placeholder="CCF B / 领域顶会 / 未核验" value="${esc2(record.level||"")}"></div><div class="formrow"><label>预计投稿日期</label><input id="tPlanned" class="field" type="date" value="${esc2(record.planned||"")}"></div><div class="formrow"><label>官方截稿日期（原始记录）</label><input id="tDeadline" class="field" value="${esc2(record.deadline||"")}"></div><div class="formrow"><label>截稿时区</label><input id="tTimezone" class="field" value="${esc2(record.deadlineTimezone||"")}"></div><div class="formrow"><label>届次 / 轮次</label><input id="tEdition" class="field" value="${esc2(record.edition||"")}"><input id="tRound" class="field" placeholder="Round" value="${esc2(record.round||"")}"></div><div class="formrow"><label>实际投稿日期</label><input id="tActual" class="field" type="date" value="${esc2(record.actual||"")}"></div><div class="formrow"><label>进展状态</label><input id="tStatus" class="field" value="${esc2(record.status||"待评估")}"></div><div class="formrow full"><label>官方届次网址</label><input id="tOfficial" class="field" value="${esc2(record.officialUrl||"")}"></div><div class="formrow"><label><input id="tVerified" type="checkbox" ${record.verified?"checked":""}> 官方范围/日期已人工核验</label></div><div class="formrow full"><label>适配与核验备注</label><textarea id="tNote">${esc2(record.note||"")}</textarea></div></div>`,()=>{const t={...(record||{}),project:document.getElementById("tProject").value,venue:document.getElementById("tVenue").value,kind:document.getElementById("tKind").value,level:document.getElementById("tLevel").value,planned:document.getElementById("tPlanned").value,deadline:document.getElementById("tDeadline").value,deadlineTimezone:document.getElementById("tTimezone").value,edition:document.getElementById("tEdition").value,round:document.getElementById("tRound").value,actual:document.getElementById("tActual").value,status:document.getElementById("tStatus").value,officialUrl:document.getElementById("tOfficial").value,verified:document.getElementById("tVerified").checked,note:document.getElementById("tNote").value};if(!t.venue)throw alert("目标期刊/会议必填");if(index<0)db.targets.push(t);else db.targets[index]=t});
  }

  async function academicSearch(source) {
    const box=document.getElementById("academicResults"), q=document.getElementById("academicQuery").value, author=document.getElementById("academicAuthor").value;
    if(!q&&!author)return alert("请输入标题/关键词或作者");box.textContent="检索中…";
    try { const endpoint=source==="arxiv"?`/api/arxiv?${new URLSearchParams({q,author})}`:`/api/openalex?${new URLSearchParams(author?{author}:{q})}`;const response=await fetch(endpoint);const data=await response.json();if(!response.ok)throw Error(data.error||"检索失败");discoveryResults=data.results||[];box.innerHTML=`<div class="hint">${esc2(data.source)} · ${discoveryResults.length} 条候选；请确认作者身份。</div>`+discoveryResults.map((x,i)=>`<div class="venue"><strong>${esc2(x.title||x.name||"")}</strong><small>${esc2(x.year||x.published||"")} · ${esc2(x.venue||"")} · ${x.cited_by_count!==undefined?`OpenAlex 引用 ${x.cited_by_count}`:""}</small><small>${esc2((x.authors||[]).join(", "))} ${x.orcid?`· ORCID ${esc2(x.orcid)}`:""}</small>${x.doi?`<small>DOI ${esc2(x.doi)}</small>`:""}${x.url?`<small><a href="${esc2(x.url)}" target="_blank" rel="noopener">查看来源 ↗</a></small>`:""}<button class="button addAcademic" data-index="${i}">加入成果库</button></div>`).join("")||`<div class="empty">没有结果</div>`;document.querySelectorAll(".addAcademic").forEach(b=>b.onclick=()=>{const z=discoveryResults[+b.dataset.index];const item={title:z.title||"",type:z.source==="arXiv API"?"预印本":z.type?.toLowerCase().includes("journal")?"期刊":z.type?.toLowerCase().includes("proceedings")?"会议":"其他",year:z.year||z.published?.slice(0,4)||"",venue:z.venue||"",doi:z.doi||"",arxiv:(z.url||"").match(/arxiv.org\/(?:abs|pdf)\/([^v?#]+)/)?.[1]||"",citations:z.cited_by_count||0,citationSource:z.source==="OpenAlex"?"OpenAlex":"arXiv record (no citation count)",citationDate:formatDate(),authors:(z.authors||[]).join(", "),url:z.url||"",status:"待核验"};db.outputs.push(item);saveLocal();render()})}catch(err){box.textContent=`在线查询失败：${err.message}`}
  }

  async function searchVenues() {
    const kind=document.getElementById("venueKind").value, query=document.getElementById("venueQuery").value.trim(), category=document.getElementById("venueCategory").value, rank=document.getElementById("venueRank").value;
    const box=document.getElementById("venueResults"), details=document.getElementById("venueDetails"); box.textContent="查询中…"; details.innerHTML="";
    const params=new URLSearchParams(); if(query)params.set("query",query); if(category)params.set("category",category); if(rank)params.set(kind==="conferences"?"ccf_rank":"rank",rank); params.set("limit","20");
    try { const response=await fetch(`/api/ccfcfp/${kind}?${params}`), data=await response.json(); if(!response.ok)throw Error(data.error||"查询失败");
      const rows=data.results||[]; box.innerHTML=`<div class="hint">来源 ${esc2(data.source)} · ${rows.length}/${data.total??rows.length} 条 · 目录快照 ${esc2(data.snapshot?.generated_at||"未知")}${data.snapshot?.stale?" · 数据可能过期":""}</div>`+rows.map((v,i)=>`<div class="venue"><strong>${esc2(v.title||v.name||"")} <span class="badge">${esc2((v.rank?.ccf?`CCF ${v.rank.ccf}`:v.rank||"等级未录")+(v.category?` · ${v.category}`:""))}</span></strong><small>${esc2(v.description||v.publisher||"")}</small><small>届次：${esc2(v.latest_edition?.year||"")} ${esc2(v.latest_edition?.place||"")} · 下一已知截稿：${esc2(v.next_node?.raw||"未发现开放截稿")}</small><small>${v.latest_acceptance_rate?`历史录用率 ${esc2(v.latest_acceptance_rate.str)}（${esc2(v.latest_acceptance_rate.year)} 年；不是个人录用概率）`:""}</small><button class="button venue-details" data-index="${i}">查看详情</button> <button class="button save-venue" data-index="${i}">保存为目标</button></div>`).join("")||`<div class="empty">没有匹配结果</div>`;
      document.querySelectorAll(".venue-details").forEach(b=>b.onclick=()=>loadVenueDetails(rows[+b.dataset.index],kind));
      document.querySelectorAll(".save-venue").forEach(b=>b.onclick=()=>saveVenueTarget(rows[+b.dataset.index],kind));
      window.ccfcfpSnapshot=data.snapshot||{};
    } catch(error){box.textContent=`ccfcfp 查询失败：${error.message}`}
  }

  async function loadVenueDetails(row,kind) {
    const box=document.getElementById("venueDetails"); box.textContent="加载届次与投稿轮次…";
    if(kind==="journals"){box.innerHTML=`<div class="hint">期刊记录：${esc2(row.title||row.name)}；请打开目录详情核对收录列表和官方期刊主页。</div>`;return}
    try { const p=new URLSearchParams({conference:row.slug||row.title,category:row.category||"",edition_limit:"3",include_evidence:"true"}); const r=await fetch(`/api/ccfcfp/details?${p}`),d=await r.json(); if(!r.ok)throw Error(d.error||"详情加载失败"); window.ccfcfpSelected={row,details:d};
      const editions=d.editions||[]; box.innerHTML=`<div class="venue"><strong>${esc2(d.conference?.title||row.title)} · 届次与投稿轮次</strong><small>数据快照：${esc2(d.snapshot?.generated_at||"未知")}；submission 状态按该快照时刻评估</small>${editions.map(e=>`<div class="task"><b>${esc2(e.year)} ${esc2(e.event_date||"")} · ${esc2(e.place||"")}</b>${(e.rounds||[]).map(round=>`<small>Round ${esc2(round.round)}：摘要 ${esc2(round.abstract?.raw||"无记录")}（${esc2(round.abstract_requirement?.state||"要求未知")}）；全文 ${esc2(round.submission?.raw||"无记录")} ${esc2(round.submission?.timezone||"")}；状态 ${esc2(round.condition_now||"未知")}</small><small>${esc2(round.comment||"")}</small>`).join("")}<small>官方届次网址：${e.website?`<a target="_blank" rel="noopener" href="${esc2(e.website)}">${esc2(e.website)}</a>`:"未提供"}</small></div>`).join("")||`<div class="hint">暂无届次数据</div>`}<p class="hint">目录内容尚需以官方 CFP 复核。个人资格未评估，历史录用率不作个人概率。</p></div>`;
    } catch(error){box.textContent=`详情加载失败：${error.message}`}
  }

  function saveVenueTarget(row,kind) {
    const detail=window.ccfcfpSelected?.row?.slug===row.slug?window.ccfcfpSelected.details:null;
    const edition=detail?.editions?.[0]||row.latest_edition||{}; const round=edition.rounds?.[0]||{}; const deadline=round.submission||row.next_node||{};
    targetDialog({project:"",venue:row.title||row.name,kind:kind==="journals"?"期刊":"会议",level:row.rank?.ccf?`CCF ${row.rank.ccf}`:"目录等级待核验",planned:"",deadline:deadline.raw||"",deadlineTimezone:deadline.timezone||"",actual:"",status:"候选待评估",verified:false,officialUrl:edition.website||row.page_url||"",source:"ccfcfp.com MCP",sourceUrl:row.page_url||"",sourceSnapshot:detail?.snapshot?.generated_at||window.ccfcfpSnapshot?.generated_at||"",edition:edition.year||"",round:round.round||"",conditionNow:round.condition_now||row.next_node?.condition_now||"未知",abstractRequirement:round.abstract_requirement?.state||"未知",acceptanceRateNote:row.latest_acceptance_rate?.str?`${row.latest_acceptance_rate.year}: ${row.latest_acceptance_rate.str}（历史数据，非个人概率）`:"",note:`目录候选；请人工核对官方 CFP、投稿范围、截止时间及时区。${row.category?`目录分类 ${row.category}。`:""}`});
  }

  async function refreshLocalStatus(){try{const s=await(await fetch("/api/status")).json();const count=document.getElementById("archiveCount"),state=document.getElementById("localSearchState"),everything=document.getElementById("everythingState"),roots=document.getElementById("scanRoots"),rootCount=document.getElementById("rootCount"),es=document.getElementById("esPath");if(count)count.textContent=s.archiveCount;if(state)state.textContent="可用";if(everything)everything.textContent=s.everythingHttp?"HTTP 已连接":s.esPath?"CLI 已发现":"未连接";if(s.roots){db.roots=s.roots;if(roots)roots.value=s.roots.join("\n");if(rootCount)rootCount.textContent=s.roots.length}if(s.esPath&&es)es.value=s.esPath}catch{const state=document.getElementById("localSearchState"),everything=document.getElementById("everythingState");if(state)state.textContent="服务离线";if(everything)everything.textContent="不可用"}}
  async function saveSearchConfig(){const roots=document.getElementById("scanRoots").value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean),esPath=document.getElementById("esPath").value.trim();db.roots=roots;saveLocal();try{const r=await fetch("/api/settings",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({roots,esPath})});const x=await r.json();if(!r.ok)throw Error(x.error);db.roots=x.roots;saveLocal();alert(`已登记 ${x.roots.length} 个有效检索目录`)}catch(e){alert(`本地服务未连接；设置暂存在浏览器中。${e.message}`)}}
  async function searchLocalFiles(){const q=document.getElementById("fileQuery").value;if(!q)return alert("请输入检索词");const box=document.getElementById("fileResults");box.textContent="检索中…";try{const x=await(await fetch(`/api/files/search?${new URLSearchParams({q})}`)).json();localFileResults=x.results||[];document.getElementById("searchSource").textContent=`${x.source} · ${x.count} 个匹配`;box.innerHTML=localFileResults.map((f,i)=>`<div class="task local-result"><label class="taskline"><input type="checkbox" data-local-file="${i}"><span><strong>${esc2(f.name)}</strong><small>${esc2(f.path)} · ${esc2(f.source)}</small></span></label><button class="button open-search-folder" data-index="${i}">打开所在目录</button></div>`).join("")||`<div class="empty">未找到文件；确认检索目录或 Everything 服务设置。</div>`;document.querySelectorAll(".open-search-folder").forEach(b=>b.onclick=()=>openLocalFolder(localFileResults[+b.dataset.index].path))}catch{box.textContent="本机服务不可用。请运行 start.ps1 启动本地服务。"}}
  async function openLocalFolder(path){try{const r=await fetch("/api/open-folder",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({path})}),x=await r.json();if(!r.ok)throw Error(x.error||"打开失败")}catch(e){alert(`无法打开本地文件夹：${e.message}`)}}
  async function uploadArchive(){const files=[...document.getElementById("archiveUpload").files], log=document.getElementById("uploadLog");if(!files.length)return alert("请先选择要归档的文件");log.textContent="上传中…";for(const file of files){try{const response=await fetch(`/api/archive/upload?${new URLSearchParams({name:file.name})}`,{method:"POST",headers:{"Content-Type":"application/octet-stream"},body:file});const x=await response.json();if(!response.ok)throw Error(x.error);log.innerHTML+=`<div>${esc2(x.name)} · ${x.size} bytes · SHA-256 ${esc2(x.sha256)}</div>`}catch(e){log.innerHTML+=`<div>${esc2(file.name)}：${esc2(e.message)}</div>`}}await refreshArchive("")}
  async function refreshArchive(q){const box=document.getElementById("archiveItems");if(!box)return;try{const x=await(await fetch(`/api/archive?${new URLSearchParams({q})}`)).json();box.innerHTML=x.files.map(f=>`<div class="task"><strong><a href="${esc2(f.url)}" target="_blank">${esc2(f.name)}</a></strong><small>${esc2(f.path)} · ${(f.size/1024).toFixed(1)} KB · ${esc2(f.modified)}</small></div>`).join("")||`<div class="empty">没有匹配的归档文件</div>`}catch{box.textContent="本地归档服务离线"}}
  async function aiOrganize(){const selected=[...document.querySelectorAll("[data-local-file]:checked")].map(x=>localFileResults[+x.dataset.localFile]);if(!selected.length)return alert("先勾选要整理的文件");const endpoint=document.getElementById("aiEndpoint").value.trim(),isLocal=/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(endpoint);if(!document.getElementById("aiConsent").checked)return alert("请确认将所选文件的名称、路径和扩展名发送给指定 AI 服务");if(!isLocal&&!confirm(`将文件元数据发给外部端点 ${endpoint}。请确认该服务的隐私与数据使用政策。继续？`))return;try{const response=await fetch("/api/ai/organize",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({endpoint,model:document.getElementById("aiModel").value,apiKey:document.getElementById("aiKey").value,items:selected,consent:true})});const x=await response.json();if(!response.ok)throw Error(x.error);const log=document.getElementById("uploadLog")||document.getElementById("searchSource");log.textContent=JSON.stringify(x.result,null,2);alert("AI 建议已返回；程序不会自动移动或重命名文件") }catch(e){alert(`AI 请求失败：${e.message}`)}}

  const splitValues = value => Array.isArray(value) ? value.map(x=>String(x).trim()).filter(Boolean) : String(value||"").split(/[;,，；|\n]/).map(x=>x.trim()).filter(Boolean);
  const splitAuthors = value => Array.isArray(value) ? value.map(x=>String(x).trim()).filter(Boolean) : String(value||"").split(/[;；\n]/).map(x=>x.trim()).filter(Boolean);
  const cleanDoi = value => String(value||"").trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, "").replace(/^doi:\s*/i, "").toLowerCase();
  const cleanArxiv = value => String(value||"").trim().replace(/^https?:\/\/(www\.)?arxiv\.org\/(abs|pdf)\//i, "").replace(/\.pdf$/i, "").replace(/^arxiv:\s*/i, "").toLowerCase();
  const field = (row, ...keys) => { for(const key of keys) if(row[key] !== undefined && row[key] !== null && row[key] !== "") return row[key]; return ""; };
  function normalizeOutput(row={}) {
    const authors=splitAuthors(field(row,"authors","author","作者","作者列表"));
    const tags=splitValues(field(row,"tags","labels","标签"));
    const indexings=splitValues(field(row,"indexings","indexing","indexed_in","收录","收录平台"));
    const keywords=splitValues(field(row,"keywords","keyword","关键词"));
    const materials=splitValues(field(row,"materialPaths","material_paths","materials","补充材料路径"));
    const citationsRaw=field(row,"citations","citation_count","引用数");
    const codeLinks=[...new Set(codeLinkValues(field(row,"codeLinks","code_links","repositoryUrls","repositoryUrl","codeUrl","githubUrl","github","代码链接","仓库链接")))];
    if(codeLinks.some(link=>!safeHttpUrl(link)))throw Error(`成果“${field(row,"title","name","成果名称","标题") || "未命名"}”的代码链接无效：请使用完整 http:// 或 https:// 网址`);
    const out={
      title:String(field(row,"title","name","成果名称","标题")||"").trim(),
      type:String(field(row,"type","publication_type","成果类型","类型")||"其他").trim(),
      year:String(field(row,"year","年份")||""), venue:String(field(row,"venue","journal","booktitle","期刊会议","venue名称")||"").trim(),
      doi:cleanDoi(field(row,"doi","DOI")), arxiv:cleanArxiv(field(row,"arxiv","arxiv_id","arxivId","arXiv ID")),
      authors, keywords, tags, indexings,
      workflowStatus:String(field(row,"workflowStatus","workflow_status","投稿状态","论文进度")||"未投稿"),
      status:String(field(row,"status","ownership_status","本人归属核验")||"待核验"),
      citations:Number(citationsRaw)||0, citationSource:String(field(row,"citationSource","citation_source","引用来源")||"未提供；待核验"),
      citationDate:String(field(row,"citationDate","citation_date","引用日期")||""), project:String(field(row,"project","project_id","关联项目")||""),
      folder:String(field(row,"folder","folder_path","工作文件夹")||""), manuscriptPath:String(field(row,"manuscriptPath","manuscript_path","主稿路径")||""),
      codeStatus:String(field(row,"codeStatus","code_status","代码状态","代码公开状态")||"未检查"),
      codeLinks, codePath:String(field(row,"codePath","code_path","本地代码目录")||""),
      codeNotes:String(field(row,"codeNotes","code_notes","代码核验备注")||""),
      materialPaths:materials.join("; "), relation:String(field(row,"relation","version_relation","版本关系")||""),
      url:String(field(row,"url","source_url","来源URL")||""), notes:String(field(row,"notes","note","备注")||""),
      verificationNotes:String(field(row,"verificationNotes","verification_notes","待核验","核验备注")||""),
      importSource:String(field(row,"importSource","import_source","来源")||"批量文件导入")
    };
    if(!out.title) throw Error("存在缺少 title/成果名称 的记录");
    const typeMap={journal:"期刊",article:"期刊",conference:"会议",proceedings:"会议",preprint:"预印本",software:"软件",dataset:"数据集",patent:"专利",other:"其他"};
    out.type=typeMap[out.type.toLowerCase()]||out.type;
    return out;
  }
  function outputIdentity(x){const doi=cleanDoi(x.doi), arxiv=cleanArxiv(x.arxiv);return doi?`doi:${doi}`:arxiv?`arxiv:${arxiv}`:""}
  function mergeOutput(existing,incoming){
    const merged={...existing};
    for(const key of ["title","type","year","venue","doi","arxiv","workflowStatus","project","folder","manuscriptPath","materialPaths","codePath","codeNotes","relation","url","notes","verificationNotes"]){if((merged[key]===undefined||merged[key]===null||merged[key]==="")&&incoming[key])merged[key]=incoming[key]}
    for(const key of ["authors","keywords","tags","indexings"]){const old=splitValues(merged[key]), add=splitValues(incoming[key]);merged[key]=[...old,...add.filter(v=>!old.some(w=>w.toLowerCase()===v.toLowerCase()))]}
    merged.codeLinks=[...new Set([...codeLinkValues(existing.codeLinks || existing.codeUrl || existing.repositoryUrl),...codeLinkValues(incoming.codeLinks)])];
    if((!merged.codeStatus || ["未检查","公开状态待核验"].includes(merged.codeStatus)) && incoming.codeStatus && incoming.codeStatus!=="未检查")merged.codeStatus=incoming.codeStatus;
    if(!merged.citations&&incoming.citations){merged.citations=incoming.citations;merged.citationSource=incoming.citationSource;merged.citationDate=incoming.citationDate}
    merged.verificationNotes=[merged.verificationNotes,incoming.verificationNotes,"导入合并记录；请复核版本关系和作者归属"].filter(Boolean).join("；");
    if(merged.status!=="本人已确认")merged.status="待核验";
    return merged;
  }
  function normalizedProjectTitle(value){return String(value||"").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim()}
  function createProjectForOutput(output,completed=false){
    const outputTitle=normalizedProjectTitle(output.title);
    const existingById=db.projects.find(p=>p.id===output.project);
    const existingByTitle=outputTitle?db.projects.find(p=>normalizedProjectTitle(p.name)===outputTitle):null;
    const existing=existingById||existingByTitle;
    if(existing){output.project=existing.id;return{project:existing,created:false}}
    const used=new Set(db.projects.map(p=>p.id));let number=Math.max(6,...db.projects.map(p=>Number((p.id.match(/^P(\d+)/)||[])[1]||0)))+1;let id=`P${String(number).padStart(2,"0")}`;while(used.has(id)){number++;id=`P${String(number).padStart(2,"0")}`}
    const date=new Date().toISOString().slice(0,10);
    const project={id,name:output.title||"未命名成果项目",projectStatus:completed?"已完成":"进行中",priority:"次要",weight:0,stage:completed?"归档":"问题定义",status:completed?"已完成项目":"新项目待核实",submissionStatus:completed&&["已接收","已发表","已拒稿","已撤稿"].includes(output.workflowStatus)?output.workflowStatus:"未投稿",progress:completed?100:0,category:(output.keywords||output.tags||[]).slice(0,4).join(" / ")||"待分类",venuePlan:output.venue||"",summary:output.notes||output.title||"导入成果形成的研究项目。",next:completed?"补充核验最终状态、收录与文件位置":"核对作者、研究状态、文件材料与投稿目标",due:"",note:"由成果导入自动创建；请补充研究阶段和投稿信息。",reviews:[],venues:[],events:[{date,kind:"导入",title:completed?"导入为已完成项目":"导入并创建研究项目",text:output.title||"成果记录"}],tasks:[]};
    db.projects.push(project);output.project=id;if(completed)output.workflowStatus=output.workflowStatus||"已完成";return{project,created:true}
  }
  function importWorks(event){const file=event.file||event.target?.files?.[0];const projectMode=event.projectMode||"new";if(!file)return;const reader=new FileReader();reader.onload=()=>{try{let rows;if(/\.json$/i.test(file.name)){const obj=JSON.parse(reader.result);rows=Array.isArray(obj)?obj:obj.outputs;if(!Array.isArray(rows))throw Error("JSON 顶层必须是成果数组，或包含 outputs 数组。投稿台完整备份请使用右上角‘导入’。") }else if(/\.bib(tex)?$/i.test(file.name)){rows=parseBibTeX(reader.result)}else{rows=parseCsv(reader.result)}
      if(!rows.length)throw Error("文件中没有可导入的成果记录（outputs 为空）。");
      const normalized=rows.filter(x=>x&&Object.keys(x).length).map(normalizeOutput);
      const planned=[], merges=[], possible=[];
      for(const incoming of normalized){const id=outputIdentity(incoming);const exact=id?db.outputs.findIndex(x=>outputIdentity(x)===id):-1;
        if(exact>=0){merges.push({index:exact,incoming});continue}
        const batchMatch=id?planned.findIndex(x=>outputIdentity(x)===id):-1;
        if(batchMatch>=0){planned[batchMatch]=mergeOutput(planned[batchMatch],incoming);continue}
        const title=incoming.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
        const titleMatch=db.outputs.findIndex(x=>String(x.title||"").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim()===title);
        if(titleMatch>=0){possible.push(incoming);continue} planned.push(incoming);
      }
      const modeLabel=projectMode==="completed"?"每条创建已完成项目":projectMode==="library"?"只登记成果": "每条创建进行中项目";const preview=`导入方式：${modeLabel}\n导入预览（共 ${normalized.length} 条）\n预计新建项目：${projectMode==="library"?0:planned.length+possible.length}\n新增：${planned.length}\n按 DOI/arXiv 精确匹配后补充：${merges.length}\n标题相同但标识符不匹配，待人工确认：${possible.length}\n\n确认后仅追加新增项并合并非冲突空字段；已有手工填写内容优先保留。`;
      if(!confirm(preview))return;
      let createdProjects=0,linkedToExisting=0;for(const item of planned){if(projectMode!=="library"){const result=createProjectForOutput(item,projectMode==="completed");if(result.created)createdProjects++;else linkedToExisting++}db.outputs.push({...item,citations:item.citations||0,citationSource:item.citationSource||"导入文件；引用数待核验"})}
      for(const item of possible){if(projectMode!=="library"){const result=createProjectForOutput(item,projectMode==="completed");if(result.created)createdProjects++;else linkedToExisting++}db.outputs.push({...item,status:"待核验",verificationNotes:[item.verificationNotes,"与已有成果标题相同，但 DOI/arXiv 不同或缺失；请确认是否为同篇不同版本"].filter(Boolean).join("；")})}
      for(const item of merges){db.outputs[item.index]=mergeOutput(db.outputs[item.index],item.incoming)}
      saveLocal();render();alert(`处理完成：新增成果 ${planned.length} 条，创建项目 ${createdProjects} 个，关联已有项目 ${linkedToExisting} 条，精确匹配补充 ${merges.length} 条，待人工判断 ${possible.length} 条。请核对作者归属、项目状态和来源。`)
    }catch(e){alert(`导入失败：${e.message}`)}finally{if(event.target)event.target.value=""}};reader.readAsText(file)}
  window.importWorksIntoProject=(file,projectMode="new")=>importWorks({file,projectMode});
  function parseBibTeX(text){const list=[];const entries=text.split(/@(?=[A-Za-z]+\s*\{)/).slice(1);for(const part of entries){const type=(part.match(/^([A-Za-z]+)/)||[])[1]||"misc",f={};const re=/([A-Za-z]+)\s*=\s*(\{(?:[^{}]|\{[^{}]*\})*\}|"[^"]*"|[^,\n]+)/g;for(const m of part.matchAll(re)){let v=m[2].trim();if((v[0]==="{"&&v.endsWith("}"))||(v[0]==='"'&&v.endsWith('"')))v=v.slice(1,-1);f[m[1].toLowerCase()]=v.replace(/\s+/g," ").trim()}list.push({title:f.title||"",type:/article/i.test(type)?"期刊":/inproceedings|conference/i.test(type)?"会议":f.eprint?"预印本":"其他",year:f.year||"",venue:f.journal||f.booktitle||f.publisher||"",doi:f.doi||"",arxiv:f.eprint||"",authors:(f.author||"").split(/\s+and\s+/i).map(x=>x.trim()).filter(Boolean),url:f.url||(f.eprint?`https://arxiv.org/abs/${f.eprint}`:""),citationSource:"Google Scholar BibTeX；引用数不包含在 BibTeX 中"})}return list}
  function parseCsv(text){const lines=text.replace(/^\uFEFF/,"").split(/\r?\n/).filter(Boolean);if(lines.length<2)return[];const parse=s=>{let cells=[],v="",q=false;for(let i=0;i<s.length;i++){if(s[i]==='"'&&s[i+1]==='"'&&q){v+='"';i++}else if(s[i]==='"')q=!q;else if(s[i]===","&&!q){cells.push(v);v=""}else v+=s[i]}cells.push(v);return cells};const h=parse(lines[0]).map(x=>x.trim());return lines.slice(1).map(line=>{const c=parse(line),r={};h.forEach((k,i)=>r[k]=c[i]||"");return r})}

  const oldExport = document.getElementById("exportBtn").onclick;
  document.getElementById("exportBtn").onclick = () => { saveLocal(); oldExport(); };
  const oldImport = document.getElementById("importFile").onchange;
  document.getElementById("importFile").onchange = event => {
    const file=event.target.files[0];if(!file)return;
    if(!/\.json$/i.test(file.name)){oldImport(event);return}
    const reader=new FileReader();reader.onload=()=>{
      try{
        const payload=JSON.parse(reader.result);
        if(!Array.isArray(payload.projects)&&Array.isArray(payload.outputs)){
          event.target.value="";
          importWorks({file});
          return;
        }
        oldImport(event);
        setTimeout(()=>{db.outputs=db.outputs||[];db.targets=db.targets||[];db.responseLogs=db.responseLogs||[];db.scholarProfile=db.scholarProfile||{url:"",citations:"",h:"",i10:"",updated:""};db.roots=db.roots||[];saveLocal();},50);
      }catch(error){event.target.value="";alert(`导入失败：${error.message}`)}
    };
    reader.readAsText(file);
  };
  render();
})();
