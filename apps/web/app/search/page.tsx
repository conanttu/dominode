"use client";

import {
  AppstoreOutlined,
  ArrowRightOutlined,
  ClockCircleOutlined,
  DatabaseOutlined,
  FileOutlined,
  PaperClipOutlined,
  SearchOutlined,
  SendOutlined
} from "@ant-design/icons";
import { Card, Drawer, Empty, Input, List, Skeleton, Space, Tag, Typography, message } from "antd";
import Link from "next/link";
import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import { attachmentDownloadUrl, getItem, searchMemory } from "../../lib/api";
import type { ItemDetail, SearchResponse } from "../../lib/types";

type SearchHit = SearchResponse["results"][number];

const SEARCH_STATE_KEY = "dominode:search-state:v1";

type StoredSearchState = {
  query: string;
  response: SearchResponse;
};

function scoreLabel(score: number): string {
  const normalized = Math.max(0, Math.min(score, 1));
  return `${Math.round(normalized * 100)}%`;
}

function kindLabel(kind?: string | null): string {
  return kind === "task" ? "任务" : "资料";
}

function statusLabel(status?: string | null): string | null {
  if (!status) return null;
  const labels: Record<string, string> = { todo: "待办", doing: "进行中", test: "验证", complete: "完成" };
  return labels[status] ?? status;
}

function materialLabel(type?: string | null): string | null {
  if (!type) return null;
  const labels: Record<string, string> = { note: "笔记", file: "文件", image: "图片", link: "链接" };
  return labels[type] ?? type;
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(value));
}

function formatFullDate(value: string): string {
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(value));
}

function secondaryLabel(hit: SearchHit): string | null {
  if (hit.itemKind === "task") {
    return statusLabel(hit.taskStatus);
  }
  return materialLabel(hit.materialType);
}

function detailSecondaryLabel(item: ItemDetail): string | null {
  if (item.itemKind === "task") {
    return statusLabel(item.taskStatus);
  }
  return materialLabel(item.materialType);
}

function previewText(hit: SearchHit): string | null {
  return hit.summary;
}

function detailContent(item: ItemDetail): string {
  if (item.itemKind === "task") {
    return item.bodyText || item.summary || item.contentText || "没有可展示内容。";
  }
  return item.bodyText || item.contentText || item.summary || "没有可展示内容。";
}

function readStoredSearch(): StoredSearchState | null {
  try {
    const raw = window.sessionStorage.getItem(SEARCH_STATE_KEY);
    return raw ? JSON.parse(raw) as StoredSearchState : null;
  } catch {
    return null;
  }
}

