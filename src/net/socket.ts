import type { ClientToServer, ServerToClient } from "../shared/protocol";

export class RoomSocket {
  private socket: WebSocket | null = null;
  private closed = false;
  private attempt = 0;

  constructor(
    private readonly role: "tv" | "phone",
    private readonly onMessage: (message: ServerToClient) => void,
    private readonly onStatus: (connected: boolean) => void,
  ) {}

  connect(): void {
    this.closed = false;
    this.open();
  }

  send(message: ClientToServer): void {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(message));
    }
  }

  close(): void {
    this.closed = true;
    this.socket?.close();
  }

  private open(): void {
    if (this.closed) return;
    const protocol = location.protocol === "https:" ? "wss:" : "ws:";
    const socket = new WebSocket(`${protocol}//${location.host}/ws`);
    this.socket = socket;
    socket.addEventListener("open", () => {
      this.attempt = 0;
      this.onStatus(true);
      this.send({ type: "hello", role: this.role });
    });
    socket.addEventListener("message", (event) => {
      try {
        this.onMessage(JSON.parse(String(event.data)) as ServerToClient);
      } catch {
        // Ignore malformed relay traffic.
      }
    });
    socket.addEventListener("close", () => {
      this.onStatus(false);
      if (this.closed) return;
      const delay = Math.min(4000, 400 * 2 ** this.attempt);
      this.attempt += 1;
      window.setTimeout(() => this.open(), delay);
    });
  }
}
