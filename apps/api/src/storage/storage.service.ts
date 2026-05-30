import { Injectable } from "@nestjs/common";
import { createReadStream } from "node:fs";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ReadStream } from "node:fs";
import { appConfig } from "../config";

function safeFilename(filename: string): string {
  return filename.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 180) || "file";
}

@Injectable()
export class StorageService {
  async saveUpload(input: {
    itemId: string;
    attachmentId: string;
    originalName: string;
    buffer: Buffer;
  }): Promise<string> {
    const dir = path.join(appConfig.uploadDir, input.itemId);
    await mkdir(dir, { recursive: true });
    const filename = `${input.attachmentId}_${safeFilename(input.originalName)}`;
    const absolutePath = path.join(dir, filename);
    await writeFile(absolutePath, input.buffer);
    return path.join(input.itemId, filename);
  }

  async readBuffer(storageKey: string): Promise<Buffer> {
    return readFile(this.resolveStorageKey(storageKey));
  }

  async createReadStream(storageKey: string): Promise<{ stream: ReadStream; size: number }> {
    const absolutePath = this.resolveStorageKey(storageKey);
    const fileStat = await stat(absolutePath);
    return { stream: createReadStream(absolutePath), size: fileStat.size };
  }

  resolveStorageKey(storageKey: string): string {
    const absolutePath = path.resolve(appConfig.uploadDir, storageKey);
    const root = path.resolve(appConfig.uploadDir);
    if (!absolutePath.startsWith(root)) {
      throw new Error("Invalid storage key");
    }
    return absolutePath;
  }
}
