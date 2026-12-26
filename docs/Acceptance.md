# Lumi · 验收清单

2026-12-26 · Final local release check. Prototype, browser automation, provider calls and protocol simulations are recorded separately; unverified scope remains explicit.

| ID | 层级 | 操作与通过标准 | 结果 |
|---|---|---|---|
| P01 | 离线原型 | 断网双击 index.html，选蜡烛、对话生成、复制两项、确认发布、看报告、改写再发；可重置 | 通过所测路径：离线 file:、三项复制反馈、确认与重置；未测操作系统双击、IG 粘贴 |
| P02 | 离线原型 | 余额耗尽与跨活动墙文案不同，关闭后内容不丢，单帖报告仍能看 | 通过：两类墙、关墙保留、失败重试、升级承接用量、比较保留选择、单帖免费 |
| P03 | 离线原型 | 内部看板独立呈现三个月指标、分母、待观察样本和明确的示例标识 | 通过：示例标识、24/120、60+40、42/70 和 30 待观察，独立入口返回原场景 |
| P04 | 交互 | 桌面与窄屏分别检查长文案、输入法、返回、加载、零点击、错误重试及键盘操作 | 已测路径通过：长输入、Shift+Enter、Esc、模拟组合事件、恢复与窄屏；真实输入法及手机真机未测 |
| E01 | 应用 | 按 README 不超过 3 步从干净环境启动；无密钥时状态明确，无假推理 | 后端通过：临时目录无 Key 起进程，/health 200；静态资源及浏览器已测 |
| E02 | 应用 | 复制不会记发布；自报确认幂等。点击原版短链跳到正确商品，原版 1、新版 0，测试流量分开 | HTTP 通过：确认去重，302、1/0、显式测试与预览分开；Edge 三项剪贴板通过 |
| E03 | 应用 | 只剩 1 次时并发提交两个不同请求，最多交付 1 版；重放成功请求不重复扣次 | 通过：双 Worker 争最后 1 次，重放同一卡片 |
| E04 | 应用 | 超时、工具错误或断流未交付时释放预占；真实模式不回退假答案 | 通过：超时、缺 Key、无效工具、缺失终帧、客户端取消后原号恢复 |
| E05 | 应用 | 零额度后端拒绝新生成，仍能查单帖；同活动两版不触发跨活动墙，不同活动区分 Free / Pro | 后端通过：两类墙、Pro 耗尽和 UTC 跨月；两类墙及升级浏览器通过 |
| E06 | 应用 | 带 UTM 落地、注册、模拟付费，首触一致；支付重复通知不重计，交易标测试 | 通过：首触、重复交易、失败重试、模拟标记 |
| E07 | 应用 | 走完 A11 八事件，重启仍可核对字段和归属；经营查询排除测试与演示数据 | 后端通过：重开文件库核对八种事件；另以浏览器核对可见回执 |
| E08 | 指标 | 零点击复盘再发可计入；仅复制、无关新帖、未满窗不计入。续费示例 42/70，另 30 待观察 | SQL 样例通过：零点击直接子版、孙版排除与续费成熟窗；浏览器三项复制不产生发布事件 |
| E09 | 应用 | 两家店的对话、报告、短链管理、额度彼此隔离，普通咨询不扣次 | HTTP 通过：两店归属校验、咨询免扣；Edge 已测切换演示店后旧标签提交被拒绝 |
| M01 | 模拟协议 | 覆盖多轮工具返回、流式拼接、无效参数、超时与错误，不作为真模型联调证据 | 通过：离线受控响应，不调用供应商 |
| M02 | 真实供应商 | 用支持工具调用的模型验证多轮与自主调度，至少 3 个不同工具实际执行；留脱敏结果与用量 | 通过：真实 DeepSeek HTTP 联调；本次最终冒烟记录 7 次供应商请求、4 种工具 |
| R01 | 本地交付包 | 从白名单目录按 README 启动；核对同版本 ZIP、敏感文件排除与校验和 | 本地通过；线上部署不在本次本地验收范围内 |

## Historical verification notes

Earlier protocol and browser checks are summarized in the sections below as supporting evidence. The final package result is recorded separately in the final local release section; historical test counts do not define the current release status.

## Reliability and product-flow regression (2026-12-26)

**离线证据**：产品侧 P-04 与 P-04.1 验收记录及独立复跑。Edge 159 离线 file:，320–1440px 为若干视口抽测。产品侧随后更新 Logo 与箭头，目前原型 SHA-256 为 `1D2377DBB66D7014515D61A3EF4E468090C8099D18DE90F6F9F9D29D36D09149`。对这份文件重跑离线主流程：复盘预设、CTA、复制未发布、确认后新版报告、首访生成、两类墙、比较、内部指标、重置均通过，无页面异常或外部请求。剪贴板为测试替身；未重做全量设备和输入法矩阵。

**正式应用**：Windows、Node 24.16.0、Edge 159.0.4402.78 无头模式。隔离工作区和内存 SQLite，不使用日常商家数据。

