import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { Pool } from "pg";
import { appConfig } from "../config";
import type { Attachment, ItemDetail, ItemRecord, ItemStatus, ItemKind, MaterialType, Priority, TaskStatus } from "../item/item.types";
import type { SearchHit } from "../search/search.types";

const logger = new Logger("DbService");

function vectorLiteral(values: number[]): string {
  return `[${values.map((value) => Number(value).toFixed(8)).join(",")}]`;
}

function mapItem(row: Record<string, unknown>): ItemRecord {
  return {
    id: String(row.id),
    itemKind: String(row.item_kind ?? "material") as ItemKind,
    title: String(row.title ?? "Untitled"),
    contentText: String(row.content_text ?? ""),
    bodyText: row.body_text ? String(row.body_text) : null,
    summary: row.summary ? String(row.summary) : null,
    status: String(row.status ?? "processing") as ItemStatus,
    taskStatus: row.task_status ? String(row.task_status) as TaskStatus : null,
    materialType: row.material_type ? String(row.material_type) as MaterialType : null,
    priority: row.priority ? String(row.priority) as Priority : null,
    dueAt: row.due_at ? new Date(String(row.due_at)).toISOString() : null,
    tags: Array.isArray(row.tags) ? (row.tags as string[]) : [],
    suggestions: Array.isArray(row.suggestions) ? (row.suggestions as string[]) : [],
    metadata: (row.metadata as Record<string, unknown>) ?? {},
    errorMessage: row.error_message ? String(row.error_message) : null,
    createdAt: new Date(String(row.created_at)).toISOString(),
    updatedAt: new Date(String(row.updated_at)).toISOString()
  };
}

function mapAttachment(row: Record<string, unknown>): Attachment {
  return {
    id: String(row.id),
    itemId: String(row.chat_id),
    filename: String(row.filename),
    mimeType: String(row.mime_type),
    size: Number(row.size),
    storageKey: String(row.storage_key),
    extractedText: row.extracted_text ? String(row.extracted_text) : null,
    metadata: (row.metadata as Record<string, unknown>) ?? {},
    createdAt: new Date(String(row.created_at)).toISOString()
  };
}

@Injectable()
export class DbService implements OnModuleInit, OnModuleDestroy {
  private readonly pool = new Pool({ connectionString: appConfig.databaseUrl });

  async onModuleInit(): Promise<void> {
    await this.waitForDatabase();
    await this.initSchema();
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }

