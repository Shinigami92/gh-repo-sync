<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRepos } from '../composables/useRepos';
import { DEFAULT_OWNER, useVault } from '../composables/useVault';
import { getAuthenticatedUser } from '../lib/github';
import {
  CLASSIC_SCOPES,
  maskToken,
  newClassicTokenUrl,
  newTokenUrl,
  ownersOf,
  REQUIRED_PERMISSIONS,
} from '../lib/token';
import SecretInput from './SecretInput.vue';

const vault = useVault();
const { repos, refreshForToken } = useRepos();

const owner = ref('');
const token = ref('');
const readOnly = ref(false);
const busy = ref(false);
const error = ref<string | null>(null);

const uncoveredOwners = computed(() =>
  ownersOf(repos.value).filter((o) => vault.tokenFor(o) === null),
);

async function save(): Promise<void> {
  error.value = null;
  busy.value = true;
  try {
    const value = token.value.trim();
    const user = await getAuthenticatedUser(value);
    const entryOwner = owner.value.trim().toLowerCase() || DEFAULT_OWNER;
    await vault.setToken({
      owner: entryOwner,
      token: value,
      login: user.login,
      readOnly: readOnly.value,
    });
    void refreshForToken(entryOwner);
    owner.value = '';
    token.value = '';
    readOnly.value = false;
  } catch (error_) {
    error.value = `Token check failed: ${error_ instanceof Error ? error_.message : String(error_)}`;
  } finally {
    busy.value = false;
  }
}

async function remove(entryOwner: string): Promise<void> {
  if (confirm(`Remove the token for "${entryOwner}"?`)) {
    await vault.removeToken(entryOwner);
  }
}
</script>

