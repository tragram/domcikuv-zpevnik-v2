/** Calls the dev server's own endpoint (scripts/dev/dev-tools-api.ts). */
export async function devRequest<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/__dev${path}`, body === undefined ? undefined : {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? `The dev server answered ${response.status}.`);
  return data;
}

export const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
