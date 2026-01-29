# 支付宝电脑网站支付后端实施计划 (Node.js + Express + SQLite)

## TL;DR
> **Quick Summary**: 在同仓库 `/server` 新增 Node.js + Express + SQLite 后端，接入支付宝电脑网站支付（沙箱），实现订单创建、支付准备、异步通知验签、状态查询和令牌验证跳转；提供单元/集成测试与沙箱自测脚本。
>
> **Deliverables**:
> - `/server` 后端代码（Express + SQLite，TypeScript）
> - 支付宝支付端到端沙箱流程（alipay.trade.page.pay + 异步通知）
> - 订单/令牌持久化与超时清理
> - 对接现有前端 API 契约（/api/orders 等）
> - 自动化测试（Vitest + Supertest）与可复现验证步骤
>
> **Estimated Effort**: Medium
> **Parallel Execution**: YES - 3 waves
> **Critical Path**: 环境搭建 → 支付宝签名/验签 → 通知回调幂等更新 → 前端联调/测试

---

## Context

### Original Request
根据《支付宝电脑网站支付技术集成手册》为现有 React B 页面实现支付宝电脑网站支付后端，对接前端已定义的 API，完成沙箱端到端流程。

### Interview Summary
**已确认决策**
- 后端技术栈: Node.js + Express（TypeScript）
- 数据库: SQLite（/server 下本地文件）
- 支付范围: 仅支付宝（不含微信，本次不做）
- 部署范围: 仅开发/沙箱环境
- 权限方案: 令牌方案（生成唯一访问令牌，供 A 页面校验）
- 项目结构: Monorepo，同仓库新建 `/server`
- 测试策略: 包含单元/集成测试（Vitest + Supertest）
- 超时处理: 定时任务清理超时订单

### Research Findings
- 前端已实现完整 UI、轮询、状态机、Mock；调用的后端接口已固定：`/api/orders`, `/api/payment/prepare`, `/api/payment/status/:id`, `/api/payment/verify/:id`, `notify_url`（后端自处理）。
- 手册强调：异步通知是唯一可信源；必须验签、校验金额、幂等更新；生产需 HTTPS，沙箱可先行。
- 当前仓库**不存在后端目录**（无 `/server`、无支付端点/DB/测试）；计划将从零创建后端与配置。
- 前端仍显示微信入口，默认允许 `method: "wechat"`；计划中将禁用或标注不支持。

### Self-Review & Defaults
- Metis 不可用，已自行审查。无未决问题；全部需求已明确。
- 默认选择 Vitest + Supertest 作为测试栈；若需更换可调整。

---

## Work Objectives

### Core Objective
落地支付宝电脑网站支付后端（沙箱），与现有前端对接，确保订单创建、支付发起、异步通知验签、状态查询与令牌验证闭环可自动化验证。

### Concrete Deliverables
- `/server` 目录内的可运行 Express 服务（TypeScript）
- SQLite 数据库文件与迁移/初始化脚本
- RSA2 签名/验签工具，读取本地密钥文件
- 支付端点：订单创建、支付准备、状态查询、验证、异步通知
- 访问令牌生成与 A 页面跳转 URL 生成
- 定时任务清理超时订单
- 单元/集成测试 + 沙箱验证脚本

### Definition of Done
- `npm test`（服务器端）全部通过
- 本地起服务后，使用沙箱参数可完成：下单 → 支付链接/二维码生成 → 沙箱收银台支付 → 异步通知驱动状态变更 → 前端轮询看到 paid → verify 返回跳转 URL
- 异步通知多次重放保持幂等且仅一次开通权限

### Must Have
- 严格 RSA2 签名/验签；校验 app_id、金额、订单号
- 异步通知幂等处理；重复通知不重复开通
- 订单超时处理（定时清理 + 查询惰性标记）
- 令牌方案：生成并存储访问令牌，验证接口返回跳转 URL
- 沙箱配置示例与运行说明

### Must NOT Have (Guardrails)
- 不在前端暴露任何私钥/公钥内容
- 不以同步跳转结果作为业务依据
- 不跳过金额校验、app_id 校验、签名校验
- 不省略幂等检查

---

## Verification Strategy (MANDATORY)

### Test Decision
- **Infrastructure exists**: Not yet（将建立）
- **User wants tests**: YES (单元/集成测试)
- **Framework**: Vitest + Supertest + ts-node

### Automated Verification (agent-executable)
- Backend tests: `cd server && npm test`
- API checks (dev server running):
  - `curl -s -X POST http://localhost:8787/api/orders -H "Content-Type: application/json" -d '{"email":"test@example.com"}' | jq '.order_id'`
  - `curl -s http://localhost:8787/api/payment/status/{orderId}` → status pending/paid/expired
  - Notify simulation: `curl -s -X POST http://localhost:8787/api/pay/notify -H "Content-Type: application/x-www-form-urlencoded" --data 'out_trade_no=...&total_amount=9.90&trade_status=TRADE_SUCCESS&sign=...&app_id=...'`
