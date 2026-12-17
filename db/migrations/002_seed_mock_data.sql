-- ============================================================================
-- Migration 002: Seed Mock Data from client/src/data/seedData.ts & authMockData.ts
-- ============================================================================

BEGIN;

-- 1. Anchor Zones
INSERT INTO anchor_zones (id, label, lat, lng) VALUES
  ('zone-bach-khoa-hn', 'Đại học Bách khoa Hà Nội', 21.0056, 105.8431),
  ('zone-dong-da-hn', 'Chùa Bộc - Thái Hà (Đống Đa)', 21.0091, 105.8286),
  ('zone-cau-giay-hn', 'Xuân Thủy - Cầu Giấy', 21.0368, 105.7825),
  ('zone-hoan-kiem-hn', 'Hồ Gươm - Phố Cổ (Hoàn Kiếm)', 21.0285, 105.8542)
ON CONFLICT (id) DO NOTHING;

-- 2. Users (Demo accounts + Peer reviewers/commenters)
-- Lưu ý: password_hash bên dưới là placeholder cho môi trường dev/mock; khi deploy cần hash bằng bcrypt/argon2.
INSERT INTO users (
  id, email, password_hash, full_name, phone, university, major, year_label,
  skills, bio, reputation_points, verified_student, anchor_zone_id
) VALUES
  (
    'student-1',
    'minhanh@hcmut.edu.vn',
    '$2b$10$mockhash12345678901234567890123456789012345678901234',
    'Nguyễn Minh Anh',
    '0912 345 678',
    'ĐH Khoa học Tự nhiên - ĐHQG TP.HCM',
    'Công nghệ thông tin',
    'Sinh viên năm 3',
    ARRAY['Giao tiếp tiếng Anh', 'Pha chế cơ bản', 'Tin học văn phòng', 'Quản lý thu ngân'],
    'Sinh viên năm 3 sống tại KTX Khu B ĐHQG. Tìm việc part-time buổi chiều/tối hoặc cuối tuần, ưu tiên môi trường minh bạch hợp đồng.',
    125,
    TRUE,
    'zone-bach-khoa-hn'
  ),
  (
    'student-2',
    'hoangnam@ueh.edu.vn',
    '$2b$10$mockhash12345678901234567890123456789012345678901234',
    'Trần Hoàng Nam',
    '0912345678',
    'ĐH Kinh tế TP.HCM (UEH)',
    'Quản trị Kinh doanh',
    'Năm 2',
    ARRAY[]::TEXT[],
    '',
    0,
    TRUE,
    'zone-bach-khoa-hn'
  ),
  (
    'peer-bao',
    'giabao.peer@hcmut.edu.vn',
    '$2b$10$mockhash12345678901234567890123456789012345678901234',
    'Trần Gia Bảo',
    '0903000101',
    'ĐH Bách Khoa - ĐHQG TP.HCM',
    'Kỹ thuật Hóa học',
    'Năm 3',
    ARRAY['Pha chế', 'POS'],
    '',
    185,
    TRUE,
    'zone-bach-khoa-hn'
  ),
  (
    'peer-huy',
    'quochuy.peer@hcmute.edu.vn',
    '$2b$10$mockhash12345678901234567890123456789012345678901234',
    'Phạm Quốc Huy',
    '0903000102',
    'ĐH Sư phạm Kỹ thuật TP.HCM',
    'Cơ khí',
    'Năm 2',
    ARRAY[]::TEXT[],
    '',
    120,
    TRUE,
    'zone-bach-khoa-hn'
  ),
  (
    'peer-ngan',
    'kimngan.peer@hcmussh.edu.vn',
    '$2b$10$mockhash12345678901234567890123456789012345678901234',
    'Võ Kim Ngân',
    '0903000103',
    'ĐH KHXH&NV - ĐHQG TP.HCM',
    'Báo chí',
    'Năm 3',
    ARRAY[]::TEXT[],
    '',
    140,
    TRUE,
    'zone-dong-da-hn'
  ),
  (
    'peer-tuan',
    'anhtuan.peer@hcmuaf.edu.vn',
    '$2b$10$mockhash12345678901234567890123456789012345678901234',
    'Đặng Anh Tuấn',
    '0903000104',
    'ĐH Nông Lâm TP.HCM',
    'Công nghệ thực phẩm',
    'Năm 2',
    ARRAY[]::TEXT[],
    '',
    40,
    TRUE,
    'zone-bach-khoa-hn'
  ),
  (
    'peer-linh',
    'ngoclinh.peer@ftu.edu.vn',
    '$2b$10$mockhash12345678901234567890123456789012345678901234',
    'Nguyễn Ngọc Linh',
    '0903000105',
    'ĐH Ngoại thương CS2',
    'Kinh tế đối ngoại',
    'Năm 3',
    ARRAY['IELTS 7.0', 'Trợ giảng'],
    '',
    95,
    TRUE,
    'zone-dong-da-hn'
  ),
  (
    'peer-nam',
    'nhatnam.peer@uit.edu.vn',
    '$2b$10$mockhash12345678901234567890123456789012345678901234',
    'Hoàng Nhật Nam',
    '0903000106',
    'ĐH Công nghệ Thông tin - ĐHQG TP.HCM',
    'Kỹ thuật phần mềm',
    'Năm 3',
    ARRAY[]::TEXT[],
    '',
    160,
    TRUE,
    'zone-bach-khoa-hn'
  ),
  (
    'peer-duyen',
    'myduyen.peer@uel.edu.vn',
    '$2b$10$mockhash12345678901234567890123456789012345678901234',
    'Trần Thị Mỹ Duyên',
    '0903000107',
    'ĐH Kinh tế - Luật - ĐHQG TP.HCM',
    'Tài chính',
    'Năm 2',
    ARRAY[]::TEXT[],
    '',
    110,
    TRUE,
    'zone-bach-khoa-hn'
  ),
  (
    'peer-khoi',
    'minhkhoi.peer@ut.edu.vn',
    '$2b$10$mockhash12345678901234567890123456789012345678901234',
    'Lê Minh Khôi',
    '0903000108',
    'ĐH Giao thông Vận tải TP.HCM',
    'Logistics',
    'Năm 2',
    ARRAY[]::TEXT[],
    '',
    75,
    TRUE,
    'zone-bach-khoa-hn'
  ),
  (
    'peer-vy',
    'thaovy.peer@uel.edu.vn',
    '$2b$10$mockhash12345678901234567890123456789012345678901234',
    'Lê Thảo Vy',
    '0903000109',
    'ĐH Kinh tế - Luật',
    'Luật kinh tế',
    'Năm 2',
    ARRAY[]::TEXT[],
    '',
    30,
    TRUE,
    'zone-bach-khoa-hn'
  )
