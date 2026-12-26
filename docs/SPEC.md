# Lumi v2 · 业务规格基线

产品范围见 [PRD](PRD.md)。接口、前端行为与可靠性规则均以本规格为准；实测结果见 [验收清单](Acceptance.md)。

## 1. 帖子与活动

店主选商品，说明推广目的，按需补充信息。交付卡片含 Story 文案、CTA、独立短链和下一步操作。复制标题正文、贴纸和短链互不影响，不触发发布事件。店主在 IG 挂链发布后回到 Lumi，首次确认该版才记录发布。新建活动产生新 `campaign_id`，改写不覆盖原版，保留活动与 `parent_post_id`，分配新的 `post_id` 和 `link_id`。只有从报告发起的改写才带对应 `report_view_id`。零点击可复盘。

短链在自报前可跳转但不计数，不占用自报后去重窗口。自报起统计，排除预览与显式测试。同一短链、地址和 User-Agent 距上次有效点击不足 30 秒不重计，恰满 30 秒可再计。Lumi 获客链接另记首触 UTM，注册绑定匿名身份，付费读取同一商家快照，不让商品访客改变获客归因。

## 2. 权益与失败

| 场景 | 预期 |
|---|---|
| 普通追问、复制、查看单帖报告 | 不扣次，零额度仍可看已有结果 |
| Free / Pro 每月额度 | 5 / 100 次，Pro 为 $19/月；成功交付一版扣 1 次，改写同价 |
| 剩 1 次，两个不同请求并发 | 原子预占，最多一个请求得到新版本；余额不得为负 |
| 网络重试同一请求 | 按商家和请求号去重，重复提交不再扣次，不产生第二个帖子 |
| 超时、工具或模型异常且未交付 | 释放预占，保留输入，提示可重试；不伪造成功 |
| Free 耗尽或查看跨活动对比 | 分别说明原因、价格、权益与返回路径；仅实际展示才报曝光 |
| 同活动两版本 | 不构成跨活动对比；比较两个不同活动才检查 Pro 权益 |

## 3. 模型与服务端

多轮上下文由服务端按商家和会话隔离。已实现工具 `get_product_details`、`get_customer_reviews`、`get_campaign_performance`、`get_post_version`。模型选择调用哪些工具和顺序，不用关键词硬编码。允许查询样例数据，必须执行真实工具并将结果返回模型。服务端负责校验参数、授权、额度与发链；只展示工具状态和可公开的摘要。流式草稿不等于成功交付。真实模式报错不自动改用模拟回复。

## 4. 统计与事件

- 前端：`landing_viewed`、`report_viewed`、`paywall_viewed`。实际可见才记，预加载不算。服务端：`signup_completed`、`generation_finished`、`publish_confirmed`、`short_link_clicked`、`payment_succeeded`。通用字段 `event_id`、`occurred_at`、`platform`、`is_test`。关键属性见 [PRD 第 6 节](PRD.md)；工具、成本、额度流水不新增第九个核心事件。
- 第 1 月：首次确认发布已满 168 小时的商家为分母。首发后 168 小时内依次查看原帖报告、从该报告成功改写、确认发布改写版才入分子，按商家去重。满窗不足 100 家延长；低于 15% 暂停，15% 至不足 25% 改流程再测，目标 ≥25%。模型毛利为负不扩量。
- 第 2 月：指定 IG 和邮件首触、当月新注册且月底前首次实付的商家 ≥100 家。目标要求跨端去重、剔除退款，推荐另计。本地样例仅按商家 ID 去重，不提供跨端身份合并。跨活动对比为第 2 月权益，原型可预览，不描述为首月已上线。
- 第 3 月：仅跟踪上月上述首付商家。首账期结束满 168 小时才进分母；到期后 168 小时内第二期实收且未退款才入分子，目标 ≥60%。取消或扣款失败留在分母，未成熟单列，分母为零显示待观察。按 `provider + transaction_id` 去重，退款回冲。

