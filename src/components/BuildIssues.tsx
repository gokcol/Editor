import type { BuildIssue } from '../types';

export default function BuildIssues({ issues, onSelect }: { issues?: BuildIssue[]; onSelect: (issue: BuildIssue) => void }) {
  if (!issues?.length) return null;
  return <ul className="build-issues" aria-label="Build issues">
    {issues.map((issue, index) => <li key={index}>
      <button type="button" onClick={() => onSelect(issue)}>
        <span className={`build-issue-severity ${issue.severity}`}>{issue.severity === 'error' ? 'Error' : 'Warning'}</span>
        <span className="build-issue-message">{issue.message}</span>
        <code>{issue.location}:{issue.line}{issue.column ? `:${issue.column}` : ''}</code>
      </button>
    </li>)}
  </ul>;
}
