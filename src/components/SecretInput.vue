<script setup lang="ts">
import { ref } from 'vue';

/**
 * A masked input for API tokens and webhook secrets that browsers and
 * password managers do not treat as a login password.
 *
 * Browsers ignore `autocomplete="off"` on `type="password"` fields and pair
 * them with the preceding text field as username, so they would fill in saved
 * credentials. Where supported, the value is masked with CSS on a plain text
 * field instead; otherwise `new-password` at least prevents filling.
 */
defineProps<{
  inputId?: string;
  placeholder?: string;
  required?: boolean;
}>();

const model = defineModel<string>({ required: true });

const cssMasking = typeof CSS !== 'undefined' && CSS.supports('-webkit-text-security', 'disc');
const revealed = ref(false);
</script>

<template>
  <div class="relative">
    <input
      :id="inputId"
      v-model="model"
      class="input pr-9 font-mono"
      :class="{ 'secret-masked': cssMasking && !revealed }"
      :type="cssMasking || revealed ? 'text' : 'password'"
      :autocomplete="cssMasking ? 'off' : 'new-password'"
      :placeholder="placeholder"
      :required="required"
      spellcheck="false"
      autocapitalize="off"
      autocorrect="off"
      data-1p-ignore
      data-lpignore="true"
      data-bwignore
      data-form-type="other"
    />
    <button
      type="button"
      class="muted absolute inset-y-0 right-0 flex w-9 items-center justify-center hover:text-zinc-900 dark:hover:text-zinc-100"
      :title="revealed ? 'Hide' : 'Show'"
      :aria-label="revealed ? 'Hide value' : 'Show value'"
      :aria-pressed="revealed"
      @click="revealed = !revealed"
    >
      <span :class="revealed ? 'i-lucide-eye-off' : 'i-lucide-eye'" />
    </button>
  </div>
</template>

<style scoped>
.secret-masked {
  -webkit-text-security: disc;
}
</style>