## 5. 状态与判定（D 为产品规则，S 为交互状态）

| 依据 | 可验证行为 |
|---|---|
| D01–D04 / S01–S02 | 无历史从商品与目的开始，不虚构报告。回访保留活动、版本和对话。咨询、补充信息只读；明确本次交付和消耗后才能预占。 |
| D04–D06 / S03–S04 | 过程和可复制结果分开，未成功无新链。交付可从历史找回；每版独立；仅改 CTA 时标题和正文逐字保留。 |
| D05、D08 / S05–S06 | 只认店主明确确认及时间，首次确认后可看本版。报告区分加载、失败、成功零次、成功有点击；零次可提示检查贴纸和观察时长。仅实际可见的完整报告产生查看记录。 |
| D06–D07 / S07 | 保留所选父版和本次报告来源，取消返回原报告。免费追问不写帖。改写不覆盖旧版；新建清除父版与报告。 |
| D09–D10 / S08–S09 | 选择不足两个不同活动不触发对比墙；不同活动才核对 Pro，聊天同样受限。Free 耗尽与对比两种原因分开。关闭保留输入、选择、来源；模拟升级明确不扣款，恢复后不自动生成、发布或扣次。 |
| D09 / S10 | 确定未交付释放额度、保留输入；结果未知先查原请求，禁止乐观退款或另发。已提交重取原版；同号异参拒绝。报告失败只重载报告。 |
| D11 / S11 | 演示重置只影响演示数据。内部指标独立；不把模拟时间、支付、模型或点击当成正式实绩。 |

### D07 归属矩阵（E02、E08）

| 入口 | 活动 / 父版 | 报告 | 计次 / M1 |
|---|---|---|---|
| 新建，含看报告后另建 | 新活动 / 无 | 无 | 成功 1；不算复盘子版 |
| 发布前、历史直接改写 | 原活动 / 实际所选版 | 无 | 成功 1；不算复盘子版 |
| 从报告改写 | 原活动 / 该报告对应版 | 本次实际可见的单帖报告 | 成功 1；仅首发报告直接产生的版本在窗内依序确认才计入 |
| 提问、复制、失败或拦截 | 无新版本 | 不制造关联 | 0；不计入 |

报告内请求若关联不匹配或找不到本次查看，不伪造归因，不静默降级为普通改写。M1 使用商家的首次确认版，不按版本序号推断首发。查看、生成、确认必须对应同一商家、报告、父版和实际交付子版。

## 6. Confirmed product rules

- D02：Landing 可见与注册分离。明确创建、提供店名后才开空工作区。回访先恢复未完成任务或待发布版，否则最近确认版报告，最后是选品。恢复不代替可见回执。
- D04–D07：仅明确授权 1 次才交付整版或只改 CTA；新活动仅成功时创建。A 报告 → B，B 未发布直接改 C，仅发布 C 不计 M1。报告内追问保留来源；切换或退出须清除，不追补。
- D09：UTC 自然月，升级当月已用及预占承接；月额度与订阅账期独立。最后一次先交付，下次尝试才拦截；在途预占不是用完，Pro 用尽只提示下次重置。模拟升级不触发生成。
- D08、D10：主动选择两个不同且已有确认版的活动，服务端按各自最近确认时间选版，非最大版号。只比较确认起首 24 小时有效点击，逐版返回起止、观察时长和满窗状态；不排名、汇总或断言提升。单帖免费。对话同权。第 2 月 Pro 权益在本地试点演示中提前展示，不代表已对外开放。
- D11：内部指标查询独立于店主 API，排除测试；无成熟分母返回 null。M2、M3 渠道筛选与时间范围由内部查询提供，不能由商家请求改变。

## 7. API and state contract

### 7.1 传输与身份

