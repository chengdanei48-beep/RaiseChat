import { io, type Socket } from "socket.io-client";
import { SOCKET_URL } from "./api";

export function createSocket(token: string): Socket {
  return io(SOCKET_URL, { auth: { token }, transports: ["websocket"] });
}
