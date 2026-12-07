import { Request, Response } from "express";

// The client still registers itself after sign-in, as it did with the old auth service.
// Nothing uses client records anymore, so this only acknowledges the call.
export const postSessionClient = (_req: Request, res: Response) => {
  res.status(204).end();
};
