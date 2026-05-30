# Dominode Web

基于 Next.js 15 的前端应用，提供任务管理、知识库和 Workflow 编排的可视化界面。

## 技术栈

- **框架**: Next.js 15 (App Router) + React 19
- **UI 库**: Ant Design 5
- **语言**: TypeScript
- **样式**: CSS Modules
- **状态管理**: React Hooks (useState, useEffect)
- **HTTP 客户端**: Fetch API

## 功能特性

### 📝 任务管理
- 创建、编辑和删除任务
- 任务状态流转：Todo → Doing → Test → Complete
- 优先级设置（Low / Medium / High）
- 截止日期管理
- 文件附件上传

### 📚 知识库
- 支持笔记、文件、图片和链接
- PDF 文件自动解析和向量化
- 全文搜索和语义搜索
- 附件下载

### 🤖 Workflow 编排
- 可视化节点编辑器
- 拖拽式节点连接
- 支持多种节点类型（Prompt 执行、审批节点）
- 测试运行和生���运行
- 实时查看执行进度和产物

### 📊 看板视图
- Kanban 风格的任务管理
- 拖拽式状态更新
- 任务筛选和排序
- Workflow 快速执行

## 页面结构

```
app/
├── page.tsx                    # 首页（任务和知识库列表）
├── kanban/
│   └── page.tsx               # 看板视图
├── workflows/
│   ├── page.tsx               # Workflow 列表
│   └── [id]/
│       └── page.tsx           # Workflow 编辑器
├── agents/
│   └── workflows/
│       └── [id]/
│           └── page.tsx       # Workflow 运行详情
└── layout.tsx                 # 根布局
```

## 组件结构

```
components/
├── ItemList.tsx               # 任务/知识库列表
├── ItemForm.tsx               # 创建/编辑表单
├── WorkflowEditor.tsx         # Workflow 可视化编辑器
├── WorkflowRunPanel.tsx       # 运行状态面板
├── KanbanBoard.tsx            # 看板组件
└── SearchBar.tsx              # 搜索组件
```

## API 客户端

```typescript
// lib/api.ts
export async function getItems(): Promise<ItemRecord[]>
export async function createItem(data: CreateItemInput): Promise<ItemDetail>
export async function updateTaskStatus(id: string, status: TaskStatus): Promise<void>
export async function searchItems(query: string): Promise<SearchHit[]>
export async function getWorkflows(): Promise<WorkflowRecord[]>
export async function createWorkflow(data: CreateWorkflowInput): Promise<WorkflowRecord>
export async function runWorkflowTest(id: string, input: string): Promise<WorkflowTestRunRecord>
export async function runWorkflowProduction(id: string, taskId: string): Promise<WorkflowTestRunRecord>
export async function approveWorkflowRun(workflowId: string, runId: string): Promise<WorkflowTestRunRecord>
```

## 环境变量

| 变量 | 说明 | 默认值 |
|------|------|--------|
| `NEXT_PUBLIC_API_BASE_URL` | API 服务地址 | `http://localhost:3014/v1` |
| `WEB_PORT` | Web 服务端口（仅开发模式） | `3000` |

**注意**: 所有暴露给浏览器的环境变量必须以 `NEXT_PUBLIC_` 开头。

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

# Lint
pnpm lint
```

## 开发服务器

```bash
pnpm dev
```

访问 http://localhost:3000

## 生产构建

```bash
# 构建静态资源
pnpm build

# 启动生产服务器
pnpm start
```

## Docker 部署

```bash
# 构建镜像
docker build -t dominode-web -f apps/web/Dockerfile .

# 运行容器
docker run -p 3000:3000 \
  -e NEXT_PUBLIC_API_BASE_URL=http://api:3014/v1 \
  dominode-web
```

## 核心功能说明

### Workflow 编辑器

使用 React Flow 实现可视化节点编辑：

```typescript
// 节点类型
type WorkflowNode = {
  id: string;
  skillId: string;
  skillName: string;
  requiresApproval: boolean;
  position: { x: number; y: number };
};

// 连接关系
type WorkflowEdge = {
  source: string;  // 源节点 ID
  target: string;  // 目标节点 ID
};
```

### 实时轮询

Workflow 运行时，前端每 2 秒轮询一次状态：

```typescript
useEffect(() => {
  if (!activeRunId) return;
  
  const poll = async () => {
    const latest = await getWorkflowRun(workflowId, activeRunId);
    setRun(latest);
    
    if (latest.status === 'completed' || latest.status === 'failed') {
      // 停止轮询
    }
  };
  
  const timer = setInterval(poll, 2000);
  return () => clearInterval(timer);
}, [activeRunId]);
```

### 审批流程

生产运行遇到审批节点时：

1. 后端暂停执行，返回 `status: 'paused'`
2. 前端显示审批按钮
3. 用户点击 Approve/Reject
4. 调用 API：`POST /workflows/:id/runs/:runId/approve`
5. 后端重新入队，从暂停节点继续
6. 前端恢复轮询

## 样式规范

- 使用 Ant Design 组件库的默认主题
- 自定义样式使用 CSS Modules
- 响应式布局（支持移动端）
- 暗色模式（TODO）

## 类型定义

```typescript
// lib/types.ts
export type ItemKind = "material" | "task";
export type TaskStatus = "todo" | "doing" | "test" | "complete";
export type MaterialType = "note" | "file" | "image" | "link";
export type Priority = "low" | "medium" | "high";

export type ItemRecord = {
  id: string;
  itemKind: ItemKind;
  title: string;
  contentText: string;
  taskStatus: TaskStatus | null;
  materialType: MaterialType | null;
  priority: Priority | null;
  dueAt: string | null;
  tags: string[];
  createdAt: string;
  updatedAt: string;
};

export type WorkflowRecord = {
  id: string;
  name: string;
  description: string;
  nodes: WorkflowNodeRecord[];
  createdAt: string;
  updatedAt: string;
};

export type WorkflowTestRunRecord = {
  id: string;
  workflowId: string;
  status: "queued" | "running" | "paused" | "completed" | "failed";
  runType: "test" | "production";
  progress: {
    stage: string;
    pausedAtNodeIndex: number | null;
  };
  nodes: WorkflowTestRunNodeRecord[];
  artifacts: WorkflowTestRunArtifactRecord[];
  createdAt: string;
  updatedAt: string;
};
```

## 性能优化

- 使用 Next.js 15 的 App Router 和 Server Components
- 图片懒加载
- 列表虚拟滚动（TODO）
- API 请求去重和缓存（TODO）

## 浏览器兼容性

- Chrome 90+
- Firefox 88+
- Safari 14+
- Edge 90+

## 故障排查

### API 连接失败
```
Failed to fetch
```
- 检查 `NEXT_PUBLIC_API_BASE_URL` 配置
- 确认 API 服务已启动
- 检查 CORS 配置

### 文件上传失败
- 检查文件大小是否超过限制（默认 25MB）
- 检查 API 服务的 `UPLOAD_DIR` 权限

### Workflow 运行卡住
- 检查浏览器控制台是否有轮询错误
- 检查 API 服务日志
- 确认 Redis 和 BullMQ 正常运行

## 待办事项

- [ ] 单元测试（Jest + React Testing Library）
- [ ] E2E 测试（Playwright）
- [ ] 暗色模式
- [ ] 国际化（i18n）
- [ ] 列表虚拟滚动
- [ ] 离线支持（PWA）
- [ ] 实时协作（WebSocket）

## License

MIT
