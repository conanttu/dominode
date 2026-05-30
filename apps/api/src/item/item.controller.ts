import {
  Body,
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFiles,
  UseInterceptors
} from "@nestjs/common";
import { FilesInterceptor } from "@nestjs/platform-express";
import { memoryStorage } from "multer";
import type { Response } from "express";
import { appConfig } from "../config";
import { DbService } from "../db/db.service";
import { StorageService } from "../storage/storage.service";
import { ItemService } from "./item.service";
import type { ItemKind, MaterialType, Priority, TaskStatus } from "./item.types";

function parseMetadata(raw: unknown): Record<string, unknown> {
  if (typeof raw !== "string" || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

function parseItemKind(raw: unknown): ItemKind {
  return raw === "task" ? "task" : "material";
}

function parseOptionalTaskStatus(raw: unknown): TaskStatus | undefined {
  if (raw === "todo" || raw === "doing" || raw === "test" || raw === "complete") return raw;
  return undefined;
}

function parseTaskStatus(raw: unknown): TaskStatus {
  return parseOptionalTaskStatus(raw) ?? "todo";
}

function parseMaterialType(raw: unknown): MaterialType | undefined {
  if (raw === "file" || raw === "image" || raw === "link") return raw;
  if (raw === "note") return "note";
  return undefined;
}

function parsePriority(raw: unknown): Priority {
  if (raw === "low" || raw === "high") return raw;
  return "medium";
}

@Controller()
export class ItemController {
  constructor(
    private readonly itemService: ItemService,
    private readonly db: DbService,
    private readonly storage: StorageService
  ) {}

  @Get("healthz")
  health(): { ok: true } {
    return { ok: true };
  }

  @Get("items")
  async listItems(@Query("kind") kind?: string, @Query("type") type?: string, @Query("taskStatus") taskStatus?: string) {
    if (kind === "task") return { items: await this.itemService.listTasks(parseOptionalTaskStatus(taskStatus)) };
    if (kind === "material") return { items: await this.itemService.listMaterials(parseMaterialType(type)) };
    return { items: await this.itemService.listItems() };
  }

  @Get("tasks")
  async listTasks(@Query("status") status?: string) {
    return { items: await this.itemService.listTasks(parseOptionalTaskStatus(status)) };
  }

  @Get("materials")
  async listMaterials(@Query("type") type?: string) {
    return { items: await this.itemService.listMaterials(parseMaterialType(type)) };
  }

  @Get("items/:id")
  async getItem(@Param("id") id: string) {
    return await this.itemService.getItem(id);
  }

  @Post("items")
  @UseInterceptors(FilesInterceptor("files", 12, {
    storage: memoryStorage(),
    limits: { fileSize: appConfig.maxFileBytes }
  }))
  async createItem(
    @UploadedFiles() files: Express.Multer.File[] = [],
    @Body("content") content = "",
    @Body("kind") kind?: string,
    @Body("materialType") materialType?: string,
    @Body("taskStatus") taskStatus?: string,
    @Body("priority") priority?: string,
    @Body("dueAt") dueAt?: string,
    @Body("metadata") metadata?: string
  ) {
    const itemKind = parseItemKind(kind);
    return await this.itemService.create({
      content,
      files,
      itemKind,
      materialType: itemKind === "material" ? parseMaterialType(materialType) ?? null : null,
      taskStatus: itemKind === "task" ? parseTaskStatus(taskStatus) : null,
      priority: itemKind === "task" ? parsePriority(priority) : null,
      dueAt: dueAt || null,
      metadata: parseMetadata(metadata)
    });
  }

  @Patch("tasks/:id/status")
  async updateTaskStatus(@Param("id") id: string, @Body("taskStatus") taskStatus?: string) {
    return await this.itemService.updateTaskStatus(id, parseTaskStatus(taskStatus));
  }

  @Get("attachments/:id/download")
  @Header("Cache-Control", "private, max-age=60")
  async download(@Param("id") id: string, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    const attachment = await this.db.getAttachment(id);
    if (!attachment) throw new NotFoundException("Attachment not found");
    const { stream, size } = await this.storage.createReadStream(attachment.storageKey);
    res.set({
      "Content-Type": attachment.mimeType,
      "Content-Length": String(size),
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(attachment.filename)}`
    });
    return new StreamableFile(stream);
  }
}
