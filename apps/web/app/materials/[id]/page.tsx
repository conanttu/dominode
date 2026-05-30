"use client";

import {
  ClockCircleOutlined,
  DownloadOutlined,
  FileOutlined,
  FileTextOutlined,
  LinkOutlined,
  PaperClipOutlined,
  PictureOutlined
} from "@ant-design/icons";
import { Card, Empty, List, Skeleton, Tag, Typography, message } from "antd";
import { useParams } from "next/navigation";
import type { ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";
import { attachmentDownloadUrl, getItem } from "../../../lib/api";
import type { ItemDetail, MaterialType } from "../../../lib/types";

const typeLabel: Record<MaterialType, string> = {
  note: "笔记",
  file: "文件",
  image: "图片",
  link: "链接"
};

function formatFullDate(value: string): string {
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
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

function contentText(item: ItemDetail): string {
  return item.contentText || "没有直接输入文字。";
}

export default function MaterialDetailPage() {
  const params = useParams<{ id: string }>();
  const [item, setItem] = useState<ItemDetail | null>(null);
  const [loading, setLoading] = useState(true);

  const materialType = useMemo<MaterialType>(() => item?.materialType ?? "note", [item]);

  useEffect(() => {
    let mounted = true;

    async function load() {
      if (!params.id) return;
      setLoading(true);
      try {
        const detail = await getItem(params.id);
        if (detail.itemKind !== "material") {
          message.error("这个内容不是物料。");
          if (mounted) setItem(null);
          return;
        }
        if (mounted) setItem(detail);
      } catch (error) {
        message.error(error instanceof Error ? error.message : "加载物料详情失败");
      } finally {
        if (mounted) setLoading(false);
      }
    }

    void load();
    return () => {
      mounted = false;
    };
  }, [params.id]);

  return (
    <main className="page-frame material-detail-page">
      <section className="material-detail-header">
        <div className="material-detail-title-row">
          <div>
            <span className="page-kicker">Material detail</span>
            <Typography.Title className="page-title">{item?.title ?? "物料详情"}</Typography.Title>
          </div>
          {item ? (
            <span className={`material-detail-type material-icon-${materialType}`}>
              {materialIcon(materialType)} {typeLabel[materialType]}
            </span>
          ) : null}
        </div>
      </section>

      {loading ? (
        <Card className="material-detail-loading">
          <Skeleton active paragraph={{ rows: 10 }} />
        </Card>
      ) : null}

      {!loading && !item ? (
        <Card className="material-detail-empty">
          <Empty description="没有找到这个物料。" />
        </Card>
      ) : null}

      {!loading && item ? (
        <section className="material-detail-shell">
          <section className="material-detail-main">
            <Card className="material-detail-card" title="原始输入">
              <Typography.Paragraph className="material-detail-text">{contentText(item)}</Typography.Paragraph>
            </Card>

            <Card className="material-detail-card" title="分析内容">
              {item.summary ? (
                <div className="material-detail-summary">
                  <strong>摘要</strong>
                  <p>{item.summary}</p>
                </div>
              ) : null}
              {item.bodyText ? (
                <Typography.Paragraph className="material-detail-text">{item.bodyText}</Typography.Paragraph>
              ) : null}
              {!item.summary && !item.bodyText ? (
                <Typography.Paragraph className="material-detail-text">还没有生成分析内容。</Typography.Paragraph>
              ) : null}
            </Card>
          </section>

          <aside className="material-detail-side">
            <Card className="material-detail-card material-detail-info" title="信息">
              <div className="material-detail-info-list">
                <span><ClockCircleOutlined /> {formatFullDate(item.createdAt)}</span>
                <span><PaperClipOutlined /> {item.attachments.length} 个附件</span>
              </div>
              <div className="material-detail-tags">
                {item.tags.length ? item.tags.map((tag) => <Tag key={tag}>{tag}</Tag>) : <span className="material-detail-muted">无标签</span>}
              </div>
            </Card>

            <Card className="material-detail-card" title="附件">
              <List
                dataSource={item.attachments}
                locale={{ emptyText: "没有附件" }}
                renderItem={(attachment) => (
                  <List.Item actions={[<a key="download" href={attachmentDownloadUrl(attachment.id)} target="_blank"><DownloadOutlined /> 下载</a>]}> 
                    <List.Item.Meta
                      avatar={<FileOutlined />}
                      title={attachment.filename}
                      description={`${attachment.mimeType} · ${(attachment.size / 1024).toFixed(1)} KB`}
                    />
                    {attachment.extractedText ? (
                      <Typography.Paragraph className="material-detail-extracted" ellipsis={{ rows: 3 }}>
                        {attachment.extractedText}
                      </Typography.Paragraph>
                    ) : null}
                  </List.Item>
                )}
              />
            </Card>

          </aside>
        </section>
      ) : null}
    </main>
  );
}
