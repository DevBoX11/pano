<?php

/*
 * API işlemleri: api.php?action=<ad>
 *
 * Her satır bir işlemi, onu çalıştıran denetleyiciyi ve kimin çağırabileceğini tanımlar:
 *   open    → giriş gerekmez
 *   viewer  → giriş yapmış herkes (hesap işlemleri)
 *   admin   → yalnızca sistem yöneticisi (kullanıcılar, projeler, sistem, güncelleme)
 *   project → etkin projede modül yetkisi: Access::View < Edit < Delete; Access::Owner yalnızca proje sahibi.
 *             'doc' modülü istekteki belge numarasından çözülür (2 Görevler, diğerleri Tasarım belgesi).
 * ->post() ile işaretlenenler veri değiştirir ve yalnızca POST ile çağrılabilir.
 * Action::bearer işlemleri oturum yerine rapor anahtarıyla (Authorization: Bearer mgr_…) çağrılır; anahtar yalnızca bunlarda geçer.
 * Kimlik, rol ve yöntem denetimini ApiDispatcher yapar.
 */

use App\Enums\Access;
use App\Enums\Module;
use App\Http\Actions\Action;
use App\Http\Controllers\Api\AccountController;
use App\Http\Controllers\Api\AiController;
use App\Http\Controllers\Api\AiEditController;
use App\Http\Controllers\Api\AiGrantController;
use App\Http\Controllers\Api\BackupController;
use App\Http\Controllers\Api\BoardController;
use App\Http\Controllers\Api\DocController;
use App\Http\Controllers\Api\FinanceController;
use App\Http\Controllers\Api\ImageController;
use App\Http\Controllers\Api\LinkController;
use App\Http\Controllers\Api\MailController;
use App\Http\Controllers\Api\MemberController;
use App\Http\Controllers\Api\NotificationController;
use App\Http\Controllers\Api\ProjectController;
use App\Http\Controllers\Api\ReportController;
use App\Http\Controllers\Api\SessionController;
use App\Http\Controllers\Api\ShareController;
use App\Http\Controllers\Api\SystemController;
use App\Http\Controllers\Api\UpdateController;
use App\Http\Controllers\Api\UserController;

