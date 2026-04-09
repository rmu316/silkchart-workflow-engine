import { Injectable, Logger } from '@nestjs/common';
import { v4 as uuidv4 } from 'uuid';
import { StatePersistenceService } from './state-persistence.service';
import {
  StepExecutorService,
  FatalError,
} from './step-executor.service';
import { WorkflowRun } from './interfaces/workflow.interfaces';

export type WorkflowEventCallback = (
  workflowId: string,
  run: WorkflowRun,
) => void;

@Injectable()
export class WorkflowService {
  private readonly logger = new Logger(WorkflowService.name);
  private onUpdate?: WorkflowEventCallback;

  constructor(
    private readonly persistence: StatePersistenceService,
    private readonly stepExecutor: StepExecutorService,
  ) {}

  setUpdateCallback(cb: WorkflowEventCallback) {
    this.onUpdate = cb;
  }

  private emit(run: WorkflowRun) {
    this.onUpdate?.(run.id, run);
  }

  async listWorkflows(): Promise<WorkflowRun[]> {
    return this.persistence.loadAll();
  }

  async getWorkflow(id: string): Promise<WorkflowRun | null> {
    return this.persistence.load(id);
  }

  async startWorkflow(repName: string): Promise<WorkflowRun> {
    const steps = this.stepExecutor.getStepDefinitions();
    const run: WorkflowRun = {
      id: uuidv4(),
      status: 'running',
      currentStepIndex: 0,
      steps: steps.map((s) => ({
        name: s.name,
        status: 'pending',
        attempts: 0,
        maxRetries: s.maxRetries,
      })),
      context: {
        interviewId: `INT-${Date.now()}`,
        repName,
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await this.persistence.save(run);
    this.emit(run);

    // Execute asynchronously — don't block the response
    this.executeWorkflow(run.id).catch((err) =>
      this.logger.error(`Workflow ${run.id} execution error: ${err.message}`),
    );

    return run;
  }

  async resumeWorkflow(id: string): Promise<WorkflowRun> {
    const run = await this.persistence.load(id);
    if (!run) {
      throw new Error(`Workflow ${id} not found`);
    }
    if (run.status === 'completed') {
      throw new Error(`Workflow ${id} is already completed`);
    }

    // Find the first non-completed step
    const resumeIndex = run.steps.findIndex((s) => s.status !== 'completed');
    if (resumeIndex === -1) {
      run.status = 'completed';
      await this.persistence.save(run);
      this.emit(run);
      return run;
    }

    run.status = 'running';
    run.currentStepIndex = resumeIndex;
    // Reset failed/running step to pending so it can be retried
    if (
      run.steps[resumeIndex].status === 'failed' ||
      run.steps[resumeIndex].status === 'running'
    ) {
      run.steps[resumeIndex].status = 'pending';
      run.steps[resumeIndex].attempts = 0;
      run.steps[resumeIndex].error = undefined;
      run.steps[resumeIndex].errorType = undefined;
    }
    run.updatedAt = new Date().toISOString();
    await this.persistence.save(run);
    this.emit(run);

    this.executeWorkflow(id).catch((err) =>
      this.logger.error(`Workflow ${id} resume error: ${err.message}`),
    );

    return run;
  }

  private async executeWorkflow(id: string): Promise<void> {
    const stepDefs = this.stepExecutor.getStepDefinitions();

    // Reload latest state (important for resume)
    let run = await this.persistence.load(id);
    if (!run) return;

    for (let i = run.currentStepIndex; i < run.steps.length; i++) {
      run = (await this.persistence.load(id))!;
      if (run.steps[i].status === 'completed') continue;

      run.currentStepIndex = i;
      run.steps[i].status = 'running';
      run.steps[i].startedAt = new Date().toISOString();
      run.updatedAt = new Date().toISOString();
      await this.persistence.save(run);
      this.emit(run);

      const stepDef = stepDefs[i];
      let succeeded = false;

      for (
        let attempt = run.steps[i].attempts;
        attempt <= run.steps[i].maxRetries;
        attempt++
      ) {
        run.steps[i].attempts = attempt + 1;

        try {
          const result = await this.stepExecutor.executeStep(
            stepDef,
            run.context,
            attempt,
          );
          run.context = { ...run.context, ...result };
          run.steps[i].status = 'completed';
          run.steps[i].result = result as Record<string, unknown>;
          run.steps[i].completedAt = new Date().toISOString();
          run.steps[i].error = undefined;
          run.steps[i].errorType = undefined;
          run.updatedAt = new Date().toISOString();
          await this.persistence.save(run);
          this.emit(run);
          succeeded = true;
          break;
        } catch (err) {
          const error = err as Error;
          this.logger.warn(
            `Step ${stepDef.name} attempt ${attempt + 1} failed: ${error.message}`,
          );

          if (error instanceof FatalError) {
            run.steps[i].status = 'failed';
            run.steps[i].error = error.message;
            run.steps[i].errorType = 'fatal';
            run.status = 'failed';
            run.updatedAt = new Date().toISOString();
            await this.persistence.save(run);
            this.emit(run);
            this.logger.error(
              `Workflow ${id} failed fatally at step ${stepDef.name}`,
            );
            return;
          }

          // Transient error — retry with exponential backoff
          run.steps[i].error = error.message;
          run.steps[i].errorType = 'transient';
          run.updatedAt = new Date().toISOString();
          await this.persistence.save(run);
          this.emit(run);

          if (attempt < run.steps[i].maxRetries) {
            const backoffMs = Math.pow(2, attempt) * 1000;
            this.logger.log(
              `Retrying ${stepDef.name} in ${backoffMs}ms (attempt ${attempt + 2}/${run.steps[i].maxRetries + 1})`,
            );
            await new Promise((r) => setTimeout(r, backoffMs));
          }
        }
      }

      if (!succeeded) {
        run.steps[i].status = 'failed';
        run.status = 'paused';
        run.updatedAt = new Date().toISOString();
        await this.persistence.save(run);
        this.emit(run);
        this.logger.warn(
          `Workflow ${id} paused at step ${stepDef.name} after max retries`,
        );
        return;
      }
    }

    run.status = 'completed';
    run.updatedAt = new Date().toISOString();
    await this.persistence.save(run);
    this.emit(run);
    this.logger.log(`Workflow ${id} completed successfully`);
  }
}
