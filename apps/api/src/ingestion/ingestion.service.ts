import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { Job, Queue, Worker } from "bullmq";
import IORedis from "ioredis";
import pdfParse from "pdf-parse";
import { randomUUID } from "node:crypto";
import { appConfig } from "../config";
import { AiService } from "../ai/ai.service";
import { DbService } from "../db/db.service";
import { StorageService } from "../storage/storage.service";
import type { Attachment } from "../item/item.types";

type IngestionJob = {
  itemId: string;
};

type TextBlock = {
  attachmentId?: string | null;
  content: string;
  metadata?: Record<string, unknown>;
};

const logger = new Logger("IngestionService");
const QUEUE_NAME = "item-ingestion";

function chunkText(block: TextBlock, chunkSize = 1800, overlap = 240): TextBlock[] {
  const content = block.content.trim();
  if (!content) return [];
  if (content.length <= chunkSize) return [block];

  const chunks: TextBlock[] = [];
  let start = 0;
  while (start < content.length) {
    const end = Math.min(start + chunkSize, content.length);
    chunks.push({
      attachmentId: block.attachmentId,
      content: content.slice(start, end),
      metadata: block.metadata
    });
    if (end === content.length) break;
    start = Math.max(0, end - overlap);
  }
  return chunks;
}

function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

function isPlainText(attachment: Attachment): boolean {
  const mime = attachment.mimeType.toLowerCase();
  const name = attachment.filename.toLowerCase();
  return mime.startsWith("text/") || [".md", ".markdown", ".json", ".csv", ".log"].some((suffix) => name.endsWith(suffix));
}

@Injectable()
export class IngestionService implements OnModuleInit, OnModuleDestroy {
  private queueConnection?: IORedis;
  private workerConnection?: IORedis;
  private queue?: Queue<IngestionJob>;
  private worker?: Worker<IngestionJob>;

  constructor(
    private readonly db: DbService,
    private readonly storage: StorageService,
    private readonly ai: AiService
  ) {}

  onModuleInit(): void {
    this.queueConnection = new IORedis(appConfig.redisUrl, { maxRetriesPerRequest: null });
    this.workerConnection = new IORedis(appConfig.redisUrl, { maxRetriesPerRequest: null });
    this.queue = new Queue<IngestionJob>(QUEUE_NAME, { connection: this.queueConnection });
    this.worker = new Worker<IngestionJob>(QUEUE_NAME, (job) => this.process(job), {
      connection: this.workerConnection,
      concurrency: 2
    });

    this.worker.on("failed", (job, error) => {
      logger.error(`Ingestion job ${job?.id ?? "unknown"} failed: ${error.message}`, error.stack);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await this.workerConnection?.quit();
    await this.queueConnection?.quit();
  }

  async enqueue(itemId: string): Promise<void> {
    if (!this.queue) throw new Error("Ingestion queue is not ready");
    await this.queue.add("index-item", { itemId }, {
      attempts: 2,
      backoff: { type: "exponential", delay: 3000 },
      removeOnComplete: { count: 100 },
      removeOnFail: { count: 100 }
    });
  }

  private async process(job: Job<IngestionJob>): Promise<void> {
    const { itemId } = job.data;
    const item = await this.db.getItem(itemId);
    if (!item) return;

    try {
      await this.db.markItemStatus(itemId, "processing");
      const blocks: TextBlock[] = [];
      if (item.contentText.trim()) {
        blocks.push({ content: item.contentText, metadata: { source: "item" } });
      }

      for (const attachment of item.attachments) {
        const extractedText = await this.extractAttachmentText(attachment);
        if (extractedText) {
          await this.db.updateAttachmentExtractedText(attachment.id, extractedText);
          blocks.push({
            attachmentId: attachment.id,
            content: extractedText,
            metadata: { source: "attachment", filename: attachment.filename, mimeType: attachment.mimeType }
          });
        } else {
          blocks.push({
            attachmentId: attachment.id,
            content: `附件：${attachment.filename}\n类型：${attachment.mimeType}\n大小：${attachment.size} bytes`,
            metadata: { source: "attachment-metadata", filename: attachment.filename, mimeType: attachment.mimeType }
          });
        }
      }

      const chunked = blocks.flatMap((block) => chunkText(block));
      await this.db.clearChunks(itemId);

      if (chunked.length > 0) {
        const embeddings = await this.ai.embedDocuments(chunked.map((chunk) => chunk.content));
        await this.db.insertChunks(chunked.map((chunk, index) => ({
          id: randomUUID(),
          itemId,
          attachmentId: chunk.attachmentId ?? null,
          content: chunk.content,
          embedding: embeddings[index],
          chunkIndex: index,
          tokenCount: estimateTokens(chunk.content),
          metadata: chunk.metadata
        })));
      }

      const combinedText = blocks.map((block) => block.content).join("\n\n");
      const analysis = await this.ai.analyzeItem(item.itemKind, combinedText || item.contentText, item.attachments.map((attachment) => attachment.filename));
      await this.db.updateItemAnalysis({
        itemId,
        title: analysis.title,
        bodyText: analysis.bodyText,
        summary: analysis.summary,
        tags: analysis.tags,
        suggestions: analysis.suggestions,
        status: "indexed"
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.db.markItemStatus(itemId, "failed", message);
      throw error;
    }
  }

  private async extractAttachmentText(attachment: Attachment): Promise<string> {
    const buffer = await this.storage.readBuffer(attachment.storageKey);
    const mime = attachment.mimeType.toLowerCase();
    const filename = attachment.filename.toLowerCase();

    if (isPlainText(attachment)) {
      return buffer.toString("utf8").slice(0, 200_000);
    }

    if (mime === "application/pdf" || filename.endsWith(".pdf")) {
      const parsed = await pdfParse(buffer);
      return parsed.text.slice(0, 200_000);
    }

    // Keep binary formats stored-only for now; OCR and Office parsing can be added later.
    return "";
  }
}
