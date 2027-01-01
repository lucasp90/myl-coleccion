// Lee y commitea archivos de un repo con la API de GitHub.
const API = 'https://api.github.com';

export class GitHubError extends Error {
  constructor(status, detail) {
    super(/rate limit/i.test(detail) ? 'GitHub limitó los pedidos. Conectá tu token o probá en una hora.' : {
      401: 'GitHub no acepta el token: puede estar vencido o mal copiado.',
      403: 'El token no tiene permiso para guardar. Necesita Contents: Read and write en mitos-y-leyendas-cards.',
      404: 'El token no tiene acceso a mitos-y-leyendas-cards.',
    }[status] ?? `GitHub respondió ${status}: ${detail}`);
    this.status = status;
  }
}

export function createRepo(repo, token, fetchFn = (...args) => fetch(...args)) {
  async function request(path, { method = 'GET', body, raw = false } = {}) {
    const res = await fetchFn(`${API}/repos/${repo}/${path}`, {
      method,
      cache: 'no-store',
      headers: {
        Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!res.ok) throw new GitHubError(res.status, (await res.json().catch(() => ({}))).message ?? '');
    return res.json();
  }

  const readJson = (path, ref = 'main') => request(`contents/${path}?ref=${ref}`, { raw: true });

  return {
    readJson,

    async listFiles(dir) {
      const { tree } = await request(`git/trees/main:${dir}?recursive=1`);
      return tree.filter((f) => f.type === 'blob').map((f) => f.path);
    },

    uploadBlob: async (base64) => (await request('git/blobs', { method: 'POST', body: { content: base64, encoding: 'base64' } })).sha,

    /**
     * Un commit en main. `build(read)` devuelve los archivos ({path, content} o {path, sha}) a partir de lo último
     * de main; si entra otro commit antes de guardar, se vuelve a llamar sobre ese.
     */
    async commit(message, build, attempts = 4) {
      for (let i = 1; ; i++) {
        const head = (await request('git/ref/heads/main')).object.sha;
        const files = await build((path) => readJson(path, head));
        const base = (await request(`git/commits/${head}`)).tree.sha;
        const tree = await request('git/trees', {
          method: 'POST',
          body: { base_tree: base, tree: files.map((f) => ({ mode: '100644', type: 'blob', ...f })) },
        });
        const commit = await request('git/commits', { method: 'POST', body: { message, tree: tree.sha, parents: [head] } });
        try {
          await request('git/refs/heads/main', { method: 'PATCH', body: { sha: commit.sha, force: false } });
          return commit.sha;
        } catch (e) {
          if (![409, 422].includes(e.status) || i >= attempts) throw e;
        }
      }
    },
  };
}
