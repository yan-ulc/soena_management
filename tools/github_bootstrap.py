"""Idempotently import blueprint phases and task issues into GitHub.

Usage:
  python tools/github_bootstrap.py --repo yan-ulc/soena_management --blueprint "blueprint (9).md" --dry-run
  python tools/github_bootstrap.py --repo yan-ulc/soena_management --blueprint "blueprint (9).md" --apply

Requires an authenticated GitHub CLI (`gh auth status`). The task marker makes
re-runs safe and prevents section 11 examples from being parsed as tasks.
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
from pathlib import Path

TASK_RE = re.compile(r"^#### (P\d{2}-S\d{2}[A-Z]?)\s+—\s+(.+?)\s*$")
PHASE_RE = re.compile(r"^### Phase (\d{2})\s+—\s+(.+?)\s*$")
RELEASES = {**{f"P{i:02d}": "MVP" for i in range(1, 8)}, **{f"P{i:02d}": "Automation" for i in range(8, 11)}, **{f"P{i:02d}": "Production" for i in range(11, 13)}}


def parse(path: Path):
    lines = path.read_text(encoding="utf-8").splitlines()
    phases = {}
    phase = None
    for line in lines:
        match = PHASE_RE.match(line)
        if match:
            phase = f"P{match.group(1)}"
            phases[phase] = {"title": match.group(2).strip(), "tasks": []}
            continue
        match = TASK_RE.match(line)
        if match and phase:
            task_id, title = match.groups()
            start = lines.index(line)  # headings are unique in the execution roadmap
            end = len(lines)
            for idx in range(start + 1, len(lines)):
                if lines[idx].startswith("#### ") or lines[idx].startswith("### "):
                    end = idx
                    break
            phases[phase]["tasks"].append({"id": task_id, "title": title, "source": "\n".join(lines[start:end]).strip()})
    tasks = [task for data in phases.values() for task in data["tasks"]]
    if len(phases) != 12 or len(tasks) != 116 or len({t["id"] for t in tasks}) != 116:
        raise SystemExit(f"Structural audit failed: phases={len(phases)} tasks={len(tasks)} unique={len({t['id'] for t in tasks})}")
    return phases


def gh(repo: str, args: list[str], payload=None):
    command = ["gh", "api", *args]
    if payload is not None:
        command += ["--input", "-"]
    result = subprocess.run(command, input=json.dumps(payload) if payload is not None else None, text=True, capture_output=True, check=True)
    return json.loads(result.stdout) if result.stdout.strip() else None


def body(task, phase, issue_links=None):
    links = "\n".join(f"- {task_id}: {url}" for task_id, url in (issue_links or {}).items()) or "- GitHub links are added by the bootstrap audit after issue creation."
    return f"""<!-- soena-task-id: {task['id']} -->
# [{task['id']}] {task['title']}
Milestone: {phase} | Release: {RELEASES[phase]} | Status: OPEN / Backlog

## Objective / business justification
See the complete execution step below; this issue is the canonical tracking record for that task.

## Dependencies (task IDs and GitHub issue links)
{links}

## Full blueprint execution step
{task['source']}

## Evidence (PR, SHA, CI URL, test artifact, staging URL)
Not started. Populate only with actual evidence.

## Final verification result
OPEN — no acceptance evidence yet.
"""


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--repo", required=True)
    parser.add_argument("--blueprint", default="blueprint (9).md")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    if args.dry_run == args.apply:
        parser.error("choose exactly one of --dry-run or --apply")
    phases = parse(Path(args.blueprint))
    plan = [{"phase": key, "title": value["title"], "tasks": [t["id"] for t in value["tasks"]]} for key, value in phases.items()]
    if args.dry_run:
        print(json.dumps({"milestones": len(plan), "implementationIssues": 116, "gateIssues": 12, "plan": plan}, ensure_ascii=False, indent=2))
        return
    existing_milestones = gh(args.repo, [f"repos/{args.repo}/milestones?state=all&per_page=100"])
    milestones = {}
    for phase, data in phases.items():
        title = f"{phase} — {data['title']}"
        match = next((m for m in existing_milestones if m["title"] == title), None)
        milestones[phase] = match or gh(args.repo, [f"repos/{args.repo}/milestones"], {"title": title, "description": f"{RELEASES[phase]} release phase from blueprint v3.1-draft."})
    existing = gh(args.repo, [f"repos/{args.repo}/issues?state=all&per_page=100"])
    marker_map = {}
    for issue in existing:
        marker = re.search(r"soena-task-id:\s*(P\d{2}-(?:S\d{2}[A-Z]?|GATE))", issue.get("body") or "")
        if marker:
            marker_map[marker.group(1)] = issue
    created = []
    for phase, data in phases.items():
        for task in data["tasks"]:
            if task["id"] in marker_map:
                continue
            created.append(gh(args.repo, [f"repos/{args.repo}/issues"], {"title": f"[{task['id']}] {task['title']}", "body": body(task, phase), "milestone": milestones[phase]["number"], "labels": ["type: task", f"phase: {phase.lower()}", f"release: {RELEASES[phase].lower()}"]}))
        gate_id = f"{phase}-GATE"
        if gate_id not in marker_map:
            task_links = {task["id"]: marker_map.get(task["id"], {}).get("html_url", "pending") for task in data["tasks"]}
            gate_body = f"""<!-- soena-task-id: {gate_id} -->
# [{gate_id}] Independent phase verification & milestone closure
Milestone: {phase} | Release: {RELEASES[phase]} | Status: OPEN

- [ ] All {phase}-Sxx implementation issues are CLOSED and link to merged PRs.
- [ ] Each closed issue has nonfabricated acceptance evidence, a logbook, exact SHA and successful phase-relevant test report.
- [ ] No stale issue, failed CI, rejected review, missing fixture, or undocumented blocker is overlooked.
- [ ] Relevant unit/backend/integration/component/native E2E/concurrency/security tests have actual outputs or written N/A justification.
- [ ] Staging deployment and smoke evidence exists where required.
- [ ] Blueprint, README, AGENTS.md, ADRs, test matrix and logbook agree.
- [ ] Gate closes only after independent verification; milestone closes last.

## Implementation issues
{chr(10).join(f'- {task["id"]}: {task_links[task["id"]]}' for task in data["tasks"])}

## Phase-specific verification
Keep this issue OPEN until the measurable exit result in blueprint section 11.2 is proven with links to actual artifacts.
"""
            created.append(gh(args.repo, [f"repos/{args.repo}/issues"], {"title": f"[{gate_id}] Independent phase verification & milestone closure", "body": gate_body, "milestone": milestones[phase]["number"], "labels": ["type: verification", "quality-gate", f"phase: {phase.lower()}", f"release: {RELEASES[phase].lower()}"]}))
    print(json.dumps({"milestones": 12, "implementationIssues": 116, "gateIssues": 12, "createdThisRun": len(created)}, indent=2))


if __name__ == "__main__":
    main()
