export type IntegrationFeedback = {
  type: "error" | "success";
  message: string;
};

export async function responseError(
  response: Response,
  fallback: string
): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (
      body &&
      typeof body === "object" &&
      "error" in body &&
      typeof body.error === "string" &&
      body.error
    ) {
      return body.error;
    }
  } catch {
    // Una respuesta inesperada no debe ocultar el error de la operación.
  }
  return fallback;
}

export function IntegrationMessage({
  feedback,
}: {
  feedback: IntegrationFeedback | null;
}) {
  if (!feedback) {
    return null;
  }
  return (
    <div
      aria-live={feedback.type === "error" ? "assertive" : "polite"}
      className={
        feedback.type === "error"
          ? "rounded-md border border-destructive/40 bg-destructive/5 p-3 text-destructive text-sm"
          : "rounded-md border border-emerald-600/30 bg-emerald-600/5 p-3 text-emerald-800 text-sm dark:text-emerald-300"
      }
      role={feedback.type === "error" ? "alert" : "status"}
    >
      {feedback.message}
    </div>
  );
}
