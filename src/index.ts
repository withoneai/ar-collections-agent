import {
  fetchCustomerAccount,
  fetchInvoicePdf,
  fetchOverdueInvoices,
  groupByCustomer,
} from "./quickbooks.js";
import { composeChase } from "./compose.js";
import { createDraft, type Attachment } from "./draft.js";

interface Options {
  minDays: number;
  invoice?: string;
  to?: string;
  dryRun: boolean;
  noPdf: boolean;
}

function parseArgs(argv: string[]): Options {
  const args = argv.slice(2);
  const flag = (name: string): string | undefined => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? args[i + 1] : undefined;
  };
  if (args.includes("--help")) {
    console.log(
      [
        "Usage:",
        "  npm start                          chase every overdue invoice",
        "  npm start -- --min-days 14         only invoices 14+ days overdue",
        "  npm start -- --invoice 1042        one invoice by DocNumber",
        "  npm start -- --to you@you.com      route every draft to this address (testing)",
        "  npm start -- --dry-run             print decisions, write nothing",
        "  npm start -- --no-pdf              skip the invoice PDF attachments",
      ].join("\n"),
    );
    process.exit(0);
  }
  return {
    minDays: Number(flag("min-days") ?? 1),
    invoice: flag("invoice"),
    to: flag("to"),
    dryRun: args.includes("--dry-run"),
    noPdf: args.includes("--no-pdf"),
  };
}

const money = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD" });

const opts = parseArgs(process.argv);

let overdue = (await fetchOverdueInvoices()).filter(
  (inv) => inv.daysOverdue >= opts.minDays,
);
if (opts.invoice) {
  overdue = overdue.filter((inv) => inv.docNumber === opts.invoice);
  if (!overdue.length) {
    console.error(`No overdue invoice with DocNumber ${opts.invoice}.`);
    process.exit(1);
  }
}

const groups = groupByCustomer(overdue);
console.log(
  `${overdue.length} overdue invoice${overdue.length === 1 ? "" : "s"} across ${groups.size} customer${groups.size === 1 ? "" : "s"}${opts.dryRun ? " (dry run)" : ""}\n`,
);

for (const [customerId, invoices] of groups) {
  const label = invoices[0].customerName;
  const totalDue = invoices.reduce((sum, inv) => sum + inv.balance, 0);
  const oldest = Math.max(...invoices.map((inv) => inv.daysOverdue));
  console.log(
    `── ${label}  ${money(totalDue)} across ${invoices.length} invoice${invoices.length === 1 ? "" : "s"}, oldest ${oldest} days overdue`,
  );
  try {
    const account = await fetchCustomerAccount(customerId, invoices);
    const decision = await composeChase(account);
    console.log(`   ${decision.tone}: ${decision.internal_note}`);

    if (decision.action === "skip") {
      console.log(`   skipped: ${decision.skip_reason}`);
      continue;
    }

    if (opts.dryRun) {
      console.log(`   subject: ${decision.email_subject}`);
      console.log(`   ${decision.email_body.split("\n").join("\n   ")}`);
      continue;
    }

    const to = opts.to ?? account.email;
    if (!to) {
      console.log("   skipped: no email address on file in QuickBooks");
      continue;
    }

    let attachments: Attachment[] = [];
    if (!opts.noPdf) {
      const pdfs = await Promise.all(
        invoices.map(async (inv) => {
          const pdf = await fetchInvoicePdf(inv.id);
          return pdf ? { filename: `invoice-${inv.docNumber}.pdf`, content: pdf } : null;
        }),
      );
      attachments = pdfs.filter((p): p is Attachment => p !== null);
    }

    const draftId = await createDraft(
      to,
      decision.email_subject,
      decision.email_body,
      attachments,
    );
    console.log(
      `   gmail draft created (${draftId})${attachments.length ? ` with ${attachments.length} invoice PDF${attachments.length === 1 ? "" : "s"}` : ""}${opts.to ? ` routed to ${opts.to}` : ""}`,
    );
  } catch (err) {
    console.error(`   failed: ${err instanceof Error ? err.message : err}`);
    process.exitCode = 1;
  }
}
