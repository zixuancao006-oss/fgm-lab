# FGM LAB V5

用于 Fluent FGM 算例、CO 监测和 Testo 350 对比的中文研究工作台。

## 使用顺序

1. 进入「Fluent 文件分析」，将同一算例的 .out、Input Summary、Report Definitions TSV、.trn 或 .log 放到 A 组；另一套算例放到 B 组。
2. 核对所选 CO 字段、单位、干湿基和定义。单位不能从 Mass-Weighted Average 推断；报告名提示也需要确认。
3. 查看末段监测、PDF 焓越界与设置差异。导出 CSV/SVG 或保存工况摘要。原始行不会因为保存摘要而上传。
4. .cas.h5 可用本机提取器先生成轻量 JSON：安装 h5py 后运行 python public/fluent-case-extract.py "CASE.cas.h5"，再将生成的 .fgm-case.json 导入。提取器不读 .dat.h5 解场，不启动 Fluent，不改原文件。

## 数据边界

- ABS 和表压分别记录；从求解操作压力加出口表压得到的是该 Fluent 边界的绝对压力，不是实验室实测环境压力。
- 质量分数保留 kg/kg。没有摩尔质量/干湿基证据不自动转换成干基 ppmv。
- 迭代步不是时间。统计窗口默认是末段 20% 的行；有可用物理时间信息时另外报告梯形时间均值。
- 网格差异不等于网格无关。相同 PDF 表名不是相同内容；对照页明确标记缺失/冲突证据。
- GitHub 源码归档不含已有工况、导入存档、源码以外的 Fluent 或 Testo 文件、任何账户凭据。

## 结构和复现

- public/：静态页面、Fluent 解析、对照、出图和本机提取器。
- api/：Hatchable 的成员限定读写接口，依赖 Hatchable SDK。
- migrations/：表结构，不含研究数据。
- node tests/fluent-core.cjs：本地验证解析和数值单元测试，使用 Node 22+。直接静态预览可看解析界面；持久化需 Hatchable 环境。不要将账户数据写入种子文件。

V5 是前端和本机辅助脚本更新，没有新增迁移。
