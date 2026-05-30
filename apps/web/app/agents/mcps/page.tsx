"use client";

import { ArrowLeftOutlined, CloudServerOutlined, PlusOutlined } from "@ant-design/icons";
import { Drawer, Input, Select, Tag, Typography, message } from "antd";
import Link from "next/link";
import { useState } from "react";
import { mcps } from "../data";
import type { McpTransport } from "../data";

export default function AgentMcpsPage() {
  const [open, setOpen] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [draftTransport, setDraftTransport] = useState<McpTransport>("stdio");

  function saveDraft() {
    if (!draftName.trim()) {
      message.warning("请输入 MCP 名称。");
      return;
    }
    message.success("已添加到示例数据，后续接入后端后会持久保存。");
    setDraftName("");
    setOpen(false);
  }

  return (
    <main className="page-frame agents-page agents-index-page">
      <section className="agents-header">
        <div>
          <Link className="agent-workflow-back" href="/agents"><ArrowLeftOutlined /> Workflows</Link>
          <span className="page-kicker">Agent console</span>
          <Typography.Title className="page-title">MCPs</Typography.Title>
        </div>
        <div className="agents-header-meta agents-header-actions">
          <button type="button" onClick={() => setOpen(true)}><PlusOutlined /> New MCP</button>
        </div>
      </section>

      <section className="agents-management-panel">
        <div className="agents-management-head">
          <div><Typography.Title level={3}>MCP 管理</Typography.Title><p>连接外部工具，并把 MCP tools 包装成 workflow skill。</p></div>
        </div>
        <div className="agents-management-grid">
          {mcps.map((mcp) => (
            <div key={mcp.id} className="agents-management-card agents-mcp-card">
              <span className="agents-management-card-head"><strong><CloudServerOutlined /> {mcp.name}</strong><Tag className={`agents-mcp-status agents-mcp-${mcp.status}`}>{mcp.status === "connected" ? "已连接" : "未连接"}</Tag></span>
              <span>{mcp.transport} · 最近同步 {mcp.lastSync}</span>
              <div className="agents-mcp-tools">
                {mcp.tools.length ? mcp.tools.map((tool) => <Tag key={tool}>{tool}</Tag>) : <span>还没有同步 tools</span>}
              </div>
            </div>
          ))}
        </div>
      </section>

      <Drawer title="新增 MCP" width={520} open={open} onClose={() => setOpen(false)}>
        <div className="agents-create-form">
          <label>名称</label>
          <Input value={draftName} onChange={(event) => setDraftName(event.target.value)} placeholder="例如：GitHub MCP" />
          <label>Transport</label>
          <Select value={draftTransport} onChange={setDraftTransport} options={["stdio", "http", "sse"].map((value) => ({ value, label: value }))} />
          <label>Command / URL</label>
          <Input placeholder="例如：npx -y @modelcontextprotocol/server-filesystem" />
          <button className="agents-add-button agents-create-submit" type="button" onClick={saveDraft}>保存</button>
        </div>
      </Drawer>
    </main>
  );
}
