import { Module } from "@nestjs/common";
import { FoundationsModule } from "../database/foundations.module.js";
import { SpikeController } from "./spike.controller.js";
import { SpikeService } from "./spike.service.js";

@Module({
  imports: [
    FoundationsModule,
  ],
  controllers: [SpikeController],
  providers: [SpikeService],
  exports: [SpikeService],
})
export class SpikeModule {}
