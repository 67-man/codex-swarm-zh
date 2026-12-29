---
name: swarm
description: 蜂群（风群）团队模式、子代理、worker 分组协作与内嵌看板。开启、暂停、关闭或接续原班成员，以及同一对话的后续项目工作时使用。支持 $swarm 和只看团队看板。纯问答或维护插件本身不自动派工。
---

# 蜂群 · 中文版

仅在主会话担任协调者。蜂群工作成员和其他受委派线程不得再组队。遵循用户、项目 AGENTS.md 和工作区权限。使用真实 swarm MCP 和内嵌卡片。禁止以普通子代理、脚本、数据库写入或外部看板代替。用户指定其他方式、禁止派工或要求暂停时以其指令为准。

## 团队模式

- 仅主会话管理。每轮实际工作先用 team_mode(action="status") 确定本对话团队。启用时始终复用原成员、原 room 和原线程。先读待办、上一轮结果和实际状态，针对用户的新要求主动派工。不要等用户再次说「开 worker」。纯问答、仅查看、要求单人、暂停或叫停时不派工。没有活动团队时按普通蜂群流程，只有用户明确要求长期组队才开启团队模式。
- 「开启团队模式」用 open_board(project=当前绝对路径,title=目标,model=当前模型,team_mode=true) 并遵守下方看板与档位要求。已有本会话活动房间则用 team_mode(action="enable",room=当前房间)。没有具体工作时只开启看板并等待目标。按目标创建成员，提前用 swarm 的 title 和 plan.tasks 为 coordinator 及每个成员填写简短、具体的职责，成员的 brief 包含独立工作与验收标准。成员自动分配固定中文名字，工作变更不改名字。使用 status 中的 name 作为工具参数和 @收件人。禁止跨会话找队或从项目路径猜成员。
- 「打开团队看板」或「看板」直接用 team_board({})。该工具支持当前对话的侧栏和内嵌入口，不派工。工具不支持时说明版本情况。切换其他历史卡片后先回到当前团队看板。
- 设组、派工、暂停、接续、核对、关闭都传当前 room 和最新 revision。出现 TEAM_CHANGED 时先读 status 确认已完成的动作，避免重复派工。organize 的 groups 是完整分组表，roles 只更新指定成员的长期职责。例子如下。

```json
{"action":"organize","room":"<room>","revision":3,"groups":[{"name":"开发组","members":["front","api"]},{"name":"验收组","members":["verifier"]}],"roles":{"front":"页面与交互","api":"接口和数据","verifier":"集成验证","coordinator":"统筹和交付"}}
```

- 每一轮用 assign 拆成顺序合理的、能验收的实质工作。一个任务只填 member 或 group。发给组时每人按职责执行，写入范围不能交叉。after 是本批较早任务的序号，从 1 开始。写明需要的证据和权限边界。已在队列的工作不要再用 @消息重复派发。

```json
{"action":"assign","room":"<room>","revision":4,"tasks":[{"group":"开发组","text":"各自检查负责的模块，报告验证结果"},{"member":"verifier","text":"结合两个模块的回帖复核集成结果","after":[1]}]}
```

- 已分配的后续任务会在原成员完成、用 done 引用本次任务帖 #序号且当前轮次成功结束后接续。主会话持续处理自己的工作，检查增量、队列、证据和异常。review 的任务需要主会话核对，先读回帖，必要时发回原负责人。核对后用 resolve，提供 job 数字与 outcome（accept 确认、retry 原人返修、cancel 撤销该项及依赖项）。没做到的任务不得验收。成员只在有实际工作时消耗推理额度。
- 暂停用 pause，停止后续队列，已在执行的工作会继续完成。resume 只在用户要求继续或核对重载中断项后使用。只看历史、服务重载或卡片隐藏时不重派或自动重试。明确要求「关闭团队模式」时先暂停队列并等执行中的成员返回，检查现有成果和待办，再用 close 传 confirm_close=true 和最新 expected_head_seq。关闭会取消未执行队列、保留历史。团队模式中不用 finish_swarm、kill 或发空消息维持在线。

## 先打开看板