ON CONFLICT (id) DO NOTHING;

-- 3. User Busy Slots (Lịch bận mẫu của student-1)
INSERT INTO user_busy_slots (user_id, weekday, hour_slot) VALUES
  ('student-1', 'mon', 7), ('student-1', 'mon', 8), ('student-1', 'mon', 9), ('student-1', 'mon', 10),
  ('student-1', 'tue', 13), ('student-1', 'tue', 14), ('student-1', 'tue', 15), ('student-1', 'tue', 16),
  ('student-1', 'wed', 7), ('student-1', 'wed', 8), ('student-1', 'wed', 9), ('student-1', 'wed', 10),
  ('student-1', 'thu', 13), ('student-1', 'thu', 14), ('student-1', 'thu', 15),
  ('student-1', 'fri', 7), ('student-1', 'fri', 8), ('student-1', 'fri', 9)
ON CONFLICT DO NOTHING;

-- 4. Companies (17 cơ sở tuyển dụng)
INSERT INTO companies (
  id, name, category, address, district, lat, lng,
  trust_score, review_count, map_verified,
  business_license_code, business_license_verified, warning_flag, video_preview
) VALUES
  (
    'comp-highlands', 'Highlands Coffee - Tạ Quang Bửu', 'F&B / Cà phê',
    '1 Tạ Quang Bửu, phường Bách Khoa, quận Hai Bà Trưng, Hà Nội', 'Hai Bà Trưng',
    21.0063, 105.8461, 4.70, 28, TRUE, '0312948571', TRUE, NULL,
    '{"title":"Một ca làm Barista part-time tại Highlands Tạ Quang Bửu","durationLabel":"01:15","thumbnailUrl":"https://images.unsplash.com/photo-1442512595331-e89e73853f31?auto=format&fit=crop&w=800&q=80","summary":"Clip quay bởi bạn Trần Gia Bảo (đã làm 8 tháng): quy trình bàn giao ca, máy POS, và khu vực để đồ cá nhân có khóa riêng cho nhân viên."}'::JSONB
  ),
  (
    'comp-circlek', 'Circle K - Tạ Quang Bửu', 'Cửa hàng tiện lợi',
    '112 Tạ Quang Bửu, phường Bách Khoa, quận Hai Bà Trưng, Hà Nội', 'Hai Bà Trưng',
    21.0024, 105.8466, 4.40, 19, TRUE, '0311874209', TRUE, NULL, NULL
  ),
  (
    'comp-cachep', 'Nhà sách Cá Chép - Thái Hà', 'Bán lẻ / Nhà sách',
    '115 Thái Hà, phường Trung Liệt, quận Đống Đa, Hà Nội', 'Đống Đa',
    21.0124, 105.8226, 4.80, 34, TRUE, '0309451120', TRUE, NULL,
    '{"title":"Tour không gian làm việc & hướng dẫn sắp xếp đầu sách","durationLabel":"00:58","thumbnailUrl":"https://images.unsplash.com/photo-1507842217343-583bb7270b66?auto=format&fit=crop&w=800&q=80","summary":"Quản lý thân thiện, hỗ trợ đổi ca linh hoạt mùa thi học kỳ, trả lương chuyển khoản đúng ngày 05 hàng tháng."}'::JSONB
  ),
  (
    'comp-horizon', 'Anh ngữ Horizon - Chùa Bộc', 'Giáo dục / Trợ giảng',
    '95 Chùa Bộc, phường Quang Trung, quận Đống Đa, Hà Nội', 'Đống Đa',
    21.0078, 105.8294, 4.60, 22, TRUE, '0314782311', TRUE, NULL, NULL
  ),
  (
    'comp-coopxtra', 'Co.opXtra - Trương Định', 'Siêu thị / Kho vận nhẹ',
    '460 Trương Định, phường Tân Mai, quận Hoàng Mai, Hà Nội', 'Hoàng Mai',
    20.9862, 105.8465, 4.50, 15, TRUE, '0301170922', TRUE, NULL, NULL
  ),
  (
    'comp-maytea', 'Trà Sữa Mây - Phạm Ngọc Thạch', 'F&B / Trà sữa',
    '84 Phạm Ngọc Thạch, phường Trung Tự, quận Đống Đa, Hà Nội', 'Đống Đa',
    21.0085, 105.8339, 3.90, 9, TRUE, NULL, FALSE, NULL, NULL
  ),
  (
    'comp-anhduong', 'Cơ sở Sự kiện & Đóng gói Ánh Dương', 'CTV Sự kiện / Thời vụ',
    'Ngõ 190 Giải Phóng, phường Phương Liệt, quận Thanh Xuân, Hà Nội', 'Thanh Xuân',
    20.9924, 105.8406, 2.10, 11, FALSE, NULL, FALSE,
    'Có báo cáo từ cộng đồng về yêu cầu đóng phí đồng phục 450.000đ trước khi nhận việc.', NULL
  ),
  (
    'comp-hust-dacoffee', 'Da Coffee - Đại Cồ Việt', 'F&B / Cà phê',
    '75 Đại Cồ Việt, phường Bách Khoa, quận Hai Bà Trưng, Hà Nội', 'Hai Bà Trưng',
    21.0074, 105.8456, 4.50, 17, TRUE, '0109842716', TRUE, NULL, NULL
  ),
  (
    'comp-hust-brewlab', 'Brew Lab Coffee - Tạ Quang Bửu', 'F&B / Cà phê',
    '36 Tạ Quang Bửu, phường Bách Khoa, quận Hai Bà Trưng, Hà Nội', 'Hai Bà Trưng',
    21.0046, 105.8467, 4.30, 12, TRUE, '0109216384', TRUE, NULL, NULL
  ),
  (
    'comp-hust-circlek-lenghi', 'Circle K - Lê Thanh Nghị', 'Cửa hàng tiện lợi',
    '101 Lê Thanh Nghị, phường Đồng Tâm, quận Hai Bà Trưng, Hà Nội', 'Hai Bà Trưng',
    21.0014, 105.8458, 4.40, 21, TRUE, '0101732668', TRUE, NULL, NULL
  ),
  (
    'comp-hust-comtam', 'Cơm tấm Mộc - Trần Đại Nghĩa', 'F&B / Cơm văn phòng',
    '15 Trần Đại Nghĩa, phường Bách Khoa, quận Hai Bà Trưng, Hà Nội', 'Hai Bà Trưng',
    21.0052, 105.8453, 4.10, 9, TRUE, '0108561937', TRUE, NULL, NULL
  ),
  (
    'comp-hust-winmart-bachmai', 'WinMart+ - Bạch Mai', 'Cửa hàng tiện lợi',
    '42 Bạch Mai, phường Cầu Dền, quận Hai Bà Trưng, Hà Nội', 'Hai Bà Trưng',
    21.0049, 105.8513, 4.20, 14, TRUE, '0104918404', TRUE, NULL, NULL
  ),
  (
    'comp-hust-bakery-giaiphong', 'Bếp Nhỏ Bakery - Giải Phóng', 'F&B / Bánh ngọt',
    '128 Giải Phóng, phường Phương Mai, quận Đống Đa, Hà Nội', 'Đống Đa',
    21.0018, 105.8414, 4.60, 16, TRUE, '0107985123', TRUE, NULL, NULL
  ),
  (
    'comp-hust-english-dai-co-viet', 'Horizon English - Đại Cồ Việt', 'Giáo dục / Trợ giảng',
    '22 Đại Cồ Việt, phường Lê Đại Hành, quận Hai Bà Trưng, Hà Nội', 'Hai Bà Trưng',
    21.0081, 105.8486, 4.70, 19, TRUE, '0107439218', TRUE, NULL, NULL
  ),
  (
    'comp-hust-tea-taquangbuu', 'Mây Tea & Topping - Tạ Quang Bửu', 'F&B / Trà sữa',
    '9 Tạ Quang Bửu, phường Bách Khoa, quận Hai Bà Trưng, Hà Nội', 'Hai Bà Trưng',
    21.0059, 105.8464, 4.00, 11, TRUE, '0109027451', TRUE, NULL, NULL
  ),
  (
    'comp-hust-book-lenghi', 'Nhà sách Sinh viên - Lê Thanh Nghị', 'Bán lẻ / Văn phòng phẩm',
    '66 Lê Thanh Nghị, phường Đồng Tâm, quận Hai Bà Trưng, Hà Nội', 'Hai Bà Trưng',
    21.0021, 105.8476, 4.50, 13, TRUE, '0106672845', TRUE, NULL, NULL
  ),
  (
    'comp-hust-cinema-xadan', 'Lumi Cinema - Xã Đàn', 'Giải trí / Rạp phim',
    '29 Xã Đàn, phường Phương Liên, quận Đống Đa, Hà Nội', 'Đống Đa',
    21.0094, 105.8384, 4.30, 18, TRUE, '0108893142', TRUE, NULL, NULL
  )
