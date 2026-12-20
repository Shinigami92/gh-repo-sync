/**
 * Parse JSON whose shape is known by contract (GitHub API responses, data this
 * app stored itself). This is the single place where the result is trusted.
 */
// oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- the caller states the expected shape
export function parseJson<T>(text: string): T {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- trusted boundary, see above
  return JSON.parse(text) as T;
}
