import * as quickbooks from "@withone/sdk/quickbooks";
import { one, connections, realmId } from "./config.js";
import type { CustomerAccount, OverdueInvoice, PaymentRecord } from "./types.js";

const qb = () => one.connection(connections.quickbooks());

function daysBetween(from: string, to: Date): number {
  return Math.floor((to.getTime() - new Date(`${from}T00:00:00Z`).getTime()) / 86_400_000);
}

export async function fetchCompanyName(): Promise<string> {
  const res = await qb().run(
    quickbooks.queryCompanyInfoSqlQuery({
      path: { realmId: realmId() },
      query: { query: "select * from CompanyInfo" },
    }),
  );
  const info = (res.data as any)?.QueryResponse?.CompanyInfo?.[0];
  return info?.CompanyName ?? "(unknown company)";
}

export async function fetchOverdueInvoices(today = new Date()): Promise<OverdueInvoice[]> {
  const cutoff = today.toISOString().slice(0, 10);
  const res = await qb().run(
    quickbooks.queryInvoicesSqlLikeQuery({
      path: { realmId: realmId() },
      query: {
        query: `select * from Invoice where Balance > '0' and DueDate < '${cutoff}' orderby DueDate maxresults 1000`,
      },
    }),
  );
  const invoices = res.data?.QueryResponse?.Invoice ?? [];
  return invoices
    .filter((inv) => inv.Id && inv.DueDate && (inv.Balance ?? 0) > 0)
    .map((inv) => ({
      id: inv.Id!,
      docNumber: inv.DocNumber ?? inv.Id!,
      txnDate: inv.TxnDate ?? "",
      dueDate: inv.DueDate!,
      daysOverdue: daysBetween(inv.DueDate!, today),
      total: inv.TotalAmt ?? 0,
      balance: inv.Balance ?? 0,
      customerId: inv.CustomerRef?.value ?? "",
      customerName: inv.CustomerRef?.name ?? "(unknown customer)",
    }))
    .filter((inv) => inv.customerId && inv.daysOverdue > 0);
}

export function groupByCustomer(invoices: OverdueInvoice[]): Map<string, OverdueInvoice[]> {
  const groups = new Map<string, OverdueInvoice[]>();
  for (const inv of invoices) {
    const list = groups.get(inv.customerId) ?? [];
    list.push(inv);
    groups.set(inv.customerId, list);
  }
  return groups;
}

export async function fetchCustomerAccount(
  customerId: string,
  invoices: OverdueInvoice[],
): Promise<CustomerAccount> {
  const [customerRes, paymentsRes] = await Promise.all([
    qb().run(quickbooks.readCustomer({ path: { customerId } })),
    qb().run(
      quickbooks.queryPayments({
        path: { realmId: realmId() },
        query: {
          query: `select * from Payment where CustomerRef = '${customerId}' orderby TxnDate desc maxresults 5`,
        },
      }),
    ),
  ]);

  const customer = (customerRes.data as any)?.Customer ?? {};
  const payments = ((paymentsRes.data as any)?.QueryResponse?.Payment ?? []) as Array<{
    TxnDate?: string;
    TotalAmt?: number;
  }>;
  const recentPayments: PaymentRecord[] = payments
    .filter((p) => p.TxnDate)
    .map((p) => ({ date: p.TxnDate!, amount: p.TotalAmt ?? 0 }));

  return {
    id: customerId,
    name: customer.DisplayName ?? invoices[0]?.customerName ?? "(unknown)",
    company: customer.CompanyName ?? undefined,
    email: customer.PrimaryEmailAddr?.Address ?? undefined,
    totalBalance: customer.Balance ?? invoices.reduce((sum, i) => sum + i.balance, 0),
    recentPayments,
    invoices,
  };
}

// The invoice PDF endpoint returns raw bytes; depending on the transport the
// body arrives as binary text or base64. Normalize to a Buffer either way.
export async function fetchInvoicePdf(invoiceId: string): Promise<Buffer | null> {
  const res = await qb().run(quickbooks.getInvoicePdf({ path: { invoiceId } }));
  const body = res.data?.body;
  if (!body) return null;
  if (body.startsWith("%PDF")) return Buffer.from(body, "latin1");
  const decoded = Buffer.from(body, "base64");
  if (decoded.subarray(0, 4).toString("latin1") === "%PDF") return decoded;
  return null;
}
