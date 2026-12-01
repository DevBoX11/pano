<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Services\Assets\AssetVault;
use App\Services\Crypto\Sealer;
use App\Support\Files;
use PHPUnit\Framework\TestCase;

/**
 * Panel kod dosyalarının şifrelenmesi ve okunması. Canlıda görülen hata: güncelleme sırasında eski dizini okuyan bir istek
 * yeni dosyaları eski derlemenin klasörüne şifreleyip düz hallerini boşaltıyordu; yeni sürüm dosyalarını bulamıyor,
 * tarayıcı "Panel dosyaları yüklenemedi" ekranını gösteriyordu.
 */
final class AssetVaultTest extends TestCase
{
    private string $dir;

    protected function setUp(): void
    {
        $this->dir = sys_get_temp_dir().'/pano-vault-'.bin2hex(random_bytes(4));
        mkdir($this->dir.'/panel/css', 0755, true);
        mkdir($this->dir.'/panel/js', 0755, true);
    }

    protected function tearDown(): void
    {
        Files::removeTree($this->dir);
    }

    private function sri(string $content): string
    {
        return 'sha384-'.base64_encode(hash('sha384', $content, true));
    }

    /** Derlemenin yaptığı gibi: korumalı düz dosyalar ve dizin. */
    private function build(string $version, string $css, string $js): void
    {
        file_put_contents($this->dir.'/panel/css/panel.css.php', AssetVault::GUARD.$css);
        file_put_contents($this->dir.'/panel/js/panel.js.php', AssetVault::GUARD.$js);
        file_put_contents($this->dir.'/panel/index.php', '<?php return '.var_export([
            'ver' => $version, 'css' => ['css/panel.css'], 'js' => ['js/panel.js'],
            'sri' => ['css/panel.css' => $this->sri($css), 'js/panel.js' => $this->sri($js)],
        ], true).';');
    }

    /** Her istek kendi nesnesini kurar; dizin ilk okumada belleğe alınır (istek boyunca aynı kalır). */
    private function vault(): AssetVault
    {
        return new AssetVault(new Sealer(str_repeat('k', 32)), $this->dir.'/panel', $this->dir.'/sealed', str_repeat('a', 32));
    }

    public function test_prepare_seals_files_and_read_returns_them(): void
    {
        $this->build('1.0.0', 'body{}', 'console.log(1)');
        $vault = $this->vault();
        $vault->prepare();

        $this->assertTrue($vault->allSealed());
        $this->assertSame(AssetVault::GUARD, file_get_contents($this->dir.'/panel/js/panel.js.php'), 'düz hali boşaltılır');
        $this->assertSame('body{}', $vault->read('css/panel.css'));
        $this->assertSame('console.log(1)', $vault->read('js/panel.js'));
    }

    public function test_request_with_stale_index_does_not_seal_new_files_into_old_build(): void
    {
        $this->build('1.0.0', 'eski{}', 'eski()');
        $this->vault()->prepare();

        // Güncellemeden önce başlamış istek: eski dizini belleğe almış
        $stale = $this->vault();
        $stale->bundle();
        $this->build('1.1.0', 'yeni{}', 'yeni()');
        $stale->prepare();

        $this->assertStringEndsWith('yeni()', (string) file_get_contents($this->dir.'/panel/js/panel.js.php'), 'yeni düz dosya boşaltılmamalı');
        $fresh = $this->vault();
        $this->assertSame('yeni{}', $fresh->read('css/panel.css'));
        $this->assertSame('yeni()', $fresh->read('js/panel.js'));
        $fresh->prepare();
        $this->assertTrue($fresh->allSealed());
        $this->assertSame('yeni()', $this->vault()->read('js/panel.js'));
    }

    public function test_install_broken_by_the_old_race_recovers_from_other_build_folder(): void
    {
        // Eski hatanın bıraktığı durum: yeni içerik başka (eski) derlemenin klasöründe şifreli, yeni düz dosyalar boş
        $this->build('1.0.0', 'yeni{}', 'yeni()');
        $old = $this->vault();
        $old->bundle();
        $this->build('1.1.0', 'yeni{}', 'yeni()');
        $old->prepare(); // 1.0.0 klasörüne şifreler ve düz halleri boşaltır

        $vault = $this->vault();
        $this->assertFalse($vault->allSealed(), '1.1.0 klasöründe dosya yok');
        $this->assertSame('yeni{}', $vault->read('css/panel.css'));
        $this->assertSame('yeni()', $vault->read('js/panel.js'));
    }

    public function test_content_not_matching_the_build_is_never_served(): void
    {
        $this->build('1.0.0', 'body{}', 'ok()');
        file_put_contents($this->dir.'/panel/js/panel.js.php', AssetVault::GUARD.'değiştirilmiş()');

        $this->assertNull($this->vault()->read('js/panel.js'));
        $this->assertSame('body{}', $this->vault()->read('css/panel.css'));
    }
}