本机同源，JSON POST，最大 32 KiB；只在 `POST /api/run` 可另带 `Accept: text/event-stream`。时间为 UTC 毫秒。标识符用 1–96 位字母、数字、`_`、`-`，客户端新号用 UUID。Cookie `lumi` 为 HttpOnly；不从请求体接受商家、套餐、余额或统计结果。正式页面应在初始化后带 `X-Lumi-Context: <context_id>`，防止另一标签页切换演示店后误操作；不匹配返回 409 `CONTEXT_CHANGED`，拒绝旧上下文写入，提示刷新后重新取会话。此标识不是登录凭证。

| 请求 | 输入 → 输出与约束 |
|---|---|
| `GET /health` | `{ok,modelConfigured}` 仅表示是否配置，不代表模型可用。 |
| `GET /api/session` | 首访带当前地址 UTM / ttclid → `{signed_in,model_configured,local_demo,context_id,demo}`。不会发注册或曝光事件。浏览器 HTML 导航 `/` 返回正式页面，显式 JSON 请求保留会话兼容。 |
| `POST /api/signup` | `{name}` 去首尾空白后非空，原始长度 ≤80。返回完整工作区；已有店返回原店，不重复注册。 |
| `GET /api/workspace` | `{merchant_id,name,is_test,context_id,demo,quota,products,campaigns,posts,recent,resume}`。商品 `id,name,price_usd,notes,asset_ref,product_path`，图片由锁定素材映射。活动 `id,product,goal,created,latest_confirmed_id`；只有末项非空才可选入比较。`recent` 最多 30 项，不用其数组长度推算余额。 |
| `GET /api/thread?id=…` | 按提交顺序返回本店此任务的公开轮次数组，含 `request_id,thread,mode,status,input,tools` 和对应的 `answer/card/error`；没有原始模型帧、内部推理或授权标志。 |
| `POST /api/context/close` | `{thread?,report_view_id?}` 至少一项。换商品、新建、换版或明确退出改写时关闭旧上下文，下一任务用新 thread。已使用报告时应同时传两项；未提问也可单独关闭报告。重复关闭幂等，历史仍可读，旧来源不能再次生成。折叠、关墙、升级不调用。 |

`quota={plan,period,reset_at,limit,used,sample_used,reserved,left}`，`period` 为 UTC `YYYY-MM`；`used` 已含示例期初用量 `sample_used`，不可二次扣减。`resume.kind`：`task` 按 `request_id` 查询并以 `thread` 补历史（含最近尚未交付的咨询）；`unpublished` 打开 `post_id`；`report` 加载对应单帖；`choose_product` 选品。切场景后重新取会话，不复用旧缓存。

### 7.2 咨询、交付和恢复

`POST /api/run`：`{request_id,thread,mode,entry,scope,product_id,message,parent_id?,report_view_id?,compare_ids?,confirm_credit?}`。`message` 非空、原始长度 ≤2000。`mode=chat` 仅咨询；`deliver` 必须在点击带价按钮后传 `confirm_credit:true`。`entry=new`（默认）不带父版和查看；`direct` 必须带 `parent_id`、不带查看；`report` 两者都带。`scope=story`（默认）或改写专用 `cta`。聊天可用 `compare_ids` 传额外**帖子** ID，与父版共同检查权限；活动列表比较使用下一节 `campaign_ids`。同 thread 不能跨商品或跨已绑定活动。新建只在成功时建活动。

流式客户端先检查 HTTP 状态和 Content-Type。开始前拒绝可返回 JSON；流中每帧为 `event:` + 一行 `data:` JSON，空行分隔。顺序：

1. `run.started {request_id,mode,quota}` 表示新任务已接收，交付已预占。重复请求、余额拦截可能直接返回结果。
2. 按真实执行出现 0 至多次 `tool.started / tool.completed / tool.failed {name,summary?}`，成功摘要含 `source`。咨询 `assistant.delta {text}`；交付 `draft.progress {characters}`、`draft.field {field,text}`。仅 CTA 不预览其他字段。草稿不提供复制短链或发布。
3. 已提交时可见 `card.ready`；以 `run.result` 统一刷新一次，不重复插卡。普通 JSON 模式和 `GET /api/run?id=<request_id>` 返回相同结果结构。`run.unknown`、断流、缺少完整结果或响应不可解析，按原号查询；不得直接新建请求。

