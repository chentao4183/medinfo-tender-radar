# 招采项目归并与关系评测

项目归并把多条公告放进同一条项目时间线，但不会抹掉原始公告。归并判断可以被人工撤销，旧关系、原因和证据必须保留。

## 关系定义

- `SAME_OCCURRENCE`：同一份公告或同一次公告动作的不同转载、附件或版本。
- `SAME_PROJECT`：同一采购项目的不同阶段或后续进展，例如意向、采购、更正、结果和终止。
- `NEW_ROUND`：同一物理需求重新采购形成新的轮次，例如废标后重招；保留关联但不能把两轮事件混为一轮。
- `UNRELATED`：主体、项目编号、采购单位或事实不同，不能因为产品名称或供应商相同而合并。
- `ROUNDUP`：一条汇总材料提及多个项目，不能作为任一项目的唯一证据。

## 确定性优先级

1. 公告编号或采购项目编号一致时，优先作为同一项目候选；
2. 编号缺失时，可以使用采购单位、项目名称、产品范围、时间和预算做保守召回；
3. 不同编号、不同院区、不同轮次或结果角色冲突时，默认进入审核；
4. 只有正式中标或成交结果才能写入正式奖项，候选和拟定结果保留为待核验事实；
5. LLM 只能提出关系和置信度，不能直接覆盖已批准的项目关系。

## 评测

将合成样本放在 `.data/relation-gold.jsonl`。格式参考 [`industry/relation-gold.example.jsonl`](../industry/relation-gold.example.jsonl)：

```json
{"caseId":"tender-001","a":{"title":"某医院发布采购公告","source":"示例信源","firstParty":true,"publishedAt":"2026-10-01T09:00:00+08:00","summary":"项目编号 SYN-001"},"b":{"title":"某医院公布中标结果","source":"示例信源","firstParty":true,"publishedAt":"2026-10-20T09:00:00+08:00","summary":"项目编号 SYN-001，公布供应商"},"samplingContext":{"benchmarkSplit":"development","samplingStratum":"same-project"},"gold":{"relation":"SAME_PROJECT"}}
```

运行：

```bash
node --env-file=.env scripts/eval-relations.ts \
  --gold .data/relation-gold.jsonl \
  --split development
```

重点观察项目误合并、跨轮次误合并、结果角色误判和无法确认时是否正确进入审核。报告只使用合成样本；生产回放应在私有运营仓执行。
