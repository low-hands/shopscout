# 探店集 ShopScout · 探店达人招募平台

商家发布探店活动并预付报酬（平台托管）→ 达人在限定名额里同时抢、恰好一个成功
→ 限时未确认档期自动递补候补达人 → 到店打卡、提交笔记 → 商家验收（或超时自动结算）后结算给达人与平台。
业务链路短，但每个环节都踩在硬骨头上：抢名额正确性可验证（超发就是错）、资金正确性可验证（借贷不平就是错）。

## 业务链路

| 环节 | 探店业务含义 | 技术承载 |
|---|---|---|
| 发布活动 | 商家写清探店要求，报酬从钱包冻结到托管账户 | 资金托管、复式记账 |
| 抢名额 | 网红店活动一放出，大量达人同时涌入同一名额 | 五层防护：热点限流 → 资格前置 → Redis Lua → MySQL CAS → 唯一索引 |
| 确认档期 | 抢中后限时确认到店时间，超时递补候补达人 | 定时消息 + 兜底扫描，version / round / msg_key 幂等 |
| 到店打卡 → 提交笔记 | 商家当面出示 6 位核销码，达人输入后才算到店；之后创作并提交笔记 | 核销码：Redis Lua 原子限次校验 + 状态机 CAS 保证一次性 |
| 验收结算 | 商家验收通过，报酬按比例分给达人与平台；超时未验收自动结算 | 本地消息表 + 定时消息、三道资金幂等闸门 |
| 争议仲裁 | 笔记不合格或未到店，平台审核员裁定报酬归属 | 托管资金原地不动，仲裁后结算或退款 |
| 信用分 | 放鸽子、超时扣分，影响抢名额资格 | 事件驱动计分、ZSET 达人榜单 |

状态对照：`PUBLISHED` 招募中 → `LOCKED` 待确认档期 → `ACCEPTED` 待到店 → `PICKED_UP` 创作中 → `DELIVERED` 笔记待验收 → `SETTLED` 已结算（另有 `DISPUTED` 争议中、`REFUNDED` 已退款、`CANCELLED` 已取消）。

> 代码沿用通用的"任务单"领域模型（`Errand`），探店活动是其中一种任务类型；分片键 `campus_id` 在探店场景下表示商圈 ID。

## 项目结构

```
shopscout/
├── dev.sh                     # 本机一键启动 / 停止 / 状态查看
├── campus-dash-backend/       # 后端项目（Java + Spring Boot + Maven）
│   ├── dash-domain/           # 领域层：业务规则、领域模型
│   ├── dash-application/      # 应用层：发布/抢名额/确认/递补/结算/退款/仲裁/对账编排
│   ├── dash-infrastructure/   # 基础设施层：数据库、缓存、MQ、ShardingSphere 规则、Sentinel
│   ├── dash-presentation/     # 接口层：REST API
│   ├── dash-worker/           # 后台任务：超时递补/自动结算/资金事件消费者、兜底扫描、对账 job
│   ├── dash-bootstrap/        # 应用装配 + 集成测试
│   ├── dash-bench/            # 压测工具
│   ├── dash-shared/           # ErrorCode / Money（long 存分）/ Result / 雪花 ID
│   ├── docker/                # Docker Compose 编排
└── campus-dash-frontend/      # 前端项目（React + TypeScript + Vite）
    ├── src/
    │   ├── components/        # 通用组件
    │   └── pages/             # 页面
    └── package.json
```

## 环境要求

- JDK 21（`brew install openjdk@21`；更高版本的 JDK 不保证能编译）
- Maven 3.9+（`brew install maven`）
- Docker 运行环境：Docker Desktop 或 Colima（`brew install colima docker docker-compose`）
  - 中间件：MySQL 8 + Redis 7 + RocketMQ 5.3.1，由 docker-compose 管理
- Node 18+（前端）

## 快速开始

### 一键启动（推荐，macOS）

```bash
./dev.sh start     # Colima → 中间件 → API → worker → 前端，完成后打印访问地址
./dev.sh status    # 查看各服务状态
./dev.sh logs api  # 跟踪日志：api | worker | web
./dev.sh stop      # 全部停止（数据保留）
```

首次运行会在 `~/.config/campus-dash/local.env` 生成随机的数据库密码与 JWT 密钥（不在仓库内）；日志与 PID 写在 `~/.local/state/campus-dash/`。

访问 http://localhost:5173，选择演示身份登录：
- 商家「街角咖啡」1001
- 探店达人 2001、2002
- 平台审核员 9001

**也可以用 AI 启动（提示词如下）**：
> 在编程助手中打开该工程目录，可以使用以下提示：帮我启动这个项目。先阅读 README 和现有配置，检查环境与端口。安装缺失依赖，启动前后端，检查健康接口并完成一次页面请求。缺少配置时说明需要配置哪些字段。最后告诉我访问地址和停止服务的方法。

