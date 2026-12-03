# Happy anniversary

Album tĩnh với 12 mốc, 16 ảnh, 2 video và lá thư. Mã hóa ảnh, video và thư bằng AES-GCM. Mật khẩu được dùng trong trình duyệt để giải mã và không được lưu trong repo. Các tệp .bin là dữ liệu đã mã hóa.

## Đưa lên GitHub Pages

1. Giải nén và đưa tất cả tệp trong thư mục gốc lên repo mới, kể cả .nojekyll. Dùng nhánh main.
2. Trong Settings → Pages, chọn Deploy from a branch, rồi chọn main và / (root). Lưu và đợi Pages trả URL.
3. Mở URL qua HTTPS để thử mật khẩu. Khi mở bằng file cục bộ, dùng máy chủ localhost như python -m http.server 8000.

Có thể dùng repo private nếu gói GitHub hỗ trợ Pages trên repo private. Địa chỉ Pages có thể truy cập công khai, còn nội dung album được giải mã sau khi nhập mật khẩu. Mật khẩu dạng ngày có thể bị đoán hoặc thử ngoại tuyến. Đây là cơ chế mã hóa tĩnh và không có giới hạn thử mật khẩu do máy chủ thực thi.
