export interface OverdueInvoice {
  id: string;
  docNumber: string;
  txnDate: string;
  dueDate: string;
  daysOverdue: number;
  total: number;
  balance: number;
  customerId: string;
  customerName: string;
}

export interface PaymentRecord {
  date: string;
  amount: number;
}

export interface CustomerAccount {
  id: string;
  name: string;
  company?: string;
  email?: string;
  totalBalance: number;
  recentPayments: PaymentRecord[];
  invoices: OverdueInvoice[];
}

export interface ChaseDecision {
  action: "draft" | "skip";
  skip_reason: string | null;
  tone: "friendly reminder" | "firm" | "final notice";
  email_subject: string;
  email_body: string;
  internal_note: string;
}
