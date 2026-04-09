export type StepStatus = 'pending' | 'running' | 'completed' | 'failed';
export type WorkflowStatus = 'running' | 'completed' | 'failed' | 'paused';
export type ErrorType = 'transient' | 'fatal';

export interface StepState {
  name: string;
  status: StepStatus;
  result?: Record<string, unknown>;
  error?: string;
  errorType?: ErrorType;
  attempts: number;
  maxRetries: number;
  startedAt?: string;
  completedAt?: string;
}

export interface WorkflowContext {
  interviewId: string;
  repName: string;
  calendarEvent?: Record<string, unknown>;
  transcript?: Record<string, unknown>;
  playbookScore?: Record<string, unknown>;
  crmRecordId?: string;
  coachingSummary?: Record<string, unknown>;
  followUpStatus?: Record<string, unknown>;
}

export interface WorkflowRun {
  id: string;
  status: WorkflowStatus;
  currentStepIndex: number;
  steps: StepState[];
  context: WorkflowContext;
  createdAt: string;
  updatedAt: string;
}

export interface StepDefinition {
  name: string;
  errorType: ErrorType;
  maxRetries: number;
  execute: (context: WorkflowContext) => Promise<Partial<WorkflowContext>>;
}