ON CONFLICT (id) DO NOTHING;

-- 5. Company Photos
INSERT INTO company_photos (id, company_id, url, caption, sort_order) VALUES
  ('ph-1', 'comp-highlands', 'https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?auto=format&fit=crop&w=800&q=80', 'Quầy pha chế và khu vực phục vụ sinh viên', 1),
  ('ph-2', 'comp-highlands', 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=800&q=80', 'Không gian ca tối thoáng và sạch sẽ', 2),
  ('ph-3', 'comp-circlek', 'https://images.unsplash.com/photo-1604719312566-8912e9227c6a?auto=format&fit=crop&w=800&q=80', 'Quầy thu ngân và kệ hàng mới sắp xếp', 1),
  ('ph-4', 'comp-cachep', 'https://images.unsplash.com/photo-1521587760476-6c12a4b040da?auto=format&fit=crop&w=800&q=80', 'Khu trưng bày sách tầng 2', 1),
  ('ph-5', 'comp-horizon', 'https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=800&q=80', 'Phòng học giao tiếp nhóm nhỏ 12 học viên', 1),
  ('ph-6', 'comp-coopxtra', 'https://images.unsplash.com/photo-1578916171728-46686eac8d58?auto=format&fit=crop&w=800&q=80', 'Khu vực đóng gói đơn hàng online', 1),
  ('ph-7', 'comp-maytea', 'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?auto=format&fit=crop&w=800&q=80', 'Quầy order tại chi nhánh Đống Đa', 1)
ON CONFLICT (id) DO NOTHING;

-- 6. Jobs (19 tin tuyển dụng từ seedData.ts)
INSERT INTO jobs (
  id, company_id, created_by_user_id, dedupe_key, title, hourly_wage_vnd, pay_cycle, description,
  has_written_contract, deposit_required, hold_id_card, probation_note, source_name, status,
  posted_at, updated_at, expires_at
) VALUES
  (
    'job-highlands-1', 'comp-highlands', NULL, 'highlands-nvh-barista',
    'Barista & Phục vụ Part-time (Linh hoạt theo TKB)', 32000, 'Chuyển khoản mùng 10 hàng tháng',
    'Pha chế thức uống theo công thức chuẩn, hỗ trợ order tại quầy và giữ vệ sinh khu vực làm việc. Được đào tạo có hưởng lương 100%.',
    TRUE, FALSE, FALSE, 'Thử việc 14 ngày, hưởng 100% lương cơ bản + phụ cấp gửi xe.',
    'Fanpage Chính thức Highlands', 'new',
    NOW() - INTERVAL '8 hours', NOW() - INTERVAL '2 hours', NOW() + INTERVAL '240 hours'
  ),
  (
    'job-highlands-dup', 'comp-highlands', NULL, 'highlands-nvh-barista',
    'Highlands Nhà Văn Hóa SV tuyển Barista gấp', 32000, 'Chuyển khoản mùng 10 hàng tháng',
    'Tuyển nhân viên pha chế tại Nhà Văn Hóa Sinh Viên.',
    TRUE, FALSE, FALSE, 'Thử việc 14 ngày, hưởng 100% lương.',
    'Facebook Group Việc làm ĐHQG', 'new',
    NOW() - INTERVAL '12 hours', NOW() - INTERVAL '6 hours', NOW() + INTERVAL '240 hours'
  ),
  (
    'job-circlek-1', 'comp-circlek', NULL, 'circlek-vvn-cashier',
    'Nhân viên Bán hàng & Thu ngân Ca Chiều/Tối', 30000, 'Trả lương 2 lần/tháng (ngày 05 & 20)',
    'Thanh toán POS, châm hàng lên kệ, chế biến đồ ăn nhanh tại quầy. Không yêu cầu kinh nghiệm trước.',
    TRUE, FALSE, FALSE, 'Ký hợp đồng lao động part-time từ ngày đầu, cấp miễn phí 2 áo đồng phục.',
    'Cổng tuyển dụng Circle K', 'urgent',
    NOW() - INTERVAL '24 hours', NOW() - INTERVAL '4 hours', NOW() + INTERVAL '168 hours'
  ),
  (
    'job-circlek-dup', 'comp-circlek', NULL, 'circlek-vvn-cashier',
    'Circle K Võ Văn Ngân tìm bạn đứng quầy', 30000, '2 lần/tháng',
    'Tuyển thu ngân ca cuối tuần.',
    TRUE, FALSE, FALSE, 'Không cần đặt cọc.',
    'Chợ Tốt Việc Làm', 'urgent',
    NOW() - INTERVAL '26 hours', NOW() - INTERVAL '10 hours', NOW() + INTERVAL '168 hours'
  ),
  (
    'job-coop-1', 'comp-coopxtra', NULL, 'coopxtra-linhtrung-packer',
    'Cộng tác viên Soạn & Đóng gói Đơn Online', 34000, 'Chuyển khoản hàng tuần vào thứ 6',
    'Nhận đơn trên máy quét mã vạch, soạn hàng tiêu dùng trong siêu thị mát mẻ và bàn giao cho shipper.',
    TRUE, FALSE, FALSE, 'Ký cam kết thời vụ rõ ràng, được nghỉ tối đa 2 ngày báo trước khi thi.',
    'Website Saigon Co.op', 'new',
    NOW() - INTERVAL '48 hours', NOW() - INTERVAL '1 hour', NOW() + INTERVAL '192 hours'
  ),
  (
    'job-horizon-1', 'comp-horizon', NULL, 'horizon-bx-ta',
    'Trợ giảng Tiếng Anh Giao Tiếp (IELTS >= 6.0)', 55000, 'Chuyển khoản ngày 05 hàng tháng',
    'Hỗ trợ giảng viên nước ngoài trên lớp, chấm bài tập ngắn và kèm từ vựng cho học viên thiếu nhi/sinh viên.',
    TRUE, FALSE, FALSE, 'Dự giờ 2 buổi có phụ cấp 100.000đ/buổi trước khi nhận lớp chính thức.',
    'Cộng đồng Sinh viên chia sẻ', 'new',
    NOW() - INTERVAL '5 hours', NOW() - INTERVAL '5 hours', NOW() + INTERVAL '300 hours'
  ),
  (
    'job-cachep-1', 'comp-cachep', NULL, 'cachep-q3-staff',
    'Nhân viên Tư vấn Sách & Văn phòng phẩm', 35000, 'Chuyển khoản ngày 05 hàng tháng',
    'Giới thiệu đầu sách cho khách hàng, kiểm kê và trưng bày kệ sách mới. Môi trường yên tĩnh, phù hợp sinh viên.',
    TRUE, FALSE, FALSE, 'Ký hợp đồng part-time 6 tháng, thưởng KPI cuối quý.',
    'Fanpage Nhà sách Cá Chép', 'urgent',
    NOW() - INTERVAL '96 hours', NOW() - INTERVAL '12 hours', NOW() + INTERVAL '18 hours'
  ),
  (
    'job-maytea-1', 'comp-maytea', NULL, 'maytea-d2-server',
    'Nhân viên Phục vụ Quán Trà Sữa Ca Tối', 27000, 'Nhận tiền mặt hoặc chuyển khoản cuối tuần',
    'Bưng đồ uống, dọn bàn và hỗ trợ khách gửi xe trước quán.',
    FALSE, FALSE, FALSE, 'Thỏa thuận miệng 3 ngày đầu (22.000đ/h), chính thức 27.000đ/h.',
    'Facebook Group Bình Thạnh', 'urgent',
    NOW() - INTERVAL '18 hours', NOW() - INTERVAL '18 hours', NOW() + INTERVAL '120 hours'
  ),
  (
    'job-anhduong-1', 'comp-anhduong', NULL, 'anhduong-ctv-event',
    'CTV Đóng gói Quà Tết & Chạy Sự Kiện Lương Cao', 65000, 'Trả theo đợt sự kiện',
    'Đóng gói sản phẩm mẫu và phát quà tại trung tâm thương mại. Phỏng vấn nhận việc ngay.',
    FALSE, TRUE, FALSE, 'Yêu cầu đóng trước 450.000đ tiền đồng phục & thẻ ra vào.',
    'Tin tổng hợp mạng xã hội', 'urgent',
    NOW() - INTERVAL '30 hours', NOW() - INTERVAL '30 hours', NOW() + INTERVAL '36 hours'
  ),
  (
    'job-expired-demo', 'comp-highlands', NULL, 'expired-demo-job',
    'Tin tuyển dụng đã hết hạn (phải tự động ẩn)', 28000, 'Hàng tháng',
    'Tin mẫu đã quá hạn để kiểm tra bộ lọc tự động ẩn.',
    TRUE, FALSE, FALSE, 'Đã kết thúc đợt tuyển.',
    'Facebook Group', 'expired',
    NOW() - INTERVAL '240 hours', NOW() - INTERVAL '240 hours', NOW() - INTERVAL '12 hours'
  ),
  (
    'job-hust-dacoffee-barista', 'comp-hust-dacoffee', NULL, 'hust-dacoffee-barista',
    'Barista & Thu ngân Ca Sáng/Cuối tuần', 30000, 'Chuyển khoản ngày 10 hàng tháng',
    'Pha chế đồ uống, nhận order và hỗ trợ chuẩn bị quầy. Có đào tạo công thức, ưu tiên sinh viên quanh Bách Khoa.',
    TRUE, FALSE, FALSE, 'Thử việc 7 ngày hưởng đủ lương, hỗ trợ gửi xe theo ca.',
    'Fanpage Da Coffee - Đại Cồ Việt', 'new',
    NOW() - INTERVAL '10 hours', NOW() - INTERVAL '4 hours', NOW() + INTERVAL '240 hours'
  ),
  (
    'job-hust-brewlab-server', 'comp-hust-brewlab', NULL, 'hust-brewlab-server',
    'Nhân viên Phục vụ Quán Cà phê Ca Tối', 28000, 'Thanh toán chuyển khoản vào thứ 6 hàng tuần',
    'Đón khách, phục vụ đồ uống, dọn bàn và hỗ trợ đóng cửa quán. Lịch làm có thể đổi theo lịch học.',
    TRUE, FALSE, FALSE, 'Thử việc 3 ca có hướng dẫn, không thu phí đồng phục.',
    'Cộng đồng sinh viên Bách Khoa', 'new',
    NOW() - INTERVAL '22 hours', NOW() - INTERVAL '3 hours', NOW() + INTERVAL '216 hours'
  ),
  (
    'job-hust-circlek-cashier', 'comp-hust-circlek-lenghi', NULL, 'hust-circlek-lenghi-cashier',
    'Thu ngân & Bán hàng Ca Chiều/Tối', 32000, 'Trả lương 2 lần/tháng vào ngày 05 và 20',
    'Thanh toán POS, bổ sung hàng lên kệ và chuẩn bị đồ ăn nhanh. Không yêu cầu kinh nghiệm, được cấp đồng phục.',
    TRUE, FALSE, FALSE, 'Ký hợp đồng part-time, có phụ cấp ca tối và đào tạo tại cửa hàng.',
    'Cổng tuyển dụng Circle K', 'urgent',
    NOW() - INTERVAL '16 hours', NOW() - INTERVAL '5 hours', NOW() + INTERVAL '168 hours'
  ),
  (
    'job-hust-comtam-server', 'comp-hust-comtam', NULL, 'hust-comtam-moc-server',
    'Nhân viên Phục vụ Quán Cơm Ca Trưa', 26000, 'Thanh toán vào cuối mỗi tuần',
    'Đón khách, ghi món, bưng đồ và giữ khu vực ăn uống sạch sẽ. Phù hợp sinh viên học gần Đại Cồ Việt.',
    FALSE, FALSE, FALSE, 'Thử việc 2 buổi có người hướng dẫn, hỗ trợ một suất cơm mỗi ca.',
    'Bảng tin việc làm quanh Bách Khoa', 'new',
    NOW() - INTERVAL '7 hours', NOW() - INTERVAL '7 hours', NOW() + INTERVAL '180 hours'
  ),
  (
    'job-hust-winmart-cashier', 'comp-hust-winmart-bachmai', NULL, 'hust-winmart-bachmai-cashier',
    'Cộng tác viên Bán hàng & Sắp xếp Kệ', 29000, 'Chuyển khoản ngày 15 hàng tháng',
    'Tư vấn sản phẩm, kiểm kê tồn kho và sắp xếp kệ hàng. Ca làm cố định, đăng ký tối thiểu 4 ca mỗi tuần.',
    TRUE, FALSE, FALSE, 'Đào tạo nghiệp vụ bán lẻ có hưởng lương, không yêu cầu kinh nghiệm.',
    'Website WinMart+', 'new',
    NOW() - INTERVAL '30 hours', NOW() - INTERVAL '8 hours', NOW() + INTERVAL '264 hours'
  ),
  (
    'job-hust-bakery-sales', 'comp-hust-bakery-giaiphong', NULL, 'hust-bepnho-bakery-sales',
    'Nhân viên Bán bánh & Đóng gói Đơn', 27000, 'Nhận lương vào ngày 05 hàng tháng',
    'Tư vấn bánh, đóng gói đơn mang đi và vệ sinh quầy. Có thể đăng ký ca sáng trước giờ học.',
    TRUE, FALSE, FALSE, 'Thử việc 5 ca, cấp áo tạp dề và hỗ trợ gửi xe.',
    'Fanpage Bếp Nhỏ Bakery', 'new',
    NOW() - INTERVAL '13 hours', NOW() - INTERVAL '13 hours', NOW() + INTERVAL '192 hours'
  ),
  (
    'job-hust-english-ta', 'comp-hust-english-dai-co-viet', NULL, 'hust-horizon-english-ta',
    'Trợ giảng Tiếng Anh Thiếu nhi (IELTS 6.0+)', 35000, 'Chuyển khoản ngày 10 hàng tháng',
    'Hỗ trợ giáo viên quản lý lớp, sửa bài và hướng dẫn phát âm cho học sinh tiểu học. Có giáo án mẫu.',
    TRUE, FALSE, FALSE, 'Dự giờ 2 buổi có phụ cấp, yêu cầu giao tiếp tiếng Anh tốt.',
    'Cộng đồng trợ giảng Hà Nội', 'new',
    NOW() - INTERVAL '9 hours', NOW() - INTERVAL '2 hours', NOW() + INTERVAL '300 hours'
  ),
  (
    'job-hust-tea-counter', 'comp-hust-tea-taquangbuu', NULL, 'hust-maytea-counter',
    'Nhân viên Pha chế & Order Trà sữa', 30000, 'Trả lương vào thứ 7 hàng tuần',
    'Nhận order, pha chế theo định lượng và bàn giao đồ uống cho khách. Quán đông sinh viên, có phụ cấp doanh số.',
    FALSE, FALSE, FALSE, 'Đào tạo công thức trong 3 ca đầu, không thu phí học việc.',
    'Fanpage Mây Tea & Topping', 'urgent',
    NOW() - INTERVAL '20 hours', NOW() - INTERVAL '6 hours', NOW() + INTERVAL '144 hours'
  ),
  (
    'job-hust-book-sales', 'comp-hust-book-lenghi', NULL, 'hust-studentbook-sales',
    'Nhân viên Tư vấn Sách & Văn phòng phẩm', 28000, 'Chuyển khoản ngày 05 hàng tháng',
    'Tư vấn giáo trình, bán văn phòng phẩm và kiểm kê hàng. Môi trường yên tĩnh, ưu tiên sinh viên yêu sách.',
    TRUE, FALSE, FALSE, 'Hợp đồng part-time 3 tháng, được đổi ca trước lịch thi.',
    'Fanpage Nhà sách Sinh viên', 'new',
    NOW() - INTERVAL '40 hours', NOW() - INTERVAL '11 hours', NOW() + INTERVAL '228 hours'
  ),
  (
    'job-hust-cinema-cashier', 'comp-hust-cinema-xadan', NULL, 'hust-lumicinema-cashier',
    'Nhân viên Soát vé & Quầy Bắp nước', 33000, 'Trả lương vào ngày 15 hàng tháng',
    'Soát vé, hướng dẫn khách vào phòng chiếu và chuẩn bị bắp nước. Có phụ cấp gửi xe sau 22:00.',
    TRUE, FALSE, FALSE, 'Đào tạo nghiệp vụ 2 buổi có lương, đăng ký tối thiểu 3 ca mỗi tuần.',
    'Trang tuyển dụng Lumi Cinema', 'new',
    NOW() - INTERVAL '6 hours', NOW() - INTERVAL '6 hours', NOW() + INTERVAL '204 hours'
  )
ON CONFLICT (id) DO NOTHING;

-- 7. Job Shifts
INSERT INTO job_shifts (id, job_id, label, days, start_hour, end_hour, period) VALUES
  ('sh-hl-1', 'job-highlands-1', 'Ca Tối T2-T4-T6 (17:00 - 21:30)', ARRAY['mon', 'wed', 'fri'], 17, 22, 'evening'),
  ('sh-hl-2', 'job-highlands-1', 'Ca Sáng Cuối tuần T7-CN (07:30 - 12:00)', ARRAY['sat', 'sun'], 8, 12, 'weekend'),
  ('sh-hl-3', 'job-highlands-1', 'Ca Sáng T2-T4 (07:00 - 11:30)', ARRAY['mon', 'wed'], 7, 12, 'morning'),
  ('sh-hl-1-dup', 'job-highlands-dup', 'Ca Tối T2-T4-T6 (17:00 - 21:30)', ARRAY['mon', 'wed', 'fri'], 17, 22, 'evening'),
  ('sh-ck-1', 'job-circlek-1', 'Ca Chiều T3-T5 (14:00 - 18:00)', ARRAY['tue', 'thu'], 14, 18, 'afternoon'),
  ('sh-ck-2', 'job-circlek-1', 'Ca Tối T7-CN (18:00 - 22:00)', ARRAY['sat', 'sun'], 18, 22, 'weekend'),
  ('sh-ck-2-dup', 'job-circlek-dup', 'Ca Tối T7-CN (18:00 - 22:00)', ARRAY['sat', 'sun'], 18, 22, 'weekend'),
  ('sh-co-1', 'job-coop-1', 'Ca Chiều T2-T4-T6 (13:00 - 17:00)', ARRAY['mon', 'wed', 'fri'], 13, 17, 'afternoon'),
  ('sh-co-2', 'job-coop-1', 'Ca Chiều Cuối tuần T7-CN (13:00 - 17:00)', ARRAY['sat', 'sun'], 13, 17, 'weekend'),
  ('sh-hz-1', 'job-horizon-1', 'Ca Tối T3-T5 (18:00 - 21:00)', ARRAY['tue', 'thu'], 18, 21, 'evening'),
  ('sh-hz-2', 'job-horizon-1', 'Ca Sáng T7-CN (08:00 - 11:30)', ARRAY['sat', 'sun'], 8, 12, 'weekend'),
  ('sh-cc-1', 'job-cachep-1', 'Ca Tối T2-T4-T6 (17:30 - 21:30)', ARRAY['mon', 'wed', 'fri'], 18, 22, 'evening'),
  ('sh-cc-2', 'job-cachep-1', 'Ca Chiều T7-CN (13:30 - 17:30)', ARRAY['sat', 'sun'], 14, 18, 'weekend'),
  ('sh-mt-1', 'job-maytea-1', 'Ca Tối T3-T5-CN (18:00 - 22:00)', ARRAY['tue', 'thu', 'sun'], 18, 22, 'evening'),
  ('sh-ad-1', 'job-anhduong-1', 'Ca Tối Linh hoạt (18:00 - 21:00)', ARRAY['mon', 'wed', 'fri'], 18, 21, 'evening'),
  ('sh-exp-1', 'job-expired-demo', 'Ca Tối T7 (18:00 - 21:00)', ARRAY['sat'], 18, 21, 'weekend'),
  ('sh-hust-dacoffee-1', 'job-hust-dacoffee-barista', 'Ca Sáng T2-T4-T6 (07:00 - 11:00)', ARRAY['mon', 'wed', 'fri'], 7, 11, 'morning'),
  ('sh-hust-dacoffee-2', 'job-hust-dacoffee-barista', 'Ca Cuối tuần T7-CN (08:00 - 13:00)', ARRAY['sat', 'sun'], 8, 13, 'weekend'),
  ('sh-hust-brewlab-1', 'job-hust-brewlab-server', 'Ca Tối T2-T4-T6 (17:30 - 22:00)', ARRAY['mon', 'wed', 'fri'], 18, 22, 'evening'),
  ('sh-hust-brewlab-2', 'job-hust-brewlab-server', 'Ca Chiều T7-CN (13:00 - 17:00)', ARRAY['sat', 'sun'], 13, 17, 'weekend'),
  ('sh-hust-circlek-1', 'job-hust-circlek-cashier', 'Ca Chiều T2-T5 (14:00 - 18:00)', ARRAY['mon', 'tue', 'thu'], 14, 18, 'afternoon'),
  ('sh-hust-circlek-2', 'job-hust-circlek-cashier', 'Ca Tối T6-CN (18:00 - 22:00)', ARRAY['fri', 'sat', 'sun'], 18, 22, 'evening'),
  ('sh-hust-comtam-1', 'job-hust-comtam-server', 'Ca Trưa T2-T6 (10:30 - 14:00)', ARRAY['mon', 'tue', 'wed', 'thu', 'fri'], 11, 14, 'morning'),
  ('sh-hust-comtam-2', 'job-hust-comtam-server', 'Ca Tối T3-T5 (17:00 - 21:00)', ARRAY['tue', 'thu'], 17, 21, 'evening'),
  ('sh-hust-winmart-1', 'job-hust-winmart-cashier', 'Ca Chiều T2-T4-T6 (13:30 - 17:30)', ARRAY['mon', 'wed', 'fri'], 14, 18, 'afternoon'),
  ('sh-hust-winmart-2', 'job-hust-winmart-cashier', 'Ca Sáng Cuối tuần (08:00 - 12:00)', ARRAY['sat', 'sun'], 8, 12, 'weekend'),
  ('sh-hust-bakery-1', 'job-hust-bakery-sales', 'Ca Sáng T2-T6 (06:30 - 10:30)', ARRAY['mon', 'tue', 'wed', 'thu', 'fri'], 7, 11, 'morning'),
  ('sh-hust-bakery-2', 'job-hust-bakery-sales', 'Ca Tối T3-T5-T7 (17:00 - 21:00)', ARRAY['tue', 'thu', 'sat'], 17, 21, 'evening'),
  ('sh-hust-english-1', 'job-hust-english-ta', 'Ca Tối T2-T4 (18:00 - 21:00)', ARRAY['mon', 'wed'], 18, 21, 'evening'),
  ('sh-hust-english-2', 'job-hust-english-ta', 'Ca Sáng T7-CN (08:30 - 11:30)', ARRAY['sat', 'sun'], 9, 12, 'weekend'),
  ('sh-hust-tea-1', 'job-hust-tea-counter', 'Ca Chiều T2-T6 (15:00 - 18:30)', ARRAY['mon', 'tue', 'wed', 'thu', 'fri'], 15, 19, 'afternoon'),
  ('sh-hust-tea-2', 'job-hust-tea-counter', 'Ca Tối T6-CN (18:00 - 22:00)', ARRAY['fri', 'sat', 'sun'], 18, 22, 'evening'),
  ('sh-hust-book-1', 'job-hust-book-sales', 'Ca Chiều T2-T4-T6 (13:00 - 17:00)', ARRAY['mon', 'wed', 'fri'], 13, 17, 'afternoon'),
  ('sh-hust-book-2', 'job-hust-book-sales', 'Ca Tối T3-T5 (17:30 - 21:30)', ARRAY['tue', 'thu'], 18, 22, 'evening'),
  ('sh-hust-cinema-1', 'job-hust-cinema-cashier', 'Ca Tối T2-T5 (17:30 - 22:30)', ARRAY['mon', 'tue', 'wed', 'thu'], 18, 23, 'evening'),
  ('sh-hust-cinema-2', 'job-hust-cinema-cashier', 'Ca Cuối tuần T7-CN (14:00 - 22:00)', ARRAY['sat', 'sun'], 14, 22, 'weekend')
ON CONFLICT (id) DO NOTHING;

-- 8. Job Edit History
INSERT INTO job_edit_history (id, job_id, edited_by_user_id, note, edited_at) VALUES
  ('jeh-1', 'job-highlands-1', NULL, 'Đăng tin tuyển dụng ban đầu (30.000đ/giờ).', NOW() - INTERVAL '8 hours'),
  ('jeh-2', 'job-highlands-1', NULL, 'Điều chỉnh tăng mức lương lên 32.000đ/giờ và bổ sung ca cuối tuần.', NOW() - INTERVAL '2 hours'),
  ('jeh-3', 'job-highlands-dup', NULL, 'Tổng hợp từ group sinh viên.', NOW() - INTERVAL '12 hours'),
  ('jeh-4', 'job-circlek-1', NULL, 'Đăng tin tuyển thu ngân chi nhánh Võ Văn Ngân.', NOW() - INTERVAL '24 hours'),
  ('jeh-5', 'job-coop-1', NULL, 'Mở đợt tuyển tháng 11.', NOW() - INTERVAL '48 hours'),
  ('jeh-6', 'job-coop-1', NULL, 'Bổ sung thêm 2 suất ca chiều T2-T4-T6.', NOW() - INTERVAL '1 hour'),
  ('jeh-7', 'job-horizon-1', NULL, 'Đăng tin có xác nhận hợp đồng.', NOW() - INTERVAL '5 hours'),
  ('jeh-8', 'job-cachep-1', NULL, 'Đăng tin tuyển chi nhánh Võ Văn Tần.', NOW() - INTERVAL '96 hours'),
  ('jeh-9', 'job-hust-dacoffee-barista', NULL, 'Đăng tin tuyển barista part-time.', NOW() - INTERVAL '10 hours'),
  ('jeh-10', 'job-hust-brewlab-server', NULL, 'Bổ sung ca chiều cuối tuần.', NOW() - INTERVAL '3 hours'),
  ('jeh-11', 'job-hust-circlek-cashier', NULL, 'Mở 2 vị trí ca chiều và ca tối.', NOW() - INTERVAL '16 hours'),
  ('jeh-12', 'job-hust-winmart-cashier', NULL, 'Cập nhật lịch ca cuối tuần.', NOW() - INTERVAL '8 hours'),
  ('jeh-13', 'job-hust-english-ta', NULL, 'Đăng tin tuyển trợ giảng học kỳ mới.', NOW() - INTERVAL '9 hours'),
  ('jeh-14', 'job-hust-tea-counter', NULL, 'Bổ sung phụ cấp doanh số cho ca tối.', NOW() - INTERVAL '6 hours'),
  ('jeh-15', 'job-hust-book-sales', NULL, 'Cập nhật ca tối ngày thường.', NOW() - INTERVAL '11 hours')
ON CONFLICT (id) DO NOTHING;

-- 9. Community Posts
INSERT INTO community_posts (
  id, type, company_id, author_id, verified_worker, interviewed_only, title, content,
  rating_salary_transparency, rating_environment, rating_schedule_flexibility, rating_benefits, rating_job_quality,
  evidence_images, helpful_count, created_at
) VALUES
  (
    'post-1', 'review', 'comp-highlands', 'peer-bao', TRUE, FALSE,
    'Review chi tiết 8 tháng làm Barista tại Highlands Nhà Văn Hóa SV',
    'Mình làm từ học kỳ 2 năm hai. Điểm cộng lớn nhất là quản lý rất tôn trọng lịch thi, chỉ cần báo trước 4 ngày trên nhóm là đổi ca được. Lương 32k/h chuyển khoản đúng mùng 10, không giữ lương hay bắt cọc đồng nào.',
    5, 5, 5, 5, 5,
    ARRAY['https://images.unsplash.com/photo-1511920170033-f8396924c348?auto=format&fit=crop&w=700&q=80'],
    34, NOW() - INTERVAL '36 hours'
  ),
  (
    'post-2', 'warning', 'comp-anhduong', 'peer-huy', FALSE, FALSE,
    'Cảnh báo: Cơ sở Sự kiện Ánh Dương đòi cọc 450k tiền đồng phục',
    'Mình mới tới phỏng vấn ở hẻm 45 Kha Vạn Cân hôm qua. Tin đăng ghi 65k/h nhưng tới nơi chỉ cho làm hợp đồng CTV miệng và bắt đóng 450.000đ tiền áo + thẻ nhân viên mới được xếp ca. Mọi người né gấp!',
    NULL, NULL, NULL, NULL, NULL,
    ARRAY['https://images.unsplash.com/photo-1554224155-6726b3ff858f?auto=format&fit=crop&w=700&q=80'],
    51, NOW() - INTERVAL '14 hours'
  ),
  (
    'post-3', 'review', 'comp-cachep', 'peer-ngan', TRUE, FALSE,
    'Môi trường cực kỳ nhẹ nhàng tại Nhà sách Cá Chép Võ Văn Tần',
    'Công việc chủ yếu đứng sắp xếp sách, hỗ trợ khách tìm kệ và trực tầng 2. Không áp lực doanh số, máy lạnh mát cả ngày. Rất hợp cho bạn nào học khu vực Q1-Q3 hoặc đi tuyến buýt 06/14.',
    5, 5, 4, 5, 5,
    ARRAY['https://images.unsplash.com/photo-1521587760476-6c12a4b040da?auto=format&fit=crop&w=700&q=80'],
    22, NOW() - INTERVAL '72 hours'
  ),
  (
    'post-4', 'question', 'comp-coopxtra', 'peer-tuan', FALSE, FALSE,
    'Hỏi kinh nghiệm làm CTV đóng gói Co.opXtra Linh Trung có nặng không?',
    'Mình thấy tin trả lương theo tuần thứ 6 khá ổn nhưng không rõ đơn hàng online có phải khiêng thùng nước nặng nhiều không? Ai từng làm cho mình xin review với.',
    NULL, NULL, NULL, NULL, NULL,
    ARRAY['https://images.unsplash.com/photo-1578916171728-46686eac8d58?auto=format&fit=crop&w=700&q=80'],
    9, NOW() - INTERVAL '9 hours'
  ),
  (
    'post-5', 'review', 'comp-horizon', 'peer-linh', TRUE, FALSE,
    'Trợ giảng Anh ngữ Horizon Hàng Xanh — Lương 55k/h chuẩn hợp đồng',
    'Có ký hợp đồng CTV rõ ràng, 2 buổi đầu dự giờ vẫn có trợ cấp 100k/buổi. Giáo viên nước ngoài dễ tính, có cơ hội luyện nói tiếng Anh miễn phí.',
    5, 4, 5, 4, 5,
    ARRAY['https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=700&q=80'],
    18, NOW() - INTERVAL '60 hours'
  ),
  (
    'post-coop-1', 'review', 'comp-coopxtra', 'peer-nam', TRUE, FALSE,
    'Trải nghiệm 4 tháng soạn đơn online tại Co.opXtra Linh Trung',
    'Chuyển khoản đều đặn mỗi thứ 6 hàng tuần, không trễ lương bao giờ. Trong siêu thị có máy lạnh mát mẻ, có xe đẩy soạn hàng nên không bị quá sức, hợp đồng CTV ký rõ từ ngày đầu.',
    5, 5, 4, 5, 4,
    ARRAY['https://images.unsplash.com/photo-1578916171728-46686eac8d58?auto=format&fit=crop&w=700&q=80', 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=700&q=80'],
    27, NOW() - INTERVAL '18 hours'
  ),
  (
    'post-coop-2', 'review', 'comp-coopxtra', 'peer-duyen', TRUE, FALSE,
    'Ca chiều cuối tuần Co.opXtra Linh Trung khá linh hoạt cho lịch học',
    'Quản lý quầy online duyệt đổi ca nhanh khi sinh viên có lịch thi giữa kỳ. Máy quét mã vạch dễ dùng, chỉ mất khoảng 1 buổi đầu làm quen quy trình đóng gói.',
    5, 4, 5, 4, 5,
    ARRAY['https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=700&q=80'],
    16, NOW() - INTERVAL '30 hours'
  ),
  (
    'post-coop-3', 'review', 'comp-coopxtra', 'peer-khoi', TRUE, FALSE,
    'Lương 34k/h ổn định, giờ cao điểm cuối tuần đơn hơi nhiều',
    'Nhìn chung môi trường uy tín, không thu phí đồng phục hay giữ giấy tờ. Chỉ có chiều thứ 7 và chủ nhật lượng đơn online tăng cao nên cần thao tác nhanh tay một chút.',
    4, 4, 4, 4, 4,
    ARRAY['https://images.unsplash.com/photo-1604719312566-8912e9227c6a?auto=format&fit=crop&w=700&q=80'],
    11, NOW() - INTERVAL '52 hours'
  )
ON CONFLICT (id) DO NOTHING;

-- 10. Post Comments
INSERT INTO post_comments (id, post_id, author_id, content, created_at) VALUES
  ('cmt-1', 'post-1', 'peer-vy', 'Cho mình hỏi ca tối kết thúc lúc 21:30 có kịp xe buýt 19 về KTX Khu A không bạn?', NOW() - INTERVAL '20 hours'),
  ('cmt-2', 'post-1', 'peer-bao', 'Đi bộ từ Nhà Văn Hóa sang Khu A tầm 8 phút thôi bạn, rất an toàn vì có bảo vệ KĐT.', NOW() - INTERVAL '18 hours'),
  ('cmt-3', 'post-2', 'student-1', 'Cảm ơn bạn đã cảnh báo kịp thời, suýt nữa mình hẹn lịch phỏng vấn cuối tuần này.', NOW() - INTERVAL '10 hours'),
  ('cmt-4', 'post-4', 'peer-nam', 'Có xe đẩy siêu thị nên không nặng đâu bạn, phần nặng thường chia cho các bạn nam hỗ trợ nhau.', NOW() - INTERVAL '5 hours')
ON CONFLICT (id) DO NOTHING;

-- 11. Chat Threads, Participants & Messages
INSERT INTO chat_threads (id, context_post_id, context_company_id) VALUES
  ('thread-bao', 'post-1', 'comp-highlands'),
  ('thread-linh', 'post-5', 'comp-horizon')
ON CONFLICT (id) DO NOTHING;

INSERT INTO chat_participants (thread_id, user_id, role_label, has_reviewed, unread_count) VALUES
  ('thread-bao', 'student-1', 'Sinh viên năm 3 • ĐH KHTN', FALSE, 1),
  ('thread-bao', 'peer-bao', 'ĐH Bách Khoa • Đã làm Highlands NVH SV', TRUE, 0),
  ('thread-linh', 'student-1', 'Sinh viên năm 3 • ĐH KHTN', FALSE, 0),
  ('thread-linh', 'peer-linh', 'ĐH Ngoại thương CS2 • Trợ giảng Horizon', TRUE, 0)
ON CONFLICT (thread_id, user_id) DO NOTHING;

INSERT INTO chat_messages (id, thread_id, sender_id, body, sent_at) VALUES
  ('msg-1', 'thread-bao', 'peer-bao', 'Chào Minh Anh, mình thấy bạn đang tìm ca tối quanh Làng ĐHQG. Highlands NVH SV tuần này còn thiếu 2 bạn ca T2-T4-T6 đó!', NOW() - INTERVAL '3 hours'),
  ('msg-2', 'thread-bao', 'student-1', 'Cảm ơn Bảo nhiều! Cho mình hỏi phỏng vấn họ có hỏi kinh nghiệm pha chế trước không?', NOW() - INTERVAL '2 hours'),
  ('msg-3', 'thread-bao', 'peer-bao', 'Không bắt buộc đâu, quản lý chủ yếu xem bạn có đi đúng giờ và khớp lịch tối hay không thôi. Bạn gửi thẻ hồ sơ qua mình giới thiệu thêm cho.', NOW() - INTERVAL '1 hour'),
  ('msg-4', 'thread-linh', 'student-1', 'Chào Linh, mình đọc bài review Horizon của bạn. Nếu mình chưa thi IELTS nhưng có TOEIC 780 thì nộp trợ giảng được không?', NOW() - INTERVAL '24 hours'),
  ('msg-5', 'thread-linh', 'peer-linh', 'Được nha bạn, trung tâm có bài test nói nhanh 10 phút với trưởng nhóm học thuật thôi.', NOW() - INTERVAL '22 hours')
ON CONFLICT (id) DO NOTHING;

-- 12. Applications & Application Shifts
INSERT INTO applications (
  id, job_id, company_id, applicant_id, applicant_name, university, phone, email,
  intro_note, attachment_name, confirmed_terms, status, submitted_at
) VALUES
  (
    'app-seed-1', 'job-coop-1', 'comp-coopxtra', 'student-1',
    'Nguyễn Minh Anh', 'ĐH Khoa học Tự nhiên - ĐHQG TP.HCM', '0912 345 678', 'minhanh.sv@hcmus.edu.vn',
    'Em ở KTX Khu B nên đi làm cuối tuần rất thuận tiện và đúng giờ.',
    'CV_NguyenMinhAnh_2026.pdf', TRUE, 'reviewing', NOW() - INTERVAL '40 hours'
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO application_shifts (application_id, shift_id) VALUES
  ('app-seed-1', 'sh-co-2')
ON CONFLICT (application_id, shift_id) DO NOTHING;

COMMIT;