### 手动启动

启动前在当前终端设置 `SPRING_DATASOURCE_PASSWORD`；后端、worker、测试与 MySQL Compose 使用同一环境变量，无明文默认口令。使用 JWT 模式时另需设置至少 32 字节的 `DASH_JWT_SECRET`。不要提交真实 `.env`，检查配置使用 `docker compose config --quiet`。模板见 `campus-dash-backend/.env.example`。

```bash
cd campus-dash-backend

# 起中间件并初始化（表、topic、消费组）
cd docker && docker compose up -d && sleep 15 && ./init-mq.sh && cd ..

# 跑测试（集成测试使用 campus_dash_test 库；中间件没起时集成测试 skip 而不是 fail）
mvn clean test

# 启动应用（默认 8080，local profile 开启演示登录）
mvn -pl dash-bootstrap spring-boot:run -Dspring-boot.run.profiles=local

# 启动 worker（超时递补 / 自动结算 / 资金事件消费 / 消息重发，另一个终端）
mvn install -DskipTests
java -jar dash-worker/target/dash-worker-1.0.0-SNAPSHOT.jar
```

```bash
cd campus-dash-frontend
npm install
npm run dev   # 5173，vite 代理 /api -> 8080
```

> macOS 本机注意：RocketMQ 镜像不识别 `BROKER_IP1` 环境变量，broker 会以容器内网 IP 注册，宿主机上的 5.x gRPC 客户端连不上 proxy。
> `docker/docker-compose.override.yaml` 通过 `broker.local.conf` 显式指定 `brokerIP1=127.0.0.1` 解决。

### API 快速体验（不走前端）

```bash
TOKEN=$(curl -s -X POST localhost:8080/api/auth/login \
  -H 'Content-Type: application/json' -d '{"userId":1001}' \
  | python3 -c "import sys,json;print(json.load(sys.stdin)['data']['token'])")

# 商家发布探店活动（报酬同步托管）
curl -s -X POST localhost:8080/api/errands -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"title":"街角咖啡新店开业：到店品尝招牌拿铁并发布图文笔记","rewardCents":1500,"slotTotal":1}'
# 详情响应含 availableActions：前端按钮完全由它驱动，不实现第二份状态机
```

### 压测与数据治理

```bash
# S1 尖峰：2000 并发抢 1 个名额（应用层与数据库侧双验证）
# S4 资金：500 活动并发结算 / 200 并发结算同一活动（SettleConcurrencyIT）
cd campus-dash-backend && mvn test -Dtest=SettleConcurrencyIT

# 按轮次校验与清理（数据默认保留最近 10 轮，便于改动前后对比）
RUN_ID=<runId> bash bench/scripts/verify_run.sql   # 抢名额侧五条不变式
bash bench/scripts/verify_fund.sql                  # 资金侧五条不变式
bash bench/scripts/cleanup.sh --keep-last 10
```

## 核心机制

### 后端架构

- **DDD 洋葱四层**：dash-domain（零框架依赖）→ dash-application → dash-infrastructure → dash-presentation
- **ArchUnit 强制**：领域层不许碰框架、端口定义在领域层、模型不依赖端口

### 抢名额五层防护

Sentinel 热点参数限流 → 资格前置（信用分 + 在途活动数 + 粉丝门槛）→ Redis Lua 原子判定（名额扣减 + 幂等）→ MySQL CAS → 双唯一索引兜底。

**对照实验证明**：拆掉任一层都能压出超发（名额 -499 / 158 人抢中同一名额）。

### 分片策略

- 活动链路表按 `campus_id`（商圈 ID）分片：同一商圈的活动与抢名额记录落在同一分片
- 账户/信用表按 `user_id` 分片
- ShardingSphere 规则工厂与 class-based 取模算法已纳入测试

### 超时递补 / 自动结算

主通道（MQ 定时消息）追实时、兜底扫描追不丢，靠幂等三件套（version CAS + round 轮次 + msg_key 唯一索引）保证双通道重复执行无副作用。

### 两种消息一致性机制

按"是否需要延迟"分工：
- **要延迟**（档期确认超时、笔记验收超时自动结算）：本地消息表 + 定时消息
- **不要延迟**（资金事件通知）：事务消息（半消息 + 回查）

### 资金三道幂等闸门

escrow 状态 CAS + errand 状态 CAS + wallet_ledger.biz_no 唯一索引。

三层对账（L1 借贷平衡 / L2 快照一致 / L3 托管闭环）兜底。

### 到店核销码

证明达人真的到过店：确认档期后，商家打开详情时签发 6 位核销码（只对发布商家可见），达人到店当面看到后输入，校验通过才 `ACCEPTED → PICKED_UP`。

