import { Module } from '@nestjs/common';
import { WorkflowController } from './workflow.controller';
import { WorkflowService } from './workflow.service';
import { WorkflowGateway } from './workflow.gateway';
import { StatePersistenceService } from './state-persistence.service';
import { StepExecutorService } from './step-executor.service';

@Module({
  controllers: [WorkflowController],
  providers: [
    WorkflowService,
    WorkflowGateway,
    StatePersistenceService,
    StepExecutorService,
  ],
  exports: [WorkflowService, StepExecutorService],
})
export class WorkflowModule {}
