from pathlib import Path
import docx,subprocess,textwrap,sys
from docx.shared import Cm,Pt,RGBColor
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from PIL import Image
P=Path('.report-tools/ch2')
P.mkdir(exist_ok=True)
src=docx.Document(next(Path('docs').glob('Ch*docx')))
data=[x.split('|') for x in """Truy cập và sử dụng website|KSNA|Xem trang chủ,Đọc giới thiệu,Xem hướng dẫn,Tra cứu văn bằng|Mở trang chủ|Tải số liệu công khai|Đếm văn bằng theo trạng thái|Số liệu tổng quan|Hiển thị trang chủ|Không tải được dữ liệu|Khách có thể đọc phần giới thiệu và hướng dẫn mà không cần đăng nhập. Trang chủ lấy số liệu tổng hợp riêng với danh sách văn bằng công khai.|GET /certificates/stats/summary
Đăng ký tài khoản|KA|Gửi yêu cầu,Kiểm tra liên hệ,Chuyển thư cho Admin,Cấp tài khoản|Gửi thông tin liên hệ|Kiểm tra nội dung yêu cầu|Gửi thư đến hộp thư quản trị|Xác nhận gửi thư|Thông báo đã gửi yêu cầu|Không gửi được thư|Khách gửi yêu cầu từ trang đăng nhập. Admin xem xét thư và tạo tài khoản nếu chấp thuận. Xác nhận gửi thư chỉ cho biết yêu cầu đã được chuyển đi.|POST /auth/support-request
Đăng nhập|SNA|Đăng nhập bằng email và mật khẩu,Đăng nhập bằng Google,Xác thực tài khoản,Kiểm tra quyền truy cập|Nhập email, mật khẩu và chọn vai trò|Kiểm tra mật khẩu và trạng thái|Tìm tài khoản theo email|Hồ sơ và mật khẩu đã băm|Mở trang theo vai trò|Sai thông tin hoặc vai trò|Với mật khẩu, máy chủ đối chiếu thông tin đăng nhập và cấp JWT. Với Google, giao diện chuyển mã ủy quyền cho API. Giao diện đối chiếu vai trò trước khi chuyển trang.|POST /auth/login · POST /auth/google
Đăng xuất|SNA|Kết thúc phiên,Xóa token,Xóa thông tin người dùng,Về trang đăng nhập|Chọn đăng xuất|Kết thúc phiên trên thiết bị|Xóa thông tin phiên|Trạng thái đã đăng xuất|Rời trang quản lý|Không đọc được phiên|Giao diện xóa dữ liệu đăng nhập trên thiết bị và chuyển trang. Thao tác này không thu hồi JWT trên các thiết bị khác.|StudentDashboard.jsx · SchoolDashboard.jsx
Quản lý thông tin cá nhân|SNA|Xem hồ sơ,Cập nhật liên hệ,Đổi mật khẩu,Kiểm tra dữ liệu|Sửa thông tin liên hệ|Xác định chủ hồ sơ|Cập nhật trường được phép|Hồ sơ sau cập nhật|Hiển thị hồ sơ mới|Thông tin không hợp lệ|Sinh viên cập nhật phần liên hệ trong hồ sơ sinh viên. Nhà trường và Admin dùng hồ sơ tài khoản. Khi đổi mật khẩu, máy chủ kiểm tra mật khẩu hiện tại trước khi lưu giá trị băm mới.|PUT /auth/student-profile · /auth/update-profile · /auth/change-password
Quản lý thông báo|SNA|Xem danh sách,Đánh dấu đã đọc,Đọc tất cả,Ẩn thông báo|Chọn một thông báo|Xác định người nhận|Lưu trạng thái đã đọc|Trạng thái theo tài khoản|Cập nhật số chưa đọc|Không tìm thấy thông báo|Trạng thái đọc và ẩn gắn với từng người nhận. Khi một người ẩn thông báo, sự kiện gốc vẫn còn và người khác vẫn có thể xem thông báo của mình.|PATCH /notifications/:key/read
Quản lý văn bằng, chứng chỉ|NA|Tạo và sửa hồ sơ,Phê duyệt và cấp phát,Ghi Blockchain,Thu hồi văn bằng,Xóa hồ sơ|Duyệt hồ sơ chờ cấp|Kiểm tra quyền cấp bằng|Đọc hồ sơ chờ duyệt|Dữ liệu và mã băm|Hiển thị trạng thái cấp|Không thể hoàn tất cấp bằng|Hồ sơ mới mặc định ở trạng thái pending. Khi duyệt, hệ thống chuyển sang issued và lưu thông tin giao dịch nếu ghi chuỗi thành công. Thu hồi thay đổi trạng thái để người tra cứu nhận biết văn bằng đã mất hiệu lực.|PUT /certificates/:id · PUT /certificates/:id/revoke
Quản lý sinh viên|NA|Tìm kiếm,Thêm sinh viên,Sửa hồ sơ,Xóa sinh viên|Nhập hồ sơ sinh viên|Kiểm tra trường và chương trình|Thêm bản ghi sinh viên|Mã hồ sơ vừa tạo|Làm mới danh sách|Mã sinh viên bị trùng|Mỗi hồ sơ liên kết với một trường và chương trình đào tạo. Mã sinh viên giúp tìm đúng người khi lập văn bằng. Khi sửa hồ sơ cần giữ đúng liên kết với chương trình.|POST /students
Quản lý chương trình đào tạo|NA|Tìm chương trình,Thêm chương trình,Cập nhật thông tin,Xóa chương trình|Nhập thông tin chương trình|Kiểm tra mã và trường|Lưu chương trình đào tạo|Chương trình đã lưu|Hiển thị danh sách mới|Mã chương trình không hợp lệ|Chương trình thuộc một trường và được tham chiếu khi tạo hồ sơ sinh viên hoặc văn bằng. Ràng buộc khóa ngoại ngăn xóa chương trình đang được các hồ sơ này sử dụng.|POST /programs
Quản lý trường học|A|Tìm và xem chi tiết,Thêm trường,Sửa thông tin,Xác minh trường,Xóa trường|Chọn trường và sửa dữ liệu|Kiểm tra quyền quản trị|Cập nhật thông tin trường|Bản ghi đã cập nhật|Hiển thị chi tiết trường|Không tìm thấy trường|Admin quản lý danh mục trường và trạng thái xác minh. Trường liên kết với tài khoản phụ trách và là căn cứ phân nhóm chương trình, sinh viên và văn bằng.|PUT /schools/:id
Xác thực văn bằng, chứng chỉ|KSNA|Nhập mã xác thực,Quét mã QR,Đối chiếu hồ sơ,Xem kết quả|Nhập mã hoặc quét QR|Chuẩn hóa mã tra cứu|Tra cứu mã và giá trị băm|Hồ sơ và trạng thái|Hiển thị kết quả xác thực|Không tìm thấy văn bằng|Hệ thống tra cứu hồ sơ rồi đối chiếu dữ liệu trên chuỗi khi có thể. Kết quả cần phân biệt hồ sơ chờ cấp, đã cấp và đã thu hồi. Khi chưa kiểm tra được giao dịch, giao diện không nên coi đó là bằng chứng xác nhận trên chuỗi.|POST /verification/verify
Quản lý thống kê|NA|Chọn bộ lọc,Tổng hợp số liệu,Xem biểu đồ,Xuất thống kê|Chọn phạm vi thống kê|Xác định phạm vi dữ liệu|Tổng hợp theo trạng thái|Các nhóm và số lượng|Vẽ biểu đồ thống kê|Không tải được thống kê|Trang thống kê dùng dữ liệu tổng hợp để so sánh số lượng văn bằng theo trạng thái. Khi đọc biểu đồ cần giữ cùng phạm vi trường và kỳ thống kê. Người dùng có thể tải số liệu dưới dạng tệp CSV.|GET /certificates/stats/dashboard
Quản lý báo cáo|NA|Lọc và xem trước,Tạo báo cáo,Xuất tệp,Xem lịch sử,Xóa báo cáo|Chọn loại báo cáo và kỳ|Kiểm tra tiêu chí báo cáo|Tổng hợp và lưu báo cáo|Mã báo cáo đã tạo|Cập nhật lịch sử báo cáo|Kỳ báo cáo không hợp lệ|Người quản lý xem trước dữ liệu theo tiêu chí đã chọn. Khi xác nhận tạo, hệ thống lưu báo cáo để người dùng có thể mở lại và xuất dữ liệu từ lịch sử.|POST /reports/preview · POST /reports/generate
Quản lý người dùng|A|Tìm tài khoản,Tạo người dùng,Sửa hồ sơ,Đổi trạng thái,Xóa tài khoản|Nhập tài khoản và vai trò|Kiểm tra email và băm mật khẩu|Tạo bản ghi người dùng|Thông tin tài khoản|Cập nhật danh sách người dùng|Email đã tồn tại|Admin cấp tài khoản sau khi kiểm tra thông tin người dùng. Mật khẩu được băm trước khi lưu. Trạng thái tài khoản và vai trò phục vụ hai mục đích riêng là cho phép đăng nhập và giới hạn thao tác.|POST /auth/register · PUT /users/:id
Quản lý vai trò và phân quyền|A|Xem vai trò,Tạo vai trò,Sửa vai trò,Chọn quyền truy cập|Chọn vai trò và các quyền|Chuẩn bị danh sách vai trò|Ghi khóa school_roles|Danh sách đã lưu|Hiển thị quyền đã chọn|Không lưu được cấu hình|Màn hình vai trò lưu danh sách trong localStorage. Các tuyến API vẫn kiểm tra vai trò bằng middleware. Việc sửa danh sách trên giao diện chưa đồng bộ quyền thực thi tại máy chủ.|SchoolRoles.jsx · auth.middleware.js
Cài đặt hệ thống|A|Xem cấu hình,Sửa thông số,Cấu hình Blockchain,Lưu thay đổi|Sửa cấu hình hệ thống|Kiểm tra các thông số|Lưu thiết lập và người sửa|Cấu hình đã lưu|Hiển thị thiết lập mới|Thông số không hợp lệ|Admin xem và sửa các tham số của hệ thống, bao gồm phần kết nối Blockchain. Việc lưu tham số và việc xác nhận một giao dịch trên chuỗi là hai bước độc lập.|PUT /settings
Quản lý nhật ký hệ thống|A|Xem nhật ký,Tìm kiếm và lọc,Xuất nhật ký,Xóa danh sách hiển thị|Mở nhật ký xác thực|Tiếp nhận yêu cầu tra cứu|Đọc lịch sử xác thực|Các lần xác thực|Lọc và hiển thị nhật ký|Không tải được nhật ký|Nhật ký xác thực ghi nhận mã tra cứu, thời điểm và kết quả. Lịch sử thao tác quản trị lấy từ audit_logs. Màn hình nhật ký xử lý việc xóa danh sách tại giao diện, dữ liệu gốc vẫn còn trong cơ sở dữ liệu.|GET /logs/verification · GET /logs/audit""".splitlines()]
actors=dict(K='Khách truy cập',S='Sinh viên',N='Nhà trường',A='Quản lý (Admin)')
def wrap(s,n=24):return r'\n'.join(textwrap.wrap(s,n))
def block(s):return '@startuml\nskinparam dpi 155\nskinparam shadowing false\nskinparam defaultFontName Arial\nskinparam defaultFontSize 15\n'+s.strip()+'\n@enduml'
def uc(title,roles,ops,i):
 s='''left to right direction
skinparam roundcorner 0
skinparam monochrome true
skinparam usecaseBackgroundColor #F1F1F1
skinparam actorStyle stickman
skinparam nodesep 16
'''
 for a in roles:s+=f'actor "{actors[a]}" as {a}\n'
 s+=f'rectangle "{title}" {{\n'
 if i:s+=f'usecase "{wrap(title if i!=3 else "Đăng nhập hệ thống")}" as Main\n'
 for j,x in enumerate(ops):s+=f'usecase "{wrap(x)}" as U{j}\n'
 s+='}\n'
 if not i:
  for j,row in enumerate(data):
   for a in row[1]:s+=f'{a} --> U{j}\n'
  return block(s)
 for a in roles:s+=a+' --> Main\n'
 for j,x in reversed(list(enumerate(ops))):
  inc={2:[1,2],3:[2,3],4:[1,2,3],5:[3],6:[0],11:[2,3],12:[1,2],16:[0],17:[0]}
  if j in inc.get(i,[]):s+=f'Main ..> U{j} : <<include>>\n'
  elif i==7 and j==2:s+='U2 .up.> U1 : <<extend>>\n'
  else:s+=f'Main <.. U{j} : <<extend>>\n'
 return block(s)
