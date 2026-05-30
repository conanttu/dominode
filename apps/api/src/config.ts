export type AppConfig = {
  port: number;
  databaseUrl: string;
  redisUrl: string;
  uploadDir: string;
  corsOrigin: string[] | boolean;
  maxFileBytes: number;
  openaiApiKey?: string;
  openaiChatModel: string;
  openaiEmbeddingModel: string;
  embeddingDim: number;
};

function numberEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function corsOrigin(): string[] | boolean {
  const raw = process.env.CORS_ORIGIN;
  if (!raw || raw === "*") return true;
  return raw.split(",").map((item) => item.trim()).filter(Boolean);
}

export function loadConfig(): AppConfig {
  return {
    port: numberEnv("API_PORT", 3014),
    databaseUrl: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/dominode",
    redisUrl: process.env.REDIS_URL ?? "redis://localhost:6379",
    uploadDir: process.env.UPLOAD_DIR ?? "./uploads",
    corsOrigin: corsOrigin(),
    maxFileBytes: numberEnv("MAX_FILE_MB", 25) * 1024 * 1024,
    openaiApiKey: process.env.OPENAI_API_KEY || undefined,
    openaiChatModel: process.env.OPENAI_CHAT_MODEL ?? "gpt-5.4",
    openaiEmbeddingModel: process.env.OPENAI_EMBEDDING_MODEL ?? "text-embedding-3-small",
    embeddingDim: numberEnv("EMBEDDING_DIM", 1536)
  };
}

export const appConfig = loadConfig();
