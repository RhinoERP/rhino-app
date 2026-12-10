import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { uploadMolinos } from "./api";

describe("API Molinos", () => {
  beforeEach(() => {
    process.env.MOLINOS_TEST_TOKEN = "token-de-prueba";
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    process.env.MOLINOS_TEST_TOKEN = undefined;
  });

  it("envía texto plano con token, después procesa el número recibido", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("2541174", { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ estado: "OK", informacion: { lineas: 2 } }),
          { status: 200 }
        )
      );
    vi.stubGlobal("fetch", fetchMock);
    const result = await uploadMolinos(
      { name: "archivo.txt", content: "fila\r\n" },
      "123",
      "develop"
    );
    expect(result.importNumber).toBe(2_541_174);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toContain("develop.sigetl.com");
    expect(fetchMock.mock.calls[0][1].headers["X-Auth-Token"]).toBe(
      "token-de-prueba"
    );
    expect(fetchMock.mock.calls[0][1].body).toBe("fila\r\n");
    expect(fetchMock.mock.calls[1][0]).toContain("impnum=2541174&discod=123");
  });

  it("nunca procesa si ingreso no devuelve un número válido", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response("No válido", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      uploadMolinos({ name: "a.txt", content: "x" }, "123", "develop")
    ).rejects.toThrow("no devolvió número");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("no interpreta como éxito una respuesta de procesamiento con errores", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("2541174", { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            estado: "Error",
            errores: ["Línea 2: EAN inválido"],
          }),
          { status: 200 }
        )
      );
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      uploadMolinos({ name: "a.txt", content: "x" }, "123", "develop")
    ).rejects.toThrow("respuesta con errores");
  });
});
