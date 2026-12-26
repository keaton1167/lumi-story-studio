# Lumi · Instagram Story Studio

Lumi helps a shop owner turn a product photo and a brief into Story copy, a sticker and a tracked link. After posting, the owner can review clicks and try a new version without overwriting the first one.

[在线体验 · 模拟数据](https://keaton1167.github.io/lumi-story-studio/) · [产品需求文档](docs/PRD.md) · [技术架构](docs/Architecture.md) · [验收记录](docs/Acceptance.md)

在线原型无需登录或配置密钥。想体验真实模型的多轮对话和工具调用，请按第 4 节启动本地应用。

| 选择 | 如何打开 | 数据与行为 |
|---|---|---|
| 快速看产品 | 打开在线原型，或下载解压后双击 `prototype/index.html` | 首次默认回访复盘。全程使用模拟数据，进度在浏览器本地。 |
| 验证技术实现 | 进入 `app/`，按第 4 节三步启动 | 首次注册。真实 DeepSeek、多轮工具调用、流式响应、SQLite 额度、独立跳转及事件。商品与评价为样例，升级不收款，内部看板不是实绩。 |

## 1 · 体验原型 / Interactive prototype

打开[在线原型](https://keaton1167.github.io/lumi-story-studio/)，或下载并解压项目，双击 `prototype/index.html` 离线体验。首次打开默认是回访商家的复盘页；再次打开可能恢复上次进度，选择 **Demo store → Reset to original demo** 可回到起点。

**Ask Lumi about this Story → Rewrite CTA only · 1 credit → Copy new link**。模拟在 Instagram 手动挂链、发布后，再点 **I posted with this link**。复制本身不算发布。可用 **View version 1** 核对旧版内容和独立链接。

原型的回答、工具、点击、链接、支付与指标均为模拟。切换场景会替换本地演示进度。

## 2 · 首访完整体验 / First visit

原型右上角 **Demo store → First visit** → 填写店名 → **Create workspace** → 选 **Amber & Cedar** → 发送推广目标或选择示例 → **Create Story · 1 credit**。分别复制标题和正文、贴纸、短链。确认发布后查看单帖报告，展开 **Ask Lumi** 追问，选择仅改 CTA 或确认整版改写。**Campaigns** 可回看各版本和来源。只有从本次单帖报告直接改写的子版才带该报告来源。

## 3 · 内部经营看板 / Internal metrics

**Demo store → Internal metrics · Sample data**，查看首发复盘再发布、指定渠道首付及首次续费的目标、分母、待观察样本和行动规则。**Back to store** 返回原场景。两个入口的看板都是明确标注的示例，不代表实际经营业绩。

## 4 · 真实应用 / Run the connected app in three steps

1. 安装 Node.js 24（已测 24.16.0），从项目根目录在终端运行 `cd app`。应用使用内置 SQLite、HTTP 和 Fetch，启动无需 `npm install`。
2. **若尚无 `.env`**，在当前目录运行 `cp .env.example .env`（PowerShell 也可用，Windows CMD 用 `copy .env.example .env`）。登录 [DeepSeek 开放平台](https://platform.deepseek.com/)，在 API Keys 创建密钥，确认账户有可用余额；用文本编辑器将密钥填在 `.env` 的 `LLM_API_KEY=` 后，保存为原文件而非 .txt。保留 `LLM_BASE_URL=https://api.deepseek.com`、`LLM_MODEL=deepseek-flash`。密钥只放服务端，勿上传；修改后重启。未配置时仍能打开页面，AI 操作会明确报错。
3. 运行 `npm start`（Windows PowerShell 可用 `npm.cmd start`），浏览器打开 [Lumi 本机应用](http://127.0.0.1:3000/)。首次访问从注册开始，回访使用同一浏览器恢复。可在 [健康检查](http://127.0.0.1:3000/health) 查看是否已配置密钥；它不验证供应商余额或连通性。

**真实模型复现路径**：注册并选择蜡烛，输入 `Check the product notes and customer reviews. What did buyers like? I want a calm Story for quiet evenings.`，展开工具查看来源。点 **Create Story · 1 credit** 生成，复制短链，测试时模拟店主自报发布。**确认后**用本机新标签页打开复制的地址，检查 302 跳转，回报告点 **Refresh**。再问 `Read the saved Story and check its tracked clicks. What was the sticker text and how many valid clicks did it get?`，点 **Rewrite CTA only · 1 credit**。应看到标题正文不变、独立新链、余量从 5 到 3。工具和文本由模型自主选择，每次可能不同。

**归因与事件**：用新的浏览器隐私会话首次打开 [带来源的本机入口](http://127.0.0.1:3000/?utm_source=ig&utm_medium=social&utm_campaign=launch&ttclid=example)，注册后沿用同一工作区。首触写入注册和模拟付款；切换 Demo store 会另建样例身份。可运行 `npm test` 查看 E06/E07：独立测试库重开后核对八种事件及首触一致性。不会读取个人工作区。

**恢复与演示**：断流时只查原请求；确定失败才重新授权。真实应用的 **Demo store** 使用独立测试店，可切换比较、额度、零点击和故障场景；**Return to original workspace** 回原店。`Add 1 click` 和 `Next day` 只影响当前演示店。即使在演示店，正常 AI 操作也会产生真实 API 用量，产品内的免费咨询不等于供应商免费。无模拟回答兜底。

**运行边界**：本机 HTTP + `app/lumi.sqlite`，Cookie 标识样例商店。商品、评价和演示历史是样例；短链仅供该机验证，不支持公网 Instagram 跳转；无直发或 IG 核验。点击是有效次数，不代表独立访客、CTR、订单或因果。单帖报告免费；第 2 月计划开放的 Pro 对比在本机可提前演示，比较各活动最近确认版首 24 小时，未满窗标注进行中。Free 每 UTC 自然月 5 次，模拟 Pro 为 $19/月、100 次，升级承接已用；不实际收款。

## Verification

在 `app/` 下运行。普通启动与 `npm test` 均不依赖 Playwright。

- `npm test`：离线回归、并发、HTTP、SQLite 重启和干净目录启动，不调用供应商。
- `npm run live` / `npm run probe`：可选的真实 HTTP 全链路 / CLI 工具验证，使用隔离样例，产生模型费用。
- `node browser-check.js`：可选的无密钥浏览器验收；`node --env-file-if-exists=.env browser-check.js --live` 使用真实模型并产生费用。需另备 Playwright（通过 `NODE_PATH` 或本地可解析依赖）及 Edge，使用临时内存库和独立浏览器上下文。模型工具选择具有随机性。

[Architecture](docs/Architecture.md) · [API contract](docs/SPEC.md) · [Acceptance](docs/Acceptance.md)

## 在线原型与本地进度

[Pages 工作流](.github/workflows/pages.yml) 仅发布 `prototype/index.html`，不运行后端。在线原型与离线文件的进度分别保存在浏览器中，不与本地应用的 SQLite 数据互通。
