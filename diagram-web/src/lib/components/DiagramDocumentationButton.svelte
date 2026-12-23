<script lang="ts">
  import { Button } from '$/components/ui/button';
  import { TID } from '$/constants';
  import { diagramDocs } from '$/util/diagramDocs';
  import { validatedState } from '$/util/state.svelte';
  import BookIcon from '~icons/material-symbols/book-2-outline-rounded';

  const doc = $derived(
    diagramDocs(validatedState.current.diagramType, validatedState.current.editorMode)
  );
</script>

<Button
  variant="ghost"
  data-testid={TID.diagramDocumentationButton}
  href={doc.url}
  target="_blank"
  title="View documentation for {doc.key.replace('Diagram', '')} diagram">
  <BookIcon />
  <span class="@max-[23rem]:sr-only">Docs</span>
</Button>
