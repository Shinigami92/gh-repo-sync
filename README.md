# gh-repo-sync

Compare and sync repository **settings**, **webhooks** and **rulesets** across many GitHub repositories — right in your browser.

**→ [shinigami92.github.io/gh-repo-sync](https://shinigami92.github.io/gh-repo-sync/)**

There is no backend. Everything (your tokens, the repository list and the fetched data) stays in your browser's `localStorage`, and the app only talks to `api.github.com`.

## Features

- Register any number of repositories (`owner/repo` or GitHub URLs, several at once, or pick them from a user's or organization's repository list) and pick one as the **reference**. Reorder them by drag and drop.
- Built for many repositories: filter by name or owner, show only differences, and switch to a compact view with status icons.
- **Settings**: merge options, commit message defaults, features (issues, wiki, …) and security settings side by side, with differences highlighted. Sync a single setting or all settings at once.
- **Webhooks**: matched by payload URL; compares events, active state, content type, SSL verification and whether a secret is set. Create, update or delete webhooks in other repositories.
- **Rulesets**: repository rulesets are matched by name and compared rule by rule (list order is ignored). Create, update or delete rulesets in other repositories. Rulesets inherited from organizations are shown read-only.
- Every change shows a path-by-path diff first and is only written after you confirm it.

## Tokens

Use [fine-grained personal access tokens](https://github.com/settings/personal-access-tokens/new) with these **repository permissions**:

| Permission     | Access         | Used for                         |
| -------------- | -------------- | -------------------------------- |
| Administration | Read and write | repository settings and rulesets |
| Webhooks       | Read and write | repository webhooks              |
| Metadata       | Read-only      | always required                  |

Read-only access is enough to compare. A fine-grained token belongs to **one resource owner** (user or organization), so add one token per owner; a token added without an owner is used as the default for all other owners. Organizations may have to approve fine-grained tokens first.

To only compare a repository (e.g. a fragile production repository), create a fine-grained token with **read** instead of write permissions and tick **Read-only** when adding it. Such repositories are never offered as sync targets, and GitHub would reject any change anyway.

Fine-grained tokens can only target your own account and organizations you are a **member** of. For repositories where you are an outside collaborator (e.g. admin of a single repository of an organization), GitHub answers “Cannot find the specified resource owner”; use a [classic token](https://github.com/settings/tokens/new?scopes=repo,admin:repo_hook&description=gh-repo-sync) with the `repo` and `admin:repo_hook` scopes instead and save it for that owner. A classic token can access every repository you can access, so give it a short expiration.

## Security

- Tokens are encrypted with AES-GCM-256. The key is derived from your passphrase with PBKDF2-SHA256 (600 000 iterations) and is kept in memory only, as a non-extractable `CryptoKey`.
- The fetched data is cached encrypted with the same key, because webhook URLs often contain credentials.
- When unlocking you can let the browser remember the key for 1, 7 or 30 days, so reloads skip the passphrase. It is stored as a non-extractable `CryptoKey` in IndexedDB. Without that, the vault locks itself after 30 minutes without interaction. "Lock" always forgets the key.
- The production build ships a strict Content Security Policy that only allows connections to `api.github.com`.
- Webhook secrets can not be read from GitHub. When creating webhooks you can enter the secret in the sync dialog; existing webhooks keep their secret unless you enter a new one.

Encryption at rest protects against someone reading your browser storage. It does not protect against malicious code running on the page while the vault is unlocked, so only use builds you trust.

## Development

Requires Node.js 26 and pnpm (see `packageManager` in `package.json`).

```sh
pnpm install
pnpm dev          # start the dev server
pnpm preflight    # format, lint, type check and build
```

Built with Vue, Vite, UnoCSS (Lucide icons via Iconify), oxlint and oxfmt. Pushes to `main` are deployed to GitHub Pages by `.github/workflows/deploy.yml`.

## License

[MIT](./LICENSE)
