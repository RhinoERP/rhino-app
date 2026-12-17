"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { parseScaleReading, type ScaleReading } from "../utils/scale";

/*
 * Balanza conectada a la PC (USB o serie) leída desde Chrome/Edge con Web
 * Serial. Se conecta una vez por caja (el navegador recuerda el permiso) y el
 * peso queda disponible para los productos pesables.
 */

type SerialPortLike = {
  open: (options: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
};

type SerialLike = {
  requestPort: () => Promise<SerialPortLike>;
  getPorts: () => Promise<SerialPortLike[]>;
};

export type ScaleOptions = {
  baudRate: number;
  /** Comando para pedir el peso (algunas balanzas no mandan solas). */
  requestCommand: string;
};

export const DEFAULT_SCALE_OPTIONS: ScaleOptions = {
  baudRate: 9600,
  requestCommand: "",
};

const OPTIONS_KEY = "rhinos:balanza";
const POLL_MS = 400;
const ETX = String.fromCharCode(3);
const noop = (): void => {
  // Nada que frenar.
};
const LINE_BREAK = /[\r\n]+/;
const HEX_ESCAPE = /\\x([0-9a-f]{2})/gi;
const CR_ESCAPE = /\\r/g;
const LF_ESCAPE = /\\n/g;

function serialApi(): SerialLike | null {
  if (typeof navigator === "undefined") {
    return null;
  }
  return (navigator as unknown as { serial?: SerialLike }).serial ?? null;
}

export function loadScaleOptions(): ScaleOptions {
  try {
    const raw = JSON.parse(window.localStorage.getItem(OPTIONS_KEY) ?? "{}");
    return {
      baudRate: Number(raw.baudRate) || DEFAULT_SCALE_OPTIONS.baudRate,
      requestCommand: String(raw.requestCommand ?? ""),
    };
  } catch {
    return DEFAULT_SCALE_OPTIONS;
  }
}

export function saveScaleOptions(options: ScaleOptions) {
  try {
    window.localStorage.setItem(OPTIONS_KEY, JSON.stringify(options));
  } catch {
    // Ignorar.
  }
}

/** "\x05" o "W\r" escritos en la configuración → bytes. */
function commandBytes(command: string): Uint8Array {
  const text = command
    .replace(CR_ESCAPE, "\r")
    .replace(LF_ESCAPE, "\n")
    .replace(HEX_ESCAPE, (_, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16))
    );
  return new TextEncoder().encode(text);
}

/** Algunas balanzas solo mandan el peso si se lo piden. */
function startPolling(port: SerialPortLike, command: string): () => void {
  const writer = command ? port.writable?.getWriter() : undefined;
  if (!writer) {
    return noop;
  }
  const bytes = commandBytes(command);
  const timer = window.setInterval(() => {
    writer.write(bytes).catch(() => null);
  }, POLL_MS);
  return () => {
    window.clearInterval(timer);
    writer.releaseLock();
  };
}

/** Junta los bytes que llegan y avisa cada línea completa. */
function lineSplitter(onLine: (line: string) => void) {
  const decoder = new TextDecoder();
  let buffer = "";
  return (chunk: Uint8Array | undefined) => {
    buffer += decoder.decode(chunk, { stream: true }).replaceAll(ETX, "\n");
    const parts = buffer.split(LINE_BREAK);
    buffer = parts.pop() ?? "";
    for (const line of parts) {
      onLine(line);
    }
  };
}

export type ScaleStatus =
  | "sin_soporte"
  | "desconectada"
  | "conectando"
  | "conectada";

export function useSerialScale() {
  const [status, setStatus] = useState<ScaleStatus>("desconectada");
  const [reading, setReading] = useState<ScaleReading | null>(null);
  const [error, setError] = useState<string | null>(null);
  const portRef = useRef<SerialPortLike | null>(null);
  const stopRef = useRef<() => void>(noop);

  useEffect(() => {
    if (!serialApi()) {
      setStatus("sin_soporte");
    }
  }, []);

  const readLoop = useCallback(
    async (port: SerialPortLike, options: ScaleOptions) => {
      const reader = port.readable?.getReader();
      if (!reader) {
        throw new Error("La balanza no envía datos");
      }
      const stopPolling = startPolling(port, options.requestCommand);
      let stopped = false;
      stopRef.current = () => {
        stopped = true;
        stopPolling();
        reader.cancel().catch(() => null);
      };
      const lines = lineSplitter((line) => {
        const parsed = parseScaleReading(line);
        if (parsed) {
          setReading(parsed);
        }
      });
      while (!stopped) {
        const { value, done } = await reader.read();
        if (done) {
          break;
        }
        lines(value);
      }
      reader.releaseLock();
    },
    []
  );

  const start = useCallback(
    async (port: SerialPortLike) => {
      const options = loadScaleOptions();
      setStatus("conectando");
      setError(null);
      try {
        await port.open({ baudRate: options.baudRate });
        portRef.current = port;
        setStatus("conectada");
        await readLoop(port, options);
      } catch (e) {
        setError(e instanceof Error ? e.message : "No se pudo leer la balanza");
      } finally {
        setStatus(serialApi() ? "desconectada" : "sin_soporte");
        portRef.current = null;
        port.close().catch(() => null);
      }
    },
    [readLoop]
  );

  /** Pide elegir el puerto (la primera vez) y empieza a leer. */
  const connect = useCallback(async () => {
    const api = serialApi();
    if (!api) {
      setError(
        "Este navegador no puede conectar la balanza. Usá Chrome o Edge en la PC."
      );
      return;
    }
    try {
      const port = await api.requestPort();
      start(port);
    } catch {
      // El usuario cerró la ventana sin elegir.
    }
  }, [start]);

  // Si el navegador ya tiene permiso para una balanza, se conecta sola.
  useEffect(() => {
    const api = serialApi();
    if (!api) {
      return;
    }
    api
      .getPorts()
      .then((ports) => {
        const port = ports[0];
        if (port && !portRef.current) {
          start(port);
        }
      })
      .catch(() => null);
    return () => stopRef.current();
  }, [start]);

  const disconnect = useCallback(() => {
    stopRef.current();
  }, []);

  return { status, reading, error, connect, disconnect };
}
