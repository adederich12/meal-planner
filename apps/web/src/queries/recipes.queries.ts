import { keepPreviousData, queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import type { RecipeInput, RecipeListQuery } from '@meal-planner/shared';
import { recipeService } from '../services/recipes.service';
import { ingredientKeys, planKeys, recipeKeys } from './keys';

export const recipesQuery = (query: RecipeListQuery = {}) =>
  queryOptions({
    queryKey: recipeKeys.list(query),
    queryFn: () => recipeService.list(query),
    // Keep showing the last results while a new search loads, instead of flashing empty.
    placeholderData: keepPreviousData,
  });

export const recipeQuery = (id: string) =>
  queryOptions({
    queryKey: recipeKeys.detail(id),
    queryFn: () => recipeService.get(id),
  });

export const tagsQuery = () =>
  queryOptions({ queryKey: recipeKeys.tags(), queryFn: recipeService.listTags });

/** Ingredient counts, "used in" lists, and planned meals show recipe data too. */
function useInvalidate() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: recipeKeys.all }),
      qc.invalidateQueries({ queryKey: ingredientKeys.all }),
      qc.invalidateQueries({ queryKey: planKeys.all }),
    ]);
}

export function useCreateRecipe() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: RecipeInput) => recipeService.create(input),
    onSuccess: invalidate,
  });
}

export function useReplaceRecipe() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: RecipeInput }) =>
      recipeService.replace(id, input),
    onSuccess: invalidate,
  });
}

export function useSetRecipeArchived() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, archived }: { id: string; archived: boolean }) =>
      recipeService.setArchived(id, archived),
    onSuccess: invalidate,
  });
}

/** Reads a recipe page into a form draft. Saves nothing, so there's nothing to invalidate. */
export function useImportRecipe() {
  return useMutation({ mutationFn: (url: string) => recipeService.importFromUrl(url) });
}

/** Reads scans or photos of a paper recipe into a form draft. Saves nothing. */
export function useImportScan() {
  return useMutation({ mutationFn: (files: File[]) => recipeService.importFromScan(files) });
}
