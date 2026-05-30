import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import { appConfig } from "./config";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { cors: { origin: appConfig.corsOrigin } });
  app.setGlobalPrefix("v1");
  await app.listen(appConfig.port, "0.0.0.0");
}

void bootstrap();
