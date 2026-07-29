import "dotenv/config";
import { readFileSync } from "node:fs";
import { One } from "@withone/sdk";

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`Missing ${name}. Copy .env.example to .env and fill it in.`);
    process.exit(1);
  }
  return value;
}

export const one = new One(required("ONE_SECRET"));

export const connections = {
  quickbooks: () => required("ONE_CONNECTION_QUICKBOOKS"),
  gmail: () => required("ONE_CONNECTION_GMAIL"),
};

// One substitutes this template with the realm ID stored on your QuickBooks
// connection's OAuth metadata, so you normally never set QUICKBOOKS_REALM_ID.
export function realmId(): string {
  return process.env.QUICKBOOKS_REALM_ID || "{{OAUTH_METADATA.meta.realmId}}";
}

export const CLAUDE_MODEL = process.env.CLAUDE_MODEL || "claude-opus-5";

export function loadPolicy(): string {
  return readFileSync(new URL("../config/policy.md", import.meta.url), "utf8");
}