- 合入首页补丁后 `npm test`：41/41 通过。受控响应覆盖旧客户端重复问句、JSON 格式、同号一次修复、拒绝后释放、重新授权、每轮计量、草稿清空、单一发版/短链/扣次、CTA 只改贴纸、跨版本要求、商品工具和落地页、咨询流与恢复一致。
- `node browser-check.js` 无 Key 通过：新建/复盘快捷问题保护草稿；浏览器拦截咨询和交付 POST，使其未到服务端，原号 404 后重载工作区，可使用 Campaigns 与 Demo，不重发、不扣次。Logo → 首页 → Studio 保留草稿及复盘，三个箭头在 1440 和 390px 视口的水平/垂直中心偏差均为 0 CSS px。旧标签保护、付费墙与升级等原流程通过。

**真实 DeepSeek browser regression**：the original failure was `INVALID_CARD` after consultation; early logs did not identify a field. The following five independent runs document the fix regression. README 用文档原句走完复制、自报、302、1/0 点击、CTA 及另一次真实断流恢复；专项用两轮相同的下班放松、不打折、引用评价问题创建，再补两轮要求后整版改写，另测复盘预设与故障后手动重试。

| 阶段 | 免费咨询 | 已提交版本 | 模型轮次 | 输入 / 其中命中 / 输出 Token | 参考人民币 |
|---|---:|---:|---:|---|---:|
| README ① | 2 | 3 | 7 | 5819 / 1280 / 356 | 0.00598860 |
| README ② | 2 | 3 | 7 | 5821 / 2176 / 352 | 0.00509652 |
| 专项，含 3 次预设 | 7 | 6 | 19 | 16290 / 6016 / 1193 | 0.01516632 |
| 限长后专项，含 1 次预设 | 5 | 4 | 13 | 10816 / 3712 / 760 | 0.01021824 |
| 限长后 README ③ | 2 | 3 | 7 | 5862 / 2176 / 328 | 0.00504152 |

- 17 次非故障首次交付全部成功：README 创建和复盘 CTA 各 3、独立中断后查原号 3、原样双轮创建 2、多限制整版 2、复盘预设 CTA 4。另两次演示故障均在模型请求前主动中止，已释放且无新版本；重新授权后真实交付 2/2。合计 19 次真实交付、18 次咨询，未出现 INVALID_CARD，未触发结构修复。实际自动修复额外请求及费用均为 0；该分支成功/失败只由受控协议验证。53 轮模型用量：输入 44608（其中命中 15360）、输出 2989，按本地快照估算 ¥0.04151120，非账单。不能由此推算整体成功率或相对旧版本的净成本差。
- 真实样例保留不打折要求；README 实际调用四类工具。一次咨询出现 72 词，增加限长后最后两组 7 条为 33–48 词，开头可见。曾出现对点击影响判断偏强、评价与推广目标混写，后续加强提示；自然语言事实与措辞仍需店主检查。最后的提示微调及 Logo/箭头合并后复跑了离线和无 Key 浏览器检查，未把上述阶段联调计为最终提交包复验。R01 的本地最终包已单独验收，见下方最终封版记录；没有把先前阶段测试冒充为本轮证据。

## 最终本地交付验收（2026-12-26）

- Final candidate: `lumi-story-studio/`, 44 allowlisted source, test, product, documentation and Pages workflow files. The original workspace and its running services were not stopped, reset or used as the test database. No `.env`, SQLite/WAL/SHM, logs, personal files, Part A, internal handoff or review materials are included.
- Clean-copy automated regression: `npm test` passed 41/41. `node browser-check.js` passed in Edge 159 with no key: registration, restored draft, both draft guards, pre-send disconnect recovery and navigation, stale-tab protection, walls, upgrade, compare, 390px viewport and arrow alignment. The browser check required the host-provided Playwright runtime; app startup itself uses no third-party package install.
- Final DeepSeek smoke in isolated in-memory SQLite: two consultations succeeded (first used `get_product_details` and `get_customer_reviews`; second recalled same-thread context), followed by first Story delivery, short-link 302 and click report, report-grounded CTA-only revision, publish confirmation, second independent short link, old/new click counts 1/0, and same-request replay without duplicate debit. Both consultations were free; exactly two deliveries were charged. Five logical app operations generated 7 provider requests and used 6,406 input tokens (2,944 cached), 314 output tokens; local reference estimate ¥0.00477688, not an invoice. Four distinct real tools executed. No real repair retry was needed in this smoke.
- P01–P04 product evidence remains attributed to the product-side locked-prototype acceptance checks; browser rechecks here are supplementary and do not claim full device, real-IME or Instagram coverage.
- R01 local package: a clean verification copy was made from the final candidate, configured only with the blank `.env.example`, and checked without a model key. Startup, `/health`, static entry and registration were verified; AI generation correctly reported missing configuration rather than returning a fallback. The ZIP is generated from the same candidate and verified by comparing its extracted file paths and SHA-256 values.
- GitHub Pages: the workflow is included and statically scoped to the `prototype/` artifact. Local HTTPS simulation under `/lumi-story-studio/` passed at 1440px and 390px; local storage survived reload, with no page errors or external requests. The self-signed local host is not a hosted GitHub Pages test. The hosted site is outside this local test.
- Not tested or not represented as live: GitHub branch/protection/visibility/reviewer permissions; public short-link reachability; Instagram publishing or attribution; payment collection; real store catalog/review accuracy; mobile devices and cross-browser/IME matrix. These remain limitations or external review steps.
