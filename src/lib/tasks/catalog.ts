// Default catalogue for Công việc & SLA, copied from the Director-approved sheet
// "Category & hệ số H" (16/12/2026). With Supabase configured these are only the
// starting values: the Director loads them once on /settings/tasks and edits them there.
// Task names and group names are business data (Vietnamese), not UI copy.

import type { Level, Settings, Suggestion, Template } from "./types";

// 1 Point = 15 minutes. Cấp 1 is a fixed 0,5 Point. "Theo lịch Lark" (LARK) = real minutes / 15.
export const DEFAULT_LEVELS: Level[] = [
  { code: "C1", minutes: 5, points: 0.5 },
  { code: "C2", minutes: 15, points: 1 },
  { code: "C3", minutes: 30, points: 2 },
  { code: "C4", minutes: 60, points: 4 },
  { code: "C5", minutes: 90, points: 6 },
  { code: "C6", minutes: 120, points: 8 },
];

export const DEFAULT_SETTINGS: Settings = {
  target: 32, // Point per person per day
  warn: 40, // above this the leader reviews the day
  levels: DEFAULT_LEVELS,
  // 1/1/2027: no work although it is a double-day sale (Hoài, 28/12/2026). Other days off
  // are added by the Director on /settings/tasks.
  holidays: ["2027-01-01"],
};

// Working hours (minutes from 00:00): 08:00-12:00 and 13:30-17:30.
export const WORK: [number, number][] = [
  [480, 720],
  [810, 1050],
];
export const DAY_START = 480;
export const DAY_END = 1050;
export const WORK_MINUTES = 480;

