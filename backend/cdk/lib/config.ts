export function normalizeAppUrl(value: string): string {
  const url = new URL(value);
  return url.toString().replace(/\/$/, "");
}

export function parseBoolean(value: unknown): boolean {
  return value === true || value === "true";
}

export function validateCidr(value: string): void {
  const match = value.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/);
  if (!match) {
    throw new Error(`allowedCidr must be an IPv4 CIDR such as 203.0.113.10/32; got ${value}`);
  }
  const octets = match.slice(1, 5).map(Number);
  const prefix = Number(match[5]);
  if (octets.some((octet) => octet > 255) || prefix > 32) {
    throw new Error(`allowedCidr must be an IPv4 CIDR such as 203.0.113.10/32; got ${value}`);
  }
}
