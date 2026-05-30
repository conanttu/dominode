import { Module } from "@nestjs/common";
import { IngestionService } from "./ingestion.service";
import { AiModule } from "../ai/ai.module";
import { DbModule } from "../db/db.module";
import { StorageModule } from "../storage/storage.module";

@Module({
  imports: [AiModule, DbModule, StorageModule],
  providers: [IngestionService],
  exports: [IngestionService]
})
export class IngestionModule {}
