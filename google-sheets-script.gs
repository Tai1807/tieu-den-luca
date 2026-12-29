var ORDER_STATUSES = [
  "Đơn mới nhận",
  "Đang chuẩn bị / Đóng gói",
  "Đang vận chuyển",
  "Giao thành công",
  "Từ chối / Trả lại"
];

/**
 * Chạy hàm này 1 lần trong Apps Script (hoặc tự chạy khi có đơn mới)
 * để tạo cột chuẩn, Dropdown Trạng thái, Bộ lọc (Filter) và Tô màu tự động.
 */
function setupSheetDesign() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();

  var headers = [
    "Mã đơn",
    "Thời gian",
    "Tên khách hàng",
    "Số điện thoại",
    "Địa chỉ giao",
    "Chi tiết sản phẩm & Số lượng",
    "Tổng SL",
    "Tổng tiền (VNĐ)",
    "Ghi chú",
    "Trạng thái"
  ];

  // Ghi tiêu đề nếu dòng 1 trống hoặc chưa đủ 10 cột
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
  } else {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  }

  var headerRange = sheet.getRange(1, 1, 1, headers.length);
  headerRange.setFontWeight("bold");
  headerRange.setBackground("#1c1917");
  headerRange.setFontColor("#ffffff");
  headerRange.setVerticalAlignment("middle");
  sheet.setFrozenRows(1);

  // Căn độ rộng các cột cho dễ nhìn
  sheet.setColumnWidth(1, 145); // Mã đơn
  sheet.setColumnWidth(2, 150); // Thời gian
  sheet.setColumnWidth(3, 160); // Tên khách
  sheet.setColumnWidth(4, 120); // SĐT
  sheet.setColumnWidth(5, 230); // Địa chỉ
  sheet.setColumnWidth(6, 300); // Chi tiết sản phẩm & SL
  sheet.setColumnWidth(7, 80);  // Tổng SL
  sheet.setColumnWidth(8, 130); // Tổng tiền
  sheet.setColumnWidth(9, 170); // Ghi chú
  sheet.setColumnWidth(10, 190); // Trạng thái

  // Bật Filter cho toàn bộ bảng nếu chưa có
  if (!sheet.getFilter()) {
    sheet.getRange(1, 1, Math.max(sheet.getLastRow(), 2), headers.length).createFilter();
  }

  // Tạo Dropdown chọn trạng thái cho cột J (từ dòng 2 đến 1000)
  var statusRange = sheet.getRange("J2:J1000");
  var rule = SpreadsheetApp.newDataValidation()
    .requireValueInList(ORDER_STATUSES, true)
    .setAllowInvalid(false)
    .build();
  statusRange.setDataValidation(rule);

  // Tô màu tự động theo từng trạng thái
  var statusColors = [
    { text: "Đơn mới nhận", bg: "#FEF3C7", fg: "#92400E" },
    { text: "Đang chuẩn bị / Đóng gói", bg: "#DBEAFE", fg: "#1E40AF" },
    { text: "Đang vận chuyển", bg: "#EDE9FE", fg: "#5B21B6" },
    { text: "Giao thành công", bg: "#DCFCE7", fg: "#166534" },
    { text: "Từ chối / Trả lại", bg: "#FEE2E2", fg: "#991B1B" }
  ];

  var rules = statusColors.map(function (item) {
    return SpreadsheetApp.newConditionalFormatRule()
      .whenTextEqualTo(item.text)
      .setBackground(item.bg)
      .setFontColor(item.fg)
      .setBold(true)
      .setRanges([statusRange])
      .build();
  });

  sheet.setConditionalFormatRules(rules);
}

function doPost(e) {
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
    var data = JSON.parse(e.postData.contents);

    if (sheet.getLastRow() === 0 || sheet.getLastColumn() < 10) {
      setupSheetDesign();
    }

    var vnTime = Utilities.formatDate(
      new Date(data.createdAt || Date.now()),
      "Asia/Ho_Chi_Minh",
      "dd/MM/yyyy HH:mm:ss"
    );

    var rowIndex = sheet.getLastRow() + 1;
    sheet.appendRow([
      data.orderCode || "",
      vnTime,
      data.customerName || "",
      "'" + (data.customerPhone || ""),
      data.customerAddress || "",
      data.itemsText || "",
      data.totalQuantity || 0,
      data.totalAmount || 0,
      data.note || "",
      data.status || "Đơn mới nhận"
    ]);

    // Tự động xuống dòng đẹp ở cột Chi tiết sản phẩm & định dạng số tiền
    sheet.getRange(rowIndex, 6).setWrap(true);
    sheet.getRange(rowIndex, 7).setHorizontalAlignment("center");
    sheet.getRange(rowIndex, 8).setNumberFormat("#,##0");
    sheet.getRange(rowIndex, 1, 1, 10).setVerticalAlignment("middle");

    return ContentService
      .createTextOutput(JSON.stringify({ ok: true }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
