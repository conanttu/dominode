"use client";

import {
  ClockCircleOutlined,
  DatabaseOutlined,
  FileOutlined,
  FileTextOutlined,
  LinkOutlined,
  PaperClipOutlined,
  PictureOutlined,
  ReloadOutlined,
  SearchOutlined
} from "@ant-design/icons";
import { Card, Empty, Input, Skeleton, Typography, message } from "antd";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";
import { listMaterials } from "../../lib/api";
import type { ItemDetail, MaterialType } from "../../lib/types";

type MaterialFilter = MaterialType | "all";

type FilterItem = {
  label: string;
  value: MaterialFilter;
  description: string;
};

const FILTERS: FilterItem[] = [
  { label: "全部", value: "all", description: "所有资料" },
  { label: "笔记", value: "note", description: "想法、摘录、会议记录" },
  { label: "文件", value: "file", description: "PDF、文档、表格" },
  { label: "图片", value: "image", description: "截图、设计稿、照片" },
  { label: "链接", value: "link", description: "网页、参考资料" }
];

const typeLabel: Record<MaterialType, string> = {
  note: "笔记",
  file: "文件",
  image: "图片",
  link: "链接"
};

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(value));
}

function materialIcon(type: MaterialType): ReactNode {
  if (type === "file") return <FileOutlined />;
  if (type === "image") return <PictureOutlined />;
  if (type === "link") return <LinkOutlined />;
  return <FileTextOutlined />;
}

function materialPreview(item: ItemDetail): string {
  return item.summary || item.bodyText || item.contentText || "附件资料，等待文本抽取。";
}

function matchesQuery(item: ItemDetail, query: string): boolean {
  const clean = query.trim().toLowerCase();
  if (!clean) return true;
  const text = [
    item.title,
    item.summary,
    item.bodyText,
    item.contentText,
    item.materialType ? typeLabel[item.materialType] : "",
    ...item.tags,
    ...item.attachments.map((attachment) => attachment.filename)
  ].filter(Boolean).join(" ").toLowerCase();
  return text.includes(clean);
}

