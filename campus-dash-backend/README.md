# ShopScout 后端

Java 21 + Spring Boot 3，DDD 洋葱架构，8 个 Maven 模块：

| 模块 | 职责 |
|---|---|
| dash-shared | 通用工具、错误码、环境变量读取 |
| dash-domain | 领域模型与端口（活动、抢名额、钱包、信用分） |
| dash-application | 用例编排与事务边界 |
| dash-infrastructure | MySQL / Redis / RocketMQ 适配器 |
| dash-presentation | REST 与 WebSocket 接口 |
| dash-bootstrap | API 进程入口 |
| dash-worker | 超时流转、对账、补偿等后台任务进程 |
| dash-gateway | 网关与限流 |

## 运行

```bash
# 中间件
cd docker && docker compose up -d && ./init-mq.sh && cd ..

# 测试（需设置 SPRING_DATASOURCE_PASSWORD）
mvn test

# 启动 API
mvn -pl dash-bootstrap spring-boot:run -Dspring-boot.run.profiles=local
```

数据库口令、JWT 密钥等只通过环境变量注入，模板见 `.env.example`。整体介绍与一键启动见仓库根目录 README。