codes=[('Use Case tổng quát',uc('Hệ thống quản lý và xác thực văn bằng, chứng chỉ số',actors,[x[0] for x in data],0))]
for i,(t,r,o,a,b,c,d,e,f,g,h) in enumerate(data,1):
 ops=o.split(',')
 codes.append(('Use Case',uc(t,r,ops,i)))
 local=i in (4,15)
 who=actors[r] if len(r)==1 else ('Khách truy cập' if i==2 else 'Người dùng')
 s='''hide footbox
autonumber 1 1 "<b>0.</b>"
skinparam monochrome true
skinparam sequenceMessageAlign left
skinparam sequenceParticipantBackgroundColor #E8E8E8
skinparam sequenceLifeLineBackgroundColor white
skinparam sequenceArrowThickness 1
'''
 s+=f'actor "{who}" as U\nboundary "Giao diện\\n{wrap(t.lower(),20)}" as G\n'
 if not local:s+='control "Backend API" as B\n'
 s+=('participant "Dịch vụ email" as D\nactor "Admin" as M\n' if i==2 else 'database "'+('localStorage' if local else 'MySQL')+'" as D\n')
 if i in [7,11]:s+='participant "Blockchain" as L\n'
 s+='U -> G ++ : Mở giao diện\nG --> U -- : Hiển thị màn hình\nU -> G ++ : '+wrap(a,28)+'\n'
 if local:s+=f'G -> G : {b}\nG -> D ++ : {c}\nD --> G -- : {d}\n'
 else:
  s+='G -> B ++ : '+h.split(' ·')[0]+'\n'
  if i!=3:s+=f'B -> B : {b}\n'
  s+=f'B -> D ++ : {c}\nD --> B -- : {d}\n'
  if i==2:s+='D -> M : Chuyển yêu cầu đăng ký\n'
  if i==3:s+='B -> B : Kiểm tra mật khẩu và tài khoản\nB -> B : Tạo JWT\n'
  if i in [7,11]:
   s+='opt Có kết nối và dữ liệu phù hợp\nB -> L ++ : '+('Ghi nhận văn bằng' if i==7 else 'Đối chiếu văn bằng')+'\nL --> B -- : Kết quả giao dịch\nend\nB -> D : '+('Cập nhật trạng thái và mã giao dịch' if i==7 else 'Ghi nhật ký xác thực')+'\n'
  s+='B --> G -- : '+('Hồ sơ và JWT' if i==3 else 'Trả kết quả xử lý')+'\n'
  if i==3:s+='G -> G : Kiểm tra vai trò và lưu phiên\n'
 s+='G --> U -- : '+e
 codes.append(('Trình tự',block(s)))
 s='''skinparam ArrowColor red
skinparam activity {
 BackgroundColor #FFFFBB
 BorderColor red
 DiamondBackgroundColor #FFFFBB
 DiamondBorderColor red
 StartColor black
 EndColor black
 BarColor red
}
skinparam swimlaneBorderColor black
skinparam swimlaneTitleBackgroundColor #F7F7F7
skinparam swimlaneTitleFontStyle bold
|Người dùng|
start
:Chọn '''+wrap(t.lower())+''';
|Hệ thống|
:Hiển thị giao diện;
|Người dùng|
if (Tiếp tục?) then (Có)
'''
 if i in [8,9,10,14]:
  s+='switch (Thao tác?)\ncase (Thêm)\n:Nhập mới;\ncase (Sửa)\n:Sửa dữ liệu;\ncase (Xóa)\n:Xác nhận xóa;\nendswitch\n'
 elif i in [3,11]:
  s+='if (Chọn cách thực hiện?) then (1)\n:'+wrap(ops[0],18)+';\nelse (2)\n:'+wrap(ops[1],18)+';\nendif\n'
 else:s+=':'+wrap(a)+';\n'
 s+='|Hệ thống|\n:'+wrap(b if i!=3 else 'Xác thực tài khoản và vai trò')+';\nif (Hợp lệ?) then (Có)\n:'+wrap({3:'Tạo JWT và lưu phiên',7:'Cấp văn bằng và ghi giao dịch khi có kết nối',11:'Đối chiếu trạng thái và ghi nhật ký',8:'Cập nhật danh sách sinh viên',9:'Cập nhật chương trình',10:'Cập nhật danh mục trường',14:'Cập nhật danh sách tài khoản'}.get(i,c))+';\n:'+wrap(e)+';\nelse (Không)\n:'+wrap(f)+';\nendif\nelse (Không)\n|Người dùng|\n:Thoát;\nendif\nstop'
 codes.append(('Hoạt động',block(s)))