<template>
  <div class="grid gap-6 lg:grid-cols-[1fr_24rem]">
    <section class="space-y-4">
      <div class="card">
        <h2 class="mb-3 flex items-center gap-2 font-semibold">
          <span class="i-lucide-key-round" /> Tokens
        </h2>
        <p v-if="vault.tokens.value.length === 0" class="muted text-sm">No tokens yet.</p>
        <table v-else class="w-full text-sm">
          <thead class="muted text-left text-xs uppercase">
            <tr>
              <th class="py-1 pr-3">Owner</th>
              <th class="py-1 pr-3">User</th>
              <th class="py-1 pr-3">Token</th>
              <th class="py-1 pr-3" title="Read-only tokens are only used to compare">Read-only</th>
              <th class="py-1 pr-3">Added</th>
              <th />
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="entry in vault.tokens.value"
              :key="entry.owner"
              class="border-t border-zinc-100 dark:border-zinc-800"
            >
              <td class="py-2 pr-3 font-medium">
                {{ entry.owner === DEFAULT_OWNER ? 'Default (all other owners)' : entry.owner }}
              </td>
              <td class="py-2 pr-3">{{ entry.login ?? '—' }}</td>
              <td class="py-2 pr-3"><code class="code">{{ maskToken(entry.token) }}</code></td>
              <td class="py-2 pr-3">
                <input
                  type="checkbox"
                  class="accent-emerald-600"
                  :checked="entry.readOnly === true"
                  :aria-label="`Use the token for ${entry.owner} only to compare`"
                  @change="void vault.setReadOnly(entry.owner, entry.readOnly !== true)"
                />
              </td>
              <td class="muted py-2 pr-3">{{ new Date(entry.addedAt).toLocaleDateString() }}</td>
              <td class="py-2 text-right">
                <button class="btn btn-sm btn-danger" type="button" @click="remove(entry.owner)">
                  <span class="i-lucide-trash-2" />
                </button>
              </td>
            </tr>
          </tbody>
        </table>
        <p
          v-if="uncoveredOwners.length > 0"
          class="mt-3 flex items-start gap-1.5 text-sm text-amber-700 dark:text-amber-400"
        >
          <span class="i-lucide-triangle-alert mt-0.5" />
          <span>
            No token for:
            <template v-for="(o, index) in uncoveredOwners" :key="o"
              ><template v-if="index > 0">, </template
              ><button
                class="underline"
                type="button"
                :title="`Add a token for ${o}`"
                @click="owner = o"
              >
                {{ o }}
              </button></template
            >
          </span>
        </p>
      </div>

      <form class="card space-y-3" autocomplete="off" @submit.prevent="save">
        <h3 class="font-semibold">Add or replace a token</h3>
        <label class="block space-y-1">
          <span class="text-sm font-medium">Owner (user or organization)</span>
          <input
            v-model="owner"
            class="input"
            list="token-owners"
            placeholder="Leave empty to use it for every owner without its own token"
            autocomplete="off"
            name="token-owner"
            data-1p-ignore
            data-lpignore="true"
            data-bwignore
            data-form-type="other"
          />
          <datalist id="token-owners">
            <option v-for="o in ownersOf(repos)" :key="o" :value="o" />
          </datalist>
        </label>
        <label class="block space-y-1">
          <span class="text-sm font-medium">Personal access token</span>
          <SecretInput v-model="token" placeholder="github_pat_…" required />
        </label>
        <label class="flex cursor-pointer items-start gap-2 text-sm">
          <input v-model="readOnly" type="checkbox" class="mt-0.5 accent-emerald-600" />
          <span>
            <span class="font-medium">Read-only (compare only)</span>
            <span class="muted block text-xs">
              Repositories using this token are never offered as sync targets. Create the token with
              read permissions only, so GitHub rejects any change as well.
            </span>
          </span>
        </label>
        <p v-if="error" class="text-sm text-red-600 dark:text-red-400">{{ error }}</p>
        <button class="btn btn-primary" type="submit" :disabled="busy || !token.trim()">
          <span :class="busy ? 'i-lucide-loader-circle animate-spin' : 'i-lucide-save'" />
          Verify &amp; save
        </button>
      </form>
    </section>

    <aside class="card h-fit space-y-3 text-sm">
      <h3 class="font-semibold">Creating a token</h3>
      <p class="muted">
        A fine-grained token belongs to exactly one resource owner. To work with repositories of
        several users or organizations, add one token per owner. Organizations may need to approve
        the token first.
      </p>
      <p class="font-medium">Repository permissions:</p>
      <ul class="space-y-1">
        <li v-for="p in REQUIRED_PERMISSIONS" :key="p.name">
          <span class="font-medium">{{ p.name }}</span>: {{ p.access }}
          <span class="muted">({{ p.reason }})</span>
        </li>
      </ul>
      <p class="muted">Read-only access is enough to compare; write access is needed to sync.</p>
      <div class="flex flex-wrap gap-2">
        <a class="btn btn-sm" :href="newTokenUrl()" target="_blank" rel="noopener noreferrer">
          <span class="i-lucide-external-link" /> New token
        </a>
        <a
          v-for="o in uncoveredOwners"
          :key="o"
          class="btn btn-sm"
          :href="newTokenUrl(o)"
          target="_blank"
          rel="noopener noreferrer"
        >
          <span class="i-lucide-external-link" /> for {{ o }}
        </a>
      </div>
      <p class="muted">
        Only want to compare, e.g. a fragile production repository? A
        <a class="underline" :href="newTokenUrl('', true)" target="_blank" rel="noopener noreferrer"
          >read-only token</a
        >
        (read permissions instead of write) can't change anything.
      </p>
      <div v-if="uncoveredOwners.length > 0" class="flex flex-wrap gap-2">
        <a
          v-for="o in uncoveredOwners"
          :key="o"
          class="btn btn-sm"
          :href="newTokenUrl(o, true)"
          target="_blank"
          rel="noopener noreferrer"
        >
          <span class="i-lucide-eye" /> read-only for {{ o }}
        </a>
      </div>

      <details class="border-t border-zinc-200 pt-3 dark:border-zinc-800">
        <summary class="cursor-pointer font-medium">
          GitHub says “Cannot find the specified resource owner”?
        </summary>
        <div class="mt-2 space-y-2">
          <p class="muted">
            Fine-grained tokens can only target your own account and organizations you are a
            <em>member</em> of. If you are an outside collaborator (e.g. admin of a single
            repository), use a classic token with the scopes
            <code v-for="scope in CLASSIC_SCOPES" :key="scope" class="code mr-1">{{ scope }}</code>
            instead and save it for that owner here.
          </p>
          <p class="text-amber-700 dark:text-amber-400">
            <span class="i-lucide-triangle-alert" /> A classic token can access every repository you
            can access, so give it a short expiration.
          </p>
          <div class="flex flex-wrap gap-2">
            <a
              v-for="o in uncoveredOwners.length > 0 ? uncoveredOwners : ['']"
              :key="o"
              class="btn btn-sm"
              :href="newClassicTokenUrl(o)"
              target="_blank"
              rel="noopener noreferrer"
            >
              <span class="i-lucide-external-link" />
              {{ o === '' ? 'New classic token' : `classic for ${o}` }}
            </a>
          </div>
        </div>
      </details>
    </aside>
  </div>
</template>
