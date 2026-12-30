<script lang="ts">
  import { resolve } from '$app/paths';
  import { localizeHref } from '#lib/paraglide/runtime.js';
  import { m } from '#lib/paraglide/messages.js';
</script>

<p>{m.about()}</p>

<a href={resolve(localizeHref('/') as '/')}>go back to home</a>