codes.extend([('Biểu đồ lớp',block('''hide methods
skinparam monochrome true
class User {
 id
 email
 role
}
class School {
 id
 school_name
}
class Program {
 id
 school_id
}
class Student {
 id
 student_code
}
class Certificate {
 id
 certificate_code
 certificate_hash
 status
}
class VerificationLog {
 verification_result
}
User "0..1" -- "*" School
User "0..1" -- "*" Student
School "1" -- "*" Program
School "1" -- "*" Student
Program "1" -- "*" Student
Student "1" -- "*" Certificate
Program "1" -- "*" Certificate
School "1" -- "*" Certificate
Certificate "0..1" -- "*" VerificationLog
User -- Report
User -- AuditLog
User -- NotificationState
User -- SystemSetting
Role "1" -- "*" RolePermission''')),('Biểu đồ triển khai',block('''skinparam monochrome true
node "Máy khách" {
 [React] as R
 [localStorage] as S
 R --> S
}
node "Máy chủ ứng dụng" {
 [Node.js / Express] as B
}
database "MySQL" as D
cloud "Google OAuth" as G
cloud "Máy chủ thư" as M
node "Mạng Blockchain" {
 [CertificateVerification] as C
}
R --> B : HTTP / JSON
B --> D : SQL
B --> C : JSON-RPC
B --> M : SMTP
B --> G : OAuth 2.0'''))])
for j,(_,s) in enumerate(codes):(P/f'{j:02}.puml').write_text(s,encoding='utf8')
if 'render' in sys.argv:subprocess.run(['java','-jar','.report-tools/ch2.jar','-charset','UTF-8',str(P/'*.puml')],check=True)

