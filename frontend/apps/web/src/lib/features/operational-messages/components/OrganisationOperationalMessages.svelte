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
    /** The organisation's active messages from the layout load. */
    initial: OperationalMessageBanner[];
  };

  const { initial }: Props = $props();

  const eneo = getEneo();

  // Follows a new layout load, and in between the periodic refresh.
  let messages = $derived(initial);

  $effect(() => {
    let current = true;
    const stopRefreshing = refreshActiveOperationalMessages(() => {
      fetchActiveOperationalMessages(eneo)
        .then((items) => {
          if (current) messages = items;
        })
        // Non-essential: a failed refresh keeps what already shows.
        .catch(() => {});
    });
    return () => {
      current = false;
      stopRefreshing();
    };
  });
</script>

<OperationalMessageBanners {messages} />
