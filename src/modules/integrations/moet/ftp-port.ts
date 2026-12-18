const DIGITS = /^\d+$/;

export function moetFtpPort(value: string | undefined): number {
  if (value === undefined) {
    return 21;
  }
  if (!DIGITS.test(value)) {
    throw new Error("MOET_FTP_PORT debe ser un puerto válido (1–65535)");
  }
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error("MOET_FTP_PORT debe ser un puerto válido (1–65535)");
  }
  return port;
}
