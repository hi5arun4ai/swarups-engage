import type { Channel, NormalizedInbound, NormalizedStatus, OutboundMessage } from "./types.ts";

export type SendErrorCode =
  | "invalid_recipient"
  | "template_rejected"
  | "outside_window"
  | "insufficient_balance"
  | "rate_limited"
  | "auth_failed"
  | "vendor_error";

export type SendResult =
  | { ok: true; vendorMessageId: string }
  | { ok: false; code: SendErrorCode; message: string; retryable: boolean };

export interface ChannelCapabilities {
  freeText: boolean;
  templates: boolean;
  media: boolean;
  buttons: boolean;
  /** WhatsApp-style rule: free text only within N hours of the customer's last message. */
  serviceWindowHours?: number;
  /** India SMS: DLT entity, header and template ids are required on every send. */
  requiresDlt?: boolean;
}

export interface Template {
  name: string;
  language: string;
  category: string;
  status: "approved" | "pending" | "rejected";
  body: string;
}

/** Per-connection settings and decrypted credentials, loaded by the worker. */
export interface ConnectionContext {
  connectionId: string;
  tenantId: string;
  settings: Record<string, unknown>;
  credentials: Record<string, string>;
}

/**
 * Every vendor integration implements this. The inbox, contacts and campaign
 * code only ever talk to this interface, never to a vendor directly.
 */
export interface ChannelAdapter {
  readonly channel: Channel;
  readonly vendor: string;
  capabilities(): ChannelCapabilities;
  /** Check the vendor's signature on a webhook. Must run before anything is stored per tenant. */
  verify(ctx: ConnectionContext, headers: Record<string, string>, body: string): Promise<boolean>;
  parseInbound(ctx: ConnectionContext, body: string): { messages: NormalizedInbound[]; statuses: NormalizedStatus[] };
  send(ctx: ConnectionContext, msg: OutboundMessage): Promise<SendResult>;
  syncTemplates?(ctx: ConnectionContext): Promise<Template[]>;
  balance?(ctx: ConnectionContext): Promise<{ amount: number; currency: string }>;
}
