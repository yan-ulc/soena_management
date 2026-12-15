import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const args = new Map();
for (let i = 2; i < process.argv.length; i += 1) {
  if (process.argv[i].startsWith('--')) args.set(process.argv[i], process.argv[i + 1] ?? true);
}
const repo = args.get('--repo');
const blueprintPath = args.get('--blueprint') ?? 'blueprint (9).md';
const dryRun = args.has('--dry-run');
const apply = args.has('--apply');
if (!repo || dryRun === apply) throw new Error('Use --repo and exactly one of --dry-run or --apply.');

const release = (phase) => Number(phase.slice(1)) <= 7 ? 'MVP' : Number(phase.slice(1)) <= 10 ? 'Automation' : 'Production';
const gh = (path, method = 'GET', payload) => {
  const input = payload === undefined ? undefined : JSON.stringify(payload);
  const output = execFileSync('gh', ['api', ...(method === 'GET' ? [path] : ['-X', method, path, '--input', '-'])], { input, encoding: 'utf8' });
  return output.trim() ? JSON.parse(output) : null;
};

const lines = fs.readFileSync(blueprintPath, 'utf8').split(/\r?\n/);
const phases = new Map();
let phase;
for (let i = 0; i < lines.length; i += 1) {
  const phaseMatch = lines[i].match(/^### Phase (\d{2})\s+—\s+(.+?)\s*$/);
  if (phaseMatch) {
    phase = `P${phaseMatch[1]}`;
    phases.set(phase, { title: phaseMatch[2].trim(), tasks: [] });
    continue;
  }
  const taskMatch = lines[i].match(/^#### (P\d{2}-S\d{2}[A-Z]?)\s+—\s+(.+?)\s*$/);
  if (!taskMatch || !phase) continue;
  let end = lines.length;
  for (let j = i + 1; j < lines.length; j += 1) {
    if (lines[j].startsWith('#### ') || lines[j].startsWith('### ')) { end = j; break; }
  }
  phases.get(phase).tasks.push({ id: taskMatch[1], title: taskMatch[2].trim(), source: lines.slice(i, end).join('\n').trim() });
}
const tasks = [...phases.values()].flatMap((data) => data.tasks);
if (phases.size !== 12 || tasks.length !== 116 || new Set(tasks.map((task) => task.id)).size !== 116) throw new Error(`Structural audit failed: phases=${phases.size}, tasks=${tasks.length}`);

if (dryRun) {
  console.log(JSON.stringify({ milestones: 12, implementationIssues: 116, gateIssues: 12, phases: [...phases].map(([id, data]) => ({ id, title: data.title, tasks: data.tasks.map((task) => task.id) })) }, null, 2));
  process.exit(0);
}

const existingMilestones = gh(`repos/${repo}/milestones?state=all&per_page=100`);
const milestones = new Map();
for (const [id, data] of phases) {
  const title = `${id} — ${data.title}`;
  const found = existingMilestones.find((item) => item.title === title);
  milestones.set(id, found ?? gh(`repos/${repo}/milestones`, 'POST', { title, description: `${release(id)} release phase from blueprint v3.1-draft.` }));
}

const labelSpecs = [
  ['type: task', '1d76db'], ['type: verification', '5319e7'], ['quality-gate', 'b60205'],
  ...[...phases.keys()].map((id) => [`phase: ${id.toLowerCase()}`, '0e8a16']),
  ...['mvp', 'automation', 'production'].map((name) => [`release: ${name}`, 'fbca04']),
];
const currentLabels = gh(`repos/${repo}/labels?per_page=100`);
for (const [name, color] of labelSpecs) if (!currentLabels.some((label) => label.name === name)) gh(`repos/${repo}/labels`, 'POST', { name, color, description: 'Soena blueprint tracking label' });

const issues = gh(`repos/${repo}/issues?state=all&per_page=100`);
const byMarker = new Map();
for (const issue of issues) {
  const marker = (issue.body ?? '').match(/soena-task-id:\s*(P\d{2}-(?:S\d{2}[A-Z]?|GATE))/);
  if (marker) byMarker.set(marker[1], issue);
}
const issueUrl = (id) => byMarker.get(id)?.html_url ?? 'pending';
let created = 0;
for (const [id, data] of phases) {
  for (const task of data.tasks) {
    if (byMarker.has(task.id)) continue;
    const body = `<!-- soena-task-id: ${task.id} -->\n# [${task.id}] ${task.title}\nMilestone: ${id} | Release: ${release(id)} | Status: OPEN / Backlog\n\n## Dependencies (task IDs and GitHub issue links)\n- Dependencies remain governed by the immutable task IDs in the full blueprint step below.\n\n## Full blueprint execution step\n${task.source}\n\n## Evidence (PR, SHA, CI URL, test artifact, staging URL)\nNot started. Populate only with actual evidence.\n\n## Final verification result\nOPEN — no acceptance evidence yet.\n`;
    const createdIssue = gh(`repos/${repo}/issues`, 'POST', { title: `[${task.id}] ${task.title}`, body, milestone: milestones.get(id).number, labels: ['type: task', `phase: ${id.toLowerCase()}`, `release: ${release(id).toLowerCase()}`] });
    byMarker.set(task.id, createdIssue); created += 1;
  }
}
for (const [id, data] of phases) {
  const gateId = `${id}-GATE`;
  if (byMarker.has(gateId)) continue;
  const links = data.tasks.map((task) => `- [${task.id}](${issueUrl(task.id)})`).join('\n');
  const body = `<!-- soena-task-id: ${gateId} -->\n# [${gateId}] Independent phase verification & milestone closure\nMilestone: ${id} | Release: ${release(id)} | Status: OPEN\n\n- [ ] All implementation issues for ${id} are CLOSED and link to merged PRs.\n- [ ] Each closed issue has nonfabricated acceptance evidence, logbook, exact SHA and successful phase-relevant tests.\n- [ ] No stale issue, failed CI, rejected review, missing fixture, or undocumented blocker is overlooked.\n- [ ] Relevant tests have actual outputs or written N/A justification.\n- [ ] Staging deployment/smoke evidence exists where required.\n- [ ] Blueprint, README, AGENTS.md, ADRs, test matrix and logbook agree.\n- [ ] Gate closes only after independent verification; milestone closes last.\n\n## Implementation issues\n${links}\n\nKeep this gate OPEN until the measurable exit result in blueprint section 11.2 is proven with links to actual artifacts.\n`;
  const createdIssue = gh(`repos/${repo}/issues`, 'POST', { title: `[${gateId}] Independent phase verification & milestone closure`, body, milestone: milestones.get(id).number, labels: ['type: verification', 'quality-gate', `phase: ${id.toLowerCase()}`, `release: ${release(id).toLowerCase()}`] });
  byMarker.set(gateId, createdIssue); created += 1;
}
console.log(JSON.stringify({ milestones: 12, implementationIssues: 116, gateIssues: 12, createdThisRun: created }, null, 2));
