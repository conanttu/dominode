import type { ItemKind, TaskStatus, MaterialType } from "../item/item.types";

export type SearchHit = {
  itemId: string;
  chunkId: string;
  title: string;
  itemKind: ItemKind;
  taskStatus: TaskStatus | null;
  materialType: MaterialType | null;
  summary: string | null;
  content: string;
  score: number;
  createdAt: string;
  attachmentId: string | null;
};
