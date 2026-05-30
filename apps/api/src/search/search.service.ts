import { Injectable } from "@nestjs/common";
import { AiService } from "../ai/ai.service";
import { DbService } from "../db/db.service";
import type { SearchHit } from "./search.types";

type MergedHit = SearchHit & {
  highlights: string[];
};

function snippet(content: string, query: string): string {
  const compact = content.replace(/\s+/g, " ").trim();
  if (!query.trim()) return compact.slice(0, 240);

  const firstTerm = query.toLowerCase().split(/\s+/).find(Boolean);
  const index = firstTerm ? compact.toLowerCase().indexOf(firstTerm) : -1;
  if (index < 0) return compact.slice(0, 240);
  const start = Math.max(0, index - 80);
  const end = Math.min(compact.length, index + 180);
  return `${start > 0 ? "..." : ""}${compact.slice(start, end)}${end < compact.length ? "..." : ""}`;
}

function mergeHits(query: string, vectorHits: SearchHit[], textHits: SearchHit[], limit: number): MergedHit[] {
  const byChunk = new Map<string, MergedHit>();

  for (const hit of vectorHits) {
    byChunk.set(hit.chunkId, {
      ...hit,
      score: hit.score * 0.75,
      highlights: [snippet(hit.content, query)]
    });
  }

  for (const hit of textHits) {
    const existing = byChunk.get(hit.chunkId);
    if (existing) {
      existing.score += Math.max(0.05, hit.score) * 0.25;
      existing.highlights = Array.from(new Set([...existing.highlights, snippet(hit.content, query)]));
    } else {
      byChunk.set(hit.chunkId, {
        ...hit,
        score: Math.max(0.05, hit.score) * 0.25,
        highlights: [snippet(hit.content, query)]
      });
    }
  }

  return [...byChunk.values()].sort((a, b) => b.score - a.score).slice(0, limit);
}

@Injectable()
export class SearchService {
  constructor(
    private readonly db: DbService,
    private readonly ai: AiService
  ) {}

  async search(query: string, limit = 8) {
    const cleanQuery = query.trim();
    if (!cleanQuery) {
      return { answer: "请输入要搜索的内容。", suggestions: ["搜索项目名称", "搜索附件内容", "搜索时间或主题"], results: [] };
    }

    const embedding = await this.ai.embedQuery(cleanQuery);
    const [vectorHits, textHits] = await Promise.all([
      this.db.vectorSearch(embedding, limit * 3),
      this.db.textSearch(cleanQuery, limit * 3)
    ]);
    const merged = mergeHits(cleanQuery, vectorHits, textHits, limit);
    const items = await this.db.getItemsByIds(Array.from(new Set(merged.map((hit) => hit.itemId))));
    const itemById = new Map(items.map((item) => [item.id, item]));
    const answer = await this.ai.answerSearch(cleanQuery, merged);

    return {
      ...answer,
      results: merged.map((hit) => {
        const item = itemById.get(hit.itemId);
        return {
          itemId: hit.itemId,
          chunkId: hit.chunkId,
          itemKind: hit.itemKind,
          taskStatus: hit.taskStatus,
          materialType: hit.materialType,
          title: hit.title,
          summary: hit.summary,
          score: Number(hit.score.toFixed(4)),
          highlights: hit.highlights,
          createdAt: hit.createdAt,
          attachmentId: hit.attachmentId,
          attachments: item?.attachments.map((attachment) => ({
            id: attachment.id,
            filename: attachment.filename,
            mimeType: attachment.mimeType,
            size: attachment.size
          })) ?? []
        };
      })
    };
  }
}
