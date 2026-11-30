// Shared GitHub Contents API helper for persisting CMS edits & uploads on Netlify

export function getGithubConfig() {
  const token = (process.env.GITHUB_TOKEN || '').trim();
  const repo = (process.env.GITHUB_REPO || '').trim(); // owner/repo
  const branch = (process.env.GITHUB_BRANCH || 'main').trim();
  return { token, repo, branch, configured: Boolean(token && repo) };
}

export async function readRepoFile(path, requestOrigin) {
  const gh = getGithubConfig();
  if (gh.configured) {
    const url = `https://api.github.com/repos/${gh.repo}/contents/${path}?ref=${encodeURIComponent(gh.branch)}`;
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${gh.token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'us-trend-radar-admin'
      }
    });
    if (res.ok) {
      const data = await res.json();
      const text = Buffer.from(data.content || '', 'base64').toString('utf8');
      return { text, sha: data.sha };
    }
    if (res.status === 404) {
      return { text: null, sha: null };
    }
  }

  // Fallback read from deployed static origin (read-only view if GitHub API is not wired yet)
  if (requestOrigin && path.startsWith('data/') && path !== 'data/drafts.json') {
    const res = await fetch(`${requestOrigin}/${path}`);
    if (res.ok) {
      return { text: await res.text(), sha: null };
    }
  }
  return { text: null, sha: null };
}

export async function writeRepoFileBase64(path, base64Content, commitMessage, existingSha = null) {
  const gh = getGithubConfig();
  if (!gh.configured) {
    throw new Error('GITHUB_TOKEN and GITHUB_REPO environment variables must be set in Netlify to persist changes.');
  }

  let sha = existingSha;
  if (!sha) {
    const checkUrl = `https://api.github.com/repos/${gh.repo}/contents/${path}?ref=${encodeURIComponent(gh.branch)}`;
    const check = await fetch(checkUrl, {
      headers: {
        Authorization: `Bearer ${gh.token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'us-trend-radar-admin'
      }
    });
    if (check.ok) {
      const existing = await check.json();
      sha = existing.sha;
    }
  }

  const putUrl = `https://api.github.com/repos/${gh.repo}/contents/${path}`;
  const body = {
    message: commitMessage,
    content: base64Content,
    branch: gh.branch
  };
  if (sha) body.sha = sha;

  const res = await fetch(putUrl, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${gh.token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'us-trend-radar-admin'
    },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`GitHub write failed for ${path} (${res.status}): ${errText}`);
  }
  return res.json();
}

export async function writeRepoText(path, textContent, commitMessage, existingSha = null) {
  const b64 = Buffer.from(textContent, 'utf8').toString('base64');
  return writeRepoFileBase64(path, b64, commitMessage, existingSha);
}

export async function deleteRepoFile(path, commitMessage) {
  const gh = getGithubConfig();
  if (!gh.configured) return;
  const checkUrl = `https://api.github.com/repos/${gh.repo}/contents/${path}?ref=${encodeURIComponent(gh.branch)}`;
  const check = await fetch(checkUrl, {
    headers: {
      Authorization: `Bearer ${gh.token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'us-trend-radar-admin'
    }
  });
  if (!check.ok) return;
  const existing = await check.json();

  await fetch(`https://api.github.com/repos/${gh.repo}/contents/${path}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${gh.token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'us-trend-radar-admin'
    },
    body: JSON.stringify({
      message: commitMessage,
      sha: existing.sha,
      branch: gh.branch
    })
  });
}
