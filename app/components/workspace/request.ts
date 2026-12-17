export async function request<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const response = await fetch(path, {
    method,
    cache: "no-store",
    ...(body
      ? {
          headers:
            body instanceof FormData
              ? undefined
              : { "Content-Type": "application/json" },
          body: body instanceof FormData ? body : JSON.stringify(body),
        }
      : {}),
  });
  if (response.status === 401) window.location.replace("/login");
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || "La solicitud no se pudo completar.");
  }
  return data;
}

export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Ocurrió un error.";