- **签发**：`issue_arrival_code.lua` 原子 get-or-set，商家多端同时打开也只有一个码生效；`SecureRandom` 生成，有效期 2 天
- **防暴力猜码**：`verify_arrival_code.lua` 在一个脚本里完成"查失败次数 → 比对 → 失败累加"，10 分钟内最多输错 5 次；拆成多条命令时并发猜测会同时读到"失败 0 次"，限次失效
- **一次性**：不靠删码，靠状态机 CAS——`ACCEPTED → PICKED_UP` 只能成功一次；删码放在状态提交之后，避免"码已消费、状态没推进"导致达人无法重试
- **防误伤**：先校验调用者是当前达人且处于待到店阶段，再碰失败计数；否则任何人都能故意输错把真正的达人锁在门外。格式错误不计入失败次数
- **失败关闭**：Redis 不可用时拒绝核销（宁可稍后重试，也不放行未经校验的到店）
- **hash tag**：`dash:arrival:{errandId}:code` 与 `:fails` 同槽，集群下 Lua 多 key 合法

接口：`GET /api/errands/{id}/arrival-code`（商家查看），`POST /api/errands/{id}/pickup`，请求体 `{"code":"123456"}`（达人打卡）。

### 达人粉丝门槛

商家发布时可设最低粉丝数（不限 / ≥1000 / ≥5000 / ≥1 万），粉丝数不够的达人抢名额直接被拒（`FOLLOWERS_TOO_LOW`）。演示数据：达人 2001 有 1.2 万粉，2002 只有 800 粉。

- **放在哪一层**：和信用分、在途数一起放在"资格前置"，在 Redis Lua 占位**之前**。不达标的请求连名额都碰不到，不会出现"先占位再回滚"，也不会进候选递补队列
- **为什么不进 Errand 聚合**：门槛只在"发布写一次、抢单读一次"，不参与状态机，不需要进缓存；单独建 `campaign_requirement` 表 + `FollowerGatePort`，Errand 的构造、映射、缓存序列化一行不动
- **同事务写入**：门槛与托管扣款、活动落库在同一个本地事务里，不存在"活动已上架、门槛还没写"的窗口
- **达人粉丝数**：`creator_profile` 是快照表。生产上由平台授权接口定时同步，抢单时只读本地快照，不在热路径上调第三方
- **请求幂等**：被门槛拒绝的请求和其他资格失败一样写入 `grab_request` 终态，同一 `X-Request-Id` 重放得到同样结果

迁移脚本：`campus-dash-backend/docker/migrate-stage3-followers.sql`。

### availableActions

状态机只存在于领域层，商家 / 达人 / 审核员三端的操作按钮由后端计算的动作集合驱动，前端零状态机。

### long→string 序列化

雪花 ID 超过 JS 安全整数（2^53），Jackson 全局转 string。

### 前端特性

- **React 18** + TypeScript + Vite
- **WebSocket** 实时推送（抢中、递补、验收、结算通知）
- **7 个页面**：活动广场、发布活动、我的活动、钱包、信用中心、消息、活动详情

## 代码导读

1. **领域模型**：从 `campus-dash-backend/dash-domain` 开始，理解业务规则
2. **并发控制**：重点看抢名额链路（Redis Lua + DB CAS）
3. **资金链路**：理解复式记账和对账机制
4. **前端交互**：从 `campus-dash-frontend/src/pages/Square.tsx` 开始

## 技术栈

### 后端
- Java 21
- Spring Boot 3.5.8
- MySQL 8.0
- Redis 7.4
- RocketMQ 5.3.1
- ShardingSphere 5.5.2（分库分表）
- Sentinel 1.8.8（热点限流）

### 前端
- React 18
- TypeScript
- Vite 5
- WebSocket API

## 项目规模

- **后端代码**：8 个 Maven 模块，93 个测试用例
- **前端代码**：7 个页面，3 个通用组件

## 已知边界

- 当前每个活动只支持 1 个名额（`slotTotal = 1`）；招募多位达人时按"一个名额一张活动单"发布
- 压测数据为原始基线（应用/中间件/发压端同机，无隔离），待本机复测：单机默认稳定线到 400 并发，S2 60s 档位约 6455 QPS、P99 151ms；默认 800 并发有 146 个 IOException，调参后 800 并发 0 错误但 P99 472ms
- 递补准时率 P99 仍为 `[待补充]`：需要自然到期时间轴重测
- 前端"并发抢名额演示"用临时身份演示，临时身份无钱包账户，别用它走完生命周期
- ES/Canal 已在 P4 摘除（活动按商圈浏览，MySQL 索引足够），一致性兜底是校验 job 而非 binlog 秒级纠正
- 鉴权已支持 Session/JWT 双实现与 refresh token；测试配置保留 `X-User-Id` 后门仅供压测
