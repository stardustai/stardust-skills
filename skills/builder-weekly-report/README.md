# Builder weekly-report

独立的本地周度赋能工具，不评价员工，不连接接收服务器。原生 Codex adapter 使用仓库 `skills/codex-model-capacity-retry/scripts/scan_and_retry_sessions.py` 的 rollout 格式；尚未在真实历史上验证，原生 Claude/Friday OpenCode 未实现。日志部分缺失不可据此断言全量并发。仅用本人授权的目录与范围。

## 规范化导出
`--normalized /absolute/authorized.json` 支持已过滤、员工确认范围的 JSON：
```json
{"scope_confirmed":true,"events":[{"source":"fixture","agent_id":"a","session_id":"s","parent_agent_id":null,"run_id":"r","state":"start","at":"2026-12-21T17:00:00Z","kind":"active"},{"source":"fixture","agent_id":"a","session_id":"s","parent_agent_id":null,"run_id":"r","state":"end","at":"2026-12-21T17:03:00Z","kind":"active"}]}
```
`kind=active` 要有实际活跃区间的证据，`turn_proxy` 是 turn wall-time，`request_proxy` 是 request elapsed，`seen` 仅证明存在。重复起止事件去重，来源命名必须稳定且一致；同一来源不得重复导出同一 Agent 使用不同 ID。缺乏跨来源 alias 不强行合并。只用工作记录。

`--reports` 接受 `{"scope_confirmed":true,"entries":[{"record":<builder-evaluation record>,"validation":<its actual validate.cjs stdout>} ]}`。必须先运行单任务 Skill 的正式 validator，再传入该记录及完整输出，禁止自造 validation；本工具不重新执行或复制单任务评测算法。其报告和验证输出未安装/不可用时省略此参数。质量汇总只使用本周结束、已验证结构的任务记录，不计未完成任务为成功。未知总任务数不称任务报告全覆盖；冲突 Task ID 排除。默认汇总不显示 ID；指定 `--local-detail` 后本人可使用原任务 ID 查阅原始证据。
 
`node --test` 不是先决条件；运行 `node skills/builder-weekly-report/tests/test_report.cjs`。本地不做任何网络提交。 
