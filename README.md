# Codex 蜂群 · 中文版

在同一张消息板里看见谁在执行、谁在待命、谁需要复核。点名能唤醒原工作线程，关系图可以按消息顺序回放。

**公开测试版 0.1.0-beta.2**　·　[下载发布包](https://github.com/67-man/codex-swarm-zh/releases/tag/v0.1.0-beta.2)　·　[上游调度引擎](https://github.com/Anthemy/codex-swarm)　·　[许可与来源](NOTICE)

> 每个工作线程都可能消耗模型额度。建议先只打开看板，再用一个小型只读任务试用。

## 安装到 Codex

需要 Node.js 22.13 或更高版本、Git，以及支持插件市场和 MCP Apps 的 Codex。工作成员另外需要可用的 Codex 命令行登录。已在 Windows 桌面版自带的 Codex 程序上测试安装。

在 PowerShell 或终端执行两条命令

```powershell
codex plugin marketplace add 67-man/codex-swarm-zh
codex plugin add swarm@swarm-zh
```

也可以下载发布页的插件 ZIP，解压后进入包含 `.agents` 和 `plugins` 的目录，把第一条命令改为 `codex plugin marketplace add .`。采用本地目录安装时保留该目录。包内含已构建的 `server.mjs`，普通安装无需 npm 编译。

如果已有手工配置的同名 `swarm` 服务，请先核对服务来源，避免同时启用两个版本。安装后在新会话里用技能选择器选择「蜂群 · Swarm」。部分版本会显示带插件前缀的 `$swarm:swarm`。

## 第一次使用

先检查卡片是否能显示

```text
$swarm:swarm 只打开当前项目的蜂群看板，确认连接，不派发成员。
```

连接后再试一个只读任务

```text
$swarm:swarm 让一名成员梳理当前项目的启动入口，另一名成员检查测试入口。
请 verifier 独立核对两份结论，列出文件位置。不要写文件或联网。
```

| 视图 | 操作 |
| --- | --- |
| 消息板 | 搜索消息、按成员筛选、跟随最新进展 |
| 成员 | 查看状态和模型，选择指定成员发送指令 |
| 关系图 | 播放、暂停或逐条回看成员之间的提及关系 |

看板默认在会话内显示。标题右侧的展开按钮会请求宿主切换显示模式。窗口布局由客户端决定。隐藏卡片超过 30 秒后，连接检查可能显示未就绪，重新打开原房间即可查看历史。**查看历史不会自动恢复已经停止的线程。**

## 默认协作与多轮交付

从 beta.2 开始，Codex 可以按任务自动选用蜂群技能。要在自己的 Codex 中默认用蜂群，可以把下面的规则加入 `$CODEX_HOME/AGENTS.md`。未设置 CODEX_HOME 时，默认目录为 `~/.codex`。只想对某个项目生效时，把规则写入该项目的 AGENTS.md。安装插件不会改写全局设置。

```text
仅主会话使用。遇到委派子代理、分工、并行处理或有实质独立分工的复杂任务时，默认用蜂群插件和内嵌看板。先读 swarm 技能，经 open_board 和 panel_status 确认连接后再派工。已有团队优先复用，不能自动改用普通子代理。仅查看、简单问答、禁止委派时不要启动成员。
让原成员负责分工范围内的实现、自测和返修。协调者自己推进工作，接收阶段结果后主动整合、分配下一步、交叉复验。还有工作时无须等用户逐轮说继续。保护用户权限和未提交改动，不派生下级成员。验收完成后待命，用户要求暂停或确实受阻时停止相应工作。
```

如果希望默认隐藏 Codex 自带的子代理工具，可在支持该设置的版本中编辑 `$CODEX_HOME/config.toml`。已有 `[agents]` 节时只修改其中的 enabled，避免重复定义。这个开关会影响使用该配置的其他工作流。保留原生工具作为显式选项时可跳过此步。

```toml
[agents]
enabled = false
```

新会话加载后可以直接说「请找两名子代理分头检查实现和测试，发现问题后让原成员复验」。要恢复原设置，删除自行添加的规则并恢复原先的 enabled 值。有关作用范围见 [Codex 自定义指令](https://learn.chatgpt.com/docs/agent-configuration/agents-md) 和 [子代理设置](https://learn.chatgpt.com/docs/agent-configuration/subagents)。

### 怎样继续同一批工作

- 给同一位成员发送带有具体要求的 `@成员名` 消息即可唤醒原线程。成员无需轮询，协调者可以同时处理其他步骤。没有收件人的 done 或 review 也会通知正在等待的协调者。
- `post_message(kind="done")` 表示一次交付。包括协调者的交付，都不会自动关闭房间或中断其他成员。解决 blocker 时，在 done 中引用原消息序号。
- `swarm_wait` 的 `all_idle` 会等待排队中的唤醒。已经全部待命时立即返回。协调者根据最新证据决定是接续工作还是交付。单次等待期结束不代表任务完成。
- 需要关闭整个房间时，先核实结果与待处理事项，再由协调者发无收件人的最终 done，调用 `finish_swarm` 并提供 room 和该消息的 expected_head_seq。工作中、排队中、出现错误、仍有未解决的 blocker 或序号已变化时会拒绝关闭。关闭后仅可查看历史。
- beta.1 的协调者发无收件人的 done 会结束房间。升级后先检查工具列表里有无 `finish_swarm`。旧进程仍在服务时用 review 或 discovery 交接，不要为升级中断正在工作的成员。

多轮协作沿用原有成员和任务上下文，依赖当前活动会话。它不会让关闭的 Codex 在后台继续工作，也不会自动调整模型思考强度。

## 持续模式与思考强度

在支持持续模式的主会话中，可以输入

```text
$swarm:swarm 请使用持续模式。先开看板，确认主会话的思考强度。
用一名只读成员检查当前项目的测试入口，保留原模型，明确指定 effort 为 persistent。
```

新增成员优先使用自己的设置，其次使用这一批的设置。两者都未指定时，同模型成员继承协调者已知的配置。如果没有明确设置且无法继承，则默认使用 high。不同模型支持的档位可能不同。插件会检查工作端模型列表，无法确认支持时不自动降档。

看板顶部和成员列表都显示思考强度。「已请求」是派发参数，「已回传」是 Codex 线程报告的配置。两者不一致时同时显示。该状态与实际模型调用成功、任务完成和额度是否充足是不同的信号。持续模式可增加消耗，详见 [Codex 持续模式说明](https://learn.chatgpt.com/docs/long-running-work)。

## 两种界面

- **内置中文看板** 随插件发布，直接在 Codex 里运行。无需启动网页服务器。
- **本机 Antigravity 适配** 已安装匹配版本的 Antigravity 和 Python 3.10+ 时，插件可从当前用户的本机安装目录读取通过校验的 Swarm 前端，在内存中应用中文文案和 Codex 通信适配。已适配 2.43.1 的一组资源。若文件缺失、校验不通过或 Python 不可用，会使用内置看板。可通过 `SWARM_ZH_BASIC=1` 指定基础界面。

仓库不附带 Google 的安装包、原版界面文件、字体、商标图标或个人会话。中文词表只修改界面文本，保留任务内容和成员标识。

## 运行边界

- 同一时间最多三个工作成员。默认只读。需要写文件时，为成员明确划分路径或使用独立 Git 工作区。请先在可恢复的项目上试用。
- 默认通过本地标准输入输出连接 MCP。工作端单独调用 Codex App Server。使用模型时仍需与模型服务通信。活跃工作线程和主对话的登录状态可能不同。
- 消息、分工和状态保存在用户目录下的 `.codex-swarm-zh`，可以用 `CODEX_SWARM_HOME` 指定其他目录。不要把数据库、日志、密钥或私人项目文件提交到仓库。
- 共享板里的消息可被团队成员读取。单人指令不会自动发到共享板，但接收线程和模型会处理指令内容。
- 收到 `unauthorized` 后会暂停相应成员并保留原身份。先确认工作端登录，得到用户允许后再逐人核对。不要把 `added`、`waiting` 或面板心跳当作任务成功。实际登录恢复尚未在真实故障账号上验证。

## 本地开发与测试

```powershell
npm ci --ignore-scripts
npm test
python tests/codex_probe.py "你的 codex.exe 绝对路径"
```

`npm test` 包含 TypeScript 编译、打包、内存数据库回归和本地 MCP 协议测试。最后一条命令用临时 Codex 配置完成安装、技能发现、读取面板和打开房间，不派发模型任务。它不验证屏幕渲染或真实账号额度。

另可用 `python tests/worker_fixture.py <Codex原生程序路径> plugins/swarm/server.mjs` 在本机回环地址运行固定响应测试，检查工作线程的持续模式设置、点名唤醒及单人指令。需要测试端提供支持 persistent 的模型目录。

## 卸载

```powershell
codex plugin remove swarm@swarm-zh
codex plugin marketplace remove swarm-zh
```

卸载命令不会主动清除本插件的历史数据库。

## 致谢

基于 [Anthemy/codex-swarm 0.6.0](https://github.com/Anthemy/codex-swarm/tree/ad3602784c8ad27a0a27f7d1b54ce444e0dc1f67) 的独立适配。改动包括中文 MCP App、本机界面适配、单成员指令及认证异常处理。上游及修改版依 [Apache-2.0](LICENSE) 分发，打包依赖的许可见 [LICENSE.zod](plugins/swarm/LICENSE.zod)。本项目由社区维护，与 Google 和 OpenAI 没有官方隶属关系。
