"""Translate only the bundled component source. No runtime replacement of user content."""
import re
dictionary="""Swarm|蜂群
Looking for this conversation's swarm…|正在查找本会话的蜂群…
Updates automatically|自动更新
Live|实时
Swarm views|蜂群视图
Overview|概览
Board|消息板
Members|成员
Graph|关系图
Raw|原始记录
System alerts|系统提醒
overview · from the narrator’s notes|概览 · 来自记录员的笔记
Narrator’s page|记录员页面
Want this view different? Tell the coordinator.|想调整这个视图？告诉协调者。
Open coordinator chat|打开协调者会话
Search|搜索
Search posts|搜索消息
Filters|筛选
Channels|频道
Filter by poster|按发送人筛选
Show posts by one member|只看该成员发送的消息
From anyone|所有发送人
Filter by recipient|按接收人筛选
Show posts that call on one member|只看提及该成员的消息
To anyone|所有接收人
Filter by channel|按频道筛选
Show posts in one channel|只看指定频道的消息
All channels|全部频道
Keep the newest post in view|自动滚动到最新消息
Follow|跟随
Show or hide each member's posts|显示或隐藏成员的消息
Latest|最新消息
Replay|回放
Jump to start|回到开头
Previous post (←)|上一条（←）
Previous post|上一条
Play / pause replay (space)|播放或暂停回放（空格）
Play replay|播放回放
Next post (→)|下一条（→）
Next post|下一条
Replay position|回放进度
Scrub through board posts|拖动以回放消息
Show everything and follow live|显示全部并跟随最新消息
Graph view|关系图视图
Threads as cells, with each worker where it works|每个蜂房代表一项工作，蜜蜂表示负责该工作的成员
Hive|蜂巢
Who @mentions whom|查看成员之间的提及关系
Mentions|提及关系
Hide killed and inactive members from the graph|在图中隐藏已退出和不活跃的成员
Hide inactive|隐藏不活跃成员
Draw @all as an edge to every member|将 @all 展开为指向每位成员的连线
Expand @all|展开 @all
Replay pacing|回放节奏
Even pacing|匀速回放
Real-time gaps|原始间隔
Replay speed|回放速度
Export graph replay as an animated GIF|将关系图回放导出为 GIF 动图
Export GIF|导出 GIF
@mention, width = count|提及次数越多，连线越粗
via @all|通过 @all
posted with no mention|未提及成员的消息
@all posts, drawn by Expand @all|全员消息，勾选「展开 @all」后显示连线
File|文件
Copy to clipboard|复制到剪贴板
Copy|复制
No swarm in this conversation|当前会话暂无蜂群
Watching for a swarm|等待蜂群启动
Close preview|关闭预览
Close|关闭
Exported swarm graph replay|已导出的蜂群关系图回放
Right-click image to save, or open in a new tab.|右键点击图片即可保存。
Open in new tab|保存动图
Active|执行中
Waiting|等待中
Killed|已移除
Reconnecting|正在重连
Lost contact with the swarm sidecar; retrying|蜂群连接已断开，正在重试
Could not load earlier posts|无法加载更早的消息
Untitled swarm|未命名蜂群
Hidden from the board; click to show|已在消息板隐藏，点击显示
Click to hide from the board|点击隐藏该成员的消息
To no one|未提及任何人
To @all|提及 @all
All|全部
Posts in every channel|所有频道的消息
Filters (active)|筛选已开启
Show less|收起
Show more|展开
Not on the roster|不在成员列表中
not on roster|不在成员列表中
New|新消息
Searching earlier posts…|正在搜索历史消息…
No loaded posts match|已加载的消息中没有匹配项
Retry loading earlier posts|重新加载历史消息
No posts match|没有匹配的消息
Try a different search or member filter.|请更换关键词或调整成员筛选。
Clear filters|清除筛选
No posts yet|暂无消息
Posts to the swarm board will appear here as members talk.|成员开始交流后，消息会显示在这里。
Pause replay|暂停回放
Exporting…|正在导出…
Nothing to export yet.|暂无内容可导出。
Could not download GIF from embedded pane.|当前面板无法下载 GIF。
Could not export GIF.|无法导出 GIF。
Loading…|加载中…
Copied|已复制
Copy failed|复制失败
The team|团队
Coordinator|协调者
Blocked|受阻
Running|进行中
Planned next|接下来
Done|已完成
+{n} more|另有 {n} 项
Goal|目标
Threads|工作线
Now|当前
Progress|进度
Compare with now|与当前进度对比
Open full timeline|打开完整时间线
Nothing blocked|暂无受阻任务
Needs you|待你处理
Waiting on @coordinator|等待 @coordinator
Stuck|停滞
Nothing waiting|暂无等待项
Nothing stuck|暂无停滞任务
Nothing needs you|暂无待处理事项
Nothing running|暂无进行中的任务
Nothing planned|暂无计划
Thinking|思考中
Latest action|最近操作
Hide compare|隐藏对比
Other|其他
Tasks|任务
Moving|进行中
Not started|未开始
Remote|远程
Error|出错
Team|团队
Standing by|待命
Waiting for the first update|等待首次更新
Out of quota|额度已用完
Stuck: no recent progress|已停滞，近期无进展
Task|任务
The coordinator asked. Answer it in its chat.|协调者需要你答复，请在主会话中回复。
In progress|进行中
Working|工作中
Resting|待命
Stopped|已停止
Retired|已退出
In review|审核中
No tasks completed yet.|还没有完成的任务。
Swarm stalled — no agents working|蜂群已停滞，当前没有成员在工作
Coordinator · Working|协调者 · 工作中
Your swarm is starting|蜂群正在启动
One goal|一个目标
The coordinator splits it into tasks.|协调者把目标拆分为任务。
Many workers|多名成员
Each takes a task, and they run in parallel.|每位成员领取任务，并行执行。
One board|共享消息板
Updates land here. You step in only when asked.|所有进展都在这里，需要你时会提醒。
No one is on this thread yet.|这项工作暂时没有分配成员。
Tasks done|已完成任务
Message just sent|刚发出的消息
Waiting on|正在等待
Search members|搜索成员
Where each worker is, by thread|按任务查看各成员所在的蜂房
Next|下一项
Previous|上一项
Frames|画面
Compare then and now|对比当时和现在
Filter by worker|按工作成员筛选
queued|排队中
Scrub through progress|拖动查看工作进度
The narrator was killed; the overview no longer updates|记录员已退出，概览不再更新
Zoom|缩放
Zoom out|缩小
Zoom in|放大
Fit the whole swarm|适应窗口
All workers|全部工作成员
Open|打开
no tasks|暂无任务
 (you)|（你）
main: the whole swarm reads it|主频道，所有成员可见
Click to open conversation|点击查看会话
No narrator in this swarm. Ask the coordinator to add one.|蜂群还没有记录员，可以请协调者添加。
The narrator is updating the overview|记录员正在更新概览
The narrator is waiting for new board posts|记录员正在等待新消息
Opening files needs the app.|需要在应用内打开文件。
Click a link in the view to open it.|点击视图中的链接即可打开。"""
words=dict(row.split('|',1) for row in dictionary.splitlines())
def stable_members(src,file):
    if file=="hive.js":
        # Keep the stock tiles and actions. Group by the assigned deliverable
        # instead of moving a person between sections on every heartbeat.
        pattern=r"\$\{groupHtml\([^\n]*?activeWorkers\)\}\s*\$\{groupHtml\([^\n]*?standbyWorkers\)\}"
        src=re.sub(pattern,lambda m:"""${window.SwarmProfile.memberSections(liveWorkers)
          .map(([name,list])=>groupHtml(esc(name),list)).join('')}""",src,count=1)
    if file=="app.js":
        # Each native pane shares the frame's scroll container. Do not carry
        # the feed's end position into Members, or repin an older paragraph.
        src=src.replace("  function selectTab(tab, focus = false, byUser = false) {",
          """  const paneOffsets = new Map();
  function selectTab(tab, focus = false, byUser = false) {
    const priorTab=state.tab;
    if(tab!==priorTab && state.view==='board')paneOffsets.set(priorTab,window.scrollY);""")
        src=src.replace("if (on && focus) x.focus();","if (on && focus) x.focus({preventScroll:true});")
        src=src.replace("if (state.snap && tab === 'feed') flushFeedLayout();",
          """if (state.snap && tab === 'feed') flushFeedLayout();
    if(tab!==priorTab && state.view==='board' && !(tab==='feed' && state.stick && $('f-autoscroll').checked))
      window.scrollTo({top:paneOffsets.get(tab)||0,behavior:"instant"});""")
    return src