def setup(name):
 global doc
 doc=docx.Document()
 sec=doc.sections[0]
 sec.page_height=Cm(29.7);sec.page_width=Cm(21)
 sec.left_margin=Cm(2.6);sec.right_margin=Cm(1.9);sec.top_margin=sec.bottom_margin=Cm(1.9)
 st=doc.styles['Normal'];st.font.name='Times New Roman';st.font.size=Pt(13)
 st.paragraph_format.space_after=Pt(5);st.paragraph_format.line_spacing=1.08
 p=sec.header.paragraphs[0];q=p.add_run(name.upper()+'     /     VĂN BẰNG, CHỨNG CHỈ SỐ');q.font.size=Pt(9);q.font.color.rgb=RGBColor.from_string('456070')
 p=sec.footer.paragraphs[0];p.alignment=2
 fld=OxmlElement('w:fldSimple');fld.set(qn('w:instr'),'PAGE');p._p.append(fld)
def head(s,new=False,level=2):
 p=doc.add_heading('',level);p.paragraph_format.page_break_before=new;p.paragraph_format.space_before=Pt(4);p.paragraph_format.space_after=Pt(8)
 q=p.add_run(s);q.font.name='Times New Roman';q.font.size=Pt(16 if level==1 else 14);q.font.color.rgb=RGBColor.from_string('183B50')
