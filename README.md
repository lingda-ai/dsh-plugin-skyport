> **本仓已合仓至 [lingda-ai/skyport-kit](https://github.com/lingda-ai/skyport-kit)**（2026-11-30）。
> 后续开发与发版在合仓进行；本仓保留历史与已发布版本，不再更新。
> **收录声明 / Listing statement**：本项目授权 [DSH Plugin](https://dsh-plugin.org/) 收录本仓库，并在该站展示插件信息。
> This project authorizes DSH Plugin (https://dsh-plugin.org/) to list this repository and display its plugin information.
> 分类 / Category：UI 与体验（`interface`）

# 空港 Skyport · 套件驾驶舱

> **空港套件 · Skyport Agent Ops**
> 本包是套件里的「空港 Skyport」（总览）。套件给 Agent 工位一套治理组件：账本（成本）· 航油（预算）· 黑匣子（回放）· 塔台（值守）· 链路（审计归集）· 机库（回滚）· 空港（总览）；七件共用同一份价格表、同一套审计口径。
> 单机五件一次装齐（空港/账本/航油/黑匣子/机库）：`dsh plugin --profile web add @lingda-ai/dsh-plugin-skyport-kit`；塔台与链路单独装。
> **能力边界**：只读消费其他包的服务，自身不采集数据。
>
> 同套件：[账本](https://github.com/lingda-ai/dsh-plugin-ledger) · [航油](https://github.com/lingda-ai/dsh-plugin-quota) · [黑匣子](https://github.com/lingda-ai/dsh-plugin-replay) · [塔台](https://github.com/lingda-ai/dsh-plugin-tower) · [链路](https://github.com/lingda-ai/dsh-plugin-hublink) · [机库](https://github.com/lingda-ai/dsh-plugin-vault) · [空港](https://github.com/lingda-ai/dsh-plugin-skyport)
>
> *Suite: cost, budget, replay, watch, audit relay, rollback and one overview pane — one price table, one audit trail. Works standalone on one machine; cross-machine aggregation and central policy require the Hub console (via `hublink`).*


> 安装包：`@lingda-ai/dsh-plugin-skyport`
> 发版归属：本仓是 npm 上 `@lingda-ai/dsh-plugin-skyport` 的归属仓库；日常开发与发版在合仓 [lingda-ai/skyport-kit](https://github.com/lingda-ai/skyport-kit/tree/main/packages/skyport) 进行，发版时自动同步到本仓。Issue 与 PR 请提到合仓。
> 国内镜像：[Gitee](https://gitee.com/linzhengtong/dsh-plugin-skyport)（访问更快，内容与主干同源）


> 套件的驾驶舱：一屏回答"今天花得对吗、预算还剩多少、改坏了能不能退回"。

`@lingda-ai/dsh-plugin-skyport` 自己**不采集任何数据**。它只读另外三个插件暴露出来的只读服务：

| 岗位 | 服务名 | 它提供什么 |
| --- | --- | --- |
| 黑匣子 · Recorder | `replay` | `list()`（= listSessions）、`summarize(sid)`：会话、金额、节省、步骤 |
| 航油 · Fuel | `quota` | `snapshot()`：周期预算、已用、预测、到线动作 |
| 机库 · Hangar | `vault` | `list()`：备份列表与最近一份 |

任何一个没装，总览照样打开，对应卡片显示「未安装」。理由很实际：多数人会先装一件，而不是三件一起装；一个"必须全家桶才能启动"的面板，在第一次使用就会被卸载。

## 在 DSH Desktop 里长什么样

![空港 · 今日总览](https://cdn.jsdelivr.net/gh/lingda-ai/dsh-plugin-skyport@main/docs/assets/panel.png)

> 真实渲染：今日 5 个会话 / ¥0.0124 / 预算用掉 0.2%，三个站点 online。实测环境：DeepSeek Harness 0.2.3-alpha.3 的 web profile + 本插件 0.1.x，安装步骤、验证结论与踩坑记录见 [dsh-desktop/docs/verified-install.md](https://github.com/lingda-ai/dsh-desktop/blob/main/docs/verified-install.md)。

和它常一起装的是：[账本](https://github.com/lingda-ai/dsh-plugin-ledger)、[航油](https://github.com/lingda-ai/dsh-plugin-quota)、[机库](https://github.com/lingda-ai/dsh-plugin-vault)。想一次装齐就直接用元包 [空港套件](https://github.com/lingda-ai/dsh-plugin-skyport-kit)。

## 为什么总览不自己算钱

这是本插件唯一的设计红线：**金额只信航油，会话只信黑匣子，备份只信机库**。

如果总览自己再算一遍，就一定会出现"总览说 12.47、航油说 12.46"这种差一分钱的情况。用户无法判断哪个是对的，然后两个数都不再被信。跨模块汇总最容易犯的错，是把"聚合"做成了"第二次计算"。

总览真正新增的价值只有两类：

1. **判空**：某块数据没有时，明确说"未安装 / 未设置 / 未知"，而不是显示 `0` 或 `¥0.0000`。
2. **跨模块判断**：单个插件看不到的组合，比如"预算已越线，但机库里没有任何可退回的备份"。

第二条才是它存在的理由。为此它维护一份提醒列表，每条都必须能指向一个用户立刻能做的动作——不能指向动作的提醒，就是噪音，一律不出。

## 面板上有什么

- **一句结论**：`今天 3 个会话花了 ¥0.0126，本周期额度用了 62%（剩 ¥7.53），机库有 2 份备份。`
- **四张卡**：今天花费（含缓存已省）、本周期预算（含剩余与调用次数）、今日会话数、机库备份数。
- **预算进度条**：80% 变黄、100% 变红，与航油面板同一套阈值。
- **提醒列表**：高 / 中 / 信息三档，每条带动作标签（查看航油、备份一次、查看机库…）。
- **三个岗位入口**：显示各是否在线；明细请切到对应 tab。

## 给 Agent 的工具

`skyport_summary`：Agent 可以问"今天怎么样"，拿到同一份数据（`detail: true` 时附逐模块明细）。

同一份数据、同一套口径，是因为"面板说的和 Agent 说的不一致"比"两边都看不到"更糟。

## HTTP

```
GET /dsh-skyport/api?summary=1
```

只读；`POST` 一律 405。返回 `{ ok, generatedAt, headline, modules:{recorder,fuel,hangar}, tips[] }`。

## 套件授权（0.2.0 起）

空港会读本机的套件授权文件，并在面板标题下显示「档位 · 到期日」；未授权时明确写「按单包模式运行」，不把免费版说成已授权。

- 授权文件默认在 `~/.dsh/ops/suite/license.json`，也可用 `LINGDA_SUITE_LICENSE` 指定。
- 签名算法 Ed25519，公钥内置在 `assets/license-public.pem`；私钥只在签发方手里，不进包、不进仓库。
- 绑定维度是本机安装号（`~/.dsh/ops/suite/install-id`，首次运行生成），不采集主机名、用户名。
- 过期、换机、文件被改一个字符，都会落到 `expired / unbound / invalid`，并在提醒区给出一条可执行的续期提示。
- Agent 可调用 `skyport_license` 查同一份状态；HTTP `GET /dsh-skyport/api?license=1` 只返回档位/席位/到期/安装号，不下发客户名与本机路径。

授权只影响套件权益的说明与续期提示，不改变单包本身的行为：没有授权时，黑匣子、航油、机库、账本照常可用。

## 权限与兼容

- 需要 Node ≥ 22.6，零运行时依赖，不发任何外部网络请求。
- 不读任何文件、不写任何文件：所有数据来自同进程内其它插件的服务对象。
- 对被消费的插件不做版本假设：字段缺失时显示"—"，不抛错。
- 三个服务都是可选依赖：没有它们时插件仍能加载、面板仍能打开。

## 安装

```bash
# 装完重启宿主即生效，不用手改 bundles（cordis.patch.yml 会自动组合）
dsh plugin --profile web add @lingda-ai/dsh-plugin-skyport
```

插件入口导出 `apply(ctx)`；装好之后在 DSH 的插件中心就能看到它的面板，卸载不影响宿主里其它插件。

> 前提：profile 里已有宿主壳（`@deepseek-ai/dsh-base` + `dsh-acp-app` 或 `dsh-web-app`）。

想看到完整数据，再装：

```bash
dsh plugin --profile web add @lingda-ai/dsh-plugin-replay @lingda-ai/dsh-plugin-quota @lingda-ai/dsh-plugin-vault
```

## 测试

```bash
npm test        # 16 项：聚合口径、缺失降级、提醒规则、HTTP 只读、客户端契约
npm run check   # 收录前自检
npm run verify  # 真机：在 acp profile 里确认工具注册与面板契约
```

其中三组断言对应三次真实故障的经验：

- **服务抛错不得 500**：三个服务全抛异常时，面板仍要能开，且结论读得懂。
- **损坏的备份不能当"最近一份"**：`latest` 必须指向一个真能用的退回点。
- **未知金额不摊进合计**：只计 `unknown` 计数，不让估算值污染总额。

## 装不上？进群

- 微信搜一搜公众号 **「林正深研」**（ID `linzhengview`），关注后回复 **「群」** 拿入群方式（公众号码是静态码，不会过期）
- 用法问题请开 [Discussions](https://github.com/lingda-ai/dsh-desktop/discussions)，答案能被搜到，不用在群里反复问

## 许可

Apache-2.0 © LingDaAi
