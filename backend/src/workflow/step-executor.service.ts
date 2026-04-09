import { Injectable, Logger } from '@nestjs/common';
import {
  StepDefinition,
  WorkflowContext,
} from './interfaces/workflow.interfaces';

class TransientError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TransientError';
  }
}

class FatalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FatalError';
  }
}

export { TransientError, FatalError };

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function mockWork(ms: number): Promise<void> {
  const jitter = Math.floor(Math.random() * ms * 0.5);
  await delay(ms + jitter);
}

@Injectable()
export class StepExecutorService {
  private readonly logger = new Logger(StepExecutorService.name);

  // Override map for testing: stepName -> { type, untilAttempt }
  // untilAttempt: fail on attempts 0..untilAttempt, succeed after
  private failureOverrides = new Map<
    string,
    { type: 'transient' | 'fatal'; untilAttempt?: number }
  >();

  setFailureOverride(
    stepName: string,
    type: 'transient' | 'fatal',
    untilAttempt?: number,
  ) {
    this.failureOverrides.set(stepName, { type, untilAttempt });
  }

  clearFailureOverrides() {
    this.failureOverrides.clear();
  }

  /**
   * Execute a step with failure injection support.
   * @param stepDef the step definition
   * @param context current workflow context
   * @param attempt current attempt number (0-based)
   */
  async executeStep(
    stepDef: StepDefinition,
    context: WorkflowContext,
    attempt: number,
  ): Promise<Partial<WorkflowContext>> {
    const override = this.failureOverrides.get(stepDef.name);
    if (override) {
      const shouldFail =
        override.untilAttempt === undefined || attempt <= override.untilAttempt;
      if (shouldFail) {
        if (override.type === 'fatal') {
          throw new FatalError(
            `Fatal failure in ${stepDef.name} (injected, attempt ${attempt})`,
          );
        }
        throw new TransientError(
          `Transient failure in ${stepDef.name} (injected, attempt ${attempt})`,
        );
      }
    }
    return stepDef.execute(context);
  }

  getStepDefinitions(): StepDefinition[] {
    return [
      {
        name: 'checkCalendar',
        errorType: 'transient',
        maxRetries: 3,
        execute: async (ctx) => {
          await mockWork(400);
          this.logger.log(`Checked calendar for interview ${ctx.interviewId}`);
          return {
            calendarEvent: {
              id: ctx.interviewId,
              time: new Date().toISOString(),
              participants: [ctx.repName, 'Candidate: Alex Johnson'],
              duration: 45,
            },
          };
        },
      },
      {
        name: 'transcribeCall',
        errorType: 'transient',
        maxRetries: 3,
        execute: async (ctx) => {
          await mockWork(800);
          this.logger.log(`Transcribed call for ${ctx.interviewId}`);
          return {
            transcript: {
              segments: [
                {
                  speaker: ctx.repName,
                  text: 'Tell me about the decision-making process at your company.',
                  timestamp: '00:02:15',
                },
                {
                  speaker: 'Candidate',
                  text: 'We typically have a committee of three stakeholders...',
                  timestamp: '00:02:30',
                },
                {
                  speaker: ctx.repName,
                  text: 'What metrics are you currently tracking?',
                  timestamp: '00:05:10',
                },
              ],
              duration: '00:42:30',
              wordCount: 4820,
            },
          };
        },
      },
      {
        name: 'analyzePlaybook',
        errorType: 'transient',
        maxRetries: 3,
        execute: async (ctx) => {
          await mockWork(600);
          this.logger.log(
            `Analyzed playbook adherence for ${ctx.interviewId}`,
          );
          return {
            playbookScore: {
              framework: 'MEDDIC',
              overall: 72,
              categories: {
                metrics: {
                  score: 85,
                  note: 'Strong quantification of pain points',
                },
                economicBuyer: {
                  score: 60,
                  note: 'Did not confirm budget authority',
                },
                decisionCriteria: {
                  score: 80,
                  note: 'Good discovery of evaluation criteria',
                },
                decisionProcess: {
                  score: 70,
                  note: 'Partially mapped decision flow',
                },
                identifyPain: {
                  score: 90,
                  note: 'Excellent pain discovery',
                },
                champion: {
                  score: 45,
                  note: 'No champion identified yet',
                },
              },
            },
          };
        },
      },
      {
        name: 'updateCRM',
        errorType: 'transient',
        maxRetries: 3,
        execute: async (ctx) => {
          await mockWork(300);
          this.logger.log(`Updated CRM for ${ctx.interviewId}`);
          return {
            crmRecordId: `CRM-${Date.now()}`,
          };
        },
      },
      {
        name: 'generateCoaching',
        errorType: 'fatal',
        maxRetries: 0,
        execute: async (ctx) => {
          await mockWork(700);
          const score = (ctx.playbookScore as Record<string, unknown>)
            ?.overall as number;
          this.logger.log(
            `Generated coaching for ${ctx.repName}, score: ${score}`,
          );
          return {
            coachingSummary: {
              topStrength:
                'Pain discovery — asked layered follow-up questions',
              topImprovement:
                'Champion building — try "Who else would benefit from solving this?"',
              suggestedFollowUp:
                'Send case study addressing their metric concerns within 24h',
              overallAssessment:
                score >= 70
                  ? 'Solid call — a few targeted adjustments will push this to close'
                  : 'Needs significant coaching — schedule a role-play session',
            },
          };
        },
      },
      {
        name: 'sendFollowUp',
        errorType: 'transient',
        maxRetries: 3,
        execute: async (ctx) => {
          await mockWork(300);
          this.logger.log(`Sent follow-up for ${ctx.interviewId}`);
          return {
            followUpStatus: {
              email: { sent: true, to: `${ctx.repName}@company.com` },
              slack: { sent: true, channel: '#sales-coaching' },
              manager: { notified: true },
            },
          };
        },
      },
    ];
  }
}
