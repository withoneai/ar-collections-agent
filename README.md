<h3 align="center">AR Collections Agent</h3>
<p align="center">An AI pipeline for accounts receivable: find every overdue invoice in QuickBooks, have Claude write the chase email according to your collections policy, and drop a draft (with the invoice PDFs attached) in Gmail.<br />Built on <a href="https://withone.ai">One</a>. Nothing is ever sent automatically.</p>

<p align="center">
  <a href="https://withone.ai"><strong>Website</strong></a>
  &nbsp;·&nbsp;
  <a href="https://withone.ai/docs"><strong>Docs</strong></a>
  &nbsp;·&nbsp;
  <a href="https://app.withone.ai"><strong>Dashboard</strong></a>
</p>

---

## What it does

Run it and for every customer with overdue invoices it:

1. **Finds the overdue invoices** in QuickBooks Online and groups them by customer, so each customer gets one email covering everything they owe, not one nag per invoice.
2. **Reads their account history**: total balance and recent payments, so the email can acknowledge a customer who just paid something.
3. **Writes the chase email with Claude**, following the collections policy you describe in plain English in `config/policy.md`: your tone ladder (friendly reminder, firm, final notice), your skip rules, your sign-off.
4. **Creates a Gmail draft** addressed to the customer's email on file, with the actual invoice PDFs from QuickBooks attached. It never sends; you review and hit send.

Sample output (invoice figures from a QuickBooks sample company):

```
$ npm start

4 overdue invoices across 3 customers

── Amy's Bird Sanctuary  $478.75 across 2 invoices, oldest 34 days overdue
   firm: Partial payment three weeks ago, but two invoices still open, worth a direct ask.
   gmail draft created (r-53552...) with 2 invoice PDFs

── Sonnenschein Family Store  $362.07 across 1 invoice, oldest 61 days overdue
   final notice: Two months overdue with no payments on record, escalate per policy.
   gmail draft created (r76353...) with 1 invoice PDF

── Dylan Sollfrank  $18.00 across 1 invoice, oldest 5 days overdue
   skipped: balance is under the $25 minimum, mention it on the next regular invoice instead.
```

Both platform calls (QuickBooks, Gmail) go through [One](https://withone.ai), so there is exactly one auth setup and one SDK instead of two API integrations, an OAuth dance with Intuit, and a MIME encoder for Gmail.

## Setup (about 5 minutes)

**1. Connect your accounts through One**

```bash
npm i -g @withone/cli
one init          # create an account or log in
one add quickbooks
one add gmail
```

Trying it without a real QuickBooks company? Create a free [Intuit developer account](https://developer.intuit.com): it comes with a sandbox company pre-filled with customers and overdue invoices, and `one add quickbooks` can connect to it.

**2. Configure this repo**

```bash
git clone https://github.com/withoneai/ar-collections-agent
cd ar-collections-agent
npm install
cp .env.example .env
```

Fill in `.env`:

- `ONE_SECRET`: your One API key (in `~/.one/config.json` after `one init`, or the [dashboard](https://app.withone.ai))
- `ANTHROPIC_API_KEY`: from [platform.claude.com](https://platform.claude.com)
- The two connection keys: run `one --agent list` and copy the `key` for quickbooks and gmail

**3. Check the connection**

```bash
npm run check
```

Prints your QuickBooks company name and how much is overdue across how many customers. If that looks right, you are done with setup.

**4. Describe your collections policy**

Edit `config/policy.md`. It ships with a sensible default: a three-step tone ladder keyed to days overdue, skip rules for tiny balances, and a sign-off to replace with yours. The drafting model reads this file verbatim, so plain English is exactly right.

## Usage

```bash
# chase everything overdue
npm start

# see every decision and draft without writing anything
npm start -- --dry-run

# only invoices at least two weeks overdue
npm start -- --min-days 14

# a single invoice by its number
npm start -- --invoice 1042

# route every draft to yourself instead of the customers (testing)
npm start -- --to you@yourcompany.com
```

Behavior worth knowing:

- One email per customer, covering all their overdue invoices, each referenced by number and amount.
- The tone comes from the oldest overdue invoice on the account, per your policy ladder.
- Customers with no email address in QuickBooks are reported and skipped, never guessed.
- The policy's skip rules are enforced by the model and every skip is explained in the output.
- `--dry-run` prints the drafted emails to the terminal and writes nothing anywhere.

## How it's built

| Step | Platform | How |
|---|---|---|
| Find overdue invoices | QuickBooks Online | `@withone/sdk` `quickbooks.queryInvoicesSqlLikeQuery` |
| Account history | QuickBooks Online | `quickbooks.readCustomer` + `quickbooks.queryPayments` |
| Invoice PDFs | QuickBooks Online | `quickbooks.getInvoicePdf` |
| Drafting + policy calls | Claude (`claude-opus-5`) | `@anthropic-ai/sdk` structured outputs (Zod schema) |
| Chase draft | Gmail | `@withone/sdk` `gmail.createUsersDraft` (multipart MIME with attachments) |

~450 lines of TypeScript in `src/`. The [One SDK](https://www.npmjs.com/package/@withone/sdk) handles auth, request signing, and retries for every platform call, including QuickBooks' realm ID, which One fills in from your connection's OAuth metadata so you never copy it out of Intuit's developer portal.

## Extending it

- **Log every chase to a sheet or CRM**: `@withone/sdk` ships typed actions for Google Sheets, Airtable, HubSpot, and Attio. Append a row after each draft.
- **Slack alert on final notices**: post accounts that hit the last rung of the ladder to your finance channel via the One Slack actions.
- **Run it weekly**: a Monday-morning cron gives your team a reviewed-and-ready chase queue. It has no memory between runs, so re-running against the same overdue invoices drafts them again. Because it only ever drafts, a duplicate costs you a delete rather than an embarrassing second email. If you want it to skip what it already chased, log each draft to a sheet (see above) and filter on that.

## License

MIT