export default function MaterialsPage() {
  const router = useRouter();
  const [filter, setFilter] = useState<MaterialFilter>("all");
  const [items, setItems] = useState<ItemDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");

  async function load(nextFilter = filter) {
    setLoading(true);
    try {
      setItems(await listMaterials(nextFilter));
    } catch (error) {
      message.error(error instanceof Error ? error.message : "加载物料失败");
    } finally {
      setLoading(false);
    }
  }

  function openDetail(item: ItemDetail) {
    router.push(`/materials/${item.id}`);
  }

  useEffect(() => {
    void load(filter);
    const handler = () => void load(filter);
    window.addEventListener("dominode:item-created", handler);
    return () => window.removeEventListener("dominode:item-created", handler);
  }, [filter]);

  const filteredItems = useMemo(() => items.filter((item) => matchesQuery(item, query)), [items, query]);

  const libraryStats = useMemo(() => {
    const tagSet = new Set(items.flatMap((item) => item.tags));
    const typeSet = new Set(items.map((item) => item.materialType ?? "note"));
    return [
      { label: "资料", value: items.length },
      { label: "类型", value: typeSet.size },
      { label: "附件", value: items.reduce((sum, item) => sum + item.attachments.length, 0) },
      { label: "标签", value: tagSet.size }
    ];
  }, [items]);

  const typeCounts = useMemo(() => {
    return items.reduce<Record<MaterialFilter, number>>((acc, item) => {
      acc.all += 1;
      acc[item.materialType ?? "note"] += 1;
      return acc;
    }, { all: 0, note: 0, file: 0, image: 0, link: 0 });
  }, [items]);

  const recentItem = filteredItems[0] ?? null;

  return (
    <main className="page-frame materials-page materials-v2">
      <section className="materials-header">
        <div>
          <span className="page-kicker">Resource library</span>
          <Typography.Title className="page-title">Materials</Typography.Title>
        </div>
        <div className="materials-header-actions">
          <Input
            className="materials-search"
            prefix={<SearchOutlined />}
            allowClear
            placeholder="搜索标题、标签、附件"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <button className="materials-refresh-icon" type="button" onClick={() => void load()} aria-label="刷新">
            <ReloadOutlined spin={loading} />
          </button>
        </div>
      </section>

      <section className="materials-shell">
        <aside className="materials-sidebar-panel">
          <div className="materials-side-section">
            <div className="materials-side-title">类型</div>
            <div className="materials-filter-list">
              {FILTERS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  className={filter === item.value ? "materials-filter-button is-active" : "materials-filter-button"}
                  onClick={() => setFilter(item.value)}
                >
                  <span className={`materials-filter-icon materials-filter-icon-${item.value}`}>
                    {item.value === "all" ? <DatabaseOutlined /> : materialIcon(item.value)}
                  </span>
                  <span className="materials-filter-copy">
                    <strong>{item.label}</strong>
                    <small>{item.description}</small>
                  </span>
                  <span className="materials-filter-count">{typeCounts[item.value]}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="materials-side-section materials-stats-panel">
            <div className="materials-side-title">概览</div>
            <div className="materials-stat-grid">
              {libraryStats.map((stat) => (
                <div className="materials-stat" key={stat.label}>
                  <strong>{stat.value}</strong>
                  <span>{stat.label}</span>
                </div>
              ))}
            </div>
          </div>
        </aside>

        <section className="materials-main-panel">
          <div className="materials-main-head">
            <div>
              <Typography.Title level={3}>资料列表</Typography.Title>
              <p>{filteredItems.length} 条资料 · {filter === "all" ? "全部类型" : typeLabel[filter]}</p>
            </div>
            {recentItem ? (
              <button className="materials-recent-card" type="button" onClick={() => openDetail(recentItem)}>
                <span>最近</span>
                <strong>{recentItem.title}</strong>
              </button>
            ) : null}
          </div>

          {loading ? (
            <Card className="materials-loading-card">
              <Skeleton active paragraph={{ rows: 8 }} />
            </Card>
          ) : null}

          {!loading && filteredItems.length === 0 ? (
            <Card className="materials-empty-card">
              <Empty description={query ? "没有匹配的物料。" : "还没有物料，点击右侧 + 新增第一条资料。"} />
            </Card>
          ) : null}

          {!loading && filteredItems.length > 0 ? (
            <>
              <div className="materials-table-head">
                <span>资料</span>
                <span>属性</span>
              </div>
              <div className="materials-list">
                {filteredItems.map((item) => {
                  const type = item.materialType ?? "note";
                  const visibleTags = item.tags.slice(0, 3);
                  const hiddenTagCount = Math.max(item.tags.length - visibleTags.length, 0);

                  return (
                    <button key={item.id} type="button" className={`materials-row material-row-${type}`} onClick={() => openDetail(item)}>
                      <span className={`materials-row-icon material-icon-${type}`}>{materialIcon(type)}</span>
                      <span className="materials-row-body">
                        <span className="materials-row-title">{item.title}</span>
                        <span className="materials-row-preview">{materialPreview(item)}</span>
                        <span className="materials-row-tags">
                          {visibleTags.map((tag) => <span className="soft-tag" key={tag}>{tag}</span>)}
                          {hiddenTagCount > 0 ? <span className="soft-tag">+{hiddenTagCount}</span> : null}
                          {item.tags.length === 0 ? <span className="soft-tag soft-tag-empty">无标签</span> : null}
                        </span>
                      </span>
                      <span className="materials-row-meta">
                        <span className="materials-row-type">{typeLabel[type]}</span>
                        <span className="materials-row-attachments"><PaperClipOutlined /> {item.attachments.length}</span>
                        <span className="materials-row-date"><ClockCircleOutlined /> {formatDate(item.createdAt)}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          ) : null}
        </section>
      </section>

    </main>
  );
}
