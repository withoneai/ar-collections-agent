import { fetchCompanyName, fetchOverdueInvoices, groupByCustomer } from "./quickbooks.js";

const money = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD" });

const company = await fetchCompanyName();
console.log(`Connected to QuickBooks company: ${company}`);

const overdue = await fetchOverdueInvoices();
const customers = groupByCustomer(overdue);
const total = overdue.reduce((sum, inv) => sum + inv.balance, 0);

console.log(
  `${overdue.length} overdue invoice${overdue.length === 1 ? "" : "s"} totaling ${money(total)} across ${customers.size} customer${customers.size === 1 ? "" : "s"}.`,
);
if (overdue.length) {
  console.log("\nRun `npm start -- --dry-run` to see what it would draft.");
}
