---
name: builder-weekly-report
description: Use when an employee asks for a weekly Builder reflection, local Agent usage review, session concurrency metrics, or a management-summary draft across authorized work conversations rather than only the current task.
---

# Builder 周度回顾（员工赋能，不是绩效）

本 Skill 独立于 `builder-evaluation`：后者评价单个任务，本 Skill 帮本人回顾一周、理解每项任务的质量反馈和改进措施。**不与绩效、晋升或员工评价挂钩，不排名，不把 Agent 数量、并发、运行时间或分数设为 KPI。** 员工先预览，周报面向获授权的内部团队展示工作成果及技能改进；授权范围外不分享。仅个人任务详情留在本地。当前没有接收服务器，不发送、不宣称提交成功。

## 1. 明确范围
- 用户主动运行；确认本地授权的工作项目根目录及历史来源。不能区分工作/私人时，限定工作项目路径或由用户提供已筛选的本地导出。不得把整个个人聊天历史当工作记录。
- 选择 IANA 时区、周一日期和观察终点；只统计周内已过去的部分，周末未结束不预测未来。扫描本地全部授权工作会话，不局限当前对话。不得自行登录其他设备或后台监听。
- Codex 采用现有 `codex-model-capacity-retry` 已使用的 rollout JSONL 元数据、session ID、parent ID、task_started/task_complete/turn_aborted 事件结构。默认不自动读取任何目录，指定工作根与 session 历史目录。不读取未授权会话正文。
- Claude / Friday OpenCode 原生历史尚无已验证适配器；可用明确授权的规范化导出，不能把格式猜测当支持。缺失源、丢失日志、未配对边界、无法确认持续活动和质量报告的情况必须显示 unknown/partial。

## 2. 运行
Node.js 18+，脚本无网络、无第三方依赖。
```bash
node <skill>/scripts/report.cjs --week 2026-12-21 --timezone America/Los_Angeles \
  --codex-root "$HOME/.codex/sessions" --work-root /absolute/authorized/project \
  --local-detail /absolute/private/builder-coaching.json
```
`--work-root` 可重复；如单独授权归档，使用覆盖目标目录的历史根或另一个明确筛选的导出。不要用真实员工数据做技能测试。使用 `--as-of` 固定 ISO 时间便于复现；参见 README 的规范化导出和验证报告格式。默认 stdout 是可审阅汇总，`--local-detail` 可选生成仅本地个人任务改进报告（新文件，0600）。员工可删去不愿共享的信息。

## 3. 指标口径
- source + Agent ID 去重，session ID 单独去重，父子标识用于识别子 Agent；同一会话的多次请求不是多个 Agent。
- 配对起止事件，剪裁跨周；同一个 Agent 重叠区间取并集。无配对结束的事件只可证明存在，不能推算到当前时刻。数据不够时明确下界/未知。
- 原生 Codex 只有 turn elapsed proxy，含工具等待等，不等于真实执行或 GPU 推理时间。规范化显式 active 区间和 request proxy 分列，禁止混算; 不能把第一次至最后一次事件之间的闲置变成活跃。
- 每日峰值、已完整过去的周一至周五的日峰值中位数、观察窗口时间加权平均并发（Agent-hours / elapsed-window-hours）、Agent-hours，均只针对已观察的区间。部分覆盖下无记录的日为未观察，0 是已解析区间的下界，不代表真实零活动；不宣称全量。
- 任务质量：只读取独立 `builder-evaluation` 已验证的报告及 validator 输出；按任务 ID 去重，缺少数据或证据就未知，不按 Agent 数量推断质量。不复算评分或把五层分数改成人员评级。沿用 Intent 15%、Orchestration 20%、Execution 15%、Evaluation 25%、Evolution 25%。失败/未验证、必要澄清、用户纠正、自动纠偏、复测分开看；评分仍由单任务 Skill 决定。

