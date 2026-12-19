import "dotenv/config";
import express from "express";
import cors from "cors";
import path from "node:path";
import { fileURLToPath } from "node:url";
import "./db.js";
import shopRoutes from "./shop/shopRoutes.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.join(__dirname, "..");

const app = express();

app.use(cors());
app.use(express.json());

// API đặt đơn & sản phẩm
app.use("/api/v1", shopRoutes);

// Phục vụ file tĩnh khi chạy local
if (!process.env.VERCEL) {
  app.use(express.static(rootDir));
}

export default app;
