import { Server } from "http";
import { Server as SocketServer } from "socket.io";

export let io: SocketServer;

export const socketLoader = ({
  httpServer,
}: {
  httpServer: Server;
}): SocketServer => {
  const ioOptions = {
    cors: {
      origin: ["https://music.zyae.net", "https://localhost:3000", "http://localhost:8000"],
    },
    path: "/ws",
  };

  io = new SocketServer(httpServer, ioOptions);

  // io.on("connection", (socket) => {});

  return io;
};
