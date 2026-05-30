# Dominode API

NestJS 后端服务，提供任务管理、知识库、Workflow 编排和智能搜索功能。

## 技术栈

- **框架**: NestJS + TypeScript
- **数据库**: PostgreSQL 16 + pgvector
- **队列**: Redis + BullMQ
- **AI**: LangChain + OpenAI API
- **文件处理**: pdf-parse, multer

## 模块架构

```
src/
├── ai/              # AI 服务封装 (LangChain + OpenAI)
├── db/              # 数据库连接和查询
├── item/            # 任务和知识库核心业务
│   ├── item.module.ts
│   ├── item.service.ts
│   ├── item.controller.ts
│   └── item.types.ts
├── search/          # 向量搜索服务
├── skill/           # Workflow 技能管理
├── workflow/        # Workflow 编排和执行引擎
├── ingestion/       # 后台队列处理 (PDF 解析、embedding)
├── storage/         # 文件存储服务
└── app.module.ts    # 根模块
```

## API 端点

### 健康检查
- `GET /v1/healthz` - 服务健康检查

### 任务和知识库
- `GET /v1/items` - 获取所有条目
- `GET /v1/tasks` - 获取任务列表
- `GET /v1/materials` - 获取知识库列表
- `GET /v1/items/:id` - 获取条目详情
- `POST /v1/items` - 创建条目（支持文件上传）
- `PATCH /v1/tasks/:id/status` - 更新任务状态
- `GET /v1/attachments/:id/download` - 下载附件

### 搜索
- `POST /v1/search` - 语义搜索

### Workflow
- `GET /v1/workflows` - 获取 Workflow 列表
- `GET /v1/workflows/:id` - 获取 Workflow 详情
- `POST /v1/workflows` - 创建 Workflow
- `PATCH /v1/workflows/:id` - 更新 Workflow
- `POST /v1/workflows/:id/test-run` - 测试运行
- `POST /v1/workflows/:id/production-run` - 生产运行
- `GET /v1/workflows/:workflowId/runs/:runId` - 获取运行详情
- `POST /v1/workflows/:workflowId/runs/:runId/approve` - 审批通过
- `POST /v1/workflows/:workflowId/runs/:runId/reject` - 审批拒绝

### 技能
- `GET /v1/skills` - 获取技能列表
- `POST /v1/skills` - 创建技能
- `PATCH /v1/skills/:id` - 更新技能

## 环境变量

| 变量 | 说明 | 默认值 |
|------|------|--------|
| `API_PORT` | 服务端口 | `3014` |
| `DATABASE_URL` | PostgreSQL 连接字符串 | `postgres://postgres:postgres@localhost:5432/dominode` |
| `REDIS_URL` | Redis 连接字符串 | `redis://localhost:6379` |
| `OPENAI_API_KEY` | OpenAI API 密钥（可选） | - |
| `OPENAI_CHAT_MODEL` | 对话模型 | `gpt-4o` |
| `OPENAI_EMBEDDING_MODEL` | 向量模型 | `text-embedding-3-small` |
| `EMBEDDING_DIM` | 向量维度 | `1536` |
| `UPLOAD_DIR` | 文件上传目录 | `./uploads` |
| `CORS_ORIGIN` | CORS 允许的源（逗号分隔，或 `*`） | `http://localhost:3000` |
| `MAX_FILE_MB` | 最大文件大小（MB） | `25` |

## 开发

```bash
# 安装依赖
pnpm install

# 开发模式（热重载）
pnpm dev

# 构建
pnpm build

# 生产模式
pnpm start

# 类型检查
pnpm typecheck
```

## 数据库初始化

服务启动时会自动：
1. 创建 `pgvector` 扩展
2. 创建所有必需的表
3. 等待数据库就绪（最多重试 30 次）

无需手动运行迁移脚本。

## 后台队列

使用 BullMQ 处理异步任务：

- **item-ingestion**: 文件解析和向量化
  - PDF 文本提取
  - 文本分块（1800 字符，240 字符重叠）
  - 生成 embedding
  - 存储到 `chunks` 表

- **workflow-test-run**: Workflow 执行
  - 节点串联执行
  - 审批节点暂停
  - 产物传递

## Workflow 执行流程

### 测试运行
1. 用户提供 `inputText`
2. 创建 run 记录（`status: 'queued'`）
3. 入队到 BullMQ
4. Worker 逐节点执行：
   - 读取节点 skill 的 prompt 模板
   - 替换变量（`{{input}}`, `{{artifact:path}}`）
   - 调用 AI 生成输出
   - 保存产物到 `artifacts` 表
5. 完成后更新 `status: 'completed'`

### 生产运行
1. 用户选择任务（从 `chat_items` 读取内容）
2. 执行流程同测试运行
3. **审批节点**：
   - 遇到 `requiresApproval: true` 的节点时暂停
   - 更新 `status: 'paused'`, `progress.pausedAtNodeIndex`
   - 前端显示审批按钮
   - 用户点击 approve/reject
   - Approve: 重新入队，从暂停节点继续
   - Reject: 标记为 `failed`

## 安全注意事项

### 生产环境必须修改

1. **数据库密码**: 修改 `DATABASE_URL` 中的密码
2. **Redis 密码**: 使用 `redis://:password@host:port` 格式
3. **CORS**: 设置 `CORS_ORIGIN` 为前端域名，不要使用 `*`
4. **文件上传**: 
   - 限制 `MAX_FILE_MB`
   - 定期清理 `UPLOAD_DIR`
   - 使用对象存储（S3/OSS）替代本地存储

### SQL 注入防护

所有数据库查询使用参数化查询：
```typescript
await this.db.query('SELECT * FROM items WHERE id = $1', [itemId]);
```

### 文件上传安全

- 文件名清理（移除特殊字符）
- MIME 类型验证
- 路径遍历防护（`resolveStorageKey` 检查）
- 大小限制

## 故障排查

### 数据库连接失败
```
Error: connect ECONNREFUSED 127.0.0.1:5432
```
- 检查 PostgreSQL 是否启动
- 检查 `DATABASE_URL` 配置
- 确认 pgvector 扩展已安装

### Redis 认证失败
```
ReplyError: NOAUTH Authentication required
```
- 在 `REDIS_URL` 中添加密码：`redis://:password@localhost:6379`

### Workflow 执行失败
```
本地未配置 OPENAI_API_KEY，无法真实运行
```
- 配置 `OPENAI_API_KEY` 环境变量
- 或者接受本地 fallback 模式（功能受限）

### 文件上传失败
- 检查 `UPLOAD_DIR` 目录权限
- Docker 环境需要挂载 volume
- 检查 `MAX_FILE_MB` 限制

## 测试

```bash
# 单元测试（TODO）
pnpm test

# E2E 测试（TODO）
pnpm test:e2e
```

## License

MIT