- Frontend e2e (optional dev check): run frontend pointing to backend, use sandbox payment page

---

## Execution Strategy

### Parallel Execution Waves
```
Wave 1: 基础设施
  - 1. 后端脚手架/依赖/配置
  - 2. 数据库初始化与迁移脚本
  - 3. 密钥加载与签名/验签工具

Wave 2: 核心支付闭环
  - 4. 订单创建端点
  - 5. 支付准备端点（alipay.trade.page.pay 参数生成）
  - 6. 异步通知端点（验签 + 幂等更新 + 令牌生成）
  - 7. 状态查询与超时处理
  - 8. 支付验证端点（令牌/跳转 URL）

Wave 3: 稳定性与验证
  - 9. 定时任务清理超时订单
  - 10. 测试与沙箱验证脚本
  - 11. 前端联调与说明文档
```

### Dependency Matrix
| Task | Depends On | Blocks | Parallelizable |
|------|------------|--------|----------------|
| 1 | - | 4,5,6,7,8,9,10 | Yes |
| 2 | 1 | 4,5,6,7,8,9 | Yes |
| 3 | 1 | 5,6 | Yes |
| 4 | 1,2 | 5,6,7,8 | Yes (after deps) |
| 5 | 1,2,3 | 6,7,8 | Yes (after deps) |
| 6 | 1,2,3,4,5 | 7,8,9,10 | No (core) |
| 7 | 1,2,4 | 8,9,10 | Yes |
| 8 | 1,2,4,6,7 | 10,11 | No |
| 9 | 1,2,4,7 | 10,11 | Yes |
| 10 | 1-9 | 11 | No |
| 11 | 8,10 | - | No |

### Agent Dispatch Summary
- Wave 1-2: category="quick" + skills=["git-master"] optional; backend build tasks straightforward.
- Wave 3: category="quick" for tests; no special UI skills needed.

---

## TODOs (Implementation + Tests together)

- [ ] 1. 后端脚手架与依赖（/server）
  **What to do**:
  - 新建 `/server`，初始化 package.json，启用 TypeScript（tsconfig）
  - 依赖：`express`, `cors`, `body-parser`, `better-sqlite3`, `dotenv`, `uuid`, `node-fetch@^3`(或全局 fetch polyfill), `qs`（可选用于表单编码）
  - 开发依赖：`typescript`, `ts-node`, `ts-node-dev` 或 `nodemon`, `vitest`, `supertest`, `@types/express`, `@types/node`
  - 脚本：`dev`（ts-node-dev src/index.ts）、`build`（tsc）、`start`（node dist/index.js）、`test`（vitest run）
  - 环境文件 `.env.example`（APP_ID, ALIPAY_PUBLIC_KEY_PATH, APP_PRIVATE_KEY_PATH, GATEWAY, NOTIFY_URL, RETURN_URL, SERVER_PORT, DATABASE_URL=sqlite file path）
  **Must NOT do**: 不硬编码密钥内容；不提交真实密钥
  **Parallelization**: Wave 1 | Blocks 4-10
  **References**:
  - 前端 API 约定：`src/services/api.ts`
  - 手册：`支付宝电脑网站支付技术集成手册.md`
  **Acceptance Criteria**:
  - `cd server && npm install` 成功
  - `cd server && npm run dev -- --help` 输出服务器启动提示
  - `.env.example` 包含所需键名且无密钥明文

- [ ] 2. SQLite 初始化与迁移脚本
  **What to do**:
  - 设计表：`orders` (id/out_trade_no unique, amount, currency, status, expires_at, created_at, paid_at, trade_no, fail_reason), `access_tokens` (token, order_id, expires_at, created_at)
  - 提供初始化/迁移脚本（TS 模块在启动时确保表存在）
  - 确保索引：orders(out_trade_no), access_tokens(token)
  **Must NOT do**: 不在前端存储 DB；不忽略唯一约束
  **Parallelization**: Wave 1 | Depends 1 | Blocks 4-9
  **Acceptance Criteria**:
  - `cd server && npm run dev` 首次启动自动建表，无错误日志
  - `sqlite3 db.sqlite '.schema'` 显示两张表含唯一索引

