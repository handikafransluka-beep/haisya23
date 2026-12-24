-- =============================================================================
-- Haisya Pre School — Migrasi 002: Seed Dataset Resmi & Kepala Sekolah
-- Kepala Sekolah : Cynthia Dwi P. Amd.
-- Cakupan Data   : 2 Kelas (Abu Bakar & Umar), 27 Siswa, 93 Indikator (+B.15),
--                  2.511 Nilai Baseline (UMUM & BTQ), 27 Raport (19 PUBLISHED, 8 DRAFT)
-- =============================================================================
-- Legenda kode nilai ringkas:
--   UMUM : 4=BSB, 3=BSH, 2=MB, 1=BB, V=V BSB (warning), X=X BSB (warning)
--   BTQ  : M=MUMTAZ, J=J. JIDDAN, Y=JAYYID, Q=MAQBUL
-- =============================================================================

BEGIN;

DO $seed$
DECLARE
  v_principal text := 'Cynthia Dwi P. Amd.';
  v_school_id text;
  v_ay_id     text;
  v_sem_id    text;
  v_cls_ab    text;
  v_cls_um    text;
  v_stu_id    text;
  v_ind_id    text;
  v_ind_map   jsonb := '{}'::jsonb;
  v_codes     jsonb := $json$["A.01","A.02","A.03","A.04","A.05","A.06","A.07","A.08","A.09","A.10","A.11","A.12","A.13","A.14","B.01","B.02","B.03","B.04","B.05","B.06","B.07","B.08","B.09","B.10","B.11","B.12","B.13","B.15","B.14","C.01","C.02","C.03","C.04","C.05","C.06","C.07","C.08","C.09","C.10","C.11","C.12","C.13","C.14","C.15","C.16","C.17","C.18","C.19","C.20","C.21","C.22","C.23","C.24","D.01","D.02","D.03","D.04","D.05","D.06","D.07","D.08","E.01","E.02","E.03","E.04","E.05","E.06","E.07","E.08","E.09","E.10","G.01","G.02","G.03","G.04","G.05","G.06","G.07","G.08","G.09","G.10","G.11","G.12","G.13","H.01","H.02","H.03","H.04","H.05","H.06","H.07","H.08","H.09"]$json$::jsonb;
  v_inds      jsonb := $json$[["ind-30","A","A.1","A.01","MENGENAL TAUHID RUBUBIYAH (ALLAH SEBAGAI PENCIPTA)","Mengenal Tauhid Rububiyah (allah Sebagai Pencipta)","UMUM",1],["ind-31","A","A.1","A.02","MENGUCAP SALAM BILA MASUK KELAS","Mengucap Salam Bila Masuk Kelas","UMUM",2],["ind-32","A","A.1","A.03","MENGIKUTI BACAAN DO'A DAN DZIKIR PAGI","Mengikuti Bacaan Do'a dan Dzikir Pagi","UMUM",3],["ind-33","A","A.1","A.04","MENGENAL KALIMAT TAUHID DAN ARTINYA","Mengenal Kalimat Tauhid dan Artinya","UMUM",4],["ind-34","A","A.1","A.05","MENGENAL PERTANYAAN AQIDAH","Mengenal Pertanyaan Aqidah","UMUM",5],["ind-35","A","A.1","A.06","MEMAHAMI PERTANYAAN AQIDAH","Memahami Pertanyaan Aqidah","UMUM",6],["ind-36","A","A.2","A.07","MEMPRAKTIKAN ADAB TERHADAP GURU","Mempraktikan Adab Terhadap Guru","UMUM",7],["ind-37","A","A.2","A.08","MEMPRAKTIKAN ADAB MAKAN DAN MINUM","Mempraktikan Adab Makan dan Minum","UMUM",8],["ind-38","A","A.2","A.09","MEMPRAKTIKAN ADAB TERHADAP TEMAN","Mempraktikan Adab Terhadap Teman","UMUM",9],["ind-39","A","A.2","A.10","MEMPRAKTIKAN ADAB BELAJAR","Mempraktikan Adab Belajar","UMUM",10],["ind-40","A","A.2","A.11","MEMPRAKTIKAN ADAB BERMAIN","Mempraktikan Adab Bermain","UMUM",11],["ind-41","A","A.2","A.12","MEMAHAMI NIKMAT YANG DIBERIKAN ALLAH DAN CARA MENSYUKURINYA","Memahami Nikmat yang Diberikan Allah dan Cara Mensyukurinya","UMUM",12],["ind-42","A","A.2","A.13","MENGETAHUI ADAB TERHADAP ORANGTUA","Mengetahui Adab Terhadap Orangtua","UMUM",13],["ind-43","A","A.2","A.14","MENGETAHUI ADAB DI MASJID","Mengetahui Adab di Masjid","UMUM",14],["ind-44","B","B.1","B.01","MENGENAL DAN MEMBEDAKAN WARNA","Mengenal dan Membedakan Warna","UMUM",15],["ind-45","B","B.1","B.02","MENGENAL SIMBOL ANGKA 1-10","Mengenal Simbol Angka 1-10","UMUM",16],["ind-46","B","B.1","B.03","DAPAT MENGHITUNG JUMLAH BENDA (1-10)","Dapat Menghitung Jumlah Benda (1-10)","UMUM",17],["ind-47","B","B.2","B.04","MENGENAL DAN MAU MERABA BERBAGAI TEKSTUR","Mengenal dan Mau Meraba Berbagai Tekstur","UMUM",18],["ind-48","B","B.2","B.05","MENDENGAR SUARA DAN MERESPONNYA","Mendengar Suara dan Meresponnya","UMUM",19],["ind-49","B","B.2","B.06","MAMPU MENGKOORDINASIKAN ANGGOTA TUBUH","Mampu Mengkoordinasikan Anggota Tubuh","UMUM",20],["ind-50","B","B.2","B.07","MAMPU MEMBEDAKAN BESAR DAN KECIL","Mampu Membedakan Besar dan Kecil","UMUM",21],["ind-51","B","B.2","B.08","MENGENAL BENTUK","Mengenal Bentuk","UMUM",22],["ind-52","B","B.2","B.09","MENGENAL RASA MAKANAN","Mengenal Rasa Makanan","UMUM",23],["ind-53","B","B.3","B.10","MENGENAL OTAK DAN BAGIANNYA","Mengenal Otak dan Bagiannya","UMUM",24],["ind-54","B","B.3","B.11","MENGENAL MATA DAN TELINGA","Mengenal Mata dan Telinga","UMUM",25],["ind-55","B","B.3","B.12","MENGETAHUI CARA MEMBERSIHKAN TUBUH","Mengetahui Cara Membersihkan Tubuh","UMUM",26],["ind-56","B","B.3","B.13","MENGENAL KOMPOS","Mengenal Kompos","UMUM",27],["ind-57","B","B.3","B.14","MENGENAL PULAU JAWA (PAKAIAN, MAKANAN DAN HEWAN KHAS)","Mengenal Pulau Jawa (pakaian, Makanan dan Hewan Khas)","UMUM",28],["ind-58","C","C.1","C.01","DAPAT BERJALAN DI ATAS PAPAN TITIAN","Dapat Berjalan di Atas Papan Titian","UMUM",29],["ind-59","C","C.1","C.02","BERJALAN LURUS","Berjalan Lurus","UMUM",30],["ind-60","C","C.1","C.03","BERJALAN MIRING","Berjalan Miring","UMUM",31],["ind-61","C","C.1","C.04","BERJALAN JONGKOK","Berjalan Jongkok","UMUM",32],["ind-62","C","C.1","C.05","BERJALAN JINJIT","Berjalan Jinjit","UMUM",33],["ind-63","C","C.1","C.06","BERJALAN MUNDUR","Berjalan Mundur","UMUM",34],["ind-64","C","C.1","C.07","BERJALAN MENGIKUTI GARIS","Berjalan Mengikuti Garis","UMUM",35],["ind-65","C","C.1","C.08","MELOMPAT DENGAN DUA KAKI","Melompat dengan Dua Kaki","UMUM",36],["ind-66","C","C.1","C.09","MELOMPAT ZIG ZAG","Melompat Zig Zag","UMUM",37],["ind-67","C","C.1","C.10","NAIK TURUN TANGGA","Naik Turun Tangga","UMUM",38],["ind-68","C","C.1","C.11","MENGIKUTI GERAKAN HEWAN","Mengikuti Gerakan Hewan","UMUM",39],["ind-69","C","C.1","C.12","MENGIKUTI GERAKAN SENAM SEDERHANA","Mengikuti Gerakan Senam Sederhana","UMUM",40],["ind-70","C","C.1","C.13","MELAKUKAN GERAKAN MERANGKAK","Melakukan Gerakan Merangkak","UMUM",41],["ind-71","C","C.1","C.14","MAMPU MELEMPAR BENDA SECARA TERARAH","Mampu Melempar Benda Secara Terarah","UMUM",42],["ind-72","C","C.2","C.15","MENEMPEL BENDA","Menempel Benda","UMUM",43],["ind-73","C","C.2","C.16","MENGGUNTING KERTAS MENGIKUTI GARIS","Menggunting Kertas Mengikuti Garis","UMUM",44],["ind-74","C","C.2","C.17","MENCABUT DAN MENEKAN","Mencabut dan Menekan","UMUM",45],["ind-75","C","C.2","C.18","MENGONTROL GERAKAN TANGAN SAAT MENGGUNAKAN PENSIL/KRAYON","Mengontrol Gerakan Tangan saat Menggunakan Pensil/krayon","UMUM",46],["ind-76","C","C.2","C.19","MEWARNAI GAMBAR SEDERHANA","Mewarnai Gambar Sederhana","UMUM",47],["ind-77","C","C.2","C.20","MENJEPIT MENGGUNAKAN DUA JARI","Menjepit Menggunakan Dua Jari","UMUM",48],["ind-78","C","C.2","C.21","MENYOBEK KERTAS","Menyobek Kertas","UMUM",49],["ind-79","C","C.2","C.22","MENGGAMBAR BENTUK SEDERHANA","Menggambar Bentuk Sederhana","UMUM",50],["ind-80","C","C.2","C.23","TRACING GARIS DAN HURUF HIJAIYAH","Tracing Garis dan Huruf Hijaiyah","UMUM",51],["ind-81","C","C.2","C.24","MELIPAT KERTAS","Melipat Kertas","UMUM",52],["ind-82","D","D.1","D.01","MERESPON KETIKA NAMANYA DIPANGGIL","Merespon Ketika Namanya Dipanggil","UMUM",53],["ind-83","D","D.1","D.02","DAPAT MENYEBUT NAMA","Dapat Menyebut Nama","UMUM",54],["ind-84","D","D.1","D.03","MEMAHAMI DAN MELAKSANAKAN PERINTAH SEDERHANA","Memahami dan Melaksanakan Perintah Sederhana","UMUM",55],["ind-85","D","D.1","D.04","MENDENGARKAN DAN MEMAHAMI CERITA","Mendengarkan dan Memahami Cerita","UMUM",56],["ind-86","D","D.2","D.05","MENUNJUKKAN EKSPRESI MUKA, SIKAP DAN GERAK TUBUH SAAT BERKOMUNIKASI","Menunjukkan Ekspresi Muka, Sikap dan Gerak Tubuh saat Berkomunikasi","UMUM",57],["ind-87","D","D.2","D.06","DAPAT MENJAWAB PERTANYAAN SEDERHANA","Dapat Menjawab Pertanyaan Sederhana","UMUM",58],["ind-88","D","D.2","D.07","BERCERITA DENGAN KALIMAT SEDERHANA","Bercerita dengan Kalimat Sederhana","UMUM",59],["ind-89","D","D.2","D.08","KEJELASAN ARTIKULASI DALAM BERBICARA","Kejelasan Artikulasi Dalam Berbicara","UMUM",60],["ind-90","E","E.1","E.01","MEMBUKA & MENUTUP BOTOL DAN TEMPAT BEKAL SENDIRI","Membuka & Menutup Botol dan Tempat Bekal Sendiri","UMUM",61],["ind-91","E","E.1","E.02","MAKAN MENGGUNAKAN ALAT MAKAN","Makan Menggunakan Alat Makan","UMUM",62],["ind-92","E","E.1","E.03","MENCUCI TANGAN SENDIRI","Mencuci Tangan Sendiri","UMUM",63],["ind-93","E","E.1","E.04","MENUANG DAN MENGADUK BENDA CAIR","Menuang dan Mengaduk Benda Cair","UMUM",64],["ind-94","E","E.2","E.05","MENYELESAIKAN KEGIATAN SECARA MANDIRI","Menyelesaikan Kegiatan Secara Mandiri","UMUM",65],["ind-95","E","E.2","E.06","MEMBUANG SAMPAH PADA TEMPATNYA","Membuang Sampah pada Tempatnya","UMUM",66],["ind-96","E","E.2","E.07","MERAPIKAN MAINAN SETELAH DIGUNAKAN","Merapikan Mainan Setelah Digunakan","UMUM",67],["ind-97","E","E.2","E.08","BERTANGGUNG JAWAB TERHADAP BARANG PRIBADINYA","Bertanggung Jawab Terhadap Barang Pribadinya","UMUM",68],["ind-98","E","E.2","E.09","MELEPAS DAN MENGGUNAKAN SEPATU SENDIRI","Melepas dan Menggunakan Sepatu Sendiri","UMUM",69],["ind-99","E","E.2","E.10","DAPAT  MENULIS NAMA PANGGILAN SENDIRI","Dapat Menulis Nama Panggilan Sendiri","UMUM",70],["ind-100","G","G.1","G.01","MAMPU BERBAUR DAN BERMAIN BERSAMA TEMAN","Mampu Berbaur dan Bermain Bersama Teman","UMUM",71],["ind-101","G","G.1","G.02","MAMPU BEKERJASAMA DENGAN GURU DAN TEMAN","Mampu Bekerjasama dengan Guru dan Teman","UMUM",72],["ind-102","G","G.1","G.03","MENYELESAIKAN TUGAS YANG DIBERIKAN DENGAN BAIK","Menyelesaikan Tugas yang Diberikan dengan Baik","UMUM",73],["ind-103","G","G.1","G.04","MAU BERHENTI BERMAIN PADA WAKTUNYA","Mau Berhenti Bermain pada Waktunya","UMUM",74],["ind-104","G","G.1","G.05","MAU MEMILIH MAINAN YANG DISUKAI","Mau Memilih Mainan yang Disukai","UMUM",75],["ind-105","G","G.1","G.06","MAU BERBAGI MAINAN MAUPUN MAKANAN","Mau Berbagi Mainan Maupun Makanan","UMUM",76],["ind-106","G","G.1","G.07","MULAI MEMAHAMI ATURAN SEDERHANA DAN MEMATUHINYA","Mulai Memahami Aturan Sederhana dan Mematuhinya","UMUM",77],["ind-107","G","G.2","G.08","MAMPU MENGELOLA PERASAAN","Mampu Mengelola Perasaan","UMUM",78],["ind-108","G","G.2","G.09","BERSABAR MENUNGGU GILIRAN","Bersabar Menunggu Giliran","UMUM",79],["ind-109","G","G.2","G.10","BERANI MEMIMPIN DOA","Berani Memimpin Doa","UMUM",80],["ind-110","G","G.2","G.11","MAMPU MENGUNGKAPKAN PERASAAN","Mampu Mengungkapkan Perasaan","UMUM",81],["ind-111","G","G.2","G.12","MEMPRKTIKKAN KATA AJAIB (MAAF, TOLONG, TERIMAKASIH)","Memprktikkan Kata Ajaib (maaf, Tolong, Terimakasih)","UMUM",82],["ind-112","G","G.2","G.13","MAU MENJAWAB SAPAAN DENGAN RAMAH","Mau Menjawab Sapaan dengan Ramah","UMUM",83],["ind-113","H","H.1","H.01","PENCAPAIAN HURUF HIJAIYAH ASLI (HAMZAH-SHOD)","Pencapaian Huruf Hijaiyah Asli (Hamzah–Shod)","BTQ",84],["ind-114","H","H.1","H.02","MENGENAL KOSAKATA B. ARAB BERAWAL HAMZAH-SHOD","Mengenal Kosakata B. Arab Berawal Hamzah-shod","BTQ",85],["ind-115","H","H.2","H.03","MENGHAFAL SURAT AL-FATIHAH","Menghafal Surat Al-Fatihah","BTQ",86],["ind-116","H","H.2","H.04","MENGHAFAL SURAT AN-NABA 1-6","Menghafal Surat An-Naba 1-6","BTQ",87],["ind-117","H","H.2","H.05","MENGHAFAL HADIST MENUTUP AURAT","Menghafal Hadist Menutup Aurat","BTQ",88],["ind-118","H","H.2","H.06","MENGHAFAL HADIST MENUNTUT ILMU","Menghafal Hadist Menuntut Ilmu","BTQ",89],["ind-119","H","H.2","H.07","MENGHAFAL LARANGAN MARAH","Menghafal Larangan Marah","BTQ",90],["ind-120","H","H.2","H.08","MENGHAFAL HADIST ADAB MAKAN","Menghafal Hadist Adab Makan","BTQ",91],["ind-121","H","H.3","H.09","MENGETAHUI GERAKAN WUDHU SESUAI SUNNAH","Mengetahui Gerakan Wudhu Sesuai Sunnah","BTQ",92],["ind-122","B","B.2","B.15","MENCOCOKKAN HURUF HIJAIYAH","Mencocokkan Huruf Hijaiyah","UMUM",93]]$json$::jsonb;
  v_students  jsonb := $json$[["AB",1,"HPS-AB-001","stu-ab-001","Aira Izzati Aulia","444433444444444443444444443434444444444444444444444444444444444444443444444444344444MJMJMJJYY","Masyaa Allah ananda Aira mengalami perkembangan yang sangat baik pada hampir seluruh aspek perkembangan, sangat mandiri dan cukup percaya diri. Ananda memiliki adab yang baik,  berhati lembut dan berempati tinggi  sehingga mudah sekali peduli dan membantu teman-teman maupun guru. Aira juga memiliki kepekaan perasaan yang baik dalam merespon situasi dan interaksi sosial sehingga ketika menghadapi situasi yang tidak sesuai harapan, terkadang Aira menunjukkan kesedihan yang mendalam. Kedepannya Aira perlu terus mendapatkan pendampingan dan penguatan positif untuk mengenali, mengungkapkan serta mengelola perasaannya dengan lebih nyaman. Teruslah bertumbuh menjadi pribadi yang penuh kasih sayang, peduli dan percaya diri Aira soliha. Baarokallahu fiik.","Kedepannya Aira perlu terus mendapatkan pendampingan dan penguatan positif untuk mengenali, mengungkapkan serta mengelola perasaannya dengan lebih nyaman."],["AB",2,"HPS-AB-002","stu-ab-002","Ayub Abdillah","4434334333334443V4444443443344444444444444443433443334444444444444434434344443434434YYYYMJJYY","Alhamdulillah ananda Ayub mengalami perkembangan yang baik, terutama pada aspek motorik kasar, bahasa dan kemandirian. Ananda Ayub sangat ramah , ceria dan penuh kasih sayang sehingga terkadang senang membantu teman. Dalam hal ketertiban alhamdulillan Ayub sedang berproses menjadi lebih baik dari hari ke hari. Ayub merupakan anak yang memiliki kebutuhan eksplorasi gerak yang cukup tinggi, Ayub menunjukkan ketertarikan untuk belajar melalui aktivitas yang melibatkan gerakan dan pengalaman langsung dan yang sesuai dengan minatnya. Ayub juga masih membutuhkan stimulasi dan pendampingan dalam menguatkan motorik halusnya. Semangat bertumbuh, semoga Allah mudahkan selalu. Baarokallahu fiik.","Ayub merupakan anak yang memiliki kebutuhan eksplorasi gerak yang cukup tinggi, Ayub menunjukkan ketertarikan untuk belajar melalui aktivitas yang melibatkan gerakan dan pengalaman langsung dan yang sesuai dengan minatnya. Ayub juga masih membutuhkan stimulasi dan pendampingan dalam menguatkan motorik halusnya."],["AB",3,"HPS-AB-003","stu-ab-003","Elzio Devanka Al Zhafran","4334443444434444X3444444443444444444444444444444444444444444434444443443334443344444MJMMMMMYJ","Masyaa Allah ananda Zio mengalami perkembangan yang sangat baik pada hampir seluruh aspek perkembangan, terutama kemampuan kognitif, fisik motorik dan bahasa. Ananda zio sangat percaya diri dan suka menyampaikan pendapatnya, serta memiliki daya imajinasi tinggi. Zio masih butuh pendampingan dan dukungan dalam mengelola perasaannya terutama ketika merasa kecewa. Semangat bertumbuh Zio. Baarokallahu fiik","Zio masih butuh pendampingan dan dukungan dalam mengelola perasaannya terutama ketika merasa kecewa."],["AB",4,"HPS-AB-004","stu-ab-004","Garin Nea Abinaya","4444434333444444X4444444444444444444444444444444444444443444444444444444344443444444JJMJMMMYJ","Masyaa Allah ananda Garin mengalami perkembangan yang sangat baik pada hampir seluruh aspek perkembangan, terutama pada kognitif, fisik motorik dan bahasa. Ananda juga sangat mandiri dan percaya diri. Alhamdulillah saat ini Garin sudah  merasa nyaman dan aman di kelas dan selalu ceria bermain bersama teman-teman. Perkembangan interaksi sosial yang baik ini terkadang membuat Garin senang bercanda dengan teman saat guru menyampaikan pembelajaran sehingga Garin masih butuh dibimbing dalam pembiasaan dan pendampingan yang konsisten dalam mengendalikan diri dan menyimak. Semangat bertumbuh Garin. Baarokallahu fiik.","Perkembangan interaksi sosial yang baik ini terkadang membuat Garin senang bercanda dengan teman saat guru menyampaikan pembelajaran sehingga Garin masih butuh dibimbing dalam pembiasaan dan pendampingan yang konsisten dalam mengendalikan diri dan menyimak."],["AB",5,"HPS-AB-005","stu-ab-005","Khalisa Nazra","434444444443444444444444443444444444444444444444444444444444444444444444444444444343MJMJMMMYJ","Masyaa Allah ananda Nazra mengalami perkembangan yang sangat baik pada hampir seluruh aspek perkembangan, terutama pada kognitif, fisik motorik dan bahasa. Ananda juga mempunyai kemandirian yang sangat baik. Alhamdulillah saat ini Nazra sudah  merasa nyaman dan aman di kelas dan ceria bermain bersama teman-teman.  Nazra juga sudah mulai mau mengikuti kegiatan di awal pembelajaran meskipun masih butuh pendampingan dalam membangun semangat di pagi hari dan dalam menumbuhkan rasa percaya diri. Semangat bertumbuh Nazra. Baarokallahu fiik.","Nazra juga sudah mulai mau mengikuti kegiatan di awal pembelajaran meskipun masih butuh pendampingan dalam membangun semangat di pagi hari dan dalam menumbuhkan rasa percaya diri."],["AB",6,"HPS-AB-006","stu-ab-006","Hamzah Ghazy Permana","434444444444444443444434444434444444444444444444444434444444444444444444444444444444MYMMMMMYJ","Masyaa Allah ananda Hamzah mengalami perkembangan yang sangat baik pada hampir seluruh aspek perkembangan, terutama pada sosial emosi, fisik motorik dan bahasa. Hamzah juga sangat mandiri dan memiliki adab yang baik. Alhamdulillah saat ini Hamzah sudah mampu membangun semangat di awal pembelajaran saat pagi hari. Semangat bertumbuh Hamzah. Baarokallahu fiik.",""],["AB",7,"HPS-AB-007","stu-ab-007","Hana Muhibbah Ilayya Hayyin","4434444433333442X4444443444434444444444444444433444444443444434444444444343443444344JYMJMMMYJ","Masyaa Allah ananda Hana mengalami perkembangan yang baik terutama pada aspek bahasa dan motorik kasar. Ananda Hana anak yang ramah , ceria dan cukup mandiri di kelas. Hana masih memerlukan pendampingan yang konsisten dalam menerapkan adab bermain dan belajar. Alhamdulillah Hana berprogres pada kemampuan motorik halusnya dan masih membutuhkan pendampingan lebih di rumah. Semangat bertumbuh Hana. Baarokallahu fiik.","Hana masih memerlukan pendampingan yang konsisten dalam menerapkan adab bermain dan belajar. Alhamdulillah Hana berprogres pada kemampuan motorik halusnya dan masih membutuhkan pendampingan lebih di rumah."],["AB",8,"HPS-AB-008","stu-ab-008","Muhammad Zebaniyah Zhahizinda","4444444444434444X4444444343434444444444444444443444444444444444444444444444444444444MJMMMMMJJ","masyaa Allah ananda Zeba mengalami perkembangan di hampir seluruh aspek, terutama pada aspek motorik kasar, bahasa dan kemandirian. Zeba selalu bersemangat saat dzikir pagi,mengikuti aturan kelas dan memiliki adab yang baik. Zeba juga kuat dalam muatan lokal BTQ seperti mengenal huruf hijaiyah dan hafalan.  Motorik halus Zeba juga berprogres dengan baik dan masih butuh pendampingan lebih di rumah. Semangat bertumbuh Zeba. Baarokallahu fiik","Motorik halus Zeba juga berprogres dengan baik dan masih butuh pendampingan lebih di rumah."],["AB",9,"HPS-AB-009","stu-ab-009","Rahel Mariyah","444444433333334234444433443434444444444444444433443444443444444444434434344443344333YYYJMMMYY","Masyaa Allah ananda Rahel berkembang baik pada semester ini terutama dalam aspek motorik kasar dan bahasa. Ananda juga sudah mulai banyak bercerita tentang pengalamannya dan bermain bersama teman  yang menandakan ananda sudah merasa nyaman dan percaya diri di kelas. Rahel masih perlu pendampingan dalam hal mempraktikan adab belajar dan bermain bersama teman serta membutuhkan pendampingan lebih dalam menstimulasi motorik halus di rumah. Semangat bertumbuh Rahel. Baarokallahu fiik","Rahel masih perlu pendampingan dalam hal mempraktikan adab belajar dan bermain bersama teman serta membutuhkan pendampingan lebih dalam menstimulasi motorik halus di rumah."],["AB",10,"HPS-AB-010","stu-ab-010","Sheza Almahyra","444444434443444444444424443434444444444444444444444444444444434444444444444444444344MYMQMMMYJ","Masyaa Allah Sheza mengalami perkembangan yang sangat baik terutama pada aspek fisik motorik, kemandirian dan bahasa. Sheza anak yang tenang dan memiliki adab yang baik di kelas. Sheza disukai teman-temannya karena memiliki adab yang baik dalam berteman. Sheza masih memerlukan dukungan dalam mengungkapkan perasaannya dan pendampingan lebih dalam menghafal surat An Naba di rumah. Semangat bertumbuh Sheza. Baarokallahu fiik.","Sheza masih memerlukan dukungan dalam mengungkapkan perasaannya dan pendampingan lebih dalam menghafal surat An Naba di rumah."],["AB",11,"HPS-AB-011","stu-ab-011","Umar Uwais","4334334443433342X4444343443434444444444444444443444434443434244434444434444443444444YQYQQQQQY","Masyaa Allah ananda Umar mengalami perkembangan yang baik terutama pada aspek motorik kasar dan sosial emosi. Ananda sangat ramah dan cukup mandiri di kelas.  Alhamdulillah umar saat ini sudah mulai mengikuti aturan kelas. Umar memiliki daya imajinasi tinggi ketika menyusun lego dan senang sekali berpendapat dan berbagi  pengalaman saat di kelas. Alhamdulillah Umar berprogres dalam perkembangan motorik halusnya. Umar memerlukan pendampingan lebih dalam muatan BTQ seperti mengenal huruf hijaiyah dan hafalan di rumah. Semangat bertumbuh Umar. Baarokallahu fiik.","Umar memerlukan pendampingan lebih dalam muatan BTQ seperti mengenal huruf hijaiyah dan hafalan di rumah."],["AB",12,"HPS-AB-012","stu-ab-012","Zaid Abdil Barr Wardana","4444444444434344V4444443443434444444444444444444444434444444444444444444444444444444JYMJMMMYJ","",""],["AB",13,"HPS-AB-013","stu-ab-013","Aisyah Aurelia Jasmine","4444444444444444X4444443444444444444444444444444444444444444444444444444444444444444JJMJMMMJJ","",""],["AB",14,"HPS-AB-014","stu-ab-014","Muhammad Abil Khoir Utomo","433444434343434444444443434434444444444444443433443334443444444434433434444443444344MYMYMMMYY","Masyaa Allah Abil mengalami perkembangan yang baik terutama pada aspek motorik kasar dan bahasa. Ananda juga sudah mulai bercerita dan membagikan pengalaman pribadinya yang menandakan ananda telah merasa nyaman dan percaya diri di kelas. Alhamdulillah Abil telah berprogres pada kemandiriannya dan tanggung jawab terhadap barang pribadinya meskipun masih butuh mendapatkan pendampingan lebih. Selain itu Abil juga membutuhkan pendampingan yang konsisten terutama pada aspek motorik halusnya di rumah. Semangat bertumbuh Abil. Baarokallahu fiik.","Alhamdulillah Abil telah berprogres pada kemandiriannya dan tanggung jawab terhadap barang pribadinya meskipun masih butuh mendapatkan pendampingan lebih. Selain itu Abil juga membutuhkan pendampingan yang konsisten terutama pada aspek motorik halusnya di rumah."],["UM",1,"HPS-UM-001","stu-um-001","Alula Cindra","444444444444434443444344444444444444444444444444444444444444444444444444444444444444JJMJMMMYJ","Masyaa Allah ananda Alula mengalami perkembangan yang sangat baik terutama pada aspek fisik motorik, bahasa , kemandirian dan sosial emosi. Alula anak yang ramah, ceria, santun dan memiliki adab yang baik di kelas. Alula senang bercerita dan berbagi pengalaman di kelas.  Alula sangat berminat dan berbakat dalam kegiatan menggambar. Alula juga berprogres baik pada muatan lokal BTQ terutama dalam menghafal surat An Naba. Semangat bertumbuh Alula. Baarokallahu fiik.",""],["UM",2,"HPS-UM-002","stu-um-002","Arumi Huwaida Asyari","443444444344334444444443443444444444444444443444444444444444444444443444444443444444MJMJMMMJJ","Masyaa Allah ananda Arumi berkembang sangat baik pada hampir seluruh aspek seperti fisik motorik, kemandirian, dan bahasa. Arumi anak yang selalu bersemangat dan ceria, mempunyai bakat kepemimpinan yang baik, senang bercerita dan berbagi pengalaman. Pada muatan lokal BTQ, Arumi juga berprogres dengan baik. Arumi juga memiliki kemampuan interaksi sosial yang tinggi sehingga terkadang masih membutuhkan arahan dan pendampingan dalam menerapkan adab bermain dan belajar.  Semangat bertumbuh Arumi. Baarokallahu fiik.","Arumi juga memiliki kemampuan interaksi sosial yang tinggi sehingga terkadang masih membutuhkan arahan dan pendampingan dalam menerapkan adab bermain dan belajar."],["UM",3,"HPS-UM-003","stu-um-003","Arzaquna Eginhardt Alfaredza","433423444444344224434433444434444444444444443444444444443444344434444344444444334444YQYQQQQQY","Alhamdulillah ananda Egin mengalami perkembangan yang baik, terutama pada aspek motorik kasar dan motorik halus. Egin anak yang mandiri, ceria dan senang bercerita juga berbagi pengalaman di kelas. Egin selalu bersemangat dalam setiap kegiatan sehingga terkadang ingin selalu menjadi yang pertama namun alhamdulillah saat ini Egin sudah mulai belajar bersabar dalam menunggu giliran. Egin masih membutuhkan pendampingan yang konsisten dalam berhitung dan muatan lokal BTQ seperti mengenal huruf hijaiyah dan hafalan. Dalam kontrol gerak Egin membutuhkan stimulasi sensori terutama dalam mengkoordinasikan anggota tubuh. Semangat bertumbuh Egin. Baarokallahu fiik.","Egin masih membutuhkan pendampingan yang konsisten dalam berhitung dan muatan lokal BTQ seperti mengenal huruf hijaiyah dan hafalan. Dalam kontrol gerak Egin membutuhkan stimulasi sensori terutama dalam mengkoordinasikan anggota tubuh."],["UM",4,"HPS-UM-004","stu-um-004","Briza Iora Syazani","443444444344334444444234443434444444444444443444444444444444444444444444444443444444MJMJMMMJJ","Masyaa Allah ananda Iora berkembang sangat baik pada hampir seluruh aspek seperti fisik motorik, kemandirian, dan bahasa. Iora anak yang ramah, selalu bersemangat dan ceria, senang bercerita dan berbagi pengalaman di kelas. Pada muatan lokal BTQ, Iora juga berprogres dengan baik. Iora juga memiliki kemampuan interaksi sosial yang tinggi sehingga terkadang masih membutuhkan arahan dan pendampingan dalam menerapkan adab bermain dan belajar.  Semangat bertumbuh Iora. Baarokallahu fiik.","Iora juga memiliki kemampuan interaksi sosial yang tinggi sehingga terkadang masih membutuhkan arahan dan pendampingan dalam menerapkan adab bermain dan belajar."],["UM",5,"HPS-UM-005","stu-um-005","Cleira Zeline Fayolla","443444444444334344444233443444444444444444444434444444443444434444443443444444444334JYMJMMMQJ","Masyaa Allah ananda Cleira mengalami perkembangan yang baik terutama pada aspek fisik motorik dan bahasa. Ananda Cleira anak yang yang murah senyum dan sopan. Cleira juga sudah mulai bercerita dan berbagi pengalaman. Alhamdulillah Cleira sudah mulai berprogres dalam aspek kemandirian dan sosial emosi  meskipun masih membutuhkan pendampingan dan dukungan terutama dalam membangun  kemandirian dan kepercayaan diri menyampaikan perasaan dan keinginan terhadap orang lain. Ceira juga masih membutuhkan bantuan dalam mengenal bentuk dan menghafal hadist adab makan. Semangat bertumbuh Cleira. Baarokallahu fiik","Alhamdulillah Cleira sudah mulai berprogres dalam aspek kemandirian dan sosial emosi meskipun masih membutuhkan pendampingan dan dukungan terutama dalam membangun kemandirian dan kepercayaan diri menyampaikan perasaan dan keinginan terhadap orang lain. Ceira juga masih membutuhkan bantuan dalam mengenal bentuk dan menghafal hadist adab makan."],["UM",6,"HPS-UM-006","stu-um-006","Gamila Raihana Inaya","444444444444444444444434444444444444444444444443443444444444344444444444444444444444YYMJMMMJJ","Masyaa Allah ananda Gamila mengalami perkembangan yang sangat baik pada hampir seluruh aspek terutama pada aspek moral dan nilai agama, kognitif, bahasa dan sossial emosi. Ananda merupakan anak yang selalu ceria, bersemangat, mandiri, percaya diri dan memiliki adab yang baik di kelas. Kegiatan stimulasi dapat lebih difokuskan pada peningkatan kejelasan artikulasi dalam berbicara melalui kegiatan bercakap-cakap, bercerita, membaca buku bersama dan permainan bahasa yang menyenangkan di rumah. Ananda juga masih butuh pendampingan di rumah dalam memuroja'ah huruf hijaiyah dan hafalan kosakata bahasa Arab.  Semangat bertumbuh Gamila. Baarokallahu fiik","Kegiatan stimulasi dapat lebih difokuskan pada peningkatan kejelasan artikulasi dalam berbicara melalui kegiatan bercakap-cakap, bercerita, membaca buku bersama dan permainan bahasa yang menyenangkan di rumah. Ananda juga masih butuh pendampingan di rumah dalam memuroja'ah huruf hijaiyah dan hafalan kosakata bahasa Arab."],["UM",7,"HPS-UM-007","stu-um-007","Khidr Ali","443433443333434244444433343444444444444444444444444434443444444444434434344443444444JYYQJJJQY","Masyaa Allah ananda Khidr berkembang baik pada semester ini terutama dalam aspek fisik motorik dan bahasa. Ananda anak yang penyayang, selalu bersemangat dan ceria. Ananda masih butuh arahan dan pendampingan dalam menerapkan adab bermain dan belajar di kelas. Khidr juga membutuhkan pendampingan lebih pada  kegiatan mengenal simbol angka dan muroja'ah hafalan An Naba di rumah. Semangat bertumbuh Khidr. Baarokallahu fiik.","Ananda masih butuh arahan dan pendampingan dalam menerapkan adab bermain dan belajar di kelas. Khidr juga membutuhkan pendampingan lebih pada kegiatan mengenal simbol angka dan muroja'ah hafalan An Naba di rumah."],["UM",8,"HPS-UM-008","stu-um-008","Muhammad Aqmar Qistan Nizama","444444444444334444444444443444444444444444444444444434444444444444444444444444444444MJMMMMMMJ","",""],["UM",9,"HPS-UM-009","stu-um-009","Saabira Faranisa Aznii","444433443443344444444233443434444444444444443444444434433434444444444444444444444444JJMJMMJMJ","",""],["UM",10,"HPS-UM-010","stu-um-010","Salim Abdullah","433443443334444443444444444444444444444444443443443444444444444444444444344443444444MJMMMJMMJ","",""],["UM",11,"HPS-UM-011","stu-um-011","Shanum Azzahra","434434444444444444444444444444444444444444444444444444444444444444444444444444444344JYMMMJMQJ","",""],["UM",12,"HPS-UM-012","stu-um-012","Syafazea Shahia Rahman","444443444444444444444444443444444444444444443444444434444444444444444444444444444444JJMJMMMQJ","",""],["UM",13,"HPS-UM-013","stu-um-013","Fatimah Nuraini","444444444444444444444434443434444444444444444444444444444444344444444444444444344444MJMJMMMJJ","",""]]$json$::jsonb;
  v_ind       jsonb;
  v_stu       jsonb;
  v_code      text;
  v_ch        text;
  v_idx       integer;
  v_raw       text;
  v_norm      text;
  v_scale     text;
  v_raw_btq   text;
  v_warn      text;
  v_cls_id    text;
  v_status    text;
  v_orig      text;
  v_narr      text;
  v_rec_home  text;
  v_hist      jsonb;
  v_r         record;
