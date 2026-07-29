import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { CLAUDE_MODEL, loadPolicy } from "./config.js";
import type { ChaseDecision, CustomerAccount } from "./types.js";

const client = new Anthropic();

const ChaseDecisionSchema = z.object({
  action: z.enum(["draft", "skip"]),
  skip_reason: z.string().nullable(),
  tone: z.enum(["friendly reminder", "firm", "final notice"]),
  email_subject: z.string(),
  email_body: z.string(),
  internal_note: z.string(),
});

const money = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD" });

export async function composeChase(account: CustomerAccount): Promise<ChaseDecision> {
  const invoiceLines = account.invoices
    .map(
      (inv) =>
        `- Invoice ${inv.docNumber}: ${money(inv.balance)} outstanding of ${money(inv.total)}, issued ${inv.txnDate}, due ${inv.dueDate} (${inv.daysOverdue} days overdue)`,
    )
    .join("\n");

  const paymentLines = account.recentPayments.length
    ? account.recentPayments.map((p) => `- ${p.date}: ${money(p.amount)}`).join("\n")
    : "(no payments on record)";

  const prompt = `You are an accounts-receivable assistant. Decide whether to chase this customer's overdue invoices and, if so, draft ONE email covering all of them, following our collections policy exactly.

## Our collections policy

${loadPolicy()}

## The customer

Name: ${account.name}
Company: ${account.company ?? "(none on file)"}
Email on file: ${account.email ?? "(none on file)"}
Total overdue balance: ${money(account.invoices.reduce((s, i) => s + i.balance, 0))}

## Their overdue invoices

${invoiceLines}

## Their recent payments (most recent first)

${paymentLines}

## Instructions

- action: "skip" if any policy skip rule applies, otherwise "draft". When skipping, say which rule in skip_reason; otherwise set skip_reason to null.
- tone: pick from the policy's escalation ladder using the OLDEST overdue invoice.
- email_subject and email_body: one email covering EVERY overdue invoice above, each referenced by number and amount, per the policy's voice. Plain text. Address the recipient by name. If they paid recently, acknowledge it. Sign off exactly as the policy says. Never invent facts, discounts, or payment links not present above. Even when skipping, fill these fields with your best draft so a human can review the call.
- internal_note: one sentence for our team on the state of this account.
- Style, for every field: no em dashes or en dashes anywhere. Use a comma, period, colon, or parentheses instead.`;

  const response = await client.messages.parse({
    model: CLAUDE_MODEL,
    max_tokens: 4096,
    messages: [{ role: "user", content: prompt }],
    output_config: { format: zodOutputFormat(ChaseDecisionSchema) },
  });

  if (response.stop_reason === "refusal") {
    throw new Error("Claude declined to draft for this account.");
  }
  if (!response.parsed_output) {
    throw new Error("Claude returned output that did not match the schema.");
  }
  return response.parsed_output;
}
