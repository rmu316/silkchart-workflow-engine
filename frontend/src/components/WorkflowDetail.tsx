import { WorkflowRun } from '../hooks/useWorkflows';
import { StepCard } from './StepCard';

const STATUS_BADGE: Record<string, string> = {
  running: 'bg-blue-100 text-blue-800',
  completed: 'bg-green-100 text-green-800',
  failed: 'bg-red-100 text-red-800',
  paused: 'bg-yellow-100 text-yellow-800',
};

export function WorkflowDetail({
  workflow,
  onResume,
  onBack,
}: {
  workflow: WorkflowRun;
  onResume: (id: string) => void;
  onBack: () => void;
}) {
  const canResume =
    workflow.status === 'paused' || workflow.status === 'failed';

  return (
    <div>
      <button
        onClick={onBack}
        className="mb-4 text-sm text-gray-500 hover:text-gray-700"
      >
        &larr; Back to workflows
      </button>

      <div className="mb-6 flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold">
            {workflow.context.repName}'s Interview Workflow
          </h2>
          <p className="text-sm text-gray-500">
            Interview {workflow.context.interviewId} &middot; Started{' '}
            {new Date(workflow.createdAt).toLocaleString()}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span
            className={`rounded-full px-3 py-1 text-sm font-medium ${STATUS_BADGE[workflow.status]}`}
          >
            {workflow.status}
          </span>
          {canResume && (
            <button
              onClick={() => onResume(workflow.id)}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              Resume
            </button>
          )}
        </div>
      </div>

      <div className="space-y-3">
        {workflow.steps.map((step, i) => (
          <StepCard key={step.name} step={step} index={i} />
        ))}
      </div>

      <div className="mt-6 rounded-lg bg-gray-100 p-4">
        <h3 className="mb-2 text-sm font-semibold text-gray-600">
          Workflow ID
        </h3>
        <code className="text-xs text-gray-500">{workflow.id}</code>
      </div>
    </div>
  );
}
