/** BullMQ queue names shared by the web app (producer) and the worker (consumer). */
export const QUEUE_INBOUND = "inbound";

export interface InboundJob {
  eventId: string;
}