  async query<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
    const result = await this.pool.query(text, params);
    return result.rows as T[];
  }

  async createItem(input: {
    id: string;
    title: string;
    contentText: string;
    itemKind: ItemKind;
    taskStatus?: TaskStatus | null;
    materialType?: MaterialType | null;
    priority?: Priority | null;
    dueAt?: string | null;
    metadata?: Record<string, unknown>;
  }): Promise<ItemRecord> {
    const [row] = await this.query(
      `INSERT INTO chat_items
         (id, item_kind, title, content_text, status, task_status, material_type, priority, due_at, metadata)
       VALUES ($1, $2, $3, $4, 'processing', $5, $6, $7, $8, $9::jsonb)
       RETURNING *`,
      [
        input.id,
        input.itemKind,
        input.title,
        input.contentText,
        input.itemKind === "task" ? input.taskStatus ?? "todo" : null,
        input.itemKind === "material" ? input.materialType ?? "note" : null,
        input.itemKind === "task" ? input.priority ?? "medium" : null,
        input.dueAt ?? null,
        JSON.stringify(input.metadata ?? {})
      ]
    );
    return mapItem(row);
  }

  async createAttachment(input: {
    id: string;
    itemId: string;
    filename: string;
    mimeType: string;
    size: number;
    storageKey: string;
    metadata?: Record<string, unknown>;
  }): Promise<Attachment> {
    const [row] = await this.query(
      `INSERT INTO attachments (id, chat_id, filename, mime_type, size, storage_key, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
       RETURNING *`,
      [
        input.id,
        input.itemId,
        input.filename,
        input.mimeType,
        input.size,
        input.storageKey,
        JSON.stringify(input.metadata ?? {})
      ]
    );
    return mapAttachment(row);
  }

  async listItems(input: { limit?: number; itemKind?: ItemKind; materialType?: MaterialType; taskStatus?: TaskStatus } = {}): Promise<ItemDetail[]> {
    const where: string[] = [];
    const params: unknown[] = [];
    if (input.itemKind) {
      params.push(input.itemKind);
      where.push(`item_kind = $${params.length}`);
    }
    if (input.materialType) {
      params.push(input.materialType);
      where.push(`material_type = $${params.length}`);
    }
    if (input.taskStatus) {
      params.push(input.taskStatus);
      where.push(`task_status = $${params.length}`);
    }
    params.push(input.limit ?? 120);
    const rows = await this.query(
      `SELECT * FROM chat_items
       ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
       ORDER BY created_at DESC
       LIMIT $${params.length}`,
      params
    );
    const items = rows.map(mapItem);
    if (items.length === 0) return [];

    const attachments = await this.query(
      `SELECT * FROM attachments WHERE chat_id = ANY($1::uuid[]) ORDER BY created_at ASC`,
      [items.map((item) => item.id)]
    );
    const attachmentsByItem = new Map<string, Attachment[]>();
    for (const row of attachments) {
      const attachment = mapAttachment(row);
      const current = attachmentsByItem.get(attachment.itemId) ?? [];
      current.push(attachment);
      attachmentsByItem.set(attachment.itemId, current);
    }

    return items.map((item) => ({ ...item, attachments: attachmentsByItem.get(item.id) ?? [] }));
  }

  async getItem(itemId: string): Promise<ItemDetail | null> {
    const rows = await this.query(`SELECT * FROM chat_items WHERE id = $1`, [itemId]);
    if (rows.length === 0) return null;
    const attachments = await this.getAttachments(itemId);
    return { ...mapItem(rows[0]), attachments };
  }

  async getItemsByIds(itemIds: string[]): Promise<ItemDetail[]> {
    if (itemIds.length === 0) return [];
    const rows = await this.query(
      `SELECT * FROM chat_items WHERE id = ANY($1::uuid[])`,
      [itemIds]
    );
    const byId = new Map(rows.map((row) => [String(row.id), mapItem(row)]));
    const attachmentRows = await this.query(
      `SELECT * FROM attachments WHERE chat_id = ANY($1::uuid[]) ORDER BY created_at ASC`,
      [itemIds]
    );
    const attachmentsByItem = new Map<string, Attachment[]>();
    for (const row of attachmentRows) {
      const attachment = mapAttachment(row);
      const current = attachmentsByItem.get(attachment.itemId) ?? [];
      current.push(attachment);
      attachmentsByItem.set(attachment.itemId, current);
    }
    return itemIds
      .map((id) => byId.get(id))
      .filter((item): item is ItemRecord => Boolean(item))
      .map((item) => ({ ...item, attachments: attachmentsByItem.get(item.id) ?? [] }));
  }

  async getAttachments(itemId: string): Promise<Attachment[]> {
    const rows = await this.query(
      `SELECT * FROM attachments WHERE chat_id = $1 ORDER BY created_at ASC`,
      [itemId]
    );
    return rows.map(mapAttachment);
  }

  async getAttachment(attachmentId: string): Promise<Attachment | null> {
    const rows = await this.query(`SELECT * FROM attachments WHERE id = $1`, [attachmentId]);
    return rows[0] ? mapAttachment(rows[0]) : null;
  }

  async updateAttachmentExtractedText(attachmentId: string, extractedText: string): Promise<void> {
    await this.query(
      `UPDATE attachments SET extracted_text = $2 WHERE id = $1`,
      [attachmentId, extractedText]
    );
  }

  async updateItemAnalysis(input: {
    itemId: string;
    title: string;
    bodyText: string;
    summary: string;
    tags: string[];
    suggestions: string[];
    status: ItemStatus;
    errorMessage?: string | null;
  }): Promise<void> {
    await this.query(
      `UPDATE chat_items
       SET title = $2,
           body_text = $3,
           summary = $4,
           tags = $5,
           suggestions = $6,
           status = $7,
           error_message = $8,
           updated_at = now()
       WHERE id = $1`,
      [input.itemId, input.title, input.bodyText, input.summary, input.tags, input.suggestions, input.status, input.errorMessage ?? null]
    );
  }

  async updateTaskStatus(itemId: string, taskStatus: TaskStatus): Promise<ItemDetail | null> {
    await this.query(
      `UPDATE chat_items SET task_status = $2, updated_at = now() WHERE id = $1 AND item_kind = 'task'`,
      [itemId, taskStatus]
    );
    return this.getItem(itemId);
  }

  async markItemStatus(itemId: string, status: ItemStatus, errorMessage?: string): Promise<void> {
    await this.query(
      `UPDATE chat_items SET status = $2, error_message = $3, updated_at = now() WHERE id = $1`,
      [itemId, status, errorMessage ?? null]
    );
  }

  async clearChunks(itemId: string): Promise<void> {
    await this.query(`DELETE FROM chat_chunks WHERE chat_id = $1`, [itemId]);
  }

  async insertChunks(chunks: Array<{
    id: string;
    itemId: string;
    attachmentId?: string | null;
    content: string;
    embedding: number[];
    chunkIndex: number;
    tokenCount: number;
    metadata?: Record<string, unknown>;
  }>): Promise<void> {
    if (chunks.length === 0) return;

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      for (const chunk of chunks) {
        await client.query(
          `INSERT INTO chat_chunks
             (id, chat_id, attachment_id, content, embedding, chunk_index, token_count, metadata)
           VALUES ($1, $2, $3, $4, $5::vector, $6, $7, $8::jsonb)`,
          [
            chunk.id,
            chunk.itemId,
            chunk.attachmentId ?? null,
            chunk.content,
            vectorLiteral(chunk.embedding),
            chunk.chunkIndex,
            chunk.tokenCount,
            JSON.stringify(chunk.metadata ?? {})
          ]
        );
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async vectorSearch(embedding: number[], limit: number): Promise<SearchHit[]> {
    const rows = await this.query(
      `SELECT c.id AS chunk_id,
              c.chat_id,
              c.attachment_id,
              c.content,
              i.item_kind,
              i.task_status,
              i.material_type,
              i.title,
              i.summary,
              i.created_at,
              1 - (c.embedding <=> $1::vector) AS score
       FROM chat_chunks c
       JOIN chat_items i ON i.id = c.chat_id
       WHERE c.embedding IS NOT NULL
       ORDER BY c.embedding <=> $1::vector
       LIMIT $2`,
      [vectorLiteral(embedding), limit]
    );
    return rows.map((row) => ({
      itemId: String(row.chat_id),
      chunkId: String(row.chunk_id),
      title: String(row.title),
      itemKind: String(row.item_kind ?? "material") as ItemKind,
      taskStatus: row.task_status ? String(row.task_status) as TaskStatus : null,
      materialType: row.material_type ? String(row.material_type) as MaterialType : null,
      summary: row.summary ? String(row.summary) : null,
      content: String(row.content),
      score: Number(row.score),
      createdAt: new Date(String(row.created_at)).toISOString(),
      attachmentId: row.attachment_id ? String(row.attachment_id) : null
    }));
  }

  async textSearch(query: string, limit: number): Promise<SearchHit[]> {
    const rows = await this.query(
      `WITH q AS (SELECT plainto_tsquery('simple', $1) AS query)
       SELECT c.id AS chunk_id,
              c.chat_id,
              c.attachment_id,
              c.content,
              i.item_kind,
              i.task_status,
              i.material_type,
              i.title,
              i.summary,
              i.created_at,
              ts_rank_cd(to_tsvector('simple', c.content), q.query) AS score
       FROM chat_chunks c
       JOIN chat_items i ON i.id = c.chat_id, q
       WHERE to_tsvector('simple', c.content) @@ q.query
       ORDER BY score DESC
       LIMIT $2`,
      [query, limit]
    );
    return rows.map((row) => ({
      itemId: String(row.chat_id),
      chunkId: String(row.chunk_id),
      title: String(row.title),
      itemKind: String(row.item_kind ?? "material") as ItemKind,
      taskStatus: row.task_status ? String(row.task_status) as TaskStatus : null,
      materialType: row.material_type ? String(row.material_type) as MaterialType : null,
      summary: row.summary ? String(row.summary) : null,
      content: String(row.content),
      score: Number(row.score),
      createdAt: new Date(String(row.created_at)).toISOString(),
      attachmentId: row.attachment_id ? String(row.attachment_id) : null
    }));
  }

  private async waitForDatabase(): Promise<void> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= 30; attempt += 1) {
      try {
        await this.pool.query("SELECT 1");
        return;
      } catch (error) {
        lastError = error;
        logger.warn(`Database not ready, retrying (${attempt}/30)`);
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }
    throw lastError;
  }

  private async initSchema(): Promise<void> {
    const dim = appConfig.embeddingDim;
    await this.pool.query(`CREATE EXTENSION IF NOT EXISTS vector`);
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS chat_items (
        id uuid PRIMARY KEY,
        item_kind text NOT NULL DEFAULT 'material',
        title text NOT NULL,
        content_text text NOT NULL DEFAULT '',
        body_text text,
        summary text,
        status text NOT NULL DEFAULT 'processing',
        task_status text,
        material_type text,
        priority text,
        due_at timestamptz,
        tags text[] NOT NULL DEFAULT '{}',
        suggestions text[] NOT NULL DEFAULT '{}',
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        error_message text,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await this.pool.query(`ALTER TABLE chat_items ADD COLUMN IF NOT EXISTS item_kind text NOT NULL DEFAULT 'material'`);
    await this.pool.query(`ALTER TABLE chat_items ADD COLUMN IF NOT EXISTS body_text text`);
    await this.pool.query(`ALTER TABLE chat_items ADD COLUMN IF NOT EXISTS task_status text`);
    await this.pool.query(`ALTER TABLE chat_items ADD COLUMN IF NOT EXISTS material_type text`);
    await this.pool.query(`ALTER TABLE chat_items ADD COLUMN IF NOT EXISTS priority text`);
    await this.pool.query(`ALTER TABLE chat_items ADD COLUMN IF NOT EXISTS due_at timestamptz`);
    await this.pool.query(`ALTER TABLE chat_items ADD COLUMN IF NOT EXISTS suggestions text[] NOT NULL DEFAULT '{}'`);
    await this.pool.query(`UPDATE chat_items SET item_kind = 'material' WHERE item_kind NOT IN ('material', 'task')`);
    await this.pool.query(`UPDATE chat_items SET material_type = 'note' WHERE item_kind = 'material' AND (material_type IS NULL OR material_type NOT IN ('note', 'file', 'image', 'link'))`);
    await this.pool.query(`UPDATE chat_items SET task_status = NULL, priority = NULL, due_at = NULL WHERE item_kind = 'material'`);
    await this.pool.query(`UPDATE chat_items SET task_status = 'todo' WHERE item_kind = 'task' AND (task_status IS NULL OR task_status NOT IN ('todo', 'doing', 'test', 'complete'))`);
    await this.pool.query(`UPDATE chat_items SET priority = 'medium' WHERE item_kind = 'task' AND (priority IS NULL OR priority NOT IN ('low', 'medium', 'high'))`);
    await this.pool.query(`UPDATE chat_items SET material_type = NULL WHERE item_kind = 'task'`);
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS attachments (
        id uuid PRIMARY KEY,
        chat_id uuid NOT NULL REFERENCES chat_items(id) ON DELETE CASCADE,
        filename text NOT NULL,
        mime_type text NOT NULL,
        size bigint NOT NULL,
        storage_key text NOT NULL,
        extracted_text text,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS chat_chunks (
        id uuid PRIMARY KEY,
        chat_id uuid NOT NULL REFERENCES chat_items(id) ON DELETE CASCADE,
        attachment_id uuid REFERENCES attachments(id) ON DELETE CASCADE,
        content text NOT NULL,
        embedding vector(${dim}),
        chunk_index integer NOT NULL,
        token_count integer NOT NULL DEFAULT 0,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await this.pool.query(`CREATE INDEX IF NOT EXISTS chat_items_created_at_idx ON chat_items(created_at DESC)`);
    await this.pool.query(`CREATE INDEX IF NOT EXISTS chat_items_item_kind_idx ON chat_items(item_kind)`);
    await this.pool.query(`CREATE INDEX IF NOT EXISTS chat_items_task_status_idx ON chat_items(task_status)`);
    await this.pool.query(`CREATE INDEX IF NOT EXISTS chat_items_material_type_idx ON chat_items(material_type)`);
    await this.pool.query(`CREATE INDEX IF NOT EXISTS attachments_chat_id_idx ON attachments(chat_id)`);
    await this.pool.query(`CREATE INDEX IF NOT EXISTS chat_chunks_chat_id_idx ON chat_chunks(chat_id)`);
    await this.pool.query(`CREATE INDEX IF NOT EXISTS chat_chunks_content_fts_idx ON chat_chunks USING gin (to_tsvector('simple', content))`);
    await this.pool.query(`CREATE INDEX IF NOT EXISTS chat_chunks_embedding_hnsw_idx ON chat_chunks USING hnsw (embedding vector_cosine_ops)`);
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS agent_skills (
        id uuid PRIMARY KEY,
        raw_md text NOT NULL,
        name text NOT NULL,
        description text NOT NULL DEFAULT '',
        summary text NOT NULL DEFAULT '',
        tags text[] NOT NULL DEFAULT '{}',
        display_input text NOT NULL DEFAULT '',
        display_output text NOT NULL DEFAULT '',
        is_draft boolean NOT NULL DEFAULT false,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await this.pool.query(`ALTER TABLE agent_skills ADD COLUMN IF NOT EXISTS summary text NOT NULL DEFAULT ''`);
    await this.pool.query(`ALTER TABLE agent_skills ADD COLUMN IF NOT EXISTS is_draft boolean NOT NULL DEFAULT false`);
    await this.pool.query(`UPDATE agent_skills SET is_draft = true WHERE raw_md = '' AND name = ''`);
    await this.pool.query(`CREATE INDEX IF NOT EXISTS agent_skills_created_at_idx ON agent_skills(created_at DESC)`);
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS agent_workflows (
        id uuid PRIMARY KEY,
        name text NOT NULL,
        description text NOT NULL DEFAULT '',
        runtime_status text NOT NULL DEFAULT 'paused',
        nodes jsonb NOT NULL DEFAULT '[]'::jsonb,
        is_draft boolean NOT NULL DEFAULT false,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await this.pool.query(`ALTER TABLE agent_workflows ADD COLUMN IF NOT EXISTS is_draft boolean NOT NULL DEFAULT false`);
    await this.pool.query(`UPDATE agent_workflows SET is_draft = true WHERE name = ''`);
    await this.pool.query(`CREATE INDEX IF NOT EXISTS agent_workflows_created_at_idx ON agent_workflows(created_at DESC)`);
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS agent_workflow_test_runs (
        id uuid PRIMARY KEY,
        workflow_id uuid NOT NULL REFERENCES agent_workflows(id) ON DELETE CASCADE,
        status text NOT NULL DEFAULT 'queued',
        input_path text NOT NULL DEFAULT 'agent-test/inbox/raw-note.md',
        input_text text NOT NULL DEFAULT '',
        progress jsonb NOT NULL DEFAULT '{"totalNodes":0,"completedNodes":0,"currentNodeIndex":null,"currentNodeName":null,"stage":"queued"}'::jsonb,
        result jsonb,
        error_message text,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await this.pool.query(`ALTER TABLE agent_workflow_test_runs ADD COLUMN IF NOT EXISTS progress jsonb NOT NULL DEFAULT '{"totalNodes":0,"completedNodes":0,"currentNodeIndex":null,"currentNodeName":null,"stage":"queued"}'::jsonb`);
    await this.pool.query(`CREATE INDEX IF NOT EXISTS agent_workflow_test_runs_workflow_created_idx ON agent_workflow_test_runs(workflow_id, created_at DESC)`);
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS agent_workflow_test_run_nodes (
        id uuid PRIMARY KEY,
        run_id uuid NOT NULL REFERENCES agent_workflow_test_runs(id) ON DELETE CASCADE,
        node_id text NOT NULL,
        node_index integer NOT NULL,
        node_name text NOT NULL,
        skill_id text NOT NULL,
        skill_name text NOT NULL,
        status text NOT NULL DEFAULT 'pending',
        output_path text,
        notes text,
        error_message text,
        started_at timestamptz,
        completed_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (run_id, node_index)
      )
    `);
    await this.pool.query(`CREATE INDEX IF NOT EXISTS agent_workflow_test_run_nodes_run_idx ON agent_workflow_test_run_nodes(run_id, node_index ASC)`);
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS agent_workflow_test_run_artifacts (
        id uuid PRIMARY KEY,
        run_id uuid NOT NULL REFERENCES agent_workflow_test_runs(id) ON DELETE CASCADE,
        path text NOT NULL,
        content text NOT NULL DEFAULT '',
        source_node_id text,
        source_run_node_id uuid REFERENCES agent_workflow_test_run_nodes(id) ON DELETE SET NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (run_id, path)
      )
    `);
    await this.pool.query(`CREATE INDEX IF NOT EXISTS agent_workflow_test_run_artifacts_run_idx ON agent_workflow_test_run_artifacts(run_id, created_at ASC)`);
    await this.pool.query(`ALTER TABLE agent_workflow_test_runs ADD COLUMN IF NOT EXISTS run_type text NOT NULL DEFAULT 'test'`);
    await this.pool.query(`ALTER TABLE agent_workflow_test_runs ADD COLUMN IF NOT EXISTS task_id uuid`);
  }
}
