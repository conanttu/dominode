export type ItemStatus = "processing" | "indexed" | "failed";
export type ItemKind = "material" | "task";
export type TaskStatus = "todo" | "doing" | "test" | "complete";
export type MaterialType = "note" | "file" | "image" | "link";
export type Priority = "low" | "medium" | "high";

export type ItemRecord = {
  id: string;
  itemKind: ItemKind;
  title: string;
  contentText: string;
  bodyText: string | null;
  summary: string | null;
  status: ItemStatus;
  taskStatus: TaskStatus | null;
  materialType: MaterialType | null;
  priority: Priority | null;
  dueAt: string | null;
  tags: string[];
  suggestions: string[];
  metadata: Record<string, unknown>;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
};

export type Attachment = {
  id: string;
  itemId: string;
  filename: string;
  mimeType: string;
  size: number;
  storageKey: string;
  extractedText: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
};

export type ItemDetail = ItemRecord & {
  attachments: Attachment[];
};
