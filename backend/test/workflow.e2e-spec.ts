import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { AppModule } from '../src/app.module';
import { StepExecutorService } from '../src/workflow/step-executor.service';
import { WorkflowService } from '../src/workflow/workflow.service';

const DATA_DIR = path.resolve(process.cwd(), 'data');

function cleanDataDir() {
  if (fs.existsSync(DATA_DIR)) {
    for (const f of fs.readdirSync(DATA_DIR)) {
      if (f.endsWith('.json')) fs.unlinkSync(path.join(DATA_DIR, f));
    }
  }
}

// Helper: wait for a workflow to reach a given status or step index
async function waitForCondition(
  workflowService: WorkflowService,
  id: string,
  predicate: (run: {
    status: string;
    currentStepIndex: number;
    steps: { status: string; name: string }[];
  }) => boolean,
  timeoutMs = 30000,
): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const run = await workflowService.getWorkflow(id);
    if (run && predicate(run)) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  const finalRun = await workflowService.getWorkflow(id);
  throw new Error(
    `Timeout waiting for condition. Final state: ${JSON.stringify(finalRun?.status)} at step ${finalRun?.currentStepIndex}, steps: ${JSON.stringify(finalRun?.steps.map((s) => `${s.name}:${s.status}`))}`,
  );
}

describe('Workflow Engine (e2e)', () => {
  let app: INestApplication;
  let workflowService: WorkflowService;
  let stepExecutor: StepExecutorService;

  beforeAll(async () => {
    cleanDataDir();
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    workflowService = app.get(WorkflowService);
    stepExecutor = app.get(StepExecutorService);
  });

  afterEach(() => {
    stepExecutor.clearFailureOverrides();
    cleanDataDir();
  });

  afterAll(async () => {
    await app.close();
    cleanDataDir();
  });

  it('should complete a workflow with all steps succeeding', async () => {
    const run = await workflowService.startWorkflow('Alice');

    await waitForCondition(workflowService, run.id, (r) => r.status === 'completed');

    const final = await workflowService.getWorkflow(run.id);
    expect(final!.status).toBe('completed');
    expect(final!.steps.every((s) => s.status === 'completed')).toBe(true);
    expect(final!.context.crmRecordId).toBeDefined();
    expect(final!.context.coachingSummary).toBeDefined();
  });

  it('should handle transient errors with retry and eventually succeed', async () => {
    // Backoff delays: 1s + 2s between retries + mock work ~ 10s total
    // Make transcribeCall fail on attempts 0 and 1, succeed on attempt 2
    stepExecutor.setFailureOverride('transcribeCall', 'transient', 1);

    const run = await workflowService.startWorkflow('Bob');

    await waitForCondition(workflowService, run.id, (r) => r.status === 'completed');

    const final = await workflowService.getWorkflow(run.id);
    expect(final!.status).toBe('completed');
    // transcribeCall should have taken 3 attempts (0, 1 failed; 2 succeeded)
    const transcribeStep = final!.steps.find(
      (s) => s.name === 'transcribeCall',
    );
    expect(transcribeStep!.status).toBe('completed');
    expect(transcribeStep!.attempts).toBe(3);
  }, 30000);

  it('should stop and report on fatal error', async () => {
    // Make generateCoaching fail fatally
    stepExecutor.setFailureOverride('generateCoaching', 'fatal');

    const run = await workflowService.startWorkflow('Carol');

    await waitForCondition(workflowService, run.id, (r) => r.status === 'failed');

    const final = await workflowService.getWorkflow(run.id);
    expect(final!.status).toBe('failed');

    const coachingStep = final!.steps.find(
      (s) => s.name === 'generateCoaching',
    );
    expect(coachingStep!.status).toBe('failed');
    expect(coachingStep!.errorType).toBe('fatal');
    expect(coachingStep!.error).toContain('Fatal failure');
    // Only 1 attempt — no retries for fatal errors
    expect(coachingStep!.attempts).toBe(1);

    // Steps before generateCoaching should be completed
    const priorSteps = final!.steps.slice(0, 4);
    expect(priorSteps.every((s) => s.status === 'completed')).toBe(true);

    // Steps after generateCoaching should still be pending
    const laterSteps = final!.steps.slice(5);
    expect(laterSteps.every((s) => s.status === 'pending')).toBe(true);
  });

  it('should resume from the last completed step after a simulated crash', async () => {
    // Simulate crash: make analyzePlaybook fail fatally (stops the workflow),
    // then clear the failure and resume — proving steps 1-2 are not re-executed
    stepExecutor.setFailureOverride('analyzePlaybook', 'fatal');

    const run = await workflowService.startWorkflow('Dave');

    await waitForCondition(workflowService, run.id, (r) => r.status === 'failed');

    const crashed = await workflowService.getWorkflow(run.id);
    expect(crashed!.status).toBe('failed');
    expect(crashed!.steps[0].status).toBe('completed'); // checkCalendar
    expect(crashed!.steps[1].status).toBe('completed'); // transcribeCall
    expect(crashed!.steps[2].status).toBe('failed');    // analyzePlaybook

    // Record completed step timestamps to verify they don't change
    const step0CompletedAt = crashed!.steps[0].completedAt;
    const step1CompletedAt = crashed!.steps[1].completedAt;

    // "Restart" — clear the failure and resume
    stepExecutor.clearFailureOverrides();
    await workflowService.resumeWorkflow(run.id);

    await waitForCondition(workflowService, run.id, (r) => r.status === 'completed');

    const resumed = await workflowService.getWorkflow(run.id);
    expect(resumed!.status).toBe('completed');
    expect(resumed!.steps.every((s) => s.status === 'completed')).toBe(true);

    // Verify steps 0 and 1 were NOT re-executed (timestamps unchanged)
    expect(resumed!.steps[0].completedAt).toBe(step0CompletedAt);
    expect(resumed!.steps[1].completedAt).toBe(step1CompletedAt);

    // Verify step 2 (analyzePlaybook) was re-executed (new timestamp)
    expect(resumed!.steps[2].completedAt).not.toBe(crashed!.steps[2].completedAt);
  });

  it('should pause after exhausting transient retries and resume successfully', async () => {
    // Backoff delays: 1s + 2s + 4s between retries + resume ~ 20s total
    // Make updateCRM fail transiently on all attempts (will exhaust retries)
    stepExecutor.setFailureOverride('updateCRM', 'transient');

    const run = await workflowService.startWorkflow('Eve');

    await waitForCondition(workflowService, run.id, (r) => r.status === 'paused');

    const paused = await workflowService.getWorkflow(run.id);
    expect(paused!.status).toBe('paused');
    const crmStep = paused!.steps.find((s) => s.name === 'updateCRM');
    expect(crmStep!.status).toBe('failed');
    expect(crmStep!.errorType).toBe('transient');
    expect(crmStep!.attempts).toBe(4); // 1 initial + 3 retries

    // Fix the issue and resume
    stepExecutor.clearFailureOverrides();
    await workflowService.resumeWorkflow(run.id);

    await waitForCondition(workflowService, run.id, (r) => r.status === 'completed');

    const final = await workflowService.getWorkflow(run.id);
    expect(final!.status).toBe('completed');
    expect(final!.steps.every((s) => s.status === 'completed')).toBe(true);
  }, 60000);
});