function writeStoredSearch(state: StoredSearchState) {
  try {
    window.sessionStorage.setItem(SEARCH_STATE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage failures; search still works without restore.
  }
}

function syncSearchUrl(query: string) {
  const nextUrl = query ? `/search?q=${encodeURIComponent(query)}` : "/search";
  window.history.replaceState(null, "", nextUrl);
}

export default function SearchPage() {
  const [query, setQuery] = useState("");
  const [lastQuery, setLastQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<SearchResponse | null>(null);
  const [activeHit, setActiveHit] = useState<SearchHit | null>(null);
  const [selected, setSelected] = useState<ItemDetail | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);

  async function submit(nextQuery = query, options: { syncUrl?: boolean } = {}) {
    const clean = nextQuery.trim();
    if (!clean) {
      message.warning("请输入搜索内容。");
      return;
    }

    const shouldSyncUrl = options.syncUrl ?? true;
    setQuery(clean);
    setLastQuery(clean);
    setLoading(true);
    if (shouldSyncUrl) {
      syncSearchUrl(clean);
    }
    try {
      const nextResponse = await searchMemory(clean, 3);
      setResponse(nextResponse);
      writeStoredSearch({ query: clean, response: nextResponse });
    } catch (error) {
      message.error(error instanceof Error ? error.message : "搜索失败");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const urlQuery = new URLSearchParams(window.location.search).get("q")?.trim() ?? "";
    const stored = readStoredSearch();

    if (urlQuery && stored?.query === urlQuery) {
      setQuery(stored.query);
      setLastQuery(stored.query);
      setResponse(stored.response);
      return;
    }

    if (urlQuery) {
      void submit(urlQuery, { syncUrl: false });
      return;
    }

    if (stored) {
      setQuery(stored.query);
      setLastQuery(stored.query);
      setResponse(stored.response);
      syncSearchUrl(stored.query);
    }
  }, []);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submit();
  }

  async function openDetail(hit: SearchHit) {
    setActiveHit(hit);
    setSelected(null);
    setDrawerOpen(true);
    setDetailLoading(true);
    try {
      setSelected(await getItem(hit.itemId));
    } catch (error) {
      message.error(error instanceof Error ? error.message : "加载详情失败");
    } finally {
      setDetailLoading(false);
    }
  }

  const topResults = response?.results.slice(0, 3) ?? [];
  const searchText = lastQuery || query.trim();
  const visibleDetailTags = selected?.tags.slice(0, 3) ?? [];
  const hiddenDetailTagCount = selected ? Math.max(selected.tags.length - visibleDetailTags.length, 0) : 0;
  const headline = loading
    ? `正在搜索「${searchText || "..."}」`
    : response
      ? searchText
        ? `「${searchText}」`
        : ``
      : "";

  return (
    <main className="page-frame search-page search-v5">
      <section className="search-hero">
        <div className="search-hero-copy">
          <span className="page-kicker">Semantic search</span>
          <Typography.Title className="page-title">Search</Typography.Title>
        </div>
        <form className="search-command" onSubmit={handleSubmit}>
          <Input
            className="search-main-input"
            prefix={<SearchOutlined />}
            allowClear
            placeholder="搜索任务、资料、附件内容，例如：上周的设计反馈"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <button className="search-submit-button" type="submit" disabled={loading} aria-label="搜索">
            <SendOutlined />
            <span>搜索</span>
          </button>
        </form>
      </section>

      <section className="search-shell">
        <section className="search-results-panel">
          <div className="search-results-head">
            <div>
              {headline ? <p>{headline}</p> : null}
            </div>
          </div>

          {loading ? (
            <div className="search-loading-card">
              <Skeleton active paragraph={{ rows: 6 }} />
            </div>
          ) : null}

          {!loading && !response ? (
            <div className="search-empty-card">
              <Empty description="先输入一个问题或关键词开始搜索。" />
            </div>
          ) : null}

          {!loading && response && topResults.length === 0 ? (
            <div className="search-empty-card">
              <Empty description="没有找到匹配内容，换个关键词再试试。" />
            </div>
          ) : null}

          {!loading && topResults.length > 0 ? (
            <div className="search-results-list">
              {topResults.map((result) => {
                const secondary = secondaryLabel(result);
                const preview = previewText(result);

                return (
                  <button key={result.chunkId} type="button" className={`search-result-card search-result-${result.itemKind}`} onClick={() => void openDetail(result)}>
                    <span className="search-result-card-main">
                      <span className="search-result-card-head">
                        <span className="search-result-title-wrap">
                          <span className="search-result-icon">
                            {result.itemKind === "task" ? <AppstoreOutlined /> : <DatabaseOutlined />}
                          </span>
                          <span className="search-result-title">{result.title}</span>
                        </span>
                        <span className="search-result-meta">
                          <span className="search-kind-chip">{kindLabel(result.itemKind)}</span>
                          {secondary ? <span className="search-subtype-chip">{secondary}</span> : null}
                          <span className="search-score-chip">{scoreLabel(result.score)}</span>
                        </span>
                      </span>
                      {preview ? <span className="search-result-preview">{preview}</span> : null}
                      <span className="search-result-foot">
                        <span><ClockCircleOutlined /> {formatDate(result.createdAt)}</span>
                        <span><PaperClipOutlined /> {result.attachments.length} 个附件</span>
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </section>
      </section>

      <Drawer
        className="detail-drawer search-detail-drawer"
        title={selected?.title ?? activeHit?.title ?? "结果详情"}
        width={640}
        open={drawerOpen}
        onClose={() => {
          setDrawerOpen(false);
          setSelected(null);
          setActiveHit(null);
          setDetailLoading(false);
        }}
      >
        {detailLoading ? (
          <Skeleton active paragraph={{ rows: 8 }} />
        ) : selected ? (
          <Space direction="vertical" size="large" style={{ width: "100%" }}>
            <div className="search-detail-meta">
              <span>{kindLabel(selected.itemKind)}</span>
              {detailSecondaryLabel(selected) ? <span>{detailSecondaryLabel(selected)}</span> : null}
              <span>{formatFullDate(selected.createdAt)}</span>
              {visibleDetailTags.map((tag) => <Tag key={tag}>{tag}</Tag>)}
              {hiddenDetailTagCount > 0 ? <Tag>+{hiddenDetailTagCount}</Tag> : null}
            </div>

            {selected.itemKind === "material" ? (
              <Link className="search-detail-open-material" href={`/materials/${selected.id}`}>
                打开完整物料 <ArrowRightOutlined />
              </Link>
            ) : null}

            {activeHit?.highlights?.length ? (
              <Card type="inner" title="相关内容">
                <Space direction="vertical" size="small" style={{ width: "100%" }}>
                  {activeHit.highlights.map((highlight) => (
                    <Typography.Paragraph key={highlight} style={{ marginBottom: 0, whiteSpace: "pre-wrap" }}>
                      {highlight}
                    </Typography.Paragraph>
                  ))}
                </Space>
              </Card>
            ) : null}

            <Card type="inner" title={selected.itemKind === "task" ? "任务内容" : "内容"}>
              <Typography.Paragraph style={{ whiteSpace: "pre-wrap" }}>{detailContent(selected)}</Typography.Paragraph>
            </Card>

            {selected.itemKind === "task" && selected.suggestions.length ? (
              <Card type="inner" title="参考建议">
                <List dataSource={selected.suggestions} renderItem={(item) => <List.Item>{item}</List.Item>} />
              </Card>
            ) : null}

            {selected.attachments.length ? (
              <Card type="inner" title="附件">
                <List
                  dataSource={selected.attachments}
                  renderItem={(attachment) => (
                    <List.Item actions={[<a key="download" href={attachmentDownloadUrl(attachment.id)} target="_blank">下载</a>]}>
                      <List.Item.Meta
                        avatar={<FileOutlined />}
                        title={attachment.filename}
                        description={`${attachment.mimeType} · ${(attachment.size / 1024).toFixed(1)} KB`}
                      />
                      {attachment.extractedText ? <Typography.Text type="secondary">已抽取 {attachment.extractedText.length} 字</Typography.Text> : null}
                    </List.Item>
                  )}
                />
              </Card>
            ) : null}
          </Space>
        ) : (
          <div className="search-empty-card search-detail-empty">
            <Empty description="点击任意结果查看详情。" />
          </div>
        )}
      </Drawer>
    </main>
  );
}
