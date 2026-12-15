/** Mục kiểm tra trước khi xuất xe, dùng chung cho màn hình và máy chủ. Mục trọng yếu không đạt thì xe không được đi. */
export const SAFETY_ITEMS = [
  { text: "Phanh, lái hoạt động bình thường", critical: true },
  { text: "Lốp đủ hơi, không hư hỏng", critical: true },
  { text: "Đèn, còi, gạt mưa hoạt động", critical: true },
  { text: "Đủ giấy tờ xe và giấy phép lái xe", critical: true },
  { text: "Nhiên liệu, nước làm mát, dầu đủ mức", critical: false },
  { text: "Vệ sinh trong và ngoài xe", critical: false },
];