BEGIN
  -- 1) Sekolah, Kepala Sekolah, Tahun Ajaran & Semester Aktif
  SELECT id INTO v_school_id FROM public.schools ORDER BY created_at ASC LIMIT 1;
  IF v_school_id IS NULL THEN
    v_school_id := 'school-haisya';
    INSERT INTO public.schools (id, name, tagline, logo_url, address, phone, principal_name, institution_identity)
    VALUES (
      v_school_id, 'Haisya Pre School', 'Aku Siap Masuk Sekolah',
      '/assets/aistudio/KOP_HAISYApng_edbe720f.png',
      'Jl. Patriot No.104, RT.005/RW.002, Sudimara Pinang, Kec. Pinang, Kota Tangerang, Banten 15145.',
      '0896-3682-9238', v_principal, 'Lembaga Pendidikan Anak Usia Dini'
    ) ON CONFLICT (id) DO UPDATE SET principal_name = EXCLUDED.principal_name;
  ELSE
    UPDATE public.schools SET principal_name = v_principal WHERE id = v_school_id;
  END IF;

  SELECT id INTO v_ay_id FROM public.academic_years WHERE is_active = true ORDER BY created_at DESC LIMIT 1;
  IF v_ay_id IS NULL THEN SELECT id INTO v_ay_id FROM public.academic_years ORDER BY created_at DESC LIMIT 1; END IF;
  IF v_ay_id IS NULL THEN
    v_ay_id := 'ay-2025-2026';
    INSERT INTO public.academic_years (id, school_id, name, is_active, start_date, end_date)
    VALUES (v_ay_id, v_school_id, '2025/2026', true, '2025-07-14', '2026-06-20')
    ON CONFLICT (name) DO UPDATE SET is_active = true
    RETURNING id INTO v_ay_id;
  END IF;

  SELECT id INTO v_sem_id FROM public.semesters WHERE academic_year_id = v_ay_id AND is_active = true ORDER BY created_at DESC LIMIT 1;
  IF v_sem_id IS NULL THEN SELECT id INTO v_sem_id FROM public.semesters WHERE is_active = true ORDER BY created_at DESC LIMIT 1; END IF;
  IF v_sem_id IS NULL THEN SELECT id INTO v_sem_id FROM public.semesters WHERE academic_year_id = v_ay_id ORDER BY created_at DESC LIMIT 1; END IF;
  IF v_sem_id IS NULL THEN
    v_sem_id := 'sem-2025-ganjil';
    INSERT INTO public.semesters (id, academic_year_id, name, code, period_label, is_active, status, report_date)
    VALUES (v_sem_id, v_ay_id, 'Semester Ganjil 2025/2026', 'GANJIL', 'Juli - Desember 2025', true, 'AKTIF', '2025-12-20')
    ON CONFLICT (academic_year_id, code) DO UPDATE SET is_active = true
    RETURNING id INTO v_sem_id;
  END IF;

  -- 2) Skala Penilaian (UMUM & BTQ sesuai dataset), 7 Domain & 16 Subdomain
  INSERT INTO public.assessment_scales (id, scale_type, code, label, description, rank, color_hex, bg_hex) VALUES
    ('scale-umum-bb',  'UMUM', 'BB',        'Belum Berkembang',            'Ananda masih memerlukan bimbingan dan contoh langsung dari guru dalam melakukan kegiatan.', 1, '#B91C1C', '#FEE2E2'),
    ('scale-umum-mb',  'UMUM', 'MB',        'Mulai Berkembang',            'Ananda mulai menunjukkan kemampuan namun masih membutuhkan pengingat atau pendampingan.', 2, '#B45309', '#FEF3C7'),
    ('scale-umum-bsh', 'UMUM', 'BSH',       'Berkembang Sesuai Harapan',   'Ananda mampu melaksanakan indikator secara mandiri dan konsisten sesuai tahap usianya.', 3, '#0F766E', '#CCFBF1'),
    ('scale-umum-bsb', 'UMUM', 'BSB',       'Berkembang Sangat Baik',      'Ananda melaksanakan indikator dengan sangat baik, konsisten, dan dapat menjadi teladan bagi teman.', 4, '#164B38', '#DCFCE7'),
    ('scale-btq-maqbul',  'BTQ', 'MAQBUL',    'Maqbul (Cukup)',              'Cukup; ananda mulai mengenal dan melafalkan materi BTQ dengan pendampingan guru.', 1, '#B45309', '#FEF3C7'),
    ('scale-btq-jayyid',  'BTQ', 'JAYYID',    'Jayyid (Baik)',               'Baik; ananda mampu menghafal atau mengenal materi BTQ dengan lancar dengan sedikit bantuan.', 2, '#0E7490', '#CFFAFE'),
    ('scale-btq-jjiddan', 'BTQ', 'J. JIDDAN', 'Jayyid Jiddan (Sangat Baik)', 'Sangat Baik; ananda menguasai bacaan/hafalan BTQ dengan baik dan konsisten.', 3, '#1D4ED8', '#DBEAFE'),
    ('scale-btq-mumtaz',  'BTQ', 'MUMTAZ',    'Mumtaz (Istimewa)',           'Istimewa; ananda melafalkan dan menghafal materi BTQ dengan sangat lancar, jelas, dan mandiri.', 4, '#164B38', '#DCFCE7')
  ON CONFLICT (scale_type, code) DO UPDATE SET
    label = EXCLUDED.label,
    description = EXCLUDED.description,
    rank = EXCLUDED.rank,
    color_hex = EXCLUDED.color_hex,
    bg_hex = EXCLUDED.bg_hex;

  INSERT INTO public.domains (id, code, name, scale_type, sort_order, is_active) VALUES
    ('dom-A', 'A', 'Moral dan Nilai Agama', 'UMUM', 1, true),
    ('dom-B', 'B', 'Sensori dan Kognitif', 'UMUM', 2, true),
    ('dom-C', 'C', 'Fisik Motorik', 'UMUM', 3, true),
    ('dom-D', 'D', 'Bahasa', 'UMUM', 4, true),
    ('dom-E', 'E', 'Practical Life Skill dan Kemandirian', 'UMUM', 5, true),
    ('dom-G', 'G', 'Sosial Emosi', 'UMUM', 6, true),
    ('dom-H', 'H', 'Muatan Lokal BTQ', 'BTQ', 7, true)
  ON CONFLICT (code) DO NOTHING;

  INSERT INTO public.subdomains (id, domain_id, code, name, sort_order, is_active) VALUES
    ('sub-A1', (SELECT id FROM public.domains WHERE code='A'), 'A.1', 'Aqidah & Ibadah Harian', 1, true),
    ('sub-A2', (SELECT id FROM public.domains WHERE code='A'), 'A.2', 'Adab & Akhlak Islami', 2, true),
    ('sub-B1', (SELECT id FROM public.domains WHERE code='B'), 'B.1', 'Pra-Matematika & Warna', 3, true),
    ('sub-B2', (SELECT id FROM public.domains WHERE code='B'), 'B.2', 'Stimulasi Sensori & Persepsi', 4, true),
    ('sub-B3', (SELECT id FROM public.domains WHERE code='B'), 'B.3', 'Sains, Lingkungan & Budaya', 5, true),
    ('sub-C1', (SELECT id FROM public.domains WHERE code='C'), 'C.1', 'Motorik Kasar', 6, true),
    ('sub-C2', (SELECT id FROM public.domains WHERE code='C'), 'C.2', 'Motorik Halus', 7, true),
    ('sub-D1', (SELECT id FROM public.domains WHERE code='D'), 'D.1', 'Bahasa Reseptif', 8, true),
    ('sub-D2', (SELECT id FROM public.domains WHERE code='D'), 'D.2', 'Bahasa Ekspresif & Komunikasi', 9, true),
    ('sub-E1', (SELECT id FROM public.domains WHERE code='E'), 'E.1', 'Perawatan Diri & Kebersihan', 10, true),
    ('sub-E2', (SELECT id FROM public.domains WHERE code='E'), 'E.2', 'Kemandirian & Tanggung Jawab', 11, true),
    ('sub-G1', (SELECT id FROM public.domains WHERE code='G'), 'G.1', 'Interaksi & Kerjasama Sosial', 12, true),
    ('sub-G2', (SELECT id FROM public.domains WHERE code='G'), 'G.2', 'Regulasi Emosi & Sikap Santun', 13, true),
    ('sub-H1', (SELECT id FROM public.domains WHERE code='H'), 'H.1', 'Hijaiyah & Bahasa Arab', 14, true),
    ('sub-H2', (SELECT id FROM public.domains WHERE code='H'), 'H.2', 'Tahfidz Surat & Hadits Pilihan', 15, true),
    ('sub-H3', (SELECT id FROM public.domains WHERE code='H'), 'H.3', 'Praktik Wudhu', 16, true)
  ON CONFLICT (code) DO NOTHING;

  -- 3) Pastikan seluruh 93 Indikator ada (92 katalog + indikator baru B.15)
  FOR v_ind IN SELECT value FROM jsonb_array_elements(v_inds) LOOP
    INSERT INTO public.indicators (
      id, domain_id, subdomain_id, code, original_header, title,
      learning_objective, success_criteria, scale_type, sort_order, is_active
    ) VALUES (
      v_ind->>0,
      (SELECT id FROM public.domains WHERE code = v_ind->>1),
      (SELECT id FROM public.subdomains WHERE code = v_ind->>2),
      v_ind->>3, v_ind->>4, v_ind->>5,
      'Mengamati capaian peserta didik pada indikator: ' || (v_ind->>5) || '.',
      CASE WHEN v_ind->>6 = 'BTQ'
        THEN 'Dinilai menggunakan skala Muatan Lokal BTQ (MAQBUL / JAYYID / J. JIDDAN / MUMTAZ).'
        ELSE 'Dinilai menggunakan skala perkembangan umum PAUD (BB / MB / BSH / BSB).'
      END,
      v_ind->>6, (v_ind->>7)::integer, true
    ) ON CONFLICT (code) DO NOTHING;
  END LOOP;

  -- Rapikan typo katalog lama pada indikator E.05
  UPDATE public.indicators
  SET original_header = 'MENYELESAIKAN KEGIATAN SECARA MANDIRI',
      title = 'Menyelesaikan Kegiatan Secara Mandiri',
      learning_objective = 'Mengamati capaian peserta didik pada indikator: Menyelesaikan Kegiatan Secara Mandiri.'
  WHERE code = 'E.05' AND original_header ILIKE '%MENHYELESAIKAN%';

  FOR v_r IN SELECT id, code FROM public.indicators LOOP
    v_ind_map := v_ind_map || jsonb_build_object(v_r.code, v_r.id);
  END LOOP;

  -- 4) Pastikan Kelas Abu Bakar & Umar ada
  SELECT id INTO v_cls_ab FROM public.classes WHERE LOWER(TRIM(name)) IN ('abu bakar', 'kelas abu bakar') LIMIT 1;
  IF v_cls_ab IS NULL THEN
    v_cls_ab := 'cls-abu-bakar';
    INSERT INTO public.classes (id, academic_year_id, name, phase, age_group, description, is_active)
    VALUES (v_cls_ab, v_ay_id, 'Abu Bakar', 'Fondasi', 'PAUD / Pre School', 'Kelas Abu Bakar (14 peserta didik)', true)
    ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, is_active = true
    RETURNING id INTO v_cls_ab;
  END IF;

  SELECT id INTO v_cls_um FROM public.classes WHERE LOWER(TRIM(name)) IN ('umar', 'kelas umar') LIMIT 1;
  IF v_cls_um IS NULL THEN
    v_cls_um := 'cls-umar';
    INSERT INTO public.classes (id, academic_year_id, name, phase, age_group, description, is_active)
    VALUES (v_cls_um, v_ay_id, 'Umar', 'Fondasi', 'PAUD / Pre School', 'Kelas Umar (13 peserta didik)', true)
    ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, is_active = true
    RETURNING id INTO v_cls_um;
  END IF;

  -- 5) Sinkronkan 27 siswa, 2.511 nilai baseline & 27 raport semester
  FOR v_stu IN SELECT value FROM jsonb_array_elements(v_students) LOOP
    v_cls_id := CASE WHEN v_stu->>0 = 'AB' THEN v_cls_ab ELSE v_cls_um END;

    SELECT id INTO v_stu_id
    FROM public.students
    WHERE LOWER(TRIM(full_name)) = LOWER(TRIM(v_stu->>4))
    ORDER BY created_at ASC LIMIT 1;

    IF v_stu_id IS NULL THEN
      INSERT INTO public.students (id, student_number, class_id, class_order_no, full_name, nickname, status)
      VALUES (v_stu->>3, v_stu->>2, v_cls_id, (v_stu->>1)::integer, v_stu->>4, '', 'AKTIF')
      ON CONFLICT (student_number) DO UPDATE SET class_id = EXCLUDED.class_id, class_order_no = EXCLUDED.class_order_no
      RETURNING id INTO v_stu_id;
    ELSE
      UPDATE public.students SET class_id = v_cls_id, class_order_no = (v_stu->>1)::integer WHERE id = v_stu_id;
    END IF;

    FOR v_idx IN 0..92 LOOP
      v_code := v_codes->>v_idx;
      v_ind_id := v_ind_map->>v_code;
      v_ch := substr(v_stu->>5, v_idx + 1, 1);
      v_raw_btq := NULL;
      v_warn := NULL;

      CASE v_ch
        WHEN '4' THEN v_raw := 'BSB';       v_norm := 'BSB';       v_scale := 'UMUM';
        WHEN '3' THEN v_raw := 'BSH';       v_norm := 'BSH';       v_scale := 'UMUM';
        WHEN '2' THEN v_raw := 'MB';        v_norm := 'MB';        v_scale := 'UMUM';
        WHEN '1' THEN v_raw := 'BB';        v_norm := 'BB';        v_scale := 'UMUM';
        WHEN 'V' THEN v_raw := 'V BSB';     v_norm := 'BSB';       v_scale := 'UMUM'; v_warn := 'Nilai asli memuat prefiks "V" (V BSB)';
        WHEN 'X' THEN v_raw := 'X BSB';     v_norm := 'BSB';       v_scale := 'UMUM'; v_warn := 'Nilai asli memuat prefiks "X" (X BSB)';
        WHEN 'M' THEN v_raw := 'MUMTAZ';    v_norm := 'MUMTAZ';    v_scale := 'BTQ';  v_raw_btq := 'MUMTAZ';
        WHEN 'J' THEN v_raw := 'J. JIDDAN'; v_norm := 'J. JIDDAN'; v_scale := 'BTQ';  v_raw_btq := 'J. JIDDAN';
        WHEN 'Y' THEN v_raw := 'JAYYID';    v_norm := 'JAYYID';    v_scale := 'BTQ';  v_raw_btq := 'JAYYID';
        WHEN 'Q' THEN v_raw := 'MAQBUL';    v_norm := 'MAQBUL';    v_scale := 'BTQ';  v_raw_btq := 'MAQBUL';
        ELSE RAISE EXCEPTION 'Kode nilai tidak dikenali (%) untuk siswa % indikator %', v_ch, v_stu->>4, v_code;
      END CASE;

      INSERT INTO public.baseline_assessments (
        id, student_id, semester_id, indicator_id,
        raw_value, normalized_value, scale_type, raw_btq_value, warning_flag
      ) VALUES (
        'ba-' || lower(v_stu->>2) || '-' || lower(replace(v_code, '.', '')),
        v_stu_id, v_sem_id, v_ind_id,
        v_raw, v_norm, v_scale, v_raw_btq, v_warn
      )
      ON CONFLICT (student_id, semester_id, indicator_id) DO UPDATE SET
        raw_value = EXCLUDED.raw_value,
        normalized_value = EXCLUDED.normalized_value,
        scale_type = EXCLUDED.scale_type,
        raw_btq_value = EXCLUDED.raw_btq_value,
        warning_flag = EXCLUDED.warning_flag,
        updated_at = now();
    END LOOP;

    v_orig := COALESCE(v_stu->>6, '');
    v_narr := trim(regexp_replace(v_orig, '[[:space:]]{2,}', ' ', 'g'));
    v_rec_home := COALESCE(v_stu->>7, '');
    v_status := CASE WHEN length(v_narr) > 0 THEN 'PUBLISHED' ELSE 'DRAFT' END;
    v_hist := jsonb_build_array(jsonb_build_object(
      'at', now(), 'by', v_principal, 'role', 'KEPALA_SEKOLAH', 'status', v_status,
      'note', CASE WHEN v_status = 'PUBLISHED'
        THEN 'Diimpor dari dataset resmi & siap dicetak orang tua.'
        ELSE 'Nilai lengkap tersimpan; menunggu narasi guru sebelum diterbitkan.'
      END
    ));

    INSERT INTO public.semester_reports (
      id, student_id, class_id, semester_id, version, status,
      narrative, source_narrative_original, home_recommendation,
      principal_approved_by, principal_approved_at, published_at,
      domain_notes, domain_recommendations, approval_history
    ) VALUES (
      'sr-' || lower(v_stu->>2),
      v_stu_id, v_cls_id, v_sem_id, 1, v_status,
      v_narr, v_orig, v_rec_home,
      CASE WHEN v_status = 'PUBLISHED' THEN v_principal ELSE NULL END,
      CASE WHEN v_status = 'PUBLISHED' THEN now() ELSE NULL END,
      CASE WHEN v_status = 'PUBLISHED' THEN now() ELSE NULL END,
      '{}'::jsonb, '{}'::jsonb, v_hist
    )
    ON CONFLICT (student_id, semester_id) DO UPDATE SET
      class_id = EXCLUDED.class_id,
      status = EXCLUDED.status,
      narrative = EXCLUDED.narrative,
      source_narrative_original = EXCLUDED.source_narrative_original,
      home_recommendation = EXCLUDED.home_recommendation,
      principal_approved_by = COALESCE(EXCLUDED.principal_approved_by, public.semester_reports.principal_approved_by),
      principal_approved_at = COALESCE(public.semester_reports.principal_approved_at, EXCLUDED.principal_approved_at),
      published_at = COALESCE(public.semester_reports.published_at, EXCLUDED.published_at),
      approval_history = EXCLUDED.approval_history,
      updated_at = now();
  END LOOP;
