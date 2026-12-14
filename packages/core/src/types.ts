/** Channels the platform can carry. A vendor adapter serves exactly one channel. */
export type Channel = "whatsapp" | "webchat" | "sms" | "rcs" | "voice" | "email";

export type MessageDirection = "inbound" | "outbound";

export type DeliveryStatus = "queued" | "sent" | "delivered" | "read" | "failed";

/** Message body in the platform's own format, independent of any vendor. */
export type MessageContent =
  | { kind: "text"; text: string }
  | { kind: "media"; mediaType: "image" | "video" | "audio" | "document"; url: string; caption?: string }
  | { kind: "template"; templateName: string; language: string; variables: string[] }
  | { kind: "interactive"; text: string; buttons: { id: string; title: string }[] };

/** An inbound message after an adapter has parsed the vendor's webhook. */
export interface NormalizedInbound {
  channel: Channel;
  connectionId: string;
  vendorMessageId: string;
  from: string;
  to: string;
  receivedAt: Date;
  content: MessageContent;
  /** The vendor's original payload, kept for debugging. */
  raw: unknown;
}

/** A delivery status update after an adapter has parsed the vendor's webhook. */
export interface NormalizedStatus {
  channel: Channel;
  connectionId: string;
  vendorMessageId: string;
  status: DeliveryStatus;
  at: Date;
  errorCode?: string;
  errorMessage?: string;
}

export interface OutboundMessage {
  tenantId: string;
  connectionId: string;
  to: string;
  content: MessageContent;
  /** Our own id, used as an idempotency key so a retried job never double-sends. */
  clientMessageId: string;
}

/**
 * The envelope the Cloudflare webhook inbox forwards to the core.
 * The core never trusts it without a valid HMAC signature.
 */
export interface InboundEnvelope {
  eventId: string;
  receivedAt: string;
  /** Path the vendor called on the edge, e.g. /hooks/whatsapp/<connectionId> */
  path: string;
  method: string;
  headers: Record<string, string>;
  body: string;
}