- [ ] 3. 密钥加载与签名/验签工具 (RSA2)
  **What to do**:
  - 从环境变量路径读取 `APP_PRIVATE_KEY`, `ALIPAY_PUBLIC_KEY`（PEM）
  - 封装 `signParams(params)`：排序、拼接、RSA-SHA256 签名、Base64
  - 封装 `verifySignature(params, sign)`：去除 sign/sign_type 后排序拼接，使用公钥验签
  - 参数公共字段生成器：method/version/charset/sign_type/notify_url/return_url/timestamp
  **Must NOT do**: 不在代码中内嵌密钥；不跳过 charset/sign_type
  **Parallelization**: Wave 1 | Depends 1 | Blocks 5,6
  **Acceptance Criteria**:
  - `npm test` 包含签名/验签单测（用测试密钥对）全部通过

- [ ] 4. 订单创建端点 `POST /api/orders`
  **What to do**:
  - 校验输入（邮箱必填，其余可选）；金额固定 9.9；currency CNY
  - 生成 `out_trade_no`（UUID/时间戳），状态 pending，expires_at=15m
  - 写入 DB，返回 `{ order_id, amount, currency, status, expires_at }`
  **Must NOT do**: 不接受客户端自定义金额；不返回敏感字段
  **Parallelization**: Wave 2 | Depends 1,2 | Blocks 5,6,7,8
  **Acceptance Criteria**:
  - `curl -s -X POST http://localhost:8787/api/orders -H "Content-Type: application/json" -d '{"email":"t@test.com"}' | jq '.status'` 输出 "pending"

- [ ] 5. 支付准备端点 `POST /api/payment/prepare`
  **What to do**:
  - 入参：order_id, method（仅 alipay，本期忽略 wechat 并校验拒绝）
  - 查询订单有效性（存在/未过期/状态 pending）
  - 组装公共参数 + biz_content(out_trade_no, total_amount=9.90, subject=GEO专业分析报告, product_code=FAST_INSTANT_TRADE_PAY, timeout_express=15m)
  - 使用 `signParams` 生成签名，拼装支付 URL：`{GATEWAY}?{urlencoded params}`
  - 返回 `{ pay_url, qr_code_url?, expires_at }`（二维码可由前端/第三方生成，本期可返回 pay_url 为主）
  **Must NOT do**: 不为过期/非 pending 订单生成支付链接；不忽略签名
  **Parallelization**: Wave 2 | Depends 1,2,3,4 | Blocks 6,7,8
  **Acceptance Criteria**:
  - `curl -s -X POST http://localhost:8787/api/payment/prepare -H "Content-Type: application/json" -d '{"order_id":"<id>","method":"alipay"}' | jq '.pay_url'` 返回包含 `openapi.alipaydev.com/gateway.do`

- [ ] 6. 异步通知端点 `POST /api/pay/notify`（核心）
  **What to do**:
  - 解析 `application/x-www-form-urlencoded` 参数
  - 验签（去除 sign/sign_type，使用 ALIPAY_PUBLIC_KEY）
  - 校验 app_id、一致性(out_trade_no 存在，total_amount=9.90，currency=CNY)
  - 检查 trade_status ∈ {TRADE_SUCCESS, TRADE_FINISHED} 判为成功；TRADE_CLOSED 设失败；WAIT_BUYER_PAY 忽略
  - 幂等更新订单：仅从 pending→paid/failed；记录 trade_no, paid_at
  - 生成访问令牌（UUID），写入 access_tokens（有效期可与订单同 15m 或更长，如 24h）
  - 成功响应纯文本 `success`；失败返回 `failure`
  **Must NOT do**: 不跳过验签；不基于同步跳转判定成功；不多次插入重复令牌
  **Parallelization**: Wave 2 | Depends 1,2,3,4,5 | Blocks 7,8,9,10
  **Acceptance Criteria**:
  - 构造一组有效签名参数 POST 后，DB 中订单状态变为 paid，access_tokens 有新令牌
  - 重复发送同一通知：订单状态不重复变更，令牌不重复生成
  - 响应 body 精确为 `success`

- [ ] 7. 状态查询端点 `GET /api/payment/status/:orderId`
  **What to do**:
  - 查订单；若超时未支付则标记 expired；返回 `{ status, paid_at?, fail_reason? }`
  - 用于前端轮询
  **Must NOT do**: 不暴露敏感字段；不过期订单返回 expired
  **Parallelization**: Wave 2 | Depends 1,2,4 | Blocks 8,9,10
  **Acceptance Criteria**:
  - 对 pending 订单返回 pending；过期返回 expired；已支付返回 paid

