const EXAMPLE_LATENCY_MS = 120;

/**
 * For an endpoint the backend has not built yet: always answers from example
 * data after a short pause (so loading states are visible), even with the API
 * on, so the screen keeps working. `api` is the agreed call. Example results
 * are deep copies, so the UI can never change the example store by accident.
 * TODO: Apply api here. Call `api` directly once the endpoint exists, and delete the example.
 */
export async function notBuiltYet<T>(_api: () => Promise<T>, example: () => T): Promise<T> {
  await new Promise((resolve) => setTimeout(resolve, EXAMPLE_LATENCY_MS));
  return structuredClone(example());
}
