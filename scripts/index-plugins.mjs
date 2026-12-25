// Indexes public GitHub repositories tagged with `luna-plugin` that contain a
// valid `plugin.json` manifest (at the root or inside a subdirectory for
// monorepos) and outputs a static `index.json` compatible with the Luna site.
//
// Usage:
//   GITHUB_TOKEN=... node scripts/index-plugins.mjs [output-path] [previous-index-path]

import fs from 'node:fs/promises';
import path from 'node:path';

const TOPIC = process.env.PLUGIN_TOPIC || 'luna-plugin';
const QUERY = `topic:${TOPIC} is:public archived:false`;
const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';
const OUT_PATH = process.argv[2] || 'index.json';
const PREV_PATH = process.argv[3] || OUT_PATH;
const MAX_REPOS = Number(process.env.MAX_REPOS || 300);

const headers = {
  Accept: 'application/vnd.github+json',
  'User-Agent': 'luna-plugins-indexer/1.0',
  'X-GitHub-Api-Version': '2022-11-28',
  ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
};

async function gh(url) {
  const res = await fetch(url, { headers });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`GitHub API ${res.status} for ${url}: ${body.slice(0, 200)}`);
  }
  return res.json();
}

async function readPrevious(filePath) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const data = JSON.parse(raw);
    const map = new Map();
    if (Array.isArray(data.plugins)) {
      for (const p of data.plugins) map.set(p.fullName, p);
    }
    return map;
  } catch {
    return new Map();
  }
}

function isValidManifest(m) {
  if (!m || typeof m !== 'object') return false;
  if (typeof m.name !== 'string' || !m.name.trim()) return false;
  const hasEntry =
    typeof m.main === 'string' ||
    typeof m.entry === 'string' ||
    typeof m.css === 'string' ||
    typeof m.background === 'string' ||
    typeof m.go === 'string';
  return hasEntry;
}

function normalizeManifest(manifestPath, raw, repoName) {
  return {
    path: manifestPath,
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : repoName,
    name: raw.name.trim(),
    version: typeof raw.version === 'string' ? raw.version.trim() : undefined,
    description: typeof raw.description === 'string' ? raw.description.trim() : undefined,
    apiVersion: typeof raw.api === 'string' ? raw.api.trim() : undefined,
    hasGo: Boolean(raw.go),
    hasTheme: Boolean(raw.css || raw.background),
  };
}

async function fetchManifests(repo) {
  const branch = encodeURIComponent(repo.default_branch || 'main');
  const treeData = await gh(
    `https://api.github.com/repos/${repo.full_name}/git/trees/${branch}?recursive=1`,
  );
  const files = (treeData.tree || [])
    .filter(
      (item) =>
        item.type === 'blob' &&
        (item.path === 'plugin.json' || item.path.endsWith('/plugin.json')) &&
        !item.path.includes('node_modules/') &&
        !item.path.includes('/dist/') &&
        !item.path.includes('/build/'),
    )
    .slice(0, 12);

  if (files.length === 0) return { manifests: [], status: 'missing' };

  const manifests = [];
  let sawInvalid = false;

  for (const file of files) {
    try {
      const rawUrl = `https://raw.githubusercontent.com/${repo.full_name}/${branch}/${file.path}`;
      const res = await fetch(rawUrl, { headers: { 'User-Agent': 'luna-plugins-indexer/1.0' } });
      if (!res.ok) continue;
      const json = await res.json();
      if (isValidManifest(json)) {
        const dirName = path.posix.dirname(file.path);
        const fallbackId = dirName === '.' ? repo.name : path.posix.basename(dirName);
        manifests.push(normalizeManifest(file.path, json, fallbackId));
      } else {
        sawInvalid = true;
      }
    } catch {
      sawInvalid = true;
    }
  }

  if (manifests.length === 0) return { manifests: [], status: sawInvalid ? 'invalid' : 'missing' };
  return { manifests, status: 'ok' };
}

