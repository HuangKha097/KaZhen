import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export function retentionPlan(successful, keep = 7) {
  const sorted = [...successful].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id - a.id);
  return { keep: sorted.slice(0, keep), remove: sorted.slice(keep) };
}

export async function maintainArtifacts({ repository, token, scope, request = fetch }) {
  if (!/^[\w-]+\/[\w.-]+$/.test(repository || '') || !/^preview-kazhen_dev$/.test(scope || '') || !token) {
    throw new Error('Explicit repository, preview scope and Actions token required');
  }
  const api = async (route, method = 'GET') => {
    const response = await request(`https://api.github.com/repos/${repository}${route ? `/${route}` : ''}`, {
      method, headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28' }, redirect: 'error' });
    if (!response.ok) throw new Error(`GitHub ${method} ${route || 'repository'} failed: ${response.status}`);
    return response.status === 204 ? null : response.json();
  };
  const repo = await api('');
  if (!repo.private) throw new Error('Backup artifacts require a private repository');
  const list = async () => {
    const all = [];
    for (let page = 1; ; page++) {
      const result = await api(`actions/artifacts?per_page=100&page=${page}`);
      all.push(...result.artifacts);
      if (result.artifacts.length < 100) return all;
    }
  };
  const artifacts = await list();
  const candidates = artifacts.filter(a => !a.expired &&
    new RegExp(`^kazhen-backup-${scope}-[0-9]+-[0-9]+$`).test(a.name));
  const successful = [];
  for (const artifact of candidates) {
    const run = await api(`actions/runs/${artifact.workflow_run.id}`);
    if (run.path !== '.github/workflows/backup.yml' || run.head_repository?.full_name !== repository) continue;
    let backupSucceeded = false;
    for (let page = 1; ; page++) {
      const result = await api(`actions/runs/${run.id}/attempts/${run.run_attempt}/jobs?per_page=100&page=${page}`);
      if (result.jobs.some(job => job.name === 'Backup and Encrypt MongoDB Atlas' && job.conclusion === 'success')) backupSucceeded = true;
      if (result.jobs.length < 100) break;
    }
    if (backupSucceeded) successful.push(artifact);
  }
  const plan = retentionPlan(successful);
  if (!plan.keep.length) throw new Error('No successful backup available');
  const ageMs = Date.now() - Date.parse(plan.keep[0].created_at);
  if (ageMs < 0 || ageMs > 24 * 60 * 60 * 1000) throw new Error('Latest successful artifact is older than 24h');
  for (const artifact of plan.remove) await api(`actions/artifacts/${artifact.id}`, 'DELETE');
  const remaining = await list();
  const ids = new Set(remaining.filter(a => !a.expired).map(a => a.id));
  if (plan.keep.some(a => !ids.has(a.id)) || plan.remove.some(a => ids.has(a.id))) throw new Error('Retention verification failed');
  const repositoryArtifactBytes = remaining.filter(a => !a.expired).reduce((sum, a) => sum + a.size_in_bytes, 0);
  if (repositoryArtifactBytes > 500 * 1024 * 1024) throw new Error('Repository artifact storage exceeds plan 500 MiB ceiling');
  return { checkedAt: new Date().toISOString(), repository, scope, policy: 'latest 7 successful backup jobs',
    retained: plan.keep.map(a => ({ id: a.id, runId: a.workflow_run.id, createdAt: a.created_at, bytes: a.size_in_bytes })),
    removedIds: plan.remove.map(a => a.id), successfulCopies: plan.keep.length,
    bootstrapComplete: plan.keep.length === 7, latestArtifactAgeMs: ageMs, repositoryArtifactBytes };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = await maintainArtifacts({ repository: process.env.GITHUB_REPOSITORY,
      token: process.env.GITHUB_TOKEN, scope: process.env.BACKUP_SCOPE });
    const output = JSON.stringify(result, null, 2);
    console.log(output);
    if (process.env.GITHUB_STEP_SUMMARY) await fs.appendFile(process.env.GITHUB_STEP_SUMMARY, `\n\`\`\`json\n${output}\n\`\`\`\n`);
  } catch (error) {
    console.error('Backup retention/freshness verification failed; inspect scoped artifact/job metadata.');
    if (/^(GitHub |No successful|Latest successful|Retention verification|Repository artifact|Explicit repository|Backup artifacts)/.test(error.message)) console.error(error.message);
    process.exitCode = 1;
  }
}