return [
    // Raporlar: rapor aracı rapor anahtarıyla gönderir; giriş yapan herkes görür, yalnızca yönetici siler
    'report_add' => Action::bearer([ReportController::class, 'add']),
    'approval_add' => Action::bearer([ReportController::class, 'approvalAdd']),
    'reports' => Action::project([ReportController::class, 'index'], Module::Reports, Access::View)->tool('Günlük PDF raporları listeler (tarih, başlık, konular, sürümler).'),
    'approvals' => Action::project([ReportController::class, 'approvals'], Module::Reports, Access::View)->tool('Onaylı değişiklikleri listeler; isteğe bağlı süzgeç.', ['from' => ['string', 'YYYY-MM-DD'], 'to' => ['string', 'YYYY-MM-DD'], 'topic' => ['string', 'konu']]),
    'report_file' => Action::project([ReportController::class, 'file'], Module::Reports, Access::View)->noTool('dosya indirme: asistana açılmaz'),
    'report_delete' => Action::project([ReportController::class, 'destroy'], Module::Reports, Access::Delete)->post()->tool('Bir raporu (bütün sürümleriyle) siler.', ['id' => ['integer', 'rapor numarası']]),
    'approval_delete' => Action::project([ReportController::class, 'approvalDelete'], Module::Reports, Access::Delete)->post()->tool('Bir onaylı değişikliği siler.', ['id' => ['integer', 'kayıt numarası']]),
    'report_keys' => Action::project([ReportController::class, 'keys'], Module::Reports, Access::Owner)->tool('Projenin rapor anahtarlarını listeler (anahtarın kendisi gösterilmez).'),
    'report_key_create' => Action::project([ReportController::class, 'keyCreate'], Module::Reports, Access::Owner)->post()->reauth()->noTool('şifre ister: yalnız panelden'),
    'report_key_revoke' => Action::project([ReportController::class, 'keyRevoke'], Module::Reports, Access::Owner)->post()->noTool('anahtar yönetimi: yalnız panelden'),
    // Yapay zekâ: ayarlar (yönetici), benzer oyun araştırması (editör)
    'ai_settings' => Action::project([AiController::class, 'settings'], Module::Ai, Access::Owner)->tool('Projenin yapay zekâ araştırma ayarlarını gösterir (anahtar var mı, model, sınır).'),
    'ai_settings_save' => Action::project([AiController::class, 'saveSettings'], Module::Ai, Access::Owner)->post()->reauth()->noTool('şifre ister: yalnız panelden'),
    'ai_models' => Action::project([AiController::class, 'models'], Module::Ai, Access::Owner)->tool('Kullanılabilir Gemini modellerini listeler.'),
    'ai_research_step' => Action::project([AiController::class, 'step'], Module::Ai, Access::Edit)->post()->tool('Benzer oyun araştırmasının bir adımını çalıştırır (web araması + yapay zekâ).', ['step' => ['string', 'adım: card | mechanics | players | editor | lessons'], 'game' => ['string', 'oyun adı'], 'known' => ['object', 'önceki adımların sonuçları'], 'studio' => ['object', 'stüdyo bilgisi']]),

    // Giriş ve çıkış
    'status' => Action::open([SessionController::class, 'status'])->global(),
    'human_challenge' => Action::open([SessionController::class, 'humanChallenge'])->global(),
    'login' => Action::open([SessionController::class, 'login'])->post()->global(),
    'login_2fa' => Action::open([SessionController::class, 'secondFactor'])->post()->global(),
    'setup' => Action::open([SessionController::class, 'setup'])->post()->global(),
    'logout' => Action::open([SessionController::class, 'logout'])->post()->global(),
    'reset_request' => Action::open([SessionController::class, 'resetRequest'])->post()->global(),
    'reset_finish' => Action::open([SessionController::class, 'resetFinish'])->post()->global(),
    'passkey_login_begin' => Action::open([SessionController::class, 'passkeyOptions'])->post()->global(),
    'passkey_login_finish' => Action::open([SessionController::class, 'passkeyLogin'])->post()->global(),

    // Paylaşım bağlantısıyla gelen ziyaretçi
    'share_load' => Action::open([ShareController::class, 'publicBoard']),
    'share_rev' => Action::open([ShareController::class, 'publicRevision']),
    'image' => Action::open([ImageController::class, 'show']),

    // Hesabım
    'me' => Action::viewer([AccountController::class, 'show'])->global(),
    'reauth' => Action::viewer([AccountController::class, 'reauth'])->post()->global(),
    'password_change' => Action::viewer([AccountController::class, 'changePassword'])->post()->global(),
    'sessions' => Action::viewer([AccountController::class, 'sessions'])->global(),
    'session_revoke' => Action::viewer([AccountController::class, 'revokeSession'])->post()->global(),
    'passkeys' => Action::viewer([AccountController::class, 'passkeys'])->global(),
    'passkey_reg_begin' => Action::viewer([AccountController::class, 'passkeyOptions'])->post()->global(),
    'passkey_reg_finish' => Action::viewer([AccountController::class, 'addPasskey'])->post()->global(),
    'passkey_delete' => Action::viewer([AccountController::class, 'deletePasskey'])->post()->global(),
    'totp_begin' => Action::viewer([AccountController::class, 'beginTotp'])->post()->global(),
    'totp_enable' => Action::viewer([AccountController::class, 'enableTotp'])->post()->global(),
    'totp_disable' => Action::viewer([AccountController::class, 'disableTotp'])->post()->global(),
    'email_save' => Action::viewer([AccountController::class, 'saveEmail'])->post()->global(),
    'alerts_save' => Action::viewer([AccountController::class, 'saveAlerts'])->post()->global(),

    // Panolar
    'load' => Action::project([BoardController::class, 'show'], Module::Board, Access::View)->tool('Panoyu okur: kartlar, bağlantılar, sürüm (rev).', ['board' => ['integer', 'pano numarası; boşsa ana pano']]),
    'boards' => Action::project([BoardController::class, 'index'], Module::Board, Access::View)->tool('Projedeki panoları listeler.'),
    'rev' => Action::project([BoardController::class, 'revision'], Module::Board, Access::View)->tool('Panonun güncel sürüm numarasını verir.', ['board' => ['integer', 'pano numarası']]),
    'search' => Action::project([BoardController::class, 'search'], Module::Board, Access::View)->post()->tool('Bütün panolarda kart arar.', ['q' => ['string', 'aranacak metin']]),
    'cards_by_type' => Action::project([BoardController::class, 'cardsByType'], Module::Board, Access::View)->tool('Belirli türdeki kartları bütün panolardan listeler.', ['type' => ['string', 'kart türü: note, task, image, link, board…']]),
    'versions' => Action::project([BoardController::class, 'versions'], Module::Board, Access::View)->tool('Panonun kayıtlı sürümlerini listeler.', ['board' => ['integer', 'pano numarası']]),
    'save' => Action::project([BoardController::class, 'save'], Module::Board, Access::Edit)->post()->tool('Panonun bütün verisini kaydeder (gelişmiş). Kart eklemek/değiştirmek için board_add_cards ve board_update_card daha kolaydır. rev: load\'dan gelen sürüm.', ['board' => ['integer', 'pano numarası'], 'rev' => ['integer', 'load ile okunan sürüm'], 'data' => ['object', '{v:2, cards:[], links:[], view:{x,y,z}}']]),
    'board_create' => Action::project([BoardController::class, 'store'], Module::Board, Access::Edit)->post()->tool('Yeni pano açar.', ['name' => ['string', 'pano adı']]),
    'board_rename' => Action::project([BoardController::class, 'rename'], Module::Board, Access::Edit)->post()->tool('Panonun adını değiştirir.', ['board' => ['integer', 'pano numarası'], 'name' => ['string', 'yeni ad']]),
    'version_save' => Action::project([BoardController::class, 'saveVersion'], Module::Board, Access::Edit)->post()->tool('Panonun şu anki halini sürüm olarak kaydeder.', ['board' => ['integer', 'pano numarası'], 'note' => ['string', 'sürüm notu']]),
    'version_restore' => Action::project([BoardController::class, 'restoreVersion'], Module::Board, Access::Delete)->post()->tool('Panoyu eski bir sürüme döndürür.', ['board' => ['integer', 'pano numarası'], 'id' => ['integer', 'sürüm numarası']]),
    'upload' => Action::project([ImageController::class, 'store'], Module::Board, Access::Edit)->post()->noTool('dosya yükleme: bu sürümde yalnız panelden'),
    'unfurl' => Action::project([LinkController::class, 'preview'], Module::Board, Access::Edit)->post()->tool('Bir web adresinin başlık ve önizleme bilgisini getirir (bağlantı kartı için).', ['url' => ['string', 'https adresi']]),

    // Küçük düzenlemeler (yapay zekâ asistanı için; bütün veriyi göndermeden)
    'board_add_cards' => Action::project([AiEditController::class, 'addCards'], Module::Board, Access::Edit)->post()->tool('Panoya kart ekler (konum verilmezse boş yere dizilir). Yeni kart kimliklerini döner.', ['board' => ['integer', 'pano numarası; boşsa ana pano'], 'cards' => ['array', '[{text, type?: note|title|todo|link…, x?, y?, color?}] en çok 50']]),
    'board_update_card' => Action::project([AiEditController::class, 'updateCard'], Module::Board, Access::Edit)->post()->tool('Bir kartın alanlarını değiştirir (text, x, y, color…).', ['board' => ['integer', 'pano numarası'], 'id' => ['string', 'kart kimliği'], 'fields' => ['object', 'değişecek alanlar']]),
    'board_delete_cards' => Action::project([AiEditController::class, 'deleteCards'], Module::Board, Access::Delete)->post()->tool('Kartları (ve bağlantılarını) siler.', ['board' => ['integer', 'pano numarası'], 'ids' => ['array', 'kart kimlikleri']]),
    'task_add' => Action::project([AiEditController::class, 'addTask'], Module::Tasks, Access::Edit)->post()->tool('Görev tahtasına görev ekler. Yeni görevin kimliğini döner.', ['title' => ['string', 'başlık'], 'col' => ['string', 'todo | doing | done'], 'due' => ['string', 'YYYY-MM-DD'], 'notes' => ['string', 'not'], 'prio' => ['integer', '0 düşük, 1 normal, 2 yüksek'], 'ms' => ['string', 'kilometre taşı kimliği']]),
    'task_update' => Action::project([AiEditController::class, 'updateTask'], Module::Tasks, Access::Edit)->post()->tool('Bir görevi değiştirir (başlık, sütun, tarih, not, öncelik).', ['id' => ['string', 'görev kimliği'], 'fields' => ['object', '{title?, col?, due?, notes?, prio?, ms?}']]),
    'task_delete' => Action::project([AiEditController::class, 'deleteTask'], Module::Tasks, Access::Delete)->post()->tool('Bir görevi siler.', ['id' => ['string', 'görev kimliği']]),
    'gdd_section_update' => Action::project([AiEditController::class, 'updateSection'], Module::Gdd, Access::Edit)->post()->tool('Tasarım belgesinde bir bölümün başlığını, metnini ya da durumunu değiştirir.', ['id' => ['string', 'bölüm kimliği (doc_load ile)'], 'title' => ['string', 'başlık'], 'body' => ['string', 'metin (Markdown)'], 'status' => ['string', 'empty | draft | review | done']]),

    // Belgeler (oyun tasarım belgesi ve görev tahtası)
    'doc_load' => Action::project([DocController::class, 'show'], 'doc', Access::View)->tool('Belgeyi okur: doc=1 tasarım belgesi (GDD), doc=2 görev tahtası.', ['doc' => ['integer', '1 = GDD, 2 = görevler']]),
    'doc_rev' => Action::project([DocController::class, 'revision'], 'doc', Access::View)->tool('Belgenin güncel sürüm numarası.', ['doc' => ['integer', '1 = GDD, 2 = görevler']]),
    'doc_versions' => Action::project([DocController::class, 'versions'], 'doc', Access::View)->tool('Belgenin kayıtlı sürümleri.', ['doc' => ['integer', '1 = GDD, 2 = görevler']]),
    'doc_save' => Action::project([DocController::class, 'save'], 'doc', Access::Edit)->post()->tool('Belgenin bütün verisini kaydeder (gelişmiş). Görev ve GDD bölümü için task_add, task_update, gdd_section_update daha kolaydır.', ['doc' => ['integer', '1 = GDD, 2 = görevler'], 'rev' => ['integer', 'doc_load ile okunan sürüm'], 'data' => ['object', 'belgenin tamamı']]),
    'doc_version_save' => Action::project([DocController::class, 'saveVersion'], 'doc', Access::Edit)->post()->tool('Belgenin şu anki halini sürüm olarak kaydeder.', ['doc' => ['integer', '1 = GDD, 2 = görevler']]),
    'doc_restore' => Action::project([DocController::class, 'restore'], 'doc', Access::Delete)->post()->tool('Belgeyi eski bir sürüme döndürür.', ['doc' => ['integer', '1 = GDD, 2 = görevler'], 'id' => ['integer', 'sürüm numarası']]),

    // Finans: düzenleyici kayıt girer; onay damgası ve hesap planı yöneticinin
    'fin_load' => Action::project([FinanceController::class, 'index'], Module::Finance, Access::View)->tool('Finans kayıtlarını, hesap planını ve özetleri getirir.'),
    'fin_entry_save' => Action::project([FinanceController::class, 'save'], Module::Finance, Access::Edit)->post()->tool('Finans kaydı ekler ya da değiştirir (id verilirse değiştirir).', ['id' => ['integer', 'değiştirilecek kayıt (isteğe bağlı)'], 'kind' => ['string', 'expense | income | transfer'], 'date' => ['string', 'YYYY-MM-DD'], 'account_code' => ['string', 'hesap kodu, ör. 770.01'], 'pay_code' => ['string', 'ödeme hesabı, ör. 102.01'], 'amount' => ['string', 'tutar, ör. 120,50'], 'currency' => ['string', 'TRY, USD, EUR…'], 'vat_rate' => ['integer', 'KDV yüzdesi'], 'description' => ['string', 'açıklama'], 'party' => ['string', 'karşı taraf'], 'status' => ['string', 'paid | pending']]),
    'fin_entry_status' => Action::project([FinanceController::class, 'status'], Module::Finance, Access::Edit)->post()->tool('Finans kaydının durumunu değiştirir.', ['id' => ['integer', 'kayıt'], 'status' => ['string', 'paid | pending | cancelled']]),
    'fin_entry_delete' => Action::project([FinanceController::class, 'destroy'], Module::Finance, Access::Delete)->post()->tool('Finans kaydını siler.', ['id' => ['integer', 'kayıt']]),
    'fin_file_upload' => Action::project([FinanceController::class, 'upload'], Module::Finance, Access::Edit)->post()->noTool('dosya yükleme: bu sürümde yalnız panelden'),
    'fin_file' => Action::project([FinanceController::class, 'download'], Module::Finance, Access::View)->noTool('dosya indirme: asistana açılmaz'),
    'fin_file_delete' => Action::project([FinanceController::class, 'deleteFile'], Module::Finance, Access::Delete)->post()->tool('Finans kaydındaki bir belgeyi siler.', ['id' => ['integer', 'belge numarası']]),
    'fin_rate' => Action::project([FinanceController::class, 'rate'], Module::Finance, Access::View)->tool('TCMB döviz kurunu getirir.', ['date' => ['string', 'YYYY-MM-DD'], 'currency' => ['string', 'USD, EUR…']]),
    'fin_rates' => Action::project([FinanceController::class, 'latestRates'], Module::Finance, Access::View)->tool('Son döviz kurları.'),
    'fin_rate_settings' => Action::project([FinanceController::class, 'rateSettings'], Module::Finance, Access::Owner)->post()->reauth()->noTool('şifre ister: yalnız panelden'),
    'fin_stamp' => Action::project([FinanceController::class, 'stamp'], Module::Finance, Access::Owner)->post()->tool('Finans kaydını onaylar (kilitler) ya da onayı kaldırır.', ['id' => ['integer', 'kayıt'], 'on' => ['boolean', 'true onayla, false kaldır']]),
    'fin_account_save' => Action::project([FinanceController::class, 'saveAccount'], Module::Finance, Access::Owner)->post()->tool('Hesap planına hesap ekler ya da değiştirir.', ['code' => ['string', 'hesap kodu'], 'name' => ['string', 'ad'], 'type' => ['string', 'tür']]),
    'fin_account_delete' => Action::project([FinanceController::class, 'deleteAccount'], Module::Finance, Access::Owner)->post()->tool('Hesap planından hesap siler.', ['code' => ['string', 'hesap kodu']]),

    // Paylaşım bağlantılarının yönetimi
    'shares' => Action::project([ShareController::class, 'index'], Module::Shares, Access::View)->tool('Bir panonun paylaşım bağlantılarını listeler.', ['board' => ['integer', 'pano numarası']]),
    'share_create' => Action::project([ShareController::class, 'store'], Module::Shares, Access::Edit)->post()->tool('Pano için salt okunur paylaşım bağlantısı oluşturur.', ['board' => ['integer', 'pano numarası'], 'days' => ['integer', 'geçerlilik günü: 1, 7, 30 ya da 0 (süresiz)']]),
    'share_revoke' => Action::project([ShareController::class, 'destroy'], Module::Shares, Access::Delete)->post()->tool('Paylaşım bağlantısını kaldırır.', ['id' => ['integer', 'bağlantı numarası']]),

    // Kullanıcılar
    'users' => Action::admin([UserController::class, 'index'])->global(),
    'user_add' => Action::admin([UserController::class, 'store'])->post()->reauth()->global(),
    'user_update' => Action::admin([UserController::class, 'update'])->post()->reauth()->global(),
    'user_delete' => Action::admin([UserController::class, 'destroy'])->post()->reauth()->global(),
    'user_send_link' => Action::admin([UserController::class, 'sendPasswordLink'])->post()->reauth()->global(),

    // Bildirimler: projenin her üyesi (görebildiği modüllerin olayları)
    'notifications' => Action::project([NotificationController::class, 'index'], null, Access::View)->tool('Projedeki son olayları (bildirimleri) listeler.'),
    'notifications_seen' => Action::project([NotificationController::class, 'seen'], null, Access::View)->post()->noTool('kişinin okundu bilgisi: asistan değiştirmez'),

    // Yapay zekâ bağlantıları
    'ai_grants' => Action::viewer([AiGrantController::class, 'mine'])->global(),
    'ai_grant_revoke' => Action::viewer([AiGrantController::class, 'revokeMine'])->post()->global(),
    'project_ai_grants' => Action::project([AiGrantController::class, 'project'], null, Access::Owner)->noTool('bağlantı yönetimi: yalnız panelden'),
    'project_ai_grant_revoke' => Action::project([AiGrantController::class, 'revokeProject'], null, Access::Owner)->post()->noTool('bağlantı yönetimi: yalnız panelden'),

    // Proje ayarları → Üyeler (yalnızca proje sahibi)
    'members' => Action::project([MemberController::class, 'index'], null, Access::Owner)->tool('Proje ekibini ve yetkilerini listeler.'),
    'member_add' => Action::project([MemberController::class, 'store'], null, Access::Owner)->post()->reauth()->noTool('şifre ister: yalnız panelden'),
    'member_update' => Action::project([MemberController::class, 'update'], null, Access::Owner)->post()->noTool('ekip ve yetki yönetimi: yalnız panelden'),
    'member_remove' => Action::project([MemberController::class, 'destroy'], null, Access::Owner)->post()->noTool('ekip ve yetki yönetimi: yalnız panelden'),

    // Projeler (sistem yöneticisi; projelerin içine bakmaz)
    'projects' => Action::admin([ProjectController::class, 'index'])->global(),
    'project_create' => Action::admin([ProjectController::class, 'store'])->post()->reauth()->global(),
    'project_update' => Action::admin([ProjectController::class, 'update'])->post()->global(),
    'project_owner_add' => Action::admin([ProjectController::class, 'addOwner'])->post()->reauth()->global(),
    'project_freeze' => Action::admin([ProjectController::class, 'freeze'])->post()->global(),
    'project_rename' => Action::project([ProjectController::class, 'rename'], null, Access::Owner)->post()->tool('Projenin adını değiştirir.', ['name' => ['string', 'yeni ad']]),
    'project_usage' => Action::project([ProjectController::class, 'usage'], null, Access::Owner)->tool('Projenin kullandığı alanı ve kotasını gösterir.'),
    'project_switch' => Action::viewer([AccountController::class, 'switchProject'])->post()->global(),
    'project_delete' => Action::admin([ProjectController::class, 'destroy'])->post()->reauth()->global(),

    // Sistem
    'sys_info' => Action::admin([SystemController::class, 'info'])->global(),
    'app_name_save' => Action::admin([SystemController::class, 'rename'])->post()->global(),
    'sec_fix' => Action::admin([SystemController::class, 'fixSecurity'])->post()->reauth()->global(),
    'logs' => Action::admin([SystemController::class, 'logs'])->global(),
    'full_backup' => Action::admin([BackupController::class, 'full'])->global(),
    'project_logs' => Action::project([SystemController::class, 'projectLogs'], null, Access::Owner)->tool('Projenin son kayıtlarını (denetim) listeler.'),
    'backup_download' => Action::project([BackupController::class, 'download'], null, Access::Owner)->noTool('yedek dosyası: asistana açılmaz'),
    'backup_restore' => Action::project([BackupController::class, 'restore'], null, Access::Owner)->post()->noTool('şifre ve dosya ister: yalnız panelden'),

    // Güncelleme
    'gh_connect' => Action::admin([UpdateController::class, 'connect'])->post()->global(),
    'gh_disconnect' => Action::admin([UpdateController::class, 'disconnect'])->post()->global(),
    'mail_get' => Action::admin([MailController::class, 'show'])->global(),
    'mail_save' => Action::admin([MailController::class, 'save'])->post()->reauth()->global(),
    'mail_test' => Action::admin([MailController::class, 'test'])->post()->global(),
    'mail_clear' => Action::admin([MailController::class, 'clear'])->post()->reauth()->global(),
    'gh_check' => Action::admin([UpdateController::class, 'check'])->post()->global(),
    'gh_download' => Action::admin([UpdateController::class, 'download'])->post()->global(),
    'update_upload' => Action::admin([UpdateController::class, 'upload'])->post()->global(),
    'update_cancel' => Action::admin([UpdateController::class, 'cancel'])->post()->global(),
    'update_apply' => Action::admin([UpdateController::class, 'apply'])->post()->global(),
    'rollback' => Action::admin([UpdateController::class, 'rollback'])->post()->global(),
];
