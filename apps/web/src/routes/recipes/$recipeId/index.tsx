import { useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Clock,
  ExternalLink,
  Minus,
  Pencil,
  Plus,
  Printer,
} from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import type { Recipe } from '@meal-planner/shared';
import { Markdown } from '@/components/Markdown';
import { PageHeader } from '@/components/PageHeader';
import { describeLine, formatMinutes } from '@/components/recipes/format';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { recipeQuery, useSetRecipeArchived } from '@/queries/recipes.queries';

/** On paper, cards lose their frame and padding; the page margins are enough. */
const PRINT_FLAT = 'print:gap-2 print:rounded-none print:ring-0 print:[--card-spacing:0px]';

const SearchSchema = z.object({
  /** Scale to this many servings. Absent = as written. */
  servings: z.number().int().min(1).max(100).optional().catch(undefined),
});

export const Route = createFileRoute('/recipes/$recipeId/')({
  validateSearch: SearchSchema,
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(recipeQuery(params.recipeId)),
  component: RecipePage,
  errorComponent: ({ error }) => (
    <div className="grid gap-3">
      <p className="text-destructive text-sm">
        {error instanceof Error ? error.message : String(error)}
      </p>
      <Link to="/recipes" className="text-sm underline">
        Back to recipes
      </Link>
    </div>
  ),
});