function computeDelta(prevHistory, nowMs, stars, days) {
  if (!Array.isArray(prevHistory) || prevHistory.length === 0) return 0;
  const cutoff = nowMs - days * 86_400_000;
  // Find oldest snapshot inside the window (or closest prior one).
  let ref = prevHistory[0];
  for (const h of prevHistory) {
    const t = Date.parse(h.at);
    if (!Number.isNaN(t) && t >= cutoff) {
      ref = h;
      break;
    }
  }
  return Math.max(0, stars - (ref.stars ?? stars));
}

async function main() {
  const now = new Date();
  const nowIso = now.toISOString();
  const nowMs = now.getTime();
  const previous = await readPrevious(PREV_PATH);

  const collected = [];
  let page = 1;
  let totalCount = 0;

  while (collected.length < MAX_REPOS) {
    const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(QUERY)}&sort=stars&order=desc&per_page=100&page=${page}`;
    const data = await gh(url);
    totalCount = data.total_count || 0;
    const items = Array.isArray(data.items) ? data.items : [];
    if (items.length === 0) break;
    collected.push(...items);
    if (collected.length >= totalCount || items.length < 100) break;
    page += 1;
  }

  const plugins = [];
  let missingManifestCount = 0;
  let invalidManifestCount = 0;
  let unavailableRepositoryCount = 0;

  for (const repo of collected) {
    try {
      const { manifests, status } = await fetchManifests(repo);
      if (status === 'missing') {
        missingManifestCount += 1;
        continue;
      }
      if (status === 'invalid') {
        invalidManifestCount += 1;
        continue;
      }

      const prev = previous.get(repo.full_name);
      const stars = repo.stargazers_count || 0;
      const history = Array.isArray(prev?.starHistory)
        ? [...prev.starHistory.filter((h) => nowMs - Date.parse(h.at) <= 35 * 86_400_000)]
        : [];
      const last = history.at(-1);
      if (!last || nowMs - Date.parse(last.at) >= 6 * 3_600_000 || last.stars !== stars) {
        history.push({ at: nowIso, stars });
      }

      plugins.push({
        id: repo.id,
        fullName: repo.full_name,
        owner: repo.owner?.login || '',
        avatarUrl: repo.owner?.avatar_url || '',
        name: repo.name,
        description: repo.description || '',
        url: repo.html_url,
        stars,
        forks: repo.forks_count || 0,
        openIssues: repo.open_issues_count || 0,
        language: repo.language || '',
        topics: Array.isArray(repo.topics) ? repo.topics : [],
        createdAt: repo.created_at,
        updatedAt: repo.updated_at,
        pushedAt: repo.pushed_at,
        manifests,
        firstSeenAt: prev?.firstSeenAt || nowIso,
        starsDelta7d: computeDelta(history, nowMs, stars, 7),
        starsDelta30d: computeDelta(history, nowMs, stars, 30),
        starHistory: history,
      });
    } catch (err) {
      console.warn(`Skipping ${repo.full_name}: ${err.message}`);
      unavailableRepositoryCount += 1;
    }
  }

  const pluginCount = plugins.reduce((sum, p) => sum + p.manifests.length, 0);
  const output = {
    schemaVersion: 1,
    generatedAt: nowIso,
    pluginCount,
    repositoryCount: plugins.length,
    source: {
      provider: 'github',
      query: QUERY,
      totalCount,
      collectedCount: collected.length,
      missingManifestCount,
      invalidManifestCount,
      unavailableRepositoryCount,
      truncated: totalCount > collected.length,
    },
    plugins,
  };

  await fs.mkdir(path.dirname(path.resolve(OUT_PATH)), { recursive: true });
  await fs.writeFile(OUT_PATH, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  console.log(
    `Indexed ${plugins.length} repositories (${pluginCount} plugins) from ${totalCount} matches -> ${OUT_PATH}`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