`run.result` 含公开轮次字段、当前 `quota` 和 `next`。`input` 保持 API 字段名但永不回放授权。同号同参返回原状态，同号异参 `REQUEST_CONFLICT`。**HTTP 200 不等于成功**：

| status / next | 客户端处理 |
|---|---|
| `running / poll` | 禁止重复提交，继续按原号查询。 |
| `succeeded / continue` 或 `show_card` | 使用 `answer` 或正式 `card`；成功交付结束本次改写来源。 |
| `failed`、`expired` / `retry_chat`、`await_authorization` | 保留要求；失败示例 `NO_KEY`、`MODEL_TIMEOUT`、`MODEL_NETWORK_ERROR`、`MODEL_HTTP_…`、`INVALID_CARD`、`BAD_TOOL_ARGS`、`INTERRUPTED`、`EXPIRED`。不扣次，修复后新请求号，交付须再明确授权。 |
| `blocked / show_wall` | Free 耗尽，带 `wall`；同一请求重查复用 token。升级或重置后仍是原拦截结果，按 `await_authorization` 重选。 |
| `blocked / wait_for_reset` | Pro 耗尽，只提示 `reset_at`。 |
| `refresh_workspace` | 在途占满 `QUOTA_RESERVED` 或上下文已退出等；重读权益或任务，不推销、不自动提交。 |

401 `SESSION_REQUIRED/SIGNUP_REQUIRED` 回会话入口；400 `INVALID_INPUT/BAD_ENTRY` 校正输入；409 `CONFIRM_CREDIT/THREAD_BUSY/REPORT_BUSY/NEW_THREAD_REQUIRED` 按原因处理，`BAD_ORIGIN` 要求重新开报告；404 `RUN_NOT_FOUND` 先核对会话和请求号，不能当作已退款。未收到可信终态时不展示扣次结论。

### 7.3 卡片、报告、可见回执和升级

- 卡片：`id,campaign,campaign_name,product,product_name,asset_ref,product_path,parent,report,version,headline,body,cta,link,short_path,created,confirmed,confirmedAt,sample_history`。用 `new URL(short_path, location.origin).href` 形成可复制地址；`GET /r/:link` 302 到样例商品，`?test=1` 标记测试。三种复制无发布 API 调用。`POST /api/publish {post_id,confirmed:true}` 返回更新卡片，重复保留首次时间；成功再加载本版报告。
- `POST /api/report` 二选一：`{post_ids:[…]}`（1–20，单帖/同活动多版）或 `{campaign_ids:[a,b]}`（两个不同且已发布的活动）。返回 `report_type=single|versions|comparison`、`as_of,campaign_ids,view_token,rows`。行含 `post_id,campaign_id,version,confirmed_at,start,end,observed_ms,full_window,valid_clicks,short_path,is_test,sample_history`。仅跨活动按各自首 24h，`full_window:false` 标未满；非比较为 null。未发布 `NOT_PUBLISHED/NO_PUBLISHED_VERSION`，不足两项 `SELECT_TWO_CAMPAIGNS`；读取失败只允许重载，不补零。
- 仅 Free 有两类墙。主动请求合法跨活动比较时 HTTP 403 `PRO_REQUIRED` 附 `wall`；额度拦截见上节。`wall={reason:quota|cross_campaign,quota_left,view_token}`。关墙保留输入、选择及查看 ID，不发生成或关闭上下文。
- `POST /api/visible {visible:true,name,view_token?}`。仅首次实际可见的 `landing_viewed` 不用 token；`report_viewed/paywall_viewed` 使用本次服务端 token。返回 `recorded`，重复 false。仅可见**单帖**返回的 `report_view_id` 可用于报告内创作。折叠或升级不重新取报告制造新查看。
- `POST /api/demo-payment {simulate:true,transaction_id,wall_token?}`。模拟交易重试沿用同号，墙发起时传其 `view_token`。成功 `simulated:true,charged:false,quota,next`。`next.action=load_comparison` 立即用返回 `campaign_ids` 请求报告；`await_authorization` 取原 `request_id` 还原草稿；无墙 `refresh_workspace`。失败不代付、不清空任务。

