---
name: umami-analytics
description: >-
  Fetches and analyzes Umami website traffic (pageviews, visitors, referrers,
  devices, events). Use when the user asks about website analytics, traffic,
  conversion, bounce rate, top pages, Umami data, or 网站流量分析.
---

# Umami 网站流量分析

通过 [`scripts/umami-cli.mjs`](scripts/umami-cli.mjs) 从自托管 Umami 拉取真实数据，再输出结构化中文分析报告。**禁止编造任何数字。**

## 前置条件

1. 项目根目录存在 `.env`（从 [`.env.example`](.env.example) 复制）
2. 已执行 `npm install`
3. 必要变量：`UMAMI_API_CLIENT_ENDPOINT`、`UMAMI_USERNAME`、`UMAMI_PASSWORD`

缺失配置时，引导用户复制 `.env.example` 并填写，**不要**要求用户在聊天中粘贴密码。

## CLI 用法

所有命令在项目根目录执行，输出 JSON 到 stdout：

```bash
node scripts/umami-cli.mjs websites
node scripts/umami-cli.mjs stats --period 7d --website <id>
node scripts/umami-cli.mjs pageviews --period 30d --unit day
node scripts/umami-cli.mjs metrics --type path --limit 10
node scripts/umami-cli.mjs metrics --type referrer --expanded
node scripts/umami-cli.mjs active
node scripts/umami-cli.mjs events --period 7d
node scripts/umami-cli.mjs daterange
```

常用参数：

| 参数 | 说明 |
|---|---|
| `--website <id>` | 网站 UUID，或使用 `UMAMI_WEBSITE_ID` |
| `--period 24h\|7d\|30d\|90d` | 相对时间范围，默认 `7d` |
| `--start` / `--end` | 绝对日期，如 `2025-01-01` |
| `--timezone` | 时区，默认 `Asia/Shanghai` |
| `--type` | metrics 类型，见 [reference.md](reference.md) |
| `--expanded` | 返回 visits/bounces 等扩展指标 |

## 分析工作流

按顺序执行：

```
- [ ] 1. 确认 .env 存在
- [ ] 2. 确定 websiteId（无则运行 websites）
- [ ] 3. 确定时间范围（映射用户口语到 --period 或 --start/--end）
- [ ] 4. 按问题拉取数据（见 examples.md）
- [ ] 5. 解析 JSON，计算衍生指标（跳出率、环比等）
- [ ] 6. 按报告模板输出中文分析
```

### 时间范围映射

| 用户说法 | CLI 参数 |
|---|---|
| 今天 / 最近 24 小时 | `--period 24h` |
| 最近一周 / 7 天 | `--period 7d` |
| 最近一个月 | `--period 30d` |
| 最近三个月 | `--period 90d` |
| 指定日期 | `--start YYYY-MM-DD --end YYYY-MM-DD` |

对比分析：先拉当前周期，再拉等长上一周期（调整 `--start`/`--end`），或读取 stats 中的 `prev` 字段。

### 问题 → 数据（速查）

| 分析问题 | 运行命令 |
|---|---|
| 整体表现 | `stats` + `pageviews` |
| 哪些页面最热 | `metrics --type path` |
| 流量从哪来 | `metrics --type referrer` 或 `channel` |
| 用户在哪 | `metrics --type country` |
| 用什么设备/浏览器 | `metrics --type device` / `browser` / `os` |
| 现在有多少人在线 | `active` |
| 按钮/转化事件 | `events` |
| 数据最早从哪天开始 | `daterange` |

完整映射见 [examples.md](examples.md)。

## 指标解读

### stats 字段

Umami stats 返回 `{ value, prev }` 结构：

| 字段 | 含义 |
|---|---|
| `pageviews` | 页面浏览量 |
| `visitors` | 独立访客（UV） |
| `visits` | 访问次数（会话） |
| `bounces` | 只浏览一页就离开的访问数 |
| `totaltime` | 总停留时间（秒） |

衍生指标（自行计算，标注公式）：

- **跳出率** = `bounces.value / visits.value`
- **人均停留** = `totaltime.value / visits.value`（秒）
- **环比变化** = `(value - prev) / prev`（prev 为 0 时说明无法计算）

### metrics 字段

- 标准：`{ x: 名称, y: 访客数 }`
- 扩展（`--expanded`）：含 `pageviews`、`visitors`、`visits`、`bounces`、`totaltime`

### pageviews 字段

- `pageviews[]`：按时间桶的 PV
- `sessions[]`：按时间桶的会话数

## 报告模板

用中文输出，结构如下：

```markdown
# [站点名] 流量分析（[时间范围]）

## 概览
- 页面浏览量：X（环比 ±Y%）
- 独立访客：X
- 访问次数：X
- 跳出率：X%
- 人均停留：X 分 X 秒

## 趋势
- [峰值/低谷日期及数值]
- [与上一周期对比，引用 stats.prev 或两次查询结果]

## 关键发现
- Top 页面：…
- Top 来源：…
- 地域/设备分布：…

## 建议
1. …
2. …
```

## 分析原则

1. **所有数字必须来自 CLI 输出**，不得估算或虚构
2. 区分 **事实**（数据）与 **推断**（原因猜测，需标注「可能」）
3. 样本较小时（如周期 UV < 50）注明「样本较小，结论仅供参考」
4. **绝不**在回复中输出 `.env` 密钥或完整 token
5. API 报错时说明原因（认证失败、websiteId 无效、endpoint 不可达），不要假装有数据
6. 用户未指定站点且有多站点时，列出 `websites` 结果并请用户选择，或分析全部站点（分别拉数据）

## 延伸阅读

- API 参数与 metric type：[reference.md](reference.md)
- 典型问题示例：[examples.md](examples.md)
