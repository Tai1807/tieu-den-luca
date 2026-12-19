import app from "./app.js";

const PORT = Number.parseInt(process.env.PORT || "3000", 10);

app.listen(PORT, () => {
  console.log(`Tiêu Đen Luca server đang chạy tại: http://localhost:${PORT}`);
});
