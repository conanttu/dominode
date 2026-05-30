import { Module } from "@nestjs/common";
import { ItemController } from "./item.controller";
import { ItemService } from "./item.service";
import { DbModule } from "../db/db.module";
import { StorageModule } from "../storage/storage.module";
import { IngestionModule } from "../ingestion/ingestion.module";

@Module({
  imports: [DbModule, StorageModule, IngestionModule],
  controllers: [ItemController],
  providers: [ItemService],
  exports: [ItemService]
})
export class ItemModule {}
