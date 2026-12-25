export type CatalogItem = {
  name: string
  category: string
  incidentType: string
  crops: string[]
  favorableWeather: string
  symptoms: string
  economicThreshold: string
  prevention: string
  ipmSteps: string[]
  typicalPhiDays: number
}

export function foldVietnamese(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

export function normalizeCatalogItem(raw: Partial<CatalogItem>): CatalogItem {
  return {
    name: raw.name ?? 'Chưa xác định',
    category: raw.category ?? 'Pest',
    incidentType: raw.incidentType ?? (raw.category === 'Pest' ? 'Pest' : raw.category === 'Nutrition' ? 'Nutrition' : 'Disease'),
    crops: Array.isArray(raw.crops) ? raw.crops : [],
    favorableWeather: raw.favorableWeather ?? 'Theo dõi sát khi thời tiết thay đổi đột ngột.',
    symptoms: raw.symptoms ?? '',
    economicThreshold: raw.economicThreshold ?? 'Kiểm tra trực tiếp trên đồng ruộng trước khi xử lý.',
    prevention: raw.prevention ?? '',
    ipmSteps: Array.isArray(raw.ipmSteps) && raw.ipmSteps.length > 0
      ? raw.ipmSteps
      : raw.prevention
        ? [raw.prevention]
        : ['Kiểm tra ruộng định kỳ và áp dụng biện pháp phòng ngừa tổng hợp IPM.'],
    typicalPhiDays: typeof raw.typicalPhiDays === 'number' ? raw.typicalPhiDays : 0,
  }
}

export const FALLBACK_IPM_HANDBOOK: CatalogItem[] = [
  {
    name: 'Đạo ôn lá / cổ bông',
    category: 'FungalDisease',
    incidentType: 'Disease',
    crops: ['Lúa'],
    favorableWeather: 'Trời âm u, sương mù nhiều, độ ẩm > 85%, nhiệt độ 20–28°C, bón thừa đạm.',
    symptoms: 'Vết bệnh hình thoi tâm xám tro, viền nâu trên lá; nặng gây cháy lá hoặc gãy cổ bông.',
    economicThreshold: 'Khi tỷ lệ lá bệnh đạt 5–10% hoặc chuẩn bị trỗ bông trong thời tiết ẩm lạnh.',
    prevention: 'Không bón thừa đạm, giữ mực nước ruộng ổn định và chọn giống ít nhiễm.',
    ipmSteps: [
      '1. Canh tác: Ngưng bón phân đạm ngay lập tức, giữ nước mặt ruộng 3–5 cm.',
      '2. Vệ sinh: Làm sạch cỏ dại bờ ruộng (ký chủ phụ của nấm).',
      '3. Sinh học: Bổ sung chế phẩm đối kháng tăng sức đề kháng giai đoạn đầu.',
      '4. Hóa học an toàn: Nếu vượt ngưỡng, tham khảo cán bộ BVTV thuốc đặc trị đạo ôn, phun sáng sớm hoặc chiều mát và tuân thủ thời gian cách ly.',
    ],
    typicalPhiDays: 14,
  },
  {
    name: 'Rầy nâu / Rầy lưng trắng',
    category: 'Pest',
    incidentType: 'Pest',
    crops: ['Lúa', 'Rau màu'],
    favorableWeather: 'Ẩm độ cao, nắng xen mưa rào, ruộng sạ dày rậm rạp.',
    symptoms: "Côn trùng nhỏ tập trung sát gốc thân chích hút nhựa; nặng gây vàng khô từng chòm ('cháy rầy').",
    economicThreshold: 'Khi mật độ vượt 1.500–2.000 con/m² (khoảng 3–5 con/tép lúa) và rầy cám tuổi 2–3 rộ.',
    prevention: 'Sạ thưa hợp lý, bảo vệ thiên địch (nhện, bọ rùa) và không phun thuốc phổ rộng quá sớm.',
    ipmSteps: [
      '1. Canh tác: Tháo nước hoặc giữ mực nước vừa phải để dễ kiểm tra gốc lúa.',
      '2. Cơ học: Theo dõi bẫy đèn để xác định cao điểm rầy di trú.',
      '3. Sinh học: Bảo vệ thiên địch tự nhiên, dùng nấm xanh Metarhizium khi mật độ mới tăng.',
      '4. Hóa học an toàn: Chỉ phun khi vượt ngưỡng, rẽ hàng phun sát gốc, luân phiên hoạt chất tránh kháng thuốc.',
    ],
    typicalPhiDays: 14,
  },
  {
    name: 'Sâu ăn lá / Sâu cuốn lá',
    category: 'Pest',
    incidentType: 'Pest',
    crops: ['Rau cải', 'Cà chua', 'Lúa', 'Đậu'],
    favorableWeather: 'Mưa nắng xen kẽ, cây ra nhiều đọt và lá non.',
    symptoms: 'Lá bị ăn khuyết lỗ, gặm biểu bì trắng hoặc bị cuốn thành ống có phân sâu bên trong.',
    economicThreshold: 'Khi sâu non tuổi 1–2 xuất hiện nhiều (> 20% lá non bị hại trên rau hoặc > 20 con/m² trên lúa).',
    prevention: 'Bắt sâu thủ công lúc sáng sớm, dùng lưới chắn côn trùng và giữ vệ sinh luống.',
    ipmSteps: [
      '1. Cơ học: Kiểm tra mặt dưới lá sáng sớm, ngắt ổ trứng và bắt sâu lớn.',
      '2. Bẫy: Đặt bẫy pheromone hoặc bẫy đèn thu hút bướm trưởng thành.',
      '3. Sinh học: Ưu tiên chế phẩm vi khuẩn Bt (Bacillus thuringiensis) an toàn cho rau ăn lá.',
      '4. Hóa học an toàn: Chỉ dùng thuốc sinh học/ít độc khi mật độ cao, đảm bảo đủ ngày cách ly trước thu hoạch.',
    ],
    typicalPhiDays: 7,
  },
  {
    name: 'Bọ trĩ (Bù lạch)',
    category: 'Pest',
    incidentType: 'Pest',
    crops: ['Ớt', 'Dưa', 'Hành', 'Cà chua', 'Hoa'],
    favorableWeather: 'Nắng nóng kéo dài (> 31°C), khô hanh, độ ẩm thấp < 60%.',
    symptoms: 'Đọt non xoăn, lá cong lên dạng thuyền, mặt dưới lá có ánh bạc hoặc vết cạo nâu li ti.',
    economicThreshold: 'Khi phát hiện 3–5 con/đọt non hoặc > 10% ngọn có dấu hiệu xoăn bạc màu.',
    prevention: 'Tưới phun mưa giữ ẩm luống, phủ màng nông nghiệp phản quang và dọn cỏ ký chủ.',
    ipmSteps: [
      '1. Canh tác: Giữ ẩm đất đều, tưới rửa tán nhẹ vào buổi sáng để giảm mật độ bọ trĩ.',
      '2. Cơ học: Treo bẫy dính màu xanh dương hoặc màu vàng ngang tầm ngọn cây.',
      '3. Sinh học: Phun dầu khoáng hoặc chế phẩm chiết xuất Neem vào chiều mát.',
      '4. Hóa học an toàn: Phun kỹ mặt dưới lá và ngọn non, bắt buộc luân phiên nhóm hoạt chất sau mỗi 2 lần phun.',
    ],
    typicalPhiDays: 7,
  },
  {
    name: 'Nhện đỏ',
    category: 'Pest',
    incidentType: 'Pest',
    crops: ['Cà chua', 'Ớt', 'Dưa', 'Cây ăn quả', 'Hoa'],
    favorableWeather: 'Thời tiết khô nóng liên tục, ít mưa, vườn thiếu ẩm.',
    symptoms: 'Mặt trên lá xuất hiện chấm vàng li ti như bụi cám; mặt dưới có tơ mảnh và chấm đỏ di chuyển.',
    economicThreshold: 'Khi quan sát thấy > 5 cá thể/lá trên 15–20% số cây kiểm tra.',
    prevention: 'Duy trì độ ẩm vườn, tránh bón thừa đạm và bảo vệ nhện bắt mồi thiên địch.',
    ipmSteps: [
      '1. Canh tác: Tưới phun sương tạo ẩm tán vào buổi sáng nắng.',
      '2. Vệ sinh: Tỉa bỏ lá già bị nặng đem tiêu hủy xa vườn.',
      '3. Sinh học: Sử dụng dầu khoáng nông nghiệp hoặc chế phẩm thảo mộc phủ đều mặt dưới lá.',
      '4. Hóa học an toàn: Dùng thuốc đặc trị nhện (không dùng thuốc sâu phổ rộng dễ làm nhện bùng mạnh hơn).',
    ],
    typicalPhiDays: 7,
  },
  {
    name: 'Bệnh phấn trắng',
    category: 'FungalDisease',
    incidentType: 'Disease',
    crops: ['Dưa', 'Bí', 'Đậu', 'Ớt', 'Hoa hồng'],
    favorableWeather: 'Độ ẩm không khí cao ban đêm (> 80%), ngày nắng ấm, tán lá rậm thiếu nắng.',
    symptoms: 'Các đốm bột trắng như rắc phấn phủ trên mặt trên và dưới lá, lá vàng khô sớm.',
    economicThreshold: 'Ngay khi phát hiện những đốm phấn trắng đầu tiên trên 5% lá già.',
    prevention: 'Trồng mật độ thoáng, tỉa lá gốc và tránh tưới ướt lá vào buổi tối.',
    ipmSteps: [
      '1. Canh tác: Tỉa bỏ lá già rậm rạp sát gốc để gió và nắng lọt vào tán.',
      '2. Tưới tiêu: Chuyển sang tưới gốc vào buổi sáng, tuyệt đối không tưới phun chiều tối.',
      '3. Sinh học: Phun chế phẩm chứa nấm đối kháng hoặc dung dịch sinh học an toàn theo hướng dẫn.',
      '4. Hóa học an toàn: Tham khảo cán bộ BVTV thuốc trừ nấm chuyên biệt, luân phiên hoạt chất và tuân thủ PHI.',
    ],
    typicalPhiDays: 7,
  },
  {
    name: 'Bệnh thán thư (Thối quả / Đốm vòng)',
    category: 'FungalDisease',
    incidentType: 'Disease',
    crops: ['Ớt', 'Cà chua', 'Xoài', 'Cà phê', 'Cây ăn quả'],
    favorableWeather: 'Mưa nhiều kéo dài, ẩm độ cao > 85%, gió tạt làm lây bào tử nấm.',
    symptoms: 'Vết lõm tròn đồng tâm màu nâu đen trên quả hoặc đốm cháy trên lá/cành non.',
    economicThreshold: 'Ngay khi thấy vết bệnh đầu tiên trên quả xanh hoặc chùm hoa trước đợt mưa.',
    prevention: 'Thu gom ngay quả/lá bệnh tiêu hủy, dùng giống sạch bệnh và thoát nước tốt.',
    ipmSteps: [
      '1. Vệ sinh ngay: Hái bỏ toàn bộ quả/lá có đốm lõm cho vào túi kín tiêu hủy (không vứt dưới gốc).',
      '2. Canh tác: Lên luống cao, phủ rơm/màng phủ tránh đất bắn lên quả khi mưa.',
      '3. Sinh học: Bổ sung chế phẩm Trichoderma/Bacillus tăng đề kháng vùng rễ và tán.',
      '4. Hóa học an toàn: Phun phòng trước đợt mưa kéo dài theo khuyến cáo kỹ thuật địa phương, giữ đủ ngày cách ly.',
    ],
    typicalPhiDays: 10,
  },
  {
    name: 'Bệnh sương mai / Mốc sương',
    category: 'FungalDisease',
    incidentType: 'Disease',
    crops: ['Cà chua', 'Khoai tây', 'Dưa chuột', 'Nho'],
    favorableWeather: 'Sương đêm dày, trời mát ẩm (16–24°C), mưa phùn nhiều ngày.',
    symptoms: 'Mảng xanh tái ướt nước trên mép lá rồi hóa nâu đen nhanh; mặt dưới có lớp mốc trắng mịn lúc sáng sớm.',
    economicThreshold: 'Cần xử lý khẩn cấp ngay khi phát hiện vết đầu tiên vì bệnh lan cực nhanh trong 48–72 giờ.',
    prevention: 'Trồng thoáng, không tưới chiều tối, làm giàn cao cách mặt đất.',
    ipmSteps: [
      '1. Khẩn cấp: Cắt tỉa ngay lá bệnh vào lúc trời khô ráo, không chạm tay ướt sang cây khỏe.',
      '2. Canh tác: Giảm tưới nước, mở thoáng nhà màng/tán cây để hạ độ ẩm nhanh.',
      '3. Dinh dưỡng: Hạn chế đạm, bổ sung Canxi và Kali giúp cứng thành tế bào.',
      '4. Hóa học an toàn: Liên hệ kỹ thuật viên BVTV chọn thuốc đặc trị nhóm nấm giả (Oomycetes) và tuân thủ PHI.',
    ],
    typicalPhiDays: 10,
  },
  {
    name: 'Bệnh héo xanh vi khuẩn',
    category: 'BacterialDisease',
    incidentType: 'Disease',
    crops: ['Cà chua', 'Ớt', 'Khoai tây', 'Lạc', 'Gừng'],
    favorableWeather: 'Đất úng nước, pH đất thấp (chua), nhiệt độ cao 28–35°C.',
    symptoms: 'Cây héo rũ đột ngột buổi trưa khi lá vẫn còn xanh; cắt ngang gốc ngâm nước trong thấy dòng dịch sữa đục.',
    economicThreshold: 'Không có thuốc chữa khỏi cây đã héo — cần nhổ bỏ cách ly ngay khi phát hiện cây đầu tiên!',
    prevention: 'Luân canh khác họ cây trồng, bón vôi nâng pH đất (6.0–6.8) và chống ngập úng.',
    ipmSteps: [
      '1. Cách ly tức thì: Nhổ bỏ cả cây lẫn đất quanh rễ đem tiêu hủy, rắc vôi bột vào hố vừa nhổ.',
      '2. Ngăn lây lan: Khử trùng kéo/cuốc bằng cồn, không để nước tưới chảy tràn từ luống bệnh sang luống khỏe.',
      '3. Cải tạo đất: Kiểm tra pH đất, bón vôi nông nghiệp và tưới chế phẩm sinh học đối kháng vùng rễ các cây kế cận.',
      '4. Dài hạn: Luân canh sang lúa nước hoặc ngô/hành ở vụ tiếp theo để cắt nguồn vi khuẩn trong đất.',
    ],
    typicalPhiDays: 0,
  },
  {
    name: 'Thối rễ / Chết nhanh',
    category: 'FungalDisease',
    incidentType: 'Disease',
    crops: ['Sầu riêng', 'Tiêu', 'Cà phê', 'Cây có múi', 'Rau màu'],
    favorableWeather: 'Mưa lớn kéo dài, độ ẩm đất > 80%, đất bí chặt kém thoát nước.',
    symptoms: 'Lá vàng dần từ gốc lên, cây chậm lớn, cổ rễ thâm nâu, vỏ rễ tuột khi nhổ kiểm tra.',
    economicThreshold: 'Khi độ ẩm đất bão hòa kéo dài hoặc cây bắt đầu vàng lá không hồi phục sau tưới.',
    prevention: 'Xẻ rãnh thoát nước sâu, bón phân hữu cơ hoai mục ủ nấm Trichoderma định kỳ.',
    ipmSteps: [
      '1. Thoát nước: Khơi thông rãnh thoát nước ngay, tạm dừng mọi lịch tưới tự động.',
      '2. Xới gốc nhẹ: Làm tơi lớp đất mặt giúp rễ hô hấp (tránh làm đứt rễ lớn).',
      '3. Sinh học: Tưới đẫm gốc chế phẩm Trichoderma + phân hữu cơ vi sinh sau khi đất ráo.',
      '4. Hóa học an toàn: Trường hợp nặng, tham khảo chuyên gia BVTV tưới thuốc nấm vùng rễ và theo dõi phục hồi.',
    ],
    typicalPhiDays: 14,
  },
  {
    name: 'Bệnh khảm lá / Xoăn đọt (Virus)',
    category: 'ViralDisease',
    incidentType: 'Disease',
    crops: ['Ớt', 'Cà chua', 'Dưa', 'Đu đủ', 'Sắn'],
    favorableWeather: 'Có nhiều côn trùng môi giới (rệp muội, bọ phấn trắng, bọ trĩ) hoạt động.',
    symptoms: 'Lá loang lổ xanh vàng không đều, nhăn nheo, cây chùn ngọn và đậu quả kém.',
    economicThreshold: 'Bệnh virus không chữa được — cần loại bỏ cây nặng và chặn ngay côn trùng truyền bệnh.',
    prevention: 'Dùng giống sạch bệnh, che lưới ngăn côn trùng giai đoạn vườn ươm và rửa tay/dụng cụ.',
    ipmSteps: [
      '1. Loại bỏ nguồn bệnh: Nhổ bỏ sớm các cây bị nặng ở giai đoạn nhỏ để tránh lây cả ruộng.',
      '2. Chặn môi giới: Kiểm soát ngay bọ phấn trắng, rệp muội và bọ trĩ bằng bẫy dính vàng.',
      '3. Vệ sinh dụng cụ: Không hút thuốc lá rồi chạm vào cây; khử trùng kéo tỉa giữa các cây.',
      '4. Tăng sức cây: Bổ sung vi lượng cân đối cho các cây khỏe xung quanh.',
    ],
    typicalPhiDays: 0,
  },
  {
    name: 'Thiếu dinh dưỡng / Stress sinh lý',
    category: 'Nutrition',
    incidentType: 'Nutrition',
    crops: ['Tất cả cây trồng'],
    favorableWeather: 'Đất quá chua/kiềm (pH lệch chuẩn), mưa rửa trôi phân hoặc tưới thiếu/thừa nước.',
    symptoms: 'Lá vàng đều (thiếu Đạm), cháy mép lá (thiếu Kali), vàng gân lá non (thiếu Sắt/Magie), không thấy côn trùng hay đốm nấm.',
    economicThreshold: 'Khi triệu chứng xuất hiện đồng loạt trên diện rộng theo vùng đất thay vì loang từ 1 ổ nhỏ.',
    prevention: 'Kiểm tra độ pH đất định kỳ (5.8–6.8) để cây hấp thu tốt phân bón.',
    ipmSteps: [
      '1. Kiểm tra pH & ẩm đất: Xem ngay biểu đồ cảm biến pH và độ ẩm đất trên SmartFarm.',
      '2. Phân biệt rõ: Đảm bảo không nhầm với bệnh virus hoặc thối rễ trước khi bón phân.',
      '3. Điều chỉnh đất: Bón vôi nếu pH < 5.5 hoặc tăng hữu cơ hoai mục để giữ dinh dưỡng.',
      '4. Bổ sung cân đối: Bón bổ sung đúng nguyên tố thiếu theo liều khuyến cáo cho từng giai đoạn cây.',
    ],
    typicalPhiDays: 0,
  },
]