### 7.4 独立评审入口

`POST /api/demo`：`{action:'open',scene:'first_visit'|'returning'|'zero'|'unpublished'|'exhausted'}` 切到独立样例，`reset` 重建当前场景，`exit` 返回原店。响应 `{demo,signed_in}`。`{action:'fault',fault:'delivery'|'report'|'payment'|null}` 仅在已建店的独立场景设置或清除一次故障。分别返回 `DEMO_DELIVERY_FAILURE`（已释放）、503 `DEMO_REPORT_FAILURE`、503 `DEMO_PAYMENT_FAILURE`，绝不生成模拟模型答案。在途切场景返回 `TASK_BUSY`。`GET /api/demo/metrics` 只返回明确标注的示例，非 Demo 拒绝。真实经营查询不挂商家路由。

## 8. Frontend integration

- 工作区商品增加 `category,goal,reviews`；工作区卡片含 `scope=story|cta`、已确认版 `valid_clicks`。长目标用首版标题作界面活动名；原目标不覆盖。新任务选品、改写范围选择与普通聊天均不预占。未发送编辑阻止交付；整版改写弹层二次确认，CTA 带价按钮直接授权。确认前没有生成权限。进行中锁提交，断流查同号，只有明确失败才允许重新授权。
- 报告刷新传 `resume_view_id`，仅匹配同一店铺、同一已查看单帖、未退出且未用于成功交付的 token 才恢复。普通重开单帖重新测量可见性。旧版预览、复制和返回不改变当前版本与自报状态。比较说明首 24 小时与单帖累计的区别。
- `POST /api/demo` 另支持场景 `empty,review,pro,last,pro_limit,failure,interrupted,read_error`；`action=click` 带 `post_id` 只给演示店已确认版加一例，`next_day` 仅本演示店业务时间前移 24 小时，跨 UTC 月的额度单独重算。例外仅指示例时间与审阅故障；无模拟模型输出。
- `GET /api/demo/metrics?sample=1` 可从任意已初始化会话的独立 Demo 菜单打开，只返回带 `is_sample` 的示例，返回原页面时不切工作区；裸路径仍限独立演示店。模拟付款 `fail:true` 只演示失败，已成功同号重放以既有收据为准。失败重试沿用同一交易号。

## 9. Reliability and navigation behavior

- D04 / D07：咨询 `message` 为商家问题，交付 `message` 为本次创建或改写意图，不回填末轮问句。兼容旧客户端同文请求。整版只收 `headline,body,cta`，仅 CTA 只收 `cta`；均为非空字符串，每项最多 1000 字符，不含链接。仅 CTA 禁止复用原贴纸，标题正文取父版。
- S10：完整但无效的交付最多在原授权内修复一次；`draft.reset {}` 清空已有预览字段，后续以新草稿为准。最终失败释放并要求重新授权。结果未知仍先查原号；仅明确 `404 RUN_NOT_FOUND` 提供 `Reload workspace`，读取服务端状态并恢复可用导航，不自动提交或推定退款。
- 新建与复盘页输入非空时，快捷问题不得覆盖或发送草稿。咨询默认显示易读工具名，展开可见函数名及摘要。登录后 Logo 回选品首页，Studio 可返回上一编辑或报告上下文；仅返回首页不关线程、不创建交付。内部看板保留原返回入口。