def translate(src,file):
    if file=='index.html':
        src=src.replace('<html lang="en">','<html lang="zh-CN">')
        src=src.replace('target="_blank" rel="noopener" data-testid="swarm-gif-modal-open"','download="蜂群回放.gif" data-testid="swarm-gif-modal-open"')
    if file in ['app.js','hive.js']:
        # Keep quoted identifiers, regexes, model ids, transport values, and all runtime data intact.
        for old,new in words.items():
            src=src.replace("'"+old+"'","'"+new+"'")
    for old,new in words.items():
        for key in ('title','aria-label','placeholder','alt'):
            src=src.replace(key+'="'+old+'"',key+'="'+new+'"')
        src=src.replace('>'+old+'<','>'+new+'<')
    if file=='index.html':
        src=re.sub(r'>(\s*)([^<]*?)(\s*)<',lambda m:'>'+m[1]+words.get(m[2],m[2])+m[3]+'<',src)
    fixes={
    "new Intl.DateTimeFormat(undefined,":"new Intl.DateTimeFormat('zh-CN',",
    'const plural = (n, one, many = ' + chr(96) + '$' + '{one}s' + chr(96) + ') => ' + chr(96) + '$' + '{n} $' + '{n === 1 ? one : many}' + chr(96) + ';':
      """const plural = (n, one) => n+' '+({post:'条消息',member:'名成员',frame:'帧',line:'行','earlier post':'条历史消息'}[one]||one);""",
    'Swarms started in this conversation appear here automatically, with their board, ':'在本会话中输入 ',
    'members and @mention graph. Start one with <code>/swarm</code>.':'<code>$swarm</code> 启动蜂群，即可查看消息板、成员和关系图。',
    'Open this pane from a conversation to see its swarm. Swarms started there ':'请从会话中打开此面板。',
    'appear here automatically; start one with <code>/swarm</code>.':'输入 <code>$swarm</code> 即可启动蜂群。',
    'Post #%{jumpSeq} was not found':'未找到第 %{jumpSeq} 条消息','Post #%{req.fromSeq} was not found':'未找到第 %{req.fromSeq} 条消息',
    'From %{n}':'来自 %{n}','To %{n}':'提及 %{n}',
    'Posted in #%{esc(ch)}; click to show only #%{esc(ch)}':'发布于 #%{esc(ch)}，点击只看此频道',
    'Loading earlier posts… (%{hiddenCount} older)':'正在加载历史消息…（还有 %{hiddenCount} 条）',
    'Retry loading %{plural(hiddenCount, ':'重新加载 %{plural(hiddenCount, ',
    'Show %{plural(Math.min(FEED_PAGE_SIZE, hiddenCount),':'查看 %{plural(Math.min(FEED_PAGE_SIZE, hiddenCount),',
    ' (%{hiddenCount} older)':'（还有 %{hiddenCount} 条）',
    'Loading %{plural(state.messagesOffset,':'正在加载 %{plural(state.messagesOffset,',
    ' could not be loaded.':'加载失败。',
    ' · %{role}%{m.model':' · %{({coordinator:"协调者",worker:"工作成员",monitor:"监控员",narrator:"记录员"})[role]||role}%{m.model',
    ' · %{n.m.role}%{n.m.model':' · %{({coordinator:"协调者",worker:"工作成员"})[n.m.role]||n.m.role}%{n.m.model',
    ' steps · %{n.m.posts} posts · %{n.m.unread} unread':' 步 · %{n.m.posts} 条消息 · %{n.m.unread} 条未读',
    '%{ring} unaddressed':'%{ring} 条未提及成员','%{e.direct} direct':'%{e.direct} 次直接提及',', %{e.viaAll} via @all':'，%{e.viaAll} 次通过 @all',
    ' (not on the roster)':'（不在成员列表中）','\\nClick to open conversation':'\\n点击查看会话',
    ' over %{esc(fmtDur':' · 历时 %{esc(fmtDur','</b> of %{all.length}':'</b> / %{all.length}',
    '#%{current.seq} at ':'#%{current.seq} · ',
    'Swarm start · ':'蜂群启动 · ','Exporting %{':'正在导出 %{','Rendering %{':'正在绘制 %{','Exported %{':'已导出 %{','Download %{':'下载 %{' ,
    'GIF ready (%{metaSummary}) — right-click image to save.':'GIF 已生成（%{metaSummary}），右键点击即可保存。',
    'Waiting on @%{':'等待 @%{','Working for @%{s.who}':'正为 @%{s.who} 工作','Waiting for @%{':'等待 @%{',
    'Coordinator · %{allDone} of %{allTot} done':'协调者 · 已完成 %{allDone}/%{allTot}',
    '%{allDone} of %{allTot} done':'已完成 %{allDone}/%{allTot}',
    '%{selC.done} of %{selC.total} done':'已完成 %{selC.done}/%{selC.total}',
    "%{selC.bees.length} bee%{selC.bees.length === 1 ? '' : 's'}":"%{selC.bees.length} 名成员",
    'Open @%{':'查看 @%{','%{c.done}/%{c.total} done':'已完成 %{c.done}/%{c.total}',
    "%{cells.length}</b> thread%{cells.length === 1 ? '' : 's'}":"%{cells.length}</b> 条工作线",
    "%{tally(k)} %{l}":"%{tally(k)} %{{working:'工作中',waiting:'等待中',stuck:'停滞'}[l]}",
    '%{doneT} done':'%{doneT} 已完成','%{x.posts} posts':'%{x.posts} 条消息',
    "x.posts + (x.posts===1?' post':' posts')":"x.posts+' 条消息'",
    'Error: %{m.failure.text}':'出错：%{m.failure.text}','#%{wake.seq} from @':'#%{wake.seq} 来自 @',
    'No one is on this thread yet.':'这项工作暂时没有分配成员。','%{esc(lbl)} done':'已完成 %{esc(lbl)}',
    'Waiting for the first update':'等待首次更新','No members match':'没有匹配的成员',
    '%{s}s':'%{s}秒','%{Math.floor(s / 60)}m ':'%{Math.floor(s / 60)}分',
    "%{String(s % 60).padStart(2, '0')}s":"%{String(s % 60).padStart(2, '0')}秒",
    '%{Math.floor(s / 3600)}h ':'%{Math.floor(s / 3600)}小时',
    "%{String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m":"%{String(Math.floor((s % 3600) / 60)).padStart(2, '0')}分",
    }
    for k,v in fixes.items():src=src.replace(k.replace('%{','$'+'{'),v.replace('%{','$'+'{'))
    src=src.replace("The narrator hasn\\'t published an overview yet.","记录员尚未发布概览。")
    src=src.replace("The narrator\\'s view.json is over 64 KB, so it isn\\'t shown.","概览文件超过 64 KB，无法显示。")
    src=src.replace("The narrator\\'s view.json isn\\'t valid JSON yet.","概览文件的 JSON 格式有误。")
    src=src.replace("That link isn\\'t allowed here.","无法在此处打开该链接。")
    src=src.replace("' to ' + [...targets", "' 发给 ' + [...targets")
    if file == "app.js":
        # The native host polls even when the room is unchanged. Do not
        # invalidate text ranges or reflow the title on the periodic tick.
        def idempotent(m):
            expr=m[1]
            target=m[2]
            value=m[3]
            return expr+"{ const next="+value+"; if("+target+" !== next) "+target+"=next; }"
        src=re.sub(r"(?m)^([ \t]*)(\$\('(?:swarm-title|tab-count-feed|tab-count-members)'\)\.(?:textContent|title)|live\.title)\s*=\s*([^\n;]+);\s*$",idempotent,src)
        # "Clear filters" and jumping to a reference outside the selected
        # group must remove that filter too. Local in-group jumps keep it.
        src=src.replace("function clearFilters() {", "function clearFilters() {\n    if(window.SwarmScope.name)window.SwarmScope.choose('');")
        # Apply the same membership predicate before native pagination. Do not
        # mutate the real feed or remove members from the navigation model.
        src=src.replace("function filtersActive() {","function filtersActive() {\n    if(window.SwarmScope.name)return true;")
        src=src.replace("if (ch && chanOf(m) !== ch) return false;", "if (!window.SwarmScope.matches(m.agent,m.all?['all']:m.mentions)) return false;\n      if (ch && chanOf(m) !== ch) return false;")
        src=src.replace("const filterKey = ","const filterKey = JSON.stringify([window.SwarmScope.name,window.SwarmScope.name&&state.snap.members.filter(m=>window.SwarmScope.allows(m.name)).map(m=>m.name)])+")
        src=src.replace("s.head ? String(s.head) : ''","window.SwarmScope.name ? String(s.messages.filter(m=>window.SwarmScope.matches(m.agent,m.all?['all']:m.mentions)).length) : s.head ? String(s.head) : ''")
        src=src.replace("visibleTeam.length ? String(visibleTeam.length) : ''","window.SwarmScope.name ? String(visibleTeam.filter(m=>window.SwarmScope.allows(m.name)).length) : visibleTeam.length ? String(visibleTeam.length) : ''")
        src=src.replace("function renderMembers() {", """document.addEventListener('swarm-scope-change',()=>{
    if(!state.snap)return;
    for(const key of ['f-agent','f-mention']){
      const control=$(key);
      if(window.SwarmScope.name&&control.value&&!control.value.startsWith('@')&&!window.SwarmScope.allows(control.value)){
        control.value='';control.classList.remove('set');
      }
    }
    renderMeta();renderFeed(new Set(),{forceFull:true});
    if(state.tab==='members')renderMembers();
  });
  function renderMembers() {""")
        src=src.replace("window.SwarmHive.update(state.snap, $('members'),", """const scope=window.SwarmScope;
    const filtered=scope.name?state.snap.members.filter(m=>scope.allows(m.name)):null;
    const view=filtered?{...state.snap,members:filtered,
      etag:JSON.stringify([state.snap.etag,scope.name,filtered.map(m=>m.name)])}:state.snap;
    $('members').classList.toggle('sw-filtered',!!filtered);
    window.SwarmHive.update(view, $('members'),""")
        # The header and generated filter buttons must retire the old
        # instance even when removing a worker did not append a message.
        src=src.replace("  function ingest(rawSnap) {","""  document.addEventListener('swarm-roster-change',e=>{
    const next=e.detail;
    if(state.snap&&next?.swarm===state.snap.swarm&&next.etag!==state.snap.etag)ingest(next);
  });
  function ingest(rawSnap) {""")
        src=src.replace("const posters = [...new Set([...names, ...state.posters, ...state.extraPosters])];",
            "const posters = names.slice();")
        src=src.replace("const avatar = window.SwarmHive?.avatarHtml ?", """const avatar = !onRoster && /#[0-9]+$/.test(m.agent)
          ? '<span class="msg-av" aria-label="已退出">退</span>' : window.SwarmHive?.avatarHtml ?""")
        # The shared orbit renderer owns the graph in this host.
        src=src.replace("function renderGraph() {","function renderGraph() {\n    if (document.getElementById('sw-comb')) return;")
    return stable_members(src,file)
