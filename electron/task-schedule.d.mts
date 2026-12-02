export function scheduleError(
  tasks: { id: string; title: string; data: Record<string, any> }[],
  slot: Record<string, any>,
  ignoreId?: string,
): string;
