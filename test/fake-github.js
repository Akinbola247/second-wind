// A small GitHub that remembers forks, branches, files and pull requests. Used by tests only.
import http from 'node:http';

export function fakeGithub({ me = 'helper', slowFork = 0, repos = {} } = {}) {
  const db = { calls: [], pulls: [], repos: {}, loseNextPull: false };
  for (const [full, r] of Object.entries(repos))
    db.repos[full] = {
      default_branch: 'master',
      commits: ['tested'],
      refs: { master: 'tested' },
      files: {},
      allow_forking: true,
      ...r,
    };
  const answer = (method, url, body) => {
    const u = new URL(url, 'http://x'),
      [, , o, n, ...rest] = u.pathname.split('/').map(decodeURIComponent),
      full = `${o}/${n}`,
      r = db.repos[full],
      tail = rest.join('/');
    db.calls.push(`${method} ${u.pathname}`);
    if (!r) return [404, { message: 'Not Found' }];
    const mine = o === me || r.push,
      no = (s, message, errors) => [s, { message, errors }];
    if (method === 'GET' && tail === 'commits')
      return [200, [{ sha: r.commits.at(-1), commit: { committer: { date: '2014-01-01T00:00:00Z' } } }]];
    if (method === 'GET' && !tail)
      return [
        200,
        {
          full_name: r.now || full,
          created_at: r.born || '2013-01-01T00:00:00Z',
          default_branch: r.default_branch,
          archived: !!r.archived,
          private: !!r.private,
          allow_forking: r.allow_forking,
          has_pull_requests: r.pulls !== false,
          pull_request_creation_policy: r.policy || 'all',
          permissions: { push: !!mine },
        },
      ];
    if (method === 'POST' && tail === 'forks') {
      const old = Object.keys(db.repos).find((k) => db.repos[k].parent === full && k.startsWith(`${me}/`));
      const name = old || (db.repos[`${me}/${n}`] ? `${me}/${n}-1` : `${me}/${n}`);
      if (!old)
        db.repos[name] = {
          default_branch: r.default_branch,
          commits: [...r.commits],
          refs: { ...r.refs },
          files: {},
          parent: full,
          wait: slowFork,
        };
      return [202, { full_name: name, default_branch: r.default_branch }];
    }
    if (r.wait > 0) {
      r.wait--;
      return tail.startsWith('git/ref/') && r.wait % 2 ? no(409, 'Git Repository is empty.') : no(404, 'Not Found');
    }
    if (method === 'GET' && tail.startsWith('git/ref/heads/')) {
      const sha = r.refs[tail.slice(14)];
      return sha ? [200, { object: { sha } }] : no(404, 'Not Found');
    }
    if (method === 'GET' && tail === 'pulls')
      return [
        200,
        db.pulls
          .filter((p) => p.base === full && p.label === u.searchParams.get('head'))
          .map((p) => ({ html_url: p.html_url, state: p.state, head: { ref: p.label.split(':')[1] } })),
      ];
    if (method === 'GET' && tail.startsWith('contents/')) {
      const f = r.files[`${u.searchParams.get('ref')}:${tail.slice(9)}`];
      return f ? [200, { content: f.replace(/(.{60})/g, '$1\n'), sha: `blob-${f.length}` }] : no(404, 'Not Found');
    }
    if (r.archived) return no(403, 'Repository was archived so is read-only.');
    if (method === 'POST' && tail === 'pulls') {
      const [who, ref] = body.head.includes(':') ? body.head.split(':') : [o, body.head];
      if (r.refuse) return no(422, 'Validation Failed', [{ message: r.refuse }]);
      if (
        !Object.keys(db.repos).some(
          (k) => k.startsWith(`${who}/`) && (k === full || db.repos[k].parent === full) && db.repos[k].refs[ref],
        )
      )
        return no(422, 'Validation Failed', [{ message: 'head is invalid' }]);
      if (db.pulls.some((p) => p.base === full && p.label === `${who}:${ref}` && p.state === 'open'))
        return no(422, 'Validation Failed', [{ message: 'A pull request already exists' }]);
      const p = {
        base: full,
        label: `${who}:${ref}`,
        state: 'open',
        html_url: `https://github.com/${full}/pull/${db.pulls.length + 1}`,
        ...{ title: body.title, body: body.body, into: body.base },
      };
      db.pulls.push(p);
      if (db.loseNextPull) {
        db.loseNextPull = false;
        return no(422, 'timed out');
      }
      return [201, p];
    }
    if (!mine) return no(404, 'Not Found');
    if (method === 'POST' && tail === 'merge-upstream') {
      r.commits = [...new Set([...r.commits, ...db.repos[r.parent].commits])];
      return [200, {}];
    }
    if (method === 'POST' && tail === 'git/refs') {
      const name = body.ref.replace('refs/heads/', '');
      if (r.refs[name]) return no(422, 'Reference already exists');
      if (!r.commits.includes(body.sha)) return no(422, 'Object does not exist');
      r.refs[name] = body.sha;
      return [201, {}];
    }
    if (method === 'PUT' && tail.startsWith('contents/')) {
      const k = `${body.branch}:${tail.slice(9)}`;
      if (!r.refs[body.branch]) return no(404, 'Branch not found');
      if (r.files[k] && !body.sha) return no(422, '"sha" wasn\'t supplied.');
      r.files[k] = body.content;
      return [201, {}];
    }
    return no(404, 'Not Found');
  };
  const fetchImpl = async (url, o = {}) => {
    const [status, j] = answer(o.method || 'GET', url.replace(/^http:\/\/[^/]+/, ''), o.body && JSON.parse(o.body));
    return { ok: status < 300, status, json: async () => j };
  };
  const listen = () =>
    new Promise((ok) => {
      const s = http
        .createServer((req, res) => {
          let b = '';
          req
            .on('data', (d) => {
              b += d;
            })
            .on('end', () => {
              const [status, j] = answer(req.method, req.url, b && JSON.parse(b));
              res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(j));
            });
        })
        .listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${s.address().port}`, close: () => s.close() }));
    });
  return { db, fetchImpl, listen, writes: () => db.calls.filter((c) => !c.startsWith('GET')) };
}