const RAW: Omit<Template, "note" | "archivedAt">[] = [
  { id: "r_ck", name: "Rà checklist đầu ngày", group: "Report ngày", level: "C2", applyH: false, freq: "Hằng ngày", pin: null, sort: 10 },
  { id: "r_ext", name: "Kéo extension daily + report data hệ thống Operation Tracking", group: "Report ngày", level: "C1", applyH: false, freq: "Hằng ngày", pin: null, sort: 20 },
  { id: "r_track", name: "Tracking kết quả hôm trước, MTD", group: "Report ngày", level: "C2", applyH: true, freq: "Hằng ngày", pin: null, sort: 30 },
  { id: "r_sp", name: "Check chỉ số sản phẩm (GMV, CR, traffic)", group: "Report ngày", level: "C2", applyH: true, freq: "Hằng ngày", pin: null, sort: 40 },
  { id: "d_vsc", name: "Check tiến độ video self channel luỹ tiến", group: "Checking", level: "C1", applyH: false, freq: "Hằng ngày", pin: null, sort: 50 },
  { id: "d_vaff", name: "Check tiến độ video affiliate luỹ tiến", group: "Checking", level: "C1", applyH: false, freq: "Hằng ngày", pin: null, sort: 60 },
  { id: "d_lsc", name: "Check lịch livestream self channel", group: "Checking", level: "C1", applyH: false, freq: "Hằng ngày", pin: null, sort: 70 },
  { id: "e_laff", name: "Check lịch livestream affiliate", group: "Checking", level: "C1", applyH: false, freq: "Hằng ngày", pin: null, sort: 80 },
  { id: "d_ads1", name: "Check ads: ROAS, spend (lần 1/3) khung 9h", group: "Checking", level: "C1", applyH: false, freq: "Hằng ngày", pin: 540, sort: 90 },
  { id: "d_ads2", name: "Check ads: ROAS, spend (lần 2/3) khung 15h", group: "Checking", level: "C1", applyH: false, freq: "Hằng ngày", pin: 900, sort: 100 },
  { id: "d_ads3", name: "Check ads: ROAS, spend (lần 3/3) khung 20h", group: "Checking", level: "C1", applyH: false, freq: "Hằng ngày", pin: 1200, sort: 110 },
  { id: "d_vp", name: "Check sức khoẻ gian hàng (điểm gian, tỷ lệ chat, tỷ lệ kho, vi phạm,...)", group: "Checking", level: "C1", applyH: false, freq: "Hằng ngày", pin: null, sort: 120 },
  { id: "d_chat", name: "Check chăm sóc khách hàng (tin nhắn + đánh giá)", group: "Checking", level: "C1", applyH: false, freq: "Hằng ngày", pin: null, sort: 130 },
  { id: "r_ton", name: "Check tồn kho sản phẩm", group: "Execution", level: "C1", applyH: false, freq: "Hằng ngày", pin: null, sort: 140 },
  { id: "e_qua", name: "Check chương trình quà tặng", group: "Execution", level: "C1", applyH: false, freq: "Hằng ngày", pin: null, sort: 150 },
  { id: "e_voucher", name: "Check voucher shop, voucher sàn", group: "Execution", level: "C1", applyH: false, freq: "Hằng ngày", pin: null, sort: 160 },
  { id: "e_gia", name: "Check giá đối thủ cạnh tranh, giá hai sàn", group: "Execution", level: "C1", applyH: false, freq: "Hằng ngày", pin: null, sort: 170 },
  { id: "e_donloi", name: "Kiểm tra và xử lý đơn lỗi", group: "Execution", level: "C2", applyH: false, freq: "Hằng ngày", pin: null, sort: 180 },
  { id: "e_flashsale", name: "Set Flashsale", group: "Execution", level: "C2", applyH: false, freq: "Hằng ngày", pin: null, sort: 190 },
  { id: "e_ctkm_m1", name: "Set CTKM daily M+1", group: "Execution", level: "C3", applyH: true, freq: "Ngày cuối cùng hàng tháng", pin: null, sort: 200 },
  { id: "e_cong_m1", name: "Đăng ký cổng sàn M+1", group: "Execution", level: "C2", applyH: false, freq: "Ngày cuối cùng hàng tháng", pin: null, sort: 210 },
  { id: "e_sis_m1", name: "Thay bộ SIS tháng mới", group: "Execution", level: "C3", applyH: true, freq: "Ngày cuối cùng hàng tháng", pin: null, sort: 220 },
  { id: "e_live_script", name: "Update kịch bản livestream daily", group: "Execution", level: "C3", applyH: true, freq: "Ngày 1 hàng tháng", pin: null, sort: 230 },
  { id: "r_extw", name: "Kéo extension weekly + report data hệ thống Operation Tracking", group: "Report tuần", level: "C1", applyH: false, freq: "Thứ 6 hàng tuần", pin: null, sort: 240 },
  { id: "rw1", name: "Report tổng quan và đánh giá tổng quan (tuần)", group: "Report tuần", level: "C3", applyH: true, freq: "Thứ 6 hàng tuần", pin: null, sort: 250 },
  { id: "rw2", name: "Report chi tiết từng hoạt động, đánh giá chi tiết và định hướng giải pháp (tuần)", group: "Report tuần", level: "C4", applyH: true, freq: "Thứ 6 hàng tuần", pin: null, sort: 260 },
  { id: "rw3", name: "Update report luỹ tiến tháng", group: "Report tuần", level: "C2", applyH: false, freq: "Thứ 6 hàng tuần", pin: null, sort: 270 },
  { id: "rw4", name: "Gửi mail report tuần", group: "Report tuần", level: "C2", applyH: false, freq: "Thứ 6 hàng tuần", pin: null, sort: 280 },
  { id: "r_extm", name: "Kéo extension monthly + report data hệ thống Operation Tracking", group: "Report tháng", level: "C1", applyH: false, freq: "Ngày 1 hàng tháng", pin: null, sort: 290 },
  { id: "rm1", name: "Report tổng quan và đánh giá tổng quan (tháng)", group: "Report tháng", level: "C3", applyH: true, freq: "Ngày 4 hàng tháng", pin: null, sort: 300 },
  { id: "rm2", name: "Report chi tiết từng hoạt động, đánh giá chi tiết và định hướng giải pháp (tháng)", group: "Report tháng", level: "C4", applyH: true, freq: "Ngày 4 hàng tháng", pin: null, sort: 310 },
  { id: "rm3", name: "Update report luỹ tiến giai đoạn", group: "Report tháng", level: "C2", applyH: false, freq: "Ngày 4 hàng tháng", pin: null, sort: 320 },
  { id: "rm4", name: "Gửi mail report tháng", group: "Report tháng", level: "C2", applyH: false, freq: "Ngày 4 hàng tháng", pin: null, sort: 330 },
  { id: "pt1", name: "Research tổng quan xu hướng thị trường và đối thủ", group: "Plan tháng", level: "C3", applyH: true, freq: "Ngày 16 hàng tháng", pin: null, sort: 340 },
  { id: "pt2", name: "Report hoạt động chi tiết, định hướng giải pháp và action", group: "Plan tháng", level: "C4", applyH: true, freq: "Ngày 16 hàng tháng", pin: null, sort: 350 },
  { id: "pt3", name: "Plan số và định hướng tổng quan logic chiến lược Ecom", group: "Plan tháng", level: "C3", applyH: true, freq: "Ngày 17 hàng tháng", pin: null, sort: 360 },
  { id: "pt5", name: "Plan số và định hướng chi tiết từng hoạt động theo logic chiến lược Ecom", group: "Plan tháng", level: "C4", applyH: true, freq: "Ngày 17 hàng tháng", pin: null, sort: 370 },
  { id: "pt7", name: "Chỉnh sửa plan final", group: "Plan tháng", level: "C3", applyH: true, freq: "Ngày 19 hàng tháng", pin: null, sort: 380 },
  { id: "pt8", name: "Up plan lên hệ thống", group: "Plan tháng", level: "C3", applyH: false, freq: "Ngày 19 hàng tháng", pin: null, sort: 390 },
  { id: "pt9", name: "Rà soát kế hoạch cùng team nội bộ khi update lên hệ thống", group: "Plan tháng", level: "C3", applyH: false, freq: "Ngày 19 hàng tháng", pin: null, sort: 400 },
  { id: "c_cong", name: "Đăng ký cổng sàn campaign", group: "Campaign", level: "C2", applyH: false, freq: "Ngày 1, 11, 21 hàng tháng", pin: null, sort: 410 },
  { id: "c_ctkm", name: "Set CTKM campaign", group: "Campaign", level: "C2", applyH: false, freq: "Ngày 1, 11, 21 hàng tháng", pin: null, sort: 420 },
  { id: "c_sis", name: "Treo bộ SIS campaign", group: "Campaign", level: "C2", applyH: false, freq: "Ngày 1, 11, 21 hàng tháng", pin: null, sort: 430 },
  { id: "c_cover", name: "Thay cover campaign", group: "Campaign", level: "C2", applyH: false, freq: "Ngày 1, 11, 21 hàng tháng", pin: null, sort: 440 },
  { id: "c_msg", name: "Set tin nhắn quảng bá", group: "Campaign", level: "C2", applyH: false, freq: "Ngày 1, 11, 21 hàng tháng", pin: null, sort: 450 },
  { id: "c_ups", name: "Đồng bộ CTKM và chạy cảnh báo giá trên UpS (sau khi set xong CTKM campaign)", group: "Campaign", level: "C2", applyH: false, freq: "Ngày 1, 11, 21 hàng tháng", pin: null, sort: 460 },
  { id: "c_plandd", name: "Update plan khung giờ DDay (ngày sale đôi) lên hệ thống", group: "Campaign", level: "C2", applyH: false, freq: "D-1 hàng tháng", pin: null, sort: 470 },
  { id: "c_live_script", name: "Update kịch bản livestream campaign (DDay, 15, 25)", group: "Campaign", level: "C3", applyH: true, freq: "D-1, ngày 13, 23 hàng tháng", pin: null, sort: 480 },
  { id: "c_test", name: "00h ngày campaign đặt hàng thử", group: "Campaign", level: "C1", applyH: false, freq: "Ngày DDay", pin: 0, sort: 490 },
  { id: "c_r9", name: "Report khung 9h campaign", group: "Campaign", level: "C2", applyH: false, freq: "Ngày đôi hàng tháng", pin: 540, sort: 500 },
  { id: "c_r15", name: "Report khung 15h campaign", group: "Campaign", level: "C2", applyH: false, freq: "Ngày đôi hàng tháng", pin: 900, sort: 510 },
  { id: "c_rdd", name: "Report DDay (ngày sale đôi)", group: "Campaign", level: "C2", applyH: false, freq: "D+1 hàng tháng", pin: null, sort: 520 },
  { id: "c_uncover", name: "Gỡ cover campaign, set cover daily", group: "Campaign", level: "C2", applyH: false, freq: "D+1, ngày 16, 26 hàng tháng", pin: null, sort: 530 },
  { id: "c_ctkmd", name: "Set lại CTKM daily", group: "Campaign", level: "C2", applyH: false, freq: "D+1, ngày 16, 26 hàng tháng", pin: null, sort: 540 },
];
export const DEFAULT_TEMPLATES: Template[] = RAW.map((t) => ({ ...t, note: null, archivedAt: null }));

