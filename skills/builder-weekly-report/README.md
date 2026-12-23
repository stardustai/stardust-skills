# Builder weekly-report

独立的本地周度赋能与授权团队工作成果汇报工具，不评价员工，不连接接收服务器。原生 Codex adapter 使用仓库 `skills/codex-model-capacity-retry/scripts/scan_and_retry_sessions.py` 的 rollout 格式；尚未在真实历史上验证，原生 Claude/Friday OpenCode 未实现。日志部分缺失不可据此断言全量并发。仅用本人授权的目录与范围。

## 规范化导出
`--normalized /absolute/authorized.json` 支持已过滤、员工确认范围的 JSON：
```json
{"scope_confirmed":true,"events":[{"source":"fixture","agent_id":"a","session_id":"s","parent_agent_id":null,"run_id":"r","state":"start","at":"2026-12-21T17:00:00Z","kind":"active"},{"source":"fixture","agent_id":"a","session_id":"s","parent_agent_id":null,"run_id":"r","state":"end","at":"2026-12-21T17:03:00Z","kind":"active"}]}
```
`kind=active` 要有实际活跃区间的证据，`turn_proxy` 是 turn wall-time，`request_proxy` 是 request elapsed，`seen` 仅证明存在。重复起止事件去重，来源命名必须稳定且一致；同一来源不得重复导出同一 Agent 使用不同 ID。缺乏跨来源 alias 不强行合并。只用工作记录。

`--reports` 接受 `{"scope_confirmed":true,"entries":[{"record":<builder-evaluation record>,"validation":<its actual validate.cjs stdout>} ]}`。必须先运行单任务 Skill 的正式 validator，再传入该记录及完整输出，禁止自造 validation；本工具不重新执行或复制单任务评测算法。其报告和验证输出未安装/不可用时省略此参数。质量汇总只使用本周结束、已验证结构的任务记录，不计未完成任务为成功。未知总任务数不称任务报告全覆盖；冲突 Task ID 排除。默认团队摘要仅使用明确授权的工作信息且不显示 ID；指定 `--local-detail` 后本人可使用原任务 ID 查阅原始证据。
 
`node --test` 不是先决条件；运行 `node skills/builder-weekly-report/tests/test_report.cjs`。本地不做任何网络提交。 

## 新增结构化遥测契约
在已授权的 `--normalized` 文件内追加 `telemetry` 数组（可与 events 同时提供）。每条包含 source、agent_id、event_id、type、带时区 at；来源名称应稳定，不要重复导出已由原生适配器处理的同一数据。原生 Codex 使用 codex_native 命名空间，若 normalized 来源重复采集它，应选择一个来源，不可混加。
- instruction：task_id、parent_agent_id=null、instruction_id、actor=human_user、intervention=initial/necessary_clarification/user_correction/other_intervention/unknown。只有真实人类操作的结构证据才能生成，agent 内部指令不算。
- usage：唯一 event_id、usage_mode=delta/cumulative、usage_stream、usage 中分别记录 input_tokens/output_tokens/reasoning_output_tokens/cached_input_tokens/cache_write_input_tokens；delta 要有 started_at，累计样本要有可靠的前一基线（首样本未知，不能把累计总额当周用量）。有验证的 task_id、instruction_id、parent_agent_id 才归因。缺失/null 不填零；上下文估算/last token usage 不能重复相加；跨边界不分摊。如果两个来源记录同一请求，只允许一个权威来源。 
- task_end：根 Agent、task_id、at；只有真实完整的指令历史可置 instruction_history_complete=true。配对成功验收报告后才能统计该任务用了几条人类指令。
- tool：call_id、phase=start/end、category、transport=native/mcp/connector/sdk/unknown、public_tool 与 public_name_confirmed=true（必须是员工明确允许团队汇报的注册名称而非原调用参数/客户名称），end 的 status=succeeded/failed/declined/unknown。同一来源+Agent+call_id 对应一次调用；无结束或不明结果手段标未知，不算成功。不要解析正文。
- 支持能力分类：web_search、deep_research、browser、computer_use、mcp、connector、skill、cosens_memory、cosens_recipe、subagent_orchestration、background_long_task、automation_schedule、file_document、spreadsheet、presentation、image_generation、video_generation、audio_generation、shell_code、data_analysis、collaboration_publish、other、unknown。transport 和 capability 是两维，不能重复相加。Skydive 名称/用途待核实，可通过员工确认的结构化 registry mapping 报告，不在原生 parser 猜测。原生仅使用 Codex 官方 [protocol.rs](https://github.com/openai/codex/blob/main/codex-rs/protocol/src/protocol.rs) 证据支持的事件；[token count issue](https://github.com/openai/codex/issues/14489) 说明不能简单添加 last_token_usage。原生 user_message.client_id 仅作观察 proxy。原生 MCP 未经授权的自定义工具名以通用名称展示；已确认可分享的具体名称使用规范化记录。CoSens 调用/返回成功与 Recipe 真正复用是不同事实，只能从已验证任务报告计后者。
 
`--reports` 的每项可附加 `sharing:{approved_team_summary:true,title:"经本人预览的任务名",summary:"授权工作成果摘要",artifact_summary:"可核验产物摘要"}`。Top3/Top5 仅从成功、验收已验证、正式分且覆盖100%的任务中选择，未评分验收任务另列。分享者需核对文字中没有秘密、私人数据或未经授权的链接。业务下一步与 AI 用法改进分开；没有证据不诊断技能弱点。
 
`--prior-report` 仅用同一时区、同一对应已观察窗口的本地授权报告；只投影数字，不转发历史原文。默认从本地历史重算上一周的对应窗口；未完整覆盖的变化只是观察差值，不能当完整总体趋势。更长趋势可按每个周一和固定 as-of 生成4–8份报告，本版不自动绘图、不发送。

### 一页周报示意（纯示意，不能当员工数据）
| 指标 | 本周 | 上周 | 变化/可比性 |
|---|---|---|---|
| Agent/会话规模、峰值/日峰中位数、活跃/proxy 时长 | 18/18，峰值4、日峰3、18h proxy | 15/15，3/2、15h proxy | 观察差 +3、+1、+1、+3h；覆盖未知，不可作总体趋势 |
| 指令杠杆（input/output/reasoning/cache 分列及 P50） | 6 条、P50 input 2000 | 8 条、P50 input 1500 | -2/+500仅示意；其余字段未知 |
| 介入/能力 | 2 次纠错，4 类，已知成功率 75% | unknown | 不可比 |
| 任务验收、五层质量覆盖与纠偏/Recipe | 3项验收、2有效评分、1次验证纠偏 | 2项验收，质量缺失 | 验收观察差 +1，不排名人员 |
| 下次 AI 用法改进 | 有重复补充约束的证据：下一次先写限制与验收结果；保留成功验证 Recipe | — | 具体改变 AI 工作方法，不给业务下一步建议 |

Top3/5：仅真实已授权成果（标题、摘要、交付物、验收、任务分/覆盖与五层亮点）；若无符合任务，直接说明无已验证可排任务。 

Actual stdout includes `team_overview_markdown`, the one-page team draft. For local regression tests, run `node skills/builder-weekly-report/tests/test_report.cjs`, `node skills/builder-weekly-report/tests/test_telemetry.cjs`, and `node skills/builder-weekly-report/tests/test_cli.cjs`. Only synthetic fixtures are used; CLI test uses temporary files and no network.
