import * as gmail from "@withone/sdk/gmail";
import { one, connections } from "./config.js";

export interface Attachment {
  filename: string;
  content: Buffer;
}

// Creates a Gmail draft, optionally with invoice PDFs attached.
// Never sends: you review and hit send yourself.
export async function createDraft(
  to: string,
  subject: string,
  body: string,
  attachments: Attachment[] = [],
): Promise<string> {
  let mime: string;
  if (attachments.length === 0) {
    mime = [
      `To: ${to}`,
      `Subject: ${subject}`,
      "Content-Type: text/plain; charset=utf-8",
      "",
      body,
    ].join("\r\n");
  } else {
    const boundary = "=_one_ar_collections_boundary";
    const parts = [
      `To: ${to}`,
      `Subject: ${subject}`,
      "MIME-Version: 1.0",
      `Content-Type: multipart/mixed; boundary="${boundary}"`,
      "",
      `--${boundary}`,
      "Content-Type: text/plain; charset=utf-8",
      "",
      body,
    ];
    for (const att of attachments) {
      parts.push(
        `--${boundary}`,
        `Content-Type: application/pdf; name="${att.filename}"`,
        `Content-Disposition: attachment; filename="${att.filename}"`,
        "Content-Transfer-Encoding: base64",
        "",
        att.content.toString("base64").replace(/(.{76})/g, "$1\r\n"),
      );
    }
    parts.push(`--${boundary}--`);
    mime = parts.join("\r\n");
  }

  const raw = Buffer.from(mime).toString("base64url");
  const res = await one.connection(connections.gmail()).run(
    gmail.createUsersDraft({
      path: { userId: "me" },
      body: { message: { raw } },
    }),
  );
  return (res.data as any)?.id ?? "";
}
