import { describe, expect, it } from "vitest";
import { parseHookPath } from "./inbound.ts";

describe("parseHookPath", () => {
  const id = "0b9e4c1a-1f6e-4d8b-9a37-2c3d4e5f6a7b";
  it("reads channel and connection id", () => {
    expect(parseHookPath(`/hooks/whatsapp/${id}`)).toEqual({ channel: "whatsapp", connectionId: id });
    expect(parseHookPath(`/hooks/SMS/${id.toUpperCase()}/?x=1`)).toEqual({ channel: "sms", connectionId: id });
  });
  it("rejects anything else", () => {
    expect(parseHookPath("/hooks/whatsapp/not-a-uuid")).toBeNull();
    expect(parseHookPath(`/admin/${id}`)).toBeNull();
  });
});
