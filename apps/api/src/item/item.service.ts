import { Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { DbService } from "../db/db.service";
import { IngestionService } from "../ingestion/ingestion.service";
import { StorageService } from "../storage/storage.service";
import type { ItemDetail, ItemKind, MaterialType, Priority, TaskStatus } from "./item.types";

const MATERIAL_TYPES = new Set<MaterialType>(["note", "file", "image", "link"]);

function initialTitle(content: string, fileCount: number): string {
  const compact = content.replace(/\s+/g, " ").trim();
  if (compact) return compact.slice(0, 56);
  return fileCount > 0 ? `${fileCount} 个附件` : "未命名记录";
}

function hasLink(content: string): boolean {
  return /\bhttps?:\/\/\S+/i.test(content) || /\bwww\.\S+/i.test(content);
}

function inferMaterialType(content: string, files: Express.Multer.File[], requested?: MaterialType | null): MaterialType {
  if (files.length > 0 && files.every((file) => file.mimetype?.startsWith("image/"))) return "image";
  if (files.length > 0) return "file";
  if (hasLink(content)) return "link";
  return requested && MATERIAL_TYPES.has(requested) ? requested : "note";
}

@Injectable()
export class ItemService {
  constructor(
    private readonly db: DbService,
    private readonly storage: StorageService,
    private readonly ingestion: IngestionService
  ) {}

  async create(input: {
    content: string;
    files: Express.Multer.File[];
    itemKind?: ItemKind;
    materialType?: MaterialType | null;
    taskStatus?: TaskStatus | null;
    priority?: Priority | null;
    dueAt?: string | null;
    metadata?: Record<string, unknown>;
  }): Promise<ItemDetail> {
    const itemId = randomUUID();
    const itemKind = input.itemKind ?? "material";
    const materialType = itemKind === "material" ? inferMaterialType(input.content, input.files, input.materialType) : null;

    await this.db.createItem({
      id: itemId,
      title: initialTitle(input.content, input.files.length),
      contentText: input.content,
      itemKind,
      materialType,
      taskStatus: itemKind === "task" ? input.taskStatus ?? "todo" : null,
      priority: itemKind === "task" ? input.priority ?? "medium" : null,
      dueAt: input.dueAt ?? null,
      metadata: input.metadata
    });

    for (const file of input.files) {
      const attachmentId = randomUUID();
      const storageKey = await this.storage.saveUpload({
        itemId,
        attachmentId,
        originalName: file.originalname,
        buffer: file.buffer
      });
      await this.db.createAttachment({
        id: attachmentId,
        itemId,
        filename: file.originalname,
        mimeType: file.mimetype || "application/octet-stream",
        size: file.size,
        storageKey,
        metadata: { encoding: file.encoding }
      });
    }

    await this.ingestion.enqueue(itemId);
    const created = await this.db.getItem(itemId);
    if (!created) throw new Error("Created item was not found");
    return created;
  }

  async listItems(): Promise<ItemDetail[]> {
    return this.db.listItems();
  }

  async listTasks(taskStatus?: TaskStatus): Promise<ItemDetail[]> {
    return this.db.listItems({ itemKind: "task", taskStatus });
  }

  async listMaterials(materialType?: MaterialType): Promise<ItemDetail[]> {
    return this.db.listItems({ itemKind: "material", materialType });
  }

  async getItem(itemId: string): Promise<ItemDetail> {
    const item = await this.db.getItem(itemId);
    if (!item) throw new NotFoundException("Item not found");
    return item;
  }

  async updateTaskStatus(itemId: string, taskStatus: TaskStatus): Promise<ItemDetail> {
    const item = await this.db.updateTaskStatus(itemId, taskStatus);
    if (!item) throw new NotFoundException("Task not found");
    return item;
  }
}
