<!--
    Copyright (c) 2026 Sundsvalls Kommun
-->

<script lang="ts">
  import { getEneo } from "$lib/core/Eneo";
  import {
    fetchActiveOperationalMessages,
    refreshActiveOperationalMessages
  } from "../activeOperationalMessages";
  import type { OperationalMessageBanner } from "../operationalMessageForm";
  import OperationalMessageBanners from "./OperationalMessageBanners.svelte";

  type Props = {
    /**
     * The assistant being used; shows the messages for it, its space, its model
     * and its model's provider.
     */
    assistantId: string;
  };

  const { assistantId }: Props = $props();

  const eneo = getEneo();

  let messages = $state<OperationalMessageBanner[]>([]);

  $effect(() => {
    const id = assistantId;
    let current = true;
    const load = (first: boolean) =>
      fetchActiveOperationalMessages(eneo, id)
        .then((items) => {
          if (current) messages = items;
        })
        // Non-essential: without them the chat shows no targeted messages.
        // A failed refresh keeps what already shows.
        .catch(() => {
          if (current && first) messages = [];
        });
    load(true);
    const stopRefreshing = refreshActiveOperationalMessages(() => load(false));
    return () => {
      current = false;
      stopRefreshing();
    };
  });
</script>

{#if messages.length > 0}
  <!-- Rendered above the composer: the composer's width, flush with it. -->
  <div class="mx-auto w-full max-w-[74ch] min-w-0 px-4 pt-2 md:px-0 md:pt-0">
    <OperationalMessageBanners {messages} />
  </div>
{/if}