export const DEFAULT_SUGGESTIONS: Suggestion[] = [
  { name: "Set CTKM đột xuất", group: "Execution", level: "C2", applyH: false },
  { name: "Fix CTKM, sửa giá lỗi", group: "Execution", level: "C2", applyH: false },
  { name: "Fix ảnh, thay ảnh", group: "Execution", level: "C2", applyH: false },
  { name: "Order design", group: "Execution", level: "C2", applyH: false },
  { name: "Order listing", group: "Execution", level: "C2", applyH: true },
  { name: "Xử lý tồn kho gấp (hết hàng, ẩn sản phẩm, báo brand)", group: "Execution", level: "C2", applyH: false },
  { name: "Xử lý vi phạm, khiếu nại, ticket với sàn", group: "Execution", level: "C2", applyH: false },
  { name: "Phối hợp brand khi có đề xuất phát sinh", group: "Execution", level: "C2", applyH: false },
  { name: "Phối hợp KAM sàn (đăng ký chương trình, hỗ trợ)", group: "Execution", level: "C2", applyH: false },
  { name: "Tối ưu tiêu đề, hình ảnh, mô tả SKU", group: "Execution", level: "C3", applyH: true },
  { name: "Support nhân sự khác", group: "Execution", level: "C3", applyH: true },
  { name: "Báo cáo đột xuất theo yêu cầu brand hoặc leader", group: "Report", level: "C3", applyH: true },
  { name: "Chuẩn bị tài liệu họp brand", group: "Report", level: "C4", applyH: true },
  { name: "Nghiên cứu gian hàng mới (thị trường + đối thủ)", group: "Research", level: "C6", applyH: true },
  { name: "Onboard gian hàng mới", group: "Execution", level: "C6", applyH: true },
];

// Groups. Leader-assigned tasks always go to "Công ty"; meetings and training read their
// Point from the real duration.
export const GROUP_COMPANY = "Công ty";
export const GROUP_MEETING = "Meeting";
export const GROUP_LEARNING = "Learning";
export const GROUP_OTHER = "Khác";
export const AD_HOC_GROUPS = ["Execution", "Report", "Research", GROUP_MEETING, GROUP_LEARNING, GROUP_OTHER];

// New task "store" value meaning one task per store the receiver is Growth PIC of on that day.
export const ALL_STORES = "__all";

// Deadline (SLA) of a task = its end rounded up to the next full hour (Director 18/12/2026):
// 9:05 -> 10:00, 10:55 -> 11:00, 15:30 -> 16:00; an end on the hour stays (9:00 -> 9:00).
// A task outside working hours (starting before 8:00 or ending after 17:30) is due at 24:00
// of its day (Director 18/12/2026). Lateness, the "Khung giờ" grouping and the minute-50
// reminder all go by this time.
export const END_OF_DAY = 1440;
export const dueOf = (end: number, start: number = end) => (start < DAY_START || end > DAY_END ? END_OF_DAY : Math.ceil(end / 60) * 60);
