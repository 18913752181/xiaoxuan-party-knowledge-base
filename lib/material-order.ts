/**
 * 将当前可见资料移动到目标资料的位置。
 * 多选状态下，拖动任一已选项会移动整组，并保持组内相对顺序。
 */
export function moveVisibleSlugs(
  visibleSlugs: string[],
  selectedSlugs: string[],
  sourceSlug: string,
  targetSlug: string
): string[] | null {
  if (!sourceSlug || sourceSlug === targetSlug) return null;
  const selected = new Set(selectedSlugs);
  const moving = selected.has(sourceSlug) && selectedSlugs.length > 1
    ? visibleSlugs.filter((slug) => selected.has(slug))
    : [sourceSlug];
  if (!moving.length || moving.includes(targetSlug)) return null;

  const fromIndex = visibleSlugs.indexOf(sourceSlug);
  const toIndex = visibleSlugs.indexOf(targetSlug);
  if (fromIndex < 0 || toIndex < 0) return null;

  const movingSet = new Set(moving);
  const remaining = visibleSlugs.filter((slug) => !movingSet.has(slug));
  const targetIndex = remaining.indexOf(targetSlug);
  if (targetIndex < 0) return null;

  // 与单项拖动保持一致：向下移动落在目标之后，向上移动落在目标之前。
  const insertIndex = targetIndex + (fromIndex < toIndex ? 1 : 0);
  return [
    ...remaining.slice(0, insertIndex),
    ...moving,
    ...remaining.slice(insertIndex),
  ];
}