- [ ] 8. 支付验证端点 `GET /api/payment/verify/:orderId`
  **What to do**:
  - 校验订单已支付且存在令牌；返回 `{ ok: true, redirect_url }`
  - redirect_url 形如：`https://georank.com.cn/.../A_PAGE?order_id=...&token=...`
  - 未支付/不存在返回 `{ ok: false }`
  **Must NOT do**: 不在未验证支付时返回 redirect_url
  **Parallelization**: Wave 2 | Depends 1,2,4,6,7 | Blocks 10,11
  **Acceptance Criteria**:
  - 已支付订单返回 ok=true 且包含 redirect_url
  - 未支付返回 ok=false

- [ ] 9. 超时清理任务
  **What to do**:
  - 后台定时器（如每 1 分钟）扫描 orders，把超时 pending 标记为 expired；可同时清理过期 access_tokens
  **Must NOT do**: 不影响非 pending 状态；不长时间阻塞主线程
  **Parallelization**: Wave 3 | Depends 1,2,4,7 | Blocks 10
  **Acceptance Criteria**:
  - 人为创建过期订单后，定时任务运行一次可将其设为 expired

- [ ] 10. 测试与沙箱验证
  **What to do**:
  - 编写 Vitest+Supertest：
    - 订单创建返回 pending 与 15m 有效期
    - prepare 拒绝过期/不存在订单；成功返回网关 URL
    - notify 验签成功→订单 paid、令牌生成；重复通知幂等；错误签名返回 failure
    - status 返回 pending/expired/paid
    - verify 仅在 paid 时返回 redirect_url
  - 沙箱自测脚本：README 段落列出 curl 步骤（下单→prepare→沙箱支付→notify→status/verify）
  **Must NOT do**: 不跳过验签测试；不遗漏幂等测试
  **Parallelization**: Wave 3 | Depends 1-9 | Blocks 11
  **Acceptance Criteria**:
  - `cd server && npm test` 全绿
  - 沙箱脚本步骤可执行且得到期望状态流转

- [ ] 11. 前端联调与文档
  **What to do**:
  - 在 `.env` 配置 `VITE_API_BASE_URL` 指向后端；`VITE_USE_MOCKS=false`
  - 校验前端轮询成功路径：pending→paid→verify 跳转 URL
  - 更新仓库 README 增加后端启动、沙箱配置、测试指引
  - 将前端微信支付入口标注“暂不支持”或禁用按钮；后端 method 校验继续拒绝非 alipay
  - 若后端未启动，明确指导使用 `VITE_USE_MOCKS=true` 以避免前端调用失败
  - 改进 mock 状态存储为“按订单隔离”而非全局单值，避免多个订单共享同一模拟状态
  **Must NOT do**: 不修改前端业务逻辑（除必要配置）
  **Parallelization**: Wave 3 | Depends 8,10 | Final
  **Acceptance Criteria**:
  - 前端在本地配合后端，完成一次沙箱支付闭环（可记录手动步骤与期望输出）
  - 微信按钮被禁用或标注“暂不支持”；实际调用仅传 alipay

---

## References (Why they matter)
- `src/services/api.ts`：前端已定义的后端接口契约（路径/字段/状态含义）
- `src/App.tsx`：前端状态机与轮询逻辑，需匹配 status/verify 行为
- `src/types/index.ts`：前端类型定义（OrderInfo/PaymentStatusResponse/VerifyResponse）
- `支付宝电脑网站支付技术集成手册.md`：官方流程、验签、参数、异步通知权威说明
- `README.md`：环境变量约定（VITE_API_BASE_URL, VITE_USE_MOCKS）

---

## Success Criteria & Commands
- 下述命令需在完成本计划后端建设后执行；当前仓库无后端属于“待实现”状态。
- `cd server && npm test` → 所有测试通过
- 启动后：`curl -s -X POST http://localhost:8787/api/orders -H "Content-Type: application/json" -d '{"email":"t@test.com"}' | jq '.'` 返回 pending 订单
- 准备支付：`curl -s -X POST http://localhost:8787/api/payment/prepare -H "Content-Type: application/json" -d '{"order_id":"<id>","method":"alipay"}' | jq '.pay_url'` 返回支付宝网关 URL
- 通知模拟（带合法签名）后：`curl -s http://localhost:8787/api/payment/status/<id> | jq '.status'` 返回 paid
- 验证：`curl -s http://localhost:8787/api/payment/verify/<id> | jq '.'` 返回 ok=true 且有 redirect_url

---

## Known Constraints / Defaults Applied
- 当前仓库暂无后端；本计划所有任务均为“新增”内容，成功命令仅在完成后端建设后才成立。
- 仅沙箱环境；生产未覆盖（需后续补充 HTTPS/正式网关/正式密钥配置）
- 仅支付宝；微信支付不在本次范围（前端按钮应标明暂不支持，后端拒绝 method≠alipay）
- 测试栈选择 Vitest + Supertest；可替换但需保持等效覆盖
