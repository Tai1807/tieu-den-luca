import "dotenv/config";
import express from "express";
import cors from "cors";
import path from "node:path";
import { fileURLToPath } from "node:url";
import authRoutes from "./auth/authRoutes.js";
import shopRoutes from "./shop/shopRoutes.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.join(__dirname, "..");

const app = express();

app.use(cors());
app.use(express.json());

// API Auth + Shop + Admin
app.use("/api/v1/auth", authRoutes);
app.use("/api/v1", shopRoutes);

// Phục vụ trang quản trị /admin và file tĩnh khi chạy local
if (!process.env.VERCEL) {
  app.get("/admin", (_req, res) => {
    res.sendFile(path.join(rootDir, "admin.html"));
  });
  app.use(express.static(rootDir));
}

export default app;
