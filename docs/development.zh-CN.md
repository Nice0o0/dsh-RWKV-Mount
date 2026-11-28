# 开发与代码结构

[English](development.md) | 简体中文 | [返回 README](../README.zh-CN.md)

打包、测试、脚本清单与模块布局。

---

```bash
npm run build                        # 打包 host + client
npm test                             # 52 个测试

node scripts/mock-lightning.ts       # 假后端，用于无 GPU 自测
node scripts/route-probe.ts ...      # 路由质量探针
node scripts/live-check.ts ...       # 真实服务端到端
node scripts/health-check.ts ...     # 训练产物体检
node scripts/persona-check.ts ...    # 人格类能力体检
node scripts/ab-system-lock.ts ...   # state vs adapter 对照
node scripts/capture-prompt.ts ...   # 抓推理时的真实 prompt 字节
```

### 代码结构

```
src/
  core/
    cards.ts         能力卡解析 / 校验 / 渲染给路由
    router.ts        路由阶段（单步 decideStep + mount_capability）
    dispatch.ts      何时重路由、何时不该路由（纯规则，全可测）
    directives.ts    对话里的 @ 指令解析（纯函数，全可测）
    mounted-step.ts  路由 → 挂载 → 执行 主流程
    inventory.ts     /v1/state/list + /v1/adapters 缓存
    agent.ts         ← 复用 dsh-rwkv-plugin
    parse.ts         ← 复用（11 条解析容错）
    policy.ts        ← 复用
    prompt.ts        ← 复用（字节级 wire 格式）
    worklist.ts      ← 复用（上下文折叠）
  backend/
    generator.ts     GenerateRequest 带 `mount` 字段
    lightning.ts     /v1/batch/completions，请求级 state_id/adapter_id
  adapter.ts         DSH provider，会话级挂载记忆
  index.ts           插件入口 + 设置 schema
  routes.ts          /api/rwkv-mount/catalog + /traces
  client/            设置页 + 运行轨迹页
scripts/             数据转换、训练体检、端到端验证
```

> 改任何影响路由提示词字节的内容（`router.ts` 的 `ROUTER_INSTRUCTIONS`、`cards.ts` 的 `describeCard`），都要重跑 `route-probe.ts` 对比。

---
