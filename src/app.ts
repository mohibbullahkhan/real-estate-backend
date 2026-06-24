import express, { Application, Request, Response } from "express";
import cors from "cors";
import helmet from "helmet";
import apiRoutes from "./routes";
import { errorMiddleware } from "./middleware/error.middleware";

const app: Application = express();

app.use(helmet());
app.use(cors());
app.use(express.json());

app.use("/api", apiRoutes);

app.use((req: Request, res: Response) => {
  res.status(404).json({ success: false, message: "Route not found" });
});

app.use(errorMiddleware);

export default app;