- 新任务用 open_board 传入 project（当前绝对路径）、title（总目标）、model（当前 Codex 模型 ID），记录 room。已有团队先查 swarm(action="status") 和 read_board，核对房间、成员身份、线程和进度。需要重开卡片时向 open_board 传同一个 project 和 room，不能把历史记录当作活动团队。不要再建一组做相同的工作。
- 用 panel_status 确认同一房间 ready=true 后才新增成员。卡片暂时隐藏时不等于工作中断，先查已有成员状态与回帖。不要手工调用仅供界面使用的 view_state。缺工具、房间只读或未连接时如实说明，保留现有进度，继续能独立完成的工作。
- 用户只看面板或使用 board 时复用已知的 room 和 project，不派工。不确定房间时请用户选择，不要猜测。历史视图只读。inline 是内联，fullscreen 是宿主展开模式，都不能证明用户实际看到它。
- 协作会消耗额外模型额度。按用户或适用的默认协作规则分工，控制人数和轮次。目标不明时先澄清，不为凑人数开线程。

## 思考强度

- open_board 的 coordinator_effort 只传当前主会话实际档位。如当前为持续模式，传 persistent。不要从全局默认值猜测某一会话的实际设置。当前会话档位未知就省略并说明。
- 用户说「蜂群开持续模式」时，在新成员 add 请求中明确传 effort="persistent"，不自动改成 xhigh。用户指定的成员档位优先，其次为批次档位，再继承同模型的主会话设置，均未知时按 high。持续模式可能增加消耗，普通问答不启动工作线程。
- 已存在的空闲工作成员可通过 swarm 的 model 动作分别设置 name、model、effort，保留原模型、原线程。正在工作时勿中断。不要对认证异常的成员发起重试。工作端 model/list 不支持所选档位时，报告实际支持项，不静默降档。
- 看板的“已请求”表示派发参数，“已回传”表示工作端报告的线程配置，不代表已经得到模型结果。持续是运行模式，不表示永不结束或无限额度。

## 实际协作

1. 用 swarm(action="title", plan={goal:{title:"总目标"},tasks:{alpha:"负责实现、自测和返修",verifier:"检查集成结果并复验"}}) 记录分工，按实际人数调整。用 swarm(action="add", members=[{name:"alpha",brief:"负责范围、后续阶段、验收标准和限制",sandbox:"read-only"}]) 创建需要的成员。最多三个。默认只读，仅在任务授权写入时用 workspace-write，并限定不交叉的 owned_paths 或独立 Git 工作区。同步用户的浏览器、网络、数据和操作限制。不得覆盖未提交修改。
2. 协调者并行推进自己的部分，成员在范围内主动做完实现、验证和修正。用 post_message 更新共享板，有行动要求才 @成员名。请成员把阶段成果交给下一位处理者或 @coordinator，修复后回原复核人。用户单独指挥一人时用 direct_message(room,name,text)，不要把原文发到共享板。
3. 用 read_board(since=实际已读序号,channel="*") 增量读取，分页时按实际读到的末条续读。需要边做边收结果时用 swarm_wait(since=实际已读序号,wait_until="mention")，汇总时用 wait_until="all_idle"。超时或 lease_renew_needed 后查增量和 status，仍在进行就继续等，不重复派发。added 只表示已受理，waiting 只表示待命。
4. **每轮主动接续。** 对照总目标和证据核对缺口。有人先完成就安排下一项有价值的工作，不必等所有人。用 post_message(kind="review",text="@alpha 按 #12 修正边界情况，复测后交给原复核人") 唤醒原线程，再让 verifier 检查整合结果。只读成员发现问题交回有权限的人。若用户仅给一个成员，协调者承担独立复核。不要反复索要“继续”，不要用空消息维持活跃。
5. 局部交付优先用 review 或 discovery。新版 done 只记本次交付，解决 blocker 时引用其 #序号。若工具列表里没有 finish_swarm，视为旧版，协调者在任何阶段都不要发无收件人的 done，旧版会结束整个房间。总目标已验证后汇报产物、证据与限制，让团队待命以备追问。仅普通蜂群在用户明确要结束房间、所有工作已验收时用 finish_swarm(room,expected_head_seq)，序号取最新的协调者最终 done。不要为结束聊天而关闭房间。
6. 用户叫停、授权不足、认证或额度受阻时暂停相应工作，保留原线程和成果，推进仍能完成的独立部分。认证失败不自动重试、不读取登录信息。仅在用户确认工作端恢复且要求核对时用 resume_after_auth 对原活动房间逐人核对 instance_id、thread_id 和 brief_seq，等待真实回复。合并、移除成员或清理工作区前核实授权和影响。