END $seed$;

COMMIT;

-- VERIFIKASI HASIL
SELECT 'schools_principal' AS cek, principal_name AS nilai FROM public.schools LIMIT 1;

SELECT scale_type, rank, code, label FROM public.assessment_scales ORDER BY scale_type DESC, rank;

SELECT 'classes' AS tabel, count(*) AS jumlah FROM public.classes
UNION ALL SELECT 'students', count(*) FROM public.students
UNION ALL SELECT 'students_tanpa_kelas', count(*) FROM public.students WHERE class_id IS NULL
UNION ALL SELECT 'indicators', count(*) FROM public.indicators
UNION ALL SELECT 'baseline_assessments', count(*) FROM public.baseline_assessments
UNION ALL SELECT 'baseline_with_warning', count(*) FROM public.baseline_assessments WHERE warning_flag IS NOT NULL
UNION ALL SELECT 'semester_reports_published', count(*) FROM public.semester_reports WHERE status = 'PUBLISHED'
UNION ALL SELECT 'semester_reports_draft', count(*) FROM public.semester_reports WHERE status = 'DRAFT';

-- Daftar 8 peringatan nilai (V BSB / X BSB)
SELECT s.full_name, c.name AS kelas, i.code, b.raw_value, b.normalized_value, b.warning_flag
FROM public.baseline_assessments b
JOIN public.students s ON s.id = b.student_id
LEFT JOIN public.classes c ON c.id = s.class_id
JOIN public.indicators i ON i.id = b.indicator_id
WHERE b.warning_flag IS NOT NULL
ORDER BY c.name, s.class_order_no;