## 4. CoSens 和行动计划
如已安装并鉴权 CoSens MCP，可先使用 memory_recall 查本人已授权的任务相关上下文与改进约定；通过 rsi_recipe_list / get 判断适用 Recipe 的范围，只有真正采用且有证据才计入复用。仅在可复用反馈经重测有证据时报告已验证学习；queued 不等于 verified。无工具或证据标 unknown/unavailable。禁止把员工会话、轨迹、秘密自动上传至 CoSens 或任意服务器，不发起未授权学习。
本人先查看每项任务结果、验证覆盖、五层证据和具体改进建议。建议必须指向**下一次怎样更好地使用 AI**，例如多次补充约束→开场给目标/限制/验收；重复检索→并行采集来源并独立核验；验证过的重复流程→复用 Recipe；缺验收→在下指令时要求可执行测试。没有证据则建议获取证据而不是臆测短板。不使用 Computer Use 并不意味着需要学习它，只有 UI 任务且 API 不足才适用。业务下一步单列，不混入 Builder 教练建议。团队周报可含获授权任务摘要和可核验成果；不含原始对话、未授权链接、个人数据或凭证。
若将来引入接收方，必须有可信 endpoint/身份认证、明确的授权范围、幂等键、schema 校验，提交后 readback receipt；目前仅 pending/local，不进行 HTTP、上传或自动提交。

## 5. 输出检查
报告独立于当前对话。明确来源覆盖、统计区间、proxy 与实际活跃差别、任务质量报告缺口、可验证改进动作；员工先预览，团队内部分享须限获授权摘要；不自动发送或上传。错误数据应显示缺失而非零；不使用峰值作为绩效代理。

## 6. 指令杠杆与能力覆盖
- Instruction Leverage：真实用户指令仅在结构化记录明确 actor=human_user、工作 task_id、根 Agent 与 instruction_id 时计数。子 Agent 的任务指令不等于用户另一次介入；role=“user” 的文字或工具输出不是证据。Codex native 的 client_id 仅是 UI 消息 proxy，无法确认人类来源/业务任务或父调用链，不当真实用户指令。必要澄清/纠错仅有明确分类时统计，其余 unknown。
- 按来源+Agent+用量流去重。原生 Codex `token_count.info.total_token_usage` 是累计快照，只算有前一基线的非负差分；相同累计值不重复加；不使用 last_token_usage 推算重复。无法确定会话的首次用量、计数重置、同一流混合 delta/cumulative、缺失字段均记录覆盖或排除。输入、输出、推理、缓存读取、缓存写入单列，缓存/推理可能是输入输出子集，不相加。真实用量区间完整处于同一已确认指令窗口、同一任务且子 Agent 父链可追溯时才归因；跨周/跨人工介入不按比例猜。无可靠父链、任务关联或边界记录为未归因。分布仅统计有已归因字段的闭合窗口，窗口覆盖未知，不当所有指令平均；每成功验收任务指令次数只在任务完整记录与已验证 evaluation 一致时统计。
- 能力覆盖用结构化调用和相应 call_id 结果：尝试、成功、失败、拒绝和未知分别统计，工具返回成功不等于任务业务成功。类别与接入方式（native/MCP/connector/SDK/unknown）分列，不能把两维计数相加。不要求每项任务使用全部能力，不使用不扣分。
- 原生 Codex 适配器仅能确认 shell/code、patch file、web search、MCP/connector 结构化事件以及明确 CoSens server/tool 元数据；无法确认的 browser/computer use、skills、定时后台、协作、图像视频音频等保留 unknown。扩展通过授权规范化记录，Skydive 如果有可核实注册名可明确登记；目前不猜它是什么，不宣称支持。未观察类别不是 0 使用。
- 本周和上周采用相同已过去时长的本地观察窗口（固定时区），展示各类 observed 值、缺失与 raw delta；覆盖未知或口径不同明确不可作为完整总体趋势，缺失不填零。可用 `--prior-report` 接收经本人授权的去标识上周同窗口报告，只读取当前契约中数字；不匹配则 unknown。重复按周运行可保留4–8周报告（本版本不自动生成多周图）。
- Team highlights 默认 Top3（`--highlights 5`），仅已验证成功、覆盖100%、正式评分且本人明确批准团队摘要的任务按任务分排列，不排名人员。任务名称、业务成果与交付物摘要来自授权元数据，未知就标未知；不输出原始 task ID、未授权链接和原始证据。已验证成果无正式评分单列，不参与排名。
- 一页模板：本周/前周/变化及可比性：使用规模+峰值/活跃时长，指令杠杆分项和介入，能力类别与结果覆盖，任务验收/五层/Recipe与纠偏，再列 Top3/5 工作成果和 1–3 条下一次 AI 用法的改进。数据不足直接标 unknown；见 README 示例。
