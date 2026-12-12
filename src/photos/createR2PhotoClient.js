export class R2PhotoRequestError extends Error {
  constructor({ status = 0, code = "r2_request_failed", retryable = false, fallbackToSupabase = false } = {}) {
    super(`R2 photo request failed: ${code}`);
    this.name = "R2PhotoRequestError";
    this.status = status;
    this.code = code;
    this.retryable = retryable;
    this.fallbackToSupabase = fallbackToSupabase;
  }
}

export function isR2PhotoPath(path) {
  return typeof path === "string" && path.startsWith("r2/");
}

export function createR2PhotoClient({
  workerUrl,
  getIdToken,
  fetcher = globalThis.fetch
}) {
  if (!workerUrl || typeof getIdToken !== "function" || typeof fetcher !== "function") {
    throw new Error("Se requiere la URL del Worker R2, Firebase Auth y fetch.");
  }
  const baseUrl = new URL(workerUrl);
  if (baseUrl.protocol !== "https:" && baseUrl.hostname !== "localhost") {
    throw new Error("El Worker de fotos debe usar HTTPS.");
  }

  async function request(endpoint, { method, token, body, headers = {} }) {
    let response;
    try {
      response = await fetcher(new URL(endpoint, baseUrl), {
        method,
        body,
        headers: {
          Authorization: `Bearer ${token}`,
          ...headers
        },
        cache: "no-store",
        credentials: "omit"
      });
    } catch (error) {
      if (error instanceof TypeError) {
        throw new R2PhotoRequestError({ code: "network_unavailable", retryable: true });
      }
      throw error;
    }

    if (!response.ok) {
      let code = "r2_request_failed";
      try {
        const payload = await response.json();
        if (typeof payload.error === "string") code = payload.error;
      } catch {
        // Keep the response error generic when the Worker does not return JSON.
      }
      throw new R2PhotoRequestError({
        status: response.status,
        code,
        retryable: response.status === 408 || response.status === 429 || response.status >= 500,
        fallbackToSupabase: code === "r2_not_configured"
      });
    }

    if (response.status === 204) return null;
    return response.json();
  }

  async function authenticatedRequest(endpoint, options) {
    const token = await getIdToken();
    if (typeof token !== "string" || token.length === 0) {
      throw new Error("Inicia sesión para acceder a las fotos.");
    }
    return request(endpoint, { ...options, token });
  }

  return Object.freeze({
    async uploadPatientPhoto(ownerUid, patientId, file, operationId) {
      const result = await authenticatedRequest("/photos/upload", {
        method: "POST",
        body: file,
        headers: {
          "Content-Type": file.type,
          "Idempotency-Key": operationId,
          "X-Patient-Id": patientId
        }
      });
      if (typeof result.path !== "string" || !result.path.startsWith(`r2/${ownerUid}/${patientId}/`)) {
        throw new Error("El Worker devolvió una ruta de foto no válida.");
      }
      return result.path;
    },

    async createPatientPhotoSignedUrl(_ownerUid, patientId, path) {
      const result = await authenticatedRequest("/photos/sign", {
        method: "POST",
        body: JSON.stringify({ patientId, path }),
        headers: { "Content-Type": "application/json" }
      });
      if (typeof result.signedUrl !== "string") {
        throw new Error("El Worker no devolvió un enlace de foto válido.");
      }
      return result.signedUrl;
    },

    deletePatientPhoto(_ownerUid, patientId, path) {
      return authenticatedRequest("/photos/delete", {
        method: "DELETE",
        body: JSON.stringify({ patientId, path }),
        headers: { "Content-Type": "application/json" }
      });
    }
  });
}
