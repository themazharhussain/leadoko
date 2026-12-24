// Claude models switch thinking off in different ways, and each refuses the other's with a 400 (checked 3 Nov 2026):
// Haiku 5.5 takes `disabled`, Sonnet 5.5 takes `between_tools` (it then writes short notes between tool calls only).
// We pick by the model's name and, should a model refuse that, try the other once.

export type ThinkingOff = { type: 'disabled' } | { type: 'between_tools' };

/** The way to switch thinking off this model most likely accepts. */
export function thinkingOffFor(model: string): ThinkingOff {
  return /haiku/i.test(model) ? { type: 'disabled' } : { type: 'between_tools' };
}

/** Sends with thinking off; a model that refuses that setting gets the other one, once. */
export async function withThinkingOff<T>(model: string, send: (thinking: ThinkingOff) => Promise<T>): Promise<T> {
  const first = thinkingOffFor(model);
  try {
    return await send(first);
  } catch (error) {
    if (!isThinkingRefusal(error)) throw error;
    return send(first.type === 'disabled' ? { type: 'between_tools' } : { type: 'disabled' });
  }
}

// Claude's own 400 for a thinking setting the model does not take; anything else is a real failure.
function isThinkingRefusal(error: unknown): boolean {
  const { status, message } = error as { status?: unknown; message?: unknown };
  return status === 400 && typeof message === 'string' && /thinking/i.test(message);
}