function RecipePage() {
  const { recipeId } = Route.useParams();
  const { data: recipe } = useSuspenseQuery(recipeQuery(recipeId));
  const search = Route.useSearch();
  const navigate = Route.useNavigate();

  const servings = search.servings ?? recipe.servings;
  const factor = servings / recipe.servings;
  const setServings = (n: number) =>
    void navigate({
      search: { servings: n === recipe.servings ? undefined : Math.min(100, Math.max(1, n)) },
      replace: true,
    });

  return (
    <div className="mx-auto max-w-3xl">
      <Link
        to="/recipes"
        className="text-muted-foreground hover:text-foreground mb-3 inline-flex items-center gap-1 text-sm print:hidden"
      >
        <ArrowLeft className="size-4" /> Recipes
      </Link>
      <PageHeader
        title={recipe.name}
        actions={
          <>
            {/* Prints what's on screen, including the scaled amounts. */}
            <Button variant="outline" onClick={() => window.print()}>
              <Printer /> Print
            </Button>
            <Button variant="outline" asChild>
              <Link to="/recipes/$recipeId/edit" params={{ recipeId }}>
                <Pencil /> Edit
              </Link>
            </Button>
            <ArchiveButton recipe={recipe} />
          </>
        }
      >
        <RecipeMeta recipe={recipe} />
      </PageHeader>

      {/* Side by side on paper too: a printed page is narrower than the md breakpoint. */}
      <div className="grid gap-4 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] print:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] print:gap-8">
        <Card className={`self-start ${PRINT_FLAT}`}>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle>Ingredients</CardTitle>
            <div className="flex items-center gap-1" role="group" aria-label="Servings">
              <Button
                variant="outline"
                size="icon-sm"
                className="print:hidden"
                aria-label="Fewer servings"
                disabled={servings <= 1}
                onClick={() => setServings(servings - 1)}
              >
                <Minus />
              </Button>
              <span
                className="min-w-20 text-center text-sm tabular-nums print:min-w-0 print:text-right"
                aria-live="polite"
              >
                {servings} serving{servings === 1 ? '' : 's'}
              </span>
              <Button
                variant="outline"
                size="icon-sm"
                className="print:hidden"
                aria-label="More servings"
                disabled={servings >= 100}
                onClick={() => setServings(servings + 1)}
              >
                <Plus />
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {factor !== 1 && (
              <p className="text-muted-foreground mb-3 text-xs">
                Scaled from {recipe.servings}.{' '}
                <button
                  type="button"
                  className="underline print:hidden"
                  onClick={() => setServings(recipe.servings)}
                >
                  Reset
                </button>
              </p>
            )}
            {recipe.ingredients.length === 0 ? (
              <p className="text-muted-foreground text-sm">No ingredients listed.</p>
            ) : (
              <ul className="grid gap-2 text-sm">
                {recipe.ingredients.map((line) => {
                  const { text, toTaste } = describeLine(line, factor);
                  return (
                    <li key={line.id} className="flex flex-wrap items-baseline gap-x-1.5">
                      <span>
                        {text}
                        {line.preparation && (
                          <span className="text-muted-foreground">, {line.preparation}</span>
                        )}
                        {/* Imported lines often already say "to taste" in their preparation. */}
                        {toTaste && !/to taste/i.test(line.preparation ?? '') && (
                          <span className="text-muted-foreground"> (to taste)</span>
                        )}
                      </span>
                      {line.isOptional && <Badge variant="outline">optional</Badge>}
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <div className="grid gap-4 self-start print:gap-6">
          <Card className={PRINT_FLAT}>
            <CardHeader>
              <CardTitle>Instructions</CardTitle>
            </CardHeader>
            <CardContent>
              {recipe.instructions.trim() ? (
                <Markdown>{recipe.instructions}</Markdown>
              ) : (
                <p className="text-muted-foreground text-sm">No instructions yet.</p>
              )}
            </CardContent>
          </Card>
          {recipe.notes && (
            <Card className={PRINT_FLAT}>
              <CardHeader>
                <CardTitle>Notes</CardTitle>
              </CardHeader>
              <CardContent className="text-sm whitespace-pre-wrap">{recipe.notes}</CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function RecipeMeta({ recipe: r }: { recipe: Recipe }) {
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-2">
      {r.archivedAt && <Badge variant="outline">archived</Badge>}
      {(r.prepMinutes !== null || r.cookMinutes !== null) && (
        <span className="flex items-center gap-1">
          <Clock className="size-3.5" />
          {[
            r.prepMinutes !== null && `${formatMinutes(r.prepMinutes)} prep`,
            r.cookMinutes !== null && `${formatMinutes(r.cookMinutes)} cook`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      )}
      {r.rating !== null && (
        <span className="text-amber-500" aria-label={`${r.rating} of 5 stars`}>
          {'★'.repeat(r.rating)}
          <span className="text-muted-foreground/40">{'★'.repeat(5 - r.rating)}</span>
        </span>
      )}
      {r.sourceUrl && (
        <a
          href={r.sourceUrl}
          target="_blank"
          rel="noreferrer noopener"
          className="flex items-center gap-1 underline underline-offset-2"
        >
          Source <ExternalLink className="size-3.5 print:hidden" />
          {/* A link does nothing on paper; show where it went. */}
          <span className="hidden print:inline">({hostname(r.sourceUrl)})</span>
        </a>
      )}
      {r.tags.length > 0 && (
        <span className="flex flex-wrap gap-1">
          {r.tags.map((t) => (
            <Link key={t} to="/recipes" search={{ tag: t }}>
              <Badge variant="secondary">{t}</Badge>
            </Link>
          ))}
        </span>
      )}
    </div>
  );
}

function hostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** Archive is the only delete: it hides the recipe but keeps it for plans and history. */
function ArchiveButton({ recipe }: { recipe: Recipe }) {
  const archive = useSetRecipeArchived();
  const archived = Boolean(recipe.archivedAt);
  const set = (value: boolean) =>
    archive.mutate(
      { id: recipe.id, archived: value },
      {
        onSuccess: () =>
          value
            ? toast.success(`Archived ${recipe.name}`, {
                description: 'Hidden from your recipes and the planner.',
                action: { label: 'Undo', onClick: () => set(false) },
              })
            : toast.success(`Restored ${recipe.name}`),
        onError: (e) => toast.error(e.message),
      },
    );

  return (
    <Button variant="outline" disabled={archive.isPending} onClick={() => set(!archived)}>
      {archived ? <ArchiveRestore /> : <Archive />}
      {archived ? 'Restore' : 'Archive'}
    </Button>
  );
}
