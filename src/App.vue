<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import ReposPanel from './components/ReposPanel.vue';
import RulesetsView from './components/RulesetsView.vue';
import SettingsView from './components/SettingsView.vue';
import TokensPanel from './components/TokensPanel.vue';
import VaultGate from './components/VaultGate.vue';
import WebhooksView from './components/WebhooksView.vue';
import { useVault } from './composables/useVault';
import { rateLimit } from './lib/github';

const TABS = [
  { id: 'repositories', label: 'Repositories', icon: 'i-lucide-folder-git-2' },
  { id: 'settings', label: 'Settings', icon: 'i-lucide-sliders-horizontal' },
  { id: 'webhooks', label: 'Webhooks', icon: 'i-lucide-webhook' },
  { id: 'rulesets', label: 'Rulesets', icon: 'i-lucide-shield-check' },
  { id: 'tokens', label: 'Tokens', icon: 'i-lucide-key-round' },
] as const;

type TabId = (typeof TABS)[number]['id'];

function tabFromHash(): TabId {
  const hash = location.hash.slice(1);
  return TABS.find((t) => t.id === hash)?.id ?? 'repositories';
}

const vault = useVault();
const tab = ref<TabId>(tabFromHash());

watch(tab, (value) => history.replaceState(null, '', `#${value}`));
globalThis.addEventListener('hashchange', () => {
  tab.value = tabFromHash();
});

const rateLimitText = computed(() => {
  const value = rateLimit.value;
  return value
    ? `${value.remaining}/${value.limit} API requests left, resets ${value.reset.toLocaleTimeString()}`
    : null;
});
</script>

<template>
  <div class="min-h-screen flex flex-col">
    <header class="border-b border-zinc-200 bg-white dark:(border-zinc-800 bg-zinc-900)">
      <div class="mx-auto max-w-screen-2xl flex items-center gap-3 px-4 py-3">
        <span class="i-lucide-git-compare-arrows text-2xl text-emerald-600" aria-hidden="true" />
        <div class="min-w-0">
          <h1 class="text-lg font-semibold leading-tight">gh-repo-sync</h1>
          <p class="muted truncate text-xs">
            Compare and sync settings, webhooks and rulesets across GitHub repositories
          </p>
        </div>
        <div class="ml-auto flex items-center gap-2">
          <span v-if="rateLimitText" class="muted hidden text-xs md:inline" :title="rateLimitText">
            <span class="i-lucide-gauge" /> {{ rateLimit?.remaining }}/{{ rateLimit?.limit }}
          </span>
          <button
            v-if="vault.status.value === 'unlocked'"
            class="btn btn-sm"
            type="button"
            title="Forget the decryption key (also on this device) until the passphrase is entered again"
            @click="vault.lock()"
          >
            <span class="i-lucide-lock" /> Lock
          </button>
          <a
            class="btn btn-sm"
            href="https://github.com/Shinigami92/gh-repo-sync"
            target="_blank"
            rel="noopener noreferrer"
            title="Source code on GitHub"
          >
            <span class="i-lucide-code-xml" /> Source
          </a>
        </div>
      </div>
      <nav
        v-if="vault.status.value === 'unlocked'"
        class="mx-auto max-w-screen-2xl flex gap-1 overflow-x-auto px-4"
      >
        <button
          v-for="t in TABS"
          :key="t.id"
          type="button"
          class="flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors"
          :class="
            tab === t.id
              ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
              : 'border-transparent text-zinc-600 hover:text-zinc-900 dark:(text-zinc-400 hover:text-zinc-100)'
          "
          @click="tab = t.id"
        >
          <span :class="t.icon" /> {{ t.label }}
        </button>
      </nav>
    </header>

    <main class="mx-auto w-full max-w-screen-2xl flex-1 px-4 py-6">
      <VaultGate v-if="vault.status.value !== 'unlocked'" />
      <template v-else>
        <ReposPanel v-if="tab === 'repositories'" @go-to-tokens="tab = 'tokens'" />
        <SettingsView v-else-if="tab === 'settings'" />
        <WebhooksView v-else-if="tab === 'webhooks'" />
        <RulesetsView v-else-if="tab === 'rulesets'" />
        <TokensPanel v-else-if="tab === 'tokens'" />
      </template>
    </main>

    <footer class="muted border-t border-zinc-200 py-4 text-center text-xs dark:border-zinc-800">
      Runs entirely in your browser. Tokens are encrypted with your passphrase and only sent to
      api.github.com. MIT licensed.
    </footer>
  </div>
</template>
