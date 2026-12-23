# Builder Evaluation

员工本人可见的任务级五层自我教练与改进工具；不与绩效、人员评价或排名挂钩。每层有可执行的改进建议，不新增员工手工填表。权重 15/20/15/25/25；Evidence 及 outcome 独立于 quality score；缺失证据有 coverage，真实任务的本地记录保留 pending，未接入服务端。

Node 18+，无第三方依赖：

```sh
node skills/builder-evaluation/scripts/validate.cjs path/to/private-task.json
node skills/builder-evaluation/tests/test_validate.cjs
```

[机器可读 Schema](references/task-evaluation.schema.json)；[合成示例](evals/records.json)。仅接受 pending receipt。后续 Gateway/Runtime 自动终结调用、可信身份/观测、服务端成本结算、去重和回执属于独立集成，不在此 PR。

## 验证说明
控制组（无本 Skill）对三个合成案例给出了审慎的状态判断，但没有统一五层、标识、证据覆盖率和 receipt，无法生成可比较的标准任务记录。[实际控制组返回](evals/baseline.json)。13 个原始 fixtures 在隔离 JavaScript runtime 及实际 Node CLI 通过；增加第14、15个缺改进建议及未经重测的进化拒绝用例。全仓其他测试不在此 PR 测试范围，需独立回归。validator 校验结构、交叉字段与证据索引，不验证外部引用真伪；只有实际任务执行者能检查实际证据。未使用真实员工数据。第二轮 Agent 压力测试理解了缺失验收、N/A、临时例外和待提交状态，但缺少引用、过高评分及 schema 字段不匹配；已强化正文，校验器拒绝这些格式，随后完整 Skill 与 Schema 三例复测全部通过该 head 的 validator，均保留 provisional 和 pending（缺 runtime 身份/时间）。发现 case C 将未重测的纠偏评为低分 verified，已进一步禁止这种情况；新增 improvement 字段后执行本版全量 fixture。
