---
name: builder-weekly-report
description: Use when an employee asks for a weekly Builder reflection, local Agent usage review, session concurrency metrics, or a management-summary draft across authorized work conversations rather than only the current task.
---

# Builder 周度回顾（员工赋能，不是绩效）

本 Skill 独立于 `builder-evaluation`：后者评价单个任务，本 Skill 帮本人回顾一周、理解每项任务的质量反馈和改进措施。**不与绩效、晋升或员工评价挂钩，不排名，不把 Agent 数量、并发、运行时间或分数设为 KPI。** 管理端仅可接收员工授权的工作汇总；先让本人查看报告。当前没有接收服务器，不发送、不宣称提交成功。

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
本人先查看每项任务结果、验证覆盖、五层证据和具体改进建议；针对未达标层给 1–3 项下一周可执行措施，例如为 Demo 增加独立测试、将同类错误复测后沉淀 Recipe、按验收标准拆任务。不要从无证据生成任务级分数；建议后续在原任务调用独立评测 Skill。员工可审阅本地细节，管理汇总只留去标识的计数/质量覆盖与改善主题，不含原文、任务 ID、凭证或路径。
若将来引入接收方，必须有可信 endpoint/身份认证、明确的授权范围、幂等键、schema 校验，提交后 readback receipt；目前仅 pending/local，不进行 HTTP、上传或自动提交。

## 5. 输出检查
报告独立于当前对话。明确来源覆盖、统计区间、proxy 与实际活跃差别、任务质量报告缺口、可验证改进动作；给员工自己看，不发送给管理方。错误数据应显示缺失而非零；不使用峰值作为绩效代理。
