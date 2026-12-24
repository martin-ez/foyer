import { describe, expect, it, vi } from "vitest";
import { followSocket, socketAddress } from "../../src/documents/sync/socket";

describe("the household's WebSocket", () => {
  it("is at the backend, over TLS where that is, and says which device it is", () => {
    const secure = new URL(socketAddress("https://foyer.example", "iPad 1"));
    expect(secure.protocol).toBe("wss:");
    expect(secure.host).toBe("foyer.example");
    expect([...secure.searchParams.values()]).toEqual(["iPad 1"]);
    expect(new URL(socketAddress("http://localhost:8787", "one")).protocol).toBe("ws:");
  });

  it("tells what it hears, with what isn't text as bytes", () => {
    const socket = { send: vi.fn(), close: vi.fn() } as unknown as WebSocket;
    const events = { opened: vi.fn(), received: vi.fn(), closed: vi.fn() };
    const { send, close } = followSocket(socket, events);

    socket.onopen?.({} as Event);
    socket.onmessage?.({ data: "pong" } as MessageEvent);
    socket.onmessage?.({ data: new Uint8Array([1, 2]).buffer } as MessageEvent);
    socket.onclose?.({ code: 4001 } as CloseEvent);

    expect(events.opened).toHaveBeenCalledOnce();
    expect(events.received.mock.calls).toEqual([["pong"], [new Uint8Array([1, 2])]]);
    expect(events.closed).toHaveBeenCalledWith(4001);

    send("ping");
    close();
    expect(socket.send).toHaveBeenCalledWith("ping");
    expect(socket.close).toHaveBeenCalledOnce();
  });
});
