import { StepState } from '../hooks/useWorkflows';

const STEP_LABELS: Record<string, { label: string; description: string }> = {
  checkCalendar: {
    label: 'Check Calendar',
    description: 'Verify interview slot and pull participant info',
  },
  transcribeCall: {
    label: 'Transcribe Call',
    description: 'Process call recording into searchable transcript',
  },
  analyzePlaybook: {
    label: 'Analyze Playbook',
    description: 'Score against MEDDIC sales framework',
  },
  updateCRM: {
    label: 'Update CRM',
    description: 'Write deal signals and call notes to CRM',
  },
  generateCoaching: {
    label: 'Generate Coaching',
    description: 'Produce personalized coaching suggestions',
  },
  sendFollowUp: {
    label: 'Send Follow-Up',
    description: 'Deliver coaching via email and Slack',
  },
};

const STATUS_STYLES: Record<string, string> = {
  pending: 'bg-gray-100 text-gray-500 border-gray-200',
  running: 'bg-blue-50 text-blue-700 border-blue-300 animate-pulse',
  completed: 'bg-green-50 text-green-700 border-green-300',
  failed: 'bg-red-50 text-red-700 border-red-300',
};

const STATUS_ICONS: Record<string, string> = {
  pending: '\u25CB',  // circle
  running: '\u25D4',  // half circle
  completed: '\u2713', // check
  failed: '\u2717',    // x
};

export function StepCard({
  step,
  index,
}: {
  step: StepState;
  index: number;
}) {
  const meta = STEP_LABELS[step.name] || {
    label: step.name,
    description: '',
  };

  return (
    <div
      className={`rounded-lg border p-4 transition-all duration-300 ${STATUS_STYLES[step.status]}`}
    >
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-sm font-bold shadow-sm">
            {index + 1}
          </span>
          <div>
            <h3 className="font-semibold">{meta.label}</h3>
            <p className="text-sm opacity-75">{meta.description}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {step.attempts > 0 && step.status !== 'pending' && (
            <span className="text-xs opacity-60">
              attempt {step.attempts}/{step.maxRetries + 1}
            </span>
          )}
          <span className="text-lg">{STATUS_ICONS[step.status]}</span>
        </div>
      </div>

      {step.error && (
        <div className="mt-3 rounded bg-red-100 px-3 py-2 text-sm">
          <span className="font-medium">
            {step.errorType === 'fatal' ? 'Fatal: ' : 'Transient: '}
          </span>
          {step.error}
        </div>
      )}

      {step.status === 'completed' && step.completedAt && (
        <div className="mt-2 text-xs opacity-50">
          Completed {new Date(step.completedAt).toLocaleTimeString()}
        </div>
      )}
    </div>
  );
}
