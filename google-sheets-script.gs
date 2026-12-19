function doPost(e) {
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
    var data = JSON.parse(e.postData.contents);

    // Tự động tạo dòng tiêu đề nếu bảng tính đang trống
    if (sheet.getLastRow() === 0) {
      sheet.appendRow([
        "Mã đơn",
        "Thời gian",
        "Tên khách hàng",
        "Số điện thoại",
        "Địa chỉ giao",
        "Sản phẩm",
        "Tổng tiền (VNĐ)",
        "Ghi chú",
        "Trạng thái"
      ]);
      sheet.getRange(1, 1, 1, 9).setFontWeight("bold");
    }

    var vnTime = Utilities.formatDate(
      new Date(data.createdAt || Date.now()),
      "Asia/Ho_Chi_Minh",
      "dd/MM/yyyy HH:mm:ss"
    );

    sheet.appendRow([
      data.orderCode || "",
      vnTime,
      data.customerName || "",
      "'" + (data.customerPhone || ""),
      data.customerAddress || "",
      data.itemsText || "",
      data.totalAmount || 0,
      data.note || "",
      data.status || "Chờ xác nhận"
    ]);

    return ContentService
      .createTextOutput(JSON.stringify({ ok: true }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
