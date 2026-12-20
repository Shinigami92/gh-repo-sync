<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { REMEMBER_OPTIONS, useVault } from '../composables/useVault';

const MIN_PASSPHRASE_LENGTH = 8;
const REMEMBER_STORAGE_KEY = 'gh-repo-sync:remember';
const DEFAULT_REMEMBER_MS = REMEMBER_OPTIONS[2].ms;

const vault = useVault();
const passphrase = ref('');
const confirmation = ref('');
const error = ref<string | null>(null);
const busy = ref(false);
const storedRemember = Number(localStorage.getItem(REMEMBER_STORAGE_KEY) ?? DEFAULT_REMEMBER_MS);
const rememberMs = ref<number>(
  REMEMBER_OPTIONS.some((o) => o.ms === storedRemember) ? storedRemember : DEFAULT_REMEMBER_MS,
);
watch(rememberMs, () => {
  localStorage.setItem(REMEMBER_STORAGE_KEY, String(rememberMs.value));
});

const isSetup = computed(() => vault.status.value === 'empty');

async function submit(): Promise<void> {
  error.value = null;
  if (isSetup.value) {
    if (passphrase.value.length < MIN_PASSPHRASE_LENGTH) {
      error.value = `Use at least ${MIN_PASSPHRASE_LENGTH} characters.`;
      return;
    }
    if (passphrase.value !== confirmation.value) {
      error.value = 'The passphrases do not match.';
      return;
    }
  }
  busy.value = true;
  try {
    await (isSetup.value
      ? vault.create(passphrase.value, rememberMs.value)
      : vault.unlock(passphrase.value, rememberMs.value));
    passphrase.value = '';
    confirmation.value = '';
  } catch (error_) {
    error.value = error_ instanceof Error ? error_.message : String(error_);
  } finally {
    busy.value = false;
  }
}

function reset(): void {
  if (confirm('Delete the encrypted tokens, the repository list and all cached data?')) {
    vault.destroy();
  }
}
</script>

<template>
  <div class="mx-auto max-w-md">
    <p
      v-if="vault.status.value === 'restoring'"
      class="muted flex items-center justify-center gap-2 py-12 text-sm"
    >
      <span class="i-lucide-loader-circle animate-spin" /> Unlocking…
    </p>
    <form v-else class="card space-y-4" @submit.prevent="submit">
      <div class="flex items-center gap-2">
        <span class="i-lucide-lock-keyhole text-2xl text-emerald-600" />
        <h2 class="text-lg font-semibold">
          {{ isSetup ? 'Create a passphrase' : 'Unlock' }}
        </h2>
      </div>

      <p v-if="isSetup" class="muted text-sm">
        Your GitHub tokens are encrypted in this browser (AES-GCM, key derived with PBKDF2-SHA256)
        using this passphrase. It is never stored or sent anywhere — if you forget it, you have to
        start over.
      </p>
      <p v-else class="muted text-sm">Enter your passphrase to decrypt your tokens.</p>

      <label class="block space-y-1">
        <span class="text-sm font-medium">Passphrase</span>
        <input
          v-model="passphrase"
          class="input"
          type="password"
          :autocomplete="isSetup ? 'new-password' : 'current-password'"
          required
          autofocus
        />
      </label>
      <label v-if="isSetup" class="block space-y-1">
        <span class="text-sm font-medium">Repeat passphrase</span>
        <input
          v-model="confirmation"
          class="input"
          type="password"
          autocomplete="new-password"
          required
        />
      </label>

      <label class="block space-y-1">
        <span class="text-sm font-medium">On this device</span>
        <select v-model="rememberMs" class="input">
          <option v-for="option in REMEMBER_OPTIONS" :key="option.ms" :value="option.ms">
            {{ option.label }}
          </option>
        </select>
        <span class="muted block text-xs">
          Remembering keeps the (non-exportable) decryption key in this browser, so reloads skip the
          passphrase. "Lock" forgets it immediately.
        </span>
      </label>

      <p v-if="error" class="flex items-center gap-1.5 text-sm text-red-600 dark:text-red-400">
        <span class="i-lucide-circle-x" /> {{ error }}
      </p>

      <div class="flex items-center gap-2">
        <button class="btn btn-primary" type="submit" :disabled="busy">
          <span :class="busy ? 'i-lucide-loader-circle animate-spin' : 'i-lucide-key-round'" />
          {{ isSetup ? 'Create vault' : 'Unlock' }}
        </button>
        <button v-if="!isSetup" class="btn btn-danger ml-auto" type="button" @click="reset">
          <span class="i-lucide-trash-2" /> Reset everything
        </button>
      </div>
    </form>
  </div>
</template>