def para(s):
 p=doc.add_paragraph(s);p.alignment=3
def cap(s):
 p=doc.add_paragraph();p.alignment=1;q=p.add_run(s);q.italic=True;q.font.size=Pt(12)
def fig(j,height):
 im=Image.open(P/f'{j:02}.png')
 p=doc.add_paragraph();p.alignment=1;p.paragraph_format.space_after=Pt(1)
 p.add_run().add_picture(str(P/f'{j:02}.png'),width=Cm(min(16.3,height*im.width/im.height)))
 k=codes[j][0]
 cap(f'Hình 2.{j+1}. '+(k if j in [0,52,53] else 'Biểu đồ '+k.lower()+' – '+data[(j-1)//3][0].lower()))
def table(rows,widths):
 t=doc.add_table(rows=0,cols=len(widths));t.style='Table Grid';t.autofit=False
 for col,w in zip(t.columns,widths):col.width=Cm(w)
 for j,row in enumerate(rows):
  rr=t.add_row()
  for l,(cell,v,w) in enumerate(zip(rr.cells,row,widths)):
   cell.width=Cm(w);p=cell.paragraphs[0];p.paragraph_format.space_before=Pt(3);p.paragraph_format.space_after=Pt(3);p.paragraph_format.line_spacing=1
   q=p.add_run(v);q.bold=j==0 or l==0;q.font.size=Pt(12)
   if not j or not l:
    sh=OxmlElement('w:shd');sh.set(qn('w:fill'),'DCE8EF' if not j else 'F0F5F7');cell._tc.get_or_add_tcPr().append(sh)
def roles(r):return ', '.join(actors[x] for x in r)
setup('Chương 2     /     Phân tích và thiết kế')
head('CHƯƠNG 2. PHÂN TÍCH VÀ THIẾT KẾ HỆ THỐNG',False,1)
head('2.1. Phân tích hệ thống')
para('Một văn bằng đi từ hồ sơ đào tạo đến bản ghi đã cấp và cuối cùng là kết quả mà người tra cứu nhận được. Ba bước này sử dụng cùng một hồ sơ nhưng đòi hỏi các quyền khác nhau. Nhà trường chịu trách nhiệm về dữ liệu cấp phát, sinh viên tiếp nhận văn bằng và khách có thể kiểm tra tính hợp lệ mà không cần tài khoản.')
head('2.1.1. Xác định tác nhân')
cap('Bảng 2.1. Tác nhân và phạm vi sử dụng')
table([['Tác nhân','Phạm vi sử dụng']]+[[actors[k],v] for k,v in zip(actors,[
'Xem trang chủ, giới thiệu và hướng dẫn. Tra cứu bằng mã hoặc QR, xem kết quả, gửi yêu cầu đăng ký và đăng nhập khi được cấp tài khoản.',
'Đăng nhập, đăng xuất, sửa hồ sơ và đổi mật khẩu. Xem danh sách, chi tiết và trạng thái văn bằng cá nhân, tải văn bằng, xác thực và đọc thông báo.',
'Xem tổng quan và thông tin trường. Quản lý chương trình, sinh viên, lập và sửa văn bằng, phê duyệt, cấp phát, ghi Blockchain, thu hồi và xác thực. Xem thống kê, báo cáo, lịch sử, thông báo và quản lý hồ sơ trong phiên đăng nhập.',
'Quản lý danh mục trường, chương trình, sinh viên và văn bằng. Tiếp nhận đăng ký, cấp tài khoản, quản lý người dùng và quyền. Theo dõi tổng quan, thống kê, báo cáo, lịch sử và nhật ký. Quản lý thông báo, hồ sơ và cấu hình hệ thống.'])],[4,12.4])
head('Phạm vi dữ liệu')
para('Mã sinh viên liên kết người học với hồ sơ đào tạo. Số hiệu và giá trị băm giúp tìm văn bằng. Mã giao dịch được lưu khi có kết quả ghi chuỗi. Do đó, việc tìm thấy hồ sơ trong MySQL và việc xác nhận được giao dịch trên Blockchain cần được trình bày riêng trong kết quả tra cứu.')
head('2.1.2. Biểu đồ Use Case tổng quát',True)
fig(0,22)
head('Danh mục Use Case',True)
cap('Bảng 2.2. Các trường hợp sử dụng theo tác nhân')
table([['Mã','Trường hợp sử dụng','Tác nhân']]+[[f'UC{i:02}',x[0],roles(x[1])] for i,x in enumerate(data,1)],[1.7,6.4,8.3])
para('Mục 2.2.2 gồm ba trường hợp sử dụng riêng. Hai nhóm hồ sơ cá nhân dùng chung biểu đồ và có đặc tả riêng theo quyền cập nhật. Đường dẫn API trong các bảng được viết tương đối so với /api.')
n=2
for i,(t,r,o,a,b,c,d,e,f,g,h) in enumerate(data,1):
 title=('2.2.1. '+t if i==1 else ('2.2.2. Đăng ký, đăng nhập và đăng xuất' if i==2 else ('abc'[i-2]+') '+t if i<=4 else '2.2.'+str(i-2)+'. '+t)))
 if i==1:head('2.2. Phân tích chức năng của hệ thống',True,1)
 head(title,i!=1)
 if i==2:head('a) '+t)
 para(g)
 fig(i*3-2,6.6)
 for u in ([6,7] if i==5 else [i+1 if i<5 else i+2]):
  n+=1
  old=[row.cells[-1].text.strip() for row in src.tables[u].rows]
  if u==7:head('Hồ sơ của người quản lý',True)
  cap(f'Bảng 2.{n}. Đặc tả '+old[1].lower())
  flow=[a,b,c,e]
  if i==3:flow=[a,c,b,'Cấp JWT, kiểm tra vai trò và lưu phiên',e]
  if i==7:flow=[a,b,c,'Ghi chuỗi khi đủ điều kiện và cập nhật trạng thái',e]
  if i==11:flow=[a,b,c,'Đối chiếu giao dịch nếu có và ghi nhật ký',e]
  table([['Thuộc tính',f'UC{i:02}  •  '+t],['Tác nhân',old[2] if i==5 else roles(r)],['Tiền điều kiện',old[4]],['Thao tác',o.replace(',',', ').capitalize() if i!=5 else old[3]],['Đầu vào',old[8]],['Luồng chính','\n'.join(f'{z}. {v}.' for z,v in enumerate(flow,1))],['Ngoại lệ',f+'. '+('Hiển thị lý do và cho phép thử lại.' if i!=4 else 'Chuyển về màn hình công khai.')],['Hậu điều kiện',old[5] if i not in [15,17] else ('Danh sách quyền được lưu trên trình duyệt.' if i==15 else 'Giao diện phản ánh bộ lọc hoặc thao tác đã chọn.')],['Đối chiếu',h]],[3.65,12.75])
  if u==7:para('Khi đổi mật khẩu, người dùng cung cấp mật khẩu hiện tại và mật khẩu mới. API kiểm tra mật khẩu hiện tại bằng bcrypt. Nếu đối chiếu thất bại, hệ thống giữ nguyên mật khẩu cũ.')
 head(f'UC{i:02}  •  '+t,True)
 fig(i*3-1,9.6);fig(i*3,11.6)
head('2.2.16. Biểu đồ lớp',True)
para('Mô hình mô tả các lớp dữ liệu từ schema.sql. School quản lý nhiều Program. Student tham chiếu chương trình, còn Certificate lưu liên kết đến người học, trường và chương trình. Một văn bằng có thể được kiểm tra nhiều lần. Khi tra cứu không khớp, nhật ký vẫn có thể tồn tại mà không trỏ tới văn bằng.')
fig(52,17)
para('RolePermission mô tả quyền theo vai trò trong lược đồ. Cơ chế kiểm tra tuyến API hiện dựa vào vai trò tài khoản. Các đường liên kết biểu thị quan hệ dữ liệu, dấu * chỉ phía có thể có nhiều bản ghi.')
head('2.2.17. Biểu đồ triển khai',True)
para('Trình duyệt chạy giao diện React và gửi yêu cầu đến Express. Máy chủ xử lý nghiệp vụ, kiểm tra quyền trên các tuyến được bảo vệ và truy vấn MySQL. Dịch vụ thư chuyển yêu cầu đăng ký, còn Google hỗ trợ xác thực người dùng.')
fig(53,15)
para('Khi phê duyệt, máy chủ có thể gọi hợp đồng CertificateVerification qua kết nối RPC. Thông tin giao dịch được lưu cùng hồ sơ để phục vụ lần kiểm tra tiếp theo. Nếu chưa có kết quả đối chiếu, trạng thái trên chuỗi cần được hiển thị riêng với trạng thái cấp phát.')
doc.save(P/'Chuong_2.docx')
setup('Phụ lục     /     Mã nguồn PlantUML')
for j,(k,s) in enumerate(codes):
 head(f'Hình 2.{j+1}  /  '+k+((' – '+data[(j-1)//3][0]) if 0<j<52 else ''),j>0)
 if not j:para('Mỗi hình có một khối mã độc lập. Sao chép từ @startuml đến hết @enduml và lưu theo bảng mã UTF-8. Số hình tương ứng với báo cáo Chương 2.')
 p=doc.add_paragraph();p.paragraph_format.line_spacing=Pt(11 if len(s.splitlines())<54 else 9)
 q=p.add_run(s);q.font.name='Consolas';q.font.size=Pt(9 if len(s.splitlines())<54 else 8)
doc.save(P/'PlantUML.docx')

