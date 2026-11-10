<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
</script>

<!-- Decorative: the appointment times carry the same information. -->
<span class="flex items-center gap-1.5 py-0.5 text-[11px] font-semibold text-accent-text">
	<span class="size-1.5 rounded-full bg-primary"></span>
	{m.calendar_now()}
	<span class="h-px flex-1 bg-primary"></span>
</span>
